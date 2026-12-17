// Street address for a place.
// 1) the place's own `address` (real shops carry a checked address);
// 2) otherwise Geoapify reverse geocoding (VITE_GEOAPIFY_API_KEY) → "Street, Area" — cached 30 days;
// 3) no key / offline → nothing shown.
import { useEffect, useState } from 'react'
import { GEOAPIFY_API_KEY } from '../config/env.js'

const TTL = 30 * 24 * 3600 * 1000
const inflight = new Map()
const keyOf = (lat, lng) => `yp:addr:${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`

function cacheGet(k) {
  try {
    const v = JSON.parse(localStorage.getItem(k) || 'null')
    return v && Date.now() - v.t < TTL ? v.a : undefined
  } catch { return undefined }
}
function cacheSet(k, a) { try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), a })) } catch { /* storage full/blocked */ } }

/** Short street line from a Geoapify result: "Rue Romain Rolland, White Town". */
export function streetLine(r = {}) {
  const street = r.street || r.name || ''
  const area = r.suburb || r.district || r.neighbourhood || r.quarter || ''
  const parts = [r.housenumber && street ? `${r.housenumber} ${street}` : street, area].filter(Boolean)
  const uniq = parts.filter((v, i) => parts.indexOf(v) === i)
  return uniq.join(', ') || r.address_line1 || ''
}

export async function reverseStreet(lat, lng) {
  if (!GEOAPIFY_API_KEY || !Number.isFinite(+lat) || !Number.isFinite(+lng)) return null
  const k = keyOf(lat, lng)
  const hit = cacheGet(k)
  if (hit !== undefined) return hit
  if (inflight.has(k)) return inflight.get(k)
  const job = (async () => {
    try {
      const url = `https://api.geoapify.com/v1/geocode/reverse?lat=${lat}&lon=${lng}&format=json&lang=en&apiKey=${encodeURIComponent(GEOAPIFY_API_KEY)}`
      const res = await fetch(url)
      if (!res.ok) return null
      const data = await res.json()
      const line = streetLine(data?.results?.[0])
      cacheSet(k, line || '')
      return line || ''
    } catch { return null } finally { inflight.delete(k) }
  })()
  inflight.set(k, job)
  return job
}

/** → { text, checked } — checked=true when it's the place's own verified address. */
export function usePlaceAddress(place, enabled = true) {
  const own = place?.address || ''
  const [found, setFound] = useState(() => (own || !place ? '' : cacheGet(keyOf(place.lat, place.lng)) || ''))
  useEffect(() => {
    if (own || !enabled || !place || !place.lat) return undefined
    let alive = true
    reverseStreet(place.lat, place.lng).then((a) => { if (alive && a) setFound(a) })
    return () => { alive = false }
  }, [own, enabled, place?.lat, place?.lng]) // eslint-disable-line react-hooks/exhaustive-deps
  return own ? { text: own, checked: Boolean(place.address_verified) } : { text: found, checked: false }
}
