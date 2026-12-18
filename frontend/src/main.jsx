import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/fraunces'
import './index.css'
import App from './App.jsx'
import { applyTheme } from './state/theme.js'
import { applyA11yPrefs } from './state/a11yPrefs.js'

applyTheme()
applyA11yPrefs()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Cache map tiles between visits (saves Geoapify credits). Needs HTTPS or localhost.
if ('serviceWorker' in navigator && window.isSecureContext && import.meta.env.VITE_HOSTED_PREVIEW !== 'true') {
  window.addEventListener('load', () => {
    // ?shell=1 turns on the offline app-shell cache: built app only, never the dev server.
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}tile-cache-sw.js${import.meta.env.PROD ? '?shell=1' : ''}`).catch(() => {})
  })
}
