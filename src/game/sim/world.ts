import { makeBody } from './bodies'
import { behave } from './behave'
import { Chaos } from './chaos'
import {
  DT, FLASH_GAP, GRAVITY, GROUND_KINDS, MAX_BODIES, MAX_HOLES, MAX_METEORS, MAX_RIPPLES, MAX_SUNS, MAX_TORNADOES, targets,
} from './config'
import { stepDamage } from './destroy'
import { applyEffects, stepBolts, stepFreeze, stepHoles, stepSuns, stepTornadoes, strike } from './effects'
import { P, Particles } from './particles'
import { forgetContacts, stepPhysics, wake } from './physics'
import { Rng } from './rng'
import { linesFor, type Mood } from './speech'
import type { Body, Bolt, Bounds, Edge, Hole, Kind, Light, Pointer, Ripple, Sun, Tool, Tornado } from './types'
import { fromEdge, toEdge, Water } from './water'

export type Insets = { top: number; bottom: number }
type Surge = { edge: Edge; low: boolean; t: number; max: number; held: boolean; power: number }

export class World {
  rng: Rng
  readonly bounds: Bounds = { l: 0, t: 0, r: 1400, b: 800 }
  width = 1400
  height = 900
  bodies: Body[] = []
  holes: Hole[] = []
  suns: Sun[] = []
  tornadoes: Tornado[] = []
  bolts: Bolt[] = []
  ripples: Ripple[] = []
  lights: Light[] = []
  readonly parts = new Particles()
  readonly water: Water[] = [new Water(0), new Water(1), new Water(2), new Water(3)]
  readonly chaos = new Chaos()
  readonly pointer: Pointer = { down: false, x: 0, y: 0, px: 0, py: 0, held: 0, over: false }
  tool: Tool = 'bh'
  auto = false
  paused = false
  speed = 1
  gx = 0
  gy = 1
  angle = Math.PI / 2
  rotDir = 0
  rotating = false
  time = 0
  /** Real seconds, used only to space light pulses. */
  real = 0
  flash = 0
  flashes = 0
  private flashAt = -10
  trauma = 0
  frost = { on: false, x: 0, y: 0, t: 0 }
  aim = { on: false, x: 0, y: 0, t: 0 }
  heldId = 0
  /** Fireballs, kept only for drawing. */
  blasts: { x: number; y: number; t: number; r: number }[] = []
  private surges: Surge[] = []
  private acc = 0
  private autoT = 0
  private popT = 0
  private boltT = 0
  contacts = 0
  /** Counts non-finite states that had to be discarded. Must stay 0. */
  faults = 0
  private nextFx = 1

  constructor(width = 1400, height = 900, seed = 1, insets: Insets = { top: 0, bottom: 60 }) {
    this.rng = new Rng(seed)
    this.resize(width, height, insets)
    this.populate()
  }

  // ---------------------------------------------------------------- setup

  resize(width: number, height: number, insets: Insets): void {
    const ob = this.bounds.b
    const or = this.bounds.r
    this.width = Math.max(120, width)
    this.height = Math.max(160, height)
    this.bounds.r = this.width
    this.bounds.t = 0
    this.bounds.b = this.height - Math.min(insets.bottom, this.height * 0.5)
    const sx = this.bounds.r / or
    const dy = this.bounds.b - ob
    for (const o of this.bodies) {
      o.x *= sx
      // Things standing on the ground stay on the ground.
      if (o.y > ob - 160 || SPEC_GROUND.has(o.kind)) o.y += dy
      else o.y *= this.bounds.b / ob
      o.y = Math.max(this.bounds.t + 4, Math.min(this.bounds.b - 4, o.y))
      o.px = o.x
      o.py = o.y
      wake(o)
    }
    for (const w of this.water) w.resize(this.bounds)
  }

  populate(): void {
    forgetContacts()
    const { rng, bounds } = this
    const t = targets(this.width)
    const w = bounds.r
    const each = (k: Kind, f: (i: number, n: number) => void) => {
      const n = t[k] ?? 0
      for (let i = 0; i < n; i++) f(i, n)
    }
    each('building', () => this.growBuilding(true))
    each('plant', (i, n) => {
      const p = this.spawn('plant', ((i + rng.range(0.15, 0.85)) / n) * w, 0)
      if (p) this.plantOn(p, p.x)
    })
    each('rock', (i, n) => {
      let x = 0
      for (let k = 0; k < 8; k++) {
        x = ((i + rng.range(0.05, 0.95)) / n) * w
        if (!this.bodies.some((b) => b.kind === 'building' && Math.abs(b.x - x) < b.hw + 34)) break
      }
      const o = this.spawn('rock', x, bounds.b - 20)
      if (o) o.y = bounds.b - o.hh
    })
    each('alien', (i, n) => this.spawn('alien', ((i + rng.range(0.2, 0.8)) / n) * w, bounds.b - 30))
    each('pet', () => this.spawn('pet', rng.range(40, w - 40), bounds.b - 15))
    each('car', () => this.spawn('car', rng.range(60, w - 60), bounds.b - 16))
    for (const k of ['asteroid', 'saucer', 'plane', 'blimp', 'satellite', 'cloud'] as const) {
      each(k, (i, n) => {
        const [a, b] = band(k)
        const o = this.spawn(k, ((i + rng.range(0.15, 0.85)) / n) * w, bounds.b * rng.range(a, b))
        if (o) o.vx = o.dir * rng.range(14, 50)
      })
    }
    each('orb', () => {
      const o = this.spawn('orb', rng.range(10, w - 10), bounds.b - rng.range(6, 40))
      if (o) o.vx = rng.spread(30)
    })
  }

  reset(): void {
    this.bodies = []
    this.holes = []
    this.suns = []
    this.tornadoes = []
    this.bolts = []
    this.ripples = []
    this.lights = []
    this.blasts = []
    this.surges = []
    this.parts.clear()
    for (const w of this.water) w.clear()
    this.chaos.reset()
    this.frost.on = false
    this.frost.t = 0
    this.aim.on = false
    this.heldId = 0
    this.pointer.down = false
    this.gx = 0
    this.gy = 1
    this.angle = Math.PI / 2
    this.rotDir = 0
    this.rotating = false
    this.auto = false
    this.tool = 'bh'
    this.flash = 0
    this.trauma = 0
    this.acc = this.autoT = this.popT = this.boltT = 0
    this.time = 0
    this.populate()
  }

  // ---------------------------------------------------------------- spawning

  spawn(kind: Kind, x: number, y: number): Body | null {
    if (this.bodies.length >= MAX_BODIES) return null
    const b = makeBody(kind, x, y, this.rng, this.bounds.b)
    b.id = this.nextFx++
    if (kind !== 'meteor' && kind !== 'cloud') {
      b.x = b.px = Math.max(4, Math.min(this.bounds.r - 4, x))
      b.y = b.py = Math.max(4, Math.min(this.bounds.b - 4, y))
    }
    this.bodies.push(b)
    return b
  }

  count(kind: Kind): number {
    let n = 0
    for (const b of this.bodies) if (b.alive && b.kind === kind) n++
    return n
  }

  /** The edge gravity currently pulls towards. */
  get floor(): Edge {
    if (Math.abs(this.gy) >= Math.abs(this.gx)) return this.gy >= 0 ? 0 : 1
    return this.gx < 0 ? 2 : 3
  }

  /** True when gravity points squarely at one edge, so things can be built on it. */
  get square(): boolean {
    return Math.max(Math.abs(this.gx), Math.abs(this.gy)) > 0.985
  }

  plantOn(p: Body, along: number): void {
    const [x, y] = fromEdge(this.floor, this.bounds, along, p.hh)
    p.x = p.px = x
    p.y = p.py = y
    p.ang = p.pang = Math.atan2(this.gy, this.gx) - Math.PI / 2
    p.anchored = true
  }

  growBuilding(instant: boolean): Body | null {
    const len = this.floor < 2 ? this.bounds.r : this.bounds.b
    for (let tries = 0; tries < 14; tries++) {
      const s = this.rng.range(52, len - 52)
      let clear = true
      for (const o of this.bodies) {
        if (!o.alive || (o.kind !== 'building' && o.kind !== 'chunk' && o.kind !== 'rock')) continue
        const [os, od] = toEdge(this.floor, this.bounds, o.x, o.y)
        const need = o.kind === 'building' ? 100 : 48 + o.r
        if (od < 300 && Math.abs(os - s) < need) {
          clear = false
          break
        }
      }
      if (!instant && this.water[this.floor].depthAt(s) > 12) clear = false
      if (!clear) continue
      const b = this.spawn('building', 0, 0)
      if (!b) return null
      this.plantOn(b, s)
      b.grow = instant ? 1 : 0
      return b
    }
    return null
  }

  private near(x: number, y: number, r: number): boolean {
    for (const h of this.holes) if (Math.hypot(h.x - x, h.y - y) < r + h.r) return true
    for (const s of this.suns) if (Math.hypot(s.x - x, s.y - y) < r + s.r) return true
    return false
  }

  /** Brings the emptiest kind back, one at a time, so the planet never stays bare. */
  private repopulate(): void {
    const t = targets(this.width)
    let worst: Kind | null = null
    let gap = 0
    for (const k in t) {
      const want = t[k as Kind] ?? 0
      const have = this.count(k as Kind)
      const g = (want - have) / want
      if (g > gap && !(k === 'building' && !this.square)) {
        gap = g
        worst = k as Kind
      }
    }
    if (!worst) return
    const { rng, bounds } = this
    const [gx, gy] = [this.gx, this.gy]
    const len = this.floor < 2 ? bounds.r : bounds.b
    if (worst === 'building') {
      this.growBuilding(false)
      return
    }
    if (worst === 'plant') {
      if (!this.square) return
      const s = rng.range(14, len - 14)
      const [x, y] = fromEdge(this.floor, bounds, s, 20)
      if (this.near(x, y, 160)) return
      const p = this.spawn('plant', 0, 0)
      if (p) {
        this.plantOn(p, s)
        p.grow = 0
      }
      return
    }
    if (worst === 'orb') {
      for (let i = 0; i < 5; i++) {
        const [x, y] = fromEdge(this.floor, bounds, rng.range(10, len - 10), rng.range(120, 260))
        const o = this.spawn('orb', x, y)
        if (o) o.grow = 0
      }
      return
    }
    if (worst === 'alien' || worst === 'pet') {
      // Saucers beam newcomers down when one is around.
      const ship = this.bodies.find((b) => b.kind === 'saucer' && b.alive && b.stall <= 0 && b.sink === 0 && !this.near(b.x, b.y, 220))
      let x: number
      let y: number
      if (ship) {
        x = ship.x + gx * 30
        y = ship.y + gy * 30
        ship.timer = -1.2
      } else {
        ;[x, y] = fromEdge(this.floor, bounds, rng.range(30, len - 30), 260)
      }
      const o = this.spawn(worst, x, y)
      if (o) {
        o.grow = 0
        for (let i = 0; i < 8; i++) this.parts.emit(P.glow, x, y, rng.spread(60), rng.spread(60), 5, 0.7, 0.4)
      }
      return
    }
    const [a, b] = band(worst)
    const side = rng.chance(0.5)
    if (worst === 'car' || worst === 'rock') {
      const [x, y] = fromEdge(this.floor, bounds, side ? 50 : len - 50, 120)
      if (this.near(x, y, 120)) return
      const o = this.spawn(worst, x, y)
      if (o) o.grow = 0
      return
    }
    const x = side ? 46 : bounds.r - 46
    const y = bounds.b * rng.range(a, b)
    if (this.near(x, y, 160)) return
    const o = this.spawn(worst, x, y)
    if (o) {
      o.dir = side ? 1 : -1
      o.vx = o.dir * 60
      o.grow = 0
    }
  }

  say(b: Body, mood: Mood, p: number, prio = 1): void {
    if (b.sayT > 0.4 && prio <= b.sayP) return
    if (p < 1 && !this.rng.chance(p)) return
    const lines = linesFor(b.kind, b.variant, mood)
    if (!lines) return
    b.say = this.rng.pick(lines)
    b.sayT = 2.3
    b.sayP = prio
  }

  /** A soft full-scene light pulse. Spaced in real time so it can never strobe. */
  pulse(amp: number): void {
    if (this.real - this.flashAt < FLASH_GAP) return
    this.flashAt = this.real
    this.flashes++
    this.flash = Math.max(this.flash, amp)
  }

  shake(a: number): void {
    this.trauma = Math.min(1, this.trauma + a)
  }

  ripple(x: number, y: number, speed: number, life: number, amp: number): void {
    if (this.ripples.length >= MAX_RIPPLES) this.ripples.shift()
    this.ripples.push({ x, y, r: 0, speed, age: 0, life, amp })
  }

  // ---------------------------------------------------------------- controls

  setGravity(gx: number, gy: number): void {
    const changed = Math.abs(gx - this.gx) + Math.abs(gy - this.gy) > 0.01
    this.gx = gx
    this.gy = gy
    this.angle = Math.atan2(gy, gx)
    this.rotDir = 0
    this.rotating = false
    if (changed) {
      this.chaos.add(20, 'gravity')
      for (const b of this.bodies) {
        wake(b)
        if (b.kind === 'alien') this.say(b, 'gravity', 0.45, 2)
      }
    }
  }

  setAngle(a: number): void {
    this.angle = a
    this.gx = Math.cos(a)
    this.gy = Math.sin(a)
    for (const b of this.bodies) wake(b)
  }

  private limit(list: { id: number; age: number; life: number; held: boolean }[], max: number): void {
    // At the cap, the oldest one is hurried to its natural end instead of vanishing.
    if (list.length >= max) list.splice(0, list.length - max + 1)
  }

  addHole(x: number, y: number, size: number, held: boolean): Hole {
    this.limit(this.holes, MAX_HOLES)
    const h: Hole = {
      id: this.nextFx++, x, y, px: x, py: y, tx: x, ty: y, r: 4, size, age: 0, life: 6, held, white: -1, stored: [], eaten: 0,
      spin: this.rng.range(0, 6),
    }
    this.holes.push(h)
    this.ripple(x, y, 420, 0.8, 0.5)
    return h
  }

  addSun(x: number, y: number, size: number, held: boolean): Sun {
    this.limit(this.suns, MAX_SUNS)
    const s: Sun = { id: this.nextFx++, x, y, px: x, py: y, tx: x, ty: y, r: 6, size, age: 0, life: 6, held }
    this.suns.push(s)
    this.ripple(x, y, 380, 0.7, 0.35)
    return s
  }

  addTornado(x: number, y: number, size: number, held: boolean): Tornado {
    this.limit(this.tornadoes, MAX_TORNADOES)
    const t: Tornado = {
      id: this.nextFx++, x, y, tx: x, ty: y, ux: -this.gx, uy: -this.gy, len: 60, width: 60, size, age: 0, life: 7.5, held, phase: 0,
      strength: 0, wander: this.rng.range(0, 6),
    }
    this.tornadoes.push(t)
    return t
  }

  addWave(low: boolean, power: number, held: boolean): void {
    if (this.surges.length >= 2) return
    this.surges.push({ edge: this.floor, low, t: 0, max: held ? 1.9 : 0.85, held, power })
    this.shake(0.25)
    this.chaos.add(60, 'wave')
  }

  addMeteor(x: number, y: number, size: number): void {
    if (this.count('meteor') >= MAX_METEORS) return
    const m = this.spawn('meteor', 0, 0)
    if (!m) return
    const slant = this.rng.range(0.25, 0.6) * (x > this.bounds.r / 2 ? 1 : -1)
    const h = y + 260
    m.x = m.px = x + slant * h
    m.y = m.py = y - h
    m.hw = m.hh = m.r = 13 + 24 * size
    m.mass = Math.PI * m.r * m.r * 0.04
    const sp = 1000
    const d = Math.hypot(slant * h, h)
    m.vx = (-slant * h * sp) / d
    m.vy = (h * sp) / d
    m.av = this.rng.spread(4)
    m.life = 4
  }

  strike(x: number, y: number): void {
    strike(this, x, y)
  }

  pointerDown(x: number, y: number): void {
    const p = this.pointer
    Object.assign(p, { down: true, x, y, px: x, py: y, held: 0, over: true })
    this.heldId = 0
    switch (this.tool) {
      case 'bh':
        this.heldId = this.addHole(x, y, 0.42, true).id
        break
      case 'sun':
        this.heldId = this.addSun(x, y, 0.42, true).id
        break
      case 'tor':
        this.heldId = this.addTornado(x, y, 0.5, true).id
        break
      case 'bolt':
        this.strike(x, y)
        this.boltT = 0
        break
      case 'wave': {
        const [s] = toEdge(this.floor, this.bounds, x, y)
        this.addWave(s < (this.floor < 2 ? this.bounds.r : this.bounds.b) / 2, 1, true)
        break
      }
      case 'met':
        Object.assign(this.aim, { on: true, x, y, t: 0 })
        break
      case 'ice':
        Object.assign(this.frost, { on: true, x, y, t: 0.5 })
        break
    }
  }

  pointerMove(x: number, y: number): void {
    this.pointer.x = x
    this.pointer.y = y
    this.pointer.over = true
  }

  pointerUp(): void {
    if (!this.pointer.down) return
    this.pointer.down = false
    for (const l of [this.holes, this.suns, this.tornadoes]) for (const f of l) f.held = false
    for (const s of this.surges) s.held = false
    this.heldId = 0
    if (this.aim.on) {
      this.addMeteor(this.aim.x, this.aim.y, Math.min(1, 0.25 + this.aim.t / 1.5))
      this.aim.on = false
    }
  }

  setTool(t: Tool): void {
    this.pointerUp()
    this.tool = t
  }

  // ---------------------------------------------------------------- stepping

  /**
   * Advance by a slice of real time. Physics always runs in fixed 1/60 s steps,
   * so speed changes how many steps run and never the result of a step.
   * Returns the blend factor between the last two steps.
   */
  advance(realDt: number): number {
    const dt = Math.min(0.1, Math.max(0, realDt))
    this.real += dt
    this.flash *= Math.exp(-dt * 5)
    this.trauma = Math.max(0, this.trauma - dt * 1.5)
    if (this.paused) return Math.min(1, this.acc / DT)
    this.acc += dt * this.speed
    let n = 0
    while (this.acc >= DT && n < 10) {
      this.step()
      this.acc -= DT
      n++
    }
    // Too far behind: drop the backlog instead of spiralling.
    if (this.acc >= DT) this.acc = this.acc % DT
    return this.acc / DT
  }

  step(): void {
    this.time += DT
    const { bodies, bounds, rng } = this
    if (this.rotDir) {
      this.rotating = true
      this.setAngle(this.angle + this.rotDir * DT * 1.05)
    }
    const g = GRAVITY
    this.lights.length = 0
    this.stepHeld()
    stepHoles(this)
    stepSuns(this)
    stepTornadoes(this)
    stepBolts(this)
    stepFreeze(this)
    this.stepWater()

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]
      b.px = b.x
      b.py = b.y
      b.pang = b.ang
      b.age += DT
      b.hit = 0
      b.pull = 0
      if (!b.asleep) b.air += DT
      if (b.sayT > 0) b.sayT -= DT
      if (b.grow < 1) b.grow = Math.min(1, b.grow + DT * (b.kind === 'building' ? 0.7 : 1.6))
      // Sleepers stir now and then in case what they rested on has gone.
      if (b.asleep && rng.chance(0.006)) wake(b)
      applyEffects(this, b)
      behave(this, b, g)
    }
    this.contacts = stepPhysics(bodies, bounds, this.gx, this.gy)
    // Damage can add rubble, so walk a fixed count.
    const n = bodies.length
    for (let i = 0; i < n; i++) stepDamage(this, bodies[i])

    let w = 0
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy + b.ang + b.av)) {
        this.faults++
        continue
      }
      if (b.alive) bodies[w++] = b
    }
    bodies.length = w

    this.parts.step(DT, this.gx * g, this.gy * g)
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i]
      r.age += DT
      r.r += r.speed * DT
      if (r.age >= r.life) this.ripples.splice(i, 1)
    }
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i]
      b.t += DT * 2.2
      const k = Math.max(0, 1 - b.t)
      this.light(b.x, b.y, b.r * 2.4, 2.6 * k, 1.3 * k, 0.5 * k)
      if (b.t >= 1) this.blasts.splice(i, 1)
    }
    this.chaos.step(DT)

    this.popT += DT
    if (this.popT > 0.55) {
      this.popT = 0
      this.repopulate()
    }
    if (this.auto) this.stepAuto()
  }

  private stepHeld(): void {
    const p = this.pointer
    if (!p.down) return
    p.held += DT
    const grow = DT * 0.42
    for (const l of [this.holes, this.suns, this.tornadoes]) {
      for (const f of l) {
        if (!f.held) continue
        f.size = Math.min(1, f.size + grow)
        f.tx = p.x
        f.ty = Math.min(p.y, this.bounds.b - 6)
      }
    }
    if (this.tool === 'bolt') {
      this.boltT += DT
      // Spaced in real time, whatever the simulation speed.
      if (this.boltT > 0.5 * Math.max(0.6, this.speed)) {
        this.boltT = 0
        this.strike(p.x, p.y)
      }
    }
    if (this.aim.on) {
      this.aim.x = p.x
      this.aim.y = p.y
      this.aim.t += DT
    }
    if (this.tool === 'ice') Object.assign(this.frost, { on: true, x: p.x, y: p.y, t: Math.max(this.frost.t, 0.12) })
    // Dragging through water pushes it along.
    const w = this.water[this.floor]
    if (w.active) {
      const [s, d] = toEdge(this.floor, this.bounds, p.x, p.y)
      const [os] = toEdge(this.floor, this.bounds, p.px, p.py)
      const v = (s - os) / DT
      if (Math.abs(v) > 30 && d < w.depthAt(s)) {
        const i = Math.max(1, Math.min(w.u.length - 2, Math.round(s / w.dx)))
        for (let k = -3; k <= 3; k++) {
          const j = i + k
          if (j > 0 && j < w.u.length - 1) w.u[j] += (Math.max(-500, Math.min(500, v)) - w.u[j]) * 0.18
        }
      }
    }
    p.px = p.x
    p.py = p.y
  }

  private stepWater(): void {
    const { bounds, rng } = this
    const g = GRAVITY * 0.7
    let surging = false
    for (let i = this.surges.length - 1; i >= 0; i--) {
      const s = this.surges[i]
      s.t += DT
      const w = this.water[s.edge]
      const deep = s.edge < 2 ? bounds.b - bounds.t : bounds.r - bounds.l
      const H = Math.min(330, deep * 0.4) * s.power * Math.min(1, 0.3 + s.t * 2.2)
      const over = s.t > s.max || (!s.held && s.t > 0.85) || w.volume > w.length * Math.min(260, deep * 0.32)
      if (over || s.edge !== this.floor) {
        this.surges.splice(i, 1)
        continue
      }
      surging = true
      const n = w.h.length
      const V = 560 * (s.low ? 1 : -1)
      for (let k = 0; k < 7; k++) {
        const c = s.low ? k : n - 1 - k
        if (w.h[c] < H) {
          w.volume += (H - w.h[c]) * w.dx
          w.h[c] = H
        }
        const f = s.low ? k + 1 : n - 1 - k
        w.u[f] = V
        w.foam[c] = 0.6
      }
      w.peak = Math.max(w.peak, H)
    }
    for (const w of this.water) {
      if (!w.active) {
        if (w.volume > 0 && !surging) w.clear()
        continue
      }
      const [nx, ny] = w.edge === 0 ? [0, 1] : w.edge === 1 ? [0, -1] : w.edge === 2 ? [-1, 0] : [1, 0]
      const into = this.gx * nx + this.gy * ny
      const along = w.edge < 2 ? this.gx : this.gy
      const leaving = into < 0.12
      const before = w.volume
      w.step(DT, along * g * 0.8, Math.max(0.1, into) * g, leaving ? 3 : surging ? 0.02 : 0.16 + (w.peak < 60 ? 0.35 : 0))
      if (leaving) {
        // Gravity turned away: the water lets go, falls, and gathers on the new floor.
        const lost = Math.max(0, before - w.volume)
        const to = this.water[this.floor]
        for (let k = 0; k < 5; k++) {
          const s = rng.range(0, w.length)
          const d = w.depthAt(s)
          if (d < 2) continue
          const [x, y] = fromEdge(w.edge, bounds, s, d)
          this.parts.emit(P.drop, x, y, this.gx * 160 + rng.spread(70), this.gy * 160 + rng.spread(70), rng.range(3, 7), 1.1)
          const [ts] = toEdge(this.floor, bounds, x, y)
          to.pour(ts, (lost * 0.7) / 5, 40, 0)
        }
      }
      this.spray(w)
    }
  }

  private spray(w: Water): void {
    const { rng, bounds } = this
    if (w.peak < 14) return
    for (let k = 0; k < 7; k++) {
      const i = 1 + rng.int(w.h.length - 2)
      const drop = Math.abs(w.h[i] - w.h[i + 1]) + Math.abs(w.h[i] - w.h[i - 1])
      if (drop < 9 || w.h[i] < 14) continue
      const [x, y] = fromEdge(w.edge, bounds, (i + rng.next()) * w.dx, w.h[i])
      const v = w.u[i]
      const up = rng.range(60, 200)
      const ax = w.edge < 2 ? v : 0
      const ay = w.edge < 2 ? 0 : v
      this.parts.emit(P.drop, x, y, ax * 1.1 - this.gx * up, ay * 1.1 - this.gy * up, rng.range(2, 6), 0.9)
      if (rng.chance(0.3)) this.parts.emit(P.steam, x, y, ax * 0.5, ay * 0.5, rng.range(12, 26), 0.8)
    }
  }

  private stepAuto(): void {
    this.autoT -= DT
    if (this.autoT > 0) return
    const { rng, bounds } = this
    this.autoT = rng.range(1, 2.1)
    const x = rng.range(50, bounds.r - 50)
    const y = rng.range(bounds.b * 0.12, bounds.b * 0.85)
    const s = rng.range(0.4, 0.85)
    const r = rng.next()
    if (r < 0.17) this.addHole(x, y, s, false)
    else if (r < 0.33) this.addSun(x, y, s, false)
    else if (r < 0.55) this.strike(x, y)
    else if (r < 0.7) this.addTornado(x, y, s, false)
    else if (r < 0.8) this.addWave(rng.chance(0.5), rng.range(0.6, 1), false)
    else if (r < 0.92) this.addMeteor(x, bounds.b, s)
    else Object.assign(this.frost, { on: true, x, y, t: 1 })
  }

  light(x: number, y: number, r: number, cr: number, cg: number, cb: number): void {
    if (this.lights.length < 48) this.lights.push({ x, y, r, cr, cg, cb })
  }
}

const SPEC_GROUND = new Set<Kind>([...GROUND_KINDS, 'chunk', 'orb'])

/** Preferred height band of each flyer, as fractions from the top. */
export function band(k: Kind): [number, number] {
  switch (k) {
    case 'satellite': return [0.08, 0.24]
    case 'asteroid': return [0.07, 0.3]
    case 'saucer': return [0.16, 0.5]
    case 'plane': return [0.3, 0.55]
    case 'blimp': return [0.32, 0.56]
    case 'cloud': return [0.52, 0.76]
    default: return [0.3, 0.6]
  }
}
