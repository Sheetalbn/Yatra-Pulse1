// "Plan my day": puts the places a traveller picked into morning / afternoon / evening / night, using the day's
// hourly forecast. Plain, repeatable code: the same places, day and weather always give the same plan.
// Every reason is a fact from the data or a stated general rule. The AI (optional) only rewords those facts.
import { haversine } from './geo.js'
import { exposure } from './suggest.js'
import { walkOrder } from './walkRoute.js'

export const SLOTS = [
  { id: 'morning', label: 'Morning', from: 6, to: 11 },
  { id: 'afternoon', label: 'Afternoon', from: 11, to: 16 },
  { id: 'evening', label: 'Evening', from: 16, to: 19 },
  { id: 'night', label: 'Night', from: 19, to: 22 },
]
export const WET = 50 // % rain chance that makes a slot "wet" for open-air places
export const RAIN_TIP = 40
export const COLD = 18 // °C or below: jacket
export const HOT = 33 // °C or above: water, cap, sunscreen
const SLACK_MIN = 30 // a slot may run this far over before a stop moves on
const NIGHT_TAGS = ['night', 'nightlife', 'evening', 'night-walk', 'open-24h', 'promenade']

const has = (p, ...tags) => (p.tags || []).some((t) => tags.includes(t))
const isMuseum = (p) => (p.collections || []).some((c) => /museum/i.test(c)) || has(p, 'museum')

/** Ordered slots that suit a place, with the rule that chose them. */
export function slotPreference(p) {
  if (has(p, 'sunrise')) return { slots: ['morning', 'afternoon'], fact: 'A sunrise spot: best early in the morning' }
  if (has(p, 'sunset')) return { slots: ['evening', 'morning', 'afternoon'], fact: 'A sunset spot: best in the evening' }
  if (p.category === 'food' || p.category === 'market' || has(p, ...NIGHT_TAGS)) {
    return { slots: ['evening', 'night', 'afternoon', 'morning'], fact: 'Livelier in the evening and after dark' }
  }
  if (p.category === 'spiritual') return { slots: ['morning', 'evening', 'afternoon'], fact: 'Temples are calmest early; many close for a few hours after noon, so check timings' }
  if (isMuseum(p) || exposure(p) === 'indoor') return { slots: ['afternoon', 'morning', 'evening'], fact: 'Indoors: a good choice for the hot middle of the day' }
  if (p.category === 'beach') return { slots: ['evening', 'morning', 'afternoon'], fact: 'Beach: cooler and nicer in the morning or evening' }
  if (p.category === 'nature') return { slots: ['morning', 'afternoon', 'evening'], fact: 'Nature and wildlife: best in the cooler morning' }
  if (p.category === 'heritage' || exposure(p) === 'outdoor') return { slots: ['morning', 'evening', 'afternoon'], fact: 'Open-air: cooler in the morning or late afternoon; most monuments close at sunset' }
  return { slots: ['morning', 'afternoon', 'evening'], fact: null }
}

/** Minutes to spend at a place (general guide by kind of place). */
export function visitMinutes(p) {
  if (isMuseum(p)) return 75
  return { heritage: 60, beach: 60, spiritual: 45, nature: 90, market: 60, experience: 90, hidden_gem: 45, food: 60 }[p.category] ?? 60
}

/** Travel between two places: walk up to 1.2 km, else a ride. Straight line × 1.3 for streets. */
export function travel(a, b) {
  if (!a || !b) return { minutes: 0, mode: null, km: 0 }
  const km = (haversine({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }) * 1.3) / 1000
  const round5 = (m) => Math.max(5, Math.round(m / 5) * 5)
  return km <= 1.2 ? { minutes: round5((km / 4.8) * 60), mode: 'walk', km } : { minutes: round5(6 + (km / 20) * 60), mode: 'ride', km }
}

/** Weather of one slot from hourly data [{ h, temp, rain }]. */
export function slotWeather(hours, slot) {
  const hs = (hours || []).filter((x) => x.h >= slot.from && x.h < slot.to)
  if (!hs.length) return null
  const wettest = hs.reduce((a, b) => (b.rain > a.rain ? b : a))
  return {
    max_rain: wettest.rain, rain_hour: wettest.h,
    min_temp: Math.round(Math.min(...hs.map((x) => x.temp))), max_temp: Math.round(Math.max(...hs.map((x) => x.temp))),
  }
}

export const clock = (mins) => {
  const h = Math.floor(mins / 60) % 24
  const m = Math.round(mins % 60)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const hourLabel = (h) => clock(h * 60).replace(':00', '')

/** What to carry, from the forecast between the start hour and the end of the day. */
export function packingTips(hours, startHour = 8) {
  const hs = (hours || []).filter((x) => x.h >= startHour && x.h < 22)
  if (!hs.length) return [{ kind: 'unknown', text: 'No forecast for this day yet (forecasts reach about 15 days ahead). Check the weather before you go.' }]
  const tips = []
  const wet = hs.reduce((a, b) => (b.rain > a.rain ? b : a))
  const cold = hs.reduce((a, b) => (b.temp < a.temp ? b : a))
  const hot = hs.reduce((a, b) => (b.temp > a.temp ? b : a))
  if (wet.rain >= RAIN_TIP) tips.push({ kind: 'rain', text: `Carry an umbrella or a raincoat: up to ${wet.rain}% chance of rain around ${hourLabel(wet.h)}.` })
  if (cold.temp <= COLD) tips.push({ kind: 'cold', text: `Take a jacket: it gets down to ${Math.round(cold.temp)}°C around ${hourLabel(cold.h)}.` })
  if (hot.temp >= HOT) tips.push({ kind: 'heat', text: `Carry water, a cap and sunscreen: up to ${Math.round(hot.temp)}°C around ${hourLabel(hot.h)}.` })
  if (!tips.length) tips.push({ kind: 'fine', text: `Pleasant day: ${Math.round(cold.temp)}–${Math.round(hot.temp)}°C, rain chance at most ${wet.rain}%.` })
  return tips
}

/**
 * places: the places the traveller picked. hours: hourly forecast [{ h, temp, rain }] or null (unknown).
 * → { slots: [{ ...slot, weather, stops: [{ place, arrive, leave, travel, facts }] }], unplaced: [{ place, reason }], tips }
 */
export function planDay(places, { hours = null, startHour = 8, start = null } = {}) {
  const usable = (places || []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.category !== 'stay')
  const slots = SLOTS.map((s) => ({ ...s, from: Math.max(s.from, s.id === 'morning' ? startHour : s.from), weather: slotWeather(hours, s), stops: [] }))
    .filter((s) => s.to > startHour)
  const slotIds = slots.map((s) => s.id)
  // Order of preference per place, with wet / hot slots moved to the back for open-air places.
  const prefs = Object.fromEntries(usable.map((p) => {
    const base = slotPreference(p)
    const outdoor = exposure(p) !== 'indoor' && !isMuseum(p)
    const bad = (id) => {
      const w = slots.find((s) => s.id === id)?.weather
      return outdoor && w && (w.max_rain >= WET || (id === 'afternoon' && w.max_temp >= HOT && p.accessibility?.shade !== true))
    }
    const order = base.slots.filter((id) => slotIds.includes(id))
    return [p.id, { ...base, order: [...order.filter((id) => !bad(id)), ...order.filter(bad)] }]
  }))
  const assigned = Object.fromEntries(usable.map((p) => [p.id, 0])) // index into prefs order
  const unplaced = []

  const build = () => {
    let prev = start
    for (const s of slots) {
      const members = usable.filter((p) => prefs[p.id].order[assigned[p.id]] === s.id)
      const ordered = members.length > 1 ? walkOrder(prev ? [prev, ...members] : members).filter((p) => p !== prev) : members
      let t = s.from * 60
      s.stops = ordered.map((p) => {
        const tr = travel(prev, p)
        const arrive = t + tr.minutes
        const leave = arrive + visitMinutes(p)
        t = leave
        prev = p
        return { place: p, arrive, leave, travel: tr }
      })
    }
  }
  // Move stops that overrun their slot to their next suitable slot, until everything fits or has nowhere to go.
  for (let guard = 0, max = usable.length * SLOTS.length * 4 + 10; guard < max; guard++) {
    build()
    const over = slots.find((s) => s.stops.length && s.stops[s.stops.length - 1].leave > s.to * 60 + SLACK_MIN)
    if (!over) break
    const last = over.stops[over.stops.length - 1].place
    assigned[last.id] += 1
    if (assigned[last.id] >= prefs[last.id].order.length) {
      unplaced.push({ place: last, reason: 'No time left today in a part of the day that suits it' })
      usable.splice(usable.indexOf(last), 1)
    }
  }
  build()
  for (const s of slots) {
    for (const st of s.stops) {
      const pref = prefs[st.place.id]
      const facts = []
      if (pref.fact) facts.push(pref.fact)
      if (pref.order[0] !== s.id && assigned[st.place.id] > 0) facts.push(`Moved to the ${s.label.toLowerCase()} to fit the day`)
      // Slot weather and travel time are shown beside each stop, so the note carries only the reason and a rain warning.
      const outdoor = exposure(st.place) !== 'indoor' && !isMuseum(st.place)
      if (s.weather && s.weather.max_rain >= WET) facts.push(outdoor ? `Rain likely this ${s.label.toLowerCase()} (up to ${s.weather.max_rain}%): keep your umbrella handy` : `Rain likely this ${s.label.toLowerCase()} (up to ${s.weather.max_rain}%), and this one is indoors`)
      if (!facts.length) facts.push(`Fits the ${s.label.toLowerCase()} in your day`)
      st.facts = facts
    }
  }
  return { slots: slots.filter((s) => s.stops.length), unplaced, tips: packingTips(hours, startHour), weather_known: Boolean(hours?.length) }
}
