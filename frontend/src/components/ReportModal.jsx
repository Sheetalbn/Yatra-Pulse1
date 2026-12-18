// 3-tap issue reporter: issue type → optional photo/note → submit.
import { useEffect, useRef, useState } from 'react'
import { X, DoorClosed, Accessibility, IndianRupee, PackageX, Camera, Loader2, CheckCircle2, LocateFixed, ShieldCheck, ArrowLeft } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { submitReport, getNearbyFacilities, getAllPlaces } from '../api/client.js'
import { stripExif } from '../utils/image.js'
import { VerifyBar } from './ReportStatus.jsx'
import { ErrorState, errorText } from './ui.jsx'

const ISSUES = {
  closed: { label: 'Closed', Icon: DoorClosed },
  broken_ramp: { label: 'Broken ramp', Icon: Accessibility },
  wrong_price: { label: 'Wrong price', Icon: IndianRupee },
  missing_utility: { label: 'Missing / out of order', Icon: PackageX },
}
const ISSUES_FOR = {
  facility: ['closed', 'broken_ramp', 'missing_utility'],
  place: ['closed', 'broken_ramp', 'wrong_price', 'missing_utility'],
  price: ['wrong_price'],
}

export default function ReportModal() {
  const { reportTarget, closeReport, userLocation, profile, announce, bumpReports, openHistory, gpsStatus } = useApp()
  const [target, setTarget] = useState(reportTarget?.target_id ? reportTarget : null)
  const [options, setOptions] = useState([])
  const [step, setStep] = useState(reportTarget?.issue ? 2 : 1)
  const [issue, setIssue] = useState(reportTarget?.issue || null)
  const [note, setNote] = useState('')
  const [paid, setPaid] = useState('')
  const [photo, setPhoto] = useState(null)
  // Precise location only with permission (plan §3.2): reuse it if the traveller already shared it on
  // the map, otherwise ask with a button. Without it, the map location is used.
  const [gps, setGps] = useState(() => (gpsStatus === 'on' && userLocation.accuracy ? { status: 'on', lat: userLocation.lat, lng: userLocation.lng, accuracy: Math.round(userLocation.accuracy) } : { status: 'ask' }))
  const [busy, setBusy] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [optionsLoaded, setOptionsLoaded] = useState(false)
  const [done, setDone] = useState(null)
  const dialogRef = useRef(null)
  const fileRef = useRef(null)

  // Focus + Escape to close
  useEffect(() => {
    dialogRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && closeReport()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeReport])

  const askGps = () => {
    if (!('geolocation' in navigator)) return setGps({ status: 'off' })
    setGps({ status: 'locating' })
    navigator.geolocation.getCurrentPosition(
      (p) => setGps({ status: 'on', lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      () => setGps({ status: 'off' }),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    )
  }

  // No target given (from the Report button): offer nearby facilities and places
  useEffect(() => {
    if (target) return
    Promise.all([getNearbyFacilities(userLocation, profile, null).catch(() => []), getAllPlaces().catch(() => [])]).then(([f, p]) => {
      setOptions([
        ...f.slice(0, 8).map((x) => ({ target_type: 'facility', target_id: x.id, name: x.name })),
        ...p.map((x) => ({ target_type: 'place', target_id: x.id, name: x.name })),
      ])
      setOptionsLoaded(true)
    })
  }, [target, userLocation, profile])

  const onPhoto = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !file.type.startsWith('image/')) return
    try {
      const { previewUrl } = await stripExif(file, 800)
      setPhoto(previewUrl)
    } catch { /* ignore unreadable images */ }
  }

  const submit = async () => {
    setBusy(true)
    setSubmitError(null)
    const loc = gps.status === 'on' ? gps : userLocation
    let res
    try {
      res = await submitReport({
      target_type: target.target_type,
      target_id: target.target_id,
      target_name: target.name,
      issue,
      reported_inr: issue === 'wrong_price' ? Number(paid) : null,
      note: note.trim(),
      photo_preview_url: photo,
      // Rounded to about 11 m: enough to check the reporter was there, not a precise trace.
      lat: Math.round(loc.lat * 1e4) / 1e4,
      lng: Math.round(loc.lng * 1e4) / 1e4,
      gps_accuracy_m: gps.status === 'on' ? gps.accuracy : null,
      })
    } catch (e) {
      setSubmitError(e)
      return
    } finally {
      setBusy(false)
    }
    setDone(res.summary)
    bumpReports() // every open screen re-reads community data now
    announce(res.summary?.verified ? 'Report verified. The map has been updated.' : 'Thanks, your report was saved.')
  }

  const issuesHere = ISSUES_FOR[target?.target_type || 'facility']

  return (
    <div className="fixed inset-0 z-[1000] grid place-items-end bg-slate-900/55 sm:place-items-center" onClick={closeReport}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        onClick={(e) => e.stopPropagation()}
        className="card-surface max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-2xl outline-none sm:max-w-md sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {step > 1 && !done && (
              <button type="button" onClick={() => setStep((s) => s - 1)} aria-label="Back" className="grid h-12 w-12 place-items-center rounded-xl hover:bg-slate-100"><ArrowLeft size={20} aria-hidden /></button>
            )}
            <h2 id="report-title" className="text-xl font-bold text-slate-900">Report an issue</h2>
          </div>
          <button type="button" onClick={closeReport} aria-label="Close" className="grid h-12 w-12 place-items-center rounded-xl hover:bg-slate-100"><X size={20} aria-hidden /></button>
        </div>

        {!done && (
          <ol className="mt-2 flex gap-1.5" aria-label={`Step ${step} of 3`}>
            {[1, 2, 3].map((n) => <li key={n} className={`h-1.5 flex-1 rounded-full ${n <= step ? 'bg-brand-600' : 'bg-slate-200'}`} />)}
          </ol>
        )}

        {done ? (
          <div className="py-6 text-center">
            <CheckCircle2 size={56} className="mx-auto text-emerald-600" aria-hidden />
            <p className="mt-3 text-lg font-bold text-slate-900">Thanks for helping the next traveller!</p>
            <p className="mt-1 text-sm text-slate-600">
              {done.verified
                ? 'Enough trusted reports agree. The map now shows this for everyone.'
                : `${done.remaining_reports} more report${done.remaining_reports === 1 ? '' : 's'} will verify this. We weigh reports by how recent they are, the reporter's trust score and whether others agree.`}
            </p>
            <div className="mx-auto mt-4 max-w-xs text-left">
              <div className="mb-1 flex justify-between text-xs font-semibold text-slate-700">
                <span>{done.count} report{done.count === 1 ? '' : 's'} for “{ISSUES[issue]?.label}”</span>
                <span>{done.progress}% verified</span>
              </div>
              <VerifyBar progress={done.progress} verified={done.verified} />
              <p className="mt-2 text-xs text-slate-500">It now shows on the back of the city card, on the map and in Report history.</p>
            </div>
            <button type="button" onClick={closeReport} className="mt-5 min-h-12 w-full rounded-xl bg-brand-700 font-bold text-white">Done</button>
            <button type="button" onClick={() => { closeReport(); openHistory() }} className="mt-2 min-h-12 w-full rounded-xl font-semibold text-brand-800 hover:bg-brand-50">See report history</button>
          </div>
        ) : step === 1 ? (
          <div className="mt-4 space-y-4">
            {target ? (
              <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">About: <strong className="text-slate-900">{target.name || target.target_id}</strong></p>
            ) : (
              <label className="block">
                <span className="text-sm font-semibold text-slate-800">What is this about?</span>
                <select defaultValue="" onChange={(e) => setTarget(options[Number(e.target.value)])} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base">
                  <option value="" disabled>{optionsLoaded ? (options.length ? 'Choose a nearby place…' : 'No places could be loaded') : 'Loading places…'}</option>
                  <optgroup label="Nearby facilities">
                    {options.map((o, i) => o.target_type === 'facility' && <option key={o.target_id} value={i}>{o.name}</option>)}
                  </optgroup>
                  <optgroup label="Places & stores">
                    {options.map((o, i) => o.target_type === 'place' && <option key={o.target_id} value={i}>{o.name}</option>)}
                  </optgroup>
                </select>
              </label>
            )}
            <div className="grid grid-cols-2 gap-2">
              {issuesHere.map((key) => {
                const { label, Icon } = ISSUES[key]
                return (
                  <button key={key} type="button" disabled={!target} onClick={() => { setIssue(key); setStep(2) }}
                    className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl p-3 text-sm font-bold ring-1 transition disabled:opacity-40 ${issue === key ? 'bg-brand-50 text-brand-800 ring-brand-500' : 'bg-white text-slate-800 ring-slate-300 hover:bg-slate-50'}`}>
                    <Icon size={28} aria-hidden /> {label}
                  </button>
                )
              })}
            </div>
          </div>
        ) : step === 2 ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-slate-700"><strong>{ISSUES[issue]?.label}</strong> · {target?.name}</p>
            <div>
              <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-300">
                <Camera size={18} aria-hidden /> {photo ? 'Change photo' : 'Add a photo (optional)'}
              </button>
              <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPhoto} />
              {photo && (
                <figure className="mt-2">
                  <img src={photo} alt="Your report photo" className="max-h-40 rounded-xl object-cover" />
                  <figcaption className="mt-1 flex items-center gap-1 text-xs font-semibold text-emerald-800"><ShieldCheck size={13} aria-hidden />EXIF stripped</figcaption>
                </figure>
              )}
            </div>
            {issue === 'wrong_price' && (
              <label className="block">
                <span className="text-sm font-semibold text-slate-800">What were you charged? (₹, optional)</span>
                <input type="number" inputMode="numeric" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="e.g. 250"
                  className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base" />
              </label>
            )}
            <label className="block">
              <span className="text-sm font-semibold text-slate-800">Note (optional)</span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={280}
                placeholder={issue === 'wrong_price' ? 'e.g. Charged ₹60 for a 1 L water bottle' : 'e.g. Locked since morning'}
                className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-base" />
            </label>
            <button type="button" onClick={() => setStep(3)} className="min-h-12 w-full rounded-xl bg-brand-700 font-bold text-white">Next</button>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <ul className="space-y-1 rounded-2xl bg-slate-50 p-3 text-sm text-slate-700">
              <li><strong>Place:</strong> {target?.name}</li>
              <li><strong>Issue:</strong> {ISSUES[issue]?.label}</li>
              {paid && issue === 'wrong_price' && <li><strong>Charged:</strong> ₹{paid}</li>}
              {note && <li><strong>Note:</strong> {note}</li>}
              <li><strong>Photo:</strong> {photo ? 'Attached (EXIF stripped)' : 'None'}</li>
            </ul>
            <div className="rounded-2xl bg-slate-50 p-3 text-sm text-slate-700" data-testid="report-location">
              <p className="flex items-center gap-2">
                <LocateFixed size={16} aria-hidden />
                {gps.status === 'locating' ? 'Getting your location…' : gps.status === 'on' ? `Your location is added (± ${gps.accuracy} m)` : gps.status === 'off' ? 'Location not available. The map location is used.' : 'Location not added. The map location is used.'}
              </p>
              {gps.status === 'ask' && (
                <button type="button" onClick={askGps} className="mt-2 inline-flex min-h-12 items-center gap-1.5 rounded-xl px-3 font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-white">
                  <LocateFixed size={16} aria-hidden /> Add my location
                </button>
              )}
              <p className="mt-1 text-xs text-slate-600">Optional. It helps others trust the report. It is rounded to about 10 m and never shown to other travellers.</p>
            </div>
            <button type="button" onClick={submit} disabled={busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#8c2f39] font-bold text-white hover:bg-[#74242e] disabled:opacity-50">
              {busy && <Loader2 size={18} className="animate-spin" aria-hidden />} Submit report
            </button>
            {submitError && <ErrorState compact title="Your report was not sent" message={`${errorText(submitError)} Nothing was lost. Tap Submit to try again.`} />}
          </div>
        )}
      </div>
    </div>
  )
}
