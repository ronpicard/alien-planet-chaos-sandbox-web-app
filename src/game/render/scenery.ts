import { Rng } from '../sim/rng'

/** Canvas-painted silhouettes behind the action, and the ground in front of them. */
export type View = {
  /** CSS pixels. */
  w: number
  h: number
  /** CSS pixels per world unit. */
  zoom: number
  /** Ground line in CSS pixels from the top. */
  ground: number
  /** Texture pixels per CSS pixel. */
  scale: number
}

/** The painted layers cover the view from this fraction down. */
export const LAYER_TOP = 0.26

type C2 = CanvasRenderingContext2D
const TAU = Math.PI * 2

function sheet(v: View): [HTMLCanvasElement, C2, number, number] {
  const c = document.createElement('canvas')
  const k = Math.min(v.scale, 2048 / v.w)
  const top = v.h * LAYER_TOP
  c.width = Math.max(2, Math.round(v.w * k))
  c.height = Math.max(2, Math.round((v.h - top) * k))
  const g = c.getContext('2d')!
  g.scale(c.width / v.w, c.height / (v.h - top))
  g.translate(0, -top)
  g.lineCap = g.lineJoin = 'round'
  return [c, g, v.w, v.h]
}

export function paintFar(v: View): HTMLCanvasElement {
  const [c, g, W, H] = sheet(v)
  const r = new Rng(11)
  const G = v.ground
  const z = v.zoom
  // Two overlapping ranges of crystal peaks
  for (const [base, tall, lit, dark, step] of [
    [G * 0.9, G * 0.36, '#8a3f86', '#4a1c5a', 92],
    [G * 0.97, G * 0.27, '#6b2f78', '#33134a', 74],
  ] as const) {
    let x = -60 * z
    while (x < W + 60 * z) {
      const w = r.range(0.7, 1.7) * step * z
      const h = tall * (0.35 + 0.65 * Math.pow(r.next(), 1.2)) * (0.75 + 0.25 * Math.sin((x / W) * 5 + step))
      const px = x + w * r.range(0.35, 0.65)
      const py = base - h
      g.beginPath()
      g.moveTo(x - w * 0.35, base + 40)
      g.lineTo(px - w * 0.12, py + h * 0.16)
      g.lineTo(px, py)
      g.lineTo(px + w * 0.05, base + 40)
      g.closePath()
      const a = g.createLinearGradient(0, py, 0, base)
      a.addColorStop(0, lit)
      a.addColorStop(1, dark)
      g.fillStyle = a
      g.fill()
      g.beginPath()
      g.moveTo(px, py)
      g.lineTo(px + w * 0.16, py + h * 0.22)
      g.lineTo(px + w * 0.95, base + 40)
      g.lineTo(px + w * 0.05, base + 40)
      g.closePath()
      g.fillStyle = dark
      g.fill()
      // Snow of light on the shoulder
      g.beginPath()
      g.moveTo(px, py)
      g.lineTo(px - w * 0.12, py + h * 0.16)
      g.lineTo(px - w * 0.05, py + h * 0.2)
      g.lineTo(px + w * 0.015, py + h * 0.34)
      g.closePath()
      g.fillStyle = 'rgba(255,170,205,.55)'
      g.fill()
      x += w * 0.72
    }
  }
  void H
  return c
}

export function paintCity(v: View): HTMLCanvasElement {
  const [c, g, W] = sheet(v)
  const r = new Rng(29)
  const G = v.ground
  const z = v.zoom
  const base = G + 8
  // Rolling mesa
  g.beginPath()
  g.moveTo(-10, base + 60)
  for (let x = -10; x <= W + 10; x += 8) {
    const n = Math.sin(x / (170 * z) + 1) * 15 + Math.sin(x / (71 * z) + 4) * 8
    g.lineTo(x, base - (44 + n) * z)
  }
  g.lineTo(W + 10, base + 60)
  g.closePath()
  const m = g.createLinearGradient(0, base - 80 * z, 0, base)
  m.addColorStop(0, '#3b1652')
  m.addColorStop(1, '#220b38')
  g.fillStyle = m
  g.fill()

  const tints = ['#ffd27a', '#ff7ac0', '#7ae9ff', '#d3ff6a']
  let x = -10 * z
  while (x < W + 20) {
    // Clusters of towers with gaps between them
    const dense = Math.sin(x / (210 * z) + 0.6) > -0.25
    if (!dense) {
      x += 40 * z
      continue
    }
    const w = r.range(13, 30) * z
    const h = r.range(50, 190) * z * (0.55 + 0.45 * Math.sin(x / (210 * z) + 0.6))
    const top = base - 34 * z - h
    const kind = r.int(5)
    g.fillStyle = r.chance(0.5) ? '#2a1147' : '#32144f'
    g.beginPath()
    if (kind === 0) g.roundRect(x, top, w, h + 60, w / 2)
    else if (kind === 1) {
      g.moveTo(x, base)
      g.lineTo(x + w * 0.2, top)
      g.lineTo(x + w * 0.8, top + 10 * z)
      g.lineTo(x + w, base)
    } else if (kind === 2) {
      g.rect(x, top, w, h + 60)
      g.moveTo(x + w / 2 + 1, top)
      g.arc(x + w / 2, top, w * 0.62, Math.PI, 0)
    } else if (kind === 3) {
      g.rect(x + w * 0.36, top, w * 0.28, h + 60)
      g.ellipse(x + w / 2, top + 10 * z, w * 0.85, 7 * z, 0, 0, TAU)
      g.ellipse(x + w / 2, top + 30 * z, w * 0.6, 5 * z, 0, 0, TAU)
    } else g.rect(x, top, w, h + 60)
    g.fill()
    if (kind !== 3) {
      const cw = 5 * z
      for (let yy = top + 8 * z; yy < base - 40 * z; yy += 7 * z) {
        for (let xx = x + 4 * z; xx < x + w - 5 * z; xx += cw) {
          if (!r.chance(0.42)) continue
          g.globalAlpha = r.range(0.35, 0.95)
          g.fillStyle = r.pick(tints)
          g.fillRect(xx, yy, 2.2 * z, 2.8 * z)
        }
      }
      g.globalAlpha = 1
    }
    if (r.chance(0.4)) {
      g.strokeStyle = '#32144f'
      g.lineWidth = 1.4 * z
      g.beginPath()
      g.moveTo(x + w / 2, top)
      g.lineTo(x + w / 2, top - 20 * z)
      g.stroke()
      g.fillStyle = '#ff4f7a'
      g.beginPath()
      g.arc(x + w / 2, top - 20 * z, 1.8 * z, 0, TAU)
      g.fill()
    }
    x += w + r.range(-3, 12) * z
  }
  return c
}

export function paintFlora(v: View): HTMLCanvasElement {
  const [c, g, W] = sheet(v)
  const r = new Rng(47)
  const G = v.ground
  const z = v.zoom
  const ink = '#160727'
  g.beginPath()
  g.moveTo(-10, G + 60)
  for (let x = -10; x <= W + 10; x += 6) g.lineTo(x, G - (13 + Math.sin(x / (90 * z)) * 7 + Math.sin(x / (31 * z)) * 3) * z)
  g.lineTo(W + 10, G + 60)
  g.closePath()
  g.fillStyle = ink
  g.fill()
  const glow = (x: number, y: number, s: number, col: string) => {
    const q = g.createRadialGradient(x, y, 0, x, y, s)
    q.addColorStop(0, col)
    q.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = q
    g.fillRect(x - s, y - s, s * 2, s * 2)
  }
  const cols = ['rgba(200,255,61,.85)', 'rgba(255,79,176,.85)', 'rgba(94,230,255,.8)']
  let x = r.range(-20, 30) * z
  while (x < W + 40) {
    const kind = r.int(4)
    const h = r.range(60, 175) * z * (0.55 + 0.45 * Math.abs(Math.sin(x / (260 * z) + 1.9)))
    const lean = r.spread(22) * z
    const col = r.pick(cols)
    const b = G + 6
    g.strokeStyle = ink
    if (kind === 0) {
      // Giant mushroom
      g.lineWidth = 7 * z
      g.beginPath()
      g.moveTo(x, b)
      g.quadraticCurveTo(x + lean * 0.2, b - h * 0.6, x + lean, b - h)
      g.stroke()
      const cw = h * 0.42
      glow(x + lean, b - h + 12 * z, cw * 1.25, col.replace(/\.\d+\)/, '.24)'))
      g.beginPath()
      g.moveTo(x + lean - cw, b - h + 8 * z)
      g.bezierCurveTo(x + lean - cw * 0.8, b - h - cw * 0.75, x + lean + cw * 0.8, b - h - cw * 0.75, x + lean + cw, b - h + 8 * z)
      g.quadraticCurveTo(x + lean, b - h + 18 * z, x + lean - cw, b - h + 8 * z)
      g.fillStyle = '#21093a'
      g.fill()
      g.lineWidth = 1.6 * z
      g.strokeStyle = col
      g.beginPath()
      g.moveTo(x + lean - cw, b - h + 8 * z)
      g.quadraticCurveTo(x + lean, b - h + 18 * z, x + lean + cw, b - h + 8 * z)
      g.stroke()
      for (let i = 0; i < 5; i++) glow(x + lean + r.spread(cw * 0.6), b - h - r.range(0, cw * 0.36), 5 * z, col)
    } else if (kind === 1) {
      // Curling tentacle
      g.beginPath()
      let px = x
      let py = b
      let a = -Math.PI / 2
      const d = r.chance(0.5) ? 1 : -1
      for (let i = 0; i < 26; i++) {
        const w = 8 * z * (1 - i / 28)
        a += d * (0.01 + i * 0.0095)
        const nx = px + (Math.cos(a) * h) / 19
        const ny = py + (Math.sin(a) * h) / 19
        g.beginPath()
        g.moveTo(px, py)
        g.lineTo(nx, ny)
        g.lineWidth = w
        g.strokeStyle = ink
        g.stroke()
        if (i % 4 === 3) glow(nx, ny, 5 * z, col)
        px = nx
        py = ny
      }
      glow(px, py, 11 * z, col)
    } else if (kind === 2) {
      // Reeds with lamps
      for (let i = 0; i < 5; i++) {
        const hx = x + (i - 2) * 9 * z
        const tx = hx + (i - 2) * 7 * z + lean * 0.4
        const ty = b - h * r.range(0.4, 0.8)
        g.lineWidth = 2.2 * z
        g.strokeStyle = ink
        g.beginPath()
        g.moveTo(hx, b)
        g.quadraticCurveTo(hx, (b + ty) / 2, tx, ty)
        g.stroke()
        glow(tx, ty, 9 * z, col)
      }
    } else {
      // Broad fronds
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.36
        g.beginPath()
        g.moveTo(x - 3 * z, b)
        const tx = x + Math.cos(a) * h * 0.62
        const ty = b + Math.sin(a) * h * 0.62 + Math.abs(i - 3) * 9 * z
        g.quadraticCurveTo(x + Math.cos(a) * h * 0.2, b + Math.sin(a) * h * 0.62, tx, ty)
        g.quadraticCurveTo(x + Math.cos(a) * h * 0.35, b + Math.sin(a) * h * 0.4, x + 5 * z, b)
        g.fillStyle = '#1b0830'
        g.fill()
      }
    }
    x += r.range(60, 150) * z
  }
  return c
}

export function paintGround(v: View): HTMLCanvasElement {
  const [c, g, W, H] = sheet(v)
  const r = new Rng(83)
  const G = v.ground
  const z = v.zoom
  const line = (x: number) => Math.sin(x / (57 * z)) * 1.3 * z + Math.sin(x / (19 * z) + 2) * 0.7 * z
  const top = () => {
    g.beginPath()
    g.moveTo(-5, H + 5)
    for (let x = -5; x <= W + 5; x += 3) g.lineTo(x, G + line(x))
    g.lineTo(W + 5, H + 5)
    g.closePath()
  }
  top()
  const m = g.createLinearGradient(0, G, 0, H)
  m.addColorStop(0, '#3a1a52')
  m.addColorStop(0.16, '#26103d')
  m.addColorStop(0.5, '#160a27')
  m.addColorStop(1, '#0a0514')
  g.fillStyle = m
  g.fill()
  g.save()
  top()
  g.clip()
  const D = H - G
  // Strata
  for (let i = 0; i < 6; i++) {
    const y = G + D * (0.17 + i * 0.16)
    g.beginPath()
    for (let x = -5; x <= W + 5; x += 8) {
      const yy = y + Math.sin(x / (120 * z) + i * 2) * 5 * z + Math.sin(x / (43 * z) + i) * 2 * z
      if (x < 0) g.moveTo(x, yy)
      else g.lineTo(x, yy)
    }
    g.lineWidth = r.range(1.5, 6) * z
    g.strokeStyle = i % 2 ? 'rgba(160,70,170,.13)' : 'rgba(8,3,16,.45)'
    g.stroke()
  }
  for (let i = 0; i < W / 9; i++) {
    const y = G + 6 * z + Math.pow(r.next(), 1.4) * D
    const s = r.range(0.8, 4) * z
    g.beginPath()
    g.ellipse(r.range(0, W), y, s, s * 0.65, r.range(0, 3), 0, TAU)
    g.fillStyle = r.chance(0.5) ? 'rgba(150,90,180,.20)' : 'rgba(5,2,12,.45)'
    g.fill()
  }
  // Buried crystal veins
  const cols = ['200,255,61', '255,79,176', '94,230,255']
  for (let x = r.range(20, 90) * z; x < W; x += r.range(110, 240) * z) {
    const y = G + r.range(0.3, 0.85) * D
    const col = r.pick(cols)
    const q = g.createRadialGradient(x, y, 0, x, y, 40 * z)
    q.addColorStop(0, `rgba(${col},.22)`)
    q.addColorStop(1, `rgba(${col},0)`)
    g.fillStyle = q
    g.fillRect(x - 40 * z, y - 40 * z, 80 * z, 80 * z)
    for (let i = 0; i < 5; i++) {
      const a = r.range(-2.6, -0.5)
      const l = r.range(8, 20) * z
      const w = r.range(2, 4) * z
      g.save()
      g.translate(x + r.spread(6) * z, y)
      g.rotate(a)
      g.beginPath()
      g.moveTo(0, -w)
      g.lineTo(l * 0.75, -w)
      g.lineTo(l, 0)
      g.lineTo(l * 0.75, w)
      g.lineTo(0, w)
      g.closePath()
      g.fillStyle = `rgba(${col},.55)`
      g.fill()
      g.fillStyle = 'rgba(255,255,255,.35)'
      g.fillRect(0, -w, l * 0.72, w * 0.7)
      g.restore()
    }
  }
  // A fossil, because every planet had something before
  {
    const x = W * 0.3
    const y = G + D * 0.52
    g.strokeStyle = 'rgba(225,200,235,.22)'
    g.lineWidth = 2.4 * z
    g.beginPath()
    for (let a = 0; a < 15; a += 0.2) {
      const q = 1.9 * a * z
      const px = x + Math.cos(a) * q
      const py = y + Math.sin(a) * q * 0.9
      if (a === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.stroke()
  }
  g.restore()
  // Glowing moss along the surface
  for (let x = 0; x < W; x += 2.6 * z) {
    const h = r.range(2, 6.5) * z * (0.6 + 0.4 * Math.sin(x / (37 * z)))
    const y = G + line(x)
    g.strokeStyle = r.chance(0.12) ? 'rgba(255,110,190,.85)' : `rgba(${150 + r.int(60)},${215 + r.int(40)},70,.8)`
    g.lineWidth = 1.3 * z
    g.beginPath()
    g.moveTo(x, y + 2 * z)
    g.quadraticCurveTo(x, y - h * 0.5, x + r.spread(3) * z, y - h)
    g.stroke()
  }
  g.beginPath()
  for (let x = -5; x <= W + 5; x += 3) {
    if (x < 0) g.moveTo(x, G + line(x) + 1.6 * z)
    else g.lineTo(x, G + line(x) + 1.6 * z)
  }
  g.lineWidth = 3 * z
  g.strokeStyle = 'rgba(178,240,72,.75)'
  g.stroke()
  g.lineWidth = 9 * z
  g.strokeStyle = 'rgba(160,230,60,.13)'
  g.stroke()
  return c
}
