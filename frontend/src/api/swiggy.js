// Swiggy ordering client (flag VITE_FEATURE_SWIGGY). Talks to the backend's /api/swiggy routes, which use the
// official Swiggy Food MCP server (SWIGGY_MODE=live) or a labelled demo server (SWIGGY_MODE=mock).
// The browser holds only a random session id; Swiggy tokens stay on the server.
// In the offline build (VITE_API_MODE=mock) there is no server, so the same routes run here on the same
// invented "(demo)" restaurants. Demo answers say mock: true and demo order ids start with "MOCK-".
import { API_URL, API_MODE } from '../config/env.js'

const KEY = 'yp:swiggy_sid'
export class SwiggyError extends Error {
  constructor(message, { status = 0, code = null, cart = null } = {}) {
    super(message)
    Object.assign(this, { status, code, cart })
  }
}

export function sessionId() {
  try {
    let v = localStorage.getItem(KEY)
    if (!v || !/^[A-Za-z0-9_-]{32,128}$/.test(v)) {
      const b = crypto.getRandomValues(new Uint8Array(32))
      v = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      localStorage.setItem(KEY, v)
    }
    return v
  } catch {
    return 'session-unavailable-0000000000000000000000'
  }
}

export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

async function req(method, path, body) {
  if (API_MODE === 'mock') return demo(method, path, body)
  let res
  try {
    res = await fetch(`${API_URL}/api/swiggy${path}`, {
      method, headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Swiggy-Session': sessionId() },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new SwiggyError('Could not reach the Yatra Pulse server.', { status: 0 })
  }
  const j = await res.json().catch(() => ({}))
  if (!res.ok) {
    const d = j.detail
    throw new SwiggyError(typeof d === 'string' ? d : d?.message || `Server error ${res.status}`, { status: res.status, code: d?.code, cart: d?.cart })
  }
  return j
}

export const swiggy = {
  status: () => req('GET', '/status'),
  connect: () => req('GET', '/connect'),
  disconnect: () => req('POST', '/disconnect'),
  addresses: () => req('GET', '/addresses'),
  search: (query, addressId) => req('POST', '/search', { query, address_id: addressId }),
  menu: (restaurantId, addressId) => req('GET', `/menu?restaurant_id=${encodeURIComponent(restaurantId)}&address_id=${encodeURIComponent(addressId)}`),
  cart: (addressId) => req('GET', `/cart?address_id=${encodeURIComponent(addressId)}`),
  setCart: (b) => req('POST', '/cart', b),
  paymentOptions: (addressId) => req('GET', `/payment-options?address_id=${encodeURIComponent(addressId)}`),
  checkout: (b) => req('POST', '/checkout', b),
  orders: () => req('GET', '/orders'),
  order: (id) => req('GET', `/orders/${encodeURIComponent(id)}`),
}

/* ------------------------------------------------------------------------------------------------------------
 * Offline demo (VITE_API_MODE=mock only): the backend's demo server and ordering rules, in the browser.
 * Invented restaurants marked "(demo)". Never real.
 * ---------------------------------------------------------------------------------------------------------- */
const R = { 'demo-r1': ['Biryani Point (demo)', 4.3], 'demo-r2': ['Coastal Kitchen (demo)', 4.1], 'demo-r3': ['Green Leaf Tiffin (demo)', 4.5] }
const D = [
  ['demo-i1', 'demo-r1', 'Chicken Biryani', 229, false, true], ['demo-i2', 'demo-r1', 'Mutton Biryani', 329, false, false],
  ['demo-i3', 'demo-r1', 'Veg Biryani', 179, true, false], ['demo-i4', 'demo-r2', 'Chicken Dum Biryani', 249, false, true],
  ['demo-i5', 'demo-r2', 'Fish Curry Meals', 199, false, false], ['demo-i6', 'demo-r2', 'Prawn Biryani', 299, false, false],
  ['demo-i7', 'demo-r3', 'Masala Dosa', 89, true, true], ['demo-i8', 'demo-r3', 'Paneer Biryani', 199, true, false],
  ['demo-i9', 'demo-r3', 'Filter Coffee', 40, true, false],
]
const ADDR = [{ id: 'demo-addr-1', name: 'Hotel (demo address)', address: '12 Demo Street, Puducherry 605001' }]
const STEPS = ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']
const mem = { cart: null, orders: {}, n: 1001 }
const item = ([id, rid, name, price, veg, best]) => ({ name, price, isVeg: veg, menu_item_id: id, inStock: true, restaurant_id: rid, restaurant_name: R[rid][0], rating: R[rid][1], isBestseller: best })

/** Same reading as the backend's rules: dish, budget ("under ₹250"), veg. */
export function parseWish(text) {
  const t = text.toLowerCase()
  const m = /(?:under|below|within|less than|upto|up to|max|<)\s*(?:rs\.?|inr|₹)?\s*(\d{2,5})/.exec(t) || /₹\s*(\d{2,5})/.exec(t)
  const veg = /\b(veg|vegetarian|pure veg)\b/.test(t) && !/\bnon[- ]?veg\b/.test(t)
  const dish = t.replace(/(?:rs\.?|inr|₹)?\s*\d{2,5}/g, ' ').replace(/\bnon[- ]?veg\b/g, ' ').replace(/[^\w\s]/g, ' ')
    .replace(/\b(find|get|order|me|some|a|an|the|please|under|below|within|less|than|upto|up|to|for|near|around|rs|inr|cheap|best|good|veg|vegetarian|pure)\b/g, ' ')
    .replace(/\s+/g, ' ').trim()
  return { dish: dish || t.trim(), max_price: m ? Number(m[1]) : null, veg_only: veg }
}

function cartView() {
  const c = mem.cart
  if (!c) return { cart_id: null, item_count: 0, items: [], pricing: null, restaurant: null, mock: true }
  const items = Object.entries(c.items).map(([id, q]) => { const d = D.find((x) => x[0] === id); return { menu_item_id: id, name: d[2], quantity: q, is_veg: d[4], final_price: d[3] * q } })
  const total = items.reduce((t, i) => t + i.final_price, 0)
  const pricing = { item_total: total, delivery_charge: 35, taxes_and_charges: Math.round(total * 0.05), to_pay: total + 35 + Math.round(total * 0.05) }
  const v = { cart_id: c.id, item_count: items.reduce((t, i) => t + i.quantity, 0), items, pricing, restaurant: { id: c.r, name: R[c.r][0], deliverySubtitle: '30-35 mins (demo)' }, mock: true }
  return { ...v, fingerprint: JSON.stringify([v.cart_id, pricing.to_pay, items.map((i) => [i.menu_item_id, i.quantity, i.final_price])]) }
}

async function demo(method, path, body) {
  await new Promise((r) => setTimeout(r, 150))
  const fail = (message, status, code, cart) => { throw new SwiggyError(message, { status, code, cart }) }
  const [p, q = ''] = path.split('?')
  const params = new URLSearchParams(q)
  if (p === '/status') return { mode: 'mock', connected: true, storage: 'browser', label: 'Demo mode: invented restaurants, not real orders' }
  if (p === '/addresses') return { addresses: ADDR, mock: true }
  if (p === '/search') {
    const w = parseWish(body.query)
    const words = w.dish.split(' ').filter((x) => x.length > 2)
    let hits = D.filter((d) => words.every((x) => d[2].toLowerCase().includes(x.replace(/s$/, '')))).map(item)
    if (w.veg_only) hits = hits.filter((h) => h.isVeg)
    const searched = hits.length
    if (w.max_price) hits = hits.filter((h) => h.price <= w.max_price)
    hits.sort((a, b) => (b.isBestseller - a.isBestseller) || (b.rating - a.rating) || (a.price - b.price))
    const reasons = Object.fromEntries(hits.map((h) => [h.menu_item_id, [`₹${h.price} at ${h.restaurant_name}`, `Rated ${h.rating}`, h.isBestseller && 'A bestseller there', w.max_price && `Within your ₹${w.max_price} budget`].filter(Boolean).join(' · ')]))
    return { wish: w, understood_by: 'rules', items: hits, reasons, searched, mock: true }
  }
  if (p === '/menu') {
    const rid = params.get('restaurant_id')
    return { restaurant: { id: rid, name: R[rid]?.[0] }, categories: [{ name: 'Recommended', items: D.filter((d) => d[1] === rid).map(item) }], mock: true }
  }
  if (p === '/cart' && method === 'GET') return cartView()
  if (p === '/cart') {
    if (mem.cart?.items && Object.keys(mem.cart.items).length && mem.cart.r !== body.restaurant_id && !body.replace_ok) {
      return { needs_replace: true, current_restaurant: R[mem.cart.r][0] }
    }
    if (!mem.cart || mem.cart.r !== body.restaurant_id) mem.cart = { id: `demo-cart-${mem.n++}`, r: body.restaurant_id, items: {} }
    for (const it of body.items) { if (it.quantity <= 0) delete mem.cart.items[it.menu_item_id]; else mem.cart.items[it.menu_item_id] = it.quantity }
    if (!Object.keys(mem.cart.items).length) mem.cart = null
    return cartView()
  }
  if (p === '/payment-options') return { allMethods: [{ id: 'cash', groupName: 'Cash', displayName: 'Cash on delivery (demo)', enabled: true }], mock: true }
  if (p === '/checkout') {
    const key = body.idempotency_key
    if (mem.orders[key]) return { ...mem.orders[key], duplicate: true }
    if (body.confirmed !== true) fail('Please confirm the order first.', 409, 'not_confirmed')
    const v = cartView()
    if (!v.item_count) fail('Your cart is empty.', 409, 'empty')
    if (v.fingerprint !== body.cart_fingerprint) fail('The cart or price changed since you checked it. Please review the new total.', 409, 'changed', v)
    const o = { order_id: `MOCK-${mem.n++}`, mock: true, status: 'CONFIRMED', restaurant: v.restaurant.name, items: v.items.map((i) => ({ name: i.name, quantity: i.quantity })),
      to_pay: v.pricing.to_pay, address: body.address_label, payment_method: body.payment_method, eta: '30-35 mins (demo)', placed: Date.now(), idempotency_key: key, created_at: Date.now() / 1000 }
    mem.orders[key] = o
    mem.cart = null
    return o
  }
  if (p === '/orders') return { orders: Object.values(mem.orders).sort((a, b) => b.placed - a.placed) }
  if (p.startsWith('/orders/')) {
    const id = decodeURIComponent(p.slice(8))
    const o = Object.values(mem.orders).find((x) => x.order_id === id)
    if (!o) fail('Order not found.', 409, 'not_found')
    const step = Math.min(STEPS.length - 1, Math.floor((Date.now() - o.placed) / 20000))
    Object.assign(o, { status: STEPS[step], progress: Math.round((100 * step) / (STEPS.length - 1)), eta: step === STEPS.length - 1 ? null : `${(STEPS.length - 1 - step) * 10} mins (demo)` })
    return o
  }
  return fail('Not available in the demo', 404)
}
