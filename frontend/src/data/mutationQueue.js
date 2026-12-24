// Durable, per-user queue for writes (swipes, undo, saves, trip edits).
// Every item is stored on the device first with its own client id (UUID), then sent in order. A retry reuses the same
// client id, so the server can never apply it twice. Network or server errors keep the item; a permanent rejection
// (bad request, conflict) removes it and calls onReject so the screen can undo its optimistic change.

const MAX_ITEMS = 1000
const BACKOFF_MS = [0, 2000, 5000, 15000, 60000]

export const RETRYABLE = (e) => Boolean(e?.network) || !e?.status || e.status === 408 || e.status === 429 || e.status >= 500

const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16) }))

/**
 * scope: user id or 'guest' (each user has a separate queue) · executors: { [type]: async (payload) => any }
 * online(): false skips sending · onReject(item, error) · onChange(items) · storage: localStorage-like
 */
export function createQueue({ scope, executors, storage = globalThis.localStorage, online = () => globalThis.navigator?.onLine !== false,
  onReject = () => {}, onChange = () => {}, now = () => Date.now() }) {
  const key = `yp:mq:${scope}`
  const read = () => { try { const v = JSON.parse(storage.getItem(key) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
  let items = read()
  let running = null
  const save = () => {
    try { storage.setItem(key, JSON.stringify(items.slice(-MAX_ITEMS))) } catch { /* storage full: items stay in memory */ }
    onChange(items)
  }

  function add(type, payload) {
    // client_id: the idempotency key. An undo carries the client id of the swipe it reverses (undo is idempotent too).
    const item = { id: uuid(), type, payload: { ...payload, client_id: payload.client_id || uuid() }, tries: 0, next_at: 0, created_at: now() }
    items.push(item)
    save()
    return item.payload
  }

  /** If an unsent item matches, remove it (the two cancel out) and return true; otherwise queue a new mutation. */
  function cancelOrAdd(type, payload, matches) {
    const i = items.findIndex(matches)
    if (i >= 0 && !items[i].sending) {
      items.splice(i, 1)
      save()
      return true
    }
    add(type, payload)
    return false
  }

  async function runOnce({ force = false } = {}) {
    while (items.length) {
      if (!online()) return
      const item = items[0]
      if (!force && item.next_at > now()) return
      item.sending = true
      try {
        await executors[item.type](item.payload)
        items = items.filter((x) => x.id !== item.id)
        save()
      } catch (e) {
        item.sending = false
        if (RETRYABLE(e)) {
          item.tries += 1
          item.next_at = now() + BACKOFF_MS[Math.min(item.tries, BACKOFF_MS.length - 1)]
          item.last_error = String(e?.message || e)
          save()
          return
        }
        items = items.filter((x) => x.id !== item.id)
        save()
        onReject(item, e)
      }
    }
  }

  /** Sends what it can. Concurrent calls share one run, so nothing is sent twice. */
  function flush(opts) {
    if (!running) running = runOnce(opts).finally(() => { running = null })
    return running
  }

  return {
    add,
    cancelOrAdd,
    flush,
    pending: () => items.length,
    items: () => items.slice(),
    clear() { items = []; try { storage.removeItem(key) } catch { /* ignore */ } onChange(items) },
  }
}
