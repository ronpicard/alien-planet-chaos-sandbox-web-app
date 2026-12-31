import { DT, GRAVITY, MAX_BOLTS, SPEC } from './config'
import { P } from './particles'
import { wake } from './physics'
import type { Body, Bolt } from './types'
import { toEdge } from './water'
import type { World } from './world'

const TAU = Math.PI * 2
const BURNABLE = new Set(['alien', 'pet', 'car', 'plant', 'building', 'plane', 'blimp', 'saucer', 'satellite', 'chunk'])

export function ignite(w: World, b: Body, amount: number): void {
  if (!BURNABLE.has(b.kind) || b.wet > 0.2) return
  if (b.frozen > 0) {
    b.frozen = Math.max(0, b.frozen - amount * 3)
    if (b.frozen === 0) w.say(b, 'thaw', 0.6, 2)
    return
  }
  b.heat += amount
  if (b.heat > 1 && b.burn <= 0) {
    b.burn = 0.001
    w.chaos.add(25, 'fire')
    w.say(b, 'burn', 0.7, 3)
  }
}

/** Adds a push and remembers it, so rooted things can be torn loose by it. */
function push(b: Body, ax: number, ay: number): void {
  b.vx += ax * DT
  b.vy += ay * DT
  b.pull += Math.hypot(ax, ay)
}

export function applyEffects(w: World, b: Body): void {
  const light = b.kind === 'cloud' ? 0.35 : 1
  let stretch = 0
  if (b.sink > 0) {
    const h = w.holes.find((o) => o.id === b.captor && o.white < 0)
    if (!h) {
      // The hole closed first: let go, whole again.
      b.sink = 0
      b.captor = 0
    } else {
      b.sink += DT * 3
      const dx = h.x - b.x
      const dy = h.y - b.y
      b.x = Math.max(1, Math.min(w.bounds.r - 1, b.x + dx * 0.16 - dy * 0.1))
      b.y = Math.max(1, Math.min(w.bounds.b - 1, b.y + dy * 0.16 + dx * 0.1))
      b.vx = b.vy = 0
      b.sang = Math.atan2(dy, dx)
      b.stretch = Math.min(2.4, b.stretch + DT * 7)
      if (b.sink >= 1) {
        b.alive = false
        h.eaten++
        h.size = Math.min(1.25, h.size + b.mass * 0.0011)
        if (b.kind !== 'chunk' && b.kind !== 'orb' && b.kind !== 'building' && b.kind !== 'cloud' && b.kind !== 'plant' && b.kind !== 'meteor') {
          h.stored.push(b.kind)
          if (h.stored.length > 9) h.stored.shift()
        }
        w.chaos.add(b.kind === 'orb' ? 4 : b.kind === 'chunk' ? 8 : 35, 'swallow')
      }
      return
    }
  }

  for (const h of w.holes) {
    const dx = h.x - b.x
    const dy = h.y - b.y
    const d = Math.hypot(dx, dy) || 0.001
    if (h.white >= 0) {
      if (d < 300) {
        const f = (1 - d / 300) * 2200 * (1 - h.white)
        push(b, (-dx / d) * f, (-dy / d) * f)
        wake(b)
      }
      continue
    }
    const reach = h.r * 8 + 60
    if (d > reach || h.r < 5) continue
    const x = h.r / d
    // Falls off like gravity, eased to nothing at the edge of its reach.
    const f = Math.min(9500, 17500 * Math.pow(x, 1.55)) * (1 - d / reach) * light
    const nx = dx / d
    const ny = dy / d
    push(b, nx * f - ny * f * 0.42, ny * f + nx * f * 0.42)
    if (f > 260) wake(b)
    const s = Math.min(2.2, Math.pow(2.1 * x, 3) * 0.8)
    if (s > stretch) {
      stretch = s
      b.sang = Math.atan2(dy, dx)
    }
    if (d < h.r * 4) {
      w.say(b, 'suck', 0.05, 3)
      b.air = 1
    }
    if (d < h.r * 1.08 + b.r * 0.18 && !b.anchored) {
      b.sink = 0.001
      b.captor = h.id
      b.asleep = false
      return
    }
  }
  b.stretch += (stretch - b.stretch) * 0.25
  if (b.stretch < 0.004) b.stretch = 0

  for (const s of w.suns) {
    const dx = s.x - b.x
    const dy = s.y - b.y
    const d = Math.hypot(dx, dy) || 0.001
    const reach = s.r * 4.2
    if (d > reach) continue
    const f = Math.min(1500, 1900 * Math.pow(s.r / d, 1.6)) * (1 - d / reach) * light
    push(b, (dx / d) * f, (dy / d) * f)
    if (f > 200) wake(b)
    const heat = Math.max(0, 1 - (d - s.r) / (s.r * 2.1))
    if (heat > 0) ignite(w, b, heat * DT * 2.6)
    if (d < s.r * 0.95 && b.kind !== 'cloud') {
      if (b.kind === 'building') {
        b.hp -= 260 * DT
        continue
      }
      for (let i = 0; i < 7; i++) w.parts.emit(P.ember, b.x, b.y, w.rng.spread(160), w.rng.spread(160), w.rng.range(2, 5), 0.8)
      w.parts.emit(P.smoke, b.x, b.y, 0, -20, b.r * 0.6, 1)
      b.alive = false
      w.chaos.add(b.kind === 'orb' ? 4 : 30, 'melt')
      return
    }
  }

  for (const t of w.tornadoes) {
    const rx = b.x - t.x
    const ry = b.y - t.y
    const up = rx * t.ux + ry * t.uy
    const lx = -t.uy
    const ly = t.ux
    const side = rx * lx + ry * ly
    if (up < -30 || up > t.len * 1.12) continue
    const k = Math.max(0, Math.min(1, up / t.len))
    const R = funnel(t.width, k)
    const a = Math.abs(side)
    const S = t.strength
    if (a > R + 230) continue
    const heavy = b.kind === 'building' ? 0.3 : b.kind === 'rock' || b.kind === 'asteroid' ? 0.6 : 1
    if (a > R * 1.35) {
      // Inflow: air rushing in along the ground.
      const f = (1 - (a - R) / 230) * 900 * S * (1 - k * 0.7) * heavy
      if (f > 0) {
        push(b, -Math.sign(side) * lx * f, -Math.sign(side) * ly * f)
        if (f > 200) wake(b)
      }
      if (b.kind === 'alien' || b.kind === 'pet') b.panic = Math.max(b.panic, 0.5)
      continue
    }
    wake(b)
    b.air = 1
    b.dizzy = Math.max(b.dizzy, 1.1)
    // Inside: circle the axis, seen edge-on as a swing from side to side, while being carried up.
    const phase = t.phase * (1.5 - k * 0.7) + b.seed * TAU
    const want = Math.cos(phase) * R * (0.65 + b.seed * 0.3)
    const lat = (want - side) * 46 - (b.vx * lx + b.vy * ly) * 5
    const lift = GRAVITY * (SPEC[b.kind].grav || b.stall > 0 ? 1 : 0) + (330 * (1 - k * 0.6) - (b.vx * t.ux + b.vy * t.uy)) * 4.5
    push(b, (lx * lat + t.ux * lift) * S * heavy, (ly * lat + t.uy * lift) * S * heavy)
    b.av += Math.sin(phase) * 22 * DT * S * heavy
    if (k > 0.93) {
      // Spat out of the top.
      push(b, lx * Math.sin(phase) * 9000 * S, ly * Math.sin(phase) * 9000 * S)
    }
    if (b.kind === 'building') b.hp -= 26 * DT * S * t.size
    if (b.stall <= 0 && !SPEC[b.kind].grav && b.kind !== 'asteroid' && b.kind !== 'cloud') b.stall = 1.6
    w.say(b, 'wind', 0.03, 3)
    if (w.rng.chance(0.01)) w.chaos.add(8, 'tornado')
  }

  b.wet = 0
  for (const wa of w.water) {
    if (!wa.active) continue
    const [s, d] = toEdge(wa.edge, w.bounds, b.x, b.y)
    const depth = wa.depthAt(s)
    const half = Math.min(b.hh, b.r)
    const sub = Math.max(0, Math.min(1, (depth - d + half) / (2 * half)))
    if (sub <= 0) continue
    b.wet = Math.max(b.wet, sub)
    if (b.burn > 0 && sub > 0.25) {
      b.burn = 0
      for (let i = 0; i < 4; i++) w.parts.emit(P.steam, b.x, b.y, w.rng.spread(30), -40, 14, 1)
    }
    b.heat = 0
    const flow = wa.flowAt(s)
    const e = wa.edge
    const ux = e === 0 || e === 1 ? 0 : e === 2 ? 1 : -1
    const uy = e === 0 ? -1 : e === 1 ? 1 : 0
    const tx = e < 2 ? 1 : 0
    const ty = e < 2 ? 0 : 1
    const vt = b.vx * tx + b.vy * ty
    const vn = b.vx * ux + b.vy * uy
    const into = Math.max(0, -(w.gx * ux + w.gy * uy))
    const buoy = b.kind === 'meteor' ? 0 : (GRAVITY * into * sub) / Math.max(0.3, SPEC[b.kind].float)
    // Water drags things towards its own speed; bigger things catch more slowly.
    const drag = (b.kind === 'building' ? 2.2 : 5.5) * sub
    const ft = (flow - vt) * drag
    const fn = buoy * (SPEC[b.kind].grav || b.stall > 0 ? 1 : 0.4) - vn * 3.4 * sub
    push(b, tx * ft + ux * fn, ty * ft + uy * fn)
    if (Math.abs(ft) > 120) wake(b)
    b.av *= 1 - 2.4 * sub * DT
    if (sub > 0.15 && vn < -190 && b.age > 0.3 && sub < 0.75) {
      // Splash: the body shoves water aside.
      wa.kick(s, 46 + b.r, Math.min(260, -vn * 0.4))
      for (let i = 0; i < 5; i++) {
        w.parts.emit(P.drop, b.x, b.y + uy * 4, ux * 150 + tx * w.rng.spread(150), uy * 230 * w.rng.next() + ty * w.rng.spread(150), w.rng.range(2, 5), 0.8)
      }
    }
    if (Math.abs(flow) > 170 || sub > 0.8) w.say(b, 'wave', 0.02, 3)
    if (b.kind === 'building' && Math.abs(flow) > 200) b.hp -= Math.abs(flow) * 0.11 * sub * DT * 2
    if (Math.abs(flow) > 220 && w.rng.chance(0.012)) w.chaos.add(10, 'flood')
  }

  if (b.anchored && b.pull > 0) {
    const need = b.kind === 'plant' ? 1700 + b.seed * 900 : 5200
    // Lean with the push before `behave` zeroes the motion.
    b.swayV += (b.vx * w.gy - b.vy * w.gx) * 0.06
    if (b.pull > need && b.grow >= 1) {
      if (b.kind === 'plant') {
        b.anchored = false
        b.life = b.age + 9
        w.chaos.add(10, 'uproot')
        for (let i = 0; i < 5; i++) w.parts.emit(P.debris, b.x, b.y + b.hh, w.rng.spread(90), -w.rng.range(20, 160), 3, 0.9, 0.1)
      } else b.hp -= (b.pull - need) * 0.15 * DT
    }
  }
}

/** Funnel half-width: narrow at the foot, flaring to the cloud. */
export function funnel(width: number, k: number): number {
  return width * (0.16 + 0.84 * Math.pow(k, 1.5))
}

export function stepHoles(w: World): void {
  const { holes, rng } = w
  for (let i = holes.length - 1; i >= 0; i--) {
    const h = holes[i]
    h.px = h.x
    h.py = h.y
    h.age += DT
    h.spin += DT
    h.tx = Math.max(6, Math.min(w.bounds.r - 6, h.tx))
    h.ty = Math.max(6, Math.min(w.bounds.b - 6, h.ty))
    h.x += (h.tx - h.x) * 0.12
    h.y += (h.ty - h.y) * 0.12
    if (h.white >= 0) {
      h.white += DT / 1.5
      h.r *= 0.985
      w.light(h.x, h.y, 420 * (1 - h.white), 1.5, 1.3, 2)
      if (h.stored.length && rng.chance(0.16)) {
        // White hole: a few of the swallowed come back out.
        const kind = h.stored.pop()!
        const a = rng.range(0, TAU)
        const o = w.spawn(kind, h.x + Math.cos(a) * 14, h.y + Math.sin(a) * 14)
        if (o) {
          o.vx = Math.cos(a) * 480
          o.vy = Math.sin(a) * 480
          o.av = rng.spread(8)
          o.grow = 0.1
          o.dizzy = 1.5
          if (SPEC[kind].grav === 0 && kind !== 'asteroid') o.stall = 0.7
        }
      }
      if (rng.chance(0.7)) {
        const a = rng.range(0, TAU)
        w.parts.emit(P.glow, h.x, h.y, Math.cos(a) * 260, Math.sin(a) * 260, rng.range(3, 7), 0.8, 0.8)
      }
      if (h.white >= 1) holes.splice(i, 1)
      continue
    }
    if (!h.held) h.life -= DT
    const max = 16 + 50 * h.size
    const fade = Math.min(1, h.life / 1.1)
    h.r += (max * Math.max(0.12, fade) - h.r) * 0.09
    w.light(h.x, h.y, h.r * 7, 1.15, 0.5, 0.55)
    w.trauma = Math.max(w.trauma, 0.16 * h.size)
    // Matter drawn into the disc.
    if (rng.chance(0.75)) {
      const a = rng.range(0, TAU)
      const R = h.r * rng.range(3.5, 7)
      const x = h.x + Math.cos(a) * R
      const y = h.y + Math.sin(a) * R
      w.parts.emit(P.glow, x, y, -Math.cos(a) * R * 1.5 - Math.sin(a) * R, -Math.sin(a) * R * 1.5 + Math.cos(a) * R, rng.range(1.5, 3.5), 0.9, rng.chance(0.5) ? 0.05 : 0.9)
    }
    for (const wa of w.water) {
      if (!wa.active) continue
      const [s, d] = toEdge(wa.edge, w.bounds, h.x, h.y)
      if (d < h.r * 7) {
        const got = wa.boil(s, h.r * 3.4, DT * 2.2)
        if (got > 5) w.parts.emit(P.drop, h.x + rng.spread(h.r * 2), h.y + Math.min(d, h.r * 3) * w.gy, 0, -260 * w.gy, 4, 0.5)
      }
    }
    if (h.life <= 0) {
      h.white = 0
      h.held = false
      w.ripple(h.x, h.y, 620, 0.9, 1)
      w.pulse(0.3)
      w.shake(0.35)
      w.chaos.add(40, 'swallow')
    }
  }
  // Two holes that meet become one, area adding to area.
  for (let i = 0; i < holes.length; i++) {
    for (let j = i + 1; j < holes.length; j++) {
      const a = holes[i]
      const b = holes[j]
      if (a.white >= 0 || b.white >= 0) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 1
      const reach = (a.r + b.r) * 5
      if (d < reach) {
        const pull = (1 - d / reach) * 150 * DT
        if (!a.held) {
          a.tx += ((dx - dy * 0.8) / d) * pull * 2
          a.ty += ((dy + dx * 0.8) / d) * pull * 2
        }
        if (!b.held) {
          b.tx -= ((dx - dy * 0.8) / d) * pull * 2
          b.ty -= ((dy + dx * 0.8) / d) * pull * 2
        }
      }
      if (d < (a.r + b.r) * 0.85) {
        a.size = Math.min(1.45, Math.hypot(a.size, b.size))
        a.life = Math.max(a.life, 4)
        a.stored.push(...b.stored)
        a.stored.length = Math.min(9, a.stored.length)
        a.held = a.held || b.held
        holes.splice(j, 1)
        w.ripple(a.x, a.y, 760, 1.2, 1.4)
        w.shake(0.7)
        w.pulse(0.35)
        w.chaos.add(260, 'merger')
        return
      }
    }
  }
}

export function stepSuns(w: World): void {
  const { suns, rng } = w
  for (let i = suns.length - 1; i >= 0; i--) {
    const s = suns[i]
    s.px = s.x
    s.py = s.y
    s.age += DT
    if (!s.held) s.life -= DT
    s.tx = Math.max(6, Math.min(w.bounds.r - 6, s.tx))
    s.ty = Math.max(6, Math.min(w.bounds.b - 6, s.ty))
    s.x += (s.tx - s.x) * 0.12
    s.y += (s.ty - s.y) * 0.12
    for (const h of w.holes) {
      if (h.white >= 0) continue
      const dx = h.x - s.x
      const dy = h.y - s.y
      const d = Math.hypot(dx, dy) || 1
      const reach = h.r * 8
      if (d > reach) continue
      s.tx += ((dx - dy * 0.7) / d) * 130 * DT * (1 - d / reach) * 3
      s.ty += ((dy + dx * 0.7) / d) * 130 * DT * (1 - d / reach) * 3
      if (d < h.r * 4 + s.r) {
        // The hole strips the star.
        s.size -= DT * 0.25
        h.size = Math.min(1.35, h.size + DT * 0.06)
        for (let k = 0; k < 3; k++) {
          const a = Math.atan2(dy, dx) + rng.spread(0.5)
          w.parts.emit(P.ember, s.x + Math.cos(a) * s.r, s.y + Math.sin(a) * s.r, dx * 2.2 - dy, dy * 2.2 + dx, rng.range(3, 6), 0.6)
        }
        if (s.size < 0.12 || d < h.r) s.life = Math.min(s.life, 0.01)
      }
    }
    const fade = Math.min(1, s.life / 0.8)
    const max = (24 + 52 * Math.max(0, s.size)) * (0.25 + 0.75 * Math.max(0, fade))
    s.r += (max - s.r) * 0.08
    w.light(s.x, s.y, s.r * 9 + 160, 2.6, 1.5, 0.62)
    if (rng.chance(0.5)) {
      const a = rng.range(0, TAU)
      w.parts.emit(P.ember, s.x + Math.cos(a) * s.r, s.y + Math.sin(a) * s.r, Math.cos(a) * rng.range(30, 140), Math.sin(a) * rng.range(30, 140), rng.range(1.5, 4), 1.2)
    }
    for (const wa of w.water) {
      if (!wa.active) continue
      const [q, d] = toEdge(wa.edge, w.bounds, s.x, s.y)
      if (d - wa.depthAt(q) < s.r * 2.4 && wa.boil(q, s.r * 2, DT * 1.5) > 2) {
        w.parts.emit(P.steam, s.x + rng.spread(s.r * 1.6), s.y + (d - wa.depthAt(q)) * w.gy, rng.spread(40), -60, rng.range(16, 32), 1.6)
      }
    }
    if (s.life <= 0) {
      suns.splice(i, 1)
      w.ripple(s.x, s.y, 560, 0.8, 0.8)
      w.shake(0.25)
      w.pulse(0.25)
      for (let k = 0; k < 34; k++) {
        const a = rng.range(0, TAU)
        const v = rng.range(60, 460)
        w.parts.emit(P.ember, s.x, s.y, Math.cos(a) * v, Math.sin(a) * v, rng.range(2, 6), rng.range(0.6, 1.6))
      }
      w.chaos.add(40, 'nova')
    }
  }
}

export function stepTornadoes(w: World): void {
  const { tornadoes, rng, bounds } = w
  for (let i = tornadoes.length - 1; i >= 0; i--) {
    const t = tornadoes[i]
    t.age += DT
    if (!t.held) t.life -= DT
    t.ux += (-w.gx - t.ux) * 0.06
    t.uy += (-w.gy - t.uy) * 0.06
    const n = Math.hypot(t.ux, t.uy) || 1
    t.ux /= n
    t.uy /= n
    if (!t.held) {
      t.wander += DT * 0.8
      const v = Math.sin(t.wander) * 90 * DT
      t.tx += -t.uy * v
      t.ty += t.ux * v
    }
    // The foot sits where the pointer's plumb line meets the ground.
    const gx = -t.ux
    const gy = -t.uy
    const cx = Math.max(bounds.l + 5, Math.min(bounds.r - 5, t.tx))
    const cy = Math.max(bounds.t + 5, Math.min(bounds.b - 5, t.ty))
    t.tx = cx
    t.ty = cy
    const down = ray(cx, cy, gx, gy, bounds)
    const fx = cx + gx * down
    const fy = cy + gy * down
    if (t.age < 0.04) {
      t.x = fx
      t.y = fy
    }
    t.x += (fx - t.x) * 0.1
    t.y += (fy - t.y) * 0.1
    const room = ray(t.x + t.ux * 4, t.y + t.uy * 4, t.ux, t.uy, bounds)
    const len = Math.min(620, room * 0.94)
    const s = Math.min(1, t.age * 1.6) * Math.min(1, Math.max(0, t.life) / 1.2)
    t.len += (Math.max(60, len) - t.len) * 0.06
    t.width += (70 + 85 * t.size - t.width) * 0.06
    t.strength = s * (0.65 + 0.35 * t.size)
    t.phase += DT * 7.5
    w.trauma = Math.max(w.trauma, 0.12 * t.strength)
    if (rng.chance(0.8 * s)) {
      const o = rng.spread(t.width * 0.8)
      w.parts.emit(P.dust, t.x - t.uy * o, t.y + t.ux * o, -t.uy * -o * 2 + t.ux * 50, t.ux * -o * 2 + t.uy * 50, rng.range(14, 34), 1.1)
    }
    if (rng.chance(0.4 * s)) {
      const k = rng.next()
      const o = funnel(t.width, k) * (rng.chance(0.5) ? 1 : -1)
      w.parts.emit(rng.chance(0.4) ? P.leaf : P.debris, t.x + t.ux * k * t.len - t.uy * o, t.y + t.uy * k * t.len + t.ux * o, t.uy * o * 4 + t.ux * 120, -t.ux * o * 4 + t.uy * 120, rng.range(2, 5), 0.8, rng.next(), 6)
    }
    if (t.life <= 0) tornadoes.splice(i, 1)
  }
}

/** Distance from a point to the bounds along a unit direction. */
export function ray(x: number, y: number, dx: number, dy: number, b: { l: number; t: number; r: number; b: number }): number {
  let t = 1e9
  if (dx > 1e-4) t = Math.min(t, (b.r - x) / dx)
  if (dx < -1e-4) t = Math.min(t, (b.l - x) / dx)
  if (dy > 1e-4) t = Math.min(t, (b.b - y) / dy)
  if (dy < -1e-4) t = Math.min(t, (b.t - y) / dy)
  return Math.max(0, t === 1e9 ? 0 : t)
}

/** Midpoint-displacement path between two points. */
export function lightningPath(w: World, x0: number, y0: number, x1: number, y1: number, levels: number, rough: number): Float32Array {
  const n = (1 << levels) + 1
  const p = new Float32Array(n * 2)
  p[0] = x0
  p[1] = y0
  p[(n - 1) * 2] = x1
  p[(n - 1) * 2 + 1] = y1
  let step = n - 1
  let amp = Math.hypot(x1 - x0, y1 - y0) * rough
  while (step > 1) {
    const half = step >> 1
    for (let i = half; i < n; i += step) {
      const a = (i - half) * 2
      const b = (i + half) * 2
      const dx = p[b] - p[a]
      const dy = p[b + 1] - p[a + 1]
      const l = Math.hypot(dx, dy) || 1
      const o = w.rng.spread(amp)
      p[i * 2] = (p[a] + p[b]) / 2 - (dy / l) * o
      p[i * 2 + 1] = (p[a + 1] + p[b + 1]) / 2 + (dx / l) * o
    }
    amp *= 0.54
    step = half
  }
  return p
}

function addBolt(w: World, x0: number, y0: number, x1: number, y1: number, arc: boolean, delay: number): void {
  if (w.bolts.length >= MAX_BOLTS) w.bolts.shift()
  const pts = lightningPath(w, x0, y0, x1, y1, arc ? 4 : 6, arc ? 0.13 : 0.1)
  const n = pts.length / 2
  const b: Bolt = { pts, n, branches: [], age: -delay, life: arc ? 0.4 : 0.62, arc, gain: 1, x: x1, y: y1 }
  if (!arc) {
    const count = 4 + w.rng.int(4)
    for (let i = 0; i < count; i++) {
      const k = 4 + w.rng.int(n - 14)
      const bx = pts[k * 2]
      const by = pts[k * 2 + 1]
      const left = 1 - k / n
      const L = Math.hypot(x1 - x0, y1 - y0) * left * w.rng.range(0.3, 0.7)
      const a = Math.atan2(y1 - y0, x1 - x0) + w.rng.range(0.3, 0.95) * (w.rng.chance(0.5) ? 1 : -1)
      const bp = lightningPath(w, bx, by, bx + Math.cos(a) * L, by + Math.sin(a) * L, 4, 0.13)
      b.branches.push({ pts: bp, n: bp.length / 2, w: 0.55 })
      if (w.rng.chance(0.6)) {
        const m = 5 + w.rng.int(7)
        const a2 = a + w.rng.spread(0.8)
        const l2 = L * 0.5
        const tp = lightningPath(w, bp[m * 2], bp[m * 2 + 1], bp[m * 2] + Math.cos(a2) * l2, bp[m * 2 + 1] + Math.sin(a2) * l2, 3, 0.15)
        b.branches.push({ pts: tp, n: tp.length / 2, w: 0.32 })
      }
    }
  }
  w.bolts.push(b)
}

function zap(w: World, b: Body, fx: number, fy: number, power: number): void {
  const dx = b.x - fx
  const dy = b.y - fy
  const d = Math.hypot(dx, dy) || 1
  wake(b)
  if (b.anchored) b.swayV += w.rng.spread(8)
  else {
    b.vx += (dx / d) * 210 * power - w.gx * 230 * power
    b.vy += (dy / d) * 210 * power - w.gy * 230 * power
    b.av += w.rng.spread(7)
  }
  b.zap = 0.9
  b.dizzy = Math.max(b.dizzy, 1)
  if (b.frozen > 0) b.hp = -1
  else if (b.kind === 'plant') ignite(w, b, 1.2)
  else if (b.kind === 'building') {
    b.hp -= 24 * power
    if (w.rng.chance(0.4)) ignite(w, b, 1.2)
  } else if (b.kind === 'car' || b.kind === 'plane' || b.kind === 'blimp' || b.kind === 'satellite' || b.kind === 'saucer') {
    b.hp -= 26 * power
    b.stall = Math.max(b.stall, 1.5)
  }
  w.say(b, 'zap', 0.7, 4)
  w.chaos.add(30, 'zap')
  for (let i = 0; i < 6; i++) w.parts.emit(P.spark, b.x, b.y, w.rng.spread(260), w.rng.spread(260), w.rng.range(1.5, 3), 0.5, 0.55)
}

const DULL = new Set(['cloud', 'orb', 'chunk', 'rock', 'asteroid', 'meteor'])

/** A strike from the sky, then up to five jumps between whatever conducts nearby. */
export function strike(w: World, x: number, y: number): void {
  let first: Body | null = null
  let bd = 95
  for (const b of w.bodies) {
    if (!b.alive || DULL.has(b.kind) || b.sink > 0) continue
    const d = Math.hypot(b.x - x, b.y - y) - Math.min(b.hw, b.hh)
    if (d < bd) {
      bd = d
      first = b
    }
  }
  let tx = x
  let ty = y
  if (first) {
    // Tall things are hit at the top.
    const up = first.kind === 'building' || first.kind === 'plant' ? first.hh : 0
    tx = first.x - w.gx * up
    ty = first.y - w.gy * up
  } else if (Math.abs(w.gy) > 0.5 && w.gy > 0 && y > w.bounds.b - 160) ty = w.bounds.b
  addBolt(w, tx + w.rng.spread(140), -30, tx, ty, false, 0)
  w.pulse(0.55)
  w.shake(0.32)
  w.ripple(tx, ty, 520, 0.45, 0.45)
  for (let i = 0; i < 16; i++) {
    const a = w.rng.range(0, TAU)
    const v = w.rng.range(80, 420)
    w.parts.emit(P.spark, tx, ty, Math.cos(a) * v, Math.sin(a) * v, w.rng.range(1.5, 3.5), 0.6, 0.55)
  }
  const hit = new Set<number>()
  let cx = tx
  let cy = ty
  if (first) {
    hit.add(first.id)
    zap(w, first, tx, ty - 10, 1)
  }
  for (const b of w.bodies) {
    if (hit.has(b.id) || b.anchored) continue
    const d = Math.hypot(b.x - tx, b.y - ty)
    if (d > 90) continue
    wake(b)
    b.vx += ((b.x - tx) / (d + 1)) * 260
    b.vy += ((b.y - ty) / (d + 1)) * 260 - 60
  }
  // A strike on water shocks everything floating in it.
  for (const wa of w.water) {
    if (!wa.active) continue
    const [s, d] = toEdge(wa.edge, w.bounds, tx, ty)
    if (d > wa.depthAt(s) + 6) continue
    let n = 0
    for (const b of w.bodies) {
      if (b.wet < 0.15 || hit.has(b.id) || DULL.has(b.kind) || n >= 6 || Math.hypot(b.x - tx, b.y - ty) > 420) continue
      hit.add(b.id)
      n++
      addBolt(w, tx, ty, b.x, b.y, true, 0.04 * n)
      zap(w, b, tx, ty, 0.7)
    }
  }
  for (let j = 0; j < 5; j++) {
    let best: Body | null = null
    let dist = 215
    for (const b of w.bodies) {
      if (!b.alive || hit.has(b.id) || DULL.has(b.kind) || b.sink > 0) continue
      const d = Math.hypot(b.x - cx, b.y - cy)
      if (d < dist) {
        dist = d
        best = b
      }
    }
    if (!best) break
    hit.add(best.id)
    addBolt(w, cx, cy, best.x, best.y, true, 0.05 * (j + 1))
    zap(w, best, cx, cy, 0.8 - j * 0.1)
    cx = best.x
    cy = best.y
  }
  if (hit.size > 2) w.chaos.add(20 * hit.size, 'chain')
}

export function stepBolts(w: World): void {
  for (let i = w.bolts.length - 1; i >= 0; i--) {
    const b = w.bolts[i]
    b.age += DT
    if (b.age < 0) continue
    const t = b.age / b.life
    // One restrike, then a smooth fade.
    b.gain = Math.max(0, 1 - t) * (0.72 + 0.28 * Math.cos(t * 9))
    if (t >= 1) {
      w.bolts.splice(i, 1)
      continue
    }
    const k = b.gain * b.gain
    if (b.arc) w.light(b.x, b.y, 170, 0.6 * k, 1.1 * k, 1.9 * k)
    else {
      w.light(b.x, b.y, 620, 1.5 * k, 2 * k, 3 * k)
      const m = (b.n >> 1) * 2
      w.light(b.pts[m], b.pts[m + 1], 520, 0.8 * k, 1.1 * k, 1.8 * k)
    }
  }
}

export const FROST_R = 88

export function stepFreeze(w: World): void {
  const f = w.frost
  if (!f.on) return
  f.t -= DT
  if (f.t <= 0) {
    f.on = false
    return
  }
  const { rng } = w
  w.light(f.x, f.y, 330, 0.3, 1.15, 1.5)
  for (let i = 0; i < 2; i++) {
    const a = rng.range(0, TAU)
    const r = Math.sqrt(rng.next()) * FROST_R
    w.parts.emit(P.snow, f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, rng.spread(60), rng.spread(60), rng.range(2, 5), 1.1, 0.5, rng.spread(4))
  }
  for (const b of w.bodies) {
    const d = Math.hypot(b.x - f.x, b.y - f.y) - Math.min(b.hw, b.hh) * 0.7
    if (d > FROST_R || b.kind === 'orb' || b.kind === 'cloud' || b.sink > 0) continue
    b.heat = 0
    if (b.burn > 0) {
      b.burn = 0
      for (let i = 0; i < 5; i++) w.parts.emit(P.steam, b.x, b.y, rng.spread(40), -40, 14, 1)
    }
    if (b.kind === 'chunk' || b.kind === 'rock' || b.kind === 'meteor') continue
    if (b.frozen <= 0) {
      w.chaos.add(22, 'freeze')
      w.say(b, 'cold', 0.8, 3)
      for (let i = 0; i < 6; i++) w.parts.emit(P.shard, b.x + rng.spread(b.hw), b.y + rng.spread(b.hh), rng.spread(90), -rng.range(20, 130), rng.range(2, 4), 0.7, 0.5, rng.spread(8))
    }
    b.frozen = Math.min(7, b.frozen + DT * 9)
    if (!SPEC[b.kind].grav && b.kind !== 'asteroid') b.stall = Math.max(b.stall, 1)
  }
  for (const s of w.suns) if (Math.hypot(s.x - f.x, s.y - f.y) < FROST_R + s.r) s.life -= DT * 4
  for (const wa of w.water) {
    if (!wa.active) continue
    const [s, d] = toEdge(wa.edge, w.bounds, f.x, f.y)
    if (d > wa.depthAt(s) + FROST_R) continue
    const a = Math.max(0, Math.floor((s - FROST_R) / wa.dx))
    const e = Math.min(wa.ice.length - 1, Math.ceil((s + FROST_R) / wa.dx))
    for (let i = a; i <= e; i++) if (wa.h[i] > 1) wa.ice[i] = Math.min(1, wa.ice[i] + DT * 3)
  }
}
