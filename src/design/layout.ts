import { projectOnSegment, pointAlong } from '../plan/geometry'
import { detectRooms, signedArea } from '../plan/rooms'
import type { Plan, Point } from '../plan/types'
import type { Style } from './styles'

export type FurnitureType =
  | 'sofa'
  | 'armchair'
  | 'coffeeTable'
  | 'rug'
  | 'tvBoard'
  | 'shelf'
  | 'floorLamp'
  | 'plant'
  | 'diningTable'
  | 'chair'
  | 'bed'
  | 'nightstand'
  | 'desk'
  | 'wardrobe'

/** A piece of furniture on the plan. Lengths in cm; `rotation` is the facing direction (radians, plan axes). */
export interface Furniture {
  id: string
  type: FurnitureType
  x: number
  y: number
  rotation: number
  /** Width (side to side), depth (front to back), height. */
  w: number
  d: number
  h: number
}

interface Size {
  w: number
  d: number
  h: number
}

interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** Small deterministic PRNG so the same seed gives the same proposal. */
export const mulberry32 = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const pointInPolygon = (p: Point, poly: Point[]): boolean => {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

const facing = (rotation: number) => ({ fx: Math.cos(rotation), fy: Math.sin(rotation) })

/** Corners plus edge midpoints of an item's footprint, optionally extended in front by `front` cm. */
export const footprintPoints = (f: Pick<Furniture, 'x' | 'y' | 'rotation' | 'w' | 'd'>, front = 0): Point[] => {
  const { fx, fy } = facing(f.rotation)
  const tx = -fy
  const ty = fx
  const back = -f.d / 2
  const fwd = f.d / 2 + front
  const pts: Point[] = []
  for (const s of [-1, 0, 1]) {
    for (const depth of [back, (back + fwd) / 2, fwd]) {
      pts.push({ x: f.x + tx * (s * f.w) / 2 + fx * depth, y: f.y + ty * (s * f.w) / 2 + fy * depth })
    }
  }
  return pts
}

const rectOf = (pts: Point[]): Rect => ({
  minX: Math.min(...pts.map((p) => p.x)),
  minY: Math.min(...pts.map((p) => p.y)),
  maxX: Math.max(...pts.map((p) => p.x)),
  maxY: Math.max(...pts.map((p) => p.y)),
})

const overlaps = (a: Rect, b: Rect, gap = 0) =>
  a.minX < b.maxX + gap && b.minX < a.maxX + gap && a.minY < b.maxY + gap && b.minY < a.maxY + gap

const segmentsIntersect = (p1: Point, p2: Point, p3: Point, p4: Point) => {
  const d = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const d1 = d(p3, p4, p1)
  const d2 = d(p3, p4, p2)
  const d3 = d(p1, p2, p3)
  const d4 = d(p1, p2, p4)
  return d1 * d2 < 0 && d3 * d4 < 0
}

/** Shortest distance between segment a-b and an axis-aligned rectangle (0 if they touch). */
export const segmentRectDistance = (a: Point, b: Point, r: Rect): number => {
  const inside = (p: Point) => p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY
  if (inside(a) || inside(b)) return 0
  const c = [
    { x: r.minX, y: r.minY },
    { x: r.maxX, y: r.minY },
    { x: r.maxX, y: r.maxY },
    { x: r.minX, y: r.maxY },
  ]
  for (let i = 0; i < 4; i++) if (segmentsIntersect(a, b, c[i], c[(i + 1) % 4])) return 0
  return Math.min(
    rectCircleDistance(r, a),
    rectCircleDistance(r, b),
    ...c.map((p) => projectOnSegment(p, a, b).distance),
  )
}

const rectCircleDistance = (r: Rect, c: Point) => {
  const dx = Math.max(r.minX - c.x, 0, c.x - r.maxX)
  const dy = Math.max(r.minY - c.y, 0, c.y - r.maxY)
  return Math.hypot(dx, dy)
}

interface Edge {
  a: Point
  b: Point
  len: number
  /** Unit direction a→b and inward normal. */
  ux: number
  uy: number
  nx: number
  ny: number
  /** Half the thickness of the wall on this edge. */
  half: number
}

interface Zone {
  center: Point
  radius: number
  /** Only blocks items taller than this (cm). */
  minHeight: number
}

/** Everything the placer needs to know about one room. */
class RoomPlacer {
  readonly edges: Edge[]
  readonly area: number
  readonly placed: Furniture[] = []
  private zones: Zone[] = []
  private counter = 0
  private readonly plan: Plan
  readonly poly: Point[]
  get walls() {
    return this.plan.walls
  }
  readonly rand: () => number

  constructor(plan: Plan, poly: Point[], rand: () => number, idPrefix: string) {
    this.plan = plan
    this.poly = poly
    this.rand = rand
    this.area = Math.abs(signedArea(poly)) / 10000
    this.idPrefix = idPrefix
    this.edges = poly.map((a, i) => {
      const b = poly[(i + 1) % poly.length]
      const len = Math.hypot(b.x - a.x, b.y - a.y)
      const ux = (b.x - a.x) / len
      const uy = (b.y - a.y) / len
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const inward = pointInPolygon({ x: mid.x - uy * 5, y: mid.y + ux * 5 }, poly) ? 1 : -1
      const wall = plan.walls.find(
        (w) => projectOnSegment(a, w.a, w.b).distance < 1 && projectOnSegment(b, w.a, w.b).distance < 1,
      )
      return { a, b, len, ux, uy, nx: -uy * inward, ny: ux * inward, half: (wall?.thickness ?? 12) / 2 }
    })

    // Keep door swings clear for everything, and windows clear of tall furniture.
    for (const o of plan.openings) {
      const wall = plan.walls.find((w) => w.id === o.wallId)
      if (!wall) continue
      const center = pointAlong(wall, o.offset)
      if (o.kind === 'door') this.zones.push({ center, radius: o.width + 10, minHeight: 0 })
      else this.zones.push({ center, radius: o.width / 2 + 15, minHeight: 95 })
    }
  }

  private readonly idPrefix: string

  /** Is `f` inside the room, clear of walls, doors, windows and other furniture? */
  fits(f: Omit<Furniture, 'id'>, front = 0, ignoreCollisions = false): boolean {
    const pts = footprintPoints(f, front)
    for (const p of pts) if (!pointInPolygon(p, this.poly)) return false
    const rect = rectOf(footprintPoints(f))
    // Any wall, including partitions that do not split the room, must stay outside the footprint.
    const reach = rectOf(pts)
    for (const w of this.plan.walls) if (segmentRectDistance(w.a, w.b, reach) < w.thickness / 2 - 0.5) return false
    for (const z of this.zones) {
      if (f.h > z.minHeight && rectCircleDistance(rect, z.center) < z.radius) return false
    }
    if (ignoreCollisions) return true
    const isRug = f.type === 'rug'
    for (const other of this.placed) {
      if ((other.type === 'rug') !== isRug) continue
      if (overlaps(rect, rectOf(footprintPoints(other)), 4)) return false
    }
    return true
  }

  add(f: Omit<Furniture, 'id'>): Furniture {
    const item = { ...f, id: `${this.idPrefix}-${f.type}-${this.counter++}` }
    this.placed.push(item)
    return item
  }

  /** Candidate spots with the item's back against a wall. */
  wallSpots(size: Size, step = 10): { x: number; y: number; rotation: number; edge: Edge; t: number }[] {
    const spots = []
    for (const e of this.edges) {
      const margin = size.w / 2 + 2
      for (let t = margin; t <= e.len - margin; t += step) {
        const off = e.half + size.d / 2 + 1
        spots.push({
          x: e.a.x + e.ux * t + e.nx * off,
          y: e.a.y + e.uy * t + e.ny * off,
          rotation: Math.atan2(e.ny, e.nx),
          edge: e,
          t,
        })
      }
    }
    return spots
  }

  shuffle<T>(xs: T[]): T[] {
    const a = [...xs]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }

  /** Place against a wall: best score wins, ties broken randomly. */
  placeOnWall(
    type: FurnitureType,
    size: Size,
    opts: { front?: number; score?: (s: { x: number; y: number; rotation: number; edge: Edge; t: number }) => number } = {},
  ): Furniture | null {
    const spots = this.shuffle(this.wallSpots(size))
    const scored = opts.score ? spots.map((s) => ({ s, v: opts.score!(s) })).sort((p, q) => q.v - p.v).map((x) => x.s) : spots
    for (const s of scored) {
      const f = { type, x: s.x, y: s.y, rotation: s.rotation, ...size }
      if (this.fits(f, opts.front ?? 0)) return this.add(f)
    }
    return null
  }

  /** Try a list of explicit positions in order. */
  placeAt(type: FurnitureType, size: Size, candidates: { x: number; y: number; rotation: number }[], front = 0) {
    for (const c of candidates) {
      const f = { type, ...c, ...size }
      if (this.fits(f, front)) return this.add(f)
    }
    return null
  }
}

const offsetFrom = (f: Furniture, side: number, forward: number) => {
  const { fx, fy } = facing(f.rotation)
  return { x: f.x - fy * side + fx * forward, y: f.y + fx * side + fy * forward }
}

const furnishLiving = (r: RoomPlacer, style: Style) => {
  const low = style.lowFurniture
  const sofaSize = { w: r.area < 12 ? 170 : 210, d: 90, h: low ? 65 : 80 }
  const sofa = r.placeOnWall('sofa', sofaSize, {
    front: 150,
    // Prefer long walls and spots near the middle of them.
    score: (s) => Math.min(s.edge.len, 500) / 100 - Math.abs(s.t - s.edge.len / 2) / 150 + r.rand(),
  })

  if (sofa) {
    const table = low ? { w: 120, d: 70, h: 35 } : { w: 110, d: 55, h: 40 }
    const tableAt = offsetFrom(sofa, 0, sofa.d / 2 + 40 + table.d / 2)
    const coffee = r.placeAt('coffeeTable', table, [{ ...tableAt, rotation: sofa.rotation }])
    const rugCenter = offsetFrom(sofa, 0, sofa.d / 2 + 30)
    for (const rug of [
      { w: 260, d: 180, h: 1 },
      { w: 200, d: 140, h: 1 },
    ]) {
      if (r.placeAt('rug', rug, [{ ...rugCenter, rotation: sofa.rotation }])) break
    }
    r.placeAt('floorLamp', { w: 35, d: 35, h: low ? 120 : 160 }, [
      { ...offsetFrom(sofa, sofa.w / 2 + 28, 0), rotation: sofa.rotation },
      { ...offsetFrom(sofa, -(sofa.w / 2 + 28), 0), rotation: sofa.rotation },
    ])
    // TV board on the wall the sofa looks at.
    const sf = facing(sofa.rotation)
    r.placeOnWall(
      'tvBoard',
      { w: 160, d: 40, h: low ? 35 : 45 },
      {
        score: (s) => {
          const f = facing(s.rotation)
          const dot = f.fx * sf.fx + f.fy * sf.fy
          const lateral = Math.abs((s.x - sofa.x) * -sf.fy + (s.y - sofa.y) * sf.fx)
          // The sofa must actually see the TV: no wall (e.g. a partition) in between.
          const blocked = r.walls.some((w) => segmentsIntersect(sofa, s, w.a, w.b))
          return dot < -0.9 && !blocked ? 10 - lateral / 50 : -100
        },
      },
    )
    if (coffee && r.rand() > 0.35) {
      const side = r.rand() > 0.5 ? 1 : -1
      for (const s of [side, -side]) {
        const at = offsetFrom(coffee, s * (coffee.w / 2 + 60), 0)
        const lookAt = Math.atan2(coffee.y - at.y, coffee.x - at.x)
        if (r.placeAt('armchair', { w: 80, d: 80, h: low ? 60 : 78 }, [{ ...at, rotation: lookAt }])) break
      }
    }
  }

  if (r.area >= 16) placeDining(r, style)
  r.placeOnWall('shelf', { w: 90, d: 35, h: low ? 90 : 180 })
}

const placeDining = (r: RoomPlacer, style: Style) => {
  const low = style.lowFurniture
  const table = { w: 140, d: 80, h: low ? 40 : 72 }
  const chair = { w: 45, d: 45, h: low ? 10 : 80 }
  const sofa = r.placed.find((f) => f.type === 'sofa')
  const candidates: { x: number; y: number; rotation: number }[] = []
  const xs = r.poly.map((p) => p.x)
  const ys = r.poly.map((p) => p.y)
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 20)
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 20)
      for (const rotation of [0, Math.PI / 2]) candidates.push({ x, y, rotation })
  // Prefer spots far from the sofa so living and dining areas separate.
  const far = (c: { x: number; y: number }) => (sofa ? Math.hypot(c.x - sofa.x, c.y - sofa.y) : 0)
  const sorted = r.shuffle(candidates).sort((p, q) => far(q) - far(p))
  for (const c of sorted) {
    // Reserve room for chairs on both long sides.
    const withChairs = { type: 'diningTable' as const, ...c, w: table.w, d: table.d + 2 * (chair.d + 25), h: table.h }
    if (!r.fits(withChairs)) continue
    const t = r.add({ type: 'diningTable', ...c, ...table })
    for (const side of [-1, 1]) {
      for (const along of [-1, 1]) {
        const at = offsetFrom(t, along * 35, side * (table.d / 2 + chair.d / 2 + 5))
        // Chairs face the table squarely.
        r.placeAt('chair', chair, [{ ...at, rotation: side < 0 ? t.rotation : t.rotation + Math.PI }])
      }
    }
    return
  }
}

const furnishBedroom = (r: RoomPlacer, style: Style) => {
  const low = style.lowFurniture
  const bedSize = r.area < 8 ? { w: 100, d: 200, h: low ? 30 : 45 } : { w: 150, d: 205, h: low ? 30 : 48 }
  const bed = r.placeOnWall('bed', bedSize, {
    front: 50,
    score: (s) => -Math.abs(s.t - s.edge.len / 2) / 100 + r.rand(),
  })
  if (bed) {
    for (const side of r.shuffle([1, -1])) {
      const at = offsetFrom(bed, side * (bed.w / 2 + 28), -(bed.d / 2 - 21))
      r.placeAt('nightstand', { w: 45, d: 40, h: low ? 30 : 50 }, [{ ...at, rotation: bed.rotation }])
    }
  }
  if (r.area >= 7) {
    const desk = r.placeOnWall('desk', { w: 110, d: 55, h: low ? 40 : 72 }, { front: 70 })
    if (desk) {
      const at = offsetFrom(desk, 0, desk.d / 2 + 25)
      r.placeAt('chair', { w: 45, d: 45, h: low ? 10 : 80 }, [{ ...at, rotation: desk.rotation + Math.PI }])
    }
  }
  r.placeOnWall('wardrobe', { w: 100, d: 60, h: low ? 120 : 190 }, { front: 60 })
}

/** Furnish every enclosed room of the plan in the given style. Deterministic for a given seed. */
export const layoutPlan = (plan: Plan, style: Style, seed: number): Furniture[] => {
  const rand = mulberry32(seed)
  const rooms = detectRooms(plan).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))
  const out: Furniture[] = []
  rooms.forEach((poly, i) => {
    const r = new RoomPlacer(plan, poly, rand, `r${i}`)
    if (r.area < 4) return
    if (i === 0) furnishLiving(r, style)
    else furnishBedroom(r, style)
    for (let k = 0; k < style.plants + (r.area > 15 ? 1 : 0); k++) {
      r.placeOnWall('plant', { w: 45, d: 45, h: style.lowFurniture ? 80 : 110 }, {
        // Plants look best near corners.
        score: (s) => -Math.min(s.t, s.edge.len - s.t) / 40 + r.rand(),
      })
    }
    out.push(...r.placed)
  })
  return out
}
