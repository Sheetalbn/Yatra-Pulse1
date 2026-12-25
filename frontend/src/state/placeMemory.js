// Two small device-only stores for places (Improvements plan §4.2, §4.3):
//  • recently viewed places with a copy of their accessibility facts, so they open offline;
//  • corrections a traveller suggests for a place (wrong name, address, pin, hours, duplicate).
import { useSyncExternalStore } from 'react'
import { enqueue } from './outbox.js'

const RECENT_KEY = 'yp:recent-places'
const FIX_KEY = 'yp:corrections'
const MAX_RECENT = 20

const load = (k) => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
const save = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage full or blocked */ }
}

let recent = load(RECENT_KEY)
let corrections = load(FIX_KEY)
const listeners = new Set()
const emit = () => listeners.forEach((fn) => fn())
const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const getRecent = () => recent
export const useRecentPlaces = () => useSyncExternalStore(subscribe, getRecent, getRecent)

/** Remember a place the traveller opened, with the facts as they were shown. */
export function rememberPlace(place, facts = []) {
  if (!place?.id) return
  const snap = {
    id: String(place.id),
    name: place.name,
    category: place.category,
    address: place.address || '',
    lat: place.lat,
    lng: place.lng,
    location_approx: Boolean(place.location_approx),
    facts: facts.map((f) => ({ key: f.key, label: f.label, value: f.value, status: f.status, observed_at: f.observed_at || null })),
    viewed_at: new Date().toISOString(),
  }
  recent = [snap, ...recent.filter((r) => r.id !== snap.id)].slice(0, MAX_RECENT)
  save(RECENT_KEY, recent)
  emit()
}

export function clearRecent() {
  recent = []
  try { localStorage.removeItem(RECENT_KEY) } catch { /* ignore */ }
  emit()
}

export const CORRECTION_FIELDS = {
  name: 'Name is wrong',
  address: 'Address is wrong',
  location: 'Pin is in the wrong place',
  hours: 'Opening hours are wrong',
  category: 'Wrong type of place',
  closed: 'Closed for good',
  duplicate: 'Same place listed twice',
}

export const getCorrections = () => corrections
export const useCorrections = () => useSyncExternalStore(subscribe, getCorrections, getCorrections)

const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `fix-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)

/** Suggest a correction. It never changes the place directly: a moderator reviews it. */
export function suggestCorrection({ placeId, placeName, field, value = '', note = '', reporterId = null }) {
  if (!placeId || !CORRECTION_FIELDS[field]) return null
  const value_ = String(value).trim().slice(0, 200)
  if (['name', 'address', 'hours', 'category', 'duplicate'].includes(field) && !value_) return null
  const fix = { id: uid(), place_id: String(placeId), place_name: placeName || null, field, value: value_, note: String(note).trim().slice(0, 280), reporter_id: reporterId, created_at: new Date().toISOString(), moderation: 'pending' }
  corrections = [...corrections, fix].slice(-200)
  save(FIX_KEY, corrections)
  emit()
  // Proposed endpoint (docs/API_CONTRACT.md): POST /places/{id}/corrections
  enqueue({ id: fix.id, path: `/places/${encodeURIComponent(placeId)}/corrections`, body: fix, label: `Correction: ${CORRECTION_FIELDS[field]} at ${placeName || placeId}` })
  return fix
}

export function clearCorrections() {
  corrections = []
  try { localStorage.removeItem(FIX_KEY) } catch { /* ignore */ }
  emit()
}
