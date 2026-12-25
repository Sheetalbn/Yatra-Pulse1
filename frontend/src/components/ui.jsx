// Small shared UI pieces. No business logic here.
import { AlertCircle, RefreshCw, Loader2, BadgeCheck, Users, FlaskConical, Accessibility, Armchair, Sun, Footprints, DoorOpen, Ticket } from 'lucide-react'
import { entranceFor } from '../data/entranceFees.js'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePlaceAddress } from '../api/address.js'
import { FEATURES } from '../config/env.js'
import { useRateLimitWait, waitText } from '../state/rateLimit.js'

const STATUS = {
  verified: { label: 'Verified', cls: 'bg-emerald-100 text-emerald-800 ring-emerald-300', Icon: BadgeCheck },
  community: { label: 'Community', cls: 'bg-amber-100 text-amber-900 ring-amber-300', Icon: Users },
  demo: { label: 'Demo', cls: 'bg-slate-100 text-slate-700 ring-slate-300', Icon: FlaskConical },
  unverified: { label: 'Unverified', cls: 'bg-orange-50 text-orange-900 ring-orange-300', Icon: AlertCircle },
}

const STATUS_HELP = {
  verified: 'Checked against a real source.',
  community: 'Updated from traveller reports that agree with each other.',
  unverified: 'Not checked yet. Use it as a guide and confirm on the spot.',
  demo: 'Our team’s estimate.',
}

/**
 * A status badge you can tap or click: opens a small panel that says what the
 * status means, where the data comes from and when it was updated.
 * Works on touch, mouse and keyboard (Esc or a tap outside closes it).
 */
export function SourceInfo({ status = 'unverified', sourceLabel, updatedAt, className = '', glass = false, children }) {
  const s = STATUS[status] || STATUS.unverified
  const btn = useRef(null)
  const panel = useRef(null)
  const [pos, setPos] = useState(null) // null = closed
  const id = useId()

  const place = () => {
    const r = btn.current?.getBoundingClientRect()
    if (!r) return null
    const w = Math.min(300, window.innerWidth - 24)
    const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12))
    const below = r.bottom + 8
    const up = below + 160 > window.innerHeight && r.top > 180
    return { left, width: w, top: up ? undefined : below, bottom: up ? window.innerHeight - r.top + 8 : undefined }
  }
  useEffect(() => {
    if (!pos) return undefined
    const close = (e) => { if (!panel.current?.contains(e.target) && !btn.current?.contains(e.target)) setPos(null) }
    const esc = (e) => { if (e.key === 'Escape') { setPos(null); btn.current?.focus() } }
    const move = () => setPos(place())
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('keydown', esc)
    window.addEventListener('resize', move)
    window.addEventListener('scroll', move, true)
    return () => {
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('resize', move)
      window.removeEventListener('scroll', move, true)
    }
  }, [pos])

  const stop = (e) => e.stopPropagation() // don't drag or flip the card underneath
  return (
    <>
      <button ref={btn} type="button" aria-expanded={Boolean(pos)} aria-controls={pos ? id : undefined}
        aria-label={`${s.label}: what this means`}
        onPointerDownCapture={stop} onPointerDown={stop}
        onClick={(e) => { e.stopPropagation(); setPos((p) => (p ? null : place())) }}
        className={className || `inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${s.cls}`}>
        {children || <><s.Icon size={12} aria-hidden />{s.label}</>}
      </button>
      {pos && createPortal(
        <div ref={panel} id={id} role="dialog" aria-label={`${s.label} information`}
          onPointerDown={stop} onClick={stop}
          style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, zIndex: 3000 }}
          className={`rounded-2xl p-3.5 text-left text-sm shadow-2xl ring-1 ${glass ? 'bg-[#0b2a23] text-white ring-white/15' : 'bg-white text-slate-800 ring-slate-200'}`}>
          <p className="flex items-center gap-1.5 font-bold"><s.Icon size={15} aria-hidden /> {s.label}</p>
          <p className={`mt-1 ${glass ? 'text-white/85' : 'text-slate-600'}`}>{STATUS_HELP[status] || STATUS_HELP.unverified}</p>
          {sourceLabel && <p className={`mt-2 text-xs ${glass ? 'text-white/70' : 'text-slate-500'}`}><b>Source:</b> {sourceLabel}</p>}
          {updatedAt && <p className={`text-xs ${glass ? 'text-white/70' : 'text-slate-500'}`}><b>Updated:</b> {formatDate(updatedAt)}</p>}
        </div>,
        document.body,
      )}
    </>
  )
}

export function DataBadge({ status = 'demo', updatedAt, sourceLabel, compact = false, hideVerified = false }) {
  if (status === 'demo') return null // no "Demo" labels in the UI (sources still say "estimate")
  if (hideVerified && status === 'verified') return null // places: a checked place carries no badge (team choice, 25 Dec 2026)
  const s = STATUS[status] || STATUS.unverified
  return (
    <SourceInfo status={status} sourceLabel={sourceLabel} updatedAt={updatedAt}>
      <s.Icon size={12} aria-hidden />
      {s.label}
      {!compact && updatedAt && <span className="opacity-75">· {formatDate(updatedAt)}</span>}
    </SourceInfo>
  )
}

export function formatDate(d) {
  try {
    return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  } catch {
    return d
  }
}

export const inr = (n) => (n == null || Number.isNaN(n) ? 'N/A' : `₹${Math.round(n).toLocaleString('en-IN')}`)

/** Spend with its unit when known: "₹200 to ₹500 per person", "₹1,000 to ₹2,000 a night". */
export function placeSpend(p) {
  const base = spendLabel(p?.est_spend_inr)
  return p?.budget_note && base !== 'Free' && base !== 'Not known' ? `${base} ${p.budget_note}` : base
}

/** "Free entrance" / "Entrance ₹20" for sights; nothing for restaurants, shops, stays and paid activities. */
export function EntranceLine({ place, glass = false, detail = false, small = false, className = '' }) {
  const e = entranceFor(place)
  if (!e) return null
  const tone = glass
    ? (small ? (e.free ? 'bg-[#0F3D33]/85 text-emerald-50 ring-emerald-200/50' : e.known ? 'bg-[#0F3D33]/85 text-[#F3C75F] ring-[#F3C75F]/50' : 'bg-black/60 text-white/90 ring-white/30')
      : e.free ? 'bg-emerald-400/20 text-emerald-50 ring-emerald-200/40' : e.known ? 'bg-gold-300/20 text-gold-100 ring-gold-200/40' : 'bg-white/10 text-white/80 ring-white/25')
    : (e.free ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : e.known ? 'bg-gold-100 text-brand-900 ring-gold-300' : 'bg-slate-100 text-slate-600 ring-slate-200')
  return (
    <div className={className} data-testid="entrance">
      <span className={`inline-flex items-center rounded-full font-bold ring-1 ${small ? 'gap-1 whitespace-nowrap px-2 py-0.5 text-[10.5px]' : 'gap-1.5 px-3 py-1 text-xs'} ${glass ? 'backdrop-blur-md' : ''} ${tone}`}>
        <Ticket size={small ? 11 : 13} aria-hidden /> {detail ? e.long : e.short}
      </span>
      {detail && e.note && <p className={`mt-1 text-xs ${glass ? 'text-white/75' : 'text-slate-600'}`}>{e.note}</p>}
    </div>
  )
}

/** The team's hacks for the chosen category (stay, food, experience). */
export function CategoryTips({ tips = [], dark = false, className = '' }) {
  if (!tips.length) return null
  return (
    <div role="note" aria-label="Tips" className={`rounded-2xl p-3 text-sm ring-1 ${dark ? 'bg-gold-300/10 text-gold-100 ring-gold-300/30' : 'bg-gold-100 text-brand-900 ring-gold-300'} ${className}`}>
      {tips.map(([title, text]) => <p key={title} className="mt-0.5 first:mt-0"><strong>{title}:</strong> {text}</p>)}
    </div>
  )
}

/** Must-try dish and the team's one-line verdict, when a place has them. */
export function PlaceNotes({ place: p, glass = false, className = '' }) {
  if (!p?.must_try && !p?.team_says) return null
  const tone = glass ? 'text-gold-100' : 'text-slate-800'
  return (
    <div className={`space-y-0.5 text-sm ${tone} ${className}`}>
      {p.must_try && <p><strong>Must try:</strong> {p.must_try}</p>}
      {p.team_says && <p><strong>Team says:</strong> {p.team_says}</p>}
    </div>
  )
}

export function spendLabel(est) {
  if (!est) return 'Not known'
  if (est.max === 0) return 'Free'
  if (est.min === 0) return `Free to ${inr(est.max)}`
  if (est.min === est.max) return inr(est.min)
  return `${inr(est.min)} to ${inr(est.max)}`
}

const WHEEL = {
  yes: { text: 'Wheelchair: reported OK', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  partial: { text: 'Wheelchair: partly', cls: 'bg-amber-50 text-amber-900 ring-amber-200' },
  no: { text: 'Wheelchair: reported hard', cls: 'bg-rose-50 text-rose-800 ring-rose-200' },
  unknown: { text: 'Wheelchair: not known', cls: 'bg-slate-50 text-slate-700 ring-slate-200' },
}

export function AccessBadges({ accessibility: a = {}, small = false }) {
  const w = WHEEL[a.wheelchair] || WHEEL.unknown
  const base = `inline-flex items-center gap-1 rounded-full ring-1 ${small ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'} font-medium`
  return (
    <div className="flex flex-wrap gap-1.5">
      <span className={`${base} ${w.cls}`}><Accessibility size={12} aria-hidden />{w.text}</span>
      {a.step_free_entry && <span className={`${base} bg-sky-50 text-sky-800 ring-sky-200`}><DoorOpen size={12} aria-hidden />Step-free entry</span>}
      {a.seating && <span className={`${base} bg-slate-50 text-slate-700 ring-slate-200`}><Armchair size={12} aria-hidden />Seating</span>}
      {a.shade && <span className={`${base} bg-lime-50 text-lime-800 ring-lime-200`}><Sun size={12} aria-hidden />Shade</span>}
      {a.effort && (
        <span className={`${base} ${a.effort === 'tiring' ? 'bg-rose-50 text-rose-800 ring-rose-200' : a.effort === 'moderate' ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-emerald-50 text-emerald-800 ring-emerald-200'}`}>
          <Footprints size={12} aria-hidden />{a.effort[0].toUpperCase() + a.effort.slice(1)}
        </span>
      )}
    </div>
  )
}

export function Chip({ active, onClick, children, className = '', tone = 'light', ...rest }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-12 shrink-0 rounded-full px-4 text-sm font-semibold ring-1 transition ${
        tone === 'dark'
          ? active ? 'bg-gold-300 text-brand-900 ring-gold-300' : 'bg-white/[.06] text-[#e9e1cc] ring-white/10 hover:bg-white/10 hover:text-white'
          : active ? 'bg-brand-700 text-gold-100 ring-brand-700 hc-dark-bg' : 'bg-paper text-slate-700 ring-slate-200 hover:ring-gold-400'
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}

export function SectionTitle({ icon: Icon, title, subtitle, right, hideSubtitleOnMobile = false }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2.5 text-[30px] leading-tight text-brand-900">
          {Icon && <Icon className="text-gold-600" size={24} strokeWidth={1.75} aria-hidden />}
          {title}
        </h1>
        {subtitle && <p className={`mt-1 text-sm text-slate-600 ${hideSubtitleOnMobile ? 'hidden sm:block' : ''}`}>{subtitle}</p>}
      </div>
      {right}
    </div>
  )
}

export const CATEGORY_LABEL = {
  beach: 'Beach', heritage: 'Heritage', food: 'Food', market: 'Market & Stores', spiritual: 'Spiritual', nature: 'Nature', hidden_gem: 'Hidden Gem', stay: 'Where to stay', experience: 'Experiences',
}

/** Standard error block with a Retry button. */
export function ErrorState({ title = 'Something went wrong', message, onRetry, dark = false, compact = false }) {
  const wait = useRateLimitWait()
  const holding = FEATURES.rateLimitUi && wait > 0
  if (holding && title === 'Something went wrong') title = 'Please wait a moment'
  return (
    <div role="alert" className={`rounded-2xl p-4 text-sm ring-1 ${dark ? 'bg-rose-500/10 text-rose-100 ring-rose-400/30' : 'bg-rose-50 text-rose-900 ring-rose-200'} ${compact ? '' : 'text-center'}`}>
      <p className={`flex items-center gap-1.5 font-bold ${compact ? '' : 'justify-center'}`}><AlertCircle size={16} aria-hidden /> {title}</p>
      {message && <p className="mt-1 opacity-90">{message}</p>}
      {onRetry && (
        <button type="button" onClick={onRetry} disabled={holding}
          className={`mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${dark ? 'bg-white text-slate-900' : 'bg-[#8c2f39] text-white hover:bg-[#74242e]'}`}>
          <RefreshCw size={15} aria-hidden /> {holding ? `Try again in ${waitText(wait)}` : 'Try again'}
        </button>
      )}
    </div>
  )
}

/** Standard loading block. */
export function LoadingState({ label = 'Loading…', dark = false }) {
  return (
    <div role="status" className={`flex items-center justify-center gap-2 p-6 text-sm ${dark ? 'text-[#b7c6bd]' : 'text-slate-600'}`}>
      <Loader2 size={20} className={`animate-spin ${dark ? 'text-gold-500' : 'text-brand-700'}`} aria-hidden /> {label}
    </div>
  )
}

/** Friendly text for an error from the API layer. */
export const errorText = (e) => (e?.network ? 'The Yatra Pulse server could not be reached. Check your connection and try again.' : e?.message || 'Unexpected error.')

/** Filled emerald panel used instead of an empty/blank box. */
export function EmeraldPanel({ Icon, title, children, action, className = '' }) {
  return (
    <div className={`relative grid h-full min-h-56 place-items-center overflow-hidden rounded-3xl bg-linear-to-br from-brand-700 via-brand-800 to-brand-900 p-8 text-center text-gold-100 ring-1 ring-gold-500/30 ${className}`}>
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gold-400/15 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-brand-500/25 blur-3xl" aria-hidden />
      <div className="relative">
        {Icon && <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-gold-500 text-brand-900 shadow-[0_10px_30px_-8px_rgba(248,196,46,.6)]"><Icon size={28} strokeWidth={1.75} aria-hidden /></span>}
        {title && <h2 className="mt-4 text-2xl text-gold-100">{title}</h2>}
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-gold-100/75">{children}</p>
        {action && <div className="mt-6 flex justify-center">{action}</div>}
      </div>
    </div>
  )
}

/** "Official website" link (only http/https, opens in a new tab). */
/** Street line under a place name ("99 Mission Street, Heritage Town"). */
export function AddressLine({ place, glass = false, className = '', enabled = true }) {
  const { text, checked } = usePlaceAddress(place, enabled)
  if (!text) return null
  return (
    <p className={`flex items-start gap-1.5 text-[13px] leading-snug ${glass ? 'text-white/90' : 'text-slate-600'} ${className}`} data-testid="place-address">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mt-0.5 shrink-0"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></svg>
      <span><span className="sr-only">Address: </span>{text}{checked ? '' : <span className={glass ? 'text-white/60' : 'text-slate-400'}> · approx. street</span>}</span>
    </p>
  )
}

export function WebsiteLink({ place, glass = false, className = '' }) {
  const url = place?.website
  if (!url || !/^https?:\/\//i.test(url)) return null
  let host = ''
  try { host = new URL(url).hostname.replace(/^www\./, '') } catch { return null }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" onPointerDownCapture={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
      title={place.website_label || 'Official website'}
      className={`inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${glass ? 'bg-black/30 text-white ring-1 ring-white/25 backdrop-blur-md hover:bg-black/45' : 'bg-white text-brand-800 ring-1 ring-gold-300 hover:bg-gold-100'} ${className}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></svg>
      <span className="truncate">{place.website_kind === 'source' ? 'Read more' : 'Official site'} · {host}</span>
    </a>
  )
}

/** Thin story-style lines across the top of the card: how far through the places you are, without numbers. */
export function ProgressLines({ progress = 0, segments = 4, className = '' }) {
  return (
    <div className={`pointer-events-none flex gap-1.5 ${className}`} aria-hidden data-testid="progress-lines">
      {Array.from({ length: segments }, (_, i) => {
        const fill = Math.max(0, Math.min(1, progress * segments - i))
        return (
          <span key={i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/40 shadow-[0_1px_3px_rgba(0,0,0,.45)]">
            <span className="block h-full rounded-full bg-white transition-[width] duration-300" style={{ width: `${fill * 100}%` }} />
          </span>
        )
      })}
    </div>
  )
}
