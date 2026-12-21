// Connection to the shared FastAPI backend, with a per-endpoint fallback to
// sample data for any API that is not ready yet.
//
// VITE_API_MODE
//   auto  (default) try the backend; if it is down, or an endpoint answers 404/405/501,
//         use the built-in sample data for THAT endpoint only, and say so in the UI.
//   live  backend only — errors are shown to the user (use to test the backend).
//   mock  never call the backend (offline demo).
//
// Every call records where its data came from (live / sample / error), which the
// "Data source" pill in the navbar shows, so sample data is never passed off as real.

import { API_URL, API_MODE, FEATURES } from '../config/env.js'
import { parseRetryAfter, noteRateLimit, waitText } from '../state/rateLimit.js'

const TIMEOUT_MS = 8000
const DOWN_RETRY_MS = 30000

export class ApiError extends Error {
  constructor(message, { status = 0, path = '', network = false, retryAfter = null } = {}) {
    super(message)
    this.status = status
    this.path = path
    this.network = network
    this.retryAfter = retryAfter // seconds, on a 429 answer
    this.rateLimited = status === 429
  }
}

/* ---------------------------- source tracking ---------------------------- */

const sources = new Map() // key → { state: 'live'|'sample'|'error', at, detail }
const listeners = new Set()
let backendDownUntil = 0
let lastHealth = { ok: null, checkedAt: 0, version: null }

let snapshot = null
function emit() {
  snapshot = null
  listeners.forEach((fn) => fn())
}

function mark(key, state, detail = '') {
  const prev = sources.get(key)
  if (prev && prev.state === state && prev.detail === detail) return
  sources.set(key, { state, detail, at: Date.now() })
  emit()
}

export function subscribeSources(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Stable snapshot for useSyncExternalStore. */
export function getSourceSnapshot() {
  if (!snapshot) {
    const entries = [...sources.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => a.key.localeCompare(b.key))
    const live = entries.filter((e) => e.state === 'live').length
    const sample = entries.filter((e) => e.state === 'sample').length
    const errors = entries.filter((e) => e.state === 'error').length
    const overall = API_MODE === 'mock' ? 'offline' : !entries.length ? 'connecting' : errors ? 'error' : sample && live ? 'mixed' : sample ? 'sample' : 'live'
    snapshot = { mode: API_MODE, apiUrl: API_URL, health: lastHealth, entries, live, sample, errors, overall }
  }
  return snapshot
}

/* --------------------------------- fetch --------------------------------- */

// Bearer token of a signed-in (non-sample) user, read straight from storage to avoid an import cycle with auth.js.
function authHeader() {
  try {
    const s = JSON.parse(localStorage.getItem('yp:auth') || 'null')
    return s?.kind === 'user' && !s.sample && s.token ? { Authorization: `Bearer ${s.token}` } : {}
  } catch {
    return {}
  }
}

export async function http(path, { method = 'GET', body, form, timeout = TIMEOUT_MS, idempotencyKey } = {}) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeout)
  let res
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      signal: ctrl.signal,
      headers: { ...(form ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' }), ...authHeader(), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
      body: form || (body !== undefined ? JSON.stringify(body) : undefined),
    })
  } catch (e) {
    throw new ApiError(e.name === 'AbortError' ? 'The server took too long to answer.' : 'Could not reach the server.', { path, network: true })
  } finally {
    clearTimeout(t)
  }
  if (!res.ok) {
    let detail = ''
    try {
      const j = await res.json()
      detail = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail ?? j)
    } catch { /* not JSON */ }
    if (res.status === 429 && FEATURES.rateLimitUi) {
      // Improvement 1: a calm message with the wait, instead of the server's text.
      const wait = parseRetryAfter(res.headers.get('Retry-After'))
      noteRateLimit(wait)
      throw new ApiError(`Lots of requests right now. Please try again in ${waitText(wait)}.`, { status: 429, path, retryAfter: wait })
    }
    throw new ApiError(detail || `Server error ${res.status}`, { status: res.status, path })
  }
  if (res.status === 204) return null
  try {
    return await res.json()
  } catch {
    throw new ApiError('The server sent an answer the app could not read.', { status: res.status, path })
  }
}

/** Quick check of GET /health (short timeout). */
export async function checkHealth() {
  if (API_MODE === 'mock') {
    lastHealth = { ok: false, checkedAt: Date.now(), version: null, mode: 'mock' }
    return lastHealth
  }
  try {
    const h = await http('/health', { timeout: 2500 })
    lastHealth = { ok: true, checkedAt: Date.now(), version: h?.version || null }
    backendDownUntil = 0
  } catch {
    lastHealth = { ok: false, checkedAt: Date.now(), version: null }
    backendDownUntil = Date.now() + DOWN_RETRY_MS
  }
  emit()
  return lastHealth
}

/** Forget a "backend is down" verdict and try again now. */
export async function retryBackend() {
  backendDownUntil = 0
  return checkHealth()
}

/* ------------------------------ the fallback ------------------------------ */

const NOT_READY = new Set([404, 405, 501])

/**
 * withFallback(key, live, sample)
 *  key    — name shown in the Data source panel, e.g. 'feed', 'price/check'
 *  live   — async () => data from the backend
 *  sample — async () => data from the built-in sample (or null if there is none)
 */
export async function withFallback(key, live, sample) {
  if (API_MODE === 'mock' || !live) {
    mark(key, 'sample', API_MODE === 'mock' ? 'Offline demo mode' : 'No backend endpoint yet')
    return sample()
  }
  if (API_MODE === 'auto' && Date.now() < backendDownUntil && sample) {
    mark(key, 'sample', 'Backend not reachable')
    return sample()
  }
  try {
    const data = await live()
    mark(key, 'live')
    return data
  } catch (e) {
    if (API_MODE === 'live' || !sample) {
      mark(key, 'error', e.message)
      throw e
    }
    if (e.network) {
      backendDownUntil = Date.now() + DOWN_RETRY_MS
      mark(key, 'sample', 'Backend not reachable')
    } else if (NOT_READY.has(e.status)) {
      mark(key, 'sample', `Endpoint not ready (${e.status})`)
    } else if (e.status >= 500) {
      // Server crashed: keep the app usable with sample data, but flag it clearly.
      mark(key, 'sample', `Backend error ${e.status}: ${e.message}`)
    } else if (e.status === 429) {
      // Rate limited: never swap in sample data silently; show the wait instead. With the friendly
      // 429 state on, the server is busy, not broken, so the "Server problem" pill is left alone.
      if (!FEATURES.rateLimitUi) mark(key, 'error', e.message)
      throw e
    } else {
      // 400/401/403/409/422…: the backend answered and refused — show that to the user.
      mark(key, 'error', e.message)
      throw e
    }
    return sample()
  }
}
