import { useEffect, useMemo, useState } from 'react'
import { Navigation, Heart, MapPin, Trash2, Toilet, Droplets, Sun, AlertTriangle, Compass, Wallet, ShieldCheck, Route } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { getSavedPlaces, getFacilities } from '../api/client.js'
import { comfortScore, placeMeetsProfile } from '../utils/mobilityRules.js'
import { needsLabel, isStandard, hasNeed } from '../utils/needs.js'
import { walkDistance, formatWalk } from '../utils/geo.js'
import { SectionTitle, DataBadge, inr, placeSpend, CATEGORY_LABEL, ErrorState, LoadingState, errorText, EmeraldPanel } from './ui.jsx'
import { CATEGORY_ICON } from './SwipeCard.jsx'
import ReportHistory from './ReportHistory.jsx'
import { History, Clock3, WifiOff } from 'lucide-react'
import { useRecentPlaces, clearRecent } from '../state/placeMemory.js'
import { VALUE_LABEL, FRESHNESS } from '../utils/accessFacts.js'
import { usePlacePhoto } from '../api/photos.js'
import DayPlanner from './DayPlanner.jsx'
import { FEATURES } from '../config/env.js'

function ScoreRing({ score }) {
  const r = 42
  const c = 2 * Math.PI * r
  const color = score >= 75 ? '#059669' : score >= 45 ? '#d97706' : '#dc2626'
  return (
    <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0" role="img" aria-label={`Comfort Score ${score} out of 100`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="#e2e8f0" strokeWidth="10" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c - (c * score) / 100} transform="rotate(-90 50 50)" />
      <text x="50" y="50" textAnchor="middle" dominantBaseline="central" className="fill-slate-900" fontSize="26" fontWeight="800">{score}</text>
    </svg>
  )
}

function TripView() {
  const { savedIds, toggleSave, profile, focusFacilityOnMap, setActiveTab, userLocation, announce, reportsVersion } = useApp()
  const { dataVersion } = useApp()
  const [places, setPlaces] = useState(null)
  const [facilities, setFacilities] = useState([])
  const [error, setError] = useState(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    let alive = true
    setError(null)
    Promise.all([getSavedPlaces(savedIds), getFacilities().catch(() => [])])
      .then(([p, f]) => {
        if (!alive) return
        setPlaces(p)
        setFacilities(f)
      })
      .catch((e) => alive && (setError(e), setPlaces(null)))
    return () => { alive = false }
  }, [savedIds, reportsVersion, dataVersion, tries])

  const comfort = useMemo(() => (places ? comfortScore(places, facilities, profile) : null), [places, facilities, profile])
  const totals = useMemo(
    () => (places || []).reduce((t, p) => ({ min: t.min + (p.est_spend_inr?.min || 0), max: t.max + (p.est_spend_inr?.max || 0) }), { min: 0, max: 0 }),
    [places],
  )
  const presetLabel = needsLabel(profile)

  if (error) return <ErrorState title="Couldn't load your saved trip" message={errorText(error)} onRetry={() => setTries((t) => t + 1)} />
  if (!places) return <LoadingState label="Loading your trip…" />

  if (!places.length) {
    return (
      <div>
        <SectionTitle icon={Heart} title="Saved trip" />
        <EmeraldPanel Icon={Heart} title="Nothing saved yet" className="min-h-80"
          action={(
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => setActiveTab('discover')} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-gold-500 px-6 font-semibold text-brand-900"><Compass size={18} aria-hidden /> Start discovering</button>
              <button type="button" onClick={() => setActiveTab('plan')} className="inline-flex min-h-12 items-center gap-2 rounded-full px-6 font-semibold text-gold-100 ring-1 ring-gold-200/30 hover:bg-white/10"><Route size={18} aria-hidden /> Plan a trip</button>
            </div>
          )}>
          Swipe right on places you love. Your trip appears here with a Comfort Score, total budget and the nearest toilets and water at every stop.
        </EmeraldPanel>
      </div>
    )
  }

  const stopById = Object.fromEntries(comfort.stops.map((s) => [s.place.id, s]))

  return (
    <div>
      <SectionTitle icon={Heart} title="Saved trip" subtitle={`${places.length} stop${places.length === 1 ? '' : 's'} · scored for ${presetLabel}`} />

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card-surface flex items-center gap-4 rounded-3xl bg-white p-5 ring-1 ring-slate-200">
          <ScoreRing score={comfort.score} />
          <div>
            <h2 className="flex items-center gap-1.5 text-lg font-bold text-slate-900"><ShieldCheck size={20} className="text-brand-700" aria-hidden />Comfort Score</h2>
            <p className="mt-1 text-sm text-slate-600">How many stops have a working {hasNeed(profile, 'wheelchair') ? 'accessible ' : ''}toilet and drinking water within 5 min, plus shade or a rest spot nearby.</p>
          </div>
        </section>
        <section className="card-surface flex items-center gap-4 rounded-3xl bg-white p-5 ring-1 ring-slate-200">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-800"><Wallet size={30} aria-hidden /></span>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Estimated spend</h2>
            <p className="text-2xl font-black text-slate-900">{inr(totals.min)} to {inr(totals.max)}</p>
            <p className="text-xs text-slate-500">Estimated cost at your stops. Travel isn’t included.</p>
          </div>
        </section>
      </div>

      {comfort.weakest.length > 0 && (
        <section className="mt-4 rounded-3xl bg-amber-50 p-4 ring-1 ring-amber-200">
          <h2 className="flex items-center gap-1.5 font-bold text-amber-950"><AlertTriangle size={18} aria-hidden />Weakest stops</h2>
          <ul className="mt-2 space-y-1.5">
            {comfort.weakest.slice(0, 6).map((w, i) => (
              <li key={i} className="flex items-center justify-between gap-2 text-sm text-amber-950">
                <span>{w.text}</span>
                <button type="button" onClick={() => focusFacilityOnMap(w.place_id)} className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-lg px-3 font-semibold text-amber-900 hover:bg-amber-100">
                  <MapPin size={15} aria-hidden /> Show on map
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {FEATURES.dayPlan && <DayPlanner places={places} />}

      <ol className="mt-4 space-y-3">
        {places.map((p, i) => {
          const s = stopById[p.id]
          const Icon = CATEGORY_ICON[p.category] || Compass
          const fit = placeMeetsProfile(p, profile)
          return (
            <li key={p.id} className="card-surface flex gap-3 rounded-3xl bg-white p-3 ring-1 ring-slate-200">
              <SavedThumb place={p} Icon={Icon} n={i + 1} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold text-slate-900">{p.name}</h3>
                  <DataBadge status={p.data_status} compact hideVerified />
                </div>
                <p className="text-sm text-slate-600">{p.stay_type || p.collections?.[0] || CATEGORY_LABEL[p.category]} · {placeSpend(p)} · {formatWalk(walkDistance(userLocation, p), profile)} from you</p>
                {p.community_closed && <p className="mt-1 text-sm font-semibold text-rose-700">⚠ Reported closed by the community</p>}
                {p.report_count > 0 && !p.community_closed && <p className="mt-1 text-xs text-slate-600">{p.report_count} community report{p.report_count === 1 ? '' : 's'} pending</p>}
                {!isStandard(profile) && !fit.ok && <p className="mt-1 text-sm font-medium text-rose-700">⚠ {fit.reason}</p>}
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
                  <Check ok={s.checks.toilet.ok} Icon={Toilet} label="Toilet" />
                  <Check ok={s.checks.water.ok} Icon={Droplets} label="Water" />
                  <Check ok={s.checks.rest.ok} Icon={Sun} label="Shade/rest" />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <button type="button" onClick={() => focusFacilityOnMap(p.id, { route: true })} aria-label={`Get directions to ${p.name}`} className="grid h-12 w-12 place-items-center rounded-xl text-brand-700 hover:bg-brand-50"><Navigation size={20} aria-hidden /></button>
                <button type="button" onClick={() => focusFacilityOnMap(p.id)} aria-label={`Show ${p.name} on map`} className="grid h-12 w-12 place-items-center rounded-xl text-brand-700 hover:bg-brand-50"><MapPin size={20} aria-hidden /></button>
                <button type="button" onClick={() => { toggleSave(p.id); announce(`Removed ${p.name}`) }} aria-label={`Remove ${p.name}`} className="grid h-12 w-12 place-items-center rounded-xl text-rose-600 hover:bg-rose-50"><Trash2 size={20} aria-hidden /></button>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function Check({ ok, Icon, label }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 ring-1 ${ok ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-rose-50 text-rose-800 ring-rose-200'}`}>
      <Icon size={12} aria-hidden /> {label} {ok ? '✓' : '✗'}
    </span>
  )
}

/** Saved tab: your trip, or the community report history. */
export default function SavedItinerary() {
  const { savedView, setSavedView } = useApp()
  return (
    <div>
      <div role="tablist" aria-label="Saved" className="mb-4 grid max-w-xl grid-cols-3 gap-1 rounded-2xl bg-slate-200/70 p-1">
        {[{ id: 'trip', label: 'My trip', Icon: Heart }, { id: 'recent', label: 'Recently viewed', Icon: Clock3 }, { id: 'history', label: 'Report history', Icon: History }].map(({ id, label, Icon }) => (
          <button key={id} role="tab" type="button" aria-selected={savedView === id} onClick={() => setSavedView(id)}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-xl text-sm font-bold ${savedView === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
            <Icon size={18} aria-hidden /> {label}
          </button>
        ))}
      </div>
      {savedView === 'history' ? (
        <>
          <SectionTitle icon={History} title="Report history" />
          <ReportHistory />
        </>
      ) : savedView === 'recent' ? <RecentView /> : <TripView />}
    </div>
  )
}

/** Photo of the saved place (or its artwork), with the category symbol in the small top-left corner. */
function SavedThumb({ place, Icon, n }) {
  const photo = usePlacePhoto(place)
  return (
    <div className={`relative h-28 w-28 shrink-0 overflow-hidden rounded-2xl bg-linear-to-br sm:h-32 sm:w-40 ${place.header_gradient}`}>
      {photo?.url
        ? <img src={photo.url} alt="" loading="lazy" className="yp-photo h-full w-full object-cover" />
        : <span className="grid h-full w-full place-items-center"><Icon size={40} strokeWidth={1.5} className="text-white/70" aria-hidden /></span>}
      <span className="absolute left-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-lg bg-brand-900/85 text-gold-300 ring-1 ring-gold-500/40 backdrop-blur-sm" title={CATEGORY_LABEL[place.category]}>
        <Icon size={15} aria-label={CATEGORY_LABEL[place.category]} />
      </span>
      <span className="absolute bottom-1.5 left-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-gold-500 px-1.5 text-[11px] font-bold text-brand-900" aria-label={`Stop ${n}`}>{n}</span>
    </div>
  )
}

/** Places opened on the map, with the accessibility facts as they were then. Works offline (§4.2). */
function RecentView() {
  const recent = useRecentPlaces()
  const { focusFacilityOnMap } = useApp()
  return (
    <div>
      <SectionTitle icon={Clock3} title="Recently viewed" subtitle="The last 20 places you opened on the map. Saved on this device, so they open without a connection." />
      {!recent.length ? (
        <p className="rounded-3xl bg-white p-6 text-slate-700 ring-1 ring-slate-200">Nothing yet. Open a place on the Yatra Access map and it appears here.</p>
      ) : (
        <>
          <ul className="space-y-2.5" data-testid="recent-places">
            {recent.map((r) => {
              const known = r.facts.filter((f) => f.value !== 'unknown')
              return (
                <li key={r.id} className="card-surface rounded-3xl bg-white p-4 ring-1 ring-slate-200">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900">{r.name}</h3>
                      {r.address && <p className="text-sm text-slate-600">{r.address}{r.location_approx ? ' (approximate)' : ''}</p>}
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><WifiOff size={12} aria-hidden /> Facts as of {new Date(r.viewed_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
                    </div>
                    <button type="button" onClick={() => focusFacilityOnMap(r.id)} className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand-800 ring-1 ring-slate-300"><MapPin size={16} aria-hidden /> Map</button>
                  </div>
                  {known.length ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5 text-xs">
                      {known.map((f) => (
                        <li key={f.key} className={`rounded-full px-2 py-0.5 font-semibold ${f.value === 'yes' ? 'bg-emerald-50 text-emerald-800' : f.value === 'no' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900'}`}>
                          {f.label}: {VALUE_LABEL[f.value]}{f.status && f.status !== 'current' ? ` (${FRESHNESS[f.status]?.label.toLowerCase()})` : ''}
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-slate-600">No accessibility facts were known for this place.</p>}
                </li>
              )
            })}
          </ul>
          <button type="button" onClick={clearRecent} className="mt-3 inline-flex min-h-12 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-slate-700 ring-1 ring-slate-300"><Trash2 size={16} aria-hidden /> Clear this list</button>
        </>
      )}
    </div>
  )
}
