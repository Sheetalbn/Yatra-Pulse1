// Appearance: 'default' (Ivory & Emerald), 'light' (crisp white) or 'dark'.
// Saved per browser; index.html applies it before the first paint (no flash).
import { useSyncExternalStore } from 'react'

export const THEMES = [
  { id: 'default', label: 'Default', hint: 'Ivory & emerald' },
  { id: 'light', label: 'Light', hint: 'Crisp white' },
  { id: 'dark', label: 'Dark', hint: 'Easy on the eyes at night' },
]
const KEY = 'yp:theme'
const META = { default: '#0f3d33', light: '#0f3d33', dark: '#0c1a16' }
const listeners = new Set()

function read() {
  try {
    const t = localStorage.getItem(KEY)
    return THEMES.some((x) => x.id === t) ? t : 'default'
  } catch {
    return 'default'
  }
}
let current = read()

export function applyTheme(t = current) {
  const el = document.documentElement
  if (t === 'default') delete el.dataset.theme
  else el.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META[t])
}

export function setTheme(t) {
  current = THEMES.some((x) => x.id === t) ? t : 'default'
  try { localStorage.setItem(KEY, current) } catch { /* private mode */ }
  applyTheme(current)
  listeners.forEach((fn) => fn())
}

export const getTheme = () => current
export const useTheme = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn) }, getTheme, getTheme)
