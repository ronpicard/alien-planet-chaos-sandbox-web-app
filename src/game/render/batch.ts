import type { Sprite } from './atlas'

/** Floats per sprite instance. */
export const STRIDE = 18
export const MAX_SPRITES = 7000

/**
 * A flat list of sprites for either renderer.
 * Coordinates pass through a small affine stack so whole creatures can be squashed or stretched.
 */
export class Batch {
  readonly data = new Float32Array(MAX_SPRITES * STRIDE)
  n = 0
  // Current transform: [a c e; b d f]
  a = 1
  b = 0
  c = 0
  d = 1
  e = 0
  f = 0
  private readonly stack = new Float32Array(6 * 16)
  private sp = 0

  clear(): void {
    this.n = 0
    this.sp = 0
    this.identity()
  }
  identity(): void {
    this.a = this.d = 1
    this.b = this.c = this.e = this.f = 0
  }
  push(): void {
    const s = this.stack
    const i = this.sp++ * 6
    s[i] = this.a
    s[i + 1] = this.b
    s[i + 2] = this.c
    s[i + 3] = this.d
    s[i + 4] = this.e
    s[i + 5] = this.f
  }
  pop(): void {
    const s = this.stack
    const i = --this.sp * 6
    this.a = s[i]
    this.b = s[i + 1]
    this.c = s[i + 2]
    this.d = s[i + 3]
    this.e = s[i + 4]
    this.f = s[i + 5]
  }
  move(x: number, y: number): void {
    this.e += this.a * x + this.c * y
    this.f += this.b * x + this.d * y
  }
  rotate(t: number): void {
    const cs = Math.cos(t)
    const sn = Math.sin(t)
    const { a, b, c, d } = this
    this.a = a * cs + c * sn
    this.b = b * cs + d * sn
    this.c = c * cs - a * sn
    this.d = d * cs - b * sn
  }
  scale(x: number, y: number): void {
    this.a *= x
    this.b *= x
    this.c *= y
    this.d *= y
  }

  /**
   * One sprite at (x, y) with half size (hw, hh), turned by `rot`.
   * `glow` adds self-light; `add` 1 makes it additive; `rag` tears the edges.
   */
  sprite(
    s: Sprite, x: number, y: number, hw: number, hh: number, rot: number, r: number, g: number, b: number, alpha: number, glow = 0, add = 0,
    rag = 0, seed = 0,
  ): void {
    if (this.n >= MAX_SPRITES || alpha <= 0.003) return
    const o = this.n++ * STRIDE
    const v = this.data
    const cs = rot === 0 ? 1 : Math.cos(rot)
    const sn = rot === 0 ? 0 : Math.sin(rot)
    v[o] = this.a * x + this.c * y + this.e
    v[o + 1] = this.b * x + this.d * y + this.f
    v[o + 2] = (this.a * cs + this.c * sn) * hw
    v[o + 3] = (this.b * cs + this.d * sn) * hw
    v[o + 4] = (this.c * cs - this.a * sn) * hh
    v[o + 5] = (this.d * cs - this.b * sn) * hh
    v[o + 6] = s.u0
    v[o + 7] = s.v0
    v[o + 8] = s.u1
    v[o + 9] = s.v1
    v[o + 10] = r
    v[o + 11] = g
    v[o + 12] = b
    v[o + 13] = alpha
    v[o + 14] = glow
    v[o + 15] = add
    v[o + 16] = rag
    v[o + 17] = seed
  }

  /** A bar between two points. */
  line(s: Sprite, x0: number, y0: number, x1: number, y1: number, w: number, r: number, g: number, b: number, alpha: number, glow = 0, add = 0): void {
    const dx = x1 - x0
    const dy = y1 - y0
    const l = Math.hypot(dx, dy)
    this.sprite(s, (x0 + x1) / 2, (y0 + y1) / 2, l / 2 + w * 0.5, w, Math.atan2(dy, dx), r, g, b, alpha, glow, add)
  }
}
