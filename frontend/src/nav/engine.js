// Turn-by-turn progress along a route. Pure functions: no map, no network, no AI.
// Coordinates are [lng, lat] as in GeoJSON. Distances in metres, times in seconds.

const R = 6371008.8
const rad = (d) => (d * Math.PI) / 180

export function haversine([lng1, lat1], [lng2, lat2]) {
  const dLat = rad(lat2 - lat1)
  const dLng = rad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** Compass bearing in degrees (0 = north) from a to b. */
export function bearing([lng1, lat1], [lng2, lat2]) {
  const y = Math.sin(rad(lng2 - lng1)) * Math.cos(rad(lat2))
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lng2 - lng1))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

/** Adds cumulative distances and each step's start/end distance along the line. */
export function prepareRoute(route) {
  const coords = route.coords
  const cum = [0]
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]))
  const length = cum.at(-1) || 0
  // Step distances from the provider add up to the route distance; scale them onto our measured line.
  const total = route.steps.reduce((s, st) => s + (st.distance || 0), 0) || length || 1
  const k = length / total
  let at = 0
  const steps = route.steps.map((st) => {
    const start = at
    at += (st.distance || 0) * k
    return { ...st, start, end: at }
  })
  if (steps.length) steps[steps.length - 1].end = length
  return { ...route, cum, length, steps }
}

/** Nearest point on the line: distance along it, and how far the position is from it. */
export function project(prepared, pos) {
  const { coords, cum } = prepared
  const lat0 = rad(pos[1])
  const toXY = ([lng, lat]) => [rad(lng - pos[0]) * Math.cos(lat0) * R, rad(lat - pos[1]) * R]
  let best = { along: 0, offset: Infinity, seg: 0 }
  for (let i = 0; i < coords.length - 1; i++) {
    const [ax, ay] = toXY(coords[i])
    const [bx, by] = toXY(coords[i + 1])
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
    const px = ax + t * dx
    const py = ay + t * dy
    const offset = Math.hypot(px, py)
    if (offset < best.offset) best = { along: cum[i] + t * (cum[i + 1] - cum[i]), offset, seg: i }
  }
  return best
}

export const ARRIVE_M = 25
export const OFF_ROUTE_MIN_M = 40

/**
 * Where the traveller is on the route.
 * Returns step index, distance to the next turn, distance and time left, whether off route, and arrival.
 */
export function progress(prepared, pos, accuracy = 0) {
  const { along, offset } = project(prepared, pos)
  const steps = prepared.steps
  let i = 0
  while (i < steps.length - 1 && steps[i].end <= along) i++
  const step = steps[i]
  const toTurn = Math.max(0, step.end - along)
  const left = Math.max(0, prepared.length - along)
  // Time left: the rest of this step pro rata, plus every later step's own duration (traffic-aware when given).
  const stepLen = step.end - step.start || 1
  const timeLeft = (step.duration || 0) * (toTurn / stepLen) + steps.slice(i + 1).reduce((s, st) => s + (st.duration || 0), 0)
  return {
    along, offset, stepIndex: i, toTurn, left, timeLeft,
    offRoute: offset > Math.max(OFF_ROUTE_MIN_M, accuracy * 1.5),
    arrived: left <= ARRIVE_M && offset <= Math.max(OFF_ROUTE_MIN_M, accuracy * 1.5),
  }
}

/**
 * The provider's own spoken lines: each step carries announcements set at distances before its end.
 * Returns the newest one crossed that has not been spoken yet; marks every crossed one as spoken.
 */
export function nextAnnouncement(prepared, prog, spoken) {
  const step = prepared.steps[prog.stepIndex]
  let pick = null
  ;(step.voice || []).forEach((v, k) => {
    const key = `${prog.stepIndex}:${k}`
    if (spoken.has(key)) return
    if (prog.toTurn <= v.at + 1) { spoken.add(key); if (!pick || v.at < pick.at) pick = v }
  })
  return pick ? pick.text : null
}

/** The banner to show now: the provider's banner for this point of the step, else the next step's instruction. */
export function currentBanner(prepared, prog) {
  const step = prepared.steps[prog.stepIndex]
  const list = (step.banners || []).filter((b) => prog.toTurn <= b.at + 1).sort((a, b) => a.at - b.at)
  const next = prepared.steps[prog.stepIndex + 1]
  if (list.length) return list[0]
  if (step.banners?.length) return [...step.banners].sort((a, b) => b.at - a.at)[0]
  return next ? { text: next.instruction, type: next.type, modifier: next.modifier } : { text: step.instruction, type: step.type, modifier: step.modifier }
}

/** Off route for this many fixes in a row, and at least this long since the last new route, before asking again. */
export const REROUTE_FIXES = 3
export const REROUTE_GAP_MS = 10000
export function shouldReroute(state, prog, now) {
  const misses = prog.offRoute ? (state.misses || 0) + 1 : 0
  const go = misses >= REROUTE_FIXES && now - (state.lastAt || 0) >= REROUTE_GAP_MS
  return { misses: go ? 0 : misses, lastAt: go ? now : state.lastAt || 0, go }
}

/** "350 m", "1.2 km", "12 km". */
export function formatDistance(m) {
  if (m == null || !Number.isFinite(m)) return 'Not known'
  if (m < 50) return `${Math.max(0, Math.round(m / 5) * 5)} m`
  if (m < 1000) return `${Math.round(m / 10) * 10} m`
  if (m < 10000) return `${(m / 1000).toFixed(1)} km`
  return `${Math.round(m / 1000)} km`
}

/** "4 min", "1 h 05 min". */
export function formatDuration(s) {
  if (s == null || !Number.isFinite(s)) return 'Not known'
  const min = Math.max(1, Math.round(s / 60))
  if (min < 60) return `${min} min`
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`
}

/** Clock time of arrival, e.g. "6:42 pm". */
export function arrivalTime(secondsLeft, now = new Date()) {
  const t = new Date(now.getTime() + secondsLeft * 1000)
  return t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
}
