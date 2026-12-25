// Offline street map for the hosted preview, where the page may not reach outside map servers.
// scripts/build_map_pack.py packs OpenFreeMap vector tiles (z12 to 14) for each region, plus the fonts and icons the
// style needs, into files served with the page. A "yp://" protocol reads them for MapLibre.
// File: a JSON array, one record per line: { k: key, d: base64 of the gzipped bytes }.
// Only used when VITE_HOSTED_PREVIEW is true; everywhere else the live OpenFreeMap servers are used.

const packs = new Map() // name → Promise<{ entries, data }>
let region = 'puducherry'

export function setPackRegion(id) { if (id) region = id }

function packUrl(name) {
  return new URL(`${import.meta.env.BASE_URL || './'}map-pack/${name}.json`, document.baseURI).href
}

function loadPack(name) {
  if (!packs.has(name)) {
    packs.set(name, fetch(packUrl(name)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`map pack ${name}: ${r.status}`)))).then((rows) => {
      const entries = new Map()
      for (const row of rows) entries.set(row.k, row.d)
      return entries
    }).catch((e) => { packs.delete(name); throw e }))
  }
  return packs.get(name)
}

async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

async function read(name, key) {
  const p = await loadPack(name)
  const b64 = p.get(key)
  if (!b64) return null
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return gunzip(bytes)
}

/** MapLibre protocol: yp://tiles/z/x/y, yp://fonts/<fontstack>/<range>, yp://sprite/<file>. Missing → empty. */
export async function ypProtocol(params) {
  const path = decodeURIComponent(params.url.replace(/^yp:\/\//, ''))
  if (path.startsWith('tiles/')) return { data: (await read(region, path.slice(6))) || new ArrayBuffer(0) }
  if (path.startsWith('fonts/')) return { data: (await read('base', path)) || new ArrayBuffer(0) }
  if (path.startsWith('sprite/')) {
    const data = await read('base', path)
    if (!data) throw new Error(`missing ${path}`)
    if (params.type === 'json' || path.endsWith('.json')) return { data: JSON.parse(new TextDecoder().decode(data)) }
    return { data }
  }
  throw new Error(`unknown ${path}`)
}

/** The packed copy of the style, pointing at yp:// for tiles, fonts and icons. */
export async function offlineStyle() {
  const data = await read('base', 'style.json')
  return JSON.parse(new TextDecoder().decode(data))
}
