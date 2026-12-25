// A suggested walking order through a set of stops: nearest neighbour from the first stop, then 2-opt to remove
// crossings. Plain deterministic code (same input, same route). Distances are straight lines, so the line on the
// map is an order to visit, not street directions.
import { haversine } from './geo.js'

const d = (a, b) => haversine({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng })
const length = (r) => r.slice(1).reduce((t, p, i) => t + d(r[i], p), 0)

/** stops[0] is the start. → the same stops in visiting order (an open path). */
export function walkOrder(stops) {
  if (stops.length < 3) return [...stops]
  const left = stops.slice(1)
  const route = [stops[0]]
  while (left.length) {
    const last = route[route.length - 1]
    let best = 0
    for (let i = 1; i < left.length; i++) if (d(last, left[i]) < d(last, left[best])) best = i
    route.push(left.splice(best, 1)[0])
  }
  for (let improved = true, rounds = 0; improved && rounds < 50; rounds++) {
    improved = false
    for (let i = 1; i < route.length - 2; i++) {
      for (let k = i + 1; k < route.length - 1; k++) {
        const before = d(route[i - 1], route[i]) + d(route[k], route[k + 1])
        const after = d(route[i - 1], route[k]) + d(route[i], route[k + 1])
        if (after + 1e-6 < before) { route.splice(i, k - i + 1, ...route.slice(i, k + 1).reverse()); improved = true }
      }
    }
  }
  return route
}

export const routeLengthM = length
