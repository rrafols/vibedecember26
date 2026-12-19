// c · crystal: snowflakes growing in the cold, seen through a macro lens. Sixteen snow crystals hang in the dark air high
// above a snowy pine valley, each grown live on the GPU with Reiter's hexagonal cellular automaton: on a hex grid every
// cell holds water (s ≥ 1 is ice); cells that are ice or touch ice are "receptive" and keep what they get (plus a little γ
// from the air), the rest is vapour that diffuses (α) and is fed from far away at the background humidity β. The ice is a
// diffusion-limited sink, so corners win and the growth front splits into the six-fold dendrites, sectored plates and
// ferns of a real snowfall. Each crystal falls through its own history of air (its β/γ/α change as it grows, as a real
// crystal's does falling through different cloud layers), so a plate may sprout arms, or arms grow plate tips.
// Their lives are staggered and loop: nucleate, grow, then sublimate in dry air (exposed ice loses mass in proportion to
// its exposed faces, so tips and thin arms go first), back into a seed. The state is a function of the step count, so any
// frame can be rebuilt by stepping from a reset. Every tile steps on its own ping-pong buffer, only as often as it needs.
// Rendering: a display pass turns the CA into ice (cover, a thickness from each cell's freezing time — old ice is thick,
// so ribs run down the arms where the tips passed first — growth bands, and the light from the heart that leaks out
// where the surface tilts and at the edges); the plates are drawn with refraction of the air behind, chromatic
// dispersion, thin-film iridescent glints of the moonlight and a Fresnel sky. The sixteen lights are the hearts: each
// crystal holds one soft light at its nucleus. A lens: the camera pulls focus from crystal to crystal; out of focus
// the ice is blurred through its own mip chain and the hearts open into hexagonal aperture bokeh, chromatic at the rim;
// the valley behind goes through a hex bokeh too, and diamond dust sparkles in and out of focus.
// Click a crystal: you breathe on it — a pulse of humidity: its light flares and the growth front branches suddenly.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm2, ridged, paint, sky, halo } from './kit.js'

const MU = 0.004, N = 16, LOOP = 48, LIV = 2, TS = 256, RC = 120, AT = 1024, NM = 900
// Recipes: segments of [steps, β, γ, α] (the last runs on), and the steps a CPU run took to reach 0.9 of the grid
const RECIPES = [
  [[[1e9, 0.4, 0.001, 1]], 2228], // stellar dendrite
  [[[1e9, 0.35, 0.0005, 2]], 1688], // fern
  [[[100, 0.8, 0.005, 0.6], [1e9, 0.4, 0.001, 1]], 250], // plate, then arms
  [[[900, 0.4, 0.001, 1], [1e9, 0.65, 0.012, 2]], 1427], // arms, then plate tips
  [[[1e9, 0.6, 0.03, 1]], 430], // sectored plate
  [[[1e9, 0.7, 0.02, 0.5]], 536], // broad-branched plate
  [[[1e9, 0.3, 0.0001, 1.5]], 3253], // needle-fine dendrite
  [[[400, 0.4, 0.001, 1], [150, 0.75, 0.04, 1], [1e9, 0.4, 0.001, 1]], 1962], // dendrite with a plate band
  [[[1e9, 0.5, 0.01, 1]], 964],
  [[[600, 0.45, 0.0005, 1.2], [1e9, 0.6, 0.02, 0.7]], 1299], // dendrite into sectored tips
  [[[1e9, 0.38, 0.002, 1]], 2438],
  [[[1e9, 0.45, 0.008, 1]], 1282],
  [[[1e9, 0.6, 0.004, 1.6]], 428],
  [[[1e9, 0.42, 0.0035, 0.8]], 2130],
  [[[1e9, 0.5, 0.0002, 0.8]], 1497],
  [[[150, 0.65, 0.0001, 1], [1e9, 0.9, 0.05, 1]], 383], // star, then a hexagonal plate round it
]
const HEROES = [3, 7, 0, 9, 4, 11], NH = HEROES.length, G0 = 0.03, G1 = 0.74, M1 = 0.95

const FS = `vec2 ax(vec2 x){ float r = x.y / .8660254; return vec2(x.x - r * .5, r); }
  float hexd(vec2 a){ return (abs(a.x) + abs(a.y) + abs(a.x + a.y)) * .5; }`

go('crystal', ({ scene, camera, renderer }) => {
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.1)), (scene.environmentIntensity = 0.1), (scene.fog = null)
  const acc = new THREE.Color(C.accent), hz = new THREE.Color(C.haze), ink = new THREE.Color(C.ink)

  // ======================================================================================= the automaton
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, ...o })
  const BUF = [rt(AT, AT), rt(AT, AT)]
  const DISP = rt(AT, AT, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true })
  const simScene = new THREE.Scene(), simCam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  quad.frustumCulled = false, simScene.add(quad)
  const stepM = new THREE.ShaderMaterial({
    uniforms: { src: { value: null }, org: { value: new THREE.Vector2() }, mode: { value: 0 }, beta: { value: 0.4 }, gamma: { value: 0 }, alpha: { value: 1 }, hum: { value: 0 }, k: { value: 0 }, mu: { value: 0.05 }, b0: { value: 0.4 } },
    vertexShader: `uniform vec2 org; void main(){ gl_Position = vec4((org + (position.xy * .5 + .5) * ${TS}.) / ${AT}. * 2. - 1., 0., 1.); }`,
    fragmentShader: `uniform sampler2D src; uniform vec2 org; uniform float mode, beta, gamma, alpha, hum, k, mu, b0;
      float g[25];
      float S(int a, int b){ return g[(a + 2) * 5 + b + 2]; }
      bool F(int a, int b){ return S(a, b) >= 1.; }
      bool R(int a, int b){ return F(a, b) || F(a + 1, b) || F(a - 1, b) || F(a, b + 1) || F(a, b - 1) || F(a + 1, b - 1) || F(a - 1, b + 1); }
      void main(){
        ivec2 p = ivec2(gl_FragCoord.xy), l = p - ivec2(org) - ${TS / 2}; int q = l.x, r = l.y;
        vec4 me = texelFetch(src, p, 0);
        if (mode < .5) { gl_FragColor = vec4(q == 0 && r == 0 ? 1. : b0, 0., 0., 0.); return; }
        int hd = (abs(q) + abs(r) + abs(q + r)) / 2;
        if (hd > ${RC}) { gl_FragColor = vec4(mode < 1.5 ? min(beta + hum * .3, .95) : me.r, 0., 0., 0.); return; }
        for (int a = -2; a <= 2; a++) for (int b = -2; b <= 2; b++) g[(a + 2) * 5 + b + 2] = texelFetch(src, p + ivec2(a, b), 0).r;
        float s = S(0, 0); vec4 o = me;
        if (mode < 1.5) {
          // Reiter: receptive cells keep their water and gain γ; the rest is vapour, which diffuses; receptive cells are
          // sinks in the diffusion (their vapour counts as 0). A breath adds vapour everywhere and raises γ
          bool rc = R(0, 0); float add = hum * .003;
          float u = rc ? s + gamma + hum * .008 : 0., v = rc ? 0. : s + add;
          float sum = (R(1, 0) ? 0. : S(1, 0) + add) + (R(-1, 0) ? 0. : S(-1, 0) + add) + (R(0, 1) ? 0. : S(0, 1) + add)
                    + (R(0, -1) ? 0. : S(0, -1) + add) + (R(1, -1) ? 0. : S(1, -1) + add) + (R(-1, 1) ? 0. : S(-1, 1) + add);
          float sn = u + v + alpha / 12. * (sum - 6. * v);
          o.r = sn;
          if (sn >= 1. && s < 1.) o.g = k, o.b = hum;
        } else if (s >= 1.) {
          // sublimation: ice loses mass through every face open to the dry air
          float e = (F(1, 0) ? 0. : 1.) + (F(-1, 0) ? 0. : 1.) + (F(0, 1) ? 0. : 1.) + (F(0, -1) ? 0. : 1.) + (F(1, -1) ? 0. : 1.) + (F(-1, 1) ? 0. : 1.);
          float sn = min(s, 1.6) - mu * e * (1. - .85 * hum);
          o.r = sn < 1. ? .1 : sn;
        }
        gl_FragColor = o;
      }`,
  })
  // the display pass: ice cover, thickness from the freezing time, and the heart's light let out at tilts and edges
  const dispM = new THREE.ShaderMaterial({
    uniforms: { A: { value: BUF[0].texture }, B: { value: BUF[1].texture }, cur: { value: new Float32Array(N) }, gF: { value: new Float32Array(N) }, gN: { value: new Float32Array(N).fill(1) }, mF: { value: new Float32Array(N) }, gs: { value: 1 } },
    vertexShader: `void main(){ gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `uniform sampler2D A, B; uniform float cur[${N}], gF[${N}], gN[${N}], mF[${N}], gs;
      float gf, gn, mf;
      vec4 at(ivec2 p, bool b){ return b ? texelFetch(B, p, 0) : texelFetch(A, p, 0); }
      float H(vec4 c){
        if (c.r < 1.) return 0.;
        float a = clamp((gf - c.g) / gn, 0., 1.), band = smoothstep(.35, .65, abs(fract(c.g / gn * 7.) - .5) * 2.);
        return (.25 + .75 * sqrt(a) + .08 * band) * (1. - .5 * mf);
      }
      void main(){
        ivec2 p = ivec2(gl_FragCoord.xy), t = p / ${TS}, l = p - t * ${TS} - ${TS / 2}; int i = t.x + 4 * t.y; bool b = cur[i] > .5;
        gf = gF[i], gn = gN[i], mf = mF[i];
        int hd = (abs(l.x) + abs(l.y) + abs(l.x + l.y)) / 2;
        if (hd > ${RC + 2}) { gl_FragColor = vec4(0.); return; }
        ivec2 D[6] = ivec2[6](ivec2(1, 0), ivec2(0, 1), ivec2(-1, 1), ivec2(-1, 0), ivec2(0, -1), ivec2(1, -1));
        vec4 c = at(p, b); float h0 = H(c); bool f = c.r >= 1.;
        vec2 grad = vec2(0.); float open = 0., near = 0.;
        for (int j = 0; j < 6; j++) {
          vec4 n = at(p + D[j], b); float a = float(j) * 1.0471976; bool fn = n.r >= 1.;
          grad += (H(n) - h0) * vec2(cos(a), sin(a)) / 3.;
          open += fn ? 0. : 1.; near += fn ? 1. : 0.;
        }
        float mask = f ? 1. : (near > 0. ? clamp((c.r - .55) / .45, 0., 1.) * .5 : 0.);
        vec2 x = vec2(float(l.x) + float(l.y) * .5, float(l.y) * .8660254); float r = length(x);
        float I = exp(-r / 95.) * (.5 + .6 / (1. + r * .1));
        float edge = f ? open / 6. : 0.;
        float glow = mask * I * (.006 + gs * 22. * pow(length(grad), 1.15) + .8 * edge) + c.b * mask * I * .5;
        gl_FragColor = vec4(mask, h0, glow / (1. + glow * 1.2), c.b * mask);
      }`,
  })

  // the crystals: a recipe, a place in the air, a size, a life offset, a heart
  seed(16)
  const CR = []
  const ord = [...Array(N).keys()].filter(i => !HEROES.includes(i))
  HEROES.forEach((ri, k) => {
    const a = (k / NH) * TAU, pc = (k + 0.68) / NH
    CR.push({ ri, hero: k, base: V(Math.cos(a) * 3.3, 0.55 * Math.sin(k * 1.9), Math.sin(a) * 3.3), nb: V(Math.cos(a), 0.12, Math.sin(a)).normalize(), rho: 0.56, off: (((0.36 - LIV * pc) % 1) + 1) % 1 })
  })
  ord.forEach((ri, j) => {
    let p; for (let tries = 0; tries < 200; tries++) { p = V(rr(-9.5, 9.5), rr(-2.4, 2.4), rr(-9.5, 9.5)); const d = Math.hypot(p.x, p.z); if (((d > 0.6 && d < 2.1) || (d > 7.4 && d < 9.5)) && CR.every(c => c.base.distanceTo(p) > 2.2)) break }
    CR.push({ ri, hero: -1, base: p, nb: V(rr(-1, 1), rr(-0.4, 0.4), rr(-1, 1)).normalize(), rho: rr(0.42, 0.66), off: (j + 0.5) / ord.length })
  })
  CR.forEach((c, i) => {
    const [sch, steps] = RECIPES[c.ri]
    Object.assign(c, { i, sch, Ng: Math.floor(steps * 0.92), org: new THREE.Vector2((i % 4) * TS, Math.floor(i / 4) * TS), n: -1, cur: 0, hum: 0, tHum: -99,
      spin: (hash(i * 3.1) < 0.5 ? -1 : 1) * (1 + Math.floor(hash(i * 7.7) * 2)), tf: 1 + Math.floor(hash(i * 5.3) * 3), ph: hash(i * 9.1) * TAU, ph2: hash(i * 2.9) * TAU,
      hc: acc.clone().offsetHSL((hash(i * 4.4) - 0.5) * 0.08, 0, (hash(i * 1.3) - 0.5) * 0.1), I0: 0.9 + 0.3 * hash(i * 6.6), pos: V(), q: new THREE.Quaternion() })
  })
  const target = (c, p) => {
    const u = (((LIV * p + c.off) % 1) + 1) % 1
    if (u < G0) return { u, n: 0 }
    if (u < G1) return { u, n: Math.floor(((u - G0) / (G1 - G0)) * c.Ng) }
    if (u < M1) return { u, n: c.Ng + Math.floor(((u - G1) / (M1 - G1)) * NM) }
    return { u, n: c.Ng + NM }
  }
  const sim = m => (stepM.uniforms.src.value = BUF[m.cur].texture, renderer.setRenderTarget(BUF[1 - m.cur]), renderer.render(simScene, simCam), (m.cur ^= 1))
  const reset = c => { quad.material = stepM; const s = stepM.uniforms; s.org.value.copy(c.org), (s.mode.value = 0), (s.b0.value = c.sch[0][1]); sim(c); c.n = 0 }
  const step = (c, k) => {
    const s = stepM.uniforms; let acc0 = 0, seg = c.sch[c.sch.length - 1]
    for (const g of c.sch) { acc0 += g[0]; if (k < acc0) { seg = g; break } }
    s.org.value.copy(c.org), (s.mode.value = k < c.Ng ? 1 : 2), (s.beta.value = seg[1]), (s.gamma.value = seg[2]), (s.alpha.value = seg[3]), (s.hum.value = c.hum), (s.k.value = k), (s.mu.value = MU)
    sim(c)
  }
  const advance = (p, now) => {
    const ac = renderer.autoClear; renderer.autoClear = false
    let budget = REC ? Infinity : 320
    for (const c of CR) {
      c.hum = REC ? 0 : Math.max(0, Math.exp(-(now - c.tHum) / 1.4) - 0.02)
      const { u, n } = target(c, p); c.u = u
      if (c.n < 0 || n < c.n) reset(c)
      quad.material = stepM
      while (c.n < n && budget > 0) step(c, c.n), c.n++, budget--
    }
    const d = dispM.uniforms
    CR.forEach((c, i) => ((d.cur.value[i] = c.cur), (d.gF.value[i] = Math.min(c.n, c.Ng)), (d.gN.value[i] = c.Ng), (d.mF.value[i] = clamp((c.n - c.Ng) / NM))))
    quad.material = dispM, renderer.setRenderTarget(DISP), renderer.render(simScene, simCam)
    renderer.setRenderTarget(null), (renderer.autoClear = ac)
  }

  // ======================================================================================= the valley far below
  const bgScene = new THREE.Scene()
  bgScene.fog = new THREE.FogExp2(new THREE.Color(0x0a161c).lerp(hz, 0.08), 0.0042)
  sky(bgScene, { r: 190, top: 0x02030c, horizon: new THREE.Color(0x0c2028).lerp(hz, 0.12).getHex(), glow: new THREE.Color(acc).multiplyScalar(0.06).getHex(), gdir: [0.3, 0.1, -1], stars: 900, seed: 8 })
  const moonDir = V(-0.55, 0.42, -0.72).normalize()
  const moon = new THREE.DirectionalLight(new THREE.Color(0xcfe6ff).lerp(hz, 0.3), 0.6); moon.position.copy(moonDir).multiplyScalar(100)
  bgScene.add(moon, new THREE.HemisphereLight(0x3a5070, 0x06080c, 0.35))
  const TH = (x, z) => { const d = Math.hypot(x * 0.85, z); return -96 + 80 * Math.pow(smooth((d - 25) / 150), 1.2) + 30 * ridged(x * 0.011 + 3, z * 0.011 - 1, 5) * smooth((d - 50) / 90) + 5 * fbm2(x * 0.04, z * 0.04) - 6 * Math.exp(-((x - 18 * Math.sin(z * 0.02)) ** 2) / 60) * smooth((90 - d) / 40) }
  {
    const g = new THREE.PlaneGeometry(420, 420, 240, 240).rotateX(-Math.PI / 2), pp = g.attributes.position
    for (let i = 0; i < pp.count; i++) pp.setY(i, TH(pp.getX(i), pp.getZ(i)))
    g.computeVertexNormals()
    paint(g, (c, x, y, z, nx, ny) => c.setRGB(0.62, 0.68, 0.78).multiplyScalar(0.8 + 0.2 * fbm2(x * 0.1, z * 0.1)).lerp(new THREE.Color(0x1a1c22), smooth((0.8 - ny) / 0.25) * 0.75))
    bgScene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })))
    // pines: dark cones, snow-dusted, in forest bands on the slopes
    const cone = new THREE.ConeGeometry(1, 1, 7, 3).translate(0, 0.5, 0)
    paint(cone, (c, x, y, z, nx, ny) => c.setRGB(0.03, 0.05, 0.045).lerp(new THREE.Color(0.5, 0.56, 0.64), clamp(ny * 1.4 - 0.2) * 0.55 * (0.6 + 0.4 * Math.sin(y * 19))))
    const NT = 9000, im = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), NT), m = new THREE.Matrix4()
    let k = 0
    seed(77)
    for (let tries = 0; tries < 80000 && k < NT; tries++) {
      const x = rr(-200, 200), z = rr(-200, 200), y = TH(x, z), d = Math.hypot(x, z)
      if (d < 20 || d > 205 || y > -6) continue
      const s1 = TH(x + 1, z) - y, s2 = TH(x, z + 1) - y; if (Math.hypot(s1, s2) > 0.9) continue
      if (fbm2(x * 0.02 + 5, z * 0.02) < 0.47 + 0.1 * smooth((y + 10) / 20)) continue
      const h = rr(3, 7); m.compose(V(x, y - 0.3, z), new THREE.Quaternion(), V(h * 0.3, h, h * 0.3)), im.setMatrixAt(k++, m)
    }
    im.count = k, bgScene.add(im)
  }
  // the background goes to a half-size target, then through a hexagonal-aperture gather (highlights weigh more, so they
  // open into hexagons), and is drawn behind everything as the air the crystals hang in
  const half = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
  const BG = half(), BGB = half()
  BG.depthBuffer = true
  const taps = []; for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) if (Math.abs(q) + Math.abs(r) + Math.abs(q + r) <= 6) taps.push(`vec2(${(q + r * 0.5).toFixed(4)}, ${(r * 0.8660254).toFixed(4)})`)
  const blurM = new THREE.ShaderMaterial({
    uniforms: { src: { value: BG.texture }, px: { value: new THREE.Vector2() }, rad: { value: 4 } },
    vertexShader: `varying vec2 vU; void main(){ vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `uniform sampler2D src; uniform vec2 px; uniform float rad; varying vec2 vU;
      const vec2 T[${taps.length}] = vec2[](${taps.join(',')});
      void main(){ vec3 s = vec3(0.); float w = 0.; mat2 rot = mat2(.966, .259, -.259, .966);
        for (int i = 0; i < ${taps.length}; i++) { vec3 c = texture2D(src, vU + rot * T[i] * rad * px).rgb; float k = 1. + 30. * dot(c, vec3(.3, .5, .2)); s += c * k; w += k; }
        gl_FragColor = vec4(s / w, 1.); }`,
  })
  const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { src: { value: BGB.texture }, res: U.res },
    vertexShader: `void main(){ gl_Position = vec4(position.xy, 1., 1.); }`,
    fragmentShader: `uniform sampler2D src; uniform vec2 res; void main(){ gl_FragColor = vec4(texture2D(src, gl_FragCoord.xy / res).rgb, 1.); }`,
    depthTest: false, depthWrite: false,
  }))
  back.frustumCulled = false, (back.renderOrder = -100), scene.add(back)

  // ======================================================================================= the ice
  const LENS = { A: 0.22, zf: 2, tanH: Math.tan(THREE.MathUtils.degToRad(17.5)) }
  const plateG = new THREE.PlaneGeometry(2, 2)
  CR.forEach(c => {
    c.mat = new THREE.ShaderMaterial({
      uniforms: { D: { value: DISP.texture }, BG: { value: BGB.texture }, res: U.res, org: { value: c.org }, lod: { value: 0 }, blr: { value: 0 }, ext: { value: 1 }, I0: { value: c.I0 }, fade: { value: 1 }, hc: { value: c.hc }, moon: { value: moonDir }, mc: { value: new THREE.Color(0xdff0ff).lerp(hz, 0.25) }, haze: { value: hz }, flare: { value: 0 } },
      vertexShader: `uniform float ext; varying vec2 vL; varying vec3 vW, vN, vT, vB;
        void main(){ vL = position.xy * ext; vec4 w = modelMatrix * vec4(vL, 0., 1.); vW = w.xyz;
          vN = normalize(mat3(modelMatrix) * vec3(0., 0., 1.)); vT = normalize(mat3(modelMatrix) * vec3(1., 0., 0.)); vB = normalize(mat3(modelMatrix) * vec3(0., 1., 0.));
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D D, BG; uniform vec2 res, org; uniform float lod, blr, I0, fade, flare; uniform vec3 hc, moon, mc, haze;
        varying vec2 vL; varying vec3 vW, vN, vT, vB;
        ${FS}
        vec4 smp(vec2 cell, float l){ vec2 a = ax(cell); if (hexd(a) > ${RC + 2}.) return vec4(0.); return textureLod(D, (org + ${TS / 2}. + a + .5) / ${AT}., l); }
        vec4 tap(vec2 cell){
          if (blr < 1.5) return smp(cell, lod);
          vec4 s = smp(cell, lod) * 2.; float rb = blr * .6;
          for (int i = 0; i < 6; i++) { float a = float(i) * 1.0471976 + .26; s += smp(cell + vec2(cos(a), sin(a)) * rb, lod); }
          return s / 8.;
        }
        void main(){
          vec2 cell = vL * ${RC}.;
          vec4 d = tap(cell);
          if (d.r < .004) discard;
          float e = exp2(lod) * 1.2;
          float hx = smp(cell + vec2(e, 0.), lod).g - smp(cell - vec2(e, 0.), lod).g, hy = smp(cell + vec2(0., e), lod).g - smp(cell - vec2(0., e), lod).g;
          vec3 V = normalize(cameraPosition - vW), Nw = dot(vN, V) < 0. ? -vN : vN;
          vec3 n = normalize(Nw * 1. - (vT * hx + vB * hy) * 9. / e);
          float ct = clamp(abs(dot(n, V)), 0., 1.), F = .02 + .98 * pow(1. - ct, 5.);
          // the heart's light, let out where the ice tilts and at its edges; a touch apart per colour (dispersion)
          float gR = tap(cell * .985).b, gB = tap(cell * 1.015).b;
          vec3 inner = hc * I0 * (1. + flare * 2.) * (vec3(gR, d.b, gB) * .3 + d.r * exp(-length(cell) / 14.) * .04);
          // moon glints, coloured by the thin film of the surface (interference over a few hundred nm)
          vec3 Hm = normalize(moon + V); float sp = pow(max(dot(n, Hm), 0.), 24.) * .4 + pow(max(dot(n, Hm), 0.), 200.) * 2.;
          float th = 380. + 520. * d.g + 140. * sin(length(cell) * .21), ctt = sqrt(clamp(1. - (1. - ct * ct) / 1.716, 0., 1.));
          vec3 film = .5 + .5 * cos(6.2831853 * 2. * 1.31 * th * ctt / vec3(650., 530., 445.));
          vec3 spec = mc * sp * (.25 + film) * .7 + mc * film * F * .12 * smoothstep(.02, .2, length(vec2(hx, hy)) / e * 9.);
          // a Fresnel sky and the air behind, refracted through the tilted ice, chromatic
          vec3 R = reflect(-V, n); vec3 skyc = mix(haze * .03, vec3(.004, .005, .012), clamp(R.y * 2. + .4, 0., 1.)) + mc * .15 * pow(max(dot(R, moon), 0.), 12.);
          vec2 su = gl_FragCoord.xy / res, o = vec2(dot(n - Nw, vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0])), dot(n - Nw, vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]))) * .05;
          vec3 tr = vec3(texture2D(BG, su + o * 1.08).r, texture2D(BG, su + o).g, texture2D(BG, su + o * .92).b);
          vec3 col = inner + spec + skyc * F + tr * .55 * (1. - F) + haze * .006 * d.g;
          float a = d.r * fade;
          gl_FragColor = vec4(col * a, a * .5);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    c.mesh = new THREE.Mesh(plateG, c.mat), (c.mesh.frustumCulled = false), scene.add(c.mesh)
    // the heart: a point of light in focus, a hexagonal aperture disc out of it
    c.heart = new THREE.Mesh(plateG, new THREE.ShaderMaterial({
      uniforms: { col: { value: c.hc }, I: { value: c.I0 }, size: { value: 0.2 }, f: { value: 1 } },
      vertexShader: `uniform float size; varying vec2 vQ; void main(){ vQ = position.xy; vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.); mv.xy += position.xy * size; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 col; uniform float I, f; varying vec2 vQ;
        float hx(vec2 q){ q = abs(q); return max(q.x * .8660254 + q.y * .5, q.y); }
        void main(){
          float r = length(vQ), h = hx(vQ);
          vec3 disc = vec3(smoothstep(.92, .87, h), smoothstep(.91, .86, h), smoothstep(.895, .845, h)) * (.7 + .5 * smoothstep(.55, .88, h));
          float pt = (exp(-r * r / (f * f * .004)) * 3. + exp(-r / (f * .12 + .02)) * .25) * smoothstep(.35, .9, f);
          vec3 c = col * I * mix(disc * .32 * pow(1. - f, .4) * (.3 + f), vec3(pt), f * f);
          gl_FragColor = vec4(c, 1.);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }))
    c.heart.frustumCulled = false, (c.heart.renderOrder = 5), scene.add(c.heart)
  })

  // ======================================================================================= diamond dust in the air
  {
    const n = 2600, sd = new Float32Array(n * 4); seed(41); for (let i = 0; i < n * 4; i++) sd[i] = rr()
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('seed', new THREE.BufferAttribute(sd, 4))
    var dust = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { phase: U.phase, res: U.res, A: { value: LENS.A }, zf: { value: 2 }, tanH: { value: LENS.tanH }, col: { value: new THREE.Color(0xd8e8ff).lerp(hz, 0.3) } },
      vertexShader: `attribute vec4 seed; uniform float phase, A, zf, tanH; uniform vec2 res; varying float vA, vS;
        void main(){
          float k = 1. + floor(seed.w * 3.), u = fract(seed.y + phase * k), sw = 6.2831853 * (phase * (1. + floor(seed.z * 2.)) + seed.x);
          vec3 p = vec3((seed.x - .5) * 22. + .3 * sin(sw), 5. - u * 10., (seed.z - .5) * 22. + .3 * cos(sw * 1.3));
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; float z = max(.05, -mv.z);
          float b = A * abs(z - zf) / zf, ppx = res.y / (2. * tanH * z);
          float s = max(1.6, b * ppx); gl_PointSize = min(s, 48.); vS = s;
          float tw = pow(.5 + .5 * sin(6.2831853 * (phase * (3. + floor(seed.w * 5.)) + seed.z * 7.)), 6.);
          vA = (.1 + 1.4 * tw) * min(1., 6. / (s * s)) * smoothstep(48., 20., s) * smoothstep(0., .05, u) * smoothstep(1., .95, u) * smoothstep(.15, .5, z);
        }`,
      fragmentShader: `uniform vec3 col; varying float vA, vS; void main(){ vec2 q = abs(gl_PointCoord - .5) * 2.; float h = max(q.x * .8660254 + q.y * .5, q.y);
        float m = vS > 4. ? smoothstep(1., .9, h) * (.75 + .4 * smoothstep(.6, .95, h)) : smoothstep(1., .2, length(gl_PointCoord - .5) * 2.); gl_FragColor = vec4(col * vA * m, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }))
    dust.frustumCulled = false, scene.add(dust)
  }

  // ======================================================================================= breath
  // the breath itself: a faint cloud of warm air, opening out and gone in a second or two
  const puff = halo(new THREE.Color(hz).lerp(ink, 0.5), 1, 0); puff.renderOrder = 6, scene.add(puff); let puffT = -99
  const ray = new THREE.Raycaster(), tmp = V()
  renderer.domElement.addEventListener('pointerdown', () => {
    if (REC) return
    ray.setFromCamera(pointer, camera); const now = performance.now() / 1000
    let best = null, bd = 1e9
    for (const c of CR) { const d = ray.ray.distanceToPoint(c.pos); const along = tmp.copy(c.pos).sub(ray.ray.origin).dot(ray.ray.direction); if (along > 0 && d < c.rho * 1.4 && along < bd) (bd = along), (best = c) }
    if (!best) { for (const c of CR) { const d = ray.ray.distanceToPoint(c.pos); if (d < bd) (bd = d), (best = c) } }
    for (const c of CR) { const d = c.pos.distanceTo(best.pos); if (d < 3) c.tHum = now - (d / 3) * 1.5 }
    puff.position.copy(best.pos).lerp(camera.position, 0.25), (puffT = now)
  })

  // ======================================================================================= the camera: from crystal to crystal round the ring
  const heroes = CR.filter(c => c.hero >= 0)
  const place = (c, p) => {
    const a = TAU * p, i = c.i
    c.pos.copy(c.base).add(V(0.18 * Math.sin(a * c.tf + c.ph), 0.22 * Math.sin(a * 2 + c.ph2), 0.18 * Math.cos(a * c.tf + c.ph)))
    // a falling plate flutters: its normal rocks round where it settles, and it turns slowly in its own plane
    const nrm = c.nb.clone().applyAxisAngle(V(0, 1, 0), 0.35 * Math.sin(a * c.tf + c.ph)).applyAxisAngle(V(1, 0, 0), 0.25 * Math.sin(a * (c.tf + 1) + c.ph2)).normalize()
    c.q.setFromUnitVectors(V(0, 0, 1), nrm).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), a * c.spin * 0.5 * (c.hero >= 0 ? 1 : 1) + i))
    c.nrm = nrm
  }
  const camAt = k => { const c = heroes[((k % NH) + NH) % NH]; return { look: c.pos.clone(), pos: c.pos.clone().addScaledVector(c.nrm.clone().lerp(V(c.nrm.x, 0, c.nrm.z).normalize(), 0.5).normalize(), 1.5).add(V(0, 0.25, 0)) } }
  const ms = new THREE.Vector2()

  let bgW = 0, bgH = 0
  return (t, p) => {
    const now = performance.now() / 1000
    CR.forEach(c => place(c, p))
    // camera
    const s = p * NH, k = Math.floor(s), f = s - k, w = smooth(smooth(clamp(f / 0.27)))
    const A0 = camAt(k), A1 = camAt(k - 1)
    const look = A1.look.clone().lerp(A0.look, w)
    const a0 = Math.atan2(A1.pos.z, A1.pos.x); let a1 = Math.atan2(A0.pos.z, A0.pos.x); while (a1 - a0 > Math.PI) a1 -= TAU; while (a1 - a0 < -Math.PI) a1 += TAU
    const ra = lerp(Math.hypot(A1.pos.x, A1.pos.z), Math.hypot(A0.pos.x, A0.pos.z), w) + 1.1 * Math.sin(Math.PI * w), aa = lerp(a0, a1, w)
    camera.position.set(Math.cos(aa) * ra, lerp(A1.pos.y, A0.pos.y, w) + 0.5 * Math.sin(Math.PI * w), Math.sin(aa) * ra)
    if (pointer.active && !REC) ms.lerp(pointer, 0.04)
    camera.lookAt(look), camera.updateMatrixWorld()
    camera.position.addScaledVector(V().setFromMatrixColumn(camera.matrixWorld, 0), ms.x * 0.15).addScaledVector(V().setFromMatrixColumn(camera.matrixWorld, 1), ms.y * 0.1)
    camera.lookAt(look), camera.updateMatrixWorld()
    const zf = camera.position.distanceTo(look); LENS.zf = zf, (dust.material.uniforms.zf.value = zf)
    const fwd = V(); camera.getWorldDirection(fwd)

    { const k = (now - puffT) / 1.8; puff.visible = !REC && k >= 0 && k < 1; puff.scale.setScalar(0.4 + 1.8 * Math.sqrt(Math.max(0, k))), (puff.material.opacity = 0.22 * Math.sin(Math.PI * clamp(k)) ** 0.7) }
    // grow
    advance(p, now)

    // place the ice and set the lens per crystal
    CR.forEach(c => {
      c.mesh.position.copy(c.pos), c.mesh.quaternion.copy(c.q), c.mesh.scale.setScalar(c.rho)
      const z = Math.max(0.05, tmp.copy(c.pos).sub(camera.position).dot(fwd)), b = (LENS.A * Math.abs(z - zf)) / zf
      const cells = (b * 0.5) / (c.rho / RC), u = c.mat.uniforms
      u.blr.value = cells, (u.lod.value = Math.max(0, Math.log2(Math.max(1, cells * 0.45)))), (u.ext.value = 1 + (b * 0.6) / c.rho)
      const fl = c.hum; u.flare.value = fl
      u.fade.value = smooth((c.u - 0.005) / 0.05) * (1 - smooth((c.u - 0.9) / 0.06)) * smooth((z - 0.5) / 0.5)
      c.heart.position.copy(c.pos)
      const core = 0.16, sz = Math.max(core, b * 0.55); c.heart.material.uniforms.size.value = sz, (c.heart.material.uniforms.f.value = core / sz), (c.heart.material.uniforms.I.value = c.I0 * (1 + fl * 1.5))
    })

    // the air behind: render the valley at half size, then the hex bokeh
    const W = Math.max(4, Math.floor(U.res.value.x / 2)), H = Math.max(4, Math.floor(U.res.value.y / 2))
    if (W !== bgW || H !== bgH) BG.setSize(W, H), BGB.setSize(W, H), (bgW = W), (bgH = H), blurM.uniforms.px.value.set(1 / W, 1 / H)
    blurM.uniforms.rad.value = H * 0.006
    renderer.setRenderTarget(BG), renderer.clear(), renderer.render(bgScene, camera)
    quad.material = blurM, renderer.setRenderTarget(BGB), renderer.render(simScene, simCam), renderer.setRenderTarget(null)
  }
}, { loop: LOOP, eye: [0, 0, 6], fog: 0, bloom: 0.5, parallax: 0, poster: 0.12 })
