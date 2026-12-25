// One path for every swipe decision, whether it came from a drag, a button or the keyboard.
// - applies the change on the device at once (optimistic), so the deck never waits for the network
// - signed in with Supabase: queues record_swipe / undo_swipe (durable, idempotent, retried)
// - guest: keeps the decision on the device with its client id, so it can move into the account on sign-in
// - keeps an undo history; undo reverses the local change and the server change (or cancels it if not sent yet)
import { LS } from '../api/client.js'
import { currentQueue } from './repo.js'

const HISTORY_KEY = 'swipe_history'
const MAX_HISTORY = 50
const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`)

export function createDecisions({ getSaved, setSaved, storage = LS }) {
  let history = storage.get(HISTORY_KEY, [])
  const keep = () => storage.set(HISTORY_KEY, history.slice(-MAX_HISTORY))

  function decide(destinationId, decision) {
    if (decision !== 'save' && decision !== 'skip') throw new Error(`Unknown decision ${decision}`)
    const wasSaved = getSaved().includes(destinationId)
    const client_id = uuid()
    if (decision === 'save' && !wasSaved) setSaved((s) => (s.includes(destinationId) ? s : [...s, destinationId]))
    const entry = { client_id, destination_id: destinationId, decision, wasSaved, at: new Date().toISOString() }
    history.push(entry)
    keep()
    const q = currentQueue()
    if (q) { q.add('swipe', { destination_id: destinationId, decision, client_id }); q.flush() }
    else {
      const guest = storage.get('swipes', [])
      guest.push({ client_id, destination_id: destinationId, decision, at: entry.at })
      storage.set('swipes', guest.slice(-500))
    }
    return entry
  }

  /** → the undone entry, or null when there is nothing to undo. */
  function undo() {
    const entry = history.pop()
    if (!entry) return null
    keep()
    if (entry.decision === 'save' && !entry.wasSaved) setSaved((s) => s.filter((x) => x !== entry.destination_id))
    const q = currentQueue()
    if (q) {
      q.cancelOrAdd('undo', { client_id: entry.client_id }, (i) => i.type === 'swipe' && i.payload.client_id === entry.client_id)
      q.flush()
    } else {
      storage.set('swipes', storage.get('swipes', []).filter((s) => s.client_id !== entry.client_id))
    }
    return entry
  }

  return { decide, undo, canUndo: () => history.length > 0, history: () => history.slice() }
}

/** What a guest has on this device, in the shape migrate_guest_data expects. */
export const guestPayload = (storage = LS) => ({
  saved: storage.get('saved', []),
  swipes: storage.get('swipes', []).filter((s) => s.client_id && s.destination_id && (s.decision === 'save' || s.decision === 'skip')),
})
