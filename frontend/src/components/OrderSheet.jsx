// "Place order" for the Eat guide's table (flag VITE_FEATURE_ORDER_APPS).
// 1. How: Delivery / Takeaway / Dine-in.  2. Which app: Zomato, Swiggy, magicpin… (only apps this restaurant
// is listed on).  3. Check: the same restaurant and the same dishes, then continue to the app to pay.
// Yatra Pulse takes no payment and sends nothing to the app: the person adds the dishes and pays inside the app.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { X, Bike, ShoppingBag, UtensilsCrossed, ArrowUpRight, Copy, Check, ChevronLeft } from 'lucide-react'
import { tableTicket } from '../eat/eatModel.js'
import { orderModes, appsFor, orderText } from '../eat/orderApps.js'
import { FEATURES } from '../config/env.js'

const MODE_ICON = { delivery: Bike, takeaway: ShoppingBag, dine_in: UtensilsCrossed }
const rupees = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`

export default function OrderSheet({ restaurant: r, order, onClose }) {
  const [mode, setMode] = useState(null)
  const [app, setApp] = useState(null)
  const [copied, setCopied] = useState(false)
  const closeRef = useRef(null)
  const ticket = tableTicket(order)
  const modes = orderModes(r)
  const apps = mode ? appsFor(r, mode) : []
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
              {step === 1 ? 'How do you want it?' : step === 2 ? 'Which app do you want to use?' : `Order on ${app.label}`}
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

          {step === 2 && FEATURES.swiggy && mode === 'delivery' && (
            <button type="button" data-testid="order-in-app"
              onClick={() => { window.dispatchEvent(new CustomEvent('yp:swiggy-search', { detail: { query: ticket.lines[0]?.dish.name || r.name } })); onClose() }}
              className="mb-3 flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl bg-[#0F3D33] p-4 text-left text-[#F3C75F]">
              <span className="font-bold">Order with Swiggy inside Yatra Pulse</span>
              <span className="text-sm text-white/80">Search Swiggy for {ticket.lines[0]?.dish.name || 'this'}</span>
            </button>
          )}
          {step === 2 && (apps.length ? (
            <ul className="grid gap-3">
              {apps.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => setApp(a)}
                    className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl bg-white p-4 text-left ring-1 ring-black/10 transition hover:ring-[#147D70]">
                    <span className="text-lg font-bold">{a.label}</span>
                    <span className="text-sm text-black/55">{r.name} page</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl bg-white p-4 text-sm ring-1 ring-black/10">We don&apos;t have this restaurant&apos;s page on a food app yet, so it can&apos;t be ordered from here.</p>
          ))}

          {step === 3 && (
            <>
              <p className="text-sm text-black/70">Same restaurant, same dishes. Add these in {app.label} and pay there.</p>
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
