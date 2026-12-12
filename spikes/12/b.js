import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// schwibbogen: a candle arch on a windowsill, the old mountain kind, cut from wood: a village under the arch (houses,
// a church with its spire, firs, two miners going home with their lamps, a star over it all) and twelve candles along
// the top. Behind it the window: frost growing in from the corners, the glass holding a faint second arch and twelve
// more flames, and through it the real village down the valley in the snow. The candles burn as candles do: never
// still, leaning together when a draught comes through the frame.
// Click a candle: snuff it (a thread of smoke); click again: light it. Move fast: a draught.
const N = 12, SILL = -1.3, AR = 2.45, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
go('schwibbogen', ({ scene, camera }) => {
  scene.children.forEach(o => { if (o.isDirectionalLight) o.intensity *= 0.12; if (o.isHemisphereLight) o.intensity *= 0.35 }), (scene.environmentIntensity = 0.08)
  const fc = new THREE.Color('#ffb060').lerp(new THREE.Color(C.accent), 0.12), wood = new THREE.MeshStandardMaterial({ color: 0x6a4428, roughness: 0.65 })
  // ---- the room: a deep sill, the wall round the window, curtains, the frame and its mullions
  const room = new THREE.MeshStandardMaterial({ color: 0x5a5048, roughness: 0.9 }), paint = new THREE.MeshStandardMaterial({ color: 0x3a3028, roughness: 0.7 })
  const sill = new THREE.Mesh(new THREE.BoxGeometry(9, 0.18, 2.6).translate(0, SILL - 0.09, 0.5), new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.45 })); scene.add(sill)
  for (const [w, h, x, y] of [[4, 12, -6.5, 3], [4, 12, 6.5, 3], [9, 3, 0, 7.6], [9, 6, 0, SILL - 3.2]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.8), room); m.position.set(x, y, -0.9), scene.add(m) }
  const F = []
  for (const x of [-4.4, 0, 4.4]) F.push(new THREE.BoxGeometry(0.18, 7.8, 0.22).translate(x, 2.3, -0.75))
  for (const y of [SILL + 0.05, 2.6, 6.1]) F.push(new THREE.BoxGeometry(9, 0.16, 0.22).translate(0, y, -0.75))
  scene.add(new THREE.Mesh(mergeGeometries(F), paint))
  const curtain = side => { const g = new THREE.PlaneGeometry(2.2, 9, 40, 30), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.sin(x * 7 + Math.sin(y * 0.4)) * 0.12 * (1 + (4.5 - y) * 0.05)) } g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x6a1a22, roughness: 0.95, side: THREE.DoubleSide })); m.position.set(side * 4.3, 3.2, 0.2), scene.add(m) }
  curtain(-1), curtain(1)

  // ---- outside: the valley, the village below, stars, falling snow (a backdrop and a layer of flakes)
  const out = new THREE.Mesh(new THREE.PlaneGeometry(60, 34), new THREE.ShaderMaterial({ uniforms: { ...U },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 haze, ink; uniform float phase; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec2 q = vUv * vec2(60., 34.); vec3 c = mix(vec3(.006, .01, .02), haze * .035, smoothstep(.75, .2, vUv.y));
        vec2 cl = floor(q * 4.); c += ink * step(.992, h(cl)) * h(cl + 1.) * .35 * smoothstep(.45, .6, vUv.y);
        float far = .36 + .05 * sin(q.x * .2) + .04 * snoise(vec3(q.x * .15, 1., 1.)), near = .25 + .04 * sin(q.x * .35 + 1.) + .02 * snoise(vec3(q.x * .5, 2., 1.));
        if (vUv.y < far) c = vec3(.035, .04, .055);
        if (vUv.y < near) c = vec3(.06, .065, .08);
        // the village: rows of little houses on the near slope, a few windows lit
        vec2 g = vec2(q.x * 1.1, (vUv.y - near + .07) * 34. * 1.4); vec2 id = floor(g), f = fract(g);
        if (vUv.y < near + .01 && vUv.y > near - .14 && h(id) > .35) { float roof = step(f.y, .75 - abs(f.x - .5) * .6) * step(.2, f.x) * step(f.x, .8);
          c = mix(c, vec3(.02, .022, .03), roof); float w = step(.35, f.x) * step(f.x, .48) * step(.25, f.y) * step(f.y, .42) * step(.55, h(id + 4.));
          c += vec3(1., .65, .3) * w * .5 * (.85 + .15 * sin(phase * 6.283 * 3. + h(id) * 40.)); }
        gl_FragColor = vec4(c, 1.); }` }))
  out.position.set(0, 4, -16), scene.add(out)
  const NS = 1400, sg = new THREE.BufferGeometry(), sf = new Float32Array(NS * 4)
  for (let i = 0; i < NS; i++) sf.set([R(-9, 9), R(), R(-12, -1.2), Math.floor(R(1, 4))], i * 4)
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3)), sg.setAttribute('f', new THREE.BufferAttribute(sf, 4))
  scene.add(Object.assign(new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 f; uniform float phase; uniform vec2 res; uniform vec3 haze; varying float vB;
      void main(){ float H = 11., y = -3. + H - mod((phase * f.w + f.y) * H, H); vec3 p = vec3(f.x + sin(phase * 6.283 * f.w + f.y * 30.) * .3, y, f.z);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.05 * res.y / (2. * .3153 * -mv.z), 1.); vB = .12 + .1 * f.y; }`,
    fragmentShader: 'varying float vB; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(.75, .8, .9) * vB * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false }))

  // ---- the glass: a faint mirror (the arch again, the flames again) under frost that grows in from the frame
  const glass = new Reflector(new THREE.PlaneGeometry(8.8, 7.6), { textureWidth: 1024, textureHeight: 1024, color: 0x5a5a5a })
  glass.material.transparent = true, (glass.material.fragmentShader = glass.material.fragmentShader.replace('gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );', 'gl_FragColor = vec4( base.rgb * color * 1.6, .3 );'))
  glass.position.set(0, 2.35, -0.8), scene.add(glass)
  const LPu = { value: Array.from({ length: N }, () => V(0, -99, 0)) }, LIu = { value: new Array(N).fill(1) }
  const frost = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 7.6), new THREE.ShaderMaterial({ uniforms: { ...U, LP: LPu, LI: LIu, fc: { value: fc } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: noise + `uniform vec3 LP[${N}], fc; uniform float LI[${N}]; varying vec2 vUv; varying vec3 vW;
      void main(){ vec2 q = vUv * vec2(8.8, 7.6); vec2 pane = fract(vec2(vUv.x * 2., (vUv.y * 7.6 - .05) / 3.5)); float e = min(min(pane.x, 1. - pane.x) * 4.4, min(pane.y, 1. - pane.y) * 3.5);
        float fern = abs(snoise(vec3(q * 3., 1.))) + .5 * abs(snoise(vec3(q * 9., 2.))) + .25 * abs(snoise(vec3(q * 25., 3.)));
        float f = smoothstep(.75, .0, e + fern * .25 - .15) * .85;
        vec3 l = vec3(0.); for (int i = 0; i < ${N}; i++) { vec3 d = LP[i] - vW; l += fc * LI[i] / (dot(d, d) + .3); }
        gl_FragColor = vec4(vec3(.6, .7, .85) * .03 + l * .022, f * .85); }` }))
  frost.position.set(0, 2.35, -0.78), scene.add(frost)

  // ---- the arch: a band of wood on a base, a row of carved stars set in it
  const band = new THREE.Shape(); band.absarc(0, 0, AR + 0.12, Math.PI, 0, true), band.lineTo(AR - 0.12, 0), band.absarc(0, 0, AR - 0.12, 0, Math.PI, false), band.lineTo(-AR - 0.12, 0)
  const A = [new THREE.ExtrudeGeometry(band, { depth: 0.12, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, curveSegments: 48 }).translate(0, SILL + 0.24, -0.06), new THREE.BoxGeometry(AR * 2 + 0.7, 0.24, 0.42).translate(0, SILL + 0.12, 0)]
  const starS = (r) => { const s = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + Math.PI / 2, rr = k % 2 ? r * 0.42 : r; k ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) } return s }
  // ---- the scene under the arch, as fretwork: snowy hills, houses with their windows cut out, a church, firs, miners, a star
  const S = []
  const poly = (pts, holes = []) => { const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))); holes.forEach(h => s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))))); return s }
  const hill = []; for (let k = 0; k <= 40; k++) { const x = -AR + 0.05 + ((AR * 2 - 0.1) * k) / 40; hill.push([x, 0.32 + 0.12 * Math.sin(x * 2.1 + 1) + 0.06 * Math.sin(x * 5.3)]) }
  S.push(poly([[-AR + 0.05, 0], ...hill, [AR - 0.05, 0]]))
  const house = (x, y, w, h) => S.push(poly([[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x, y + h + w * 0.45], [x - w / 2, y + h]], [[[x - w * 0.3, y + h * 0.35], [x - w * 0.08, y + h * 0.35], [x - w * 0.08, y + h * 0.7], [x - w * 0.3, y + h * 0.7]], [[x + w * 0.08, y + h * 0.35], [x + w * 0.3, y + h * 0.35], [x + w * 0.3, y + h * 0.7], [x + w * 0.08, y + h * 0.7]]]))
  house(-1.55, 0.35, 0.42, 0.32), house(-0.95, 0.38, 0.36, 0.28), house(1.0, 0.4, 0.4, 0.3), house(1.6, 0.33, 0.34, 0.26)
  S.push(poly([[-0.28, 0.4], [0.28, 0.4], [0.28, 0.85], [0.0, 1.05], [-0.28, 0.85]], [[[-0.08, 0.45], [0.08, 0.45], [0.08, 0.7], [0, 0.78], [-0.08, 0.7]]]), poly([[0.08, 0.85], [0.28, 0.85], [0.28, 1.35], [0.18, 1.75], [0.08, 1.35]], [[[0.14, 1.12], [0.22, 1.12], [0.22, 1.25], [0.14, 1.25]]]))
  const fir = (x, y, h) => {   // tiers of boughs up a little trunk, traced round: up the right side, down the left
    const T = []; for (let k = 0; k < 4; k++) { const yy = y + k * h * 0.22, w = h * 0.42 * (1 - k / 4.2); T.push([w, yy], [w * 0.35, yy + h * 0.12]) }
    S.push(poly([[x - 0.03, y - 0.06], [x + 0.03, y - 0.06], [x + 0.03, y], ...T.map(([w, yy]) => [x + w, yy]), [x, y + h], ...T.slice().reverse().map(([w, yy]) => [x - w, yy]), [x - 0.03, y]]))
  }
  fir(-2.0, 0.35, 0.7), fir(-1.25, 0.42, 0.5), fir(-0.55, 0.42, 0.85), fir(0.55, 0.45, 0.7), fir(1.3, 0.45, 0.55), fir(2.0, 0.33, 0.6)
  const miner = (x, y, s, dir) => { const m = (px, py) => [x + px * s * dir, y + py * s]; S.push(poly([m(-0.05, 0), m(0.0, 0.18), m(0.05, 0), m(0.08, 0), m(0.06, 0.22), m(0.1, 0.42), m(0.05, 0.5), m(0.07, 0.56), m(0.04, 0.62), m(-0.04, 0.62), m(-0.06, 0.56), m(-0.04, 0.5), m(-0.1, 0.42), m(-0.08, 0.22), m(-0.1, 0)].map(v => v)), poly([m(0.08, 0.4), m(0.22, 0.3), m(0.24, 0.32), m(0.1, 0.43)]), poly([m(0.2, 0.3), m(0.27, 0.3), m(0.27, 0.2), m(0.2, 0.2)])) }
  miner(-0.35, 0.36, 0.55, 1), miner(0.42, 0.38, 0.5, -1)
  const SG = S.map(s => new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 8 }).translate(0, SILL + 0.24, -0.03))
  SG.push(new THREE.ExtrudeGeometry(starS(0.12), { depth: 0.05, bevelEnabled: false }).translate(-0.9, SILL + 1.9, -0.03), new THREE.ExtrudeGeometry(starS(0.08), { depth: 0.05, bevelEnabled: false }).translate(1.1, SILL + 1.6, -0.03))
  for (let k = 0; k < 7; k++) { const a = Math.PI * (0.12 + (k / 6) * 0.76); A.push(new THREE.ExtrudeGeometry(starS(0.07), { depth: 0.04, bevelEnabled: false }).translate(Math.cos(a) * AR, SILL + 0.24 + Math.sin(a) * AR, 0.07)) }
  // degenerate triangles in the cut shapes leave NaN normals; one NaN pixel and bloom blacks out the whole frame
  const clean = g => { const n = g.attributes.normal.array; for (let i = 0; i < n.length; i += 3) if (!(Number.isFinite(n[i]) && Number.isFinite(n[i + 1]) && Number.isFinite(n[i + 2])) || n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2] < 0.5) n.set([0, 0, 1], i); return g }
  scene.add(new THREE.Mesh(clean(mergeGeometries(A.map(g => g.index ? g.toNonIndexed() : g))), wood), new THREE.Mesh(clean(mergeGeometries(SG.map(g => g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ color: 0x4a2e1a, roughness: 0.7 })))

  // ---- the twelve candles along the top: brass cup, white candle, a flame that never holds still, a thread of smoke when out
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a40, metalness: 0.9, roughness: 0.3 }), _w = 0
  const flameM = () => new THREE.ShaderMaterial({ uniforms: { ...U, on: { value: 1 }, lean: { value: 0 }, seed: { value: R(10) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform float time, on, lean, seed; varying vec2 vUv;
      void main(){ vec2 q = vUv - vec2(.5, .18); float y = q.y / .7; float fl = snoise(vec3(y * 2., time * 3. + seed, seed)) * .06 + sin(time * 13. + seed) * .015;
        q.x -= (lean + fl) * y * y * 1.6; float w = .13 * pow(max(1. - y, 0.), .55) * sqrt(max(y + .12, 0.)) * 1.6; float d = abs(q.x) / max(w, 1e-3);
        float core = smoothstep(1., .2, d) * step(-.12, y) * step(y, 1.);
        vec3 c = mix(vec3(.25, .35, 1.), vec3(1., .6, .2), smoothstep(-.05, .2, y)); c = mix(c, vec3(1., .95, .8), smoothstep(.15, .5, y) * smoothstep(1., .3, d) * (1. - smoothstep(.6, .95, y)));
        float glow = exp(-dot(q * vec2(3., 1.6), q * vec2(3., 1.6)) * 6.) * .25;
        gl_FragColor = vec4((c * core * 1.6 + vec3(1., .6, .25) * glow) * on, 1.); }` })
  const CN = Array.from({ length: N }, (_, i) => {
    const a = Math.PI * (0.94 - (i / (N - 1)) * 0.88), x = Math.cos(a) * AR, y = SILL + 0.24 + Math.sin(a) * AR + 0.1, g = new THREE.Group(); g.position.set(x, y, 0), scene.add(g)
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.05, 0.08, 12).translate(0, 0.0, 0), brass), new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.012, 16).translate(0, -0.035, 0), brass))
    const h = R(0.3, 0.36), wg = new THREE.CylinderGeometry(0.042, 0.045, h, 12).translate(0, 0.04 + h / 2, 0), wc = [], wp = wg.attributes.position
    for (let k = 0; k < wp.count; k++) { const u = (wp.getY(k) - 0.04) / h; wc.push(...new THREE.Color(0x2a2218).lerp(new THREE.Color(0xd09050), Math.pow(u, 3) * 0.55)) }
    wg.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3)); const wm = new THREE.MeshBasicMaterial({ vertexColors: true })
    g.add(new THREE.Mesh(wg, wm), new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 4).translate(0, 0.06 + h, 0), new THREE.MeshBasicMaterial({ color: 0x111111 })))
    const fm = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.42), flameM()); fm.position.set(0, 0.06 + h + 0.12, 0.01), g.add(fm)
    const light = new THREE.PointLight(fc, 0.9, 0, 1.6); light.position.set(0, 0.06 + h + 0.12, 0.05), g.add(light)
    return { g, fm, light, wm, on: 1, onT: 1, lean: 0, smokeT: -99, top: V(x, y + 0.06 + h + 0.12, 0) }
  })
  // smoke from a snuffed wick
  const NSM = 240, smg = new THREE.BufferGeometry(), smp = new Float32Array(NSM * 3), smb = new Float32Array(NSM)
  smg.setAttribute('position', new THREE.BufferAttribute(smp, 3)), smg.setAttribute('b', new THREE.BufferAttribute(smb, 1))
  scene.add(Object.assign(new THREE.Points(smg, new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false,
    vertexShader: 'attribute float b; uniform vec2 res; varying float vB; void main(){ vB = b; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = .05 * (1. + (1. - b) * 3.) * res.y / (2. * .3153 * -mv.z); }',
    fragmentShader: 'varying float vB; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(.7, .7, .72), exp(-r * r * 3.) * vB * .25); }' })), { frustumCulled: false }))

  // ---- input: click a candle to snuff or light it; a quick sweep of the pointer is a draught
  const sp = V(), pv = new THREE.Vector2()
  let downAt = 0, last = 0, draught = 0
  if (!REC) {
    addEventListener('pointerdown', () => (downAt = performance.now()))
    addEventListener('pointerup', () => { if (performance.now() - downAt > 300) return; let best = null, bd = 0.06; CN.forEach(c => { sp.copy(c.top).project(camera); const d = Math.hypot(sp.x - pointer.x, sp.y - pointer.y); if (d < bd) (bd = d), (best = c) }); if (best) { best.onT = best.onT ? 0 : 1; if (!best.onT) best.smokeT = last } })
  }
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    if (!REC && dt > 0) { const v = Math.hypot(pointer.x - pv.x, pointer.y - pv.y) / dt; draught = Math.max(draught * Math.exp(-dt * 1.5), Math.min(1, v * 0.15) * Math.sign(pointer.x - pv.x || 1)); pv.copy(pointer) }
    const breeze = REC ? 0.15 * Math.pow(Math.max(0, Math.sin(p * TAU * 2 - 1)), 4) : draught
    CN.forEach((c, i) => {
      c.on += (c.onT - c.on) * Math.min(1, dt * (c.onT ? 3 : 12))
      c.lean += (breeze * (0.6 + 0.4 * Math.sin(t * 7 + i)) - c.lean) * Math.min(1, dt * 6)
      const u = c.fm.material.uniforms; u.on.value = c.on, (u.lean.value = c.lean + 0.02 * Math.sin(t * 2.1 + i))
      c.fm.quaternion.copy(camera.quaternion)
      const fl = 0.85 + 0.1 * Math.sin(t * 11 + i * 2.3) * Math.sin(t * 7.7 + i) + 0.05 * Math.sin(t * 23 + i) - Math.abs(c.lean) * 0.3
      c.wm.color.setScalar(0.25 + 0.75 * c.on * fl), c.light.intensity = 0.9 * fl * c.on, c.light.position.x = c.lean * 0.15
      c.light.getWorldPosition(LPu.value[i]), (LIu.value[i] = fl * c.on)
    })
    // smoke threads
    let k = 0
    CN.forEach((c, ci) => { const age = t - c.smokeT; for (let j = 0; j < 20; j++, k++) { const u = (age * 0.5 - j * 0.04); const live = age < 4 && u > 0 && u < 1; smb[k] = live ? (1 - u) * (1 - age / 4) : 0; smp.set([c.top.x + Math.sin(u * 9 + ci + t) * 0.05 * u + c.lean * u * 0.5, c.top.y - 0.1 + u * 1.3, c.top.z], k * 3) } })
    smg.attributes.position.needsUpdate = smg.attributes.b.needsUpdate = true
  }
}, { loop: 20, eye: [0, 0.7, 8.4], fog: 0.01, bloom: 0.8, poster: 0.5, parallax: 0.6 })
