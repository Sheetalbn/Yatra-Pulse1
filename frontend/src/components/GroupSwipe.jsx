import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Users, ArrowLeft, Copy, PartyPopper, UserPlus, LogOut, CheckCircle2, XCircle, Check } from 'lucide-react'
import { useApp } from '../state/AppContext.jsx'
import { getDiscoveryFeed, openGroupChannel, makeGroupCode, recordSwipe } from '../api/client.js'
import { NEEDS, needsLabel, toNeeds } from '../utils/needs.js'
import { computeGroupMatches, mergeGroup } from '../utils/groupRules.js'
import SwipeCard, { SwipeButtons } from './SwipeCard.jsx'
import { SectionTitle, Chip, ErrorState, LoadingState, errorText } from './ui.jsx'

const memberId = () => `m-${Math.random().toString(36).slice(2, 8)}`

export default function GroupSwipe({ onClose }) {
  const { group, setGroup, profile, announce, userLocation } = useApp()
  const [places, setPlaces] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  useEffect(() => {
    getDiscoveryFeed({ mode: 'popular', budgetMax: 3000, categories: ['all'], radiusKm: null, userLocation })
      .then(setPlaces)
      .catch((e) => setLoadError(e))
      .finally(() => setLoading(false))
  }, [userLocation])

  return (
    <div>
      <SectionTitle
        icon={Users}
        title="Group Swipe"
        subtitle="A place is a match only if everyone likes it and it works for everyone's access needs."
        right={
          <button type="button" onClick={onClose} className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
            <ArrowLeft size={18} aria-hidden /> Back
          </button>
        }
      />
      {loading ? (
        <LoadingState label="Loading places…" />
      ) : loadError ? (
        <ErrorState title="Couldn't load places for the group" message={errorText(loadError)} onRetry={() => window.location.reload()} />
      ) : group ? (
        <GroupSession places={places} group={group} setGroup={setGroup} announce={announce} />
      ) : (
        <GroupSetup defaultPreset={profile} onReady={setGroup} />
      )}
    </div>
  )
}

/* ------------------------------ Setup ------------------------------ */

function GroupSetup({ defaultPreset, onReady }) {
  const [name, setName] = useState('')
  const [needs, setNeeds] = useState(() => toNeeds(defaultPreset))
  const toggle = (id) => setNeeds((n) => (n.includes(id) ? n.filter((x) => x !== id) : [...n, id]))
  const [code, setCode] = useState('')
  const [error, setError] = useState('')

  const start = (joinCode) => {
    const trimmed = name.trim()
    if (!trimmed) return setError('Please enter your name first.')
    const c = (joinCode || makeGroupCode()).toUpperCase()
    if (!/^[A-Z0-9]{4}$/.test(c)) return setError('Group codes have 4 letters or numbers.')
    const id = memberId()
    onReady({ code: c, meId: id, members: { [id]: { name: trimmed, needs } }, swipes: { [id]: {} } })
  }

  return (
    <div className="card-surface mx-auto max-w-lg space-y-5 rounded-3xl bg-white p-5 ring-1 ring-slate-200">
      <label className="block">
        <span className="text-sm font-semibold text-slate-800">Your name</span>
        <input value={name} onChange={(e) => { setName(e.target.value); setError('') }} placeholder="e.g. Priya"
          className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base" />
      </label>
      <div>
        <span className="text-sm font-semibold text-slate-800">Your access needs <span className="font-normal text-slate-600">(choose any, or none)</span></span>
        <NeedPicker needs={needs} onToggle={toggle} onClear={() => setNeeds([])} />
      </div>
      {error && <p className="text-sm font-semibold text-rose-700" role="alert">{error}</p>}
      <button type="button" onClick={() => start()} className="min-h-12 w-full rounded-xl bg-brand-700 text-base font-bold text-white hover:bg-brand-800">
        Create a group
      </button>
      <div className="flex items-center gap-3 text-xs font-semibold uppercase text-slate-500"><span className="h-px flex-1 bg-slate-200" />or join one<span className="h-px flex-1 bg-slate-200" /></div>
      <div className="flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 4))} placeholder="CODE" aria-label="Group code"
          className="min-h-12 w-32 rounded-xl border border-slate-300 px-3 text-center font-mono text-lg tracking-[0.3em]" />
        <button type="button" onClick={() => start(code)} className="min-h-12 flex-1 rounded-xl bg-slate-900 font-bold text-white hc-dark-bg">Join group</button>
      </div>
      <p className="text-xs text-slate-500">Tip: open this site in a second browser tab and join with the same code. Swipes sync between tabs on this device.</p>
    </div>
  )
}

/* ------------------------------ Session ------------------------------ */

function GroupSession({ places, group, setGroup, announce }) {
  const groupRef = useRef(group)
  useEffect(() => { groupRef.current = group }, [group])
  const channel = useRef(null)
  const topRef = useRef(null)
  const [celebrate, setCelebrate] = useState(null)
  const [copied, setCopied] = useState(false)
  const prevMatchIds = useRef(null)

  const me = group.members[group.meId]
  const mySwipes = group.swipes[group.meId]
  const queue = useMemo(() => places.filter((p) => !mySwipes?.[p.id]), [places, mySwipes])
  const top = queue[0]

  // Open BroadcastChannel and exchange state
  useEffect(() => {
    const ch = openGroupChannel(group.code, (msg) => {
      if (!msg || msg.code !== group.code) return
      if (msg.type === 'hello' || msg.type === 'state') {
        setGroup((g) => mergeGroup(g, { members: msg.members, swipes: msg.swipes }))
        if (msg.type === 'hello') ch.post({ type: 'state', code: group.code, members: groupRef.current.members, swipes: groupRef.current.swipes })
      }
      if (msg.type === 'swipe') {
        setGroup((g) => mergeGroup(g, { members: {}, swipes: { [msg.memberId]: { [msg.placeId]: msg.dir } } }))
      }
    })
    channel.current = ch
    ch.post({ type: 'hello', code: group.code, members: groupRef.current.members, swipes: groupRef.current.swipes })
    return () => ch.close()
  }, [group.code]) // eslint-disable-line react-hooks/exhaustive-deps

  const { matches, notMatches } = useMemo(() => computeGroupMatches(places, group), [places, group])

  // Match celebration when a new match appears
  useEffect(() => {
    const seen = prevMatchIds.current
    const fresh = seen && matches.find((m) => !seen.has(m.id))
    if (fresh && Object.keys(group.members).length > 1) {
      setCelebrate(fresh)
      announce(`It's a match: ${fresh.name}`)
    }
    prevMatchIds.current = new Set(matches.map((m) => m.id))
  }, [matches]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSwiped = useCallback(
    (dir) => {
      const p = queue[0]
      if (!p) return
      recordSwipe(p.id, dir)
      setGroup((g) => mergeGroup(g, { members: {}, swipes: { [g.meId]: { [p.id]: dir } } }))
      channel.current?.post({ type: 'swipe', code: group.code, memberId: group.meId, placeId: p.id, dir })
      announce(dir === 'right' ? `You liked ${p.name}` : `You skipped ${p.name}`)
    },
    [queue, setGroup, group.code, group.meId, announce],
  )

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return
      if (e.key === 'ArrowRight') topRef.current?.swipe('right')
      if (e.key === 'ArrowLeft') topRef.current?.swipe('left')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** One-screen demo: add "Appa" (wheelchair) who likes every place. */
  const addDemoMember = () => {
    const id = 'demo-appa'
    const swipes = Object.fromEntries(places.map((p) => [p.id, 'right']))
    const patch = { members: { [id]: { name: 'Appa', needs: ['wheelchair'] } }, swipes: { [id]: swipes } }
    setGroup((g) => mergeGroup(g, patch))
    channel.current?.post({ type: 'state', code: group.code, ...patch })
    announce('Appa joined with the Wheelchair need')
  }

  /** Change my needs and tell the other tabs. */
  const updateMyNeeds = (fn) => {
    const next = fn(toNeeds(me.needs ?? me.preset))
    const patch = { members: { [group.meId]: { ...me, needs: next } }, swipes: {} }
    setGroup((g) => mergeGroup(g, patch))
    channel.current?.post({ type: 'state', code: group.code, ...patch })
    announce(`Your needs: ${needsLabel(next)}`)
  }

  const copyCode = async () => {
    try { await navigator.clipboard.writeText(group.code); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
      <div className="mx-auto w-full min-w-0 max-w-md">
        <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-brand-50 p-3 ring-1 ring-gold-200">
          <div>
            <p className="text-xs font-semibold uppercase text-brand-800">Group code</p>
            <p className="font-mono text-2xl font-black tracking-[0.3em] text-brand-900">{group.code}</p>
          </div>
          <button type="button" onClick={copyCode} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-semibold text-brand-800 ring-1 ring-gold-200">
            {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="relative h-[520px]">
          {top ? (
            queue.slice(0, 3).map((p, i) => (
              <SwipeCard key={p.id} ref={i === 0 ? topRef : null} place={p} mode="popular" profile={me.needs ?? me.preset} isTop={i === 0} stackIndex={i} onSwiped={handleSwiped} showStory={false} />
            )).reverse()
          ) : (
            <div className="card-surface grid h-full place-items-center rounded-3xl bg-white p-6 text-center ring-1 ring-slate-200">
              <div>
                <p className="text-lg font-bold text-slate-900">You've swiped every place</p>
                <p className="mt-1 text-sm text-slate-600">See your group's matches on the right (or below).</p>
              </div>
            </div>
          )}
        </div>
        <SwipeButtons disabled={!top} onSkip={() => topRef.current?.swipe('left')} onSave={() => topRef.current?.swipe('right')} saveLabel="Like" />
      </div>

      <div className="min-w-0 space-y-4">
        <section className="card-surface rounded-3xl bg-white p-4 ring-1 ring-slate-200">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-600">Members ({Object.keys(group.members).length})</h2>
          <ul className="space-y-1.5">
            {Object.entries(group.members).map(([id, m]) => (
              <li key={id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                <span className="font-semibold text-slate-900">{m.name}{id === group.meId && ' (you)'}</span>
                <span className="text-right text-slate-600">{needsLabel(m.needs ?? m.preset, { short: true })} · {Object.keys(group.swipes[id] || {}).length} swipes</span>
              </li>
            ))}
          </ul>
          <details className="mt-3 rounded-xl bg-slate-50 p-2">
            <summary className="flex min-h-12 cursor-pointer items-center px-1 text-sm font-semibold text-slate-800">Change my access needs</summary>
            <NeedPicker needs={toNeeds(me.needs ?? me.preset)} onToggle={(nid) => updateMyNeeds((n) => (n.includes(nid) ? n.filter((x) => x !== nid) : [...n, nid]))} onClear={() => updateMyNeeds(() => [])} />
          </details>
          <div className="mt-3 flex flex-wrap gap-2">
            {!group.members['demo-appa'] && (
              <button type="button" onClick={addDemoMember} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-gold-100 px-3 text-sm font-semibold text-brand-900">
                <UserPlus size={16} aria-hidden /> Add Appa (wheelchair) to try it
              </button>
            )}
            <button type="button" onClick={() => setGroup(null)} className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-slate-700 ring-1 ring-slate-300">
              <LogOut size={16} aria-hidden /> Leave group
            </button>
          </div>
        </section>

        <section className="card-surface rounded-3xl bg-white p-4 ring-1 ring-slate-200">
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-emerald-700"><CheckCircle2 size={16} aria-hidden />Matches ({matches.length})</h2>
          {matches.length ? (
            <ul className="space-y-1.5">
              {matches.map((p) => <li key={p.id} className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200">{p.name}</li>)}
            </ul>
          ) : (
            <p className="text-sm text-slate-600">No matches yet. Keep swiping!</p>
          )}
        </section>

        {notMatches.length > 0 && (
          <section className="card-surface rounded-3xl bg-white p-4 ring-1 ring-slate-200">
            <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-slate-600"><XCircle size={16} aria-hidden />Why not a match</h2>
            <ul className="space-y-1.5 text-sm">
              {notMatches.slice(0, 8).map(({ place, reasons }) => (
                <li key={place.id} className="rounded-xl bg-slate-50 px-3 py-2">
                  <span className="font-semibold text-slate-900">{place.name}:</span> <span className="text-slate-700">{reasons.join('; ')}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <AnimatePresence>
        {celebrate && (
          <motion.div className="fixed inset-0 z-50 grid place-items-center bg-brand-900/75 p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            role="dialog" aria-modal="true" aria-label="It's a match" onClick={() => setCelebrate(null)}>
            <motion.div initial={{ scale: 0.7, rotate: -4 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}
              className={`w-full max-w-sm overflow-hidden rounded-3xl bg-white text-center shadow-2xl`}>
              <div className={`bg-linear-to-br ${celebrate.header_gradient} p-8`}>
                <PartyPopper size={56} className="mx-auto text-white drop-shadow" aria-hidden />
                <p className="mt-2 text-3xl font-black text-white drop-shadow">It's a match!</p>
              </div>
              <div className="p-5">
                <p className="text-lg font-bold text-slate-900">{celebrate.name}</p>
                <p className="mt-1 text-sm text-slate-600">Everyone liked it, and it works for everyone's access needs.</p>
                <button type="button" autoFocus onClick={() => setCelebrate(null)} className="mt-4 min-h-12 w-full rounded-xl bg-brand-700 font-bold text-white">Keep swiping</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Multi-select access needs (Standard = none). */
function NeedPicker({ needs, onToggle, onClear }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <Chip active={needs.length === 0} onClick={onClear}>Standard</Chip>
      {NEEDS.map((n) => (
        <Chip key={n.id} active={needs.includes(n.id)} onClick={() => onToggle(n.id)}>
          {needs.includes(n.id) ? '✓ ' : ''}{n.label}
        </Chip>
      ))}
    </div>
  )
}
