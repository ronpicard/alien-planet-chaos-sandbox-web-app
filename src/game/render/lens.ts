/**
 * Light paths around a non-spinning black hole, traced once and stored as a table.
 *
 * Units are Schwarzschild radii. A photon with angular momentum h follows
 * a = -1.5 h² r / |r|⁵, which reproduces the exact null geodesics in the orbital plane.
 * The critical impact parameter is 3√3/2 ≈ 2.598: rays aimed closer than that are captured,
 * which is why the dark disc looks 2.6 times wider than the horizon.
 */
export const SHADOW = (3 * Math.sqrt(3)) / 2
export const DISC_IN = 3
export const DISC_OUT = 9
/** Tilt of the disc from edge-on, in radians. */
export const TILT = 0.21
export const LUT = 320

export type Trace = {
  /** First two places the ray crosses the disc plane, as in-plane coordinates. */
  x1: number
  y1: number
  x2: number
  y2: number
  /** Where the escaped ray meets the backdrop, relative to where it was aimed. */
  ox: number
  oy: number
  escaped: boolean
}

const FAR = 26
const WALL = 9

export function trace(px: number, py: number, out: Trace): Trace {
  let x = px
  let y = py
  let z = FAR
  let vx = 0
  let vy = 0
  let vz = -1
  const h2 = px * px + py * py
  const ny = Math.cos(TILT)
  const nz = Math.sin(TILT)
  let side = y * ny + z * nz
  let hits = 0
  out.x1 = out.y1 = out.x2 = out.y2 = 0
  out.ox = out.oy = 0
  out.escaped = false
  for (let i = 0; i < 400; i++) {
    const r2 = x * x + y * y + z * z
    const r = Math.sqrt(r2)
    if (r < 1.02) return out
    if (r > FAR * 1.3 || (z < -WALL && vz < 0)) break
    // Finer steps close in, where paths bend hard.
    const dt = Math.max(0.03, Math.min(1.2, (r - 0.9) * 0.1))
    const k = (-1.5 * h2) / (r2 * r2 * r)
    const mx = vx + k * x * dt * 0.5
    const my = vy + k * y * dt * 0.5
    const mz = vz + k * z * dt * 0.5
    const qx = x + mx * dt
    const qy = y + my * dt
    const qz = z + mz * dt
    const q2 = qx * qx + qy * qy + qz * qz
    const k2 = (-1.5 * h2) / (q2 * q2 * Math.sqrt(q2))
    vx = mx + k2 * qx * dt * 0.5
    vy = my + k2 * qy * dt * 0.5
    vz = mz + k2 * qz * dt * 0.5
    const s = qy * ny + qz * nz
    if (s * side < 0 && hits < 2) {
      const t = side / (side - s)
      const cx = x + (qx - x) * t
      const cy = y + (qy - y) * t
      const cz = z + (qz - z) * t
      // In-plane axes: x, and the direction across it.
      const cv = cz * ny - cy * nz
      if (hits === 0) {
        out.x1 = cx
        out.y1 = cv
      } else {
        out.x2 = cx
        out.y2 = cv
      }
      hits++
    }
    side = s
    x = qx
    y = qy
    z = qz
  }
  out.escaped = true
  // Rays turned back towards the viewer never reach the backdrop; clamp them to a wide offset.
  const f = vz < -0.12 ? (-WALL - z) / vz : 0
  const ox = x + vx * f - px
  const oy = y + vy * f - py
  const l = Math.hypot(ox, oy)
  const c = l > 14 ? 14 / l : 1
  out.ox = ox * c
  out.oy = oy * c
  // No crossing: aim the entry far out along the way the ray left, so the table stays continuous.
  const cv = vz * ny - vy * nz
  const m = 40 / Math.max(1e-6, Math.hypot(vx, cv))
  if (hits < 1) {
    out.x1 = vx * m
    out.y1 = cv * m
  }
  if (hits < 2) {
    out.x2 = vx * m
    out.y2 = cv * m
  }
  return out
}

/** Radial squeeze that gives the photon ring more texels than the far field. */
export const pack = (r: number): number => r / (r + 4)

/** Two RGBA float tables: disc crossings, and backdrop offset + escape flag. */
export function bakeLens(): { hits: Float32Array; bend: Float32Array } {
  const hits = new Float32Array(LUT * LUT * 4)
  const bend = new Float32Array(LUT * LUT * 4)
  const t: Trace = { x1: 0, y1: 0, x2: 0, y2: 0, ox: 0, oy: 0, escaped: false }
  const half = LUT / 2
  for (let j = 0; j < LUT; j++) {
    for (let i = half; i < LUT; i++) {
      const u = (i + 0.5) / half - 1
      const v = (j + 0.5) / half - 1
      const q = Math.hypot(u, v)
      const o = (j * LUT + i) * 4
      const m = (j * LUT + (LUT - 1 - i)) * 4
      if (q > 0.85) {
        // Beyond the table's useful range nothing bends enough to see.
        hits[o] = hits[o + 1] = hits[o + 2] = hits[o + 3] = 40
        hits[m] = hits[m + 1] = hits[m + 2] = hits[m + 3] = 40
        bend[o + 2] = bend[m + 2] = 1
        continue
      }
      const r = (4 * q) / (1 - q)
      trace((u / q) * r, (v / q) * r, t)
      hits[o] = t.x1
      hits[o + 1] = hits[m + 1] = t.y1
      hits[o + 2] = t.x2
      hits[o + 3] = hits[m + 3] = t.y2
      hits[m] = -t.x1
      hits[m + 2] = -t.x2
      bend[o] = t.ox
      bend[o + 1] = bend[m + 1] = t.oy
      bend[m] = -t.ox
      bend[o + 2] = bend[m + 2] = t.escaped ? 1 : 0
    }
  }
  return { hits, bend }
}
