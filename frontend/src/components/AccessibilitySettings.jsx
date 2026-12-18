// Profile > Accessibility, and Your data (Improvements plan §1.1, §1.5, §3.2, §8).
// Available to guests and signed-in users. Everything here is optional and saved on this device.
import { useState } from 'react'
import { Accessibility, Type, Download, Trash2, CloudUpload, Check, RefreshCw } from 'lucide-react'
import { ACCESS_ATTRIBUTES, ATTRIBUTE_GROUPS, NEED_REQUIREMENTS } from '../utils/accessFacts.js'
import { useRequirements, setRequirements, clearAccessData, useObservations, reputationFor } from '../state/accessStore.js'
import { useSession } from '../api/auth.js'
import { useA11yPrefs, setA11yPref, TEXT_SIZES } from '../state/a11yPrefs.js'
import { useOutbox, flush, pendingCount } from '../state/outbox.js'
import { useApp } from '../state/AppContext.jsx'
import { toNeeds } from '../utils/needs.js'
import { clearBarriers, useBarriers } from '../state/routeStore.js'
import { clearRecent, clearCorrections, useRecentPlaces, useCorrections } from '../state/placeMemory.js'

const card = 'card-surface rounded-3xl bg-white p-5 sm:p-6'
const quiet = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-brand-800 ring-1 ring-gold-300 hover:bg-gold-100 disabled:opacity-50'
const primary = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-800 px-5 text-sm font-bold text-gold-100 hover:bg-brand-900 disabled:opacity-50'

const Section = ({ id, icon: Icon, title, hint, children }) => (
  <section aria-labelledby={id} className={card}>
    <h2 id={id} className="flex items-center gap-2 text-xl text-brand-900"><Icon size={20} className="text-gold-600" aria-hidden /> {title}</h2>
    {hint && <p className="mt-1 text-sm text-slate-600">{hint}</p>}
    <div className="mt-4">{children}</div>
  </section>
)

export default function AccessibilitySettings() {
  return (
    <>
      <AccessProfile />
      <DisplaySettings />
      <YourData />
    </>
  )
}

function AccessProfile() {
  const saved = useRequirements()
  const { profile } = useApp()
  const fromChips = [...new Set(toNeeds(profile).flatMap((n) => NEED_REQUIREMENTS[n] || []))]
  const [draft, setDraft] = useState(saved ?? fromChips)
  const [msg, setMsg] = useState('')
  const toggle = (k) => setDraft((d) => (d.includes(k) ? d.filter((x) => x !== k) : [...d, k]))
  return (
    <Section id="pf-access" icon={Accessibility} title="Accessibility profile"
      hint="Optional. Choose what matters to you and we will show those facts first on every place, with how many are met, not met or not known. Saved on this device only, never shared. Change or delete it any time.">
      {ATTRIBUTE_GROUPS.map((g) => (
        <fieldset key={g} className="mt-3 first:mt-0">
          <legend className="text-sm font-bold text-slate-800">{g}</legend>
          <div className="mt-1 grid gap-1 sm:grid-cols-2">
            {ACCESS_ATTRIBUTES.filter((a) => a.group === g).map((a) => (
              <label key={a.key} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-slate-50">
                <input type="checkbox" checked={draft.includes(a.key)} onChange={() => toggle(a.key)} className="h-5 w-5 accent-[#0f3d33]" />
                <span className="text-sm text-slate-900">{a.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={primary} onClick={() => { setRequirements(draft); setMsg(draft.length ? `Saved ${draft.length} need${draft.length === 1 ? '' : 's'}.` : 'Saved. No needs chosen.') }}>
          <Check size={16} aria-hidden /> Save my needs
        </button>
        <button type="button" className={quiet} onClick={() => { clearAccessData(); setDraft([]); setMsg('Deleted your accessibility profile and your accessibility reports from this device.') }}>
          <Trash2 size={16} aria-hidden /> Delete my accessibility data
        </button>
      </div>
      {msg && <p role="status" className="mt-3 text-sm font-semibold text-brand-700">{msg}</p>}
    </Section>
  )
}

function DisplaySettings() {
  const p = useA11yPrefs()
  return (
    <Section id="pf-display" icon={Type} title="Display and motion" hint="Saved on this device.">
      <fieldset>
        <legend className="text-sm font-bold text-slate-800">Text size</legend>
        <div role="radiogroup" aria-label="Text size" className="mt-2 grid grid-cols-3 gap-2">
          {TEXT_SIZES.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={p.textSize === t.id} onClick={() => setA11yPref('textSize', t.id)}
              className={`min-h-12 rounded-xl text-sm font-bold ring-2 ${p.textSize === t.id ? 'bg-gold-100 text-brand-900 ring-gold-500' : 'text-slate-800 ring-slate-200'}`}>
              <span aria-hidden style={{ fontSize: t.scale === '100%' ? '1em' : t.scale === '115%' ? '1.15em' : '1.3em' }}>A</span> {t.label}
            </button>
          ))}
        </div>
      </fieldset>
      <Toggle id="pref-motion" label="Reduce motion" hint="Stops card flings, the spinning pin and other animation." checked={p.reduceMotion} onChange={(v) => setA11yPref('reduceMotion', v)} />
      <Toggle id="pref-list" label="Show Discover as a list" hint="Browse and save places with buttons instead of swiping." checked={p.listView} onChange={(v) => setA11yPref('listView', v)} />
      <Toggle id="pref-nearby" label="Ask me to reconfirm places I'm next to" hint="Off by default. Only works while you share your location on the map. Your position is checked on this device and never saved or sent."
        checked={p.nearbyPrompts} onChange={(v) => setA11yPref('nearbyPrompts', v)} />
    </Section>
  )
}

function Toggle({ id, label, hint, checked, onChange }) {
  return (
    <div className="mt-4 flex items-center justify-between gap-3">
      <div>
        <p id={`${id}-l`} className="text-sm font-bold text-slate-800">{label}</p>
        <p id={`${id}-h`} className="text-xs text-slate-600">{hint}</p>
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-labelledby={`${id}-l`} aria-describedby={`${id}-h`} onClick={() => onChange(!checked)}
        className={`relative inline-flex h-9 min-w-[84px] shrink-0 items-center rounded-full px-1 text-xs font-bold ring-1 transition ${checked ? 'bg-brand-800 text-gold-100 ring-brand-800' : 'bg-slate-100 text-slate-700 ring-slate-300'}`}>
        <span className={`h-7 w-7 rounded-full bg-white shadow transition ${checked ? 'translate-x-[44px]' : ''}`} aria-hidden />
        <span className={`absolute ${checked ? 'left-3' : 'right-3'}`}>{checked ? 'On' : 'Off'}</span>
      </button>
    </div>
  )
}

/** Everything this app keeps on the device, without sign-in tokens. */
export function collectMyData() {
  const out = { exported_at: new Date().toISOString(), app: 'Yatra Pulse', note: 'Data kept in this browser. Sign-in tokens are left out.', data: {} }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith('yp:')) continue
      let v = localStorage.getItem(k)
      try { v = JSON.parse(v) } catch { /* keep as text */ }
      if (k === 'yp:auth' && v && typeof v === 'object') {
        const { token, refresh_token, credential, ...rest } = v // eslint-disable-line no-unused-vars
        v = rest
      }
      if (k.startsWith('yp:photo') || k.startsWith('yp:img')) continue // cached pictures, not personal data
      out.data[k] = v
    }
  } catch { /* storage blocked */ }
  return out
}

function YourData() {
  const outbox = useOutbox()
  const observations = useObservations()
  const session = useSession()
  const rep = session?.kind === 'user' ? reputationFor(observations, String(session.user?.id || session.user?.email || 'user')) : null
  const [msg, setMsg] = useState('')
  const waiting = pendingCount(outbox)
  const deviceOnly = outbox.filter((i) => i.status === 'device_only').length
  const sent = outbox.filter((i) => i.status === 'sent').length
  const recent = useRecentPlaces()
  const myRouteReports = useBarriers().filter((b) => !b.sample).length
  const fixes = useCorrections()
  const clearHistory = () => {
    clearRecent()
    clearBarriers()
    clearCorrections()
    setMsg('Deleted recently viewed places, your route barrier reports and your suggested corrections from this device.')
  }

  const download = () => {
    const blob = new Blob([JSON.stringify(collectMyData(), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `yatra-pulse-my-data-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMsg('Your data file has been downloaded.')
  }

  return (
    <Section id="pf-data" icon={CloudUpload} title="Your data and offline reports"
      hint="Reports you make are saved on this device first and sent when the server can take them, even if you were offline.">
      <ul className="space-y-1 text-sm text-slate-800" data-testid="outbox-status">
        <li><strong>{waiting}</strong> waiting to send</li>
        <li><strong>{deviceOnly}</strong> kept on this device only (the server can't take them yet)</li>
        <li><strong>{sent}</strong> sent</li>
        <li><strong>{observations.length}</strong> accessibility confirmations or changes by you</li>
        <li><strong>{myRouteReports}</strong> route barriers and <strong>{fixes.length}</strong> corrections reported by you</li>
        <li><strong>{recent.length}</strong> recently viewed places saved for offline use</li>
        {rep && <li data-testid="reputation">Reputation: <strong>{rep.level}</strong> ({rep.count} report{rep.count === 1 ? '' : 's'}, {rep.confirms} confirmation{rep.confirms === 1 ? '' : 's'}). Useful, honest reports raise it.</li>}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={quiet} disabled={!waiting} onClick={() => flush().then(() => setMsg('Tried to send waiting reports.'))}>
          <RefreshCw size={16} aria-hidden /> Send now
        </button>
        <button type="button" className={quiet} onClick={download}>
          <Download size={16} aria-hidden /> Export my data
        </button>
        <button type="button" className={quiet} onClick={clearHistory}>
          <Trash2 size={16} aria-hidden /> Delete history and route reports
        </button>
      </div>
      <p className="mt-3 text-xs text-slate-600">Precise location is only used when you allow it, to sort nearby places. You can always pick an area by hand instead.</p>
      {msg && <p role="status" className="mt-2 text-sm font-semibold text-brand-700">{msg}</p>}
    </Section>
  )
}
