// Destination lift for MapLibre / Mapbox maps: raise the place's building in gold, or a gold plinth.

export function circlePolygon(lat, lng, radiusM, steps = 64) {
  const pts = []
  const dLat = radiusM / 111320
  const dLng = radiusM / (111320 * Math.cos((lat * Math.PI) / 180))
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI
    pts.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)])
  }
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} }
}

/** Ray casting: is [lng, lat] inside a (multi)polygon geometry. */
export function inGeometry(pt, geom) {
  const inRing = (ring) => {
    let inside = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside
    }
    return inside
  }
  const polys = geom?.type === 'Polygon' ? [geom.coordinates] : geom?.type === 'MultiPolygon' ? geom.coordinates : []
  return polys.some((rings) => rings.length && inRing(rings[0]) && !rings.slice(1).some(inRing))
}

/** Destination lift: the building the place sits in, raised in gold; a gold plinth when no building is mapped. */
export function liftDestination(map, lat, lng, { source = 'openmaptiles', sourceLayer = 'building' } = {}) {
  clearLift(map)
  const pt = [lng, lat]
  let feat = null
  try { feat = (map.querySourceFeatures(source, { sourceLayer }) || []).find((f) => inGeometry(pt, f.geometry)) || null } catch { /* no such source */ }
  const height = feat ? Number(feat.properties?.render_height ?? feat.properties?.height ?? 10) + 0.8 : 4
  const base = feat ? Number(feat.properties?.render_min_height ?? 0) : 0
  const data = feat ? { type: 'Feature', properties: {}, geometry: feat.geometry } : circlePolygon(lat, lng, 16)
  map.addSource('yp-lift', { type: 'geojson', data })
  map.addLayer({ id: 'yp-lift', type: 'fill-extrusion', source: 'yp-lift', paint: {
    'fill-extrusion-color': '#f8c42e', 'fill-extrusion-opacity': 0.95, 'fill-extrusion-base': base, 'fill-extrusion-height': base,
    'fill-extrusion-height-transition': { duration: 900, delay: 0 },
  } })
  requestAnimationFrame(() => { try { map.setPaintProperty('yp-lift', 'fill-extrusion-height', height) } catch { /* map gone */ } })
  return feat ? 'building' : 'plinth'
}
export function clearLift(map) {
  try { if (map.getLayer('yp-lift')) map.removeLayer('yp-lift'); if (map.getSource('yp-lift')) map.removeSource('yp-lift') } catch { /* map gone */ }
}

