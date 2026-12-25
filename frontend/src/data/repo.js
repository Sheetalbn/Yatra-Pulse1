// Supabase data access for everything that belongs to a person. Uses the anon key only; Row Level Security on the
// database decides what each user can read or write. Turned on by VITE_FEATURE_SUPABASE=true plus the project URL and
// anon key; otherwise the app keeps its device-only behaviour (guest mode).
import { FEATURES, SUPABASE_URL, SUPABASE_ANON_KEY } from '../config/env.js'
import { createQueue } from './mutationQueue.js'

let clientPromise = null
let injected = null

/** For tests: use a fake client instead of the real one. */
export function __setClient(c) { injected = c; clientPromise = null }

export const supabaseOn = () => Boolean(injected) || (FEATURES.supabase && Boolean(SUPABASE_URL && SUPABASE_ANON_KEY))

export function getClient() {
  if (injected) return Promise.resolve(injected)
  if (!supabaseOn()) return Promise.resolve(null)
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
    }))
  }
  return clientPromise
}

/** Supabase answers { data, error }; turn an error into a thrown Error the queue understands. */
export function unwrap({ data, error }) {
  if (!error) return data
  const e = new Error(error.message || 'Request failed')
  e.status = error.status || (/^(22|23|P0|42)/.test(error.code || '') ? 400 : undefined)
  e.code = error.code
  if (/fetch|network|Failed to fetch|NetworkError/i.test(error.message || '')) e.network = true
  throw e
}

const call = async (fn) => {
  const c = await getClient()
  if (!c) throw Object.assign(new Error('Not signed in'), { status: 401 })
  try { return unwrap(await fn(c)) } catch (e) {
    if (e instanceof TypeError) throw Object.assign(new Error(e.message), { network: true })
    throw e
  }
}

export const executors = {
  swipe: (p) => call((c) => c.rpc('record_swipe', { p_destination_id: p.destination_id, p_decision: p.decision, p_client_id: p.client_id })),
  undo: (p) => call((c) => c.rpc('undo_swipe', { p_client_id: p.client_id })),
  save: (p) => call((c) => c.from('saved_places').upsert({ destination_id: p.destination_id }, { onConflict: 'user_id,destination_id', ignoreDuplicates: true })),
  unsave: (p) => call((c) => c.from('saved_places').delete().eq('destination_id', p.destination_id)),
}

export const fetchSavedIds = () => call((c) => c.from('saved_places').select('destination_id').order('created_at', { ascending: false }))
  .then((rows) => (rows || []).map((r) => r.destination_id))

export const migrateGuestData = (payload) => call((c) => c.rpc('migrate_guest_data', { p_payload: payload }))
export const deleteMyAccount = () => call((c) => c.rpc('delete_my_account'))

/** One queue per signed-in user; guests have no server queue (their data stays on the device until they sign in). */
let queue = null
export function queueFor(userId, hooks = {}) {
  if (!userId) return null
  if (queue?.scope !== userId) queue = Object.assign(createQueue({ scope: userId, executors, ...hooks }), { scope: userId })
  return queue
}
export const currentQueue = () => queue
export function dropQueue() { queue?.clear(); queue = null }
