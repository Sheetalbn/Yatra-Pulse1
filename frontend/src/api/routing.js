// Real routes and place search.
//
// Provider chain (first one that works wins):
//   Walking      → Geoapify Routing (mode=walk)        → OSRM foot (free)  → straight line
//   Wheelchair   → OpenRouteService (wheelchair)       → Geoapify walk     → OSRM foot → straight line
//   Auto/bus/cab → Geoapify Routing (mode=drive)       → OSRM driving      → straight line × 1.3
//   Search       → Geoapify Autocomplete (Puducherry)  → Nominatim (free)
//
// Credit savers:
//   • Every answer is cached in memory AND localStorage (routes 7 days, search 30 days),
//     keyed on coordinates rounded to ~10 m, so repeat taps cost nothing.
//   • Search is debounced in the UI, needs 3+ letters, and our own places answer first.
//   • Search is limited to the Puducherry rectangle.

import { GEOAPIFY_API_KEY, ORS_API_KEY } from '../config/env.js'
import { currentRegion, currentRegionId } from '../regions/current.js'
import { DEFAULT_REGION_ID } from '../regions/registry.js'
import { haversine, DETOUR_FACTOR, walkingMinutes } from '../utils/geo.js'
import { hasNeed } from '../utils/needs.js'

const GEO_ROUTE = 'https://api.geoapify.com/v1/routing'
const GEO_AUTOCOMPLETE = 'https://api.geoapify.com/v1/geocode/autocomplete'
const ORS = 'https://api.openrouteservice.org/v2/directions'
const OSRM_FOOT = 'https://routing.openstreetmap.de/routed-foot/route/v1/driving' // foot-only server
const OSRM_CAR = 'https://router.project-osrm.org/route/v1/driving'
const NOMINATIM = 'https://nominatim.openstreetmap.org/search'
// Search area: the current region's rectangle from its pack (Puducherry: 79.68–79.92 E, 11.8–12.06 N, as before).
const rect = () => currentRegion()?.map.search_rect || { west: 79.68, south: 11.8, east: 79.92, north: 12.06 }

const DAY = 86400000
const mem = new Map()

/* ---------------------------- persistent cache ---------------------------- */

function cacheGet(key) {
  if (mem.has(key)) return mem.get(key)
  try {
    const raw = localStorage.getItem(`yp:cache:${key}`)
    if (!raw) return null
    const { exp, value } = JSON.parse(raw)
    if (Date.now() > exp) {
      localStorage.removeItem(`yp:cache:${key}`)
      return null
    }
    mem.set(key, value)
    return value
  } catch {
    return null
  }
}

function cacheSet(key, value, ttlDays) {
  mem.set(key, value)
  try {
    localStorage.setItem(`yp:cache:${key}`, JSON.stringify({ exp: Date.now() + ttlDays * DAY, value }))
  } catch {
    // Storage full: drop old cached entries and carry on.
    try {
      Object.keys(localStorage).filter((k) => k.startsWith('yp:cache:')).slice(0, 50).forEach((k) => localStorage.removeItem(k))
    } catch { /* ignore */ }
  }
}

const pt = (p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}` // ≈ 10 m

async function getJson(url, opts = {}, timeoutMs = 9000) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(t)
  }
}

/** Shrink long route lines before caching (keeps every Nth point, always the ends). */
function thin(coords, max = 400) {
  if (coords.length <= max) return coords
  const step = Math.ceil(coords.length / max)
  return coords.filter((_, i) => i % step === 0 || i === coords.length - 1)
}

/* ------------------------------- providers ------------------------------- */

async function geoapifyRoute(from, to, mode) {
  if (!GEOAPIFY_API_KEY) throw new Error('no key')
  const params = new URLSearchParams({
    waypoints: `${from.lat},${from.lng}|${to.lat},${to.lng}`,
    mode,
    type: 'short', // shortest path, not the fastest
    details: 'instruction_details',
    apiKey: GEOAPIFY_API_KEY,
  })
  const data = await getJson(`${GEO_ROUTE}?${params}`)
  const f = data.features?.[0]
  if (!f) throw new Error('No route')
  const lines = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates.flat() : f.geometry.coordinates
  return {
    coords: thin(lines.map(([lng, lat]) => [lat, lng])),
    distance_m: Math.round(f.properties.distance),
    seconds: Math.round(f.properties.time || 0),
    steps: (f.properties.legs?.[0]?.steps || [])
      .map((s) => ({ text: s.instruction?.text || 'Continue', distance_m: Math.round(s.distance || 0) }))
      .filter((s, i, arr) => s.distance_m > 0 || i === arr.length - 1),
    provider: mode === 'walk' ? 'Geoapify · shortest walk' : 'Geoapify · shortest road',
  }
}

async function orsWheelchair(from, to) {
  if (!ORS_API_KEY) throw new Error('no key')
  const data = await getJson(`${ORS}/wheelchair/geojson`, {
    method: 'POST',
    headers: { Authorization: ORS_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ coordinates: [[from.lng, from.lat], [to.lng, to.lat]], instructions: true, preference: 'shortest' }),
  })
  const f = data.features?.[0]
  if (!f) throw new Error('No route')
  return {
    coords: thin(f.geometry.coordinates.map(([lng, lat]) => [lat, lng])),
    distance_m: Math.round(f.properties.summary.distance),
    seconds: Math.round(f.properties.summary.duration || 0),
    steps: (f.properties.segments?.[0]?.steps || []).map((s) => ({ text: s.instruction, distance_m: Math.round(s.distance) })),
    provider: 'OpenRouteService · wheelchair profile (advisory)',
  }
}

function osrmStepText(step) {
  const { type, modifier } = step.maneuver || {}
  const road = step.name ? ` onto ${step.name}` : ''
  const dir = modifier ? modifier.replace('slight ', 'slightly ') : ''
  switch (type) {
    case 'depart': return `Start${step.name ? ` on ${step.name}` : ''}`
    case 'arrive': return 'Arrive at your destination'
    case 'turn': case 'end of road': return `Turn ${dir}${road}`
    case 'roundabout': case 'rotary': return `Go round the roundabout${road}`
    case 'fork': return `Keep ${dir} at the fork${road}`
    default: return `Continue${dir && dir !== 'straight' ? ` ${dir}` : ''}${road}`
  }
}

async function osrmRoute(from, to, base, label) {
  const data = await getJson(`${base}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true&alternatives=true`)
  // shortest of the alternatives OSRM offers
  const r = [...(data.routes || [])].sort((a, b) => a.distance - b.distance)[0]
  if (data.code !== 'Ok' || !r) throw new Error('No route')
  return {
    coords: thin(r.geometry.coordinates.map(([lng, lat]) => [lat, lng])),
    distance_m: Math.round(r.distance),
    seconds: Math.round(r.duration),
    steps: (r.legs?.[0]?.steps || []).filter((s) => s.distance > 0 || s.maneuver?.type === 'arrive').map((s) => ({ text: osrmStepText(s), distance_m: Math.round(s.distance) })),
    provider: label,
  }
}

async function firstThatWorks(attempts) {
  for (const attempt of attempts) {
    try {
      return await attempt()
    } catch { /* try the next provider */ }
  }
  return null
}

/* -------------------------------- walking -------------------------------- */

/**
 * getWalkingRoute(from, to, profile)
 * → { coords:[[lat,lng]], distance_m, duration_min, steps:[{text, distance_m}], provider, approximate, note, cached }
 */
export async function getWalkingRoute(from, to, profile = []) {
  const wheel = hasNeed(profile, 'wheelchair')
  const key = `walk2:${wheel ? 'wc' : 'ft'}:${pt(from)}:${pt(to)}` // walk2 = shortest-route answers
  const hit = cacheGet(key)
  if (hit) return { ...hit, duration_min: walkingMinutes(hit.distance_m, profile), cached: true }

  const attempts = wheel
    ? [() => orsWheelchair(from, to), () => geoapifyRoute(from, to, 'walk'), () => osrmRoute(from, to, OSRM_FOOT, 'OSRM · walking')]
    : [() => geoapifyRoute(from, to, 'walk'), () => osrmRoute(from, to, OSRM_FOOT, 'OSRM · walking')]
  const r = await firstThatWorks(attempts)

  if (!r) {
    const d = Math.round(haversine(from, to) * DETOUR_FACTOR)
    return {
      coords: [[from.lat, from.lng], [to.lat, to.lng]], distance_m: d, duration_min: walkingMinutes(d, profile), steps: [],
      provider: 'Straight-line estimate', approximate: true,
      note: 'Could not reach the routing service. Showing an approximate straight line.',
    }
  }
  const route = {
    ...r,
    approximate: false,
    note: wheel && !r.provider.includes('wheelchair')
      ? 'Walking route. It may include steps. The wheelchair routing service did not answer.'
      : wheel ? 'Advisory route, not verified. It avoids steps where OpenStreetMap has data, but kerbs, slopes, surfaces and blocked paths are not checked.' : 'Advisory route, not checked on the ground.',
    advisory: true,
  }
  // Don't keep a non-step-free fallback for days: try the wheelchair service again next session.
  if (wheel && !r.provider.includes('wheelchair')) mem.set(key, route)
  else cacheSet(key, route, 7)
  return { ...route, duration_min: walkingMinutes(route.distance_m, profile), cached: false }
}

/* -------------------------------- driving -------------------------------- */

/** Road distance for an auto / bus / cab trip. → { km, minutes, coords, provider, approximate } */
export async function getDrivingDistance(from, to) {
  const key = `drive2:${pt(from)}:${pt(to)}`
  const hit = cacheGet(key)
  if (hit) return { ...hit, cached: true }

  const r = await firstThatWorks([() => geoapifyRoute(from, to, 'drive'), () => osrmRoute(from, to, OSRM_CAR, 'OSRM · road')])
  if (!r) {
    const km = Math.round(((haversine(from, to) * DETOUR_FACTOR) / 1000) * 10) / 10
    return { km, minutes: null, coords: null, provider: 'Straight-line estimate × 1.3', approximate: true }
  }
  const out = { km: Math.round((r.distance_m / 1000) * 10) / 10, minutes: Math.max(1, Math.round(r.seconds / 60)), coords: r.coords, provider: `${r.provider} distance`, approximate: false }
  cacheSet(key, out, 7)
  return out
}

/* --------------------------------- search -------------------------------- */

/** Search addresses / places inside the current region. → [{ id, name, detail, lat, lng, source }] */
export async function geocode(query, near) {
  const q = query.trim()
  if (q.length < 3) return []
  const RECT = rect()
  const rid = currentRegionId()
  // Puducherry keeps its old cache keys; other regions get their own so results never mix.
  const key = rid === DEFAULT_REGION_ID ? `geo:${q.toLowerCase()}` : `geo:${rid}:${q.toLowerCase()}`
  const hit = cacheGet(key)
  if (hit) return hit

  const out = await firstThatWorks([
    async () => {
      if (!GEOAPIFY_API_KEY) throw new Error('no key')
      const params = new URLSearchParams({
        text: q,
        filter: `rect:${RECT.west},${RECT.south},${RECT.east},${RECT.north}`,
        limit: '6',
        lang: 'en',
        format: 'json',
        apiKey: GEOAPIFY_API_KEY,
      })
      if (near) params.set('bias', `proximity:${near.lng},${near.lat}`)
      const data = await getJson(`${GEO_AUTOCOMPLETE}?${params}`, {}, 6000)
      return (data.results || []).map((d) => ({
        id: `geo-${d.place_id}`,
        name: d.name || d.address_line1 || d.formatted,
        detail: d.address_line2 || d.formatted,
        lat: d.lat,
        lng: d.lon,
        source: 'Geoapify',
      }))
    },
    async () => {
      const params = new URLSearchParams({ q, format: 'jsonv2', limit: '6', viewbox: `${RECT.west},${RECT.north},${RECT.east},${RECT.south}`, bounded: '1', countrycodes: 'in' })
      const data = await getJson(`${NOMINATIM}?${params}`, { headers: { Accept: 'application/json' } }, 7000)
      return data.map((d) => ({
        id: `osm-${d.osm_type}-${d.osm_id}`,
        name: d.name || d.display_name.split(',')[0],
        detail: d.display_name.split(',').slice(1, 3).join(',').trim(),
        lat: Number(d.lat),
        lng: Number(d.lon),
        source: 'OpenStreetMap',
      }))
    },
  ])
  if (out) cacheSet(key, out, 30)
  return out || []
}
