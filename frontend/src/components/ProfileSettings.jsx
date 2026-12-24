// Profile settings (#profile): photo, name, email, mobile number, sign-in methods,
// password, travel preferences, sign out and delete account.
// Every change goes to the backend (GET/PATCH /me …). With a sample account it is
// saved on this device only, and the page says so.
import { useEffect, useRef, useState } from 'react'
import {
  UserRound, Palette, Camera, IdCard, LifeBuoy, Mail, Phone, ShieldCheck, KeyRound, Compass, LogOut, Trash2, Loader2, Check, AlertTriangle, Minus, Plus, Link2, Unlink,
} from 'lucide-react'
import {
  useSession, loadProfile, updateProfile, verifyPhone, changePassword, linkProvider, unlinkProvider, resizePhoto, deleteAccount, signOut, isEmail, normalizePhone,
} from '../api/auth.js'
import { socialConfigured, prepareGoogle } from '../api/social.js'
import { useApp } from '../state/AppContext.jsx'
import { NEEDS } from '../utils/needs.js'
import { FOOD_TIERS } from '../utils/tripRules.js'
import { SectionTitle, errorText } from './ui.jsx'
import { THEMES, useTheme, setTheme } from '../state/theme.js'
import AccessibilitySettings from './AccessibilitySettings.jsx'
import { FEATURES } from '../config/env.js'
import { getHomeTown, setHomeTown, TOWNS } from '../state/trip.js'

const card = 'card-surface rounded-3xl bg-white p-5 sm:p-6'
const input = 'mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 outline-none focus:border-gold-500 focus:ring-2 focus:ring-gold-300'
const primary = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-bold text-gold-100 hover:bg-brand-900 disabled:opacity-50'
const quiet = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-gold-300 hover:bg-gold-100 disabled:opacity-50'

/** Saving / saved / error line under each section. */
function useStatus() {
  const [st, setSt] = useState({ kind: '', text: '' })
  const t = useRef(0)
  const set = (kind, text = '') => {
    clearTimeout(t.current)
    setSt({ kind, text })
    if (kind === 'ok') t.current = setTimeout(() => setSt({ kind: '', text: '' }), 4000)
  }
  useEffect(() => () => clearTimeout(t.current), [])
  return [st, set]
}

function Status({ st }) {
  if (!st.kind) return null
  if (st.kind === 'busy') return <p role="status" className="mt-3 flex items-center gap-2 text-sm text-slate-600"><Loader2 size={15} className="animate-spin" aria-hidden /> Saving…</p>
  if (st.kind === 'ok') return <p role="status" className="mt-3 flex items-center gap-2 text-sm font-semibold text-brand-700"><Check size={16} aria-hidden /> {st.text || 'Saved'}</p>
  if (st.kind === 'info') return <p role="status" className="mt-3 rounded-xl bg-gold-100 p-3 text-sm text-brand-900 ring-1 ring-gold-300">{st.text}</p>
  return <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-[#8c2f39] ring-1 ring-rose-200">{st.text}</p>
}

const Section = ({ id, icon: Icon, title, hint, children }) => (
  <section aria-labelledby={id} className={card}>
    <h2 id={id} className="flex items-center gap-2 text-xl text-brand-900"><Icon size={20} className="text-gold-600" aria-hidden /> {title}</h2>
    {hint && <p className="mt-1 text-sm text-slate-600">{hint}</p>}
    <div className="mt-4">{children}</div>
  </section>
)

export default function ProfileSettings() {
  const session = useSession()
  const [loadErr, setLoadErr] = useState(null)
  const isUser = session?.kind === 'user'

  useEffect(() => {
    if (!isUser) return
    loadProfile().catch(setLoadErr)
    prepareGoogle().catch(() => {})
  }, [isUser])

  if (!isUser) {
    return (
      <div>
        <SectionTitle icon={UserRound} title="Profile settings" />
        <div className={`${card} text-center`}>
          <p className="text-lg font-semibold text-brand-900">You’re exploring as a guest</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">Sign in with your email or Google to keep your saved places, trip plans and preferences on every device.</p>
          <button type="button" onClick={signOut} className={`${primary} mt-4`}>Sign in</button>
        </div>
        {FEATURES.tripSuggest && <GuestHomeTown />}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <AccessibilitySettings />
          <Appearance />
        </div>
      </div>
    )
  }

  const user = session.user
  return (
    <div>
      <SectionTitle icon={UserRound} title="Profile settings" />
      {session.sample && (
        <p className="mb-4 flex items-start gap-2 rounded-2xl bg-gold-100 p-3 text-sm text-brand-900 ring-1 ring-gold-300">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden />
          Sample account: changes are saved on this device only until the Yatra Pulse server is connected. Email and phone are not verified.
        </p>
      )}
      {loadErr && <p role="alert" className="mb-4 rounded-2xl bg-rose-50 p-3 text-sm text-[#8c2f39] ring-1 ring-rose-200">Couldn’t refresh your profile: {errorText(loadErr)}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <PhotoAndName user={user} />
        <PersonalDetails user={user} />
        <Contact user={user} sample={session.sample} />
        <SignInMethods user={user} sample={session.sample} />
        <Preferences user={user} />
        <AccessibilitySettings />
        <Appearance />
        <DangerZone />
      </div>
    </div>
  )
}

/* ------------------------------ photo + name ------------------------------ */

function Avatar({ user, size = 'h-20 w-20 text-3xl' }) {
  return user.avatar
    ? <img src={user.avatar} alt="" className={`${size} rounded-full object-cover ring-2 ring-gold-500`} referrerPolicy="no-referrer" />
    : <span className={`${size} grid place-items-center rounded-full bg-gold-500 font-bold text-brand-900`} aria-hidden>{(user.name || '?').slice(0, 1).toUpperCase()}</span>
}

function PhotoAndName({ user }) {
  const [name, setName] = useState(user.name)
  const [st, setSt] = useStatus()
  const file = useRef(null)
  useEffect(() => setName(user.name), [user.name])

  const pick = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setSt('busy')
    try { await updateProfile({ avatar: await resizePhoto(f) }); setSt('ok', 'Photo updated') } catch (err) { setSt('err', errorText(err)) }
  }
  const removePhoto = async () => {
    setSt('busy')
    try { await updateProfile({ avatar: '' }); setSt('ok', 'Photo removed') } catch (err) { setSt('err', errorText(err)) }
  }
  const save = async (e) => {
    e.preventDefault()
    if (!name.trim()) return setSt('err', 'Please enter your name.')
    setSt('busy')
    try { await updateProfile({ name: name.trim() }); setSt('ok', 'Name saved') } catch (err) { setSt('err', errorText(err)) }
  }

  return (
    <Section id="pf-photo" icon={Camera} title="Photo and name">
      <div className="flex items-center gap-4">
        <Avatar user={user} />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => file.current?.click()} className={quiet}><Camera size={16} aria-hidden /> Change photo</button>
          {user.avatar && <button type="button" onClick={removePhoto} className="min-h-11 rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100">Remove</button>}
          <input ref={file} type="file" accept="image/*" onChange={pick} className="hidden" aria-label="Choose a profile photo" />
        </div>
      </div>
      <form onSubmit={save} className="mt-5">
        <label htmlFor="pf-name" className="text-sm font-semibold text-slate-800">Name</label>
        <div className="flex gap-2">
          <input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={input} />
          <button type="submit" disabled={name.trim() === user.name} className={`${primary} mt-1`}>Save</button>
        </div>
      </form>
      <Status st={st} />
    </Section>
  )
}

/* ------------------------------ personal details ------------------------------ */

const ISO = 'AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG KP MK NO OM PK PW PS PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW'.split(' ')
const COUNTRIES = (() => {
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'region' })
    const all = ISO.map((c) => dn.of(c)).filter(Boolean).sort((a, b) => a.localeCompare(b))
    return ['India', ...all.filter((c) => c !== 'India')]
  } catch {
    return ['India', 'Sri Lanka', 'France', 'United Kingdom', 'United States', 'Germany', 'Australia', 'Canada', 'Singapore', 'Malaysia', 'Other']
  }
})()
const GENDERS = ['Female', 'Male', 'Non-binary', 'Prefer not to say']
const LANGUAGES = ['English', 'Tamil', 'Hindi', 'French', 'Telugu', 'Kannada', 'Malayalam', 'Bengali', 'Marathi', 'Gujarati', 'German', 'Spanish', 'Other']

function PersonalDetails({ user }) {
  const pick = (u) => ({ age: u.age === '' ? '' : String(u.age), gender: u.gender, nationality: u.nationality, language: u.language, home_city: u.home_city, emergency_name: u.emergency_name, emergency_phone: u.emergency_phone })
  const [f, setF] = useState(() => pick(user))
  const [st, setSt] = useStatus()
  useEffect(() => setF(pick(user)), [user]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))

  const save = async (e) => {
    e.preventDefault()
    const age = f.age === '' ? '' : Number(f.age)
    if (age !== '' && (!Number.isInteger(age) || age < 13 || age > 110)) return setSt('err', 'Enter an age between 13 and 110.')
    const ePhone = normalizePhone(f.emergency_phone)
    if (ePhone === null) return setSt('err', 'Enter a valid emergency contact number (10 digits, or + and country code).')
    if (ePhone && !f.emergency_name.trim()) return setSt('err', 'Add the emergency contact’s name too.')
    setSt('busy')
    try {
      await updateProfile({ age, gender: f.gender, nationality: f.nationality, language: f.language, home_city: f.home_city.trim(), emergency_name: f.emergency_name.trim(), emergency_phone: ePhone })
      setSt('ok', 'Personal details saved')
    } catch (err) { setSt('err', errorText(err)) }
  }

  const label = 'text-sm font-semibold text-slate-800'
  const sel = `${input} pr-8`
  return (
    <Section id="pf-personal" icon={IdCard} title="Personal details" hint="Only you can see these. They help us tailor suggestions and help you in an emergency.">
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>Age
            <input type="number" inputMode="numeric" min="13" max="110" aria-label="Age" value={f.age} onChange={set('age')} placeholder="e.g. 28" className={input} />
          </label>
          <label className={label}>Gender
            <select aria-label="Gender" value={f.gender} onChange={set('gender')} className={sel}>
              <option value="">Select</option>
              {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
          <label className={label}>Nationality
            <select aria-label="Nationality" value={f.nationality} onChange={set('nationality')} className={sel}>
              <option value="">Select</option>
              {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className={label}>Preferred language
            <select aria-label="Preferred language" value={f.language} onChange={set('language')} className={sel}>
              <option value="">Select</option>
              {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
        </div>
        <label className={`${label} block`}>Home town (native place)
          <input aria-label="Home town (native place)" value={f.home_city} onChange={set('home_city')} placeholder="e.g. Chennai" autoComplete="address-level2" className={input} />
        </label>
        <fieldset className="rounded-2xl bg-ivory/70 p-3 ring-1 ring-gold-200">
          <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-slate-800"><LifeBuoy size={15} className="text-gold-600" aria-hidden /> Emergency contact</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>Name
              <input aria-label="Emergency contact name" value={f.emergency_name} onChange={set('emergency_name')} placeholder="e.g. Ravi" className={input} />
            </label>
            <label className={label}>Mobile
              <input type="tel" inputMode="tel" aria-label="Emergency contact mobile" value={f.emergency_phone} onChange={set('emergency_phone')} placeholder="98765 43210" className={input} />
            </label>
          </div>
        </fieldset>
        <button type="submit" className={primary}>Save details</button>
      </form>
      <Status st={st} />
    </Section>
  )
}

/* ------------------------------ email + phone ------------------------------ */

function Contact({ user, sample }) {
  const [email, setEmail] = useState(user.email)
  const [phone, setPhone] = useState(user.phone)
  const [code, setCode] = useState('')
  const [awaitingCode, setAwaitingCode] = useState('')
  const [st, setSt] = useStatus()
  useEffect(() => { setEmail(user.email); setPhone(user.phone) }, [user.email, user.phone])

  const saveEmail = async (e) => {
    e.preventDefault()
    if (!isEmail(email)) return setSt('err', 'Please enter a valid email address.')
    setSt('busy')
    try {
      const { pending } = await updateProfile({ email: email.trim().toLowerCase() })
      if (pending.email) { setEmail(user.email); setSt('info', `We sent a confirmation link to ${pending.email}. Your email changes once you open it.`) }
      else setSt('ok', 'Email saved')
    } catch (err) { setSt('err', err.status === 409 ? 'Another account already uses that email.' : errorText(err)) }
  }
  const savePhone = async (e) => {
    e.preventDefault()
    const p = normalizePhone(phone)
    if (p === null) return setSt('err', 'Enter a 10-digit Indian mobile number, or a number starting with + and the country code.')
    setSt('busy')
    try {
      const { pending } = await updateProfile({ phone: p })
      if (pending.phone) { setAwaitingCode(pending.phone); setSt('info', `We sent a 6-digit code to ${pending.phone}.`) }
      else setSt('ok', p ? 'Mobile number saved' : 'Mobile number removed')
    } catch (err) { setSt('err', err.status === 409 ? 'Another account already uses that number.' : errorText(err)) }
  }
  const confirm = async (e) => {
    e.preventDefault()
    if (!/^\d{4,8}$/.test(code.trim())) return setSt('err', 'Enter the code from the SMS.')
    setSt('busy')
    try { await verifyPhone(code); setAwaitingCode(''); setCode(''); setSt('ok', 'Mobile number confirmed') } catch (err) { setSt('err', err.status === 400 ? 'That code is wrong or has expired.' : errorText(err)) }
  }

  const Badge = ({ ok }) => (
    <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${ok ? 'bg-brand-700/10 text-brand-800' : 'bg-slate-100 text-slate-600'}`}>{ok ? 'Verified' : sample ? 'Not verified' : 'Unconfirmed'}</span>
  )

  return (
    <Section id="pf-contact" icon={Mail} title="Email and mobile number" hint="Used to sign in and to send you trip and report updates.">
      <form onSubmit={saveEmail}>
        <label htmlFor="pf-email" className="text-sm font-semibold text-slate-800">Email{user.email && <Badge ok={user.email_verified} />}</label>
        <div className="flex gap-2">
          <input id="pf-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={input} />
          <button type="submit" disabled={email.trim().toLowerCase() === user.email} className={`${primary} mt-1`}>Save</button>
        </div>
      </form>

      <form onSubmit={savePhone} className="mt-4">
        <label htmlFor="pf-phone" className="text-sm font-semibold text-slate-800">Mobile number{user.phone && <Badge ok={user.phone_verified} />}</label>
        <div className="flex gap-2">
          <span className="relative flex-1">
            <Phone size={16} className="pointer-events-none absolute left-3 top-[26px] -translate-y-1/2 text-slate-500" aria-hidden />
            <input id="pf-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" autoComplete="tel" className={`${input} pl-9`} />
          </span>
          <button type="submit" disabled={(normalizePhone(phone) ?? phone) === user.phone} className={`${primary} mt-1`}>Save</button>
        </div>
        <p className="mt-1 text-xs text-slate-500">Indian numbers get +91 automatically. Leave empty and save to remove it.</p>
      </form>

      {awaitingCode && (
        <form onSubmit={confirm} className="mt-4 rounded-2xl bg-ivory p-3 ring-1 ring-gold-200">
          <label htmlFor="pf-code" className="text-sm font-semibold text-slate-800">Code sent to {awaitingCode}</label>
          <div className="flex gap-2">
            <input id="pf-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className={`${input} tracking-[.4em]`} maxLength={8} />
            <button type="submit" className={`${primary} mt-1`}>Confirm</button>
          </div>
        </form>
      )}
      <Status st={st} />
    </Section>
  )
}

/* ---------------------------- sign-in methods ---------------------------- */

const PROVIDERS = [
  { id: 'google', label: 'Google' },
]

function SignInMethods({ user, sample }) {
  const [st, setSt] = useStatus()
  const [busy, setBusy] = useState('')
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')

  const link = async (p) => {
    setBusy(p); setSt('')
    try { await linkProvider(p.id); setSt('ok', `${p.label} connected`) } catch (err) { setSt(err.code ? 'info' : 'err', err.code ? err.message : err.status === 409 ? `That ${p.label} account is already used by another Yatra Pulse account.` : errorText(err)) } finally { setBusy('') }
  }
  const unlink = async (p) => {
    setBusy(p); setSt('')
    try { await unlinkProvider(p.id); setSt('ok', `${p.label} disconnected`) } catch (err) { setSt('err', errorText(err)) } finally { setBusy('') }
  }
  const savePassword = async (e) => {
    e.preventDefault()
    if (user.has_password && !cur) return setSt('err', 'Enter your current password.')
    if (next.length < 8) return setSt('err', 'Use at least 8 characters for the new password.')
    if (next !== again) return setSt('err', 'The two new passwords don’t match.')
    setSt('busy')
    try {
      await changePassword({ current: cur, next })
      setCur(''); setNext(''); setAgain('')
      setSt('ok', sample ? 'Password noted (sample account, not stored)' : 'Password changed')
    } catch (err) { setSt('err', err.status === 401 || err.status === 403 ? 'Your current password is wrong.' : errorText(err)) }
  }

  return (
    <Section id="pf-signin" icon={ShieldCheck} title="Sign-in methods" hint="Connect Google to sign in with one tap.">
      <ul className="space-y-2">
        {PROVIDERS.map((p) => {
          const on = user.providers.includes(p.id)
          return (
            <li key={p.id} className="flex items-center justify-between gap-3 rounded-2xl bg-ivory/70 p-3 ring-1 ring-gold-200">
              <span>
                <span className="block font-semibold text-slate-900">{p.label}</span>
                <span className="block text-xs text-slate-600">{on ? 'Connected' : socialConfigured[p.id] ? 'Not connected' : 'Not available on this site yet'}</span>
              </span>
              {on
                ? <button type="button" onClick={() => unlink(p)} disabled={Boolean(busy)} className={quiet}>{busy === p ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Unlink size={15} aria-hidden />} Disconnect</button>
                : <button type="button" onClick={() => link(p)} disabled={Boolean(busy) || !socialConfigured[p.id]} className={`${quiet} disabled:cursor-not-allowed disabled:opacity-50`}
                    title={socialConfigured[p.id] ? undefined : `${p.label} sign-in isn’t available on this site yet`}>{busy === p ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Link2 size={15} aria-hidden />} Connect</button>}
            </li>
          )
        })}
      </ul>

      <form onSubmit={savePassword} className="mt-5 space-y-2" aria-label={user.has_password ? 'Change password' : 'Set a password'}>
        <p className="flex items-center gap-2 font-semibold text-slate-900"><KeyRound size={16} className="text-gold-600" aria-hidden /> {user.has_password ? 'Change password' : 'Set a password'}</p>
        {user.has_password && (
          <input type="password" value={cur} onChange={(e) => setCur(e.target.value)} placeholder="Current password" aria-label="Current password" autoComplete="current-password" className={input} />
        )}
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password (8+ characters)" aria-label="New password" autoComplete="new-password" className={input} />
        <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} placeholder="New password again" aria-label="New password again" autoComplete="new-password" className={input} />
        <button type="submit" className={primary}>{user.has_password ? 'Change password' : 'Set password'}</button>
      </form>
      <Status st={st} />
    </Section>
  )
}

/* ---------------------------- travel preferences ---------------------------- */

function Preferences({ user }) {
  const { profile, setProfile } = useApp()
  const [needs, setNeeds] = useState(user.prefs.needs?.length ? user.prefs.needs : profile)
  const [group, setGroup] = useState(user.prefs.group || 2)
  const [food, setFood] = useState(user.prefs.food || 'budget')
  const [st, setSt] = useStatus()
  const toggle = (id) => setNeeds((n) => (n.includes(id) ? n.filter((x) => x !== id) : [...n, id]))

  const save = async (e) => {
    e.preventDefault()
    setSt('busy')
    try {
      await updateProfile({ prefs: { needs, group, food } })
      setProfile(needs) // apply now: Discover, map and Trip Plan use it straight away
      setSt('ok', 'Preferences saved')
    } catch (err) { setSt('err', errorText(err)) }
  }

  return (
    <Section id="pf-prefs" icon={Compass} title="Travel preferences" hint="Used as your defaults on Discover, the map and Trip Plan.">
      <form onSubmit={save} className="space-y-4">
        <fieldset>
          <legend className="text-sm font-semibold text-slate-800">I usually travel with</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {NEEDS.map((n) => {
              const on = needs.includes(n.id)
              return (
                <button key={n.id} type="button" aria-pressed={on} onClick={() => toggle(n.id)}
                  className={`min-h-11 rounded-full px-4 text-sm font-semibold ring-1 ${on ? 'bg-brand-800 text-gold-100 ring-brand-800' : 'bg-white text-slate-700 ring-slate-300'}`}>{n.label}</button>
              )
            })}
          </div>
          <p className="mt-1 text-xs text-slate-500">None selected = Standard.</p>
        </fieldset>

        <div className="flex flex-wrap items-end gap-6">
          <div>
            <p className="text-sm font-semibold text-slate-800">Usual group size</p>
            <div className="mt-1 flex items-center gap-1 rounded-2xl bg-ivory p-1 ring-1 ring-gold-200">
              <button type="button" onClick={() => setGroup((g) => Math.max(1, g - 1))} aria-label="One person fewer" className="grid h-10 w-10 place-items-center rounded-xl hover:bg-white"><Minus size={16} aria-hidden /></button>
              <output aria-label="Usual group size" className="min-w-16 text-center font-bold text-brand-900">{group} {group > 1 ? 'people' : 'person'}</output>
              <button type="button" onClick={() => setGroup((g) => Math.min(20, g + 1))} aria-label="One more person" className="grid h-10 w-10 place-items-center rounded-xl hover:bg-white"><Plus size={16} aria-hidden /></button>
            </div>
          </div>
          <label className="text-sm font-semibold text-slate-800">
            Usual food budget
            <select value={food} onChange={(e) => setFood(e.target.value)} className="mt-1 block min-h-12 rounded-xl border border-slate-300 bg-white px-3 text-base">
              {FOOD_TIERS.map((t) => <option key={t.id} value={t.id}>{t.label} (₹{t.min}–₹{t.max})</option>)}
            </select>
          </label>
        </div>
        <button type="submit" className={primary}>Save preferences</button>
      </form>
      <Status st={st} />
    </Section>
  )
}

/* -------------------------------- appearance -------------------------------- */

const SWATCH = {
  default: ['#efe7d5', '#fbf6ea', '#0a2e26'],
  light: ['#f1f4f2', '#ffffff', '#0a2e26'],
  dark: ['#0c1a16', '#132722', '#f8c42e'],
}

function Appearance() {
  const theme = useTheme()
  return (
    <Section id="pf-theme" icon={Palette} title="Appearance" hint="Saved on this device.">
      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
        {THEMES.map((t) => {
          const on = theme === t.id
          const [page, cardBg, accent] = SWATCH[t.id]
          return (
            <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => setTheme(t.id)}
              className={`rounded-2xl p-2 text-left ring-2 transition ${on ? 'ring-gold-500' : 'ring-transparent hover:ring-gold-300'}`}>
              <span className="block h-16 rounded-xl p-2" style={{ background: page }} aria-hidden>
                <span className="block h-full rounded-lg p-1.5" style={{ background: cardBg }}>
                  <span className="block h-2 w-10 rounded-full" style={{ background: accent }} />
                  <span className="mt-1.5 block h-1.5 w-14 rounded-full bg-gold-500" />
                </span>
              </span>
              <span className="mt-2 block text-sm font-bold text-slate-900">{t.label}</span>
              <span className="block text-xs text-slate-600">{t.hint}</span>
            </button>
          )
        })}
      </div>
    </Section>
  )
}

/* ------------------------------- danger zone ------------------------------- */

function DangerZone() {
  const [confirm, setConfirm] = useState('')
  const [open, setOpen] = useState(false)
  const [st, setSt] = useStatus()
  const del = async (e) => {
    e.preventDefault()
    if (confirm.trim().toUpperCase() !== 'DELETE') return setSt('err', 'Type DELETE to confirm.')
    setSt('busy')
    try { await deleteAccount() } catch (err) { setSt('err', errorText(err)) }
  }
  return (
    <Section id="pf-account" icon={LogOut} title="Account">
      <button type="button" onClick={signOut} className={quiet}><LogOut size={16} aria-hidden /> Sign out</button>
      <div className="mt-5 rounded-2xl p-4 ring-1 ring-rose-200">
        <p className="flex items-center gap-2 font-semibold text-[#8c2f39]"><Trash2 size={16} aria-hidden /> Delete account</p>
        <p className="mt-1 text-sm text-slate-600">Removes your profile, saved places and trip plans. Your community reports stay, without your name. This can’t be undone.</p>
        {!open ? (
          <button type="button" onClick={() => setOpen(true)} className="mt-3 min-h-11 rounded-xl px-4 text-sm font-bold text-[#8c2f39] ring-1 ring-rose-300 hover:bg-rose-50">Delete my account…</button>
        ) : (
          <form onSubmit={del} className="mt-3 flex flex-wrap gap-2">
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type DELETE" aria-label="Type DELETE to confirm" className={`${input} max-w-[200px]`} />
            <button type="submit" className="mt-1 min-h-12 rounded-xl bg-[#8c2f39] px-4 text-sm font-bold text-white hover:bg-[#74242e]">Delete forever</button>
            <button type="button" onClick={() => { setOpen(false); setConfirm('') }} className="mt-1 min-h-12 rounded-xl px-3 text-sm font-semibold text-slate-600">Cancel</button>
          </form>
        )}
      </div>
      <Status st={st} />
    </Section>
  )
}

/** Guests keep their home town on this device (accounts keep it in Personal details). */
function GuestHomeTown() {
  const [town, setTown] = useState(getHomeTown())
  const [msg, setMsg] = useState('')
  const save = async (e) => {
    e.preventDefault()
    await setHomeTown(town)
    setMsg(town.trim() ? 'Home town saved on this device.' : 'Home town cleared.')
  }
  return (
    <form onSubmit={save} aria-label="Home town" className={`${card} mt-4`}>
      <label htmlFor="guest-home" className="block text-sm font-semibold text-brand-900">Home town (native place)</label>
      <p className="text-xs text-slate-600">The starting point of every trip you plan.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input id="guest-home" list="guest-home-towns" value={town} onChange={(e) => { setTown(e.target.value); setMsg('') }} placeholder="e.g. Chennai"
          className="min-h-11 min-w-0 flex-1 rounded-xl bg-ivory px-3 ring-1 ring-gold-200 focus:outline-none focus:ring-2 focus:ring-brand-600" />
        <datalist id="guest-home-towns">{TOWNS.map((t) => <option key={t} value={t} />)}</datalist>
        <button type="submit" className={primary}>Save</button>
      </div>
      {msg && <p role="status" className="mt-2 text-sm font-semibold text-emerald-800">{msg}</p>}
    </form>
  )
}
