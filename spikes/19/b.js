// b · de-icing: a twin-jet on the de-icing pad at 5 a.m., snowing hard, the first wave waiting to go. Two trucks work it at
// once, one each side, their operators up in the enclosed baskets on the booms: first the hot Type I (orange, water and
// glycol at 70 °C) to strip the snow off the wings, root to tip in strokes from leading edge to trailing, the snow going
// with it as slush and the fluid sheeting off the trailing edge in a curtain of drops; then the cold Type IV (green,
// thickened) laid over the clean wing so it stays clean to the runway. Hot fluid in −6 °C air: steam boils off every
// stroke and drifts in the floodlights. The aircraft is generic (no airline, no type): lofted fuselage, airfoil-section
// wings with winglets, nacelles, gear; its cabin lit, its beacons flashing. Day 19, nineteen lights: four floodlight masts,
// the baskets' two work lights and the trucks' two beacons, the aircraft's two beacons, three navigation lights, two
// strobes and two wing lights, a taxiing aircraft's landing light out on the field, the apron flood by the terminal.
import { go, THREE, U, TAU, REC, pointer } from '../../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries as mergeG } from 'three/addons/utils/BufferGeometryUtils.js'
import { V, rr, seed, hash, smooth, clamp, lerp, M, snow, halo } from './kit.js'

const LOOP = 60, NL = 19
const Q = new URLSearchParams(location.search), DBG = Q.has('dbg')
const YC = 3.7, R0 = 1.98 // fuselage centre line, radius

// ---- the wing: span fraction u (root 0 → tip 1), chord fraction xc (leading edge 0 → trailing edge 1); NACA 2412-like
//      sections, thinner out to the tip; swept 27°, 5.5° dihedral, cranked at 30 % span. The same in GLSL below
const wZ = u => 1.9 + u * 15.2, wLE = zs => 3.4 - (zs - 1.9) * 0.51, wC = u => (u < 0.3 ? lerp(6.2, 4.2, u / 0.3) : lerp(4.2, 1.6, (u - 0.3) / 0.7)), wY = zs => YC - 1.35 + (zs - 1.9) * 0.096, wT = u => lerp(0.14, 0.105, u)
const camb = x => (x < 0.4 ? (0.02 / 0.16) * (0.8 * x - x * x) : (0.02 / 0.36) * (0.2 + 0.8 * x - x * x)), thick = (x, t) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4)
const wingPt = (u, xc, s, up = 1) => { const zs = wZ(u), c = wC(u); return V(wLE(zs) - xc * c, wY(zs) + (camb(xc) + up * thick(xc, wT(u))) * c, s * zs) }
const WGL = `
  float wZ(float u){ return 1.9 + u * 15.2; } float wLE(float zs){ return 3.4 - (zs - 1.9) * .51; }
  float wC(float u){ return u < .3 ? mix(6.2, 4.2, u / .3) : mix(4.2, 1.6, (u - .3) / .7); } float wY(float zs){ return ${(YC - 1.35).toFixed(3)} + (zs - 1.9) * .096; }
  float foilU(float x, float t){ float yc = x < .4 ? .125 * (.8 * x - x * x) : .02 / .36 * (.2 + .8 * x - x * x); return yc + 5. * t * (.2969 * sqrt(x) - .126 * x - .3516 * x * x + .2843 * x * x * x - .1036 * x * x * x * x); }
  vec3 wingUp(float u, float xc, float s){ float zs = wZ(u), c = wC(u); return vec3(wLE(zs) - xc * c, wY(zs) + foilU(xc, mix(.14, .105, u)) * c, s * zs); }`
// the work: where along the span the basket is (u), when each fluid goes on, the strokes from leading edge to trailing
const UK = [[0, 0.06], [3, 0.06], [33, 1], [38, 0.06], [54, 1], [60, 0.06]]
const uAt = t => { for (let i = 0; i < UK.length - 1; i++) if (t <= UK[i + 1][0]) return lerp(UK[i][1], UK[i + 1][1], smooth((t - UK[i][0]) / (UK[i + 1][0] - UK[i][0])) * 0.3 + ((t - UK[i][0]) / (UK[i + 1][0] - UK[i][0])) * 0.7); return 0.06 }
const sprayAt = t => (t >= 3 && t < 33 ? 1 : t >= 38 && t < 54 ? 2 : 0)
const vAt = t => 0.5 + 0.44 * Math.sin((t * TAU) / 3)
// the GLSL twin of uAt / vAt / sprayAt
const UGL = `
  float uAt(float t){ ${UK.slice(0, -1).map(([t0, u0], i) => { const [t1, u1] = UK[i + 1]; return `if (t <= ${t1.toFixed(1)}) { float f = (t - ${t0.toFixed(1)}) / ${(t1 - t0).toFixed(1)}; return mix(${u0.toFixed(3)}, ${u1.toFixed(3)}, smoothstep(0., 1., f) * .3 + f * .7); }` }).join(' ')} return .06; }
  float vAt(float t){ return .5 + .44 * sin(t * 6.2831853 / 3.); }
  float sprayAt(float t){ return t >= 3. && t < 33. ? 1. : t >= 38. && t < 54. ? 2. : 0.; }
  float tc1(float u){ return 3. + 30. * (u - .06) / .94; } float tc2(float u){ return 38. + 16. * (u - .06) / .94; }`
// the baskets: hung ahead of the leading edge and above, outboard of where they spray
const basketAt = (t, s) => { const u = uAt(t), zs = wZ(u + 0.04); return V(wLE(zs) + 3.2, wY(zs) + 5.6, s * (zs + 0.6)) }
const BGL = `vec3 basketAt(float t, float s){ float u = uAt(t), zs = wZ(u + .04); return vec3(wLE(zs) + 3.2, wY(zs) + 5.6, s * (zs + .6)); }`

const SHOTS = [
  { t: [0, 15], p: [[42, 2.4, -30], [37, 2.8, -29]], l: [[-2, 4.5, -3], [-3, 4.5, -4]], fov: 36 },
  { t: [15, 30], p: [[-11, 7.5, -5.5], [-11.5, 8, -10]], l: [[0, 5, -11], [-1, 5, -15]], fov: 50 },
  { t: [30, 45], p: [[-11.5, 1.3, -7.5], [-10.5, 1.5, -11.5]], l: [[-2, 3.2, -9], [-2.5, 3.4, -12]], fov: 55 },
  { t: [45, 60], p: [[-8, 11, 30], [-14, 12, 27]], l: [[2, 3.4, 8], [1, 3.4, 9]], fov: 42 },
]

go('de-icing', ({ scene, camera, renderer }) => {
  scene.children.slice().forEach(c => c.isLight && scene.remove(c))
  camera.far = 3000, (camera.near = 0.1)
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFShadowMap)
  const FOGC = new THREE.Color(0.03, 0.028, 0.03)
  scene.background.copy(FOGC), scene.fog.color.copy(FOGC), (scene.fog.density = 0.011)
  const hemi = new THREE.HemisphereLight(0x44403c, 0x1a1816, 0.6); scene.add(hemi)
  {
    const es = new THREE.Scene()
    es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 vD; void main(){ float h = vD.y; vec3 c = h > 0. ? mix(vec3(.09, .065, .045), vec3(.02, .02, .024), smoothstep(0., .5, h)) : mix(vec3(.06, .055, .05), vec3(.03), smoothstep(0., -.4, h)); c += vec3(.12, .12, .11) * smoothstep(.95, 1., dot(vD, normalize(vec3(.6, .5, -.6)))) + vec3(.12, .12, .11) * smoothstep(.95, 1., dot(vD, normalize(vec3(-.6, .5, .6)))); gl_FragColor = vec4(c, 1.); }` })))
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(es, 0).texture, (scene.environmentIntensity = 1)
  }
  const NOISE = `float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float h31(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
    float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= .5; } return s / .9375; }`
  const LP = Array.from({ length: NL }, () => new THREE.Vector4()), LC = Array.from({ length: NL }, () => new THREE.Color()), LD = Array.from({ length: NL }, () => new THREE.Vector4(0, -1, 0, -2))
  const LU = { LP: { value: LP }, LC: { value: LC }, LD: { value: LD } }
  const LIT = `uniform vec4 LP[${NL}], LD[${NL}]; uniform vec3 LC[${NL}];
    vec3 lightAt(vec3 p, vec3 n, float wrap){ vec3 s = vec3(0.); for (int k = 0; k < ${NL}; k++) { vec3 l = LP[k].xyz - p; float d2 = dot(l, l) + .05; vec3 ld = l * inversesqrt(d2);
      float cone = LD[k].w < -1.5 ? 1. : smoothstep(LD[k].w, mix(LD[k].w, 1., .4), dot(-ld, LD[k].xyz)); s += LC[k] * LP[k].w * cone * clamp((dot(n, ld) + wrap) / (1. + wrap), 0., 1.) / d2; } return s; }
    vec3 scatterAt(vec3 p, vec3 vc, float g){ vec3 s = vec3(0.); for (int k = 0; k < ${NL}; k++) { vec3 l = LP[k].xyz - p; float d2 = dot(l, l) + .3; vec3 ld = l * inversesqrt(d2);
      float cone = LD[k].w < -1.5 ? 1. : smoothstep(LD[k].w, mix(LD[k].w, 1., .4), dot(-ld, LD[k].xyz)); s += LC[k] * LP[k].w * cone / d2 * (.12 + g * pow(max(dot(-ld, vc), 0.), 5.)); } return s; }`
  const FU = { fogC: { value: FOGC }, fogD: { value: 0.011 }, time: U.time, phase: U.phase, res: U.res, amb: { value: new THREE.Color(0.012, 0.011, 0.011) } }

  // ---- emitter (boxes by matrix, quads, triangles, straight into arrays) and lofts
  const _bx = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), _bp = _bx.attributes.position.array, _bn = _bx.attributes.normal.array, _v = V(), _nm = new THREE.Matrix3()
  const emitter = () => {
    const p = [], n = [], c = []
    const E = {
      box(mat, sx, sy, sz, col) { _nm.setFromMatrix4(mat); for (let i = 0; i < 36; i++) { _v.set(_bp[i * 3] * sx, _bp[i * 3 + 1] * sy, _bp[i * 3 + 2] * sz).applyMatrix4(mat), p.push(_v.x, _v.y, _v.z); _v.set(_bn[i * 3], _bn[i * 3 + 1], _bn[i * 3 + 2]).applyMatrix3(_nm).normalize(), n.push(_v.x, _v.y, _v.z), c.push(col[0], col[1], col[2]) } },
      tri(a, b, d, col) { const nn = b.clone().sub(a).cross(d.clone().sub(a)).normalize(); for (const q of [a, b, d]) p.push(q.x, q.y, q.z), n.push(nn.x, nn.y, nn.z), c.push(col[0], col[1], col[2]) },
      quad(a, b, d, e, col) { E.tri(a, b, d, col), E.tri(a, d, e, col) },
      geom() { const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), o.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)), o.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return o },
      mesh(mat, parent = scene, o = {}) { const m = new THREE.Mesh(E.geom(), mat); m.castShadow = o.cast ?? true, (m.receiveShadow = true), parent.add(m); return m },
    }
    return E
  }
  const UP = V(0, 1, 0), basis = (pos, ex, ey, ez) => new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(pos)
  const rod = (E, a, b, s, col, s2 = s) => { const d = b.clone().sub(a), l = d.length(), ez = d.normalize(), ex = Math.abs(ez.y) < 0.9 ? UP.clone().cross(ez).normalize() : V(1, 0, 0), ey = ez.clone().cross(ex); E.box(basis(a.clone().addScaledVector(ez, l / 2), ex, ey, ez), s, s2, l, col) }
  // a grid of rings → indexed geometry (rings: arrays of Vector3, each the same length, closed round)
  const loft = (rings, attr) => {
    const P = [], A = [], I = [], n = rings[0].length
    rings.forEach((r, j) => r.forEach((p, i) => { P.push(p.x, p.y, p.z); if (attr) A.push(...attr(j, i)) }))
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); I.push(a, a + n, b, b, a + n, b + n) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (attr) g.setAttribute('wa', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I), g.computeVertexNormals(); return g
  }
  const patch = (m, key, decl, color, extra = {}) => { m.onBeforeCompile = s => { Object.assign(s.uniforms, { time: U.time }, extra.uniforms || {}); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP, vWN; ${extra.vdecl || ''}`).replace('#include <fog_vertex>', `#include <fog_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal); ${extra.vbody || ''}`); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP, vWN; uniform float time; ${NOISE} ${decl}`).replace('#include <color_fragment>', `#include <color_fragment>\n vec3 mC = diffuseColor.rgb; float mR = roughness, mCC = 1.; vec3 mE = vec3(0.); float snowy = 0.; ${color}\n diffuseColor.rgb = mC;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mR;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += mE;').replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\n clearcoatNormal = normal;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n { vec3 gc = floor(vWP * 40.); float far = smoothstep(6., 20., length(vWP - cameraPosition)); normal = normalize(normal + (vec3(h31(gc + 1.7), h31(gc + 3.1), h31(gc + 5.3)) - .5) * 1.6 * step(.55, h31(gc)) * (1. - far) * snowy); }`) }; m.customProgramCacheKey = () => key; return m }
  const paintM = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.08, ...o })

  // ---- the fuselage: rings along x, the nose rounding down to its tip, the tail cone sweeping up; white over a grey belly;
  //      the cabin windows lit (a few blinds down), the doors, the flight deck's glass; snow along the crown
  const yF = x => (x > 13 ? YC - 0.55 * Math.pow((x - 13) / 5.2, 2) : x < -8 ? YC + 1.25 * Math.pow((-8 - x) / 11, 1.4) : YC)
  const rF = x => (x > 13 ? R0 * Math.pow(Math.max(0, 1 - Math.pow((x - 13) / 5.2, 2.2)), 0.5) : x < -8 ? lerp(R0, 0.3, Math.pow((-8 - x) / 11, 1.15)) : R0)
  {
    const rings = []; for (let k = 0; k <= 220; k++) { const x = 18.2 - (k / 220) * 37.2, r = Math.max(rF(x), 0.004), y = yF(x), ring = []; for (let i = 0; i < 56; i++) { const a = (i / 56) * TAU; ring.push(V(x, y + r * 1.03 * Math.cos(a), r * Math.sin(a))) } rings.push(ring) }
    const fm = patch(paintM({ vertexColors: false }), 'fuse', `
      float rr2(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }`, `
      float y = vWP.y - ${YC.toFixed(2)}, ax = abs(vWP.z), x = vWP.x;
      mC = y < -.7 - .1 * sin(x * .05) ? vec3(.36, .37, .4) : vec3(.72, .73, .74);
      if (x < -12.5) mC = mix(mC, vec3(.06, .1, .16), smoothstep(-12.5, -13.5, x) * step(-.2, y));
      // panel lines
      mC *= 1. - .12 * (1. - smoothstep(0., .012, abs(fract(x / 1.6) - .5) * 1.6 - .79)) * step(-17., x);
      // windows: a row each side, 0.53 m pitch; blinds down in some
      float wi = floor((x - 11.) / .53), wx = (fract((x - 11.) / .53) - .5) * .53;
      float door = step(11.4, x) * step(x, 12.6) + step(-14.2, x) * step(x, -13.0) + step(1.0, x) * step(x, 2.1);
      float w = rr2(vec2(wx, y - .33), vec2(.115, .165), .07);
      if (ax > .9 && x < 11.2 && x > -12.8 && door < .5 && w < 0.) { float bl = h21(vec2(wi, sign(vWP.z))); mC = vec3(.02); mR = .05; mE = bl < .18 ? vec3(.05, .04, .03) : vec3(1., .78, .5) * (1.1 + .3 * h21(vec2(wi * 3., 2.))); }
      float wf = abs(w + .012); if (ax > .9 && x < 11.2 && x > -12.8 && door < .5) mC *= mix(.7, 1., smoothstep(0., .012, wf));
      // doors: outlines, the forward and aft doors and the overwing exits
      for (int k = 0; k < 3; k++) { vec2 dc = k == 0 ? vec2(12., -.05) : k == 1 ? vec2(-13.6, -.05) : vec2(1.55, .2); vec2 ds = k < 2 ? vec2(.43, .98) : vec2(.32, .5); float dd = rr2(vec2(x, y) - dc, ds, .12); mC *= ax > .9 ? mix(.55, 1., smoothstep(0., .015, abs(dd))) : 1.; }
      // the flight deck: its glass dark, the panel glowing through
      float fd = step(13.9, x) * step(x, 15.6) * step(.25, y) * step(y, .9 - (x - 13.9) * .25);
      if (fd > .5) { mC = vec3(.012, .014, .018); mR = .03; mE = vec3(.004, .008, .006); }
      // snow along the crown, thinner toward the sides, none on the nose
      float sn = smoothstep(.55, .85, vWN.y + (fbm(vWP.xz * 1.5) - .5) * .25) * step(x, 13.2) * step(-15., x);
      mC = mix(mC, vec3(.7, .72, .76), sn); mR = mix(mR, .8, sn); snowy = sn;`)
    const fu = new THREE.Mesh(loft(rings), fm); fu.castShadow = fu.receiveShadow = true, scene.add(fu)
  }

  // ---- the wings, the winglets: sections lofted; the shader knows each point's (u, xc, upper) and lays on it the snow,
  //      the hot orange film the Type I leaves, the slush pushed to the trailing edge, the green Type IV over it all
  const WING = [], HIT = { hitL: { value: V() }, hitR: { value: V() } }
  {
    const NC = 30, ring = (u, s) => { const r = []; for (let i = 0; i <= NC; i++) { const xc = (1 - Math.cos((Math.PI * i) / NC)) / 2; r.push(wingPt(u, 1 - xc, s, 1)) } for (let i = 1; i < NC; i++) { const xc = (1 - Math.cos((Math.PI * i) / NC)) / 2; r.push(wingPt(u, xc, s, -1)) } return r }
    const wm = patch(paintM({ side: THREE.DoubleSide, vertexColors: false }), 'wing', `varying vec4 v_wa; uniform vec3 hitL, hitR; ${UGL}`, `
      float u = v_wa.x, xc = v_wa.y, up = v_wa.z, s = sign(vWP.z);
      mC = vec3(.62, .63, .65) * (1. - .1 * (1. - smoothstep(0., .01, abs(xc - .72))) - .1 * (1. - smoothstep(0., .008, abs(fract(u * 9.) - .5) - .48)));
      mC *= 1. - .25 * (1. - smoothstep(0., .01, abs(xc - .14))) * step(.15, u);  // slats, flaps, spoilers: panel seams
      if (up > .5 && u < 1.) {
        float tt = mod(time, 60.), n = fbm(vec2(u * 30., xc * 6.)) - .5;
        float c1 = tc1(u + n * .015 + xc * .01), c2 = tc2(u + n * .015 + xc * .01);
        float sn = 1. - smoothstep(c1 - .4, c1 + .5, tt);                                  // snow until the hot fluid reaches it
        float slush = smoothstep(c1 - 1.2, c1, tt) * (1. - smoothstep(c1, c1 + 4., tt)) * smoothstep(.55, .95, xc); // pushed aft
        float wet = smoothstep(c1, c1 + .6, tt), g = smoothstep(c2 - .3, c2 + .6, tt);
        float age = tt - c1, flow = vn(vec2(u * 140. + n * 8., xc * 9. - tt * 1.6)) * vn(vec2(u * 60., xc * 3. - tt * .9));
        vec3 film = mix(vec3(.62, .63, .65), vec3(.75, .4, .12), .55 * exp(-max(age, 0.) / 14.) + .12);
        film = mix(film, vec3(.25, .55, .22), g * .75);
        mC = mix(mC, film * (1. - .25 * flow * (1. - g)), wet);
        mR = mix(mR, mix(.04, .12, g), wet);
        float depth = .7 + .3 * fbm(vec2(u * 18., xc * 4.));
        mC = mix(mC, vec3(.7, .72, .77) * depth, max(sn, slush * .85)); mR = mix(mR, .85, max(sn, slush)); snowy = sn;
        // the spray landing, bright where it hits
        vec3 hp = s > 0. ? hitR : hitL; float hd = length(vWP - hp); float on = sprayAt(tt);
        mE += (on > 1.5 ? vec3(.1, .3, .08) : vec3(.4, .18, .04)) * step(.5, on) * exp(-hd * hd * 3.) * .5;
      }`, { vdecl: 'attribute vec4 wa; varying vec4 v_wa;', vbody: 'v_wa = wa;', uniforms: HIT })
    WING.push(wm)
    for (const s of [-1, 1]) {
      const rings = []; for (let j = 0; j <= 48; j++) rings.push(ring(Math.pow(j / 48, 1.1), s))
      const n = rings[0].length, attr = (j, i) => [Math.pow(j / 48, 1.1), i <= NC ? 1 - (1 - Math.cos((Math.PI * i) / NC)) / 2 : (1 - Math.cos((Math.PI * (i - NC)) / NC)) / 2, i <= NC ? 1 : 0, 0]
      const g = loft(s > 0 ? rings : rings.map(r => [...r].reverse()), s > 0 ? attr : (j, i) => attr(j, n - 1 - i)); const m = new THREE.Mesh(g, wm); m.castShadow = m.receiveShadow = true, scene.add(m)
      // the winglet: the tip section carried up and back, narrowing, canted out
      const wr = [], tip = wingPt(1, 0, s, 0)
      for (let k = 0; k <= 12; k++) { const f = k / 12, ang = smooth(Math.min(1, f * 2.2)) * Math.PI / 2, c = lerp(wC(1), 0.65, f), le = V(tip.x - f * 1.5, tip.y + 0.35 * (1 - Math.cos(ang)) + Math.max(0, f - 0.4) * 3.4, tip.z + s * 0.35 * Math.sin(ang)), td = V(0, Math.cos(ang), -s * Math.sin(ang)), r = []
        for (let i = 0; i < 24; i++) { const xc = (1 - Math.cos((TAU * i) / 24)) / 2, sd = Math.sin((TAU * i) / 24) >= 0 ? 1 : -1; r.push(V(le.x - xc * c, le.y, le.z).addScaledVector(td, sd * thick(xc, 0.105) * c)) } wr.push(r) }
      const wg = new THREE.Mesh(loft(wr), paintM({ side: THREE.DoubleSide, vertexColors: false, color: 0xb8babc })); wg.castShadow = true, scene.add(wg)
    }
    // the tailplanes and the fin: the same sections, smaller
    const tail = (root, span, cr, ct, sweep, dih, vert, s) => { const rings = []; for (let j = 0; j <= 16; j++) { const f = j / 16, c = lerp(cr, ct, f), le = root.clone().add(vert ? V(-f * span * sweep, f * span, 0) : V(-f * span * sweep, f * span * dih, s * f * span)), r = []; for (let i = 0; i < 28; i++) { const xc = (1 - Math.cos((TAU * i) / 28)) / 2, sd = Math.sin((TAU * i) / 28) >= 0 ? 1 : -1, th = thick(xc, 0.11) * c * sd; r.push(vert ? V(le.x - xc * c, le.y, le.z + th) : V(le.x - xc * c, le.y + th, le.z)) } rings.push(r) } return loft(s < 0 ? rings.map(r => [...r].reverse()) : rings) }
    const tm = patch(paintM({ side: THREE.DoubleSide, vertexColors: false }), 'tail', '', `mC = vec3(.72, .73, .74); if (vWP.y > ${(YC + 2.3).toFixed(2)}) mC = mix(vec3(.72, .73, .74), vec3(.05, .09, .15), smoothstep(${(YC + 2.4).toFixed(2)}, ${(YC + 2.6).toFixed(2)}, vWP.y)); float sn = smoothstep(.6, .9, vWN.y); mC = mix(mC, vec3(.7, .72, .76), sn); snowy = sn;`)
    for (const s of [-1, 1]) { const m = new THREE.Mesh(tail(V(-14.6, YC + 0.75, s * 0.7), 6.0, 3.6, 1.4, 0.62, 0.11, false, s), tm); m.castShadow = true, scene.add(m) }
    const fin = new THREE.Mesh(tail(V(-12.2, YC + 1.6, 0), 6.4, 5.8, 2.0, 0.85, 0, true, 1), tm); fin.castShadow = true, scene.add(fin)
    // the wing-to-body fairing
    const fr = []; for (let k = 0; k <= 20; k++) { const x = 5.2 - k * 0.5, r = 2.25 * Math.sqrt(Math.max(0.02, 1 - Math.pow((x + 0.2) / 5.6, 2))); const ring = []; for (let i = 0; i < 32; i++) { const a = (i / 32) * TAU; ring.push(V(x, YC - 1.2 + r * 0.5 * Math.cos(a), r * Math.sin(a))) } fr.push(ring) }
    const ff = new THREE.Mesh(loft(fr), paintM({ color: 0x8c8e92, vertexColors: false })); scene.add(ff)
  }

  // ---- the engines: nacelles turned on a lathe (lip, cowl, nozzle), the fan behind the lip with its spinner, pylons;
  //      the main and nose gear
  {
    const E = emitter(), parts = []
    const prof = [[0.92, 0], [1.0, 0.12], [1.04, 0.5], [1.03, 1.6], [0.96, 2.8], [0.82, 3.6], [0.62, 4.1], [0.5, 4.3]].map(([r, x]) => new THREE.Vector2(r, -x))
    const inner = [[0.88, 0.05], [0.86, 0.5]].map(([r, x]) => new THREE.Vector2(r, -x))
    for (const s of [-1, 1]) {
      const zs = 5.7, le = wLE(zs), y = wY(zs) - 1.2, x0 = le + 2.1
      const T = M(x0, y, s * zs, 0, 0, -Math.PI / 2)
      const n = new THREE.LatheGeometry(prof, 40).applyMatrix4(T), ni = new THREE.LatheGeometry(inner, 40).applyMatrix4(T)
      const fan = new THREE.CircleGeometry(0.86, 40).rotateY(Math.PI / 2).translate(x0 - 0.5, y, s * zs), spin = new THREE.ConeGeometry(0.28, 0.5, 20).rotateZ(-Math.PI / 2).translate(x0 - 0.3, y, s * zs)
      const core = new THREE.ConeGeometry(0.45, 1.1, 24).rotateZ(Math.PI / 2).translate(x0 - 4.7, y, s * zs)
      parts.push([n, [0.7, 0.71, 0.72]], [ni, [0.3, 0.3, 0.32]], [fan, [0.04, 0.04, 0.045]], [spin, [0.15, 0.15, 0.16]], [core, [0.25, 0.22, 0.2]])
      E.box(M(x0 - 2.6, y + 1.0, s * zs), 3.8, 0.9, 0.32, [0.68, 0.69, 0.7]) // pylon
      // the main gear: strut, braces, two wheels
      const gx = -1.2, gz = s * 3.8; rod(E, V(gx, wY(3.8) - 0.1, gz), V(gx, 0.62, gz), 0.22, [0.5, 0.5, 0.52]), rod(E, V(gx + 0.1, 2.3, gz), V(gx + 0.1, 2.0, s * 1.6), 0.1, [0.45, 0.45, 0.47])
      for (const dz of [-0.45, 0.45]) parts.push([new THREE.CylinderGeometry(0.57, 0.57, 0.38, 24).rotateX(Math.PI / 2).translate(gx, 0.57, gz + dz), [0.03, 0.03, 0.03]], [new THREE.CylinderGeometry(0.3, 0.3, 0.4, 16).rotateX(Math.PI / 2).translate(gx, 0.57, gz + dz), [0.4, 0.4, 0.42]])
    }
    rod(E, V(13.2, YC - 1.7, 0), V(13.2, 0.38, 0), 0.14, [0.5, 0.5, 0.52]); for (const dz of [-0.25, 0.25]) parts.push([new THREE.CylinderGeometry(0.38, 0.38, 0.22, 20).rotateX(Math.PI / 2).translate(13.2, 0.38, dz), [0.03, 0.03, 0.03]])
    E.mesh(paintM())
    const pg = mergeG(parts.map(([g, c]) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).map((_, i) => c[i % 3]), 3)); return g }))
    const pm = new THREE.Mesh(pg, patch(paintM({ side: THREE.DoubleSide, roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.2 }), 'nac', '', 'float sn = smoothstep(.7, .92, vWN.y) * step(.65, mC.r); mC = mix(mC, vec3(.7, .72, .76), sn); snowy = sn;')); pm.castShadow = pm.receiveShadow = true, scene.add(pm)
  }

  // ---- the de-icing trucks: chassis, cab, the fluid tanks, the turret and the telescopic boom; at its end the enclosed
  //      basket, the operator in it, the nozzle; amber beacons; a work light on the basket. They drive along with the work
  const TRUCKS = []
  {
    const body = emitter(), Y_ = [0.62, 0.45, 0.06], D_ = [0.03, 0.03, 0.035], G_ = [0.02, 0.03, 0.04], W_ = [0.66, 0.67, 0.66], K_ = [0.08, 0.08, 0.085]
    body.box(M(0, 0.95, 0), 9.6, 0.35, 1.1, D_)
    // the cab, from its side profile: bumper, grille, the raked windscreen, the roof; glass all round; a light bar
    const PR = [[2.6, 0.75], [4.95, 0.75], [5.0, 1.75], [4.75, 2.05], [4.35, 3.05], [2.65, 3.1]], cz = 1.22
    for (let i = 0; i < PR.length; i++) { const j = (i + 1) % PR.length, [x0, y0] = PR[i], [x1, y1] = PR[j]; body.quad(V(x0, y0, -cz), V(x1, y1, -cz), V(x1, y1, cz), V(x0, y0, cz), Y_); for (const sd of [-1, 1]) body.tri(V(3.8, 1.9, sd * cz), V(x0, y0, sd * cz), V(x1, y1, sd * cz), Y_) }
    body.quad(V(4.73, 2.1, -1.12), V(4.37, 2.98, -1.1), V(4.37, 2.98, 1.1), V(4.73, 2.1, 1.12), G_)
    for (const sd of [-1, 1]) body.quad(V(2.8, 2.15, sd * 1.23), V(4.55, 2.15, sd * 1.23), V(4.3, 2.95, sd * 1.23), V(2.8, 2.95, sd * 1.23), G_), body.box(M(4.4, 2.4, sd * 1.4), 0.1, 0.35, 0.2, D_)
    body.box(M(5.02, 1.25, 0), 0.06, 0.6, 1.7, K_), body.box(M(5.08, 0.85, 0), 0.25, 0.3, 2.4, K_), body.box(M(3.6, 3.2, 0), 0.3, 0.15, 1.6, D_)
    // the tanks (glycol, water), a cylinder each; the walkway and ladder; hose reels; the turret
    for (const sd of [-1, 1]) { const tk = new THREE.CylinderGeometry(0.62, 0.62, 5.0, 20).rotateZ(Math.PI / 2).translate(-0.5, 1.85, sd * 0.62).toNonIndexed(), p = tk.attributes.position; for (let i = 0; i < p.count; i += 3) body.tri(V(p.getX(i), p.getY(i), p.getZ(i)), V(p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)), V(p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)), sd < 0 ? W_ : [0.6, 0.6, 0.58]) }
    for (const x of [-2.9, 1.9]) body.box(M(x, 1.85, 0), 0.12, 1.4, 2.5, Y_)
    body.box(M(-0.5, 2.6, 0), 5.0, 0.06, 1.0, [0.3, 0.3, 0.32]); for (let k = 0; k < 6; k++) body.box(M(2.15, 1.0 + k * 0.3, 1.05), 0.05, 0.04, 0.4, [0.4, 0.4, 0.42])
    body.box(M(-0.5, 1.05, 1.28), 4.4, 0.35, 0.06, Y_), body.box(M(-0.5, 1.05, -1.28), 4.4, 0.35, 0.06, Y_)
    for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) body.box(M(-2.3 + k * 1.2, 1.05, sd * 1.32), 0.12, 0.08, 0.02, [0.9, 0.45, 0.05])
    body.box(M(-3.9, 2.55, 0), 1.6, 1.0, 1.6, Y_), body.box(M(-3.9, 3.15, 0), 1.2, 0.3, 1.2, [0.3, 0.3, 0.32])
    for (const x of [3.9, -1.6, -2.9]) for (const sd of [-1, 1]) body.box(M(x, 0.55, sd * 1.05), 1.1, 1.1, 0.45, [0.025, 0.025, 0.025]), body.box(M(x, 0.55, sd * 1.29), 0.5, 0.5, 0.04, [0.35, 0.35, 0.36])
    const bodyG = body.geom(), bm = paintM({ roughness: 0.45 })
    // the basket: a glazed cab on a platform, its frame, the operator at the controls, the nozzle turret under its nose
    const basket = emitter(), F_ = [0.55, 0.4, 0.06]
    basket.box(M(0, -0.95, 0), 2.0, 0.12, 1.8, [0.2, 0.2, 0.22]), basket.box(M(0, 0.98, 0), 1.95, 0.12, 1.75, F_), basket.box(M(-0.35, 0, 0), 1.2, 1.9, 1.6, F_)
    for (const [x, z] of [[0.9, 0.8], [0.9, -0.8], [0.25, 0.8], [0.25, -0.8]]) basket.box(M(x, 0, z), 0.08, 1.9, 0.08, F_)
    basket.box(M(0.92, 0.25, 0), 0.03, 1.2, 1.55, G_), basket.box(M(0.58, 0.25, 0.81), 0.65, 1.2, 0.03, G_), basket.box(M(0.58, 0.25, -0.81), 0.65, 1.2, 0.03, G_), basket.box(M(0.95, -0.55, 0), 0.06, 0.6, 1.6, F_)
    basket.box(M(0.45, -0.3, 0), 0.45, 0.75, 0.45, [0.08, 0.1, 0.08]), basket.box(M(0.45, 0.3, 0), 0.25, 0.3, 0.24, [0.55, 0.42, 0.33]), basket.box(M(0.45, 0.48, 0), 0.3, 0.1, 0.3, [0.7, 0.5, 0.05])
    basket.box(M(0.75, -0.25, 0), 0.25, 0.4, 0.9, [0.05, 0.05, 0.06]) // the console
    basket.box(M(1.25, -1.05, 0), 0.6, 0.3, 0.4, [0.3, 0.3, 0.32]), basket.box(M(1.7, -1.1, 0), 0.6, 0.12, 0.12, [0.25, 0.25, 0.27]) // the nozzle turret
    const basketG = basket.geom()
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); scene.add(g)
      const tb = new THREE.Mesh(bodyG, bm); tb.castShadow = tb.receiveShadow = true, g.add(tb)
      const boom = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), paintM({ color: 0x8a8a84, vertexColors: false, roughness: 0.6, clearcoat: 0.3 })); boom.castShadow = true, scene.add(boom)
      const boom2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), paintM({ color: 0x7a7a74, vertexColors: false, roughness: 0.6, clearcoat: 0.3 })); boom2.castShadow = true, scene.add(boom2)
      const bk = new THREE.Mesh(basketG, bm); bk.castShadow = true, scene.add(bk)
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.25), new THREE.MeshBasicMaterial({ color: 0x1c5a34 })); glow.rotation.y = Math.PI / 2, glow.position.set(0.89, -0.05, 0), bk.add(glow)
      const work = new THREE.SpotLight(0xe8eeff, 0, 0, 0.42, 0.5, 2); scene.add(work, work.target)
      const bea = new THREE.PointLight(0xff8a1c, 0, 0, 2); scene.add(bea)
      const beaM = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff8020 })); scene.add(beaM)
      const wh = halo(0xeef2ff, 1.2, 0.8); scene.add(wh)
      TRUCKS.push({ s, g, boom, boom2, bk, work, bea, beaM, wh })
    }
  }

  // ---- the pad: wet concrete in slabs, a mirror where it's wettest, orange and green pooling round the aircraft, the
  //      yellow lead-in line and the stop bar; ploughed snow round its edges
  {
    const sh = {
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 amb, fogC; uniform float fogD, time; varying vec4 vUv; varying vec3 vW; ${NOISE} ${LIT} ${UGL}
        void main(){
          vec3 Vv = normalize(cameraPosition - vW); float F = .02 + .98 * pow(1. - max(Vv.y, 0.), 5.);
          vec2 p = vW.xz; float tt = mod(time, 60.);
          float slab = (1. - smoothstep(.0, .05, abs(fract(p.x / 7.5) - .5) * 7.5 - 3.68)) + (1. - smoothstep(.0, .05, abs(fract(p.y / 7.5) - .5) * 7.5 - 3.68));
          float wetM = smoothstep(.38, .62, fbm(p * .08) + .25 * fbm(p * .6)) ;
          float rad = length(p / vec2(22., 20.));
          float pool = smoothstep(1.2, .4, rad) * smoothstep(.35, .6, fbm(p * .15 + 3.));
          float orange = pool * smoothstep(3., 12., tt) * (1. - .7 * smoothstep(40., 56., tt)), green = pool * smoothstep(40., 56., tt) * smoothstep(.5, .7, fbm(p * .3));
          float wet = clamp(wetM * .6 + pool + .25, 0., 1.);
          float snowE = smoothstep(52., 60., max(abs(p.x) * .8, abs(p.y) + 8.) + (fbm(p * .2) - .5) * 8.);
          vec3 base = vec3(.16, .155, .15) * (.75 + .3 * vn(p * 3.) + .15 * fbm(p * .5)) * (1. - slab * .4);
          float lead = (1. - smoothstep(.12, .16, abs(p.y))) * step(p.x, 40.) * step(-40., p.x);
          float stop = (1. - smoothstep(.2, .25, abs(p.x - 22.))) * step(abs(p.y), 8.) * step(.5, fract(p.y * .6));
          base = mix(base, vec3(.6, .45, .05), max(lead, stop) * .8);
          base = mix(base, vec3(.62, .64, .7), snowE);
          float rip = fbm(p * 2.5 + vec2(0., tt * .2));
          vec2 d = (vec2(fbm(p * 3.), fbm(p * 3. + 7.)) - .5) * mix(.03, .006, wet) + (rip - .5) * .004;
          vec4 u = vUv; u.xy += d * u.w; vec3 r = vec3(0.);
          for (int k = 0; k < 4; k++) { vec2 o = (vec2(float(k - (k / 2) * 2), float(k / 2)) - .5) * mix(.012, .002, wet) * u.w; r += texture2DProj(tDiffuse, vec4(u.xy + o, u.zw)).rgb; } r *= .25;
          vec3 tint = mix(vec3(1.), vec3(1., .55, .2), orange * .8); tint = mix(tint, vec3(.45, 1., .4), green * .6);
          vec3 lit = amb + lightAt(vW + vec3(0., .05, 0.), vec3(0., 1., 0.), 0.) / 3.14159;
          vec3 col = base * lit * mix(1., .45, wet) * tint + r * (F * .85 + .04) * wet * (1. - snowE) * tint;
          float dist = length(cameraPosition - vW); col = mix(fogC, col, exp(-fogD * fogD * dist * dist));
          gl_FragColor = vec4(col, 1.); }`,
    }
    const pad = new Reflector(new THREE.PlaneGeometry(900, 900), { shader: sh, textureWidth: 1024, textureHeight: 1024, clipBias: 0.003, multisample: 0 })
    pad.rotation.x = -Math.PI / 2, scene.add(pad)
    Object.assign(pad.material.uniforms, LU, { amb: FU.amb, fogC: FU.fogC, fogD: FU.fogD, time: U.time })
    // ploughed snow banks round the pad
    const E = emitter(); seed(3)
    for (let k = 0; k < 160; k++) { const a = (k / 160) * TAU, rx = 62 + rr(-2, 2), rz = 52 + rr(-2, 2); E.box(M(Math.cos(a) * rx, 0.3, Math.sin(a) * rz, rr(-0.1, 0.1), -a + rr(-0.3, 0.3), rr(-0.1, 0.1)), rr(3, 5), rr(0.6, 1.4), rr(2, 3.5), [0.62, 0.64, 0.7]) }
    E.mesh(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.85 }))
  }

  // ---- the floodlight masts round the pad: a pole, a head of lamps
  const MASTS = [[40, 26, -34], [-36, 26, -36], [-38, 26, 34], [42, 26, 32]]
  {
    const E = emitter(), lamps = []
    for (const [x, h, z] of MASTS) {
      rod(E, V(x, 0, z), V(x, h, z), 0.5, [0.35, 0.35, 0.37], 0.5)
      const d = V(-x, 0, -z).normalize(), side = UP.clone().cross(d).normalize()
      E.box(basis(V(x, h + 0.4, z).addScaledVector(d, 0.6), side, UP, d), 3.6, 1.6, 0.4, [0.2, 0.2, 0.22])
      for (let i = 0; i < 6; i++) lamps.push(V(x, h + 0.0 + Math.floor(i / 3) * 0.8, z).addScaledVector(d, 0.82).addScaledVector(side, (i % 3) * 1.1 - 1.1))
    }
    E.mesh(paintM())
    const lg = mergeG(lamps.map(p => new THREE.PlaneGeometry(0.9, 0.6).lookAt(V(-p.x, 0, -p.z)).translate(p.x, p.y, p.z)))
    scene.add(new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: 0xfff4e0, side: THREE.DoubleSide })))
  }

  // ---- the field beyond: taxiway edges in blue, centrelines in green, the runway's white edges and its approach, the
  //      terminal with its lit glass and the stands, the tower; as points that glow
  const FIELD = []
  {
    const P = [], C = [], S = [], add = (x, y, z, c, s) => (P.push(x, y, z), C.push(...c), S.push(s))
    for (let x = -600; x < 600; x += 30) for (const z of [-118, -132]) add(x, 0.4, z, [0.1, 0.25, 1], 1.0) // taxiway edges
    for (let x = -600; x < 600; x += 15) add(x, 0.15, -125, [0.15, 1, 0.3], 0.8)
    for (let x = -1500; x < 1500; x += 60) for (const z of [-420, -465]) add(x, 0.4, z, [1, 0.95, 0.8], 1.6) // runway edges
    for (let x = -1500; x < 1500; x += 15) add(x, 0.2, -442, [1, 0.95, 0.85], 0.9)
    for (const z of [-62, 62]) for (let x = -60; x < 60; x += 12) add(x, 0.4, z, [0.1, 0.25, 1], 1.0) // pad edges
    for (let k = 0; k < 7; k++) add(-220 + k * 60, 12, 260, [1, 0.6, 0.3], 3) // apron floods by the terminal
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)), g.setAttribute('sz', new THREE.Float32BufferAttribute(S, 1))
    const m = new THREE.ShaderMaterial({ uniforms: { res: U.res, fogD: FU.fogD }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      vertexShader: `attribute float sz; uniform vec2 res; uniform float fogD; varying vec3 vC; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; float d = -mv.z; gl_PointSize = clamp(sz * res.y * .35 / d, 1.5, 40.); vC = color * (1.2 * exp(-fogD * fogD * d * d * .25)) ; }`,
      fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vC * (smoothstep(.5, .0, r) * .6 + smoothstep(.15, .0, r) * 2.), 1.); }` })
    scene.add(new THREE.Points(g, m))
    // the terminal: glass bands lit, stands with jet bridges; the tower
    const E = emitter()
    E.box(M(-80, 9, 290), 380, 18, 40, [0.2, 0.2, 0.21]), E.box(M(150, 22, 250), 10, 44, 10, [0.25, 0.25, 0.26]), E.box(M(150, 47, 250), 16, 6, 16, [0.15, 0.17, 0.16])
    for (let k = 0; k < 6; k++) E.box(M(-240 + k * 60, 4.5, 258, 0, 0.3), 3, 3, 26, [0.3, 0.3, 0.31])
    E.mesh(paintM({ roughness: 0.8 }))
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(380, 12), new THREE.ShaderMaterial({ fog: false, vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `${NOISE} varying vec2 vU; void main(){ vec2 c = vU * vec2(190., 4.); float w = step(.12, fract(c.x)) * step(.15, fract(c.y)); float on = step(.25, h21(floor(c))); gl_FragColor = vec4(vec3(1., .82, .55) * w * on * .5 * (.6 + .4 * h21(floor(c) + 3.)) * .35, 1.); }` }))
    gl.position.set(-80, 9, 269.9), gl.rotation.y = Math.PI, scene.add(gl)
    const tc = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 3, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x2a5048, side: THREE.DoubleSide, fog: false })); tc.position.set(150, 47.5, 250), scene.add(tc)
  }

  // ---- the lights. The floods first (two of them casting shadows), then the aircraft's own
  const LIGHTS = []
  for (const [k, [x, h, z]] of MASTS.entries()) {
    const l = new THREE.SpotLight(0xfff0dc, 0, 0, 0.42, 0.55, 2); l.position.set(x, h, z), l.target.position.set(0, 2, 0)
    if (k < 2) l.castShadow = true, l.shadow.mapSize.set(2048, 2048), (l.shadow.bias = -0.0003), (l.shadow.normalBias = 0.03), (l.shadow.camera.near = 10), (l.shadow.camera.far = 120)
    scene.add(l, l.target), LIGHTS.push(l)
  }
  const AC = { // the aircraft's lights: beacons, navigation, strobes, wing lights
    beaT: new THREE.PointLight(0xff2210, 0, 0, 2), beaB: new THREE.PointLight(0xff2210, 0, 0, 2), navL: new THREE.PointLight(0xff2010, 0, 0, 2), navR: new THREE.PointLight(0x30ff60, 0, 0, 2), navT: new THREE.PointLight(0xffffff, 0, 0, 2),
    stL: new THREE.PointLight(0xeef4ff, 0, 0, 2), stR: new THREE.PointLight(0xeef4ff, 0, 0, 2), wlL: new THREE.SpotLight(0xfff2e0, 0, 0, 0.3, 0.5, 2), wlR: new THREE.SpotLight(0xfff2e0, 0, 0, 0.3, 0.5, 2),
  }
  const tipL = wingPt(1, 0.2, -1).add(V(0.3, 0.1, -0.7)), tipR = wingPt(1, 0.2, 1).add(V(0.3, 0.1, 0.7))
  AC.beaT.position.set(-1, YC + R0 + 0.6, 0), AC.beaB.position.set(-3, YC - R0 - 0.6, 0), AC.navL.position.copy(tipL), AC.navR.position.copy(tipR), AC.navT.position.set(-19.7, yF(-19) + 0.1, 0)
  AC.stL.position.copy(tipL).add(V(-0.4, 0, 0)), AC.stR.position.copy(tipR).add(V(-0.4, 0, 0))
  AC.wlL.position.set(6.2, YC + 0.6, -1.95), AC.wlL.target.position.copy(wingPt(0.45, 0, -1)), AC.wlR.position.set(6.2, YC + 0.6, 1.95), AC.wlR.target.position.copy(wingPt(0.45, 0, 1))
  for (const l of Object.values(AC)) scene.add(l), l.target && scene.add(l.target)
  const ACH = {}; for (const [k, c, s] of [['beaT', 0xff3020, 1.4], ['beaB', 0xff3020, 1.4], ['navL', 0xff3020, 0.8], ['navR', 0x40ff70, 0.8], ['navT', 0xffffff, 0.7], ['stL', 0xffffff, 2.5], ['stR', 0xffffff, 2.5]]) { const h = halo(c, s, 0.9); h.position.copy(AC[k].position), scene.add(h), (ACH[k] = h) }
  // the aircraft out on the taxiway, its landing light on, rolling toward the runway
  const TAXI = new THREE.Group(); scene.add(TAXI)
  {
    const tl = new THREE.SpotLight(0xfff6ea, 0, 0, 0.18, 0.5, 2); tl.position.set(6, 2.5, 0), tl.target.position.set(60, 0, 0), TAXI.add(tl, tl.target), (TAXI.userData.l = tl)
    const E = emitter(); E.box(M(0, 3.5, 0), 36, 3.8, 3.8, [0.15, 0.15, 0.16]), E.box(M(-1, 2.4, 0), 6, 0.5, 34, [0.12, 0.12, 0.13]), E.box(M(-15, 7, 0), 5, 6, 0.4, [0.12, 0.12, 0.13]); E.mesh(paintM(), TAXI)
    const w = []; for (let k = 0; k < 40; k++) for (const s of [-1, 1]) w.push(new THREE.PlaneGeometry(0.22, 0.32).rotateY(s > 0 ? 0 : Math.PI).translate(-11 + k * 0.55, 4.0, s * 1.92))
    TAXI.add(new THREE.Mesh(mergeG(w), new THREE.MeshBasicMaterial({ color: 0xffc888 })))
    const lh = halo(0xfff2dd, 6, 1); lh.position.set(6.5, 2.5, 0), TAXI.add(lh)
  }
  const apron = new THREE.PointLight(0xffa860, 0, 0, 2); apron.position.set(-60, 14, 240), scene.add(apron)
  for (const T of TRUCKS) LIGHTS.push(T.work)
  for (const T of TRUCKS) LIGHTS.push(T.bea)
  LIGHTS.push(AC.beaT, AC.beaB, AC.navL, AC.navR, AC.navT, AC.stL, AC.stR, AC.wlL, AC.wlR, TAXI.userData.l, apron)
  if (DBG) console.log('lights', LIGHTS.length)

  // ---- the spray: droplets from each nozzle, aimed (the operator leads the stream so it lands where he wants it), each
  //      flying with drag and gravity, a streak for the shutter; orange while it's Type I, green for the Type IV
  const NOZ = `vec3 nozAt(float t, float s){ return basketAt(t, s) + vec3(-1.8, -.75, 0.); }
    vec3 hitAt(float t, float s){ return wingUp(uAt(t) + .015, vAt(t), s); }`
  {
    const n = 9000, sd = new Float32Array(n * 8), e = new Float32Array(n * 2); seed(51)
    for (let i = 0; i < n; i++) { const q = [rr(), rr(), rr(), i % 2 ? 1 : -1]; sd.set(q, i * 8), sd.set(q, i * 8 + 4), (e[i * 2 + 1] = 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)), g.setAttribute('sd', new THREE.BufferAttribute(sd, 4)), g.setAttribute('e', new THREE.BufferAttribute(e, 1))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...FU, ...LU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 sd; attribute float e; uniform float time, fogD; uniform vec3 amb; varying vec3 vC; ${LIT} ${WGL} ${UGL} ${BGL} ${NOZ}
        void main(){
          float life = .5, a = fract(sd.x + time / life) * life, b = mod(time - a, 60.), s = sd.w;
          float on = sprayAt(b); vec3 N = nozAt(b, s), H = hitAt(b, s) + (vec3(sd.y, 0., sd.z) - .5) * vec3(1.6, 0., 1.1);
          float T = .3 + .12 * sd.y; vec3 gv = vec3(0., -9.81, 0.), v0 = (H - N) / T - .5 * gv * T;
          float fan = fract(sd.x * 13.7); v0 += (vec3(sd.z, sd.y, fract(sd.x * 7.)) - .5) * length(v0) * (.08 + .22 * fan * fan);
          float tau = 1.6; vec3 vT = gv * tau + vec3(1.5, 0., .4);
          float aa = max(a - e * .02, 0.); vec3 p = N + vT * aa + (v0 - vT) * tau * (1. - exp(-aa / tau));
          float alive = step(a, T * 1.04) * step(.5, on);
          vec3 vc = normalize(cameraPosition - p);
          vec3 col = on > 1.5 ? vec3(.45, 1., .4) : vec3(1., .62, .25);
          vC = col * (scatterAt(p, vc, 1.5) * .0025 + amb * 1.5) * alive * (1. - e * .6);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
    })
    const sp = new THREE.LineSegments(g, m); sp.frustumCulled = false, scene.add(sp)
  }
  // ---- the curtain off the trailing edge: drops let go wherever the fluid has just passed, fewer as it drains
  {
    const n = 5000, sd = new Float32Array(n * 8), e = new Float32Array(n * 2); seed(52)
    for (let i = 0; i < n; i++) { const q = [rr(), rr(), rr(), i % 2 ? 1 : -1]; sd.set(q, i * 8), sd.set(q, i * 8 + 4), (e[i * 2 + 1] = 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)), g.setAttribute('sd', new THREE.BufferAttribute(sd, 4)), g.setAttribute('e', new THREE.BufferAttribute(e, 1))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...FU, ...LU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 sd; attribute float e; uniform float time; uniform vec3 amb; varying vec3 vC; ${LIT} ${WGL} ${UGL}
        void main(){
          float u = .05 + sd.x * .93, s = sd.w, tt = mod(time, 60.);
          float fall = .7, a = fract(sd.y + time / fall) * fall, b = tt - a;
          float c1 = tc1(u), c2 = tc2(u), w1 = step(c1, b) * exp(-max(b - c1, 0.) / 9.), w2 = step(c2, b) * exp(-max(b - c2, 0.) / 6.) * step(b, 58.);
          float w = max(w1, w2), green = step(w1, w2);
          vec3 te = wingUp(u, 1., s); te.y -= .03;
          float aa = max(a - e * .025, 0.); vec3 p = te + vec3(-.4 * aa + (sd.z - .5) * .1, -4.9 * aa * aa, (sd.z - .5) * .3);
          float alive = step(sd.z, w * 1.2) * step(.2, p.y);
          vec3 col = green > .5 ? vec3(.45, 1., .4) : vec3(1., .62, .25);
          vC = col * (scatterAt(p, normalize(cameraPosition - p), 1.2) * .03 + amb * 4.) * alive * (1. - e * .5);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
    })
    const dr = new THREE.LineSegments(g, m); dr.frustumCulled = false, scene.add(dr)
  }
  // ---- the steam: hot fluid boiling off where the stream lands, rising, spreading, drifting downwind; soft puffs lit by
  //      whatever light is near, bright where the floods are behind them
  {
    const n = 2600, sd = new Float32Array(n * 4); seed(53)
    for (let i = 0; i < n; i++) sd.set([rr(), rr(), rr(), i % 2 ? 1 : -1], i * 4)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('sd', new THREE.BufferAttribute(sd, 4))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...FU, ...LU }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 sd; uniform float time; uniform vec2 res; uniform vec3 amb; varying vec3 vC; varying float vA; varying vec2 vS; ${LIT} ${WGL} ${UGL}
        void main(){
          float life = 5., a = fract(sd.x + time / life) * life, b = mod(time - a, 60.), s = sd.w;
          float on = step(.5, sprayAt(b)) * (sprayAt(b) > 1.5 ? .35 : 1.);
          vec3 H = wingUp(uAt(b) + .015, .5 + .44 * sin(b * 6.2831853 / 3.), s) + (vec3(sd.y, 0., sd.z) - .5) * vec3(1.5, 0., 1.);
          vec3 p = H + vec3(1.2, 0., .45) * a + vec3(0., 1., 0.) * (1.6 * (1. - exp(-a / 1.5))) + (vec3(sd.z, .3, sd.y) - .5) * a * .8;
          vec3 vc = normalize(cameraPosition - p);
          vC = scatterAt(p, vc, 3.) * .06 + amb * 3.;
          vA = on * smoothstep(0., .4, a) * (1. - smoothstep(life * .5, life, a)) * .3; vS = sd.yz;
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          gl_PointSize = min((.5 + a * .7) * res.y * .9 / -mv.z, res.y * .22); vA *= smoothstep(2.5, 7., -mv.z);
        }`,
      fragmentShader: `uniform float time; varying vec3 vC; varying float vA; varying vec2 vS; ${NOISE}
        void main(){ vec2 q = gl_PointCoord - .5; float r = length(q); if (r > .5) discard; float n = fbm(q * 3. + vS * 20. + time * .1); float a = vA * smoothstep(.5, .15, r) * smoothstep(.35, .75, n + .2 - r * .5); gl_FragColor = vec4(vC, a); }`,
    })
    const st = new THREE.Points(g, m); st.frustumCulled = false, scene.add(st)
  }
  // ---- the snow, falling hard
  snow(scene, { n: 14000, box: [-30, 30, 0, 24, -30, 30], size: 0.05, falls: 5, wind: 1.6, color: 0x5a5c62, alpha: 0.5, follow: true })
  snow(scene, { n: 5000, box: [-8, 8, 0, 14, -8, 8], size: 0.03, falls: 6, wind: 1.2, color: 0x6a6c72, alpha: 0.6, follow: true, seed: 7 })

  // ---- the sky: low cloud, lit from below by the airport
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2000, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { time: U.time },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float time; varying vec3 vD; ${NOISE} void main(){ vec3 d = normalize(vD); float h = max(d.y, 0.); float c = fbm(d.xz / (d.y + .12) * .8 + time * .01); vec3 col = mix(vec3(.07, .05, .035), vec3(.018, .017, .02), smoothstep(0., .4, h)) * (.7 + .6 * c); gl_FragColor = vec4(col * smoothstep(-.3, .02, d.y), 1.); }` }))
  dome.renderOrder = -10, scene.add(dome)

  // ---- per frame
  const ms = new THREE.Vector2(), CAMO = Q.get('cam')?.split(',').map(Number), pos = V(), look = V()
  return t => {
    const tt = ((t % LOOP) + LOOP) % LOOP
    MASTS.forEach((_, k) => (LIGHTS[k].intensity = 800))
    // the trucks: the basket where the work is, the truck under it, the boom between
    for (const T of TRUCKS) {
      const B = basketAt(tt, T.s), tr = V(B.x + 5.5, 0, B.z + T.s * 3.4), piv = tr.clone().add(V(-3.9, 3.0, 0))
      T.g.position.copy(tr)
      const d = B.clone().sub(piv), L = d.length(), mid = piv.clone().addScaledVector(d, 0.5), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d.clone().normalize())
      T.boom.position.copy(piv).addScaledVector(d, 0.3), T.boom.quaternion.copy(q), T.boom.scale.set(0.55, 0.55, L * 0.6)
      T.boom2.position.copy(piv).addScaledVector(d, 0.75), T.boom2.quaternion.copy(q), T.boom2.scale.set(0.42, 0.42, L * 0.52)
      T.bk.position.copy(B), T.bk.rotation.y = Math.PI
      const H = wingPt(uAt(tt) + 0.015, vAt(tt), T.s); T.work.position.copy(B).add(V(-0.5, 1.1, 0)), T.work.target.position.copy(H), (T.work.intensity = 30)
      T.wh.position.copy(T.work.position)
      const bp = tr.clone().add(V(3.7, 3.15, 0)); T.bea.position.copy(bp), T.beaM.position.copy(bp); const bf = Math.pow(Math.max(0, Math.sin(tt * TAU * 1.5 + T.s)), 8); T.bea.intensity = 6 * bf, T.beaM.material.color.setRGB(1, 0.5, 0.1).multiplyScalar(0.3 + 3 * bf)
      HIT[T.s > 0 ? 'hitR' : 'hitL'].value.copy(H)
    }
    // the aircraft: beacons (one red flash a second, top and bottom alternating), steady navigation lights, strobes
    // (a double flash every 1.2 s), the wing lights on for the inspection
    const bc = ph => Math.pow(Math.max(0, Math.cos(TAU * (tt + ph))), 30)
    AC.beaT.intensity = 14 * bc(0), (AC.beaB.intensity = 14 * bc(0.5)), (ACH.beaT.material.opacity = bc(0)), (ACH.beaB.material.opacity = bc(0.5))
    AC.navL.intensity = AC.navR.intensity = 1.2, (AC.navT.intensity = 1)
    const sf = ((tt % 1.2) / 1.2) * 1.2, strobe = sf < 0.04 || (sf > 0.12 && sf < 0.16) ? 1 : 0
    AC.stL.intensity = AC.stR.intensity = 60 * strobe, (ACH.stL.material.opacity = ACH.stR.material.opacity = strobe)
    AC.wlL.intensity = AC.wlR.intensity = 25
    TAXI.position.set(320 - (tt / LOOP) * 640, 0, -125), (TAXI.userData.l.intensity = 8000), (apron.intensity = 9000)
    LIGHTS.forEach((l, k) => { const p = l.getWorldPosition(V()); LP[k].set(p.x, p.y, p.z, l.intensity); LC[k].copy(l.color); if (l.isSpotLight) { const d = l.target.getWorldPosition(V()).sub(p).normalize(); LD[k].set(d.x, d.y, d.z, Math.cos(l.angle)) } else LD[k].set(0, -1, 0, -2) })
    // the camera
    const S = SHOTS.find(s => tt >= s.t[0] && tt < s.t[1]) || SHOTS[0], u = smooth((tt - S.t[0]) / (S.t[1] - S.t[0]))
    pos.set(...S.p[0]).lerp(V(...S.p[1]), u), look.set(...S.l[0]).lerp(V(...S.l[1]), u)
    if (pointer.active && !REC) ms.lerp(pointer, 0.05)
    if (CAMO) pos.set(CAMO[0], CAMO[1], CAMO[2]), look.set(CAMO[3], CAMO[4], CAMO[5])
    camera.position.copy(pos), camera.lookAt(look)
    const dd = pos.distanceTo(look), Rr = V().setFromMatrixColumn(camera.matrix, 0)
    camera.position.addScaledVector(Rr, ms.x * dd * 0.05).add(V(0, ms.y * dd * 0.03, 0)), camera.lookAt(look)
    camera.fov = CAMO?.[6] || S.fov, camera.updateProjectionMatrix()
    dome.position.copy(camera.position)
  }
}, { loop: LOOP, eye: [30, 3, -25], fog: 0.011, bloom: 0.7, parallax: 0, poster: 0.42 })
