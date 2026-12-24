import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useMotionValue } from 'framer-motion'
import { Compass, Navigation, Heart, Info, Flame, Leaf, SlidersHorizontal, RotateCcw, Undo2, Users, X, MapPin, Droplets, Toilet, IndianRupee, Loader2, Map as MapIcon, Flag, List } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { getDiscoveryFeed, recordSwipe, recordView, getNearbyFacilities, getBenchmarks } from '../api/client.js'
import { CATEGORY_FILTERS, BUDGET_ANY, budgetText, tipsFor } from '../utils/feedRules.js'
import { FACILITY_TYPES } from '../utils/mobilityRules.js'
import { formatWalk } from '../utils/geo.js'
import SwipeCard, { SwipeButtons } from './SwipeCard.jsx'
import GroupSwipe from './GroupSwipe.jsx'
import StoryPlayer from './StoryPlayer.jsx'
import { Chip, DataBadge, AccessBadges, placeSpend, PlaceNotes, CategoryTips, inr, ErrorState, errorText, EmeraldPanel, WebsiteLink, AddressLine } from './ui.jsx'
import AccessFacts from './AccessFacts.jsx'
import PlaceList from './PlaceList.jsx'
import RegionComingSoon from './RegionComingSoon.jsx'
import { useRegion } from '../regions/current.js'
import { regionLabel } from '../regions/registry.js'
import { useA11yPrefs, setA11yPref } from '../state/a11yPrefs.js'
import ReportStatus from './ReportStatus.jsx'
import MobileDiscover from './MobileDiscover.jsx'
import { useMediaQuery, PHONE_QUERY } from '../utils/useMediaQuery.js'

// Three.js is ~500 KB: load the Pulse Pin mascot separately so the cards appear first.
const RobotStage = lazy(() => import('./RobotStage.jsx'))

const RADII = [
  { id: null, label: 'Any distance' },
  { id: 1, label: '1 km' },
  { id: 3, label: '3 km' },
  { id: 10, label: '10 km' },
]

export default function SwipeDeck() {
  const { profile, userLocation, savedIds, saveOnly, announce, group } = useApp()
  const [mode, setMode] = useState('popular')
  const [budgetMax, setBudgetMax] = useState(3000)
  const [categories, setCategories] = useState(['all'])
  const [radiusKm, setRadiusKm] = useState(null)
  const [showFilters, setShowFilters] = useState(false)
  const [feed, setFeed] = useState([])
  const [loading, setLoading] = useState(true)
  const [index, setIndex] = useState(0)
  const [history, setHistory] = useState([]) // [{ id, dir }]
  const [detailsFor, setDetailsFor] = useState(null)
  const [groupOpen, setGroupOpen] = useState(Boolean(group))
  const isPhone = useMediaQuery(PHONE_QUERY)
  const { listView } = useA11yPrefs()
  const { setDarkPage } = useApp()
  const region = useRegion()
  const comingSoon = region?.status !== 'live'
  // Desktop Discover: paint the whole page emerald (no ivory strips around the hero).
  useEffect(() => {
    setDarkPage(!isPhone && !groupOpen && !listView && !comingSoon)
    return () => setDarkPage(false)
  }, [isPhone, groupOpen, listView, setDarkPage, comingSoon])
  // One handle per card, keyed by place id. (A single shared ref broke after the
  // first swipe: the departing card cleared it after the new top card had set it.)
  const handles = useRef({})
  const cardRef = (id) => (h) => { if (h) handles.current[id] = h; else if (handles.current[id]) delete handles.current[id] }
  const topIdRef = useRef(null)
  const topHandle = () => handles.current[topIdRef.current]
  const robotRef = useRef(null)
  const deckRef = useRef(null)
  const dragX = useMotionValue(0) // shared with the buttons so they react to the drag
  const [burst, setBurst] = useState(null) // heart burst after a save

  const [loadError, setLoadError] = useState(null)
  const { dataVersion } = useApp()
  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const data = await getDiscoveryFeed({ mode, budgetMax, categories, radiusKm, userLocation })
      setFeed(data)
      setIndex(0)
      setHistory([])
    } catch (e) {
      setLoadError(e)
      setFeed([])
    } finally {
      setLoading(false)
    }
  }, [mode, budgetMax, categories, radiusKm, userLocation, dataVersion]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setTimeout(load, 150) // debounce slider drags
    return () => clearTimeout(t)
  }, [load])

  // After a report, refresh each card's community data in place (keeps your position in the deck).
  const { reportsVersion } = useApp()
  const firstVersion = useRef(reportsVersion)
  useEffect(() => {
    if (reportsVersion === firstVersion.current) return
    getDiscoveryFeed({ mode, budgetMax, categories, radiusKm, userLocation }).then((fresh) => {
      const byId = new Map(fresh.map((p) => [p.id, p]))
      setFeed((cur) => cur.map((p) => (byId.has(p.id) ? { ...p, ...byId.get(p.id), fairness_pick: p.fairness_pick } : p)))
    }).catch(() => { /* keep the current cards; the next load will retry */ })
  }, [reportsVersion]) // eslint-disable-line react-hooks/exhaustive-deps

  const top = feed[index]
  topIdRef.current = top?.id ?? null
  const visible = feed.slice(index, index + 3)

  // Count a view when a capped hidden gem reaches the top of the deck.
  useEffect(() => {
    if (top?.daily_exposure_cap != null && !top.at_calm_limit) recordView(top.id)
  }, [top?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSwiped = useCallback(
    (dir) => {
      const place = feed[index]
      if (!place) return
      recordSwipe(place.id, dir)
      if (dir === 'right') saveOnly(place.id)
      setHistory((h) => [...h, { id: place.id, dir }])
      dragX.set(0)
      robotRef.current?.setDrag(0)
      robotRef.current?.react(dir === 'right' ? 'save' : 'skip')
      if (dir === 'right') setBurst(Date.now())
      setIndex((i) => i + 1)
      announce(dir === 'right' ? `Saved ${place.name}` : `Skipped ${place.name}`)
    },
    [feed, index, saveOnly, announce],
  )

  const swipe = useCallback((dir) => topHandle()?.swipe(dir), []) // eslint-disable-line react-hooks/exhaustive-deps

  // ← / → arrow keys
  useEffect(() => {
    if (groupOpen) return
    const onKey = (e) => {
      if (detailsFor || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
      if (e.key === 'ArrowRight') { e.preventDefault(); swipe('right') }
      if (e.key === 'ArrowLeft') { e.preventDefault(); swipe('left') }
      if (e.key === 'ArrowUp') { e.preventDefault(); topHandle()?.flip() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [swipe, detailsFor, groupOpen])

  const undo = () => {
    if (!history.length) return
    setHistory((h) => h.slice(0, -1))
    setIndex((i) => Math.max(0, i - 1))
    announce('Brought back the last card')
  }

  const toggleCategory = (id) => {
    if (id === 'all') return setCategories(['all'])
    setCategories((prev) => {
      const next = prev.filter((c) => c !== 'all')
      const out = next.includes(id) ? next.filter((c) => c !== id) : [...next, id]
      return out.length ? out : ['all']
    })
  }

  const savedThisRound = history.filter((h) => h.dir === 'right').length

  // A region without surveyed places has nothing to swipe: say so honestly (never another region's cards).
  if (comingSoon) return <RegionComingSoon screen="discover" />

  if (groupOpen) return <GroupSwipe onClose={() => setGroupOpen(false)} />

  if (listView) {
    return (
      <>
        <PlaceList feed={feed} loading={loading} mode={mode} setMode={setMode} categories={categories} toggleCategory={toggleCategory}
          onDetails={setDetailsFor} onCards={() => setA11yPref('listView', false)} />
        <AnimatePresence>
          {detailsFor && <DetailsDrawer place={detailsFor} onClose={() => setDetailsFor(null)} onSave={() => { saveOnly(detailsFor.id); announce(`Saved ${detailsFor.name}`); setDetailsFor(null) }} />}
        </AnimatePresence>
      </>
    )
  }

  if (isPhone) {
    return (
      <>
        <MobileDiscover
          feed={feed} index={index} visible={visible} top={top} loading={loading} loadError={loadError} load={load}
          mode={mode} setMode={setMode} budgetMax={budgetMax} setBudgetMax={setBudgetMax} categories={categories}
          toggleCategory={toggleCategory} radiusKm={radiusKm} setRadiusKm={setRadiusKm} cardRef={cardRef}
          handleSwiped={handleSwiped} dragX={dragX} setDetailsFor={setDetailsFor} undo={undo} canUndo={history.length > 0}
          burst={burst} setBurst={setBurst} openGroup={() => setGroupOpen(true)} savedThisRound={savedThisRound}
          robotRef={robotRef}
        />
        <AnimatePresence>
          {detailsFor && <DetailsDrawer place={detailsFor} onClose={() => setDetailsFor(null)} onSave={() => { setDetailsFor(null); swipe('right') }} />}
        </AnimatePresence>
      </>
    )
  }

  const startSwiping = () => {
    deckRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setTimeout(() => deckRef.current?.querySelector('article button')?.focus({ preventScroll: true }), 500)
  }

  return (
    <>
    <div className="yp-stage relative -mx-3 -mt-4 overflow-hidden px-3 pb-8 font-display text-white md:-mx-8 md:-mt-6 md:px-8">
      {/* ================= Hero: copy + 3D guide ================= */}
      <section className="yp-hero relative z-[2] mx-auto grid max-w-[1344px] items-center gap-2 pt-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:pt-8" aria-label="Welcome">
        <Suspense fallback={<div className="relative h-[280px] sm:h-[340px] md:order-2 md:h-[440px]"><div className="robot-loader absolute left-1/2 top-1/2" /></div>}>
          <RobotStage ref={robotRef} className="h-[280px] sm:h-[340px] md:order-2 md:h-[440px]" />
        </Suspense>
        <div className="yp-copy mx-auto max-w-[600px] text-center md:order-1 md:mx-0 md:text-left">
          <h1 className="reveal d1 text-[clamp(36px,9.2vw,56px)] font-bold leading-[1.04] tracking-[-0.025em] md:text-[clamp(38px,3.6vw,56px)]">
            {(() => { const [first, ...rest] = regionLabel(region, 'discover_title').split(' '); return <>{first}<br />{rest.join(' ')}</> })()}
          </h1>
          <p className="reveal d2 mt-4 text-[clamp(17px,1.65vw,22px)] leading-[1.55] text-[#b7c6bd] md:mt-[26px]">
            Swipe right to save a place, left to skip it.
          </p>
          <div className="reveal d3 mt-[26px] flex flex-wrap items-center justify-center gap-3 md:mt-9 md:justify-start">
            <button type="button" onClick={startSwiping} className="btn-try">Start swiping</button>
            <button type="button" onClick={() => setGroupOpen(true)}
              className="inline-flex h-[54px] items-center gap-2 rounded-full px-6 text-base font-semibold text-[#e9e1cc] ring-1 ring-white/15 transition hover:bg-white/5 hover:text-white">
              <Users size={18} aria-hidden /> Group Swipe
            </button>
          </div>
        </div>
      </section>

      <div ref={deckRef} className="relative z-[2] mx-auto mt-8 grid max-w-6xl scroll-mt-28 gap-6 lg:grid-cols-[1fr_380px]">
        {/* -------- Left: controls + deck -------- */}
        <div className="mx-auto w-full min-w-0 max-w-md lg:max-w-none">
          {/* Mode toggle */}
          <div role="tablist" aria-label="Discovery mode" className="grid grid-cols-2 gap-1 rounded-2xl bg-white/[.06] p-1 ring-1 ring-white/10">
            {[
              { id: 'popular', label: 'Most Popular', Icon: Flame },
              { id: 'quiet', label: 'Quiet & Local', Icon: Leaf },
            ].map(({ id, label, Icon }) => (
              <button key={id} role="tab" type="button" aria-selected={mode === id} onClick={() => setMode(id)}
                className={`flex min-h-12 items-center justify-center gap-2 rounded-xl text-sm font-bold transition ${
                  mode === id ? 'bg-gold-500 text-brand-900 shadow-sm' : 'text-[#e9e1cc] hover:text-white'
                }`}>
                <Icon size={18} className={id === 'popular' ? 'text-orange-500' : 'text-teal-600'} aria-hidden />
                {label}
              </button>
            ))}
          </div>

          {/* Filters */}
          <div className="mt-3">
            <button type="button" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-[#e9e1cc] hover:bg-white/5 hover:text-white">
              <SlidersHorizontal size={18} aria-hidden /> Filters
              <span className="text-[#b7c6bd]">· {budgetText(budgetMax)} · {radiusKm ? `${radiusKm} km` : 'any distance'}</span>
            </button>
            {showFilters && (
              <div className="mt-2 space-y-4 rounded-2xl bg-white/[.06] p-4 ring-1 ring-white/10">
                <label className="block">
                  <span className="flex justify-between text-sm font-semibold text-white"><span>Budget per stop</span><span>{budgetMax >= BUDGET_ANY ? 'Any' : inr(budgetMax)}</span></span>
                  <input type="range" min={100} max={3000} step={100} value={budgetMax} onChange={(e) => setBudgetMax(Number(e.target.value))}
                    className="mt-2 h-12 w-full accent-[#f8c42e]" aria-valuetext={budgetMax >= BUDGET_ANY ? 'Any budget' : `${budgetMax} rupees`} />
                </label>
                <div>
                  <span className="text-sm font-semibold text-white">Distance</span>
                  <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">
                    {RADII.map((r) => <Chip tone="dark" key={String(r.id)} active={radiusKm === r.id} onClick={() => setRadiusKm(r.id)}>{r.label}</Chip>)}
                  </div>
                </div>
              </div>
            )}
            <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
              {CATEGORY_FILTERS.map((c) => (
                <Chip tone="dark" key={c.id} active={categories.includes(c.id)} onClick={() => toggleCategory(c.id)}>{c.label}</Chip>
              ))}
            </div>
            <CategoryTips tips={tipsFor(categories)} dark className="mt-2" />
          </div>

          {/* Deck */}
          {/* deck progress */}
          {feed.length > 0 && (
            <div className="mx-auto mt-4 flex max-w-md items-center gap-3" aria-hidden>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <motion.div className="h-full rounded-full bg-gold-500" animate={{ width: `${Math.min(100, (index / feed.length) * 100)}%` }} />
              </div>
              <span className="text-xs font-bold tabular-nums text-[#b7c6bd]">{Math.min(index + 1, feed.length)}/{feed.length}</span>
            </div>
          )}
          <div className="relative mx-auto mt-3 h-[620px] w-full max-w-[480px] sm:h-[660px]" style={{ perspective: 1400 }}>
            <AnimatePresence>
              {burst && (
                <motion.div key={burst} className="pointer-events-none absolute inset-0 z-20" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.9, delay: 0.3 }} onAnimationComplete={() => setBurst(null)} aria-hidden>
                  {[...Array(9)].map((_, i) => (
                    <motion.span key={i} className="absolute left-1/2 top-1/2 text-[#34d399] drop-shadow-[0_0_10px_rgba(52,211,153,.75)]"
                      initial={{ x: 0, y: 0, scale: 0.4 }}
                      animate={{ x: Math.cos((i / 9) * Math.PI * 2) * 140, y: Math.sin((i / 9) * Math.PI * 2) * 140 - 40, scale: 1.1, rotate: i * 20 }}
                      transition={{ duration: 0.7, ease: 'easeOut' }}>
                      <Heart size={i % 3 === 0 ? 34 : 24} fill="currentColor" />
                    </motion.span>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
            {loading ? (
              <div className="grid h-full place-items-center rounded-3xl bg-white/5"><Loader2 className="animate-spin text-gold-500" size={36} aria-label="Loading places" /></div>
            ) : loadError ? (
              <div className="grid h-full place-items-center rounded-3xl bg-white/5 p-6">
                <ErrorState dark title="Couldn't load places" message={errorText(loadError)} onRetry={load} />
              </div>
            ) : top ? (
              <AnimatePresence>
                {visible
                  .map((p, i) => (
                    <SwipeCard
                      key={p.id}
                      ref={cardRef(p.id)}
                      place={p}
                      mode={mode}
                      profile={profile}
                      isTop={i === 0}
                      stackIndex={i}
                      onSwiped={handleSwiped}
                      onDragX={(v) => { dragX.set(v); robotRef.current?.setDrag(v) }}
                      onDetails={() => setDetailsFor(p)}
                      onFlip={() => robotRef.current?.react('flip')}
                    />
                  ))
                  .reverse()}
              </AnimatePresence>
            ) : (
              <div className="card-surface grid h-full place-items-center rounded-3xl bg-white p-8 text-center ring-1 ring-slate-200">
                <div>
                  <p className="text-4xl" aria-hidden>🧭</p>
                  <p className="mt-3 text-lg font-bold text-slate-900">{feed.length ? "You've seen every place here" : 'No places match these filters'}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    {feed.length ? `You saved ${savedThisRound} this round. Check Saved for your Comfort Score.` : 'Try a higher budget, a wider distance or another category.'}
                  </p>
                  <button type="button" onClick={load} className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-700 px-5 text-sm font-bold text-white">
                    <RotateCcw size={18} aria-hidden /> Start over
                  </button>
                </div>
              </div>
            )}
          </div>

          <SwipeButtons dark dragX={dragX} disabled={!top || loading} onSkip={() => swipe('left')} onSave={() => swipe('right')} onFlip={() => topHandle()?.flip()} />
          <div className="mt-3 flex items-center justify-center gap-4 text-sm text-[#b7c6bd]">
            {top && (
              <button type="button" onClick={() => setDetailsFor(top)} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-3 font-semibold text-[#e9e1cc] hover:bg-white/5 hover:text-white">
                <Info size={16} aria-hidden /> Toilets & prices
              </button>
            )}
            <button type="button" onClick={undo} disabled={!history.length} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-3 font-semibold text-[#e9e1cc] hover:bg-white/5 hover:text-white disabled:opacity-40">
              <Undo2 size={16} aria-hidden /> Undo
            </button>
            <button type="button" onClick={() => setA11yPref('listView', true)} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-3 font-semibold text-[#e9e1cc] hover:bg-white/5 hover:text-white">
              <List size={16} aria-hidden /> List view
            </button>
          </div>
        </div>

        {/* -------- Right (desktop): live preview of the top card's details -------- */}
        <aside className="hidden lg:block">
          {top && !top.at_calm_limit ? (
            <div className="card-surface sticky top-24 rounded-3xl bg-white p-5 ring-1 ring-slate-200">
              <PlaceDetails place={top} compact />
            </div>
          ) : (
            <EmeraldPanel Icon={Compass} title="Your next stop">Swipe through the deck and each place’s details show up here.</EmeraldPanel>
          )}
          <p className="mt-3 text-center text-xs text-[#b7c6bd]">Saved so far: {savedIds.length} place{savedIds.length === 1 ? '' : 's'}</p>
        </aside>
      </div>

      </div>
      <AnimatePresence>
        {detailsFor && <DetailsDrawer place={detailsFor} onClose={() => setDetailsFor(null)} onSave={() => { setDetailsFor(null); swipe('right') }} />}
      </AnimatePresence>
    </>
  )
}

/* ============================ Details drawer ============================ */

function DetailsDrawer({ place, onClose, onSave }) {
  const closeRef = useRef(null)
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={`${place.name} details`}>
      <motion.div className="absolute inset-0 bg-slate-900/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div
        className="card-surface absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[440px] md:rounded-none md:rounded-l-3xl"
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 30, stiffness: 300 }}
      >
        <div className="mb-2 flex justify-end">
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close details" className="grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200">
            <X size={22} aria-hidden />
          </button>
        </div>
        <PlaceDetails place={place} />
        <button type="button" onClick={onSave} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-base font-bold text-white hover:bg-emerald-700">
          Save to my trip
        </button>
      </motion.div>
    </div>
  )
}

/** Nearby toilets / water (rankFacilities) + typical prices. Shared by drawer and desktop panel. */
export function PlaceDetails({ place, compact = false }) {
  const { profile, focusFacilityOnMap, openReport } = useApp()
  const [facilities, setFacilities] = useState(null)
  const [benchmarks, setBenchmarks] = useState([])
  const [facError, setFacError] = useState(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    let alive = true
    setFacilities(null)
    setFacError(null)
    getNearbyFacilities({ lat: place.lat, lng: place.lng }, profile, ['toilet', 'wheelchair_toilet', 'water'])
      .then((list) => alive && setFacilities(list))
      .catch((e) => alive && (setFacError(e), setFacilities([])))
    getBenchmarks().then((b) => alive && setBenchmarks(b)).catch(() => alive && setBenchmarks([]))
    return () => { alive = false }
  }, [place.id, place.lat, place.lng, profile, tries])

  const toilets = useMemo(() => (facilities || []).filter((f) => f.type.includes('toilet')).slice(0, 2), [facilities])
  const water = useMemo(() => (facilities || []).filter((f) => f.type === 'water').slice(0, 1), [facilities])
  const typical = useMemo(() => {
    const keys = place.category === 'market' ? ['souvenir_handicraft', 'tender_coconut', 'auto_rickshaw', 'town_bus'] : ['masala_dosa', 'filter_coffee', 'auto_rickshaw', 'town_bus']
    return keys.map((k) => benchmarks.find((b) => b.item_key === k)).filter(Boolean)
  }, [benchmarks, place.category])

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-start justify-between gap-2">
          <h3 className={`${compact ? 'text-lg' : 'text-xl'} font-bold text-slate-900`}>{place.name}</h3>
          <DataBadge status={place.data_status} updatedAt={place.updated_at} sourceLabel={place.source_label} />
        </div>
        <p className="mt-1 text-sm text-slate-600">{place.short_desc}</p>
        <PlaceNotes place={place} className="mt-1.5" />
        <AddressLine place={place} className="mt-1.5" />
        {place.website && <WebsiteLink place={place} className="mt-2" />}
        <p className="mt-2 text-sm text-slate-700"><strong>Typical spend:</strong> {placeSpend(place)} · <strong>Quiet:</strong> {place.quiet_hours}</p>
      </div>

      {!compact && <AccessBadges accessibility={place.accessibility} />}
      <AccessFacts place={place} />
      {!compact && place.story && <StoryPlayer place={place} />}

      <section>
        <h4 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-600">Nearest essentials</h4>
        {!facilities ? (
          <Loader2 className="animate-spin text-slate-400" size={20} aria-label="Loading" />
        ) : facError ? (
          <ErrorState compact title="Couldn't load nearby toilets and water" message={errorText(facError)} onRetry={() => setTries((t) => t + 1)} />
        ) : facilities.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-2.5 text-sm text-slate-600">No toilets or water points are mapped near here yet.</p>
        ) : (
          <ul className="space-y-2">
            {[...toilets, ...water].map((f) => {
              const Icon = f.type === 'water' ? Droplets : Toilet
              const far = f.distance_m > 1500
              return (
                <li key={f.id} className="flex items-center gap-3 rounded-xl bg-slate-50 p-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white" style={{ background: FACILITY_TYPES[f.type]?.color }}><Icon size={18} aria-hidden /></span>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="truncate font-semibold text-slate-900">{f.name}</p>
                    <p className={`${!f.is_open || f.not_usable ? 'text-rose-700' : 'text-slate-600'}`}>
                      {far ? `${(f.distance_m / 1000).toFixed(1)} km away` : formatWalk(f.distance_m, profile)}
                      {!f.is_open && ' · Closed'}
                      {f.is_open && f.not_usable && ' · Not usable for you'}
                    </p>
                  </div>
                  <button type="button" onClick={() => focusFacilityOnMap(f.id)} aria-label={`Show ${f.name} on map`} className="grid h-12 w-12 place-items-center rounded-lg text-brand-700 hover:bg-white">
                    <MapIcon size={18} aria-hidden />
                  </button>
                </li>
              )
            })}
            {toilets.length > 0 && toilets[0].distance_m > 1500 && (
              <li className="rounded-xl bg-amber-50 p-2.5 text-sm text-amber-900 ring-1 ring-amber-200">No mapped toilet near this spot yet. Plan a stop before you go.</li>
            )}
          </ul>
        )}
      </section>

      <section>
        <h4 className="mb-2 flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-slate-600"><IndianRupee size={14} aria-hidden />Typical local prices</h4>
        <ul className="divide-y divide-slate-100 rounded-xl bg-slate-50 text-sm">
          {typical.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-2 p-2.5">
              <span className="text-slate-800">{b.item_name}</span>
              <span className="font-semibold text-slate-900">{inr(b.min_inr)}–{inr(b.max_inr)}{b.unit === 'minimum' ? ` (first ${b.base_km} km)` : ''}</span>
            </li>
          ))}
        </ul>
        {typical.length === 0 && <p className="rounded-xl bg-slate-50 p-2.5 text-sm text-slate-600">Price ranges are not available right now.</p>}
        {typical[0] && <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500"><DataBadge status={typical[0].data_status} compact /> {typical[0].source_label}</p>}
      </section>

      <ReportStatus targetId={place.id} targetType="place" targetName={place.name} compact={compact} />

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => focusFacilityOnMap(place.id, { route: true })} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">
          <Navigation size={16} aria-hidden /> Get there
        </button>
        <button type="button" onClick={() => focusFacilityOnMap(place.id)} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50">
          <MapPin size={16} aria-hidden /> Show on map
        </button>
        <button type="button" onClick={() => openReport({ target_type: 'place', target_id: place.id, name: place.name })} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50">
          <Flag size={16} aria-hidden /> Report
        </button>
      </div>
    </div>
  )
}
