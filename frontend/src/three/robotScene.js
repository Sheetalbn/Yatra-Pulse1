// 3D robot mascot (Three.js r169), built from the "Iris" hero spec and adapted
// to watch the swipe deck. It does NOT follow the mouse/finger (that felt odd);
// it looks around calmly, glances at a card while you drag it, cheers when you
// save, shakes its head when you skip and tilts on a flip.
// Palette: light pearl/ivory body, emerald eyes, champagne-gold glow (Ivory & Emerald theme).
//
// createRobotScene(canvas, container, { onReady }) → { setDrag(px), react(kind), dispose() }
// No React in here — the component in components/RobotStage.jsx only mounts it.

import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

export const HEAD_GLB = 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261018_172206_0181329a-86e2-41c9-8ab8-c496f29aaa53.glb'
export const ARM_GLB = 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261018_172137_cd6086ec-07ef-44dc-bd15-95a450ddaa8c.glb'
const LOAD_TIMEOUT_MS = 12000 // the head is ~9 MB: fall back to the built-in robot if it is too slow

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [o, col] of stops) g.addColorStop(o, col)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function rimMaterial(color, power, strength) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, power: { value: power }, strength: { value: strength } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color; uniform float power; uniform float strength;
      varying vec3 vN; varying vec3 vV;
      void main() {
        float f = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), power);
        gl_FragColor = vec4(color * f * strength, f);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  })
}

function prepareModel(root, { glossy, rim, tint, useMap = false, smooth = false }) {
  const meshes = []
  root.traverse((o) => { if (o.isMesh && !o.userData.isShell) meshes.push(o) }) // collect first, then modify
  for (const mesh of meshes) {
    if (smooth) {
      let g = mesh.geometry.clone()
      for (const a of ['normal', 'uv', 'uv1', 'tangent', 'color']) g.deleteAttribute(a)
      g = mergeVertices(g, 1e-3)
      g.computeVertexNormals()
      mesh.geometry = g
    }
    const old = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    mesh.material = new THREE.MeshPhysicalMaterial({
      map: useMap ? old?.map || null : null,
      color: new THREE.Color(tint),
      ...(glossy
        ? { metalness: 0.1, roughness: 0.3, clearcoat: 1.0, clearcoatRoughness: 0.16, envMapIntensity: 0.9 }
        : { metalness: 0, roughness: 0.48, clearcoat: 0.3, clearcoatRoughness: 0.4, envMapIntensity: 0.55 }),
    })
    if (rim) {
      const shell = new THREE.Mesh(mesh.geometry, rimMaterial(rim.color, rim.power, rim.strength))
      shell.renderOrder = 2
      shell.userData.isShell = true
      mesh.add(shell)
    }
  }
  return root
}

function loadGLB(loader, url) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS)
    loader.load(url, (g) => { clearTimeout(timer); resolve(g.scene) }, undefined, (e) => { clearTimeout(timer); reject(e) })
  })
}

/** Rounded rectangle wrapped onto a sphere (visor bezel / glass). */
function sphereCap({ w, h, corner, centreY, radius }) {
  const s = new THREE.Shape()
  const x0 = -w / 2, y0 = centreY - h / 2, x1 = w / 2, y1 = centreY + h / 2, r = corner
  s.moveTo(x0 + r, y0)
  s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r)
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1)
  s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r)
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0)

  let pos = Array.from(new THREE.ShapeGeometry(s, 48).toNonIndexed().attributes.position.array)
  for (let round = 0; round < 3; round++) { // 4-way midpoint subdivision
    const out = []
    for (let i = 0; i < pos.length; i += 9) {
      const a = pos.slice(i, i + 3), b = pos.slice(i + 3, i + 6), c = pos.slice(i + 6, i + 9)
      const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0]
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
      out.push(...a, ...ab, ...ca, ...ab, ...b, ...bc, ...ca, ...bc, ...c, ...ab, ...bc, ...ca)
    }
    pos = out
  }
  const normals = new Float32Array(pos.length)
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1]
    const z = Math.sqrt(Math.max(radius * radius - x * x - y * y, 0))
    pos[i + 2] = z
    const l = Math.hypot(x, y, z) || 1
    normals[i] = x / l; normals[i + 1] = y / l; normals[i + 2] = z / l
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  return g
}

/** CPU copy of three.js r169's ACESFilmicToneMapping (linear in → linear out). */
function acesFilmic([r, g, b], exposure) {
  const k = exposure / 0.6
  let c = [r * k, g * k, b * k]
  const IN = [[0.59719, 0.07600, 0.02840], [0.35458, 0.90834, 0.13383], [0.04823, 0.01566, 0.83777]] // columns
  const OUT = [[1.60475, -0.10208, -0.00327], [-0.53108, 1.10813, -0.07276], [-0.07367, -0.00605, 1.07602]]
  const mul = (M, v) => [0, 1, 2].map((i) => M[0][i] * v[0] + M[1][i] * v[1] + M[2][i] * v[2])
  const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)
  c = mul(IN, c).map(fit)
  return mul(OUT, c).map((v) => clamp(v, 0, 1))
}

/** Linear background colour that renders as `hex` after ACES tone mapping. */
function backgroundFor(hex, exposure) {
  const target = new THREE.Color(hex) // three converts the sRGB hex to linear
  const want = [target.r, target.g, target.b]
  let x = want.map((v) => v * 6)
  // Damped fixed-point iteration (a big step overshoots on saturated colours like emerald).
  for (let i = 0; i < 400; i++) {
    const got = acesFilmic(x, exposure)
    x = x.map((v, j) => clamp(v + (want[j] - got[j]) * 0.8, 0, 1))
  }
  return new THREE.Color().setRGB(x[0], x[1], x[2], THREE.LinearSRGBColorSpace)
}

/* ------------------------------------------------------------------ */
/* Scene                                                              */
/* ------------------------------------------------------------------ */

export function createRobotScene(canvas, container, { onReady, mobileBreakpoint = 860 } = {}) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const m = reduced ? 0.25 : 1

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  // ACES tone mapping would turn a plain #0b0b11 into pure black and show the canvas as a
  // box on the page, so pre-compensate: this colour comes out as exactly #0b0b11.
  scene.background = backgroundFor('#06201a', 1.0)
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100)

  const glowTex = radialTexture([[0, 'rgba(255,236,190,1)'], [0.25, 'rgba(214,189,132,.55)'], [0.6, 'rgba(168,138,76,.12)'], [1, 'rgba(120,95,40,0)']])

  // Dark studio environment made of round emissive softboxes (no planes, no point lights)
  const envScene = new THREE.Scene()
  envScene.background = new THREE.Color('#030305')
  const box = (color, intensity, w, h, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) }))
    mesh.scale.set(w, h, 0.3)
    mesh.position.set(x, y, z)
    mesh.lookAt(0, 0, 0)
    envScene.add(mesh)
  }
  box('#ffffff', 3.2, 5, 3.2, -3, 4.5, 4)
  box('#ffffff', 1.1, 1.2, 6, 6, 0.5, 2)
  box('#ffffff', 0.8, 3, 1, 1.5, 5, -1)
  box('#1d6a57', 1.0, 4, 5, -5, 0, -4)
  box('#f8c42e', 0.8, 4, 5, 5, 0, -4)
  box('#f8c42e', 0.3, 6, 3, 0, -5, 1)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envRT = pmrem.fromScene(envScene, 0.02)
  scene.environment = envRT.texture
  scene.environmentIntensity = 1.0

  scene.add(new THREE.HemisphereLight(0xf3ead6, 0x0a2a22, 2.1))
  const dir = new THREE.DirectionalLight(0xffffff, 0.55)
  dir.position.set(-3, 4, 5)
  scene.add(dir)

  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.4, 0.92)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())

  // Rig
  const robot = new THREE.Group()
  const body = new THREE.Group()
  const head = new THREE.Group()
  robot.add(body)
  body.add(head)
  scene.add(robot)

  const haze = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x2a8670, opacity: 0.035, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false }))
  haze.scale.setScalar(5)
  haze.position.set(0, 0.1, -3)
  scene.add(haze)

  const floorMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xf9cd4a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), floorMat)
  floor.position.set(0, -2.05, -0.6)
  floor.scale.set(3.4, 0.42, 1)
  scene.add(floor)

  const eyes = []
  const pupils = []
  const antennaGlows = []
  const arms = []

  /* ---------------- head mounting: visor, eyes, antenna balls ---------------- */

  function mountHead(headRoot) {
    head.add(headRoot)
    robot.updateMatrixWorld(true)
    const meshes = []
    headRoot.traverse((o) => { if (o.isMesh && !o.userData.isShell) meshes.push(o) })
    const headInv = new THREE.Matrix4().copy(head.matrixWorld).invert()

    // a) sphere radius
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1))
    const hit = ray.intersectObjects(meshes, false)[0]
    const R = hit ? clamp(head.worldToLocal(hit.point.clone()).length(), 0.85, 1.1) : 1

    // b) perfectly spherical normals on the skull
    const v = new THREE.Vector3()
    for (const mesh of meshes) {
      const g = mesh.geometry
      if (!g.attributes.normal) g.computeVertexNormals()
      const rel = new THREE.Matrix4().multiplyMatrices(headInv, mesh.matrixWorld)
      const relT = new THREE.Matrix3().setFromMatrix4(rel).transpose()
      const p = g.attributes.position, n = g.attributes.normal
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(rel)
        if (Math.abs(v.length() - R) <= R * 0.07) {
          v.normalize().applyMatrix3(relT).normalize()
          n.setXYZ(i, v.x, v.y, v.z)
        }
      }
      n.needsUpdate = true
    }

    // c) visor
    const bezel = new THREE.Mesh(
      sphereCap({ w: 1.86, h: 1.12, corner: 0.46, centreY: -0.07, radius: R * 1.03 }),
      new THREE.MeshPhysicalMaterial({ color: '#0c0c10', roughness: 0.3, metalness: 0.3, clearcoat: 0.8, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }),
    )
    bezel.renderOrder = 3
    const glass = new THREE.Mesh(
      sphereCap({ w: 1.74, h: 1.0, corner: 0.4, centreY: -0.07, radius: R * 1.036 }),
      new THREE.MeshPhysicalMaterial({ color: '#000000', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.9, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }),
    )
    glass.renderOrder = 4
    head.add(bezel, glass)

    // d) eyes
    const irisTex = radialTexture([[0, '#d9f2e6'], [0.45, '#5fbf9a'], [0.8, '#1f7a5f'], [1, '#0f4a3a']])
    const eyeMat = (opts) => new THREE.MeshBasicMaterial({ toneMapped: false, depthWrite: false, depthTest: false, transparent: true, ...opts })
    for (const x of [-0.43, 0.43]) {
      const y = -0.08
      const r = R * 1.055
      const pos = new THREE.Vector3(x, y, Math.sqrt(Math.max(r * r - x * x - y * y, 0)))
      const eye = new THREE.Group()
      eye.position.copy(pos)
      eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize())

      const halo = new THREE.Mesh(new THREE.CircleGeometry(0.42, 48), eyeMat({ map: glowTex, color: 0xf9cd4a, opacity: 0.22, blending: THREE.AdditiveBlending }))
      halo.position.z = -0.004; halo.renderOrder = 9
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.168, 0.212, 64), eyeMat({ color: new THREE.Color(2.0, 1.62, 0.95) }))
      ring.renderOrder = 10
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.17, 48), eyeMat({ map: irisTex, color: new THREE.Color(1.05, 1.1, 1.0) }))
      iris.position.z = 0.001; iris.renderOrder = 10
      const pupilWrap = new THREE.Group()
      const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.083, 32), eyeMat({ color: '#03110d' }))
      pupil.position.z = 0.003; pupil.renderOrder = 10
      const glint = new THREE.Mesh(new THREE.CircleGeometry(0.022, 16), eyeMat({ color: '#ffffff' }))
      glint.position.set(0.032, 0.034, 0.005); glint.renderOrder = 10
      pupilWrap.add(pupil, glint)
      eye.add(halo, ring, iris, pupilWrap)
      head.add(eye)
      eyes.push(eye)
      pupils.push({ wrap: pupil.parent, pupil })
    }

    // e) antenna balls on the rod tips
    const pts = []
    for (const mesh of meshes) {
      const rel = new THREE.Matrix4().multiplyMatrices(headInv, mesh.matrixWorld)
      const p = mesh.geometry.attributes.position
      for (let i = 0; i < p.count; i += 1) {
        v.fromBufferAttribute(p, i).applyMatrix4(rel)
        if (v.y > 0.75 && Math.abs(v.x) > 0.15) pts.push(v.clone())
      }
    }
    for (const side of [-1, 1]) {
      const sidePts = pts.filter((q) => Math.sign(q.x) === side)
      if (!sidePts.length) continue
      const top = sidePts.reduce((a, b) => (b.y > a.y ? b : a))
      const near = sidePts.filter((q) => q.distanceTo(top) <= 0.2)
      const c = near.reduce((acc, q) => acc.add(q), new THREE.Vector3()).divideScalar(near.length)
      c.y = Math.max(c.y, top.y - 0.1)
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.118, 32, 24),
        new THREE.MeshPhysicalMaterial({ color: '#fbd76a', emissive: '#d9a30f', emissiveIntensity: 1.2, metalness: 0.6, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.14 }),
      )
      ball.position.copy(c)
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfbd76a, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }))
      glow.scale.setScalar(0.5)
      glow.position.copy(c)
      head.add(ball, glow)
      antennaGlows.push(glow)
    }
  }

  function normaliseHead(root) {
    const b = new THREE.Box3().setFromObject(root)
    const size = b.getSize(new THREE.Vector3())
    root.scale.multiplyScalar(2 / (size.z || 1))
    root.updateMatrixWorld(true)
    const b2 = new THREE.Box3().setFromObject(root)
    const c = b2.getCenter(new THREE.Vector3())
    // Put the skull's centre at the origin (bottom of the sphere at y = -1)
    root.position.x -= c.x
    root.position.y -= b2.min.y + 1
    root.position.z -= c.z
    return root
  }

  function normaliseArm(root) {
    const b = new THREE.Box3().setFromObject(root)
    const size = b.getSize(new THREE.Vector3())
    root.scale.multiplyScalar(0.78 / (size.y || 1))
    root.updateMatrixWorld(true)
    const c = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3())
    root.position.sub(c)
    const g = new THREE.Group()
    g.add(root)
    return g
  }

  function fallbackHead() {
    const g = new THREE.Group()
    const shellMat = () => new THREE.MeshPhysicalMaterial({ color: '#f3ecdd', roughness: 0.26, clearcoat: 1 })
    const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), shellMat())
    g.add(skull)
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 48), shellMat())
      ear.rotation.z = Math.PI / 2
      ear.position.set(s * 0.98, 0, 0)
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.75, 16), shellMat())
      rod.position.set(s * 0.52, 1.18, 0)
      rod.rotation.z = -s * 0.32
      g.add(ear, rod)
    }
    prepareModel(g, { glossy: true, tint: '#f3ecdd', rim: { color: 0xfbd76a, power: 4.5, strength: 0.28 } })
    return g
  }

  function fallbackArm() {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 12, 32), new THREE.MeshPhysicalMaterial({ color: '#efe6d3' }))
    const g = new THREE.Group()
    g.add(mesh)
    prepareModel(g, { glossy: true, tint: '#efe6d3', rim: { color: 0xfbd76a, power: 3, strength: 0.5 } })
    return g
  }

  /* ---------------- loading ---------------- */

  const REST = [
    { x: -1.32, y: -0.72, z: 0.15, rz: -0.62, phase: 0 },
    { x: 1.32, y: -0.72, z: 0.15, rz: 0.62, phase: Math.PI * 0.85 },
  ]
  let intro = -1 // -1 = not started
  let disposed = false
  const saveData = navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || '')
  const loader = new GLTFLoader()

  Promise.allSettled(saveData ? [Promise.reject(new Error('save-data')), Promise.reject(new Error('save-data'))] : [loadGLB(loader, HEAD_GLB), loadGLB(loader, ARM_GLB)]).then(([h, a]) => {
    if (disposed) return
    let headRoot
    if (h.status === 'fulfilled') {
      headRoot = normaliseHead(h.value)
      prepareModel(headRoot, { glossy: true, useMap: false, tint: '#f3ecdd', rim: { color: 0xfbd76a, power: 4.5, strength: 0.28 } })
    } else {
      headRoot = fallbackHead()
    }
    mountHead(headRoot)

    let pair
    if (a.status === 'fulfilled') {
      prepareModel(a.value, { glossy: true, useMap: false, smooth: true, tint: '#efe6d3', rim: { color: 0xfbd76a, power: 3, strength: 0.5 } })
      pair = [a.value, a.value.clone(true)].map(normaliseArm)
    } else {
      pair = [fallbackArm(), fallbackArm()]
    }
    pair.forEach((arm, i) => {
      const r = REST[i]
      arm.position.set(r.x, r.y, r.z)
      arm.rotation.z = r.rz
      body.add(arm)
      arms.push({ obj: arm, ...r })
    })

    robot.scale.setScalar(0.001)
    intro = 0
    onReady?.({ usedFallback: h.status !== 'fulfilled' })
  })

  /* ---------------- layout ---------------- */

  let W = 1, H = 1
  const anchor = { x: 0, y: 0 }
  function layout() {
    const r = container.getBoundingClientRect()
    W = Math.max(1, Math.round(r.width))
    H = Math.max(1, Math.round(r.height))
    renderer.setSize(W, H, false)
    composer.setSize(W, H)
    bloom.setSize(W, H)
    // The robot fills most of its own stage, centred
    const robotPx = Math.min(H * 0.78, W * 0.8, 640) // leaves room for the soft edge fade
    anchor.x = W / 2
    anchor.y = H / 2 + (W <= mobileBreakpoint ? 0 : 8)
    camera.aspect = W / H
    camera.position.set(0, 0, (3.4 * H) / (robotPx * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))))
    camera.lookAt(0, 0, 0)
    camera.setViewOffset(W, H, W / 2 - anchor.x, H / 2 - anchor.y, W, H)
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(layout)
  ro.observe(container)
  layout()

  /* ---------------- interaction ---------------- */

  const target = { x: 0, y: 0 }
  const look = { x: 0, y: 0 }
  const lastMove = -1e9 // never updated: idle look-around always runs
  let dragPx = 0
  let dragAt = -1e9
  const reaction = { kind: null, start: 0 }

  // No pointer tracking: the guide looks around on its own (see the idle look below).

  /* ---------------- render loop ---------------- */

  let visible = true
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
  io.observe(container)

  const clock = new THREE.Clock()
  let t = 0
  let nextBlink = 2.5 + Math.random() * 3.5
  let blinkStart = -1
  let raf = 0

  function frame() {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(clock.getDelta(), 0.05)
    if (!visible || document.hidden) return
    t += dt
    const now = performance.now() / 1000

    // Where to look: card drag > pointer > idle wandering
    if (now - dragAt < 0.25) {
      target.x = clamp(dragPx / 220, -1.2, 1.2)
      target.y = 0.75 // down at the deck
    } else if (now - lastMove > 3.5) {
      target.x = Math.sin(t * 0.45) * 0.45
      target.y = Math.sin(t * 0.31 + 1.2) * 0.2
    }
    const k = 1 - Math.pow(0.0025, dt)
    look.x += (target.x - look.x) * k
    look.y += (target.y - look.y) * k

    // Intro pop (ease-out-back)
    if (intro >= 0 && intro < 1) {
      intro = Math.min(1, intro + dt * 1.4)
      const q = intro - 1
      robot.scale.setScalar(Math.max(0.001, 1 + 2.4 * q * q * q + 1.4 * q * q))
    }

    // Reactions to swipes
    const rt = now - reaction.start
    let hop = 0, shake = 0, tilt = 0, cheer = 0
    if (reaction.kind === 'save' && rt < 0.9) {
      const e = Math.sin((rt / 0.9) * Math.PI)
      hop = e * 0.22; cheer = e
    } else if (reaction.kind === 'skip' && rt < 0.6) {
      shake = Math.sin(rt * 28) * 0.22 * (1 - rt / 0.6)
    } else if (reaction.kind === 'flip' && rt < 1.1) {
      tilt = Math.sin((rt / 1.1) * Math.PI) * 0.28
    }

    const bob = Math.sin(t * 1.6) * 0.09 * m
    robot.position.y = bob + hop * m
    head.rotation.y = look.x * 0.5 + shake
    head.rotation.x = look.y * 0.42
    head.rotation.z = -look.x * 0.06 + Math.sin(t * 1.1) * 0.015 * m + tilt
    body.rotation.y = look.x * 0.28
    body.rotation.x = look.y * 0.12

    for (const a of arms) {
      const s = Math.sign(a.x)
      const w = Math.sin(t * 2.0 + a.phase)
      a.obj.position.y = a.y + w * 0.13 * m - bob * 0.35 + cheer * 0.35
      a.obj.position.x = a.x + s * look.x * -0.04
      a.obj.rotation.z = a.rz + w * 0.12 * s * m + cheer * s * 0.9
      a.obj.rotation.x = Math.sin(t * 1.3 + a.phase) * 0.08 * m
    }

    for (const p of pupils) {
      p.wrap.position.set(clamp(look.x * 0.075, -0.07, 0.07), clamp(-look.y * 0.06, -0.06, 0.06), 0)
      p.pupil.scale.setScalar(1 + cheer * 0.25) // happy, wide pupils on a save
    }

    // Blink
    if (blinkStart < 0 && t > nextBlink) blinkStart = t
    if (blinkStart >= 0) {
      const b = (t - blinkStart) / 0.32
      const sy = b < 0.5 ? 1 - (b / 0.5) * 0.92 : 0.08 + ((b - 0.5) / 0.5) * 0.92
      for (const e of eyes) e.scale.y = b >= 1 ? 1 : sy
      if (b >= 1) { blinkStart = -1; nextBlink = t + 2.5 + Math.random() * 3.5 }
    }

    floor.scale.set(3.4 - bob * 3, 0.42 - bob * 0.4, 1)
    floorMat.opacity = 0.7 + (0.09 - bob) * 1.5
    for (const g of antennaGlows) g.material.opacity = 0.7 * (0.85 + Math.sin(t * 1.6) * 0.15) + 0.15 + cheer * 0.3

    composer.render()
  }

  frame()

  /* ---------------- public API ---------------- */

  return {
    /** Card drag offset in px (negative = left). */
    setDrag(px) {
      dragPx = px
      if (Math.abs(px) > 4) dragAt = performance.now() / 1000
    },
    /** 'save' | 'skip' | 'flip' */
    react(kind) {
      reaction.kind = kind
      reaction.start = performance.now() / 1000
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      scene.traverse((o) => {
        o.geometry?.dispose?.()
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []
        mats.forEach((mt) => { mt.map?.dispose?.(); mt.dispose?.() })
      })
      envRT.dispose()
      pmrem.dispose()
      composer.dispose?.()
      renderer.dispose()
    },
  }
}
