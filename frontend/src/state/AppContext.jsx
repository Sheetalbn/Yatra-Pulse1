import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { CITY, FEATURES } from '../config/env.js'
import { supabaseOn, currentQueue } from '../data/repo.js'
import { createDecisions, guestPayload } from '../data/decisions.js'
import { adoptSupabaseSession } from '../api/auth.js'
import { LS, loadSavedIds, persistSavedIds } from '../api/client.js'
import { toNeeds } from '../utils/needs.js'
import { currentRegion, useRegion } from '../regions/current.js'

const AppContext = createContext(null)
// 'explore' (region picker) exists only with VITE_FEATURE_REGIONS on; 'eat' only with VITE_FEATURE_EAT_GUIDE on.
const TABS = ['discover', 'price', 'plan', 'access', 'saved', 'profile', ...(FEATURES.regions ? ['explore'] : []), ...(FEATURES.eatGuide ? ['eat'] : []), ...(FEATURES.safety ? ['safety'] : [])]

export function AppProvider({ children }) {
  /* ---------- section 8 contract ---------- */
  // profile = array of access needs, e.g. ['wheelchair', 'parent']; [] = Standard
  const [profile, setProfileState] = useState(() => toNeeds(LS.get('profile', [])))
  // Start at the region's centre (Puducherry: the Promenade, as before).
  const [userLocation, setUserLocation] = useState(() => currentRegion()?.map.center || CITY.center)
  const region = useRegion()
  const [savedIds, setSavedIds] = useState(() => loadSavedIds())
  const [group, setGroup] = useState(null)

  /* ---------- app-level helpers ---------- */
  // Tabs live in the URL hash (#discover, #price, #plan, #access, #saved, #history),
  // so the browser Back button, refresh and shared links all work.
  const fromHash = () => {
    const h = (typeof window !== 'undefined' ? window.location.hash : '').replace('#', '')
    if (h === 'history') return { tab: 'saved', view: 'history' }
    return { tab: TABS.includes(h) ? h : 'discover', view: 'trip' }
  }
  const [activeTab, setActiveTabState] = useState(() => fromHash().tab)
  const [savedView, setSavedViewState] = useState(() => fromHash().view)
  const writeHash = (tab, view) => {
    const h = tab === 'saved' && view === 'history' ? '#history' : `#${tab}`
    if (window.location.hash !== h) window.history.pushState(null, '', h)
  }
  const setActiveTab = useCallback((tab) => {
    setActiveTabState(tab)
    setSavedViewState((v) => { writeHash(tab, tab === 'saved' ? v : 'trip'); return tab === 'saved' ? v : 'trip' })
    window.scrollTo?.({ top: 0 })
  }, [])
  const setSavedView = useCallback((view) => { setSavedViewState(view); writeHash('saved', view) }, [])
  const openHistory = useCallback(() => { setActiveTabState('saved'); setSavedViewState('history'); writeHash('saved', 'history') }, [])
  useEffect(() => {
    const onPop = () => { const { tab, view } = fromHash(); setActiveTabState(tab); setSavedViewState(view) }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [reportTarget, setReportTarget] = useState(null)
  const [immersive, setImmersive] = useState(false) // phone Discover: full-screen deck, no header
  const [darkPage, setDarkPage] = useState(false) // desktop Discover: whole page emerald
  const [mapFocus, setMapFocus] = useState(null) // { id, nonce }
  const [gpsStatus, setGpsStatus] = useState('default') // default | locating | on | denied
  const [announcement, setAnnouncement] = useState('')
  const [user] = useState({ name: 'Guest', isGuest: true }) // legacy field; the real account comes from api/auth.js useSession()
  const announceTimer = useRef(null)

  const setProfile = useCallback((p) => {
    const next = toNeeds(p)
    setProfileState(next)
    LS.set('profile', next)
  }, [])

  /** Turn one need on/off (multi-select). */
  const toggleNeed = useCallback((id) => {
    setProfileState((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      LS.set('profile', next)
      return next
    })
  }, [])

  // Senior & Visual Assist → high contrast + larger text on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('hc', profile.includes('senior_visual'))
  }, [profile])

  // Bumped after every report so every screen re-reads community data.
  const [reportsVersion, setReportsVersion] = useState(0)
  const bumpReports = useCallback(() => setReportsVersion((v) => v + 1), [])

  // Bumped when the user asks to retry the server — screens re-fetch their data.
  const [dataVersion, setDataVersion] = useState(0)
  useEffect(() => {
    const onRetry = () => setDataVersion((v) => v + 1)
    window.addEventListener('yp:retry-data', onRetry)
    return () => window.removeEventListener('yp:retry-data', onRetry)
  }, [])

  useEffect(() => {
    persistSavedIds(savedIds)
  }, [savedIds])

  /** Polite screen-reader announcement (rendered in App's aria-live region). */
  const announce = useCallback((msg) => {
    clearTimeout(announceTimer.current)
    setAnnouncement('')
    announceTimer.current = setTimeout(() => setAnnouncement(msg), 50)
  }, [])

  const toggleSave = useCallback((id) => {
    setSavedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }, [])

  const saveOnly = useCallback((id) => {
    setSavedIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
  }, [])

  const openReport = useCallback((target) => setReportTarget(target || { target_type: 'facility', target_id: null }), [])
  const closeReport = useCallback(() => setReportTarget(null), [])

  /** Jump to the map and focus a facility OR a place by id. */
  const focusFacilityOnMap = useCallback((id, { route = false } = {}) => {
    setMapFocus({ id, route, nonce: Date.now() })
    setActiveTab('access')
  }, [])

  const useGps = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGpsStatus('denied')
      return
    }
    setGpsStatus('locating')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy })
        setGpsStatus('on')
      },
      () => setGpsStatus('denied'), // fall back silently to the Promenade
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  }, [])

  const resetLocation = useCallback(() => {
    setUserLocation(currentRegion()?.map.center || CITY.center)
    setGpsStatus('default')
  }, [])

  // Switching region (only possible with VITE_FEATURE_REGIONS): start from that region's centre.
  const firstRegion = useRef(region?.id)
  useEffect(() => {
    if (region?.id === firstRegion.current) return
    firstRegion.current = region?.id
    setUserLocation(region?.map.center || CITY.center)
    setGpsStatus('default')
  }, [region?.id]) // eslint-disable-line react-hooks/exhaustive-deps -- only a change of region matters

  // ---- one path for every swipe decision (drag, button, keyboard): optimistic, queued, undoable
  const savedRef = useRef(savedIds)
  savedRef.current = savedIds
  const decisionsRef = useRef(null)
  if (!decisionsRef.current) decisionsRef.current = createDecisions({ getSaved: () => savedRef.current, setSaved: setSavedIds })
  const [canUndo, setCanUndo] = useState(() => decisionsRef.current.canUndo())
  const decide = useCallback((placeId, decision) => {
    const e = decisionsRef.current.decide(placeId, decision)
    setCanUndo(true)
    return e
  }, [])
  const undoDecision = useCallback(() => {
    const e = decisionsRef.current.undo()
    setCanUndo(decisionsRef.current.canUndo())
    return e
  }, [])
  const [syncState, setSyncState] = useState({ pending: 0, error: null })

  // ---- Supabase accounts (VITE_FEATURE_SUPABASE): session, guest data hand-over, queue, sync on reconnect
  useEffect(() => {
    if (!supabaseOn()) return undefined
    let stop = () => {}
    let alive = true
    const onOnline = () => currentQueue()?.flush({ force: true })
    window.addEventListener('online', onOnline)
    import('../data/supabaseAuth.js').then(async (m) => {
      if (!alive) return
      stop = await m.watchAuth(async (session) => {
        adoptSupabaseSession(session, m.toUser)
        if (!session) return
        const q = m.queueFor(session.user.id, {
          onChange: (items) => setSyncState((s) => ({ ...s, pending: items.length })),
          onReject: (item, err) => {
            setSyncState((s) => ({ ...s, error: err.message }))
            // a save the server refused: take it back off the device copy too
            if (item.type === 'swipe' && item.payload.decision === 'save') setSavedIds((ids) => ids.filter((x) => x !== item.payload.destination_id))
          },
        })
        await m.adoptGuestData(() => guestPayload(), (ids) => setSavedIds((cur) => [...new Set([...ids, ...cur])]))
        LS.set('swipes', [])
        q.flush()
      })
    }).catch(() => {})
    return () => { alive = false; stop(); window.removeEventListener('online', onOnline) }
  }, [])

  const value = useMemo(
    () => ({
      profile, setProfile, userLocation, setUserLocation, savedIds, toggleSave, openReport, focusFacilityOnMap, group, setGroup,
      decide, undoDecision, canUndo, syncState,
      // extras
      immersive, setImmersive, darkPage, setDarkPage, dataVersion, savedView, setSavedView, openHistory, toggleNeed, reportsVersion, bumpReports, saveOnly, activeTab, setActiveTab, reportTarget, closeReport, mapFocus, gpsStatus, useGps, resetLocation,
      announcement, announce, user,
    }),
    [immersive, darkPage, dataVersion, savedView, openHistory, profile, setProfile, toggleNeed, reportsVersion, bumpReports, userLocation, savedIds, toggleSave, openReport, focusFacilityOnMap, group, saveOnly, activeTab,
      reportTarget, closeReport, mapFocus, gpsStatus, useGps, resetLocation, announcement, announce, user, decide, undoDecision, canUndo, syncState],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>')
  return ctx
}
