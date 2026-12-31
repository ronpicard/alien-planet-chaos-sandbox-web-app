/** Small seeded generator (mulberry32) so simulations are repeatable in tests. */
export class Rng {
  private s: number
  constructor(seed = 1) {
    this.s = seed >>> 0
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0
    let t = this.s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next()
  }
  /** Symmetric range, -a..a. */
  spread(a: number): number {
    return (this.next() * 2 - 1) * a
  }
  int(n: number): number {
    return Math.floor(this.next() * n)
  }
  pick<T>(a: readonly T[]): T {
    return a[this.int(a.length)]
  }
  chance(p: number): boolean {
    return this.next() < p
  }
}
