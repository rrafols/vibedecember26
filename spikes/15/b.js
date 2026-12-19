// b · glasshouse: a Victorian palm house on a snowy lawn at night, warm inside. Curvilinear: a tall centre in two tiers
// (a curved aisle roof, a clerestory, a curved upper roof) with two lower wings, each ended in a rounded apse; white cast-iron
// ribs, purlins, panes misted with condensation, snow lying on the gentler slopes of the glass. Inside, a jungle grown
// procedurally: palms (ringed trunks, arching fronds of leaflets), tree ferns, bananas with torn paddle leaves, citrus in
// tubs with their oranges, and a round pool of giant water lilies under the dome; a gallery runs round inside the
// clerestory, reached by an iron spiral stair. Fifteen glass lanterns hang from the ribs: they are the lights, and the
// warm air keeps them turning. Outside: snow falling, hedges and conifers, paths swept to the door.
// Click a lantern: it swings.
import { go, THREE, C, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm1, fbm2, M, bag, rig, snow, halo, sky, paint } from './kit.js'

const N = 15, LOOP = 40

go('glasshouse', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFSoftShadowMap)
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.1)), (scene.environmentIntensity = 0.15)
  scene.fog = new THREE.FogExp2(0x070912, 0.02)
  const moon = new THREE.DirectionalLight(0xa8b8ff, 0.45); moon.position.set(12, 24, 14), (moon.castShadow = true), moon.shadow.mapSize.set(2048, 2048)
  Object.assign(moon.shadow.camera, { left: -20, right: 20, top: 16, bottom: -16, near: 4, far: 70 }), (moon.shadow.bias = -0.0004), (moon.shadow.normalBias = 0.03)
  scene.add(moon, new THREE.HemisphereLight(0x5a6890, 0x14100c, 0.2))
  sky(scene, { top: 0x02030a, horizon: 0x161c34, glow: 0x24304e, gdir: [0.6, 0.3, -0.7] })

  // ---- the house's shape: three capsules (a straight middle and two rounded ends), each with a profile r(t), y(t) from the
  //      foot of the wall (t 0) to the ridge (t 1)
  const ell = (r0, y0, r1, y1, u) => [r1 + (r0 - r1) * Math.cos(u * Math.PI / 2), y0 + (y1 - y0) * Math.sin(u * Math.PI / 2)]
  const CEN = { cx: 0, L: 3.6, R: 4.4, prof: t => t < 0.18 ? [4.4, (t / 0.18) * 2.2] : t < 0.42 ? ell(4.4, 2.2, 2.7, 3.7, (t - 0.18) / 0.24) : t < 0.55 ? [2.7, 3.7 + ((t - 0.42) / 0.13) * 1.1] : ell(2.7, 4.8, 0, 7.6, (t - 0.55) / 0.45) }
  const WL = s => ({ cx: s * 9.4, L: 3.6, R: 3.3, prof: t => t < 0.3 ? [3.3, (t / 0.3) * 2.1] : ell(3.3, 2.1, 0, 4.7, (t - 0.3) / 0.7) })
  const CAPS = [CEN, WL(-1), WL(1)]
  // a point on a capsule: s runs once round the stadium (side, end, side, end), t up the profile
  const onCap = (c, s, t, o = V()) => {
    const [r, y] = c.prof(t), Ls = 2 * c.L, Lc = Math.PI * r, P = 2 * Ls + 2 * Lc, a = (((s % 1) + 1) % 1) * P
    if (a < Ls) return o.set(c.cx - c.L + a, y, r)
    if (a < Ls + Lc) { const q = -Math.PI / 2 + ((a - Ls) / Lc) * Math.PI; return o.set(c.cx + c.L + Math.cos(q) * r, y, -Math.sin(q) * r) }
    if (a < 2 * Ls + Lc) return o.set(c.cx + c.L - (a - Ls - Lc), y, -r)
    const q = Math.PI / 2 + ((a - 2 * Ls - Lc) / Lc) * Math.PI; return o.set(c.cx - c.L + Math.cos(q) * r, y, -Math.sin(q) * r)
  }
  // is a point inside a capsule's volume?
  const inside = (c, p, pad = 0) => { const dx = Math.max(0, Math.abs(p.x - c.cx) - c.L), d = Math.hypot(dx, p.z); let lo = 0, hi = 1; for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; (c.prof(m)[1] < p.y ? (lo = m) : (hi = m)) } const [r, y] = c.prof(lo); return p.y < c.prof(1)[1] - pad && d < r - pad && p.y > 0 }
  const others = c => CAPS.filter(o => o !== c)

  // ---- glass, with snow on its gentler slopes; the plinth; the iron (white-painted ribs and purlins)
  const glassM = new THREE.MeshPhysicalMaterial({ color: 0xbcd6e0, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0.5, clearcoat: 0.6 })
  const snowM = new THREE.MeshStandardMaterial({ color: 0x8e98ac, roughness: 0.95 }), ironM = new THREE.MeshStandardMaterial({ color: 0x8a8a84, roughness: 0.5, metalness: 0.35 })
  const stoneM = new THREE.MeshStandardMaterial({ color: 0x6a6258, roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x222018, roughness: 0.9 })
  const SB = bag(), GB = [], SNW = [], P0 = V(), P1 = V(), P2 = V(), P3 = V(), Cn = V()
  for (const c of CAPS) {
    const ns = 220, nt = 60, pos = [], spos = []
    for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) {
      onCap(c, i / ns, j / nt, P0), onCap(c, (i + 1) / ns, j / nt, P1), onCap(c, (i + 1) / ns, (j + 1) / nt, P2), onCap(c, i / ns, (j + 1) / nt, P3)
      Cn.copy(P0).add(P1).add(P2).add(P3).multiplyScalar(0.25); if (others(c).some(o => inside(o, Cn, -0.02))) continue
      pos.push(...P0.toArray(), ...P1.toArray(), ...P2.toArray(), ...P0.toArray(), ...P2.toArray(), ...P3.toArray())
      const e1 = P1.clone().sub(P0), e2 = P3.clone().sub(P0), n = e2.cross(e1).normalize(); if (n.y < 0) n.negate()
      if (n.y > 0.8 + 0.3 * (fbm2(Cn.x * 1.7, Cn.z * 1.7) - 0.5)) { const o = n.clone().multiplyScalar(0.04); for (const q of [P0, P1, P2, P0, P2, P3]) spos.push(q.x + o.x, q.y + o.y, q.z + o.z) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.computeVertexNormals(); GB.push(g)
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(spos, 3)), sg.computeVertexNormals(); SNW.push(sg)
    // ribs: across the straight part every half metre and radiating round each end; purlins round at several heights
    const rib = pts => { const k = pts.filter(p => !others(c).some(o => inside(o, p, 0.05))); if (k.length > 3) SB.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(k), k.length * 2, 0.035, 5), ironM) }
    const Ls = 2 * c.L, r0 = c.prof(0)[0], Lc = Math.PI * r0, P = 2 * Ls + 2 * Lc
    for (let x = -c.L; x <= c.L + 1e-6; x += 0.55) { const pts = []; for (let j = 0; j <= 40; j++) { const [r, y] = c.prof(j / 40); pts.push(V(c.cx + x, y, r)) } for (let j = 39; j >= 0; j--) { const [r, y] = c.prof(j / 40); pts.push(V(c.cx + x, y, -r)) } rib(pts) }
    for (const s of [-1, 1]) for (let k = 1; k < 12; k++) { const q = -Math.PI / 2 + (k / 12) * Math.PI, pts = []; for (let j = 0; j <= 40; j++) { const [r, y] = c.prof(j / 40); pts.push(V(c.cx + s * (c.L + Math.cos(q) * r), y, Math.sin(q) * r)) } rib(pts) }
    for (const t of [0.02, 0.12, 0.2, 0.3, 0.42, 0.5, 0.62, 0.74, 0.86]) { if (c !== CEN && t > 0.9) continue; const pts = []; for (let i = 0; i <= 120; i++) pts.push(onCap(c, i / 120, c === CEN ? t : Math.min(0.92, t * 1.05))); rib(pts) }
    // the plinth: a low wall of dressed stone round the foot
    for (let i = 0; i < 90; i++) { onCap(c, i / 90, 0, P0), onCap(c, (i + 1) / 90, 0, P1); const m = P0.clone().add(P1).multiplyScalar(0.5); if (others(c).some(o => inside(o, m.clone().setY(0.3), 0.1))) continue; const l = P0.distanceTo(P1); SB.add(new THREE.BoxGeometry(l + 0.03, 0.5, 0.3), stoneM, M(m.x, 0.25, m.z, 0, -Math.atan2(P1.z - P0.z, P1.x - P0.x))); SB.add(new THREE.BoxGeometry(l + 0.03, 0.06, 0.36), snowM, M(m.x, 0.53, m.z, 0, -Math.atan2(P1.z - P0.z, P1.x - P0.x))) }
  }
  const glassMeshes = GB.map(g => { const m = new THREE.Mesh(g, glassM); m.renderOrder = 2, scene.add(m); return m })
  SNW.forEach(g => { const m = new THREE.Mesh(g, snowM); m.castShadow = m.receiveShadow = true, scene.add(m) })
  // the doors: a little porch of iron and glass in the middle of the front
  { const z = CEN.R; SB.add(new THREE.BoxGeometry(1.6, 2.4, 0.08), dark, M(0, 1.2, z + 0.02)); for (const x of [-0.85, 0.85]) SB.add(new THREE.BoxGeometry(0.1, 2.6, 0.12), ironM, M(x, 1.3, z + 0.06)); SB.add(new THREE.BoxGeometry(1.9, 0.12, 0.2), ironM, M(0, 2.6, z + 0.06)); SB.add(new THREE.CylinderGeometry(1, 1, 0.08, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(0.95, 0.5, 1), ironM, M(0, 2.62, z + 0.06)) }

  // ---- the ground: snow outside, paving and dark beds inside, swept paths to the door
  const inAny = (x, z, pad = 0) => CAPS.some(c => Math.hypot(Math.max(0, Math.abs(x - c.cx) - c.L), z) < c.R - pad)
  {
    const g = new THREE.PlaneGeometry(70, 60, 220, 190).rotateX(-Math.PI / 2), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, inAny(x, z, -0.3) ? 0 : 0.18 * fbm2(x * 0.3, z * 0.3) + 0.08) }
    g.computeVertexNormals()
    const soil = new THREE.Color(0x1c160f), pave = new THREE.Color(0x8a8070), sn = new THREE.Color(0x7c8698), sw = new THREE.Color(0x40444e)
    paint(g, (c, x, y, z) => { if (inAny(x, z, 0.25)) { const path = Math.abs(z) < 0.7 || (Math.abs(x) < 0.7 && Math.abs(z) < 4.4) || Math.hypot(x, z) < 1.9; c.copy(path ? pave : soil).multiplyScalar(0.8 + 0.3 * fbm2(x * 4, z * 4)) } else { const swept = Math.abs(x) < 0.9 && z > 4 || Math.abs(z - 9) < 0.8; c.copy(swept ? sw : sn).multiplyScalar(0.9 + 0.1 * fbm2(x, z)) } })
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); m.receiveShadow = true, scene.add(m)
  }

  // ---- the plants
  const leafM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), barkM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
  const PB = bag(), lc = new THREE.Color()
  const leafGeo = (pos, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)), g.computeVertexNormals(); return g }
  // a frond: a rachis arching out and down, leaflets either side that hang from it
  const frond = (o, ang, elev, L, droop, n, wid, green, pos, col) => {
    const dh = V(Math.cos(ang), 0, Math.sin(ang)), side = V(-dh.z, 0, dh.x), at = u => V().copy(o).addScaledVector(dh, L * u * Math.cos(elev)).add(V(0, L * u * Math.sin(elev) - droop * L * u * u, 0))
    for (let k = 1; k < n; k++) { const u = k / n, a = at(u), b = at(u + 1 / n), ll = wid * L * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.1)), 0.7), hang = 0.35 + 0.4 * u
      for (const s of [-1, 1]) { const tip = a.clone().addScaledVector(side, s * ll * Math.cos(hang)).add(V(0, -ll * Math.sin(hang), 0)).addScaledVector(dh, ll * 0.25), tip2 = b.clone().addScaledVector(side, s * ll * 0.9 * Math.cos(hang)).add(V(0, -ll * 0.9 * Math.sin(hang), 0))
        pos.push(...a.toArray(), ...tip.toArray(), ...b.toArray(), ...b.toArray(), ...tip.toArray(), ...tip2.toArray()); lc.setHex(green).multiplyScalar(0.7 + 0.5 * hash(k * 7 + ang) - 0.25 * u); for (let q = 0; q < 6; q++) col.push(lc.r, lc.g, lc.b) } }
  }
  const palm = (x, z, h, nf = 13, green = 0x2f6a2c) => {
    const lean = V(rr(-0.25, 0.25), 0, rr(-0.25, 0.25)), pts = []; for (let k = 0; k <= 10; k++) { const u = k / 10; pts.push(V(x + lean.x * h * u * u, h * u, z + lean.z * h * u * u)) }
    const cv = new THREE.CatmullRomCurve3(pts), tg = new THREE.TubeGeometry(cv, 40, 0.14, 9), tp = tg.attributes.position
    for (let i = 0; i < tp.count; i++) { const y = tp.getY(i), k = 1 - 0.35 * (y / h), r = 1 + 0.12 * Math.max(0, Math.sin(y * 14)); const c = cv.getPoint(clamp(y / h)); tp.setX(i, c.x + (tp.getX(i) - c.x) * k * r), tp.setZ(i, c.z + (tp.getZ(i) - c.z) * k * r) }
    tg.computeVertexNormals(), paint(tg, (c, x, y) => c.setRGB(0.28, 0.22, 0.16).multiplyScalar(0.7 + 0.5 * Math.max(0, Math.sin(y * 14)))), PB.add(tg, barkM)
    const top = cv.getPoint(1), pos = [], col = []
    for (let k = 0; k < nf; k++) frond(top, (k / nf) * TAU + rr(0.3), rr(0.2, 0.9) - (k % 3) * 0.25, rr(1.6, 2.4) * (h / 5.5 + 0.4), rr(0.6, 1.0), 26, 0.22, green, pos, col)
    PB.add(leafGeo(pos, col), leafM)
  }
  const fern = (x, z, s) => { const pos = [], col = [], o = V(x, 0.05, z); for (let k = 0; k < 11; k++) frond(o, (k / 11) * TAU + rr(0.4), rr(0.6, 1.1), s * rr(0.8, 1.2), 0.9, 18, 0.16, 0x3a7a34, pos, col); PB.add(leafGeo(pos, col), leafM) }
  const banana = (x, z, h) => {
    PB.add(paint(new THREE.CylinderGeometry(0.09, 0.14, h, 8).translate(x, h / 2, z), c => c.setRGB(0.35, 0.42, 0.22)), barkM)
    const pos = [], col = []
    for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU + rr(0.3), d = V(Math.cos(a), 0, Math.sin(a)), sd = V(-d.z, 0, d.x), L = rr(1.2, 1.8), base = V(x, h - 0.1, z)
      for (let j = 0; j < 12; j++) { const u0 = j / 12, u1 = (j + 1) / 12, w0 = 0.32 * Math.sin(Math.PI * Math.min(1, u0 * 1.05 + 0.04)), w1 = 0.32 * Math.sin(Math.PI * Math.min(1, u1 * 1.05 + 0.04)), y = u => 0.5 * L * u - 0.75 * L * u * u, a0 = base.clone().addScaledVector(d, L * u0).add(V(0, y(u0), 0)), a1 = base.clone().addScaledVector(d, L * u1).add(V(0, y(u1), 0))
        for (const s of [-1, 1]) { if (hash(j * 3 + k + s) < 0.22) continue; const b0 = a0.clone().addScaledVector(sd, s * w0).add(V(0, -w0 * 0.3, 0)), b1 = a1.clone().addScaledVector(sd, s * w1).add(V(0, -w1 * 0.3, 0)); pos.push(...a0.toArray(), ...b0.toArray(), ...a1.toArray(), ...a1.toArray(), ...b0.toArray(), ...b1.toArray()); lc.setHex(0x4a8a32).multiplyScalar(0.8 + 0.3 * hash(j + k)); for (let q = 0; q < 6; q++) col.push(lc.r, lc.g, lc.b) } } }
    PB.add(leafGeo(pos, col), leafM)
  }
  const fruitM = new THREE.MeshStandardMaterial({ color: 0xe07a18, roughness: 0.5, emissive: 0x2a0c00 }), tubM = new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.8 })
  const citrus = (x, z) => {
    PB.add(new THREE.CylinderGeometry(0.45, 0.36, 0.6, 12).translate(x, 0.3, z), tubM); PB.add(new THREE.CylinderGeometry(0.04, 0.06, 0.8, 6).translate(x, 0.9, z), tubM)
    for (let k = 0; k < 7; k++) { const g = new THREE.IcosahedronGeometry(rr(0.28, 0.42), 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + 0.25 * hash(i + k)), p.getY(i) * (1 + 0.2 * hash(i * 3 + k)), p.getZ(i)); g.computeVertexNormals(); paint(g, c => c.setRGB(0.12, 0.3, 0.12)); PB.add(g, barkM, M(x + rr(-0.35, 0.35), 1.5 + rr(-0.2, 0.35), z + rr(-0.35, 0.35))) }
    for (let k = 0; k < 9; k++) PB.add(new THREE.SphereGeometry(0.075, 8, 6), fruitM, M(x + rr(-0.5, 0.5), 1.5 + rr(-0.35, 0.35), z + rr(-0.5, 0.5)))
  }
  seed(8)
  const beds = []; for (let i = 0; i < 400; i++) { const x = rr(-12.5, 12.5), z = rr(-4.2, 4.2); if (!inAny(x, z, 0.6) || Math.abs(z) < 0.9 || (Math.abs(x) < 0.9 && z > 0) || Math.hypot(x, z) < 2.2 || beds.some(b => Math.hypot(b[0] - x, b[1] - z) < 0.9)) continue; beds.push([x, z]) }
  beds.forEach(([x, z], i) => {
    const ctr = Math.abs(x) < 6.5, h = ctr ? 6.6 - 0.9 * Math.abs(z) : 3.9 - 0.5 * Math.abs(z)
    const k = hash(i * 1.7)
    if (k < 0.32 && h > 3) palm(x, z, rr(h * 0.6, h * 0.85))
    else if (k < 0.55) fern(x, z, rr(0.7, 1.2))
    else if (k < 0.7) banana(x, z, rr(1.2, 1.9))
    else if (k < 0.82 && !ctr) citrus(x, z)
    else fern(x, z, rr(0.5, 0.8))
  })
  // the lily pool under the dome: a stone rim, dark water, giant pads with turned-up rims, a few flowers
  {
    PB.add(new THREE.TorusGeometry(1.5, 0.12, 8, 48).rotateX(Math.PI / 2).translate(0, 0.22, 0), stoneM)
    const wat = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x05100e, roughness: 0.05, metalness: 0.5 })); wat.position.y = 0.16, scene.add(wat)
    seed(3); for (let k = 0; k < 7; k++) { const a = rr(TAU), d = rr(0.2, 1.05), r = rr(0.28, 0.45), x = Math.cos(a) * d, z = Math.sin(a) * d; PB.add(paint(new THREE.CylinderGeometry(r, r * 0.97, 0.06, 28, 1, true).translate(0, 0.03, 0), c => c.setRGB(0.4, 0.15, 0.12)), leafM, M(x, 0.17, z)); PB.add(paint(new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2), (c, px, py, pz) => c.setRGB(0.18, 0.38, 0.16).multiplyScalar(0.8 + 0.3 * Math.abs(Math.sin(Math.atan2(pz, px) * 9)))), leafM, M(x, 0.18, z)) }
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.5; for (let j = 0; j < 10; j++) PB.add(new THREE.ConeGeometry(0.03, 0.12, 4).translate(0, 0.06, 0), new THREE.MeshStandardMaterial({ color: 0xf0e0e8, emissive: 0x201014 }), M(Math.cos(a) * 0.6, 0.2, Math.sin(a) * 0.6, 0.7, (j / 10) * TAU, 0)) }
  }
  // the gallery: a walkway round inside the clerestory on brackets, a railing of balusters; the spiral stair up to it
  {
    const ring = (r0, r1, y, th, m) => { const sh = new THREE.Shape(), ho = new THREE.Path(), L = CEN.L; for (const [pp, r] of [[sh, r1], [ho, r0]]) { for (let k = 0; k <= 40; k++) { const q = -Math.PI / 2 + (k / 40) * Math.PI; const f = k ? 'lineTo' : 'moveTo'; pp[f](L + Math.cos(q) * r, Math.sin(q) * r) } for (let k = 0; k <= 40; k++) { const q = Math.PI / 2 + (k / 40) * Math.PI; pp.lineTo(-L + Math.cos(q) * r, Math.sin(q) * r) } } sh.holes.push(ho); SB.add(new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y + th, 0), m) }
    ring(1.75, 2.68, 3.7, 0.08, ironM)
    const rc = { cx: 0, L: CEN.L, prof: () => [1.8, 0] }; for (let i = 0; i < 110; i++) { onCap(rc, i / 110, 0, P0); SB.add(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 5), ironM, M(P0.x, 4.23, P0.z)) }
    const rl = []; for (let i = 0; i <= 160; i++) rl.push(onCap(rc, i / 160, 0).setY(4.68)); SB.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rl, true), 160, 0.03, 5, true), ironM)
    const sx = 2.4, sz = -1.15; SB.add(new THREE.CylinderGeometry(0.07, 0.07, 3.9, 8).translate(sx, 1.95, sz), ironM)
    const hr = []; for (let k = 0; k < 26; k++) { const a = (k / 26) * TAU * 1.05 + 0.8, y = (k / 26) * 3.7; SB.add(new THREE.BoxGeometry(0.62, 0.04, 0.22).translate(0.36, 0, 0), ironM, M(sx, y + 0.12, sz, 0, -a)); hr.push(V(sx + Math.cos(a) * 0.66, y + 1.0, sz + Math.sin(a) * 0.66)); SB.add(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 4), ironM, M(sx + Math.cos(a) * 0.66, y + 0.55, sz + Math.sin(a) * 0.66)) }
    SB.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hr), 80, 0.025, 5), ironM)
  }
  PB.build(scene), SB.build(scene)

  // outside: hedges along the swept path, conifers, a bench under snow
  {
    const B = bag(), hm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
    for (const s of [-1, 1]) for (let k = 0; k < 7; k++) { const g = new THREE.BoxGeometry(1.3, 0.9, 0.7, 4, 3, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (p.getY(i) > 0.3 ? 0.08 * hash(i + k) : 0)); g.computeVertexNormals(); paint(g, (c, x, y, z, nx, ny) => c.setRGB(0.06, 0.12, 0.07).lerp(new THREE.Color(0xc0c8d8), smooth((ny - 0.4) / 0.3))); B.add(g, hm, M(s * 1.6, 0.45, 5.6 + k * 1.5)) }
    seed(21); for (let i = 0; i < 40; i++) { const a = rr(TAU), d = rr(17, 30), x = Math.cos(a) * d * 1.2, z = Math.sin(a) * d - 3, h = rr(3, 7); if (z > 6 && Math.abs(x) < 6) continue; for (let k = 0; k < 4; k++) { const g = new THREE.ConeGeometry(h * (0.3 - k * 0.06), h * 0.45, 9).translate(0, h * (0.25 + k * 0.2), 0); paint(g, (c, x, y, z, nx, ny) => c.setRGB(0.03, 0.06, 0.05).lerp(new THREE.Color(0xb0bac8), smooth((ny - 0.55) / 0.3) * 0.8)); B.add(g, hm, M(x, 0, z)) } }
    B.build(scene)
  }
  snow(scene, { n: 3500, box: [-30, 30, 0, 16, 7, 30], size: 0.05, falls: 3 })
  snow(scene, { n: 2500, box: [-30, 30, 0, 16, -30, -7], size: 0.05, falls: 3, seed: 5 })
  snow(scene, { n: 1600, box: [-30, 30, 8.5, 16, -7, 7], size: 0.05, falls: 2, seed: 6 })

  // ---- the lanterns: glass boxes in iron frames on chains from the ribs, a flame in each; fewer real lights than lamps
  const flameM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb060).multiplyScalar(3) }), lglass = new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0x6a3a10, transparent: true, opacity: 0.35, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false })
  const LAMPS = [], spots = [[-3, 0], [-1.5, 1.8], [0, 0.3], [1.5, -1.8], [3, 0], [-2, -2.2], [2, 2.2], ...[-1, 1].flatMap(s => [[s * 6.8, 0.6], [s * 8.6, -1.3], [s * 10.3, 1.2], [s * 12, -0.2]])]
  spots.forEach(([x, z], i) => {
    const c = CAPS.find(c => Math.hypot(Math.max(0, Math.abs(x - c.cx) - c.L), z) < c.R) || CEN, d = Math.hypot(Math.max(0, Math.abs(x - c.cx) - c.L), z)
    let lo = 0, hi = 1; for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; c.prof(m)[0] > d ? (lo = m) : (hi = m) } const top = c.prof(lo)[1] - 0.05, hang = c === CEN ? 4.6 + 0.6 * hash(i) : 2.9 + 0.3 * hash(i)
    const piv = new THREE.Group(); piv.position.set(x, top, z), scene.add(piv)
    const L = new THREE.Group(); L.position.y = hang - top; piv.add(L)
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, top - hang, 4).translate(0, (top - hang) / 2, 0), dark); L.add(chain)
    const cage = new THREE.Group(); L.add(cage)
    cage.add(new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.14, 6).translate(0, 0.26, 0), dark), new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.06, 6).translate(0, -0.2, 0), dark))
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; const b = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.4, 0.015), dark); b.position.set(Math.cos(a) * 0.13, 0.02, Math.sin(a) * 0.13), cage.add(b) }
    cage.add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.38, 6, 1, true).translate(0, 0.02, 0), lglass))
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8).scale(1, 1.6, 1), flameM); fl.position.y = -0.02, cage.add(fl)
    const hl = halo(0xffb060, 2.6, 0.7); hl.position.y = 0, cage.add(hl)
    LAMPS.push({ piv, L, fl, hl, ax: 0, az: 0, vx: 0, vz: 0, len: top - hang + 0.2, ph: hash(i * 3.3) * TAU })
  })
  const groups = [[0, 1, 5], [2, 3, 6], [4], [7, 8, 9, 10], [11, 12, 13, 14]], LL = groups.map(() => { const l = new THREE.PointLight(0xffa850, 0, 9, 1.6); scene.add(l); return l })
  console.assert(LAMPS.length === N, 'lanterns', LAMPS.length)

  const ray = new THREE.Raycaster(), hits = LAMPS.map(l => l.L.children[1])
  renderer.domElement.addEventListener('pointerdown', () => {
    if (!pointer.active) return
    ray.setFromCamera(pointer, camera); const h = ray.intersectObjects(hits, true)[0]; if (!h) return
    const l = LAMPS.find(l => { let o = h.object; while (o) { if (o === l.L) return true; o = o.parent } return false }); if (l) (l.vx += rr(-1.2, 1.2)), (l.vz += rr(0.8, 1.4) * (rr() < 0.5 ? -1 : 1))
  })

  const cam = rig([
    { p: [0, 2.6, 23], l: [0, 3.6, 0], w: 1.0, hold: 0.3 },
    { p: [11, 1.9, 12.5], l: [6, 2.6, 0], w: 1.0 },
    { p: [0, 1.6, 7.5], l: [0, 2.4, 0], w: 0.9 },
    { p: [0, 1.6, 3.4], l: [-3, 2.2, 0], w: 0.7 },
    { p: [-3.6, 1.6, 0.15], l: [-11, 2.2, 0], w: 1.0, hold: 0.3 },
    { p: [1.6, 5.3, 2.3], l: [-0.8, 1.6, -0.6], w: 1.1, hold: 0.3 },
    { p: [0, 17, 14], l: [0, 3, 0], w: 1.2, hold: 0.25 },
    { p: [-15, 4.5, 15], l: [-2, 3, 0], w: 1.0 },
  ], { mouse: 0.5, follow: 0.06 })

  let lastT = 0
  return (t, p) => {
    const dt = Math.min(0.05, Math.max(0, t - lastT)); lastT = t
    cam(camera, p)
    LAMPS.forEach((l, i) => {
      const w = Math.sqrt(9.8 / l.len); if (!REC) { l.vx += (-w * w * l.ax - 0.6 * l.vx) * dt, (l.vz += (-w * w * l.az - 0.6 * l.vz) * dt), (l.ax += l.vx * dt), (l.az += l.vz * dt) }
      l.piv.rotation.set(l.ax + 0.03 * Math.sin(TAU * (p * 3) + l.ph), 0, l.az + 0.03 * Math.sin(TAU * (p * 2) + l.ph * 1.7)), (l.L.rotation.y = TAU * p + l.ph)
      const f = 0.9 + 0.1 * Math.sin(t * 13 + i * 2) * Math.sin(t * 7.3 + i); l.fl.scale.setScalar(f), (l.hl.material.opacity = 0.55 + 0.15 * f)
    })
    groups.forEach((g, k) => { const c = V(); g.forEach(i => c.add(LAMPS[i].fl.getWorldPosition(V()))); LL[k].position.copy(c.divideScalar(g.length)), (LL[k].intensity = 0.8 * g.length) })
  }
}, { loop: LOOP, eye: [0, 3, 23], fog: 0.02, bloom: 0.45, poster: 0.05, parallax: 0 })
