import type { ReactNode } from 'react'

const PATHS = {
  bh: <><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" /><path d="M2.5 14.6C5 18 18.500 15.500 21.500 9.400M21.500 9.400C19 6 5.500 8.500 2.500 14.600" /></>,
  sun: <><circle cx="12" cy="12" r="4.2" /><path d="M12 2.500v2.600M12 18.900v2.600M2.500 12h2.600M18.900 12h2.600M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M5.300 18.700l1.800-1.800M16.900 7.100l1.800-1.800" /></>,
  bolt: <path d="M13.500 2.500 5.500 13.500h5.500l-1.500 8 9-11.500h-6z" />,
  tor: <path d="M4 4.500h16M6 8.500h13M8.500 12.500h9M9.500 16.500h5.500M11.500 20.500h2" />,
  wave: <><path d="M2.500 17c3-9.500 8.500-12.500 13-11.500 3.500.8 4.500 4 2.500 5.500-1.700 1.300-4 .3-3.700-1.500" /><path d="M8.500 17c.3-2.600 1.500-4.600 3-5.500M2.500 20.500c2.300 0 2.300-1.500 4.700-1.500s2.400 1.500 4.800 1.500 2.400-1.500 4.800-1.500 2.400 1.500 4.700 1.500" /></>,
  met: <><circle cx="8.500" cy="15.500" r="5" /><path d="M12.500 10.500 20 3M14.500 13.500 21 8M10 8.500 14.500 3.500" /></>,
  ice: <path d="M12 2.500v19M3.800 7.200l16.400 9.600M20.200 7.200 3.800 16.800M9.500 4 12 6.400 14.500 4M9.500 20l2.500-2.400 2.500 2.400M4 10.500l3.300-.9L6.500 6M20 13.500l-3.300.9.800 3.600M20 10.500l-3.300-.9.800-3.600M4 13.500l3.300.9-.8 3.600" />,
  auto: <><path d="M12 3.500 14 10l6.500 2-6.500 2-2 6.500L10 14l-6.500-2L10 10z" /><path d="M19 3.500v4M17 5.500h4" /></>,
  gravity: <><circle cx="12" cy="12" r="9" /><path d="M12 7v9.500M8.500 13l3.500 3.500 3.500-3.500" /></>,
  speed: <><path d="M4.200 18a9.500 9.500 0 1 1 15.600 0" /><path d="m12 13.500 4-5" /><circle cx="12" cy="13.500" r="1.300" /></>,
  pause: <path d="M8.500 5v14M15.500 5v14" />,
  play: <path d="M7.500 4.500v15l12-7.500z" />,
  reset: <><path d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500" /><path d="M4 3.500v4.300h4.300" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.500 9.500a2.600 2.600 0 1 1 3.700 2.400c-.8.400-1.200.900-1.200 1.900M12 17v.1" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  arrow: <path d="M12 5v14M6.500 13.500 12 19l5.500-5.500" />,
  ccw: <><path d="M5.500 9a7.500 7.500 0 1 1-1 3.500" /><path d="M5 4v5h5" /></>,
  cw: <><path d="M18.500 9a7.500 7.500 0 1 0 1 3.500" /><path d="M19 4v5h-5" /></>,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 22, turn = 0 }: { name: IconName; size?: number; turn?: number }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" style={turn ? { transform: `rotate(${turn}deg)` } : undefined}
    >
      {PATHS[name]}
    </svg>
  )
}
