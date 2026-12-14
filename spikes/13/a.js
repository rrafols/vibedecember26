import { go, THREE, C, U, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// the harbour: a small stone harbour on a freezing night. Thirteen boats lie in it, each with a lantern swinging from
// its mast: two along the back quay (one rafted outside the other), one big one by the crane, four either side of a
// floating pontoon, three down the left quay, one inside the mole and two on swing moorings in the middle.
//
// The water is a real wave field (the wave equation on a grid): the swell rolls in through the mouth, bends round the
// mole's head, bounces off the quay walls; whatever moves in it (a boat being hauled, a hand dragged through it, a
// lump of snow falling off the crane) makes waves that spread and reflect.
// Every boat, the four pontoon sections and the two mooring buoys are rigid bodies: buoyancy over a dozen points of the
// hull (along the surface's normal, so they're pushed down the slopes), Euler's equations for the turning, heavy drag
// sideways and light drag fore and aft, wind on the topsides. The mooring lines are elastic and only pull when taut; the
// pontoon sections are hinged together and slide up and down their guide piles; boats grind on their fenders against the
// walls, the pontoon, each other and the ice. The lanterns and the crane's hook are free pendulums on their boats.
//
// Drag a boat: haul it about on its lines. Click the water: a drop. Drag across the water: a wake. Click a lantern: knock it.
const N = 13, LOOP = 24, G = 9.8
const QY = 1.4, QB = -6, QL = -7.5, QR = 7.5, ME = 0   // quay top, back quay face, left quay face, the mole's inner face and where it ends
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let s2 = 13; const r2 = (a = 1, b) => { s2 = (s2 * 16807) % 2147483647; const u = (s2 - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
const phase = t => (((t / LOOP) % 1) + 1) % 1
const bump = (t, c, w) => { const d = ((((phase(t) - c + 0.5) % 1) + 1) % 1) - 0.5; return Math.exp(-(d * d) / w) }

// ---- the wave field: the wave equation on a 0.2 m grid over the basin, walls reflect, the open sides are driven by the swell
const X0 = QL, X1 = 18, Z0 = QB, Z1 = 15, DX = 0.2, NX = Math.round((X1 - X0) / DX) + 1, NZ = Math.round((Z1 - Z0) / DX) + 1, NC = NX * NZ
const CW = 2.4, DTW = 1 / 60, K2 = ((CW * DTW) / DX) ** 2
// the swell: three trains from the mouth (front right), each a whole number of cycles a loop; a set of bigger ones a third of the way in
const SW = [[0.1, 4, 0.6], [0.045, 7, 0.35], [0.022, 11, 0.85]].map(([a, n, ang]) => { const w = (TAU * n) / LOOP; return { a, w, k: w / CW, dx: -Math.sin(ang), dz: -Math.cos(ang) } })
const env = t => 1 + 1.2 * bump(t, 0.32, 0.004)
const land = (x, z) => x < QL + 0.01 || z < QB + 0.01 || (x > QR - 0.01 && x < QR + 2.6 && z < ME) || Math.hypot(x - QR - 1.3, z - ME) < 1.3
const H = new Float32Array(NC), HP = new Float32Array(NC), HN = new Float32Array(NC), OC = new Float32Array(NC), OCP = new Float32Array(NC), WM = new Uint8Array(NC)
const NB = new Int32Array(NC * 4), WET = [], SPN = []
for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
  const c = k * NX + i, x = X0 + i * DX, z = Z0 + k * DX; if (land(x, z)) continue
  WM[c] = 1, WET.push(c)
  ;[[i - 1, k], [i + 1, k], [i, k - 1], [i, k + 1]].forEach(([ii, kk], j) => { NB[c * 4 + j] = ii >= 0 && ii < NX && kk >= 0 && kk < NZ && !land(X0 + ii * DX, Z0 + kk * DX) ? kk * NX + ii : c })
  const s = Math.max(0, 1 - (X1 - x) / 3.5, 1 - (Z1 - z) / 3.5); if (s > 0) SPN.push(c, x, z, s * s * 0.2)
}
const WETA = Int32Array.from(WET), SPA = Float32Array.from(SPN)
const waveStep = t => {
  for (let j = 0; j < WETA.length; j++) { const c = WETA[j], b = c * 4; HN[c] = (2 * H[c] - HP[c] + K2 * (H[NB[b]] + H[NB[b + 1]] + H[NB[b + 2]] + H[NB[b + 3]] - 4 * H[c])) * 0.9988 }
  // what a hull pushes aside comes up round it: a bow wave ahead, a trough astern. Added as a displacement (to both the new and the
  // current level; added to the new one alone it would be a kick that never stops)
  for (let j = 0; j < WETA.length; j++) { const c = WETA[j], d = (OC[c] - OCP[c]) * 0.5; if (d) (HN[c] += d), (H[c] += d) }
  const e = env(t + DTW), tt = t + DTW
  for (let j = 0; j < SPA.length; j += 4) { const c = SPA[j], x = SPA[j + 1], z = SPA[j + 2]; let h = 0; for (const w of SW) h += w.a * Math.sin(w.k * (w.dx * x + w.dz * z) - w.w * tt); HN[c] += (h * e - HN[c]) * SPA[j + 3] }
  HP.set(H), H.set(HN), OCP.set(OC), OC.fill(0)
}
const samp = (A, x, z) => { let fx = (x - X0) / DX, fz = (z - Z0) / DX; fx = Math.min(Math.max(fx, 0), NX - 1.001), (fz = Math.min(Math.max(fz, 0), NZ - 1.001)); const i = fx | 0, k = fz | 0; fx -= i, (fz -= k); const c = k * NX + i; return (A[c] * (1 - fx) + A[c + 1] * fx) * (1 - fz) + (A[c + NX] * (1 - fx) + A[c + NX + 1] * fx) * fz }
const hAt = (x, z) => samp(H, x, z)
const splat = (x, z, v) => { let fx = (x - X0) / DX, fz = (z - Z0) / DX; if (fx < 0 || fz < 0 || fx >= NX - 1 || fz >= NZ - 1) return; const i = fx | 0, k = fz | 0; fx -= i, (fz -= k); const c = k * NX + i; OC[c] += v * (1 - fx) * (1 - fz), (OC[c + 1] += v * fx * (1 - fz)), (OC[c + NX] += v * (1 - fx) * fz), (OC[c + NX + 1] += v * fx * fz) }
const drop = (x, z, a, r = 0.35) => { const n = Math.ceil((r * 3) / DX), ci = Math.round((x - X0) / DX), ck = Math.round((z - Z0) / DX); for (let k = ck - n; k <= ck + n; k++) for (let i = ci - n; i <= ci + n; i++) { if (i < 0 || k < 0 || i >= NX || k >= NZ) continue; const c = k * NX + i; if (!WM[c]) continue; const dx = X0 + i * DX - x, dz = Z0 + k * DX - z; const d = a * Math.exp(-(dx * dx + dz * dz) / (r * r)); H[c] -= d, (HP[c] -= d) } }

go('harbour', ({ scene, camera }) => {
  scene.children.forEach(o => { if (o.isDirectionalLight) o.intensity *= 0.15; if (o.isHemisphereLight) o.intensity *= 0.55 }), (scene.environmentIntensity = 0.08)
  const A = new THREE.Color(C.accent), Hz = new THREE.Color(C.haze), WARM = new THREE.Color('#ffb874')
  const PAL = [A.clone(), A.clone().lerp(Hz, 0.45), Hz.clone().lerp(new THREE.Color('#9fe8cf'), 0.55), A.clone().lerp(new THREE.Color('#b04cff'), 0.35), A.clone().lerp(new THREE.Color('#5a70ff'), 0.35), Hz.clone().lerp(new THREE.Color('#3dffb0'), 0.4)]
  const WARMI = [2, 5, 9, 12]   // a few old lamps that still burn oil
  const LCv = Array.from({ length: N }, (_, i) => (WARMI.includes(i) ? WARM.clone().lerp(new THREE.Color('#ff9050'), (i % 3) * 0.12) : PAL[i % PAL.length].clone()))
  // the streetlamps along the quays and out on the mole: old gas lanterns on cast-iron posts, burning warm
  const STL = [[-4.5, QB - 2.9], [0.9, QB - 2.9], [4.6, QB - 2.9], [QL - 2.8, -1], [QL - 2.8, 5.5], [QL - 2.8, 11], [QR + 1.2, -3.2]].map(([x, z]) => V(x, QY, z)), NL = N + STL.length, SLH = 3.25
  STL.forEach((P, k) => LCv.push(new THREE.Color('#ffd49a').lerp(new THREE.Color('#ffb070'), (k % 3) * 0.15)))
  const LPu = { value: Array.from({ length: NL }, (_, i) => (i < N ? V(0, -99, 0) : STL[i - N].clone().setY(QY + SLH))) }, LIu = { value: new Array(NL).fill(1) }, LC = { value: LCv }
  const LIGHT = `uniform vec3 LP[${NL}], LC[${NL}]; uniform float LI[${NL}];
    vec3 lamps(vec3 P, vec3 Nn, float wrap){ vec3 s = vec3(0.); for (int i = 0; i < ${NL}; i++){ vec3 d = LP[i] - P; float r2 = dot(d, d);
      s += LC[i] * LI[i] * clamp(dot(Nn, d) * inversesqrt(r2 + 1e-4) * (1. - wrap) + wrap, 0., 1.) / (r2 * .5 + .3); } return s; }`

  // ---- materials and textures
  const M = (c, r = 0.8, x = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...x })
  const tex = draw => { const c = document.createElement('canvas'); c.width = c.height = 512; draw(c.getContext('2d'), 512); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping, (t.colorSpace = THREE.SRGBColorSpace), (t.anisotropy = 8); return t }
  const stoneT = tex((g, n) => { g.fillStyle = '#1a1e26', g.fillRect(0, 0, n, n); for (let y = 0, r = 0; y < n; y += 64, r++) for (let x = -(r % 2) * 60; x < n; x += 120) { g.fillStyle = `hsl(${212 + r2(25)},${5 + r2(8)}%,${30 + r2(16)}%)`, g.fillRect(x + 3, y + 3, 114, 58); for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(${r2() < 0.5 ? '255,255,255' : '0,0,0'},${r2(0.03, 0.09)})`, g.fillRect(x + r2(114), y + r2(58), r2(2, 12), r2(2, 6)) } } })
  const plankT = tex((g, n) => { for (let y = 0; y < n; y += 32) { g.fillStyle = `hsl(${25 + r2(15)},${18 + r2(10)}%,${16 + r2(10)}%)`, g.fillRect(0, y, n, 30); g.fillStyle = 'rgba(0,0,0,.5)', g.fillRect(0, y + 30, n, 2); for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(0,0,0,${r2(0.05, 0.15)})`, g.fillRect(r2(n), y + r2(30), r2(20, 90), 1) } } })
  const snowT = tex((g, n) => { g.fillStyle = '#0c0e12', g.fillRect(0, 0, n, n); for (let y = 0, r = 0; y < n; y += 32, r++) for (let x = (r % 2) * -18; x < n; x += 36) { g.fillStyle = `hsl(${215 + r2(20)},${6 + r2(8)}%,${22 + r2(14)}%)`; g.beginPath(); g.roundRect(x + 2, y + 2, 32 + r2(-3, 2), 28, 9); g.fill(); g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.ellipse(x + 14, y + 10, 9, 4, 0, 0, TAU); g.fill() } })   // cobbles, wet, under the snow
  const netT = tex((g, n) => { g.clearRect(0, 0, n, n), (g.strokeStyle = '#fff'), (g.lineWidth = 3); for (let k = -n; k < n * 2; k += 22) { g.beginPath(), g.moveTo(k, 0), g.lineTo(k + n, n), g.moveTo(k, n), g.lineTo(k + n, 0), g.stroke() } })
  const stoneM = M(0x9aa0b0, 0.85, { map: stoneT }), stoneD = M(0x0e1016, 0.9), capM = M(0x646a7a, 0.7), weedM = M(0x0c1612, 0.3, { metalness: 0.2 })
  const snowM = M(0x7c869c, 0.85), snowTop = M(0x8a90a0, 0.45, { map: snowT }), iceM = M(0x9ab8d4, 0.08, { metalness: 0.1, transparent: true, opacity: 0.8 })
  const iron = M(0x16181e, 0.45, { metalness: 0.7 }), wood = M(0xc8b4a4, 0.75, { map: plankT }), darkWood = M(0x5a4a40, 0.8, { map: plankT }), paleWood = M(0x6a6c74, 0.7)
  const glassM = M(0x07090e, 0.06, { metalness: 0.8 }), roofM = M(0x22262e, 0.6), ropeM = M(0x6a6050, 0.9), sailM = M(0x8a8478, 0.9), floatM = M(0x101216, 0.5)
  const netM = M(0x7a9a8a, 0.8, { map: netT, alphaTest: 0.5, side: THREE.DoubleSide }), heapM = M(0x1e3a32, 0.9)
  const wallM = [M(0x6a6470, 0.9, { map: stoneT }), M(0x4a5262, 0.9), M(0x5a4e48, 0.85, { map: plankT }), M(0x4a5a58, 0.9)]
  const boxM = ['#3a5a6a', '#6a3a34', '#' + A.clone().multiplyScalar(0.45).getHexString(), '#5a5a3a'].map(c => M(c, 0.55))
  const buoyM = [M(0x8a2a20, 0.45), M(0xb0b4bc, 0.45), M('#' + A.clone().multiplyScalar(0.6).getHexString(), 0.45)]
  stoneM.userData.s = wallM[0].userData.s = 2.5, (snowTop.userData.s = 3), (netM.userData.s = 0.7)

  // ---- the snow that has settled: how deep it lies on open ground grows through the night (live; steady while recording),
  //      and dusts every face that looks up, boats, pontoon and gangway included
  const snowAt = t => (REC ? 0.13 : Math.min(0.3, 0.07 + Math.max(t, 0) * 0.0012))
  let SNB = snowAt(0)
  const SNBU = { value: SNB }, DUST = { value: SNB / 0.25 }
  const dust = sh => { sh.uniforms.dust = DUST; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float dust;').replace('#include <color_fragment>', '#include <color_fragment>\n{ vec3 wn = normalize((vec4(vNormal, 0.) * viewMatrix).xyz); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .39, .47), smoothstep(.55, .92, wn.y) * clamp(dust, 0., 1.)); }') }
  ;[stoneM, capM, iron, wood, darkWood, paleWood, roofM, floatM, sailM, ropeM, ...boxM, ...wallM, ...buoyM].forEach(m => (m.onBeforeCompile = dust))
  const freshM = M(0x5a6478, 0.95)
  const fillOf = b => Math.max(0, (SNB - b.f0) * (b.pont ? 1 : 1.4))

  // ---- static geometry, collected per material and merged at the end
  const BAG = new Map(), put = (g, m) => { if (!BAG.has(m)) BAG.set(m, []); BAG.get(m).push(g.index ? g.toNonIndexed() : g); return g }
  const lumpG = (sx, sy, sz) => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const n = 1 + 0.12 * Math.sin(p.getX(i) * 5 + sx * 9) * Math.sin(p.getZ(i) * 4); p.setXYZ(i, p.getX(i) * sx * n, Math.max(p.getY(i), -0.1) * sy, p.getZ(i) * sz * n) } g.computeVertexNormals(); return g }
  const prism = (w, rh, d) => { const g = new THREE.CylinderGeometry(1, 1, 1, 3).rotateX(-Math.PI / 2).scale(w / 1.732, rh / 1.5, d).translate(0, rh / 3, 0).toNonIndexed(); g.computeVertexNormals(); return g }
  const rod = (a, b, r, seg = 6) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2) }
  const frame = (T, bag = put) => { const P = (g, m) => bag(g.applyMatrix4(T), m); return { P, bx: (w, h, d, x, y, z, m, rz = 0, ry = 0) => P(new THREE.BoxGeometry(w, h, d).rotateZ(rz).rotateY(ry).translate(x, y, z), m) } }
  const TR = (ry, x, y, z) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)

  // a run of quay wall, in its own frame: along x from 0 to L, the face toward +z
  const wall = (x0, z0, ry, L, o = {}) => {
    const { P, bx } = frame(TR(ry, x0, 0, z0)), top = o.top || 4
    bx(L, QY + 2.36, 4, L / 2, (QY - 0.24 - 2.6) / 2, -2.2, stoneD)
    for (let y = -2.6; y < QY - 0.3; y += 0.44) for (let x = -r2(0.5); x < L; ) { const l = r2(0.6, 1.3), a = Math.max(x, 0), b = Math.min(x + l, L); if (b - a > 0.15) bx(b - a - 0.035, 0.405, 0.4, (a + b) / 2, y + 0.22, -0.2 + r2(0.05), stoneM); x += l }
    bx(L, 0.5, 0.03, L / 2, 0.02, 0.03, weedM)   // the weed and the slime between the tides
    for (let x = 0; x < L - 0.05; ) { const l = Math.min(r2(1, 1.6), L - x); bx(l - 0.025, 0.22, 0.8, x + l / 2, QY - 0.11 - (o.dy || 0), -0.28, capM); x += l }
    bx(L, 0.25, top, L / 2, QY - 0.13 - (o.dy || 0), -0.68 - top / 2, snowTop)
    for (let x = 0.2; x < L; x += r2(0.3, 0.8)) P(lumpG(r2(0.2, 0.45), r2(0.03, 0.08), r2(0.15, 0.3)).translate(x, QY, -0.3 + r2(-0.15, 0.15)), snowM)
    for (let x = 0.15; x < L; x += r2(0.12, 0.6)) { const h = r2(0.05, 0.42); P(new THREE.ConeGeometry(r2(0.012, 0.035), h, 5).rotateX(Math.PI).translate(x, QY - 0.22 - h / 2, 0.09), iceM) }   // icicles off the coping
    for (const x of o.ladders || []) { for (const s of [-0.22, 0.22]) bx(0.05, QY + 1.8, 0.05, x + s, (QY - 1.8) / 2, 0.1, iron); for (let y = -1.6; y < QY - 0.2; y += 0.3) bx(0.44, 0.035, 0.035, x, y, 0.1, iron); P(new THREE.TorusGeometry(0.22, 0.025, 6, 12, Math.PI).translate(x, QY + 0.02, 0.06), iron) }
    for (const x of o.rings || []) P(new THREE.TorusGeometry(0.13, 0.025, 6, 14).translate(x, QY - 0.78, 0.05), iron), bx(0.09, 0.09, 0.06, x, QY - 0.64, 0.02, iron)
    if (o.steps) { const [sx, n] = o.steps; for (let k = 0; k < n; k++) { const tp = QY - (k + 1) * 0.25; bx(0.26, tp + 2.6, 0.9, sx + k * 0.25 + 0.13, (tp - 2.6) / 2, 0.45, stoneM); if (tp > 0.2) P(lumpG(0.12, 0.04, 0.35).translate(sx + k * 0.25 + 0.13, tp, 0.45), snowM) } P(rod(V(sx, QY + 0.9, 0.86), V(sx + n * 0.25, QY + 0.9 - n * 0.25, 0.86), 0.025), iron); for (let k = 0; k <= n; k += 2) P(rod(V(sx + k * 0.25, QY - k * 0.25, 0.86), V(sx + k * 0.25, QY + 0.9 - k * 0.25, 0.86), 0.02), iron) }
  }
  wall(QL, QB, 0, QR - QL, { top: 14, ladders: [-QL - 3.2, 9.6], rings: [2.2, 5.2, 11.3, 13.3], steps: [13.45, 6] })
  wall(QL, Z1, Math.PI / 2, Z1 - QB, { top: 14, dy: 0.004, ladders: [8.5], rings: [10, 14, 17.5] })
  wall(QR, QB, -Math.PI / 2, ME - QB, { top: 2.2, dy: 0.002, rings: [1.6, 4.4] })
  // the mole: rubble on its seaward side, a round head with a day-marker
  for (let k = 0; k < 150; k++) { const z = r2(QB, ME + 0.6), x = QR + r2(2.0, 3.6), s = r2(0.35, 0.8); put(lumpG(s, s * r2(0.6, 0.9), s * r2(0.8, 1.1)).translate(x, QY - 0.5 - (x - QR - 2) * 0.9 + r2(-0.2, 0.2), z), stoneM) }
  put(new THREE.CylinderGeometry(1.3, 1.4, QY + 2.36, 24).translate(QR + 1.3, (QY - 0.24 - 2.6) / 2, ME), stoneM), put(new THREE.CylinderGeometry(1.38, 1.38, 0.22, 24).translate(QR + 1.3, QY - 0.11, ME), capM), put(lumpG(1.15, 0.12, 1.15).translate(QR + 1.3, QY, ME), snowM)
  put(new THREE.CylinderGeometry(0.06, 0.08, 3.2, 8).translate(QR + 1.3, QY + 1.6, ME), iron), put(new THREE.OctahedronGeometry(0.35).scale(1, 1.3, 0.12).translate(QR + 1.3, QY + 3.4, ME), M(0x5a2020, 0.6))
  // the town's quay surfaces beyond the walls
  put(new THREE.BoxGeometry(15, 0.25, 15).translate(QR + 7.5, QY - 0.133, QB - 7.5), snowTop), put(new THREE.BoxGeometry(25, 0.25, 15).translate(QL - 12.5, QY - 0.136, QB - 7.5), snowTop)
  wall(QR + 2.6, QB, 0, 12, { top: 0.4, dy: 0.01 })

  // ---- buildings: gable-fronted sheds and net lofts with their windows, doors, hoists, pipes, snow on everything
  // the windows look into rooms: interior mapping, a box room behind each pane with its walls, floor, ceiling, a lamp,
  // something standing in it and curtains; most are lit, warm, a few are dark
  const WIN = []
  const room = (T, w, h, x, y, z) => { const g = new THREE.PlaneGeometry(w, h).translate(x, y, z), n = g.attributes.position.count, ry = Math.atan2(T.elements[8], T.elements[10]), sd = r2(1, 100); g.setAttribute('wd', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [w, h, sd, ry]).flat(), 4)); WIN.push(g.applyMatrix4(T)) }
  const house = (T, w, h, d, m, o = {}) => {
    const { P, bx } = frame(T), rh = w * 0.38
    bx(w, h, d, 0, h / 2, -d / 2, m), P(prism(w, rh, d).translate(0, h, -d / 2), m)
    const ex = w / 2 + 0.3, ang = Math.atan2(rh + 0.25, ex), sl = Math.hypot(ex, rh + 0.25)
    for (const s of [-1, 1]) { const mx = (s * ex) / 2, my = h - 0.2 + (rh + 0.25) / 2, nx = s * Math.sin(ang), ny = Math.cos(ang)
      bx(sl, 0.12, d + 0.5, mx, my, -d / 2, roofM, -s * ang), bx(sl * 0.97, 0.12, d + 0.4, mx + nx * 0.11, my + ny * 0.11, -d / 2, snowM, -s * ang)
      P(new THREE.CylinderGeometry(0.09, 0.09, d + 0.4, 8).rotateX(Math.PI / 2).translate(s * ex + nx * 0.08, h - 0.2 + ny * 0.08, -d / 2), snowM)
      bx(0.12, h, 0.12, s * (w / 2 - 0.12), h / 2, 0.08, iron) }   // drainpipes
    P(new THREE.CylinderGeometry(0.11, 0.11, d + 0.45, 8).rotateX(Math.PI / 2).translate(0, h + rh + 0.12, -d / 2), snowM)
    const win = (x, y) => { room(T, 0.8, 1.05, x, y, 0.005); for (const s of [-1, 1]) bx(0.9, 0.07, 0.08, x, y + s * 0.55, 0.03, paleWood), bx(0.07, 1.15, 0.08, x + s * 0.45, y, 0.03, paleWood); bx(0.04, 1.05, 0.06, x, y, 0.03, paleWood), bx(0.8, 0.04, 0.06, x, y + 0.12, 0.03, paleWood); bx(1.0, 0.06, 0.2, x, y - 0.6, 0.08, capM), bx(0.95, 0.05, 0.16, x, y - 0.545, 0.08, snowM) }
    const floors = Math.max(1, Math.floor((h - 0.6) / 1.9))
    for (let f = 0; f < floors; f++) for (const x of f ? [-w * 0.28, 0, w * 0.28] : [-w * 0.32, w * 0.32]) if (!(f && !x && w < 4.6)) win(x, 1.5 + f * 1.9)
    bx(1.6, 2.3, 0.08, 0, 1.15, 0.02, darkWood); for (const y of [0.5, 1.2, 1.9]) bx(1.5, 0.06, 0.03, 0, y, 0.07, iron); bx(1.9, 0.18, 0.14, 0, 2.38, 0.05, capM), bx(1.8, 0.05, 0.14, 0, 2.5, 0.05, snowM)
    if (h > 3.8) bx(w * 0.5, 0.42, 0.05, 0, h - 0.5, 0.05, paleWood)
    if (rh > 1.4) { bx(0.9, 1.05, 0.05, 0, h + 0.6, 0.02, darkWood); bx(0.16, 0.16, 1.1, 0, h + rh * 0.72, 0.5, darkWood); P(new THREE.TorusGeometry(0.07, 0.02, 5, 10).translate(0, h + rh * 0.72 - 0.15, 0.95), iron); P(new THREE.CylinderGeometry(0.012, 0.012, 1.6, 4).translate(0, h + rh * 0.72 - 0.95, 0.95), ropeM) }
    if (o.ch) { bx(0.5, 1.3, 0.5, w * 0.22, h + rh * 0.55 + 0.5, -d * 0.6, wallM[0]); P(lumpG(0.3, 0.08, 0.3).translate(w * 0.22, h + rh * 0.55 + 1.15, -d * 0.6), snowM) }
    for (let x = -w / 2; x < w / 2; x += r2(0.5, 1.1)) P(lumpG(r2(0.3, 0.6), r2(0.08, 0.22), r2(0.2, 0.35)).translate(x, 0, 0.1), snowM)
  }
  for (let k = 0, x = -17; x < 20; k++) { const w = r2(4, 6.8), h = r2(3.2, 6); house(TR(0, x + w / 2, QY, QB - 3.4), w, h, r2(6, 8), wallM[k % 4], { ch: k % 3 === 1 }); x += w + r2(0.3, 1.2) }
  for (let k = 0, z = -4; z < 18; k++) { const w = r2(3.6, 5.2), h = r2(2.8, 4.4); house(TR(Math.PI / 2, QL - 3.4, QY, z + w / 2), w, h, r2(5, 6), wallM[(k + 2) % 4], { ch: k % 2 === 0 }); z += w + r2(0.3, 1) }
  // the town up the hill behind, every roof under snow; a church
  { const hg = new THREE.PlaneGeometry(220, 70, 110, 35).rotateX(-Math.PI / 2), p = hg.attributes.position, hill = (x, z) => QY + Math.max(0, -z - 17) * 0.32 + 2.2 * Math.sin(x * 0.045 + 1) * Math.max(0, Math.min(1, (-z - 20) / 15)) + 0.6 * Math.sin(x * 0.17) * Math.sin(z * 0.2)
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i) - 52; p.setXYZ(i, x, hill(x, z) - 0.3, z) } hg.computeVertexNormals(); put(hg, M(0x4a5468, 0.9))
    for (let k = 0; k < 90; k++) { const x = r2(-60, 60), z = r2(-22, -62), w = r2(3, 6), h = r2(2.5, 5.5), y = hill(x, z) - 0.4, ry = r2(-0.3, 0.3), T = TR(ry, x, y, z), { P, bx } = frame(T); bx(w, h, w * 0.9, 0, h / 2, 0, wallM[k % 4]), P(prism(w * 1.08, w * 0.4, w * 0.95).translate(0, h, 0), snowM); for (const s of [-1, 1]) room(T, 0.5, 0.7, s * w * 0.25, h * 0.6, w * 0.45 + 0.012) }
    const cx = -9, cz = -36, cy = hill(cx, cz) - 0.3; put(new THREE.BoxGeometry(3, 13, 3).translate(cx, cy + 6.5, cz), wallM[0]), put(new THREE.ConeGeometry(2.3, 8, 4).rotateY(Math.PI / 4).translate(cx, cy + 17, cz), snowM), put(new THREE.BoxGeometry(6, 7, 11).translate(cx + 4.5, cy + 3.5, cz - 1), wallM[0]), put(prism(6.2, 3, 11.2).translate(cx + 4.5, cy + 7, cz - 1), snowM) }

  // ---- things on the quays: lobster pots, fish boxes, barrels, coils of rope, a heap of net, an upturned dinghy on trestles, a barrow
  const pots = (x, z, ry, n) => { const { P, bx } = frame(TR(ry, x, QY, z)); for (let k = 0; k < n; k++) { const lx = (k % 3) * 0.8 - 0.8, ly = Math.floor(k / 3) * 0.33; P(new THREE.CylinderGeometry(0.28, 0.28, 0.75, 10, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).translate(lx, ly + 0.03, 0), netM); bx(0.77, 0.03, 0.58, lx, ly + 0.015, 0, darkWood); for (const hx of [-0.33, 0, 0.33]) P(new THREE.TorusGeometry(0.28, 0.014, 4, 10, Math.PI).rotateY(Math.PI / 2).translate(lx + hx, ly + 0.03, 0), darkWood); if (k >= n - 3) P(lumpG(0.3, 0.06, 0.22).translate(lx, ly + 0.3, 0), snowM) } }
  const boxes = (x, z, ry, n) => { const { P, bx } = frame(TR(ry, x, QY, z)); for (let k = 0; k < n; k++) { const y = k * 0.3; bx(0.72, 0.28, 0.46, r2(-0.04, 0.04), y + 0.14, r2(-0.04, 0.04), boxM[Math.floor(r2(4))], 0, r2(-0.08, 0.08)) } P(lumpG(0.32, 0.07, 0.2).translate(0, n * 0.3, 0), snowM) }
  const barrel = (x, z) => { put(new THREE.LatheGeometry([[0.001, 0], [0.24, 0], [0.29, 0.25], [0.29, 0.45], [0.24, 0.7], [0.001, 0.7]].map(([a, b]) => new THREE.Vector2(a, b)), 12).translate(x, QY, z), darkWood); for (const y of [0.12, 0.58]) put(new THREE.TorusGeometry(0.265, 0.015, 4, 14).rotateX(Math.PI / 2).translate(x, QY + y, z), iron); put(lumpG(0.22, 0.05, 0.22).translate(x, QY + 0.7, z), snowM) }
  const coil = (x, z) => { for (let k = 0; k < 4; k++) put(new THREE.TorusGeometry(0.26 - k * 0.02, 0.035, 5, 18).rotateX(Math.PI / 2).translate(x, QY + 0.035 + k * 0.06, z), ropeM); put(lumpG(0.2, 0.04, 0.2).translate(x, QY + 0.25, z), snowM) }
  pots(-5.6, QB - 1.7, 0.05, 7), pots(5.3, QB - 2.0, -0.1, 5), pots(QL - 1.8, 6.5, Math.PI / 2 + 0.1, 6)
  boxes(-3.0, QB - 2.3, 0.2, 4), boxes(-2.2, QB - 2.6, -0.3, 2), boxes(6.6, QB - 1.4, 0.4, 3), boxes(QL - 1.5, 1.2, 1.2, 3)
  barrel(-6.9, QB - 2.6), barrel(-6.4, QB - 2.8), barrel(3.6, QB - 2.7), barrel(QL - 2.2, -2.8)
  coil(-4.3, QB - 1.2), coil(1.7, QB - 1.3), coil(QL - 1.1, 4.4)
  put(lumpG(0.9, 0.38, 0.6).translate(-1.9, QY, QB - 1.6), heapM), put(lumpG(0.8, 0.1, 0.55).translate(-1.9, QY + 0.3, QB - 1.6), snowM)
  // ---- the hull shape (boats and the upturned dinghy): sections from a transom stern to a fine bow, the sheer rising forward
  const hull = (L, B, D) => {
    const NU = 28, NV = 14, pos = [], idx = [], tt = []
    const hw = u => (B / 2) * Math.pow(Math.sin(Math.PI * (0.16 + 0.84 * u)), 0.6), sheer = u => 0.12 * u * u + 0.04
    const hp = (u, v, side) => V((u - 0.5) * L, -D + (D + sheer(u)) * Math.pow(v, 0.7), side * hw(u) * Math.pow(Math.sin((v * Math.PI) / 2), 0.55) * (0.15 + 0.85 * Math.pow(v, 0.25)))
    for (const side of [-1, 1]) {
      const base = pos.length / 3
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { const p = hp(i / NU, j / NV, side); pos.push(p.x, p.y, p.z), tt.push(j / NV) }
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = base + i * (NV + 1) + j, b = a + NV + 1; side > 0 ? idx.push(a, b, a + 1, b, b + 1, a + 1) : idx.push(a, a + 1, b, b, a + 1, b + 1) }
    }
    const tb = pos.length / 3; for (let j = 0; j <= NV; j++) { const p = hp(0, j / NV, 1); pos.push(p.x, p.y, p.z, p.x, p.y, -p.z), tt.push(j / NV, j / NV) }
    for (let j = 0; j < NV; j++) { const a = tb + j * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('ht', new THREE.Float32BufferAttribute(tt, 1)), g.setIndex(idx), g.computeVertexNormals()
    return { g, hw, sheer, hp }
  }
  { const { g } = hull(3.0, 1.2, 0.42), T = TR(0.2, -6.2, QY + 1.0, QB - 1.0); const m = new THREE.Mesh(g.clone().rotateX(Math.PI).applyMatrix4(T), M(0x2a3a4a, 0.6, { side: THREE.DoubleSide })); scene.add(m); const { P, bx } = frame(T); for (const x of [-0.8, 0.8]) bx(0.08, 0.6, 1.0, x, -0.7, 0, darkWood); P(lumpG(1.3, 0.12, 0.45).translate(0, 0.42, 0), snowM) }
  { const { P, bx } = frame(TR(-0.5, 2.6, QY, QB - 2.4)); bx(1.0, 0.08, 0.6, 0, 0.45, 0, wood); bx(1.0, 0.3, 0.04, 0, 0.6, 0.3, wood), bx(1.0, 0.3, 0.04, 0, 0.6, -0.3, wood); P(new THREE.TorusGeometry(0.2, 0.04, 6, 14).translate(0.55, 0.22, 0), iron); for (const s of [-1, 1]) P(rod(V(-0.5, 0.45, s * 0.25), V(-1.1, 0.75, s * 0.25), 0.025), darkWood); P(lumpG(0.45, 0.05, 0.28).translate(0, 0.7, 0), snowM) }

  // ---- the crane by the pontoon: column, jib out over the water, a stay; its hook hangs free
  const CR = V(-0.9, QY, QB - 1.1), TIP = V(-0.9, QY + 3.95, QB + 1.35)
  put(new THREE.BoxGeometry(1.0, 0.4, 1.0).translate(CR.x, QY + 0.2, CR.z), iron), put(new THREE.CylinderGeometry(0.12, 0.17, 3.6, 10).translate(CR.x, QY + 2.2, CR.z), iron), put(new THREE.BoxGeometry(0.45, 0.4, 0.45).translate(CR.x, QY + 4.0, CR.z), iron)
  put(rod(V(CR.x, QY + 3.7, CR.z), TIP, 0.07, 8), iron), put(rod(V(CR.x, QY + 4.4, CR.z - 0.1), TIP, 0.02), iron), put(rod(V(CR.x, QY + 3.78, CR.z), TIP.clone().add(V(0, 0.08, 0)), 0.06, 6).translate(0, 0.05, 0), snowM)
  put(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 10).rotateZ(Math.PI / 2).translate(TIP.x, TIP.y - 0.05, TIP.z), iron), put(lumpG(0.4, 0.1, 0.4).translate(CR.x, QY + 4.2, CR.z), snowM)

  // ---- the streetlamps: a fluted cast-iron post on a stepped base, a ladder bar, a four-sided lantern with its cap and finial,
  //      snow on the cap and the base; each one a light
  const postG = new THREE.LatheGeometry([[0.001, 0], [0.2, 0], [0.2, 0.12], [0.15, 0.16], [0.15, 0.28], [0.1, 0.34], [0.085, 0.6], [0.06, 0.75], [0.055, 2.6], [0.075, 2.68], [0.05, 2.75], [0.05, 2.95], [0.09, 3.0], [0.001, 3.02]].map(([a, b]) => new THREE.Vector2(a, b)), 12)
  const slGlass = LCv.slice(N).map(c => new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.3) }))
  STL.forEach((P, k) => { const T = TR(r2(TAU), P.x, QY, P.z), { P: Pp, bx } = frame(T)
    Pp(postG.clone(), iron), bx(0.5, 0.04, 0.04, 0, 2.5, 0, iron)
    Pp(new THREE.CylinderGeometry(0.2, 0.13, 0.42, 4, 1, true).rotateY(Math.PI / 4).translate(0, SLH, 0), slGlass[k])
    for (let j = 0; j < 4; j++) { const a = (j / 4) * TAU + Math.PI / 4; Pp(rod(V(Math.cos(a) * 0.14, SLH - 0.21, Math.sin(a) * 0.14), V(Math.cos(a) * 0.205, SLH + 0.21, Math.sin(a) * 0.205), 0.012, 4), iron) }
    Pp(new THREE.CylinderGeometry(0.15, 0.14, 0.04, 4).rotateY(Math.PI / 4).translate(0, SLH - 0.23, 0), iron), Pp(new THREE.ConeGeometry(0.29, 0.2, 4).rotateY(Math.PI / 4).translate(0, SLH + 0.31, 0), iron), Pp(new THREE.SphereGeometry(0.035, 8, 6).translate(0, SLH + 0.45, 0), iron)
    Pp(lumpG(0.2, 0.06, 0.2).translate(0, SLH + 0.36, 0), snowM), Pp(lumpG(0.26, 0.05, 0.26).translate(0, 0.16, 0), snowM), Pp(lumpG(0.4, 0.08, 0.35).translate(0.1, 0, 0.05), snowM)
    const pl = new THREE.PointLight(LCv[N + k], 2.4, 0, 1.7); pl.position.copy(LPu.value[N + k]), scene.add(pl) })

  // ---- the floating bodies: rigid, buoyant, damped, dragged; boats, pontoon sections, buoys
  const BODIES = [], qi = new THREE.Quaternion(), _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _r = V(), _t = V(), CP = V(), V1 = V(), V2 = V(), FF = V(), Y = V(0, 1, 0)
  const body = o => {
    const b = Object.assign({ isBody: true, p: V(), v: V(), q: new THREE.Quaternion(), w: V(), F: V(), T: V(), tf: 7, ts: 0.9, zeta: 0.2, wind: 0, windY: 1, cg: 0 }, o)
    b.A = b.S.reduce((s, x) => s + x[3], 0), (b.m = b.A * b.d0), (b.cv = 2 * b.zeta * Math.sqrt(G / b.d0))
    const [L, B, D] = b.dim; b.I = V((b.m * (B * B + D * D)) / 12, (b.m * (L * L + B * B)) / 12, (b.m * (L * L + D * D)) / 12)
    b.R = Math.max(...b.CL.map(c => Math.hypot(c[0], c[1]) + c[2])), (b.cw = b.CL.map(() => [0, 0, 0]))
    BODIES.push(b); return b
  }
  const wp = (b, x, y, z, out) => out.set(x, y, z).applyQuaternion(b.q).add(b.p)
  const pv = (b, P, out) => out.subVectors(P, b.p).crossVectors(b.w, out).add(b.v)
  const applyF = (b, P, f) => { b.F.add(f), _r.subVectors(P, b.p), b.T.add(_t.crossVectors(_r, f)) }
  const WIND = V(), wind = t => WIND.set(-0.35, 0, -0.94).multiplyScalar(1.0 + 3.2 * (bump(t, 0.2, 0.002) + bump(t, 0.5, 0.003) + bump(t, 0.83, 0.002)) + 0.4 * Math.sin(t * 1.3) * Math.sin(t * 0.7))
  const forces = (b, t) => {
    b.F.set(0, 0, 0), b.T.set(0, 0, 0), applyF(b, wp(b, 0, b.cg, 0, _a), _b.set(0, -G * b.m, 0)), qi.copy(b.q).invert()   // its weight acts low down: ballast, gear, the chain
    for (const s of b.S) {
      const P = wp(b, s[0], s[1], s[2], _a), h = hAt(P.x, P.z), sub = Math.min(h - P.y, b.colH); if (sub <= 0) continue
      const gx = (hAt(P.x + 0.2, P.z) - hAt(P.x - 0.2, P.z)) / 0.4, gz = (hAt(P.x, P.z + 0.2) - hAt(P.x, P.z - 0.2)) / 0.4, hv = (h - samp(HP, P.x, P.z)) / DTW
      const f = _b.set(-gx, 1, -gz).normalize().multiplyScalar(G * s[3] * sub)   // the water pushes square to its surface
      const vp = pv(b, P, _c); f.y -= b.cv * s[3] * b.d0 * (vp.y - hv)
      _d.copy(vp).applyQuaternion(qi), (_d.y = 0), (_d.x *= -1 / b.tf), (_d.z *= -1 / b.ts); _d.applyQuaternion(b.q).multiplyScalar(s[3] * sub)   // drag: hard sideways, light along the keel
      applyF(b, P.setY(P.y + sub / 2), f.add(_d))   // at the middle of the water it displaces there
    }
    if (b.f0 !== undefined) { const w = 0.15 * fillOf(b) * b.dim[0] * b.dim[1] * 0.6; if (w > 0) applyF(b, wp(b, 0, b.cg, 0, _a), _b.set(0, -G * w, 0)) }   // the snow's weight: it sits lower
    if (b.wind) { const P = wp(b, 0, b.windY, 0, _a), W = wind(t); _b.set(W.x - b.v.x, 0, W.z - b.v.z).multiplyScalar(b.wind * b.m); applyF(b, P, _b) }
  }
  const integ = (b, dt) => {
    b.v.addScaledVector(b.F, dt / b.m), b.p.addScaledVector(b.v, dt)
    qi.copy(b.q).invert(); const Tb = _a.copy(b.T).applyQuaternion(qi), wb = _b.copy(b.w).applyQuaternion(qi), I = b.I
    wb.x += ((Tb.x - (I.z - I.y) * wb.y * wb.z) / I.x) * dt, (wb.y += ((Tb.y - (I.x - I.z) * wb.z * wb.x) / I.y) * dt), (wb.z += ((Tb.z - (I.y - I.x) * wb.x * wb.y) / I.z) * dt)   // Euler's equations
    b.w.copy(wb).applyQuaternion(b.q)
    const h = dt * 0.5, q = b.q, wx = b.w.x * h, wy = b.w.y * h, wz = b.w.z * h, { x, y, z, w } = q
    q.set(x + wx * w + wy * z - wz * y, y + wy * w + wz * x - wx * z, z + wz * w + wx * y - wy * x, w - wx * x - wy * y - wz * z).normalize()
  }
  const headQ = (dx, dz) => new THREE.Quaternion().setFromAxisAngle(Y, Math.atan2(-dz, dx))

  // the pontoon: four sections, hinged end to end, each sliding on a pile through its middle; a gangway down from the quay
  const PX = 0.2, NSEC = 4, SL = 2.0, SB = 1.5, PZ0 = QB + 2.5, secZ = j => PZ0 + SL / 2 + j * (SL + 0.1)
  const PON = []
  for (let j = 0; j < NSEC; j++) {
    const S = []; for (const x of [-0.7, 0, 0.7]) for (const z of [-0.5, 0, 0.5]) S.push([x, -0.45, z, (SL * SB) / 9])
    const b = body({ S, d0: 0.3, colH: 0.6, dim: [SL, SB, 0.6], CL: [[-0.5, 0, 0.75], [0.5, 0, 0.75]], pont: true, tf: 2, ts: 2, zeta: 0.35, cg: -0.3 })
    b.p.set(PX, 0.15, secZ(j)), b.q.copy(headQ(0, 1)), (b.pile = V(PX, 0, secZ(j)))
    const parts = new Map(), pp = (g, m) => { if (!parts.has(m)) parts.set(m, []); parts.get(m).push(g.index ? g.toNonIndexed() : g) }
    for (let x = -SL / 2 + 0.08; x < SL / 2; x += 0.16) if (Math.abs(x) > 0.2 || x < -0.2) pp(new THREE.BoxGeometry(0.14, 0.04, SB).translate(x, 0.1, 0), wood)
    for (const z of [-0.6, 0.6]) pp(new THREE.BoxGeometry(SL, 0.1, 0.1).translate(0, 0.03, z), darkWood), pp(new THREE.CylinderGeometry(0.27, 0.27, SL * 0.9, 12).rotateZ(Math.PI / 2).translate(0, -0.2, z * 0.7), floatM), pp(new THREE.BoxGeometry(SL, 0.12, 0.08).translate(0, 0.06, (z / 0.6) * (SB / 2 + 0.02)), darkWood)
    for (const [w, d, x, z] of [[0.5, 0.08, 0, 0.25], [0.5, 0.08, 0, -0.25], [0.08, 0.5, 0.25, 0], [0.08, 0.5, -0.25, 0]]) pp(new THREE.BoxGeometry(w, 0.14, d).translate(x, 0.13, z), darkWood)
    for (let k = 0; k < 3; k++) pp(lumpG(r2(0.1, 0.22), 0.025, r2(0.06, 0.12)).translate(r2(-0.9, 0.9), 0.12, (k % 2 ? 1 : -1) * r2(0.45, 0.65)), snowM)
    if (j === NSEC - 1) { pp(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6).translate(SL / 2 - 0.15, 0.65, SB / 2 - 0.15), paleWood), pp(new THREE.TorusGeometry(0.2, 0.05, 6, 16).translate(SL / 2 - 0.15, 0.85, SB / 2 - 0.08), buoyM[0]), pp(lumpG(0.06, 0.03, 0.06).translate(SL / 2 - 0.15, 1.2, SB / 2 - 0.15), snowM) }
    b.parts = parts, b.pp = pp, (b.f0 = 0), PON.push(b)
    put(new THREE.CylinderGeometry(0.14, 0.16, 5.4, 10).translate(PX, 0, secZ(j)), darkWood), put(new THREE.ConeGeometry(0.17, 0.15, 10).translate(PX, 2.78, secZ(j)), iron), put(lumpG(0.13, 0.07, 0.13).translate(PX, 2.85, secZ(j)), snowM)
  }
  const HINGE = V(PX, QY + 0.02, QB - 0.45), GA = V(-SL / 2 + 0.3, 0.14, 0)

  // the boats
  const HULLC = [0x2a3a5a, 0x5a2a2a, 0x2a4a44, 0x3a3a48, 0x5a4a2a, 0x2a2a3a, 0x4a3050]
  const hullM = HULLC.map(c => { const m = M(c, 0.4, { side: THREE.DoubleSide })
    m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float ht; varying float vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = ht;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT;').replace('#include <color_fragment>', `#include <color_fragment>
      vec3 hc = diffuseColor.rgb; if (vT < .5) hc = vec3(.09, .035, .03); else if (vT < .56) hc = vec3(.5, .52, .56); if (vT > .9) hc = vec3(.45, .46, .5);
      hc *= mix(.55, 1., smoothstep(0., .07, fract(vT * 7.)));   // the clinker planks' edges
      if (!gl_FrontFacing) hc = vec3(.16, .13, .1); diffuseColor.rgb = hc;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vT < .5 ? .85 : .35;') }
    m.customProgramCacheKey = () => 'hull2'; return m })
  const CAPM = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })
  const SPEC = Array.from({ length: N }, (_, i) => { const big = [2, 6, 10].includes(i), L = big ? r2(4.7, 5.1) : [1, 9].includes(i) ? r2(3.4, 3.8) : r2(3.8, 4.5); return { L, B: L * r2(0.36, 0.4), D: L * 0.12, mast: 2.3 + L * 0.2 + r2(0.4), cabin: big, outboard: !big && r2() < 0.5 } })
  const tube = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 3, r, 5)
  const BO = SPEC.map((s, i) => {
    const Gp = new THREE.Group(); scene.add(Gp)
    const { g, hw, sheer, hp } = hull(s.L, s.B, s.D), X = u => (u - 0.5) * s.L
    Gp.add(new THREE.Mesh(g, hullM[i % hullM.length]))
    { const pos = []; for (let k = 0; k < 16; k++) { const u0 = k / 16, u1 = (k + 1) / 16; for (const [u, z] of [[u0, -1], [u0, 1], [u1, -1], [u1, -1], [u0, 1], [u1, 1]]) pos.push(X(u), sheer(u) + 0.01, z * hw(u) * 0.99) }
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const cap = new THREE.Mesh(cg, CAPM); cap.renderOrder = 1; Gp.add(cap) }
    const parts = new Map(), pp = (geo, m) => { if (!parts.has(m)) parts.set(m, []); parts.get(m).push(geo.index ? geo.toNonIndexed() : geo); return geo }
    const us = Array.from({ length: 13 }, (_, k) => 0.02 + (k / 12) * 0.96)
    for (const side of [-1, 1]) { pp(tube(us.map(u => V(X(u), sheer(u) + 0.02, side * hw(u))), 0.035), paleWood); pp(tube(us.map(u => hp(u, 0.78, side).multiply(V(1, 1, 1.03))), 0.028), darkWood) }
    pp(new THREE.BoxGeometry(s.L * 0.9, 0.07, 0.06).translate(0, -s.D - 0.02, 0), darkWood), pp(tube([V(X(0.96), -s.D + 0.02, 0), V(s.L / 2 + 0.02, -s.D * 0.3, 0), V(s.L / 2 + 0.06, sheer(1) + 0.1, 0)], 0.04), darkWood)
    pp(new THREE.BoxGeometry(s.L * 0.62, 0.03, s.B * 0.5).translate(X(0.45), -s.D * 0.55, 0), wood)
    for (const u of s.cabin ? [0.18, 0.62] : [0.22, 0.48, 0.7]) { const w = hw(u) * 1.85; pp(new THREE.BoxGeometry(0.2, 0.04, w).translate(X(u), sheer(u) - 0.14, 0), wood), pp(lumpG(0.09, 0.03, w * 0.4).translate(X(u), sheer(u) - 0.12, 0), snowM) }
    pp(new THREE.BoxGeometry(s.L * 0.14, 0.035, hw(0.88) * 1.7).translate(X(0.89), sheer(0.89) - 0.02, 0), wood), pp(lumpG(s.L * 0.06, 0.04, hw(0.88) * 0.6).translate(X(0.89), sheer(0.89), 0), snowM)
    if (s.outboard) { pp(new THREE.BoxGeometry(0.24, 0.36, 0.28).translate(X(0) - 0.12, sheer(0) + 0.14, 0), M(0x2a2c34, 0.4, { metalness: 0.3 })), pp(new THREE.CylinderGeometry(0.03, 0.03, s.D + 0.3, 6).translate(X(0) - 0.12, sheer(0) - s.D / 2 - 0.1, 0), iron), pp(lumpG(0.11, 0.03, 0.12).translate(X(0) - 0.12, sheer(0) + 0.32, 0), snowM) }
    else { pp(new THREE.BoxGeometry(0.3, s.D * 1.15, 0.035).translate(X(0) - 0.16, -s.D * 0.4, 0), darkWood), pp(new THREE.CylinderGeometry(0.025, 0.02, 0.8, 6).rotateZ(Math.PI / 2 - 0.15).translate(X(0) + 0.24, sheer(0) + 0.1, 0), wood) }
    // mast, boom with the sail furled on it, stays, and the arm the lamp hangs from
    const mu = s.cabin ? 0.74 : 0.66, mx = X(mu), top = s.mast, ly = Math.min(top - 0.35, 1.6 + r2(0.3))
    pp(new THREE.CylinderGeometry(0.045, 0.07, top + s.D, 8).translate(mx, (top - s.D) / 2, 0), wood)
    if (!s.cabin) { pp(new THREE.CylinderGeometry(0.035, 0.035, s.L * 0.45, 6).rotateZ(Math.PI / 2).translate(mx - s.L * 0.22, 0.9, 0), wood), pp(new THREE.CylinderGeometry(0.1, 0.07, s.L * 0.4, 8).rotateZ(Math.PI / 2).translate(mx - s.L * 0.22, 0.99, 0), sailM), pp(lumpG(s.L * 0.18, 0.04, 0.07).translate(mx - s.L * 0.22, 1.07, 0), snowM) }
    for (const side of [-1, 1]) pp(tube([V(mx, top - 0.1, 0), V(mx - 0.1, sheer(mu) + 0.02, side * hw(mu))], 0.008), ropeM)
    pp(tube([V(mx, top - 0.1, 0), V(s.L / 2 + 0.04, sheer(1) + 0.08, 0)], 0.008), ropeM)
    pp(new THREE.CylinderGeometry(0.022, 0.022, 0.45, 6).rotateZ(Math.PI / 2).translate(mx + 0.22, ly, 0), iron), pp(new THREE.TorusGeometry(0.03, 0.008, 4, 8).translate(mx + 0.43, ly - 0.03, 0), iron)
    // the wheelhouse on the bigger ones, its windows black and shiny
    if (s.cabin) { const cx = X(0.4), cl = s.L * 0.26, cw = s.B * 0.66, ch = 0.85, cy0 = sheer(0.4) - 0.12, wy = cy0 + ch * 0.68
      pp(new THREE.BoxGeometry(cl, ch, cw).translate(cx, cy0 + ch / 2, 0), M(0x6a7080, 0.6)), pp(new THREE.BoxGeometry(cl + 0.16, 0.06, cw + 0.14).translate(cx, cy0 + ch + 0.03, 0), roofM), pp(lumpG(cl * 0.5, 0.07, cw * 0.48).translate(cx, cy0 + ch + 0.06, 0), snowM)
      for (const z of [-cw * 0.22, cw * 0.22]) pp(new THREE.BoxGeometry(0.02, 0.28, cw * 0.36).translate(cx + cl / 2 + 0.005, wy, z), glassM)
      for (const side of [-1, 1]) for (const k of [-1, 1]) pp(new THREE.BoxGeometry(cl * 0.3, 0.26, 0.02).translate(cx + k * cl * 0.2, wy, side * (cw / 2 + 0.005)), glassM)
      pp(new THREE.BoxGeometry(0.02, 0.62, 0.4).translate(cx - cl / 2 - 0.005, cy0 + 0.33, 0), darkWood), pp(new THREE.CylinderGeometry(0.035, 0.035, 0.35, 6).translate(cx - cl * 0.25, cy0 + ch + 0.2, cw * 0.25), iron) }
    // the gear: fish boxes, a coil, a heap of net with its floats, oars across the thwarts, fenders over both sides
    for (let k = 0; k < (s.cabin ? 2 : 1 + Math.floor(r2(2))); k++) { const u = 0.13 + k * 0.1, bm = boxM[Math.floor(r2(4))]; pp(new THREE.BoxGeometry(0.46, 0.22, 0.34).rotateY(r2(-0.3, 0.3)).translate(X(u), -s.D * 0.55 + 0.13, r2(-0.15, 0.15)), bm), pp(lumpG(0.2, 0.04, 0.14).translate(X(u), -s.D * 0.55 + 0.24, 0), snowM) }
    for (let k = 0; k < 3; k++) pp(new THREE.TorusGeometry(0.15 - k * 0.015, 0.025, 4, 14).rotateX(Math.PI / 2).translate(X(0.82), sheer(0.82) + 0.01 + k * 0.04, -hw(0.82) * 0.3), ropeM)
    if (!s.cabin) { pp(lumpG(0.35, 0.16, 0.28).translate(X(0.36), -s.D * 0.5, 0), heapM); for (let k = 0; k < 4; k++) pp(new THREE.SphereGeometry(0.045, 8, 6).translate(X(0.36) + r2(-0.25, 0.25), -s.D * 0.5 + 0.12, r2(-0.2, 0.2)), buoyM[k % 3]) }
    for (const side of [-1, 1]) { pp(new THREE.CylinderGeometry(0.022, 0.022, s.L * 0.55, 6).rotateZ(Math.PI / 2).rotateY(side * 0.06).translate(X(0.42), sheer(0.42) - 0.06, side * hw(0.42) * 0.45), wood); pp(new THREE.BoxGeometry(0.38, 0.015, 0.1).translate(X(0.42) - s.L * 0.24, sheer(0.42) - 0.06, side * hw(0.42) * 0.45 - side * 0.02), wood) }
    const fm = M([0x3a4250, 0x6a3a3a, 0x3a5a5a][i % 3], 0.5)
    for (const side of [-1, 1]) for (const u of [0.3, 0.62]) { const fx = X(u), fz = side * (hw(u) + 0.07); pp(new THREE.CapsuleGeometry(0.075, 0.22, 4, 8).translate(fx, sheer(u) - 0.33, fz), fm), pp(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 3).translate(fx, sheer(u) - 0.08, fz), ropeM) }
    parts.forEach((gs, m) => Gp.add(new THREE.Mesh(mergeGeometries(gs), m)))
    // floating: a dozen points on the bottom carry it, and it pushes the water about over its whole footprint
    const S = []; for (const u of [0.12, 0.37, 0.63, 0.88]) for (const side of [-1, 0, 1]) S.push([X(u), -0.85 * s.D, side * hw(u) * 0.55, ((s.L / 4) * 2 * hw(u) * 0.8) / 3])
    const FP = []; for (let x = -s.L / 2 + 0.1; x < s.L / 2; x += 0.2) { const u = x / s.L + 0.5; for (let z = -hw(u) + 0.1; z < hw(u); z += 0.2) FP.push(x, -0.85 * s.D, z) }
    const b = body({ S, d0: 0.5 * s.D, colH: 1.15 * s.D, dim: [s.L, s.B, s.D * 1.4], CL: [[-0.33 * s.L, 0, s.B * 0.42], [0, 0, s.B * 0.5], [0.3 * s.L, 0, s.B * 0.36]], wind: 0.12, windY: 0.9, cg: -1.1 * s.D, FP: Float32Array.from(FP) })
    // the lantern: cage, a glass chimney, the flame; it hangs from the arm's hook by its bail
    const lan = new THREE.Group(), lg = []
    lg.push([new THREE.CylinderGeometry(0.065, 0.08, 0.035, 10).translate(0, -0.1, 0), iron], [new THREE.ConeGeometry(0.085, 0.08, 10).translate(0, 0.1, 0), iron], [new THREE.CylinderGeometry(0.02, 0.02, 0.05, 6).translate(0, 0.16, 0), iron], [new THREE.TorusGeometry(0.06, 0.006, 4, 10, Math.PI).translate(0, 0.14, 0), iron])
    for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4; lg.push([new THREE.CylinderGeometry(0.006, 0.006, 0.2, 3).translate(Math.cos(a) * 0.072, 0, Math.sin(a) * 0.072), iron]) }
    lg.forEach(([gg, m]) => lan.add(new THREE.Mesh(gg, m)))
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.17, 12), new THREE.MeshBasicMaterial({ color: LCv[i].clone().multiplyScalar(1.5) })); lan.add(glass)
    lan.add(new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6).scale(1, 1.8, 1).translate(0, -0.01, 0), new THREE.MeshBasicMaterial({ color: LCv[i].clone().lerp(new THREE.Color(1, 1, 1), 0.6).multiplyScalar(4) }))); scene.add(lan)
    const pl = new THREE.PointLight(LCv[i], 2.6, 0, 1.7); scene.add(pl)
    // the snow that's fallen into it, a lumpy floor that rises as it fills
    const fg = (() => { const pos = [], idx = [], NU = 18, NZ_ = 6; for (let a = 0; a <= NU; a++) for (let c = 0; c <= NZ_; c++) { const u = 0.03 + (a / NU) * 0.92, zn = (c / NZ_) * 2 - 1; pos.push(X(u), 0.03 * Math.sin(u * 17 + i) * Math.cos(zn * 2.5) + 0.05 * (1 - zn * zn), zn * hw(u) * 0.97) } for (let a = 0; a < NU; a++) for (let c = 0; c < NZ_; c++) { const p0 = a * (NZ_ + 1) + c, p1 = p0 + NZ_ + 1; idx.push(p0, p0 + 1, p1, p1, p0 + 1, p1 + 1) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setIndex(idx), g.computeVertexNormals(); return g })()
    const fill = new THREE.Mesh(fg, freshM); Gp.add(fill)
    return Object.assign(b, { f0: 0, fill, s, i, Gp, lan, glass, pl, hw, sheer, X, hook: V(mx + 0.43, ly - 0.05, 0), lx: V(), lxp: V(), seed: r2(100) })
  })
  // where they lie: [boat, x, z, heading x, heading z]
  const BOAT = BO.map(b => b.s), side = (b, out) => b.s.B / 2 + out
  const place = [
    [0, -3.7, QB + side(BO[0], 0.3), -1, 0], [1, -3.3, QB + BO[0].s.B + side(BO[1], 0.6), -1, 0], [2, 3.0, QB + side(BO[2], 0.3), 1, 0],
    [3, PX - SB / 2 - side(BO[3], 0.25), -1.4, 0, 1], [4, PX - SB / 2 - side(BO[4], 0.25), 3.2, 0, 1], [5, PX + SB / 2 + side(BO[5], 0.25), -1.3, 0, 1], [6, PX + SB / 2 + side(BO[6], 0.25), 3.4, 0, 1],
    [7, QL + side(BO[7], 0.3), -2.2, 0, -1], [8, QL + side(BO[8], 0.3), 2.4, 0, -1], [9, QL + BO[8].s.B + side(BO[9], 0.6), 2.6, 0, -1], [10, QR - side(BO[10], 0.3), -2.4, 0, -1],
  ]
  for (const [k, x, z, hx, hz] of place) { const b = BO[k]; b.p.set(x, 0.85 * b.s.D - b.d0, z), b.q.copy(headQ(hx, hz)) }
  // the swing moorings: a buoy on a chain to a sinker, the boat lying to it by the bow
  const BUOYS = [V(-2.8, 0, 10.2), V(5.8, 0, 6.4)].map((at, k) => {
    const S = [[0, -0.28, 0, 0.06]]; for (let j = 0; j < 4; j++) S.push([Math.cos((j * TAU) / 4) * 0.18, -0.28, Math.sin((j * TAU) / 4) * 0.18, 0.06])
    const b = body({ S, d0: 0.22, colH: 0.6, dim: [0.6, 0.6, 0.6], CL: [[0, 0, 0.3]], tf: 1, ts: 1, zeta: 0.4, cg: -0.25, FP: Float32Array.from([0, -0.28, 0, 0.2, -0.28, 0, -0.2, -0.28, 0, 0, -0.28, 0.2, 0, -0.28, -0.2]) }); b.p.set(at.x, 0.28 - 0.22, at.z)
    b.mesh = new THREE.Group(); b.mesh.add(new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), buoyM[k ? 2 : 0]), new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 5, 10).translate(0, 0.33, 0), iron), new THREE.Mesh(new THREE.TorusGeometry(0.322, 0.02, 4, 24).rotateX(Math.PI / 2), M(0xc0c4cc, 0.4)), new THREE.Mesh(lumpG(0.18, 0.05, 0.18).translate(0, 0.28, 0), snowM)); scene.add(b.mesh)
    return b
  })
  const dirIn = V(0.35, 0, 0.94).normalize()
  ;[11, 12].forEach((k, j) => { const b = BO[k], at = BUOYS[j].p; b.p.set(at.x - dirIn.x * (1.7 + b.s.L / 2), 0.85 * b.s.D - b.d0, at.z - dirIn.z * (1.7 + b.s.L / 2)), b.q.copy(headQ(dirIn.x, dirIn.z)) })
  // settle the pontoon and buoys where they float
  PON.forEach(b => b.p.setY(0.45 - b.d0))

  // ---- the lines: elastic, slack until they aren't; drawn as hanging ropes that sag, straighten and trail in the water
  const LINES = [], endP = (e, out) => (e.body ? wp(e.body, e.l.x, e.l.y, e.l.z, out) : out.copy(e.l))
  const RN = 12
  const line = (a, b, slack, k = 30, vis = true) => { const A = endP(a, V()), B = endP(b, V()), l = { a, b, L0: A.distanceTo(B) + slack, k, prev: A.distanceTo(B), vis, x: new Float32Array(RN * 3), xp: new Float32Array(RN * 3) }; for (let n = 0; n < RN; n++) { const u = n / (RN - 1); l.x.set([A.x + (B.x - A.x) * u, A.y + (B.y - A.y) * u, A.z + (B.z - A.z) * u], n * 3) } l.xp.set(l.x); LINES.push(l); return l }
  const toLocal = (b, P) => P.clone().sub(b.p).applyQuaternion(b.q.clone().invert())
  const BOLL = []
  const bollard = P => { if (!BOLL.some(q => q.distanceTo(P) < 0.6)) BOLL.push(P.clone()); return BOLL.find(q => q.distanceTo(P) < 0.6) }
  const cleatB = b => [V(0.44 * b.s.L, b.sheer(0.94) + 0.05, 0), V(-0.44 * b.s.L, b.sheer(0.06) + 0.05, 0)]
  const onQuay = (b, kind, ahead = 1.3) => {   // bow and stern lines to bollards ahead and astern on the quay
    cleatB(b).forEach((cl, e) => { const P = wp(b, cl.x, cl.y, cl.z, V()), fw = V(1, 0, 0).applyQuaternion(b.q).multiplyScalar(e ? -ahead : ahead); P.add(fw)
      const Q = kind === 'back' ? V(P.x, QY, QB - 0.45) : kind === 'left' ? V(QL - 0.45, QY, P.z) : V(QR + 0.45, QY, P.z), bo = bollard(Q)
      line({ body: b, l: cl }, { body: null, l: V(bo.x, QY + 0.42, bo.z) }, r2(0.2, 0.45)) }) }
  const onPontoon = (b, west) => cleatB(b).forEach((cl, e) => { const P = wp(b, cl.x, cl.y, cl.z, V()); P.z = Math.min(Math.max(P.z + (e ? -0.6 : 0.6), PZ0 + 0.2), secZ(NSEC - 1) + SL / 2 - 0.2), (P.x = PX + (west ? -1 : 1) * (SB / 2 - 0.12)), (P.y = 0.45 - 0.3 + 0.16)
    const sec = PON.reduce((a, s) => (Math.abs(s.p.z - P.z) < Math.abs(a.p.z - P.z) ? s : a)), lc = toLocal(sec, P)
    sec.pp(new THREE.BoxGeometry(0.26, 0.04, 0.07).translate(lc.x, 0.15, lc.z), iron), sec.pp(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 6).translate(lc.x, 0.13, lc.z), iron)
    line({ body: b, l: cl }, { body: sec, l: V(lc.x, 0.17, lc.z) }, r2(0.15, 0.3)) })
  const rafted = (o, b) => cleatB(o).forEach((cl, e) => { const P = wp(o, cl.x, cl.y, cl.z, V()), lb = toLocal(b, P), u = e ? 0.25 : 0.75, zz = Math.sign(lb.z) * b.hw(u) * 0.9; line({ body: o, l: cl }, { body: b, l: V(b.X(u), b.sheer(u) + 0.04, zz) }, 0.12) })
  onQuay(BO[0], 'back'), rafted(BO[1], BO[0]), onQuay(BO[2], 'back', 1.0), onPontoon(BO[3], true), onPontoon(BO[4], true), onPontoon(BO[5], false), onPontoon(BO[6], false)
  onQuay(BO[7], 'left'), onQuay(BO[8], 'left'), rafted(BO[9], BO[8]), onQuay(BO[10], 'mole', 1.0)
  ;[11, 12].forEach((k, j) => { line({ body: BO[k], l: cleatB(BO[k])[0] }, { body: BUOYS[j], l: V(0, 0.33, 0) }, 0.35); line({ body: BUOYS[j], l: V(0, -0.3, 0) }, { body: null, l: V(BUOYS[j].p.x, -4, BUOYS[j].p.z) }, 0.7, 30, false) })
  for (const P of [V(-6.2, 0, QB - 0.45), V(6.0, 0, QB - 0.45), V(QL - 0.45, 0, 8.5), V(QL - 0.45, 0, 11)]) bollard(P)
  const bolG = new THREE.LatheGeometry([[0.001, 0], [0.2, 0], [0.2, 0.05], [0.14, 0.1], [0.13, 0.33], [0.2, 0.4], [0.21, 0.47], [0.15, 0.52], [0.001, 0.53]].map(([a, b]) => new THREE.Vector2(a, b)), 14)
  BOLL.forEach(P => { put(bolG.clone().translate(P.x, QY, P.z), iron), put(lumpG(0.16, 0.06, 0.16).translate(P.x, QY + 0.53, P.z), snowM) })
  const lineF = (l, dt) => { const A = endP(l.a, _a), B = endP(l.b, _e), d = _b.subVectors(B, A), len = d.length(), rate = (len - l.prev) / dt; l.prev = len; if (len <= l.L0) return
    const m = Math.min(l.a.body ? l.a.body.m : 1e9, l.b.body ? l.b.body.m : 1e9), T = Math.max(0, l.k * m * (len - l.L0) + 2 * 0.5 * Math.sqrt(l.k) * m * rate); d.multiplyScalar(T / len)
    if (l.a.body) applyF(l.a.body, A, d); if (l.b.body) applyF(l.b.body, B, d.negate()) }
  // the pontoon's hinges and piles
  const spring = (b1, l1, b2, l2, k) => { const P1 = wp(b1, l1.x, l1.y, l1.z, _a), P2 = wp(b2, l2.x, l2.y, l2.z, _e), v1 = pv(b1, P1, V1), v2 = pv(b2, P2, V2), m = Math.min(b1.m, b2.m); FF.subVectors(P2, P1).multiplyScalar(k * m).addScaledVector(v2.sub(v1), 2 * 0.25 * Math.sqrt(k) * m); applyF(b1, P1, FF); applyF(b2, P2, FF.negate()) }
  const HJ = []; for (let j = 0; j < NSEC - 1; j++) for (const z of [-SB / 2, SB / 2]) HJ.push([PON[j], V(SL / 2 + 0.05, 0.05, z), PON[j + 1], V(-SL / 2 - 0.05, 0.05, z)])

  // ---- ice: plates and brash drifting on the swell, pushed down its slopes, nudged by the wind, shoved by the hulls
  const FL = []
  for (let k = 0; k < 900 && FL.length < 60; k++) { const big = FL.length < 22, x = r2(-6.5, 13), z = r2(-4.5, 12), r = big ? r2(0.28, 0.6) : r2(0.08, 0.2); if (land(x, z) || BODIES.some(b => b.p.distanceTo(V(x, b.p.y, z)) < b.R + r + 0.2) || FL.some(f => Math.hypot(f.p.x - x, f.p.z - z) < f.r + r + 0.05)) continue; FL.push({ p: V(x, 0, z), v: V(), F: V(), r, m: Math.PI * r * r * 0.12, rot: r2(TAU), w: r2(-0.1, 0.1) }) }
  const floeG = (() => { const g = new THREE.CylinderGeometry(1, 0.9, 0.14, 11, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), rr = 0.82 + 0.12 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 7); p.setXYZ(i, p.getX(i) * rr, p.getY(i) + (p.getY(i) > 0 ? 0.02 * Math.sin(a * 5) : 0), p.getZ(i) * rr) } const ng = g.toNonIndexed(); ng.computeVertexNormals(); const c = [], q = ng.attributes.position, nn = ng.attributes.normal; for (let i = 0; i < q.count; i++) nn.getY(i) > 0.7 ? c.push(0.42, 0.46, 0.55) : c.push(0.12, 0.22, 0.28); ng.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return ng })()
  const floes = new THREE.InstancedMesh(floeG, M(0xffffff, 0.55, { vertexColors: true }), FL.length); scene.add(floes)
  FL.forEach((f, i) => floes.setColorAt(i, new THREE.Color().setScalar(r2(0.45, 0.7))))

  // ---- contacts: circles at the waterline against each other, the walls, the mole's head, the piles
  const velAt = (o, P, out) => (o.isBody ? pv(o, P, out) : out.copy(o.v))
  const pushAt = (o, P, f) => (o.isBody ? applyF(o, P, f) : o.F.add(f))
  const touch = (o1, x1, z1, r1, o2, x2, z2, r2_, y, k) => {
    const dx = x2 - x1, dz = z2 - z1, l2 = dx * dx + dz * dz, rr = r1 + r2_; if (l2 >= rr * rr || l2 < 1e-8) return
    const l = Math.sqrt(l2), pen = rr - l, nx = dx / l, nz = dz / l, m = o2 ? Math.min(o1.m, o2.m) : o1.m
    CP.set(x1 + nx * (r1 - pen / 2), y, z1 + nz * (r1 - pen / 2)); velAt(o1, CP, V1); o2 ? velAt(o2, CP, V2) : V2.set(0, 0, 0)
    const rx = V2.x - V1.x, rz = V2.z - V1.z, vn = rx * nx + rz * nz, Fn = k * m * pen - 1.2 * Math.sqrt(k) * m * vn; if (Fn <= 0) return
    FF.set(nx * Fn - (rx - vn * nx) * m * 0.6, 0, nz * Fn - (rz - vn * nz) * m * 0.6); if (o2) pushAt(o2, CP, FF); FF.negate(); pushAt(o1, CP, FF)
  }
  const wallT = (o, x, z, r, y, nx, nz, dist, k) => { const pen = r - dist; if (pen <= 0) return; CP.set(x - nx * dist, y, z - nz * dist); velAt(o, CP, V1); const vn = V1.x * nx + V1.z * nz, Fn = k * o.m * pen - 1.2 * Math.sqrt(k) * o.m * vn; if (Fn <= 0) return; FF.set(nx * Fn - (V1.x - vn * nx) * o.m * 0.6, 0, nz * Fn - (V1.z - vn * nz) * o.m * 0.6); pushAt(o, CP, FF) }
  const PILES = PON.map(b => b.pile)
  const walls = (o, x, z, r, y, pile) => {
    wallT(o, x, z, r, y, 0, 1, z - QB, 60), wallT(o, x, z, r, y, 1, 0, x - QL, 60); if (z < ME) wallT(o, x, z, r, y, -1, 0, QR - x, 60)
    touch(o, x, z, r, null, QR + 1.3, ME, 1.3, y, 60); if (pile) for (const P of PILES) touch(o, x, z, r, null, P.x, P.z, 0.15, y, 60)
  }

  // ---- the lantern pendulums and the crane hook: points on a string from a hook that moves (Verlet, so the boat's lurches swing them)
  const pend = (x, xp, H, len, dt, W, kw) => { const vx = (x.x - xp.x) * 0.996, vy = (x.y - xp.y) * 0.996, vz = (x.z - xp.z) * 0.996; xp.copy(x); x.x += vx + W.x * kw * dt * dt, (x.y += vy - G * dt * dt), (x.z += vz + W.z * kw * dt * dt); _d.subVectors(x, H); x.copy(H).addScaledVector(_d, len / (_d.length() || 1)) }
  const HOOK = TIP.clone().add(V(0, -1.7, 0)), HOOKP = HOOK.clone()

  // ---- snow off the crane's jib, twice a loop: a lump falls, and where it hits the water it splashes and rings out
  const CLUMPS = [], NP = 500, SPp = new Float32Array(NP * 3), SPv = new Float32Array(NP * 3), SPa = new Float32Array(NP)
  const splash = (x, z, n, s) => { for (let k = 0, j = 0; k < NP && j < n; k++) if (SPa[k] <= 0) { const a = r2(TAU), u = r2(0.3, 1.4) * s; SPp.set([x + Math.cos(a) * 0.1, hAt(x, z), z + Math.sin(a) * 0.1], k * 3), SPv.set([Math.cos(a) * u, r2(1.2, 3.4) * s, Math.sin(a) * u], k * 3), (SPa[k] = r2(0.8, 1.6)), j++ } }
  const spray = (x, y, z, dx, dz, n) => { for (let k = 0, j = 0; k < NP && j < n; k++) if (SPa[k] <= 0) { const u = r2(0.8, 2.6); SPp.set([x + r2(-0.25, 0.25), y + r2(0.05), z + r2(-0.25, 0.25)], k * 3), SPv.set([dx * u + r2(-0.5, 0.5), r2(1.2, 3), dz * u + r2(-0.5, 0.5)], k * 3), (SPa[k] = r2(0.9, 1.6)), j++ } }
  const EVENTS = [[0.14, 0], [0.62, 1]]
  let STIR = null, GRAB = null

  // ---- one step of the world: the bodies in two substeps, then the ice, the water, the ropes, the splashes
  let simT = -LOOP, primed = false, drift = 0
  const fired = new Set()
  const fp = (b, f) => { for (let j = 0; j < b.FP.length; j += 3) { const P = wp(b, b.FP[j], b.FP[j + 1], b.FP[j + 2], _a); f(P.x, P.z, b.FPd) } }
  const PONFP = Float32Array.from(Array.from({ length: 10 * 7 }, (_, k) => [-0.9 + (k % 10) * 0.2, -0.45, -0.6 + Math.floor(k / 10) * 0.2]).flat())
  PON.forEach(b => (b.FP = PONFP)), BODIES.forEach(b => (b.FPd = b.pont ? 0.3 : b.s ? 0.5 * b.s.D : 0.2))
  const prime = () => { BODIES.forEach(b => fp(b, splat)), OCP.set(OC), OC.fill(0), (primed = true) }
  const step = () => {
    const t = simT, cyc = Math.floor(t / LOOP), ph = t / LOOP - cyc
    for (const [at, k] of EVENTS) { const key = cyc + ':' + k; if (ph >= at && !fired.has(key)) fired.add(key), CLUMPS.push({ t0: cyc * LOOP + at * LOOP, x: TIP.x + r2(-0.15, 0.15), y0: TIP.y + 0.05, z: TIP.z - r2(0.1, 0.5), hit: false }) }
    const W = wind(t); drift += W.length() * DTW
    for (let sub = 0; sub < 2; sub++) {
      const dt = DTW / 2
      for (const b of BODIES) { forces(b, t); b.cw.forEach((c, j) => { const q = _a.set(b.CL[j][0], 0, b.CL[j][1]).applyQuaternion(b.q); c[0] = b.p.x + q.x, (c[1] = b.p.z + q.z), (c[2] = b.CL[j][2]) }) }
      for (const l of LINES) lineF(l, dt)
      for (const [b1, l1, b2, l2] of HJ) spring(b1, l1, b2, l2, 120)
      for (const b of PON) { const v = pv(b, b.p, V1); FF.set((b.pile.x - b.p.x) * 200 * b.m - v.x * 20 * b.m, 0, (b.pile.z - b.p.z) * 200 * b.m - v.z * 20 * b.m); applyF(b, b.p, FF) }
      { const P = wp(PON[0], GA.x, GA.y, GA.z, _e); applyF(PON[0], P, FF.set(0, -G * PON[0].m * 0.25, 0)) }   // the gangway's weight on the first section
      for (let i = 0; i < BODIES.length; i++) { const b = BODIES[i]
        for (const c of b.cw) walls(b, c[0], c[1], c[2], b.p.y, !b.pont)
        for (let j = i + 1; j < BODIES.length; j++) { const o = BODIES[j]; if ((b.pont && o.pont) || b.p.distanceTo(o.p) > b.R + o.R) continue; for (const c of b.cw) for (const e of o.cw) touch(b, c[0], c[1], c[2], o, e[0], e[1], e[2], (b.p.y + o.p.y) / 2, 50) }
        for (const f of FL) { if (Math.abs(f.p.x - b.p.x) > b.R + f.r || Math.abs(f.p.z - b.p.z) > b.R + f.r) continue; for (const c of b.cw) touch(b, c[0], c[1], c[2], f, f.p.x, f.p.z, f.r * 0.85, b.p.y, 40) } }
      if (GRAB) { const b = GRAB.b, P = wp(b, GRAB.l.x, GRAB.l.y, GRAB.l.z, _e), v = pv(b, P, V1); FF.set((GRAB.to.x - P.x) * 10 * b.m - v.x * 4 * b.m, 0, (GRAB.to.z - P.z) * 10 * b.m - v.z * 4 * b.m); const mag = FF.length(); if (mag > 5 * b.m) FF.multiplyScalar((5 * b.m) / mag); applyF(b, P.setY(b.p.y - 0.1), FF) }   // hauled at the waterline, as you would
      for (const b of BODIES) integ(b, dt)
      for (const b of BO) pend(b.lx, b.lxp, wp(b, b.hook.x, b.hook.y, b.hook.z, _e), 0.2, dt, W, 0.5)
      pend(HOOK, HOOKP, TIP, 1.7, dt, W, 0.15)
    }
    // the ice
    for (const f of FL) f.F.multiplyScalar(0.5)   // the hulls' shoves came in over two substeps
    for (let i = 0; i < FL.length; i++) { const f = FL[i], gx = (hAt(f.p.x + 0.25, f.p.z) - hAt(f.p.x - 0.25, f.p.z)) / 0.5, gz = (hAt(f.p.x, f.p.z + 0.25) - hAt(f.p.x, f.p.z - 0.25)) / 0.5
      f.F.x += (-gx * G * 0.6 + W.x * 0.015 - f.v.x * 0.5) * f.m, (f.F.z += (-gz * G * 0.6 + W.z * 0.015 - f.v.z * 0.5) * f.m)
      walls(f, f.p.x, f.p.z, f.r, 0, true); if (f.p.z > 13) f.F.z -= (f.p.z - 13) * 20 * f.m; if (f.p.x > 15) f.F.x -= (f.p.x - 15) * 20 * f.m
      for (let j = i + 1; j < FL.length; j++) { const g = FL[j]; if (Math.abs(g.p.x - f.p.x) < f.r + g.r && Math.abs(g.p.z - f.p.z) < f.r + g.r) touch(f, f.p.x, f.p.z, f.r * 0.9, g, g.p.x, g.p.z, g.r * 0.9, 0, 30) } }
    for (const f of FL) { f.v.addScaledVector(f.F, DTW / f.m), f.F.set(0, 0, 0), f.p.addScaledVector(f.v, DTW), (f.rot += f.w * DTW), (f.w *= 0.998) }
    // the water: the hulls' footprints, a hand dragged through it, then the wave equation
    if (!primed) prime()
    for (const b of BODIES) fp(b, splat)
    if (STIR) for (const [dx, dz, w] of [[0, 0, 1], [0.2, 0, 0.5], [-0.2, 0, 0.5], [0, 0.2, 0.5], [0, -0.2, 0.5]]) splat(STIR.x + dx, STIR.z + dz, 0.16 * w)
    for (const c of CLUMPS) if (!c.hit && simT >= c.t0 + Math.sqrt((2 * c.y0) / G)) { c.hit = true, drop(c.x, c.z, 0.32, 0.38), splash(c.x, c.z, 70, 1) }
    while (CLUMPS.length && CLUMPS[0].hit && simT - CLUMPS[0].t0 > 4) CLUMPS.shift()
    waveStep(t)
    // the ropes
    for (const l of LINES) { if (!l.vis) continue; const A = endP(l.a, _a), B = endP(l.b, _e), x = l.x, xp = l.xp
      for (let n = 1; n < RN - 1; n++) { const j = n * 3; for (let c = 0; c < 3; c++) { const v = (x[j + c] - xp[j + c]) * 0.97; xp[j + c] = x[j + c], (x[j + c] += v) } x[j + 1] -= G * DTW * DTW; const h = hAt(x[j], x[j + 2]); if (x[j + 1] < h) (x[j + 1] += (h - x[j + 1]) * 0.4), (xp[j] = x[j]), (xp[j + 2] = x[j + 2]) }
      x.set([A.x, A.y, A.z], 0), x.set([B.x, B.y, B.z], (RN - 1) * 3); const seg = Math.max(l.L0, A.distanceTo(B)) / (RN - 1)
      for (let it = 0; it < 6; it++) for (let n = 0; n < RN - 1; n++) { const a = n * 3, b = a + 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], d = Math.hypot(dx, dy, dz) || 1, e = (d - seg) / d, wa = n === 0 ? 0 : n === RN - 2 ? 1 : 0.5, wb = n === 0 ? 1 : n === RN - 2 ? 0 : 0.5; x[a] += dx * e * wa, (x[a + 1] += dy * e * wa), (x[a + 2] += dz * e * wa), (x[b] -= dx * e * wb), (x[b + 1] -= dy * e * wb), (x[b + 2] -= dz * e * wb) } }
    // the splashes
    for (let k = 0; k < NP; k++) { if (SPa[k] <= 0) continue; const j = k * 3; SPv[j + 1] -= G * DTW; for (let c = 0; c < 3; c++) SPp[j + c] += SPv[j + c] * DTW; SPa[k] -= DTW; if (SPv[j + 1] < 0 && SPp[j + 1] < (land(SPp[j], SPp[j + 2]) ? QY + 0.08 : hAt(SPp[j], SPp[j + 2]))) SPa[k] = 0 }
    simT += DTW
  }
  // hang the lanterns at their hooks and let it all settle for a loop
  BO.forEach(b => { const H = wp(b, b.hook.x, b.hook.y, b.hook.z, V()); b.lx.copy(H).y -= 0.2, b.lxp.copy(b.lx) })
  while (simT < 0) step()

  // ---- the water: a mirror, bent by the wave field (and a little chop the grid's too coarse for), glints of every lamp in it,
  //      a skin of grease ice along the walls
  const HT = new THREE.DataTexture(H, NX, NZ, THREE.RedFormat, THREE.FloatType); HT.magFilter = HT.minFilter = THREE.LinearFilter, (HT.needsUpdate = true)
  const water = new Reflector(new THREE.PlaneGeometry(90, 70), { textureWidth: 1024, textureHeight: 1024, color: 0x808080 })
  const SENV = { value: 1 }
  Object.assign(water.material.uniforms, { time: U.time, haze: U.haze, HT: { value: HT }, senv: SENV, LP: LPu, LI: LIu, LC })
  const f4 = v => v.toFixed(4)
  const WGLSL = `uniform sampler2D HT; uniform float senv;
    float sw(vec2 p){ float h = 0.; ${SW.map(w => `h += ${f4(w.a)} * sin(${f4(w.k)} * dot(vec2(${f4(w.dx)}, ${f4(w.dz)}), p) - ${w.w.toFixed(5)} * time);`).join(' ')} return h * senv; }
    float wh(vec2 p){ vec2 g = (p - vec2(${f4(X0)}, ${f4(Z0)})) / vec2(${f4((NX - 1) * DX)}, ${f4((NZ - 1) * DX)});
      if (g.x < 0. || g.y < 0. || g.x > 1. || g.y > 1.) return sw(p); return texture2D(HT, (g * vec2(${NX - 1}., ${NZ - 1}.) + .5) / vec2(${NX}., ${NZ}.)).r; }`
  water.material.vertexShader = water.material.vertexShader.replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec3 vW;').replace('vUv = textureMatrix * vec4( position, 1.0 );', 'vUv = textureMatrix * vec4( position, 1.0 ); vW = (modelMatrix * vec4(position, 1.)).xyz;')
  water.material.fragmentShader = noise + LIGHT + water.material.fragmentShader.replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec3 vW; uniform float time; uniform vec3 haze;\n' + WGLSL)
    .replace('vec4 base = texture2DProj( tDiffuse, vUv );', `vec2 st = vUv.xy / vUv.w, p = vW.xz; float e = ${DX.toFixed(2)};
      vec3 Nn = normalize(vec3(-(wh(p + vec2(e, 0.)) - wh(p - vec2(e, 0.))) / (2. * e) * 2.4, 1., -(wh(p + vec2(0., e)) - wh(p - vec2(0., e))) / (2. * e) * 2.4));
      // grease ice along the walls and in the corners: duller, paler, cracked
      float dw = min(min(p.y - ${f4(QB)}, p.x - ${f4(QL)}), p.y < ${f4(ME)} ? ${f4(QR)} - p.x : 99.); dw = min(dw, length(p - vec2(${f4(QR + 1.3)}, ${f4(ME)})) - 1.3);
      float ice = smoothstep(.45, .7, snoise(vec3(p * .5, 1.)) * .35 + .62 - dw * .16) * smoothstep(-.02, .05, dw);
      vec2 dr = time * vec2(-.25, -.12);
      Nn = normalize(Nn + (1. - ice) * (vec3(snoise(vec3(p * 2.2 + dr, time * .5)), 0., snoise(vec3(p * 2.2 + 9. + dr, time * .5))) * .055 + vec3(snoise(vec3(p * 7. + dr * 2., time * 1.2)), 0., snoise(vec3(p * 7. + 3. + dr * 2., time * 1.2))) * .022));
      vec3 Vd = normalize(cameraPosition - vW); float F = .02 + .98 * pow(clamp(1. - dot(Nn, Vd), 0., 1.), 5.);
      vec2 off = Nn.xz * vec2(.045, .09) / (1. + length(cameraPosition - vW) * .04);
      vec4 base = vec4(0.); for (int k = -2; k <= 2; k++) base += texture2D(tDiffuse, st + off + vec2(0., float(k) * .0022)) / 5.;`)
    .replace('gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );', `vec3 c = base.rgb * (F * .55 + .01) * (1. - ice * .65) + haze * .005;
      // every lamp glints in the chop: a broken column of light down the water toward you
      vec3 gl = vec3(0.); for (int i = 0; i < ${NL}; i++){ vec3 L = LP[i] - vW; float r2 = dot(L, L); vec3 Hh = normalize(L * inversesqrt(r2) + Vd); gl += LC[i] * LI[i] * (i < ${N} ? pow(max(dot(Nn, Hh), 0.), 700.) : .4 * pow(max(dot(Nn, Hh), 0.), 900.)) / (1. + r2 * .06); }
      c += gl * 1.1 * (1. - ice * .8);
      float cr = 1. - smoothstep(.0, .05, abs(snoise(vec3(p * 1.7, 4.))));
      c += ice * (vec3(.012, .015, .022) + lamps(vW + vec3(0., .05, 0.), vec3(0., 1., 0.), .2) * .035) * (1. - cr * .5);
      c += lamps(vW - vec3(0., .5, 0.), vec3(0., 1., 0.), .5) * .0025;
      float fd = length(vW - cameraPosition); c = mix(c, haze * .02, 1. - exp(-max(fd - 28., 0.) * .03));
      gl_FragColor = vec4(c, 1.);`)
  water.rotation.x = -Math.PI / 2, water.position.set(4, 0, 6), (water.renderOrder = 2), scene.add(water)

  // ---- the snow on the quays: a layer over the cobbles, deep in drifts against the house fronts, thinning to the edge;
  //      SM holds what the shovel has dug out (negative) and thrown aside (positive)
  const SX0 = -18, SZ0 = QB - 3.6, DS = 0.1, SNX = 361, SNZ = Math.round((16.5 - SZ0) / DS) + 1, SM = new Float32Array(SNX * SNZ)
  const MT = new THREE.DataTexture(SM, SNX, SNZ, THREE.RedFormat, THREE.FloatType); MT.magFilter = MT.minFilter = THREE.LinearFilter, (MT.needsUpdate = true)
  const driftAt = (x, z) => { const near = Math.max(0, Math.min(z < QB - 0.6 ? z - (QB - 3.4) : 99, x < QL - 0.6 ? x - (QL - 3.4) : 99)); return 0.75 + 0.25 * Math.sin(x * 1.3 + z * 0.7) * Math.sin(z * 1.9 - x * 0.4) + 0.6 * Math.exp(-near / 0.6) }
  const inStrip = (x, z) => (z < QB - 0.6 && z > QB - 3.4 && Math.abs(x) < 17.5) || (x < QL - 0.6 && x > QL - 3.4 && z >= QB - 0.62 && z < 16) || (x > QR + 0.62 && x < QR + 2.6 && z > QB && z < ME)
  const SG = [[0, QB - 1.985, 35, 2.73, 350, 27, 'z+'], [QL - 1.985, (QB - 0.62 + 16) / 2, 2.73, 16.62, 27, 166, 'x+'], [QR + 1.61, (QB + ME) / 2, 1.98, ME - QB, 20, 60, 'x-']].map(([cx, cz, w, d, nx, nz, side]) => {
    const g = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2).translate(cx, 0, cz), p = g.attributes.position, e = []
    for (let i = 0; i < p.count; i++) e.push(side === 'z+' ? cz + d / 2 - p.getZ(i) : side === 'x+' ? cx + w / 2 - p.getX(i) : p.getX(i) - (cx - w / 2))
    g.setAttribute('edge', new THREE.Float32BufferAttribute(e, 1)); return g.toNonIndexed() })
  const f1 = v => v.toFixed(3)
  const DRG = `float dr(vec2 p){ float near = max(0., min(p.y < ${f1(QB - 0.6)} ? p.y - ${f1(QB - 3.4)} : 99., p.x < ${f1(QL - 0.6)} ? p.x - ${f1(QL - 3.4)} : 99.)); return .75 + .25 * sin(p.x * 1.3 + p.y * .7) * sin(p.y * 1.9 - p.x * .4) + .6 * exp(-near / .6); }
    float dep(vec2 p){ vec2 uv = (vec2((p.x - ${f1(SX0)}) / ${f1(DS)}, (p.y - ${f1(SZ0)}) / ${f1(DS)}) + .5) / vec2(${SNX}., ${SNZ}.); return max(0., base * dr(p) + texture2D(MT, uv).r); }`
  scene.add(new THREE.Mesh(mergeGeometries(SG), new THREE.ShaderMaterial({ uniforms: { ...U, LP: LPu, LI: LIu, LC, MT: { value: MT }, base: SNBU },
    vertexShader: `uniform sampler2D MT; uniform float base; attribute float edge; varying vec3 vW, vN; varying float vD; ${DRG}
      void main(){ vec2 p = position.xz; float tp = smoothstep(0., .35, edge), e = .1, d = dep(p) * tp;
        float dx = dep(p + vec2(e, 0.)) - dep(p - vec2(e, 0.)), dz = dep(p + vec2(0., e)) - dep(p - vec2(0., e));
        vN = normalize(vec3(-dx * tp / (2. * e), 1., -dz * tp / (2. * e))); vD = d; vW = vec3(p.x, ${f1(QY)} + .012 + d, p.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: LIGHT + `uniform vec3 haze; varying vec3 vW, vN; varying float vD; float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ if (vD < .006) discard; vec3 N = normalize(vN), Vd = normalize(cameraPosition - vW);
        vec3 c = vec3(.022, .027, .042) * (.55 + .45 * N.y) + lamps(vW, N, .3) * vec3(.82, .86, .95) * .2;
        c += step(.993, h2(floor(vW.xz * 70.) + floor(dot(Vd, vec3(3., 5., 7.)) * 2.))) * lamps(vW, N, 1.) * .8;   // crystals catching the light
        c *= smoothstep(.006, .04, vD) * .35 + .65;
        float fd = length(vW - cameraPosition); c = mix(c, haze * .02, 1. - exp(-max(fd - 28., 0.) * .03));
        gl_FragColor = vec4(c, 1.); }` })))
  // the shovel: clear a round patch, throw it aside (away from you) onto a ridge, a spray of it in the air
  const shovel = (x, z, dx, dz) => { const r = 0.5, n0 = Math.ceil((r + 0.7) / DS), ci = Math.round((x - SX0) / DS), ck = Math.round((z - SZ0) / DS), rim = []; let got = 0
    for (let k = ck - n0; k <= ck + n0; k++) for (let i = ci - n0; i <= ci + n0; i++) { if (i < 0 || k < 0 || i >= SNX || k >= SNZ) continue; const cx = SX0 + i * DS, cz = SZ0 + k * DS; if (!inStrip(cx, cz)) continue; const ox = cx - x, oz = cz - z, d = Math.hypot(ox, oz), c = k * SNX + i
      if (d < r) { const dep = Math.max(0, SNB * driftAt(cx, cz) + SM[c]); got += dep, (SM[c] -= dep) } else if (d < r + 0.6 && ox * dx + oz * dz > d * 0.3) rim.push(c) }
    for (const c of rim) SM[c] += (got / Math.max(rim.length, 1)) * 0.9
    MT.needsUpdate = true; spray(x, QY + 0.1, z, dx, dz, Math.min(45, 6 + got * 3)) }
  const digOut = b => { if (b.f0 === undefined) return; const f = fillOf(b); b.f0 = SNB; if (f < 0.01) return; const P = wp(b, 0, 0.3, 0, V()), sd = V(0, 0, r2() < 0.5 ? -1 : 1).applyQuaternion(b.q); spray(P.x, P.y, P.z, sd.x, sd.z, Math.min(60, 12 + f * 150)) }

  // ---- sky: dark, a lot of stars
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(500, 200), new THREE.ShaderMaterial({ uniforms: { ...U }, depthWrite: false, fog: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 haze, ink; varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec2 q = vUv * vec2(500., 200.); vec3 c = mix(haze * .07 + vec3(.012, .016, .03), vec3(.003, .005, .012), smoothstep(.1, .6, vUv.y));
        vec2 cl = floor(q * 1.2); c += ink * step(.992, h(cl)) * h(cl + 3.) * .4 * smoothstep(.25, .45, vUv.y); gl_FragColor = vec4(c, 1.); }` }))
  sky.position.set(0, 30, -160), scene.add(sky)

  // ---- the gangway (hinged on the quay, its foot rolling on the pontoon), the crane hook and its wire, the ropes, the falling snow lump
  const gang = new THREE.Group(); scene.add(gang)
  const GL = HINGE.distanceTo(wp(PON[0], GA.x, GA.y, GA.z, V()))
  { const gp = new Map(), pp = (g, m) => { if (!gp.has(m)) gp.set(m, []); gp.get(m).push(g.index ? g.toNonIndexed() : g) }
    for (let z = 0.1; z < GL; z += 0.22) pp(new THREE.BoxGeometry(0.85, 0.035, 0.08).translate(0, 0.02, z), wood)
    for (const x of [-0.45, 0.45]) { pp(new THREE.BoxGeometry(0.06, 0.14, GL).translate(x, 0, GL / 2), darkWood), pp(new THREE.CylinderGeometry(0.02, 0.02, GL, 6).rotateX(Math.PI / 2).translate(x, 0.85, GL / 2), iron); for (let z = 0.15; z < GL; z += 0.7) pp(new THREE.CylinderGeometry(0.018, 0.018, 0.85, 5).translate(x, 0.42, z), iron) }
    pp(lumpG(0.3, 0.03, GL * 0.35).translate(0.1, 0.05, GL * 0.45), snowM)
    gp.forEach((gs, m) => gang.add(new THREE.Mesh(mergeGeometries(gs), m))) }
  PON.forEach(b => { b.mesh = new THREE.Group(); b.parts.forEach((gs, m) => b.mesh.add(new THREE.Mesh(mergeGeometries(gs), m))); b.snowBox = new THREE.Mesh(new THREE.BoxGeometry(SL - 0.08, 1, SB - 0.08).translate(0, 0.5, 0), freshM); b.snowBox.position.y = 0.12, b.mesh.add(b.snowBox); scene.add(b.mesh) })
  const hookM = new THREE.Group(); hookM.add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.1).translate(0, 0.1, 0), iron), new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 5, 10, Math.PI * 1.4).rotateZ(Math.PI * 0.9).translate(0, -0.05, 0), iron)); scene.add(hookM)
  const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 4).translate(0, 0.5, 0), iron); scene.add(wire)
  const ropeI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.017, 0.017, 1, 5, 1, true), ropeM, LINES.filter(l => l.vis).length * (RN - 1)); ropeI.frustumCulled = false, scene.add(ropeI)
  const clumpM = new THREE.Mesh(lumpG(0.18, 0.14, 0.16), snowM); scene.add(clumpM)

  // ---- halos round the lanterns, falling snow lit by them, the spray of the splashes
  const hgeo = new THREE.BufferGeometry(); hgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NL * 3), 3)), hgeo.setAttribute('k', new THREE.BufferAttribute(new Float32Array(NL).map((_, i) => i), 1)); for (let i = N; i < NL; i++) hgeo.attributes.position.setXYZ(i, ...LPu.value[i].toArray())
  camera.layers.enable(1)   // the halos live on layer 1: the camera sees them, the water's mirror doesn't
  scene.add(Object.assign(new THREE.Points(hgeo, new THREE.ShaderMaterial({ uniforms: { ...U, LI: LIu, LC }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float LI[${NL}]; uniform vec3 LC[${NL}]; uniform vec2 res; attribute float k; varying vec3 vC; void main(){ int i = int(k); vC = LC[i] * LI[i];
      vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = (i < ${N} ? 2.4 : 1.3) * res.y / (2. * .3153 * -mv.z); if (i >= ${N}) vC *= .6; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * (exp(-r * r * 4.) * .16 + exp(-r * r * 50.) * .7), 1.); }' })), { frustumCulled: false })) && scene.children[scene.children.length - 1].layers.set(1)
  const DRIFT = { value: 0 }, NS = 9000, sg = new THREE.BufferGeometry(), sf = new Float32Array(NS * 4)
  for (let i = 0; i < NS; i++) sf.set([r2(-18, 22), r2(), r2(-14, 20), r2(0.5, 1.3)], i * 4)
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3)), sg.setAttribute('f', new THREE.BufferAttribute(sf, 4))
  scene.add(Object.assign(new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { ...U, LP: LPu, LI: LIu, LC, drift: DRIFT }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: LIGHT + `attribute vec4 f; uniform float phase, drift, time; uniform vec2 res; varying vec3 vC;
      void main(){ float Hh = 12., y = Hh - mod((phase * 2. * f.w + f.y) * Hh, Hh);
        float sz = mix(.025, .085, pow(fract(f.y * 91.7), 2.));   // flakes of all sizes, the big ones tumbling more
        vec3 p = vec3(mod(f.x + 18. - drift * .2 * f.w + sin(phase * 6.283 * 3. + f.y * 40.) * .3 + sin(time * 1.7 + f.y * 60.) * sz * 2.5, 40.) - 18., y, f.z - drift * .5 * f.w + cos(time * 1.3 + f.y * 23.) * sz * 2.);
        p.z = mod(p.z + 14., 34.) - 14.;
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(sz * res.y / (2. * .3153 * -mv.z), 1.);
        vC = (vec3(.025, .03, .045) + lamps(p, vec3(0., 1., 0.), 1.) * .5) * smoothstep(1.5, 4., -mv.z); }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false }))
  const spg = new THREE.BufferGeometry(); spg.setAttribute('position', new THREE.BufferAttribute(SPp, 3)), spg.setAttribute('a', new THREE.BufferAttribute(SPa, 1))
  scene.add(Object.assign(new THREE.Points(spg, new THREE.ShaderMaterial({ uniforms: { ...U, LP: LPu, LI: LIu, LC }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: LIGHT + `attribute float a; uniform vec2 res; varying vec3 vC; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv;
      gl_PointSize = a > 0. ? max(.06 * res.y / (2. * .3153 * -mv.z), 1.5) : 0.; vC = (vec3(.04, .05, .07) + lamps(position, vec3(0., 1., 0.), 1.) * .8) * clamp(a * 2., 0., 1.); }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false }))

  // ---- merge the statics, world-space UVs on the textured ones; clear any bad normals
  for (const [m, gs] of BAG) {
    const geo = mergeGeometries(gs), nn = geo.attributes.normal
    for (let i = 0; i < nn.count; i++) { const x = nn.getX(i), y = nn.getY(i), z = nn.getZ(i); if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) || x * x + y * y + z * z < 0.5) nn.setXYZ(i, 0, 1, 0) }
    if (m.map) { const s = m.userData.s || 2, p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) { const ax = Math.abs(nn.getX(i)), ay = Math.abs(nn.getY(i)); ax > 0.6 ? uv.setXY(i, p.getZ(i) / s, p.getY(i) / s) : ay > 0.6 ? uv.setXY(i, p.getX(i) / s, p.getZ(i) / s) : uv.setXY(i, p.getX(i) / s, p.getY(i) / s) } }
    scene.add(new THREE.Mesh(geo, m))
  }

  // ---- the rooms behind the windows
  scene.add(new THREE.Mesh(mergeGeometries(WIN), new THREE.ShaderMaterial({ uniforms: { ...U },
    vertexShader: 'attribute vec4 wd; varying vec2 vUv; varying vec4 vD; varying vec3 vW; void main(){ vUv = uv; vD = wd; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 accent, haze; uniform float time; varying vec2 vUv; varying vec4 vD; varying vec3 vW;
      float hs(float n){ return fract(sin(n) * 43758.5453); }
      void main(){
        float w = vD.x, h = vD.y, sd = vD.z, ry = vD.w;
        vec3 nr = vec3(sin(ry), 0., cos(ry)), rt = vec3(cos(ry), 0., -sin(ry)), d = normalize(vW - cameraPosition);
        vec3 ld = vec3(dot(d, rt), d.y, max(-dot(d, nr), 1e-3)), p0 = vec3((vUv.x - .5) * w, (vUv.y - .5) * h, 0.);
        float RW = w * 2.8, F = -h * .95, Cc = h * .8, RD = w * 3.4;
        float tx = (sign(ld.x) * RW * .5 - p0.x) / (abs(ld.x) > 1e-4 ? ld.x : 1e-4), ty = ((ld.y > 0. ? Cc : F) - p0.y) / (abs(ld.y) > 1e-4 ? ld.y : 1e-4), tz = (RD - p0.z) / ld.z;
        float t = min(min(tx, ty), tz); vec3 P = p0 + ld * t;
        float a1 = hs(sd * 13.1), a2 = hs(sd * 7.7), a3 = hs(sd * 3.3), lit = step(.28, a1);
        vec3 wall = mix(vec3(.5, .4, .3), mix(accent, haze, a2) * .5 + .12, a3 * .7), c;
        if (t == tz) { c = wall * (.85 + .15 * step(.5, fract(P.x * 5. + a2)));   // the back wall: papered, a picture on it
          vec2 q = P.xy - vec2((a2 - .5) * RW * .35, (Cc + F) * .5 + .12 * h);
          if (abs(q.x) < w * .32 && abs(q.y) < h * .22) c = (abs(q.x) > w * .27 || abs(q.y) > h * .17) ? vec3(.3, .2, .1) : mix(vec3(.15, .25, .3), vec3(.5, .4, .28), smoothstep(-.1, .2, q.y + .05 * sin(q.x * 30.)));
          if (abs(P.y - F - h * .55) < .02 && abs(P.x + (a2 - .5) * RW * .3) < w * .5) c = vec3(.25, .16, .08); }
        else if (t == ty) c = ld.y > 0. ? vec3(.55, .5, .45) : vec3(.32, .2, .12) * (.8 + .2 * step(.5, fract(P.x * 5.)));   // ceiling; floorboards
        else c = wall * .8;
        vec3 warm = vec3(1., .7, .42), L = vec3((a3 - .5) * RW * .45, Cc - .25 * h, RD * .45);
        float dl = length(P - L); c *= lit > .5 ? warm * (1.5 / (1. + dl * dl * 1.4)) + .04 : haze * .07;
        c += lit * warm * .5 * exp(-dot(P.xy - L.xy, P.xy - L.xy) * 30.) * step(.5, float(t == ty && ld.y > 0.));   // the bulb's spot on the ceiling
        // something standing in the room: a table, an armchair, a small Christmas tree with its lights, a lamp on a stand
        float tm = (RD * .5 - p0.z) / ld.z;
        if (tm < t) { vec3 Mp = p0 + ld * tm; float x = Mp.x - (a2 - .5) * RW * .3, y = Mp.y - F, sil = 0.; int kind = int(a3 * 4.);
          if (kind == 0) sil = max(step(abs(x), w * .45) * step(h * .58, y) * step(y, h * .66), step(abs(abs(x) - w * .4), w * .035) * step(y, h * .62));
          else if (kind == 1) sil = max(step(length(vec2(x, (y - h * .55) * 1.4)), w * .33), step(abs(x), w * .42) * step(y, h * .45));
          else if (kind == 2) { float u = y / (h * 1.3); sil = step(abs(x), w * .36 * (1. - u)) * step(0., u) * step(u, 1.);
            if (sil > 0. && lit > .5 && hs(floor(x * 26.) + floor(y * 26.) * 7.3 + sd) > .9) { c = mix(vec3(1., .35, .15), vec3(1., .85, .35), hs(floor(y * 26.) + sd)) * 1.4; sil = 0.; } }
          else sil = max(step(length(vec2(x, y - h * 1.05)), w * .17), step(abs(x), w * .03) * step(y, h * 1.05));
          if (sil > 0.) c = lit > .5 ? vec3(.05, .035, .025) + warm * .03 : vec3(.008); }
        // curtains drawn to either side, the light coming through them
        float cur = smoothstep(.3, .33, abs(vUv.x - .5) + .025 * sin(vUv.y * 25. + sd)) * step(.35, a2);
        c = mix(c, mix(accent * .45 + .08, vec3(.55, .18, .12), hs(sd)) * (lit > .5 ? .5 + .15 * sin(vUv.x * 70.) : .04), cur);
        c += haze * .05 * pow(1. - abs(dot(d, nr)), 3.);   // the cold sheen of the glass
        gl_FragColor = vec4(c, 1.); }` })))

  // ---- input
  const ray = new THREE.Ray(), box = new THREE.Box3(), lr = new THREE.Ray(), hit = V(), sp = V(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler()
  const aim = () => { camera.updateMatrixWorld(); ray.origin.copy(camera.position), ray.direction.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize() }
  const onWater = out => (ray.direction.y < -0.01 ? ray.at(-ray.origin.y / ray.direction.y, out) : null)
  const pickLamp = () => { let best = -1, bd = 0.045; BO.forEach((b, i) => { sp.copy(b.lx).project(camera); const d = Math.hypot(sp.x - pointer.x, sp.y - pointer.y); if (d < bd) (bd = d), (best = i) }); return best }
  const pickBody = () => { let best = null, bt = 1e9; for (const b of [...BO, ...PON, ...BUOYS]) { const [L, B, D] = b.dim; qi.copy(b.q).invert(); lr.origin.copy(ray.origin).sub(b.p).applyQuaternion(qi), lr.direction.copy(ray.direction).applyQuaternion(qi); box.min.set(-L / 2, -D * 0.7, -B / 2), box.max.set(L / 2, b.pont ? 0.2 : 0.5 + (b.s?.cabin ? 0.6 : 0), B / 2); if (lr.intersectBox(box, hit)) { const t = hit.distanceTo(lr.origin); if (t < bt) (bt = t), (best = { b, l: hit.clone() }) } } return best }
  let downAt = 0, downP = new THREE.Vector2(), down = false, SHOV = null
  const atQuay = out => (ray.direction.y < -0.01 ? ray.at((QY + 0.08 - ray.origin.y) / ray.direction.y, out) : null), away = (P, out) => out.subVectors(P, camera.position).setY(0).normalize()
  if (!REC) {
    addEventListener('pointerdown', () => { down = true, (downAt = performance.now()), downP.copy(pointer); aim()
      const li = pickLamp(); if (li >= 0) { const b = BO[li]; b.lxp.x -= r2(-0.03, 0.03) + 0.025, (b.lxp.z -= r2(-0.03, 0.03)); down = false; return }
      const g = pickBody(); if (g) { GRAB = { b: g.b, l: g.l, to: wp(g.b, g.l.x, g.l.y, g.l.z, V()) }; document.body.style.cursor = 'grabbing'; return }
      const q = atQuay(V()); if (q && inStrip(q.x, q.z)) { const d = away(q, V()); shovel(q.x, q.z, d.x, d.z), (SHOV = q); return }
      const w = onWater(V()); if (w && !land(w.x, w.z)) STIR = w })
    addEventListener('pointerup', () => { down = false; aim(); if (STIR && performance.now() - downAt < 280 && downP.distanceTo(pointer) < 0.02) { drop(STIR.x, STIR.z, 0.22, 0.3), splash(STIR.x, STIR.z, 25, 0.6) } if (GRAB && performance.now() - downAt < 280 && downP.distanceTo(pointer) < 0.02) digOut(GRAB.b); STIR = null, (GRAB = null), (SHOV = null) })
  }
  const up = V(), lq = new THREE.Quaternion()
  return (t, p) => {
    if (!REC && pointer.active) { aim(); if (GRAB) { const w = onWater(V()); if (w) GRAB.to.copy(w) } else if (STIR) { const w = onWater(V()); if (w && !land(w.x, w.z)) STIR.copy(w) } else if (SHOV) { const q = atQuay(V()); if (q && inStrip(q.x, q.z) && q.distanceTo(SHOV) > 0.4) { const d = _a.subVectors(q, SHOV).setY(0).normalize(); shovel(q.x, q.z, d.x, d.z), SHOV.copy(q) } } else { const q = atQuay(V()); document.body.style.cursor = pickLamp() >= 0 || pickBody() || (q && inStrip(q.x, q.z)) ? 'pointer' : '' } }
    if (t < simT - 1) simT = t
    let n = 0; while (simT < t && n++ < 240) step()
    SENV.value = env(t), (DRIFT.value = drift), (HT.needsUpdate = true), (SNB = snowAt(t)), (SNBU.value = SNB), (DUST.value = SNB / 0.25)
    PON.forEach(b => { const f = fillOf(b); b.snowBox.visible = f > 0.005, b.snowBox.scale.set(1, Math.max(f * 0.8, 0.001), 1) })
    BO.forEach((b, i) => {
      b.Gp.position.copy(b.p), b.Gp.quaternion.copy(b.q)
      { const f = fillOf(b), top = b.sheer(0.5) - 0.06, lv = Math.min(-0.55 * b.s.D + 0.02 + f, top), v = Math.pow(Math.max(0.01, (lv + b.s.D) / (b.s.D + b.sheer(0.5))), 1 / 0.7); b.fill.visible = f > 0.01, b.fill.position.y = lv, (b.fill.scale.z = Math.pow(Math.sin((v * Math.PI) / 2), 0.55) * (0.15 + 0.85 * Math.pow(v, 0.25))) }
      const H = wp(b, b.hook.x, b.hook.y, b.hook.z, _a); up.subVectors(H, b.lx).normalize(); b.lan.position.copy(b.lx), b.lan.quaternion.setFromUnitVectors(Y, up)
      const fl = 0.9 + 0.06 * Math.sin(t * 7 + b.seed) * Math.sin(t * 3.3 + b.seed) + 0.04 * Math.sin(t * 17 + b.seed)
      LIu.value[i] = fl, LPu.value[i].copy(b.lx), b.pl.position.copy(b.lx), (b.pl.intensity = 2.6 * fl), hgeo.attributes.position.setXYZ(i, b.lx.x, b.lx.y, b.lx.z)
    })
    hgeo.attributes.position.needsUpdate = true
    PON.forEach(b => (b.mesh.position.copy(b.p), b.mesh.quaternion.copy(b.q))), BUOYS.forEach(b => (b.mesh.position.copy(b.p), b.mesh.quaternion.copy(b.q)))
    { const P = wp(PON[0], GA.x, GA.y, GA.z, _a); gang.position.copy(HINGE), gang.lookAt(P), (gang.scale.z = HINGE.distanceTo(P) / GL) }
    hookM.position.copy(HOOK), hookM.quaternion.setFromUnitVectors(Y, up.subVectors(TIP, HOOK).normalize()), wire.position.copy(HOOK), wire.quaternion.copy(hookM.quaternion), (wire.scale.y = TIP.distanceTo(HOOK))
    let k = 0; for (const l of LINES) { if (!l.vis) continue; for (let j = 0; j < RN - 1; j++) { const a = j * 3; _a.set(l.x[a], l.x[a + 1], l.x[a + 2]), _e.set(l.x[a + 3], l.x[a + 4], l.x[a + 5]); _b.subVectors(_e, _a); const len = _b.length() || 1e-3; lq.setFromUnitVectors(Y, _b.multiplyScalar(1 / len)); ropeI.setMatrixAt(k++, M4.compose(_c.addVectors(_a, _e).multiplyScalar(0.5), lq, _d.set(1, len, 1))) } }
    ropeI.instanceMatrix.needsUpdate = true
    const c = CLUMPS.find(c => !c.hit && t >= c.t0); clumpM.visible = !!c; if (c) clumpM.position.set(c.x, c.y0 - 0.5 * G * (t - c.t0) ** 2, c.z), clumpM.rotation.set(t * 3, t * 2, 0)
    spg.attributes.position.needsUpdate = spg.attributes.a.needsUpdate = true
    FL.forEach((f, i) => { const gx = (hAt(f.p.x + 0.25, f.p.z) - hAt(f.p.x - 0.25, f.p.z)) / 0.5, gz = (hAt(f.p.x, f.p.z + 0.25) - hAt(f.p.x, f.p.z - 0.25)) / 0.5; E.set(gz, f.rot, -gx, 'YXZ'); floes.setMatrixAt(i, M4.compose(_a.set(f.p.x, hAt(f.p.x, f.p.z) - 0.01, f.p.z), Q.setFromEuler(E), _b.set(f.r, f.r < 0.22 ? 0.6 : 1, f.r))) })
    floes.instanceMatrix.needsUpdate = true
  }
}, { loop: LOOP, eye: [0, 9.5, 21], fog: 0.006, bloom: 0.6, poster: 0.5, parallax: 2.2, blend: 3 })
