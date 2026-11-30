import { emptyPlan, newId, DEFAULT_WALL_THICKNESS } from './types'
import type { Opening, Plan, Point, Wall } from './types'

const STORAGE_KEY = 'create-room-3d:plan'

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isPoint = (v: unknown): v is Point =>
  typeof v === 'object' && v !== null && isNum((v as Point).x) && isNum((v as Point).y)

/** Parse and validate plan JSON. Throws an Error with a user-facing (Japanese) message on bad input. */
export const parsePlan = (text: string): Plan => {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('JSONとして読み込めませんでした。')
  }
  if (typeof data !== 'object' || data === null) throw new Error('間取りデータの形式が正しくありません。')
  const raw = data as { version?: unknown; walls?: unknown; openings?: unknown }
  if (raw.version !== 1) throw new Error('対応していないバージョンの間取りデータです。')
  if (!Array.isArray(raw.walls) || !Array.isArray(raw.openings))
    throw new Error('間取りデータに walls / openings がありません。')

  const walls: Wall[] = raw.walls.map((w: Partial<Wall>, i: number) => {
    if (!isPoint(w.a) || !isPoint(w.b)) throw new Error(`壁 ${i + 1} の座標が正しくありません。`)
    return {
      id: typeof w.id === 'string' ? w.id : newId('wall'),
      a: { x: w.a.x, y: w.a.y },
      b: { x: w.b.x, y: w.b.y },
      thickness: isNum(w.thickness) && w.thickness > 0 ? w.thickness : DEFAULT_WALL_THICKNESS,
    }
  })
  const wallIds = new Set(walls.map((w) => w.id))
  const openings: Opening[] = raw.openings
    .filter((o: Partial<Opening>) => typeof o.wallId === 'string' && wallIds.has(o.wallId))
    .map((o: Partial<Opening>, i: number) => {
      if (o.kind !== 'door' && o.kind !== 'window') throw new Error(`開口部 ${i + 1} の種類が正しくありません。`)
      if (!isNum(o.offset) || !isNum(o.width) || o.width <= 0)
        throw new Error(`開口部 ${i + 1} の位置または幅が正しくありません。`)
      return {
        id: typeof o.id === 'string' ? o.id : newId(o.kind),
        wallId: o.wallId as string,
        kind: o.kind,
        offset: o.offset,
        width: o.width,
        flip: o.flip === true,
      }
    })
  return { version: 1, walls, openings }
}

export const serializePlan = (plan: Plan): string => JSON.stringify(plan, null, 2)

export const loadFromBrowser = (): Plan => {
  try {
    const text = localStorage.getItem(STORAGE_KEY)
    return text ? parsePlan(text) : emptyPlan()
  } catch {
    return emptyPlan()
  }
}

export const saveToBrowser = (plan: Plan): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plan))
  } catch {
    // Storage full or unavailable: autosave is best-effort.
  }
}

export const downloadPlan = (plan: Plan, filename = 'madori.json'): void => {
  const blob = new Blob([serializePlan(plan)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
