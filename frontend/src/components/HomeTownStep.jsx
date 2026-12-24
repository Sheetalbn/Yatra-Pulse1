// One-time step after sign-in (or "Continue as guest"): where is the traveller from?
// Skippable; editable later in Profile settings. Used as the default "From" of every new trip.
import { useState } from 'react'
import { Compass, Home, ArrowRight, Loader2 } from 'lucide-react'
import { setHomeTown, skipHomeTown, getHomeTown, TOWNS } from '../state/trip.js'

export default function HomeTownStep() {
  const [town, setTown] = useState(getHomeTown())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async (e) => {
    e.preventDefault()
    if (!town.trim()) return setError('Type your home town, or choose Skip.')
    setBusy(true)
    await setHomeTown(town)
    setBusy(false)
  }
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-brand-900 px-4 py-8 font-display">
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-5 flex items-center justify-center gap-2 text-gold-100">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gold-500 text-brand-900"><Compass size={22} aria-hidden /></span>
          <span className="font-serif text-2xl text-white">Yatra Pulse</span>
        </div>
        <form onSubmit={save} noValidate aria-label="Your home town" className="overflow-hidden rounded-[26px] bg-white shadow-[0_24px_60px_rgba(0,0,0,.45)]">
          <div className="bg-brand-800 px-6 pb-5 pt-6 text-center text-gold-100">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-gold-500 text-brand-900"><Home size={22} aria-hidden /></span>
            <h1 className="mt-3 font-serif text-[28px] leading-tight text-white">Where are you from?</h1>
            <p className="mt-1 text-sm text-gold-100/85">Your home town is the starting point of every trip you plan. You can change it any time in Profile settings.</p>
          </div>
          <div className="space-y-3 px-6 py-6">
            <label htmlFor="home-town" className="block text-sm font-semibold text-brand-900">Home town (native place)</label>
            <input id="home-town" list="home-towns" value={town} onChange={(e) => { setTown(e.target.value); setError('') }} autoComplete="address-level2"
              placeholder="e.g. Chennai" className="min-h-12 w-full rounded-2xl bg-ivory px-4 text-[15px] text-brand-900 ring-1 ring-gold-200 focus:outline-none focus:ring-2 focus:ring-brand-600" />
            <datalist id="home-towns">{TOWNS.map((t) => <option key={t} value={t} />)}</datalist>
            {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
            <button type="submit" disabled={busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-gold-500 px-6 text-sm font-bold uppercase tracking-wider text-brand-900 hover:bg-gold-400 disabled:opacity-60">
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null} Continue <ArrowRight size={16} aria-hidden />
            </button>
            <button type="button" onClick={skipHomeTown} className="min-h-11 w-full text-sm font-semibold text-brand-700 hover:underline">Skip for now</button>
          </div>
        </form>
      </div>
    </div>
  )
}
