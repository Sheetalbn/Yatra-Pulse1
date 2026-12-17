// Quick sanity check of the business rules on seed data.
// Run:  node src/utils/selfTest.js     (or import runSelfTest() in the browser console)
import { places, facilities, benchmarks, sampleBills } from '../data/puducherrySeed.js'
import { evaluateFairPrice, explainBill } from './priceRules.js'
import { rankFacilities, recommendedAlternative, comfortScore } from './mobilityRules.js'
import { buildFeed } from './feedRules.js'
import { summarizeReports } from './trustRules.js'
import { toNeeds, needsLabel } from './needs.js'
import { placeMeetsProfile } from './mobilityRules.js'
import { legOptions, recommendMode, compareRideApps, foodCost, restaurantsNear, areaFor, planTotals, tierForAmount, busPlan, busTiming, toMinutes } from './tripRules.js'
import { areas, restaurants, busRoutes } from '../data/tripSeed.js'
import { cityParts, cityHHMM, cityTime } from '../state/clock.js'

const PROMENADE = { lat: 11.9338, lng: 79.8342 }

export function runSelfTest() {
  const results = []
  const check = (label, cond, detail) => {
    results.push({ label, pass: Boolean(cond) })
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`, detail ?? '')
  }

  check('Seed counts', places.length >= 12 && facilities.length === 12 && benchmarks.length >= 15 && sampleBills.length === 2,
    { places: places.length, facilities: facilities.length, benchmarks: benchmarks.length })
  check('≥2 closed facilities', facilities.filter((f) => !f.is_open).length >= 2)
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
  const closedWc = ranked.find((f) => f.id === 'fac-wctoilet-01')
  const alt = recommendedAlternative(closedWc, ranked)
  check('Closed accessible toilet has an alternative', alt?.id === 'fac-wctoilet-02', alt?.name)

  const saved = places.filter((p) => ['arikamedu', 'serenity-beach', 'bharathi-park'].includes(p.id))
  const comfort = comfortScore(saved, facilities, 'wheelchair')
  check('Comfort score is 0–100 with weakest stops', comfort.score >= 0 && comfort.score <= 100 && comfort.weakest.length > 0, comfort.score)

  const quiet = buildFeed(places, { mode: 'quiet', userLocation: PROMENADE })
  check('Quiet feed only has calm places', quiet.every((p) => p.peace_score >= 7 || p.is_hidden_gem))
  const popular = buildFeed(places, { mode: 'popular', userLocation: PROMENADE })
  check('Popular feed: 4th card is lesser-known', popular[3]?.popularity_score < 50, popular[3]?.name)

  const now = Date.now()
  const reports = [0, 1, 2].map((i) => ({ target_id: 'x', issue: 'closed', created_at: new Date(now - i * 3600e3).toISOString(), reporter_trust: 0.55 }))
  check('3 fresh reports verify a closure', summarizeReports(reports.slice(0, 3), 'x', 'closed', now).verified)
  check('1 report needs more', !summarizeReports(reports.slice(0, 1), 'x', 'closed', now).verified)

  const bus = evaluateFairPrice('town_bus', 15, { km: 7 }, benchmarks)
  check('Bus ₹15 for 7 km is within range', bus.verdict === 'Within Expected Range', bus)
  const cab = evaluateFairPrice('cab', 400, { km: 6 }, benchmarks)
  check('Cab ₹400 for 6 km is significantly above', cab.verdict === 'Significantly Above Local Rates', cab.fair_max)
  check('Legacy presets map to the merged need', toNeeds(['senior', 'visual', 'none']).join() === 'senior_visual')
  check('Several needs combine', needsLabel(['wheelchair', 'parent']) === 'Wheelchair + Parents + Baby')
  const goubert = places.find((p) => p.id === 'goubert-market')
  check('Multi-need place check lists every reason', placeMeetsProfile(goubert, ['wheelchair', 'parent']).reason.split(';').length === 2)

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

  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} checks passed`)
  return { passed: results.length - failed, failed }
}

// Auto-run under Node
if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('selfTest.js')) {
  const { failed } = runSelfTest()
  process.exitCode = failed ? 1 : 0
}
