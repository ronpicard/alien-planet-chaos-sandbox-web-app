import { describe, expect, it } from 'vitest'
import { makeBody } from './bodies'
import { DT, FLASH_GAP, MAX_BODIES, MAX_BOLTS, MAX_CHUNKS, MAX_HOLES, MAX_METEORS, MAX_PARTICLES, MAX_SUNS, MAX_TORNADOES, targets } from './config'
import { stepPhysics } from './physics'
import { Rng } from './rng'
import { layoutBubbles, type BubbleBox } from './speech'
import { TOOLS } from './types'
import { COLS, fromEdge, toEdge, Water } from './water'
import { World } from './world'

const inset = { top: 0, bottom: 60 }

function healthy(w: World): void {
  expect(w.faults).toBe(0)
  expect(w.bodies.length).toBeLessThanOrEqual(MAX_BODIES)
  expect(w.count('chunk')).toBeLessThanOrEqual(MAX_CHUNKS)
  expect(w.count('meteor')).toBeLessThanOrEqual(MAX_METEORS)
  expect(w.holes.length).toBeLessThanOrEqual(MAX_HOLES)
  expect(w.suns.length).toBeLessThanOrEqual(MAX_SUNS)
  expect(w.tornadoes.length).toBeLessThanOrEqual(MAX_TORNADOES)
  expect(w.bolts.length).toBeLessThanOrEqual(MAX_BOLTS)
  expect(w.parts.live).toBeLessThanOrEqual(MAX_PARTICLES)
  for (const b of w.bodies) {
    expect(Number.isFinite(b.x + b.y + b.ang + b.vx + b.vy + b.squash + b.sway + b.stretch)).toBe(true)
    if (b.kind === 'meteor' || b.kind === 'cloud') continue
    expect(b.x).toBeGreaterThanOrEqual(-1)
    expect(b.x).toBeLessThanOrEqual(w.bounds.r + 1)
    expect(b.y).toBeGreaterThanOrEqual(-1)
    expect(b.y).toBeLessThanOrEqual(w.bounds.b + 1)
  }
  for (const q of w.water) for (let i = 0; i < COLS; i++) expect(q.h[i]).toBeGreaterThanOrEqual(0)
}

describe('long runs', () => {
  it.each([
    [1400, 900, 1],
    [620, 1100, 2],
    [1500, 640, 3],
  ])('stays finite, bounded and in the world with every tool for 3 minutes (%i x %i)', (width, height, seed) => {
    const w = new World(width, height, seed, inset)
    const r = new Rng(seed + 50)
    w.auto = true
    for (let i = 0; i < 60 * 180; i++) {
      if (i % 40 === 0) {
        w.setTool(r.pick(TOOLS))
        w.pointerDown(r.range(0, width), r.range(0, height))
      }
      if (i % 40 < 30) w.pointerMove(r.range(0, width), r.range(0, height))
      if (i % 40 === 30) w.pointerUp()
      if (i % 700 === 0) {
        const [gx, gy] = r.pick([[0, 1], [0, -1], [1, 0], [-1, 0], [0, 1]] as const)
        w.setGravity(gx, gy)
      }
      if (i % 1100 === 500) w.rotDir = r.pick([-1, 1])
      if (i % 1100 === 700) w.rotDir = 0
      w.step()
      if (i % 120 === 0) healthy(w)
    }
    healthy(w)
  }, 60000)

  it('refills the world after it has been stripped bare', () => {
    const w = new World(1400, 900, 4, inset)
    w.bodies = []
    for (let i = 0; i < 60 * 60; i++) w.step()
    const t = targets(w.width)
    for (const k of ['alien', 'pet', 'car', 'building', 'plant', 'orb', 'saucer'] as const) {
      expect(w.count(k), k).toBeGreaterThanOrEqual(Math.ceil((t[k] ?? 0) * 0.8))
    }
  })
})

describe('time', () => {
  it('gives the same world for the same simulated time at any frame rate or speed', () => {
    const run = (fps: number, speed: number, seconds: number) => {
      const w = new World(1200, 800, 9, inset)
      w.speed = speed
      w.addHole(500, 400, 0.8, false)
      let steps = 0
      const real = w.step.bind(w)
      w.step = () => {
        steps++
        if (steps <= 240) real()
      }
      for (let i = 0; i < fps * seconds; i++) w.advance(1 / fps)
      expect(steps).toBeGreaterThanOrEqual(240)
      return w.bodies.map((b) => [b.kind, b.x, b.y]).sort()
    }
    const a = run(60, 1, 5)
    expect(run(144, 1, 5)).toEqual(a)
    expect(run(30, 4, 2)).toEqual(a)
    expect(run(60, 0.5, 10)).toEqual(a)
  })

  it('freezes when paused', () => {
    const w = new World(1200, 800, 9, inset)
    w.paused = true
    const t = w.time
    for (let i = 0; i < 60; i++) w.advance(1 / 60)
    expect(w.time).toBe(t)
  })

  it('never pulses the whole scene more than 3 times per second, even at 4x with constant strikes', () => {
    const w = new World(1200, 800, 5, inset)
    w.speed = 4
    const at: number[] = []
    // Log the exact moment of each pulse, whichever call caused it.
    const pulse = w.pulse.bind(w)
    w.pulse = (amp) => {
      const before = w.flashes
      pulse(amp)
      if (w.flashes > before) at.push(w.real)
    }
    for (let i = 0; i < 60 * 20; i++) {
      w.strike(600, 700)
      w.advance(1 / 60)
    }
    expect(at.length).toBeGreaterThan(10)
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(FLASH_GAP - 1e-6)
    expect(1 / FLASH_GAP).toBeLessThan(3)
  })
})

describe('reset', () => {
  it('clears every effect and returns to the starting population and settings', () => {
    const w = new World(1400, 900, 6, inset)
    w.auto = true
    for (const t of TOOLS) {
      w.setTool(t)
      w.pointerDown(600, 500)
      for (let i = 0; i < 30; i++) w.step()
    }
    w.setGravity(1, 0)
    w.reset()
    expect(w.holes.length + w.suns.length + w.tornadoes.length + w.bolts.length + w.ripples.length + w.blasts.length).toBe(0)
    expect(w.parts.live).toBe(0)
    for (const q of w.water) expect(q.volume).toBe(0)
    expect([w.gx, w.gy, w.auto, w.tool, w.pointer.down, w.aim.on, w.frost.on]).toEqual([0, 1, false, 'bh', false, false, false])
    expect(w.chaos.score + w.chaos.meter).toBe(0)
    expect(w.count('chunk') + w.count('meteor')).toBe(0)
    const t = targets(w.width)
    for (const k of ['alien', 'pet', 'car', 'plant', 'orb', 'blimp'] as const) expect(w.count(k)).toBe(t[k])
  })
})

describe('physics', () => {
  it('drops a box onto the floor and lets it settle flat, without sinking or bouncing forever', () => {
    const b = makeBody('chunk', 200, 100, new Rng(1))
    b.hw = 20
    b.hh = 14
    b.r = Math.hypot(20, 14)
    b.ang = 0.5
    const box = { l: 0, t: 0, r: 400, b: 400 }
    for (let i = 0; i < 360; i++) {
      if (!b.asleep) b.vy += 1050 * DT
      stepPhysics([b], box, 0, 1)
    }
    const flat = Math.abs(Math.sin(b.ang * 2))
    expect(flat).toBeLessThan(0.05)
    expect(b.asleep).toBe(true)
    const half = Math.abs(Math.cos(b.ang)) > 0.7 ? 14 : 20
    expect(b.y).toBeGreaterThan(400 - half - 2)
    expect(b.y).toBeLessThan(400 - half + 2.5)
  })

  it('holds up a stack of boxes', () => {
    const rng = new Rng(2)
    const bs = [0, 1, 2, 3, 4].map((i) => {
      const b = makeBody('chunk', 200, 400 - 15 - i * 31, rng)
      b.hw = 20
      b.hh = 15
      b.r = 25
      return b
    })
    const all = bs.slice()
    for (let i = 0; i < 300; i++) {
      for (const b of all) if (!b.asleep) b.vy += 1050 * DT
      stepPhysics(all, { l: 0, t: 0, r: 400, b: 400 }, 0, 1)
    }
    bs.forEach((b, i) => {
      expect(Math.abs(b.x - 200)).toBeLessThan(4)
      expect(Math.abs(b.y - (400 - 15 - i * 30))).toBeLessThan(5)
    })
  })

  it('conserves momentum when two free circles collide', () => {
    const rng = new Rng(3)
    const a = makeBody('orb', 100, 100, rng)
    const b = makeBody('orb', 111, 101, rng)
    a.vx = 300
    b.vx = -120
    const p0 = a.mass * a.vx + b.mass * b.vx
    const list = [a, b]
    for (let i = 0; i < 20; i++) stepPhysics(list, { l: 0, t: 0, r: 1000, b: 1000 }, 0, 1)
    expect(a.mass * a.vx + b.mass * b.vx).toBeCloseTo(p0, 3)
    expect(a.vx).toBeLessThan(b.vx)
  })
})

describe('water', () => {
  const pool = () => {
    const q = new Water(0)
    q.resize({ l: 0, t: 0, r: 1400, b: 800 })
    return q
  }
  it('keeps its volume and levels out', () => {
    const q = pool()
    q.pour(200, 90000, 120, 0)
    const v0 = q.volume
    for (let i = 0; i < 60 * 60; i++) q.step(DT, 0, 735, 0)
    expect(Math.abs(q.volume - v0) / v0).toBeLessThan(0.02)
    const mean = q.volume / q.length
    for (let i = 0; i < COLS; i++) expect(Math.abs(q.h[i] - mean)).toBeLessThan(mean * 0.15)
  })
  it('runs a wave across the world', () => {
    const w = new World(1400, 900, 8, inset)
    w.addWave(true, 1, false)
    let far = 0
    for (let i = 0; i < 60 * 5; i++) {
      w.step()
      far = Math.max(far, w.water[0].depthAt(1300))
    }
    expect(far).toBeGreaterThan(40)
  })
  it('converts edge coordinates both ways', () => {
    const b = { l: 0, t: 0, r: 1400, b: 800 }
    for (const e of [0, 1, 2, 3] as const) {
      const [s, d] = toEdge(e, b, 320, 210)
      const [x, y] = fromEdge(e, b, s, d)
      expect(x).toBeCloseTo(320)
      expect(y).toBeCloseTo(210)
    }
  })
  it('floats creatures and moves off a floor that is no longer down', () => {
    const w = new World(1400, 900, 8, inset)
    w.addWave(true, 1, false)
    for (let i = 0; i < 100; i++) w.step()
    expect(w.water[0].volume).toBeGreaterThan(1000)
    w.setGravity(0, -1)
    for (let i = 0; i < 240; i++) w.step()
    expect(w.water[0].volume).toBeLessThan(200)
    expect(w.water[1].volume).toBeGreaterThan(1000)
  })
})

describe('tools', () => {
  const near = (tool: (w: World) => void, seconds: number) => {
    const w = new World(1400, 900, 12, inset)
    for (let i = 0; i < 60; i++) w.step()
    tool(w)
    for (let i = 0; i < seconds * 60; i++) w.step()
    return w
  }
  it('black hole swallows and stretches, then gives some back', () => {
    const w = new World(1400, 900, 12, inset)
    let most = 0
    let eaten = 0
    const h = w.addHole(700, 700, 1, false)
    for (let i = 0; i < 60 * 6; i++) {
      w.step()
      eaten = Math.max(eaten, h.eaten)
      for (const b of w.bodies) most = Math.max(most, b.stretch)
    }
    expect(eaten).toBeGreaterThan(5)
    expect(most).toBeGreaterThan(0.8)
    for (let i = 0; i < 60 * 4; i++) w.step()
    expect(w.holes.length).toBe(0)
    for (const b of w.bodies) expect(b.sink).toBe(0)
  })
  it('holes that meet merge', () => {
    const w = near((q) => {
      q.addHole(600, 400, 0.8, false)
      q.addHole(690, 400, 0.8, false)
    }, 2.5)
    expect(w.holes.length).toBe(1)
    expect(w.holes[0].size).toBeGreaterThan(1)
  })
  it('sun sets things alight', () => {
    const w = new World(1400, 900, 12, inset)
    w.addSun(700, 740, 1, false)
    let lit = false
    for (let i = 0; i < 240; i++) {
      w.step()
      lit ||= w.bodies.some((b) => b.burn > 0)
    }
    expect(lit).toBe(true)
  })
  it('lightning jumps between victims', () => {
    const w = new World(1400, 900, 12, inset)
    const a = w.bodies.find((b) => b.kind === 'alien')!
    w.strike(a.x, a.y)
    expect(w.bolts.filter((b) => b.arc).length).toBeGreaterThan(0)
    expect(w.bodies.filter((b) => b.zap > 0).length).toBeGreaterThan(1)
  })
  it('tornado lifts creatures off the ground', () => {
    const w = new World(1400, 900, 12, inset)
    const a = w.bodies.find((b) => b.kind === 'alien')!
    w.addTornado(a.x, a.y, 1, false)
    let top = a.y
    for (let i = 0; i < 240; i++) {
      w.step()
      top = Math.min(top, a.y)
    }
    expect(w.bounds.b - top).toBeGreaterThan(150)
  })
  it('a planet left alone stays intact', () => {
    for (const width of [600, 1390]) {
      for (let seed = 1; seed < 7; seed++) {
        const w = new World(width, 870, seed, { top: 0, bottom: 97 })
        for (let i = 0; i < 900; i++) w.step()
        expect(w.chaos.score).toBe(0)
        expect(w.count('chunk')).toBe(0)
      }
    }
  })

  it('meteor turns a building into rubble', () => {
    const w = new World(1400, 900, 12, inset)
    const b = w.bodies.find((o) => o.kind === 'building')!
    w.addMeteor(b.x, b.y, 1)
    let rubble = 0
    for (let i = 0; i < 180; i++) {
      w.step()
      rubble = Math.max(rubble, w.count('chunk'))
    }
    expect(b.alive).toBe(false)
    expect(rubble).toBeGreaterThan(3)
  })
  it('freeze ray freezes, puts out fires, and wears off', () => {
    const w = new World(1400, 900, 12, inset)
    const a = w.bodies.find((o) => o.kind === 'alien')!
    a.burn = 1
    w.tool = 'ice'
    w.pointerDown(a.x, a.y)
    for (let i = 0; i < 40; i++) w.step()
    w.pointerUp()
    expect(a.frozen).toBeGreaterThan(1)
    expect(a.burn).toBe(0)
    for (let i = 0; i < 60 * 9; i++) w.step()
    expect(a.frozen).toBe(0)
  })
  it('turning gravity over tears buildings off the ground', () => {
    const w = near((q) => q.setGravity(0, -1), 3)
    expect(w.bodies.filter((b) => b.kind === 'building' && b.y > 600).length).toBe(0)
  })
})

describe('speech bubbles', () => {
  it('never overlap and never leave the screen', () => {
    const r = new Rng(77)
    for (let n = 0; n < 400; n++) {
      const W = r.range(320, 1440)
      const items: BubbleBox[] = Array.from({ length: 14 }, (_, id) => ({
        id, ax: r.range(-10, W + 10), ay: r.range(0, 600), w: r.range(40, 170), h: 26, lift: r.range(10, 60), prio: r.int(4), slot: r.int(9),
      }))
      const out = layoutBubbles(items, W, 50, 560, 6)
      expect(out.length).toBeGreaterThan(0)
      for (const p of out) {
        const w = items[p.id].w
        expect(p.x).toBeGreaterThanOrEqual(0)
        expect(p.x + w).toBeLessThanOrEqual(W)
        expect(p.y).toBeGreaterThanOrEqual(50)
        expect(p.y + 26).toBeLessThanOrEqual(560)
        for (const q of out) {
          if (p === q) continue
          expect(p.x + w <= q.x || q.x + items[q.id].w <= p.x || p.y + 26 <= q.y || q.y + 26 <= p.y).toBe(true)
        }
      }
    }
  })
})
