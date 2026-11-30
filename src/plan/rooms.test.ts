import { describe, expect, it } from 'vitest'
import { detectRooms, signedArea } from './rooms'
import { samplePlan } from './sample'
import type { Plan, Point } from './types'

const p = (x: number, y: number): Point => ({ x, y })
const chain = (...pts: Point[]): Plan => ({
  version: 1,
  openings: [],
  walls: pts.slice(1).map((b, i) => ({ id: `w${i}`, a: pts[i], b, thickness: 10 })),
})
const withWalls = (plan: Plan, ...extra: [Point, Point][]): Plan => ({
  ...plan,
  walls: [...plan.walls, ...extra.map(([a, b], i) => ({ id: `x${i}`, a, b, thickness: 10 }))],
})

describe('detectRooms', () => {
  const square = chain(p(0, 0), p(100, 0), p(100, 100), p(0, 100), p(0, 0))

  it('finds a closed room in either drawing direction', () => {
    expect(detectRooms(square).map(signedArea)).toEqual([10000])
    const reversed = chain(p(0, 0), p(0, 100), p(100, 100), p(100, 0), p(0, 0))
    expect(detectRooms(reversed).map(signedArea)).toEqual([10000])
  })

  it('ignores open chains and dangling walls', () => {
    expect(detectRooms(chain(p(0, 0), p(100, 0), p(100, 100)))).toEqual([])
    expect(detectRooms(withWalls(square, [p(100, 0), p(200, 0)]))).toHaveLength(1)
  })

  it('splits two rooms that share a wall', () => {
    const two = withWalls(square, [p(100, 0), p(300, 0)], [p(300, 0), p(300, 100)], [p(300, 100), p(100, 100)])
    expect(detectRooms(two).map(signedArea).sort((a, b) => a - b)).toEqual([10000, 20000])
  })

  it('handles an L-shaped room', () => {
    const l = chain(p(0, 0), p(200, 0), p(200, 100), p(100, 100), p(100, 200), p(0, 200), p(0, 0))
    expect(detectRooms(l).map(signedArea)).toEqual([30000])
  })

  it('treats the sample as one room (partition ends mid-wall)', () => {
    expect(detectRooms(samplePlan()).map(signedArea)).toEqual([600 * 450])
  })
})
