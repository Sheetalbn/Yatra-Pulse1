// Emergency keyword (SOS) card and alert screen for Travel Safety (VITE_FEATURE_SOS_KEYWORD, default off).
// The person sets a keyword; while this screen is open and "Listen" is on, saying it (or typing it, or pressing SOS)
// starts a 5-second countdown with Cancel, then: siren (unless Silent), GPS, a big Call 112 button and
// ready-to-send WhatsApp / SMS messages with their number from Profile and their location.
// It never claims the police or contacts were told: the person taps Call or Send.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Siren, Mic, MicOff, Phone, MessageCircle, MessageSquare, X, Volume2, VolumeX, Loader2, Info, Share2 } from 'lucide-react'
import { useSession } from '../api/auth.js'
import { useApp } from '../state/AppContext.jsx'
import { useReducedMotionPref } from '../state/a11yPrefs.js'
import { locateOnce, lastKnown } from '../safety/location.js'
import { whatsappLink, canShareNatively } from '../safety/share.js'
import { formatPhone } from '../safety/contacts.js'
import {
  sosSettings, saveSos, keywordProblem, heard, sosMessage, smsLink, primeAudio, startSiren,
  speechSupported, listenFor, keepScreenOn, COUNTDOWN_S,
} from '../safety/sos.js'

const card = 'card-surface rounded-3xl bg-white p-4 ring-1 ring-slate-200 sm:p-5'
const btn = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 font-bold transition disabled:cursor-not-allowed disabled:opacity-60'

export default function SosPanel({ contacts }) {
  const session = useSession()
  const { setActiveTab, announce } = useApp()
  const user = session?.kind === 'user' ? session.user : null
  const [s, setS] = useState(() => sosSettings())
  const [draft, setDraft] = useState(s.keyword)
  const [msg, setMsg] = useState(null)
  const [listen, setListen] = useState(false)
  const [mic, setMic] = useState('off') // off | listening | denied | unsupported | error
  const [typed, setTyped] = useState('')
  const [alert, setAlert] = useState(null) // { source }

  const trigger = useCallback((source) => setAlert((a) => a || { source }), [])

  // Listening only while on, this screen open and the tab visible.
  useEffect(() => {
    if (!listen || !s.keyword || alert) return undefined
    let stop = () => {}
    let release = () => {}
    const start = () => { stop(); stop = listenFor(s.keyword, () => trigger('voice'), setMic) }
    const vis = () => (document.visibilityState === 'hidden' ? (stop(), setMic('off')) : start())
    start()
    keepScreenOn().then((r) => { release = r })
    document.addEventListener('visibilitychange', vis)
    return () => { document.removeEventListener('visibilitychange', vis); stop(); release(); setMic('off') }
  }, [listen, s.keyword, alert, trigger])

  const save = (e) => {
    e.preventDefault()
    const p = keywordProblem(draft)
    if (p) { setMsg({ err: true, text: p }); return }
    setS(saveSos({ keyword: draft.trim() })); setMsg({ text: 'Keyword saved on this device.' }); announce('Emergency keyword saved')
  }
  const toggleListen = () => {
    if (!s.keyword) { setMsg({ err: true, text: 'Save a keyword first.' }); return }
    if (!speechSupported()) { setMic('unsupported'); return }
    primeAudio() // this tap lets the siren play later
    setListen((v) => !v)
  }
  const onTyped = (v) => { setTyped(v); if (s.keyword && heard(v, s.keyword)) { setTyped(''); primeAudio(); trigger('typed') } }

  const micText = {
    listening: `Listening for “${s.keyword}”. Keep this screen open.`,
    denied: 'Microphone is blocked for this site. Allow it in your browser settings, or use the SOS button.',
    unsupported: "This browser can't listen for a keyword. Use the SOS button or type the keyword below.",
    error: 'Listening stopped for a moment. Trying again…',
    off: null,
  }[mic]

  return (
    <section className={card} aria-labelledby="sf-sos" data-testid="safety-sos">
      <h2 id="sf-sos" className="flex items-center gap-2 text-lg font-bold text-slate-900"><Siren size={20} className="text-rose-700" aria-hidden /> Emergency keyword</h2>
      <p className="mt-1 text-sm text-slate-600">Say your keyword and the siren sounds, your location is read, and a Call 112 button and messages for your contacts appear.</p>

      <button type="button" onClick={() => { primeAudio(); trigger('button') }} data-testid="sos-button"
        className="mt-3 flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-rose-700 text-xl font-black tracking-wide text-white shadow-lg hover:bg-rose-800">
        <Siren size={26} aria-hidden /> SOS
      </button>

      <form onSubmit={save} className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm font-semibold text-slate-800">Your keyword
          <input value={draft} onChange={(e) => setDraft(e.target.value)} data-testid="sos-keyword" maxLength={40} autoComplete="off"
            placeholder="A word or phrase you won't say by accident" className="mt-1 min-h-12 w-full rounded-2xl border border-slate-300 bg-white px-3 text-base" />
        </label>
        <button type="submit" className={`${btn} bg-brand-800 text-gold-100 hover:bg-brand-700`}>Save</button>
      </form>
      {msg && <p className={`mt-2 text-sm ${msg.err ? 'text-rose-700' : 'text-emerald-800'}`} role="status">{msg.text}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={toggleListen} aria-pressed={listen} data-testid="sos-listen"
          className={`${btn} ${listen ? 'bg-rose-100 text-rose-900 ring-1 ring-rose-300' : 'bg-paper text-brand-900 ring-1 ring-slate-200'}`}>
          {listen ? <Mic size={18} aria-hidden /> : <MicOff size={18} aria-hidden />} {listen ? 'Listening: on' : 'Start listening'}
        </button>
        <label className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full bg-paper px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-200">
          <input type="checkbox" checked={s.silent} onChange={(e) => setS(saveSos({ silent: e.target.checked }))} className="h-5 w-5 accent-[#0a5c48]" data-testid="sos-silent" />
          Silent (no siren)
        </label>
      </div>
      {micText && <p className="mt-2 text-sm text-slate-700" role="status" data-testid="sos-mic">{micText}</p>}

      <label className="mt-3 block text-sm font-semibold text-slate-800">Can&apos;t speak? Type the keyword
        <input value={typed} onChange={(e) => onTyped(e.target.value)} data-testid="sos-typed" autoComplete="off"
          className="mt-1 min-h-12 w-full rounded-2xl border border-slate-300 bg-white px-3 text-base" />
      </label>

      <p className="mt-3 rounded-2xl bg-slate-50 p-3 text-sm text-slate-700" data-testid="sos-details">
        In the alert: {user?.name || 'your name'} · {user?.phone ? formatPhone(user.phone) : <span className="font-semibold text-rose-700">mobile number missing</span>} · your GPS location.
        {!user?.phone && <> <button type="button" onClick={() => setActiveTab('profile')} className="font-semibold text-brand-800 underline">Add your number in Profile</button></>}
      </p>
      <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-600"><Info size={14} className="mt-0.5 shrink-0" aria-hidden />
        Works only while this screen is open and the phone is unlocked. Your browser&apos;s speech service hears audio while listening (Chrome sends it to Google to turn into text). Nothing is sent to the police or your contacts until you tap Call or Send.
      </p>

      {alert && <SosAlert contacts={contacts} user={user} silent={s.silent} onEnd={() => { setAlert(null); announce('Alert ended') }} />}
    </section>
  )
}

function SosAlert({ contacts, user, silent, onEnd }) {
  const reduced = useReducedMotionPref()
  const [left, setLeft] = useState(COUNTDOWN_S)
  const [sirenOn, setSirenOn] = useState(!silent)
  const [loc, setLoc] = useState({ status: 'idle' }) // idle | locating | ok | failed
  const active = left <= 0
  const callRef = useRef(null)

  useEffect(() => {
    if (active) return undefined
    const t = setTimeout(() => setLeft((n) => n - 1), 1000)
    return () => clearTimeout(t)
  }, [left, active])

  // Siren while active and on.
  useEffect(() => {
    if (!active || !sirenOn) return undefined
    return startSiren()
  }, [active, sirenOn])

  // GPS as soon as the alert goes live; last known location if a fresh fix can't be had.
  useEffect(() => {
    if (!active) return
    callRef.current?.focus()
    setLoc({ status: 'locating' })
    locateOnce().then((r) => setLoc(r.ok ? { status: 'ok', fix: r.fix, live: true } : { status: 'failed', fix: lastKnown(), live: false, code: r.code }))
  }, [active])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !active) onEnd() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, onEnd])

  const text = sosMessage({ name: user?.name, phone: user?.phone ? formatPhone(user.phone) : null, fix: loc.fix, live: loc.live })

  return createPortal(
    <div className={`fixed inset-0 z-[95] overflow-y-auto bg-rose-800 text-white ${active && !reduced ? 'yp-sos-flash' : ''}`}
      role="alertdialog" aria-modal="true" aria-labelledby="sos-h" data-testid="sos-alert">
      <div className="mx-auto flex min-h-full max-w-lg flex-col gap-4 p-5 pt-[calc(env(safe-area-inset-top)+20px)]">
        {!active ? (
          <>
            <h2 id="sos-h" className="text-3xl font-black">Emergency alert in {left}</h2>
            <p className="text-lg text-white/90">Siren, location and the Call 112 button start when the count reaches 0.</p>
            <button type="button" onClick={onEnd} data-testid="sos-cancel" autoFocus
              className="mt-4 min-h-20 rounded-3xl bg-white text-2xl font-black text-rose-800">Cancel</button>
          </>
        ) : (
          <>
            <h2 id="sos-h" className="text-3xl font-black">Emergency</h2>
            <p className="rounded-2xl bg-black/25 p-3 text-base font-semibold" data-testid="sos-not-sent">Police have not been contacted yet. Tap Call 112.</p>
            <a ref={callRef} href="tel:112" data-testid="sos-call"
              className="flex min-h-24 items-center justify-center gap-3 rounded-3xl bg-white text-4xl font-black text-rose-800 shadow-2xl">
              <Phone size={36} aria-hidden /> Call 112
            </a>

            <section className="rounded-2xl bg-black/20 p-4" aria-label="Your location" data-testid="sos-location">
              {loc.status === 'locating' && <p className="flex items-center gap-2"><Loader2 size={18} className="animate-spin" aria-hidden /> Getting your location…</p>}
              {loc.status === 'ok' && <p>Location found{loc.fix.accuracy > 0 ? `: accurate to about ${Math.round(loc.fix.accuracy)} m` : ''}. It is in the messages below.</p>}
              {loc.status === 'failed' && <p>{loc.fix ? 'Current location not available. Messages use your last known location and say so.' : 'Location not available. Messages say so; tell the person where you are.'}</p>}
            </section>

            <section aria-label="Message your contacts">
              <h3 className="text-lg font-bold">Send to your contacts</h3>
              {contacts.length ? (
                <ul className="mt-2 space-y-2" data-testid="sos-contacts">
                  {contacts.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-white/10 p-3">
                      <span className="min-w-0 flex-1 font-semibold">{c.name}</span>
                      <a href={whatsappLink(c.phone, text)} target="_blank" rel="noopener noreferrer" className={`${btn} min-h-11 bg-white px-4 text-rose-800`}><MessageCircle size={16} aria-hidden /> WhatsApp</a>
                      <a href={smsLink(c.phone, text)} className={`${btn} min-h-11 bg-white/90 px-4 text-rose-800`}><MessageSquare size={16} aria-hidden /> SMS</a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-white/85">No trusted contacts saved. Add them on the Travel Safety screen.</p>
              )}
              {canShareNatively() && (
                <button type="button" onClick={() => navigator.share({ text }).catch(() => {})} className={`${btn} mt-2 bg-white/15 ring-1 ring-white/40`}><Share2 size={16} aria-hidden /> Share with any app</button>
              )}
              <details className="mt-2 text-sm text-white/85"><summary className="cursor-pointer">See the message</summary><pre className="mt-1 whitespace-pre-wrap font-sans" data-testid="sos-message">{text}</pre></details>
            </section>

            <div className="mt-auto flex flex-wrap gap-2 pb-6">
              <button type="button" onClick={() => setSirenOn((v) => !v)} aria-pressed={sirenOn} data-testid="sos-siren" className={`${btn} bg-white/15 ring-1 ring-white/40`}>
                {sirenOn ? <VolumeX size={18} aria-hidden /> : <Volume2 size={18} aria-hidden />} {sirenOn ? 'Stop siren' : 'Siren on'}
              </button>
              <button type="button" onClick={onEnd} data-testid="sos-end" className={`${btn} bg-white/15 ring-1 ring-white/40`}><X size={18} aria-hidden /> I&apos;m safe, end alert</button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
