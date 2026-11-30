import { wallFrame, wallLength } from './geometry'
import type { Plan, Wall } from './types'

/** Heights in cm. */
export const WALL_HEIGHT = 240
export const DOOR_HEIGHT = 203
export const WINDOW_SILL = 90
export const WINDOW_TOP = 200

export type BoxKind = 'wall' | 'door' | 'glass'

/** An axis-aligned box rotated about Y. Units are metres; Three.js axes (x, up, z = plan y). */
export interface Box {
  kind: BoxKind
  position: [number, number, number]
  size: [number, number, number]
  rotationY: number
}

const M = 0.01

const box = (wall: Wall, kind: BoxKind, t0: number, t1: number, y0: number, y1: number, depth: number): Box => {
  const { ux, uy } = wallFrame(wall)
  const mid = (t0 + t1) / 2
  return {
    kind,
    position: [(wall.a.x + ux * mid) * M, ((y0 + y1) / 2) * M, (wall.a.y + uy * mid) * M],
    size: [(t1 - t0) * M, (y1 - y0) * M, depth * M],
    rotationY: -Math.atan2(uy, ux),
  }
}

/** Turn a plan into solid wall pieces (with openings cut out) plus door leaves and window glass. */
export const buildBoxes = (plan: Plan): Box[] => {
  const boxes: Box[] = []
  for (const wall of plan.walls) {
    const len = wallLength(wall)
    if (len === 0) continue
    const th = wall.thickness
    const openings = plan.openings
      .filter((o) => o.wallId === wall.id)
      .map((o) => ({ ...o, s: o.offset - o.width / 2, e: o.offset + o.width / 2 }))
      .sort((p, q) => p.s - q.s)

    // Extend by half the thickness at each end so corners close, like the 2D square caps.
    let cursor = -th / 2
    for (const o of openings) {
      if (o.s > cursor) boxes.push(box(wall, 'wall', cursor, o.s, 0, WALL_HEIGHT, th))
      if (o.kind === 'door') {
        boxes.push(box(wall, 'wall', o.s, o.e, DOOR_HEIGHT, WALL_HEIGHT, th))
        boxes.push(box(wall, 'door', o.s + 1, o.e - 1, 0, DOOR_HEIGHT - 1, 4))
      } else {
        boxes.push(box(wall, 'wall', o.s, o.e, 0, WINDOW_SILL, th))
        boxes.push(box(wall, 'wall', o.s, o.e, WINDOW_TOP, WALL_HEIGHT, th))
        boxes.push(box(wall, 'glass', o.s, o.e, WINDOW_SILL, WINDOW_TOP, 1))
      }
      cursor = Math.max(cursor, o.e)
    }
    if (len + th / 2 > cursor) boxes.push(box(wall, 'wall', cursor, len + th / 2, 0, WALL_HEIGHT, th))
  }
  return boxes
}

/** Cut every box off at `maxHeight` cm (a "cutaway" dollhouse view). */
export const clipBoxes = (boxes: Box[], maxHeight: number): Box[] => {
  const top = maxHeight * M
  return boxes.flatMap((b) => {
    const y0 = b.position[1] - b.size[1] / 2
    const y1 = b.position[1] + b.size[1] / 2
    if (y0 >= top) return []
    if (y1 <= top) return [b]
    return [{ ...b, position: [b.position[0], (y0 + top) / 2, b.position[2]], size: [b.size[0], top - y0, b.size[2]] }]
  })
}
