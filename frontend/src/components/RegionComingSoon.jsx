// Shown instead of a screen's content when the chosen region has no surveyed data yet (a planned pack).
// Honest by design: nothing is filled in from another region, nothing is guessed.
import { MapPinned, ArrowLeft, Compass, MapPin, Accessibility, IndianRupee } from 'lucide-react'
import { useRegion, setRegion } from '../regions/current.js'
import { DEFAULT_REGION_ID, defaultPack } from '../regions/registry.js'
import { useApp } from '../state/AppContext.jsx'

const WHAT = {
  discover: (n) => `There's nothing to swipe in ${n} yet.`,
  plan: (n) => `Trip planning in ${n} needs surveyed places and transport.`,
  price: (n) => `There are no checked local prices for ${n} yet.`,
}

const fmtDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export default function RegionComingSoon({ screen = 'discover' }) {
  const region = useRegion()
  const { setActiveTab } = useApp()
  if (!region) return null
  const prov = region.map?.provenance
  const rows = [
    { Icon: MapPin, label: 'Places', value: 'Not surveyed' },
    { Icon: Accessibility, label: 'Accessibility', value: 'Not surveyed' },
    { Icon: IndianRupee, label: 'Prices and tariffs', value: 'Not known' },
  ]
  return (
    <section aria-labelledby="rcs-title" className="mx-auto max-w-2xl pb-28 lg:pb-0" data-testid="region-coming-soon">
      <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-brand-700 via-brand-800 to-brand-900 p-6 text-gold-100 ring-1 ring-gold-500/30 sm:p-9">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gold-400/15 blur-3xl" aria-hidden />
        <div className="relative">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-gold-500 text-brand-900 shadow-[0_10px_30px_-8px_rgba(248,196,46,.6)]">
            <MapPinned size={26} strokeWidth={1.8} aria-hidden />
          </span>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-gold-300">Coming soon</p>
          <h1 id="rcs-title" className="mt-1 font-serif-display text-3xl leading-tight text-gold-100 sm:text-4xl">{region.name} is on its way</h1>
          <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-gold-100/80">
            {(WHAT[screen] || WHAT.discover)(region.name)} Our team hasn't surveyed it yet, and until places, prices and
            access are checked we show nothing rather than guesses.
          </p>
          <dl className="mt-6 grid gap-2 sm:grid-cols-3">
            {rows.map(({ Icon, label, value }) => (
              <div key={label} className="rounded-2xl bg-white/[.06] px-4 py-3 ring-1 ring-gold-200/15">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-gold-100/70"><Icon size={14} aria-hidden /> {label}</dt>
                <dd className="mt-0.5 font-bold text-gold-100">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={() => setRegion(DEFAULT_REGION_ID)}
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-gold-500 px-5 font-bold text-brand-900 hover:bg-gold-400">
              <ArrowLeft size={18} aria-hidden /> Back to {defaultPack().name}
            </button>
            <button type="button" onClick={() => setActiveTab('explore')}
              className="inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-semibold text-gold-100 ring-1 ring-gold-200/30 hover:bg-white/[.06]">
              <Compass size={18} aria-hidden /> Explore other regions
            </button>
          </div>
          {prov && (
            <p className="mt-6 text-xs text-gold-100/55">
              Map centre from {prov.source_url ? <a className="underline" href={prov.source_url} target="_blank" rel="noopener noreferrer">{prov.source}</a> : prov.source}
              {prov.licence ? ` (${prov.licence})` : ''}, {fmtDate(prov.as_of)} · region pack {region.pack_version}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
