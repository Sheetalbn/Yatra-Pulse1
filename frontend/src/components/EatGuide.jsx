// "Eat" guide (flag VITE_FEATURE_EAT_GUIDE): restaurants and their menus, laid out like a premium restaurant
// site: a spinning table of dishes, "Set your own table" with a live ticket, dining strips, a menu book whose
// pages turn, mood cards and a one-dish price reel. Our own build; the look follows a reference the team chose
// (crimson / sun yellow / cream), with none of that site's name, logo, photos or text.
//
// Data rules: only restaurants that have a menu are shown. Prices are the restaurants' own online-menu prices;
// a missing price says "Not known" and is never counted. City figures need 3+ menus. Dish photos are similar
// dishes from Wikimedia Commons, labelled as such, never presented as the restaurant's food.
import '@fontsource/anton/latin-400.css'
import '@fontsource-variable/archivo/wdth.css'
import '../eat/eat.css'
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { ChevronLeft, ChevronRight, Plus, Minus, UtensilsCrossed, ArrowUpRight, Search, BookOpen, Receipt, X, Loader2, MapPin, BadgeCheck, ShoppingBag } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { useRegion, setRegion } from '../regions/current.js'
import { useDishPhoto } from '../api/photos.js'
import { getEatGuide, foodSpotsFor } from '../eat/eatData.js'
import { spotPrice } from '../data/ootyFoodSpots.js'
import { bundledDishPhoto, dishCredits } from '../eat/dishPhotos.js'
import OrderSheet from './OrderSheet.jsx'
import SwiggyOrder from './SwiggyOrder.jsx'
import { FEATURES } from '../config/env.js'
import { famousFoodsFor, onMenus, FAMOUS_FOODS_CHECKED } from '../data/famousFoods.js'
import { signatureDishes, menuChapters, chapterLabel, tableTicket, moods, dishOffers, MIN_FOR_TYPICAL, dietOf } from '../eat/eatModel.js'

const rupees = (n) => (n == null ? 'Not known' : `₹${Number(n).toLocaleString('en-IN')}`)
/** A dish's price: real, or "≈ ₹X est." when estimated from the same restaurant's menu. */
const dishPrice = (d) => (d.estimate ? `≈ ${rupees(d.price)} est.` : rupees(d.price))
const EST_TITLE = (d) => (d.estimate ? `Estimated from ${d.estimate_basis} priced dishes in the same section of this menu` : undefined)
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function useWide(min = 768) {
  const q = `(min-width: ${min}px)`
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(q).matches)
  useEffect(() => {
    const m = window.matchMedia?.(q)
    if (!m) return undefined
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [q])
  return wide
}

/** A round plate holding a similar-dish photo (or an icon while there is none). */
function Plate({ name, size = 120, className = '', ring = false }) {
  const photo = useDishPhoto(name)
  const pad = Math.round(size * 0.1)
  return (
    <div className={`eat-plate relative shrink-0 ${ring ? 'ring-4 ring-[var(--eat-sun)]' : ''} ${className}`} style={{ width: size, height: size, padding: pad }}>
      {photo
        ? <img src={photo.url} alt="" title={photo.credit ? `Similar dish photo: ${photo.credit}` : undefined} loading="lazy" draggable="false" className="h-full w-full object-cover" />
        : <span className="grid h-full w-full place-items-center rounded-full bg-[var(--eat-linen)] text-[var(--eat-crimson)]" aria-hidden><UtensilsCrossed size={Math.round(size / 4)} /></span>}
    </div>
  )
}

/** All / Veg / Non-veg for every section of the Eat page. */
function DietSwitch({ diet, onPick, count, empty }) {
  const opts = [{ id: 'all', label: 'All' }, { id: 'veg', label: 'Veg', veg: true }, { id: 'nonveg', label: 'Non-veg', veg: false }]
  return (
    <div className="sticky top-[calc(env(safe-area-inset-top)+64px)] z-20 md:top-3" data-testid="eat-diet">
      <div role="radiogroup" aria-label="Food type" className="inline-flex gap-1 rounded-full bg-white/95 p-1 shadow-md ring-1 ring-[var(--eat-linen)] backdrop-blur">
        {opts.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={diet === o.id} onClick={() => onPick(o.id)} data-diet={o.id}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold ${diet === o.id ? 'bg-[var(--eat-deep)] text-white' : 'text-[var(--eat-deep)] hover:bg-[var(--eat-cream)]'}`}>
            {o.veg != null && <span className="grid place-items-center rounded-[4px] bg-white p-[2px]"><VegMark veg={o.veg} /></span>}{o.label} <span className={diet === o.id ? 'text-white/70' : 'text-[var(--eat-deep)]/55'}>{count[o.id]}</span>
          </button>
        ))}
      </div>
      {empty && <p className="mt-2 rounded-2xl bg-white px-4 py-2 text-sm text-[var(--eat-deep)] ring-1 ring-[var(--eat-linen)]" role="status">No {diet === 'veg' ? 'veg' : 'non-veg'} restaurants with menus here. Showing all.</p>}
    </div>
  )
}

function VegMark({ veg }) {
  if (veg == null) return null
  return (
    <span role="img" aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}
      className={`inline-grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[3px] border-[1.5px] ${veg ? 'border-emerald-700' : 'border-[#8b3a1a]'}`}>
      {veg ? <span className="h-1.5 w-1.5 rounded-full bg-emerald-700" /> : <span className="h-0 w-0 border-x-[3.5px] border-b-[6px] border-x-transparent border-b-[#8b3a1a]" />}
    </span>
  )
}

function Eyebrow({ children, light = false }) {
  return <p className={`text-xs font-bold uppercase tracking-[0.2em] ${light ? 'text-[var(--eat-sun)]' : 'text-[var(--eat-crimson)]'}`}>{children}</p>
}

/* =============================== 1. Spinning table =============================== */

function SpinningTable({ picks, cityName, count, onOpenMenu, onAddToTable, onOrder }) {
  const wide = useWide()
  const n = picks.length
  const step = 360 / n
  const [turn, setTurn] = useState(0) // unbounded, so the table never spins the long way back
  const [drag, setDrag] = useState(null) // { startAngle, startRot, rot }
  const ref = useRef(null)
  const current = ((turn % n) + n) % n
  const pick = picks[current]
  const size = wide ? 480 : 296
  const R = size * 0.31 // plates stay inside the cloth: R + half the front plate < table radius
  const plate = Math.round(size * 0.22)
  const baseRot = 90 - turn * step // dish `current` faces the reader (bottom of the table)
  const rot = drag ? drag.rot : baseRot

  const angleAt = (e) => {
    const b = ref.current.getBoundingClientRect()
    return (Math.atan2(e.clientY - (b.top + b.height / 2), e.clientX - (b.left + b.width / 2)) * 180) / Math.PI
  }
  const onDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return
    ref.current.setPointerCapture?.(e.pointerId)
    setDrag({ startAngle: angleAt(e), startRot: baseRot, rot: baseRot, moved: false })
  }
  const onMove = (e) => {
    if (!drag) return
    let d = angleAt(e) - drag.startAngle
    if (d > 180) d -= 360
    if (d < -180) d += 360
    setDrag({ ...drag, rot: drag.startRot + d, moved: drag.moved || Math.abs(d) > 3 })
  }
  const onUp = () => {
    if (!drag) return
    setTurn(Math.round((90 - drag.rot) / step))
    setDrag(null)
  }
  useEffect(() => {
    const k = (e) => {
      if (e.target?.closest?.('input,textarea,select')) return
      if (!ref.current?.closest('[data-eat-hero]')?.contains(document.activeElement)) return
      if (e.key === 'ArrowLeft') setTurn((t) => t - 1)
      if (e.key === 'ArrowRight') setTurn((t) => t + 1)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  return (
    <section data-eat-hero data-testid="eat-hero" aria-label={`Dishes from ${cityName} menus`}
      className="relative overflow-hidden rounded-[2rem] bg-[radial-gradient(circle_at_80%_30%,#6f8fa3,var(--eat-crimson)_35%,var(--eat-deep)_70%,var(--eat-night))] text-white md:rounded-[2.5rem]">
      <div className="grid items-center gap-4 px-5 pb-6 pt-7 xl:grid-cols-[minmax(18rem,1fr)_auto] md:gap-8 md:px-12 md:py-14">
        <div className="relative z-10 min-w-0 md:max-w-[34rem]">
          <Eyebrow light>Eat in {cityName}, {count} kitchens with menus</Eyebrow>
          <p className="eat-poster mt-3 [overflow-wrap:normal] [word-break:keep-all] text-[clamp(2.2rem,11vw,2.9rem)] text-[var(--eat-sun)] md:text-[clamp(3rem,6vw,5.2rem)]" aria-live="polite" data-testid="eat-hero-dish">{pick.dish.name}</p>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="eat-wide text-3xl text-white md:text-4xl">{rupees(pick.dish.price)}</span>
            <span className="text-base font-semibold text-white/85">at {pick.restaurant.name}{pick.restaurant.area ? `, ${pick.restaurant.area}` : ''}</span>
          </p>
          <p className="mt-1.5 text-sm text-white/70">
            {chapterLabel(pick.dish.chapter)}, menu price
            {pick.alsoListedBy > 0 ? `, also on ${pick.alsoListedBy} other menu${pick.alsoListedBy > 1 ? 's' : ''}` : ''}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={() => onOpenMenu(pick.restaurant.id)}
              className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--eat-sun)] px-5 font-bold text-[var(--eat-night)] shadow-lg hover:bg-[var(--eat-sun-2)]">
              <BookOpen size={18} aria-hidden /> Open their menu
            </button>
            <button type="button" onClick={() => onAddToTable(pick.restaurant.id, pick.dish)}
              className="inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-bold text-white ring-2 ring-white/40 hover:bg-white/10">
              <Plus size={18} aria-hidden /> Add to my table
            </button>
            {onOrder && <button type="button" onClick={() => onOrder(pick.restaurant.id, pick.dish)} data-testid="hero-order" className="inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-bold text-white ring-2 ring-white/40 hover:bg-white/10"><ShoppingBag size={16} aria-hidden /> Order</button>}
          </div>
          <div className="mt-6 flex items-center gap-3">
            <button type="button" aria-label="Previous dish" onClick={() => setTurn((t) => t - 1)} className="grid h-12 w-12 place-items-center rounded-full bg-white/10 ring-1 ring-white/25 hover:bg-white/20"><ChevronLeft size={22} aria-hidden /></button>
            <button type="button" aria-label="Next dish" onClick={() => setTurn((t) => t + 1)} className="grid h-12 w-12 place-items-center rounded-full bg-white/10 ring-1 ring-white/25 hover:bg-white/20"><ChevronRight size={22} aria-hidden /></button>
            <span className="eat-wide text-sm tabular-nums text-white/80">{String(current + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}</span>
          </div>
        </div>

        <div className="relative mx-auto max-w-full" style={{ width: size, height: size }}>
          <div ref={ref} role="presentation" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            className="eat-linen absolute inset-0 cursor-grab touch-none rounded-full shadow-[0_40px_80px_-30px_rgba(0,0,0,.7),inset_0_0_0_10px_rgba(255,255,255,.35)] active:cursor-grabbing">
            <div className={`eat-table absolute inset-0 ${drag ? 'dragging' : ''}`} style={{ transform: `rotate(${rot}deg)` }}>
              {picks.map((p, i) => {
                const on = i === current
                return (
                  <div key={`${p.restaurant.id}-${p.dish.name}`} className="eat-seat absolute left-1/2 top-1/2"
                    style={{ width: plate, height: plate, marginLeft: -plate / 2, marginTop: -plate / 2, // box centred on the table, so it turns about the table's centre
                      transform: `rotate(${i * step}deg) translateX(${R}px) rotate(${-(i * step) - rot}deg) scale(${on ? 1.18 : 0.86})`, filter: on ? 'none' : 'saturate(.8) brightness(.92)' }}>
                    <Plate name={p.dish.name} size={plate} />
                  </div>
                )
              })}
            </div>
            <div className="pointer-events-none absolute left-1/2 top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center text-center">
              <span className="eat-wide text-[9px] uppercase leading-tight tracking-[0.2em] text-[var(--eat-crimson)]/60 md:text-[10px]">Drag<br />to turn</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

/* =============================== 2. Set your own table =============================== */

function SetYourTable({ restaurants, tableId, setTableId, order, setOrder, goPrice, regionId, cityName }) {
  const r = restaurants.find((x) => x.id === tableId) || restaurants[0]
  const chapters = useMemo(() => menuChapters(r), [r])
  const [picked, setPicked] = useState({ rid: r.id, tab: chapters[0]?.id })
  const tab = picked.rid === r.id && chapters.some((c) => c.id === picked.tab) ? picked.tab : chapters[0]?.id
  const setTab = (id) => setPicked({ rid: r.id, tab: id })
  const ticket = tableTicket(order)
  const add = (d, delta) => setOrder((o) => {
    const cur = o[d.name]?.qty || 0
    const qty = Math.max(0, cur + delta)
    const next = { ...o }
    if (qty) next[d.name] = { dish: d, qty, at: o[d.name]?.at ?? Date.now() }
    else delete next[d.name]
    return next
  })
  const placed = ticket.lines.slice().sort((a, b) => a.at - b.at).slice(0, 8)
  const [ordering, setOrdering] = useState(false)
  const list = chapters.find((c) => c.id === tab)?.dishes || []

  return (
    <section id="eat-table" data-testid="eat-table" aria-labelledby="eat-table-h" className="rounded-[2rem] bg-white px-5 py-8 shadow-[0_30px_60px_-40px_rgba(6,32,26,.45)] ring-1 ring-[var(--eat-linen)] md:px-10 md:py-12">
      <Eyebrow>Plan a meal, see the bill first</Eyebrow>
      <h2 id="eat-table-h" className="eat-wide mt-2 text-3xl uppercase text-[var(--eat-deep)] md:text-5xl">Set your own table</h2>
      <label className="mt-5 block max-w-md text-sm font-semibold text-[var(--eat-deep)]">Restaurant
        <select value={r.id} onChange={(e) => { setTableId(e.target.value); setOrder({}) }}
          className="mt-1 min-h-12 w-full rounded-2xl border-2 border-[var(--eat-linen)] bg-[var(--eat-cream)]/40 px-3 text-base font-semibold text-[var(--eat-ink)]">
          {restaurants.map((x) => <option key={x.id} value={x.id}>{x.name}{x.area ? `, ${x.area}` : ''}</option>)}
        </select>
      </label>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)_17rem]">
        <div className="eat-linen relative mx-auto aspect-square w-full max-w-[22rem] rounded-full shadow-[inset_0_0_0_10px_rgba(255,255,255,.5),0_25px_50px_-30px_rgba(6,32,26,.6)]" aria-hidden>
          {placed.map((l, i) => {
            const a = (i / Math.max(placed.length, 1)) * 2 * Math.PI - Math.PI / 2
            const rr = placed.length === 1 ? 0 : 31
            return (
              <div key={l.dish.name} className="absolute" style={{ left: `${50 + rr * Math.cos(a)}%`, top: `${50 + rr * Math.sin(a)}%`, transform: 'translate(-50%,-50%)' }}>
                <div className="eat-drop relative">
                  <Plate name={l.dish.name} size={placed.length > 5 ? 74 : 92} />
                  {l.qty > 1 && <span className="eat-wide absolute -right-1 -top-1 grid h-8 min-w-8 place-items-center rounded-full bg-[var(--eat-crimson)] px-1.5 text-xs text-white ring-2 ring-white">×{l.qty}</span>}
                </div>
              </div>
            )
          })}
          {!placed.length && <p className="absolute inset-0 grid place-items-center px-10 text-center text-sm font-semibold text-[var(--eat-deep)]/60">Tap + to add a dish</p>}
        </div>

        <div className="min-w-0">
          <div role="tablist" aria-label="Menu sections" className="eat-reel -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {chapters.map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={tab === c.id} onClick={() => setTab(c.id)}
                className={`min-h-10 shrink-0 rounded-full px-3.5 text-sm font-bold ${tab === c.id ? 'bg-[var(--eat-crimson)] text-white' : 'bg-[var(--eat-cream)] text-[var(--eat-deep)] hover:bg-[var(--eat-linen)]'}`}>
                {c.label}
              </button>
            ))}
          </div>
          <ul className="mt-3 divide-y divide-[var(--eat-linen)]" aria-label={`${chapterLabel(tab)} at ${r.name}`}>
            {list.map((d) => {
              const qty = order[d.name]?.qty || 0
              return (
                <li key={d.name} className="flex items-center gap-3 py-2.5">
                  <Plate name={d.name} size={52} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-semibold leading-snug"><VegMark veg={d.veg} /><span className="break-words">{d.name}</span></p>
                    <p title={EST_TITLE(d)} className={`text-sm font-bold ${d.price == null || d.estimate ? 'text-slate-500' : 'text-[var(--eat-crimson)]'}`}>{dishPrice(d)}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    {qty > 0 && <>
                      <button type="button" aria-label={`Remove one ${d.name}`} onClick={() => add(d, -1)} className="grid h-11 w-11 place-items-center rounded-full bg-[var(--eat-cream)] text-[var(--eat-deep)] hover:bg-[var(--eat-linen)]"><Minus size={18} aria-hidden /></button>
                      <span className="eat-wide w-6 text-center tabular-nums" aria-label={`${qty} on the table`}>{qty}</span>
                    </>}
                    <button type="button" aria-label={`Add ${d.name} to my table`} onClick={() => add(d, 1)} className="grid h-11 w-11 place-items-center rounded-full bg-[var(--eat-crimson)] text-white hover:bg-[var(--eat-deep)]"><Plus size={18} aria-hidden /></button>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>

        <aside aria-label="Your table" className="h-fit rounded-3xl bg-[var(--eat-night)] p-5 text-white lg:sticky lg:top-28" data-testid="eat-ticket">
          <p className="eat-wide text-lg uppercase text-[var(--eat-sun)]">Your table</p>
          <p className="text-xs text-white/65">{r.name}</p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {ticket.lines.map((l) => (
              <li key={l.dish.name} className="flex gap-2"><span className="min-w-0 flex-1 break-words">{l.qty} × {l.dish.name}</span><span className="tabular-nums">{l.dish.price == null ? 'Not known' : `${l.dish.estimate ? '≈ ' : ''}${rupees(l.dish.price * l.qty)}`}</span></li>
            ))}
            {!ticket.lines.length && <li className="text-white/60">Nothing yet.</li>}
          </ul>
          <div className="mt-4 flex items-baseline justify-between border-t border-dashed border-white/25 pt-3">
            <span className="text-sm font-semibold">Menu total</span>
            <span className="eat-wide text-2xl tabular-nums text-[var(--eat-sun)]" data-testid="eat-total">{ticket.estimated ? '≈ ' : ''}{rupees(ticket.total || 0)}</span>
          </div>
          {ticket.estimated && <p className="mt-1 text-xs text-white/70">≈ prices are estimated from this menu.</p>}
          {ticket.unpriced.length > 0 && <p className="mt-1 text-xs text-white/70">Not counted (price not known): {ticket.unpriced.join(', ')}.</p>}
          <p className="mt-2 text-[11px] leading-snug text-white/60">Tax, service charge and dine-in prices can differ.</p>
          {FEATURES.orderApps && ticket.lines.length > 0 && (
            <button type="button" onClick={() => setOrdering(true)} data-testid="place-order" className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--eat-sun)] px-4 font-bold text-[var(--eat-night)] hover:bg-[var(--eat-sun-2)]">
              <ShoppingBag size={17} aria-hidden /> Place order
            </button>
          )}
          <button type="button" onClick={goPrice} className={`mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-4 font-bold ${FEATURES.orderApps && ticket.lines.length > 0 ? 'text-[var(--eat-sun)] ring-1 ring-[var(--eat-sun)]/50 hover:bg-white/5' : 'mt-4 bg-[var(--eat-sun)] text-[var(--eat-night)] hover:bg-[var(--eat-sun-2)]'}`}>
            <Receipt size={17} aria-hidden /> Check the real bill later
          </button>
          {ordering && <OrderSheet restaurant={r} order={order} regionId={regionId} cityName={cityName} onClose={() => setOrdering(false)} />}
        </aside>
      </div>
    </section>
  )
}

/* =============================== 3. Dining strips =============================== */

function Strip({ r, open, onOpen, onMenu, onOrder, wide }) {
  const lead = r.dishes.find((d) => d.price != null && d.chapter !== 'drinks') || r.dishes[0]
  const photo = useDishPhoto(lead?.name)
  const priced = r.dishes.filter((d) => d.price != null)
  return (
    <li className={`eat-strip relative min-w-0 overflow-hidden rounded-3xl bg-[var(--eat-deep)] ${wide ? (open ? 'grow-[6]' : 'grow') : ''} ${wide ? 'h-[26rem]' : open ? 'h-72' : 'h-20'}`}
      style={wide ? { flexBasis: 0 } : undefined} onMouseEnter={wide ? onOpen : undefined}>
      {photo && <img src={photo.url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-75" />}
      <div className="absolute inset-0 bg-gradient-to-t from-[var(--eat-night)] via-[var(--eat-night)]/40 to-transparent" />
      <button type="button" onClick={onOpen} aria-expanded={open} aria-label={`${r.name}${open ? '' : ', show details'}`}
        className="absolute inset-0 z-10 text-left focus-visible:outline focus-visible:outline-4 focus-visible:outline-[var(--eat-sun)]">
        {!open && (wide
          ? <span className="eat-poster absolute bottom-5 left-1/2 origin-bottom-left -translate-x-[-0.6em] -rotate-90 whitespace-nowrap text-2xl text-white">{r.name}</span>
          : <span className="eat-poster absolute bottom-4 left-5 right-5 break-words text-2xl text-white">{r.name}</span>)}
      </button>
      {open && (
        <div className="absolute inset-x-0 bottom-0 z-20 p-5 text-white">
          <p className="eat-poster text-3xl text-[var(--eat-sun)] md:text-4xl">{r.name}</p>
          <p className="mt-1 text-sm text-white/85">{[r.area, r.cuisines.slice(0, 3).join(', ')].filter(Boolean).join(', ')}</p>
          <p className="mt-1 text-sm text-white/85">{r.cost_for_two != null ? `About ${rupees(r.cost_for_two)} for two, ` : ''}{priced.length} dishes priced</p>
          <button type="button" onClick={onMenu} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--eat-sun)] px-4 font-bold text-[var(--eat-night)]"><BookOpen size={16} aria-hidden /> Open the menu</button>
          {onOrder && <button type="button" onClick={onOrder} data-testid="strip-order" className="ml-2 mt-3 inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-bold text-white ring-1 ring-white/50 hover:bg-white/10"><ShoppingBag size={16} aria-hidden /> Order</button>}
          {r.menu_source && <SourceCredit r={r} />}
        </div>
      )}
    </li>
  )
}

const shortDate = (iso) => { const d = iso ? new Date(`${iso}T00:00:00`) : null; return d && !Number.isNaN(+d) ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : null }

/** IndiaRestros asks apps to credit the restaurant's page and the data source. */
function SourceCredit({ r }) {
  const src = r.menu_source
  const when = shortDate(src.as_of)
  const link = 'underline decoration-white/40 underline-offset-2 hover:text-white'
  return (
    <p className="mt-1.5 text-[10px] text-white/60" data-testid="eat-credit">
      Menu: {src.url ? <a className={link} href={src.url} target="_blank" rel="noopener noreferrer">{src.label}</a> : src.label}{when ? `, ${when}` : ''}
      {', via '}{r.source_url ? <a className={link} href={r.source_url} target="_blank" rel="noopener noreferrer">IndiaRestros</a> : 'IndiaRestros'}
      {', prices may have changed'}
    </p>
  )
}

function DiningStrips({ restaurants, cityName, onMenu, onOrder }) {
  const wide = useWide(900)
  const list = useMemo(() => [...restaurants].sort((a, b) => b.dishes.length - a.dishes.length || a.name.localeCompare(b.name)).slice(0, 8), [restaurants])
  const [open, setOpen] = useState(list[0]?.id)
  return (
    <section aria-labelledby="eat-strips-h" data-testid="eat-strips">
      <Eyebrow>Where to eat</Eyebrow>
      <h2 id="eat-strips-h" className="eat-wide mt-2 text-3xl uppercase text-[var(--eat-deep)] md:text-5xl">Dining in {cityName}</h2>
      <ul className={`mt-6 ${wide ? 'flex gap-3' : 'space-y-2.5'}`}>
        {list.map((r) => <Strip key={r.id} r={r} wide={wide} open={open === r.id} onOpen={() => setOpen(r.id)} onMenu={() => onMenu(r.id)} onOrder={onOrder ? () => onOrder(r.id) : null} />)}
      </ul>
    </section>
  )
}

/* =============================== 4. Menu book =============================== */

function ChapterTitlePage({ r, chapter }) {
  return (
    <div className="eat-page left flex h-full flex-col justify-between p-6 md:p-9">
      <div>
        <p className="eat-wide text-[11px] uppercase tracking-[0.25em] text-[var(--eat-crimson)]/70">{r.name}</p>
        <p className="eat-poster mt-3 text-5xl text-[var(--eat-deep)] md:text-6xl">{chapter.label}</p>
        <p className="mt-2 text-sm font-semibold text-[var(--eat-deep)]/70">{chapter.dishes.length} dish{chapter.dishes.length > 1 ? 'es' : ''}</p>
      </div>
      <div className="mx-auto"><Plate name={(chapter.dishes.find((d) => bundledDishPhoto(d.name)) || chapter.dishes[0]).name} size={180} /></div>
      <p className="text-[10px] text-[var(--eat-deep)]/55">Similar dish photo, Wikimedia Commons</p>
    </div>
  )
}

function DishListPage({ r, chapter, pageNo }) {
  return (
    <div className="eat-page flex h-full flex-col p-6 md:p-9">
      <p className="eat-wide text-sm uppercase tracking-wide text-[var(--eat-crimson)]">{chapter.label}</p>
      <ul className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1" aria-label={`${chapter.label} at ${r.name}`}>
        {chapter.dishes.map((d) => (
          <li key={d.name} className="flex items-end gap-2 text-[15px] leading-snug text-[var(--eat-ink)]">
            <VegMark veg={d.veg} />
            <span className="font-semibold">{d.name}</span>
            <span className="eat-leader" aria-hidden />
            <span title={EST_TITLE(d)} className={`eat-wide shrink-0 tabular-nums ${d.price == null || d.estimate ? 'text-sm text-slate-500' : 'text-[var(--eat-crimson)]'}`}>{dishPrice(d)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex justify-between text-[10px] text-[var(--eat-deep)]/55"><span /><span>{pageNo}</span></p>
    </div>
  )
}

function CoverPage({ r }) {
  return (
    <div className="eat-cover flex h-full flex-col items-center justify-center rounded-r-2xl p-8 text-center text-white">
      <p className="eat-wide text-[11px] uppercase tracking-[0.3em] text-[var(--eat-sun)]">The menu</p>
      <p className="eat-poster mt-4 text-5xl text-[var(--eat-sun)] md:text-6xl">{r.name}</p>
      <p className="mt-3 text-sm text-white/80">{[r.area, r.cuisines.slice(0, 3).join(', ')].filter(Boolean).join(', ')}</p>
      {r.cost_for_two != null && <p className="mt-1 text-sm text-white/80">About {rupees(r.cost_for_two)} for two</p>}
      <p className="mt-8 text-xs font-semibold uppercase tracking-[0.2em] text-white/70">Turn the page →</p>
    </div>
  )
}

function MenuBook({ restaurants, bookId, setBookId, onOrder }) {
  const wide = useWide()
  const r = restaurants.find((x) => x.id === bookId) || restaurants[0]
  const chapters = useMemo(() => menuChapters(r), [r])
  const [page, setPage] = useState({ rid: r.id, spread: 0 }) // spread 0 = cover; a new restaurant opens at its cover
  const spread = page.rid === r.id ? page.spread : 0
  const [leaf, setLeaf] = useState(null) // { dir, from, to, key, rid }
  const last = chapters.length

  const go = useCallback((to) => {
    if (to < 0 || to > last || to === spread) return
    if (!reduced()) setLeaf({ dir: to > spread ? 1 : -1, from: spread, to, key: Date.now(), rid: r.id })
    setPage({ rid: r.id, spread: to })
  }, [spread, last, r.id])

  const left = (s) => (s === 0 ? <div className="h-full rounded-l-2xl bg-[var(--eat-night)]/0" /> : <ChapterTitlePage r={r} chapter={chapters[s - 1]} />)
  const right = (s) => (s === 0 ? <CoverPage r={r} /> : <DishListPage r={r} chapter={chapters[s - 1]} pageNo={`${s} / ${last}`} />)
  const single = (s) => (s === 0 ? <CoverPage r={r} /> : <DishListPage r={r} chapter={chapters[s - 1]} pageNo={`${s} / ${last}`} />)

  return (
    <section id="eat-book" aria-labelledby="eat-book-h" data-testid="eat-book" className="rounded-[2rem] bg-[var(--eat-cream)] px-4 py-8 md:px-10 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Eyebrow>Read the whole menu</Eyebrow>
          <h2 id="eat-book-h" className="eat-wide mt-2 text-3xl uppercase text-[var(--eat-deep)] md:text-5xl">Open the book</h2>
        </div>
        <label className="w-full max-w-xs text-sm font-semibold text-[var(--eat-deep)]">Restaurant
          <select value={r.id} onChange={(e) => setBookId(e.target.value)} className="mt-1 min-h-12 w-full rounded-2xl border-2 border-[var(--eat-linen)] bg-white px-3 text-base font-semibold">
            {restaurants.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        {onOrder && <button type="button" onClick={() => onOrder(r.id)} data-testid="book-order" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--eat-deep)] px-5 font-bold text-white"><ShoppingBag size={16} aria-hidden /> Order</button>}
      </div>

      <div className="eat-book relative mx-auto mt-6" style={{ maxWidth: wide ? 920 : 420 }}>
        <div className={`relative grid ${wide ? 'grid-cols-2' : 'grid-cols-1'} h-[30rem] transition-transform duration-700 md:h-[34rem]`} aria-live="polite"
          style={wide && spread === 0 && !leaf ? { transform: 'translateX(-25%)' } : undefined}>
          {wide && <div className={`relative overflow-hidden rounded-l-2xl ${spread === 0 ? '' : 'shadow-[-20px_25px_40px_-25px_rgba(6,32,26,.55)]'}`}>{left(spread)}</div>}
          <div className={`relative overflow-hidden ${wide ? 'rounded-r-2xl' : 'rounded-2xl'} shadow-[20px_25px_40px_-25px_rgba(6,32,26,.55)]`}>{wide ? right(spread) : single(spread)}</div>
          {wide && spread > 0 && <div className="pointer-events-none absolute inset-y-0 left-1/2 w-10 -translate-x-1/2 bg-[linear-gradient(90deg,transparent,rgba(6,32,26,.16),transparent)]" aria-hidden />}
          {leaf && leaf.rid === r.id && (
            <TurningLeaf key={leaf.key} wide={wide} dir={leaf.dir} onDone={() => setLeaf(null)}
              front={wide ? (leaf.dir > 0 ? right(leaf.from) : left(leaf.from)) : single(leaf.from)}
              back={wide ? (leaf.dir > 0 ? left(leaf.to) : right(leaf.to)) : single(leaf.to)} />
          )}
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <button type="button" onClick={() => go(spread - 1)} disabled={spread === 0} aria-label="Previous page"
            className="grid h-12 w-12 place-items-center rounded-full bg-[var(--eat-crimson)] text-white disabled:opacity-30"><ChevronLeft size={22} aria-hidden /></button>
          <div role="tablist" aria-label="Chapters" className="eat-reel flex min-w-0 gap-1.5 overflow-x-auto">
            {[{ id: 'cover', label: 'Cover' }, ...chapters].map((c, i) => (
              <button key={c.id} type="button" role="tab" aria-selected={spread === i} onClick={() => go(i)}
                className={`min-h-10 shrink-0 rounded-full px-3 text-xs font-bold md:text-sm ${spread === i ? 'bg-[var(--eat-crimson)] text-white' : 'bg-white text-[var(--eat-deep)] ring-1 ring-[var(--eat-linen)]'}`}>{c.label}</button>
            ))}
          </div>
          <button type="button" onClick={() => go(spread + 1)} disabled={spread === last} aria-label="Next page"
            className="grid h-12 w-12 place-items-center rounded-full bg-[var(--eat-crimson)] text-white disabled:opacity-30"><ChevronRight size={22} aria-hidden /></button>
        </div>
      </div>
    </section>
  )
}

/** One sheet of paper turning over: front shows the page being left, back the page arriving. */
function TurningLeaf({ wide, dir, front, back, onDone }) {
  const [go, setGo] = useState(false)
  useEffect(() => {
    const a = requestAnimationFrame(() => requestAnimationFrame(() => setGo(true)))
    const t = setTimeout(onDone, 760)
    return () => { cancelAnimationFrame(a); clearTimeout(t) }
  }, [onDone])
  // Forward: the right page lifts and falls to the left. Back: the left page lifts and falls to the right.
  const pos = !wide ? 'inset-0' : dir > 0 ? 'inset-y-0 right-0 w-1/2' : 'inset-y-0 left-0 w-1/2'
  const origin = !wide ? (dir > 0 ? 'left center' : 'right center') : dir > 0 ? 'left center' : 'right center'
  const end = dir > 0 ? -180 : 180
  return (
    <div className={`eat-leaf pointer-events-none absolute z-20 ${pos}`} aria-hidden
      style={{ transformOrigin: origin, transform: `rotateY(${go ? end : 0}deg)`, transition: 'transform 720ms cubic-bezier(.45,.05,.25,1)' }}>
      <div className="face overflow-hidden rounded-2xl shadow-2xl">{front}</div>
      <div className="face back overflow-hidden rounded-2xl shadow-2xl">{back}</div>
    </div>
  )
}

/* =============================== 5. Moods =============================== */

const MOOD_PHOTO = { tiffin: 'masala dosa', sea: 'prawn fry', biryani: 'chicken biryani', cafe: 'croissant', veg: 'vegetable thali', street: 'kathi roll', budget: 'idli sambar' }

function MoodCard({ m, open, onOpen, tilt }) {
  const photo = useDishPhoto(MOOD_PHOTO[m.id] || m.title)
  return (
    <li className="w-[15.5rem] shrink-0 md:w-[17rem]" style={{ transform: open ? 'translateY(-10px) rotate(0deg)' : `rotate(${tilt}deg)`, transition: 'transform 400ms' }}>
      <button type="button" onClick={onOpen} aria-expanded={open} className="block w-full overflow-hidden rounded-3xl bg-white text-left shadow-xl ring-1 ring-black/5 focus-visible:outline focus-visible:outline-4 focus-visible:outline-[var(--eat-sun)]">
        <div className="relative h-44 bg-[var(--eat-linen)]">
          {photo && <img src={photo.url} alt="" loading="lazy" className="h-full w-full object-cover" />}
          <span className="eat-wide absolute left-3 top-3 rounded-full bg-[var(--eat-sun)] px-2.5 py-1 text-[10px] uppercase text-[var(--eat-night)]">{m.day}</span>
        </div>
        <div className="flex items-center gap-2 p-3.5">
          <span className="min-w-0 flex-1 font-bold leading-snug text-[var(--eat-ink)]">{m.title}</span>
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${open ? 'bg-[var(--eat-crimson)] text-white' : 'bg-[var(--eat-cream)] text-[var(--eat-deep)]'}`}><ArrowUpRight size={17} aria-hidden /></span>
        </div>
      </button>
    </li>
  )
}

function Moods({ restaurants, onMenu }) {
  const list = useMemo(() => moods(restaurants), [restaurants])
  const [openId, setOpenId] = useState(null)
  if (!list.length) return null
  const openMood = list.find((m) => m.id === openId)
  const tilts = [-3, 2, -1.5, 3, -2.5, 1.5, -1]
  return (
    <section aria-labelledby="eat-moods-h" data-testid="eat-moods" className="overflow-hidden rounded-[2rem] bg-[var(--eat-crimson)] py-9 text-white md:rounded-[2.5rem] md:py-12">
      <div className="px-5 md:px-10">
        <Eyebrow light>From what the menus list</Eyebrow>
        <h2 id="eat-moods-h" className="eat-wide mt-2 text-3xl uppercase md:text-5xl">Every meal has a mood.</h2>
      </div>
      <div className="eat-marquee-wrap mt-7" data-paused={openId ? 'true' : 'false'}>
        <ul className="eat-marquee flex w-max gap-5 px-5 py-4" aria-label="Moods">
          {[...list, ...list].map((m, i) => (
            <MoodCard key={`${m.id}-${i}`} m={m} tilt={tilts[i % tilts.length]} open={openId === m.id} onOpen={() => setOpenId(openId === m.id ? null : m.id)} />
          ))}
        </ul>
      </div>
      {openMood && (
        <div className="mx-5 mt-4 rounded-3xl bg-white p-5 text-[var(--eat-ink)] md:mx-10" data-testid="eat-mood-panel">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--eat-crimson)]">{openMood.day}</p>
              <p className="eat-wide text-xl uppercase">{openMood.title}</p>
              <p className="text-sm text-slate-600">{openMood.restaurants.length} restaurants, picked from their menus and listed cuisines.</p>
            </div>
            <button type="button" onClick={() => setOpenId(null)} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full bg-[var(--eat-cream)]"><X size={18} aria-hidden /></button>
          </div>
          <ul className="mt-3 flex flex-wrap gap-2">
            {openMood.restaurants.slice(0, 12).map((r) => (
              <li key={r.id}><button type="button" onClick={() => onMenu(r.id)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--eat-cream)] px-3.5 text-sm font-semibold text-[var(--eat-deep)] hover:bg-[var(--eat-linen)]"><BookOpen size={14} aria-hidden /> {r.name}</button></li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/* =============================== 6. One dish, every price =============================== */

function DishReel({ restaurants, cityName, onMenu, onOrder }) {
  const [q, setQ] = useState('biryani')
  const res = useMemo(() => dishOffers(restaurants, q), [restaurants, q])
  const reel = useRef(null)
  const [pos, setPos] = useState({ q, at: 0 })
  const at = pos.q === q ? pos.at : 0
  const setAt = (n) => setPos({ q, at: n })
  const ideas = ['biryani', 'fried rice', 'gobi', 'paneer', 'roll', 'waffle', 'chai', 'dosa']
  const onScroll = () => {
    const el = reel.current
    if (!el) return
    const card = el.firstElementChild?.getBoundingClientRect().width || 1
    setAt(Math.min(res.offers.length - 1, Math.round(el.scrollLeft / (card + 16))))
  }
  useEffect(() => { reel.current?.scrollTo?.({ left: 0 }) }, [q])
  return (
    <section aria-labelledby="eat-reel-h" data-testid="eat-reel" className="rounded-[2rem] bg-white px-5 py-8 ring-1 ring-[var(--eat-linen)] md:px-10 md:py-12">
      <Eyebrow>Same dish, every price</Eyebrow>
      <h2 id="eat-reel-h" className="eat-wide mt-2 text-3xl uppercase text-[var(--eat-deep)] md:text-5xl">One dish, {cityName} menus</h2>
      <label className="relative mt-5 block max-w-md">
        <span className="sr-only">Dish to compare</span>
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--eat-crimson)]" aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a dish, e.g. biryani" className="min-h-12 w-full rounded-full border-2 border-[var(--eat-linen)] bg-[var(--eat-cream)]/40 pl-11 pr-4 text-base font-semibold" />
      </label>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {ideas.map((i) => <button key={i} type="button" onClick={() => setQ(i)} className={`min-h-9 rounded-full px-3 text-sm font-semibold ${q === i ? 'bg-[var(--eat-crimson)] text-white' : 'bg-[var(--eat-cream)] text-[var(--eat-deep)]'}`}>{i}</button>)}
      </div>
      <p className="mt-4 text-sm font-semibold text-[var(--eat-deep)]" role="status" data-testid="eat-reel-summary">
        {!q.trim() ? 'Type a dish to compare.'
          : !res.count ? `No ${cityName} menu here lists “${q.trim()}”.`
            : res.typical != null ? `${res.count} menus list it. Typical price ${rupees(res.typical)}.`
              : `${res.count} menu${res.count > 1 ? 's' : ''} list it. Fewer than ${MIN_FOR_TYPICAL}, so no typical price.`}
      </p>
      {res.count > 0 && (
        <>
          <ol ref={reel} onScroll={onScroll} className="eat-reel mt-4 flex gap-4 overflow-x-auto pb-2" aria-label={`Restaurants serving ${q}`}>
            {res.offers.map((o, i) => (
              <li key={o.restaurant.id} className="w-[15rem] shrink-0 rounded-3xl bg-[var(--eat-night)] p-5 text-white md:w-[17rem]">
                <p className="eat-poster text-6xl text-[var(--eat-sun)]">{String(i + 1).padStart(2, '0')}</p>
                <p className="mt-3 flex items-center gap-1.5 font-semibold"><VegMark veg={o.dish.veg} />{o.dish.name}</p>
                <p className="eat-wide mt-1 text-3xl tabular-nums">{rupees(o.dish.price)}</p>
                <p className="mt-2 text-sm text-white/80">{o.restaurant.name}{o.restaurant.area ? `, ${o.restaurant.area}` : ''}</p>
                <button type="button" onClick={() => onMenu(o.restaurant.id)} className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/10 px-4 text-sm font-bold ring-1 ring-white/30 hover:bg-white/20"><BookOpen size={15} aria-hidden /> Menu</button>
                {onOrder && <button type="button" onClick={() => onOrder(o.restaurant.id, o.dish)} data-testid="reel-order" className="ml-2 mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--eat-sun)] px-4 text-sm font-bold text-[var(--eat-night)]"><ShoppingBag size={16} aria-hidden /> Order</button>}
              </li>
            ))}
          </ol>
          <div className="mt-3 flex items-center gap-3" aria-hidden>
            <span className="eat-wide text-sm tabular-nums text-[var(--eat-deep)]">{String(at + 1).padStart(2, '0')} / {String(res.count).padStart(2, '0')}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--eat-linen)]"><span className="block h-full rounded-full bg-[var(--eat-crimson)] transition-all" style={{ width: `${((at + 1) / res.count) * 100}%` }} /></span>
          </div>
        </>
      )}
    </section>
  )
}


/* =============================== Famous foods of the place =============================== */

/** Dishes the place is known for, each with its public source, and where it shows up on the menus here. */
function FamousFoods({ regionId, cityName, diet, restaurants, onMenu, onOrder }) {
  const foods = famousFoodsFor(regionId, diet)
  const any = famousFoodsFor(regionId).length
  if (!any) return null
  return (
    <section aria-labelledby="eat-famous-h" data-testid="eat-famous" className="rounded-[2rem] bg-[var(--eat-sun)] px-5 py-8 text-[var(--eat-night)] md:px-10 md:py-12">
      <Eyebrow>Known for</Eyebrow>
      <h2 id="eat-famous-h" className="eat-wide mt-2 text-3xl uppercase text-[var(--eat-deep)] md:text-5xl">Famous foods of {cityName}</h2>
      {!foods.length ? (
        <p className="mt-4 text-sm font-semibold" role="status" data-testid="eat-famous-none">No {diet === 'veg' ? 'veg' : 'non-veg'} famous foods listed for {cityName}. Pick All to see them.</p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {foods.map((f, i) => {
            const m = onMenus(f, restaurants)
            return (
              <li key={f.name} data-testid="eat-famous-card" className="flex flex-col rounded-3xl bg-white p-5 shadow-lg ring-1 ring-black/5">
                <p className="eat-poster text-4xl text-[var(--eat-crimson)]">{String(i + 1).padStart(2, '0')}</p>
                <p className="mt-2 flex items-center gap-2 text-lg font-bold text-[var(--eat-deep)]"><VegMark veg={f.veg} />{f.name}</p>
                <p className="mt-1 text-sm leading-snug text-slate-700">{f.why}</p>
                <p className="mt-3 text-sm font-semibold text-[var(--eat-deep)]" data-testid="eat-famous-menus">
                  {!restaurants.length ? 'On menus here: Not known'
                    : !m.count ? 'Not on the menus we have'
                      : `On ${m.count} menu${m.count > 1 ? 's' : ''} here${m.best ? `, from ${rupees(m.best.price)}` : ''}`}
                </p>
                {m.best && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => onMenu(m.best.restaurant.id)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--eat-cream)] px-4 text-sm font-bold text-[var(--eat-deep)]"><BookOpen size={15} aria-hidden /> {m.best.restaurant.name}</button>
                    {onOrder && <button type="button" onClick={() => onOrder(m.best.restaurant.id, m.best.restaurant.dishes.find((d) => d.name === m.best.dish))} data-testid="famous-order" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--eat-crimson)] px-4 text-sm font-bold text-white"><ShoppingBag size={15} aria-hidden /> Order</button>}
                  </div>
                )}
                <a href={f.source.url} target="_blank" rel="noopener noreferrer" className="mt-auto pt-3 text-[11px] text-slate-500 underline">Source: {f.source.label}</a>
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-5 text-[11px] text-[var(--eat-night)]/70">From public sources, checked {shortDate(FAMOUS_FOODS_CHECKED) || FAMOUS_FOODS_CHECKED}. Not checked by our team.</p>
    </section>
  )
}

/* =============================== Food spots (no menus) =============================== */

const SPOT_LISTS = [{ id: 'all', label: 'All' }, { id: 'top', label: 'Top picks' }, { id: 'budget', label: 'Budget' }, { id: 'must_try', label: 'Must try' }]
const KIND = { restaurant: 'Restaurant', cafe: 'Café', bakery: 'Bakery', chocolates: 'Chocolates' }

function SpotCard({ s, i }) {
  const photo = useDishPhoto(s.dish)
  return (
    <li className="flex flex-col overflow-hidden rounded-3xl bg-white text-[var(--eat-ink)] shadow-xl ring-1 ring-black/5" data-testid="eat-spot">
      <div className="relative h-36 bg-[var(--eat-linen)]">
        {photo && <img src={photo.url} alt="" loading="lazy" className="h-full w-full object-cover" />}
        <span className="eat-poster absolute bottom-2 right-3 text-5xl text-white/90 drop-shadow">{String(i + 1).padStart(2, '0')}</span>
        <span className="eat-wide absolute left-3 top-3 rounded-full bg-[var(--eat-sun)] px-2.5 py-1 text-[10px] uppercase text-[var(--eat-night)]">{KIND[s.kind] || 'Food'}</span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="eat-poster text-2xl text-[var(--eat-deep)]">{s.name}</p>
        <p className="mt-1 text-sm leading-snug text-slate-700">{s.known_for}</p>
        <p className="mt-2 flex items-start gap-1.5 text-sm text-slate-600"><MapPin size={15} className="mt-0.5 shrink-0 text-[var(--eat-crimson)]" aria-hidden />{s.address || s.area || 'Address not known'}</p>
        <p className={`eat-wide mt-2 text-base ${s.price || s.from || s.for_two ? 'text-[var(--eat-crimson)]' : 'text-slate-500'}`}>{spotPrice(s)}</p>
        {s.checked?.length ? (
          <p className="mt-auto pt-3 text-[11px] leading-snug text-emerald-800">
            <BadgeCheck size={13} className="mr-1 inline" aria-hidden />Checked: {s.checked_note}. {s.checked.map((c, k) => (
              <a key={c.url} href={c.url} target="_blank" rel="noopener noreferrer" className="underline">{c.label}{k < s.checked.length - 1 ? ', ' : ''}</a>
            ))}
          </p>
        ) : <p className="mt-auto pt-3 text-[11px] text-slate-500">From our team&apos;s list</p>}
      </div>
    </li>
  )
}

function FoodSpots({ data, cityName }) {
  const [list, setList] = useState('all')
  const shown = data.spots.filter((s) => list === 'all' || s.list === list)
  return (
    <section aria-labelledby="eat-spots-h" data-testid="eat-spots" className="rounded-[2rem] bg-[radial-gradient(circle_at_85%_10%,#6f8fa3,var(--eat-crimson)_40%,var(--eat-deep))] px-5 py-8 text-white md:rounded-[2.5rem] md:px-10 md:py-12">
      <Eyebrow light>Where to eat in {cityName}</Eyebrow>
      <h2 id="eat-spots-h" className="eat-wide mt-2 text-3xl uppercase md:text-5xl">Food spots</h2>
      <p className="mt-2 max-w-2xl text-sm text-white/80">Known dishes and usual prices. Full menus aren’t available yet.</p>
      <div role="radiogroup" aria-label="Show" className="mt-5 flex flex-wrap gap-1.5">
        {SPOT_LISTS.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={list === l.id} onClick={() => setList(l.id)}
            className={`min-h-10 rounded-full px-4 text-sm font-bold ${list === l.id ? 'bg-[var(--eat-sun)] text-[var(--eat-night)]' : 'bg-white/10 text-white ring-1 ring-white/30 hover:bg-white/20'}`}>{l.label}</button>
        ))}
      </div>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((s, i) => <SpotCard key={s.id} s={s} i={i} />)}
      </ul>
      <p className="mt-5 text-[11px] text-white/60">Source: {data.source_label}; checked spots name their public source.</p>
    </section>
  )
}

/** Every bundled dish photo with its author and licence, as CC BY and CC BY-SA require. */
function PhotoCredits() {
  const list = dishCredits()
  if (!list.length) return null
  return (
    <details data-testid="eat-photo-credits">
      <summary className="cursor-pointer text-xs text-white/60"><span className="font-semibold text-[var(--eat-sun)]">Photo credits</span>, dish photos are examples, not the restaurant&apos;s food</summary>
      <ul className="mt-2 grid gap-1 text-xs text-white/75 sm:grid-cols-2">
        {list.map((c) => (
          <li key={c.kind} className="min-w-0 break-words">
            <a href={c.source_url} target="_blank" rel="noopener noreferrer" className="underline">{c.file}</a>
            {', '}{c.author}{', '}
            {c.licence_url ? <a href={c.licence_url} target="_blank" rel="noopener noreferrer" className="underline">{c.licence}</a> : c.licence}
          </li>
        ))}
      </ul>
    </details>
  )
}

/* =============================== Screen =============================== */

export default function EatGuide() {
  const region = useRegion()
  const { setActiveTab, announce } = useApp()
  const [state, setState] = useState({ loading: true })
  const [bookId, setBookId] = useState(null)
  const [tableId, setTableId] = useState(null)
  const [order, setOrder] = useState({})

  useEffect(() => {
    let alive = true
    setState({ loading: true })
    getEatGuide(region?.id).then((g) => { if (alive) setState({ loading: false, ...g }) })
    return () => { alive = false }
  }, [region?.id])

  const allRestaurants = useMemo(() => state.restaurants || [], [state.restaurants])
  // Veg / Non-veg: from each restaurant's own menu (every dish veg → Veg; any non-veg dish → Non-veg).
  const [diet, setDiet] = useState(() => { try { return sessionStorage.getItem('yp:eat-diet') || 'all' } catch { return 'all' } })
  const pickDiet = (d) => {
    setDiet(d)
    try { sessionStorage.setItem('yp:eat-diet', d) } catch { /* private mode */ }
    const keep = (id) => d === 'all' || dietOf(allRestaurants.find((r) => r.id === id)) === d
    if (tableId && !keep(tableId)) { setTableId(null); setOrder({}) }
    if (bookId && !keep(bookId)) setBookId(null)
  }
  const dietCount = useMemo(() => ({ all: allRestaurants.length, veg: allRestaurants.filter((r) => dietOf(r) === 'veg').length, nonveg: allRestaurants.filter((r) => dietOf(r) === 'nonveg').length }), [allRestaurants])
  const filtered = useMemo(() => (diet === 'all' ? allRestaurants : allRestaurants.filter((r) => dietOf(r) === diet)), [allRestaurants, diet])
  const restaurants = filtered.length ? filtered : allRestaurants
  const picks = useMemo(() => signatureDishes(restaurants, 8), [restaurants])
  const cityName = region?.name || 'Puducherry'
  const spots = foodSpotsFor(region?.id)

  const scrollTo = (id) => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }))
  const openMenu = (id) => { setBookId(id); scrollTo('eat-book') }
  const [orderReq, setOrderReq] = useState(null)
  const openOrder = FEATURES.orderApps ? (rid, dish) => {
    const r = restaurants.find((x) => x.id === rid)
    if (r) setOrderReq({ r, order: dish ? { [dish.name]: { dish, qty: 1, at: Date.now() } } : {} })
  } : null
  const addToTable = (id, dish) => {
    const same = id === (tableId || restaurants[0]?.id)
    setTableId(id)
    setOrder((o) => {
      const base = same ? o : {}
      return { ...base, [dish.name]: { dish, qty: (base[dish.name]?.qty || 0) + 1, at: base[dish.name]?.at ?? Date.now() } }
    })
    announce?.(`${dish.name} added to your table`)
    scrollTo('eat-table')
  }

  if (state.loading) {
    return <div className="eat grid min-h-[50vh] place-items-center" role="status"><span className="inline-flex items-center gap-2 font-semibold text-[var(--eat-deep)]"><Loader2 className="animate-spin" size={20} aria-hidden /> Loading menus</span></div>
  }

  if (!allRestaurants.length && spots) {
    return (
      <div className="eat mx-auto max-w-6xl space-y-6 pb-28 md:space-y-8 lg:pb-8" data-testid="eat-guide">
        <h1 className="sr-only">Eat in {cityName}: food spots</h1>
        <FamousFoods regionId={region?.id} cityName={cityName} diet="all" restaurants={[]} onMenu={() => {}} onOrder={null} />
        <FoodSpots data={spots} cityName={cityName} />
        <p className="rounded-3xl bg-white p-5 text-sm text-[var(--eat-deep)] ring-1 ring-[var(--eat-linen)]" data-testid="eat-no-menus">
          Menus with dish prices for {cityName}: Not known yet. We only build the menu book and “Set your own table” from real menus.
        </p>
      </div>
    )
  }

  if (!allRestaurants.length) {
    return (
      <div className="eat mx-auto max-w-2xl pb-28 lg:pb-0" data-testid="eat-empty">
        <section className="rounded-[2rem] bg-[var(--eat-crimson)] p-7 text-white md:p-10">
          <Eyebrow light>Eat in {cityName}</Eyebrow>
          <h1 className="eat-wide mt-2 text-3xl uppercase md:text-4xl">Menus not loaded yet</h1>
          <p className="mt-3 text-white/85">
            {state.status === 'unavailable'
              ? `We couldn't reach the restaurant source (${state.source_label}) for ${cityName} just now. We only show restaurants whose menus we can read, so nothing is shown instead.`
              : `No ${cityName} restaurant in our source has a menu with prices yet. Restaurants without menus are left out.`}
          </p>
          <p className="mt-3 text-sm text-white/70">Menu prices: Not known.</p>
          {region?.id !== 'puducherry' && (
            <button type="button" onClick={() => setRegion('puducherry')} className="mt-6 inline-flex min-h-12 items-center rounded-full bg-[var(--eat-sun)] px-5 font-bold text-[var(--eat-night)]">See Puducherry menus</button>
          )}
        </section>
        <div className="mt-6"><FamousFoods regionId={region?.id} cityName={cityName} diet="all" restaurants={[]} onMenu={() => {}} onOrder={null} /></div>
      </div>
    )
  }

  return (
    <div className="eat mx-auto max-w-6xl space-y-6 pb-28 md:space-y-8 lg:pb-8" data-testid="eat-guide">
      <h1 className="sr-only">Eat in {cityName}: restaurants and menus</h1>
      {state.saved_copy && (
        <p className="rounded-2xl bg-[var(--eat-linen)] px-4 py-2.5 text-sm text-[var(--eat-deep)]" data-testid="eat-saved-copy">
          Saved copy of {cityName} menus from IndiaRestros{shortDate(state.as_of) ? `, ${shortDate(state.as_of)}` : ''}: the live source couldn't be reached. Prices may have changed.
        </p>
      )}
      <DietSwitch diet={diet} onPick={pickDiet} count={dietCount} empty={!filtered.length} />
      {picks.length >= 3 && <SpinningTable picks={picks} cityName={cityName} count={restaurants.length} onOpenMenu={openMenu} onAddToTable={addToTable} onOrder={openOrder} />}
      <FamousFoods regionId={region?.id || 'puducherry'} cityName={cityName} diet={diet} restaurants={restaurants} onMenu={openMenu} onOrder={openOrder} />
      <SetYourTable restaurants={restaurants} tableId={tableId || restaurants[0].id} setTableId={setTableId} order={order} setOrder={setOrder} goPrice={() => setActiveTab('price')} regionId={region?.id} cityName={cityName} />
      {FEATURES.swiggy && <SwiggyOrder />}
      <DiningStrips restaurants={restaurants} cityName={cityName} onMenu={openMenu} onOrder={openOrder} />
      {spots && <FoodSpots data={spots} cityName={cityName} />}
      <MenuBook restaurants={restaurants} bookId={bookId || restaurants[0].id} setBookId={setBookId} onOrder={openOrder} />
      <Moods restaurants={restaurants} onMenu={openMenu} />
      <DishReel restaurants={restaurants} cityName={cityName} onMenu={openMenu} onOrder={openOrder} />
      {/* Photo licences (CC BY / BY-SA) require the authors to be credited, so this small list stays. */}
      <footer className="rounded-2xl bg-[var(--eat-night)] px-5 py-2.5 text-sm text-white/80">
        <PhotoCredits />
      </footer>
      {orderReq && <OrderSheet restaurant={orderReq.r} order={orderReq.order} regionId={region?.id} cityName={cityName} onClose={() => setOrderReq(null)} />}
    </div>
  )
}
