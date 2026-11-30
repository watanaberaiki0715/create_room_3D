import { footprintPoints, pointInPolygon } from '../design/layout'
import type { Furniture } from '../design/layout'
import { detectRooms, signedArea } from '../plan/rooms'
import type { Plan, Point } from '../plan/types'

/** An eye-level camera placement, in metres (Three.js axes). */
export interface Shot {
  position: [number, number, number]
  target: [number, number, number]
}

const EYE_HEIGHT = 1.5
const LOOK_HEIGHT = 0.95
/** How far from the corner (cm) the camera may stand, nearest first. */
const INSETS = [55, 90, 130, 170]
/** Keep the lens this far (cm) from furniture taller than a rug. */
const CLEARANCE = 45

const centroid = (poly: Point[]): Point => {
  const a = signedArea(poly)
  let cx = 0
  let cy = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const f = p.x * q.y - q.x * p.y
    cx += (p.x + q.x) * f
    cy += (p.y + q.y) * f
  }
  return { x: cx / (6 * a), y: cy / (6 * a) }
}

/**
 * Camera spots standing in the corners of the largest room, looking across it, ordered so
 * the most open views (longest diagonal) come first.
 */
export const eyeShots = (plan: Plan, furniture: Furniture[] = []): Shot[] => {
  const obstacles = furniture.filter((f) => f.h > 20).map((f) => footprintPoints(f))
  const clear = (q: Point) =>
    obstacles.every((pts) => {
      const minX = Math.min(...pts.map((t) => t.x))
      const maxX = Math.max(...pts.map((t) => t.x))
      const minY = Math.min(...pts.map((t) => t.y))
      const maxY = Math.max(...pts.map((t) => t.y))
      const dx = Math.max(minX - q.x, 0, q.x - maxX)
      const dy = Math.max(minY - q.y, 0, q.y - maxY)
      return Math.hypot(dx, dy) >= CLEARANCE
    })
  const rooms = detectRooms(plan).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))
  const room = rooms[0]
  if (!room) return []
  const c = centroid(room)
  const shots: { shot: Shot; reach: number }[] = []
  room.forEach((v, i) => {
    const prev = room[(i - 1 + room.length) % room.length]
    const next = room[(i + 1) % room.length]
    const d1 = { x: prev.x - v.x, y: prev.y - v.y }
    const d2 = { x: next.x - v.x, y: next.y - v.y }
    const l1 = Math.hypot(d1.x, d1.y)
    const l2 = Math.hypot(d2.x, d2.y)
    let bx = d1.x / l1 + d2.x / l2
    let by = d1.y / l1 + d2.y / l2
    const bl = Math.hypot(bx, by)
    if (bl < 1e-6) return
    bx /= bl
    by /= bl
    // Reflex corner: the bisector points outside, so walk the other way.
    const sign = pointInPolygon({ x: v.x + bx * INSETS[0], y: v.y + by * INSETS[0] }, room) ? 1 : -1
    const pos = INSETS.map((d) => ({ x: v.x + sign * bx * d, y: v.y + sign * by * d })).find(
      (q) => pointInPolygon(q, room) && clear(q),
    )
    if (!pos) return
    const look = pointInPolygon(c, room) ? c : { x: pos.x + (pos.x - v.x) * 4, y: pos.y + (pos.y - v.y) * 4 }
    shots.push({
      shot: {
        position: [pos.x / 100, EYE_HEIGHT, pos.y / 100],
        target: [look.x / 100, LOOK_HEIGHT, look.y / 100],
      },
      reach: Math.hypot(look.x - pos.x, look.y - pos.y),
    })
  })
  // If furniture fills every corner, fall back to the plain corner spots.
  if (shots.length === 0 && furniture.length > 0) return eyeShots(plan)
  return shots.sort((a, b) => b.reach - a.reach).map((s) => s.shot)
}
