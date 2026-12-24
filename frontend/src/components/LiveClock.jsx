// Live clock in the region's time (IST for every region pack; Puducherry by default). Ticks every second.
// variant: 'bar' (desktop top bar) · 'compact' (phone header) · 'glass' (phone Discover)
import { Clock } from 'lucide-react'
import { useNow, cityTime, cityDate } from '../state/clock.js'
import { useRegion } from '../regions/current.js'
import { regionLabel } from '../regions/registry.js'

export default function LiveClock({ variant = 'bar', dark = false, className = '' }) {
  const now = useNow('second')
  const time = cityTime(now)
  const date = cityDate(now)
  const label = `${regionLabel(useRegion(), 'clock_place')} time ${time}, ${date}`

  if (variant === 'compact') {
    return (
      <time role="timer" aria-live="off" aria-label={label} dateTime={now.toISOString()}
        className={`whitespace-nowrap text-[13px] font-bold tabular-nums text-gold-100 ${className}`}>
        {cityTime(now, false)}
      </time>
    )
  }
  if (variant === 'glass') {
    return (
      <time role="timer" aria-live="off" aria-label={label} dateTime={now.toISOString()}
        className={`inline-flex items-center gap-1.5 rounded-full bg-black/30 px-2.5 py-1 text-xs font-semibold tabular-nums text-gold-100 ring-1 ring-white/15 backdrop-blur-md ${className}`}>
        <Clock size={12} aria-hidden /> {time}
      </time>
    )
  }
  return (
    <time role="timer" aria-live="off" aria-label={label} dateTime={now.toISOString()}
      className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm ring-1 ${dark ? 'bg-white/5 text-gold-100 ring-gold-500/25' : 'bg-white text-brand-900 ring-gold-200'} ${className}`}>
      <Clock size={15} className={dark ? 'text-gold-300' : 'text-gold-600'} aria-hidden />
      <span className="font-bold tabular-nums">{time}</span>
      <span className={`hidden text-xs xl:inline ${dark ? 'text-gold-100/70' : 'text-slate-500'}`}>{date} · IST</span>
    </time>
  )
}
