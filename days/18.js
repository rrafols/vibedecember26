// a · fireworks over the Amstel: New Year's night at the Magere Brug, Amsterdam, and the river frozen.
// The town is the real one: every building within 400 m of the bridge from the 3D BAG (the Dutch national 3D model, its
// roofs measured from the air: LoD 2.2), the rest from OpenStreetMap (the river and the canals, their quays, the bridges,
// the houseboats frozen in, the streets and tram lines under the snow, the trees, the street lamps, the town beyond).
// The facades are drawn on the walls: floors from the BAG's storey count, windows spaced to each wall's width, lit or dark
// room by room. Day 18, eighteen lights: eighteen shells in the air at once at most, each its own light on the town.
import { go, THREE, U, TAU, REC, pointer } from '../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const mergeG = mergeGeometries
import * as AMS from './18.ams.js' // the town: 3D BAG buildings and OpenStreetMap, from spikes/18/osm/gen.py

// ---- the kit: seeded randomness, a transform helper, a geometry bag (merged per material), a night sky, vertex paint
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let sd = 7
const rr = (a = 1, b) => { sd = (sd * 16807) % 2147483647; const u = (sd - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
const seed = s => (sd = s)
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lerp = (a, b, t) => a + (b - a) * t
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? V(s, s, s) : s)

// ---- a bag: static pieces, already placed, merged into one mesh per material
const only = g => { g = g.index ? g.toNonIndexed() : g; const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); if (!g.attributes.normal) g.computeVertexNormals(); o.setAttribute('normal', g.attributes.normal); if (g.attributes.uv) o.setAttribute('uv', g.attributes.uv); else o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (g.attributes.color) o.setAttribute('color', g.attributes.color); return o }
const bag = () => {
  const B = new Map()
  const add = (g, m, mat) => { g = only(g); if (mat) g.applyMatrix4(mat); (B.get(m) || B.set(m, []).get(m)).push(g); return g }
  const build = (parent, o = {}) => {
    const out = []
    for (const [m, gs] of B) {
      const col = gs.some(g => g.attributes.color); if (col) gs.forEach(g => { if (!g.attributes.color) { const c = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(c, 3)) } })
      const mesh = new THREE.Mesh(mergeGeometries(gs), m); mesh.castShadow = o.cast ?? true, (mesh.receiveShadow = o.receive ?? true), parent.add(mesh), out.push(mesh)
    }
    B.clear(); return out
  }
  return { add, build }
}
const sky = (scene, o = {}) => {
  const r = o.r ?? 150, top = new THREE.Color(o.top ?? 0x02040c), hor = new THREE.Color(o.horizon ?? 0x1a2240)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 24), new THREE.ShaderMaterial({
    uniforms: { top: { value: top }, hor: { value: hor }, glow: { value: new THREE.Color(o.glow ?? 0x000000) }, gdir: { value: V(...(o.gdir ?? [0, 0, -1])).normalize() } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform vec3 top, hor, glow, gdir; varying vec3 vD; void main(){ float h = clamp(vD.y, 0., 1.); vec3 c = mix(hor, top, pow(h, .45)); c += glow * pow(max(0., dot(vD, gdir)), 6.) * (1. - h); gl_FragColor = vec4(c, 1.); }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  }))
  dome.renderOrder = -10, scene.add(dome)
  const n = o.stars ?? 2500, p = new Float32Array(n * 3), s = new Float32Array(n)
  seed(o.seed ?? 31); for (let i = 0; i < n; i++) { const u = rr(), v = rr() * 0.92 + 0.08, th = u * TAU, ph = Math.acos(1 - v); p.set([Math.sin(ph) * Math.cos(th) * r * 0.95, Math.cos(ph) * r * 0.95, Math.sin(ph) * Math.sin(th) * r * 0.95], i * 3), (s[i] = Math.pow(rr(), 8) * 3 + 0.4) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)), g.setAttribute('sz', new THREE.BufferAttribute(s, 1))
  const st = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { res: U.res }, vertexShader: `attribute float sz; uniform vec2 res; varying float vS; void main(){ vS = sz; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = sz * res.y / 900.; }`, fragmentShader: `varying float vS; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vec3(.85, .9, 1.) * min(1., vS * .5), smoothstep(.5, 0., r)); }`, transparent: true, depthWrite: false, fog: false }))
  st.renderOrder = -9, scene.add(st)
  return { dome, stars: st }
}
const paint = (g, f) => { const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3), col = new THREE.Color(); for (let i = 0; i < p.count; i++) { f(col, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)); c.set([col.r, col.g, col.b], i * 3) } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g }

const LOOP = 60, NSH = 18, NPR = 36 // eighteen lights; each carried by two shells in turn
const GY = 0.7, ICE = -0.36, MR = 720 // street level, the ice (canal level, NAP −0.4), the reach of the map (m)
const Q = new URLSearchParams(location.search), DBG = Q.has('dbg')
const SNOWC = [0.62, 0.65, 0.72]

const I16 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Int16Array(u.buffer) }
// polygons: [nrings, (n, x, z, …)…]… → [[ring, ring…]…] (rings as [x, z] pairs), scaled by 1/q
const polys = (a, q = 10, pre = 0) => { const out = []; let o = 0; while (o < a.length) { const head = a.subarray(o, o + pre); o += pre; const nr = a[o++], rings = []; for (let r = 0; r < nr; r++) { const n = a[o++], ring = []; for (let k = 0; k < n; k++) ring.push([a[o + 2 * k] / q, a[o + 2 * k + 1] / q]); o += 2 * n; rings.push(ring) } out.push({ head: [...head], rings }) } return out }
const WATER = polys(I16(AMS.WATER)), BRIDGES = polys(I16(AMS.BR), 10, 1), GREEN = polys(I16(AMS.GREEN)), OUTER = polys(I16(AMS.OUT), 5, 1)
const lines = (a, pre) => { const out = []; let o = 0; while (o < a.length) { const n = a[o], head = [...a.subarray(o + 1, o + pre)], p = []; o += pre; for (let k = 0; k < n; k++) p.push([a[o + 2 * k] / 10, a[o + 2 * k + 1] / 10]); o += 2 * n; out.push({ head, p }) } return out }
const ROADS = lines(I16(AMS.RD), 2), TRAMS = lines(I16(AMS.TRAM), 1)
const pairs = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i] / 10, a[i + 1] / 10]); return o }
const TREES = pairs(I16(AMS.TR)), LAMPS = pairs(I16(AMS.LAMP))
const HB = (a => { const o = []; for (let i = 0; i < a.length; i += 5) o.push({ x: a[i] / 10, z: a[i + 1] / 10, L: a[i + 2] / 10, W: a[i + 3] / 10, a: a[i + 4] / 1000 }); return o })(I16(AMS.HB))

// ---- the map as a texture: water (r), streets (g: how much traffic has trodden the snow), parks (b)
const MS = 4096, MASK = document.createElement('canvas'); MASK.width = MASK.height = MS
const px = v => ((v + MR) / (2 * MR)) * MS
{
  const c = MASK.getContext('2d'); c.fillStyle = '#000', c.fillRect(0, 0, MS, MS), (c.globalCompositeOperation = 'lighter')
  const path = rings => { c.beginPath(); for (const r of rings) { r.forEach(([x, z], i) => (i ? c.lineTo(px(x), px(z)) : c.moveTo(px(x), px(z)))), c.closePath() } }
  c.fillStyle = '#f00'; for (const w of WATER) path(w.rings), c.fill('evenodd')
  c.fillStyle = '#00f'; for (const g of GREEN) path(g.rings), c.fill('evenodd')
  c.lineCap = c.lineJoin = 'round'
  const W = [[9, 255], [7.5, 240], [6, 200], [3.5, 150], [5, 90], [2.4, 120], [1.8, 70]], k = MS / (2 * MR)
  for (const { head: [cl], p } of ROADS) { if (cl >= 8) continue; const [w, v] = W[cl]; c.strokeStyle = `rgb(0,${v},0)`, (c.lineWidth = w * k), c.beginPath(), p.forEach(([x, z], i) => (i ? c.lineTo(px(x), px(z)) : c.moveTo(px(x), px(z)))), c.stroke() }
}
const maskData = MASK.getContext('2d').getImageData(0, 0, MS, MS).data
const wet = (x, z) => { const i = Math.round(px(x)), j = Math.round(px(z)); return i < 0 || j < 0 || i >= MS || j >= MS ? 0 : maskData[(j * MS + i) * 4] / 255 }
// the middle of the river at z: the widest stretch of water across
const riverX = z => { let best = [0, 0], s0 = null; for (let x = -250; x <= 250; x += 1) { const w = wet(x, z) > 0.5; if (w && s0 === null) s0 = x; if ((!w || x === 250) && s0 !== null) { if (x - s0 > best[1] - best[0]) best = [s0, x]; s0 = null } } return (best[0] + best[1]) / 2 }

// ---- the fireworks. Everything in closed form, so any moment can be drawn directly (and the video loops):
// · the shell: fired from a mortar, flying under gravity and air drag (linear drag toward the wind: time constant from
//   its mass and size); its launch solved for where it is to burst: the charge and the aim that bring it there as it
//   slows to 3 m/s, the time fuse cut to that moment
// · the stars: thrown out at the speed the break charge gives them (bigger shells higher, bursts in proportion), each
//   then on its own: gravity, drag that stops it within a second or so, sinking at its terminal speed, carried on the
//   wind; burning for its own time. Plain stars (the eye draws a streak behind), charcoal comets (sparks shed, each
//   flung off at the star's speed and stopped by the air in a fraction of a second), willow (heavy charcoal, the sparks
//   hang for seconds and droop), glitter (the sparks flash as they burn), strobe, colour change; crossettes split in
//   four; a pistil inside a peony; a ring round a sphere (saturn); a heart
// · the smoke: every burst leaves its cloud where its stars burned, swelling and drifting downwind, and every later
//   burst lights it from inside, in its own colour
const G = 9.81, NT = 20, NS = 300, TAUL = 5.5, WIND = V(2.4, 0, 1.2)
const RED = [1, 0.07, 0.03], GRN = [0.12, 1, 0.22], BLU = [0.12, 0.28, 1], PUR = [0.62, 0.14, 1], GOLD = [1, 0.62, 0.22], SIL = [0.92, 0.95, 1], WHT = [1, 1, 1], CH = [1, 0.42, 0.1], CYA = [0.1, 0.8, 1], PNK = [1, 0.25, 0.55]
// stars, drag time (s), burn (s), kind of star (0 plain, 1 comet, 2 willow, 3 glitter, 4 strobe, 5 change), size of the
// burst (× height), star size, rises with a tail, pattern (0 sphere, 1 ring, 2 palm, 3 pistil, 4 crossette, 5 saturn, 6 heart)
const TYPES = {
  peony: { n: 240, tau: 0.7, burn: 1.9, kind: 0, R: 0.38, sz: 0.9 },
  chrys: { n: 230, tau: 0.75, burn: 2.2, kind: 1, R: 0.4, sz: 0.8, tail: 1 },
  willow: { n: 200, tau: 1.4, burn: 3.8, kind: 2, R: 0.34, sz: 0.8, tail: 1 },
  ring: { n: 110, tau: 0.8, burn: 1.8, kind: 0, R: 0.42, sz: 1.1, shape: 1 },
  crossette: { n: 36, tau: 0.9, burn: 0.75, kind: 1, R: 0.3, sz: 1.2, shape: 4 },
  palm: { n: 9, tau: 1.6, burn: 2.6, kind: 1, R: 0.32, sz: 1.8, tail: 1, shape: 2 },
  strobe: { n: 200, tau: 0.8, burn: 2.8, kind: 4, R: 0.38, sz: 1 },
  change: { n: 230, tau: 0.75, burn: 2.4, kind: 5, R: 0.38, sz: 0.9 },
  kamuro: { n: 280, tau: 1.6, burn: 3.6, kind: 3, R: 0.36, sz: 0.8, tail: 1 },
  pistil: { n: 280, tau: 0.75, burn: 2.1, kind: 0, R: 0.4, sz: 0.9, shape: 3 },
  saturn: { n: 280, tau: 0.8, burn: 2.0, kind: 0, R: 0.4, sz: 0.9, shape: 5 },
  heart: { n: 130, tau: 0.8, burn: 1.9, kind: 0, R: 0.36, sz: 1.1, shape: 6 },
  salute: { n: 40, tau: 0.25, burn: 0.12, kind: 0, R: 0.08, sz: 2.2 },
}
const vTof = (tau, o = V()) => o.set(WIND.x, WIND.y - G * tau, WIND.z)
const X = (p, v, tau, a, o = V()) => { const vT = vTof(tau), e = tau * (1 - Math.exp(-a / tau)); return o.set(p.x + vT.x * a + (v.x - vT.x) * e, p.y + vT.y * a + (v.y - vT.y) * e, p.z + vT.z * a + (v.z - vT.z) * e) }
const Vel = (v, tau, a, o = V()) => { const vT = vTof(tau), k = Math.exp(-a / tau); return o.set(vT.x + (v.x - vT.x) * k, vT.y + (v.y - vT.y) * k, vT.z + (v.z - vT.z) * k) }
// the launch: x(t) is linear in v0, so for a flight time t the velocity that reaches P is direct; the time is then
// found (bisection) where the shell is down to 3 m/s upward, as a fuse is cut
const aim = (m, P) => {
  const vT = vTof(TAUL), v0 = V(); let lo = 0.3, hi = 16
  const at = t => { const e = TAUL * (1 - Math.exp(-t / TAUL)); v0.set((P.x - m.x - vT.x * t) / e + vT.x, (P.y - m.y - vT.y * t) / e + vT.y, (P.z - m.z - vT.z * t) / e + vT.z); return vT.y + (v0.y - vT.y) * Math.exp(-t / TAUL) }
  for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; at(mid) > 3 ? (lo = mid) : (hi = mid) }
  at(lo); return { v0: v0.clone(), fuse: lo }
}
// eighteen slots, each a shell (and a light): what each is doing, for the shaders, in a texture (8 texels a slot)
const SLOT = new Float32Array(NPR * 8 * 4), SL = Array.from({ length: NPR }, () => ({}))
const program = (s, o) => {
  const T = TYPES[o.type], { v0, fuse } = aim(o.m, o.P), vb = Vel(v0, TAUL, fuse), P = X(o.m, v0, TAUL, fuse), H = clamp(P.y - ICE, 50, 260)
  const speed = (T.R * H) / T.tau, nrm = (o.nrm ?? V(rr(-0.45, 0.45), rr(-0.2, 0.6), 1)).clone().normalize()
  const I = o.type === 'salute' ? 2.5e5 : 75 * Math.max(T.n, 60) * (T.shape === 2 ? 6 : 1) * (T.shape === 4 ? 2.5 : 1)
  const col = new THREE.Color(...(T.kind >= 1 && T.kind <= 3 ? o.A.map((c, i) => (c + o.B[i]) / 2) : o.A))
  Object.assign(SL[s], { ...o, T, v0, fuse, vb, P, speed, I, col })
  const r = [[o.m.x, o.m.y, o.m.z, o.t0], [v0.x, v0.y, v0.z, fuse], [P.x, P.y, P.z, T.n], [vb.x, vb.y, vb.z, speed], [...o.A, T.burn], [...o.B, T.kind], [nrm.x, nrm.y, nrm.z, T.tau], [T.shape ?? 0, T.sz, T.tail ?? 0, 0]]
  r.forEach((v, k) => SLOT.set(v, (s * 8 + k) * 4))
}
// the show: [launch time, shell, burst height (m), colour, second colour, from which site]
const SITES = [V(riverX(-215), ICE + 0.6, -215), V(riverX(235), ICE + 0.6, 235)]
// shots: [start, end, eye from → to, look from → to, fov]
const SHOTS = [
  [0, 15, [8, 1.3, 95], [4, 1.3, 62], [-8, 50, -220], [-12, 55, -220], 58],   // on the ice, the bridge ahead, the show beyond it
  [15, 28, [33, 13, -58], [32, 14, -84], [-90, 48, -240], [-96, 52, -240], 60],  // a window over the east quay, across the roofs
  [28, 44, [-30, 1.3, -135], [-22, 1.3, -104], [15, 45, 220], [18, 48, 220], 58],  // on the ice upstream, back past the bridge to Carré
  [44, 60, [-30, 6, 34], [-14, 30, 22], [-20, 50, -230], [-22, 60, -230], 60],  // rising over the bridge
]
// is (x, z) near where the eye goes? (to keep the crowd out of the lens)
const nearEye = (x, z, r) => SHOTS.some(([, , a, b]) => { const dx = b[0] - a[0], dz = b[2] - a[2], f = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)); return Math.hypot(x - a[0] - dx * f, z - a[2] - dz * f) < r })

// the show: one shell every second and two thirds, a cluster for the finale; fired from the site the eye is facing
const ORDER = ['chrys', 'peony', 'pistil', 'willow', 'ring', 'crossette', 'palm', 'strobe', 'change', 'kamuro', 'saturn', 'peony', 'chrys', 'willow', 'heart', 'crossette', 'kamuro', 'pistil']
const COLS = [[SIL, CH], [RED, RED], [GRN, GOLD], [GOLD, GOLD], [BLU, SIL], [SIL, CH], [GOLD, CH], [WHT, WHT], [RED, GRN], [GOLD, GOLD], [PUR, GOLD], [CYA, CYA], [BLU, CH], [GOLD, GOLD], [PNK, PNK], [RED, CH], [GOLD, GOLD], [PUR, SIL]]
seed(18)
const SHOW = Array.from({ length: NPR }, (_, i) => {
  let t0 = i < 30 ? i * 1.62 + rr(-0.3, 0.3) : 48.2 + (i - 30) * 0.55, type = ORDER[i % ORDER.length], [A, B] = COLS[(i * 7) % COLS.length]
  if (i === 22) (type = 'heart'), ([A, B] = [PNK, PNK])
  if (i === 14) type = 'saturn'
  if (i >= 30) [type, A, B] = [['peony', 'chrys', 'salute', 'willow', 'kamuro', 'peony'][i - 30], ...[[GOLD, GOLD], [SIL, CH], [WHT, WHT], [GOLD, GOLD], [GOLD, GOLD], [RED, RED]][i - 30]]
  const tb = t0 + 4.3, site = tb >= 28.5 && tb < 43.5 ? 1 : 0
  return [t0, type, rr(95, 150) + (type === 'willow' || type === 'kamuro' ? 25 : 0), A, B, site]
}).sort((a, b) => a[0] - b[0])
SHOW.forEach(([t0, type, H, A, B, si], s) => {
  const m = SITES[si].clone().add(V(rr(-14, 14), 0, rr(-10, 10))), P = m.clone().add(V(rr(-30, 30), H, rr(-30, 30)))
  program(s, { t0, type, m, P, A, B, nrm: type === 'heart' ? V(-m.x, 0, -m.z) : undefined })
})

go('fireworks over the Amstel', ({ scene, camera, renderer }) => {
  camera.far = 5000, (camera.fov = 50), camera.updateProjectionMatrix()
  scene.children.slice().forEach(c => c.isLight && scene.remove(c)), (scene.environmentIntensity = 0.04)
  scene.background.setRGB(0.01, 0.012, 0.022), scene.fog.color.setRGB(0.022, 0.022, 0.032), (scene.fog.density = 0.0014)
  scene.add(new THREE.HemisphereLight(0x46506e, 0x14100c, 0.5))
  sky(scene, { r: 3000, top: 0x010207, horizon: 0x16121c, glow: 0x2a160c, gdir: [-0.4, 0, -1], stars: 900 })
  const tMask = new THREE.CanvasTexture(MASK); tMask.colorSpace = THREE.NoColorSpace, (tMask.anisotropy = 8)
  const SU = { time: U.time, mask: { value: tMask }, MR: { value: MR } }
  const NOISE = `float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float h31(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
    float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= .5; } return s / .9375; }`
  // a MeshStandardMaterial whose colour, roughness and glow come from a function of where it is (world position, normal)
  const custom = (m, attrs, decl, body) => {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, SU)
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${attrs.map(([t, a]) => `attribute ${t} ${a}; varying ${t} v_${a};`).join('\n')} varying vec3 vWP, vWN;`)
        .replace('#include <fog_vertex>', `#include <fog_vertex>\n${attrs.map(([, a]) => `v_${a} = ${a};`).join(' ')} vWP = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);`)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${attrs.map(([t, a]) => `varying ${t} v_${a};`).join('\n')} varying vec3 vWP, vWN; uniform float time, MR; uniform sampler2D mask; ${NOISE}\n${decl}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n vec3 mC; float mR; vec3 mE = vec3(0.); ${body}\n diffuseColor.rgb = mC;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mR;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += mE;')
    }
    m.customProgramCacheKey = () => body.length + ':' + decl.length + ':' + attrs.length
    return m
  }

  // ---- an emitter for the many small pieces (boxes placed by a matrix, quads, triangles), straight into arrays
  const _bx = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), _bp = _bx.attributes.position.array, _bn = _bx.attributes.normal.array, _v = V(), _nm = new THREE.Matrix3()
  const emitter = () => {
    const p = [], n = [], c = []
    const E = {
      box(mat, sx, sy, sz, col, top = SNOWC, back = true) {
        _nm.setFromMatrix4(mat)
        for (let i = 0; i < (back ? 36 : 30); i++) {
          _v.set(_bp[i * 3] * sx, _bp[i * 3 + 1] * sy, _bp[i * 3 + 2] * sz).applyMatrix4(mat), p.push(_v.x, _v.y, _v.z)
          _v.set(_bn[i * 3], _bn[i * 3 + 1], _bn[i * 3 + 2]).applyMatrix3(_nm).normalize(), n.push(_v.x, _v.y, _v.z)
          const cc = top && _v.y > 0.55 ? top : col; c.push(cc[0], cc[1], cc[2])
        }
      },
      tri(a, b, d, col) { const nn = b.clone().sub(a).cross(d.clone().sub(a)).normalize(); for (const q of [a, b, d]) p.push(q.x, q.y, q.z), n.push(nn.x, nn.y, nn.z), c.push(col[0], col[1], col[2]) },
      quad(a, b, d, e, col) { E.tri(a, b, d, col), E.tri(a, d, e, col) },
      geom() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g },
      mesh(mat) { const m = new THREE.Mesh(E.geom(), mat); scene.add(m); return m },
      get count() { return p.length / 9 },
    }
    return E
  }
  const UP = V(0, 1, 0)
  // the same, in tiles of the map (90 m), so what is off screen is culled
  const tiled = () => { const T = new Map(); return { at: (x, z) => { const k = Math.floor(x / 90) + ',' + Math.floor(z / 90); return T.get(k) || T.set(k, emitter()).get(k) }, meshes: mat => [...T.values()].map(E => E.mesh(mat)), get count() { let n = 0; for (const E of T.values()) n += E.count; return n } } }
  const instTiled = (geom, mat, list, colors) => { // list: [{ m, c? }] → an InstancedMesh per tile, bounds computed
    const T = new Map(), out = [], p = V()
    for (const q of list) { p.setFromMatrixPosition(q.m); const k = Math.floor(p.x / 90) + ',' + Math.floor(p.z / 90); (T.get(k) || T.set(k, []).get(k)).push(q) }
    for (const l of T.values()) { const im = new THREE.InstancedMesh(geom, mat, l.length); l.forEach((q, i) => { im.setMatrixAt(i, q.m); if (colors) im.setColorAt(i, q.c) }); im.computeBoundingSphere(), scene.add(im), out.push(im) }
    return out
  }
  // a frame facing nh (horizontal): x along the wall, y up, z out
  const face = (pos, nh) => new THREE.Matrix4().makeBasis(V(nh.z, 0, -nh.x), UP, nh).setPosition(pos)
  const basis = (pos, ex, ey, ez) => new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(pos)
  const trimM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide })
  const glowM = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const DETAIL = [] // small things left out of the ice's reflection
  const WALLS = [], ROOFS = []

  // ---- the buildings: walls and roofs triangulated from the BAG's polygons; a facade painted on every wall
  //      fa: distance along the wall, wall width, ground, storey height · fb: building hash, kind (0 wall, 1 inner wall, 2 roof), eave, year
  const FAC = `
    vec3 wallCol(float bh, float yr){
      float k = floor(bh * 9.);
      vec3 c = k < 2. ? vec3(.17, .075, .045) : k < 3. ? vec3(.28, .1, .06) : k < 4. ? vec3(.035, .036, .04) : k < 5. ? vec3(.5, .47, .42)
             : k < 6. ? vec3(.13, .085, .06) : k < 7. ? vec3(.36, .29, .2) : k < 8. ? vec3(.06, .08, .07) : vec3(.22, .12, .08);
      return c;
    }
    void facade(out vec3 col, out float rough, out vec3 emit){
      float bh = v_fb.x, ty = v_fb.y, eave = v_fb.z; vec3 n = normalize(vWN); emit = vec3(0.); rough = .85;
      if (ty > 1.5) {                                                                 // a roof: tiles, slate or bitumen, under snow
        float sl = n.y, fl = step(.97, sl);
        vec3 r = h21(vec2(bh * 17.)) < .5 ? vec3(.05, .04, .038) : vec3(.04, .045, .055);
        r *= .75 + .25 * step(.45, fract(vWP.y * 3.3 + vn(vWP.xz * 2.) * .3)) + (vn(vWP.xz * 1.3) - .5) * .2;
        float s = smoothstep(.35, .62, sl + (fbm(vWP.xz * .4) - .5) * .35); s = mix(s, .82 + .18 * fbm(vWP.xz * .25), fl);
        col = mix(r, vec3(.66, .69, .76) * (.92 + .08 * vn(vWP.xz * 3.)), s); rough = mix(.75, .95, s); return;
      }
      vec3 w = wallCol(bh, v_fb.w) * (.85 + .3 * vn(vWP.xz * .4 + vWP.y * .3));
      float h = vWP.y - v_fa.z, fh = v_fa.w, u = v_fa.x, W = v_fa.y;
      col = w;
      if (h < .7) { col = vec3(.06, .055, .055); return; }                                  // the plinth
      if (vWP.y > eave - .35 && vWP.y < eave + .05) col = mix(col, vec3(.55, .54, .5), .85);  // the cornice, white
      float nc = floor(W / 2.25 + .3); if (nc < 1. || W < 1.6) return;
      float cw = W / nc, ci = floor(u / cw), dx = (fract(u / cw) - .5) * cw;
      float fi = floor(h / fh), dy = h - fi * fh;
      if ((fi + 1.) * fh + v_fa.z > eave + .2) return;                                       // under the gable: none (dormers above)
      bool gf = fi < .5;
      float ww = gf ? cw * .36 : min(.62, cw * .26), yb = gf ? .25 : .75, yt = fh - .4, fw = .07;
      float ax = abs(dx), inX = step(ax, ww), inY = step(yb, dy) * step(dy, yt);
      if (ax < ww + fw && dy > yb - fw && dy < yt + fw) {
        float r = h31(vec3(bh * 91.7, fi, ci)), r2 = h31(vec3(ci, fi * 3.1, bh * 17.)), r3 = h31(vec3(fi * 7., ci * 1.3, bh * 5.));
        float lit = step(r, gf ? .62 : .5);
        if (inX * inY > .5) {
          float bar = max(step(abs(dx), .025), step(abs(dy - mix(yb, yt, .62)), .025)) * (gf ? 0. : 1.);
          vec3 warm = mix(vec3(1., .5, .2), vec3(1., .72, .42), r2) * (.25 + .75 * r3);
          if (r2 < .14) warm *= vec3(.9, .25, .12) * (.75 + .25 * sin(dx * 40.));                     // red curtains
          else if (r2 > .95) warm = vec3(.25, .4, 1.) * (.5 + .5 * sin(time * 9. + bh * 40.) * sin(time * 3.7 + fi));   // a television
          float dep = 1. - .5 * smoothstep(0., 1., ax / ww) * .6 - .3 * (1. - (dy - yb) / (yt - yb));
          emit = lit * warm * dep * (gf ? .9 : .65) * (1. - bar);
          col = mix(vec3(.01, .012, .02), vec3(.42, .42, .38), bar); rough = mix(.08, .6, bar);
        } else { col = vec3(.46, .45, .41); rough = .6; }                                   // the white frames
      } else if (ax < ww + .1 && dy > yb - .13 && dy < yb - fw) { col = vec3(.62, .65, .72); rough = .95; }  // snow on the sill
    }`
  const bldM = custom(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }), [['vec4', 'fa'], ['vec4', 'fb']], FAC, 'facade(mC, mR, mE);')
  const BLD = { pos: [], nor: [], fa: [], fb: [] }
  const tri = (rings, ty, info) => { // one polygon (with holes) → triangles, with the facade attributes
    const o = rings[0], n = V()
    for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; n.x += (a.y - b.y) * (a.z + b.z), n.y += (a.z - b.z) * (a.x + b.x), n.z += (a.x - b.x) * (a.y + b.y) }
    if (n.lengthSq() < 1e-8) return; n.normalize()
    const e1 = Math.abs(n.y) < 0.9 ? V(0, 1, 0).cross(n).normalize() : V(1, 0, 0).cross(n).normalize(), e2 = n.clone().cross(e1)
    const flat = rings.map(r => r.map(p => new THREE.Vector2(p.dot(e1), p.dot(e2)))), all = rings.flat()
    let f; try { f = THREE.ShapeUtils.triangulateShape(flat[0], flat.slice(1)) } catch (e) { return }
    // along the wall, and its width (walls only)
    const tg = V(-n.z, 0, n.x).normalize(); let u0 = 1e9, u1 = -1e9; for (const p of o) { const u = p.x * tg.x + p.z * tg.z; (u0 = Math.min(u0, u)), (u1 = Math.max(u1, u)) }
    let eave = info.eave
    if (ty < 2) { const ys = o.map(p => p.y).sort((a, b) => a - b), lo = ys[0]; eave = ys.find(y => y > lo + 2.2) ?? ys[ys.length - 1] }
    const fh = info.fl > 0 ? clamp((eave - info.gr) / info.fl, 2.6, 4.6) : 3.1
    if (info.det) (ty < 2 ? WALLS.push({ o, n: n.clone(), tg, u0, u1, gr: info.gr, fh, eave, info, ty }) : ROOFS.push({ o, n: n.clone(), info }))
    for (const [a, b, c] of f) {
      const A = all[a], B = all[b], C = all[c], cr = B.clone().sub(A).cross(C.clone().sub(A))
      const t = cr.dot(n) < 0 ? [A, C, B] : [A, B, C]
      for (const p of t) { BLD.pos.push(p.x, p.y, p.z), BLD.nor.push(n.x, n.y, n.z), BLD.fa.push(p.x * tg.x + p.z * tg.z - u0, u1 - u0, info.gr, fh), BLD.fb.push(info.h, ty, eave, info.yr) }
    }
  }
  {
    const S = I16(AMS.BLD); let o = 0, bi = 0
    while (o < S.length) {
      const nv = S[o], ns = S[o + 1], fl = S[o + 2], yr = S[o + 3], gr = S[o + 4] / 100; o += 5
      const P = []; for (let k = 0; k < nv; k++) P.push(V(S[o + 3 * k] / 20, S[o + 3 * k + 1] / 20, S[o + 3 * k + 2] / 20)); o += 3 * nv
      const lo = Math.min(...P.map(p => p.y)); P.forEach(p => p.y < lo + 0.3 && (p.y = Math.min(p.y, GY - 1.2)))
      const top = P.reduce((a, q) => (q.y > a.y ? q : a), P[0])
      const info = { h: hash(bi++ * 1.37 + 0.5), yr, fl, gr: Math.max(gr, GY - 0.3), det: true, cx: P.reduce((a, q) => a + q.x, 0) / nv, cz: P.reduce((a, q) => a + q.z, 0) / nv, top, P }
      for (let s = 0; s < ns; s++) {
        const hd = S[o++], ty = hd & 3, nr = hd >> 2, rings = []
        for (let r = 0; r < nr; r++) { const n = S[o++]; rings.push(Array.from(S.subarray(o, o + n), i => P[i])); o += n }
        tri(rings, ty, info)
      }
    }
    // the town beyond the BAG's square, from the OSM footprints: plain blocks, flat roofs
    for (const { head: [h10], rings } of OUTER) {
      const r = rings[0].map(([x, z]) => [x, z]); if (r.length < 3) continue
      const top = GY + h10 / 10, info = { h: hash(bi++ * 1.37 + 0.5), yr: 1900, fl: Math.max(1, Math.round((top - GY) / 3.2)), gr: GY, eave: top }
      for (let i = 0; i < r.length; i++) { const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length]; tri([[V(ax, GY - 1, az), V(bx, GY - 1, bz), V(bx, top, bz), V(ax, top, az)]], 0, info) }
      tri([r.map(([x, z]) => V(x, top, z))], 2, info)
    }
    const g = new THREE.BufferGeometry()
    for (const [k, a, n] of [['position', BLD.pos, 3], ['normal', BLD.nor, 3], ['fa', BLD.fa, 4], ['fb', BLD.fb, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n))
    // CityJSON's rings wind either way round: face both
    const m = new THREE.Mesh(g, bldM); bldM.side = THREE.DoubleSide, scene.add(m)
    if (DBG) console.log('building triangles', BLD.pos.length / 9)
  }

  // ---- the houses in detail, out of the BAG's own walls and roofs (within 420 m): the window frames, sills and stone
  //      lintels on the very grid the facade shader draws; cornices along each wall's top and stone coping up the
  //      gables; the hoisting beam under each gable's peak; chimneys on the ridges; dormers on the steep roofs
  {
    const DT = tiled(), DWT = tiled(), R0 = 420, FR = [0.62, 0.61, 0.57], STONE = [0.4, 0.38, 0.35], DARKW = [0.012, 0.014, 0.024]
    const inPoly = (pts, x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c } return c }
    const WIN = [[], []]
    seed(81)
    for (const w of WALLS) {
      const { o, tg, u0, u1, gr, fh, eave, info } = w
      if (Math.hypot(info.cx, info.cz) > R0) continue
      const nh = V(w.n.x, 0, w.n.z); if (nh.lengthSq() < 0.6) continue; nh.normalize()
      const mx = o.reduce((a, q) => a + q.x, 0) / o.length, mz = o.reduce((a, q) => a + q.z, 0) / o.length
      if ((mx - info.cx) * nh.x + (mz - info.cz) * nh.z < 0) nh.negate()   // outward: away from the building's middle
      const c0 = mx * nh.x + mz * nh.z, W = u1 - u0, P2 = o.map(q => [q.x * tg.x + q.z * tg.z - u0, q.y])
      const at = (u, y, out = 0) => V(tg.x * (u + u0) + nh.x * (c0 + out), y, tg.z * (u + u0) + nh.z * (c0 + out))
      const D = DT.at(mx, mz), DW = DWT.at(mx, mz)
      // the windows
      const nc = Math.floor(W / 2.25 + 0.3)
      const facing = [5, 12, 22, 36].some(k => wet(mx + nh.x * k, mz + nh.z * k) > 0.5)   // trim only where the canals and the river can see
      if (w.ty === 0 && facing && nc >= 1 && W >= 1.6) {
        const cw = W / nc
        for (let fi = 0; (fi + 1) * fh + gr <= eave + 0.2; fi++) {
          const gf = fi === 0, ww = gf ? cw * 0.36 : Math.min(0.62, cw * 0.26), yb = gr + fi * fh + (gf ? 0.25 : 0.75), yt = gr + fi * fh + fh - 0.4
          for (let ci = 0; ci < nc; ci++) {
            const uc = (ci + 0.5) * cw, x0 = uc - ww - 0.12, x1 = uc + ww + 0.12
            if (!inPoly(P2, x0, yb - 0.12) || !inPoly(P2, x1, yb - 0.12) || !inPoly(P2, x0, yt + 0.15) || !inPoly(P2, x1, yt + 0.15)) continue
            WIN[gf ? 0 : 1].push(face(at(uc, yb), nh).scale(V(2 * ww, yt - yb, 1)))
          }
        }
      }
      // the top edges: a cornice along the flat ones, coping stones up the slopes
      let ia = 0; P2.forEach((q, i) => q[1] > P2[ia][1] && (ia = i))
      for (let i = 0; i < P2.length; i++) {
        const a = P2[i], b = P2[(i + 1) % P2.length], du = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(du, dy)
        if (L < 0.8 || Math.max(a[1], b[1]) < gr + 2.5) continue
        const um = (a[0] + b[0]) / 2, ym = (a[1] + b[1]) / 2
        if (!inPoly(P2, um, ym - 0.3) || inPoly(P2, um, ym + 0.3) || Math.abs(du / L) < 0.35) continue
        const A = at(a[0], a[1]), Bp = at(b[0], b[1]); let ex = Bp.clone().sub(A).normalize(), ey = nh.clone().cross(ex)
        if (ey.y < 0) ex.negate(), (ey = nh.clone().cross(ex))
        const flat = Math.abs(dy) < 0.25, mid = A.clone().add(Bp).multiplyScalar(0.5)
        if (flat) {
          D.box(basis(mid.clone().addScaledVector(nh, 0.17).addScaledVector(ey, -0.14), ex, ey, nh), L + 0.34, 0.3, 0.34, FR)
          D.box(basis(mid.clone().addScaledVector(nh, 0.08).addScaledVector(ey, -0.42), ex, ey, nh), L + 0.12, 0.12, 0.16, FR)
        } else D.box(basis(mid.clone().addScaledVector(nh, 0.06).addScaledVector(ey, 0.06), ex, ey, nh), L + 0.1, 0.22, 0.34, STONE)
      }
      // a gable: the hoisting beam under its peak, a lit attic window below that, maybe
      if (w.ty === 0 && P2[ia][1] > eave + 1.8 && W < 14) {
        const ap = at(P2[ia][0], P2[ia][1] - 1.05)
        D.box(face(ap.clone().addScaledVector(nh, 0.5), nh), 0.16, 0.2, 1.0, [0.08, 0.07, 0.06])
        D.box(face(ap.clone().addScaledVector(nh, 0.95).add(V(0, -0.22, 0)), nh), 0.04, 0.3, 0.04, [0.05, 0.05, 0.05], null)
        const ay = Math.max(eave + 0.4, P2[ia][1] - 3.3), au = P2[ia][0]
        if (inPoly(P2, au - 0.6, ay - 0.1) && inPoly(P2, au + 0.6, ay + 1.3)) {
          const lit = rr() < 0.45, c = lit ? [1, 0.6, 0.28].map(v => v * rr(0.35, 0.7)) : DARKW, f = face(at(au, ay, 0.03), nh)
          DW.quad(V(-0.45, 0, 0).applyMatrix4(f), V(0.45, 0, 0).applyMatrix4(f), V(0.45, 1.2, 0).applyMatrix4(f), V(-0.45, 1.2, 0).applyMatrix4(f), c)
          for (const [x, y, sx, sy] of [[-0.5, 0.6, 0.08, 1.3], [0.5, 0.6, 0.08, 1.3], [0, 1.24, 1.08, 0.08], [0, -0.04, 1.2, 0.08]]) D.box(f.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, 0.03)), sx, sy, 0.08, FR)
        }
      }
    }
    // chimneys: on the ridge of each house, a second on the big ones
    const seen = new Set()
    for (const w of WALLS) {
      const info = w.info; if (seen.has(info) || Math.hypot(info.cx, info.cz) > R0) continue; seen.add(info)
      const tops = info.P.slice().sort((a, b) => b.y - a.y), first = tops[0]; if (first.y - info.gr < 4) continue
      const picks = [first], far = tops.find(q => q.y > first.y - 2.5 && Math.hypot(q.x - first.x, q.z - first.z) > 7); if (far) picks.push(far)
      const D = DT.at(info.cx, info.cz)
      for (const t of picks) {
        if (rr() < 0.15) continue
        const h = rr(0.9, 1.9), x = t.x + rr(-0.8, 0.8), z = t.z + rr(-0.8, 0.8), ry = rr(TAU), br = [0.2, 0.09, 0.06].map(v => v * rr(0.7, 1.2))
        D.box(M(x, t.y - 0.6 + h / 2, z, 0, ry), 0.55, h + 1.2, 0.85, br)
        D.box(M(x, t.y + h + 0.06, z, 0, ry), 0.75, 0.12, 1.05, [0.25, 0.24, 0.23])
        if (rr() < 0.5) D.box(M(x + 0.12, t.y + h + 0.3, z, 0, ry), 0.14, 0.4, 0.14, [0.3, 0.15, 0.1])
      }
    }
    // dormers on the steep roofs: a box out of the slope, its own little gable roof (snow on it), a window lit or dark
    let nd = 0
    for (const r of ROOFS) {
      const info = r.info; if (Math.hypot(info.cx, info.cz) > R0) continue
      const n = r.n.y < 0 ? r.n.clone().negate() : r.n; if (n.y < 0.3 || n.y > 0.86) continue
      const nh = V(n.x, 0, n.z).normalize(), tx = V(nh.z, 0, -nh.x), xz = r.o.map(q => [q.x, q.z])
      let ua = 1e9, ub = -1e9, va = 1e9, vb = -1e9; for (const q of r.o) { const u = q.x * tx.x + q.z * tx.z, v = q.x * nh.x + q.z * nh.z; (ua = Math.min(ua, u)), (ub = Math.max(ub, u)), (va = Math.min(va, v)), (vb = Math.max(vb, v)) }
      const width = ub - ua, nn = Math.min(3, Math.floor(width / 4.2)); if (nn < 1 || vb - va < 3) continue
      const D = DT.at(info.cx, info.cz), DW = DWT.at(info.cx, info.cz)
      const p0 = r.o[0], yAt = (x, z) => p0.y - (n.x * (x - p0.x) + n.z * (z - p0.z)) / n.y, tanA = Math.sqrt(1 - n.y * n.y) / n.y
      for (let k = 0; k < nn; k++) {
        const u = ua + ((k + 0.5) * width) / nn, v = (va + vb) / 2, x = tx.x * u + nh.x * v, z = tx.z * u + nh.z * v
        const wd = rr(1.4, 1.9), hd = 1.5, fx = x + nh.x * 0.6, fz = z + nh.z * 0.6
        if (![[-wd / 2, 0.7], [wd / 2, 0.7], [-wd / 2, -1.6], [wd / 2, -1.6]].every(([a, b]) => inPoly(xz, x + tx.x * a + nh.x * b, z + tx.z * a + nh.z * b))) continue
        const yf = yAt(fx, fz), depth = hd / tanA + 0.8, cen = V(fx - nh.x * depth / 2, yf + hd / 2, fz - nh.z * depth / 2), f = face(cen, nh)
        const wc = info.h < 0.5 ? [0.5, 0.48, 0.44] : [0.1, 0.08, 0.06]
        D.box(f, wd, hd, depth, wc)
        D.box(f.clone().multiply(new THREE.Matrix4().makeTranslation(0, hd / 2, 0)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 4)), wd * 0.78, wd * 0.78, depth + 0.3, [0.05, 0.045, 0.045])
        const lit = rr() < 0.5, c = lit ? [1, 0.62, 0.3].map(v => v * rr(0.35, 0.75)) : DARKW, ff = face(V(fx, yf, fz).addScaledVector(nh, 0.02), nh)
        DW.quad(V(-wd * 0.32, 0.25, 0).applyMatrix4(ff), V(wd * 0.32, 0.25, 0).applyMatrix4(ff), V(wd * 0.32, hd - 0.2, 0).applyMatrix4(ff), V(-wd * 0.32, hd - 0.2, 0).applyMatrix4(ff), c)
        D.box(ff.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.2, 0.06)), wd * 0.75, 0.08, 0.16, FR), D.box(ff.clone().multiply(new THREE.Matrix4().makeTranslation(0, (hd + 0.05) / 2, 0.02)), 0.05, hd - 0.45, 0.06, FR, null)
        nd++
      }
    }
    // the window trim, as one shape each (ground floor: shop frames, a fascia over; upper floors: sash frames, a sill with
    //   snow on it, a stone lintel), placed by matrices (x = the window's width, y = its height)
    const trim = gf => {
      const E = emitter(), T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z)
      E.box(T(-0.525, 0.5, 0.04), 0.05, 1.05, 0.08, FR, null, false), E.box(T(0.525, 0.5, 0.04), 0.05, 1.05, 0.08, FR, null, false)
      E.box(T(0, 1.015, 0.04), 1.1, 0.03, 0.08, FR, SNOWC, false), E.box(T(0, -0.015, 0.04), 1.1, 0.03, 0.08, FR, SNOWC, false)
      if (gf) { E.box(T(0, 0.78, 0.03), 1, 0.02, 0.05, FR, SNOWC, false), E.box(T(0, -0.04, 0.08), 1.18, 0.03, 0.16, STONE, SNOWC, false), E.box(T(0, 1.1, 0.04), 1.15, 0.12, 0.08, [0.03, 0.035, 0.04], SNOWC, false) }
      else { E.box(T(0, 0.5, 0.02), 0.025, 1, 0.05, FR, null, false), E.box(T(0, 0.62, 0.02), 1, 0.015, 0.05, FR, SNOWC, false), E.box(T(0, -0.05, 0.11), 1.28, 0.045, 0.22, STONE, SNOWC, false), E.box(T(0, 1.07, 0.05), 1.22, 0.07, 0.1, STONE, SNOWC, false) }
      return E.geom()
    }
    WIN.forEach((list, k) => DETAIL.push(...instTiled(trim(k === 0), trimM, list.map(m => ({ m })))))
    DETAIL.push(...DT.meshes(trimM), ...DWT.meshes(glowM))
    if (DBG) console.log('detail: windows', WIN[0].length + WIN[1].length, 'dormers', nd, 'detail tris', DT.count)
  }

  // ---- the streets under the snow: trodden grey where the traffic goes, the pavements white, the parks deep; the
  //      water cut out of it (the ice lies a metre below, between the quay walls)
  const groundM = custom(new THREE.MeshStandardMaterial({ roughness: 0.9 }), [], `
    void ground(out vec3 col, out float rough){
      vec2 uv = (vWP.xz + MR) / (2. * MR); vec4 m = texture2D(mask, vec2(uv.x, 1. - uv.y));
      if (m.r > .5) discard;
      float n = fbm(vWP.xz * .35), tr = fbm(vWP.xz * vec2(1.6, 1.6) + n * 2.);
      vec3 snow = vec3(.66, .69, .76) * (.9 + .1 * n);
      vec3 slush = mix(vec3(.2, .2, .22), vec3(.45, .46, .5), smoothstep(.35, .7, tr));
      col = mix(snow, slush, m.g * .85 * smoothstep(.2, .6, m.g + (n - .5) * .4));
      col = mix(col, vec3(.72, .75, .82), m.b * .6); rough = .9;
    }`, 'ground(mC, mR);')
  { const g = new THREE.PlaneGeometry(2 * MR, 2 * MR).rotateX(-Math.PI / 2).translate(0, GY, 0); const m = new THREE.Mesh(g, groundM); scene.add(m) }

  // ---- the quay walls: brick, from the ice up to the street, a white cap of snow
  {
    const B = bag(), qM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), pos = [], col = []
    const quad = (a, b, y0, y1, c) => { pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y0, a[1], b[0], y1, b[1], a[0], y1, a[1]); for (let k = 0; k < 6; k++) col.push(...c) }
    for (const w of WATER) for (const r of w.rings) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length]; if (Math.max(Math.abs(a[0]), Math.abs(a[1])) > MR || Math.max(Math.abs(b[0]), Math.abs(b[1])) > MR) continue
      const k = 0.8 + 0.4 * hash(i * 3.1), c = [0.16 * k, 0.08 * k, 0.06 * k]
      quad(a, b, ICE - 0.5, GY - 0.12, c), quad(a, b, GY - 0.12, GY + 0.04, [0.6, 0.63, 0.7])
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)), g.computeVertexNormals()
    scene.add(new THREE.Mesh(g, qM))
  }

  // ---- the bridges: brick arches over the canals (the arch faces wherever an edge of the deck stands over water), a
  //      parapet with snow on it; and the Magere Brug, white timber on eight piers, its two portal frames and balance
  //      beams over the middle span, every line of it traced in light bulbs
  const B = bag(), BULB = []
  const brickM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })
  const sArea = r => { let a = 0; for (let i = 0; i < r.length; i++) { const [x0, z0] = r[i], [x1, z1] = r[(i + 1) % r.length]; a += x0 * z1 - x1 * z0 } return a / 2 }
  const obb = r => { let best; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], an = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(an), s = Math.sin(an); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [x, z] of r) { const u = x * c + z * s, v = -x * s + z * c; (u0 = Math.min(u0, u)), (u1 = Math.max(u1, u)), (v0 = Math.min(v0, v)), (v1 = Math.max(v1, v)) } const A = (u1 - u0) * (v1 - v0); if (!best || A < best.A) { const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2; best = { A, x: mu * c - mv * s, z: mu * s + mv * c, L: u1 - u0, W: v1 - v0, an } } } return best.L >= best.W ? best : { ...best, L: best.W, W: best.L, an: best.an + Math.PI / 2 } }
  const slab = (r, y0, y1, c, cTop) => { // a polygon (x, z) extruded from y0 to y1
    const sh = new THREE.Shape(r.map(([x, z]) => new THREE.Vector2(x, -z)))
    B.add(paint(new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0), (q, x, y, z, nx, ny) => q.setRGB(...(ny > 0.5 ? cTop : c))), brickM)
  }
  let MB = null
  for (const { head: [flag], rings } of BRIDGES) {
    const r = rings[0].slice(0, -1); if (r.length < 3) continue
    if (flag) { MB = r; continue }
    const ccw = sArea(r) > 0
    slab(r, GY - 0.6, GY + 0.1, [0.14, 0.07, 0.05], SNOWC)
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 2.5) continue
      const ux = dx / len, uz = dz / len, nx = ccw ? uz : -uz, nz = ccw ? -ux : ux // outward (x, z) of the deck's edge
      const wetAt = s => wet(a[0] + ux * s + nx * 1.2, a[1] + uz * s + nz * 1.2) > 0.5
      const iv = []; let s0 = null
      for (let s = 0.25; s <= len; s += 0.5) { const w = wetAt(s); if (w && s0 === null) s0 = s; if ((!w || s + 0.5 > len) && s0 !== null) { if (s - s0 > 1.5) iv.push([s0, s]); s0 = null } }
      if (!iv.length) continue
      // the parapet along it
      const an = Math.atan2(uz, ux), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2
      B.add(paint(new THREE.BoxGeometry(len, 0.8, 0.35), (q, x, y, z, nx2, ny) => q.setRGB(...(ny > 0.5 ? SNOWC : [0.15, 0.075, 0.05]))), brickM, M(mx - nx * 0.17, GY + 0.5, mz - nz * 0.17, 0, -an))
      // the face over the water, with an arch for each stretch of water under it
      const sh = new THREE.Shape([new THREE.Vector2(0, ICE - 0.4), new THREE.Vector2(len, ICE - 0.4), new THREE.Vector2(len, GY + 0.1), new THREE.Vector2(0, GY + 0.1)])
      for (const [p, q] of iv) { const ra = (q - p) / 2 - 0.3, cx = (p + q) / 2, ry = GY - 0.75 - ICE; if (ra < 0.6) continue; const h = new THREE.Path(); h.moveTo(cx + ra, ICE - 0.1), h.absellipse(cx, ICE - 0.1, ra, ry, 0, Math.PI, false), h.lineTo(cx + ra, ICE - 0.1), sh.holes.push(h) }
      const g = new THREE.ShapeGeometry(sh, 16), P = g.attributes.position
      for (let k = 0; k < P.count; k++) { const s = P.getX(k), y = P.getY(k); P.setXYZ(k, a[0] + ux * s + nx * 0.02, y, a[1] + uz * s + nz * 0.02) }
      g.computeVertexNormals(), B.add(paint(g, (q, x, y) => q.setRGB(0.15, 0.08, 0.055).multiplyScalar(0.8 + 0.4 * hash(Math.floor(y * 13) + Math.floor(x * 4) * 7.1))), brickM)
    }
  }
  // the Magere Brug
  const woodM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })
  if (MB) {
    const o = obb(MB), d = V(Math.cos(o.an), 0, Math.sin(o.an)), sd = V(-d.z, 0, d.x), C = V(o.x, 0, o.z), L = o.L, W = o.W
    const at = (s, y, w) => C.clone().addScaledVector(d, s).addScaledVector(sd, w).setY(y)
    // its piers: the holes in the river under it
    const piers = []
    for (const w of WATER) for (const r of w.rings.slice(1)) { const cx = r.reduce((a, p) => a + p[0], 0) / r.length, cz = r.reduce((a, p) => a + p[1], 0) / r.length, s = (cx - C.x) * d.x + (cz - C.z) * d.z, q = (cx - C.x) * sd.x + (cz - C.z) * sd.z; if (Math.abs(s) < L / 2 + 2 && Math.abs(q) < W) piers.push(s) }
    piers.sort((a, b) => a - b)
    const deckY = s => GY + 0.55 + 1.1 * (1 - (s / (L / 2)) ** 2), WH = [0.82, 0.82, 0.78], ry = -Math.atan2(d.z, d.x)
    const mid = piers.length >= 2 ? (() => { let k = 0, best = 1e9; for (let i = 0; i < piers.length - 1; i++) { const m = Math.abs((piers[i] + piers[i + 1]) / 2); if (m < best) (best = m), (k = i) } return [piers[k], piers[k + 1]] })() : [-6, 6]
    for (const p of piers) B.add(paint(new THREE.BoxGeometry(3.2, GY + 0.2 - ICE + 0.4, W * 0.9), (q, x, y, z, nx, ny) => q.setRGB(...(ny > 0.5 ? SNOWC : [0.12, 0.11, 0.1]))), brickM, M(at(p, 0, 0).x, (GY + 0.2 + ICE - 0.4) / 2, at(p, 0, 0).z, 0, ry))
    const ends = [-L / 2 - 1, ...piers, L / 2 + 1]
    // the deck: a run of short slabs following the hump
    for (let s = -L / 2; s < L / 2; s += 1) { const y = deckY(s + 0.5), p = at(s + 0.5, 0, 0); B.add(paint(new THREE.BoxGeometry(1.02, 0.45, W), (q, x, yy, z, nx, ny) => q.setRGB(...(ny > 0.5 ? SNOWC : WH))), woodM, M(p.x, y - 0.22, p.z, 0, ry, -Math.atan(-2.2 * s / (L / 2) ** 2) * 0)) }
    for (const side of [-1, 1]) {
      const w = (side * W) / 2
      // the railings: posts, a top rail, a white lattice
      for (let s = -L / 2; s <= L / 2; s += 1.25) { const p = at(s, 0, w), y = deckY(s); B.add(paint(new THREE.BoxGeometry(0.12, 1.15, 0.12), q => q.setRGB(...WH)), woodM, M(p.x, y + 0.57, p.z, 0, ry)) }
      for (let s = -L / 2; s < L / 2; s += 1) { const p = at(s + 0.5, 0, w), y = deckY(s + 0.5); B.add(paint(new THREE.BoxGeometry(1.02, 0.1, 0.16), (q, x, yy, z, nx, ny) => q.setRGB(...(ny > 0.5 ? SNOWC : WH))), woodM, M(p.x, y + 1.15, p.z, 0, ry)); for (let k = 0; k < 2; k++) BULB.push(at(s + 0.25 + k * 0.5, y + 1.25, w)) }
      // the spans' arches: each opening between piers outlined, under the deck
      for (let i = 0; i < ends.length - 1; i++) {
        const a = ends[i] + 1.4, b = ends[i + 1] - 1.4, n = Math.max(4, Math.round((b - a) / 0.5))
        for (let k = 0; k <= n; k++) { const f = k / n, s = lerp(a, b, f), y = lerp(ICE + 1.1, deckY(s) - 0.5, Math.sin(f * Math.PI) ** 0.6); BULB.push(at(s, y, w + side * 0.15)); if (k < n) { const s2 = lerp(a, b, (k + 1) / n), y2 = lerp(ICE + 1.1, deckY(s2) - 0.5, Math.sin(((k + 1) / n) * Math.PI) ** 0.6), p = at((s + s2) / 2, (y + y2) / 2, w); B.add(paint(new THREE.BoxGeometry(Math.hypot(s2 - s, y2 - y) + 0.05, 0.28, 0.3), q => q.setRGB(...WH)), woodM, M(p.x, p.y, p.z, 0, ry, Math.atan2(y2 - y, s2 - s))) } }
      }
      // the portal frames over the two middle piers, and the balance beams across the opening
      for (const pm of mid) {
        const top = deckY(pm) + 8.2, p = at(pm, 0, w)
        B.add(paint(new THREE.BoxGeometry(0.45, top - deckY(pm), 0.45), q => q.setRGB(...WH)), woodM, M(p.x, (top + deckY(pm)) / 2, p.z, 0, ry))
        for (let y = deckY(pm) + 0.5; y < top; y += 0.5) BULB.push(at(pm + 0.3 * Math.sign(pm), y, w + side * 0.3))
        const s0 = pm - Math.sign(pm) * 0.2, s1 = Math.sign(pm) * 0.6, s2 = pm + Math.sign(pm) * 7, q = at((s1 + s2) / 2, top + 0.3, w)
        B.add(paint(new THREE.BoxGeometry(Math.abs(s2 - s1), 0.4, 0.35), q2 => q2.setRGB(...WH)), woodM, M(q.x, q.y, q.z, 0, ry))
        for (let s = Math.min(s1, s2); s <= Math.max(s1, s2); s += 0.5) BULB.push(at(s, top + 0.6, w))
        // the rods from the beam's end down to the leaf
        const rp = at(s1, 0, w); B.add(paint(new THREE.BoxGeometry(0.1, top - deckY(s1), 0.1), q2 => q2.setRGB(...WH)), woodM, M(rp.x, (top + deckY(s1)) / 2, rp.z, 0, ry))
        if (side > 0) { const cp = at(pm, 0, 0); B.add(paint(new THREE.BoxGeometry(0.4, 0.4, W + 0.6), q2 => q2.setRGB(...WH)), woodM, M(cp.x, top - 0.2, cp.z, 0, ry)); for (let k = -W / 2; k <= W / 2; k += 0.5) BULB.push(at(pm, top + 0.05, k)) }
      }
    }
    if (DBG) console.log('magere brug', L.toFixed(1), W.toFixed(1), 'piers', piers.map(p => p.toFixed(1)).join(' '), 'bulbs', BULB.length)
  }

  // ---- the boats frozen in along the quays. Long ones are old barges made homes (a lofted ship's hull, a bow that
  //      rises, the wheelhouse aft, the hold roofed over with portholes along it, a rail round the foredeck, tyres
  //      hung as fenders); short wide ones are arks (a concrete pontoon, a house on it, a terrace at one end). Each has its
  //      gangplank to the quay. And small open boats, snow in them, frozen in against the walls.
  const winM = glowM
  const BT = tiled(), BWT = tiled(), BIKES = [] // [x, y, z, ry]
  let BOATS = null, BW = null // the tile being built
  // a hull, lofted: stations along x, each a section (flat bottom, a chine, upright sides, the deck), the bow drawn in
  //   and raised; in the frame mat (x along, y up from the keel, z across)
  const hull = (E, mat, L, W, H, col, bow = 1) => {
    const N = 16, st = [], AF = [0.22, 0.06, 0.04], DK = [0.05, 0.05, 0.05]
    for (let i = 0; i <= N; i++) {
      const s = i / N; let hw = W / 2
      if (s > 0.76) hw *= Math.pow(Math.max(0, Math.cos((((s - 0.76) / 0.24) * Math.PI) / 2)), 0.55)
      if (s < 0.1) hw *= 0.78 + 0.22 * Math.sin(((s / 0.1) * Math.PI) / 2)
      hw = Math.max(hw, 0.05)
      const yb = s > 0.8 ? ((s - 0.8) / 0.2) ** 1.6 * H * 0.75 : 0, dh = H + 0.45 * bow * Math.max(0, (s - 0.55) / 0.45) ** 2, yc = yb + Math.min(0.3, H * 0.25), ym = Math.max(yc + 0.05, 0.55)
      st.push([[-hw * 0.8, yb], [-hw, yc], [-hw, ym], [-hw, dh], [hw, dh], [hw, ym], [hw, yc], [hw * 0.8, yb]].map(([z, y]) => V((s - 0.5) * L, y, z).applyMatrix4(mat)))
    }
    const segC = [AF, AF, col, SNOWC, col, AF, AF, DK]
    for (let i = 0; i < N; i++) for (let k = 0; k < 8; k++) { const a = st[i], b = st[i + 1], k2 = (k + 1) % 8; BOATS.quad(a[k], b[k], b[k2], a[k2], segC[k]) }
    for (const e of [st[0], st[N]]) { const c = e.reduce((a, q) => a.add(q), V()).multiplyScalar(1 / 8); for (let k = 0; k < 8; k++) BOATS.tri(c, e[k], e[(k + 1) % 8], col) }
    // a rubbing strake along the sheer
    for (let i = 0; i < N; i++) for (const k of [3, 4]) { const a = st[i][k], b = st[i + 1][k], d = b.clone().sub(a), l = d.length(); if (l < 0.05) continue; const ex = d.normalize(), ez = V(-ex.z, 0, ex.x).normalize(); BOATS.box(basis(a.clone().add(b).multiplyScalar(0.5).add(V(0, -0.08, 0)), ex, ez.clone().cross(ex).normalize(), ez), l + 0.02, 0.14, 0.12, [0.22, 0.16, 0.1]) }
  }
  const win = (f, x, y, w, h, lit, frame = [0.6, 0.6, 0.56]) => { // a window on the face f (x along, y up)
    const c = lit ? [1, rr(0.5, 0.72), rr(0.2, 0.4)].map(v => v * rr(0.4, 0.85)) : [0.012, 0.014, 0.024], T = (a, b) => V(a, b, 0.03).applyMatrix4(f)
    BW.quad(T(x - w / 2, y), T(x + w / 2, y), T(x + w / 2, y + h), T(x - w / 2, y + h), c)
    for (const [a, b, sx, sy] of [[x - w / 2, y + h / 2, 0.07, h + 0.07], [x + w / 2, y + h / 2, 0.07, h + 0.07], [x, y + h, w + 0.07, 0.07], [x, y, w + 0.14, 0.07]]) BOATS.box(f.clone().multiply(new THREE.Matrix4().makeTranslation(a, b, 0.04)), sx, sy, 0.08, frame)
  }
  const plank = (from, dir, yDeck) => { // the gangplank: from the deck's edge out over the ice to the quay
    let d = 0.5; while (d < 7 && wet(from.x + dir.x * d, from.z + dir.z * d) > 0.5) d += 0.25
    const to = from.clone().addScaledVector(dir, d + 0.7).setY(GY + 0.05), a = from.clone().setY(yDeck), ez = to.clone().sub(a), l = ez.length(); ez.normalize()
    const ex = V(dir.z, 0, -dir.x), ey = ez.clone().cross(ex).normalize(), f = basis(a.clone().add(to).multiplyScalar(0.5), ex, ey.y < 0 ? ey.negate() : ey, ez)
    BOATS.box(f, 0.9, 0.08, l, [0.16, 0.11, 0.07])
    for (const s of [-1, 1]) { BOATS.box(f.clone().multiply(new THREE.Matrix4().makeTranslation(s * 0.45, 0.9, 0)), 0.05, 0.05, l, [0.1, 0.1, 0.1]); for (const t of [-0.45, 0, 0.45]) BOATS.box(f.clone().multiply(new THREE.Matrix4().makeTranslation(s * 0.45, 0.45, t * l)), 0.04, 0.9, 0.04, [0.1, 0.1, 0.1]) }
  }
  seed(21)
  const HULL = [[0.04, 0.06, 0.05], [0.03, 0.04, 0.08], [0.1, 0.03, 0.02], [0.05, 0.05, 0.05], [0.02, 0.07, 0.07]]
  const CAB = [[0.4, 0.38, 0.33], [0.12, 0.08, 0.05], [0.05, 0.12, 0.08], [0.1, 0.14, 0.2], [0.35, 0.12, 0.06], [0.45, 0.42, 0.32]]
  for (const h of HB) {
    (BOATS = BT.at(h.x, h.z)), (BW = BWT.at(h.x, h.z))
    const L = h.L, Wd = h.W, ax = V(Math.cos(h.a), 0, Math.sin(h.a)), ac = V(-ax.z, 0, ax.x), ry = -h.a
    const F = (x, y, z, r = 0) => new THREE.Matrix4().makeBasis(ax, UP, ac).setPosition(V(h.x, 0, h.z).addScaledVector(ax, x).addScaledVector(ac, z).setY(y)).multiply(new THREE.Matrix4().makeRotationY(r))
    const landSide = wet(h.x + ac.x * (Wd / 2 + 2.5), h.z + ac.z * (Wd / 2 + 2.5)) < wet(h.x - ac.x * (Wd / 2 + 2.5), h.z - ac.z * (Wd / 2 + 2.5)) ? 1 : -1
    const cab = CAB[Math.floor(rr(CAB.length))], hc = HULL[Math.floor(rr(HULL.length))], flip = rr() < 0.5 ? 1 : -1
    if (L / Wd > 3.4 && L > 13) {
      // a barge
      const H = 1.5, base = ICE - 0.55, yd = base + H
      hull(BOATS, F(0, base, 0, flip > 0 ? 0 : Math.PI), L, Wd, H, hc)
      const xs = -flip * (L / 2 - 2.6), wl = 2.6
      BOATS.box(F(xs, yd + 1.05, 0), wl, 2.1, Wd * 0.72, [0.2, 0.13, 0.08])
      BOATS.box(F(xs, yd + 2.16, 0), wl + 0.35, 0.12, Wd * 0.8, [0.15, 0.15, 0.15])
      for (const side of [-1, 1]) { const f = F(xs, yd, side * Wd * 0.36, side > 0 ? 0 : Math.PI); for (let k = 0; k < 2; k++) win(f, (k - 0.5) * 1.15, 1.0, 0.8, 0.75, rr() < 0.6) }
      win(F(xs + flip * wl / 2, yd, 0, flip * Math.PI / 2), 0, 1.0, Wd * 0.5, 0.75, rr() < 0.6)
      const c0 = xs + flip * (wl / 2 + 0.4), c1 = flip * (L / 2 - 3.2), lc = Math.abs(c1 - c0), cm = (c0 + c1) / 2
      if (lc > 2) {
        BOATS.box(F(cm, yd + 0.6, 0), lc, 1.2, Wd * 0.8, cab)
        for (const s of [-1, 1]) BOATS.box(F(cm, yd + 1.32, s * Wd * 0.2).multiply(new THREE.Matrix4().makeRotationX(s * 0.32)), lc + 0.2, 0.1, Wd * 0.46, [0.12, 0.12, 0.13])
        for (const side of [-1, 1]) { const f = F(cm, yd, side * Wd * 0.4, side > 0 ? 0 : Math.PI); for (let x = -lc / 2 + 0.9; x < lc / 2 - 0.6; x += 1.7) win(f, x, 0.4, 0.45, 0.45, rr() < 0.55, [0.55, 0.45, 0.2]) }
        BOATS.box(F(cm + 0.5, yd + 1.9, Wd * 0.15), 0.13, 1.1, 0.13, [0.08, 0.08, 0.08]), BOATS.box(F(cm + 0.5, yd + 2.48, Wd * 0.15), 0.28, 0.08, 0.28, [0.08, 0.08, 0.08])
      }
      // the foredeck: a rail round it, pots, a bike
      const fx0 = flip * (L / 2 - 3.0)
      for (const side of [-1, 1]) for (let x = 0; x < 2.6; x += 0.65) BOATS.box(F(fx0 + flip * x, yd + 0.5, side * (Wd / 2 - 0.12) * (1 - x / 4)), 0.04, 1, 0.04, [0.6, 0.6, 0.6])
      for (const side of [-1, 1]) BOATS.box(F(fx0 + flip * 1.3, yd + 1.0, side * (Wd / 2 - 0.12) * 0.82, -side * flip * 0.18), 2.7, 0.05, 0.05, [0.6, 0.6, 0.6])
      for (let k = 0; k < 3; k++) BOATS.box(F(fx0 + flip * rr(0.3, 1.5), yd + 0.2, rr(-0.5, 0.5)), 0.4, 0.4, 0.4, [0.25, 0.12, 0.08])
      if (rr() < 0.6) { const p = V(h.x, 0, h.z).addScaledVector(ax, cm).addScaledVector(ac, -landSide * (Wd / 2 - 0.5)); BIKES.push([p.x, yd + 0.02, p.z, -h.a]) }
      // tyres hung along the side
      for (let x = -L / 2 + 2; x < L / 2 - 2; x += rr(2.5, 4)) for (const side of [-1, 1]) BOATS.box(F(x, yd - 0.55, side * (Wd / 2 + 0.07)), 0.55, 0.55, 0.16, [0.02, 0.02, 0.02])
      plank(V(h.x, 0, h.z).addScaledVector(ax, cm).addScaledVector(ac, landSide * Wd / 2), ac.clone().multiplyScalar(landSide), yd)
    } else {
      // an ark
      const base = ICE - 0.45, yp = base + 1.0, lh = L * rr(0.7, 0.82), hh = rr(2.3, 2.9), xh = -flip * (L - lh) / 2 * 0.95, wh = Wd * 0.84
      BOATS.box(F(0, base + 0.5, 0), L, 1.0, Wd, [0.24, 0.24, 0.25])
      BOATS.box(F(xh, yp + hh / 2, 0), lh, hh, wh, cab)
      if (rr() < 0.5) BOATS.box(F(xh, yp + hh + 0.08, 0), lh + 0.5, 0.16, wh + 0.5, [0.1, 0.1, 0.1])
      else BOATS.box(F(xh, yp + hh, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 4)), lh + 0.4, wh * 0.72, wh * 0.72, [0.06, 0.05, 0.05])
      const nw = Math.max(1, Math.floor(lh / 1.9))
      for (const side of [-1, 1]) { const f = F(xh, yp, side * wh / 2, side > 0 ? 0 : Math.PI); for (let k = 0; k < nw; k++) win(f, ((k + 0.5) / nw - 0.5) * lh, 0.75, 0.95, 1.15, rr() < 0.55) }
      const fe = F(xh - flip * lh / 2, yp, 0, -flip * Math.PI / 2); win(fe, -wh * 0.2, 0.75, 0.9, 1.15, rr() < 0.5), BW.quad(...[[0.2, 0], [1.1, 0], [1.1, 2.0], [0.2, 2.0]].map(([a, b]) => V(a, b, 0.03).applyMatrix4(fe)), [0.05, 0.03, 0.02])
      // the terrace: boards, a rail, a bench, pots
      const xt = flip * (L / 2 - (L - lh) / 2), lt = L - lh - 0.2
      BOATS.box(F(xt, yp + 0.04, 0), lt, 0.08, Wd - 0.1, [0.2, 0.14, 0.08])
      for (let z = -Wd / 2 + 0.1; z <= Wd / 2 - 0.1; z += 0.7) BOATS.box(F(xt + flip * lt / 2, yp + 0.5, z), 0.04, 1, 0.04, [0.1, 0.1, 0.1])
      BOATS.box(F(xt + flip * lt / 2, yp + 1.0, 0), 0.05, 0.05, Wd - 0.2, [0.1, 0.1, 0.1])
      BOATS.box(F(xt, yp + 0.3, -Wd * 0.3), lt * 0.5, 0.45, 0.45, [0.15, 0.1, 0.06])
      for (let k = 0; k < 3; k++) BOATS.box(F(xt + rr(-lt / 3, lt / 3), yp + 0.25, rr(0, Wd * 0.4)), 0.45, 0.5, 0.45, [0.2, 0.1, 0.06])
      BOATS.box(F(xh + rr(-lh / 3, lh / 3), yp + hh + 0.6, wh * 0.2), 0.12, 1.2, 0.12, [0.08, 0.08, 0.08])
      plank(V(h.x, 0, h.z).addScaledVector(ax, xh).addScaledVector(ac, landSide * Wd / 2), ac.clone().multiplyScalar(landSide), yp)
    }
  }
  // the quays: walked along every water edge near the bridge. Bikes in clusters at the edge (snow on saddles and
  //   racks), cars snowed in on the street side, small open boats frozen in against the wall
  const QB = [], QC = [], SB = []
  {
    const inBr = (x, z) => BRIDGES.some(({ rings }) => { const r = rings[0]; let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c } return c })
    seed(91)
    for (const w of WATER) for (const r of w.rings) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 2) continue
      const ux = dx / len, uz = dz / len; let nx = -uz, nz = ux
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; if (Math.hypot(mx, mz) > 330) continue
      if (wet(mx + nx * 2.5, mz + nz * 2.5) > 0.5) (nx = -nx), (nz = -nz)   // n points to the land
      let run = 0
      for (let s = 0.5; s < len - 0.5; s += 0.7) {
        const x = a[0] + ux * s, z = a[1] + uz * s
        if (nearEye(x, z, 9) || inBr(x + nx * 2, z + nz * 2)) { run = 0; continue }
        if (run <= 0 && rr() < 0.08) run = Math.floor(rr(3, 12))
        if (run > 0) { run--; QB.push([x + nx * 1.2, GY, z + nz * 1.2, Math.atan2(-nz, nx) + rr(-0.12, 0.12)]) }
        if (Math.abs((s % 5.4) - 0.5) < 0.36 && rr() < 0.45 && wet(x + nx * 4.5, z + nz * 4.5) < 0.3) QC.push([x + nx * 3.5, GY, z + nz * 3.5, Math.atan2(-uz, ux) + rr(-0.04, 0.04)])
        if (Math.abs((s % 37) - 0.5) < 0.36 && rr() < 0.4 && wet(x - nx * 3.5, z - nz * 3.5) > 0.5) SB.push([x - nx * 1.4, z - nz * 1.4, Math.atan2(uz, ux)])
      }
    }
    for (const [x, z, a] of SB) { (BOATS = BT.at(x, z)); const ax = V(Math.cos(a), 0, Math.sin(a)), ac = V(-ax.z, 0, ax.x); hull(BOATS, new THREE.Matrix4().makeBasis(ax, UP, ac).setPosition(V(x, ICE - 0.25, z)), rr(4.5, 6.5), rr(1.6, 2.1), 0.75, HULL[Math.floor(rr(HULL.length))], 0.6) }
  }
  const BOATM = [...BT.meshes(trimM), ...BWT.meshes(winM)]; if (DBG) window.BOATM = BOATM
  // bikes and cars, instanced: the painted parts take each one's colour, the snow and the tyres don't
  {
    const tube = (E, a, b, r, col) => { const d = b.clone().sub(a), l = d.length(), ez = d.normalize(), ex = Math.abs(ez.y) < 0.9 ? UP.clone().cross(ez).normalize() : V(1, 0, 0), ey = ez.clone().cross(ex); E.box(basis(a.clone().addScaledVector(ez, l / 2), ex, ey, ez), r * 2, r * 2, l, col, null) }
    const W1 = [1, 1, 1], bk = emitter(), bs = emitter(), bt = emitter()
    const R_ = V(-0.52, 0.34, 0), BB = V(-0.05, 0.3, 0), S_ = V(-0.2, 0.85, 0), H_ = V(0.33, 0.85, 0), H2 = V(0.38, 0.68, 0), F_ = V(0.52, 0.34, 0)
    for (const [a, b] of [[R_, BB], [BB, S_], [S_, H_], [BB, H2], [R_, S_], [H2, F_], [H_, H2], [H_, V(0.3, 1.0, 0)]]) tube(bk, a, b, 0.02, W1)
    tube(bk, V(0.3, 1.0, -0.28), V(0.3, 1.0, 0.28), 0.015, W1), bk.box(M(-0.5, 0.72, 0), 0.42, 0.03, 0.14, W1, null), tube(bk, V(-0.5, 0.72, 0), R_, 0.012, W1)
    const tor = c => { const g = new THREE.TorusGeometry(0.33, 0.022, 3, 12).toNonIndexed(); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.02), 3)); return g.translate(c.x, c.y, 0) }
    bt.box(M(-0.22, 0.9, 0), 0.25, 0.06, 0.14, [0.02, 0.02, 0.02], null)
    bs.box(M(-0.22, 0.95, 0), 0.27, 0.05, 0.16, SNOWC), bs.box(M(-0.5, 0.76, 0), 0.44, 0.06, 0.17, SNOWC), bs.box(M(0.3, 1.035, 0), 0.06, 0.03, 0.5, SNOWC)
    for (const c of [R_, F_]) bs.box(M(c.x, c.y + 0.35, 0), 0.22, 0.03, 0.05, SNOWC)
    const all = QB.concat(BIKES), BC = [[0.03, 0.03, 0.03], [0.05, 0.12, 0.06], [0.3, 0.05, 0.04], [0.15, 0.18, 0.22], [0.5, 0.45, 0.35], [0.3, 0.14, 0.06], [0.03, 0.06, 0.15]]
    const mk = (E, list, mat, colF) => DETAIL.push(...instTiled(E.geom(), mat, list, colF))
    const bl = all.map(([x, y, z, a]) => ({ m: M(x, y, z, 0, a, rr(-0.05, 0.05)), c: new THREE.Color(...BC[Math.floor(rr(BC.length))]) }))
    const btg = mergeG([bt.geom(), tor(R_), tor(F_)]); mk(bk, bl, trimM, 1), mk({ geom: () => btg }, bl, trimM), mk(bs, bl, trimM)
    // cars: a body from its side profile (bumper, bonnet, windscreen, roof, rear window, boot), narrower above the
    //   waist; round wheels; glass; snow lying on the roof, the bonnet and the boot
    const cb = emitter(), cd = emitter(), cs = emitter()
    const PR = [[-2.05, 0.3], [2.05, 0.3], [2.1, 0.72], [1.05, 0.86], [0.5, 1.38], [-1.15, 1.42], [-1.7, 0.98], [-2.08, 0.9]], zw = y => (y > 1 ? 0.72 : 0.87)
    const side = PR.map(([x, y]) => [V(x, y, -zw(y)), V(x, y, zw(y))]), ctr = [V(-0.2, 0.8, -0.87), V(-0.2, 0.8, 0.87)]
    for (let i = 0; i < PR.length; i++) { const j = (i + 1) % PR.length; cb.quad(side[i][0], side[j][0], side[j][1], side[i][1], W1); for (const k of [0, 1]) cb.tri(ctr[k], side[i][k], side[j][k], W1) }
    const glass = [0.008, 0.01, 0.018], gl = (a, b, c, d) => cd.quad(a, b, c, d, glass)
    gl(V(1.0, 0.9, -0.74), V(0.53, 1.34, -0.68), V(0.53, 1.34, 0.68), V(1.0, 0.9, 0.74)), gl(V(-1.66, 1.0, -0.7), V(-1.14, 1.38, -0.66), V(-1.14, 1.38, 0.66), V(-1.66, 1.0, 0.7))
    for (const z of [-0.725, 0.725]) gl(V(-1.5, 1.0, z * 1.005), V(0.85, 1.0, z * 1.005), V(0.42, 1.33, z * 1.005), V(-1.08, 1.36, z * 1.005))
    const wheel = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12).rotateX(Math.PI / 2).toNonIndexed(); wheel.deleteAttribute('uv')
    const wc = new Float32Array(wheel.attributes.position.count * 3).fill(0.02); wheel.setAttribute('color', new THREE.BufferAttribute(wc, 3))
    const wheels = []; for (const x of [-1.35, 1.32]) for (const z of [-0.78, 0.78]) wheels.push(wheel.clone().translate(x, 0.32, z))
    for (const z of [-0.6, 0.6]) cd.box(M(2.08, 0.62, z), 0.04, 0.12, 0.3, [0.5, 0.45, 0.32], null), cd.box(M(-2.09, 0.7, z), 0.04, 0.1, 0.28, [0.25, 0.02, 0.01], null)
    cs.box(M(-0.32, 1.5, 0), 1.6, 0.16, 1.42, SNOWC), cs.box(M(1.55, 0.86, 0), 1.0, 0.1, 1.68, SNOWC), cs.box(M(-1.9, 0.98, 0), 0.32, 0.08, 1.66, SNOWC)
    const cdg = mergeG([cd.geom(), ...wheels]), cdE = { geom: () => cdg }
    const CC = [[0.3, 0.3, 0.32], [0.05, 0.05, 0.06], [0.4, 0.05, 0.04], [0.05, 0.1, 0.25], [0.5, 0.5, 0.5], [0.1, 0.15, 0.1]]
    const cl = QC.map(([x, y, z, a]) => ({ m: M(x, y, z, 0, -a), c: new THREE.Color(...CC[Math.floor(rr(CC.length))]) }))
    mk(cb, cl, trimM, 1), mk(cdE, cl, trimM), mk(cs, cl, trimM)
    // the Amsterdammertjes: the cast-iron bollards, oxblood red with three crosses, along the pavements' edges
    {
      const bo = paint(mergeG([new THREE.CylinderGeometry(0.075, 0.09, 0.85, 7).translate(0, 0.425, 0), new THREE.CylinderGeometry(0.1, 0.1, 0.06, 7).translate(0, 0.62, 0), new THREE.SphereGeometry(0.08, 7, 3, 0, TAU, 0, Math.PI / 2).translate(0, 0.85, 0)]), (q, x, y, z, nx, ny) => q.setRGB(...(ny > 0.6 && y > 0.86 ? SNOWC : [0.16, 0.04, 0.03])))
      const BW_ = [9, 7.5, 6], list = []
      for (const { head: [cl], p: pts } of ROADS) {
        if (cl !== 1 && cl !== 2) continue
        const off = BW_[cl] / 2 + 0.3
        for (let i = 0; i < pts.length - 1; i++) {
          const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len
          if (Math.hypot(ax, az) > 320) continue
          for (let t = 1.5; t < len - 1.5; t += 3.2) for (const sd of [-1, 1]) {
            const x = ax + ux * t - uz * off * sd, z = az + uz * t + ux * off * sd
            if (wet(x, z) > 0.1 || wet(x + 1.6, z) + wet(x - 1.6, z) + wet(x, z + 1.6) + wet(x, z - 1.6) > 0.1 || nearEye(x, z, 6)) continue
            list.push(M(x, GY, z))
          }
        }
      }
      DETAIL.push(...instTiled(bo, trimM, list.map(m => ({ m }))))
      if (DBG) console.log('bollards', list.length)
    }
    if (DBG) window.BOATDBG = { QB, QC, SB, HB }
    if (DBG) console.log('boats', HB.length, 'small boats', SB.length, 'bikes', all.length, 'cars', QC.length, 'boat tris', BT.count)
  }

  // ---- the trees (bare elms and limes with snow along their limbs), the street lamps; instanced
  const twig = (a, b, r0, r1, sides) => { const dd = b.clone().sub(a), l = dd.length(); return new THREE.CylinderGeometry(r1, r0, l, sides, 1, true).translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dd.normalize())).translate(a.x, a.y, a.z) }
  const treeM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
  const TT = [0, 1, 2, 3].map(v => {
    seed(100 + v); const parts = []
    const grow = (p, dir, len, r, n) => { const q = p.clone().addScaledVector(dir, len); parts.push(twig(p, q, r, r * 0.65, n > 2 ? 6 : n > 1 ? 4 : 3)); if (n > 0) { const k = n > 2 ? 2 + Math.floor(rr(2)) : 3; for (let i = 0; i < k; i++) { const nd = dir.clone().add(V(rr(-0.9, 0.9), rr(0.05, 0.6), rr(-0.9, 0.9))).normalize(); grow(q, nd, len * rr(0.62, 0.8), r * 0.62, n - 1) } } }
    grow(V(0, 0, 0), V(rr(-0.05, 0.05), 1, rr(-0.05, 0.05)).normalize(), 4.2, 0.28, 4)
    const g = mergeG(parts); return paint(g, (q, x, y, z, nx, ny) => q.setRGB(...(ny > 0.35 && y > 2 ? [0.55, 0.58, 0.65] : [0.05, 0.045, 0.04])))
  })
  {
    const pts = TREES.filter(([x, z]) => wet(x, z) < 0.3), per = TT.map(() => [])
    seed(31); pts.forEach(p => per[Math.floor(rr(TT.length))].push(p))
    per.forEach((list, k) => { const im = new THREE.InstancedMesh(TT[k], treeM, list.length); list.forEach(([x, z], i) => im.setMatrixAt(i, M(x, GY - 0.1, z, 0, rr(TAU), 0, rr(0.85, 1.25)))); scene.add(im) })
  }
  const LAMPP = LAMPS.filter(([x, z]) => wet(x, z) < 0.3)
  {
    const pole = paint(mergeG([new THREE.CylinderGeometry(0.06, 0.09, 4.2, 6).translate(0, 2.1, 0), new THREE.CylinderGeometry(0.18, 0.12, 0.25, 6).translate(0, 4.25, 0), new THREE.ConeGeometry(0.32, 0.35, 6).translate(0, 5.0, 0)]), (q, x, y, z, nx, ny) => q.setRGB(...(ny > 0.6 && y > 4.9 ? SNOWC : [0.03, 0.05, 0.04])))
    const glass = new THREE.CylinderGeometry(0.22, 0.15, 0.45, 6).translate(0, 4.6, 0)
    const pm = new THREE.InstancedMesh(pole, treeM, LAMPP.length), gm = new THREE.InstancedMesh(glass, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.05, 0.55) }), LAMPP.length)
    LAMPP.forEach(([x, z], i) => { pm.setMatrixAt(i, M(x, GY, z)), gm.setMatrixAt(i, M(x, GY, z)), BULB.push(V(x, GY + 4.6, z).setComponent(1, GY + 4.6)) })
    scene.add(pm, gm)
  }

  // ---- the people: a crowd on the Magere Brug and along the quays, more out on the ice; skaters going round
  const COAT = [[0.06, 0.06, 0.07], [0.2, 0.04, 0.03], [0.04, 0.08, 0.18], [0.16, 0.14, 0.1], [0.03, 0.1, 0.06], [0.25, 0.22, 0.2], [0.35, 0.3, 0.1]]
  const personG = paint(mergeG([new THREE.CylinderGeometry(0.19, 0.25, 1.05, 7).translate(0, 1.02, 0), new THREE.CylinderGeometry(0.08, 0.08, 0.55, 5).translate(-0.1, 0.27, 0), new THREE.CylinderGeometry(0.08, 0.08, 0.55, 5).translate(0.1, 0.27, 0), new THREE.SphereGeometry(0.13, 8, 6).translate(0, 1.72, 0), new THREE.SphereGeometry(0.145, 8, 4, 0, TAU, 0, Math.PI / 2).translate(0, 1.76, 0), new THREE.CylinderGeometry(0.06, 0.05, 0.6, 5).translate(0, -0.3, 0).rotateZ(0.14).translate(-0.24, 1.48, 0), new THREE.CylinderGeometry(0.06, 0.05, 0.6, 5).translate(0, -0.3, 0).rotateZ(-0.14).translate(0.24, 1.48, 0), new THREE.CylinderGeometry(0.21, 0.2, 0.12, 7).translate(0, 1.54, 0)]), (q, x, y) => q.setRGB(...(y > 1.6 && y < 1.78 ? [0.5, 0.36, 0.28] : [1, 1, 1])))
  const PEOPLE = []
  seed(41)
  if (MB) { const o = obb(MB), d = V(Math.cos(o.an), 0, Math.sin(o.an)), sd = V(-d.z, 0, d.x); for (let i = 0; i < 150; i++) { const s = rr(-o.L / 2 + 2, o.L / 2 - 2), w = (rr() < 0.5 ? -1 : 1) * rr(o.W / 2 - 1.1, o.W / 2 - 0.4), p = V(o.x, 0, o.z).addScaledVector(d, s).addScaledVector(sd, w); PEOPLE.push([p.x, GY + 0.55 + 1.1 * (1 - (s / (o.L / 2)) ** 2), p.z, Math.atan2(-sd.x * Math.sign(w), -sd.z * Math.sign(w)) + rr(-0.5, 0.5)]) } }
  // along the quays of the Amstel and out on the ice
  for (let i = 0; i < 4000 && PEOPLE.length < 900; i++) {
    const x = rr(-140, 140), z = rr(-330, 330), w = wet(x, z), near = wet(x + 2.5, z) + wet(x - 2.5, z)
    if (nearEye(x, z, 14)) continue
    if (w < 0.5 && near > 0.5 && Math.abs(z) > 12) PEOPLE.push([x, GY, z, rr(TAU)])
    else if (w > 0.5 && rr() < 0.08 && Math.abs(z) > 20) PEOPLE.push([x, ICE + 0.02, z, rr(TAU)])
  }
  {
    const pm = new THREE.InstancedMesh(personG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), PEOPLE.length), c = new THREE.Color()
    PEOPLE.forEach(([x, y, z, a], i) => { const s = rr() < 0.12 ? 0.7 : rr(0.92, 1.06); pm.setMatrixAt(i, M(x, y, z, rr(-0.05, 0.05), a, 0, s)), pm.setColorAt(i, c.setRGB(...COAT[Math.floor(rr(COAT.length))]).multiplyScalar(rr(0.7, 1.3))) })
    scene.add(pm)
  }
  B.build(scene, { cast: false, receive: false })
  // the skaters: each round its own loop on the ice, a whole number of laps a loop; leaning into the turn as the
  //   physics asks (tan of the lean = v² / r·g), bent forward, swaying side to side with each stroke
  const SK = []
  seed(43)
  for (let k = 0; k < 400 && SK.length < 70; k++) {
    const z = rr(-320, 320); if (Math.abs(z) < 25 || nearEye(riverX(z), z, 16)) continue
    const cx = riverX(z) + rr(-15, 15), rx = rr(6, 22), rz = rr(14, 45)
    let ok = true; for (let a = 0; a < TAU; a += 0.4) if (wet(cx + rx * Math.cos(a), z + rz * Math.sin(a)) < 0.5 || nearEye(cx + rx * Math.cos(a), z + rz * Math.sin(a), 6)) ok = false
    if (!ok) continue
    const per = Math.PI * (3 * (rx + rz) - Math.sqrt((3 * rx + rz) * (rx + 3 * rz))), laps = Math.max(1, Math.round((rr(3.5, 6.5) * LOOP) / per))
    SK.push({ cx, cz: z, rx, rz, laps: laps * (rr() < 0.5 ? 1 : -1), ph: rr(), st: 40 + Math.floor(rr(20)), sc: rr() < 0.15 ? 0.72 : rr(0.92, 1.05), c: COAT[Math.floor(rr(COAT.length))].map(v => v * rr(0.7, 1.3)) })
  }
  const skM = new THREE.InstancedMesh(personG.clone().translate(0, -0.05, 0), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), SK.length)
  SK.forEach((k, i) => skM.setColorAt(i, new THREE.Color(...k.c))), (skM.frustumCulled = false), scene.add(skM)
  const skQ = new THREE.Quaternion(), skE = new THREE.Euler(0, 0, 0, 'YXZ'), skMx = new THREE.Matrix4(), skP = V(), skS = V()
  const skate = t => SK.forEach((k, i) => {
    const ph = (t / LOOP) * k.laps + k.ph, a = ph * TAU, x = k.cx + k.rx * Math.cos(a), z = k.cz + k.rz * Math.sin(a)
    const dx = -k.rx * Math.sin(a) * Math.sign(k.laps), dz = k.rz * Math.cos(a) * Math.sign(k.laps), v = (Math.abs(k.laps) * TAU * Math.hypot(dx, dz)) / LOOP
    const ddx = -k.rx * Math.cos(a), ddz = -k.rz * Math.sin(a), cur = Math.abs(dx * ddz - dz * ddx) / Math.pow(dx * dx + dz * dz, 1.5) // curvature
    const lean = Math.atan((v * v * cur) / G), stroke = Math.sin(TAU * (t / LOOP) * k.st + k.ph * 9)
    const side = Math.sign(k.laps) * (dx * ddz - dz * ddx > 0 ? 1 : -1)
    skE.set(0.38, Math.atan2(dx, dz), -side * lean + stroke * 0.12), skQ.setFromEuler(skE)
    skP.set(x + stroke * 0.25 * (dz / Math.hypot(dx, dz)), ICE + 0.03, z - stroke * 0.25 * (dx / Math.hypot(dx, dz)))
    skM.setMatrixAt(i, skMx.compose(skP, skQ, skS.setScalar(k.sc)))
  }) || (skM.instanceMatrix.needsUpdate = true)

  // sparklers in the crowd on the bridge: each a spray of sparks thrown out and falling, short-lived, crackling
  {
    const SP = PEOPLE.slice(0, 150).filter((_, i) => i % 6 === 0), NSP = 70, n = SP.length * NSP, a = new Float32Array(n * 4), b = new Float32Array(n * 4); seed(47)
    SP.forEach(([x, y, z, r], s) => { for (let k = 0; k < NSP; k++) a.set([x + Math.sin(r) * 0.35, y + 1.35, z + Math.cos(r) * 0.35, rr()], (s * NSP + k) * 4), b.set([rr(-1, 1), rr(-0.2, 1), rr(-1, 1), rr()], (s * NSP + k) * 4) })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('sa', new THREE.BufferAttribute(a, 4)), g.setAttribute('sb', new THREE.BufferAttribute(b, 4))
    const m = new THREE.ShaderMaterial({ uniforms: { time: U.time, res: U.res }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 sa, sb; uniform float time; uniform vec2 res; varying float vB;
        void main(){
          float rate = 3. + 2. * sb.w, u = fract(time * rate + sa.w * 7.), age = u / rate;          // a spark every so often, living a fraction of a second
          vec3 v = normalize(sb.xyz) * (2.5 + 2. * sa.w), p = sa.xyz + v * age * .6 + vec3(0., -4.9 * age * age, 0.) + vec3(0., -.05 * fract(time / 60.), 0.);
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          float px = .05 * projectionMatrix[1][1] * res.y * .5 / -mv.z; gl_PointSize = clamp(px * 2., 1.2, 6.);
          vB = (1. - u) * (u < .02 ? 3. : 1.) * step(.25, fract(sin(floor(time * 30.) + sa.w * 91.) * 4375.)) * min(1., px * 3.);
        }`,
      fragmentShader: `varying float vB; void main(){ vec2 q = gl_PointCoord - .5; float r2 = dot(q, q) * 4.; gl_FragColor = vec4(vec3(1., .85, .6) * vB * exp(-r2 * 3.) * 1.4, 1.); }` })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false, scene.add(pts)
  }

  // the bulbs: soft points, warm white, a little flicker in the old wiring
  {
    const n = BULB.length, p = new Float32Array(n * 3), s = new Float32Array(n); seed(51)
    BULB.forEach((b, i) => { p.set([b.x, b.y, b.z], i * 3), (s[i] = rr()) })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)), g.setAttribute('sd', new THREE.BufferAttribute(s, 1))
    const m = new THREE.ShaderMaterial({ uniforms: { time: U.time, res: U.res }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float sd; uniform float time; uniform vec2 res; varying float vB; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; float px = .5 * projectionMatrix[1][1] * res.y * .5 / -mv.z; gl_PointSize = clamp(px * 1.6, 1.5, 24.); vB = (.8 + .2 * sin(time * (3. + sd * 5.) + sd * 40.)) * min(1., px * px / 1.5) * .45; }`,
      fragmentShader: `varying float vB; void main(){ vec2 q = gl_PointCoord - .5; float r2 = dot(q, q) * 4.; gl_FragColor = vec4(vec3(1., .78, .5) * vB * (exp(-r2 * 9.) * 1.6 + .18 * exp(-r2 * 2.)), 1.); }` })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false, scene.add(pts)
  }

  // ---- the eighteen lights, and the same in arrays for the shaders that light themselves (smoke, snow, the ice)
  const LP = Array.from({ length: NSH }, () => new THREE.Vector4(0, -1e4, 0, 0)), LC = Array.from({ length: NSH }, () => new THREE.Color())
  const LIGHTS = LP.map(() => { const l = new THREE.PointLight(0xffffff, 0, 0, 2); scene.add(l); return l })
  const tSL = new THREE.DataTexture(SLOT, 8, NPR, THREE.RGBAFormat, THREE.FloatType); tSL.needsUpdate = true
  const AMB = { value: new THREE.Color(0.008, 0.009, 0.014) }
  const FU = { time: U.time, L: { value: LOOP }, SL: { value: tSL }, wind: { value: WIND }, res: U.res, LP: { value: LP }, LC: { value: LC }, amb: AMB, fogC: { value: scene.fog.color }, fogD: { value: scene.fog.density }, mask: SU.mask, MR: SU.MR }
  const FWV = `uniform sampler2D SL; uniform float time, L; uniform vec3 wind;
    vec4 R(int s, int k){ return texelFetch(SL, ivec2(k, s), 0); }
    vec3 VT(float tau){ return wind + vec3(0., -9.81, 0.) * tau; }
    vec3 X(vec3 p, vec3 v, float tau, float a){ vec3 vT = VT(tau); return p + vT * a + (v - vT) * tau * (1. - exp(-a / tau)); }
    vec3 Vel(vec3 v, float tau, float a){ vec3 vT = VT(tau); return vT + (v - vT) * exp(-a / tau); }
    float h11(float x){ return fract(sin(x * 127.1) * 43758.5453); }`

  // ---- the ice: a mirror under a scratched, rippled surface, swept black in long stretches, drifted with snow along the
  //      quays and in patches, the snow lit by the bursts
  {
    const ICEs = {
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D tDiffuse, mask; uniform vec4 LP[${NSH}]; uniform vec3 LC[${NSH}], amb, fogC; uniform float fogD, MR; varying vec4 vUv; varying vec3 vW; ${NOISE}
        float wat(vec2 p){ vec2 uv = (p + MR) / (2. * MR); return texture2D(mask, vec2(uv.x, 1. - uv.y)).r; }
        void main(){
          vec3 V = normalize(cameraPosition - vW); float F = .02 + .98 * pow(1. - max(V.y, 0.), 5.);
          float sc = fbm(vec2(vW.x * 2.5, vW.z * .6) + fbm(vW.xz * .2) * 3.);                    // skate scratches
          vec2 d = (vec2(fbm(vW.xz * .09), fbm(vW.xz * .09 + 5.)) - .5) * .04 + (sc - .5) * vec2(.01, .004);
          vec4 u = vUv; u.xy += d * u.w; vec3 r = vec3(0.);
          for (int k = 0; k < 4; k++) { vec2 o = (vec2(float(k - (k / 2) * 2), float(k / 2)) - .5) * .004 * u.w; r += texture2DProj(tDiffuse, vec4(u.xy + o, u.zw)).rgb; }
          r *= .25;
          vec3 lit = amb; for (int k = 0; k < ${NSH}; k++) { vec3 l = LP[k].xyz - vW; float dd = dot(l, l); lit += LC[k] * LP[k].w * max(l.y, 0.) * inversesqrt(dd) / dd; }
          float edge = 1. - min(min(wat(vW.xz + vec2(2., 0.)), wat(vW.xz - vec2(2., 0.))), min(wat(vW.xz + vec2(0., 2.)), wat(vW.xz - vec2(0., 2.))));
          float sn = smoothstep(.64, .78, fbm(vW.xz * vec2(.02, .012) + 3.) + .25 * fbm(vW.xz * .25)) * .9; sn = max(sn, smoothstep(.3, .8, edge + (fbm(vW.xz * .3) - .5) * .6));
          float frost = smoothstep(.55, .8, sc) * .5;
          vec3 ice = vec3(.003, .005, .009) + r * (.25 + .75 * F) * (1. - frost * .5) + vec3(.55, .6, .7) * lit * (.012 + frost * .08) / 3.14159;
          vec3 col = mix(ice, vec3(.64, .67, .75) * lit / 3.14159, sn);
          float dist = length(cameraPosition - vW); col = mix(fogC, col, exp(-fogD * fogD * dist * dist));
          gl_FragColor = vec4(col, 1.); }`,
    }
    const ice = new Reflector(new THREE.PlaneGeometry(2 * MR, 2 * MR), { shader: ICEs, textureWidth: 1024, textureHeight: 1024, clipBias: 0.003, multisample: 0 })
    ice.rotation.x = -Math.PI / 2, (ice.position.y = ICE), scene.add(ice)
    // the small things (window trim, bikes, bollards, cars) are left out of the reflection: lost in its ripples anyway
    const rb = ice.onBeforeRender; ice.onBeforeRender = function (...a) { DETAIL.forEach(m => (m.visible = false)); rb.apply(this, a); DETAIL.forEach(m => (m.visible = true)) }
    Object.assign(ice.material.uniforms, { LP: FU.LP, LC: FU.LC, amb: AMB, fogC: FU.fogC, fogD: FU.fogD, mask: SU.mask, MR: SU.MR })
  }

  // ---- the firing sites: racks of mortars on the ice, crates, a rope round them
  {
    const R = bag(), dk = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }); seed(61)
    for (const S of SITES) {
      for (let k = 0; k < 7; k++) R.add(paint(new THREE.BoxGeometry(6, 0.9, 1.3), (q, x, y, z, nx, ny) => q.setRGB(...(ny > 0.5 ? [0.5, 0.52, 0.58] : [0.14, 0.1, 0.07]))), dk, M(S.x + rr(-16, 16), ICE + 0.45, S.z + rr(-12, 12), 0, rr(-0.3, 0.3)))
      for (let k = 0; k < 40; k++) R.add(paint(new THREE.CylinderGeometry(0.16, 0.18, 1.1, 8), q => q.setRGB(0.08, 0.08, 0.09)), dk, M(S.x + rr(-16, 16), ICE + 0.55, S.z + rr(-12, 12)))
      for (let k = 0; k < 28; k++) { const a = (k / 28) * TAU, p = V(S.x + Math.cos(a) * 24, ICE + 0.5, S.z + Math.sin(a) * 18); R.add(paint(new THREE.CylinderGeometry(0.04, 0.05, 1, 5), q => q.setRGB(0.6, 0.1, 0.05)), dk, M(p.x, p.y, p.z)) }
    }
    R.build(scene, { cast: false, receive: false })
  }

  // ---- the stars: per slot, the shell itself and its stars, each a point and a trail of points behind it (its streak,
  //      or the sparks it shed); what each is, read from the slot texture, so a slot can be refilled with any shell
  {
    const n = NPR * NS * NT, st = new Float32Array(n * 4); seed(3)
    for (let s = 0, k = 0; s < NPR; s++) for (let j = 0; j < NS; j++) { const rnd = rr(); for (let i = 0; i < NT; i++, k++) st.set([s, j, i, rnd], k * 4) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('st', new THREE.BufferAttribute(st, 4))
    const m = new THREE.ShaderMaterial({
      uniforms: FU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 st; uniform float fogD; uniform vec2 res; varying vec3 vC; ${FWV}
        float env(float a, float burn){ return smoothstep(0., .2, a) * smoothstep(0., .2, a) * (1. - smoothstep(burn * .8, burn, a)) * (1.2 - .4 * clamp(a / burn, 0., 1.)); }
        void main(){
          int s = int(st.x + .5), j = int(st.y + .5); float i = st.z, rnd = st.w;
          vec4 r0 = R(s, 0), r1 = R(s, 1), r7 = R(s, 7);
          float a = mod(time - r0.w, L), fuse = r1.w, b = 0., sz = .35; vec3 p = vec3(0.), col = vec3(0.);
          gl_Position = vec4(0., 0., 2., 1.); vC = vec3(0.);
          if (j == 0) {                                                    // the shell climbing
            vec3 m = r0.xyz, v0 = r1.xyz; bool tail = r7.z > .5;
            if (a > fuse + .05) return;
            if (i < .5) { p = X(m, v0, ${TAUL.toFixed(1)}, a); b = smoothstep(0., .05, a) * (tail ? 1. : .5); col = tail ? vec3(.9, .5, .2) : vec3(.4, .2, .08); sz = tail ? .5 : .35; }
            else if (!tail) { float as = a - i * .012; if (as < 0.) return; p = X(m, v0, ${TAUL.toFixed(1)}, as); b = (1. - i / ${NT}.) * .3; col = vec3(.4, .2, .08); }
            else { float as = a - (i + h11(i + rnd * 91.) * .8 - .4) * .045, D = a - as; if (as < 0. || D < 0. || as > fuse) return;
              vec3 ps = X(m, v0, ${TAUL.toFixed(1)}, as), vs = Vel(v0, ${TAUL.toFixed(1)}, as) * .25, vT = VT(.1); p = ps + (vs - vT) * .1 * (1. - exp(-D / .1)) + vT * D; b = exp(-D / .35) * .9; col = vec3(1., .55, .2); sz = .3; }
          } else {
            vec4 r2 = R(s, 2), r3 = R(s, 3), r4 = R(s, 4), r5 = R(s, 5), r6 = R(s, 6);
            int n = int(r2.w + .5), shape = int(r7.x + .5), kind = int(r5.w + .5);
            int pj = j - 1, ch = 0; if (shape == 4) { ch = pj - (pj / 5) * 5; pj = pj / 5; }
            if (pj >= n) return;
            float fj = float(pj), fn = float(n), fs = float(s), h1 = h11(fj * 1.7 + fs * 13.1), h2 = h11(fj * 3.3 + 7. + fs), h3 = h11(fj * 5.9 + 3.1 + fs * 2.7);
            vec3 P = r2.xyz, vb = r3.xyz, A = r4.rgb, Bc = r5.rgb, nr = normalize(r6.xyz); float speed = r3.w, burn = r4.w * (.85 + .3 * h2), tau = r6.w * (.9 + .2 * h3);
            sz = r7.y; col = A;
            vec3 e1 = normalize(cross(nr, abs(nr.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), e2 = cross(nr, e1), d; float sp = 1.;
            if (shape == 1) { float an = fj / fn * 6.2831853; d = e1 * cos(an) + e2 * sin(an); }
            else if (shape == 2) { float an = fj / fn * 6.2831853 + (h1 - .5) * .4, el = .2 + .6 * h2; d = vec3(cos(an) * cos(el), sin(el), sin(an) * cos(el)); }
            else if (shape == 6) { float t = fj / fn * 6.2831853, sx = sin(t); vec2 q = vec2(16. * sx * sx * sx, 13. * cos(t) - 5. * cos(2. * t) - 2. * cos(3. * t) - cos(4. * t)) / 17.; d = e1 * q.x - e2 * q.y + nr * (h1 - .5) * .06; }
            else if (shape == 5 && fj < fn * .35) { float an = fj / (fn * .35) * 6.2831853; d = e1 * cos(an) + e2 * sin(an); sp = 1.25; col = Bc; }
            else { float y = 1. - 2. * (fj + .5) / fn, r = sqrt(max(0., 1. - y * y)), an = 2.3999632 * fj; d = normalize(vec3(cos(an) * r, y, sin(an) * r) + (vec3(h1, h2, h3) - .5) * .12);
              if (shape == 3 && mod(fj, 2.) > .5) { sp = .42; col = Bc; }
              if (shape == 5) sp = .7; }
            float as = a - fuse - h1 * .03; vec3 v = vb + d * speed * sp * (.9 + .2 * h3), p0 = P; int kd = kind;
            if (ch > 0) {                                                  // the crossette's four, from the end of the star's burn
              vec3 ps = X(P, v, tau, burn), vs = Vel(v, tau, burn), f = normalize(vs), u1 = normalize(cross(f, vec3(0., 1., .3))), u2 = cross(f, u1);
              vec2 cc = ch == 1 ? vec2(1., 0.) : ch == 2 ? vec2(-1., 0.) : ch == 3 ? vec2(0., 1.) : vec2(0., -1.);
              p0 = ps; v = vs + (u1 * cc.x + u2 * cc.y) * 26.; as -= burn; burn = 1.3 * (.9 + .2 * h2); tau = .7; kd = 1; sz = .8;
            }
            if (as < 0.) return;
            float ex = 1. - exp(-as / tau), crowd = mix(.2, 1., ex * ex);   // packed tight at first: dimmer
            if (i < .5) {                                                  // the star
              b = env(as, burn) * 1.4 * crowd; p = X(p0, v, tau, as);
              if (kd == 4) b *= step(.5, fract(as * 7.5 + rnd * 5.)) * 1.3;
              if (kd == 5) col = as < burn * .5 ? A : Bc;
            } else if (kd == 0 || kd == 4 || kd == 5) {                    // the streak the eye draws behind it
              float at = as - i * .014; if (at < 0.) return; b = env(at, burn) * (1. - i / ${NT}.) * .55 * crowd; p = X(p0, v, tau, at);
              if (kd == 4) b *= step(.5, fract(at * 7.5 + rnd * 5.)) * 1.3;
              if (kd == 5) col = at < burn * .5 ? A : Bc;
            } else {                                                       // the sparks it shed as it burned
              float dt = kd == 1 ? .04 : kd == 2 ? .15 : .09, ts = kd == 1 ? .06 : kd == 2 ? .32 : .1, life = kd == 1 ? .32 : kd == 2 ? 2. : .7;
              float at = as - (i + h11(i + rnd * 91.) * .8 - .4) * dt, D = as - at;
              if (at > 0. && at < burn && D > 0.) {
                vec3 ps = X(p0, v, tau, at), vs = Vel(v, tau, at) * .7, vT = VT(ts);
                p = ps + (vs - vT) * ts * (1. - exp(-D / ts)) + vT * D; b = env(at, burn) * exp(-D / life) * .8; col = Bc; sz *= .55;
                if (kd == 3) b *= pow(h11(floor(as * 22.) + rnd * 97. + i * 13.), 5.) * 4.;
              }
            }
          }
          if (b < .004) { gl_Position = vec4(0., 0., 2., 1.); return; }
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          float px = sz * projectionMatrix[1][1] * res.y * .5 / -mv.z, q = clamp(px, 1.8, 64.); gl_PointSize = q;
          float dist = -mv.z; vC = col * b * 2.6 * min(1., (px * px) / (q * q) * 1.6) * exp(-fogD * fogD * dist * dist * .5);
        }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 q = gl_PointCoord - .5; float r2 = dot(q, q) * 4.; gl_FragColor = vec4(vC * (exp(-r2 * 4.) + .15 * exp(-r2)), 1.); }`,
    })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false, (pts.renderOrder = 5), scene.add(pts)
  }

  // ---- and all over town, the streets' own fireworks (it is New Year's night in Amsterdam): stick rockets let off
  //      from the streets, a second of thrust (the motor pushing along the stick against gravity and drag), the coast
  //      up to the top, a small burst. Same closed forms: under thrust the terminal velocity is just shifted by the
  //      thrust (wind + (a·dir − g)·τ); then on from where the motor burned out.
  {
    const NRK = 420, NSR = 44, NTR = 10, TR = 2.2, RK = new Float32Array(NRK * 6 * 4), streets = []
    for (const { head: [cl], p } of ROADS) if (cl <= 4) for (const q of p) if (!nearEye(q[0], q[1], 40) && Math.hypot(q[0], q[1]) < 520) streets.push(q)
    const vt = (acc, dir, o = V()) => o.set(WIND.x + acc * dir.x * TR, WIND.y + (acc * dir.y - G) * TR, WIND.z + acc * dir.z * TR)
    const Xg = (p, v, vT, a) => { const e = TR * (1 - Math.exp(-a / TR)); return p.clone().addScaledVector(vT, a).addScaledVector(v.clone().sub(vT), e) }
    const Vg = (v, vT, a) => vT.clone().add(v.clone().sub(vT).multiplyScalar(Math.exp(-a / TR)))
    seed(71)
    const RCOL = [RED, GRN, BLU, GOLD, SIL, PUR, CYA, PNK, GOLD, RED]
    for (let r = 0; r < NRK; r++) {
      const q = streets[Math.floor(rr(streets.length))], m = V(q[0] + rr(-3, 3), GY + 0.3, q[1] + rr(-3, 3)), dir = V(rr(-0.18, 0.18), 1, rr(-0.18, 0.18)).normalize()
      const acc = rr(45, 70), tb = rr(0.9, 1.3), v0 = dir.clone().multiplyScalar(6), vT1 = vt(acc, dir), p1 = Xg(m, v0, vT1, tb), v1 = Vg(v0, vT1, tb), vT2 = vt(0, dir)
      const tc = -TR * Math.log((0 - vT2.y) / (v1.y - vT2.y)) * 0.92, P = Xg(p1, v1, vT2, tc), vb = Vg(v1, vT2, tc), c = RCOL[Math.floor(rr(RCOL.length))]
      const rows = [[m.x, m.y, m.z, rr(LOOP)], [dir.x, dir.y, dir.z, acc], [p1.x, p1.y, p1.z, tb], [v1.x, v1.y, v1.z, tc], [P.x, P.y, P.z, rr(20, 34)], [...c, rr() < 0.3 ? 1 : 0]]
      rows.forEach((v, k) => RK.set(v, (r * 6 + k) * 4))
    }
    const tRK = new THREE.DataTexture(RK, 6, NRK, THREE.RGBAFormat, THREE.FloatType); tRK.needsUpdate = true
    const n = NRK * NSR * NTR, a = new Float32Array(n * 4); seed(72)
    for (let r = 0, k = 0; r < NRK; r++) for (let j = 0; j < NSR; j++) { const rnd = rr(); for (let i = 0; i < NTR; i++, k++) a.set([r, j, i, rnd], k * 4) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('rk', new THREE.BufferAttribute(a, 4))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...FU, RK: { value: tRK } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 rk; uniform sampler2D RK; uniform float time, L, fogD; uniform vec3 wind; uniform vec2 res; varying vec3 vC;
        vec4 Q(int r, int k){ return texelFetch(RK, ivec2(k, r), 0); }
        vec3 Xg(vec3 p, vec3 v, vec3 vT, float a, float tau){ return p + vT * a + (v - vT) * tau * (1. - exp(-a / tau)); }
        vec3 Vg(vec3 v, vec3 vT, float a, float tau){ return vT + (v - vT) * exp(-a / tau); }
        float h11(float x){ return fract(sin(x * 127.1) * 43758.5453); }
        void main(){
          int r = int(rk.x + .5), j = int(rk.y + .5); float i = rk.z, rnd = rk.w, b = 0., sz = .25; vec3 p = vec3(0.), col = vec3(1., .6, .3);
          vec4 q0 = Q(r, 0), q1 = Q(r, 1), q2 = Q(r, 2), q3 = Q(r, 3), q4 = Q(r, 4), q5 = Q(r, 5);
          float a = mod(time - q0.w, L), tb = q2.w, tc = q3.w; gl_Position = vec4(0., 0., 2., 1.); vC = vec3(0.);
          vec3 dir = q1.xyz, vT1 = wind + (q1.w * dir - vec3(0., 9.81, 0.)) * ${TR.toFixed(1)}, vT2 = wind - vec3(0., 9.81 * ${TR.toFixed(1)}, 0.), v0 = dir * 6.;
          if (j == 0) {                                                    // the rocket: its motor's sparks under thrust
            float as = a - i * .03 - h11(i + rnd * 31.) * .02; if (as < 0. || as > tb + tc) return;
            vec3 ps = as < tb ? Xg(q0.xyz, v0, vT1, as, ${TR.toFixed(1)}) : Xg(q2.xyz, q3.xyz, vT2, as - tb, ${TR.toFixed(1)});
            float D = a - as, on = as < tb ? 1. : .12; p = ps + (vec3(h11(i * 3. + rnd), h11(i * 5. + rnd), h11(i * 7. + rnd)) - .5) * D * 6. - vec3(0., 4.9 * D * D, 0.);
            b = on * exp(-D / .12) * (i < .5 ? 1.5 : .7);
          } else {                                                         // the burst
            float as = a - tb - tc; if (as < 0.) return;
            float fj = float(j), y = 1. - 2. * (fj - .5) / ${NSR - 1}., rr = sqrt(max(0., 1. - y * y)), an = 2.3999632 * fj;
            vec3 d = normalize(vec3(cos(an) * rr, y, sin(an) * rr) + (vec3(h11(fj + rnd), h11(fj * 2. + rnd), h11(fj * 3. + rnd)) - .5) * .2);
            vec3 v = Vg(q3.xyz, vT2, tc, ${TR.toFixed(1)}) + d * q4.w * (.85 + .3 * rnd), vTs = wind - vec3(0., 9.81 * .5, 0.);
            float at = as - i * .02, burn = 1.6 + .8 * rnd; if (at < 0. || at > burn) return;
            p = Xg(q4.xyz, v, vTs, at, .5); col = q5.rgb;
            b = smoothstep(0., .1, at) * (1. - smoothstep(burn * .7, burn, at)) * (1. - i / ${NTR}.) * (i < .5 ? 1.2 : .5);
            if (q5.w > .5) b *= step(.4, h11(floor(at * 20.) + fj * 7. + i));   // crackling
            sz = .6;
          }
          if (b < .004) { gl_Position = vec4(0., 0., 2., 1.); return; }
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          float px = sz * projectionMatrix[1][1] * res.y * .5 / -mv.z, qq = clamp(px, 1.5, 32.); gl_PointSize = qq;
          float dist = -mv.z; vC = col * b * 3.5 * min(1., (px * px) / (qq * qq) * 1.6) * exp(-fogD * fogD * dist * dist * .5);
        }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 q = gl_PointCoord - .5; float r2 = dot(q, q) * 4.; gl_FragColor = vec4(vC * (exp(-r2 * 4.) + .15 * exp(-r2)), 1.); }`,
    })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false, (pts.renderOrder = 5), scene.add(pts)
  }

  // ---- the smoke: soft clouds along each climb and where the stars burned, drifting downwind, lit by every burst
  {
    const NP = 30, n = NPR * NP, sm = new Float32Array(n * 4); seed(4)
    for (let s = 0, k = 0; s < NPR; s++) for (let j = 0; j < NP; j++, k++) sm.set([s, j, rr(), rr()], k * 4)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('sm', new THREE.BufferAttribute(sm, 4))
    const m = new THREE.ShaderMaterial({
      uniforms: FU, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 sm; uniform float fogD; uniform vec3 amb, fogC; uniform vec2 res; uniform vec4 LP[${NSH}]; uniform vec3 LC[${NSH}]; varying vec3 vC; varying float vA, vR; ${FWV}
        void main(){
          int s = int(sm.x + .5), k = int(sm.y + .5); vec4 r0 = R(s, 0), r1 = R(s, 1), r2 = R(s, 2), r3 = R(s, 3), r6 = R(s, 6);
          float a = mod(time - r0.w, L), fuse = r1.w; bool rise = k < 6;
          float rel = rise ? fuse * (float(k) + .5) / 6. : fuse + sm.w * .4, age = a - rel, life = rise ? 14. : 28.;
          vA = 0.; gl_Position = vec4(0., 0., 2., 1.); if (age < 0. || age > life) return;
          vec3 dir = normalize(vec3(h11(float(k) * 3.1 + float(s)), h11(float(k) * 7.7 + float(s) * 3.), h11(float(k) * 1.3 + float(s) * 5.)) - .5);
          vec3 base = rise ? X(r0.xyz, r1.xyz, ${TAUL.toFixed(1)}, rel) : r2.xyz + dir * r3.w * r6.w * (.1 + .55 * sm.z);
          vec3 p = base + wind * age * (.8 + .4 * sm.z) + vec3(0., (rise ? .6 : .12) * age, 0.);
          float R0 = rise ? 1.2 + float(k) * .4 : 4. + 5. * sm.z, Rr = R0 + (rise ? 4. : 14.) * (1. - exp(-age / 5.)) + .2 * age;
          vec3 lit = amb * 2.; for (int q = 0; q < ${NSH}; q++) { vec3 d = LP[q].xyz - p; lit += LC[q] * LP[q].w / (dot(d, d) + Rr * Rr * 4.) * .0025; }
          lit = lit / (1. + max(max(lit.r, lit.g), lit.b) * .25);
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(2. * Rr * projectionMatrix[1][1] * res.y * .5 / -mv.z, 2., 1000.);
          float dist = -mv.z; vC = mix(fogC, lit * vec3(.8, .8, .82), exp(-fogD * fogD * dist * dist));
          vA = (rise ? .2 : .12) * smoothstep(0., .6, age) * smoothstep(life, life * .4, age) * (.6 + .4 * sm.z) * smoothstep(15., 70., dist); vR = sm.z;
        }`,
      fragmentShader: `varying vec3 vC; varying float vA, vR; ${NOISE}
        void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2., n = fbm(q * 3.5 + vR * 31.); float a = vA * smoothstep(1., .25, r + (n - .5) * .7); if (a < .002) discard; gl_FragColor = vec4(vC * a, a); }`,
    })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false, (pts.renderOrder = 4), scene.add(pts)
  }

  // ---- the snow: falling gently through it all, carried on the wind, every flake lit by the bursts near it. Boxes round
  //      the eye that come round whole each loop: the drift along the wind is a whole number of boxes per loop
  const WS = Math.hypot(WIND.x, WIND.z), WD = V(WIND.x / WS, 0, WIND.z / WS), DRIFT = WS * LOOP
  {
    const SNV = `attribute vec4 sd; attribute vec2 qd; uniform float time, L, B, falls, size, alpha, fogD, near, ws; uniform vec3 wd, amb, fogC, ctr; uniform vec2 res;
      uniform vec4 LP[${NSH}]; uniform vec3 LC[${NSH}]; varying vec2 vQ; varying float vA; varying vec3 vC;
      void main(){
        float ph = mod(time, L) / L; vec3 wb = vec3(-wd.z, 0., wd.x);
        float ca = dot(ctr, wd), cb = dot(ctr, wb), k = floor(falls + sd.w * 2.), T = 6.2831853;
        float a = ca + mod(sd.x * B + ws * L * ph - ca + B * .5, B) - B * .5;
        float b = cb + mod(sd.z * B - cb + B * .5, B) - B * .5;
        float y = ctr.y + mod(B * (sd.y - ph * k) - ctr.y + B * .5, B) - B * .5;
        float k1 = 7. + floor(sd.y * 11.), k2 = 5. + floor(sd.x * 9.);
        vec3 p = wd * a + wb * b + vec3(0., y, 0.) + (wd * sin(T * (ph * k1 + sd.z)) + wb * sin(T * (ph * k2 + sd.y))) * .35;
        vec4 mv = viewMatrix * vec4(p, 1.), cp = projectionMatrix * mv;
        float dist = length(p - cameraPosition), f0 = alpha * smoothstep(.5 * B, .3 * B, length(p - ctr)) * smoothstep(.15, .8, -mv.z) * smoothstep(near, near * 2. + .01, dist) * step(${ICE.toFixed(2)}, p.y);
        if (f0 < .003 || any(greaterThan(abs(cp.xy), vec2(cp.w * 1.1 + .5)))) { gl_Position = vec4(0., 0., 2., 1.); vA = 0.; return; }
        vec3 c = amb * 3.; for (int i = 0; i < ${NSH}; i++) { vec3 d = LP[i].xyz - p; c += LC[i] * (LP[i].w / (dot(d, d) + 1.)) * .1; }
        float r = size * (.5 + sd.w), rp = -mv.z * 1.5 / (res.y * projectionMatrix[1][1]), rq = max(r, rp);
        mv.xy += qd * rq; gl_Position = projectionMatrix * mv; vQ = qd;
        vC = mix(fogC, c, exp(-fogD * fogD * dist * dist)); vA = f0 * (r * r) / (rq * rq);
      }`
    const SNF = `varying vec2 vQ; varying float vA; varying vec3 vC; void main(){ float a = vA * smoothstep(1., .2, length(vQ)); if (a < .002) discard; gl_FragColor = vec4(vC * a, a); }`
    const SNOW = []
    const flakes = (n, B, size, falls, alpha, sdS, near = 0) => {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('qd', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2)), g.setIndex([0, 1, 2, 0, 2, 3])
      const a = new Float32Array(n * 4); seed(sdS); for (let i = 0; i < n * 4; i++) a[i] = rr(); g.setAttribute('sd', new THREE.InstancedBufferAttribute(a, 4)), (g.instanceCount = n)
      const m = new THREE.ShaderMaterial({ uniforms: { ...FU, B: { value: B }, size: { value: size }, falls: { value: falls }, alpha: { value: alpha }, ctr: { value: V() }, near: { value: near }, ws: { value: WS }, wd: { value: WD } }, vertexShader: SNV, fragmentShader: SNF, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false, scene.add(mesh), SNOW.push(mesh)
    }
    flakes(30000, DRIFT / 8, 0.012, 2, 0.7, 91, 1.2), flakes(50000, DRIFT / 3, 0.03, 1, 0.75, 92, 4), flakes(60000, DRIFT / 2, 0.06, 1, 0.6, 93, 14)
    var snowFollow = () => SNOW.forEach((s, i) => s.material.uniforms.ctr.value.copy(camera.position).addScaledVector(camera.getWorldDirection(V()), [0, 0.15, 0.4][i] * s.material.uniforms.B.value))
  }

  // ---- click: a shell fired at where you point. Point at the ice and it goes up from there; point at the sky and the
  //      nearer site aims for it (its launch solved for that point, with the wind). The slot dark longest is reloaded.
  const ray = new THREE.Raycaster(), CLICK = ['peony', 'chrys', 'willow', 'ring', 'heart', 'saturn', 'crossette', 'palm', 'kamuro', 'pistil', 'strobe', 'change', 'willow', 'chrys']
  const PAL = [[RED, RED], [GRN, GOLD], [BLU, SIL], [PUR, GOLD], [GOLD, GOLD], [SIL, CH], [CYA, CH], [PNK, PNK], [RED, GRN], [WHT, WHT]]
  let nClick = 0
  const fire = (t, ndc) => {
    ray.setFromCamera(ndc, camera); const o = ray.ray.origin, d = ray.ray.direction; let m, P
    const sIce = d.y < -1e-3 ? (ICE - o.y) / d.y : -1, hit = sIce > 0 ? o.clone().addScaledVector(d, sIce) : null
    if (hit && sIce < 700 && wet(hit.x, hit.z) > 0.5) (m = hit.setY(ICE + 0.3)), (P = m.clone().add(V(rr(-8, 8), rr(85, 140), rr(-8, 8))))
    else {
      const S = SITES.slice().sort((a, b) => a.distanceToSquared(o) - b.distanceToSquared(o))[0], h = V(d.x, 0, d.z), hl2 = Math.max(h.lengthSq(), 1e-6)
      let s = Math.max(30, ((S.x - o.x) * d.x + (S.z - o.z) * d.z) / hl2)
      P = o.clone().addScaledVector(d, s)
      if (P.y < 70) { if (d.y > 0.02) (s = (70 - o.y) / d.y), (P = o.clone().addScaledVector(d, s)); else P.set(S.x, 120, S.z) }
      if (P.y > 230) P.multiplyScalar(1).setY(230)
      m = S.clone().add(V(rr(-10, 10), 0, rr(-8, 8)))
    }
    let best = 0, bd = -1; SL.forEach((sl, i) => { const a = (((t - sl.t0) % LOOP) + LOOP) % LOOP; if (a > bd) (bd = a), (best = i) })
    const type = CLICK[nClick % CLICK.length], [A, Bc] = PAL[Math.floor(rr(PAL.length))]; nClick++
    program(best, { t0: t, type, m, P, A, B: Bc, nrm: type === 'heart' ? camera.position.clone().sub(P).setY(0) : undefined }), (tSL.needsUpdate = true)
  }
  if (!REC) renderer.domElement.addEventListener('pointerdown', e => { const r = renderer.domElement.getBoundingClientRect(); fire(U.time.value, new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)) })

  // ---- the camera
  const cq = Q.get('cam')?.split(',').map(Number)
  const pa = V(), la = V(), ms = new THREE.Vector2()
  const cam = (camera, t) => {
    const S = SHOTS.find(s => t >= s[0] && t < s[1]) ?? SHOTS[0], f = smooth(clamp((t - S[0]) / (S[1] - S[0])))
    pa.fromArray(S[2]).lerp(V(...S[3]), f), la.fromArray(S[4]).lerp(V(...S[5]), f)
    if (pointer.active && !REC) ms.lerp(pointer, 0.05)
    camera.position.copy(pa), camera.lookAt(la), camera.rotateY(-ms.x * 0.08), camera.rotateX(ms.y * 0.05)
    if (camera.fov !== S[6]) (camera.fov = S[6]), camera.updateProjectionMatrix()
  }

  // ---- each frame: where each shell's light is and how much of it is burning
  const LA = { p: V(), c: new THREE.Color(), I: 0 }, LB = { p: V(), c: new THREE.Color(), I: 0 }, env = (b, burn) => (1 - Math.exp(-b / 0.03)) * Math.exp(-b / (burn * 0.55)) * (1 - smooth((b - burn) / (burn * 0.4)))
  if (DBG) window.DBG = { SL, SITES, program, fire, camera, scene, tSL, DETAIL }
  return (t, p) => {
    cam(camera, (((t % LOOP) + LOOP) % LOOP))
    if (cq) { camera.position.set(cq[0], cq[1], cq[2]), camera.lookAt(cq[3], cq[4], cq[5]); if (cq[6]) (camera.fov = cq[6]), camera.updateProjectionMatrix() }
    camera.updateMatrixWorld(), snowFollow(), skate(t)
    const lit = (s, o) => {
      const a = (((t - s.t0) % LOOP) + LOOP) % LOOP; let I = 0
      if (a < s.fuse) { X(s.m, s.v0, TAUL, a, o.p); I = (s.T.tail ? 300 : 80) + (a < 0.3 ? 2e4 * Math.exp(-a / 0.05) : 0); o.c.setRGB(1, 0.55, 0.22); if (a < 0.3) o.p.lerp(s.m, Math.exp(-a / 0.05)) }
      else { const b = a - s.fuse; X(s.P, s.vb, s.T.tau, b, o.p); I = s.type === 'salute' ? s.I * Math.exp(-b / 0.07) : s.I * env(b, s.T.burn * (s.T.shape === 4 ? 2.4 : 1)); o.c.copy(s.col) }
      return (o.I = I), o
    }
    for (let i = 0; i < NSH; i++) {
      const A = lit(SL[i], LA), Bq = lit(SL[i + NSH], LB), w = A.I >= Bq.I ? A : Bq, Lt = LIGHTS[i]
      Lt.position.copy(w.p), (Lt.intensity = w.I), Lt.color.copy(w.c), LP[i].set(w.p.x, w.p.y, w.p.z, w.I), LC[i].copy(w.c)
    }
  }
}, { loop: LOOP, eye: [-2, 4.1, -1], fog: 0.0014, bloom: 0.75, parallax: 0, poster: 0.5 })
