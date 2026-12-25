// Sign-in through Supabase Auth (used when VITE_FEATURE_SUPABASE is on and the project is configured).
// Google sign-in is handled by Supabase: it checks Google's token, creates the account on first sign-in and keeps the
// session (refreshing it) in the browser. Passwords never touch our code or the device storage.
import { getClient, migrateGuestData, fetchSavedIds, deleteMyAccount, dropQueue, queueFor } from './repo.js'

const PRIVATE_KEYS = ['yp:saved', 'yp:trip', 'yp:trip_start', 'yp:swipes', 'yp:profile', 'yp:home_town', 'yp:swipe_history']

export const toUser = (u) => ({
  id: u.id,
  name: u.user_metadata?.full_name || u.user_metadata?.name || (u.email ? u.email.split('@')[0] : 'Traveller'),
  email: u.email || '',
  email_verified: Boolean(u.email_confirmed_at),
  avatar: u.user_metadata?.avatar_url || '',
  providers: u.app_metadata?.providers || [],
  has_password: (u.app_metadata?.providers || []).includes('email'),
})

const fail = (error) => {
  if (!error) return
  const e = new Error(error.message || 'Sign-in failed')
  e.status = error.status
  throw e
}

export async function sbSignIn(email, password) {
  const c = await getClient()
  const { data, error } = await c.auth.signInWithPassword({ email: String(email).trim().toLowerCase(), password })
  fail(error)
  return data.session
}

export async function sbGoogle() {
  const c = await getClient()
  const { error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + window.location.pathname } })
  fail(error) // the browser now goes to Google and comes back signed in
}

export async function sbForgot(email) {
  const c = await getClient()
  const { error } = await c.auth.resetPasswordForEmail(String(email).trim().toLowerCase(), { redirectTo: window.location.origin + window.location.pathname + '#profile' })
  fail(error)
  return 'sent'
}

/** Sign out and remove everything private from this device (queue, saved ids, trips, profile copies). */
export async function sbSignOut() {
  const c = await getClient()
  dropQueue()
  try { PRIVATE_KEYS.forEach((k) => localStorage.removeItem(k)) } catch { /* ignore */ }
  try { if ('caches' in window) await caches.delete('yp-user') } catch { /* ignore */ }
  await c?.auth.signOut()
}

export async function sbDeleteAccount() {
  await deleteMyAccount()
  await sbSignOut()
}

/** Guest data on this device → the account, once; then the account's saved places become the device copy. */
export async function adoptGuestData(readLocal, writeSaved) {
  const local = readLocal()
  if (local.saved.length || local.swipes.length) {
    try { await migrateGuestData(local) } catch { /* retried on next sign-in: guest_migrated_at stays empty on failure */ }
  }
  try { writeSaved(await fetchSavedIds()) } catch { /* offline: keep the device copy */ }
}

/**
 * Keeps the app's session in step with Supabase. onSession(sessionOrNull) is called on sign-in, refresh and sign-out.
 */
export async function watchAuth(onSession) {
  const c = await getClient()
  if (!c) return () => {}
  const { data } = await c.auth.getSession()
  onSession(data.session)
  const sub = c.auth.onAuthStateChange((_event, session) => onSession(session))
  return () => sub.data.subscription.unsubscribe()
}

export { queueFor }
