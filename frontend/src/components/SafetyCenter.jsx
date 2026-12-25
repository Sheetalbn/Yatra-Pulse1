// Travel Safety & Emergency Assistance (VITE_FEATURE_SAFETY, default off).
// Emergency numbers, your location (current or last known, never confused), sharing it with trusted contacts
// through WhatsApp click-to-chat links or the phone's share sheet, saved contacts with call / WhatsApp, and
// nearby police, hospitals, fire stations and pharmacies from OpenStreetMap.
// Privacy: contacts and the last known location stay on this device. Location is read only when you ask,
// or while "Keep updating" is on and this screen is open; nothing tracks you in the background.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ShieldAlert, Phone, MapPin, LocateFixed, Loader2, Share2, Copy, Check, UserPlus, Trash2, Navigation,
  WifiOff, Info, Siren, Hospital, Flame, Pill, ExternalLink, MessageCircle, RefreshCw,
} from 'lucide-react'
import { SectionTitle } from './ui.jsx'
import { useOnline } from './OfflineBanner.jsx'
import { useRegion } from '../regions/current.js'
import { helplinesFor, telHref } from '../safety/numbers.js'
import { locateOnce, watch, lastKnown, clearLastKnown, errorText, ageText, clockText } from '../safety/location.js'
import { locationMessage, whatsappLink, mapLink, directionsLinks, canShareNatively } from '../safety/share.js'
import { useContacts, addContact, removeContact, formatPhone, MAX_CONTACTS } from '../safety/contacts.js'
import { KINDS, findNearby, distanceText } from '../safety/nearby.js'
import { useApp } from '../state/AppContext.jsx'

const card = 'card-surface rounded-3xl bg-white p-4 ring-1 ring-slate-200 sm:p-5'
const h2 = 'flex items-center gap-2 text-lg font-bold text-slate-900'
const btn = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-bold transition disabled:cursor-not-allowed disabled:opacity-60'
const primary = `${btn} bg-brand-800 text-gold-100 hover:bg-brand-700 hc-dark-bg`
const secondary = `${btn} bg-paper text-brand-900 ring-1 ring-slate-200 hover:ring-gold-400`
const KIND_ICON = { police: Siren, hospital: Hospital, fire: Flame, pharmacy: Pill }

/* ------------------------------------------------------------------ helplines */
function Helplines({ state }) {
  const list = helplinesFor(state)
  const [main, ...rest] = list
  return (
    <section className={card} aria-labelledby="sf-help">
      <h2 id="sf-help" className={h2}><Phone size={20} className="text-brand-700" aria-hidden /> Emergency numbers</h2>
      <a href={telHref(main.number)} data-testid="call-112"
        className="mt-3 flex min-h-16 items-center justify-between gap-3 rounded-2xl bg-[#8c2f39] px-5 py-3 text-white hover:bg-[#74242e]">
        <span><span className="block text-3xl font-black tracking-wide">{main.number}</span><span className="text-sm text-white/90">{main.label}</span></span>
        <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 font-bold"><Phone size={18} aria-hidden /> Call</span>
      </a>
      <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {rest.map((h) => (
          <li key={h.id} className="min-w-0">
            <a href={telHref(h.number)} className="flex min-h-12 items-center justify-between gap-2 rounded-2xl bg-paper px-4 py-2 ring-1 ring-slate-200 hover:ring-gold-400">
              <span className="min-w-0"><span className="block font-bold text-brand-900">{h.number}{h.alt ? <span className="font-semibold text-slate-600"> · {h.alt}</span> : null}</span><span className="block truncate text-xs text-slate-600">{h.label}</span></span>
              <Phone size={16} className="shrink-0 text-brand-700" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      <details className="mt-3 text-xs text-slate-600">
        <summary className="cursor-pointer font-semibold">Where these numbers come from</summary>
        <ul className="mt-1 space-y-0.5">{list.map((h) => <li key={h.id}>{h.number}: <a className="underline" href={h.url} target="_blank" rel="noopener noreferrer">{h.source}</a></li>)}</ul>
        <p className="mt-1">Calls go through your phone, not through Yatra Pulse. On a computer, use your phone to call.</p>
      </details>
    </section>
  )
}

/* ------------------------------------------------------------------ location */
function LocationCard({ fix, live, status, error, keepOn, setKeepOn, onLocate, online, onClear }) {
  return (
    <section className={card} aria-labelledby="sf-loc" data-testid="safety-location">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id="sf-loc" className={h2}><MapPin size={20} className="text-brand-700" aria-hidden /> Your location</h2>
        {fix && (live
          ? <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900" data-testid="loc-badge">Current · {clockText(fix.at)}</span>
          : <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-950" data-testid="loc-badge">Last known location · {ageText(fix.at)}</span>)}
      </div>
      <div aria-live="polite">
        {!online && (
          <p className="mt-2 flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200" data-testid="loc-offline">
            <WifiOff size={16} className="mt-0.5 shrink-0" aria-hidden />
            No internet. Showing your last known location; it is not live. Updates and sharing resume when you're back online.
          </p>
        )}
        {fix ? (
          <div className="mt-3 rounded-2xl bg-paper p-3 ring-1 ring-slate-200">
            <p className="font-mono text-sm text-slate-900" data-testid="loc-coords">{fix.lat.toFixed(5)}, {fix.lng.toFixed(5)}</p>
            <p className="mt-0.5 text-sm text-slate-600">
              {live ? 'Recorded' : 'Last recorded'} at {clockText(fix.at)}, {new Date(fix.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              {fix.accuracy != null ? ` · accurate to about ${fix.accuracy} m` : ''}
            </p>
            <a className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-800 underline" href={mapLink(fix)} target="_blank" rel="noopener noreferrer">Open on a map <ExternalLink size={13} aria-hidden /></a>
          </div>
        ) : status !== 'locating' && (
          <p className="mt-2 text-sm text-slate-600" data-testid="loc-none">No location yet. Press the button and allow location when your browser asks.</p>
        )}
        {error && <p role="alert" className="mt-2 rounded-2xl bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200" data-testid="loc-error">{errorText(error)}{fix ? ' Showing your last known location instead.' : ''}</p>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onLocate} disabled={status === 'locating'} className={primary} data-testid="locate">
          {status === 'locating' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <LocateFixed size={18} aria-hidden />}
          {status === 'locating' ? 'Getting your location…' : fix ? 'Update my location' : 'Get my location'}
        </button>
        <label className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full bg-paper px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-200">
          <input type="checkbox" checked={keepOn} onChange={(e) => setKeepOn(e.target.checked)} className="h-5 w-5 accent-[#0a5c48]" data-testid="keep-updating" />
          Keep updating while this screen is open
        </label>
        {fix && <button type="button" onClick={onClear} className="min-h-12 px-2 text-sm font-semibold text-slate-600 underline">Forget saved location</button>}
      </div>
      <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-600"><Info size={14} className="mt-0.5 shrink-0" aria-hidden />
        Your location is read only when you ask, or while “Keep updating” is on and this screen is open. It stops when you leave this screen or switch apps. It is saved only on this device.
      </p>
    </section>
  )
}

/* ------------------------------------------------------------------ share */
function ShareCard({ fix, live, contacts, online, announce }) {
  const [picked, setPicked] = useState([])
  const [review, setReview] = useState(false)
  const [copied, setCopied] = useState(false)
  const message = useMemo(() => locationMessage(fix, { live }), [fix, live])
  const chosen = contacts.filter((c) => picked.includes(c.id))
  useEffect(() => { setPicked((p) => p.filter((id) => contacts.some((c) => c.id === id))) }, [contacts])
  useEffect(() => { setReview(false) }, [fix?.at, live])
  const copy = async () => {
    try { await navigator.clipboard.writeText(message); setCopied(true); announce('Message copied'); setTimeout(() => setCopied(false), 2000) } catch { /* clipboard blocked */ }
  }
  const shareSheet = async () => { try { await navigator.share({ title: 'My location', text: message }) } catch { /* cancelled */ } }
  return (
    <section className={card} aria-labelledby="sf-share" data-testid="safety-share">
      <h2 id="sf-share" className={h2}><Share2 size={20} className="text-brand-700" aria-hidden /> Share my location</h2>
      {!fix ? (
        <p className="mt-2 text-sm text-slate-600">Get your location first. Then pick who to send it to.</p>
      ) : (
        <>
          <fieldset className="mt-3">
            <legend className="text-sm font-semibold text-slate-800">Send to</legend>
            {contacts.length === 0
              ? <p className="mt-1 text-sm text-slate-600">No trusted contacts yet. Add them below, or share to any chat.</p>
              : (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {contacts.map((c) => {
                    const on = picked.includes(c.id)
                    return (
                      <li key={c.id}>
                        <label className={`inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 ${on ? 'bg-brand-700 text-gold-100 ring-brand-700 hc-dark-bg' : 'bg-paper text-slate-800 ring-slate-200'}`}>
                          <input type="checkbox" className="h-5 w-5 accent-[#0a5c48]" checked={on} data-testid={`pick-${c.id}`}
                            onChange={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : [...p, c.id]))} />
                          {c.name}
                        </label>
                      </li>
                    )
                  })}
                </ul>
              )}
          </fieldset>
          {!review ? (
            <button type="button" className={`${primary} mt-3`} onClick={() => setReview(true)} data-testid="review-share">
              <MessageCircle size={18} aria-hidden /> Review message{chosen.length ? ` for ${chosen.length}` : ''}
            </button>
          ) : (
            <div className="mt-3 rounded-2xl bg-paper p-3 ring-1 ring-slate-200" data-testid="share-review">
              <p className="text-sm font-semibold text-slate-800">This is exactly what will be sent:</p>
              <pre className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-white p-3 font-sans text-sm text-slate-900 ring-1 ring-slate-200 no-glass" data-testid="share-text">{message}</pre>
              {!online && <p className="mt-2 text-sm text-amber-950">You're offline: WhatsApp will send it when your phone is back online.</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {chosen.map((c) => (
                  <a key={c.id} href={whatsappLink(c.phone, message)} target="_blank" rel="noopener noreferrer" className={primary} data-testid={`wa-send-${c.id}`}
                    onClick={() => announce(`Opening WhatsApp for ${c.name}`)}>
                    <MessageCircle size={18} aria-hidden /> WhatsApp {c.name}
                  </a>
                ))}
                {!chosen.length && (
                  <a href={whatsappLink('', message)} target="_blank" rel="noopener noreferrer" className={primary} data-testid="wa-send-any">
                    <MessageCircle size={18} aria-hidden /> Choose a WhatsApp chat
                  </a>
                )}
                {canShareNatively() && <button type="button" onClick={shareSheet} className={secondary}><Share2 size={18} aria-hidden /> Other apps</button>}
                <button type="button" onClick={copy} className={secondary}>{copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}{copied ? 'Copied' : 'Copy'}</button>
                <button type="button" onClick={() => setReview(false)} className="min-h-12 px-3 text-sm font-semibold text-slate-600 underline">Cancel</button>
              </div>
            </div>
          )}
        </>
      )}
      <details className="mt-3 text-xs text-slate-600">
        <summary className="cursor-pointer font-semibold">What sharing can and can't do</summary>
        <ul className="mt-1 list-disc space-y-1 pl-4">
          <li>Each button opens WhatsApp with the message filled in. You press Send in WhatsApp; Yatra Pulse never sends messages for you. WhatsApp opens one chat at a time, so press each contact's button.</li>
          <li>The message holds one position with its time. It is not a live tracker. For live tracking, open the chat in WhatsApp and use Attach › Location › Share live location.</li>
          <li>Sending needs internet on your phone. Browsers can't read your location in the background, so “Keep updating” only works while this screen is open.</li>
        </ul>
      </details>
    </section>
  )
}

/* ------------------------------------------------------------------ contacts */
function ContactsCard({ contacts, announce }) {
  const [form, setForm] = useState({ name: '', phone: '', relation: '' })
  const [error, setError] = useState(null)
  const submit = (e) => {
    e.preventDefault()
    const r = addContact(form)
    if (!r.ok) { setError(r.error); return }
    setError(null); setForm({ name: '', phone: '', relation: '' }); announce(`${r.contact.name} saved`)
  }
  const input = 'min-h-12 w-full min-w-0 rounded-xl bg-white px-3 text-slate-900 ring-1 ring-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-600'
  return (
    <section className={card} aria-labelledby="sf-contacts" data-testid="safety-contacts">
      <h2 id="sf-contacts" className={h2}><UserPlus size={20} className="text-brand-700" aria-hidden /> Trusted contacts</h2>
      <p className="mt-1 text-sm text-slate-600">Saved on this device only. Up to {MAX_CONTACTS}.</p>
      {contacts.length > 0 && (
        <ul className="mt-3 space-y-2">
          {contacts.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-paper p-3 ring-1 ring-slate-200" data-testid="contact-row">
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-slate-900">{c.name}{c.relation ? <span className="font-normal text-slate-600"> · {c.relation}</span> : null}</span>
                <span className="block text-sm text-slate-600">{formatPhone(c.phone)}</span>
              </span>
              <a href={telHref(c.phone)} className={`${secondary} px-4`} aria-label={`Call ${c.name}`} data-testid={`call-${c.id}`}><Phone size={16} aria-hidden /> Call</a>
              <a href={whatsappLink(c.phone)} target="_blank" rel="noopener noreferrer" className={`${secondary} px-4`} aria-label={`WhatsApp ${c.name}`} data-testid={`wa-${c.id}`}><MessageCircle size={16} aria-hidden /> WhatsApp</a>
              <button type="button" onClick={() => { removeContact(c.id); announce(`${c.name} removed`) }} className="grid h-12 w-12 place-items-center rounded-full text-slate-600 hover:bg-rose-50 hover:text-rose-800" aria-label={`Remove ${c.name}`}><Trash2 size={18} aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="contact-form">
        <label className="min-w-0"><span className="sr-only">Name</span><input className={input} placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" /></label>
        <label className="min-w-0"><span className="sr-only">Phone number</span><input className={input} placeholder="Phone (e.g. 98765 43210)" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" /></label>
        <label className="min-w-0"><span className="sr-only">Relation (optional)</span><input className={input} placeholder="Relation (optional)" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} /></label>
        <button type="submit" className={primary}><UserPlus size={18} aria-hidden /> Save</button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-rose-800" data-testid="contact-error">{error}</p>}
    </section>
  )
}

/* ------------------------------------------------------------------ nearby services */
function NearbyCard({ fix, region, online }) {
  const [kind, setKind] = useState('police')
  const [state, setState] = useState({ status: 'idle' })
  const [useCentre, setUseCentre] = useState(false)
  const from = fix ? { lat: fix.lat, lng: fix.lng } : useCentre && region ? region.map.center : null
  const fromKey = from ? `${from.lat.toFixed(3)},${from.lng.toFixed(3)}` : null
  const load = useCallback(async () => {
    if (!from) return
    setState({ status: 'loading' })
    setState(await findNearby(from, { online }))
  }, [fromKey, online]) // eslint-disable-line react-hooks/exhaustive-deps -- a move of ~100 m or a change of connection reloads
  useEffect(() => { load() }, [load])

  const items = state.results?.[kind] || []
  const Icon = KIND_ICON[kind]
  return (
    <section className={card} aria-labelledby="sf-near" data-testid="safety-nearby">
      <h2 id="sf-near" className={h2}><Siren size={20} className="text-brand-700" aria-hidden /> Nearby emergency services</h2>
      {!from ? (
        <div className="mt-2 text-sm text-slate-600">
          <p>Get your location to see the nearest police, hospitals and fire stations.</p>
          {region && <button type="button" onClick={() => setUseCentre(true)} className={`${secondary} mt-2`} data-testid="use-centre">Search around {region.name} centre instead</button>}
        </div>
      ) : (
        <>
          {!fix && useCentre && <p className="mt-1 text-sm text-amber-950" data-testid="near-centre">Searching around the {region.name} centre, not your position. Distances are from there.</p>}
          <div role="group" aria-label="Type of service" className="no-scrollbar mt-3 flex gap-2 overflow-x-auto py-1">
            {KINDS.map((k) => {
              const I = KIND_ICON[k.id]
              const n = state.results?.[k.id]?.length
              return (
                <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}
                  className={`inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-semibold ring-1 ${kind === k.id ? 'bg-brand-700 text-gold-100 ring-brand-700 hc-dark-bg' : 'bg-paper text-slate-700 ring-slate-200 hover:ring-gold-400'}`}>
                  <I size={16} aria-hidden /> {k.label}{Number.isFinite(n) ? ` (${n})` : ''}
                </button>
              )
            })}
          </div>
          <div aria-live="polite">
            {state.status === 'loading' && <p className="mt-3 flex items-center gap-2 text-sm text-slate-600" role="status"><Loader2 size={16} className="animate-spin" aria-hidden /> Looking up OpenStreetMap…</p>}
            {state.status === 'unavailable' && (
              <div className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200" data-testid="near-unavailable">
                {state.reason === 'offline' ? 'No internet, and no saved list from earlier on this device.' : 'OpenStreetMap could not be reached just now.'} Call 112 in an emergency.
                {online && <button type="button" onClick={load} className="ml-2 inline-flex items-center gap-1 font-bold underline"><RefreshCw size={14} aria-hidden /> Try again</button>}
              </div>
            )}
            {state.saved && (
              <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-200" data-testid="near-saved">
                {state.reason === 'offline' ? 'No internet.' : 'OpenStreetMap could not be reached.'} Showing the list saved on this device at {clockText(state.at)}, {new Date(state.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}. Distances are from where you were then.
              </p>
            )}
            {(state.status === 'ok' || state.saved) && (
              items.length ? (
                <ul className="mt-3 space-y-2" data-testid="near-list">
                  {items.map((p) => {
                    const dir = directionsLinks(p, state.from)
                    return (
                      <li key={p.id} className="rounded-2xl bg-paper p-3 ring-1 ring-slate-200" data-testid="near-item">
                        <div className="flex items-start gap-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-800"><Icon size={18} aria-hidden /></span>
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-slate-900">{p.name || <span className="italic text-slate-600">Name not listed</span>}</p>
                            <p className="text-sm text-slate-600">{p.address || 'Address not listed'}</p>
                            <p className="text-sm text-slate-700"><span className="font-semibold">{distanceText(p.distance_m)}</span> away in a straight line{p.kind === 'hospital' && p.emergency === true ? ' · has an emergency department' : ''}</p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {p.phones.length
                                ? p.phones.map((ph) => <a key={ph} href={telHref(ph)} className={`${secondary} min-h-11 px-4 text-sm`}><Phone size={15} aria-hidden /> {ph}</a>)
                                : <span className="inline-flex min-h-11 items-center text-sm text-slate-600">Phone not listed</span>}
                              <a href={dir.google} target="_blank" rel="noopener noreferrer" className={`${primary} min-h-11 px-4 text-sm`} data-testid="near-directions"><Navigation size={15} aria-hidden /> Directions</a>
                              <a href={dir.osm} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 px-2 text-sm font-semibold text-brand-800 underline">OpenStreetMap route</a>
                            </div>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              ) : <p className="mt-3 text-sm text-slate-600" data-testid="near-empty">None mapped within 5 km in OpenStreetMap. Call 112 in an emergency.</p>
            )}
          </div>
          <p className="mt-3 text-xs text-slate-600">
            Data © <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>, via the Overpass API. Names, addresses and phone numbers appear only if mappers added them; check before relying on them. Opening hours are not shown.
          </p>
        </>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ screen */
export default function SafetyCenter() {
  const region = useRegion()
  const { announce } = useApp()
  const [online] = useOnline()
  const contacts = useContacts()
  const [fix, setFix] = useState(() => lastKnown())
  const [freshAt, setFreshAt] = useState(null) // time of a fix taken in this visit, while online
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)
  const [keepOn, setKeepOn] = useState(false)
  const stopRef = useRef(null)

  // Live only if the fix was taken in this visit, with internet, within the last 2 minutes.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])
  const live = Boolean(online && fix && freshAt === fix.at && now - fix.at < 120000)

  const took = useCallback((f) => { setFix(f); setFreshAt(f.at); setError(null); setStatus('ok'); setNow(Date.now()) }, [])

  const locate = useCallback(async () => {
    setStatus('locating'); setError(null)
    const r = await locateOnce()
    if (r.ok) { took(r.fix); announce('Location updated') } else { setStatus('error'); setError(r.code); announce(errorText(r.code)) }
  }, [took, announce])

  // "Keep updating": only while on, online, this screen open and the tab visible.
  useEffect(() => {
    const stop = () => { stopRef.current?.(); stopRef.current = null }
    const start = () => {
      if (stopRef.current || !keepOn || !online || document.visibilityState === 'hidden') return
      stopRef.current = watch(took, (code) => setError(code))
    }
    if (keepOn && online) start(); else stop()
    const vis = () => (document.visibilityState === 'hidden' ? stop() : start())
    document.addEventListener('visibilitychange', vis)
    return () => { document.removeEventListener('visibilitychange', vis); stop() }
  }, [keepOn, online, took])

  // Back online with "Keep updating" on: take a fresh fix straight away.
  const wasOnline = useRef(online)
  useEffect(() => {
    if (online && !wasOnline.current && keepOn) locate()
    wasOnline.current = online
  }, [online, keepOn, locate])

  const clear = () => { clearLastKnown(); setFix(null); setFreshAt(null); announce('Saved location forgotten') }

  return (
    <section aria-labelledby="safety-title" className="mx-auto max-w-5xl space-y-4 pb-28 lg:pb-0" data-testid="safety-center">
      <div id="safety-title">
        <SectionTitle icon={ShieldAlert} title="Travel Safety" subtitle={`Emergency help${region ? ` in ${region.name}` : ''}: numbers, your location, trusted contacts and nearby services.`} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Helplines state={region?.state} />
          <LocationCard fix={fix} live={live} status={status} error={error} keepOn={keepOn} setKeepOn={setKeepOn} onLocate={locate} online={online} onClear={clear} />
          <ShareCard fix={fix} live={live} contacts={contacts} online={online} announce={announce} />
        </div>
        <div className="min-w-0 space-y-4">
          <NearbyCard fix={fix} region={region} online={online} />
          <ContactsCard contacts={contacts} announce={announce} />
        </div>
      </div>
    </section>
  )
}
