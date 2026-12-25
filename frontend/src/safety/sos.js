// Emergency keyword (SOS) for the Travel Safety screen (VITE_FEATURE_SOS_KEYWORD, default off).
// What it can and cannot do, honestly:
// - It listens for the person's own keyword with the browser's speech recognition, only while the Safety screen
//   is open and the phone is unlocked. Browsers do not allow listening in the background.
// - On the keyword (or the SOS button, or the typed keyword) it sounds a siren made in the browser (unless Silent
//   is on), reads GPS, and shows a big "Call 112" button and ready-to-send messages for trusted contacts.
// - It never contacts the police or anyone else by itself: a web page cannot place calls or send SMS/WhatsApp.
//   The person taps Call or Send. The screen says so.
// Settings stay on this device (localStorage).

const KEY = 'yp:safety:sos'
export const COUNTDOWN_S = 5
export const DEFAULTS = { keyword: '', silent: false }

export function sosSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return { ...DEFAULTS } }
}
export function saveSos(next) {
  const s = { ...sosSettings(), ...next }
  try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private mode: kept for this visit only */ }
  return s
}

/** Lower-case, accents and punctuation folded, single spaces. Works for any script (Tamil included). */
export const norm = (s) => String(s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()

const TOO_COMMON = new Set(['yes', 'no', 'ok', 'okay', 'hello', 'hi', 'hey', 'thanks', 'thank you', 'stop', 'go', 'the', 'and', 'what', 'wait'])

/** null when the keyword is fine, otherwise why not. */
export function keywordProblem(k) {
  const n = norm(k)
  if (n.length < 3) return 'Use at least 3 letters.'
  if (n.length > 40) return 'Keep it under 40 letters.'
  if (TOO_COMMON.has(n)) return 'That word comes up in everyday talk. Pick something less common.'
  return null
}

/** True when the spoken or typed text contains the keyword as whole words. */
export function heard(text, keyword) {
  const k = norm(keyword)
  return Boolean(k) && ` ${norm(text)} `.includes(` ${k} `)
}

/** The alert message for trusted contacts. Never claims the police were told. */
export function sosMessage({ name, phone, fix, live, now = Date.now() }) {
  const when = new Date(now).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  const who = name ? `${name} needs help` : 'I need help'
  const lines = [`EMERGENCY: ${who} now (${when}).`]
  if (phone) lines.push(`My number: ${phone}`)
  if (fix) {
    const at = new Date(fix.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    const acc = fix.accuracy > 0 ? `, about ${Math.round(fix.accuracy)} m` : ''
    lines.push(`${live ? 'My location' : 'My LAST KNOWN location'} (${at}${acc}): https://www.google.com/maps?q=${(+fix.lat).toFixed(6)},${(+fix.lng).toFixed(6)}`)
  } else {
    lines.push('My location: not available.')
  }
  lines.push('Please call me, and call 112 if you cannot reach me. Sent from Yatra Pulse.')
  return lines.join('\n')
}

export const smsLink = (phone, text) => `sms:${String(phone || '').replace(/[^\d+]/g, '')}?body=${encodeURIComponent(text)}`

/* ------------------------------------------------------------------ siren */
let audio = null
/** Call from a tap (arming, SOS button) so the browser allows sound later, when the keyword is heard. */
export function primeAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    audio = audio || new AC()
    if (audio.state === 'suspended') audio.resume()
    return audio
  } catch { return null }
}

/** A two-tone wailing siren at full volume, plus vibration. Returns stop(). */
export function startSiren() {
  const ctx = primeAudio()
  let timer = null
  let osc = null
  try { navigator.vibrate?.(Array.from({ length: 30 }, (_, i) => (i % 2 ? 250 : 700))) } catch { /* no vibration */ }
  if (ctx) {
    osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    gain.gain.value = 0.9
    osc.connect(gain).connect(ctx.destination)
    let up = true
    const sweep = () => {
      const t = ctx.currentTime
      osc.frequency.cancelScheduledValues(t)
      osc.frequency.setValueAtTime(up ? 650 : 1350, t)
      osc.frequency.linearRampToValueAtTime(up ? 1350 : 650, t + 0.45)
      up = !up
    }
    sweep()
    osc.start()
    timer = setInterval(sweep, 450)
  }
  return () => {
    clearInterval(timer)
    try { osc?.stop() } catch { /* already stopped */ }
    try { navigator.vibrate?.(0) } catch { /* no vibration */ }
  }
}

/* ------------------------------------------------------------------ listening */
const Recognition = () => (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)) || null
export const speechSupported = () => Boolean(Recognition())

/**
 * Listens until stop() for the keyword. Restarts after the browser's own pauses (it stops after silence).
 * onState: 'listening' | 'denied' | 'unsupported' | 'error'. Returns stop().
 */
export function listenFor(keyword, onHit, onState = () => {}) {
  const R = Recognition()
  if (!R) { onState('unsupported'); return () => {} }
  let on = true
  let rec = null
  const begin = () => {
    if (!on) return
    rec = new R()
    rec.lang = 'en-IN'
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (heard(e.results[i][0]?.transcript, keyword)) { onHit(); return }
      }
    }
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { on = false; onState('denied') } else if (e.error !== 'no-speech' && e.error !== 'aborted') onState('error')
    }
    rec.onend = () => { if (on) setTimeout(begin, 300) }
    try { rec.start(); onState('listening') } catch { setTimeout(begin, 1000) }
  }
  begin()
  return () => { on = false; try { rec?.abort() } catch { /* already stopped */ } }
}

/** Keeps the screen on while listening, where the browser allows it. Returns release(). */
export async function keepScreenOn() {
  try {
    const lock = await navigator.wakeLock?.request('screen')
    return () => { try { lock?.release() } catch { /* released */ } }
  } catch { return () => {} }
}
