// Sign in / Create account — sliding-panel layout (reference: the team's video template),
// in Yatra Pulse's emerald + #F8C42E. Desktop: two forms side by side with an emerald
// panel that slides over one of them. Phone: one card with a Sign in / Create account switch.
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Mail, Lock, User, Eye, EyeOff, Loader2, ArrowRight, Compass } from 'lucide-react'
import { signIn, signUp, forgotPassword, socialSignIn, continueAsGuest, validate } from '../api/auth.js'
import { prepareGoogle, prepareFacebook } from '../api/social.js'
import { errorText } from './ui.jsx'
import { DEMO_MODE } from '../config/env.js'

const SLIDE = { type: 'spring', stiffness: 170, damping: 24 }

export default function LoginPage({ onDone }) {
  const [mode, setMode] = useState('signin') // 'signin' | 'signup'
  const signup = mode === 'signup'
  const guest = () => { continueAsGuest(); onDone?.() }
  // Load the Google / Facebook SDKs now, so their pop-up opens straight from the click.
  useEffect(() => { prepareGoogle().catch(() => {}); prepareFacebook().catch(() => {}) }, [])

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-brand-900 px-4 py-8 font-display">
      <BackdropCompass />
      <div className="relative z-10 w-full max-w-[940px]">
        <div className="mb-5 flex items-center justify-center gap-2 text-gold-100">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gold-500 text-brand-900"><Compass size={22} aria-hidden /></span>
          <span className="font-serif text-2xl text-white">Yatra Pulse</span>
        </div>

        {/* ---------- Desktop: sliding panel ---------- */}
        <div className="relative hidden h-[580px] overflow-hidden rounded-[28px] bg-white shadow-[0_30px_80px_rgba(0,0,0,.45)] md:block">
          <FormPane visible={!signup} side="left"><SignInForm onDone={onDone} /></FormPane>
          <FormPane visible={signup} side="right"><SignUpForm onDone={onDone} /></FormPane>

          <motion.div className="absolute inset-y-0 left-1/2 z-20 w-1/2 overflow-hidden bg-brand-800 text-center text-gold-100"
            animate={{ x: signup ? '-100%' : '0%' }} transition={SLIDE}>
            <PanelPattern />
            <AnimatePresence mode="wait" initial={false}>
              {signup ? (
                <PanelText key="to-signin" title="Welcome back" text="Already have an account? Sign in to see your saved places and trip plans."
                  cta="Sign in" onClick={() => setMode('signin')} />
              ) : (
                <PanelText key="to-signup" title="Hello, traveller" text="New here? Create an account to keep your saved places, trip plans and reports on every device."
                  cta="Create account" onClick={() => setMode('signup')} />
              )}
            </AnimatePresence>
          </motion.div>
        </div>

        {/* ---------- Phone: one card ---------- */}
        <div className="overflow-hidden rounded-[26px] bg-white shadow-[0_24px_60px_rgba(0,0,0,.45)] md:hidden">
          <div className="relative overflow-hidden bg-brand-800 px-5 pb-5 pt-6 text-center text-gold-100">
            <PanelPattern />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={mode} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }} className="relative">
                <h1 className="font-serif text-2xl text-white">{signup ? 'Create your account' : 'Welcome back'}</h1>
                <p className="mt-1 text-sm text-gold-100/85">{signup ? 'Keep saved places and trip plans on every device.' : 'Sign in to see your saved places and trips.'}</p>
              </motion.div>
            </AnimatePresence>
            <div role="tablist" aria-label="Sign in or create an account" className="relative mx-auto mt-4 grid max-w-xs grid-cols-2 rounded-full bg-black/25 p-1 text-sm font-bold">
              {[['signin', 'Sign in'], ['signup', 'Create account']].map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => setMode(id)}
                  className={`min-h-10 rounded-full transition ${mode === id ? 'bg-gold-500 text-brand-900' : 'text-gold-100'}`}>{label}</button>
              ))}
            </div>
          </div>
          <div className="px-5 py-6">
            {signup ? <SignUpForm compact onDone={onDone} /> : <SignInForm compact onDone={onDone} />}
          </div>
        </div>

        <div className="mt-5 flex flex-col items-center gap-2 text-center">
          <button type="button" onClick={guest} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-gold-200 hover:text-white">
            Continue as guest <ArrowRight size={16} aria-hidden />
          </button>
          <p className="max-w-md text-xs text-gold-100/55">
            {DEMO_MODE
              ? 'Offline demo: signing in creates a sample account on this device only.'
              : 'Your password is sent only to the Yatra Pulse server and is never stored on this device.'}
          </p>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------ layout bits ------------------------------ */

function FormPane({ visible, side, children }) {
  return (
    <motion.div
      className={`absolute inset-y-0 ${side === 'left' ? 'left-0' : 'right-0'} z-10 flex w-1/2 items-center justify-center px-12`}
      animate={{ opacity: visible ? 1 : 0, x: visible ? 0 : side === 'left' ? 40 : -40 }}
      transition={{ duration: 0.35, delay: visible ? 0.18 : 0 }}
      style={{ pointerEvents: visible ? 'auto' : 'none' }}
      aria-hidden={!visible}
      inert={!visible}
    >
      <div className="w-full max-w-sm">{children}</div>
    </motion.div>
  )
}

function PanelText({ title, text, cta, onClick }) {
  return (
    <motion.div className="relative flex h-full flex-col items-center justify-center px-12"
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.25 }}>
      <h2 className="font-serif text-[34px] leading-tight text-white">{title}</h2>
      <p className="mt-3 max-w-xs text-[15px] text-gold-100/85">{text}</p>
      <button type="button" onClick={onClick}
        className="mt-7 inline-flex min-h-12 items-center rounded-full border-2 border-gold-500 px-9 text-sm font-bold uppercase tracking-wider text-gold-300 transition hover:bg-gold-500 hover:text-brand-900">
        {cta}
      </button>
    </motion.div>
  )
}

/** Faint compass rose in the emerald panel. */
function PanelPattern() {
  return (
    <svg aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 text-gold-500/[.09]" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="50" cy="50" r="30" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M50 4 56 50 50 96 44 50Z M4 50 50 44 96 50 50 56Z" fill="currentColor" />
    </svg>
  )
}

function BackdropCompass() {
  return (
    <svg aria-hidden className="pointer-events-none absolute -bottom-40 -left-40 h-[520px] w-[520px] text-gold-500/[.05]" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" strokeWidth="0.8" />
      <path d="M50 2 55 50 50 98 45 50Z M2 50 50 45 98 50 50 55Z" fill="currentColor" />
    </svg>
  )
}

/* -------------------------------- forms -------------------------------- */

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

function FacebookMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4h-3V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z" />
      <path fill="#fff" d="m16.7 15.5.5-3.5h-3.4V9.8c0-1 .5-1.9 2-1.9h1.5v-3s-1.4-.2-2.7-.2c-2.7 0-4.5 1.7-4.5 4.7V12h-3v3.5h3v8.4a12 12 0 0 0 3.7 0v-8.4z" />
    </svg>
  )
}

/** Google / Facebook buttons. Runs the provider's pop-up straight from the click. */
export function Social({ onMessage, onDone }) {
  const [busy, setBusy] = useState('')
  const go = async (provider) => {
    setBusy(provider)
    onMessage('', '')
    try {
      await socialSignIn(provider)
      onDone?.()
    } catch (err) {
      if (err.code === 'cancelled') onMessage('', err.message)
      else onMessage(err.code ? '' : errorText(err), err.code ? err.message : '')
    } finally {
      setBusy('')
    }
  }
  const btn = 'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 transition hover:border-gold-500 hover:bg-gold-100 disabled:opacity-60'
  return (
    <div className="mt-4 flex gap-2.5">
      <button type="button" className={btn} onClick={() => go('google')} disabled={Boolean(busy)}>
        {busy === 'google' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <GoogleMark />} Google
      </button>
      <button type="button" className={btn} onClick={() => go('facebook')} disabled={Boolean(busy)}>
        {busy === 'facebook' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <FacebookMark />} Facebook
      </button>
    </div>
  )
}

function Field({ id, label, icon: Icon, type = 'text', value, onChange, autoComplete, right }) {
  return (
    <div>
      <label htmlFor={id} className="sr-only">{label}</label>
      <div className="flex min-h-12 items-center gap-2 rounded-xl bg-ivory px-3 ring-1 ring-transparent focus-within:ring-gold-500">
        <Icon size={17} className="shrink-0 text-slate-500" aria-hidden />
        <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} autoComplete={autoComplete}
          className="min-w-0 flex-1 bg-transparent py-3 text-[15px] text-slate-900 outline-none placeholder:text-slate-500" />
        {right}
      </div>
    </div>
  )
}

function PasswordField({ id, value, onChange, autoComplete, label = 'Password' }) {
  const [show, setShow] = useState(false)
  return (
    <Field id={id} label={label} icon={Lock} type={show ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete}
      right={<button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:text-slate-800">{show ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}</button>} />
  )
}

function Notice({ error, info }) {
  if (error) return <p role="alert" className="rounded-xl bg-rose-50 p-2.5 text-sm text-[#8c2f39] ring-1 ring-rose-200">{error}</p>
  if (info) return <p role="status" className="rounded-xl bg-gold-100 p-2.5 text-sm text-brand-900 ring-1 ring-gold-300">{info}</p>
  return null
}

const submitBtn = 'mx-auto mt-1 flex min-h-12 w-full max-w-[220px] items-center justify-center gap-2 rounded-full bg-gold-500 text-sm font-bold uppercase tracking-wider text-brand-900 transition hover:brightness-105 disabled:opacity-60'

function SignInForm({ onDone, compact = false }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const p = compact ? 'm' : 'd'

  const submit = async (e) => {
    e.preventDefault()
    setInfo('')
    const v = validate({ mode: 'signin', email, password })
    if (v) return setError(v)
    setBusy(true); setError('')
    try { await signIn({ email, password }); onDone?.() } catch (err) { setError(err.status === 401 ? 'That email and password don’t match. Try again.' : errorText(err)) } finally { setBusy(false) }
  }
  const forgot = async () => {
    setError('')
    if (!/\S+@\S+\.\S+/.test(email)) return setInfo('Type your email above first, then tap “Forgot password?”.')
    try {
      const r = await forgotPassword(email)
      setInfo(r === 'sent' ? `If ${email} has an account, a reset link is on its way.` : 'Password reset will work once the team’s server is connected.')
    } catch (err) { setError(errorText(err)) }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 text-center" aria-label="Sign in">
      {!compact && <h1 className="font-serif text-[34px] text-brand-900">Sign in</h1>}
      <Social onDone={onDone} onMessage={(e, m) => { setError(e); setInfo(m) }} />
      <p className="pb-1 text-xs text-slate-500">or use your email and password</p>
      <Field id={`${p}-in-email`} label="Email" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" />
      <PasswordField id={`${p}-in-password`} value={password} onChange={setPassword} autoComplete="current-password" />
      <button type="button" onClick={forgot} className="min-h-9 text-sm font-semibold text-brand-700 hover:underline">Forgot password?</button>
      <Notice error={error} info={info} />
      <button type="submit" disabled={busy} className={submitBtn}>
        {busy && <Loader2 size={16} className="animate-spin" aria-hidden />} Sign in
      </button>
    </form>
  )
}

function SignUpForm({ onDone, compact = false }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const p = compact ? 'm' : 'd'

  const submit = async (e) => {
    e.preventDefault()
    setInfo('')
    const v = validate({ mode: 'signup', name, email, password })
    if (v) return setError(v)
    setBusy(true); setError('')
    try { await signUp({ name, email, password }); onDone?.() } catch (err) { setError(err.status === 409 ? 'An account with this email already exists. Try signing in.' : errorText(err)) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 text-center" aria-label="Create account">
      {!compact && <h1 className="font-serif text-[34px] text-brand-900">Create account</h1>}
      <Social onDone={onDone} onMessage={(e, m) => { setError(e); setInfo(m) }} />
      <p className="pb-1 text-xs text-slate-500">or register with your email</p>
      <Field id={`${p}-up-name`} label="Your name" icon={User} value={name} onChange={setName} autoComplete="name" />
      <Field id={`${p}-up-email`} label="Email" icon={Mail} type="email" value={email} onChange={setEmail} autoComplete="email" />
      <PasswordField id={`${p}-up-password`} value={password} onChange={setPassword} autoComplete="new-password" label="Password (8+ characters)" />
      <Notice error={error} info={info} />
      <button type="submit" disabled={busy} className={`${submitBtn} mt-3`}>
        {busy && <Loader2 size={16} className="animate-spin" aria-hidden />} Create account
      </button>
    </form>
  )
}
