import { describe, expect, it } from 'vitest'
import {
  clampOffset,
  moveEndpoint,
  nearestWall,
  projectOnSegment,
  removeWall,
  setWallLength,
  snapAngle,
  snapToGrid,
  wallLength,
} from './geometry'
import { historyReducer } from './history'
import type { History } from './history'
import { samplePlan } from './sample'
import { parsePlan, serializePlan } from './storage'
import { emptyPlan } from './types'
import type { Plan } from './types'

const square = (): Plan => ({
  version: 1,
  walls: [
    { id: 'a', a: { x: 0, y: 0 }, b: { x: 300, y: 0 }, thickness: 12 },
    { id: 'b', a: { x: 300, y: 0 }, b: { x: 300, y: 200 }, thickness: 12 },
  ],
  openings: [{ id: 'd', wallId: 'a', kind: 'door', offset: 250, width: 80, flip: false }],
})

describe('geometry', () => {
  it('snaps to grid', () => {
    expect(snapToGrid({ x: 14, y: -26 }, 10)).toEqual({ x: 10, y: -30 })
  })

  it('snaps angle to 45° steps and rounds length', () => {
    expect(snapAngle({ x: 0, y: 0 }, { x: 203, y: 7 })).toEqual({ x: 205, y: 0 })
    const diag = snapAngle({ x: 0, y: 0 }, { x: 100, y: 96 })
    expect(diag.x).toBeCloseTo(diag.y)
  })

  it('projects onto a segment and clamps', () => {
    expect(projectOnSegment({ x: 50, y: 30 }, { x: 0, y: 0 }, { x: 100, y: 0 })).toMatchObject({ t: 50, distance: 30 })
    expect(projectOnSegment({ x: -20, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 0 }).t).toBe(0)
  })

  it('keeps openings inside the wall', () => {
    const wall = square().walls[0]
    expect(clampOffset(wall, 290, 80)).toBe(260)
    expect(clampOffset(wall, 0, 80)).toBe(40)
    expect(clampOffset(wall, 100, 400)).toBeNull()
  })

  it('finds the nearest wall within range', () => {
    expect(nearestWall(square(), { x: 150, y: 5 }, 10)?.wall.id).toBe('a')
    expect(nearestWall(square(), { x: 150, y: 100 }, 10)).toBeNull()
  })

  it('moves shared endpoints together', () => {
    const next = moveEndpoint(square(), { x: 300, y: 0 }, { x: 400, y: 0 })
    expect(next.walls[0].b).toEqual({ x: 400, y: 0 })
    expect(next.walls[1].a).toEqual({ x: 400, y: 0 })
  })

  it('changes wall length and re-clamps openings', () => {
    const next = setWallLength(square(), 'a', 200)
    expect(wallLength(next.walls[0])).toBe(200)
    expect(next.walls[1].a).toEqual({ x: 200, y: 0 })
    expect(next.openings[0].offset).toBe(160)
    expect(setWallLength(square(), 'a', 50).openings).toHaveLength(0)
  })

  it('removes a wall and its openings', () => {
    const next = removeWall(square(), 'a')
    expect(next.walls.map((w) => w.id)).toEqual(['b'])
    expect(next.openings).toHaveLength(0)
  })
})

describe('storage', () => {
  it('round-trips a plan', () => {
    const plan = samplePlan()
    expect(parsePlan(serializePlan(plan))).toEqual(plan)
  })

  it('rejects broken input with a readable error', () => {
    expect(() => parsePlan('not json')).toThrow('JSON')
    expect(() => parsePlan('{"version":2,"walls":[],"openings":[]}')).toThrow('バージョン')
    expect(() => parsePlan('{"version":1,"walls":[{"a":{"x":0}}],"openings":[]}')).toThrow('壁 1')
  })

  it('drops openings that point at missing walls', () => {
    const text = JSON.stringify({
      version: 1,
      walls: [],
      openings: [{ id: 'x', wallId: 'gone', kind: 'door', offset: 10, width: 80 }],
    })
    expect(parsePlan(text).openings).toEqual([])
  })
})

describe('history', () => {
  it('supports commit, replace, undo and redo', () => {
    const p0 = emptyPlan()
    const p1 = square()
    const p2 = samplePlan()
    let h: History = { past: [], present: p0, future: [] }
    h = historyReducer(h, { type: 'commit', plan: p1 })
    h = historyReducer(h, { type: 'replace', plan: p2 })
    expect(h.past).toEqual([p0])
    h = historyReducer(h, { type: 'undo' })
    expect(h.present).toBe(p0)
    h = historyReducer(h, { type: 'redo' })
    expect(h.present).toBe(p2)
  })
})
