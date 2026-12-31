import { DT, SPEC } from './config'
import { P } from './particles'
import type { Body } from './types'
import type { World } from './world'
import { band } from './world'

const PI = Math.PI
const wrap = (a: number) => a - Math.round(a / (2 * PI)) * 2 * PI

/** Gravity, moods and movement for one body. */
export function behave(w: World, b: Body, g: number): void {
  if (b.sink > 0 || b.kind === 'meteor') return
  const spec = SPEC[b.kind]
  const { rng } = w
  if (b.anchored) {
    b.vx = b.vy = 0
    b.gait += DT
    const lean = -Math.sin(b.ang) * w.gx + Math.cos(b.ang) * w.gy
    if (b.kind === 'plant' && lean < 0.6) {
      b.anchored = false
      b.life = b.age + 9
    }
    return
  }
  if (b.asleep) return
  const falls = spec.grav > 0 || b.stall > 0 || b.frozen > 0
  if (falls && b.kind !== 'cloud') {
    b.vx += w.gx * g * DT
    b.vy += w.gy * g * DT
  }
  if (b.panic > 0) b.panic -= DT
  if (b.dizzy > 0) b.dizzy -= DT
  if (b.frozen > 0) return

  switch (b.kind) {
    case 'alien':
    case 'pet':
      creature(w, b)
      break
    case 'car':
      car(w, b)
      break
    case 'orb':
      break
    case 'plant':
    case 'rock':
    case 'chunk':
    case 'building':
      b.vx *= 1 - 0.1 * DT
      break
    default:
      flyer(w, b, falls)
  }

  if (b.kind !== 'orb' && b.sayT <= 0) {
    const tilted = w.gy < 0.9
    if (rng.chance(tilted ? 0.0022 : 0.00065)) w.say(b, tilted ? 'tilt' : 'idle', 1, 0)
  }
  if (!falls) return
  // Terminal velocity in air.
  b.vx *= 1 - 0.12 * DT
  b.vy *= 1 - 0.12 * DT
}

function upright(w: World, b: Body, rate: number): number {
  const want = Math.atan2(w.gy, w.gx) - PI / 2
  const diff = wrap(want - b.ang)
  b.av += (Math.max(-9, Math.min(9, diff * 11)) - b.av) * Math.min(1, rate * DT)
  return diff
}

function creature(w: World, b: Body): void {
  const { rng } = w
  // Along the ground, to the right when gravity points down.
  const tx = w.gy
  const ty = -w.gx
  let threat = 0
  let near = 1e9
  const see = (x: number, y: number, reach: number) => {
    const s = (x - b.x) * tx + (y - b.y) * ty
    const d = Math.hypot(x - b.x, y - b.y)
    if (d < reach && d < near) {
      near = d
      threat = s > 0 ? 1 : -1
    }
  }
  for (const h of w.holes) see(h.x, h.y, 360)
  for (const s of w.suns) see(s.x, s.y, 330)
  for (const t of w.tornadoes) see(t.x, t.y, 330)
  if (w.aim.on) see(w.aim.x, w.bounds.b, 220)
  if (threat) {
    b.panic = 0.8
    b.dir = -threat
    w.say(b, 'panic', 0.012, 2)
  }
  if (b.burn > 0) {
    b.panic = 0.5
    if (rng.chance(0.03)) b.dir *= -1
  }
  const grounded = b.air < 0.1
  if (b.wet > 0.3) {
    upright(w, b, 5)
    b.gait += DT * 9
    return
  }
  if (!grounded) {
    if (b.dizzy <= 0) upright(w, b, 1.6)
    b.gait += DT * 5
    return
  }
  if (b.dizzy > 0) {
    b.gait += DT * 2
    return
  }
  const diff = upright(w, b, 14)
  if (Math.abs(diff) > 0.7) return
  b.timer -= DT
  if (b.timer <= 0) {
    b.timer = rng.range(0.8, 3.6)
    if (b.panic <= 0) {
      const r = rng.next()
      if (r < 0.35) b.dir *= -1
      b.rest = r > 0.6
    }
  }
  const [s, len] = w.gx * w.gx > 0.5 ? [b.y, w.bounds.b] : [b.x, w.bounds.r]
  const along = w.gx * w.gx > 0.5 ? ty : tx
  if (s < 34) b.dir = along > 0 ? 1 : -1
  if (s > len - 34) b.dir = along > 0 ? -1 : 1
  for (const o of w.bodies) {
    if (o === b || (o.kind !== 'alien' && o.kind !== 'pet')) continue
    const dx = b.x - o.x
    const dy = b.y - o.y
    if (Math.abs(dx) > 34 || Math.abs(dy) > 34) continue
    // Shuffle apart rather than stand in the same spot.
    const q = dx * tx + dy * ty
    const p = (34 - Math.abs(q)) * 5 * (q >= 0 ? 1 : -1)
    b.vx += tx * p * DT * 6
    b.vy += ty * p * DT * 6
  }
  const pet = b.kind === 'pet'
  const pace = b.panic > 0 ? (pet ? 230 : 180) : b.rest ? 0 : pet ? 62 : 40
  const v = b.vx * tx + b.vy * ty
  const want = b.dir * pace * (0.8 + b.seed * 0.4)
  const dv = Math.max(-1100 * DT, Math.min(1100 * DT, want - v))
  b.vx += tx * dv
  b.vy += ty * dv
  b.gait += DT * (2.4 + Math.abs(v) * 0.13)
  const blocked = pace > 0 && Math.abs(v) < pace * 0.25
  const hop = b.panic > 0 ? 0.03 : 0.004
  if (rng.chance(blocked ? 0.06 : hop)) {
    const j = b.panic > 0 || blocked ? 390 : 230
    b.vx += -w.gx * j + tx * b.dir * 40
    b.vy += -w.gy * j + ty * b.dir * 40
    b.squashV -= 5
    b.air = 1
  }
}

function car(w: World, b: Body): void {
  const { rng } = w
  const tx = w.gy
  const ty = -w.gx
  b.gait += DT * 7
  if (b.wet > 0.3) {
    upright(w, b, 4)
    return
  }
  if (b.air > 0.14) {
    upright(w, b, 1.2)
    return
  }
  if (b.stall > 0) return
  const diff = upright(w, b, 10)
  if (Math.abs(diff) > 0.8) return
  const [s, len] = w.gx * w.gx > 0.5 ? [b.y, w.bounds.b] : [b.x, w.bounds.r]
  const along = w.gx * w.gx > 0.5 ? ty : tx
  if (s < 60) b.dir = along > 0 ? 1 : -1
  if (s > len - 60) b.dir = along > 0 ? -1 : 1
  if (rng.chance(0.0015)) b.dir *= -1
  const v = b.vx * tx + b.vy * ty
  const want = b.dir * (b.burn > 0 ? 240 : 85 + 60 * b.seed)
  const dv = Math.max(-420 * DT, Math.min(420 * DT, want - v))
  b.vx += tx * dv
  b.vy += ty * dv
  if (Math.abs(v) < 12) {
    b.timer -= DT
    if (b.timer < 0) {
      b.dir *= -1
      b.timer = 1.2
    }
  } else b.timer = 1.2
  if (rng.chance(0.12)) w.parts.emit(P.glow, b.x - tx * b.dir * b.hw + w.gx * 12, b.y - ty * b.dir * b.hw + w.gy * 12, -tx * b.dir * 60, -ty * b.dir * 60, 3, 0.5, b.hue)
}

function flyer(w: World, b: Body, falling: boolean): void {
  const { rng, bounds } = w
  b.gait += DT
  if (falling) return
  const [lo, hi] = band(b.kind)
  const top = bounds.b * lo
  const low = bounds.b * hi
  // A soft spring back towards the usual height, wherever a blast sent it.
  if (b.y < top) b.vy += (top - b.y) * 1.3 * DT
  if (b.y > low) b.vy -= (b.y - low) * 1.3 * DT
  b.vy *= 1 - 0.8 * DT
  const cruise = b.kind === 'plane' ? 130 : b.kind === 'saucer' ? 46 : b.kind === 'blimp' ? 24 : b.kind === 'satellite' ? 26 : b.kind === 'cloud' ? 11 : 15
  const m = b.kind === 'cloud' ? b.r * 0.6 : b.hw + 8
  if (b.kind === 'cloud') {
    // Clouds drift round the planet.
    if (b.x < -b.r) b.x = b.px = bounds.r + b.r * 0.9
    if (b.x > bounds.r + b.r) b.x = b.px = -b.r * 0.9
  } else {
    if (b.x < bounds.l + m) b.dir = 1
    if (b.x > bounds.r - m) b.dir = -1
  }
  const pop = b.kind === 'blimp' && b.life < Infinity
  if (pop) {
    b.vx += Math.cos(b.gait * 9 + b.seed * 9) * 2600 * DT
    b.vy += Math.sin(b.gait * 13) * 2600 * DT - 300 * DT
    b.av += Math.sin(b.gait * 7) * 30 * DT
    return
  }
  b.vx += (b.dir * cruise - b.vx) * (b.kind === 'plane' ? 1.1 : 0.7) * DT
  if (b.kind === 'saucer') {
    b.timer -= DT
    if (b.timer < -2.4) {
      b.timer = rng.range(1.5, 4)
      if (rng.chance(0.5)) b.dir *= -1
      b.vx += rng.spread(90)
      b.vy += rng.spread(60)
    }
    b.vy += Math.sin(b.gait * 3 + b.seed * 6) * 26 * DT
    const tilt = Math.max(-0.4, Math.min(0.4, b.vx * 0.004))
    b.av += (wrap(tilt - b.ang) * 6 - b.av) * 5 * DT
    return
  }
  if (b.kind === 'plane') {
    if (rng.chance(0.01)) b.vy += rng.spread(40)
    const a = Math.max(-0.5, Math.min(0.5, (b.vy / 200) * b.dir))
    b.av += (wrap(a - b.ang) * 5 - b.av) * 5 * DT
    if (rng.chance(0.3)) w.parts.emit(P.dust, b.x - b.dir * b.hw, b.y + 1, b.vx * 0.2, 0, 4, 0.9, 1)
    return
  }
  if (b.kind === 'satellite' || b.kind === 'asteroid') {
    const spin = (b.seed - 0.5) * 0.5
    b.av += (spin - b.av) * 0.7 * DT
    return
  }
  b.vy += Math.sin(b.gait * 0.9 + b.seed * 6) * 9 * DT
  b.av += (wrap(Math.sin(b.gait * 0.7) * 0.05 - b.ang) * 3 - b.av) * 3 * DT
}
