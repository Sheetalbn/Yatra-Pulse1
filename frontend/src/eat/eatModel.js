import { ORDER_LINKS } from '../data/orderLinks.js'
// "Eat" guide data model (flag VITE_FEATURE_EAT_GUIDE). Plain, deterministic code: no AI, no guessing.
//
// Every source (the bundled Puducherry menus, or IndiaRestros through our backend) is turned into one shape:
//   { id, name, area, address, lat, lng, cuisines[], cost_for_two|null, source_label, source_url|null, as_of|null,
//     dishes: [{ name, price|null, veg: true|false|null, category, chapter }] }
// Rules:
// - Only restaurants that HAVE a menu are kept: at least MIN_PRICED_DISHES dishes with a real price.
// - A missing price never becomes 0. withMenus() estimates it from the same restaurant's menu (same chapter, 2+ real
//   prices, marked `estimate`) or drops the dish. Estimates never count as real prices or in comparisons.
// - City figures (typical price) need at least 3 restaurants listing the dish, same rule as the price checker.

export const MIN_PRICED_DISHES = 3
export const MIN_FOR_TYPICAL = 3

/** Menu chapters for the book, in serving order. Matching is by keyword, first match wins. */
export const CHAPTERS = [
  { id: 'breakfast', label: 'Breakfast & tiffin', words: ['breakfast', 'tiffin', 'idli', 'dosa', 'dosai', 'vada', 'pongal', 'upma', 'uttapam', 'poori', 'waffle', 'pancake', 'french toast', 'pain perdu', 'croissant', 'omelette', 'egg'] },
  { id: 'starters', label: 'Starters', words: ['starter', ' 65', '65 ', 'fry', 'manchurian', 'chilli', 'tikka', 'kebab', 'kabab', 'wings', 'fingers', 'wedges', 'fries', 'shots', 'soup', 'salad', 'tandoori', 'deep fry', 'calamari', 'prawns'] },
  { id: 'mains', label: 'Mains & curries', words: ['curry', 'masala', 'gravy', 'butter', 'paneer', 'dal', 'korma', 'kadai', 'mughlai', 'north indian', 'sukka', 'chettinad', 'fish', 'mutton', 'chicken', 'thali', 'meals'] },
  { id: 'rice', label: 'Rice, biryani & noodles', words: ['rice', 'biryani', 'pulao', 'noodle', 'fried rice', 'pasta', 'spaghetti', 'penne'] },
  { id: 'breads', label: 'Breads, rolls & bakes', words: ['naan', 'roti', 'chapati', 'paratha', 'parotta', 'kulcha', 'bread', 'roll', 'wrap', 'shawarma', 'burger', 'sandwich', 'croque', 'pizza', 'puff'] },
  { id: 'sweets', label: 'Desserts & sweets', words: ['dessert', 'sweet', 'halwa', 'cake', 'pastr', 'tart', 'brownie', 'ice cream', 'kulfi', 'gulab', 'payasam', 'candy', 'candies', 'chocolate', 'sin', 'mousse', 'cookie'] },
  { id: 'drinks', label: 'Drinks', words: ['beverage', 'drink', 'chai', 'tea', 'coffee', 'juice', 'shake', 'lassi', 'mojito', 'soda', 'lime', 'smoothie', 'latte', 'cappuccino'] },
]
export const OTHER_CHAPTER = { id: 'more', label: 'More from the kitchen' }
const CHAPTER_BY_ID = Object.fromEntries([...CHAPTERS, OTHER_CHAPTER].map((c) => [c.id, c]))
export const chapterLabel = (id) => CHAPTER_BY_ID[id]?.label || OTHER_CHAPTER.label

/** Category text first (it is what the restaurant wrote), then the dish name. Words match at a word start. */
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Matching order (specific before general), not the book's order: "Chicken Biryani" is rice, "Butter Naan" a bread.
const MATCH_ORDER = ['breakfast', 'rice', 'breads', 'drinks', 'sweets', 'starters', 'mains']
const CHAPTER_TESTS = MATCH_ORDER.map((id) => CHAPTERS.find((c) => c.id === id)).map((c) => ({ id: c.id, re: new RegExp(`(^|\\s)(${c.words.map((w) => esc(w.trim())).join('|')})`) }))
export function chapterOf(category = '', name = '') {
  for (const raw of [category, name]) {
    const text = String(raw || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
    if (!text) continue
    const hit = CHAPTER_TESTS.find((c) => c.re.test(text))
    if (hit) return hit.id
  }
  return OTHER_CHAPTER.id
}

const price = (v) => {
  const n = typeof v === 'string' ? Number(v.replace(/[^\d.]/g, '')) : Number(v)
  return Number.isFinite(n) && n > 0 && n < 100000 ? Math.round(n) : null
}
const veg = (v) => (v === true || v === 'veg' || v === 'Veg' ? true : v === false || v === 'non_veg' || v === 'nonveg' || v === 'Non-veg' ? false : null)
const tidyCategory = (c) => {
  const t = String(c || '').replace(/[⚡\u{1F300}-\u{1FAFF}]/gu, '').replace(/\s+/g, ' ').trim()
  return /^(menu|flash sale|popular items?)$/i.test(t) ? '' : t.replace(/\s+—\s+popular items$/i, '')
}

/** Normalise one dish. Unknown price → null. */
export function normDish(d) {
  const name = String(d?.name || d?.item_name || '').trim()
  const category = tidyCategory(d?.category || d?.section)
  return { name, price: price(d?.price ?? d?.price_inr), veg: veg(d?.veg ?? d?.is_veg ?? d?.diet), category, chapter: chapterOf(category, name) }
}

/** App pages for a bundled restaurant: its magicpin store page from our menu data, plus any matched listing. */
function bundledOrder(r) {
  const extra = ORDER_LINKS[r.place_id] || {}
  const mp = /^https:\/\/magicpin\.in\/.+\/store\/[^/]+/.exec(r.source_url || '')?.[0] || null
  return { links: { ...(mp ? { magicpin: mp } : {}), ...(extra.links || {}) }, service: extra.service || {} }
}

/** The bundled Puducherry menu file → common shape. */
export function fromBundled(r, { sourceLabel, asOf } = {}) {
  const seen = new Set()
  const dishes = (r.dishes || []).map(normDish).filter((d) => d.name && !seen.has(d.name.toLowerCase()) && seen.add(d.name.toLowerCase()))
  return {
    id: r.place_id, name: r.name, area: r.zone || null, address: r.address || null,
    lat: r.lat ?? null, lng: r.lng ?? null, cuisines: (r.cuisines || []).filter(Boolean),
    cost_for_two: price(r.cost_for_two), source_label: sourceLabel || 'Public online menu',
    source_url: r.source_url || null, as_of: asOf || null, dishes,
    order: bundledOrder(r),
  }
}

/** True when a restaurant has a usable menu (the user's rule: restaurants without menus are left out).
 *  Only real prices count here; estimates never make a menu. */
export const hasMenu = (r) => (r?.dishes || []).filter((d) => d.price != null && !d.estimate).length >= MIN_PRICED_DISHES

/**
 * A dish without a price (product rule, 24 Dec 2026): estimate it from the SAME restaurant's menu card, or drop it.
 * Estimate = median real price of that restaurant's dishes in the same chapter (needs 2+ priced dishes there),
 * rounded to ₹10 and marked `estimate: true`. No such chapter prices → the dish is removed.
 * Estimates are shown as "≈ ₹X est.", are never used to compare restaurants and never count as a real price.
 */
export function fillOrDrop(r) {
  const byChapter = new Map()
  for (const d of r.dishes) if (d.price != null && !d.estimate) byChapter.set(d.chapter, [...(byChapter.get(d.chapter) || []), d.price])
  const dishes = []
  for (const d of r.dishes) {
    if (d.price != null) { dishes.push(d); continue }
    const peers = byChapter.get(d.chapter) || []
    if (peers.length >= 2) dishes.push({ ...d, price: Math.round(median(peers) / 10) * 10, estimate: true, estimate_basis: peers.length })
  }
  return { ...r, dishes }
}

export const withMenus = (list = []) => list.filter(hasMenu).map(fillOrDrop)

export function median(nums) {
  const a = [...nums].sort((x, y) => x - y)
  if (!a.length) return null
  const m = Math.floor(a.length / 2)
  return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2)
}

const key = (name) => String(name).toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * Where one dish is served: every restaurant that lists a dish whose name contains the query, cheapest first.
 * Same city only (callers pass one city's restaurants). Typical price only with ≥ 3 restaurants.
 */
export function dishOffers(restaurants, query) {
  const q = key(query)
  if (!q) return { offers: [], typical: null, count: 0 }
  const offers = []
  for (const r of restaurants) {
    const hit = r.dishes.filter((d) => d.price != null && !d.estimate && key(d.name).includes(q)).sort((a, b) => a.price - b.price)[0]
    if (hit) offers.push({ restaurant: r, dish: hit })
  }
  offers.sort((a, b) => a.dish.price - b.dish.price || a.restaurant.name.localeCompare(b.restaurant.name))
  const count = offers.length
  return { offers, count, typical: count >= MIN_FOR_TYPICAL ? median(offers.map((o) => o.dish.price)) : null }
}

/**
 * Up to n "signature" dishes for the spinning table: one per restaurant, spread over chapters, so the
 * table shows the city's range. Deterministic: restaurants in list order, each restaurant's dish that
 * the most other menus also list, then the cheapest. Price shown is that restaurant's own price.
 */
const SIDE_ITEM = /\b(chutney|dahi|curd|raita|papad|pickle|dip|extra|add ?on|sauce|onion|salad)\b/i
export function signatureDishes(restaurants, n = 8) {
  const listed = new Map()
  for (const r of restaurants) for (const k of new Set(r.dishes.map((d) => key(d.name)))) listed.set(k, (listed.get(k) || 0) + 1)
  const picks = []
  const usedChapters = new Map()
  for (const r of restaurants) {
    const options = r.dishes.filter((d) => d.price != null && !d.estimate && d.chapter !== 'drinks' && !SIDE_ITEM.test(d.name))
      .sort((a, b) => (usedChapters.get(a.chapter) || 0) - (usedChapters.get(b.chapter) || 0)
        || (listed.get(key(b.name)) || 0) - (listed.get(key(a.name)) || 0) || a.price - b.price)
    const d = options[0]
    if (!d || picks.some((p) => key(p.dish.name) === key(d.name))) continue
    picks.push({ restaurant: r, dish: d, alsoListedBy: (listed.get(key(d.name)) || 1) - 1 })
    usedChapters.set(d.chapter, (usedChapters.get(d.chapter) || 0) + 1)
    if (picks.length >= n) break
  }
  return picks
}

/** Book pages for one restaurant: chapters in serving order, dishes cheapest first inside each. */
export function menuChapters(r) {
  const order = [...CHAPTERS.map((c) => c.id), OTHER_CHAPTER.id]
  return order.map((id) => ({ id, label: chapterLabel(id), dishes: r.dishes.filter((d) => d.chapter === id).sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9)) }))
    .filter((c) => c.dishes.length)
}

/** Live ticket for "Set your own table": only priced dishes count; anything unpriced is listed apart. */
/**
 * A restaurant's diet from its own menu: 'veg' when every dish is marked veg, 'nonveg' when any dish is marked
 * non-veg, null when the menu doesn't say for every dish (shown only under "All", never guessed).
 */
export function dietOf(r) {
  const flags = (r?.dishes || []).map((d) => d.veg)
  if (flags.includes(false)) return 'nonveg'
  return flags.length && flags.every((f) => f === true) ? 'veg' : null
}

export function tableTicket(order) {
  const lines = Object.values(order).filter((l) => l.qty > 0)
  const priced = lines.filter((l) => l.dish.price != null)
  const unpriced = lines.filter((l) => l.dish.price == null)
  return {
    lines,
    items: lines.reduce((s, l) => s + l.qty, 0),
    estimated: priced.some((l) => l.dish.estimate),
    total: priced.reduce((s, l) => s + l.dish.price * l.qty, 0),
    unpriced: unpriced.map((l) => l.dish.name),
  }
}

/**
 * Moods: groups of restaurants by what their menus actually hold (chapters and cuisines), never made up.
 * A mood is shown only when at least 2 restaurants fit it.
 */
export const MOODS = [
  { id: 'tiffin', day: 'Morning', title: 'Tiffin & breakfast', test: (r) => r.dishes.some((d) => d.chapter === 'breakfast') },
  { id: 'sea', day: 'By the sea', title: 'Seafood plates', test: (r) => r.cuisines.some((c) => /sea ?food/i.test(c)) || r.dishes.some((d) => /prawn|fish|calamari|crab|squid/i.test(d.name)) },
  { id: 'biryani', day: 'Lunch', title: 'Biryani & rice', test: (r) => r.dishes.some((d) => d.chapter === 'rice') },
  { id: 'cafe', day: 'Afternoon', title: 'Cafés & bakes', test: (r) => r.cuisines.some((c) => /bakery|cafe|caf[eé]|dessert|pastry|cake/i.test(c)) },
  { id: 'veg', day: 'Any time', title: 'Mostly veg menus', test: (r) => { const k = r.dishes.filter((d) => d.veg != null); return k.length >= 3 && k.filter((d) => d.veg).length / k.length >= 0.7 } },
  { id: 'street', day: 'Late', title: 'Rolls, burgers & street food', test: (r) => r.cuisines.some((c) => /fast food|street|rolls|wraps|burger|sandwich/i.test(c)) },
  { id: 'budget', day: 'Budget', title: 'Two can eat under ₹400', test: (r) => r.cost_for_two != null && r.cost_for_two <= 400 },
]
export function moods(restaurants) {
  return MOODS.map((m) => ({ ...m, restaurants: restaurants.filter(m.test) })).filter((m) => m.restaurants.length >= 2)
}
