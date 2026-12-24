// The deck: shows the top three cards, owns the engine state, and sends each decision once through the app's
// decision service (drag, heart, buttons and keyboard all end in commit()). Exposes fling/undo/details via apiRef.
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { useApp } from '../state/AppContext.jsx'
import { getPlacePhoto } from '../api/photos.js'
import { AnimatePresence } from 'motion/react'
import { initialEngine, reduce } from './engine.js'
import DestinationCard from './DestinationCard.jsx'

export default function SwipeStack({ feed, mode, profile, onDetails, apiRef, dragX, onDecision, onProgress, className = '' }) {
  const { decide, undoDecision, announce } = useApp()
  const ids = feed.map((p) => p.id)
  const idsKey = ids.join('|')
  const [state, setState] = useState(() => initialEngine(ids))
  const stateRef = useRef(state)
  const dispatch = useCallback((action) => {
    const next = reduce(stateRef.current, action)
    if (next !== stateRef.current) { stateRef.current = next; setState(next) }
    return next
  }, [])

  // new feed (filters, mode, region) → fresh deck
  useEffect(() => { if (stateRef.current.ids.join('|') !== idsKey) dispatch({ type: 'reset', ids }) }, [idsKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { onProgress?.(state.index, state.history) }, [state.index, state.history]) // eslint-disable-line react-hooks/exhaustive-deps

  const exitDir = useRef('right')
  const boxRef = useRef(null)
  const [width, setWidth] = useState(360)
  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return undefined
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const byId = new Map(feed.map((p) => [p.id, p]))
  const visible = state.ids.slice(state.index, state.index + 3).map((id) => byId.get(id)).filter(Boolean)
  const top = visible[0]

  // preload the next photos so the next card never shows a blank
  useEffect(() => {
    feed.slice(state.index + 1, state.index + 4).forEach((p) => getPlacePhoto(p).then((ph) => { if (ph?.url) { const i = new Image(); i.src = ph.url } }).catch(() => {}))
  }, [state.index, idsKey]) // eslint-disable-line react-hooks/exhaustive-deps

  /** The single write path. → true if this card's decision was accepted now. */
  const commit = useCallback((id, dir) => {
    const before = stateRef.current
    const next = dispatch({ type: 'commit', id, dir })
    if (next === before) return false
    exitDir.current = dir
    dispatch({ type: 'advance', id }) // the next card is live at once; this one animates out on its own
    const decision = dir === 'right' ? 'save' : 'skip'
    decide(id, decision)
    try { navigator.vibrate?.(decision === 'save' ? 12 : 6) } catch { /* not supported */ }
    const place = byId.get(id)
    announce?.(decision === 'save' ? `Saved ${place?.name}` : `Skipped ${place?.name}`)
    onDecision?.(place, decision)
    return true
  }, [dispatch, decide, announce, onDecision, idsKey]) // eslint-disable-line react-hooks/exhaustive-deps


  const cards = useRef({})
  useImperativeHandle(apiRef, () => ({
    fling: (dir) => { const t = stateRef.current.ids[stateRef.current.index]; cards.current[t]?.fling(dir) },
    undo: () => {
      const before = stateRef.current
      const next = dispatch({ type: 'undo' })
      if (next === before) return false
      undoDecision()
      announce?.('Brought back the last card')
      setTimeout(() => dispatch({ type: 'settled' }), 450)
      return true
    },
    details: () => { const t = stateRef.current.ids[stateRef.current.index]; if (t) onDetails(byId.get(t)) },
    canUndo: () => stateRef.current.history.length > 0,
    top: () => byId.get(stateRef.current.ids[stateRef.current.index]) || null,
    state: () => stateRef.current,
  }), [dispatch, undoDecision, announce, onDetails, idsKey]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={boxRef} className={`relative h-full w-full ${className}`} data-testid="swipe-stack" data-index={state.index} data-phase={state.phase} data-count={state.ids.length}>
      <AnimatePresence custom={exitDir.current}>
      {visible.map((p, i) => (
        <DestinationCard
          key={p.id}
          ref={(h) => { if (h) cards.current[p.id] = h; else delete cards.current[p.id] }}
          place={p}
          isTop={i === 0}
          stackIndex={i}
          mode={mode}
          profile={profile}
          width={width}
          dragX={i === 0 ? dragX : undefined}
          returnFrom={i === 0 ? state.returnFrom : null}
          onCommit={commit}
          onDetails={onDetails}
        />
      )).reverse()}
      </AnimatePresence>
      {top && <p className="sr-only" aria-live="polite">{`Card ${state.index + 1} of ${state.ids.length}: ${top.name}`}</p>}
      {!top && state.ids.length > 0 && <div data-testid="deck-empty" className="sr-only">No more cards</div>}
    </div>
  )
}
