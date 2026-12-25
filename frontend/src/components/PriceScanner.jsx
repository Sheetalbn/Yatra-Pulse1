import { useNow, cityParts } from '../state/clock.js'
import RegionComingSoon from './RegionComingSoon.jsx'
import { useRegion } from '../regions/current.js'
import { regionLabel } from '../regions/registry.js'
import { useEffect, useMemo, useState } from 'react'
import { ArrowDownUp, Route as RouteIcon, Bus, Car, CarTaxiFront, Scale } from 'lucide-react'
import { IndianRupee, Loader2, CheckCircle2, AlertTriangle, AlertOctagon, HelpCircle, Flag, Receipt, MessageCircleHeart, Info } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { getBenchmarks, checkPrice, getAutoDistance, getBusRoutes } from '../api/client.js'
import { busPlan } from '../utils/tripRules.js'
import BusDetails from './BusDetails.jsx'
import { VERDICTS, ESTABLISHED_SAMPLE_SIZE, PRICE_DISCLAIMER } from '../utils/priceRules.js'
import { SectionTitle, Chip, DataBadge, inr, formatDate, ErrorState, errorText } from './ui.jsx'
import ReportStatus from './ReportStatus.jsx'
import LocationPicker from './LocationPicker.jsx'

const TRANSPORT_ICON = { auto_rickshaw: CarTaxiFront, town_bus: Bus, cab: Car }
const shortName = (b) => b.item_name.replace(/ (fare|ticket)? ?\(minimum\)/i, '').replace('Auto-rickshaw', 'Auto').replace('Cab / taxi', 'Cab / taxi')

const CATEGORIES = [
  { id: 'transport', label: 'Transport' },
  { id: 'food', label: 'Food & Drink' },
  { id: 'rental', label: 'Rentals' },
]

const VERDICT_STYLE = {
  [VERDICTS.WITHIN]: { cls: 'bg-emerald-50 text-emerald-900 ring-emerald-300', chip: 'bg-emerald-600 text-white', Icon: CheckCircle2, short: 'Fair' },
  [VERDICTS.SLIGHT]: { cls: 'bg-amber-50 text-amber-950 ring-amber-300', chip: 'bg-amber-400 text-slate-900', Icon: AlertTriangle, short: 'A bit high', title: 'A little above reported local prices' },
  [VERDICTS.SIGNIFICANT]: { cls: 'bg-rose-50 text-rose-950 ring-rose-300', chip: 'bg-[#8c2f39] text-white', Icon: AlertOctagon, short: 'Above usual', title: 'Well above reported local prices' },
  [VERDICTS.INSUFFICIENT]: { cls: 'bg-slate-50 text-slate-900 ring-slate-300', chip: 'bg-slate-500 text-white', Icon: HelpCircle, short: 'Not enough data' },
  [VERDICTS.TAX]: { cls: 'bg-sky-50 text-sky-950 ring-sky-200', chip: 'bg-sky-600 text-white', Icon: Receipt, short: 'Tax' },
  [VERDICTS.OPTIONAL]: { cls: 'bg-brand-50 text-brand-900 ring-gold-300', chip: 'bg-brand-700 text-white', Icon: Info, short: 'Optional' },
}

/** Before a check: three short steps instead of a paragraph (and no tall empty panel). */
function HowItWorks() {
  const steps = [
    ['Pick what you\'re paying for', 'Transport, food & drink or rentals.'],
    ['Enter the trip and the price', 'Where from and to, and what you were quoted.'],
    ['See if it\'s fair', 'The usual local range, how many prices it\'s based on, and a polite way to ask.'],
  ]
  return (
    <section aria-label="How Fair Price works" className="relative overflow-hidden rounded-3xl bg-linear-to-br from-brand-700 via-brand-800 to-brand-900 p-6 text-gold-100 ring-1 ring-gold-500/30 lg:sticky lg:top-24">
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gold-400/15 blur-3xl" aria-hidden />
      <div className="relative flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gold-500 text-brand-900"><Scale size={22} aria-hidden /></span>
        <h2 className="text-2xl text-gold-100">Is it a fair price?</h2>
      </div>
      <ol className="relative mt-5 space-y-4">
        {steps.map(([title, body], i) => (
          <li key={title} className="flex gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-bold text-gold-300 ring-1 ring-gold-500/30" aria-hidden>{i + 1}</span>
            <span><span className="block font-semibold text-gold-100">{title}</span><span className="block text-sm text-gold-100/75">{body}</span></span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default function PriceScanner() {
  // Prices are only ever compared within the same region; a region without data shows "Not known".
  if (useRegion()?.status !== 'live') return <RegionComingSoon screen="price" />
  return <PriceScannerLive />
}

function PriceScannerLive() {
  return (
    <div>
      <SectionTitle icon={IndianRupee} title="Fair Price" />
      <QuickCheck />
    </div>
  )
}

/* ============================== Quick Check ============================== */

function QuickCheck() {
  const { announce, openReport, userLocation, gpsStatus } = useApp()
  const startPlace = regionLabel(useRegion(), 'start_place')
  const [benchmarks, setBenchmarks] = useState([])
  const [distMode, setDistMode] = useState('places') // 'places' (From → To) | 'km'
  const [from, setFrom] = useState(null)
  const [to, setTo] = useState(null)
  const [trip, setTrip] = useState(null) // { km, minutes, provider, approximate, loading }
  const [category, setCategory] = useState('transport')
  const [itemKey, setItemKey] = useState('auto_rickshaw')
  const [km, setKm] = useState('3')
  const [qty, setQty] = useState('1')
  const [quoted, setQuoted] = useState('')
  const [peak, setPeak] = useState(false)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)

  const [loadError, setLoadError] = useState(null)
  const [checkError, setCheckError] = useState(null)
  const [tries, setTries] = useState(0)
  const { dataVersion } = useApp()
  useEffect(() => {
    setLoadError(null)
    getBenchmarks().then(setBenchmarks).catch((e) => setLoadError(e))
  }, [tries, dataVersion])

  const items = useMemo(() => benchmarks.filter((b) => b.category === category && b.unit !== 'per_km'), [benchmarks, category])
  const item = benchmarks.find((b) => b.item_key === itemKey)
  const isAuto = item?.unit === 'minimum' // any distance fare: auto, bus, cab
  const isRental = item?.unit === 'per_day'

  // Bus chosen with From → To: which bus to take, right now
  const [busRoutes, setBusRoutes] = useState(null)
  useEffect(() => {
    if (itemKey !== 'town_bus' || busRoutes) return
    getBusRoutes().then(setBusRoutes).catch(() => setBusRoutes([]))
  }, [itemKey, busRoutes])
  const nowMin = useNow('minute') // re-plan the next bus as the clock moves on
  const bus = useMemo(() => {
    if (itemKey !== 'town_bus' || distMode !== 'places' || !from || !to || !busRoutes) return null
    return busPlan({ from, to, departMin: cityParts(nowMin).minutes, routes: busRoutes, benchmarks })
  }, [itemKey, distMode, from, to, busRoutes, benchmarks, nowMin])

  // From + To chosen → fetch the road distance and use it as km
  useEffect(() => {
    if (distMode !== 'places' || !from || !to) { setTrip(null); return }
    let alive = true
    setTrip({ loading: true })
    getAutoDistance(from, to).then((t) => {
      if (!alive) return
      setTrip({ ...t, loading: false })
      setKm(String(t.km))
      setResult(null)
    })
    return () => { alive = false }
  }, [from, to, distMode])

  useEffect(() => {
    if (items.length && !items.some((i) => i.item_key === itemKey)) setItemKey(items[0].item_key)
    setResult(null)
  }, [category, items]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault()
    if (!quoted) return
    if (isAuto && !(Number(km) > 0)) return setCheckError({ message: 'Enter how far you are going (km), or pick From and To.' })
    setBusy(true)
    setCheckError(null)
    try {
      const r = await checkPrice(itemKey, Number(quoted), { isPeakOrPremium: peak, km: isAuto ? Number(km) : null, qty: isAuto ? 1 : Number(qty) || 1 })
      setResult(r)
      announce(`${r.verdict}. Fair range ${r.fair_min} to ${r.fair_max} rupees.`)
    } catch (err) {
      setResult(null)
      setCheckError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <form onSubmit={submit} className="min-w-0 card-surface space-y-4 rounded-3xl bg-white p-5 ring-1 ring-slate-200">
        <div>
          <span className="text-sm font-semibold text-slate-800">What are you paying for?</span>
          <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
            {CATEGORIES.map((c) => <Chip key={c.id} active={category === c.id} onClick={() => setCategory(c.id)}>{c.label}</Chip>)}
          </div>
        </div>

        {category === 'transport' ? (
          <div>
            <span className="text-sm font-semibold text-slate-800">How are you travelling?</span>
            <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Transport type">
              {items.map((b) => {
                const Icon = TRANSPORT_ICON[b.item_key] || Car
                const on = itemKey === b.item_key
                return (
                  <button key={b.id} type="button" role="radio" aria-checked={on} onClick={() => { setItemKey(b.item_key); setResult(null) }}
                    className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl text-sm font-bold ring-1 transition ${on ? 'bg-brand-700 text-white ring-brand-700 hc-dark-bg' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'}`}>
                    <Icon size={24} aria-hidden /> {shortName(b)}
                    <span className={`text-[11px] font-medium ${on ? 'text-white/80' : 'text-slate-500'}`}>from ₹{b.min_inr}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ) : (
          <label className="block">
            <span className="text-sm font-semibold text-slate-800">Item</span>
            <select value={itemKey} onChange={(e) => { setItemKey(e.target.value); setResult(null) }} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base">
              {items.map((b) => <option key={b.id} value={b.item_key}>{b.item_name}</option>)}
            </select>
          </label>
        )}

        {isAuto && (
          <div className="space-y-3 rounded-2xl bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-800">Your trip</span>
              <div role="radiogroup" aria-label="How to enter the trip" className="flex rounded-xl bg-slate-200 p-1 text-xs font-bold">
                {[['places', 'From → To'], ['km', 'I know the km']].map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={distMode === id} onClick={() => setDistMode(id)}
                    className={`min-h-10 rounded-lg px-3 ${distMode === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>{label}</button>
                ))}
              </div>
            </div>
            {distMode === 'places' ? (
              <>
                <LocationPicker label="From" value={from} onChange={setFrom} myLocation={{ id: 'me', name: gpsStatus === 'on' ? 'My current location (GPS)' : `My location (${startPlace})`, lat: userLocation.lat, lng: userLocation.lng }} />
                <div className="flex justify-center">
                  <button type="button" onClick={() => { setFrom(to); setTo(from) }} aria-label="Swap From and To" className="grid h-10 w-10 place-items-center rounded-full bg-white text-slate-700 ring-1 ring-slate-300"><ArrowDownUp size={16} aria-hidden /></button>
                </div>
                <LocationPicker label="To" value={to} onChange={setTo} myLocation={{ id: 'me', name: 'My location', lat: userLocation.lat, lng: userLocation.lng }} />
                {trip && (
                  <p className="flex items-start gap-2 rounded-xl bg-white p-2.5 text-sm text-slate-800 ring-1 ring-slate-200" aria-live="polite">
                    <RouteIcon size={16} className="mt-0.5 shrink-0 text-brand-700" aria-hidden />
                    {trip.loading ? 'Measuring the road distance…' : (
                      <span><strong>{trip.km} km by road</strong>{trip.minutes ? ` · about ${trip.minutes} min` : ''}<span className="block text-xs text-slate-600">{trip.provider}{trip.approximate ? '. Couldn’t reach the route service' : ''}</span></span>
                    )}
                  </p>
                )}
                {bus && <BusDetails plan={bus} />}
              </>
            ) : (
              <label className="block">
                <span className="text-sm font-semibold text-slate-800">Distance (km)</span>
                <input type="number" inputMode="decimal" min="0.5" step="0.5" value={km} onChange={(e) => setKm(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base" />
              </label>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          {isAuto ? null : (
            <label className="block">
              <span className="text-sm font-semibold text-slate-800">{isRental ? 'Days' : 'Quantity'}</span>
              <input type="number" inputMode="numeric" min="1" step="1" value={qty} onChange={(e) => setQty(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base" />
            </label>
          )}
          <label className={`block ${isAuto ? 'col-span-2' : ''}`}>
            <span className="text-sm font-semibold text-slate-800">Price quoted (₹)</span>
            <input type="number" inputMode="numeric" min="0" required value={quoted} onChange={(e) => setQuoted(e.target.value)} placeholder="e.g. 150" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base" />
          </label>
        </div>

        <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl bg-slate-50 px-3">
          <span className="text-sm font-semibold text-slate-800">Peak hours / Premium venue <span className="font-normal text-slate-600">(+20% allowance)</span></span>
          <input type="checkbox" checked={peak} onChange={(e) => setPeak(e.target.checked)} className="h-6 w-6 accent-teal-700" />
        </label>

        {loadError && <ErrorState compact title="Couldn't load price ranges" message={errorText(loadError)} onRetry={() => setTries((t) => t + 1)} />}
        {checkError && <ErrorState compact title="Couldn't check this price" message={errorText(checkError)} />}
        {isAuto && distMode === 'places' && (!from || !to) && <p className="text-sm text-slate-600">Pick where you're going from and to, so we can measure the trip.</p>}
        <button type="submit" disabled={busy || !quoted || loadError || (isAuto && distMode === 'places' && (!trip || trip.loading))} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-700 text-base font-bold text-white hover:bg-brand-800 disabled:opacity-50">
          {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <IndianRupee size={18} aria-hidden />} Check this price
        </button>
      </form>

      <div>
        {result ? (
          <VerdictCard benchmarkId={item?.id} result={result} quoted={Number(quoted)} itemName={isAuto ? `${shortName(item)} · ${km} km${distMode === 'places' && from && to ? ` (${from.name.split(',')[0]} → ${to.name.split(',')[0]})` : ''}` : item?.item_name}
            onReport={() => openReport({ target_type: 'price', target_id: item?.id, name: item?.item_name, issue: 'wrong_price' })} />
        ) : (
          <HowItWorks />
        )}
      </div>
    </div>
  )
}

function VerdictCard({ benchmarkId, result, quoted, itemName, onReport }) {
  const s = VERDICT_STYLE[result.verdict] || VERDICT_STYLE[VERDICTS.INSUFFICIENT]
  return (
    <section className={`card-surface rounded-3xl p-5 ring-2 ${s.cls}`} aria-live="polite">
      <p className="flex items-center gap-2 text-xl font-black"><s.Icon size={26} aria-hidden /> {s.title || result.verdict}</p>
      <p className="mt-1 text-sm opacity-90">{itemName} · you were quoted <strong>{inr(quoted)}</strong>{result.pct_over > 0 && <> · {result.pct_over}% above the usual top price</>}</p>
      {result.fair_max != null && (
        <div className="mt-4 rounded-2xl bg-white/70 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide opacity-80">Usual local range{result.indicative ? ' · indicative' : ''}</p>
          <p className="text-2xl font-black">{inr(result.fair_min)} to {inr(result.fair_max)}</p>
          {result.median_inr != null && <p className="text-sm font-semibold">Median {inr(result.median_inr)}</p>}
          <RangeBar min={result.fair_min} max={result.fair_max} value={quoted} />
        </div>
      )}
      <p className="mt-4 flex items-start gap-2 text-sm font-medium"><MessageCircleHeart size={18} className="mt-0.5 shrink-0" aria-hidden />{result.advice}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <DataBadge status={result.data_status} updatedAt={result.updated_at} sourceLabel={result.source_label} />
        <span className="opacity-80">Based on {result.sample_size} price{result.sample_size === 1 ? '' : 's'} · {result.source_label}{result.updated_at ? ` · updated ${formatDate(result.updated_at)}` : ''}</span>
      </div>
      {result.indicative && result.verdict !== VERDICTS.INSUFFICIENT && (
        <p className="mt-2 rounded-xl bg-white/70 p-2 text-xs font-semibold">Indicative only: fewer than {ESTABLISHED_SAMPLE_SIZE} prices so far.</p>
      )}
      <p className="mt-2 text-xs opacity-80">{PRICE_DISCLAIMER}</p>
      {benchmarkId && <div className="mt-4 text-slate-900"><ReportStatus targetId={benchmarkId} targetType="price" targetName={itemName} compact /></div>}
      <button type="button" onClick={onReport} className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50">
        <Flag size={16} aria-hidden /> Report this price
      </button>
    </section>
  )
}

function RangeBar({ min, max, value }) {
  const top = Math.max(max * 1.6, value * 1.05, 1)
  const pct = (n) => `${Math.min(100, (n / top) * 100)}%`
  return (
    <div className="relative mt-3 h-3 rounded-full bg-slate-200" aria-hidden>
      <div className="absolute inset-y-0 rounded-full bg-emerald-500" style={{ left: pct(min), width: `calc(${pct(max)} - ${pct(min)})` }} />
      {Number.isFinite(value) && <div className="absolute -top-1.5 h-6 w-1.5 -translate-x-1/2 rounded-full bg-slate-900" style={{ left: pct(value) }} />}
    </div>
  )
}
