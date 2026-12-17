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
  const cfg = place.photo
  if (!cfg || import.meta.env.VITE_HOSTED_PREVIEW === 'true') return null // hosted preview: outside requests are blocked
  const cached = cacheGet(place.id)
  if (cached !== undefined) return cached
  if (inflight.has(place.id)) return inflight.get(place.id)
  const job = (async () => {
    let photo = null
    try { photo = await fromWikipedia(cfg.titles) } catch { /* try search */ }
    if (!photo) {
      try { photo = await fromCommonsSearch(cfg.query, cfg.match) } catch { photo = undefined }
    }
    // undefined = network failure → don't cache, try again next time
    if (photo !== undefined) cacheSet(place.id, photo)
    inflight.delete(place.id)
    return photo || null
  })()
  inflight.set(place.id, job)
  return job
}

/** React hook: the place's photo once it has loaded (null while loading or if none). */
export function usePlacePhoto(place, enabled = true) {
  const key = place?.id
  const [photo, setPhoto] = useState(() => (place?.image_url ? { url: place.image_url, credit: place.image_credit || '' } : place?.photo ? cacheGet(key) || null : null))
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
