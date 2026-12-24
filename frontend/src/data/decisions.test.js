import { describe, it, expect, beforeEach } from 'vitest'
import { createDecisions, guestPayload } from './decisions.js'
import { __setClient, queueFor, dropQueue, currentQueue } from './repo.js'

const store = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)) } }

function harness() {
  let saved = []
  const storage = store()
  const d = createDecisions({ getSaved: () => saved, setSaved: (fn) => { saved = fn(saved) }, storage })
  return { d, storage, saved: () => saved }
}

describe('swipe decisions', () => {
  beforeEach(() => { dropQueue(); __setClient(null) })

  it('save adds to saved at once; skip does not', () => {
    const h = harness()
    h.d.decide('a', 'save')
    h.d.decide('b', 'skip')
    expect(h.saved()).toEqual(['a'])
  })

  it('undo reverses the last decision only', () => {
    const h = harness()
    h.d.decide('a', 'save')
    h.d.decide('b', 'save')
    expect(h.d.undo().destination_id).toBe('b')
    expect(h.saved()).toEqual(['a'])
    h.d.undo()
    expect(h.saved()).toEqual([])
    expect(h.d.undo()).toBe(null)
  })

  it('undo of a save on an already-saved place keeps it saved', () => {
    const h = harness()
    h.d.decide('a', 'save')
    h.d.decide('a', 'save')
    h.d.undo()
    expect(h.saved()).toEqual(['a'])
  })

  it('guest decisions are kept with client ids for migration, and undo removes them', () => {
    const h = harness()
    h.d.decide('a', 'save')
    h.d.decide('b', 'skip')
    h.d.undo()
    h.storage.set('saved', h.saved())
    const p = guestPayload(h.storage)
    expect(p.saved).toEqual(['a'])
    expect(p.swipes.map((s) => s.destination_id)).toEqual(['a'])
    expect(p.swipes[0].client_id).toMatch(/[0-9a-f-]{8,}/)
  })

  it('30 rapid decisions: 30 queued writes, no duplicates; undo of an unsent one cancels it', async () => {
    const sent = []
    __setClient({ rpc: (name, args) => { sent.push([name, args.p_client_id]); return Promise.resolve({ data: {}, error: null }) } })
    const mem = new Map()
    queueFor('u1', { storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }, online: () => false })
    const h = harness()
    for (let i = 0; i < 30; i++) h.d.decide(`p${i}`, i % 3 ? 'skip' : 'save')
    h.d.undo()
    expect(currentQueue().pending()).toBe(29)
    // back online: a fresh queue on the same storage (as after a page reload) sends exactly the 29 survivors
    const { createQueue } = await import('./mutationQueue.js')
    const { executors } = await import('./repo.js')
    const online = createQueue({ scope: 'u1', executors, storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) } })
    await online.flush()
    expect(sent.length).toBe(29)
    expect(new Set(sent.map(([, id]) => id)).size).toBe(29)
  })
})
