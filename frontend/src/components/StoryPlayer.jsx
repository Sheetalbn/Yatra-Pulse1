// Heritage Story card (WEB_CONTEXT 6e): read aloud in the sweetest female voice the
// device has (Indian English first), slightly higher and slower, over a soft
// music-box melody (src/audio/melody.js). The text is always shown too.
import { useEffect, useRef, useState } from 'react'
import { Play, Square, Headphones, ChevronDown, Music, Music2 } from 'lucide-react'
import { startMelody, stopMelody } from '../audio/melody.js'
import { useApp } from '../state/AppContext.jsx'
import { haversine } from '../utils/geo.js'

const GEOFENCE_M = 60

// Warm, gentle female voices, best first (Edge/Windows, macOS/iOS, Chrome/Android).
const SWEET_VOICES = [
  'Microsoft Neerja Online (Natural)', 'Microsoft Neerja', 'Veena', 'Google UK English Female', 'Samantha',
  'Microsoft Aria Online (Natural)', 'Microsoft Jenny Online (Natural)', 'Karen', 'Moira', 'Tessa', 'Microsoft Zira',
]
const FEMALE_HINT = /female|woman|neerja|heera|veena|aria|jenny|zira|samantha|karen|moira|tessa|serena|kate|swara/i

function pickVoice() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('en'))
  for (const name of SWEET_VOICES) {
    const v = voices.find((x) => x.name === name || x.name.startsWith(name))
    if (v) return v
  }
  return voices.find((v) => v.lang === 'en-IN' && FEMALE_HINT.test(v.name))
    || voices.find((v) => FEMALE_HINT.test(v.name))
    || voices.find((v) => v.lang === 'en-IN')
    || voices[0] || null
}

const musicPref = () => { try { return localStorage.getItem('yp:storyMusic') !== 'off' } catch { return true } }

export default function StoryPlayer({ place, compact = false, glass = false }) {
  const { announce, gpsStatus, userLocation } = useApp()
  const [playing, setPlaying] = useState(false)
  const [open, setOpen] = useState(!compact)
  const [progress, setProgress] = useState(0)
  const timer = useRef(null)
  const story = place?.story
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window
  const [music, setMusic] = useState(musicPref)

  // voices load asynchronously in Chrome; ask early so the sweet voice is ready on first tap
  useEffect(() => {
    if (!supported) return undefined
    const load = () => window.speechSynthesis.getVoices()
    load()
    window.speechSynthesis.addEventListener?.('voiceschanged', load)
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', load)
  }, [supported])

  // Geofence: only with GPS on, only a prompt (browsers block autoplay)
  const nearby = gpsStatus === 'on' && story && haversine(userLocation, place) <= GEOFENCE_M

  useEffect(() => () => stop(), []) // eslint-disable-line react-hooks/exhaustive-deps

  function stop() {
    clearInterval(timer.current)
    if (supported) window.speechSynthesis.cancel()
    stopMelody(600)
    setPlaying(false)
  }

  function toggleMusic(e) {
    e?.stopPropagation()
    const next = !music
    setMusic(next)
    try { localStorage.setItem('yp:storyMusic', next ? 'on' : 'off') } catch { /* ignore */ }
    if (playing) { if (next) startMelody(); else stopMelody(500) }
  }

  function play(e) {
    e?.stopPropagation()
    if (!story) return
    setOpen(true)
    if (!supported) {
      announce('Audio is not supported in this browser. The story text is shown below.')
      return
    }
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(story.text_en)
    const v = pickVoice()
    if (v) u.voice = v
    u.lang = v?.lang || 'en-IN'
    u.rate = 0.9 // unhurried
    u.pitch = 1.18 // a little brighter and sweeter
    u.onend = () => { clearInterval(timer.current); setPlaying(false); setProgress(100); stopMelody(2200) }
    u.onerror = () => { clearInterval(timer.current); setPlaying(false); stopMelody(600) }
    if (music) startMelody()
    const start = Date.now()
    setProgress(0)
    clearInterval(timer.current)
    timer.current = setInterval(() => {
      setProgress(Math.min(99, ((Date.now() - start) / 1000 / (story.duration_sec || 60)) * 100))
    }, 500)
    window.speechSynthesis.speak(u)
    setPlaying(true)
  }

  if (!story) return null

  return (
    <div className={glass ? 'rounded-2xl bg-white/10 p-2 ring-1 ring-white/20 backdrop-blur-md' : 'rounded-2xl bg-gold-100/70 p-3 ring-1 ring-gold-300'} onPointerDownCapture={(e) => e.stopPropagation()}>
      {nearby && <p className="mb-2 text-sm font-semibold text-brand-800">📍 You're here. Play the story?</p>}
      <div className="flex items-center gap-3">
        <button type="button" onClick={playing ? stop : play}
          className={glass ? 'inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-white px-3.5 text-sm font-semibold text-[#06201a]' : 'inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-gold-500 px-4 text-sm font-bold text-brand-900 hover:brightness-105'}
          aria-label={playing ? `Stop story: ${story.title}` : `Play 60-second story: ${story.title}`}>
          {playing ? <Square size={16} fill="currentColor" aria-hidden /> : <Play size={16} fill="currentColor" aria-hidden />}
          {playing ? 'Stop' : 'Play 60-sec story'}
        </button>
        <div className="min-w-0 flex-1">
          <p className={`flex items-center gap-1 truncate text-sm font-semibold ${glass ? 'text-white' : 'text-brand-900'}`}><Headphones size={14} aria-hidden />{story.title}</p>
          <div className={`mt-1 h-1.5 overflow-hidden rounded-full ${glass ? 'bg-white/20' : 'bg-gold-200'}`} aria-hidden>
            <div className={`h-full transition-all ${glass ? 'bg-gold-300' : 'bg-gold-600'}`} style={{ width: `${progress}%` }} />
          </div>
        </div>
        <button type="button" onClick={toggleMusic} aria-pressed={music} aria-label={music ? 'Background melody on, turn off' : 'Background melody off, turn on'} title="Background melody"
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${glass ? 'text-white hover:bg-white/10' : 'text-brand-800 hover:bg-gold-100'} ${music ? '' : 'opacity-50'}`}>
          {music ? <Music2 size={18} aria-hidden /> : <Music size={18} aria-hidden />}
        </button>
        {compact && (
          <button type="button" onClick={(e) => { e.stopPropagation(); setOpen((o) => !o) }} aria-expanded={open} aria-label="Show story text"
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${glass ? 'text-white hover:bg-white/10' : 'text-brand-800 hover:bg-gold-100'}`}>
            <ChevronDown size={20} className={`transition ${open ? 'rotate-180' : ''}`} aria-hidden />
          </button>
        )}
      </div>
      {open && <p className={`mt-3 text-sm leading-relaxed ${glass ? 'max-h-32 overflow-y-auto px-1 text-white/90' : 'text-brand-900'}`}>{story.text_en}</p>}
    </div>
  )
}
