// a · night glow: a hot-air balloon gathering on a snowfield on a still winter night. Seventeen balloons stand inflated
// on their baskets in a loose crescent, tethered to stakes, their crews round them, and the pilots fire their burners:
// alone, then in a wave down the line, then all together on the count, so the envelopes light up from inside like paper
// lanterns twenty metres tall. The seventeen lights are the burners (a blue pilot flame always, a roaring yellow column
// when fired).
// What is simulated (17 bodies, 120 Hz, the whole loop at load; replayed exactly when recorded): each balloon is a
// thermal: the air in its envelope (2,600–3,400 m³) is heated by its burner (3 MW while firing) and loses heat through
// the fabric to the −9 °C night (U·A ≈ 8 kW/K), so its temperature, and with it the lift V·g·ρ∞·(1 − T∞/T), rises and
// falls with every blast. The basket stands on the snow until lift beats weight, then the balloon climbs (its own mass,
// the air inside it and the added mass of the air it pushes aside, against quadratic drag) until its tether line goes
// taut, and settles back as it cools. The pilot fires to a script (solo blasts, the wave, the all-together glow) with the
// length of each blast trimmed by how far the envelope's air is from the temperature it wants; the balloon also sways
// under the night's slow gusts as a damped pendulum about its basket (or its stake, once up). The envelope's fabric glows
// with the light of its burner coming through it (brightest at the mouth, falling off toward the crown), and the burners
// light the snow, the crews and each other's envelopes.
// Click a balloon: its pilot gives it a long burn, and it lifts off the snow to the end of its tether.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm1, fbm2, M, bag, rig, snow, sky, halo, paint } from './kit.js'

const N = 17, LOOP = 48, HZ = 120, G = 9.81, TO = 264, RHO = 101325 / (287 * TO), CP = 1005, PB = 3e6

go('night glow', ({ scene, camera, renderer }) => {
  camera.far = 2000, camera.updateProjectionMatrix()
  scene.fog.density = 0.0042
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.04)), (scene.environmentIntensity = 0.04)
  const moonL = new THREE.DirectionalLight(0x9fb0e0, 0.22); moonL.position.set(-200, 260, -300), scene.add(moonL, new THREE.HemisphereLight(0x3a4668, 0x0c0e16, 0.12))
  sky(scene, { r: 1200, top: 0x020309, horizon: 0x10162c, glow: 0x1a1426, gdir: [0.3, 0, -1], stars: 3000 })

  // ---- the field: gently rolling, a hedge line and forest beyond, the lights of a village far off
  const ground = (x, z) => 1.4 * fbm2(x * 0.008, z * 0.008) + 0.25 * fbm2(x * 0.05, z * 0.05) - 1 + 6 * smooth((-z - 220) / 200)
  const snowM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
  {
    const g = new THREE.PlaneGeometry(1400, 1400, 220, 220).rotateX(-Math.PI / 2), p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)))
    g.computeVertexNormals(), paint(g, (c, x, y, z) => c.setRGB(0.42, 0.45, 0.52).multiplyScalar(0.85 + 0.25 * fbm2(x * 0.15, z * 0.15)))
    scene.add(new THREE.Mesh(g, snowM))
  }
  const B = bag(), treeM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
  seed(5)
  for (let i = 0; i < 900; i++) {
    const a = rr(-1.2, 1.2) - Math.PI / 2, r = rr(260, 520), x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9 - 40, h = rr(9, 20)
    if (fbm2(x * 0.01, z * 0.01) < 0.42) continue
    B.add(paint(new THREE.ConeGeometry(h * 0.3, h, 7).translate(0, h / 2, 0), (c, px, py, pz, nx, ny) => c.setRGB(0.02, 0.035, 0.03).lerp(new THREE.Color(0.35, 0.37, 0.44), smooth((ny - 0.3) / 0.4) * 0.6)), treeM, M(x, ground(x, z) - 0.5, z))
  }
  // the hedge behind the field, and the village: lit windows as glows on the far slope
  for (let x = -260; x < 260; x += 2.2) { const z = -150 + 12 * Math.sin(x * 0.02), h = rr(1.4, 2.4); B.add(paint(new THREE.IcosahedronGeometry(1.4, 1).scale(1.1, h / 2.6, 0.8), c => c.setRGB(0.03, 0.03, 0.03).lerp(new THREE.Color(0.4, 0.42, 0.5), 0.35)), treeM, M(x, ground(x, z) + h * 0.35, z)) }
  B.build(scene, { cast: false, receive: false })
  {
    const n = 260, p = new Float32Array(n * 3); seed(9)
    for (let i = 0; i < n; i++) { const x = rr(-120, 160) + 60 * Math.sin(i), z = -420 - rr(0, 60); p.set([x, ground(x, z) + rr(1, 9), z], i * 3) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffb060, size: 1.6, sizeAttenuation: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })))
  }

  // ---- the balloons: where they stand, what they're made of
  seed(17)
  const BAL = Array.from({ length: N }, (_, i) => {
    const u = i / (N - 1), a = lerp(-1.05, 1.05, u), r = 95 + rr(-14, 14) + 25 * Math.cos(a * 2)
    const x = Math.sin(a) * r + rr(-6, 6), z = -Math.cos(a) * r + 70 + rr(-6, 6)
    const V0 = rr(2600, 3400), m = 420 + V0 * 0.11 + rr(0, 60)    // envelope, basket, burner, tanks, two people
    return { i, x, z, y0: ground(x, z), V: V0, s: Math.cbrt(V0 / 2800), m, Lt: rr(3.5, 6.5), pal: i % 7, pat: Math.floor(rr(0, 5)), ph: rr(TAU), wave: u }
  })
  // the pilot's script: a few solo blasts each, the wave down the line, and the glow all together on the count
  const script = b => {
    const s = []; seed(100 + b.i)
    for (let k = 0; k < 4; k++) s.push([rr(0, LOOP), rr(1.5, 3)])
    s.push([14 + b.wave * 6, 3.5], [31, 5.5], [38.5 + hash(b.i) * 0.6, 2.5])   // the wave, the glow, a ragged answer
    return s.sort((a, c) => a[0] - c[0])
  }
  const SCR = BAL.map(script)
  const Tw = b => TO / (1 - (1.02 * b.m) / (b.V * RHO))   // the temperature at which it just floats

  // ---- the simulation: thermal, vertical, sway; whole loops at load, the last one stored, its tail blended into its head
  const DT = 1 / HZ, NF = LOOP * HZ, REC_ = new Float32Array(NF * N * 5)   // per balloon: y, T, fire, tilt x, tilt z
  const state = BAL.map(b => ({ T: Tw(b) - 2, y: 0, vy: 0, fire: 0, tx: 0, tz: 0, wx: 0, wz: 0, burn: 0, extra: 0 }))
  const gust = (t, i, k) => { const p = ((t / LOOP) % 1) * 4; return (fbm1(p + i * 3.7 + k * 11) - 0.5) * 0.9 + 0.3 * Math.sin(TAU * (t / LOOP) * 2 + i) }
  const step = (b, S, t) => {
    // the pilot: at each scripted blast, burn for the scripted time trimmed by how cold the air is (or until it's hot enough)
    const lt = ((t % LOOP) + LOOP) % LOOP, sc = SCR[b.i], want = Tw(b) + 3
    for (const [t0, d] of sc) if (lt >= t0 && lt < t0 + DT * 1.01) S.burn = Math.max(S.burn, clamp(d * (1 + (want - S.T) * 0.08), 0.6, 7))
    if (S.extra > 0) (S.extra -= DT), (S.burn = Math.max(S.burn, 0.05))
    const on = S.burn > 0 || S.extra > 0 ? 1 : 0; S.burn = Math.max(0, S.burn - DT)
    S.fire += (on - S.fire) * Math.min(1, DT * 9)
    // the air in the envelope: heated by the burner, losing heat through the fabric
    const rhoIn = (RHO * TO) / S.T, Cth = rhoIn * b.V * CP
    S.T += ((PB * S.fire - 8000 * b.s * b.s * (S.T - TO)) / Cth) * DT
    // up and down: buoyancy against weight, the inertia of everything that moves (the air inside and the added air
    // outside too), drag, the snow under the basket, the tether
    const L = b.V * G * RHO * (1 - TO / S.T), inert = b.m + rhoIn * b.V + 0.5 * RHO * b.V
    let F = L - b.m * G - 0.5 * RHO * 0.45 * 260 * b.s * b.s * S.vy * Math.abs(S.vy)
    if (S.y <= 0 && F < 0) (F = 0), (S.vy = Math.max(0, S.vy))
    if (S.y > b.Lt) F -= 40000 * (S.y - b.Lt) + 9000 * S.vy
    S.vy += (F / inert) * DT, (S.y = Math.max(0, S.y + S.vy * DT))
    // the sway: a damped pendulum driven by the gusts, stiffer while the basket sits on the snow
    const w0 = S.y > 0.05 ? 0.42 : 0.62
    for (const [a, w, k] of [['tx', 'wx', 0], ['tz', 'wz', 1]]) S[w] += (-w0 * w0 * S[a] - 2 * 0.22 * w0 * S[w] + 0.012 * gust(t, b.i, k)) * DT, (S[a] += S[w] * DT)
  }
  {
    const L = 6
    for (let k = 0; k < L * NF; k++) {
      const t = k * DT
      BAL.forEach((b, i) => step(b, state[i], t))
      if (k >= (L - 1) * NF) { const f = k - (L - 1) * NF; state.forEach((S, i) => REC_.set([S.y, S.T, S.fire, S.tx, S.tz], (f * N + i) * 5)) }
    }
    // the last second runs on into the first
    const W = HZ
    for (let f = 0; f < W; f++) { const w = smooth(f / W); for (let j = 0; j < N * 5; j++) { const a = (NF - W + f) * N * 5 + j, b = f * N * 5 + j; REC_[a] = lerp(REC_[a], REC_[b], w) } }
  }
  const live = state.map(S => ({ ...S }))
  let liveT = -1

  // ---- the envelope: a natural-shape balloon, twenty-four gores bulging between the load tapes, patterned
  const PAL = [[0xc81e2a, 0xf2c94c, 0x1b3a8c], [0x1f7a4a, 0xf4efe2, 0xb5172b], [0x2a2f8f, 0xe8722c, 0xf5d547], [0x7d1f6e, 0xf2a2c0, 0xffffff], [0xe2a21c, 0x1d1d1d, 0xd83a1f], [0x16809a, 0xf3f3f3, 0xe94f37], [0xb32d1c, 0xffffff, 0x22427a]]
  const prof = new THREE.SplineCurve([[1.5, 0], [2.4, 2], [5.4, 6], [8.1, 10.5], [9, 14], [8.6, 17.2], [6.8, 20.2], [3.6, 22.4], [0.01, 23.1]].map(([r, y]) => new THREE.Vector2(r, y)))
  const envGeo = (() => {
    const NG = 24, NA = NG * 6, NY = 72, pos = [], idx = []
    for (let j = 0; j <= NY; j++) {
      const q = prof.getPoint(j / NY)
      for (let i = 0; i <= NA; i++) { const a = (i / NA) * TAU, f = (i % 6) / 6, bul = 1 + 0.035 * Math.sin(Math.PI * f) * smooth(q.x / 3); pos.push(Math.cos(a) * q.x * bul, q.y, Math.sin(a) * q.x * bul) }
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setIndex(idx), g.computeVertexNormals(); return g
  })()
  const patterned = (b) => {
    const g = envGeo.clone(), [c0, c1, c2] = PAL[b.pal].map(h => new THREE.Color(h)), dark = new THREE.Color(0x15110e)
    return paint(g, (c, x, y, z) => {
      const a = (Math.atan2(z, x) / TAU + 1) % 1, gi = Math.floor(a * 24), v = y / 23.1, sf = (a * 24) % 1
      let k
      if (b.pat === 0) k = gi % 2 ? c0 : c1                                                       // gores alternating
      else if (b.pat === 1) k = v > 0.42 && v < 0.62 ? c2 : gi % 3 === 0 ? c1 : c0                // a band round the equator
      else if (b.pat === 2) k = (gi + Math.floor(v * 9)) % 2 ? c0 : c1                             // checker
      else if (b.pat === 3) k = Math.abs(((v * 6 + Math.abs(sf - 0.5) * 2) % 1) - 0.5) < 0.22 ? c1 : c0   // chevrons
      else k = v > 0.8 ? c2 : (Math.sin(a * TAU * 4) * 0.12 + 0.5 > v ? c0 : c1)                 // a wavy horizon, crown capped
      c.copy(k)
      if (sf < 0.03 || sf > 0.97 || Math.abs(((v * 14) % 1) - 0.5) > 0.485) c.lerp(dark, 0.55)    // load tapes and seams
      if (v < 0.09) c.set(0x2a1f18)                                                               // the scoop: fire-proof Nomex
    })
  }
  // the fabric lets its burner's light through: brightest near the flame, falling off toward the crown
  const envMat = () => {
    const u = { fire: { value: 0 }, pilot: { value: 0.03 } }
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.2 })
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float fire, pilot; varying vec3 vLoc;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float d = length(vLoc - vec3(0., -2.2, 0.)), th = 1. - smoothstep(.0, 1., abs(fract(atan(vLoc.z, vLoc.x) / 6.2831853 * 24.) - .5) * 2.) * .25;
        float lit = (fire * .55 + pilot) * (.1 + 1.1 / (1. + d * d * .04)) * th;
        totalEmissiveRadiance += diffuseColor.rgb * lit * (gl_FrontFacing ? 1. : 1.6);`)
    }
    m.customProgramCacheKey = () => 'env17'
    return { m, u }
  }

  // ---- the flame: a column of fire roaring up from the burner coils (pilot: a small blue tongue), drawn in the shader
  const flameGeo = new THREE.CylinderGeometry(0.02, 0.32, 1, 16, 12, true).translate(0, 0.5, 0)
  const flameMat = () => new THREE.ShaderMaterial({
    uniforms: { fire: { value: 0 }, time: U.time, seed: { value: 0 } },
    vertexShader: `uniform float fire, time, seed; varying float vY; varying vec3 vN, vV; void main(){ vY = position.y; vec3 p = position;
      float w = sin(p.y * 7. - time * 23. + seed) * .06 + sin(p.y * 13. - time * 31. + seed * 2.) * .03; p.x += w * p.y; p.z += w * .7 * p.y;
      vec4 mv = modelViewMatrix * vec4(p, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float fire; varying float vY; varying vec3 vN, vV; void main(){ float f = pow(abs(dot(vN, vV)), 1.2);
      vec3 hot = mix(vec3(.25, .45, 1.6), mix(vec3(3.6, 2.4, .9), vec3(2.6, .9, .2), smoothstep(.3, 1., vY)), smoothstep(.0, .12 + .3 * (1. - fire), vY));
      float a = f * smoothstep(1., .45, vY) * (.4 + .6 * fire); gl_FragColor = vec4(hot * a, 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  })

  // ---- the baskets, burner frames, tanks, the crews; the tether and the crown line as ropes
  const wickerM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), steelM = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.35, metalness: 0.9 })
  const crewM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
  const wicker = (c, x, y, z) => c.setRGB(0.3, 0.2, 0.1).multiplyScalar(0.7 + 0.45 * hash(Math.floor(y * 22) * 3.1 + Math.floor((x + z) * 22 + (Math.floor(y * 22) % 2) * 0.5)))
  const basketGeo = (() => { const K = bag(), o = []
    const BG = new THREE.BoxGeometry(1.4, 1.1, 1.1, 8, 6, 8); paint(BG, wicker); o.push(BG.translate(0, 0.55, 0))
    const rim = new THREE.BoxGeometry(1.5, 0.08, 1.2); paint(rim, c => c.setRGB(0.18, 0.1, 0.05)); o.push(rim.translate(0, 1.12, 0))
    return o })()
  const frameGeo = (() => { const o = []
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) o.push(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 5).rotateX(sz * 0.2).rotateZ(-sx * 0.25).translate(sx * 0.55, 1.75, sz * 0.43))
    o.push(new THREE.TorusGeometry(0.34, 0.06, 8, 24).rotateX(Math.PI / 2).translate(0, 2.4, 0), new THREE.CylinderGeometry(0.42, 0.42, 0.12, 16).translate(0, 2.3, 0))
    for (const s of [-1, 1]) o.push(new THREE.CylinderGeometry(0.15, 0.15, 0.9, 10).translate(s * 0.45, 0.55, -0.35))
    return o })()
  const person = (h, col) => { const o = [new THREE.CapsuleGeometry(0.2, h - 0.65, 3, 8).translate(0, (h - 0.25) / 2, 0), new THREE.SphereGeometry(0.12, 8, 6).translate(0, h - 0.1, 0), new THREE.CylinderGeometry(0.12, 0.13, 0.12, 8).translate(0, h, 0)]; o.forEach(g => paint(g, (c, x, y) => c.set(y > h - 0.25 && y < h - 0.02 ? 0x9a7a64 : col))); return o }
  const ropeM = new THREE.LineBasicMaterial({ color: 0x1b1a18 }), ropes = new THREE.LineSegments(new THREE.BufferGeometry(), ropeM)
  ropes.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 2 * 12 * 3), 3)), (ropes.frustumCulled = false), scene.add(ropes)

  const balls = BAL.map(b => {
    const g = new THREE.Group(), sway = new THREE.Group(); g.position.set(b.x, b.y0, b.z), g.rotation.y = rr(TAU), g.add(sway), scene.add(g)
    const { m, u } = envMat(), env = new THREE.Mesh(patterned(b), m); env.scale.setScalar(b.s), (env.position.y = 4.2), sway.add(env)
    const K = bag(); basketGeo.forEach(q => K.add(q.clone(), wickerM)); frameGeo.forEach(q => K.add(q.clone(), steelM)); K.build(sway)
    // flying wires from the frame up to the mouth of the envelope
    const fl = new THREE.Mesh(flameGeo, flameMat()); fl.position.y = 2.42, (fl.material.uniforms.seed.value = b.i * 1.7), sway.add(fl)
    const light = new THREE.PointLight(0xffa456, 0, 0, 2); light.position.y = 3.4, sway.add(light)
    const pilotHalo = halo(0x7fa0ff, 0.6, 0.8); pilotHalo.position.y = 2.45, sway.add(pilotHalo)
    const blastHalo = halo(0xffb060, 6, 0); blastHalo.position.y = 3.3, sway.add(blastHalo)
    // the crew: round the basket, one on the crown line
    const P = bag(); seed(300 + b.i)
    for (let k = 0; k < 4; k++) { const a = rr(TAU), r = rr(2, 4); person(rr(1.6, 1.85), [0x3a2c4a, 0x1d3348, 0x5b1d1d, 0x2b3a1f][k]).forEach(q => P.add(q, crewM, M(b.x + Math.cos(a) * r, ground(b.x + Math.cos(a) * r, b.z + Math.sin(a) * r), b.z + Math.sin(a) * r, 0, rr(TAU)))) }
    P.build(scene)
    return { b, g, sway, u, fl, light, pilotHalo, blastHalo, env, stake: V(b.x + 6, ground(b.x + 6, b.z - 4), b.z - 4) }
  })
  snow(scene, { n: 26000, box: [-50, 50, 0, 30, -50, 50], follow: true, size: 0.035, falls: 2, wind: 0.2 })

  // ---- click: the nearest balloon's pilot gives a long burn (live only)
  const ray = new THREE.Raycaster()
  if (!REC) renderer.domElement.addEventListener('pointerdown', () => {
    if (!pointer.active) return
    ray.setFromCamera(pointer, camera); const hit = ray.intersectObjects(balls.map(x => x.env))[0]; if (!hit) return
    const k = balls.findIndex(x => x.env === hit.object); live[k].extra = 9
  })

  const cam = rig([
    { p: [0, 3.2, 128], l: [0, 14, 20], w: 1.2, hold: 0.3 },
    { p: [-30, 2.2, 62], l: [-10, 14, -20], w: 1 },
    { p: [-14, 1.8, 16], l: [-58, 20, -14], w: 1.1, hold: 0.3 },
    { p: [12, 1.7, 4], l: [44, 11, -24], w: 1 },
    { p: [70, 12, 120], l: [0, 10, 0], w: 1.2 },
  ], { mouse: 0.4 })

  const fr = new Float32Array(N * 5), tmp = new Float32Array(N * 5)
  return t => {
    cam(camera, U.phase.value)
    // the state: replayed from the stored loop when recorded; live, carried on from it (so a click changes what follows)
    if (REC || liveT < 0) { const f = (((t * HZ) % NF) + NF) % NF, i0 = Math.floor(f), i1 = (i0 + 1) % NF, w = f - i0; for (let j = 0; j < N * 5; j++) fr[j] = lerp(REC_[i0 * N * 5 + j], REC_[i1 * N * 5 + j], w) }
    if (!REC) {
      if (liveT < 0) { live.forEach((S, i) => Object.assign(S, { y: fr[i * 5], T: fr[i * 5 + 1], fire: fr[i * 5 + 2], tx: fr[i * 5 + 3], tz: fr[i * 5 + 4] })), (liveT = t) }
      while (liveT < t) { BAL.forEach((b, i) => step(b, live[i], liveT)), (liveT += DT) }
      live.forEach((S, i) => fr.set([S.y, S.T, S.fire, S.tx, S.tz], i * 5))
    }
    const rp = ropes.geometry.attributes.position; let q = 0
    balls.forEach(({ b, sway, u, fl, light, pilotHalo, blastHalo, stake }, i) => {
      const [y, T, fire, tx, tz] = fr.subarray(i * 5, i * 5 + 5), fl1 = fire * (0.85 + 0.15 * Math.sin(t * 37 + i) * Math.sin(t * 23 + i * 2))
      sway.position.y = y, sway.rotation.set(tx, 0, tz)
      u.fire.value = fl1, fl.scale.set(0.6 + fl1 * 0.9, 0.25 + fl1 * 3.4, 0.6 + fl1 * 0.9), (fl.material.uniforms.fire.value = fl1)
      light.intensity = 3 + 900 * fl1, (blastHalo.material.opacity = fl1 * 0.8), (pilotHalo.material.opacity = 0.7 - fl1 * 0.5)
      // the tether: basket to stake, a little sag when slack
      sway.updateWorldMatrix(true, false); const A = V(0.7, 0.4, 0).applyMatrix4(sway.matrixWorld), slack = Math.max(0, b.Lt - y) * 0.3
      for (let k = 0; k < 12; k++) { const u0 = k / 12, u1 = (k + 1) / 12; for (const uu of [u0, u1]) { const P = A.clone().lerp(stake, uu); P.y -= Math.sin(Math.PI * uu) * slack; rp.setXYZ(q++, P.x, P.y, P.z) } }
      // the crown line: from the top of the envelope down to the crew member holding it
      const Cn = V(0, 4.2 + 23.1 * b.s, 0).applyMatrix4(sway.matrixWorld), H = V(b.x - 9, ground(b.x - 9, b.z + 3) + 1.2, b.z + 3)
      for (let k = 0; k < 12; k++) { const u0 = k / 12, u1 = (k + 1) / 12; for (const uu of [u0, u1]) { const P = Cn.clone().lerp(H, uu); P.y -= Math.sin(Math.PI * uu) * 2.5; rp.setXYZ(q++, P.x, P.y, P.z) } }
    })
    rp.needsUpdate = true
  }
}, { loop: LOOP, eye: [0, 3, 120], fog: 0.0042, bloom: 0.5, parallax: 0, poster: 0.66 })
