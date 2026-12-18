// "Pulse Pin" — the Yatra Pulse 3D mascot (Three.js, built from code — nothing to download).
//
// A solid #F8C42E gold map pin floats over a small emerald street-map disc. Every
// couple of seconds the disc gives a heartbeat — two gold rings ripple out from under
// the pin (the "pulse" in Yatra Pulse) — and a glowing route draws itself across the
// streets to the pin. The map is a generic street grid, not one city, so the mascot
// still fits when the app grows beyond Puducherry.
//
// While you drag a card the pin leans that way; Save → the pin hops and an emerald
// pulse goes out; Skip → it wobbles "no" and the route redraws; Flip → the map spins.
//
// createPulsePinScene(canvas, container, { onReady }) → { setDrag(px), react(kind), dispose() }

import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const GOLD = '#f8c42e'
const GOLD_DEEP = '#b5880a'
const EMERALD = '#0a2e26'
const EMERALD_LIT = '#34d399'
const IVORY = '#fbf6ea'
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

/* ---------------- textures ---------------- */

// A small made-up town seen from above: a slightly skewed street grid, a few
// diagonals, a coastline on one side and gold dots for places.
function mapTexture(size = 1024) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const R = size / 2
  g.fillStyle = EMERALD
  g.fillRect(0, 0, size, size)

  // sea along the east edge
  g.fillStyle = '#0d3b35'
  g.beginPath()
  g.moveTo(size * 0.8, 0)
  g.bezierCurveTo(size * 0.74, size * 0.3, size * 0.86, size * 0.62, size * 0.78, size)
  g.lineTo(size, size); g.lineTo(size, 0); g.closePath(); g.fill()
  g.strokeStyle = 'rgba(248,196,46,.35)'; g.lineWidth = 4
  g.beginPath()
  g.moveTo(size * 0.8, 0)
  g.bezierCurveTo(size * 0.74, size * 0.3, size * 0.86, size * 0.62, size * 0.78, size)
  g.stroke()

  // street grid (minor + major roads), rotated a little so it looks hand-made
  g.save()
  g.translate(R, R); g.rotate(-0.12); g.translate(-R, -R)
  for (let i = -2; i <= 14; i++) {
    const p = i * (size / 12)
    const major = i % 4 === 1
    g.strokeStyle = major ? 'rgba(251,246,234,.55)' : 'rgba(251,246,234,.2)'
    g.lineWidth = major ? 7 : 3
    g.beginPath(); g.moveTo(p, -size * 0.2); g.lineTo(p + (i % 3) * 6, size * 1.2); g.stroke()
    g.beginPath(); g.moveTo(-size * 0.2, p); g.lineTo(size * 1.2, p - (i % 2) * 8); g.stroke()
  }
  // two diagonals / a ring road
  g.strokeStyle = 'rgba(251,246,234,.4)'; g.lineWidth = 6
  g.beginPath(); g.moveTo(0, size * 0.95); g.lineTo(size * 0.7, size * 0.15); g.stroke()
  g.beginPath(); g.arc(R * 0.9, R * 1.05, size * 0.3, 0.2, Math.PI * 1.4); g.stroke()
  g.restore()

  // a park block
  g.fillStyle = 'rgba(52,211,153,.18)'
  g.fillRect(size * 0.2, size * 0.22, size * 0.14, size * 0.11)

  // place dots
  const dots = [[0.28, 0.62], [0.42, 0.3], [0.62, 0.7], [0.18, 0.4], [0.66, 0.4], [0.36, 0.82]]
  for (const [x, y] of dots) {
    g.fillStyle = 'rgba(248,196,46,.25)'
    g.beginPath(); g.arc(x * size, y * size, 22, 0, Math.PI * 2); g.fill()
    g.fillStyle = GOLD
    g.beginPath(); g.arc(x * size, y * size, 9, 0, Math.PI * 2); g.fill()
  }

  // fade the edge into darkness so the disc reads as a lit "spot" of map
  const vig = g.createRadialGradient(R, R, R * 0.55, R, R, R)
  vig.addColorStop(0, 'rgba(4,20,16,0)')
  vig.addColorStop(1, 'rgba(4,20,16,.75)')
  g.fillStyle = vig
  g.fillRect(0, 0, size, size)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function glowTexture(size = 256, color = '248,196,46') {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grd.addColorStop(0, `rgba(${color},.9)`)
  grd.addColorStop(0.35, `rgba(${color},.35)`)
  grd.addColorStop(1, `rgba(${color},0)`)
  g.fillStyle = grd
  g.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function shadowTexture(size = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  grd.addColorStop(0, 'rgba(0,0,0,.6)')
  grd.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(c)
}

/* ---------------- geometry ---------------- */

// Classic map-pin teardrop as a lathe: a sphere on top, tangent sides down to the tip.
function pinGeometry(R = 0.5, cy = 1.1) {
  const pts = [new THREE.Vector2(0.0001, 0)]
  const phi = Math.acos(R / cy) // angle (from straight down) of the tangent point
  // straight tangent side from the tip
  const tx = R * Math.sin(phi)
  const ty = cy - R * Math.cos(phi)
  for (let i = 1; i <= 6; i++) pts.push(new THREE.Vector2((tx * i) / 6, (ty * i) / 6))
  // arc from the tangent point over the top
  const steps = 40
  for (let i = 1; i <= steps; i++) {
    const a = phi + ((Math.PI - phi) * i) / steps // phi … π (measured from straight down)
    pts.push(new THREE.Vector2(Math.max(0.0001, R * Math.sin(a)), cy - R * Math.cos(a)))
  }
  return new THREE.LatheGeometry(pts, 96)
}

/* ---------------- scene ---------------- */

export function createPulsePinScene(canvas, container, { onReady } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping // keeps #F8C42E true
  renderer.toneMappingExposure = 1.0

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = envRT.texture

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60)
  scene.add(new THREE.HemisphereLight(0xfff6dc, 0x06201a, 1.1))
  const key = new THREE.DirectionalLight(0xfff1cc, 2.4)
  key.position.set(-2.5, 5, 4)
  scene.add(key)

  const root = new THREE.Group() // whole mascot (leans with drag)
  scene.add(root)

  /* map disc */
  const world = new THREE.Group() // disc + route + rings (spins on flip)
  root.add(world)
  const mapTex = mapTexture()
  const DISC_R = 1.35
  const disc = new THREE.Mesh(new THREE.CircleGeometry(DISC_R, 96), new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.8, metalness: 0.05 }))
  disc.rotation.x = -Math.PI / 2
  world.add(disc)
  const gold = new THREE.MeshPhysicalMaterial({ color: GOLD, metalness: 0.9, roughness: 0.26, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 1.25 })
  const goldDeep = new THREE.MeshPhysicalMaterial({ color: GOLD_DEEP, metalness: 0.9, roughness: 0.38, envMapIntensity: 1.0 })
  const rim = new THREE.Mesh(new THREE.TorusGeometry(DISC_R, 0.035, 16, 128), gold)
  rim.rotation.x = Math.PI / 2
  world.add(rim)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(DISC_R, DISC_R * 0.92, 0.12, 96, 1, true), goldDeep)
  base.position.y = -0.06
  world.add(base)

  /* route that draws itself in: a gold tube along the streets, ending under the pin */
  const routePts = [
    [-1.05, 0.55], [-0.6, 0.5], [-0.55, 0.05], [-0.15, 0.0], [-0.1, -0.45], [0.3, -0.5], [0.32, -0.12], [0.0, 0.0],
  ].map(([x, z]) => new THREE.Vector3(x, 0.025, z))
  const routeCurve = new THREE.CatmullRomCurve3(routePts, false, 'catmullrom', 0.05)
  const routeGeo = new THREE.TubeGeometry(routeCurve, 160, 0.028, 8, false)
  const routeMat = new THREE.MeshBasicMaterial({ color: GOLD, toneMapped: false })
  const route = new THREE.Mesh(routeGeo, routeMat)
  world.add(route)
  const routeTotal = routeGeo.index.count
  const routeGlowTex = glowTexture(128)
  const routeHead = new THREE.Sprite(new THREE.SpriteMaterial({ map: routeGlowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
  routeHead.scale.setScalar(0.34)
  world.add(routeHead)
  const startDot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 24), new THREE.MeshBasicMaterial({ color: IVORY }))
  startDot.position.copy(routePts[0]).setY(0.03)
  world.add(startDot)

  /* heartbeat rings */
  const ringGeo = new THREE.RingGeometry(0.9, 1, 96)
  const rings = Array.from({ length: 3 }, () => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }))
    m.rotation.x = -Math.PI / 2
    m.position.y = 0.02
    world.add(m)
    return { mesh: m, t: 1, color: GOLD }
  })
  let ringNext = 0
  const emitRing = (color = GOLD) => {
    const r = rings[ringNext++ % rings.length]
    r.t = 0
    r.mesh.material.color.set(color)
  }

  /* the pin */
  const pin = new THREE.Group()
  root.add(pin)
  const pinBody = new THREE.Mesh(pinGeometry(0.5, 1.1), gold)
  pin.add(pinBody)
  // emerald "gem" puck through the head — shows as a round window on both faces
  const gem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.21, 0.21, 1.02, 48),
    new THREE.MeshPhysicalMaterial({ color: EMERALD, metalness: 0.2, roughness: 0.15, clearcoat: 1, emissive: EMERALD_LIT, emissiveIntensity: 0.08 }),
  )
  gem.rotation.x = Math.PI / 2
  gem.position.y = 1.1
  pin.add(gem)
  const gemRing = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.03, 16, 64), new THREE.MeshPhysicalMaterial({ color: IVORY, roughness: 0.3, clearcoat: 1 }))
  gemRing.position.set(0, 1.1, 0.5)
  const gemRingBack = gemRing.clone()
  gemRingBack.position.z = -0.5
  pin.add(gemRing, gemRingBack)
  pin.scale.setScalar(0.78)

  // soft shadow under the pin + gold halo behind everything
  const shadowTex = shadowTexture()
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.03
  root.add(shadow)
  const haloTex = glowTexture()
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
  halo.scale.setScalar(3.4)
  halo.position.set(0, 0.9, -1.6)
  scene.add(halo)

  /* ---------------- sizing ---------------- */
  const LOOK = new THREE.Vector3(0, 0.62, 0)
  const resize = () => {
    const r = container.getBoundingClientRect()
    const W = Math.max(1, r.width)
    const H = Math.max(1, r.height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(W, H, false)
    camera.aspect = W / H
    // fit about 3.15 world units (disc width / pin height) into the box
    const sizePx = Math.min(H * 0.9, W * 0.85, 540)
    const worldH = (3.15 * H) / sizePx
    const dist = worldH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))
    const elev = 0.42 // look down on the map a little
    camera.position.set(0, LOOK.y + Math.sin(elev) * dist, Math.cos(elev) * dist)
    camera.lookAt(LOOK)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(container)
  resize()

  /* ---------------- motion ---------------- */
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('yp-reduce-motion')
  let drag = 0
  let lean = 0
  let hop = 0
  let wobble = 0
  let spin = null // { start }
  let routeT = reduce ? 1 : 0 // 0..1 how much of the route is drawn
  let routeHold = 0
  let beatClock = 0.6
  let last = performance.now()
  let raf = 0
  let visible = true
  let readySent = false
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
  io.observe(container)
  const tmp = new THREE.Vector3()

  function frame(now) {
    raf = requestAnimationFrame(frame)
    if (!visible || document.hidden) { last = now; return }
    const dt = clamp((now - last) / 1000, 0, 0.05) // rAF time can be a hair before performance.now()
    last = now
    const t = now / 1000

    // heartbeat: lub-dub every 2.4 s
    if (!reduce) {
      beatClock += dt
      if (beatClock >= 2.4) { beatClock -= 2.4; emitRing(GOLD) }
      if (beatClock >= 0.22 && beatClock - dt < 0.22) emitRing(GOLD)
    }
    for (const r of rings) {
      if (r.t >= 1) { r.mesh.material.opacity = 0; continue }
      r.t = Math.min(1, r.t + dt / 1.5)
      const s = 0.18 + r.t * (DISC_R - 0.12)
      r.mesh.scale.setScalar(s)
      r.mesh.material.opacity = (1 - r.t) ** 1.6 * 0.85
    }

    // route draws in, holds, then starts again
    if (!reduce) {
      if (routeT < 1) routeT = Math.min(1, routeT + dt / 1.8)
      else if ((routeHold += dt) > 3.2) { routeHold = 0; routeT = 0 }
    }
    routeT = clamp(routeT, 0, 1)
    const ease = 1 - (1 - routeT) ** 3
    route.geometry.setDrawRange(0, Math.max(0, Math.floor((routeTotal * ease) / 6) * 6))
    routeCurve.getPointAt(clamp(ease, 0, 0.999), tmp)
    routeHead.position.set(tmp.x, 0.06, tmp.z)
    routeHead.material.opacity = routeT < 1 ? 1 : Math.max(0, 1 - routeHold * 2)

    // pin: float, slow turn, lean toward the drag, hop / wobble reactions
    lean += (clamp(drag * 0.0011, -0.42, 0.42) - lean) * Math.min(1, dt * 8)
    hop = Math.max(0, hop - dt * 2.0)
    wobble = Math.max(0, wobble - dt * 2.2)
    const float = reduce ? 0.12 : 0.14 + Math.sin(t * 1.4) * 0.06
    const hopY = Math.sin((1 - hop) * Math.PI) * hop * 0.55
    pin.position.y = float + hopY
    pin.rotation.y = (reduce ? 0.35 : t * 0.55) + (hop > 0 ? (1 - hop) * Math.PI * 2 : 0)
    pin.rotation.z = -lean + Math.sin(t * 28) * wobble * 0.22
    pin.position.x = lean * 0.5
    shadow.position.x = pin.position.x
    const sh = 1 - (pin.position.y - 0.08) * 0.9
    shadow.scale.setScalar(clamp(sh, 0.45, 1.1))
    shadow.material.opacity = clamp(sh, 0.3, 1)

    // whole mascot: gentle sway; flip spins the map
    root.rotation.y = lean * 0.6 + (reduce ? 0 : Math.sin(t * 0.35) * 0.12)
    world.rotation.y = spin ? Math.min(1, (now - spin.start) / 900) * Math.PI * 2 : 0
    if (spin && now - spin.start > 900) spin = null
    halo.material.opacity = 0.2 + (reduce ? 0 : Math.sin(t * 1.4) * 0.03) + hop * 0.25

    renderer.render(scene, camera)
    if (!readySent) { readySent = true; onReady?.() }
  }
  raf = requestAnimationFrame(frame)

  return {
    setDrag(px) { drag = Number(px) || 0 },
    react(kind) {
      const now = performance.now()
      if (kind === 'save') { hop = 1; emitRing(EMERALD_LIT); emitRing(EMERALD_LIT) }
      else if (kind === 'skip') { wobble = 1; routeT = 0; routeHold = 0 }
      else if (kind === 'flip') { spin = { start: now }; emitRing(GOLD) }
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
      ;[mapTex, routeGlowTex, shadowTex, haloTex].forEach((x) => x.dispose())
      envRT.dispose()
      pmrem.dispose()
      renderer.dispose()
    },
  }
}
