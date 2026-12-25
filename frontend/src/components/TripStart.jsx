// Start of every trip: From (home town by default) → To (a destination), date and start time.
// Then "Suggested for you": code ranks places by what the traveller saved, the start time and the forecast
// (utils/suggest.js); the AI may only reword those facts into one line (api/suggest.js), and says so.
import { useEffect, useMemo, useState } from 'react'
import { MapPin, Navigation, CalendarDays, Clock, Sparkles, CloudRain, Sun, CloudSun, Heart, RotateCcw, Pencil, Loader2, ArrowRight, Info } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { useRegion, setRegion } from '../regions/current.js'
import { allPacks, isLive, getPack } from '../regions/registry.js'
import { FEATURES } from '../config/env.js'
import { getAllPlaces } from '../api/client.js'
import { getForecast, explainSuggestions } from '../api/suggest.js'
import { suggestPlaces, SLOT_LABEL, slotOf } from '../utils/suggest.js'
import { usePlacePhoto } from '../api/photos.js'
import { blankTrip, getTrip, saveTrip, clearTrip, hourOf, todayIso, useTripStore, getHomeTown, TOWNS, reopenDestination } from '../state/trip.js'
import { CATEGORY_LABEL } from './ui.jsx'
import { CATEGORY_ICON } from './SwipeCard.jsx'

const field = 'min-h-12 w-full rounded-2xl bg-ivory px-4 text-[15px] text-brand-900 ring-1 ring-gold-200 focus:outline-none focus:ring-2 focus:ring-brand-600'
const fmtDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
const fmtTime = (t) => { const h = hourOf(t); const hh = Math.floor(h); const mm = Math.round((h - hh) * 60); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}` }

/**
 * part: 'all' (trip bar + suggestions), 'header' (trip bar or the trip form only) or 'suggestions' (only the
 * "Suggested for you" card, once a trip is set). Trip Plan shows the header first and the suggestions last.
 */
export default function TripStart({ part = 'all' }) {
  useTripStore()
  const region = useRegion()
  const trip = getTrip()
  const [editing, setEditing] = useState(!trip?.started)
  if (FEATURES.destPicker) {
    // The place is chosen on the page after login; Trip Plan only shows the trip and its suggestions.
    const t = { ...(trip || blankTrip(region?.id)), to: region?.id || trip?.to, started: true }
    if (part === 'suggestions') return <TripSuggestionsFor trip={t} />
    return <TripSummary trip={t} onEdit={reopenDestination} picker showSuggestions={part === 'all'} />
  }
  if (part === 'suggestions') return trip?.started ? <TripSuggestionsFor trip={trip} /> : null
  if (!trip?.started || editing) return <TripForm initial={trip?.started ? trip : blankTrip(region?.id)} onDone={() => setEditing(false)} />
  return <TripSummary trip={trip} onEdit={() => setEditing(true)} showSuggestions={part === 'all'} />
}

function TripSuggestionsFor({ trip }) {
  const pack = getPack(trip.to)
  return isLive(pack) ? <Suggestions trip={trip} pack={pack} /> : (
    <p className="card-surface rounded-3xl bg-white p-5 text-sm text-slate-700">Suggestions for {pack?.name || 'this place'} come once its places are added. {allPacks().filter(isLive).map((p) => p.name).join(', ')} have them today.</p>
  )
}

function TripForm({ initial, onDone }) {
  const [t, setT] = useState(initial)
  const [error, setError] = useState('')
  const packs = allPacks()
  const choosable = FEATURES.regions ? packs : packs.filter((p) => p.id === initial.to)
  const set = (k) => (e) => { setT((x) => ({ ...x, [k]: e.target.value })); setError('') }
  const submit = (e) => {
    e.preventDefault()
    if (!t.from.trim()) return setError('Where are you starting from?')
    if (!getPack(t.to)) return setError('Choose where you are going.')
    if (!t.date || t.date < todayIso()) return setError('Choose today or a later date.')
    if (FEATURES.regions) setRegion(t.to)
    saveTrip({ ...t, from: t.from.trim(), started: true })
    onDone()
  }
  return (
    <form onSubmit={submit} noValidate aria-label="Plan a new trip" className="card-surface mb-5 rounded-3xl bg-white p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-2xl text-brand-900"><Navigation size={22} className="text-gold-600" aria-hidden /> Where’s this trip?</h2>
      <p className="mt-1 text-sm text-slate-600">Every trip starts with where you leave from and where you’re going.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-brand-900">From
          <input aria-label="From" list="trip-from-towns" value={t.from} onChange={set('from')} placeholder="Your home town, e.g. Chennai" className={`${field} mt-1 font-normal`} />
          <datalist id="trip-from-towns">{TOWNS.map((x) => <option key={x} value={x} />)}</datalist>
          {!getHomeTown() && <span className="mt-1 block text-xs font-normal text-slate-500">Tip: save your home town in Profile settings and it fills in here.</span>}
        </label>
        <label className="block text-sm font-semibold text-brand-900">To
          <select aria-label="To" value={t.to || ''} onChange={set('to')} className={`${field} mt-1 font-normal`}>
            {!t.to && <option value="">Choose a destination</option>}
            {choosable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold text-brand-900">Date
          <input aria-label="Trip date" type="date" min={todayIso()} value={t.date} onChange={set('date')} className={`${field} mt-1 font-normal`} />
        </label>
        <label className="block text-sm font-semibold text-brand-900">Start sightseeing at
          <input aria-label="Start sightseeing at" type="time" value={t.time} onChange={set('time')} className={`${field} mt-1 font-normal`} />
        </label>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">{error}</p>}
      <button type="submit" className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-gold-500 px-6 text-sm font-bold text-brand-900 hover:bg-gold-400">
        Show suggestions <ArrowRight size={16} aria-hidden />
      </button>
    </form>
  )
}

function TripSummary({ trip, onEdit, picker = false, showSuggestions = true }) {
  const pack = getPack(trip.to)
  const newTrip = () => { clearTrip() }
  const setWhen = (k) => (e) => e.target.value && saveTrip({ ...trip, [k]: e.target.value })
  return (
    <section aria-label="Your trip" className="mb-5 space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-3xl bg-brand-800 px-5 py-4 text-gold-100">
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-lg font-semibold text-white">
          <MapPin size={18} className="text-gold-400" aria-hidden /> {trip.from ? <>{trip.from} <ArrowRight size={16} className="text-gold-400" aria-label="to" /> </> : 'Trip to '}{pack?.name || trip.to}
        </p>
        {picker ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <label className="inline-flex items-center gap-1"><CalendarDays size={15} aria-hidden /><span className="sr-only">Trip date</span>
              <input type="date" aria-label="Trip date" min={todayIso()} value={trip.date} onChange={setWhen('date')} className="min-h-10 rounded-full bg-white/10 px-3 text-white ring-1 ring-white/20 [color-scheme:dark]" /></label>
            <label className="inline-flex items-center gap-1"><Clock size={15} aria-hidden /><span className="sr-only">Start sightseeing at</span>
              <input type="time" aria-label="Start sightseeing at" value={trip.time} onChange={setWhen('time')} className="min-h-10 rounded-full bg-white/10 px-3 text-white ring-1 ring-white/20 [color-scheme:dark]" /></label>
          </p>
        ) : (
        <p className="flex items-center gap-3 text-sm">
          <span className="inline-flex items-center gap-1"><CalendarDays size={15} aria-hidden /> {fmtDate(trip.date)}</span>
          <span className="inline-flex items-center gap-1"><Clock size={15} aria-hidden /> {fmtTime(trip.time)}</span>
        </p>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onEdit} aria-label={picker ? 'Change place' : 'Change trip'} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white/10 px-4 text-sm font-semibold ring-1 ring-white/20 hover:bg-white/20"><Pencil size={14} aria-hidden /> {picker ? 'Change place' : 'Change'}</button>
          {!picker && <button type="button" onClick={newTrip} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-gold-500 px-4 text-sm font-bold text-brand-900 hover:bg-gold-400"><RotateCcw size={14} aria-hidden /> New trip</button>}
        </div>
      </div>
      {showSuggestions && <TripSuggestionsFor trip={trip} />}
    </section>
  )
}

function WeatherLine({ weather, slot }) {
  if (!weather) return <p className="flex items-center gap-2 text-sm text-slate-600"><Loader2 size={15} className="animate-spin" aria-hidden /> Checking the forecast…</p>
  if (weather.unknown) return <p className="flex items-center gap-2 text-sm text-slate-600"><Info size={15} aria-hidden /> Weather: not known. {weather.reason}</p>
  const Icon = weather.rain_chance >= 60 ? CloudRain : weather.rain_chance >= 30 ? CloudSun : Sun
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
      <Icon size={17} className="text-gold-600" aria-hidden />
      <strong>Forecast at {weather.hour}:00:</strong> {Math.round(weather.temp_c)}°C, {weather.rain_chance}% chance of rain
      <span className="text-xs text-slate-500">· Open-Meteo, checked {new Date(weather.fetched_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
    </p>
  )
}

function Suggestions({ trip, pack }) {
  const { savedIds, toggleSave, announce } = useApp()
  const [places, setPlaces] = useState(null)
  const [weather, setWeather] = useState(null)
  const [reasons, setReasons] = useState({ method: 'rules', reasons: {} })
  const hour = hourOf(trip.time)

  useEffect(() => {
    let alive = true
    getAllPlaces().then((p) => alive && setPlaces(p)).catch(() => alive && setPlaces([]))
    return () => { alive = false }
  }, [pack.id])
  useEffect(() => {
    let alive = true
    setWeather(null)
    getForecast({ lat: pack.map.center.lat, lng: pack.map.center.lng, date: trip.date, hour, timezone: pack.timezone || 'Asia/Kolkata' }).then((w) => alive && setWeather(w))
    return () => { alive = false }
  }, [pack.id, trip.date, hour]) // eslint-disable-line react-hooks/exhaustive-deps

  // Rank only once the forecast answer (or "not known") is in, so the list doesn't reshuffle.
  // Saved ids are read when ranking starts: saving a suggestion doesn't make the list jump.
  const likedKey = places && weather ? savedIds.join(',') : ''
  const result = useMemo(() => (places && weather
    ? suggestPlaces({ places, likedIds: likedKey ? likedKey.split(',') : [], startHour: hour, weather: weather.unknown ? null : weather })
    : null), [places, weather, hour]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!result) return undefined
    let alive = true
    const items = result.suggestions.map((s) => ({ id: s.place.id, name: s.place.name, facts: s.facts }))
    const context = { destination: pack.name, from: trip.from, part_of_day: SLOT_LABEL[result.basis.slot], weather: weather && !weather.unknown ? { temp_c: Math.round(weather.temp_c), rain_chance: weather.rain_chance } : null }
    explainSuggestions(items, context).then((r) => alive && setReasons(r))
    return () => { alive = false }
  }, [result]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="card-surface rounded-3xl bg-white p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-2xl text-brand-900"><Sparkles size={22} className="text-gold-600" aria-hidden /> Suggested for you</h2>
      <p className="mt-1 text-sm text-slate-600">
        {result?.basis.liked
          ? `Based on your ${result.basis.liked} saved place${result.basis.liked > 1 ? 's' : ''}, ${SLOT_LABEL[result.basis.slot]} start and the weather.`
          : `Based on popular places, your ${SLOT_LABEL[slotOf(hour)]} start and the weather. Save places on Discover to make it yours.`}
      </p>
      <div className="mt-3 rounded-2xl bg-ivory px-4 py-3 ring-1 ring-gold-200"><WeatherLine weather={weather} slot={slotOf(hour)} /></div>
      {!result ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-slate-600"><Loader2 size={16} className="animate-spin" aria-hidden /> Finding places…</p>
      ) : result.suggestions.length === 0 ? (
        <p className="mt-4 text-sm text-slate-700">Nothing fits this time and weather well. Try another start time.</p>
      ) : (
        <ul className="mt-4 grid gap-3 md:grid-cols-2" aria-label="Suggested places">
          {result.suggestions.map((s) => (
            <SuggestionCard key={s.place.id} s={s} reason={reasons.reasons[s.place.id]} ai={reasons.method === 'ai' && reasons.ai_ids?.includes(s.place.id)}
              saved={savedIds.includes(s.place.id)} onSave={() => { const was = savedIds.includes(s.place.id); toggleSave(s.place.id); announce(was ? `Removed ${s.place.name}` : `Saved ${s.place.name}`) }} />
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-slate-500">Ranked by fixed rules. {reasons.method === 'ai' ? '“AI-written” lines were reworded by AI from the same facts.' : 'Each line shows why.'}</p>
    </div>
  )
}

function SuggestionCard({ s, reason, ai, saved, onSave }) {
  const p = s.place
  const photo = usePlacePhoto(p)
  const Icon = CATEGORY_ICON[p.category] || MapPin
  return (
    <li className="flex gap-3 rounded-2xl bg-white p-3 ring-1 ring-slate-200" data-testid="suggestion">
      <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-brand-100">
        {photo?.url ? <img src={photo.url} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full w-full place-items-center text-brand-700"><Icon size={26} aria-hidden /></span>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-base font-bold leading-snug text-brand-900">{p.name}</h3>
            <p className="text-xs text-slate-500">{CATEGORY_LABEL[p.category] || 'Place'}</p>
          </div>
          <button type="button" onClick={onSave} aria-pressed={saved} aria-label={saved ? `Unsave ${p.name}` : `Save ${p.name}`}
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ring-1 ${saved ? 'bg-rose-50 text-rose-600 ring-rose-200' : 'text-slate-500 ring-slate-200 hover:text-rose-600'}`}>
            <Heart size={18} fill={saved ? 'currentColor' : 'none'} aria-hidden />
          </button>
        </div>
        <p className="mt-1 text-sm leading-snug text-slate-700">{reason || `${s.facts.join('. ')}.`}</p>
        {ai && <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-gold-100 px-2 py-0.5 text-[11px] font-semibold text-brand-900"><Sparkles size={11} aria-hidden /> AI-written</p>}
      </div>
    </li>
  )
}
