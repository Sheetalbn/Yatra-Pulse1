// The ONLY module that touches data. Components call these async functions.
// Each function asks the FastAPI backend first and falls back to the built-in
// sample data (seed + localStorage) only for endpoints that are not ready or
// when the server is unreachable — see api/http.js and docs/API_CONTRACT.md.
import { FEATURES } from '../config/env.js'
import { enqueue } from '../state/outbox.js'
import { http, withFallback } from './http.js'
import * as N from './normalize.js'
import { toNeeds } from '../utils/needs.js'
// Bundled data now comes per region (src/regions/data.js); Puducherry's files are unchanged.
import { regionData, allRegionPlaces } from '../regions/data.js'
import { isPlannedRegion, currentRegionId } from '../regions/current.js'
import { DEFAULT_REGION_ID } from '../regions/registry.js'
import { buildFeed } from '../utils/feedRules.js'
import { haversine } from '../utils/geo.js'
import { rankFacilities } from '../utils/mobilityRules.js'
import { evaluateFairPrice, explainBill as explainBillRule } from '../utils/priceRules.js'
import { dedupePlaces, findPlace } from '../utils/placeIdentity.js'
import { firstRoute, scanReceipt, withMenuPrices, popularDishBenchmarks, menuBenchmark, menuBenchmarksForLines, teamRestaurants, teamEateries, bundledRestaurants, bundledEateries } from './team.js'
import { applyReportsToFacilities, applyReportsToPlaces, summarizeReports, reportStatusFor, verifyProgress, DEFAULT_REPORTER_TRUST } from '../utils/trustRules.js'
import { getWalkingRoute, getDrivingDistance, geocode } from './routing.js'
import { compareRideApps } from '../utils/tripRules.js'

/* ---------------- localStorage helpers (prefix yp:, always try/catch) ---------------- */

export const LS = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(`yp:${key}`)
      return v == null ? fallback : JSON.parse(v)
    } catch {
      return fallback
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`yp:${key}`, JSON.stringify(value))
      return true
    } catch {
      return false
    }
  },
}

const todayKey = () => new Date().toISOString().slice(0, 10)
const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms))
const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`)

/* ---------------- internal demo state ---------------- */

const getReports = () => LS.get('reports', [])
const getExposureCounts = () => LS.get(`exposure:${todayKey()}`, {})
const demoFacilities = () => applyReportsToFacilities(regionData().facilities, getReports())
const demoPlaces = () => applyReportsToPlaces(regionData().places, getReports())
// A region without surveyed data (a planned pack) never asks the backend, whose data is Puducherry's:
// its screens show "Not surveyed" / "Not known" instead. Puducherry is never affected by this.
const planned = () => isPlannedRegion()
// Any region other than Puducherry uses only its own bundled data (the backend's data is Puducherry's).
const otherRegion = () => currentRegionId() !== DEFAULT_REGION_ID

/* ================================ PLACES ================================ */

export async function getDiscoveryFeed({ mode = 'popular', budgetMax = 3000, categories = ['all'], radiusKm = null, userLocation } = {}) {
  if (planned()) return []
  const opts = { mode, budgetMax, categories, radiusKm, userLocation }
  if (otherRegion()) return buildFeed(demoPlaces(), opts, getExposureCounts())
  return withFallback(
    'feed',
    async () => {
      const q = new URLSearchParams({ mode, budget_max: budgetMax, categories: categories.join(','), radius_km: radiusKm ?? '', lat: userLocation?.lat ?? '', lng: userLocation?.lng ?? '' })
      try {
        return N.asArray(await http(`/feed?${q}`)).map((p) => ({ ...N.place(p), distance_m: p.distance_m ?? null }))
      } catch (e) {
        // /feed not built yet but /places is: rank the backend's places with our own rules.
        if (![404, 405, 501].includes(e.status)) throw e
        const places = N.asArray(await http('/places')).map(N.place)
        return buildFeed(places, opts, getExposureCounts())
      }
    },
    async () => {
      await delay()
      return buildFeed(demoPlaces(), opts, getExposureCounts())
    },
  )
}

/** Count a view of a capped hidden gem (exposure cap, 6c). */
export async function recordView(placeId) {
  // The calm-limit counter is also kept locally so it works without the backend.
  withFallback('views', () => http('/views', { method: 'POST', body: { place_id: placeId } }), async () => null).catch(() => null)
  const key = `exposure:${todayKey()}`
  const counts = LS.get(key, {})
  counts[placeId] = (counts[placeId] || 0) + 1
  LS.set(key, counts)
  return counts[placeId]
}

export async function recordSwipe(placeId, dir) {
  const entry = { placeId, dir, at: new Date().toISOString() }
  // Fire-and-forget: a failed swipe log must never block swiping.
  withFallback('swipes', () => http('/swipes', { method: 'POST', body: { place_id: placeId, dir, at: entry.at } }), async () => null).catch(() => null)
  const swipes = LS.get('swipes', [])
  swipes.push(entry)
  LS.set('swipes', swipes.slice(-500))
  return { ok: true }
}

export function loadSavedIds() {
  return LS.get('saved', [])
}
export function persistSavedIds(ids) {
  return LS.set('saved', ids)
}

export async function getSavedPlaces(ids = loadSavedIds()) {
  if (!ids.length) return []
  const order = (list) => [...new Map(ids.map((id) => findPlace(list, id)).filter(Boolean).map((p) => [p.id, p])).values()]
  return withFallback(
    'places',
    async () => order(N.asArray(await http(`/places?ids=${encodeURIComponent(ids.join(','))}`)).map(N.place)),
    // Offline or no backend: the bundled places AND bundled restaurants, so every saved stop still opens.
    async () => order(dedupePlaces(withRestaurants(applyReportsToPlaces(allRegionPlaces(), getReports()), bundledEateries))),
  )
}

export async function getPlace(id) {
  if (planned()) return null
  if (otherRegion()) return demoPlaces().find((p) => p.id === id) || null
  return withFallback(
    'places',
    async () => N.place(await http(`/places/${encodeURIComponent(id)}`)),
    async () => demoPlaces().find((p) => p.id === id) || null,
  )
}

/** Add the bundled menu restaurants to a list, skipping any the list already has (same id). */
function withRestaurants(list, bundled, norm = N.place) {
  const have = new Set(list.map((x) => String(x.id)))
  return [...list, ...bundled().map(norm).filter((x) => !have.has(String(x.id)))]
}

/** All places (tourist spots + stores & eateries) for the map. */
export async function getAllPlaces() {
  if (planned()) return []
  if (otherRegion()) return demoPlaces()
  // Team backend: our place list plus the real restaurants from its menu dataset.
  // The 31 menu restaurants are always added (bundled menus); a backend's own copy of one wins.
  // Duplicates from different sources become one canonical place that keeps every source (§4.3).
  return withFallback('places', async () => dedupePlaces(withRestaurants(await firstRoute(
    async () => N.asArray(await http('/places')).map(N.place),
    async () => [...demoPlaces(), ...(await teamEateries()).map(N.place)],
  ), bundledEateries)), async () => dedupePlaces(withRestaurants(demoPlaces(), bundledEateries)))
}

/* ================================ PRICES ================================ */

export async function getBenchmarks() {
  if (planned() || otherRegion()) return []
  // Team backend: food prices come from real Puducherry menus; fares and entry fees stay as before.
  return withFallback('benchmarks', () => firstRoute(
    async () => N.asArray(await http('/benchmarks')).map(N.benchmark),
    async () => {
      const base = await withMenuPrices(regionData().benchmarks)
      return [...base, ...(await popularDishBenchmarks(base))].map(N.benchmark)
    },
  ), async () => regionData().benchmarks)
}

export async function checkPrice(itemKey, quotedInr, opts = {}) {
  return withFallback(
    'price/check',
    () => firstRoute(
      async () => N.verdict(await http('/price/check', {
        method: 'POST',
        body: { item_key: itemKey, quoted_inr: Number(quotedInr), is_peak_or_premium: Boolean(opts.isPeakOrPremium), km: opts.km ?? null, qty: opts.qty ?? 1 },
      })),
      async () => {
        // Team backend: judge food against real menu prices, everything else against our fares.
        const target = regionData().benchmarks.find((b) => b.item_key === itemKey)
        if (!target && itemKey.startsWith('menu_')) {
          const dish = await menuBenchmark(itemKey.slice(5).replace(/_/g, ' '))
          return evaluateFairPrice(itemKey, quotedInr, opts, dish ? [dish] : [])
        }
        const [real] = target?.category === 'food' ? await withMenuPrices([target]) : [target]
        const list = regionData().benchmarks.map((b) => (b.item_key === itemKey && real ? real : b))
        return evaluateFairPrice(itemKey, quotedInr, opts, list)
      },
    ),
    async () => {
      await delay(250)
      return evaluateFairPrice(itemKey, quotedInr, opts, regionData().benchmarks)
    },
  )
}

export async function getSampleBills() {
  if (planned() || otherRegion()) return []
  return regionData().sampleBills.map(({ id, title }) => ({ id, title }))
}

/**
 * ───────────── OCR HOOK (tesseract.js) ─────────────
 * To enable real OCR:  npm install tesseract.js  then replace the body with:
 *
 *   const { createWorker } = await import('tesseract.js')
 *   const worker = await createWorker('eng')           // Tamil 'tam' is unreliable on menus — keep off
 *   const { data } = await worker.recognize(blob)
 *   await worker.terminate()
 *   return parseBillText(data.text)
 *
 * Returning null means "no OCR available" and the demo falls back to sample lines.
 */
async function runOcr(/* blob */) {
  return null
}

/** Turn raw OCR text into { name, qty, amount_inr } lines. */
export function parseBillText(text = '') {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^(.*?)(?:\s+x?\s*(\d+))?\s+(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)$/i)
      if (!m) return null
      return { name: m[1].trim(), qty: m[2] ? Number(m[2]) : 1, amount_inr: Number(m[3].replace(/,/g, '')) }
    })
    .filter((l) => l && l.name && Number.isFinite(l.amount_inr))
}

/** scanBill(fileOrSampleId) → { lines:[{name, qty, amount_inr}], source } */
export async function scanBill(fileOrSampleId) {
  if (typeof fileOrSampleId === 'string') {
    const bill = regionData().sampleBills.find((b) => b.id === fileOrSampleId)
    await delay(400)
    return { lines: bill ? bill.lines.map((l) => ({ ...l })) : [], source: 'sample', title: bill?.title }
  }
  // Reading the photo happens on the backend: the team's Scan-and-Pay first, then POST /bill/scan.
  // The frontend does no AI processing.
  return withFallback(
    'bill/scan',
    () => firstRoute(
      () => scanReceipt(fileOrSampleId),
      async () => {
        const fd = new FormData()
        fd.append('file', fileOrSampleId, 'bill.jpg')
        const r = await http('/bill/scan', { method: 'POST', form: fd, timeout: 30000 })
        const lines = N.asArray(r?.lines).map((l) => ({ name: String(l.name || ''), qty: Number(l.qty) || 1, amount_inr: Number(l.amount_inr) || 0 }))
        return { lines, source: 'ocr', title: 'Read from your photo. Check each line', confidence: r?.confidence ?? null }
      },
    ),
    async () => {
      const ocrLines = await runOcr(fileOrSampleId)
      if (ocrLines && ocrLines.length) return { lines: ocrLines, source: 'ocr' }
      await delay(600)
      const fallback = regionData().sampleBills.find((b) => b.id === 'bill-inflated')
      return { lines: fallback.lines.map((l) => ({ ...l })), source: 'demo-fallback', title: 'Example reading. Photo reading isn’t connected yet' }
    },
  )
}

export async function explainBill(lines) {
  const clean = lines.filter((l) => String(l.name).trim() || Number(l.amount_inr))
  return withFallback(
    'bill/explain',
    () => firstRoute(
      async () => {
        const r = await http('/bill/explain', { method: 'POST', body: { lines: clean } })
        const local = explainBillRule(clean, regionData().benchmarks)
        // Keep line order/indexes stable even if the server drops a field.
        return { ...local, ...r, lines: N.asArray(r?.lines).length === clean.length ? r.lines : local.lines }
      },
      async () => {
        // Team backend: each dish is checked against what Puducherry restaurants charge for it.
        const [base, perLine] = await Promise.all([withMenuPrices(regionData().benchmarks), menuBenchmarksForLines(clean)])
        return explainBillRule(clean, [...perLine, ...base])
      },
    ),
    async () => explainBillRule(clean, regionData().benchmarks),
  )
}

/* ================================ ROUTES ================================ */

/** Real walking route (wheelchair-aware when an ORS key is set). */
export async function getRoute(from, to, profile) {
  return getWalkingRoute(from, to, profile)
}

/** Road distance between two points, for auto fares. */
export async function getAutoDistance(from, to) {
  return getDrivingDistance(from, to)
}

/* ============================== TRIP PLANNER ============================== */

/** Area guides: famous sights + must-try foods. → [{ id, name, lat, lng, radius_km, famous_for[], must_try[] }] */
export async function getAreaGuides() {
  if (planned() || otherRegion()) return []
  return withFallback('areas', async () => N.asArray(await http('/areas')).map(N.area), async () => regionData().areas)
}

/** Restaurants with a price tier. → [{ id, name, tier, cuisine, lat, lng, price_inr:{min,max}, known_for, veg }] */
export async function getRestaurants() {
  if (planned() || otherRegion()) return []
  // Team backend: real restaurants from its menu dataset first, then our list.
  return withFallback('restaurants', async () => withRestaurants(await firstRoute(
    async () => N.asArray(await http('/restaurants')).map(N.restaurant),
    async () => [...(await teamRestaurants()).map(N.restaurant), ...regionData().restaurants],
  ), bundledRestaurants, N.restaurant), async () => withRestaurants(regionData().restaurants, bundledRestaurants, N.restaurant))
}

/** Town bus corridors (route numbers, stops, first/last bus, trips per day). */
export async function getBusRoutes() {
  if (planned() || otherRegion()) return []
  return withFallback('bus/routes', async () => N.asArray(await http('/bus/routes')).map(N.busRoute).filter((r) => r.stops.length >= 2), async () => regionData().busRoutes)
}

/**
 * Ride-app price comparison for one leg and a group.
 * Backend: POST /rides/quote → same shape as compareRideApps (live quotes when the team has them).
 */
export async function getRideQuotes({ from, to, km, minutes, people = 1, needs = [] }) {
  if (planned() || otherRegion()) return []
  return withFallback(
    'rides/quote',
    async () => N.asArray(await http('/rides/quote', {
      method: 'POST',
      body: { from: { lat: from.lat, lng: from.lng }, to: { lat: to.lat, lng: to.lng }, km, minutes, people, needs },
    })).map(N.rideQuote),
    async () => compareRideApps(km, minutes, people, needs),
  )
}

/**
 * Search From / To points: our own landmarks and places first (instant, offline),
 * then OpenStreetMap results. → [{ id, name, detail, lat, lng, source }]
 */
export async function searchLocations(query, near) {
  const q = query.trim().toLowerCase()
  const local = [...regionData().landmarks, ...regionData().places]
    .filter((p) => !q || p.name.toLowerCase().includes(q))
    .slice(0, q ? 8 : 12)
    .map((p) => ({ id: p.id, name: p.name, detail: p.category ? 'Yatra Pulse place' : 'Landmark', lat: p.lat, lng: p.lng, source: 'local' }))
  if (q.length < 3) return local
  const remote = await geocode(query, near)
  const seen = new Set(local.map((l) => l.name.toLowerCase()))
  return [...local, ...remote.filter((r) => !seen.has(r.name.toLowerCase()))].slice(0, 12)
}

/* ============================== FACILITIES ============================== */

export async function getNearbyFacilities(latlng, profile = [], types = null) {
  if (planned() || otherRegion()) return []
  const wanted = (f) => !types || !types.length || types.includes(f.type)
  return withFallback(
    'facilities',
    async () => {
      const q = new URLSearchParams({ lat: latlng.lat, lng: latlng.lng, needs: toNeeds(profile).join(','), types: types ? types.join(',') : '' })
      const list = N.asArray(await http(`/facilities?${q}`)).map(N.facility).filter(wanted)
      // Ranking (walk time, access penalties) is done here so it matches the rest of the app.
      return rankFacilities(list, latlng, profile)
    },
    async () => rankFacilities(demoFacilities().filter(wanted), latlng, profile),
  )
}

/** All facilities with community reports applied (for Comfort Score). */
export async function getFacilities() {
  if (planned() || otherRegion()) return []
  return withFallback('facilities', async () => N.asArray(await http('/facilities')).map(N.facility), async () => demoFacilities())
}

/* ================================ REPORTS =============================== */

export async function submitReport(report) {
  const full = {
    id: uid(),
    target_type: report.target_type,
    target_id: report.target_id,
    issue: report.issue,
    note: report.note || '',
    photo_preview_url: report.photo_preview_url || null,
    lat: report.lat ?? null,
    lng: report.lng ?? null,
    gps_accuracy_m: report.gps_accuracy_m ?? null,
    created_at: new Date().toISOString(),
    reporter_trust: LS.get('trust', DEFAULT_REPORTER_TRUST),
    target_name: report.target_name || null,
    reported_inr: Number.isFinite(Number(report.reported_inr)) && Number(report.reported_inr) > 0 ? Number(report.reported_inr) : null,
  }
  // Keep photos out of localStorage (size); keep only a flag.
  const stored = { ...full, photo_preview_url: full.photo_preview_url ? 'attached' : null }
  const keepLocal = (extra = {}) => {
    const all = getReports()
    all.push({ ...stored, ...extra })
    LS.set('reports', all.slice(-300))
    return all
  }
  const queueIt = async () => {
    const all = keepLocal({ synced: false })
    // Offline or backend down: queue it with its id as the idempotency key; sent when back online.
    enqueue({ id: full.id, path: '/reports', body: { ...full, photo_preview_url: null, has_photo: Boolean(full.photo_preview_url) }, label: `Report: ${full.issue} at ${full.target_name || full.target_id}` })
    await delay(300)
    const summary = summarizeReports(all, full.target_id, full.issue)
    return { ok: true, report: stored, summary: { ...summary, progress: verifyProgress(summary) } }
  }
  const sendReport = () => withFallback(
    'reports',
    async () => {
      // The blob: preview URL is useless to the server; photo upload is a later step.
      const r = await http('/reports', { method: 'POST', body: { ...full, photo_preview_url: null, has_photo: Boolean(full.photo_preview_url) } })
      keepLocal({ synced: true, id: r?.report?.id || full.id }) // so history still shows it if a later call falls back
      return { ok: true, report: r?.report || stored, summary: N.reportSummary(r?.summary) }
    },
    queueIt,
  )
  try {
    return await sendReport()
  } catch (e) {
    // Improvement 1: rate limited → keep the report and let the outbox send it after the wait.
    if (FEATURES.rateLimitUi && e?.status === 429) return queueIt()
    throw e
  }
}

/** Community-report status for one facility, place or price item. */
export async function getReportStatus(targetId) {
  return withFallback(
    'reports/status',
    async () => N.reportStatus(await http(`/reports/status/${encodeURIComponent(targetId)}`)),
    async () => reportStatusFor(getReports(), targetId),
  )
}

/**
 * Report history for one city card: reports on the place itself plus on
 * facilities within 500 m (toilets, ramps, water…). Newest first.
 * → [{ ...report, target_name, distance_m, about: 'place'|'nearby', verified, remaining_reports, progress }]
 */
export async function getPlaceReportHistory(place, limit = 12) {
  return withFallback(
    'places/reports',
    async () => N.asArray(await http(`/places/${encodeURIComponent(place.id)}/reports?limit=${limit}`)).map(N.reportRow),
    async () => localPlaceHistory(place, limit),
  )
}

function localPlaceHistory(place, limit) {
  const all = getReports()
  const nearby = new Map(
    regionData().facilities
      .map((f) => [f.id, { name: f.name, d: Math.round(haversine(place, f)) }])
      .filter(([, v]) => v.d <= 500),
  )
  return all
    .filter((r) => r.target_id === place.id || nearby.has(r.target_id))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map((r) => {
      const s = summarizeReports(all, r.target_id, r.issue)
      const near = nearby.get(r.target_id)
      return {
        ...r,
        target_name: r.target_name || near?.name || place.name,
        about: r.target_id === place.id ? 'place' : 'nearby',
        distance_m: near?.d ?? 0,
        ...s,
        progress: verifyProgress(s),
      }
    })
}

/** Recent reports (newest first) with their verification progress. */
export async function getRecentReports(limit = 20) {
  // (also used by the Report history screen)
  return withFallback(
    'reports/list',
    async () => N.asArray(await http(`/reports?limit=${limit}`)).map(N.reportRow),
    async () => localRecentReports(limit),
  )
}

function localRecentReports(limit) {
  const all = getReports()
  return [...all]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map((r) => {
      const s = summarizeReports(all, r.target_id, r.issue)
      return { ...r, ...s, progress: verifyProgress(s) }
    })
}

/* ============================== GROUP SWIPE ============================= */

/**
 * Demo group sync: BroadcastChannel('yatra-group-' + code) between browser tabs.
 * Later swap this for Supabase Realtime with the same { post, close } shape.
 */
export function openGroupChannel(code, onMessage) {
  if (typeof BroadcastChannel === 'undefined') return { post() {}, close() {}, supported: false }
  const ch = new BroadcastChannel(`yatra-group-${code}`)
  ch.onmessage = (e) => onMessage?.(e.data)
  return { post: (msg) => ch.postMessage(msg), close: () => ch.close(), supported: true }
}

export function makeGroupCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}
