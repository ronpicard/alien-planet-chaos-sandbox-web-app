import type { Kind } from './types'

export type Mood =
  | 'idle'
  | 'tilt'
  | 'suck'
  | 'burn'
  | 'panic'
  | 'zap'
  | 'wind'
  | 'wave'
  | 'cold'
  | 'gravity'
  | 'thaw'

type Lines = Partial<Record<Mood, readonly string[]>>

const CAT: Lines = {
  idle: ['Purrrr', '*licks paw*', 'Meow!', '*naps*', '*judges you*'],
  tilt: ['Mrow?!', '*spins*', 'Land on feet!', 'Dizzy cat!'],
  suck: ['HISS!', 'Mrow!', '*clings*'],
  burn: ['Hot paws!', 'Meow!!'],
  zap: ['Static fur!', 'MROW!'],
  wave: ['BATH?! NO!', '*splash*'],
  wind: ['*spins*', 'Mrooow!'],
  cold: ['Brrr-meow'],
}
const DOG: Lines = {
  idle: ['Woof!', '*pants*', 'Bork!', '*wags tail*', 'Good boy!'],
  tilt: ['Bark bark!', '*spins*', 'Dizzy boy!', 'Where floor?!'],
  suck: ['BARK!', 'Yelp!', 'Ruff!'],
  burn: ['Hot dog!', 'Yipe!'],
  zap: ['Yip!', 'ZAP bork!'],
  wave: ['Doggy paddle!', '*splash*'],
  wind: ['Flying boy!', 'Ears! Ears!'],
  cold: ['Pupsicle!'],
}

const LINES: Partial<Record<Kind, Lines>> = {
  alien: {
    idle: ['Nice day!', 'La la la', 'Bloop!', 'Zorp!', 'Hi there!', 'Snack time?', '*dances*', 'Look! Stars!'],
    tilt: [
      'Dizzy!', 'Wheee!', 'My legs!', 'Up is down!', 'Barf!', 'Not again!', 'Ceiling time!', 'Make it stop!',
      '*screams*', 'The floor is gone!', 'Gravity why', 'So confused!', 'Hold me!',
    ],
    suck: ['Whoa!', 'Help!', 'Whee!', 'Nooo!', 'Aaah!', 'I feel loooong!'],
    burn: ['Ouch!', 'Hot!', 'Yow!', 'Burns!'],
    panic: ['Eek!', 'Run!', 'Oh no!', 'Yikes!'],
    zap: ['ZAP!', 'Yikes!', 'Crispy!', 'Shocking!', 'My hair!'],
    wind: ['TORNADO!', '*spins*', 'Aaaaah!', 'Hold on!', 'Flying!', 'Weeeeee!'],
    wave: ['WAVE!', '*splash*', 'So wet!', 'Help!', 'Swept away!', 'Gurgle!', 'Not again!', 'My house!', 'TSUNAMI!'],
    cold: ['B-b-brrr!', 'Chilly!', 'Ice to meet you'],
    thaw: ['Phew, warm!', 'What year is it?'],
    gravity: ['Whoop!', 'Gravity shift!', 'Waaah!', 'My tummy!', 'Ooof!'],
  },
  car: {
    idle: ['Vroom!', '*hovers*', 'Smooth ride', 'Zooooom!'],
    tilt: ['Whoa!', 'Hovering!', 'Hold on!'],
    suck: ['Beep!', 'HONK!', 'My hover!'],
    burn: ['Too hot!', 'Melting!', 'Thrusters!'],
    zap: ['Jump start!', 'HONK!'],
    wave: ['Boat mode!', 'My seats!'],
    wind: ['Not my lane!', 'HONK!'],
    cold: ['Black ice!'],
  },
  saucer: {
    idle: ['Scanning...', 'Bzzzt!', '*probes*', 'Earthlings!'],
    tilt: ['Gravity?!', 'Recalibrate!', 'Wobbly!'],
    suck: ['Abducted!', 'Zorp!', 'Ayy!'],
    burn: ['Shields!', 'Meltdown!', 'Abort!'],
    zap: ['Shields down!', 'Bzzzzt!!'],
    wind: ['Wobbly!', 'Abort!'],
    cold: ['Systems frosty'],
  },
  plane: {
    idle: ['Roger that', 'Clear skies', '*whoosh*'],
    tilt: ['Turbulence!', 'Whoa!', 'Hold on!'],
    suck: ['Mayday!', 'Eject!', 'Pull up!'],
    burn: ['Engine fire!', 'Bail out!'],
    zap: ['Mayday!', 'Flying blind!'],
    wind: ['Turbulence!', 'Pull up!'],
    cold: ['Wings icing!'],
  },
  blimp: {
    idle: ['Nice view!', 'Floating...', 'Ad space for rent', '*drifts*'],
    tilt: ['Drifting!', 'Wrong way!', 'Helium help!'],
    suck: ['Oh the humanity!', 'Deflating!', 'Nooo!'],
    burn: ['*pops*', 'On fire!'],
    zap: ['Deflating!', '*pops*'],
    wind: ['Wrong way!', 'Drifting!'],
    cold: ['Cold air sinks!'],
  },
  satellite: {
    idle: ['Beep boop', 'Transmitting...', '*orbiting*', 'Data sent!'],
    tilt: ['Orbit decay!', 'Recalculating!', 'Houston?!'],
    suck: ['Signal lost!', 'Deorbiting!', '*static*'],
    burn: ['Overheating!', 'Solar flare!', '*melting*'],
    zap: ['*static*', 'Signal lost!'],
    wind: ['Orbit decay!'],
    cold: ['Cooling: optimal'],
  },
}

export function linesFor(kind: Kind, variant: number, mood: Mood): readonly string[] | undefined {
  const l = kind === 'pet' ? (variant % 2 === 0 ? CAT : DOG) : LINES[kind]
  return l?.[mood]
}

export type BubbleBox = { id: number; ax: number; ay: number; w: number; h: number; lift: number; prio: number; slot: number }
export type Placed = { id: number; x: number; y: number; tail: number; slot: number }

const GAP = 4
// Offsets tried in order, as fractions of width and rows of height.
const TRY: readonly (readonly [number, number])[] = [
  [0, 0], [0.42, 0], [-0.42, 0], [0, 1], [0.42, 1], [-0.42, 1], [0, 2], [0.42, 2], [-0.42, 2],
]

/**
 * Places bubbles so that none overlap and none leave the area. Higher priority first;
 * anything that cannot be placed cleanly is left out rather than drawn on top of another.
 */
export function layoutBubbles(items: BubbleBox[], W: number, top: number, bottom: number, max: number): Placed[] {
  const sorted = items.slice().sort((a, b) => b.prio - a.prio || a.id - b.id)
  const out: Placed[] = []
  const boxes: { x: number; y: number; w: number; h: number }[] = []
  const pad = 6
  for (const it of sorted) {
    if (out.length >= max) break
    if (it.w > W - pad * 2 || it.h > bottom - top) continue
    if (it.ax < -20 || it.ax > W + 20) continue
    for (let k = -1; k < TRY.length; k++) {
      // Try the slot used last time first, so a bubble does not hop about.
      const slot = k < 0 ? it.slot : k
      if (slot < 0 || slot >= TRY.length) continue
      const [fx, fy] = TRY[slot]
      const x = Math.max(pad, Math.min(W - pad - it.w, it.ax - it.w / 2 + fx * it.w))
      const y = Math.max(top, Math.min(bottom - it.h, it.ay - it.lift - it.h - fy * (it.h + GAP)))
      let clear = true
      for (const b of boxes) {
        if (x < b.x + b.w + GAP && x + it.w + GAP > b.x && y < b.y + b.h + GAP && y + it.h + GAP > b.y) {
          clear = false
          break
        }
      }
      if (!clear) continue
      boxes.push({ x, y, w: it.w, h: it.h })
      out.push({ id: it.id, x, y, tail: Math.max(10, Math.min(it.w - 10, it.ax - x)), slot })
      break
    }
  }
  return out
}
