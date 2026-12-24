// Accounts: sign in, create account, Google/Facebook, and profile settings —
// all against the shared FastAPI backend (see docs/API_CONTRACT.md → "Accounts").
//
// We do NOT build authentication here. If the backend has no /auth or /me yet,
// the app keeps a SAMPLE account on this device only and labels it as such.
// Passwords are never stored on the device.
import { useSyncExternalStore } from 'react'
import { http, withFallback } from './http.js'
import { SOCIAL } from './social.js'
import { supabaseOn } from '../data/repo.js'

// With Supabase switched on (VITE_FEATURE_SUPABASE), sign-in goes through Supabase Auth instead of /auth/*.
const sb = () => import('../data/supabaseAuth.js')

const KEY = 'yp:auth'
const listeners = new Set()

function read() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (s?.kind === 'user') return { ...s, user: normUser(s.user || {}) } // upgrade accounts saved by older versions
    return s?.kind === 'guest' ? s : null
  } catch { return null }
}
function write(next) {
  session = next
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch { /* private mode or full storage */ }
  listeners.forEach((fn) => fn())
}

/** { kind: 'user' | 'guest', user?: User, token?: string, sample?: boolean } | null */
export const getSession = () => session
export function useSession() {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn) }, getSession, getSession)
}

/* ------------------------------ validation ------------------------------ */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
export const isEmail = (v) => EMAIL.test(String(v || '').trim())

/** Indian 10-digit mobiles get +91; others need a + and country code. → '+919876543210' | null */
export function normalizePhone(v) {
  const d = String(v || '').replace(/[\s()-]/g, '')
  if (!d) return ''
  if (/^[6-9]\d{9}$/.test(d)) return `+91${d}`
  if (/^0[6-9]\d{9}$/.test(d)) return `+91${d.slice(1)}`
  if (/^\+[1-9]\d{7,14}$/.test(d)) return d
  return null
}

export function validate({ mode, name, email, password }) {
  if (mode === 'signup' && !String(name || '').trim()) return 'Please enter your name.'
  if (!isEmail(email)) return 'Please enter a valid email address.'
  if (!password) return 'Please enter your password.'
  if (mode === 'signup' && password.length < 8) return 'Use at least 8 characters for your password.'
  return ''
}

/* ------------------------------- shapes ------------------------------- */

const DEFAULT_PREFS = { needs: [], group: 2, food: 'budget' }

function normUser(u = {}, extra = {}) {
  return {
    id: String(u.id ?? u.email ?? ''),
    name: u.name || u.full_name || (u.email ? u.email.split('@')[0] : 'Traveller'),
    email: u.email || '',
    email_verified: Boolean(u.email_verified),
    phone: u.phone || '',
    phone_verified: Boolean(u.phone_verified),
    avatar: u.avatar_url || u.avatar || '',
    providers: Array.isArray(u.providers) ? u.providers : [],
    has_password: u.has_password !== false,
    // personal details (all optional, private to the user)
    age: u.age == null || u.age === '' ? '' : Number(u.age),
    gender: u.gender || '',
    nationality: u.nationality || '',
    language: u.language || '',
    home_city: u.home_city || '',
    emergency_name: u.emergency_name || '',
    emergency_phone: u.emergency_phone || '',
    prefs: { ...DEFAULT_PREFS, ...(u.prefs || {}) },
    ...extra,
  }
}

let session = read()

function fromBackend(res) {
  if (!res?.access_token && !res?.token) throw new Error('The server did not return a sign-in token.')
  return { kind: 'user', sample: false, token: res.access_token || res.token, user: normUser(res.user) }
}

const sample = (user) => ({ kind: 'user', sample: true, user: normUser(user) })

/* ------------------------------- sign in ------------------------------- */

export async function signIn({ email, password }) {
  if (supabaseOn()) { await (await sb()).sbSignIn(email, password); return session }
  const e = String(email).trim().toLowerCase()
  const s = await withFallback(
    'auth/login',
    async () => fromBackend(await http('/auth/login', { method: 'POST', body: { email: e, password } })),
    async () => sample({ id: `sample-${e}`, email: e, has_password: true }),
  )
  write(s)
  return s
}

export async function signUp({ name, email, password }) {
  const e = String(email).trim().toLowerCase()
  const n = String(name).trim()
  const s = await withFallback(
    'auth/register',
    async () => fromBackend(await http('/auth/register', { method: 'POST', body: { name: n, email: e, password } })),
    async () => sample({ id: `sample-${e}`, name: n, email: e, has_password: true }),
  )
  write(s)
  return s
}

/**
 * Google or Facebook. Must be called straight from a click (the provider opens a pop-up).
 * The backend verifies the provider's token (POST /auth/social) and returns our session.
 */
export async function socialSignIn(provider) {
  if (supabaseOn() && provider === 'google') { await (await sb()).sbGoogle(); return session }
  const got = await SOCIAL[provider].signIn()
  const s = await withFallback(
    'auth/social',
    async () => fromBackend(await http('/auth/social', { method: 'POST', body: { provider, access_token: got.access_token } })),
    async () => sample({
      id: `sample-${provider}-${got.profile.email || got.profile.name}`,
      name: got.profile.name, email: got.profile.email, email_verified: Boolean(got.profile.email),
      avatar: got.profile.avatar, providers: [provider], has_password: false,
    }),
  )
  write(s)
  return s
}

/** → 'sent' | 'sample' */
export async function forgotPassword(email) {
  if (supabaseOn()) return (await sb()).sbForgot(email)
  return withFallback(
    'auth/forgot-password',
    async () => { await http('/auth/forgot-password', { method: 'POST', body: { email: String(email).trim().toLowerCase() } }); return 'sent' },
    async () => 'sample',
  )
}

export const continueAsGuest = () => write({ kind: 'guest' })
export const signOut = () => {
  if (supabaseOn() && session?.kind === 'user') sb().then((m) => m.sbSignOut()).catch(() => {}) // Supabase event then clears the session
  write(null)
}

/** Supabase session → the app's session (called by the auth watcher in AppContext). */
export function adoptSupabaseSession(sbSession, toUser) {
  if (!sbSession) { if (session?.kind === 'user' && !session.sample) write(null); return }
  write({ kind: 'user', sample: false, provider: 'supabase', token: sbSession.access_token, user: normUser(toUser(sbSession.user)) })
}

/* --------------------------- profile settings --------------------------- */

const setUser = (user) => write({ ...session, user })
const requireUser = () => {
  if (session?.kind !== 'user') throw new Error('Please sign in first.')
  return session
}

/** Refresh the profile from the server (GET /me). */
export async function loadProfile() {
  const s = requireUser()
  const user = await withFallback('me', async () => normUser(await http('/me')), async () => s.user)
  if (!s.sample) setUser(user)
  return user
}

/**
 * Save profile fields. patch: { name?, email?, phone?, avatar?, prefs? }
 * → { user, pending: { email?: string, phone?: string } } — a pending email/phone
 *   only takes effect after the user confirms it (email link / SMS code).
 */
export async function updateProfile(patch) {
  const s = requireUser()
  const body = { ...patch }
  if ('avatar' in body) { body.avatar_url = body.avatar; delete body.avatar }
  if (s.sample) {
    const user = normUser({ ...s.user, ...patch, avatar_url: patch.avatar ?? s.user.avatar, email_verified: patch.email ? false : s.user.email_verified, phone_verified: patch.phone ? false : s.user.phone_verified })
    setUser(user)
    return { user, pending: {} }
  }
  const res = await withFallback('me/update', async () => http('/me', { method: 'PATCH', body }), null)
  const user = normUser(res.user || res)
  setUser(user)
  return { user, pending: res.pending || {} }
}

/** Confirm a new mobile number with the SMS code (POST /me/phone/verify). */
export async function verifyPhone(code) {
  const s = requireUser()
  if (s.sample) throw new Error('Phone codes need the Yatra Pulse server.')
  const res = await withFallback('me/phone/verify', async () => http('/me/phone/verify', { method: 'POST', body: { code: String(code).trim() } }), null)
  const user = normUser(res.user || res)
  setUser(user)
  return user
}

export async function changePassword({ current, next }) {
  const s = requireUser()
  if (s.sample) {
    setUser({ ...s.user, has_password: true })
    return 'sample'
  }
  await withFallback('me/password', async () => http('/me/password', { method: 'POST', body: { current_password: current || null, new_password: next } }), null)
  setUser({ ...s.user, has_password: true })
  return 'changed'
}

/** Connect Google/Facebook to this account (POST /me/link). Must run from a click. */
export async function linkProvider(provider) {
  const s = requireUser()
  const got = await SOCIAL[provider].signIn()
  if (s.sample) {
    const providers = [...new Set([...(s.user.providers || []), provider])]
    const user = { ...s.user, providers, avatar: s.user.avatar || got.profile.avatar }
    setUser(user)
    return user
  }
  const res = await withFallback('me/link', async () => http('/me/link', { method: 'POST', body: { provider, access_token: got.access_token } }), null)
  const user = normUser(res.user || res)
  setUser(user)
  return user
}

export async function unlinkProvider(provider) {
  const s = requireUser()
  const left = (s.user.providers || []).filter((p) => p !== provider)
  if (!left.length && !s.user.has_password) throw new Error('Set a password first, so you can still sign in after disconnecting.')
  if (s.sample) {
    const user = { ...s.user, providers: left }
    setUser(user)
    return user
  }
  const res = await withFallback('me/unlink', async () => http(`/me/link/${provider}`, { method: 'DELETE' }), null)
  const user = normUser(res?.user || { ...s.user, providers: left })
  setUser(user)
  return user
}

/** Shrink a chosen photo to 256 px JPEG (data URL) before saving. */
export function resizePhoto(file, size = 256) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('Please choose an image file.'))
    if (file.size > 8 * 1024 * 1024) return reject(new Error('That photo is too large (max 8 MB).'))
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = c.height = size
      const g = c.getContext('2d')
      const k = Math.min(img.width, img.height)
      g.drawImage(img, (img.width - k) / 2, (img.height - k) / 2, k, k, 0, 0, size, size)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Couldn’t read that image.')) }
    img.src = url
  })
}

export async function deleteAccount() {
  const s = requireUser()
  if (supabaseOn() && s.provider === 'supabase') { await (await sb()).sbDeleteAccount(); write(null); return }
  if (!s.sample) await withFallback('me/delete', async () => http('/me', { method: 'DELETE' }), null)
  try { ['yp:saved', 'yp:trip', 'yp:swipes', 'yp:profile'].forEach((k) => localStorage.removeItem(k)) } catch { /* ignore */ }
  write(null)
}
