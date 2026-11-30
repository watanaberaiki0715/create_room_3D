import { describe, expect, it } from 'vitest'
import { samplePlan } from '../plan/sample'
import type { Plan, Point } from '../plan/types'
import { eyeShots } from './shots'

const p = (x: number, y: number): Point => ({ x, y })
const chain = (...pts: Point[]): Plan => ({
  version: 1,
  openings: [],
  walls: pts.slice(1).map((b, i) => ({ id: `w${i}`, a: pts[i], b, thickness: 10 })),
})

describe('eyeShots', () => {
  it('stands in each corner of a rectangular room at eye height, looking at the centre', () => {
    const shots = eyeShots(samplePlan())
    expect(shots).toHaveLength(4)
    for (const s of shots) {
      expect(s.position[1]).toBe(1.5)
      expect(s.position[0]).toBeGreaterThan(0)
      expect(s.position[0]).toBeLessThan(6)
      expect(s.target[0]).toBeCloseTo(3)
      expect(s.target[2]).toBeCloseTo(2.25)
    }
  })

  it('keeps every camera inside an L-shaped room', () => {
    const l = chain(p(0, 0), p(400, 0), p(400, 200), p(200, 200), p(200, 400), p(0, 400), p(0, 0))
    const shots = eyeShots(l)
    expect(shots.length).toBeGreaterThanOrEqual(5)
    for (const s of shots) {
      const [x, , z] = s.position
      const inside = x > 0 && z > 0 && (x < 4 && z < 2 || x < 2 && z < 4)
      expect(inside).toBe(true)
    }
  })

  it('steps out of the corner when furniture stands there', () => {
    const lamp = { id: 'l', type: 'floorLamp' as const, x: 45, y: 45, rotation: 0, w: 35, d: 35, h: 160 }
    const shots = eyeShots(samplePlan(), [lamp])
    expect(shots).toHaveLength(4)
    for (const s of shots) expect(Math.hypot(s.position[0] - 0.45, s.position[2] - 0.45)).toBeGreaterThan(0.6)
  })

  it('returns nothing without a room', () => {
    expect(eyeShots(chain(p(0, 0), p(100, 0)))).toEqual([])
  })
})
