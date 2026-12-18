// Route barriers reported by travellers (Improvements plan §4.1): steps, missing kerb ramps,
// blocked footpaths… Kept on this device and sent through the offline outbox.
// The few SAMPLE barriers below are made up for the demo and are labelled "Sample" in the app.
import { useSyncExternalStore } from 'react'
import { enqueue } from './outbox.js'
import { BARRIER_TYPES } from '../utils/routeRules.js'

const KEY = 'yp:route-barriers'
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString()

export const SAMPLE_BARRIERS = [
  { id: 'sample-b1', type: 'no_kerb_ramp', lat: 11.93345, lng: 79.83345, note: 'Crossing to the Promenade: high kerb, no ramp.', observed_at: daysAgo(6), sample: true },
  { id: 'sample-b2', type: 'blocked_footpath', lat: 11.9316, lng: 79.8331, note: 'Two-wheelers parked across the footpath in the evening.', observed_at: daysAgo(12), sample: true },
  { id: 'sample-b3', type: 'broken_surface', lat: 11.9352, lng: 79.8318, note: 'Loose paving stones for about 20 m.', observed_at: daysAgo(45), sample: true },
  { id: 'sample-b4', type: 'flooding', lat: 11.9304, lng: 79.8325, note: 'Water stands here after heavy rain.', observed_at: daysAgo(20), sample: true },
]

const load = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
let mine = load()
let all = [...SAMPLE_BARRIERS, ...mine]
const listeners = new Set()
const emit = () => {
  all = [...SAMPLE_BARRIERS, ...mine]
  listeners.forEach((fn) => fn())
}
const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export const getBarriers = () => all
export const useBarriers = () => useSyncExternalStore(subscribe, getBarriers, getBarriers)

const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `rb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
// ~11 m: enough to place a barrier on a street, not a precise trace of the reporter.
const round4 = (n) => Math.round(n * 1e4) / 1e4

/** Save one barrier report and queue it. Returns the saved barrier, or null if invalid. */
export function addBarrier({ type, lat, lng, note = '', reporterId = null }) {
  if (!BARRIER_TYPES[type] || !Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const b = { id: uid(), type, lat: round4(lat), lng: round4(lng), note: String(note).trim().slice(0, 280), observed_at: new Date().toISOString(), reporter_id: reporterId, moderation: 'pending' }
  mine = [...mine, b].slice(-300)
  try { localStorage.setItem(KEY, JSON.stringify(mine)) } catch { /* ignore */ }
  emit()
  // Proposed endpoint (docs/API_CONTRACT.md): POST /route-observations
  enqueue({ id: b.id, path: '/route-observations', body: b, label: `Route barrier: ${BARRIER_TYPES[type].label}` })
  return b
}

export function clearBarriers() {
  mine = []
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
  emit()
}
export const myBarriers = () => mine
