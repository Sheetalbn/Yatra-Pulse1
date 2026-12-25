// A familiar street-map look for the OpenFreeMap "Liberty" style: light grey land, white streets with thin grey
// edges, yellow highways, soft green parks, light blue water, cool grey buildings, grey labels. Our own colour set
// on open map data; no map provider's tiles, icons or design files are used. Pure function: style JSON in, out.

export const PALETTE = {
  land: '#f4f3f0', residential: '#eeece8', park: '#c8e6b8', wood: '#bfe0ac', sand: '#f6efd3', water: '#a8cdf7',
  waterLine: '#8fbcf0', hospital: '#f6dfe0', school: '#efe9dc', aeroway: '#e6e4e0',
  street: '#ffffff', streetCase: '#dadce0', major: '#ffffff', majorCase: '#c9cdd2', highway: '#fcd96b', highwayCase: '#e8b13c',
  link: '#fde9a6', rail: '#c2c5c9', building: '#e6e6e8', buildingEdge: '#d8d9dc', building3d: '#e9e9ec',
  label: '#5f6368', placeLabel: '#3c4043', waterLabel: '#3f73c8', transit: '#1a73e8', halo: '#ffffff', boundary: '#a9adb3',
}

const P = PALETTE
const has = (id, ...parts) => parts.some((p) => id.includes(p))

/** Colours for one layer, by its id in the Liberty style. Returns paint overrides (or null to leave it). */
function paintFor(l) {
  const id = l.id
  if (l.type === 'background') return { 'background-color': P.land }
  if (id === 'natural_earth') return { 'raster-opacity': 0 }
  if (id === 'park') return { 'fill-color': P.park, 'fill-opacity': 0.9, 'fill-outline-color': P.park }
  if (id === 'park_outline' && l.type === 'line') return { 'line-color': P.park }
  if (id === 'landuse_residential') return { 'fill-color': P.residential }
  if (id === 'landcover_wood') return { 'fill-color': P.wood, 'fill-opacity': 0.8 }
  if (id === 'landcover_grass' || id === 'landuse_pitch' || id === 'landuse_track' || id === 'landuse_cemetery') return { 'fill-color': P.park, 'fill-opacity': 0.75 }
  if (id === 'landcover_sand') return { 'fill-color': P.sand }
  if (id === 'landuse_hospital') return { 'fill-color': P.hospital }
  if (id === 'landuse_school') return { 'fill-color': P.school }
  if (id === 'water') return { 'fill-color': P.water }
  if (id.startsWith('waterway') && l.type === 'line') return { 'line-color': P.waterLine }
  if (id === 'aeroway_fill') return { 'fill-color': P.aeroway, 'fill-opacity': 1 }
  if (l.type === 'line' && l['source-layer'] === 'transportation') {
    const casing = id.endsWith('_casing')
    if (has(id, 'rail')) return { 'line-color': P.rail }
    if (has(id, 'motorway_link', '_link')) return { 'line-color': casing ? P.highwayCase : P.link }
    if (has(id, 'motorway', 'trunk_primary')) return { 'line-color': casing ? P.highwayCase : P.highway }
    if (has(id, 'secondary_tertiary')) return { 'line-color': casing ? P.majorCase : P.major }
    if (has(id, 'path_pedestrian')) return casing ? { 'line-color': P.streetCase } : { 'line-color': '#ffffff' }
    if (has(id, 'minor', 'street', 'service_track')) return { 'line-color': casing ? P.streetCase : P.street }
    return null
  }
  if (id === 'building') return { 'fill-color': P.building, 'fill-outline-color': P.buildingEdge }
  if (id === 'building-3d') return { 'fill-extrusion-color': P.building3d, 'fill-extrusion-opacity': 0.9 }
  if (id.startsWith('boundary') && l.type === 'line') return { 'line-color': P.boundary }
  if (l.type === 'symbol') {
    if (has(id, 'water')) return { 'text-color': P.waterLabel, 'text-halo-color': P.halo }
    if (id === 'poi_transit') return { 'text-color': P.transit, 'text-halo-color': P.halo }
    if (id.startsWith('label_')) return { 'text-color': P.placeLabel, 'text-halo-color': P.halo, 'text-halo-width': 1.4 }
    if (id.startsWith('highway-name') || id.startsWith('poi') || id === 'airport') return { 'text-color': P.label, 'text-halo-color': P.halo, 'text-halo-width': 1.2 }
  }
  return null
}

/** Returns a recoloured copy of the Liberty style. Layers it doesn't know stay as they are. */
export function googleLike(style) {
  const out = { ...style, layers: style.layers.map((l) => {
    const paint = paintFor(l)
    return paint ? { ...l, paint: { ...(l.paint || {}), ...paint } } : l
  }) }
  return out
}
