export const LEVELS = ['Calm', 'Uneasy', 'Rowdy', 'Mayhem', 'Cataclysm'] as const

/** Score, meter and combo. Different kinds of trouble in quick succession multiply each other. */
export class Chaos {
  meter = 0
  score = 0
  combo = 0
  bestCombo = 0
  private window = 0
  private readonly recent = new Map<string, number>()

  add(points: number, type: string): void {
    this.recent.set(type, 3.2)
    this.combo = Math.min(99, this.combo + 1)
    this.bestCombo = Math.max(this.bestCombo, this.combo)
    this.window = 2.4
    this.score += Math.round(points * this.multiplier)
    this.meter = Math.min(100, this.meter + points * 0.045 * (1 + 0.12 * this.recent.size))
  }

  get multiplier(): number {
    return Math.max(1, Math.min(8, this.recent.size))
  }

  get level(): number {
    return Math.min(4, Math.floor(this.meter / 20))
  }

  step(dt: number): void {
    this.meter = Math.max(0, this.meter - dt * (1.2 + this.meter * 0.055))
    this.window -= dt
    if (this.window <= 0) this.combo = 0
    for (const [k, t] of this.recent) {
      if (t - dt <= 0) this.recent.delete(k)
      else this.recent.set(k, t - dt)
    }
  }

  reset(): void {
    this.meter = this.score = this.combo = this.bestCombo = this.window = 0
    this.recent.clear()
  }
}
