// Phone layout for Discover: the card deck fills the whole screen.
// Top: glass buttons (group, undo, filters) and a Popular / Quiet pill.
// Middle: ImmersiveCard stack. Bottom: the app's floating glass tab bar.
// All state and handlers come from SwipeDeck, so behaviour is identical to desktop.
import { lazy, Suspense, useEffect, useState } from 'react'
import RegionChip from './RegionChip.jsx'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Users, SlidersHorizontal, Undo2, X, Heart, RotateCcw, Check, List } from 'lucide-react'
import { setA11yPref } from '../state/a11yPrefs.js'
import { useApp } from '../state/AppContext.jsx'
import { CATEGORY_FILTERS, BUDGET_ANY, tipsFor } from '../utils/feedRules.js'
import { NEEDS } from '../utils/needs.js'
import ImmersiveCard, { PlaceArt } from './ImmersiveCard.jsx'
import { usePlacePhoto } from '../api/photos.js'
import DataSourcePill from './DataSourcePill.jsx'
import LiveClock from './LiveClock.jsx'
import { ErrorState, errorText, inr, CategoryTips } from './ui.jsx'
import { useMediaQuery } from '../utils/useMediaQuery.js'

// The 3D guide loads separately (Three.js is large) so the cards show first.
const RobotStage = lazy(() => import('./RobotStage.jsx'))

const RADII = [
  { id: null, label: 'Any' },
  { id: 1, label: '1 km' },
  { id: 3, label: '3 km' },
  { id: 10, label: '10 km' },
]

function GlassBtn({ label, onClick, children, badge, disabled }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} disabled={disabled}
      className="relative grid h-12 w-12 place-items-center rounded-full bg-white/10 text-gold-100 ring-1 ring-gold-200/25 backdrop-blur-xl transition active:scale-90 disabled:opacity-35">
      {children}
      {badge ? <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#8c2f39] px-1 text-[11px] font-bold ring-2 ring-[#06201a]">{badge}</span> : null}
    </button>
  )
}

export default function MobileDiscover({
  feed, index, visible, top, loading, loadError, load, mode, setMode,
  budgetMax, setBudgetMax, categories, toggleCategory, radiusKm, setRadiusKm,
  cardRef, handleSwiped, dragX, setDetailsFor, undo, canUndo, burst, setBurst, openGroup, savedThisRound, robotRef,
}) {
  const { profile, setProfile, toggleNeed, focusFacilityOnMap, setImmersive } = useApp()
  const [sheet, setSheet] = useState(false)
  // Show the 3D guide above the card when the phone screen is tall enough.
  const showRobot = useMediaQuery('(min-height: 700px)')
  const deckTop = showRobot ? 'top-[calc(max(12px,env(safe-area-inset-top))+132px)]' : 'top-[calc(max(12px,env(safe-area-inset-top))+64px)]'

  // Hide the normal phone header and preset bar while this screen is up.
  useEffect(() => {
    setImmersive(true)
    return () => setImmersive(false)
  }, [setImmersive])

  const filtersOn = profile.length + (categories.includes('all') ? 0 : categories.length) + (radiusKm ? 1 : 0) + (budgetMax < 3000 ? 1 : 0)

  return (
    <div className="fixed inset-0 z-10 overflow-hidden bg-[#06201a] font-display text-white">
      {/* blurred backdrop taken from the current card */}
      <AnimatePresence>
        {top && (
          <motion.div key={top.id} className="absolute inset-0 scale-125 blur-3xl" initial={{ opacity: 0 }} animate={{ opacity: 0.55 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }} aria-hidden>
            <BackdropArt place={top} />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="absolute inset-0 bg-linear-to-b from-black/40 via-transparent to-black/70" aria-hidden />
      {showRobot && <div className="absolute inset-x-0 top-0 h-[300px] bg-linear-to-b from-[#06201a] via-[#06201a]/95 to-transparent" aria-hidden />}

      {/* top bar */}
      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-4 pt-[max(12px,env(safe-area-inset-top))]">
        <div className="flex gap-2">
          <GlassBtn label="Group Swipe" onClick={openGroup}><Users size={20} aria-hidden /></GlassBtn>
          <GlassBtn label="Undo last swipe" onClick={undo} disabled={!canUndo}><Undo2 size={19} aria-hidden /></GlassBtn>
        </div>
        <div role="tablist" aria-label="Discovery mode" className="flex rounded-full bg-white/10 p-1 ring-1 ring-white/15 backdrop-blur-xl">
          {[['popular', 'For you'], ['quiet', 'Quiet']].map(([id, label]) => (
            <button key={id} role="tab" type="button" aria-selected={mode === id} onClick={() => setMode(id)}
              className={`min-h-10 rounded-full px-4 text-sm font-semibold transition ${mode === id ? 'bg-gold-500 text-brand-900' : 'text-gold-100/80'}`}>
              {label}
            </button>
          ))}
        </div>
        <GlassBtn label="Filters and access needs" onClick={() => setSheet(true)} badge={filtersOn}><SlidersHorizontal size={19} aria-hidden /></GlassBtn>
      </header>

      {/* live time in the region (IST), under the Group / Undo buttons; with regions on, the region chip too */}
      <div className="pointer-events-none absolute left-4 z-20 flex items-center gap-2 top-[calc(max(12px,env(safe-area-inset-top))+56px)]">
        <LiveClock variant="glass" />
        <RegionChip variant="glass" className="pointer-events-auto" />
      </div>

      {/* 3D Pulse Pin: leans with your swipe and reacts to save/skip/flip */}
      {showRobot && (
        <div className="pointer-events-none absolute inset-x-0 z-[5] top-[calc(max(12px,env(safe-area-inset-top))+30px)] h-[112px]">
          <Suspense fallback={null}>
            <RobotStage ref={robotRef} className="mx-auto h-full w-[200px]" />
          </Suspense>
        </div>
      )}

      {/* deck */}
      <div className={`absolute inset-x-3 z-10 ${deckTop} bottom-[calc(env(safe-area-inset-bottom)+92px)]`} style={{ perspective: 1400 }}>
        {loading ? (
          <div className="grid h-full place-items-center rounded-[34px] bg-white/5 ring-1 ring-white/10">
            <div className="robot-loader relative !left-auto !top-auto !translate-x-0 !translate-y-0" role="status" aria-label="Loading places" />
          </div>
        ) : loadError ? (
          <div className="grid h-full place-items-center rounded-[34px] bg-white/5 p-6 ring-1 ring-white/10">
            <ErrorState dark title="Couldn't load places" message={errorText(loadError)} onRetry={load} />
          </div>
        ) : top ? (
          <>
            {visible.map((p, i) => (
              <ImmersiveCard
                key={p.id}
                ref={cardRef(p.id)}
                place={p}
                mode={mode}
                profile={profile}
                isTop={i === 0}
                stackIndex={i}
                onSwiped={handleSwiped}
                onDragX={(v) => { dragX.set(v); robotRef?.current?.setDrag(v) }}
                onFlip={() => robotRef?.current?.react('flip')}
                onDetails={() => setDetailsFor(p)}
                onRoute={() => focusFacilityOnMap(p.id, { route: true })}
              />
            )).reverse()}
            <p className="sr-only" aria-live="polite">{`Card ${index + 1} of ${feed.length}`}</p>
          </>
        ) : (
          <div className="grid h-full place-items-center rounded-[34px] bg-white/5 p-8 text-center ring-1 ring-white/10">
            <div>
              <p className="text-2xl font-semibold">{feed.length ? "That's every place" : 'No places match'}</p>
              <p className="mt-2 text-sm text-white/70">
                {feed.length ? `You saved ${savedThisRound} this round. See them in Saved.` : 'Try fewer filters or a wider distance.'}
              </p>
              <div className="mt-5 flex justify-center gap-2">
                <button type="button" onClick={load} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-gold-500 px-5 font-semibold text-brand-900"><RotateCcw size={17} aria-hidden />Start over</button>
                {!feed.length && <button type="button" onClick={() => setSheet(true)} className="min-h-12 rounded-full px-5 font-semibold ring-1 ring-white/25">Filters</button>}
              </div>
            </div>
          </div>
        )}

        {/* heart burst on save */}
        <AnimatePresence>
          {burst && (
            <motion.div key={burst} className="pointer-events-none absolute inset-0 z-20" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.9, delay: 0.3 }} onAnimationComplete={() => setBurst(null)} aria-hidden>
              {[...Array(8)].map((_, i) => (
                <motion.span key={i} className="absolute left-1/2 top-1/2 text-[#34d399] drop-shadow-[0_0_10px_rgba(52,211,153,.75)]" initial={{ x: 0, y: 0, scale: 0.4 }}
                  animate={{ x: Math.cos((i / 8) * Math.PI * 2) * 120, y: Math.sin((i / 8) * Math.PI * 2) * 120 - 30, scale: 1 }} transition={{ duration: 0.65 }}>
                  <Heart size={i % 2 ? 22 : 30} fill="currentColor" />
                </motion.span>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* filter sheet — portalled to <body> so it sits above the floating tab bar */}
      {createPortal(<AnimatePresence>
        {sheet && (
          <motion.div className="fixed inset-0 z-[70] flex items-end bg-black/60 font-display text-white" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setSheet(false)} role="dialog" aria-modal="true" aria-label="Filters">
            <motion.div onClick={(e) => e.stopPropagation()} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 30, stiffness: 300 }}
              className="max-h-[85dvh] w-full overflow-y-auto rounded-t-[32px] bg-[#0b2a23] p-5 pb-[calc(env(safe-area-inset-bottom)+20px)] ring-1 ring-white/10">
              <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/20" aria-hidden />
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-semibold">Filters</h2>
                <button type="button" onClick={() => setSheet(false)} aria-label="Close filters" className="grid h-11 w-11 place-items-center rounded-full bg-white/10"><X size={18} aria-hidden /></button>
              </div>
              <button type="button" onClick={() => { setSheet(false); setA11yPref('listView', true) }}
                className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white/10 text-sm font-semibold ring-1 ring-white/15">
                <List size={17} aria-hidden /> Show as a list (no swiping)
              </button>

              <section className="mt-4">
                <h3 className="text-sm font-semibold text-white/70">I'm travelling with</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  <SheetChip active={!profile.length} onClick={() => setProfile([])}>Standard</SheetChip>
                  {NEEDS.map((n) => (
                    <SheetChip key={n.id} active={profile.includes(n.id)} onClick={() => toggleNeed(n.id)}>{n.label}</SheetChip>
                  ))}
                </div>
              </section>

              <section className="mt-5">
                <h3 className="flex justify-between text-sm font-semibold text-white/70"><span>Budget per stop</span><span className="text-white">{budgetMax >= BUDGET_ANY ? 'Any' : inr(budgetMax)}</span></h3>
                <input type="range" min={100} max={3000} step={100} value={budgetMax} onChange={(e) => setBudgetMax(Number(e.target.value))}
                  className="mt-2 h-10 w-full accent-[#f8c42e]" aria-label="Budget per stop" aria-valuetext={budgetMax >= BUDGET_ANY ? 'Any budget' : `${budgetMax} rupees`} />
              </section>

              <section className="mt-3">
                <h3 className="text-sm font-semibold text-white/70">Distance</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {RADII.map((r) => <SheetChip key={String(r.id)} active={radiusKm === r.id} onClick={() => setRadiusKm(r.id)}>{r.label}</SheetChip>)}
                </div>
              </section>

              <section className="mt-5">
                <h3 className="text-sm font-semibold text-white/70">Categories</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {CATEGORY_FILTERS.map((c) => <SheetChip key={c.id} active={categories.includes(c.id)} onClick={() => toggleCategory(c.id)}>{c.label}</SheetChip>)}
                </div>
                <CategoryTips tips={tipsFor(categories)} dark className="mt-3" />
              </section>

              <div className="mt-6 flex items-center justify-between gap-3">
                <DataSourcePill />
                <button type="button" onClick={() => setSheet(false)} className="min-h-12 rounded-full bg-gold-500 px-6 font-semibold text-brand-900">Show places</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>, document.body)}
    </div>
  )
}

function SheetChip({ active, onClick, children }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium ring-1 transition ${active ? 'bg-gold-300 text-[#06201a] ring-gold-300' : 'bg-white/[.06] text-white/85 ring-white/15'}`}>
      {active && <Check size={14} aria-hidden />} {children}
    </button>
  )
}

/** Blurred copy of the current card's photo (or art) behind the deck. */
function BackdropArt({ place }) {
  const photo = usePlacePhoto(place)
  return <PlaceArt place={place} photo={photo} />
}
