// "Book a bus" panel. Town buses inside Puducherry can't be booked — you pay the conductor.
// Intercity buses (Chennai, Bengaluru, Karaikal…) are booked on the operators' official site
// or their booking partners. We only LINK to them; prices and times are always shown there, live.
// Links checked Dec 2026.
import { useState } from 'react'
import { Ticket, ExternalLink } from 'lucide-react'

const TRIPS = [
  {
    id: 'from-chennai', label: 'Chennai → Puducherry',
    hint: 'About 3½ hours by road · government and private buses through the day',
    links: [
      { name: 'redBus', note: 'Compare times, seats & prices', url: 'https://www.redbus.in/bus-tickets/chennai-to-pondicherry' },
      { name: 'TNSTC / SETC', note: 'Tamil Nadu government buses (official)', url: 'https://www.tnstc.in' },
    ],
  },
  {
    id: 'to-chennai', label: 'Puducherry → Chennai',
    hint: 'Buses leave from the Puducherry New Bus Stand (Maraimalai Adigal Salai)',
    links: [
      { name: 'redBus', note: 'Compare times, seats & prices', url: 'https://www.redbus.in/bus-tickets/pondicherry-to-chennai' },
      { name: 'TNSTC / SETC', note: 'Tamil Nadu government buses (official)', url: 'https://www.tnstc.in' },
    ],
  },
  {
    id: 'other', label: 'Other cities (Bengaluru, Karaikal…)',
    hint: 'PRTC is Puducherry’s own government bus company',
    links: [
      { name: 'redBus · all Puducherry buses', note: 'Search any route to or from Puducherry', url: 'https://www.redbus.in/buses/pondicherry-bus-tickets' },
      { name: 'PRTC on redBus', note: 'Puducherry Road Transport Corporation', url: 'https://www.redbus.com/bus-travels/puducherry-road-transport-corporation-prtc' },
      { name: 'PRTC on AbhiBus', note: 'Official PRTC booking partner', url: 'https://www.abhibus.com/operator/5917/prtc' },
    ],
  },
]

export default function BusBooking({ className = '', compact = false }) {
  const [trip, setTrip] = useState(TRIPS[0].id)
  const t = TRIPS.find((x) => x.id === trip) || TRIPS[0]
  return (
    <section aria-label="Book a bus ticket" className={`rounded-2xl bg-white p-3 ring-1 ring-gold-200 sm:p-4 ${className}`}>
      <h3 className="flex items-center gap-2 text-sm font-bold text-brand-900"><Ticket size={16} className="text-gold-600" aria-hidden /> Book a bus ticket</h3>
      {!compact && (
        <p className="mt-1 text-xs text-slate-600">
          <b>Town buses</b> inside Puducherry don’t need booking. Get on and pay the conductor in cash.
          For buses <b>between cities</b>, book here:
        </p>
      )}
      <div role="radiogroup" aria-label="Which journey" className="mt-2 flex flex-wrap gap-1.5">
        {TRIPS.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={trip === x.id} onClick={() => setTrip(x.id)}
            className={`min-h-9 rounded-full px-3 text-xs font-semibold ring-1 transition ${trip === x.id ? 'bg-brand-800 text-gold-100 ring-brand-800' : 'bg-ivory text-brand-800 ring-gold-200 hover:bg-gold-100'}`}>
            {x.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">{t.hint}</p>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {t.links.map((l) => (
          <li key={l.url}>
            <a href={l.url} target="_blank" rel="noopener noreferrer"
              className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-ivory px-3 py-2 ring-1 ring-gold-200 hover:bg-gold-100">
              <span className="min-w-0">
                <span className="block text-sm font-bold text-brand-900">{l.name}</span>
                <span className="block truncate text-xs text-slate-600">{l.note}</span>
              </span>
              <ExternalLink size={15} className="shrink-0 text-brand-700" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-slate-500">Live prices, times and seats are shown on the booking site. Yatra Pulse doesn’t sell tickets or take any commission.</p>
    </section>
  )
}
