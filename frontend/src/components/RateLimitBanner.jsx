// One calm banner while the server has asked the app to slow down (improvement 1).
// Shown only with VITE_FEATURE_RATE_LIMIT_UI; announced politely to screen readers once.
import { Hourglass } from 'lucide-react'
import { FEATURES } from '../config/env.js'
import { useRateLimitWait, waitText } from '../state/rateLimit.js'

export default function RateLimitBanner() {
  const wait = useRateLimitWait()
  if (!FEATURES.rateLimitUi || wait <= 0) return null
  return (
    <div data-testid="rate-limit-banner" className="flex items-center gap-2 border-b border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-950 md:px-8">
      <Hourglass size={16} className="shrink-0" aria-hidden />
      {/* Screen readers hear this sentence once; the ticking countdown is visual only. */}
      <p role="status" className="sr-only">Lots of people are using Yatra Pulse right now. Please wait a moment before trying again.</p>
      <p aria-hidden="true" className="mx-auto w-full max-w-6xl">
        Lots of people are using Yatra Pulse right now. Please wait {waitText(wait)} before trying again. Nothing you entered is lost, and reports waiting to send will go by themselves.
      </p>
    </div>
  )
}
