import { useSyncExternalStore } from 'react'

/** true while the CSS media query matches (e.g. '(max-width: 767px)'). */
export function useMediaQuery(query) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

export const PHONE_QUERY = '(max-width: 767px)'
