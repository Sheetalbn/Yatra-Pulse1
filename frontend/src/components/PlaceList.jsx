// List and search view for Discover (Improvements plan §1.5, §7): the same places as the card
// deck, with no swiping. Works with keyboard and screen readers; every action is a button.
import { useMemo, useState } from 'react'
import { shortDesc } from '../utils/text.js'
import { useRegion } from '../regions/current.js'
import { regionLabel } from '../regions/registry.js'
import { Search, Heart, Info, LayoutGrid } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { CATEGORY_FILTERS, tipsFor } from '../utils/feedRules.js'
import { placeFacts, matchRequirements } from '../utils/accessFacts.js'
import { useObservations } from '../state/accessStore.js'
import { useActiveRequirements } from './AccessFacts.jsx'
import { Chip, DataBadge, placeSpend, PlaceNotes, CategoryTips, CATEGORY_LABEL, AccessBadges, EntranceLine } from './ui.jsx'

export default function PlaceList({ feed, loading, mode, setMode, categories, toggleCategory, onDetails, onCards }) {
  const region = useRegion()
  const { savedIds, toggleSave, announce } = useApp()
  const [q, setQ] = useState('')
  const observations = useObservations()
  const requirements = useActiveRequirements()
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase()
    return feed.filter((p) => !term || `${p.name} ${p.short_desc || ''} ${CATEGORY_LABEL[p.category] || ''} ${p.stay_type || ''} ${(p.collections || []).join(' ')}`.toLowerCase().includes(term))
  }, [feed, q])

  return (
    <section aria-label="Places list" className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-brand-900">{regionLabel(region, 'discover_title')}</h1>
        <button type="button" onClick={onCards} className="inline-flex min-h-12 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-white">
          <LayoutGrid size={16} aria-hidden /> Switch to cards
        </button>
      </div>
      <p className="mt-1 text-sm text-slate-600">List view. Turn it off in Profile › Accessibility.</p>

      <div role="radiogroup" aria-label="Order" className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1">
        {[{ id: 'popular', label: 'Most Popular' }, { id: 'quiet', label: 'Quiet & Local' }].map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} onClick={() => setMode(m.id)}
            className={`min-h-12 rounded-xl text-sm font-bold ${mode === m.id ? 'bg-white text-brand-900 shadow-sm' : 'text-slate-700'}`}>{m.label}</button>
        ))}
      </div>

      <label className="mt-3 flex min-h-12 items-center gap-2 rounded-xl bg-white px-3 ring-1 ring-slate-300 focus-within:ring-2 focus-within:ring-brand-600">
        <Search size={18} aria-hidden className="text-slate-500" />
        <span className="sr-only">Search places</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search places" className="min-h-11 flex-1 bg-transparent outline-none" />
      </label>
      <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
        {CATEGORY_FILTERS.map((c) => <Chip key={c.id} active={categories.includes(c.id)} onClick={() => toggleCategory(c.id)}>{c.label}</Chip>)}
      </div>
      <CategoryTips tips={tipsFor(categories)} className="mt-2" />

      <p className="mt-3 text-sm text-slate-700" role="status">{loading ? 'Loading places' : `${rows.length} place${rows.length === 1 ? '' : 's'}`}</p>
      <ul className="mt-2 space-y-3">
        {rows.map((p) => {
          const saved = savedIds.includes(p.id)
          const m = requirements.length ? matchRequirements(placeFacts(p, observations), requirements) : null
          return (
            <li key={p.id} className="card-surface rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-slate-900">{p.name}</h2>
                  <p className="text-sm text-slate-600">{p.stay_type || p.collections?.[0] || CATEGORY_LABEL[p.category] || 'Place'}, {placeSpend(p)}</p>
                  <EntranceLine place={p} className="mt-1" />
                </div>
                <DataBadge status={p.data_status} updatedAt={p.updated_at} sourceLabel={p.source_label} hideVerified />
              </div>
              {p.short_desc && <p className="mt-1 text-sm text-slate-700">{shortDesc(p.short_desc)}</p>}
              <PlaceNotes place={p} className="mt-1" />
              <div className="mt-2"><AccessBadges accessibility={p.accessibility} small /></div>
              {m && <p className="mt-2 text-sm text-slate-800">For your needs: {m.met.length} met, {m.notMet.length} not met, {m.unknown.length} not known</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => onDetails(p)} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50">
                  <Info size={16} aria-hidden /> Details and access facts
                </button>
                <button type="button" aria-pressed={saved} onClick={() => { toggleSave(p.id); announce?.(saved ? `Removed ${p.name}` : `Saved ${p.name}`) }}
                  className={`inline-flex min-h-12 items-center gap-1.5 rounded-xl px-4 text-sm font-bold ring-1 ${saved ? 'bg-emerald-50 text-emerald-900 ring-emerald-300' : 'bg-brand-700 text-white ring-brand-700'}`}>
                  <Heart size={16} fill={saved ? 'currentColor' : 'none'} aria-hidden /> {saved ? 'Saved' : 'Save'}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
