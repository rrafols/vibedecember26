import { go, THREE, C, U, R, TAU, pointer, REC } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { V, sm, rig, parts, stamens, layout, tubeGeo, solidMat, snowRidgeGeo, snowMat, icicles, snowfall, glows, moonDisc, NL } from './kit.js'

// mume: the winter plum, first to flower while the snow still lies. An old tree reaching in from the dark: a gnarled trunk,
// its bark split into plates and patched with lichen, limbs forking into crooked branches and the long straight whips of last
// summer's growth; snow lying along every limb, icicles under them. Buds all along the whips, red and tight; some breaking,
// some half open; and blossoms: single and double, white flushed pink and deep crimson, five round notched petals round a
// burst of sixty stamens, the calyx folded back behind. Ten of them hold the light. Petals let go now and then and drift
// down through the snow; a few have come to rest on the snow along the branches. Another tree stands far back in the fog.
// Hover a blossom: it opens wider and its light swells.
const LOOP = 20, EYE = [0.2, -0.95, 5.2]
go('mume', ({ scene, camera }) => {
  const { S, LP, LI } = rig(scene, { moonI: 0.28, amb: 0.17, moon: V(0.5, 0.75, 0.3), soft: 0.02 })
  scene.add(snowfall(S, { n: 2400, box: [3.8, 4.6, 2.6], y0: -2.4, loop: LOOP }), glows(S, { size: 0.22 }), moonDisc(V(-12, 17, -38), 0.9))

  // ---- the tree: limbs grown recursively, each a wandering curve; whips (the last order) long and nearly straight
  const tree = (p0, dir, len, r0, maxD, sc = 1) => {
    const L = []
    const grow = (p0, dir, len, r0, d) => {
      const n = Math.max(4, Math.round(len / 0.2)), pts = [p0.clone()], dv = dir.clone().normalize(), p = p0.clone(), jit = d === maxD ? 0.06 : d === 0 ? 0.16 : 0.3 - 0.05 * d
      for (let i = 0; i < n; i++) { dv.add(V(R(-jit, jit), R(-jit, jit) + (d === maxD ? 0.04 : d === 0 ? -0.01 : 0.03), R(-jit, jit) * 0.4)).normalize(); p.addScaledVector(dv, len / n); pts.push(p.clone()) }
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4), rf = t => r0 * (1 - 0.6 * t)
      L.push({ curve, r: rf, d, len })
      if (d < maxD) {
        const nk = [3, 3, 4][d] ?? 4
        for (let k = 0; k < nk; k++) {
          const t = d === maxD - 1 ? R(0.15, 0.95) : R(0.35, 0.9), q = curve.getPointAt(t), tg = curve.getTangentAt(t)
          const side = V(R(-0.35, 1), R(-0.1, 1), R(-0.5, 0.15)).normalize(), nd = tg.clone().multiplyScalar(d === maxD - 1 ? 0.25 : 0.6).add(side).normalize()
          grow(q, nd, len * (d === maxD - 1 ? R(0.45, 0.75) : R(0.4, 0.6)), rf(t) * 0.55, d + 1)
        }
      }
    }
    if (Array.isArray(p0)) p0.forEach(([pts, r0, len]) => {                   // designed main limbs, the rest grown off them
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4), rf = t => r0 * (1 - 0.55 * t); L.push({ curve, r: rf, d: 0, len })
      for (let k = 0; k < Math.round(len * 1.1); k++) { const t = R(0.25, 0.97), q = curve.getPointAt(t), tg = curve.getTangentAt(t); grow(q, tg.clone().multiplyScalar(0.6).add(V(R(-0.35, 1), R(-0.1, 1), R(-0.5, 0.15)).normalize()).normalize(), R(0.9, 1.5), rf(t) * 0.5, 1) }
    })
    else grow(p0, dir, len * sc, r0 * sc, 0)
    return L
  }
  const limbs = tree([
    // seen from a little below: the old limb comes in low from the left, zigzags up across the frame and out to the right;
    // a younger one forks off it and climbs into the sky. Snow lies on their tops, a bright rim against the dark
    [[V(-4.4, -1.95, -0.2), V(-3.2, -1.55, -0.5), V(-2, -1.4, -0.8), V(-0.9, -0.85, -1), V(0.1, -0.75, -1.1), V(1.2, -0.15, -1.2), V(2.3, 0.15, -1.3), V(3.6, 0.85, -1.6)], 0.3, 8.5],
    [[V(-0.9, -0.85, -1), V(-0.6, 0.05, -1.1), V(-0.9, 0.85, -1.2), V(-0.5, 1.65, -1.3), V(-0.25, 2.4, -1.45)], 0.15, 3.4],
  ], null, 0, 0, 3)
  const B = new THREE.Group(); scene.add(B)
  const BARK = [{ c0: '#6a5444', c1: '#7a6250', bs: [26, 7], lichen: 0.7, moss: 0.5 }, { c0: '#6e5646', c1: '#7c624e', bs: [18, 5], lichen: 0.5, moss: 0.3 }, { c0: '#76584a', c1: '#86664e', bs: [12, 4], lichen: 0.35, moss: 0 }, { c0: '#6a4a3a', c1: '#6a7a40', bs: [10, 3], lichen: 0.1, moss: 0 }]
  for (let d = 0; d <= 3; d++) {
    const ls = limbs.filter(l => l.d === d); if (!ls.length) continue
    B.add(new THREE.Mesh(mergeGeometries(ls.map(l => tubeGeo(l.curve, { n: Math.round(l.len * 30) + 8, rad: [14, 10, 8, 5][d], r: l.r, knob: [0.18, 0.12, 0.08, 0][d] }))), solidMat(S, { ...BARK[d], bark: d < 3 ? 1 : 0.3, trans: 0, snow: 0.3, gloss: 0.1 })))
    if (d < 3) B.add(new THREE.Mesh(mergeGeometries(ls.map(l => snowRidgeGeo(l.curve, { n: Math.round(l.len * 30) + 8, r: l.r, th: t => l.r(t) * [0.28, 0.35, 0.35][d] + 0.006 }))), snowMat(S)))
  }
  // icicles under the near-level limbs
  const ic = [], P = V(), T = V()
  limbs.filter(l => l.d < 2).forEach(l => { for (let t = 0.05; t < 0.95; t += 0.035) { l.curve.getPointAt(t, P), l.curve.getTangentAt(t, T); if (Math.abs(T.y) < 0.45 && R() < 0.55) ic.push({ p: P.clone().add(V(0, -l.r(t) * 0.9, 0)), L: R(0.03, 0.18) * (1 - Math.abs(T.y)), r: R(0.008, 0.016) }) } })
  B.add(icicles(ic, S))

  // ---- the blossoms, buds and the rest: one set of meshes, every flower placed by its own matrix
  const PT = [], PS = [], ST = [], fl = [], Y = V(0, 1, 0)   // PT: petals of opening flowers (fine mesh); PS: buds, calyces, scales (coarse)
  const VAR = [{ p: ['#e8a8bc', '#fbf0f3'], f: '#f8e8ec', bud: ['#a02848', '#e8b0c0'], cal: ['#4a1018', '#7a2030'] }, { p: ['#c83860', '#f08aa4'], f: '#f8b0c0', bud: ['#801830', '#c04868'], cal: ['#3a0c14', '#6a1a28'] },
    { p: ['#f0e8e0', '#fffaf6'], f: '#fff8f0', bud: ['#b8c8a0', '#f8f4ec'], cal: ['#3a5a28', '#6a8a40'] }, { p: ['#e07898', '#fcd8e2'], f: '#f8d0d8', bud: ['#901838', '#d06080'], cal: ['#4a1018', '#7a2030'] }]
  const blossom = (pos, axis, stage, vi, sc, lit) => {
    const i = fl.length, v = VAR[vi], M = new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromUnitVectors(Y, axis).multiply(new THREE.Quaternion().setFromAxisAngle(Y, R(TAU))), V(sc, sc, sc))
    const f = { M, M0: M.clone(), op: 1, gl: 1, lit, stage }; fl.push(f)
    const open = { bud: R(0.0, 0.06), breaking: R(0.15, 0.3), half: R(0.45, 0.65), open: 1, spent: 1 }[stage], dbl = stage !== 'bud' && stage !== 'breaking' && R() < 0.3
    const whorl = (n, L, W, phiO, at, delay, miss) => { for (let j = 0; j < n; j++) { if (miss && R() < miss) continue; (open < 0.4 ? PS : PT).push({ fl: i, op: open, L: L * R(0.93, 1.07), W: W * R(0.93, 1.07), cup: 0.32, ruf: 0.03, wave: 0.3, notch: 0.05, phiC: 0.08, phiO: phiO + R(-0.1, 0.1), kC: 4, kO: R(-0.7, 0), tip: 0.25, base: 0.55, cupC: 3,
      delay: delay + j * 0.04, az: (j * TAU) / n + R(-0.08, 0.08) + delay * 3, at: V(0, at, 0), c0: stage === 'bud' ? v.bud[0] : v.p[0], c1: stage === 'bud' ? v.bud[1] : v.p[1], veins: 0.35, trans: 0.75, gloss: 0.15 }) } }
    whorl(5, 0.15, 0.08, R(1.2, 1.4), 0, 0, stage === 'spent' ? 0.5 : 0)
    if (dbl) whorl(5, 0.125, 0.07, 1.0, 0.006, 0.1, 0), R() < 0.5 && whorl(5, 0.1, 0.055, 0.75, 0.01, 0.2, 0)
    for (let j = 0; j < 5; j++) PS.push({ fl: i, op: stage === 'bud' ? 0.2 : 1, L: 0.055, W: 0.035, cup: 0.4, phiC: 0.35, phiO: stage === 'bud' || stage === 'breaking' ? 0.5 : 2.1, kO: 0.6, tip: 0.4, base: 0.5, cupC: 1, az: ((j + 0.5) * TAU) / 5, at: V(0, -0.012, 0), c0: v.cal[0], c1: v.cal[1], veins: 0.2, trans: 0.3, gloss: 0.3 })
    if (stage === 'bud') for (let j = 0; j < 3; j++) PS.push({ fl: i, L: 0.035, W: 0.03, cup: 0.6, phiO: 1.2, kO: 2, tip: 0.5, base: 0.5, az: (j * TAU) / 3, at: V(0, -0.03, 0), c0: '#2a1a12', c1: '#5a3a24', veins: 0, trans: 0.1 })   // bud scales
    if (open > 0.4) {
      const n = 60, brown = stage === 'spent'
      for (let j = 0; j < n; j++) { const t = R(0.25, 1), az = j * 2.39996; ST.push({ fl: i, op: open, L: (0.08 + 0.08 * t) * R(0.85, 1.15), r: 0.0022, phiC: 0.05, phiO: 0.25 + 0.75 * t * R(0.8, 1.1), kO: R(-0.6, 0.3), as: 0.0045, az, at: V(Math.sin(az), 0, Math.cos(az)).multiplyScalar(0.016).setY(0.004),
        c: brown ? '#a07a6a' : v.f, ac: brown ? '#8a6a3a' : '#f2c040', glow: brown ? 0 : 0.6, delay: 0.2 + 0.3 * t }) }
      ST.push({ fl: i, op: open, L: 0.08, r: 0.0035, phiO: 0.05, as: 0.006, c: '#d0e4a8', ac: '#e8f4c0', glow: 0 })
    }
    return f
  }
  // where they sit: along the whips (buds mostly, alternate), on the spurs of the branches (open flowers in twos and threes)
  const spots = []
  limbs.forEach(l => {
    if (l.d === 3) for (let t = 0.12; t < 0.98; t += R(0.09, 0.16)) spots.push({ l, t, whip: true })
    if (l.d === 2) for (let t = 0.2; t < 0.95; t += R(0.16, 0.3)) spots.push({ l, t, whip: false })
  })
  const eye = V(...EYE), heads = []
  // the ten lit ones: the most visible open spots (facing you, nearest the middle of the frame), not crowded together
  const vc = new THREE.PerspectiveCamera(35, 1, 0.1, 100); vc.position.set(...EYE), vc.lookAt(0, 0, 0), vc.updateMatrixWorld()
  spots.forEach(s => { s.p = s.l.curve.getPointAt(s.t), s.tg = s.l.curve.getTangentAt(s.t); const n = s.p.clone().project(vc); s.score = Math.abs(n.x) < 0.75 && Math.abs(n.y) < 0.75 ? 2 - Math.hypot(n.x, n.y) + R(0.8) : -9 })
  const order = spots.filter(s => !s.whip).sort((a, b) => b.score - a.score), litSet = new Set(), taken = []
  for (const s of order) { if (litSet.size >= NL) break; if (taken.some(q => q.distanceTo(s.p) < 0.6)) continue; litSet.add(s), taken.push(s.p) }
  let li = 0
  spots.forEach((s, j) => {
    const lit = litSet.has(s), side = V().crossVectors(s.tg, Y).normalize().multiplyScalar(j % 2 ? 1 : -1)
    const stage = lit ? 'open' : s.whip ? (R() < 0.82 ? 'bud' : R() < 0.6 ? 'breaking' : 'half') : ['open', 'open', 'half', 'spent', 'breaking', 'bud'][Math.floor(R(6))]
    const n = !s.whip && !lit && R() < 0.3 ? 2 : 1
    for (let c = 0; c < n; c++) {
      const axis = eye.clone().sub(s.p).normalize().multiplyScalar(lit ? 1.3 : 0.5).add(side.clone().multiplyScalar(stage === 'bud' ? 1.2 : 0.8)).add(V(R(-0.3, 0.3), R(-0.1, 0.5), R(-0.2, 0.2))).normalize()
      const r = s.l.r(s.t), pos = s.p.clone().addScaledVector(axis, r + 0.02 + c * 0.04).add(V(c * R(-0.06, 0.06), 0, 0))
      const vi = lit ? [1, 3, 0, 1, 3][li % 5] : Math.floor(R(4)), sc = (stage === 'bud' ? R(0.45, 0.6) : stage === 'breaking' ? R(0.6, 0.75) : R(0.95, 1.15)) * (lit ? 1.25 : 1)
      const f = blossom(pos, axis, c ? (stage === 'open' ? 'bud' : stage) : stage, vi, sc, lit && c === 0 ? li++ : -1)
      if (f.lit >= 0) heads.push({ f, axis, lift: 0 })
    }
  })
  // petals come to rest on the snow along the limbs
  const rest = []
  limbs.filter(l => l.d < 2).forEach(l => { for (let k = 0; k < 6; k++) { const t = R(0.1, 0.9), p = l.curve.getPointAt(t), tg = l.curve.getTangentAt(t); if (Math.abs(tg.y) > 0.5) continue; rest.push({ L: 0.14, W: 0.075, cup: 0.25, ruf: 0.08, notch: 0.05, phiO: Math.PI / 2, kO: R(-1, 1), tip: 0.25, base: 0.55, az: R(TAU), at: p.add(V(0, l.r(t) * 1.6 + 0.01, 0)), c0: '#e8a0b8', c1: '#fbeef2', veins: 0.3, trans: 0.7 }) } })
  B.add(parts(rest, S, undefined, { seg: [8, 14] }))
  const FP = [parts(PT, S, undefined, { seg: [10, 16], shut: 0.6, veinN: 6 }), parts(PS, S, undefined, { seg: [4, 7], shut: 0.6, veinN: 3 }), ...stamens(ST, S)]
  FP.forEach(m => B.add(m))

  // ---- a second tree far back in the fog, for depth
  const far = tree(V(1.5, -3.5, -9), V(0.1, 1, -0.1), 5, 0.45, 2, 1.4)
  for (let d = 0; d <= 2; d++) { const ls = far.filter(l => l.d === d); scene.add(new THREE.Mesh(mergeGeometries(ls.map(l => tubeGeo(l.curve, { n: 30, rad: 6, r: l.r }))), solidMat(S, { c0: '#1a1412', snow: 0.8, trans: 0 }))) }

  // ---- petals letting go: each drifts down from a blossom, tumbling and fluttering, loop-periodic
  const NP = 50, fallers = Array.from({ length: NP }, (_, i) => ({ h: i % NL, t0: R(), dur: R(0.3, 0.55), ax: V(R(-1, 1), R(-1, 1), R(-1, 1)).normalize(), w: R(3, 8), dx: R(0.3, 1.4), sp: R(0.8, 1.6) }))
  const fp = parts(fallers.map(() => ({ L: 0.14, W: 0.075, cup: 0.3, ruf: 0.05, notch: 0.05, phiO: Math.PI / 2, kO: -0.5, tip: 0.25, base: 0.55, c0: '#e8a0b8', c1: '#fbeef2', veins: 0.3, trans: 0.75 })), S)
  scene.add(fp)
  const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p0 = V(), pp = V(), one = V(1, 1, 1), zero = V(), sp = V(), e3 = new THREE.Euler()

  let wasShaking = true
  return (t, p) => {
    const a = p * TAU, gust = Math.pow(0.5 + 0.5 * Math.sin(a - 1.2), 6)
    B.rotation.z = 0.008 * Math.sin(a * 2) + 0.02 * gust * Math.sin(t * 7), (B.rotation.x = 0.006 * Math.sin(a * 3 + 1) + 0.012 * gust * Math.sin(t * 5.3))
    B.updateMatrixWorld(true)
    let best = -1, bd = 0.1
    if (pointer.active && !REC) heads.forEach((h, k) => { sp.setFromMatrixPosition(h.f.M).applyMatrix4(B.matrixWorld).project(camera); const d = Math.hypot(sp.x - pointer.x, sp.y - pointer.y); if (d < bd) (bd = d), (best = k) })
    // every flower trembles a little in the gust
    const shaking = gust > 0.002 || wasShaking; wasShaking = gust > 0.002
    if (shaking) fl.forEach((f, i) => { e3.set(Math.sin(t * 11 + i) * 0.06 * gust, 0, Math.cos(t * 9 + i * 1.3) * 0.06 * gust), f.M.copy(f.M0).multiply(M4.makeRotationFromEuler(e3)) })
    heads.forEach((h, k) => {
      h.lift += ((k === best ? 1 : 0) - h.lift) * 0.08
      h.f.op = 0.92 + 0.05 * Math.sin(a + k) + 0.15 * h.lift
      LP[h.f.lit].set(0, 0.07, 0).applyMatrix4(h.f.M).applyMatrix4(B.matrixWorld)
      LI[h.f.lit] = 0.0055 * (0.85 + 0.15 * Math.sin(t * 1.7 + k * 2.1)) * (1 + 0.8 * h.lift)
    })
    layout(FP, fl)
    fallers.forEach((f, i) => {
      const u = ((p - f.t0 + 1) % 1) / f.dur
      if (u >= 1 || !heads.length) { fp.setMatrixAt(i, M4.compose(zero, q.identity(), zero)); return }
      p0.setFromMatrixPosition(heads[f.h % heads.length].f.M).applyMatrix4(B.matrixWorld)
      const fall = u * f.sp
      pp.copy(p0).add(V(-u * f.dx - Math.sin(u * 9 + i) * 0.18, -fall * fall * 1.4 - fall * 1.4, Math.cos(u * 7 + i) * 0.15 + u * 0.4))
      q.setFromAxisAngle(f.ax, u * f.w * 3 + i).multiply(q2.setFromAxisAngle(V(1, 0, 0), Math.sin(u * 20 + i) * 0.6)), M4.compose(pp, q, one.setScalar(sm(0, 0.05, u) * (1 - sm(0.85, 1, u)))), fp.setMatrixAt(i, M4)
    })
    fp.instanceMatrix.needsUpdate = true
  }
}, { loop: LOOP, eye: EYE, fog: 0.08, bloom: 0.6, poster: 0.35 })
