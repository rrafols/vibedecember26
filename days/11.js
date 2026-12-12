import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// skaters: an old town square on a snowy night, a skating rink laid out on the cobbles, a tall fir by the town hall hung
// with fairy lights and glass, strings of bulbs slung across the square between the gables, the windows round it lit
// here and there. Day 11, eleven lights: eleven skaters out on the ice, each with a lantern on a pole. They skate the rink
// the way people do: round, anticlockwise, in lanes; the quick ones pull out to pass the slow ones; a couple hand in hand;
// a child who wobbles and now and then sits down hard and gets up again; one who skates backwards; one crouched low and
// fast; one in the middle practising spins. Their blades leave cuts in the ice that glow where a lantern passes and fade.
// The lanterns swing on their poles with every push and turn; on the black ice everything stands upside down as well.
// Click a skater: they spin. Click the ice: everyone gathers round the spot (click again: back to skating).
// Click the tree: its lights change their dance.
const LOOP = 30, N = 11, ICE = -1.6, RA = 8, RB = 5, LT = 0.44, LS = 0.44, FOOT = 0.14
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const cl = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), lerp = (a, b, t) => a + (b - a) * t
const tint = (g, c) => { if (g.index) g = g.toNonIndexed(); const n = g.attributes.position.count, a = new Float32Array(n * 3), cc = new THREE.Color(c).multiplyScalar(0.42); for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }
const box = (w, h, d, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c)

go('skaters', ({ scene, camera, renderer }) => {
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color('#ffd49a'), 0.5)
  // a night square: the stage's moon and sky turned right down, so the lanterns (and the tree, the windows) carry it
  scene.children.forEach(o => { if (o.isDirectionalLight) o.intensity *= 0.22; if (o.isHemisphereLight) o.intensity *= 0.5 }), (scene.environmentIntensity = 0.12)
  const fogU = { fogC: { value: scene.fog.color }, fogD: { value: scene.fog.density } }
  const FOG = 'uniform vec3 fogC; uniform float fogD; vec3 fogged(vec3 c, vec3 P){ float z = length(P - cameraPosition); return mix(c, fogC, 1. - exp(-fogD * fogD * z * z)); }'

  // ================= the square: cobbles with snow in the joints, a hole for the rink =================
  const cob = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), cg = cob.getContext('2d')
  cg.fillStyle = '#d8dee8', cg.fillRect(0, 0, 512, 512)
  for (let row = 0; row < 16; row++) for (let k = -1; k < 17; k++) { const x = k * 32 + (row % 2) * 16 + R(-3, 3), y = row * 32 + R(-2, 2), s = R(0.22, 0.42) * 255 | 0; cg.fillStyle = `rgb(${s * 0.9 | 0},${s * 0.92 | 0},${s})`, cg.beginPath(), cg.roundRect(x + 2, y + 2, R(25, 29), R(25, 29), 7), cg.fill() }
  for (let k = 0; k < 90; k++) { cg.fillStyle = `rgba(220,228,240,${R(0.2, 0.7)})`, cg.beginPath(), cg.ellipse(R(512), R(512), R(10, 60), R(6, 30), R(TAU), 0, TAU), cg.fill() }
  const cobT = new THREE.CanvasTexture(cob); cobT.wrapS = cobT.wrapT = THREE.RepeatWrapping, cobT.repeat.set(14, 10), (cobT.colorSpace = THREE.SRGBColorSpace), (cobT.anisotropy = 8)
  const gs = new THREE.Shape(); gs.moveTo(-40, -30), gs.lineTo(40, -30), gs.lineTo(40, 30), gs.lineTo(-40, 30), gs.lineTo(-40, -30)
  const hole = new THREE.Path(); hole.absellipse(0, 0, RA + 0.2, RB + 0.2, 0, TAU, true), gs.holes.push(hole)
  const gg = new THREE.ShapeGeometry(gs, 64), gp = gg.attributes.position, guv = new Float32Array(gp.count * 2)
  for (let i = 0; i < gp.count; i++) guv.set([gp.getX(i) / 80 + 0.5, gp.getY(i) / 60 + 0.5], i * 2)
  gg.setAttribute('uv', new THREE.BufferAttribute(guv, 2)), gg.rotateX(-Math.PI / 2)
  const ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: cobT, roughness: 0.85, color: 0x4a505c })); ground.position.y = ICE - 0.02, scene.add(ground)

  // ================= the buildings: three rows of tall narrow houses round the square, and the town hall =================
  const WALL = [], ROOF = [], SNOW = [], WIN = [], EAVE = []   // WIN: { M, w, h, lit, seed, shop }
  const WC = ['#8a6a5a', '#6a7480', '#9a8a6a', '#7a5a50', '#5a6a5a', '#8a7a8a', '#a08a70', '#6a5a4a'].map(c => '#' + new THREE.Color(c).lerp(new THREE.Color('#5e6a84'), 0.35).getHexString()), STONE = '#8a8478', WOOD = '#3a2a22'
  const house = (M, W, F, style, c) => {
    const fh = 3.1, gh = 4.2, H = gh + F * fh, D = 9, parts = [], roof = [], snow = []
    parts.push(box(W, H, D, W / 2, H / 2, -D / 2, c))
    parts.push(box(W + 0.1, 0.35, 0.35, W / 2, gh, 0.1, STONE), box(W + 0.3, 0.5, 0.5, W / 2, H - 0.1, 0.15, STONE), box(0.3, H, 0.12, 0.15, H / 2, 0.05, STONE), box(0.3, H, 0.12, W - 0.15, H / 2, 0.05, STONE))
    snow.push(box(W + 0.3, 0.08, 0.45, W / 2, H + 0.19, 0.18, '#e8eef6'))
    // the shop below: big windows and a door, an awning on some
    const nb = Math.max(1, Math.floor(W / 2.3)), bw = W / nb
    for (let b = 0; b < nb; b++) {
      const x = bw * (b + 0.5), door = b === nb - 1 && nb > 1
      parts.push(box(bw * 0.8 + 0.2, 0.18, 0.25, x, 3.4, 0.08, STONE))
      WIN.push({ M: M.clone().multiply(new THREE.Matrix4().makeTranslation(x, door ? 1.35 : 1.9, 0.02)), w: bw * 0.72, h: door ? 2.7 : 2.4, lit: R() < 0.55 ? 1 : 0, seed: R(), shop: 1 })
      if (style % 3 === 0) parts.push(box(bw * 0.9, 0.06, 1.1, x, 3.7, 0.55, ['#6a2020', '#204a3a', '#3a3a5a'][b % 3]))
    }
    // upper floors: windows with sills and lintels, shutters on some, a balcony
    const nw = Math.max(2, Math.floor(W / 1.6)), ww = W / nw, shut = style % 2 === 0
    for (let f = 0; f < F; f++) {
      const y = gh + f * fh + 1.55
      if (f) parts.push(box(W, 0.12, 0.12, W / 2, gh + f * fh, 0.06, STONE))
      for (let k = 0; k < nw; k++) {
        const x = ww * (k + 0.5), w = Math.min(0.95, ww * 0.55), h = f === F - 1 ? 1.4 : 1.8
        parts.push(box(w + 0.2, 0.12, 0.22, x, y - h / 2 - 0.06, 0.1, STONE), box(w + 0.16, 0.18, 0.12, x, y + h / 2 + 0.09, 0.06, STONE))
        snow.push(box(w + 0.2, 0.04, 0.2, x, y - h / 2 + 0.02, 0.12, '#e8eef6'))
        if (shut) parts.push(box(w * 0.5, h, 0.05, x - w * 0.78, y, 0.04, '#2a3a2e'), box(w * 0.5, h, 0.05, x + w * 0.78, y, 0.04, '#2a3a2e'))
        WIN.push({ M: M.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, 0.015)), w, h, lit: R() < 0.32 ? 1 : 0, seed: R(), shop: 0 })
      }
      if (f === 0 && style % 4 === 1) { parts.push(box(W * 0.7, 0.12, 0.8, W / 2, gh + 0.5, 0.4, STONE)); for (let k = 0; k <= 14; k++) parts.push(box(0.03, 0.8, 0.03, W * 0.15 + (W * 0.7 * k) / 14, gh + 0.95, 0.78, '#1a1a1a')); parts.push(box(W * 0.7, 0.04, 0.05, W / 2, gh + 1.35, 0.78, '#1a1a1a')); snow.push(box(W * 0.7, 0.05, 0.8, W / 2, gh + 0.59, 0.4, '#e8eef6')) }
    }
    // the roof: pitched toward the square, or a stepped gable facing it
    if (style % 2) {
      const pr = new THREE.Shape(); pr.moveTo(0.4, 0), pr.lineTo(-D - 0.2, 0), pr.lineTo(-D / 2, D * 0.42), pr.lineTo(0.4, 0)
      roof.push(tint(new THREE.ExtrudeGeometry(pr, { depth: W + 0.2, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(W + 0.1, H, 0), '#3a3030'))
      const sn = new THREE.Shape(); sn.moveTo(0.45, 0.05), sn.lineTo(-D / 2 + 0.2, D * 0.42 - 0.05 + 0.12), sn.lineTo(-D / 2, D * 0.42 + 0.12), sn.lineTo(0.45, 0.17)
      snow.push(tint(new THREE.ExtrudeGeometry(sn, { depth: W + 0.25, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(W + 0.12, H, 0), '#e8eef6'))
      for (let k = 0; k < Math.floor(W / 2.2); k++) { const x = 1.1 + k * 2.2; parts.push(box(0.9, 1.0, 0.9, x, H + 1.6, -1.6, c)), WIN.push({ M: M.clone().multiply(new THREE.Matrix4().makeTranslation(x, H + 1.6, -1.14)), w: 0.5, h: 0.6, lit: R() < 0.3 ? 1 : 0, seed: R(), shop: 0 }), snow.push(box(1.0, 0.1, 1.0, x, H + 2.15, -1.6, '#e8eef6')) }
    } else {
      const st = 5, sh = W * 0.12
      for (let k = 0; k < st; k++) { const w = W * (1 - k / st), y = H + k * sh; parts.push(box(w, sh, 0.5, W / 2, y + sh / 2, -0.1, c)), snow.push(box(w + 0.1, 0.07, 0.55, W / 2, y + sh + 0.035, -0.1, '#e8eef6')) }
      roof.push(box(W * 0.9, W * 0.5, D - 0.6, W / 2, H + W * 0.22, -D / 2 - 0.3, '#2a2626'))
      WIN.push({ M: M.clone().multiply(new THREE.Matrix4().makeTranslation(W / 2, H + sh * 1.8, 0.16)), w: 0.55, h: 0.8, lit: R() < 0.4 ? 1 : 0, seed: R(), shop: 0 })
    }
    if (R() < 0.7) { const x = R(0.8, W - 0.8); parts.push(box(0.6, 1.8, 0.6, x, H + 2.5, -D * 0.6, '#5a4a44')), snow.push(box(0.7, 0.1, 0.7, x, H + 3.42, -D * 0.6, '#e8eef6')) }
    const ap = g => g.applyMatrix4(M)
    EAVE.push({ a: V(0.2, H - 0.42, 0.45).applyMatrix4(M), b: V(W - 0.2, H - 0.42, 0.45).applyMatrix4(M), c: style % 3 })
    WALL.push(...parts.map(ap)), ROOF.push(...roof.map(ap)), SNOW.push(...snow.map(ap))
  }
  const row = (x0, z0, ang, len, skip) => {
    let u = 0, k = 0
    while (u < len - 2) {
      const W = Math.min(R(4.2, 6.8), len - u); if (skip && u + W > skip[0] && u < skip[1]) { u = skip[1]; continue }
      const M = new THREE.Matrix4().makeTranslation(x0 + Math.cos(ang) * u, ICE - 0.02, z0 - Math.sin(ang) * u).multiply(new THREE.Matrix4().makeRotationY(ang))
      house(M, W, 3 + Math.floor(R(3)), k + Math.floor(R(4)), WC[Math.floor(R(WC.length))]); u += W, k++
    }
  }
  row(-24, -17, 0, 48, [19, 29])            // the back, with a gap for the town hall
  row(-18.5, 12, Math.PI / 2, 29)           // the left side, facing in
  row(18.5, -17, -Math.PI / 2, 29)          // the right
  // the town hall: wider, taller, arcaded, a clock tower with the time on it
  {
    const M = new THREE.Matrix4().makeTranslation(-5, ICE - 0.02, -18.5), W = 10, H = 15, c = '#9a8c78', parts = []
    parts.push(box(W, H, 10, W / 2, H / 2, -5, c), box(W + 0.4, 0.6, 0.6, W / 2, H, 0.2, STONE), box(W + 0.4, 0.5, 0.5, W / 2, 5, 0.15, STONE))
    for (let k = 0; k < 5; k++) { const x = 1 + k * 2; parts.push(box(0.5, 4.6, 0.5, x - 1, 2.3, 0.25, STONE)); WIN.push({ M: M.clone().multiply(new THREE.Matrix4().makeTranslation(x, 2.2, 0.02)), w: 1.3, h: 3.2, lit: 1, seed: R(), shop: 1 }) }
    parts.push(box(0.5, 4.6, 0.5, W, 2.3, 0.25, STONE))
    for (let f = 0; f < 3; f++) for (let k = 0; k < 5; k++) WIN.push({ M: M.clone().multiply(new THREE.Matrix4().makeTranslation(1 + k * 2, 7 + f * 2.8, 0.015)), w: 1.0, h: 2.0, lit: f === 0 ? 1 : R() < 0.3 ? 1 : 0, seed: R(), shop: 0 })
    parts.push(box(3.6, 9, 3.6, W / 2, H + 4.5, -3, c), box(4, 0.4, 4, W / 2, H + 9, -3, STONE))
    const spire = new THREE.ConeGeometry(2.9, 6, 4).rotateY(Math.PI / 4).translate(W / 2, H + 12.2, -3)
    WALL.push(...parts.map(g => g.applyMatrix4(M))), ROOF.push(tint(spire, '#2a3a38').applyMatrix4(M)), SNOW.push(box(W + 0.5, 0.12, 0.7, W / 2, H + 0.36, 0.2, '#e8eef6').applyMatrix4(M))
    // the clock: a pale face lit from within, the hands telling the real time (recorded: 23:11)
    const face = new THREE.Mesh(new THREE.CircleGeometry(1.25, 48), new THREE.ShaderMaterial({ uniforms: { ink: U.ink },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 ink; varying vec2 vUv; void main(){ vec2 q = vUv - .5; float r = length(q) * 2., a = atan(q.y, q.x); float tick = step(.82, r) * step(r, .93) * step(.96, cos(a * 12.)); vec3 c = vec3(1., .93, .78) * (.55 - .2 * r) - vec3(tick) * .5; c *= 1. - smoothstep(.95, 1., r) * .8; gl_FragColor = vec4(c, 1.); }' }))
    face.position.set(0, H + 5.2, -1.18).applyMatrix4(M), scene.add(face)
    const hand = (L, w) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, L, 0.03).translate(0, L / 2 - 0.1, 0), new THREE.MeshBasicMaterial({ color: 0x14100c })); m.position.copy(face.position).add(V(0, 0, 0.03)), scene.add(m); return m }
    var hourH = hand(0.7, 0.09), minH = hand(1.05, 0.06)
  }
  const bmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
  scene.add(new THREE.Mesh(mergeGeometries(WALL), bmat), new THREE.Mesh(mergeGeometries(ROOF), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 })), new THREE.Mesh(mergeGeometries(SNOW), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })))
  // windows: glass, dark (the sky and the square in it) or lit from inside (lamps, curtains, a television's flicker)
  const wg = new THREE.PlaneGeometry(1, 1), wm = new THREE.ShaderMaterial({ uniforms: { ...U, ...fogU },
    vertexShader: 'attribute vec4 wd; varying vec2 vUv; varying vec4 vD; varying vec3 vW; void main(){ vUv = uv; vD = wd; vec4 w = modelMatrix * instanceMatrix * vec4(position * vec3(wd.xy, 1.), 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: noise + FOG + `uniform float time; uniform vec3 haze, ink; varying vec2 vUv; varying vec4 vD; varying vec3 vW;
      float h1(float x){ return fract(sin(x * 91.7) * 43758.5); }
      void main(){ vec2 q = vUv; float lit = floor(vD.z), seed = fract(vD.z) * 10., shop = vD.w;
        float mull = shop > .5 ? step(.97, fract(q.x * 2.)) : max(step(.47, q.x) * step(q.x, .53), step(.62, q.y) * step(q.y, .67));
        vec3 dark = mix(vec3(.01, .015, .03), haze * .08, q.y) + ink * .03 * step(.6, snoise(vec3(q * 3., seed)));
        vec3 lamp = mix(vec3(1., .5, .2), vec3(1., .72, .42), h1(seed)) * (shop > .5 ? .3 : .26);
        float curtain = shop > .5 ? 0. : smoothstep(.18, .1, q.x) + smoothstep(.82, .9, q.x);
        vec3 inside = lamp * (.5 + .6 * smoothstep(0., 1., 1. - abs(q.x - .5) * 1.4) * smoothstep(-.2, .9, q.y)) * (1. - curtain * .55);
        if (h1(seed + 3.) > .85) inside *= .7 + .3 * sin(time * 9. + seed * 20.) * sin(time * 3.1 + seed);   // the telly
        if (shop > .5) inside += lamp * .4 * step(.7, snoise(vec3(q.x * 6., q.y * 2., seed))) * step(q.y, .45);   // goods in the window
        vec3 c = mix(dark, inside, lit) * (1. - mull * .85);
        gl_FragColor = vec4(fogged(c, vW), 1.); }` })
  const wins = new THREE.InstancedMesh(wg, wm, WIN.length), wd = new Float32Array(WIN.length * 4)
  WIN.forEach((w, i) => { wins.setMatrixAt(i, w.M), wd.set([w.w, w.h, w.lit + w.seed * 0.0999, w.shop], i * 4) })
  wg.setAttribute('wd', new THREE.InstancedBufferAttribute(wd, 4)), scene.add(wins)

  // ================= strings of bulbs slung across the square =================
  const BUL = [], wire = []
  const sling = (a, b, sag, n) => { for (let k = 0; k <= n; k++) { const u = k / n, p = a.clone().lerp(b, u); p.y -= sag * Math.sin(Math.PI * u); BUL.push({ p, c: k % 4, s: R() }), wire.push(p) } }
  sling(V(-18.5, 5.6, -12), V(18.5, 6.0, -9), 1.4, 46), sling(V(-18.5, 6.0, -4), V(18.5, 5.5, -14), 1.8, 50), sling(V(-18.5, 5.4, 3), V(18.5, 5.8, -3), 1.6, 46), sling(V(-10, 7.0, -17), V(-18.5, 6.0, 6), 1.0, 30), sling(V(10, 7.0, -17), V(18.5, 6.0, 6), 1.0, 30)
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BUL.flatMap(b => b.p.toArray())), 3)), bg.setAttribute('k', new THREE.BufferAttribute(new Float32Array(BUL.flatMap(b => [b.c, b.s])), 2))
  scene.add(Object.assign(new THREE.Points(bg, new THREE.ShaderMaterial({ uniforms: { ...U, ...fogU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec2 k; uniform float phase; uniform vec2 res; uniform vec3 accent, haze; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.16 * res.y / (2. * .3153 * -mv.z), 1.5);
        vec3 c = k.x < .5 ? vec3(1., .75, .45) : k.x < 1.5 ? accent : k.x < 2.5 ? vec3(.9, .85, .6) : mix(haze, accent, .3);
        vC = c * (.45 + .1 * sin(phase * 6.2831853 * 3. + k.y * 30.)); }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * (exp(-r * r * 30.) * 2.5 + exp(-r * r * 5.) * .25), 1.); }' })), { frustumCulled: false }))
  for (let s = 0, o = 0; s < 5; s++) { const n = [47, 51, 47, 31, 31][s]; scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(wire.slice(o, o + n)), new THREE.LineBasicMaterial({ color: 0x0a0a0a }))); o += n }

  // ================= the tree: a tall fir in whorls of drooping boughs, snow on them, fairy lights, glass, a star =================
  const TP = V(0, ICE, -8.6), TH = 10.5, TR = 3.4, tree = new THREE.Group(); tree.position.copy(TP), scene.add(tree)
  tree.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, TH, 10).translate(0, TH / 2, 0), new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 1 })))
  const BO = []
  for (let w = 0; w < 26; w++) { const y = 0.9 + (w / 26) * (TH - 1.4), r = TR * Math.pow(1 - (y - 0.6) / (TH - 0.6), 0.95) + 0.25, nb = Math.max(5, Math.round(r * 5)); for (let k = 0; k < nb; k++) BO.push({ y, r: r * R(0.85, 1.1), a: (k / nb) * TAU + w * 0.7 + R(-0.15, 0.15), droop: R(0.35, 0.6) }) }
  const bough = new THREE.ConeGeometry(0.32, 1, 7, 1).translate(0, 0.5, 0).rotateX(Math.PI / 2).scale(1, 0.45, 1)   // along +z, flattened
  const bm = new THREE.InstancedMesh(bough, new THREE.MeshStandardMaterial({ color: 0x14301e, roughness: 0.9 }), BO.length), sb = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5a6270, roughness: 0.75 }), BO.length)
  const qq = new THREE.Quaternion(), ee = new THREE.Euler(), mm = new THREE.Matrix4()
  BO.forEach((b, i) => {
    ee.set(b.droop, b.a, 0, 'YXZ'), qq.setFromEuler(ee), bm.setMatrixAt(i, mm.compose(V(0, b.y, 0), qq, V(1 + b.r * 0.15, 1, b.r)))
    const m = V(Math.sin(b.a) * b.r * 0.55, b.y - Math.sin(b.droop) * b.r * 0.55 + 0.08, Math.cos(b.a) * b.r * 0.55); sb.setMatrixAt(i, mm.compose(m, qq.setFromEuler(ee.set(0, b.a, 0)), V(0.14, 0.04, b.r * 0.22)))
  })
  tree.add(bm, sb)
  const BAU = 90, bau = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshStandardMaterial({ metalness: 0.9, roughness: 0.12 }), BAU), BC = ['#b01828', '#d0a040', '#c0c8d0', '#' + new THREE.Color(C.accent).multiplyScalar(0.55).getHexString()]
  for (let i = 0; i < BAU; i++) { const y = R(0.9, TH - 1.6), r = (TR * Math.pow(1 - (y - 0.6) / (TH - 0.6), 0.95) + 0.25) * 0.82, a = R(TAU); bau.setMatrixAt(i, mm.compose(V(Math.sin(a) * r, y - 0.25, Math.cos(a) * r), qq.identity(), V(1, 1, 1).multiplyScalar(R(0.7, 1.3)))), bau.setColorAt(i, new THREE.Color(BC[i % 4])) }
  tree.add(bau)
  const sh = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + Math.PI / 2, r = k % 2 ? 0.22 : 0.55; k ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r) }
  const star = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03 }).translate(0, 0, -0.06), new THREE.MeshStandardMaterial({ color: 0xffd080, emissive: 0xffb040, emissiveIntensity: 1.6, metalness: 0.6, roughness: 0.3 }))
  star.position.y = TH + 0.45, tree.add(star)
  const NF = 1700, fg = new THREE.BufferGeometry(), fp = new Float32Array(NF * 3), fk = new Float32Array(NF * 3)
  for (let i = 0; i < NF; i++) { const u = i / NF, y = 0.8 + u * (TH - 1.2), r = (TR * Math.pow(1 - (y - 0.6) / (TH - 0.6), 0.95) + 0.25) * 0.92 + 0.05, a = u * TAU * 15 + (i % 3) * 2.1 + R(-0.2, 0.2); fp.set([Math.sin(a) * r, y - 0.1 - Math.sin(0.45) * r * 0.25, Math.cos(a) * r], i * 3), fk.set([u, R(), i % 5], i * 3) }
  fg.setAttribute('position', new THREE.BufferAttribute(fp, 3)), fg.setAttribute('k', new THREE.BufferAttribute(fk, 3))
  const TM = { value: 0 }, TMp = { value: 0 }
  const fairy = new THREE.Points(fg, new THREE.ShaderMaterial({ uniforms: { ...U, mode: TM, prev: TMp, mx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 k; uniform float phase, mode, prev, mx; uniform vec2 res; varying vec3 vC;
      float pat(float m, vec3 k, float a){
        if (m < .5) return .55 + .45 * sin(a * 7. + k.y * 40.);                              // a slow shimmer
        if (m < 1.5) return pow(.5 + .5 * sin(k.x * 40. - a * 9.), 6.) * 1.6 + .12;          // running up the spiral
        return step(.93, fract(sin(floor(a * 18. + k.y * 7.) * 12.9 + k.y * 78.2) * 4375.5)) * 2.2 + .15; }   // sparkle
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.13 * res.y / (2. * .3153 * -mv.z), 1.5);
        float a = phase * 6.2831853 * 2.; vec3 c = k.z < 2.5 ? vec3(1., .82, .55) : k.z < 3.5 ? vec3(1., .4, .35) : vec3(.5, .75, 1.);
        vC = c * mix(pat(prev, k, a), pat(mode, k, a), mx) * .75; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * (exp(-r * r * 30.) * 2.5 + exp(-r * r * 6.) * .3), 1.); }' }))
  fairy.frustumCulled = false, tree.add(fairy)
  // the tree's skirt: a ring of snow round its foot, and a little fence
  tree.add(new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 0.25, 32).translate(0, 0.12, 0), new THREE.MeshStandardMaterial({ color: 0x6a7280, roughness: 0.8 })))

  // ================= ambience: more on the tree, lamps round the square, shop light on the snow, icicle lights =================
  // (the eleven lanterns are still the lights that move and the ones you count; these are the town's own glow)
  const sprites = (list, { size = 1, tw = 0, rate = 3 } = {}) => {   // soft glowing points: { p, c, s, w }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(list.flatMap(o => o.p.toArray())), 3))
    g.setAttribute('c', new THREE.BufferAttribute(new Float32Array(list.flatMap(o => [o.c.r, o.c.g, o.c.b])), 3)), g.setAttribute('sw', new THREE.BufferAttribute(new Float32Array(list.flatMap(o => [o.s ?? 1, o.w ?? 0])), 2))
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 c; attribute vec2 sw; uniform float phase; uniform vec2 res; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(${size.toFixed(3)} * sw.x * res.y / (2. * .3153 * -mv.z), 1.5);
          vC = c * (1. - ${tw.toFixed(3)} * (.5 + .5 * sin(phase * 6.2831853 * ${rate.toFixed(1)} + sw.y * 50.))); }`,
      fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * (exp(-r * r * 28.) * 2.2 + exp(-r * r * 4.) * .22), 1.); }' }))
    pts.frustumCulled = false; return pts
  }
  // pools of light on the ground: round (under lamps, round the tree) or a spill thrown out of a shop window
  const PO = [], pool = (x, z, r, c, k) => PO.push({ M: new THREE.Matrix4().makeTranslation(x, ICE - 0.005, z - r).multiply(new THREE.Matrix4().makeScale(2 * r, 1, 2 * r)), c, k, sh: 0 })
  const spill = (M, w, c, k) => { const p = V().applyMatrix4(M), n = V(0, 0, 1).transformDirection(M), a = Math.atan2(n.x, n.z); PO.push({ M: new THREE.Matrix4().makeTranslation(p.x, ICE - 0.005, p.z).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeScale(w * 1.5, 1, 4.2)), c, k, sh: 1 }) }
  const warm = new THREE.Color('#ffbc78'), MA = new THREE.Color(C.accent), MH = new THREE.Color(C.haze), cool = MA.clone().lerp(MH, 0.35)
  const lampC = MA.clone().lerp(MH, 0.45).lerp(new THREE.Color('#ffe8d0'), 0.2)   // the street lamps in the day's colours: cold periwinkle, a breath of warmth left in it
  // -- the tree: big old bulbs in swags round it, a warm light deep inside, a halo in the falling snow, a glow round its foot
  const SW = [], BCOL = ['#ff4a30', '#3dffb0', C.accent, '#ffb020', '#c03cff', '#fff0d0'].map(c => new THREE.Color(c))   // the month's aurora green and solstice magenta among the old reds and golds
  for (let tier = 0; tier < 7; tier++) {
    const y0 = 1.3 + tier * 1.25, rr = (TR * Math.pow(1 - (y0 - 0.6) / (TH - 0.6), 0.95) + 0.25) * 0.98 + 0.1, n = Math.max(4, Math.round(rr * 3))
    for (let k = 0; k < n; k++) for (let j = 0; j <= 5; j++) { const u = j / 5, a = ((k + u) / n) * TAU + tier * 0.5, sag = Math.sin(Math.PI * u) * 0.45; SW.push({ p: V(Math.sin(a) * (rr + sag * 0.15), y0 - sag, Math.cos(a) * (rr + sag * 0.15)).add(TP), c: BCOL[(k * 6 + j + tier) % 6].clone().multiplyScalar(0.55), s: 1, w: (k * 6 + j) % 3 }) }
  }
  scene.add(sprites(SW, { size: 0.24, tw: 0.55, rate: 2 }))
  const treeL = new THREE.PointLight('#ffc894', 5, 0, 1.4); treeL.position.set(0, 4, 0), tree.add(treeL)
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(16, 18), new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float phase; varying vec2 vUv; void main(){ vec2 q = (vUv - vec2(.5, .42)) * vec2(1., 1.25); float r = length(q);
      gl_FragColor = vec4(vec3(1., .78, .55) * (exp(-r * r * 9.) * .05 + exp(-r * r * 40.) * .035) * (.95 + .05 * sin(phase * 6.2831853 * 4.)), 1.); }` }))
  halo.position.copy(TP).add(V(0, 5.2, 0.5)), scene.add(halo)
  pool(TP.x, TP.z, 6.5, warm, 0.5)
  // -- lamps: cast-iron posts round the rink, a four-sided lantern on each, light pooled under it, snow lit as it falls through
  const LAMP = [], IRON = []
  for (let k = 0; k < 10; k++) {
    const a = Math.PI / 2 + ((k + 0.5) / 10) * TAU, x = Math.cos(a) * (RA + 2.6), z = Math.sin(a) * (RB + 2.4)
    if (Math.abs(x) < 4 && z < 0) continue                                                    // not in front of the tree
    if (Math.hypot(x + 12.5, z - 4) < 2.5) continue                                           // nor in the hut
    const hp = V(x, ICE + 3.55, z); LAMP.push(hp)
    IRON.push(new THREE.CylinderGeometry(0.2, 0.26, 0.4, 8).translate(x, ICE + 0.2, z), new THREE.CylinderGeometry(0.05, 0.075, 3.2, 8).translate(x, ICE + 1.8, z), new THREE.TorusGeometry(0.1, 0.02, 4, 10).translate(x, ICE + 3.2, z),
      new THREE.ConeGeometry(0.28, 0.3, 4).rotateY(Math.PI / 4).translate(x, ICE + 3.95, z), new THREE.SphereGeometry(0.05, 6, 4).translate(x, ICE + 4.15, z), new THREE.CylinderGeometry(0.17, 0.12, 0.08, 4).rotateY(Math.PI / 4).translate(x, ICE + 3.25, z))
    pool(x, z, 3.2, lampC, 0.42)
  }
  scene.add(new THREE.Mesh(mergeGeometries(IRON.map(g => (g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ color: 0x14161a, metalness: 0.6, roughness: 0.5 })))
  const lampGlass = new THREE.Mesh(mergeGeometries(LAMP.map(p => new THREE.CylinderGeometry(0.2, 0.13, 0.55, 4, 1).rotateY(Math.PI / 4).translate(p.x, p.y, p.z))), new THREE.MeshBasicMaterial({ color: lampC.clone().multiplyScalar(1.6) }))
  scene.add(lampGlass, sprites(LAMP.map(p => ({ p, c: lampC.clone().multiplyScalar(0.55), s: 1 })), { size: 1.1 }))
  // -- the shops throw their light out across the snow
  WIN.forEach(w => { if (w.shop && w.lit) spill(w.M, w.w, warm, 0.3) })
  // -- icicle lights hanging along the eaves: a row of little bulbs with strands dripping from it
  const ICL = []
  let s2 = 11; const r2 = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647)
  EAVE.forEach((e, i) => {
    if (r2() < 0.3) return
    const L = e.a.distanceTo(e.b), n = Math.floor(L / 0.16), col = e.c === 0 ? warm : e.c === 1 ? cool : new THREE.Color('#fff2d8')
    for (let k = 0; k <= n; k++) { const p = e.a.clone().lerp(e.b, k / n), drip = Math.floor(r2() * 4); for (let d = 0; d <= drip; d++) ICL.push({ p: p.clone().add(V(0, -d * 0.12, 0)), c: col.clone().multiplyScalar(0.32 - d * 0.05), s: 1 - d * 0.15, w: r2() }) }
  })
  scene.add(sprites(ICL, { size: 0.07, tw: 0.5, rate: 5 }))
  // the pools themselves
  const pg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5)
  const pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'attribute vec4 pk; varying vec2 vUv; varying vec4 vK; void main(){ vUv = uv; vK = pk; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vUv; varying vec4 vK; void main(){ float f;
      if (vK.a < .5) { float d = length(vUv - .5) * 2.; f = exp(-d * d * 3.) * (1. - smoothstep(.7, 1., d)); }
      else { float x = vUv.x * 2. - 1., y = vUv.y; f = y * y * (1. - x * x) * smoothstep(0., .15, y); }
      gl_FragColor = vec4(vK.rgb * f, 1.); }` })
  const pools = new THREE.InstancedMesh(pg, pm, PO.length), pk = new Float32Array(PO.length * 4)
  PO.forEach((o, i) => { pools.setMatrixAt(i, o.M), pk.set([o.c.r * o.k * 0.3, o.c.g * o.k * 0.3, o.c.b * o.k * 0.3, o.sh], i * 4) })
  pg.setAttribute('pk', new THREE.InstancedBufferAttribute(pk, 4)), (pools.renderOrder = 0), scene.add(pools)
  // a last strand of bulbs slung low across the front of the square, framing it
  const FR = []; for (let k = 0; k <= 60; k++) { const u = k / 60, p = V(-18.5, 6.4, 8).lerp(V(18.5, 6.8, 6), u); p.y -= 2.4 * Math.sin(Math.PI * u); FR.push({ p, c: [warm, cool, new THREE.Color('#fff0c0')][k % 3].clone().multiplyScalar(0.5), s: 1, w: r2() }) }
  scene.add(sprites(FR, { size: 0.2, tw: 0.15 }), new THREE.Line(new THREE.BufferGeometry().setFromPoints(FR.map(o => o.p)), new THREE.LineBasicMaterial({ color: 0x0a0a0a })))
  const AL = { value: [...LAMP, TP.clone().add(V(0, 4, 0))].slice(0, 12) }; while (AL.value.length < 12) AL.value.push(V(0, -99, 0))
  const ALC = { value: AL.value.map((_, i) => (i < Math.min(LAMP.length, 11) ? lampC : i === Math.min(LAMP.length, 11) ? new THREE.Color(1, 0.7, 0.4) : new THREE.Color(0))) }

  // ================= the rink: black ice (a mirror under a scratched skin), white boards with a wooden rail =================
  const mirror = new Reflector(new THREE.CircleGeometry(1, 96).scale(RA + 0.2, RB + 0.2, 1), { textureWidth: 1024, textureHeight: 1024, color: 0x6a7684 })
  mirror.rotation.x = -Math.PI / 2, (mirror.position.y = ICE - 0.005), scene.add(mirror)
  // the night's skating already in it: rink-wide arcs, anticlockwise, layered
  const cv = Object.assign(document.createElement('canvas'), { width: 2048, height: 1294 }), c2 = cv.getContext('2d')
  c2.fillStyle = '#000', c2.fillRect(0, 0, cv.width, cv.height), c2.lineCap = 'round'
  for (let k = 0; k < 520; k++) { const rho = Math.sqrt(R(0.04, 0.85)), a0 = R(TAU), da = R(0.3, 2.2), jx = R(-0.06, 0.06); c2.strokeStyle = `rgba(255,255,255,${R(0.03, 0.1)})`, (c2.lineWidth = R(0.6, 1.6)); c2.beginPath(); for (let s = 0; s <= 30; s++) { const a = a0 + (da * s) / 30, rr = rho + jx * Math.sin(s * 0.3); const x = (Math.cos(a) * rr * 0.5 + 0.5) * cv.width, y = (Math.sin(a) * rr * 0.5 + 0.5) * cv.height; s ? c2.lineTo(x, y) : c2.moveTo(x, y) } c2.stroke() }
  const scr = new THREE.CanvasTexture(cv)
  // fresh cuts: each blade on the ice draws into a float target, which fades a little every frame
  const rt = new THREE.WebGLRenderTarget(2048, 1294, { type: THREE.HalfFloatType, depthBuffer: false }), oc = new THREE.OrthographicCamera(-RA - 0.2, RA + 0.2, RB + 0.2, -RB - 0.2, -10, 10)
  oc.position.set(0, 5, 0), oc.up.set(0, 0, -1), oc.lookAt(0, 0, 0)
  const rtS = new THREE.Scene(), fade = new THREE.Mesh(new THREE.PlaneGeometry(40, 30).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.004, depthTest: false }))
  const cutG = new THREE.BufferGeometry(), cutP = new Float32Array(N * 2 * 2 * 3); cutG.setAttribute('position', new THREE.BufferAttribute(cutP, 3))
  const cuts = new THREE.LineSegments(cutG, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthTest: false }))
  cuts.frustumCulled = false, (fade.renderOrder = 0), (cuts.renderOrder = 1), rtS.add(fade, cuts)
  const LP = { value: Array.from({ length: N }, () => V(0, -99, 0)) }
  const skin = new THREE.Mesh(new THREE.CircleGeometry(1, 96).scale(RA + 0.2, RB + 0.2, 1), new THREE.ShaderMaterial({ uniforms: { ...U, ...fogU, scr: { value: scr }, cut: { value: rt.texture }, LP, lc: { value: lc }, TP: { value: TP.clone().setY(ICE + 5) } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: noise + FOG + `uniform sampler2D scr, cut; uniform vec3 LP[${N}], lc, haze, ink, TP; varying vec3 vW;
      void main(){ vec2 uv = vec2(vW.x / ${(2 * (RA + 0.2)).toFixed(2)} + .5, -vW.z / ${(2 * (RB + 0.2)).toFixed(2)} + .5);
        float s = texture2D(scr, vec2(uv.x, 1. - uv.y)).r, f = min(texture2D(cut, uv).r, 1.5), rho = length(vW.xz / vec2(${RA.toFixed(1)}, ${RB.toFixed(1)}));
        float fr = .1 + .15 * smoothstep(-.3, .7, snoise(vec3(vW.xz * .5, 1.))) + smoothstep(.85, 1., rho) * .6;      // frost, thicker at the boards
        vec3 l = vec3(0.); for (int i = 0; i < ${N}; i++) { vec3 d = LP[i] - vW; l += lc / (dot(d, d) + .4); }
        vec3 tl = vec3(1., .75, .45) * 1.2 / (dot(TP - vW, TP - vW) + 6.);                                             // the tree's glow on the ice
        vec3 c = mix(haze, ink, .4) * (.02 + .05 * fr) + (l + tl) * (.03 * fr + s * .45 + f * .9) + lc * f * .05;
        gl_FragColor = vec4(fogged(c, vW), clamp(fr * .75 + s * 1.2 + f * 1.2, 0., .95)); }` }))
  skin.rotation.x = -Math.PI / 2, (skin.position.y = ICE), (skin.renderOrder = 1), scene.add(skin)
  // the boards
  const BD = []
  for (let k = 0; k < 72; k++) {
    const a0 = (k / 72) * TAU, a1 = ((k + 1) / 72) * TAU, p0 = V(Math.cos(a0) * (RA + 0.25), 0, Math.sin(a0) * (RB + 0.25)), p1 = V(Math.cos(a1) * (RA + 0.25), 0, Math.sin(a1) * (RB + 0.25))
    const mid = p0.clone().add(p1).multiplyScalar(0.5), L = p0.distanceTo(p1), ang = Math.atan2(p1.x - p0.x, p1.z - p0.z) + Math.PI / 2
    const m = new THREE.Matrix4().makeTranslation(mid.x, ICE, mid.z).multiply(new THREE.Matrix4().makeRotationY(ang))
    if (k === 18 || k === 19) continue                                                                                      // the gate, at the front
    BD.push(box(L + 0.02, 0.95, 0.06, 0, 0.5, 0, '#7a828c').applyMatrix4(m), box(L + 0.04, 0.08, 0.16, 0, 1.0, 0, '#5a3a24').applyMatrix4(m), box(L + 0.02, 0.12, 0.07, 0, 0.08, 0, '#c8a020').applyMatrix4(m))
    if (k % 3 === 0) BD.push(box(0.1, 1.05, 0.1, L / 2, 0.52, 0.04, '#5a6068').applyMatrix4(m))
  }
  scene.add(new THREE.Mesh(mergeGeometries(BD), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })))
  // shovelled snow banked round the outside of the boards
  const bank = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 160).scale(RA + 0.75, RB + 0.75, 4).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6a7280, roughness: 0.85 }))
  bank.position.y = ICE + 0.02, scene.add(bank)
  // benches and a lamp-less little hut for the skate hire, by the gate
  const HUT = [box(2.6, 2.4, 1.8, 0, 1.2, 0, '#5a3020'), box(3.0, 0.15, 2.2, 0, 2.5, 0, '#e8eef6'), box(1.4, 0.8, 0.05, 0, 1.4, 0.92, '#140c08')]
  const hut = new THREE.Mesh(mergeGeometries(HUT), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })); hut.position.set(-12.5, ICE, 4), (hut.rotation.y = 0.6), scene.add(hut)

  // ================= snow =================
  const NS = 2600, sg = new THREE.BufferGeometry(), sf = new Float32Array(NS * 4)
  for (let i = 0; i < NS; i++) sf.set([R(-16, 16), R(), R(-14, 10), Math.floor(R(1, 4))], i * 4)
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3)), sg.setAttribute('f', new THREE.BufferAttribute(sf, 4))
  scene.add(Object.assign(new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { ...U, LP, AL, ALC, lc: { value: lc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 f; uniform float phase; uniform vec2 res; uniform vec3 LP[${N}], AL[12], ALC[12], lc, haze; varying vec3 vC;
      void main(){ float H = 14., y = ${ICE.toFixed(2)} + H - mod((phase * f.w + f.y) * H, H); vec3 p = vec3(f.x + sin(phase * 6.283 * f.w + f.y * 30.) * .3, y, f.z + cos(phase * 6.283 * 2. + f.x) * .2);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.04 * res.y / (2. * .3153 * -mv.z), 1.2);
        vec3 c = haze * .06; for (int i = 0; i < ${N}; i++) { vec3 d = LP[i] - p; c += lc * .03 / (dot(d, d) + .08); } for (int i = 0; i < 12; i++) { vec3 d = AL[i] - p; c += ALC[i] * .05 / (dot(d, d) + .3); } vC = c; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false }))

  // ================= the skaters =================
  // rig: root (on the ice, yaw) > tilt (leans into the turn) > hips (height, sway) > spine (forward lean, twist) > chest > neck > head;
  // shoulders > elbows > hands; hips > knees > ankles > boots and blades. One hand holds a pole; the lantern hangs off its top.
  const skinM = new THREE.MeshStandardMaterial({ color: 0xc89a84, roughness: 0.7 }), bladeM = new THREE.MeshStandardMaterial({ color: 0xd8e0e8, metalness: 1, roughness: 0.15 }), bootM = [new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0x1a1414, roughness: 0.4 })]
  const COAT = ['#7a1e24', '#1e3a5a', '#2a2a2e', '#5a6a3a', '#8a6a3a', '#3a2a4a', '#b0a898', '#24443e', '#6a2a4a', '#2e3a62', '#4a3020'], HAT = ['#c8a040', '#e8e8e8', '#a02030', '#2a6a8a', '#e07830', '#5a8a4a'], PANTS = ['#1a1a22', '#2a2a34', '#3a3028', '#141820']
  const lath = (pts, seg = 16) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg)
  const G = {
    torso: lath([[0.001, -0.02], [0.15, 0], [0.165, 0.12], [0.185, 0.28], [0.19, 0.38], [0.17, 0.47], [0.1, 0.55], [0.06, 0.6], [0.001, 0.61]]),
    skirt: lath([[0.155, 0.04], [0.18, -0.1], [0.215, -0.3], [0.2, -0.31]], 18), pelvis: new THREE.SphereGeometry(0.15, 14, 10).scale(1, 0.75, 0.85),
    head: new THREE.SphereGeometry(0.105, 18, 14).scale(1, 1.08, 1.02), nose: new THREE.SphereGeometry(0.018, 6, 4).translate(0, -0.01, 0.1),
    beanie: new THREE.SphereGeometry(0.115, 16, 10, 0, TAU, 0, Math.PI / 2), cuff: new THREE.TorusGeometry(0.108, 0.025, 6, 18).rotateX(Math.PI / 2), pom: new THREE.SphereGeometry(0.045, 8, 6),
    hair: new THREE.SphereGeometry(0.112, 14, 10, 0, TAU, 0, Math.PI * 0.62).rotateX(-0.5), muff: new THREE.SphereGeometry(0.04, 8, 6), band: new THREE.TorusGeometry(0.11, 0.008, 4, 16, Math.PI).rotateY(Math.PI / 2),
    scarf: new THREE.TorusGeometry(0.075, 0.035, 6, 14).rotateX(Math.PI / 2), tail: new THREE.BoxGeometry(0.07, 0.22, 0.025).translate(0, -0.11, 0),
    uarm: new THREE.CapsuleGeometry(0.05, 0.2, 4, 8).translate(0, -0.14, 0), farm: new THREE.CapsuleGeometry(0.044, 0.18, 4, 8).translate(0, -0.13, 0), mitt: new THREE.SphereGeometry(0.045, 8, 6).scale(1, 1.3, 0.8).translate(0, -0.03, 0),
    thigh: new THREE.CapsuleGeometry(0.068, LT - 0.12, 4, 8).translate(0, -LT / 2, 0), shin: new THREE.CapsuleGeometry(0.052, LS - 0.12, 4, 8).translate(0, -LS / 2, 0),
    boot: new THREE.CapsuleGeometry(0.05, 0.13, 4, 8).rotateX(Math.PI / 2).translate(0, -0.055, 0.03), cuffB: new THREE.CylinderGeometry(0.058, 0.055, 0.09, 10).translate(0, -0.0, 0),
    blade: new THREE.BoxGeometry(0.007, 0.03, 0.32).translate(0, -FOOT + 0.015, 0.035), stand: new THREE.BoxGeometry(0.01, 0.04, 0.03),
    pole: new THREE.CylinderGeometry(0.011, 0.013, 1.0, 6).translate(0, 0.5, 0), hook: new THREE.TorusGeometry(0.04, 0.006, 4, 10, Math.PI).translate(0.04, 0, 0),
    lanTop: new THREE.ConeGeometry(0.075, 0.07, 6).translate(0, -0.06, 0), lanBase: new THREE.CylinderGeometry(0.065, 0.065, 0.025, 6).translate(0, -0.26, 0),
    lanGlass: new THREE.CylinderGeometry(0.06, 0.06, 0.17, 6, 1, true).translate(0, -0.17, 0), lanBar: new THREE.BoxGeometry(0.008, 0.17, 0.008), flame: new THREE.SphereGeometry(0.025, 8, 6).scale(1, 1.7, 1).translate(0, -0.17, 0),
  }
  const ROLE = ['spinner', 'lead', 'follow', 'child', 'back', 'skate', 'skate', 'skate', 'fast', 'skate', 'skate']
  const mk = (g, m, p) => { const o = new THREE.Mesh(g, m); if (p) o.position.copy(p); return o }
  const grp = (parent, p) => { const o = new THREE.Group(); if (p) o.position.copy(p); parent.add(o); return o }
  const SK = ROLE.map((role, i) => {
    const k = role === 'child' ? 0.62 : R(0.86, 1.0), coat = new THREE.MeshStandardMaterial({ color: COAT[i], roughness: 0.85 }), pants = new THREE.MeshStandardMaterial({ color: PANTS[i % 4], roughness: 0.9 })
    const hatM = new THREE.MeshStandardMaterial({ color: HAT[i % HAT.length], roughness: 0.95 }), scarfM = new THREE.MeshStandardMaterial({ color: HAT[(i + 3) % HAT.length], roughness: 0.95 }), hairM = new THREE.MeshStandardMaterial({ color: ['#2a1a10', '#6a4a2a', '#b08a5a', '#141010'][i % 4], roughness: 0.8 })
    const root = new THREE.Group(); root.scale.setScalar(k), scene.add(root)
    const tilt = grp(root), hips = grp(tilt), spine = grp(hips, V(0, 0.06, 0)), chest = grp(spine), neck = grp(chest, V(0, 0.58, 0)), head = grp(neck, V(0, 0.12, 0))
    hips.add(mk(G.pelvis, pants)), chest.add(mk(G.torso, coat)); if (role !== 'fast') hips.add(mk(G.skirt, coat))
    neck.add(mk(G.scarf, scarfM, V(0, -0.02, 0))); const tail = grp(neck, V(0.05, -0.02, -0.06)); tail.add(mk(G.tail, scarfM)); const tail2 = grp(tail, V(0, -0.21, 0)); tail2.add(mk(G.tail, scarfM))
    head.add(mk(G.head, skinM), mk(G.nose, skinM), mk(G.hair, hairM, V(0, 0.005, -0.005)))
    const hat = i % 3
    if (hat === 0) head.add(mk(G.beanie, hatM, V(0, 0.03, 0)), mk(G.cuff, hatM, V(0, 0.035, 0)), mk(G.pom, hatM, V(0, 0.15, 0)))
    else if (hat === 1) head.add(mk(G.band, hatM, V(0, 0.02, 0)), mk(G.muff, hatM, V(0.105, -0.01, 0)), mk(G.muff, hatM, V(-0.105, -0.01, 0)))
    else head.add(mk(G.beanie, hatM, V(0, 0.04, 0)).translateY(0).rotateX(-0.25), mk(G.cuff, hatM, V(0, 0.04, -0.01)))
    const arm = sd => { const sh = grp(chest, V(sd * 0.19, 0.5, 0)); sh.add(mk(G.uarm, coat)); const el = grp(sh, V(0, -0.29, 0)); el.add(mk(G.farm, coat)); const hand = grp(el, V(0, -0.27, 0)); hand.add(mk(G.mitt, scarfM)); return { sh, el, hand, sd } }
    const leg = sd => { const hp = grp(hips, V(sd * 0.085, -0.02, 0)); hp.add(mk(G.thigh, pants)); const kn = grp(hp, V(0, -LT, 0)); kn.add(mk(G.shin, pants)); const an = grp(kn, V(0, -LS, 0)); an.add(mk(G.boot, bootM[i % 2]), mk(G.cuffB, bootM[i % 2]), mk(G.blade, bladeM), mk(G.stand, bladeM, V(0, -FOOT + 0.04, 0.12)), mk(G.stand, bladeM, V(0, -FOOT + 0.04, -0.05))); const tip = grp(an, V(0, -FOOT, 0.035)); return { hp, kn, an, tip, sd, prev: V(), on: false } }
    const lanSide = role === 'follow' ? -1 : 1, A = { [-1]: arm(-1), [1]: arm(1) }, L = [leg(-1), leg(1)]
    const pole = grp(A[lanSide].hand, V(0, -0.03, 0)); pole.add(mk(G.pole, new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.7 })), mk(G.hook, bladeM, V(0, 1.0, 0)))
    const lan = grp(pole, V(0.08, 0.98, 0)), brass = new THREE.MeshStandardMaterial({ color: 0xa08040, metalness: 1, roughness: 0.35 })
    lan.add(mk(G.lanTop, brass), mk(G.lanBase, brass), mk(G.lanGlass, new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, roughness: 0.05, side: THREE.DoubleSide })), mk(G.flame, new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(3) })))
    for (let b = 0; b < 6; b++) { const a = (b / 6) * TAU; lan.add(mk(G.lanBar, brass, V(Math.cos(a) * 0.06, -0.17, Math.sin(a) * 0.06))) }
    const light = new THREE.PointLight(lc, 1.3, 0, 1.6); light.position.y = -0.17, lan.add(light)
    // where they start: spread round their lanes
    const lane = role === 'spinner' ? 0.15 : role === 'child' ? 0.82 : role === 'fast' ? 0.5 : R(0.55, 0.85), a0 = (i / N) * TAU * 1.0 + R(-0.2, 0.2)
    return { i, role, k, root, tilt, hips, spine, chest, neck, head, tail, tail2, A, L, lanSide, pole, lan, light,
      p: V(Math.cos(a0) * RA * lane, 0, Math.sin(a0) * RB * lane), v: V(), h: 0, acc: V(), lane, laneOff: 0, speed: role === 'child' ? 1.1 : role === 'fast' ? 3.6 : role === 'back' ? 1.7 : R(1.8, 2.8),
      phase: R(), state: 'skate', st: 0, nextFall: R(8, 16), spinRate: 0, lean: 0, sw: { x: 0, z: 0, vx: 0, vz: 0 }, hookPrev: null, hookV: V(), J: {} }
  })
  const lead = SK.find(s => s.role === 'lead'), follow = SK.find(s => s.role === 'follow')

  // ---- the steering: lanes round the rink, overtaking, keeping apart, the boards; the spinner, the child, the couple
  const tang = (p, out) => { const th = Math.atan2(p.z / RB, p.x / RA); return out.set(-RA * Math.sin(th), 0, RB * Math.cos(th)).normalize().multiplyScalar(-1) }   // anticlockwise seen from above
  const outw = (p, out) => out.set(p.x / (RA * RA), 0, p.z / (RB * RB)).normalize(), rho = p => Math.hypot(p.x / RA, p.z / RB)
  const T = V(), Nn = V(), D = V(), d2 = V(), slot = V(), ring = V()
  let gather = 0, gT = 0
  const steer = (s, dt, t) => {
    if (s.role === 'follow') return
    D.set(0, 0, 0)
    const r = rho(s.p)
    if (gather > 0.01) {
      const q = (s.i / N) * TAU + t * 0.25; slot.set(ring.x + Math.cos(q) * 2.6, 0, ring.z + Math.sin(q) * 2.6); D.subVectors(slot, s.p).multiplyScalar(1.3); if (D.length() > 2.2) D.setLength(2.2)
      d2.copy(D); tang(s.p, T), outw(s.p, Nn)
      D.multiplyScalar(gather).addScaledVector(T.multiplyScalar(s.speed).addScaledVector(Nn, -(r - s.lane) * 3), 1 - gather)
    } else if (s.role === 'spinner') {
      const q = t * 0.4; slot.set(Math.cos(q) * 1.6, 0, Math.sin(q) * 1.1); D.subVectors(slot, s.p).multiplyScalar(1.2)
    } else {
      tang(s.p, T), outw(s.p, Nn)
      // someone slower just ahead in my lane: pull out and pass
      let block = false
      for (const o of SK) { if (o === s) continue; d2.subVectors(o.p, s.p); const ahead = d2.dot(T), side = Math.abs(d2.dot(Nn)); if (ahead > 0 && ahead < 2.4 && side < 0.75 && o.v.length() < s.v.length() - 0.15) block = true }
      s.laneOff += ((block ? 0.16 : 0) - s.laneOff) * Math.min(1, dt * (block ? 2 : 0.5))
      D.copy(T).multiplyScalar(s.speed).addScaledVector(Nn, -(r - Math.min(0.88, s.lane + s.laneOff)) * 3)
      if (s.role === 'child') D.multiplyScalar(0.8 + 0.3 * Math.sin(t * 1.3 + s.i))
    }
    // keep apart
    for (const o of SK) { if (o === s || (s.role === 'lead' && o === follow)) continue; d2.subVectors(s.p, o.p); const d = d2.length(); if (d < 1.15 && d > 1e-4) D.addScaledVector(d2, ((1.15 - d) / d) * 3.2) }
    // the boards
    if (r > 0.86) D.addScaledVector(outw(s.p, Nn), -(r - 0.86) * 18)
    if (s.state !== 'skate') D.set(0, 0, 0)
    const acc = D.sub(s.v).multiplyScalar(s.state === 'fall' ? 4 : 1.6); if (acc.length() > (s.state === 'skate' ? 2.6 : 5)) acc.setLength(s.state === 'skate' ? 2.6 : 5)
    s.v.addScaledVector(acc, dt), s.p.addScaledVector(s.v, dt)
    if (rho(s.p) > 0.93) s.p.multiplyScalar(0.93 / rho(s.p))
  }
  const statef = (s, dt) => {
    s.st += dt
    if (s.state === 'spin') { s.spinRate = 14 * sm(0, 0.5, s.st) * (1 - sm(2.2, 3, s.st)); if (s.st > 3) (s.state = 'skate'), (s.st = 0) }
    else if (s.state === 'fall') { if (s.st > 2.6) (s.state = 'skate'), (s.st = 0), (s.nextFall = R(10, 18)) }
    else if (s.role === 'child' && s.st > s.nextFall && s.v.length() > 0.6) (s.state = 'fall'), (s.st = 0)
    else if (s.role === 'spinner' && s.st > 7) (s.state = 'spin'), (s.st = 0)
  }

  // ---- the body: a push-and-glide stride (the pushing leg straightens out to the side and back, the other bends and carries),
  // arms swinging against it; backwards, the feet draw lemons; the spin, the fall, the hand-in-hand
  const QY = new THREE.Quaternion(), QH = new THREE.Quaternion(), EY = new THREE.Euler(), W1 = V(), Xw = V(), Fw = V()
  const J = (s, o, ax, v, k) => { const key = o.uuid + ax, cur = s.J[key] ?? v; s.J[key] = lerp(cur, v, k); o.rotation[ax] = s.J[key] }
  const pose = (s, dt, t) => {
    const k = 1 - Math.exp(-dt * 12), sp = Math.hypot(s.v.x, s.v.z), P = s.state === 'skate' ? sm(0.3, 1.6, sp) : 0, ph = s.phase * TAU, sn = Math.sin(ph)
    const crouch = s.role === 'fast' ? 1 : 0, q = s.state === 'spin' ? 0.15 : s.state === 'fall' ? 0.4 : 0.42 + 0.35 * crouch + (s.role === 'child' ? -0.12 : 0)
    // legs
    s.L.forEach(L => {
      const push = s.role === 'back' ? 0 : Math.max(0, L.sd * sn) * P
      let hx = lerp(-q / 2, 0.1, push), hz = L.sd * lerp(0, Math.sqrt(Math.max(0, (q / 2) ** 2 - 0.01)) * 1.3, push), kx = lerp(q, 0.02, push)
      if (s.role === 'back' && s.state === 'skate') hz = L.sd * 0.22 * Math.sin(ph) * P
      if (s.state === 'spin') { hx = L.sd > 0 ? -0.08 : -0.7, kx = L.sd > 0 ? 0.12 : 1.3, hz = L.sd > 0 ? 0 : 0.25 }
      if (s.state === 'fall') { hx = -1.35, kx = 0.5, hz = L.sd * 0.25 }
      J(s, L.hp, 'x', hx, k), J(s, L.hp, 'z', hz, k), J(s, L.kn, 'x', kx, k), J(s, L.an, 'x', -(s.J[L.hp.uuid + 'x'] + s.J[L.kn.uuid + 'x']) * (s.state === 'fall' ? 0.3 : 1), k), J(s, L.an, 'z', -s.J[L.hp.uuid + 'z'], k)
    })
    const hy = s.state === 'fall' ? 0.2 : (LT + LS) * Math.cos(Math.max(Math.abs(s.J[s.L[0].kn.uuid + 'x'] ?? q), Math.abs(s.J[s.L[1].kn.uuid + 'x'] ?? q)) / 2) + FOOT
    s.hips.position.set(0.045 * sn * P, lerp(s.hips.position.y || hy, hy, k), 0)
    // trunk: lean into speed, crouch, a little twist with the push; sit back when down
    J(s, s.spine, 'x', s.state === 'fall' ? -0.5 : 0.18 + 0.22 * sm(0, 3, sp) + 0.55 * crouch, k), J(s, s.spine, 'y', 0.14 * sn * P, k)
    J(s, s.neck, 'x', -s.J[s.spine.uuid + 'x'] * 0.7, k), J(s, s.neck, 'y', cl(s.lean * 0.6, -0.4, 0.4), k)
    // arms
    ;[-1, 1].forEach(sd => {
      const a = s.A[sd], lantern = sd === s.lanSide
      let sx = -0.5 * sn * sd * P - 0.1, sz = sd * (0.18 + 0.1 * P), ex = -0.35
      if (crouch && !lantern) (sx = 0.9 * sn * sd - 0.2), (ex = -0.2)
      if (lantern) (sx = -1.75 + 0.06 * sn * P), (sz = sd * 0.3), (ex = -0.45)
      if (!lantern && (s.role === 'lead' || s.role === 'follow') && s.state === 'skate' && gather < 0.5) (sx = -0.15), (sz = sd * 1.05), (ex = -0.1)
      if (s.state === 'spin') lantern ? ((sx = -2.9), (sz = sd * 0.15), (ex = -0.1)) : ((sx = -1.3), (sz = -sd * 0.55), (ex = -1.7))
      if (s.state === 'fall' && !lantern) (sx = 0.8), (sz = sd * 0.4), (ex = -0.1)
      J(s, a.sh, 'x', sx, k), J(s, a.sh, 'z', sz, k), J(s, a.el, 'x', ex, k)
    })
    // the scarf streams out behind with speed
    J(s, s.tail, 'x', 0.25 + 1.0 * sm(0, 3.5, sp) + 0.08 * Math.sin(t * 9 + s.i), k), J(s, s.tail2, 'x', 0.1 + 0.4 * sm(0, 3.5, sp) + 0.12 * Math.sin(t * 11 + s.i), k)
    J(s, s.tilt, 'z', s.lean, k)
  }
  // the pole stays upright in the hand; the lantern swings off its hook: a damped pendulum driven by the hook's acceleration
  const lantern = (s, dt) => {
    s.root.updateMatrixWorld(true)
    s.A[s.lanSide].hand.getWorldQuaternion(QH), QY.setFromEuler(EY.set(0, s.root.rotation.y, 0)), s.pole.quaternion.copy(QH.invert().multiply(QY)), s.pole.updateMatrixWorld(true)
    const hk = s.pole.localToWorld(W1.set(0, 1.0, 0))
    if (!s.hookPrev) (s.hookPrev = hk.clone()), s.hookV.set(0, 0, 0)
    const v = hk.clone().sub(s.hookPrev).divideScalar(Math.max(dt, 1e-3)), a = v.clone().sub(s.hookV).divideScalar(Math.max(dt, 1e-3)); s.hookPrev.copy(hk), s.hookV.lerp(v, 0.6)
    if (a.length() > 60) a.setLength(60)
    Fw.set(Math.sin(s.root.rotation.y), 0, Math.cos(s.root.rotation.y)), Xw.set(Math.cos(s.root.rotation.y), 0, -Math.sin(s.root.rotation.y))
    const g = 9.8, l = 0.3, w = s.sw
    w.vx += (-(g / l) * w.x - 2.2 * w.vx + (a.dot(Fw) / l) * 0.5) * dt, (w.vz += (-(g / l) * w.z - 2.2 * w.vz - (a.dot(Xw) / l) * 0.5) * dt)
    w.x = cl(w.x + w.vx * dt, -1, 1), (w.z = cl(w.z + w.vz * dt, -1, 1))
    s.lan.rotation.set(w.x, 0, w.z)
  }
  // fresh cuts: segments from each blade's last position to this one, while it's on the ice
  let cutN = 0
  const blades = s => { s.L.forEach(L => { const p = L.tip.getWorldPosition(W1), on = p.y < ICE + 0.035; if (on && L.on && L.prev.distanceTo(p) < 0.5) cutP.set([L.prev.x, 0, L.prev.z, p.x, 0, p.z], cutN * 6), cutN++; L.prev.copy(p), (L.on = on) }) }
  const step = (dt, t) => {
    gather += (gT - gather) * Math.min(1, dt * 0.8)
    SK.forEach(s => (statef(s, dt), steer(s, dt, t)))
    // the couple: she keeps at his side, hand in hand, in step
    const rt0 = Xw.set(Math.cos(lead.h), 0, -Math.sin(lead.h))
    if (gather < 0.5) follow.p.copy(lead.p).addScaledVector(rt0, -0.72 * (lead.k + follow.k) / 2), follow.v.copy(lead.v), (follow.phase = lead.phase), (follow.state = lead.state === 'spin' ? 'skate' : follow.state)
    else steer(Object.assign(follow, { role: 'skate' }), dt, t), (follow.role = 'follow')
    cutN = 0
    SK.forEach(s => {
      const sp = Math.hypot(s.v.x, s.v.z)
      if (s.state === 'spin') s.h += s.spinRate * dt
      else if (sp > 0.12) { const tgt = Math.atan2(s.v.x, s.v.z) + (s.role === 'back' ? Math.PI : 0); s.h += wrap(tgt - s.h) * Math.min(1, dt * 5) }
      if (s.state === 'skate' && sp > 0.3) s.phase = (s.phase + (dt * sp) / (s.role === 'fast' ? 3.2 : 2.3)) % 1
      // lean into the turn: the sideways part of the acceleration
      s.acc.lerp(D.copy(s.v).sub(s.vPrev ?? s.v).divideScalar(Math.max(dt, 1e-3)), Math.min(1, dt * 6)), (s.vPrev = (s.vPrev ?? V()).copy(s.v))
      const lat = s.acc.dot(Xw.set(Math.cos(s.h), 0, -Math.sin(s.h))) * (s.role === 'back' ? -1 : 1)
      s.lean = cl(-Math.atan2(lat, 9.8) * 1.3 + (s.role === 'child' ? 0.05 * Math.sin(t * 5 + s.i) : 0), -0.5, 0.5)
      s.root.position.set(s.p.x, ICE, s.p.z), (s.root.rotation.y = s.h)
      pose(s, dt, t), lantern(s, dt), blades(s)
      s.lan.updateMatrixWorld(true), s.light.getWorldPosition(LP.value[s.i])
    })
    cutG.setDrawRange(0, cutN * 2), (cutG.attributes.position.needsUpdate = true)
    const prev = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false, renderer.setRenderTarget(rt), renderer.render(rtS, oc), renderer.setRenderTarget(prev), (renderer.autoClear = ac)
  }
  { const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt), renderer.setClearColor(0x000000, 1), renderer.clear(), renderer.setRenderTarget(prev) }
  for (let k = 0; k < 900; k++) step(1 / 60, -15 + k / 60)   // they have been skating a while already

  // ================= input =================
  const ray = new THREE.Raycaster(), icePl = new THREE.Plane(V(0, 1, 0), -ICE), hit = V(), sp = V()
  let downAt = 0, last = 0, blend = 1
  const pick = () => { let best = null, bd = 0.07; SK.forEach(s => { s.chest.getWorldPosition(sp).project(camera); const d = Math.hypot(sp.x - pointer.x, sp.y - pointer.y); if (d < bd) (bd = d), (best = s) }); return best }
  const onTree = () => { ray.setFromCamera(pointer, camera); return ray.intersectObjects([bm, bau], false).length > 0 }
  if (!REC) {
    addEventListener('pointerdown', () => (downAt = performance.now()))
    addEventListener('pointerup', () => {
      if (performance.now() - downAt > 300) return
      const s = pick()
      if (s) { if (s.state === 'skate') (s.state = 'spin'), (s.st = 0); return }
      if (onTree()) { TMp.value = TM.value, (TM.value = (TM.value + 1) % 3), (blend = 0); return }
      if (gT) return void (gT = 0)
      ray.setFromCamera(pointer, camera)
      if (ray.ray.intersectPlane(icePl, hit) && rho(hit) < 0.8) ring.copy(hit).setY(0), (gT = 1)
    })
  }
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    if (dt > 0) step(dt, t)
    if (!REC && pointer.active) document.body.style.cursor = pick() || onTree() ? 'pointer' : ''
    blend = Math.min(1, blend + dt * 0.8), (fairy.material.uniforms.mx.value = blend)
    star.rotation.y = Math.sin(p * TAU) * 0.3
    const now = REC ? new Date(2026, 11, 11, 23, 11, p * LOOP) : new Date(), hm = now.getHours() % 12 + now.getMinutes() / 60, mn = now.getMinutes() + now.getSeconds() / 60
    hourH.rotation.z = -(hm / 12) * TAU, (minH.rotation.z = -(mn / 60) * TAU)
    SK.forEach((s, i) => (s.light.intensity = 1.3 * (0.9 + 0.1 * Math.sin(t * 12 + i * 2) * Math.sin(t * 7.3 + i))))
  }
}, { loop: LOOP, eye: [1.5, 6.8, 17.5], fog: 0.022, bloom: 0.75, poster: 0.4, parallax: 0.5, blend: 3 })
