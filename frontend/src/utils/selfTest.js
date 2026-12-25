// Quick sanity check of the business rules on seed data.
// Run:  node src/utils/selfTest.js     (or import runSelfTest() in the browser console)
import { places, facilities, benchmarks, sampleBills } from '../data/puducherrySeed.js'
import { places as mbPlaces } from '../data/mahabalipuramPlaces.js'
import { places as mdPlaces } from '../data/maduraiPlaces.js'
import { places as rmPlaces } from '../data/rameswaramPlaces.js'
import { places as kkPlaces } from '../data/kanyakumariPlaces.js'
import { places as otPlaces } from '../data/ootyPlaces.js'
import { places as kdPlaces } from '../data/kodaikanalPlaces.js'
import { GENERATED } from '../regions/generated.js'
import VERIFIED from '../data/verification.json' with { type: 'json' }
import { allRegionPlaces } from '../regions/data.js'
import { evaluateFairPrice, explainBill } from './priceRules.js'
import { rankFacilities, recommendedAlternative, comfortScore } from './mobilityRules.js'
import { buildFeed, tipsFor } from './feedRules.js'
import { summarizeReports } from './trustRules.js'
import { toNeeds, needsLabel } from './needs.js'
import { placeMeetsProfile } from './mobilityRules.js'
import { legOptions, recommendMode, compareRideApps, foodCost, restaurantsNear, areaFor, planTotals, tierForAmount, busPlan, busTiming, toMinutes } from './tripRules.js'
import { areas, restaurants, busRoutes } from '../data/tripSeed.js'
import { cityParts, cityHHMM, cityTime } from '../state/clock.js'
import { dedupePlaces, nameSimilarity, samePlace } from './placeIdentity.js'
import { barriersOnRoute, routeVerdict, pointAlong, distanceToRoute } from './routeRules.js'
import { clusterScreenPoints, haversine } from './geo.js'
import { summarizeObservations } from './accessFacts.js'
import { allPacks, getPack, validatePack, regionLabel, REGION_INDEX, DEFAULT_REGION_ID } from '../regions/registry.js'
import { currentRegionId, setRegion } from '../regions/current.js'
import { regionData } from '../regions/data.js'
import { CITY } from '../config/env.js'
import { RIDE_APPS, SCOOTER_DAY } from './tripRules.js'
import * as pudSeed from '../data/puducherrySeed.js'
import { parseRetryAfter, waitText } from '../state/rateLimit.js'
import { isDue } from '../state/outbox.js'
import { placeFacts, freshness, confidence, matchRequirements, makeObservation, lastConfirmed, reportAllowed, detailText } from './accessFacts.js'
import { fillOrDrop, fromBundled, withMenus, hasMenu, normDish, chapterOf, dishOffers, signatureDishes, tableTicket, menuChapters, moods as eatMoods, MIN_PRICED_DISHES } from '../eat/eatModel.js'
import { restaurantMenus as eatMenus } from '../data/restaurantMenus.js'
import { ootyFoodSpots, spotPrice } from '../data/ootyFoodSpots.js'
import dishPhotoCredits from '../data/img/dishes/credits.json' with { type: 'json' }
import placePhotoCreditsJson from '../data/img/places/credits.json' with { type: 'json' }
import { ENTRANCE, entranceFor } from '../data/entranceFees.js'
import { suggestPlaces, slotOf, exposure } from './suggest.js'
import { MENU_SNAPSHOT_INFO } from '../data/menus/index.js'
import { indiaRestrosCity } from '../eat/eatData.js'
import { readFileSync } from 'node:fs'

const PROMENADE = { lat: 11.9338, lng: 79.8342 }

export function runSelfTest() {
  const results = []
  const check = (label, cond, detail) => {
    results.push({ label, pass: Boolean(cond) })
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`, detail ?? '')
  }

  check('Seed counts', places.length >= 12 && facilities.length === 10 && benchmarks.length >= 15 && sampleBills.length === 2,
    { places: places.length, facilities: facilities.length, benchmarks: benchmarks.length })
  check('≥1 closed facility', facilities.filter((f) => !f.is_open).length >= 1)
  check('3 places with a story', places.filter((p) => p.story).length === 3)

  const fair = evaluateFairPrice('filter_coffee', 30, {}, benchmarks)
  check('Coffee ₹30 is within range', fair.verdict === 'Within Expected Range', fair)
  const slight = evaluateFairPrice('masala_dosa', 140, {}, benchmarks)
  check('Dosa ₹140 is slightly above', slight.verdict === 'Slightly Above Range', slight.pct_over + '%')
  const peak = evaluateFairPrice('masala_dosa', 140, { isPeakOrPremium: true }, benchmarks)
  check('Dosa ₹140 at a premium venue is within', peak.verdict === 'Within Expected Range', peak.fair_max)
  const auto = evaluateFairPrice('auto_rickshaw', 250, { km: 4 }, benchmarks)
  check('Auto ₹250 for 4 km is significantly above', auto.verdict === 'Significantly Above Local Rates', auto)
  const none = evaluateFairPrice('souvenir_handicraft', 300, {}, benchmarks)
  check('Souvenir has insufficient data (sample 2)', none.verdict === 'Insufficient Data')
  check('Advice never says scam/cheat', ![fair, slight, auto, none].some((r) => /scam|cheat/i.test(r.advice)))

  const bill = explainBill(sampleBills[1].lines, benchmarks)
  check('Inflated bill flags service charge', bill.lines.some((l) => l.kind === 'service_charge'))
  check('Inflated bill flags seafood platter', bill.lines.find((l) => /seafood/i.test(l.name))?.verdict === 'Significantly Above Local Rates')
  check('GST shown as Tax', bill.lines.find((l) => /gst/i.test(l.name))?.verdict === 'Tax')
  const fairBill = explainBill(sampleBills[0].lines, benchmarks)
  check('Fair bill has no flags', fairBill.flagged_count === 0, fairBill.lines.map((l) => `${l.name}: ${l.verdict}`))

  const ranked = rankFacilities(facilities, PROMENADE, 'wheelchair')
  check('Wheelchair ranking puts an open accessible place first', ranked[0].is_open && ranked[0].meets_profile, ranked[0].name)
  const closedToilet = rankFacilities(facilities, PROMENADE, []).find((f) => f.id === 'fac-toilet-02')
  const alt = recommendedAlternative(closedToilet, rankFacilities(facilities, PROMENADE, []))
  check('Closed toilet has an open toilet as alternative', alt?.type === 'toilet' && alt.is_open, alt?.name)

  const saved = places.filter((p) => ['arikamedu', 'serenity-beach', 'bharathi-park'].includes(p.id))
  const comfort = comfortScore(saved, facilities, 'wheelchair')
  check('Comfort score is 0–100 with weakest stops', comfort.score >= 0 && comfort.score <= 100 && comfort.weakest.length > 0, comfort.score)

  const quiet = buildFeed(places, { mode: 'quiet', userLocation: PROMENADE })
  check('Quiet feed only has calm places', quiet.every((p) => p.peace_score >= 7 || p.is_hidden_gem))
  const popular = buildFeed(places, { mode: 'popular', userLocation: PROMENADE })
  const picks = places.filter((p) => p.featured_rank != null).length
  check('Popular feed: team picks first, in their order', popular.slice(0, picks).every((p, i) => p.featured_rank === i + 1), popular.slice(0, 3).map((p) => p.name))
  check('Popular feed: after the picks, every 4th card is lesser-known', popular[picks + 3]?.popularity_score < 50, popular[picks + 3]?.name)
  const stays = buildFeed(places, { categories: ['stay'] })
  check('Where to stay filter shows only stays, each with a stay type', stays.length >= 4 && stays.every((p) => p.category === 'stay' && p.stay_type), stays.map((p) => p.name))
  const exp = buildFeed(places, { categories: ['experience'] })
  check('Experiences filter: pottery, bamboo, sailing, surfing, scuba', ['pottery-workshop', 'bamboo-workshop', 'sunset-yacht-sailing', 'surfing-serenity', 'scuba-diving'].every((id) => exp.some((p) => p.id === id)), exp.map((p) => p.name))
  check('Every card in a group says which group', places.filter((p) => p.collections).every((p) => p.collections[0]?.length > 3))
  check('Tips show for one chosen category only', tipsFor(['stay']).length === 2 && tipsFor(['food', 'stay']).length === 0 && /Rock Beach/.test(tipsFor(['stay'])[0][1]))
  const prices = (id) => places.find((p) => p.id === id)?.est_spend_inr
  check('Team budgets: Surguru ₹100–250, scuba ₹5,000–8,000, sunrise date free', prices('family-tiffin-mission-st').max === 250 && prices('scuba-diving').min === 5000 && prices('beach-sunrise-date').max === 0)
  // §1.4 evidence-based verification
  const p3 = { id: 'y', name: 'Y', access_facts: [{ key: 'seating', value: 'yes', source_type: 'community', observed_at: '2026-12-10', confirmations: 0 }] }
  const same = [1, 2, 3].map((i) => ({ ...makeObservation({ placeId: 'y', attribute: 'seating', value: 'yes', kind: 'confirm', reporterId: 'u1', now: new Date(`2026-12-1${i}T10:00:00Z`) }) }))
  check('The same person confirming three times counts once', placeFacts(p3, same, new Date('2026-12-18T12:00:00Z').getTime()).find((f) => f.key === 'seating').confirmations === 1)
  check('A change to a safety-critical fact goes to moderation', makeObservation({ placeId: 'y', attribute: 'ramp', value: 'no', kind: 'change', currentValue: 'yes' }).moderation === 'pending'
    && makeObservation({ placeId: 'y', attribute: 'shade', value: 'yes', kind: 'change', currentValue: 'unknown' }).moderation === 'none')
  const today = [makeObservation({ placeId: 'y', attribute: 'ramp', value: 'no', reporterId: 'u1' })]
  check('One report per fact per person per day', !reportAllowed(today, { reporterId: 'u1', placeId: 'y', attribute: 'ramp' }).ok && reportAllowed(today, { reporterId: 'u2', placeId: 'y', attribute: 'ramp' }).ok)
  check('Ramp details are kept with the report', detailText(makeObservation({ placeId: 'y', attribute: 'ramp', value: 'partial', detail: { gradient: 'Steep', condition: 'Damaged' } }).detail).includes('Steep'))
  check('Closed shops are gone (Kasha Ki Aasha, Handmade Paper Factory)', !places.some((p) => /kasha|handmade paper/i.test(p.name)))

  const now = Date.now()
  const reports = [0, 1, 2].map((i) => ({ target_id: 'x', issue: 'closed', created_at: new Date(now - i * 3600e3).toISOString(), reporter_trust: 0.55 }))
  check('3 fresh reports verify a closure', summarizeReports(reports.slice(0, 3), 'x', 'closed', now).verified)
  check('1 report needs more', !summarizeReports(reports.slice(0, 1), 'x', 'closed', now).verified)

  const bus = evaluateFairPrice('town_bus', 15, { km: 7 }, benchmarks)
  check('Bus ₹15 for 7 km is within range', bus.verdict === 'Within Expected Range', bus)
  const cab = evaluateFairPrice('cab', 400, { km: 6 }, benchmarks)
  check('Cab ₹400 for 6 km is significantly above', cab.verdict === 'Significantly Above Local Rates', cab.fair_max)
  check('Legacy presets map to the merged need', toNeeds(['senior', 'visual', 'none']).join() === 'senior_visual')
  check('Several needs combine', needsLabel(['wheelchair', 'senior_visual']) === 'Wheelchair + Senior citizens')
  const goubert = places.find((p) => p.id === 'goubert-market')
  check('Multi-need place check lists every reason', placeMeetsProfile(goubert, ['wheelchair', 'senior_visual']).reason.split(';').length === 2)

  // ---- Trip planner ----
  const opts = (n, needs = []) => legOptions({ km: 6, driveMinutes: 18, people: n, needs, benchmarks })
  const o1 = opts(1); const o4 = opts(4); const o7 = opts(7)
  const get = (o, id) => o.find((x) => x.id === id)
  check('Group of 4 needs 2 autos, 1 cab', get(o4, 'auto').vehicles === 2 && get(o4, 'cab').vehicles === 1)
  check('Group of 7 needs 2 SUVs and pays 7 bus tickets', get(o7, 'suv').vehicles === 2 && get(o7, 'bus').total.min === get(o1, 'bus').total.min * 7)
  check('Metro is marked unavailable in Puducherry', get(o1, 'metro').available === false)
  check('Wheelchair user: no bus, auto or bike taxi', ['bus', 'auto', 'bike'].every((id) => !get(opts(2, ['wheelchair']), id).available) && get(opts(2, ['wheelchair']), 'cab').available)
  check('Solo 6 km: recommended ride is not an SUV or a rented scooter', !['suv', 'walk', 'scooter'].includes(recommendMode(o1)) && recommendMode(o4) !== 'scooter', [recommendMode(o1), recommendMode(o4)])
  check('Short 1 km hop: walking is recommended', recommendMode(legOptions({ km: 1, driveMinutes: 4, people: 2, benchmarks })) === 'walk')
  const apps = compareRideApps(6, 18, 5)
  check('Ride apps sorted cheapest first and 5 people need 2 cabs', apps.every((a, i) => i === 0 || !a.available || apps[i - 1].total.min <= a.total.min) && apps.find((a) => a.id === 'uber-go').vehicles === 2)
  check('Food: premium for 3 people × 2 meals', foodCost({ tier: 'premium' }, 3, 2).min === 600 * 6)
  check('₹700 per person is a premium budget', tierForAmount(700) === 'premium')
  const wt = { lat: 11.9335, lng: 79.8335 }
  check('White Town has local and luxury restaurants', restaurantsNear(wt, restaurants, { tier: 'local' }).length >= 2 && restaurantsNear(wt, restaurants, { tier: 'luxury' }).length >= 2)
  check('Area guide found for White Town and Auroville', areaFor(wt, areas)?.must_try.length > 0 && areaFor({ lat: 12.006, lng: 79.81 }, areas)?.id === 'auroville')
  const tot = planTotals({
    stops: [{ name: 'A', stay_min: 0 }, { name: 'B', stay_min: 60, eat: true }, { name: 'C', stay_min: 30 }],
    legs: [{ option: get(o4, 'auto') }, { option: get(o4, 'cab') }], people: 4, budget: { tier: 'local' }, start: '09:00',
  })
  check('Trip total adds transport, food, waits and stays', tot.total_min === get(o4, 'auto').minutes + 60 + get(o4, 'cab').minutes + 30 && tot.meals === 1 && tot.food.min === 80 * 4 && tot.total.min === tot.transport.min + tot.food.min, tot)

  // ---- Town buses ----
  const P = (id) => places.find((p) => p.id === id)
  const bp = (a, b, t, n = 1) => busPlan({ from: P(a), to: P(b), departMin: toMinutes(t), routes: busRoutes, people: n, benchmarks })
  const toParadise = bp('white-town', 'paradise-beach', '10:00', 2)
  check('White Town → Paradise: Cuddalore Road bus (22A…) to Chunnambar', toParadise.available && toParadise.routes_label.includes('22A') && /Chunnambar/.test(toParadise.summary), toParadise.summary)
  // live clock: Puducherry time, whatever the device's time zone
  const utc = new Date('2026-12-16T10:05:09Z')
  check('Clock: 10:05 UTC is 3:35 PM in Puducherry', cityParts(utc).minutes === 15 * 60 + 35 && cityHHMM(utc) === '15:35' && /^3:35:09 PM$/.test(cityTime(utc)))
  check('Clock: just after midnight IST is 00:xx, not 24:xx', cityHHMM(new Date('2026-12-16T18:40:00Z')) === '00:10')
  check('Late at night: no bus, says the last bus time', !bp('white-town', 'paradise-beach', '21:45').available && /[Ll]ast bus 8:40 PM/.test(bp('white-town', 'paradise-beach', '21:45').reason))
  check('Inside the old town: too short for a bus', !bp('promenade-beach', 'white-town', '09:00').available)
  check('Villianur → Arikamedu: two buses, change at the bus stand', bp('villianur-temple', 'arikamedu', '11:00').segments.filter((x) => x.kind === 'bus').length === 2)
  const tm = busTiming(busRoutes.find((r) => r.id === 'railway'), toMinutes('03:00'))
  check('Before the first bus: wait until the first one', tm.available && /First bus 4:00 AM/.test(tm.text), tm.text)
  const withBus = legOptions({ km: 9, driveMinutes: 25, people: 2, benchmarks, bus: toParadise }).find((o) => o.id === 'bus')
  check('Bus option carries the route plan', withBus.available && withBus.bus_plan && /22A/.test(withBus.note))

  // structured accessibility facts (plan §1.2–1.4)
  const NOW = new Date('2026-12-18T12:00:00Z').getTime()
  const promenade = places.find((p) => p.id === 'promenade-beach') || places[0]
  const pf = placeFacts(promenade, [], NOW)
  check('Facts: 11 attributes, missing ones stay "unknown"', pf.length === 11 && pf.find((f) => f.key === 'lift').value === 'unknown' && pf.find((f) => f.key === 'hearing_support').value === 'unknown')
  check('Facts: seed estimates are Unverified, never Current', pf.filter((f) => f.value !== 'unknown').every((f) => f.status === 'unverified'))
  const toilet = facilities.find((f) => f.type === 'toilet' && !f.accessibility.wheelchair)
  check('Facts: a facility\'s default "false" is not turned into "No"', placeFacts(toilet, [], NOW).every((f) => f.value !== 'no'))
  const lift = { key: 'lift', value: 'yes', source_type: 'team_survey', observed_at: '2026-11-03', confirmations: 2 }
  const door = { key: 'door_width', value: 'yes', source_type: 'team_survey', observed_at: '2026-11-03', confirmations: 2 }
  check('Freshness: a lift seen 45 days ago needs reconfirmation, a door is still current', freshness(lift, NOW) === 'needs_reconfirmation' && freshness(door, NOW) === 'current')
  check('Freshness: lift report goes Outdated after two windows', freshness({ ...lift, observed_at: '2026-09-01' }, NOW) === 'outdated')
  check('Confidence decays faster for lifts than doors', confidence(lift, NOW) < confidence(door, NOW), { lift: confidence(lift, NOW), door: confidence(door, NOW) })
  const p2 = { id: 'x', name: 'X', access_facts: [{ key: 'ramp', value: 'yes', source_type: 'team_survey', observed_at: '2026-12-10', confirmations: 1 }] }
  const change = { ...makeObservation({ placeId: 'x', attribute: 'ramp', value: 'no', kind: 'change', now: new Date('2026-12-17T09:00:00Z') }) }
  const ramp = placeFacts(p2, [change], NOW).find((f) => f.key === 'ramp')
  check('Change report: fact becomes Disputed, old value and history kept', ramp.status === 'disputed' && ramp.value === 'yes' && ramp.reported_change.value === 'no' && ramp.history.length === 1)
  const confirm = makeObservation({ placeId: 'x', attribute: 'ramp', value: 'yes', kind: 'confirm', now: new Date('2026-12-18T09:00:00Z') })
  const ramp2 = placeFacts(p2, [confirm], NOW).find((f) => f.key === 'ramp')
  check('Confirmation raises confidence and sets last confirmed', ramp2.confirmations === 2 && ramp2.confidence > placeFacts(p2, [], NOW).find((f) => f.key === 'ramp').confidence && lastConfirmed([ramp2]).startsWith('2026-12-18'))
  const m = matchRequirements(pf, ['step_free_entrance', 'lift', 'hearing_support'])
  check('Requirements: unknowns are counted as "not known", not as met or not met', m.total === 3 && m.unknown.length === 2)

  // price fairness wording (plan §5.3–5.4)
  const few = evaluateFairPrice('x', 300, {}, [{ item_key: 'x', item_name: 'X', min_inr: 100, max_inr: 150, median_inr: 120, sample_size: 4, source_label: 'Menus', unit: 'per_item' }])
  check('Few prices: result is labelled indicative and shows the median', few.indicative === true && few.median_inr === 120)
  check('Under 3 prices: no verdict at all', evaluateFairPrice('x', 300, {}, [{ item_key: 'x', min_inr: 100, max_inr: 150, sample_size: 2 }]).verdict === 'Insufficient Data')
  check('Advice never accuses the business', !/overcharg|cheat|scam|rip.?off/i.test(few.advice), few.advice)

  // §4.3 place identity
  const dupA = { id: 'a1', name: 'Café des Arts', lat: 11.93525, lng: 79.83310, address: '' }
  const dupB = { id: 'menu-7', name: 'Cafe Des Arts (White Town)', lat: 11.93535, lng: 79.83318, source_label: 'Menu dataset', hours: '8 AM – 10 PM' }
  const other = { id: 'b2', name: 'Le Club', lat: 11.93530, lng: 79.83315 }
  const merged = dedupePlaces([dupA, dupB, other])
  check('Dedupe: spelling and "(White Town)" variants 15 m apart become one place with both sources', merged.length === 2 && merged[0].sources.length === 2 && merged[0].merged_ids.includes('menu-7') && merged[0].hours === '8 AM – 10 PM')
  check('Dedupe: a different name at the same spot stays separate', !samePlace(dupA, other) && nameSimilarity('Le Café', 'Le Club') < 0.85)
  check('Dedupe: same name 5 km apart stays separate', !samePlace(dupA, { ...dupA, id: 'far', lat: 11.98 }))
  check('Dedupe: the bundled places have no accidental merges', dedupePlaces(places).length === places.length)

  // §4.1 route-level information
  const line = [[11.9300, 79.8300], [11.9300, 79.8400]] // ~1.09 km east-west
  const onIt = { id: 'x1', type: 'steps', lat: 11.93008, lng: 79.8350, observed_at: new Date().toISOString() }
  const offIt = { id: 'x2', type: 'steps', lat: 11.9306, lng: 79.8350, observed_at: new Date().toISOString() }
  const found = barriersOnRoute(line, [onIt, offIt])
  check('Route: a barrier 9 m from the line counts, one 67 m away does not', found.length === 1 && found[0].id === 'x1' && Math.abs(found[0].along - 0.5) < 0.02)
  check('Route: point halfway along is in the middle', Math.abs(haversine(pointAlong(line, 0.5), { lat: 11.93, lng: 79.835 })) < 5 && distanceToRoute({ lat: 11.93, lng: 79.835 }, line).distance_m < 1)
  const v0 = routeVerdict([], { wheelchair: true })
  const v1 = routeVerdict(found, { wheelchair: true })
  check('Route: never called "accessible"; no reports says "not surveyed"', !/accessible/i.test(v0.text + v1.text) && /not been surveyed/.test(v0.text) && v1.level === 'warn')

  // §4.2 clustering
  const cl = clusterScreenPoints([{ id: 1, x: 0, y: 0 }, { id: 2, x: 20, y: 10 }, { id: 3, x: 300, y: 0 }], 46)
  check('Clustering: two close pins group, a far one stays alone', cl.length === 2 && cl[0].ids.length === 2 && cl[1].ids.length === 1)

  // §6.2 cited, rule-based report summary
  const nowS = Date.parse('2026-12-18T12:00:00Z')
  const obsS = [
    { id: 'o1', place_id: 'pX', attribute: 'ramp', value: 'yes', kind: 'confirm', observed_at: '2026-12-15T10:00:00Z', reporter_id: 'u1', has_photo: true },
    { id: 'o2', place_id: 'pX', attribute: 'ramp', value: 'yes', kind: 'confirm', observed_at: '2026-12-16T10:00:00Z', reporter_id: 'u1' },
    { id: 'o3', place_id: 'pX', attribute: 'seating', value: 'partial', kind: 'change', observed_at: '2026-12-01T10:00:00Z', reporter_id: 'u2' },
    { id: 'o4', place_id: 'pY', attribute: 'ramp', value: 'no', kind: 'change', observed_at: '2026-12-16T10:00:00Z', reporter_id: 'u3' },
  ]
  const sumS = summarizeObservations('pX', obsS, nowS)
  check('Report summary: cites ids and dates, one report per person, other places left out', sumS.count === 2 && sumS.sentences.every((x) => x.citations.length && x.citations.every((c) => c.observed_at)) && !JSON.stringify(sumS).includes('o4'))
  const clashS = summarizeObservations('pX', [...obsS, { id: 'o5', place_id: 'pX', attribute: 'ramp', value: 'no', kind: 'change', observed_at: '2026-12-17T10:00:00Z', reporter_id: 'u9' }], nowS)
  check('Report summary: disagreeing reports say so, never a guess', clashS.sentences.find((x) => x.key === 'ramp').conflict === true && summarizeObservations('none', obsS, nowS).insufficient)

  // Improvement 1: friendly 429 handling
  const t0 = Date.parse('2026-12-21T10:00:00Z')
  check('Retry-After: seconds, HTTP date, missing and nonsense all give a sane wait', parseRetryAfter('45', t0) === 45 && parseRetryAfter('Mon, 21 Dec 2026 10:02:00 GMT', t0) === 120 && parseRetryAfter(null, t0) === 30 && parseRetryAfter('soon', t0) === 30 && parseRetryAfter('0', t0) === 1 && parseRetryAfter('999999', t0) === 3600)
  check('Wait text reads naturally', waitText(1) === '1 second' && waitText(45) === '45 seconds' && waitText(60) === '1 minute' && waitText(61) === '2 minutes')
  check('Outbox holds an item until the server says it may retry', isDue({}, t0) && !isDue({ next_try_at: '2026-12-21T10:01:00Z' }, t0) && isDue({ next_try_at: '2026-12-21T09:59:00Z' }, t0))

  // Region packs (Tamil Nadu item 1): every pack valid; Puducherry identical to the old constants
  const packs = allPacks()
  const bad = packs.map((p) => [p.id, validatePack(p)]).filter(([, e]) => e.length)
  check('Region packs: all 12 listed and every pack passes the schema rules', packs.length === 12 && REGION_INDEX.regions.length === 12 && !bad.length, JSON.stringify(bad).slice(0, 200))
  check('Region packs: Puducherry is the default and first; every live region has bundled places, every planned one has none', DEFAULT_REGION_ID === 'puducherry' && packs[0].id === 'puducherry' && packs.filter((p) => p.status === 'live').map((p) => p.id).join() === packs.filter((p) => regionData(p.id).places.length).map((p) => p.id).join() && ['puducherry', 'mahabalipuram', 'madurai', 'rameswaram', 'kanyakumari', 'ooty', 'kodaikanal'].every((id) => getPack(id).status === 'live'))
  check('Region packs: planned regions hold no data at all (every dataset Not known)', packs.filter((p) => p.status === 'planned').every((p) => Object.values(p.datasets).every((d) => d.status === 'not_known' && d.provenance.verification === 'not_known') && !p.transport && !p.booking))
  check('Region packs: every planned map centre is sourced (Wikidata, CC0) and inside its bounds', packs.filter((p) => p.status === 'planned').every((p) => /wikidata\.org\/wiki\/Q\d+/.test(p.map.provenance.source_url) && p.map.provenance.licence === 'CC0 1.0' && !validatePack(p).length))
  const pud = getPack('puducherry')
  check('Golden: map centre, zoom, bounds and search area are the old constants', JSON.stringify(CITY) === JSON.stringify({ name: 'Puducherry', center: { lat: 11.9338, lng: 79.8342 }, zoom: 15, bounds: [[11.8, 79.68], [12.06, 79.92]] })
    && JSON.stringify(pud.map.search_rect) === JSON.stringify({ west: 79.68, south: 11.8, east: 79.92, north: 12.06 }))
  const OLD_RIDE_APPS = [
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
  check('Golden: ride-app estimates, scooter rent, bus fallback and metro note unchanged', JSON.stringify(RIDE_APPS) === JSON.stringify(OLD_RIDE_APPS) && SCOOTER_DAY.min === 300 && SCOOTER_DAY.max === 450
    && pud.transport.fallback_bus_fare.min === 8 && pud.transport.fallback_bus_fare.max === 12 && pud.transport.metro_note === 'Puducherry has no metro. The town bus is the closest option'
    && compareRideApps(5, 15, 2).length === 10 && pud.transport.provenance.verification === 'unverified')
  const OLD_LINKS = ['https://www.redbus.in/bus-tickets/chennai-to-pondicherry', 'https://www.tnstc.in', 'https://www.redbus.in/bus-tickets/pondicherry-to-chennai', 'https://www.tnstc.in',
    'https://www.redbus.in/buses/pondicherry-bus-tickets', 'https://www.redbus.com/bus-travels/puducherry-road-transport-corporation-prtc', 'https://www.abhibus.com/operator/5917/prtc']
  check('Golden: bus booking journeys and links unchanged', pud.booking.trips.map((t) => t.label).join('|') === 'Chennai → Puducherry|Puducherry → Chennai|Other cities (Bengaluru, Karaikal…)'
    && JSON.stringify(pud.booking.trips.flatMap((t) => t.links.map((l) => l.url))) === JSON.stringify(OLD_LINKS))
  check('Golden: Puducherry wording unchanged', regionLabel(pud, 'discover_title') === 'Discover Puducherry' && regionLabel(pud, 'clock_place') === 'Puducherry' && regionLabel(pud, 'ask_scope') === 'Anywhere in Puducherry'
    && regionLabel(pud, 'sample_bill') === 'Or try a sample Puducherry bill' && regionLabel(pud, 'pilot_note') === 'Pilot city: Puducherry' && regionLabel(pud, 'start_place') === 'Promenade')
  check('Region data: Puducherry uses its original datasets; Chennai has only its own places (never Puducherry\'s)', regionData('puducherry').places === pudSeed.places && regionData('puducherry').benchmarks === pudSeed.benchmarks
    && regionData('chennai').places.length > 0 && regionData('chennai').places.every((p) => p.region === 'chennai') && regionData('chennai').benchmarks.length === 0 && regionData('nowhere').places.length === 0 && getPack('nowhere') === null && getPack('__proto__') === null)
  check('Region flag off: always Puducherry, switching is ignored', currentRegionId() === 'puducherry' && setRegion('chennai') === false && currentRegionId() === 'puducherry')
  check('Labels for a planned region are plain and honest', regionLabel(getPack('chennai'), 'discover_title') === 'Discover Chennai' && regionLabel(getPack('madurai'), 'ask_scope') === 'Anywhere in Madurai')

  // Eat guide (flag VITE_FEATURE_EAT_GUIDE): only restaurants with menus; unknown prices never count
  const eatAll = eatMenus.map((r) => fromBundled(r))
  const eatRs = withMenus(eatAll)
  check('Eat: only restaurants with a priced menu are kept', eatRs.length === eatAll.filter((r) => r.dishes.filter((d) => d.price != null).length >= MIN_PRICED_DISHES).length
    && !hasMenu({ dishes: [{ price: 10 }, { price: 20 }, { price: null }] }) && hasMenu({ dishes: [{ price: 10 }, { price: 20 }, { price: 30 }] }) && eatRs.length > 0)
  check('Eat: a missing or bad price stays null, never 0', normDish({ name: 'X', price: null }).price === null && normDish({ name: 'X', price: '₹ 120' }).price === 120
    && normDish({ name: 'X', price: 0 }).price === null && normDish({ name: 'X', price: -5 }).price === null && normDish({ name: 'X', veg: 'unknown' }).veg === null)
  const tk = tableTicket({ a: { dish: { name: 'a', price: 160 }, qty: 2 }, b: { dish: { name: 'b', price: null }, qty: 1 }, c: { dish: { name: 'c', price: 350 }, qty: 1 } })
  check('Eat: table total adds priced dishes only and lists the rest apart', tk.total === 670 && tk.items === 4 && tk.unpriced.join() === 'b')
  const eatFew = dishOffers([{ id: '1', name: 'A', dishes: [{ name: 'Masala Dosa', price: 90 }] }, { id: '2', name: 'B', dishes: [{ name: 'Dosa', price: 60 }] }], 'dosa')
  const eatThree = dishOffers([1, 2, 3].map((i) => ({ id: String(i), name: `R${i}`, dishes: [{ name: 'Dosa', price: i * 50 }] })), 'dosa')
  check('Eat: dish search is cheapest first; typical price only with 3+ menus', eatFew.offers.map((o) => o.dish.price).join() === '60,90' && eatFew.typical === null && eatThree.typical === 100)
  check('Eat: chapters come from what the restaurant wrote', chapterOf('Veg 65 Starters', 'Gobi 65') === 'starters' && chapterOf('Milk Chai', 'Masala Chai') === 'drinks' && chapterOf('', 'Chicken Biryani') === 'rice' && chapterOf('', 'Zzz') === 'more')
  const sig = signatureDishes(eatRs, 8)
  check('Eat: spinning-table dishes are real menu lines with prices, one per restaurant', sig.length === 8 && sig.every((p) => p.dish.price != null && p.restaurant.dishes.includes(p.dish)) && new Set(sig.map((p) => p.restaurant.id)).size === 8)
  check('Eat: every menu-book page holds each dish exactly once', eatRs.every((r) => menuChapters(r).reduce((n, c) => n + c.dishes.length, 0) === r.dishes.length))
  check('Eat: moods only group restaurants that fit, 2 or more', eatMoods(eatRs).every((m) => m.restaurants.length >= 2 && m.restaurants.every(m.test)))

  check('Ooty food spots: 19 unique places, team-list source, checked ones name an https source', ootyFoodSpots.length === 19 && new Set(ootyFoodSpots.map((x) => x.id)).size === 19
    && new Set(ootyFoodSpots.map((x) => x.name.toLowerCase())).size === 19 && ootyFoodSpots.every((x) => !x.checked || (x.checked.length && x.checked.every((c) => c.url.startsWith('https://')) && x.checked_note)))
  check('Ooty food spots: no price is made up; unknown says so', spotPrice({}) === 'Price not known' && spotPrice({ from: 80 }) === 'From ₹80' && spotPrice({ for_two: 1200, price: { min: 1, max: 2 } }) === 'About ₹1,200 for two'
    && ootyFoodSpots.filter((x) => !x.price && !x.from && !x.for_two).map((x) => x.id).join() === 'iyengar-bakery-ooty,tea-factory-ooty,crown-bakery-ooty,hyderabad-biryani-house-ooty')
  const est = fillOrDrop({ dishes: [
    { name: 'Gobi 65', price: 160, chapter: 'starters' }, { name: 'Chilli Paneer', price: 200, chapter: 'starters' }, { name: 'Paneer 65', price: null, chapter: 'starters' },
    { name: 'Mystery Shake', price: null, chapter: 'drinks' }, { name: 'Tea', price: 20, chapter: 'drinks' }] })
  const estDish = est.dishes.find((d) => d.name === 'Paneer 65')
  check('Eat: an unpriced dish is estimated from the same menu section, or removed', estDish?.price === 180 && estDish.estimate === true
    && !est.dishes.some((d) => d.name === 'Mystery Shake') && est.dishes.length === 4 && eatRs.every((r) => r.dishes.every((d) => d.price != null)))
  check('Eat: estimates never count as real prices', !hasMenu({ dishes: [{ price: 10 }, { price: 20 }, { price: 30, estimate: true }] })
    && dishOffers([{ id: '1', name: 'A', dishes: [{ name: 'Dosa', price: 90, estimate: true }] }], 'dosa').count === 0
    && tableTicket({ a: { dish: { name: 'a', price: 100, estimate: true }, qty: 1 } }).estimated === true)
  const photoCredits = Object.entries(dishPhotoCredits)
  check('Dish photos: every one credited, CC0 / public domain / CC BY / CC BY-SA only, with its Commons page', photoCredits.length >= 60
    && photoCredits.every(([, c]) => /^(CC0|CC BY(-SA)?( [\d.]+)?|Public domain)$/i.test(c.licence) && !/\b(NC|ND)\b/.test(c.licence)
      && c.author && c.file && /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(c.source_url)))
  const byId = (id) => [...places, ...pudSeed.featuredPlaces].find((p) => p.id === id)
  check('Entrance: fee shown in ₹, free says free, unknown says Not known, none for restaurants', entranceFor(byId('botanical-garden'))?.short === 'Entrance ₹20'
    && entranceFor(byId('promenade-beach'))?.short === 'Free entrance'
    && places.filter((p) => p.category === 'food').every((p) => entranceFor(p) === null)
    && places.filter((p) => ['heritage', 'beach', 'nature', 'spiritual', 'hidden_gem'].includes(p.category) && !ENTRANCE[p.id] && entranceFor(p)).every((p) => entranceFor(p).long === 'Entrance fee: Not known'))
  const mdPack = getPack('madurai'), [[mdS, mdW], [mdN, mdE]] = mdPack.map.bounds
  check('Madurai: 27 places, each inside the map bounds, linking its Wikipedia article, with no spend or score invented',
    mdPlaces.length === 27 && mdPlaces.every((p) => p.region === 'madurai' && p.lat > mdS && p.lat < mdN && p.lng > mdW && p.lng < mdE
      && /^https:\/\/en\.wikipedia\.org\/wiki\//.test(p.website) && p.est_spend_inr === null && !p.is_hidden_gem && p.short_desc)
    && new Set(mdPlaces.map((p) => p.id)).size === 27 && mdPlaces.filter((p) => p.photo.file).every((p) => placePhotoCreditsJson[p.id]))
  const rmPack = getPack('rameswaram'), [[rmS, rmW], [rmN, rmE]] = rmPack.map.bounds
  check('Rameswaram: 17 places inside the map bounds, each with a sourced position and link, no spend invented, Wikipedia or a marked note',
    rmPlaces.length === 17 && new Set(rmPlaces.map((p) => p.id)).size === 17 && rmPlaces[0].id === 'rm-ramanathaswamy-temple'
    && rmPlaces.every((p) => p.region === 'rameswaram' && p.lat > rmS && p.lat < rmN && p.lng > rmW && p.lng < rmE && p.est_spend_inr === null
      && /^https:\/\/www\.(wikidata|openstreetmap)\.org\//.test(p.location_source)
      && (/^https:\/\/en\.wikipedia\.org\/wiki\//.test(p.website) ? /Wikipedia/.test(p.source_label) : /OpenStreetMap/.test(p.source_label) && p.website === p.location_source))
    && rmPlaces.filter((p) => p.photo.file).every((p) => placePhotoCreditsJson[p.id]))
  const kkPack = getPack('kanyakumari'), [[kkS, kkW], [kkN, kkE]] = kkPack.map.bounds
  check('Kanyakumari: 21 places inside the map bounds, each with a sourced position and link, no spend invented, Wikipedia or a marked note',
    kkPlaces.length === 21 && new Set(kkPlaces.map((p) => p.id)).size === 21 && kkPlaces[0].id === 'kk-vivekananda-rock-memorial'
    && kkPlaces.every((p) => p.region === 'kanyakumari' && p.lat > kkS && p.lat < kkN && p.lng > kkW && p.lng < kkE && p.est_spend_inr === null
      && /^https:\/\/(www\.wikidata\.org|www\.openstreetmap\.org|en\.wikipedia\.org)\//.test(p.location_source)
      && (/^Wikipedia/.test(p.source_label) ? /^https:\/\/en\.wikipedia\.org\/wiki\//.test(p.website) : /Yatra Pulse note/.test(p.source_label)))
    && kkPlaces.filter((p) => p.photo.file).every((p) => placePhotoCreditsJson[p.id]))
  const otPack = getPack('ooty'), [[otS, otW], [otN, otE]] = otPack.map.bounds
  check('Ooty: 31 places (8 from the team sheet) inside the map bounds, each with a sourced position and link, no spend invented, Wikipedia or a marked note',
    otPlaces.length === 31 && new Set(otPlaces.map((p) => p.id)).size === 31 && otPlaces[0].id === 'ot-government-botanical-garden'
    && otPlaces.every((p) => p.region === 'ooty' && p.lat > otS && p.lat < otN && p.lng > otW && p.lng < otE && p.est_spend_inr === null
      && /^https:\/\/www\.(wikidata|openstreetmap)\.org\//.test(p.location_source)
      && (/^Wikipedia/.test(p.source_label) ? /^https:\/\/en\.wikipedia\.org\/wiki\//.test(p.website) : /Yatra Pulse (note|team list)/.test(p.source_label)))
    && otPlaces.filter((p) => p.source_label === 'Yatra Pulse team list').length === 9 && otPlaces.filter((p) => p.is_hidden_gem).length === 11
    && otPlaces.filter((p) => p.photo.file).every((p) => placePhotoCreditsJson[p.id]))
  const kdPack = getPack('kodaikanal'), [[kdS, kdW], [kdN, kdE]] = kdPack.map.bounds
  check('Kodaikanal: 24 places (23 from the team sheet, Kumbakarai Falls left out as outside Kodaikanal), inside the bounds, sourced, no spend invented',
    kdPlaces.length === 24 && new Set(kdPlaces.map((p) => p.id)).size === 24 && kdPlaces[0].id === 'kd-kodaikanal-lake'
    && !kdPlaces.some((p) => /kumbakarai/i.test(p.name)) && kdPlaces.filter((p) => p.source_label === 'Yatra Pulse team list').length === 23
    && kdPlaces.every((p) => p.region === 'kodaikanal' && p.lat > kdS && p.lat < kdN && p.lng > kdW && p.lng < kdE && p.est_spend_inr === null && /^https:\/\//.test(p.website)
      && (p.location_approx ? p.location_source === null : /^https:\/\/www\.(wikidata|openstreetmap)\.org\//.test(p.location_source)))
    && kdPlaces.filter((p) => p.location_approx).length === 1 && kdPlaces.filter((p) => p.photo.file).every((p) => placePhotoCreditsJson[p.id]))
  const genBad = Object.entries(GENERATED).flatMap(([rid, list]) => {
    const [[s, w], [n, e]] = getPack(rid).map.bounds
    return list.filter((p) => !(p.region === rid && p.lat > s && p.lat < n && p.lng > w && p.lng < e && p.est_spend_inr === null && p.short_desc
      && /^https:\/\/www\.(wikidata|openstreetmap)\.org\//.test(p.location_source) && /^https:\/\//.test(p.website)
      && (/Yatra Pulse team list/.test(p.source_label) ? /^https:\/\/www\.(openstreetmap|wikidata)\.org\//.test(p.location_source)
        : /OpenStreetMap/.test(p.source_label) ? /openstreetmap/.test(p.website) : /^https:\/\/en\.wikipedia\.org\/wiki\//.test(p.website))
      && (!p.photo.file || placePhotoCreditsJson[p.id]))).map((p) => p.id)
  })
  check('Pipeline regions (Chennai, Thanjavur, Coimbatore, Yercaud, Courtallam): every place sourced, inside its map, credited, no spend invented',
    ['chennai', 'thanjavur', 'coimbatore', 'yercaud', 'courtallam'].every((r) => GENERATED[r]?.length && getPack(r).status === 'live')
    && new Set(Object.values(GENERATED).flat().map((p) => p.id)).size === Object.values(GENERATED).flat().length && !genBad.length, genBad.join(','))
  const yc = GENERATED.yercaud || [], ycTeam = yc.filter((p) => p.source_label === 'Yatra Pulse team list')
  check("Yercaud team sheet: 6 places added (OSM position, the sheet's line), labels and notes on the 4 it shares, Pakoda Point not a second place",
    yc.length === 14 && ycTeam.length === 6 && yc.filter((p) => p.etiquette_note).length === 10 && !yc.some((p) => /pakoda/i.test(p.name))
    && ['yc-ladys-seat', 'yc-pagoda-point', 'yc-kiliyur-falls', 'yc-manjakuttai-sunrise-view-point'].every((id) => yc.find((p) => p.id === id)?.tags.length), `${yc.length}/${ycTeam.length}`)
  const cb = GENERATED.coimbatore || [], cbC = getPack('coimbatore').map.center
  const cbKm = (p) => Math.hypot((p.lat - cbC.lat) * 111, (p.lng - cbC.lng) * 111 * Math.cos(cbC.lat * Math.PI / 180))
  check('Coimbatore city-only sheet: 22 places added, all places within 15 km of the centre, VOC toy train and Anthoniar Church not repeated',
    cb.length === 36 && cb.filter((p) => p.source_label === 'Yatra Pulse team list').length === 22 && cb.every((p) => cbKm(p) <= 15)
    && !cb.some((p) => /toy train|anthoniar/i.test(p.name)), `${cb.length}, farthest ${Math.max(...cb.map(cbKm)).toFixed(1)} km`)
  const tj = GENERATED.thanjavur || [], tjTeam = tj.filter((p) => /Yatra Pulse team list/.test(p.source_label))
  check('Thanjavur district sheet: 30 places added, Wikipedia text credited where used, palace museums not repeated',
    tj.length === 47 && tjTeam.length === 30 && tjTeam.filter((p) => /^Wikipedia/.test(p.source_label)).every((p) => /^https:\/\/en\.wikipedia\.org\/wiki\//.test(p.website))
    && !tj.some((p) => /royal palace museum|sangeetha/i.test(p.name)), `${tj.length}/${tjTeam.length}`)
  const snaps = Object.keys(MENU_SNAPSHOT_INFO).map((id) => [id, JSON.parse(readFileSync(new URL(`../data/menus/${id}.json`, import.meta.url)))])
  check('Menu copies: one per region, its own city only, every restaurant with 3+ priced dishes and its IndiaRestros page; Kanyakumari asks for "kanniyakumari"',
    snaps.length >= 9 && !snaps.some(([id]) => id === 'puducherry') && indiaRestrosCity('kanyakumari') === 'kanniyakumari' && indiaRestrosCity('madurai') === 'madurai'
    && snaps.every(([id, d]) => d.region === id && d.city === indiaRestrosCity(id) && d.items.length === MENU_SNAPSHOT_INFO[id].restaurants && /^\d{4}-\d{2}-\d{2}$/.test(d.as_of)
      && d.items.every((r) => r.city === d.city && /^https:\/\/indiarestros\.com\//.test(r.source_url) && r.dishes.filter((x) => x.price != null).length >= 3 && !('phone' in r))),
    snaps.map(([id, d]) => `${id}:${d.items.length}`).join(' '))
  const allIds = new Set(allRegionPlaces().map((p) => p.id))
  check('Verification ledger: every entry is a real place with a date and passed position + text checks; verified places carry it',
    Object.entries(VERIFIED).every(([id, v]) => allIds.has(id) && /^\d{4}-\d{2}-\d{2}$/.test(v.checked) && v.position && v.text)
    && allRegionPlaces().filter((p) => p.region && p.data_status === 'verified').every((p) => p.verification && VERIFIED[p.id]), String(Object.keys(VERIFIED).length))
  check('Entrance: every fee names a place that exists and a source', Object.entries(ENTRANCE).every(([id, e]) => (byId(id) || mbPlaces.some((p) => p.id === id)) && e.source?.label && (e.free || e.adult > 0)))
  const ids = (r) => r.suggestions.map((x) => x.place.id)
  const cat = (id) => places.find((p) => p.id === id)?.category
  const likedBeaches = places.filter((p) => p.category === 'beach').slice(0, 2).map((p) => p.id)
  const dryEarly = suggestPlaces({ places, likedIds: likedBeaches, startHour: 6, weather: { rain_chance: 5, temp_c: 26 } })
  const wetEarly = suggestPlaces({ places, likedIds: likedBeaches, startHour: 6, weather: { rain_chance: 85, temp_c: 26 } })
  check('Suggest: saved beaches + dry early start → another beach on top, never a saved place, stay or restaurant',
    cat(ids(dryEarly)[0]) === 'beach' && !ids(dryEarly).some((id) => likedBeaches.includes(id) || ['stay', 'food'].includes(cat(id))), ids(dryEarly).join(','))
  check('Suggest: rain likely → no open-air places, indoor ones say why', wetEarly.suggestions.every((x) => exposure(x.place) !== 'outdoor')
    && wetEarly.suggestions.some((x) => x.facts.some((f) => /rain is likely \(85%\)/.test(f))), ids(wetEarly).join(','))
  const again = suggestPlaces({ places, likedIds: likedBeaches, startHour: 6, weather: { rain_chance: 5, temp_c: 26 } })
  check('Suggest: same input → same list (no randomness); every pick has a reason', ids(again).join() === ids(dryEarly).join() && dryEarly.suggestions.every((x) => x.facts.length > 0))
  check('Suggest: nothing saved → still suggests, weather unknown is fine', suggestPlaces({ places, likedIds: [], startHour: 10, weather: null }).suggestions.length > 0)
  check('Suggest: start time → part of day', slotOf(6) === 'early' && slotOf(9) === 'morning' && slotOf(13) === 'midday' && slotOf(18) === 'evening' && slotOf(22) === 'night')
  check('Place photos: every bundled one credited with a free licence and its Commons page', Object.values(placePhotoCreditsJson).length >= 40
    && Object.values(placePhotoCreditsJson).every((c) => /· (CC0|CC BY(-SA)? [\d.]+|Public domain)$/i.test(c.credit) && /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(c.link)))
  check('Needs: Parents + Baby removed, Senior citizens label, old saved value dropped', needsLabel(['senior_visual']) === 'Senior citizens' && needsLabel(['parent']) === 'Standard')
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} checks passed`)
  return { passed: results.length - failed, failed }
}

// Auto-run under Node
if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('selfTest.js')) {
  const { failed } = runSelfTest()
  process.exitCode = failed ? 1 : 0
}
