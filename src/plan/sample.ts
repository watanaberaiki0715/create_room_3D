import { DEFAULT_WALL_THICKNESS } from './types'
import type { Plan, Point } from './types'

/** A simple 1LDK-ish sample: 600 x 450 cm room with a 270 cm partition. */
export const samplePlan = (): Plan => {
  const t = DEFAULT_WALL_THICKNESS
  const p = (x: number, y: number): Point => ({ x, y })
  const walls = [
    { id: 'w1', a: p(0, 0), b: p(600, 0), thickness: t },
    { id: 'w2', a: p(600, 0), b: p(600, 450), thickness: t },
    { id: 'w3', a: p(600, 450), b: p(0, 450), thickness: t },
    { id: 'w4', a: p(0, 450), b: p(0, 0), thickness: t },
    { id: 'w5', a: p(360, 0), b: p(360, 270), thickness: t },
  ]
  return {
    version: 1,
    walls,
    openings: [
      { id: 'o1', wallId: 'w3', kind: 'door', offset: 520, width: 80, flip: false },
      { id: 'o2', wallId: 'w1', kind: 'window', offset: 180, width: 180, flip: false },
      { id: 'o3', wallId: 'w2', kind: 'window', offset: 225, width: 120, flip: false },
      { id: 'o4', wallId: 'w5', kind: 'door', offset: 200, width: 75, flip: true },
    ],
  }
}
