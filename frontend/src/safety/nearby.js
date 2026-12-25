// Nearby emergency services for the Safety screen, from OpenStreetMap (the same open map data the app's maps use),
// read through the public Overpass API. Only what OpenStreetMap holds is shown: a missing name, address or phone
// number stays missing ("not listed"); nothing is invented. Distances are straight-line from the given position.
// The last answer is kept on this device with its time, so it can still be shown (and labelled as saved) offline.
import { haversine } from '../utils/geo.js'

export const KINDS = [
  { id: 'police', label: 'Police', tags: ['amenity=police'] },
  { id: 'hospital', label: 'Hospitals & clinics', tags: ['amenity=hospital', 'amenity=clinic', 'healthcare=hospital'] },
  { id: 'fire', label: 'Fire stations', tags: ['amenity=fire_station'] },
  { id: 'pharmacy', label: 'Pharmacies', tags: ['amenity=pharmacy'] },
]
export const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']
const CACHE_KEY = 'yp:safety:nearby'
export const RADIUS_M = 5000
const PER_KIND = 8

export function overpassQuery({ lat, lng }, radius = RADIUS_M) {
  const parts = KINDS.flatMap((k) => k.tags).map((t) => {
    const [key, val] = t.split('=')
    return `nwr(around:${radius},${(+lat).toFixed(5)},${(+lng).toFixed(5)})["${key}"="${val}"];`
  })
  return `[out:json][timeout:25];(${parts.join('')});out center tags;`
}

const kindOf = (t = {}) =>
  t.amenity === 'police' ? 'police'
    : t.amenity === 'fire_station' ? 'fire'
      : t.amenity === 'pharmacy' ? 'pharmacy'
        : (t.amenity === 'hospital' || t.amenity === 'clinic' || t.healthcare === 'hospital') ? 'hospital' : null

/** Address only from the element's own addr:* tags. */
export function addressOf(t = {}) {
  if (t['addr:full']) return t['addr:full']
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ')
  const parts = [street, t['addr:suburb'] || t['addr:neighbourhood'], t['addr:city'] || t['addr:district'], t['addr:postcode']].filter(Boolean)
  return parts.length ? parts.join(', ') : null
}

/** Phone only from the element's own tags; several numbers are split. */
export function phonesOf(t = {}) {
  const raw = t.phone || t['contact:phone'] || t['emergency:phone'] || t['contact:mobile'] || ''
  return raw.split(/[;,/]/).map((s) => s.trim()).filter((s) => s.replace(/\D/g, '').length >= 3).slice(0, 2)
}

/** Overpass JSON → { police: [...], hospital: [...], ... } sorted by distance, nearest PER_KIND each. */
export function parseNearby(json, from) {
  const out = Object.fromEntries(KINDS.map((k) => [k.id, []]))
  const seen = new Set()
  for (const e of json?.elements || []) {
    const t = e.tags || {}
    const kind = kindOf(t)
    const lat = e.lat ?? e.center?.lat
    const lng = e.lon ?? e.center?.lon
    if (!kind || !Number.isFinite(lat) || !Number.isFinite(lng)) continue
    const id = `${e.type}/${e.id}`
    if (seen.has(id)) continue
    seen.add(id)
    out[kind].push({
      id, kind, lat, lng,
      name: t.name || t['name:en'] || null,
      address: addressOf(t),
      phones: phonesOf(t),
      emergency: t.emergency === 'yes' ? true : t.emergency === 'no' ? false : null,
      distance_m: Math.round(haversine(from, { lat, lng })),
      source_url: `https://www.openstreetmap.org/${id}`,
    })
  }
  for (const k of Object.keys(out)) out[k] = out[k].sort((a, b) => a.distance_m - b.distance_m).slice(0, PER_KIND)
  return out
}

export function savedNearby() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') } catch { return null }
}

/**
 * → { status: 'ok', results, at, from, saved: false } | { status: 'saved', ...last answer, saved: true } |
 *   { status: 'unavailable', reason }
 * fetchImpl is injectable for tests.
 */
export async function findNearby(from, { fetchImpl = typeof fetch !== 'undefined' ? fetch : null, online = typeof navigator === 'undefined' || navigator.onLine !== false } = {}) {
  const fallback = (reason) => {
    const s = savedNearby()
    return s ? { ...s, status: 'saved', saved: true, reason } : { status: 'unavailable', reason }
  }
  if (!from) return { status: 'unavailable', reason: 'no-location' }
  if (!online || !fetchImpl) return fallback('offline')
  const body = new URLSearchParams({ data: overpassQuery(from) })
  for (const url of ENDPOINTS) {
    try {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null
      const timer = ctl ? setTimeout(() => ctl.abort(), 30000) : null
      const r = await fetchImpl(url, { method: 'POST', body, signal: ctl?.signal, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
      if (timer) clearTimeout(timer)
      if (!r.ok) continue
      const results = parseNearby(await r.json(), from)
      const answer = { status: 'ok', results, at: Date.now(), from: { lat: from.lat, lng: from.lng }, saved: false }
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(answer)) } catch { /* private mode */ }
      return answer
    } catch { /* try the next mirror */ }
  }
  return fallback('source-down')
}

export const distanceText = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`)
