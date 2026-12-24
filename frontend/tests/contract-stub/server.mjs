// TEST-ONLY stand-in for the FastAPI backend. It implements docs/API_CONTRACT.md
// using the frontend's own sample data and rules, so we can test the frontend's
// live mode before the real backend is ready. It is NOT the backend: no database,
// no auth, no OCR (bill/scan returns fixed lines), everything is in memory.
//
//   node tests/contract-stub/server.mjs                 # port 8000
//   PORT=8001 STUB_MISSING=feed,bill/scan node …        # pretend those endpoints aren't built (404)
//   STUB_BROKEN=facilities node …                       # make an endpoint crash (500)
import http from 'node:http'
import { places, facilities, benchmarks, sampleBills } from '../../src/data/puducherrySeed.js'
import { evaluateFairPrice, explainBill } from '../../src/utils/priceRules.js'
import { areas, restaurants, busRoutes } from '../../src/data/tripSeed.js'
import { compareRideApps } from '../../src/utils/tripRules.js'
import { buildFeed } from '../../src/utils/feedRules.js'
import { haversine } from '../../src/utils/geo.js'
import { applyReportsToFacilities, applyReportsToPlaces, summarizeReports, reportStatusFor, verifyProgress } from '../../src/utils/trustRules.js'

const PORT = Number(process.env.PORT || 8000)
const MISSING = new Set((process.env.STUB_MISSING || '').split(',').filter(Boolean))
const BROKEN = new Set((process.env.STUB_BROKEN || '').split(',').filter(Boolean))
// Improvement 1 test: these endpoints answer 429 with Retry-After (seconds from STUB_RETRY_AFTER, default 3).
const LIMITED = new Set((process.env.STUB_LIMITED || '').split(',').filter(Boolean))
const RETRY_AFTER = String(process.env.STUB_RETRY_AFTER || '3')
const reports = []
const log = []

const json = (res, code, body) => {
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  })
  res.end(body === undefined ? '' : JSON.stringify(body))
}
const readBody = (req) => new Promise((resolve) => {
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => resolve(Buffer.concat(chunks)))
})
const live = () => ({ facilities: applyReportsToFacilities(facilities, reports), places: applyReportsToPlaces(places, reports) })
// ---- accounts (test-only, in memory) ----
const users = new Map() // token -> user
let seq = 0
// One existing account (the app has no sign-up screen), used by the e2e sign-in step.
users.set('tok-seed', { id: 'u0', name: 'Asha Test', email: 'asha@example.com', email_verified: false, phone: '', providers: [], has_password: true, password: 'travel-pondy-2026', prefs: {} })
const publicUser = (u) => { const { password, pending_phone, ...rest } = u; return rest }
const issue = (u) => { const token = `tok-${++seq}`; users.set(token, u); return { access_token: token, user: publicUser(u) } }
const who = (req) => users.get(String(req.headers.authorization || '').replace(/^Bearer /, ''))
const findByEmail = (e) => [...users.values()].find((u) => u.email === e)
const withStatus = (r) => { const s = summarizeReports(reports, r.target_id, r.issue); return { ...r, ...s, progress: verifyProgress(s) } }

const routes = [
  ['GET', /^\/health$/, 'health', () => ({ status: 'ok', version: 'contract-stub' })],
  ['GET', /^\/places\/([^/]+)\/reports$/, 'places/reports', (m, q) => {
    const place = places.find((p) => p.id === decodeURIComponent(m[1]))
    if (!place) return [404, { detail: 'Place not found' }]
    const near = new Map(facilities.map((f) => [f.id, { name: f.name, d: Math.round(haversine(place, f)) }]).filter(([, v]) => v.d <= 500))
    return reports.filter((r) => r.target_id === place.id || near.has(r.target_id))
      .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, Number(q.get('limit') || 12))
      .map((r) => ({ ...withStatus(r), about: r.target_id === place.id ? 'place' : 'nearby', distance_m: near.get(r.target_id)?.d ?? 0, target_name: r.target_name || near.get(r.target_id)?.name }))
  }],
  ['GET', /^\/places\/([^/]+)$/, 'places', (m) => live().places.find((p) => p.id === decodeURIComponent(m[1])) || [404, { detail: 'Place not found' }]],
  ['GET', /^\/places$/, 'places', (m, q) => {
    const ids = q.get('ids')
    const all = live().places
    return { items: ids ? all.filter((p) => ids.split(',').includes(p.id)) : all }
  }],
  ['GET', /^\/feed$/, 'feed', (m, q) => buildFeed(live().places, {
    mode: q.get('mode') || 'popular', budgetMax: Number(q.get('budget_max') || 3000),
    categories: (q.get('categories') || 'all').split(','), radiusKm: q.get('radius_km') ? Number(q.get('radius_km')) : null,
    userLocation: q.get('lat') ? { lat: Number(q.get('lat')), lng: Number(q.get('lng')) } : null,
  })],
  ['GET', /^\/facilities$/, 'facilities', (m, q) => {
    const types = (q.get('types') || '').split(',').filter(Boolean)
    return live().facilities.filter((f) => !types.length || types.includes(f.type))
  }],
  ['GET', /^\/benchmarks$/, 'benchmarks', () => benchmarks],
  ['POST', /^\/price\/check$/, 'price/check', (m, q, b) => {
    if (!b.item_key || !Number.isFinite(b.quoted_inr)) return [422, { detail: 'item_key and quoted_inr are required' }]
    return evaluateFairPrice(b.item_key, b.quoted_inr, { isPeakOrPremium: b.is_peak_or_premium, km: b.km, qty: b.qty }, benchmarks)
  }],
  ['POST', /^\/bill\/explain$/, 'bill/explain', (m, q, b) => explainBill(b.lines || [], benchmarks)],
  ['POST', /^\/bill\/scan$/, 'bill/scan', (m, q, b, raw) => (raw.length < 100 ? [422, { detail: 'No image received' }]
    : { lines: sampleBills[0].lines, confidence: 0.9 })],
  ['POST', /^\/reports$/, 'reports', (m, q, b) => {
    if (!b.target_id || !b.issue) return [422, { detail: 'target_id and issue are required' }]
    const r = { ...b, id: b.id || `r-${reports.length + 1}`, created_at: b.created_at || new Date().toISOString() }
    reports.push(r)
    const s = summarizeReports(reports, r.target_id, r.issue)
    return { ok: true, report: r, summary: { ...s, progress: verifyProgress(s) } }
  }],
  ['GET', /^\/reports\/status\/([^/]+)$/, 'reports/status', (m) => {
    const s = reportStatusFor(reports, decodeURIComponent(m[1]))
    return { ...s, issues: s.issues }
  }],
  ['GET', /^\/reports$/, 'reports/list', (m, q) => [...reports].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, Number(q.get('limit') || 20)).map(withStatus)],
  ['POST', /^\/auth\/register$/, 'auth/register', (m, q, b) => {
    if (!b.email || !b.password || b.password.length < 8) return [422, { detail: 'Email and an 8+ character password are required' }]
    if (findByEmail(b.email)) return [409, { detail: 'Email already registered' }]
    return issue({ id: `u${seq + 1}`, name: b.name, email: b.email, email_verified: false, phone: '', providers: [], has_password: true, password: b.password, prefs: {} })
  }],
  ['POST', /^\/auth\/login$/, 'auth/login', (m, q, b) => {
    const u = findByEmail(b.email)
    return u && u.password === b.password ? issue(u) : [401, { detail: 'Wrong email or password' }]
  }],
  ['POST', /^\/auth\/social$/, 'auth/social', (m, q, b) => {
    if (!b.access_token) return [400, { detail: 'access_token required' }]
    const email = b.provider === 'google' ? 'gita@gmail.com' : 'farah@example.com'
    const u = findByEmail(email) || { id: `u${seq + 1}`, name: b.provider === 'google' ? 'Gita Google' : 'Farah Facebook', email, email_verified: true, phone: '', providers: [b.provider], has_password: false, prefs: {} }
    return issue(u)
  }],
  ['GET', /^\/me$/, 'me', (m, q, b, raw, req) => { const u = who(req); return u ? publicUser(u) : [401, { detail: 'Not signed in' }] }],
  ['PATCH', /^\/me$/, 'me/update', (m, q, b, raw, req) => {
    const u = who(req); if (!u) return [401, { detail: 'Not signed in' }]
    const pending = {}
    for (const k of ['name', 'avatar_url', 'prefs', 'age', 'gender', 'nationality', 'language', 'home_city', 'emergency_name', 'emergency_phone']) if (k in b) u[k] = b[k]
    if ('email' in b && b.email !== u.email) pending.email = b.email // needs a confirmation link
    if ('phone' in b) { if (b.phone) { u.pending_phone = b.phone; pending.phone = b.phone } else { u.phone = ''; u.phone_verified = false } }
    return { user: publicUser(u), pending }
  }],
  ['POST', /^\/me\/phone\/verify$/, 'me/phone/verify', (m, q, b, raw, req) => {
    const u = who(req); if (!u) return [401, { detail: 'Not signed in' }]
    if (b.code !== '123456' || !u.pending_phone) return [400, { detail: 'Wrong code' }]
    u.phone = u.pending_phone; u.phone_verified = true; delete u.pending_phone
    return { user: publicUser(u) }
  }],
  ['POST', /^\/me\/password$/, 'me/password', (m, q, b, raw, req) => {
    const u = who(req); if (!u) return [401, { detail: 'Not signed in' }]
    if (u.has_password && u.password !== b.current_password) return [403, { detail: 'Wrong password' }]
    u.password = b.new_password; u.has_password = true
    return { ok: true }
  }],
  ['POST', /^\/me\/link$/, 'me/link', (m, q, b, raw, req) => {
    const u = who(req); if (!u) return [401, { detail: 'Not signed in' }]
    u.providers = [...new Set([...(u.providers || []), b.provider])]
    return { user: publicUser(u) }
  }],
  ['DELETE', /^\/me\/link\/(\w+)$/, 'me/unlink', (m, q, b, raw, req) => {
    const u = who(req); if (!u) return [401, { detail: 'Not signed in' }]
    u.providers = (u.providers || []).filter((p) => p !== m[1])
    return { user: publicUser(u) }
  }],
  ['DELETE', /^\/me$/, 'me/delete', (m, q, b, raw, req) => {
    const token = String(req.headers.authorization || '').replace(/^Bearer /, '')
    return users.delete(token) ? { ok: true } : [401, { detail: 'Not signed in' }]
  }],
  ['GET', /^\/areas$/, 'areas', () => areas],
  ['GET', /^\/bus\/routes$/, 'bus/routes', () => busRoutes],
  ['GET', /^\/restaurants$/, 'restaurants', (m, q) => restaurants.filter((r) => !q.get('tier') || r.tier === q.get('tier'))],
  ['POST', /^\/rides\/quote$/, 'rides/quote', (m, q, b) => {
    if (!Number.isFinite(b.km)) return [422, { detail: 'km is required' }]
    return compareRideApps(b.km, b.minutes ?? null, b.people || 1, b.needs || []).map((x) => ({ ...x, live: false }))
  }],
  ['POST', /^\/swipes$/, 'swipes', () => ({ ok: true })],
  ['POST', /^\/views$/, 'views', () => ({ ok: true })],
  ['GET', /^\/__log$/, '__log', () => log], // test helper: which endpoints were called
]

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204)
  const url = new URL(req.url, `http://localhost:${PORT}`)
  const raw = ['POST', 'PATCH'].includes(req.method) ? await readBody(req) : Buffer.alloc(0)
  let body = {}
  if (raw.length && String(req.headers['content-type'] || '').includes('json')) {
    try { body = JSON.parse(raw) } catch { return json(res, 400, { detail: 'Bad JSON' }) }
  }
  for (const [method, re, name, fn] of routes) {
    const m = url.pathname.match(re)
    if (!m || method !== req.method) continue
    if (name !== '__log') log.push(`${req.method} ${url.pathname}`)
    if (MISSING.has(name)) return json(res, 404, { detail: 'Not Found' })
    if (BROKEN.has(name)) return json(res, 500, { detail: 'Internal Server Error' })
    if (LIMITED.has(name)) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Retry-After', 'Retry-After': RETRY_AFTER })
      return res.end(JSON.stringify({ detail: 'Too many requests', retry_after: Number(RETRY_AFTER) }))
    }
    const out = fn(m, url.searchParams, body, raw, req)
    return Array.isArray(out) && typeof out[0] === 'number' ? json(res, out[0], out[1]) : json(res, 200, out)
  }
  json(res, 404, { detail: 'Not Found' })
}).listen(PORT, () => console.log(`contract stub on http://localhost:${PORT}  missing=[${[...MISSING]}] broken=[${[...BROKEN]}]`))
