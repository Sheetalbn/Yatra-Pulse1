// Trip suggestions: plain, repeatable code. No AI here.
// Ranks places by (1) what the traveller liked (saved), (2) the time they start, (3) the forecast.
// Every reason it gives is a fact from the data or a stated general rule, never a guess about one place.
// The AI (backend, optional) may only reword these facts into one friendly line: see api/suggest.js.

const OUTDOOR = new Set(['beach', 'nature'])
const OPEN_AIR_TAGS = ['sunrise', 'sunset', 'landmark', 'photo-walk', 'walk', 'seafront', 'sea-view', 'garden', 'cycling', 'boating', 'boat-ride', 'water-sport', 'surf', 'sand', 'birdwatching', 'wetland']
const INDOOR_TAGS = ['indoor', 'rainy-day', 'church', 'temple', 'craft', 'pottery', 'hands-on', 'shopping', 'cafe', 'cafes']
const SKIP = new Set(['stay', 'food']) // stays and restaurants have their own screens
const CAT_WORD = { beach: 'beach', heritage: 'heritage spot', spiritual: 'temple or church', market: 'market', nature: 'nature spot', hidden_gem: 'hidden gem', experience: 'experience' }
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : w.endsWith('h') ? 'es' : 's'}`

/** Start hour → part of day. */
export function slotOf(hour) {
  const h = Number(hour)
  if (!Number.isFinite(h)) return 'morning'
  if (h < 5) return 'night'
  if (h < 8) return 'early'
  if (h < 11) return 'morning'
  if (h < 15) return 'midday'
  if (h < 17.5) return 'afternoon'
  if (h < 20) return 'evening'
  return 'night'
}
export const SLOT_LABEL = { early: 'early morning', morning: 'morning', midday: 'midday', afternoon: 'afternoon', evening: 'evening', night: 'night' }

/** 'outdoor' | 'indoor' | 'mixed', from category and tags only. */
export function exposure(p) {
  const tags = p.tags || []
  if (tags.some((t) => INDOOR_TAGS.includes(t)) || p.category === 'spiritual') return 'indoor'
  if (OUTDOOR.has(p.category) || tags.some((t) => OPEN_AIR_TAGS.includes(t))) return 'outdoor'
  return 'mixed'
}

/** "5:30–7 AM" / "6–8 PM" → [5.5, 7] in 24 h, or null. */
export function quietWindow(text) {
  const m = /(\d{1,2})(?::(\d{2}))?\s*[–-]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i.exec(String(text || ''))
  if (!m) return null
  const pm = m[5].toUpperCase() === 'PM'
  const to24 = (h, min) => (Number(h) % 12) + (pm ? 12 : 0) + (Number(min) || 0) / 60
  return [to24(m[1], m[2]), to24(m[3], m[4])]
}

/** Time-of-day rule → { points, fact|null }. General rules, stated as such. */
function timeFit(p, slot, hour) {
  const tags = p.tags || []
  const shade = p.accessibility?.shade
  if (tags.includes('sunrise') && slot === 'early') return { points: 3, fact: 'A sunrise spot, and you start early' }
  if (tags.includes('sunset') && slot === 'evening') return { points: 3, fact: 'A sunset spot, and you start in the evening' }
  if (tags.includes('open-24h') && slot === 'night') return { points: 2, fact: 'Open 24 hours' }
  if (slot === 'night') return { points: tags.includes('evening') ? 0 : -3, fact: null }
  if (exposure(p) === 'outdoor' && (slot === 'midday' || slot === 'afternoon') && shade !== true) {
    return { points: -2, fact: null }
  }
  if (exposure(p) === 'outdoor' && (slot === 'early' || slot === 'evening')) return { points: 2, fact: `Open-air, and ${SLOT_LABEL[slot]} is the cooler time` }
  const q = quietWindow(p.quiet_hours)
  if (q && hour >= q[0] - 0.5 && hour <= q[1]) return { points: 1, fact: `Quietest ${p.quiet_hours}, when you start` }
  return { points: 0, fact: null }
}

/** Weather rule → { points, fact|null }. weather: { rain_chance, temp_c } or null (not known). */
function weatherFit(p, slot, weather) {
  if (!weather) return { points: 0, fact: null }
  const rain = weather.rain_chance
  const hot = weather.temp_c >= 34 && (slot === 'midday' || slot === 'afternoon')
  const ex = exposure(p)
  if (rain >= 60) {
    if (ex === 'outdoor') return { points: -10, fact: null } // open-air in likely rain: drops out
    if (ex === 'indoor') return { points: 2, fact: `Mostly under a roof, and rain is likely (${rain}%)` }
  }
  if (hot) {
    if (ex === 'outdoor' && p.accessibility?.shade !== true) return { points: -6, fact: null } // open sun at 34°C+
    if (ex === 'indoor') return { points: 1, fact: `Out of the sun on a hot afternoon (${Math.round(weather.temp_c)}°C)` }
  }
  if (rain < 30 && weather.temp_c <= 31 && ex === 'outdoor') return { points: 1, fact: `Dry, mild weather forecast (${Math.round(weather.temp_c)}°C)` }
  return { points: 0, fact: null }
}

/**
 * places: all places of the destination; likedIds: saved place ids; startHour: 0–23.5; weather: forecast or null.
 * → { suggestions: [{ place, score, facts: [string] }], basis: { liked, slot, weather } }
 */
export function suggestPlaces({ places = [], likedIds = [], startHour = 9, weather = null, limit = 6 } = {}) {
  const liked = places.filter((p) => likedIds.includes(p.id))
  const slot = slotOf(startHour)
  const catCount = {}
  const tagCount = {}
  for (const p of liked) {
    catCount[p.category] = (catCount[p.category] || 0) + 1
    for (const t of p.tags || []) tagCount[t] = (tagCount[t] || 0) + 1
  }
  const ranked = places
    .filter((p) => !SKIP.has(p.category) && !likedIds.includes(p.id) && !(p.tags || []).includes('store'))
    .map((p) => {
      const facts = []
      let score = 0
      const sameCat = catCount[p.category] || 0
      if (sameCat) {
        score += 3 * sameCat
        facts.push(`You saved ${plural(sameCat, CAT_WORD[p.category] || 'place')}`)
      }
      const shared = (p.tags || []).filter((t) => tagCount[t] && !['free-entry', 'book-ahead', 'budget', 'photo-spot'].includes(t))
      if (shared.length) {
        score += 2 * Math.min(shared.length, 2)
        facts.push(`Like places you saved: ${shared.slice(0, 2).map((t) => t.replace(/-/g, ' ')).join(', ')}`)
      }
      const t = timeFit(p, slot, Number(startHour))
      const w = weatherFit(p, slot, weather)
      score += t.points + w.points
      if (t.fact) facts.push(t.fact)
      if (w.fact) facts.push(w.fact)
      if (!liked.length) {
        score += (p.popularity_score || 0) / 25 // nothing saved yet: lean on popularity
        if (facts.length === 0 && p.popularity_score >= 80) facts.push('One of the most visited places here')
      }
      if (p.is_hidden_gem && liked.some((l) => l.is_hidden_gem)) {
        score += 1
        facts.push('A hidden gem, like ones you saved')
      }
      return { place: p, score: Math.round(score * 10) / 10, facts }
    })
    .filter((s) => s.facts.length && s.score > 0)
    .sort((a, b) => b.score - a.score || (b.place.popularity_score || 0) - (a.place.popularity_score || 0) || a.place.name.localeCompare(b.place.name))
  return { suggestions: ranked.slice(0, limit), basis: { liked: liked.length, slot, weather } }
}

/** The line shown when no AI is available: the facts themselves. */
export const ruleReason = (facts) => `${facts.join('. ')}.`
