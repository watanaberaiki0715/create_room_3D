import { describe, expect, it } from 'vitest'
import { buildBoxes, clipBoxes, WALL_HEIGHT } from './build3d'
import type { Plan } from './types'

const plan = (openings: Plan['openings']): Plan => ({
  version: 1,
  walls: [{ id: 'w', a: { x: 0, y: 0 }, b: { x: 400, y: 0 }, thickness: 10 }],
  openings,
})

describe('buildBoxes', () => {
  it('makes one full-height box per plain wall, extended to close corners', () => {
    const [b] = buildBoxes(plan([]))
    expect(b.kind).toBe('wall')
    expect(b.size[0]).toBeCloseTo(4.1)
    expect(b.size[1]).toBeCloseTo(WALL_HEIGHT / 100)
    expect(b.position[0]).toBeCloseTo(2)
  })

  it('cuts a door: two side pieces, a header and a leaf', () => {
    const boxes = buildBoxes(plan([{ id: 'd', wallId: 'w', kind: 'door', offset: 200, width: 80, flip: false }]))
    expect(boxes.map((b) => b.kind).sort()).toEqual(['door', 'wall', 'wall', 'wall'])
    const walls = boxes.filter((b) => b.kind === 'wall')
    const totalWidth = walls.filter((b) => b.size[1] > 2).reduce((s, b) => s + b.size[0], 0)
    expect(totalWidth).toBeCloseTo(4.1 - 0.8)
  })

  it('cuts a window: sill, header and glass', () => {
    const boxes = buildBoxes(plan([{ id: 'n', wallId: 'w', kind: 'window', offset: 200, width: 120, flip: false }]))
    expect(boxes.filter((b) => b.kind === 'glass')).toHaveLength(1)
    expect(boxes.filter((b) => b.kind === 'wall')).toHaveLength(4)
  })

  it('rotates walls to follow their direction', () => {
    const vertical: Plan = { version: 1, openings: [], walls: [{ id: 'v', a: { x: 0, y: 0 }, b: { x: 0, y: 300 }, thickness: 10 }] }
    const [b] = buildBoxes(vertical)
    expect(Math.abs(b.rotationY)).toBeCloseTo(Math.PI / 2)
    expect(b.position[2]).toBeCloseTo(1.5)
  })

  it('clips boxes for the cutaway view', () => {
    const boxes = buildBoxes(plan([{ id: 'n', wallId: 'w', kind: 'window', offset: 200, width: 120, flip: false }]))
    const clipped = clipBoxes(boxes, 100)
    // The header above the window disappears; everything else is at most 1 m tall.
    expect(clipped).toHaveLength(boxes.length - 1)
    for (const b of clipped) expect(b.position[1] + b.size[1] / 2).toBeLessThanOrEqual(1 + 1e-9)
  })
})
