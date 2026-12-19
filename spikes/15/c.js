// c · array: a radio telescope on a snowy high plain, polar night, the aurora up. Fifteen dishes stand on rail tracks laid
// in a great Y, five to an arm: each a panelled parabolic reflector on a backing truss, four feed legs holding the receiver
// at its focus, a yoke on an azimuth bearing, a mount on bogies. The fifteen lights are their beacons, one at each focus.
// They track a source across the sky together, but the slew reaches them in a wave out from the centre, so the array
// ripples; the signal comes down as faint threads from each dish and runs in along the tracks, pulse by pulse, to the
// control building at the hub. Distant ridges, stars, spindrift blowing low over the snow.
// Click the sky: the whole array turns to look there.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm1, fbm2, ridged, M, bag, rig, snow, halo, sky, paint } from './kit.js'

const N = 15, LOOP = 40

go('array', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFSoftShadowMap)
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.12)), (scene.environmentIntensity = 0.12)
  scene.fog = new THREE.FogExp2(0x040812, 0.009)
  const acc = new THREE.Color(C.accent), hz = new THREE.Color(C.haze)
  const glow = new THREE.DirectionalLight(hz.clone().lerp(new THREE.Color(0x60ffb0), 0.4), 0.55); glow.position.set(-30, 40, -40), (glow.castShadow = true), glow.shadow.mapSize.set(2048, 2048)
  Object.assign(glow.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 140 }), (glow.shadow.bias = -0.0005), (glow.shadow.normalBias = 0.05)
  scene.add(glow, new THREE.HemisphereLight(0x4a6a80, 0x0c1018, 0.35))
  const SKY = sky(scene, { r: 300, top: 0x01030a, horizon: 0x0c1a28, glow: 0x10402e, gdir: [-0.5, 0.25, -0.8], stars: 4000 })

  // ---- the aurora: tall curtains of light, folded, rayed, drifting; green at the foot, the accent above
  {
    const mk = (z0, x0, len, h, k, sd) => {
      const pts = []; for (let i = 0; i <= 160; i++) { const u = i / 160; pts.push(x0 + (u - 0.5) * len, z0 + 30 * Math.sin(u * 3 + sd) + 12 * Math.sin(u * 9 + sd * 2)) }
      const pos = [], uv = []; for (let i = 0; i <= 160; i++) for (const v of [0, 1]) { pos.push(pts[i * 2], 24 + v * h, pts[i * 2 + 1]), uv.push(i / 160, v) }
      const idx = []; for (let i = 0; i < 160; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)), g.setIndex(idx)
      const m = new THREE.ShaderMaterial({
        uniforms: { phase: U.phase, a: { value: new THREE.Color(0x3dffa0) }, b: { value: acc }, k: { value: k }, sd: { value: sd } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `uniform float phase, k, sd; uniform vec3 a, b; varying vec2 vUv;
          float h(float x){ return fract(sin(x * 91.7 + sd) * 43758.5); } float n(float x){ float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.), f * f * (3. - 2. * f)); }
          void main(){ float t = phase * 6.2831853; float x = vUv.x * 60.; float rays = .55 + .45 * n(x * 1.7 + sin(t) * 3. + sd) * n(x * .37 - cos(t) * 2.);
            float fall = smoothstep(0., .08, vUv.y) * pow(1. - vUv.y, 1.6); float edge = smoothstep(0., .08, vUv.x) * smoothstep(1., .92, vUv.x);
            float pulse = .7 + .3 * sin(t * 2. + vUv.x * 12. + sd);
            vec3 c = mix(a, b, smoothstep(.15, .7, vUv.y)); gl_FragColor = vec4(c * rays * fall * edge * pulse * k, 1.); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      })
      const mesh = new THREE.Mesh(g, m); mesh.renderOrder = -5, scene.add(mesh)
    }
    mk(-95, -20, 300, 70, 0.9, 1.3), mk(-70, 40, 220, 55, 0.6, 4.1), mk(-130, -60, 280, 90, 0.55, 7.7)
  }

  // ---- the plain and the ridges round it
  const GH = (x, z) => 0.6 * fbm2(x * 0.02, z * 0.02) + 0.25 * fbm2(x * 0.1, z * 0.1) - 0.4
  const sn = new THREE.Color(0x7d8aa0)
  {
    const g = new THREE.PlaneGeometry(260, 260, 240, 240).rotateX(-Math.PI / 2), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z); p.setY(i, GH(x, z) + Math.max(0, d - 70) ** 1.5 * 0.05 * (0.6 + ridged(x * 0.02, z * 0.02))) }
    g.computeVertexNormals(), paint(g, (c, x, y, z, nx, ny) => c.copy(sn).multiplyScalar(0.85 + 0.15 * fbm2(x * 0.3, z * 0.3)).lerp(new THREE.Color(0x2a2e38), smooth((0.85 - ny) / 0.2) * 0.7))
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })); m.receiveShadow = true, scene.add(m)
    const rg = new THREE.CylinderGeometry(200, 200, 40, 256, 16, true), rp = rg.attributes.position
    for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), z = rp.getZ(i), a = Math.atan2(z, x), y = rp.getY(i), top = 8 + 26 * ridged(a * 3, 1.3) ** 2 + 6 * fbm1(a * 20); rp.setY(i, y > 0 ? top : -10) }
    rg.computeVertexNormals(); paint(rg, (c, x, y) => c.setRGB(0.05, 0.06, 0.09).lerp(new THREE.Color(0x4a5466), smooth((y - 14) / 12)))
    scene.add(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.BackSide })))
  }

  // ---- the tracks: a Y of double rails on sleepers, cables alongside
  const ARMS = [Math.PI / 2 + 0.3, Math.PI / 2 + 0.3 + TAU / 3, Math.PI / 2 + 0.3 + (2 * TAU) / 3], STN = [9, 15.5, 22.5, 30.5, 39.5], LEN = 46
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a4e58, roughness: 0.45, metalness: 0.8 }), wood = new THREE.MeshStandardMaterial({ color: 0x2a221c, roughness: 0.9 }), white = new THREE.MeshStandardMaterial({ color: 0xbfc6d2, roughness: 0.55, metalness: 0.1 }), snowM = new THREE.MeshStandardMaterial({ color: 0x8e9ab0, roughness: 0.95 })
  {
    const B = bag()
    ARMS.forEach(a => {
      const d = V(Math.cos(a), 0, Math.sin(a)), s = V(-d.z, 0, d.x), ry = -a
      for (const o of [-1.6, 1.6]) { const m = d.clone().multiplyScalar(LEN / 2 + 3).addScaledVector(s, o); B.add(new THREE.BoxGeometry(LEN, 0.14, 0.09), steel, M(m.x, GH(m.x, m.z) + 0.24, m.z, 0, ry)) }
      for (let k = 0; k < LEN / 0.7; k++) { const m = d.clone().multiplyScalar(3.4 + k * 0.7); B.add(new THREE.BoxGeometry(0.22, 0.14, 4.2), wood, M(m.x, GH(m.x, m.z) + 0.1, m.z, 0, ry)); if (hash(k + a) < 0.6) B.add(new THREE.BoxGeometry(0.4, 0.08, 3.6 * hash(k * 3 + a) + 0.4), snowM, M(m.x + 0.05, GH(m.x, m.z) + 0.2, m.z, 0, ry + 0.05)) }
      const m = d.clone().multiplyScalar(LEN / 2 + 3).addScaledVector(s, 2.6); B.add(new THREE.BoxGeometry(LEN, 0.25, 0.4), new THREE.MeshStandardMaterial({ color: 0x30343c, roughness: 0.8 }), M(m.x, GH(m.x, m.z) + 0.12, m.z, 0, ry))
    })
    // the control building at the hub: a long low block, a mast with its own little dish
    B.add(new THREE.BoxGeometry(6, 2.6, 3.2), white, M(0, 1.3, 0, 0, 0.3)), B.add(new THREE.BoxGeometry(6.4, 0.35, 3.6), snowM, M(0, 2.75, 0, 0, 0.3)), B.add(new THREE.CylinderGeometry(0.08, 0.12, 6, 6), steel, M(1.8, 5.6, -0.4))
    for (let k = 0; k < 5; k++) B.add(new THREE.BoxGeometry(0.7, 0.5, 0.05), new THREE.MeshStandardMaterial({ color: 0x0a1418, roughness: 0.2, metalness: 0.5 }), mul2(M(0, 1.6, 0, 0, 0.3), M(-2.2 + k * 1.1, 0, 1.62)))
    B.build(scene)
  }
  function mul2(a, b) { return a.clone().multiply(b) }

  // ---- one dish, built once and shared by all fifteen: the base (bogies on the rails, a pedestal), the yoke (turns in
  //      azimuth), the reflector assembly (tips in elevation): panelled bowl, backing truss, quadripod, receiver, beacon
  const Dm = 8, F = 2.9, R0 = Dm / 2, depth = (R0 * R0) / (4 * F), BO = 1.4
  const baseB = bag(), yokeB = bag(), dishB = bag()
  for (const s of [-1, 1]) { baseB.add(new THREE.BoxGeometry(1.0, 0.5, 4.0), steel, M(s * 1.2, 0.55, 0)); for (const w of [-1.3, 1.3]) baseB.add(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 14).rotateZ(Math.PI / 2), steel, M(s * 1.2, 0.35, w)) }
  baseB.add(new THREE.CylinderGeometry(1.4, 1.6, 0.6, 20), white, M(0, 1.0, 0)), baseB.add(new THREE.CylinderGeometry(1.45, 1.45, 0.12, 20), snowM, M(0, 1.36, 0))
  baseB.add(new THREE.CylinderGeometry(0.8, 1.1, 2.6, 16), white, M(0, 2.6, 0))
  for (let k = 0; k < 6; k++) baseB.add(new THREE.BoxGeometry(0.5, 0.06, 0.25), steel, M(1.15, 1.6 + k * 0.4, 0, 0, 0, 0))
  yokeB.add(new THREE.CylinderGeometry(1.0, 1.0, 0.4, 20), white, M(0, 0.2, 0)), yokeB.add(new THREE.BoxGeometry(2.6, 0.5, 1.2), white, M(0, 0.6, 0))
  for (const s of [-1, 1]) yokeB.add(new THREE.BoxGeometry(0.4, 2.4, 0.9), white, M(s * 1.6, 1.8, 0)), yokeB.add(new THREE.CylinderGeometry(0.35, 0.35, 0.5, 16).rotateZ(Math.PI / 2), steel, M(s * 1.6, 2.7, 0))
  {
    // the bowl: a paraboloid (opening toward +y in the dish's own frame), panels as rings and gores, seams darker
    const pts = []; for (let k = 0; k <= 24; k++) { const r = (k / 24) * R0; pts.push(new THREE.Vector2(r, (r * r) / (4 * F))) }
    const g = new THREE.LatheGeometry(pts, 72); g.computeVertexNormals()
    paint(g, (c, x, y, z) => { const r = Math.hypot(x, z), a = Math.atan2(z, x), ring = Math.abs(((r / R0) * 6) % 1 - 0.5), gore = Math.abs(((a / TAU) * 36 + 36) % 1 - 0.5), seam = Math.min(ring * R0 / 6 * 30, gore * 6) ; c.setRGB(0.82, 0.85, 0.9).multiplyScalar((0.88 + 0.12 * hash(Math.floor((r / R0) * 6) * 40 + Math.floor(((a / TAU) * 36 + 36) % 36))) * (0.55 + 0.45 * smooth(seam / 0.25))) })
    const dm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.25, side: THREE.DoubleSide })
    dishB.add(g, dm, M(0, BO, 0))
    dishB.add(new THREE.TorusGeometry(R0, 0.05, 6, 72).rotateX(Math.PI / 2), white, M(0, BO + depth, 0))
    // the backing truss: radial ribs, hoops, diagonals down to the hub behind
    for (let k = 0; k < 18; k++) { const a = (k / 18) * TAU; for (const [r0, r1] of [[0.6, R0 * 0.55], [R0 * 0.55, R0 * 0.98]]) { const p0 = V(Math.cos(a) * r0, BO + (r0 * r0) / (4 * F) - 0.08, Math.sin(a) * r0), p1 = V(Math.cos(a) * r1, BO + (r1 * r1) / (4 * F) - 0.08, Math.sin(a) * r1); dishB.add(strut(p0, p1, 0.04), steel) } const h = V(0, 0.3, 0), q = V(Math.cos(a) * R0 * 0.55, BO + (R0 * R0 * 0.3) / (4 * F) - 0.1, Math.sin(a) * R0 * 0.55); if (k % 2 === 0) dishB.add(strut(h, q, 0.035), steel) }
    dishB.add(new THREE.CylinderGeometry(0.9, 0.55, 1.4, 16), white, M(0, 0.7, 0))
    dishB.add(new THREE.CylinderGeometry(0.3, 0.3, 3.6, 12).rotateZ(Math.PI / 2), steel, M(0, -0.2, 0))
    // the quadripod and the receiver at the focus
    for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + Math.PI / 4; dishB.add(strut(V(Math.cos(a) * R0 * 0.92, BO + depth * 0.85, Math.sin(a) * R0 * 0.92), V(Math.cos(a) * 0.2, BO + F - 0.1, Math.sin(a) * 0.2), 0.045), white) }
    dishB.add(new THREE.CylinderGeometry(0.22, 0.3, 0.7, 12), white, M(0, BO + F, 0)), dishB.add(new THREE.ConeGeometry(0.26, 0.4, 12).rotateX(Math.PI), steel, M(0, BO + F - 0.5, 0))
  }
  function strut(a, b, r) { const d = b.clone().sub(a), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, 5).translate(0, l / 2, 0); g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()))).translate(a.x, a.y, a.z); return g }
  const tmpl = { base: baseB.build(new THREE.Group()), yoke: yokeB.build(new THREE.Group()), dish: dishB.build(new THREE.Group()) }
  const beaconM = new THREE.MeshBasicMaterial({ color: acc.clone().multiplyScalar(3) })
  const DISHES = []
  ARMS.forEach((a, ai) => STN.forEach((d, si) => {
    const x = Math.cos(a) * d, z = Math.sin(a) * d, G = new THREE.Group(); G.position.set(x, GH(x, z) + 0.15, z), G.rotation.y = -a + Math.PI / 2, scene.add(G)
    const clone = (list, parent) => list.forEach(m => { const c = new THREE.Mesh(m.geometry, m.material); c.castShadow = c.receiveShadow = true, parent.add(c) })
    clone(tmpl.base, G)
    const az = new THREE.Group(); az.position.y = 3.9, G.add(az); clone(tmpl.yoke, az)
    const el = new THREE.Group(); el.position.y = 2.7, az.add(el); clone(tmpl.dish, el)
    const bc = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), beaconM); bc.position.y = BO + F + 0.42, el.add(bc)
    const hl = halo(acc, 5, 0.95); hl.position.copy(bc.position), el.add(hl)
    DISHES.push({ G, az, el, bc, hl, d, ai, x, z, lag: d / 46 * 0.06 })
  }))
  console.assert(DISHES.length === N, 'dishes', DISHES.length)
  const beams = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)), new THREE.LineBasicMaterial({ color: acc, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }))
  beams.frustumCulled = false, scene.add(beams)
  const fill = [0, 1, 2].map(k => { const l = new THREE.PointLight(acc, 0, 26, 1.6); scene.add(l); return l })

  // ---- the signal coming in: pulses running down each arm's cable to the hub
  const NP = 240, pp = new Float32Array(NP * 3), ps = []; seed(5); for (let i = 0; i < NP; i++) ps.push([i % 3, rr(), 1 + Math.floor(rr(3))])
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3))
  const pulses = new THREE.Points(pg, new THREE.PointsMaterial({ color: acc.clone().lerp(new THREE.Color(0xffffff), 0.4), size: 0.35, map: (() => { const s = halo(0xffffff); return s.material.map })(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); pulses.frustumCulled = false, scene.add(pulses)
  // spindrift low over the snow, and a little snow in the air
  snow(scene, { n: 5000, box: [-60, 60, -0.5, 3, -60, 60], size: 0.08, falls: 1, wind: 4, alpha: 0.35 })
  snow(scene, { n: 3000, box: [-50, 50, 0, 25, -50, 50], size: 0.08, falls: 2, alpha: 0.5, seed: 12 })

  // ---- where they look: a source moving over the sky (az, el), and, after a click, wherever you pointed
  const src = p => { const a = TAU * p; return [0.9 * Math.sin(a) - 0.3 + 0.25 * Math.sin(3 * a), 0.85 + 0.35 * Math.cos(a) + 0.12 * Math.sin(2 * a)] }
  const CLICK = { t: -99, az: 0, el: 1 }
  const ray = new THREE.Raycaster()
  renderer.domElement.addEventListener('pointerdown', () => { if (!pointer.active) return; ray.setFromCamera(pointer, camera); const d = ray.ray.direction; if (d.y < 0.05) return; CLICK.t = performance.now() / 1000, (CLICK.az = Math.atan2(d.x, -d.z)), (CLICK.el = Math.asin(d.y)) })

  const cam = rig([
    { p: [21, 3.2, 23], l: [-2, 7, -6], w: 1.0, hold: 0.25 },
    { p: [-13.5, 1.8, 6.5], l: [-4.6, 7.5, 14.8], w: 1.1, hold: 0.3 },
    { p: [-12, 2.4, -2], l: [-15.3, 6, -16.5], w: 1.0 },
    { p: [15.5, 3.4, 3.5], l: [22, 8, -5], w: 1.1, hold: 0.3 },
    { p: [32, 26, 34], l: [0, 2, 0], w: 1.1 },
    { p: [0, 90, 16], l: [0, 0, 0], w: 1.2, hold: 0.3 },
    { p: [-36, 9, 28], l: [0, 6, -8], w: 1.0 },
  ], { mouse: 0.5, follow: 0.06 })

  const D = V(), Wp = V()
  return (t, p) => {
    cam(camera, p)
    const now = performance.now() / 1000, ck = REC ? 0 : smooth((now - CLICK.t) / 2.5) * (1 - smooth((now - CLICK.t - 9) / 3))
    const bp = beams.geometry.attributes.position, fc = [V(), V(), V()]
    DISHES.forEach((d, i) => {
      let [a, e] = src(p - d.lag); if (ck > 0) { const k = smooth(clamp(ck * 1.3 - d.d / 60)); a = lerp(a, CLICK.az, k), (e = lerp(e, CLICK.el, k)) } e = Math.max(0.38, e)
      // the yoke turns the dish's frame to face azimuth a; the reflector tips from straight up (e = π/2) down toward the horizon
      d.az.rotation.y = -a - d.G.rotation.y, (d.el.rotation.x = -(Math.PI / 2 - e))
      d.el.updateWorldMatrix(true, false), d.bc.getWorldPosition(Wp)
      D.set(0, 1, 0).applyQuaternion(d.el.getWorldQuaternion(new THREE.Quaternion())).normalize()
      bp.setXYZ(i * 2, Wp.x, Wp.y, Wp.z), bp.setXYZ(i * 2 + 1, Wp.x + D.x * 120, Wp.y + D.y * 120, Wp.z + D.z * 120)
      const f = 0.85 + 0.15 * Math.sin(TAU * p * 8 + d.d * 0.4); d.hl.material.opacity = 0.7 * f, d.bc.scale.setScalar(f), fc[d.ai].add(Wp)
    })
    bp.needsUpdate = true
    fill.forEach((l, k) => { l.position.copy(fc[k].divideScalar(5)).add(V(0, 1, 0)), (l.intensity = 2.5) })
    ps.forEach(([ai, s0, k], i) => { const u = (s0 - p * k * 2 + 10) % 1, a = ARMS[ai], d = 3 + u * LEN, s = V(-Math.sin(a), 0, Math.cos(a)), x = Math.cos(a) * d + s.x * 2.6, z = Math.sin(a) * d + s.z * 2.6; pp.set([x, GH(x, z) + 0.35, z], i * 3) })
    pg.attributes.position.needsUpdate = true
  }
}, { loop: LOOP, eye: [0, 4, 30], fog: 0.009, bloom: 0.6, poster: 0.05, parallax: 0 })
