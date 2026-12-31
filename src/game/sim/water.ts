import type { Bounds, Edge } from './types'

/**
 * Shallow-water heightfield along one edge of the world.
 * `h` is depth per column, `u` the flow speed on the faces between columns.
 * Depth only moves between neighbours, so volume is conserved apart from the explicit drain.
 */
export const COLS = 180

export class Water {
  readonly h = new Float32Array(COLS)
  readonly u = new Float32Array(COLS + 1)
  readonly ice = new Float32Array(COLS)
  readonly foam = new Float32Array(COLS)
  private readonly q = new Float32Array(COLS + 1)
  readonly edge: Edge
  length = 1
  dx = 1
  volume = 0
  peak = 0
  constructor(edge: Edge) {
    this.edge = edge
  }

  resize(b: Bounds): void {
    const len = this.edge < 2 ? b.r - b.l : b.b - b.t
    this.length = Math.max(1, len)
    this.dx = this.length / COLS
  }

  clear(): void {
    this.h.fill(0)
    this.u.fill(0)
    this.ice.fill(0)
    this.foam.fill(0)
    this.volume = this.peak = 0
  }

  get active(): boolean {
    return this.volume > 1
  }

  /** `along` and `into` are the gravity components along the edge and into it. */
  step(dt: number, along: number, into: number, drain: number): void {
    if (this.volume <= 0) return
    const { h, u, q, dx, ice, foam } = this
    const g = Math.max(0, into)
    const c = Math.sqrt(g * Math.max(this.peak, 1)) + 420
    const sub = Math.min(6, Math.max(1, Math.ceil((dt * c) / (dx * 0.45))))
    const k = dt / sub
    for (let s = 0; s < sub; s++) {
      for (let i = 1; i < COLS; i++) {
        const v = u[i]
        // Upwind advection keeps steep fronts stable.
        const adv = v > 0 ? (v * (v - u[i - 1])) / dx : (v * (u[i + 1] - v)) / dx
        const depth = Math.max(h[i - 1], h[i])
        let nv = v + k * (along - (g * (h[i] - h[i - 1])) / dx - adv)
        nv *= 1 - Math.min(0.9, k * (0.12 + 5 / (depth + 4)))
        nv *= 1 - 0.97 * Math.max(ice[i - 1], ice[i])
        q[i] = Math.max(-900, Math.min(900, nv))
      }
      for (let i = 1; i < COLS; i++) u[i] = q[i]
      u[0] = u[COLS] = 0
      q[0] = q[COLS] = 0
      for (let i = 1; i < COLS; i++) q[i] = u[i] * (u[i] > 0 ? h[i - 1] : h[i])
      // Never move more water out of a column than it holds.
      for (let i = 0; i < COLS; i++) {
        const out = (Math.max(0, q[i + 1]) + Math.max(0, -q[i])) * k
        const have = h[i] * dx
        if (out > have && out > 0) {
          const f = have / out
          if (q[i + 1] > 0) q[i + 1] *= f
          if (q[i] < 0) q[i] *= f
        }
      }
      for (let i = 0; i < COLS; i++) h[i] = Math.max(0, h[i] - (k * (q[i + 1] - q[i])) / dx)
    }
    // A touch of mixing between neighbours stops column-to-column ripples. It moves water, never makes it.
    let flow = 0
    for (let i = 0; i < COLS; i++) {
      const next = i < COLS - 1 ? (h[i] - h[i + 1]) * 0.12 : 0
      h[i] += flow - next
      flow = next
    }
    let sum = 0
    let top = 0
    const keep = Math.max(0, 1 - drain * dt)
    for (let i = 0; i < COLS; i++) {
      let d = h[i] * (ice[i] > 0.4 ? 1 : keep)
      if (d < 0.05) d = 0
      h[i] = d
      sum += d * dx
      if (d > top) top = d
      ice[i] = Math.max(0, ice[i] - dt * 0.16)
      const steep = i > 0 ? Math.abs(h[i] - h[i - 1]) / dx : 0
      foam[i] = Math.min(1, foam[i] * (1 - dt * 1.1) + (steep > 0.4 ? dt * 7 * Math.min(1.5, steep - 0.3) : 0))
    }
    this.volume = sum
    this.peak = top
  }

  /** Add water of this volume around position `s`, moving with speed `v`. */
  pour(s: number, volume: number, spread: number, v: number): void {
    const { h, u, dx } = this
    const m = Math.max(0, Math.min(COLS - 1, Math.floor(s / dx)))
    const n = Math.max(1, Math.round(spread / dx))
    const a = Math.max(0, m - n)
    const b = Math.min(COLS - 1, m + n)
    let tot = 0
    for (let i = a; i <= b; i++) tot += 1 + Math.cos(((i - m) / (n + 1)) * Math.PI)
    for (let i = a; i <= b; i++) {
      const f = (1 + Math.cos(((i - m) / (n + 1)) * Math.PI)) / tot
      h[i] += (volume * f) / dx
      if (v !== 0 && i > 0) u[i] += (v - u[i]) * 0.5
    }
    this.volume += volume
    this.peak = Math.max(this.peak, h[m])
  }

  /** Remove up to `rate` of the depth near `s`; returns the volume taken. */
  boil(s: number, spread: number, rate: number): number {
    const { h, dx } = this
    let got = 0
    const a = Math.max(0, Math.floor((s - spread) / dx))
    const b = Math.min(COLS - 1, Math.ceil((s + spread) / dx))
    for (let i = a; i <= b; i++) {
      const f = 1 - Math.abs(i * dx - s) / (spread + dx)
      const d = h[i] * Math.min(1, rate * Math.max(0, f))
      h[i] -= d
      got += d * dx
    }
    return got
  }

  /** Push the surface outwards from an impact. */
  kick(s: number, spread: number, v: number): void {
    const { u, dx, h } = this
    const a = Math.max(1, Math.floor((s - spread) / dx))
    const b = Math.min(COLS - 1, Math.ceil((s + spread) / dx))
    for (let i = a; i <= b; i++) {
      if (h[i] < 0.5 && h[i - 1] < 0.5) continue
      const t = (i * dx - s) / spread
      if (Math.abs(t) < 1) u[i] += v * Math.sin(t * Math.PI)
    }
  }

  depthAt(s: number): number {
    const f = Math.max(0, Math.min(COLS - 1.001, s / this.dx - 0.5))
    const i = Math.floor(f)
    return this.h[i] + (this.h[i + 1] - this.h[i]) * (f - i)
  }

  flowAt(s: number): number {
    const f = Math.max(0, Math.min(COLS - 0.001, s / this.dx))
    const i = Math.floor(f)
    return this.u[i] + (this.u[i + 1] - this.u[i]) * (f - i)
  }
}

/** Distance along an edge, and height above it, for a world point. */
export function toEdge(e: Edge, b: Bounds, x: number, y: number): [number, number] {
  if (e === 0) return [x - b.l, b.b - y]
  if (e === 1) return [x - b.l, y - b.t]
  if (e === 2) return [y - b.t, x - b.l]
  return [y - b.t, b.r - x]
}

export function fromEdge(e: Edge, b: Bounds, s: number, d: number): [number, number] {
  if (e === 0) return [b.l + s, b.b - d]
  if (e === 1) return [b.l + s, b.t + d]
  if (e === 2) return [b.l + d, b.t + s]
  return [b.r - d, b.t + s]
}
