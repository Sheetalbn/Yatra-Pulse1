// Real photos for place cards, from Wikipedia / Wikimedia Commons.
//
// Order: 1) `place.image_url` from our backend, 2) the lead photo of the place's
//
// Wikipedia article (only if the file is on Commons, i.e. freely licensed),
// 3) the first matching JPEG from a Commons search. Every photo carries a credit
// (author + licence) that the card shows. Results are cached for 30 days so each
// photo is looked up once per browser. If the lookup fails, cards keep the
// gradient artwork — nothing breaks offline.
import { useEffect, useState } from 'react'
import { bundledDishPhoto } from '../eat/dishPhotos.js'
import { bundledPlacePhoto } from '../data/placePhotos.js'

const WIKI_API = 'https://en.wikipedia.org/w/api.php'
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php'
const TTL_MS = 30 * 24 * 3600 * 1000
const WIDTH = 1100
const memory = new Map()
const inflight = new Map()

const stripHtml = (s = '') => String(s).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()

function cacheGet(id) {
  if (memory.has(id)) return memory.get(id)
  try {
    const v = JSON.parse(localStorage.getItem(`yp:photo:${id}`) || 'null')
    if (v && Date.now() - v.at < TTL_MS) { memory.set(id, v.photo); return v.photo }
  } catch { /* ignore */ }
  return undefined
}
function cacheSet(id, photo) {
  memory.set(id, photo)
  try { localStorage.setItem(`yp:photo:${id}`, JSON.stringify({ at: Date.now(), photo })) } catch { /* ignore */ }
}

async function getJson(base, params, timeoutMs = 7000) {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const res = await fetch(`${base}?${new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params })}`, { signal: ctl.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(t)
  }
}

const usable = (ii, title = '') =>
  ii && /image\/jpe?g/i.test(ii.mime || '') && !/\b(map|logo|plan|locator|flag|seal)\b/i.test(title) && (ii.width || 0) >= 600

function fromImageInfo(page) {
  const ii = page?.imageinfo?.[0]
  if (!usable(ii, page.title)) return null
  const meta = ii.extmetadata || {}
  const author = stripHtml(meta.Artist?.value) || 'Unknown author'
  const licence = stripHtml(meta.LicenseShortName?.value) || 'see source'
  return {
    url: ii.thumburl || ii.url,
    credit: `${author.length > 40 ? `${author.slice(0, 38)}…` : author} · ${licence}`,
    link: ii.descriptionurl,
    source: 'Wikimedia Commons',
  }
}

const IMAGEINFO = { prop: 'imageinfo', iiprop: 'url|mime|size|extmetadata', iiurlwidth: String(WIDTH), iiextmetadatafilter: 'Artist|LicenseShortName' }

/** Lead photo of the first matching Wikipedia article — only if that file lives on Commons (free licence). */
async function fromWikipedia(titles) {
  if (!titles?.length) return null
  const data = await getJson(WIKI_API, { action: 'query', titles: titles.join('|'), redirects: '1', prop: 'pageimages', piprop: 'name' })
  const pages = data?.query?.pages || []
  for (const t of titles) {
    // keep the caller's order (pages come back in any order; titles may be redirected)
    const norm = data?.query?.redirects?.find((r) => r.from === t)?.to || data?.query?.normalized?.find((n) => n.from === t)?.to || t
    const page = pages.find((p) => p.title === norm || p.title === t)
    if (!page?.pageimage) continue
    const c = await getJson(COMMONS_API, { action: 'query', titles: `File:${page.pageimage}`, ...IMAGEINFO })
    const photo = fromImageInfo(c?.query?.pages?.[0])
    if (photo) return photo
  }
  return null
}

/** One named Commons file (chosen by hand for a place). */
async function fromCommonsFile(file) {
  if (!file) return null
  const data = await getJson(COMMONS_API, { action: 'query', titles: `File:${file}`, ...IMAGEINFO })
  return fromImageInfo(data?.query?.pages?.[0])
}

/** First usable JPEG from a Commons file search. */
async function fromCommonsSearch(query, match) {
  if (!query) return null
  const data = await getJson(COMMONS_API, {
    action: 'query', generator: 'search', gsrsearch: `${query} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '8', ...IMAGEINFO,
  })
  const pages = (data?.query?.pages || []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
  // `match`: words that must appear in the file name, so a shop never gets a random street photo
  const need = (match || []).map((w) => w.toLowerCase())
  for (const p of pages) {
    const title = String(p.title || '').toLowerCase()
    if (need.length && !need.every((w) => title.includes(w))) continue
    const photo = fromImageInfo(p)
    if (photo) return photo
  }
  return null
}

/** Resolve a photo for a place (cached). → { url, credit, link, source } | null */
export async function getPlacePhoto(place) {
  if (!place) return null
  if (place.image_url) return { url: place.image_url, credit: place.image_credit || '', link: place.image_link || '', source: 'Yatra Pulse' }
  const bundled = bundledPlacePhoto(place.id)
  if (bundled) return bundled
  const cfg = place.photo
  if (!cfg || import.meta.env.VITE_HOSTED_PREVIEW === 'true') return null // hosted preview: outside requests are blocked
  const cached = cacheGet(`${place.id}:${cfg.file || ''}`)
  if (cached !== undefined) return cached
  if (inflight.has(place.id)) return inflight.get(place.id)
  const job = (async () => {
    let photo = null
    try { photo = await fromCommonsFile(cfg.file) } catch { /* try the others */ }
    if (!photo) try { photo = await fromWikipedia(cfg.titles) } catch { /* try search */ }
    if (!photo) {
      try { photo = await fromCommonsSearch(cfg.query, cfg.match) } catch { photo = undefined }
    }
    // A photo of the same kind of place, not this exact one, says so in its credit.
    if (photo && cfg.similar) photo = { ...photo, credit: `Similar scene · ${photo.credit}` }
    // undefined = network failure → don't cache, try again next time
    if (photo !== undefined) cacheSet(`${place.id}:${cfg.file || ''}`, photo)
    inflight.delete(place.id)
    return photo || null
  })()
  inflight.set(place.id, job)
  return job
}

/** React hook: the place's photo once it has loaded (null while loading or if none). */
export function usePlacePhoto(place, enabled = true) {
  const key = place?.id
  const [photo, setPhoto] = useState(() => (place?.image_url ? { url: place.image_url, credit: place.image_credit || '' } : bundledPlacePhoto(key) || (place?.photo ? cacheGet(`${key}:${place.photo.file || ''}`) || null : null)))
  useEffect(() => {
    if (!enabled || !place) return undefined
    let alive = true
    getPlacePhoto(place).then((p) => {
      if (!alive || !p) return
      // only show it once the browser has the image, so there is no blank flash
      const img = new Image()
      img.onload = () => alive && setPhoto(p)
      img.src = p.url
    })
    return () => { alive = false }
  }, [key, enabled]) // eslint-disable-line react-hooks/exhaustive-deps
  return photo
}

/* ------------------------------ dish photos ------------------------------ */
// Photos for menu dishes: a free-licence photo of the same KIND of dish from Wikimedia Commons
// (not the restaurant's own plate; the menu says so). The dish type in the name decides the photo,
// and the photo's file name must contain it, so "Chicken 65" never shows a live chicken.

// dish words → the spelling Commons file names use
const DISH_WORDS = {
  biryani: 'biryani', briyani: 'biryani', biriyani: 'biryani', pulao: 'pulao', 'fried rice': 'fried rice', freid: 'fried rice',
  'jeera rice': 'jeera rice', shawarma: 'shawarma', wrap: 'wrap', roll: 'roll', pizza: 'pizza', burger: 'burger',
  dosa: 'dosa', dosai: 'dosa', idli: 'idli', uttapam: 'uttapam', pongal: 'pongal', poori: 'puri', parotta: 'parotta',
  paratha: 'paratha', chapati: 'chapati', kulcha: 'kulcha', chutney: 'chutney', sambar: 'sambar', raita: 'raita',
  papad: 'papad', dal: 'dal', 'dal makhani': 'dal makhani', korma: 'korma', 'chole': 'chole', rajma: 'rajma',
  manchurian: 'manchurian', '65': 'chicken 65', pakoda: 'pakora', cutlet: 'cutlet', kebab: 'kebab', tikka: 'tikka',
  tandoori: 'tandoori', lollipop: 'chicken lollipop', 'pepper fry': 'pepper fry', sukka: 'sukka', fry: 'fry',
  wings: 'chicken wings', calamari: 'calamari', prawns: 'prawn', prawn: 'prawn', fish: 'fish fry', nethili: 'fish fry',
  lasagna: 'lasagna', lasagne: 'lasagna', spaghetti: 'spaghetti', penne: 'penne', penna: 'penne', waffle: 'waffle',
  'french toast': 'french toast', tart: 'tart', cake: 'cake', pastry: 'pastry', brownie: 'brownie', cheesecake: 'cheesecake',
  'gulab jamun': 'gulab jamun', halwa: 'halwa', sundae: 'sundae', 'ice cream': 'ice cream', fudge: 'fudge', candy: 'candy',
  jelly: 'jelly', chai: 'chai', lassi: 'lassi', chaas: 'buttermilk', soda: 'soda', coke: 'cola', 'thums up': 'cola',
  fries: 'french fries', wedges: 'potato wedges', nuggets: 'nuggets', sausage: 'sausage', taco: 'taco', breadsticks: 'breadsticks',
  'croque monsieur': 'croque monsieur', salad: 'salad', dahi: 'curd', thali: 'thali', bowl: 'rice bowl', curry: 'curry', masala: 'curry',
  gravy: 'curry', 'baby corn': 'baby corn', paneer: 'paneer', 'grilled chicken': 'grilled chicken', 'chicken fry': 'chicken fry',
  'ghee roast': 'dosa', 'steam rice': 'steamed rice', beer: 'beer', pineapple: 'pineapple', 'chilli chicken': 'chilli chicken',
  'leg piece': 'fried chicken', 'corn kernels': 'sweet corn', 'fried vegetable': 'vegetable fritters', malai: 'tikka',
  hariayali: 'tikka', 'barbecue chicken': 'pizza', parcel: 'puff pastry', dip: 'dip', chocolate: 'chocolate cake',
  shots: 'potato bites', kernels: 'sweet corn',
  'gobi 65': 'gobi', 'paneer 65': 'paneer', 'mushroom 65': 'mushroom', 'baby corn 65': 'baby corn', 'fish 65': 'fish fry',
  'prawns 65': 'prawn', 'sambar idli': 'idli', 'pineapple cake': 'cake', 'chicken 65 briyani': 'biryani',
}
// Words that describe a dish rather than name it: used only when nothing more specific is there
// ("Masala Dosai" is a dosa, "Paneer Pulao" a pulao, "Chilli Paneer" stays paneer).
const GENERIC = new Set(['masala', 'curry', 'gravy', 'paneer', 'fry', 'chocolate', 'dip', 'bowl', 'malai', 'hariayali', 'shots', 'roll'])
// specific before generic; within each, longest first, so "dal makhani" beats "dal" and "fried rice" beats "fry"
const DISH_KEYS = Object.keys(DISH_WORDS).sort((a, b) => (GENERIC.has(a) - GENERIC.has(b)) || b.length - a.length)

/** "Hyderabadi Lazeez Bhuna Murgh Biryani (Dum…)" → { type: 'biryani', query: 'hyderabadi lazeez bhuna murgh biryani' } */
export function dishKind(name = '') {
  const clean = String(name).toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\b(pack of|serves|pcs?|pieces?|gm|grams?|no|xl|single|double|layer|regular|small|medium|large|combo|meal|at \d+|each)\b/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
  // find the dish type in the full name, brackets and plurals included ("Burgers", "(French Toast)")
  const all = ` ${String(name).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()} `
  const singular = all.replace(/([a-z]{3,})s /g, '$1 ')
  const key = DISH_KEYS.find((k) => all.includes(` ${k} `) || singular.includes(` ${k} `))
  return { type: key ? DISH_WORDS[key] : '', query: clean }
}

/** Photo for a dish (cached per dish name). → { url, credit, link, source, generic } | null */
export async function getDishPhoto(name) {
  const { type, query } = dishKind(name)
  if (!type) return null
  const id = `dish:${type}:${query}`
  if (memory.has(id)) return memory.get(id)
  const cached = cacheGet(id)
  if (cached !== undefined) { memory.set(id, cached); return cached }
  if (inflight.has(id)) return inflight.get(id)
  const job = (async () => {
    let photo = null
    try {
      const must = type.split(' ').filter((w) => w.length > 2)
      // 1) the dish as named ("paneer tikka kuboos shawarma"), 2) just its type ("shawarma")
      photo = await fromCommonsSearch(`${query} food`, must)
      if (!photo && query !== type) photo = await fromCommonsSearch(`${type} food dish`, must)
      if (photo) photo = { ...photo, generic: true }
      cacheSet(id, photo)
    } catch {
      photo = null // offline: try again next time
    }
    memory.set(id, photo)
    inflight.delete(id)
    return photo
  })()
  inflight.set(id, job)
  return job
}

/** A photo shipped with the app (src/data/img/dishes), in the same shape as a looked-up one. */
function bundledPhoto(name) {
  const b = name ? bundledDishPhoto(name) : null
  if (!b) return null
  const c = b.credit || {}
  const author = c.author || 'Unknown'
  return { url: b.url, credit: `${author.length > 40 ? `${author.slice(0, 38)}…` : author} · ${c.licence || ''}`, link: c.source_url || '', source: 'Wikimedia Commons', generic: true, bundled: true }
}

// Bundled photos come first: they work offline and in hosted previews that may not load outside pictures.
export function useDishPhoto(name, enabled = true) {
  const bundled = enabled ? bundledPhoto(name) : null
  const [photo, setPhoto] = useState(() => memory.get(`dish:${dishKind(name).type}:${dishKind(name).query}`) || null)
  useEffect(() => {
    if (bundled || !enabled || !name || import.meta.env.VITE_HOSTED_PREVIEW === 'true') return undefined
    let alive = true
    getDishPhoto(name).then((p) => { if (alive) setPhoto(p) })
    return () => { alive = false }
  }, [name, enabled, bundled?.url])
  return bundled || photo
}
