// Weather forecast and AI-written reason lines for trip suggestions.
// The forecast comes from Open-Meteo (free, no key). The AI only rewords facts that code already chose,
// via the team backend (POST /api/suggest/reasons, off unless SUGGEST_AI_ENABLED). Any failure → the facts as written.
import { http } from './http.js'
import { API_MODE } from '../config/env.js'
import { ruleReason } from '../utils/suggest.js'

const FORECAST = 'https://api.open-meteo.com/v1/forecast'
const DAYS_AHEAD = 15 // Open-Meteo forecasts 16 days, today included

/** Days from today (local) to an ISO date. */
export function daysAhead(iso, now = new Date()) {
  const a = new Date(`${iso}T00:00:00`)
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((a - b) / 86400000)
}

/**
 * Forecast for one hour of one day. → { rain_chance, temp_c, hour, source, fetched_at } or
 * { unknown: true, reason } (too far ahead, in the past, or the service could not be reached).
 */
export async function getForecast({ lat, lng, date, hour, timezone = 'Asia/Kolkata' }) {
  const d = daysAhead(date)
  if (d < 0) return { unknown: true, reason: 'That date has passed.' }
  if (d > DAYS_AHEAD) return { unknown: true, reason: 'Forecasts reach only about 15 days ahead.' }
  const url = `${FORECAST}?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation_probability`
    + `&timezone=${encodeURIComponent(timezone)}&start_date=${date}&end_date=${date}`
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 8000)
    const res = await fetch(url, { signal: ctl.signal })
    clearTimeout(t)
    if (!res.ok) throw new Error(String(res.status))
    const body = await res.json()
    const h = Math.max(0, Math.min(23, Math.floor(hour)))
    const temp = body?.hourly?.temperature_2m?.[h]
    const rain = body?.hourly?.precipitation_probability?.[h]
    if (!Number.isFinite(temp) || !Number.isFinite(rain)) throw new Error('no data')
    return { rain_chance: Math.round(rain), temp_c: temp, hour: h, source: 'Open-Meteo', fetched_at: new Date().toISOString() }
  } catch {
    return { unknown: true, reason: 'The weather service could not be reached.' }
  }
}

/**
 * One friendly line per suggestion. items: [{ id, name, facts }]. → { method: 'ai' | 'rules', reasons: { id: text } }
 * AI lines are accepted only for ids we sent, only if short, and only if every number in them is in the facts.
 */
export async function explainSuggestions(items, context) {
  const rules = { method: 'rules', reasons: Object.fromEntries(items.map((s) => [s.id, ruleReason(s.facts)])) }
  if (API_MODE === 'mock' || !items.length) return rules
  try {
    const r = await http('/api/suggest/reasons', { method: 'POST', body: { items, context }, timeout: 20000 })
    if (r?.method !== 'model' || !Array.isArray(r.reasons)) return rules
    const out = { ...rules.reasons }
    let used = 0
    for (const { id, text } of r.reasons) {
      const item = items.find((s) => s.id === id)
      if (!item || typeof text !== 'string' || !text.trim() || text.length > 180) continue
      const allowed = `${item.facts.join(' ')} ${JSON.stringify(context)}`
      if ((text.match(/\d+/g) || []).some((n) => !allowed.includes(n))) continue
      out[id] = text.trim()
      used++
    }
    return used ? { method: 'ai', reasons: out, ai_ids: r.reasons.map((x) => x.id).filter((id) => out[id] !== rules.reasons[id]) } : rules
  } catch {
    return rules
  }
}

/**
 * Hourly forecast for a whole day, for "Plan my day". → { hours: [{ h, temp, rain }], source, fetched_at }
 * or { unknown: true, reason } (too far ahead, in the past, or the service could not be reached).
 */
export async function getDayForecast({ lat, lng, date, timezone = 'Asia/Kolkata' }) {
  const d = daysAhead(date)
  if (d < 0) return { unknown: true, reason: 'That date has passed.' }
  if (d > DAYS_AHEAD) return { unknown: true, reason: 'Forecasts reach only about 15 days ahead.' }
  const url = `${FORECAST}?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation_probability`
    + `&timezone=${encodeURIComponent(timezone)}&start_date=${date}&end_date=${date}`
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 8000)
    const res = await fetch(url, { signal: ctl.signal })
    clearTimeout(t)
    if (!res.ok) throw new Error(String(res.status))
    const body = await res.json()
    const temps = body?.hourly?.temperature_2m || []
    const rains = body?.hourly?.precipitation_probability || []
    const hours = temps.map((temp, h) => ({ h, temp, rain: Math.round(rains[h]) })).filter((x) => Number.isFinite(x.temp) && Number.isFinite(x.rain))
    if (hours.length < 12) throw new Error('no data')
    return { hours, source: 'Open-Meteo', fetched_at: new Date().toISOString() }
  } catch {
    return { unknown: true, reason: 'The weather service could not be reached.' }
  }
}
