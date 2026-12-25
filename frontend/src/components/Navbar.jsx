import { useState } from 'react'
import { History, Compass, IndianRupee, MapPinned, Heart, Flag, LocateFixed, Loader2, MapPin, Route, Map as MapIcon, UtensilsCrossed, ShieldAlert } from 'lucide-react'
import BrandMark from './BrandMark.jsx'
import { FEATURES } from '../config/env.js'
import { useRegion } from '../regions/current.js'
import { regionLabel } from '../regions/registry.js'
import { useApp } from '../state/AppContext.jsx'
import { useSession, signOut } from '../api/auth.js'
import { THEMES, useTheme, setTheme } from '../state/theme.js'
import { NEEDS } from '../utils/needs.js'
import DataSourcePill from './DataSourcePill.jsx'
import LiveClock from './LiveClock.jsx'

export const TABS = [
  // Mobility Intelligence is the core product (plan §1.1): Yatra Access sits next to Discover.
  { id: 'discover', label: 'Discover', Icon: Compass },
  { id: 'access', label: 'Yatra Access', Icon: MapPinned },
  { id: 'plan', label: 'Trip Plan', Icon: Route },
  ...(FEATURES.eatGuide ? [{ id: 'eat', label: 'Eat', Icon: UtensilsCrossed }] : []),
  { id: 'price', label: 'Fair Price', Icon: IndianRupee, beta: true },
  { id: 'saved', label: 'Saved', Icon: Heart },
]

function Logo({ small = false, rail = false }) {
  return (
    <div className={`flex shrink-0 items-center gap-2 ${rail ? 'max-lg:justify-center' : ''}`}>
      <BrandMark className={small ? 'h-9 w-9' : 'h-11 w-11'} />
      <div className={`leading-tight ${rail ? 'max-lg:hidden' : ''}`}>
        <div className={`whitespace-nowrap font-serif-display tracking-tight text-gold-100 ${small ? 'text-lg max-[389px]:sr-only' : 'text-[22px]'}`}>Yatra Pulse</div>
      </div>
    </div>
  )
}

function GpsButton({ compact = false }) {
  const { gpsStatus, useGps, resetLocation } = useApp()
  const start = regionLabel(useRegion(), 'start_place') // Puducherry: "Promenade"
  const label =
    gpsStatus === 'on' ? 'Using your GPS' : gpsStatus === 'locating' ? 'Locating' : gpsStatus === 'denied' ? `GPS off, ${start}` : 'Use my GPS'
  return (
    <button
      type="button"
      onClick={gpsStatus === 'on' ? resetLocation : useGps}
      className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm font-semibold ring-1 ${
        gpsStatus === 'on' ? 'bg-gold-300 text-brand-900 ring-gold-300' : 'bg-white/[.06] text-gold-100 ring-gold-200/25 hover:bg-white/10'
      }`}
      aria-label={gpsStatus === 'on' ? `Using your GPS. Tap to go back to the ${start}.` : 'Use my GPS location'}
    >
      {gpsStatus === 'locating' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : gpsStatus === 'on' ? <LocateFixed size={18} aria-hidden /> : <MapPin size={18} aria-hidden />}
      {!compact && label}
    </button>
  )
}

/** Multi-select access needs. Standard clears them all. */
export function PresetBar({ dark = false }) {
  const { profile, setProfile, toggleNeed, announce } = useApp()
  const standard = profile.length === 0
  const base = 'min-h-12 shrink-0 rounded-full px-4 text-sm font-semibold ring-1 transition inline-flex items-center gap-1.5'
  const on = dark
    ? 'bg-brand-700 text-gold-100 ring-brand-700 md:bg-gold-500 md:text-brand-900 md:ring-gold-300 hc-dark-bg'
    : 'bg-brand-700 text-gold-100 ring-brand-700 hc-dark-bg'
  const off = dark
    ? 'bg-paper text-slate-700 ring-slate-200 hover:ring-gold-400 md:bg-white/[.06] md:text-gold-100 md:ring-gold-200/25 md:hover:bg-white/10'
    : 'bg-paper text-slate-700 ring-slate-200 hover:ring-gold-400'
  return (
    <div role="group" aria-label="Access needs (choose any)" className="no-scrollbar flex min-w-0 gap-2 overflow-x-auto py-1">
      <button type="button" aria-pressed={standard} onClick={() => { setProfile([]); announce('Standard: no access needs') }} className={`${base} ${standard ? on : off}`}>
        Standard
      </button>
      {/* Wheelchair is chosen in Profile › Accessibility, not in this bar (team decision, 24 Dec 2026). */}
      {NEEDS.filter((n) => n.id !== 'wheelchair').map((n) => {
        const active = profile.includes(n.id)
        return (
          <button key={n.id} type="button" aria-pressed={active}
            onClick={() => { toggleNeed(n.id); announce(`${n.label} ${active ? 'off' : 'on'}`) }}
            className={`${base} ${active ? on : off}`}>
            <span aria-hidden className={`grid h-4 w-4 place-items-center rounded border text-[10px] ${active ? 'border-gold-300 bg-gold-300 text-brand-900' : 'border-slate-300'}`}>{active ? '✓' : ''}</span>
            {n.label}
          </button>
        )
      })}
    </div>
  )
}

// Phones: Travel Safety sits in the floating tab bar, so emergency help is one tap away on every screen (Discover too).
const MOBILE_TABS = FEATURES.safety ? [...TABS, { id: 'safety', label: 'Travel Safety', Icon: ShieldAlert, safety: true }] : TABS

export default function Navbar({ immersive = false }) {
  const { activeTab, setActiveTab, openReport, savedIds, openHistory, savedView } = useApp()
  const region = useRegion()

  return (
    <>
      {/* ---------- Desktop sidebar ---------- */}
      <aside className="no-scrollbar fixed inset-y-0 left-0 z-30 hidden w-24 flex-col overflow-y-auto border-r border-gold-500/25 bg-linear-to-b from-brand-800 to-brand-900 px-2 py-5 md:flex lg:w-64 lg:p-6">
        <Logo rail />
        <div className="mt-3 max-lg:hidden"><DataSourcePill /></div>
        <nav aria-label="Main" className="mt-6 flex flex-col gap-1 lg:mt-8">
          {TABS.map(({ id, label, Icon, beta }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? 'page' : undefined}
              title={label}
              className={`relative flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold transition max-lg:flex-col max-lg:justify-center max-lg:gap-1 max-lg:px-1 max-lg:py-2 max-lg:text-center max-lg:text-[11px] max-lg:leading-tight ${
                activeTab === id ? 'bg-gold-500 text-brand-900 hc-dark-bg' : 'text-gold-100/85 hover:bg-white/[.06] hover:text-gold-100'
              }`}
            >
              <Icon size={20} aria-hidden />
              {label}
              {beta && <span aria-hidden title="Secondary module, still in testing" className="ml-auto rounded-full max-lg:hidden px-1.5 text-[10px] font-bold uppercase tracking-wide opacity-70 ring-1 ring-current">Beta</span>}
              {id === 'saved' && savedIds.length > 0 && (
                <span className={`ml-auto rounded-full px-2 text-xs max-lg:absolute max-lg:right-1 max-lg:top-1 ${activeTab === id ? 'bg-brand-900 text-gold-200' : 'bg-gold-300/20 text-gold-200'}`}>{savedIds.length}</span>
              )}
            </button>
          ))}
        </nav>
        <button type="button" onClick={openHistory} aria-current={activeTab === 'saved' && savedView === 'history' ? 'page' : undefined}
          className={`mt-1 flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold max-lg:flex-col max-lg:justify-center max-lg:gap-1 max-lg:px-1 max-lg:py-2 max-lg:text-center max-lg:text-[11px] max-lg:leading-tight ${activeTab === 'saved' && savedView === 'history' ? 'bg-white/[.08] text-gold-100' : 'text-gold-100/85 hover:bg-white/[.06]'}`}>
          <History size={20} aria-hidden /> Report history
        </button>
        {FEATURES.regions && (
          <button type="button" onClick={() => setActiveTab('explore')} aria-current={activeTab === 'explore' ? 'page' : undefined}
            className={`mt-1 flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold max-lg:flex-col max-lg:justify-center max-lg:gap-1 max-lg:px-1 max-lg:py-2 max-lg:text-center max-lg:text-[11px] max-lg:leading-tight ${activeTab === 'explore' ? 'bg-gold-500 text-brand-900 hc-dark-bg' : 'text-gold-100/85 hover:bg-white/[.06]'}`}>
            <MapIcon size={20} aria-hidden /> Explore regions
          </button>
        )}
        {FEATURES.safety && (
          <button type="button" onClick={() => setActiveTab('safety')} aria-current={activeTab === 'safety' ? 'page' : undefined} data-testid="nav-safety"
            className={`mt-1 flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-[15px] font-semibold max-lg:flex-col max-lg:justify-center max-lg:gap-1 max-lg:px-1 max-lg:py-2 max-lg:text-center max-lg:text-[11px] max-lg:leading-tight ${activeTab === 'safety' ? 'bg-gold-500 text-brand-900 hc-dark-bg' : 'text-gold-100/85 hover:bg-white/[.06]'}`}>
            <ShieldAlert size={20} aria-hidden /> Travel Safety
          </button>
        )}
        <div className="mt-auto flex flex-col gap-2 pt-4 max-lg:hidden">
          <ThemeSwitch />
          <AccountBox />
          <GpsButton />
          <button
            type="button"
            onClick={() => openReport(null)}
            className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#8c2f39] px-3 text-sm font-semibold text-white hover:bg-[#74242e]"
          >
            <Flag size={18} aria-hidden /> Report an issue
          </button>
          <p className="mt-2 text-xs text-gold-100/50">{regionLabel(region, 'pilot_note')}, Map © OpenStreetMap contributors</p>
        </div>
        {/* Tablet rail: the same actions as icon buttons (theme lives in Profile settings) */}
        <div className="mt-auto flex flex-col items-center gap-2 pt-4 lg:hidden">
          <RailAccount />
          <GpsButton compact />
          <button type="button" onClick={() => openReport(null)} aria-label="Report an issue" title="Report an issue"
            className="grid h-12 w-12 place-items-center rounded-xl bg-[#8c2f39] text-white hover:bg-[#74242e]">
            <Flag size={20} aria-hidden />
          </button>
        </div>
      </aside>

      {/* ---------- Mobile top bar ---------- */}
      <header className={`${immersive ? 'hidden' : 'flex'} sticky top-0 z-30 items-center justify-between gap-2 border-b border-gold-500/25 bg-brand-900/95 px-3 py-2 backdrop-blur md:hidden`}>
        <Logo small />
        <LiveClock variant="compact" className="ml-auto" />
        <div className="flex items-center gap-1.5">
          <DataSourcePill compact />
          <AccountButton />
          <GpsButton compact />
          <button
            type="button"
            onClick={() => openReport(null)}
            aria-label="Report an issue"
            className="grid h-12 w-12 place-items-center rounded-xl bg-[#8c2f39] text-white"
          >
            <Flag size={20} aria-hidden />
          </button>
        </div>
      </header>

      {/* ---------- Mobile bottom tabs: floating glass pill ---------- */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-2 pb-[calc(env(safe-area-inset-bottom)+12px)] md:hidden"
      >
        <div className="flex items-center gap-1 rounded-full bg-[#06201a]/88 p-1.5 shadow-[0_18px_40px_-12px_rgba(6,32,26,.6)] ring-1 ring-gold-500/25 backdrop-blur-xl">
          {MOBILE_TABS.map(({ id, label, Icon, safety }) => {
            const on = activeTab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-current={on ? 'page' : undefined}
                aria-label={label}
                data-testid={safety ? 'nav-safety-mobile' : undefined}
                className={`relative grid ${MOBILE_TABS.length > 6 ? 'h-11 w-11' : 'h-12 w-12'} place-items-center rounded-full transition ${
                  on ? 'bg-white/[.10] text-gold-300' : safety ? 'text-rose-300 hover:bg-white/[.06]' : 'text-gold-100/70 hover:bg-white/[.06]'
                }`}
              >
                <Icon size={22} aria-hidden strokeWidth={on ? 2.3 : 1.9} />
                {on && <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-gold-300" aria-hidden />}
                {id === 'saved' && savedIds.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#8c2f39] px-1 text-[10px] font-bold text-white ring-2 ring-[#0a2e26]" aria-hidden>{savedIds.length}</span>
                )}
              </button>
            )
          })}
        </div>
      </nav>
    </>
  )
}

export { GpsButton }

/* ------------------------------ account ------------------------------ */

function Initial({ user, className }) {
  return user?.avatar
    ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" className={`${className} rounded-full object-cover`} />
    : <span className={`${className} grid place-items-center rounded-full bg-gold-500 font-bold text-brand-900`}>{(user?.name || 'G').slice(0, 1).toUpperCase()}</span>
}

function AccountBox() {
  const s = useSession()
  const { activeTab, setActiveTab } = useApp()
  if (!s) return null
  const user = s.kind === 'user' ? s.user : null
  const here = activeTab === 'profile'
  return (
    <div className={`rounded-xl p-2.5 ring-1 ${here ? 'bg-white/[.1] ring-gold-500/50' : 'bg-white/[.06] ring-gold-500/15'}`}>
      <button type="button" onClick={() => setActiveTab('profile')} aria-current={here ? 'page' : undefined} className="flex w-full items-center gap-2.5 text-left">
        <Initial user={user} className="h-9 w-9 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-semibold text-gold-100">{user ? user.name : 'Guest'}</span>
          <span className="block break-words text-[11px] text-gold-100/60">{user ? (s.sample ? 'Sample account' : user.email) : 'Not signed in'}</span>
        </span>
      </button>
      <div className="mt-2 flex gap-1.5">
        <button type="button" onClick={() => setActiveTab('profile')} className="flex-1 rounded-lg px-2 py-1.5 text-xs font-bold text-gold-300 hover:bg-white/10">Profile settings</button>
        <button type="button" onClick={signOut} className="rounded-lg px-2 py-1.5 text-xs font-bold text-gold-100/70 hover:bg-white/10">{user ? 'Sign out' : 'Sign in'}</button>
      </div>
    </div>
  )
}

function RailAccount() {
  const s = useSession()
  const { activeTab, setActiveTab } = useApp()
  if (!s) return null
  const user = s.kind === 'user' ? s.user : null
  return (
    <button type="button" onClick={() => setActiveTab('profile')} aria-current={activeTab === 'profile' ? 'page' : undefined}
      aria-label={`Profile settings: ${user ? user.name : 'Guest'}`} title="Profile settings"
      className={`grid h-12 w-12 place-items-center rounded-xl ring-1 ${activeTab === 'profile' ? 'bg-white/[.12] ring-gold-500/50' : 'bg-white/[.06] ring-gold-500/20'}`}>
      <Initial user={user} className="h-8 w-8 text-sm" />
    </button>
  )
}

function AccountButton() {
  const s = useSession()
  const { setActiveTab } = useApp()
  const [open, setOpen] = useState(false)
  if (!s) return null
  const user = s.kind === 'user' ? s.user : null
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={`Account: ${user ? user.name : 'Guest'}`}
        className="grid h-12 w-12 place-items-center rounded-xl bg-white/[.06] ring-1 ring-gold-500/20">
        <Initial user={user} className="h-8 w-8 text-sm" />
      </button>
      {open && (
        <div className="absolute right-0 top-14 z-50 w-60 rounded-2xl bg-brand-900 p-3 text-gold-100 shadow-2xl ring-1 ring-gold-500/30">
          <p className="break-words font-semibold">{user ? user.name : 'Guest'}</p>
          <p className="break-words text-xs text-gold-100/60">{user ? (s.sample ? 'Sample account, saved on this device only' : user.email) : 'Sign in to keep trips on every device'}</p>
          <div className="mt-3"><ThemeSwitch /></div>
          <button type="button" onClick={() => { setOpen(false); setActiveTab('profile') }}
            className="mt-3 flex min-h-11 w-full items-center justify-center rounded-xl bg-gold-500 text-sm font-bold text-brand-900">Profile settings</button>
          <button type="button" onClick={() => { setOpen(false); signOut() }}
            className="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl text-sm font-bold text-gold-100 ring-1 ring-gold-500/30">{user ? 'Sign out' : 'Sign in'}</button>
        </div>
      )}
    </div>
  )
}

/** Default · Light · Dark — compact switch for the emerald sidebar and the phone account menu. */
export function ThemeSwitch() {
  const theme = useTheme()
  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-xl bg-black/20 p-1 text-[11px] font-bold">
      {THEMES.map((t) => (
        <button key={t.id} type="button" role="radio" aria-checked={theme === t.id} onClick={() => setTheme(t.id)}
          className={`min-h-8 rounded-lg transition ${theme === t.id ? 'bg-gold-500 text-brand-900' : 'text-gold-100/75 hover:bg-white/10'}`}>{t.label}</button>
      ))}
    </div>
  )
}
