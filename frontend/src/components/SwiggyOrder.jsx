// "Order with Swiggy" inside Eat (flag VITE_FEATURE_SWIGGY). Search in plain words → dishes from Swiggy
// (AI reads the request; every dish, price and restaurant comes from Swiggy) → menu → cart (Swiggy's own totals)
// → review → explicit confirmation → order → tracking. Demo mode is labelled on every screen and every order.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Search, ShoppingBag, Plus, Minus, X, Loader2, MapPin, LogIn, LogOut, CheckCircle2, AlertTriangle, Bike, Star, BookOpen, Smartphone, FlaskConical } from 'lucide-react'
import { swiggy, newKey, SwiggyError } from '../api/swiggy.js'

const rupees = (n) => (n == null ? 'Not known' : `₹${Math.round(n).toLocaleString('en-IN')}`)
const EXAMPLES = ['Find chicken biryani under ₹250', 'Veg dosa under ₹120', 'Masala dosa']
const DONE = new Set(['DELIVERED', 'CANCELLED', 'FAILED', 'PAYMENT_FAILED'])
const STATUS_TEXT = { PLACING: 'Placing…', PENDING_PAYMENT: 'Waiting for your UPI payment', CONFIRMED: 'Order confirmed', PREPARING: 'Being prepared', OUT_FOR_DELIVERY: 'Out for delivery', DELIVERED: 'Delivered', FAILED: 'Not placed', PAYMENT_FAILED: 'Payment failed: no order placed', UNKNOWN: 'Status unclear: check your Swiggy app' }
const Veg = ({ veg }) => (veg == null ? null : <span title={veg ? 'Veg' : 'Non-veg'} className={`inline-block h-3 w-3 shrink-0 rounded-sm border-2 ${veg ? 'border-emerald-600' : 'border-rose-600'}`}><span className={`m-[1px] block h-1.5 w-1.5 rounded-full ${veg ? 'bg-emerald-600' : 'bg-rose-600'}`} /></span>)

export default function SwiggyOrder() {
  const [st, setSt] = useState(null)
  const [addresses, setAddresses] = useState([])
  const [addressId, setAddressId] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [menu, setMenu] = useState(null)
  const [cart, setCart] = useState(null)
  const [replace, setReplace] = useState(null)
  const [review, setReview] = useState(null) // { key, fingerprint, methods, method, agreed }
  const [orders, setOrders] = useState([])
  const rootRef = useRef(null)
  const mock = st?.mode === 'mock'
  const address = addresses.find((a) => a.id === addressId)

  const fail = (e) => setError(e instanceof SwiggyError ? e.message : 'Something went wrong. Please try again.')
  const load = useCallback(async () => {
    try {
      const s = await swiggy.status()
      setSt(s)
      if (!s.connected) return
      const [a, o] = await Promise.all([swiggy.addresses(), swiggy.orders()])
      const list = a.addresses || []
      setAddresses(list)
      setAddressId((cur) => cur || list[0]?.id || '')
      setOrders(o.orders || [])
    } catch (e) {
      setSt((s) => s || { mode: 'unavailable' })
      if (!(e instanceof SwiggyError && e.status === 404)) fail(e)
    }
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (addressId) swiggy.cart(addressId).then(setCart).catch(() => {}) }, [addressId])
  useEffect(() => {
    const on = (e) => { setQuery(e.detail?.query || ''); setAutoQuery(e.detail?.query || ''); rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
    window.addEventListener('yp:swiggy-search', on)
    return () => window.removeEventListener('yp:swiggy-search', on)
  }, [])
  // An "Order here with Swiggy" tap from a dish or restaurant searches Swiggy right away, once an address is set.
  const [autoQuery, setAutoQuery] = useState('')
  useEffect(() => {
    if (!autoQuery.trim() || !addressId) return
    setAutoQuery('')
    setBusy('search'); setError('')
    swiggy.search(autoQuery, addressId).then(setResults).catch(fail).finally(() => setBusy(''))
  }, [autoQuery, addressId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Order tracking: poll active orders (UPI payments at Swiggy's polling interval, others every 20 s).
  useEffect(() => {
    const active = orders.filter((o) => o.order_id && !DONE.has(o.status) && o.status !== 'UNKNOWN')
    if (!active.length) return undefined
    const ms = Math.max(4000, Math.min(...active.map((o) => (o.status === 'PENDING_PAYMENT' ? o.payment?.pollingIntervalInMs || 5000 : 20000))))
    const t = setTimeout(async () => {
      const fresh = await Promise.all(active.map((o) => swiggy.order(o.order_id).catch(() => o)))
      setOrders((list) => list.map((o) => fresh.find((f) => f.order_id === o.order_id) || o))
    }, ms)
    return () => clearTimeout(t)
  }, [orders])

  if (!st || st.mode === 'unavailable' || st.mode === 'off') return null

  const doSearch = async (text = query) => {
    if (!text.trim() || !addressId) return
    setBusy('search'); setError(''); setQuery(text)
    try { setResults(await swiggy.search(text, addressId)) } catch (e) { fail(e) } finally { setBusy('') }
  }
  const qtyOf = (id) => cart?.items?.find((i) => i.menu_item_id === id)?.quantity || 0
  const change = async (it, qty, replaceOk = false) => {
    setBusy(`cart:${it.menu_item_id}`); setError('')
    const same = cart?.restaurant?.id === it.restaurant_id
    const items = [...(same ? cart.items.filter((i) => i.menu_item_id !== it.menu_item_id).map((i) => ({ menu_item_id: i.menu_item_id, quantity: i.quantity })) : []), { menu_item_id: it.menu_item_id, quantity: qty }]
    try {
      const r = await swiggy.setCart({ address_id: addressId, restaurant_id: it.restaurant_id, restaurant_name: it.restaurant_name, items, replace_ok: replaceOk })
      if (r.needs_replace) setReplace({ it, qty, current: r.current_restaurant })
      else { setCart(r); setReview(null) }
    } catch (e) { fail(e) } finally { setBusy('') }
  }
  const openReview = async () => {
    setBusy('review'); setError('')
    try {
      const [fresh, opts] = await Promise.all([swiggy.cart(addressId), swiggy.paymentOptions(addressId)])
      setCart(fresh)
      const methods = (opts.allMethods || fresh.paymentOptions?.allMethods || []).filter((m) => m.enabled !== false)
      setReview({ key: newKey(), fingerprint: fresh.fingerprint, methods, method: methods[0] || null, agreed: false })
    } catch (e) { fail(e) } finally { setBusy('') }
  }
  const place = async () => {
    if (!review?.agreed || !review.method) return
    setBusy('place'); setError('')
    try {
      const o = await swiggy.checkout({ idempotency_key: review.key, address_id: addressId, address_label: address?.address || address?.name || '',
        payment_method: review.method.groupName || review.method.id, intent_app: review.method.groupName === 'UPI' ? review.method.id : undefined,
        cart_fingerprint: review.fingerprint, confirmed: true })
      setOrders((list) => [o, ...list.filter((x) => x.idempotency_key !== o.idempotency_key)])
      setReview(null)
      setCart(null)
      swiggy.cart(addressId).then(setCart).catch(() => {})
    } catch (e) {
      if (e.code === 'changed' && e.cart) { setCart(e.cart); setReview((r) => ({ ...r, fingerprint: e.cart.fingerprint, agreed: false, key: newKey() })) }
      fail(e)
    } finally { setBusy('') }
  }

  return (
    <section ref={rootRef} id="eat-swiggy" aria-labelledby="eat-swiggy-h" data-testid="swiggy-order" className="rounded-[2rem] bg-white px-5 py-8 ring-1 ring-[var(--eat-linen)] md:px-10 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-[var(--eat-crimson)]">Order to your door</p>
          <h2 id="eat-swiggy-h" className="eat-wide mt-2 text-3xl uppercase text-[var(--eat-deep)] md:text-5xl">Order with Swiggy</h2>
          <p className="mt-2 max-w-xl text-sm text-[var(--eat-deep)]/80">Ask in your own words. AI reads your request; dishes and prices come from Swiggy.</p>
        </div>
        {mock ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900 ring-1 ring-amber-300" data-testid="swiggy-demo-badge"><FlaskConical size={14} aria-hidden />Demo mode: not real orders</span>
        ) : st.connected ? (
          <button type="button" onClick={async () => { await swiggy.disconnect(); load() }} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-[var(--eat-deep)] ring-1 ring-[var(--eat-linen)]"><LogOut size={15} aria-hidden />Disconnect Swiggy</button>
        ) : null}
      </div>

      {error && <p role="alert" className="mt-4 flex items-start gap-2 rounded-2xl bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />{error}</p>}

      {!st.connected ? (
        <div className="mt-5 rounded-3xl bg-[var(--eat-cream)] p-5">
          <p className="text-sm text-[var(--eat-deep)]">Connect Swiggy to search menus near you and order. You log in on Swiggy&apos;s page; we never see your OTP.</p>
          <button type="button" onClick={async () => { try { window.location.assign((await swiggy.connect()).authorize_url) } catch (e) { fail(e) } }}
            className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--eat-deep)] px-6 font-bold text-white"><LogIn size={18} aria-hidden />Connect Swiggy</button>
        </div>
      ) : (
        <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_340px]">
          <div>
            <label className="block text-sm font-semibold text-[var(--eat-deep)]">Deliver to
              <select value={addressId} onChange={(e) => setAddressId(e.target.value)} className="mt-1 block min-h-12 w-full rounded-2xl border-2 border-[var(--eat-linen)] bg-white px-3 text-base">
                {addresses.length ? addresses.map((a) => <option key={a.id} value={a.id}>{a.name ? `${a.name}: ` : ''}{a.address}</option>) : <option value="">No saved address: add one in the Swiggy app</option>}
              </select>
            </label>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); doSearch() }} role="search">
              <label className="sr-only" htmlFor="swiggy-q">What would you like?</label>
              <input id="swiggy-q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. chicken biryani under ₹250" maxLength={200}
                className="min-h-12 min-w-0 flex-1 rounded-2xl border-2 border-[var(--eat-linen)] bg-white px-4 text-base" />
              <button type="submit" disabled={!query.trim() || !addressId || busy === 'search'} className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-[var(--eat-crimson)] px-5 font-bold text-white disabled:opacity-50">
                {busy === 'search' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Search size={18} aria-hidden />}<span className="hidden sm:inline">Search</span>
              </button>
            </form>
            <div className="mt-2 flex flex-wrap gap-2">
              {EXAMPLES.map((x) => <button key={x} type="button" onClick={() => doSearch(x)} className="min-h-9 rounded-full bg-[var(--eat-cream)] px-3 text-xs font-semibold text-[var(--eat-deep)]">{x}</button>)}
            </div>

            {results && (
              <div className="mt-4" data-testid="swiggy-results">
                <p className="text-xs text-[var(--eat-deep)]/70">
                  Looked for <b>{results.wish.dish}</b>{results.wish.max_price ? ` up to ₹${results.wish.max_price}` : ''}{results.wish.veg_only ? ', veg only' : ''}
                  {results.understood_by === 'ai' ? ' (read by AI)' : ''}. {results.items.length} of {results.searched} Swiggy result{results.searched === 1 ? '' : 's'} match.
                </p>
                {!results.items.length && <p className="mt-2 rounded-2xl bg-[var(--eat-cream)] p-4 text-sm">Nothing on Swiggy matched{results.wish.max_price ? ' within your budget' : ''}. Try another dish or a higher budget.</p>}
                <ul className="mt-2 space-y-2">
                  {results.items.map((it) => (
                    <li key={`${it.restaurant_id}:${it.menu_item_id}`} className="flex flex-wrap items-center gap-3 rounded-2xl bg-[var(--eat-cream)] p-3" data-testid="swiggy-result">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 font-bold text-[var(--eat-ink)]"><Veg veg={it.isVeg} />{it.name}<span className="ml-auto text-base tabular-nums">{rupees(it.price)}</span></p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--eat-deep)]/80">{it.restaurant_name}{it.rating ? <span className="inline-flex items-center gap-0.5"><Star size={11} aria-hidden />{it.rating}</span> : null}{it.isBestseller && <span className="font-bold text-[var(--eat-crimson)]">Bestseller</span>}</p>
                        <p className="mt-1 text-sm text-[var(--eat-deep)]">{results.reasons[it.menu_item_id]}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={async () => { setBusy('menu'); try { setMenu({ ...(await swiggy.menu(it.restaurant_id, addressId)), name: it.restaurant_name, rid: it.restaurant_id }) } catch (e) { fail(e) } finally { setBusy('') } }}
                          className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-[var(--eat-deep)] ring-1 ring-[var(--eat-linen)]" aria-label={`Menu of ${it.restaurant_name}`}><BookOpen size={15} aria-hidden />Menu</button>
                        <Qty it={it} qty={qtyOf(it.menu_item_id)} busy={busy === `cart:${it.menu_item_id}`} change={change} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <aside aria-label="Swiggy cart" className="h-fit rounded-3xl bg-[var(--eat-night)] p-5 text-white lg:sticky lg:top-28" data-testid="swiggy-cart">
            <p className="flex items-center gap-2 font-bold"><ShoppingBag size={18} aria-hidden />Swiggy cart{mock ? ' (demo)' : ''}</p>
            {!cart?.item_count ? <p className="mt-2 text-sm text-white/70">Add a dish to start.</p> : (
              <>
                <p className="mt-1 text-xs text-white/70">{cart.restaurant?.name}{cart.restaurant?.deliverySubtitle ? ` · ${cart.restaurant.deliverySubtitle}` : ''}</p>
                <ul className="mt-3 space-y-2 text-sm">
                  {cart.items.map((i) => (
                    <li key={i.menu_item_id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1">{i.quantity} × {i.name}</span><span className="tabular-nums">{rupees(i.final_price)}</span>
                    </li>
                  ))}
                </ul>
                <dl className="mt-3 space-y-1 border-t border-dashed border-white/25 pt-3 text-sm" data-testid="swiggy-bill">
                  <Line k="Item total" v={cart.pricing?.item_total} />
                  <Line k="Delivery" v={cart.pricing?.delivery_charge} />
                  <Line k="Taxes & charges" v={cart.pricing?.taxes_and_charges} />
                  {cart.offers?.coupon_discount > 0 && <Line k="Coupon" v={-cart.offers.coupon_discount} />}
                  <div className="flex items-baseline justify-between pt-1"><dt className="font-bold">To pay</dt><dd className="eat-wide text-2xl tabular-nums text-[var(--eat-sun)]" data-testid="swiggy-to-pay">{rupees(cart.pricing?.to_pay)}</dd></div>
                </dl>
                <p className="mt-1 text-[11px] text-white/60">Totals from Swiggy{mock ? ' (demo figures)' : ''}.</p>
                {!review ? (
                  <button type="button" onClick={openReview} disabled={busy === 'review'} className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--eat-sun)] font-bold text-[var(--eat-night)]" data-testid="swiggy-review">
                    {busy === 'review' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : null}Review order
                  </button>
                ) : (
                  <div className="mt-4 rounded-2xl bg-white/10 p-3 text-sm" data-testid="swiggy-confirm">
                    <label className="block font-semibold">Pay with
                      <select value={review.method?.id || ''} onChange={(e) => setReview((r) => ({ ...r, method: r.methods.find((m) => m.id === e.target.value), agreed: false }))} className="mt-1 block min-h-11 w-full rounded-xl bg-white px-2 text-[var(--eat-ink)]">
                        {review.methods.map((m) => <option key={m.id} value={m.id}>{m.displayName || m.groupName}</option>)}
                      </select>
                    </label>
                    <p className="mt-2 flex items-start gap-1.5"><MapPin size={14} className="mt-0.5 shrink-0" aria-hidden />Your order will be delivered to: {address?.address || 'Not chosen'}</p>
                    <p className="mt-1">Total to pay: <b className="tabular-nums">{rupees(cart.pricing?.to_pay)}</b></p>
                    <label className="mt-3 flex items-start gap-2">
                      <input type="checkbox" checked={review.agreed} onChange={(e) => setReview((r) => ({ ...r, agreed: e.target.checked }))} className="mt-1 h-5 w-5" data-testid="swiggy-agree" />
                      <span>Yes, place this {mock ? 'demo ' : ''}order to this address{mock ? ' (nothing is ordered or charged)' : ` and pay ${rupees(cart.pricing?.to_pay)}`}.</span>
                    </label>
                    <div className="mt-3 flex gap-2">
                      <button type="button" onClick={() => setReview(null)} className="min-h-12 flex-1 rounded-full ring-1 ring-white/40">Back</button>
                      <button type="button" onClick={place} disabled={!review.agreed || !review.method || busy === 'place'} data-testid="swiggy-place"
                        className="inline-flex min-h-12 flex-[2] items-center justify-center gap-2 rounded-full bg-[var(--eat-sun)] font-bold text-[var(--eat-night)] disabled:opacity-50">
                        {busy === 'place' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : null}Place {mock ? 'demo ' : ''}order
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      )}

      {orders.length > 0 && (
        <div className="mt-6" data-testid="swiggy-orders">
          <h3 className="font-bold text-[var(--eat-deep)]">Your Swiggy orders</h3>
          <ul className="mt-2 grid gap-3 md:grid-cols-2">{orders.map((o) => <OrderCard key={o.idempotency_key || o.order_id} o={o} refresh={async () => { const f = await swiggy.order(o.order_id).catch(() => o); setOrders((l) => l.map((x) => (x.order_id === f.order_id ? f : x))) }} />)}</ul>
        </div>
      )}

      {menu && createPortal(
        <div className="fixed inset-0 z-[85]" role="dialog" aria-modal="true" aria-label={`${menu.name} menu`}>
          <div className="absolute inset-0 bg-black/50" onClick={() => setMenu(null)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-5 md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[440px] md:rounded-none md:rounded-l-3xl">
            <div className="flex items-start justify-between gap-2"><h3 className="text-xl font-bold">{menu.name}</h3><button type="button" onClick={() => setMenu(null)} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full hover:bg-slate-100"><X size={18} aria-hidden /></button></div>
            {(menu.categories || []).map((c) => (
              <div key={c.name} className="mt-4"><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{c.name}</p>
                <ul className="mt-2 divide-y divide-slate-100">{(c.items || []).map((it) => (
                  <li key={it.menu_item_id} className="flex items-center gap-2 py-2"><Veg veg={it.isVeg} /><span className="min-w-0 flex-1 text-sm font-semibold">{it.name}</span><span className="text-sm tabular-nums">{rupees(it.price)}</span>
                    <Qty it={{ ...it, restaurant_id: it.restaurant_id || menu.rid, restaurant_name: it.restaurant_name || menu.name }} qty={qtyOf(it.menu_item_id)} busy={busy === `cart:${it.menu_item_id}`} change={change} /></li>))}</ul>
              </div>
            ))}
          </div>
        </div>, document.body)}

      {replace && createPortal(
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/50 p-4" role="alertdialog" aria-modal="true" aria-labelledby="sw-replace-h">
          <div className="max-w-sm rounded-3xl bg-white p-5">
            <h3 id="sw-replace-h" className="font-bold">Start a new cart?</h3>
            <p className="mt-1 text-sm text-slate-700">Your Swiggy cart has items from {replace.current}. A cart holds one restaurant, so adding this clears it.</p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setReplace(null)} className="min-h-12 flex-1 rounded-full ring-1 ring-slate-300">Keep my cart</button>
              <button type="button" onClick={() => { const r = replace; setReplace(null); change(r.it, r.qty, true) }} className="min-h-12 flex-1 rounded-full bg-[var(--eat-deep)] font-bold text-white">Clear and add</button>
            </div>
          </div>
        </div>, document.body)}
    </section>
  )
}

function Qty({ it, qty, busy, change }) {
  if (!qty) return <button type="button" disabled={busy} onClick={() => change(it, 1)} aria-label={`Add ${it.name}`} className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[var(--eat-deep)] px-3 text-sm font-bold text-white disabled:opacity-50">{busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Plus size={15} aria-hidden />}Add</button>
  return (
    <span className="inline-flex items-center rounded-xl bg-[var(--eat-deep)] text-white">
      <button type="button" disabled={busy} onClick={() => change(it, qty - 1)} aria-label={`One less ${it.name}`} className="grid h-11 w-10 place-items-center"><Minus size={15} aria-hidden /></button>
      <span className="w-6 text-center text-sm font-bold tabular-nums">{qty}</span>
      <button type="button" disabled={busy} onClick={() => change(it, qty + 1)} aria-label={`One more ${it.name}`} className="grid h-11 w-10 place-items-center"><Plus size={15} aria-hidden /></button>
    </span>
  )
}

const Line = ({ k, v }) => (v == null ? null : <div className="flex justify-between text-white/85"><dt>{k}</dt><dd className="tabular-nums">{v < 0 ? `−${rupees(-v)}` : rupees(v)}</dd></div>)

function OrderCard({ o, refresh }) {
  const ok = ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(o.status)
  return (
    <li className="rounded-2xl bg-[var(--eat-cream)] p-4" data-testid="swiggy-order-card" data-status={o.status}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-bold text-[var(--eat-ink)]">{ok ? <CheckCircle2 size={16} className="text-emerald-700" aria-hidden /> : o.status === 'PENDING_PAYMENT' ? <Smartphone size={16} aria-hidden /> : <Bike size={16} aria-hidden />}{STATUS_TEXT[o.status] || o.status}</p>
        {o.mock && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">Demo order: not real</span>}
      </div>
      <p className="mt-1 text-sm text-[var(--eat-deep)]">{o.restaurant} · {(o.items || []).map((i) => `${i.quantity} × ${i.name}`).join(', ')}</p>
      <p className="mt-1 text-xs text-[var(--eat-deep)]/75">Order {o.order_id || 'not issued'} · {rupees(o.to_pay)}{o.eta ? ` · ETA ${o.eta}` : ''}</p>
      {typeof o.progress === 'number' && <div className="mt-2 h-2 overflow-hidden rounded-full bg-white" role="progressbar" aria-valuenow={o.progress} aria-valuemin={0} aria-valuemax={100} aria-label="Delivery progress"><div className="h-full rounded-full bg-[var(--eat-deep)]" style={{ width: `${o.progress}%` }} /></div>}
      {o.status === 'PENDING_PAYMENT' && (
        <div className="mt-2 text-sm">
          <p>Not placed yet. Finish paying in your UPI app; we’ll check with Swiggy.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {o.payment?.upiIntentUrl && <a href={o.payment.upiIntentUrl} className="inline-flex min-h-11 items-center rounded-full bg-[var(--eat-deep)] px-4 font-bold text-white">Open UPI app</a>}
            <button type="button" onClick={refresh} className="min-h-11 rounded-full px-4 font-semibold ring-1 ring-[var(--eat-deep)]/30">I&apos;ve paid, check now</button>
          </div>
        </div>
      )}
      {o.error && <p className="mt-2 text-sm text-rose-800">{o.error}</p>}
    </li>
  )
}
