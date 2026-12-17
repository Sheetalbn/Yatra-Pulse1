// Trip Planner rules: transport modes, ride-app estimates, food budget and
// total time / cost for a group. Pure functions, no UI, no network.
//
// Every app price here is OUR ESTIMATE from typical base + per-km + per-minute
// rates. Apps change prices and add surge at busy times, so the UI always says
// "estimate — open the app for the live price".

import { haversine } from './geo.js'

/* ------------------------------- helpers ------------------------------- */

const r10 = (n) => Math.round(n / 5) * 5 // round to ₹5
export const ceilDiv = (a, b) => Math.ceil(Math.max(1, a) / b)

/** Fare range for one ticket / one vehicle from the benchmark rows (minimum + per km). */
export function fareRange(benchmarks = [], key, km) {
  const b = benchmarks.find((x) => x.item_key === key)
  if (!b) return null
  const perKm = benchmarks.find((x) => x.item_key === (b.per_km_key || `${key}_km`))
  const extra = Math.max(0, (Number(km) || 0) - (b.base_km || 0))
  return {
    min: Math.round(b.min_inr + extra * (perKm?.min_inr || 0)),
    max: Math.round(b.max_inr + extra * (perKm?.max_inr || 0)),
  }
}

/** Road minutes when the routing service gave none (city traffic ≈ 20 km/h). */
export const fallbackDriveMinutes = (km) => Math.max(3, Math.round((km / 20) * 60) + 2)

/* ------------------------------ ride apps ------------------------------ */

// Typical published-style rates (base, per km, per minute, minimum). ESTIMATES.
export const RIDE_APPS = [
  { id: 'rapido-bike', app: 'Rapido', ride: 'Bike taxi', cls: 'bike', seats: 1, base: 20, perKm: 6, perMin: 0.5, minFare: 30, pickup: 4 },
  { id: 'uber-moto', app: 'Uber', ride: 'Moto', cls: 'bike', seats: 1, base: 22, perKm: 6.5, perMin: 0.5, minFare: 30, pickup: 5 },
  { id: 'rapido-auto', app: 'Rapido', ride: 'Auto', cls: 'auto', seats: 3, base: 30, perKm: 14, perMin: 1, minFare: 40, pickup: 5 },
  { id: 'uber-auto', app: 'Uber', ride: 'Auto', cls: 'auto', seats: 3, base: 30, perKm: 15, perMin: 1, minFare: 45, pickup: 6 },
  { id: 'ola-auto', app: 'Ola', ride: 'Auto', cls: 'auto', seats: 3, base: 35, perKm: 15, perMin: 1, minFare: 45, pickup: 6 },
  { id: 'rapido-cab', app: 'Rapido', ride: 'Cab Economy', cls: 'cab', seats: 4, base: 55, perKm: 13, perMin: 1.5, minFare: 90, pickup: 8 },
  { id: 'uber-go', app: 'Uber', ride: 'Go', cls: 'cab', seats: 4, base: 60, perKm: 15, perMin: 1.5, minFare: 100, pickup: 7 },
  { id: 'ola-mini', app: 'Ola', ride: 'Mini', cls: 'cab', seats: 4, base: 60, perKm: 15, perMin: 1.5, minFare: 100, pickup: 8 },
  { id: 'uber-xl', app: 'Uber', ride: 'XL', cls: 'suv', seats: 6, base: 90, perKm: 21, perMin: 2, minFare: 160, pickup: 10 },
  { id: 'ola-suv', app: 'Ola', ride: 'SUV', cls: 'suv', seats: 6, base: 90, perKm: 20, perMin: 2, minFare: 150, pickup: 11 },
]

export const APP_LINK = {
  Uber: (from, to) => `https://m.uber.com/ul/?action=setPickup&pickup[latitude]=${from.lat}&pickup[longitude]=${from.lng}&dropoff[latitude]=${to.lat}&dropoff[longitude]=${to.lng}`,
  Ola: (from, to) => `https://book.olacabs.com/?lat=${from.lat}&lng=${from.lng}&drop_lat=${to.lat}&drop_lng=${to.lng}`,
  Rapido: () => 'https://www.rapido.bike/',
}

/** One app quote for one vehicle → { min, max } (±12 % band, surge excluded). */
function appFare(a, km, minutes) {
  const mid = Math.max(a.minFare, a.base + a.perKm * km + a.perMin * minutes)
  return { min: r10(mid * 0.88), max: r10(mid * 1.12) }
}

/**
 * Compare ride apps for a leg and a group size.
 * → [{ id, app, ride, cls, seats, vehicles, per_vehicle:{min,max}, total:{min,max}, per_person:{min,max}, pickup_min, minutes, available, note }]
 * sorted cheapest total first.
 */
export function compareRideApps(km, driveMinutes, people = 1, needs = []) {
  const n = Math.max(1, people)
  const mins = driveMinutes ?? fallbackDriveMinutes(km)
  const wheelchair = needs.includes('wheelchair')
  return RIDE_APPS.map((a) => {
    const vehicles = ceilDiv(n, a.seats)
    const per = appFare(a, km, mins)
    const unsuitable = wheelchair && (a.cls === 'bike' || a.cls === 'auto')
    return {
      ...a,
      vehicles,
      per_vehicle: per,
      total: { min: per.min * vehicles, max: per.max * vehicles },
      per_person: { min: Math.round((per.min * vehicles) / n), max: Math.round((per.max * vehicles) / n) },
      pickup_min: a.pickup + (vehicles > 1 ? 3 : 0),
      minutes: a.pickup + (vehicles > 1 ? 3 : 0) + Math.round(mins * (a.cls === 'bike' ? 0.85 : 1)),
      available: !unsuitable,
      note: unsuitable ? 'Not suitable for a wheelchair user' : vehicles > 1 ? `${vehicles} ${a.cls === 'bike' ? 'bikes' : 'vehicles'} for ${n} people` : '',
    }
  }).sort((x, y) => (x.available === y.available ? x.total.min - y.total.min : x.available ? -1 : 1))
}

/* --------------------------- transport modes --------------------------- */

export const MODES = [
  { id: 'walk', label: 'Walk', seats: null },
  { id: 'bus', label: 'Town bus', seats: null },
  { id: 'metro', label: 'Metro', seats: null },
  { id: 'auto', label: 'Auto', seats: 3 },
  { id: 'bike', label: 'Bike taxi', seats: 1 },
  { id: 'scooter', label: 'Rented scooter', seats: 2 },
  { id: 'cab', label: 'Cab (4 seats)', seats: 4 },
  { id: 'suv', label: 'SUV (6 seats)', seats: 6 },
]

export const SCOOTER_DAY = { min: 300, max: 450 } // per scooter per day (seed benchmark)
const SCOOTER_FUEL_PER_KM = 3

/**
 * All ways to do one leg for a group.
 * → [{ id, label, available, vehicles, total:{min,max}, per_person:{min,max}, minutes, wait_min, note, how }]
 */
export function legOptions({ km, driveMinutes, people = 1, needs = [], benchmarks = [], bus = null }) {
  const n = Math.max(1, people)
  const drive = driveMinutes ?? fallbackDriveMinutes(km)
  const wheelchair = needs.includes('wheelchair')
  const slowWalk = wheelchair || needs.includes('senior_visual') || needs.includes('parent')
  const apps = compareRideApps(km, drive, n, needs)
  const cheapestApp = (cls) => apps.filter((a) => a.cls === cls).sort((a, b) => a.total.min - b.total.min)[0]
  const pp = (t) => ({ min: Math.round(t.min / n), max: Math.round(t.max / n) })
  const opt = (o) => ({ vehicles: null, note: '', how: '', wait_min: 0, ...o, per_person: o.total ? pp(o.total) : null })
  const out = []

  // Walk
  const walkMin = Math.round((km / (slowWalk ? 3.2 : 4.5)) * 60)
  out.push(opt({
    id: 'walk', label: 'Walk', total: { min: 0, max: 0 }, minutes: walkMin,
    available: km <= (slowWalk ? 1.5 : 3),
    note: km <= (slowWalk ? 1.5 : 3) ? (wheelchair ? 'Check the access map for ramps' : 'Free, and the best way to see the old town') : `Too far to walk comfortably (${km} km)`,
  }))

  // Town bus — which bus at that time when route data is given, else a per-person estimate
  if (bus) {
    out.push(opt({
      id: 'bus', label: 'Town bus', total: bus.available ? bus.total : null, minutes: bus.available ? bus.minutes : null, wait_min: bus.wait_min || 0,
      available: !wheelchair && bus.available, bus_plan: bus, how: bus.available ? bus.timing_text : '',
      note: wheelchair ? 'Town buses have steps, not wheelchair friendly' : bus.available ? bus.summary : bus.reason,
    }))
  } else {
    const fare = fareRange(benchmarks, 'town_bus', km) || { min: 8, max: 12 }
    out.push(opt({
      id: 'bus', label: 'Town bus', total: { min: fare.min * n, max: fare.max * n }, minutes: 6 + 12 + Math.round(drive * 1.5), wait_min: 12,
      available: !wheelchair, how: 'Pay the conductor in cash',
      note: wheelchair ? 'Town buses have steps, not wheelchair friendly' : `${n} ticket${n > 1 ? 's' : ''} · about 12 min wait + 6 min walk to the stop`,
    }))
  }

  // Metro — not in Puducherry
  out.push(opt({ id: 'metro', label: 'Metro', total: null, minutes: null, available: false, note: 'Puducherry has no metro. The town bus is the closest option' }))

  // Auto — street auto, 3 per auto
  const autoV = ceilDiv(n, 3)
  const auto = fareRange(benchmarks, 'auto_rickshaw', km) || { min: 40, max: 60 }
  out.push(opt({
    id: 'auto', label: 'Auto', vehicles: autoV, total: { min: auto.min * autoV, max: auto.max * autoV }, minutes: 5 + drive, wait_min: 5,
    available: !wheelchair, how: 'Agree the fare before you get in',
    note: wheelchair ? 'Hard to board with a wheelchair. Book a cab' : `${autoV} auto${autoV > 1 ? 's' : ''} (3 people each)`,
  }))

  // Bike taxi — one per person
  const bike = cheapestApp('bike')
  out.push(opt({
    id: 'bike', label: 'Bike taxi', vehicles: n, total: bike.total, minutes: bike.minutes, wait_min: bike.pickup_min,
    available: !wheelchair && !needs.includes('parent'), how: `Book on ${bike.app}`,
    note: wheelchair || needs.includes('parent') ? 'Not suitable for your group' : `${n} bike${n > 1 ? 's' : ''}, one rider each`,
  }))

  // Rented scooter — 2 per scooter, priced per day (fuel per leg)
  const scV = ceilDiv(n, 2)
  const fuel = Math.round(km * SCOOTER_FUEL_PER_KM) * scV
  out.push(opt({
    id: 'scooter', label: 'Rented scooter', vehicles: scV, total: { min: fuel, max: fuel }, minutes: Math.round(drive * 0.9) + 3, wait_min: 0,
    available: !wheelchair && !needs.includes('parent'), day_rent: { min: SCOOTER_DAY.min * scV, max: SCOOTER_DAY.max * scV },
    how: 'Licence needed · helmet for both riders',
    note: wheelchair || needs.includes('parent') ? 'Not suitable for your group' : `${scV} scooter${scV > 1 ? 's' : ''} · fuel only here, day rent added once to the total`,
  }))

  // Cab & SUV — cheapest app in that class
  for (const cls of ['cab', 'suv']) {
    const a = cheapestApp(cls)
    out.push(opt({
      id: cls, label: cls === 'cab' ? 'Cab (4 seats)' : 'SUV (6 seats)', vehicles: a.vehicles, total: a.total, minutes: a.minutes, wait_min: a.pickup_min,
      available: true, how: `Cheapest: ${a.app} ${a.ride}`,
      note: `${a.vehicles} ${cls === 'cab' ? 'cab' : 'SUV'}${a.vehicles > 1 ? 's' : ''} for ${n} ${n > 1 ? 'people' : 'person'}`,
    }))
  }
  return out
}

/**
 * Pick the best option for the group: the cheapest per person among the
 * options that are no more than 15 minutes slower than the fastest one.
 * Walking wins for short legs.
 */
export function recommendMode(options) {
  const ok = options.filter((o) => o.available && o.total && o.minutes != null)
  if (!ok.length) return null
  const walk = ok.find((o) => o.id === 'walk')
  if (walk && walk.minutes <= 15) return walk.id
  // Scooters need a licence and a day rent, so we never pick one for you.
  const motor = ok.filter((o) => o.id !== 'walk' && o.id !== 'scooter')
  const fastest = Math.min(...motor.map((o) => o.minutes))
  const pool = motor.filter((o) => o.minutes <= fastest + 15)
  pool.sort((a, b) => (a.per_person.max - b.per_person.max) || (a.minutes - b.minutes))
  return pool[0]?.id || null
}

/** Badges: cheapest and fastest available option ids. */
export function modeBadges(options) {
  const ok = options.filter((o) => o.available && o.total && o.minutes != null && o.id !== 'walk' && o.id !== 'scooter')
  const cheapest = [...ok].sort((a, b) => a.total.max - b.total.max)[0]?.id
  const fastest = [...ok].sort((a, b) => a.minutes - b.minutes)[0]?.id
  return { cheapest, fastest }
}

/* ------------------------------- food ------------------------------- */

export const FOOD_TIERS = [
  { id: 'local', label: 'Local', hint: 'Street food & messes', min: 80, max: 250 },
  { id: 'budget', label: 'Budget-friendly', hint: 'Cafés & bakeries', min: 200, max: 500 },
  { id: 'premium', label: 'Premium', hint: 'Heritage & rooftop', min: 600, max: 1300 },
  { id: 'luxury', label: 'Luxury', hint: 'Fine dining', min: 1500, max: 2800 },
]

/** Which tier a per-person amount falls into. */
export function tierForAmount(perPerson) {
  const a = Number(perPerson) || 0
  if (a >= 1500) return 'luxury'
  if (a >= 600) return 'premium'
  if (a >= 200) return 'budget'
  return 'local'
}

/** Food spend for the group. budget = { tier } or { amount } (per person per meal). */
export function foodCost(budget, people, meals) {
  const n = Math.max(1, people)
  if (!meals) return { min: 0, max: 0 }
  if (budget?.amount) return { min: budget.amount * n * meals, max: budget.amount * n * meals }
  const t = FOOD_TIERS.find((x) => x.id === budget?.tier) || FOOD_TIERS[1]
  return { min: t.min * n * meals, max: t.max * n * meals }
}

/** Restaurants near a point that fit the budget, nearest first. */
export function restaurantsNear(point, restaurants = [], budget, { maxKm = 3, limit = 4 } = {}) {
  const tier = budget?.amount ? tierForAmount(budget.amount) : budget?.tier || 'budget'
  const cap = budget?.amount || null
  return restaurants
    .map((r) => ({ ...r, km: Math.round((haversine(point, r) / 1000) * 10) / 10 }))
    .filter((r) => r.km <= maxKm && (cap ? r.price_inr.min <= cap : r.tier === tier))
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
}

/** Nearest area guide (famous things + foods) for a point, or null. */
export function areaFor(point, areas = []) {
  let best = null
  for (const a of areas) {
    const km = haversine(point, a) / 1000
    if (km <= (a.radius_km || 1) + 1.5 && (!best || km < best.km)) best = { ...a, km }
  }
  return best
}

/* ------------------------------- totals ------------------------------- */

const addRange = (a, b) => ({ min: a.min + (b?.min || 0), max: a.max + (b?.max || 0) })
export const fmtDuration = (m) => {
  const mins = Math.max(0, Math.round(m))
  const h = Math.floor(mins / 60)
  return h ? `${h} h${mins % 60 ? ` ${mins % 60} min` : ''}` : `${mins} min`
}
export const clock = (startHHMM, plusMin) => {
  const [h, m] = String(startHHMM || '09:00').split(':').map(Number)
  const t = ((h * 60 + m + Math.round(plusMin)) % 1440 + 1440) % 1440
  const hh = Math.floor(t / 60)
  return `${((hh + 11) % 12) + 1}:${String(t % 60).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`
}

/**
 * Whole-trip summary.
 * stops: [{ name, stay_min, eat }]  (stop 0 = start)
 * legs:  [{ option }]  chosen option per leg (from legOptions), same length as stops-1
 * → { travel_min, wait_min, stay_min, total_min, transport, food, scooter_rent, total, per_person, meals, timeline }
 */
export function planTotals({ stops = [], legs = [], people = 1, budget, start = '09:00' }) {
  const n = Math.max(1, people)
  let t = 0
  let travel = 0
  let wait = 0
  let stay = 0
  let transport = { min: 0, max: 0 }
  let scooterRent = null
  const timeline = []
  const meals = stops.filter((s, i) => i > 0 && s.eat).length + (stops[0]?.eat ? 1 : 0)

  stops.forEach((s, i) => {
    if (i > 0) {
      const o = legs[i - 1]?.option
      if (o && o.minutes != null) {
        timeline.push({ kind: 'leg', from: stops[i - 1].name, to: s.name, mode: o.label, minutes: o.minutes, at: clock(start, t), cost: o.total })
        t += o.minutes
        travel += o.minutes - (o.wait_min || 0)
        wait += o.wait_min || 0
        transport = addRange(transport, o.total)
        if (o.day_rent && !scooterRent) scooterRent = o.day_rent
      }
    }
    const st = i === stops.length - 1 && i > 0 && !s.stay_min ? 0 : s.stay_min || 0
    timeline.push({ kind: 'stop', name: s.name, arrive: clock(start, t), leave: clock(start, t + st), stay_min: st, eat: Boolean(s.eat) })
    t += st
    stay += st
  })

  const food = foodCost(budget, n, meals)
  const total = addRange(addRange(transport, food), scooterRent)
  return {
    travel_min: travel, wait_min: wait, stay_min: stay, total_min: t,
    end_at: clock(start, t),
    transport, food, scooter_rent: scooterRent, total,
    per_person: { min: Math.round(total.min / n), max: Math.round(total.max / n) },
    meals, timeline,
  }
}

/* ------------------------------- town buses ------------------------------- */

const STOP_WALK_KM = 1.0 // walk to / from a stop up to this far (straight line)
const MAX_FEEDER_KM = 5 // beyond this, a feeder auto makes no sense
const BUS_KMH = 18
const roadKm = (a, b) => (haversine(a, b) * 1.3) / 1000

export const toMinutes = (hhmm) => {
  if (!hhmm) return null
  const [h, m] = String(hhmm).split(':').map(Number)
  return h * 60 + (m || 0)
}
const clockAt = (min) => clock('00:00', min)

/**
 * When does the next bus on a route leave, for someone at the stop at `atMin`?
 * Evenly spaced estimate from first bus, last bus and trips per day.
 * → { available, wait, every, next:[clock], text }
 */
export function busTiming(route, atMin) {
  const first = toMinutes(route.first)
  const last = toMinutes(route.last)
  if (first == null || last == null) {
    return { available: true, known: false, wait: 25, every: null, next: [], text: route.note || 'Timetable not published. Ask at the bus stand' }
  }
  const every = route.every_min || (route.trips_per_day > 1 ? Math.max(5, Math.round((last - first) / (route.trips_per_day - 1))) : 60)
  const t = ((Math.round(atMin) % 1440) + 1440) % 1440
  const span = `first ${clockAt(first)}, last ${clockAt(last)}`
  if (t > last) return { available: false, known: true, wait: null, every, next: [], text: `No bus at ${clockAt(t)}. Last bus ${clockAt(last)}` }
  const k = t <= first ? 0 : Math.ceil((t - first) / every)
  const next = [0, 1, 2].map((j) => first + (k + j) * every).filter((m) => m <= last)
  const wait = Math.max(2, next[0] - t)
  return {
    available: true, known: true, wait, every, next: next.map(clockAt),
    text: t < first ? `First bus ${clockAt(first)} · then about every ${every} min · ${span}` : `About every ${every} min · next around ${next.map(clockAt).join(', ')} · ${span}`,
  }
}

function nearestStop(route, point) {
  let best = null
  route.stops.forEach((s, i) => {
    const km = haversine(point, s) / 1000
    if (!best || km < best.km) best = { stop: s, i, km }
  })
  return best
}

function feeder(km, people, benchmarks, toName, fromName) {
  if (km <= STOP_WALK_KM) {
    const minutes = Math.max(1, Math.round((km * 1.3 / 4.5) * 60))
    return { kind: 'walk', km, minutes, cost: { min: 0, max: 0 }, text: `Walk ${minutes} min ${toName ? `to ${toName}` : `from ${fromName}`}` }
  }
  if (km > MAX_FEEDER_KM) return null
  const v = ceilDiv(people, 3)
  const f = fareRange(benchmarks, 'auto_rickshaw', km * 1.3) || { min: 40, max: 60 }
  const minutes = 5 + Math.round((km * 1.3 / 20) * 60)
  return { kind: 'auto', km, minutes, wait: 5, cost: { min: f.min * v, max: f.max * v }, text: `Auto ${toName ? `to ${toName}` : `from ${fromName}`} (${Math.round(km * 1.3 * 10) / 10} km${v > 1 ? `, ${v} autos` : ''})` }
}

function busSegment(route, a, b, atMin, people, benchmarks) {
  const km = Math.max(0.5, roadKm(a, b))
  const timing = busTiming(route, atMin)
  const fare = fareRange(benchmarks, 'town_bus', km) || { min: 8, max: 12 }
  const towards = b.id === route.stops[0].id ? route.stops[0].name : route.towards
  return {
    kind: 'bus', towards, route, from: a, to: b, km: Math.round(km * 10) / 10,
    routes: route.routes, label: route.routes.length ? route.routes.join(' / ') : route.label || 'Bus',
    name: route.routes.length ? `Bus ${route.routes.join(' / ')}` : route.label || 'Bus',
    minutes: Math.round((km / BUS_KMH) * 60) + 2, wait: timing.wait ?? 0, timing,
    cost: { min: fare.min * people, max: fare.max * people }, fare_pp: fare,
    text: `${route.routes.length ? `Bus ${route.routes.join(' / ')}` : route.label} towards ${towards}: ${a.name} → ${b.name}`,
    note: route.note || '',
  }
}

/**
 * Which town bus(es) to take from `from` to `to`, leaving at `departMin` (minutes after midnight).
 * → { available, reason, segments[], minutes, wait_min, total:{min,max}, fare_pp:{min,max}, summary, timing_text, routes_label, data_status, source_label }
 */
export function busPlan({ from, to, departMin = 9 * 60, routes = [], people = 1, benchmarks = [] }) {
  const n = Math.max(1, people)
  const none = (reason) => ({ available: false, reason, segments: [] })
  if (!from || !to || !routes.length) return none('No bus information yet')
  if (roadKm(from, to) < 1.5) return none('Too short for a bus. It’s quicker to walk')

  const plans = []
  // direct
  for (const r of routes) {
    const sa = nearestStop(r, from)
    const sb = nearestStop(r, to)
    if (sa.i === sb.i) continue
    plans.push({ buses: [[r, sa.stop, sb.stop]], access: sa.km, egress: sb.km })
  }
  // one change at the bus stand (every corridor starts there)
  for (const r1 of routes) {
    for (const r2 of routes) {
      if (r1 === r2) continue
      const sa = nearestStop(r1, from)
      const sb = nearestStop(r2, to)
      if (sa.i === 0 || sb.i === 0) continue
      plans.push({ buses: [[r1, sa.stop, r1.stops[0]], [r2, r2.stops[0], sb.stop]], access: sa.km, egress: sb.km })
    }
  }

  let best = null
  for (const p of plans) {
    const acc = feeder(p.access, n, benchmarks, p.buses[0][1].name)
    const lastStop = p.buses[p.buses.length - 1][2]
    let egr = feeder(p.egress, n, benchmarks, null, lastStop.name)
    if (egr && lastStop.egress_note && p.egress > 0.3) egr = { ...egr, kind: 'other', text: lastStop.egress_note }
    if (!acc || !egr) continue
    if (acc.kind === 'auto' && egr.kind === 'auto' && roadKm(from, to) < 8) continue // bus not worth it
    let t = departMin + acc.minutes
    const segs = [acc]
    let ok = true
    for (const [r, a, b] of p.buses) {
      const s = busSegment(r, a, b, t, n, benchmarks)
      if (!s.timing.available) { ok = false; p.reason = s.timing.text }
      t += (s.wait || 0) + s.minutes
      segs.push(s)
    }
    t += egr.minutes
    segs.push(egr)
    const minutes = Math.round(t - departMin)
    const score = minutes + (p.buses.length - 1) * 8 + (acc.kind === 'auto' ? 20 : 0) + (egr.kind === 'auto' ? 20 : 0)
    const cand = { ok, segs, minutes, score, reason: p.reason }
    if (!best || (cand.ok && !best.ok) || (cand.ok === best.ok && cand.score < best.score)) best = cand
  }
  if (!best) return none(`No town bus runs near ${to.name || 'this place'}. Take an auto or cab`)

  const buses = best.segs.filter((s) => s.kind === 'bus')
  const total = best.segs.reduce((acc, s) => ({ min: acc.min + s.cost.min, max: acc.max + s.cost.max }), { min: 0, max: 0 })
  const fare_pp = buses.reduce((acc, s) => ({ min: acc.min + s.fare_pp.min, max: acc.max + s.fare_pp.max }), { min: 0, max: 0 })
  const wait = best.segs.reduce((acc, s) => acc + (s.wait || 0), 0)
  const summary = buses.length === 1
    ? `${buses[0].name} from ${buses[0].from.name} → ${buses[0].to.name}`
    : `${buses[0].name} to ${buses[0].to.name}, then ${buses[1].name} → ${buses[1].to.name}`
  return {
    available: best.ok,
    reason: best.ok ? '' : best.reason,
    segments: best.segs,
    minutes: best.minutes,
    wait_min: Math.round(wait),
    total, fare_pp,
    summary,
    routes_label: buses.map((b) => b.label).join(' + '),
    timing_text: buses[0].timing.text,
    data_status: 'unverified',
    source_label: buses[0].route.source_label,
  }
}
