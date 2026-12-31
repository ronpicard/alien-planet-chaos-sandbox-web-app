import type { World } from '../sim/world'
import type { Atlas } from './atlas'
import type { Batch } from './batch'
import type { View } from './scenery'

export type Frame = {
  world: World
  back: Batch
  front: Batch
  /** Blend between the previous and current step. */
  k: number
  /** Seconds of real time, for scenery that keeps moving while paused. */
  t: number
  /** Camera shake in CSS pixels. */
  sx: number
  sy: number
  /** 0..1 strength of scene-wide light pulses. */
  flash: number
  /** Pointer position for parallax, -1..1. */
  lx: number
  ly: number
}

export interface Renderer {
  readonly kind: 'webgl2' | 'canvas'
  resize(view: View, dpr: number): void
  /** 0 low, 1 medium, 2 high. */
  setQuality(q: number): void
  draw(f: Frame): void
  destroy(): void
}

export type MakeRenderer = (canvas: HTMLCanvasElement, atlas: Atlas) => Renderer | null
