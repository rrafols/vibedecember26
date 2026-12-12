import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// wheel: a big wheel at a winter fair, turning slowly over the stalls in the snow. Twelve gondolas, each with a lamp
// inside, hang from its rim and stay level as it turns, swaying a little as they go over the top and when it starts and
// stops. The wheel itself is a lattice of steel: two rims laced with zigzag struts, thirty-six spokes, a hub on two
// A-frame legs, and bulbs along every spoke running in chases (the fair's own glow; the twelve gondola lamps are the lights).
// Hold: the wheel turns faster, and the gondolas swing out. Click a gondola: it rocks.
const LOOP = 40, NG = 12, RW = 6.6, CY = 3.3, GY = -3.6, HUB = V3(0, CY, -2)
function V3(x = 0, y = 0, z = 0) { return new THREE.Vector3(x, y, z) }
const V = V3
go('wheel', ({ scene, camera }) => {
  scene.children.forEach(o => { if (o.isDirectionalLight) o.intensity *= 0.25; if (o.isHemisphereLight) o.intensity *= 0.5 }), (scene.environmentIntensity = 0.15)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color('#ffc880'), 0.55), steel = new THREE.MeshStandardMaterial({ color: 0x8a94a4, metalness: 0.8, roughness: 0.4 })
  // ---- ground, pines, the fair's stalls
  const snow = new THREE.Mesh(new THREE.PlaneGeometry(120, 120, 60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.9 }))
  const sp = snow.geometry.attributes.position; for (let i = 0; i < sp.count; i++) sp.setY(i, Math.sin(sp.getX(i) * 0.3) * Math.cos(sp.getZ(i) * 0.25) * 0.12 + (sp.getZ(i) < -25 ? (-sp.getZ(i) - 25) * 0.25 : 0))
  snow.geometry.computeVertexNormals(), (snow.position.y = GY), scene.add(snow)
  const P = []
  for (let i = 0; i < 90; i++) { const x = R(-45, 45), z = R(-40, -14), h = R(3, 8); for (let k = 0; k < 4; k++) P.push(new THREE.ConeGeometry(h * (0.3 - k * 0.055), h * 0.42, 7).translate(x, GY + h * (0.28 + k * 0.2) + Math.max(0, -z - 25) * 0.25, z)) }
  scene.add(new THREE.Mesh(mergeGeometries(P), new THREE.MeshStandardMaterial({ color: 0x0b1411, roughness: 1 })))
  const ST = [], STP = [], AW = ['#a02028', '#e8e0d0', '#1a5a3a', '#c88a30']
  for (let k = 0; k < 7; k++) {
    const x = (k < 3 ? -16 + k * 3.6 : 7.5 + (k - 3) * 3.6), z = -1 + Math.sin(k * 1.7) * 1.5 + (k < 3 ? k : 6 - k) * 0.8, ang = R(-0.25, 0.25), m = new THREE.Matrix4().makeTranslation(x, GY, z).multiply(new THREE.Matrix4().makeRotationY(ang))
    ST.push(new THREE.BoxGeometry(3, 2.2, 2).translate(0, 1.1, 0).applyMatrix4(m), new THREE.BoxGeometry(3.3, 0.12, 2.4).translate(0, 2.9, 0).applyMatrix4(m))
    for (let s = 0; s < 6; s++) { const g = new THREE.BoxGeometry(0.55, 0.05, 1.3).rotateX(-0.45).translate(-1.375 + s * 0.55, 2.55, 1.45).applyMatrix4(m); const c = new THREE.Color(AW[(k + s) % 2 ? 1 : k % 4 === 1 ? 2 : 0]), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); STP.push(g) }
  }
  scene.add(new THREE.Mesh(mergeGeometries(ST), new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.8 })), new THREE.Mesh(mergeGeometries(STP), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })))

  // ---- the wheel: legs, hub, two laced rims, spokes; everything that turns is in `rot`
  const tube = (a, b, r) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 6).translate(0, d.length() / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); return g.translate(a.x, a.y, a.z) }
  const LEG = []
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) { const foot = V(sx * 4.2, GY, HUB.z + sz * 2.4), top = V(0, CY, HUB.z + sz * 1.0); LEG.push(tube(foot, top, 0.16)); for (let k = 1; k < 6; k++) { const u = k / 6, a = foot.clone().lerp(top, u), b = V(-foot.x, GY, foot.z).lerp(top, u); if (sx > 0) LEG.push(tube(a, b, 0.05)) } }
  LEG.push(tube(V(0, CY, HUB.z - 1.1), V(0, CY, HUB.z + 1.1), 0.32))
  scene.add(new THREE.Mesh(mergeGeometries(LEG), steel))
  const rot = new THREE.Group(); rot.position.copy(HUB), scene.add(rot)
  const W = [], NS = 36, RZ = 0.65
  for (const z of [-RZ, RZ]) {
    for (let k = 0; k < 72; k++) { const a0 = (k / 72) * TAU, a1 = ((k + 1) / 72) * TAU; W.push(tube(V(Math.cos(a0) * RW, Math.sin(a0) * RW, z), V(Math.cos(a1) * RW, Math.sin(a1) * RW, z), 0.07), tube(V(Math.cos(a0) * (RW - 0.5), Math.sin(a0) * (RW - 0.5), z), V(Math.cos(a1) * (RW - 0.5), Math.sin(a1) * (RW - 0.5), z), 0.05), tube(V(Math.cos(a0) * (k % 2 ? RW : RW - 0.5), Math.sin(a0) * (k % 2 ? RW : RW - 0.5), z), V(Math.cos(a1) * (k % 2 ? RW - 0.5 : RW), Math.sin(a1) * (k % 2 ? RW - 0.5 : RW), z), 0.035)) }
    for (let k = 0; k < NS; k++) { const a = (k / NS) * TAU; W.push(tube(V(Math.cos(a) * 0.4, Math.sin(a) * 0.4, z * 1.4), V(Math.cos(a) * (RW - 0.5), Math.sin(a) * (RW - 0.5), z), 0.03)) }
  }
  for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU; W.push(tube(V(Math.cos(a) * RW, Math.sin(a) * RW, -RZ - 0.2), V(Math.cos(a) * RW, Math.sin(a) * RW, RZ + 0.2), 0.05)) }
  rot.add(new THREE.Mesh(mergeGeometries(W), steel), new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.9, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a2e36, metalness: 0.5, roughness: 0.6 })))
  // bulbs along the spokes and round the rim, running in chases
  const BL = []
  for (const z of [-RZ, RZ]) { for (let k = 0; k < NS; k++) for (let j = 2; j <= 10; j++) { const a = (k / NS) * TAU, r = 0.4 + (j / 10) * (RW - 0.9); BL.push(Math.cos(a) * r, Math.sin(a) * r, z + 0.05 * Math.sign(z), k, j / 10) } for (let k = 0; k < 144; k++) { const a = (k / 144) * TAU; BL.push(Math.cos(a) * (RW + 0.1), Math.sin(a) * (RW + 0.1), z, -1, k / 144) } }
  const bg = new THREE.BufferGeometry(), bp = [], bk = []
  for (let i = 0; i < BL.length; i += 5) bp.push(BL[i], BL[i + 1], BL[i + 2]), bk.push(BL[i + 3], BL[i + 4])
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)), bg.setAttribute('k', new THREE.Float32BufferAttribute(bk, 2))
  const bulbs = new THREE.Points(bg, new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec2 k; uniform float phase; uniform vec2 res; uniform vec3 accent; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.1 * res.y / (2. * .3153 * -mv.z), 1.5);
        float a = phase * 6.2831853, on = k.x < 0. ? .5 + .5 * sin(k.y * 6.2831853 * 24. - a * 12.) : pow(.5 + .5 * sin(k.y * 9. - a * 10. + k.x * .7), 4.);
        vec3 c = k.x < 0. ? vec3(1., .75, .4) : mix(vec3(1., .55, .3), accent, step(.5, fract(k.x * .5)));
        vC = c * (.18 + .8 * on); }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * (exp(-r * r * 28.) * 2. + exp(-r * r * 4.) * .2), 1.); }' }))
  bulbs.frustumCulled = false, rot.add(bulbs)

  // ---- the gondolas: a round cabin with a domed roof and open windows, a lamp inside, hung from a pin between the rims
  const trim = new THREE.MeshStandardMaterial({ color: 0xd0b070, metalness: 0.8, roughness: 0.3 })
  const CB = ['#8a2030', '#1e4a6a', '#2a5a3a', '#a07020'].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.2 }))
  const G = Array.from({ length: NG }, (_, i) => {
    const piv = new THREE.Group(); scene.add(piv)
    const g = new THREE.Group(); piv.add(g)
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 6).translate(0, -0.5, 0), trim))
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 0.55, 16).translate(0, -1.95, 0), CB[i % 4]))                      // the tub
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 5).translate(Math.cos(a) * 0.72, -1.25, Math.sin(a) * 0.72), trim)) }
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.82, 18, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.55, 1).translate(0, -0.85, 0), CB[i % 4]), new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6).translate(0, -0.38, 0), trim))
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.82, 18, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.12, 1).translate(0, -0.78, 0), new THREE.MeshStandardMaterial({ color: 0x8090a0, roughness: 0.7 })))   // snow on the roof
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(2.5) })); lamp.position.y = -1.15, g.add(lamp)
    const light = new THREE.PointLight(lc, 1.6, 0, 1.6); light.position.y = -1.2, g.add(light)
    return { piv, g, lamp, light, a0: (i / NG) * TAU, sw: 0, sv: 0, kick: 0 }
  })

  // ---- snow
  const NF = 2200, fg = new THREE.BufferGeometry(), ff = new Float32Array(NF * 4)
  for (let i = 0; i < NF; i++) ff.set([R(-16, 16), R(), R(-10, 10), Math.floor(R(1, 4))], i * 4)
  fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NF * 3), 3)), fg.setAttribute('f', new THREE.BufferAttribute(ff, 4))
  const LPu = { value: G.map(() => V()) }
  scene.add(Object.assign(new THREE.Points(fg, new THREE.ShaderMaterial({ uniforms: { ...U, LP: LPu, lc: { value: lc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 f; uniform float phase; uniform vec2 res; uniform vec3 LP[${NG}], lc, haze; varying vec3 vC;
      void main(){ float H = 16., y = ${GY.toFixed(2)} + H - mod((phase * f.w + f.y) * H, H); vec3 p = vec3(f.x + sin(phase * 6.283 * f.w + f.y * 30.) * .3, y, f.z + cos(phase * 6.283 * 2. + f.x) * .2);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.045 * res.y / (2. * .3153 * -mv.z), 1.2);
        vec3 c = haze * .05; for (int i = 0; i < ${NG}; i++) { vec3 d = LP[i] - p; c += lc * .04 / (dot(d, d) + .1); } vC = c; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false }))

  // ---- input: hold to turn faster; click a gondola to rock it
  let s = 0, last = 0, rate = 1, holding = false, downAt = 0, omega = 0
  const sp2 = V()
  if (!REC) {
    addEventListener('pointerdown', () => ((holding = true), (downAt = performance.now())))
    addEventListener('pointerup', () => {
      holding = false; if (performance.now() - downAt > 250) return
      let best = null, bd = 0.08; G.forEach(o => { o.lamp.getWorldPosition(sp2).project(camera); const d = Math.hypot(sp2.x - pointer.x, sp2.y - pointer.y); if (d < bd) (bd = d), (best = o) }); if (best) best.sv += 2.2
    })
  }
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    rate += ((holding && performance.now() - downAt > 250 ? 5 : 1) - rate) * Math.min(1, dt * 0.8)
    const s0 = s; s = REC ? p : (s + (dt * rate) / LOOP) % 1
    const ang = -s * TAU, w = dt > 0 ? (((s - s0 + 1.5) % 1) - 0.5) * TAU / dt : 0, alpha = (w - omega) / Math.max(dt, 1e-3); omega = w
    rot.rotation.z = ang
    G.forEach((o, i) => {
      const a = o.a0 + ang, x = Math.cos(a) * RW, y = Math.sin(a) * RW
      o.piv.position.set(HUB.x + x, HUB.y + y, HUB.z)
      if (REC) o.sw = 0.04 * Math.sin(a * 2 + i) * Math.sin(p * TAU * 3)
      else { // pendulum on a moving pin: the pin's tangential acceleration and the centripetal pull swing it
        const l = 1.6, acc = (alpha * RW * Math.sin(a)) / l
        o.sv += (-(9.8 / l) * Math.sin(o.sw) - 0.6 * o.sv - acc * 0.2) * dt, (o.sw += o.sv * dt)
      }
      o.g.rotation.z = o.sw, (o.g.rotation.x = 0.02 * Math.sin(t * 0.7 + i))
      o.light.getWorldPosition(LPu.value[i])
      o.light.intensity = 1.6 * (0.92 + 0.08 * Math.sin(t * 9 + i * 2))
    })
  }
}, { loop: LOOP, eye: [0, 0.8, 31], fog: 0.02, bloom: 0.8, poster: 0.3, parallax: 0.6 })
