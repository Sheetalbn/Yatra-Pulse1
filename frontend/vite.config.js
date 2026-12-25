import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// `npm run build:preview` (mode "preview") makes the hosted copy: offline demo with built-in
// data, and no API keys in the bundle, whatever your .env holds. Values set here win over .env.
const PREVIEW_ENV = {
  VITE_API_MODE: 'mock', VITE_DEMO_MODE: 'true', VITE_HOSTED_PREVIEW: 'true', VITE_API_URL: '',
  VITE_GEOAPIFY_TILES_KEY: '', VITE_GEOAPIFY_API_KEY: '', VITE_ORS_API_KEY: '',
  VITE_GOOGLE_CLIENT_ID: '', VITE_FACEBOOK_APP_ID: '', VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '',
}

export default defineConfig(({ mode }) => {
  if (mode === 'preview') Object.assign(process.env, PREVIEW_ENV)
  return {
    plugins: [react(), tailwindcss()],
    base: './',
    // Region packs live in the repo-root regions/ folder, one level above frontend/.
    server: { fs: { allow: ['..'] } },
  }
})
