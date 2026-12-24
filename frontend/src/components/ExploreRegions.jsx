// Explore Tamil Nadu & Puducherry: every region pack, what it really holds, and a way to switch.
// Only reachable with VITE_FEATURE_REGIONS. Counts are computed from the data, never typed in.
import { useMemo } from 'react'
import { Check, MapPin, Accessibility, Utensils, Bus, Compass, Info, ExternalLink } from 'lucide-react'
import { allPacks, REGION_INDEX } from '../regions/registry.js'
import { useRegion, setRegion } from '../regions/current.js'
import { regionData } from '../regions/data.js'
import { placeFacts } from '../utils/accessFacts.js'
import { useApp } from '../state/AppContext.jsx'

const fmtDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

function coverage(pack) {
  const d = regionData(pack.id)
  const surveyed = d.places.filter((p) => placeFacts(p, []).some((f) => f.value !== 'unknown')).length
  return { places: d.places.length, surveyed, facilities: d.facilities.length, menus: d.menus.length, busRoutes: d.busRoutes.length }
}

function Row({ Icon, label, value, muted }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-sm">
      <dt className="flex items-center gap-1.5 text-slate-600"><Icon size={15} className="shrink-0 text-gold-600" aria-hidden /> {label}</dt>
      <dd className={`text-right font-semibold ${muted ? 'text-slate-500' : 'text-brand-900'}`}>{value}</dd>
    </div>
  )
}

function RegionCard({ pack, current, onPick }) {
  const c = useMemo(() => coverage(pack), [pack])
  const live = pack.status === 'live'
  const prov = pack.map.provenance
  return (
    <li className={`flex flex-col overflow-hidden rounded-3xl bg-white ring-1 transition ${current ? 'ring-2 ring-gold-500' : 'ring-gold-200 hover:ring-gold-400'}`}>
      <div className="relative bg-linear-to-br from-brand-700 to-brand-900 px-5 pb-4 pt-5 text-gold-100">
        <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gold-400/15 blur-2xl" aria-hidden />
        <div className="relative flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate font-serif-display text-2xl leading-tight">{pack.name}</h2>
            <p className="mt-0.5 truncate text-xs text-gold-100/70">{pack.district} · {pack.state}</p>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${live ? 'bg-gold-500 text-brand-900' : 'bg-white/10 text-gold-100 ring-1 ring-gold-200/25'}`}>
            {live ? 'Live' : 'Coming soon'}
          </span>
        </div>
      </div>
      <dl className="flex-1 divide-y divide-slate-100 px-5 py-2">
        <Row Icon={MapPin} label="Places" value={c.places ? `${c.places} places` : 'Not surveyed'} muted={!c.places} />
        <Row Icon={Accessibility} label="Access facts" value={c.places ? `${c.surveyed} of ${c.places} places` : 'Not surveyed'} muted={!c.surveyed} />
        <Row Icon={Utensils} label="Menu prices" value={c.menus ? `${c.menus} restaurants` : 'Not known'} muted={!c.menus} />
        <Row Icon={Bus} label="Town bus routes" value={c.busRoutes ? `${c.busRoutes} routes` : 'Not known'} muted={!c.busRoutes} />
      </dl>
      <div className="px-5 pb-5 pt-1">
        {current ? (
          <p className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-gold-100 font-bold text-brand-900"><Check size={18} aria-hidden /> You're exploring {pack.name}</p>
        ) : (
          <button type="button" onClick={() => onPick(pack.id)}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-800 font-bold text-gold-100 hover:bg-brand-700">
            <Compass size={18} aria-hidden /> Explore {pack.name}
          </button>
        )}
        <p className="mt-2 truncate text-center text-[11px] text-slate-500">
          Map: {prov.source_url ? <a href={prov.source_url} target="_blank" rel="noopener noreferrer" className="underline">{prov.source}</a> : prov.source} · {fmtDate(prov.as_of)} · pack {pack.pack_version}
        </p>
      </div>
    </li>
  )
}

export default function ExploreRegions() {
  const region = useRegion()
  const { setActiveTab, announce } = useApp()
  const packs = allPacks()
  const live = packs.filter((p) => p.status === 'live')
  const soon = packs.filter((p) => p.status !== 'live')
  const pick = (id) => {
    if (setRegion(id)) {
      const p = packs.find((x) => x.id === id)
      announce(`Now exploring ${p.name}${p.status === 'live' ? '' : '. Coming soon: not surveyed yet'}`)
      setActiveTab('discover')
    }
  }
  return (
    <section aria-labelledby="explore-title" className="mx-auto max-w-6xl pb-28 lg:pb-0" data-testid="explore-regions">
      <header className="max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-gold-700">Region packs · {REGION_INDEX.regions.length} destinations</p>
        <h1 id="explore-title" className="mt-1 font-serif-display text-3xl leading-tight text-brand-900 sm:text-4xl">Explore Tamil Nadu &amp; Puducherry</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-slate-700">
          Choose where you're travelling. Each region opens once our team has surveyed its places, prices and access.
          Until then it says <b>Not surveyed</b> or <b>Not known</b>: we never fill gaps with another region's data or with guesses.
        </p>
      </header>

      <h2 className="mt-8 text-sm font-bold uppercase tracking-wide text-slate-600">Live now</h2>
      <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {live.map((p) => <RegionCard key={p.id} pack={p} current={p.id === region.id} onPick={pick} />)}
      </ul>

      <h2 className="mt-10 text-sm font-bold uppercase tracking-wide text-slate-600">Coming soon <span className="font-semibold normal-case text-slate-500">· {soon.length} regions</span></h2>
      <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {soon.map((p) => <RegionCard key={p.id} pack={p} current={p.id === region.id} onPick={pick} />)}
      </ul>

      <aside className="mt-10 flex gap-3 rounded-2xl bg-ivory p-4 text-sm text-slate-700 ring-1 ring-gold-200">
        <Info size={18} className="mt-0.5 shrink-0 text-gold-700" aria-hidden />
        <p>
          Map centres for new regions come from Wikidata (CC0 licence) and show a viewing window around each place, not
          an official boundary. Puducherry is a Union Territory, listed here because many trips combine it with Tamil Nadu.
          Region packs live in the project's <code className="rounded bg-white px-1">regions/</code> folder, each with its sources and dates.{' '}
          <a href="https://www.wikidata.org/wiki/Wikidata:Licensing" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-brand-800 underline">
            Wikidata licence <ExternalLink size={12} aria-hidden />
          </a>
        </p>
      </aside>
    </section>
  )
}
