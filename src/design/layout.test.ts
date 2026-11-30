import { describe, expect, it } from 'vitest'
import { samplePlan } from '../plan/sample'
import { pointAlong } from '../plan/geometry'
import type { Plan, Point } from '../plan/types'
import { footprintPoints, layoutPlan, pointInPolygon, segmentRectDistance } from './layout'
import type { Furniture } from './layout'
import { STYLES } from './styles'

const rect = (f: Furniture) => {
  const pts = footprintPoints(f)
  return {
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  }
}

const p = (x: number, y: number): Point => ({ x, y })
/** Two rooms: 500x400 living + 300x400 bedroom sharing a wall with a door. */
const twoRooms = (): Plan => {
  const walls = [
    [p(0, 0), p(500, 0)],
    [p(500, 0), p(800, 0)],
    [p(800, 0), p(800, 400)],
    [p(800, 400), p(500, 400)],
    [p(500, 400), p(0, 400)],
    [p(0, 400), p(0, 0)],
    [p(500, 0), p(500, 400)],
  ].map(([a, b], i) => ({ id: `w${i}`, a, b, thickness: 12 }))
  return {
    version: 1,
    walls,
    openings: [
      { id: 'd1', wallId: 'w6', kind: 'door', offset: 330, width: 80, flip: false },
      { id: 'd2', wallId: 'w4', kind: 'door', offset: 100, width: 80, flip: false },
      { id: 'n1', wallId: 'w0', kind: 'window', offset: 250, width: 160, flip: false },
    ],
  }
}

const checkValid = (plan: Plan, items: Furniture[]) => {
  const solids = items.filter((f) => f.type !== 'rug')
  for (let i = 0; i < solids.length; i++)
    for (let j = i + 1; j < solids.length; j++) {
      const a = rect(solids[i])
      const b = rect(solids[j])
      const overlap = a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY
      expect(overlap, `${solids[i].id} overlaps ${solids[j].id}`).toBe(false)
    }
  for (const f of items) {
    for (const w of plan.walls) expect(segmentRectDistance(w.a, w.b, rect(f))).toBeGreaterThanOrEqual(w.thickness / 2 - 0.5)
    for (const o of plan.openings.filter((o) => o.kind === 'door')) {
      const wall = plan.walls.find((w) => w.id === o.wallId)!
      const c = pointAlong(wall, o.offset)
      expect(pointInPolygon(c, footprintPoints(f).slice(0, 4))).toBe(false)
    }
  }
}

describe('layoutPlan', () => {
  it('furnishes the sample living room in every style without collisions', () => {
    for (const style of STYLES) {
      const items = layoutPlan(samplePlan(), style, 1)
      const types = items.map((f) => f.type)
      expect(types).toContain('sofa')
      expect(types).toContain('coffeeTable')
      checkValid(samplePlan(), items)
    }
  })

  it('puts a bed in the second room', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const items = layoutPlan(twoRooms(), STYLES[0], seed)
      expect(items.filter((f) => f.type === 'bed')).toHaveLength(1)
      const bed = items.find((f) => f.type === 'bed')!
      expect(bed.x).toBeGreaterThan(500)
      checkValid(twoRooms(), items)
    }
  })

  it('is deterministic per seed and varies across seeds', () => {
    const a = layoutPlan(samplePlan(), STYLES[0], 7)
    expect(layoutPlan(samplePlan(), STYLES[0], 7)).toEqual(a)
    const others = [8, 9, 10, 11].map((s) => JSON.stringify(layoutPlan(samplePlan(), STYLES[0], s)))
    expect(others.some((o) => o !== JSON.stringify(a))).toBe(true)
  })

  it('returns nothing for an open plan with no rooms', () => {
    const open: Plan = { version: 1, openings: [], walls: [{ id: 'w', a: p(0, 0), b: p(300, 0), thickness: 12 }] }
    expect(layoutPlan(open, STYLES[0], 1)).toEqual([])
  })
})
