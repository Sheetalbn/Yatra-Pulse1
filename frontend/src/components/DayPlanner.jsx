// "Plan my day" (flag VITE_FEATURE_DAY_PLAN): the traveller's saved places, scheduled into morning / afternoon /
// evening / night by the app's rules (src/utils/daySchedule.js) and the day's forecast (Open-Meteo).
// The AI only words a short note per stop from the facts the rules produced (backend, optional).
import { useState } from 'react'
import { CalendarClock, Sunrise, Sun, Sunset, Moon, Umbrella, Shirt, Droplets, CloudOff, Sparkles, Footprints, Car, Loader2, ThumbsUp } from 'lucide-react'
import { planDay, clock } from '../utils/daySchedule.js'
import { getDayForecast, explainSuggestions } from '../api/suggest.js'
import { useRegion } from '../regions/current.js'

const SLOT_ICON = { morning: Sunrise, afternoon: Sun, evening: Sunset, night: Moon }
const TIP_ICON = { rain: Umbrella, cold: Shirt, heat: Droplets, unknown: CloudOff, fine: ThumbsUp }
const TIP_TONE = { rain: 'bg-sky-50 text-sky-950 ring-sky-200', cold: 'bg-indigo-50 text-indigo-950 ring-indigo-200', heat: 'bg-amber-50 text-amber-950 ring-amber-200', unknown: 'bg-slate-50 text-slate-800 ring-slate-200', fine: 'bg-emerald-50 text-emerald-950 ring-emerald-200' }

const isoDay = (offset) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const dayLabel = (offset) => {
  if (offset === 0) return 'Today'
  if (offset === 1) return 'Tomorrow'
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}

export default function DayPlanner({ places }) {
  const region = useRegion()
  const [offset, setOffset] = useState(0)
  const [startHour, setStartHour] = useState(8)
  const [state, setState] = useState(null) // null | 'loading' | { plan, forecast, notes }

  const make = async () => {
    setState('loading')
    const centre = region?.map?.center || { lat: places[0]?.lat, lng: places[0]?.lng }
    const forecast = await getDayForecast({ lat: centre.lat, lng: centre.lng, date: isoDay(offset), timezone: region?.timezone || 'Asia/Kolkata' })
    const plan = planDay(places, { hours: forecast.unknown ? null : forecast.hours, startHour })
    const stops = plan.slots.flatMap((s) => s.stops.map((st) => ({ st, slot: s })))
    const notes = await explainSuggestions(
      stops.map(({ st }) => ({ id: st.place.id, name: st.place.name, facts: st.facts.slice(0, 6) })),
      { destination: region?.name || 'Puducherry', part_of_day: 'day plan', ...(plan.slots[0]?.weather ? { weather: { temp_c: plan.slots[0].weather.max_temp, rain_chance: plan.slots[0].weather.max_rain } } : {}) },
    )
    setState({ plan, forecast, notes })
  }

  return (
    <section className="card-surface mt-4 rounded-3xl bg-white p-5 ring-1 ring-slate-200" aria-labelledby="dayplan-h" data-testid="day-planner">
      <h2 id="dayplan-h" className="flex items-center gap-2 text-lg font-bold text-slate-900"><CalendarClock size={20} className="text-brand-700" aria-hidden />Plan my day</h2>
      <p className="mt-1 text-sm text-slate-600">Puts your {places.length} saved place{places.length === 1 ? '' : 's'} into morning, afternoon, evening and night, using that day&apos;s weather.</p>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold text-slate-700">Day
          <select value={offset} onChange={(e) => { setOffset(Number(e.target.value)); setState(null) }} className="mt-1 block min-h-12 rounded-xl bg-white px-3 ring-1 ring-slate-300">
            {Array.from({ length: 16 }, (_, i) => <option key={i} value={i}>{dayLabel(i)}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">Start at
          <select value={startHour} onChange={(e) => { setStartHour(Number(e.target.value)); setState(null) }} className="mt-1 block min-h-12 rounded-xl bg-white px-3 ring-1 ring-slate-300">
            {[6, 7, 8, 9, 10, 11].map((h) => <option key={h} value={h}>{clock(h * 60)}</option>)}
          </select>
        </label>
        <button type="button" onClick={make} disabled={state === 'loading'} data-testid="dayplan-go"
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-800 px-6 font-bold text-gold-100 hover:bg-brand-700 disabled:opacity-60">
          {state === 'loading' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Sparkles size={18} aria-hidden />} {state && state !== 'loading' ? 'Plan again' : 'Plan my day'}
        </button>
      </div>

      {state && state !== 'loading' && (
        <div className="mt-4" aria-live="polite">
          <ul className="grid gap-2 sm:grid-cols-2" data-testid="dayplan-tips">
            {state.plan.tips.map((t) => {
              const Icon = TIP_ICON[t.kind]
              return <li key={t.kind} data-kind={t.kind} className={`flex items-start gap-2 rounded-2xl p-3 text-sm font-medium ring-1 ${TIP_TONE[t.kind]}`}><Icon size={18} className="mt-0.5 shrink-0" aria-hidden />{t.text}</li>
            })}
          </ul>

          <ol className="mt-4 space-y-4">
            {state.plan.slots.map((s) => {
              const Icon = SLOT_ICON[s.id]
              return (
                <li key={s.id} data-testid={`dayplan-slot-${s.id}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                    <h3 className="flex items-center gap-2 font-bold text-slate-900"><Icon size={18} className="text-gold-600" aria-hidden />{s.label}</h3>
                    {s.weather && <span className="text-xs font-semibold text-slate-600">{s.weather.min_temp}–{s.weather.max_temp}°C · rain {s.weather.max_rain}%</span>}
                  </div>
                  <ol className="mt-2 space-y-2">
                    {s.stops.map((st) => {
                      const ai = state.notes.method === 'ai' && state.notes.ai_ids?.includes(st.place.id)
                      return (
                        <li key={st.place.id} className="flex gap-3 rounded-2xl bg-slate-50 p-3">
                          <span className="w-[92px] shrink-0 text-xs font-bold tabular-nums text-brand-800">{clock(st.arrive)}<br /><span className="font-medium text-slate-500">to {clock(st.leave)}</span></span>
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-slate-900">{st.place.name}</p>
                            <p className="mt-0.5 text-sm text-slate-700">{state.notes.reasons[st.place.id]}{ai && <span className="ml-1.5 rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-800">AI-worded</span>}</p>
                            {st.travel.mode && (
                              <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                                {st.travel.mode === 'walk' ? <Footprints size={13} aria-hidden /> : <Car size={13} aria-hidden />}
                                {st.travel.minutes} min {st.travel.mode === 'walk' ? 'walk' : 'by auto or cab'} from the last stop
                              </p>
                            )}
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                </li>
              )
            })}
          </ol>

          {state.plan.unplaced.length > 0 && (
            <div className="mt-4 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200" data-testid="dayplan-unplaced">
              <p className="font-bold">Didn&apos;t fit today</p>
              <p className="mt-0.5">{state.plan.unplaced.map((u) => u.place.name).join(', ')}. Try another day or start earlier.</p>
            </div>
          )}

          <p className="mt-3 text-xs text-slate-500">
            Times are a guide: visit lengths and travel are estimates (walks up to 1.2 km, rides beyond), and opening hours aren&apos;t checked.
            {state.forecast.unknown ? ` Weather not known: ${state.forecast.reason}` : ` Weather: Open-Meteo, ${new Date(state.forecast.fetched_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.`}
            {state.notes.method === 'ai' ? ' Notes worded by AI from the plan\u2019s facts; the plan itself is the app\u2019s rules.' : ''}
          </p>
        </div>
      )}
    </section>
  )
}
