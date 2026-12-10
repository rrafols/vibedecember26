import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// pendulum wave: eleven lanterns hung from one beam over a frozen pond, each on a cord a little shorter than the last, so
// each swings a little faster: in one loop the first swings 20 times, the next 21 … the last 30. Let go together they
// fall out of step into a travelling snake, split into two rows, three, a scatter, and in the loop's last breath come
// back into one line. The lanterns draw their arcs on the dark like a long exposure; the ice holds their reflections.
// Grab a lantern and swing it yourself: it leaves the pattern, and slowly the pattern takes it back.
const LOOP = 30, N = 11, N0 = 20, L0 = 3.3, TH = 0.42, BEAM = 2.3, ICE = -2.7
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
go('pendulums', ({ scene, camera }) => {
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color('#ffd9a0'), 0.15)
  // ---- the pond: black ice (a mirror under a frosted, scratched skin), snow round its edge, pines behind
  const mirror = new Reflector(new THREE.CircleGeometry(14, 64), { textureWidth: 1024, textureHeight: 1024, color: 0x8a98aa })
  mirror.rotation.x = -Math.PI / 2, (mirror.position.y = ICE - 0.01), scene.add(mirror)
  const frost = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: noise + `uniform vec3 haze, ink; varying vec3 vW;
      void main(){ vec2 q = vW.xz; float r = length(q);
        float f = .25 + .35 * smoothstep(-.2, .6, snoise(vec3(q * .6, 1.))) + .25 * smoothstep(.55, .75, snoise(vec3(q * vec2(2., 14.), 2.)));   // frost, and long scratches
        f += smoothstep(4.5, 9., r) * .5;                                       // thicker toward the shore
        gl_FragColor = vec4(mix(haze, ink, .5) * .05, clamp(f * .55, 0., .85)); }` }))
  frost.rotation.x = -Math.PI / 2, (frost.position.y = ICE), scene.add(frost)
  const shore = new THREE.Mesh(new THREE.RingGeometry(11, 80, 96, 4), new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.95 }))
  shore.rotation.x = -Math.PI / 2, (shore.position.y = ICE + 0.02), scene.add(shore)
  const pines = []
  for (let i = 0; i < 70; i++) {
    const a = R(-0.9, 0.9) * Math.PI - Math.PI / 2, d = R(15, 34), h = R(4, 9), p = V(Math.cos(a) * d, ICE, Math.sin(a) * d)
    for (let k = 0; k < 4; k++) pines.push(new THREE.ConeGeometry(h * (0.32 - k * 0.06), h * 0.42, 7).translate(p.x, p.y + h * (0.3 + k * 0.2), p.z))
  }
  scene.add(new THREE.Mesh(mergeGeometries(pines), new THREE.MeshStandardMaterial({ color: 0x0a1210, roughness: 1 })))

  // ---- the frame: a timber beam on two trestles standing in the ice
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.8 }), brass = new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 1, roughness: 0.35 })
  const X0 = -3.3, X1 = 3.3
  const beam = new THREE.Mesh(new THREE.BoxGeometry(X1 - X0 + 1.2, 0.18, 0.22), wood); beam.position.y = BEAM + 0.09, scene.add(beam)
  for (const x of [X0 - 0.45, X1 + 0.45]) for (const s of [-1, 1]) {
    const len = Math.hypot(BEAM - ICE, 1.1), leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, len, 0.14), wood)
    leg.position.set(x, (BEAM + ICE) / 2, s * 0.55), (leg.rotation.x = s * Math.atan2(1.1, BEAM - ICE)), scene.add(leg)
  }
  // ---- the eleven: cord, brass cap, a glass lantern with a light in it
  const P = [], cordG = new THREE.CylinderGeometry(0.006, 0.006, 1, 5).translate(0, -0.5, 0), cordM = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.9 })
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0.9, thickness: 0.05, transparent: true, opacity: 0.5 })
  for (let i = 0; i < N; i++) {
    const n = N0 + i, L = L0 * (N0 / n) ** 2, x = X0 + ((X1 - X0) * i) / (N - 1), g = new THREE.Group(); g.position.set(x, BEAM, 0), scene.add(g)
    const cord = new THREE.Mesh(cordG, cordM); cord.scale.y = L - 0.12, g.add(cord)
    const bob = new THREE.Group(); bob.position.y = -L, g.add(bob)
    bob.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.06, 12).translate(0, 0.13, 0), brass), new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.04, 12).translate(0, -0.12, 0), brass))
    bob.add(new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), glass))
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8).scale(1, 1.6, 1), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(3) })); bob.add(flame)
    const light = new THREE.PointLight(lc, 0.9, 0, 1.6); bob.add(light)
    P.push({ g, bob, flame, light, L, w: (TAU * n) / LOOP, d: 0, dv: 0, held: false, x })
  }

  // ---- long exposure: each lantern's recent path as a ribbon that fades behind it (history pre-filled, so the loop is seamless)
  const H = 90, DT = 1 / 60, rib = new THREE.BufferGeometry(), rp = new Float32Array(N * H * 2 * 3), ra = new Float32Array(N * H * 2), idx = []
  for (let i = 0; i < N; i++) for (let k = 0; k < H - 1; k++) { const a = (i * H + k) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  rib.setAttribute('position', new THREE.BufferAttribute(rp, 3)), rib.setAttribute('a', new THREE.BufferAttribute(ra, 1)), rib.setIndex(idx)
  const ribbon = new THREE.Mesh(rib, new THREE.ShaderMaterial({ uniforms: { lc: { value: lc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute float a; varying float vA; void main(){ vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 lc; varying float vA; void main(){ gl_FragColor = vec4(lc * vA * vA * .5, 1.); }' }))
  ribbon.frustumCulled = false, scene.add(ribbon)
  const ang = (o, t) => TH * Math.cos(o.w * t) + o.d, pos = (o, a, out) => out.set(o.x, BEAM - o.L * Math.cos(a), o.L * Math.sin(a))
  const hist = P.map(o => Array.from({ length: H }, (_, k) => pos(o, ang(o, -(H - 1 - k) * DT), V())))
  let hi = 0

  // ---- snow, falling slow through the lantern light
  const NS = 1800, sg = new THREE.BufferGeometry(), sp0 = new Float32Array(NS * 4)
  for (let i = 0; i < NS; i++) sp0.set([R(-9, 9), R(), R(-6, 5), Math.floor(R(1, 4))], i * 4)
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3)), sg.setAttribute('f', new THREE.BufferAttribute(sp0, 4))
  const LP = { value: P.map(() => V()) }
  scene.add(Object.assign(new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { ...U, LP, lc: { value: lc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 f; uniform float phase; uniform vec2 res; uniform vec3 LP[${N}], lc, haze; varying vec3 vC;
      void main(){ float y = ${ICE.toFixed(2)} + 7. - mod((phase * f.w + f.y) * 7., 7.); vec3 p = vec3(f.x + sin(phase * 6.283 * f.w + f.y * 30.) * .2, y, f.z + cos(phase * 6.283 * 2. + f.x) * .15);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.035 * res.y / (2. * .3153 * -mv.z), 1.2);
        vec3 c = haze * .05; for (int i = 0; i < ${N}; i++) { vec3 d = LP[i] - p; c += lc * .04 / (dot(d, d) + .05); } vC = c; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false }))

  // ---- grab a lantern: press near one and drag; it follows in its own swing plane, and swings from where you let go
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(V(1, 0, 0), 0), hit = V(), sp = V()
  let held = null
  if (!REC) {
    addEventListener('pointerdown', () => {
      let bd = 0.12; held = null
      P.forEach(o => { sp.copy(o.bob.getWorldPosition(hit)).project(camera); const d = Math.hypot(sp.x - pointer.x, sp.y - pointer.y); if (d < bd) (bd = d), (held = o) })
      if (held) held.held = true
    })
    addEventListener('pointerup', () => { if (held) held.held = false; held = null })
  }

  let last = 0
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    const tl = p * LOOP
    document.body.style.cursor = held ? 'grabbing' : ''
    P.forEach((o, i) => {
      if (o.held) {   // follow the pointer: the angle from the pivot to where the pointer meets this lantern's swing plane
        ray.setFromCamera(pointer, camera), plane.constant = -o.x
        if (ray.ray.intersectPlane(plane, hit)) { const a = Math.max(-1.2, Math.min(1.2, Math.atan2(hit.z, BEAM - hit.y))); const nd = a - TH * Math.cos(o.w * tl); o.dv = (nd - o.d) / Math.max(dt, 1e-3), (o.d = nd) }
      } else if (o.d || o.dv) {   // its own departure from the pattern rings at its own frequency and slowly dies away
        const acc = -o.w * o.w * o.d - 0.12 * o.dv; o.dv += acc * dt, (o.d += o.dv * dt)
        if (Math.abs(o.d) + Math.abs(o.dv) < 1e-4) o.d = o.dv = 0
      }
      const a = ang(o, tl); o.g.rotation.x = -a
      o.bob.getWorldPosition(LP.value[i])
      const fl = 0.9 + 0.1 * Math.sin(t * 13 + i * 2) * Math.sin(t * 7.1 + i)
      o.light.intensity = 0.9 * fl, o.flame.scale.setScalar(0.9 + 0.15 * fl)
    })
    // ribbons: push the newest position, rebuild facing the camera
    hi = (hi + 1) % H
    P.forEach((o, i) => hist[i][hi].copy(LP.value[i]))
    const cp = camera.position, A = V(), Bv = V(), T = V(), Wd = V()
    P.forEach((o, i) => {
      for (let k = 0; k < H; k++) {
        const j = (hi + 1 + k) % H, jn = (hi + 1 + Math.min(k + 1, H - 1)) % H, jp = (hi + 1 + Math.max(k - 1, 0)) % H
        A.copy(hist[i][j]), T.subVectors(hist[i][jn], hist[i][jp]), Wd.subVectors(cp, A), Bv.crossVectors(T, Wd).normalize().multiplyScalar(0.018 * (0.3 + 0.7 * k / H))
        const v = (i * H + k) * 2; rp.set([A.x + Bv.x, A.y + Bv.y, A.z + Bv.z, A.x - Bv.x, A.y - Bv.y, A.z - Bv.z], v * 3), (ra[v] = ra[v + 1] = k / (H - 1))
      }
    })
    rib.attributes.position.needsUpdate = rib.attributes.a.needsUpdate = true
  }
}, { loop: LOOP, eye: [7.5, 0.9, 11.5], fog: 0.028, bloom: 0.9, poster: 0.42, parallax: 0.6 })
