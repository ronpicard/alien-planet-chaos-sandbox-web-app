import { MAX_PARTICLES } from './config'

export const P = {
  spark: 0,
  ember: 1,
  smoke: 2,
  dust: 3,
  drop: 4,
  shard: 5,
  debris: 6,
  glow: 7,
  leaf: 8,
  steam: 9,
  snow: 10,
  flame: 11,
} as const
export type PKind = (typeof P)[keyof typeof P]

/** Fixed-size particle store. When full, the oldest slot is reused, so it can never grow. */
export class Particles {
  readonly cap = MAX_PARTICLES
  readonly x = new Float32Array(MAX_PARTICLES)
  readonly y = new Float32Array(MAX_PARTICLES)
  readonly vx = new Float32Array(MAX_PARTICLES)
  readonly vy = new Float32Array(MAX_PARTICLES)
  readonly age = new Float32Array(MAX_PARTICLES)
  readonly life = new Float32Array(MAX_PARTICLES)
  readonly size = new Float32Array(MAX_PARTICLES)
  readonly rot = new Float32Array(MAX_PARTICLES)
  readonly spin = new Float32Array(MAX_PARTICLES)
  readonly hue = new Float32Array(MAX_PARTICLES)
  readonly kind = new Uint8Array(MAX_PARTICLES)
  private head = 0
  /** Highest slot ever used, so loops skip the untouched tail. */
  top = 0
  /** 0..1 share of requested particles that are created, lowered on slow devices. */
  density = 1

  private skip = 0

  clear(): void {
    this.skip = 0
    this.life.fill(0)
    this.age.fill(0)
    this.head = this.top = 0
  }

  emit(kind: PKind, x: number, y: number, vx: number, vy: number, size: number, life: number, hue = 0, spin = 0): void {
    // Thin the stream evenly on slow devices.
    this.skip += this.density
    if (this.skip < 1) return
    this.skip -= 1
    const i = this.head
    this.head = (i + 1) % this.cap
    if (i >= this.top) this.top = i + 1
    this.kind[i] = kind
    this.x[i] = x
    this.y[i] = y
    this.vx[i] = vx
    this.vy[i] = vy
    this.size[i] = size
    this.age[i] = 0
    this.life[i] = life
    this.hue[i] = hue
    this.spin[i] = spin
    this.rot[i] = spin * 3
  }

  step(dt: number, gx: number, gy: number): void {
    const { x, y, vx, vy, age, life, rot, spin, kind } = this
    for (let i = 0; i < this.top; i++) {
      if (age[i] >= life[i]) continue
      age[i] += dt
      let g = 0
      let drag = 0.6
      switch (kind[i]) {
        case P.spark: g = 0.7; drag = 1.2; break
        case P.ember: g = -0.1; drag = 1.4; break
        case P.smoke: g = -0.09; drag = 1.8; break
        case P.dust: g = -0.01; drag = 2.6; break
        case P.drop: g = 0.9; drag = 0.2; break
        case P.shard: g = 0.9; drag = 0.3; break
        case P.debris: g = 1; drag = 0.2; break
        case P.glow: g = 0; drag = 2; break
        case P.leaf: g = 0.12; drag = 1.6; break
        case P.steam: g = -0.2; drag = 1.6; break
        case P.snow: g = 0.08; drag = 1.8; break
        case P.flame: g = -0.32; drag = 2.2; break
      }
      const d = Math.max(0, 1 - drag * dt)
      vx[i] = (vx[i] + gx * g * dt) * d
      vy[i] = (vy[i] + gy * g * dt) * d
      x[i] += vx[i] * dt
      y[i] += vy[i] * dt
      rot[i] += spin[i] * dt
    }
  }

  get live(): number {
    let n = 0
    for (let i = 0; i < this.top; i++) if (this.age[i] < this.life[i]) n++
    return n
  }
}
