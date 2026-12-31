import { Rng } from '../sim/rng'

/**
 * Every sprite is painted once with Canvas 2D into one texture.
 * Greys are meant to be tinted when drawn; coloured art is drawn with a white tint.
 */
export const ATLAS = 2048

export type Sprite = { u0: number; v0: number; u1: number; v1: number; /** half size in world units */ hw: number; hh: number }
type C2 = CanvasRenderingContext2D
type Paint = (c: C2, w: number, h: number) => void

export type Atlas = { canvas: HTMLCanvasElement; get: Record<string, Sprite> }

const TAU = Math.PI * 2

function lg(c: C2, x0: number, y0: number, x1: number, y1: number, ...stops: [number, string][]): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1)
  for (const [p, s] of stops) g.addColorStop(p, s)
  return g
}
function rg(c: C2, x: number, y: number, r: number, ...stops: [number, string][]): CanvasGradient {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  for (const [p, s] of stops) g.addColorStop(p, s)
  return g
}
function ell(c: C2, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, rot = 0): void {
  c.beginPath()
  c.ellipse(x, y, rx, ry, rot, 0, TAU)
  c.fillStyle = fill
  c.fill()
}
function rr(c: C2, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient): void {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fillStyle = fill
  c.fill()
}

export function buildAtlas(): Atlas {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = ATLAS
  const c = canvas.getContext('2d', { willReadFrequently: false })!
  const get: Record<string, Sprite> = {}
  let x = 0
  let y = 0
  let row = 0
  const PAD = 4
  /** `w` and `h` are world units; `s` is pixels per unit. */
  const add = (name: string, w: number, h: number, s: number, paint: Paint) => {
    const pw = Math.ceil(w * s)
    const ph = Math.ceil(h * s)
    if (x + pw + PAD * 2 > ATLAS) {
      x = 0
      y += row
      row = 0
    }
    if (y + ph + PAD * 2 > ATLAS) throw new Error('Sprite atlas is full')
    c.save()
    c.beginPath()
    c.rect(x + PAD, y + PAD, pw, ph)
    c.clip()
    c.translate(x + PAD + pw / 2, y + PAD + ph / 2)
    c.scale(s, s)
    c.lineCap = c.lineJoin = 'round'
    paint(c, w, h)
    c.restore()
    get[name] = {
      u0: (x + PAD) / ATLAS,
      v0: (y + PAD) / ATLAS,
      u1: (x + PAD + pw) / ATLAS,
      v1: (y + PAD + ph) / ATLAS,
      hw: w / 2,
      hh: h / 2,
    }
    x += pw + PAD * 2
    row = Math.max(row, ph + PAD * 2)
  }

  buildings(add)

  // ---------------------------------------------------------------- basics
  add('glow', 64, 64, 2, (g) => {
    g.fillStyle = rg(g, 0, 0, 32, [0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,255,.55)'], [0.45, 'rgba(255,255,255,.17)'], [0.75, 'rgba(255,255,255,.04)'], [1, 'rgba(255,255,255,0)'])
    g.fillRect(-32, -32, 64, 64)
  })
  add('dot', 16, 16, 3, (g) => ell(g, 0, 0, 7.4, 7.4, '#fff'))
  add('orb', 16, 16, 4, (g) => {
    ell(g, 0, 0, 7.5, 7.5, rg(g, -2, -2.5, 11, [0, '#fff'], [0.35, '#d5d5d5'], [0.8, '#6e6e6e'], [1, '#4a4a4a']))
    ell(g, -2.6, -3, 1.9, 1.3, 'rgba(255,255,255,.95)', -0.6)
  })
  // A bar for limbs and beams: solid along the middle, soft at the edge.
  add('bar', 32, 16, 3, (g) => {
    g.fillStyle = lg(g, 0, -8, 0, 8, [0, 'rgba(255,255,255,0)'], [0.14, '#fff'], [0.45, '#e9e9e9'], [0.86, '#8f8f8f'], [1, 'rgba(120,120,120,0)'])
    g.fillRect(-16, -8, 32, 16)
  })
  add('pane', 12, 12, 3, (g) => rr(g, -5, -5, 10, 10, 1.8, '#fff'))
  add('limb', 32, 12, 4, (g) => {
    rr(g, -15, -5, 30, 10, 5, lg(g, 0, -5, 0, 5, [0, '#fff'], [0.5, '#dcdcdc'], [1, '#808080']))
  })
  add('streak', 64, 12, 2, (g) => {
    g.save()
    g.scale(1, 0.18)
    g.fillStyle = rg(g, 0, 0, 32, [0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)'])
    g.fillRect(-32, -32, 64, 64)
    g.restore()
  })
  add('ring', 64, 64, 2, (g) => {
    g.lineWidth = 3
    g.strokeStyle = 'rgba(255,255,255,.9)'
    g.beginPath()
    g.arc(0, 0, 28, 0, TAU)
    g.stroke()
  })
  const puff = (seed: number): Paint => (g) => {
    const r = new Rng(seed)
    for (let i = 0; i < 26; i++) {
      const a = r.range(0, TAU)
      const d = r.range(0, 17)
      const s = r.range(6, 14)
      const px = Math.cos(a) * d
      const py = Math.sin(a) * d
      const v = Math.round(200 - (py + 17) * 2.4 + r.spread(18))
      g.fillStyle = rg(g, 0, 0, 1, [0, `rgba(${v},${v},${v},.34)`], [0.6, `rgba(${v},${v},${v},.16)`], [1, `rgba(${v},${v},${v},0)`])
      g.save()
      g.translate(px, py)
      g.scale(s, s)
      g.fillRect(-1, -1, 2, 2)
      g.restore()
    }
  }
  add('puff0', 64, 64, 2, puff(3))
  add('puff1', 64, 64, 2, puff(8))
  add('puff2', 64, 64, 2, puff(21))
  add('flame', 32, 40, 3, (g) => {
    for (const [k, col] of [[1, 'rgba(255,255,255,.30)'], [0.74, 'rgba(255,255,255,.42)'], [0.46, 'rgba(255,255,255,.85)']] as const) {
      g.save()
      g.translate(0, 13 * (1 - k))
      g.scale(k, k)
      g.shadowBlur = 7
      g.shadowColor = '#fff'
      g.beginPath()
      g.moveTo(0, -17)
      g.bezierCurveTo(4, -8, 11, -2, 9, 7)
      g.bezierCurveTo(8, 15, -8, 15, -9, 7)
      g.bezierCurveTo(-10, 0, -3, -4, 0, -17)
      g.fillStyle = col
      g.fill()
      g.restore()
    }
  })
  add('leaf', 16, 10, 4, (g) => {
    g.beginPath()
    g.moveTo(-7, 0)
    g.quadraticCurveTo(0, -6, 7, 0)
    g.quadraticCurveTo(0, 5, -7, 0)
    g.fillStyle = lg(g, 0, -4, 0, 4, [0, '#fff'], [1, '#777'])
    g.fill()
  })
  add('shard', 14, 16, 4, (g) => {
    g.beginPath()
    g.moveTo(-1, -7)
    g.lineTo(5, 2)
    g.lineTo(0, 7)
    g.lineTo(-5, 1)
    g.closePath()
    g.fillStyle = lg(g, -5, -6, 5, 6, [0, '#fff'], [0.5, '#bbb'], [0.51, '#8a8a8a'], [1, '#6a6a6a'])
    g.fill()
  })
  add('flake', 16, 16, 4, (g) => {
    g.strokeStyle = '#fff'
    g.lineWidth = 1.1
    for (let i = 0; i < 6; i++) {
      g.rotate(TAU / 6)
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(0, -6.5)
      g.moveTo(-2, -5)
      g.lineTo(0, -3.4)
      g.lineTo(2, -5)
      g.stroke()
    }
  })
  add('star', 16, 16, 4, (g) => {
    g.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 2.7 : 6.6
      const a = (i / 10) * TAU - Math.PI / 2
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    g.closePath()
    g.fillStyle = '#fff'
    g.fill()
  })

  // ---------------------------------------------------------------- aliens
  const skin = (g: C2, r: number, cx = -5, cy = -8) =>
    rg(g, cx, cy, r, [0, '#ffffff'], [0.3, '#e6e6e6'], [0.7, '#a2a2a2'], [1, '#5f5f5f'])
  const spots = (g: C2, pts: [number, number, number][]) => {
    for (const [px, py, r] of pts) ell(g, px, py, r, r * 0.8, 'rgba(60,60,60,.22)')
  }
  // 0: tall teardrop
  add('al0', 44, 60, 3, (g) => {
    g.beginPath()
    g.moveTo(0, -28)
    g.bezierCurveTo(20, -28, 21, -8, 13, 3)
    g.bezierCurveTo(9, 9, 12, 18, 11, 23)
    g.bezierCurveTo(9, 29, -9, 29, -11, 23)
    g.bezierCurveTo(-12, 18, -9, 9, -13, 3)
    g.bezierCurveTo(-21, -8, -20, -28, 0, -28)
    g.fillStyle = skin(g, 44, -6, -16)
    g.fill()
    ell(g, 0, 16, 6.5, 9, 'rgba(255,255,255,.35)')
    ell(g, -8, -21, 5, 2.6, 'rgba(255,255,255,.7)', -0.6)
    spots(g, [[10, -20, 2], [13, -14, 1.4], [7, -24, 1.3]])
  })
  // 1: round fuzzy one-eye
  add('al1', 56, 54, 3, (g) => {
    const r = new Rng(5)
    g.strokeStyle = '#8c8c8c'
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * TAU
      const l = r.range(22, 25.6)
      g.lineWidth = 2
      g.strokeStyle = i % 2 ? '#c9c9c9' : '#8a8a8a'
      g.beginPath()
      g.moveTo(Math.cos(a) * 18, Math.sin(a) * 18)
      g.lineTo(Math.cos(a + r.spread(0.08)) * l, Math.sin(a + r.spread(0.08)) * l)
      g.stroke()
    }
    ell(g, 0, 0, 22, 21.5, skin(g, 36, -6, -9))
    g.strokeStyle = 'rgba(80,80,80,.25)'
    g.lineWidth = 1.2
    for (let i = 0; i < 24; i++) {
      const a = r.range(0.2, 2.9)
      const d = r.range(12, 19)
      g.beginPath()
      g.moveTo(Math.cos(a) * d, Math.sin(a) * d)
      g.lineTo(Math.cos(a) * (d + 3), Math.sin(a) * (d + 3))
      g.stroke()
    }
  })
  // 2: squat mushroom cap
  add('al2', 60, 50, 3, (g) => {
    g.beginPath()
    g.moveTo(-12, 0)
    g.bezierCurveTo(-14, 14, -15, 22, -8, 23)
    g.lineTo(8, 23)
    g.bezierCurveTo(15, 22, 14, 14, 12, 0)
    g.closePath()
    g.fillStyle = lg(g, -14, 0, 14, 0, [0, '#cfcfcf'], [0.35, '#fff'], [1, '#8c8c8c'])
    g.fill()
    g.beginPath()
    g.moveTo(-28, 1)
    g.bezierCurveTo(-28, -14, -14, -24, 0, -24)
    g.bezierCurveTo(14, -24, 28, -14, 28, 1)
    g.bezierCurveTo(20, 6, -20, 6, -28, 1)
    g.fillStyle = skin(g, 46, -9, -16)
    g.fill()
    for (const [px, py, r] of [[-15, -8, 4.4], [0, -15, 5], [15, -8, 4], [-5, -4, 2.6], [8, -5, 2.4]]) ell(g, px, py, r, r * 0.8, 'rgba(255,255,255,.62)')
  })
  // 3: noodle
  add('al3', 34, 70, 3, (g) => {
    g.beginPath()
    g.moveTo(0, -33)
    g.bezierCurveTo(13, -33, 13, -20, 11, -10)
    g.bezierCurveTo(9, 6, 12, 20, 12, 27)
    g.bezierCurveTo(11, 34, -11, 34, -12, 27)
    g.bezierCurveTo(-12, 20, -9, 6, -11, -10)
    g.bezierCurveTo(-13, -20, -13, -33, 0, -33)
    g.fillStyle = skin(g, 60, -5, -22)
    g.fill()
    g.lineWidth = 3
    g.strokeStyle = 'rgba(70,70,70,.2)'
    for (let i = 0; i < 5; i++) {
      g.beginPath()
      g.moveTo(-10, 2 + i * 6)
      g.quadraticCurveTo(0, 6 + i * 6, 10, 2 + i * 6)
      g.stroke()
    }
  })
  add('eye', 20, 20, 4, (g) => {
    ell(g, 0, 0, 9, 9, rg(g, -1, -2, 11, [0, '#ffffff'], [0.7, '#f1eefa'], [1, '#a99fc4']))
    g.lineWidth = 0.8
    g.strokeStyle = 'rgba(20,10,40,.45)'
    g.beginPath()
    g.arc(0, 0, 8.9, 0, TAU)
    g.stroke()
  })
  add('pupil', 12, 12, 4, (g) => {
    ell(g, 0, 0, 5.4, 5.4, '#0b0614')
    ell(g, -1.6, -1.9, 1.7, 1.7, '#fff')
    ell(g, 1.7, 1.6, 0.8, 0.8, 'rgba(255,255,255,.7)')
  })
  add('almond', 20, 22, 4, (g) => {
    ell(g, 0, 0, 6.6, 9.8, rg(g, -1, 4, 13, [0, '#3a2466'], [0.6, '#140a28'], [1, '#07030f']), 0.32)
    ell(g, -1.4, -4.4, 2.1, 2.8, 'rgba(255,255,255,.95)', 0.3)
    ell(g, 1.8, 4.4, 1.1, 1.5, 'rgba(255,255,255,.45)', 0.3)
  })
  add('lid', 20, 11, 4, (g) => {
    g.beginPath()
    g.arc(0, 4.6, 9.2, Math.PI, 0)
    g.closePath()
    g.fillStyle = '#b9b9b9'
    g.fill()
    g.strokeStyle = 'rgba(0,0,0,.4)'
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(-9, 4.6)
    g.lineTo(9, 4.6)
    g.stroke()
  })
  add('smile', 14, 8, 5, (g) => {
    g.strokeStyle = '#1a0a24'
    g.lineWidth = 1.5
    g.beginPath()
    g.arc(0, -3, 5, 0.35, Math.PI - 0.35)
    g.stroke()
  })
  add('scream', 14, 16, 4, (g) => {
    ell(g, 0, 0, 5.2, 6.8, '#1a0616')
    ell(g, 0, 3.4, 3.4, 2.7, '#ff5c8a')
    rr(g, -3, -6.2, 6, 2, 0.8, '#fff')
  })
  add('grit', 14, 8, 5, (g) => {
    rr(g, -5.6, -2.8, 11.2, 5.6, 2.4, '#1a0616')
    rr(g, -4.6, -1.9, 9.2, 3.8, 1.3, '#fff')
    g.strokeStyle = '#1a0616'
    g.lineWidth = 0.7
    for (const px of [-2.3, 0, 2.3]) {
      g.beginPath()
      g.moveTo(px, -2)
      g.lineTo(px, 2)
      g.stroke()
    }
  })
  add('foot', 16, 10, 4, (g) => {
    ell(g, 1, 0.6, 6.6, 3.7, lg(g, 0, -4, 0, 4, [0, '#fff'], [1, '#777']))
  })
  add('blush', 12, 8, 3, (g) => ell(g, 0, 0, 5, 3, 'rgba(255,90,150,.55)'))

  // ---------------------------------------------------------------- pets
  add('petBody', 46, 28, 3, (g) => {
    g.beginPath()
    g.moveTo(-20, 2)
    g.bezierCurveTo(-21, -10, -8, -12, 2, -11)
    g.bezierCurveTo(16, -11, 21, -6, 20, 3)
    g.bezierCurveTo(20, 11, 10, 11, 0, 11)
    g.bezierCurveTo(-12, 11, -20, 11, -20, 2)
    g.fillStyle = lg(g, 0, -12, 0, 12, [0, '#fff'], [0.45, '#d9d9d9'], [1, '#7a7a7a'])
    g.fill()
    for (let i = 0; i < 4; i++) {
      g.beginPath()
      g.moveTo(-13 + i * 7, -11)
      g.quadraticCurveTo(-10 + i * 7, -3, -13 + i * 7, 2)
      g.lineWidth = 2.6
      g.strokeStyle = 'rgba(70,70,70,.35)'
      g.stroke()
    }
  })
  add('catHead', 30, 30, 4, (g) => {
    for (const s of [-1, 1]) {
      g.beginPath()
      g.moveTo(s * 11, 0)
      g.lineTo(s * 10, -13.5)
      g.lineTo(s * 2, -8)
      g.closePath()
      g.fillStyle = '#c4c4c4'
      g.fill()
      g.beginPath()
      g.moveTo(s * 9, -3)
      g.lineTo(s * 8.8, -10)
      g.lineTo(s * 4.4, -7)
      g.closePath()
      g.fillStyle = 'rgba(255,110,170,.75)'
      g.fill()
    }
    ell(g, 0, 1.4, 12, 10.6, skin(g, 21, -4, -4))
    for (const s of [-1, 1]) {
      ell(g, s * 4.9, 0.6, 3.6, 4, '#eaff8a')
      ell(g, s * 4.7, 0.8, 1.2, 3.4, '#0b0614')
      ell(g, s * 4.1, -0.8, 0.8, 0.9, '#fff')
    }
    ell(g, 0, -5.4, 2, 1.6, '#eaff8a')
    ell(g, 0, -5.4, 0.7, 1.4, '#0b0614')
    ell(g, 0, 5, 1.3, 0.9, '#ff5c9a')
    g.strokeStyle = 'rgba(255,255,255,.7)'
    g.lineWidth = 0.5
    for (const s of [-1, 1]) for (const k of [4.6, 6.4]) {
      g.beginPath()
      g.moveTo(s * 5, k)
      g.lineTo(s * 14, k + (k - 5.6) * 1.5)
      g.stroke()
    }
  })
  add('dogHead', 34, 28, 4, (g) => {
    ell(g, 0, 0, 11.4, 10.6, skin(g, 21, -4, -5))
    ell(g, 7.4, 3.4, 7, 5, lg(g, 0, -2, 0, 9, [0, '#fff'], [1, '#a4a4a4']))
    ell(g, 13, 1.4, 2.4, 1.9, '#140a1c')
    ell(g, 12.4, 0.8, 0.7, 0.5, '#fff')
    ell(g, -7.4, 1, 4, 8.6, '#7e7e7e', 0.35)
    for (const px of [0.4, 6.2]) {
      ell(g, px, -3, 2.7, 3, '#fff')
      ell(g, px + 0.6, -2.7, 1.6, 1.9, '#0b0614')
      ell(g, px + 0.1, -3.4, 0.6, 0.6, '#fff')
    }
    g.beginPath()
    g.moveTo(7, 7)
    g.quadraticCurveTo(9, 13, 11.4, 6.6)
    g.fillStyle = '#ff5c8a'
    g.fill()
  })

  // ---------------------------------------------------------------- vehicles
  add('car', 96, 38, 2.6, (g) => {
    g.beginPath()
    g.moveTo(-44, 3)
    g.bezierCurveTo(-46, -7, -34, -8, -26, -8)
    g.bezierCurveTo(-20, -18, -8, -19, 4, -18)
    g.bezierCurveTo(15, -17, 20, -9, 28, -7)
    g.bezierCurveTo(40, -5, 46, 0, 45, 5)
    g.bezierCurveTo(44, 11, 30, 12, 0, 12)
    g.bezierCurveTo(-34, 12, -43, 11, -44, 3)
    g.fillStyle = lg(g, 0, -18, 0, 12, [0, '#fff'], [0.35, '#e2e2e2'], [0.62, '#8c8c8c'], [1, '#3c3c3c'])
    g.fill()
    g.beginPath()
    g.moveTo(-21, -8)
    g.bezierCurveTo(-16, -15, -8, -16, 2, -15.6)
    g.bezierCurveTo(11, -15, 15, -10, 20, -7)
    g.closePath()
    g.fillStyle = lg(g, 0, -16, 0, -6, [0, '#173048'], [1, '#6fd9ff'])
    g.fill()
    g.beginPath()
    g.moveTo(-6, -15.4)
    g.lineTo(-10, -8)
    g.lineTo(-4, -8)
    g.lineTo(0, -15.6)
    g.closePath()
    g.fillStyle = 'rgba(255,255,255,.4)'
    g.fill()
    g.beginPath()
    g.moveTo(-42, 1)
    g.lineTo(43, 2.6)
    g.lineWidth = 1.4
    g.strokeStyle = 'rgba(255,255,255,.75)'
    g.stroke()
    for (const px of [-26, 25]) {
      ell(g, px, 11, 11, 4.4, '#1b1524')
      ell(g, px, 11, 7, 2.4, '#fff')
    }
    rr(g, 37, -1.6, 7, 3.4, 1.6, '#fffbe0')
    rr(g, -45, -1.6, 5, 4, 1.6, '#ff3355')
  })
  add('van', 96, 44, 2.6, (g) => {
    g.beginPath()
    g.moveTo(-43, 8)
    g.lineTo(-44, -8)
    g.bezierCurveTo(-44, -20, -36, -21, -20, -21)
    g.lineTo(12, -21)
    g.bezierCurveTo(28, -20, 38, -10, 43, 0)
    g.bezierCurveTo(47, 10, 42, 14, 20, 14)
    g.lineTo(-30, 14)
    g.bezierCurveTo(-40, 14, -43, 13, -43, 8)
    g.fillStyle = lg(g, 0, -21, 0, 14, [0, '#fff'], [0.4, '#dedede'], [0.7, '#8a8a8a'], [1, '#3a3a3a'])
    g.fill()
    g.beginPath()
    g.moveTo(12, -17)
    g.bezierCurveTo(24, -16, 32, -9, 36, -2)
    g.lineTo(10, -2)
    g.closePath()
    g.fillStyle = lg(g, 0, -17, 0, -2, [0, '#173048'], [1, '#6fd9ff'])
    g.fill()
    for (const px of [-32, -15]) rr(g, px, -16, 13, 10, 4, lg(g, 0, -16, 0, -5, [0, '#173048'], [1, '#6fd9ff']))
    rr(g, -42, 0, 78, 4, 2, 'rgba(255,255,255,.6)')
    for (const px of [-26, 24]) {
      ell(g, px, 13.6, 11, 4.4, '#1b1524')
      ell(g, px, 13.6, 7, 2.4, '#fff')
    }
    rr(g, 38, 2, 6, 4, 1.8, '#fffbe0')
    rr(g, -45, 0, 4, 5, 1.6, '#ff3355')
  })
  add('saucer', 96, 44, 2.6, (g) => {
    ell(g, 0, 6, 44, 11, lg(g, 0, -5, 0, 17, [0, '#fff'], [0.35, '#cfcfcf'], [0.55, '#6d6d6d'], [1, '#242424']))
    ell(g, 0, 2.6, 40, 7, lg(g, 0, -4, 0, 9, [0, '#f2f2f2'], [1, '#8a8a8a']))
    ell(g, 0, 12.6, 16, 4, '#15101e')
    ell(g, 0, 13, 10, 2.2, '#fff')
    g.beginPath()
    g.moveTo(-20, 1)
    g.bezierCurveTo(-20, -22, 20, -22, 20, 1)
    g.bezierCurveTo(12, 5, -12, 5, -20, 1)
    g.fillStyle = lg(g, 0, -18, 0, 4, [0, 'rgba(190,240,255,.55)'], [1, 'rgba(80,150,200,.30)'])
    g.fill()
    g.lineWidth = 1
    g.strokeStyle = 'rgba(230,250,255,.7)'
    g.stroke()
    ell(g, -8, -9, 6, 3, 'rgba(255,255,255,.6)', -0.6)
  })
  add('plane', 104, 48, 2.6, (g) => {
    g.beginPath()
    g.moveTo(-30, -3)
    g.lineTo(-44, -20)
    g.lineTo(-34, -20)
    g.lineTo(-14, -5)
    g.closePath()
    g.fillStyle = '#9a9a9a'
    g.fill()
    g.beginPath()
    g.moveTo(-46, 0)
    g.bezierCurveTo(-30, -9, 0, -10, 18, -8)
    g.bezierCurveTo(36, -6, 46, 0, 50, 3)
    g.bezierCurveTo(40, 8, 10, 9, -16, 8)
    g.bezierCurveTo(-36, 7, -44, 4, -46, 0)
    g.fillStyle = lg(g, 0, -10, 0, 9, [0, '#fff'], [0.45, '#d5d5d5'], [1, '#5e5e5e'])
    g.fill()
    g.beginPath()
    g.moveTo(12, -8)
    g.bezierCurveTo(24, -8, 34, -4, 38, -1)
    g.lineTo(14, -2)
    g.closePath()
    g.fillStyle = lg(g, 0, -8, 0, 0, [0, '#173048'], [1, '#6fd9ff'])
    g.fill()
    g.beginPath()
    g.moveTo(6, 2)
    g.lineTo(-24, 22)
    g.lineTo(-34, 22)
    g.lineTo(-18, 2)
    g.closePath()
    g.fillStyle = lg(g, 0, 2, 0, 22, [0, '#ececec'], [1, '#777'])
    g.fill()
    for (let i = 0; i < 5; i++) ell(g, -22 + i * 7, -3, 1.7, 1.7, '#ffe9a8')
    rr(g, -49, -3, 8, 6, 2, '#2a2432')
  })
  add('blimp', 124, 74, 2, (g) => {
    g.beginPath()
    g.moveTo(-44, -4)
    g.lineTo(-60, -20)
    g.lineTo(-52, 0)
    g.lineTo(-60, 18)
    g.lineTo(-42, 6)
    g.fillStyle = '#8a8a8a'
    g.fill()
    ell(g, 0, 0, 56, 24, lg(g, 0, -24, 0, 24, [0, '#fff'], [0.35, '#dadada'], [0.7, '#8a8a8a'], [1, '#444']))
    g.lineWidth = 1
    g.strokeStyle = 'rgba(40,40,40,.28)'
    for (const k of [0.75, 0.4]) {
      g.beginPath()
      g.ellipse(0, 0, 56, 24 * k, 0, 0, TAU)
      g.stroke()
    }
    ell(g, -8, -13, 32, 5, 'rgba(255,255,255,.4)')
    rr(g, -15, 22, 30, 11, 5, lg(g, 0, 22, 0, 33, [0, '#777'], [1, '#2c2c2c']))
    for (let i = 0; i < 4; i++) rr(g, -11 + i * 6, 25, 4, 3.6, 1, '#ffe9a8')
    rr(g, -26, -8, 52, 15, 3, '#0d0716')
  })
  add('ad0', 48, 12, 4, (g) => {
    g.font = '800 9px Outfit, system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#fff'
    g.fillText('EAT ZORP', 0, 0.6)
  })
  add('ad1', 48, 12, 4, (g) => {
    g.font = '800 9px Outfit, system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#fff'
    g.fillText('AD SPACE', 0, 0.6)
  })
  add('sat', 100, 44, 2.6, (g) => {
    for (const s of [-1, 1]) {
      g.save()
      g.scale(s, 1)
      rr(g, 12, -1, 8, 2, 0, '#b9b4c8')
      rr(g, 18, -9, 28, 18, 1.5, lg(g, 18, -9, 46, 9, [0, '#5ab8ff'], [0.4, '#2a5fc4'], [0.75, '#1a357e'], [1, '#4a94ea']))
      g.strokeStyle = 'rgba(190,225,255,.55)'
      g.lineWidth = 0.6
      for (let i = 1; i < 5; i++) {
        g.beginPath()
        g.moveTo(18 + i * 5.6, -9)
        g.lineTo(18 + i * 5.6, 9)
        g.stroke()
      }
      g.beginPath()
      g.moveTo(18, 0)
      g.lineTo(46, 0)
      g.stroke()
      g.restore()
    }
    rr(g, -11, -11, 22, 22, 3, lg(g, -11, -11, 11, 11, [0, '#ffe2a0'], [0.5, '#c98c3a'], [1, '#6b4218']))
    rr(g, -7, -6, 14, 7, 1.5, 'rgba(60,30,10,.5)')
    g.beginPath()
    g.arc(0, 17, 9, Math.PI * 1.08, Math.PI * 1.92)
    g.closePath()
    g.fillStyle = '#e9e6f4'
    g.fill()
    g.strokeStyle = '#e9e6f4'
    g.lineWidth = 1.2
    g.beginPath()
    g.moveTo(0, -11)
    g.lineTo(0, -19)
    g.stroke()
  })

  // ---------------------------------------------------------------- stone
  const stone = (seed: number, flat: number, craters: boolean): Paint => (g) => {
    const r = new Rng(seed)
    const n = 11
    const pts: [number, number][] = []
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      const d = r.range(23, 30)
      pts.push([Math.cos(a) * d, Math.sin(a) * d * flat])
    }
    g.beginPath()
    pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)))
    g.closePath()
    g.fillStyle = lg(g, -18, -26 * flat, 16, 26 * flat, [0, '#e8e2f2'], [0.4, '#8f879f'], [1, '#2e2838'])
    g.fill()
    g.save()
    g.clip()
    // Facets
    for (let i = 0; i < n; i++) {
      const [ax, ay] = pts[i]
      const [bx, by] = pts[(i + 1) % n]
      const [mx, my] = [r.spread(8), r.spread(8) * flat]
      g.beginPath()
      g.moveTo(ax, ay)
      g.lineTo(bx, by)
      g.lineTo(mx, my)
      g.closePath()
      const lit = -(ax + bx) * 0.012 - (ay + by) * 0.02
      g.fillStyle = lit > 0 ? `rgba(255,250,255,${Math.min(0.3, lit * 0.4)})` : `rgba(10,5,20,${Math.min(0.42, -lit * 0.4)})`
      g.fill()
    }
    if (craters) {
      for (let i = 0; i < 6; i++) {
        const px = r.spread(18)
        const py = r.spread(18)
        const s = r.range(2.4, 6.4)
        ell(g, px, py, s, s * 0.9, 'rgba(18,10,28,.55)')
        ell(g, px + s * 0.18, py + s * 0.22, s * 0.8, s * 0.7, 'rgba(180,170,200,.25)')
      }
    } else {
      ell(g, -4, -26 * flat, 25, 8, 'rgba(190,255,90,.35)')
    }
    g.restore()
  }
  for (let i = 0; i < 3; i++) {
    add(`rock${i}`, 64, 48, 2, stone(40 + i, 0.72, false))
    add(`aster${i}`, 64, 64, 2, stone(70 + i, 1, true))
  }

  // ---------------------------------------------------------------- flora
  add('bulb', 32, 36, 4, (g) => {
    ell(g, 0, 0, 13, 15, rg(g, -3, -4, 19, [0, '#ffffff'], [0.35, '#e4e4e4'], [0.75, '#8d8d8d'], [1, '#555']))
    g.strokeStyle = 'rgba(255,255,255,.4)'
    g.lineWidth = 1
    for (const k of [0.35, 0.75]) {
      g.beginPath()
      g.ellipse(0, 0, 13 * k, 15, 0, 0, TAU)
      g.stroke()
    }
  })
  add('cap', 72, 40, 3, (g) => {
    g.beginPath()
    g.moveTo(-34, 10)
    g.bezierCurveTo(-32, -12, -14, -18, 0, -18)
    g.bezierCurveTo(14, -18, 32, -12, 34, 10)
    g.bezierCurveTo(18, 17, -18, 17, -34, 10)
    g.fillStyle = rg(g, -8, -10, 50, [0, '#fff'], [0.4, '#c2c2c2'], [1, '#4d4d4d'])
    g.fill()
    ell(g, 0, 11, 32, 5.4, 'rgba(255,255,255,.75)')
    for (const [px, py, r] of [[-18, -2, 4], [-4, -10, 5], [13, -5, 4.4], [24, 3, 2.6], [2, 2, 2.6]]) ell(g, px, py, r, r * 0.76, 'rgba(255,255,255,.85)')
  })
  add('frond', 56, 20, 3, (g) => {
    g.strokeStyle = '#cfcfcf'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(-26, 4)
    g.quadraticCurveTo(0, -4, 25, 2)
    g.stroke()
    for (let i = 0; i < 11; i++) {
      const k = i / 10
      const px = -22 + k * 45
      const l = 8 * Math.sin(k * 2.7 + 0.35)
      for (const s of [-1, 1]) {
        g.beginPath()
        g.moveTo(px, -0.5)
        g.quadraticCurveTo(px + 3, s * l * 0.7, px + 7, s * l)
        g.lineWidth = 2.3
        g.strokeStyle = s < 0 ? '#fff' : '#9a9a9a'
        g.stroke()
      }
    }
  })
  add('crystal', 26, 60, 3, (g) => {
    g.beginPath()
    g.moveTo(-9, 28)
    g.lineTo(-11, -8)
    g.lineTo(-1, -28)
    g.lineTo(9, -12)
    g.lineTo(10, 28)
    g.closePath()
    g.fillStyle = lg(g, -11, 0, 11, 0, [0, '#fff'], [0.42, '#c9c9c9'], [0.43, '#8a8a8a'], [1, '#565656'])
    g.fill()
    g.beginPath()
    g.moveTo(-1, -28)
    g.lineTo(-2, 28)
    g.strokeStyle = 'rgba(255,255,255,.8)'
    g.lineWidth = 0.9
    g.stroke()
  })

  // ---------------------------------------------------------------- overlays
  const crack = (seed: number): Paint => (g) => {
    const r = new Rng(seed)
    const grow = (px: number, py: number, a: number, l: number, w: number) => {
      g.beginPath()
      g.moveTo(px, py)
      let qx = px
      let qy = py
      for (let i = 0; i < 5; i++) {
        a += r.spread(0.55)
        qx += (Math.cos(a) * l) / 5
        qy += (Math.sin(a) * l) / 5
        g.lineTo(qx, qy)
      }
      g.lineWidth = w
      g.strokeStyle = 'rgba(8,3,14,.95)'
      g.stroke()
      if (l > 9) {
        grow(qx, qy, a + r.range(0.3, 0.9), l * 0.6, w * 0.65)
        grow(qx, qy, a - r.range(0.3, 0.9), l * 0.6, w * 0.65)
      }
    }
    for (let i = 0; i < 4; i++) grow(0, 0, (i / 4) * TAU + r.next(), 20, 2)
  }
  add('crack0', 80, 80, 1.8, crack(4))
  add('crack1', 80, 80, 1.8, crack(17))
  add('ice', 64, 64, 2.4, (g) => {
    g.beginPath()
    g.moveTo(-28, -18)
    g.lineTo(-16, -29)
    g.lineTo(19, -28)
    g.lineTo(29, -14)
    g.lineTo(28, 22)
    g.lineTo(17, 29)
    g.lineTo(-20, 28)
    g.lineTo(-29, 17)
    g.closePath()
    g.fillStyle = lg(g, -28, -28, 28, 28, [0, 'rgba(235,252,255,.72)'], [0.4, 'rgba(120,215,255,.38)'], [1, 'rgba(40,120,215,.55)'])
    g.fill()
    g.strokeStyle = 'rgba(240,253,255,.9)'
    g.lineWidth = 1.6
    g.stroke()
    g.lineWidth = 1
    g.strokeStyle = 'rgba(255,255,255,.5)'
    for (const [a, b, d, e] of [[-16, -29, -9, -12], [-9, -12, 19, -28], [-9, -12, -20, 28], [-9, -12, 28, 22]]) {
      g.beginPath()
      g.moveTo(a, b)
      g.lineTo(d, e)
      g.stroke()
    }
    rr(g, -22, -20, 6, 26, 3, 'rgba(255,255,255,.55)')
  })
  return { canvas, get }
}

export type BuildingArt = { floors: number; cols: number; x0: number; x1: number; y0: number }
/** Window grid of each facade as fractions of its art, used to place lit panes. */
export const FACADES: BuildingArt[] = []

function buildings(add: (n: string, w: number, h: number, s: number, p: Paint) => void): void {
  const W = 96
  const H = 240
  const hues: [string, string, string][] = [
    ['#6d4fc4', '#35246e', '#ff4fb0'],
    ['#2f7f9c', '#143f58', '#c8ff3d'],
    ['#a0437f', '#4c1a44', '#5ee6ff'],
    ['#4b5cc4', '#1f275f', '#ffb347'],
    ['#3f8a74', '#16413a', '#ff4fb0'],
    ['#8450b0', '#3b2058', '#c8ff3d'],
    ['#b0605a', '#50262f', '#5ee6ff'],
    ['#4a78b8', '#1c3560', '#ff7ac8'],
  ]
  FACADES.length = 0
  for (let i = 0; i < 8; i++) {
    const [lit, dark, trim] = hues[i]
    const cols = [3, 4, 3, 4, 3, 4, 4, 3][i]
    const floors = 9
    const art: BuildingArt = { floors, cols, x0: 0.17, x1: 0.83, y0: 0.115 }
    FACADES.push(art)
    add(`b${i}`, W, H, 1.7, (g) => {
      const l = -W / 2
      const t = -H / 2
      const body = () => {
        g.beginPath()
        switch (i) {
          case 0: // domed tower
            g.moveTo(l + 6, H / 2)
            g.lineTo(l + 6, t + 34)
            g.bezierCurveTo(l + 8, t + 6, -l - 8, t + 6, -l - 6, t + 34)
            g.lineTo(-l - 6, H / 2)
            break
          case 1: // stepped
            g.moveTo(l + 3, H / 2)
            g.lineTo(l + 3, t + 96)
            g.lineTo(l + 11, t + 96)
            g.lineTo(l + 11, t + 24)
            g.lineTo(-l - 11, t + 24)
            g.lineTo(-l - 11, t + 60)
            g.lineTo(-l - 3, t + 60)
            g.lineTo(-l - 3, H / 2)
            break
          case 2: // waisted pod
            g.moveTo(l + 4, H / 2)
            g.bezierCurveTo(l + 20, 40, l + 14, 10, l + 5, -40)
            g.bezierCurveTo(l + 2, t + 14, -l - 2, t + 14, -l - 5, -40)
            g.bezierCurveTo(-l - 14, 10, -l - 20, 40, -l - 4, H / 2)
            break
          case 3: // slanted blade
            g.moveTo(l + 5, H / 2)
            g.lineTo(l + 9, t + 50)
            g.lineTo(-l - 12, t + 14)
            g.lineTo(-l - 5, H / 2)
            break
          case 4: // capsule
            g.roundRect(l + 7, t + 18, W - 14, H, 36)
            break
          case 5: // hex top
            g.moveTo(l + 5, H / 2)
            g.lineTo(l + 5, t + 46)
            g.lineTo(l + 22, t + 20)
            g.lineTo(-l - 22, t + 20)
            g.lineTo(-l - 5, t + 46)
            g.lineTo(-l - 5, H / 2)
            break
          case 6: // flat with fins
            g.rect(l + 5, t + 22, W - 10, H)
            break
          default: // tapered
            g.moveTo(l + 3, H / 2)
            g.bezierCurveTo(l + 9, 30, l + 13, -30, l + 15, t + 22)
            g.lineTo(-l - 15, t + 22)
            g.bezierCurveTo(-l - 13, -30, -l - 9, 30, -l - 3, H / 2)
        }
        g.closePath()
      }
      // Roof furniture sits behind the body.
      g.strokeStyle = dark
      g.lineWidth = 3
      if (i === 0 || i === 4 || i === 7) {
        g.beginPath()
        g.moveTo(0, t + 24)
        g.lineTo(0, t + 5)
        g.stroke()
        ell(g, 0, t + 5, 3.4, 3.4, trim)
      }
      if (i === 6) for (const px of [-32, 32]) rr(g, px - 3, t + 6, 6, 30, 2, dark)
      if (i === 1 || i === 5) {
        g.beginPath()
        g.arc(10, t + 22, 12, Math.PI, 0)
        g.closePath()
        g.fillStyle = '#cfd8ee'
        g.fill()
      }
      body()
      g.fillStyle = lg(g, l, 0, -l, 0, [0, lit], [0.28, lit], [0.62, dark], [1, '#120a22'])
      g.fill()
      g.save()
      body()
      g.clip()
      g.fillStyle = lg(g, 0, t, 0, H / 2, [0, 'rgba(255,255,255,.22)'], [0.3, 'rgba(255,255,255,0)'], [1, 'rgba(6,2,14,.55)'])
      g.fillRect(l, t, W, H)
      // Storeys
      const fh = (H * (1 - art.y0)) / floors
      for (let f = 0; f <= floors; f++) {
        const yy = t + H * art.y0 + f * fh
        g.fillStyle = 'rgba(8,3,18,.42)'
        g.fillRect(l, yy - 1.6, W, 1.6)
        g.fillStyle = 'rgba(255,255,255,.12)'
        g.fillRect(l, yy, W, 0.9)
      }
      // Dark panes; lit ones are drawn live on top.
      const cw = ((art.x1 - art.x0) * W) / cols
      for (let f = 0; f < floors; f++) {
        for (let k = 0; k < cols; k++) {
          const px = l + art.x0 * W + k * cw + cw * 0.17
          const py = t + H * art.y0 + f * fh + fh * 0.24
          rr(g, px - 0.8, py - 0.8, cw * 0.66 + 1.6, fh * 0.56 + 1.6, 2.4, 'rgba(255,255,255,.14)')
          rr(g, px, py, cw * 0.66, fh * 0.56, 2, '#0b0716')
        }
      }
      g.fillStyle = trim
      g.globalAlpha = 0.9
      g.fillRect(l + 2, t + H * art.y0 + fh * [3, 4, 2, 5, 3, 1, 6, 4][i] - 1.4, W - 4, 2)
      g.globalAlpha = 1
      // Bright left edge, where the ringed planet does not reach.
      body()
      g.lineWidth = 3
      g.strokeStyle = lg(g, l, 0, -l, 0, [0, 'rgba(255,255,255,.34)'], [0.3, 'rgba(255,255,255,.05)'], [1, 'rgba(255,190,240,.30)'])
      g.stroke()
      g.restore()
    })
  }
}
