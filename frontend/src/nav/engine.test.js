import { describe, it, expect } from 'vitest'
import { prepareRoute, progress, nextAnnouncement, currentBanner, shouldReroute, haversine, bearing, formatDistance, formatDuration, project } from './engine.js'
import { normalizeDirections, directionsUrl, googleMapsUrl } from './mapbox.js'

// A 2-leg route: 400 m east, then 300 m north (Puducherry). Steps as Mapbox would send them.
const A = [79.8300, 11.9300]
const B = [79.8300 + 400 / (111320 * Math.cos((11.93 * Math.PI) / 180)), 11.9300]
const C = [B[0], 11.9300 + 300 / 111320]
const raw = {
  code: 'Ok',
  routes: [{
    distance: 700, duration: 140,
    geometry: { coordinates: [A, B, C] },
    legs: [{
      annotation: { congestion: ['low', 'heavy'] },
      steps: [
        { distance: 400, duration: 80, name: 'Beach Road', maneuver: { instruction: 'Head east on Beach Road', type: 'depart', modifier: '', location: A },
          voiceInstructions: [{ distanceAlongGeometry: 400, announcement: 'Head east on Beach Road, then turn left.' }, { distanceAlongGeometry: 100, announcement: 'In 100 metres, turn left onto Rue Dumas.' }],
          bannerInstructions: [{ distanceAlongGeometry: 400, primary: { text: 'Rue Dumas', type: 'turn', modifier: 'left' } }] },
        { distance: 300, duration: 60, name: 'Rue Dumas', maneuver: { instruction: 'Turn left onto Rue Dumas', type: 'turn', modifier: 'left', location: B },
          voiceInstructions: [{ distanceAlongGeometry: 300, announcement: 'Continue for 300 metres.' }, { distanceAlongGeometry: 30, announcement: 'You have arrived at your destination.' }],
          bannerInstructions: [{ distanceAlongGeometry: 300, primary: { text: 'You will arrive', type: 'arrive', modifier: '' } }] },
        { distance: 0, duration: 0, name: '', maneuver: { instruction: 'You have arrived', type: 'arrive', modifier: '', location: C }, voiceInstructions: [], bannerInstructions: [] },
      ],
    }],
  }],
}

describe('mapbox directions', () => {
  it('normalizes the response without inventing anything', () => {
    const r = normalizeDirections(raw)
    expect(r.distance).toBe(700)
    expect(r.steps).toHaveLength(3)
    expect(r.steps[0].voice[1]).toEqual({ at: 100, text: 'In 100 metres, turn left onto Rue Dumas.' })
    expect(r.steps[0].banners[0].text).toBe('Rue Dumas')
    expect(r.congestion).toEqual(['low', 'heavy'])
    expect(() => normalizeDirections({ code: 'Ok', routes: [] })).toThrow(/No road route/)
  })
  it('builds the request with traffic, steps and voice', () => {
    const u = directionsUrl(A, C, 'driving-traffic', { heading: 92 }, 'pk.test')
    expect(u).toContain('/directions/v5/mapbox/driving-traffic/79.830000,11.930000;')
    for (const p of ['steps=true', 'voice_instructions=true', 'banner_instructions=true', 'annotations=congestion', 'voice_units=metric', 'bearings=92%2C45%3B', 'access_token=pk.test']) expect(u).toContain(p)
    expect(directionsUrl(A, C, 'walking', {}, 'pk.test')).not.toContain('annotations')
  })
  it('Google Maps handoff uses the official URL', () => {
    expect(googleMapsUrl({ lat: 11.93, lng: 79.83 }, 'walking')).toBe('https://www.google.com/maps/dir/?api=1&destination=11.93%2C79.83&travelmode=walking')
    expect(googleMapsUrl({ lat: 1, lng: 2 })).toContain('travelmode=driving')
  })
})

describe('navigation engine', () => {
  const route = prepareRoute(normalizeDirections(raw))
  it('measures the line', () => {
    expect(route.length).toBeGreaterThan(695)
    expect(route.length).toBeLessThan(705)
    expect(Math.round(route.steps[1].start)).toBeGreaterThan(395)
    expect(Math.round(haversine(A, B))).toBe(400)
    expect(Math.round(bearing(A, B))).toBe(90)
  })
  it('tracks progress, next turn and time left', () => {
    const mid = [A[0] + (B[0] - A[0]) / 2, A[1]]
    const p = progress(route, mid, 10)
    expect(p.stepIndex).toBe(0)
    expect(Math.round(p.toTurn)).toBe(200)
    expect(Math.abs(p.left - 500)).toBeLessThan(3)
    expect(Math.round(p.timeLeft)).toBe(100) // 40 s of step 1 + 60 s of step 2
    expect(p.offRoute).toBe(false)
    expect(p.arrived).toBe(false)
  })
  it('flags off route beyond 40 m or 1.5× accuracy', () => {
    const off = [A[0] + (B[0] - A[0]) / 2, A[1] + 60 / 111320]
    expect(Math.round(project(route, off).offset)).toBe(60)
    expect(progress(route, off, 10).offRoute).toBe(true)
    expect(progress(route, off, 50).offRoute).toBe(false)
  })
  it('speaks each Mapbox line once, newest only', () => {
    const spoken = new Set()
    const at = (m) => progress(route, [A[0] + (B[0] - A[0]) * (m / 400), A[1]], 5)
    expect(nextAnnouncement(route, at(5), spoken)).toBe('Head east on Beach Road, then turn left.')
    expect(nextAnnouncement(route, at(100), spoken)).toBe(null)
    expect(nextAnnouncement(route, at(320), spoken)).toBe('In 100 metres, turn left onto Rue Dumas.')
    expect(nextAnnouncement(route, at(330), spoken)).toBe(null)
    // jumped past both lines of a fresh run: only the nearest one is spoken
    expect(nextAnnouncement(route, at(350), new Set())).toBe('In 100 metres, turn left onto Rue Dumas.')
  })
  it('shows the banner for the next turn', () => {
    const p = progress(route, [A[0] + (B[0] - A[0]) * 0.5, A[1]], 5)
    expect(currentBanner(route, p)).toMatchObject({ text: 'Rue Dumas', modifier: 'left' })
  })
  it('arrives at the end', () => {
    const p = progress(route, C, 8)
    expect(p.arrived).toBe(true)
    expect(p.left).toBeLessThan(1)
  })
  it('re-routes only after 3 misses and 10 s', () => {
    const off = { offRoute: true }
    let st = {}
    st = shouldReroute(st, off, 100000); expect(st.go).toBe(false)
    st = shouldReroute(st, off, 101000); expect(st.go).toBe(false)
    st = shouldReroute(st, off, 102000); expect(st.go).toBe(true)
    st = shouldReroute(st, off, 103000); st = shouldReroute(st, off, 104000); st = shouldReroute(st, off, 105000)
    expect(st.go).toBe(false) // within 10 s of the last one
    expect(shouldReroute({ misses: 2, lastAt: 0 }, { offRoute: false }, 200000).misses).toBe(0)
  })
  it('formats plainly', () => {
    expect(formatDistance(37)).toBe('35 m')
    expect(formatDistance(1234)).toBe('1.2 km')
    expect(formatDistance(23456)).toBe('23 km')
    expect(formatDuration(65)).toBe('1 min')
    expect(formatDuration(3900)).toBe('1 h 05 min')
    expect(formatDistance(undefined)).toBe('Not known')
  })
})
