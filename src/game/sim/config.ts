import type { Kind } from './types'

export const DT = 1 / 60
export const GRAVITY = 1050
export const MAX_SPEED = 1500
/** Hard ceilings. The simulation never exceeds these, whatever the player does. */
export const MAX_BODIES = 240
export const MAX_CHUNKS = 90
export const MAX_PARTICLES = 1800
export const MAX_HOLES = 3
export const MAX_SUNS = 3
export const MAX_TORNADOES = 3
export const MAX_BOLTS = 14
export const MAX_METEORS = 5
export const MAX_RIPPLES = 6
/** Full-scene light pulses are spaced at least this far apart in real time (under 3 per second). */
export const FLASH_GAP = 0.42

export const CAT = {
  orb: 1,
  creature: 2,
  car: 4,
  building: 8,
  loose: 16,
  meteor: 32,
  space: 64,
  none: 0,
} as const

type Spec = {
  density: number
  friction: number
  bounce: number
  /** Share of gravity felt. Flyers feel none until they stall. */
  grav: number
  /** Relative density in water: below 1 floats. */
  float: number
  cat: number
  mask: number
}

const { orb, creature, car, building, loose, meteor, space } = CAT
export const SPEC: Record<Kind, Spec> = {
  alien: { density: 0.8, friction: 0.5, bounce: 0.25, grav: 1, float: 0.62, cat: creature, mask: loose | meteor },
  pet: { density: 0.8, friction: 0.5, bounce: 0.3, grav: 1, float: 0.5, cat: creature, mask: loose | meteor },
  car: { density: 1, friction: 0.12, bounce: 0.3, grav: 1, float: 0.42, cat: car, mask: car | loose | meteor },
  building: { density: 2, friction: 0.7, bounce: 0.05, grav: 1, float: 1.25, cat: building, mask: building | loose | meteor },
  plant: { density: 0.3, friction: 0.6, bounce: 0.1, grav: 1, float: 0.4, cat: 0, mask: 0 },
  rock: { density: 2.4, friction: 0.7, bounce: 0.15, grav: 1, float: 2.2, cat: loose, mask: orb | creature | car | building | loose | meteor },
  asteroid: { density: 2, friction: 0.5, bounce: 0.5, grav: 0, float: 2, cat: space, mask: space | loose },
  saucer: { density: 0.8, friction: 0.3, bounce: 0.5, grav: 0, float: 0.4, cat: 0, mask: 0 },
  plane: { density: 0.7, friction: 0.3, bounce: 0.3, grav: 0, float: 0.6, cat: 0, mask: 0 },
  blimp: { density: 0.1, friction: 0.3, bounce: 0.5, grav: 0, float: 0.2, cat: 0, mask: 0 },
  satellite: { density: 0.8, friction: 0.3, bounce: 0.4, grav: 0, float: 1.4, cat: 0, mask: 0 },
  cloud: { density: 0.05, friction: 0, bounce: 0.3, grav: 0, float: 0.1, cat: 0, mask: 0 },
  orb: { density: 0.5, friction: 0.25, bounce: 0.45, grav: 1, float: 0.3, cat: orb, mask: orb | loose },
  chunk: { density: 2, friction: 0.65, bounce: 0.12, grav: 1, float: 1.15, cat: loose, mask: orb | creature | car | building | loose | meteor },
  meteor: { density: 4, friction: 0.5, bounce: 0, grav: 0, float: 3, cat: meteor, mask: creature | car | building | loose },
}

export const GROUND_KINDS: readonly Kind[] = ['alien', 'pet', 'car', 'building', 'plant', 'rock']

/** How many of each kind the world tries to keep alive, for a world of this width. */
export function targets(width: number): Partial<Record<Kind, number>> {
  const k = Math.min(1.35, Math.max(0.42, width / 1400))
  const n = (full: number, min: number) => Math.max(min, Math.round(full * k))
  return {
    alien: n(9, 4),
    pet: n(4, 2),
    car: n(3, 1),
    building: n(6, 2),
    plant: n(12, 5),
    rock: n(5, 2),
    asteroid: n(5, 3),
    saucer: n(3, 2),
    plane: n(3, 1),
    blimp: n(2, 1),
    satellite: n(3, 1),
    cloud: n(4, 2),
    orb: n(56, 26),
  }
}

/** Slider position 0..100 to simulation speed: 0.1x at the left, 1x in the middle, 4x at the right. */
export function speedOf(v: number): number {
  const t = Math.min(100, Math.max(0, v)) / 100
  const s = t <= 0.5 ? 0.1 * 10 ** (2 * t) : 4 ** (2 * t - 1)
  return Math.min(4, Math.max(0.1, s))
}
