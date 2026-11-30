export type Tool = 'select' | 'wall' | 'door' | 'window'

export type Selection = { kind: 'wall'; id: string } | { kind: 'opening'; id: string } | null

export const TOOL_LABELS: Record<Tool, { label: string; key: string; hint: string }> = {
  select: {
    label: '選択',
    key: 'V',
    hint: 'クリックで選択、壁の端点や開口部はドラッグで移動。何もない所をドラッグで画面移動、ホイールで拡大縮小。',
  },
  wall: {
    label: '壁',
    key: 'W',
    hint: 'クリックで壁を連続して描きます。始点をクリック・ダブルクリック・Esc・右クリックで終了。Shiftを押すと角度スナップを解除。',
  },
  door: { label: 'ドア', key: 'D', hint: '壁の上をクリックしてドアを配置します。' },
  window: { label: '窓', key: 'N', hint: '壁の上をクリックして窓を配置します。' },
}
