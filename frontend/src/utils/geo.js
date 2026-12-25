import { hasNeed } from './needs.js'

// Geo helpers. Distances are straight-line × 1.3 detour factor, so every
// result must be labelled "≈ walk" in the UI, never as an exact route.

export const DETOUR_FACTOR = 1.3
export const WALK_M_PER_MIN = 80
export const SENIOR_WALK_M_PER_MIN = 60

const R = 6371000 // earth radius, metres
const toRad = (d) => (d * Math.PI) / 180

/** Great-circle distance in metres between two { lat, lng } points. */
export function haversine(a, b) {
  if (!a || !b) return Infinity
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

/** Approximate walking distance in metres (haversine × detour factor). */
export function walkDistance(a, b) {
  return Math.round(haversine(a, b) * DETOUR_FACTOR)
}

/** Walking minutes for a distance; Senior & Visual Assist walk at 60 m/min. */
export function walkingMinutes(distanceM, profile = []) {
  if (!Number.isFinite(distanceM)) return null
  const speed = hasNeed(profile, 'senior_visual') ? SENIOR_WALK_M_PER_MIN : WALK_M_PER_MIN
  return Math.max(1, Math.round(distanceM / speed))
}

/** Human label, e.g. "≈ 6 min walk" or "≈ 4.2 km". */
export function formatWalk(distanceM, profile = []) {
  if (!Number.isFinite(distanceM)) return 'N/A'
  const min = walkingMinutes(distanceM, profile)
  if (min > 45) return `≈ ${(distanceM / 1000).toFixed(1)} km`
  return `≈ ${min} min walk`
}

export function formatDistance(distanceM) {
  if (!Number.isFinite(distanceM)) return 'N/A'
  return distanceM >= 1000 ? `${(distanceM / 1000).toFixed(1)} km` : `${Math.round(distanceM)} m`
}

/**
 * Map clustering for dense areas (Improvements plan §4.2). Groups points whose screen positions
 * fall within `cellPx` of a cluster's first point. Input: [{ id, x, y }] in screen pixels.
 * Output: [{ ids, x, y }] where x/y is the mean position; single points come back as 1-id groups.
 */
export function clusterScreenPoints(points = [], cellPx = 48) {
  const groups = []
  for (const p of points) {
    const g = groups.find((c) => Math.abs(c.x0 - p.x) <= cellPx && Math.abs(c.y0 - p.y) <= cellPx)
    if (g) {
      g.ids.push(p.id)
      g.sx += p.x
      g.sy += p.y
    } else groups.push({ ids: [p.id], x0: p.x, y0: p.y, sx: p.x, sy: p.y })
  }
  return groups.map((g) => ({ ids: g.ids, x: g.sx / g.ids.length, y: g.sy / g.ids.length }))
}

/** Below this zoom, dense pins are grouped into numbered clusters. */
export const CLUSTER_BELOW_ZOOM = 16
