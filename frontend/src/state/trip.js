// Home town (native place) and the current trip's From → To.
// Signed-in travellers keep their home town on their account (home_city); guests keep it on this device.
import { useSyncExternalStore } from 'react'
import { getSession, updateProfile } from '../api/auth.js'
import { LS } from '../api/client.js'

const listeners = new Set()
const emit = () => listeners.forEach((fn) => fn())
let version = 0
const bump = () => { version++; emit() }
export function useTripStore() {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn) }, () => version, () => version)
}

/* ------------------------------ home town ------------------------------ */

export function getHomeTown() {
  const s = getSession()
  return (s?.kind === 'user' && s.user?.home_city) || LS.get('home_town', '') || ''
}

/** Saves the home town; for an account also on the server. Never throws: the local copy always stays. */
export async function setHomeTown(name) {
  const v = String(name || '').trim().slice(0, 60)
  LS.set('home_town', v)
  LS.set('home_town_asked', true)
  bump()
  const s = getSession()
  if (s?.kind === 'user' && v !== (s.user?.home_city || '')) {
    try { await updateProfile({ home_city: v }) } catch { return { saved: 'device' } }
    return { saved: 'account' }
  }
  return { saved: 'device' }
}

export const homeTownAsked = () => Boolean(LS.get('home_town_asked', false)) || Boolean(getHomeTown())
export function skipHomeTown() { LS.set('home_town_asked', true); bump() }

/* -------------------------------- trip -------------------------------- */

const pad = (n) => String(n).padStart(2, '0')
export const todayIso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export function nextHour(d = new Date()) { return `${pad(Math.min(23, d.getHours() + 1))}:00` }

/** A new, empty trip: From is the home town, To the current destination. */
export const blankTrip = (to) => ({ from: getHomeTown(), to, date: todayIso(), time: nextHour(), started: false })

export const getTrip = () => LS.get('trip_start', null)
export function saveTrip(trip) { LS.set('trip_start', trip); bump() }
export function clearTrip() { LS.set('trip_start', null); bump() }

/** "09:30" → 9.5 */
export const hourOf = (time) => {
  const [h, m] = String(time || '').split(':').map(Number)
  return Number.isFinite(h) ? h + (Number.isFinite(m) ? m / 60 : 0) : 9
}

// Common home towns for the picker (travellers can type any other).
export const TOWNS = ['Chennai', 'Bengaluru', 'Hyderabad', 'Mumbai', 'Delhi', 'Kolkata', 'Pune', 'Coimbatore', 'Madurai',
  'Tiruchirappalli', 'Salem', 'Vellore', 'Villupuram', 'Cuddalore', 'Kanchipuram', 'Thanjavur', 'Tirunelveli', 'Erode',
  'Tiruppur', 'Kochi', 'Thiruvananthapuram', 'Mysuru', 'Puducherry', 'Ahmedabad', 'Jaipur', 'Lucknow', 'Visakhapatnam', 'Tirupati']

/* ---- Destination page after login (flag VITE_FEATURE_DEST_PICKER) ----
 * Asked once per sign-in (kept in sessionStorage, cleared when the traveller signs out). */
const DEST_KEY = 'yp:dest_chosen'
export function destinationChosen() {
  try { return sessionStorage.getItem(DEST_KEY) === '1' } catch { return true }
}
/** Pick where this trip goes: the whole app switches to that place, and a trip starts today from the home town. */
export function chooseDestination(id, setRegion) {
  setRegion(id)
  const prev = getTrip()
  saveTrip({ from: prev?.from || getHomeTown(), to: id, date: prev?.date && prev.date >= todayIso() ? prev.date : todayIso(), time: prev?.time || nextHour(), started: true })
  try { sessionStorage.setItem(DEST_KEY, '1') } catch { /* private mode: the page shows once per load */ }
  bump()
}
/** Show the destination page again (Trip Plan's "Change place"). */
export function reopenDestination() {
  try { sessionStorage.removeItem(DEST_KEY) } catch { /* ignore */ }
  bump()
}
export function forgetDestinationChoice() {
  try { sessionStorage.removeItem(DEST_KEY) } catch { /* ignore */ }
}
