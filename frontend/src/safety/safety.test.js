import { describe, it, expect, beforeEach, vi } from 'vitest'

// node has no localStorage: a small in-memory one for these tests
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

const { normalizePhone, formatPhone, addContact, contacts, removeContact, _resetContacts, MAX_CONTACTS } = await import('./contacts.js')
const { locateOnce, watch, lastKnown, saveLastKnown, clearLastKnown, ageText } = await import('./location.js')
const { locationMessage, whatsappLink, mapLink, directionsLinks } = await import('./share.js')
const { parseNearby, findNearby, overpassQuery, addressOf, phonesOf, savedNearby, distanceText } = await import('./nearby.js')
const { helplinesFor, telHref, HELPLINES } = await import('./numbers.js')

beforeEach(() => { store.clear(); _resetContacts() })

describe('phone numbers', () => {
  it('accepts Indian mobiles in the usual ways and rejects bad ones', () => {
    for (const s of ['9876543210', '098765 43210', '91 98765 43210', '+91-98765-43210', '0091 9876543210']) expect(normalizePhone(s)).toBe('+919876543210')
    for (const s of ['', '12345', '1234567890', '+1', 'abc']) expect(normalizePhone(s)).toBeNull()
    expect(normalizePhone('+44 20 7946 0958')).toBe('+442079460958')
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210')
  })
})

describe('trusted contacts', () => {
  it('saves on the device, refuses duplicates and bad input, and removes', () => {
    expect(addContact({ name: '', phone: '9876543210' }).ok).toBe(false)
    expect(addContact({ name: 'Amma', phone: '123' }).ok).toBe(false)
    const r = addContact({ name: 'Amma', phone: '98765 43210', relation: 'Mother' })
    expect(r.ok).toBe(true)
    expect(addContact({ name: 'Mum again', phone: '+919876543210' }).error).toMatch(/already saved/)
    expect(JSON.parse(store.get('yp:safety:contacts'))[0]).toMatchObject({ name: 'Amma', phone: '+919876543210', relation: 'Mother' })
    removeContact(r.contact.id)
    expect(contacts()).toEqual([])
  })
  it(`stops at ${MAX_CONTACTS}`, () => {
    for (let i = 0; i < MAX_CONTACTS; i++) expect(addContact({ name: `P${i}`, phone: `98765432${String(i).padStart(2, '0')}` }).ok).toBe(true)
    expect(addContact({ name: 'One more', phone: '9123456789' }).ok).toBe(false)
  })
})

const geoOk = (lat = 11.93, lng = 79.83, accuracy = 12.4, timestamp = 1798182000000) => ({
  getCurrentPosition: (ok) => ok({ coords: { latitude: lat, longitude: lng, accuracy }, timestamp }),
  watchPosition: vi.fn((ok) => { ok({ coords: { latitude: lat, longitude: lng, accuracy }, timestamp }); return 7 }),
  clearWatch: vi.fn(),
})

describe('location', () => {
  it('saves every good fix as the last known location', async () => {
    const r = await locateOnce(geoOk())
    expect(r).toMatchObject({ ok: true, fix: { lat: 11.93, lng: 79.83, accuracy: 12 } })
    expect(lastKnown()).toMatchObject({ lat: 11.93, lng: 79.83, at: 1798182000000 })
    clearLastKnown()
    expect(lastKnown()).toBeNull()
  })
  it('reports denied, unavailable, timeout and unsupported without touching the saved fix', async () => {
    saveLastKnown({ lat: 1, lng: 2, accuracy: 5, at: 100 })
    for (const [code, name] of [[1, 'denied'], [2, 'unavailable'], [3, 'timeout']]) {
      const r = await locateOnce({ getCurrentPosition: (_ok, err) => err({ code }) })
      expect(r).toEqual({ ok: false, code: name })
    }
    expect(await locateOnce(null)).toEqual({ ok: false, code: 'unsupported' })
    expect(lastKnown()).toMatchObject({ lat: 1, lng: 2, at: 100 })
  })
  it('watch keeps saving and can be stopped', () => {
    const geo = geoOk(12, 80)
    const seen = []
    const stop = watch((f) => seen.push(f), null, geo)
    expect(seen[0]).toMatchObject({ lat: 12, lng: 80 })
    stop()
    expect(geo.clearWatch).toHaveBeenCalledWith(7)
  })
  it('says how old a fix is', () => {
    const now = 1_000_000_000
    expect(ageText(now - 20_000, now)).toBe('just now')
    expect(ageText(now - 5 * 60_000, now)).toBe('5 min ago')
    expect(ageText(now - 3 * 3_600_000, now)).toBe('3 h ago')
  })
})

describe('sharing', () => {
  const fix = { lat: 11.934567, lng: 79.830123, accuracy: 15, at: Date.UTC(2026, 11, 25, 7, 5) }
  it('a current location says so; a last known one never claims to be live', () => {
    const live = locationMessage(fix, { live: true })
    expect(live).toMatch(/This is my location at/)
    expect(live).not.toMatch(/LAST KNOWN/)
    const last = locationMessage(fix, { live: false })
    expect(last).toMatch(/LAST KNOWN location, recorded at/)
    expect(last).toMatch(/I may have moved since/)
    for (const m of [live, last]) {
      expect(m).toContain('https://www.google.com/maps?q=11.934567,79.830123')
      expect(m).toMatch(/not a live tracker/)
      expect(m).toMatch(/about 15 m/)
    }
    expect(locationMessage(null)).toBeNull()
  })
  it('builds WhatsApp click-to-chat links (number in digits, text encoded)', () => {
    expect(whatsappLink('+91 98765 43210', 'Hi & bye')).toBe('https://wa.me/919876543210?text=Hi%20%26%20bye')
    expect(whatsappLink('', 'x')).toBe('https://wa.me/?text=x')
    expect(whatsappLink('+919876543210')).toBe('https://wa.me/919876543210')
    expect(mapLink({ lat: 1, lng: 2 })).toBe('https://www.google.com/maps?q=1.000000,2.000000')
    const d = directionsLinks({ lat: 1, lng: 2 }, { lat: 3, lng: 4 })
    expect(d.google).toBe('https://www.google.com/maps/dir/?api=1&destination=1.000000,2.000000')
    expect(d.osm).toContain('openstreetmap.org/directions?engine=fossgis_osrm_car&route=3.00000%2C4.00000%3B1.00000%2C2.00000')
  })
})

describe('helplines', () => {
  it('112 first; Tamil Nadu numbers only in Tamil Nadu; every number names its source', () => {
    expect(helplinesFor('Tamil Nadu')[0].number).toBe('112')
    expect(helplinesFor('Tamil Nadu').map((h) => h.number)).toEqual(expect.arrayContaining(['108', '181', '1363']))
    expect(helplinesFor('Puducherry (Union Territory)').map((h) => h.number)).not.toContain('108')
    expect(HELPLINES.every((h) => h.source && /^https:\/\//.test(h.url))).toBe(true)
    expect(telHref('1800-11-1363')).toBe('tel:1800111363')
  })
})

const OVERPASS = {
  elements: [
    { type: 'node', id: 1, lat: 11.935, lon: 79.831, tags: { amenity: 'police', name: 'Grand Bazaar Police Station', 'addr:street': 'Mission Street', 'addr:city': 'Puducherry', phone: '0413 2336363' } },
    { type: 'way', id: 2, center: { lat: 11.94, lon: 79.84 }, tags: { amenity: 'hospital', name: 'General Hospital', emergency: 'yes', 'contact:phone': '+91 413 2336050; 108' } },
    { type: 'node', id: 3, lat: 11.9341, lon: 79.8301, tags: { amenity: 'police' } },
    { type: 'node', id: 4, lat: 11.95, lon: 79.85, tags: { amenity: 'fire_station', name: 'Fire Station' } },
    { type: 'node', id: 5, lat: 11.95, lon: 79.85, tags: { shop: 'bakery', name: 'Not a service' } },
    { type: 'node', id: 1, lat: 11.935, lon: 79.831, tags: { amenity: 'police', name: 'duplicate' } },
  ],
}
const from = { lat: 11.934, lng: 79.83 }

describe('nearby services', () => {
  it('keeps only OpenStreetMap facts, nearest first, and never invents a name, address or phone', () => {
    const r = parseNearby(OVERPASS, from)
    expect(r.police.map((p) => p.id)).toEqual(['node/3', 'node/1'])
    expect(r.police[0]).toMatchObject({ name: null, address: null, phones: [] })
    expect(r.police[1]).toMatchObject({ name: 'Grand Bazaar Police Station', address: 'Mission Street, Puducherry', phones: ['0413 2336363'] })
    expect(r.hospital[0]).toMatchObject({ name: 'General Hospital', emergency: true, phones: ['+91 413 2336050', '108'], lat: 11.94, lng: 79.84 })
    expect(r.fire).toHaveLength(1)
    expect(r.pharmacy).toEqual([])
    expect(r.police[1].distance_m).toBeGreaterThan(r.police[0].distance_m)
    expect(addressOf({})).toBeNull()
    expect(phonesOf({ phone: '1' })).toEqual([])
    expect(overpassQuery(from)).toContain('"amenity"="police"')
    expect(distanceText(850)).toBe('850 m')
    expect(distanceText(4321)).toBe('4.3 km')
  })
  it('asks OpenStreetMap, saves the answer, and offline shows the saved list labelled as saved', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => OVERPASS }))
    const ok = await findNearby(from, { fetchImpl, online: true })
    expect(ok.status).toBe('ok')
    expect(fetchImpl.mock.calls[0][0]).toBe('https://overpass-api.de/api/interpreter')
    expect(savedNearby().results.police).toHaveLength(2)
    const off = await findNearby(from, { fetchImpl, online: false })
    expect(off).toMatchObject({ status: 'saved', saved: true, reason: 'offline' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
  it('tries the second mirror, then says it is unavailable instead of guessing', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false }))
    expect(await findNearby(from, { fetchImpl, online: true })).toEqual({ status: 'unavailable', reason: 'source-down' })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(await findNearby(null, { fetchImpl })).toEqual({ status: 'unavailable', reason: 'no-location' })
  })
})
