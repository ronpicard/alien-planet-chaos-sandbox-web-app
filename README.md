# Alien Planet Chaos Sandbox

A physics toy in the browser. A small alien city goes about its day until you drop a black hole, a tornado or a tidal wave on it.

Live site: https://ronpicard.github.io/alien-planet-chaos-sandbox-web-app/

## Features

- Seven tools: black hole, sun, lightning, tornado, tidal wave, meteor and freeze ray. Hold to charge, drag to move.
- Rigid-body physics with stacking, breakable buildings, fire, ice and shallow water that flows and freezes.
- Black holes bend the picture behind them using light paths traced around a non-spinning black hole.
- Gravity can point at any edge or rotate freely.
- A chaos meter and a score multiplier that rewards mixing disasters. The best score is saved in the browser.
- Lost creatures and buildings come back by themselves.
- WebGL2 rendering that lowers its own quality on slow devices, with a simpler Canvas 2D fallback.
- Reduced motion is respected, bright flashes are rate limited, and the simulation pauses in a hidden tab.

## Controls

| Input | Action |
| --- | --- |
| Press, hold, drag | Use the selected tool |
| `1` to `7` | Pick a tool |
| Arrow keys | Point gravity at an edge |
| Hold `T` or `R` | Rotate gravity |
| `A` | Auto chaos on or off |
| `Space` or `P` | Pause and resume |
| `Enter` | Use the tool while the planet is focused |
| `?` | Help |

Speed, reset and all of the above are also in the dock at the bottom of the screen.

## Run

```bash
npm install
npm run dev
```

## Test

```bash
npm test
npm run lint
npm run build
```

The tests cover the simulation (`src/game/sim`) and the black hole lens table (`src/game/render`).

## Deploy

`npm run deploy` builds with the GitHub Pages base path and publishes `dist/` to the `gh-pages` branch.
