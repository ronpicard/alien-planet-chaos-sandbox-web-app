import type { Tool } from '../game/sim/types'

export type ToolInfo = { id: Tool; name: string; short: string; hint: string; fact: string }

export const TOOL_INFO: readonly ToolInfo[] = [
  {
    id: 'bh', name: 'Black hole', short: 'Hole', hint: 'Hold to grow it, drag to move it. It bursts back out as a white hole.',
    fact: 'The dark disc is about 2.6 times wider than the event horizon, because light aimed closer than that is captured. The bending and the double image of the glowing disc come from light paths traced around a non-spinning black hole. The side of the disc turning towards you looks brighter.',
  },
  {
    id: 'sun', name: 'Sun', short: 'Sun', hint: 'Hold to grow it, drag to move it. It melts, ignites and boils water.',
    fact: 'Our Sun fuses about 600 million tonnes of hydrogen every second. Its visible surface is about 5,500 °C.',
  },
  {
    id: 'bolt', name: 'Lightning', short: 'Bolt', hint: 'Tap to strike. Hold for more. Bolts jump between neighbours.',
    fact: 'A lightning channel reaches about 30,000 °C, around five times hotter than the surface of the Sun. The air expands so fast that we hear it as thunder.',
  },
  {
    id: 'tor', name: 'Tornado', short: 'Twister', hint: 'Hold to strengthen it, drag to steer it. It picks up fire and debris.',
    fact: 'The fastest tornado winds measured were roughly 480 km/h, near Bridge Creek, Oklahoma, in 1999.',
  },
  {
    id: 'wave', name: 'Tidal wave', short: 'Wave', hint: 'Tap the left or right half to choose the side. Hold for a taller wave.',
    fact: 'The water here follows the shallow-water equations, the same family used to model tsunamis. Speed grows with depth, so real tsunamis cross deep ocean at 700 km/h or more and slow down near the shore.',
  },
  {
    id: 'met', name: 'Meteor', short: 'Meteor', hint: 'Hold to aim and charge, then let go.',
    fact: 'Meteoroids hit Earth’s atmosphere at 11 to 72 km/s. Most burn up long before they reach the ground.',
  },
  {
    id: 'ice', name: 'Freeze ray', short: 'Freeze', hint: 'Hold and sweep. It freezes creatures and water, and puts out fires.',
    fact: 'Nothing can be colder than −273.15 °C, where atoms have the least motion that nature allows.',
  },
]
