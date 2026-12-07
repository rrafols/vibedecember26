import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// strandbeest: a beach animal of tubing in the manner of Theo Jansen, loose on a snowy shore at night. Each leg is his
// eleven-bar linkage, solved exactly every frame from the crank angle (circle by circle, with his "holy numbers"); the crank
// turns, the planted feet push, and the beast walks the beach, sideways, as his do. It feels for the sea with feelers at its
// feet: when the swash wets them it stops, backs off and turns up the beach. The surf is closed-form (bores breaking on the
// bar, running up the sand and draining back, leaving it wet and shining), the sand keeps its footprints until the water
// takes them, and the wet sand mirrors it all. Seven paper lanterns (one per light, on the 7th) swing under its spine.
// Click the sand: it walks there.  Click the sea: a big wave.  Hold: a gust (it hurries, the sails beat, the snow streams).
// Move the mouse to look around it.
const LOOP = 24, S = 0.014, AXLE = 1.3
const [La, Lb, Lc, Ld, Le, Lf, Lg, Lh, Li, Lj, Lk, Ll, Lm] = [38, 41.5, 39.3, 40.1, 55.8, 39.4, 36.7, 65.7, 49, 50, 61.9, 7.8, 15]
const f = x => x.toFixed(5), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const cc = (p0, r0, p1, r1, side) => { const dx = p1[0] - p0[0], dy = p1[1] - p0[1], D = Math.hypot(dx, dy), A = (r0 * r0 - r1 * r1 + D * D) / (2 * D), H = Math.sqrt(Math.max(0, r0 * r0 - A * A)), x = p0[0] + (dx * A) / D, y = p0[1] + (dy * A) / D; return [x - (side * dy * H) / D, y + (side * dx * H) / D] }
const PIV = [-La, -Ll]
const solve = th => { const A = [Lm * Math.cos(th), Lm * Math.sin(th)], B = cc(A, Lj, PIV, Lb, -1), Cj = cc(A, Lk, PIV, Lc, 1), D = cc(B, Le, PIV, Ld, -1), E = cc(D, Lf, Cj, Lg, -1), F = cc(E, Lh, Cj, Li, -1); return { O: [0, 0], A, B, C: Cj, D, E, F, P: PIV } }
const foot = Array.from({ length: 360 }, (_, i) => solve((i / 360) * TAU).F), ymin = Math.min(...foot.map(p => p[1]))
const plantedT = foot.map(p => p[1] < ymin + 1.5)
const td = plantedT.findIndex((on, i) => on && !plantedT[(i + 359) % 360]), lo = plantedT.findIndex((on, i) => !on && plantedT[(i + 359) % 360])
const span = ((lo - td + 360) % 360) || 180, slide = (foot[(lo + 359) % 360][0] - foot[td][0]) * S
const STRIDE = (slide * 360) / span // metres walked per crank turn
const BARS = [['O', 'A'], ['A', 'B'], ['A', 'C'], ['P', 'B'], ['P', 'C'], ['B', 'D'], ['P', 'D'], ['D', 'E'], ['C', 'E'], ['E', 'F'], ['C', 'F']]

// ---- the beach, the same in JS and GLSL. u = metres up the beach from the still-water line (which wanders a little)
const Z0 = -3.5, WP = LOOP / 6, TU = 1.3, AMP = [3.4, 4.4, 7.6, 3.0, 4.6, 3.6] // six waves a loop, the third a big one
const shoreOff = x => Math.sin(x * 0.11 + 1) * 0.6 + Math.sin(x * 0.27 + 2) * 0.25
const beachU = (x, z) => z - Z0 - shoreOff(x), zAt = (x, u) => Z0 + shoreOff(x) + u
const Hb = (x, z) => {
  const u = beachU(x, z); let h = u < 0 ? u * 0.12 : u * 0.06
  h += 0.18 * Math.exp(-(((u - 9) / 1.3) ** 2))
  const dz = u - 12 + Math.sin(x * 0.19) * 1.2 + Math.sin(x * 0.07 + 3) * 1.8
  h += sm(0, 9, dz) * (2.4 + 1.1 * Math.sin(x * 0.13 + 0.5) + 0.6 * Math.sin(x * 0.31 + 1.7))
  h += sm(-1, 3, dz) * 0.3 * Math.sin(x * 0.9 + z * 0.7) * Math.sin(x * 0.53 - z * 1.1)
  return h
}
const runup = (tau, A) => { if (tau < 0 || A < 0.1) return -9; if (tau < TU) { const q = 1 - tau / TU; return A * (1 - q * q) } const b = (tau - TU) / (2.9 * Math.sqrt(A / 4)); return Math.max(-9, A * (1 - b ** 1.5)) }
const lagx = x => x * 0.03 + 0.25 * Math.sin(x * 0.17)
const waveA = (kk, x) => { const i = ((kk % 6) + 6) % 6; return AMP[i] * (1 + 0.12 * Math.sin(x * 0.23 + i * 1.7)) }
const surge = V(-1e4, 0, 0) // a wave sent by a click: (time, run-up, x)
const front = (x, t) => { // how far up the beach the water is at x, now
  const tt = t - lagx(x), k = Math.floor(tt / WP); let r = -9
  for (let j = 0; j < 3; j++) { const kk = k - j; r = Math.max(r, runup(tt - kk * WP, waveA(kk, x))) }
  return Math.max(r, runup(t - surge.x, surge.y * Math.exp(-(((x - surge.z) / 12) ** 2))))
}
const BEACH = `uniform float wt, phase; uniform vec3 surge;
  const float Z0 = ${f(Z0)}, WP = ${f(WP)}, TU = ${f(TU)};
  float shoreOff(float x){ return sin(x * .11 + 1.) * .6 + sin(x * .27 + 2.) * .25; }
  float beachU(vec2 p){ return p.y - Z0 - shoreOff(p.x); }
  float Hb(vec2 p){ float u = beachU(p), h = u < 0. ? u * .12 : u * .06;
    h += .18 * exp(-pow((u - 9.) / 1.3, 2.));
    float dz = u - 12. + sin(p.x * .19) * 1.2 + sin(p.x * .07 + 3.) * 1.8;
    h += smoothstep(0., 9., dz) * (2.4 + 1.1 * sin(p.x * .13 + .5) + .6 * sin(p.x * .31 + 1.7));
    h += smoothstep(-1., 3., dz) * .3 * sin(p.x * .9 + p.y * .7) * sin(p.x * .53 - p.y * 1.1);
    return h; }
  float AMPk(float i){ return ${AMP.map((a, i) => (i < 5 ? `i < ${i}.5 ? ${f(a)} :` : f(a))).join(' ')}; }
  float runup(float tau, float A){ if (tau < 0. || A < .1) return -9.; if (tau < TU) { float q = 1. - tau / TU; return A * (1. - q * q); }
    float b = (tau - TU) / (2.9 * sqrt(A / 4.)); return max(-9., A * (1. - pow(b, 1.5))); }
  float lagx(float x){ return x * .03 + .25 * sin(x * .17); }
  float waveA(float kk, float x){ float i = mod(kk, 6.); return AMPk(i) * (1. + .12 * sin(x * .23 + i * 1.7)); }
  float surgeA(float x){ return surge.y * exp(-pow((x - surge.z) / 12., 2.)); }
  float front(vec2 p){ float t = wt - lagx(p.x), k = floor(t / WP), r = -9.;
    for (int j = 0; j < 3; j++) { float kk = k - float(j); r = max(r, runup(t - kk * WP, waveA(kk, p.x))); }
    return max(r, runup(wt - surge.x, surgeA(p.x))); }
  float wet1(float tau, float A, float u){ if (A < .1 || u > A || tau < 0.) return 0.; float r = u / A;
    if (r > 0. && tau < TU * (1. - sqrt(1. - r))) return 0.;
    float td = TU + 2.9 * sqrt(A / 4.) * pow(max(1. - r, 0.), .6667); return tau < td ? 1. : exp(-(tau - td) / 5.); }
  float wetAt(vec2 p, float u){ float t = wt - lagx(p.x), k = floor(t / WP), w = 0.;              // 1 under water, then drying
    for (int j = 0; j < 4; j++) { float kk = k - float(j); w = max(w, wet1(t - kk * WP, waveA(kk, p.x), u)); }
    return max(w, wet1(wt - surge.x, surgeA(p.x), u)); }
  float marks(vec2 p, float u){ float t = wt - lagx(p.x), k = floor(t / WP), m = 0.;               // the lines of foam each wave leaves at its height
    for (int j = 0; j < 4; j++) { float kk = k - float(j), A = waveA(kk, p.x), tau = t - kk * WP; if (tau > TU) m += exp(-pow((u - A + .04) / .06, 2.)) * exp(-(tau - TU) / 3.5); }
    return m; }
  vec3 lp(vec2 q, float r){ float a = phase * 6.2831853; return vec3(q + vec2(cos(a), sin(a)) * r, 3.7); }  // noise that moves and loops
`

// ---- the walk the recording takes: down the beach on a curve until the big wave wets its feet, then back
const PA = [-6.5, 8.6], PC = [-1.8, 8.5], PB = [1.6, 6.6]
const bez = s => { const a = 1 - s, x = a * a * PA[0] + 2 * a * s * PC[0] + s * s * PB[0], u = a * a * PA[1] + 2 * a * s * PC[1] + s * s * PB[1]; return [x, zAt(x, u)] }
const PTS = Array.from({ length: 401 }, (_, i) => bez(i / 400)), CUM = [0]
for (let i = 1; i <= 400; i++) CUM.push(CUM[i - 1] + Math.hypot(PTS[i][0] - PTS[i - 1][0], PTS[i][1] - PTS[i - 1][1]))
const PL = CUM[400]
const pathAt = s => { let i = 0; while (i < 399 && CUM[i + 1] < s) i++; const k = clamp((s - CUM[i]) / (CUM[i + 1] - CUM[i] || 1), 0, 1), a = PTS[i], b = PTS[i + 1], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1; return [a[0] + tx * k, a[1] + tz * k, tx / l, tz / l] }
const vraw = t => sm(0, 1, t) * (1 - sm(8.6, 9.1, t)) - sm(10.2, 11.2, t) * (1 - sm(22.8, 23.6, t))
const NT = 2400, ST = new Float32Array(NT + 1)
{ let fw = 0, bw = 0; for (let i = 0; i < NT; i++) { const v = vraw(((i + 0.5) / NT) * LOOP); v > 0 ? (fw += v) : (bw -= v) }
  for (let i = 0; i < NT; i++) { const v = vraw(((i + 0.5) / NT) * LOOP); ST[i + 1] = ST[i] + (v > 0 ? (v / fw) * PL : (v / bw) * PL) } }
const sRec = t => { const x = (((t % LOOP) + LOOP) % LOOP / LOOP) * NT, i = Math.min(NT - 1, Math.floor(x)); return Math.max(0, ST[i] + (ST[i + 1] - ST[i]) * (x - i)) }

go('strandbeest', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true, (renderer.shadowMap.autoUpdate = false)
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.08)), (scene.environmentIntensity = 0.03)
  camera.far = 400, camera.updateProjectionMatrix()
  const ink = new THREE.Color(C.ink), haze = new THREE.Color(C.haze), bgc = new THREE.Color(C.bg), lc = new THREE.Color(C.accent).lerp(ink, 0.3)
  const FOG = 0.02; scene.fog.density = FOG
  const MOON = V(-0.35, 0.3, -1).normalize(), WDIR = new THREE.Vector2(-0.94, -0.33)
  const L1 = o => (o.traverse(c => c.layers.enable(1)), o) // layer 1: what the wet sand mirrors
  const LP = Array.from({ length: 7 }, () => V())
  const WU = { wt: U.time, phase: U.phase, surge: { value: surge }, gust: { value: 0 }, wph: { value: 0 }, wo: { value: 0 }, LP: { value: LP }, lc: { value: lc }, haze: U.haze, ink: U.ink,
    bgc: { value: bgc }, moonDir: { value: MOON }, wdir: { value: WDIR }, trail: { value: null }, rect: { value: new THREE.Vector4(-24, Z0 - 4, 48, 24) }, refl: { value: null },
    rmat: { value: new THREE.Matrix4() }, hp: { value: 0 }, mark: { value: new THREE.Vector4(0, 0, -1e4, 0) }, fogD: { value: FOG }, ctr: { value: V() }, res: U.res }

  // ---- the moon, low over the sea; it throws the legs' shadows up the beach
  const moon = new THREE.DirectionalLight(C.haze, 0.5); moon.castShadow = true, moon.shadow.mapSize.set(2048, 2048)
  Object.assign(moon.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 90 }), (moon.shadow.bias = -0.0004), (moon.shadow.normalBias = 0.03)
  scene.add(moon, moon.target)

  // ---- sky: the moon and its halo, drifting cloud, stars
  const sky = L1(new THREE.Mesh(new THREE.SphereGeometry(180, 48, 24), new THREE.ShaderMaterial({ uniforms: WU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 haze, bgc, ink, moonDir; uniform float phase; varying vec3 vD;
      float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main(){ vec3 d = normalize(vD); float up = max(d.y, 0.), md = max(dot(d, moonDir), 0.), a = phase * 6.2831853;
        vec3 c = bgc + haze * (.05 * exp(-up * 5.) + .12 * pow(md, 14.) + .035 * pow(md, 3.));
        vec2 q = d.xz / (d.y + .12);
        float cl = smoothstep(.15, .85, snoise(vec3(q * .35 + vec2(cos(a), sin(a)) * .25, 1.)) * .6 + snoise(vec3(q * 1.2 + vec2(sin(a), cos(a)) * .3, 2.)) * .35 + .2) * smoothstep(0., .2, d.y);
        vec3 id = floor(d * 170.); float st = step(.986, h3(id)) * smoothstep(.4, .0, length(fract(d * 170.) - .5)) * (.6 + .4 * sin(a * 8. + h3(id + 3.) * 50.)) * smoothstep(.03, .25, d.y);
        c += ink * st * .45 * (1. - cl);
        c = mix(c, bgc * 1.25 + haze * (.03 + .25 * pow(md, 6.)), cl * .8);
        c += ink * 1.5 * smoothstep(.99968, .99982, dot(d, moonDir)) * (1. - cl * .6);
        if (d.y < 0.) c = mix(c, bgc, smoothstep(0., -.05, d.y));
        gl_FragColor = vec4(c, 1.); }` })))
  sky.renderOrder = -1, scene.add(sky)
  // far land: a headland across the bay to the left, low dunes away to the right (silhouettes, a little snow on top)
  const ridge = (a0, a1, rad, hf) => {
    const n = 200, pos = [], idx = []
    for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n, h = hf(i / n), x = Math.cos(a) * rad, z = Math.sin(a) * rad; pos.push(x, -3, z, x, h, z) }
    for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx)
    return new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: WU, side: THREE.DoubleSide, fog: false, vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 bgc, haze, ink; varying float vY; void main(){ gl_FragColor = vec4(bgc * .8 + haze * .012 + ink * .02 * smoothstep(4., 14., vY), 1.); }' }))
  }
  scene.add(ridge(Math.PI * 0.9, Math.PI * 1.27, 140, s => 3 + 17 * Math.sin(Math.PI * Math.min(1, s * 1.3)) ** 0.6 + 2.5 * Math.sin(s * 37) + 1.2 * Math.sin(s * 91)))
  scene.add(ridge(-Math.PI * 0.12, Math.PI * 0.22, 150, s => 2.5 + 2 * Math.sin(s * 13) + Math.sin(s * 41) * 0.8))

  // ---- the trail: a map of the sand round the walk; feet press into it, birds' feet prick it, snow fills it, the sea wipes it
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false, qs.add(quad)
  const trt = () => new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, depthBuffer: false })
  let trA = trt(), trB = trt()
  const decayM = new THREE.ShaderMaterial({ uniforms: { ...WU, prev: { value: null }, dt: { value: 0 } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: BEACH + `uniform sampler2D prev; uniform float dt; uniform vec4 rect; varying vec2 vUv;
      void main(){ vec2 p = rect.xy + vUv * rect.zw; vec4 v = texture2D(prev, vUv); float cov = step(beachU(p), front(p) - .03);
        v.rg *= exp(-dt * (.03 + cov * 2.2)); gl_FragColor = v; }` })
  const NB = 42, NST = 10 + NB, stP = new Float32Array(NST * 3), stK = new Float32Array(NST * 4)
  const stG = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(stP, 3)).setAttribute('k', new THREE.BufferAttribute(stK, 4))
  const stamps = new THREE.Points(stG, new THREE.ShaderMaterial({ uniforms: { rect: WU.rect }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,
    vertexShader: 'attribute vec4 k; uniform vec4 rect; varying vec4 vk; void main(){ vk = k; gl_Position = vec4((position.xz - rect.xy) / rect.zw * 2. - 1., 0., 1.); gl_PointSize = k.z; }',
    fragmentShader: `varying vec4 vk; void main(){ vec2 q = gl_PointCoord - .5; float c = cos(vk.y), s = sin(vk.y); q = mat2(c, s, -s, c) * q;
      float v = vk.w < .5 ? smoothstep(1., .5, length(q / vec2(.5, .3))) : smoothstep(.5, .15, length(q)); v *= vk.x;
      gl_FragColor = vk.w < .5 ? vec4(v, 0., 0., 0.) : vec4(0., v, 0., 0.); }` }))
  stamps.frustumCulled = false; const ss = new THREE.Scene(); ss.add(stamps)
  const trailStep = dt => {
    stG.attributes.position.needsUpdate = stG.attributes.k.needsUpdate = true
    decayM.uniforms.prev.value = trA.texture, (decayM.uniforms.dt.value = dt), (quad.material = decayM)
    renderer.setRenderTarget(trB), renderer.render(qs, qc), (renderer.autoClear = false), renderer.render(ss, qc), (renderer.autoClear = true), renderer.setRenderTarget(null)
    ;[trA, trB] = [trB, trA], (WU.trail.value = trA.texture)
  }

  // ---- the reflection: everything on layer 1 seen from under the sand, for the wet sand and the sea to show
  const reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType }), rcam = new THREE.PerspectiveCamera(); rcam.layers.set(1), (WU.refl.value = reflRT.texture)
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)

  // ---- the sand: one big heightfield, everything else done per pixel
  const terrainM = new THREE.MeshStandardMaterial({ roughness: 1 })
  terrainM.onBeforeCompile = s => {
    Object.assign(s.uniforms, WU)
    s.vertexShader = BEACH + '\nvarying vec3 vW;\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', 'float e0 = .05, h0 = Hb(position.xz); vec3 objectNormal = normalize(vec3(h0 - Hb(position.xz + vec2(e0, 0.)), e0, h0 - Hb(position.xz + vec2(0., e0))));')
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, h0, position.z); vW = transformed;')
    s.fragmentShader = noise + BEACH + `
      uniform sampler2D trail, refl; uniform vec4 rect, mark; uniform mat4 rmat; uniform vec3 lc, haze, ink, bgc, moonDir; uniform float hp, gust; varying vec3 vW;
      void beach(out vec3 col, out vec3 nW, out float rough, out float mirror, out vec3 glow){
        vec2 xz = vW.xz; float u = beachU(xz), fr = front(xz), dw = fr - u;
        float wet = max(wetAt(xz, u), .8 * (1. - smoothstep(1.2, 4.2, u)));
        float e = .04, h0 = Hb(xz);
        nW = vec3(h0 - Hb(xz + vec2(e, 0.)), e, h0 - Hb(xz + vec2(0., e))) / e;
        float sn = clamp((u - 8.) * .55 + .7 * snoise(vec3(xz * vec2(.25, .5), 4.)) + .25 * snoise(vec3(xz * 1.6, 5.)), 0., 1.) * (1. - wet);
        sn = smoothstep(.1, .6, sn);
        float n1 = snoise(vec3(xz * .5, 2.)), ra = dot(xz, vec2(.3, .95)) * 24. + n1 * 5.;
        nW.xz -= vec2(.3, .95) * cos(ra) * .1 * (1. - wet) * (1. - sn * .6);                       // wind ripples
        nW.x -= snoise(vec3(xz * vec2(4., .9), 7.)) * .05 * wet;                                      // backwash rills
        vec2 tuv = (xz - rect.xy) / rect.zw; float pr = 0., bt = 0.;
        if (tuv.x > 0. && tuv.x < 1. && tuv.y > 0. && tuv.y < 1.) { vec4 tr = texture2D(trail, tuv); pr = tr.r; bt = tr.g;
          float px = texture2D(trail, tuv + vec2(1. / 2048., 0.)).r, pz = texture2D(trail, tuv + vec2(0., 1. / 1024.)).r;
          nW.xz += vec2(px - pr, pz - pr) * (1.2 + sn); }
        float cov = smoothstep(-.02, .35, dw);
        float lace = smoothstep(.42, .8, snoise(lp(xz * vec2(2.5, 6.), .6)) * .5 + .5 + .25 * snoise(lp(xz * 9., .4)));
        float foam = exp(-max(-dw, 0.) * 30.) * exp(-max(dw, 0.) * 3.) * step(-.3, dw) * (.3 + .7 * lace) + marks(xz, u) * lace * .8;
        foam = clamp(foam, 0., 1.);
        nW.xz += cov * .07 * vec2(snoise(lp(xz * vec2(1.5, 3.), .8)), snoise(lp(xz * vec2(1.5, 3.) + 9., .8)));
        nW = normalize(nW);
        vec3 sand = mix(ink, haze, .35) * .12;
        col = mix(sand, sand * .32, wet); col = mix(col, ink * .7, sn);
        col *= 1. - pr * mix(.5, .2, sn) - bt * .5;
        col = mix(col, bgc * .5 + haze * .01, cov * .85);
        col = mix(col, ink * .5, foam);
        rough = mix(mix(.95, .3, wet), .7, sn); rough = mix(rough, .06, cov); rough = mix(rough, .85, foam);
        mirror = max(wet * .65, cov) * (1. - sn) * (1. - foam * .7);
        float mt = wt - mark.z, md = length(xz - mark.xy);
        glow = haze * .5 * exp(-pow((md - mt * 1.6) / .06, 2.)) * exp(-mt * 1.4) * step(0., mt) + ink * .035 * foam;
      }
    ` + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 bC, nW, bG; float bR, bM; beach(bC, nW, bR, bM, bG); diffuseColor.rgb = bC; totalEmissiveRadiance += bG;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bR;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * nW);')
      .replace('#include <opaque_fragment>', `vec3 Vv = normalize(cameraPosition - vW); float fres = .06 + .94 * pow(max(1. - max(dot(nW, Vv), 0.), 0.), 4.); float msp = max(dot(reflect(-Vv, nW), moonDir), 0.);
        vec4 rc = rmat * vec4(vW.x, hp, vW.z, 1.); vec3 rf = texture2D(refl, rc.xy / rc.w + nW.xz * .04).rgb;
        outgoingLight += rf * fres * bM * 1.5 + haze * bM * (pow(msp, 400.) * 3. + pow(msp, 40.) * .12);
        #include <opaque_fragment>`)
  }
  const terrain = new THREE.Mesh(new THREE.PlaneGeometry(240, 80, 600, 220).rotateX(-Math.PI / 2).translate(0, 0, Z0 + 30), terrainM)
  terrain.receiveShadow = true, (terrain.frustumCulled = false), scene.add(terrain)

  // ---- the sea: swells that break on the bar and come in as bores of foam, chop, the moon's path; it ends where the swash begins
  const SEA = `vec2 seaH(vec2 p){ float u = beachU(p), a = phase * 6.2831853, t = wt - lagx(p.x), k = floor(t / WP), h = 0., fo = 0.;
      h += .05 * sin(p.y * .7 + p.x * .05 - a * 10.) + .03 * sin(p.y * 1.3 - p.x * .4 - a * 17.) + .02 * sin(p.x * 1.1 + p.y * .9 + a * 13.);
      for (int j = 1; j < 3; j++) { float kk = k + float(j), A = waveA(kk, p.x), tau = t - kk * WP, ub = tau * 2.8, x = u - ub;
        float br = smoothstep(-14., -11., ub);
        float sw = .55 * A / 4. * exp(-x * x * mix(.12, .4, br)) * (x > 0. ? exp(-x * x * br * 4.) : 1.);
        h += sw * (1. - smoothstep(-4., 0., u) * .9);
        fo += br * ((x < 0. ? exp(x / 3.) * .6 : 0.) + exp(-x * x * 20.)); }
      float tau0 = t - k * WP; fo += exp(-tau0 / 1.6) * smoothstep(-7., -1., u) * .5 + smoothstep(-1.8, .2, u) * .5;
      float as = wt - surge.x; if (surgeA(p.x) > .1 && as < 0. && as > -6.) { float x = u - as * 2.8; h += .9 * surgeA(p.x) / 8. * exp(-x * x * .3); fo += exp(-x * x * 8.) + (x < 0. ? exp(x / 3.) * .6 : 0.); }
      return vec2(h, fo); }`
  const seaG = new THREE.PlaneGeometry(340, 1, 340, 150).rotateX(-Math.PI / 2), sgp = seaG.attributes.position
  for (let i = 0; i < sgp.count; i++) { const s2 = 0.5 - sgp.getZ(i); sgp.setZ(i, Z0 + 1.2 - 110 * s2 * s2) }
  const sea = new THREE.Mesh(seaG, new THREE.ShaderMaterial({ uniforms: WU,
    vertexShader: BEACH + SEA + `varying vec3 vW; void main(){ vec3 w = (modelMatrix * vec4(position, 1.)).xyz; w.y += seaH(w.xz).x; vW = w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: noise + BEACH + SEA + `uniform sampler2D refl; uniform mat4 rmat; uniform vec3 lc, haze, ink, bgc, moonDir, LP[7]; uniform float hp, fogD; varying vec3 vW;
      void main(){ vec2 p = vW.xz; float u = beachU(p); if (u > .15) discard;
        float e = .1; vec2 s0 = seaH(p); float hx = seaH(p + vec2(e, 0.)).x, hz = seaH(p + vec2(0., e)).x;
        vec3 n = normalize(vec3(s0.x - hx, e, s0.x - hz) + .1 * vec3(snoise(lp(p * vec2(.8, 1.6), 1.2)), 0., snoise(lp(p * vec2(.8, 1.6) + 5., 1.2))));
        vec3 Vv = normalize(cameraPosition - vW); float fres = .02 + .98 * pow(max(1. - max(dot(n, Vv), 0.), 0.), 5.);
        vec4 rc = rmat * vec4(vW.x, hp, vW.z, 1.); vec3 rf = texture2D(refl, rc.xy / rc.w + n.xz * .06).rgb;
        vec3 r = reflect(-Vv, n); float md = max(dot(r, moonDir), 0.), gl = pow(md, 220.) * 2.5 + pow(md, 22.) * .06;
        float fo = clamp(s0.y, 0., 1.) * smoothstep(.3, .75, snoise(vec3(p * vec2(.9, 2.2), 1.)) * .5 + .5 + .35 * s0.y);
        vec3 col = bgc * .5 + haze * .012 + rf * fres + haze * gl * (1. - fo);
        col = mix(col, ink * .4 * (.55 + .45 * max(dot(n, moonDir), 0.)), fo * .85);
        for (int i = 0; i < 7; i++) { vec3 d = LP[i] - vW; col += lc * fo * .1 / (1. + dot(d, d) * .4); }
        float fd = length(vW - cameraPosition); col = mix(col, bgc, 1. - exp(-fd * fd * fogD * fogD));
        gl_FragColor = vec4(col, 1.); }` }))
  sea.frustumCulled = false, scene.add(sea)

  // ---- the beast: legs, frame, and the things on it. makeBeast builds one (the distant one is plainer)
  const tubeM = new THREE.MeshStandardMaterial({ color: ink.clone().lerp(haze, 0.2).multiplyScalar(0.5), roughness: 0.45 }), hubM = new THREE.MeshStandardMaterial({ color: 0x24242a, roughness: 0.5, metalness: 0.5 })
  const Yv = V(0, 1, 0), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), ta = V(), tb = V(), td3 = V(), tm = V(), tsc = V()
  const rodGeo = (p0, p1, r) => { const dd = p1.clone().sub(p0), g = new THREE.CylinderGeometry(r, r, dd.length(), 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Yv, dd.normalize())); g.translate(...p0.clone().add(p1).multiplyScalar(0.5).toArray()); return g }
  const clean = g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }
  const makeBeast = (nm, rich) => {
    const g = new THREE.Group(), legs = [], half = ((nm - 1) / 2) * 0.8 + 0.3
    for (let k = 0; k < nm; k++) { const m = { z: (k - (nm - 1) / 2) * 0.8, ph: ((k * 2) % 3) * (TAU / 3) }; legs.push({ m, mirror: 1, z: m.z - 0.13 }, { m, mirror: -1, z: m.z + 0.13 }) }
    const bars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), tubeM, legs.length * BARS.length)
    const hubs = rich && new THREE.InstancedMesh(new THREE.SphereGeometry(0.032, 8, 6), hubM, legs.length * 7)
    const pads = rich && new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.075, 0.025, 10), hubM, legs.length)
    ;[bars, hubs, pads].forEach(o => o && ((o.castShadow = true), (o.frustumCulled = false), g.add(o)))
    const fr = [rodGeo(V(0, AXLE, -half), V(0, AXLE, half), 0.028)], top = AXLE + 0.65, rl = AXLE - Ll * S
    for (const s of [1, -1]) fr.push(rodGeo(V(s * La * S, rl, -half), V(s * La * S, rl, half), 0.024))
    for (let k = 0; k <= nm; k++) { const z = -half + (2 * half * k) / nm; fr.push(rodGeo(V(-La * S, rl, z), V(La * S, rl, z), 0.016), rodGeo(V(-La * S, rl, z), V(0, top, z), 0.016), rodGeo(V(La * S, rl, z), V(0, top, z), 0.016)) }
    fr.push(rodGeo(V(0, top, -half), V(0, top, half), 0.026))
    if (rich) for (const s of [1, -1]) { fr.push(rodGeo(V(s * 0.3, AXLE + 0.42, -half + 0.1), V(s * 0.3, AXLE + 0.42, half - 0.1), 0.014)); for (const z of [-half + 0.1, half - 0.1]) fr.push(rodGeo(V(s * 0.3, AXLE + 0.42, z), V(0, top, z), 0.012)) }
    const frame = new THREE.Mesh(mergeGeometries(fr.map(clean)), tubeM); frame.castShadow = frame.receiveShadow = true, g.add(frame)
    const toL = (p, leg, out) => out.set(leg.mirror * p[0] * S, AXLE + p[1] * S, leg.z)
    const feet = legs.map(() => V()), down = legs.map(() => false)
    const place = th => {
      legs.forEach((leg, li) => {
        const J = solve(leg.mirror > 0 ? th + leg.m.ph : Math.PI - (th + leg.m.ph))
        BARS.forEach(([u, v], bi) => { toL(J[u], leg, ta), toL(J[v], leg, tb), td3.subVectors(tb, ta); const l = td3.length(); tm.addVectors(ta, tb).multiplyScalar(0.5); bars.setMatrixAt(li * BARS.length + bi, m4.compose(tm, q4.setFromUnitVectors(Yv, td3.divideScalar(l)), tsc.set(1, l, 1))) })
        if (hubs) ['A', 'B', 'C', 'D', 'E', 'F', 'P'].forEach((k, hi) => hubs.setMatrixAt(li * 7 + hi, m4.makeTranslation(toL(J[k], leg, ta))))
        toL(J.F, leg, feet[li]), (down[li] = J.F[1] < ymin + 1.5)
        if (pads) pads.setMatrixAt(li, m4.makeTranslation(feet[li].x, feet[li].y - 0.01, feet[li].z))
      })
      bars.instanceMatrix.needsUpdate = true
      if (hubs) hubs.instanceMatrix.needsUpdate = pads.instanceMatrix.needsUpdate = true
    }
    return { g, legs, place, feet, down, half }
  }
  const beast = makeBeast(5, true), bg = beast.g
  // wings along the spine: sails that beat in the wind (Jansen's air pumps)
  const sailM = new THREE.MeshStandardMaterial({ color: ink.clone().lerp(haze, 0.3).multiplyScalar(0.6), emissive: lc, emissiveIntensity: 0.02, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.45, depthWrite: false })
  const wings = Array.from({ length: 12 }, (_, i) => {
    const side = i % 2 ? 1 : -1, w = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.26).rotateX(-Math.PI / 2).translate(0.23 * side, 0, 0), sailM)
    w.position.set(0, AXLE + 0.66, -1.75 + (3.5 * Math.floor(i / 2)) / 5 + (side > 0 ? 0.14 : 0)), (w.castShadow = true), bg.add(w); return { w, side, i }
  })
  // stomachs: rows of bottles that store air
  const bottleG = new THREE.LatheGeometry([[0, -0.15], [0.045, -0.15], [0.047, -0.12], [0.047, 0.05], [0.03, 0.1], [0.014, 0.12], [0.014, 0.15], [0, 0.15]].map(p => new THREE.Vector2(...p)), 10).rotateZ(Math.PI / 2)
  const bottles = new THREE.InstancedMesh(bottleG, new THREE.MeshStandardMaterial({ color: ink.clone().multiplyScalar(0.55), roughness: 0.15, transparent: true, opacity: 0.38, emissive: lc, emissiveIntensity: 0.05, depthWrite: false }), 18)
  for (let i = 0; i < 18; i++) { const s = i < 9 ? 1 : -1, z = -1.6 + ((i % 9) / 8) * 3.2; bottles.setMatrixAt(i, m4.makeTranslation(s * 0.42, AXLE + 0.47, z)) }
  bg.add(bottles)
  // feelers: tubes reaching down ahead of the outer legs, that taste the sand for water
  const feelers = new THREE.Group(); bg.add(feelers)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([V(sx * 0.53, AXLE - 0.12, sz * 1.95), V(sx * 0.9, 0.8, sz * 2.1), V(sx * 1.15, 0.25, sz * 2.15), V(sx * 1.2, 0.07, sz * 2.12)])
    const nz = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), hubM); nz.position.set(sx * 1.2, 0.06, sz * 2.12), feelers.add(new THREE.Mesh(new THREE.TubeGeometry(c, 16, 0.011, 5), tubeM), nz)
  }
  // the seven lanterns, round paper ones, swinging on cords under the spine
  const paperM = new THREE.ShaderMaterial({ uniforms: { lc: { value: lc } },
    vertexShader: 'varying vec3 vO, vN, vV; void main(){ vO = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 lc; varying vec3 vO, vN, vV; void main(){ float a = atan(vO.z, vO.x), rib = 1. - .45 * smoothstep(.06, 0., abs(fract(a * 1.9099) - .5) - .44), mu = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(lc * (.45 + .75 * mu) * rib * 1.1, 1.); }' })
  const lan = Array.from({ length: 7 }, (_, k) => -1.65 + k * 0.55).map((z, k) => {
    const g = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16).scale(1, 1.15, 1), paperM), cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.03, 12), hubM), base = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.025, 12), hubM), cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.36, 4), hubM)
    body.position.y = -0.48, (cap.position.y = -0.38), (base.position.y = -0.585), (cord.position.y = -0.2), g.add(body, cap, base, cord), g.position.set(0, AXLE + 0.63, z), bg.add(g)
    const light = new THREE.PointLight(lc, 0.55, 14, 1.6); light.position.y = -0.48, (light.castShadow = true), light.shadow.mapSize.set(512, 512), (light.shadow.bias = -0.003), Object.assign(light.shadow.camera, { near: 0.05, far: 14 }), g.add(light)
    return { g, light, ang: V(), vel: V(), k }
  })
  scene.add(L1(bg))
  // another, further down the shore, unlit: it only shows by the moon and its reflection
  const far = makeBeast(7, false); far.g.scale.setScalar(1.2), scene.add(L1(far.g))

  // ---- things on the beach: a wreck's ribs in the swash, driftwood, the wrack line of kelp and shells, sand fences, marram
  const woodM = new THREE.MeshStandardMaterial({ color: ink.clone().lerp(haze, 0.15).multiplyScalar(0.22), roughness: 0.6 }), driftM = new THREE.MeshStandardMaterial({ color: ink.clone().multiplyScalar(0.3), roughness: 0.85 })
  const WX = 9, WZ = zAt(9, 4.6), wreck = new THREE.Group(), wg = []
  const LENS = [1, 0.9, 0.45, 1, 1, 0.7, 1, 0.3, 0.85, 1, 0.6, 0.4]
  LENS.forEach((len, i) => { for (const sd of [1, -1]) { const l = len * (sd > 0 ? 1 : 0.8), pts = []; for (let j = 0; j <= 8; j++) { const a = (j / 8) * 1.6 * l; pts.push(V(-2.7 + i * 0.5, -0.25 + 1.3 * (1 - Math.cos(a)), sd * 1.15 * Math.sin(a))) } wg.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.06, 5)) } })
  wg.push(new THREE.BoxGeometry(6, 0.2, 0.26).translate(0, -0.15, 0))
  for (const [x0, a] of [[-1.2, 0.55], [0.6, 0.62], [-0.2, 0.9]]) { const y = -0.25 + 1.3 * (1 - Math.cos(a)), z = 1.15 * Math.sin(a); wg.push(new THREE.BoxGeometry(1.4, 0.05, 0.2).rotateX(-a).translate(x0, y, z)) }
  wreck.add(new THREE.Mesh(mergeGeometries(wg.map(clean)), woodM)), wreck.position.set(WX, Hb(WX, WZ) - 0.2, WZ), (wreck.rotation.y = 0.5), (wreck.rotation.z = 0.07)
  wreck.traverse(o => (o.castShadow = o.receiveShadow = true)), scene.add(L1(wreck))
  const OBST = [[WX, WZ, 3.4]]
  const lg = []
  for (const [x, u, yaw, len] of [[-13, 9.4, 0.4, 3.2], [-2.5, 10.8, 2.1, 2.4], [-9.5, 6.2, -0.6, 4], [19, 9.2, 1, 2.8], [-19, 8.2, 2.6, 3.4]]) {
    const z = zAt(x, u), g = new THREE.CylinderGeometry(0.09, 0.14, len, 9, 8).rotateZ(Math.PI / 2), p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.09 * Math.sin((p.getX(i) / len + 0.5) * Math.PI))
    const parts = [g, new THREE.CylinderGeometry(0.03, 0.06, 0.6, 6).rotateZ(-0.9).translate(len * 0.25, 0.22, 0.05), new THREE.CylinderGeometry(0.025, 0.05, 0.45, 6).rotateX(1).translate(-len * 0.2, 0.15, 0.18)]
    lg.push(...parts.map(q => clean(q).rotateY(yaw).translate(x, Hb(x, z) + 0.05, z))), OBST.push([x, z, len / 2 + 0.6])
  }
  const logs = new THREE.Mesh(mergeGeometries(lg), driftM); logs.castShadow = logs.receiveShadow = true, scene.add(L1(logs))
  const kelp = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1, 4, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0b120f, roughness: 0.65, side: THREE.DoubleSide }), 700)
  for (let i = 0; i < 700; i++) { const x = R(-40, 40), u = 7.7 + R(-0.4, 0.5) + Math.sin(x * 0.4) * 0.3, z = zAt(x, u); kelp.setMatrixAt(i, m4.compose(V(x, Hb(x, z) + 0.006, z), q4.setFromEuler(new THREE.Euler(R(-0.1, 0.1), R(TAU), R(-0.1, 0.1))), V(R(0.25, 0.7), 1, R(0.02, 0.05)))) }
  kelp.receiveShadow = true, scene.add(kelp)
  const shells = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: ink.clone().multiplyScalar(0.55), roughness: 0.5 }), 900)
  for (let i = 0; i < 900; i++) { const x = R(-35, 35), u = R(2.5, 9), z = zAt(x, u); shells.setMatrixAt(i, m4.compose(V(x, Hb(x, z), z), q4.setFromEuler(new THREE.Euler(R(TAU), R(TAU), R(TAU))), V(1, 0.4, 0.8).multiplyScalar(R(0.012, 0.03)))) }
  scene.add(shells)
  // sand fences along the foot of the dunes: slats on posts, wired, half buried
  const slatM4 = [], postM4 = [], wires = []
  for (const [ru, rh, bur, ph] of [[12.7, 1.0, 0.25, 0], [15.6, 0.85, 0.45, 2]]) {
    const wpts = [[], []]
    for (let x = -60; x < 60; x += 0.135) {
      const z = zAt(x, ru + 0.5 * Math.sin(x * 0.2 + ph)), y = Hb(x, z)
      if (Math.abs((x + 60) % 2.6) < 0.135) { postM4.push(new THREE.Matrix4().compose(V(x, y - 0.2, z), q4.setFromEuler(new THREE.Euler(R(-0.06, 0.06), 0, R(-0.06, 0.06))).clone(), V(1, rh + 0.35, 1))); wpts[0].push(V(x, y + 0.25, z + 0.02)), wpts[1].push(V(x, y + rh * 0.8, z + 0.02)) }
      if (Math.sin(x * 0.23 + ph) + Math.sin(x * 0.071 + ph * 3) > 1.35 || R() < 0.06) continue
      slatM4.push(new THREE.Matrix4().compose(V(x + R(-0.02, 0.02), y - bur * R(), z), q4.setFromEuler(new THREE.Euler(R(-0.12, 0.03), R(-0.1, 0.1), R(-0.07, 0.07))).clone(), V(1, rh * R(0.75, 1.1), 1)))
    }
    for (const w of wpts) wires.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(w), w.length * 3, 0.006, 3))
  }
  const slats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 1, 0.014).translate(0, 0.5, 0), driftM, slatM4.length); slatM4.forEach((m, i) => slats.setMatrixAt(i, m))
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 1, 0.08).translate(0, 0.5, 0), woodM, postM4.length); postM4.forEach((m, i) => posts.setMatrixAt(i, m))
  ;[slats, posts].forEach(o => ((o.castShadow = o.receiveShadow = true), scene.add(o)))
  scene.add(new THREE.Mesh(mergeGeometries(wires.map(clean)), hubM))
  // marram grass on the dunes, blown flat in the gusts
  const grassM = new THREE.MeshStandardMaterial({ color: ink.clone().lerp(haze, 0.3).multiplyScalar(0.2), roughness: 0.9, side: THREE.DoubleSide })
  grassM.onBeforeCompile = s => {
    Object.assign(s.uniforms, WU)
    s.vertexShader = BEACH + '\nuniform float gust, wph; uniform vec2 wdir;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.x *= 1. - position.y * .8;
      vec3 base = instanceMatrix[3].xyz; float gh = Hb(base.xz), k = position.y * position.y;
      float sway = .12 + .5 * gust + .08 * sin(wph * 3. + base.x * 1.3 + base.z) + .05 * sin(wph * 7. + base.z * 2.);
      transformed += inverse(mat3(instanceMatrix)) * (vec3(wdir.x, -.3 * k * gust, wdir.y) * k * sway + vec3(0., gh - .03, 0.));`)
  }
  const NG = 16000, grass = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.03, 0.75, 1, 5).translate(0, 0.375, 0), grassM, NG)
  for (let i = 0, c = 0; i < NG; i++) {
    if (i % 24 === 0) c = [R(-55, 55), R(12.4, 34)]
    const x = c[0] + R(-0.4, 0.4), z = zAt(x, c[1]) + R(-0.4, 0.4)
    grass.setMatrixAt(i, m4.compose(V(x, 0, z), q4.setFromEuler(new THREE.Euler(R(-0.35, 0.35), R(TAU), R(-0.35, 0.35))), V(1, R(0.5, 1.4), 1)))
  }
  grass.receiveShadow = true, (grass.frustumCulled = false), scene.add(grass)

  // ---- sanderlings: they run the edge of the swash, chasing it down and fleeing it up; the beast puts them up, and they wheel and land further on
  const bpart = (g, id, col) => { g = clean(g); const n = g.attributes.position.count, cs = new Float32Array(n * 3), py = g.attributes.position; for (let i = 0; i < n; i++) cs.set(col(py.getY(i)), i * 3); g.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(n).fill(id), 1)), g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); return g }
  const grey = ink.clone().multiplyScalar(0.6).toArray(), white = ink.clone().multiplyScalar(1).toArray(), blk = [0.02, 0.02, 0.02]
  const wingG = s => { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0.05, 0.088, 0, -0.07, 0.088, 0, -0.03, 0.088, s * 0.17], 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2)); return g }
  const birdG = mergeGeometries([
    bpart(new THREE.OctahedronGeometry(1, 1).scale(0.085, 0.042, 0.048).translate(0, 0.085, 0), 0, y => (y > 0.088 ? grey : white)),
    bpart(new THREE.OctahedronGeometry(0.03, 1).translate(0.072, 0.112, 0), 0, y => (y > 0.11 ? grey : white)),
    bpart(new THREE.ConeGeometry(0.006, 0.04, 4).rotateZ(-Math.PI / 2).translate(0.115, 0.108, 0), 0, () => blk),
    bpart(wingG(1), 1, () => grey), bpart(wingG(-1), -1, () => grey),
    bpart(new THREE.BoxGeometry(0.006, 0.065, 0.006).translate(0, 0.028, 0.014), 2, () => blk), bpart(new THREE.BoxGeometry(0.006, 0.065, 0.006).translate(0, 0.028, -0.014), 3, () => blk),
  ])
  const birdM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, emissive: haze, emissiveIntensity: 0.06 })
  birdM.onBeforeCompile = s => {
    s.vertexShader = 'attribute float part; attribute vec3 st;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      if (abs(part) > .5 && abs(part) < 1.5) { transformed.z *= mix(.22, 1., st.y); float a = st.x * part; vec3 q = transformed - vec3(0., .088, 0.);
        transformed = vec3(0., .088, 0.) + vec3(q.x, q.y * cos(a) + q.z * sin(a), -q.y * sin(a) + q.z * cos(a)); }
      if (part > 1.5) { float a = .7 * sin(st.z + (part > 2.5 ? 3.1416 : 0.)) * (1. - st.y); vec3 q = transformed - vec3(0., .06, 0.);
        transformed = vec3(0., .06, 0.) + vec3(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a), q.z); }`)
  }
  const birdSt = new THREE.InstancedBufferAttribute(new Float32Array(NB * 3), 3); birdG.setAttribute('st', birdSt)
  const birdsM = new THREE.InstancedMesh(birdG, birdM, NB); birdsM.frustumCulled = false, scene.add(L1(birdsM))
  let bs = 7; const br = () => ((bs = (bs * 16807) % 2147483647) / 2147483647)
  const birds = Array.from({ length: NB }, (_, i) => { const x = [-4, -12, 14][i % 3] + (br() - 0.5) * 4; return { x, z: zAt(x, 3 + br()), vx: 0, vz: 0, y: 0, vy: 0, fly: 0, off: 0.2 + br() * 0.9, T: 0, run: br() * TAU, flap: br() * TAU, yaw: br() * TAU, lx: 0, lu: 0, step: 0 } })

  // ---- snow falling, and spindrift streaming low over the dry sand
  const NF = 5000, fk = new Float32Array(NF * 4)
  for (let i = 0; i < NF; i++) fk.set([R(-1, 1), R(-1, 1), R(), R()], i * 4)
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NF * 3), 3)).setAttribute('k', new THREE.BufferAttribute(fk, 4)), new THREE.ShaderMaterial({
    uniforms: WU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 LP[7], lc, haze, ink, ctr; uniform vec2 res, wdir; uniform float phase, wo, gust; attribute vec4 k; varying vec3 vC;
      void main(){ float u = fract(phase * 3. + k.z); vec2 q = k.xy * 13. + wdir * (wo * .5 + u * (2. + 3. * gust));
        q = ctr.xz + mod(q - ctr.xz + 13., 26.) - 13.; vec3 p = vec3(q.x, ctr.y + 7. - u * 8., q.y);
        float lit = 0.; for (int i = 0; i < 7; i++) { vec3 d = LP[i] - p; lit += 1. / (1. + dot(d, d) * 3.); }
        vC = (lc * lit + haze * .05 + ink * .02) * smoothstep(0., .05, u) * smoothstep(1., .9, u);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1.2 + 2. * k.w) * res.y / 900. * 6. / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  flakes.frustumCulled = false, scene.add(flakes)
  const ND = 7000, dk = new Float32Array(ND * 2 * 4), dt2 = new Float32Array(ND * 2)
  for (let i = 0; i < ND; i++) { const k = [R(-1, 1), R(-1, 1), 1 + Math.floor(R(3)), R()]; dk.set(k, i * 8), dk.set(k, i * 8 + 4), (dt2[i * 2 + 1] = 1) }
  const drift = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(ND * 6), 3)).setAttribute('k', new THREE.BufferAttribute(dk, 4)).setAttribute('tail', new THREE.BufferAttribute(dt2, 1)), new THREE.ShaderMaterial({
    uniforms: WU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: BEACH + `uniform vec3 LP[7], lc, haze, ink, ctr; uniform vec2 wdir, res; uniform float wo, gust; attribute vec4 k; attribute float tail; varying vec3 vC;
      void main(){ vec2 q = k.xy * 15. + wdir * wo * k.z; q = ctr.xz + mod(q - ctr.xz + 15., 30.) - 15.;
        q -= wdir * tail * (.15 + .5 * gust) * k.z;
        float hop = .05 * k.w * abs(sin(phase * 6.2831853 * 20. * k.z + k.w * 40.));
        vec3 p = vec3(q.x, Hb(q) + .03 + hop, q.y);
        float lit = 0.; for (int i = 0; i < 7; i++) { vec3 d = LP[i] - p; lit += 1. / (1. + dot(d, d) * 2.); }
        float a = (.05 + .6 * gust) * smoothstep(6., 8.5, beachU(q)) * smoothstep(15., 10., length(q - ctr.xz));
        vC = (lc * lit * .5 + haze * .08 + ink * .05) * a * (1. - tail * .5) * 2.;
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1. + k.w) * res.y / 900. * 4. / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  drift.frustumCulled = false, scene.add(drift)
  scene.traverse(o => o.isLight && o.layers.enable(1))

  // ---- the walker's state, and how it decides where to go
  const Bs = { x: 0, z: 0, yaw: 0, th: 0, v: 0, mode: 'walk', goal: null, dir: 1, timer: 0, wait: 0, vPrev: 0, wet: 0 }
  const recPose = t => { const s = sRec(t), [x, z, tx, tz] = pathAt(s); return { x, z, yaw: Math.atan2(tz, -tx), th: (s / STRIDE) * TAU } }
  Object.assign(Bs, recPose(0)), (Bs.goal = { x: bez(1)[0], z: bez(1)[1] })
  const FW = () => [-Math.cos(Bs.yaw), Math.sin(Bs.yaw)]
  const wander = () => { const s = Math.random() < 0.5 ? -1 : 1; let x = clamp(Bs.x + s * (5 + Math.random() * 8), -18, 18); if (Math.abs(x - Bs.x) < 3) x = Bs.x - s * 6; const u = 4.6 + Math.random() * 4.5, z = zAt(x, u); if (Math.hypot(x - WX, z - WZ) < 4.5) x += x < WX ? -4 : 4; return { x, z: zAt(x, u) } }
  const fw = [V(), V(), V(), V(), V(), V(), V(), V(), V(), V()]
  const steerLive = (dt, t, g) => {
    const [Fx, Fz] = FW(), u0 = beachU(Bs.x, Bs.z)
    let wetF = false
    for (const p of fw) if (front(p.x, t) > beachU(p.x, p.z) + 0.02) wetF = true
    Bs.wet = wetF ? 1 : Math.max(0, Bs.wet - dt)
    const seaward = Fz * Bs.v < -0.05, upward = Fz * Bs.v > 0.05
    let vT = 0, W = null
    if (Bs.mode === 'walk' && ((wetF && seaward) || (u0 > 11.2 && upward))) (Bs.mode = 'stop'), (Bs.timer = 0.9), (Bs.dir = -Math.sign(Bs.v || 1)), (Bs.toSea = u0 > 11.2), (Bs.goal = null)
    if (Bs.mode === 'stop') { Bs.timer -= dt; if (Bs.timer < 0) (Bs.mode = 'back'), (Bs.timer = 4.5) }
    else if (Bs.mode === 'back') {
      vT = Bs.dir * 0.75; const mz = Bs.toSea ? -1 : 1; W = [Bs.dir * Fx, Bs.dir * Fz + mz * 0.9]
      Bs.timer -= dt; if (Bs.timer < 0 && !wetF) (Bs.mode = 'walk'), (Bs.goal = Bs.user || wander())
    } else {
      if (!Bs.goal) { Bs.wait -= dt; if (Bs.wait < 0) Bs.goal = wander() }
      else {
        const dx = Bs.goal.x - Bs.x, dz = Bs.goal.z - Bs.z, dist = Math.hypot(dx, dz)
        if (dist < 0.9) (Bs.goal = Bs.user = null), (Bs.wait = 4)
        else {
          const ahead = (Fx * dx + Fz * dz) / dist; if (ahead > 0.15) Bs.dir = 1; else if (ahead < -0.15) Bs.dir = -1
          W = [dx / dist, dz / dist]; vT = Bs.dir * sm(0.3, 2.5, dist)
        }
      }
    }
    if (W) { // steer: round obstacles, then turn whichever way brings the walking direction to W
      for (const [ox, oz, r] of OBST) { const ax = Bs.x - ox, az = Bs.z - oz, d = Math.hypot(ax, az); if (d < r + 2.2) (W[0] += (ax / d) * (r + 2.2 - d) * 0.8), (W[1] += (az / d) * (r + 2.2 - d) * 0.8) }
      const l = Math.hypot(W[0], W[1]) || 1, wx = W[0] / l, wz = W[1] / l, turn = 0.45 * dt * clamp(Math.abs(Bs.v) / 0.4, 0, 1)
      const score = y => Bs.dir * (-Math.cos(y) * wx + Math.sin(y) * wz)
      if (score(Bs.yaw + turn) > score(Bs.yaw) && score(Bs.yaw + turn) >= score(Bs.yaw - turn)) Bs.yaw += turn
      else if (score(Bs.yaw - turn) > score(Bs.yaw)) Bs.yaw -= turn
    }
    vT *= 1 + 1.4 * g
    Bs.v += (vT - Bs.v) * Math.min(1, dt * (Bs.mode === 'stop' ? 4 : 1.2))
    const ds = Bs.v * dt, [Gx, Gz] = FW()
    Bs.th += (ds / STRIDE) * TAU, (Bs.x += Gx * ds), (Bs.z += Gz * ds)
    Bs.x = clamp(Bs.x, -22, 22)
  }
  const tilt = new THREE.Euler(0, 0, 0, 'YXZ')
  const poseBeast = () => {
    const cy = Math.cos(Bs.yaw), sy = Math.sin(Bs.yaw), at = (lx, lz) => Hb(Bs.x + lx * cy + lz * sy, Bs.z - lx * sy + lz * cy)
    const hx0 = at(-0.6, 0), hx1 = at(0.6, 0), hz0 = at(0, -1.8), hz1 = at(0, 1.8)
    bg.position.set(Bs.x, (hx0 + hx1 + hz0 + hz1 + at(0, 0)) / 5, Bs.z)
    tilt.set(-Math.atan((hz1 - hz0) / 3.6), Bs.yaw, Math.atan((hx1 - hx0) / 1.2)), bg.quaternion.setFromEuler(tilt)
    beast.place(Bs.th), bg.updateMatrixWorld(true)
    beast.feet.forEach((p, i) => fw[i].copy(p).applyMatrix4(bg.matrixWorld))
  }
  const distBeast = (x, z) => { const ax = Math.sin(Bs.yaw), az = Math.cos(Bs.yaw), dx = x - Bs.x, dz = z - Bs.z, s = clamp(dx * ax + dz * az, -2.1, 2.1), px = dx - ax * s, pz = dz - az * s, d = Math.hypot(px, pz) || 1e-3; return [Math.max(0, d - 0.9), px / d, pz / d] }

  // ---- birds
  const flush = (b, ox, oz, hop) => {
    if (b.fly) return
    b.fly = 1, (b.T = hop ? 0.7 : 2.5 + br() * 2.5)
    const dx = b.x - ox, dz = b.z - oz, d = Math.hypot(dx, dz) || 1
    b.vx = (dx / d) * 3.5, (b.vz = (dz / d) * 2 - (hop ? -1.5 : 1)), (b.vy = hop ? 2 : 2.8)
    if (hop) (b.lx = b.x), (b.lu = beachU(b.x, b.z) + 1.5)
    else { const side = Math.sign(b.x - Bs.x) || 1; (b.lx = clamp(Bs.x + side * (6 + br() * 4), -22, 22)), (b.lu = -1) }
  }
  const stepBirds = (dt, t) => {
    let ns = 10
    for (let i = 0; i < NB; i++) {
      const b = birds[i]
      if (!b.fly) {
        const u = beachU(b.x, b.z), fr = front(b.x, t), want = clamp(Math.max(fr, -0.2) + b.off, -0.5, 7.5)
        let ax = Math.sin(t * 0.6 + b.off * 9) * 0.6 - b.vx * 2.5, az = clamp((want - u) * 9, -16, 16) - b.vz * 4
        for (let j = 0; j < NB; j++) { if (j === i || birds[j].fly) continue; const dx = b.x - birds[j].x, dz = b.z - birds[j].z, d2 = dx * dx + dz * dz; if (d2 < 0.07 && d2 > 1e-6) (ax += (dx / d2) * 0.3), (az += (dz / d2) * 0.3) }
        const [d, nx, nz] = distBeast(b.x, b.z)
        if (d < 4.2) (ax += nx * (4.2 - d) * 7), (az += nz * (4.2 - d) * 7)
        b.vx += ax * dt, (b.vz += az * dt)
        const sp = Math.hypot(b.vx, b.vz); if (sp > 4.6) (b.vx *= 4.6 / sp), (b.vz *= 4.6 / sp)
        b.x += b.vx * dt, (b.z += b.vz * dt), (b.y = 0)
        const r0 = b.run; b.run += dt * Math.min(sp, 3.8) * 30
        if (Math.floor(r0 / Math.PI) !== Math.floor(b.run / Math.PI) && ns < NST) { const side = Math.floor(b.run / Math.PI) % 2 ? 1 : -1; stP.set([b.x + Math.sin(b.yaw) * 0.015 * side, 0, b.z + Math.cos(b.yaw) * 0.015 * side], ns * 3), stK.set([1, 0, 3, 1], ns * 4), ns++ }
        if (sp > 0.15) b.yaw = Math.atan2(-b.vz, b.vx)
        if (d < 1.8) { flush(b, Bs.x, Bs.z, false); for (const o of birds) if (!o.fly && Math.hypot(o.x - b.x, o.z - b.z) < 2.5) { flush(o, Bs.x, Bs.z, false), (o.lx = b.lx + (br() - 0.5) * 2) } }
        else if (fr - u > 1.4) flush(b, b.x, b.z - 1, true)
      } else {
        const lu = b.lu > 0 ? b.lu : Math.max(front(b.lx, t), 0.3) + b.off, tx = b.lx, tz = zAt(b.lx, lu) - (b.T > 1.2 ? 3 : 0), ty = b.T > 0.4 ? 1.6 : 0
        const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, d = Math.hypot(dx, dy, dz) || 1, spd = 5.5 * Math.min(1, 0.4 + d / 3)
        let ax = (dx / d) * spd - b.vx, ay = (dy / d) * spd - b.vy, az = (dz / d) * spd - b.vz
        for (const o of birds) { if (o === b || !o.fly) continue; const ex = b.x - o.x, ey = b.y - o.y, ez = b.z - o.z, e2 = ex * ex + ey * ey + ez * ez; if (e2 < 2.5 && e2 > 1e-6) { ax += (o.vx - b.vx) * 0.3 + (ex / e2) * 0.15; ay += (o.vy - b.vy) * 0.3 + (ey / e2) * 0.15; az += (o.vz - b.vz) * 0.3 + (ez / e2) * 0.15 } }
        const k = Math.min(1, dt * 2.5); b.vx += ax * k, (b.vy += ay * k), (b.vz += az * k)
        b.x += b.vx * dt, (b.y = Math.max(0, b.y + b.vy * dt)), (b.z += b.vz * dt), (b.T -= dt)
        b.flap += dt * (b.vy > -0.4 || b.T > 0.3 ? 40 : 6)
        b.yaw = Math.atan2(-b.vz, b.vx)
        if (b.T < 0 && Math.hypot(tx - b.x, tz - b.z) < 1 && b.y < 0.25) (b.fly = 0), (b.y = 0), (b.vx *= 0.2), (b.vz *= 0.2), (b.vy = 0)
      }
    }
    for (; ns < NST; ns++) stK[ns * 4 + 2] = 0
  }
  const bq = new THREE.Quaternion(), be = new THREE.Euler()
  const drawBirds = t => {
    birds.forEach((b, i) => {
      const sp = Math.hypot(b.vx, b.vz), peck = !b.fly && sp < 0.3 ? Math.max(0, Math.sin(t * 6 + b.off * 20)) ** 4 : 0
      be.set(0, b.yaw, b.fly ? clamp(b.vy * 0.15, -0.4, 0.4) : -peck * 0.6 - (sp > 1 ? 0.15 : 0), 'YXZ'), bq.setFromEuler(be)
      birdsM.setMatrixAt(i, m4.compose(tm.set(b.x, Hb(b.x, b.z) + b.y + (b.fly ? 0 : Math.abs(Math.sin(b.run)) * 0.006), b.z), bq, tsc.setScalar(1.8)))
      birdSt.setXYZ(i, b.fly ? 0.9 * Math.sin(b.flap) : 0, b.fly, b.run)
    })
    birdsM.instanceMatrix.needsUpdate = birdSt.needsUpdate = true
  }

  // ---- lanterns: pendulums, nudged by the gait, the wind, and the body's starts and stops
  const swing = (dt, p, acc, g) => lan.forEach(L => {
    const fz = Math.sin(Bs.th * 3 + L.k) * 0.6 + Math.sin(p * TAU * 2 + L.k) * (0.4 + 1.2 * g), fx = Math.cos(Bs.th * 3 + L.k * 2) * 0.8 - acc * 6
    L.vel.x += ((-9.8 / 0.45) * L.ang.x + fx) * dt - L.vel.x * 0.6 * dt, (L.vel.z += ((-9.8 / 0.45) * L.ang.z + fz) * dt - L.vel.z * 0.6 * dt)
    L.ang.addScaledVector(L.vel, dt), L.g.rotation.set(L.ang.z, 0, -L.ang.x)
  })
  const stampFeet = () => {
    beast.down.forEach((on, i) => { stP.set([fw[i].x, 0, fw[i].z], i * 3), stK.set([on ? 1 : 0, Bs.yaw, on ? 9 : 0, 0], i * 4) })
  }

  // ---- pre-roll: walk the last loop so the sand already has its prints, the birds their places
  for (let i = 0; i < LOOP * 30; i++) {
    const t = i / 30; U.time.value = t, (U.phase.value = t / LOOP)
    Object.assign(Bs, recPose(t)), poseBeast(), stampFeet(), stepBirds(1 / 30, t), trailStep(1 / 30)
  }
  for (let i = 0; i < 300; i++) swing(1 / 60, i / 300, 0, 0)
  Object.assign(Bs, recPose(0)), (Bs.v = 0), (Bs.mode = 'walk')

  // ---- interaction
  let down = null, gust = 0, last = 0, wo = 0, wph = 0, azL = 0, elL = 0
  const ray = new THREE.Raycaster(), camT = V(Bs.x, 0.9, Bs.z)
  addEventListener('pointerdown', e => (down = { t: performance.now() }))
  addEventListener('pointerup', () => {
    if (down && performance.now() - down.t < 250) {
      ray.setFromCamera(pointer, camera); const o = ray.ray.origin, d = ray.ray.direction
      for (let s = 0.5; s < 120; s += 0.2) {
        const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s, u = beachU(x, z)
        if (u < 0.3 ? y < 0.05 : y < Hb(x, z)) {
          if (u < 0.3) { if (U.time.value - surge.x > 7) surge.set(U.time.value + 1.5, 9, x) }
          else { const gx = clamp(x, -21, 21); Bs.user = { x: gx, z: zAt(gx, Math.min(u, 10)) }; if (Bs.mode === 'walk') Bs.goal = Bs.user; WU.mark.value.set(x, z, U.time.value, 0); for (const b of birds) if (Math.hypot(b.x - x, b.z - z) < 3) flush(b, x, z, false) }
          break
        }
      }
    }
    down = null
  })

  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    const holding = !REC && down && performance.now() - down.t > 250
    gust += ((REC ? 0.25 * sm(0.55, 0.62, p) * (1 - sm(0.8, 0.88, p)) : holding ? 1 : 0) - gust) * Math.min(1, dt * 2)
    WU.gust.value = gust
    if (REC) { const r = recPose(t); Bs.vPrev = Bs.v; Bs.v = (sRec(t + 0.01) - sRec(t)) / 0.01; Object.assign(Bs, r) }
    else (Bs.vPrev = Bs.v), steerLive(dt, t, gust)
    poseBeast()
    const acc = dt > 0 ? (Bs.v - Bs.vPrev) / dt : 0
    for (let n = 0; n < 4; n++) swing(dt / 4, p, clamp(acc, -3, 3), gust)
    lan.forEach((L, i) => L.light.getWorldPosition(LP[i]))
    // feelers twitch while they taste water
    const tw = REC ? sm(8.7, 9, t % LOOP) * (1 - sm(10.2, 10.6, t % LOOP)) : Bs.wet
    feelers.rotation.x = tw * 0.06 * Math.sin(t * 23)
    wph = REC ? p * TAU * 8 : wph + dt * (TAU * 8 / LOOP) * (1 + 2 * gust); WU.wph.value = wph
    wo = REC ? p * 52 : wo + dt * 2.17 * (1 + 2.5 * gust); WU.wo.value = wo
    wings.forEach(({ w, side, i }) => (w.rotation.z = side * (0.35 + (0.2 + 0.55 * gust) * Math.sin(wph * 2 + i * 0.7))))
    // the far one walks to and fro along the waterline
    const fx = 33 + 5 * Math.sin(TAU * p); far.g.position.set(fx, Hb(fx, zAt(fx, 4.4)), zAt(fx, 4.4)), far.place(-((fx - 33) / (STRIDE * 1.2)) * TAU)
    stepBirds(dt, t), drawBirds(t), stampFeet(), trailStep(dt)
    // camera: round the walker, slowly; the mouse turns it
    const tgt = V(Bs.x, bg.position.y + 0.85, Bs.z)
    if (REC) camT.copy(tgt); else camT.lerp(tgt, 1 - Math.exp(-dt * 1.5))
    if (pointer.active && !REC) (azL += (pointer.x * 1.4 - azL) * 0.04), (elL += (pointer.y * 1.2 - elL) * 0.04)
    const az = (REC ? 1.5 + 0.5 * Math.sin(TAU * p + 1) : 1.5 + 0.5 * Math.sin((TAU * t) / LOOP / 2 + 1)) + azL, cr = 10.5 * Math.max(1, 1 / camera.aspect)
    const cx = camT.x + Math.sin(az) * cr, cz = camT.z + Math.cos(az) * cr
    camera.position.set(cx, Math.max(camT.y + 1.9 - elL * 1.5, Hb(cx, cz) + 1.1), cz), camera.lookAt(camT), camera.updateMatrixWorld()
    WU.ctr.value.copy(camT)
    // the moon's shadow box follows; the mirror under the beast, rendered first so it shares this frame's shadows
    moon.target.position.copy(camT), moon.position.copy(camT).addScaledVector(MOON, 40), moon.target.updateMatrixWorld()
    const hp = Hb(Bs.x, Bs.z) - 0.02; WU.hp.value = hp
    rcam.fov = camera.fov, (rcam.aspect = camera.aspect), (rcam.near = 0.1), (rcam.far = 400), rcam.updateProjectionMatrix()
    rcam.position.set(camera.position.x, 2 * hp - camera.position.y, camera.position.z), rcam.up.set(0, 1, 0), rcam.lookAt(camT.x, 2 * hp - camT.y, camT.z), rcam.updateMatrixWorld()
    WU.rmat.value.copy(bias).multiply(rcam.projectionMatrix).multiply(rcam.matrixWorldInverse)
    renderer.shadowMap.needsUpdate = true
    renderer.setRenderTarget(reflRT), renderer.render(scene, rcam), renderer.setRenderTarget(null)
  }
}, { loop: LOOP, eye: [5.2, 2.1, 6.2], fog: 0.02, bloom: 0.6, blend: 1, drift: 0, parallax: 0, poster: 0.38 })
