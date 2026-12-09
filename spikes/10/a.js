import { go, THREE, C, U, R, TAU, pointer, REC } from '../../lib/stage.js'
import { V, sm, rig, parts, stamens, layout, tube, solid, rockGeo, snowGround, snowfall, glows, NL } from './kit.js'

// hellebore: the Christmas rose, the flower that opens in the snow. A clump under the snow: ten flowers open on branched,
// speckled stems with leafy bracts at their forks (singles, doubles, anemone-centred, some spotted, some edged in a darker
// line), buds still closed beside them, older flowers gone green and swelling into seed. In each open flower a hundred stamens
// ripen from the outside in, around the carpels and a ring of nectary cups, and among them the flower's light: it comes
// through the sepals, the veins dark against the glow, and pools on the snow. Glossy leathery leaves, toothed and keeled, snow
// lying on them; last year's leaves flat and browning on the snow; dry grass through it, stones, shrubs behind in the dark.
// Hover a flower: it lifts its face to you.
const LOOP = 20, GY = -1.15
go('hellebore', ({ scene, camera }) => {
  const { S, LP, LI } = rig(scene, { moonI: 0.12, amb: 0.14 })
  const crown = V(0, GY, -0.2), crown2 = V(-1.9, GY, -1.4)
  scene.add(snowGround(S, { y: GY, size: 70, mounds: [[crown.x, crown.z, 0.5, -0.06], [-0.9, 0.7, 0.7, 0.12], [1.3, 0.4, 0.8, 0.1], [0.2, -1.4, 1.1, 0.16], [-2.5, 0.2, 1, 0.14], [2.4, -1, 1.2, 0.2]] }))
  scene.add(snowfall(S, { n: 2600, box: [3.8, 3.4, 3.2], y0: GY, loop: LOOP }), glows(S, { size: 0.2 }))

  // ---- the flowers. Palette: sepal colour at the base → tip, veins, spots, picotee, nectaries
  const PAL = [
    { c0: '#b8cc98', c1: '#f6f0f2', veins: 0.5, speck: 0, rim: 0, nec: ['#7a9a40', '#d4e090'] },
    { c0: '#3a1028', c1: '#7a3858', veins: 0.8, speck: 0.5, rim: 0.5, rc: '#200818', nec: ['#4a2030', '#8a5068'] },
    { c0: '#c07a68', c1: '#f8d0c0', veins: 0.6, speck: 0.7, rim: 0, nec: ['#8a9a40', '#d8d888'] },
    { c0: '#6a8a5a', c1: '#d0e0c0', veins: 0.45, speck: 0.3, rim: 0, nec: ['#6a8a38', '#c8d880'] },
    { c0: '#6a4a88', c1: '#d8c4ec', veins: 0.6, speck: 0.6, rim: 0.4, rc: '#3a1a50', nec: ['#5a6a40', '#a8b070'] },
    { c0: '#d8a8b0', c1: '#fbecef', veins: 0.5, speck: 0.4, rim: 0.7, rc: '#9a3050', nec: ['#7a9a48', '#d0e098'] },
    { c0: '#f0e0b0', c1: '#fff8e8', veins: 0.4, speck: 0.8, rim: 0, nec: ['#8a9a38', '#e0e098'] },
  ]
  const AGED = { c0: '#4a6a3a', c1: '#a8bc88', veins: 0.6, speck: 0.1, rim: 0.3, rc: '#6a4a40', nec: ['#4a6030', '#6a7a40'] }
  const PT = [], PS = [], ST = [], fl = []   // PT: sepals (fine mesh); PS: buds' sepals, nectaries (coarse)
  const flower = (kind, pal, sc, lit) => {
    if (kind === 'aged') sc *= 0.85
    const i = fl.length, f = { M: new THREE.Matrix4(), op: 1, gl: 1, sc, lit, kind }; fl.push(f)
    const bud = kind === 'bud', aged = kind === 'aged'
    const sep = (n, L, W, phi, delay, inner) => { for (let j = 0; j < n; j++) (bud ? PS : PT).push({ fl: i, L: L * R(0.92, 1.08), W: W * R(0.92, 1.08), cup: 0.24, ruf: 0.05, wave: 0.5, phiC: 0.1, phiO: phi + R(-0.08, 0.08), kC: 2.4, kO: R(0.4, 1), tip: 0.3, base: 0.45, cupC: 2.8,
      delay: delay + j * 0.04, az: ((j + (inner ? 0.5 : 0)) * TAU) / n + R(-0.1, 0.1), at: V(0, inner ? 0.006 : -0.004 * j, 0), c0: pal.c0, c1: pal.c1, veins: pal.veins, trans: 0.8, speck: inner ? pal.speck * 1.3 : pal.speck, rim: pal.rim, rc: pal.rc, gloss: 0.2, op: bud ? R(0.02, 0.15) : 1 }) }
    sep(5, 0.33, 0.155, aged ? 0.85 : R(0.95, 1.15), 0, false)
    if (kind === 'double') sep(R() < 0.5 ? 5 : 8, 0.25, 0.11, 0.8, 0.15, true)
    if (bud) return f
    const nn = kind === 'anemone' ? 14 : 12
    for (let j = 0; j < nn; j++) (kind === 'anemone' ? PT : PS).push({ fl: i, L: kind === 'anemone' ? 0.1 : 0.055, W: kind === 'anemone' ? 0.035 : 0.017, cup: 1.3, ruf: kind === 'anemone' ? 0.2 : 0, phiC: 0.1, phiO: 0.6, kC: 1, kO: 1.5, tip: 0.55, base: 0.45, cupC: 1,
      az: (j * TAU) / nn + R(-0.05, 0.05), at: V(0, 0.012, 0), c0: kind === 'anemone' ? pal.c0 : pal.nec[0], c1: kind === 'anemone' ? pal.c1 : pal.nec[1], veins: 0.2, trans: 0.5, speck: kind === 'anemone' ? pal.speck : 0, delay: 0.1 })
    if (!aged) for (let j = 0; j < 110; j++) {              // the stamens: the outer whorls ripe and spread, the inner still bent over the carpels
      const t = Math.sqrt((j + 0.5) / 110), az = j * 2.39996, ripe = t > 0.45
      ST.push({ fl: i, L: 0.075 + 0.07 * t + R(0.012), r: 0.0028, phiC: 0.04, phiO: ripe ? 0.25 + 0.7 * t : 0.12, kC: 0, kO: ripe ? R(-0.3, 0.5) : R(-3.5, -2), as: ripe ? 0.0095 : 0.0075,
        az, at: V(Math.sin(az), 0, Math.cos(az)).multiplyScalar(0.012 + 0.03 * t).setY(0.012), c: '#e2e6c8', ac: ripe ? '#f2d070' : '#e8e4b8', glow: ripe ? 0.4 : 0.1, delay: 0.1 + 0.4 * t })
    }
    const nc = aged ? 5 : 3 + Math.floor(R(4))
    for (let j = 0; j < nc; j++) { const az = (j * TAU) / nc; ST.push({ fl: i, L: aged ? 0.14 : 0.1, r: aged ? 0.018 : 0.007, phiC: 0.02, phiO: aged ? 0.25 : 0.14, kO: aged ? 1.2 : 0.5, as: aged ? 0.006 : 0.008, az, at: V(Math.sin(az), 0, Math.cos(az)).multiplyScalar(aged ? 0.014 : 0.008), c: '#7a9a50', ac: '#5a7040', glow: 0 }) }
    return f
  }

  // ---- the stems: from the crown, up to a fork with a pair of leafy bracts, on to the flower; some fork again to a bud
  const LV = [], heads = []
  const bracts = (p, dir) => { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir); for (const s of [-1, 1]) for (let j = 0; j < 3; j++) LV.push({ L: 0.13 + (j === 1 ? 0.04 : 0), W: 0.035, cup: 0.2, crease: 0.3, phiO: 0.9 + 0.3 * (j - 1) * 0.5, kO: -1.2, tip: 1, base: 0.5, az: s * 1.4 + (j - 1) * 0.45, quat: q, at: p.clone(), c0: '#1e3420', c1: '#3a5a30', veins: 0.5, trans: 0.4, gloss: 0.6, snow: 0.3 }) }
  const stem = (base, H, axis, sw, r0) => {
    const mid = base.clone().lerp(H, 0.5).add(V(0, (H.y - base.y) * 0.25, 0)), c = new THREE.CatmullRomCurve3([base, mid, H.clone().addScaledVector(axis, -0.16).add(V(0, 0.06, 0)), H.clone().addScaledVector(axis, -0.03)])
    scene.add(tube(c, S, { n: 48, rad: 8, r: t => r0 * (1 - 0.45 * t), c0: '#3a1a28', c1: '#4e6c3c', trans: 0.35, speck: 0.5, gloss: 0.3, sw }))
    return c
  }
  const plant = (crown, n, kinds, lights, spread, hMin, hMax) => {
    for (let k = 0; k < n; k++) {
      const az = -1.5 + (3 * ((k * 5) % n)) / Math.max(n - 1, 1) + R(-0.12, 0.12), rr = R(0.4, 1.0) * spread, kind = kinds[k]
      const H = V(crown.x + Math.sin(az) * rr * 1.15, GY + R(hMin, hMax), crown.z + Math.cos(az) * rr * 0.85)
      const out = V(H.x - crown.x, 0, H.z - crown.z).normalize(), axis = out.clone().multiplyScalar(0.75).add(V(0, -0.55 - R(0.3), 0)).add(V(0, 0, R(-0.25, 0.4))).normalize()
      if (kind === 'bud') axis.add(V(0, -0.6, 0)).normalize()
      const sw = { value: V() }, base = crown.clone().add(V(R(-0.12, 0.12), 0, R(-0.12, 0.12))), lit = kind !== 'bud' && kind !== 'aged' && lights.length ? lights.shift() : -1
      const f = flower(kind, kind === 'aged' ? AGED : PAL[(k * 3 + lit + 7) % PAL.length], kind === 'bud' ? R(0.55, 0.7) : R(0.9, 1.1), lit)
      const c = stem(base, H, axis, sw, kind === 'bud' ? 0.018 : 0.026)
      const fork = c.getPointAt(0.62); bracts(fork, c.getTangentAt(0.62))
      heads.push({ f, H, axis, sw, spin: R(TAU), lift: 0, k })
      if (R() < 0.55 && kind !== 'bud') {                    // a second pedicel from the fork: a bud
        const H2 = fork.clone().add(V(R(-0.25, 0.25), R(0.05, 0.2), R(0, 0.25))), ax2 = H2.clone().sub(fork).normalize().add(V(0, -1.2, 0.3)).normalize()
        const c2 = new THREE.CatmullRomCurve3([fork, fork.clone().lerp(H2, 0.5).add(V(0, 0.08, 0)), H2.clone().addScaledVector(ax2, -0.05)])
        scene.add(tube(c2, S, { n: 20, rad: 6, r: t => 0.014 * (1 - 0.3 * t), c0: '#4a3a30', c1: '#4e6c3c', trans: 0.35, speck: 0.4, sw }))
        heads.push({ f: flower('bud', PAL[(k + 2) % PAL.length], R(0.5, 0.65), -1), H: H2, axis: ax2, sw, spin: R(TAU), lift: 0, k, swK: 0.4 })
      }
    }
  }
  const lights = Array.from({ length: NL }, (_, i) => i)
  plant(crown, 14, ['single', 'double', 'single', 'anemone', 'bud', 'single', 'double', 'aged', 'single', 'double', 'anemone', 'bud', 'single', 'aged'], lights, 1, 0.55, 1.45)
  plant(crown2, 6, ['aged', 'bud', 'single', 'aged', 'bud', 'aged'], [], 0.7, 0.4, 0.95)

  // ---- the leaves: palmate, seven to nine leaflets, glossy and leathery, keeled along the midrib, toothed; snow lying on them
  const leaf = (cr, az, d, h, sz, old) => {
    const top = V(cr.x + Math.sin(az) * d, GY + h, cr.z + Math.cos(az) * d * 0.8)
    if (!old) scene.add(tube(new THREE.CatmullRomCurve3([cr.clone().add(V(R(-0.1, 0.1), 0, R(-0.1, 0.1))), cr.clone().lerp(top, 0.5).add(V(0, h * 0.5, 0)), top]), S, { n: 24, rad: 6, r: t => 0.018 * (1 - 0.3 * t), c0: '#3a2228', c1: '#30482a', trans: 0.2, speck: 0.4 }))
    const nL = 7 + (R() < 0.4 ? 2 : 0), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(R(-0.15, 0.15), az - Math.PI / 2 + R(-0.2, 0.2), R(-0.12, 0.12)))
    for (let i = 0; i < nL; i++) { const u = i / (nL - 1) - 0.5; LV.push({ L: R(0.85, 1.05) * sz * (1 - 0.4 * Math.abs(u) * 2), W: 0.12 * sz, cup: 0.15, crease: old ? 0.1 : 0.3, wave: 0.4, ruf: old ? 0.25 : 0.03, phiO: old ? 1.55 : R(1.2, 1.45), kO: old ? 0.1 : -0.8, tip: 1, base: 0.55,
      az: Math.PI / 2 + u * 3.4, quat: q, at: top.clone().add(V(0, old ? 0.01 : 0, 0)), c0: old ? '#4a4622' : '#3c6a3e', c1: old ? '#6a5228' : '#6a9452', rim: old ? 0.8 : 0.15, rc: old ? '#3a2410' : '#2a1a14', veins: 0.45, trans: old ? 0.3 : 0.6, gloss: old ? 0.15 : 0.8, snow: old ? 0.95 : 0.55 }) }
  }
  for (let j = 0; j < 8; j++) leaf(crown, -2.7 + (5.4 * j) / 7 + R(-0.2, 0.2), R(0.35, 0.7), R(0.3, 0.55), R(0.9, 1.15), false)
  for (let j = 0; j < 5; j++) leaf(crown, R(-2.8, 2.8), R(1, 1.5), 0.02, R(0.8, 1.1), true)
  for (let j = 0; j < 5; j++) leaf(crown2, -2 + j + R(-0.2, 0.2), R(0.4, 0.8), R(0.2, 0.4), 0.85, false)
  scene.add(parts(LV, S, undefined, { serr: 0.3, veinN: 2.5, seg: [8, 22] }))

  // ---- the ground's own things: dry grass through the snow, a few fallen beech leaves, stones, shrubs behind
  const GR = []
  for (let c = 0; c < 16; c++) {
    const cx = R(-3.5, 3.5), cz = R(-2.5, 1.6); if (Math.hypot(cx - crown.x, cz - crown.z) < 1) continue
    for (let j = 0; j < 9; j++) GR.push({ L: R(0.2, 0.55), W: R(0.008, 0.014), cup: 0, crease: 0.6, phiO: R(0.1, 0.6), kO: R(0.8, 2.2), tip: 1, base: 0.2, az: R(TAU), at: V(cx + R(-0.08, 0.08), GY - 0.04, cz + R(-0.08, 0.08)), c0: '#6a5a3a', c1: '#c8b080', veins: 0.2, trans: 0.8, gloss: 0.2, snow: 0.3 })
  }
  for (let j = 0; j < 14; j++) GR.push({ L: R(0.08, 0.12), W: R(0.03, 0.045), cup: 0.2, ruf: 0.35, wave: 0.6, phiO: R(1.4, 1.75), kO: R(-1, 1), tip: 0.8, base: 0.4, az: R(TAU), at: V(R(-3, 3), GY + 0.01, R(-2, 1.5)), c0: '#8a5a2a', c1: '#b8803a', veins: 0.7, trans: 0.6, snow: 0.3, rim: 0.4, rc: '#2a1408' })
  scene.add(parts(GR, S, undefined, { seg: [3, 14], veinN: 3 }))
  for (const [x, z, s] of [[-1.3, 0.9, 0.22], [1.6, 0.6, 0.3], [0.9, -0.8, 0.18], [-2.6, -0.4, 0.35], [2.7, -1.8, 0.4]]) { const r = solid(rockGeo(s), S, { c0: '#2a2a30', snow: 1, lichen: 0.6, moss: 0.3, gloss: 0.1 }); r.position.set(x, GY + 0.02, z), (r.rotation.y = R(TAU)), scene.add(r) }
  for (let j = 0; j < 9; j++) { const s = R(0.8, 1.5), r = solid(rockGeo(s), S, { c0: '#08120a', snow: 0.6, gloss: 0.05, moss: 0.5 }); r.scale.set(R(1, 1.5), R(1, 1.4), 1), r.position.set(-9 + j * 2.3 + R(-0.4, 0.4), GY - 0.1, R(-10, -8.5)), scene.add(r) }

  // ---- the meshes holding every flower part, laid out by their flowers every frame
  const FP = [parts(PT, S, undefined, { seg: [14, 24], shut: 0.8, veinN: 9 }), parts(PS, S, undefined, { seg: [5, 9], shut: 0.8, veinN: 4 }), ...stamens(ST, S)]
  FP.forEach(m => scene.add(m))

  const Y = V(0, 1, 0), tmp = V(), qs = new THREE.Quaternion(), qy = new THREE.Quaternion(), toCam = V(), sp = V(), pos = V(), scl = V()
  return (t, p) => {
    const a = p * TAU, gust = 0.5 + 0.5 * Math.sin(a + 1) * Math.sin(a * 2)
    let best = -1, bd = 0.12
    if (pointer.active && !REC) heads.forEach((h, j) => { if (h.f.lit < 0) return; sp.copy(h.H).project(camera); const d = Math.hypot(sp.x - pointer.x, sp.y - pointer.y); if (d < bd) (bd = d), (best = j) })
    heads.forEach((h, j) => {
      if (!h.swK) h.sw.value.set(Math.sin(a * 2 + h.k * 1.7) * 0.012 + gust * 0.03, Math.sin(a * 3 + h.k) * 0.004, Math.cos(a * 2 + h.k * 2.3) * 0.01)
      h.lift += ((j === best ? 1 : 0) - h.lift) * 0.06
      toCam.copy(camera.position).sub(h.H).normalize(), tmp.copy(h.axis).lerp(toCam, 0.75 * h.lift).normalize()
      qs.setFromUnitVectors(Y, tmp).multiply(qy.setFromAxisAngle(Y, h.spin))
      pos.copy(h.H).addScaledVector(h.sw.value, h.swK ?? 1), h.f.M.compose(pos, qs, scl.setScalar(h.f.sc))
      if (h.f.kind !== 'bud') h.f.op = 0.93 + 0.07 * Math.sin(a + h.k * 0.63) + 0.06 * h.lift
      if (h.f.lit >= 0) { const k = h.f.lit; LP[k].copy(tmp).multiplyScalar(0.075 * h.f.sc).add(pos), (LI[k] = 0.016 * (0.9 + 0.1 * Math.sin(t * 2.3 + k * 1.1) * Math.sin(t * 3.7 + k)) * (1 + 0.3 * h.lift)) }
    })
    layout(FP, fl)
  }
}, { loop: LOOP, eye: [0, 1.3, 5.3], fog: 0.1, bloom: 0.8, poster: 0.4 })
