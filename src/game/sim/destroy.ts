import { FLOOR, refit } from './bodies'
import { DT, MAX_CHUNKS, SPEC } from './config'
import { P } from './particles'
import { wake } from './physics'
import type { Body } from './types'
import { toEdge } from './water'
import type { World } from './world'

const TAU = Math.PI * 2

/** Radial blast: throws, damages, scorches and splashes. */
export function explode(w: World, x: number, y: number, R: number, power: number): void {
  const { rng } = w
  for (const b of w.bodies) {
    if (!b.alive || b.sink > 0) continue
    const dx = b.x - x
    const dy = b.y - y
    const d = Math.max(1, Math.hypot(dx, dy) - Math.min(b.hw, b.hh))
    if (d > R) continue
    const f = (1 - d / R) * power
    const l = Math.hypot(dx, dy) || 1
    wake(b)
    if (b.kind === 'building') b.hp -= f * 150
    else if (b.anchored) {
      b.anchored = false
      b.life = b.age + 8
    }
    if (!b.anchored) {
      b.vx += (dx / l) * 760 * f - w.gx * 260 * f
      b.vy += (dy / l) * 760 * f - w.gy * 260 * f
      b.av += rng.spread(10) * f
    }
    b.dizzy = Math.max(b.dizzy, 1.6 * f)
    if (b.frozen > 0 && f > 0.15) b.hp = -1
    if (!SPEC[b.kind].grav && b.kind !== 'cloud' && b.kind !== 'asteroid') {
      b.stall = Math.max(b.stall, 2 * f + 0.4)
      b.hp -= 45 * f
    }
    if (f > 0.4) b.heat = Math.max(b.heat, 1.02)
    w.say(b, 'panic', 0.6, 3)
  }
  for (const wa of w.water) {
    if (!wa.active) continue
    const [s, d] = toEdge(wa.edge, w.bounds, x, y)
    if (d < wa.depthAt(s) + R * 0.5) {
      wa.kick(s, R * 1.4, 520 * power)
      for (let i = 0; i < 30; i++) w.parts.emit(P.drop, x + rng.spread(R * 0.4), y, -w.gx * rng.range(150, 560) + rng.spread(190), -w.gy * rng.range(150, 560) + rng.spread(190), rng.range(2, 7), 1.3)
    }
  }
  const n = Math.round(26 * power + 10)
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, TAU)
    const v = rng.range(60, 560) * power
    w.parts.emit(P.spark, x, y, Math.cos(a) * v, Math.sin(a) * v, rng.range(1.5, 4), rng.range(0.4, 1), 0.07)
    if (i % 2 === 0) w.parts.emit(P.flame, x + rng.spread(R * 0.2), y + rng.spread(R * 0.2), Math.cos(a) * v * 0.35, Math.sin(a) * v * 0.35, rng.range(16, 34) * power, rng.range(0.35, 0.7))
    if (i % 3 === 0) w.parts.emit(P.smoke, x + rng.spread(R * 0.25), y + rng.spread(R * 0.2), Math.cos(a) * v * 0.3, Math.sin(a) * v * 0.3 - 30, rng.range(18, 40) * power, rng.range(1, 2.2))
    if (i % 2 === 1) w.parts.emit(P.debris, x, y, Math.cos(a) * v, Math.sin(a) * v, rng.range(2, 6), 1.2, 0.1, rng.spread(9))
  }
  w.ripple(x, y, 700, 0.55, 0.9 * power)
  w.shake(0.55 * power)
  w.pulse(0.4 * power)
  w.blasts.push({ x, y, t: 0, r: R })
  if (w.blasts.length > 6) w.blasts.shift()
}

function chunkRoom(w: World, want: number): void {
  let n = w.count('chunk')
  if (n + want <= MAX_CHUNKS) return
  // Oldest rubble goes first.
  const old = w.bodies.filter((b) => b.kind === 'chunk' && b.alive).sort((a, b) => b.age - a.age)
  for (const o of old) {
    if (n + want <= MAX_CHUNKS) break
    o.alive = false
    n--
  }
}

function piece(w: World, b: Body, lx: number, ly: number, hw: number, hh: number): void {
  const c = Math.cos(b.ang)
  const s = Math.sin(b.ang)
  const o = w.spawn('chunk', b.x + lx * c - ly * s, b.y + lx * s + ly * c)
  if (!o) return
  o.hw = hw
  o.hh = hh
  refit(o)
  o.ang = o.pang = b.ang
  o.vx = b.vx - b.av * (ly * c + lx * s) + w.rng.spread(26)
  o.vy = b.vy + b.av * (lx * c - ly * s) + w.rng.spread(26)
  o.av = b.av + w.rng.spread(0.8)
  o.variant = b.variant
  o.hue = b.hue
  o.soot = b.soot
  o.life = w.rng.range(9, 14)
  const uw = b.u1 - b.u0
  const vh = b.v1 - b.v0
  o.u0 = b.u0 + uw * ((lx - hw) / (2 * b.hw) + 0.5)
  o.u1 = b.u0 + uw * ((lx + hw) / (2 * b.hw) + 0.5)
  o.v0 = b.v0 + vh * ((ly - hh) / (2 * b.hh) + 0.5)
  o.v1 = b.v0 + vh * ((ly + hh) / (2 * b.hh) + 0.5)
  for (let i = 0; i < 2; i++) w.parts.emit(P.dust, o.x, o.y, w.rng.spread(70), w.rng.spread(50), w.rng.range(12, 26), 1.2)
}

/** Break the whole building into rubble that keeps its own piece of the facade. */
export function shatter(w: World, b: Body): void {
  const cols = b.hw > 40 ? 3 : 2
  const rows = Math.max(2, Math.min(6, Math.round((b.hh * 2) / 40)))
  chunkRoom(w, cols * rows)
  const ch = b.hh / rows
  for (let r = 0; r < rows; r++) {
    // Uneven splits, so the pieces do not look like tiles.
    const cut = w.rng.range(-0.22, 0.22)
    let x = -b.hw
    for (let c = 0; c < cols; c++) {
      const share = (1 + (c === 0 ? cut : c === cols - 1 ? -cut : 0)) / cols
      const hw = b.hw * share
      piece(w, b, x + hw, -b.hh + ch * (2 * r + 1), hw - 0.4, ch - 0.4)
      x += hw * 2
    }
  }
  b.alive = false
  w.chaos.add(120, 'demolition')
  w.shake(0.3)
}

/** Tear the top storey off. */
function peel(w: World, b: Body): void {
  const h = FLOOR / 2
  if (b.hh < h * 3.2) {
    shatter(w, b)
    return
  }
  chunkRoom(w, 2)
  const cut = w.rng.range(-0.2, 0.2)
  const a = b.hw * (0.5 + cut)
  piece(w, b, -b.hw + a, -b.hh + h, a - 0.4, h - 0.4)
  piece(w, b, b.hw - (b.hw - a), -b.hh + h, b.hw - a - 0.4, h - 0.4)
  const f = h / b.hh
  b.v0 += (b.v1 - b.v0) * f
  b.hh -= h
  b.x -= Math.sin(b.ang) * h
  b.y += Math.cos(b.ang) * h
  b.px = b.x
  b.py = b.y
  refit(b)
  w.chaos.add(18, 'demolition')
}

function smash(w: World, b: Body): void {
  const { rng } = w
  if (b.frozen > 0) {
    for (let i = 0; i < 16; i++) w.parts.emit(P.shard, b.x + rng.spread(b.hw), b.y + rng.spread(b.hh), b.vx * 0.3 + rng.spread(260), b.vy * 0.3 - rng.range(0, 260), rng.range(3, 9), 1.1, 0.5, rng.spread(10))
    w.chaos.add(60, 'shatter')
  } else {
    for (let i = 0; i < 7; i++) w.parts.emit(P.smoke, b.x + rng.spread(b.hw * 0.6), b.y + rng.spread(b.hh * 0.6), rng.spread(60), rng.spread(40) - 20, rng.range(9, 20), 1)
  }
  b.alive = false
}

export function stepDamage(w: World, b: Body): void {
  if (!b.alive || b.sink > 0) return
  const { rng } = w
  if (b.kind === 'meteor') {
    b.life -= DT
    const s = b.r / 20
    for (let i = 0; i < 2; i++) {
      w.parts.emit(P.flame, b.x + rng.spread(b.r * 0.6), b.y + rng.spread(b.r * 0.6), b.vx * 0.22 + rng.spread(40), b.vy * 0.22 + rng.spread(40), rng.range(14, 26) * s, 0.5)
    }
    // It ploughs past anything in the sky, so it lands where it was aimed.
    for (const o of w.bodies) {
      if (o.kind !== 'saucer' && o.kind !== 'plane' && o.kind !== 'blimp' && o.kind !== 'satellite' && o.kind !== 'asteroid') continue
      const dx = o.x - b.x
      const dy = o.y - b.y
      const d = Math.hypot(dx, dy)
      if (d > b.r + o.r || o.stall > 1.2) continue
      o.vx += (dx / (d || 1)) * 260 + b.vx * 0.2
      o.vy += (dy / (d || 1)) * 200 + b.vy * 0.15
      o.av += rng.spread(6)
      o.stall = 1.6
      o.burn = Math.max(o.burn, 1.5)
      w.chaos.add(15, 'crash')
    }
    if (rng.chance(0.7)) w.parts.emit(P.smoke, b.x, b.y, b.vx * 0.1 + rng.spread(20), b.vy * 0.1, 20 * s, 1.3)
    w.light(b.x, b.y, 330 * s, 2, 0.95, 0.35)
    const { l, r, t } = w.bounds
    const landed = b.y + b.r > w.bounds.b || (b.age > 0.6 && b.vy < 0 && b.y - b.r < t) || (b.age > 0.6 && (b.x < l || b.x > r))
    if (b.hit > 0 || landed) {
      explode(w, b.x, Math.min(b.y, w.bounds.b), 130 + b.r * 6.4, 0.6 + b.r / 42)
      w.chaos.add(90, 'meteor')
      for (let i = 0; i < 3 && w.count('chunk') < MAX_CHUNKS && w.count('rock') < 14; i++) {
        const o = w.spawn('rock', b.x + rng.spread(20), Math.min(b.y, w.bounds.b - 16) - 10 * i)
        if (!o) break
        o.hw = b.r * rng.range(0.25, 0.42)
        o.hh = o.hw * 0.8
        refit(o)
        o.vx = rng.spread(420)
        o.vy = -rng.range(150, 460)
        o.life = o.age + 9
        o.heat = 2
      }
      b.alive = false
    } else if (b.life <= 0) b.alive = false
    return
  }

  // Temporary things fade out, then go.
  if (b.kind === 'chunk') b.life -= DT
  if (b.kind === 'chunk' ? b.life <= 0 : b.age > b.life) {
    b.alive = false
    return
  }

  if (b.zap > 0) {
    b.zap -= DT
    if (rng.chance(0.25)) w.parts.emit(P.spark, b.x + rng.spread(b.hw), b.y + rng.spread(b.hh), rng.spread(110), rng.spread(110), 1.8, 0.35, 0.55)
  }
  if (b.frozen > 0) {
    b.frozen -= DT
    if (b.frozen <= 0) {
      b.frozen = 0
      w.say(b, 'thaw', 0.5, 2)
    }
  }
  if (b.stall > 0) b.stall -= DT

  if (b.burn > 0) {
    b.burn += DT
    b.soot = Math.min(1, b.soot + DT * 0.4)
    const wide = b.kind === 'building'
    if (rng.chance(wide ? 0.85 : 0.6)) {
      const lx = rng.spread(b.hw * 0.8)
      const ly = wide ? rng.range(-b.hh, b.hh * 0.6) : rng.spread(b.hh * 0.6)
      const c = Math.cos(b.ang)
      const s = Math.sin(b.ang)
      const x = b.x + lx * c - ly * s
      const y = b.y + lx * s + ly * c
      w.parts.emit(P.flame, x, y, b.vx * 0.5 + rng.spread(16), b.vy * 0.5 + rng.spread(16), rng.range(9, 17) * (wide ? 1.35 : 1), rng.range(0.4, 0.75))
      if (rng.chance(0.3)) w.parts.emit(P.smoke, x, y, rng.spread(16), -20, rng.range(10, 20), 1.5)
      if (rng.chance(0.2)) w.parts.emit(P.ember, x, y, rng.spread(50), -rng.range(20, 90), rng.range(1, 2.6), 1.3)
    }
    w.light(b.x, b.y, 120 + b.r, 0.95, 0.42, 0.13)
    // Fire spreads to close neighbours.
    if (rng.chance(0.03)) {
      const o = w.bodies[rng.int(w.bodies.length)]
      if (o !== b && o.burn <= 0 && Math.hypot(o.x - b.x, o.y - b.y) < b.r + o.r + 12) o.heat += 0.6
    }
    const span = b.kind === 'building' ? 7 : b.kind === 'chunk' ? 3 : 3.2
    if (b.kind === 'building') b.hp -= DT * 11
    else if (b.burn > span) {
      if (b.kind === 'chunk') {
        b.burn = 0
        b.heat = 0
      } else if (b.kind === 'car' || b.kind === 'plane' || b.kind === 'satellite' || b.kind === 'saucer') b.hp = -1
      else {
        smash(w, b)
        for (let i = 0; i < 8; i++) w.parts.emit(P.ember, b.x, b.y, rng.spread(90), -rng.range(10, 130), 2.5, 1)
        w.chaos.add(30, 'fire')
        return
      }
    }
  } else if (b.heat > 0) {
    if (b.heat > 1 && b.kind !== 'rock') b.burn = b.wet > 0.2 ? 0 : 0.001
    b.heat = Math.max(0, b.heat - DT * 0.25)
  }

  const hard = b.hit
  if (b.frozen > 0 && hard > 430) b.hp = -1
  switch (b.kind) {
    case 'building': {
      if (b.anchored) {
        // Turned gravity tears towers off their foundations.
        const lean = -Math.sin(b.ang) * w.gx + Math.cos(b.ang) * w.gy
        if (lean < 0.72) {
          b.anchored = false
          wake(b)
        }
      }
      if (hard > 130) b.hp -= (hard - 100) * 0.42
      if (b.frozen > 0 && b.hp < 0) {
        shatter(w, b)
        for (let i = 0; i < 20; i++) w.parts.emit(P.shard, b.x + rng.spread(b.hw), b.y + rng.spread(b.hh), rng.spread(220), -rng.range(0, 220), rng.range(3, 9), 1.2, 0.5, rng.spread(9))
        break
      }
      const stage = b.hp > 60 ? 0 : b.hp > 40 ? 1 : b.hp > 20 ? 2 : 3
      if (b.hp <= -30 || (!b.anchored && b.hp <= 0)) shatter(w, b)
      else if (stage > b.timer) {
        b.timer = stage
        peel(w, b)
      } else if (b.hp <= 0) {
        b.timer += DT
        b.hp = Math.min(b.hp, 0)
        if (rng.chance(0.05)) peel(w, b)
      }
      break
    }
    case 'car':
    case 'plane':
    case 'satellite':
    case 'saucer':
      if (hard > 380 && b.age > 1) b.hp -= (hard - 320) * 0.09
      if (b.stall > 0 && b.kind !== 'saucer' && b.kind !== 'car' && hard > 220) b.hp = -1
      if (b.hp <= 0) {
        if (b.frozen > 0) smash(w, b)
        else {
          b.alive = false
          explode(w, b.x, b.y, 130, 0.5)
          w.chaos.add(70, 'boom')
        }
      }
      break
    case 'blimp':
      if (b.hp <= 0) {
        if (b.frozen > 0) {
          smash(w, b)
          break
        }
        // Punctured: it farts about the sky until empty.
        if (b.life === Infinity) {
          b.life = b.age + 2.6
          w.say(b, 'suck', 1, 4)
          w.chaos.add(40, 'boom')
        }
        w.parts.emit(P.steam, b.x - b.dir * b.hw, b.y, -b.dir * 160, rng.spread(40), 12, 0.6)
      }
      break
    default:
      if (b.frozen > 0 && b.hp < 0) smash(w, b)
  }
  if (!b.alive) return

  if (hard > 90 && b.squash < 0.6) {
    b.squashV += Math.min(7, hard * 0.011)
    if (hard > 480 && b.kind !== 'orb') b.dizzy = Math.max(b.dizzy, 1.3)
    if (hard > 260 && b.kind !== 'orb') {
      const [gx, gy] = [w.gx, w.gy]
      for (let i = 0; i < 3; i++) w.parts.emit(P.dust, b.x + gx * b.hh, b.y + gy * b.hh, -gy * rng.spread(120), gx * rng.spread(120), rng.range(7, 16), 0.7)
    }
  }
  b.squashV += (-b.squash * 190 - b.squashV * 11) * DT
  b.squash += b.squashV * DT
  b.swayV += (-b.sway * 26 - b.swayV * 2.4) * DT
  b.sway = Math.max(-1.1, Math.min(1.1, b.sway + b.swayV * DT))
}
