// Public sign-in IDs for Google and Facebook.
//
// These are NOT secrets: every website that offers "Sign in with Google" ships its client ID to
// the browser. Google only accepts it from the addresses listed under "Authorized JavaScript
// origins" on the client (for example http://localhost:5173), so a copied ID is useless elsewhere.
// Never put a client SECRET or app SECRET here; those belong on the backend only.
//
// Paste the IDs between the quotes. A value in .env (VITE_GOOGLE_CLIENT_ID / VITE_FACEBOOK_APP_ID)
// still wins over these, so teammates can use their own. Steps: docs/SOCIAL_LOGIN.md
export const GOOGLE_CLIENT_ID = '351498664415-c8jkeoglmfvj8j1r68ice7j3f48u6mil.apps.googleusercontent.com'
export const FACEBOOK_APP_ID = ''
