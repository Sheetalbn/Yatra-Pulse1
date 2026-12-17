// Shows community reports for one facility / place / price item:
// how many, which issues, and how close each is to being verified.
import { useEffect, useState } from 'react'
import { Users, BadgeCheck, Flag } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { getReportStatus } from '../api/client.js'
import { inr } from './ui.jsx'

export const ISSUE_LABEL = {
  closed: 'Closed',
  broken_ramp: 'Broken ramp',
  wrong_price: 'Wrong price',
  missing_utility: 'Missing / out of order',
}

export function timeAgo(iso) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.round(min / 60)
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`
}

export function VerifyBar({ progress, verified }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Verification progress">
      <div className={`h-full rounded-full ${verified ? 'bg-emerald-600' : 'bg-amber-500'}`} style={{ width: `${Math.max(6, progress)}%` }} />
    </div>
  )
}

/** Full panel. baseCount = earlier reports already in the data (seed). */
export default function ReportStatus({ targetId, targetType, targetName, baseCount = 0, compact = false }) {
  const { reportsVersion, openReport } = useApp()
  const [status, setStatus] = useState(null)

  useEffect(() => {
    let alive = true
    getReportStatus(targetId).then((s) => alive && setStatus(s)).catch(() => alive && setStatus(null))
    return () => { alive = false }
  }, [targetId, reportsVersion])

  if (!status) return null
  const total = baseCount + status.count

  return (
    <section className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200" aria-label="Community reports">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <Users size={16} aria-hidden /> Community reports: {total}
          {status.count > 0 && <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-800">{status.count} new</span>}
        </p>
        {!compact && (
          <button type="button" onClick={() => openReport({ target_type: targetType, target_id: targetId, name: targetName })}
            className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-rose-700 hover:bg-rose-50">
            <Flag size={14} aria-hidden /> Report
          </button>
        )}
      </div>

      {status.issues.length === 0 ? (
        <p className="mt-1 text-sm text-slate-600">{baseCount ? 'Earlier reports are already reflected above.' : 'No reports yet. Seen a problem? Let others know.'}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {status.issues.map((i) => (
            <li key={i.issue}>
              <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-slate-800">{ISSUE_LABEL[i.issue] || i.issue} · {i.count} report{i.count === 1 ? '' : 's'}</span>
                {i.verified ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700"><BadgeCheck size={14} aria-hidden />Verified, map updated</span>
                ) : (
                  <span className="text-xs font-semibold text-amber-800">{i.remaining_reports} more to verify</span>
                )}
              </div>
              <VerifyBar progress={i.progress} verified={i.verified} />
            </li>
          ))}
        </ul>
      )}

      {status.avg_reported_inr != null && (
        <p className="mt-2 text-sm text-slate-700">Travellers reported paying about <strong>{inr(status.avg_reported_inr)}</strong> ({status.reported_prices} report{status.reported_prices === 1 ? '' : 's'}).</p>
      )}

      {!compact && status.latest.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-xs text-slate-600">
          {status.latest.map((r) => (
            <li key={r.id}>• {ISSUE_LABEL[r.issue]} · {timeAgo(r.created_at)}{r.note ? `: “${r.note}”` : ''}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
