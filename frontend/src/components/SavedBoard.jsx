// Saved trip as a pin board (flag VITE_FEATURE_SAVED_BOARD): your saved places as pinned photo cards on a cork board,
// tied with string to a card for their kind of place (beach, heritage...) and with red string in trip order.
// Left side: a timeline that shows the first stops of the trip, a route tracker and the list of stops.
// Drag a card to move it (kept in this browser), drag the board to pan, + and - to zoom, lock to stop moving cards.
// Everything shown comes from the saved places themselves; nothing is made up.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Minus, Maximize2, Lock, Unlock, Navigation, MapPin, Trash2, X, Clock, Route as RouteIcon, Compass } from 'lucide-react'
import { usePlacePhoto } from '../api/photos.js'
import { CATEGORY_LABEL, placeSpend } from './ui.jsx'
import { CATEGORY_ICON } from './SwipeCard.jsx'
import { walkDistance, formatWalk } from '../utils/geo.js'

const POS_KEY = 'yp:board-pos'
const CARD_W = 168
const CARD_H = 196
const HUB_W = 150
const HUB_H = 74

function loadPos() {
  try { return JSON.parse(localStorage.getItem(POS_KEY) || '{}') } catch { return {} }
}
function savePos(p) {
  try { localStorage.setItem(POS_KEY, JSON.stringify(p)) } catch { /* private mode */ }
}

/** Board layout: trip card in the middle, a card per kind of place around it, places around their kind. */
export function boardLayout(places) {
  const groups = []
  for (const p of places) {
    const cat = p.category || 'other'
    let g = groups.find((x) => x.cat === cat)
    if (!g) groups.push((g = { cat, places: [] }))
    g.places.push(p)
  }
  const nodes = [{ id: 'trip', kind: 'trip', x: 0, y: 0, w: HUB_W + 30, h: HUB_H + 10 }]
  const R1 = groups.length > 1 ? 330 : 0
  groups.forEach((g, gi) => {
    const a = (gi / Math.max(1, groups.length)) * Math.PI * 2 - Math.PI / 2
    const hx = Math.cos(a) * R1
    const hy = Math.sin(a) * R1 * 0.78
    nodes.push({ id: `cat:${g.cat}`, kind: 'hub', cat: g.cat, count: g.places.length, x: hx, y: hy, w: HUB_W, h: HUB_H })
    const R2 = 250 + Math.max(0, g.places.length - 3) * 22
    g.places.forEach((p, pi) => {
      const spread = Math.min(Math.PI * 1.1, 0.75 * g.places.length)
      const b = (groups.length > 1 ? a : -Math.PI / 2) + (g.places.length > 1 ? -spread / 2 + (pi / (g.places.length - 1)) * spread : 0)
      nodes.push({ id: `p:${p.id}`, kind: 'place', place: p, x: hx + Math.cos(b) * R2, y: hy + Math.sin(b) * R2 * 0.85, w: CARD_W, h: CARD_H })
    })
  })
  return nodes
}

function Pin({ color = '#c0392b' }) {
  return <span aria-hidden className="absolute left-1/2 top-[-7px] h-3.5 w-3.5 -translate-x-1/2 rounded-full shadow-[0_2px_3px_rgba(0,0,0,.45)]" style={{ background: `radial-gradient(circle at 35% 35%, #fff8 0 18%, ${color} 22%)` }} />
}

function PlaceCard({ node, index, selected, onSelect }) {
  const p = node.place
  const photo = usePlacePhoto(p)
  const Icon = CATEGORY_ICON[p.category] || Compass
  return (
    <div className="relative h-full w-full rounded-[3px] bg-[#fbf7ec] p-2 pb-2.5 shadow-[0_6px_14px_rgba(60,40,10,.35)]"
      style={{ transform: `rotate(${((index * 37) % 7) - 3}deg)`, outline: selected ? '3px solid #ccae7f' : 'none' }}>
      <Pin />
      <div className="h-[104px] w-full overflow-hidden bg-[#e8e0cc]">
        {photo?.url
          ? <img src={photo.url} alt="" draggable={false} loading="lazy" className="h-full w-full object-cover" />
          : <span className="grid h-full w-full place-items-center text-[#8a7350]"><Icon size={34} aria-hidden /></span>}
      </div>
      <p className="mt-1.5 text-center font-mono text-[9px] font-bold uppercase tracking-wider text-[#8a7350]">Stop {index + 1}, {CATEGORY_LABEL[p.category] || 'Place'}</p>
      <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(p.id) }} onPointerDown={(e) => e.stopPropagation()}
        className="mt-0.5 block w-full break-words text-center font-mono text-[12px] font-bold leading-tight text-[#2b2116] hover:underline" data-testid="board-card">
        {p.name}
      </button>
      <p className="mt-0.5 truncate text-center font-mono text-[9px] text-[#8a7350]">{placeSpend(p)}</p>
    </div>
  )
}

function HubCard({ node, trip }) {
  const Icon = trip ? RouteIcon : (CATEGORY_ICON[node.cat] || Compass)
  return (
    <div className="relative grid h-full w-full place-items-center rounded-[3px] bg-[#fbf7ec] px-2 text-center shadow-[0_6px_14px_rgba(60,40,10,.35)]">
      <Pin color={trip ? '#1f6f5c' : '#c0392b'} />
      <div>
        <Icon size={trip ? 20 : 16} className="mx-auto text-[#5d6b7a]" aria-hidden />
        <p className="mt-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#8a7350]">{trip ? 'My trip' : 'Kind of place'}</p>
        <p className="font-mono text-[13px] font-bold text-[#2b2116]">{trip ? trip.title : (CATEGORY_LABEL[node.cat] || 'Other')}</p>
        <p className="font-mono text-[9px] text-[#8a7350]">{trip ? trip.sub : `${node.count} place${node.count === 1 ? '' : 's'}`}</p>
      </div>
    </div>
  )
}

/** Small map of the stops in order, from their real coordinates (no map tiles needed). */
function RouteTracker({ places, onPick }) {
  const pts = places.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
  if (pts.length < 1) return <p className="text-xs text-[#f3ead6]/70">No locations to draw.</p>
  const lats = pts.map((p) => p.lat)
  const lngs = pts.map((p) => p.lng)
  const [minLa, maxLa, minLn, maxLn] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)]
  const span = Math.max(maxLa - minLa, maxLn - minLn, 0.002)
  const xy = (p) => [12 + ((p.lng - minLn) / span) * 196, 148 - ((p.lat - minLa) / span) * 136]
  return (
    <svg viewBox="0 0 220 160" className="h-auto w-full rounded-xl bg-[#0f1b2b]" role="img" aria-label={`Route of ${pts.length} stops`} data-testid="board-tracker">
      <defs><radialGradient id="ypglow" cx="50%" cy="45%" r="70%"><stop offset="0" stopColor="#1d3a5c" /><stop offset="1" stopColor="#0f1b2b" /></radialGradient></defs>
      <rect width="220" height="160" fill="url(#ypglow)" />
      {[40, 80, 120].map((y) => <line key={y} x1="0" x2="220" y1={y} y2={y} stroke="#ffffff10" />)}
      {[55, 110, 165].map((x) => <line key={x} y1="0" y2="160" x1={x} x2={x} stroke="#ffffff10" />)}
      <polyline points={pts.map((p) => xy(p).join(',')).join(' ')} fill="none" stroke="#ccae7f" strokeWidth="1.6" strokeDasharray="4 3" />
      {pts.map((p, i) => {
        const [x, y] = xy(p)
        return (
          <g key={p.id} onClick={() => onPick(p.id)} style={{ cursor: 'pointer' }}>
            <circle cx={x} cy={y} r="7" fill="#c0392b" stroke="#fff" strokeWidth="1.2" />
            <text x={x} y={y + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff">{i + 1}</text>
          </g>
        )
      })}
    </svg>
  )
}

export default function SavedBoard({ places, profile, userLocation, onDirections, onShowOnMap, onRemove }) {
  const [count, setCount] = useState(places.length)
  useEffect(() => { setCount(places.length) }, [places.length])
  const shown = places.slice(0, count)
  const base = useMemo(() => boardLayout(shown), [shown.map((p) => p.id).join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const [moved, setMoved] = useState(loadPos)
  const nodes = base.map((n) => (moved[n.id] ? { ...n, x: moved[n.id][0], y: moved[n.id][1] } : n))
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))
  const [view, setView] = useState({ x: 0, y: 0, k: 0.8 })
  const [locked, setLocked] = useState(false)
  const [sel, setSel] = useState(null)
  const box = useRef(null)
  const drag = useRef(null)

  const legs = useMemo(() => shown.map((p, i) => (i ? walkDistance(shown[i - 1], p) : walkDistance(userLocation, p))), [shown, userLocation])
  const totalM = legs.slice(1).reduce((s, m) => s + (Number.isFinite(m) ? m : 0), 0)
  const trip = { title: `${shown.length} stop${shown.length === 1 ? '' : 's'}`, sub: shown.length > 1 ? `${formatWalk(totalM, profile).replace('≈ ', 'about ')} in all` : 'Add more to plan a route' }

  const fit = () => {
    const el = box.current
    if (!el || !nodes.length) return
    const xs = nodes.flatMap((n) => [n.x - n.w / 2, n.x + n.w / 2])
    const ys = nodes.flatMap((n) => [n.y - n.h / 2, n.y + n.h / 2])
    const w = Math.max(...xs) - Math.min(...xs) + 120
    const h = Math.max(...ys) - Math.min(...ys) + 140
    const k = Math.min(1.2, Math.max(0.3, Math.min(el.clientWidth / w, el.clientHeight / h)))
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2
    setView({ k, x: -cx * k, y: -cy * k })
  }
  useEffect(() => { const t = setTimeout(fit, 30); return () => clearTimeout(t) }, [base.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const focus = (pid) => {
    setSel(pid)
    const n = byId[`p:${pid}`]
    if (n) setView((v) => ({ ...v, x: -n.x * v.k, y: -n.y * v.k }))
  }
  const zoom = (f) => setView((v) => ({ ...v, k: Math.min(2, Math.max(0.3, v.k * f)), x: v.x * Math.min(2, Math.max(0.3, v.k * f)) / v.k, y: v.y * Math.min(2, Math.max(0.3, v.k * f)) / v.k }))

  const onDown = (e, nodeId) => {
    if (e.button !== undefined && e.button !== 0) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    drag.current = { nodeId: locked ? null : nodeId, tapId: nodeId, sx: e.clientX, sy: e.clientY, view: { ...view }, start: nodeId ? [byId[nodeId].x, byId[nodeId].y] : null, movedPx: 0 }
    e.stopPropagation()
  }
  const onMove = (e) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.sx
    const dy = e.clientY - d.sy
    d.movedPx = Math.max(d.movedPx, Math.abs(dx) + Math.abs(dy))
    if (d.nodeId) setMoved((m) => ({ ...m, [d.nodeId]: [d.start[0] + dx / view.k, d.start[1] + dy / view.k] }))
    else setView({ ...d.view, x: d.view.x + dx, y: d.view.y + dy })
  }
  const onUp = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.nodeId && d.movedPx > 2) setMoved((m) => { savePos(m); return m })
    else if (d.movedPx <= 2 && d.tapId?.startsWith('p:')) setSel(d.tapId.slice(2)) // a tap on a card opens it
  }
  const onWheel = (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1) }
  useEffect(() => {
    const el = box.current
    if (!el) return undefined
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  // strings: kind card to trip (dotted), place to its kind (solid), stops in trip order (red)
  const ties = []
  for (const n of nodes) {
    if (n.kind === 'hub') ties.push({ a: 'trip', b: n.id, style: 'dot' })
    if (n.kind === 'place') ties.push({ a: `cat:${n.place.category || 'other'}`, b: n.id, style: 'solid' })
  }
  for (let i = 1; i < shown.length; i++) ties.push({ a: `p:${shown[i - 1].id}`, b: `p:${shown[i].id}`, style: 'route' })

  const selPlace = shown.find((p) => p.id === sel)
  const xs = nodes.map((n) => n.x)
  const ys = nodes.map((n) => n.y)
  const mm = { minX: Math.min(...xs) - 120, maxX: Math.max(...xs) + 120, minY: Math.min(...ys) - 140, maxY: Math.max(...ys) + 140 }
  const mmScale = Math.min(130 / (mm.maxX - mm.minX), 90 / (mm.maxY - mm.minY))

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]" data-testid="saved-board">
      {/* ---------- side ---------- */}
      <aside className="order-2 space-y-4 rounded-3xl bg-[#fbf7ec] p-4 font-mono text-[#2b2116] shadow-lg ring-1 ring-[#d9c9a5] lg:order-1">
        <section aria-labelledby="bd-timeline">
          <h3 id="bd-timeline" className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-widest"><Clock size={15} aria-hidden /> Timeline</h3>
          <label className="mt-3 block">
            <span className="sr-only">How many stops to show</span>
            <input type="range" min={1} max={places.length} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-full accent-[#8a6a3b]" data-testid="board-timeline" />
          </label>
          <p className="mt-1 flex justify-between text-[10px] text-[#8a7350]"><span>Stop 1</span><span>Stop {places.length}</span></p>
          <p className="text-[11px] text-[#8a7350]" data-testid="board-showing">{count === places.length ? 'Showing all stops' : `Showing stops 1 to ${count}`}</p>
        </section>
        <section aria-labelledby="bd-tracker" className="rounded-2xl bg-[#0f1b2b] p-3 text-[#f3ead6]">
          <h3 id="bd-tracker" className="mb-2 flex items-center gap-2 text-[12px] font-bold uppercase tracking-widest"><RouteIcon size={14} aria-hidden /> Route tracker</h3>
          <RouteTracker places={shown} onPick={focus} />
          <p className="mt-1.5 text-[10px] text-[#f3ead6]/60">From the places' map positions, in trip order. Not street directions.</p>
        </section>
        <section aria-labelledby="bd-stops">
          <h3 id="bd-stops" className="text-[12px] font-bold uppercase tracking-widest">Stops ({shown.length})</h3>
          <ol className="mt-2 max-h-[38vh] space-y-2 overflow-y-auto pr-1">
            {shown.map((p, i) => (
              <li key={p.id}>
                <button type="button" onClick={() => focus(p.id)} aria-current={sel === p.id || undefined} data-testid="board-stop"
                  className={`block w-full rounded-lg border-2 px-3 py-2 text-left ${sel === p.id ? 'border-[#8a6a3b] bg-[#f3e7cc]' : 'border-[#d9c9a5] bg-white/60 hover:bg-white'}`}>
                  <span className="block text-[12px] font-bold">Stop {i + 1}: {p.name}</span>
                  <span className="block text-[10px] text-[#8a7350]">{CATEGORY_LABEL[p.category] || 'Place'}, {i ? `${formatWalk(legs[i], profile)} from stop ${i}` : `${formatWalk(legs[0], profile)} from you`}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      </aside>

      {/* ---------- board ---------- */}
      <div className="order-1 lg:order-2">
        <div ref={box} role="application" aria-label="Pin board of your saved places. Drag to move around; use the buttons to zoom."
          className="relative h-[62vh] min-h-[420px] touch-none select-none overflow-hidden rounded-3xl border-[10px] border-[#8d6a43] shadow-[inset_0_0_40px_rgba(70,45,15,.45)] lg:h-[calc(100vh-330px)] lg:min-h-[520px]"
          style={{ background: 'radial-gradient(#00000014 1px, transparent 1.2px) 0 0/7px 7px, radial-gradient(#ffffff18 1px, transparent 1.4px) 3px 4px/9px 9px, #c9a678', cursor: drag.current ? 'grabbing' : 'grab' }}
          onPointerDown={(e) => onDown(e, null)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="absolute left-1/2 top-1/2" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transformOrigin: '0 0' }}>
            <svg className="pointer-events-none absolute overflow-visible" style={{ left: 0, top: 0 }} width="1" height="1" aria-hidden>
              {ties.map((t, i) => {
                const a = byId[t.a]
                const b = byId[t.b]
                if (!a || !b) return null
                const midY = (a.y + b.y) / 2 + 18
                return <path key={i} d={`M${a.x},${a.y} Q${(a.x + b.x) / 2},${midY} ${b.x},${b.y}`} fill="none"
                  stroke={t.style === 'route' ? '#b0302a' : '#6e5232'} strokeOpacity={t.style === 'route' ? 0.85 : 0.65}
                  strokeWidth={t.style === 'route' ? 2.6 : 1.8} strokeDasharray={t.style === 'dot' ? '3 5' : undefined} strokeLinecap="round" />
              })}
            </svg>
            {nodes.map((n) => {
              const idx = n.kind === 'place' ? shown.indexOf(n.place) : -1
              return (
                <div key={n.id} className="absolute" style={{ left: n.x - n.w / 2, top: n.y - n.h / 2, width: n.w, height: n.h, cursor: locked ? 'default' : 'move' }}
                  onPointerDown={(e) => onDown(e, n.id)} data-node={n.id}>
                  {n.kind === 'place'
                    ? <PlaceCard node={n} index={idx} selected={sel === n.place.id} onSelect={setSel} />
                    : <HubCard node={n} trip={n.kind === 'trip' ? trip : null} />}
                </div>
              )
            })}
          </div>

          {/* controls */}
          <div className="absolute bottom-3 left-3 flex flex-col overflow-hidden rounded-lg bg-white shadow-md ring-1 ring-black/10" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => zoom(1.2)} aria-label="Zoom in" className="grid h-10 w-10 place-items-center hover:bg-slate-100"><Plus size={16} aria-hidden /></button>
            <button type="button" onClick={() => zoom(1 / 1.2)} aria-label="Zoom out" className="grid h-10 w-10 place-items-center border-t border-slate-200 hover:bg-slate-100"><Minus size={16} aria-hidden /></button>
            <button type="button" onClick={fit} aria-label="Fit everything" className="grid h-10 w-10 place-items-center border-t border-slate-200 hover:bg-slate-100"><Maximize2 size={15} aria-hidden /></button>
            <button type="button" onClick={() => setLocked((l) => !l)} aria-pressed={locked} aria-label={locked ? 'Unlock cards' : 'Lock cards'} data-testid="board-lock" className="grid h-10 w-10 place-items-center border-t border-slate-200 hover:bg-slate-100">{locked ? <Lock size={15} aria-hidden /> : <Unlock size={15} aria-hidden />}</button>
          </div>

          {/* minimap */}
          <svg className="pointer-events-none absolute bottom-3 right-3 hidden rounded-md bg-[#fbf7ec]/90 shadow-md ring-1 ring-black/10 sm:block" width="140" height="100" aria-hidden data-testid="board-minimap">
            {nodes.map((n) => (
              <rect key={n.id} x={5 + (n.x - n.w / 2 - mm.minX) * mmScale} y={5 + (n.y - n.h / 2 - mm.minY) * mmScale} width={Math.max(3, n.w * mmScale)} height={Math.max(3, n.h * mmScale)}
                fill={n.kind === 'place' ? '#8d6a43' : '#5d6b7a'} rx="1" />
            ))}
          </svg>

          {/* selected place */}
          {selPlace && (
            <div className="absolute right-3 top-3 w-[min(300px,calc(100%-24px))] rounded-2xl bg-[#fbf7ec] p-3 font-mono shadow-xl ring-1 ring-[#d9c9a5]" onPointerDown={(e) => e.stopPropagation()} data-testid="board-detail">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[13px] font-bold text-[#2b2116]">Stop {shown.indexOf(selPlace) + 1}: {selPlace.name}</p>
                <button type="button" onClick={() => setSel(null)} aria-label="Close" className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-black/5"><X size={15} aria-hidden /></button>
              </div>
              <p className="mt-0.5 text-[11px] text-[#8a7350]">{CATEGORY_LABEL[selPlace.category] || 'Place'}, {placeSpend(selPlace)}</p>
              <div className="mt-2 flex flex-wrap gap-1.5 font-sans">
                <button type="button" onClick={() => onDirections(selPlace)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#1f6f5c] px-3 text-xs font-bold text-white"><Navigation size={14} aria-hidden /> Directions</button>
                <button type="button" onClick={() => onShowOnMap(selPlace)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-[#2b2116] ring-1 ring-[#d9c9a5]"><MapPin size={14} aria-hidden /> Show on map</button>
                <button type="button" onClick={() => { onRemove(selPlace); setSel(null) }} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-rose-700 ring-1 ring-rose-200"><Trash2 size={14} aria-hidden /> Remove</button>
              </div>
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-600">Red string: your stops in order. Drag cards to arrange them; your layout stays in this browser.</p>
      </div>
    </div>
  )
}
