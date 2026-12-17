// Soft background melody for the 60-second stories, made live with Web Audio
// (no audio files, nothing to license). A music-box / kalimba line in the
// Mohanam pentatonic (Sa Ri Ga Pa Dha — a sweet, bright raga) over a quiet
// tanpura-like drone, with a gentle echo. Kept low so the voice stays clear.

const SA = 261.63 // C4
const SCALE = [0, 2, 4, 7, 9] // Mohanam: Sa Ri Ga Pa Dha (semitones)
// A gentle, repeating phrase (scale degree, octave, beats)
const PHRASE = [
  [0, 1, 1], [2, 1, 1], [3, 1, 1], [4, 1, 2],
  [3, 1, 1], [2, 1, 1], [1, 1, 2],
  [2, 1, 1], [3, 1, 1], [4, 1, 1], [0, 2, 2],
  [4, 1, 1], [3, 1, 1], [2, 1, 1], [0, 1, 2],
]
const BEAT = 0.42 // seconds

const freq = (deg, oct) => SA * 2 ** ((SCALE[deg] + 12 * (oct - 1)) / 12)

let ctx = null
let master = null
let timer = null
let drone = []
let step = 0
let nextAt = 0

function pluck(t, f, gainPeak) {
  const o1 = ctx.createOscillator()
  const o2 = ctx.createOscillator()
  const g = ctx.createGain()
  o1.type = 'sine'
  o2.type = 'triangle'
  o1.frequency.value = f
  o2.frequency.value = f * 2 // soft shimmer an octave up
  const g2 = ctx.createGain()
  g2.gain.value = 0.18
  o1.connect(g)
  o2.connect(g2).connect(g)
  g.connect(master)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gainPeak, t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6)
  o1.start(t); o2.start(t)
  o1.stop(t + 1.7); o2.stop(t + 1.7)
}

function schedule() {
  // keep ~1 s of notes queued ahead
  while (nextAt < ctx.currentTime + 1) {
    const [deg, oct, beats] = PHRASE[step % PHRASE.length]
    pluck(nextAt, freq(deg, oct + 1), 0.5)
    if (step % 4 === 0) pluck(nextAt, freq(0, 1), 0.22) // soft low Sa on the down-beat
    nextAt += beats * BEAT
    step += 1
  }
}

function startDrone() {
  for (const [f, v] of [[SA / 2, 0.05], [(SA / 2) * 1.5, 0.035], [SA, 0.02]]) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const lfo = ctx.createOscillator()
    const lg = ctx.createGain()
    o.type = 'sine'
    o.frequency.value = f
    lfo.frequency.value = 0.18 + Math.random() * 0.1
    lg.gain.value = v * 0.4
    lfo.connect(lg).connect(g.gain)
    g.gain.value = v
    o.connect(g).connect(master)
    o.start(); lfo.start()
    drone.push(o, lfo)
  }
}

/** Start the melody (call from a click/tap — browsers need a gesture for sound). */
export function startMelody(volume = 0.12) {
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  stopMelody(0)
  ctx = new AC()
  master = ctx.createGain()
  // gentle echo + soft low-pass for a warm, sweet tone
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 2600
  const delay = ctx.createDelay(1)
  delay.delayTime.value = 0.32
  const fb = ctx.createGain()
  fb.gain.value = 0.28
  master.connect(lp)
  lp.connect(ctx.destination)
  lp.connect(delay)
  delay.connect(fb).connect(delay)
  delay.connect(ctx.destination)
  master.gain.setValueAtTime(0.0001, ctx.currentTime)
  master.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + 1.2)
  step = 0
  nextAt = ctx.currentTime + 0.15
  startDrone()
  schedule()
  timer = setInterval(schedule, 250)
}

/** Fade out and stop. */
export function stopMelody(fadeMs = 1500) {
  if (!ctx) return
  const c = ctx
  const m = master
  clearInterval(timer)
  timer = null
  const end = c.currentTime + fadeMs / 1000
  try {
    m.gain.cancelScheduledValues(c.currentTime)
    m.gain.setValueAtTime(Math.max(0.0001, m.gain.value), c.currentTime)
    m.gain.exponentialRampToValueAtTime(0.0001, end + 0.01)
  } catch { /* already closed */ }
  const ds = drone
  drone = []
  ctx = null
  master = null
  setTimeout(() => { ds.forEach((o) => { try { o.stop() } catch { /* stopped */ } }); c.close().catch(() => {}) }, fadeMs + 80)
}
