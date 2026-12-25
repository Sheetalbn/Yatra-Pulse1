import { useEffect, useMemo, useState } from 'react'
import TripStart from './TripStart.jsx'
import { getTrip, useTripStore } from '../state/trip.js'
import { FEATURES } from '../config/env.js'
import RegionComingSoon from './RegionComingSoon.jsx'
import { useRegion } from '../regions/current.js'
import { regionLabel } from '../regions/registry.js'
import {
  Route as RouteIcon, Users, Minus, Plus, UtensilsCrossed, Clock, Trash2, Footprints, Bus, TrainFront, CarTaxiFront, Bike, Motorbike, Car,
  CarFront, ExternalLink, Sparkles, Landmark, Soup, ChevronDown, Heart, Wallet, Timer, Loader2, Star,
} from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { LS, getBenchmarks, getAreaGuides, getRestaurants, getRideQuotes, getAutoDistance, getSavedPlaces, getBusRoutes } from '../api/client.js'
import {
  legOptions, recommendMode, modeBadges, FOOD_TIERS, restaurantsNear, areaFor, planTotals, fmtDuration, APP_LINK, tierForAmount, busPlan, toMinutes,
} from '../utils/tripRules.js'
import BusDetails from './BusDetails.jsx'
import { cityHHMM } from '../state/clock.js'
import BusBooking from './BusBooking.jsx'
import { MenuButton } from './MenuSheet.jsx'
import { getSession } from '../api/auth.js'
import { SectionTitle, DataBadge, inr, ErrorState, LoadingState, errorText } from './ui.jsx'
import LocationPicker from './LocationPicker.jsx'

const MODE_ICON = { walk: Footprints, bus: Bus, metro: TrainFront, auto: CarTaxiFront, bike: Bike, scooter: Motorbike, cab: Car, suv: CarFront }
const LETTERS = 'ABCDEFGH'
const MAX_STOPS = 8
const STAY_OPTIONS = [0, 15, 30, 45, 60, 90, 120, 180]
const GROUP_PRESETS = [
  { n: 1, label: 'Solo' },
  { n: 2, label: 'Couple' },
  { n: 4, label: 'Family of 4' },
  { n: 6, label: 'Group of 6' },
]
const APP_STYLE = { Uber: 'bg-slate-900 text-white', Ola: 'bg-lime-600 text-white', Rapido: 'bg-amber-400 text-slate-900' }

const range = (r) => (!r ? 'N/A' : r.min === r.max ? inr(r.min) : `${inr(r.min)} to ${inr(r.max)}`)
const pairKey = (a, b) => `${a.lat.toFixed(5)},${a.lng.toFixed(5)}>${b.lat.toFixed(5)},${b.lng.toFixed(5)}`
let keySeq = 0
const newKey = () => `s${Date.now().toString(36)}${(keySeq++).toString(36)}`

function loadPlan(me) {
  const saved = LS.get('trip', null)
  if (saved?.stops?.length) return saved
  const prefs = getSession()?.user?.prefs || {} // defaults from Profile settings
  return {
    people: prefs.group || 2,
    budget: { tier: prefs.food || 'budget' },
    start: '09:00',
    stops: [
      { key: 'start', loc: me, stay_min: 0, eat: false },
      { key: newKey(), loc: null, stay_min: 60, eat: false },
    ],
    legModes: {},
  }
}

export default function TripPlanner() {
  // A region without surveyed places or transport data has nothing to plan with: say so honestly.
  const live = useRegion()?.status === 'live'
  if (!FEATURES.tripSuggest) return live ? <TripPlannerLive /> : <RegionComingSoon screen="plan" />
  if (!live) return <><TripStart /><RegionComingSoon screen="plan" /></>
  // Order: Trip Plan (with the trip bar), food budget, the rest of the plan, and "Suggested for you" last.
  return <TripPlannerLive header={<TripStart part="header" />} footer={<TripStart part="suggestions" />} />
}

function TripPlannerLive({ header = null, footer = null }) {
  const { profile, userLocation, gpsStatus, announce } = useApp()
  const startPlace = regionLabel(useRegion(), 'start_place') // Puducherry: "Promenade"
  const me = { id: 'me', name: gpsStatus === 'on' ? 'My current location (GPS)' : `My location (${startPlace})`, lat: userLocation.lat, lng: userLocation.lng }
  const [plan, setPlan] = useState(() => loadPlan(me))
  const { people, budget, start, stops, legModes } = plan
  const update = (patch) => setPlan((p) => ({ ...p, ...(typeof patch === 'function' ? patch(p) : patch) }))

  const [data, setData] = useState({ loading: true, error: null, benchmarks: [], areas: [], restaurants: [], busRoutes: [] })
  const [dist, setDist] = useState({}) // pairKey → { km, minutes, approximate, loading }
  const [reload, setReload] = useState(0)

  useEffect(() => { LS.set('trip', plan) }, [plan])

  // The trip's start time (From → To card) is the day plan's start time too.
  useTripStore()
  const tripTime = FEATURES.tripSuggest && getTrip()?.started ? getTrip().time : null
  useEffect(() => { if (tripTime) setPlan((p) => (p.start === tripTime ? p : { ...p, start: tripTime })) }, [tripTime])

  useEffect(() => {
    let alive = true
    Promise.all([getBenchmarks(), getAreaGuides(), getRestaurants(), getBusRoutes().catch(() => [])])
      .then(([benchmarks, areas, restaurants, busRoutes]) => alive && setData({ loading: false, error: null, benchmarks, areas, restaurants, busRoutes }))
      .catch((e) => alive && setData((d) => ({ ...d, loading: false, error: e })))
    return () => { alive = false }
  }, [reload])

  // Road distance + drive time for every leg (cached by the routing layer).
  useEffect(() => {
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i].loc
      const b = stops[i + 1].loc
      if (!a || !b) continue
      const k = pairKey(a, b)
      if (dist[k]) continue
      setDist((d) => ({ ...d, [k]: { loading: true } }))
      getAutoDistance(a, b)
        .then((r) => setDist((d) => ({ ...d, [k]: { km: Math.max(0.2, r.km), minutes: r.minutes, approximate: r.approximate, provider: r.provider } })))
        .catch(() => setDist((d) => ({ ...d, [k]: { error: true } })))
    }
  }, [stops, dist])

  /* ---------- derived legs & totals ---------- */
  // Legs are worked out in order so each one knows its departure time (for bus timings).
  const legs = useMemo(() => {
    let clockMin = toMinutes(start) ?? 540
    return stops.slice(0, -1).map((s, i) => {
      const a = s.loc
      const b = stops[i + 1].loc
      if (!a || !b) return { ready: false }
      const k = pairKey(a, b)
      const d = dist[k]
      if (!d || d.loading) return { ready: false, loading: true, key: k }
      if (d.error) return { ready: false, error: true, key: k }
      const depart = clockMin
      const bus = busPlan({ from: a, to: b, departMin: depart, routes: data.busRoutes, people, benchmarks: data.benchmarks })
      const options = legOptions({ km: d.km, driveMinutes: d.minutes, people, needs: profile, benchmarks: data.benchmarks, bus })
      const rec = recommendMode(options)
      const pick = options.find((o) => o.id === legModes[k] && o.available) || options.find((o) => o.id === rec)
      clockMin = depart + (pick?.minutes || 0) + (stops[i + 1].stay_min || 0)
      return { ready: true, key: k, from: a, to: b, ...d, depart, options, rec, badges: modeBadges(options), option: pick, bus }
    })
  }, [stops, dist, people, profile, data.benchmarks, data.busRoutes, legModes, start])

  const allReady = stops.length > 1 && stops.every((s) => s.loc) && legs.every((l) => l.ready)
  const totals = useMemo(() => (allReady
    ? planTotals({ stops: stops.map((s) => ({ name: s.loc.name, stay_min: s.stay_min, eat: s.eat })), legs, people, budget, start })
    : null), [allReady, stops, legs, people, budget, start])

  /* ---------- actions ---------- */
  const setStop = (i, patch) => update((p) => ({ stops: p.stops.map((s, j) => (j === i ? { ...s, ...patch } : s)) }))
  const addStop = () => update((p) => ({ stops: p.stops.length >= MAX_STOPS ? p.stops : [...p.stops, { key: newKey(), loc: null, stay_min: 60, eat: false }] }))
  const removeStop = (i) => update((p) => ({ stops: p.stops.filter((_, j) => j !== i) }))
  const chooseMode = (k, id) => update((p) => ({ legModes: { ...p.legModes, [k]: id } }))
  const setPeople = (n) => { const v = Math.min(20, Math.max(1, n)); update({ people: v }); announce?.(`${v} ${v > 1 ? 'people' : 'person'}`) }
  const addSaved = async () => {
    const saved = await getSavedPlaces().catch(() => [])
    if (!saved.length) { announce?.('No saved places yet. Swipe right on Discover to save some'); return }
    update((p) => {
      const have = new Set(p.stops.map((s) => s.loc?.id))
      const extra = saved.filter((pl) => !have.has(pl.id)).map((pl) => ({ key: newKey(), loc: { id: pl.id, name: pl.name, lat: pl.lat, lng: pl.lng }, stay_min: 60, eat: pl.category === 'food' }))
      const kept = p.stops.filter((s, j) => j === 0 || s.loc)
      return { stops: [...kept, ...extra].slice(0, MAX_STOPS) }
    })
  }
  const reset = () => setPlan({ ...loadPlan(me), stops: [{ key: 'start', loc: me, stay_min: 0, eat: false }, { key: newKey(), loc: null, stay_min: 60, eat: false }], legModes: {} })

  if (data.loading) return <div><Title />{header}<LoadingState label="Loading fares, restaurants and area guides…" /></div>
  if (data.error) return <div><Title />{header}<ErrorState title="Couldn’t load the trip planner" message={errorText(data.error)} onRetry={() => { setData((d) => ({ ...d, loading: true })); setReload((n) => n + 1) }} /></div>

  return (
    <div>
      <Title />
      {header}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          {/* ---------------- Food budget ---------------- */}
          <section aria-labelledby="tp-food" className="card-surface rounded-3xl bg-white p-4 sm:p-5">
            <h2 id="tp-food" className="flex items-center gap-2 text-xl text-brand-900"><UtensilsCrossed size={20} className="text-gold-600" aria-hidden /> How much would you like to spend on food?</h2>
            <p className="mt-1 text-sm text-slate-600">Per person, per meal. Used to suggest places to eat.</p>
            <div role="radiogroup" aria-label="Food budget" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {FOOD_TIERS.map((t) => {
                const on = !budget.amount && budget.tier === t.id
                return (
                  <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => update({ budget: { tier: t.id } })}
                    className={`rounded-2xl p-3 text-left ring-1 transition ${on ? 'bg-brand-800 text-gold-100 ring-brand-800 shadow-md' : 'bg-white text-slate-800 ring-slate-300 hover:ring-gold-400'}`}>
                    <span className="block font-bold">{t.label}</span>
                    <span className={`block text-sm ${on ? 'text-gold-200' : 'text-brand-800'}`}>{inr(t.min)}–{inr(t.max)}</span>
                    <span className={`block text-xs ${on ? 'text-gold-100/80' : 'text-slate-500'}`}>{t.hint}</span>
                  </button>
                )
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-4">
              <label className="text-sm font-semibold text-slate-800">
                Or type your own amount
                <span className="mt-1 flex min-h-12 items-center rounded-xl border border-slate-300 bg-white px-3">
                  <span className="text-slate-500">₹</span>
                  <input type="number" inputMode="numeric" min="0" step="50" placeholder="e.g. 400" value={budget.amount || ''}
                    onChange={(e) => { const v = Math.max(0, Number(e.target.value) || 0); update({ budget: v ? { amount: v } : { tier: 'budget' } }) }}
                    className="w-24 bg-transparent px-1 text-base outline-none" aria-label="Food budget per person per meal in rupees" />
                  <span className="text-xs text-slate-500">/ person</span>
                </span>
              </label>
              <div className="text-sm font-semibold text-slate-800">
                <label htmlFor="tp-start">Start time</label>
                <div className="mt-1 flex items-center gap-2">
                  <input id="tp-start" type="time" value={start} onChange={(e) => update({ start: e.target.value || '09:00' })}
                    className="block min-h-12 rounded-xl border border-slate-300 bg-white px-3 text-base" />
                  <button type="button" onClick={() => update({ start: cityHHMM() })}
                    className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-ivory px-3 text-sm font-semibold text-brand-800 ring-1 ring-gold-200 hover:bg-gold-100">
                    <Clock size={15} aria-hidden /> Leave now
                  </button>
                </div>
              </div>
            </div>
            {budget.amount ? <p className="mt-2 text-sm text-slate-600">{inr(budget.amount)} per person fits <b>{FOOD_TIERS.find((t) => t.id === tierForAmount(budget.amount)).label}</b> places. We’ll show restaurants that start at or below it.</p> : null}
          </section>

          {/* ---------------- Who's going ---------------- */}
          <section aria-labelledby="tp-people" className="card-surface rounded-3xl bg-white p-4 sm:p-5">
            <h2 id="tp-people" className="flex items-center gap-2 text-xl text-brand-900"><Users size={20} className="text-gold-600" aria-hidden /> Who’s going?</h2>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 rounded-2xl bg-ivory p-1 ring-1 ring-gold-200">
                <button type="button" onClick={() => setPeople(people - 1)} disabled={people <= 1} aria-label="One person fewer" className="grid h-11 w-11 place-items-center rounded-xl text-brand-900 hover:bg-white disabled:opacity-40"><Minus size={18} aria-hidden /></button>
                <output aria-live="polite" aria-label="Number of people" className="min-w-16 text-center text-lg font-bold text-brand-900">{people} {people > 1 ? 'people' : 'person'}</output>
                <button type="button" onClick={() => setPeople(people + 1)} disabled={people >= 20} aria-label="One more person" className="grid h-11 w-11 place-items-center rounded-xl text-brand-900 hover:bg-white disabled:opacity-40"><Plus size={18} aria-hidden /></button>
              </div>
              <div className="flex flex-wrap gap-2">
                {GROUP_PRESETS.map((g) => (
                  <button key={g.n} type="button" onClick={() => setPeople(g.n)} aria-pressed={people === g.n}
                    className={`min-h-11 rounded-full px-4 text-sm font-semibold ring-1 ${people === g.n ? 'bg-brand-800 text-gold-100 ring-brand-800' : 'bg-white text-slate-700 ring-slate-300 hover:ring-gold-400'}`}>{g.label}</button>
                ))}
              </div>
            </div>
            <p className="mt-2 text-sm text-slate-600">An auto fits 3, a cab 4, an SUV 6. Bus and food are per person.</p>
          </section>

          {/* ---------------- Route ---------------- */}
          <section aria-labelledby="tp-route" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="tp-route" className="flex items-center gap-2 text-xl text-brand-900"><RouteIcon size={20} className="text-gold-600" aria-hidden /> Your route</h2>
              <div className="flex gap-2">
                <button type="button" onClick={addSaved} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-brand-800 ring-1 ring-gold-300 hover:bg-gold-100"><Heart size={15} aria-hidden /> Add my saved places</button>
                <button type="button" onClick={reset} className="min-h-11 rounded-full px-3 text-sm font-semibold text-slate-600 hover:bg-white">Start over</button>
              </div>
            </div>

            {stops.map((s, i) => (
              <div key={s.key}>
                <StopCard i={i} stop={s} me={me} people={people} budget={budget} data={data} last={i === stops.length - 1}
                  onChange={(patch) => setStop(i, patch)} onRemove={stops.length > 2 && i > 0 ? () => removeStop(i) : null} />
                {i < stops.length - 1 && <LegCard leg={legs[i]} i={i} people={people} needs={profile} onChoose={chooseMode} />}
              </div>
            ))}

            {stops.length < MAX_STOPS && (
              <button type="button" onClick={addStop}
                className="flex min-h-14 w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-gold-300 bg-white/60 font-semibold text-brand-800 hover:bg-white">
                <Plus size={18} aria-hidden /> Add stop {LETTERS[stops.length]}
              </button>
            )}
          </section>
          <BusBooking className="card-surface !rounded-3xl" />
        </div>

        {/* ---------------- Summary ---------------- */}
        <aside id="trip-summary" aria-label="Trip total" className="lg:sticky lg:top-20 lg:self-start">
          <Summary totals={totals} people={people} stops={stops} legs={legs} />
        </aside>
      </div>

      {footer && <div className="mt-6" data-testid="trip-suggestions-last">{footer}</div>}

      {/* phone: total always in view, above the tab bar */}
      {totals && (
        <a href="#trip-summary" className="fixed inset-x-3 bottom-[84px] z-30 flex items-center justify-between gap-3 rounded-2xl bg-brand-900/95 px-4 py-2.5 text-gold-100 shadow-xl ring-1 ring-gold-500/30 backdrop-blur md:hidden">
          <span className="text-sm"><b className="text-base text-white">{range(totals.total)}</b> for {people}</span>
          <span className="flex items-center gap-1 text-sm"><Timer size={15} aria-hidden /> {fmtDuration(totals.total_min)}</span>
        </a>
      )}
      <div className="h-16 md:hidden" aria-hidden />
    </div>
  )
}

function Title() {
  return <SectionTitle icon={RouteIcon} title="Trip Plan" />
}

/* ================================ Stop ================================ */

function StopCard({ i, stop, me, people, budget, data, last, onChange, onRemove }) {
  const area = stop.loc ? areaFor(stop.loc, data.areas) : null
  const eats = stop.eat && stop.loc ? restaurantsNear(stop.loc, data.restaurants, budget) : []
  const letter = LETTERS[i]
  return (
    <article aria-label={`Stop ${letter}`} className="card-surface rounded-3xl bg-white p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="mt-6 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold-500 font-serif text-lg font-bold text-brand-900">{letter}</span>
        <div className="min-w-0 flex-1">
          <LocationPicker label={i === 0 ? 'Start from' : last ? `Then go to (${letter})` : `Stop ${letter}`} idKey={`stop-${stop.key}`} value={stop.loc} onChange={(loc) => onChange({ loc })} myLocation={me} />
          {i > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Clock size={16} className="text-brand-700" aria-hidden /> Time here
                <select value={stop.stay_min} onChange={(e) => onChange({ stay_min: Number(e.target.value) })} className="min-h-11 rounded-xl border border-slate-300 bg-white px-2 text-sm">
                  {STAY_OPTIONS.map((m) => <option key={m} value={m}>{m ? fmtDuration(m) : 'Just passing'}</option>)}
                </select>
              </label>
              <label className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ${stop.eat ? 'bg-gold-100 text-brand-900 ring-gold-400' : 'bg-white text-slate-700 ring-slate-300'}`}>
                <input type="checkbox" checked={stop.eat} onChange={(e) => onChange({ eat: e.target.checked, stay_min: e.target.checked && stop.stay_min < 45 ? 60 : stop.stay_min })} className="h-4 w-4 accent-brand-700" />
                <UtensilsCrossed size={15} aria-hidden /> Eat here
              </label>
              {onRemove && (
                <button type="button" onClick={onRemove} aria-label={`Remove stop ${letter}`} className="ml-auto grid h-11 w-11 place-items-center rounded-full text-slate-500 hover:bg-rose-50 hover:text-[#8c2f39]"><Trash2 size={17} aria-hidden /></button>
              )}
            </div>
          )}
        </div>
      </div>

      {area && i > 0 && <AreaGuide area={area} />}

      {stop.eat && stop.loc && (
        <div className="mt-4">
          <h3 className="flex items-center gap-2 text-base font-bold text-brand-900"><Soup size={17} className="text-gold-600" aria-hidden /> Where to eat for your budget</h3>
          {eats.length ? (
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {eats.map((r) => (
                <li key={r.id} className="rounded-2xl bg-ivory/70 p-3 ring-1 ring-gold-200">
                  <p className="font-semibold text-slate-900">{r.name}</p>
                  <p className="text-xs text-slate-600">{r.cuisine}{r.veg ? ' · Veg' : ''} · {r.km} km away</p>
                  <p className="mt-1 text-sm text-slate-700">Known for: {r.known_for}</p>
                  <p className="mt-1 text-sm"><b className="text-brand-800">{range(r.price_inr)}</b> <span className="text-slate-600">per person</span>{people > 1 && <span className="text-slate-600"> · {range({ min: r.price_inr.min * people, max: r.price_inr.max * people })} for {people}</span>}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2"><DataBadge status={r.data_status} sourceLabel={r.source_label} updatedAt={r.updated_at} compact /><MenuButton restaurant={r} className="ml-auto" /></div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 rounded-2xl bg-ivory/70 p-3 text-sm text-slate-700 ring-1 ring-gold-200">No restaurants near this stop for this budget. Try another budget.</p>
          )}
        </div>
      )}
    </article>
  )
}

function AreaGuide({ area }) {
  return (
    <div className="mt-4 grid gap-3 rounded-2xl bg-linear-to-br from-brand-800 to-brand-900 p-4 text-gold-100 sm:grid-cols-2">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gold-300"><Landmark size={15} aria-hidden /> Famous in {area.name}</h3>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {area.famous_for.map((f) => <li key={f} className="rounded-full bg-white/10 px-2.5 py-1 text-xs ring-1 ring-white/15">{f}</li>)}
        </ul>
      </div>
      <div>
        <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-gold-300"><Star size={15} aria-hidden /> Must-try food</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {area.must_try.map((f) => <li key={f.name}><b className="text-white">{f.name}</b>{f.note && <span className="text-gold-100/75">: {f.note}</span>}</li>)}
        </ul>
      </div>
    </div>
  )
}

/* ================================ Leg ================================ */

function LegCard({ leg, i, people, needs, onChoose }) {
  const [showApps, setShowApps] = useState(false)
  const from = LETTERS[i]
  const to = LETTERS[i + 1]
  if (!leg?.ready) {
    return (
      <div className="relative my-1 ml-[17px] border-l-2 border-dashed border-gold-300 py-3 pl-4 text-sm text-slate-600 sm:ml-[37px] sm:pl-6">
        {leg?.loading ? <span className="inline-flex items-center gap-2"><Loader2 size={15} className="animate-spin text-brand-700" aria-hidden /> Working out the road distance {from} → {to}…</span>
          : leg?.error ? 'Couldn’t get the distance for this leg. Try another point.'
          : `Pick ${from} and ${to} to compare ways to get there.`}
      </div>
    )
  }
  const o = leg.option
  const Icon = MODE_ICON[o?.id] || Car
  return (
    <div className="relative my-1 ml-[17px] border-l-2 border-dashed border-gold-300 py-3 pl-2.5 sm:ml-[37px] sm:pl-6">
      <section aria-label={`Getting from ${from} to ${to}`} className="rounded-3xl bg-ivory/80 p-3 ring-1 ring-gold-200 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-700">{from} → {to} · {leg.km} km{leg.approximate ? ' (approx.)' : ''}{leg.minutes ? ` · ${leg.minutes} min by road` : ''}</p>
          {o && (
            <p className="flex items-center gap-1.5 text-sm font-bold text-brand-900">
              <Icon size={17} className="text-gold-600" aria-hidden /> {o.label} · {range(o.total)} · {fmtDuration(o.minutes)}
            </p>
          )}
        </div>

        <div role="radiogroup" aria-label={`How to get from ${from} to ${to}`} className="no-scrollbar -mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0">
          {leg.options.map((m) => {
            const MIcon = MODE_ICON[m.id]
            const on = o?.id === m.id
            const tags = [m.id === leg.rec && `Best for ${people > 1 ? people : 'you'}`, m.id === leg.badges.cheapest && 'Cheapest', m.id === leg.badges.fastest && 'Fastest'].filter(Boolean)
            return (
              <button key={m.id} type="button" role="radio" aria-checked={on} disabled={!m.available} onClick={() => onChoose(leg.key, m.id)}
                title={m.note}
                className={`flex w-40 shrink-0 flex-col rounded-2xl md:w-auto p-3 text-left ring-1 transition ${on ? 'bg-brand-800 text-gold-100 ring-brand-800 shadow-md' : m.available ? 'bg-white text-slate-800 ring-slate-200 hover:ring-gold-400' : 'cursor-not-allowed bg-slate-100 text-slate-400 ring-slate-200'}`}>
                <span className="flex items-center gap-1.5 font-bold"><MIcon size={16} aria-hidden /> {m.label}</span>
                {m.available ? (
                  <>
                    <span className={`mt-1 text-base font-bold ${on ? 'text-white' : 'text-brand-900'}`}>{m.total.max === 0 ? 'Free' : range(m.total)}{m.day_rent ? <span className="text-xs font-semibold"> fuel</span> : null}</span>
                    <span className={`text-xs ${on ? 'text-gold-200' : 'text-slate-500'}`}>{m.total.max ? `${range(m.per_person)} each · ` : ''}{fmtDuration(m.minutes)}</span>
                    <span className={`mt-1 line-clamp-2 text-[11px] leading-snug ${on ? 'text-gold-100/80' : 'text-slate-500'}`}>{m.note}</span>
                  </>
                ) : <span className="mt-1 text-xs leading-snug">{m.note}</span>}
                {tags.length > 0 && m.available && (
                  <span className="mt-1.5 flex flex-wrap gap-1">
                    {tags.map((t) => <span key={t} className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${on ? 'bg-gold-400 text-brand-900' : 'bg-gold-100 text-brand-800'}`}>{t}</span>)}
                  </span>
                )}
              </button>
            )
          })}
        </div>
        {o?.id === 'bus' && o.bus_plan && <BusDetails plan={o.bus_plan} people={people} className="mt-3" />}
        {o?.how && o.id !== 'bus' && <p className="mt-2 text-xs text-slate-600">{o.how}{o.day_rent ? ` · Day rent ${range(o.day_rent)} for ${o.vehicles} scooter${o.vehicles > 1 ? 's' : ''}` : ''}</p>}

        <button type="button" onClick={() => setShowApps((v) => !v)} aria-expanded={showApps}
          className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-brand-800 ring-1 ring-gold-300 hover:bg-gold-100">
          <Wallet size={15} aria-hidden /> Compare ride apps <ChevronDown size={15} className={`transition ${showApps ? 'rotate-180' : ''}`} aria-hidden />
        </button>
        {showApps && <RideApps leg={leg} people={people} needs={needs} />}
      </section>
    </div>
  )
}

const APP_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'bike', label: 'Bike' },
  { id: 'auto', label: 'Auto' },
  { id: 'cab', label: 'Cab' },
  { id: 'suv', label: 'SUV' },
]

function RideApps({ leg, people, needs }) {
  const [state, setState] = useState({ loading: true, quotes: [], error: null })
  const [filter, setFilter] = useState('all')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let alive = true
    getRideQuotes({ from: leg.from, to: leg.to, km: leg.km, minutes: leg.minutes, people, needs })
      .then((quotes) => alive && setState({ loading: false, quotes, error: null }))
      .catch((error) => alive && setState({ loading: false, quotes: [], error }))
    return () => { alive = false }
  }, [leg.key, leg.km, leg.minutes, people, needs, retry]) // eslint-disable-line react-hooks/exhaustive-deps

  if (state.loading) return <LoadingState label="Comparing ride apps…" />
  if (state.error) return <div className="mt-3"><ErrorState compact title="Couldn’t compare ride apps" message={errorText(state.error)} onRetry={() => { setState({ loading: true, quotes: [], error: null }); setRetry((n) => n + 1) }} /></div>

  const rows = state.quotes.filter((q) => filter === 'all' || q.cls === filter)
  const best = rows.find((q) => q.available)
  const anyLive = state.quotes.some((q) => q.live)
  return (
    <div className="mt-3">
      <div role="tablist" aria-label="Ride type" className="flex flex-wrap gap-1.5">
        {APP_FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
            className={`min-h-9 rounded-full px-3 text-xs font-bold ring-1 ${filter === f.id ? 'bg-brand-800 text-gold-100 ring-brand-800' : 'bg-white text-slate-700 ring-slate-300'}`}>{f.label}</button>
        ))}
      </div>
      <ul className="mt-2 divide-y divide-gold-200/70 overflow-hidden rounded-2xl bg-white ring-1 ring-gold-200" aria-label="Ride app prices">
        {rows.map((q) => (
          <li key={q.id} className={`p-3 ${q.available ? '' : 'opacity-50'}`}>
            <div className="flex items-center gap-2.5">
              <span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-bold ${APP_STYLE[q.app] || 'bg-slate-200 text-slate-900'}`}>{q.app}</span>
              <span className="min-w-0 flex-1 font-semibold leading-tight text-slate-900">{q.ride}{best?.id === q.id && <span className="ml-1.5 rounded-full bg-gold-100 px-1.5 py-0.5 align-middle text-[10px] font-bold text-brand-800">Lowest</span>}</span>
              <span className="shrink-0 text-right">
                <span className="block font-bold text-brand-900">{range(q.total)}</span>
                {people > 1 && <span className="block text-xs text-slate-500">{range(q.per_person)} each</span>}
              </span>
              {APP_LINK[q.app] && q.available && (
                <a href={APP_LINK[q.app](leg.from, leg.to)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${q.app} for the live price`}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-brand-800 ring-1 ring-gold-300 hover:bg-gold-100"><ExternalLink size={15} aria-hidden /></a>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">{q.seats} seat{q.seats > 1 ? 's' : ''} · {q.vehicles} needed · pickup ~{q.pickup_min} min · {fmtDuration(q.minutes)} door to door{!q.available && q.note ? ` · ${q.note}` : ''}</p>
          </li>
        ))}
        {!rows.length && <li className="p-3 text-sm text-slate-600">No rides of this type.</li>}
      </ul>
      <p className="mt-2 text-xs text-slate-600">
        {anyLive ? 'Live quotes from the Yatra Pulse server where shown; others are estimates.' : 'Estimate, not a live price. Surge can raise it; check the app for the real fare.'}
      </p>
    </div>
  )
}

/* ================================ Summary ================================ */

function Summary({ totals, people, stops, legs }) {
  if (!totals) {
    const missing = stops.filter((s) => !s.loc).length
    return (
      <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-brand-700 via-brand-800 to-brand-900 p-6 text-gold-100 ring-1 ring-gold-500/30">
        <Sparkles className="text-gold-300" size={22} aria-hidden />
        <h2 className="mt-2 text-2xl text-white">Your trip total</h2>
        <p className="mt-2 text-sm text-gold-100/85">
          {missing ? `Pick ${missing === 1 ? 'one more place' : `${missing} more places`} to see the total time and cost.`
            : legs.some((l) => l.loading) ? 'Working out distances…' : 'Add a second stop to see the total.'}
        </p>
      </div>
    )
  }
  const t = totals
  return (
    <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-brand-700 via-brand-800 to-brand-900 p-5 text-gold-100 ring-1 ring-gold-500/30" data-testid="trip-total">
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold-400/15 blur-3xl" aria-hidden />
      <p className="text-xs font-semibold uppercase tracking-wide text-gold-300">Total for {people} {people > 1 ? 'people' : 'person'}</p>
      <p className="mt-1 font-serif text-3xl text-white">{range(t.total)}</p>
      {people > 1 && <p className="text-sm text-gold-100/85">{range(t.per_person)} per person</p>}

      <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
        <Stat label="Whole trip" value={fmtDuration(t.total_min)} />
        <Stat label="Back by" value={t.end_at} />
        <Stat label="On the road" value={fmtDuration(t.travel_min)} />
        <Stat label="Waiting / pickup" value={fmtDuration(t.wait_min)} />
      </div>

      <dl className="mt-4 space-y-1.5 text-sm">
        <Row label="Transport" value={range(t.transport)} />
        <Row label={`Food · ${t.meals} meal${t.meals === 1 ? '' : 's'} × ${people}`} value={range(t.food)} />
        {t.scooter_rent && <Row label="Scooter day rent" value={range(t.scooter_rent)} />}
        <Row label="Time at stops" value={fmtDuration(t.stay_min)} />
      </dl>

      <ol className="mt-4 space-y-0 border-t border-gold-500/20 pt-3 text-sm" aria-label="Timeline">
        {t.timeline.map((e, k) => e.kind === 'stop' ? (
          <li key={k} className="flex gap-2 py-1">
            <span className="w-16 shrink-0 text-xs font-semibold text-gold-300">{e.arrive}</span>
            <span className="min-w-0"><b className="text-white">{e.name}</b>{e.stay_min ? <span className="text-gold-100/75"> · {fmtDuration(e.stay_min)}{e.eat ? ' · meal' : ''}</span> : null}</span>
          </li>
        ) : (
          <li key={k} className="flex gap-2 py-0.5 text-xs text-gold-100/70">
            <span className="w-16 shrink-0">{e.at}</span>
            <span>↓ {e.mode} · {fmtDuration(e.minutes)} · {e.cost.max === 0 ? 'free' : range(e.cost)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] leading-snug text-gold-100/60">Fares and restaurant prices are estimates, not verified quotes.</p>
    </div>
  )
}

const Stat = ({ label, value }) => (
  <div className="rounded-xl bg-white/10 p-2.5 ring-1 ring-white/10">
    <p className="text-[11px] uppercase tracking-wide text-gold-300">{label}</p>
    <p className="font-bold text-white">{value}</p>
  </div>
)
const Row = ({ label, value }) => (
  <div className="flex justify-between gap-3"><dt className="text-gold-100/80">{label}</dt><dd className="font-semibold text-white">{value}</dd></div>
)
