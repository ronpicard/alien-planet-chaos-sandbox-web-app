import { DT, MAX_SPEED, SPEC } from './config'
import type { Body, Bounds } from './types'

/**
 * Impulse solver for oriented boxes and circles, after Erin Catto's Box2D Lite.
 * World edges are static planes. Contacts live in a reusable pool.
 */
type Contact = {
  a: Body
  b: Body | null
  nx: number
  ny: number
  x: number
  y: number
  pen: number
  mn: number
  mt: number
  bias: number
  rest: number
  /** Closing speed before the solve. */
  vin: number
  fr: number
  pn: number
  pt: number
  key: number
}

const ITER = 7
const SLOP = 0.6
const BETA = 0.2

const pool: Contact[] = []
let count = 0

// Last step's impulses, keyed by contact, so stacks start each step nearly solved (warm starting).
const SLOTS = 8192
const keys = new Int32Array(SLOTS)
const memN = new Float32Array(SLOTS)
const memT = new Float32Array(SLOTS)

/** Drop remembered impulses, for a new or reset world. */
export function forgetContacts(): void {
  keys.fill(0)
}

function remember(): void {
  keys.fill(0)
  for (let i = 0; i < count; i++) {
    const c = pool[i]
    if (c.pn <= 0) continue
    const s = c.key & (SLOTS - 1)
    keys[s] = c.key
    memN[s] = c.pn
    memT[s] = c.pt
  }
}

function add(a: Body, b: Body | null, nx: number, ny: number, x: number, y: number, pen: number, feature = 0): void {
  let c = pool[count]
  if (!c) {
    c = { a, b, nx, ny, x, y, pen, mn: 0, mt: 0, bias: 0, rest: 0, vin: 0, fr: 0, pn: 0, pt: 0, key: 0 }
    pool[count] = c
  }
  count++
  c.a = a
  c.b = b
  c.nx = nx
  c.ny = ny
  c.x = x
  c.y = y
  c.pen = pen
  let k = Math.imul(a.id, 73856093) ^ Math.imul(b ? b.id : 0, 19349663) ^ Math.imul(feature + 1, 83492791)
  k ^= k >>> 15
  if (k === 0) k = 1
  c.key = k
  const s = k & (SLOTS - 1)
  const hit = keys[s] === k
  c.pn = hit ? memN[s] : 0
  c.pt = hit ? memT[s] : 0
}

function edges(o: Body, w: Bounds): void {
  const slack = o.r + 2
  if (o.x - slack > w.l && o.x + slack < w.r && o.y - slack > w.t && o.y + slack < w.b) return
  if (o.round) {
    if (o.y + o.r > w.b) add(o, null, 0, 1, o.x, w.b, o.y + o.r - w.b)
    if (o.y - o.r < w.t) add(o, null, 0, -1, o.x, w.t, w.t - o.y + o.r)
    if (o.x - o.r < w.l) add(o, null, -1, 0, w.l, o.y, w.l - o.x + o.r)
    if (o.x + o.r > w.r) add(o, null, 1, 0, w.r, o.y, o.x + o.r - w.r)
    return
  }
  const c = Math.cos(o.ang)
  const s = Math.sin(o.ang)
  for (let i = 0; i < 4; i++) {
    const lx = i === 0 || i === 3 ? -o.hw : o.hw
    const ly = i < 2 ? -o.hh : o.hh
    const x = o.x + lx * c - ly * s
    const y = o.y + lx * s + ly * c
    if (y > w.b) add(o, null, 0, 1, x, y, y - w.b, i * 4 + 0)
    if (y < w.t) add(o, null, 0, -1, x, y, w.t - y, i * 4 + 1)
    if (x < w.l) add(o, null, -1, 0, x, y, w.l - x, i * 4 + 2)
    if (x > w.r) add(o, null, 1, 0, x, y, x - w.r, i * 4 + 3)
  }
}

function circleCircle(a: Body, b: Body): void {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const d2 = dx * dx + dy * dy
  const R = a.r + b.r
  if (d2 >= R * R) return
  const d = Math.sqrt(d2)
  const nx = d > 1e-6 ? dx / d : 0
  const ny = d > 1e-6 ? dy / d : 1
  add(a, b, nx, ny, a.x + nx * a.r, a.y + ny * a.r, R - d)
}

function boxCircle(a: Body, b: Body): void {
  const c = Math.cos(a.ang)
  const s = Math.sin(a.ang)
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lx = dx * c + dy * s
  const ly = -dx * s + dy * c
  let qx = Math.max(-a.hw, Math.min(a.hw, lx))
  let qy = Math.max(-a.hh, Math.min(a.hh, ly))
  let nx = lx - qx
  let ny = ly - qy
  let d = Math.hypot(nx, ny)
  if (d > b.r) return
  let pen: number
  if (d < 1e-6) {
    // The circle's centre is inside the box: leave through the nearest face.
    const ox = a.hw - Math.abs(lx)
    const oy = a.hh - Math.abs(ly)
    if (ox < oy) {
      nx = lx < 0 ? -1 : 1
      ny = 0
      qx = nx * a.hw
      pen = ox + b.r
    } else {
      nx = 0
      ny = ly < 0 ? -1 : 1
      qy = ny * a.hh
      pen = oy + b.r
    }
    d = 1
  } else {
    pen = b.r - d
    nx /= d
    ny /= d
  }
  add(a, b, nx * c - ny * s, nx * s + ny * c, a.x + qx * c - qy * s, a.y + qx * s + qy * c, pen)
}

// Scratch for the two-point incident edge.
let e0x = 0
let e0y = 0
let e1x = 0
let e1y = 0

function clip(nx: number, ny: number, off: number): boolean {
  const d0 = nx * e0x + ny * e0y - off
  const d1 = nx * e1x + ny * e1y - off
  if (d0 > 0 && d1 > 0) return false
  if (d0 > 0) {
    const t = d0 / (d0 - d1)
    e0x += t * (e1x - e0x)
    e0y += t * (e1y - e0y)
  } else if (d1 > 0) {
    const t = d1 / (d1 - d0)
    e1x += t * (e0x - e1x)
    e1y += t * (e0y - e1y)
  }
  return true
}

function boxBox(a: Body, b: Body): void {
  const ca = Math.cos(a.ang)
  const sa = Math.sin(a.ang)
  const cb = Math.cos(b.ang)
  const sb = Math.sin(b.ang)
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dax = dx * ca + dy * sa
  const day = -dx * sa + dy * ca
  const dbx = dx * cb + dy * sb
  const dby = -dx * sb + dy * cb
  const c00 = Math.abs(ca * cb + sa * sb)
  const c01 = Math.abs(sa * cb - ca * sb)
  const fax = Math.abs(dax) - a.hw - (c00 * b.hw + c01 * b.hh)
  const fay = Math.abs(day) - a.hh - (c01 * b.hw + c00 * b.hh)
  if (fax > 0 || fay > 0) return
  const fbx = Math.abs(dbx) - b.hw - (c00 * a.hw + c01 * a.hh)
  const fby = Math.abs(dby) - b.hh - (c01 * a.hw + c00 * a.hh)
  if (fbx > 0 || fby > 0) return

  let axis = 0
  let sep = fax
  if (fay > 0.95 * sep + 0.01 * a.hh) {
    axis = 1
    sep = fay
  }
  if (fbx > 0.95 * sep + 0.01 * b.hw) {
    axis = 2
    sep = fbx
  }
  if (fby > 0.95 * sep + 0.01 * b.hh) axis = 3

  const ref = axis < 2 ? a : b
  const inc = axis < 2 ? b : a
  const cr = axis < 2 ? ca : cb
  const sr = axis < 2 ? sa : sb
  const ci = axis < 2 ? cb : ca
  const si = axis < 2 ? sb : sa
  const odd = axis & 1
  const proj = axis === 0 ? dax : axis === 1 ? day : axis === 2 ? -dbx : -dby
  const sg = proj > 0 ? 1 : -1
  // Outward normal of the reference face, and its half extents.
  const nx = (odd ? -sr : cr) * sg
  const ny = (odd ? cr : sr) * sg
  const front = ref.x * nx + ref.y * ny + (odd ? ref.hh : ref.hw)
  const sx = odd ? cr : -sr
  const sy = odd ? sr : cr
  const side = ref.x * sx + ref.y * sy
  const ext = odd ? ref.hw : ref.hh

  // Incident edge: the face of the other box most opposed to the normal.
  const lnx = -(nx * ci + ny * si)
  const lny = -(-nx * si + ny * ci)
  let l0x: number
  let l0y: number
  let l1x: number
  let l1y: number
  if (Math.abs(lnx) > Math.abs(lny)) {
    l0x = l1x = lnx > 0 ? inc.hw : -inc.hw
    l0y = -inc.hh
    l1y = inc.hh
  } else {
    l0y = l1y = lny > 0 ? inc.hh : -inc.hh
    l0x = -inc.hw
    l1x = inc.hw
  }
  e0x = inc.x + l0x * ci - l0y * si
  e0y = inc.y + l0x * si + l0y * ci
  e1x = inc.x + l1x * ci - l1y * si
  e1y = inc.y + l1x * si + l1y * ci
  if (!clip(-sx, -sy, ext - side)) return
  if (!clip(sx, sy, ext + side)) return

  const fnx = axis < 2 ? nx : -nx
  const fny = axis < 2 ? ny : -ny
  const s0 = nx * e0x + ny * e0y - front
  const s1 = nx * e1x + ny * e1y - front
  if (s0 <= 0) add(a, b, fnx, fny, e0x, e0y, -s0, 0)
  if (s1 <= 0) add(a, b, fnx, fny, e1x, e1y, -s1, 1)
}

function prepare(c: Contact): void {
  const { a, b, nx, ny } = c
  const rax = c.x - a.x
  const ray = c.y - a.y
  const an = rax * ny - ray * nx
  const at = rax * nx + ray * ny
  let kn = a.invM + a.invI * an * an
  let kt = a.invM + a.invI * at * at
  let rvx = -(a.vx - a.av * ray)
  let rvy = -(a.vy + a.av * rax)
  const sa = SPEC[a.kind]
  let bounce = sa.bounce
  let fr = a.frozen > 0 ? 0.03 : sa.friction
  if (b) {
    const rbx = c.x - b.x
    const rby = c.y - b.y
    const bn = rbx * ny - rby * nx
    const bt = rbx * nx + rby * ny
    kn += b.invM + b.invI * bn * bn
    kt += b.invM + b.invI * bt * bt
    rvx += b.vx - b.av * rby
    rvy += b.vy + b.av * rbx
    const sb = SPEC[b.kind]
    bounce = Math.max(bounce, sb.bounce) * 0.8
    fr = Math.sqrt(fr * (b.frozen > 0 ? 0.03 : sb.friction))
  }
  c.mn = kn > 0 ? 1 / kn : 0
  c.mt = kt > 0 ? 1 / kt : 0
  c.fr = fr
  // Deep overlaps (fresh rubble, a shrunken window) are pushed out gently rather than fired apart.
  c.bias = Math.min(140, (BETA / DT) * Math.max(0, c.pen - SLOP))
  const vn = rvx * nx + rvy * ny
  c.vin = Math.max(0, -vn)
  c.rest = vn < -70 ? -vn * bounce : 0
}

function warm(c: Contact): void {
  if (c.pn === 0) return
  const { a, b, nx, ny } = c
  const ix = nx * c.pn - ny * c.pt
  const iy = ny * c.pn + nx * c.pt
  a.vx -= a.invM * ix
  a.vy -= a.invM * iy
  a.av -= a.invI * ((c.x - a.x) * iy - (c.y - a.y) * ix)
  if (b) {
    b.vx += b.invM * ix
    b.vy += b.invM * iy
    b.av += b.invI * ((c.x - b.x) * iy - (c.y - b.y) * ix)
  }
}

function solve(c: Contact): void {
  const { a, b, nx, ny } = c
  const rax = c.x - a.x
  const ray = c.y - a.y
  let rvx = -(a.vx - a.av * ray)
  let rvy = -(a.vy + a.av * rax)
  let rbx = 0
  let rby = 0
  if (b) {
    rbx = c.x - b.x
    rby = c.y - b.y
    rvx += b.vx - b.av * rby
    rvy += b.vy + b.av * rbx
  }
  const vn = rvx * nx + rvy * ny
  const old = c.pn
  c.pn = Math.max(0, old + c.mn * (Math.max(c.bias, c.rest) - vn))
  const dn = c.pn - old
  const vt = -rvx * ny + rvy * nx
  const lim = c.fr * c.pn
  const oldT = c.pt
  c.pt = Math.max(-lim, Math.min(lim, oldT - c.mt * vt))
  const dt = c.pt - oldT
  const ix = nx * dn - ny * dt
  const iy = ny * dn + nx * dt
  a.vx -= a.invM * ix
  a.vy -= a.invM * iy
  a.av -= a.invI * (rax * iy - ray * ix)
  if (b) {
    b.vx += b.invM * ix
    b.vy += b.invM * iy
    b.av += b.invI * (rbx * iy - rby * ix)
  }
}

export function wake(o: Body): void {
  o.asleep = false
  o.still = 0
}

/** Moves every body one fixed step. Returns how many contacts were solved. */
export function stepPhysics(bodies: Body[], w: Bounds, gx: number, gy: number): number {
  count = 0
  const n = bodies.length
  // Insertion sort along x: nearly sorted from step to step, so this is close to linear.
  for (let i = 1; i < n; i++) {
    const o = bodies[i]
    const k = o.x - o.r
    let j = i - 1
    while (j >= 0 && bodies[j].x - bodies[j].r > k) {
      bodies[j + 1] = bodies[j]
      j--
    }
    bodies[j + 1] = o
  }

  for (let i = 0; i < n; i++) {
    const a = bodies[i]
    if (!a.alive || a.sink > 0) continue
    const sa = SPEC[a.kind]
    const fixedA = a.anchored || a.asleep
    if (!fixedA && a.kind !== 'meteor' && a.kind !== 'cloud') edges(a, w)
    if (!sa.cat && !sa.mask) continue
    const right = a.x + a.r
    for (let j = i + 1; j < n; j++) {
      const b = bodies[j]
      if (b.x - b.r > right) break
      if (!b.alive || b.sink > 0) continue
      const sb = SPEC[b.kind]
      if (!(sa.mask & sb.cat) && !(sb.mask & sa.cat)) continue
      if (fixedA && (b.anchored || b.asleep)) continue
      const dy = b.y - a.y
      const R = a.r + b.r
      if (dy > R || dy < -R) continue
      const before = count
      if (a.round && b.round) circleCircle(a, b)
      else if (a.round) boxCircle(b, a)
      else if (b.round) boxCircle(a, b)
      else boxBox(a, b)
      if (count > before) {
        if (a.asleep && Math.hypot(b.vx, b.vy) + Math.abs(b.av) * b.r > 40) wake(a)
        if (b.asleep && Math.hypot(a.vx, a.vy) + Math.abs(a.av) * a.r > 40) wake(b)
      }
    }
  }

  // Sleeping and anchored bodies act as immovable for this step.
  for (let i = 0; i < n; i++) {
    const o = bodies[i]
    const fixed = o.anchored || o.asleep
    if (fixed) {
      o.vx = o.vy = o.av = 0
      o.invM = o.invI = 0
    } else {
      o.invM = 1 / o.mass
      o.invI = inverseInertia(o)
    }
  }

  for (let i = 0; i < count; i++) prepare(pool[i])
  for (let i = 0; i < count; i++) warm(pool[i])
  for (let k = 0; k < ITER; k++) for (let i = 0; i < count; i++) solve(pool[i])
  remember()

  for (let i = 0; i < count; i++) {
    const c = pool[i]
    // Speed change, measured with real mass so anchored buildings also feel the blow.
    // Capped by what a perfect bounce at this closing speed could deliver,
    // so being squeezed or pushed out of an overlap never counts as a blow.
    const m = c.b ? (c.a.mass * c.b.mass) / (c.a.mass + c.b.mass) : c.a.mass
    const p = Math.min(c.pn, m * c.vin * 2)
    const da = p / c.a.mass
    if (da > c.a.hit) c.a.hit = da
    const down = c.nx * gx + c.ny * gy
    if (down > 0.5) c.a.air = 0
    if (c.b) {
      const db = p / c.b.mass
      if (db > c.b.hit) c.b.hit = db
      if (down < -0.5) c.b.air = 0
    }
  }

  for (let i = 0; i < n; i++) {
    const o = bodies[i]
    if (o.anchored || o.asleep || o.sink > 0) continue
    const sp = Math.hypot(o.vx, o.vy)
    if (sp > MAX_SPEED) {
      o.vx *= MAX_SPEED / sp
      o.vy *= MAX_SPEED / sp
    }
    o.av = Math.max(-16, Math.min(16, o.av))
    o.x += o.vx * DT
    o.y += o.vy * DT
    o.ang += o.av * DT
    if (o.kind !== 'meteor' && o.kind !== 'cloud') {
      const m = Math.min(o.hw, o.hh, o.r) * 0.6
      if (o.x < w.l + m) o.x = w.l + m
      if (o.x > w.r - m) o.x = w.r - m
      if (o.y < w.t + m) o.y = w.t + m
      if (o.y > w.b - m) o.y = w.b - m
    }
    if (sp < 9 && Math.abs(o.av) < 0.12 && o.air < 0.05) {
      o.still += DT
      if (o.still > 0.6 && (o.kind === 'chunk' || o.kind === 'rock' || o.kind === 'orb' || o.kind === 'building')) o.asleep = true
    } else o.still = 0
  }
  return count
}

export function inverseInertia(o: Body): number {
  const i = o.round ? 0.5 * o.mass * o.r * o.r : (o.mass * (o.hw * o.hw + o.hh * o.hh)) / 3
  return 1 / i
}
