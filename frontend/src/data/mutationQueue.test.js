import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createQueue, RETRYABLE } from './mutationQueue.js'

const memoryStorage = () => {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }
}

describe('mutation queue', () => {
  let storage, sent, fail
  const exec = {
    swipe: async (p) => { if (fail.length) throw fail.shift(); sent.push(['swipe', p]); return { ok: true } },
    undo: async (p) => { if (fail.length) throw fail.shift(); sent.push(['undo', p]) },
  }
  beforeEach(() => { storage = memoryStorage(); sent = []; fail = [] })

  it('sends each mutation once, with its own client id, in order', async () => {
    const q = createQueue({ scope: 'u1', storage, executors: exec })
    const a = q.add('swipe', { destination_id: 'a', decision: 'save' })
    const b = q.add('swipe', { destination_id: 'b', decision: 'skip' })
    expect(a.client_id).not.toBe(b.client_id)
    await q.flush()
    await q.flush()
    expect(sent.map(([, p]) => p.destination_id)).toEqual(['a', 'b'])
    expect(sent[0][1].client_id).toBe(a.client_id)
    expect(q.pending()).toBe(0)
  })

  it('survives a reload: pending items are stored and sent later', async () => {
    const q1 = createQueue({ scope: 'u1', storage, executors: exec, online: () => false })
    q1.add('swipe', { destination_id: 'a', decision: 'save' })
    await q1.flush()
    expect(sent).toEqual([])
    const q2 = createQueue({ scope: 'u1', storage, executors: exec })
    expect(q2.pending()).toBe(1)
    await q2.flush()
    expect(sent.length).toBe(1)
  })

  it('keeps a failed item and retries it with the same client id', async () => {
    const q = createQueue({ scope: 'u1', storage, executors: exec, now: () => 0 })
    const item = q.add('swipe', { destination_id: 'a', decision: 'save' })
    fail.push(Object.assign(new Error('offline'), { network: true }))
    await q.flush()
    expect(q.pending()).toBe(1)
    await q.flush({ force: true })
    expect(sent[0][1].client_id).toBe(item.client_id)
    expect(q.pending()).toBe(0)
  })

  it('drops a permanently rejected item and reports it so the screen can roll back', async () => {
    const onReject = vi.fn()
    const q = createQueue({ scope: 'u1', storage, executors: exec, onReject })
    q.add('swipe', { destination_id: 'gone', decision: 'save' })
    fail.push(Object.assign(new Error('bad'), { status: 400 }))
    await q.flush()
    expect(q.pending()).toBe(0)
    expect(onReject).toHaveBeenCalledWith(expect.objectContaining({ type: 'swipe' }), expect.any(Error))
    expect(RETRYABLE(Object.assign(new Error(), { status: 503 }))).toBe(true)
    expect(RETRYABLE(Object.assign(new Error(), { status: 409 }))).toBe(false)
  })

  it('undo of a swipe that was never sent cancels both, nothing reaches the server', async () => {
    const q = createQueue({ scope: 'u1', storage, executors: exec, online: () => false })
    const a = q.add('swipe', { destination_id: 'a', decision: 'save' })
    const cancelled = q.cancelOrAdd('undo', { client_id: a.client_id }, (i) => i.type === 'swipe' && i.payload.client_id === a.client_id)
    expect(cancelled).toBe(true)
    expect(q.pending()).toBe(0)
  })

  it('undo of a sent swipe is queued as its own mutation', async () => {
    const q = createQueue({ scope: 'u1', storage, executors: exec })
    const a = q.add('swipe', { destination_id: 'a', decision: 'save' })
    await q.flush()
    expect(q.cancelOrAdd('undo', { client_id: a.client_id }, (i) => i.payload.client_id === a.client_id)).toBe(false)
    await q.flush()
    expect(sent.map(([t]) => t)).toEqual(['swipe', 'undo'])
  })

  it('two flushes at the same time never send an item twice', async () => {
    const q = createQueue({ scope: 'u1', storage, executors: exec })
    for (let i = 0; i < 30; i++) q.add('swipe', { destination_id: `p${i}`, decision: i % 2 ? 'save' : 'skip' })
    await Promise.all([q.flush(), q.flush(), q.flush()])
    expect(sent.length).toBe(30)
    expect(new Set(sent.map(([, p]) => p.client_id)).size).toBe(30)
  })

  it('keeps each user separate and clears on sign-out', async () => {
    const q1 = createQueue({ scope: 'u1', storage, executors: exec, online: () => false })
    q1.add('swipe', { destination_id: 'a', decision: 'save' })
    const q2 = createQueue({ scope: 'u2', storage, executors: exec })
    expect(q2.pending()).toBe(0)
    q1.clear()
    expect(createQueue({ scope: 'u1', storage, executors: exec }).pending()).toBe(0)
  })
})
