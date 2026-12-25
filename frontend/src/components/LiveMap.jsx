// Live map and navigation for Yatra Access (VITE_FEATURE_LIVE_NAV + VITE_MAPBOX_TOKEN, default off).
//   - Mapbox Standard style: 3D buildings and landmarks, terrain, light that follows the local time of day
//   - live traffic layer (Mapbox Traffic tileset) and traffic-coloured routes
//   - your moving location (blue dot, heading, accuracy) from the browser's GPS, updated continuously
//   - routes from the Mapbox Directions API (live traffic for driving), turn-by-turn banners and the spoken lines
//     Mapbox writes, automatic re-routing when you leave the route, arrival
//   - "Open in Google Maps" hands the same destination to Google Maps
// Works anywhere in India: any app place from any region, or any address found with search.
// If the map can't start (no WebGL, token refused, no network) it calls onFail and the old map is shown.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import 'mapbox-gl/dist/mapbox-gl.css'
import { ArrowUp, ArrowUpLeft, ArrowUpRight, CornerUpLeft, CornerUpRight, RotateCcw, RotateCw, Flag, Navigation, Crosshair, Search, X, Volume2, VolumeX, Car, Footprints, Bike, Loader2, ExternalLink, TrafficCone, LocateFixed } from 'lucide-react'
import { MAPBOX_TOKEN, FEATURES } from '../config/env.js'
import PlacePop from './PlacePop.jsx'
import { liftDestination, clearLift } from '../nav/lift.js'
import { fetchRoute, searchPlaces, googleMapsUrl, PROFILES } from '../nav/mapbox.js'
import { prepareRoute, progress, nextAnnouncement, currentBanner, shouldReroute, haversine, bearing as bearingOf, formatDistance, formatDuration, arrivalTime } from '../nav/engine.js'

const STYLE = 'mapbox://styles/mapbox/standard'
const CONGESTION_COLOR = ['match', ['get', 'congestion'], 'low', '#1fa463', 'moderate', '#f29900', 'heavy', '#d93025', 'severe', '#8e1a10', '#1a73e8']
const EMPTY = { type: 'FeatureCollection', features: [] }

/** Mapbox Standard light preset for the local clock, so the map looks like the time outside. */
export function lightPresetFor(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60
  if (h >= 5 && h < 7) return 'dawn'
  if (h >= 7 && h < 17.5) return 'day'
  if (h >= 17.5 && h < 19) return 'dusk'
  return 'night'
}

/** Route line split into runs of the same traffic level (driving), so each run can be coloured. */
function routeFeatures(route) {
  if (!route) return EMPTY
  const c = route.coords
  const cong = route.congestion
  if (!cong || cong.length !== c.length - 1) return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { congestion: 'none' }, geometry: { type: 'LineString', coordinates: c } }] }
  const features = []
  let start = 0
  for (let i = 1; i <= cong.length; i++) {
    if (i === cong.length || cong[i] !== cong[start]) {
      features.push({ type: 'Feature', properties: { congestion: cong[start] === 'unknown' ? 'none' : cong[start] }, geometry: { type: 'LineString', coordinates: c.slice(start, i + 1) } })
      start = i
    }
  }
  return { type: 'FeatureCollection', features }
}

function circle([lng, lat], r, n = 48) {
  const pts = []
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI
    pts.push([lng + (r / (111320 * Math.cos((lat * Math.PI) / 180))) * Math.cos(a), lat + (r / 111320) * Math.sin(a)])
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [pts] } }
}

function TurnIcon({ type, modifier, size = 34 }) {
  const p = { size, 'aria-hidden': true, strokeWidth: 2.6 }
  if (type === 'arrive') return <Flag {...p} />
  if (type === 'roundabout' || type === 'rotary' || type === 'roundabout turn') return modifier?.includes('left') ? <RotateCcw {...p} /> : <RotateCw {...p} />
  if (modifier === 'uturn') return <RotateCcw {...p} />
  if (modifier === 'sharp left' || modifier === 'left') return <CornerUpLeft {...p} />
  if (modifier === 'sharp right' || modifier === 'right') return <CornerUpRight {...p} />
  if (modifier === 'slight left') return <ArrowUpLeft {...p} />
  if (modifier === 'slight right') return <ArrowUpRight {...p} />
  return <ArrowUp {...p} />
}

const PROFILE_ICON = { 'driving-traffic': Car, walking: Footprints, cycling: Bike }

function speak(text, muted) {
  if (muted || !text || typeof window === 'undefined' || !window.speechSynthesis) return
  try {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'en-IN'
    u.rate = 1
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(u)
  } catch { /* speech not available */ }
}

export default function LiveMap({ center, pins = [], target, onFail, onPick }) {
  const box = useRef(null)
  const shell = useRef(null)
  const mapRef = useRef(null)
  const libRef = useRef(null)
  const pinMarkers = useRef(new Map())
  const puckRef = useRef(null)
  const destRef = useRef(null)
  const [popEl, setPopEl] = useState(null)
  const holdUntil = useRef(0)
  const highlighted = useRef(null)
  const readyRef = useRef(false)
  const [ready, setReady] = useState(false)

  const [fix, setFix] = useState(null) // { pos: [lng, lat], acc, heading, at }
  const [loc, setLoc] = useState('off') // off | asking | on | denied | unsupported
  const watchId = useRef(null)
  const lastFix = useRef(null)

  const [dest, setDest] = useState(null) // { lng, lat, name }
  const [profile, setProfile] = useState('driving-traffic')
  const [route, setRoute] = useState(null) // prepared route
  const [routing, setRouting] = useState(false)
  const [err, setErr] = useState('')
  const [mode, setMode] = useState('browse') // browse | preview | nav
  const [prog, setProg] = useState(null)
  const [muted, setMuted] = useState(false)
  const [follow, setFollow] = useState(true)
  const [traffic, setTraffic] = useState(true)
  const [tilt, setTilt] = useState(true)
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  const spoken = useRef(new Set())
  const rerouteState = useRef({})
  const reqRef = useRef(0)
  const wakeLock = useRef(null)
  const modeRef = useRef(mode)
  modeRef.current = mode

  // ---------- map ----------
  useEffect(() => {
    let cancelled = false
    import('mapbox-gl').then((mod) => {
      if (cancelled || !box.current) return
      const mapboxgl = mod.default || mod
      if (mapboxgl.supported && !mapboxgl.supported()) { onFail?.('webgl'); return }
      libRef.current = mapboxgl
      mapboxgl.accessToken = MAPBOX_TOKEN
      let map
      try {
        map = new mapboxgl.Map({ container: box.current, style: STYLE, center: [center.lng, center.lat], zoom: 15.5, pitch: 60, bearing: -17, maxPitch: 80, antialias: true, attributionControl: false })
      } catch (e) { onFail?.(String(e?.message || e)); return }
      mapRef.current = map
      map.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-left')
      map.on('error', (e) => {
        const status = e?.error?.status
        if (!readyRef.current) onFail?.(status === 401 || status === 403 ? 'token' : 'style')
      })
      map.on('dragstart', () => { if (modeRef.current === 'nav') setFollow(false) })
      map.on('style.load', () => {
        try { map.setConfigProperty('basemap', 'lightPreset', lightPresetFor()) } catch { /* plain style */ }
        try {
          if (!map.getSource('mapbox-dem')) map.addSource('mapbox-dem', { type: 'raster-dem', url: 'mapbox://mapbox.mapbox-terrain-dem-v1', tileSize: 512, maxzoom: 14 })
          map.setTerrain({ source: 'mapbox-dem', exaggeration: 1.2 })
        } catch { /* terrain optional */ }
        try {
          map.addSource('yp-traffic', { type: 'vector', url: 'mapbox://mapbox.mapbox-traffic-v1' })
          map.addLayer({ id: 'yp-traffic', type: 'line', source: 'yp-traffic', 'source-layer': 'traffic', slot: 'middle',
            filter: ['in', ['get', 'congestion'], ['literal', ['moderate', 'heavy', 'severe']]],
            paint: { 'line-color': CONGESTION_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 16, 4] } })
        } catch { /* traffic optional */ }
        map.addSource('yp-acc', { type: 'geojson', data: EMPTY })
        map.addLayer({ id: 'yp-acc', type: 'fill', source: 'yp-acc', slot: 'top', paint: { 'fill-color': '#1a73e8', 'fill-opacity': 0.12 } })
        map.addSource('yp-route', { type: 'geojson', data: EMPTY })
        map.addLayer({ id: 'yp-route-case', type: 'line', source: 'yp-route', slot: 'middle', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 18, 16] } })
        map.addLayer({ id: 'yp-route', type: 'line', source: 'yp-route', slot: 'middle', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': CONGESTION_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.5, 18, 11] } })
        readyRef.current = true
        setReady(true)
      })
    }).catch((e) => onFail?.(String(e?.message || e)))
    const slow = setTimeout(() => { if (!cancelled && !readyRef.current) onFail?.('timeout') }, 20000)
    // Keep the light in step with the clock.
    const tick = setInterval(() => { try { mapRef.current?.setConfigProperty('basemap', 'lightPreset', lightPresetFor()) } catch { /* plain style */ } }, 5 * 60 * 1000)
    return () => {
      cancelled = true
      clearTimeout(slow)
      clearInterval(tick)
      for (const m of pinMarkers.current.values()) m.remove()
      pinMarkers.current.clear()
      mapRef.current?.remove()
      mapRef.current = null
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Region changed: move there unless navigating.
  useEffect(() => {
    if (!ready || mode === 'nav') return
    mapRef.current?.flyTo({ center: [center.lng, center.lat], zoom: 15, duration: 900 })
  }, [center.lat, center.lng, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (ready) mapRef.current?.setLayoutProperty('yp-traffic', 'visibility', traffic ? 'visible' : 'none') }, [traffic, ready])

  // ---------- pins from the app (every region's places) ----------
  useEffect(() => {
    const map = mapRef.current
    const lib = libRef.current
    if (!ready || !map || !lib) return
    const seen = new Set()
    for (const p of pins) {
      seen.add(p.key)
      if (pinMarkers.current.has(p.key)) continue
      const el = document.createElement('button')
      el.type = 'button'
      el.className = 'yp-live-pin'
      el.setAttribute('aria-label', p.name)
      el.title = p.name
      el.dataset.kind = p.kind || 'place'
      el.addEventListener('click', (e) => { e.stopPropagation(); onPick?.(p) })
      pinMarkers.current.set(p.key, new lib.Marker({ element: el, anchor: 'center' }).setLngLat([p.lng, p.lat]).addTo(map))
    }
    for (const [k, m] of pinMarkers.current) if (!seen.has(k)) { m.remove(); pinMarkers.current.delete(k) }
  }, [pins, ready, onPick])

  // ---------- your location ----------
  const startLocation = useCallback(() => {
    if (watchId.current != null) return
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setLoc('unsupported'); return }
    setLoc('asking')
    watchId.current = navigator.geolocation.watchPosition(
      (p) => {
        const pos = [p.coords.longitude, p.coords.latitude]
        const prev = lastFix.current
        let heading = Number.isFinite(p.coords.heading) && (p.coords.speed ?? 0) > 0.7 ? p.coords.heading : null
        if (heading == null && prev && haversine(prev.pos, pos) > 4) heading = bearingOf(prev.pos, pos)
        if (heading == null) heading = prev?.heading ?? null
        const f = { pos, acc: p.coords.accuracy || 0, heading, at: Date.now() }
        lastFix.current = f
        setFix(f)
        setLoc('on')
      },
      (e) => { setLoc(e.code === 1 ? 'denied' : 'off'); if (e.code === 1) { navigator.geolocation.clearWatch(watchId.current); watchId.current = null } },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
    )
  }, [])
  useEffect(() => () => { if (watchId.current != null) navigator.geolocation?.clearWatch(watchId.current) }, [])
  // Already allowed before: show the blue dot straight away, without a prompt.
  useEffect(() => {
    navigator.permissions?.query?.({ name: 'geolocation' }).then((s) => { if (s.state === 'granted') startLocation() }).catch(() => {})
  }, [startLocation])

  // Blue dot + heading cone + accuracy circle.
  useEffect(() => {
    const map = mapRef.current
    const lib = libRef.current
    if (!ready || !map || !lib || !fix) return
    if (!puckRef.current) {
      const el = document.createElement('div')
      el.className = 'yp-puck'
      el.setAttribute('role', 'img')
      el.setAttribute('aria-label', 'Your location')
      el.innerHTML = '<span class="yp-puck-cone"></span><span class="yp-puck-dot"></span>'
      puckRef.current = new lib.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat(fix.pos).addTo(map)
    }
    puckRef.current.setLngLat(fix.pos)
    puckRef.current.getElement().classList.toggle('yp-puck-has-heading', fix.heading != null)
    if (fix.heading != null) puckRef.current.setRotation(fix.heading)
    map.getSource('yp-acc')?.setData(fix.acc > 5 ? circle(fix.pos, fix.acc) : EMPTY)
  }, [fix, ready])

  // ---------- destination & route ----------
  const loadRoute = useCallback(async (from, to, prof, heading) => {
    const id = ++reqRef.current
    setRouting(true)
    setErr('')
    try {
      const r = prepareRoute(await fetchRoute(from, to, prof, { heading }))
      if (id !== reqRef.current) return null
      setRoute(r)
      spoken.current = new Set()
      return r
    } catch (e) {
      if (id === reqRef.current) setErr(e.message || 'Route not available.')
      return null
    } finally {
      if (id === reqRef.current) setRouting(false)
    }
  }, [])

  const chooseDest = useCallback((d) => {
    setDest(d)
    setMode('preview')
    setRoute(null)
    setErr('')
    setResults([])
    setQ('')
    startLocation()
  }, [startLocation])

  // From a place card: "Navigate".
  useEffect(() => { if (target) chooseDest({ lng: target.lng, lat: target.lat, name: target.name }) }, [target?.nonce]) // eslint-disable-line react-hooks/exhaustive-deps

  // Destination marker.
  useEffect(() => {
    const map = mapRef.current
    const lib = libRef.current
    if (!ready || !map || !lib) return
    destRef.current?.remove()
    destRef.current = null
    setPopEl(null)
    clearLift(map)
    try { if (highlighted.current) { map.setFeatureState(highlighted.current, { highlight: false }); highlighted.current = null } } catch { /* no featureset */ }
    if (!dest) return
    const el = document.createElement('div')
    if (FEATURES.placePop) {
      // Pop-up: fly to the place, lift it, show the card; the route is shown after a short hold.
      el.style.zIndex = '4000'
      setPopEl(el)
      destRef.current = new lib.Marker({ element: el, anchor: 'bottom' }).setLngLat([dest.lng, dest.lat]).addTo(map)
      const quick = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      holdUntil.current = Date.now() + (quick ? 0 : 3200)
      map.once('moveend', () => {
        try {
          const f = map.queryRenderedFeatures(map.project([dest.lng, dest.lat]), { target: { featuresetId: 'buildings', importId: 'basemap' } })?.[0]
          if (f) { map.setFeatureState(f, { highlight: true }); highlighted.current = f } else liftDestination(map, dest.lat, dest.lng)
        } catch { try { liftDestination(map, dest.lat, dest.lng) } catch { /* plain style */ } }
      })
      map.flyTo({ center: [dest.lng, dest.lat], zoom: 17.4, pitch: 62, bearing: map.getBearing() - 30, duration: quick ? 0 : 1800, essential: true, padding: { top: 160, bottom: 200, left: 0, right: 0 } })
      return
    }
    el.className = 'yp-dest'
    el.setAttribute('role', 'img')
    el.setAttribute('aria-label', `Destination: ${dest.name}`)
    destRef.current = new lib.Marker({ element: el, anchor: 'bottom' }).setLngLat([dest.lng, dest.lat]).addTo(map)
  }, [dest, ready])

  // Preview: route from where you are, re-asked when the mode of travel changes.
  const haveFix = Boolean(fix)
  useEffect(() => {
    if (mode !== 'preview' || !dest || !fix) return
    loadRoute(fix.pos, [dest.lng, dest.lat], profile).then((r) => {
      if (!r) return
      // With the pop-up, let the place be seen first; then show the whole route.
      setTimeout(() => {
        const map = mapRef.current
        const lib = libRef.current
        if (!map || !lib || modeRef.current !== 'preview') return
        const b = r.coords.reduce((acc, c) => acc.extend(c), new lib.LngLatBounds(r.coords[0], r.coords[0]))
        map.fitBounds(b, { padding: { top: FEATURES.placePop ? 230 : 90, bottom: 230, left: 50, right: 50 }, pitch: 45, duration: 900, maxZoom: 17 })
      }, Math.max(0, holdUntil.current - Date.now()))
    })
  }, [mode, dest, profile, haveFix, loadRoute]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (ready) mapRef.current?.getSource('yp-route')?.setData(routeFeatures(mode === 'browse' ? null : route)) }, [route, mode, ready])

  // ---------- navigation ----------
  const start = async () => {
    if (!route || !fix) return
    setMode('nav')
    setFollow(true)
    rerouteState.current = {}
    spoken.current = new Set()
    try { wakeLock.current = await navigator.wakeLock?.request('screen') } catch { /* screen may sleep */ }
    setProg(progress(route, fix.pos, fix.acc))
  }
  const stop = useCallback(() => {
    setMode(dest ? 'preview' : 'browse')
    setProg(null)
    try { window.speechSynthesis?.cancel() } catch { /* none */ }
    wakeLock.current?.release?.().catch(() => {})
    wakeLock.current = null
  }, [dest])
  const close = () => {
    stop()
    setMode('browse')
    setDest(null)
    setRoute(null)
    setErr('')
  }

  // Each new GPS fix while navigating: progress, voice, re-route, camera.
  useEffect(() => {
    if (mode !== 'nav' || !route || !fix) return
    const p = progress(route, fix.pos, fix.acc)
    setProg(p)
    if (p.arrived) {
      // Mapbox's own arrival line if it hasn't been said yet; our short line only when Mapbox sent none.
      const line = nextAnnouncement(route, { ...p, toTurn: 0 }, spoken.current) || nextAnnouncement(route, { ...p, stepIndex: route.steps.length - 1, toTurn: 0 }, spoken.current)
      if (line) speak(line, muted)
      else if (!spoken.current.has('arrived-said')) speak(`You have arrived at ${dest?.name || 'your destination'}.`, muted)
      setMode('arrived')
      wakeLock.current?.release?.().catch(() => {})
      return
    }
    const r = shouldReroute(rerouteState.current, p, Date.now())
    rerouteState.current = r
    if (r.go && dest) {
      loadRoute(fix.pos, [dest.lng, dest.lat], profile, fix.heading).then((nr) => { if (nr) speak('Rerouting.', muted) })
    } else if (!p.offRoute) {
      const line = nextAnnouncement(route, p, spoken.current)
      if (line && /arriv/i.test(line)) spoken.current.add('arrived-said')
      speak(line, muted)
    }
    if (follow) {
      mapRef.current?.easeTo({ center: fix.pos, bearing: fix.heading ?? mapRef.current.getBearing(), pitch: 62, zoom: profile === 'walking' ? 18 : 17, duration: 900, padding: { top: 140, bottom: 160, left: 0, right: 0 } })
    }
  }, [fix, mode, route]) // eslint-disable-line react-hooks/exhaustive-deps

  // Navigation fills the screen, like a sat-nav.
  useEffect(() => { const t = setTimeout(() => mapRef.current?.resize(), 50); return () => clearTimeout(t) }, [mode])

  // ---------- search ----------
  const localHits = useMemo(() => {
    const k = q.trim().toLowerCase()
    if (k.length < 2) return []
    return pins.filter((p) => p.name.toLowerCase().includes(k)).slice(0, 4).map((p) => ({ name: p.name, address: 'In Yatra Pulse', lng: p.lng, lat: p.lat, local: true }))
  }, [q, pins])
  useEffect(() => {
    const k = q.trim()
    if (k.length < 3) { setResults([]); return undefined }
    const ctl = new AbortController()
    const t = setTimeout(() => {
      const near = fix?.pos || (mapRef.current ? mapRef.current.getCenter().toArray() : [center.lng, center.lat])
      searchPlaces(k, near, { signal: ctl.signal }).then(setResults).catch((e) => { if (e?.name !== 'AbortError') setResults([]) })
    }, 350)
    return () => { clearTimeout(t); ctl.abort() }
  }, [q]) // eslint-disable-line react-hooks/exhaustive-deps
  const hits = [...localHits, ...results.filter((r) => !localHits.some((l) => l.name === r.name))].slice(0, 7)

  const locate = () => {
    startLocation()
    if (fix) mapRef.current?.flyTo({ center: fix.pos, zoom: 17, duration: 800 })
    if (mode === 'nav') setFollow(true)
  }
  const toggleTilt = () => {
    const next = !tilt
    setTilt(next)
    mapRef.current?.easeTo({ pitch: next ? 60 : 0, duration: 600 })
  }

  const banner = route && prog && mode === 'nav' ? currentBanner(route, prog) : null
  const navigating = mode === 'nav' || mode === 'arrived'
  const ProfileIcon = PROFILE_ICON[profile]

  // Navigation fills the whole screen, above the app's bars. The map's box is moved (not re-made) to the page
  // body while navigating, so the map keeps running; React still owns everything inside through a portal.
  const [host] = useState(() => { const d = document.createElement('div'); d.className = 'h-full w-full'; return d })
  useLayoutEffect(() => {
    const home = shell.current
    if (navigating) {
      host.className = 'yp-navigating fixed inset-0 z-[3000] bg-slate-900'
      document.body.appendChild(host)
    } else if (home) {
      host.className = 'h-full w-full'
      home.appendChild(host)
    }
    mapRef.current?.resize()
  }, [navigating, host])
  useEffect(() => () => host.remove(), [host])

  return (
    <div ref={shell} className="relative h-full w-full overflow-hidden">
    {createPortal(
    <div data-testid="live-map" data-mode={mode} className="relative h-full w-full overflow-hidden">
      <div ref={box} className="yp-live h-full w-full" />
      {!ready && <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm font-semibold text-slate-600">Loading live map</p>}
      {popEl && dest && mode !== 'nav' && createPortal(<PlacePop place={dest} summary={route && !routing ? `${formatDuration(route.duration)}, ${formatDistance(route.distance)}` : ''} loading={routing} />, popEl)}

      {/* Search (not while navigating) */}
      {ready && !navigating && (
        <div className="absolute left-3 right-32 top-3 z-[5] max-w-md">
          <label className="relative block">
            <span className="sr-only">Search a place or address</span>
            <Search size={18} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a place or address" data-testid="live-search"
              className="min-h-12 w-full rounded-full border-0 bg-white pl-10 pr-4 text-[15px] font-medium text-slate-900 shadow-lg ring-1 ring-black/10" />
          </label>
          {hits.length > 0 && (
            <ul className="mt-2 overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-black/10" data-testid="live-results">
              {hits.map((h) => (
                <li key={`${h.name}-${h.lng}-${h.lat}`}>
                  <button type="button" onClick={() => chooseDest(h)} className="block w-full px-4 py-2.5 text-left hover:bg-slate-50">
                    <span className="block text-sm font-bold text-slate-900">{h.name}</span>
                    <span className="block text-xs text-slate-500">{h.address}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Map buttons */}
      {ready && (
        <div className={`absolute right-3 z-[5] flex flex-col gap-2 ${navigating ? 'top-36' : 'top-16'}`}>
          <button type="button" onClick={locate} data-testid="live-locate" aria-label={loc === 'on' ? 'Centre on my location' : 'Show my location'}
            className={`grid h-11 w-11 place-items-center rounded-full bg-white shadow-lg ring-1 ring-black/10 ${loc === 'on' ? 'text-[#1a73e8]' : 'text-slate-700'}`}>
            {loc === 'asking' ? <Loader2 size={20} className="animate-spin" aria-hidden /> : loc === 'on' ? <LocateFixed size={20} aria-hidden /> : <Crosshair size={20} aria-hidden />}
          </button>
          <button type="button" onClick={() => setTraffic((t) => !t)} aria-pressed={traffic} aria-label="Live traffic" data-testid="live-traffic"
            className={`grid h-11 w-11 place-items-center rounded-full shadow-lg ring-1 ring-black/10 ${traffic ? 'bg-[#1a73e8] text-white' : 'bg-white text-slate-700'}`}>
            <TrafficCone size={19} aria-hidden />
          </button>
          <button type="button" onClick={toggleTilt} aria-pressed={tilt} data-testid="live-tilt"
            className="grid h-11 w-11 place-items-center rounded-full bg-white text-sm font-extrabold text-slate-800 shadow-lg ring-1 ring-black/10">{tilt ? '2D' : '3D'}</button>
        </div>
      )}

      {/* Location problems, said plainly */}
      {ready && (loc === 'denied' || loc === 'unsupported') && (
        <p role="status" data-testid="live-loc-msg" className="absolute inset-x-3 bottom-24 z-[5] mx-auto max-w-md rounded-2xl bg-slate-900/90 px-4 py-3 text-sm text-white shadow-lg">
          {loc === 'denied' ? 'Location is blocked. Allow location for this site in your browser settings to see where you are and to navigate.' : 'This browser can’t share your location.'}
        </p>
      )}

      {/* Route preview */}
      {ready && mode === 'preview' && dest && (
        <section data-testid="live-preview" aria-label={`Route to ${dest.name}`}
          className="absolute inset-x-2 bottom-2 z-[6] mx-auto max-w-lg rounded-3xl bg-white p-4 shadow-2xl ring-1 ring-black/10">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Directions to</p>
              <h3 className="break-words text-lg font-extrabold text-slate-900">{dest.name}</h3>
            </div>
            <button type="button" onClick={close} aria-label="Close directions" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-700"><X size={18} aria-hidden /></button>
          </div>
          <div role="radiogroup" aria-label="Travel by" className="mt-3 flex gap-1.5">
            {PROFILES.map((p) => {
              const I = PROFILE_ICON[p.id]
              return (
                <button key={p.id} type="button" role="radio" aria-checked={profile === p.id} onClick={() => setProfile(p.id)} data-profile={p.id}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold ${profile === p.id ? 'bg-[#1a73e8] text-white' : 'bg-slate-100 text-slate-700'}`}>
                  <I size={16} aria-hidden />{p.label}
                </button>
              )
            })}
          </div>
          <div className="mt-3 min-h-[3.25rem]" data-testid="live-summary" role="status">
            {!fix && loc !== 'denied' && <p className="text-sm text-slate-600">Finding your location to plan the route</p>}
            {loc === 'denied' && <p className="text-sm text-slate-600">Allow location to plan a route from where you are.</p>}
            {fix && routing && <p className="inline-flex items-center gap-2 text-sm text-slate-600"><Loader2 size={16} className="animate-spin" aria-hidden />Finding the best route</p>}
            {fix && !routing && err && <p className="text-sm font-semibold text-rose-700" data-testid="live-error">{err}</p>}
            {fix && !routing && !err && route && (
              <p className="text-slate-900">
                <span className={`text-2xl font-extrabold ${profile === 'driving-traffic' ? 'text-[#1fa463]' : ''}`}>{formatDuration(route.duration)}</span>
                <span className="ml-2 text-base font-semibold text-slate-600">{formatDistance(route.distance)}</span>
                <span className="block text-xs text-slate-500">{profile === 'driving-traffic' ? 'Uses live and typical traffic. ' : ''}Arrive about {arrivalTime(route.duration)}.</span>
              </p>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={start} disabled={!route || !fix || routing} data-testid="live-start"
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#1a73e8] px-5 text-base font-extrabold text-white disabled:opacity-40">
              <Navigation size={18} aria-hidden />Start
            </button>
            <a href={googleMapsUrl(dest, profile)} target="_blank" rel="noopener noreferrer" data-testid="live-gmaps"
              className="inline-flex min-h-12 items-center gap-1.5 rounded-full bg-slate-100 px-4 text-sm font-bold text-slate-800">
              <ExternalLink size={16} aria-hidden />Google Maps
            </a>
          </div>
        </section>
      )}

      {/* Turn-by-turn */}
      {mode === 'nav' && route && prog && (
        <>
          <div className="absolute inset-x-2 top-[calc(env(safe-area-inset-top)+8px)] z-[6] mx-auto max-w-lg rounded-3xl bg-[#0b6b45] p-4 text-white shadow-2xl" data-testid="live-banner" data-off={prog.offRoute ? "1" : "0"} role="status" aria-live="polite">
            {prog.offRoute ? (
              <p className="flex items-center gap-3 text-lg font-bold"><Loader2 size={26} className="animate-spin" aria-hidden />{routing ? 'Rerouting' : 'Off route'}</p>
            ) : (
              <div className="flex items-center gap-3">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15"><TurnIcon type={banner?.type} modifier={banner?.modifier} /></span>
                <div className="min-w-0">
                  <p className="text-3xl font-extrabold tabular-nums" data-testid="live-turn-distance">{formatDistance(prog.toTurn)}</p>
                  <p className="break-words text-lg font-semibold leading-snug" data-testid="live-instruction">{banner?.text}</p>
                </div>
              </div>
            )}
            {!prog.offRoute && banner?.then && <p className="mt-2 rounded-xl bg-black/15 px-3 py-1.5 text-sm">Then {banner.then}</p>}
          </div>
          {!follow && (
            <button type="button" onClick={() => setFollow(true)} className="absolute bottom-32 left-1/2 z-[6] -translate-x-1/2 rounded-full bg-white px-5 py-3 text-sm font-extrabold text-[#1a73e8] shadow-xl">Re-centre</button>
          )}
          <div className="absolute inset-x-0 bottom-0 z-[6] rounded-t-3xl bg-white px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 shadow-2xl" data-testid="live-nav-bar">
            <div className="mx-auto flex max-w-lg items-center gap-3">
              <button type="button" onClick={stop} aria-label="End navigation" data-testid="live-exit" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-700"><X size={22} aria-hidden /></button>
              <div className="min-w-0 flex-1 text-center">
                <p className="text-2xl font-extrabold text-[#1fa463]" data-testid="live-time-left">{formatDuration(prog.timeLeft)}</p>
                <p className="text-sm font-semibold text-slate-600">{formatDistance(prog.left)}, arrive {arrivalTime(prog.timeLeft)}</p>
              </div>
              <button type="button" onClick={() => { setMuted((m) => !m); try { window.speechSynthesis?.cancel() } catch { /* none */ } }} aria-pressed={muted} aria-label={muted ? 'Turn voice on' : 'Mute voice'} data-testid="live-mute"
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-800">{muted ? <VolumeX size={20} aria-hidden /> : <Volume2 size={20} aria-hidden />}</button>
              <a href={googleMapsUrl(dest, profile)} target="_blank" rel="noopener noreferrer" aria-label="Continue in Google Maps" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-800"><ExternalLink size={19} aria-hidden /></a>
            </div>
            <p className="mx-auto mt-1 flex max-w-lg items-center justify-center gap-1.5 text-[11px] text-slate-500"><ProfileIcon size={12} aria-hidden />{PROFILES.find((p) => p.id === profile)?.label}. Directions by Mapbox. Watch the road, not the screen.</p>
          </div>
        </>
      )}

      {mode === 'arrived' && (
        <div className="absolute inset-x-2 bottom-3 z-[6] mx-auto max-w-lg rounded-3xl bg-white p-5 text-center shadow-2xl" data-testid="live-arrived" role="status">
          <Flag size={28} className="mx-auto text-[#0b6b45]" aria-hidden />
          <p className="mt-2 text-xl font-extrabold text-slate-900">You’ve arrived</p>
          <p className="text-sm text-slate-600">{dest?.name}</p>
          <button type="button" onClick={close} className="mt-3 min-h-12 rounded-full bg-[#1a73e8] px-6 font-extrabold text-white">Done</button>
        </div>
      )}
    </div>, host)}
    </div>
  )
}
