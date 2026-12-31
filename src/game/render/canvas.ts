import { DT } from '../sim/config'
import { COLS, fromEdge } from '../sim/water'
import { ATLAS, type Atlas } from './atlas'
import { STRIDE, type Batch } from './batch'
import { paintCity, paintFar, paintFlora, paintGround, LAYER_TOP, type View } from './scenery'
import type { Frame, Renderer } from './view'

const MAX_TINTS = 900

/** Plain 2D renderer for browsers without WebGL2. Same scene, without lensing, bloom or dynamic light. */
export function createCanvas(canvas: HTMLCanvasElement, atlas: Atlas): Renderer | null {
  const c = canvas.getContext('2d', { alpha: false })
  if (!c) return null
  let view: View = { w: 1, h: 1, zoom: 1, ground: 1, scale: 1 }
  let dpr = 1
  let back: HTMLCanvasElement | null = null
  const tints = new Map<string, HTMLCanvasElement>()

  /** Atlas piece multiplied by a colour, rounded to 16 levels so the cache stays small. */
  const tinted = (sx: number, sy: number, sw: number, sh: number, r: number, g: number, b: number): HTMLCanvasElement => {
    const q = (v: number) => Math.min(15, Math.max(0, Math.round(v * 15)))
    const key = `${sx | 0},${sy | 0},${q(r)},${q(g)},${q(b)}`
    let t = tints.get(key)
    if (t) return t
    if (tints.size > MAX_TINTS) tints.clear()
    t = document.createElement('canvas')
    t.width = Math.max(1, Math.ceil(sw))
    t.height = Math.max(1, Math.ceil(sh))
    const x = t.getContext('2d')!
    x.drawImage(atlas.canvas, sx, sy, sw, sh, 0, 0, t.width, t.height)
    x.globalCompositeOperation = 'multiply'
    x.fillStyle = `rgb(${q(r) * 17},${q(g) * 17},${q(b) * 17})`
    x.fillRect(0, 0, t.width, t.height)
    x.globalCompositeOperation = 'destination-in'
    x.drawImage(atlas.canvas, sx, sy, sw, sh, 0, 0, t.width, t.height)
    tints.set(key, t)
    return t
  }

  const batch = (b: Batch) => {
    const v = b.data
    const z = view.zoom * dpr
    let mode = 0
    for (let i = 0; i < b.n; i++) {
      const o = i * STRIDE
      const flipX = v[o + 8] < v[o + 6]
      const flipY = v[o + 9] < v[o + 7]
      const sx = Math.min(v[o + 6], v[o + 8]) * ATLAS
      const sy = Math.min(v[o + 7], v[o + 9]) * ATLAS
      const sw = Math.abs(v[o + 8] - v[o + 6]) * ATLAS
      const sh = Math.abs(v[o + 9] - v[o + 7]) * ATLAS
      if (sw < 0.5 || sh < 0.5) continue
      const add = v[o + 15] > 0.5 ? 1 : 0
      if (add !== mode) {
        mode = add
        c.globalCompositeOperation = add ? 'lighter' : 'source-over'
      }
      c.globalAlpha = Math.min(1, v[o + 13])
      const fx = flipX ? -1 : 1
      const fy = flipY ? -1 : 1
      c.setTransform(v[o + 2] * z * fx, v[o + 3] * z * fx, v[o + 4] * z * fy, v[o + 5] * z * fy, v[o] * z, v[o + 1] * z)
      c.drawImage(tinted(sx, sy, sw, sh, v[o + 10], v[o + 11], v[o + 12]), -1, -1, 2, 2)
    }
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }

  const disc = (x: number, y: number, r: number, stops: [number, string][]) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    for (const [p, s] of stops) g.addColorStop(p, s)
    c.fillStyle = g
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }

  return {
    kind: 'canvas',
    setQuality() {},
    resize(v, d) {
      view = v
      dpr = Math.min(1.25, d)
      canvas.width = Math.round(v.w * dpr)
      canvas.height = Math.round(v.h * dpr)
      back = document.createElement('canvas')
      back.width = canvas.width
      back.height = canvas.height
      const g = back.getContext('2d')!
      g.scale(dpr, dpr)
      const s = g.createLinearGradient(0, 0, 0, v.ground)
      s.addColorStop(0, '#06050f')
      s.addColorStop(0.45, '#180b2c')
      s.addColorStop(0.8, '#5a1c50')
      s.addColorStop(1, '#c0626a')
      g.fillStyle = s
      g.fillRect(0, 0, v.w, v.h)
      const R = Math.min(v.w, v.h) * 0.24
      const X = v.w * 0.73
      const Y = v.h * 0.34
      // Far half of the ring, then the planet, then the near half.
      const ring = (from: number) => {
        for (const [size, width, color] of [[1.5, 0.1, '214,150,120'], [1.72, 0.2, '196,140,170'], [1.96, 0.07, '120,190,170']] as const) {
          g.strokeStyle = `rgba(${color},.42)`
          g.lineWidth = R * width
          g.beginPath()
          g.ellipse(X, Y, R * size, R * size * 0.26, 0.36, from, from + Math.PI)
          g.stroke()
        }
      }
      ring(Math.PI)
      const p = g.createRadialGradient(X - R * 0.55, Y - R * 0.35, 0, X - R * 0.2, Y - R * 0.12, R * 1.25)
      p.addColorStop(0, '#e58a92')
      p.addColorStop(0.45, '#9c3f74')
      p.addColorStop(1, '#14081f')
      g.fillStyle = p
      g.beginPath()
      g.arc(X, Y, R, 0, 7)
      g.fill()
      ring(0)
      for (const f of [paintFar, paintCity, paintFlora, paintGround]) g.drawImage(f(v), 0, v.h * LAYER_TOP, v.w, v.h * (1 - LAYER_TOP))
    },
    draw(f: Frame) {
      const w = f.world
      const z = view.zoom * dpr
      c.setTransform(1, 0, 0, 1, 0, 0)
      if (back) c.drawImage(back, 0, 0)
      for (const s of w.suns) {
        disc(s.x * z, s.y * z, s.r * z * 3, [[0, '#fff6d0'], [0.3, '#ffb03a'], [0.36, 'rgba(255,110,30,.5)'], [1, 'rgba(255,60,20,0)']])
      }
      batch(f.back)
      c.setTransform(1, 0, 0, 1, 0, 0)
      for (const h of w.holes) {
        const x = h.x * z
        const y = h.y * z
        const r = h.r * z
        if (h.white >= 0) {
          c.globalAlpha = Math.sin(Math.min(1, h.white) * Math.PI)
          disc(x, y, r * 3, [[0, '#fff'], [0.3, 'rgba(215,180,255,.7)'], [1, 'rgba(160,110,255,0)']])
          c.globalAlpha = 1
          continue
        }
        disc(x, y, r * 3.4, [[0.28, 'rgba(255,190,110,.95)'], [0.45, 'rgba(255,60,120,.55)'], [1, 'rgba(120,20,90,0)']])
        c.fillStyle = '#000'
        c.beginPath()
        c.arc(x, y, r, 0, 7)
        c.fill()
      }
      const t = w.time + (f.k - 1) * DT
      for (const q of w.water) {
        if (!q.active) continue
        c.beginPath()
        for (let i = 0; i < COLS; i++) {
          const s = (i / (COLS - 1)) * q.length
          const [x, y] = fromEdge(q.edge, w.bounds, s, q.h[i] + Math.min(1, q.h[i] / 18) * Math.sin(s * 0.05 + t * 2.4) * 1.6)
          c.lineTo(x * z, y * z)
        }
        c.lineWidth = 2.5 * z
        c.strokeStyle = 'rgba(215,245,255,.8)'
        c.stroke()
        const [x1, y1] = fromEdge(q.edge, w.bounds, q.length, 0)
        const [x0, y0] = fromEdge(q.edge, w.bounds, 0, 0)
        c.lineTo(x1 * z, y1 * z)
        c.lineTo(x0 * z, y0 * z)
        c.closePath()
        c.fillStyle = q.ice[COLS >> 1] > 0.4 ? 'rgba(190,230,255,.75)' : 'rgba(40,130,190,.55)'
        c.fill()
      }
      batch(f.front)
      c.setTransform(1, 0, 0, 1, 0, 0)
    },
    destroy() {
      tints.clear()
      back = null
    },
  }
}
