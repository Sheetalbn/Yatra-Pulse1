// Discovery feed rules (WEB_CONTEXT 6c). Pure functions, no UI.
import { walkDistance } from './geo.js'

export const CATEGORY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'heritage', label: 'Heritage' },
  { id: 'beach', label: 'Beach' },
  { id: 'food', label: 'Food' },
  { id: 'market', label: 'Market' },
  { id: 'spiritual', label: 'Spiritual' },
  { id: 'nature', label: 'Nature' },
  { id: 'hidden_gem', label: 'Hidden Gem' },
]

export const LESSER_KNOWN_THRESHOLD = 50 // popularity_score below this = lesser-known
export const FAIRNESS_EVERY = 4 // every 4th card in Popular mode is lesser-known

export const isQuiet = (p) => (p.peace_score ?? 0) >= 7 || p.is_hidden_gem
const isLesserKnown = (p) => (p.popularity_score ?? 0) < LESSER_KNOWN_THRESHOLD

function matchesCategory(p, categories) {
  if (!categories || !categories.length || categories.includes('all')) return true
  return categories.some((c) => (c === 'hidden_gem' ? p.is_hidden_gem || p.category === 'hidden_gem' : p.category === c))
}

/** Filter by budget, categories and radius, and attach distance_m. */
export function filterPlaces(places, { budgetMax = 3000, categories = ['all'], radiusKm = null, userLocation } = {}) {
  return places
    .map((p) => ({ ...p, distance_m: userLocation ? walkDistance(userLocation, p) : null }))
    .filter((p) => (p.est_spend_inr?.min ?? 0) <= budgetMax)
    .filter((p) => matchesCategory(p, categories))
    .filter((p) => !radiusKm || p.distance_m == null || p.distance_m <= radiusKm * 1000)
}

/** Popular mode: sort by popularity, but every 4th card is a lesser-known place. */
export function rankPopular(places) {
  const sorted = [...places].sort((a, b) => b.popularity_score - a.popularity_score)
  const known = sorted.filter((p) => !isLesserKnown(p))
  const lesser = sorted.filter(isLesserKnown)
  const out = []
  while (known.length || lesser.length) {
    const slot = out.length + 1
    if (slot % FAIRNESS_EVERY === 0 && lesser.length) out.push({ ...lesser.shift(), fairness_pick: true })
    else if (known.length) out.push(known.shift())
    else out.push(lesser.shift())
  }
  return out
}

/** Quiet & Local mode: peace_score ≥ 7 or hidden gem, calmest first. */
export function rankQuiet(places) {
  return places
    .filter(isQuiet)
    .sort((a, b) => b.peace_score - a.peace_score || b.local_vouches - a.local_vouches)
}

/**
 * Attach exposure-cap state. exposureCounts = { [placeId]: viewsToday }.
 * A capped place hides full details and suggests a similar quiet place.
 */
export function applyExposureCap(feed, allPlaces, exposureCounts = {}) {
  const atLimit = (p) => p.daily_exposure_cap != null && (exposureCounts[p.id] || 0) >= p.daily_exposure_cap
  return feed.map((p) => {
    if (!atLimit(p)) return { ...p, at_calm_limit: false, calm_alternative: null }
    const alt =
      allPlaces.find((q) => q.id !== p.id && isQuiet(q) && !atLimit(q) && q.category === p.category) ||
      allPlaces.find((q) => q.id !== p.id && isQuiet(q) && !atLimit(q))
    return { ...p, at_calm_limit: true, calm_alternative: alt ? { id: alt.id, name: alt.name } : null }
  })
}

/** Full pipeline used by api/client.js. */
export function buildFeed(places, opts = {}, exposureCounts = {}) {
  const filtered = filterPlaces(places, opts)
  const ranked = opts.mode === 'quiet' ? rankQuiet(filtered) : rankPopular(filtered)
  return applyExposureCap(ranked, places, exposureCounts)
}
