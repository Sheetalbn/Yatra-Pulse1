// One destination card: full-bleed photo, name, quiet score or popularity with distance, a category chip and a heart.
// Drag follows the finger through Motion values (no React state per frame), so the deck never re-renders while dragging.
import { forwardRef, memo, useEffect, useImperativeHandle, useRef } from 'react'
import { motion, useMotionValue, useTransform, animate, useReducedMotion, useIsPresent } from 'motion/react'
import { Heart, MapPin, Leaf, Flame, X, Ticket, Accessibility, AlertTriangle } from 'lucide-react'
import { usePlacePhoto } from '../api/photos.js'
import { PlaceArt } from '../components/ImmersiveCard.jsx'
import { CATEGORY_LABEL } from '../components/ui.jsx'
import { entranceFor } from '../data/entranceFees.js'
import { formatWalk } from '../utils/geo.js'
import { placeMeetsProfile } from '../utils/mobilityRules.js'
import { needsLabel, isStandard } from '../utils/needs.js'
import { PHYSICS, resolveRelease } from './engine.js'

const distanceText = (m) => (m == null ? null : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`)

function DestinationCardImpl({ place, isTop, stackIndex, mode, profile, returnFrom, width, dragX, onCommit, onDetails }, ref) {
  const x = useMotionValue(returnFrom === 'right' ? width * 1.4 : returnFrom === 'left' ? -width * 1.4 : 0)
  const y = useMotionValue(0)
  const reduce = useReducedMotion()
  const rotate = useTransform(x, [-width, 0, width], [-PHYSICS.maxRotate, 0, PHYSICS.maxRotate])
  const saveOpacity = useTransform(x, [16, width * PHYSICS.dismissFraction], [0, 1])
  const skipOpacity = useTransform(x, [-width * PHYSICS.dismissFraction, -16], [1, 0])
  const shadow = useTransform(x, (v) => `0 ${22 + Math.min(18, Math.abs(v) / 12)}px ${48 + Math.min(40, Math.abs(v) / 6)}px -18px rgba(4, 22, 17, ${0.5 + Math.min(0.25, Math.abs(v) / 1600)})`)
  const moved = useRef(0)
  const flinging = useRef(false)
  const photo = usePlacePhoto(place, stackIndex < 3)
  const present = useIsPresent() // false while the card flies out: it must not catch the next swipe

  // A card brought back by Undo slides in from the side it left (also when it was still flying out).
  useEffect(() => {
    if (!isTop) return
    flinging.current = false
    if (Math.abs(x.get()) > 1) animate(x, 0, reduce ? { duration: 0 } : PHYSICS.spring)
  }, [isTop, returnFrom]) // eslint-disable-line react-hooks/exhaustive-deps

  // Decide now; the card then leaves through AnimatePresence (exit variant below) while the next card is already live.
  const fling = (dir) => {
    if (flinging.current) return
    flinging.current = true
    if (!onCommit(place.id, dir)) { flinging.current = false; return }
    dragX?.set(0)
  }
  useImperativeHandle(ref, () => ({ fling }), [place.id, width]) // eslint-disable-line react-hooks/exhaustive-deps

  const backToCentre = () => {
    animate(x, 0, reduce ? { duration: 0 } : PHYSICS.spring)
    animate(y, 0, reduce ? { duration: 0 } : PHYSICS.spring)
    dragX?.set(0)
  }

  const quiet = mode === 'quiet'
  const entrance = entranceFor(place)
  const dist = distanceText(place.distance_m)
  const cat = place.stay_type || CATEGORY_LABEL[place.category] || 'Place'
  const fit = placeMeetsProfile(place, profile)
  const capped = place.at_calm_limit

  return (
    <motion.article
      data-testid="destination-card"
      data-top={isTop && present ? 'true' : undefined}
      aria-label={isTop ? `${place.name}. Swipe right to save, left to skip, up for details.` : undefined}
      aria-hidden={!isTop || undefined}
      className="absolute inset-0 select-none overflow-hidden rounded-[30px] bg-brand-900 will-change-transform"
      style={{ x, y, rotate, boxShadow: isTop ? shadow : 'none', zIndex: present ? 10 - stackIndex : 20, touchAction: 'none', pointerEvents: present ? 'auto' : 'none' }}
      initial={false}
      animate={{ scale: PHYSICS.backScale[stackIndex] ?? 0.9, y: stackIndex * 14, opacity: stackIndex > 2 ? 0 : 1 }}
      variants={{
        leave: (dir) => ({
          x: (dir === 'right' ? 1 : -1) * width * 1.6, y: 40, rotate: (dir === 'right' ? 1 : -1) * 18, opacity: 0,
          transition: reduce ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 30, velocity: 900, opacity: { duration: 0.35 } },
        }),
      }}
      exit="leave"
      transition={reduce ? { duration: 0 } : PHYSICS.spring}
      drag={isTop && present}
      dragMomentum={false}
      dragElastic={0.9}
      dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
      onDragStart={() => { moved.current = 0 }}
      onDrag={(_, info) => { moved.current = Math.max(moved.current, Math.hypot(info.offset.x, info.offset.y)); dragX?.set(x.get()) }}
      onDragEnd={(_, info) => {
        const dir = resolveRelease({ x: x.get(), y: y.get(), vx: info.velocity.x, vy: info.velocity.y, width })
        if (dir === 'right' || dir === 'left') fling(dir)
        else { backToCentre(); if (dir === 'up') onDetails(place) }
      }}
      onTap={() => { if (isTop && moved.current < 6 && !flinging.current) onDetails(place) }}
    >
      {/* photo */}
      <div className="absolute inset-0">
        {photo?.url
          ? <img src={photo.url} alt="" draggable={false} className="h-full w-full object-cover" loading={stackIndex === 0 ? 'eager' : 'lazy'} decoding="async" />
          : <PlaceArt place={place} photo={null} />}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] bg-linear-to-t from-[#041611]/95 via-[#041611]/55 to-transparent" />

      {/* save / skip stamps follow the drag */}
      {isTop && (
        <>
          <motion.span style={{ opacity: saveOpacity }} className="pointer-events-none absolute left-5 top-6 -rotate-12 rounded-2xl border-[3px] border-[#F3C75F] px-4 py-1 text-2xl font-black tracking-wide text-[#F3C75F]">Save</motion.span>
          <motion.span style={{ opacity: skipOpacity }} className="pointer-events-none absolute right-5 top-6 rotate-12 rounded-2xl border-[3px] border-[#EE725F] px-4 py-1 text-2xl font-black tracking-wide text-[#EE725F]">Skip</motion.span>
        </>
      )}

      {/* text block, bottom-left */}
      <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-5 pb-6 text-white">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-[30px] leading-[1.05] tracking-[-0.01em] [text-wrap:balance]">{place.name}</h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] font-medium text-white/90">
            {quiet
              ? <span className="inline-flex items-center gap-1"><Leaf size={15} aria-hidden /> Peace {place.peace_score}/10</span>
              : <span className="inline-flex items-center gap-1"><Flame size={15} aria-hidden /> {place.popularity_score} popularity</span>}
            {dist && <span className="inline-flex items-center gap-1"><MapPin size={15} aria-hidden /> {dist}<span className="sr-only">, {formatWalk(place.distance_m, profile)}</span></span>}
          </p>
          {capped ? (
            <p className="mt-2 flex items-start gap-1.5 text-[13px] text-teal-100"><Leaf size={14} className="mt-0.5 shrink-0" aria-hidden />At its calm limit today{place.calm_alternative ? `. Try ${place.calm_alternative.name}` : ''}.</p>
          ) : !isStandard(profile) && (
            <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold backdrop-blur-md ${fit.ok ? 'bg-[#F3C75F]/25 text-[#FCEFC7] ring-1 ring-[#F3C75F]/40' : 'bg-[#EE725F]/30 text-white ring-1 ring-[#EE725F]/50'}`}>
              {fit.ok ? <Accessibility size={13} aria-hidden /> : <AlertTriangle size={13} aria-hidden />}
              {fit.ok ? `Works for ${needsLabel(profile, { short: true })}` : fit.reason}
            </p>
          )}
          <p className="mt-2 flex flex-wrap gap-1.5 text-[13px]">
            <span className="rounded-full bg-white/15 px-2.5 py-1 backdrop-blur-sm">{cat}</span>
            {entrance && <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 backdrop-blur-sm"><Ticket size={13} aria-hidden />{entrance.short}</span>}
          </p>
          {photo?.credit && <p className="mt-2 truncate text-[10px] text-white/55">Photo: {photo.credit}</p>}
        </div>
        {isTop && (
          <div className="flex shrink-0 flex-col items-center gap-2.5">
          <button type="button" aria-label={`Skip ${place.name}`} onPointerDownCapture={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); fling('left') }}
            className="grid h-11 w-11 place-items-center rounded-full bg-black/35 text-white ring-1 ring-white/30 backdrop-blur-md transition active:scale-90">
            <X size={20} aria-hidden />
          </button>
          <button type="button" aria-label={`Save ${place.name}`} onPointerDownCapture={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); fling('right') }}
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-white text-[#0F3D33] shadow-lg transition active:scale-90">
            <Heart size={24} aria-hidden />
          </button>
          </div>
        )}
      </div>
    </motion.article>
  )
}

const DestinationCard = memo(forwardRef(DestinationCardImpl))
export default DestinationCard
