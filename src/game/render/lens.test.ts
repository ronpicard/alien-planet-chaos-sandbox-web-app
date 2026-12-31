import { describe, expect, it } from 'vitest'
import { SHADOW, trace, type Trace } from './lens'

const t: Trace = { x1: 0, y1: 0, x2: 0, y2: 0, ox: 0, oy: 0, escaped: false }

describe('black hole light paths', () => {
  it('captures rays inside the critical impact parameter 3√3/2 and lets others pass', () => {
    for (const a of [0.3, 1.2, 2.5, 4]) {
      const at = (b: number) => trace(Math.cos(a) * b, Math.sin(a) * b, t).escaped
      expect(at(SHADOW * 0.96)).toBe(false)
      expect(at(SHADOW * 1.04)).toBe(true)
    }
  })
  it('bends far rays towards the hole, less the further they pass', () => {
    const near = trace(6, 0, t).ox
    const far = trace(13, 0, t).ox
    expect(near).toBeLessThan(0)
    expect(far).toBeLessThan(0)
    expect(Math.abs(far)).toBeLessThan(Math.abs(near))
  })
  it('lifts the far side of the disc into view above the shadow', () => {
    // Aimed just above the shadow, a ray still crosses the disc behind the hole.
    trace(0, 4.2, t)
    const r = Math.hypot(t.x1, t.y1)
    expect(r).toBeGreaterThan(3)
    expect(r).toBeLessThan(12)
  })
})
