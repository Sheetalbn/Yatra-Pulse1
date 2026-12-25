// Location for the Safety screen.
// - Asks the browser for a position only when the user presses a button (the browser then asks permission).
// - "Keep updating" uses watchPosition only while the Safety screen is open and visible; it stops when the
//   screen closes or the tab is hidden. There is no background tracking: a web page can't do that, and we don't want to.
// - The last good fix (lat, lng, accuracy, time) is kept on this device only, so it can be shown as
//   "Last known location" when there is no internet or no GPS. It is never shown as live.

const KEY = 'yp:safety:last'

export function lastKnown() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    return v && Number.isFinite(v.lat) && Number.isFinite(v.lng) && Number.isFinite(v.at) ? v : null
  } catch { return null }
}

export function saveLastKnown(fix) {
  const v = { lat: +fix.lat, lng: +fix.lng, accuracy: Number.isFinite(+fix.accuracy) ? Math.round(+fix.accuracy) : null, at: +fix.at || Date.now() }
  try { localStorage.setItem(KEY, JSON.stringify(v)) } catch { /* private mode */ }
  return v
}

export function clearLastKnown() {
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
}

/** Why a position could not be read, in plain words. */
export function errorText(code) {
  return {
    unsupported: 'This browser can’t read your location.',
    denied: 'Location permission is off for this site. Turn it on in your browser’s site settings, then try again.',
    unavailable: 'Your device couldn’t get a GPS fix just now. Move to an open area or turn on location services, then try again.',
    timeout: 'Getting your location took too long. Try again, ideally near a window or outdoors.',
    insecure: 'Location only works on a secure (https) page.',
  }[code] || 'Your location couldn’t be read.'
}

const codeOf = (err) => ({ 1: 'denied', 2: 'unavailable', 3: 'timeout' }[err?.code] || 'unavailable')
const toFix = (pos) => ({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, at: pos.timestamp || Date.now() })

/** One fix. Resolves { ok: true, fix } (also saved as last known) or { ok: false, code }. */
export function locateOnce(geo = typeof navigator !== 'undefined' ? navigator.geolocation : null) {
  if (typeof window !== 'undefined' && window.isSecureContext === false) return Promise.resolve({ ok: false, code: 'insecure' })
  if (!geo) return Promise.resolve({ ok: false, code: 'unsupported' })
  return new Promise((resolve) => {
    geo.getCurrentPosition(
      (pos) => resolve({ ok: true, fix: saveLastKnown(toFix(pos)) }),
      (err) => resolve({ ok: false, code: codeOf(err) }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  })
}

/** Keeps updating while on. Returns stop(). Each fix is saved as last known. */
export function watch(onFix, onError, geo = typeof navigator !== 'undefined' ? navigator.geolocation : null) {
  if (!geo?.watchPosition) { onError?.('unsupported'); return () => {} }
  const id = geo.watchPosition(
    (pos) => onFix(saveLastKnown(toFix(pos))),
    (err) => onError?.(codeOf(err)),
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 },
  )
  return () => geo.clearWatch(id)
}

/** "just now", "4 min ago", "2 h ago", or the date. */
export function ageText(at, now = Date.now()) {
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export const clockText = (at) => new Date(at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
