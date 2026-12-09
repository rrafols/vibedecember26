import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// mume: the winter plum, first to flower while the snow still lies. An old tree reaching in from the dark: a gnarled trunk,
// its bark split into plates and patched with lichen, limbs forking into crooked branches and the long straight whips of last
// summer's growth; snow lying along every limb, icicles under them. Buds all along the whips, red and tight; some breaking,
// some half open; and blossoms: single and double, white flushed pink and deep crimson, five round notched petals round a
// burst of sixty stamens, the calyx folded back behind. Ten of them hold the light. Petals let go now and then and drift
// down through the snow; a few have come to rest on the snow along the branches. Another tree stands far back in the fog.
// Day 10, ten lights, one in each of ten blossoms: the petals glow round it like a lantern's, warm pollen rises off them.
// Hover a lit blossom: it opens wider and its light swells. Click it: the light lifts out and goes, a spark trailing pollen,
// across the tree to another open flower, which takes it and flares. Click the sky: a gust shakes the tree, tears a shower
// of petals off and knocks the snow from the limbs.

// ---- the flower kit: petals, stamens, bark, snow, all drawn with their own small lighting model (no three.js lights): the
// ten flower lights (point, 1/r², each a soft bulb), a faint moon, a sky/ground ambient. Petals are thin, so light that reaches
// one from behind comes through it (transmission), tinted by its pigment and shadowed by its veins.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const col = h => new THREE.Color(h)
const NL = 10
const f3 = x => x.toFixed(3)

// ---- the light rig: shared uniforms (pass by reference into every material)
function rig(scene, { moon = V(-0.4, 0.6, -0.5), moonI = 0.06, amb = 0.05, soft = 0.004 } = {}) {
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.35)
  const LP = Array.from({ length: NL }, () => V(0, -99, 0)), LI = new Array(NL).fill(0)
  const S = {
    ...U, LP: { value: LP }, LI: { value: LI }, LS: { value: soft }, lc: { value: lc },
    moonDir: { value: moon.clone().normalize() }, moonC: { value: new THREE.Color(C.haze).lerp(new THREE.Color(C.ink), 0.5).multiplyScalar(moonI) },
    skyC: { value: new THREE.Color(C.haze).multiplyScalar(amb) }, gndC: { value: new THREE.Color(C.bg).lerp(new THREE.Color(C.haze), 0.15).multiplyScalar(amb * 0.6) },
    fogC: { value: scene.fog.color }, fogD: { value: scene.fog.density },
  }
  return { S, LP, LI, lc }
}

const LIT = /* glsl */ `
  uniform vec3 LP[${NL}], lc, moonDir, moonC, skyC, gndC, fogC; uniform float LI[${NL}], fogD, LS;
  // LS: each light's softness (a bulb of radius ~√LS), so petals right at it don't burn
  // albedo a, transmitted colour tc (× how thin, tr), sheen sp (and its tightness via sp > 1)
  vec3 shade(vec3 P, vec3 N, vec3 Vd, vec3 a, vec3 tc, float tr, float sp){
    vec3 c = a * mix(gndC, skyC, N.y * .5 + .5); float ex = 18. + 60. * clamp(sp - .3, 0., 1.);
    float ml = dot(N, moonDir); c += moonC * (a * max(ml, 0.) + tc * tr * max(-ml, 0.) * .6 + sp * pow(max(dot(N, normalize(moonDir + Vd)), 0.), ex) * max(ml, 0.));
    for (int i = 0; i < ${NL}; i++) {
      vec3 d = LP[i] - P; float r2 = dot(d, d), at = LI[i] / (r2 + LS); vec3 L = d * inversesqrt(r2 + 1e-8);
      float nl = dot(N, L);
      c += lc * at * (a * max(nl, 0.) + tc * tr * max(-nl, 0.) + sp * pow(max(dot(N, normalize(L + Vd)), 0.), ex) * max(nl, 0.));
    }
    return c; }
  vec3 fogged(vec3 c, vec3 P){ float z = length(P - cameraPosition); return mix(c, fogC, 1. - exp(-fogD * fogD * z * z)); }
  // a height field h felt as relief (Mikkelsen's perturbed normal, from screen-space derivatives)
  vec3 bump(vec3 N, vec3 P, float h, float k){ vec3 dpx = dFdx(P), dpy = dFdy(P), r1 = cross(dpy, N), r2 = cross(N, dpx); float det = dot(dpx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * N - k * g); }
  float hh3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  // ice glitter: tiny facets, each catching a light for an instant as you move
  vec3 glitter(vec3 P, vec3 Vd, float dens, float amt){
    vec3 cell = floor(P * dens), gn = normalize(vec3(hh3(cell + 1.), hh3(cell + 2.) + .3, hh3(cell + 3.)) - .5); float on = step(.88, hh3(cell)) * amt;
    vec3 r = reflect(-Vd, gn), g = moonC * pow(max(dot(r, moonDir), 0.), 80.) * 6.;
    for (int i = 0; i < ${NL}; i++) { vec3 d = LP[i] - P; float l2 = dot(d, d); g += lc * LI[i] * pow(max(dot(r, d * inversesqrt(l2)), 0.), 60.) * 3. / (l2 + .2); }
    return g * on; }
`
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n'

// the spine of a petal or a filament: it leaves the flower's centre at angle phi from the axis (0 along it, π/2 straight out)
// and turns at curvature k, so at arc length s it is at (radial, axial) = arc(phi, k, s), heading phi + k·s
const ARC = /* glsl */ `
  vec2 arc(float phi, float k, float s){ return abs(k) < 1e-3 ? vec2(sin(phi), cos(phi)) * s : vec2(cos(phi) - cos(phi + k * s), sin(phi + k * s) - sin(phi)) / k; }
  float ease(float x){ x = clamp(x, 0., 1.); return x * x * (3. - 2. * x); }
`
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), ONE = V(1, 1, 1)
const localOf = p => { const t = p.tilt ?? [0, 0, 0]; E.set(t[0], (p.az ?? 0) + t[1], t[2], 'YXZ'), Q.setFromEuler(E); if (p.quat) Q.premultiply(p.quat); return new THREE.Matrix4().compose(p.at ?? V(), Q, ONE.clone().setScalar(p.scale ?? 1)) }
const instanced = (geo, mat, list) => {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((p, i) => { p._L = localOf(p); mesh.setMatrixAt(i, p._L) })
  mesh.frustumCulled = false, (mesh.userData.list = list); return mesh
}
// many flowers in one mesh: each part carries `fl` (its flower); a flower is { M: Matrix4, op, gl }
function layout(meshes, flowers) {
  for (const m of [].concat(meshes)) {
    const L = m.userData.list, io = m.geometry.attributes.iop
    L.forEach((p, i) => { if (p.fl === undefined) return; const f = flowers[p.fl]; M4.multiplyMatrices(f.M, p._L), m.setMatrixAt(i, M4), (io.array[i * 2] = f.op * (p.op ?? 1)), (io.array[i * 2 + 1] = f.gl ?? 1) })
    m.instanceMatrix.needsUpdate = true, (io.needsUpdate = true)
  }
}

// ---- parts: each instance a grid (u across, v along) bent into shape:
//   L length, W half-width, cup (edges lifting inward), crease (a fold along the midrib), ruf (ruffled edge), wave (wavy margin),
//   phi/k closed → open, tip (.25 round … 1 pointed), base (.3 broad … .8 a narrow claw), twist (a furled bud, unwinding as it
//   opens), notch (at the tip), delay (when in the flower's opening this part moves), c0 → c1 colours base → tip, veins, trans,
//   rim + rc (a picotee edge), speck (spots toward the heart), gloss. Placement: az, at, tilt, quat, scale; fl (its flower).
function parts(list, S, F = {}, { seg = [12, 22], serr = 0, veinN = 7, snow = 0, frost = 0, shut = 1, ice = 0 } = {}) {
  const g = new THREE.PlaneGeometry(1, 1, seg[0], seg[1]), n = list.length
  const A = new Float32Array(n * 4), B = new Float32Array(n * 4), Cc = new Float32Array(n * 4), D = new Float32Array(n * 4), Ee = new Float32Array(n * 4), G = new Float32Array(n * 4), H = new Float32Array(n * 4), I = new Float32Array(n * 4), O = new Float32Array(n * 2)
  list.forEach((p, i) => {
    A.set([p.L, p.W, p.cup ?? 0.2, p.ruf ?? 0], i * 4), B.set([p.phiC ?? 0.1, p.phiO ?? 1, p.kC ?? 0, p.kO ?? 0], i * 4)
    Cc.set([p.seed ?? R(), p.delay ?? 0, p.tip ?? 0.35, p.twist ?? 0], i * 4)
    const a = col(p.c0 ?? '#ffffff'), b = col(p.c1 ?? '#ffffff'), r = col(p.rc ?? '#000000')
    D.set([a.r, a.g, a.b, p.veins ?? 0.5], i * 4), Ee.set([b.r, b.g, b.b, p.trans ?? 0.6], i * 4), G.set([p.base ?? 0.6, p.cupC ?? 2, p.wave ?? 0, p.snow ?? 0], i * 4)
    H.set([p.rim ?? 0, p.speck ?? 0, p.crease ?? 0, p.notch ?? 0], i * 4), I.set([r.r, r.g, r.b, p.gloss ?? 0.25], i * 4), O.set([p.op ?? 1, 1], i * 2)
  })
  const at = (k, arr, s) => g.setAttribute(k, new THREE.InstancedBufferAttribute(arr, s))
  at('pA', A, 4), at('pB', B, 4), at('pC', Cc, 4), at('pD', D, 4), at('pE', Ee, 4), at('pG', G, 4), at('pH', H, 4), at('pI', I, 4), at('iop', O, 2)
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...S, op: F.op ?? { value: 1 } },
    vertexShader: ARC + `attribute vec4 pA, pB, pC, pD, pE, pG, pH, pI; attribute vec2 iop; uniform float op;
      varying vec2 vUv; varying vec3 vW, vN; varying vec4 vD, vE, vH, vI; varying float vS, vSn;
      float o;
      vec3 P(vec2 uv, out vec3 nin){
        // outline: a claw widening from the base to its widest at c, then an elliptical (round) … pointed tip; the margin can wave
        float v = sin(clamp(uv.y, 0., 1.) * 1.5707963), x = uv.x * 2. - 1., e = mix(.5, 2., clamp((pC.z - .25) / .75, 0., 1.)), b = pG.x, c = clamp(.25 + b * .5, .3, .7);
        float sh = v < c ? pow(sin(min(v / c, 1.) * 1.5707963), b * 1.6) : pow(max(1. - pow((v - c) / (1. - c), 2.), 0.), e);
        float w = pA.y * max(sh, .012) * (1. - ${f3(serr)} * pow(fract(v * 9. + .3), 2.) * smoothstep(.1, .3, v)) * (1. + pG.z * .12 * sin(v * 21. + pC.x * 11.) * smoothstep(.25, .7, v));
        float phi = mix(pB.x, pB.y, o), k = mix(pB.z, pB.w, o), s = v * pA.x, a = phi + k * s;
        vec2 sp = arc(phi, k, s); vec3 S = vec3(0., sp.y, sp.x), N = vec3(0., sin(a), -cos(a)), X = vec3(1., 0., 0.);
        float tw = pC.w * (1. - o) * (.3 + v); vec3 X2 = X * cos(tw) + N * sin(tw); N = N * cos(tw) - X * sin(tw); X = X2;
        w *= mix(${f3(shut)}, 1., o); float xw = x * w, cup = pA.z * mix(pG.y, 1., o);              // (a bud is furled tight: narrower)
        float lift = cup * xw * xw / max(pA.y, .01) + pH.z * abs(xw) * 1.3
          + pA.w * pA.y * (sin(x * 5. + pC.x * 7. + v * 9.) * x * x + .6 * sin(v * 17. + pC.x * 3.) * v * v * abs(x) + .5 * sin(x * 13. + v * 7. + pC.x * 5.) * pow(abs(x), 3.) * v)
          + pG.z * pA.y * .25 * sin(v * 21. + pC.x * 11.) * pow(abs(x), 4.);                           // the margin waving in and out of plane too
        nin = N; return S + X * xw + N * lift; }
      void main(){
        o = ease((op * iop.x - pC.y) / max(1. - pC.y, .05));
        vec3 nin, n2, n3, p = P(uv, nin), pu = P(uv + vec2(.01, 0.), n2), pv = P(uv + vec2(0., .01), n3);
        vec3 n = cross(pu - p, pv - p); n = dot(n, n) > 1e-14 ? normalize(n) : -nin;   // the geometric front face (the fragment shader flips it to face you)
        mat4 M = modelMatrix * instanceMatrix; vec4 w = M * vec4(p, 1.);
        vW = w.xyz; vN = normalize(mat3(M) * n); vUv = uv; vD = pD; vE = pE; vH = pH; vI = pI; vS = pC.x; vSn = pG.w;
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: noise + LIT + `varying vec2 vUv; varying vec3 vW, vN; varying vec4 vD, vE, vH, vI; varying float vS, vSn;
      void main(){
        float x = vUv.x * 2. - 1., v = sin(vUv.y * 1.5707963);
        if (v > 1. - vH.w * smoothstep(.5, 0., abs(x))) discard;                                       // the notch at the tip
        vec3 N = normalize(vN) * (gl_FrontFacing ? 1. : -1.), Vd = normalize(cameraPosition - vW);
        vec3 a = mix(vD.rgb, vE.rgb, smoothstep(.05, .9, v));
        // veins: fanning from the base (lines of constant x diverge as it widens), wandering a little; a midrib; a fine net between
        float xs = x + .05 * snoise(vec3(x * 2., v * 5., vS * 10.));
        float vn = pow(1. - abs(sin(xs * ${veinN.toFixed(1)} * 1.5708)), 10.) * smoothstep(.97, .5, v) + exp(-x * x * 140.) * 1.4
          + .4 * pow(1. - abs(sin(xs * ${(veinN * 2).toFixed(1)} * 1.5708 + v * 2.)), 14.) * smoothstep(.2, .6, v)
          + .35 * smoothstep(.8, 1., 1. - abs(snoise(vec3(xs * 7., v * 11., vS * 3.)))) * smoothstep(.15, .5, v);
        vn *= vD.a;
        // spots toward the heart, drawn out along the veins; a picotee edge; a velvet grain
        float sk = vH.y > 0. ? vH.y * smoothstep(.45, .75, snoise(vec3(xs * 16., v * 7., vS * 7.))) * smoothstep(.75, .08, v) : 0.;
        float rim = vH.x > 0. ? vH.x * smoothstep(.62, .97, max(abs(x), pow(v, 3.)) + .08 * snoise(vec3(x * 9., v * 9., vS))) : 0.;
        a = mix(a, vI.rgb, clamp(rim, 0., 1.));
        a *= max(1. - .25 * vn - sk * .75, .05) * (.92 + .16 * snoise(vec3(vUv * vec2(70., 110.), vS * 5.)));
        float thin = mix(.55, 1.2, v) * (.8 + .4 * abs(x));                                             // thinner toward the edges: more light through
        vec3 tc = pow(max(a, 0.), vec3(.75)) * max(1. - .6 * vn, .05) * (1. - sk * .9) * thin;
        float sa = max(${f3(snow)}, vSn), snow = sa > 0. && N.y > .1 ? sa * smoothstep(.5, .85, N.y + .3 * snoise(vW * 9.) + .15 * snoise(vW * 31.)) : 0.;
        a = mix(a, vec3(.85, .88, .95), snow);
        vec3 c = shade(vW, N, Vd, a, tc, vE.a * (1. - snow), vI.a + snow * .2);
        c += a * pow(1. - abs(dot(N, Vd)), 3.) * skyC * .6;                                          // a satin edge
        ${frost > 0 ? `c += glitter(vW, Vd, 160., snow + ${f3(frost)} * smoothstep(.2, .7, snoise(vW * 20.)));` : 'if (snow > .01) c += glitter(vW, Vd, 160., snow);'}
        gl_FragColor = vec4(fogged(c, vW), 1.);
        ${OUT}
      }`,
  })
  return instanced(g, m, list)
}

// ---- stamens (and pistils): curved filaments with an anther on the tip. Two meshes sharing one layout.
//   L, r, phiC/phiO, kC/kO, delay, az, at, c (filament colour), ac (anther colour), as (anther size), glow; fl (its flower)
function stamens(list, S, F = {}, { seg = 6 } = {}) {
  const n = list.length, A = new Float32Array(n * 4), B = new Float32Array(n * 4), Cf = new Float32Array(n * 3), Ca = new Float32Array(n * 4)
  list.forEach((p, i) => {
    A.set([p.L, p.r ?? 0.004, p.phiC ?? 0.05, p.phiO ?? 0.6], i * 4), B.set([p.kC ?? 0, p.kO ?? 0.5, p.delay ?? 0, p.as ?? 0.012], i * 4)
    const c = col(p.c ?? '#d8e0b0'), a = col(p.ac ?? '#f0d890'); Cf.set([c.r, c.g, c.b], i * 3), Ca.set([a.r, a.g, a.b, p.glow ?? 1], i * 4)
  })
  const mk = (geo, vert, frag) => {
    const O = new Float32Array(n * 2); list.forEach((p, i) => O.set([p.op ?? 1, 1], i * 2))
    ;[['sA', A, 4], ['sB', B, 4], ['sC', Cf, 3], ['sG', Ca, 4], ['iop', O, 2]].forEach(([k, a, s]) => geo.setAttribute(k, new THREE.InstancedBufferAttribute(a, s)))
    return instanced(geo, new THREE.ShaderMaterial({ uniforms: { ...S, op: F.op ?? { value: 1 }, gl: F.gl ?? { value: 1 } }, vertexShader: ARC + vert, fragmentShader: noise + LIT + frag }), list)
  }
  const head = `attribute vec4 sA, sB, sG; attribute vec3 sC; attribute vec2 iop; uniform float op; varying vec3 vW, vN, vC; varying float vG;
    float o(){ return ease((op * iop.x - sB.z) / max(1. - sB.z, .05)); }`
  const fil = mk(new THREE.CylinderGeometry(1, 1, 1, 5, seg, true).translate(0, 0.5, 0), head + `
    void main(){ float oo = o(), phi = mix(sA.z, sA.w, oo), k = mix(sB.x, sB.y, oo), s = position.y * sA.x, a = phi + k * s;
      vec2 sp = arc(phi, k, s); vec3 Nn = vec3(0., sin(a), -cos(a)), X = vec3(1., 0., 0.);
      vec2 rr = normalize(position.xz); float rad = sA.y * (1. - .5 * position.y);
      vec3 p = vec3(0., sp.y, sp.x) + (X * rr.x + Nn * rr.y) * rad, n = X * rr.x + Nn * rr.y;
      mat4 M = modelMatrix * instanceMatrix; vec4 w = M * vec4(p, 1.); vW = w.xyz; vN = normalize(mat3(M) * n); vC = sC; vG = 0.;
      gl_Position = projectionMatrix * viewMatrix * w; }`,
    `varying vec3 vW, vN, vC; varying float vG;
    void main(){ vec3 Vd = normalize(cameraPosition - vW), N = normalize(vN); gl_FragColor = vec4(fogged(shade(vW, N, Vd, vC, vC, .8, .2), vW), 1.); ${OUT} }`)
  const ant = mk(new THREE.SphereGeometry(1, 8, 6), head + ` uniform float gl;
    void main(){ float oo = o(), phi = mix(sA.z, sA.w, oo), k = mix(sB.x, sB.y, oo), a = phi + k * sA.x;
      vec2 sp = arc(phi, k, sA.x); vec3 T = vec3(0., cos(a), sin(a)), Nn = vec3(0., sin(a), -cos(a)), X = vec3(1., 0., 0.);
      vec3 p = vec3(0., sp.y, sp.x) + (X * position.x * .7 + T * (position.y * 1.2 + .6) + Nn * position.z * .8) * sB.w;
      vec3 n = X * position.x + T * position.y + Nn * position.z;
      mat4 M = modelMatrix * instanceMatrix; vec4 w = M * vec4(p, 1.); vW = w.xyz; vN = normalize(mat3(M) * n); vC = sG.rgb; vG = sG.a * gl * iop.y * oo;
      gl_Position = projectionMatrix * viewMatrix * w; }`,
    `varying vec3 vW, vN, vC; varying float vG;
    void main(){ vec3 Vd = normalize(cameraPosition - vW), N = normalize(vN), a = vC * (.75 + .5 * snoise(vW * 700.));   // pollen grains
      vec3 c = shade(vW, N, Vd, a, a, .5, .5) + (vC * .35 + lc * .65) * vG * (.6 + .4 * pow(max(dot(N, Vd), 0.), 2.)) * .5;
      gl_FragColor = vec4(fogged(c, vW), 1.); ${OUT} }`)
  return [fil, ant]
}

// ---- solid surfaces: stems, bark, rocks, shrubs, snow. Colour c0 → c1 along uv.x (a tube's length); bark: fissured plates
// running along uv.x (bs = bark scale: [along, around]), lichen, moss; snow lying where it faces up; translucency; ice
function solidMat(S, { c0 = '#4a6040', c1, trans = 0.3, snow = 0, bark = 0, bs = [20, 6], lichen = 0, moss = 0, speck = 0, gloss = 0.15, sw, sparkle = 0, ice = 0, edge = 0 } = {}) {
  return new THREE.ShaderMaterial({ uniforms: { ...S, sw: sw ?? { value: V() }, ca: { value: col(c0) }, cb: { value: col(c1 ?? c0) } },
    vertexShader: `uniform vec3 sw; varying vec3 vW, vN; varying vec2 vUv;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.); w.xyz += sw * uv.x * uv.x; vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vUv = uv; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: noise + LIT + `uniform vec3 ca, cb; varying vec3 vW, vN; varying vec2 vUv;
      void main(){ vec3 N = normalize(vN), Vd = normalize(cameraPosition - vW);
        vec3 a = mix(ca, cb, vUv.x);
        // bark: long plates split by fissures, the plates' own grain, lichen rosettes, moss in the crotches and on the top
        vec2 bq = vUv * vec2(${f3(bs[0])}, ${f3(bs[1])});
        float pl = snoise(vec3(bq.x * .35, bq.y * 1.3, 1.)), fis = smoothstep(.0, .5, abs(pl)) * (.7 + .3 * snoise(vec3(bq * vec2(1.5, 6.), 2.)));
        float h = ${f3(bark)} * (fis + .15 * snoise(vec3(bq * vec2(3., 14.), 3.)) + .1 * snoise(vW * 90.));
        if (${f3(bark)} > 0.) N = bump(N, vW, h, .004);
        a *= 1. - ${f3(bark)} * (.55 * (1. - fis) - .1 * snoise(vec3(bq * vec2(.5, 2.), 4.)));
        float li = ${f3(lichen)} * smoothstep(.45, .6, snoise(vW * 7.) + .3 * snoise(vW * 23.)); a = mix(a, vec3(.42, .48, .4) * (.8 + .4 * snoise(vW * 60.)), li);
        float mo = ${f3(moss)} * smoothstep(.2, .6, N.y + .4 * snoise(vW * 5.)) * smoothstep(.3, .7, snoise(vW * 3. + 5.)); a = mix(a, vec3(.05, .09, .03) * (.7 + .6 * snoise(vW * 80.)), mo);
        a *= 1. - ${f3(speck)} * smoothstep(.5, .7, snoise(vW * vec3(40., 12., 40.)));
        float sn = ${f3(snow)} * smoothstep(.45, .75, N.y + .25 * snoise(vW * 14.) + .15 * snoise(vW * 3.));
        a = mix(a, vec3(.8, .84, .92), sn);
        if (${f3(edge)} > 0.) { float e = abs(vUv.y - .5) * 2.; a *= 1. - ${f3(edge)} * e * e; a = mix(a, a * vec3(.88, .92, 1.04), e); }   // a ridge's flanks: shadowed, bluer
        vec3 c = shade(vW, N, Vd, a, a, ${f3(trans)} * (1. - sn), ${f3(gloss)} + sn * .2);
        if (sn + ${f3(sparkle)} > .01) c += glitter(vW, Vd, 150., sn * .8 + ${f3(sparkle)});
        c += ${f3(ice)} * (pow(1. - abs(dot(N, Vd)), 2.) * skyC * 2. + a * .02);
        gl_FragColor = vec4(fogged(c, vW), 1.); ${OUT} }`,
  })
}
const solid = (geo, S, o) => new THREE.Mesh(geo, solidMat(S, o))

// ---- a tube along a curve, radius r(t); round, or lumpy (gnarls) with `knob`
function tubeGeo(curve, { n = 64, rad = 8, r = t => 0.03, knob = 0, seed = R(9) } = {}) {
  const fr = curve.computeFrenetFrames(n, false), pos = [], nor = [], uv = [], idx = [], P = V(), N = V()
  for (let i = 0; i <= n; i++) {
    const t = i / n; curve.getPointAt(t, P); const rr = r(t)
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad) * TAU, k = 1 + knob * (Math.sin(a * 3 + t * 17 + seed) * Math.sin(t * 31 + seed * 2) * 0.5 + Math.sin(a * 2 - t * 9 + seed) * 0.3)
      N.copy(fr.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(fr.binormals[i], Math.sin(a)); pos.push(P.x + N.x * rr * k, P.y + N.y * rr * k, P.z + N.z * rr * k), nor.push(N.x, N.y, N.z), uv.push(t, j / rad)
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + rad + 1; idx.push(a, a + 1, b, b, a + 1, b + 1) }   // wound to face out
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)), g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)), g.setIndex(idx)
  if (knob) g.computeVertexNormals()
  return g
}

// ---- snow lying along a branch: a lumpy shell over its top, thinner where the branch is steep, gone where it hangs
function snowRidgeGeo(curve, { n = 80, rad = 10, r = t => 0.03, th = t => 0.03, seed = R(9) } = {}) {
  const pos = [], uv = [], idx = [], P = V(), T = V(), up = V(), sd = V(), D = V(), Y = V(0, 1, 0)
  for (let i = 0; i <= n; i++) {
    const t = i / n; curve.getPointAt(t, P), curve.getTangentAt(t, T)
    up.copy(Y).addScaledVector(T, -T.dot(Y)).normalize(), sd.crossVectors(T, up)
    const flat = sm(0.85, 0.3, Math.abs(T.y)), lump = sm(-0.55, 0.05, 0.5 * Math.sin(t * 37 + seed) * Math.sin(t * 13 + seed * 3) + 0.3 * Math.sin(t * 91 + seed) + 0.25 * Math.sin(t * 5.3 + seed)) * (0.85 + 0.09 * Math.sin(t * 160 + seed) + 0.06 * Math.sin(t * 237 + seed * 2))
    const tt = th(t) * flat * Math.max(0, lump) * sm(0, 0.04, t) * sm(1, 0.96, t), rr = r(t)
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad - 0.5) * Math.PI * 0.62, k = Math.pow(Math.max(Math.cos(a * 1.4), 0), 1.1)
      D.copy(up).multiplyScalar(Math.cos(a)).addScaledVector(sd, Math.sin(a)); const h = rr * (0.8 + 0.22 * sm(0, 0.012, tt * k)) + tt * k * (1 + 0.15 * Math.sin(a * 5 + t * 60))   // where there's no snow the shell sinks into the wood (or it shows through the bark's hollows)
      pos.push(P.x + D.x * h, P.y + D.y * h + tt * k * 0.6, P.z + D.z * h), uv.push(t, j / rad)
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + rad + 1; idx.push(a, a + 1, b, b, a + 1, b + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)), g.setIndex(idx), g.computeVertexNormals()
  return g
}
const snowMat = S => solidMat(S, { c0: '#d4dcea', trans: 0.25, sparkle: 0.5, gloss: 0.2, edge: 0.55 })

// ---- icicles: thin tapering cones, hanging from points (merged into one mesh)
function icicles(points, S) {
  const gs = points.map(({ p, L, r }) => { const g = new THREE.ConeGeometry(r, L, 6, 4).rotateX(Math.PI).translate(0, -L / 2, 0); const ps = g.attributes.position; for (let i = 0; i < ps.count; i++) ps.setX(i, ps.getX(i) + Math.sin(ps.getY(i) * 60 + p.x * 9) * 0.002); return g.translate(p.x, p.y, p.z) })
  if (!gs.length) return new THREE.Group()
  const g = mergeGeometries(gs); g.computeVertexNormals()
  return solid(g, S, { c0: '#9fb4cc', trans: 1.2, gloss: 1.2, ice: 1, sparkle: 0.3 })
}

// ---- snowfall: loop-periodic (each flake falls a whole number of box-heights in a loop), lit by the lights near it
function snowfall(S, { n = 1600, box = [6, 4, 5], y0 = -1, loop = 20, size = 0.018 } = {}) {
  const f = new Float32Array(n * 4), p = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) f.set([R(), R(), Math.floor(R(1, 3.999)), R()], i * 4), p.set([R(-1, 1) * box[0], 0, R(-1, 1) * box[2]], i * 3)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)), g.setAttribute('f', new THREE.BufferAttribute(f, 4))
  const m = new THREE.ShaderMaterial({ uniforms: { ...S, wind: { value: V() } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 f; uniform float phase; uniform vec2 res; uniform vec3 wind, LP[${NL}], lc, skyC; uniform float LI[${NL}]; varying vec3 vC;
      void main(){ float H = ${box[1].toFixed(2)}, y = ${y0.toFixed(2)} + H - mod((phase * f.z + f.x) * H, H), a = phase * 6.2831853;
        vec3 p = position + vec3(sin(a * f.z + f.y * 20.) * .15 + sin(a * 2. + f.w * 9.) * .05, 0., cos(a * f.z + f.w * 20.) * .12); p.y = y; p += wind * (1. - (y - ${y0.toFixed(2)}) / H);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        vec3 c = skyC * 1.5; for (int i = 0; i < ${NL}; i++) { vec3 d = LP[i] - p; c += lc * LI[i] * .02 / (dot(d, d) + .01); }
        float s = ${size.toFixed(3)} * (.6 + .8 * f.w); gl_PointSize = max(s * res.y / (2. * .3153 * -mv.z), 1.2);
        vC = c * min(1., s * res.y / (2. * .3153 * -mv.z) / 1.2) * smoothstep(0., .1, (y - ${y0.toFixed(2)}) / H); }`,
    fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 3.), 1.); }` })
  const pts = new THREE.Points(g, m); pts.frustumCulled = false
  return pts
}

// ---- the lights' own glow: a soft halo at each, so the ten are countable even through petals
function glows(S, { size = 0.5 } = {}) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NL * 3), 3)), g.setAttribute('k', new THREE.BufferAttribute(Float32Array.from({ length: NL }, (_, i) => i), 1))
  const m = new THREE.ShaderMaterial({ uniforms: { ...S }, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float k; uniform vec3 LP[${NL}], lc; uniform float LI[${NL}]; uniform vec2 res; varying vec3 vC;
      void main(){ int i = int(k + .5); vec3 p = LP[0]; float I = LI[0];
        for (int j = 0; j < ${NL}; j++) if (j == i) { p = LP[j]; I = LI[j]; }
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = ${size.toFixed(3)} * res.y / (2. * .3153 * -mv.z); vC = lc * I; }`,
    fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * (exp(-r * r * 30.) * .9 + exp(-r * r * 6.) * .12), 1.); }` })
  const pts = new THREE.Points(g, m); pts.frustumCulled = false
  return pts
}

// ---- a soft moon far behind
function moonDisc(pos, size = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(16 * size, 16 * size), new THREE.ShaderMaterial({ uniforms: { ink: U.ink, haze: U.haze }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 ink, haze; varying vec2 vUv; void main(){ vec2 q = (vUv - .5) * 16.; float r = length(q);
      float mar = .85 + .15 * smoothstep(.1, .5, snoise(vec3(q * 1.3, 1.))); vec3 c = mix(ink, haze, .3) * (smoothstep(1.02, .98, r) * .5 * mar + exp(-r * .9) * .08 + exp(-r * .25) * .02); gl_FragColor = vec4(c, 1.); }` }))
  m.position.copy(pos), m.lookAt(0, 0, 0)
  return m
}

// ---- the piece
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
    const f = { M, M0: M.clone(), op: 1, gl: 1, lit, stage, k: lit }; fl.push(f)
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

  // ---- petals letting go: each drifts down from a blossom, tumbling and fluttering, loop-periodic; and, when the wind
  // comes (a click on the sky), a shower of them torn off at once
  const PET = { L: 0.14, W: 0.075, cup: 0.3, ruf: 0.05, notch: 0.05, phiO: Math.PI / 2, kO: -0.5, tip: 0.25, base: 0.55, c0: '#e8a0b8', c1: '#fbeef2', veins: 0.3, trans: 0.75 }
  const NP = 50, fallers = Array.from({ length: NP }, (_, i) => ({ h: i % NL, t0: R(), dur: R(0.3, 0.55), ax: V(R(-1, 1), R(-1, 1), R(-1, 1)).normalize(), w: R(3, 8), dx: R(0.3, 1.4), sp: R(0.8, 1.6) }))
  const NB = 60, burst = Array.from({ length: NB }, () => ({ t0: -99, dur: 1, p0: V(), ax: V(R(-1, 1), R(-1, 1), R(-1, 1)).normalize(), w: R(3, 8), dx: R(1, 2.6), sp: R(0.7, 1.3) }))
  const fp = parts(Array.from({ length: NP + NB }, () => PET), S)
  scene.add(fp)
  const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p0 = V(), pp = V(), one = V(1, 1, 1), zero = V(), sp = V(), e3 = new THREE.Euler(), tmp = V(), X = V(1, 0, 0)
  const petal = (i, p0, u, f, dx, sp, ax, w) => {
    if (u < 0 || u >= 1) return fp.setMatrixAt(i, M4.compose(zero, q.identity(), zero))
    const fall = u * sp
    pp.copy(p0).add(tmp.set(-u * dx - Math.sin(u * 9 + i) * 0.18, -fall * fall * 1.4 - fall * 1.4, Math.cos(u * 7 + i) * 0.15 + u * 0.4))
    q.setFromAxisAngle(ax, u * w * 3 + i).multiply(q2.setFromAxisAngle(X, Math.sin(u * 20 + i) * 0.6)), fp.setMatrixAt(i, M4.compose(pp, q, one.setScalar(sm(0, 0.05, u) * (1 - sm(0.85, 1, u)))))
  }

  // ---- the ten lights are not tied to their flowers. Click a lit blossom and its light lifts out of it and goes, a spark
  // trailing pollen, across the tree to another open flower, lighting the bark and the snow as it passes; that one takes it
  // and flares. The one it left fades back to a plain flower. (Hover: the one under you opens wider, its light swells.)
  const homes = fl.filter(f => f.stage === 'open'), slots = heads.map((h, k) => ({ f: h.f, k, lift: 0, fly: null, pulse: 0, settle: 1 }))
  fl.forEach(f => (f.gl = 0.4)), homes.forEach(f => ((f.on = f.lit >= 0 ? 1 : 0), (f.gl = 0.4 + 0.6 * f.on)))
  const lightAt = (f, out) => out.set(0, 0.07, 0).applyMatrix4(f.M).applyMatrix4(B.matrixWorld)
  const launch = s => {
    if (s.fly) return
    const a = LP[s.k].clone(), busy = new Set(slots.map(o => (o.fly ? o.fly.f : o.f)))
    const cand = homes.filter(f => !busy.has(f)).map(f => { const b = lightAt(f, V()), n = b.clone().project(camera); return { f, b, d: b.distanceTo(a), ok: Math.abs(n.x) < 0.85 && Math.abs(n.y) < 0.85 } }).filter(c => c.ok && c.d > 0.7)
    if (!cand.length) return
    const c = cand[Math.floor(Math.random() * cand.length)]
    s.fly = { a, f: c.f, u: 0, dur: 1.4 + c.d * 0.45, ctl: a.clone().lerp(c.b, 0.5).add(V(Math.random() - 0.5, 0.35 + 0.15 * c.d, 0.5)) }
  }

  // ---- motes: pollen rising off the lit flowers in the warmth of the light (loop-periodic), a spark-trail behind a light in
  // flight, and snow knocked off the limbs by the wind. CPU-placed points, each its own colour and size
  const NPol = NL * 16, NTr = 260, NSn = 520, NCo = NL * 2, NM = NPol + NTr + NSn + NCo
  const mg = new THREE.BufferGeometry(), mpos = new Float32Array(NM * 3), mc = new Float32Array(NM * 3), ms = new Float32Array(NM)
  mg.setAttribute('position', new THREE.BufferAttribute(mpos, 3)), mg.setAttribute('c', new THREE.BufferAttribute(mc, 3)), mg.setAttribute('s', new THREE.BufferAttribute(ms, 1))
  const motes = new THREE.Points(mg, new THREE.ShaderMaterial({ uniforms: { res: U.res }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 c; attribute float s; uniform vec2 res; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; float px = s * res.y / (2. * .3153 * -mv.z); gl_PointSize = max(px, 1.5); vC = c * min(1., px / 1.5); }`,
    fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 4.), 1.); }` }))
  motes.frustumCulled = false, scene.add(motes)
  const gold = new THREE.Color('#f2c040').lerp(S.lc.value, 0.4), pol = Array.from({ length: NPol }, (_, i) => ({ k: i % NL, m: 5 + Math.floor(R(5)), ph: R(), o: V(R(-1, 1), R(-0.3, 0.3), R(-1, 1)).multiplyScalar(0.05), sw: R(TAU), s: R(0.008, 0.016) }))
  const tr = Array.from({ length: NTr }, () => ({ t0: -99, life: 1, p: V(), v: V(), s: 0.01 })), sn = Array.from({ length: NSn }, () => ({ t0: -99, life: 1, p: V(), v: V(), s: 0.02 }))
  let trI = 0, snI = 0
  const put = (i, p, c, k, s) => (mpos.set([p.x, p.y, p.z], i * 3), mc.set([c.r * k, c.g * k, c.b * k], i * 3), (ms[i] = s))
  const litC = c => { c.copy(S.skyC.value).multiplyScalar(1.8); for (let k = 0; k < NL; k++) { const d2 = LP[k].distanceToSquared(pp); c.r += S.lc.value.r * LI[k] * 0.03 / (d2 + 0.02), c.g += S.lc.value.g * LI[k] * 0.03 / (d2 + 0.02), c.b += S.lc.value.b * LI[k] * 0.03 / (d2 + 0.02) } return c }
  const tops = []   // where snow lies on the limbs, to be knocked off
  limbs.filter(l => l.d < 2).forEach(l => { for (let t = 0.03; t < 0.97; t += 0.01) { l.curve.getPointAt(t, P), l.curve.getTangentAt(t, T); if (Math.abs(T.y) < 0.6) tops.push(P.clone().add(V(0, l.r(t) * 1.15, 0))) } })
  const sc = new THREE.Color()

  // ---- input: a click on a lit blossom sends its light away; anywhere else, a gust of wind
  let downAt = 0, last = 0, gT = 0, gx = 0, wasShaking = true, hover = -1
  if (!REC) {
    addEventListener('pointerdown', () => (downAt = performance.now()))
    addEventListener('pointerup', () => {
      if (performance.now() - downAt > 300) return
      if (hover >= 0) return launch(slots[hover])
      gT = 1
      const now = last, src = fl.filter(f => f.stage === 'open' || f.stage === 'half')
      burst.forEach(b => { b.t0 = now + Math.random() * 0.8, b.dur = 2.5 + Math.random() * 2; b.src = src[Math.floor(Math.random() * src.length)] })
      for (let n = 0; n < 380; n++) { const o = sn[snI++ % NSn]; o.t0 = now + Math.random() * 0.9, o.life = 1.6 + Math.random() * 1.6, o.p.copy(tops[Math.floor(Math.random() * tops.length)]).add(V(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(0.06)).applyMatrix4(B.matrixWorld), o.v.set(-0.3 - Math.random() * 0.9, Math.random() * 0.25, Math.random() * 0.4 - 0.1), (o.s = 0.015 + Math.random() * 0.04) }
    })
  }

  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 20); last = t
    const a = p * TAU
    gT *= Math.exp(-dt * 0.5), (gx += (gT - gx) * Math.min(1, dt * 4))
    const gust = Math.min(1, Math.pow(0.5 + 0.5 * Math.sin(a - 1.2), 6) + gx * 1.4)
    B.rotation.z = 0.008 * Math.sin(a * 2) + (0.02 + 0.02 * gx) * gust * Math.sin(t * 7), (B.rotation.x = 0.006 * Math.sin(a * 3 + 1) + 0.012 * gust * Math.sin(t * 5.3))
    B.updateMatrixWorld(true)
    let bd = 0.1; hover = -1
    if (pointer.active && !REC) slots.forEach((s, k) => { if (s.fly) return; sp.setFromMatrixPosition(s.f.M).applyMatrix4(B.matrixWorld).project(camera); const d = Math.hypot(sp.x - pointer.x, sp.y - pointer.y); if (d < bd) (bd = d), (hover = k) })
    if (!REC) document.body.style.cursor = hover >= 0 ? 'pointer' : ''
    // every flower trembles a little in the gust
    const shaking = gust > 0.002 || wasShaking; wasShaking = gust > 0.002
    if (shaking) fl.forEach((f, i) => { e3.set(Math.sin(t * 11 + i) * 0.06 * gust, 0, Math.cos(t * 9 + i * 1.3) * 0.06 * gust), f.M.copy(f.M0).multiply(M4.makeRotationFromEuler(e3)) })
    // the lights: at home in a flower, or on their way to the next
    homes.forEach(f => (f.host = false))
    slots.forEach((s, k) => {
      s.lift += ((k === hover ? 1 : 0) - s.lift) * 0.08, (s.pulse *= Math.exp(-dt * 2.5))
      const base = 0.0055 * (0.85 + 0.15 * Math.sin(t * 1.7 + k * 2.1))
      if (s.fly) {
        const F = s.fly; F.u = Math.min(1, F.u + dt / F.dur); const e = F.u * F.u * (3 - 2 * F.u), b = lightAt(F.f, tmp)
        LP[k].copy(F.a).multiplyScalar((1 - e) * (1 - e)).addScaledVector(F.ctl, 2 * (1 - e) * e).addScaledVector(b, e).add(pp.set(Math.sin(t * 9 + k), Math.cos(t * 7 + k), Math.sin(t * 5)).multiplyScalar(0.06 * Math.sin(F.u * Math.PI)))
        LI[k] = base * (1.15 + 0.25 * Math.sin(t * 23 + k))
        s.settle = Math.max(0, s.settle - dt * 3), F.f.host = true
        for (let n = 0; n < 3; n++) { const o = tr[trI++ % NTr]; o.t0 = t, o.life = 0.8 + Math.random() * 1.2, o.p.copy(LP[k]).add(pp.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.05)), o.v.set(Math.random() - 0.5, Math.random() * 0.6 - 0.1, Math.random() - 0.5).multiplyScalar(0.25), (o.s = 0.008 + Math.random() * 0.014) }
        if (F.u >= 1) (s.f = F.f), (s.fly = null), (s.pulse = 1)
      } else {
        lightAt(s.f, LP[k]), (LI[k] = base * (1 + 0.8 * s.lift + 1.4 * s.pulse)), (s.settle = Math.min(1, s.settle + dt * 0.8)), (s.f.host = true), (s.f.k = k)
      }
    })
    homes.forEach(f => {
      f.on += ((f.host ? 1 : 0) - f.on) * Math.min(1, dt * (f.host ? 1.5 : 0.8))
      const s = f.host && f.k >= 0 && slots[f.k].f === f ? slots[f.k] : null
      f.op = 1 + f.on * (-0.08 + 0.05 * Math.sin(a + (f.k ?? 0)) + (s ? 0.15 * s.lift + 0.2 * s.pulse : 0))
      f.gl = 0.4 + 0.6 * f.on
    })
    layout(FP, fl)
    fallers.forEach((f, i) => { const s = slots[f.h % NL]; petal(i, lightAt(s.fly ? s.fly.f : s.f, p0), ((p - f.t0 + 1) % 1) / f.dur, f, f.dx, f.sp, f.ax, f.w) })
    burst.forEach((b, i) => { if (b.src && t >= b.t0 && !b.p0set) (b.p0.setFromMatrixPosition(b.src.M).applyMatrix4(B.matrixWorld)), (b.p0set = true); if (t < b.t0) b.p0set = false; petal(NP + i, b.p0, b.src ? (t - b.t0) / b.dur : -1, b, b.dx, b.sp, b.ax, b.w) })
    fp.instanceMatrix.needsUpdate = true
    // motes
    pol.forEach((o, i) => {
      const s = slots[o.k], u = (p * o.m + o.ph) % 1, k = Math.pow(Math.sin(u * Math.PI), 2) * s.settle * (0.6 + 0.4 * Math.sin(t * 13 + i))
      pp.copy(LP[o.k]).addScaledVector(o.o, 1 + u * 1.5).add(tmp.set(Math.sin(u * 5 + o.sw) * 0.05 * u, u * 0.34, Math.cos(u * 4 + o.sw) * 0.05 * u))
      put(i, pp, gold, k * 1.1, o.s)
    })
    tr.forEach((o, i) => { const u = (t - o.t0) / o.life; if (u < 0 || u >= 1) return put(NPol + i, zero, gold, 0, 0); pp.copy(o.p).addScaledVector(o.v, u * o.life).add(tmp.set(0, -0.08 * u * u, 0)); put(NPol + i, pp, gold, Math.pow(1 - u, 1.5) * 0.9, o.s * (1 - 0.5 * u)) })
    sn.forEach((o, i) => { const ts = t - o.t0, u = ts / o.life; if (u < 0 || u >= 1) return put(NPol + NTr + i, zero, sc, 0, 0); pp.copy(o.p).addScaledVector(o.v, ts).add(tmp.set(-0.3 * ts * ts * gx, -0.55 * ts * ts, 0)); put(NPol + NTr + i, pp, litC(sc), sm(0, 0.08, u) * (1 - sm(0.6, 1, u)) * 1.4, o.s) })
    // each light's own spark: a hot core and a wide soft halo, strongest in flight (at home it sits inside the petals)
    slots.forEach((s, k) => { const f = s.fly ? Math.sin(s.fly.u * Math.PI) * 0.6 + 0.4 : 0, i = NPol + NTr + NSn + k * 2, fl = 0.85 + 0.15 * Math.sin(t * 19 + k * 3)
      put(i, LP[k], gold, (0.35 + 2.2 * f + 0.6 * s.pulse) * fl, 0.022 + 0.02 * f), put(i + 1, LP[k], gold, (0.1 + 0.25 * f + 0.15 * s.pulse + 0.06 * s.lift) * fl, 0.4 + 0.3 * f) })
    mg.attributes.position.needsUpdate = mg.attributes.c.needsUpdate = mg.attributes.s.needsUpdate = true
  }
}, { loop: LOOP, eye: EYE, fog: 0.08, bloom: 0.6, poster: 0.35 })
