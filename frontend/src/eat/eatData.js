// Where the Eat guide's restaurants come from. Only restaurants with a menu are ever returned.
//   Puducherry: the team's menu file bundled in the app (public online menus, Dec 2026), works offline.
//   Other regions: our backend's /api/eat/restaurants, which reads IndiaRestros (free public API) and
//   keeps only restaurants with menus. If the backend or IndiaRestros can't be reached the guide says so;
//   it never shows another city's restaurants instead.
import { http } from '../api/http.js'
import { API_MODE } from '../config/env.js'
import { restaurantMenus, MENUS_SOURCE, MENUS_UPDATED } from '../data/restaurantMenus.js'
import { fromBundled, normDish, withMenus } from './eatModel.js'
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

/** → { status: 'ok' | 'unavailable', live, source_label, source_url, as_of, restaurants[] } */
export async function getEatGuide(regionId = BUNDLED_REGION) {
  if (regionId === BUNDLED_REGION) return bundledGuide()
  const none = { status: 'unavailable', live: true, source_label: 'IndiaRestros', source_url: 'https://indiarestros.com', as_of: null, restaurants: [] }
  if (API_MODE === 'mock') return none
  try {
    const body = await http(`/api/eat/restaurants?city=${encodeURIComponent(regionId)}&limit=20`, { timeout: 30000 })
    // withMenus also prices each unpriced dish from the same menu (marked ≈ estimate) or drops it
    const restaurants = withMenus((body?.items || []).map(fromApi))
    return { ...none, status: body?.status === 'ok' ? 'ok' : 'unavailable', restaurants, left_out: body?.left_out_without_menu ?? 0 }
  } catch {
    return none
  }
}

/** Food spots without menus (what a place is known for + price range), per region. Same region only. */
const SPOTS = { ooty: { source_label: OOTY_SPOTS_SOURCE, as_of: OOTY_SPOTS_UPDATED, spots: ootyFoodSpots } }
export const foodSpotsFor = (regionId) => SPOTS[regionId] || null
