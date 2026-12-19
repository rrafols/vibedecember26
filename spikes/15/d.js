// d · salt cathedral: a chapel carved out of rock salt a hundred metres down a mine, lit for Christmas night. Everything is
// salt: the floor cut into diamond tiles, the walls banded grey and green and amber with the strata, pilasters between
// carved panels in low relief (a fir, a star, a snowflake, a lantern), a rough vault with the pick marks still on it, a
// grand stair coming down from the gallery at the entrance, an altar raised on steps before a carved retable at the far end.
// The fifteen lights are its chandeliers, hung in three rows down the hall; their drops and festoons are cut from salt
// crystal too, and they glitter. Salt dust hangs in the warm air.
// Click a chandelier: it trembles and flares.
import { go, THREE, C, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm1, fbm2, M, bag, rig, snow, halo, paint } from './kit.js'

const N = 15, LOOP = 40

go('salt cathedral', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = false
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.05)), (scene.environmentIntensity = 0.1)
  scene.background = new THREE.Color(0x020202), (scene.fog = new THREE.FogExp2(0x0c0806, 0.028))
  scene.add(new THREE.HemisphereLight(0x3a3428, 0x100c08, 0.25))

  const HX = 7, Z0 = -20, Z1 = 22, CEIL = x => 8.6 + 2.2 * (1 - (x / HX) ** 2)
  // salt: grey-green with amber and white bands through it
  const salt = (c, y, n) => { const b = Math.sin(y * 2.1 + n * 3) * 0.5 + 0.5, b2 = Math.sin(y * 7.3 + n * 5) * 0.5 + 0.5; c.setRGB(0.42, 0.43, 0.38).lerp(new THREE.Color(0x6a5a40), b * 0.45).lerp(new THREE.Color(0x8a8c84), b2 * b2 * 0.35).multiplyScalar((0.85 + 0.3 * n) * 0.72) }
  const saltM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, envMapIntensity: 0.6 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 1 })

  // ---- the floor: diamond tiles, dark and light, the joints cut a little down
  {
    const g = new THREE.PlaneGeometry(2 * HX, Z1 - Z0, 240, 640).rotateX(-Math.PI / 2).translate(0, 0, (Z0 + Z1) / 2), p = g.attributes.position, tile = (x, z) => { const u = (x + z) / 1.3, v = (x - z) / 1.3; return [u - Math.floor(u), v - Math.floor(v), (Math.floor(u) + Math.floor(v)) & 1] }
    for (let i = 0; i < p.count; i++) { const [a, b] = tile(p.getX(i), p.getZ(i)), e = Math.min(a, 1 - a, b, 1 - b); p.setY(i, -0.025 * (1 - smooth(e / 0.04))) }
    g.computeVertexNormals(), paint(g, (c, x, y, z) => { const [, , k] = tile(x, z), n = fbm2(x * 2, z * 2); c.setRGB(0.2, 0.2, 0.18).lerp(new THREE.Color(0x5a584e), k ? 0.55 : 0.1).multiplyScalar(0.8 + 0.35 * n) })
    scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.05, envMapIntensity: 0.8 })))
  }

  // ---- the walls: strata, pick marks, pilasters, carved panels in relief
  const motif = (k, u, v) => {   // relief height inside a panel, u, v in -1..1
    if (k === 0) { let h = 0; for (let t = 0; t < 4; t++) { const y0 = -0.75 + t * 0.4, w = 0.75 - t * 0.17; if (v > y0 && v < y0 + 0.55 && Math.abs(u) < w * (1 - (v - y0) / 0.55)) h = 1 } if (Math.abs(u) < 0.08 && v < -0.7 && v > -0.95) h = 1; return h }
    if (k === 1) { const a = Math.atan2(v, u), r = Math.hypot(u, v), f = 0.32 + 0.38 * Math.pow(Math.abs(Math.cos(a * 2.5)), 8); return r < f ? 1 : 0 }
    if (k === 2) { let h = 0; for (let j = 0; j < 6; j++) { const a = (j / 6) * TAU, ca = Math.cos(a), sa = Math.sin(a), x = u * ca + v * sa, y = -u * sa + v * ca; if (x > 0 && x < 0.8 && Math.abs(y) < 0.05) h = 1; if (x > 0.3 && x < 0.65 && Math.abs(Math.abs(y) - (x - 0.3) * 0.7) < 0.04 && Math.abs(y) < 0.25) h = 1 } return Math.hypot(u, v) < 0.12 ? 1 : h }
    { const body = Math.abs(u) < 0.32 && v > -0.6 && v < 0.35, roof = v >= 0.35 && v < 0.65 && Math.abs(u) < 0.42 * (1 - (v - 0.35) / 0.3), ring = Math.abs(Math.hypot(u, v - 0.78) - 0.1) < 0.035; const win = Math.abs(u) < 0.2 && v > -0.45 && v < 0.2; return (body && !win) || roof || ring ? 1 : win ? 0.4 : 0 }
  }
  const PANELS = [-15, -10, -5, 0, 5, 10]
  const wallD = (z, y, side) => {   // inward displacement of the wall at (z, y)
    let d = 0.5 * (fbm2(z * 0.35, y * 0.35 + side * 9) - 0.5) + 0.05 * fbm2(z * 6, y * 3) + 0.06 * Math.sin(y * 9 + fbm1(z * 2) * 6) * 0.3
    for (let k = 0; k <= PANELS.length; k++) { const zc = (k < PANELS.length ? PANELS[k] : 15) - 2.5; if (y < 7.6) { const t = (z - zc) / 0.45; if (Math.abs(t) < 1) d += 0.38 * Math.sqrt(1 - t * t) + (y < 0.7 || (y > 6.6 && y < 7.3) ? 0.12 : 0) } }
    for (let k = 0; k < PANELS.length; k++) { const u = (z - PANELS[k]) / 1.6, v = (y - 3.7) / 2.1; if (Math.abs(u) < 1.12 && Math.abs(v) < 1.12) { const fr = Math.abs(u) > 1 || Math.abs(v) > 1; d += fr ? 0.06 : -0.16 + 0.12 * smooth(motif((k + (side > 0 ? 1 : 3)) % 4, u, v) * 1.2) + 0.02 * fbm2(z * 8, y * 8) } }
    return d
  }
  for (const side of [-1, 1]) {
    const g = new THREE.PlaneGeometry(Z1 - Z0, 10.2, 620, 170), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const z = p.getX(i) * side + (Z0 + Z1) / 2, y = p.getY(i) + 5.1; p.setXYZ(i, side * (HX - wallD(z, y, side)), y, z) }
    g.computeVertexNormals(), paint(g, (c, x, y, z) => salt(c, y, fbm2(z * 0.6, y * 0.8 + side)))
    scene.add(new THREE.Mesh(g, saltM))
  }
  {
    const g = new THREE.PlaneGeometry(2 * HX + 1, Z1 - Z0, 120, 340).rotateX(Math.PI / 2).translate(0, 0, (Z0 + Z1) / 2), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, CEIL(clamp(x, -HX, HX)) + 0.45 * fbm2(x * 0.5, z * 0.5) + 0.08 * fbm2(x * 3, z * 3) - (Math.abs(x) > HX - 0.4 ? 0.6 : 0)) }
    g.computeVertexNormals(), paint(g, (c, x, y, z) => salt(c, y + z * 0.1, fbm2(x, z)))
    scene.add(new THREE.Mesh(g, saltM))
  }
  // the end walls: the retable at the altar end (an arch, a great star), the doorway up top at the entrance end
  for (const [z0, dir] of [[Z0, 1], [Z1, -1]]) {
    const g = new THREE.PlaneGeometry(2 * HX + 1, 11.5, 160, 140), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) + 5.6; let d = 0.4 * (fbm2(x * 0.4 + dir * 5, y * 0.4) - 0.5); if (dir > 0) { const u = x / 2.6, v = (y - 5.2) / 2.6, arch = Math.abs(u) < 1 && v > -1 && (v < 0.4 || Math.hypot(u, v - 0.4) < 1); d += arch ? -0.25 + 0.2 * motif(1, u * 1.15, (v - 0.1) * 1.15) : Math.abs(u) < 1.15 && v > -1.1 && (v < 0.4 || Math.hypot(u, v - 0.4) < 1.15) ? 0.08 : 0 } p.setXYZ(i, x, y, d) }
    g.computeVertexNormals(); if (dir < 0) g.rotateY(Math.PI); g.translate(0, 0, z0)
    paint(g, (c, x, y, z) => salt(c, y, fbm2(x * 0.6, y * 0.6 + dir))); scene.add(new THREE.Mesh(g, saltM))
  }
  {
    const B = bag(), sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), blk = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2); paint(g, (c, px, py) => salt(c, py + y, hash(x * 3 + z) * 0.6 + 0.2)); B.add(g, sm, M(x, y, z)) }
    // the stair: from the gallery at the entrance down to the floor, salt balustrades both sides
    const top = 6, n = 24
    for (let k = 0; k < n; k++) { const y = ((k + 1) / n) * top, z = 13 + (k / n) * 7; blk(6, y, 0.3, 0, y / 2, z + 0.15) }
    blk(14, top, 2, 0, top / 2, 21)
    for (const s of [-1, 1]) { for (let k = 0; k <= 12; k++) { const z = 13 + (k / 12) * 7, y = (k / 12) * top; blk(0.18, 0.9, 0.18, s * 3.1, y + 0.45 + 0.25, z) } const L = Math.hypot(7, top), a = Math.atan2(top, 7); B.add(paint(new THREE.BoxGeometry(0.28, 0.14, L + 0.3), (c, x, y) => salt(c, y, 0.6)), sm, mul2(M(s * 3.1, top / 2 + 1.2, 16.5), M(0, 0, 0, -a))) }
    for (let k = -6; k <= 6; k++) if (Math.abs(k) > 3) blk(0.18, 0.9, 0.18, k, top + 0.45, 20.05)
    blk(14, 0.14, 0.24, 0, top + 0.95, 20.05)
    // the doorway into the mine at the top
    B.add(new THREE.BoxGeometry(2.6, 3.2, 0.5), dark, M(0, top + 1.6, Z1 - 0.15))
    // the altar: three steps, the table, two carved salt candlesticks (unlit), a carved cloth
    for (let k = 0; k < 3; k++) blk(9 - k * 1.6, 0.25, 3.4 - k * 0.6, 0, 0.125 + k * 0.25, Z0 + 1.9 - k * 0.3)
    blk(3.2, 1.1, 1.1, 0, 0.75 + 0.55, Z0 + 1.3), blk(3.5, 0.12, 1.3, 0, 1.92, Z0 + 1.3)
    for (const s of [-1, 1]) B.add(paint(new THREE.LatheGeometry([0.25, 0.22, 0.08, 0.06, 0.12, 0.05, 0.05, 0.1].map((r, k) => new THREE.Vector2(r, k * 0.13)), 12), (c, x, y) => salt(c, y, 0.7)), sm, M(s * 1.2, 1.98, Z0 + 1.3))
    B.build(scene)
  }
  function mul2(a, b) { return a.clone().multiply(b) }

  // ---- the chandeliers: three rings of salt drops round a stem, beaded festoons between them, candles on the lowest ring.
  //      All the crystal in the hall is one instanced mesh
  const crystalM = new THREE.MeshPhysicalMaterial({ color: 0xfff4e6, roughness: 0.04, metalness: 0, iridescence: 0.7, iridescenceIOR: 1.6, envMapIntensity: 1.0, emissive: 0x1a1008, emissiveIntensity: 0.5, specularIntensity: 1, clearcoat: 1 })
  const brass = new THREE.MeshStandardMaterial({ color: 0x8a6a34, roughness: 0.35, metalness: 0.9 }), waxM = new THREE.MeshStandardMaterial({ color: 0xf2e6d0, roughness: 0.6, emissive: 0x302010 })
  const CH = []; for (let r = 0; r < 5; r++) for (const [x, s] of [[0, 1], [-4.3, 0.72], [4.3, 0.72]]) CH.push({ x, z: -14 + r * 6.5 + (x ? 1.6 : 0), s })
  const drops = [], cands = [], FB = bag()
  CH.forEach((c, ci) => {
    const top = CEIL(c.x) - 0.15, y0 = top - (c.x ? 2.6 : 3.4), sc = c.s
    c.y = y0, (c.top = top)
    FB.add(new THREE.CylinderGeometry(0.02, 0.02, top - y0 - 1.6 * sc, 5).translate(0, (top - y0 - 1.6 * sc) / 2 + 1.6 * sc, 0), brass, M(c.x, y0, c.z))
    FB.add(new THREE.CylinderGeometry(0.04 * sc, 0.06 * sc, 1.7 * sc, 8).translate(0, 0.8 * sc, 0), brass, M(c.x, y0, c.z))
    const rings = [[0.95, 0.0], [0.7, 0.55], [0.42, 1.05], [0.2, 1.45]]
    rings.forEach(([r, h], k) => {
      FB.add(new THREE.TorusGeometry(r * sc, 0.018 * sc, 6, 48).rotateX(Math.PI / 2), brass, M(c.x, y0 + h * sc, c.z))
      const n = Math.round(r * 44); for (let j = 0; j < n; j++) { const a = (j / n) * TAU + k * 0.3, L = (k === 0 ? 0.24 : 0.17) * (0.8 + 0.4 * hash(j + k * 7 + ci)); drops.push({ ci, p: V(c.x + Math.cos(a) * r * sc, y0 + h * sc - L * 0.55 * sc, c.z + Math.sin(a) * r * sc), s: V(0.035, L * 0.5, 0.035).multiplyScalar(sc), a }) }
      // festoons: beads on a sagging string from this ring to the next one up
      if (k < 3) { const [r2, h2] = rings[k + 1], n2 = 8; for (let j = 0; j < n2; j++) { const a = (j / n2) * TAU + k; for (let q = 1; q < 9; q++) { const u = q / 9, rr2 = lerp(r, r2, u), hh = lerp(h, h2, u) - 0.22 * Math.sin(Math.PI * u); drops.push({ ci, p: V(c.x + Math.cos(a + u * 0.4) * rr2 * sc, y0 + hh * sc, c.z + Math.sin(a + u * 0.4) * rr2 * sc), s: V(0.022, 0.03, 0.022).multiplyScalar(sc), a }) } } }
    })
    for (let j = 0; j < 12; j++) { const a = (j / 12) * TAU, r = 1.02 * sc, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; FB.add(new THREE.CylinderGeometry(0.03 * sc, 0.035 * sc, 0.2 * sc, 8), waxM, M(x, y0 + 0.12 * sc, z)); FB.add(new THREE.BoxGeometry(0.12 * sc, 0.015, 0.015).translate(-0.06 * sc, 0, 0), brass, M(x, y0, z, 0, -a)); cands.push(V(x, y0 + 0.27 * sc, z)) }
    drops.push({ ci, p: V(c.x, y0 - 0.32 * sc, c.z), s: V(0.08, 0.2, 0.08).multiplyScalar(sc), a: 0 })
  })
  FB.build(scene, { cast: false, receive: false })
  const DR = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), crystalM, drops.length), Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler()
  drops.forEach((d, i) => DR.setMatrixAt(i, Mx.compose(d.p, Q.setFromEuler(E.set(0, d.a, 0)), d.s))), scene.add(DR)
  // the candle flames: points, warm, a flicker each
  const fp = new Float32Array(cands.length * 3); cands.forEach((v, i) => fp.set(v.toArray(), i * 3))
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3))
  const flames = new THREE.Points(fg, new THREE.PointsMaterial({ color: new THREE.Color(0xffb060).multiplyScalar(1.6), size: 0.12, map: halo(0xffffff).material.map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); scene.add(flames)
  CH.forEach(c => { const h = halo(0xffc070, c.x ? 2.2 : 3.0, 0.22); h.position.set(c.x, c.y + 0.6 * c.s, c.z), scene.add(h), (c.h = h) })
  const LL = [0, 1, 2, 3, 4].map(r => { const l = new THREE.PointLight(0xffb468, 2.8, 18, 1.7); l.position.set(0, CH[r * 3].y + 0.2, CH[r * 3].z + 0.6), scene.add(l); return l })
  const SL = [-1, 1].map(s => { const l = new THREE.PointLight(0xffb468, 1.8, 18, 1.7); l.position.set(s * 4.3, 6.5, 0), scene.add(l); return l })
  console.assert(CH.length === N, 'chandeliers', CH.length)
  snow(scene, { n: 5000, box: [-HX, HX, 0, 10, Z0, Z1], size: 0.025, falls: 1, wind: 0.5, color: 0xffe0b0, alpha: 0.25 })

  // ---- click a chandelier: it trembles (every drop swings) and flares
  const hitS = CH.map(c => { const m = new THREE.Mesh(new THREE.SphereGeometry(1.2 * c.s, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); m.position.set(c.x, c.y + 0.7 * c.s, c.z), scene.add(m); return m })
  const ray = new THREE.Raycaster(), shake = CH.map(() => -99)
  renderer.domElement.addEventListener('pointerdown', () => { if (!pointer.active) return; ray.setFromCamera(pointer, camera); const h = ray.intersectObjects(hitS)[0]; if (h) shake[hitS.indexOf(h.object)] = performance.now() / 1000 })

  const cam = rig([
    { p: [0, 7.7, 20.2], l: [0, 3.5, -10], w: 1.0, hold: 0.3 },
    { p: [0, 3.6, 14.5], l: [0, 3.2, -8], w: 0.9 },
    { p: [-2.6, 1.7, 5], l: [0, 6.5, -3], w: 1.0, hold: 0.25 },
    { p: [2.4, 7.1, -3.6], l: [0, 7.8, -1], w: 1.1, hold: 0.35 },
    { p: [1.8, 2.0, -11], l: [0, 3.5, -20], w: 1.0, hold: 0.25 },
    { p: [-5.2, 8.6, -12], l: [3, 3, 10], w: 1.1 },
    { p: [4.8, 2.2, 8], l: [-7, 3.5, 0], w: 1.0, hold: 0.25 },
  ], { mouse: 0.5, follow: 0.06 })

  let dirty = false
  return (t, p) => {
    cam(camera, p)
    const now = performance.now() / 1000
    CH.forEach((c, i) => { const a = REC ? 99 : now - shake[i], k = a < 4 ? Math.exp(-a * 1.2) : 0; c.k = k; c.h.material.opacity = 0.2 + 0.04 * Math.sin(t * 9 + i * 2) * Math.sin(t * 5.3 + i) + 0.4 * k; c.h.scale.setScalar((c.x ? 2.2 : 3.0) * (1 + 0.4 * k)) })
    if (CH.some(c => c.k > 0.001) || dirty) {
      dirty = CH.some(c => c.k > 0.001)
      drops.forEach((d, i) => { const k = CH[d.ci].k; if (k <= 0 && !dirty) return; const w = Math.sin(now * 14 + i * 1.7) * 0.35 * k, w2 = Math.cos(now * 11 + i) * 0.35 * k; DR.setMatrixAt(i, Mx.compose(d.p, Q.setFromEuler(E.set(w, d.a + now * 3 * k, w2)), d.s)) })
      DR.instanceMatrix.needsUpdate = true
    }
    flames.material.size = 0.11 + 0.015 * Math.sin(t * 17) * Math.sin(t * 7)
    LL.forEach((l, r) => (l.intensity = 2.8 * (1 + 0.04 * Math.sin(t * 11 + r) + 0.5 * CH[r * 3].k)))
  }
}, { loop: LOOP, eye: [0, 7, 20], fog: 0.028, bloom: 0.42, poster: 0.04, parallax: 0 })
