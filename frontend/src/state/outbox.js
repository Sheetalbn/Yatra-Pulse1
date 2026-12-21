// Offline outbox (Improvements plan §8): submissions are saved on the device first, then sent
// when the backend can be reached. Every item keeps one idempotency key for all its retries, so
// a retry after a lost answer can never create a duplicate report on the server.
//
// Status of an item:
//   pending     waiting to be sent (offline, or the last try failed)
//   sent        the backend accepted it
//   device_only the backend has no endpoint for it yet (404/405/501): kept on this device, labelled
import { useSyncExternalStore } from 'react'
import { http } from '../api/http.js'
import { API_MODE, FEATURES } from '../config/env.js'

const KEY = 'yp:outbox'
const MAX_ITEMS = 200
const NOT_READY = new Set([404, 405, 501])

const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
let items = read()
const listeners = new Set()
function save(next) {
  items = next.slice(-MAX_ITEMS)
  try {
    localStorage.setItem(KEY, JSON.stringify(items))
  } catch { /* storage full or blocked: keep in memory */ }
  listeners.forEach((fn) => fn())
}
const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const getOutbox = () => items
export const useOutbox = () => useSyncExternalStore(subscribe, getOutbox, getOutbox)
export const pendingCount = (list = items) => list.filter((i) => i.status === 'pending').length

/** Improvement 1: an item the server asked us to hold (429 Retry-After) waits until next_try_at. */
export const isDue = (item, now = Date.now()) => !item.next_try_at || Date.parse(item.next_try_at) <= now

/** Add a submission. `id` is the idempotency key; adding the same id twice is ignored. */
export function enqueue({ id, path, body, label }) {
  if (items.some((i) => i.id === id)) return
  save([...items, { id, path, body, label: label || 'Report', status: 'pending', tries: 0, created_at: new Date().toISOString(), last_try_at: null, error: null }])
  flush()
}

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false
let flushing = null

/** Send every pending item once. Safe to call often. */
export function flush() {
  if (flushing) return flushing
  flushing = (async () => {
    for (const item of items.filter((i) => i.status === 'pending')) {
      if (!isOnline()) break
      if (FEATURES.rateLimitUi && !isDue(item)) continue
      if (API_MODE === 'mock') {
        update(item.id, { status: 'device_only', error: 'Offline demo mode: kept on this device.' })
        continue
      }
      try {
        await http(item.path, { method: 'POST', body: item.body, idempotencyKey: item.id, timeout: 8000 })
        update(item.id, { status: 'sent', tries: item.tries + 1, last_try_at: new Date().toISOString(), error: null })
      } catch (e) {
        if (NOT_READY.has(e.status)) update(item.id, { status: 'device_only', tries: item.tries + 1, last_try_at: new Date().toISOString(), error: 'The server cannot take this yet. Kept on this device.' })
        else if (FEATURES.rateLimitUi && e.status === 429) {
          // The server asked us to slow down: hold this and everything after it, then try again by itself.
          const wait = e.retryAfter || 30
          const at = new Date(Date.now() + wait * 1000).toISOString()
          for (const other of items.filter((i) => i.status === 'pending')) update(other.id, { next_try_at: at, ...(other.id === item.id ? { tries: item.tries + 1, last_try_at: new Date().toISOString(), error: 'The server is busy. Will retry by itself.' } : {}) })
          scheduleRetry(wait)
          break
        } else {
          update(item.id, { tries: item.tries + 1, last_try_at: new Date().toISOString(), error: e.network ? 'No connection. Will retry.' : e.message })
          if (e.network) break // no point trying the rest right now
        }
      }
    }
  })().finally(() => {
    flushing = null
  })
  return flushing
}

function update(id, patch) {
  save(items.map((i) => (i.id === id ? { ...i, ...patch } : i)))
}

/** Remove everything (used by "Delete my data"). */
export const clearOutbox = () => save([])

let retryTimer = null
function scheduleRetry(seconds) {
  if (typeof window === 'undefined') return
  clearTimeout(retryTimer)
  retryTimer = setTimeout(() => flush(), seconds * 1000 + 250)
}

// Retry when the connection comes back, and every 60 s while something is waiting.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => flush())
  setInterval(() => {
    if (pendingCount()) flush()
  }, 60000)
}
