import { DT } from '../sim/config'
import { FROST_R, funnel } from '../sim/effects'
import { P } from '../sim/particles'
import type { Body, Bolt, Tornado } from '../sim/types'
import type { World } from '../sim/world'
import { FACADES, type Atlas, type Sprite } from './atlas'
import type { Batch } from './batch'

const TAU = Math.PI * 2
type RGB = readonly [number, number, number]

const SKIN: readonly RGB[] = [
  [0.76, 1, 0.26],
  [1, 0.36, 0.7],
  [0.36, 0.9, 1],
  [1, 0.7, 0.3],
  [0.7, 0.56, 1],
  [0.38, 1, 0.68],
]
const FUR: readonly RGB[] = [
  [0.86, 0.5, 1],
  [1, 0.62, 0.32],
  [0.42, 0.82, 1],
  [1, 0.46, 0.62],
]
const PAINT: readonly RGB[] = [
  [1, 0.27, 0.62],
  [0.7, 0.95, 0.25],
  [0.3, 0.82, 1],
  [1, 0.6, 0.22],
  [0.62, 0.5, 1],
]
const GLOW: readonly RGB[] = [
  [0.78, 1, 0.24],
  [1, 0.24, 0.68],
  [0.3, 0.92, 1],
  [0.72, 0.42, 1],
]
const PANE: readonly RGB[] = [
  [1, 0.83, 0.45],
  [1, 0.83, 0.45],
  [0.5, 0.95, 1],
  [1, 0.5, 0.8],
]

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}
const of = <T>(a: readonly T[], k: number): T => a[Math.min(a.length - 1, Math.floor(k * a.length))]

export class Scene {
  private readonly s: Record<string, Sprite>
  private readonly w: World
  private readonly back: Batch
  private readonly front: Batch
  /** Blend between the previous and current step. */
  private k = 1
  private t = 0
  /** 0 low, 1 medium, 2 high. */
  quality = 2

  constructor(world: World, atlas: Atlas, back: Batch, front: Batch) {
    this.w = world
    this.s = atlas.get
    this.back = back
    this.front = front
  }

  build(k: number): void {
    const { w, back, front } = this
    this.k = k
    this.t = w.time + (k - 1) * DT
    back.clear()
    front.clear()
    this.shadows()
    for (const o of w.bodies) if (o.kind === 'cloud') this.body(o)
    for (const t of w.tornadoes) this.tornado(t, back, true)
    for (const o of w.bodies) if (o.kind === 'building') this.body(o)
    for (const o of w.bodies) if (o.kind === 'plant') this.body(o)
    for (const o of w.bodies) if (o.kind !== 'cloud' && o.kind !== 'building' && o.kind !== 'plant' && o.kind !== 'alien' && o.kind !== 'pet') this.body(o)
    for (const o of w.bodies) if (o.kind === 'alien' || o.kind === 'pet') this.body(o)
    for (const t of w.tornadoes) this.tornado(t, back, false)
    this.particles()
    this.blasts()
    for (const b of w.bolts) if (b.age >= 0) this.bolt(b)
    this.frost()
    this.aim()
  }

  // ---------------------------------------------------------------- bodies

  private shadows(): void {
    const { w, back, s } = this
    if (w.gy < 0.9) return
    const g = w.bounds.b
    for (const b of w.bodies) {
      if (b.sink > 0 || b.kind === 'orb' || b.kind === 'cloud' || b.kind === 'plant') continue
      const h = g - (b.y + b.hh)
      if (h > 190) continue
      const f = 1 - Math.max(0, h) / 190
      const wide = (b.kind === 'building' ? b.hw * 1.5 : b.r) * (1.5 - f * 0.4)
      back.sprite(s.glow, b.x, g + 3, wide, 9, 0, 0, 0, 0, 0.55 * f * b.grow)
    }
  }

  private body(b: Body): void {
    const { back, s, k } = this
    const x = b.px + (b.x - b.px) * k
    const y = b.py + (b.y - b.py) * k
    let da = b.ang - b.pang
    da -= Math.round(da / TAU) * TAU
    const ang = b.pang + da * k
    back.push()
    back.move(x, y)
    if (b.stretch > 0.01) {
      // Tides pull along the line to the hole and squeeze across it.
      back.rotate(b.sang)
      back.scale(1 + b.stretch * 1.15, 1 / (1 + b.stretch * 0.75))
      back.rotate(-b.sang)
    }
    const z = b.sink > 0 ? Math.max(0.02, 1 - b.sink) : 1
    const pop = b.grow < 1 && b.kind !== 'building' ? b.grow * (1 + 0.5 * Math.sin(b.grow * Math.PI)) : 1
    const fade = b.kind === 'chunk' ? Math.min(1, b.life) : b.life < Infinity && b.kind !== 'blimp' ? Math.min(1, (b.life - b.age) * 0.7) : 1
    const zz = z * pop * (b.kind === 'chunk' ? 0.4 + 0.6 * Math.max(0, fade) : Math.max(0, fade))
    if (zz !== 1) back.scale(zz, zz)
    back.rotate(ang)
    if (b.zap > 0.5) back.move(Math.sin(this.t * 90 + b.seed * 9) * 2, Math.cos(this.t * 77) * 1.6)
    if (b.squash !== 0) {
      const q = Math.max(-0.35, Math.min(0.45, b.squash))
      back.move(0, b.hh)
      back.scale(1 + q * 0.7, 1 - q * 0.8)
      back.move(0, -b.hh)
    }
    switch (b.kind) {
      case 'alien': this.alien(b, x, y, ang); break
      case 'pet': this.pet(b); break
      case 'car': this.car(b); break
      case 'building': this.building(b); break
      case 'chunk': this.chunk(b); break
      case 'plant': this.plant(b); break
      case 'rock': this.tint(b, s[`rock${b.variant}`], b.hw * 1.12, b.hh * 1.18, 0.78, 0.7, 0.95, b.heat > 0.4 ? b.heat * 0.4 : 0); break
      case 'asteroid': this.tint(b, s[`aster${b.variant}`], b.r * 1.1, b.r * 1.1, 0.86, 0.76, 0.98); break
      case 'meteor':
        back.sprite(s.glow, 0, 0, b.r * 3.4, b.r * 3.4, 0, 1, 0.45, 0.12, 0.9, 1.6, 1)
        back.sprite(s.aster1, 0, 0, b.r * 1.1, b.r * 1.1, 0, 1, 0.62, 0.4, 1, 0.9)
        break
      case 'saucer': this.saucer(b); break
      case 'plane': this.plane(b); break
      case 'blimp': this.blimp(b); break
      case 'satellite': this.satellite(b); break
      case 'cloud': this.cloud(b); break
      case 'orb': {
        const c = of(GLOW, b.hue)
        back.sprite(s.orb, 0, 0, b.r * 1.08, b.r * 1.08, 0, c[0], c[1], c[2], 1, 0.42)
        if (this.quality > 0) back.sprite(s.glow, 0, 0, b.r * 3, b.r * 3, 0, c[0], c[1], c[2], 0.2, 1, 1)
        break
      }
    }
    if (b.frozen > 0) {
      const a = Math.min(1, b.frozen)
      const m = b.kind === 'building' ? 1.08 : 1.28
      back.sprite(s.ice, 0, 0, b.hw * m + 5, b.hh * m + 5, 0, 1, 1, 1, 0.92 * a, 0.3)
    }
    back.pop()
  }

  /** Tint after soot, frost and heat. */
  private shade(b: Body, r: number, g: number, l: number): RGB {
    const k = 1 - 0.72 * b.soot
    if (b.frozen > 0) return [r * 0.45 * k + 0.2, g * 0.5 * k + 0.4, l * 0.5 * k + 0.5]
    if (b.zap > 0.55 && Math.sin(this.t * 24 + b.seed * 20) > 0) return [0.75 + r * 0.25, 0.9, 1]
    return [r * k, g * k, l * k]
  }

  private tint(b: Body, s: Sprite, hw: number, hh: number, r: number, g: number, l: number, glow = 0): void {
    const c = this.shade(b, r, g, l)
    this.back.sprite(s, 0, 0, hw, hh, 0, c[0] + glow, c[1], c[2], 1, glow)
  }

  private limb(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB): void {
    this.back.line(this.s.limb, x0, y0, x1, y1, w, c[0], c[1], c[2], 1)
  }

  /** Where this creature is looking, in its own frame. */
  private gaze(x: number, y: number, ang: number, b: Body): [number, number] {
    if (b.dizzy > 0.2) return [Math.cos(this.t * 11 + b.seed * 9) * 0.8, Math.sin(this.t * 11 + b.seed * 9) * 0.8]
    const { w } = this
    let tx = 0
    let ty = 0
    let best = 520
    const look = (px: number, py: number, bias: number) => {
      const d = Math.hypot(px - x, py - y) * bias
      if (d < best) {
        best = d
        tx = px - x
        ty = py - y
      }
    }
    for (const h of w.holes) look(h.x, h.y, 0.6)
    for (const q of w.suns) look(q.x, q.y, 0.6)
    for (const q of w.tornadoes) look(q.x, q.y - 60, 0.7)
    if (w.pointer.over) look(w.pointer.x, w.pointer.y, 1.2)
    if (best >= 520) return [b.dir * 0.55, Math.sin(this.t * 0.6 + b.seed * 20) * 0.35]
    const l = Math.hypot(tx, ty) || 1
    const c = Math.cos(-ang)
    const n = Math.sin(-ang)
    return [(tx * c - ty * n) / l, (tx * n + ty * c) / l]
  }

  private alien(b: Body, x: number, y: number, ang: number): void {
    const { back, s, t } = this
    const c = this.shade(b, ...of(SKIN, b.hue))
    const dark: RGB = [c[0] * 0.72, c[1] * 0.7, c[2] * 0.78]
    const v = Math.hypot(b.vx, b.vy)
    const air = b.air > 0.12
    const swing = b.frozen > 0 ? 0.3 : Math.sin(b.gait * 1.6)
    const pace = air ? 1 : Math.min(1, v / 60)
    const scared = b.panic > 0 || b.burn > 0 || b.stretch > 0.15 || air
    const [gx, gy] = this.gaze(x, y, ang, b)
    const foot = b.hh - 2
    const blink = b.frozen <= 0 && Math.sin(t * 0.9 + b.seed * 40) > 0.985
    const bob = Math.abs(Math.cos(b.gait * 1.6)) * pace * 2.4 + Math.sin(t * 2.4 + b.seed * 9) * 0.6

    const leg = (px: number, hip: number, phase: number, w: number) => {
      const lift = Math.max(0, phase) * 7 * pace
      const fx = px + phase * 7 * pace * (air ? 1.3 : 1) * b.dir
      const fy = foot - lift + (air ? 3 : 0)
      const kx = (px + fx) / 2 + 3 * b.dir
      const ky = (hip + fy) / 2
      this.limb(px, hip, kx, ky, w, dark)
      this.limb(kx, ky, fx, fy, w * 0.9, dark)
      back.sprite(s.foot, fx + 1.5 * b.dir, fy, 6 * b.dir, 3.6, 0, dark[0], dark[1], dark[2], 1)
    }
    const arm = (side: number, sy: number, w: number, l: number) => {
      const wave = !scared && b.rest && Math.sin(b.seed * 90 + t * 0.35) > 0.35 && side === b.dir
      let a = scared ? -1.9 + Math.sin(t * 17 + side) * 0.5 : wave ? -1.5 + Math.sin(t * 9) * 0.5 : 0.95 + swing * 0.5 * pace * side
      if (b.frozen > 0) a = 0.2
      const sx = side * (b.hw * 0.62)
      const ex = sx + Math.cos(a) * l * side
      const ey = sy + Math.sin(a) * l
      const mx = (sx + ex) / 2 + side * 2
      const my = (sy + ey) / 2 + (scared || wave ? 3 : -2)
      this.limb(sx, sy, mx, my, w, dark)
      this.limb(mx, my, ex, ey, w, dark)
      back.sprite(s.orb, ex, ey, w * 1.25, w * 1.25, 0, c[0], c[1], c[2], 1)
    }
    const eye = (px: number, py: number, r: number) => {
      back.sprite(s.eye, px, py, r, r, 0, 1, 1, 1, 1, 0.12)
      back.sprite(s.pupil, px + gx * r * 0.36, py + gy * r * 0.36, r * (scared ? 0.42 : 0.55), r * (scared ? 0.42 : 0.55), 0, 1, 1, 1, 1)
      if (blink) back.sprite(s.lid, px, py - r * 0.1, r * 1.02, r, 0, c[0], c[1], c[2], 1)
      else if (scared) return
      else if (hash(b.seed * 31) > 0.6) back.sprite(s.lid, px, py - r * 0.5, r, r * 0.5, 0, c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 1)
    }
    const mouth = (py: number, k: number) => {
      if (b.zap > 0.2 || b.frozen > 0) back.sprite(s.grit, 0, py, 6 * k, 3.4 * k, 0, 1, 1, 1, 1)
      else if (scared) back.sprite(s.scream, 0, py + 1, 4.6 * k, 5.2 * k * (1 + 0.15 * Math.sin(t * 22 + b.seed * 9)), 0, 1, 1, 1, 1)
      else back.sprite(s.smile, 0, py, 6 * k, 3.4 * k, 0, 1, 1, 1, 1)
    }
    const antenna = (px: number, py: number, lean: number, l: number) => {
      const q = Math.sin(t * 3.2 + b.seed * 9 + px) * 0.22 - Math.max(-0.6, Math.min(0.6, b.vx * 0.004)) + lean
      const mx = px + Math.sin(q * 0.6) * l * 0.5
      const my = py - Math.cos(q * 0.6) * l * 0.5
      const ex = mx + Math.sin(q * 1.5) * l * 0.5
      const ey = my - Math.cos(q * 1.5) * l * 0.5
      this.limb(px, py, mx, my, 1.5, dark)
      this.limb(mx, my, ex, ey, 1.3, dark)
      back.sprite(s.orb, ex, ey, 3.4, 3.4, 0, c[0], c[1], c[2], 1, 0.9)
      back.sprite(s.glow, ex, ey, 11, 11, 0, c[0], c[1], c[2], 0.5, 1, 1)
    }

    const breathe = 1 + Math.sin(t * 2.6 + b.seed * 7) * 0.018
    switch (b.variant) {
      case 0:
        leg(-5, 13, swing, 2.8)
        leg(5, 13, -swing, 2.8)
        back.push()
        back.move(0, -bob)
        antenna(-6, -28, -0.35, 13)
        antenna(6, -28, 0.35, 13)
        back.sprite(s.al0, 0, -8, 20 * breathe, 25.5 / breathe, 0, c[0], c[1], c[2], 1, 0.1)
        for (const q of [-1, 1]) back.sprite(s.almond, q * 7.4, -17, 7.4 * -q, 8.4 * (blink ? 0.15 : scared ? 1.12 : 1), 0, 1, 1, 1, 1, 0.1)
        for (const q of [-1, 1]) back.sprite(s.blush, q * 11, -8.5, 4, 2.4, 0, 1, 1, 1, 0.7)
        mouth(-5.4, 0.8)
        arm(-1, 2, 2.3, 17)
        arm(1, 2, 2.3, 17)
        back.pop()
        break
      case 1:
        leg(-7, 12, swing, 3.2)
        leg(7, 12, -swing, 3.2)
        back.push()
        back.move(0, -bob)
        arm(-1, 2, 2.6, 15)
        arm(1, 2, 2.6, 15)
        antenna(0, -23, 0, 11)
        back.sprite(s.al1, 0, -5, 25 * breathe, 24 / breathe, 0, c[0], c[1], c[2], 1, 0.1)
        eye(0, -10, 10.4)
        mouth(7, 1.05)
        back.pop()
        break
      case 2:
        leg(-5, 12, swing, 2.8)
        leg(5, 12, -swing, 2.8)
        back.push()
        back.move(0, -bob)
        arm(-1, 6, 2.2, 13)
        arm(1, 6, 2.2, 13)
        back.sprite(s.al2, 0, -4, 27 * breathe, 22.5 / breathe, 0, c[0], c[1], c[2], 1, 0.14)
        for (const [px, py, r] of [[-5.6, 4, 4], [5.6, 4, 4], [0, 0.6, 3.6]]) eye(px, py, r)
        mouth(10, 0.7)
        back.pop()
        break
      default: {
        leg(-5, 20, swing, 2.8)
        leg(5, 20, -swing, 2.8)
        back.push()
        back.move(0, -bob)
        const sway = Math.sin(t * 2.1 + b.seed * 9) * 2
        this.limb(-4, -26, -8 + sway, -38, 2, dark)
        this.limb(4, -26, 9 + sway, -36, 2, dark)
        arm(-1, 0, 2.2, 14)
        arm(1, 0, 2.2, 14)
        back.sprite(s.al3, 0, -3, 15.5 * breathe, 31 / breathe, 0, c[0], c[1], c[2], 1, 0.1)
        eye(-8 + sway, -40, 6)
        eye(9 + sway, -38, 6.6)
        mouth(-18, 0.85)
        back.pop()
      }
    }
    if (b.dizzy > 0.3 && b.sink === 0 && b.frozen <= 0) {
      for (let i = 0; i < 3; i++) {
        const a = t * 6 + (i / 3) * TAU
        back.sprite(s.star, Math.cos(a) * 17, -b.hh - 8 + Math.sin(a) * 4, 4, 4, a, 1, 0.9, 0.35, 0.95, 0.9)
      }
    }
  }

  private pet(b: Body): void {
    const { back, s, t } = this
    const c = this.shade(b, ...of(FUR, b.hue))
    const dark: RGB = [c[0] * 0.7, c[1] * 0.68, c[2] * 0.76]
    const cat = b.variant % 2 === 0
    back.scale(b.dir, 1)
    const pace = b.air > 0.12 ? 1 : Math.min(1, Math.hypot(b.vx, b.vy) / 70)
    const p = b.gait * 1.9
    const flail = b.air > 0.12 ? 1.5 : 1
    for (const [px, o] of [[-12, 0], [-5, 2.4], [5, 1.1], [12, 3.6]]) {
      const q = Math.sin(p + o) * pace * flail
      this.limb(px, 5, px + q * 7, b.hh - 1 - Math.max(0, Math.cos(p + o)) * 5 * pace, 2.4, dark)
    }
    const wag = Math.sin(t * (cat ? 3 : 14) + b.seed * 9) * (cat ? 0.4 : 0.6)
    let tx = -16
    let ty = -3
    let a = Math.PI + 0.75 + wag * 0.4
    for (let i = 0; i < (cat ? 5 : 3); i++) {
      a += (cat ? 0.32 : 0.2) * (1 + wag)
      const nx = tx + Math.cos(a) * 6
      const ny = ty + Math.sin(a) * 6
      this.limb(tx, ty, nx, ny, 2.5 - i * 0.2, i > 2 ? c : dark)
      tx = nx
      ty = ny
    }
    back.sprite(s.glow, tx, ty, 8, 8, 0, c[0], c[1], c[2], 0.5, 1, 1)
    back.sprite(s.orb, tx, ty, 2.6, 2.6, 0, c[0], c[1], c[2], 1, 0.9)
    const bob = Math.sin(p * 2) * pace * 1.4
    back.sprite(s.petBody, 0, -1 + bob, 20, 12, 0, c[0], c[1], c[2], 1, 0.1)
    if (cat) back.sprite(s.catHead, 15, -10 + bob, 13, 13, Math.sin(t * 1.7 + b.seed * 9) * 0.12, c[0], c[1], c[2], 1, 0.12)
    else back.sprite(s.dogHead, 17, -9 + bob, 15, 12.4, Math.sin(t * 2.3 + b.seed * 9) * 0.14, c[0], c[1], c[2], 1, 0.12)
  }

  private car(b: Body): void {
    const { back, s, t } = this
    const p = of(PAINT, b.hue)
    const c = this.shade(b, ...p)
    const on = b.stall > 0 || b.frozen > 0 ? 0.15 : 1
    back.scale(b.dir, 1)
    const hover = Math.sin(b.gait * 0.6) * 1.8 - 5
    // Hover field
    for (const px of [-26, 25]) back.sprite(s.glow, px, 13, 24, 8 + Math.sin(t * 9 + px) * 1.4, 0, p[0], p[1], p[2], 0.75 * on, 1.4, 1)
    const van = b.variant === 1
    back.sprite(van ? s.van : s.car, 0, hover, 48, van ? 22 : 19, 0, c[0], c[1], c[2], 1, 0.12)
    back.sprite(s.glow, 41, hover, 16, 9, 0, 1, 0.95, 0.75, 0.8 * on, 1, 1)
    back.sprite(s.streak, 74, hover + 2, 40, 9, 0.03, 1, 0.95, 0.75, 0.22 * on, 1, 1)
    back.sprite(s.glow, -43, hover + 1, 10, 7, 0, 1, 0.15, 0.3, 0.9 * on, 1, 1)
  }

  private building(b: Body): void {
    const { back, s, t } = this
    const art = s[`b${b.variant}`]
    const f = FACADES[b.variant]
    const c = this.shade(b, 1, 1, 1)
    const g = b.grow
    const H = b.hh * 2
    // While growing, only the part above ground is drawn.
    const show = g < 1 ? 1 - Math.pow(1 - g, 2.4) : 1
    const v1 = b.v0 + (b.v1 - b.v0) * show
    const cy = b.hh - b.hh * show
    const piece = window4(art, b.u0, b.v0, b.u1, v1)
    const lean = b.anchored ? Math.sin(t * 40) * (b.hp < 40 ? 0.8 : 0) : 0
    back.sprite(piece, lean, cy, b.hw, b.hh * show, 0, c[0], c[1], c[2], 1, 0.06)
    const power = b.frozen > 0 ? 0.3 : b.hp > 62 ? 1 : b.hp > 30 ? 0.6 : 0.15
    if (b.anchored) {
      const span = b.v1 - b.v0
      const fh = (1 - f.y0) / f.floors
      const cw = (f.x1 - f.x0) / f.cols
      for (let i = 0; i < f.floors; i++) {
        const v = f.y0 + i * fh + fh * 0.52
        if (v < b.v0 + 0.01 || v > v1 - fh * 0.35) continue
        const ly = ((v - b.v0) / span - 0.5) * H + H * (1 - show)
        for (let j = 0; j < f.cols; j++) {
          const id = b.seed * 97 + i * 7.3 + j * 3.1
          // Lights go on and off slowly, room by room.
          const cyc = t * 0.05 + hash(id) * 9
          const n = Math.floor(cyc)
          const e = Math.min(1, (cyc - n) * 14)
          const was = hash(id + n - 1) < 0.62 * power ? 1 : 0
          const now = hash(id + n) < 0.62 * power ? 1 : 0
          let l = was + (now - was) * e
          if (power < 1 && l > 0 && Math.sin(t * 9 + id * 50) > 0.6) l *= 0.4
          if (l <= 0.02) continue
          const p = PANE[Math.floor(hash(id * 1.7) * 4)]
          const lx = (f.x0 + (j + 0.5) * cw - 0.5) * b.hw * 2
          back.sprite(s.pane, lx + lean, ly, cw * b.hw * 0.8, fh * 0.34 * (H / span), 0, p[0], p[1], p[2], l, 1.05)
        }
      }
    }
    if (b.hp < 66) {
      const a = Math.min(1, (70 - b.hp) / 26)
      back.sprite(s.crack0, -b.hw * 0.15, b.hh * 0.15, b.hw * 0.8, b.hw * 0.9, b.seed * 6, 1, 1, 1, a)
      if (b.hp < 40) back.sprite(s.crack1, b.hw * 0.1, -b.hh * 0.4, b.hw * 0.75, b.hw * 0.85, b.seed * 9, 1, 1, 1, a)
    }
  }

  private chunk(b: Body): void {
    const { back, s } = this
    const c = this.shade(b, 0.96, 0.93, 1)
    back.sprite(window4(s[`b${b.variant}`], b.u0, b.v0, b.u1, b.v1), 0, 0, b.hw * 1.09, b.hh * 1.09, 0, c[0], c[1], c[2], 1, b.burn > 0 ? 0.25 : 0.05, 0, 1, b.seed)
  }

  private plant(b: Body): void {
    const { back, s, t } = this
    const g = of(GLOW, b.hue)
    const c = this.shade(b, ...g)
    const stem = this.shade(b, 0.28 + g[0] * 0.18, 0.5, 0.42 + g[2] * 0.16)
    const H = b.hh * 2
    const bend = b.sway + Math.sin(t * 1.3 + b.seed * 20) * 0.07
    back.move(0, b.hh)
    const lit = b.soot > 0.5 ? 0.1 : 0.85
    if (b.variant === 4) {
      // Crystal cluster
      for (const [px, a, k] of [[-9, -0.42, 0.55], [9, 0.38, 0.62], [0, 0.03, 1], [-4, -0.2, 0.74]]) {
        const h = H * 0.52 * k
        back.sprite(s.crystal, px + Math.sin(a) * h, -Math.cos(a) * h * 0.92, 6 + k * 5, h, a + bend * 0.15, c[0], c[1], c[2], 1, 0.4)
      }
      back.sprite(s.glow, 0, -H * 0.4, H * 0.7, H * 0.7, 0, c[0], c[1], c[2], 0.2 * lit, 1, 1)
      return
    }
    const seg = 7
    let px = 0
    let py = 0
    let a = 0
    const tip = b.variant === 3 ? 0.42 : 0
    for (let i = 0; i < seg; i++) {
      a += (bend * 1.5) / seg + (tip * i * b.dir) / seg
      const nx = px + (Math.sin(a) * H * 0.92) / seg
      const ny = py - (Math.cos(a) * H * 0.92) / seg
      const w = (b.variant === 2 ? 6 : 4.2) * (1 - (i / seg) * 0.55)
      this.limb(px, py, nx, ny, w, stem)
      if (b.variant === 1 && i > 0) {
        for (const d of [-1, 1]) {
          const l = 21 * (1 - (i / seg) * 0.55)
          back.sprite(s.frond, nx + d * l * 0.8, ny - 2, l * d, 7.5, d * (-0.35 + bend * 0.5) + a, c[0], c[1], c[2], 1, 0.22)
        }
      } else if (b.variant === 0 && i > 0 && i < 6) {
        const d = i % 2 ? 1 : -1
        const bx = nx + d * 11
        const by = ny - 5 + Math.sin(t * 2 + i) * 1.4
        this.limb(nx, ny, bx, by, 1.7, stem)
        back.sprite(s.orb, bx, by, 4.2, 4.2, 0, c[0], c[1], c[2], 1, lit)
        if (this.quality > 0) back.sprite(s.glow, bx, by, 12, 12, 0, c[0], c[1], c[2], 0.35 * lit, 1, 1)
      } else if (b.variant === 3 && i > 1) {
        back.sprite(s.orb, nx, ny, 2.4, 2.4, 0, c[0], c[1], c[2], 1, lit)
      }
      px = nx
      py = ny
    }
    const pulse = 1 + Math.sin(t * 2.2 + b.seed * 30) * 0.06
    if (b.variant === 2) {
      back.sprite(s.glow, px, py + 10, 38, 24, a, c[0], c[1], c[2], 0.55 * lit, 1, 1)
      back.sprite(s.cap, px, py - 2, 27 * pulse, 16 / pulse, a, c[0], c[1], c[2], 1, 0.38)
    } else {
      const z = b.variant === 3 ? 6 : b.variant === 1 ? 6.5 : 9.5
      back.sprite(s.bulb, px, py, z * pulse, z * 1.15 * pulse, a, c[0], c[1], c[2], 1, 0.6 * lit)
      back.sprite(s.glow, px, py, z * 3.4, z * 3.4, 0, c[0], c[1], c[2], 0.5 * lit, 1, 1)
    }
  }

  private saucer(b: Body): void {
    const { back, s, t } = this
    const p = of(PAINT, b.hue)
    const c = this.shade(b, 0.55 + p[0] * 0.45, 0.55 + p[1] * 0.45, 0.6 + p[2] * 0.4)
    const off = b.stall > 0 || b.frozen > 0
    const beam = !off && b.timer < -0.2 ? 1 : 0.28
    if (!off) {
      const l = 58 + beam * 42
      for (let i = 0; i < 5; i++) {
        const k = i / 4
        back.sprite(s.glow, 0, 14 + k * l, 13 + k * 24, l * 0.32, 0, p[0], p[1], p[2], 0.3 * beam * (1 - k * 0.6), 1, 1)
      }
    }
    const h = b.hw / 40
    // Pilot
    back.sprite(s.al0, 0, -7 * h, 8 * h, 9.5 * h, 0, c[1], c[0], c[2] * 0.7, 1, 0.25)
    for (const q of [-1, 1]) back.sprite(s.almond, q * 3 * h, -10 * h, -3 * q * h, 3.4 * h, 0, 1, 1, 1, 1)
    back.sprite(s.saucer, 0, 0, 46 * h, 21 * h, 0, c[0], c[1], c[2], 1, 0.12)
    for (let i = -3; i <= 3; i++) {
      const on = off ? 0.1 : 0.35 + 0.65 * Math.max(0, Math.sin(t * 5 - i * 0.9))
      const q = i % 2 ? GLOW[0] : GLOW[1]
      const ly = 8 * h - Math.abs(i) * 0.55
      back.sprite(s.orb, i * 11.4 * h, ly, 2.8, 2.6, 0, q[0], q[1], q[2], 1, on * 1.3)
      back.sprite(s.glow, i * 11.4 * h, ly, 9, 9, 0, q[0], q[1], q[2], on * 0.6, 1, 1)
    }
  }

  private plane(b: Body): void {
    const { back, s, t } = this
    const p = of(PAINT, b.hue)
    const c = this.shade(b, 0.5 + p[0] * 0.5, 0.5 + p[1] * 0.5, 0.55 + p[2] * 0.45)
    back.scale(b.dir, 1)
    const on = b.stall > 0 || b.frozen > 0 ? 0.1 : 1
    const f = 0.85 + Math.sin(t * 40 + b.seed * 9) * 0.15
    back.sprite(s.streak, -64, 0, 26 * f, 8, 0, 1, 0.45, 0.85, 0.9 * on, 1.6, 1)
    back.sprite(s.streak, -56, 0, 13 * f, 6, 0, 1, 0.95, 1, 0.9 * on, 1.8, 1)
    back.sprite(s.plane, 0, 0, 50, 23, 0, c[0], c[1], c[2], 1, 0.12)
    if (Math.sin(t * 5 + b.seed * 20) > 0.6) back.sprite(s.glow, -34, 20, 12, 12, 0, 1, 0.2, 0.3, 0.9 * on, 1.2, 1)
  }

  private blimp(b: Body): void {
    const { back, s, t } = this
    const p = of(PAINT, b.hue)
    const c = this.shade(b, 0.3 + p[0] * 0.7, 0.3 + p[1] * 0.7, 0.35 + p[2] * 0.65)
    back.scale(b.dir, 1)
    const left = b.life < Infinity ? Math.max(0.25, (b.life - b.age) / 2.6) : 1
    const h = b.hw / 54
    back.scale(h * (0.7 + 0.3 * left), h * left)
    back.sprite(s.blimp, 0, 2, 62, 37, 0, c[0], c[1], c[2], 1, 0.1)
    if (left === 1 && b.frozen <= 0) {
      const g = GLOW[Math.floor(b.seed * 4)]
      back.sprite(b.seed > 0.5 ? s.ad0 : s.ad1, 0, 1.6, 24 * b.dir, 6, 0, g[0], g[1], g[2], 0.9, 1.3)
      back.sprite(s.glow, 0, 2, 40, 18, 0, g[0], g[1], g[2], 0.18, 1, 1)
    }
    if (Math.sin(t * 3 + b.seed * 9) > 0.3) back.sprite(s.glow, 0, -23, 9, 9, 0, 1, 0.2, 0.3, 1, 1.2, 1)
  }

  private satellite(b: Body): void {
    const { back, s, t } = this
    const c = this.shade(b, 1, 1, 1)
    back.sprite(s.sat, 0, 0, 50, 22, 0, c[0], c[1], c[2], 1, 0.12)
    const on = b.stall > 0 || b.frozen > 0 ? 0 : 1
    const bl = Math.max(0, Math.sin(t * 4 + b.seed * 20))
    back.sprite(s.glow, 0, -20, 12, 12, 0, 1, 0.25, 0.35, bl * on, 1.3, 1)
    const r = (t * 0.6 + b.seed) % 1
    back.sprite(s.ring, 0, 14, 8 + r * 34, 8 + r * 34, 0, 0.4, 0.9, 1, (1 - r) * 0.28 * on, 1, 1)
  }

  private cloud(b: Body): void {
    const { back, s, t } = this
    for (let i = 0; i < 6; i++) {
      const q = hash(b.seed * 50 + i)
      const px = (i / 5 - 0.5) * b.r * 1.7
      const py = (q - 0.5) * b.r * 0.35 - Math.cos((i / 5 - 0.5) * 3) * b.r * 0.14
      const z = b.r * (0.42 + q * 0.32) * (1 + Math.sin(t * 0.5 + i * 2 + b.seed * 9) * 0.05)
      back.sprite(s[`puff${i % 3}`], px, py, z * 1.4, z, q * 0.6, 0.82, 0.66, 1, 0.34, 0.12)
    }
  }

  // ---------------------------------------------------------------- effects

  private tornado(t: Tornado, out: Batch, behind: boolean): void {
    const { s } = this
    const n = [110, 170, 240][this.quality]
    const phase = t.phase + (this.k - 1) * DT * 7.5
    const S = Math.min(1, t.strength)
    const lx = -t.uy
    const ly = t.ux
    const side = Math.atan2(ly, lx)
    const place = (k: number, off: number): [number, number] => {
      // The column snakes as it goes up.
      const o = off + Math.sin(k * 4 - phase * 0.22) * 26 * k
      return [t.x + t.ux * k * t.len + lx * o, t.y + t.uy * k * t.len + ly * o]
    }
    if (behind) {
      for (let i = 0; i < 22; i++) {
        const k = i / 21
        const R = funnel(t.width, k)
        const [x, y] = place(k, 0)
        const m = i % 3
        out.sprite(s[`puff${m}`], x, y, R * 1.55 + 10, t.len * 0.07 + R * 0.25, side + Math.sin(phase * 0.6 + i) * 0.2, 0.60, 0.50, 0.76, 0.62 * S, 0.12)
      }
    }
    for (let i = 0; i < n; i++) {
      const q = hash(i * 1.7 + t.id)
      const q2 = hash(i * 3.3 + 7)
      const k = (q + phase * (0.018 + q2 * 0.02)) % 1
      const a = q2 * TAU + phase * (1.75 - k * 0.95)
      const z = Math.sin(a)
      if (z < 0 !== behind) continue
      const R = funnel(t.width, k) * (0.8 + hash(i * 5.1) * 0.38)
      const [x, y] = place(k, Math.cos(a) * R)
      const flat = Math.abs(z)
      const len = 7 + R * 0.34 * flat
      const lum = behind ? 0.5 : 0.75 + z * 0.4
      const al = (behind ? 0.35 : 0.6) * S * Math.min(1, k * 9) * Math.min(1, (1 - k) * 5)
      const tilt = side - 0.14 * Math.sign(z)
      if (i % 23 === 0) out.sprite(s[`rock${i % 3}`], x, y, 5 + q * 6, 4 + q * 4, phase * 2 + i, 0.8, 0.7, 0.95, S)
      else if (i % 9 === 0) out.sprite(s.leaf, x, y, 5, 3, phase * 3 + i, 0.75, 1, 0.3, S, 0.35)
      else out.sprite(s.streak, x, y, len, 3 + q * 4.6, tilt, 0.96 * lum, 0.86 * lum, 1.08 * lum, al, 0.3)
    }
    if (!behind) {
      // Skirt of dust where it touches down
      for (let i = 0; i < 10; i++) {
        const a = phase * 0.9 + (i / 10) * TAU
        const [x, y] = place(0.015, Math.cos(a) * t.width * 0.62)
        out.sprite(s[`puff${i % 3}`], x + t.ux * 12, y + t.uy * 12, t.width * 0.36, t.width * 0.2, side, 0.66, 0.5, 0.72, 0.5 * S, 0.1)
      }
      for (let i = 0; i < 9; i++) {
        const a = phase * 0.5 + (i / 9) * TAU
        const R = t.width * 1.1
        const [x, y] = place(1, Math.cos(a) * R)
        out.sprite(s[`puff${i % 3}`], x, y, t.width * 0.72, t.width * 0.34, side, 0.5, 0.4, 0.66, 0.42 * S, 0.06)
      }
    }
  }

  private bolt(b: Bolt): void {
    const { front, s } = this
    const g = b.gain
    const w = b.arc ? 0.6 : 1
    const path = (p: Float32Array, n: number, k: number) => {
      const c = Math.max(1.1, 2.7 * k * w * (0.5 + g))
      for (let i = 0; i < n - 1; i++) {
        const j = i * 2
        const f = 1 - (i / n) * (k < 1 ? 0.7 : 0.1)
        front.line(s.streak, p[j], p[j + 1], p[j + 2], p[j + 3], c * 6 * f, 0.35, 0.55, 1, 0.34 * g, 1, 1)
        front.line(s.bar, p[j], p[j + 1], p[j + 2], p[j + 3], c * f, 0.8, 0.92, 1, Math.min(1, g * 1.5), 3.2, 1)
      }
    }
    path(b.pts, b.n, 1)
    for (const q of b.branches) path(q.pts, q.n, q.w)
    front.sprite(s.glow, b.x, b.y, (b.arc ? 44 : 120) * g + 8, (b.arc ? 44 : 120) * g + 8, 0, 0.55, 0.75, 1, 0.8 * g, 1.3, 1)
  }

  private blasts(): void {
    const { front, s, w } = this
    for (const b of w.blasts) {
      const e = 1 - Math.pow(1 - b.t, 3)
      const a = 1 - b.t
      const R = b.r * (0.25 + 0.6 * e)
      front.sprite(s.glow, b.x, b.y, R * 1.7, R * 1.7, 0, 1, 0.5, 0.16, a * 0.6, 1, 1)
      front.sprite(s.glow, b.x, b.y, R * 0.8, R * 0.8, 0, 1, 0.9, 0.6, a * a * 0.8, 1, 1)
    }
  }

  private frost(): void {
    const { front, s, w } = this
    const f = w.frost
    if (!f.on) return
    const a = Math.min(1, f.t * 6)
    const t = this.t
    const sx = f.x + 70
    const sy = -60
    const l = 1 + Math.sin(t * 31) * 0.12
    front.line(s.streak, sx, sy, f.x, f.y, 34 * l, 0.25, 0.8, 1, 0.3 * a, 1, 1)
    front.line(s.bar, sx, sy, f.x, f.y, 7 * l, 0.35, 0.9, 1, 0.6 * a, 1, 1)
    front.line(s.bar, sx, sy, f.x, f.y, 2.6, 0.9, 1, 1, 0.9 * a, 2.4, 1)
    front.sprite(s.glow, f.x, f.y, FROST_R * 1.5, FROST_R * 1.5, 0, 0.35, 0.85, 1, 0.55 * a, 1, 1)
    for (let i = 0; i < 6; i++) {
      const q = (i / 6) * TAU + t * 0.7
      front.sprite(s.flake, f.x + Math.cos(q) * FROST_R * 0.8, f.y + Math.sin(q) * FROST_R * 0.8, 8, 8, t * 2 + i, 0.8, 0.97, 1, 0.85 * a, 1)
    }
    front.sprite(s.ring, f.x, f.y, FROST_R * 1.12, FROST_R * 1.12, 0, 0.5, 0.95, 1, 0.5 * a, 1, 1)
  }

  private aim(): void {
    const { front, s, w } = this
    const m = w.aim
    if (!m.on) return
    const k = Math.min(1, 0.25 + m.t / 1.5)
    const R = 26 + 50 * k
    const t = this.t
    front.sprite(s.ring, m.x, m.y, R, R, 0, 1, 0.5, 0.2, 0.9, 1.2, 1)
    front.sprite(s.ring, m.x, m.y, R * (0.4 + 0.5 * ((t * 1.4) % 1)), R * (0.4 + 0.5 * ((t * 1.4) % 1)), 0, 1, 0.7, 0.3, 0.6, 1, 1)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + t
      front.line(s.bar, m.x + Math.cos(a) * R * 0.8, m.y + Math.sin(a) * R * 0.8, m.x + Math.cos(a) * R * 1.15, m.y + Math.sin(a) * R * 1.15, 2, 1, 0.7, 0.3, 0.9, 1.4, 1)
    }
  }

  private particles(): void {
    const { front, s, w, k } = this
    const p = w.parts
    const back = (k - 1) * DT
    for (let i = 0; i < p.top; i++) {
      const life = p.life[i]
      const age = p.age[i]
      if (age >= life) continue
      const q = age / life
      const x = p.x[i] + p.vx[i] * back
      const y = p.y[i] + p.vy[i] * back
      const z = p.size[i]
      const rot = p.rot[i]
      switch (p.kind[i]) {
        case P.spark: {
          const v = Math.hypot(p.vx[i], p.vy[i])
          const cold = p.hue[i] > 0.3
          front.sprite(s.streak, x, y, z * 1.6 + v * 0.022, z * 1.3, Math.atan2(p.vy[i], p.vx[i]), cold ? 0.55 : 1, cold ? 0.8 : 0.7, cold ? 1 : 0.3, 1 - q, 2, 1)
          break
        }
        case P.ember:
          front.sprite(s.glow, x, y, z * 2.6 * (1 - q * 0.5), z * 2.6 * (1 - q * 0.5), 0, 1, 0.62 - q * 0.35, 0.2, 1 - q, 1.7, 1)
          break
        case P.smoke: {
          const r = z * (0.6 + q * 1.6)
          front.sprite(s[`puff${i % 3}`], x, y, r, r, rot + q, 0.3, 0.25, 0.36, 0.55 * (1 - q) * Math.min(1, q * 7))
          break
        }
        case P.dust: {
          const r = z * (0.6 + q * 1.2)
          const c = p.hue[i] > 0.5
          front.sprite(s[`puff${i % 3}`], x, y, r, r * 0.8, rot, c ? 0.9 : 0.62, c ? 0.75 : 0.5, c ? 1 : 0.72, 0.42 * (1 - q))
          break
        }
        case P.steam: {
          const r = z * (0.5 + q * 1.5)
          front.sprite(s[`puff${i % 3}`], x, y, r, r, rot, 0.85, 0.9, 1, 0.34 * (1 - q), 0.15)
          break
        }
        case P.drop: {
          const v = Math.hypot(p.vx[i], p.vy[i])
          front.sprite(s.orb, x, y, z * 0.7 + v * 0.007, z * 0.62, Math.atan2(p.vy[i], p.vx[i]), 0.5, 0.88, 1, 0.8 * (1 - q * 0.6), 0.25)
          break
        }
        case P.shard:
          front.sprite(s.shard, x, y, z, z * 1.1, rot, 0.72, 0.93, 1, 1 - q * q, 0.5)
          break
        case P.debris:
          front.sprite(s.shard, x, y, z, z, rot, 0.45, 0.36, 0.5, 1 - q * q)
          break
        case P.glow: {
          const c = of(GLOW, p.hue[i])
          front.sprite(s.glow, x, y, z * 3 * (1 - q * 0.6), z * 3 * (1 - q * 0.6), 0, c[0], c[1], c[2], (1 - q) * 0.95, 1.3, 1)
          break
        }
        case P.leaf:
          front.sprite(s.leaf, x, y, z * 1.5, z, rot, 0.72, 1, 0.32, 1 - q, 0.3)
          break
        case P.snow:
          front.sprite(s.flake, x, y, z * 1.3, z * 1.3, rot, 0.8, 0.97, 1, 1 - q, 0.7)
          break
        case P.flame: {
          const r = z * (1 - q * 0.55) * Math.min(1, 0.4 + q * 8)
          const lean = Math.atan2(p.vx[i], -p.vy[i] + 60) * 0.7
          front.sprite(s.flame, x, y, r * 0.72, r, lean, 1, 0.52 - q * 0.34, 0.12, (1 - q) * 0.42, 1, 1)
          break
        }
      }
    }
  }
}

const scratch: Sprite = { u0: 0, v0: 0, u1: 0, v1: 0, hw: 0, hh: 0 }
/** A window into a sprite, given as fractions of it. */
function window4(s: Sprite, u0: number, v0: number, u1: number, v1: number): Sprite {
  const du = s.u1 - s.u0
  const dv = s.v1 - s.v0
  scratch.u0 = s.u0 + du * u0
  scratch.u1 = s.u0 + du * u1
  scratch.v0 = s.v0 + dv * v0
  scratch.v1 = s.v0 + dv * v1
  return scratch
}
