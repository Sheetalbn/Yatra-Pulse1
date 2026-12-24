import { describe, it, expect } from 'vitest'
import { resolveRelease, PHYSICS, initialEngine, reduce } from './engine.js'

const W = 400

describe('release rules', () => {
  it('past 28% of the card width commits in that direction', () => {
    expect(resolveRelease({ x: 0.29 * W, y: 0, vx: 0, vy: 0, width: W })).toBe('right')
    expect(resolveRelease({ x: -0.29 * W, y: 0, vx: 0, vy: 0, width: W })).toBe('left')
    expect(resolveRelease({ x: 0.2 * W, y: 0, vx: 0, vy: 0, width: W })).toBe(null)
  })
  it('a quick flick commits even when short', () => {
    expect(resolveRelease({ x: 40, y: 0, vx: PHYSICS.flickVelocity + 1, vy: 0, width: W })).toBe('right')
    expect(resolveRelease({ x: -40, y: 0, vx: -(PHYSICS.flickVelocity + 1), vy: 0, width: W })).toBe('left')
  })
  it('a flick against the drag direction does not commit', () => {
    expect(resolveRelease({ x: 60, y: 0, vx: -900, vy: 0, width: W })).toBe(null)
  })
  it('a mostly-upward drag opens details', () => {
    expect(resolveRelease({ x: 10, y: -130, vx: 0, vy: -200, width: W })).toBe('up')
  })
})

describe('engine state', () => {
  const ids = ['a', 'b', 'c', 'd']
  it('commit moves through committing → exiting, advance moves to the next card', () => {
    let s = initialEngine(ids)
    s = reduce(s, { type: 'drag' })
    expect(s.phase).toBe('dragging')
    s = reduce(s, { type: 'commit', id: 'a', dir: 'right' })
    expect(s.phase).toBe('exiting')
    expect(s.pendingWrite).toEqual({ id: 'a', decision: 'save' })
    s = reduce(s, { type: 'advance', id: 'a' })
    expect(s.index).toBe(1)
    expect(s.phase).toBe('idle')
  })
  it('a second commit for the same card is ignored (no duplicate writes)', () => {
    let s = reduce(initialEngine(ids), { type: 'commit', id: 'a', dir: 'left' })
    const again = reduce(s, { type: 'commit', id: 'a', dir: 'right' })
    expect(again).toBe(s)
    const twiceAdvanced = reduce(reduce(s, { type: 'advance', id: 'a' }), { type: 'advance', id: 'a' })
    expect(twiceAdvanced.index).toBe(1)
  })
  it('a commit for a card that is not on top is ignored', () => {
    const s = initialEngine(ids)
    expect(reduce(s, { type: 'commit', id: 'c', dir: 'right' })).toBe(s)
  })
  it('release without commit returns to idle through returning', () => {
    let s = reduce(initialEngine(ids), { type: 'drag' })
    s = reduce(s, { type: 'release' })
    expect(s.phase).toBe('returning')
    s = reduce(s, { type: 'settled' })
    expect(s.phase).toBe('idle')
  })
  it('undo brings back the last card and remembers which side it left from', () => {
    let s = initialEngine(ids)
    s = reduce(reduce(s, { type: 'commit', id: 'a', dir: 'right' }), { type: 'advance', id: 'a' })
    s = reduce(reduce(s, { type: 'commit', id: 'b', dir: 'left' }), { type: 'advance', id: 'b' })
    s = reduce(s, { type: 'undo' })
    expect(s.index).toBe(1)
    expect(s.phase).toBe('undoing')
    expect(s.returnFrom).toBe('left')
    s = reduce(s, { type: 'settled' })
    expect(s.phase).toBe('idle')
    expect(reduce(initialEngine(ids), { type: 'undo' }).index).toBe(0) // nothing to undo
  })
  it('30 rapid commits produce 30 distinct decisions and end on the right card', () => {
    const many = Array.from({ length: 35 }, (_, i) => `p${i}`)
    let s = initialEngine(many)
    const writes = []
    for (let i = 0; i < 30; i++) {
      const id = many[s.index]
      s = reduce(s, { type: 'commit', id, dir: i % 2 ? 'left' : 'right' })
      s = reduce(s, { type: 'commit', id, dir: 'right' }) // double-fire from gesture + button
      writes.push(s.pendingWrite)
      s = reduce(s, { type: 'advance', id })
    }
    expect(s.index).toBe(30)
    expect(new Set(writes.map((w) => w.id)).size).toBe(30)
  })
  it('new feed (filters changed) resets the deck', () => {
    let s = reduce(reduce(initialEngine(ids), { type: 'commit', id: 'a', dir: 'right' }), { type: 'advance', id: 'a' })
    s = reduce(s, { type: 'reset', ids: ['x', 'y'] })
    expect(s.index).toBe(0)
    expect(s.ids).toEqual(['x', 'y'])
    expect(s.history).toEqual([])
  })
})
