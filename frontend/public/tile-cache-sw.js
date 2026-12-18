// Map-tile cache: serves tiles the browser has already downloaded, so revisiting
// the map (or reloading the app) does not spend tile credits again.
// Cache-first, 7-day lifetime, max 2500 tiles (~40 MB), oldest dropped first.
//
// App shell (plan §4.2, offline access): the page and its built files are cached network-first,
// so the app, saved places and recently viewed facts still open with no connection. API calls are
// never cached here (the app keeps its own offline copies and outbox).
const SHELL = 'yp-shell-v1'
const SHELL_MAX = 120
const CACHE = 'yp-tiles-v1'
const MAX_AGE_MS = 7 * 24 * 3600 * 1000
const MAX_TILES = 2500
const TILE_HOSTS = ['maps.geoapify.com', 'tile.openstreetmap.org', 'basemaps.cartocdn.com']

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET') return
  if (TILE_HOSTS.some((h) => url.hostname.endsWith(h))) return event.respondWith(serveTile(event.request))
  if (isShell(event.request, url)) event.respondWith(serveShell(event.request))
})

const SCOPE = new URL(self.registration.scope)
const SHELL_ON = new URL(self.location.href).searchParams.get('shell') === '1'
function isShell(request, url) {
  if (!SHELL_ON) return false
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return false
  if (request.mode === 'navigate') return true
  const rest = url.pathname.slice(SCOPE.pathname.length)
  return rest.startsWith('assets/') || /\.(js|css|svg|png|jpe?g|webp|woff2?)$/.test(rest)
}

async function serveShell(request) {
  const cache = await caches.open(SHELL)
  const key = request.mode === 'navigate' ? SCOPE.href : request
  try {
    const res = await fetch(request)
    if (res.ok && res.type === 'basic') {
      await cache.put(key, res.clone())
      const keys = await cache.keys()
      if (keys.length > SHELL_MAX) await Promise.all(keys.slice(0, keys.length - SHELL_MAX).map((k) => cache.delete(k)))
    }
    return res
  } catch (err) {
    const hit = await cache.match(key)
    if (hit) return hit
    throw err
  }
}

async function serveTile(request) {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(request)
  if (hit) {
    const saved = Number(hit.headers.get('x-yp-saved') || 0)
    if (Date.now() - saved < MAX_AGE_MS) return hit
  }
  try {
    const res = await fetch(request)
    if (res.ok || res.type === 'opaque') {
      const body = await res.clone().blob()
      const headers = new Headers(res.headers)
      headers.set('x-yp-saved', String(Date.now()))
      await cache.put(request, new Response(body, { status: res.status || 200, headers }))
      trim(cache)
    }
    return res
  } catch (err) {
    if (hit) return hit // offline: an old tile beats a blank square
    throw err
  }
}

async function trim(cache) {
  const keys = await cache.keys()
  if (keys.length > MAX_TILES) await Promise.all(keys.slice(0, keys.length - MAX_TILES).map((k) => cache.delete(k)))
}
