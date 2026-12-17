// "Which bus" panel: the steps of a bus plan (walk / auto / bus / boat) with
// route numbers and the next buses at that time. Used by Trip Plan and Fair Price.
import { Bus, Footprints, CarTaxiFront, Ship, Clock } from 'lucide-react'
import { DataBadge, inr } from './ui.jsx'
import BusBooking from './BusBooking.jsx'

const ICON = { walk: Footprints, auto: CarTaxiFront, bus: Bus, other: Ship }
const range = (r) => (!r ? 'N/A' : r.min === r.max ? inr(r.min) : `${inr(r.min)} to ${inr(r.max)}`)

export default function BusDetails({ plan, people = 1, className = '' }) {
  if (!plan) return null
  if (!plan.available && !plan.segments?.length) {
    return <p className={`flex items-start gap-1.5 rounded-2xl bg-white p-3 text-sm text-slate-700 ring-1 ring-gold-200 ${className}`}><Bus size={16} className="mt-0.5 shrink-0 text-brand-700" aria-hidden /> {plan.reason}</p>
  }
  return (
    <section aria-label="Which bus to take" className={`rounded-2xl bg-white p-3 ring-1 ring-gold-200 sm:p-4 ${className}`}>
      <h3 className="flex items-center gap-2 text-sm font-bold text-brand-900"><Bus size={16} className="text-gold-600" aria-hidden /> Which bus to take</h3>
      {!plan.available && <p role="alert" className="mt-2 rounded-xl bg-rose-50 p-2 text-sm font-semibold text-[#8c2f39] ring-1 ring-rose-200">{plan.reason}</p>}
      <ol className="mt-2 space-y-2">
        {plan.segments.map((s, i) => {
          const Icon = ICON[s.kind] || Bus
          return (
            <li key={i} className="flex gap-2.5">
              <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${s.kind === 'bus' ? 'bg-brand-800 text-gold-200' : 'bg-ivory text-brand-800 ring-1 ring-gold-200'}`}><Icon size={14} aria-hidden /></span>
              <div className="min-w-0 text-sm">
                {s.kind === 'bus' ? (
                  <>
                    <p className="flex flex-wrap items-center gap-1">
                      {s.routes.length ? s.routes.map((r) => <span key={r} className="rounded-md bg-gold-100 px-1.5 py-0.5 text-xs font-bold text-brand-900 ring-1 ring-gold-300">{r}</span>)
                        : <span className="rounded-md bg-gold-100 px-1.5 py-0.5 text-xs font-bold text-brand-900 ring-1 ring-gold-300">{s.label}</span>}
                      <span className="text-slate-600">towards {s.towards}</span>
                    </p>
                    <p className="mt-0.5 font-semibold text-slate-900">{s.from.name} → {s.to.name}</p>
                    <p className="text-xs text-slate-600">{s.km} km · about {s.minutes} min on the bus · {range(s.fare_pp)} a ticket{people > 1 ? ` × ${people}` : ''}</p>
                    <p className={`mt-1 flex items-start gap-1 text-xs ${s.timing.available ? 'text-brand-800' : 'font-semibold text-[#8c2f39]'}`}><Clock size={12} className="mt-0.5 shrink-0" aria-hidden /> {s.timing.text}</p>
                    {s.note && <p className="text-xs text-slate-500">{s.note}</p>}
                  </>
                ) : (
                  <p className="text-slate-800">{s.text}{s.minutes ? <span className="text-slate-500"> · {s.minutes} min</span> : null}{s.cost?.max ? <span className="text-slate-500"> · {range(s.cost)}</span> : null}</p>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        Bus times are estimated from the published timetable.
        <DataBadge status={plan.data_status} sourceLabel={plan.source_label} compact />
      </div>
      <BusBooking compact className="mt-3 !p-0 !ring-0" />
      <p className="mt-1 text-[11px] text-slate-500">Town buses above: no booking, pay the conductor.</p>
    </section>
  )
}
