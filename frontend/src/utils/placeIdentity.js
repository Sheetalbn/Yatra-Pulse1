// Place identity (Improvements plan §4.3): one canonical record per real place, built from several
// sources (team list, menu dataset, backend, map providers) without losing where each came from.
//
// Two records are the same place when
//   • they share a provider id (osm:123, geoapify:abc, menu:xyz), or
//   • they are close and their names match after normalising spelling
//     (≤ 60 m and names ≥ 0.85 alike, or ≤ 200 m and names ≥ 0.95 alike, or the same address and ≤ 300 m).
// The first record in the list is the canonical one; later ones only fill gaps and add a source.
import { haversine } from './geo.js'

// Words that differ between sources without changing the place.
const NOISE = new Set(['the', 'a', 'an', 'and', 'of', 'restaurant', 'cafe', 'café', 'pondicherry', 'puducherry', 'pondy', 'hotel', 'shop', 'store', 'sri', 'shri'])

export function normalizeName(name = '') {
  return String(name)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // é → e
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ') // "(Mission Street)" is a location note, not the name
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '') // "Baker's" = "Bakers"
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !NOISE.has(w))
    .join(' ')
}

function levenshtein(a, b) {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

/** 0–1: how alike two names are after normalising (spelling slips, word order, "The …", "Café"). */
export function nameSimilarity(a, b) {
  const x = normalizeName(a)
  const y = normalizeName(b)
  if (!x || !y) return 0
  if (x === y) return 1
  const edit = 1 - levenshtein(x, y) / Math.max(x.length, y.length)
  const sx = new Set(x.split(' '))
  const sy = new Set(y.split(' '))
  const both = [...sx].filter((w) => sy.has(w)).length
  const jaccard = both / new Set([...sx, ...sy]).size
  const sorted = (s) => [...s].sort().join(' ')
  const reordered = sorted(sx) === sorted(sy) ? 1 : 0
  return Math.max(edit, jaccard, reordered)
}

const normAddress = (s = '') => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Provider ids a record carries: its own source ids plus any `provider:id` style id. */
export function providerIds(p = {}) {
  const ids = new Set()
  for (const s of p.sources || []) if (s.provider && s.id) ids.add(`${s.provider}:${s.id}`)
  for (const k of ['osm_id', 'geoapify_id', 'google_place_id', 'menu_id']) if (p[k]) ids.add(`${k.replace('_id', '')}:${p[k]}`)
  return ids
}

/** Are these two records the same real place? Returns the reason, or null. */
export function samePlace(a, b) {
  if (!a || !b) return null
  if (String(a.id) === String(b.id)) return 'same id'
  const pa = providerIds(a)
  for (const id of providerIds(b)) if (pa.has(id)) return 'same provider id'
  if (![a.lat, a.lng, b.lat, b.lng].every(Number.isFinite)) return null
  const d = haversine(a, b)
  const sim = nameSimilarity(a.name, b.name)
  if (d <= 60 && sim >= 0.85) return 'same name nearby'
  if (d <= 200 && sim >= 0.95) return 'same name nearby'
  if (d <= 300 && a.address && b.address && normAddress(a.address) === normAddress(b.address) && sim >= 0.6) return 'same address'
  return null
}

const sourceOf = (p) => ({
  provider: p.source_provider || (String(p.id).startsWith('menu') ? 'menu' : 'yatra'),
  id: String(p.id),
  name: p.name,
  label: p.source_label || null,
})

/**
 * Merge duplicate records. The earliest record wins (put the most trusted source first);
 * later duplicates fill empty fields and are kept in `sources` with their own id and label.
 * Each result has `sources` and `merged_ids` (every id that now points here).
 */
export function dedupePlaces(list = []) {
  const out = []
  for (const p of list) {
    const hit = out.find((c) => samePlace(c, p))
    if (!hit) {
      out.push({ ...p, sources: p.sources?.length ? p.sources : [sourceOf(p)], merged_ids: [String(p.id)] })
      continue
    }
    for (const [k, v] of Object.entries(p)) {
      const empty = hit[k] == null || hit[k] === '' || (Array.isArray(hit[k]) && !hit[k].length)
      if (empty && v != null && v !== '' && k !== 'id') hit[k] = v
    }
    const more = p.sources?.length ? p.sources : [sourceOf(p)]
    for (const s of more) if (!hit.sources.some((x) => x.provider === s.provider && x.id === s.id)) hit.sources.push(s)
    hit.merged_ids.push(String(p.id))
  }
  return out
}

/** Find the canonical record for any id that was merged into it. */
export const findPlace = (list = [], id) => list.find((p) => String(p.id) === String(id) || p.merged_ids?.includes(String(id)))
