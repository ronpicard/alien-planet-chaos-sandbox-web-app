export type Tool = 'bh' | 'sun' | 'bolt' | 'tor' | 'wave' | 'met' | 'ice'
export const TOOLS: readonly Tool[] = ['bh', 'sun', 'bolt', 'tor', 'wave', 'met', 'ice']

export type Kind =
  | 'alien'
  | 'pet'
  | 'car'
  | 'building'
  | 'plant'
  | 'rock'
  | 'asteroid'
  | 'saucer'
  | 'plane'
  | 'blimp'
  | 'satellite'
  | 'cloud'
  | 'orb'
  | 'chunk'
  | 'meteor'

/** World rectangle that solid things live in, in world units. */
export type Bounds = { l: number; t: number; r: number; b: number }

export type Edge = 0 | 1 | 2 | 3
export const DOWN = 0
export const UP = 1
export const LEFT = 2
export const RIGHT = 3

export interface Body {
  id: number
  kind: Kind
  alive: boolean
  x: number
  y: number
  px: number
  py: number
  ang: number
  pang: number
  vx: number
  vy: number
  av: number
  hw: number
  hh: number
  /** Bounding radius; also the collider radius when `round`. */
  r: number
  round: boolean
  mass: number
  invM: number
  invI: number
  /** Rooted plants and standing buildings do not move until something tears them loose. */
  anchored: boolean
  asleep: boolean
  still: number
  /** Seconds since the body last touched something below it. */
  air: number
  /** Largest contact speed change this step. */
  hit: number
  age: number
  /** Seconds left before a temporary body fades away; Infinity for residents. */
  life: number
  /** 0..1 spawn animation. */
  grow: number
  variant: number
  hue: number
  seed: number
  dir: number
  gait: number
  squash: number
  squashV: number
  panic: number
  dizzy: number
  burn: number
  heat: number
  soot: number
  frozen: number
  zap: number
  stall: number
  wet: number
  hp: number
  /** Capture by a black hole: 0 free, rising to 1 as it is swallowed. */
  sink: number
  captor: number
  /** Tidal stretch amount and the direction it pulls in. */
  stretch: number
  sang: number
  /** Accumulated outside force this step, used to tear anchored things loose. */
  pull: number
  sway: number
  swayV: number
  timer: number
  /** Creatures only: standing still for a moment. */
  rest: boolean
  say: string
  sayT: number
  sayP: number
  /** Texture window for building pieces, in fractions of the building's art. */
  u0: number
  v0: number
  u1: number
  v1: number
}

export interface Hole {
  id: number
  x: number
  y: number
  px: number
  py: number
  tx: number
  ty: number
  r: number
  size: number
  age: number
  life: number
  held: boolean
  /** Negative while a black hole; 0..1 through the white-hole burst at the end. */
  white: number
  stored: Kind[]
  eaten: number
  spin: number
}

export interface Sun {
  id: number
  x: number
  y: number
  px: number
  py: number
  tx: number
  ty: number
  r: number
  size: number
  age: number
  life: number
  held: boolean
}

export interface Tornado {
  id: number
  x: number
  y: number
  tx: number
  ty: number
  /** Unit vector from the base to the top. */
  ux: number
  uy: number
  len: number
  width: number
  size: number
  age: number
  life: number
  held: boolean
  phase: number
  strength: number
  wander: number
}

export interface Bolt {
  pts: Float32Array
  n: number
  branches: { pts: Float32Array; n: number; w: number }[]
  age: number
  life: number
  /** Arcs between victims are thinner than the strike from the sky. */
  arc: boolean
  gain: number
  x: number
  y: number
}

export interface Ripple {
  x: number
  y: number
  r: number
  speed: number
  age: number
  life: number
  amp: number
}

export interface Light {
  x: number
  y: number
  r: number
  cr: number
  cg: number
  cb: number
}

export type Pointer = {
  down: boolean
  x: number
  y: number
  px: number
  py: number
  held: number
  /** Set while the pointer hovers, so creatures can look at it. */
  over: boolean
}
