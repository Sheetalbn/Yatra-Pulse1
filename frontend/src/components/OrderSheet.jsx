// "Order" from the Eat guide (flag VITE_FEATURE_ORDER_APPS): from the table, a restaurant or a single dish.
// 1. How: Delivery / Takeaway / Dine-in.  2. Where: Swiggy inside Yatra Pulse (flag VITE_FEATURE_SWIGGY, the only
// app with an official ordering route), then the apps this restaurant is listed on, then every other app with what
// we know about it (works in this city / only serves other places / Not known).  3. For a listed app: the same
// restaurant and dishes, then continue to the app to pay. Yatra Pulse takes no payment and sends nothing to other apps.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { X, Bike, ShoppingBag, UtensilsCrossed, ArrowUpRight, Copy, Check, ChevronLeft, Sparkles } from 'lucide-react'
import { tableTicket } from '../eat/eatModel.js'
import { orderModes, appsFor, orderText } from '../eat/orderApps.js'
import { appsForRestaurant, deliveryOffered } from '../eat/deliveryApps.js'
import { FEATURES } from '../config/env.js'

const MODE_ICON = { delivery: Bike, takeaway: ShoppingBag, dine_in: UtensilsCrossed }
const rupees = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`

export default function OrderSheet({ restaurant: r, order = {}, onClose, regionId = 'puducherry', cityName = 'this city' }) {
  const [mode, setMode] = useState(null)
  const [app, setApp] = useState(null)
  const [copied, setCopied] = useState(false)
  const closeRef = useRef(null)
  const ticket = tableTicket(order)
  const modes = orderModes(r)
  const apps = mode ? appsFor(r, mode) : []
  const groups = appsForRestaurant(r, regionId)
  const delivery = deliveryOffered(r)
  const firstDish = ticket.lines[0]?.dish.name
  const step = !mode ? 1 : !app ? 2 : 3
  const modeLabel = modes.find((m) => m.id === mode)?.label

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const copy = async () => {
    try { await navigator.clipboard.writeText(orderText(r, order, mode)); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* clipboard blocked: the list is on screen */ }
  }
  const back = () => (app ? setApp(null) : setMode(null))

  return createPortal(
    <div className="fixed inset-0 z-[85]" role="dialog" aria-modal="true" aria-labelledby="order-h" data-testid="order-sheet">
      <motion.div className="absolute inset-0 bg-[#041611]/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={onClose} />
      <motion.div
        className="absolute inset-x-0 bottom-0 flex max-h-[92vh] flex-col rounded-t-3xl bg-[var(--eat-cream,#FAF8F2)] text-[var(--eat-ink,#15231F)] shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[460px] md:rounded-none md:rounded-l-3xl"
        initial={{ y: '100%' }} animate={{ y: 0 }} transition={{ type: 'spring', damping: 30, stiffness: 300 }}
      >
        <header className="flex items-start gap-2 border-b border-black/10 p-5 pb-3">
          {step > 1 && (
            <button type="button" onClick={back} aria-label="Back" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-black/5"><ChevronLeft size={20} aria-hidden /></button>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#147D70]">Step {step} of 3</p>
            <h2 id="order-h" className="mt-1 text-xl font-bold">
              {step === 1 ? 'How do you want it?' : step === 2 ? 'Where do you want to order?' : `Order on ${app.label}`}
            </h2>
            <p className="truncate text-sm text-black/60">{r.name}{modeLabel ? ` · ${modeLabel}` : ''}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-black/5"><X size={20} aria-hidden /></button>
        </header>

        <div className="flex-1 overflow-y-auto p-5">
          {step === 1 && (
            <ul className="grid gap-3">
              {modes.map((m) => {
                const Icon = MODE_ICON[m.id]
                return (
                  <li key={m.id}>
                    <button type="button" onClick={() => setMode(m.id)} disabled={m.offered === false}
                      className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-white p-4 text-left ring-1 ring-black/10 transition hover:ring-[#147D70] disabled:cursor-not-allowed disabled:opacity-50">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#0F3D33] text-[#F3C75F]"><Icon size={20} aria-hidden /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{m.label}</span>
                        <span className="block text-sm text-black/60">{m.offered === false ? 'Not offered by this restaurant' : m.hint}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {step === 2 && mode === 'delivery' && (
            <p className="mb-3 text-sm text-black/70" data-testid="order-delivery-status">
              Delivery from {r.name}: <strong>{delivery === true ? 'Offered' : delivery === false ? 'Not offered' : 'Not known'}</strong>
              {delivery != null && <span className="text-black/50"> (its listing)</span>}
            </p>
          )}
          {step === 2 && FEATURES.swiggy && mode === 'delivery' && (
            <button type="button" data-testid="order-in-app"
              onClick={() => { window.dispatchEvent(new CustomEvent('yp:swiggy-search', { detail: { query: firstDish ? `${firstDish} ${r.name}` : r.name } })); onClose() }}
              className="mb-4 flex min-h-16 w-full items-center gap-3 rounded-2xl bg-[#0F3D33] p-4 text-left text-[#F3C75F]">
              <Sparkles size={20} className="shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">Order here with Swiggy</span>
                <span className="block text-sm text-white/80">Swiggy&apos;s live menu and price. You confirm before anything is ordered.</span>
              </span>
            </button>
          )}
          {step === 2 && (
            <>
              <h3 className="text-xs font-bold uppercase tracking-wide text-black/55">{apps.length ? `${r.name} is on` : 'Restaurant pages'}</h3>
              {apps.length ? (
                <ul className="mt-2 grid gap-2" data-testid="order-listed">
                  {apps.map((a) => (
                    <li key={a.id}>
                      <button type="button" onClick={() => setApp(a)}
                        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-white p-4 text-left ring-1 ring-black/10 transition hover:ring-[#147D70]">
                        <span className="text-lg font-bold">{a.label}</span>
                        <span className="text-sm text-emerald-800">Its page · open</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 rounded-2xl bg-white p-4 text-sm ring-1 ring-black/10">No app page known for this restaurant yet.</p>
              )}
              {mode === 'delivery' && groups.inArea.filter((x) => !apps.some((a) => a.id === x.app.id)).length > 0 && (
                <>
                  <h3 className="mt-5 text-xs font-bold uppercase tracking-wide text-black/55">Also delivering in {cityName}</h3>
                  <ul className="mt-2 grid gap-2" data-testid="order-in-area">
                    {groups.inArea.filter((x) => !apps.some((a) => a.id === x.app.id)).map((x) => (
                      <AppRow key={x.app.id} x={x} line={`Not known if ${r.name} is on it`} />
                    ))}
                  </ul>
                </>
              )}
              {mode === 'delivery' && (
                <details className="mt-5" data-testid="order-more-apps">
                  <summary className="cursor-pointer text-sm font-bold text-[#147D70]">More apps ({groups.other.length})</summary>
                  <ul className="mt-2 grid gap-2">
                    {groups.other.map((x) => (
                      <AppRow key={x.app.id} x={x} muted
                        line={x.state === 'not_here' ? `Only serves ${x.only}` : x.state === 'no_link' ? x.app.area.note : `Serves ${cityName}: Not known${x.app.area.note ? ` · ${x.app.area.note}` : ''}`} />
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}

          {step === 3 && (
            <>
              <p className="text-sm text-black/70">{ticket.lines.length ? `Same restaurant, same dishes. Add these in ${app.label} and pay there.` : `Choose your dishes on ${r.name}'s page in ${app.label} and pay there.`}</p>
              {ticket.lines.length > 0 && <>
              <ul className="mt-3 divide-y divide-black/10 rounded-2xl bg-white px-4 ring-1 ring-black/10" data-testid="order-lines">
                {ticket.lines.map((l) => (
                  <li key={l.dish.name} className="flex gap-2 py-2.5 text-sm">
                    <span className="min-w-0 flex-1">{l.qty} × {l.dish.name}</span>
                    <span className="tabular-nums">{l.dish.price == null ? 'Not known' : `${l.dish.estimate ? '≈ ' : ''}${rupees(l.dish.price * l.qty)}`}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-baseline justify-between px-1">
                <span className="font-semibold">Menu total</span>
                <span className="text-xl font-bold tabular-nums">{ticket.estimated ? '≈ ' : ''}{rupees(ticket.total || 0)}</span>
              </div>
              <p className="mt-2 text-xs text-black/60">
                Prices, taxes, packing and delivery charges in {app.label} can differ from this menu. Yatra Pulse doesn&apos;t take payment or share your details.
              </p>
              <button type="button" onClick={copy} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-semibold ring-1 ring-black/20 hover:bg-black/5">
                {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied ? 'Copied' : 'Copy order list'}
              </button>
              </>}
            </>
          )}
        </div>

        {step === 3 && (
          <footer className="border-t border-black/10 p-5">
            <a href={app.url} target="_blank" rel="noopener noreferrer" data-testid="order-continue"
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#0F3D33] px-5 font-bold text-[#F3C75F] hover:bg-[#147D70]">
              Continue to {app.label} to pay <ArrowUpRight size={18} aria-hidden />
            </a>
          </footer>
        )}
      </motion.div>
    </div>,
    document.body,
  )
}

/** An app we can only open (not order through): name, what we know, and a link to its own app or site. */
function AppRow({ x, line, muted }) {
  return (
    <li className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl p-3.5 ring-1 ring-black/10 ${muted ? 'bg-white/60' : 'bg-white'}`} data-app={x.app.id} data-state={x.state}>
      <span className="min-w-0">
        <span className="block font-bold">{x.app.label}</span>
        <span className="block text-xs text-black/60">{line}</span>
      </span>
      {x.url
        ? <a href={x.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold text-[#0F3D33] ring-1 ring-black/15 hover:bg-black/5">Open <ArrowUpRight size={14} aria-hidden /></a>
        : <span className="shrink-0 text-xs text-black/45">No link</span>}
    </li>
  )
}
