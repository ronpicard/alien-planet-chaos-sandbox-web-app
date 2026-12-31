import { DT } from '../sim/config'
import { COLS, fromEdge, type Water } from '../sim/water'
import type { World } from '../sim/world'
import type { Atlas } from './atlas'
import { MAX_SPRITES, STRIDE, type Batch } from './batch'
import { bakeLens, LUT, SHADOW } from './lens'
import { noisePixels, NOISE_SIZE } from './noise'
import { LAYER_TOP, paintCity, paintFar, paintFlora, paintGround, type View } from './scenery'
import * as S from './shaders'
import type { Frame, Renderer } from './view'

type GL = WebGL2RenderingContext
type Prog = { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }
type Target = { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }

const LIGHTS = 64
const WSTRIDE = 6

/** WebGL2 renderer: lit sprites, screen-space lensing, water, bloom. Returns null when unsupported. */
export function createGL(canvas: HTMLCanvasElement, atlas: Atlas): Renderer | null {
  const ctx = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' })
  if (!ctx) return null
  try {
    return new GLRenderer(ctx, canvas, atlas)
  } catch (e) {
    console.warn('WebGL2 setup failed, using the 2D renderer.', e)
    return null
  }
}

class GLRenderer implements Renderer {
  readonly kind = 'webgl2'
  private readonly gl: GL
  private readonly canvas: HTMLCanvasElement
  private readonly hdr: boolean
  private readonly progs: Record<'sky' | 'back' | 'sprite' | 'light' | 'lens' | 'water' | 'fx' | 'tor' | 'down' | 'up' | 'final', Prog>
  private readonly texAtlas: WebGLTexture
  private readonly texNoise: WebGLTexture
  private readonly texHits: WebGLTexture
  private readonly texBend: WebGLTexture
  private layers: WebGLTexture[] = []
  private sky: Target | null = null
  private light: Target | null = null
  private a: Target | null = null
  private b: Target | null = null
  private bloom: Target[] = []
  private readonly empty: WebGLVertexArrayObject
  private readonly spriteVao: WebGLVertexArrayObject
  private readonly spriteBuf: WebGLBuffer
  private readonly lightVao: WebGLVertexArrayObject
  private readonly lightBuf: WebGLBuffer
  private readonly lightData = new Float32Array(LIGHTS * 6)
  private readonly waterVao: WebGLVertexArrayObject
  private readonly waterBuf: WebGLBuffer
  private readonly waterData = new Float32Array((COLS + 2) * 2 * WSTRIDE)
  private readonly prevH = [0, 1, 2, 3].map(() => new Float32Array(COLS))
  private readonly curH = [0, 1, 2, 3].map(() => new Float32Array(COLS))
  private waterAt = -1
  private readonly holeU = new Float32Array(12)
  private readonly holeB = new Float32Array(12)
  private readonly ripU = new Float32Array(24)
  private view: View = { w: 1, h: 1, zoom: 1, ground: 1, scale: 1 }
  private W = 1
  private H = 1
  private dpr = 1
  private quality = 2

  constructor(gl: GL, canvas: HTMLCanvasElement, atlas: Atlas) {
    this.gl = gl
    this.canvas = canvas
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'))
    const make = (vs: string, fs: string) => program(gl, vs, fs)
    this.progs = {
      sky: make(S.FULL_VS, S.SKY_FS),
      back: make(S.FULL_VS, S.BACK_FS),
      sprite: make(S.SPRITE_VS, S.SPRITE_FS),
      light: make(S.LIGHT_VS, S.LIGHT_FS),
      lens: make(S.FULL_VS, S.LENS_FS),
      water: make(S.WATER_VS, S.WATER_FS),
      fx: make(S.FX_VS, S.FX_FS),
      tor: make(S.TOR_VS, S.TOR_FS),
      down: make(S.FULL_VS, S.DOWN_FS),
      up: make(S.FULL_VS, S.UP_FS),
      final: make(S.FULL_VS, S.FINAL_FS),
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    this.texAtlas = this.upload(atlas.canvas, true)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    this.texNoise = this.tex(gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NOISE_SIZE, NOISE_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePixels())
    gl.generateMipmap(gl.TEXTURE_2D)
    const lens = bakeLens()
    this.texHits = this.tex(gl.LINEAR, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, LUT, LUT, 0, gl.RGBA, gl.FLOAT, lens.hits)
    this.texBend = this.tex(gl.LINEAR, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, LUT, LUT, 0, gl.RGBA, gl.FLOAT, lens.bend)

    this.empty = gl.createVertexArray()
    this.spriteBuf = gl.createBuffer()
    this.spriteVao = this.vao(this.spriteBuf, MAX_SPRITES * STRIDE * 4, STRIDE, [2, 4, 4, 4, 4], 1)
    this.lightBuf = gl.createBuffer()
    this.lightVao = this.vao(this.lightBuf, this.lightData.byteLength, 6, [3, 3], 1)
    this.waterBuf = gl.createBuffer()
    this.waterVao = this.vao(this.waterBuf, this.waterData.byteLength, WSTRIDE, [2, 4], 0)
  }

  // ---------------------------------------------------------------- resources

  private vao(buf: WebGLBuffer, bytes: number, stride: number, sizes: number[], divisor: number): WebGLVertexArrayObject {
    const { gl } = this
    const v = gl.createVertexArray()
    gl.bindVertexArray(v)
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW)
    let at = 0
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, at * 4)
      gl.vertexAttribDivisor(i, divisor)
      at += n
    })
    gl.bindVertexArray(null)
    return v
  }

  private tex(min: number, wrap: number): WebGLTexture {
    const { gl } = this
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
    return t
  }

  private upload(c: HTMLCanvasElement, mips: boolean): WebGLTexture {
    const { gl } = this
    const t = this.tex(mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c)
    if (mips) gl.generateMipmap(gl.TEXTURE_2D)
    return t
  }

  private target(old: Target | null | undefined, w: number, h: number): Target {
    const { gl } = this
    w = Math.max(2, Math.round(w))
    h = Math.max(2, Math.round(h))
    if (old && old.w === w && old.h === h) return old
    if (old) this.drop(old)
    const tex = this.tex(gl.LINEAR, gl.CLAMP_TO_EDGE)
    if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    const fb = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    return { fb, tex, w, h }
  }

  private drop(t: Target | null): void {
    if (!t) return
    this.gl.deleteFramebuffer(t.fb)
    this.gl.deleteTexture(t.tex)
  }

  setQuality(q: number): void {
    if (q === this.quality) return
    this.quality = q
    this.targets()
  }

  resize(view: View, dpr: number): void {
    const { gl } = this
    this.view = view
    this.dpr = dpr
    this.W = Math.max(2, Math.round(view.w * dpr))
    this.H = Math.max(2, Math.round(view.h * dpr))
    if (this.canvas.width !== this.W) this.canvas.width = this.W
    if (this.canvas.height !== this.H) this.canvas.height = this.H
    this.targets()
    for (const t of this.layers) gl.deleteTexture(t)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    this.layers = [paintFar, paintCity, paintFlora, paintGround].map((f) => {
      const c = f(view)
      const t = this.upload(c, false)
      c.width = c.height = 0
      return t
    })
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    this.sky = this.target(this.sky, this.W, this.H)
    this.into(this.sky)
    gl.disable(gl.BLEND)
    const p = this.use('sky')
    gl.uniform2f(p.u('uSize'), this.W, this.H)
    gl.uniform1f(p.u('uGround'), view.ground / view.h)
    this.full()
  }

  private targets(): void {
    const { W, H } = this
    this.a = this.target(this.a, W, H)
    this.b = this.target(this.b, W, H)
    this.light = this.target(this.light, W / 8, H / 8)
    const first = this.quality > 1 ? 2 : 4
    const n = this.quality > 0 ? 5 : 4
    for (let i = n; i < this.bloom.length; i++) this.drop(this.bloom[i])
    this.bloom.length = Math.min(this.bloom.length, n)
    for (let i = 0; i < n; i++) this.bloom[i] = this.target(this.bloom[i], W / (first << i), H / (first << i))
  }

  // ---------------------------------------------------------------- drawing helpers

  private into(t: Target | null): void {
    const { gl } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null)
    gl.viewport(0, 0, t ? t.w : this.W, t ? t.h : this.H)
  }
  private use(n: keyof GLRenderer['progs']): Prog {
    const p = this.progs[n]
    this.gl.useProgram(p.p)
    return p
  }
  private bind(p: Prog, unit: number, name: string, t: WebGLTexture): void {
    const { gl } = this
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.uniform1i(p.u(name), unit)
  }
  private full(): void {
    const { gl } = this
    gl.bindVertexArray(this.empty)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  private camera(p: Prog): void {
    const { zoom, w, h } = this.view
    this.gl.uniform4f(p.u('uView'), (2 * zoom) / w, (-2 * zoom) / h, -1, 1)
  }

  // ---------------------------------------------------------------- the frame

  draw(f: Frame): void {
    const { gl, view, W, H } = this
    const { a, b, light, sky } = this
    if (!a || !b || !light || !sky || gl.isContextLost()) return
    const w = f.world
    const time = w.time + (f.k - 1) * DT
    const px = view.zoom * this.dpr

    // 1. Light map
    this.into(light)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    const n = Math.min(LIGHTS, w.lights.length)
    if (n) {
      const p = this.use('light')
      this.camera(p)
      for (let i = 0; i < n; i++) {
        const l = w.lights[i]
        this.lightData.set([l.x, l.y, l.r, l.cr, l.cg, l.cb], i * 6)
      }
      gl.bindVertexArray(this.lightVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lightBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lightData, 0, n * 6)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n)
    }

    // 2. Backdrop
    this.into(a)
    gl.disable(gl.BLEND)
    {
      const p = this.use('back')
      this.bind(p, 0, 'uSky', sky.tex)
      this.bind(p, 1, 'uLight', light.tex)
      this.bind(p, 2, 'uNoise', this.texNoise)
      this.bind(p, 3, 'uL1', this.layers[0])
      this.bind(p, 4, 'uL2', this.layers[1])
      this.bind(p, 5, 'uL3', this.layers[2])
      this.bind(p, 6, 'uGroundT', this.layers[3])
      gl.uniform2f(p.u('uSize'), W, H)
      gl.uniform2f(p.u('uPar'), f.lx, f.ly)
      gl.uniform1f(p.u('uGround'), view.ground / view.h)
      gl.uniform1f(p.u('uTop'), LAYER_TOP)
      gl.uniform1f(p.u('uTime'), f.t)
      gl.uniform1f(p.u('uChaos'), w.chaos.meter / 100)
      gl.uniform1f(p.u('uFlash'), f.flash)
      this.full()
    }

    // 3. Suns, then everything solid
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    if (w.suns.length) {
      const p = this.use('fx')
      this.camera(p)
      this.bind(p, 2, 'uNoise', this.texNoise)
      gl.uniform1i(p.u('uKind'), 0)
      gl.uniform1f(p.u('uTime'), time)
      gl.uniform1f(p.u('uExt'), 3.4)
      gl.bindVertexArray(this.empty)
      for (const s of w.suns) {
        gl.uniform3f(p.u('uAt'), s.px + (s.x - s.px) * f.k, s.py + (s.y - s.py) * f.k, s.r)
        gl.uniform1f(p.u('uGain'), 1)
        gl.uniform1f(p.u('uSeed'), (s.id * 0.37) % 1)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
    }
    this.funnels(f, false)
    this.sprites(f.back, f)
    this.funnels(f, true)

    // 4. Bend space
    this.into(b)
    gl.disable(gl.BLEND)
    {
      const p = this.use('lens')
      let holes = 0
      for (const h of w.holes) {
        const g = h.white < 0 ? 1 : Math.max(0, 1 - h.white * 5)
        if (holes >= 3 || h.r < 2 || g <= 0) continue
        const o = holes++ * 4
        this.holeU[o] = (h.px + (h.x - h.px) * f.k) * px
        this.holeU[o + 1] = H - (h.py + (h.y - h.py) * f.k) * px
        this.holeU[o + 2] = (h.r * px) / SHADOW
        this.holeU[o + 3] = g
        this.holeB[o] = 0.42 * Math.sin(h.id * 2.4 + 0.9) + 0.12 * Math.sin(time * 0.5 + h.id)
        this.holeB[o + 1] = h.id * 1.7
      }
      let rips = 0
      for (const r of w.ripples) {
        const o = rips++ * 4
        const fade = 1 - r.age / r.life
        this.ripU[o] = r.x * px
        this.ripU[o + 1] = H - r.y * px
        this.ripU[o + 2] = r.r * px
        this.ripU[o + 3] = r.amp * fade * fade * Math.min(1, r.r / 40) * px * 0.9
      }
      this.bind(p, 0, 'uScene', a.tex)
      this.bind(p, 1, 'uHits', this.texHits)
      this.bind(p, 2, 'uNoise', this.texNoise)
      this.bind(p, 3, 'uBend', this.texBend)
      gl.uniform2f(p.u('uSize'), W, H)
      gl.uniform1f(p.u('uTime'), time)
      gl.uniform1i(p.u('uHoles'), holes)
      gl.uniform1i(p.u('uRips'), rips)
      gl.uniform4fv(p.u('uHole'), this.holeU)
      gl.uniform4fv(p.u('uHoleB'), this.holeB)
      gl.uniform4fv(p.u('uRip'), this.ripU)
      this.full()
    }

    // 5. Water, white holes, and what flies in front
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    this.water(w, f.k, a, light, time)
    for (const h of w.holes) {
      if (h.white < 0) continue
      const p = this.use('fx')
      this.camera(p)
      this.bind(p, 2, 'uNoise', this.texNoise)
      gl.uniform1i(p.u('uKind'), 1)
      gl.uniform1f(p.u('uTime'), time)
      gl.uniform1f(p.u('uExt'), 3.4)
      gl.uniform3f(p.u('uAt'), h.x, h.y, Math.max(26, h.r) * 1.25)
      // Rises and falls smoothly: a glow, not a flash.
      gl.uniform1f(p.u('uGain'), Math.pow(Math.sin(Math.min(1, h.white) * Math.PI), 0.7) * 0.95)
      gl.bindVertexArray(this.empty)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    this.sprites(f.front, f)

    // 6. Bloom
    gl.disable(gl.BLEND)
    let from = b
    {
      const p = this.use('down')
      this.bloom.forEach((t, i) => {
        this.into(t)
        this.bind(p, 0, 'uTex', from.tex)
        gl.uniform2f(p.u('uPx'), (i ? 1 : 1.5) / from.w, (i ? 1 : 1.5) / from.h)
        gl.uniform1f(p.u('uCut'), i ? 0 : 0.9)
        this.full()
        from = t
      })
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    {
      const p = this.use('up')
      for (let i = this.bloom.length - 1; i > 0; i--) {
        const s = this.bloom[i]
        this.into(this.bloom[i - 1])
        this.bind(p, 0, 'uTex', s.tex)
        gl.uniform2f(p.u('uPx'), 0.5 / s.w, 0.5 / s.h)
        gl.uniform1f(p.u('uGain'), 0.92)
        this.full()
      }
    }

    // 7. To the screen
    this.into(null)
    gl.disable(gl.BLEND)
    {
      const p = this.use('final')
      this.bind(p, 0, 'uScene', b.tex)
      this.bind(p, 1, 'uBloom', this.bloom[0].tex)
      gl.uniform2f(p.u('uGrav'), w.gx, w.gy)
      const m = Math.max(Math.abs(f.sx) / view.w, Math.abs(f.sy) / view.h)
      gl.uniform3f(p.u('uShake'), f.sx / view.w, f.sy / view.h, 1 - 2 * m)
      gl.uniform1f(p.u('uTime'), f.t)
      gl.uniform1f(p.u('uFlash'), f.flash)
      gl.uniform1f(p.u('uAberr'), this.quality > 1 ? Math.min(1, Math.hypot(f.sx, f.sy) / 20) : 0)
      this.full()
    }
  }

  private funnels(f: Frame, front: boolean): void {
    const { gl } = this
    if (!f.world.tornadoes.length || !this.light) return
    const p = this.use('tor')
    this.camera(p)
    this.bind(p, 1, 'uLight', this.light.tex)
    this.bind(p, 2, 'uNoise', this.texNoise)
    gl.uniform1f(p.u('uFront'), front ? 1 : 0)
    gl.bindVertexArray(this.empty)
    for (const t of f.world.tornadoes) {
      gl.uniform4f(p.u('uAxis'), t.x, t.y, t.ux, t.uy)
      gl.uniform4f(p.u('uDim'), t.len, t.width, t.phase + (f.k - 1) * DT * 7.5, 1.25)
      gl.uniform1f(p.u('uGain'), Math.min(1, t.strength))
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 50)
    }
  }

  private sprites(batch: Batch, f: Frame): void {
    if (!batch.n || !this.light) return
    const { gl } = this
    const p = this.use('sprite')
    this.camera(p)
    this.bind(p, 0, 'uAtlas', this.texAtlas)
    this.bind(p, 1, 'uLight', this.light.tex)
    this.bind(p, 2, 'uNoise', this.texNoise)
    const e = 1 + f.flash * 0.5
    gl.uniform3f(p.u('uAmbient'), 0.74 * e, 0.66 * e, 0.84 * e)
    gl.uniform1f(p.u('uRim'), this.quality > 1 ? 2.4 * this.dpr : 0)
    gl.bindVertexArray(this.spriteVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf)
    // Orphan first so the driver never waits for the previous draw.
    gl.bufferData(gl.ARRAY_BUFFER, MAX_SPRITES * STRIDE * 4, gl.DYNAMIC_DRAW)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data, 0, batch.n * STRIDE)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.n)
  }

  private water(w: World, k: number, scene: Target, light: Target, time: number): void {
    const steps = Math.round((w.time - this.waterAt) / DT)
    if (steps !== 0) {
      for (let e = 0; e < 4; e++) {
        const cur = this.curH[e]
        const prev = this.prevH[e]
        const h = w.water[e].h
        for (let i = 0; i < COLS; i++) {
          // Estimate the state one step back when several steps ran since the last frame.
          prev[i] = steps > 0 && steps < 12 ? h[i] - (h[i] - cur[i]) / steps : h[i]
          cur[i] = h[i]
        }
      }
      this.waterAt = w.time
    }
    const { gl } = this
    let ready = false
    for (const q of w.water) {
      if (!q.active || q.peak < 0.6) continue
      const p = this.use('water')
      if (!ready) {
        this.camera(p)
        this.bind(p, 0, 'uScene', scene.tex)
        this.bind(p, 1, 'uLight', light.tex)
        this.bind(p, 2, 'uNoise', this.texNoise)
        gl.uniform1f(p.u('uTime'), time)
        gl.uniform1f(p.u('uPx'), 1 / (this.view.zoom * this.dpr))
        ready = true
      }
      const verts = this.waterMesh(w, q, k, time)
      gl.bindVertexArray(this.waterVao)
      gl.bindBuffer(gl.ARRAY_BUFFER, this.waterBuf)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.waterData, 0, verts * WSTRIDE)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, verts)
    }
  }

  private waterMesh(w: World, q: Water, k: number, t: number): number {
    const v = this.waterData
    const cur = this.curH[q.edge]
    const prev = this.prevH[q.edge]
    let o = 0
    for (let c = -1; c <= COLS; c++) {
      const i = Math.max(0, Math.min(COLS - 1, c))
      const at = (j: number) => prev[j] + (cur[j] - prev[j]) * k
      let h = at(Math.max(0, i - 1)) * 0.25 + at(i) * 0.5 + at(Math.min(COLS - 1, i + 1)) * 0.25
      const s = c < 0 ? 0 : c >= COLS ? q.length : (c + 0.5) * q.dx
      const live = Math.min(1, h / 18) * (1 - Math.min(1, q.ice[i] * 2))
      h += live * (Math.sin(s * 0.043 + t * 2.3) * 1.5 + Math.sin(s * 0.101 - t * 3.7) * 0.9)
      // Fast water leans forward, so a breaking front hangs over its own foot.
      const lean = c < 0 || c >= COLS ? 0 : (q.u[i] + q.u[i + 1]) * 0.5 * 0.1 * Math.min(1, h / 80)
      const top = Math.max(0, Math.min(q.length, s + lean))
      const [x0, y0] = fromEdge(q.edge, w.bounds, top, Math.max(0, h))
      const [x1, y1] = fromEdge(q.edge, w.bounds, s, -3)
      v[o++] = x0
      v[o++] = y0
      v[o++] = 0
      v[o++] = 0
      v[o++] = q.foam[i]
      v[o++] = q.ice[i]
      v[o++] = x1
      v[o++] = y1
      v[o++] = Math.max(0, h)
      v[o++] = 1
      v[o++] = q.foam[i] * 0.4
      v[o++] = q.ice[i]
    }
    return o / WSTRIDE
  }

  destroy(): void {
    // Free the big allocations now; the context itself goes with the canvas.
    for (const t of [this.a, this.b, this.sky, this.light, ...this.bloom]) this.drop(t)
    for (const t of [...this.layers, this.texAtlas, this.texNoise, this.texHits, this.texBend]) this.gl.deleteTexture(t)
    this.a = this.b = this.sky = this.light = null
    this.bloom = []
  }
}

function program(gl: GL, vs: string, fs: string): Prog {
  const p = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)
    if (!s) throw new Error('Context lost')
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'Shader error')
    gl.attachShader(p, s)
    gl.deleteShader(s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? 'Link error')
  const cache = new Map<string, WebGLUniformLocation | null>()
  return {
    p,
    u: (n) => {
      let l = cache.get(n)
      if (l === undefined) cache.set(n, (l = gl.getUniformLocation(p, n)))
      return l
    },
  }
}
