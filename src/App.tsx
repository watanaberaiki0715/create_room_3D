import { lazy, Suspense, useEffect, useReducer, useRef, useState } from 'react'
import { Editor } from './editor/Editor'
import { PropertiesPanel } from './editor/PropertiesPanel'
import { TOOL_LABELS } from './editor/types'
import type { Selection, Tool } from './editor/types'
import { removeOpening, removeWall } from './plan/geometry'
import { historyReducer } from './plan/history'
import { samplePlan } from './plan/sample'
import { downloadPlan, loadFromBrowser, parsePlan, saveToBrowser } from './plan/storage'
import { emptyPlan } from './plan/types'
import type { Point } from './plan/types'

// Three.js is large; load it only when the 3D view is shown.
const Viewer3D = lazy(() => import('./viewer/Viewer3D').then((m) => ({ default: m.Viewer3D })))
const Proposals = lazy(() => import('./viewer/Proposals').then((m) => ({ default: m.Proposals })))

const TOOLS: Tool[] = ['select', 'wall', 'door', 'window']

type ViewMode = '2d' | 'split' | '3d' | 'ideas'
const VIEW_MODES: { mode: ViewMode; label: string }[] = [
  { mode: '2d', label: '2D' },
  { mode: 'split', label: '2D + 3D' },
  { mode: '3d', label: '3D' },
  { mode: 'ideas', label: '✨ インテリア提案' },
]

const initialPlan = () => {
  const saved = loadFromBrowser()
  return saved.walls.length > 0 ? saved : samplePlan()
}

export default function App() {
  const [history, dispatch] = useReducer(historyReducer, undefined, () => ({
    past: [],
    present: initialPlan(),
    future: [],
  }))
  const plan = history.present
  const [tool, setTool] = useState<Tool>('wall')
  const [selection, setSelection] = useState<Selection>(null)
  const [showDimensions, setShowDimensions] = useState(true)
  const [fitSignal, setFitSignal] = useState(0)
  const [viewMode, setViewMode] = useState<ViewMode>('split')
  const [cursor, setCursor] = useState<Point | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => saveToBrowser(plan), [plan])

  // Drop selection that no longer exists (after undo, delete, load...).
  const validSelection: Selection =
    selection &&
    (selection.kind === 'wall'
      ? plan.walls.some((w) => w.id === selection.id)
      : plan.openings.some((o) => o.id === selection.id))
      ? selection
      : null

  const deleteSelection = () => {
    if (!validSelection) return
    const next = validSelection.kind === 'wall' ? removeWall(plan, validSelection.id) : removeOpening(plan, validSelection.id)
    dispatch({ type: 'commit', plan: next })
    setSelection(null)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
        return
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        dispatch({ type: 'redo' })
        return
      }
      if (mod) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteSelection()
        return
      }
      if (e.key === 'Escape') setSelection(null)
      const t = TOOLS.find((x) => TOOL_LABELS[x].key.toLowerCase() === e.key.toLowerCase())
      if (t) setTool(t)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const loadPlan = (next: typeof plan, note: string) => {
    dispatch({ type: 'commit', plan: next })
    setSelection(null)
    setFitSignal((n) => n + 1)
    setMessage(note)
  }

  const onImport = async (file: File) => {
    try {
      loadPlan(parsePlan(await file.text()), `「${file.name}」を読み込みました。`)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '読み込みに失敗しました。')
    }
  }

  return (
    <div className="app">
      <header className="toolbar">
        <h1>Create Room 3D</h1>
        <div className="group" role="group" aria-label="ツール">
          {TOOLS.map((t) => (
            <button
              key={t}
              className={tool === t ? 'active' : ''}
              onClick={() => setTool(t)}
              title={`${TOOL_LABELS[t].label} (${TOOL_LABELS[t].key})`}
            >
              {TOOL_LABELS[t].label}
              <kbd>{TOOL_LABELS[t].key}</kbd>
            </button>
          ))}
        </div>
        <div className="group">
          <button onClick={() => dispatch({ type: 'undo' })} disabled={history.past.length === 0} title="元に戻す (Ctrl+Z)">
            元に戻す
          </button>
          <button onClick={() => dispatch({ type: 'redo' })} disabled={history.future.length === 0} title="やり直す (Ctrl+Shift+Z)">
            やり直す
          </button>
        </div>
        <div className="group" role="group" aria-label="表示">
          {VIEW_MODES.map(({ mode, label }) => (
            <button key={mode} className={viewMode === mode ? 'active' : ''} onClick={() => setViewMode(mode)}>
              {label}
            </button>
          ))}
        </div>
        <div className="group">
          <button onClick={() => setFitSignal((n) => n + 1)}>全体表示</button>
          <label className="toggle">
            <input type="checkbox" checked={showDimensions} onChange={(e) => setShowDimensions(e.target.checked)} />
            寸法
          </label>
        </div>
        <div className="group">
          <button onClick={() => loadPlan(emptyPlan(), '新しい間取りを開始しました。')}>新規</button>
          <button onClick={() => loadPlan(samplePlan(), 'サンプルの間取りを読み込みました。')}>サンプル</button>
          <button onClick={() => downloadPlan(plan)}>書き出し</button>
          <button onClick={() => fileInput.current?.click()}>読み込み</button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void onImport(f)
              e.target.value = ''
            }}
          />
        </div>
      </header>

      <main className={viewMode === 'ideas' ? 'workspace no-sidebar' : 'workspace'}>
        <div className={`views view-${viewMode}`}>
          {viewMode === 'ideas' && (
            <div className="pane">
              <Suspense fallback={<p className="viewer-note">読み込み中…</p>}>
                <Proposals plan={plan} />
              </Suspense>
            </div>
          )}
          {(viewMode === '2d' || viewMode === 'split') && (
            <div className="pane">
              <Editor
                plan={plan}
                dispatch={dispatch}
                tool={tool}
                selection={validSelection}
                onSelect={setSelection}
                showDimensions={showDimensions}
                fitSignal={fitSignal}
                onCursor={setCursor}
              />
            </div>
          )}
          {(viewMode === '3d' || viewMode === 'split') && (
            <div className="pane">
              <Suspense fallback={<p className="viewer-note">3Dビューを読み込み中…</p>}>
                <Viewer3D plan={plan} fitSignal={fitSignal} />
              </Suspense>
            </div>
          )}
        </div>
{viewMode !== 'ideas' && (
        <aside className="sidebar">
          <PropertiesPanel plan={plan} selection={validSelection} dispatch={dispatch} onDelete={deleteSelection} />
        </aside>
        )}
      </main>

      <footer className="statusbar">
        <span>{TOOL_LABELS[tool].hint}</span>
        <span className="spacer" />
        {message && (
          <span className="message" onClick={() => setMessage(null)}>
            {message}
          </span>
        )}
        <span>
          壁 {plan.walls.length} ・ ドア {plan.openings.filter((o) => o.kind === 'door').length} ・ 窓{' '}
          {plan.openings.filter((o) => o.kind === 'window').length}
        </span>
        <span className="coords">{cursor ? `x ${Math.round(cursor.x)} / y ${Math.round(cursor.y)} cm` : '自動保存中'}</span>
      </footer>
    </div>
  )
}
