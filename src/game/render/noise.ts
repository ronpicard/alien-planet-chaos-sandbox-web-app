import { Rng } from '../sim/rng'

export const NOISE_SIZE = 256

/** Tileable fractal noise, a different field per channel, stretched to use the full 0..1 range. */
export function noisePixels(): Uint8Array {
  const N = NOISE_SIZE
  const out = new Uint8Array(N * N * 4).fill(255)
  const r = new Rng(5)
  for (let ch = 0; ch < 3; ch++) {
    const f = new Float32Array(N * N)
    let amp = 1
    for (let cells = 6; cells <= 96; cells *= 2) {
      const g = Float32Array.from({ length: cells * cells }, () => r.next())
      for (let y = 0; y < N; y++) {
        const fy = (y / N) * cells
        const y0 = Math.floor(fy)
        const ty = smooth(fy - y0)
        const y1 = (y0 + 1) % cells
        for (let x = 0; x < N; x++) {
          const fx = (x / N) * cells
          const x0 = Math.floor(fx)
          const tx = smooth(fx - x0)
          const x1 = (x0 + 1) % cells
          const a = g[y0 * cells + x0] * (1 - tx) + g[y0 * cells + x1] * tx
          const b = g[y1 * cells + x0] * (1 - tx) + g[y1 * cells + x1] * tx
          f[y * N + x] += amp * (a * (1 - ty) + b * ty)
        }
      }
      amp *= 0.52
    }
    let lo = Infinity
    let hi = -Infinity
    for (const v of f) {
      lo = Math.min(lo, v)
      hi = Math.max(hi, v)
    }
    const c = (lo + hi) / 2
    const s = 1.35 / (hi - lo)
    for (let i = 0; i < f.length; i++) out[i * 4 + ch] = Math.max(0, Math.min(255, ((f[i] - c) * s + 0.5) * 255))
  }
  return out
}

const smooth = (t: number) => t * t * (3 - 2 * t)
