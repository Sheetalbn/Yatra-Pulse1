import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { googleLike, PALETTE } from './googleStyle.js'

// Every override must use a paint property that exists for that layer type (MapLibre rejects the whole style otherwise).
const OK = { background: /^background-/, fill: /^fill-/, line: /^line-/, symbol: /^(text|icon)-/, 'fill-extrusion': /^fill-extrusion-/, raster: /^raster-/ }
const sample = {
  version: 8, sources: {}, layers: [
    { id: 'background', type: 'background', paint: {} },
    { id: 'water', type: 'fill', 'source-layer': 'water', paint: {} },
    { id: 'waterway_river', type: 'line', 'source-layer': 'waterway', paint: {} },
    { id: 'waterway_line_label', type: 'symbol', 'source-layer': 'waterway', paint: {} },
    { id: 'road_motorway', type: 'line', 'source-layer': 'transportation', paint: {} },
    { id: 'road_minor_casing', type: 'line', 'source-layer': 'transportation', paint: {} },
    { id: 'road_one_way_arrow', type: 'symbol', 'source-layer': 'transportation', paint: {} },
    { id: 'building-3d', type: 'fill-extrusion', 'source-layer': 'building', paint: {} },
    { id: 'boundary_2', type: 'line', paint: {} },
    { id: 'label_city', type: 'symbol', paint: {} },
  ],
}
// Set MAP_STYLE_JSON to a downloaded copy of https://tiles.openfreemap.org/styles/liberty to check the real style too.
const live = process.env.MAP_STYLE_JSON || ''

describe('map colours', () => {
  for (const [name, style] of [['sample', sample], ...(live && existsSync(live) ? [['OpenFreeMap Liberty', JSON.parse(readFileSync(live, 'utf8'))]] : [])]) {
    it(`only valid paint properties (${name})`, () => {
      for (const l of googleLike(style).layers) for (const k of Object.keys(l.paint || {})) expect(k, `${l.id} ${k}`).toMatch(OK[l.type] || /^$/)
    })
  }
  it('uses the street-map colours', () => {
    const by = Object.fromEntries(googleLike(sample).layers.map((l) => [l.id, l.paint]))
    expect(by.water['fill-color']).toBe(PALETTE.water)
    expect(by.road_motorway['line-color']).toBe(PALETTE.highway)
    expect(by.road_minor_casing['line-color']).toBe(PALETTE.streetCase)
    expect(by.waterway_line_label['text-color']).toBe(PALETTE.waterLabel)
    expect(by.road_one_way_arrow).toEqual({})
  })
})
