// 3D map for Yatra Access (VITE_FEATURE_MAP3D, default off). MapLibre GL with:
//   - OpenFreeMap "Liberty" vector streets (free, no key; https://openfreemap.org) and its 3D buildings, tinted warm
//   - terrain and hill shading from the AWS Terrain Tiles open dataset (Mapzen Joerd), so hill towns stand up
//   - the same pins, names, clusters, routes and walk as the flat map (the Leaflet icons' HTML is reused)
// Drag to move, right-drag / two-finger drag to tilt and turn; "2D" flattens it. Without WebGL it calls onFail
// and the flat map is shown instead. maplibre-gl is loaded only when this map opens.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { liftDestination, clearLift } from '../nav/lift.js'
import { googleLike, PALETTE } from '../map/googleStyle.js'
import { ypProtocol, offlineStyle, setPackRegion } from '../map/offlinePack.js'

// The hosted preview can't reach map servers: it reads the street map packed with the page instead.
const PACKED = import.meta.env.VITE_HOSTED_PREVIEW === 'true'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre 6 runs its tile work in a separate worker file; bundle it with Vite and tell MapLibre where it is.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty'
const TERRAIN_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
export const MAP3D_CREDIT = 'OpenFreeMap © OpenMapTiles, Data © OpenStreetMap contributors, Terrain: Mapzen Joerd (AWS Terrain Tiles), Routes: Geoapify, OpenRouteService, OSRM'
const TILT = 58
const BEARING = -18

export function webglAvailable() {
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'))
  } catch { return false }
}

const ll = ([lat, lng]) => [lng, lat]
const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
function circlePolygon(lat, lng, radiusM, steps = 64) {
  const pts = []
  const dLat = radiusM / 111320
  const dLng = radiusM / (111320 * Math.cos((lat * Math.PI) / 180))
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI
    pts.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)])
  }
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} }
}

/** Builds (or updates) the DOM element for one marker from a Leaflet divIcon plus an optional label. */
function paint(el, m) {
  const o = m.icon?.options || {}
  const [w, h] = o.iconSize || [24, 24]
  el.style.width = `${w}px`
  el.style.height = `${h}px`
  el.style.zIndex = String(1000 + (m.z || 0))
  el.style.cursor = m.onClick ? 'pointer' : 'default'
  el.setAttribute('role', m.onClick ? 'button' : 'img')
  el.setAttribute('aria-label', m.title || '')
  el.tabIndex = m.onClick ? 0 : -1
  const tip = m.tooltip
  const tipHtml = tip ? `<span class="yp3d-${tip.kind || 'tip'} ${tip.permanent ? 'yp3d-on' : ''} ${tip.small ? 'yp3d-sm' : ''}">${escapeHtml(tip.text)}</span>` : ''
  const html = `${o.html || ''}${tipHtml}`
  if (el.__html !== html) { el.innerHTML = html; el.__html = html }
  el.__m = m
}
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export default function Map3D({ regionId, center, zoom, bounds, minZoom = 12, maxZoom = 19, markers = [], lines = [], circle, flyTarget, fit, pop, viewPadding, onZoom, onFail, onReady }) {
  const box = useRef(null)
  const wrap = useRef(null)
  const mapRef = useRef(null)
  const libRef = useRef(null)
  const live = useRef(new Map()) // key → maplibre Marker
  const [ready, setReady] = useState(false)
  const readyRef = useRef(false)
  const [flat, setFlat] = useState(false)
  const [popEl, setPopEl] = useState(null)
  const popRef = useRef(pop)
  popRef.current = pop
  const popStage = useRef({ held: false, fitted: false })

  // Create the map once.
  useEffect(() => {
    let cancelled = false
    if (!webglAvailable()) { onFail?.('webgl'); return undefined }
    import('maplibre-gl').then(async (mod) => {
      if (cancelled || !box.current) return
      const maplibregl = mod.default || mod
      try { maplibregl.setWorkerUrl?.(workerUrl) } catch { /* older API */ }
      libRef.current = maplibregl
      // Street map style: live OpenFreeMap, or the packed copy in the preview; then our familiar colours.
      let style
      try {
        if (PACKED) {
          setPackRegion(regionId)
          try { maplibregl.addProtocol('yp', ypProtocol) } catch { /* already added */ }
          style = await offlineStyle()
        } else {
          const res = await fetch(STYLE_URL)
          if (!res.ok) throw new Error(`style ${res.status}`)
          style = await res.json()
        }
        style = googleLike(style)
      } catch (e) { console.warn('3D map style:', e?.message || e); if (!cancelled) onFail?.('style'); return }
      if (cancelled || !box.current) return
      let map
      try {
        map = new maplibregl.Map({
          container: box.current,
          style,
          center: [center.lng, center.lat],
          zoom: Math.max(zoom, 15.5),
          pitch: TILT,
          bearing: BEARING,
          minZoom, maxZoom,
          maxPitch: 75,
          maxBounds: bounds ? [[bounds[0][1] - 0.05, bounds[0][0] - 0.05], [bounds[1][1] + 0.05, bounds[1][0] + 0.05]] : undefined,
          attributionControl: false,
          canvasContextAttributes: { antialias: true },
        })
      } catch (e) { onFail?.(String(e?.message || e)); return }
      mapRef.current = map
      // Credits: required by the licences; compact "i" in the corner, closed until tapped.
      map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: 'Terrain: <a href="https://github.com/tilezen/joerd" target="_blank" rel="noopener">Mapzen Joerd</a> (AWS Terrain Tiles), Routes: Geoapify, OpenRouteService, OSRM' }), 'bottom-left')
      map.once('load', () => box.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'))
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), 'bottom-right')
      // Any error before the style has loaded means the map can't start here: switch to the flat map at once.
      map.on('error', (e) => { if (!readyRef.current) console.warn('3D map error:', e?.error?.message || e); if (!readyRef.current || /webgl/i.test(String(e?.error?.message || ''))) onFail?.('style') })
      map.on('zoomend', () => onZoom?.(Math.round(map.getZoom())))
      map.on('style.load', () => {
        try {
          // Terrain + hill shading (subtle in flat Puducherry, clear in Ooty or Kodaikanal). Not in the preview.
          if (!PACKED) {
            try {
              if (!map.getSource('yp-dem')) map.addSource('yp-dem', { type: 'raster-dem', tiles: [TERRAIN_TILES], tileSize: 256, maxzoom: 14, encoding: 'terrarium' })
              map.setTerrain({ source: 'yp-dem', exaggeration: 1.35 })
              const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id
              if (!map.getLayer('yp-hillshade')) {
                map.addLayer({ id: 'yp-hillshade', type: 'hillshade', source: 'yp-dem', paint: { 'hillshade-exaggeration': 0.3, 'hillshade-shadow-color': '#7d8590', 'hillshade-highlight-color': '#ffffff' } }, firstSymbol)
              }
            } catch { /* terrain optional */ }
          }
          // 3D buildings: light cool grey, a touch darker for taller ones.
          if (map.getLayer('building-3d')) {
            map.setPaintProperty('building-3d', 'fill-extrusion-color', ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 0], 0, PALETTE.building3d, 30, '#dfe0e4', 120, '#cfd2d8'])
            map.setPaintProperty('building-3d', 'fill-extrusion-opacity', 0.9)
            map.setLayerZoomRange('building-3d', 14, 24)
          }
          map.setSky?.({ 'sky-color': '#d6e6f5', 'horizon-color': '#f1f3f6', 'fog-color': '#f1f3f6', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.25 })
          // Our own layers: accuracy circle, walk and route lines.
          map.addSource('yp-circle', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
          map.addLayer({ id: 'yp-circle', type: 'fill', source: 'yp-circle', paint: { 'fill-color': '#0a5c48', 'fill-opacity': 0.1 } })
          map.addLayer({ id: 'yp-circle-line', type: 'line', source: 'yp-circle', paint: { 'line-color': '#0a5c48', 'line-width': 1 } })
        } catch { /* style still works without the extras */ }
        readyRef.current = true
        setReady(true)
        onReady?.()
      })
    }).catch((e) => onFail?.(String(e?.message || e)))
    // No map style within 15 s (no internet, or the host blocks the map servers): use the flat map.
    const slow = setTimeout(() => { if (!cancelled && !readyRef.current) onFail?.('timeout') }, 15000)
    return () => {
      clearTimeout(slow)
      cancelled = true
      for (const mk of live.current.values()) mk.remove()
      live.current.clear()
      mapRef.current?.remove()
      mapRef.current = null
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Markers: add, update, remove by key.
  useEffect(() => {
    const map = mapRef.current
    const lib = libRef.current
    if (!ready || !map || !lib) return
    const seen = new Set()
    for (const m of markers) {
      seen.add(m.key)
      let mk = live.current.get(m.key)
      const o = m.icon?.options || {}
      const [ax, ay] = o.iconAnchor || [12, 12]
      if (!mk) {
        const el = document.createElement('div')
        el.className = 'yp3d-marker'
        el.addEventListener('click', (e) => { e.stopPropagation(); el.__m?.onClick?.() })
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.__m?.onClick?.() } })
        paint(el, m)
        mk = new lib.Marker({ element: el, anchor: 'top-left', offset: [-ax, -ay], pitchAlignment: 'viewport', rotationAlignment: 'viewport' }).setLngLat([m.lng, m.lat]).addTo(map)
        live.current.set(m.key, mk)
      } else {
        paint(mk.getElement(), m)
        mk.setOffset([-ax, -ay])
        const p = mk.getLngLat()
        if (p.lng !== m.lng || p.lat !== m.lat) mk.setLngLat([m.lng, m.lat])
      }
    }
    for (const [k, mk] of live.current) if (!seen.has(k)) { mk.remove(); live.current.delete(k) }
  }, [markers, ready])

  // Lines (route, walk): one GeoJSON source per line, one layer per stroke.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const want = new Set()
    for (const line of lines) {
      const src = `yp-line-${line.id}`
      want.add(src)
      const data = { type: 'Feature', geometry: { type: 'LineString', coordinates: line.coords.map(ll) }, properties: {} }
      if (map.getSource(src)) map.getSource(src).setData(data)
      else map.addSource(src, { type: 'geojson', data })
      line.strokes.forEach((s, i) => {
        const id = `${src}-${i}`
        want.add(id)
        if (!map.getLayer(id)) {
          map.addLayer({ id, type: 'line', source: src, layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': s.color, 'line-width': s.width, 'line-opacity': s.opacity ?? 1, ...(s.dash ? { 'line-dasharray': s.dash } : {}) } })
        }
      })
    }
    for (const l of map.getStyle().layers) if (l.id.startsWith('yp-line-') && !want.has(l.id)) map.removeLayer(l.id)
    for (const id of Object.keys(map.getStyle().sources)) if (id.startsWith('yp-line-') && !want.has(id)) map.removeSource(id)
  }, [lines, ready])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getSource('yp-circle')) return
    map.getSource('yp-circle').setData(circle?.radius ? circlePolygon(circle.lat, circle.lng, circle.radius) : { type: 'FeatureCollection', features: [] })
  }, [circle?.lat, circle?.lng, circle?.radius, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !flyTarget) return
    map.flyTo({ center: [flyTarget.lng, flyTarget.lat], zoom: Math.max(map.getZoom(), 17), duration: 900, essential: true })
  }, [flyTarget?.lat, flyTarget?.lng, flyTarget?.nonce, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // Panels over the map (maps view): keep the centre of attention in the part of the map you can see.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !viewPadding) return
    map.easeTo({ padding: viewPadding, duration: 300 })
  }, [ready, viewPadding?.top, viewPadding?.bottom, viewPadding?.left, viewPadding?.right]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current
    const lib = libRef.current
    if (!ready || !map || !fit?.points || fit.points.length < 2) return
    const b = fit.points.reduce((acc, p) => acc.extend(ll(p)), new lib.LngLatBounds(ll(fit.points[0]), ll(fit.points[0])))
    map.fitBounds(b, { padding: 80, maxZoom: 17, duration: 900, pitch: map.getPitch(), bearing: map.getBearing() })
  }, [fit?.nonce, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // Destination pop-up: fly to the place, lift its building, show the card; then show the whole route.
  useEffect(() => {
    const map = mapRef.current
    const lib = libRef.current
    if (!ready || !map || !lib || !pop) return undefined
    const el = document.createElement('div')
    el.className = 'yp3d-pop-host'
    const mk = new lib.Marker({ element: el, anchor: 'bottom', pitchAlignment: 'viewport', rotationAlignment: 'viewport' }).setLngLat([pop.lng, pop.lat]).addTo(map)
    el.style.zIndex = '4000'
    setPopEl(el)
    popStage.current = { held: false, fitted: false }
    const quick = reducedMotion()
    let timer
    const fitRoute = () => {
      const pts = popRef.current?.fitPoints
      if (!pts || pts.length < 2 || popStage.current.fitted) return
      popStage.current.fitted = true
      const b = pts.reduce((acc, p) => acc.extend(ll(p)), new lib.LngLatBounds(ll(pts[0]), ll(pts[0])))
      map.fitBounds(b, { padding: { top: 230, bottom: 50, left: 50, right: 50 }, maxZoom: 17, duration: quick ? 0 : 1200, pitch: 55, bearing: map.getBearing() })
    }
    const onEnd = () => {
      try { liftDestination(map, pop.lat, pop.lng) } catch { /* style without buildings */ }
      timer = setTimeout(() => { popStage.current.held = true; fitRoute() }, quick ? 0 : 1600)
    }
    map.once('moveend', onEnd)
    map.flyTo({ center: [pop.lng, pop.lat], zoom: 17.4, pitch: 62, bearing: map.getBearing() - 30, duration: quick ? 0 : 1800, essential: true, padding: { top: 160, bottom: 0, left: 0, right: 0 } })
    popStage.current.fitRoute = fitRoute
    return () => {
      clearTimeout(timer)
      map.off('moveend', onEnd)
      mk.remove()
      setPopEl(null)
      clearLift(map)
    }
  }, [pop?.nonce, ready]) // eslint-disable-line react-hooks/exhaustive-deps
  // The route arrives after the hold: show it then.
  useEffect(() => { if (popStage.current.held) popStage.current.fitRoute?.() }, [pop?.fitPoints])

  // Focusing a pin (keyboard) makes the browser scroll the map's boxes; keep them still so controls stay put.
  useEffect(() => {
    const el = wrap.current
    if (!el) return undefined
    const keep = (e) => { const t = e.target; if (t instanceof HTMLElement && el.contains(t) && (t.scrollTop || t.scrollLeft)) { t.scrollTop = 0; t.scrollLeft = 0 } }
    el.addEventListener('scroll', keep, true)
    return () => el.removeEventListener('scroll', keep, true)
  }, [])

  const toggleFlat = () => {
    const map = mapRef.current
    if (!map) return
    const next = !flat
    setFlat(next)
    map.easeTo({ pitch: next ? 0 : TILT, bearing: next ? 0 : BEARING, duration: 700 })
  }

  return (
    <div ref={wrap} className="relative h-full w-full overflow-hidden" data-testid="map-3d">
      <div ref={box} className="yp3d h-full w-full" />
      {ready && (
        <button type="button" onClick={toggleFlat} aria-pressed={!flat} data-testid="map-3d-toggle"
          className="absolute left-3 top-3 z-[5] min-h-10 rounded-full bg-white/90 px-4 text-sm font-bold text-brand-900 shadow-md ring-1 ring-black/10 backdrop-blur hover:bg-white">
          {flat ? '3D' : '2D'}
        </button>
      )}
      {!ready && <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm font-semibold text-slate-600">Loading 3D map</p>}
      {popEl && pop?.node && createPortal(pop.node, popEl)}
    </div>
  )
}
