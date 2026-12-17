// Google and Facebook sign-in in the browser, using each company's official SDK.
//
//  Google   — Google Identity Services token popup (https://accounts.google.com/gsi/client)
//  Facebook — Facebook JS SDK login popup (https://connect.facebook.net/en_US/sdk.js)
//
// Each returns { provider, access_token, profile: { name, email, avatar } }.
// The access token is then sent to OUR backend (POST /auth/social) which must verify it
// with Google/Facebook and return our own session token — see docs/SOCIAL_LOGIN.md.
// Needs VITE_GOOGLE_CLIENT_ID / VITE_FACEBOOK_APP_ID in .env.
import { GOOGLE_CLIENT_ID, FACEBOOK_APP_ID, FACEBOOK_API_VERSION } from '../config/env.js'

export class SocialError extends Error {
  constructor(message, code = 'failed') {
    super(message)
    this.code = code // 'not_configured' | 'cancelled' | 'not_ready' | 'failed'
  }
}

export const socialConfigured = { google: Boolean(GOOGLE_CLIENT_ID), facebook: Boolean(FACEBOOK_APP_ID) }

const scripts = new Map()
function loadScript(src, id) {
  if (scripts.has(src)) return scripts.get(src)
  const p = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.async = true
    s.defer = true
    if (id) s.id = id
    s.onload = () => resolve()
    s.onerror = () => { scripts.delete(src); reject(new SocialError('Couldn’t reach the sign-in service. Check your internet connection.')) }
    document.head.appendChild(s)
  })
  scripts.set(src, p)
  return p
}

/* -------------------------------- Google -------------------------------- */

let googleClient = null
let googlePending = null

/** Load the Google SDK early (on the sign-in page) so the popup opens straight from the click. */
export async function prepareGoogle() {
  if (!GOOGLE_CLIENT_ID || googleClient) return
  await loadScript('https://accounts.google.com/gsi/client')
  const oauth2 = window.google?.accounts?.oauth2
  if (!oauth2) throw new SocialError('Google sign-in didn’t load.')
  googleClient = oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: 'openid email profile',
    callback: async (resp) => {
      const pending = googlePending
      googlePending = null
      if (!pending) return
      if (resp.error || !resp.access_token) return pending.reject(new SocialError('Google sign-in was cancelled.', 'cancelled'))
      try {
        const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${resp.access_token}` } })
        const u = r.ok ? await r.json() : {}
        pending.resolve({ provider: 'google', access_token: resp.access_token, profile: { name: u.name || '', email: u.email || '', avatar: u.picture || '' } })
      } catch {
        pending.resolve({ provider: 'google', access_token: resp.access_token, profile: { name: '', email: '', avatar: '' } })
      }
    },
    error_callback: (err) => {
      const pending = googlePending
      googlePending = null
      pending?.reject(new SocialError(err?.type === 'popup_closed' ? 'Google sign-in was cancelled.' : 'Google sign-in couldn’t open. Allow pop-ups for this site and try again.', 'cancelled'))
    },
  })
}

/** Must be called straight from a click (browsers block pop-ups otherwise). */
export function googleSignIn() {
  if (!GOOGLE_CLIENT_ID) return Promise.reject(new SocialError('Google sign-in isn’t set up on this site yet.', 'not_configured'))
  if (!googleClient) {
    prepareGoogle().catch(() => {})
    return Promise.reject(new SocialError('Google is still loading. Tap the button again in a moment.', 'not_ready'))
  }
  return new Promise((resolve, reject) => {
    googlePending = { resolve, reject }
    googleClient.requestAccessToken({ prompt: 'select_account' })
  })
}

/* ------------------------------- Facebook ------------------------------- */

let fbReady = null

export function prepareFacebook() {
  if (!FACEBOOK_APP_ID) return Promise.resolve()
  if (fbReady) return fbReady
  fbReady = new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      window.FB.init({ appId: FACEBOOK_APP_ID, cookie: false, xfbml: false, version: FACEBOOK_API_VERSION })
      resolve()
    }
    loadScript('https://connect.facebook.net/en_US/sdk.js', 'facebook-jssdk').catch((e) => { fbReady = null; reject(e) })
  })
  return fbReady
}

export function facebookSignIn() {
  if (!FACEBOOK_APP_ID) return Promise.reject(new SocialError('Facebook sign-in isn’t set up on this site yet.', 'not_configured'))
  const FB = window.FB
  if (!FB) {
    prepareFacebook().catch(() => {})
    return Promise.reject(new SocialError('Facebook is still loading. Tap the button again in a moment.', 'not_ready'))
  }
  return new Promise((resolve, reject) => {
    FB.login((resp) => {
      const token = resp?.authResponse?.accessToken
      if (!token) return reject(new SocialError('Facebook sign-in was cancelled.', 'cancelled'))
      FB.api('/me', { fields: 'id,name,email,picture.type(large)' }, (me) => {
        resolve({ provider: 'facebook', access_token: token, profile: { name: me?.name || '', email: me?.email || '', avatar: me?.picture?.data?.url || '' } })
      })
    }, { scope: 'public_profile,email' })
  })
}

export const SOCIAL = {
  google: { label: 'Google', signIn: googleSignIn, prepare: prepareGoogle },
  facebook: { label: 'Facebook', signIn: facebookSignIn, prepare: prepareFacebook },
}
