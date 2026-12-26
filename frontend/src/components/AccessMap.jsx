import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { shortDesc } from '../utils/text.js'
import { MapContainer, TileLayer, Marker, Polyline, Circle, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import {
  Accessibility, MapPinned, Toilet, Droplets, Hospital, ParkingCircle, Armchair, Baby, Bus, TrendingUp, MapPin, X, Flag, Navigation, AlertTriangle,
  ShieldCheck, Clock, Store, Landmark, Layers, Loader2, Heart, PencilLine, ListChecks, BellRing, LocateFixed, Search,
  Route as RouteIcon,
} from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { getNearbyFacilities, getAllPlaces, getRoute, getRecentReports } from '../api/client.js'
import { FACILITY_TYPES, recommendedAlternative, placeMeetsProfile } from '../utils/mobilityRules.js'
import { needsLabel, isStandard } from '../utils/needs.js'
import { walkDistance, formatWalk, formatDistance, clusterScreenPoints, CLUSTER_BELOW_ZOOM, haversine, DETOUR_FACTOR, WALK_M_PER_MIN, SENIOR_WALK_M_PER_MIN } from '../utils/geo.js'
import { placeFacts, matchRequirements, NEED_REQUIREMENTS } from '../utils/accessFacts.js'
import { useObservations, useRequirements } from '../state/accessStore.js'
import { useA11yPrefs } from '../state/a11yPrefs.js'
import { useBarriers, addBarrier } from '../state/routeStore.js'
import { BARRIER_TYPES, barriersOnRoute, routeVerdict, pointAlong } from '../utils/routeRules.js'
import { rememberPlace, suggestCorrection, CORRECTION_FIELDS } from '../state/placeMemory.js'
import { findPlace } from '../utils/placeIdentity.js'
import { useSession } from '../api/auth.js'
import { toNeeds } from '../utils/needs.js'
import { effectiveReliability } from '../utils/trustRules.js'
import { CITY, GEOAPIFY_TILES_KEY, MAPBOX_TOKEN } from '../config/env.js'
import { googleMapsUrl } from '../nav/mapbox.js'
import PlacePop from './PlacePop.jsx'
import { useRegion } from '../regions/current.js'
import { SectionTitle, Chip, DataBadge, AccessBadges, placeSpend, PlaceNotes, formatDate, CATEGORY_LABEL, ErrorState, LoadingState, errorText, AddressLine } from './ui.jsx'
import { MenuButton } from './MenuSheet.jsx'
import { CATEGORY_ICON } from './SwipeCard.jsx'
import ReportStatus, { ISSUE_LABEL, timeAgo, VerifyBar } from './ReportStatus.jsx'

const FAC_ICON = {
  toilet: Toilet, water: Droplets, hospital: Hospital, parking: ParkingCircle,
  rest_area: Armchair, baby_care: Baby, bus_stop: Bus, ramp: TrendingUp,
}

import { walkOrder, routeLengthM } from '../utils/walkRoute.js'
import { FEATURES } from '../config/env.js'
import { facilityIcon, placeIcon, userIcon, routeStartIcon, routeEndIcon, PLACE_COLOR, isStore, clusterIcon, barrierIcon, walkStopIcon } from './mapMarkers.js'

/* ---------------- custom L.divIcon markers (never default PNGs) ---------------- */
// 3D map (VITE_FEATURE_MAP3D): MapLibre, loaded only when used; the flat Leaflet map stays the fallback.
const Map3D = lazy(() => import('./Map3D.jsx'))
const POP_ANCHOR = L.divIcon({ className: '', html: '', iconSize: [0, 0] })
const LiveMap = lazy(() => import('./LiveMap.jsx'))

/* ---------------- base map tiles ---------------- */
// Light street map. Geoapify "osm-bright" (key 1 = VITE_GEOAPIFY_TILES_KEY) at @2x on 512-px tiles:
// street names render twice as large and crisp, and each tile covers 4x the area (fewer credits).
// A touch of extra contrast in CSS (.yp-tiles) darkens street names. Without a key: CARTO Voyager (light).
// The required credit (MAP_CREDIT) sits in a small corner label on the map; ⓘ shows the full line.
const GEO_TILES = GEOAPIFY_TILES_KEY
  ? `https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}@2x.png?apiKey=${GEOAPIFY_TILES_KEY}`
  : null
const BASE_TILES = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'
// Hosted preview (npm run build:preview): the host blocks outside images, so no street-map
// background; markers, names, routes and panels all still work.
const NO_TILES = import.meta.env.VITE_HOSTED_PREVIEW === 'true'
export const MAP_CREDIT = GEO_TILES
  ? 'Powered by Geoapify, © OpenMapTiles, © OpenStreetMap contributors, Routes: Geoapify, OpenRouteService'
  : 'Map data © OpenStreetMap contributors, Map style © CARTO, Routes: Geoapify, OpenRouteService, OSRM'

/** Licence credit for the map data and tiles: short in the corner, full text on ⓘ. */
function MapCredit() {
  const [open, setOpen] = useState(false)
  return (
    <div className="absolute bottom-1.5 right-1.5 z-[500] flex max-w-[calc(100%-12px)] items-end justify-end" data-testid="map-credit">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={open ? 'Hide map credits' : 'Show map credits'}
        className="rounded-md bg-white/80 px-1.5 py-0.5 text-left text-[10px] leading-snug text-slate-600 backdrop-blur hover:bg-white">
        {open ? MAP_CREDIT : '© OpenStreetMap, ⓘ'}
      </button>
    </div>
  )
}

/* ---------------- geofenced reconfirm prompt: dismissals ---------------- */
const NEARBY_M = 75
const DISMISS_KEY = 'yp:nearby-dismissed'
const today = () => new Date().toISOString().slice(0, 10)
function readDismissed() {
  try {
    const v = JSON.parse(localStorage.getItem(DISMISS_KEY) || '{}')
    return v.day === today() && Array.isArray(v.ids) ? v.ids : []
  } catch {
    return []
  }
}
function writeDismissed(id) {
  const ids = [...new Set([...readDismissed(), id])]
  try { localStorage.setItem(DISMISS_KEY, JSON.stringify({ day: today(), ids })) } catch { /* ignore */ }
  return ids
}

/** Tracks the zoom level so place names can show permanently once zoomed in. */
function ZoomWatch({ onZoom }) {
  const map = useMapEvents({ zoomend: () => onZoom(map.getZoom()) })
  return null
}

/* ---------------- map controller: fly on selection ---------------- */

function FlyTo({ target, zoom = 17 }) {
  const map = useMap()
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), zoom), { duration: 0.8 })
  }, [target?.lat, target?.lng, target?.nonce]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function FitTo({ points, nonce, roomTop = 80 }) {
  const map = useMap()
  useEffect(() => {
    if (points?.length >= 2) map.flyToBounds(L.latLngBounds(points), { paddingTopLeft: [80, roomTop], paddingBottomRight: [80, 80], duration: 0.8, maxZoom: 17 })
  }, [nonce]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/* ================================ Component ================================ */

export default function AccessMap() {
  const { profile, userLocation, mapFocus, openReport, reportsVersion, dataVersion, savedIds, toggleSave, announce, gpsStatus, useGps } = useApp()
  const observations = useObservations()
  const savedReqs = useRequirements()
  const prefs = useA11yPrefs()
  const barriers = useBarriers()
  const [fitsOnly, setFitsOnly] = useState(false)
  const [nearbyDismissed, setNearbyDismissed] = useState(() => readDismissed())
  const [loadError, setLoadError] = useState(null)
  const [tries, setTries] = useState(0)
  const [facilities, setFacilities] = useState(null)
  const [places, setPlaces] = useState([])
  const [types, setTypes] = useState([]) // [] = all
  // Map area from the region pack (Puducherry: the same centre, zoom and bounds as before).
  const region = useRegion()
  const view = region?.map || CITY
  const [zoom, setZoom] = useState(view.zoom)
  const [openOnly, setOpenOnly] = useState(false)
  const [layers, setLayers] = useState({ facilities: true, tourist: true, stores: true, walk: true })
  const [selected, setSelected] = useState(null) // { kind: 'facility'|'place', id }
  // Destination pop-up after Route here (flag): which target it is for.
  const [popFor, setPopFor] = useState(null)
  const [route, setRoute] = useState(null) // { from, to, nonce, loading, coords, distance_m, duration_min, steps, provider, approximate, note }
  const routeReq = useRef(0)
  const handledFocus = useRef(null)
  const [listTab, setListTab] = useState('facilities')
  const [flyTarget, setFlyTarget] = useState(null)
  const [flyBounds, setFlyBounds] = useState(null)
  const listRef = useRef(null)

  const [recent, setRecent] = useState([])
  // Reload whenever a report is submitted so trust-weighted changes show up at once.
  useEffect(() => {
    let alive = true
    setLoadError(null)
    getNearbyFacilities(userLocation, profile, null)
      .then((f) => alive && setFacilities(f))
      .catch((e) => alive && (setLoadError(e), setFacilities([])))
    getAllPlaces().then((p) => alive && setPlaces(p)).catch((e) => alive && (setLoadError(e), setPlaces([])))
    getRecentReports(8).then((r) => alive && setRecent(r)).catch(() => alive && setRecent([]))
    return () => { alive = false }
  }, [userLocation, profile, reportsVersion, dataVersion, tries])

  // Respond to focusFacilityOnMap(id) from other tabs
  useEffect(() => {
    if (!mapFocus || !facilities || handledFocus.current === mapFocus.nonce) return
    const f = facilities.find((x) => x.id === mapFocus.id)
    const p = findPlace(places, mapFocus.id) // also finds a place merged from another source
    if (!f && !p) return // data not loaded yet, try again when it is
    handledFocus.current = mapFocus.nonce // act once; later data reloads must not re-select or re-route
    if (f) select({ kind: 'facility', id: f.id }, f)
    else if (p) select({ kind: 'place', id: p.id }, p)
    if (mapFocus.route && (f || p)) routeTo(f || p) // "Get there" from a card or the saved trip
  }, [mapFocus?.nonce, facilities, places]) // eslint-disable-line react-hooks/exhaustive-deps

  function select(sel, obj) {
    setSelected(sel)
    setRoute(null)
    if (obj) setFlyTarget({ lat: obj.lat, lng: obj.lng, nonce: Date.now() })
    if (sel.kind === 'place') setListTab('places')
    else setListTab('facilities')
  }

  const visibleFacilities = useMemo(
    () => (facilities || []).filter((f) => (!types.length || types.includes(f.type)) && (!openOnly || f.is_open)),
    [facilities, types, openOnly],
  )
  // The traveller's requirements: the saved accessibility profile, else the quick need chips.
  const requirements = useMemo(() => savedReqs ?? [...new Set(toNeeds(profile).flatMap((n) => NEED_REQUIREMENTS[n] || []))], [savedReqs, profile])
  const factsById = useMemo(() => Object.fromEntries(places.map((p) => [p.id, placeFacts(p, observations)])), [places, observations])
  // The team's numbered walk (Mahabalipuram map numbers 1–28): drawn as a golden line between the stops, in order.
  // Stops whose pin is only the town centre stay off the line (they would bend it to a point that isn't theirs).
  const walkStops = useMemo(() => walkOrder(places.filter((p) => p.walk_order != null && Number.isFinite(p.lat) && !p.location_approx)
    .sort((a, b) => a.walk_order - b.walk_order)).map((p, i) => ({ ...p, stop: i + 1 })), [places])
  const walkOn = layers.walk && layers.tourist && walkStops.length > 1
  const walkIds = useMemo(() => new Set(walkOn ? walkStops.map((p) => p.id) : []), [walkOn, walkStops])
  useEffect(() => {
    if (walkStops.length > 1) setFlyBounds({ points: walkStops.map((p) => [p.lat, p.lng]), nonce: Date.now() })
  }, [walkStops])
  const visiblePlaces = useMemo(
    () =>
      places
        .filter((p) => (isStore(p) ? layers.stores : layers.tourist))
        .map((p) => ({ ...p, distance_m: walkDistance(userLocation, p), fit: requirements.length ? matchRequirements(factsById[p.id], requirements) : null }))
        // "Fits my needs" hides places where one of your needs is known NOT to be met. Not known stays visible, and is said.
        .filter((p) => !fitsOnly || !p.fit || p.fit.notMet.length === 0)
        .sort((a, b) => a.distance_m - b.distance_m),
    [places, layers, userLocation, requirements, factsById, fitsOnly],
  )

  // Map clustering (§4.2): below CLUSTER_BELOW_ZOOM, pins closer than ~46 px become one numbered disc.
  // Positions are projected at the current zoom, so panning does not change the groups.
  const clusters = useMemo(() => {
    if (zoom >= CLUSTER_BELOW_ZOOM) return []
    const pts = visiblePlaces.filter((p) => p.id !== selected?.id && !walkIds.has(p.id) && Number.isFinite(p.lat)).map((p) => {
      const pt = L.CRS.EPSG3857.latLngToPoint(L.latLng(p.lat, p.lng), zoom)
      return { id: p.id, x: pt.x, y: pt.y }
    })
    const byId = Object.fromEntries(visiblePlaces.map((p) => [p.id, p]))
    return clusterScreenPoints(pts, 46).filter((g) => g.ids.length > 1).map((g) => {
      const members = g.ids.map((id) => byId[id])
      return { key: g.ids.join('|'), ids: g.ids, members, lat: members.reduce((a, m) => a + m.lat, 0) / members.length, lng: members.reduce((a, m) => a + m.lng, 0) / members.length }
    })
  }, [visiblePlaces, zoom, selected?.id, walkIds])
  const clustered = useMemo(() => new Set(clusters.flatMap((c) => c.ids)), [clusters])
  const [flat2d, setFlat2d] = useState(false) // the 3D map could not start here: show the flat map
  // Live map + navigation (Mapbox) when the flag and a token are set; the old maps stay as the fallback.
  const [liveFail, setLiveFail] = useState('')
  const useLive = Boolean(FEATURES.liveNav && MAPBOX_TOKEN && !liveFail)
  const [navTarget, setNavTarget] = useState(null)
  const livePins = useMemo(() => (useLive ? [
    ...visiblePlaces.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)).map((p) => ({ key: `p-${p.id}`, id: p.id, kind: 'place', name: p.name, lat: p.lat, lng: p.lng })),
    ...(layers.facilities ? visibleFacilities.filter((f) => Number.isFinite(f.lat)).map((f) => ({ key: `f-${f.id}`, id: f.id, kind: 'facility', name: f.name, lat: f.lat, lng: f.lng })) : []),
  ] : []), [useLive, visiblePlaces, visibleFacilities, layers.facilities])
  const navigate = FEATURES.liveNav ? (t) => {
    if (useLive) setNavTarget({ lat: t.lat, lng: t.lng, name: t.name, nonce: Date.now() })
    else window.open(googleMapsUrl(t), '_blank', 'noopener')
  } : null
  const use3d = FEATURES.map3d && !flat2d && !useLive
  const popActive = Boolean(FEATURES.placePop && popFor && route && route.to === popFor.target)
  const popKind = popActive ? (CATEGORY_LABEL[popFor.target.category] || FACILITY_TYPES[popFor.target.type]?.label || '') : ''
  const popSummary = popActive && !route.loading && route.duration_min != null ? `${route.duration_min} min, ${formatDistance(route.distance_m)}${route.approximate ? ' (approx.)' : ''}` : ''
  const popNode = popActive ? <PlacePop place={popFor.target} kind={popKind} summary={popSummary} loading={route.loading} /> : null

  // Barriers reported on the current route (§4.1).
  const routeBarriers = useMemo(() => (route?.coords ? barriersOnRoute(route.coords, barriers) : []), [route, barriers])

  // Geofenced reconfirm prompt (§4.2): only if the traveller turned it on AND is sharing location.
  // Position is compared on this device; nothing is stored or sent.
  const nearbyAsk = useMemo(() => {
    if (!prefs.nearbyPrompts || gpsStatus !== 'on' || !userLocation.accuracy || userLocation.accuracy > 100) return null
    let best = null
    for (const p of places) {
      const d = haversine(userLocation, p)
      if (d > NEARBY_M || nearbyDismissed.includes(p.id)) continue
      const stale = (factsById[p.id] || []).filter((f) => f.value !== 'unknown' && (f.status === 'needs_reconfirmation' || f.status === 'outdated'))
      if (stale.length && (!best || d < best.d)) best = { p, d, stale }
    }
    return best
  }, [prefs.nearbyPrompts, gpsStatus, userLocation, places, factsById, nearbyDismissed])
  const dismissNearby = (id) => setNearbyDismissed(writeDismissed(id))

  const selFacility = selected?.kind === 'facility' ? facilities?.find((f) => f.id === selected.id) : null
  const selPlace = selected?.kind === 'place' ? visiblePlaces.find((p) => p.id === selected.id) || places.find((p) => p.id === selected.id) : null
  const needsAlternative = selFacility && (!selFacility.is_open || !selFacility.meets_profile)
  const alternative = needsAlternative ? recommendedAlternative(selFacility, facilities || []) : null
  const presetLabel = needsLabel(profile)

  // Recently viewed, with the facts as shown, so they open offline (§4.2).
  useEffect(() => {
    if (selPlace) rememberPlace(selPlace, factsById[selPlace.id] || [])
  }, [selPlace?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const routeTo = async (target) => {
    if (FEATURES.placePop) setPopFor({ target, nonce: Date.now() })
    const req = ++routeReq.current
    const from = { lat: userLocation.lat, lng: userLocation.lng }
    setSelected({ kind: target.type ? 'facility' : 'place', id: target.id })
    setRoute({ from, to: target, loading: true, nonce: Date.now() })
    const r = await getRoute(from, { lat: target.lat, lng: target.lng }, profile)
    if (req !== routeReq.current) return // a newer route was requested
    setRoute({ from, to: target, ...r, loading: false, nonce: Date.now() })
    announce(`Route to ${target.name}: about ${r.duration_min} minutes, ${formatDistance(r.distance_m)}${r.approximate ? ', approximate' : ''}`)
  }

  const toggleType = (t) => setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]))

  // Maps view (flag): which size the panel is on phones.
  const gm = Boolean(FEATURES.mapsUi)
  const [sheet, setSheet] = useState('peek') // peek | half | full
  useEffect(() => { if (gm && (selected || route)) setSheet((v) => (v === 'peek' ? 'half' : v)) }, [gm, selected, route])
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches)
  useEffect(() => {
    const mq = window.matchMedia?.('(min-width: 1024px)')
    if (!mq) return undefined
    const on = () => setWide(mq.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  const viewPadding = gm ? (wide ? { top: 60, bottom: 20, left: 420, right: 20 }
    : { top: 150, bottom: sheet === 'peek' ? 110 : sheet === 'half' ? Math.round((typeof window !== 'undefined' ? window.innerHeight - 232 : 600) * 0.5) : 60, left: 0, right: 0 }) : undefined
  const locateMe = () => {
    if (gpsStatus === 'on' && Number.isFinite(userLocation.lat)) setFlyTarget({ lat: userLocation.lat, lng: userLocation.lng, nonce: Date.now() })
    else useGps()
  }
  useEffect(() => { if (gm && gpsStatus === 'on' && Number.isFinite(userLocation.lat)) setFlyTarget({ lat: userLocation.lat, lng: userLocation.lng, nonce: Date.now() }) }, [gm, gpsStatus]) // eslint-disable-line react-hooks/exhaustive-deps

  const filtersEl = (
    <>
      {/* Filters */}
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
        <Chip active={layers.tourist} onClick={() => setLayers((l) => ({ ...l, tourist: !l.tourist }))}><span className="inline-flex items-center gap-1.5"><Landmark size={16} aria-hidden />Tourist spots</span></Chip>
        <Chip active={layers.stores} onClick={() => setLayers((l) => ({ ...l, stores: !l.stores }))}><span className="inline-flex items-center gap-1.5"><Store size={16} aria-hidden />Stores & eateries</span></Chip>
        {walkStops.length > 1 && (
          <Chip active={layers.walk} onClick={() => setLayers((l) => ({ ...l, walk: !l.walk }))}><span className="inline-flex items-center gap-1.5" data-testid="walk-chip"><RouteIcon size={16} aria-hidden />Heritage walk, {walkStops.length} stops</span></Chip>
        )}
        <Chip active={layers.facilities} onClick={() => setLayers((l) => ({ ...l, facilities: !l.facilities }))}><span className="inline-flex items-center gap-1.5"><Layers size={16} aria-hidden />Facilities</span></Chip>
        <span className="mx-1 w-px shrink-0 bg-slate-300" aria-hidden />
        <Chip active={openOnly} onClick={() => setOpenOnly((o) => !o)}>Open only</Chip>
        <Chip active={fitsOnly} onClick={() => setFitsOnly((o) => !o)} disabled={!requirements.length}
          title={requirements.length ? 'Hide places where one of your needs is known not to be met' : 'Choose your needs in Profile › Accessibility first'}>
          <span className="inline-flex items-center gap-1.5"><ListChecks size={16} aria-hidden />Fits my needs{requirements.length ? ` (${requirements.length})` : ''}</span>
        </Chip>
      </div>
      {layers.facilities && (
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-3">
          {Object.entries(FACILITY_TYPES).filter(([t]) => t !== 'parking').map(([t, meta]) => {
            const Icon = FAC_ICON[t]
            const on = types.includes(t)
            return (
              <button key={t} type="button" aria-pressed={on} onClick={() => toggleType(t)}
                className={`inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold ring-1 ${on ? 'text-white ring-transparent' : 'bg-white text-slate-700 ring-slate-300'}`}
                style={on ? { background: meta.color } : undefined}>
                <Icon size={16} aria-hidden style={on ? undefined : { color: meta.color }} /> {meta.label}
              </button>
            )
          })}
        </div>
      )}

    </>
  )
  const mapEl = (
    <>
        {/* Map */}
        <div className={gm ? 'yp-lightmap absolute inset-0 isolate overflow-hidden bg-[#f2eee4]' : 'yp-lightmap relative isolate min-w-0 h-[58vh] min-h-[380px] overflow-hidden rounded-3xl bg-[#f2eee4] shadow-xl ring-1 ring-gold-300/60 lg:h-[calc(100vh-260px)]'}>
          {/* Reroute banner */}
          {needsAlternative && (
            <div className="absolute inset-x-2 top-2 z-[500] rounded-2xl bg-[#8c2f39] p-3 text-white shadow-lg" role="alert">
              <p className="flex items-start gap-2 text-sm font-bold">
                <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
                {!selFacility.is_open ? `${selFacility.name} is reported closed.` : `${selFacility.name} may not work for you (${presetLabel}).`}
              </p>
              {alternative ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <p className="text-sm">Nearest working option: <strong>{alternative.name}</strong>, {formatWalk(alternative.distance_m, profile)}</p>
                  <button type="button" onClick={() => routeTo(alternative)} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-bold text-rose-700">
                    <Navigation size={16} aria-hidden /> Route to alternative
                  </button>
                </div>
              ) : (
                <p className="mt-1 text-sm">No working alternative of this type nearby yet.</p>
              )}
            </div>
          )}

          {region?.status !== 'live' && (
            // Planned region: the map opens on it, but nothing is listed until it is surveyed.
            <div className="absolute inset-x-2 top-2 z-[500] rounded-2xl bg-brand-900/95 p-3 text-gold-100 shadow-lg ring-1 ring-gold-500/30 backdrop-blur" role="status" data-testid="region-not-surveyed">
              <p className="text-sm font-bold">{region?.name}, Not surveyed yet</p>
              <p className="mt-0.5 text-sm text-gold-100/80">0 places surveyed. Accessibility: Not surveyed. Missing data never means accessible.</p>
            </div>
          )}
          {!use3d && !useLive && <MapCredit />}
          {useLive && (
            <Suspense fallback={<p className="grid h-full place-items-center text-sm font-semibold text-slate-600">Loading live map</p>}>
              <LiveMap center={view.center} pins={livePins} target={navTarget} onFail={(why) => setLiveFail(why || 'failed')}
                onPick={(pin) => select({ kind: pin.kind, id: pin.id }, pin)} />
            </Suspense>
          )}
          {FEATURES.liveNav && liveFail && (
            <p role="status" data-testid="live-fallback" className="absolute inset-x-3 bottom-3 z-[600] mx-auto max-w-md rounded-2xl bg-brand-900/90 px-3 py-2 text-xs font-medium text-gold-100">
              {liveFail === 'token' ? 'Live map off: the Mapbox token was refused. Showing the standard map.' : 'Live map couldn’t start here. Showing the standard map.'}
            </p>
          )}
          {use3d && (
            <Suspense fallback={<p className="grid h-full place-items-center text-sm font-semibold text-slate-600">Loading 3D map</p>}>
              <Map3D key={region?.id || 'default'} regionId={region?.id || 'puducherry'} center={view.center} zoom={view.zoom} bounds={view.bounds} onZoom={setZoom} onFail={(why) => { console.warn('3D map off:', why); setFlat2d(true) }}
                flyTarget={flyTarget}
                viewPadding={viewPadding}
                fit={flyBounds && (!route || flyBounds.nonce > (route.nonce || 0)) ? flyBounds : route && !popActive ? { points: route.coords || [[route.from.lat, route.from.lng], [route.to.lat, route.to.lng]], nonce: route.nonce } : null}
                pop={popActive ? { lat: popFor.target.lat, lng: popFor.target.lng, nonce: popFor.nonce, node: popNode, fitPoints: route.coords || null } : null}
                circle={userLocation.accuracy ? { lat: userLocation.lat, lng: userLocation.lng, radius: userLocation.accuracy } : null}
                lines={[
                  ...(walkOn ? [{ id: 'walk', coords: walkStops.map((p) => [p.lat, p.lng]), strokes: [{ color: '#0F3D33', width: 9, opacity: 0.55 }, { color: '#F3C75F', width: 5 }] }] : []),
                  ...(route?.coords ? [{ id: 'route', coords: route.coords, strokes: [
                    { color: '#ccae7f', width: 18, opacity: 0.28 }, { color: '#ffffff', width: 10, opacity: 0.95 },
                    { color: '#0a5c48', width: 6, dash: route.approximate ? [2, 1.5] : null }, { color: '#ccae7f', width: 2, dash: route.approximate ? [6, 4.5] : null }] }] : []),
                ]}
                markers={[
                  { key: 'me', lat: userLocation.lat, lng: userLocation.lng, icon: userIcon, title: 'You are here', z: 1000 },
                  ...clusters.map((c) => ({ key: c.key, lat: c.lat, lng: c.lng, icon: clusterIcon(c.ids.length), z: 50,
                    title: `${c.ids.length} places here. Zoom in to see them.`, onClick: () => setFlyBounds({ points: c.members.map((m) => [m.lat, m.lng]), nonce: Date.now() }),
                    tooltip: { text: `${c.ids.length} places: ${c.members.slice(0, 3).map((m) => m.name).join(', ')}${c.ids.length > 3 ? ` and ${c.ids.length - 3} more` : ''}` } })),
                  ...visiblePlaces.filter((p) => !clustered.has(p.id) && !walkIds.has(p.id)).map((p) => ({ key: p.id, lat: p.lat, lng: p.lng, icon: placeIcon(p, selected?.id === p.id), title: p.name,
                    z: selected?.id === p.id ? 900 : 0, onClick: () => select({ kind: 'place', id: p.id }, p),
                    tooltip: selected?.id === p.id ? { text: p.name, permanent: true } : zoom >= (isStore(p) ? 17 : 15) ? { kind: 'name', text: p.name, permanent: true, small: isStore(p) } : { text: p.name } })),
                  ...(layers.facilities ? visibleFacilities.map((f) => ({ key: f.id, lat: f.lat, lng: f.lng, icon: facilityIcon(f, selected?.id === f.id), title: f.name,
                    z: selected?.id === f.id ? 900 : 100, onClick: () => select({ kind: 'facility', id: f.id }, f),
                    tooltip: selected?.id === f.id ? { text: `${f.name}${f.is_open ? '' : ', closed'}`, permanent: true } : zoom >= 17 ? { kind: 'name', text: `${f.name}${f.is_open ? '' : ', closed'}`, permanent: true, small: true } : { text: `${f.name}${f.is_open ? '' : ', closed'}` } })) : []),
                  ...(walkOn ? walkStops.map((p) => ({ key: `walk-${p.id}`, lat: p.lat, lng: p.lng, icon: walkStopIcon(p.stop, selected?.id === p.id), title: `Stop ${p.stop}: ${p.name}`,
                    z: selected?.id === p.id ? 950 : 600, onClick: () => select({ kind: 'place', id: p.id }, p), tooltip: { text: `${p.stop}. ${p.name}`, permanent: selected?.id === p.id } })) : []),
                  ...routeBarriers.map((b) => ({ key: b.id, lat: b.lat, lng: b.lng, icon: barrierIcon(b), title: `Barrier: ${BARRIER_TYPES[b.type]?.label}`, z: 1050,
                    tooltip: { text: `${b.sample ? 'Sample, ' : ''}${BARRIER_TYPES[b.type]?.label}${b.stale ? ', old report' : ''}` } })),
                  ...(route?.coords ? [
                    { key: 'route-start', lat: route.coords[0][0], lng: route.coords[0][1], icon: routeStartIcon, title: 'Route start', z: 1100 },
                    { key: 'route-end', lat: route.coords.at(-1)[0], lng: route.coords.at(-1)[1], icon: routeEndIcon, title: 'Route end', z: 1200 },
                  ] : []),
                ]} />
            </Suspense>
          )}
          {!use3d && !useLive && <MapContainer key={region?.id || 'default'} center={[view.center.lat, view.center.lng]} zoom={view.zoom} className={`h-full w-full ${NO_TILES ? 'yp-gridmap' : ''}`} zoomControl={false} attributionControl={false}
            preferCanvas maxBounds={view.bounds} maxBoundsViscosity={0.8} minZoom={12} maxZoom={19}>
            {NO_TILES ? null : GEO_TILES ? (
              <TileLayer url={GEO_TILES} tileSize={512} zoomOffset={-1} maxNativeZoom={20} maxZoom={19} className="yp-tiles"
                updateWhenIdle updateWhenZooming={false} keepBuffer={1} crossOrigin="anonymous" />
            ) : (
              <TileLayer url={BASE_TILES} maxNativeZoom={19} maxZoom={19} className="yp-tiles" detectRetina={false}
                updateWhenIdle updateWhenZooming={false} keepBuffer={1} crossOrigin="anonymous" />
            )}
            <ZoomWatch onZoom={setZoom} />
            <FlyTo target={flyTarget} />
            {route && <FitTo points={route.coords || [[route.from.lat, route.from.lng], [route.to.lat, route.to.lng]]} nonce={route.nonce} roomTop={popActive ? 240 : 80} />}
            {popActive && (
              <Marker position={[popFor.target.lat, popFor.target.lng]} icon={POP_ANCHOR} interactive={false} keyboard={false} zIndexOffset={1300}>
                <Tooltip permanent direction="top" offset={[0, 0]} opacity={1} className="yp-pop-tip" interactive>{popNode}</Tooltip>
              </Marker>
            )}

            {userLocation.accuracy && <Circle center={[userLocation.lat, userLocation.lng]} radius={userLocation.accuracy} pathOptions={{ color: '#0a5c48', weight: 1, fillOpacity: 0.08 }} />}
            <Marker position={[userLocation.lat, userLocation.lng]} icon={userIcon} keyboard={false} title="You are here" zIndexOffset={1000} />

            {clusters.map((c) => (
              <Marker key={c.key} position={[c.lat, c.lng]} icon={clusterIcon(c.ids.length)} alt={`${c.ids.length} places here. Zoom in to see them.`} zIndexOffset={50}
                eventHandlers={{ click: () => setFlyBounds({ points: c.members.map((m) => [m.lat, m.lng]), nonce: Date.now() }) }}>
                <Tooltip direction="top" className="yp-tip">{c.ids.length} places: {c.members.slice(0, 3).map((m) => m.name).join(', ')}{c.ids.length > 3 ? ` and ${c.ids.length - 3} more` : ''}</Tooltip>
              </Marker>
            ))}
            {visiblePlaces.filter((p) => !clustered.has(p.id) && !walkIds.has(p.id)).map((p) => (
              <Marker key={p.id} position={[p.lat, p.lng]} icon={placeIcon(p, selected?.id === p.id)} alt={p.name}
                eventHandlers={{ click: () => select({ kind: 'place', id: p.id }, p) }} zIndexOffset={selected?.id === p.id ? 900 : 0}>
                {selected?.id === p.id
                  ? <Tooltip key="sel" direction="top" className="yp-tip" permanent>{p.name}</Tooltip>
                  : zoom >= (isStore(p) ? 17 : 15) // attractions named from the default zoom, shops when zoomed in
                    ? <Tooltip key="name" direction="right" offset={[12, -14]} className={`yp-name ${isStore(p) ? 'yp-name-sm' : ''}`} permanent>{p.name}</Tooltip>
                    : <Tooltip key="hover" direction="top" className="yp-tip">{p.name}</Tooltip>}
              </Marker>
            ))}
            {layers.facilities && visibleFacilities.map((f) => (
              <Marker key={f.id} position={[f.lat, f.lng]} icon={facilityIcon(f, selected?.id === f.id)} alt={f.name}
                eventHandlers={{ click: () => select({ kind: 'facility', id: f.id }, f) }} zIndexOffset={selected?.id === f.id ? 900 : 100}>
                {selected?.id === f.id
                  ? <Tooltip key="sel" direction="top" className="yp-tip" permanent>{f.name}{f.is_open ? '' : ', closed'}</Tooltip>
                  : zoom >= 17
                    ? <Tooltip key="name" direction="right" offset={[12, -14]} className="yp-name yp-name-sm" permanent>{f.name}{f.is_open ? '' : ', closed'}</Tooltip>
                    : <Tooltip key="hover" direction="top" className="yp-tip">{f.name}{f.is_open ? '' : ', closed'}</Tooltip>}
              </Marker>
            ))}

            {walkOn && (
              <>
                <Polyline positions={walkStops.map((p) => [p.lat, p.lng])} interactive={false} pathOptions={{ color: '#0F3D33', weight: 9, opacity: 0.55, lineCap: 'round', lineJoin: 'round' }} />
                <Polyline positions={walkStops.map((p) => [p.lat, p.lng])} interactive={false} pathOptions={{ color: '#F3C75F', weight: 5, opacity: 1, lineCap: 'round', lineJoin: 'round' }} />
                {walkStops.map((p) => (
                  <Marker key={`walk-${p.id}`} position={[p.lat, p.lng]} icon={walkStopIcon(p.stop, selected?.id === p.id)} alt={`Stop ${p.stop}: ${p.name}`}
                    eventHandlers={{ click: () => select({ kind: 'place', id: p.id }, p) }} zIndexOffset={selected?.id === p.id ? 950 : 600}>
                    <Tooltip direction="top" className="yp-tip" permanent={selected?.id === p.id}>{p.stop}. {p.name}</Tooltip>
                  </Marker>
                ))}
              </>
            )}
            {routeBarriers.map((b) => (
              <Marker key={b.id} position={[b.lat, b.lng]} icon={barrierIcon(b)} alt={`Barrier: ${BARRIER_TYPES[b.type]?.label}`} zIndexOffset={1050}>
                <Tooltip direction="top" className="yp-tip">{b.sample ? 'Sample, ' : ''}{BARRIER_TYPES[b.type]?.label}{b.stale ? ', old report' : ''}</Tooltip>
              </Marker>
            ))}
            {flyBounds && <FitTo points={flyBounds.points} nonce={flyBounds.nonce} />}
            {route?.coords && (
              <>
                {/* glow: wide faint layers under a bright core (canvas has no CSS blur) */}
                <Polyline positions={route.coords} interactive={false} pathOptions={{ color: '#ccae7f', weight: 18, opacity: 0.28, lineCap: 'round', lineJoin: 'round' }} />
                <Polyline positions={route.coords} interactive={false} pathOptions={{ color: '#ffffff', weight: 10, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }} />
                <Polyline positions={route.coords} interactive={false} pathOptions={{ color: '#0a5c48', weight: 6, opacity: 1, lineCap: 'round', lineJoin: 'round', dashArray: route.approximate ? '12 9' : null }} />
                <Polyline positions={route.coords} interactive={false} pathOptions={{ color: '#ccae7f', weight: 2, opacity: 1, lineCap: 'round', lineJoin: 'round', dashArray: route.approximate ? '12 9' : null }} />
                <Marker position={route.coords[0]} icon={routeStartIcon} interactive={false} keyboard={false} zIndexOffset={1100} />
                <Marker position={route.coords.at(-1)} icon={routeEndIcon} interactive={false} keyboard={false} zIndexOffset={1200} />
              </>
            )}
          </MapContainer>}
          {NO_TILES && !use3d && (
            <p className="pointer-events-none absolute bottom-3 left-3 z-[500] max-w-[70%] rounded-full bg-black/55 px-3 py-1.5 text-[11px] font-medium text-gold-100/90 ring-1 ring-white/10 backdrop-blur">
              Preview copy: the street map background is off here. Pins, names and routes still work.
            </p>
          )}
          {walkOn && (
            <p className="absolute inset-x-3 top-14 z-[500] rounded-2xl bg-brand-900/90 sm:inset-x-auto sm:bottom-3 sm:right-3 sm:top-auto sm:max-w-[62%] px-3 py-2 text-[11px] font-medium text-gold-100 ring-1 ring-gold-400/40 backdrop-blur" data-testid="walk-note">
              <span className="font-bold text-gold-300">Golden line:</span> a suggested walk through {walkStops.length} town spots from the team&apos;s map, starting at the Shore Temple (about {Math.round(routeLengthM(walkStops) / 100) / 10} km in straight lines, not street directions). Tap a stop, then Route here.
            </p>
          )}
          <MapLegend facilitiesOn={layers.facilities} />

          {route && <RouteHud route={route} profile={profile} barriers={routeBarriers} onClear={() => setRoute(null)} />}
        </div>

    </>
  )
  const sideEl = (
    <>
        {/* Side: selected details + synced list */}
        <div className="min-w-0 space-y-3">
          {nearbyAsk && !route && (
            <section className="rounded-3xl bg-gold-100 p-4 ring-1 ring-gold-300" aria-label="Reconfirm a place near you" data-testid="nearby-prompt">
              <p className="flex items-center gap-2 font-bold text-brand-900"><BellRing size={18} aria-hidden /> You're next to {nearbyAsk.p.name}</p>
              <p className="mt-1 text-sm text-slate-800">{nearbyAsk.stale.length} fact{nearbyAsk.stale.length > 1 ? 's' : ''} here need{nearbyAsk.stale.length > 1 ? '' : 's'} reconfirming ({nearbyAsk.stale.slice(0, 3).map((f) => f.label.toLowerCase()).join(', ')}). Can you check?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => select({ kind: 'place', id: nearbyAsk.p.id }, nearbyAsk.p)} className="min-h-12 rounded-xl bg-brand-800 px-4 text-sm font-bold text-gold-100">Check the facts</button>
                <button type="button" onClick={() => dismissNearby(nearbyAsk.p.id)} className="min-h-12 rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-gold-400">Not now</button>
              </div>
              <p className="mt-2 text-xs text-slate-600">On from Profile › Accessibility. Your position isn’t saved.</p>
            </section>
          )}
          {route && !route.loading && <RouteSteps route={route} profile={profile} barriers={routeBarriers} />}
          {selFacility && <FacilityCard f={selFacility} profile={profile} onClose={() => setSelected(null)} onRoute={() => routeTo(selFacility)} onNavigate={navigate && (() => navigate(selFacility))} onReport={() => openReport({ target_type: 'facility', target_id: selFacility.id, name: selFacility.name })} />}
          {selPlace && (
            <PlaceCard p={selPlace} profile={profile} saved={savedIds.includes(selPlace.id)} onSave={() => toggleSave(selPlace.id)} onClose={() => setSelected(null)}
              onRoute={() => routeTo(selPlace)} onNavigate={navigate && (() => navigate(selPlace))} onReport={() => openReport({ target_type: 'place', target_id: selPlace.id, name: selPlace.name })} />
          )}

          <div role="tablist" aria-label="List" className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/70 p-1">
            <button role="tab" type="button" aria-selected={listTab === 'facilities'} onClick={() => setListTab('facilities')} className={`min-h-12 rounded-xl text-sm font-bold ${listTab === 'facilities' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>
              Facilities ({layers.facilities ? visibleFacilities.length : 0})
            </button>
            <button role="tab" type="button" aria-selected={listTab === 'places'} onClick={() => setListTab('places')} className={`min-h-12 rounded-xl text-sm font-bold ${listTab === 'places' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>
              Places & stores ({visiblePlaces.length})
            </button>
          </div>

          <p className="text-xs text-slate-600" data-testid="estimate-note">
            <span title={`Straight-line distance × ${DETOUR_FACTOR} at ${WALK_M_PER_MIN} m a minute (${SENIOR_WALK_M_PER_MIN} with Senior assist)`}>Walk times are rough estimates. They don't count steps, crossings, crowds or heat.</span>
            {fitsOnly && requirements.length ? ' "Fits my needs" hides only places known not to fit. "Not known" places stay.' : ''}
          </p>
          <ul ref={listRef} className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
            {loadError ? (
              <li><ErrorState title="Couldn't load the map data" message={errorText(loadError)} onRetry={() => setTries((t) => t + 1)} /></li>
            ) : !facilities ? (
              <li><LoadingState label="Loading toilets, water and places" /></li>
            ) : listTab === 'facilities' ? (
              layers.facilities && visibleFacilities.length ? visibleFacilities.map((f) => <FacilityRow key={f.id} f={f} profile={profile} active={selected?.id === f.id} onClick={() => select({ kind: 'facility', id: f.id }, f)} />)
                : <li className="rounded-2xl bg-white p-4 text-sm text-slate-600">No facilities match these filters.</li>
            ) : visiblePlaces.length ? (
              visiblePlaces.map((p) => <PlaceRow key={p.id} p={p} profile={profile} active={selected?.id === p.id} onClick={() => select({ kind: 'place', id: p.id }, p)} />)
            ) : (
              <li className="rounded-2xl bg-white p-4 text-sm text-slate-600">Turn on Tourist spots or Stores to see places.</li>
            )}
          </ul>

          <section className="card-surface rounded-3xl bg-white p-4 ring-1 ring-slate-200" aria-label="Recent community reports">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600">Recent community reports ({recent.length})</h2>
            {recent.length === 0 ? (
              <p className="mt-1 text-sm text-slate-600">No reports yet.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {recent.map((r) => {
                  const f = facilities?.find((x) => x.id === r.target_id)
                  const p = places.find((x) => x.id === r.target_id)
                  const target = f || p
                  return (
                    <li key={r.id}>
                      <button type="button" disabled={!target} onClick={() => target && select({ kind: f ? 'facility' : 'place', id: target.id }, target)}
                        className="w-full rounded-xl bg-slate-50 p-2.5 text-left text-sm hover:bg-slate-100 disabled:cursor-default">
                        <span className="flex justify-between gap-2">
                          <span className="font-semibold text-slate-900">{ISSUE_LABEL[r.issue]}, {r.target_name || target?.name || r.target_id}</span>
                          <span className="shrink-0 text-xs text-slate-500">{timeAgo(r.created_at)}</span>
                        </span>
                        <span className="mt-1 block text-xs font-semibold text-slate-700">{r.verified ? '✓ Verified, map updated' : `${r.count} of ${r.count + r.remaining_reports} reports, ${r.remaining_reports} more to verify`}</span>
                        <span className="mt-1 block"><VerifyBar progress={r.progress} verified={r.verified} /></span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
    </>
  )

  // Maps view (flag VITE_FEATURE_MAPS_UI): full-screen map, search box and filter chips floating on it, and the
  // details and lists in a panel (bottom sheet on phones, left panel on wide screens), like a phone maps app.
  if (gm) {
    return (
      <div className="yp-gm relative -mx-4 -mt-2 h-[calc(100dvh-232px)] min-h-[460px] overflow-hidden sm:mx-0 sm:rounded-3xl sm:shadow-xl sm:ring-1 sm:ring-gold-300/60 md:h-[calc(100dvh-120px)]" data-testid="maps-view" data-sheet={sheet}>
        <h1 className="sr-only">Yatra Access map</h1>
        {mapEl}
        <div className="absolute left-3 right-3 top-3 z-[700] lg:right-auto lg:w-[400px]">
          <MapSearch places={visiblePlaces} facilities={layers.facilities ? visibleFacilities : []} regionName={region?.name || 'the map'}
            onPick={(kind, obj) => { select({ kind, id: obj.id }, obj); setSheet('half') }} />
        </div>
        <div className="yp-gm-chips no-glass absolute left-0 right-0 top-[66px] z-[650] px-3 lg:left-[424px] lg:top-3">{filtersEl}</div>
        <button type="button" onClick={locateMe} data-testid="gm-locate" aria-label={gpsStatus === 'on' ? 'Show my location' : 'Find my location'}
          className={`yp-gm-locate absolute right-3 z-[640] grid h-12 w-12 place-items-center rounded-full bg-white shadow-lg ring-1 ring-black/10 ${gpsStatus === 'on' ? 'text-[#1a73e8]' : 'text-slate-700'}`}>
          {gpsStatus === 'locating' ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <LocateFixed size={20} aria-hidden />}
        </button>
        <section aria-label="Places and details" data-testid="gm-sheet"
          className={`no-glass absolute inset-x-0 bottom-0 z-[680] flex flex-col rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,.18)] transition-[height] duration-300 lg:inset-x-auto lg:bottom-3 lg:left-3 lg:top-[72px] lg:!h-auto lg:w-[400px] lg:rounded-3xl ${sheet === 'peek' ? 'h-[104px]' : sheet === 'half' ? 'h-[50%]' : 'h-[88%]'}`}>
          <button type="button" onClick={() => setSheet((v) => (v === 'peek' ? 'half' : v === 'half' ? 'full' : 'peek'))} data-testid="gm-sheet-handle"
            aria-label={sheet === 'full' ? 'Make the panel smaller' : 'Make the panel bigger'} className="shrink-0 px-4 pb-1 pt-2 text-left lg:hidden">
            <span className="mx-auto block h-1.5 w-10 rounded-full bg-slate-300" aria-hidden />
            <span className={`mt-2 block text-sm font-bold text-slate-900 ${sheet === 'peek' ? '' : 'sr-only'}`}>{selFacility?.name || selPlace?.name || (route ? 'Your route' : `${visiblePlaces.length} places, ${layers.facilities ? visibleFacilities.length : 0} facilities nearby`)}</span>
          </button>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 lg:pt-3">{sideEl}</div>
        </section>
      </div>
    )
  }

  return (
    <div>
      <SectionTitle icon={MapPinned} title="Yatra Access" subtitle={region?.status === 'live' && region.id === 'puducherry'
        ? 'Accessible places, toilets, water and ramps near you.'
        : `${region?.name}. Wheelchair access first; other needs through your accessibility profile.`} />

      {filtersEl}
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        {mapEl}
        {sideEl}
      </div>
    </div>
  )
}

/* ---------------- maps view: search box ---------------- */

/** Search the places and facilities on the map by name; picking one opens it, like a maps app's search. */
function MapSearch({ places, facilities, regionName, onPick }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const k = q.trim().toLowerCase()
  const hits = k.length < 2 ? [] : [
    ...places.filter((p) => p.name.toLowerCase().includes(k)).map((p) => ({ kind: 'place', obj: p, sub: CATEGORY_LABEL[p.category] || 'Place' })),
    ...facilities.filter((f) => f.name.toLowerCase().includes(k)).map((f) => ({ kind: 'facility', obj: f, sub: FACILITY_TYPES[f.type]?.label || 'Facility' })),
  ].slice(0, 8)
  const pick = (h) => { onPick(h.kind, h.obj); setQ(''); setOpen(false) }
  return (
    <div className="no-glass relative" data-testid="gm-search">
      <label className="relative block">
        <span className="sr-only">Search places and facilities</span>
        <Search size={18} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
        <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
          onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); if (e.key === 'Enter' && hits[0]) pick(hits[0]) }}
          placeholder={`Search ${regionName}`} role="combobox" aria-expanded={open && hits.length > 0} aria-controls="gm-search-list" autoComplete="off"
          className="min-h-12 w-full rounded-full border-0 bg-white pl-11 pr-11 text-[15px] font-medium text-slate-900 shadow-lg ring-1 ring-black/10" />
        {q && <button type="button" onClick={() => { setQ(''); setOpen(false) }} aria-label="Clear search" className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-slate-500 hover:bg-slate-100"><X size={16} aria-hidden /></button>}
      </label>
      {open && k.length >= 2 && (
        <ul id="gm-search-list" role="listbox" className="mt-2 max-h-[50vh] overflow-y-auto rounded-2xl bg-white p-1 shadow-xl ring-1 ring-black/10">
          {hits.length ? hits.map((h) => (
            <li key={`${h.kind}-${h.obj.id}`} role="option" aria-selected={false}>
              <button type="button" onClick={() => pick(h)} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left hover:bg-slate-50">
                <MapPin size={16} className="shrink-0 text-slate-500" aria-hidden />
                <span className="min-w-0"><span className="block break-words text-sm font-bold text-slate-900">{h.obj.name}</span><span className="block text-xs text-slate-500">{h.sub}</span></span>
              </button>
            </li>
          )) : <li className="px-3 py-2 text-sm text-slate-500">No places with that name on the map.</li>}
        </ul>
      )}
    </div>
  )
}

/* ---------------- list rows & cards ---------------- */

function FacilityRow({ f, profile, active, onClick }) {
  const Icon = FAC_ICON[f.type] || MapPin
  const rel = f.reliability_effective ?? effectiveReliability(f)
  return (
    <li>
      <button type="button" onClick={onClick} aria-current={active || undefined} data-testid="facility-row"
        className={`card-surface flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left ring-1 transition ${active ? 'ring-2 ring-brand-600' : 'ring-slate-200 hover:ring-slate-300'}`}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-white" style={{ background: f.is_open ? FACILITY_TYPES[f.type]?.color : '#94a3b8' }}><Icon size={20} aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-semibold text-slate-900">{f.name}</span>
          <span className="block text-sm text-slate-600">
            {formatWalk(f.distance_m, profile)}, {f.is_free ? 'Free' : `₹${f.fee_inr}`}, {Math.round(rel * 100)}% reliable
          </span>
          <span className="mt-1 flex flex-wrap gap-1">
            {!f.is_open && <Tag cls="bg-rose-100 text-rose-800">Closed</Tag>}
            {f.not_usable && <Tag cls="bg-rose-100 text-rose-800">Not usable for you</Tag>}
            {f.is_open && !f.not_usable && !f.meets_profile && <Tag cls="bg-amber-100 text-amber-900">Partly suits you</Tag>}
            {f.accessibility?.wheelchair && <Tag cls="bg-gold-100 text-brand-800">♿ Wheelchair</Tag>}
            {f.accessibility?.baby_change && <Tag cls="bg-pink-100 text-pink-800">Baby change</Tag>}
            {f.report_count > 0 && <Tag cls={f.report_count > (f.base_report_count || 0) ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-700'}>{f.report_count} report{f.report_count === 1 ? '' : 's'}{f.report_count > (f.base_report_count || 0) ? ', new' : ''}</Tag>}
            {f.data_status === 'community' && <Tag cls="bg-amber-100 text-amber-900">Updated by community</Tag>}
          </span>
        </span>
      </button>
    </li>
  )
}

function PlaceRow({ p, profile, active, onClick }) {
  const Icon = CATEGORY_ICON[p.category] || MapPin
  return (
    <li>
      <button type="button" onClick={onClick} aria-current={active || undefined} data-testid="place-row"
        className={`card-surface flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left ring-1 transition ${active ? 'ring-2 ring-brand-600' : 'ring-slate-200 hover:ring-slate-300'}`}>
        <span className={`grid h-11 w-11 shrink-0 place-items-center text-white ${isStore(p) ? 'rounded-xl' : 'rounded-full'}`} style={{ background: PLACE_COLOR[p.category] }}><Icon size={20} aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-semibold text-slate-900">{p.name}</span>
          <span className="block text-sm text-slate-600">{isStore(p) ? 'Store / eatery' : (p.stay_type || p.collections?.[0] || CATEGORY_LABEL[p.category])}, {formatWalk(p.distance_m, profile)}, {placeSpend(p)}</span>
          <span className="mt-1 flex flex-wrap gap-1">
            {p.tags?.includes('family-run') && <Tag cls="bg-rose-100 text-rose-800">Family-run</Tag>}
            {p.community_closed && <Tag cls="bg-rose-100 text-rose-800">Reported closed</Tag>}
            {p.report_count > 0 && <Tag cls="bg-brand-100 text-brand-800">{p.report_count} report{p.report_count === 1 ? '' : 's'}</Tag>}
            {p.fit && <Tag cls={p.fit.notMet.length ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'}>{p.fit.met.length} of {p.fit.total} needs met{p.fit.notMet.length ? `, ${p.fit.notMet.length} not met` : ''}{p.fit.unknown.length ? `, ${p.fit.unknown.length} not known` : ''}</Tag>}
          </span>
        </span>
      </button>
    </li>
  )
}

const Tag = ({ cls, children }) => <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{children}</span>

function CardShell({ title, onClose, children, badge }) {
  return (
    <section className="card-surface rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200" aria-label={title}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-lg font-bold leading-tight text-slate-900">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 grid h-12 w-12 shrink-0 place-items-center rounded-xl hover:bg-slate-100"><X size={18} aria-hidden /></button>
      </div>
      {badge}
      {children}
    </section>
  )
}

/** Live navigation (flag): in-app turn-by-turn, plus the same destination in Google Maps. */
function NavigateButtons({ target, onNavigate }) {
  return (
    <>
      {MAPBOX_TOKEN && <button type="button" onClick={onNavigate} data-testid="card-navigate" className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-[#1a73e8] px-4 text-sm font-bold text-white"><Navigation size={16} aria-hidden />Navigate</button>}
      <a href={googleMapsUrl(target)} target="_blank" rel="noopener noreferrer" data-testid="card-gmaps" className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-slate-800 ring-1 ring-slate-300">Google Maps</a>
    </>
  )
}

function FacilityCard({ f, profile, onClose, onRoute, onNavigate, onReport }) {
  const rel = f.reliability_effective ?? effectiveReliability(f)
  return (
    <CardShell title={f.name} onClose={onClose} badge={<div className="mt-1"><DataBadge status={f.data_status} updatedAt={f.updated_at} sourceLabel={f.source_label} /></div>}>
      <div className="mt-3 space-y-1.5 text-sm text-slate-700">
        <p className="flex items-center gap-2"><Clock size={15} aria-hidden />{f.hours}, {f.is_open ? <span className="font-semibold text-emerald-700">Open</span> : <span className="font-semibold text-rose-700">Reported closed</span>}</p>
        <p className="flex items-center gap-2"><MapPin size={15} aria-hidden />{formatWalk(f.distance_m, profile)} ({formatDistance(f.distance_m)}), {f.is_free ? 'Free' : `₹${f.fee_inr} fee`}</p>
        <p className="flex items-center gap-2"><ShieldCheck size={15} aria-hidden />{Math.round(rel * 100)}% reliable, last checked {formatDate(f.last_verified_at)}</p>
        {f.reason && <p className={`font-medium ${f.not_usable || !f.is_open ? 'text-rose-700' : 'text-slate-700'}`}>{f.reason}</p>}
      </div>
      <div className="mt-3"><ReportStatus targetId={f.id} targetType="facility" targetName={f.name} baseCount={f.base_report_count || 0} compact /></div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onRoute} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white"><Navigation size={16} aria-hidden />Route here</button>
        {onNavigate && <NavigateButtons target={f} onNavigate={onNavigate} />}
        <button type="button" onClick={onReport} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"><Flag size={16} aria-hidden />Report issue</button>
      </div>
    </CardShell>
  )
}

function PlaceCard({ p, profile, saved, onSave, onClose, onRoute, onNavigate, onReport }) {
  const { userLocation } = useApp()
  const fit = placeMeetsProfile(p, profile)
  return (
    <CardShell title={p.name} onClose={onClose} badge={<div className="mt-1 flex flex-wrap gap-1.5"><DataBadge status={p.data_status} updatedAt={p.updated_at} sourceLabel={p.source_label} hideVerified />{isStore(p) && <Tag cls="bg-gold-100 text-gold-700">Store / eatery</Tag>}</div>}>
      <AddressLine place={p} className="mt-1.5" />
      {p.location_approx && <p className="mt-1 text-xs font-semibold text-amber-900">Map pin is approximate. Confirm the address with the host.</p>}
      <p className="mt-2 text-sm text-slate-600">{shortDesc(p.short_desc)}</p>
      <PlaceNotes place={p} className="mt-1.5" />
      <MenuButton restaurant={p} className="mt-3" />
      <p className="mt-2 text-sm text-slate-700"><strong>{placeSpend(p)}</strong>, {formatWalk(walkDistance(userLocation, p), profile)}, quiet {p.quiet_hours}</p>
      {!isStandard(profile) && !fit.ok && <p className="mt-1 text-sm font-medium text-rose-700">⚠ {fit.reason}</p>}
      {p.community_closed && <p className="mt-1 text-sm font-semibold text-rose-700">Reported closed by the community</p>}
      <div className="mt-2"><AccessBadges accessibility={p.accessibility} small /></div>
      <div className="mt-3"><ReportStatus targetId={p.id} targetType="place" targetName={p.name} compact /></div>
      <PlaceSources p={p} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onRoute} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-brand-700 px-4 text-sm font-bold text-white"><Navigation size={16} aria-hidden />Route here</button>
        {onNavigate && <NavigateButtons target={p} onNavigate={onNavigate} />}
        <button type="button" onClick={onSave} aria-pressed={saved} className={`inline-flex min-h-12 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold ring-1 ${saved ? 'bg-emerald-50 text-emerald-800 ring-emerald-300' : 'text-slate-800 ring-slate-300'}`}>
          <Heart size={16} fill={saved ? 'currentColor' : 'none'} aria-hidden />{saved ? 'Saved' : 'Save'}
        </button>
        <button type="button" onClick={onReport} aria-label={`Report an issue at ${p.name}`} className="grid h-12 w-12 place-items-center rounded-xl text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"><Flag size={16} aria-hidden /></button>
      </div>
    </CardShell>
  )
}

/* ---------------- turn-by-turn panel ---------------- */

/* ---------------- route HUD: time · type · distance · arrival ---------------- */
function RouteHud({ route, profile, barriers = [], onClear }) {
  const now = new Date()
  const arrive = route.loading ? null : new Date(now.getTime() + (route.duration_min || 0) * 60000)
  const hhmm = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const type = profile.includes('wheelchair') ? 'Wheelchair (advisory)' : 'Walk'
  const Cell = ({ label, children }) => (
    <div className="min-w-[78px] rounded-lg border border-gold-500/30 bg-[#0b1512]/85 px-2.5 py-1.5 backdrop-blur-md">
      <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-gold-300/80">{label}</p>
      <p className="text-sm font-bold text-white">{children}</p>
    </div>
  )
  return (
    <div className="pointer-events-none absolute left-2 top-2 z-[500] flex max-w-[calc(100%-120px)] flex-col gap-1.5" aria-live="polite">
      {route.loading ? (
        <div className="flex items-center gap-2 rounded-lg border border-gold-500/30 bg-[#0b1512]/85 px-3 py-2 text-sm text-white backdrop-blur-md">
          <Loader2 size={15} className="animate-spin text-gold-300" aria-hidden /> Finding a route to {route.to.name}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            <Cell label="Time">{route.duration_min} min</Cell>
            <Cell label="Type">{type}</Cell>
            <Cell label="Distance">{formatDistance(route.distance_m)}</Cell>
            <Cell label="Arrive">{hhmm(arrive)}</Cell>
          </div>
          <p className="max-w-[280px] rounded-lg bg-[#0b1512]/80 px-2.5 py-1 text-xs text-gold-100/85 backdrop-blur-md">
            To <b className="text-white">{route.to.name}</b>{route.approximate ? ', straight line, not a real path' : ''}
          </p>
          {barriers.length > 0 && (
            <p className="max-w-[280px] rounded-lg bg-[#7c2d12]/90 px-2.5 py-1 text-xs font-semibold text-orange-50 backdrop-blur-md">
              ⚠ {barriers.length} reported barrier{barriers.length > 1 ? 's' : ''} on the way
            </p>
          )}
        </>
      )}
      <button type="button" onClick={onClear} aria-label="Clear route"
        className="pointer-events-auto inline-flex min-h-10 w-fit items-center gap-1.5 rounded-lg border border-gold-500/30 bg-[#0b1512]/85 px-3 text-xs font-bold text-gold-100 backdrop-blur-md hover:text-white">
        <X size={14} aria-hidden /> Clear route
      </button>
    </div>
  )
}

function RouteSteps({ route, profile, barriers = [] }) {
  const verdict = routeVerdict(barriers, { wheelchair: profile.includes('wheelchair') })
  const osm = `https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${route.from.lat.toFixed(5)}%2C${route.from.lng.toFixed(5)}%3B${route.to.lat.toFixed(5)}%2C${route.to.lng.toFixed(5)}`
  return (
    <section className="card-surface rounded-3xl bg-white p-4 ring-1 ring-slate-200" aria-label="Directions">
      <h2 className="flex items-center gap-1.5 font-bold text-slate-900"><Navigation size={18} className="text-brand-700" aria-hidden />Walking directions</h2>
      <p className="mt-1 text-sm text-slate-700">≈ {route.duration_min} min, {formatDistance(route.distance_m)}, {route.provider}</p>
      {route.note && <p className="mt-2 rounded-xl bg-amber-50 p-2.5 text-sm text-amber-950 ring-1 ring-amber-200">{route.note}</p>}
      <p className="mt-2 text-xs text-slate-600">Route and place are rated separately. A place’s facts don’t cover the street to it.</p>
      <div className="mt-3 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200" data-testid="route-barriers">
        <h3 className="text-sm font-bold text-slate-900">On the way: reported barriers ({barriers.length})</h3>
        <p className={`mt-1 text-sm ${verdict.level === 'warn' ? 'font-semibold text-rose-800' : 'text-slate-700'}`}>{verdict.text}</p>
        {barriers.length > 0 && (
          <ul className="mt-2 space-y-1.5 text-sm">
            {barriers.map((b) => (
              <li key={b.id} className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200">
                <span className="font-semibold text-slate-900">{BARRIER_TYPES[b.type]?.label}</span>
                <span className="text-slate-500">, {Math.round(b.along * 100)}% of the way{b.stale ? ', old report, may have changed' : ''}</span>
                {b.sample && <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Sample</span>}
                {b.moderation === 'pending' && <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">Your report, not reviewed</span>}
                {b.note && <span className="block text-xs text-slate-600">{b.note}</span>}
              </li>
            ))}
          </ul>
        )}
        <BarrierForm route={route} />
      </div>
      {route.steps?.length > 0 && (
        <details className="mt-2" open={route.steps.length <= 6}>
          <summary className="flex min-h-12 cursor-pointer items-center text-sm font-semibold text-brand-800">{route.steps.length} steps</summary>
          <ol className="space-y-1.5 text-sm">
            {route.steps.map((st, i) => (
              <li key={i} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-slate-800">{i + 1}. {st.text}</span>
                {st.distance_m > 0 && <span className="shrink-0 text-slate-500">{formatDistance(st.distance_m)}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
      <a href={osm} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-12 items-center text-sm font-semibold text-brand-800 underline">Open in OpenStreetMap</a>
    </section>
  )
}

/** Report a barrier somewhere along the current route (§4.1). Needs sign-in, like other reports. */
function BarrierForm({ route }) {
  const session = useSession()
  const signedIn = session?.kind === 'user'
  const [open, setOpen] = useState(false)
  const [type, setType] = useState('')
  const [along, setAlong] = useState(50)
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState('')
  if (!route?.coords?.length) return null
  if (!signedIn) return <p className="mt-2 text-xs text-slate-600">Sign in to report a barrier on this route.</p>
  if (!open) {
    return (
      <button type="button" onClick={() => { setOpen(true); setMsg('') }} className="mt-2 inline-flex min-h-12 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand-800 ring-1 ring-slate-300 hover:bg-white">
        <AlertTriangle size={16} aria-hidden /> Report a barrier on this route
      </button>
    )
  }
  const submit = (e) => {
    e.preventDefault()
    const pt = pointAlong(route.coords, along / 100)
    const b = addBarrier({ type, lat: pt?.lat, lng: pt?.lng, note, reporterId: String(session.user?.id || session.user?.email || 'user') })
    if (!b) return setMsg('Choose what the barrier is.')
    setOpen(false)
    setType('')
    setNote('')
    setMsg('Thanks. Saved and queued for review; it shows on this route now.')
  }
  return (
    <form onSubmit={submit} className="mt-2 space-y-2" aria-label="Report a barrier">
      <label className="block text-sm font-semibold text-slate-800">What is it?
        <select required value={type} onChange={(e) => setType(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base">
          <option value="" disabled>Choose</option>
          {Object.entries(BARRIER_TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
        </select>
      </label>
      <label className="block text-sm font-semibold text-slate-800">Where on the route? <span className="font-normal text-slate-600">{along}% of the way from the start</span>
        <input type="range" min="0" max="100" step="5" value={along} onChange={(e) => setAlong(Number(e.target.value))} className="mt-1 h-12 w-full accent-[#3d5868]" />
      </label>
      <label className="block text-sm font-semibold text-slate-800">Note <span className="font-normal text-slate-500">(optional)</span>
        <input value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} placeholder="e.g. 3 steps at the temple gate" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base" />
      </label>
      <div className="flex gap-2">
        <button type="submit" className="min-h-12 rounded-xl bg-brand-800 px-4 text-sm font-bold text-gold-100">Save barrier</button>
        <button type="button" onClick={() => setOpen(false)} className="min-h-12 rounded-xl px-4 text-sm font-semibold text-slate-700 ring-1 ring-slate-300">Cancel</button>
      </div>
      {msg && <p role="status" className="text-sm font-semibold text-brand-700">{msg}</p>}
    </form>
  )
}

const PROVIDER_LABEL = { yatra: 'Yatra Pulse team list', menu: 'Team menu dataset', osm: 'OpenStreetMap', geoapify: 'Geoapify', backend: 'Team backend' }

/** Where this place's record came from (§4.3), and a way to suggest a correction. */
function PlaceSources({ p }) {
  const session = useSession()
  const signedIn = session?.kind === 'user'
  const [open, setOpen] = useState(false)
  const [field, setField] = useState('')
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState('')
  const sources = p.sources?.length ? p.sources : [{ provider: 'yatra', id: p.id }]
  const needsValue = ['name', 'address', 'hours', 'category', 'duplicate'].includes(field)
  const submit = (e) => {
    e.preventDefault()
    const fix = suggestCorrection({ placeId: p.id, placeName: p.name, field, value, note, reporterId: signedIn ? String(session.user?.id || session.user?.email || 'user') : null })
    if (!fix) return setMsg(needsValue ? 'Add the correct value.' : 'Choose what is wrong.')
    setOpen(false)
    setField('')
    setValue('')
    setNote('')
    setMsg('Thanks. A moderator will check it; the place does not change until then.')
  }
  return (
    <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-sm ring-1 ring-slate-200" data-testid="place-sources">
      <p className="text-slate-700"><strong className="text-slate-900">Sources:</strong> {sources.map((s) => `${PROVIDER_LABEL[s.provider] || s.provider}${s.name && s.name !== p.name ? ` (as “${s.name}”)` : ''}`).join(', ')}</p>
      {!open ? (
        <button type="button" onClick={() => { setOpen(true); setMsg('') }} className="mt-1 inline-flex min-h-12 items-center gap-1.5 font-semibold text-brand-800 underline">
          <PencilLine size={15} aria-hidden /> Suggest a correction
        </button>
      ) : (
        <form onSubmit={submit} className="mt-2 space-y-2" aria-label={`Suggest a correction for ${p.name}`}>
          <label className="block font-semibold text-slate-800">What is wrong?
            <select required value={field} onChange={(e) => setField(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base">
              <option value="" disabled>Choose</option>
              {Object.entries(CORRECTION_FIELDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {field && field !== 'closed' && field !== 'location' && (
            <label className="block font-semibold text-slate-800">{field === 'duplicate' ? 'Name of the other listing' : 'Correct value'}
              <input required={needsValue} value={value} maxLength={200} onChange={(e) => setValue(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base" />
            </label>
          )}
          <label className="block font-semibold text-slate-800">Note <span className="font-normal text-slate-500">(optional{field === 'location' ? ', e.g. "it is across the road, next to the bakery"' : ''})</span>
            <input value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base" />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="min-h-12 rounded-xl bg-brand-800 px-4 font-bold text-gold-100">Send suggestion</button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-12 rounded-xl px-4 font-semibold text-slate-700 ring-1 ring-slate-300">Cancel</button>
          </div>
        </form>
      )}
      {msg && <p role="status" className="mt-1 font-semibold text-brand-700">{msg}</p>}
    </div>
  )
}

/* ---------------- legend: what each colour + icon means ---------------- */

function MapLegend({ facilitiesOn }) {
  const [open, setOpen] = useState(false)
  const fac = Object.entries(FACILITY_TYPES).filter(([t]) => t !== 'parking')
  const spots = [['beach', 'Beach'], ['heritage', 'Heritage'], ['spiritual', 'Spiritual'], ['nature', 'Nature'], ['hidden_gem', 'Hidden gem'], ['stay', 'Where to stay'], ['experience', 'Experiences']]
  const stores = [['food', 'Food & eateries'], ['market', 'Markets & stores']]
  return (
    <div className="yp-legend absolute right-2 top-2 z-[450]">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-gold-500/30 bg-[#0b1512]/85 px-3 text-xs font-bold text-gold-100 shadow-md backdrop-blur-md">
        <Layers size={14} aria-hidden /> {open ? 'Hide key' : 'Map key'}
      </button>
      {open && (
        <div className="mt-2 max-h-[46vh] w-56 overflow-y-auto rounded-2xl border border-gold-500/25 bg-[#0b1512]/92 p-3 text-xs text-gold-100 shadow-xl backdrop-blur-md">
          <p className="mb-1.5 font-bold text-gold-300">Tourist spots</p>
          {spots.map(([c, label]) => <KeyRow key={c} color={PLACE_COLOR[c]} Icon={CATEGORY_ICON[c]} label={label} shape="pin" />)}
          <p className="mb-1.5 mt-3 font-bold text-gold-300">Stores & eateries</p>
          {stores.map(([c, label]) => <KeyRow key={c} color={PLACE_COLOR[c]} Icon={CATEGORY_ICON[c]} label={label} shape="square" />)}
          {facilitiesOn && <>
            <p className="mb-1.5 mt-3 font-bold text-gold-300">Facilities</p>
            {fac.map(([t, m]) => <KeyRow key={t} color={m.color} Icon={FAC_ICON[t]} label={m.label} shape="round" />)}
            <KeyRow color="#94a3b8" Icon={X} label="Reported closed" shape="round" />
          </>}
        </div>
      )}
    </div>
  )
}

function KeyRow({ color, Icon, label, shape }) {
  const r = shape === 'round' ? 'rounded-full' : shape === 'square' ? 'rounded-md' : 'rounded-[50%_50%_50%_3px] -rotate-45'
  return (
    <p className="flex items-center gap-2 py-0.5">
      <span className={`grid h-6 w-6 shrink-0 place-items-center border-2 border-white shadow ${r}`} style={{ background: color }}>
        <Icon size={13} color="#fff" strokeWidth={2.5} className={shape === 'pin' ? 'rotate-45' : ''} aria-hidden />
      </span>
      {label}
    </p>
  )
}
