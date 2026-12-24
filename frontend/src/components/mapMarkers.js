// Map markers: coloured pins WITH white icons, built as plain SVG strings from
// lucide's icon data (no React rendering, so they always show and cost ~nothing).
import L from 'leaflet'
import {
  Toilet, Accessibility, Droplets, Hospital, CircleParking, Armchair, Baby, Bus, TrendingUp, MapPin,
  Waves, Landmark, UtensilsCrossed, ShoppingBag, Flower2, Trees, Gem, BedDouble, Compass,
} from 'lucide'
import { FACILITY_TYPES } from '../utils/mobilityRules.js'

export const FAC_ICON_NODE = {
  toilet: Toilet, wheelchair_toilet: Accessibility, water: Droplets, hospital: Hospital, parking: CircleParking,
  rest_area: Armchair, baby_care: Baby, bus_stop: Bus, ramp: TrendingUp,
}
export const PLACE_ICON_NODE = {
  beach: Waves, heritage: Landmark, food: UtensilsCrossed, market: ShoppingBag, spiritual: Flower2, nature: Trees, hidden_gem: Gem, stay: BedDouble, experience: Compass,
}
export const PLACE_COLOR = {
  // jewel tones that sit well on the ivory map
  beach: '#2c6e8f', heritage: '#9c6b2f', spiritual: '#a8592b', nature: '#2f6b4f', hidden_gem: '#1f5f55', food: '#8c2f39', market: '#5b4a8b', stay: '#0f5b78', experience: '#b4532a',
}
export const isStore = (p) => p.category === 'food' || p.category === 'market'

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** lucide icon node → <svg> string */
export function iconSvg(node, size = 20, color = '#fff', stroke = 2.4) {
  const inner = (node || MapPin)
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`)
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
}

const cache = new Map()
const SELECT_GLOW = '0 0 0 4px rgba(198,242,107,.95), 0 0 0 10px rgba(198,242,107,.25)'

/** Round bubble with a little pointer tail. */
function bubble({ color, svg, size, selected, ring = '#fff', dashed = false, badge = '', square = false }) {
  const radius = square ? Math.round(size * 0.3) : size / 2
  const shadow = selected ? `${SELECT_GLOW}, 0 6px 14px rgba(0,0,0,.35)` : '0 4px 10px rgba(0,0,0,.35)'
  const outline = dashed ? 'outline:3px dashed #dc2626;outline-offset:3px;' : ''
  const tail = `<span style="position:absolute;left:50%;bottom:-7px;width:12px;height:12px;margin-left:-6px;background:${color};transform:rotate(45deg);border-right:3px solid ${ring};border-bottom:3px solid ${ring};border-radius:0 0 3px 0"></span>`
  return `<div style="position:relative;width:${size}px;height:${size}px">
    ${tail}
    <div style="position:absolute;inset:0;display:grid;place-items:center;background:${color};border:3px solid ${ring};border-radius:${radius}px;box-shadow:${shadow};${outline}">${svg}</div>
    ${badge}
  </div>`
}

export function facilityIcon(f, selected) {
  const key = `f|${f.type}|${f.is_open}|${f.not_usable}|${selected}`
  if (cache.has(key)) return cache.get(key)
  const size = selected ? 50 : 40
  const color = f.is_open ? FACILITY_TYPES[f.type]?.color || '#334155' : '#94a3b8'
  const badge = !f.is_open
    ? '<span style="position:absolute;right:-6px;top:-6px;width:20px;height:20px;border-radius:10px;background:#dc2626;color:#fff;font:800 13px/20px system-ui;text-align:center;border:2px solid #fff">×</span>'
    : ''
  const icon = L.divIcon({
    className: 'yp-marker',
    html: bubble({ color, svg: iconSvg(FAC_ICON_NODE[f.type], selected ? 24 : 20), size, selected, dashed: f.not_usable, badge }),
    iconSize: [size, size + 8],
    iconAnchor: [size / 2, size + 8],
    tooltipAnchor: [0, -size - 6],
  })
  cache.set(key, icon)
  return icon
}

export function placeIcon(p, selected) {
  const key = `p|${p.category}|${isStore(p)}|${p.community_closed}|${selected}`
  if (cache.has(key)) return cache.get(key)
  const size = selected ? 54 : 44
  const color = p.community_closed ? '#64748b' : PLACE_COLOR[p.category] || '#0f766e'
  const svg = iconSvg(PLACE_ICON_NODE[p.category], selected ? 26 : 22)
  const html = isStore(p)
    ? bubble({ color, svg, size, selected, square: true })
    : // tourist spot: classic teardrop pin
      `<div style="position:relative;width:${size}px;height:${size}px">
        <div style="position:absolute;inset:0;background:${color};border:3px solid #fff;border-radius:50% 50% 50% 4px;transform:rotate(-45deg);box-shadow:${selected ? SELECT_GLOW + ', ' : ''}0 5px 12px rgba(0,0,0,.35)"></div>
        <div style="position:absolute;inset:0;display:grid;place-items:center">${svg}</div>
      </div>`
  const h = isStore(p) ? size + 8 : Math.round(size * 1.2)
  const icon = L.divIcon({ className: 'yp-marker', html, iconSize: [size, h], iconAnchor: [size / 2, h], tooltipAnchor: [0, -h] })
  cache.set(key, icon)
  return icon
}

export const userIcon = L.divIcon({
  className: 'yp-marker',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
  html: `<div style="position:relative;width:24px;height:24px"><span class="yp-pulse" style="position:absolute;inset:0;border-radius:50%;background:rgba(248,196,46,.45)"></span><span style="position:absolute;inset:4px;border-radius:50%;background:#f8c42e;border:3px solid #fff;box-shadow:0 0 12px 3px rgba(248,196,46,.75)"></span></div>`,
})

/** Route start: a glowing gold arrow (like a navigation cursor). */
export const routeStartIcon = L.divIcon({
  className: 'yp-marker',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  html: `<div style="width:34px;height:34px;display:grid;place-items:center;border-radius:50%;box-shadow:0 0 22px 8px rgba(248,196,46,.55)"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M3 11 21 3l-8 18-2-8z" fill="#fff6d6" stroke="#f8c42e" stroke-width="1.6" stroke-linejoin="round"/></svg></div>`,
})

/** Route end: a white map pin with a soft gold glow. */
export const routeEndIcon = L.divIcon({
  className: 'yp-marker',
  iconSize: [30, 40],
  iconAnchor: [15, 40],
  html: `<svg width="30" height="40" viewBox="0 0 30 40" style="filter:drop-shadow(0 0 8px rgba(248,196,46,.8))"><path d="M15 1C7.3 1 1.5 6.9 1.5 14.3 1.5 24.6 15 39 15 39s13.5-14.4 13.5-24.7C28.5 6.9 22.7 1 15 1z" fill="#fff"/><circle cx="15" cy="14.5" r="5" fill="#06201a"/></svg>`,
})

/** A group of nearby pins (map clustering, plan §4.2): a numbered gold disc. */
export function clusterIcon(n) {
  const key = `c|${n}`
  if (cache.has(key)) return cache.get(key)
  const size = n >= 20 ? 52 : n >= 8 ? 46 : 40
  const icon = L.divIcon({
    className: 'yp-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    tooltipAnchor: [0, -size / 2],
    html: `<div style="width:${size}px;height:${size}px;display:grid;place-items:center;border-radius:50%;background:#0f3d33;color:#fde68a;font:800 ${n >= 20 ? 17 : 15}px/1 system-ui;border:3px solid #f8c42e;box-shadow:0 0 0 5px rgba(248,196,46,.28),0 5px 12px rgba(0,0,0,.35)">${n}</div>`,
  })
  cache.set(key, icon)
  return icon
}

/** A reported route barrier (plan §4.1): orange warning triangle; dashed when old or a sample. */
export function barrierIcon(b) {
  const faded = b.sample || b.stale
  const key = `b|${faded}`
  if (cache.has(key)) return cache.get(key)
  const icon = L.divIcon({
    className: 'yp-marker',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    tooltipAnchor: [0, -15],
    html: `<div style="width:30px;height:30px;display:grid;place-items:center;border-radius:8px;background:${faded ? '#fff7ed' : '#c2410c'};border:2px ${faded ? 'dashed #c2410c' : 'solid #fff'};box-shadow:0 3px 8px rgba(0,0,0,.35)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${faded ? '#c2410c' : '#fff'}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg></div>`,
  })
  cache.set(key, icon)
  return icon
}

/** Numbered stop on the golden heritage walk (gold disc, dark number). */
export function walkStopIcon(n, selected) {
  const key = `w|${n}|${selected}`
  if (cache.has(key)) return cache.get(key)
  const size = selected ? 34 : 28
  const html = `<div style="width:${size}px;height:${size}px;border-radius:50%;background:#F3C75F;border:3px solid #0F3D33;display:grid;place-items:center;font:800 ${selected ? 15 : 13}px/1 'Plus Jakarta Sans',system-ui,sans-serif;color:#0F3D33;box-shadow:${selected ? SELECT_GLOW + ', ' : ''}0 3px 8px rgba(0,0,0,.35)">${n}</div>`
  const icon = L.divIcon({ className: 'yp-marker', html, iconSize: [size, size], iconAnchor: [size / 2, size / 2], tooltipAnchor: [0, -size / 2] })
  cache.set(key, icon)
  return icon
}
