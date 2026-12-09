// Shared pieces for the day-10 flower spikes. Units: 1 = 10 cm. Spike-only: whichever spike is promoted gets what it uses inlined.
// Everything here is drawn with its own small lighting model (no three.js lights): the ten flower lights (point, 1/r²), a faint
// moon, and a sky/ground ambient. Petals are thin, so light that reaches a petal from behind comes through it (transmission),
// tinted by its pigment and shadowed by its veins: a flower with a light inside is a lantern.
//   parts()    petals, sepals, bracts, leaflets, blades: instanced grids shaped in the vertex shader (outline, cup, crease, wavy
//              margin, ruffle, curl, twist, notch), opening with op × the instance's own op
//   stamens()  filaments (curved tubes) with anthers on their tips, spreading as the flower opens; the anthers can glow
//   layout()   many flowers in one set of instanced meshes: each part is placed by its flower's matrix, every frame
//   tube(), solid()   stems, branches, rocks, shrubs: bark (fissured plates, lichen, moss), snow lying on top, translucency
//   snowRidge() snow lying along a branch, as geometry;  icicles();  snowGround(), snowfall(), glows()
import { THREE, C, U, R, TAU, noise } from '../../lib/stage.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
export const col = h => new THREE.Color(h)
export const NL = 10
const f3 = x => x.toFixed(3)

// ---- the light rig: shared uniforms (pass by reference into every material)
export function rig(scene, { moon = V(-0.4, 0.6, -0.5), moonI = 0.06, amb = 0.05, soft = 0.004 } = {}) {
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

export const LIT = /* glsl */ `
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
export function layout(meshes, flowers) {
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
export function parts(list, S, F = {}, { seg = [12, 22], serr = 0, veinN = 7, snow = 0, frost = 0, shut = 1, ice = 0 } = {}) {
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
export function stamens(list, S, F = {}, { seg = 6 } = {}) {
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
export function solidMat(S, { c0 = '#4a6040', c1, trans = 0.3, snow = 0, bark = 0, bs = [20, 6], lichen = 0, moss = 0, speck = 0, gloss = 0.15, sw, sparkle = 0, ice = 0, edge = 0 } = {}) {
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
export const solid = (geo, S, o) => new THREE.Mesh(geo, solidMat(S, o))

// ---- a tube along a curve, radius r(t); round, or lumpy (gnarls) with `knob`
export function tubeGeo(curve, { n = 64, rad = 8, r = t => 0.03, knob = 0, seed = R(9) } = {}) {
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
export const tube = (curve, S, o = {}) => solid(tubeGeo(curve, o), S, o)

// ---- snow lying along a branch: a lumpy shell over its top, thinner where the branch is steep, gone where it hangs
export function snowRidgeGeo(curve, { n = 80, rad = 10, r = t => 0.03, th = t => 0.03, seed = R(9) } = {}) {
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
export const snowMat = S => solidMat(S, { c0: '#d4dcea', trans: 0.25, sparkle: 0.5, gloss: 0.2, edge: 0.55 })

// ---- icicles: thin tapering cones, hanging from points (merged into one mesh)
export function icicles(points, S) {
  const gs = points.map(({ p, L, r }) => { const g = new THREE.ConeGeometry(r, L, 6, 4).rotateX(Math.PI).translate(0, -L / 2, 0); const ps = g.attributes.position; for (let i = 0; i < ps.count; i++) ps.setX(i, ps.getX(i) + Math.sin(ps.getY(i) * 60 + p.x * 9) * 0.002); return g.translate(p.x, p.y, p.z) })
  if (!gs.length) return new THREE.Group()
  const g = mergeGeometries(gs); g.computeVertexNormals()
  return solid(g, S, { c0: '#9fb4cc', trans: 1.2, gloss: 1.2, ice: 1, sparkle: 0.3 })
}

// ---- rocks: lumpy, low, snow-capped
export function rockGeo(s = 1, seed = R(9)) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 3)), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const v = V().fromBufferAttribute(p, i), k = 1 + 0.25 * Math.sin(v.x * 3 + seed) * Math.sin(v.y * 4 + seed * 2) + 0.12 * Math.sin(v.z * 9 + v.x * 7 + seed); v.multiplyScalar(k * s), (v.y *= 0.6), p.setXYZ(i, v.x, v.y, v.z) }
  g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.count * 2), 2))
  return g
}

// ---- the ground: snow, softly drifted (and mounded where asked), glittering where a light catches it
export function snowGround(S, { size = 30, y = -1, seg = 200, drift = 0.08, mounds = [] } = {}) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2)
  const MD = mounds.map(m => `+ ${f3(m[3])} * exp(-dot(p - vec2(${f3(m[0])}, ${f3(m[1])}), p - vec2(${f3(m[0])}, ${f3(m[1])})) / ${f3(m[2] * m[2])})`).join(' ')
  const m = new THREE.ShaderMaterial({ uniforms: { ...S },
    vertexShader: noise + `varying vec3 vW, vN;
      float h(vec2 p){ return (snoise(vec3(p * .35, 1.)) * .6 + snoise(vec3(p * 1.1, 2.)) * .25 + snoise(vec3(p * 4., 3.)) * .05) * ${f3(drift)} * 4. ${MD}; }
      void main(){ vec3 p = position; p.y = ${f3(y)} + h(p.xz); float e = .03; vN = normalize(vec3(h(p.xz - vec2(e, 0.)) - h(p.xz + vec2(e, 0.)), 2. * e, h(p.xz - vec2(0., e)) - h(p.xz + vec2(0., e))));
        vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: noise + LIT + `varying vec3 vW, vN;
      void main(){ vec3 N = normalize(vN + .08 * vec3(snoise(vW * 7.), 0., snoise(vW * 7. + 3.)) + .04 * vec3(snoise(vW * 31.), 0., snoise(vW * 29.))), Vd = normalize(cameraPosition - vW);
        vec3 a = vec3(.78, .82, .9), c = shade(vW, N, Vd, a, a * .5, .25, .1);   // (light scatters through the top of the snow)
        c += glitter(vW, Vd, 90., 1.);
        gl_FragColor = vec4(fogged(c, vW), 1.); ${OUT} }`,
  })
  return new THREE.Mesh(g, m)
}

// ---- snowfall: loop-periodic (each flake falls a whole number of box-heights in a loop), lit by the lights near it
export function snowfall(S, { n = 1600, box = [6, 4, 5], y0 = -1, loop = 20, size = 0.018 } = {}) {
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
export function glows(S, { size = 0.5 } = {}) {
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
export function moonDisc(pos, size = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(16 * size, 16 * size), new THREE.ShaderMaterial({ uniforms: { ink: U.ink, haze: U.haze }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 ink, haze; varying vec2 vUv; void main(){ vec2 q = (vUv - .5) * 16.; float r = length(q);
      float mar = .85 + .15 * smoothstep(.1, .5, snoise(vec3(q * 1.3, 1.))); vec3 c = mix(ink, haze, .3) * (smoothstep(1.02, .98, r) * .5 * mar + exp(-r * .9) * .08 + exp(-r * .25) * .02); gl_FragColor = vec4(c, 1.); }` }))
  m.position.copy(pos), m.lookAt(0, 0, 0)
  return m
}
