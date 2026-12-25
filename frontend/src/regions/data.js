// Bundled (offline) data per region. Puducherry's datasets stay in their existing files and are only
// referenced here, so nothing about them changed. Planned regions have no data: every list is empty and
// the screens say "Not surveyed" / "Not known". A region never borrows another region's data.
import * as seed from '../data/puducherrySeed.js'
import * as tripSeed from '../data/tripSeed.js'
import { restaurantMenus } from '../data/restaurantMenus.js'
import { places as mahabalipuramPlaces } from '../data/mahabalipuramPlaces.js'
import { places as maduraiPlaces } from '../data/maduraiPlaces.js'
import { places as rameswaramPlaces } from '../data/rameswaramPlaces.js'
import { places as kanyakumariPlaces } from '../data/kanyakumariPlaces.js'
import { places as ootyPlaces } from '../data/ootyPlaces.js'
import { places as kodaikanalPlaces } from '../data/kodaikanalPlaces.js'
import { GENERATED } from './generated.js'
// Places that passed scripts/verify_places.py (second-source position, text and photo checks), with what was checked.
import VERIFIED from '../data/verification.json' with { type: 'json' }

const checked = (list) => list.map((p) => (VERIFIED[p.id] && p.data_status === 'unverified'
  ? { ...p, data_status: 'verified', updated_at: VERIFIED[p.id].checked, verification: VERIFIED[p.id] } : p))
import { currentRegionId } from './current.js'

const EMPTY = Object.freeze({
  places: [], featuredPlaces: [], facilities: [], benchmarks: [], sampleBills: [], landmarks: [],
  areas: [], restaurants: [], busRoutes: [], menus: [],
})

const BUNDLED = {
  puducherry: {
    places: seed.places,
    featuredPlaces: seed.featuredPlaces,
    facilities: seed.facilities,
    benchmarks: seed.benchmarks,
    sampleBills: seed.sampleBills,
    landmarks: seed.landmarks,
    areas: tripSeed.areas,
    restaurants: tripSeed.restaurants,
    busRoutes: tripSeed.busRoutes,
    menus: restaurantMenus,
  },
  // Places only (team spreadsheet, 24 Dec 2026). Facilities, menus, prices and buses are not surveyed yet.
  mahabalipuram: {
    ...EMPTY,
    places: checked(mahabalipuramPlaces),
  },
  // Places only (Wikidata + Wikipedia + Commons, 25 Dec 2026). Facilities, menus, prices and buses are not surveyed yet.
  madurai: {
    ...EMPTY,
    places: checked(maduraiPlaces),
  },
  // Places only (Wikidata, OpenStreetMap, Wikipedia, Commons; 25 Dec 2026). Facilities, menus, prices and buses are not surveyed yet.
  rameswaram: {
    ...EMPTY,
    places: checked(rameswaramPlaces),
  },
  // Places only (Wikidata, OpenStreetMap, Wikipedia, Commons; 25 Dec 2026). Facilities, menus, prices and buses are not surveyed yet.
  kanyakumari: {
    ...EMPTY,
    places: checked(kanyakumariPlaces),
  },
  // Places only (Wikidata, OpenStreetMap, Wikipedia, Commons; 25 Dec 2026). Facilities, menus, prices and buses are not surveyed yet.
  ooty: {
    ...EMPTY,
    places: checked(ootyPlaces),
  },
  // Places only (team research sheet + Wikidata / OpenStreetMap / Commons; 25 Dec 2026). Facilities, menus, prices and buses are not surveyed yet.
  kodaikanal: {
    ...EMPTY,
    places: checked(kodaikanalPlaces),
  },
  // Regions built by scripts/region_pipeline.py (Wikidata + Wikipedia + OpenStreetMap + Commons). Places only.
  ...Object.fromEntries(Object.entries(GENERATED).map(([id, places]) => [id, { ...EMPTY, places: checked(places) }])),
}

/** The current (or given) region's bundled data; empty lists for a region without data. */
export const regionData = (id = currentRegionId()) => BUNDLED[id] || EMPTY

/** Places of every region, for things that span regions (a saved trip). */
export const allRegionPlaces = () => Object.values(BUNDLED).flatMap((d) => d.places)

/** Counts for Explore: how much each region really has. */
export function regionCoverage(id) {
  const d = regionData(id)
  return { places: d.places.length, facilities: d.facilities.length, menus: d.menus.length, busRoutes: d.busRoutes.length }
}
