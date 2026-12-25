// Interactive city flashcard used by SwipeDeck and GroupSwipe.
//  • Drag left/right (or ← →) — card tilts, glows green/red and shows a Save/Skip badge
//  • Hover on desktop — gentle 3D tilt that follows the pointer
//  • Tap the picture, press ↑, or the "Reports & info" button — card flips over
//  • Back of the card — live community report history for this place and nearby facilities
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { motion, useMotionValue, useMotionValueEvent, useSpring, useTransform, animate } from 'motion/react'
import {
  Heart, X, Waves, Landmark, UtensilsCrossed, ShoppingBag, Flower2, Trees, Gem, BedDouble, Compass, Leaf, Users, Clock, Info, Sparkles, Store,
  AlertTriangle, RotateCw, Flag, BadgeCheck, MapPin, Footprints, Wallet, Flame, CheckCircle2,
} from 'lucide-react'
import { AccessBadges, DataBadge, placeSpend, PlaceNotes, CATEGORY_LABEL, WebsiteLink, AddressLine, EntranceLine, ProgressLines } from './ui.jsx'
import { formatWalk, formatDistance } from '../utils/geo.js'
import { placeMeetsProfile } from '../utils/mobilityRules.js'
import { needsLabel, isStandard } from '../utils/needs.js'
import { useApp } from '../state/AppContext.jsx'
import { getPlaceReportHistory } from '../api/client.js'
import { usePlacePhoto } from '../api/photos.js'
import { ISSUE_LABEL, timeAgo, VerifyBar } from './ReportStatus.jsx'

export const CATEGORY_ICON = {
  beach: Waves, heritage: Landmark, food: UtensilsCrossed, market: ShoppingBag, spiritual: Flower2, nature: Trees, hidden_gem: Gem, stay: BedDouble, experience: Compass,
}

const SWIPE_THRESHOLD = 110

/** Live report history for one place (re-reads after every new report). */
export function useReportHistory(place, enabled) {
  const { reportsVersion } = useApp()
  const [items, setItems] = useState(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    getPlaceReportHistory(place).then((r) => alive && setItems(r)).catch(() => alive && setItems([]))
    return () => { alive = false }
  }, [place.id, reportsVersion, enabled]) // eslint-disable-line react-hooks/exhaustive-deps
  return items
}

/**
 * Props: place, mode, profile, isTop, onSwiped(dir), stackIndex, onDragX(v), onDetails()
 * Ref API: swipe('left' | 'right'), flip()
 */
const SwipeCard = forwardRef(function SwipeCard(
  { place, mode, profile, isTop, onSwiped, stackIndex = 0, progress = null, onDragX, onDetails, onFlip },
  ref,
) {
  const { openReport } = useApp()
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-260, 260], [-16, 16])
  const saveOpacity = useTransform(x, [20, SWIPE_THRESHOLD], [0, 1])
  const skipOpacity = useTransform(x, [-SWIPE_THRESHOLD, -20], [1, 0])
  const badgeScale = useTransform(x, [-SWIPE_THRESHOLD * 1.6, -20, 0, 20, SWIPE_THRESHOLD * 1.6], [1.15, 0.7, 0.7, 0.7, 1.15])
  const glow = useTransform(
    x,
    [-160, 0, 160],
    ['0 0 0 4px rgba(225,29,72,.75), 0 30px 60px -20px rgba(225,29,72,.55)', '0 25px 50px -20px rgba(15,23,42,.35)', '0 0 0 4px rgba(5,150,105,.8), 0 30px 60px -20px rgba(5,150,105,.55)'],
  )
  // Pointer tilt (desktop hover)
  const tiltX = useSpring(0, { stiffness: 200, damping: 20 })
  const tiltY = useSpring(0, { stiffness: 200, damping: 20 })
  // photo layer moves against the tilt and the drag → depth
  const dragDepth = useTransform(x, [-300, 300], [30, -30])
  const tiltDepth = useTransform(tiltY, [-4, 4], [-14, 14])
  const photoX = useTransform(() => dragDepth.get() + tiltDepth.get())
  const photoY = useTransform(tiltX, [-3, 3], [10, -10])

  const [leaving, setLeaving] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const dragged = useRef(false)

  useMotionValueEvent(x, 'change', (v) => isTop && onDragX?.(v))

  const fly = async (dir) => {
    if (leaving) return
    setLeaving(true)
    navigator.vibrate?.(dir === 'right' ? [12, 40, 12] : 10)
    await animate(x, dir === 'right' ? 720 : -720, { duration: 0.34, ease: [0.4, 0, 1, 1] })
    onSwiped?.(dir)
  }
  const flip = () => { setFlipped((f) => !f); onFlip?.() }

  useImperativeHandle(ref, () => ({ swipe: fly, flip }), [leaving]) // eslint-disable-line react-hooks/exhaustive-deps

  const history = useReportHistory(place, isTop || stackIndex === 1)
  const photo = usePlacePhoto(place, stackIndex < 2)
  const Icon = CATEGORY_ICON[place.category] || Sparkles
  const fit = placeMeetsProfile(place, profile)
  const isStore = place.tags?.includes('store')
  const capped = place.at_calm_limit
  const latest = history?.[0]

  const onPointerMove = (e) => {
    if (!isTop || e.pointerType !== 'mouse' || e.buttons) return
    const r = e.currentTarget.getBoundingClientRect()
    tiltY.set(((e.clientX - r.left) / r.width - 0.5) * 8)
    tiltX.set(-((e.clientY - r.top) / r.height - 0.5) * 6)
  }
  const resetTilt = () => { tiltX.set(0); tiltY.set(0) }

  return (
    <motion.article
      aria-label={`${place.name}${flipped ? ', reports and info' : ''}`}
      className="absolute inset-0 select-none"
      style={{
        x: isTop ? x : 0,
        rotate: isTop ? rotate : 0,
        rotateX: isTop ? tiltX : 0,
        rotateY: isTop ? tiltY : 0,
        zIndex: 10 - stackIndex,
        touchAction: isTop ? 'pan-y' : 'auto',
        transformPerspective: 1200,
      }}
      initial={false}
      animate={{ scale: 1 - stackIndex * 0.05, y: stackIndex * 16, opacity: stackIndex > 2 ? 0 : 1 }}
      transition={{ type: 'spring', stiffness: 280, damping: 26 }}
      drag={isTop && !leaving ? 'x' : false}
      dragSnapToOrigin
      dragElastic={0.85}
      whileTap={isTop ? { cursor: 'grabbing' } : undefined}
      onDragStart={() => { dragged.current = true; resetTilt() }}
      onDragEnd={(_, info) => {
        setTimeout(() => { dragged.current = false }, 50)
        if (info.offset.x > SWIPE_THRESHOLD || info.velocity.x > 700) fly('right')
        else if (info.offset.x < -SWIPE_THRESHOLD || info.velocity.x < -700) fly('left')
      }}
      onPointerMove={onPointerMove}
      onPointerLeave={resetTilt}
    >
      <motion.div
        className="relative h-full w-full rounded-[28px]"
        style={{ transformStyle: 'preserve-3d', boxShadow: isTop ? glow : '0 18px 40px -20px rgba(15,23,42,.3)' }}
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ type: 'spring', stiffness: 160, damping: 20 }}
      >
        {/* ========================= FRONT ========================= */}
        <div className="card-surface absolute inset-0 flex flex-col overflow-hidden rounded-[28px] bg-white ring-1 ring-black/5" style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', pointerEvents: flipped ? 'none' : 'auto' }} aria-hidden={flipped}>
          <button
            type="button"
            tabIndex={isTop ? 0 : -1}
            onClick={() => !dragged.current && flip()}
            aria-label="Flip card to see reports and info"
            className={`yp-art relative h-64 shrink-0 cursor-pointer overflow-hidden bg-linear-to-br text-left sm:h-80 ${place.header_gradient}`}
          >
            {photo?.url && (
              <motion.span className="absolute -inset-[8%]" style={{ x: photoX, y: photoY }} aria-hidden>
                <img src={photo.url} alt="" draggable={false} className="yp-photo yp-kenburns h-full w-full object-cover" />
              </motion.span>
            )}
            {isTop && progress != null && <ProgressLines progress={progress} className="absolute inset-x-5 top-3 z-[3]" />}
            {/* decorative shapes */}
            <span className="absolute -left-10 -top-10 h-40 w-40 rounded-full bg-white/20 blur-2xl" aria-hidden />
            {!photo?.url && <motion.span
              className="absolute -right-6 top-4 text-white/35"
              animate={isTop ? { y: [0, -8, 0], rotate: [0, 3, 0] } : {}}
              transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
              aria-hidden
            >
              <Icon size={170} strokeWidth={1.1} />
            </motion.span>}
            <span className="absolute inset-x-0 bottom-0 h-28 bg-linear-to-t from-black/60 via-black/25 to-transparent" aria-hidden />
            {photo?.credit && <span className="absolute bottom-1.5 right-3 max-w-[55%] truncate text-[10px] text-white/75">Photo: {photo.credit}</span>}

            <span className="absolute left-3 top-6 flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-xs font-bold text-slate-800 backdrop-blur">
                {isStore ? <Store size={13} aria-hidden /> : <Icon size={13} aria-hidden />}
                {place.stay_type || place.collections?.[0] || CATEGORY_LABEL[place.category]}
              </span>
              {place.is_hidden_gem && place.category !== 'hidden_gem' && <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2.5 py-1 text-xs font-bold text-amber-200 backdrop-blur"><Gem size={13} aria-hidden />Hidden gem</span>}
              {place.tags?.includes('family-run') && <span className="rounded-full bg-white/85 px-2.5 py-1 text-xs font-bold text-rose-700 backdrop-blur">Family-run</span>}
              {place.fairness_pick && <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-xs font-bold text-brand-800 backdrop-blur"><Sparkles size={12} aria-hidden />Lesser-known</span>}
              {place.community_closed && <span className="rounded-full bg-[#8c2f39] px-2.5 py-1 text-xs font-bold text-white">Reported closed</span>}
            </span>

            <span className="absolute inset-x-4 bottom-3 block">
              <span className="font-serif-display block text-[28px] leading-[1.05] text-[#fbf6ea] drop-shadow-md">{place.name}</span>
              <span className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white/90">
                <RotateCw size={12} aria-hidden /> Tap to flip · reports & info
              </span>
            </span>

            {/* Drag badges */}
            {isTop && (
              <>
                <motion.span style={{ opacity: saveOpacity, scale: badgeScale }} className="pointer-events-none absolute left-1/2 top-1/2 -ml-[60px] -mt-7 inline-flex w-[120px] items-center justify-center gap-2 rounded-full bg-emerald-500 py-3 text-lg font-extrabold text-white shadow-xl ring-4 ring-white/70">
                  <Heart size={22} fill="currentColor" aria-hidden /> Save
                </motion.span>
                <motion.span style={{ opacity: skipOpacity, scale: badgeScale }} className="pointer-events-none absolute left-1/2 top-1/2 -ml-[60px] -mt-7 inline-flex w-[120px] items-center justify-center gap-2 rounded-full bg-white py-3 text-lg font-extrabold text-rose-600 shadow-xl ring-4 ring-rose-500/60">
                  <X size={22} strokeWidth={3} aria-hidden /> Skip
                </motion.span>
              </>
            )}
          </button>
          {isTop && (
            <span className="absolute right-3 top-6 z-[2] flex flex-col items-end gap-1.5">
              <EntranceLine place={place} small className="shadow-sm" />
              {place.data_status !== 'demo' && <DataBadge status={place.data_status} updatedAt={place.updated_at} sourceLabel={place.source_label} compact hideVerified />}
            </span>
          )}

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            {capped ? (
              <div className="rounded-2xl bg-teal-50 p-3 text-sm text-teal-900 ring-1 ring-teal-200">
                <p className="flex items-center gap-1.5 font-semibold"><Leaf size={16} aria-hidden /> This spot is at its calm limit today</p>
                <p className="mt-1">To protect this place and its neighbours, we hide full details once enough visitors have seen it today.
                  {place.calm_alternative && <> Try <strong>{place.calm_alternative.name}</strong> instead.</>}
                </p>
              </div>
            ) : (
              <>
                <p className="text-[15px] leading-snug text-slate-700">{place.short_desc}</p>
                <PlaceNotes place={place} />
                <AddressLine place={place} />
                {place.website && <WebsiteLink place={place} className="self-start" />}

                <div className="grid grid-cols-2 gap-2">
                  <Stat Icon={Wallet} label="Spend" value={placeSpend(place)} />
                  <Stat Icon={Footprints} label="From you" value={formatWalk(place.distance_m, profile).replace(' walk', '')} />
                </div>
                {mode === 'quiet'
                  ? <Meter Icon={Leaf} label="Peace" value={`${place.peace_score}/10`} meter={place.peace_score / 10} tone="teal" />
                  : <Meter Icon={Flame} label="Popularity" value={`${place.popularity_score}/100`} meter={place.popularity_score / 100} tone="orange" />}

                {!isStandard(profile) && (
                  fit.ok ? (
                    <p className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">
                      <CheckCircle2 size={16} aria-hidden /> Works for {needsLabel(profile, { short: true })}
                    </p>
                  ) : (
                    <p className="flex items-start gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800 ring-1 ring-rose-200">
                      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden /> {fit.reason}
                    </p>
                  )
                )}

                <AccessBadges accessibility={place.accessibility} small />

                {/* Live report chip — updates as soon as anyone reports */}
                {isTop && (
                  <button type="button" onClick={flip}
                    className={`flex min-h-12 items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold ring-1 ${history?.length ? 'bg-amber-50 text-amber-950 ring-amber-200' : 'bg-slate-50 text-slate-700 ring-slate-200'}`}>
                    <Flag size={16} className="shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">
                      {!history ? 'Checking reports…' : history.length
                        ? `${history.length} report${history.length === 1 ? '' : 's'} here · latest: ${ISSUE_LABEL[latest.issue]} ${timeAgo(latest.created_at)}`
                        : 'No problems reported · see history'}
                    </span>
                    <RotateCw size={15} className="shrink-0 opacity-70" aria-hidden />
                  </button>
                )}

                {mode === 'quiet' && (
                  <div className="grid gap-1.5 rounded-2xl bg-teal-50 p-3 text-sm text-teal-900 ring-1 ring-teal-200">
                    <p className="flex items-center gap-1.5"><Clock size={15} aria-hidden /> Quiet hours: <strong>{place.quiet_hours}</strong></p>
                    {place.local_vouches > 0 && <p className="flex items-center gap-1.5"><Users size={15} aria-hidden /> Vouched by <strong>{place.local_vouches} locals</strong></p>}
                    {place.etiquette_note && <p>{place.etiquette_note}</p>}
                  </div>
                )}

              </>
            )}
          </div>
        </div>

        {/* ========================= BACK ========================= */}
        <CardBack place={place} history={history} flipped={flipped} flip={flip} openReport={openReport} onDetails={onDetails} radius="rounded-[28px]" />
      </motion.div>
    </motion.article>
  )
})

export default SwipeCard

/** Back of a city card: live report history + quick facts (shared by both card styles). */
export function CardBack({ place, history, flipped, flip, openReport, onDetails, radius = 'rounded-[28px]' }) {
  return (
  <div
    className={`card-surface absolute inset-0 flex flex-col overflow-hidden ${radius} bg-slate-900 text-white ring-1 ring-black/5`}
    style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)', pointerEvents: flipped ? 'auto' : 'none' }}
    aria-hidden={!flipped}
  >
    <div className={`flex shrink-0 items-center justify-between gap-2 bg-linear-to-r px-4 py-3 ${place.header_gradient}`}>
      <p className="min-w-0 truncate text-lg font-extrabold text-white drop-shadow">{place.name}</p>
      <button type="button" tabIndex={flipped ? 0 : -1} onClick={flip} aria-label="Flip back"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black/30 text-white backdrop-blur hover:bg-black/45">
        <RotateCw size={18} aria-hidden />
      </button>
    </div>

    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
      <section>
        <h3 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-amber-300"><Flag size={15} aria-hidden />Report history</h3>
        {!history ? (
          <p className="mt-2 text-sm text-slate-300">Loading…</p>
        ) : history.length === 0 ? (
          <p className="mt-2 rounded-xl bg-white/5 p-3 text-sm text-slate-300">No problems reported here or at nearby toilets, ramps or water points. Be the first to help.</p>
        ) : (
          <ol className="relative mt-3 space-y-3 border-l-2 border-white/15 pl-4">
            {history.map((r) => (
              <li key={r.id} className="relative">
                <span className={`absolute -left-[23px] top-1 h-3 w-3 rounded-full ring-4 ring-slate-900 ${r.verified ? 'bg-emerald-400' : 'bg-amber-400'}`} aria-hidden />
                <p className="text-sm font-semibold">{ISSUE_LABEL[r.issue]} · <span className="font-normal text-slate-300">{timeAgo(r.created_at)}</span></p>
                <p className="text-xs text-slate-400">
                  {r.about === 'place' ? 'At this place' : <><MapPin size={11} className="inline" aria-hidden /> {r.target_name} · {formatDistance(r.distance_m)} away</>}
                </p>
                {r.note && <p className="mt-1 text-sm text-slate-200">“{r.note}”</p>}
                {r.reported_inr && <p className="mt-0.5 text-sm text-slate-200">Charged ₹{r.reported_inr}</p>}
                <div className="mt-1.5 flex items-center gap-2 text-xs">
                  <div className="flex-1"><VerifyBar progress={r.progress} verified={r.verified} /></div>
                  <span className={r.verified ? 'font-bold text-emerald-300' : 'text-amber-200'}>
                    {r.verified ? <><BadgeCheck size={12} className="inline" aria-hidden /> Verified</> : `${r.remaining_reports} more to verify`}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-xl bg-white/5 p-3"><p className="text-xs text-slate-400">Quiet hours</p><p className="font-semibold">{place.quiet_hours}</p></div>
        <div className="rounded-xl bg-white/5 p-3"><p className="text-xs text-slate-400">Locals vouch</p><p className="font-semibold">{place.local_vouches || 'None yet'}</p></div>
        {place.etiquette_note && <div className="col-span-2 rounded-xl bg-white/5 p-3"><p className="text-xs text-slate-400">Good to know</p><p>{place.etiquette_note}</p></div>}
      </section>
    </div>

    <div className={`grid shrink-0 gap-2 border-t border-white/10 p-3 ${onDetails ? 'grid-cols-2' : 'grid-cols-1'}`}>
      <button type="button" tabIndex={flipped ? 0 : -1} onClick={() => openReport({ target_type: 'place', target_id: place.id, name: place.name })}
        className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-rose-500 text-sm font-bold text-white hover:bg-[#8c2f39]">
        <Flag size={16} aria-hidden /> Report issue
      </button>
      {onDetails && (
        <button type="button" tabIndex={flipped ? 0 : -1} onClick={onDetails}
          className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-white text-sm font-bold text-slate-900 hover:bg-slate-100">
          <Info size={16} aria-hidden /> Toilets & prices
        </button>
      )}
    </div>
  </div>
  )
}

/** One slim full-width bar (popularity or peace) under the stat tiles. */
function Meter({ Icon, label, value, meter, tone }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="flex w-24 shrink-0 items-center gap-1 font-semibold text-slate-500"><Icon size={12} aria-hidden />{label}</span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200" aria-hidden>
        <span className={`block h-full rounded-full ${tone === 'teal' ? 'bg-teal-500' : 'bg-orange-500'}`} style={{ width: `${Math.round(meter * 100)}%` }} />
      </span>
      <span className="w-12 text-right font-bold text-slate-800">{value}</span>
    </div>
  )
}

function Stat({ Icon, label, value, meter, tone }) {
  return (
    <div className="rounded-2xl bg-slate-50 px-2.5 py-2 ring-1 ring-slate-100">
      <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500"><Icon size={12} aria-hidden />{label}</p>
      <p className="mt-0.5 truncate text-[15px] font-extrabold text-slate-900">{value}</p>
      {meter != null && (
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden>
          <div className={`h-full rounded-full ${tone === 'teal' ? 'bg-teal-500' : 'bg-orange-500'}`} style={{ width: `${Math.round(meter * 100)}%` }} />
        </div>
      )}
    </div>
  )
}

/**
 * Skip / Flip / Save buttons. They react to the drag: the Save button grows as
 * you pull the card right, Skip grows as you pull left.
 */
export function SwipeButtons({ onSkip, onFlip, onSave, disabled, saveLabel = 'Save', dragX, dark = false }) {
  const fallback = useMotionValue(0)
  const dx = dragX || fallback
  const saveScale = useTransform(dx, [0, 140], [1, 1.12])
  const skipScale = useTransform(dx, [-140, 0], [1.12, 1])
  const base = 'inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl text-base font-extrabold tracking-tight shadow-sm transition-colors disabled:opacity-40'
  return (
    <div className="mt-5">
      <div className="flex items-stretch gap-2.5">
        <motion.button type="button" onClick={onSkip} disabled={disabled} aria-label="Skip this place (left arrow key)"
          style={{ scale: skipScale }} whileTap={{ scale: 0.92 }}
          className={`${base} ${dark ? 'bg-white/[.06] text-gold-100 ring-1 ring-gold-200/25 hover:bg-white/10' : 'bg-white text-rose-600 ring-2 ring-rose-200 hover:bg-rose-50'}`}>
          <X size={22} strokeWidth={3} aria-hidden /> Skip
        </motion.button>
        {onFlip && (
          <motion.button type="button" onClick={onFlip} disabled={disabled} whileTap={{ scale: 0.92 }} aria-label="Flip card (up arrow key)"
            className={`${base} max-w-24 flex-none px-4 ${dark ? 'bg-white/10 text-gold-100 ring-1 ring-gold-200/30 hover:bg-white/15' : 'bg-slate-900 text-white hover:bg-slate-800 hc-dark-bg'}`}>
            <RotateCw size={20} aria-hidden /> Flip
          </motion.button>
        )}
        <motion.button type="button" onClick={onSave} disabled={disabled} aria-label={`${saveLabel} this place (right arrow key)`}
          style={{ scale: saveScale }} whileTap={{ scale: 0.92 }}
          className={`${base} ${dark ? 'bg-gold-500 text-brand-900 shadow-[inset_0_1px_0_rgba(255,255,255,.5)] hover:brightness-105' : 'bg-linear-to-r from-emerald-500 to-teal-600 text-white hover:from-emerald-600 hover:to-teal-700'}`}>
          <Heart size={20} fill="currentColor" aria-hidden /> {saveLabel}
        </motion.button>
      </div>
      <p className={`mt-2 hidden text-center text-xs sm:block ${dark ? 'text-[#b7c6bd]' : 'text-slate-500'}`} aria-hidden>Keyboard: ← Skip · ↑ Flip · → {saveLabel}</p>
    </div>
  )
}
