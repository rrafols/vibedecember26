import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// skaters: a frozen lake in the hills, the aurora up, and eleven skaters out on the black ice, each with a lantern on a
// pole. Each one skates their own loop (wide ovals, figure-eights, lazy curls), leaning into the turns, and their blades
// cut light into the ice: a fresh line glowing behind each of them, and the whole night's lines already scored into the
// surface, catching the lanterns as they pass. The ice is black and holds everything upside down.
// Click the ice: they all come to you and circle round the spot, lanterns in; click again and they go back to their lines.
const LOOP = 30, N = 11, ICE = -1.6, LAKE = 17, ROAM = 9
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
go('skaters', ({ scene, camera }) => {
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color('#ffd49a'), 0.45)
  // ---- the eleven paths: closed curves (circle + a harmonic), skated a whole number of laps per loop
  const SK = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * TAU + R(-0.2, 0.2), d = i === 0 ? 0 : R(2.5, 6), o = V(Math.cos(a) * d, ICE, Math.sin(a) * d * 0.7)
    const r1 = R(1.6, 3), h = [2, 3, 2, 1][i % 4], r2 = R(0.4, 1.2) * (h === 1 ? 0 : 1), ph = R(TAU), dir = i % 3 ? 1 : -1
    return { o, r1, h, r2, ph, dir, laps: [2, 3, 3, 4][i % 4], u0: R(), w: 0, prev: V(), vel: V(), lean: 0 }
  })
  const path = (s, u, out) => { const q = u * TAU * s.dir; return out.set(s.o.x + Math.cos(q) * s.r1 + Math.cos(q * s.h + s.ph) * s.r2, ICE, s.o.z + Math.sin(q) * s.r1 * 0.8 + Math.sin(q * s.h + s.ph) * s.r2) }
  SK.forEach(s => { const p = V(); for (let k = 0; k < 64; k++) { path(s, k / 64, p); const l = Math.hypot(p.x, p.z); if (l > ROAM) s.o.multiplyScalar(0.9) } })

  // ---- the ice: a black mirror, under a skin of frost and the night's scratches (drawn once from the paths), which glint
  // where a lantern is near; fresh cuts glowing behind each skater
  const mirror = new Reflector(new THREE.CircleGeometry(LAKE + 3, 96), { textureWidth: 1024, textureHeight: 1024, color: 0x7a8696 })
  mirror.rotation.x = -Math.PI / 2, (mirror.position.y = ICE - 0.01), scene.add(mirror)
  const cv = Object.assign(document.createElement('canvas'), { width: 2048, height: 2048 }), g2 = cv.getContext('2d'), toC = v => [(v.x / (LAKE + 3) * 0.5 + 0.5) * 2048, (v.z / (LAKE + 3) * 0.5 + 0.5) * 2048]
  g2.fillStyle = '#000', g2.fillRect(0, 0, 2048, 2048), g2.lineCap = 'round'
  const tp = V()
  SK.forEach(s => { for (let rep = 0; rep < 26; rep++) { const j = R(-0.18, 0.18), jx = R(-0.25, 0.25); g2.strokeStyle = `rgba(255,255,255,${R(0.04, 0.12)})`, (g2.lineWidth = R(0.6, 1.8)); g2.beginPath(); for (let k = 0; k <= 400; k++) { path(s, k / 400 + j * 0.01, tp); tp.x += jx * Math.sin(k * 0.07 + rep), tp.z += jx * Math.cos(k * 0.05 + rep); const [x, y] = toC(tp); k ? g2.lineTo(x, y) : g2.moveTo(x, y) } g2.stroke() } })
  for (let k = 0; k < 140; k++) { g2.strokeStyle = `rgba(255,255,255,${R(0.02, 0.07)})`, (g2.lineWidth = R(0.5, 1.4)); g2.beginPath(); const x = R(2048), y = R(2048), a = R(TAU), l = R(60, 400); g2.moveTo(x, y), g2.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + R(-80, 80), y + Math.sin(a) * l * 0.5 + R(-80, 80), x + Math.cos(a) * l, y + Math.sin(a) * l), g2.stroke() }
  const scr = new THREE.CanvasTexture(cv); scr.anisotropy = 8
  const LP = { value: SK.map(() => V(0, -99, 0)) }
  const skin = new THREE.Mesh(new THREE.CircleGeometry(LAKE + 3, 96), new THREE.ShaderMaterial({ uniforms: { ...U, scr: { value: scr }, LP, lc: { value: lc } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: noise + `uniform sampler2D scr; uniform vec3 LP[${N}], lc, haze, ink; varying vec3 vW;
      void main(){ vec2 uv = vW.xz / ${(2 * (LAKE + 3)).toFixed(1)} + .5; float s = texture2D(scr, uv).r, r = length(vW.xz);
        float fr = .12 + .2 * smoothstep(-.3, .7, snoise(vec3(vW.xz * .4, 1.))) + smoothstep(${(LAKE - 3).toFixed(1)}, ${(LAKE + 1).toFixed(1)}, r) * .7;
        vec3 l = vec3(0.); for (int i = 0; i < ${N}; i++) { vec3 d = LP[i] - vW; l += lc / (dot(d, d) + .3); }
        vec3 c = mix(haze, ink, .4) * (.015 + .04 * fr) + l * (.02 * fr + s * .55);
        gl_FragColor = vec4(c, clamp(fr * .8 + s * 1.5, 0., .95)); }` }))
  skin.rotation.x = -Math.PI / 2, (skin.position.y = ICE), scene.add(skin)
  // shore, snowy hills, pines
  const shore = new THREE.Mesh(new THREE.RingGeometry(LAKE + 1, 90, 128, 6), new THREE.MeshStandardMaterial({ color: 0x48505e, roughness: 0.95 }))
  shore.rotation.x = -Math.PI / 2, (shore.position.y = ICE + 0.03), scene.add(shore)
  const hills = []
  for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (i - 4) * 0.32 + R(-0.1, 0.1), d = R(50, 65), h = R(4, 9); hills.push(new THREE.SphereGeometry(h * 1.6, 24, 12, 0, TAU, 0, Math.PI / 2).scale(1.6, h / (h * 1.6), 1).translate(Math.cos(a) * d, ICE, Math.sin(a) * d)) }
  scene.add(new THREE.Mesh(mergeGeometries(hills), new THREE.MeshStandardMaterial({ color: 0x1c2230, roughness: 1 })))
  const pines = []
  for (let i = 0; i < 160; i++) { const a = R(TAU), d = R(LAKE + 2.5, 32), h = R(2.5, 7), p = V(Math.cos(a) * d, ICE, Math.sin(a) * d); if (p.z > 6) continue; for (let k = 0; k < 4; k++) pines.push(new THREE.ConeGeometry(h * (0.3 - k * 0.055), h * 0.42, 7).translate(p.x, p.y + h * (0.28 + k * 0.2), p.z)) }
  scene.add(new THREE.Mesh(mergeGeometries(pines), new THREE.MeshStandardMaterial({ color: 0x0b1411, roughness: 1 })))

  // ---- the aurora: curtains of light hung across the north, folding and drifting (loop-periodic)
  const aur = new THREE.Mesh(new THREE.CylinderGeometry(70, 70, 50, 96, 1, true, Math.PI * 0.6, Math.PI * 0.8), new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform float phase; uniform vec3 accent, haze; varying vec2 vUv;
      void main(){ float a = phase * 6.2831853, x = vUv.x * 5.;
        float fold = x + .35 * sin(x * 1.7 + a) + .2 * sin(x * 3.1 - a * 2.) + .15 * snoise(vec3(x * .6, cos(a), sin(a)));
        float base = .28 + .08 * sin(fold * 2.3 + a), y = vUv.y;
        float ray = pow(.5 + .5 * snoise(vec3(fold * 9., cos(a) * .6, sin(a) * .6)), 3.);
        float band = smoothstep(base - .02, base + .03, y) * exp(-(y - base) * 6.) * (.5 + .9 * ray) * smoothstep(.0, .25, vUv.x) * smoothstep(1., .75, vUv.x);
        vec3 c = mix(vec3(.35, 1., .65), accent, smoothstep(base, base + .35, y)) * band;
        gl_FragColor = vec4(c * .16, 1.); }` }))
  aur.position.y = 22, scene.add(aur)

  // ---- the skaters: coat, scarf, hat, legs that stride and glide, one arm swinging, the other holding the lantern pole
  const coatM = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.85 }), skinM = new THREE.MeshStandardMaterial({ color: 0xc8a090, roughness: 0.7 })
  const SC = ['#8a2a30', '#2a5a7a', '#c8a040', '#5a7a3a', '#7a3a6a', '#c0c0c8'], blade = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, metalness: 1, roughness: 0.2 })
  const mk = (m, p) => (m.position.copy(p), m)
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 8)
  SK.forEach((s, i) => {
    const g = new THREE.Group(); scene.add(g); s.g = g
    const body = new THREE.Group(); body.position.y = 0.95, g.add(body); s.body = body
    const scarfM = new THREE.MeshStandardMaterial({ color: SC[i % SC.length], roughness: 0.9 })
    body.add(mk(new THREE.Mesh(cap(0.2, 0.45), coatM), V(0, 0.25, 0)), mk(new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.05, 6, 12).rotateX(Math.PI / 2), scarfM), V(0, 0.58, 0)))
    body.add(mk(new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), skinM), V(0, 0.74, 0)), mk(new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 8, 0, TAU, 0, Math.PI / 2), scarfM), V(0, 0.77, 0)))
    s.legs = [-1, 1].map(k => { const hip = new THREE.Group(); hip.position.set(k * 0.1, 0, 0), body.add(hip); hip.add(mk(new THREE.Mesh(cap(0.075, 0.7), coatM), V(0, -0.45, 0)), mk(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.34), blade), V(0, -0.93, 0.04))); return hip })
    const arm = (k) => { const sh = new THREE.Group(); sh.position.set(k * 0.24, 0.48, 0), body.add(sh); sh.add(mk(new THREE.Mesh(cap(0.055, 0.5), coatM), V(0, -0.3, 0))); return sh }
    s.swing = arm(-1); const hold = arm(1); hold.rotation.set(-2.4, 0, -0.25)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 5), new THREE.MeshStandardMaterial({ color: 0x3a2a1a })); pole.position.set(0, -0.6, 0.35), (pole.rotation.x = 1.1), hold.add(pole)
    const lan = new THREE.Group(); lan.position.set(0, -0.6 + 0.5, 0.35 + 0.47), hold.add(lan)   // the lantern hangs at the pole's top
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8).scale(1, 1.3, 1), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(3) })); lan.add(lamp)
    lan.add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0x302820, transparent: true, opacity: 0.35, side: THREE.DoubleSide })))
    const light = new THREE.PointLight(lc, 1.4, 0, 1.6); lan.add(light); s.lan = lan, (s.light = light)
  })

  // ---- fresh cuts: each skater's last two seconds of path as a thin glowing line on the ice (history pre-filled: seamless)
  const H = 120, rib = new THREE.BufferGeometry(), rp = new Float32Array(N * H * 2 * 3), ra = new Float32Array(N * H * 2), idx = []
  for (let i = 0; i < N; i++) for (let k = 0; k < H - 1; k++) { const a = (i * H + k) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  rib.setAttribute('position', new THREE.BufferAttribute(rp, 3)), rib.setAttribute('a', new THREE.BufferAttribute(ra, 1)), rib.setIndex(idx)
  const ribbon = new THREE.Mesh(rib, new THREE.ShaderMaterial({ uniforms: { lc: { value: lc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute float a; varying float vA; void main(){ vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 lc; varying float vA; void main(){ gl_FragColor = vec4(lc * vA * vA * .35, 1.); }' }))
  ribbon.frustumCulled = false, scene.add(ribbon)
  const at = (s, tl, out) => path(s, (tl / LOOP) * s.laps + s.u0, out)
  const hist = SK.map(s => Array.from({ length: H }, (_, k) => at(s, -(H - 1 - k) / 60, V())))
  let hi = 0

  // ---- click the ice: they gather and circle round the spot
  const ray = new THREE.Raycaster(), ice = new THREE.Plane(V(0, 1, 0), -ICE), ring = V(), hit = V()
  let gather = 0, gT = 0, downAt = 0, last = 0
  if (!REC) {
    addEventListener('pointerdown', () => (downAt = performance.now()))
    addEventListener('pointerup', () => {
      if (performance.now() - downAt > 300) return
      if (gT) return void (gT = 0)
      ray.setFromCamera(pointer, camera)
      if (ray.ray.intersectPlane(ice, hit) && Math.hypot(hit.x, hit.z) < ROAM + 2) ring.copy(hit), (gT = 1)
    })
  }

  const P = V(), Q = V(), fwd = V()
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 1e-3), 1 / 20); last = t
    const tl = p * LOOP
    gather += (gT - gather) * Math.min(1, dt * 0.7)
    SK.forEach((s, i) => {
      at(s, tl, P)
      if (gather > 1e-3) { const q = (i / N) * TAU + t * 0.35; Q.set(ring.x + Math.cos(q) * 2.6, ICE, ring.z + Math.sin(q) * 2.6); P.lerp(Q, sm(0, 1, gather)) }
      s.vel.subVectors(P, s.prev).divideScalar(dt); if (s.prev.lengthSq() === 0) s.vel.set(0, 0, 0.01)
      s.prev.copy(P)
      const sp = Math.hypot(s.vel.x, s.vel.z)
      if (sp > 0.05) fwd.copy(s.vel).setY(0).normalize()
      else fwd.set(Math.sin(s.g.rotation.y), 0, Math.cos(s.g.rotation.y))
      // lean into the turn: from the change of heading
      const head = Math.atan2(fwd.x, fwd.z); let dh = head - (s.h0 ?? head); dh = Math.atan2(Math.sin(dh), Math.cos(dh)); s.h0 = head
      s.lean += (Math.max(-0.45, Math.min(0.45, (-dh / dt) * sp * 0.08)) - s.lean) * Math.min(1, dt * 4)
      s.g.position.copy(P), s.g.rotation.set(0, head, 0), (s.body.rotation.z = s.lean), (s.body.rotation.x = 0.18)
      const st = tl * (1.1 + (i % 3) * 0.1) * TAU / 1.1 + i
      s.legs[0].rotation.x = 0.45 * Math.max(0, Math.sin(st)) - 0.1, (s.legs[1].rotation.x = 0.45 * Math.max(0, -Math.sin(st)) - 0.1)
      s.legs[0].rotation.z = 0.2 * Math.max(0, Math.sin(st)), (s.legs[1].rotation.z = -0.2 * Math.max(0, -Math.sin(st)))
      s.swing.rotation.x = 0.6 * Math.sin(st)
      s.lan.getWorldPosition(LP.value[i]), (s.light.intensity = 1.4 * (0.9 + 0.1 * Math.sin(t * 11 + i) * Math.sin(t * 6.3 + i * 2)))
    })
    // fresh cuts
    hi = (hi + 1) % H
    SK.forEach((s, i) => hist[i][hi].copy(s.g.position))
    const A = V(), T = V(), Bv = V()
    SK.forEach((s, i) => { for (let k = 0; k < H; k++) {
      const j = (hi + 1 + k) % H, jn = (hi + 1 + Math.min(k + 1, H - 1)) % H, jp = (hi + 1 + Math.max(k - 1, 0)) % H
      A.copy(hist[i][j]), T.subVectors(hist[i][jn], hist[i][jp]); Bv.set(-T.z, 0, T.x).normalize().multiplyScalar(0.012 + 0.012 * (k / H))
      const v = (i * H + k) * 2; rp.set([A.x + Bv.x, ICE + 0.004, A.z + Bv.z, A.x - Bv.x, ICE + 0.004, A.z - Bv.z], v * 3), (ra[v] = ra[v + 1] = k / (H - 1))
    } })
    rib.attributes.position.needsUpdate = rib.attributes.a.needsUpdate = true
  }
}, { loop: LOOP, eye: [0, 3.2, 21], fog: 0.016, bloom: 0.9, poster: 0.4, parallax: 0.6 })
