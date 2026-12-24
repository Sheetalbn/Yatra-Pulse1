// Swipe engine rules: pure functions, no React. The deck component drives them; tests check them.
//
// Phases: idle → dragging → (returning → idle) | (exiting → idle after 'advance')
//         undoing → idle after 'settled'
// A decision is committed once per card: the first 'commit' for the top card wins, every later one is ignored, and
// 'advance' only moves past a card that was committed. So a drag plus a button press, a double tap, or an animation
// finishing twice can never write twice or skip a card.

export const PHYSICS = {
  dismissFraction: 0.28, // of card width
  flickVelocity: 700, // px/s
  upDistance: 110, // px, for details
  maxRotate: 12, // degrees
  spring: { type: 'spring', stiffness: 280, damping: 26 },
  backScale: [1, 0.96, 0.92], // stacked cards under the top one
}

/** → 'right' | 'left' | 'up' | null */
export function resolveRelease({ x, y, vx, vy, width }) {
  const w = Math.max(240, width || 360)
  if (-y > PHYSICS.upDistance && Math.abs(y) > Math.abs(x) * 1.4) return 'up'
  if (-vy > PHYSICS.flickVelocity && Math.abs(vy) > Math.abs(vx) * 1.4 && -y > 40) return 'up'
  if (Math.abs(x) >= w * PHYSICS.dismissFraction) return x > 0 ? 'right' : 'left'
  if (Math.abs(vx) >= PHYSICS.flickVelocity && Math.sign(vx) === Math.sign(x) && Math.abs(x) > 24) return vx > 0 ? 'right' : 'left'
  return null
}

export const initialEngine = (ids = []) => ({ ids, index: 0, phase: 'idle', committed: null, pendingWrite: null, history: [], returnFrom: null })

export function reduce(s, a) {
  const top = s.ids[s.index]
  switch (a.type) {
    case 'drag':
      return s.phase === 'idle' || s.phase === 'returning' ? { ...s, phase: 'dragging' } : s
    case 'release':
      return s.phase === 'dragging' ? { ...s, phase: 'returning' } : s
    case 'settled':
      return s.phase === 'returning' || s.phase === 'undoing' ? { ...s, phase: 'idle', returnFrom: null } : s
    case 'commit': {
      if (!top || a.id !== top || s.committed === a.id) return s
      const decision = a.dir === 'right' ? 'save' : 'skip'
      return { ...s, phase: 'exiting', committed: a.id, pendingWrite: { id: a.id, decision }, history: [...s.history, { id: a.id, dir: a.dir }] }
    }
    case 'advance':
      if (s.committed !== a.id || top !== a.id) return s
      return { ...s, index: s.index + 1, phase: 'idle', committed: null }
    case 'undo': {
      if (!s.history.length || s.phase === 'exiting') return s
      const last = s.history[s.history.length - 1]
      return { ...s, index: Math.max(0, s.index - 1), phase: 'undoing', history: s.history.slice(0, -1), returnFrom: last.dir, committed: null, pendingWrite: null }
    }
    case 'reset':
      return initialEngine(a.ids)
    default:
      return s
  }
}
