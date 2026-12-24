import { describe, it, expect } from 'vitest'
import { walkOrder, routeLengthM } from './walkRoute.js'
import { places } from '../data/mahabalipuramPlaces.js'

const pt = (id, lat, lng) => ({ id, lat, lng })
describe('walkOrder', () => {
  it('starts at the first stop and visits each stop once', () => {
    const s = [pt('a', 0, 0), pt('c', 0, 0.02), pt('b', 0, 0.01), pt('d', 0, 0.03)]
    expect(walkOrder(s).map((p) => p.id)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('is shorter than the spreadsheet order for the Mahabalipuram walk, and deterministic', () => {
    const stops = places.filter((p) => p.walk_order != null && !p.location_approx).sort((a, b) => a.walk_order - b.walk_order)
    const r = walkOrder(stops)
    expect(r[0].name).toBe('Shore Temple')
    expect(new Set(r.map((p) => p.id)).size).toBe(stops.length)
    expect(routeLengthM(r)).toBeLessThan(routeLengthM(stops) * 0.6)
    expect(walkOrder(stops).map((p) => p.id)).toEqual(r.map((p) => p.id))
  })
})
