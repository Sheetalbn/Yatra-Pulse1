// Full-screen phone card for Discover (styled after the dating-app references):
// edge-to-edge art, big name over a dark scrim, location line, glass tag chips,
// and a row of round glass actions inside the card. Same drag / flip / keyboard
// behaviour and ref API as SwipeCard: ref.swipe('left'|'right'), ref.flip().
import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import { useRegion } from '../regions/current.js'
import { regionLabel } from '../regions/registry.js'
import { motion, useMotionValue, useMotionValueEvent, useTransform, animate } from 'motion/react'
import {
  Heart, X, MapPin, Flag, Navigation, Gem, Sparkles, Accessibility, Leaf, Sun, Armchair,
  Footprints, Clock, Users, AlertTriangle, Store,
} from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { formatWalk } from '../utils/geo.js'
import { placeMeetsProfile } from '../utils/mobilityRules.js'
import { needsLabel, isStandard } from '../utils/needs.js'
import { CATEGORY_LABEL, spendLabel, PlaceNotes, WebsiteLink, AddressLine, SourceInfo, EntranceLine, ProgressLines } from './ui.jsx'
import { CATEGORY_ICON, CardBack, useReportHistory } from './SwipeCard.jsx'
import { usePlacePhoto } from '../api/photos.js'

const SWIPE_THRESHOLD = 100

/**
 * Card artwork with depth: a real photo (Wikipedia/Commons or backend `image_url`) on its
 * own layer that moves against the drag (parallax) and slowly zooms, or layered gradient
 * art when there is no photo. `depthX` is a motion value in px.
 */
export function PlaceArt({ place, photo, depthX, className = '' }) {
  const Icon = CATEGORY_ICON[place.category] || Sparkles
  if (photo?.url) {
    return (
      <motion.div className={`absolute -inset-[7%] ${className}`} style={{ x: depthX }} aria-hidden>
        <img src={photo.url} alt="" draggable={false} className="yp-photo yp-kenburns h-full w-full object-cover" />
      </motion.div>
    )
  }
  return (
    <div className={`yp-art relative h-full w-full overflow-hidden bg-linear-to-br ${place.header_gradient} ${className}`} aria-hidden>
      <div className="absolute -left-1/4 -top-1/4 h-3/4 w-3/4 rounded-full bg-white/35 blur-3xl" />
      <div className="absolute -bottom-1/4 -right-1/4 h-2/3 w-2/3 rounded-full bg-black/30 blur-3xl" />
      <motion.span className="absolute inset-0" style={{ x: depthX }}>
        <Icon className="absolute left-1/2 top-[34%] h-[46%] w-[46%] -translate-x-1/2 -translate-y-1/2 text-white/45 drop-shadow-[0_20px_40px_rgba(0,0,0,.25)]" strokeWidth={1} />
      </motion.span>
      <div className="yp-grain absolute inset-0 opacity-[.18] mix-blend-overlay" />
    </div>
  )
}

function Tag({ Icon, children }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[13px] font-medium text-[#fef5d9] ring-1 ring-gold-200/30 backdrop-blur-md">
      {Icon && <Icon size={13} aria-hidden />} {children}
    </span>
  )
}

function tagsFor(place) {
  const a = place.accessibility || {}
  const out = []
  if (place.is_hidden_gem) out.push({ Icon: Gem, text: 'Hidden gem' })
  if (place.tags?.includes('family-run')) out.push({ Icon: Users, text: 'Family-run' })
  if (a.wheelchair === 'yes') out.push({ Icon: Accessibility, text: 'Wheelchair: reported OK' })
  else if (a.step_free_entry) out.push({ Icon: Accessibility, text: 'Step-free' })
  if (a.shade) out.push({ Icon: Sun, text: 'Shade' })
  if (a.seating) out.push({ Icon: Armchair, text: 'Seating' })
  for (const t of place.tags || []) {
    if (['store', 'family-run'].includes(t)) continue
    out.push({ text: t.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()) })
  }
  return out.slice(0, 4)
}

const ImmersiveCard = forwardRef(function ImmersiveCard(
  { place, mode, profile, isTop, stackIndex = 0, progress = null, onSwiped, onDragX, onDetails, onFlip, onRoute },
  ref,
) {
  const { openReport } = useApp()
  const x = useMotionValue(0)
  const rotate = useTransform(x, [-300, 300], [-9, 9])
  const tiltY = useTransform(x, [-300, 300], [-18, 18]) // 3D turn while dragging
  const depthX = useTransform(x, [-300, 300], [42, -42]) // photo moves against the drag
  const sheenX = useTransform(x, [-300, 300], ['-60%', '60%'])
  const likeOpacity = useTransform(x, [20, SWIPE_THRESHOLD], [0, 1])
  const nopeOpacity = useTransform(x, [-SWIPE_THRESHOLD, -20], [1, 0])
  const [leaving, setLeaving] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const dragged = useRef(false)

  useMotionValueEvent(x, 'change', (v) => isTop && onDragX?.(v))

  const fly = async (dir) => {
    if (leaving) return
    setLeaving(true)
    navigator.vibrate?.(dir === 'right' ? [12, 40, 12] : 10)
    await animate(x, dir === 'right' ? 560 : -560, { duration: 0.3, ease: [0.4, 0, 1, 1] })
    onSwiped?.(dir)
  }
  const flip = () => { setFlipped((f) => !f); onFlip?.() }
  useImperativeHandle(ref, () => ({ swipe: fly, flip }), [leaving]) // eslint-disable-line react-hooks/exhaustive-deps

  const photo = usePlacePhoto(place, stackIndex < 2)
  const region = useRegion()
  const history = useReportHistory(place, isTop)
  const fit = placeMeetsProfile(place, profile)
  const Icon = CATEGORY_ICON[place.category] || Sparkles
  const isStore = place.tags?.includes('store')
  const area = place.area || place.locality || regionLabel(region, 'fallback_area') // backend may send a neighbourhood
  const capped = place.at_calm_limit
  const reportCount = history?.length || 0

  // Cards behind the top one: a peeking full card, then a frosted glass panel (like the reference).
  if (stackIndex >= 2) {
    return (
      <motion.div aria-hidden className="absolute inset-0 rounded-[34px] bg-white/[.07] ring-1 ring-white/15 backdrop-blur-xl"
        initial={false} animate={{ scale: 0.88, y: -26, opacity: 0.8 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }} style={{ zIndex: 1 }} />
    )
  }

  return (
    <motion.article
      aria-label={`${place.name}${flipped ? ', reports and info' : ''}`}
      className="absolute inset-0 select-none"
      style={{ x: isTop ? x : 0, rotate: isTop ? rotate : 0, rotateY: isTop ? tiltY : 0, zIndex: 10 - stackIndex, touchAction: isTop ? 'pan-y' : 'auto', transformPerspective: 1100 }}
      initial={false}
      animate={{ scale: stackIndex ? 0.94 : 1, y: stackIndex ? -13 : 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 280, damping: 26 }}
      drag={isTop && !leaving && !flipped ? 'x' : false}
      dragSnapToOrigin
      dragElastic={0.9}
      onDragStart={() => { dragged.current = true }}
      onDragEnd={(_, info) => {
        setTimeout(() => { dragged.current = false }, 50)
        if (info.offset.x > SWIPE_THRESHOLD || info.velocity.x > 650) fly('right')
        else if (info.offset.x < -SWIPE_THRESHOLD || info.velocity.x < -650) fly('left')
      }}
    >
      <motion.div className="relative h-full w-full" style={{ transformStyle: 'preserve-3d' }}
        animate={{ rotateY: flipped ? 180 : 0 }} transition={{ type: 'spring', stiffness: 160, damping: 20 }}>

        {/* ===================== FRONT ===================== */}
        <div className="absolute inset-0 overflow-hidden rounded-[34px] bg-black shadow-[0_30px_60px_-20px_rgba(0,0,0,.8)] ring-1 ring-white/15" style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', pointerEvents: flipped ? 'none' : 'auto' }} aria-hidden={flipped}>
          <button type="button" tabIndex={isTop ? 0 : -1} aria-label="Flip card to see reports and info"
            onClick={() => !dragged.current && flip()} className="absolute inset-0 block cursor-pointer">
            <PlaceArt place={place} photo={photo} depthX={isTop ? depthX : 0} />
          </button>
          {/* glass sheen that slides across as the card turns */}
          {isTop && <motion.div aria-hidden className="pointer-events-none absolute inset-y-0 -left-1/4 w-[150%] bg-linear-to-r from-transparent via-white/14 to-transparent mix-blend-soft-light" style={{ x: sheenX }} />}
          {stackIndex > 0 && <div className="pointer-events-none absolute inset-0 bg-black/35" />}

          {isTop && progress != null && <ProgressLines progress={progress} className="absolute inset-x-5 top-3" />}
          {/* top chips */}
          <div className="pointer-events-none absolute inset-x-4 top-6 flex items-start justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/20 backdrop-blur-md">
              {isStore ? <Store size={13} aria-hidden /> : <Icon size={13} aria-hidden />} {place.stay_type || place.collections?.[0] || CATEGORY_LABEL[place.category]}
            </span>
            <span className="flex flex-col items-end gap-1.5">
            {isTop && <EntranceLine place={place} glass small className="pointer-events-auto" />}
            {place.data_status !== 'demo' && place.data_status !== 'verified' && isTop && (
              <SourceInfo status={place.data_status} sourceLabel={place.source_label} updatedAt={place.updated_at} glass
                className={`pointer-events-auto inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 backdrop-blur-md ${
                  place.data_status === 'verified' ? 'bg-emerald-500/30 text-emerald-50 ring-emerald-300/40'
                    : place.data_status === 'community' ? 'bg-amber-500/30 text-amber-50 ring-amber-300/40'
                      : 'bg-orange-500/30 text-orange-50 ring-orange-300/40'}`} />
            )}
            </span>
          </div>

          {photo?.credit && (
            <a href={photo.link || undefined} target="_blank" rel="noopener noreferrer" tabIndex={isTop ? 0 : -1}
              className="absolute left-4 top-[60px] max-w-[60%] break-words rounded-full bg-black/30 px-2 py-0.5 text-[10px] text-white/75 backdrop-blur-md">
              Photo: {photo.credit}
            </a>
          )}

          {/* drag badges */}
          {isTop && (
            <>
              <motion.span style={{ opacity: likeOpacity }} className="pointer-events-none absolute left-5 top-16 -rotate-12 rounded-2xl border-[3px] border-gold-300 bg-black/30 px-4 py-1.5 text-2xl font-black tracking-wider text-gold-300 backdrop-blur">SAVE</motion.span>
              <motion.span style={{ opacity: nopeOpacity }} className="pointer-events-none absolute right-5 top-16 rotate-12 rounded-2xl border-[3px] border-rose-400 bg-black/30 px-4 py-1.5 text-2xl font-black tracking-wider text-rose-400 backdrop-blur">SKIP</motion.span>
            </>
          )}

          {/* bottom scrim + content */}
          {/* taller, denser scrim so the name, area and price stay readable on bright photos */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[80%] bg-[linear-gradient(to_top,rgba(4,22,17,.97)_0%,rgba(4,22,17,.9)_42%,rgba(6,32,26,.6)_68%,transparent_100%)]" />
          <div className="card-legible pointer-events-none absolute inset-x-0 bottom-0 p-5 pb-4 [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_input]:pointer-events-auto">
            <div className="flex items-center justify-between gap-2">
              <p className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-white/85">
                <MapPin size={14} className="shrink-0" aria-hidden /> <span className="break-words">{area}, {formatWalk(place.distance_m, profile)}</span>
              </p>
            </div>
            <h2 className="mt-1 flex flex-wrap items-baseline gap-x-2.5 text-[36px] leading-[1.02] text-[#fffaf0]">
              <span>{place.name}</span>
              <span className="font-sans text-[22px] font-light text-gold-200">{mode === 'quiet' ? `${place.peace_score}/10` : spendLabel(place.est_spend_inr)}</span>
              
            </h2>
            {isTop && <AddressLine place={place} glass className="mt-1.5" />}
            {isTop && <PlaceNotes place={place} glass className="mt-1.5" />}
            {place.website && isTop && <WebsiteLink place={place} glass className="mt-2" />}

            {capped ? (
              <p className="mt-2 flex items-start gap-1.5 text-sm text-teal-100"><Leaf size={15} className="mt-0.5 shrink-0" aria-hidden />At its calm limit today{place.calm_alternative ? `. Try ${place.calm_alternative.name}` : ''}.</p>
            ) : (
              <>
                {!isStandard(profile) && (
                  <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold backdrop-blur-md ${fit.ok ? 'bg-gold-300/20 text-gold-100 ring-1 ring-gold-200/40' : 'bg-rose-500/25 text-rose-50 ring-1 ring-rose-300/40'}`}>
                    {fit.ok ? <Accessibility size={13} aria-hidden /> : <AlertTriangle size={13} aria-hidden />}
                    {fit.ok ? `Works for ${needsLabel(profile, { short: true })}` : fit.reason}
                  </p>
                )}
                {mode === 'quiet' && (
                  <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/80">
                    <span className="inline-flex items-center gap-1"><Clock size={12} aria-hidden />Quiet {place.quiet_hours}</span>
                    {place.local_vouches > 0 && <span className="inline-flex items-center gap-1"><Users size={12} aria-hidden />{place.local_vouches} locals vouch</span>}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {tagsFor(place).map((t) => <Tag key={t.text} Icon={t.Icon}>{t.text}</Tag>)}
                  {place.accessibility?.effort === 'tiring' && <Tag Icon={Footprints}>Tiring</Tag>}
                </div>
              </>
            )}

            {/* round glass actions, inside the card */}
            {isTop && (
              <div className="mt-4 flex items-center justify-between gap-3">
                <RoundBtn label="Skip (left arrow)" onClick={() => fly('left')}><X size={24} strokeWidth={2.5} aria-hidden /></RoundBtn>
                <RoundBtn label={`Reports and info${reportCount ? `, ${reportCount} reports` : ''} (up arrow)`} onClick={flip} badge={reportCount}><Flag size={21} aria-hidden /></RoundBtn>
                <RoundBtn label="Get there, show the route" onClick={onRoute}><Navigation size={21} aria-hidden /></RoundBtn>
                <RoundBtn label="Save (right arrow)" onClick={() => fly('right')} accent><Heart size={24} fill="currentColor" aria-hidden /></RoundBtn>
              </div>
            )}
          </div>
        </div>

        {/* ===================== BACK ===================== */}
        <CardBack place={place} history={history} flipped={flipped} flip={flip} openReport={openReport} onDetails={onDetails} radius="rounded-[34px]" />
      </motion.div>
    </motion.article>
  )
})

export default ImmersiveCard

function RoundBtn({ children, label, onClick, badge = 0, accent = false }) {
  return (
    <motion.button type="button" onClick={onClick} aria-label={label} whileTap={{ scale: 0.88 }}
      className={`relative grid h-[58px] w-[58px] place-items-center rounded-full ring-1 backdrop-blur-xl transition-colors ${
        accent ? 'bg-gold-500 text-brand-900 ring-gold-200 shadow-[0_8px_24px_-6px_rgba(204,174,127,.6)]' : 'bg-white/12 text-gold-100 ring-gold-200/30 hover:bg-white/20'}`}>
      {children}
      {badge > 0 && (
        <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#8c2f39] px-1 text-[11px] font-bold text-white ring-2 ring-black">{badge}</span>
      )}
    </motion.button>
  )
}
