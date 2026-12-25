// Central runtime config. Every value comes from Vite's VITE_ env variables
// (sign-in IDs can also come from src/config/signin.js).
import * as SIGNIN from './signin.js'
import { defaultPack } from '../regions/registry.js'

const raw = import.meta.env || {}

// How the app talks to the FastAPI backend (see src/api/http.js):
//   auto — use the backend, fall back to sample data per endpoint (default)
//   live — backend only;  mock — sample data only (offline demo)
// Older .env files only set VITE_DEMO_MODE. Both values now mean 'auto': with no
// backend running, auto shows the same sample data the old demo mode did, and it
// switches to live data by itself once the backend is up. Use VITE_API_MODE=mock
// for a strictly offline demo.
const legacy = raw.VITE_DEMO_MODE == null ? null : 'auto'
export const API_MODE = ['auto', 'live', 'mock'].includes(String(raw.VITE_API_MODE).toLowerCase())
  ? String(raw.VITE_API_MODE).toLowerCase()
  : legacy || 'auto'
export const DEMO_MODE = API_MODE === 'mock'
export const API_URL = (raw.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')
export const SUPABASE_URL = raw.VITE_SUPABASE_URL || ''
export const SUPABASE_ANON_KEY = raw.VITE_SUPABASE_ANON_KEY || ''
// Map & routing providers (all optional — the app falls back to free OSM services)
export const GEOAPIFY_TILES_KEY = raw.VITE_GEOAPIFY_TILES_KEY || ''   // map tiles
export const GEOAPIFY_API_KEY = raw.VITE_GEOAPIFY_API_KEY || GEOAPIFY_TILES_KEY // search + routes
// Live map and navigation (VITE_FEATURE_LIVE_NAV). A Mapbox PUBLIC token (pk.), restricted to your site's URLs.
export const MAPBOX_TOKEN = raw.VITE_MAPBOX_TOKEN || ''
export const ORS_API_KEY = raw.VITE_ORS_API_KEY || ''                 // step-free wheelchair routes
// Social sign-in (optional). Create these yourself — see docs/SOCIAL_LOGIN.md.
// Sign-in IDs: .env first, then src/config/signin.js. The hosted preview page can't load Google's
// or Facebook's sign-in scripts, so it never uses them.
const HOSTED_PREVIEW = raw.VITE_HOSTED_PREVIEW === 'true'
export const GOOGLE_CLIENT_ID = HOSTED_PREVIEW ? '' : raw.VITE_GOOGLE_CLIENT_ID || SIGNIN.GOOGLE_CLIENT_ID || ''
export const FACEBOOK_APP_ID = HOSTED_PREVIEW ? '' : raw.VITE_FACEBOOK_APP_ID || SIGNIN.FACEBOOK_APP_ID || ''
export const FACEBOOK_API_VERSION = raw.VITE_FACEBOOK_API_VERSION || 'v23.0'
export const SUPABASE_ENABLED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY)

// Feature flags for the improvement items. All default OFF; turn one on with VITE_FEATURE_<NAME>=true.
const flag = (name) => ['1', 'true', 'yes', 'on'].includes(String(raw[name] ?? '').toLowerCase())
export const FEATURES = {
  rateLimitUi: flag('VITE_FEATURE_RATE_LIMIT_UI'), // 1: friendly 429 banner, countdown, outbox back-off
  regions: flag('VITE_FEATURE_REGIONS'), // region packs: region picker + Explore Tamil Nadu & Puducherry
  eatGuide: flag('VITE_FEATURE_EAT_GUIDE'), // "Eat" screen: restaurants with menus, menu book, set your own table
  destPicker: flag('VITE_FEATURE_DEST_PICKER'), // "Where's this trip?" page after login; removes the form from Trip Plan
  swiggy: flag('VITE_FEATURE_SWIGGY'), // Eat: AI-assisted Swiggy ordering (backend SWIGGY_MODE mock|live)
  dayPlan: flag('VITE_FEATURE_DAY_PLAN'), // Saved: "Plan my day" by part of day and weather, with packing tips
  tripSuggest: flag('VITE_FEATURE_TRIP_SUGGEST'), // home town step, From → To trip start, suggestions by likes, time and weather
  supabase: flag('VITE_FEATURE_SUPABASE'), // accounts, saved places, swipes, trips and groups stored in Supabase (needs URL + anon key)
  orderApps: flag('VITE_FEATURE_ORDER_APPS'),
  map3d: flag('VITE_FEATURE_MAP3D'), // Yatra Access: 3D map (MapLibre, OpenFreeMap streets, 3D buildings, terrain); flat map is the fallback
  sosKeyword: flag('VITE_FEATURE_SOS_KEYWORD'), // Travel Safety: emergency keyword → siren, GPS, Call 112 button, ready messages (needs safety)
  liveNav: flag('VITE_FEATURE_LIVE_NAV'), // Yatra Access: live Mapbox 3D map, live traffic, your moving location, turn-by-turn navigation (needs VITE_MAPBOX_TOKEN)
  placePop: flag('VITE_FEATURE_PLACE_POP'), // Yatra Access: after Route here / Navigate, the map flies to the place, lifts its building in 3D and shows a pop-up card
  mapsUi: flag('VITE_FEATURE_MAPS_UI'), // Yatra Access as a full-screen maps app: floating search and chips, bottom sheet / side panel, locate button
  savedBoard: flag('VITE_FEATURE_SAVED_BOARD'), // Saved trip as a pin board: photo cards, string in trip order, timeline, route tracker
  safety: flag('VITE_FEATURE_SAFETY'), // Travel Safety: emergency numbers, location (current / last known), WhatsApp sharing, trusted contacts, nearby services // Eat: place the table's order through a food app (delivery / takeaway / dine-in)
}

// Pilot city: now read from the Puducherry region pack (regions/puducherry/region.json), same values as
// before. Code that should follow the chosen region uses currentRegion() from src/regions/current.js.
const PILOT = defaultPack()
export const CITY = {
  name: PILOT.name,
  center: PILOT.map.center, // Promenade area
  zoom: PILOT.map.zoom,
  // Keep the map (and tile credits) inside the pilot area
  bounds: PILOT.map.bounds,
}
