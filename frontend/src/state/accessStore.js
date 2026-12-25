// The traveller's accessibility observations (confirm a fact / report a change) and their
// optional accessibility requirements. Both live on this device; observations are also sent
// to the backend through the offline outbox when the endpoint exists.
import { useSyncExternalStore } from 'react'
import { enqueue } from './outbox.js'
import { makeObservation, ACCESS_ATTRIBUTES, reportAllowed } from '../utils/accessFacts.js'

const OBS_KEY = 'yp:access-obs'
const REQ_KEY = 'yp:access-reqs'

function load(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null')
    return v ?? fallback
  } catch {
    return fallback
  }
}
function store(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch { /* ignore */ }
}

let observations = load(OBS_KEY, [])
let requirements = load(REQ_KEY, null) // null = never set; [] = chose none
const listeners = new Set()
const emit = () => listeners.forEach((fn) => fn())
const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const getObservations = () => observations
export const useObservations = () => useSyncExternalStore(subscribe, getObservations, getObservations)
export const getRequirements = () => requirements
export const useRequirements = () => useSyncExternalStore(subscribe, getRequirements, getRequirements)

/**
 * Save one observation and queue it for the backend. Returns { ok, obs } or { ok: false, reason }.
 * The photo itself stays on the device in this version (EXIF already stripped); only a flag is sent.
 */
export function addObservation({ placeId, placeName, attribute, value, kind, note, hasPhoto, detail, reporterId, currentValue }) {
  const allowed = reportAllowed(observations, { reporterId, placeId, attribute })
  if (!allowed.ok) return allowed
  const obs = makeObservation({ placeId, attribute, value, kind, note, hasPhoto, detail, reporterId, currentValue })
  observations = [...observations, { ...obs, place_name: placeName || null }].slice(-500)
  store(OBS_KEY, observations)
  emit()
  // Proposed endpoint (docs/API_CONTRACT.md): POST /places/{id}/accessibility-reports
  enqueue({
    id: obs.id,
    path: `/places/${encodeURIComponent(placeId)}/accessibility-reports`,
    body: obs,
    label: `${kind === 'confirm' ? 'Confirmed' : 'Reported change'}: ${ACCESS_ATTRIBUTES.find((a) => a.key === attribute)?.label} at ${placeName || placeId}`,
  })
  return { ok: true, obs }
}

/** Community reputation from useful contributions (plan §1.4). */
export function reputationFor(list, reporterId) {
  const mine = list.filter((o) => o.reporter_id === reporterId)
  const n = mine.length
  return { count: n, confirms: mine.filter((o) => o.kind === 'confirm').length, level: n >= 25 ? 'Trusted contributor' : n >= 5 ? 'Regular contributor' : n >= 1 ? 'New contributor' : 'No reports yet' }
}

const VALID = new Set(ACCESS_ATTRIBUTES.map((a) => a.key))
export function setRequirements(list) {
  requirements = Array.isArray(list) ? [...new Set(list.filter((k) => VALID.has(k)))] : null
  if (requirements === null) {
    try { localStorage.removeItem(REQ_KEY) } catch { /* ignore */ }
  } else store(REQ_KEY, requirements)
  emit()
}

/** "Delete my accessibility data": requirements and observations kept on this device. */
export function clearAccessData() {
  observations = []
  requirements = null
  try {
    localStorage.removeItem(OBS_KEY)
    localStorage.removeItem(REQ_KEY)
  } catch { /* ignore */ }
  emit()
}
