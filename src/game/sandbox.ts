import { buildAtlas } from './render/atlas'
import { Batch } from './render/batch'
import { createCanvas } from './render/canvas'
import { createGL } from './render/gl'
import { Scene } from './render/scene'
import type { View } from './render/scenery'
import type { Renderer } from './render/view'
import { speedOf } from './sim/config'
import { layoutBubbles, type BubbleBox } from './sim/speech'
import { TOOLS, type Body, type Tool } from './sim/types'
import { World } from './sim/world'

export type GravityDir = 'down' | 'up' | 'left' | 'right' | 'tilted'
/** What the controls need to know. Changes rarely; per-frame values go through `Hud` instead. */
export type UiState = {
  tool: Tool
  auto: boolean
  paused: boolean
  slider: number
  gravity: GravityDir
  rotating: boolean
  touched: boolean
  level: number
}
export type Hud = {
  meter: HTMLElement
  score: HTMLElement
  best: HTMLElement
  combo: HTMLElement
  needles: () => Iterable<Element>
}
export type SandboxOptions = {
  stage: HTMLElement
  bubbles: HTMLElement
  /** The control dock; the planet's surface is kept above it. */
  dock: HTMLElement
  hud: Hud
  onState: (s: UiState) => void
  onHelp: () => void
}
export type Sandbox = ReturnType<typeof createSandbox>

const BEST = 'alien-chaos-best'
const DIRS: Record<Exclude<GravityDir, 'tilted'>, [number, number]> = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0] }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

function readBest(): number {
  try {
    return Number(localStorage.getItem(BEST)) || 0
  } catch {
    return 0
  }
}
function writeBest(v: number): void {
  try {
    localStorage.setItem(BEST, String(v))
  } catch {
    // Storage can be blocked inside a sandboxed frame; the score just is not kept.
  }
}

/** Owns the world, the renderer, input and the frame loop. React only renders the controls. */
export function createSandbox(opt: SandboxOptions) {
  const { stage, bubbles, dock, hud } = opt
  const atlas = buildAtlas()
  const back = new Batch()
  const front = new Batch()
  const calm = matchMedia('(prefers-reduced-motion: reduce)')

  let view: View = measure()
  const world = new World(view.w / view.zoom, view.h / view.zoom, (Math.random() * 1e9) | 0, insets())
  const scene = new Scene(world, atlas, back, front)
  let slider = 50
  let touched = false
  let covered = false
  let best = readBest()
  let bestShown = -1
  let scoreShown = -1

  // ---------------------------------------------------------------- layout

  function measure(): View {
    const w = Math.max(160, stage.clientWidth)
    const h = Math.max(200, stage.clientHeight)
    const zoom = clamp(Math.sqrt(w * h) / 1100, 0.58, 1.7)
    const below = Math.min(h * 0.45, h - dock.offsetTop + 14)
    return { w, h, zoom, ground: h - below, scale: 1 }
  }
  function insets() {
    return { top: 0, bottom: (view.h - view.ground) / view.zoom }
  }

  // ---------------------------------------------------------------- renderer

  let canvas = document.createElement('canvas')
  let renderer: Renderer | null = null
  let quality = 2
  let frames = 0
  let spent = 0
  let before = 0
  let settled = false

  function mount(): void {
    canvas.remove()
    canvas = document.createElement('canvas')
    canvas.tabIndex = 0
    canvas.setAttribute('role', 'img')
    canvas.setAttribute(
      'aria-label',
      'Alien planet with creatures, hover cars and buildings. Press and hold to use the selected tool, or press Enter while this is focused.',
    )
    stage.prepend(canvas)
    renderer = createGL(canvas, atlas)
    if (!renderer) {
      // A canvas keeps its first context type, so the fallback needs a fresh element.
      const c = canvas.cloneNode() as HTMLCanvasElement
      canvas.replaceWith(c)
      canvas = c
      renderer = createCanvas(canvas, atlas)
    }
    listen(canvas)
  }

  function fit(): void {
    view = measure()
    const cap = [1.1, 1.5, 2][quality]
    const dpr = Math.min(cap, window.devicePixelRatio || 1, Math.sqrt(4.4e6 / (view.w * view.h)))
    view.scale = Math.min(2, Math.max(1, dpr))
    world.resize(view.w / view.zoom, view.h / view.zoom, insets())
    renderer?.resize(view, dpr)
    renderer?.setQuality(quality)
    scene.quality = quality
    world.parts.density = [0.45, 0.75, 1][quality]
  }

  /** Lowers quality when frames run long; undoes it if that made no difference (a capped display, for instance). */
  function adapt(dt: number): void {
    if (settled) return
    frames++
    if (frames < 40) return
    spent += dt
    if (frames < 130) return
    const avg = spent / 90
    frames = spent = 0
    if (before && avg > before * 0.88) {
      quality++
      settled = true
      fit()
      return
    }
    before = 0
    if (avg > 0.0215 && quality > 0) {
      before = avg
      quality--
      fit()
    }
  }

  // ---------------------------------------------------------------- state for the controls

  let sent = ''
  function publish(): void {
    const s: UiState = {
      tool: world.tool, auto: world.auto, paused: world.paused, slider, gravity: direction(), rotating: world.rotating, touched,
      level: world.chaos.level,
    }
    const key = JSON.stringify(s)
    if (key === sent) return
    sent = key
    opt.onState(s)
  }
  function direction(): GravityDir {
    for (const [k, [x, y]] of Object.entries(DIRS)) if (Math.abs(world.gx - x) + Math.abs(world.gy - y) < 0.02) return k as GravityDir
    return 'tilted'
  }

  let needle = NaN
  function paintHud(): void {
    const c = world.chaos
    hud.meter.style.transform = `scaleX(${(c.meter / 100).toFixed(3)})`
    if (c.score !== scoreShown) {
      scoreShown = c.score
      hud.score.textContent = c.score.toLocaleString('en-US')
    }
    if (c.score > best) best = c.score
    if (best !== bestShown) {
      bestShown = best
      hud.best.textContent = best.toLocaleString('en-US')
    }
    const m = c.multiplier
    hud.combo.textContent = c.combo > 1 ? `${c.combo} hits${m > 1 ? ` ×${m}` : ''}` : ''
    if (world.angle !== needle) {
      needle = world.angle
      for (const n of hud.needles()) (n as HTMLElement).style.transform = `rotate(${needle - Math.PI / 2}rad)`
    }
  }

  // ---------------------------------------------------------------- speech bubbles

  type Bubble = { el: HTMLElement; tail: HTMLElement; id: number; text: string; slot: number }
  const pool: Bubble[] = Array.from({ length: 6 }, () => {
    const el = document.createElement('div')
    el.className = 'bubble'
    const text = document.createElement('span')
    const tail = document.createElement('i')
    el.append(text, tail)
    bubbles.append(el)
    return { el, tail, id: 0, text: '', slot: -1 }
  })
  const ruler = document.createElement('canvas').getContext('2d')
  const sizes = new Map<string, [number, number]>()
  function sizeOf(s: string): [number, number] {
    let z = sizes.get(s)
    if (!z) {
      if (ruler) ruler.font = '600 12.5px "Inter Variable", system-ui, sans-serif'
      const lines = s.split('\n')
      const w = Math.max(...lines.map((l) => ruler?.measureText(l).width ?? l.length * 7))
      sizes.set(s, (z = [Math.ceil(w) + 21, lines.length * 16 + 11]))
    }
    return z
  }
  function speech(): void {
    const max = view.w < 600 ? 3 : 6
    const items: BubbleBox[] = []
    const who = new Map<number, Body>()
    for (const b of world.bodies) {
      if (b.sayT <= 0 || !b.say || b.sink > 0.1) continue
      // Leave the title and meter readable.
      if (b.x * view.zoom < 310 && b.y * view.zoom < 150 && view.w >= 600) continue
      const [w, h] = sizeOf(b.say)
      const old = pool.find((p) => p.id === b.id)
      items.push({
        id: b.id, ax: b.x * view.zoom, ay: b.y * view.zoom, w, h, lift: b.r * view.zoom + 9, prio: b.sayP + (old ? 5 : 0),
        slot: old ? old.slot : -1,
      })
      who.set(b.id, b)
    }
    const placed = layoutBubbles(items, view.w, view.w < 600 ? 96 : 60, view.ground, max)
    for (const p of pool) {
      if (p.id && !placed.some((q) => q.id === p.id)) {
        p.id = 0
        p.el.style.opacity = '0'
      }
    }
    for (const q of placed) {
      const b = who.get(q.id)!
      let p = pool.find((o) => o.id === q.id)
      if (!p) {
        p = pool.find((o) => o.id === 0)
        if (!p) continue
        p.id = q.id
        p.text = ''
      }
      if (p.text !== b.say) {
        p.text = b.say
        p.el.firstElementChild!.textContent = b.say
        p.el.style.width = `${sizeOf(b.say)[0]}px`
      }
      p.slot = q.slot
      p.el.style.opacity = String(clamp(Math.min(b.sayT * 3, (2.35 - b.sayT) * 9), 0, 1))
      p.el.style.transform = `translate3d(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px,0)`
      p.tail.style.transform = `translateX(${q.tail.toFixed(1)}px)`
    }
  }

  // ---------------------------------------------------------------- opening act

  // Until someone touches the planet, small events keep it lively.
  let demoT = 0
  let demoN = 0
  function demo(dt: number): void {
    if (touched || world.paused || calm.matches) return
    demoT += dt
    if (demoT < (demoN ? 5.2 : 0.7)) return
    demoT = 0
    const { r, b } = world.bounds
    switch (demoN++ % 5) {
      case 0: world.addHole(r * 0.36, b * 0.42, 0.6, false); break
      case 1: world.addTornado(r * 0.7, b * 0.6, 0.7, false); break
      case 2: world.strike(r * 0.4, b * 0.9); break
      case 3: world.addWave(true, 0.7, false); break
      case 4: world.addSun(r * 0.55, b * 0.45, 0.5, false); break
    }
  }

  // ---------------------------------------------------------------- frame loop

  let raf = 0
  let last = 0
  let clock = 0
  let hudT = 0
  let lx = 0
  let ly = 0
  let saved = best

  function frame(now: number): void {
    raf = requestAnimationFrame(frame)
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60
    last = now
    clock += dt
    demo(dt)
    if (!covered) {
      const k = world.advance(dt)
      scene.build(k)
      if (!calm.matches) {
        const p = world.pointer
        const e = 1 - Math.exp(-dt * 2.5)
        lx += ((p.over ? (p.x / world.width) * 2 - 1 : Math.sin(clock * 0.07) * 0.6) - lx) * e
        ly += ((p.over ? 1 - (p.y / world.height) * 2 : 0) - ly) * e
      }
      const s = calm.matches ? 0 : world.trauma * world.trauma * 11
      renderer?.draw({
        world, back, front, k, t: clock,
        sx: s * Math.sin(clock * 61) * Math.cos(clock * 17), sy: s * Math.sin(clock * 53 + 1.3) * Math.cos(clock * 23),
        flash: world.flash * (calm.matches ? 0.25 : 1), lx, ly,
      })
      speech()
      adapt(dt)
    }
    hudT += dt
    if (hudT > 0.09) {
      hudT = 0
      paintHud()
      publish()
    }
  }
  function start(): void {
    if (raf || document.hidden) return
    last = 0
    raf = requestAnimationFrame(frame)
  }
  function stop(): void {
    cancelAnimationFrame(raf)
    raf = 0
    if (best > saved) writeBest((saved = best))
  }

  // ---------------------------------------------------------------- input

  let active = -1
  function at(e: PointerEvent): [number, number] {
    const r = canvas.getBoundingClientRect()
    return [
      clamp((e.clientX - r.left) / view.zoom, 0, world.width), clamp((e.clientY - r.top) / view.zoom, 0, world.height),
    ]
  }
  function touch(): void {
    touched = true
    publish()
  }
  function release(): void {
    active = -1
    world.pointerUp()
    world.rotDir = 0
    keys.clear()
  }

  function listen(c: HTMLCanvasElement): void {
    // A press must not leave a focus ring round the whole stage. Tab still focuses it.
    c.addEventListener('mousedown', (e) => {
      e.preventDefault()
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    })
    c.addEventListener('pointerdown', (e) => {
      if (active !== -1 || (e.pointerType === 'mouse' && e.button !== 0)) return
      active = e.pointerId
      try {
        c.setPointerCapture(e.pointerId)
      } catch {
        // The pointer may already be gone; the release handlers still run.
      }
      if (world.paused) api.setPaused(false)
      touch()
      world.pointerDown(...at(e))
    })
    c.addEventListener('pointermove', (e) => {
      if (active !== -1 && e.pointerId !== active) return
      world.pointerMove(...at(e))
    })
    const up = (e: PointerEvent) => {
      if (e.pointerId !== active) return
      active = -1
      world.pointerUp()
      if (e.pointerType !== 'mouse') world.pointer.over = false
    }
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up)
    c.addEventListener('lostpointercapture', up)
    c.addEventListener('pointerleave', () => {
      if (active === -1) world.pointer.over = false
    })
    c.addEventListener('contextmenu', (e) => e.preventDefault())
    c.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      renderer = null
    })
    c.addEventListener('webglcontextrestored', () => {
      mount()
      fit()
    })
  }

  const keys = new Set<string>()
  const ARROWS: Record<string, GravityDir> = { ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' }
  function keydown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || covered || e.defaultPrevented) return
    const el = e.target instanceof HTMLElement ? e.target : null
    const range = el instanceof HTMLInputElement && el.type === 'range'
    if (el && !range && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
    if (ARROWS[k]) {
      // A focused slider keeps its own arrow keys.
      if (range) return
      e.preventDefault()
      if (!e.repeat) api.setGravity(ARROWS[k] as Exclude<GravityDir, 'tilted'>)
      return
    }
    if (e.repeat) {
      if (k === ' ' && el === canvas) e.preventDefault()
      return
    }
    const n = Number(k)
    if (k !== ' ' && n >= 1 && n <= TOOLS.length) api.setTool(TOOLS[n - 1])
    else if (k === 'a') api.toggleAuto()
    else if (k === 't' || k === 'r') {
      keys.add(k)
      api.rotate(k === 't' ? -1 : 1)
    } else if (k === 'p' || (k === ' ' && el?.tagName !== 'BUTTON')) {
      e.preventDefault()
      api.setPaused(!world.paused)
    } else if (k === '?' || k === 'h') opt.onHelp()
    else if (k === 'Enter' && el === canvas && active === -1) {
      active = -2
      if (world.paused) api.setPaused(false)
      touch()
      const p = world.pointer
      const { r, b } = world.bounds
      if (p.over) world.pointerDown(p.x, p.y)
      else world.pointerDown(r * (0.15 + Math.random() * 0.7), b * (0.3 + Math.random() * 0.5))
    }
  }
  function keyup(e: KeyboardEvent): void {
    const k = e.key.toLowerCase()
    if (keys.delete(k)) api.rotate(keys.has('t') ? -1 : keys.has('r') ? 1 : 0)
    if (k === 'enter' && active === -2) {
      active = -1
      world.pointerUp()
      world.pointer.over = false
    }
  }
  function visibility(): void {
    if (document.hidden) {
      release()
      stop()
    } else start()
  }

  const api = {
    setTool(t: Tool) {
      active = -1
      world.setTool(t)
      publish()
    },
    toggleAuto() {
      world.auto = !world.auto
      if (world.auto && world.paused) world.paused = false
      touch()
    },
    setPaused(p: boolean) {
      world.paused = p
      publish()
    },
    setSlider(v: number) {
      slider = v
      world.speed = speedOf(v)
      publish()
    },
    setGravity(d: Exclude<GravityDir, 'tilted'>) {
      if (world.paused) world.paused = false
      world.setGravity(...DIRS[d])
      touch()
    },
    rotate(d: number) {
      if (d && world.paused) world.paused = false
      world.rotDir = d
      if (d) touched = true
      publish()
    },
    reset() {
      active = -1
      world.reset()
      world.paused = false
      touch()
      if (best > saved) writeBest((saved = best))
    },
    /** Freezes everything while a dialog is open on top. */
    cover(c: boolean) {
      covered = c
      if (c) release()
    },
    destroy() {
      stop()
      ro.disconnect()
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', release)
      document.removeEventListener('visibilitychange', visibility)
      renderer?.destroy()
      canvas.remove()
      bubbles.replaceChildren()
    },
    /** For development and browser checks only. */
    debug: { world, info: () => ({ quality, kind: renderer?.kind, view, sprites: back.n + front.n }), pin: (q: number) => { quality = q; settled = true; fit() } },
  }

  mount()
  fit()
  let w0 = view.w
  let h0 = view.h
  let g0 = view.ground
  const ro = new ResizeObserver(() => {
    const m = measure()
    if (m.w === w0 && m.h === h0 && m.ground === g0) return
    w0 = m.w
    h0 = m.h
    g0 = m.ground
    fit()
  })
  ro.observe(stage)
  ro.observe(dock)
  window.addEventListener('keydown', keydown)
  window.addEventListener('keyup', keyup)
  window.addEventListener('blur', release)
  document.addEventListener('visibilitychange', visibility)
  publish()
  start()
  return api
}
