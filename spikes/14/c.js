import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { V, rr, seed, hash, fbm1, smooth, stop, frameOf, PM, TM, torn, tornPts, card, wuv, pine, threads, rig, dof, dimStage, fibre } from './kit.js'

// the contour model: the valley as a relief of stacked white card, every sheet cut along a contour line (marching squares
// over the terrain), forty-odd of them, so the low moon draws a shadow line under every step. Paper pines slotted into
// the slopes, a frozen river of tissue in its groove, a sleeping village of folded paper houses.
// The fourteen lights are a torchlight descent: paper figures carrying torches wind down the switchbacks, hop the steps,
// cross the ice into the village; there they hook onto a thread and are hauled back up to the summit, dangling, in plain
// sight: the animator's rig is part of the piece. Everything moves a frame at a time.
// Drag: turn the model on its turntable. Click: breathe on the snow (and the flames).
const N = 14, LOOP = 30, DH = 0.12, X0 = -6, X1 = 6, Z0 = -4.5, Z1 = 4.5

// ---- the terrain
const h2 = (i, j) => { const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x) }
const vn2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v }
const fbm2 = (x, y) => { let s = 0, a = 0.5; for (let k = 0; k < 5; k++) (s += a * vn2(x, y)), (x = x * 2.03 + 7.1), (y = y * 2.03 + 3.3), (a *= 0.5); return s / 0.97 }
const riverZ = x => 2.15 + 0.45 * Math.sin(x * 0.6 + 0.4) + 0.15 * Math.sin(x * 1.7)
const vill = (x, z) => smooth((x + 4.6) / 0.6) * smooth((-0.6 - x) / 0.6) * smooth((z - 2.95) / 0.3) * smooth((4.3 - z) / 0.3)
const Hf = (x, z) => {
  const m = 3.6 * Math.pow(smooth((-z + 0.9) / 4.8), 1.5) * (0.72 + 0.28 * Math.cos((x - 1) * 0.45)) + 1.0 * Math.exp(-((x - 1.4) ** 2 + (z + 3.3) ** 2) / 1.3) + 0.8 * Math.exp(-((x + 3.3) ** 2 + (z + 3.7) ** 2) / 1.6) + 0.5 * Math.exp(-((x - 4.6) ** 2 + (z + 1.4) ** 2) / 2.2)
  const n = (fbm2(x * 0.9 + 3, z * 0.9 + 1) - 0.5) * (0.12 + 0.35 * Math.min(1, m / 1.5)) * (1 - vill(x, z))
  const r = 0.33 * Math.exp(-(((z - riverZ(x)) / 0.32) ** 2))
  return Math.max(0.04, 0.36 + m + n - r - 0.08 * vill(x, z))
}
const surf = (x, z) => (Math.floor(Hf(x, z) / DH) + 1) * DH   // the top of the stack of card there

// ---- marching squares: closed loops with the inside on the left (outer loops CCW in x,z; holes CW)
const GX = 241, GZ = 181, GS = (X1 - X0) / (GX - 1), HG = new Float32Array(GX * GZ)
for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) HG[j * GX + i] = i === 0 || j === 0 || i === GX - 1 || j === GZ - 1 ? -1 : Hf(X0 + i * GS, Z0 + j * GS)
const contour = lv => {
  const segs = new Map()
  for (let j = 0; j < GZ - 1; j++) for (let i = 0; i < GX - 1; i++) {
    const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], v = c.map(([a, b]) => HG[b * GX + a]), inn = v.map(x => x >= lv)
    if (inn[0] === inn[1] && inn[1] === inn[2] && inn[2] === inn[3]) continue
    const key = [(j * GX + i) * 2, (j * GX + i + 1) * 2 + 1, ((j + 1) * GX + i) * 2, (j * GX + i) * 2 + 1], X = []
    for (let k = 0; k < 4; k++) { const a = k, b = (k + 1) % 4; if (inn[a] === inn[b]) continue; const f = (lv - v[a]) / (v[b] - v[a]); X.push({ k, out: inn[a], key: key[k], p: [X0 + (c[a][0] + (c[b][0] - c[a][0]) * f) * GS, Z0 + (c[a][1] + (c[b][1] - c[a][1]) * f) * GS] }) }
    const ctr = (v[0] + v[1] + v[2] + v[3]) / 4 >= lv
    X.forEach((o, n) => { if (!o.out) return; const m = X.length, to = X[ctr || m === 2 ? (n + 1) % m : (n - 1 + m) % m]; segs.set(o.key, { p: o.p, next: to.key }) })
  }
  const loops = []
  for (const [k0] of segs) {
    if (!segs.has(k0)) continue
    const L = []; let k = k0
    while (segs.has(k)) { const s = segs.get(k); segs.delete(k), L.push(s.p), (k = s.next) }
    if (L.length > 4) loops.push(L)
  }
  return loops
}
const area = L => { let a = 0; for (let i = 0; i < L.length; i++) { const [x0, z0] = L[i], [x1, z1] = L[(i + 1) % L.length]; a += x0 * z1 - x1 * z0 } return a / 2 }
const inside = ([x, z], L) => { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const [xi, zi] = L[i], [xj, zj] = L[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c } return c }

go('contour', ({ scene, camera, renderer, composer }) => {
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFSoftShadowMap)
  dimStage(scene, 0.08, 0.03)
  const moon = new THREE.DirectionalLight(0xb4c0ff, 0.75); moon.position.set(-11, 7, 4), (moon.castShadow = true), moon.shadow.mapSize.set(4096, 4096)
  Object.assign(moon.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }), (moon.shadow.bias = -0.0003), (moon.shadow.normalBias = 0.015)
  scene.add(moon, moon.target), scene.add(new THREE.HemisphereLight(0x5060a0, 0x100c14, 0.14))
  const MODEL = new THREE.Group(); scene.add(MODEL)

  const cardA = PM(0xecf0f6, { bump: 0.8 }), cardB = PM(0xe0e5ee, { bump: 0.8 }), sideM = PM(0xb8bdcc, { bump: 0.5 }), forest = PM(0x1f4038, { side: THREE.DoubleSide }), white = PM(0xf6f6f2), coreL = PM(0xd8d6d0)
  const ice = new THREE.MeshStandardMaterial({ color: 0x7e96bc, map: fibre(), bumpMap: fibre(), bumpScale: 0.3, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 })

  // ---- the sheets
  const top = Math.max(...HG)
  for (let k = 0; k * DH < top; k++) {
    const loops = contour(k * DH + 1e-4).filter(L => Math.abs(area(L)) > 0.015)
    const outs = loops.filter(L => area(L) > 0), holes = loops.filter(L => area(L) < 0)
    for (const O of outs) {
      const hs = holes.filter(H => inside(H[0], O)).map(H => tornPts(H.map(([x, z]) => [x, -z]), { step: 0.2, amp: 0.004, fray: 0.002, seed: k * 7 }))
      const s = new THREE.Shape(tornPts(O.map(([x, z]) => [x, -z]), { step: 0.2, amp: 0.005, fray: 0.002, seed: k * 3 })); hs.forEach(h => s.holes.push(new THREE.Path(h)))
      const g = new THREE.ExtrudeGeometry(s, { depth: DH * 0.96, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2).translate(0, k * DH, 0)
      const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5)) n.setXYZ(i, 0, 1, 0)
      const m = new THREE.Mesh(wuv(g, 0.9), [k % 2 ? cardA : cardB, sideM]); m.castShadow = m.receiveShadow = true, MODEL.add(m)
    }
  }
  // a plywood base and the turntable under it
  const ply = PM(0x6a5440, { bump: 0.5 }), dark = PM(0x16121a), tableM = PM(0x2e2018, { bump: 0.6 })
  const base = new THREE.Mesh(wuv(new THREE.BoxGeometry(X1 - X0 + 0.5, 0.25, Z1 - Z0 + 0.5).translate(0, -0.125, 0)), ply); base.receiveShadow = base.castShadow = true, MODEL.add(base)
  const tt = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.2, 0.3, 48).translate(0, -0.4, 0), dark); tt.receiveShadow = true, scene.add(tt)
  const table = new THREE.Mesh(wuv(new THREE.BoxGeometry(40, 1, 30).translate(0, -1.05, 0)), tableM); table.receiveShadow = true, scene.add(table)

  // the river: a tissue strip in its groove
  {
    const L = [], R = []
    for (let x = X0 + 0.1; x <= X1 - 0.1; x += 0.08) { const z = riverZ(x), w = 0.17 + 0.04 * Math.sin(x * 2.3); L.push([x, -(z - w)]), R.push([x, -(z + w)]) }
    const g = new THREE.ShapeGeometry(torn([...L, ...R.reverse()], { amp: 0.02, fray: 0.006 })).rotateX(-Math.PI / 2).translate(0, DH + 0.004, 0)
    const m = new THREE.Mesh(wuv(g), ice); m.receiveShadow = true, MODEL.add(m)
  }
  // paper pines slotted into the slopes: two crossed cards, one instanced mesh
  {
    const s = torn(pine(1, 0.42, 4, 3), { amp: 0.008, fray: 0.003 }), a = new THREE.ShapeGeometry(s), b = a.clone().rotateY(Math.PI / 2)
    const g = wuv(mergeGeometries([a, b]).toNonIndexed(), 2); g.computeVertexNormals()
    seed(31); const T = []
    for (let i = 0; i < 9000 && T.length < 520; i++) {
      const x = rr(X0 + 0.3, X1 - 0.3), z = rr(Z0 + 0.3, Z1 - 0.3), h = Hf(x, z)
      if (h < 0.55 || h > 3.6 || fbm2(x * 0.8 + 9, z * 0.8) < 0.5 || vill(x, z) > 0.05 || Math.abs(z - riverZ(x)) < 0.5) continue
      T.push([x, z, rr(0.16, 0.34)])
    }
    const im = new THREE.InstancedMesh(g, forest, T.length), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion()
    T.forEach(([x, z, sc], i) => im.setMatrixAt(i, M4.compose(V(x, surf(x, z) - 0.01, z), Q.setFromAxisAngle(V(0, 1, 0), hash(i) * TAU), V(sc, sc, sc))))
    im.castShadow = im.receiveShadow = true, MODEL.add(im)
  }
  // the village: folded paper houses, asleep (windows cut, dark)
  {
    const wm = [PM(0x6e5e5a), PM(0x5a6478), PM(0x7a6c58)], roof = PM(0x2e2a34)
    seed(61)
    for (const [x, z, ry, w, d, h] of [[-3.9, 3.3, 0.2, 0.42, 0.3, 0.28], [-3.3, 3.85, -0.1, 0.36, 0.28, 0.25], [-2.7, 3.3, 0.05, 0.4, 0.34, 0.3], [-1.6, 3.35, -0.2, 0.38, 0.3, 0.26], [-1.1, 3.9, 0.15, 0.42, 0.32, 0.28], [-3.9, 4.0, 0.3, 0.34, 0.28, 0.24], [-1.7, 4.05, 0, 0.3, 0.26, 0.22]]) {
      const G = new THREE.Group(), y0 = surf(x, z), rh = h * 0.6, col = wm[Math.floor(rr(3))]
      const body = new THREE.Mesh(wuv(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0)), col), rf = new THREE.Mesh(wuv(new THREE.CylinderGeometry(0.001, 1, 1, 3, 1).rotateX(Math.PI / 2).rotateZ(Math.PI).scale(w / 1.6 + 0.03, rh, d / 1.0 + 0.05).translate(0, h + rh / 2 - 0.0, 0)), white)
      G.add(body, rf)
      for (const u of [-w / 4, w / 4]) { const wn = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.065), dark); wn.position.set(u, h * 0.5, d / 2 + 0.002), G.add(wn) }
      G.position.set(x, y0, z), (G.rotation.y = ry), G.traverse(c => c.isMesh && (c.castShadow = c.receiveShadow = true)), MODEL.add(G)
    }
    const ch = new THREE.Group(), y0 = surf(-2.2, 3.9)
    ch.add(new THREE.Mesh(wuv(new THREE.BoxGeometry(0.16, 0.6, 0.16).translate(0, 0.3, 0)), wm[0]), new THREE.Mesh(wuv(new THREE.ConeGeometry(0.13, 0.32, 4).rotateY(Math.PI / 4).translate(0, 0.76, 0)), white))
    ch.position.set(-2.25, y0, 4.05), ch.traverse(c => c.isMesh && (c.castShadow = c.receiveShadow = true)), MODEL.add(ch)
  }

  // ---- the procession's path: down the switchbacks, over the ice, into the square; then hauled up the thread
  const WP = [[1.5, -3.1], [-1.6, -2.5], [1.9, -1.75], [-1.2, -1.0], [1.4, -0.25], [-0.4, 0.55], [-0.9, 1.3], [-1.3, 2.1], [-1.7, 2.8], [-2.25, 3.45]]
  const walk = new THREE.CatmullRomCurve3(WP.map(([x, z]) => V(x, 0, z)), false, 'centripetal').getSpacedPoints(700).map(p => V(p.x, surf(p.x, p.z), p.z))
  const PA = V(-2.25, surf(-2.25, 3.45) + 1.1, 3.45), PB = V(1.5, surf(1.5, -3.1) + 0.9, -3.1)
  const rope = []; for (let k = 1; k <= 160; k++) { const u = k / 160, p = PA.clone().lerp(PB, u); p.y -= 0.55 * Math.sin(Math.PI * u); rope.push(p) }
  const PATH = [...walk, ...rope.map(p => p.clone().setY(p.y - 0.34))], CUM = [0]
  for (let i = 1; i < PATH.length; i++) CUM.push(CUM[i - 1] + PATH[i].distanceTo(PATH[i - 1]) * (i > walk.length ? 0.55 : 1))   // they go up the thread faster
  const TOT = CUM[CUM.length - 1] + PATH[0].distanceTo(PATH[PATH.length - 1]) * 0.55
  const along = s => { const d = (((s % 1) + 1) % 1) * TOT; let lo = 0, hi = CUM.length - 1; if (d >= CUM[hi]) return { p: PATH[hi].clone().lerp(PATH[0], (d - CUM[hi]) / (TOT - CUM[hi])), i: hi, up: true }; while (hi - lo > 1) { const m = (lo + hi) >> 1; CUM[m] <= d ? (lo = m) : (hi = m) } return { p: PATH[lo].clone().lerp(PATH[hi], (d - CUM[lo]) / (CUM[hi] - CUM[lo])), i: lo, up: lo >= walk.length - 1 } }
  // the rig: two poles with pins, the thread between them
  {
    const steel = new THREE.MeshStandardMaterial({ color: 0x8a8e98, roughness: 0.35, metalness: 0.8 })
    for (const P of [PA, PB]) { const y0 = surf(P.x, P.z), m = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, P.y - y0 + 0.08, 6).translate(0, (P.y - y0 + 0.08) / 2, 0), steel); m.position.set(P.x, y0, P.z), (m.castShadow = true), MODEL.add(m); const hd = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), PM(0xb03028)); hd.position.set(P.x, P.y + 0.08, P.z), MODEL.add(hd) }
    MODEL.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([PA, ...rope]), new THREE.LineBasicMaterial({ color: 0x9ca2b4, transparent: true, opacity: 0.3 })))
  }
  // the torchbearers: cut-paper figures in profile, a torch held up, a tissue flame and its light
  const figS = torn([[-0.03, 0], [-0.012, 0], [0, 0.07], [0.012, 0], [0.03, 0], [0.035, 0.13], [0.045, 0.17], [0.03, 0.2], [0.02, 0.235], [-0.005, 0.245], [-0.025, 0.225], [-0.03, 0.19], [-0.045, 0.15], [-0.04, 0.12]], { amp: 0.002, fray: 0.001, step: 0.015 })
  const flameS = torn([[0, 0], [0.025, 0.02], [0.018, 0.05], [0, 0.085], [-0.018, 0.05], [-0.025, 0.02]], { amp: 0.003, fray: 0.001, step: 0.01 })
  const cloak = [PM(0x2a2a3c), PM(0x3a2a2c), PM(0x26323a)], stick = PM(0x5a4030)
  const FIG = []
  for (let i = 0; i < N; i++) {
    const G = new THREE.Group(), body = card(figS, cloak[i % 3], coreL, 0.012), sc = 1.25
    body.scale.setScalar(sc), body.position.z = 0.006, G.add(body)
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.16, 0.008).translate(0.05, 0.25, 0), stick); G.add(st)
    const fm = TM(0xffa040, 2.2), fl = new THREE.Mesh(new THREE.ShapeGeometry(flameS), fm); fl.position.set(0.05, 0.33, 0), G.add(fl)
    const L = new THREE.PointLight(0xff9a40, 0.22, 2.2, 1.7); L.position.set(0.05, 0.37, 0), G.add(L)
    G.traverse(c => c.isMesh && c !== fl && (c.castShadow = true)), MODEL.add(G), FIG.push({ G, fl, fm, L })
  }

  // ---- snow on threads, from far above
  seed(123); const TL = []
  for (let i = 0; i < 180; i++) { const x = rr(-6.5, 6.5), z = rr(-4.5, 5.5), lo = (x > X0 && x < X1 && z > Z0 && z < Z1 ? Hf(x, z) : 0) + 0.7; TL.push({ x, y: 16, z, L: 16 - rr(lo, Math.max(lo + 0.5, 6.5)), r: rr(0.025, 0.055), A: 0.006 + 0.01 * hash(i * 1.3) }) }
  const TH = threads(scene, TL, PM(0xf8f8f6, { side: THREE.DoubleSide, bump: 0.5 }))

  const cam = rig([
    { p: [0.2, 19.5, 3.2], l: [0, 0, 0.2], w: 1.2, hold: 0.35 },
    { p: [6.4, 0.9, 6.2], l: [0, 1.2, -0.6], w: 1.0 },
    { p: [-3.4, 2.6, 2.9], l: [0, 1.9, -1.4], w: 1.0 },
    { p: [-1.2, 1.4, 6.6], l: [-2.2, 0.7, 3.2], w: 0.8 },
    { p: [-9, 7, 9], l: [0, 1, 0], w: 1.0 },
  ], { mouse: 0.5 })
  const bok = dof(composer, scene, camera, { aperture: 0.005, maxblur: 0.009 })

  // ---- input: drag turns the turntable; a click breathes
  let rot = 0, rotV = 0, drag = null
  const ray = new THREE.Raycaster()
  renderer.domElement.addEventListener('pointerdown', e => { drag = { x: e.clientX, r: rot, moved: false } })
  addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 4) drag.moved = true; rot = drag.r + dx * 0.006 })
  addEventListener('pointerup', () => { if (drag && !drag.moved && pointer.active) { ray.setFromCamera(pointer, camera); TH.puff(ray.ray.at(8, V()), ray.ray.direction, 2.4); gust = 1 } drag = null })
  let gust = 0, lastT = 0
  const Q = new THREE.Quaternion(), D2 = V()
  return t => {
    const ts = stop(t), p = (ts / LOOP) % 1, fi = frameOf(t, LOOP), dt = Math.max(0, ts - lastT); lastT = ts
    MODEL.rotation.y = rot, (tt.rotation.y = rot)
    const r = cam(camera, p)
    bok.uniforms.focus.value = r.dist
    TH.update(p, fi)
    gust = Math.max(0, gust - dt * 0.8)
    FIG.forEach((f, i) => {
      const s = p + i / N, a = along(s), b = along(s + 0.002)
      D2.subVectors(b.p, a.p)
      const step = (fi + i) % 2 ? 0.012 : 0
      f.G.position.copy(a.p), (f.G.position.y += a.up ? 0 : step)
      f.G.rotation.set(0, Math.atan2(-D2.z, D2.x), a.up ? 0.25 * Math.sin(TAU * p * 6 + i) : 0)
      if (a.up) f.G.rotation.z += 0.1 * Math.sin(fi * 0.9 + i)
      // the flame faces you; it gutters frame to frame and leans with a breath
      f.fl.quaternion.copy(f.G.getWorldQuaternion(Q).invert()).multiply(camera.quaternion)
      const fl = 0.85 + 0.3 * hash(fi * 13 + i * 7)
      f.fl.scale.set(1 + 0.15 * hash(fi * 5 + i), fl * (1 - 0.4 * gust), 1), f.fm.color.setHex(0xffa040).multiplyScalar(2.2 * fl), (f.L.intensity = 0.22 * fl * (1 - 0.3 * gust))
    })
  }
}, { loop: LOOP, eye: [0, 8, 12], fog: 0.006, bloom: 0.65, poster: 0.62, parallax: 0 })
