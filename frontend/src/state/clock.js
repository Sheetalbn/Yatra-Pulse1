// Real-time clock in the region's time (every region pack uses IST, Asia/Kolkata; the pack validator
// enforces it, since these formatters are built once), shared by the whole app.
// One timer for everyone: it ticks on the second (or minute) boundary and pauses
// while the tab is hidden, then catches up as soon as it's visible again.
import { useEffect, useState } from 'react'
import { defaultPack } from '../regions/registry.js'

export const CITY_TZ = defaultPack().timezone // 'Asia/Kolkata'

const listeners = new Set()
let timer = 0
function tick() {
  const now = new Date()
  listeners.forEach((fn) => fn(now))
  timer = setTimeout(tick, 1000 - (now.getMilliseconds() % 1000) + 5)
}
function start() { if (!timer && listeners.size) tick() }
function stop() { clearTimeout(timer); timer = 0 }
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()))
}

/**
 * Current time, re-rendering every second ('second') or only when the minute changes ('minute').
 */
export function useNow(every = 'second') {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let lastMin = Math.floor(Date.now() / 60000)
    const fn = (d) => {
      if (every === 'minute') {
        const m = Math.floor(d.getTime() / 60000)
        if (m === lastMin) return
        lastMin = m
      }
      setNow(d)
    }
    listeners.add(fn)
    if (!document.hidden) start()
    return () => { listeners.delete(fn); if (!listeners.size) stop() }
  }, [every])
  return now
}

const partsFmt = new Intl.DateTimeFormat('en-GB', { timeZone: CITY_TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
const timeFmt = new Intl.DateTimeFormat('en-IN', { timeZone: CITY_TZ, hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true })
const shortFmt = new Intl.DateTimeFormat('en-IN', { timeZone: CITY_TZ, hour: 'numeric', minute: '2-digit', hour12: true })
const dateFmt = new Intl.DateTimeFormat('en-IN', { timeZone: CITY_TZ, weekday: 'short', day: 'numeric', month: 'short' })

/** { h, m, s, minutes } in Puducherry time — minutes since midnight, for bus timetables. */
export function cityParts(d = new Date()) {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]))
  const h = Number(p.hour) % 24
  const m = Number(p.minute)
  return { h, m, s: Number(p.second), minutes: h * 60 + m }
}
/** "HH:MM" (24 h) in Puducherry time, for <input type="time">. */
export const cityHHMM = (d = new Date()) => {
  const { h, m } = cityParts(d)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
const ampm = (s) => s.replace(/\s?(am|pm)$/i, (x) => ` ${x.trim().toUpperCase()}`)
export const cityTime = (d = new Date(), seconds = true) => ampm((seconds ? timeFmt : shortFmt).format(d))
export const cityDate = (d = new Date()) => dateFmt.format(d)
