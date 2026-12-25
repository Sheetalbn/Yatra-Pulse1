// Route-level accessibility (Improvements plan §4.1). A place being accessible says nothing about
// the street on the way, so routes carry their own information: known barriers near the line and
// what travellers reported on it. Routing itself stays advisory; we never call a route
// "wheelchair accessible" unless route data supports it, and we have no such data yet.
import { haversine } from './geo.js'

export const BARRIER_TYPES = {
  steps: { label: 'Steps, no ramp', blocksWheelchair: true },
  no_kerb_ramp: { label: 'No kerb ramp at crossing', blocksWheelchair: true },
  blocked_footpath: { label: 'Footpath blocked (parked vehicles, stalls)', blocksWheelchair: true },
  narrow: { label: 'Narrow footpath (under 90 cm)', blocksWheelchair: true },
  broken_surface: { label: 'Broken or uneven surface', blocksWheelchair: false },
  steep: { label: 'Steep slope', blocksWheelchair: false },
  flooding: { label: 'Water-logging after rain', blocksWheelchair: false },
  no_footpath: { label: 'No footpath, walk on the road', blocksWheelchair: false },
}

/** How close (metres) a barrier must be to the line to count as "on the route". */
export const NEAR_ROUTE_M = 25
/** Barrier reports older than this are shown as "may have changed". */
export const BARRIER_FRESH_DAYS = 30

// Local flat projection (metres) around a point: fine for the few km of a walk.
function toXY(p, origin) {
  const kx = 111320 * Math.cos((origin.lat * Math.PI) / 180)
  return { x: (p.lng - origin.lng) * kx, y: (p.lat - origin.lat) * 110540 }
}

/** Shortest distance in metres from a point to a polyline [[lat, lng], …], and where along it (0–1). */
export function distanceToRoute(point, coords = []) {
  if (!coords.length) return { distance_m: Infinity, along: 0 }
  if (coords.length === 1) return { distance_m: haversine(point, { lat: coords[0][0], lng: coords[0][1] }), along: 0 }
  const P = toXY(point, point)
  let best = { distance_m: Infinity, along: 0 }
  let walked = 0
  const segs = []
  for (let i = 1; i < coords.length; i++) {
    const A = toXY({ lat: coords[i - 1][0], lng: coords[i - 1][1] }, point)
    const B = toXY({ lat: coords[i][0], lng: coords[i][1] }, point)
    const dx = B.x - A.x
    const dy = B.y - A.y
    const len = Math.hypot(dx, dy)
    const t = len ? Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / (len * len))) : 0
    const d = Math.hypot(A.x + t * dx - P.x, A.y + t * dy - P.y)
    segs.push({ d, at: walked + t * len })
    walked += len
  }
  for (const s of segs) if (s.d < best.distance_m) best = { distance_m: s.d, along: walked ? s.at / walked : 0 }
  return best
}

/** The point a fraction (0–1) of the way along the route, for "report a barrier here". */
export function pointAlong(coords = [], fraction = 0) {
  if (!coords.length) return null
  if (coords.length === 1) return { lat: coords[0][0], lng: coords[0][1] }
  const lens = []
  let total = 0
  for (let i = 1; i < coords.length; i++) {
    const l = haversine({ lat: coords[i - 1][0], lng: coords[i - 1][1] }, { lat: coords[i][0], lng: coords[i][1] })
    lens.push(l)
    total += l
  }
  let goal = Math.max(0, Math.min(1, fraction)) * total
  for (let i = 0; i < lens.length; i++) {
    if (goal <= lens[i] || i === lens.length - 1) {
      const t = lens[i] ? Math.min(1, goal / lens[i]) : 0
      const [a, b] = [coords[i], coords[i + 1]]
      return { lat: a[0] + (b[0] - a[0]) * t, lng: a[1] + (b[1] - a[1]) * t }
    }
    goal -= lens[i]
  }
  return null
}

/** Barriers within NEAR_ROUTE_M of the route, in walking order, each with `along` and `stale`. */
export function barriersOnRoute(coords = [], barriers = [], now = Date.now()) {
  return barriers
    .map((b) => ({ ...b, ...distanceToRoute(b, coords) }))
    .filter((b) => b.distance_m <= NEAR_ROUTE_M)
    .map((b) => ({ ...b, stale: now - Date.parse(b.observed_at) > BARRIER_FRESH_DAYS * 86400000 }))
    .sort((a, b) => a.along - b.along)
}

/**
 * What the route may honestly say. Never "accessible": at best "no known barriers", which is a
 * statement about our data, not about the street.
 */
export function routeVerdict(found = [], { wheelchair = false } = {}) {
  const fresh = found.filter((b) => !b.stale)
  const blocking = fresh.filter((b) => BARRIER_TYPES[b.type]?.blocksWheelchair)
  if (wheelchair && blocking.length) return { level: 'warn', text: `${blocking.length} reported barrier${blocking.length > 1 ? 's' : ''} on this route may stop a wheelchair. Check before you go.` }
  if (fresh.length) return { level: 'info', text: `${fresh.length} reported issue${fresh.length > 1 ? 's' : ''} on this route.` }
  if (found.length) return { level: 'info', text: 'Only old reports on this route. They may have changed.' }
  return { level: 'none', text: 'No barriers reported on this route yet. That does not mean there are none: the street has not been surveyed.' }
}
