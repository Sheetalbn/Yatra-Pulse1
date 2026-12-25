// Trusted contacts for the Safety screen. Kept on this device only (localStorage), never sent to our servers.
import { useSyncExternalStore } from 'react'

const KEY = 'yp:safety:contacts'
export const MAX_CONTACTS = 10
const listeners = new Set()
let cache = null

function read() {
  if (cache) return cache
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    cache = Array.isArray(v) ? v.filter((c) => c && c.id && c.name && c.phone) : []
  } catch { cache = [] }
  return cache
}
function write(list) {
  cache = list
  try { localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* private mode: kept for this visit only */ }
  listeners.forEach((l) => l())
}

/**
 * A phone number in international form ("+919876543210") or null if it can't be a real number.
 * Indian numbers may be typed as 10 digits, 0 + 10 digits or 91 + 10 digits; other countries need their + code.
 */
export function normalizePhone(input) {
  const raw = String(input || '').trim()
  if (!raw) return null
  const plus = raw.startsWith('+') || raw.startsWith('00')
  let d = raw.replace(/\D/g, '')
  if (raw.startsWith('00')) d = d.slice(2)
  if (plus) return d.length >= 8 && d.length <= 15 ? `+${d}` : null
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  return d.length === 10 && /^[6-9]/.test(d) ? `+91${d}` : null
}

/** "+91 98765 43210" for display. */
export function formatPhone(e164) {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164 || '')
  return m ? `+91 ${m[1]} ${m[2]}` : e164 || ''
}

export function contacts() { return read() }

/** → { ok: true, contact } or { ok: false, error } */
export function addContact({ name, phone, relation }) {
  const n = String(name || '').trim().slice(0, 60)
  const p = normalizePhone(phone)
  if (!n) return { ok: false, error: 'Add a name.' }
  if (!p) return { ok: false, error: 'That phone number doesn\'t look right. Use 10 digits for an Indian mobile, or + and the country code.' }
  const list = read()
  if (list.some((c) => c.phone === p)) return { ok: false, error: 'This number is already saved.' }
  if (list.length >= MAX_CONTACTS) return { ok: false, error: `You can save up to ${MAX_CONTACTS} contacts.` }
  const contact = { id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: n, phone: p, relation: String(relation || '').trim().slice(0, 30) || null }
  write([...list, contact])
  return { ok: true, contact }
}

export function removeContact(id) { write(read().filter((c) => c.id !== id)) }

export function useContacts() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, read, () => [])
}

/** Tests only. */
export function _resetContacts() { cache = null }
