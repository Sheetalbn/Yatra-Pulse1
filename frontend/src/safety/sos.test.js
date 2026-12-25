import { describe, it, expect, beforeEach } from 'vitest'
// node has no localStorage: a small in-memory one for these tests
const store = new Map()
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() }
import { norm, heard, keywordProblem, sosMessage, smsLink, sosSettings, saveSos } from './sos.js'

describe('emergency keyword', () => {
  it('matches whole words, any case, with punctuation; not part of a word', () => {
    expect(heard('Please, BLUE mango! now', 'blue mango')).toBe(true)
    expect(heard('blue mangoes are sweet', 'blue mango')).toBe(false)
    expect(heard('blue', 'blue mango')).toBe(false)
    expect(heard('anything', '')).toBe(false)
  })
  it('works for Tamil words', () => {
    expect(heard('உதவி செய்யுங்கள்', 'உதவி')).toBe(true)
    expect(norm('  Hello,   World!! ')).toBe('hello world')
  })
  it('refuses short or everyday words', () => {
    expect(keywordProblem('ok')).toMatch(/at least 3/)
    expect(keywordProblem('Okay')).toMatch(/everyday/)
    expect(keywordProblem('blue mango')).toBeNull()
    expect(keywordProblem('x'.repeat(41))).toMatch(/under 40/)
  })
})

describe('alert message', () => {
  const fix = { lat: 11.934, lng: 79.83, accuracy: 18, at: Date.parse('2026-12-25T10:00:00Z') }
  it('holds name, number and current location', () => {
    const m = sosMessage({ name: 'Deepthi', phone: '+91 98765 43210', fix, live: true })
    expect(m).toMatch(/^EMERGENCY: Deepthi needs help now/)
    expect(m).toContain('My number: +91 98765 43210')
    expect(m).toContain('https://www.google.com/maps?q=11.934000,79.830000')
    expect(m).toContain('about 18 m')
    expect(m).not.toMatch(/LAST KNOWN/)
  })
  it('says LAST KNOWN for an old fix and "not available" with none; never claims police were told', () => {
    expect(sosMessage({ fix, live: false })).toMatch(/My LAST KNOWN location/)
    const none = sosMessage({})
    expect(none).toMatch(/I need help now/)
    expect(none).toContain('My location: not available.')
    expect(none).not.toMatch(/My number/)
    expect(none).not.toMatch(/police (have been|were) (told|informed|contacted)/i)
  })
  it('builds an SMS link with the body encoded', () => {
    expect(smsLink('+91 98765-43210', 'a & b')).toBe('sms:+919876543210?body=a%20%26%20b')
  })
})

describe('settings', () => {
  beforeEach(() => localStorage.clear())
  it('saves on this device and keeps other fields', () => {
    expect(sosSettings()).toEqual({ keyword: '', silent: false })
    saveSos({ keyword: 'blue mango' })
    saveSos({ silent: true })
    expect(sosSettings()).toEqual({ keyword: 'blue mango', silent: true })
  })
})
