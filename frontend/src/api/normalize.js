// Make backend answers safe for the UI: fill missing fields with sensible
// defaults and mark anything without a data_status as "unverified".
// The UI never trusts the backend to send every field.

const GRADIENTS = {
  beach: 'from-sky-500 to-amber-300', heritage: 'from-amber-300 to-rose-400', food: 'from-yellow-400 to-orange-300',
  market: 'from-fuchsia-400 to-orange-200', spiritual: 'from-orange-300 to-yellow-200', nature: 'from-emerald-500 to-lime-300',
  hidden_gem: 'from-teal-500 to-sky-200', stay: 'from-sky-700 to-amber-200', experience: 'from-orange-600 to-amber-200',
}
const BACKEND_LABEL = 'From the Yatra Pulse server, not yet verified'

export const asArray = (x) => (Array.isArray(x) ? x : Array.isArray(x?.items) ? x.items : Array.isArray(x?.data) ? x.data : Array.isArray(x?.results) ? x.results : [])
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d)
const status = (s) => (['verified', 'community', 'demo', 'unverified'].includes(s) ? s : 'unverified')

export function place(p = {}) {
  const a = p.accessibility || {}
  return {
    ...p,
    id: String(p.id ?? ''),
    name: p.name || 'Unnamed place',
    category: GRADIENTS[p.category] ? p.category : 'hidden_gem',
    lat: num(p.lat), lng: num(p.lng),
    short_desc: p.short_desc || '',
    address: p.address || p.formatted_address || '',
    est_spend_inr: { min: num(p.est_spend_inr?.min), max: num(p.est_spend_inr?.max, num(p.est_spend_inr?.min)) },
    tags: Array.isArray(p.tags) ? p.tags : [],
    access_facts: Array.isArray(p.access_facts) ? p.access_facts : undefined,
    accessibility: {
      wheelchair: ['yes', 'partial', 'no', 'unknown'].includes(a.wheelchair) ? a.wheelchair : 'unknown',
      // Missing stays null (unknown), never false: missing data is not a "no" (plan §1.2).
      step_free_entry: a.step_free_entry == null ? null : Boolean(a.step_free_entry),
      seating: a.seating == null ? null : Boolean(a.seating),
      shade: a.shade == null ? null : Boolean(a.shade),
      effort: ['easy', 'moderate', 'tiring'].includes(a.effort) ? a.effort : null,
    },
    popularity_score: num(p.popularity_score, 50),
    peace_score: num(p.peace_score, 5),
    quiet_hours: p.quiet_hours || 'Not listed',
    local_vouches: num(p.local_vouches),
    is_hidden_gem: Boolean(p.is_hidden_gem),
    daily_exposure_cap: p.daily_exposure_cap ?? null,
    etiquette_note: p.etiquette_note || null,
    story: p.story && p.story.text_en ? p.story : null,
    header_gradient: p.header_gradient || GRADIENTS[p.category] || GRADIENTS.hidden_gem,
    data_status: status(p.data_status),
    source_label: p.source_label || BACKEND_LABEL,
    updated_at: p.updated_at || null,
  }
}

export function facility(f = {}) {
  const a = f.accessibility || {}
  return {
    ...f,
    id: String(f.id ?? ''),
    name: f.name || 'Facility',
    type: f.type || 'toilet',
    lat: num(f.lat), lng: num(f.lng),
    is_open: f.is_open !== false,
    hours: f.hours || 'Hours not known',
    is_free: f.is_free !== false,
    fee_inr: num(f.fee_inr),
    access_facts: Array.isArray(f.access_facts) ? f.access_facts : undefined,
    accessibility: {
      wheelchair: Boolean(a.wheelchair), baby_change: Boolean(a.baby_change), audio_or_tactile: Boolean(a.audio_or_tactile),
      shaded: Boolean(a.shaded), seating: Boolean(a.seating),
    },
    reliability_score: num(f.reliability_score, 0.5),
    last_verified_at: f.last_verified_at || null,
    report_count: num(f.report_count),
    data_status: status(f.data_status),
    source_label: f.source_label || BACKEND_LABEL,
    updated_at: f.updated_at || null,
  }
}

export function benchmark(b = {}) {
  return {
    ...b,
    min_inr: num(b.min_inr), max_inr: num(b.max_inr), base_km: b.base_km ?? null,
    sample_size: num(b.sample_size), aliases: Array.isArray(b.aliases) ? b.aliases : [],
    data_status: status(b.data_status), source_label: b.source_label || BACKEND_LABEL, updated_at: b.updated_at || null,
  }
}

export function verdict(v = {}) {
  return {
    verdict: v.verdict || 'Insufficient Data',
    fair_min: v.fair_min ?? null, fair_max: v.fair_max ?? null, pct_over: num(v.pct_over),
    source_label: v.source_label || BACKEND_LABEL, updated_at: v.updated_at || null,
    data_status: status(v.data_status), sample_size: num(v.sample_size),
    advice: v.advice || 'We could not judge this price.',
  }
}

export function reportSummary(s = {}) {
  return {
    count: num(s.count), weight: num(s.weight), verified: Boolean(s.verified),
    remaining_reports: num(s.remaining_reports), progress: Math.min(100, num(s.progress)),
  }
}

export function reportStatus(s = {}) {
  return {
    count: num(s.count),
    issues: asArray(s.issues).map((i) => ({ issue: i.issue, ...reportSummary(i) })),
    latest: asArray(s.latest),
    reported_prices: num(s.reported_prices),
    avg_reported_inr: s.avg_reported_inr ?? null,
  }
}

export function reportRow(r = {}) {
  return { ...r, ...reportSummary(r), created_at: r.created_at || new Date().toISOString() }
}

/* ---------------------------- trip planner ---------------------------- */

const TIERS = ['local', 'budget', 'premium', 'luxury']
const strList = (x) => (Array.isArray(x) ? x.map(String).filter(Boolean) : [])

export function area(a = {}) {
  return {
    ...a,
    id: String(a.id ?? a.name ?? ''),
    name: a.name || 'Area',
    lat: num(a.lat), lng: num(a.lng), radius_km: num(a.radius_km, 1),
    famous_for: strList(a.famous_for),
    must_try: (Array.isArray(a.must_try) ? a.must_try : []).map((f) => (typeof f === 'string' ? { name: f, note: '' } : { name: f?.name || '', note: f?.note || '' })).filter((f) => f.name),
    data_status: status(a.data_status),
  }
}

export function restaurant(r = {}) {
  const min = num(r.price_inr?.min ?? r.price_min)
  return {
    ...r,
    id: String(r.id ?? ''),
    name: r.name || 'Restaurant',
    tier: TIERS.includes(r.tier) ? r.tier : 'budget',
    cuisine: r.cuisine || '',
    lat: num(r.lat), lng: num(r.lng),
    price_inr: { min, max: num(r.price_inr?.max ?? r.price_max, min) },
    known_for: r.known_for || '',
    veg: Boolean(r.veg),
    data_status: status(r.data_status),
    source_label: r.source_label || BACKEND_LABEL,
  }
}

const range = (x, d = 0) => ({ min: num(x?.min, d), max: num(x?.max, num(x?.min, d)) })
export function rideQuote(q = {}) {
  const vehicles = Math.max(1, num(q.vehicles, 1))
  const total = range(q.total)
  return {
    ...q,
    id: String(q.id ?? `${q.app}-${q.ride}`),
    app: q.app || 'App', ride: q.ride || '', cls: ['bike', 'auto', 'cab', 'suv'].includes(q.cls) ? q.cls : 'cab',
    seats: num(q.seats, 4), vehicles,
    per_vehicle: q.per_vehicle ? range(q.per_vehicle) : { min: Math.round(total.min / vehicles), max: Math.round(total.max / vehicles) },
    total,
    per_person: q.per_person ? range(q.per_person) : total,
    pickup_min: num(q.pickup_min, 6), minutes: num(q.minutes),
    available: q.available !== false,
    note: q.note || '',
    live: Boolean(q.live),
  }
}

const hhmm = (v) => (/^\d{1,2}:\d{2}$/.test(String(v || '')) ? String(v).padStart(5, '0') : null)
export function busRoute(r = {}) {
  return {
    ...r,
    id: String(r.id ?? (r.routes || []).join('-')),
    routes: strList(r.routes),
    towards: r.towards || '',
    label: r.label || 'Bus',
    first: hhmm(r.first), last: hhmm(r.last),
    trips_per_day: r.trips_per_day == null ? null : num(r.trips_per_day),
    every_min: r.every_min == null ? null : num(r.every_min),
    note: r.note || '',
    stops: (Array.isArray(r.stops) ? r.stops : []).map((st, i) => ({ ...st, id: String(st.id ?? i), name: st.name || `Stop ${i + 1}`, lat: num(st.lat), lng: num(st.lng) })),
    data_status: status(r.data_status),
    source_label: r.source_label || BACKEND_LABEL,
  }
}
