// Full community report history (newest first), grouped by day.
import { useEffect, useMemo, useState } from 'react'
import { Flag, BadgeCheck, Hourglass, MapPin, IndianRupee } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { getRecentReports } from '../api/client.js'
import { Chip, ErrorState, LoadingState, errorText, EmeraldPanel } from './ui.jsx'
import { ISSUE_LABEL, timeAgo, VerifyBar } from './ReportStatus.jsx'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'facility', label: 'Facilities' },
  { id: 'place', label: 'Places & stores' },
  { id: 'price', label: 'Prices' },
]

function dayLabel(iso) {
  const d = new Date(iso)
  const today = new Date()
  const y = new Date(); y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}

export default function ReportHistory() {
  const { reportsVersion, dataVersion, focusFacilityOnMap, setActiveTab, openReport } = useApp()
  const [reports, setReports] = useState(null)
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    let alive = true
    setError(null)
    getRecentReports(200).then((r) => alive && setReports(r)).catch((e) => alive && setError(e))
    return () => { alive = false }
  }, [reportsVersion, dataVersion, tries])

  const shown = useMemo(() => (reports || []).filter((r) => filter === 'all' || r.target_type === filter), [reports, filter])
  const groups = useMemo(() => {
    const g = []
    for (const r of shown) {
      const label = dayLabel(r.created_at)
      if (!g.length || g[g.length - 1].label !== label) g.push({ label, items: [] })
      g[g.length - 1].items.push(r)
    }
    return g
  }, [shown])

  if (error) return <ErrorState title="Couldn't load report history" message={errorText(error)} onRetry={() => setTries((t) => t + 1)} />
  if (!reports) return <LoadingState label="Loading reports…" />

  const verified = reports.filter((r) => r.verified).length
  return (
    <div className="space-y-4">
      <div className="card-surface rounded-2xl bg-white p-4 ring-1 ring-slate-200">
        <p className="flex items-baseline gap-2"><span className="text-3xl font-extrabold text-slate-900">{reports.length}</span><span className="text-sm font-semibold text-slate-600">report{reports.length === 1 ? '' : 's'} from this device</span></p>
        {reports.length > 0 && (
          <>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-amber-100" aria-hidden>
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round((verified / reports.length) * 100)}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-slate-600"><b className="text-emerald-700">{verified} verified</b>{reports.length - verified ? <>, <b className="text-amber-700">{reports.length - verified} still waiting</b> for more reports</> : ''}</p>
          </>
        )}
      </div>

      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</Chip>)}
      </div>

      {groups.length === 0 ? (
        <EmeraldPanel Icon={Flag} title="No reports yet" className="min-h-[50vh]"
          action={<button type="button" onClick={() => openReport(null)} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-gold-500 px-6 font-semibold text-brand-900"><Flag size={18} aria-hidden /> Report an issue</button>}>
          Spotted a closed toilet, a broken ramp or a wrong price? Report it and it shows up here and on the city cards.
        </EmeraldPanel>
      ) : (
        groups.map((g) => (
          <section key={g.label}>
            <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-600">{g.label}</h3>
            <ul className="space-y-2">
              {g.items.map((r) => (
                <li key={r.id} className="card-surface rounded-2xl bg-white p-3 ring-1 ring-slate-200">
                  <div className="flex items-start gap-3">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${r.verified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                      {r.verified ? <BadgeCheck size={20} aria-hidden /> : <Hourglass size={18} aria-hidden />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-900">{ISSUE_LABEL[r.issue]} · {r.target_name || r.target_id}</p>
                      <p className="text-xs text-slate-500">{timeAgo(r.created_at)}{r.gps_accuracy_m ? ` · GPS ±${r.gps_accuracy_m} m` : ''}{r.photo_preview_url ? ' · photo' : ''}</p>
                      {r.note && <p className="mt-1 text-sm text-slate-700">“{r.note}”</p>}
                      {r.reported_inr && <p className="mt-1 inline-flex items-center gap-1 text-sm text-slate-700"><IndianRupee size={13} aria-hidden />Charged ₹{r.reported_inr}</p>}
                      <div className="mt-2 flex items-center gap-2 text-xs">
                        <div className="flex-1"><VerifyBar progress={r.progress} verified={r.verified} /></div>
                        <span className={`font-semibold ${r.verified ? 'text-emerald-700' : 'text-amber-800'}`}>{r.verified ? 'Verified, map updated' : `${r.remaining_reports} more to verify`}</span>
                      </div>
                    </div>
                    {r.target_type !== 'price' ? (
                      <button type="button" onClick={() => focusFacilityOnMap(r.target_id)} aria-label={`Show ${r.target_name || 'this'} on map`}
                        className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-brand-700 hover:bg-brand-50"><MapPin size={18} aria-hidden /></button>
                    ) : (
                      <button type="button" onClick={() => setActiveTab('price')} aria-label="Open Fair Price"
                        className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-brand-700 hover:bg-brand-50"><IndianRupee size={18} aria-hidden /></button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}

