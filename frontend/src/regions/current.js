// The region the traveller is exploring. With VITE_FEATURE_REGIONS off it is always Puducherry, so the
// app behaves exactly as before. With it on, the choice is kept on this device ('yp:region').
import { useSyncExternalStore } from 'react'
import { FEATURES } from '../config/env.js'
import { DEFAULT_REGION_ID, getPack, isLive } from './registry.js'

const KEY = 'yp:region'

function stored() {
  if (!FEATURES.regions) return DEFAULT_REGION_ID
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    return getPack(v) ? v : DEFAULT_REGION_ID
  } catch {
    return DEFAULT_REGION_ID
  }
}

let id = stored()
const listeners = new Set()

export const currentRegionId = () => id
export const currentRegion = () => getPack(id)
/** True when the current region has no surveyed data yet (planned packs). */
export const isPlannedRegion = () => !isLive(getPack(id))

/** Switch region. Ignored when the feature is off or the id is unknown. Returns whether it changed. */
export function setRegion(next) {
  if (!FEATURES.regions || !getPack(next) || next === id) return false
  id = next
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private mode: keep in memory */ }
  listeners.forEach((fn) => fn())
  return true
}

const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
/** React: the current region pack; re-renders when it changes. */
export function useRegion() {
  const rid = useSyncExternalStore(subscribe, currentRegionId, currentRegionId)
  return getPack(rid)
}
