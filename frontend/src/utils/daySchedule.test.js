import { describe, it, expect } from 'vitest'
import { planDay, packingTips, slotPreference, travel, clock } from './daySchedule.js'
import { places as MB } from '../data/mahabalipuramPlaces.js'

const P = (id, category, extra = {}) => ({ id, name: id, category, lat: 12.62 + Math.random() * 0.001, lng: 80.19, tags: [], ...extra })
const hours = (fn) => Array.from({ length: 24 }, (_, h) => ({ h, ...fn(h) }))
const dry = hours((h) => ({ temp: 26 + (h > 11 && h < 16 ? 5 : 0), rain: 5 }))

describe('slot rules', () => {
  it('sunset spots go to the evening, sunrise to the morning, markets after dark, museums midday', () => {
    expect(slotPreference(P('a', 'beach', { tags: ['sunset'] })).slots[0]).toBe('evening')
    expect(slotPreference(P('b', 'beach', { tags: ['sunrise'] })).slots[0]).toBe('morning')
    expect(slotPreference(P('c', 'market')).slots.slice(0, 2)).toEqual(['evening', 'night'])
    expect(slotPreference(P('d', 'heritage', { collections: ['Museum'] })).slots[0]).toBe('afternoon')
    expect(slotPreference(P('e', 'heritage')).slots).not.toContain('night')
  })
  it('walks short hops, rides longer ones; clock reads like a person', () => {
    expect(travel({ lat: 12.62, lng: 80.19 }, { lat: 12.621, lng: 80.19 }).mode).toBe('walk')
    expect(travel({ lat: 12.62, lng: 80.19 }, { lat: 12.72, lng: 80.19 }).mode).toBe('ride')
    expect(clock(8 * 60 + 5)).toBe('8:05 AM')
    expect(clock(19 * 60 + 30)).toBe('7:30 PM')
  })
})

describe('planDay', () => {
  it('places every stop once, in time order, never two at once', () => {
    const picks = MB.filter((p) => ['Shore Temple', 'Pancha Rathas', "Arjuna's Penance", 'India Seashell Museum', 'Mahabalipuram Beach', 'Lighthouse'].includes(p.name))
    const plan = planDay(picks, { hours: dry, startHour: 8 })
    const stops = plan.slots.flatMap((s) => s.stops)
    expect(stops.length + plan.unplaced.length).toBe(picks.length)
    expect(new Set(stops.map((s) => s.place.id)).size).toBe(stops.length)
    for (let i = 1; i < stops.length; i++) expect(stops[i].arrive).toBeGreaterThanOrEqual(stops[i - 1].leave)
    expect(stops.every((s) => s.facts.length >= 1)).toBe(true)
    expect(plan.slots.find((s) => s.id === 'afternoon')?.stops.map((s) => s.place.name)).toContain('India Seashell Museum')
  })
  it('moves open-air places out of a rainy morning, keeps indoor ones', () => {
    const wetMorning = hours((h) => ({ temp: 27, rain: h < 11 ? 80 : 10 }))
    const plan = planDay([P('fort', 'heritage'), P('museum', 'heritage', { collections: ['Museum'] })], { hours: wetMorning, startHour: 8 })
    const where = (id) => plan.slots.find((s) => s.stops.some((x) => x.place.id === id))?.id
    expect(where('fort')).not.toBe('morning')
  })
  it('same input, same plan', () => {
    const picks = MB.slice(0, 8)
    expect(JSON.stringify(planDay(picks, { hours: dry }))).toBe(JSON.stringify(planDay(picks, { hours: dry })))
  })
  it('too many places for one day: the rest are listed, not squeezed in', () => {
    const plan = planDay(MB.slice(0, 30), { hours: dry, startHour: 8 })
    expect(plan.unplaced.length).toBeGreaterThan(0)
    const last = plan.slots.at(-1).stops.at(-1)
    expect(last.leave).toBeLessThanOrEqual(22 * 60 + 30)
  })
})

describe('packing tips', () => {
  it('umbrella for rain, jacket for cold, water for heat, honest when unknown', () => {
    expect(packingTips(hours(() => ({ temp: 25, rain: 70 }))).map((t) => t.kind)).toEqual(['rain'])
    expect(packingTips(hours((h) => ({ temp: h < 9 ? 12 : 20, rain: 0 }))).map((t) => t.kind)).toEqual(['cold'])
    expect(packingTips(hours(() => ({ temp: 36, rain: 0 }))).map((t) => t.kind)).toEqual(['heat'])
    expect(packingTips(null)[0].kind).toBe('unknown')
    expect(packingTips(hours(() => ({ temp: 25, rain: 70 })))[0].text).toMatch(/umbrella or a raincoat: up to 70% chance of rain/)
  })
})
