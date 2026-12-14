// the paper kit for day 14's spikes: everything is cut from paper and card and shot frame by frame.
//   · one fibre texture (map + bump) for every sheet: cloudy pulp and long fibres; backlit tissue shows them
//   · torn(): a hand-cut / torn outline from a polygon; card(): extrude it to card thickness, the torn edge lighter (the core)
//   · stop-motion: everything moves at 12 frames a second (fi = frame index) and is "boiled" (re-placed a hair off each frame)
//   · threads(): snowflakes of paper dots hung on threads, swaying, turning, set swinging by a puff
//   · rig(): a handmade camera move through keyframes, eased in and out of each like a hand on a dolly
//   · dof(): miniature depth of field
import { THREE, TAU, REC, pointer } from '../../lib/stage.js'
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js'

export const FPS = 12
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let sd = 7
export const rr = (a = 1, b) => { sd = (sd * 16807) % 2147483647; const u = (sd - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
export const seed = s => (sd = s)
export const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const vn1 = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u }
export const fbm1 = (x, o = 4) => { let s = 0, a = 0.5; for (let k = 0; k < o; k++) s += a * vn1(x), (x = x * 2.07 + 13.1), (a *= 0.5); return s / (1 - 0.5 ** o) }
export const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10))
// stop-motion time: held for a twelfth of a second; the frame number, wrapped to the loop so the boil loops too
export const stop = t => Math.floor(t * FPS + 1e-4) / FPS
export const frameOf = (t, loop) => Math.round(stop(t) * FPS) % Math.round(loop * FPS)

// ---- the paper: cloudy pulp + fibres, tileable
let FIB = null
export const fibre = () => {
  if (FIB) return FIB
  const W = 1024, cv = Object.assign(document.createElement('canvas'), { width: W, height: W }), g = cv.getContext('2d')
  g.fillStyle = '#e2e2e2', g.fillRect(0, 0, W, W)
  const wrap = (x, y, r, f) => { for (const ox of [0, -W, W]) for (const oy of [0, -W, W]) if (x + ox > -r && x + ox < W + r && y + oy > -r && y + oy < W + r) f(x + ox, y + oy) }
  seed(91)
  for (let i = 0; i < 900; i++) { const x = rr(W), y = rr(W), r = rr(20, 90), a = rr(0.03, 0.07), l = rr() < 0.5 ? 255 : 120
    wrap(x, y, r, (X, Y) => { const gr = g.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, `rgba(${l},${l},${l},${a})`), gr.addColorStop(1, `rgba(${l},${l},${l},0)`); g.fillStyle = gr, g.fillRect(X - r, Y - r, 2 * r, 2 * r) }) }
  for (let i = 0; i < 14000; i++) {
    const x = rr(W), y = rr(W), L = rr(6, i < 1200 ? 70 : 28), a0 = rr(TAU), bend = rr(-0.08, 0.08), l = rr() < 0.62 ? 255 : 90
    g.strokeStyle = `rgba(${l},${l},${l},${rr(0.05, l > 200 ? 0.3 : 0.14)})`, (g.lineWidth = rr(0.4, i < 1200 ? 1.8 : 1.1))
    wrap(x, y, L, (X, Y) => { g.beginPath(); let px = X, py = Y, a = a0; g.moveTo(px, py); for (let k = 0; k < 6; k++) (a += bend), (px += (Math.cos(a) * L) / 6), (py += (Math.sin(a) * L) / 6), g.lineTo(px, py); g.stroke() })
  }
  for (let i = 0; i < 2500; i++) { const x = rr(W), y = rr(W), l = rr() < 0.5 ? 255 : 70; g.fillStyle = `rgba(${l},${l},${l},${rr(0.08, 0.25)})`, g.fillRect(x, y, rr(1, 2.5), rr(1, 2.5)) }   // flecks
  FIB = new THREE.CanvasTexture(cv)
  FIB.wrapS = FIB.wrapT = THREE.RepeatWrapping, (FIB.colorSpace = THREE.SRGBColorSpace), (FIB.anisotropy = 8)
  return FIB
}
// paper material: colour × fibres, the fibres in relief
export const PM = (hex, o = {}) => new THREE.MeshStandardMaterial({ color: hex, map: fibre(), bumpMap: fibre(), bumpScale: o.bump ?? 1.2, roughness: o.rough ?? 0.95, metalness: 0, side: o.side ?? THREE.FrontSide, ...(o.x || {}) })
// tissue lit from behind: glows, the fibres darker where they're thicker
export const TM = (hex, k = 1, o = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), map: fibre(), side: THREE.DoubleSide, ...o })

// world-space box-projected UVs (fibres the same size on every piece), scale = texture repeats per unit
export const wuv = (g, s = 0.7) => {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const [u, v] = ay >= ax && ay >= az ? [x, z] : ax >= az ? [z, y] : [x, y]
    uv[i * 2] = u * s + 0.37 * (i % 7 === 0), uv[i * 2 + 1] = v * s
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g
}
// ExtrudeGeometry of jagged outlines can make NaN normals (→ black frames through the bloom): clean them
export const clean = g => { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const x = n.getX(i), y = n.getY(i), z = n.getZ(i), l = Math.hypot(x, y, z); if (!(l > 0.5)) n.setXYZ(i, 0, 0, 1) } return g }

// a torn / hand-cut outline: every edge subdivided and pushed in and out by a wandering line and a fine fray
export const tornPts = (pts, o = {}) => {
  const step = o.step ?? 0.035, amp = o.amp ?? 0.018, fray = o.fray ?? 0.006, s0 = o.seed ?? rr(100), out = []; let L = 0
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy)
    if (!(d > 1e-5)) continue
    const n = Math.max(1, Math.ceil(d / step)), nx = -dy / d, ny = dx / d
    for (let k = 0; k < n; k++) { const f = k / n, w = (fbm1(s0 + (L + f * d) * 3.1) - 0.5) * 2 * amp + (hash(s0 * 31 + i * 1000 + k) - 0.5) * 2 * fray, e = k === 0 ? 0.3 : 1; out.push(new THREE.Vector2(ax + dx * f + nx * w * e, ay + dy * f + ny * w * e)) }
    L += d
  }
  return out
}
export const torn = (pts, o = {}) => { const s = new THREE.Shape(tornPts(pts, o)); for (const h of o.holes || []) s.holes.push(new THREE.Path(h.length && h[0].isVector2 ? h : tornPts(h, { amp: 0.004, fray: 0.002, step: 0.03 }))); return s }
// a card: a shape extruded to card thickness, in the xy plane, front face toward +z at z = 0
export const cardG = (shape, th = 0.022, uvs = 0.7) => { const g = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false, curveSegments: 6 }); g.translate(0, 0, -th); clean(g); return wuv(g, uvs) }
export const card = (shape, face, edge, th) => { const m = new THREE.Mesh(cardG(shape, th), [face, edge || face]); m.castShadow = m.receiveShadow = true; return m }
export const shadowy = o => (o.traverse(c => c.isMesh && (c.castShadow = c.receiveShadow = true)), o)

// a ridge line across [x0,x1]: points of a polygon closed down to y = base
export const ridge = (x0, x1, base, f, n = 80) => { const p = []; for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; p.push([x, f(x)]) } p.push([x1, base], [x0, base]); return p }
// a paper pine: stacked tiers, cut with scissors (straight-ish), a trunk stub; returns polygon points, base at y = 0
// pine outline proper: left side going up, right side coming down
export const pine = (h, w, tiers = 4, s = rr(99)) => {
  const tw = 0.07 * w + 0.015, up = [[-tw / 2, 0], [-tw / 2, h * 0.12]], dn = []
  for (let k = 0; k < tiers; k++) {
    const y0 = h * 0.12 + (h * 0.8 * k) / tiers, ww = w * (1 - k / (tiers + 0.4)) * (0.85 + 0.3 * hash(s + k)), y1 = h * 0.12 + (h * 0.8 * (k + 1)) / tiers
    up.push([-ww / 2, y0], [-ww * 0.16, y1 - 0.02 * h]); dn.unshift([ww * 0.16, y1 - 0.02 * h], [ww / 2, y0])
  }
  return [...up, [0, h], ...dn, [tw / 2, h * 0.12], [tw / 2, 0]]
}

// a scaled rotation Ry(b)·Rx(a) and a position, written straight into a matrix array (no Euler/quaternion/compose: thousands a frame)
export const setRot = (te, o, a, b, r, x, y, z) => {
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b)
  te[o] = cb * r, te[o + 1] = 0, te[o + 2] = -sb * r, te[o + 3] = 0
  te[o + 4] = sb * sa * r, te[o + 5] = ca * r, te[o + 6] = cb * sa * r, te[o + 7] = 0
  te[o + 8] = sb * ca * r, te[o + 9] = -sa * r, te[o + 10] = cb * ca * r, te[o + 11] = 0
  te[o + 12] = x, te[o + 13] = y, te[o + 14] = z, te[o + 15] = 1
}
// ---- snowflakes of paper dots hung on threads. Each is a pendulum: a loop-periodic sway (so the video loops) plus whatever
//      a puff has set going (live only). Updated once per stop-motion frame
export const threads = (scene, list, mat) => {
  const n = list.length, dots = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 12), mat, n), lp = new Float32Array(n * 6)
  dots.castShadow = true
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3))
  const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x6a7090, transparent: true, opacity: 0.055, depthWrite: false }))
  lines.frustumCulled = dots.frustumCulled = false
  scene.add(dots, lines)
  const S = list.map((d, i) => ({ ...d, ax: 0, az: 0, vx: 0, vz: 0, k: 1 + (i % 3), ph: hash(i * 3.1) * TAU, ph2: hash(i * 7.7) * TAU, A: d.A ?? 0.02 + 0.05 * hash(i * 1.3), spin: (hash(i * 5.5) - 0.5) * 2 }))
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = V(), Sc = V()
  let last = -1
  const update = (p, fi) => {
    if (fi === last) return; last = fi
    const dt = 1 / FPS
    S.forEach((s, i) => {
      const w = Math.sqrt(9.8 / s.L) * 0.6
      if (!REC) { s.vx += (-w * w * s.ax - 1.1 * s.vx) * dt, (s.vz += (-w * w * s.az - 1.1 * s.vz) * dt), (s.ax += s.vx * dt), (s.az += s.vz * dt) }
      const bx = s.A * Math.sin(TAU * s.k * p + s.ph) + s.ax, bz = s.A * 0.7 * Math.sin(TAU * (s.k + 1) * p + s.ph2) + s.az
      P.set(s.x + s.L * Math.sin(bx), s.y - s.L * Math.cos(bx) * Math.cos(bz), s.z + s.L * Math.sin(bz))
      setRot(dots.instanceMatrix.array, i * 16, 0.15 * Math.sin(TAU * p + s.ph), s.ph + s.spin * Math.sin(TAU * p * s.k + s.ph2) * 1.6, s.r, P.x, P.y, P.z)
      lp.set([s.x, s.y, s.z, P.x, P.y + s.r * 0.9, P.z], i * 6)
    })
    dots.instanceMatrix.needsUpdate = true, (lg.attributes.position.needsUpdate = true)
  }
  // a puff of air from a point, along a direction
  const puff = (o, dir, k = 1) => S.forEach(s => { const d = Math.hypot(s.x - o.x, s.y - s.L - o.y, s.z - o.z), f = (k * Math.exp(-d * d / 6)) / Math.sqrt(s.L); s.vx += dir.x * f * 0.6, (s.vz += dir.z * f * 0.6) })
  return { dots, lines, update, puff }
}

// ---- the camera: a hand on the dolly. keys: [{ p: [x,y,z], l: [x,y,z], w: weight }], a closed loop; eased in and out of
//      each key, then stepped at 12 fps. Mouse: a little head movement on top (smooth: that's you, not the animator)
export const rig = (keys, o = {}) => {
  const pc = new THREE.CatmullRomCurve3(keys.map(k => V(...k.p)), true, 'centripetal'), lc = new THREE.CatmullRomCurve3(keys.map(k => V(...k.l)), true, 'centripetal')
  const W = keys.map(k => k.w ?? 1), T = W.reduce((a, b) => a + b, 0), n = keys.length, ms = new THREE.Vector2(), R = V(), Up = V()
  const at = p => { let a = (((p % 1) + 1) % 1) * T, i = 0; while (i < n - 1 && a > W[i]) (a -= W[i]), i++; const hold = keys[i].hold ?? 0.25, f = Math.min(1, Math.max(0, (a / W[i] - hold / 2) / (1 - hold))); return (i + smooth(f)) / n }
  return (camera, p, amt = o.mouse ?? 0.5) => {
    const u = at(p), pos = pc.getPoint(u), look = lc.getPoint(u)
    if (pointer.active && !REC) ms.lerp(pointer, o.follow ?? 0.05)
    camera.position.copy(pos), camera.lookAt(look)
    R.setFromMatrixColumn(camera.matrix, 0), Up.setFromMatrixColumn(camera.matrix, 1)
    camera.position.addScaledVector(R, ms.x * amt * pos.distanceTo(look) * 0.12).addScaledVector(Up, ms.y * amt * pos.distanceTo(look) * 0.08)
    camera.lookAt(look)
    return { pos, look, dist: camera.position.distanceTo(look) }
  }
}

// ---- miniature depth of field, after the render and before the bloom
export const dof = (composer, scene, camera, o = {}) => { const b = new BokehPass(scene, camera, { focus: 10, aperture: o.aperture ?? 0.006, maxblur: o.maxblur ?? 0.01 }); composer.insertPass(b, 1); return b }

// the stage's own lights, turned down: the paper has its own
export const dimStage = (scene, k = 0.25, env = 0.05) => (scene.children.forEach(c => c.isLight && (c.intensity *= k)), (scene.environmentIntensity = env))

// ---- a bag: collects static pieces (already placed) by material and merges them into one mesh per material
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
export const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? V(s, s, s) : s)
const sub = (g, s, c) => { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k]; o.setAttribute(k, new THREE.BufferAttribute(a.array.slice(s * a.itemSize, (s + c) * a.itemSize), a.itemSize)) } return o }
const only = g => { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) o.setAttribute(k, g.attributes[k]); return o }
const VM = new Map(), vkey = m => m.isMeshStandardMaterial && !m.transparent && !m.vertexColors && m.map === FIB ? [m.side, m.roughness, m.metalness, m.bumpScale, m.emissive.getHex(), m.emissiveIntensity].join() : ''
export const bag = () => {
  const B = new Map()
  const add = (g, m, mat) => { if (g.index) g = g.toNonIndexed(); if (!g.attributes.normal) g.computeVertexNormals(); if (!g.attributes.uv) wuv(g); if (mat) g.applyMatrix4(mat); (B.get(m) || B.set(m, []).get(m)).push(only(g)); return g }
  const addCard = (shape, face, edge, th, mat, uvs) => { const g = cardG(shape, th, uvs); if (mat) g.applyMatrix4(mat); for (const gr of g.groups) add(sub(g, gr.start, gr.count), gr.materialIndex ? edge || face : face) }
  const box = (w, h, d, m, mat) => add(wuv(new THREE.BoxGeometry(w, h, d)), m, mat)
  // paper materials that differ only in colour go into one mesh, the colour baked into the vertices: one draw call (three, with
  // the shadow and depth passes) per bag instead of one per colour
  const build = (parent, o = {}) => {
    const G = new Map()
    for (const [m, gs] of B) { const k = vkey(m); (G.get(k) || G.set(k, []).get(k)).push([m, gs]) }
    for (const [k, list] of G) {
      let geo, mat
      if (k && list.length > 1) {
        geo = mergeGeometries(list.flatMap(([m, gs]) => gs.map(g => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c[i * 3] = m.color.r, (c[i * 3 + 1] = m.color.g), (c[i * 3 + 2] = m.color.b); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g })))
        mat = VM.get(k) || VM.set(k, Object.assign(list[0][0].clone(), { vertexColors: true, color: new THREE.Color(1, 1, 1) })).get(k)
      } else for (const [m, gs] of list) { const mesh = new THREE.Mesh(mergeGeometries(gs), m); mesh.castShadow = o.cast ?? true, (mesh.receiveShadow = true), parent.add(mesh) }
      if (geo) { const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = o.cast ?? true, (mesh.receiveShadow = true), parent.add(mesh) }
    }
    B.clear()
  }
  return { add, addCard, box, build }
}
