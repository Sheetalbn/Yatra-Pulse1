// "Where am I exploring?" button. Opens Explore Tamil Nadu & Puducherry. Only with VITE_FEATURE_REGIONS.
import { MapPin, ChevronDown } from 'lucide-react'
import { FEATURES } from '../config/env.js'
import { useRegion } from '../regions/current.js'
import { useApp } from '../state/AppContext.jsx'

export default function RegionChip({ variant = 'bar', dark = false, className = '' }) {
  const region = useRegion()
  const { setActiveTab, activeTab } = useApp()
  if (!FEATURES.regions || !region) return null
  const soon = region.status !== 'live'
  const styles = {
    bar: dark
      ? 'bg-white/[.06] text-gold-100 ring-gold-200/25 hover:bg-white/10'
      : 'bg-white text-brand-900 ring-gold-200 hover:bg-gold-100',
    glass: 'bg-black/30 text-gold-100 ring-white/15 backdrop-blur-md',
    sidebar: 'w-full bg-white/[.06] text-gold-100 ring-gold-500/20 hover:bg-white/10',
  }
  return (
    <button
      type="button"
      onClick={() => setActiveTab('explore')}
      aria-current={activeTab === 'explore' ? 'page' : undefined}
      aria-label={`Region: ${region.name}${soon ? ', not surveyed yet' : ''}. Change region`}
      data-testid={`region-chip-${variant}`}
      className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ring-1 transition ${variant === 'glass' ? 'min-h-9 py-1 text-xs' : ''} ${variant === 'sidebar' ? 'justify-between rounded-xl' : ''} ${styles[variant]} ${className}`}
    >
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <MapPin size={variant === 'glass' ? 13 : 16} className={dark || variant !== 'bar' ? 'text-gold-300' : 'text-gold-600'} aria-hidden />
        <span className="overflow-hidden whitespace-nowrap">{region.name}</span>
        {soon && <span className="rounded-full bg-gold-500/90 px-1.5 text-[10px] font-bold uppercase tracking-wide text-brand-900">Soon</span>}
      </span>
      <ChevronDown size={variant === 'glass' ? 13 : 15} className="shrink-0 opacity-70" aria-hidden />
    </button>
  )
}
