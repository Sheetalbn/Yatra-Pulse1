// Connector for the team's FastAPI backend (repo Sheetalbn/Yatra-Pulse1: backend/ + scan_pay/).
// Every route there starts with /api. This file calls those routes and turns their answers into
// the shapes the screens already use. Nothing here does AI work: receipt reading happens in the
// backend (scan_pay, Gemini) and menu prices come from its Puducherry menu dataset.
//
//   POST /api/scan-pay/analyze      multipart file + is_peak_or_premium  → bill lines with verdicts
//   GET  /api/pricing/benchmark     ?item=dish                           → min / median / max from real menus
//   GET  /api/places/                                                    → restaurants in the menu dataset
//   GET  /api/menus/{place_id}                                           → one restaurant's menu
import { http } from './http.js'
import { restaurantMenus, MENUS_UPDATED } from '../data/restaurantMenus.js'

const MENU_SOURCE = 'Puducherry restaurant menus (team backend, updated daily)'
const MIN_SAMPLES = 3 // fewer menu prices than this is not enough to judge a price

/** Try each call in turn; a 404/405 means "this backend doesn't have that route", so try the next. */
export async function firstRoute(...calls) {
  let last
  for (const call of calls) {
    try {
      return await call()
    } catch (e) {
      if (e?.status === 404 || e?.status === 405) { last = e; continue }
      throw e
    }
  }
  throw last
}

const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
const round10 = (n) => Math.max(10, Math.round(n / 10) * 10)
const today = () => new Date().toISOString().slice(0, 10)

/* ------------------------------ bill scanning ------------------------------ */

/** Sanjay's Scan-and-Pay: the photo goes to the backend, which reads it and checks each line. */
export async function scanReceipt(file, { isPeakOrPremium = false } = {}) {
  const fd = new FormData()
  fd.append('file', file, file?.name || 'bill.jpg')
  fd.append('is_peak_or_premium', String(Boolean(isPeakOrPremium)))
  const r = await http('/api/scan-pay/analyze', { method: 'POST', form: fd, timeout: 45000 })
  const items = Array.isArray(r?.items) ? r.items : []
  return {
    lines: items.map((it) => {
      const qty = Math.max(1, Number(it.quantity) || 1)
      return { name: String(it.raw_name || it.normalized_name || ''), qty, amount_inr: Math.round((Number(it.detected_unit_price_inr) || 0) * qty * 100) / 100 }
    }),
    source: 'ocr',
    title: r?.merchant_name ? `Read from your photo (${r.merchant_name}). Check each line` : 'Read from your photo. Check each line',
    confidence: typeof r?.overall_readability === 'number' ? r.overall_readability : null,
    checked: items, // the backend's own verdict for each line, kept for reference
    // Plan §5.2: what the backend says about this reading (review queue, charges, where it came from).
    review: r?.review_status === 'needs_review' ? { reasons: Array.isArray(r.review_reasons) ? r.review_reasons.map(String).slice(0, 6) : [] } : null,
    charges: r?.charges || null,
    currency: r?.currency || 'INR',
    extraction: r?.extraction ? { version: String(r.extraction.extraction_version || ''), model: String(r.extraction.model || ''), at: String(r.extraction.extracted_at || '') } : null,
  }
}

/* ------------------------------- menu prices ------------------------------- */

/**
 * Fair range for one dish from real Puducherry menus. The backend returns the cheapest, median and
 * dearest price; a fair upper limit of 1.5 × median (never above the dearest) stops one expensive
 * hotel restaurant from making every price look fair.
 */
export async function menuBenchmark(dish) {
  const q = String(dish || '').trim()
  if (q.length < 2) return null
  const r = await http(`/api/pricing/benchmark?item=${encodeURIComponent(q)}`)
  const n = Number(r?.sample_count) || 0
  if (n < MIN_SAMPLES || r.min_fair_inr == null || r.sufficient === false) return null
  const max = Math.min(Number(r.max_fair_inr), Math.round(Number(r.median_fair_inr) * 1.5))
  // "family" = similar dishes (every word of the name matches), never the exact dish: always indicative.
  const similar = r.match_type === 'family'
  return {
    item_key: `menu_${slug(q)}`,
    item_name: q,
    category: 'food',
    unit: 'per_item',
    min_inr: Number(r.min_fair_inr),
    max_inr: Math.max(Number(r.min_fair_inr), max),
    median_inr: Number.isFinite(Number(r.median_fair_inr)) ? Number(r.median_fair_inr) : null,
    sample_size: n,
    indicative: similar || r.indicative === true || n < 10,
    match_type: r.match_type || null,
    portion: r.portion || null,
    aliases: [q.toLowerCase()],
    data_status: 'community',
    source_label: `${MENU_SOURCE} · ${n} prices${similar ? ' of similar dishes' : ''}`,
    updated_at: r.observed_to || today(),
    offers: Array.isArray(r.offers) ? r.offers : [],
  }
}

/** Swap in real menu prices for the app's food benchmarks wherever the menus have enough of them. */
export async function withMenuPrices(benchmarks = []) {
  const out = await Promise.all(benchmarks.map(async (b) => {
    if (b.category !== 'food') return b
    const term = (b.aliases && b.aliases[0]) || b.item_name
    try {
      const m = await menuBenchmark(term)
      return m ? { ...b, min_inr: m.min_inr, max_inr: m.max_inr, median_inr: m.median_inr, sample_size: m.sample_size, data_status: m.data_status, source_label: m.source_label, updated_at: m.updated_at } : b
    } catch {
      return b
    }
  }))
  return out
}

// Dishes the team's menu data covers well (checked Dec 2026: biryani 24 prices, shawarma 17,
// pizza 13, burger 13). Each is offered on Fair Price only while the menus hold enough prices for it.
const POPULAR_DISHES = ['biryani', 'shawarma', 'pizza', 'burger', 'fried rice', 'noodles', 'parotta', 'meals', 'fresh juice', 'milkshake']
const titleCase = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase())

/** Food benchmarks for popular dishes, straight from the menus (only those not already in the list). */
export async function popularDishBenchmarks(existing = []) {
  const have = new Set(existing.flatMap((b) => [b.item_name, ...(b.aliases || [])]).map((x) => String(x || '').toLowerCase()))
  const wanted = POPULAR_DISHES.filter((d) => !have.has(d))
  const found = await Promise.all(wanted.map((d) => menuBenchmark(d).catch(() => null)))
  return found.filter(Boolean).map((b) => ({ ...b, item_name: titleCase(b.item_name), label: titleCase(b.item_name) }))
}

/** Extra benchmarks for the dishes on one bill (each line looked up by its own name). */
export async function menuBenchmarksForLines(lines = []) {
  const names = [...new Set(lines.map((l) => String(l.name || '').trim()).filter((n) => n.length >= 3))].slice(0, 25)
  const found = await Promise.all(names.map(async (n) => {
    const exact = await menuBenchmark(n).catch(() => null)
    if (exact) return exact
    // Not enough prices for the exact name ("Veg Shawarma")? Use the dish word ("shawarma").
    const words = n.toLowerCase().replace(/[^a-z ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 4)
    for (const w of words.reverse()) {
      const broad = await menuBenchmark(w).catch(() => null)
      if (broad) return { ...broad, item_key: `menu_${slug(n)}`, item_name: n, aliases: [n.toLowerCase()], source_label: `${broad.source_label} for "${w}"` }
    }
    return null
  }))
  return found.filter(Boolean)
}

/* ------------------------------- restaurants ------------------------------- */
// The same 31 restaurants come from two places: the team backend (GET /api/places/) when it runs,
// and src/data/restaurantMenus.js (the team's menu file, bundled) when it doesn't. Both are turned
// into the app's shapes here, with the same ids ("menu-<place_id>"), so menus match either way.

async function teamPlaces() {
  const r = await http('/api/places/')
  return (Array.isArray(r?.items) ? r.items : []).filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
}

const perPerson = (p) => (Number(p.cost_for_two) > 0 ? Number(p.cost_for_two) / 2 : null)
const tierOf = (pp) => (pp == null ? 'budget' : pp <= 150 ? 'local' : pp <= 350 ? 'budget' : pp <= 800 ? 'premium' : 'luxury')
const SOURCE_NOTE = 'Restaurant and prices from public online menus (team dataset); hours and access not checked'
const shopName = (p) => p.shop_name || p.name || 'Restaurant'

/** Bundled menu for a restaurant id ("menu-<place_id>"), place_id or name. → { dishes, ... } | null */
export function menuFor(idOrName) {
  const key = String(idOrName || '').replace(/^menu-/, '')
  return restaurantMenus.find((m) => m.place_id === key || m.name === key) || null
}

/** A restaurant (from the backend or the bundled file) → Trip Plan restaurant. */
export function shopToRestaurant(p) {
  const pp = perPerson(p)
  const menu = menuFor(p.place_id)
  return {
    id: `menu-${p.place_id}`,
    name: shopName(p),
    tier: tierOf(pp),
    cuisine: (p.cuisines || []).slice(0, 2).join(', '),
    lat: Number(p.lat), lng: Number(p.lng),
    area: p.zone,
    address: p.address || '',
    price_inr: pp ? { min: round10(pp * 0.8), max: round10(pp * 1.2) } : { min: 0, max: 0 },
    known_for: menu ? menu.dishes.slice(0, 3).map((d) => d.name).join(', ') : (p.cuisines || []).slice(0, 3).join(', '),
    veg: false,
    data_status: 'community',
    source_label: SOURCE_NOTE,
    updated_at: MENUS_UPDATED,
    backend_place_id: p.place_id,
    menu_count: menu ? menu.dishes.length : 0,
  }
}

/** A restaurant → map place (Stores & eateries layer). */
export function shopToEatery(p) {
  const pp = perPerson(p)
  const menu = menuFor(p.place_id)
  const cuisines = (p.cuisines || []).slice(0, 3).join(', ')
  return {
    id: `menu-${p.place_id}`,
    name: shopName(p),
    category: 'food',
    lat: Number(p.lat), lng: Number(p.lng),
    address: p.address || '',
    address_verified: Boolean(p.address),
    short_desc: [cuisines, p.zone].filter(Boolean).join(' · ') || 'Restaurant',
    est_spend_inr: pp ? { min: round10(pp * 0.8), max: round10(pp * 1.2) } : { min: 0, max: 0 },
    tags: ['restaurant'],
    accessibility: { wheelchair: 'unknown' }, // not surveyed: every fact shows as Not known
    popularity_score: Number(p.rating) > 0 ? Math.min(100, Math.round(Number(p.rating) * 20)) : 50,
    data_status: 'community',
    source_label: SOURCE_NOTE,
    updated_at: MENUS_UPDATED,
    backend_place_id: p.place_id,
    menu_count: menu ? menu.dishes.length : 0,
  }
}

export const teamRestaurants = async () => (await teamPlaces()).map(shopToRestaurant)
export const teamEateries = async () => (await teamPlaces()).map(shopToEatery)
export const bundledRestaurants = () => restaurantMenus.map(shopToRestaurant)
export const bundledEateries = () => restaurantMenus.map(shopToEatery)

/** One restaurant's menu: [{ name, price, category, is_veg }] */
export async function teamMenu(backendPlaceId) {
  const r = await http(`/api/menus/${encodeURIComponent(backendPlaceId)}`)
  return Array.isArray(r?.items) ? r.items : []
}
