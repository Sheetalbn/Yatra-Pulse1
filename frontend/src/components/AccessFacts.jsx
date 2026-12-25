// "Accessibility facts" panel (Improvements plan §1.2–1.4).
// One row per specific fact. Each shows its value in words and an icon (never colour alone),
// its freshness, confidence, source and date. Travellers can confirm a fact or report a change;
// the earlier value and every report stay in the history.
import { useMemo, useState } from 'react'
import { Check, X as XIcon, CircleHelp, CircleDot, ChevronDown, History, ShieldAlert, Loader2, Camera, RefreshCw } from 'lucide-react'
import { placeFacts, lastConfirmed, matchRequirements, VALUE_LABEL, FRESHNESS, SOURCE_LABEL, ATTRIBUTE_GROUPS, NEED_REQUIREMENTS, DETAIL_FIELDS, detailText, SAFETY_CRITICAL, summarizeObservations } from '../utils/accessFacts.js'
import { useSession, signOut } from '../api/auth.js'
import { stripExif } from '../utils/image.js'
import { useObservations, useRequirements, addObservation } from '../state/accessStore.js'
import { useApp } from '../state/AppContext.jsx'
import { toNeeds } from '../utils/needs.js'
import { formatDate } from './ui.jsx'

const VALUE_STYLE = {
  yes: { Icon: Check, cls: 'bg-emerald-50 text-emerald-900 ring-emerald-300' },
  no: { Icon: XIcon, cls: 'bg-rose-50 text-rose-900 ring-rose-300' },
  partial: { Icon: CircleDot, cls: 'bg-amber-50 text-amber-900 ring-amber-300' },
  unknown: { Icon: CircleHelp, cls: 'bg-slate-50 text-slate-700 ring-slate-300' },
}
const STATUS_CLS = {
  current: 'text-emerald-800',
  needs_reconfirmation: 'text-amber-900',
  outdated: 'text-rose-800',
  disputed: 'text-rose-800',
  unverified: 'text-slate-700',
}

/** Requirements to highlight: the saved accessibility profile, else the quick need chips. */
export function useActiveRequirements() {
  const saved = useRequirements()
  const { profile } = useApp()
  return useMemo(() => {
    if (Array.isArray(saved) && saved.length) return saved
    return [...new Set(toNeeds(profile).flatMap((n) => NEED_REQUIREMENTS[n] || []))]
  }, [saved, profile])
}

export function ValueTag({ value }) {
  const { Icon, cls } = VALUE_STYLE[value] || VALUE_STYLE.unknown
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ring-1 ${cls}`}>
      <Icon size={12} aria-hidden />{VALUE_LABEL[value] || VALUE_LABEL.unknown}
    </span>
  )
}

export default function AccessFacts({ place, className = '' }) {
  const observations = useObservations()
  const requirements = useActiveRequirements()
  const facts = useMemo(() => placeFacts(place, observations), [place, observations])
  const [showAll, setShowAll] = useState(false)
  const last = lastConfirmed(facts)
  const match = matchRequirements(facts, requirements)
  const known = facts.filter((f) => f.value !== 'unknown').length
  const reported = useMemo(() => summarizeObservations(place.id, observations), [place.id, observations])

  // Your requirements first, then anything known; the rest only on "Show all".
  const visible = showAll ? facts : facts.filter((f) => requirements.includes(f.key) || f.value !== 'unknown')

  const statusLines = new Set(visible.filter((f) => f.value !== 'unknown').map((f) => `${FRESHNESS[f.status].label} · ${f.confidence_label} confidence`))
  const sharedStatus = statusLines.size === 1 ? [...statusLines][0] : null
  return (
    <section className={`rounded-2xl bg-white p-3 ring-1 ring-slate-200 ${className}`} aria-label={`Accessibility facts for ${place.name}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-base font-bold text-slate-900">Accessibility facts</h3>
        <p className="text-sm font-semibold text-slate-800">
          Last confirmed: {last ? formatDate(last) : 'never'}
        </p>
      </div>
      <p className="mt-0.5 text-xs text-slate-600">
        {known} of {facts.length} facts known. From our team and travellers, not official. Check before you go.
      </p>

      {(() => {
        const stale = facts.filter((f) => f.value !== 'unknown' && (f.status === 'needs_reconfirmation' || f.status === 'outdated'))
        return stale.length > 0 && (
          <p role="note" className="mt-2 flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950 ring-1 ring-amber-200">
            <RefreshCw size={15} className="mt-0.5 shrink-0" aria-hidden />
            <span>{stale.length} fact{stale.length === 1 ? '' : 's'} need{stale.length === 1 ? 's' : ''} reconfirming ({stale.map((f) => f.label).join(', ')}). Were you here recently? Open it and tap "Still true" or "It's changed".</span>
          </p>
        )
      })()}

      {match.total > 0 && (
        <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-800" data-testid="access-match">
          <strong>For your needs:</strong> {match.met.length} met · {match.partly.length} partly · {match.notMet.length} not met · {match.unknown.length} not known
        </p>
      )}

      {reported.count > 0 && (
        <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-800" data-testid="report-summary">
          <p className="font-bold">What travellers reported</p>
          {reported.insufficient && <p className="mt-0.5 font-semibold text-amber-900">Insufficient information: the reports disagree.</p>}
          <ul className="mt-1 space-y-1">
            {reported.sentences.map((s) => (
              <li key={s.key}>
                {s.text}{' '}
                <span className="text-xs text-slate-500">
                  {s.citations.map((c, i) => <span key={c.id}>{i ? ', ' : ''}report {c.id.slice(-6)} · {formatDate(c.observed_at)}{c.photo ? ' · photo' : ''}</span>)}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-slate-500">Summary made by fixed rules, not AI.</p>
        </div>
      )}

      {/* One status line when every known fact shares it, instead of repeating it on each row. */}
      {sharedStatus && <p className="mt-2 text-xs font-semibold text-slate-600" data-testid="facts-shared-status">All known facts: {sharedStatus}</p>}

      {ATTRIBUTE_GROUPS.map((group) => {
        const rows = visible.filter((f) => f.group === group)
        if (!rows.length) return null
        return (
          <div key={group} className="mt-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">{group}</h4>
            <ul className="mt-1 divide-y divide-slate-100">
              {rows.map((f) => <FactRow key={f.key} fact={f} place={place} mine={requirements.includes(f.key)} sharedStatus={sharedStatus} />)}
            </ul>
          </div>
        )
      })}

      <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}
        className="mt-2 min-h-11 w-full rounded-xl text-sm font-semibold text-brand-800 ring-1 ring-slate-200 hover:bg-slate-50">
        {showAll ? 'Show fewer facts' : `Show all ${facts.length} facts, including unknown`}
      </button>
    </section>
  )
}

function FactRow({ fact: f, place, mine, sharedStatus }) {
  const [open, setOpen] = useState(false)
  const status = FRESHNESS[f.status]
  const id = `fact-${place.id}-${f.key}`
  return (
    <li className="py-2">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={id}
        className="flex min-h-11 w-full items-center gap-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">
            {f.label}{mine && <span className="ml-1.5 rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-brand-800">Your need</span>}
          </span>
          {/* When the panel already shows the shared status, keep it for screen readers only. */}
          <span className={sharedStatus && f.value !== 'unknown' ? 'sr-only' : `block text-xs ${STATUS_CLS[f.status]}`}>
            {f.value === 'unknown' ? 'Not reported yet' : `${status.label} · ${f.confidence_label} confidence`}
          </span>
        </span>
        <ValueTag value={f.status === 'outdated' ? 'unknown' : f.value} />
        <ChevronDown size={16} aria-hidden className={`shrink-0 text-slate-500 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <FactDetail id={id} fact={f} place={place} />}
    </li>
  )
}

function FactDetail({ id, fact: f, place }) {
  const [mode, setMode] = useState(null) // null | 'change'
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [err, setErr] = useState('')
  const [detail, setDetail] = useState({})
  const [photo, setPhoto] = useState(null) // { previewUrl } after EXIF strip
  const [consent, setConsent] = useState(false)
  const { announce } = useApp()
  const session = useSession()
  const signedIn = session?.kind === 'user'
  const reporterId = signedIn ? String(session.user?.id || session.user?.email || 'user') : null
  const fields = DETAIL_FIELDS[f.key] || []

  const onPhoto = async (file) => {
    if (!file) return setPhoto(null)
    try {
      const { previewUrl } = await stripExif(file, 1200) // removes location and camera data
      setPhoto({ previewUrl })
    } catch { setErr('Could not read that photo. Try another one.') }
  }

  const submit = (kind, v) => {
    setErr('')
    if (photo && !consent) return setErr('Please tick the photo consent box, or remove the photo.')
    setBusy(true)
    const res = addObservation({ placeId: place.id, placeName: place.name, attribute: f.key, value: v, kind, note, hasPhoto: Boolean(photo), detail: kind === 'change' ? detail : null, reporterId, currentValue: f.value })
    setBusy(false)
    if (!res.ok) return setErr(res.reason)
    const review = res.obs.moderation === 'pending'
    const msg = kind === 'confirm' ? 'Thanks. Your confirmation is saved.'
      : review ? 'Thanks, saved. A moderator will check this change. The current value stays until then.'
        : f.value === 'unknown' ? 'Thanks. Your report is saved. It shows as unverified until others confirm it.' : 'Thanks. Your report is saved and the earlier value is kept in the history.'
    setDone(`${msg} It will be sent when the server can take it.`)
    announce?.(msg)
    setMode(null)
    setNote('')
    setDetail({})
    setPhoto(null)
    setConsent(false)
  }

  return (
    <div id={id} className="mt-1 space-y-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-800">
      <p className="text-slate-600">{f.help}</p>
      {f.detail && <p>{f.detail}</p>}
      {f.pending_review && <p className="text-xs font-semibold text-amber-900">Waiting for moderator review.</p>}
      {f.value === 'unknown' ? (
        <p>Not reported yet. Unknown doesn’t mean accessible or not.</p>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          <dt className="font-semibold">Status</dt><dd>{FRESHNESS[f.status].label}: {FRESHNESS[f.status].help}</dd>
          <dt className="font-semibold">Source</dt><dd>{SOURCE_LABEL[f.source_type] || f.source_label || 'Unknown'}</dd>
          <dt className="font-semibold">Seen</dt><dd>{f.observed_at ? formatDate(f.observed_at) : 'Date not recorded'}</dd>
          {f.verified_at && (<><dt className="font-semibold">Confirmed</dt><dd>{formatDate(f.verified_at)} · {f.confirmations} confirmation{f.confirmations === 1 ? '' : 's'}</dd></>)}
          <dt className="font-semibold">Recheck by</dt><dd>{f.expires_at ? formatDate(f.expires_at) : 'N/A'}</dd>
          <dt className="font-semibold">Confidence</dt><dd>{f.confidence_label} ({Math.round(f.confidence * 100)}%)</dd>
        </dl>
      )}
      {f.reported_change && (
        <p className="flex items-start gap-1.5 rounded-lg bg-rose-50 p-2 text-rose-900">
          <ShieldAlert size={15} className="mt-0.5 shrink-0" aria-hidden />
          A traveller reported "{VALUE_LABEL[f.reported_change.value]}" on {formatDate(f.reported_change.observed_at)}{f.reported_change.note ? `: ${f.reported_change.note}` : ''}{f.reported_change.detail ? ` (${detailText(f.reported_change.detail)})` : ''}. {f.reported_change.moderation === 'pending' ? 'Waiting for moderator review.' : 'Waiting for more reports.'}
        </p>
      )}
      {f.history?.length > 0 && (
        <details className="text-xs">
          <summary className="flex min-h-9 cursor-pointer items-center gap-1 font-semibold"><History size={13} aria-hidden />History ({f.history.length})</summary>
          <ul className="mt-1 space-y-1">
            {[...f.history].reverse().map((h) => (
              <li key={h.id}>{formatDate(h.observed_at)}: {h.kind === 'confirm' ? 'Confirmed' : 'Reported'} "{VALUE_LABEL[h.value]}"{h.note ? `: ${h.note}` : ''}{h.detail ? ` (${detailText(h.detail)})` : ''} (traveller{h.has_photo ? ', photo evidence' : ''}{h.moderation === 'pending' ? ', in review' : ''})</li>
            ))}
          </ul>
        </details>
      )}

      {done && <p role="status" className="font-medium text-emerald-800">{done}</p>}
      {err && <p role="alert" className="font-medium text-rose-800">{err}</p>}

      {!signedIn ? (
        <p className="rounded-xl bg-white p-2.5 text-sm ring-1 ring-slate-200">
          Sign in to confirm or report a change. Signing in shows who sent a report; it does not prove the report is true, so every report still needs confirmations.{' '}
          <button type="button" onClick={signOut} className="font-semibold text-brand-800 underline">Sign in</button>
        </p>
      ) : mode !== 'change' ? (
        <div className="flex flex-wrap gap-2">
          {f.value !== 'unknown' && (
            <button type="button" disabled={busy} onClick={() => submit('confirm', f.value)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-700 px-3 text-sm font-bold text-white disabled:opacity-60">
              {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Check size={14} aria-hidden />}Still true
            </button>
          )}
          <button type="button" onClick={() => setMode('change')}
            className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-white">
            {f.value === 'unknown' ? 'I know this' : "It's changed"}
          </button>
        </div>
      ) : (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (value) submit('change', value) }}>
          <fieldset>
            <legend className="font-semibold">What did you see?</legend>
            <div className="mt-1 flex flex-wrap gap-2" role="radiogroup">
              {['yes', 'partial', 'no'].map((v) => (
                <label key={v} className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl px-3 ring-1 ${value === v ? 'bg-white ring-2 ring-brand-600' : 'ring-slate-300'}`}>
                  <input type="radio" name={`${id}-v`} value={v} checked={value === v} onChange={() => setValue(v)} className="h-4 w-4" />
                  {VALUE_LABEL[v]}
                </label>
              ))}
            </div>
          </fieldset>
          {fields.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="font-semibold">Details (optional)</legend>
              {fields.map((fd) => fd.type === 'number' ? (
                <label key={fd.key} className="block">
                  <span className="text-xs font-semibold">{fd.label}</span>
                  <input type="number" min="40" max="300" inputMode="numeric" value={detail[fd.key] || ''} onChange={(e) => setDetail((d) => ({ ...d, [fd.key]: e.target.value }))}
                    className="mt-1 min-h-11 w-32 rounded-xl bg-white px-3 ring-1 ring-slate-300" />
                </label>
              ) : (
                <label key={fd.key} className="block">
                  <span className="text-xs font-semibold">{fd.label}</span>
                  <select value={detail[fd.key] || ''} onChange={(e) => setDetail((d) => ({ ...d, [fd.key]: e.target.value }))}
                    className="mt-1 min-h-11 w-full rounded-xl bg-white px-3 ring-1 ring-slate-300">
                    <option value="">Not sure</option>
                    {fd.options.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </label>
              ))}
            </fieldset>
          )}
          <label className="block">
            <span className="font-semibold">Note (optional)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} placeholder="For example: ramp is steep, lift out of order"
              className="mt-1 min-h-11 w-full rounded-xl bg-white px-3 ring-1 ring-slate-300" />
          </label>
          <div>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-semibold ring-1 ring-slate-300">
              <Camera size={15} aria-hidden /> {photo ? 'Change photo' : 'Add photo evidence (optional)'}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => onPhoto(e.target.files?.[0])} />
            </label>
            {photo && (
              <div className="mt-2 flex items-start gap-2">
                <img src={photo.previewUrl} alt="Your photo evidence" className="h-16 w-16 rounded-lg object-cover" />
                <div className="text-xs">
                  <p className="font-semibold text-emerald-800">Location and camera data removed.</p>
                  <label className="mt-1 flex items-start gap-1.5">
                    <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4" />
                    <span>I took this photo, it shows no faces or private details, and I agree it can be used to check this report.</span>
                  </label>
                  <button type="button" onClick={() => { setPhoto(null); setConsent(false) }} className="mt-1 font-semibold text-rose-800 underline">Remove photo</button>
                </div>
              </div>
            )}
          </div>
          {SAFETY_CRITICAL.has(f.key) && <p className="text-xs text-amber-900">A moderator checks changes to this fact first.</p>}
          <p className="text-xs text-slate-600">Please report only what you saw yourself. No names or faces.</p>
          <div className="flex gap-2">
            <button type="submit" disabled={!value || busy} className="min-h-11 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white disabled:opacity-50">Send report</button>
            <button type="button" onClick={() => setMode(null)} className="min-h-11 rounded-xl px-4 text-sm font-semibold ring-1 ring-slate-300">Cancel</button>
          </div>
        </form>
      )}
    </div>
  )
}
