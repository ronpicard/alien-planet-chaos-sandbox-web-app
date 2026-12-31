import { SPEC } from './config'
import type { Rng } from './rng'
import type { Body, Kind } from './types'

let nextId = 1

export const BUILDING_STYLES = 8
export const PLANT_STYLES = 5
export const ALIEN_STYLES = 4

/** Height of one storey of building art, used when peeling floors off. */
export const FLOOR = 24

export function makeBody(kind: Kind, x: number, y: number, rng: Rng, maxH = 900): Body {
  let hw = 10
  let hh = 10
  let round = false
  let variant = 0
  let hue = rng.next()
  let hp = 100
  switch (kind) {
    case 'alien':
      variant = rng.int(ALIEN_STYLES)
      hw = 15
      hh = [28, 24, 22, 32][variant]
      break
    case 'pet':
      variant = rng.int(2)
      hw = 20
      hh = 13
      break
    case 'car':
      variant = rng.int(2)
      hw = 43
      hh = 15
      hp = 60
      break
    case 'building': {
      variant = rng.int(BUILDING_STYLES)
      hw = rng.range(33, 48)
      const floors = Math.max(4, Math.min(10, Math.round(rng.range(5, 10.4))))
      hh = Math.min((floors * FLOOR) / 2, maxH * 0.17)
      break
    }
    case 'plant':
      variant = rng.int(PLANT_STYLES)
      hw = 8
      hh = rng.range(24, 54)
      break
    case 'rock':
      variant = rng.int(3)
      hw = rng.range(15, 27)
      hh = hw * rng.range(0.6, 0.8)
      break
    case 'asteroid':
      variant = rng.int(3)
      hw = hh = rng.range(12, 27)
      round = true
      break
    case 'saucer':
      hw = rng.range(33, 43)
      hh = 13
      hp = 80
      break
    case 'plane':
      hw = 40
      hh = 12
      hp = 40
      break
    case 'blimp':
      hw = rng.range(48, 62)
      hh = hw * 0.46
      hp = 30
      break
    case 'satellite':
      hw = 44
      hh = 13
      hp = 40
      break
    case 'cloud':
      hw = hh = rng.range(46, 78)
      round = true
      break
    case 'orb':
      hw = hh = rng.range(3.6, 5.6)
      round = true
      break
    case 'chunk':
      break
    case 'meteor':
      hw = hh = 20
      round = true
      break
  }
  const b: Body = {
    id: nextId++,
    kind,
    alive: true,
    x,
    y,
    px: x,
    py: y,
    ang: 0,
    pang: 0,
    vx: 0,
    vy: 0,
    av: 0,
    hw,
    hh,
    r: 1,
    round,
    mass: 1,
    invM: 0,
    invI: 0,
    anchored: false,
    asleep: false,
    still: 0,
    air: 1,
    hit: 0,
    age: 0,
    life: Infinity,
    grow: 1,
    variant,
    hue,
    seed: rng.next(),
    dir: rng.chance(0.5) ? 1 : -1,
    gait: rng.range(0, 6),
    squash: 0,
    squashV: 0,
    panic: 0,
    dizzy: 0,
    burn: 0,
    heat: 0,
    soot: 0,
    frozen: 0,
    zap: 0,
    stall: 0,
    wet: 0,
    hp,
    sink: 0,
    captor: 0,
    stretch: 0,
    sang: 0,
    pull: 0,
    sway: 0,
    swayV: 0,
    timer: rng.range(0, 3),
    rest: false,
    say: '',
    sayT: 0,
    sayP: 0,
    u0: 0,
    v0: 0,
    u1: 1,
    v1: 1,
  }
  // Facade art is 96 by 240: shorter buildings show only its upper storeys.
  if (kind === 'building') b.v1 = Math.min(1, ((hh / hw) * 96) / 240)
  refit(b)
  return b
}

/** Recompute mass and radius after a size change. */
export function refit(b: Body): void {
  b.r = b.round ? b.hw : Math.hypot(b.hw, b.hh)
  b.mass = Math.max(4, SPEC[b.kind].density * (b.round ? Math.PI * b.hw * b.hw : 4 * b.hw * b.hh) * 0.01)
}
