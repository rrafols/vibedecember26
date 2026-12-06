import { go, THREE, C, U, R, TAU, noise, pointer, raymarch } from '../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'

// lighthouse: a lighthouse on a sea stack, a winter storm. In its lantern room a rotating optic carries six lamps behind
// Fresnel bullseyes, so six beams wheel through the falling snow, once round a loop. The sea is Tessendorf's: a storm
// spectrum (Phillips, wind-driven) of 65 536 waves, turned into a surface each frame by an inverse FFT on the GPU, with
// horizontal displacement for sharp, choppy crests; every wave's frequency is rounded to a whole number of cycles per
// loop, so the sea comes round exactly. Where the surface folds, foam builds and slowly fades; round the stack a second
// simulation piles up white water where the swell surges against the rock, and the spray is thrown by the waves that
// actually strike it (GPU particles: launched by the wave's height and rise, then gravity, drag and wind). The beams light
// what they cross: crests glow through, spray and snow flare. The rocks are wet and weeded at the waterline, iced above,
// hung with icicles. You watch from a boat, riding the swell. Click the sea to send a big swell at the rock; press and
// hold to raise the storm: the sea doubles, snow drives sideways, the sky closes in, the boat rolls.
const LOOP = 16, SEA = -5, LAMP = 3.2, HALF = 0.075, N = 256, PATCH = 72, WIND = 15, SURF = 40
const f = x => x.toFixed(5), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const vn = (x, y, z = 0) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), L = (a, b, t) => a + (b - a) * t; return L(L(L(hash(X, Y, Z), hash(X + 1, Y, Z), u), L(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), L(L(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), L(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1 }
// the stack's footprint at the waterline: a ragged circle, and the boulders round it
const stackR = a => 2.35 + 0.35 * Math.sin(3 * a + 1) + 0.2 * Math.sin(5 * a + 2) + 0.1 * Math.sin(9 * a)
const BOULDERS = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * TAU + Math.sin(i * 7.1) * 0.3, r = 2.9 + ((i * 37) % 13) / 10; return [Math.cos(a) * r, Math.sin(a) * r, 0.3 + ((i * 53) % 7) / 10] })

go('lighthouse', ({ scene, camera, renderer }) => {
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.1)), (scene.environmentIntensity = 0.04)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.35), haze = new THREE.Color(C.haze)
  const moon = new THREE.DirectionalLight(C.haze, 0.3); moon.position.set(-6, 5, -8), scene.add(moon)
  const storm = { value: 1 }, beamA = { value: 0 }, lampPos = V(0, LAMP, 0), dtU = { value: 1 / 60 }
  const BEAM = `uniform float beamA; uniform vec3 lampPos;
    float beam(vec3 p){                                       // how much of the six beams' light reaches p (they turn about the lamp)
      vec3 d = p - lampPos; float l = length(d); d /= l; float b = 0.;
      for (int k = 0; k < 6; k++) { float a = beamA + float(k) * 1.0471976; vec3 ax = normalize(vec3(cos(a), -.06, sin(a)));
        float c = dot(d, ax); b += smoothstep(${f(Math.cos(HALF))}, ${f(Math.cos(HALF * 0.45))}, c) * .6 + smoothstep(${f(Math.cos(HALF * 0.4))}, ${f(Math.cos(HALF * 0.1))}, c) * .8; }
      return b * smoothstep(.5, 2.8, l) / (1. + l * l * .012);
    }`

  // ---- passes between float targets (the ocean, its foam, the surf)
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera()
  quad.frustumCulled = false, qs.add(quad)
  const rt = (n, rep, lin) => new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, minFilter: lin ? THREE.LinearFilter : THREE.NearestFilter, magFilter: lin ? THREE.LinearFilter : THREE.NearestFilter, wrapS: rep ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, wrapT: rep ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping, depthBuffer: false })
  const mat = (fs, u = {}) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 vUv;\n' + fs, depthTest: false, depthWrite: false })
  const pass = (m, out) => { quad.material = m, renderer.setRenderTarget(out), renderer.render(qs, qc) }

  // the spectrum: Phillips, for a storm wind; h0(k) and conj(h0(-k)), from seeded gaussians
  const h0 = new Float32Array(N * N * 4), amp = new Float32Array(N * N * 2), wd = V(0.3, 0, 1).normalize(), Lw = (WIND * WIND) / 9.81
  const gauss = () => { const u = Math.max(1e-9, R()), v = R(); return [Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v), Math.sqrt(-2 * Math.log(u)) * Math.sin(TAU * v)] }
  for (let m = 0; m < N; m++) for (let n = 0; n < N; n++) {
    const kx = (TAU * (n - N / 2)) / PATCH, kz = (TAU * (m - N / 2)) / PATCH, k = Math.hypot(kx, kz), [g0, g1] = gauss()
    if (k < 1e-6) continue
    const c = (kx * wd.x + kz * wd.z) / k, P = (Math.exp(-1 / (k * Lw) ** 2) / k ** 4) * c * c * (c < 0 ? 0.07 : 1) * Math.exp(-((k * Lw * 0.0015) ** 2))
    const s = Math.sqrt(P / 2), i = (m * N + n) * 2; amp[i] = g0 * s, (amp[i + 1] = g1 * s)
  }
  for (let m = 0; m < N; m++) for (let n = 0; n < N; n++) { const i = (m * N + n) * 2, j = (((N - m) % N) * N + ((N - n) % N)) * 2, o = (m * N + n) * 4; h0.set([amp[i], amp[i + 1], amp[j], -amp[j + 1]], o) }
  const tH0 = new THREE.DataTexture(h0, N, N, THREE.RGBAFormat, THREE.FloatType); tH0.needsUpdate = true
  const spec = rt(N), fa = rt(N), fb = rt(N), disp = rt(N, true, true), foamA = rt(N, true, true), foamB = rt(N, true, true)
  const ampl = { value: 1 }, tSec = { value: 0 }
  const CM = 'vec2 cm(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }\n'
  // h(k, t) = h0(k) e^{iωt} + conj(h0(-k)) e^{-iωt}, ω = √(gk) rounded to whole cycles per loop; and the choppy shifts −i k/|k| h
  const mSpec = mat(CM + `uniform sampler2D tH0; uniform float t;
    void main(){ vec2 nn = floor(gl_FragCoord.xy) - ${N / 2}., kv = 6.2831853 * nn / ${f(PATCH)}; float k = max(length(kv), 1e-5);
      vec4 a = texture2D(tH0, vUv); float w0 = 6.2831853 / ${LOOP}., w = floor(sqrt(9.81 * k) / w0 + .5) * w0, ph = w * t;
      vec2 e = vec2(cos(ph), sin(ph)), h = cm(a.xy, e) + cm(a.zw, vec2(e.x, -e.y));
      vec2 dx = cm(vec2(0., -kv.x / k), h), dz = cm(vec2(0., -kv.y / k), h);
      gl_FragColor = vec4(h, dx.x - dz.y, dx.y + dz.x); }`, { tH0: { value: tH0 }, t: tSec })
  // the inverse FFT: Stockham, radix 2, two complex signals at once (h, and dx + i·dz)
  const fftPass = horiz => mat(CM + `uniform sampler2D tIn; uniform float sub;
    void main(){ float idx = floor(${horiz ? 'gl_FragCoord.x' : 'gl_FragCoord.y'}), o = ${horiz ? 'gl_FragCoord.y' : 'gl_FragCoord.x'};
      float ev = floor(idx / sub) * (sub * .5) + mod(idx, sub * .5);
      vec4 E = texture2D(tIn, ${horiz ? `vec2(ev + .5, o) / ${N}.` : `vec2(o, ev + .5) / ${N}.`}), O = texture2D(tIn, ${horiz ? `vec2(ev + ${N / 2}.5, o) / ${N}.` : `vec2(o, ev + ${N / 2}.5) / ${N}.`});
      float tw = 6.2831853 * idx / sub; vec2 w = vec2(cos(tw), sin(tw));
      gl_FragColor = vec4(E.xy + cm(w, O.xy), E.zw + cm(w, O.zw)); }`, { tIn: { value: null }, sub: { value: 2 } })
  const mH = fftPass(true), mV = fftPass(false)
  // the surface: undo the centring of the spectrum, scale; (dx, h, dz) in metres
  const mOut = mat(`uniform sampler2D tIn; uniform float ampl, storm; void main(){ vec4 c = texture2D(tIn, vUv); float s = mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.) < .5 ? 1. : -1.;
    gl_FragColor = vec4(c.z * 1.7, c.x, c.w * 1.7, 0.) * s * ampl * (1. + (storm - 1.) * .45); }`, { tIn: { value: null }, ampl, storm })
  // foam: where the surface folds (its Jacobian drops), foam builds, then fades slowly
  const mFoam = mat(`uniform sampler2D tD, tF; uniform float dt; void main(){ vec2 e = vec2(${f(1 / N)}, 0.); float c = ${f(N / PATCH / 2)};
    vec4 xp = texture2D(tD, vUv + e.xy), xm = texture2D(tD, vUv - e.xy), zp = texture2D(tD, vUv + e.yx), zm = texture2D(tD, vUv - e.yx);
    float J = (1. + (xp.x - xm.x) * c) * (1. + (zp.z - zm.z) * c) - (zp.x - zm.x) * c * (xp.z - xm.z) * c;
    gl_FragColor = vec4(max(texture2D(tF, vUv).x * exp(-dt * .35), smoothstep(.7, .05, J)), J, 0., 1.); }`, { tD: { value: disp.texture }, tF: { value: null }, dt: dtU })
  let foamR = foamA, foamW = foamB
  const ocean = t => {
    tSec.value = t, pass(mSpec, spec)
    let src = spec, dst = fa
    for (const m of [mH, mV]) for (let sub = 2; sub <= N; sub *= 2) m.uniforms.tIn.value = src.texture, (m.uniforms.sub.value = sub), pass(m, dst), ([src, dst] = [dst, src === spec ? fb : src])
    mOut.uniforms.tIn.value = src.texture, pass(mOut, disp)
    mFoam.uniforms.tF.value = foamR.texture, pass(mFoam, foamW), ([foamR, foamW] = [foamW, foamR])
    renderer.setRenderTarget(null)
  }
  // scale to a storm sea: measure the surface once, set its rms height
  ocean(0)
  { const px = new Float32Array(N * N * 4); renderer.readRenderTargetPixels(disp, 0, 0, N, N, px); let s = 0; for (let i = 1; i < px.length; i += 4) s += px[i] * px[i]; ampl.value = 0.62 / Math.sqrt(s / (N * N)) }

  // the sea, sampled at two scales (so the patch doesn't show its tiling), fading toward the horizon
  const DISP = `uniform sampler2D tD; uniform vec4 swells[3]; uniform float now;
    vec3 packet(vec2 x){ vec3 o = vec3(0.);                                       // swells sent by a click: a crest running at the rock
      for (int i = 0; i < 3; i++) { vec4 W = swells[i]; float age = now - W.w; if (age < 0. || age > 13.) continue;
        vec2 d = vec2(cos(W.z), sin(W.z)), r = x - W.xy; float s = dot(r, d), l = dot(r, vec2(-d.y, d.x));
        float u = (s - age * 5.) / 3.6, env = exp(-l * l / 130.) * smoothstep(0., 1.2, age) * (1. - smoothstep(9., 13., age)), crest = exp(-u * u);
        o.y += 2.9 * env * (crest - .4 * exp(-(u + 1.7) * (u + 1.7))); o.xz -= d * 1.4 * env * u * crest; }
      return o; }
    vec3 disp(vec2 x, float dist){ float k = smoothstep(220., 70., dist); mat2 r = mat2(.8, -.6, .6, .8);
      return (texture2D(tD, x / ${f(PATCH)}).xyz + texture2D(tD, r * x / ${f(PATCH * 0.37)} + .31).xyz * vec3(.37, .3, .37)) * k + packet(x); }`
  const swells = { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, -999)) }, now = { value: 0 }
  const ROCKS = `uniform vec3 boulders[16];
    float rockDist(vec2 p){ float a = atan(p.y, p.x), d = length(p) - (2.35 + .35 * sin(3. * a + 1.) + .2 * sin(5. * a + 2.) + .1 * sin(9. * a));
      for (int i = 0; i < 16; i++) d = min(d, length(p - boulders[i].xy) - boulders[i].z); return d; }`
  const boulders = BOULDERS.map(([x, z, r]) => V(x, z, r))
  // the surf round the stack: water piling up against the rock (height and rise) turns white, spreads, fades
  const surfA = rt(256, false, true), surfB = rt(256, false, true)
  const mSurf = mat(DISP + ROCKS + `uniform sampler2D tS; uniform float dt;
    void main(){ vec2 w = (vUv - .5) * ${SURF}.; float d = rockDist(w); vec4 c = texture2D(tS, vUv);
      if (d < 0.) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
      float h = disp(w, 20.).y, rise = (h - c.y) / max(dt, 1e-3), e = 1. / 256.;
      float avg = (texture2D(tS, vUv + vec2(e, 0.)).x + texture2D(tS, vUv - vec2(e, 0.)).x + texture2D(tS, vUv + vec2(0., e)).x + texture2D(tS, vUv - vec2(0., e)).x) * .25;
      float near = smoothstep(1.1, 0., d), inject = near * (max(h + .3, 0.) * 1.6 + max(rise, 0.) * .9);
      gl_FragColor = vec4(min(mix(c.x, avg, .6) * exp(-dt * .5) + inject * dt * 2.5, 1.5), h, 0., 1.); }`, { tD: { value: disp.texture }, tS: { value: null }, dt: dtU, boulders: { value: boulders }, swells, now })
  let surfR = surfA, surfW = surfB
  const surf = () => { mSurf.uniforms.tS.value = surfR.texture, pass(mSurf, surfW), ([surfR, surfW] = [surfW, surfR]), renderer.setRenderTarget(null) }

  // ---- the sky: low cloud, dark, lit from below where a beam passes
  const sky = raymarch(noise + `uniform vec3 haze, ink, bgc; uniform float phase, storm; varying vec3 vRay;` + BEAM + `
    void main(){ vec3 rd = normalize(vRay); float y = max(rd.y, 0.), a = phase * 6.2831853;
      vec2 uv = rd.xz / (rd.y + .08) * .6; float cl = smoothstep(-.1, .7, snoise(vec3(uv * .5 + vec2(cos(a), sin(a)) * .3, 1.)) * .6 + snoise(vec3(uv * 1.3, 4.)) * .4);
      cl = mix(cl, smoothstep(-.6, .4, snoise(vec3(uv * .8 + vec2(a * .2, 0.), 7.))), (storm - 1.) * .8);
      vec3 c = (bgc + haze * .05 * exp(-y * 5.) + haze * .03 * cl) * (1. - (storm - 1.) * .45) + ink * .25 * beam(cameraPosition + rd * 40.) * cl;
      gl_FragColor = vec4(c, 1.); }`, { ...U, bgc: { value: new THREE.Color(C.bg) }, beamA, lampPos: { value: lampPos }, storm })
  sky.material.transparent = false, (sky.renderOrder = -1), scene.add(sky)

  // ---- the sea surface
  const NX = 600, NZ = 600, sg = new THREE.PlaneGeometry(1, 1, NX - 1, NZ - 1), sp = sg.attributes.position, suv = sg.attributes.uv
  for (let i = 0; i < sp.count; i++) { const u = suv.getX(i), v = suv.getY(i), z = 26 - 280 * v ** 2.3; sp.setXYZ(i, (u * 2 - 1) * (12 + (26 - z) * 1.25), 0, z) }
  const SU = { ...U, tD: { value: disp.texture }, tF: { value: null }, tS: { value: null }, beamA, lampPos: { value: lampPos }, lc: { value: lc }, bgc: { value: new THREE.Color(C.bg) }, boulders: { value: boulders }, swells, now }
  const sea = new THREE.Mesh(sg, new THREE.ShaderMaterial({
    uniforms: SU, side: THREE.DoubleSide,
    vertexShader: DISP + `varying vec3 vP; varying vec2 vX;
      void main(){ vec2 x = position.xz; float dist = length(vec3(x.x, ${f(SEA)}, x.y) - cameraPosition);
        vec3 P = vec3(x.x, ${f(SEA)}, x.y) + disp(x, dist); vX = x; vP = P; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.); }`,
    fragmentShader: noise + DISP + ROCKS + `uniform sampler2D tF, tS; uniform vec3 lc, haze, ink, bgc; uniform float phase; varying vec3 vP; varying vec2 vX;` + BEAM + `
      void main(){
        float dist = length(vP - cameraPosition), e = .12;
        vec3 p0 = vec3(vX.x, 0., vX.y) + disp(vX, dist), px = vec3(vX.x + e, 0., vX.y) + disp(vX + vec2(e, 0.), dist), pz = vec3(vX.x, 0., vX.y + e) + disp(vX + vec2(0., e), dist);
        vec3 n = normalize(cross(pz - p0, px - p0)), v = normalize(cameraPosition - vP);
        float F = .02 + .98 * pow(1. - clamp(dot(n, v), 0., 1.), 5.), b = beam(vP), crest = smoothstep(-.1, 1.6, p0.y);
        vec3 r = reflect(-v, n), md = normalize(vec3(-6., 5., -8.)), col = mix(bgc * .45 + haze * .006, bgc + haze * .13 * exp(-max(r.y, 0.) * 4.), F);
        col += haze * (pow(max(dot(r, md), 0.), 400.) * 1.1 + pow(max(dot(r, md), 0.), 40.) * .025) * F * 2.;                              // the moon, glittering on the swell
        col += lc * b * (.04 + crest * .45 * (.5 + .5 * pow(max(dot(-v, normalize(lampPos - vP)), 0.), 2.)));   // a beam through a crest: it glows
        float sp = pow(max(dot(r, normalize(lampPos - vP)), 0.), 120.) * 3. + pow(max(dot(r, normalize(lampPos - vP)), 0.), 18.) * .25;
        col += lc * sp * F * (.3 + b * 3.);                                                                         // the lamp's glints
        vec4 fo = texture2D(tF, vX / ${f(PATCH)}); vec2 su = vX / ${SURF}. + .5;
        float surf = all(greaterThan(su, vec2(0.))) && all(lessThan(su, vec2(1.))) ? texture2D(tS, su).x : 0.;
        float foam = clamp(fo.x * (.55 + .45 * snoise(vec3(vX * 1.8, 2.))) + surf * (.6 + .4 * snoise(vec3(vX * 3., phase * 6.2831853))) + smoothstep(.6, 1.6, packet(vX).y) * (.65 + .35 * snoise(vec3(vX * 2.5, 9.))) * 1.2, 0., 1.4);
        col = mix(col, ink * .07 + haze * .09 + lc * b * .9, clamp(foam, 0., 1.) * .9);
        float fog = 1. - exp(-pow(dist * .011, 2.));
        gl_FragColor = vec4(mix(col, bgc + haze * .05, fog), 1.); }`,
  }))
  sea.frustumCulled = false, scene.add(sea)

  // ---- the stack: tiers of craggy rock; surface detail, strata, weed and barnacles at the waterline, wet below, iced above
  const rockM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true })
  rockM.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vWn, vWp;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWn = normalize(mat3(modelMatrix) * objectNormal);').replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'varying vec3 vWn, vWp;\nvec2 h2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }\n' + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float n = snoise(vWp * 1.3) * .5 + snoise(vWp * 4.) * .25, strata = .5 + .5 * sin(vWp.y * 9. + n * 2.5);
        vec3 rock = mix(vec3(.07, .065, .07), vec3(.16, .15, .15), strata * .5 + n * .35);
        float wet = smoothstep(${f(SEA + 1.6)}, ${f(SEA + 0.1)}, vWp.y), weed = smoothstep(${f(SEA + 0.9)}, ${f(SEA + 0.2)}, vWp.y) * smoothstep(-.2, .4, snoise(vWp * 2.2));
        vec2 bc = fract(vWp.xz * 14. + vWp.y * 3.) - .5; float barn = step(.8, h2(floor(vWp.xz * 14. + vWp.y * 3.)).x) * smoothstep(.3, .15, length(bc)) * smoothstep(${f(SEA + 1.4)}, ${f(SEA + 0.6)}, vWp.y);
        float icy = smoothstep(.45, .85, vWn.y + n * .2) * (1. - wet);
        diffuseColor.rgb = mix(mix(mix(rock * (1. - wet * .45), vec3(.02, .045, .03), weed * .85), vec3(.3, .29, .3), barn), vec3(.48, .48, .58), icy);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, .14, wet), .1, icy);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 q = vWp * 3.2; float e = .06, n0 = snoise(q), n1 = snoise(q * 3.3);                          // the rock's grain, felt by the light
          vec3 g = vec3(snoise(q + vec3(e, 0., 0.)) - n0, snoise(q + vec3(0., e, 0.)) - n0, snoise(q + vec3(0., 0., e)) - n0) / e;
          vec3 g2 = vec3(snoise(q * 3.3 + vec3(e, 0., 0.)) - n1, snoise(q * 3.3 + vec3(0., e, 0.)) - n1, snoise(q * 3.3 + vec3(0., 0., e)) - n1) / e;
          normal = normalize(normal - mat3(viewMatrix) * (g * .07 + g2 * .025)); }`)
  }
  const rocks = [], top0 = SEA + 3.1
  // a rock; `root` metres of it reach down to the seabed, so no trough ever shows its underside
  const block = (x, y, z, w, h, d, ry, seed, root = 0) => {
    const g = new THREE.IcosahedronGeometry(0.6, 2), p = g.attributes.position
    for (let j = 0; j < p.count; j++) { const a = p.getX(j), b = p.getY(j), c = p.getZ(j), k = 1 + 0.26 * vn(a * 2.4 + seed, b * 2.4, c * 2.4 - seed) + 0.08 * vn(a * 7, b * 7 + seed, c * 7), flare = root && b < 0 ? 1 + (-b / 0.6) * 0.35 : 1
      p.setXYZ(j, Math.sign(a) * Math.abs(a) ** 0.8 * k * w * flare, (root && b < 0 ? (b / 0.6) * root : Math.max(b, -0.45) * k * h * 1.2), Math.sign(c) * Math.abs(c) ** 0.8 * k * d * flare) }
    return g.rotateY(ry).translate(x, y, z)
  }
  for (let t = 0; t < 6; t++) {
    const y = SEA - 1.6 + t * 0.85, rad = 2.5 - t * 0.28, n = 9 - t
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + t * 0.7 + R(-0.2, 0.2), w = R(1.0, 1.6) * (1 - t * 0.08); rocks.push(block(Math.cos(a) * rad * R(0.6, 1), y + R(-0.15, 0.2), Math.sin(a) * rad * R(0.6, 1), w, R(0.8, 1.2), w * R(0.7, 1.1), a + R(-0.4, 0.4), t * 13 + i, t < 2 ? 4 : 0)) }
  }
  BOULDERS.forEach(([x, z, r], i) => rocks.push(block(x, SEA - 0.1, z, r * 1.6, r * R(1, 1.6), r * 1.6, R(TAU), 200 + i, 4)))
  const stack = new THREE.Mesh(mergeGeometries(rocks.map(g => (g.deleteAttribute('uv'), g.toNonIndexed()))), rockM); stack.castShadow = stack.receiveShadow = true, scene.add(stack)
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 0.5, 32), new THREE.MeshStandardMaterial({ color: 0x4a4650, roughness: 0.8 })); plinth.position.y = top0 - 0.2, (plinth.castShadow = plinth.receiveShadow = true), scene.add(plinth)
  // icicles under the ledges and round the gallery
  const iceM = new THREE.MeshPhysicalMaterial({ color: haze.clone().lerp(new THREE.Color(C.ink), 0.6), roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.85, emissive: lc, emissiveIntensity: 0.05 })
  const NI = 110, icicles = new THREE.InstancedMesh(new THREE.ConeGeometry(0.035, 1, 6).rotateX(Math.PI).translate(0, -0.5, 0), iceM, NI), im = new THREE.Matrix4(), iq = new THREE.Quaternion()
  for (let i = 0; i < NI; i++) {
    const gal = i < 34, a = gal ? (i / 34) * TAU + R(0.1) : R(TAU), y = gal ? LAMP - 0.92 : SEA + R(1.0, 4.0), t = (y - (SEA - 1.6)) / 0.85, rr = gal ? 0.94 : (2.5 - t * 0.28) * 0.92 + R(0, 0.25)
    icicles.setMatrixAt(i, im.compose(V(Math.cos(a) * rr, y, Math.sin(a) * rr), iq.setFromEuler(new THREE.Euler(R(-0.08, 0.08), 0, R(-0.08, 0.08))), V(1, gal ? R(0.08, 0.3) : R(0.12, 0.5), 1)))
  }
  icicles.castShadow = true, scene.add(icicles)

  // ---- the tower: turned profile, banded, stone courses; warmed near the top by the lantern; door, steps, windows
  const towerM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })
  towerM.onBeforeCompile = s => {
    Object.assign(s.uniforms, { lcT: { value: lc } })
    s.vertexShader = 'varying float vY;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvY = position.y;')
    s.fragmentShader = `uniform vec3 lcT; varying float vY;\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb = mod(floor(vY * 1.1), 2.) < .5 ? vec3(.62, .6, .66) : vec3(.16, .14, .2); diffuseColor.rgb *= (1. - .25 * smoothstep(.035, 0., abs(fract(vY * 6.) - .5) - .45)) * (.85 + .15 * fract(sin(floor(vY * 6.) * 91.3) * 43758.5));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += lcT * diffuseColor.rgb * .35 * smoothstep(${f(LAMP - 2.2)}, ${f(LAMP - 0.9)}, vY);   // the lantern's spill on the tower top`)
  }
  const prof = [[1.05, top0], [0.98, top0 + 0.2], [0.82, LAMP - 1.1], [0.95, LAMP - 1], [0.95, LAMP - 0.9], [0.62, LAMP - 0.9], [0.62, LAMP - 0.75]].map(([x, y]) => new THREE.Vector2(x, y))
  const tower = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), towerM); tower.castShadow = tower.receiveShadow = true, scene.add(tower)
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d1f26, roughness: 0.5, metalness: 0.6 }), parts = [], darkM = new THREE.MeshStandardMaterial({ color: 0x0a0a0e, roughness: 0.4 })
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.8, 0.12), darkM); door.position.set(0, top0 + 0.45, 1.02), scene.add(door)
  for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.25), plinth.material); st.position.set(0, top0 + 0.04 - i * 0.12, 1.15 + i * 0.22), (st.castShadow = true), scene.add(st) }
  for (let i = 0; i < 4; i++) { const yy = top0 + 1.3 + i * 0.95, a = 1.2 + i * 1.9, rr = 0.98 - (yy - top0) * 0.035; const w = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.32, 0.1), darkM); w.position.set(Math.sin(a) * rr, yy, Math.cos(a) * rr), (w.rotation.y = a), scene.add(w) }
  for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; parts.push(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 4).translate(Math.cos(a) * 0.93, LAMP - 0.7, Math.sin(a) * 0.93)) }
  for (const y of [LAMP - 0.52, LAMP - 0.68]) parts.push(new THREE.TorusGeometry(0.93, 0.012, 4, 64).rotateX(Math.PI / 2).translate(0, y, 0))
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; parts.push(new THREE.CylinderGeometry(0.015, 0.015, 0.95, 4).translate(Math.cos(a) * 0.6, LAMP, Math.sin(a) * 0.6)) }
  for (const y of [LAMP - 0.25, LAMP + 0.2]) parts.push(new THREE.TorusGeometry(0.6, 0.014, 4, 48).rotateX(Math.PI / 2).translate(0, y, 0))
  parts.push(new THREE.SphereGeometry(0.66, 32, 12, 0, TAU, 0, Math.PI / 2).translate(0, LAMP + 0.47, 0), new THREE.CylinderGeometry(0.12, 0.15, 0.2, 12).translate(0, LAMP + 1.15, 0), new THREE.SphereGeometry(0.11, 12, 8).translate(0, LAMP + 1.32, 0), new THREE.CylinderGeometry(0.01, 0.01, 0.6, 4).translate(0, LAMP + 1.6, 0))
  const ironM = new THREE.Mesh(mergeGeometries(parts.map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g })), iron); ironM.castShadow = true, scene.add(ironM)
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.95, 48, 1, true), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(0.12), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
  glass.position.y = LAMP, scene.add(glass)

  // ---- the optic: six bullseye panels on a turning frame, a lamp behind each; six lights
  const optic = new THREE.Group(); optic.position.y = LAMP, scene.add(optic)
  const prismM = new THREE.MeshStandardMaterial({ color: lc.clone().lerp(new THREE.Color(C.ink), 0.6), emissive: lc, emissiveIntensity: 0.35, metalness: 0.2, roughness: 0.1 })
  const panel = mergeGeometries([new THREE.SphereGeometry(0.09, 16, 8, 0, TAU, 0, Math.PI / 3).rotateX(Math.PI / 2), ...[0.13, 0.17, 0.21, 0.25].map(r => new THREE.TorusGeometry(r, 0.016, 4, 32))].map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }))
  const lamps = []
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU, arm = new THREE.Group(); arm.rotation.y = -a, optic.add(arm)
    const pm = new THREE.Mesh(panel, prismM); pm.position.x = 0.36, (pm.rotation.y = Math.PI / 2), arm.add(pm)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(3) })); bulb.position.x = 0.18, arm.add(bulb)
    const spot = new THREE.SpotLight(lc, 60, 0, HALF * 1.1, 0.4, 1.4); spot.position.x = 0.2, arm.add(spot)
    const tgt = new THREE.Object3D(); tgt.position.set(10, -0.6, 0), arm.add(tgt), (spot.target = tgt)
    lamps.push(spot)
  }

  // ---- the beams in the air: marched at half resolution through the falling snow, then laid over the frame
  // (the tower, the stack and the dome hide the air behind them: the march stops where the ray meets them)
  const air = raymarch(noise + `uniform vec3 lc, haze; uniform float phase, storm; varying vec3 vRay;` + BEAM + `
    float cyl(vec3 ro, vec3 rd, float r, float y0, float y1){
      float a = dot(rd.xz, rd.xz), b = dot(ro.xz, rd.xz), c = dot(ro.xz, ro.xz) - r * r, h = b * b - a * c;
      if (h < 0.) return 1e9; float t = (-b - sqrt(h)) / a, y = ro.y + rd.y * t;
      return t > 0. && y > y0 && y < y1 ? t : 1e9; }
    float dome(vec3 ro, vec3 rd){ vec3 o = ro - vec3(0., ${f(LAMP + 0.47)}, 0.); float b = dot(o, rd), h = b * b - dot(o, o) + ${f(0.66 * 0.66)};
      if (h < 0.) return 1e9; float t = -b - sqrt(h); return t > 0. && ro.y + rd.y * t > ${f(LAMP + 0.47)} ? t : 1e9; }
    float solid(vec3 ro, vec3 rd){ return min(min(cyl(ro, rd, .96, ${f(SEA)}, ${f(LAMP - 0.88)}), cyl(ro, rd, 2.1, ${f(SEA - 1.)}, ${f(SEA + 3.)})), dome(ro, rd)); }
    void main(){ vec3 rd = normalize(vRay), ro = cameraPosition, acc = vec3(0.); float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453), a = phase * 6.2831853, tMax = solid(ro, rd);
      for (int i = 0; i < 48; i++) { float s = (float(i) + j) / 48., t = .5 + 70. * s * s, dt = 140. * s / 48.; vec3 p = ro + rd * t;
        if (p.y < ${f(SEA - 0.3)} || t > tMax) break;
        float dens = .3 + .45 * (snoise(p * .25 + vec3(a * .3, -a * .5, 0.)) * .5 + .5) + .35 * smoothstep(.3, .9, snoise(p * vec3(.6, 2.2, .6) + vec3(a, -a * 3., 0.)));
        acc += lc * beam(p) * dens * (1. + (storm - 1.) * 1.4) * dt * smoothstep(3., 12., t); }
      vec3 d = lampPos - ro; float glare = pow(max(dot(rd, normalize(d)), 0.), 4000.) * 3.;
      vec3 c = acc * .26; c = c / (1. + c * 1.3);
      gl_FragColor = vec4(c + lc * glare * .2, 1.); }`, { ...U, beamA, lampPos: { value: lampPos }, lc: { value: lc }, storm })
  const volScene = new THREE.Scene(), volRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }); volScene.add(air)
  const lay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { tVol: { value: volRT.texture }, res: U.res }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `uniform sampler2D tVol; uniform vec2 res; void main(){ vec2 uv = gl_FragCoord.xy / res, o = 2. / res; gl_FragColor = vec4((texture2D(tVol, uv).rgb * 2. + texture2D(tVol, uv + o).rgb + texture2D(tVol, uv - o).rgb + texture2D(tVol, uv + vec2(o.x, -o.y)).rgb + texture2D(tVol, uv - vec2(o.x, -o.y)).rgb) / 6., 1.); }` }))
  lay.frustumCulled = false, (lay.renderOrder = 5), scene.add(lay)

  // ---- spray: GPU particles thrown up where the water strikes the rock, as hard as it strikes; gravity, drag, wind
  const PS = 128, gpu = new GPUComputationRenderer(PS, PS, renderer), p0 = gpu.createTexture(), v0 = gpu.createTexture()
  for (let i = 0; i < PS * PS; i++) p0.image.data.set([0, -99, 0, -R(3)], i * 4), v0.image.data.set([0, 0, 0, R()], i * 4)
  const SPRAY = DISP + ROCKS + `uniform sampler2D tS; uniform float dt, time, storm;
    float hs(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    // a point on the rock's edge, chosen afresh; how hard the water is striking there
    vec4 strike(vec2 uv){ float a = hs(uv + fract(time * .713)) * 6.2831853; int b = int(hs(uv * 1.7 + fract(time * .37)) * 22.);
      vec2 c = vec2(0.), w; if (b < 16) { vec3 B = boulders[b]; c = B.xy; w = c + vec2(cos(a), sin(a)) * B.z; } else w = vec2(cos(a), sin(a)) * (2.35 + .35 * sin(3. * a + 1.) + .2 * sin(5. * a + 2.) + .1 * sin(9. * a));
      vec2 out_ = normalize(w - c) * .12; w += out_; vec2 su = w / ${SURF}. + .5; vec4 s = texture2D(tS, su); float h = disp(w, 20.).y, rise = (h - s.y) / max(dt, 1e-3);
      return vec4(w, h, max(h + .1, 0.) * .6 + max(rise, 0.) * .35); }`
  const posVar = gpu.addVariable('tPos', SPRAY + `
    void main(){ vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(tPos, uv); vec4 Vl = texture2D(tVel, uv);
      if (P.w <= 0.) { vec4 s = strike(uv); if (hs(uv * 3.1 + fract(time * 1.31)) < s.w * storm * .35) gl_FragColor = vec4(s.x, ${f(SEA)} + s.z, s.y, 1.4 + hs(uv * 5.) * 1.8); else gl_FragColor = vec4(0., -99., 0., P.w); return; }
      vec3 p = P.xyz + Vl.xyz * dt; float life = P.w - dt;
      if (p.y < ${f(SEA)} + disp(p.xz, 20.).y - .05 && Vl.y < 0.) life = 0.;
      gl_FragColor = vec4(p, life); }`, p0)
  const velVar = gpu.addVariable('tVel', SPRAY + `
    void main(){ vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(tPos, uv); vec4 Vl = texture2D(tVel, uv);
      if (P.w <= 0.) { vec4 s = strike(uv); vec2 o = normalize(s.xy); float k = s.w * storm, r1 = hs(uv * 7.3 + time), r2 = hs(uv * 2.9 - time);
        gl_FragColor = vec4(vec3(o.x, 0., o.y) * (.6 + 2.5 * k * r1) + vec3(0., 2. + 7. * k * r2, 0.) + vec3(r2 - .5, 0., r1 - .5) * 1.2, Vl.w); return; }
      vec3 v = Vl.xyz + (vec3(1.6, -9.81, .5) - Vl.xyz * vec3(.9, .25, .9)) * dt;                    // gravity, drag, and the gale
      gl_FragColor = vec4(v, Vl.w); }`, v0)
  gpu.setVariableDependencies(posVar, [posVar, velVar]), gpu.setVariableDependencies(velVar, [posVar, velVar])
  const GPUu = { tD: { value: disp.texture }, tS: { value: null }, dt: dtU, time: { value: 0 }, storm, boulders: { value: boulders }, swells, now }
  Object.assign(posVar.material.uniforms, GPUu), Object.assign(velVar.material.uniforms, GPUu)
  const err = gpu.init()
  if (err) throw new Error(err)
  const ref = new Float32Array(PS * PS * 2), rnd = new Float32Array(PS * PS)
  for (let i = 0; i < PS * PS; i++) ref.set([((i % PS) + 0.5) / PS, (Math.floor(i / PS) + 0.5) / PS], i * 2), (rnd[i] = R())
  const sprayU = { ...U, tPos: { value: null }, lc: { value: lc }, beamA, lampPos: { value: lampPos } }
  const spray = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(PS * PS * 3), 3)).setAttribute('ref', new THREE.BufferAttribute(ref, 2)).setAttribute('rnd', new THREE.BufferAttribute(rnd, 1)), new THREE.ShaderMaterial({
    uniforms: sprayU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform sampler2D tPos; uniform vec3 lc, haze, ink; uniform vec2 res; attribute vec2 ref; attribute float rnd; varying vec3 vC;` + BEAM + `
      void main(){ vec4 P = texture2D(tPos, ref); float a = smoothstep(0., .3, P.w) * step(0., P.w);
        vC = (ink * .035 + haze * .04 + lc * beam(P.xyz) * 1.6) * a;
        vec4 mv = viewMatrix * vec4(P.xyz, 1.); gl_PointSize = (1. + 2.5 * rnd) * res.y / 900. * 7. / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  spray.frustumCulled = false, scene.add(spray)
  // snow, streaming in the gale (closed form: it loops)
  const NF = 16000, fk = new Float32Array(NF * 4)
  for (let i = 0; i < NF; i++) fk.set([R(-20, 20), R(-30, 15), R(), R()], i * 4)
  const snow = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NF * 3), 3)).setAttribute('k', new THREE.BufferAttribute(fk, 4)), new THREE.ShaderMaterial({
    uniforms: { ...U, lc: { value: lc }, beamA, lampPos: { value: lampPos }, storm }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 lc, haze, ink; uniform vec2 res; uniform float phase, storm; attribute vec4 k; varying vec3 vC;` + BEAM + `
      void main(){ float u = fract(phase * 3. + k.z), gust = storm - 1.; vec3 p = vec3(k.x + u * (9. + gust * 16.), 10. - u * 14., k.y + sin(u * 9. + k.w * 6.) * .5 + gust * u * 4.);   // in the storm: driven sideways, and twice as thick
        vC = (haze * .05 + ink * .02 + lc * beam(p) * 2.5) * smoothstep(0., .05, u) * smoothstep(1., .9, u) * (k.w < .55 ? 1. : clamp(gust * 1.5, 0., 1.)) * (1. + gust * .5);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1.2 + 2. * k.w) * res.y / 900. * 7. / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  snow.frustumCulled = false, scene.add(snow)

  // the boat you watch from: ride the swell (read back the water height under the camera)
  const under = new Float32Array(4), uvOf = (x, z) => [Math.floor((((x / PATCH) % 1) + 1) % 1 * N), Math.floor((((z / PATCH) % 1) + 1) % 1 * N)]
  let pressed = -1, last = 0, simT = 0, heave = 0, next = 0
  const ray = new THREE.Raycaster(), seaPlane = new THREE.Plane(V(0, 1, 0), -SEA), at = V()
  const sendSwell = () => { // from where you clicked on the sea, straight at the rock
    ray.setFromCamera(pointer, camera)
    if (!ray.ray.intersectPlane(seaPlane, at) || Math.hypot(at.x, at.z) < 3.4) return
    swells.value[next].set(at.x, at.z, Math.atan2(-at.z, -at.x), simT), (next = (next + 1) % 3)
  }
  addEventListener('pointerdown', () => (pressed = performance.now()))
  addEventListener('pointerup', () => { if (pressed > 0 && performance.now() - pressed < 250) sendSwell(); pressed = -1 })
  const packetAt = (x, z) => swells.value.reduce((h, W) => { const age = simT - W.w; if (age < 0 || age > 13) return h; const dx = Math.cos(W.z), dz = Math.sin(W.z), s = (x - W.x) * dx + (z - W.y) * dz, l = -(x - W.x) * dz + (z - W.y) * dx, u = (s - age * 5) / 3.6, env = Math.exp(-l * l / 130) * Math.min(1, age / 1.2) * (1 - THREE.MathUtils.smoothstep(age, 9, 13)); return h + 2.9 * env * (Math.exp(-u * u) - 0.4 * Math.exp(-((u + 1.7) ** 2))) }, 0)
  const step = (t, dt) => {
    dtU.value = dt, ocean(t), surf()
    simT += dt, (posVar.material.uniforms.time.value = simT), (GPUu.tS.value = surfR.texture), gpu.compute()
  }
  for (let i = 0; i < 180; i++) step(((i - 180) / 60 + LOOP) % LOOP, 1 / 60) // let the foam and surf build before the first frame
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    const holding = pressed > 0 && performance.now() - pressed > 250
    storm.value += ((holding ? 1.7 : 1) - storm.value) * Math.min(1, dt * (holding ? 1.6 : 0.45))
    scene.fog.density = 0.012 * (1 + (storm.value - 1) * 1.8), (now.value = simT)
    if (dt > 0) step(p * LOOP, dt)
    SU.tF.value = foamR.texture, (SU.tS.value = surfR.texture), (sprayU.tPos.value = gpu.getCurrentRenderTarget(posVar).texture)
    beamA.value = -p * TAU, (optic.rotation.y = p * TAU)
    lamps.forEach((l, k) => (l.intensity = 60 * (1 + Math.sin(p * TAU * 13 + k) * 0.03)))
    const [ux, uz] = uvOf(camera.position.x, camera.position.z); renderer.readRenderTargetPixels(disp, ux, uz, 1, 1, under)
    heave += ((under[1] * 0.5 + packetAt(camera.position.x, camera.position.z) * 0.7) * (1 + (storm.value - 1) * 0.35) - heave) * 0.08, (camera.position.y += heave), camera.lookAt(0, 0, 0)
    camera.rotateZ(Math.sin(t * 0.9) * 0.012 + Math.sin(t * 1.7 + 1) * 0.05 * (storm.value - 1))   // the boat rolls, more in the storm
    const w = Math.max(2, Math.ceil(U.res.value.x / 2)), h = Math.max(2, Math.ceil(U.res.value.y / 2))
    if (volRT.width !== w || volRT.height !== h) volRT.setSize(w, h)
    renderer.setRenderTarget(volRT), renderer.render(volScene, camera), renderer.setRenderTarget(null)
  }
}, { loop: LOOP, eye: [11, 0.2, 21], fog: 0.012, bloom: 0.8, blend: 2, drift: 0.5, parallax: 0.3, dpr: 1.5 })
