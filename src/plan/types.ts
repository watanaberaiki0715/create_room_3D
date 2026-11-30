/** All lengths are in centimetres. The Y axis points down (screen convention). */
export interface Point {
  x: number
  y: number
}

export interface Wall {
  id: string
  a: Point
  b: Point
  /** Wall thickness in cm. */
  thickness: number
}

export type OpeningKind = 'door' | 'window'

export interface Opening {
  id: string
  wallId: string
  kind: OpeningKind
  /** Distance from wall.a to the opening's centre, along the wall. */
  offset: number
  /** Opening width along the wall. */
  width: number
  /** Doors only: which side of the wall the leaf swings to. */
  flip: boolean
}

export interface Plan {
  version: 1
  walls: Wall[]
  openings: Opening[]
}

export const DEFAULT_WALL_THICKNESS = 12
export const DEFAULT_DOOR_WIDTH = 80
export const DEFAULT_WINDOW_WIDTH = 120
export const GRID_SIZE = 10

export const emptyPlan = (): Plan => ({ version: 1, walls: [], openings: [] })

let counter = 0
export const newId = (prefix: string): string =>
  `${prefix}_${Date.now().toString(36)}_${(counter++).toString(36)}`
