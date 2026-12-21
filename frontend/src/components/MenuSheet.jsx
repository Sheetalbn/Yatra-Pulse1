// A restaurant's menu: its listed dishes with price, veg / non-veg mark and a photo of a similar dish.
// Data: src/data/restaurantMenus.js (the team's public-menu file). Photos: Wikimedia Commons, free
// licence, credited on each dish; they show the kind of dish, not this restaurant's plate.
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { X, UtensilsCrossed, Search, Flag } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { menuFor } from '../api/team.js'
import { MENUS_SOURCE } from '../data/restaurantMenus.js'
import { useDishPhoto } from '../api/photos.js'
import { inr, AddressLine } from './ui.jsx'
import { enqueue } from '../state/outbox.js'

/** Small button that opens the menu, shown wherever a restaurant with a menu appears. */
export function MenuButton({ restaurant, className = '' }) {
  const [open, setOpen] = useState(false)
  const menu = menuFor(restaurant?.backend_place_id || restaurant?.id)
  if (!menu) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-800 px-3.5 text-sm font-bold text-gold-100 hover:bg-brand-900 ${className}`}>
        <UtensilsCrossed size={15} aria-hidden /> See menu · {menu.dishes.length} dishes
      </button>
      {open && <MenuSheet menu={menu} onClose={() => setOpen(false)} />}
    </>
  )
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'veg', label: 'Veg' },
  { id: 'nonveg', label: 'Non-veg' },
]

export default function MenuSheet({ menu, onClose }) {
  const closeRef = useRef(null)
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const hasVegInfo = menu.dishes.some((d) => typeof d.veg === 'boolean')
  const dishes = useMemo(() => menu.dishes
    .filter((d) => filter === 'all' || (filter === 'veg' ? d.veg === true : d.veg === false))
    .filter((d) => !q.trim() || d.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.price - b.price), [menu, filter, q])
  const prices = menu.dishes.map((d) => d.price)

  return createPortal(
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={`${menu.name} menu`}>
      <motion.div className="absolute inset-0 bg-slate-900/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={onClose} />
      <motion.div
        className="card-surface absolute inset-x-0 bottom-0 flex max-h-[90vh] flex-col rounded-t-3xl bg-white shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[480px] md:rounded-none md:rounded-l-3xl"
        initial={{ y: '100%' }} animate={{ y: 0 }} transition={{ type: 'spring', damping: 30, stiffness: 300 }}
      >
        <header className="border-b border-slate-100 p-5 pb-3">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-gold-700">Menu</p>
              <h2 className="font-serif text-2xl font-bold leading-tight text-brand-900">{menu.name}</h2>
              <AddressLine place={{ address: menu.address, address_verified: true }} className="mt-1" />
              <p className="mt-1 text-sm text-slate-600">
                {menu.cuisines.slice(0, 3).join(', ')}{menu.cost_for_two ? ` · about ${inr(menu.cost_for_two)} for two` : ''}
                {prices.length ? ` · dishes ${inr(Math.min(...prices))} to ${inr(Math.max(...prices))}` : ''}
              </p>
            </div>
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close menu" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200">
              <X size={22} aria-hidden />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {hasVegInfo && (
              <div role="radiogroup" aria-label="Show dishes" className="flex gap-1">
                {FILTERS.map((f) => (
                  <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} onClick={() => setFilter(f.id)}
                    className={`min-h-9 rounded-full px-3 text-xs font-semibold ring-1 ${filter === f.id ? 'bg-brand-800 text-gold-100 ring-brand-800' : 'bg-ivory text-brand-800 ring-gold-200'}`}>
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            <label className="relative ml-auto min-w-0 flex-1 sm:max-w-[200px]">
              <span className="sr-only">Search dishes</span>
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dishes" className="min-h-9 w-full rounded-full border border-slate-300 bg-white pl-8 pr-3 text-base sm:text-sm" />
            </label>
          </div>
        </header>

        <ul aria-label="Dishes" className="flex-1 divide-y divide-slate-100 overflow-y-auto px-5">
          {dishes.map((d) => <DishRow key={d.name} dish={d} menu={menu} />)}
          {!dishes.length && <li className="py-8 text-center text-sm text-slate-500">No dishes match.</li>}
        </ul>

        <MenuProblem menu={menu} />
        <footer className="border-t border-slate-100 px-5 py-3 text-[11px] leading-snug text-slate-500">
          Prices: {MENUS_SOURCE}. Dine-in prices and what&apos;s available can differ.
          Photos show a similar dish from Wikimedia Commons, not this restaurant&apos;s food.
          {menu.source_url && <> <a href={menu.source_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">Full menu online</a></>}
        </footer>
      </motion.div>
    </div>,
    document.body,
  )
}

function DishRow({ dish, menu }) {
  const photo = useDishPhoto(dish.name)
  const { openReport } = useApp()
  const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-2xl bg-gold-100 ring-1 ring-gold-200">
        {photo ? (
          <img src={photo.url} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <span className="grid h-full w-full place-items-center text-gold-600" aria-hidden><UtensilsCrossed size={24} /></span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex items-start gap-1.5 font-semibold leading-snug text-slate-900">
          {typeof dish.veg === 'boolean' && <VegMark veg={dish.veg} />}
          <span>{dish.name}</span>
        </p>
        {dish.category && <p className="text-xs text-slate-500">{dish.category}</p>}
        {photo?.credit && (
          <p className="mt-0.5 truncate text-[10px] text-slate-400">
            Similar dish · <a href={photo.link} target="_blank" rel="noopener noreferrer" className="underline">{photo.credit}</a>
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <p className="text-base font-bold text-brand-900">{inr(dish.price)}</p>
        <button type="button" aria-label={`Report wrong price or menu data for ${dish.name}`}
          onClick={() => openReport({ target_type: 'price', target_id: `menu-${slug(menu.id || menu.name)}-${slug(dish.name)}`, name: `${dish.name} at ${menu.name}`, issue: 'wrong_price' })}
          className="-mr-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">
          <Flag size={12} aria-hidden /> Wrong?
        </button>
      </div>
    </li>
  )
}

/** India's food-label mark: green square-dot = veg, brown triangle = non-veg. */
function VegMark({ veg }) {
  return (
    <span role="img" aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}
      className={`mt-1 grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[3px] border-[1.5px] ${veg ? 'border-emerald-600' : 'border-[#8b3a1a]'}`}>
      {veg ? <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" /> : <span className="h-0 w-0 border-x-[3.5px] border-b-[6px] border-x-transparent border-b-[#8b3a1a]" />}
    </span>
  )
}

const MENU_ISSUES = [
  ['menu_outdated', 'Prices or dishes are out of date'],
  ['wrong_price', 'A price is wrong'],
  ['not_on_menu', 'A dish is not served here'],
  ['wrong_name', 'A dish name is wrong'],
  ['other', 'Something else'],
]

/** "This menu is wrong" from a traveller or the restaurant itself (plan §5.3). Reviewed before any change. */
function MenuProblem({ menu }) {
  const [open, setOpen] = useState(false)
  const [issue, setIssue] = useState('menu_outdated')
  const [item, setItem] = useState('')
  const [price, setPrice] = useState('')
  const [note, setNote] = useState('')
  const [business, setBusiness] = useState(false)
  const [done, setDone] = useState('')
  const placeId = menu.place_id || menu.backend_place_id || menu.id || menu.name
  const send = (e) => {
    e.preventDefault()
    const id = globalThis.crypto?.randomUUID ? crypto.randomUUID() : `fix-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    const body = { id, issue, item_name: item.trim() || null, correct_price_inr: Number(price) > 0 ? Number(price) : null, note: note.trim().slice(0, 280), reporter_role: business ? 'business' : 'traveller' }
    enqueue({ id, path: `/api/menus/${encodeURIComponent(placeId)}/corrections`, body, label: `Menu problem: ${menu.name}` })
    setOpen(false)
    setDone('Thanks. Our team checks it before anything changes. Saved on this device if you are offline.')
  }
  return (
    <div className="border-t border-slate-100 px-5 py-2 text-sm" data-testid="menu-problem">
      {!open ? (
        <button type="button" onClick={() => { setOpen(true); setDone('') }} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand-800 underline">
          <Flag size={14} aria-hidden /> Report a problem with this menu
        </button>
      ) : (
        <form onSubmit={send} className="space-y-2 py-1" aria-label={`Report a problem with the ${menu.name} menu`}>
          <label className="block font-semibold text-slate-800">What is wrong?
            <select value={issue} onChange={(e) => setIssue(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base">
              {MENU_ISSUES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {issue !== 'menu_outdated' && issue !== 'other' && (
            <label className="block font-semibold text-slate-800">Dish
              <input value={item} maxLength={120} onChange={(e) => setItem(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-base" />
            </label>
          )}
          {issue === 'wrong_price' && (
            <label className="block font-semibold text-slate-800">Correct price (₹)
              <input type="number" min="1" max="100000" value={price} onChange={(e) => setPrice(e.target.value)} className="mt-1 min-h-11 w-32 rounded-xl border border-slate-300 px-3 text-base" />
            </label>
          )}
          <label className="block font-semibold text-slate-800">Note <span className="font-normal text-slate-500">(optional)</span>
            <input value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 text-base" />
          </label>
          <label className="flex min-h-11 items-center gap-2 text-slate-800">
            <input type="checkbox" checked={business} onChange={(e) => setBusiness(e.target.checked)} className="h-5 w-5 accent-[#0f3d33]" /> I run this restaurant
          </label>
          <div className="flex gap-2">
            <button type="submit" className="min-h-11 rounded-xl bg-brand-800 px-4 font-bold text-gold-100">Send</button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-xl px-4 font-semibold text-slate-700 ring-1 ring-slate-300">Cancel</button>
          </div>
        </form>
      )}
      {done && <p role="status" className="py-1 font-semibold text-brand-700">{done}</p>}
    </div>
  )
}
