import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Dispatch, PointerEvent as ReactPointerEvent } from 'react'
import {
  clampOffset,
  dist,
  moveEndpoint,
  nearestEndpoint,
  nearestWall,
  planBounds,
  pointAlong,
  projectOnSegment,
  samePoint,
  snapAngle,
  snapToGrid,
  wallFrame,
  wallLength,
} from '../plan/geometry'
import type { HistoryAction } from '../plan/history'
import {
  DEFAULT_DOOR_WIDTH,
  DEFAULT_WALL_THICKNESS,
  DEFAULT_WINDOW_WIDTH,
  GRID_SIZE,
  newId,
} from '../plan/types'
import type { Opening, OpeningKind, Plan, Point, Wall } from '../plan/types'
import type { Selection, Tool } from './types'

interface View {
  /** Screen position (px) of world origin. */
  x: number
  y: number
  /** Pixels per centimetre. */
  scale: number
}

type Drag =
  | { type: 'pan'; startX: number; startY: number; view: View }
  | { type: 'endpoint'; current: Point; committed: boolean }
  | { type: 'opening'; id: string; committed: boolean }

interface Props {
  plan: Plan
  dispatch: Dispatch<HistoryAction>
  tool: Tool
  selection: Selection
  onSelect: (s: Selection) => void
  showDimensions: boolean
  /** Increment to fit the plan to the screen. */
  fitSignal: number
  onCursor: (p: Point | null) => void
}

const SNAP_PX = 10
const HIT_PX = 8
const OPENING_PICK_PX = 30
const MIN_SCALE = 0.1
const MAX_SCALE = 8

export function Editor({ plan, dispatch, tool, selection, onSelect, showDimensions, fitSignal, onCursor }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const [view, setView] = useState<View>({ x: 100, y: 100, scale: 1 })
  const [cursor, setCursor] = useState<Point | null>(null)
  const [chain, setChain] = useState<{ start: Point; origin: Point } | null>(null)
  const dragRef = useRef<Drag | null>(null)

  // Track the canvas size.
  useLayoutEffect(() => {
    const el = svgRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const fit = useCallback(() => {
    const el = svgRef.current
    if (!el) return
    const w = el.clientWidth
    const h = el.clientHeight
    const b = planBounds(plan)
    if (!b) {
      setView({ x: w / 2, y: h / 2, scale: 1 })
      return
    }
    const margin = 80
    const bw = Math.max(b.maxX - b.minX, 100)
    const bh = Math.max(b.maxY - b.minY, 100)
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min((w - margin * 2) / bw, (h - margin * 2) / bh)))
    setView({
      scale,
      x: w / 2 - ((b.minX + b.maxX) / 2) * scale,
      y: h / 2 - ((b.minY + b.maxY) / 2) * scale,
    })
    // Only refit on explicit request, not on every plan change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSignal])

  useLayoutEffect(fit, [fit])

  // Leaving the wall tool ends the current chain.
  const [chainTool, setChainTool] = useState(tool)
  if (chainTool !== tool) {
    setChainTool(tool)
    setChain(null)
  }

  // Wheel zoom around the cursor (needs a non-passive listener).
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      setView((v) => {
        const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * Math.exp(-e.deltaY * 0.0015)))
        const k = scale / v.scale
        return { scale, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChain(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const toWorld = (e: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current!.getBoundingClientRect()
    return { x: (e.clientX - rect.left - view.x) / view.scale, y: (e.clientY - rect.top - view.y) / view.scale }
  }

  const snapEndpoint = (p: Point, exclude?: Point): Point | null => {
    const filtered = exclude
      ? { ...plan, walls: plan.walls.filter((w) => !samePoint(w.a, exclude) && !samePoint(w.b, exclude)) }
      : plan
    return nearestEndpoint(filtered, p, SNAP_PX / view.scale)
  }

  /** Snapping for wall drawing: endpoints first, then angle from the chain start, then grid. */
  const snapForWall = (raw: Point, free: boolean): Point => {
    const ep = snapEndpoint(raw)
    if (ep) return ep
    if (chain && !free) return alignToEndpoints(snapAngle(chain.start, raw), chain.start)
    return snapToGrid(raw, GRID_SIZE)
  }

  /**
   * For horizontal/vertical segments, line the free coordinate up with a nearby existing
   * endpoint so rooms close squarely instead of being off by a few centimetres.
   */
  const alignToEndpoints = (p: Point, from: Point): Point => {
    const range = SNAP_PX / view.scale
    const horizontal = Math.abs(p.y - from.y) < 0.5
    const vertical = Math.abs(p.x - from.x) < 0.5
    if (!horizontal && !vertical) return p
    const candidates = [...plan.walls.flatMap((w) => [w.a, w.b]), ...(chain ? [chain.origin] : [])]
    let best: number | null = null
    let bestD = range
    for (const q of candidates) {
      const d = horizontal ? Math.abs(q.x - p.x) : Math.abs(q.y - p.y)
      if (d <= bestD) {
        best = horizontal ? q.x : q.y
        bestD = d
      }
    }
    if (best === null) return p
    return horizontal ? { x: best, y: p.y } : { x: p.x, y: best }
  }

  const openingPreview = (raw: Point, kind: OpeningKind): Opening | null => {
    const hit = nearestWall(plan, raw, OPENING_PICK_PX / view.scale)
    if (!hit) return null
    const width = kind === 'door' ? DEFAULT_DOOR_WIDTH : DEFAULT_WINDOW_WIDTH
    const offset = clampOffset(hit.wall, Math.round(hit.t), width)
    if (offset === null) return null
    return { id: newId(kind), wallId: hit.wall.id, kind, offset, width, flip: false }
  }

  const hitOpening = (p: Point): Opening | null => {
    for (const o of plan.openings) {
      const wall = plan.walls.find((w) => w.id === o.wallId)
      if (!wall) continue
      const { t, distance } = projectOnSegment(p, wall.a, wall.b)
      if (Math.abs(t - o.offset) <= o.width / 2 && distance <= wall.thickness / 2 + HIT_PX / view.scale) return o
    }
    return null
  }

  const hitWall = (p: Point): Wall | null => {
    let best: Wall | null = null
    let bestD = Infinity
    for (const w of plan.walls) {
      const { distance } = projectOnSegment(p, w.a, w.b)
      if (distance <= w.thickness / 2 + HIT_PX / view.scale && distance < bestD) {
        best = w
        bestD = distance
      }
    }
    return best
  }

  const startPan = (e: ReactPointerEvent) => {
    dragRef.current = { type: 'pan', startX: e.clientX, startY: e.clientY, view }
  }

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    svgRef.current?.setPointerCapture(e.pointerId)
    const raw = toWorld(e)

    if (e.button === 1) return startPan(e)
    if (e.button === 2) {
      setChain(null)
      return
    }
    if (e.button !== 0) return

    if (tool === 'wall') {
      const p = snapForWall(raw, e.shiftKey)
      if (!chain) {
        setChain({ start: p, origin: p })
        return
      }
      if (dist(p, chain.start) < 1) return
      const wall: Wall = { id: newId('wall'), a: chain.start, b: p, thickness: DEFAULT_WALL_THICKNESS }
      dispatch({ type: 'commit', plan: { ...plan, walls: [...plan.walls, wall] } })
      setChain(samePoint(p, chain.origin) ? null : { start: p, origin: chain.origin })
      return
    }

    if (tool === 'door' || tool === 'window') {
      const o = openingPreview(raw, tool)
      if (o) {
        dispatch({ type: 'commit', plan: { ...plan, openings: [...plan.openings, o] } })
        onSelect({ kind: 'opening', id: o.id })
      }
      return
    }

    // Select tool
    const opening = hitOpening(raw)
    if (opening) {
      onSelect({ kind: 'opening', id: opening.id })
      dragRef.current = { type: 'opening', id: opening.id, committed: false }
      return
    }
    const ep = nearestEndpoint(plan, raw, SNAP_PX / view.scale)
    if (ep) {
      dragRef.current = { type: 'endpoint', current: ep, committed: false }
      const selectedWall = selection?.kind === 'wall' ? plan.walls.find((w) => w.id === selection.id) : undefined
      const keepSelection = selectedWall && (samePoint(selectedWall.a, ep) || samePoint(selectedWall.b, ep))
      const owner = plan.walls.find((w) => samePoint(w.a, ep) || samePoint(w.b, ep))
      if (owner && !keepSelection) onSelect({ kind: 'wall', id: owner.id })
      return
    }
    const wall = hitWall(raw)
    if (wall) {
      onSelect({ kind: 'wall', id: wall.id })
      return
    }
    onSelect(null)
    startPan(e)
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const raw = toWorld(e)
    const drag = dragRef.current

    if (drag?.type === 'pan') {
      setView({ ...drag.view, x: drag.view.x + e.clientX - drag.startX, y: drag.view.y + e.clientY - drag.startY })
      return
    }
    if (drag?.type === 'endpoint') {
      const target = snapEndpoint(raw, drag.current) ?? snapToGrid(raw, GRID_SIZE)
      if (!samePoint(target, drag.current)) {
        const next = moveEndpoint(plan, drag.current, target)
        dispatch({ type: drag.committed ? 'replace' : 'commit', plan: next })
        dragRef.current = { ...drag, current: target, committed: true }
      }
      setCursor(target)
      onCursor(target)
      return
    }
    if (drag?.type === 'opening') {
      const o = plan.openings.find((x) => x.id === drag.id)
      const wall = o && plan.walls.find((w) => w.id === o.wallId)
      if (o && wall) {
        const { t } = projectOnSegment(raw, wall.a, wall.b)
        const offset = clampOffset(wall, Math.round(t), o.width)
        if (offset !== null && offset !== o.offset) {
          const next = { ...plan, openings: plan.openings.map((x) => (x.id === o.id ? { ...x, offset } : x)) }
          dispatch({ type: drag.committed ? 'replace' : 'commit', plan: next })
          dragRef.current = { ...drag, committed: true }
        }
      }
      setCursor(raw)
      onCursor(raw)
      return
    }

    const p = tool === 'wall' ? snapForWall(raw, e.shiftKey) : raw
    setCursor(p)
    onCursor(p)
  }

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    dragRef.current = null
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId)
  }

  const onPointerLeave = () => {
    if (!dragRef.current) {
      setCursor(null)
      onCursor(null)
    }
  }

  const px = (n: number) => n / view.scale
  const selectedWallId = selection?.kind === 'wall' ? selection.id : null
  const selectedOpeningId = selection?.kind === 'opening' ? selection.id : null
  const preview = cursor && (tool === 'door' || tool === 'window') ? openingPreview(cursor, tool) : null

  return (
    <svg
      ref={svgRef}
      className={`editor-canvas tool-${tool}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
      onDoubleClick={() => setChain(null)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Grid view={view} width={size.w} height={size.h} />
      <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
        {plan.walls.map((w) => (
          <line
            key={w.id}
            x1={w.a.x}
            y1={w.a.y}
            x2={w.b.x}
            y2={w.b.y}
            strokeWidth={w.thickness}
            strokeLinecap="square"
            className={w.id === selectedWallId ? 'wall selected' : 'wall'}
          />
        ))}
        {plan.openings.map((o) => (
          <OpeningShape key={o.id} plan={plan} opening={o} selected={o.id === selectedOpeningId} />
        ))}
        {preview && <OpeningShape plan={plan} opening={preview} selected={false} preview />}
        {showDimensions &&
          plan.walls.map((w) => <Dimension key={w.id} wall={w} scale={view.scale} />)}
        {tool === 'select' &&
          plan.walls.flatMap((w) => [w.a, w.b]).map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={px(4)} className="endpoint" />
          ))}
        {tool === 'wall' && chain && cursor && (
          <>
            <line
              x1={chain.start.x}
              y1={chain.start.y}
              x2={cursor.x}
              y2={cursor.y}
              strokeWidth={DEFAULT_WALL_THICKNESS}
              strokeLinecap="square"
              className="wall draft"
            />
            <Dimension
              wall={{ id: 'draft', a: chain.start, b: cursor, thickness: DEFAULT_WALL_THICKNESS }}
              scale={view.scale}
            />
          </>
        )}
        {tool === 'wall' && cursor && <circle cx={cursor.x} cy={cursor.y} r={px(4)} className="cursor-dot" />}
      </g>
    </svg>
  )
}

function Grid({ view, width, height }: { view: View; width: number; height: number }) {
  // Choose a minor spacing that stays at least 8px apart on screen; majors every metre.
  const minor = [GRID_SIZE, 50, 100, 500].find((s) => s * view.scale >= 8) ?? 1000
  const major = Math.max(100, minor * 5)
  const lines = []
  const x0 = Math.floor(-view.x / view.scale / minor) * minor
  const x1 = (width - view.x) / view.scale
  for (let wx = x0; wx <= x1; wx += minor) {
    const sx = view.x + wx * view.scale
    lines.push(<line key={`x${wx}`} x1={sx} y1={0} x2={sx} y2={height} className={wx % major === 0 ? 'grid major' : 'grid'} />)
  }
  const y0 = Math.floor(-view.y / view.scale / minor) * minor
  const y1 = (height - view.y) / view.scale
  for (let wy = y0; wy <= y1; wy += minor) {
    const sy = view.y + wy * view.scale
    lines.push(<line key={`y${wy}`} x1={0} y1={sy} x2={width} y2={sy} className={wy % major === 0 ? 'grid major' : 'grid'} />)
  }
  return <g>{lines}</g>
}

function Dimension({ wall, scale }: { wall: Wall; scale: number }) {
  const len = wallLength(wall)
  if (len < 1) return null
  const { nx, ny } = wallFrame(wall)
  const gap = wall.thickness / 2 + 12 / scale
  const mx = (wall.a.x + wall.b.x) / 2 + nx * gap
  const my = (wall.a.y + wall.b.y) / 2 + ny * gap
  let angle = (Math.atan2(wall.b.y - wall.a.y, wall.b.x - wall.a.x) * 180) / Math.PI
  if (angle > 90) angle -= 180
  if (angle <= -90) angle += 180
  return (
    <text
      x={mx}
      y={my}
      fontSize={11 / scale}
      transform={`rotate(${angle} ${mx} ${my})`}
      textAnchor="middle"
      dominantBaseline="middle"
      className="dimension"
    >
      {Math.round(len)}
    </text>
  )
}

function OpeningShape({
  plan,
  opening,
  selected,
  preview = false,
}: {
  plan: Plan
  opening: Opening
  selected: boolean
  preview?: boolean
}) {
  const wall = plan.walls.find((w) => w.id === opening.wallId)
  if (!wall) return null
  const { nx, ny } = wallFrame(wall)
  const s = pointAlong(wall, opening.offset - opening.width / 2)
  const e = pointAlong(wall, opening.offset + opening.width / 2)
  const cls = ['opening', opening.kind, selected && 'selected', preview && 'preview'].filter(Boolean).join(' ')

  if (opening.kind === 'window') {
    const k = wall.thickness / 4
    return (
      <g className={cls}>
        <line x1={s.x} y1={s.y} x2={e.x} y2={e.y} strokeWidth={wall.thickness} className="gap" />
        <line x1={s.x + nx * k} y1={s.y + ny * k} x2={e.x + nx * k} y2={e.y + ny * k} className="symbol" />
        <line x1={s.x - nx * k} y1={s.y - ny * k} x2={e.x - nx * k} y2={e.y - ny * k} className="symbol" />
        <line x1={s.x} y1={s.y} x2={e.x} y2={e.y} className="symbol thin" />
      </g>
    )
  }

  // Door: hinge at the start, leaf drawn open at 90°, swing arc back to the far jamb.
  const side = opening.flip ? -1 : 1
  const w = opening.width
  const tip = { x: s.x + nx * side * w, y: s.y + ny * side * w }
  const sweep = side === 1 ? 0 : 1
  return (
    <g className={cls}>
      <line x1={s.x} y1={s.y} x2={e.x} y2={e.y} strokeWidth={wall.thickness} className="gap" />
      <line x1={s.x} y1={s.y} x2={tip.x} y2={tip.y} className="symbol" />
      <path d={`M ${tip.x} ${tip.y} A ${w} ${w} 0 0 ${sweep} ${e.x} ${e.y}`} className="symbol thin" fill="none" />
    </g>
  )
}
