import { describe, it, expect } from 'vitest'
import { appLinks, orderModes, appsFor, orderText } from './orderApps.js'

const r = {
  name: 'Test Mess',
  order: {
    links: {
      zomato: 'https://www.zomato.com/puducherry/test-mess',
      swiggy: 'https://www.swiggy.com/restaurants/test-mess-123',
      swiggy_dineout: 'https://www.swiggy.com/restaurants/pondicherry/white-town/test-mess-123/dineout',
      magicpin: 'http://magicpin.in/insecure',
      eatsure: 'https://evil.example.com/eatsure.com',
    },
    service: { delivery: true, takeaway: null, dine_in: false },
  },
}
const order = {
  Dosa: { dish: { name: 'Dosa', price: 90 }, qty: 2, at: 1 },
  Special: { dish: { name: 'Special', price: null }, qty: 1, at: 2 },
}

describe('order apps', () => {
  it('keeps only https links on the app’s own domain', () => {
    expect(appLinks(r).map((a) => a.id)).toEqual(['zomato', 'swiggy'])
  })
  it('reports modes as offered / not offered / not known', () => {
    expect(orderModes(r).map((m) => [m.id, m.offered])).toEqual([['delivery', true], ['takeaway', null], ['dine_in', false]])
  })
  it('sends dine-in on Swiggy to the Dineout page', () => {
    expect(appsFor(r, 'dine_in').find((a) => a.id === 'swiggy').url).toContain('/dineout')
    expect(appsFor(r, 'delivery').find((a) => a.id === 'swiggy').url).not.toContain('/dineout')
  })
  it('copies the same dishes and total, unknown prices stay unknown', () => {
    const t = orderText(r, order, 'delivery')
    expect(t).toContain('Test Mess · Delivery')
    expect(t).toContain('2 × Dosa - ₹180')
    expect(t).toContain('1 × Special (price not known)')
    expect(t).toContain('Menu total: ₹180')
  })
  it('no links means no apps', () => {
    expect(appLinks({ name: 'x' })).toEqual([])
  })
})
