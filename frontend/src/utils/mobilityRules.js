// Mobility & accessibility rules (WEB_CONTEXT 6a). Pure functions, no UI.
import { walkDistance, walkingMinutes } from './geo.js'
import { toNeeds, hasNeed } from './needs.js'

export { NEEDS, toNeeds, hasNeed, isStandard, needsLabel } from './needs.js'

export const FACILITY_TYPES = {
  toilet: { label: 'Toilet', color: '#2f5d8a' },
  wheelchair_toilet: { label: 'Accessible toilet', color: '#5b4a8b' },
  water: { label: 'Drinking water', color: '#2a7f8f' },
  hospital: { label: 'Hospital', color: '#9b2f3a' },
  parking: { label: 'Parking', color: '#5c5548' },
  rest_area: { label: 'Rest area', color: '#2f6b4f' },
  baby_care: { label: 'Baby care', color: '#a4506a' },
  bus_stop: { label: 'Bus stop', color: '#9c7a2a' },
  ramp: { label: 'Ramp', color: '#b0602c' },
}

const TOILET_TYPES = ['toilet', 'wheelchair_toilet']
const isToiletType = (t) => TOILET_TYPES.includes(t)

/** Types that may replace each other when suggesting an alternative. */
function sameGroup(a, b) {
  if (isToiletType(a) && isToiletType(b)) return true
  return a === b
}

/** Check one facility against ONE need. */
function checkFacilityForNeed(f, need) {
  const a = f.accessibility || {}
  switch (need) {
    case 'wheelchair':
      return a.wheelchair
        ? { meets: true, hard: false, penalty: 0, reason: 'Wheelchair accessible' }
        : { meets: false, hard: true, penalty: 1000, reason: 'Not usable for you: no wheelchair access' }
    case 'parent':
      if (isToiletType(f.type) || f.type === 'baby_care') {
        return a.baby_change
          ? { meets: true, hard: false, penalty: 0, reason: 'Has baby-changing space' }
          : { meets: false, hard: false, penalty: 1000, reason: 'No baby-changing space' }
      }
      return { meets: true, hard: false, penalty: 0, reason: '' }
    case 'senior_visual': {
      // Seating/shade to rest, plus audio or tactile guidance. Soft preferences.
      const rest = a.seating || a.shaded
      const guide = a.audio_or_tactile
      if (rest && guide) return { meets: true, hard: false, penalty: 0, reason: 'Seating/shade and audio or tactile guidance' }
      const missing = [!rest && 'no seating or shade', !guide && 'no audio or tactile guidance'].filter(Boolean)
      return { meets: rest || guide, hard: false, penalty: (rest ? 0 : 300) + (guide ? 0 : 150), reason: missing.join(', ').replace(/^./, (c) => c.toUpperCase()) }
    }
    default:
      return { meets: true, hard: false, penalty: 0, reason: '' }
  }
}

/**
 * Check one facility against ALL of a traveller's needs.
 * Returns { meets, hard, penalty, reason }. hard = "Not usable for you".
 */
export function checkFacilityForProfile(f, profile = []) {
  const checks = toNeeds(profile).map((n) => checkFacilityForNeed(f, n))
  if (!checks.length) return { meets: true, hard: false, penalty: 0, reason: '' }
  return {
    meets: checks.every((c) => c.meets),
    hard: checks.some((c) => c.hard),
    penalty: checks.reduce((s, c) => s + c.penalty, 0),
    reason: checks.map((c) => c.reason).filter(Boolean).join(' · '),
  }
}

/**
 * rankFacilities(facilities, userLatLng, profile)
 * → [{ ...facility, distance_m, walk_min, effective_m, meets_profile, not_usable, reason }]
 */
export function rankFacilities(facilities = [], userLatLng, profile = []) {
  return facilities
    .map((f) => {
      const distance_m = walkDistance(userLatLng, f)
      const check = checkFacilityForProfile(f, profile)
      let effective_m = distance_m
      if (!check.meets) effective_m += check.penalty
      if (!f.is_open) effective_m += 5000
      const reasons = []
      if (!f.is_open) reasons.push('Reported closed')
      if (check.reason) reasons.push(check.reason)
      return {
        ...f,
        distance_m,
        walk_min: walkingMinutes(distance_m, profile),
        effective_m,
        meets_profile: check.meets,
        not_usable: check.hard,
        reason: reasons.join(' · '),
      }
    })
    .sort((a, b) => a.effective_m - b.effective_m)
}

/** Nearest facility of the same type that is open and meets the profile, or null. */
export function recommendedAlternative(selected, ranked = []) {
  if (!selected) return null
  const options = ranked
    .filter((f) => f.id !== selected.id && sameGroup(f.type, selected.type) && f.is_open && f.meets_profile)
    .sort((a, b) => a.distance_m - b.distance_m)
  return options[0] || null
}

/** Does a PLACE suit one need? */
function placeMeetsNeed(place, need) {
  const a = place.accessibility || {}
  switch (need) {
    case 'wheelchair':
      if (a.wheelchair === 'yes') return { ok: true, reason: 'Wheelchair accessible' }
      if (a.wheelchair === 'partial' && a.step_free_entry) return { ok: true, reason: 'Partly accessible, step-free entry' }
      // Never turn missing data into a verdict (plan §1.2): unknown is said as unknown.
      if (!a.wheelchair || a.wheelchair === 'unknown') return { ok: false, unknown: true, reason: 'wheelchair access not known yet' }
      if (a.wheelchair === 'partial') return { ok: false, reason: 'reported only partly wheelchair-accessible' }
      return { ok: false, reason: 'reported not wheelchair-accessible' }
    case 'senior_visual':
      if (a.effort === 'tiring') return { ok: false, reason: 'tiring and uneven for senior or visual assist' }
      return { ok: true, reason: '' }
    case 'parent':
      return a.effort === 'tiring' ? { ok: false, reason: 'hard going with a baby or stroller' } : { ok: true, reason: '' }
    default:
      return { ok: true, reason: '' }
  }
}

/** Does a PLACE suit ALL of a traveller's needs? Used by feeds, cards and Group Swipe. */
export function placeMeetsProfile(place, profile = []) {
  const fails = toNeeds(profile).map((n) => placeMeetsNeed(place, n)).filter((r) => !r.ok)
  return fails.length ? { ok: false, reason: fails.map((f) => f.reason).join('; ') } : { ok: true, reason: '' }
}

/**
 * comfortScore(savedPlaces, facilities, profile)
 * For each stop: open toilet ≤ 400 m, water ≤ 400 m, rest_area or shade ≤ 300 m.
 * → { score, stops: [{ place, checks }], weakest: [string] }
 */
export function comfortScore(savedPlaces = [], facilities = [], profile = []) {
  if (!savedPlaces.length) return { score: null, stops: [], weakest: [] }

  const open = facilities.filter((f) => f.is_open)
  const wheel = hasNeed(profile, 'wheelchair')
  const usableToilet = (f) =>
    isToiletType(f.type) && (!wheel || f.accessibility?.wheelchair)
  const nearest = (place, pred) => {
    let best = Infinity
    for (const f of open) if (pred(f)) best = Math.min(best, walkDistance(place, f))
    return best
  }

  let passed = 0
  let total = 0
  const weakest = []
  const stops = savedPlaces.map((place) => {
    const toiletM = nearest(place, usableToilet)
    const waterM = nearest(place, (f) => f.type === 'water')
    const restM = nearest(place, (f) => f.type === 'rest_area')
    const checks = {
      toilet: { ok: toiletM <= 400, distance_m: toiletM },
      water: { ok: waterM <= 400, distance_m: waterM },
      rest: { ok: restM <= 300 || Boolean(place.accessibility?.shade), distance_m: restM },
    }
    const okCount = Object.values(checks).filter((c) => c.ok).length
    passed += okCount
    total += 3

    const toiletWord = wheel ? 'accessible toilet' : 'toilet'
    if (!checks.toilet.ok) weakest.push({ place_id: place.id, text: `No working ${toiletWord} within 5 min of ${place.name}` })
    if (!checks.water.ok) weakest.push({ place_id: place.id, text: `No drinking water within 5 min of ${place.name}` })
    if (!checks.rest.ok) weakest.push({ place_id: place.id, text: `No shade or rest area near ${place.name}` })
    return { place, checks, ok_count: okCount }
  })

  return { score: Math.round((passed / total) * 100), stops, weakest }
}
