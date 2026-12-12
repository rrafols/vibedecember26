import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// the lantern rope (in the day's colours: lanterns in the accent, the mist and sky in the haze): a narrow old-town alley on a wet, misty night, two ropes strung wall to wall with six paper
// lanterns each. Everything hangs and swings: the ropes and strings are a Verlet chain, the lanterns are heavy points
// on it, gusts come down the alley, they knock into each other and into the walls. The mist is lit properly: each
// lantern's light is integrated along every view ray through the fog (inverse square, done analytically per pixel)
// out to where that ray meets a wall or the ground, so each lantern sits in its own sphere of glowing air, and the
// spheres move as the lanterns swing. The cobbles are wet and the puddles hold the lanterns upside down.
// Drag a rope or a lantern and let go. Click a lantern to spin it.
// The alley is built out in detail: separate houses with stone bases, quoins, cornices, dressed windows and shutters,
// balconies, doors with fanlights, shopfronts with roller shutters and signs, pavements with kerbs and bollards, drains.
const N = 12, W = 2.6, GY = -2.2, BACK = -30, LOOP = 24, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let s2 = 11; const r2 = (a = 1, b) => { s2 = (s2 * 16807) % 2147483647; const u = (s2 - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
go('lantern rope', ({ scene, camera }) => {
  scene.children.forEach(o => { if (o.isDirectionalLight) o.intensity *= 0.1; if (o.isHemisphereLight) o.intensity *= 0.3 }), (scene.environmentIntensity = 0.05)
  const A = new THREE.Color(C.accent), Hz = new THREE.Color(C.haze), Ik = new THREE.Color(C.ink)   // the day's mood: lanterns in the accent, the air in the haze
  const sat = c => { const h = {}; c.getHSL(h); return c.setHSL(h.h, Math.min(1, h.s * 1.25), h.l * 0.82) }
  const AUR = new THREE.Color('#3dffb0'), MINT = new THREE.Color('#9fe8cf')   // the month's aurora green and the solstice mint, either side of today
  const PAL = [A.clone(), A.clone().lerp(AUR, 0.65), A.clone().lerp(new THREE.Color('#b04cff'), 0.45), Hz.clone().lerp(MINT, 0.6).lerp(AUR, 0.25), A.clone().lerp(new THREE.Color('#4a5cff'), 0.4), new THREE.Color('#ffcf70').lerp(new THREE.Color('#ff9a50'), 0.35)].map(sat)   // and two in the gold of the 24th, the light coming back
  const LC = { value: Array.from({ length: N }, (_, i) => PAL[(i * 5) % PAL.length].clone()) }
  const LPu = { value: Array.from({ length: N }, () => V(0, -99, 0)) }, LIu = { value: new Array(N).fill(1) }
  const LU = { LP: LPu, LI: LIu, LC }
  const LIGHT = `uniform vec3 LP[${N}], LC[${N}]; uniform float LI[${N}];
    vec3 lamps(vec3 P, vec3 Nn, float wrap){ vec3 s = vec3(0.); for (int i = 0; i < ${N}; i++){ vec3 d = LP[i] - P; float r2 = dot(d, d);
      s += LC[i] * LI[i] * clamp(dot(Nn, d) * inversesqrt(r2 + 1e-4) * (1. - wrap) + wrap, 0., 1.) / (r2 * .5 + .3); } return s; }`

  // ---- the alley, built in detail: everything static is collected per material and merged, so it costs a handful of draws
  const DETAIL = [], BAG = new Map(), put = (geo, m) => { if (!BAG.has(m)) BAG.set(m, []); BAG.get(m).push(geo.index ? geo.toNonIndexed() : geo); return geo }
  const bx = (w, h, d, x, y, z, m, ry = 0) => put(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z), m)
  const cy = (r1, r2_, h, x, y, z, m, seg = 8, rx = 0, rz = 0) => put(new THREE.CylinderGeometry(r1, r2_, h, seg).rotateX(rx).rotateZ(rz).translate(x, y, z), m)
  const rod = (a, b, r, m, seg = 6) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); return put(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), m) }
  const lump = (x, y, z, sx, sy, sz, m = snowM) => { const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.07 * Math.sin(p.getX(i) * 4 + x * 3) * Math.sin(p.getZ(i) * 3 + z * 2), yy = Math.max(p.getY(i), -0.15); p.setXYZ(i, p.getX(i) * sx * k, (yy > 0 ? Math.pow(yy, 0.8) : yy) * sy * k, p.getZ(i) * sz * k) } g.computeVertexNormals(); put(g.translate(x, y, z), m) }
  const texOf = (draw, n = 512) => { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d'), n); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping, (t.colorSpace = THREE.SRGBColorSpace), (t.anisotropy = 8); return t }
  const plasterT = texOf((g, n) => {
    g.fillStyle = '#4a505c', g.fillRect(0, 0, n, n)
    for (let i = 0; i < 4000; i++) { const l = 30 + r2(40); g.fillStyle = `hsla(${210 + r2(35)},${6 + r2(12)}%,${l}%,${r2(0.05, 0.12)})`; g.beginPath(); g.ellipse(r2(n), r2(n), r2(4, 40), r2(4, 30), r2(3), 0, TAU); g.fill() }
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(22,26,36,${r2(0.08, 0.2)})`; g.fillRect(r2(n), r2(n), r2(4, 14), r2(60, 200)) }
    g.strokeStyle = 'rgba(18,22,32,.35)'; for (let y = 0; y < n; y += 32) for (let x = (y / 32) % 2 * 24; x < n; x += 48) if (r2() < 0.25) g.strokeRect(x, y, 48, 32)
    for (let i = 0; i < 30; i++) { g.strokeStyle = `rgba(14,16,22,${r2(0.2, 0.4)})`, (g.lineWidth = 1); g.beginPath(); let x = r2(n), y = r2(n); g.moveTo(x, y); for (let k = 0; k < 8; k++) g.lineTo(x += r2(-12, 12), y += r2(4, 16)); g.stroke() }   // cracks
  })
  const stoneT = texOf((g, n) => {
    g.fillStyle = '#20242c', g.fillRect(0, 0, n, n)
    for (let y = 0, r = 0; y < n; y += 64, r++) for (let x = -(r % 2) * 48; x < n; x += 96) { const l = 42 + r2(14); g.fillStyle = `hsl(${215 + r2(20)},${5 + r2(6)}%,${l}%)`; g.fillRect(x + 3, y + 3, 90, 58); for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${r2() < 0.5 ? '255,255,255' : '0,0,0'},${r2(0.03, 0.08)})`; g.fillRect(x + 3 + r2(88), y + 3 + r2(56), r2(2, 10), r2(2, 6)) } }
  })
  const flagT = texOf((g, n) => {
    g.fillStyle = '#15181e', g.fillRect(0, 0, n, n)
    for (let y = 0; y < n; y += 128) { let x = 0; while (x < n) { const w = [96, 128, 160][Math.floor(r2(3))]; const l = 30 + r2(12); g.fillStyle = `hsl(${210 + r2(20)},${4 + r2(6)}%,${l}%)`; g.fillRect(x + 3, y + 3, Math.min(w, n - x) - 6, 122); x += w } }
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(0,0,0,${r2(0.04, 0.1)})`; g.fillRect(r2(n), r2(n), r2(1, 4), r2(1, 4)) }
  })
  const PLM = [0x5e6474, 0x6a6478, 0x5a6a64, 0x6e665e].map(c => new THREE.MeshStandardMaterial({ map: plasterT, roughness: 0.92, color: c }))
  const stoneM = new THREE.MeshStandardMaterial({ map: stoneT, roughness: 0.85, color: 0x8a8e9a }), dressM = new THREE.MeshStandardMaterial({ color: 0x585c68, roughness: 0.8 })
  const flagM = new THREE.MeshStandardMaterial({ map: flagT, roughness: 0.3, color: 0x7a808c }), curbM = new THREE.MeshStandardMaterial({ color: 0x4e525c, roughness: 0.35 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x0e1018, roughness: 0.8 }), shutM = [0x1e2a3a, 0x2c2440, 0x22303a, 0x302a44].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }))
  const glassM = new THREE.MeshStandardMaterial({ color: 0x080a10, roughness: 0.14, metalness: 0.95 }), snowM = new THREE.MeshStandardMaterial({ color: 0x7a8498, roughness: 0.75 })
  const iron = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.45, metalness: 0.7 }), zinc = new THREE.MeshStandardMaterial({ color: 0x40464f, roughness: 0.4, metalness: 0.7 })
  const brass = new THREE.MeshStandardMaterial({ color: 0xa08850, roughness: 0.3, metalness: 0.9 }), terra = new THREE.MeshStandardMaterial({ color: 0x8a4a30, roughness: 0.8 }), fir = new THREE.MeshStandardMaterial({ color: 0x14241e, roughness: 0.9 })
  const woodM = new THREE.MeshStandardMaterial({ color: 0x3a3028, roughness: 0.85 }), signM = [0x1a2a3a, 0x2a1a30, 0x1a3028].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }))
  const SW = 0.72, CURB = 0.14   // pavements along both walls
  // a window: stone surround and keystone, sill on brackets, glazing bars, maybe shutters (louvred), a flower box
  const windowAt = (sd, fx, y, z, w, h, upper) => {
    const o = -sd   // outward, into the alley
    bx(0.03, h, w, fx + o * 0.01, y, z, glassM)
    bx(0.05, h, 0.05, fx + o * 0.03, y, z, dark), bx(0.05, 0.05, w, fx + o * 0.03, y + h * 0.18, z, dark)   // mullion, transom
    for (const k of [-1, 1]) { bx(0.05, h + 0.24, 0.12, fx + o * 0.04, y + 0.03, z + k * (w / 2 + 0.06), dressM); bx(0.04, h, 0.04, fx + o * 0.03, y, z + k * w / 2, dark) }
    bx(0.07, 0.14, w + 0.36, fx + o * 0.04, y + h / 2 + 0.1, z, dressM), bx(0.12, 0.26, 0.2, fx + o * 0.07, y + h / 2 + 0.12, z, dressM)   // lintel, keystone
    bx(0.18, 0.07, w + 0.32, fx + o * 0.09, y - h / 2 - 0.04, z, dressM); for (const k of [-1, 1]) bx(0.12, 0.12, 0.08, fx + o * 0.06, y - h / 2 - 0.13, z + k * w * 0.38, dressM)
    lump(fx + o * 0.1, y - h / 2 + 0.0, z, 0.08, 0.03, w / 2 + 0.12)
    const r = r2()
    if (r < 0.5) {   // louvred shutters, open against the wall or closed
      const op = r2() < 0.6, sm = shutM[Math.floor(r2(4))], lw = w / 2
      for (const k of [-1, 1]) {
        const zc = op ? z + k * (w / 2 + 0.06 + lw / 2 + 0.06) : z + k * lw / 2, xo = fx + o * (op ? 0.05 : 0.08)
        bx(0.04, h, 0.05, xo, y, zc - lw / 2 + 0.025, sm), bx(0.04, h, 0.05, xo, y, zc + lw / 2 - 0.025, sm), bx(0.04, 0.06, lw, xo, y + h / 2 - 0.03, zc, sm), bx(0.04, 0.06, lw, xo, y - h / 2 + 0.03, zc, sm), bx(0.04, 0.05, lw, xo, y, zc, sm)
        for (let s = 0; s < 12; s++) { const sy = y - h / 2 + 0.1 + (s + 0.5) * (h - 0.2) / 12; if (Math.abs(sy - y) < 0.04) continue; put(new THREE.BoxGeometry(0.012, 0.055, lw - 0.08).rotateZ(o * 0.5).translate(xo, sy, zc), sm) }
      }
    } else if (r < 0.75 && upper) {   // a window box, snow in it, a few dead stems
      bx(0.22, 0.18, w * 0.9, fx + o * 0.2, y - h / 2 - 0.2, z, woodM), lump(fx + o * 0.2, y - h / 2 - 0.1, z, 0.1, 0.05, w * 0.44)
      for (let s = 0; s < 6; s++) rod(V(fx + o * 0.2, y - h / 2 - 0.1, z + r2(-0.35, 0.35) * w), V(fx + o * r2(0.15, 0.35), y - h / 2 + r2(0.1, 0.3), z + r2(-0.45, 0.45) * w), 0.006, fir, 3)
    }
  }
  const balcony = (sd, fx, y, z, w) => {
    const o = -sd, dpt = 0.6
    bx(dpt, 0.1, w, fx + o * dpt / 2, y, z, dressM), lump(fx + o * dpt / 2, y + 0.06, z, dpt / 2 - 0.02, 0.04, w / 2 - 0.02)
    for (let k = 0; k < 3; k++) bx(0.12, 0.14, 0.1, fx + o * 0.1, y - 0.12, z + (k - 1) * w * 0.4, dressM)
    const rx = fx + o * (dpt - 0.04)
    rod(V(rx, y + 0.85, z - w / 2), V(rx, y + 0.85, z + w / 2), 0.022, iron), rod(V(rx, y + 0.12, z - w / 2), V(rx, y + 0.12, z + w / 2), 0.015, iron)
    for (const k of [-1, 1]) rod(V(rx, y + 0.85, z + k * w / 2), V(fx, y + 0.85, z + k * w / 2), 0.02, iron), rod(V(rx, y + 0.05, z + k * w / 2), V(rx, y + 0.85, z + k * w / 2), 0.02, iron)
    for (let k = 1; k < Math.round(w / 0.11); k++) { const zz = z - w / 2 + k * 0.11; rod(V(rx, y + 0.05, zz), V(rx, y + 0.85, zz), 0.007, iron, 4) }
    lump(rx, y + 0.88, z, 0.03, 0.025, w / 2)
  }
  const door = (sd, fx, z, w, sm) => {
    const o = -sd, h = 2.2, y0 = GY + CURB
    bx(0.05, h, w, fx + o * 0.01, y0 + h / 2, z, sm)
    for (const k of [-1, 1]) for (const j of [0, 1]) bx(0.03, h * 0.36, w / 2 - 0.16, fx + o * 0.04, y0 + 0.35 + j * h * 0.46 + h * 0.18, z + k * w / 4, sm)   // raised panels
    bx(0.04, h, 0.03, fx + o * 0.04, y0 + h / 2, z, dark)
    for (const k of [-1, 1]) bx(0.12, h + 0.6, 0.18, fx + o * 0.05, y0 + (h + 0.6) / 2, z + k * (w / 2 + 0.09), stoneM)
    put(new THREE.CylinderGeometry(w / 2, w / 2, 0.04, 20, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2).translate(fx + o * 0.01, y0 + h + 0.02, z), glassM)   // fanlight
    for (let k = 0; k < 5; k++) { const a = (k / 4) * Math.PI; rod(V(fx + o * 0.03, y0 + h + 0.02, z), V(fx + o * 0.03, y0 + h + 0.02 + Math.sin(a) * w / 2, z + Math.cos(a) * w / 2), 0.012, dark, 4) }
    bx(0.14, 0.16, w + 0.5, fx + o * 0.06, y0 + h + w / 2 + 0.14, z, stoneM)
    bx(0.45, 0.14, w + 0.3, fx + o * 0.22, y0 + 0.07, z, stoneM), lump(fx + o * 0.3, y0 + 0.14, z + w * 0.4, 0.12, 0.05, 0.15)   // step
    put(new THREE.TorusGeometry(0.05, 0.01, 6, 14).rotateY(Math.PI / 2).translate(fx + o * 0.05, y0 + 1.3, z + w * 0.22), brass), bx(0.02, 0.1, 0.14, fx + o * 0.04, y0 + 1.9, z - w / 2 - 0.25, brass)
    if (r2() < 0.6) { const pz = z + (r2() < 0.5 ? -1 : 1) * (w / 2 + 0.45); cy(0.16, 0.12, 0.3, fx + o * 0.25, y0 + 0.15, pz, terra, 12); put(new THREE.ConeGeometry(0.2, 0.7, 8).translate(fx + o * 0.25, y0 + 0.65, pz), fir); lump(fx + o * 0.25, y0 + 0.82, pz, 0.08, 0.06, 0.08) }
  }
  const shop = (sd, fx, z, w) => {
    const o = -sd, y0 = GY + CURB, h = 2.4
    bx(0.03, h, w, fx + o * 0.01, y0 + h / 2, z, glassM)
    for (const k of [-1, 0, 1]) bx(0.1, h, 0.1, fx + o * 0.05, y0 + h / 2, z + k * w / 2, woodM)
    bx(0.12, 0.5, w * 0.98, fx + o * 0.05, y0 + 0.25, z, woodM)   // stall riser
    const down = r2(0.35, 0.8)   // the roller shutter, part way down
    for (let s = 0; s < Math.round(h * down / 0.06); s++) bx(0.04, 0.05, w - 0.1, fx + o * 0.07, y0 + h - 0.03 - s * 0.06, z, zinc)
    bx(0.25, 0.25, w + 0.1, fx + o * 0.12, y0 + h + 0.13, z, zinc)   // shutter box
    bx(0.08, 0.5, w + 0.3, fx + o * 0.06, y0 + h + 0.55, z, signM[Math.floor(r2(3))]), bx(0.09, 0.04, w + 0.34, fx + o * 0.06, y0 + h + 0.8, z, brass), bx(0.09, 0.04, w + 0.34, fx + o * 0.06, y0 + h + 0.3, z, brass)
    // a hanging sign on an iron bracket
    const sy = y0 + h + 1.1, sz = z + w / 2 + 0.3
    rod(V(fx, sy, sz), V(fx + o * 0.75, sy, sz), 0.015, iron), rod(V(fx, sy - 0.3, sz), V(fx + o * 0.5, sy, sz), 0.01, iron)
    for (const k of [0.3, 0.65]) rod(V(fx + o * k, sy, sz), V(fx + o * k, sy - 0.12, sz), 0.006, iron, 3)
    bx(0.45, 0.32, 0.04, fx + o * 0.48, sy - 0.28, sz, signM[Math.floor(r2(3))]), bx(0.47, 0.03, 0.05, fx + o * 0.48, sy - 0.11, sz, brass)
  }
  for (const sd of [-1, 1]) {
    let z0 = 9.5
    while (z0 > BACK + 0.5) {
      const len = Math.min(r2(3.4, 6.2), z0 - BACK + 0.5), z1 = z0 - len, zc = (z0 + z1) / 2
      const fx = sd * (W + r2(-0.08, 0.14)), o = -sd, H = r2(10.5, 15.5), pm = PLM[Math.floor(r2(4))]
      bx(0.5, H, len, fx + sd * 0.25, GY + H / 2, zc, pm)
      // rusticated base: three courses of blocks
      for (let rw = 0; rw < 3; rw++) for (let zz = z1 + 0.02 + (rw % 2) * 0.3; zz < z0 - 0.1; zz += 0.62) { const bl = Math.min(0.58, z0 - 0.02 - zz); if (bl > 0.1) bx(0.06, 0.27, bl, fx + o * 0.03, GY + CURB + 0.15 + rw * 0.3, zz + bl / 2, stoneM) }
      // quoins up both corners
      for (let y = GY + 1.05, k = 0; y < GY + H - 0.8; y += 0.42, k++) for (const ze of [z0, z1]) { const ql = k % 2 ? 0.32 : 0.55, s = ze === z0 ? -1 : 1; bx(0.06, 0.38, ql, fx + o * 0.03, y, ze + s * ql / 2, stoneM) }
      const floors = Math.floor((H - 1.2) / 3)
      for (let f = 1; f < floors; f++) bx(0.1, 0.12, len, fx + o * 0.05, GY + f * 3.1 + 0.1, zc, dressM), lump(fx + o * 0.08, GY + f * 3.1 + 0.18, zc, 0.04, 0.02, len / 2)   // string courses
      // cornice, stepping out, brackets under it, a gutter, snow on top
      const ty = GY + H
      bx(0.2, 0.18, len, fx + o * 0.1, ty - 0.35, zc, dressM), bx(0.38, 0.12, len, fx + o * 0.19, ty - 0.2, zc, dressM), bx(0.55, 0.1, len + 0.1, fx + o * 0.27, ty - 0.09, zc, dressM)
      for (let zz = z1 + 0.25; zz < z0 - 0.1; zz += 0.5) bx(0.3, 0.22, 0.09, fx + o * 0.15, ty - 0.55, zz, dressM)
      cy(0.07, 0.07, len, fx + o * 0.6, ty - 0.08, zc, zinc, 8, Math.PI / 2), lump(fx + o * 0.3, ty, zc, 0.3, 0.1, len / 2 + 0.05)
      // a downpipe at the corner: hopper head, brackets, a shoe at the foot
      const pz = z0 - 0.18, px = fx + o * 0.12
      cy(0.05, 0.05, H - 0.5, px, GY + (H - 0.5) / 2 + 0.25, pz, zinc), bx(0.2, 0.22, 0.2, px, ty - 0.35, pz, zinc)
      for (let y = GY + 1.5; y < ty - 1; y += 1.6) bx(0.16, 0.04, 0.12, fx + o * 0.08, y, pz, iron)
      rod(V(px, GY + 0.35, pz), V(px + o * 0.18, GY + CURB + 0.04, pz), 0.05, zinc)
      // the bays: ground floor first (door, shop or a barred window), then the windows above
      const nb = Math.max(1, Math.floor(len / 1.9)), bay = len / nb
      const gf = r2()
      for (let b = 0; b < nb; b++) {
        const zb = z1 + bay * (b + 0.5)
        if (gf < 0.3 && b === Math.floor(nb / 2) && len > 3.6) shop(sd, fx, zb, Math.min(2.6, bay * 1.6))
        else if (gf < 0.3 && Math.abs(b - Math.floor(nb / 2)) === 1 && len > 3.6) {}
        else if (b === 0 && gf > 0.3 || r2() < 0.25) door(sd, fx, zb, 1.0 + r2(0.25), shutM[Math.floor(r2(4))])
        else { windowAt(sd, fx, GY + 1.75, zb, 0.85, 1.2, false); for (let k = 0; k < 6; k++) rod(V(fx + o * 0.12, GY + 1.12, zb - 0.38 + k * 0.152), V(fx + o * 0.12, GY + 2.38, zb - 0.38 + k * 0.152), 0.01, iron, 4) }
        for (let f = 1; f < floors; f++) {
          const wy = GY + f * 3.1 + 1.45, ww = 0.9 + (f === 1 ? 0.1 : 0), wh = f === 1 ? 1.65 : 1.45
          windowAt(sd, fx, wy, zb, ww, wh, true)
          if (f >= 2 && r2() < 0.16) balcony(sd, fx, wy - wh / 2 - 0.18, zb, Math.min(bay - 0.2, 1.6))
        }
      }
      z0 = z1
    }
    // the pavement: flags on top, a granite kerb along the edge, snow drifted against both
    const pg = new THREE.BoxGeometry(SW, CURB, 42); { const uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.6, uv.getY(i) * 34) }
    put(pg.translate(sd * (W - SW / 2), GY + CURB / 2, BACK + 21 + 3), flagM)
    bx(0.14, CURB + 0.02, 42, sd * (W - SW + 0.07), GY + (CURB + 0.02) / 2, BACK + 24, curbM)
    for (let z = 9; z > BACK + 3; z -= r2(0.35, 0.7)) { lump(sd * (W - 0.1), GY + CURB - 0.02, z, r2(0.16, 0.26), r2(0.07, 0.13), r2(0.5, 0.9)); if (r2() < 0.6) lump(sd * (W - SW - 0.02), GY - 0.01, z, r2(0.08, 0.13), r2(0.03, 0.06), r2(0.4, 0.8)) }
    // bollards along the kerb
    for (let z = 6 - (sd > 0 ? 2 : 0); z > BACK + 4; z -= 4.2) { const x = sd * (W - SW + 0.22); cy(0.07, 0.09, 0.8, x, GY + CURB + 0.4, z, iron, 10), put(new THREE.SphereGeometry(0.085, 10, 6, 0, TAU, 0, Math.PI / 2).translate(x, GY + CURB + 0.8, z), iron), put(new THREE.TorusGeometry(0.085, 0.015, 6, 14).rotateX(Math.PI / 2).translate(x, GY + CURB + 0.6, z), iron), lump(x, GY + CURB + 0.84, z, 0.07, 0.04, 0.07) }
  }
  // down the middle: drain grates and a manhole cover in the gutter
  for (let z = 7; z > BACK + 4; z -= 5.5) { bx(0.36, 0.02, 0.6, 0, GY + 0.005, z, iron); for (let k = 0; k < 7; k++) bx(0.3, 0.025, 0.035, 0, GY + 0.012, z - 0.26 + k * 0.087, dark) }
  cy(0.38, 0.38, 0.025, 0.7, GY + 0.01, -3.5, iron, 28); for (const r of [0.12, 0.22, 0.32]) put(new THREE.TorusGeometry(r, 0.012, 4, 32).rotateX(Math.PI / 2).translate(0.7, GY + 0.025, -3.5), dark)
  // things people leave in alleys: a bicycle against the wall, crates, bins
  { const bxp = -(W - 0.2), bz = 1.2, y0 = GY + CURB, wr = 0.33
    for (const dz of [-0.52, 0.52]) { put(new THREE.TorusGeometry(wr, 0.022, 8, 40).rotateY(Math.PI / 2).translate(bxp, y0 + wr, bz + dz), iron); for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; rod(V(bxp, y0 + wr, bz + dz), V(bxp, y0 + wr + Math.sin(a) * wr, bz + dz + Math.cos(a) * wr), 0.004, zinc, 3) } }
    const pb = V(bxp, y0 + wr, bz), st = V(bxp, y0 + 0.82, bz + 0.05), hd = V(bxp, y0 + 0.85, bz - 0.38), rw = V(bxp, y0 + wr, bz + 0.52), fw = V(bxp, y0 + wr, bz - 0.52)
    const fm = shutM[1]; rod(pb, st, 0.02, fm), rod(st, hd.clone().setY(hd.y - 0.08), 0.02, fm), rod(pb, hd.clone().setY(hd.y - 0.08), 0.022, fm), rod(pb, rw, 0.015, fm), rod(st, rw, 0.013, fm), rod(hd.clone().setY(hd.y - 0.08), fw, 0.018, fm)
    rod(V(bxp - 0.22, hd.y + 0.06, hd.z), V(bxp + 0.22, hd.y + 0.06, hd.z), 0.014, iron), rod(hd.clone().setY(hd.y - 0.08), V(bxp, hd.y + 0.06, hd.z), 0.016, iron), bx(0.12, 0.04, 0.26, bxp, st.y + 0.04, st.z, dark)
    lump(bxp, y0 + 0.86, bz, 0.06, 0.02, 0.12) }
  for (const [x, z, n] of [[W - 0.4, -2.2, 3], [-(W - 0.35), -12.5, 2], [W - 0.35, -18, 2]]) for (let k = 0; k < n; k++) { const y = GY + CURB + 0.2 + k * 0.4, rot = r2(-0.2, 0.2); bx(0.5, 0.38, 0.6, x, y, z, woodM, rot); for (const dy of [-0.12, 0, 0.12]) bx(0.52, 0.03, 0.62, x, y + dy, z, dark, rot); if (k === n - 1) lump(x, y + 0.2, z, 0.24, 0.06, 0.28) }
  for (const [x, z] of [[-(W - 0.32), -6.3], [-(W - 0.32), -5.6], [W - 0.32, -9.2]]) { cy(0.25, 0.22, 0.85, x, GY + CURB + 0.43, z, zinc, 16); cy(0.27, 0.27, 0.05, x, GY + CURB + 0.88, z, zinc, 16); for (const dy of [0.2, 0.6]) put(new THREE.TorusGeometry(0.245, 0.012, 4, 20).rotateX(Math.PI / 2).translate(x, GY + CURB + dy, z), zinc); lump(x, GY + CURB + 0.93, z, 0.2, 0.06, 0.2) }
  // the iron plates the ropes are tied to, and cables sagging across overhead
  for (const [x, y, z] of [[-W, 2.3, 3.2], [W, 2.0, -1.2], [W, 2.7, -5], [-W, 2.5, -10]]) { bx(0.03, 0.3, 0.2, x - Math.sign(x) * 0.0, y, z, iron); put(new THREE.TorusGeometry(0.05, 0.012, 6, 12).rotateY(Math.PI / 2).translate(x - Math.sign(x) * 0.06, y - 0.02, z), iron) }
  for (const [y, za, zb, sg] of [[5.2, 1.5, -2.5, 0.5], [6.4, -7, -4, 0.6], [4.6, -13, -16, 0.4], [7.2, 4, 6.5, 0.7], [5.8, -20, -22, 0.5]]) { const pts = []; for (let k = 0; k <= 16; k++) { const u = k / 16; pts.push(V(-W + 2 * W * u, GY + y - sg * 4 * u * (1 - u), za + (zb - za) * u)) } put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.012, 4), dark) }
  // the end of the alley: steps up with a rail, an arch of dressed stones, black beyond
  for (let k = 0; k < 8; k++) { bx(W * 2, 0.18, 0.5, 0, GY + 0.09 + k * 0.18, BACK + 3 - k * 0.5, curbM); bx(W * 2, 0.03, 0.08, 0, GY + 0.18 + k * 0.18, BACK + 3.22 - k * 0.5, dressM); lump(r2(-1.5, 1.5), GY + 0.19 + k * 0.18, BACK + 3.1 - k * 0.5, 0.4, 0.04, 0.12) }
  for (const x of [-W + 0.4, W - 0.4]) { rod(V(x, GY + 1.0, BACK + 3.2), V(x, GY + 1.0 + 1.44, BACK + 3.2 - 4), 0.025, iron); for (let k = 0; k <= 4; k++) rod(V(x, GY + 0.1 + k * 0.36, BACK + 3.2 - k), V(x, GY + 1.0 + k * 0.36, BACK + 3.2 - k), 0.02, iron) }
  const ash = new THREE.Shape(); ash.moveTo(-W, 0), ash.lineTo(W, 0), ash.lineTo(W, 9), ash.lineTo(-W, 9), ash.lineTo(-W, 0); const ah = new THREE.Path(); ah.moveTo(-1.1, 1.44), ah.lineTo(1.1, 1.44), ah.lineTo(1.1, 3.6), ah.absarc(0, 3.6, 1.1, 0, Math.PI, false), ah.lineTo(-1.1, 1.44); ash.holes.push(ah)
  put(new THREE.ExtrudeGeometry(ash, { depth: 0.6, bevelEnabled: false }).translate(0, GY, BACK - 1.2), PLM[0])
  for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI, rr = 1.25; put(new THREE.BoxGeometry(0.28, 0.42, 0.7).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * rr, GY + 3.6 + Math.sin(a) * rr, BACK - 0.85), k === 5 ? stoneM : dressM) }
  for (const k of [-1, 1]) for (let j = 0; j < 4; j++) bx(0.32, 0.5, 0.7, k * 1.25, GY + 1.69 + j * 0.5, BACK - 0.85, j % 2 ? dressM : stoneM)
  bx(W * 2, 10, 0.3, 0, GY + 5, BACK - 6, dark)
  // world-space texture coordinates for the textured materials, then one mesh per material
  for (const [m, gs] of BAG) {
    const geo = mergeGeometries(gs)
    if (m.map && m !== flagM) { const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv, s = m === stoneM ? 1 / 1.9 : 1 / 3.2; for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); ax > 0.6 ? uv.setXY(i, p.getZ(i) * s, p.getY(i) * s) : ay > 0.6 ? uv.setXY(i, p.getX(i) * s, p.getZ(i) * s) : uv.setXY(i, p.getX(i) * s, p.getY(i) * s) } }
    const mesh = new THREE.Mesh(geo, m); scene.add(mesh); if (!PLM.includes(m)) DETAIL.push(mesh)
  }

  // ---- the ground: wet cobbles, a gutter down the middle, puddles that mirror the lanterns
  const ground = new Reflector(new THREE.PlaneGeometry(W * 2, 50), { textureWidth: 1024, textureHeight: 1024, color: 0x808080 })
  Object.assign(ground.material.uniforms, { time: U.time, haze: U.haze, ...LU })
  ground.material.vertexShader = ground.material.vertexShader.replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec3 vW;').replace('vUv = textureMatrix * vec4( position, 1.0 );', 'vUv = textureMatrix * vec4( position, 1.0 ); vW = (modelMatrix * vec4(position, 1.)).xyz;')
  ground.material.fragmentShader = noise + LIGHT + ground.material.fragmentShader.replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec3 vW; uniform float time; uniform vec3 haze;')
    .replace('vec4 base = texture2DProj( tDiffuse, vUv );', `vec2 st = vUv.xy / vUv.w, w2 = vW.xz;
      vec2 cg = w2 * vec2(4.2, 3.4); cg.x += .5 * mod(floor(cg.y), 2.); vec2 cf = fract(cg) - .5, ci = floor(cg);
      float jt = fract(sin(dot(ci, vec2(12.9898, 78.233))) * 43758.5453);
      float stone = smoothstep(.5, .36 + .05 * jt, max(abs(cf.x) * .95, abs(cf.y) * 1.05) + .06 * snoise(vec3(w2 * 9., 1.)));
      float gut = smoothstep(.22, .12, abs(w2.x + .05 * sin(w2.y)));
      float pud = clamp(smoothstep(-.35, .15, snoise(vec3(w2 * vec2(.6, .35), 4.)) + .3 * snoise(vec3(w2 * 2., 6.))) + gut * .8, 0., 1.);
      // flakes landing in the puddles: each melts and sends out a ring
      vec2 rp = w2 * 2.4, ri = floor(rp), rf = fract(rp), rn = vec2(0.); float rings = 0.;
      for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++){ vec2 cell = ri + vec2(a, b); float hh = fract(sin(dot(cell, vec2(41.3, 289.1))) * 43758.5453);
        float ph = fract(time * .45 + hh * 7.), rr = ph * .45; vec2 d = rf - vec2(a, b) - vec2(fract(hh * 13.7), fract(hh * 71.3)); float dl = length(d) + 1e-4;
        float wv = sin(clamp((dl - rr) * 55., -3.1416, 3.1416)) * smoothstep(.06, .0, abs(dl - rr)) * pow(1. - ph, 2.); rn += d / dl * wv; rings += abs(wv); }
      float rip = snoise(vec3(w2 * 6., time * .8)) * .5 + .5;
      vec2 jit = (vec2(snoise(vec3(w2 * 3., 7.)), snoise(vec3(w2 * 3., 9.))) * (1. - pud) * .012) + (vec2(0., (rip - .5) * .0008) + rn * .007) * pud;
      float dth = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5, spr = .0005 + .0035 * (1. - pud) * stone;
      vec4 base = vec4(0.); float wsum = 0.; for (int k = -4; k <= 4; k++){ float fk = float(k) + dth, wk = exp(-fk * fk * .18); base += texture2D(tDiffuse, st + jit + vec2(0., fk * spr)) * wk; wsum += wk; } base /= wsum;`)
    .replace('gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );', `vec3 Lm = lamps(vW, vec3(0., 1., 0.), .15) * 1.5;
      float snow = smoothstep(W_ - 1.05, W_ - .76, abs(w2.x)) * (.5 + .5 * snoise(vec3(w2 * 3., 2.)));
      vec3 alb = mix(vec3(.035, .04, .052), vec3(.11, .12, .145) * (.7 + .6 * jt), stone);
      vec3 c = alb * (Lm * .35 + vec3(.02, .025, .04));
      vec3 Vd = normalize(cameraPosition - vW); float F = .02 + .98 * pow(1. - max(Vd.y, 0.), 5.);
      c += base.rgb * mix(mix(.75, .4, stone), 1., pud) * (F * 2.1 + .1);   // water in the joints, a film on the stones, mirrors in the puddles
      c += Lm * rings * pud * .04;
      c = mix(c, vec3(.75, .8, .9) * (Lm * .5 + vec3(.02, .025, .04)), snow * .8);
      float fd = length(vW - cameraPosition); c = mix(c, haze * .012, 1. - exp(-max(fd - 14., 0.) * .05));
      gl_FragColor = vec4(c, 1.);`).replace(/W_/g, W.toFixed(2))
  ground.rotation.x = -Math.PI / 2, ground.position.set(0, GY, BACK + 24), scene.add(ground)

  // ---- sky strip between the roofs
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 + 1, 60), new THREE.ShaderMaterial({ uniforms: { ...U }, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 ink; varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } void main(){ vec2 q = floor(vUv * vec2(40., 400.)); gl_FragColor = vec4(vec3(.006, .008, .016) + ink * step(.985, h(q)) * h(q + 1.) * .3, 1.); }' }))
  sky.rotation.x = Math.PI / 2, sky.position.set(0, GY + 22, BACK + 24), scene.add(sky)

  // ---- the physics: two ropes wall to wall, six lanterns on each, every lantern on a short string
  const P = [], O = [], IM = [], CON = [], ROPES = [], LAN = []
  const pt = (v, im) => (P.push(v.clone()), O.push(v.clone()), IM.push(im), P.length - 1)
  const link = (a, b, slack = 1) => CON.push([a, b, P[a].distanceTo(P[b]) * slack])
  for (const [a, b] of [[V(-W, 2.3, 3.2), V(W, 2.0, -1.2)], [V(W, 2.7, -5), V(-W, 2.5, -10)]]) {
    const S = 28, idx = []; for (let k = 0; k <= S; k++) idx.push(pt(a.clone().lerp(b, k / S), k === 0 || k === S ? 0 : 1))
    for (let k = 0; k < S; k++) link(idx[k], idx[k + 1], 1.06)
    ROPES.push(idx)
    for (let j = 0; j < 6; j++) {
      const at = idx[Math.round(3 + (j / 5) * (S - 6))], sl = r2(0.25, 0.7), m = pt(P[at].clone().add(V(0, -sl / 2, 0)), 1.5), c = pt(P[at].clone().add(V(0, -sl - 0.3, 0)), 0.35)
      link(at, m), link(m, c); LAN.push({ at, m, c, spin: 0, yaw: r2(TAU), sz: r2(0.85, 1.15), seed: r2(100), up: V(0, 1, 0) })
    }
  }
  const wind = (p, t) => {   // gusts come down the alley in waves
    const g = Math.pow(0.5 + 0.5 * Math.sin(t * 0.35 - p.z * 0.12), 3) * (0.6 + 0.4 * Math.sin(t * 1.3 + p.z * 0.3))
    return [0.7 * g * Math.sin(t * 0.21 + 1) + 0.25 * Math.sin(t * 1.7 + p.z * 0.5 + p.x), 0.1 * Math.sin(t * 2.3 + p.z), -1.6 * g - 0.2]
  }
  const DT = 1 / 120, d = V(), tmp = V()
  let simT = -LOOP, grab = -1, grabIM = 0
  const grabT = V()
  const step = t => {
    for (let i = 0; i < P.length; i++) {
      if (IM[i] === 0) continue
      const p = P[i], o = O[i], wv = wind(p, t), drag = IM[i] < 1 ? 1.3 : 0.5
      const vx = (p.x - o.x) * 0.996, vy = (p.y - o.y) * 0.996, vz = (p.z - o.z) * 0.996
      o.copy(p), p.x += vx + (wv[0] - vx / DT) * drag * 0.08 * DT * DT * 60, (p.y += vy + ((wv[1] - vy / DT) * drag * 0.08 * 60 - 9.8) * DT * DT), (p.z += vz + (wv[2] - vz / DT) * drag * 0.08 * DT * DT * 60)
    }
    if (grab >= 0) P[grab].lerp(grabT, 0.35)
    for (let it = 0; it < 14; it++) {
      for (const [a, b, rl] of CON) { d.subVectors(P[b], P[a]); const l = d.length(); if (l < 1e-6) continue; const w = IM[a] + IM[b]; if (!w) continue; const k = (l - rl) / l / w; P[a].addScaledVector(d, k * IM[a]), P[b].addScaledVector(d, -k * IM[b]) }
      // lanterns: no closer than their sizes, no further out than the walls
      for (let a = 0; a < N; a++) {
        const A = LAN[a], pa = P[A.c], ra = 0.3 * A.sz; pa.x = Math.max(-W + ra + 0.05, Math.min(W - ra - 0.05, pa.x))
        for (let b = a + 1; b < N; b++) { const B = LAN[b], pb = P[B.c]; d.subVectors(pb, pa); const l = d.length(), mn = ra + 0.3 * B.sz; if (l < mn && l > 1e-5) { d.multiplyScalar((mn - l) / l * 0.5); pa.sub(d), pb.add(d); if (it === 0) { const tw = (d.x + d.z) * 40; A.spin += tw, (B.spin -= tw) } } }
      }
    }
    for (const A of LAN) A.spin *= Math.exp(-DT * 0.5), (A.yaw += A.spin * DT)
  }
  while (simT < 0) step(simT), (simT += DT)

  // ---- drawing: rope lines, strings, lanterns
  const ropeG = ROPES.map(idx => { const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.BufferAttribute(new Float32Array(idx.length * 3), 3)); scene.add(new THREE.Line(gm, new THREE.LineBasicMaterial({ color: 0x2c2e3a }))); return gm })
  const strG = new THREE.BufferGeometry(); strG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 12), 3)); scene.add(new THREE.LineSegments(strG, new THREE.LineBasicMaterial({ color: 0x24262f })))
  const prof = []; for (let k = 0; k <= 30; k++) { const a = (k / 30) * Math.PI; prof.push(new THREE.Vector2(Math.max(Math.sin(a) * 0.3 * (1 + 0.035 * Math.cos(k * Math.PI)), 0.1), -Math.cos(a) * 0.34)) }
  const lan = new THREE.InstancedMesh(new THREE.LatheGeometry(prof, 36), new THREE.ShaderMaterial({ uniforms: { ...U, ...LU }, side: THREE.DoubleSide,
    vertexShader: `uniform float LI[${N}]; uniform vec3 LC[${N}]; varying vec3 vL, vC, vN, vV; varying float vI, vK;
      void main(){ vL = position; vI = LI[gl_InstanceID]; vC = LC[gl_InstanceID]; vK = float(gl_InstanceID); vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: noise + `uniform float time; varying vec3 vL, vC, vN, vV; varying float vI, vK;
      void main(){ float y = vL.y, a = atan(vL.x, vL.z);
        float rib = smoothstep(.25, .0, abs(fract(y * 26.) - .5) * 2. - .7);   // the bamboo hoops, close-set
        float cap = step(.29, abs(y));                                           // black lacquer top and bottom
        float fib = .85 + .15 * snoise(vec3(a * 5., y * 20., vK));
        float mark = smoothstep(.04, .02, abs(a - .3 * sin(y * 8.)) - .05) * step(abs(y), .16) * step(.5, fract(vK * .37));  // a brush stroke on some
        float glow = vI * (.56 - .35 * abs(y) / .34) * fib * (gl_FrontFacing ? 1. : 1.5);
        float ndv = abs(dot(normalize(vN), vV)); vec3 c = vC * glow * (1. - rib * .35) * (1. - mark * .85) + vC * vI * .3 * pow(1. - ndv, 2.5);
        c += mix(vC, vec3(1., .78, .5), .4) * vI * .3 * pow(ndv, 4.) * (1. - abs(y) / .34) * (1. - rib * .25) * (gl_FrontFacing ? 1. : 0.);   // the flame showing through the middle
        c = mix(c, vec3(.018, .02, .03) + vC * vI * .05 * step(0., -y), cap);
        gl_FragColor = vec4(c, 1.); }` }), N)
  lan.frustumCulled = false, scene.add(lan)
  const PL = LAN.map((_, i) => { const l = new THREE.PointLight(LC.value[i], 4, 0, 1.8); scene.add(l); return l })

  // ---- the mist: per pixel, each lantern's light integrated along the view ray through the fog, out to the first wall
  const fogU = { ...U, ...LU, iPV: { value: new THREE.Matrix4() }, cam: { value: V() } }
  const fog = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: fogU, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: noise + `uniform vec3 LP[${N}], LC[${N}], cam, haze; uniform float LI[${N}], time; uniform mat4 iPV; varying vec2 vP;
      void main(){ vec4 f = iPV * vec4(vP, .5, 1.); vec3 rd = normalize(f.xyz / f.w - cam), ro = cam;
        float ts = 0.; bool under = ro.y < ${GY.toFixed(1)}; if (under) { if (rd.y <= 1e-3) { gl_FragColor = vec4(0.); return; } ts = (${GY.toFixed(1)} - ro.y) / rd.y; }
        float tm = ts + 60.; if (abs(rd.x) > 1e-4) tm = min(tm, ((rd.x > 0. ? ${W.toFixed(2)} : -${W.toFixed(2)}) - ro.x) / rd.x);
        if (!under && rd.y < 0.) tm = min(tm, (${GY.toFixed(1)} - ro.y) / rd.y); if (tm <= ts) { gl_FragColor = vec4(0.); return; } if (rd.z < 0.) tm = min(tm, (${(BACK - 1.2).toFixed(1)} - ro.z) / rd.z);
        // the drifting density of the mist, sampled once near and once far along the ray rather than per lantern
        vec3 c0 = ro + rd * min(tm, ts + 9.), c1 = ro + rd * min(tm, ts + 18.);
        float n0 = .55 + .45 * snoise(vec3(c0.xz * .7 + vec2(0., time * .25), c0.y * .5 + time * .1)), n1 = .55 + .45 * snoise(vec3(c1.xz * .7 + vec2(0., time * .25), c1.y * .5 + time * .1));
        vec3 s = vec3(0.);
        for (int i = 0; i < ${N}; i++){ vec3 q = LP[i] - ro; float t0 = dot(q, rd), h2 = max(dot(q, q) - t0 * t0, 1e-4), h = sqrt(h2 + .12);
          float I = (atan((tm - t0) / h) - atan((ts - t0) / h)) / h;
          float dens = mix(n0, n1, smoothstep(ts + 5., ts + 14., t0));
          s += LC[i] * LI[i] * I * dens; }
        // and a little cold sky light coming down into the top of the alley
        s += haze * .012 * clamp(tm - ts, 0., 30.) * .08 * smoothstep(-.2, .6, rd.y);
        gl_FragColor = vec4(s * .0105, 1.); }` }))
  fog.frustumCulled = false, (fog.renderOrder = 10), scene.add(fog)
  const pInv = new THREE.Matrix4()
  fog.onBeforeRender = (r, sc, cam) => { pInv.copy(cam.projectionMatrix).invert(), fogU.iPV.value.multiplyMatrices(cam.matrixWorld, pInv), fogU.cam.value.setFromMatrixPosition(cam.matrixWorld) }

  // ---- snow in the alley, lit by whichever lanterns it passes
  const NS = 2600, sg = new THREE.BufferGeometry(), sf = new Float32Array(NS * 4)
  for (let i = 0; i < NS; i++) sf.set([r2(-W, W), r2(), r2(BACK, 8), r2(0.5, 1.4)], i * 4)
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3)), sg.setAttribute('f', new THREE.BufferAttribute(sf, 4))
  const GZ = { value: 0 }
  const fallen = (Object.assign(new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { ...U, ...LU, gz: GZ }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: LIGHT + `attribute vec4 f; uniform float phase, gz; uniform vec2 res; varying vec3 vC;
      void main(){ float Hh = 12., y = ${GY.toFixed(1)} + Hh - mod((phase * 2. * f.w + f.y) * Hh, Hh);
        vec3 p = vec3(f.x + sin(phase * 6.283 * 3. + f.y * 40.) * .2, y, mod(f.z - gz * f.w - ${BACK.toFixed(1)}, ${(8 - BACK).toFixed(1)}) + ${BACK.toFixed(1)});
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.035 * res.y / (2. * .3153 * -mv.z), 1.);
        vC = vec3(.02, .025, .04) + lamps(p, vec3(0., 1., 0.), 1.) * .5; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false })); scene.add(fallen)

  // ---- input: grab the nearest rope point or lantern and drag it; a short click on a lantern spins it
  const sp = V(), ray = new THREE.Ray(), fwd = V()
  const nearest = () => { let best = -1, bd = 0.07; P.forEach((p, i) => { if (IM[i] === 0) return; sp.copy(p).project(camera); const dd = Math.hypot(sp.x - pointer.x, sp.y - pointer.y) * (IM[i] < 1 ? 0.6 : 1); if (dd < bd) (bd = dd), (best = i) }); return best }
  let downAt = 0, hover = -1
  if (!REC) {
    addEventListener('pointerdown', () => { downAt = performance.now(); grab = nearest(); if (grab >= 0) (grabIM = IM[grab]), grabT.copy(P[grab]) })
    addEventListener('pointerup', () => {
      if (grab >= 0 && performance.now() - downAt < 250) { const L = LAN.find(l => l.c === grab); if (L) L.spin += (r2() < 0.5 ? -1 : 1) * r2(6, 10) }
      grab = -1
    })
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Y = V(0, 1, 0)
  let last = 0
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 0.1); last = t
    if (!REC && pointer.active) {
      if (grab < 0) { const h = nearest(); if ((h >= 0) !== (hover >= 0)) document.body.style.cursor = h >= 0 ? 'grab' : ''; hover = h }
      else { camera.getWorldDirection(fwd), ray.origin.copy(camera.position), ray.direction.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize(); const dd = tmp.subVectors(P[grab], camera.position).dot(fwd) / ray.direction.dot(fwd); ray.at(dd, grabT), (document.body.style.cursor = 'grabbing') }
    }
    if (t < simT - 1) simT = t
    let n = 0; while (simT < t && n++ < 600) step(simT), (simT += DT)
    ROPES.forEach((idx, r) => { const a = ropeG[r].attributes.position; idx.forEach((k, j) => a.setXYZ(j, P[k].x, P[k].y, P[k].z)); a.needsUpdate = true })
    const sa = strG.attributes.position
    LAN.forEach((L, i) => {
      const c = P[L.c], m = P[L.m], at = P[L.at]
      sa.setXYZ(i * 4, at.x, at.y, at.z), sa.setXYZ(i * 4 + 1, m.x, m.y, m.z), sa.setXYZ(i * 4 + 2, m.x, m.y, m.z), sa.setXYZ(i * 4 + 3, c.x, c.y + 0.3 * L.sz, c.z)
      L.up.subVectors(m, c).normalize(), Q.setFromUnitVectors(Y, L.up).multiply(Q2.setFromAxisAngle(Y, L.yaw))
      lan.setMatrixAt(i, M.compose(c, Q, tmp.setScalar(L.sz)))
      const fl = 0.86 + 0.08 * Math.sin(t * 9 + L.seed) * Math.sin(t * 5.3 + L.seed * 2) + 0.06 * Math.sin(t * 21 + L.seed)
      LIu.value[i] = fl, LPu.value[i].copy(c), PL[i].position.copy(c), (PL[i].intensity = 7 * fl * L.sz)
    })
    sa.needsUpdate = true, (lan.instanceMatrix.needsUpdate = true)
    GZ.value = REC ? 1.2 * Math.sin(p * TAU) : GZ.value + dt * 0.6
  }
}, { loop: LOOP, eye: [0.3, -1.4, 13], fog: 0.012, bloom: 0.85, poster: 0.5, parallax: 0.4, blend: 3 })
