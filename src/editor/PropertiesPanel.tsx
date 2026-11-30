import { useState } from 'react'
import type { Dispatch } from 'react'
import { clampOffset, setWallLength, wallLength } from '../plan/geometry'
import type { HistoryAction } from '../plan/history'
import type { Plan } from '../plan/types'
import type { Selection } from './types'

interface Props {
  plan: Plan
  selection: Selection
  dispatch: Dispatch<HistoryAction>
  onDelete: () => void
}

export function PropertiesPanel({ plan, selection, dispatch, onDelete }: Props) {
  if (selection?.kind === 'wall') {
    const wall = plan.walls.find((w) => w.id === selection.id)
    if (!wall) return null
    const update = (next: Plan) => dispatch({ type: 'commit', plan: next })
    return (
      <section className="panel">
        <h2>壁</h2>
        <NumberField
          label="長さ"
          value={Math.round(wallLength(wall))}
          min={10}
          onCommit={(v) => update(setWallLength(plan, wall.id, v))}
        />
        <NumberField
          label="厚さ"
          value={wall.thickness}
          min={1}
          max={60}
          onCommit={(v) =>
            update({ ...plan, walls: plan.walls.map((w) => (w.id === wall.id ? { ...w, thickness: v } : w)) })
          }
        />
        <p className="note">長さを変えると終点側が動き、つながっている壁も一緒に動きます。</p>
        <button className="danger" onClick={onDelete}>
          削除 (Delete)
        </button>
      </section>
    )
  }

  if (selection?.kind === 'opening') {
    const o = plan.openings.find((x) => x.id === selection.id)
    const wall = o && plan.walls.find((w) => w.id === o.wallId)
    if (!o || !wall) return null
    const updateOpening = (patch: Partial<typeof o>) => {
      const merged = { ...o, ...patch }
      const offset = clampOffset(wall, merged.offset, merged.width)
      if (offset === null) return
      dispatch({
        type: 'commit',
        plan: { ...plan, openings: plan.openings.map((x) => (x.id === o.id ? { ...merged, offset } : x)) },
      })
    }
    return (
      <section className="panel">
        <h2>{o.kind === 'door' ? 'ドア' : '窓'}</h2>
        <NumberField label="幅" value={o.width} min={10} max={Math.floor(wallLength(wall))} onCommit={(v) => updateOpening({ width: v })} />
        <NumberField
          label="壁の始点から中心まで"
          value={Math.round(o.offset)}
          min={0}
          onCommit={(v) => updateOpening({ offset: v })}
        />
        {o.kind === 'door' && (
          <label className="toggle">
            <input type="checkbox" checked={o.flip} onChange={(e) => updateOpening({ flip: e.target.checked })} />
            開く向きを反転
          </label>
        )}
        <button className="danger" onClick={onDelete}>
          削除 (Delete)
        </button>
      </section>
    )
  }

  return (
    <section className="panel">
      <h2>使い方</h2>
      <ol className="help">
        <li>
          <b>壁 (W)</b> でクリックしながら部屋の形を描きます。始点に戻ると部屋が閉じます。
        </li>
        <li>
          <b>ドア (D)</b>・<b>窓 (N)</b> で壁の上をクリックして配置します。
        </li>
        <li>
          <b>選択 (V)</b> で壁や開口部を選ぶと、ここで寸法を数値で直せます。
        </li>
      </ol>
      <p className="note">単位はすべてセンチメートルです。編集内容はブラウザに自動保存されます。</p>
      <p className="note">Ctrl+Z で元に戻す、Ctrl+Shift+Z でやり直し。</p>
    </section>
  )
}

/** Remounts when the stored value changes, so the draft text resets. */
function NumberField(props: NumberFieldProps) {
  return <NumberFieldInner key={props.value} {...props} />
}

interface NumberFieldProps {
  label: string
  value: number
  min?: number
  max?: number
  onCommit: (v: number) => void
}

function NumberFieldInner({
  label,
  value,
  min,
  max,
  onCommit,
}: NumberFieldProps) {
  const [text, setText] = useState(String(value))

  const commit = () => {
    const v = Number(text)
    if (!Number.isFinite(v) || (min !== undefined && v < min) || (max !== undefined && v > max)) {
      setText(String(value))
      return
    }
    if (v !== value) onCommit(v)
  }

  return (
    <label className="field">
      <span>{label}</span>
      <span className="input-wrap">
        <input
          type="number"
          value={text}
          min={min}
          max={max}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') {
              setText(String(value))
              ;(e.target as HTMLInputElement).blur()
            }
          }}
        />
        <span className="unit">cm</span>
      </span>
    </label>
  )
}
