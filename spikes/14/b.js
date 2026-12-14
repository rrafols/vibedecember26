import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, fbm1, smooth, stop, frameOf, PM, TM, torn, card, cardG, wuv, pine, threads, rig, dof, dimStage, fibre } from './kit.js'

// the pop-up book: a cloth-bound book on a table at night opens by itself, a frame at a time, and the valley stands up
// out of the fold. Every layer is a real parallel fold: hinged to the floor page a little in front of the spine and held
// to the backdrop page by tabs, so as the backdrop rises from flat to upright each layer swings up with it, staying
// parallel to it (the tabs stay level). The far range, the steep snowfield with its forest, a second forest, two rows of
// the village with fourteen lit windows (tissue behind cut panes), a bank of snow in front. A frozen river of tissue on
// the floor page. Paper snow hangs on threads from the animator's dowel over the table. Then the book closes again.
// Click the book: open or close it yourself. Click elsewhere: breathe on the snow.
const N = 14, LOOP = 20, W = 7, D = 4.6

go('pop-up', ({ scene, camera, renderer, composer }) => {
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFSoftShadowMap)
  dimStage(scene, 0.08, 0.03)
  const moon = new THREE.DirectionalLight(0xb4c0ff, 0.7); moon.position.set(-6, 12, 10), (moon.castShadow = true), moon.shadow.mapSize.set(2048, 2048)
  Object.assign(moon.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }), (moon.shadow.bias = -0.0004), (moon.shadow.normalBias = 0.02)
  scene.add(moon, moon.target), moon.target.position.set(0, 0, 2), scene.add(new THREE.HemisphereLight(0x5060a0, 0x100c14, 0.12))

  const pageM = PM(0xece6da), snowP = PM(0xe6eaf4), white = PM(0xf6f6f2), coreL = PM(0xd8d6d0), coreD = PM(0x8e8c92)
  const slate = PM(0x30385e), forest = PM(0x1f4038), forest2 = PM(0x183229), skyM = PM(0x18204a), clothM = PM(0x1c2648, { bump: 2.2 }), tableM = PM(0x2e2018, { bump: 0.6 })
  const wallMs = [PM(0x6e5e5a), PM(0x5a6478), PM(0x7a6c58), PM(0x665a6e), PM(0x5c6a62)]
  // a card in "page" coordinates (x across, s along the page), lying in a frame whose local -y is the printed side
  const onPage = (m, lift = 0.012) => { const g = new THREE.Group(); g.rotation.x = Math.PI / 2, (g.position.y = -lift), g.add(m); return g }
  const sampled = (top, x0, x1, step = 0.012) => { const p = []; for (let x = x0; x <= x1 + 1e-6; x += step) p.push([x, top(x)]); p.push([x1, 0], [x0, 0]); return p }
  const X0 = -W / 2 + 0.2, X1 = W / 2 - 0.2

  // ---- the book: boards, spine, the two pages
  const table = new THREE.Mesh(wuv(new THREE.BoxGeometry(30, 1, 22).translate(0, -0.62, 2)), tableM); table.receiveShadow = true, scene.add(table)
  const base = new THREE.Mesh(wuv(new THREE.BoxGeometry(W + 0.4, 0.1, D + 0.25).translate(0, -0.06, D / 2)), clothM); base.castShadow = base.receiveShadow = true, scene.add(base)
  const floorPg = new THREE.Mesh(wuv(new THREE.BoxGeometry(W, 0.02, D).translate(0, 0, D / 2)), pageM); floorPg.receiveShadow = true, scene.add(floorPg)
  const spine = new THREE.Mesh(wuv(new THREE.CylinderGeometry(0.11, 0.11, W + 0.4, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2)), clothM); spine.position.y = -0.02, scene.add(spine)
  const back = new THREE.Group(); scene.add(back)   // the backdrop page and the top board: rotation.x = -θ
  {
    const pg = new THREE.Mesh(wuv(new THREE.BoxGeometry(W, 0.02, D).translate(0, 0, D / 2)), pageM); pg.castShadow = pg.receiveShadow = true, back.add(pg)
    const bd = new THREE.Mesh(wuv(new THREE.BoxGeometry(W + 0.4, 0.1, D + 0.25).translate(0, 0.07, D / 2)), clothM); bd.castShadow = bd.receiveShadow = true, back.add(bd)
    // a cut-paper snowflake on the cover
    const fl = []; for (let k = 0; k < 48; k++) { const a = (k / 48) * TAU, arm = k % 8 === 0 ? 1 : k % 4 === 0 ? 0.45 : k % 2 === 0 ? 0.62 : 0.28; fl.push([Math.cos(a) * arm * 1.3, Math.sin(a) * arm * 1.3]) }
    const sf = card(torn(fl, { amp: 0.006, fray: 0.002, step: 0.03, holes: [Array.from({ length: 6 }, (_, k) => [Math.cos((k / 6) * TAU) * 0.2, Math.sin((k / 6) * TAU) * 0.2])] }), PM(0xe8e4d8), coreL, 0.015)
    const sg = new THREE.Group(); sg.rotation.x = -Math.PI / 2, sg.position.set(0, 0.121, D / 2), sg.add(sf), back.add(sg)
    // printed on the backdrop: night sky, a tissue glow, the far range
    const sky = card(torn([[X0 - 0.1, 0.05], [X1 + 0.1, 0.05], [X1 + 0.1, D - 0.1], [X0 - 0.1, D - 0.1]], { amp: 0.01 }), skyM, coreD, 0.01); back.add(onPage(sky, 0.011))
    const glowPts = sampled(x => 2.6 + 0.5 * Math.sin(x * 0.9) + 0.4 * fbm1(x * 1.3), X0, X1, 0.05).slice(0, -2); for (let x = X1; x >= X0; x -= 0.05) glowPts.push([x, 1.5 + 0.3 * fbm1(x * 1.1 + 4)])
    const glow = new THREE.Mesh(new THREE.ShapeGeometry(torn(glowPts, { amp: 0.04, fray: 0.01 })), TM(new THREE.Color(C.haze).lerp(new THREE.Color(0x8070a0), 0.4), 0.35, { transparent: true, opacity: 0.9 })); back.add(onPage(glow, 0.024))
    const rng = x => 2.0 + 0.9 * fbm1(x * 0.6 + 2) + 0.4 * Math.max(0, 1 - Math.abs(x - 1.2) / 1.2)
    back.add(onPage(card(torn(sampled(rng, X0, X1, 0.04), { amp: 0.012 }), slate, coreD), 0.034))
    const cap = []; for (let x = X0; x <= X1; x += 0.04) cap.push([x, rng(x) + 0.005]); for (let x = X1; x >= X0; x -= 0.04) cap.push([x, rng(x) - 0.2 - 0.4 * fbm1(x * 1.9) ** 2])
    back.add(onPage(card(torn(cap, { amp: 0.015, fray: 0.006 }), snowP, coreL), 0.058))
  }
  // printed on the floor page: the frozen river with torn white banks
  {
    const C2 = new THREE.CatmullRomCurve3([V(0.6, 0, 0.3), V(1.1, 0, 1.2), V(0.5, 0, 2.0), V(1.2, 0, 3.0), V(2.0, 0, 3.8), V(2.5, 0, 4.6)]), P = C2.getSpacedPoints(60), L = [], R = []
    P.forEach((p, i) => { const t = C2.getTangent(i / 60), w = 0.16 + 0.1 * (i / 60); L.push([p.x - t.z * w, -(p.z + t.x * w)]), R.push([p.x + t.z * w, -(p.z - t.x * w)]) })
    const ice = new THREE.MeshStandardMaterial({ color: 0x7e96bc, map: fibre(), bumpMap: fibre(), bumpScale: 0.3, roughness: 0.16, metalness: 0.1 })
    const r = new THREE.Mesh(wuv(new THREE.ShapeGeometry(torn([...L, ...R.reverse()], { amp: 0.015 })).rotateX(-Math.PI / 2).translate(0, 0.012, 0)), ice); r.receiveShadow = true, scene.add(r)
    const bank = new THREE.Mesh(wuv(new THREE.ShapeGeometry(torn([[-W / 2 + 0.05, -0.05], [W / 2 - 0.05, -0.05], [W / 2 - 0.05, -D + 0.05], [-W / 2 + 0.05, -D + 0.05]], { amp: 0.01, holes: [tornPtsSafe([...L.slice().reverse().reverse(), ...R].map(([x, y]) => [x, y]))] })).rotateX(-Math.PI / 2).translate(0, 0.02, 0)), snowP)
    bank.receiveShadow = true, scene.add(bank)
  }
  function tornPtsSafe (pts) { return pts.map(([x, y]) => new THREE.Vector2(x, y)) }

  // ---- the folds. Each: d = hinge distance in front of the spine, its silhouette in (x, s), tabs at both ends
  const FOLDS = [], WIN = []
  const fold = (d, top, m, edge, o = {}) => {
    const g = new THREE.Group(), inner = new THREE.Group(); inner.rotation.x = Math.PI / 2, g.add(inner), scene.add(g)
    const pts = sampled(top, X0 + 0.15, X1 - 0.15), c = card(torn(pts, { amp: 0.008, fray: 0.003, holes: o.holes || [] }), m, edge); inner.add(c)
    if (o.rim) { const r = card(torn(pts.map(([x, y]) => [x, y > 0 ? y + 0.035 : y]), { amp: 0.014, fray: 0.006 }), white, coreL); r.position.z = -0.026, inner.add(r) }
    const tabs = [X0 + 0.45, X1 - 0.45].map(x => { const t = new THREE.Mesh(wuv(new THREE.BoxGeometry(0.34, 0.012, 1)), pageM); t.castShadow = t.receiveShadow = true, scene.add(t); return { t, x, a: Math.max(0.15, top(x) - 0.3) } })
    const F = { g, inner, d, tabs, eps: 0.03 + 0.014 * (6 - FOLDS.length), top }; FOLDS.push(F); return F
  }
  const pineTop = (dx, h, w, tiers) => { let y = -9; const a = Math.abs(dx); for (let k = 0; k < tiers; k++) { const y0 = h * 0.12 + (h * 0.8 * k) / tiers, ww = w * (1 - k / (tiers + 0.4)), y1 = Math.min(h, y0 + (h * 0.8 * 1.55) / tiers); if (a < ww / 2) y = Math.max(y, y0 + (y1 - y0) * (1 - a / (ww / 2))) } return y }
  const forestTop = (base, x0, x1, hs, s) => { seed(s); const P = []; for (let x = x0; x < x1; x += rr(0.09, 0.22)) P.push([x, base(x) + rr(-0.06, 0.03), rr(hs[0], hs[1]), rr(0.32, 0.5), 3 + Math.floor(rr(3))]); return x => { let y = base(x) - 0.2; for (const [px, by, h, w, t] of P) if (Math.abs(x - px) < w) y = Math.max(y, by + pineTop(x - px, h, w * h, t)); return Math.max(0.05, y) } }
  // the steep slope, its forest glued on its face
  const slope = x => 1.0 + 2.6 * Math.pow(smooth((x + 2.4) / 5.6), 1.2) + 0.15 * (fbm1(x * 1.1 + 3) - 0.5)
  const L2 = fold(1.0, slope, snowP, coreL)
  { const ft = forestTop(x => slope(x) - 0.55, -3.2, 3.2, [0.35, 0.7], 21), f = card(torn(sampled(x => Math.min(ft(x), slope(x) - 0.08), X0 + 0.2, X1 - 0.2), { amp: 0.006, fray: 0.003 }), forest, coreD); f.position.z = 0.014, L2.inner.add(f) }
  fold(1.6, forestTop(x => 0.8 + 0.5 * smooth((x + 1) / 4), -3.3, 3.3, [0.5, 0.95], 33), forest2, coreD, { rim: true })
  // the village rows: gables and chimneys along the snow, windows cut as four panes
  const pane = (x, y, ww = 0.13, wh = 0.17) => { const hs = [], gx = ww * 0.14, pw = (ww - gx) / 2, ph = (wh - gx) / 2; for (const i of [0, 1]) for (const j of [0, 1]) { const x0 = x - ww / 2 + i * (pw + gx), y0 = y - wh / 2 + j * (ph + gx); hs.push([[x0, y0], [x0 + pw, y0], [x0 + pw, y0 + ph], [x0, y0 + ph]]) } return hs }
  const row = (d, houses, gnd, s) => {
    const top = x => { let y = gnd + 0.06 * Math.sin(x * 3 + s) + 0.04 * fbm1(x * 4 + s); for (const h of houses) { const a = Math.abs(x - h.x); if (a < h.w / 2) y = Math.max(y, h.h + h.rh * (1 - a / (h.w / 2))); if (h.ch !== undefined && Math.abs(x - h.x - h.ch) < 0.05) y = Math.max(y, h.h + h.rh * (1 - Math.abs(h.ch) / (h.w / 2)) + 0.16); if (h.tw && Math.abs(x - h.x - h.tw[0]) < 0.14) y = Math.max(y, h.tw[1] + Math.max(0, 0.5 * (1 - Math.abs(x - h.x - h.tw[0]) / 0.14))) } return y }
    const holes = [], wins = []
    houses.forEach(h => h.wins.forEach(([u, v]) => { holes.push(...pane(h.x + u, v)), wins.push([h.x + u, v]) }))
    const F = fold(d, top, wallMs[s % 5], coreL, { holes })
    // per-house colour: a second card behind each house would do it; here: a tinted card per house laid on the row
    houses.forEach((h, i) => {
      const o = [[h.x - h.w / 2, gnd + 0.02], [h.x + h.w / 2, gnd + 0.02], [h.x + h.w / 2, h.h], [h.x, h.h + h.rh], [h.x - h.w / 2, h.h]], hh = h.wins.flatMap(([u, v]) => pane(h.x + u, v))
      const c = card(torn(o, { amp: 0.004, fray: 0.002, holes: hh }), wallMs[(s + i + 1) % 5], coreL, 0.012); c.position.z = 0.013, F.inner.add(c)
      // snow along the roof: a torn white strip over both slopes
      const rs = [[h.x - h.w / 2 - 0.05, h.h - 0.02], [h.x, h.h + h.rh + 0.03], [h.x + h.w / 2 + 0.05, h.h - 0.02], [h.x + h.w / 2 - 0.05, h.h - 0.1], [h.x, h.h + h.rh - 0.08], [h.x - h.w / 2 + 0.05, h.h - 0.1]]
      const sn = card(torn(rs, { amp: 0.018, fray: 0.006, step: 0.025 }), white, coreL, 0.012); sn.position.z = 0.026, F.inner.add(sn)
    })
    wins.forEach(([x, y]) => {
      const tm = TM(0xffa040, 1.7), t = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.21), tm); t.position.set(x, y, -0.035), F.inner.add(t)
      const L = new THREE.PointLight(0xffa050, 0.13, 1.8, 1.8); L.position.set(x, y, 0.3), F.inner.add(L)
      WIN.push({ t, L, tm, base: 0.85 + 0.3 * hash(WIN.length * 3.3), F })
    })
    return F
  }
  row(2.2, [{ x: -2.3, w: 0.8, h: 0.75, rh: 0.4, wins: [[-0.17, 0.42], [0.17, 0.42]], ch: 0.2 }, { x: -1.15, w: 0.75, h: 1.0, rh: 0.35, wins: [[0, 0.62]], tw: [0.42, 1.35] }, { x: 0.2, w: 0.7, h: 0.7, rh: 0.38, wins: [[-0.15, 0.38], [0.15, 0.38]], ch: -0.18 }, { x: 2.4, w: 0.65, h: 0.65, rh: 0.36, wins: [[0, 0.36]] }], 0.3, 2)
  row(2.85, [{ x: -2.7, w: 0.75, h: 0.62, rh: 0.36, wins: [[-0.16, 0.34], [0.16, 0.34]], ch: 0.18 }, { x: -1.55, w: 0.7, h: 0.6, rh: 0.34, wins: [[-0.15, 0.33], [0.15, 0.33]] }, { x: -0.35, w: 0.8, h: 0.66, rh: 0.4, wins: [[-0.18, 0.36], [0.18, 0.36]], ch: -0.2 }, { x: 2.9, w: 0.62, h: 0.58, rh: 0.34, wins: [[-0.13, 0.32], [0.13, 0.32]] }], 0.22, 4)
  console.assert(WIN.length === N, 'windows', WIN.length)
  fold(3.55, forestTop(x => 0.35 + 0.2 * Math.sin(x * 1.4) + 0.12 * fbm1(x * 3), -3.4, 3.4, [0.25, 0.55], 51), snowP, coreL)
  // the far range is printed; the first fold is the near range, hinged just in front of the spine
  {
    const rng = x => 2.6 + 0.7 * fbm1(x * 0.7 + 9) + 0.35 * Math.max(0, 1 - Math.abs(x + 1.6) / 1.0)
    const F = fold(0.5, rng, slate, coreD)
    const cap = []; for (let x = X0 + 0.15; x <= X1 - 0.15; x += 0.04) cap.push([x, rng(x) + 0.005]); for (let x = X1 - 0.15; x >= X0 + 0.15; x -= 0.04) cap.push([x, rng(x) - 0.2 - 0.45 * fbm1(x * 1.7 + 2) ** 2])
    const c = card(torn(cap, { amp: 0.015, fray: 0.006 }), snowP, coreL); c.position.z = 0.014, F.inner.add(c)
  }
  FOLDS.slice().sort((a, b) => b.d - a.d).forEach((F, j) => (F.eps = 0.03 + 0.016 * j))   // closed, the front fold lies lowest
  // the sledder, in a slot along the top of the slope
  const sled = new THREE.Group()
  {
    const sm = PM(0x8a3424), bm = PM(0x27305a), hm = PM(0xe0c4aa), scm = PM(0xc8402c), k = 0.8
    const cut = (pts, m) => card(torn(pts.map(([x, y]) => [x * k, y * k]), { amp: 0.002, fray: 0.001, step: 0.02 }), m, coreL, 0.012)
    sled.add(cut([[-0.2, 0], [0.16, 0], [0.22, 0.05], [0.18, 0.06], [0.15, 0.02], [-0.18, 0.02], [-0.18, 0.07], [-0.21, 0.07]], sm), cut([[-0.13, 0.06], [0.08, 0.06], [0.1, 0.12], [0.02, 0.22], [-0.06, 0.22], [-0.12, 0.12]], bm), cut([[-0.07, 0.2], [0.04, 0.2], [0.04, 0.23], [-0.07, 0.23], [-0.18, 0.25], [-0.2, 0.21]], scm))
    const hd = card(new THREE.Shape().absarc(-0.01 * k, 0.27 * k, 0.05 * k, 0, TAU), hm, coreL, 0.012); sled.add(hd)
    sled.position.z = 0.03, L2.inner.add(sled)
  }

  // ---- the animator's rig: two dowels on stands over the table, paper snow hung from them
  const dowelM = PM(0x6a5038, { bump: 0.4 }), steel = new THREE.MeshStandardMaterial({ color: 0x40444c, roughness: 0.4, metalness: 0.8 })
  const DW = [[5.3, 3.6], [6.1, 3.0], [2.4, 6.9]]
  for (const [z, y] of DW) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 11, 10).rotateZ(Math.PI / 2), dowelM); d.position.set(0, y, z), (d.castShadow = true), scene.add(d); for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, y + 0.1, 8), steel); st.position.set(s * 5.4, (y - 0.1) / 2, z), scene.add(st); const bl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.5), steel); bl.position.set(s * 5.4, -0.08, z), scene.add(bl) } }
  seed(123); const TL = []
  for (let i = 0; i < 170; i++) { const [z, y] = DW[i % 3], lo = z < 3 ? 4.8 : 0.35; TL.push({ x: rr(-4.8, 4.8), y, z, L: y - rr(lo, y - 0.3), r: rr(0.025, 0.06) }) }
  const TH = threads(scene, TL, PM(0xf8f8f6, { side: THREE.DoubleSide, bump: 0.5 }))
  // offcuts on the table
  seed(9); for (let i = 0; i < 26; i++) { const r = rr(0.03, 0.06), m = new THREE.Mesh(new THREE.CircleGeometry(r, 10).rotateX(-Math.PI / 2), white); m.position.set(rr(-6, 6), -0.115, rr(5, 7.5)), (m.receiveShadow = true), scene.add(m) }
  for (let i = 0; i < 5; i++) { const s = [], n = 5 + Math.floor(rr(4)); for (let k = 0; k < n; k++) s.push([Math.cos((k / n) * TAU) * rr(0.15, 0.4), Math.sin((k / n) * TAU) * rr(0.1, 0.3)]); const c = card(torn(s, { amp: 0.02 }), [white, PM(0x30385e), forest][i % 3], coreL, 0.012), g = new THREE.Group(); g.rotation.x = -Math.PI / 2, g.add(c), g.position.set(rr(-6, 6) + (i % 2 ? 4 : -4) * 0, -0.1, rr(5.2, 7.5)), (g.rotation.z = rr(TAU)), scene.add(g) }

  // ---- the book's schedule: closed, opening (with a little overshoot, settling), open, closing
  const sched = p => { if (p < 0.12 || p > 0.93) return 0; if (p < 0.32) { const q = (p - 0.12) / 0.2; return (Math.PI / 2) * (1 + 2.2 * (q - 1) ** 3 + 1.2 * (q - 1) ** 2) * smooth(Math.min(1, q * 1.3)) } if (p < 0.76) return Math.PI / 2; return (Math.PI / 2) * (1 - smooth((p - 0.76) / 0.17)) }
  let th = 0, ov = null
  const pose = theta => {
    back.rotation.x = -theta, (back.position.y = 0.26 * Math.cos(theta))
    const b = V(0, Math.sin(theta), Math.cos(theta)), n = V(0, Math.cos(theta), -Math.sin(theta))
    for (const F of FOLDS) {
      F.g.position.set(0, 0, F.d).addScaledVector(n, F.eps), (F.g.rotation.x = -theta)
      for (const T of F.tabs) T.t.scale.z = Math.max(0.01, F.d), T.t.position.set(T.x, T.a * b.y + F.eps * n.y - 0.006, T.a * b.z + F.d / 2 - F.eps * Math.sin(theta) * 0.5)
    }
  }
  const cam = rig([
    { p: [0.6, 8.5, 9.8], l: [0, 0.2, 2.3], w: 0.14, hold: 0.3 },
    { p: [0.7, 0.42, 7.4], l: [0, 1.0, 1.4], w: 0.2, hold: 0.35 },
    { p: [-2.2, 2.6, 10.5], l: [0, 1.5, 1.5], w: 0.2 },
    { p: [0.3, 11.5, 6.0], l: [0, 0.6, 1.9], w: 0.2 },
    { p: [7.0, 1.1, 6.6], l: [0, 1.1, 1.6], w: 0.26 },
  ], { mouse: 0.5 })
  const bok = dof(composer, scene, camera, { aperture: 0.005, maxblur: 0.009 })

  const ray = new THREE.Raycaster(), box = new THREE.Box3(V(-W / 2 - 0.2, -0.2, -0.3), V(W / 2 + 0.2, 4.8, D + 0.2))
  renderer.domElement.addEventListener('pointerdown', () => {
    if (!pointer.active) return
    ray.setFromCamera(pointer, camera)
    if (ray.ray.intersectsBox(box)) { ov = { open: th < 0.8, t: performance.now() / 1000 }; return }
    TH.puff(ray.ray.at(6, V()), ray.ray.direction, 2.2)
  })

  let lastT = 0
  return t => {
    const ts = stop(t), p = (ts / LOOP) % 1, fi = frameOf(t, LOOP), dt = Math.min(0.1, Math.max(0, ts - lastT)); lastT = ts
    if (REC) th = sched(p)
    else { const now = performance.now() / 1000, tgt = ov && now - ov.t < 14 ? (ov.open ? Math.PI / 2 : 0) : sched(p); th += Math.max(-dt * 1.4, Math.min(dt * 1.4, tgt - th)); if (ov && now - ov.t >= 14) ov = null }
    pose(th)
    const r = cam(camera, p)
    bok.uniforms.focus.value = r.dist
    TH.update(p, fi)
    for (const F of FOLDS) F.inner.position.set((hash(fi * 7 + F.d * 97) - 0.5) * 0.008, (hash(fi * 3 + F.d * 51) - 0.5) * 0.006, 0)
    const q = (p - 0.38) / 0.32; sled.visible = q > 0 && q < 1 && th > 1.2
    if (sled.visible) { const x = 3.1 - 5.6 * Math.pow(q, 1.6), e = 0.02; sled.position.x = x, (sled.position.y = slope(x) - 0.01), (sled.rotation.z = Math.atan2(slope(x + e) - slope(x - e), 2 * e)) }
    const open = Math.sin(th)
    WIN.forEach((w, i) => { const fl = w.base * (0.92 + 0.08 * hash(fi * 13 + i)); w.tm.color.setHex(0xffa040).multiplyScalar(1.7 * fl), (w.L.intensity = 0.13 * fl * (0.15 + 0.85 * open)), (w.L.position.z = 0.05 + 0.25 * open) })
  }
}, { loop: LOOP, eye: [0, 3, 12], fog: 0.006, bloom: 0.6, poster: 0.55, parallax: 0 })
