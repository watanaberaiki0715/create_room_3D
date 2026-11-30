import { useMemo, useState } from 'react'
import { layoutPlan } from '../design/layout'
import { STYLES } from '../design/styles'
import { detectRooms } from '../plan/rooms'
import type { Plan } from '../plan/types'
import { Viewer3D } from './Viewer3D'
import type { Design } from './Viewer3D'

const FURNITURE_LABELS: Record<string, string> = {
  sofa: 'ソファ',
  armchair: '1人掛けチェア',
  coffeeTable: 'ローテーブル',
  rug: 'ラグ',
  tvBoard: 'テレビボード',
  shelf: 'シェルフ',
  floorLamp: 'フロアランプ',
  plant: '観葉植物',
  diningTable: 'ダイニングテーブル',
  chair: 'チェア',
  bed: 'ベッド',
  nightstand: 'サイドテーブル',
  desk: 'デスク',
  wardrobe: 'ワードローブ',
}

interface Props {
  plan: Plan
}

/** Several furnished, styled proposals for the current plan, side by side. */
export function Proposals({ plan }: Props) {
  const [round, setRound] = useState(1)
  const [selected, setSelected] = useState<number | null>(null)
  const hasRooms = useMemo(() => detectRooms(plan).length > 0, [plan])

  const designs: Design[] = useMemo(
    () => STYLES.map((style, i) => ({ style, furniture: layoutPlan(plan, style, round * 1000 + i * 97 + 1) })),
    [plan, round],
  )

  if (!hasRooms) {
    return (
      <div className="proposals-empty">
        <p>壁で囲まれた部屋を描くと、ここにインテリアの提案が表示されます。</p>
      </div>
    )
  }

  const regenerate = () => setRound((r) => r + 1)

  if (selected !== null) {
    const d = designs[selected]
    return (
      <div className="proposal-detail">
        <div className="proposal-bar">
          <button onClick={() => setSelected(null)}>← 一覧に戻る</button>
          <StyleInfo design={d} />
          <span className="spacer" />
          <button onClick={regenerate}>配置を変える</button>
        </div>
        <div className="proposal-stage">
          <Viewer3D plan={plan} fitSignal={round} design={d} />
        </div>
        <p className="proposal-items">{summarize(d)}</p>
      </div>
    )
  }

  return (
    <div className="proposals">
      <div className="proposal-bar">
        <strong>インテリアの提案（{designs.length}案）</strong>
        <span className="note">クリックで大きく表示、ドラッグで回転できます。</span>
        <span className="spacer" />
        <button onClick={regenerate}>別の案を出す</button>
      </div>
      <div className="proposal-grid">
        {designs.map((d, i) => (
          <article key={d.style.id} className="proposal-card">
            <div className="proposal-thumb">
              <Viewer3D plan={plan} fitSignal={round} design={d} compact />
            </div>
            <button className="proposal-caption" onClick={() => setSelected(i)}>
              <StyleInfo design={d} />
              <span className="open">大きく見る →</span>
            </button>
          </article>
        ))}
      </div>
    </div>
  )
}

function StyleInfo({ design }: { design: Design }) {
  const p = design.style.palette
  return (
    <span className="style-info">
      <span className="style-name">{design.style.name}</span>
      <span className="swatches" aria-hidden>
        {[p.wall, p.floor, p.fabric, p.accent, p.wood].map((c, i) => (
          <span key={i} className="swatch" style={{ background: c }} />
        ))}
      </span>
      <span className="style-desc">{design.style.description}</span>
    </span>
  )
}

const summarize = (d: Design) => {
  const counts = new Map<string, number>()
  for (const f of d.furniture) counts.set(f.type, (counts.get(f.type) ?? 0) + 1)
  return (
    '配置した家具：' +
    [...counts].map(([t, n]) => (n > 1 ? `${FURNITURE_LABELS[t]}×${n}` : FURNITURE_LABELS[t])).join('、')
  )
}
