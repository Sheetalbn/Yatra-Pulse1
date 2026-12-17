// 3D travel compass mascot (Three.js, built from code — nothing to download).
// Emerald dial with an ivory compass rose and a gold N, a solid #F8C42E metal case,
// glass dome and a spring-loaded needle.
//
// It floats gently. While you drag a card, the needle swings toward that side;
// on Save it points east and hops, on Skip it swings west and shakes, on Flip
// the whole compass spins once.
//
// createCompassScene(canvas, container, { onReady }) → { setDrag(px), react(kind), dispose() }

import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const GOLD = '#f8c42e'
const GOLD_DEEP = '#b5880a'
const EMERALD = '#0a2e26'
const IVORY = '#fbf6ea'
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

function dialTexture(size = 1024) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const R = size / 2
  g.translate(R, R)
  g.fillStyle = EMERALD
  g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fill()

  // rings
  g.strokeStyle = 'rgba(251,246,234,.85)'; g.lineWidth = 6
  g.beginPath(); g.arc(0, 0, R * 0.93, 0, Math.PI * 2); g.stroke()
  g.strokeStyle = GOLD; g.lineWidth = 4
  g.beginPath(); g.arc(0, 0, R * 0.62, 0, Math.PI * 2); g.stroke()

  // ticks every 5°, long every 45°
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2
    const major = i % 9 === 0
    const mid = i % 3 === 0
    const r1 = R * 0.92
    const r0 = R * (major ? 0.8 : mid ? 0.85 : 0.88)
    g.strokeStyle = major ? GOLD : 'rgba(251,246,234,.75)'
    g.lineWidth = major ? 8 : mid ? 4 : 2.5
    g.beginPath(); g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); g.lineTo(Math.sin(a) * r1, -Math.cos(a) * r1); g.stroke()
  }

  // compass rose (8 points)
  const star = (n, rOut, rIn, fill, rot = 0) => {
    g.fillStyle = fill
    g.beginPath()
    for (let i = 0; i < n * 2; i++) {
      const a = rot + (i / (n * 2)) * Math.PI * 2
      const r = i % 2 ? rIn : rOut
      g.lineTo(Math.sin(a) * r, -Math.cos(a) * r)
    }
    g.closePath(); g.fill()
  }
  star(4, R * 0.5, R * 0.07, 'rgba(251,246,234,.16)', Math.PI / 4)
  star(4, R * 0.58, R * 0.09, 'rgba(251,246,234,.28)')

  // letters
  g.textAlign = 'center'; g.textBaseline = 'middle'
  const letter = (t, a, px, color) => {
    g.save(); g.rotate(a); g.fillStyle = color; g.font = `700 ${px}px Fraunces, Georgia, serif`
    g.fillText(t, 0, -R * 0.71); g.restore()
  }
  letter('N', 0, 118, GOLD)
  letter('E', Math.PI / 2, 84, IVORY)
  letter('S', Math.PI, 84, IVORY)
  letter('W', -Math.PI / 2, 84, IVORY)
  for (const [t, a] of [['NE', 1], ['SE', 3], ['SW', 5], ['NW', 7]]) {
    g.save(); g.rotate((a * Math.PI) / 4); g.fillStyle = 'rgba(251,246,234,.6)'; g.font = '600 38px "Plus Jakarta Sans", sans-serif'
    g.fillText(t, 0, -R * 0.73); g.restore()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  grad.addColorStop(0, 'rgba(248,196,46,.9)')
  grad.addColorStop(0.4, 'rgba(248,196,46,.25)')
  grad.addColorStop(1, 'rgba(248,196,46,0)')
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function needleHalf(length, width, material) {
  const s = new THREE.Shape()
  s.moveTo(-width, 0); s.lineTo(0, length); s.lineTo(width, 0); s.lineTo(0, -width * 0.6); s.closePath()
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 3 })
  geo.rotateX(-Math.PI / 2) // lie flat; shape +y → world −z (north)
  return new THREE.Mesh(geo, material)
}

export function createCompassScene(canvas, container, { onReady } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping // keeps #F8C42E true instead of washing it out
  renderer.toneMappingExposure = 1.0

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = envRT.texture

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60)
  scene.add(new THREE.HemisphereLight(0xfff6dc, 0x06201a, 1.1))
  const key = new THREE.DirectionalLight(0xfff1cc, 2.2)
  key.position.set(-2.5, 4, 5)
  scene.add(key)

  /* ---------------- model ---------------- */
  const root = new THREE.Group() // floats + tilts
  const body = new THREE.Group() // face tilted toward the camera
  body.rotation.x = 1.0
  root.add(body)
  scene.add(root)

  const gold = new THREE.MeshPhysicalMaterial({ color: GOLD, metalness: 0.9, roughness: 0.26, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 1.25 })
  const goldDeep = new THREE.MeshPhysicalMaterial({ color: GOLD_DEEP, metalness: 0.9, roughness: 0.35, envMapIntensity: 1.0 })

  // bezel (lathe ring) + back case
  const prof = [[0.92, -0.06], [1.04, -0.12], [1.12, -0.02], [1.1, 0.08], [1.02, 0.14], [0.94, 0.11], [0.92, 0.06]].map(([x, y]) => new THREE.Vector2(x, y))
  const bezel = new THREE.Mesh(new THREE.LatheGeometry(prof, 96), gold)
  body.add(bezel)
  const back = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 0.86, 0.24, 96), goldDeep)
  back.position.y = -0.2
  body.add(back)

  // dial
  const dialTex = dialTexture()
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.93, 96), new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.55, metalness: 0.05 }))
  dial.rotation.x = -Math.PI / 2
  dial.position.y = 0.0
  body.add(dial)

  // needle
  const needle = new THREE.Group()
  needle.position.y = 0.07
  const northMat = new THREE.MeshPhysicalMaterial({ color: GOLD, metalness: 0.75, roughness: 0.25, emissive: GOLD, emissiveIntensity: 0.12 })
  const southMat = new THREE.MeshPhysicalMaterial({ color: IVORY, metalness: 0.1, roughness: 0.35, clearcoat: 0.8 })
  needle.add(needleHalf(0.78, 0.11, northMat))
  const south = needleHalf(0.6, 0.11, southMat)
  south.rotation.y = Math.PI
  needle.add(south)
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 32, 16), gold)
  cap.scale.y = 0.55
  cap.position.y = 0.05
  needle.add(cap)
  body.add(needle)

  // glass dome — a thin, glossy cap that catches the light
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(0.94, 64, 24, 0, Math.PI * 2, 0, 0.5),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, clearcoat: 1, envMapIntensity: 1.8, depthWrite: false }),
  )
  glass.scale.y = 0.34
  glass.position.y = 0.02
  body.add(glass)

  // pocket-compass bail (ring + knob) at north
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 32), gold)
  knob.rotation.x = Math.PI / 2
  knob.position.set(0, 0.02, -1.18)
  body.add(knob)
  const bail = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.048, 20, 64), gold)
  bail.position.set(0, 0.02, -1.45)
  body.add(bail)

  // soft gold halo behind
  const glowTex = glowTexture()
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
  halo.scale.setScalar(3.6)
  halo.position.z = -1.2
  scene.add(halo)

  /* ---------------- sizing ---------------- */
  let W = 1
  let H = 1
  const resize = () => {
    const r = container.getBoundingClientRect()
    W = Math.max(1, r.width)
    H = Math.max(1, r.height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(W, H, false)
    camera.aspect = W / H
    const sizePx = Math.min(H * 0.86, W * 0.8, 520) // compass incl. bail
    const worldH = (2.95 * H) / sizePx
    camera.position.set(0, 0, worldH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))))
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(container)
  resize()

  /* ---------------- motion ---------------- */
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  let drag = 0
  let angle = 0
  let vel = 0
  let override = null // { target, until }
  let hop = 0
  let shake = 0
  let spin = null // { from, start }
  let pulse = 0
  let tilt = 0
  let last = performance.now()
  let raf = 0
  let visible = true
  let readySent = false

  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
  io.observe(container)

  function frame(now) {
    raf = requestAnimationFrame(frame)
    if (!visible || document.hidden) { last = now; return }
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const t = now / 1000

    // needle: spring toward target (drag side, a reaction, or a gentle idle wander)
    let target = drag !== 0 ? clamp(drag * 0.006, -1.35, 1.35) : reduce ? 0 : Math.sin(t * 0.6) * 0.18 + Math.sin(t * 1.7) * 0.05
    if (override && now < override.until) target = override.target
    else override = null
    vel += (42 * (target - angle) - 4.2 * vel) * dt
    angle += vel * dt
    needle.rotation.y = -angle

    // whole compass leans toward the drag
    tilt += (clamp(drag * 0.0009, -0.35, 0.35) - tilt) * Math.min(1, dt * 8)
    hop = Math.max(0, hop - dt * 2.2)
    shake = Math.max(0, shake - dt * 2.5)
    pulse = Math.max(0, pulse - dt * 1.6)
    const float = reduce ? 0 : Math.sin(t * 1.3) * 0.05
    root.position.y = float + Math.sin((1 - hop) * Math.PI) * hop * 0.35
    root.rotation.y = tilt + (spin ? Math.min(1, (now - spin.start) / 750) * Math.PI * 2 : 0)
    if (spin && now - spin.start > 750) spin = null
    root.rotation.z = (reduce ? 0 : Math.sin(t * 0.5) * 0.04) - tilt * 0.25 + Math.sin(t * 40) * shake * 0.08
    halo.material.opacity = 0.24 + pulse * 0.4 + (reduce ? 0 : Math.sin(t * 1.3) * 0.03)

    renderer.render(scene, camera)
    if (!readySent) { readySent = true; onReady?.() }
  }
  raf = requestAnimationFrame(frame)

  return {
    setDrag(px) { drag = Number(px) || 0 },
    react(kind) {
      const now = performance.now()
      if (kind === 'save') { override = { target: Math.PI / 2, until: now + 900 }; vel += 6; hop = 1; pulse = 1 }
      else if (kind === 'skip') { override = { target: -Math.PI / 2, until: now + 900 }; vel -= 6; shake = 1 }
      else if (kind === 'flip') { spin = { start: now }; pulse = 0.6 }
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      scene.traverse((o) => {
        o.geometry?.dispose?.()
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
        mats.forEach((m) => { m.map?.dispose?.(); m.dispose?.() })
      })
      dialTex.dispose()
      glowTex.dispose()
      envRT.dispose()
      pmrem.dispose()
      renderer.dispose()
    },
  }
}
