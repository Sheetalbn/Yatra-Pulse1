// Where the Eat guide's restaurants come from. Only restaurants with a menu are ever returned.
//   Puducherry: the team's menu file bundled in the app (public online menus, Dec 2026), works offline.
//   Other regions: our backend's /api/eat/restaurants, which reads IndiaRestros (free public API) and
//   keeps only restaurants with menus. If the backend or IndiaRestros can't be reached, the guide uses the
//   region's dated copy of the same IndiaRestros menus (scripts/snapshot_menus.py) and says how old it is.
//   No copy either: the guide says so. It never shows another city's restaurants instead.
import { http } from '../api/http.js'
import { API_MODE } from '../config/env.js'
import { restaurantMenus, MENUS_SOURCE, MENUS_UPDATED } from '../data/restaurantMenus.js'
import { fromBundled, normDish, withMenus } from './eatModel.js'
import { loadMenuSnapshot } from '../data/menus/index.js'
import { ootyFoodSpots, OOTY_SPOTS_SOURCE, OOTY_SPOTS_UPDATED } from '../data/ootyFoodSpots.js'

export const BUNDLED_REGION = 'puducherry'

export function bundledGuide() {
  return {
    status: 'ok', live: false,
    source_label: MENUS_SOURCE, source_url: null, as_of: MENUS_UPDATED,
    restaurants: withMenus(restaurantMenus.map((r) => fromBundled(r, { sourceLabel: MENUS_SOURCE, asOf: MENUS_UPDATED }))),
  }
}

export function fromApi(r) {
  return {
    id: r.id, name: r.name, area: r.area || null, address: r.address || null, lat: r.lat ?? null, lng: r.lng ?? null,
    cuisines: Array.isArray(r.cuisines) ? r.cuisines : [], cost_for_two: r.cost_for_two ?? null,
    source_label: r.source_label || 'IndiaRestros', source_url: r.source_url || null, as_of: r.as_of || null,
    order: r.order && typeof r.order === 'object' ? { links: r.order.links || {}, service: r.order.service || {} } : null,
    menu_source: r.menu_source && r.menu_source.label ? {
      label: String(r.menu_source.label), as_of: r.menu_source.as_of || null,
      url: /^https:\/\//.test(r.menu_source.url || '') ? r.menu_source.url : null,
    } : null,
    dishes: (r.dishes || []).map(normDish).filter((d) => d.name),
  }
}

// IndiaRestros files some towns under another name than our region id.
export const INDIARESTROS_CITY = { kanyakumari: 'kanniyakumari' }
export const indiaRestrosCity = (regionId) => INDIARESTROS_CITY[regionId] || regionId

/** The region's dated copy of its IndiaRestros menus, or null. */
export async function snapshotGuide(regionId) {
  const load = loadMenuSnapshot[regionId]
  if (!load) return null
  try {
    const snap = await load()
    const restaurants = withMenus((snap?.items || []).filter((r) => r.city === snap.city).map(fromApi))
    if (!restaurants.length) return null
    return { status: 'ok', live: false, saved_copy: true, source_label: 'IndiaRestros', source_url: snap.source_url || 'https://indiarestros.com',
      as_of: snap.as_of || null, restaurants, left_out: snap.left_out_without_menu ?? 0 }
  } catch {
    return null
  }
}

/** → { status: 'ok' | 'unavailable', live, saved_copy?, source_label, source_url, as_of, restaurants[] } */
export async function getEatGuide(regionId = BUNDLED_REGION) {
  if (regionId === BUNDLED_REGION) return bundledGuide()
  const none = { status: 'unavailable', live: true, source_label: 'IndiaRestros', source_url: 'https://indiarestros.com', as_of: null, restaurants: [] }
  if (API_MODE === 'mock') return (await snapshotGuide(regionId)) || none
  try {
    const body = await http(`/api/eat/restaurants?city=${encodeURIComponent(indiaRestrosCity(regionId))}&limit=20`, { timeout: 30000 })
    // withMenus also prices each unpriced dish from the same menu (marked ≈ estimate) or drops it
    const restaurants = withMenus((body?.items || []).map(fromApi))
    if (restaurants.length) return { ...none, status: body?.status === 'ok' ? 'ok' : 'unavailable', restaurants, left_out: body?.left_out_without_menu ?? 0 }
    return (await snapshotGuide(regionId)) || { ...none, status: body?.status === 'ok' ? 'ok' : 'unavailable', left_out: body?.left_out_without_menu ?? 0 }
  } catch {
    return (await snapshotGuide(regionId)) || none
  }
}

/** Food spots without menus (what a place is known for + price range), per region. Same region only. */
const SPOTS = { ooty: { source_label: OOTY_SPOTS_SOURCE, as_of: OOTY_SPOTS_UPDATED, spots: ootyFoodSpots } }
export const foodSpotsFor = (regionId) => SPOTS[regionId] || null
