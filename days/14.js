import { go, THREE, C, U, TAU, REC, pointer } from '../lib/stage.js'
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// the shadow box: a deep diorama of cut paper and card, shot a frame at a time, 12 a second.
// Back to front: a tissue sky lit from behind with fourteen tissue stars hung on threads in front of it, two ranges of
// tissue mountains in front of the glow, two card ranges of jagged snow peaks with couloirs and rock bands, the steep
// snowfield with rock outcrops, a hut and a sledder, two bands of paper pine forest between snow sheets; then the valley
// floor: a crumpled sheet of snow paper, a frozen tissue river (floes, cracks, dark open leads, reeds, a weir, a boat
// frozen in, two skaters, a bridge, a mill with its wheel iced still, paper ducks paddling in the open water below the
// bridge), and a little town of folded paper houses (stepped gables, half-timbering, shutters, sills, doors, drifts,
// icicles, chimneys with tissue smoke), a church whose clock keeps the real time, a square with a big Christmas tree
// (baubles, a star, strings of tissue bulbs), a well and carolers, a snowman. Paper people walk the street, run round
// the tree, cross the bridge, dig out a door; paper birds fly over the river on their wires and a few sit on the ridges.
// Snow: paper dots hung on threads, falling dots, lying snow everywhere. Fourteen windows are lit (twelve in town, the
// church's rose, the hut on the slope); the town's other windows are dark.
// The camera, a hand on a dolly: a slide past the front (the back layers ride with it on their rails, each a different
// fraction: the multiplane trick), down to the river and up it to the bridge and the ducks, out, in through the gap in
// the drifts and down the street at snow level to the square and the church, out and up to a big overhead of the whole
// box, and back down to the front.
// Stop-motion means the picture only changes 12 times a second: between frames nothing is drawn.
// Move: the camera leans with you. Click: a puff of breath (the snow swings). Click a lit window: a curtain, for a moment.
// Click the ducks: they scatter, flapping, and paddle back. Click the Christmas tree: it turns round.
// ======== the paper kit ========
// the paper kit for day 14's spikes: everything is cut from paper and card and shot frame by frame.
//   · one fibre texture (map + bump) for every sheet: cloudy pulp and long fibres; backlit tissue shows them
//   · torn(): a hand-cut / torn outline from a polygon; card(): extrude it to card thickness, the torn edge lighter (the core)
//   · stop-motion: everything moves at 12 frames a second (fi = frame index) and is "boiled" (re-placed a hair off each frame)
//   · threads(): snowflakes of paper dots hung on threads, swaying, turning, set swinging by a puff
//   · rig(): a handmade camera move through keyframes, eased in and out of each like a hand on a dolly
//   · dof(): miniature depth of field

const FPS = 12
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let sd = 7
const rr = (a = 1, b) => { sd = (sd * 16807) % 2147483647; const u = (sd - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
const seed = s => (sd = s)
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const vn1 = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u }
const fbm1 = (x, o = 4) => { let s = 0, a = 0.5; for (let k = 0; k < o; k++) s += a * vn1(x), (x = x * 2.07 + 13.1), (a *= 0.5); return s / (1 - 0.5 ** o) }
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10))
// stop-motion time: held for a twelfth of a second; the frame number, wrapped to the loop so the boil loops too
const stop = t => Math.floor(t * FPS + 1e-4) / FPS
const frameOf = (t, loop) => Math.round(stop(t) * FPS) % Math.round(loop * FPS)

// ---- the paper: cloudy pulp + fibres, tileable
let FIB = null
const fibre = () => {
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
const PM = (hex, o = {}) => new THREE.MeshStandardMaterial({ color: hex, map: fibre(), bumpMap: fibre(), bumpScale: o.bump ?? 1.2, roughness: o.rough ?? 0.95, metalness: 0, side: o.side ?? THREE.FrontSide, ...(o.x || {}) })
// tissue lit from behind: glows, the fibres darker where they're thicker
const TM = (hex, k = 1, o = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), map: fibre(), side: THREE.DoubleSide, ...o })

// world-space box-projected UVs (fibres the same size on every piece), scale = texture repeats per unit
const wuv = (g, s = 0.7) => {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const [u, v] = ay >= ax && ay >= az ? [x, z] : ax >= az ? [z, y] : [x, y]
    uv[i * 2] = u * s + 0.37 * (i % 7 === 0), uv[i * 2 + 1] = v * s
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g
}
// ExtrudeGeometry of jagged outlines can make NaN normals (→ black frames through the bloom): clean them
const clean = g => { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const x = n.getX(i), y = n.getY(i), z = n.getZ(i), l = Math.hypot(x, y, z); if (!(l > 0.5)) n.setXYZ(i, 0, 0, 1) } return g }

// a torn / hand-cut outline: every edge subdivided and pushed in and out by a wandering line and a fine fray
const tornPts = (pts, o = {}) => {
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
const torn = (pts, o = {}) => { const s = new THREE.Shape(tornPts(pts, o)); for (const h of o.holes || []) s.holes.push(new THREE.Path(h.length && h[0].isVector2 ? h : tornPts(h, { amp: 0.004, fray: 0.002, step: 0.03 }))); return s }
// a card: a shape extruded to card thickness, in the xy plane, front face toward +z at z = 0
const cardG = (shape, th = 0.022, uvs = 0.7) => { const g = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false, curveSegments: 6 }); g.translate(0, 0, -th); clean(g); return wuv(g, uvs) }
const card = (shape, face, edge, th) => { const m = new THREE.Mesh(cardG(shape, th), [face, edge || face]); m.castShadow = m.receiveShadow = true; return m }
const shadowy = o => (o.traverse(c => c.isMesh && (c.castShadow = c.receiveShadow = true)), o)

// a ridge line across [x0,x1]: points of a polygon closed down to y = base
const ridge = (x0, x1, base, f, n = 80) => { const p = []; for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; p.push([x, f(x)]) } p.push([x1, base], [x0, base]); return p }
// a paper pine: stacked tiers, cut with scissors (straight-ish), a trunk stub; returns polygon points, base at y = 0
// pine outline proper: left side going up, right side coming down
const pine = (h, w, tiers = 4, s = rr(99)) => {
  const tw = 0.07 * w + 0.015, up = [[-tw / 2, 0], [-tw / 2, h * 0.12]], dn = []
  for (let k = 0; k < tiers; k++) {
    const y0 = h * 0.12 + (h * 0.8 * k) / tiers, ww = w * (1 - k / (tiers + 0.4)) * (0.85 + 0.3 * hash(s + k)), y1 = h * 0.12 + (h * 0.8 * (k + 1)) / tiers
    up.push([-ww / 2, y0], [-ww * 0.16, y1 - 0.02 * h]); dn.unshift([ww * 0.16, y1 - 0.02 * h], [ww / 2, y0])
  }
  return [...up, [0, h], ...dn, [tw / 2, h * 0.12], [tw / 2, 0]]
}

// a scaled rotation Ry(b)·Rx(a) and a position, written straight into a matrix array (no Euler/quaternion/compose: thousands a frame)
const setRot = (te, o, a, b, r, x, y, z) => {
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b)
  te[o] = cb * r, te[o + 1] = 0, te[o + 2] = -sb * r, te[o + 3] = 0
  te[o + 4] = sb * sa * r, te[o + 5] = ca * r, te[o + 6] = cb * sa * r, te[o + 7] = 0
  te[o + 8] = sb * ca * r, te[o + 9] = -sa * r, te[o + 10] = cb * ca * r, te[o + 11] = 0
  te[o + 12] = x, te[o + 13] = y, te[o + 14] = z, te[o + 15] = 1
}
// ---- snowflakes of paper dots hung on threads. Each is a pendulum: a loop-periodic sway (so the video loops) plus whatever
//      a puff has set going (live only). Updated once per stop-motion frame
const threads = (scene, list, mat) => {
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
const rig = (keys, o = {}) => {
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
const dof = (composer, scene, camera, o = {}) => { const b = new BokehPass(scene, camera, { focus: 10, aperture: o.aperture ?? 0.006, maxblur: o.maxblur ?? 0.01 }); composer.insertPass(b, 1); return b }

// the stage's own lights, turned down: the paper has its own
const dimStage = (scene, k = 0.25, env = 0.05) => (scene.children.forEach(c => c.isLight && (c.intensity *= k)), (scene.environmentIntensity = env))

// ---- a bag: collects static pieces (already placed) by material and merges them into one mesh per material
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? V(s, s, s) : s)
const sub = (g, s, c) => { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k]; o.setAttribute(k, new THREE.BufferAttribute(a.array.slice(s * a.itemSize, (s + c) * a.itemSize), a.itemSize)) } return o }
const only = g => { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) o.setAttribute(k, g.attributes[k]); return o }
const VM = new Map(), vkey = m => m.isMeshStandardMaterial && !m.transparent && !m.vertexColors && m.map === FIB ? [m.side, m.roughness, m.metalness, m.bumpScale, m.emissive.getHex(), m.emissiveIntensity].join() : ''
const bag = () => {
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


// ======== the shadow box ========
const N = 14, LOOP = 60
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z), Rx = a => new THREE.Matrix4().makeRotationX(a), Ry = a => new THREE.Matrix4().makeRotationY(a), Rz = a => new THREE.Matrix4().makeRotationZ(a)
const mul = (...ms) => ms.reduce((a, b) => a.multiply(b), new THREE.Matrix4())

go('shadow box', ({ scene, camera, renderer, composer }) => {
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFSoftShadowMap)
  dimStage(scene, 0.08, 0.03)
  const moon = new THREE.DirectionalLight(0xb4c0ff, 0.62); moon.position.set(-7, 12, 11), (moon.castShadow = true), moon.shadow.mapSize.set(4096, 4096)
  Object.assign(moon.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 }), (moon.shadow.bias = -0.0003), (moon.shadow.normalBias = 0.015)
  scene.add(moon, moon.target), moon.target.position.set(0, 2, 0)
  scene.add(new THREE.HemisphereLight(0x5060a0, 0x100c14, 0.12))

  // ---- paper
  const snowP = PM(0xe6eaf4), white = PM(0xf6f6f2), coreL = PM(0xd8d6d0), coreD = PM(0x8e8c92), pathM = PM(0xb8c0d2), runnerM = PM(0x8a92a8)
  const slate = PM(0x3a4268), slate2 = PM(0x2c3354), rockM = PM(0x44465a), forest = PM(0x1f4038), forest2 = PM(0x183229), forestN = PM(0x0e1c19)
  const frameM = PM(0x17141e), tableM = PM(0x3a2a20, { bump: 0.6 }), dowelM = PM(0x6a5038, { bump: 0.4 })
  const trimM = PM(0x2e2624), stoneM = PM(0x5a5660), brickM = PM(0x6a4640), woodM = PM(0x5a4030), roofM = PM(0x2e2a34), paleM = PM(0xcfc6b4), greenM = PM(0x24503a), redM = PM(0x9a2c26), goldM = PM(0xb08a3a)
  const roofSnow = PM(0xcdd3e0), darkWin = PM(0x141826, { rough: 0.45, bump: 0.2 }), floeM = PM(0xdce4f2), reedM = PM(0x5e4e34, { side: THREE.DoubleSide }), birdM = PM(0x23262e, { side: THREE.DoubleSide }), birdW = PM(0xe8e4da, { side: THREE.DoubleSide })
  const walls = [0x6e5e5a, 0x5a6478, 0x7a6c58, 0x665a6e, 0x5c6a62, 0x7c6050, 0x4e5a70, 0x82705e].map(c => PM(c))
  const shutM = [PM(0x2c4a3e), PM(0x5a2a2a), PM(0x2a3a5a)]
  const iceM = new THREE.MeshStandardMaterial({ color: 0xc8d8f0, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.85 })
  const riverM = new THREE.MeshStandardMaterial({ color: 0x7e96bc, map: fibre(), bumpMap: fibre(), bumpScale: 0.3, roughness: 0.16, metalness: 0.1 })
  const leadM = new THREE.MeshStandardMaterial({ color: 0x080c18, roughness: 0.06, metalness: 0.4 })

  // ---- the layers: each stands in a rail on the floor and rides with the camera a fraction f (multiplane)
  const layers = [], X0 = -8.8, X1 = 8.8
  const layer = (z, f) => { const g = new THREE.Group(); g.position.z = z; g.userData = { f, id: layers.length }; layers.push(g); scene.add(g); return g }
  const band = (top, x0 = X0, x1 = X1, step = 0.04) => { const p = []; for (let x = x0; x <= x1 + 1e-6; x += step) p.push([x, top(x)]); p.push([x1, -0.05], [x0, -0.05]); return p }
  const strip = (topF, botF, x0, x1, step = 0.04) => { const p = []; for (let x = x0; x <= x1 + 1e-6; x += step) p.push([x, topF(x)]); for (let x = x1; x >= x0 - 1e-6; x -= step) p.push([x, botF(x)]); return p }
  // a card with a white backing sheet peeking above its cut edge (snow on the edge)
  const rim = (B, pts, m, edge, lift = 0.035, mat = new THREE.Matrix4()) => { B.addCard(torn(pts, { amp: 0.012, fray: 0.004 }), m, edge, 0.022, mat); if (lift > 0) B.addCard(torn(pts.map(([x, y]) => [x, y > 0 ? y + lift : y]), { amp: 0.02, fray: 0.008 }), white, coreL, 0.022, mat.clone().multiply(T(0, 0, -0.028))) }
  const peaks = (list, base, s) => x => { let y = base + 0.35 * fbm1(x * 0.7 + s); for (const [px, ph, k] of list) y = Math.max(y, ph - Math.abs(x - px) * k * (0.8 + 0.4 * fbm1(x * 1.9 + px)) + 0.1 * (fbm1(x * 7 + px) - 0.5)); return y }

  // the sky: tissue with a light behind it, glowing low over the pass; cloud strips and two tissue ranges across it
  {
    const g = new THREE.PlaneGeometry(20, 9.5, 80, 38), col = [], p = g.attributes.position, top = new THREE.Color(C.bg).lerp(new THREE.Color(0x0a1030), 0.6), glow = new THREE.Color(C.haze), warm = new THREE.Color(0x8a6a8a)
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) + 4.2, d = Math.hypot((x + 0.8) / 3.4, (y - 4.4) / 1.6), k = Math.exp(-d * d * 0.5) * 0.72 + Math.max(0, 1 - y / 8) * 0.1, c = top.clone().lerp(glow, Math.min(1, k)).lerp(warm, Math.exp(-d * d * 2) * 0.22); col.push(c.r, c.g, c.b) }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)), g.translate(0, 4.2, 0)
    const sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, map: fibre(), fog: false })); sky.position.z = -3.75, scene.add(sky)
    const tis = (o, c) => new THREE.MeshBasicMaterial({ color: c, map: fibre(), transparent: true, opacity: o, depthWrite: false, fog: false })
    seed(5)
    for (let k = 0; k < 4; k++) { const y0 = 4.4 + k * 0.7 + rr(-0.2, 0.2); layer(-3.68 + k * 0.03, 0.93 - k * 0.01).add(new THREE.Mesh(new THREE.ShapeGeometry(torn(strip(x => y0 + 0.3 + 0.3 * fbm1(x * 0.7 + k * 9), x => y0 - 0.2 - 0.25 * fbm1(x * 0.9 + k * 4), X0, X1, 0.1), { amp: 0.05, fray: 0.015, step: 0.05 })), tis(0.3, 0x1a2040))) }
    const tA = peaks([[-6.5, 5.9, 0.9], [-3.6, 6.6, 0.7], [-0.4, 6.1, 0.8], [2.2, 7.1, 0.6], [5.2, 6.3, 0.8], [8, 6.0, 0.8]], 4.4, 11), tB = peaks([[-7.6, 5.2, 0.9], [-4.8, 5.8, 0.8], [-1.6, 5.3, 1.0], [1.2, 5.9, 0.8], [3.9, 5.4, 0.9], [6.8, 5.7, 0.8]], 3.9, 13)
    layer(-3.5, 0.88).add(new THREE.Mesh(new THREE.ShapeGeometry(torn(band(tA, X0, X1, 0.05), { amp: 0.03, fray: 0.01 })), tis(0.38, 0x22305a)))
    layer(-3.38, 0.85).add(new THREE.Mesh(new THREE.ShapeGeometry(torn(band(tB, X0, X1, 0.05), { amp: 0.03, fray: 0.01 })), tis(0.45, 0x1c2850)))
  }
  // fourteen bright stars: cut tissue stars hung on threads in front of the sky, each with a soft halo, turning a little on
  //      their threads and twinkling a step at a time
  const STAR = (() => {
    const pts = []; for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + (k / 10) * TAU, r = k % 2 ? 0.42 : 1; pts.push([Math.cos(a) * r, Math.sin(a) * r]) }
    const core = new THREE.InstancedMesh(new THREE.ShapeGeometry(torn(pts, { amp: 0.02, fray: 0.008, step: 0.08 })), TM(0xffffff, 1, { fog: false }), 14)
    const halo = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 24), TM(0xffffff, 1, { transparent: true, opacity: 0.16, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), 14)
    const at = [[-7.0, 6.9], [-5.9, 7.35], [-4.7, 6.85], [-3.7, 7.4], [-2.6, 7.2], [-1.6, 6.5], [-0.6, 5.9], [0.5, 6.7], [1.3, 5.95], [2.2, 7.45], [3.3, 7.05], [4.4, 7.4], [5.6, 6.9], [6.8, 7.3]]
    const list = at.map(([x, y], i) => ({ x: x + (hash(i * 3.7) - 0.5) * 0.3, y: y + (hash(i * 5.3) - 0.5) * 0.12, z: 0.02 * (i % 3), r: 0.085 + 0.055 * hash(i * 9.1), ph: hash(i * 2.9) * TAU, c: new THREE.Color([0xfff4d8, 0xffe8b0, 0xe8f0ff][i % 3]) }))
    const lp = new Float32Array(14 * 6); list.forEach((s, i) => lp.set([s.x, 9.4, s.z, s.x, s.y + s.r * 0.9, s.z], i * 6))
    const thr = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(lp, 3)), new THREE.LineBasicMaterial({ color: 0x6a7090, transparent: true, opacity: 0.12, depthWrite: false }))
    core.frustumCulled = halo.frustumCulled = thr.frustumCulled = false, layer(-3.72, 0.85).add(halo, core, thr)   // they ride with the ranges
    return { core, halo, list }
  })()
  // two card ranges of jagged peaks: the body, the snow cap with couloirs running down, rock bands through it
  const range = (z, f, list, base, s, bodyM) => {
    const L = layer(z, f), B = bag(), r = peaks(list, base, s)
    B.addCard(torn(band(r), { amp: 0.015, fray: 0.005 }), bodyM, coreD, 0.022)
    const capD = x => 0.45 + 1.6 * Math.pow(Math.max(0, 0.5 + 0.5 * Math.sin(x * 3.3 + s) * (0.6 + 0.6 * fbm1(x * 1.3 + s))), 3) + 0.25 * fbm1(x * 2.4 + s)
    B.addCard(torn(strip(x => r(x) + 0.006, x => r(x) - capD(x), X0, X1, 0.03), { amp: 0.018, fray: 0.007 }), snowP, coreL, 0.02, T(0, 0, 0.025))
    seed(s); for (let k = 0; k < 10; k++) { const x = rr(-7.5, 7.5), y = r(x) - capD(x) * rr(0.3, 0.7), w = rr(0.3, 0.8); B.addCard(torn(strip(xx => y + 0.06 * Math.sin((xx - x) * 9), xx => y - 0.07 - 0.05 * fbm1(xx * 5), x - w / 2, x + w / 2, 0.04), { amp: 0.012, fray: 0.005 }), rockM, coreD, 0.012, T(0, 0, 0.04)) }
    B.build(L); return r
  }
  range(-3.1, 0.8, [[-5.6, 5.3, 1.1], [-2.8, 6.0, 0.95], [0.2, 5.1, 1.2], [2.7, 6.5, 0.85], [5.5, 5.6, 1.0], [7.9, 5.0, 1.0]], 3.5, 1, slate2)
  range(-2.7, 0.72, [[-7.1, 4.3, 1.0], [-4.3, 4.8, 0.9], [-1.3, 4.1, 1.1], [1.3, 4.4, 1.0], [4.4, 4.0, 1.2], [7.2, 4.2, 1.0]], 2.8, 5, slate)

  // ---- the steep slope: snow, rock outcrops, a hut with a lit window, the sledder
  const slope = x => 0.8 + 6.0 * Math.pow(smooth((x + 3.2) / 10.8), 1.2) + 0.3 * (fbm1(x * 0.6 + 3) - 0.5)
  const SL = layer(-2.25, 0.6), WIN = []
  {
    const B = bag(); rim(B, band(slope), snowP, coreL, 0)
    seed(17)
    for (const x of [-1.6, 0.6, 1.9, 2.8, 5.6, 6.6, 7.4]) {
      const y = slope(x) - rr(0.15, 0.9), r = rr(0.18, 0.4), n = 7, pts = []
      for (let k = 0; k < n; k++) { const a = (k / n) * TAU; pts.push([x + Math.cos(a) * r * rr(0.7, 1.2), y + Math.sin(a) * r * 0.6 * rr(0.7, 1.2)]) }
      B.addCard(torn(pts, { amp: 0.02, fray: 0.008 }), rockM, coreD, 0.015, T(0, 0, 0.02))
      B.addCard(torn(strip(() => y + r * 0.55 + 0.03, xx => y + r * 0.25 - 0.06 * fbm1(xx * 9), x - r * 0.8, x + r * 0.8, 0.03), { amp: 0.012, fray: 0.005 }), white, coreL, 0.012, T(0, 0, 0.035))
    }
    const hx = 4.3, hy = slope(hx) - 0.72, hw = 0.5, hh = 0.32, hr = 0.22
    B.addCard(torn([[hx - hw / 2, hy], [hx + hw / 2, hy], [hx + hw / 2, hy + hh], [hx, hy + hh + hr], [hx - hw / 2, hy + hh]], { amp: 0.004, fray: 0.0015, holes: [[[hx - 0.06, hy + 0.12], [hx + 0.06, hy + 0.12], [hx + 0.06, hy + 0.24], [hx - 0.06, hy + 0.24]]] }), woodM, coreL, 0.015, T(0, 0, 0.03))
    B.addCard(torn([[hx - hw / 2 - 0.06, hy + hh - 0.02], [hx, hy + hh + hr + 0.04], [hx + hw / 2 + 0.06, hy + hh - 0.02], [hx + hw / 2, hy + hh - 0.07], [hx, hy + hh + hr - 0.04], [hx - hw / 2, hy + hh - 0.07]], { amp: 0.012, fray: 0.004 }), white, coreL, 0.012, T(0, 0, 0.045))
    B.addCard(torn([[hx + 0.12, hy + hh + 0.05], [hx + 0.18, hy + hh + 0.02], [hx + 0.18, hy + hh + 0.2], [hx + 0.12, hy + hh + 0.2]], { amp: 0.003 }), brickM, coreL, 0.012, T(0, 0, 0.01))
    const tm = TM(0xffa040, 1.7), t = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), tm); t.position.set(hx, hy + 0.18, 0.006), SL.add(t)
    const L = new THREE.PointLight(0xffa050, 0.22, 2.0, 1.8); L.position.set(hx, hy + 0.18, 0.35), SL.add(L)
    WIN.push({ t, L, tm, base: 1, dim: 0 })
    B.build(SL)
  }
  const sled = new THREE.Group()
  {
    const B = bag(), cut = (pts, m) => B.addCard(torn(pts, { amp: 0.002, fray: 0.001, step: 0.02 }), m, coreL, 0.015)
    cut([[-0.2, 0], [0.16, 0], [0.22, 0.05], [0.18, 0.06], [0.15, 0.02], [-0.18, 0.02], [-0.18, 0.07], [-0.21, 0.07]], PM(0x8a3424))
    cut([[-0.13, 0.06], [0.08, 0.06], [0.1, 0.12], [0.02, 0.22], [-0.06, 0.22], [-0.12, 0.12]], PM(0x27305a))
    cut([[-0.07, 0.2], [0.04, 0.2], [0.04, 0.23], [-0.07, 0.23], [-0.18, 0.25], [-0.2, 0.21]], redM)
    cut([[-0.06, 0.3], [0.05, 0.3], [-0.02, 0.38]], redM)
    B.addCard(new THREE.Shape().absarc(-0.01, 0.27, 0.05, 0, TAU), PM(0xe0c4aa), coreL, 0.015)
    B.build(sled), sled.scale.setScalar(1.15), (sled.position.z = 0.05), SL.add(sled)
  }
  // forest bands: a skyline of tiered pines cut in one sheet, a white sheet behind showing as snow on every tier
  const pineTop = (dx, h, w, tiers) => { let y = -9; const a = Math.abs(dx); for (let k = 0; k < tiers; k++) { const y0 = h * 0.12 + (h * 0.8 * k) / tiers, ww = w * (1 - k / (tiers + 0.4)), y1 = Math.min(h, y0 + (h * 0.8 * 1.55) / tiers); if (a < ww / 2) y = Math.max(y, y0 + (y1 - y0) * (1 - a / (ww / 2))) } return y }
  const forestBand = (base, x0, x1, hs, dens, s, gap) => {
    seed(s); const P = []; for (let x = x0; x < x1; x += rr(0.1, 0.26) / dens) if (!gap || x < gap[0] || x > gap[1]) P.push([x, base(x) + rr(-0.1, 0.05), rr(hs[0], hs[1]), rr(0.3, 0.5), 3 + Math.floor(rr(4))])
    return x => { let y = base(x) - 0.3; for (const [px, by, h, w, t] of P) if (Math.abs(x - px) < w) y = Math.max(y, by + pineTop(x - px, h, w * h, t)); return y }
  }
  { const L = layer(-2.0, 0.53), B = bag(); rim(B, band(forestBand(x => slope(x) - 0.55, -6, 7.5, [0.5, 1.0], 1, 21, [3.55, 5.05]), X0, X1, 0.01), forest, coreD); B.build(L) }
  const s2 = x => slope(x) - 1.1 - 0.25 * fbm1(x * 1.3 + 4)
  {
    const L = layer(-1.75, 0.46), B = bag(); rim(B, band(s2), snowP, coreL, 0)
    for (let x = -0.5; x < 3.2; x += 0.16) { const y = s2(x); B.addCard(torn([[x - 0.012, y - 0.08], [x + 0.012, y - 0.08], [x + 0.012, y + 0.12], [x - 0.012, y + 0.12]], { amp: 0.002, fray: 0.001 }), woodM, coreL, 0.012, T(0, 0, 0.02)) }
    B.addCard(torn(strip(x => s2(x) + 0.07, x => s2(x) + 0.05, -0.5, 3.1, 0.05), { amp: 0.003 }), woodM, coreL, 0.01, T(0, 0, 0.03))
    B.build(L)
  }
  { const L = layer(-1.5, 0.39), B = bag(); rim(B, band(forestBand(x => s2(x) - 0.35, -8.5, 3.8, [0.55, 1.15], 1.3, 33), X0, X1, 0.01), forest2, coreD); B.build(L) }
  const s3 = x => Math.min(s2(x) - 0.9, 1.5 + 0.4 * Math.sin(x * 0.9)) + 0.2 * fbm1(x * 2 + 8)
  { const L = layer(-1.25, 0.32), B = bag(); rim(B, band(s3), snowP, coreL, 0); B.build(L) }

  // ---- the valley floor: snow paper, crumpled into facets out in the fields, smoothed flat in the town and the street
  const RC = new THREE.CatmullRomCurve3([V(2.2, 0, -1.4), V(2.6, 0, -0.5), V(2.25, 0, 0.45), V(2.8, 0, 1.35), V(3.6, 0, 2.2), V(4.2, 0, 3.0), V(4.9, 0, 4.0)])
  const RS = RC.getSpacedPoints(90), rdist = (x, z) => { let d = 99; for (const p of RS) d = Math.min(d, Math.hypot(p.x - x, p.z - z)); return d }
  const rw = u => 0.32 + 0.1 * Math.sin(u * 18) + 0.1 * u   // the river's half-width
  const townMask = (x, z) => smooth((x + 6.3) / 0.5) * smooth((1.4 - x) / 0.5) * smooth((z + 1.1) / 0.3) * smooth((3.0 - z) / 0.3) + smooth((x - 2.9) / 0.4) * smooth((6.2 - x) / 0.4) * smooth((z + 1.1) / 0.3) * smooth((1.5 - z) / 0.3)
  const streetMask = (x, z) => smooth((0.95 - Math.abs(x + 1.0)) / 0.3) * smooth((z + 0.4) / 0.3)
  const CR = []; seed(44); for (let k = 0; k < 9; k++) { const a = rr(TAU); CR.push([Math.cos(a), Math.sin(a), rr(0.6, 1.6), rr(TAU), rr(0.02, 0.05)]) }
  const floorH = (x, z) => { let h = 0; for (const [cx, cz, f, o, a] of CR) h += a * Math.abs(Math.sin((cx * x + cz * z) * f + o)); return h * smooth((rdist(x, z) - 0.5) / 0.9) * (1 - 0.85 * Math.min(1, townMask(x, z))) * (1 - streetMask(x, z)) }
  const S = bag(), OB = [], CHIM = []
  {
    const g = new THREE.PlaneGeometry(18, 8.2, 140, 64).rotateX(-Math.PI / 2).translate(0, 0, 0.2), p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, floorH(p.getX(i), p.getZ(i)))
    const fg = g.toNonIndexed(); fg.computeVertexNormals(), wuv(fg); const fl = new THREE.Mesh(fg, snowP); fl.receiveShadow = true, scene.add(fl)
    const table = new THREE.Mesh(wuv(new THREE.BoxGeometry(34, 1, 24).translate(0, -0.52, 1)), tableM); table.receiveShadow = true, scene.add(table)
    for (const g2 of layers) S.box(18, 0.03, 0.07, frameM, T(0, 0.005, g2.position.z - 0.01))   // the rails
    // the street: a trodden strip, footprints and sled runners in it
    const st = []; for (let z = 3.9; z >= -0.3; z -= 0.1) st.push([-1.45 - 0.05 * fbm1(z * 3), -z]); for (let z = -0.3; z <= 3.9; z += 0.1) st.push([-0.55 + 0.05 * fbm1(z * 3 + 5), -z])
    S.add(new THREE.ShapeGeometry(torn(st, { amp: 0.03, fray: 0.01 })), pathM, mul(T(0, 0.006, 0), Rx(-Math.PI / 2)))
    seed(3); for (let z = 3.8; z > 0; z -= 0.11) for (const ox of [-1.25, -0.8]) S.add(new THREE.CircleGeometry(0.028, 8).scale(0.6, 1, 1), darkWin, mul(T(ox + ((z * 9) % 2 > 1 ? 0.03 : -0.03) + rr(-0.01, 0.01), 0.009, z), Rx(-Math.PI / 2)))
    for (const ox of [-1.04, -0.92]) S.add(new THREE.PlaneGeometry(0.012, 4.0), runnerM, mul(T(ox, 0.0085, 1.8), Rx(-Math.PI / 2)))
  }
  // the river: tissue ice with cracks and dark open leads, floes, torn white banks, reeds, a weir, a boat frozen in, a bridge
  {
    const L = [], R = [], bl = [], br = []
    RS.forEach((p, i) => { const u = i / 90, tn = RC.getTangent(u), nx = -tn.z, nz = tn.x, w = rw(u); L.push([p.x + nx * w, -(p.z + nz * w)]), R.push([p.x - nx * w, -(p.z - nz * w)]); bl.push([[p.x + nx * (w + 0.14), -(p.z + nz * (w + 0.14))], [p.x + nx * (w - 0.08), -(p.z + nz * (w - 0.08))]]), br.push([[p.x - nx * (w + 0.14), -(p.z - nz * (w + 0.14))], [p.x - nx * (w - 0.08), -(p.z - nz * (w - 0.08))]]) })
    const ri = new THREE.Mesh(wuv(new THREE.ShapeGeometry(torn([...L, ...R.reverse()], { amp: 0.02 })).rotateX(-Math.PI / 2).translate(0, 0.012, 0)), riverM); ri.receiveShadow = true, scene.add(ri)
    for (const b of [bl, br]) S.add(new THREE.ShapeGeometry(torn([...b.map(q => q[0]), ...b.map(q => q[1]).reverse()], { amp: 0.035, fray: 0.012 })), snowP, mul(T(0, 0.024, 0), Rx(-Math.PI / 2)))
    const onR = (u, o) => { const p = RC.getPoint(u), tn = RC.getTangent(u); return [p.x - tn.z * o, p.z + tn.x * o, Math.atan2(tn.x, tn.z)] }
    seed(8)
    for (let k = 0; k < 30; k++) { const [x, z] = onR(rr(0.02, 0.98), rr(-0.25, 0.25)); S.add(new THREE.PlaneGeometry(rr(0.1, 0.32), 0.008), PM(0xd8e4f4), mul(T(x, 0.016, z), Ry(rr(TAU)), Rx(-Math.PI / 2))) }
    // open leads: long dark slits of water where the current keeps it from freezing
    for (const [u0, u1, o, wd] of [[0.02, 0.08, 0.05, 0.07], [0.39, 0.5, 0.0, 0.14], [0.8, 0.86, 0.04, 0.07]]) { const a = [], b = []; for (let u = u0; u <= u1 + 1e-6; u += 0.004) { const f = Math.pow(Math.sin(((u - u0) / (u1 - u0)) * Math.PI), 0.6) * wd, [x1, z1] = onR(u, o + f), [x2, z2] = onR(u, o - f); a.push([x1, -z1]), b.push([x2, -z2]) } S.add(new THREE.ShapeGeometry(torn([...a, ...b.reverse()], { amp: 0.008, fray: 0.003 })), leadM, mul(T(0, 0.015, 0), Rx(-Math.PI / 2))) }
    // floes: torn pieces of white card lying on the ice
    for (let k = 0; k < 22; k++) { const u = rr(0.04, 0.96), ov = rr(-0.6, 0.6), [x, z] = onR(u, ov * rw(u)), r = rr(0.05, 0.13), pts = []; if (u > 0.37 && u < 0.52 && Math.abs(ov * rw(u)) < 0.28) continue; for (let j = 0; j < 7; j++) { const a = (j / 7) * TAU; pts.push([Math.cos(a) * r * rr(0.6, 1.2), Math.sin(a) * r * rr(0.6, 1.2)]) } S.addCard(torn(pts, { amp: 0.01, fray: 0.004 }), floeM, coreL, 0.012, mul(T(x, 0.03, z), Ry(rr(TAU)), Rx(-Math.PI / 2))) }
    // reeds along the banks: dry stems, snow on their heads
    for (let k = 0; k < 70; k++) { const u = rr(0.0, 1), s = rr() < 0.5 ? -1 : 1, [x, z] = onR(u, s * (rw(u) + rr(-0.05, 0.12))); for (let j = 0; j < 4; j++) { const h = rr(0.12, 0.32), a = rr(TAU), tl = rr(-0.2, 0.2), Mr = mul(T(x + rr(-0.04, 0.04), 0, z + rr(-0.04, 0.04)), Ry(a), Rz(tl)); S.add(new THREE.PlaneGeometry(0.01, h).translate(0, h / 2, 0), reedM, Mr); if (j < 2) S.add(new THREE.CylinderGeometry(0.009, 0.007, 0.04, 5), white, Mr.clone().multiply(T(0, h, 0))) } }
    // a weir of stones by the mill, icicles off the step
    for (let k = 0; k < 9; k++) { const o = (k / 8 - 0.5) * 0.85, [x, z, a] = onR(0.1, o); S.add(new THREE.DodecahedronGeometry(0.06 + 0.02 * hash(k)).scale(1.2, 0.7, 1), stoneM, mul(T(x, 0.04, z), Ry(a + k))); S.add(new THREE.SphereGeometry(0.05, 7, 5).scale(1.1, 0.4, 1), white, T(x, 0.075, z)); S.add(new THREE.ConeGeometry(0.008, 0.06, 4).rotateX(Math.PI), iceM, T(x + 0.03, 0.05, z + 0.05)) }
    // a rowing boat frozen in at the bank, full of snow
    {
      const [x, z, a] = onR(0.74, rw(0.74) - 0.12), Mb = mul(T(x, 0.02, z), Ry(a + Math.PI / 2 + 0.15), Rz(0.06)), side = []
      for (let k = 0; k <= 16; k++) { const v = k / 16 - 0.5; side.push([v * 0.7, 0.12]) } for (let k = 16; k >= 0; k--) { const v = k / 16 - 0.5; side.push([v * 0.7 * (1 - 0.15 * Math.abs(v)), 0.12 - 0.12 * (1 - (2 * v) ** 4)]) }
      for (const s of [-1, 1]) S.addCard(torn(side, { amp: 0.002, fray: 0.001, step: 0.03 }), PM(0x6a3a2e), coreL, 0.012, Mb.clone().multiply(mul(T(0, 0, s * 0.11), Ry(s > 0 ? 0 : Math.PI))))
      for (const v of [-0.15, 0.12]) S.box(0.06, 0.015, 0.22, woodM, Mb.clone().multiply(T(v, 0.08, 0)))
      S.add(new THREE.BoxGeometry(0.62, 0.05, 0.2), white, Mb.clone().multiply(T(0, 0.07, 0)))
      S.add(new THREE.BoxGeometry(0.42, 0.012, 0.03), woodM, Mb.clone().multiply(mul(T(0.05, 0.1, 0.17), Ry(0.3))))
      OB.push({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4, h: 0.5 })
    }
    // the bridge: two arched sides, a deck, posts and rails, snow along all of it
    const u = 0.33, bp = RC.getPoint(u), bt = RC.getTangent(u), Mb = mul(T(bp.x, 0, bp.z), Ry(Math.atan2(bt.x, bt.z))), sh = []
    for (let k = 0; k <= 24; k++) { const v = k / 24 - 0.5; sh.push([v * 1.5, 0.3 + 0.08 * Math.cos(v * Math.PI)]) }
    for (let k = 24; k >= 0; k--) { const v = k / 24 - 0.5; sh.push([v * 1.5, Math.max(0, 0.27 - 0.27 * (1 - (2 * v) ** 2) ** 0.6)]) }
    for (const s of [-0.2, 0.22]) S.addCard(torn(sh, { amp: 0.004, fray: 0.0015, step: 0.03 }), woodM, coreL, 0.022, Mb.clone().multiply(T(0, 0, s)))
    const by = v => 0.3 + 0.08 * Math.cos(v * Math.PI)
    for (let k = 0; k <= 12; k++) { const v = k / 12 - 0.5; S.box(0.11, 0.02, 0.44, woodM, Mb.clone().multiply(T(v * 1.44, by(v) + 0.01, 0))); if (k % 3 === 0) for (const s of [-0.2, 0.2]) S.box(0.025, 0.2, 0.025, woodM, Mb.clone().multiply(T(v * 1.44, by(v) + 0.11, s))) }
    for (const s of [-0.2, 0.2]) for (let k = 0; k < 12; k++) { const v0 = k / 12 - 0.5, v1 = (k + 1) / 12 - 0.5, y0 = by(v0) + 0.2, y1 = by(v1) + 0.2, l = Math.hypot(0.12, y1 - y0), Mr = Mb.clone().multiply(mul(T((v0 + v1) * 0.72, (y0 + y1) / 2, s), Rz(Math.atan2(y1 - y0, 0.12)))); S.box(l, 0.018, 0.018, woodM, Mr); S.box(l, 0.014, 0.024, white, Mr.clone().multiply(T(0, 0.015, 0))) }
    for (let k = 0; k < 12; k++) { const v = k / 12 - 0.5 + 1 / 24; S.box(0.13, 0.025, 0.34, white, Mb.clone().multiply(T(v * 1.44, by(v) + 0.035, 0))) }
    OB.push({ x0: bp.x - 0.8, x1: bp.x + 0.8, z0: bp.z - 0.5, z1: bp.z + 0.5, h: 0.9 })
  }

  // ---- the town. Houses are folded card: a front with its windows cut as four panes (lit: warm tissue behind and a light;
  //      dark: dark paper), sides, back, a plinth, sills with snow, lintels, shutters, a door with its step, half-timbering,
  //      gable or stepped-gable roofs heaped with snow and fringed with icicles, chimneys
  const pane = (x, y, ww, wh) => { const hs = [], g = ww * 0.13, pw = (ww - g) / 2, ph = (wh - g) / 2; for (const i of [0, 1]) for (const j of [0, 1]) { const x0 = x - ww / 2 + i * (pw + g), y0 = y - wh / 2 + j * (ph + g); hs.push([[x0, y0], [x0 + pw, y0], [x0 + pw, y0 + ph], [x0, y0 + ph]]) } return hs }
  const backing = (Mc, x, y, ww, wh, lit) => {
    const m = Mc.clone().multiply(T(x, y, -0.034))
    if (!lit) return void S.add(new THREE.PlaneGeometry(ww + 0.04, wh + 0.04), darkWin, m)
    const tm = TM(0xffa040, 1.7), t = new THREE.Mesh(new THREE.PlaneGeometry(ww + 0.04, wh + 0.04), tm); t.applyMatrix4(m), scene.add(t)
    const L = new THREE.PointLight(0xffa050, 0.22, 2.4, 1.8); L.position.copy(V(x, y, 0.32).applyMatrix4(Mc)), scene.add(L)
    WIN.push({ t, L, tm, base: 0.85 + 0.3 * hash(WIN.length * 3.3), dim: 0 })
  }
  const dress = (Mc, x, y, ww, wh, shut) => {   // sill + its snow, lintel, shutters
    S.box(ww + 0.07, 0.022, 0.06, paleM, Mc.clone().multiply(T(x, y - wh / 2 - 0.013, 0.022)))
    S.add(new THREE.BoxGeometry(ww + 0.05, 0.022, 0.05).translate(0, 0.011, 0), white, Mc.clone().multiply(T(x, y - wh / 2 - 0.002, 0.024)))
    S.box(ww + 0.05, 0.03, 0.018, trimM, Mc.clone().multiply(T(x, y + wh / 2 + 0.022, 0.008)))
    if (shut) for (const s of [-1, 1]) S.box(ww * 0.48, wh + 0.02, 0.012, shut, Mc.clone().multiply(T(x + s * (ww * 0.74 + 0.012), y, 0.008)))
  }
  const house = o => {
    const { x, z, ry = 0, w, d, fl = 2, fh = 0.42, rh = 0.45, type = 'gable', col = 0, lit = [], side = 0, litSide = [], chim, timber, shut, wreath, swh = 0.19, sww = 0.14, noDoor } = o
    const Mh = mul(T(x, 0, z), Ry(ry)), P = 0.12, H = P + fl * fh, n = Math.max(1, Math.floor((w - 0.1) / 0.3))
    const wins = []
    for (let f = 0; f < fl; f++) for (let k = 0; k < n; k++) { if (f === 0 && !noDoor && n % 2 === 1 && k === (n - 1) / 2) continue; wins.push([-w / 2 + ((k + 0.5) * w) / n, P + f * fh + fh * 0.55, 0.14, 0.19]) }
    if (rh >= 0.4 || type === 'step') wins.push([0, H + Math.min(rh, 0.5) * 0.36, 0.11, 0.13])
    let out
    if (type === 'step') {
      const st = 3, sw = w / 2 / (st + 0.5), sh = (rh + 0.22) / st
      out = [[-w / 2, 0], [w / 2, 0]]; for (let s = 0; s < st; s++) { const xr = w / 2 - s * sw; out.push([xr, H + s * sh], [xr, H + (s + 1) * sh]) } out.push([sw / 2, H + st * sh], [-sw / 2, H + st * sh]); for (let s = st - 1; s >= 0; s--) { const xr = -(w / 2 - s * sw); out.push([xr, H + (s + 1) * sh], [xr, H + s * sh]) }
      for (let s = 0; s < st; s++) for (const sg of [-1, 1]) S.add(new THREE.BoxGeometry(sw + 0.02, 0.03, 0.05).translate(0, 0.015, 0), white, Mh.clone().multiply(T(sg * (w / 2 - s * sw - sw / 2), H + (s + 1) * sh, d / 2 - 0.01)))
      S.add(new THREE.BoxGeometry(sw + 0.02, 0.03, 0.05).translate(0, 0.015, 0), white, Mh.clone().multiply(T(0, H + st * sh, d / 2 - 0.01)))
    } else out = [[-w / 2, 0], [w / 2, 0], [w / 2, H], [0, H + rh], [-w / 2, H]]
    const holes = wins.flatMap(([u, v, a, b]) => pane(u, v, a, b)); if (!noDoor) holes.push([[-0.1, P], [0.1, P], [0.1, P + 0.32], [-0.1, P + 0.32]])
    const Mf = Mh.clone().multiply(T(0, 0, d / 2))
    S.addCard(torn(out, { amp: 0.004, fray: 0.0015, holes }), walls[col], coreL, 0.022, Mf)
    S.addCard(torn(out, { amp: 0.004, fray: 0.0015 }), walls[col], coreL, 0.022, Mh.clone().multiply(mul(T(0, 0, -d / 2), Ry(Math.PI))))
    wins.forEach(([u, v, a, b], i) => { backing(Mf, u, v, a, b, lit.includes(i)); dress(Mf, u, v, a, b, a > 0.12 && shut) })
    for (const s of [-1, 1]) {
      const Ms = Mh.clone().multiply(mul(T((s * w) / 2, 0, 0), Ry((s * Math.PI) / 2))), sw2 = [], m = Math.max(1, Math.floor((d - 0.1) / 0.34))
      if (s === side) for (let f = 0; f < fl; f++) for (let k = 0; k < m; k++) sw2.push([-d / 2 + ((k + 0.5) * d) / m, P + f * fh + fh * 0.55])
      S.addCard(torn([[-d / 2 + 0.01, 0], [d / 2 - 0.01, 0], [d / 2 - 0.01, H], [-d / 2 + 0.01, H]], { amp: 0.003, fray: 0.001, holes: sw2.flatMap(([u, v]) => pane(u, v, sww, swh)) }), walls[col], coreL, 0.02, Ms)
      sw2.forEach(([u, v], i) => { backing(Ms, u, v, sww, swh, litSide.includes(i)); dress(Ms, u, v, sww, swh, shut) })
    }
    S.box(w + 0.05, P, d + 0.05, stoneM, Mh.clone().multiply(T(0, P / 2, 0)))
    if (!noDoor) {
      S.box(0.21, 0.33, 0.02, woodM, Mf.clone().multiply(T(0, P + 0.165, -0.03)))
      for (const s of [-1, 1]) S.box(0.025, 0.36, 0.02, trimM, Mf.clone().multiply(T(s * 0.115, P + 0.18, 0.008)))
      S.box(0.26, 0.03, 0.025, trimM, Mf.clone().multiply(T(0, P + 0.345, 0.008)))
      S.box(0.3, 0.05, 0.14, stoneM, Mf.clone().multiply(T(0, P - 0.025, 0.07))), S.box(0.28, 0.02, 0.12, white, Mf.clone().multiply(T(0, P + 0.005, 0.07)))
      if (wreath) S.add(new THREE.TorusGeometry(0.042, 0.013, 6, 14), greenM, Mf.clone().multiply(T(0, P + 0.25, 0.012))), S.add(new THREE.SphereGeometry(0.012, 6, 4), redM, Mf.clone().multiply(T(0, P + 0.21, 0.025)))
    }
    if (timber) {
      for (let f = 1; f < fl; f++) S.box(w, 0.03, 0.014, trimM, Mf.clone().multiply(T(0, P + f * fh, 0.006)))
      for (const s of [-1, 1]) S.box(0.03, H - P, 0.014, trimM, Mf.clone().multiply(T(s * (w / 2 - 0.015), (H + P) / 2, 0.006)))
      for (let f = 0; f < fl; f++) for (let k = 0; k < n - 1; k++) S.box(0.026, fh - 0.03, 0.014, trimM, Mf.clone().multiply(T(-w / 2 + ((k + 1) * w) / n, P + f * fh + fh / 2, 0.006)))
      const bw = w / n / 2 - 0.1; if (bw > 0.03) for (let f = 1; f < fl; f++) for (const s of [-1, 1]) S.box(Math.hypot(bw, fh * 0.5), 0.022, 0.014, trimM, Mf.clone().multiply(mul(T(s * (w / 2 - 0.03 - bw / 2), P + f * fh + fh * 0.27, 0.007), Rz(s * Math.atan2(fh * 0.5, bw)))))
    }
    const Ls = Math.hypot(w / 2, rh) + 0.1, ang = Math.atan2(rh, w / 2), D2 = d + 0.18
    for (const s of [-1, 1]) {
      const cx = (s * Math.cos(ang) * Ls) / 2, cy = H + rh - (Math.sin(ang) * Ls) / 2, Mr = Mh.clone().multiply(mul(T(cx, cy, 0), Rz(-s * ang)))
      S.box(Ls, 0.03, D2, roofM, Mr)
      if (type === 'gable') S.box(Ls, 0.045, 0.02, trimM, Mh.clone().multiply(mul(T(cx, cy - 0.01, d / 2 + 0.03), Rz(-s * ang))))
      S.addCard(torn([[-Ls / 2 + 0.01, -D2 / 2 + 0.02], [Ls / 2 + 0.02, -D2 / 2 + 0.02], [Ls / 2 + 0.02, D2 / 2 - 0.02], [-Ls / 2 + 0.01, D2 / 2 - 0.02]], { amp: 0.022, fray: 0.008, step: 0.03 }), roofSnow, coreL, 0.07, Mr.clone().multiply(mul(Ry(s < 0 ? Math.PI : 0), T(0, 0.085, 0), Rx(-Math.PI / 2))))
      S.add(new THREE.CylinderGeometry(0.036, 0.036, D2 - 0.06, 8).rotateX(Math.PI / 2), roofSnow, Mh.clone().multiply(T(s * (Math.cos(ang) * Ls - 0.03), H + rh - Math.sin(ang) * Ls + 0.065, 0)))
      const ex = s * (Math.cos(ang) * Ls + 0.01), ey = H + rh - Math.sin(ang) * Ls
      for (let zz = -d / 2; zz < d / 2; zz += 0.055) if (hash(zz * 31 + x * 7 + s) > 0.3) { const l = 0.03 + 0.13 * hash(zz * 17 + z * 3 + s) ** 2; S.add(new THREE.ConeGeometry(0.011, l, 4).rotateX(Math.PI), iceM, Mh.clone().multiply(T(ex, ey - l / 2 - 0.01, zz))) }
    }
    S.add(new THREE.CylinderGeometry(0.055, 0.055, D2 - 0.04, 8).rotateX(Math.PI / 2), roofSnow, Mh.clone().multiply(T(0, H + rh + 0.06, 0)))
    if (chim !== undefined) {
      const ry2 = H + rh * (1 - Math.abs(chim) / (w / 2)), cz = -d * 0.18
      S.box(0.13, 0.42, 0.13, brickM, Mh.clone().multiply(T(chim, ry2 + 0.12, cz))), S.box(0.17, 0.03, 0.17, stoneM, Mh.clone().multiply(T(chim, ry2 + 0.34, cz))), S.add(new THREE.BoxGeometry(0.15, 0.03, 0.15).translate(0, 0.015, 0), white, Mh.clone().multiply(T(chim, ry2 + 0.355, cz)))
      CHIM.push(V(chim, ry2 + 0.4, cz).applyMatrix4(Mh))
    }
    seed(Math.floor(x * 100 + z * 10)); const dp = []; for (let u = -w / 2 - 0.18; u <= w / 2 + 0.18 + 1e-6; u += 0.03) dp.push([u, (Math.abs(u) < 0.17 && !noDoor ? 0.04 : 0.11 + 0.13 * fbm1(u * 6 + x)) * smooth((w / 2 + 0.18 - Math.abs(u)) / 0.2)]); dp.push([w / 2 + 0.18, -0.01], [-w / 2 - 0.18, -0.01])
    S.addCard(torn(dp, { amp: 0.012, fray: 0.005 }), snowP, coreL, 0.02, Mf.clone().multiply(T(0, 0, 0.09)))
    const hw = (Math.abs(Math.cos(ry)) * w + Math.abs(Math.sin(ry)) * d) / 2 + 0.15, hd = (Math.abs(Math.sin(ry)) * w + Math.abs(Math.cos(ry)) * d) / 2 + 0.15
    OB.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, h: H + rh + 0.6 })
    return { Mh, ridge: H + rh, d }
  }
  const HS = [
    { x: -2.45, z: 2.25, w: 0.95, d: 0.8, fl: 2, col: 0, timber: true, lit: [1, 2], side: 1, chim: 0.25, wreath: true },
    { x: -2.55, z: 1.25, w: 1.05, d: 0.75, fl: 3, rh: 0.5, type: 'step', col: 1, lit: [4], side: 1, shut: shutM[0] },
    { x: -3.85, z: 1.9, w: 1.1, d: 0.8, fl: 2, col: 2, lit: [3], chim: -0.3, shut: shutM[1] },
    { x: -4.0, z: 0.7, w: 0.9, d: 0.8, fl: 2, col: 3, timber: true, lit: [0], chim: 0.2 },
    { x: -3.7, z: -0.5, w: 1.0, d: 0.8, fl: 1, rh: 0.55, col: 4, chim: 0.22, shut: shutM[2] },
    { x: -5.3, z: 2.2, w: 1.0, d: 0.8, fl: 1, rh: 0.55, col: 5, chim: -0.2, wreath: true },
    { x: -5.4, z: 1.0, w: 1.1, d: 0.8, fl: 2, col: 6, lit: [2], chim: 0.3, timber: true },
    { x: -5.2, z: -0.35, w: 1.3, d: 0.9, fl: 1, fh: 0.5, rh: 0.7, col: 7, noDoor: true },
    { x: 0.55, z: 2.2, w: 0.9, d: 0.8, fl: 2, col: 1, lit: [0, 3], side: -1, chim: -0.2, shut: shutM[1], wreath: true },
    { x: 0.6, z: 1.15, w: 0.85, d: 0.75, fl: 3, rh: 0.48, type: 'step', col: 6, lit: [5], side: -1 },
    { x: 1.75, z: 2.3, w: 0.8, d: 0.7, fl: 1, rh: 0.5, col: 3, lit: [0], chim: 0.18 },
    { x: 3.35, z: -0.5, w: 0.9, d: 0.8, fl: 2, col: 2, timber: true, chim: 0.2, side: -1 },
    { x: 4.65, z: -0.55, w: 1.0, d: 0.8, fl: 2, col: 0, lit: [4], chim: -0.25, shut: shutM[0] },
    { x: 5.45, z: 0.75, w: 0.9, d: 0.75, fl: 1, rh: 0.5, col: 4, chim: 0.2 },
  ].map(house)
  // the church: a nave (its gable toward the tower), lancets down the side, and the tower: rose window, clock, belfry, spire
  const CLK = {}
  house({ x: -2.15, z: -0.6, ry: Math.PI / 2, w: 0.9, d: 1.6, fl: 1, fh: 0.95, rh: 0.5, col: 3, side: -1, litSide: [2], swh: 0.38, sww: 0.12, noDoor: true })
  {
    const tx = -1.0, tz = -0.6, tw = 0.55, _c = CLK, th = 2.35, Mt = T(tx, 0, tz), Mf = Mt.clone().multiply(T(0, 0, tw / 2)), rose = []
    for (let k = 0; k < 20; k++) { const a = (k / 20) * TAU; rose.push([Math.cos(a) * 0.12, 1.42 + Math.sin(a) * 0.12]) }
    const door = [[-0.11, 0.1], [0.11, 0.1], [0.11, 0.42]]; for (let k = 1; k < 8; k++) { const a = (k / 8) * Math.PI; door.push([Math.cos(a) * 0.11, 0.42 + Math.sin(a) * 0.11]) } door.push([-0.11, 0.42])
    const bel = x0 => { const p = [[x0 - 0.045, 1.98], [x0 + 0.045, 1.98], [x0 + 0.045, 2.14]]; for (let k = 1; k < 6; k++) { const a = (k / 6) * Math.PI; p.push([x0 + Math.cos(a) * 0.045, 2.14 + Math.sin(a) * 0.045]) } p.push([x0 - 0.045, 2.14]); return p }
    S.addCard(torn([[-tw / 2, 0], [tw / 2, 0], [tw / 2, th], [-tw / 2, th]], { amp: 0.003, fray: 0.001, holes: [rose, door, bel(-0.1), bel(0.1)] }), walls[3], coreL, 0.022, Mf)
    const tm = TM(0xffa040, 1.8), t = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20), tm); t.applyMatrix4(Mf.clone().multiply(T(0, 1.42, -0.034))), scene.add(t)
    const L = new THREE.PointLight(0xffa050, 0.25, 2.6, 1.8); L.position.copy(V(0, 1.42, 0.35).applyMatrix4(Mf)), scene.add(L); WIN.push({ t, L, tm, base: 1, dim: 0 })
    for (let k = 0; k < 4; k++) S.box(0.24, 0.012, 0.012, trimM, Mf.clone().multiply(mul(T(0, 1.42, 0.006), Rz((k / 4) * Math.PI))))
    S.box(0.26, 0.46, 0.01, darkWin, Mf.clone().multiply(T(0, 0.32, -0.035))), S.box(0.4, 0.24, 0.01, darkWin, Mf.clone().multiply(T(0, 2.08, -0.035)))
    S.add(new THREE.CircleGeometry(0.1, 24), paleM, Mf.clone().multiply(T(0, 1.76, 0.004)))
    for (let k = 0; k < 12; k++) S.box(k % 3 ? 0.006 : 0.01, k % 3 ? 0.014 : 0.022, 0.004, trimM, Mf.clone().multiply(mul(T(0, 1.76, 0.006), Rz((k / 12) * TAU), T(0, 0.084, 0))))
    // the hands keep the real time (the recording keeps the hour it was made at, so the video still loops)
    { const g = new THREE.Group(), hand = (l, w) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.004).translate(0, l / 2 - 0.012, 0), trimM); g.add(m); return m }; g.applyMatrix4(Mf.clone().multiply(T(0, 1.76, 0.01))), scene.add(g); _c.h = hand(0.06, 0.013), (_c.m = hand(0.085, 0.009)); _c.h.position.z = 0.003; g.add(new THREE.Mesh(new THREE.CircleGeometry(0.011, 10).translate(0, 0, 0.008), goldM)) }
    for (const s of [-1, 1]) S.addCard(torn([[-tw / 2 + 0.01, 0], [tw / 2 - 0.01, 0], [tw / 2 - 0.01, th], [-tw / 2 + 0.01, th]], { amp: 0.003 }), walls[3], coreL, 0.02, Mt.clone().multiply(mul(T((s * tw) / 2, 0, 0), Ry((s * Math.PI) / 2))))
    S.addCard(torn([[-tw / 2, 0], [tw / 2, 0], [tw / 2, th], [-tw / 2, th]], { amp: 0.003 }), walls[3], coreL, 0.022, Mt.clone().multiply(mul(T(0, 0, -tw / 2), Ry(Math.PI))))
    S.box(tw + 0.08, 0.06, tw + 0.08, stoneM, Mt.clone().multiply(T(0, th + 0.03, 0))), S.box(tw + 0.06, 0.03, tw + 0.06, white, Mt.clone().multiply(T(0, th + 0.075, 0)))
    S.add(new THREE.ConeGeometry(0.4, 1.25, 4).rotateY(Math.PI / 4), roofM, Mt.clone().multiply(T(0, th + 0.09 + 0.625, 0)))
    S.add(new THREE.CylinderGeometry(0.13, 0.33, 0.5, 4, 1, true).rotateY(Math.PI / 4), white, Mt.clone().multiply(T(0, th + 0.36, 0)))
    S.box(0.016, 0.22, 0.016, goldM, Mt.clone().multiply(T(0, th + 1.42, 0))), S.box(0.12, 0.016, 0.016, goldM, Mt.clone().multiply(T(0, th + 1.47, 0)))
    S.box(tw + 0.05, 0.12, tw + 0.05, stoneM, Mt.clone().multiply(T(0, 0.06, 0)))
    S.box(0.34, 0.05, 0.18, stoneM, Mf.clone().multiply(T(0, 0.075, 0.09))), S.box(0.32, 0.02, 0.16, white, Mf.clone().multiply(T(0, 0.105, 0.09)))
    OB.push({ x0: tx - 0.45, x1: tx + 0.45, z0: tz - 0.45, z1: tz + 0.45, h: th + 1.7 })
  }
  // the mill's wheel, frozen in the race
  {
    const Mw = mul(T(2.7, 0.34, -0.45), Ry(Math.PI / 2)), ring = [], hole = []
    for (let k = 0; k < 28; k++) { const a = (k / 28) * TAU; ring.push([Math.cos(a) * 0.34, Math.sin(a) * 0.34]), hole.push([Math.cos(a) * 0.27, Math.sin(a) * 0.27]) }
    for (const s of [-0.06, 0.06]) S.addCard(torn(ring, { amp: 0.004, holes: [hole] }), woodM, coreL, 0.018, Mw.clone().multiply(T(0, 0, s)))
    for (let k = 0; k < 4; k++) S.box(0.6, 0.025, 0.02, woodM, Mw.clone().multiply(Rz((k / 4) * Math.PI)))
    for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; S.box(0.1, 0.02, 0.14, woodM, Mw.clone().multiply(mul(Rz(a), T(0.33, 0, 0)))); if (Math.sin(a) < -0.2) S.add(new THREE.ConeGeometry(0.012, 0.08 + 0.06 * hash(k), 4).rotateX(Math.PI), iceM, Mw.clone().multiply(T(Math.cos(a) * 0.34, Math.sin(a) * 0.34 - 0.05, 0))) }
    S.add(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 10).rotateX(Math.PI / 2), trimM, Mw)
  }
  console.assert(WIN.length === N, 'lit windows', WIN.length)
  // fourteen windows, fewer lamps: windows close together share one light behind them (every light is paid for by every pixel)
  const LAMP = []
  for (const w of WIN) {
    if (w.L.parent !== scene) continue
    const q = w.L.position; let c = LAMP.find(c => c.ws.every(o => o.L.position.distanceTo(q) < 1.25))
    if (!c) LAMP.push((c = { ws: [] })); c.ws.push(w)
  }
  for (const c of LAMP) {
    const P = c.ws.reduce((a, w) => a.add(w.L.position), V()).divideScalar(c.ws.length), sp = Math.max(...c.ws.map(w => w.L.position.distanceTo(P)))
    c.L = new THREE.PointLight(0xffa050, 0, 2.4 + sp, 1.8); c.L.position.copy(P), scene.add(c.L)
    c.k = c.ws.length > 1 ? 0.8 : 1
    for (const w of c.ws) scene.remove(w.L), (w.L = { intensity: 0 })
  }

  const TREE = { x: -0.3, z: 0.2, h: 1.8 }; let BULB, TG
  // ---- the square and the gardens: a paper tree, a well, carolers, a snowman, benches, woodpiles, fences
  const tree = (x, z, h, m, B = S) => {
    const pts = pine(h, h * 0.42, 3 + Math.floor(hash(x * 9 + z) * 3), x * 3 + z), s = torn(pts, { amp: 0.006, fray: 0.002 }), sw = torn(pts.map(([a, b]) => [a * 0.96, b > h * 0.1 ? b + 0.022 : b]), { amp: 0.012, fray: 0.005 })
    const a0 = hash(x * 13 + z * 7) * TAU
    for (const a of [a0, a0 + Math.PI / 2]) { const Mt = mul(T(x, 0, z), Ry(a)); B.addCard(sw, white, coreL, 0.012, Mt.clone().multiply(T(0, 0, 0.006))); for (const f of [0, Math.PI]) B.addCard(s, m, coreD, 0.014, Mt.clone().multiply(mul(Ry(f), T(0, 0, 0.021)))) }
    OB.push({ x0: x - h * 0.25, x1: x + h * 0.25, z0: z - h * 0.25, z1: z + h * 0.25, h: h + 0.3 })
  }
  {
    // the square's Christmas tree: big, crossed cards, paper baubles, a star, and strings of tissue bulbs swagged across
    //      each face (one instanced mesh; they chase a step every few frames)
    const TX = TREE.x, TZ = TREE.z, TH_ = TREE.h
    // it is its own piece, on a pivot at the trunk: click it and it turns
    const TB = bag(); TG = new THREE.Group(); scene.add(TG)
    tree(TX, TZ, TH_, forest, TB)
    const ta = hash(TX * 13 + TZ * 7) * TAU, half = y => TH_ * 0.21 * Math.max(0, 1 - (y - TH_ * 0.12) / (TH_ * 0.9)) * 0.92, face = (a, s) => mul(T(TX, 0, TZ), Ry(ta + a), T(0, 0, s * 0.04), Ry(s > 0 ? 0 : Math.PI))
    seed(71); for (let k = 0; k < 64; k++) { const y = rr(0.3, TH_ * 0.86), hw = half(y), r = rr(0.022, 0.036), s = k % 4 < 2 ? 1 : -1, x = rr(-hw, hw) * 0.85
      TB.addCard(new THREE.Shape().absarc(0, 0, r, 0, TAU), [redM, goldM, PM(0x2c3e86), paleM, redM][k % 5], coreL, 0.008, face(k % 2 ? Math.PI / 2 : 0, s).multiply(T(x, y, 0)))
      TB.add(new THREE.CircleGeometry(r * 0.3, 8), white, face(k % 2 ? Math.PI / 2 : 0, s).multiply(T(x - r * 0.35, y + r * 0.35, 0.009))) }
    const star = []; for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + (k / 10) * TAU, r = k % 2 ? 0.05 : 0.12; star.push([Math.cos(a) * r, Math.sin(a) * r]) }
    TB.addCard(torn(star, { amp: 0.002, fray: 0.001 }), goldM, coreL, 0.014, mul(T(TX, TH_ + 0.06, TZ), Ry(ta + Math.PI / 4)))
    const glow = new THREE.Mesh(new THREE.ShapeGeometry(torn(star.map(([a, b]) => [a * 1.25, b * 1.25]), { amp: 0.003 })), TM(0xffc860, 2.2)); glow.applyMatrix4(mul(T(TX, TH_ + 0.06, TZ), Ry(ta + Math.PI / 4), T(0, 0, -0.004))), TG.add(glow)
    const bulbs = [], cord = []
    for (const a of [0, Math.PI / 2]) for (const s of [1, -1]) for (let j = 0; j < 6; j++) {
      const y0 = TH_ * (0.17 + j * 0.13), hw = half(y0) * 0.97, n = Math.max(3, Math.round((hw * 2) / 0.075)), Mfc = face(a, s), sag = t => y0 - 0.045 * Math.sin(t * Math.PI) + (t - 0.5) * 0.05 * s
      for (let k = 0; k < 16; k++) { const t0 = k / 16, t1 = (k + 1) / 16; cord.push(V(-hw + 2 * hw * t0, sag(t0), 0.012).applyMatrix4(Mfc), V(-hw + 2 * hw * t1, sag(t1), 0.012).applyMatrix4(Mfc)) }
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; bulbs.push({ p: V(-hw + 2 * hw * t, sag(t) - 0.012, 0.016).applyMatrix4(Mfc), r: Mfc, c: [0xffb050, 0xff5a40, 0x70d0a0, 0x80a8ff, 0xffe0a0][(k + j * 2) % 5], i: bulbs.length }) }
    }
    const drop = new THREE.Shape(); drop.moveTo(0, -0.018), drop.quadraticCurveTo(0.014, -0.004, 0.0, 0.01), drop.quadraticCurveTo(-0.014, -0.004, 0, -0.018)
    BULB = new THREE.InstancedMesh(new THREE.ShapeGeometry(drop), TM(0xffffff, 1), bulbs.length); BULB.list = bulbs
    const back = T(-TX, 0, -TZ)
    bulbs.forEach((b, i) => BULB.setMatrixAt(i, back.clone().multiply(new THREE.Matrix4().copy(b.r).setPosition(b.p))))
    const cl = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cord), new THREE.LineBasicMaterial({ color: 0x18261e }))
    TB.build(TG), TG.add(cl), TG.children.forEach(c => (c === glow ? c.position.add(V(-TX, 0, -TZ)) : c.geometry.applyMatrix4(back))), TG.add(BULB), TG.position.set(TX, 0, TZ)
    TREE.ang = TREE.spin = 0
    const Mw = T(-1.65, 0, 0.3)
    S.add(new THREE.CylinderGeometry(0.15, 0.16, 0.24, 14).translate(0, 0.12, 0), stoneM, Mw), S.add(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 14).translate(0, 0.255, 0), white, Mw)
    for (const s of [-1, 1]) S.box(0.025, 0.42, 0.025, woodM, Mw.clone().multiply(T(s * 0.13, 0.45, 0)))
    for (const s of [-1, 1]) S.box(0.22, 0.02, 0.3, roofM, Mw.clone().multiply(mul(T(s * 0.09, 0.7, 0), Rz(-s * 0.6)))), S.box(0.2, 0.025, 0.28, white, Mw.clone().multiply(mul(T(s * 0.095, 0.72, 0), Rz(-s * 0.6))))
    S.add(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8).rotateZ(Math.PI / 2), woodM, Mw.clone().multiply(T(0, 0.55, 0)))
    OB.push({ x0: -1.9, x1: -1.4, z0: 0.05, z1: 0.55, h: 1.2 })
    const fig = (x, z, ry, c, s = 1, hat = redM) => { const Mf = mul(T(x, 0, z), Ry(ry), new THREE.Matrix4().makeScale(s, s, s)), cut = (p, m, dz = 0) => S.addCard(torn(p, { amp: 0.002, fray: 0.0008, step: 0.015 }), m, coreL, 0.012, Mf.clone().multiply(T(0, 0, dz)))
      cut([[-0.07, 0], [0.07, 0], [0.06, 0.12], [0.045, 0.2], [0.02, 0.23], [-0.02, 0.23], [-0.045, 0.2], [-0.06, 0.12]], c)
      S.addCard(new THREE.Shape().absarc(0, 0.265, 0.04, 0, TAU), PM(0xe0c4aa), coreL, 0.012, Mf)
      cut([[-0.045, 0.19], [0.045, 0.19], [0.045, 0.215], [-0.045, 0.215]], redM, 0.006), cut([[-0.04, 0.29], [0.04, 0.29], [0.0, 0.36]], hat, 0.004), cut([[-0.05, 0.13], [0.05, 0.13], [0.05, 0.17], [-0.05, 0.17]], white, 0.012) }
    fig(-1.3, 0.62, 0.2, PM(0x27305a)), fig(-1.08, 0.68, 0, PM(0x4a2a3a), 0.85, greenM), fig(-0.86, 0.62, -0.25, PM(0x2a4a3e), 1, PM(0x27305a))
    const sm = mul(T(1.38, 0, 1.62), Ry(-0.4)); for (const a of [0, Math.PI / 2]) for (const [y, r] of [[0.11, 0.11], [0.27, 0.08], [0.39, 0.055]]) S.addCard(new THREE.Shape().absarc(0, y, r, 0, TAU), white, coreL, 0.012, sm.clone().multiply(mul(Ry(a), T(0, 0, 0.006))))
    S.add(new THREE.CylinderGeometry(0.04, 0.045, 0.07, 10), trimM, sm.clone().multiply(T(0, 0.47, 0))), S.add(new THREE.CylinderGeometry(0.065, 0.065, 0.01, 12), trimM, sm.clone().multiply(T(0, 0.435, 0))), S.add(new THREE.ConeGeometry(0.012, 0.08, 6).rotateX(Math.PI / 2), PM(0xc8641e), sm.clone().multiply(T(0, 0.39, 0.09)))
    OB.push({ x0: 1.2, x1: 1.6, z0: 1.45, z1: 1.8, h: 0.9 })
    for (const [x, z, ry] of [[-1.55, -0.05, 0.3], [-0.05, -0.64, 0.2]]) { const Mb = mul(T(x, 0, z), Ry(ry)); S.box(0.36, 0.025, 0.1, woodM, Mb.clone().multiply(T(0, 0.14, 0))), S.box(0.36, 0.08, 0.02, woodM, Mb.clone().multiply(T(0, 0.21, -0.045))); for (const s of [-1, 1]) S.box(0.02, 0.14, 0.09, trimM, Mb.clone().multiply(T(s * 0.15, 0.07, 0))); S.box(0.34, 0.025, 0.09, white, Mb.clone().multiply(T(0, 0.165, 0))); OB.push({ x0: x - 0.25, x1: x + 0.25, z0: z - 0.25, z1: z + 0.25, h: 0.5 }) }
    for (const [x, z, ry] of [[-3.2, 2.45, Math.PI / 2], [-4.66, 0.2, Math.PI / 2], [-6.25, 1.0, Math.PI / 2], [4.0, -0.4, 0]]) { const Mb = mul(T(x, 0, z), Ry(ry)); for (let r = 0; r < 3; r++) for (let k = 0; k < 4 - r; k++) S.add(new THREE.CylinderGeometry(0.035, 0.035, 0.32, 8).rotateX(Math.PI / 2), woodM, Mb.clone().multiply(T((k - (3 - r) / 2) * 0.072, 0.035 + r * 0.062, 0))); S.box(0.26, 0.03, 0.3, white, Mb.clone().multiply(T(0, 0.22, 0))); OB.push({ x0: x - 0.25, x1: x + 0.25, z0: z - 0.25, z1: z + 0.25, h: 0.6 }) }
    const fence = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), Mf = mul(T(x0, 0, z0), Ry(-Math.atan2(z1 - z0, x1 - x0))), p = [[0, 0]]; for (let u = 0; u < l - 0.05; u += 0.09) p.push([u, 0.07], [u + 0.015, 0.07], [u + 0.015, 0.2], [u + 0.03, 0.24], [u + 0.045, 0.2], [u + 0.045, 0.07], [u + 0.09, 0.07]); p.push([l, 0.07], [l, 0]); S.addCard(torn(p, { amp: 0.002, fray: 0.0008, step: 0.03 }), woodM, coreL, 0.014, Mf); S.box(l, 0.02, 0.03, white, Mf.clone().multiply(T(l / 2, 0.215, -0.007))); OB.push({ x0: Math.min(x0, x1) - 0.1, x1: Math.max(x0, x1) + 0.1, z0: Math.min(z0, z1) - 0.1, z1: Math.max(z0, z1) + 0.1, h: 0.5 }) }
    fence(-6.2, 2.72, -4.6, 2.72), fence(-4.4, 2.72, -3.0, 2.72), fence(0.05, 2.72, 1.3, 2.72), fence(1.3, 2.84, 2.3, 2.84), fence(4.0, 0.15, 6.0, 0.15)
  }
  // ---- where people walk: the promenade up and down the street, a ring round the square's tree, over the bridge and back
  const BP = RC.getPoint(0.33), BT = RC.getTangent(0.33), BA = Math.atan2(BT.x, BT.z), BX = V(Math.cos(BA), 0, -Math.sin(BA))
  const gy = (x, z) => floorH(x, z) + 0.008, W3 = (x, z) => V(x, gy(x, z), z)
  const deck = v => { const q = BP.clone().addScaledVector(BX, v * 1.44), a = Math.abs(v), y = a <= 0.5 ? 0.35 + 0.08 * Math.cos(v * Math.PI) : 0.35 - ((a - 0.5) / 0.28) * 0.34; return V(q.x, Math.max(gy(q.x, q.z), y), q.z) }
  const track = (pts, closed) => new THREE.CatmullRomCurve3(pts, closed, 'centripetal').getSpacedPoints(closed ? 400 : 300)
  const TRK = {
    prom: track([[-1.2, 3.55], [-1.2, 1.1], [-1.08, 0.97], [-0.92, 0.97], [-0.8, 1.1], [-0.8, 3.55], [-0.92, 3.68], [-1.08, 3.68]].map(([x, z]) => W3(x, z)), true),
    ring: track(Array.from({ length: 28 }, (_, k) => { const a = (k / 28) * TAU; return W3(-0.3 + Math.cos(a) * 0.6, 0.2 + Math.sin(a) * 0.6) }), true),
    bridge: track([W3(0.2, 0.3), W3(0.9, 0.38), ...[-0.78, -0.62, -0.5, -0.3, -0.1, 0.1, 0.3, 0.5, 0.62, 0.78].map(deck), W3(3.4, 0.5), W3(4.4, 0.55)], false),
  }
  const pathNear = (x, z) => { let d = 9; for (const k in TRK) for (let i = 0; i < TRK[k].length; i += 4) { const q = TRK[k][i]; d = Math.min(d, Math.hypot(q.x - x, q.z - z)) } return d }
  seed(77)
  const blocked = (x, z, r) => OB.some(o => x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r)
  for (let i = 0, n = 0; i < 500 && n < 90; i++) {
    const x = rr(-7.8, 7.8), z = rr(-0.95, 2.7), h = rr(0.35, 1.0)
    if (rdist(x, z) < 0.75 || streetMask(x, z) > 0.01 || pathNear(x, z) < 0.35 || (Math.abs(x + 1) < 1 && z > -0.4 && z < 0.9) || blocked(x, z, 0.2) || (townMask(x, z) > 0.5 && rr() < 0.6)) continue
    tree(x, z, h, rr() < 0.5 ? forest : forest2), n++
  }

  // ---- the front: drifts torn from white card, big dark pines framing it, a card proscenium with a cut valance, dowels
  {
    const drift = (x0, x1, z, top, s) => { seed(s); rim(S, band(x => top + 0.35 * fbm1(x * 0.8 + s) + 0.22 * Math.sin(x * 1.7 + s), x0, x1, 0.03), snowP, coreL, 0, T(0, 0, z)) }
    drift(-8.8, -2.3, 2.95, 0.75, 3), drift(2.4, 3.35, 2.95, 0.12, 8), drift(4.75, 8.8, 2.95, 0.3, 9), drift(-8.8, -3.4, 3.35, 0.35, 12), drift(5.4, 8.8, 3.4, 0.35, 17)
    for (const [x, z, h, w] of [[-5.3, 3.22, 5.0, 2.3], [5.8, 3.18, 4.4, 2.0], [-6.8, 3.05, 3.2, 1.5], [7.0, 3.08, 2.8, 1.4], [-3.7, 3.12, 1.6, 0.8], [2.85, 3.1, 1.3, 0.7]]) rim(S, pine(h, w, 6, x), forestN, coreD, 0.035, T(x, 0, z))
    const hole = [[-5.8, 0.04], [5.8, 0.04], [5.8, 6.3]]; for (let k = 0; k <= 26; k++) { const x = 5.8 - (11.6 * k) / 26; hole.push([x, 6.45 + 0.24 * Math.abs(Math.sin((k / 26) * Math.PI * 8))]) } hole.push([-5.8, 6.3])
    S.addCard(torn([[-8.8, -0.1], [8.8, -0.1], [8.8, 8.8], [-8.8, 8.8]], { amp: 0.006, holes: [hole] }), frameM, coreD, 0.05, T(0, 0, 3.8))
  }

  // ---- paper birds: a folded body, two wings hinged along it. A little flock flies loops over the river on wires from the
  //      rig, flapping a pose a frame; three sit on the ridges with their wings folded
  const birdParts = (m) => {
    const G = new THREE.Group(), B = bag()
    B.addCard(torn([[-0.11, 0.0], [-0.05, 0.012], [0.04, 0.018], [0.075, 0.035], [0.1, 0.03], [0.125, 0.02], [0.095, 0.012], [0.07, -0.01], [-0.02, -0.022], [-0.08, -0.012], [-0.14, -0.03], [-0.13, -0.005]], { amp: 0.002, fray: 0.0008, step: 0.015 }), m, coreL, 0.008, T(0, 0, 0.004))
    B.build(G)
    const wing = s => { const w = new THREE.Group(), b2 = bag(); b2.addCard(torn([[-0.06, 0], [0.05, 0], [0.01, 0.06], [-0.04, 0.15], [-0.07, 0.12]], { amp: 0.002, fray: 0.0008, step: 0.015 }), m, coreL, 0.006, mul(Rx(s * Math.PI / 2), T(0, 0, 0.003))); b2.build(w); w.position.set(0, 0.012, 0), G.add(w); return w }
    return { G, wl: wing(-1), wr: wing(1) }
  }
  const BIRDS = []
  for (let i = 0; i < 7; i++) { const b = birdParts(i % 3 === 2 ? birdM : birdW); b.G.scale.setScalar(1.7), scene.add(b.G); BIRDS.push({ ...b, ph: i * 0.045 + 0.01 * hash(i), dy: 0.25 * (hash(i * 3) - 0.5), dr: 0.3 * (hash(i * 7) - 0.5) }) }
  const wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(BIRDS.length * 6), 3)), new THREE.LineBasicMaterial({ color: 0x6a7090, transparent: true, opacity: 0.12, depthWrite: false }))
  wires.frustumCulled = false, scene.add(wires)
  const flight = (s, b) => { const a = s * TAU; return V(2.0 + (2.9 + b.dr) * Math.sin(a), 2.6 + b.dy + 0.35 * Math.sin(3 * a + 1), 0.8 + (1.15 + b.dr * 0.5) * Math.sin(2 * a)) }
  for (const [hi, u] of [[0, 0.2], [0, -0.15], [8, 0.1]]) { const h = HS[hi], b = birdParts(birdM); b.G.applyMatrix4(h.Mh.clone().multiply(mul(T(0, h.ridge + 0.07, u), Ry(Math.PI / 2 + hash(hi + u) * 0.6)))); b.wl.rotation.x = -1.2, (b.wr.rotation.x = 1.2), scene.add(b.G) }

  // snow lying: banks shovelled along the street, lumps out in the fields, paper confetti over everything
  seed(66); for (let z = 3.7; z > 0.9; z -= 0.09) for (const xs of [-1.52, -0.48]) { const r = rr(0.05, 0.1); S.add(new THREE.SphereGeometry(r, 8, 5).scale(1.3, 0.5, 1.25), snowP, T(xs + rr(-0.05, 0.05), r * 0.18, z + rr(-0.03, 0.03))) }
  for (let i = 0, n = 0; i < 400 && n < 45; i++) { const x = rr(-7.6, 7.6), z = rr(-0.95, 2.8), r = rr(0.14, 0.34); if (blocked(x, z, r) || rdist(x, z) < 0.6 + r || streetMask(x, z) > 0.01) continue; S.add(new THREE.SphereGeometry(r, 10, 6).scale(1.4, 0.32, 1), snowP, T(x, floorH(x, z) - 0.01, z)), n++ }
  const inLead = (x, z) => { let d = 99, j = 0; RS.forEach((q, i) => { const e = Math.hypot(q.x - x, q.z - z); if (e < d) (d = e), (j = i) }); return j / 90 > 0.385 && j / 90 < 0.505 && d < 0.15 }
  for (let i = 0; i < 2600; i++) { const x = rr(-7.6, 7.6), z = rr(-1.0, 3.6); if (blocked(x, z, -0.12) || inLead(x, z)) continue; const y = Math.max(floorH(x, z), rdist(x, z) < 0.5 ? 0.03 : 0.012) + 0.007; S.add(new THREE.CircleGeometry(rr(0.01, 0.028), 7), white, mul(T(x, y, z), Rx(-Math.PI / 2))) }
  S.build(scene)

  // ---- skaters on the ice: cut figures, leaning into their strides
  const SK = []
  for (let i = 0; i < 2; i++) {
    const G = new THREE.Group(), B = bag(), c = [PM(0x5a2a3a), PM(0x27305a)][i], cut = (p, m, dz = 0) => B.addCard(torn(p, { amp: 0.002, fray: 0.0008, step: 0.015 }), m, coreL, 0.012, T(0, 0, dz))
    cut([[-0.05, 0.12], [0.05, 0.12], [0.045, 0.2], [0.02, 0.23], [-0.02, 0.23], [-0.045, 0.2]], c)
    cut([[-0.03, 0.0], [-0.012, 0.0], [-0.005, 0.12], [-0.03, 0.12]], trimM), cut([[0.012, 0.0], [0.03, 0.0], [0.03, 0.12], [0.005, 0.12]], trimM)
    cut([[-0.045, 0], [-0.0, 0], [-0.0, 0.008], [-0.045, 0.008]], PM(0xc8ccd8), 0.004), cut([[0.0, 0], [0.045, 0], [0.045, 0.008], [0.0, 0.008]], PM(0xc8ccd8), 0.004)
    cut([[-0.13, 0.19], [0.13, 0.19], [0.13, 0.205], [-0.13, 0.205]], c, 0.002), cut([[-0.045, 0.19], [0.045, 0.19], [0.045, 0.215], [-0.045, 0.215], [-0.12, 0.23], [-0.13, 0.2]], redM, 0.006)
    B.addCard(new THREE.Shape().absarc(0, 0.265, 0.038, 0, TAU), PM(0xe0c4aa), coreL, 0.012)
    cut([[-0.04, 0.285], [0.04, 0.285], [0.0, 0.35]], i ? greenM : PM(0xd8d4c8), 0.004)
    B.build(G), G.scale.setScalar(1.1), scene.add(G), SK.push(G)
  }

  // ---- paper people: cut figures on the animator's pins, turned to the lens and flipped to face the way they walk;
  //      replacement legs and an arm, a pose a frame. Promenaders up and down the street (one pulling a sled with a
  //      child on it, one with a tree on his shoulder, one with her dog), children round the tree, people over the bridge,
  //      a man digging out his door
  const skin = PM(0xe0c4aa), bootM = PM(0x1e1a1a), trou = PM(0x2a2a34), coatP = [0x27305a, 0x5a2a3a, 0x2a4a3e, 0x6a4a2a, 0x3a3a48, 0x7a2a22, 0x4a3a5e].map(c => PM(c)), hatP = [redM, greenM, PM(0xd8d4c8), PM(0x27305a), goldM]
  const cutTo = (B, pts, m, z = 0, th = 0.01) => B.addCard(torn(pts, { amp: 0.0015, fray: 0.0006, step: 0.012 }), m, coreL, th, T(0, 0, z))
  const limb = (pts, m, x, y, z, extra) => { const g = new THREE.Group(), b = bag(); cutTo(b, pts, m); if (extra) extra(b); b.build(g); g.position.set(x, y, z); return g }
  const cast = g => (g.traverse(c => c.isMesh && (c.castShadow = true)), scene.add(g), g)
  const person = (o = {}) => {
    const G = new THREE.Group(), body = new THREE.Group(), B = bag(), coat = coatP[o.c ?? 0], hm = hatP[o.h ?? 0]; G.add(body)
    cutTo(B, o.dress ? [[-0.062, 0.05], [0.062, 0.05], [0.042, 0.2], [0.02, 0.235], [-0.02, 0.235], [-0.042, 0.2]] : [[-0.05, 0.1], [0.05, 0.1], [0.042, 0.2], [0.02, 0.235], [-0.02, 0.235], [-0.042, 0.2]], coat)
    B.addCard(new THREE.Shape().absarc(0.006, 0.268, 0.033, 0, TAU), skin, coreL, 0.01)
    cutTo(B, [[-0.034, 0.204], [0.034, 0.204], [0.034, 0.226], [-0.034, 0.226], [-0.09, 0.214], [-0.095, 0.188]], hatP[((o.h ?? 0) + 1) % 5], 0.004)
    const hat = o.hat ?? 'beanie'
    if (hat === 'beanie') cutTo(B, [[-0.034, 0.282], [0.04, 0.282], [0.036, 0.305], [0.005, 0.322], [-0.028, 0.308]], hm, 0.005), B.addCard(new THREE.Shape().absarc(0.004, 0.33, 0.011, 0, TAU), white, coreL, 0.008, T(0, 0, 0.006))
    if (hat === 'top') cutTo(B, [[-0.045, 0.285], [0.055, 0.285], [0.055, 0.293], [0.03, 0.293], [0.03, 0.345], [-0.02, 0.345], [-0.02, 0.293], [-0.045, 0.293]], trimM, 0.005)
    if (hat === 'hood') cutTo(B, [[-0.042, 0.235], [0.03, 0.245], [0.046, 0.285], [0.02, 0.312], [-0.022, 0.312], [-0.048, 0.28]], coat, -0.004)
    if (o.carry === 'sack') cutTo(B, [[-0.105, 0.14], [-0.038, 0.135], [-0.03, 0.225], [-0.062, 0.255], [-0.1, 0.232]], PM(0x8a7a5a), -0.006)
    if (o.carry === 'tree') B.addCard(torn(pine(0.34, 0.15, 4, 7), { amp: 0.002, fray: 0.001, step: 0.015 }), forest, coreD, 0.008, mul(T(0.01, 0.215, 0.012), Rz(1.3)))
    B.build(body)
    const legs = [0, 1].map(k => limb([[-0.014, -0.1], [0.014, -0.1], [0.014, 0.0], [-0.014, 0.0]], trou, 0, 0.105, k ? -0.005 : 0.005, b => cutTo(b, [[-0.016, -0.108], [0.034, -0.108], [0.034, -0.093], [-0.016, -0.09]], bootM, 0.001)))
    legs.forEach(l => G.add(l))
    const arm = limb([[-0.012, -0.095], [0.012, -0.095], [0.012, 0.0], [-0.012, 0.0]], coat, 0, 0.212, 0.009, b => {
      b.addCard(new THREE.Shape().absarc(0, -0.1, 0.013, 0, TAU), o.mit ?? redM, coreL, 0.008, T(0, 0, 0.001))
      if (o.carry === 'basket') cutTo(b, [[-0.032, -0.165], [0.032, -0.165], [0.038, -0.118], [-0.038, -0.118]], PM(0x8a6a3a), 0.003), cutTo(b, [[-0.03, -0.118], [0.03, -0.118], [0.02, -0.1], [-0.02, -0.1]], white, 0.004)
      if (o.carry === 'shovel') cutTo(b, [[-0.006, -0.1], [0.006, -0.1], [0.006, 0.12], [-0.006, 0.12]], woodM, -0.002), cutTo(b, [[-0.03, -0.17], [0.03, -0.17], [0.026, -0.1], [-0.026, -0.1]], PM(0x6a7080), -0.002)
    })
    body.add(arm)
    G.scale.setScalar((o.kid ? 0.72 : 1) * 1.15)
    return { G: cast(G), body, legs, arm }
  }
  const dog = () => {
    const G = new THREE.Group(), B = bag(), m = PM(0x6a4a30)
    cutTo(B, [[-0.07, 0.06], [0.05, 0.06], [0.07, 0.075], [0.06, 0.1], [-0.06, 0.1], [-0.08, 0.085]], m), cutTo(B, [[0.04, 0.085], [0.075, 0.09], [0.1, 0.1], [0.095, 0.12], [0.07, 0.13], [0.05, 0.12]], m, 0.002)
    cutTo(B, [[0.058, 0.12], [0.068, 0.145], [0.076, 0.122]], PM(0x3a2a1c), 0.004), cutTo(B, [[-0.078, 0.09], [-0.11, 0.13], [-0.1, 0.136], [-0.07, 0.098]], m, -0.002), cutTo(B, [[0.052, 0.095], [0.068, 0.095], [0.068, 0.106], [0.052, 0.106]], redM, 0.005)
    B.build(G)
    const legs = [[0.045, 0.004], [-0.055, -0.004]].map(([x, z]) => limb([[-0.009, -0.065], [0.009, -0.065], [0.009, 0], [-0.009, 0]], m, x, 0.068, z))
    legs.forEach(l => G.add(l)), G.scale.setScalar(1.1)
    return { G: cast(G), body: G, legs, dog: true }
  }
  const towSled = () => {
    const G = new THREE.Group(), B = bag()
    cutTo(B, [[-0.12, 0], [0.1, 0], [0.13, 0.03], [0.11, 0.035], [0.09, 0.012], [-0.1, 0.012], [-0.1, 0.04], [-0.125, 0.04]], PM(0x8a3424))
    cutTo(B, [[-0.06, 0.035], [0.03, 0.035], [0.035, 0.08], [0.0, 0.12], [-0.04, 0.12], [-0.06, 0.07]], coatP[5], 0.004)
    B.addCard(new THREE.Shape().absarc(-0.015, 0.145, 0.026, 0, TAU), skin, coreL, 0.008, T(0, 0, 0.004)), cutTo(B, [[-0.04, 0.16], [0.015, 0.16], [-0.012, 0.2]], greenM, 0.008)
    B.build(G), G.scale.setScalar(1.15)
    return { G: cast(G) }
  }
  const WALK = [], add = (w, tr, c, off, o = {}) => (WALK.push({ w, tr: TRK[tr], c, off, ...o }), w)
  add(person({ c: 0, h: 0 }), 'prom', 1, 0)
  add(person({ c: 1, h: 3, hat: 'hood', carry: 'tree' }), 'prom', 1, 0.16)
  const puller = add(person({ c: 2, hat: 'top', mit: greenM }), 'prom', 1, 0.33); add(towSled(), 'prom', 1, 0.33 - 0.036)
  add(person({ c: 4, h: 2, dress: true }), 'prom', 1, 0.5), add(dog(), 'prom', 1, 0.5 - 0.024, { run: true })
  add(person({ c: 3, h: 1 }), 'prom', 1, 0.535)
  add(person({ c: 6, hat: 'top', carry: 'sack' }), 'prom', 1, 0.71), add(person({ c: 5, h: 4, kid: true }), 'prom', 1, 0.735, { run: true })
  add(person({ c: 0, h: 2, hat: 'hood', dress: true, carry: 'basket' }), 'prom', 1, 0.88)
  add(person({ c: 2, h: 0, kid: true }), 'ring', 2, 0, { run: true }), add(person({ c: 6, h: 1, kid: true, hat: 'hood' }), 'ring', 2, 0.5, { run: true }), add(person({ c: 5, h: 2, kid: true, dress: true }), 'ring', 2, 0.27, { run: true })
  add(person({ c: 4, h: 3, carry: 'sack' }), 'bridge', 1, 0, { pp: true }), add(person({ c: 1, h: 4, dress: true, carry: 'basket' }), 'bridge', 1, 0.42, { pp: true })
  const rope = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0x2a2420 })); rope.frustumCulled = false, scene.add(rope)
  // the man digging out his door: a dig, a lift, a throw (a burst of paper snow), back
  const digger = person({ c: 3, h: 3, hat: 'top', carry: 'shovel' }); digger.G.position.set(-3.85, gy(-3.85, 2.47), 2.47)
  const throwG = new THREE.Group(); digger.G.add(throwG); for (let k = 0; k < 7; k++) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.012 + 0.008 * hash(k), 7), white); throwG.add(m) }
  const DIG = [[0, -0.2], [0.2, -0.7], [0.35, -1.0], [0.3, -0.9], [0.1, -0.3], [-0.12, 0.5], [-0.08, 0.4], [0, 0]]
  // ---- paper ducks in the open lead below the bridge: a hen with her ducklings in a line, a drake on his own, two more stood
  //      on the ice at its edge, dabbling. Cut in profile, turned to the lens like the people; rings spread round the swimmers
  const onRiv = (u, o) => { const q = RC.getPoint(u), tn = RC.getTangent(u); return V(q.x - tn.z * o, 0, q.z + tn.x * o) }
  const duck = (o = {}) => {
    const G = new THREE.Group(), body = new THREE.Group(), B = bag(); G.add(body)
    const [bc, hc, wc, bl] = o.kind === 'drake' ? [0xb4b0a4, 0x2a6a44, 0x7e786c, 0xe0bc40] : o.kind === 'chick' ? [0xd8bc60, 0xe4c870, 0xa88a44, 0x5a4a28] : [0xa07a54, 0x8a6a44, 0x7a5a3a, 0xd08038]
    cutTo(B, [[-0.088, 0.05], [-0.07, 0.03], [-0.045, 0.004], [0.03, 0.0], [0.055, 0.02], [0.062, 0.042], [0.045, 0.056], [-0.02, 0.062], [-0.06, 0.058]], PM(bc), 0, 0.008)
    cutTo(B, [[0.03, 0.045], [0.046, 0.07], [0.04, 0.09], [0.055, 0.106], [0.075, 0.105], [0.086, 0.094], [0.08, 0.08], [0.066, 0.068], [0.062, 0.045]], PM(hc), 0.003, 0.008)
    cutTo(B, [[0.08, 0.091], [0.112, 0.086], [0.113, 0.08], [0.082, 0.079]], PM(bl), 0.004, 0.006)
    cutTo(B, [[-0.062, 0.046], [-0.02, 0.057], [0.032, 0.048], [0.012, 0.026], [-0.042, 0.03]], PM(wc), 0.006, 0.006)
    if (o.kind !== 'chick') cutTo(B, [[-0.02, 0.036], [0.012, 0.038], [0.008, 0.046], [-0.018, 0.045]], PM(0x2c3e86), 0.01, 0.003)
    if (o.kind === 'drake') cutTo(B, [[0.038, 0.058], [0.064, 0.056], [0.066, 0.064], [0.04, 0.067]], white, 0.008, 0.004), cutTo(B, [[0.03, 0.002], [0.055, 0.02], [0.062, 0.044], [0.034, 0.05], [0.022, 0.022]], PM(0x5a3424), 0.007, 0.003), cutTo(B, [[-0.088, 0.05], [-0.1, 0.066], [-0.092, 0.07], [-0.074, 0.056]], trimM, 0.002, 0.004)
    B.addCard(new THREE.Shape().absarc(0.068, 0.095, 0.0045, 0, TAU), trimM, coreL, 0.003, T(0, 0, 0.012))
    if (o.stand) cutTo(B, [[0.0, -0.035], [0.008, -0.035], [0.008, 0.004], [0.0, 0.004]], PM(0xd07a2a), -0.002, 0.004), cutTo(B, [[-0.004, -0.035], [0.022, -0.035], [0.022, -0.03], [-0.004, -0.03]], PM(0xd07a2a), -0.002, 0.004)
    B.build(body), G.scale.setScalar((o.kind === 'chick' ? 0.48 : 1) * 0.9), cast(G)
    return { G, body }
  }
  const DK = [{ w: duck({ kind: 'hen' }), lag: 0 }, ...[1, 2, 3, 4].map(k => ({ w: duck({ kind: 'chick' }), lag: 0.05 + k * 0.055, wob: k })), { w: duck({ kind: 'drake' }), drake: true }]
  const DS = [[0.385, 0.2, 0.0], [0.41, 0.24, 1]].map(([u, o, k]) => { const w = duck({ kind: k ? 'drake' : 'hen', stand: true }), q = onRiv(u, o); w.G.position.set(q.x, 0.05, q.z); return { w, k } })
  const ripple = new THREE.InstancedMesh(new THREE.RingGeometry(0.86, 1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8a96b4, transparent: true, opacity: 0.3, depthWrite: false }), DK.length); ripple.frustumCulled = false, scene.add(ripple)
  // click near them and they scatter: a burst away from the click, flapping, half off the water; then they paddle back
  const SCARE = { t: -99, x: 0, z: 0 }, scareK = a => a < 0 || a > 6 ? { d: 0, hop: 0, flap: false } : { d: a < 0.7 ? 0.5 * Math.sin((a / 0.7) * Math.PI / 2) : 0.5 * (1 - smooth((a - 0.7) / 5)), hop: a < 0.9 ? 0.12 * Math.sin((a / 0.9) * Math.PI) : 0, flap: a < 1.3, out: a < 0.7 }
  const flee = (q, i, a, k, nx) => { const dx = q.x - SCARE.x, dz = q.z - SCARE.z, l = Math.hypot(dx, dz) || 1, j = 0.7 + 0.6 * hash(i * 7.3); q.x += (dx / l) * k.d * j, (q.z += (dz / l) * k.d * j); if (k.d > 0.02) nx.set(q.x + (dx / l) * (k.out ? 0.01 : -0.01), 0, q.z + (dz / l) * (k.out ? 0.01 : -0.01)); return k.hop * j }
  DS.forEach(d => (d.home = d.w.G.position.clone()))
  let nowT = 0
  const duckAt = s => { s = ((s % 1) + 1) % 1; const back = s >= 0.5, v = back ? 2 - 2 * s : 2 * s; return { u: 0.4 + 0.065 * v, back } }
  // ---- smoke: torn tissue puffs, one instanced mesh, each chimney's wisp replaced frame by frame
  const NP = 8, smoke = new THREE.InstancedMesh(new THREE.ShapeGeometry(torn(Array.from({ length: 11 }, (_, i) => [Math.cos((i / 11) * TAU), Math.sin((i / 11) * TAU) * 0.75]), { amp: 0.16, fray: 0.05, step: 0.15 })), new THREE.MeshBasicMaterial({ color: 0x46506c, map: fibre(), transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }), CHIM.length * NP)
  smoke.frustumCulled = false, scene.add(smoke)

  // ---- snow: paper dots on threads, kept clear of roofs, trees, the street and the birds' loop
  const ROWS = [-2.45, -1.62, -1.37, -0.8, 0.1, 0.9, 1.6, 2.35, 3.58]
  const topAt = (x, z) => { let h = 0; for (const o of OB) if (x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1) h = Math.max(h, o.h); return h }
  seed(123); const TL = []
  for (let i = 0; TL.length < 1100 && i < 12000; i++) {
    const row = i % ROWS.length, z = ROWS[row], x = rr(-6.9, 6.9)
    let lo = z < -2 ? slope(x) + 0.15 : z < -1.1 ? s3(x) + 0.1 : z > 3 ? 0.9 : 0.55 + topAt(x, z)
    if (Math.abs(x + 1.0) < 0.95 && z > 0) lo = Math.max(lo, 1.85)
    if (z > -1 && z < 2.2 && x > -1.4 && x < 5.4) lo = Math.max(lo, 3.4)
    if (lo > 6.9) continue
    const y = rr(lo, 7.3), L = 7.56 - y
    TL.push({ x, y: 7.56, z, L, r: rr(0.022, 0.065), A: Math.min(0.05, 0.08 / L) })
  }
  const TH = threads(scene, TL, PM(0xf8f8f6, { side: THREE.DoubleSide, bump: 0.5, x: { emissive: 0x3a4258 } }))
  // the rig's dowels (lifted out for the overhead shot)
  TH.dots.castShadow = false
  const RIG = new THREE.Group(); scene.add(RIG); { const D = bag(); for (const z of ROWS) D.add(new THREE.CylinderGeometry(0.03, 0.03, 17, 10).rotateZ(Math.PI / 2), dowelM, T(0, 7.6, z)); D.build(RIG) }
  // falling snow: paper dots let down a frame at a time, tumbling; each lands (on a roof, the street, the fields) and is
  // let down again from the top, a whole number of times a loop. Kept off the planes of the layers and the front cards
  const NF = 2600, FL = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 10), PM(0xf4f4f2, { side: THREE.DoubleSide, bump: 0.4, x: { emissive: 0x4a5470 } }), NF), FD = []
  FL.frustumCulled = false, scene.add(FL)
  const LZ = [...layers.map(g => g.position.z), 2.95, 3.05, 3.08, 3.1, 3.12, 3.18, 3.22, 3.35, 3.4, 3.8]
  seed(321); for (let i = 0; i < NF; i++) { let z; do z = rr(-3.3, 3.72); while (LZ.some(l => Math.abs(l - z) < 0.1)); const x = rr(-7.5, 7.5), land = z > -1.05 && z < 2.9 ? Math.max(floorH(x, z), topAt(x, z) - 0.55, 0) : 0; FD.push({ x, z, land, k: 2 + Math.floor(rr(4)), off: rr(), r: rr(0.016, 0.048), ph: rr(TAU), sp: 1 + Math.floor(rr(4)) }) }
  const E = new THREE.Euler()

  // ---- the camera: slide past the front, in through the gap, down the street at snow level, out, up, over, back
  const cam = rig([
    { p: [-3.0, 3.2, 15.5], l: [-3.0, 2.9, 0], w: 1.0, hold: 0.15 },
    { p: [3.0, 3.3, 15.5], l: [3.0, 2.9, 0], w: 1.0 },
    { p: [5.0, 1.5, 7.0], l: [3.2, 0.4, 1.8], w: 0.9 },                // down to the river
    { p: [3.5, 0.95, 2.8], l: [2.4, 0.25, 0.7], w: 1.2, hold: 0.45 },  // the bridge, the ducks under it
    { p: [3.9, 1.4, 6.2], l: [1.6, 0.6, 0.9], w: 0.9 },
    { p: [-0.9, 1.0, 8.0], l: [-1.0, 0.8, 0], w: 0.8 },
    { p: [-0.95, 0.55, 4.7], l: [-1.1, 0.8, -0.5], w: 0.9, hold: 0.2 },
    { p: [-1.05, 0.55, 3.1], l: [-0.75, 1.55, -0.6], w: 1.0, hold: 0.35 },
    { p: [0.4, 4.6, 10.0], l: [0, 2.0, -0.5], w: 0.8 },
    { p: [0.2, 17.5, 4.2], l: [0, 0, -0.3], w: 1.3, hold: 0.35 },
    { p: [-2.4, 7.5, 15.5], l: [-2.4, 2.5, 0], w: 0.9 },
  ], { mouse: 0.55, follow: 0.2 })
  const keepOut = () => {   // never under the snow, never inside a house
    const c = camera.position
    if (c.z < 3.8 && c.z > -1.1 && Math.abs(c.x) < 8) { let lo = floorH(c.x, c.z) + 0.4; for (const o of OB) if (c.x > o.x0 && c.x < o.x1 && c.z > o.z0 && c.z < o.z1) lo = Math.max(lo, o.h); if (c.y < lo) c.y = lo }
  }
  const bok = dof(composer, scene, camera, { aperture: 0.0045, maxblur: 0.009 })

  // ---- input
  const ray = new THREE.Raycaster(), panes = WIN.map(w => w.t), WATER = new THREE.Plane(V(0, 1, 0), -0.02)
  ray.params.Line.threshold = 0.02
  renderer.domElement.addEventListener('pointerdown', () => {
    if (!pointer.active) return
    ray.setFromCamera(pointer, camera)
    const hit = ray.intersectObjects(panes)[0]
    if (hit) return void (WIN[panes.indexOf(hit.object)].dim = 1)
    if (ray.intersectObject(TG, true).length) return void (TREE.spin += TAU)
    const gp = ray.ray.intersectPlane(WATER, V())
    if (gp && [...DK, ...DS].some(d => Math.hypot(d.w.G.position.x - gp.x, d.w.G.position.z - gp.z) < 0.45)) return void Object.assign(SCARE, { t: nowT, x: gp.x, z: gp.z })
    TH.puff(ray.ray.at(Math.min(6, camera.position.distanceTo(V(0, 2, 0)) * 0.5), V()), ray.ray.direction, 2.2)
  })

  const Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), Qz = new THREE.Quaternion(), Z = V(0, 0, 1), P = V(), Sc = V(), FLAP = [0.95, 0.45, -0.35, -0.6, 0.1, 0.6]
  let lastF = -1
  const CP = V(), CQ = new THREE.Quaternion(), Cc = new THREE.Color(), T0 = new Date()
  return t => {
    const ts = stop(t), p = (ts / LOOP) % 1, fi = frameOf(t, LOOP), p2 = (p * 2) % 1; nowT = ts
    // stop-motion: between frames nothing moves, so nothing is drawn (the stage keeps the last picture)
    if (fi === lastF && !REC) { camera.position.copy(CP), camera.quaternion.copy(CQ), camera.updateMatrixWorld(); return false }   // (the matrix too: clicks are cast from it)
    const r = cam(camera, p); keepOut(); camera.lookAt(r.look); RIG.visible = TH.lines.visible = camera.position.y < 9
    bok.uniforms.focus.value = camera.position.distanceTo(r.look)
    for (const g of layers) { const { f, id } = g.userData; g.position.x = r.pos.x * f + (hash(fi * 7 + id * 131) - 0.5) * 0.012; g.position.y = (hash(fi * 3 + id * 71) - 0.5) * 0.006; g.rotation.z = (hash(fi * 5 + id * 37) - 0.5) * 0.0016 }
    TH.update(p2, fi)
    const q = (p2 - 0.02) / 0.26; sled.visible = q > 0 && q < 1
    if (sled.visible) { const x = 8.4 - 12 * Math.pow(q, 1.7), e = 0.02; sled.position.x = x, (sled.position.y = slope(x) - 0.01), (sled.rotation.z = Math.atan2(slope(x + e) - slope(x - e), 2 * e)) }
    if (fi !== lastF) {
      lastF = fi
      CHIM.forEach((c, ci) => { for (let k = 0; k < NP; k++) {
        const u = (p2 * 10 + k / NP + hash(ci * 5.1)) % 1, wob = Math.sin(u * 7 + ci) * 0.06
        P.set(c.x - 0.55 * u ** 1.4 + wob, c.y + 1.5 * u, c.z + 0.05 * Math.sin(u * 5 + ci)), Sc.setScalar((0.04 + 0.2 * u) * smooth((1 - u) / 0.3) * smooth(u / 0.08))
        Q.copy(camera.quaternion).multiply(Qz.setFromAxisAngle(Z, u * 2 + k * 1.3 + ci)), smoke.setMatrixAt(ci * NP + k, Mx.compose(P, Q, Sc))
      } })
      smoke.instanceMatrix.needsUpdate = true
      const fa = FL.instanceMatrix.array; FD.forEach((f, i) => { const u = (p2 * f.k + f.off) % 1; setRot(fa, i * 16, f.ph + TAU * p2 * f.sp * 3, f.ph * 2 + TAU * p2 * f.sp * 5, f.r, f.x + 0.12 * Math.sin(TAU * p2 * f.k * 3 + f.ph), 7.5 - (7.5 - f.land) * u, f.z + 0.035 * Math.sin(TAU * p2 * f.k * 2 + f.ph)) })
      FL.instanceMatrix.needsUpdate = true
      // the birds: twice round the loop each pass, a wing pose a frame, banking into the turns
      const wp = wires.geometry.attributes.position
      BIRDS.forEach((b, i) => {
        const s = p2 * 2 + b.ph, a = flight(s, b), n = flight(s + 0.004, b), d = n.sub(a), yaw = Math.atan2(-d.z, d.x), n2 = flight(s + 0.012, b).sub(flight(s + 0.008, b)), turn = Math.atan2(-n2.z, n2.x) - yaw
        b.G.position.copy(a), b.G.rotation.set(Math.max(-0.6, Math.min(0.6, -Math.atan2(Math.sin(turn), Math.cos(turn)) * 25)), yaw, Math.atan2(d.y, Math.hypot(d.x, d.z)), 'YXZ')
        const f = FLAP[(fi + i * 2) % FLAP.length]; b.wl.rotation.x = -f, (b.wr.rotation.x = f)
        wp.setXYZ(i * 2, a.x, a.y + 0.02, a.z), wp.setXYZ(i * 2 + 1, a.x, 7.6, a.z)
      })
      wp.needsUpdate = true
      // the skaters: out and back along the wide reach below the bridge, a stride a few frames
      SK.forEach((g, i) => {
        const u = 0.215 + 0.06 * Math.sin(TAU * (p2 * 2 + i * 0.37)), du = Math.cos(TAU * (p2 * 2 + i * 0.37)), pt = RC.getPoint(u), tn = RC.getTangent(u), o = (i ? -0.1 : 0.12) * rw(u)
        g.position.set(pt.x - tn.z * o, 0.016, pt.z + tn.x * o), (g.rotation.y = Math.atan2(tn.x, tn.z) + (du > 0 ? 0 : Math.PI) - Math.PI / 2)
        g.rotation.z = (Math.floor(fi / 3 + i) % 2 ? 0.12 : -0.12) * (du > 0 ? 1 : -1)
      })
      // the paper people
      const cp = camera.position
      WALK.forEach((k, i) => {
        let s = p2 * k.c + k.off, back = false
        s = ((s % 1) + 1) % 1; if (k.pp) { back = s >= 0.5; s = back ? 2 - 2 * s : 2 * s }
        const tr = k.tr, at = u => { const f = Math.min(0.99999, Math.max(0, u)) * (tr.length - 1), j = Math.floor(f); return tr[j].clone().lerp(tr[j + 1], f - j) }
        const a = at(s), b = at(k.pp ? s + (back ? -0.004 : 0.004) : (s + 0.004) % 1), g = k.w.G, yaw = Math.atan2(cp.x - a.x, cp.z - a.z)
        g.position.copy(a), (g.rotation.y = yaw), (g.visible = a.distanceTo(cp) > 0.5)   // never right in the lens
        const right = Math.cos(yaw) * (b.x - a.x) - Math.sin(yaw) * (b.z - a.z); g.scale.x = (right >= 0 ? 1 : -1) * Math.abs(g.scale.y)
        g.rotation.z = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)) * 0.5 * Math.sign(g.scale.x)
        if (k.w.legs) { const ph = (fi + i) % 4, sw = [0.38, 0, -0.38, 0][ph] * (k.run ? 1.45 : 1); k.w.legs[0].rotation.z = sw, (k.w.legs[1].rotation.z = -sw); if (k.w.arm) k.w.arm.rotation.z = -sw * 0.8; if (!k.w.dog) k.w.body.position.y = [0, 0.006, 0, 0.006][ph] * (k.run ? 2 : 1) }
      })
      { const rp = rope.geometry.attributes.position, sl = WALK.find(k => k.w.G && !k.w.legs).w.G, pu = puller.G; rp.setXYZ(0, sl.position.x, sl.position.y + 0.04, sl.position.z), rp.setXYZ(1, pu.position.x, pu.position.y + 0.11, pu.position.z), (rp.needsUpdate = true) }
      { const g = digger.G, ph = fi % 8, [tilt, arm] = DIG[ph]; g.rotation.y = Math.atan2(cp.x - g.position.x, cp.z - g.position.z); digger.body.rotation.z = -tilt, (digger.arm.rotation.z = arm); throwG.children.forEach((m, k) => { m.visible = ph >= 5 && ph <= 6; const u = (ph - 4) / 3 + k * 0.05; m.position.set(0.12 + u * 0.25 + k * 0.012, 0.18 + 0.2 * Math.sin(u * 2.4) - k * 0.008, 0.01) }) }
      // the ducks: the hen up and down the lead with her ducklings strung out behind, the drake circling, the two on the ice dabbling
      const sw = p2 * 2, Mr = Mx
      DK.forEach((d, i) => {
        let q, nx
        if (d.drake) { const a = TAU * p2 * 3; q = onRiv(0.478 + 0.01 * Math.sin(a), 0.055 + 0.04 * Math.cos(a)), (nx = onRiv(0.478 + 0.01 * Math.sin(a + 0.05), 0.055 + 0.04 * Math.cos(a + 0.05))) }
        else { const A = duckAt(sw - d.lag), B = duckAt(sw - d.lag + 0.004), o = -0.035 + (d.wob ? 0.012 * Math.sin(fi * 0.7 + d.wob * 2) : 0); q = onRiv(A.u, o), (nx = onRiv(B.u, o)) }
        const sk = scareK(nowT - SCARE.t), hop = sk.d > 0 ? flee(q, i, nowT - SCARE.t, sk, nx) * (d.wob ? 0.5 : 1) : 0
        const g = d.w.G, yaw = Math.atan2(cp.x - q.x, cp.z - q.z), right = Math.cos(yaw) * (nx.x - q.x) - Math.sin(yaw) * (nx.z - q.z)
        g.position.set(q.x, 0.008 + hop + (hash(fi * 3 + i) - 0.5) * 0.004, q.z), (g.rotation.y = yaw), (g.scale.x = (right >= 0 ? 1 : -1) * Math.abs(g.scale.y))
        d.w.body.rotation.z = sk.flap ? ((fi + i) % 2 ? 0.45 : -0.2) : !d.drake && !d.wob && (fi % 40) > 33 ? -0.9 : 0   // flapping; else the hen up-ends now and then
        const rr2 = (0.05 + 0.05 * ((fi + i * 3) % 6) / 6) * (d.wob ? 0.6 : 1) * (1 + (sk.flap ? 1.6 : 0)); ripple.setMatrixAt(i, Mr.compose(P.set(q.x, 0.017, q.z), Q.identity(), Sc.setScalar(rr2)))
      })
      ripple.instanceMatrix.needsUpdate = true
      DS.forEach((d, i) => {
        const g = d.w.G, ph = Math.floor(fi / 5 + i * 3) % 6, sk = scareK(nowT - SCARE.t), q = d.home.clone(), nx = V(), hop = sk.d > 0 ? flee(q, 9 + i, nowT - SCARE.t, sk, nx) * 1.3 : 0
        g.position.set(q.x, d.home.y + hop, q.z), (g.rotation.y = Math.atan2(cp.x - q.x, cp.z - q.z))
        if (sk.d > 0.02) { const yaw = g.rotation.y, right = Math.cos(yaw) * (nx.x - q.x) - Math.sin(yaw) * (nx.z - q.z); g.scale.x = (right >= 0 ? 1 : -1) * Math.abs(g.scale.y) } else g.scale.x = (ph < 3 ? 1 : -1) * Math.abs(g.scale.y)
        d.w.body.rotation.z = sk.flap ? ((fi + i) % 2 ? 0.5 : -0.25) : ph % 3 === 1 ? -0.55 : 0
      })
      // the stars: a slow turn on the thread, a twinkle a frame
      STAR.list.forEach((s, i) => {
        const tw = hash(fi * 7 + i * 13), k = 2.8 + 1.0 * tw + ((fi + i * 11) % 47 === 0 ? 2 : 0)
        Q.setFromEuler(E.set(0, 0.45 * Math.sin(TAU * p2 * 2 + s.ph), 0.08 * Math.sin(TAU * p2 * 3 + s.ph * 2)))
        STAR.core.setMatrixAt(i, Mx.compose(P.set(s.x, s.y, s.z), Q, Sc.setScalar(s.r))), STAR.core.setColorAt(i, Cc.copy(s.c).multiplyScalar(k))
        STAR.halo.setMatrixAt(i, Mx.compose(P.set(s.x, s.y, s.z - 0.01), Q.identity(), Sc.setScalar(s.r * (1.9 + 0.4 * tw)))), STAR.halo.setColorAt(i, Cc.copy(s.c).multiplyScalar(0.6 + 0.5 * tw))
      })
      STAR.core.instanceMatrix.needsUpdate = STAR.halo.instanceMatrix.needsUpdate = STAR.core.instanceColor.needsUpdate = STAR.halo.instanceColor.needsUpdate = true
      // the tree, turning on its pivot after a click, easing to a stop
      TREE.ang += (TREE.spin - TREE.ang) * 0.12, (TG.rotation.y = TREE.ang)
      // the clock: the real time, live
      { const D = REC ? T0 : new Date(), hh = (D.getHours() % 12) + D.getMinutes() / 60, mm = D.getMinutes() + D.getSeconds() / 60; CLK.h.rotation.z = -TAU * hh / 12, (CLK.m.rotation.z = -TAU * mm / 60) }
      // the tree's bulbs: most lit, a chase stepping every third frame
      { const st = Math.floor(fi / 3); BULB.list.forEach((b, i) => { const on = (i + st) % 4 !== 0, k = on ? 2.2 + 0.4 * hash(i + st * 7) : 0.35; BULB.setColorAt(i, Cc.setHex(b.c).multiplyScalar(k)) }); BULB.instanceColor.needsUpdate = true }
      WIN.forEach((w, i) => { w.dim = Math.max(0, w.dim - 1 / 12 / 3.5); const fl = w.base * (0.92 + 0.08 * hash(fi * 13 + i)) * (1 - 0.8 * smooth(Math.min(1, w.dim * 3))); w.tm.color.setHex(0xffa040).multiplyScalar(1.7 * fl), (w.L.intensity = 0.22 * fl) })
      for (const c of LAMP) c.L.intensity = c.k * c.ws.reduce((a, w) => a + w.L.intensity, 0)
    }
    CP.copy(camera.position), CQ.copy(camera.quaternion)
  }
}, { loop: LOOP, eye: [0, 3, 15], fog: 0.006, bloom: 0.6, poster: 0.1, parallax: 0, dpr: 1.5 })
