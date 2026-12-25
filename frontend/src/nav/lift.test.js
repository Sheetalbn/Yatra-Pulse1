import { describe, it, expect } from 'vitest'
import { inGeometry, circlePolygon } from './lift.js'
import { weatherWords, aqiBand } from '../api/weatherNow.js'

describe('destination lift', () => {
  const sq = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] }
  it('finds the building that holds the point, not its courtyard', () => {
    expect(inGeometry([2, 2], sq)).toBe(true)
    expect(inGeometry([5, 5], sq)).toBe(false)
    expect(inGeometry([12, 2], sq)).toBe(false)
    expect(inGeometry([2, 2], { type: 'MultiPolygon', coordinates: [sq.coordinates] })).toBe(true)
    expect(inGeometry([2, 2], { type: 'Point', coordinates: [2, 2] })).toBe(false)
  })
  it('plinth is a closed ring of the asked radius', () => {
    const c = circlePolygon(11.93, 79.83, 16, 32).geometry.coordinates[0]
    expect(c[0]).toEqual(c.at(-1))
    expect(Math.round((c[8][1] - 11.93) * 111320)).toBe(16)
  })
})

describe('weather words and AQI bands', () => {
  it('maps WMO codes plainly', () => {
    expect(weatherWords(0)).toBe('Clear')
    expect(weatherWords(2)).toBe('Partly cloudy')
    expect(weatherWords(63)).toBe('Rain')
    expect(weatherWords(95)).toBe('Thunderstorm')
    expect(weatherWords(null)).toBe('')
  })
  it('uses the US EPA bands', () => {
    expect(aqiBand(42).label).toBe('Good')
    expect(aqiBand(87).label).toBe('Moderate')
    expect(aqiBand(130).label).toBe('Unhealthy for some')
    expect(aqiBand(null)).toBe(null)
  })
})
