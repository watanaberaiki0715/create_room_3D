import type { Plan } from './types'

export interface History {
  past: Plan[]
  present: Plan
  future: Plan[]
}

export type HistoryAction =
  /** A new undoable change. */
  | { type: 'commit'; plan: Plan }
  /** Update the present without a new undo step (used while dragging after a commit). */
  | { type: 'replace'; plan: Plan }
  | { type: 'undo' }
  | { type: 'redo' }
  /** Load a plan and clear the undo history. */
  | { type: 'reset'; plan: Plan }

const LIMIT = 200

export const historyReducer = (h: History, action: HistoryAction): History => {
  switch (action.type) {
    case 'commit':
      if (action.plan === h.present) return h
      return { past: [...h.past, h.present].slice(-LIMIT), present: action.plan, future: [] }
    case 'replace':
      return { ...h, present: action.plan }
    case 'undo': {
      const prev = h.past[h.past.length - 1]
      if (!prev) return h
      return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] }
    }
    case 'redo': {
      const [next, ...rest] = h.future
      if (!next) return h
      return { past: [...h.past, h.present], present: next, future: rest }
    }
    case 'reset':
      return { past: [], present: action.plan, future: [] }
  }
}
