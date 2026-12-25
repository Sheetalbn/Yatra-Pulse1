import { AppProvider, useApp } from './state/AppContext.jsx'
import Navbar, { PresetBar } from './components/Navbar.jsx'
import { lazy, Suspense, useEffect, useState } from 'react'
import { checkHealth } from './api/http.js'
import { Loader2, CheckCircle2 } from 'lucide-react'
import SwipeDeck from './components/SwipeDeck.jsx'
import ReportModal from './components/ReportModal.jsx'
import LoginPage from './components/LoginPage.jsx'
import HomeTownStep from './components/HomeTownStep.jsx'
import { homeTownAsked, useTripStore, destinationChosen, forgetDestinationChoice } from './state/trip.js'
import DestinationPicker from './components/DestinationPicker.jsx'
import LiveClock from './components/LiveClock.jsx'
import OfflineBanner from './components/OfflineBanner.jsx'
import RateLimitBanner from './components/RateLimitBanner.jsx'
import RegionChip from './components/RegionChip.jsx'
import { useRegion } from './regions/current.js'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { useSession } from './api/auth.js'
import { FEATURES } from './config/env.js'
import { MotionConfig } from 'motion/react'
import { useA11yPrefs } from './state/a11yPrefs.js'

// Heavier tabs load on demand (the map pulls in Leaflet).
const SavedItinerary = lazy(() => import('./components/SavedItinerary.jsx'))
const PriceScanner = lazy(() => import('./components/PriceScanner.jsx'))
const TripPlanner = lazy(() => import('./components/TripPlanner.jsx'))
const ProfileSettings = lazy(() => import('./components/ProfileSettings.jsx'))
const ExploreRegions = lazy(() => import('./components/ExploreRegions.jsx'))
const EatGuide = lazy(() => import('./components/EatGuide.jsx'))
const SafetyCenter = lazy(() => import('./components/SafetyCenter.jsx'))
const loadMap = () => import('./components/AccessMap.jsx')
const AccessMap = lazy(loadMap)

// Download the other tabs in the background once the first screen is up,
// so opening the map later is instant.
if (typeof window !== 'undefined') {
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500))
  idle(() => {
    loadMap()
    import('./components/PriceScanner.jsx')
    import('./components/SavedItinerary.jsx')
    import('./components/TripPlanner.jsx')
  })
}

const SCREENS = {
  discover: SwipeDeck,
  price: PriceScanner,
  plan: TripPlanner,
  access: AccessMap,
  saved: SavedItinerary,
  profile: ProfileSettings,
  explore: ExploreRegions,
  eat: EatGuide,
  safety: SafetyCenter,
}

/** Visible confirmation of the same short messages screen readers hear ("Saved …", "Location updated").
 *  aria-hidden: the live region below already reads them out, so they are not read twice. */
function Toast({ text }) {
  const [shown, setShown] = useState(null)
  useEffect(() => {
    if (!text) return undefined
    setShown(text)
    const t = setTimeout(() => setShown(null), 2600)
    return () => clearTimeout(t)
  }, [text])
  if (!shown) return null
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+76px)] z-[60] flex justify-center px-4 md:top-6 md:pl-24 lg:pl-64" data-testid="toast">
      <p className="yp-toast inline-flex max-w-md items-center gap-2 rounded-full bg-brand-900/95 px-4 py-2.5 text-sm font-semibold text-gold-100 shadow-[0_14px_30px_-12px_rgba(6,32,26,.6)] ring-1 ring-gold-500/30 backdrop-blur">
        <CheckCircle2 size={16} className="shrink-0 text-gold-300" />
        <span className="line-clamp-2">{shown}</span>
      </p>
    </div>
  )
}

function Shell() {
  const { activeTab, announcement, reportTarget, immersive, darkPage } = useApp()
  useEffect(() => { checkHealth() }, []) // find out early whether the FastAPI backend is up
  const region = useRegion()
  const Screen = SCREENS[activeTab] || SwipeDeck
  // Every screen but Discover (which has its own emerald stage) gets the frosted-glass look over a soft backdrop.
  const glass = activeTab !== 'discover' && !darkPage

  return (
    <div className="min-h-full">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3">
        Skip to content
      </a>
      <Navbar immersive={immersive} />

      <div className={`relative isolate min-h-screen overflow-x-clip md:pl-24 lg:pl-64 ${darkPage ? 'md:bg-brand-900' : ''} ${glass ? 'glass-stage' : ''}`}>
        {glass && <div className="glass-ambient pointer-events-none fixed inset-0 -z-10 md:left-24 lg:left-64" aria-hidden data-testid="glass-ambient" />}
        <div className={`${immersive ? 'max-md:hidden' : ''} sticky top-[65px] z-20 border-b ${darkPage ? 'md:border-gold-500/15 md:bg-brand-900/90' : ''} border-gold-200/60 bg-ivory/90 px-3 backdrop-blur md:top-0 md:px-8`}>
          <div className="mx-auto flex max-w-6xl items-center gap-3 py-1.5">
            <RegionChip dark={darkPage} />
            {/* The Eat screen has no wheelchair / senior / baby filters, so the "I'm travelling with" bar is hidden there. */}
            {activeTab !== 'eat' && <>
              <span className={`hidden shrink-0 text-xs font-semibold uppercase tracking-wide sm:block ${darkPage ? 'md:text-gold-300' : 'text-slate-600'}`}>I'm travelling with</span>
              <PresetBar dark={darkPage} />
            </>}
            <LiveClock dark={darkPage} className="ml-auto max-md:hidden" />
          </div>
        </div>
        <div className={immersive ? 'max-md:hidden' : ''}><OfflineBanner /><RateLimitBanner /></div>

        <main id="main" className="mx-auto max-w-6xl px-3 pb-28 pt-4 md:px-8 md:pb-10 md:pt-6">
          <Suspense fallback={<Loader2 className="animate-spin text-brand-700" size={32} aria-label="Loading" />}>
            <ErrorBoundary resetKey={`${activeTab}:${region?.id}`}>
              {/* A new region remounts the screen, so every screen loads that region's data afresh. */}
              <Screen key={`${activeTab}:${region?.id}`} />
            </ErrorBoundary>
          </Suspense>
        </main>
      </div>

      {reportTarget && <ReportModal />}

      <Toast text={announcement} />

      {/* Visual Assist: swipe results and verdicts are announced here */}
      <div aria-live="polite" role="status" className="sr-only">
        {announcement}
      </div>
    </div>
  )
}

// First visit (no account and no "guest" choice yet) → the sign-in page.
function Gate() {
  const session = useSession()
  useTripStore()
  if (!session) {
    if (FEATURES.destPicker) forgetDestinationChoice() // signed out: ask again after the next sign-in
    return <LoginPage onDone={() => window.scrollTo(0, 0)} />
  }
  if (FEATURES.tripSuggest && !homeTownAsked()) return <HomeTownStep />
  if (FEATURES.destPicker && FEATURES.regions && !destinationChosen()) return <DestinationPicker />
  return <Shell />
}

export default function App() {
  const { reduceMotion } = useA11yPrefs()
  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>
      <AppProvider>
        <Gate />
      </AppProvider>
    </MotionConfig>
  )
}
