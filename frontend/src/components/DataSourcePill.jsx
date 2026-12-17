// Shows where the app's data is coming from right now: the live FastAPI
// backend, built-in sample data, or a mix — and which endpoints are which.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Database, FlaskConical, AlertTriangle, Loader2, RefreshCw, X, CheckCircle2 } from 'lucide-react'
import { subscribeSources, getSourceSnapshot, retryBackend } from '../api/http.js'

const LOOK = {
  live: { label: 'Live data', cls: 'bg-brand-50 text-brand-800 ring-brand-500/40', Icon: Database },
  mixed: { label: 'Some sample data', cls: 'bg-gold-100 text-gold-700 ring-gold-300', Icon: FlaskConical },
  sample: { label: 'Sample data', cls: 'bg-gold-100 text-gold-700 ring-gold-300', Icon: FlaskConical },
  offline: { label: 'Sample data (offline demo)', cls: 'bg-gold-100 text-gold-700 ring-gold-300', Icon: FlaskConical },
  error: { label: 'Server problem', cls: 'bg-rose-100 text-rose-900 ring-rose-300', Icon: AlertTriangle },
  connecting: { label: 'Connecting…', cls: 'bg-slate-100 text-slate-700 ring-slate-300', Icon: Loader2 },
}

const ENDPOINT_NAMES = {
  feed: 'Discovery feed', places: 'Places', swipes: 'Swipe log', views: 'Calm-limit counter',
  benchmarks: 'Price ranges', 'price/check': 'Price check', 'bill/scan': 'Bill reading (OCR)', 'bill/explain': 'Bill check',
  facilities: 'Nearby facilities', reports: 'Send report', 'reports/status': 'Report status', 'reports/list': 'Report history',
  'places/reports': 'Card report history',
}

export default function DataSourcePill({ compact = false }) {
  const snap = useSyncExternalStore(subscribeSources, getSourceSnapshot)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef(null)
  const look = LOOK[snap.overall] || LOOK.connecting
  // Only speak up when something is wrong with the server; no sample/demo labels otherwise.
  const visible = snap.overall === 'error'

  useEffect(() => {
    if (!open) return
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false)
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  const retry = async () => {
    setBusy(true)
    await retryBackend()
    setBusy(false)
    window.dispatchEvent(new CustomEvent('yp:retry-data'))
  }

  if (!visible) return null

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        title="Where this data comes from"
        className={`inline-flex min-h-9 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${look.cls}`}>
        <look.Icon size={13} className={snap.overall === 'connecting' ? 'animate-spin' : ''} aria-hidden />
        {compact && snap.overall !== 'live' ? 'Sample' : compact ? 'Live' : look.label}
      </button>
      {open && (
        <div role="dialog" aria-label="Data source" className="absolute left-0 z-50 mt-2 w-[min(320px,calc(100vw-24px))] rounded-2xl bg-white p-4 text-sm text-slate-800 shadow-2xl ring-1 ring-slate-200 max-md:-left-24">
          <div className="flex items-start justify-between gap-2">
            <p className="font-bold text-slate-900">Where this data comes from</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="-mr-2 -mt-2 grid h-10 w-10 place-items-center rounded-lg hover:bg-slate-100"><X size={16} aria-hidden /></button>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {snap.mode === 'mock'
              ? 'Offline demo: every screen uses built-in sample data marked “Demo”.'
              : <>Server: <code className="break-all">{snap.apiUrl}</code> · {snap.health.ok ? 'reachable' : snap.health.checkedAt ? 'not reachable' : 'checking…'}</>}
          </p>
          {snap.entries.length > 0 && (
            <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto">
              {snap.entries.map((e) => (
                <li key={e.key} className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                  <span>
                    <span className="block font-medium">{ENDPOINT_NAMES[e.key] || e.key}</span>
                    {e.detail && <span className="block text-xs text-slate-500">{e.detail}</span>}
                  </span>
                  <span className={`shrink-0 text-xs font-bold ${e.state === 'live' ? 'text-emerald-700' : e.state === 'error' ? 'text-rose-700' : 'text-amber-700'}`}>
                    {e.state === 'live' ? <><CheckCircle2 size={12} className="inline" aria-hidden /> Live</> : e.state === 'error' ? 'Error' : 'Sample'}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {snap.mode !== 'mock' && (
            <button type="button" onClick={retry} disabled={busy} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 font-semibold text-white disabled:opacity-60">
              <RefreshCw size={15} className={busy ? 'animate-spin' : ''} aria-hidden /> Try the server again
            </button>
          )}
        </div>
      )}
    </div>
  )
}
