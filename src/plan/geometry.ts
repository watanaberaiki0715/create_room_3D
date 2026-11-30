import type { Opening, Plan, Point, Wall } from './types'

export const dist = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y)

export const samePoint = (p: Point, q: Point, eps = 0.5): boolean => dist(p, q) <= eps

export const wallLength = (w: Wall): number => dist(w.a, w.b)

export const snapToGrid = (p: Point, grid: number): Point => ({
  x: Math.round(p.x / grid) * grid,
  y: Math.round(p.y / grid) * grid,
})

/**
 * Snap `p` so the segment from `origin` points in a multiple of `stepDeg`,
 * rounding the length to `lengthStep`.
 */
export const snapAngle = (origin: Point, p: Point, stepDeg = 45, lengthStep = 5): Point => {
  const len = dist(origin, p)
  if (len === 0) return { ...origin }
  const step = (stepDeg * Math.PI) / 180
  const angle = Math.round(Math.atan2(p.y - origin.y, p.x - origin.x) / step) * step
  const snappedLen = Math.round(len / lengthStep) * lengthStep
  return {
    x: round1(origin.x + Math.cos(angle) * snappedLen),
    y: round1(origin.y + Math.sin(angle) * snappedLen),
  }
}

const round1 = (n: number): number => Math.round(n * 10) / 10

/** Projection of `p` onto segment a-b: `t` is the distance from a, clamped to the segment. */
export const projectOnSegment = (p: Point, a: Point, b: Point): { t: number; point: Point; distance: number } => {
  const len = dist(a, b)
  if (len === 0) return { t: 0, point: { ...a }, distance: dist(p, a) }
  const ux = (b.x - a.x) / len
  const uy = (b.y - a.y) / len
  const t = Math.max(0, Math.min(len, (p.x - a.x) * ux + (p.y - a.y) * uy))
  const point = { x: a.x + ux * t, y: a.y + uy * t }
  return { t, point, distance: dist(p, point) }
}

export const pointAlong = (w: Wall, t: number): Point => {
  const len = wallLength(w)
  if (len === 0) return { ...w.a }
  return { x: w.a.x + ((w.b.x - w.a.x) * t) / len, y: w.a.y + ((w.b.y - w.a.y) * t) / len }
}

/** Unit direction and left-hand normal of a wall. */
export const wallFrame = (w: Wall): { ux: number; uy: number; nx: number; ny: number } => {
  const len = wallLength(w) || 1
  const ux = (w.b.x - w.a.x) / len
  const uy = (w.b.y - w.a.y) / len
  return { ux, uy, nx: -uy, ny: ux }
}

/** Clamp an opening's centre so it stays fully inside its wall. Returns null if it cannot fit. */
export const clampOffset = (wall: Wall, offset: number, width: number): number | null => {
  const len = wallLength(wall)
  if (width > len) return null
  return Math.max(width / 2, Math.min(len - width / 2, offset))
}

export const nearestWall = (
  plan: Plan,
  p: Point,
  maxDistance: number,
): { wall: Wall; t: number; distance: number } | null => {
  let best: { wall: Wall; t: number; distance: number } | null = null
  for (const wall of plan.walls) {
    const { t, distance } = projectOnSegment(p, wall.a, wall.b)
    if (distance <= maxDistance && (!best || distance < best.distance)) best = { wall, t, distance }
  }
  return best
}

export const nearestEndpoint = (plan: Plan, p: Point, maxDistance: number): Point | null => {
  let best: Point | null = null
  let bestD = maxDistance
  for (const w of plan.walls) {
    for (const q of [w.a, w.b]) {
      const d = dist(p, q)
      if (d <= bestD) {
        best = q
        bestD = d
      }
    }
  }
  return best ? { ...best } : null
}

export const openingCenter = (plan: Plan, o: Opening): Point | null => {
  const wall = plan.walls.find((w) => w.id === o.wallId)
  return wall ? pointAlong(wall, o.offset) : null
}

/** Re-clamp openings after walls changed; drop the ones that no longer fit or whose wall is gone. */
export const normalizeOpenings = (plan: Plan): Plan => {
  const openings: Opening[] = []
  for (const o of plan.openings) {
    const wall = plan.walls.find((w) => w.id === o.wallId)
    if (!wall) continue
    const offset = clampOffset(wall, o.offset, o.width)
    if (offset === null) continue
    openings.push(offset === o.offset ? o : { ...o, offset })
  }
  return { ...plan, openings }
}

/** Move every wall endpoint located at `from` to `to`, keeping connected walls joined. */
export const moveEndpoint = (plan: Plan, from: Point, to: Point): Plan => {
  const walls = plan.walls.map((w) => {
    const a = samePoint(w.a, from) ? { ...to } : w.a
    const b = samePoint(w.b, from) ? { ...to } : w.b
    return a === w.a && b === w.b ? w : { ...w, a, b }
  })
  return normalizeOpenings({ ...plan, walls: walls.filter((w) => wallLength(w) > 0) })
}

/** Change a wall's length by moving its `b` end (and anything joined to it). */
export const setWallLength = (plan: Plan, wallId: string, length: number): Plan => {
  const wall = plan.walls.find((w) => w.id === wallId)
  if (!wall || length <= 0) return plan
  const { ux, uy } = wallFrame(wall)
  const to = { x: round1(wall.a.x + ux * length), y: round1(wall.a.y + uy * length) }
  return moveEndpoint(plan, wall.b, to)
}

export const removeWall = (plan: Plan, wallId: string): Plan => ({
  ...plan,
  walls: plan.walls.filter((w) => w.id !== wallId),
  openings: plan.openings.filter((o) => o.wallId !== wallId),
})

export const removeOpening = (plan: Plan, openingId: string): Plan => ({
  ...plan,
  openings: plan.openings.filter((o) => o.id !== openingId),
})

export const planBounds = (plan: Plan): { minX: number; minY: number; maxX: number; maxY: number } | null => {
  if (plan.walls.length === 0) return null
  const xs = plan.walls.flatMap((w) => [w.a.x, w.b.x])
  const ys = plan.walls.flatMap((w) => [w.a.y, w.b.y])
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}
