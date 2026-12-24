// Ordering through a food app. Yatra Pulse never takes payment: the person picks how they want the meal
// (delivery, takeaway or dine-in) and which app, then continues to that restaurant's own page in the app,
// where they add the same dishes and pay. App links come from IndiaRestros listings (each restaurant's real
// Zomato / Swiggy / magicpin page); a restaurant with no known link for an app simply doesn't offer that app.
import { tableTicket } from './eatModel.js'

export const ORDER_APPS = {
  zomato: { label: 'Zomato', host: 'zomato.com' },
  swiggy: { label: 'Swiggy', host: 'swiggy.com' },
  magicpin: { label: 'magicpin', host: 'magicpin.in' },
  eatsure: { label: 'EatSure', host: 'eatsure.com' },
}

export const ORDER_MODES = [
  { id: 'delivery', label: 'Delivery', hint: 'Brought to where you are' },
  { id: 'takeaway', label: 'Takeaway', hint: 'Order ahead, pick it up' },
  { id: 'dine_in', label: 'Dine-in', hint: 'Eat at the restaurant' },
]

const safe = (id, url) => {
  try {
    const u = new URL(url)
    const host = ORDER_APPS[id]?.host
    return u.protocol === 'https:' && host && (u.hostname === host || u.hostname.endsWith(`.${host}`)) ? u.href : null
  } catch { return null }
}

/** The apps this restaurant is listed on, with its own page in each. Unknown hosts and http links are dropped. */
export function appLinks(r) {
  const links = r?.order?.links || {}
  return Object.keys(ORDER_APPS).map((id) => ({ id, label: ORDER_APPS[id].label, url: safe(id, links[id]) })).filter((a) => a.url)
}

/** Delivery / takeaway / dine-in with what the listing says: true (offered), false (not offered), null (not known). */
export function orderModes(r) {
  const s = r?.order?.service || {}
  return ORDER_MODES.map((m) => ({ ...m, offered: typeof s[m.id] === 'boolean' ? s[m.id] : null }))
}

/** Apps to show for one mode. Dine-in on Swiggy goes to its Dineout page when the listing has one. */
export function appsFor(r, mode) {
  const apps = appLinks(r)
  if (mode !== 'dine_in') return apps
  const dineout = (r?.order?.links?.swiggy_dineout && safe('swiggy', r.order.links.swiggy_dineout)) || null
  return apps.map((a) => (a.id === 'swiggy' && dineout ? { ...a, url: dineout } : a))
}

const rupees = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`

/** Plain-text copy of the order, so it can be matched dish for dish inside the app. */
export function orderText(r, order, mode) {
  const t = tableTicket(order)
  const m = ORDER_MODES.find((x) => x.id === mode)
  const lines = t.lines.map((l) => `${l.qty} × ${l.dish.name}${l.dish.price == null ? ' (price not known)' : ` - ${l.dish.estimate ? '≈ ' : ''}${rupees(l.dish.price * l.qty)}`}`)
  return [`${r.name}${m ? ` · ${m.label}` : ''}`, ...lines, `Menu total: ${t.estimated ? '≈ ' : ''}${rupees(t.total || 0)}`].join('\n')
}
