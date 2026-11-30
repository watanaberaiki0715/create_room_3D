import type { Plan, Point } from './types'

const key = (p: Point) => `${Math.round(p.x)},${Math.round(p.y)}`

/** Shoelace area (sign depends on winding). */
export const signedArea = (poly: Point[]): number => {
  let a = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    a += p.x * q.y - q.x * p.y
  }
  return a / 2
}

/**
 * Find enclosed rooms: the bounded faces of the planar graph formed by wall centre lines.
 * Walls must meet at shared endpoints; a wall ending in the middle of another is treated as
 * a free-standing partition and does not split the room.
 */
export const traceFaces = (plan: Plan): Point[][] => {
  const vertices = new Map<string, Point>()
  const adjacency = new Map<string, Set<string>>()
  for (const w of plan.walls) {
    const ka = key(w.a)
    const kb = key(w.b)
    if (ka === kb) continue
    vertices.set(ka, w.a)
    vertices.set(kb, w.b)
    if (!adjacency.has(ka)) adjacency.set(ka, new Set())
    if (!adjacency.has(kb)) adjacency.set(kb, new Set())
    adjacency.get(ka)!.add(kb)
    adjacency.get(kb)!.add(ka)
  }

  // Neighbours of each vertex, sorted by angle.
  const sorted = new Map<string, string[]>()
  for (const [k, ns] of adjacency) {
    const p = vertices.get(k)!
    sorted.set(
      k,
      [...ns].sort((m, n) => {
        const pm = vertices.get(m)!
        const pn = vertices.get(n)!
        return Math.atan2(pm.y - p.y, pm.x - p.x) - Math.atan2(pn.y - p.y, pn.x - p.x)
      }),
    )
  }

  // Walk every directed edge once, always taking the next edge in angular order.
  const visited = new Set<string>()
  const faces: Point[][] = []
  for (const [u, ns] of sorted) {
    for (const v of ns) {
      if (visited.has(`${u}>${v}`)) continue
      const face: Point[] = []
      let a = u
      let b = v
      for (let guard = 0; guard < 10000 && !visited.has(`${a}>${b}`); guard++) {
        visited.add(`${a}>${b}`)
        face.push(vertices.get(a)!)
        const around = sorted.get(b)!
        const i = around.indexOf(a)
        const next = around[(i - 1 + around.length) % around.length]
        a = b
        b = next
      }
      faces.push(face)
    }
  }

  return faces
}

/**
 * Bounded faces of the wall graph. With the traversal above (y axis down) rooms come out
 * with positive signed area and each component's unbounded face with negative area.
 */
export const detectRooms = (plan: Plan): Point[][] =>
  traceFaces(plan).filter((f) => signedArea(f) > 1)
