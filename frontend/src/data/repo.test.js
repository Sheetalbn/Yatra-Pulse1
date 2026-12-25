import { describe, it, expect, beforeEach } from 'vitest'
import { __setClient, executors, unwrap, fetchSavedIds, queueFor, dropQueue } from './repo.js'

// A small in-memory stand-in for the Supabase client, behaving like the real RPCs (idempotent by client id).
function fakeSupabase() {
  const db = { swipes: new Map(), saved: new Set(), calls: [] }
  const ok = (data) => Promise.resolve({ data, error: null })
  return {
    db,
    rpc(name, args) {
      db.calls.push(name)
      if (name === 'record_swipe') {
        if (!['save', 'skip'].includes(args.p_decision)) return Promise.resolve({ data: null, error: { code: '23514', message: 'check' } })
        if (!db.swipes.has(args.p_client_id)) {
          db.swipes.set(args.p_client_id, { ...args, undone: false })
          if (args.p_decision === 'save') db.saved.add(args.p_destination_id)
        }
        return ok(db.swipes.get(args.p_client_id))
      }
      if (name === 'undo_swipe') {
        const s = db.swipes.get(args.p_client_id)
        if (!s) return Promise.resolve({ data: null, error: { code: 'P0001', message: 'swipe not found' } })
        if (!s.undone) { s.undone = true; if (s.p_decision === 'save') db.saved.delete(s.p_destination_id) }
        return ok(s)
      }
      return ok(0)
    },
    from() {
      return { select: () => ({ order: () => ok([...db.saved].map((destination_id) => ({ destination_id }))) }) }
    },
  }
}

const memoryStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) } }

describe('Supabase repository', () => {
  let sb
  beforeEach(() => { sb = fakeSupabase(); __setClient(sb); dropQueue() })

  it('records a save through the queue, once, and it shows up in saved places', async () => {
    const q = queueFor('user-1', { storage: memoryStorage() })
    const p = q.add('swipe', { destination_id: 'white-town', decision: 'save' })
    await q.flush()
    await executors.swipe(p) // a retry of the same client id changes nothing
    expect(sb.db.swipes.size).toBe(1)
    expect(await fetchSavedIds()).toEqual(['white-town'])
  })

  it('undo after sending removes the saved place', async () => {
    const q = queueFor('user-1', { storage: memoryStorage() })
    const p = q.add('swipe', { destination_id: 'arikamedu', decision: 'save' })
    await q.flush()
    q.cancelOrAdd('undo', { client_id: p.client_id }, () => false)
    await q.flush()
    expect(await fetchSavedIds()).toEqual([])
  })

  it('a database check failure is a permanent rejection, not a retry', () => {
    expect(() => unwrap({ data: null, error: { code: '23514', message: 'check' } })).toThrow(expect.objectContaining({ status: 400 }))
    expect(() => unwrap({ data: null, error: { message: 'Failed to fetch' } })).toThrow(expect.objectContaining({ network: true }))
  })

  it('guests have no server queue', () => {
    expect(queueFor(null)).toBe(null)
  })
})
