// Friendly "slow down" state (improvement 1). When the backend answers 429, the app remembers until
// when it asked us to wait, shows one calm banner with a countdown, and holds the Try again buttons
// until then. Behind VITE_FEATURE_RATE_LIMIT_UI (default off); with the flag off nothing here runs.
import { useEffect, useState, useSyncExternalStore } from 'react'

export const MAX_WAIT_S = 3600

/**
 * Seconds to wait from a Retry-After header: a number of seconds or an HTTP date.
 * Missing or unreadable → `fallback`. Always 1…MAX_WAIT_S.
 */
export function parseRetryAfter(value, now = Date.now(), fallback = 30) {
  if (value == null || value === '') return fallback
  const s = String(value).trim()
  let secs
  if (/^\d+(\.\d+)?$/.test(s)) secs = Math.ceil(Number(s))
  else {
    const at = Date.parse(s)
    secs = Number.isFinite(at) ? Math.ceil((at - now) / 1000) : fallback
  }
  return Math.min(MAX_WAIT_S, Math.max(1, secs))
}

/** "45 seconds", "1 minute", "3 minutes" */
export function waitText(seconds) {
  const s = Math.max(0, Math.ceil(seconds))
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`
  const m = Math.ceil(s / 60)
  return `${m} minute${m === 1 ? '' : 's'}`
}

let until = 0
const listeners = new Set()
const emit = () => listeners.forEach((fn) => fn())

/** Remember a 429. The longest wait wins. */
export function noteRateLimit(seconds, now = Date.now()) {
  const next = now + seconds * 1000
  if (next > until) {
    until = next
    emit()
  }
}
export const rateLimitedUntil = () => until
export const clearRateLimit = () => {
  until = 0
  emit()
}

/** Seconds left (0 when free), updating every second while waiting. */
export function useRateLimitWait() {
  const u = useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn) }, rateLimitedUntil, rateLimitedUntil)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (u <= Date.now()) return undefined
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [u])
  return Math.max(0, Math.ceil((u - now) / 1000))
}
