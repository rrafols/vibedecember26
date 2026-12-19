// a · icefall: a frozen waterfall hanging down the back of a gorge at night, fifteen metres of blue ice in pillars and
// curtains, a fringe of icicles along the lip, the plunge pool frozen under it. Three rope teams of five are on it, and the
// fifteen lights are their headlamps: each climber moves up the ice a step at a time (an axe, the other axe, kick, kick),
// roped to the next; at the top they walk along the lip, abseil the rock beside the ice in long bounding drops, and walk
// back along the foot of the gorge to start again, so the line of lamps never ends. The beams show in the falling snow;
// now and then spindrift pours over the lip and down the ice. Rock: a U-shaped amphitheatre with ledges, strata and
// snow on everything that faces up; a snowy plateau with pines on top; the moon.
// Click the ice: a chunk breaks off and falls.
import { go, THREE, C, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm1, fbm2, ridged, M, bag, rig, snow, halo, sky, beam, paint } from './kit.js'

const N = 15, LOOP = 36

go('icefall', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFSoftShadowMap)
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.12)), (scene.environmentIntensity = 0.12)
  scene.fog = new THREE.FogExp2(0x060a14, 0.018)
  const moon = new THREE.DirectionalLight(0x9fb4ff, 0.55); moon.position.set(-14, 30, 18), moon.target.position.set(0, 6, 0), (moon.castShadow = true), moon.shadow.mapSize.set(2048, 2048)
  Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 20, bottom: -8, near: 5, far: 80 }), (moon.shadow.bias = -0.0004), (moon.shadow.normalBias = 0.03)
  scene.add(moon, moon.target, new THREE.HemisphereLight(0x6070a0, 0x101420, 0.25))
  sky(scene, { top: 0x01030a, horizon: 0x18203a, glow: 0x30406a, gdir: [-0.4, 0.5, 0.5], stars: 3000 })
  const mn = halo(0xdfe6ff, 9, 0.9); mn.position.set(-40, 70, -60), scene.add(mn); const md = new THREE.Mesh(new THREE.CircleGeometry(2.2, 40), new THREE.MeshBasicMaterial({ color: 0xeef2ff, fog: false })); md.position.copy(mn.position), md.lookAt(0, 0, 0), scene.add(md)

  // ---- the rock: one surface, z as a function of (x, y): a U of cliff round the back, ledges and strata, the top bending
  //      back to the plateau's edge
  const W = (x, y) => { const sd = Math.max(0, Math.abs(x) - 4.4); return -2 + sd * sd * 0.085 + sd * 0.55 + (ridged(x * 0.32 + 3, y * 0.3) - 0.5) * 1.7 + (fbm2(x * 1.4, y * 1.4) - 0.5) * 0.45 + 0.22 * Math.sin(y * 2.3 + 3 * fbm1(x * 0.25)) - Math.max(0, y - 14.2) ** 2 * 0.7 }
  const TOP = 15.2, iceT = x => 0.8 * smooth((3.7 - Math.abs(x)) / 1.2) * (0.75 + 0.25 * Math.cos(x * 1.3))
  const IZ = (x, y) => W(x, y) + iceT(x) * (0.7 + 0.3 * smooth(y / 2)) + 0.35 * smooth((1.2 - y) / 1.2) * smooth((3.4 - Math.abs(x)) / 1)   // the ice's front
  const rockM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })
  const rk = new THREE.Color(0x4a4650), rk2 = new THREE.Color(0x625c5c), sn = new THREE.Color(0x9aa4b8)
  {
    const nx = 220, ny = 140, g = new THREE.PlaneGeometry(32, 17.5, nx, ny), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) + 7.4; p.setXYZ(i, x, y, W(x, y)) }
    g.computeVertexNormals()
    paint(g, (c, x, y, z, nx, ny) => { const s = smooth((ny - 0.32) / 0.25) * (0.7 + 0.3 * fbm2(x * 3, y * 3)); c.copy(rk).lerp(rk2, fbm2(x * 0.7, y * 2.5)).lerp(sn, s) })
    const m = new THREE.Mesh(g, rockM); m.castShadow = m.receiveShadow = true, scene.add(m)
    // the plateau: snow back from the lip, a soft cornice along the edge
    const pg = new THREE.PlaneGeometry(32, 24, 160, 60), pp = pg.attributes.position
    for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), t = (pp.getY(i) + 12) / 24, z = W(x, 16.4) + 0.2 - (1 - t) * 24, y = 16.25 + 0.35 * fbm2(x * 0.4, z * 0.4) + 0.25 * Math.exp(-(1 - t) * 30) ; pp.setXYZ(i, x, y, z) }
    pg.computeVertexNormals(), paint(pg, c => c.copy(sn)); const pl = new THREE.Mesh(pg, rockM); pl.receiveShadow = true, scene.add(pl)
  }
  const GH = (x, z) => 0.3 * fbm2(x * 0.35, z * 0.35) + 0.55 * smooth((W(x, 0) + 2.6 - z) / 2.6) * (Math.abs(x) > 3.6 ? 1 : 0.2)   // the floor, drifted against the walls
  {
    const g = new THREE.PlaneGeometry(40, 34, 160, 130).rotateX(-Math.PI / 2).translate(0, 0, 13), p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, GH(p.getX(i), p.getZ(i)))
    g.computeVertexNormals(), paint(g, (c, x, y, z) => c.copy(sn).multiplyScalar(0.88 + 0.12 * fbm2(x * 2, z * 2)))
    const m = new THREE.Mesh(g, rockM); m.receiveShadow = true, scene.add(m)
  }

  // ---- the ice: sixty-odd pillars down the face, each a tube of changing radius that follows the rock, bulging, dripping,
  //      flaring into a frozen splash at the foot; icicles along the lip; the pool frozen below
  const iceM = new THREE.MeshPhysicalMaterial({ color: 0x6f9cc0, roughness: 0.42, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.35, emissive: 0x03101a, envMapIntensity: 0.3, vertexColors: true })
  const tube = (path, rad, nv = 48, nu = 12) => {
    const pos = [], idx = [], P = V(), T = V(), N = V(), B = V(), up = V(0, 0, 1)
    for (let j = 0; j <= nv; j++) { const v = j / nv; path(v, P); path(Math.min(1, v + 0.01), T); T.sub(path(Math.max(0, v - 0.01), V())).normalize(); N.crossVectors(T, up).normalize(); B.crossVectors(N, T).normalize(); const r = rad(v); for (let i = 0; i <= nu; i++) { const a = (i / nu) * TAU, k = r * (1 + 0.12 * Math.sin(a * 3 + j)); pos.push(P.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * k, P.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * k, P.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * k) } }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setIndex(idx), g.computeVertexNormals(); return g
  }
  const IB = bag(), tint = (g, k) => paint(g, (c, x, y, z, nx, ny) => c.setRGB(0.55 + 0.2 * k, 0.75 + 0.08 * k, 0.92).lerp(new THREE.Color(0xd4dcea), clamp(smooth((ny - 0.4) / 0.4) * 0.7 + smooth(fbm2(x * 2.2, y * 0.6) * 2 - 0.9) * 0.55)))
  seed(15)
  for (let i = 0; i < 120; i++) {
    const x0 = -3.4 + (6.8 * i) / 119 + rr(-0.04, 0.04), e = smooth((Math.abs(x0) - 2.3) / 1.1), top = TOP - 0.3 - rr(0.6) - e * rr(0.5, 5), bot = rr() < e * 0.85 ? rr(1.5, 8) * e : 0.05, ph = rr(TAU), r0 = (0.1 + rr(0.17)) * (1.1 - 0.3 * Math.abs(x0) / 3.4), dz = rr(-0.15, 0.25)
    const path = (v, P) => { const y = lerp(top, bot, v), x = x0 + 0.12 * Math.sin(v * 7 + ph) + 0.05 * Math.sin(v * 23 + ph); return P.set(x, y, W(x, y) + iceT(x) * 0.55 + dz) }
    const rad = v => r0 * (1 + 0.18 * Math.sin(v * 13 + ph) + 0.1 * Math.sin(v * 41 + ph * 2) + 0.35 * Math.max(0, Math.sin(v * 5 + ph)) ** 6) * (bot > 0.5 ? 1 - 0.9 * smooth((v - 0.7) / 0.3) : 1 + 1.4 * smooth((v - 0.86) / 0.14)) * smooth(v / 0.04 + 0.3)
    IB.add(tint(tube(path, rad, 64, 9), hash(i)), iceM)
  }
  for (let i = 0; i < 90; i++) { const x = rr(-4.4, 4.4), h = rr(0.3, Math.abs(x) < 3.4 ? 1.8 : 1), y = TOP + 0.6 - rr(0.6), z = W(x, y) + 0.3; IB.add(tint(new THREE.ConeGeometry(rr(0.04, 0.12), h, 7).rotateX(Math.PI).translate(0, -h / 2, 0), 0.5), iceM, M(x, y, z)) }
  for (let i = 0; i < 40; i++) { const x = rr(-6, 6), y = rr(3, 13), h = rr(0.2, 0.9); if (Math.abs(x) < 3.6) continue; IB.add(tint(new THREE.ConeGeometry(rr(0.03, 0.08), h, 6).rotateX(Math.PI).translate(0, -h / 2, 0), 0.3), iceM, M(x, y, W(x, y) + 0.12)) }
  const iceMeshes = IB.build(scene)
  { const g = new THREE.CircleGeometry(4.2, 64).rotateX(-Math.PI / 2); paint(g, (c, x, y, z) => c.setRGB(0.45, 0.62, 0.8).lerp(new THREE.Color(0xa8b4c8), smooth(fbm2(x * 1.5, z * 1.5) * 1.8 - 0.6))); const m = new THREE.Mesh(g, iceM); m.position.set(0, 0.08, 1.6), (m.receiveShadow = true), scene.add(m) }

  // boulders at the foot, snow on their tops; pines along the plateau, dark against the sky
  {
    const B = bag(), bm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), tm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
    seed(4)
    for (let i = 0; i < 26; i++) { const x = rr(-11, 11), z = rr(2, 15), r = rr(0.3, 1.1); if (Math.abs(x) < 4.5 && z < 6) continue; const g = new THREE.DodecahedronGeometry(r, 1), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) * (1 + 0.25 * hash(k + i)), p.getY(k) * 0.7, p.getZ(k) * (1 + 0.2 * hash(k * 3 + i))); g.computeVertexNormals(); paint(g, (c, x, y, z, nx, ny) => c.copy(rk2).lerp(sn, smooth((ny - 0.3) / 0.3))); B.add(g, bm, M(x, GH(x, z) + r * 0.3, z, 0, rr(TAU), 0)) }
    for (let i = 0; i < 110; i++) {
      const x = rr(-16, 16), t = rr(1.2, 20), z = W(x, 16.4) - t, h = rr(1.2, 3.2)
      for (let k = 0; k < 4; k++) { const g = new THREE.ConeGeometry(h * (0.34 - k * 0.07), h * 0.42, 9).translate(0, h * (0.28 + k * 0.2), 0); paint(g, (c, x, y, z, nx, ny) => c.setRGB(0.04, 0.07, 0.06).lerp(sn, smooth((ny - 0.55) / 0.3) * 0.8)); B.add(g, tm, M(x, 16.2, z)) }
    }
    B.build(scene)
  }

  // ---- the climbers: little figures (jacket, harness, helmet, pack), limbs on pivots; a headlamp each (a lens, a glow,
  //      a beam into the snow)
  const skin = new THREE.MeshStandardMaterial({ color: 0x6a5048, roughness: 0.8 }), dark = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.8 }), steel = new THREE.MeshStandardMaterial({ color: 0x9098a8, roughness: 0.35, metalness: 0.8 })
  const jackets = [0xc0392b, 0xe67e22, 0xf1c40f, 0x2e86c1, 0x16a085, 0x8e44ad, 0xd35400].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }))
  const lampM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe8f0ff).multiplyScalar(3) })
  const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z), (b.castShadow = true); return b }
  const limb = (len, w, m, x, y, z, tool) => { const g = new THREE.Group(); g.position.set(x, y, z); const b = box(w, len, w, m, 0, -len / 2, 0); g.add(b); if (tool) { const a = box(0.02, 0.32, 0.02, dark, 0, -len - 0.1, 0.03); const h = box(0.02, 0.03, 0.16, steel, 0, -len + 0.04, 0.09); g.add(a, h) } return g }
  const S = 0.62, climbers = []
  for (let i = 0; i < N; i++) {
    const G = new THREE.Group(), body = new THREE.Group(), jm = jackets[(i * 3 + (i / 5) | 0) % jackets.length]; G.add(body), G.scale.setScalar(S)
    body.add(box(0.34, 0.42, 0.22, jm, 0, 0.95, 0), box(0.36, 0.08, 0.24, dark, 0, 0.72, 0), box(0.26, 0.36, 0.14, jackets[(i + 2) % 7], 0, 0.98, -0.17))
    const head = new THREE.Group(); head.position.set(0, 1.28, 0); body.add(head)
    head.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), skin)); const helm = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 8, 0, TAU, 0, Math.PI / 1.9), jackets[(i + 4) % 7]); helm.position.y = 0.02, head.add(helm)
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.035, 12), lampM); lens.position.set(0, 0.06, 0.122), head.add(lens)
    const hl = halo(0xdce6ff, 0.9, 0.9); hl.position.set(0, 0.06, 0.16), head.add(hl)
    const bm = beam(5.5, 0.03, 1.1, 0xbfd0ff, 0.2); bm.position.set(0, 0.06, 0.14), head.add(bm)
    const arms = [-1, 1].map(s => limb(0.5, 0.09, jm, s * 0.21, 1.12, 0, true)), legs = [-1, 1].map(s => limb(0.62, 0.11, dark, s * 0.09, 0.7, 0))
    arms.forEach(a => body.add(a)), legs.forEach(l => body.add(l))
    G.traverse(c => c.isMesh && c.material !== lampM && !c.material.blending && (c.castShadow = true)), scene.add(G)
    climbers.push({ G, body, head, arms, legs, team: (i / 5) | 0, k: i % 5 })
  }
  const TEAMS = [{ xr: -2.3, xa: -4.7 }, { xr: 0.15, xa: 4.5 }, { xr: 2.45, xa: 5.9 }]
  // one climber's whole round, s ∈ [0, 1): walk to the ice, climb it a move at a time, along the lip, abseil, walk back
  const PH = [['in', 0.07], ['climb', 0.56], ['top', 0.07], ['rap', 0.1], ['back', 0.2]], P0 = V(), P1 = V()
  const where = (tm, s, out) => {
    let a = 0, ph = 'in', u = 0; for (const [n, d] of PH) { if (s < a + d) { ph = n, (u = (s - a) / d); break } a += d }
    const { xr, xa } = TEAMS[tm], cx = y => xr + 0.28 * Math.sin(y * 0.8 + tm * 2)
    if (ph === 'in') { const x = lerp(xr + 1.4, cx(0.3), u), z = lerp(4.2, IZ(cx(0.3), 0.3) + 0.35, smooth(u)); out.set(x, GH(x, z), z), (out.face = Math.atan2(cx(0.3) - xr - 1.4, IZ(cx(0.3), 0.3) - 4.2)), (out.mode = 'walk'), (out.m = u * 6) }
    else if (ph === 'climb') { const n = 22, f = u * n, k = Math.floor(f), w = f - k, step = (k + smooth(clamp((w - 0.45) / 0.55))) / n, y = lerp(0.3, TOP - 0.2, step), x = cx(y); out.set(x, y, IZ(x, y) + 0.3), (out.face = Math.PI), (out.mode = 'climb'), (out.m = k + w), (out.mv = w) }
    else if (ph === 'top') { const x = lerp(cx(TOP), xa, smooth(u)), z = W(x, 16.4) - 0.9; out.set(x, 16.25 + 0.05, z), (out.face = Math.sign(xa - xr) * Math.PI / 2), (out.mode = 'walk'), (out.m = u * 8) }
    else if (ph === 'rap') { const e = smooth(u), y = lerp(16.2, 0.1, e), bounce = Math.abs(Math.sin(u * Math.PI * 7)) * 0.45 * (1 - e * 0.6); out.set(xa, y, W(xa, Math.max(0, y)) + 0.35 + bounce), (out.face = Math.PI), (out.mode = 'rap'), (out.m = u * 7) }
    else { const t = smooth(u), x = lerp(xa, xr + 1.4, t), z = lerp(W(xa, 0) + 0.6, 4.2, smooth(u * 2)) ; out.set(x, GH(x, z), z), (out.face = Math.atan2(xr + 1.4 - xa, 0.0001)), (out.mode = 'walk'), (out.m = u * 14) }
    return out
  }
  const ropes = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(30 * 14 * 6), 3)), new THREE.LineBasicMaterial({ color: 0xc04060 }))
  ropes.frustumCulled = false, scene.add(ropes)
  const teamL = TEAMS.map(() => { const L = new THREE.PointLight(0xd8e4ff, 1.4, 6, 1.8); scene.add(L); return L })

  // ---- spindrift: powder pouring over the lip and down the ice, three times a loop
  const NS = 1600, sp = new Float32Array(NS * 3), sd2 = []; seed(77); for (let i = 0; i < NS; i++) sd2.push([rr(-3.6, 3.6), rr(), rr(), rr()])
  const spg = new THREE.BufferGeometry(); spg.setAttribute('position', new THREE.BufferAttribute(sp, 3))
  const spin = new THREE.Points(spg, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 0.09, transparent: true, opacity: 0.55, depthWrite: false })); spin.frustumCulled = false, scene.add(spin)
  snow(scene, { n: 6000, box: [-14, 14, -0.5, 22, -4, 22], size: 0.035, falls: 3, alpha: 0.6 })

  // ---- clicking the ice breaks a chunk off
  const shards = Array.from({ length: 24 }, () => { const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.12 + Math.random() * 0.1, 0), iceM); m.visible = false, (m.castShadow = true), scene.add(m); return { m, v: V(), w: V(), t: 0, on: false } })
  const ray = new THREE.Raycaster()
  renderer.domElement.addEventListener('pointerdown', () => {
    if (!pointer.active) return
    ray.setFromCamera(pointer, camera); const hit = ray.intersectObjects(iceMeshes)[0]; if (!hit) return
    let n = 0; for (const s of shards) if (!s.on && n < 8) { n++; s.on = true, (s.t = 0), s.m.position.copy(hit.point).add(V(rr(-0.2, 0.2), rr(-0.2, 0.2), 0.15)), s.v.set(rr(-0.6, 0.6), rr(0, 0.8), rr(0.4, 1.4)), s.w.set(rr(-6, 6), rr(-6, 6), rr(-6, 6)), (s.m.visible = true), s.m.scale.setScalar(rr(0.6, 1.6)) }
  })

  const cam = rig([
    { p: [0, 2.2, 24], l: [0, 7.5, -1], w: 1.0, hold: 0.3 },
    { p: [5.5, 1.1, 9.5], l: [0.5, 6, -1], w: 1.0 },
    { p: [3.8, 6.5, 6.2], l: [0, 8, -1.2], w: 1.1, hold: 0.25 },
    { p: [-2.5, 12, 6.5], l: [0.3, 9.5, -1.4], w: 1.0 },
    { p: [0.5, 21, 7], l: [0, 9, -1], w: 1.2, hold: 0.3 },
    { p: [-9, 10, 16], l: [0, 6, -1], w: 1.0 },
  ], { mouse: 0.5, follow: 0.06 })

  const pos = new THREE.Vector3(), tmp = new THREE.Vector3(), Q = new THREE.Quaternion()
  let lastT = 0
  return (t, p) => {
    const dt = Math.min(0.05, Math.max(0, t - lastT)); lastT = t
    cam(camera, p)
    // the climbers
    const heads = []
    climbers.forEach((c, i) => {
      const s = (((p + c.team / 3 - c.k * 0.062) % 1) + 1) % 1; where(c.team, s, pos)
      c.G.position.copy(pos), (c.G.rotation.y = pos.face)
      const m = pos.m, sw = Math.sin(m * Math.PI), al = c.arms, lg = c.legs
      c.body.rotation.x = 0, (c.body.position.set(0, 0, 0)), (c.head.rotation.x = 0)
      if (pos.mode === 'walk') { al[0].rotation.x = 0.5 * sw, (al[1].rotation.x = -0.5 * sw), (lg[0].rotation.x = -0.6 * sw), (lg[1].rotation.x = 0.6 * sw), (c.body.rotation.x = 0.12), (c.head.rotation.x = 0.25) }
      else if (pos.mode === 'climb') {
        const odd = Math.floor(m) % 2, w = pos.mv, reach = smooth(clamp((w - 0.1) / 0.35)) * (1 - smooth(clamp((w - 0.6) / 0.3)))
        al[odd].rotation.x = Math.PI - 0.4 - 0.5 * reach, (al[1 - odd].rotation.x = Math.PI - 0.7), (lg[odd].rotation.x = -0.5 * (1 - reach) - 0.2), (lg[1 - odd].rotation.x = -0.9 * reach)
        c.body.rotation.x = -0.18, (c.head.rotation.x = -0.55 - 0.2 * reach)
      } else { al[0].rotation.x = 0.9, (al[1].rotation.x = 0.4), (lg[0].rotation.x = lg[1].rotation.x = -1.2), (c.body.rotation.x = 0.55), (c.head.rotation.x = -0.4) }
      c.G.updateMatrixWorld(), heads.push(c.head.getWorldPosition(V()))
    })
    // the ropes: a sagging line between each climber and the next in the team, and the abseil ropes from their anchors
    const rp = ropes.geometry.attributes.position; let q = 0
    const seg = (a, b, sag) => { for (let k = 0; k < 14; k++) { const u0 = k / 14, u1 = (k + 1) / 14; for (const u of [u0, u1]) { tmp.lerpVectors(a, b, u), (tmp.y -= sag * 4 * u * (1 - u)), rp.setXYZ(q++, tmp.x, tmp.y, tmp.z) } } }
    climbers.forEach((c, i) => {
      const a = c.G.position.clone().setY(c.G.position.y + 0.45)
      if (c.k < 4) { const n = climbers[i + 1], b = n.G.position.clone().setY(n.G.position.y + 0.45); if (a.distanceTo(b) < 4.5) seg(a, b, 0.25 + 0.1 * a.distanceTo(b)) }
      const s = (((p + c.team / 3 - c.k * 0.062) % 1) + 1) % 1
      if (s > 0.7 && s < 0.8) { const xa = TEAMS[c.team].xa; seg(V(xa, 16.3, W(xa, 16.3) + 0.2), a, 0.02); seg(a, V(xa + 0.2, 0.05, W(xa, 0) + 0.7), 0.05) }
    })
    for (; q < rp.count; q++) rp.setXYZ(q, 0, -50, 0)
    rp.needsUpdate = true
    TEAMS.forEach((_, k) => { const h = heads.slice(k * 5, k * 5 + 5), c = h.reduce((a, b) => a.add(b), V()).divideScalar(5); teamL[k].position.copy(c).add(V(0, 0, 0.8)) })
    // spindrift
    const spt = sp
    sd2.forEach(([x0, d, s0, s1], i) => { let best = 1e9; for (const t0 of [0.08, 0.41, 0.74]) { const a = (p - t0 - d * 0.04 + 1) % 1; if (a < best) best = a } const tau = best * LOOP; if (tau > 6) return void spt.set([0, -50, 0], i * 3); const fall = Math.min(TOP, 0.5 * 4 * tau * tau * (0.6 + s0 * 0.6)), y = TOP + 0.6 - fall, x = x0 + Math.sin(tau * 3 + s1 * 6) * 0.15; spt.set([x, y, IZ(x, Math.max(0, y)) + 0.25 + tau * 0.5 * s1 + (y < 0.5 ? tau : 0)], i * 3) })
    spg.attributes.position.needsUpdate = true
    // shards
    for (const s of shards) if (s.on) { s.t += dt; s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt, (s.m.rotation.y += s.w.y * dt); const g = GH(s.m.position.x, s.m.position.z) + 0.05; if (s.m.position.y < g) { s.m.position.y = g; s.v.multiplyScalar(0.35), (s.v.y = Math.abs(s.v.y) * 0.4), s.w.multiplyScalar(0.5) } if (s.t > 5) (s.on = false), (s.m.visible = false) }
  }
}, { loop: LOOP, eye: [0, 3, 24], fog: 0.018, bloom: 0.5, poster: 0.05, parallax: 0 })
