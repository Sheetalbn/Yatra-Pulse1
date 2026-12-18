// People a traveller has hidden in Ask away (Improvements plan §3.3: blocking for social features).
// Their questions, answers and replies are hidden on this device. The server should also stop them
// from replying to you (docs/SECURITY.md); until then this is a personal filter.
import { useSyncExternalStore } from 'react'

const KEY = 'yp:blocked-authors'
const load = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
let blocked = load() // [{ id, name }]
const listeners = new Set()
const save = (next) => {
  blocked = next
  try { localStorage.setItem(KEY, JSON.stringify(blocked)) } catch { /* ignore */ }
  listeners.forEach((fn) => fn())
}
export const getBlocked = () => blocked
export const useBlocked = () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn) }, getBlocked, getBlocked)
export const isBlocked = (author, list = blocked) => Boolean(author?.id) && list.some((b) => b.id === String(author.id))
export function blockAuthor(author) {
  if (!author?.id || isBlocked(author)) return
  save([...blocked, { id: String(author.id), name: author.name || author.display_name || 'Traveller' }])
}
export const unblockAuthor = (id) => save(blocked.filter((b) => b.id !== String(id)))
export const clearBlocked = () => save([])
