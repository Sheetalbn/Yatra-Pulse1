// Display and interaction preferences (Improvements plan §1.5): text size, reduced motion and a
// list view instead of swiping. Saved on this device only; applied to <html> before React paints.
import { useSyncExternalStore } from 'react'

const KEY = 'yp:a11y'
export const TEXT_SIZES = [
  { id: 'normal', label: 'Standard', scale: '100%' },
  { id: 'large', label: 'Large', scale: '115%' },
  { id: 'larger', label: 'Larger', scale: '130%' },
]
// nearbyPrompts: off by default. When on, and only while the traveller has shared their location,
// the map asks them to reconfirm facts at a place they are standing next to (plan §4.2).
const DEFAULTS = { textSize: 'normal', reduceMotion: false, listView: false, nearbyPrompts: false }

function read() {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) || '{}') || {}) }
  } catch {
    return { ...DEFAULTS }
  }
}
let prefs = read()
const listeners = new Set()

export function systemReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function applyA11yPrefs(p = prefs) {
  if (typeof document === 'undefined') return
  const el = document.documentElement
  const size = TEXT_SIZES.find((t) => t.id === p.textSize) || TEXT_SIZES[0]
  // 'hc' (Senior & Visual Assist) sets its own size; an explicit choice here wins.
  el.style.fontSize = size.id === 'normal' ? '' : size.scale
  el.classList.toggle('yp-reduce-motion', Boolean(p.reduceMotion))
}

export function setA11yPref(key, value) {
  if (!(key in DEFAULTS)) return
  prefs = { ...prefs, [key]: value }
  try { localStorage.setItem(KEY, JSON.stringify(prefs)) } catch { /* private mode */ }
  applyA11yPrefs(prefs)
  listeners.forEach((fn) => fn())
}

export function resetA11yPrefs() {
  prefs = { ...DEFAULTS }
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
  applyA11yPrefs(prefs)
  listeners.forEach((fn) => fn())
}

export const getA11yPrefs = () => prefs
export const useA11yPrefs = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn) }, getA11yPrefs, getA11yPrefs)
/** True when the user chose reduced motion here or in their system settings. */
export const useReducedMotionPref = () => useA11yPrefs().reduceMotion || systemReducedMotion()
