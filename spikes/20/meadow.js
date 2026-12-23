// the meadow every day-20 spike stands on: a square of cut turf (2.4 m, a thin edge of soil showing its layers) seen from 46°
// above against a softly blurred olive ground; 92,000 tapered blades, instanced, their roots anchored and the rest bent in
// the vertex shader as an arc of constant curvature (so a blade keeps its length however far it bends); two wooden posts
// with a line between them, two ivory linen cloths and a vermilion wool scarf pegged to it by their top corners.
// One wind field drives all of it: a breeze (periodic in the loop, gusts travelling down it) plus a disturbance field that
// mouse and touch strokes write into, carried downwind and dying away; the grass samples it as a texture, the cloth reads
// the same numbers on the CPU. The cloth is Verlet (structural, shear and bend constraints) with a per-triangle pressure
// force from the wind relative to the cloth, so it billows, flaps and settles; grab it and pull, let go and it flies.
// Light comes in arrays: each spike fills LP (xyz, intensity) and LC (colour) with its twenty lights, and everything here —
// grass, cloth, soil, posts — is lit by them in its shader, the cloth translucent to the ones behind it (warm backlight),
// thinner in its weave than in its doubled hems. One shadow-casting key (each spike's) throws the cloth's moving shadows.
import { THREE, U, TAU, REC } from '../../lib/stage.js'
import { V, rr, seed, hash, clamp, lerp, smooth, fbm2 } from './kit.js'

export const NL = 20
export const HALF = 1.2, SOIL = 0.085 // turf half-size and depth (m)
export const POSTX = 1.02, POSTZ = -0.34, POSTH = 1.46, LINEY = 1.38

// ---------------------------------------------------------------- shared GLSL: noise, and the array lights
export const NOISE = `
  float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float h1(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
  float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h1(i), h1(i + vec3(1, 0, 0)), f.x), mix(h1(i + vec3(0, 1, 0)), h1(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h1(i + vec3(0, 0, 1)), h1(i + vec3(1, 0, 1)), f.x), mix(h1(i + vec3(0, 1, 1)), h1(i + 1.), f.x), f.y), f.z); }
  float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = mat2(.8, -.6, .6, .8) * p * 2.03 + 7.; a *= .5; } return s / .9375; }
  float fb(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.; a *= .5; } return s / .9375; }
`
export const LP = Array.from({ length: NL }, () => new THREE.Vector4(0, -10, 0, 0))
export const LC = Array.from({ length: NL }, () => new THREE.Color(0, 0, 0))
// how much of the twenty lights' sideways light gets out (1: bare flames; less: lights in bags, only up through the top)
export const SHIELD = { value: 1 }
export const KEY = { KP: { value: V(0, 5, -5) }, KC: { value: new THREE.Color(0, 0, 0) } } // the shadow key, for translucency

// lit(material, { trans, spec, frag, vert, key }): a standard/physical material lit as well by the twenty array lights (wrapped
// diffuse, a soft specular, and light through it from behind as `lTrans`, which a material's own code may change per pixel)
export const lit = (m, o = {}) => {
  const u = { LP: { value: LP }, LC: { value: LC }, uTrans: { value: o.trans ?? 0 }, uSpec: { value: new THREE.Vector2(...(o.spec ?? [24, 0.15])) }, uWrap: { value: o.wrap ?? 0.2 }, uShield: o.noShield ? { value: 1 } : SHIELD, ...KEY, uT: U.time, ...(o.uniforms || {}) }
  m.userData.u = u
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u)
    s.vertexShader = `varying vec3 vWP, vWN; ${o.vhead || ''}\n` + s.vertexShader
    if (o.vert) s.vertexShader = o.vert(s.vertexShader)
    s.vertexShader = s.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      { mat4 mm = modelMatrix;
        #ifdef USE_INSTANCING
          mm = modelMatrix * instanceMatrix;
        #endif
        vWP = (mm * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(mm) * objectNormal); }`)
    s.fragmentShader = `#define NL ${NL}
      varying vec3 vWP, vWN; uniform vec4 LP[NL]; uniform vec3 LC[NL]; uniform vec3 KP, KC; uniform float uTrans, uWrap, uT, uShield; uniform vec2 uSpec;
      ${NOISE} ${o.fhead || ''}\n` + s.fragmentShader
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n float lTrans = uTrans; vec3 lTint = vec3(1.); float lSpec = uSpec.y;')
    if (o.frag) s.fragmentShader = o.frag(s.fragmentShader)
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      { vec3 wn = normalize(vWN) * (gl_FrontFacing ? 1. : -1.), Vd = normalize(cameraPosition - vWP), acc = vec3(0.), sp = vec3(0.);
        for (int i = 0; i < NL; i++) {
          vec3 L = LP[i].xyz - vWP; float d2 = dot(L, L) + 1e-4; L *= inversesqrt(d2);
          float att = LP[i].w / (d2 + .006) * mix(uShield, 1., smoothstep(.35, .8, -L.y)), nd = dot(wn, L);
          acc += LC[i] * att * (max((nd + uWrap) / (1. + uWrap), 0.) + lTrans * max(-nd, 0.) * lTint);
          sp += LC[i] * att * pow(max(dot(wn, normalize(L + Vd)), 0.), uSpec.x) * step(0., nd);
        }
        vec3 KL = normalize(KP - vWP); acc += KC * lTrans * max(-dot(wn, KL), 0.) * lTint * .35;
        outgoingLight += acc * diffuseColor.rgb * .3183 + sp * lSpec;
      }
      #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => 'lit20' + (o.key || '')
  return m
}

// ---------------------------------------------------------------- the wind field
const WN = 48, WD = 4.8, WH = WD / WN
const PX = new Float32Array(WN * WN), PZ = new Float32Array(WN * WN), TX = new Float32Array(WN * WN), TZ = new Float32Array(WN * WN)
export const WX = new Float32Array(WN * WN), WZ = new Float32Array(WN * WN)
const WT = new Uint16Array(WN * WN * 4)
export const windTex = new THREE.DataTexture(WT, WN, WN, THREE.RGBAFormat, THREE.HalfFloatType)
windTex.magFilter = windTex.minFilter = THREE.LinearFilter, (windTex.wrapS = windTex.wrapT = THREE.ClampToEdgeWrapping)
const bil = (A, x, z) => {
  const fx = clamp((x + WD / 2) / WH - 0.5, 0, WN - 1.001), fz = clamp((z + WD / 2) / WH - 0.5, 0, WN - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * WN + i
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + WN] * (1 - u) + A[k + WN + 1] * u) * v
}
export const wind = (x, z, out = [0, 0]) => ((out[0] = bil(WX, x, z)), (out[1] = bil(WZ, x, z)), out)

// ---------------------------------------------------------------- particles (the line, the cloth, anything a spike hangs)
const MAXP = 3000
export const P = new Float32Array(MAXP * 3), PP = new Float32Array(MAXP * 3), IM = new Float32Array(MAXP), FA = new Float32Array(MAXP * 3)
export const CON = [] // [i, j, rest, stiffness]
export const SPH = [] // [particle, radius]: things the cloth can't pass through (a spike's bulbs, say)
export const DRAG = [] // [particle, area m²]: things the wind pushes (a spike's bulbs, say)
let NP = 0
export const particle = (x, y, z, im = 1) => { const i = NP++; P.set([x, y, z], i * 3), PP.set([x, y, z], i * 3), (IM[i] = im); return i }
const dist = (i, j) => Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2])
export const link = (i, j, k = 1, rest) => CON.push([i, j, rest ?? dist(i, j), k])
export const ppos = (i, v = new THREE.Vector3()) => v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])

// a hanging chain from a to b (both ends pinned if asked), length = span × slack
export const chain = (a, b, n, slack = 1.01, im = 1, pin = true) => {
  const ids = [], L = a.distanceTo(b) * slack, sag = Math.sqrt(Math.max(0, L * L - a.distanceToSquared(b))) * 0.6
  for (let k = 0; k < n; k++) { const s = k / (n - 1), p = a.clone().lerp(b, s); p.y -= sag * 4 * s * (1 - s); ids.push(particle(p.x, p.y, p.z, pin && (k === 0 || k === n - 1) ? 0 : im)) }
  for (let k = 0; k < n - 1; k++) link(ids[k], ids[k + 1], 1, L / (n - 1))
  for (let k = 0; k < n - 2; k++) link(ids[k], ids[k + 2], 0.05, (2 * L) / (n - 1))
  return ids
}
export const CLOTHS = []
// a cloth of w × h metres, nx × ny particles, hung in the plane facing +z with its top edge from `tl`; `pins` maps grid
// corners to existing particles (the line), so it hangs from them
const cloth = (tl, w, h, nx, ny, gsm, pins = {}) => {
  const ids = [], m = (gsm * w * h) / (nx * ny), im = 1 / m
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const key = `${i},${j}`
    ids.push(key in pins ? pins[key] : particle(tl.x + (i / (nx - 1)) * w, tl.y - (j / (ny - 1)) * h, tl.z + 0.002 * Math.sin(i * 1.3 + j), im))
  }
  const at = (i, j) => ids[j * nx + i], dx = w / (nx - 1), dy = h / (ny - 1)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (i < nx - 1) link(at(i, j), at(i + 1, j), 1, dx)
    if (j < ny - 1) link(at(i, j), at(i, j + 1), 1, dy)
    if (i < nx - 1 && j < ny - 1) link(at(i, j), at(i + 1, j + 1), 0.7, Math.hypot(dx, dy)), link(at(i + 1, j), at(i, j + 1), 0.7, Math.hypot(dx, dy))
    if (i < nx - 2) link(at(i, j), at(i + 2, j), 0.12, 2 * dx)
    if (j < ny - 2) link(at(i, j), at(i, j + 2), 0.12, 2 * dy)
  }
  const tris = []
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) tris.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1))
  const c = { ids, at, nx, ny, w, h, tris, m }
  CLOTHS.push(c); return c
}

// ---------------------------------------------------------------- tubes (the line, the fringe, a spike's wires), rebuilt from points each frame
export const tubes = (strands, n, r, seg, mat) => {
  const S = strands, nv = S * n * seg, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = []
  for (let s = 0; s < S; s++) for (let k = 0; k < n - 1; k++) for (let q = 0; q < seg; q++) {
    const a = (s * n + k) * seg + q, b = (s * n + k) * seg + ((q + 1) % seg), c = a + seg, d = b + seg
    idx.push(a, c, b, b, c, d)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)), g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)), g.setIndex(idx)
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false
  const t = V(), nrm = V(), bin = V(), up = V(0, 1, 0), tmp = V()
  mesh.set = (pts, rad = () => r) => { // pts: array (strands) of arrays of Vector3
    for (let s = 0; s < S; s++) {
      const L = pts[s]; nrm.set(0, 0, 0)
      for (let k = 0; k < n; k++) {
        t.subVectors(L[Math.min(n - 1, k + 1)], L[Math.max(0, k - 1)]).normalize()
        if (k === 0) nrm.copy(Math.abs(t.y) > 0.9 ? tmp.set(1, 0, 0) : up).cross(t).normalize()
        else nrm.sub(tmp.copy(t).multiplyScalar(nrm.dot(t))).normalize()
        bin.crossVectors(t, nrm)
        const rr_ = rad(s, k / (n - 1))
        for (let q = 0; q < seg; q++) {
          const a = (q / seg) * TAU, cx = Math.cos(a), sy = Math.sin(a), o = ((s * n + k) * seg + q) * 3
          const ex = nrm.x * cx + bin.x * sy, ey = nrm.y * cx + bin.y * sy, ez = nrm.z * cx + bin.z * sy
          pos[o] = L[k].x + ex * rr_, pos[o + 1] = L[k].y + ey * rr_, pos[o + 2] = L[k].z + ez * rr_
          nor[o] = ex, nor[o + 1] = ey, nor[o + 2] = ez
        }
      }
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true
  }
  return mesh
}

// ================================================================ the meadow
// o: { exclude(x,z), frost (0..1), snowOn (0..1: snow lying on the turf), breeze (m/s), dir (radians, the way it blows),
//      ground: [near, far] olive colours, bokeh: colour, key: { pos, color, intensity }, hemi: [sky, ground, k],
//      gusts: [[t, x0,z0, x1,z1, dur, speed]], pulls: [[t0, t1, cloth, i, j, [dx,dy,dz]]], scarfGsm }
export const meadow = ({ scene, camera, renderer }, o = {}) => {
  const LOOP = o.loop ?? 60, exclude = o.exclude || (() => false)
  scene.children.slice().forEach(c => c.isLight && scene.remove(c))
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFShadowMap)
  renderer.domElement.style.touchAction = 'none'
  scene.environmentIntensity = o.env ?? 0.06
  const G0 = new THREE.Color(o.ground?.[0] ?? 0x20230f), G1 = new THREE.Color(o.ground?.[1] ?? 0x0c0e07)
  scene.background = G1.clone(), scene.fog.color.copy(G1), (scene.fog.density = 0.02)
  camera.near = 0.05, (camera.far = 60), (camera.fov = 30)

  // the key: the one light that throws shadows (the cloth's, moving across the grass)
  const K = o.key || {}
  const key = new THREE.SpotLight(K.color ?? 0xbfc4ff, K.intensity ?? 30, 12, K.angle ?? 0.6, 0.6, 1.2)
  key.position.copy(K.pos ?? V(-1.4, 3.2, -3.4)), key.target.position.set(0, 0.2, 0.3)
  key.castShadow = true, key.shadow.mapSize.set(2048, 2048), (key.shadow.bias = -0.0004), (key.shadow.normalBias = 0.01), (key.shadow.camera.near = 1), (key.shadow.camera.far = 10)
  scene.add(key, key.target)
  KEY.KP.value.copy(key.position), KEY.KC.value.copy(key.color).multiplyScalar(key.intensity * 0.02)
  const H = o.hemi ?? [0x3a3f66, 0x1a1c0c, 0.35]
  const hemi = new THREE.HemisphereLight(H[0], H[1], H[2]); scene.add(hemi)

  // ------------------------------------------------ the blurred ground beyond the turf (screen-space; no horizon in the frame)
  const back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { uShield: SHIELD, G0: { value: G0 }, G1: { value: G1 }, BK: { value: new THREE.Color(o.bokeh ?? 0xb8c27a) }, LP: { value: LP }, LC: { value: LC }, res: U.res, t: U.time, haze: U.haze, frost: { value: o.frost ?? 0 }, snowOn: { value: o.snowOn ?? 0 } },
    vertexShader: `varying vec3 vRay; varying vec2 vUv; void main(){ vUv = uv; vRay = (inverse(viewMatrix) * vec4((inverse(projectionMatrix) * vec4(position.xy, 1., 1.)).xyz, 0.)).xyz; gl_Position = vec4(position.xy, 1., 1.); }`,
    fragmentShader: `#define NL ${NL}
      uniform float uShield; uniform vec3 G0, G1, BK, haze; uniform vec4 LP[NL]; uniform vec3 LC[NL]; uniform vec2 res; uniform float t, frost, snowOn; varying vec3 vRay; varying vec2 vUv;
      ${NOISE}
      void main(){
        vec3 rd = normalize(vRay); float k = (-0.11 - cameraPosition.y) / min(rd.y, -1e-3); vec3 p = cameraPosition + rd * k;
        float r = length(p.xz), sq = max(abs(p.x), abs(p.z));
        // the far grass, out of focus: broad soft patches, darker away from the light
        float n = fb(p.xz * .55 + 3.), n2 = fb(p.xz * 1.6 - 9.);
        vec3 c = mix(G1, G0, smoothstep(5.5, 1.2, r)) * (.7 + .5 * n + .2 * n2);
        c = mix(c, c * vec3(1.05, 1.1, 1.25) + vec3(.03, .035, .045), frost * .35 + snowOn * .9 * (.6 + .4 * n2));
        // the turf's own shadow at its foot, and the pools of the twenty lights on the ground round it (blurred)
        c *= mix(.35, 1., smoothstep(HALF0, HALF0 + .35, sq));
        vec3 acc = vec3(0.);
        for (int i = 0; i < NL; i++) { vec3 L = LP[i].xyz - p; acc += LC[i] * LP[i].w * L.y / pow(dot(L, L) + .25, 1.5) * uShield; }
        c += acc * (G0 * 1.6 + .02 + snowOn * .25);
        // bokeh: discs of the frost glinting out of focus, a few large and soft, turning on and off as the eye drifts
        vec2 q = gl_FragCoord.xy / res.y * 9.; vec3 bk = vec3(0.);
        for (int l = 0; l < 2; l++) {
          vec2 g = q * (l == 0 ? 1. : .55) + float(l) * 17.3, id = floor(g), f = fract(g) - .5;
          float hh = h1(id + float(l) * 3.1), rad = mix(.22, .42, h1(id + 9.1));
          vec2 o = (vec2(h1(id + 1.7), h1(id + 4.3)) - .5) * (1. - 2. * rad);
          float d = length(f - o), on = step(.72, hh) * (.5 + .5 * sin(t * (.4 + hh) + hh * 40.));
          bk += BK * on * (smoothstep(rad, rad - .05, d) * (.35 + .65 * smoothstep(rad * .5, rad, d))) * (l == 0 ? .05 : .035);
        }
        c += bk * smoothstep(HALF0 + .1, HALF0 + 1.2, sq) * (.4 + n);
        c = mix(c, haze * .05 + G1 * .6, smoothstep(5., 9., r) * .6);
        gl_FragColor = vec4(c, 1.);
      }`.replace(/HALF0/g, HALF.toFixed(3)),
    depthTest: false, depthWrite: false,
  }))
  back.frustumCulled = false, (back.renderOrder = -100), scene.add(back)

  // ------------------------------------------------ the turf: soil edge, thatch top
  {
    const n = 96, ny = 7, pos = [], uv = [], idx = []
    // four cut faces, each a strip, its cut a little ragged (spade cuts, crumbs), the top edge a fringe of thatch
    for (let f = 0; f < 4; f++) {
      const b = pos.length / 3
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= n; i++) {
        const s = (i / n) * 2 - 1, y = -SOIL * (j / ny), a = (f * Math.PI) / 2
        const jag = 0.006 * (fbm2(s * 9 + f * 7, y * 40) - 0.5) + 0.004 * (hash(i * 13 + j * 7 + f * 101) - 0.5) * (j > 0 && j < ny ? 1 : 0)
        const out = HALF + jag + (j === ny ? -0.008 : 0), along = s * HALF
        const x = Math.cos(a) * out - Math.sin(a) * along, z = Math.sin(a) * out + Math.cos(a) * along
        pos.push(x, y, z), uv.push(s * HALF + f * 3, y)
      }
      for (let j = 0; j < ny; j++) for (let i = 0; i < n; i++) { const a = b + j * (n + 1) + i, c = a + n + 1; idx.push(a, a + 1, c, a + 1, c + 1, c) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)), g.setIndex(idx), g.computeVertexNormals()
    const soil = new THREE.Mesh(g, lit(new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.95 }), {
      key: 'soil', uniforms: { frost: { value: o.frost ?? 0 } }, fhead: 'uniform float frost;',
      frag: s => s.replace('#include <color_fragment>', `#include <color_fragment>
        { float y = -vWP.y / ${SOIL.toFixed(3)}; vec2 q = vec2(vWP.x + vWP.z, vWP.y) * vec2(1., 1.);
          float n = fb(vec2(q.x * 30., y * 6.)), st = vn(vec2(q.x * 140., y * 28.)), fib = vn(vec2(q.x * 260., y * 4.));
          vec3 thatch = mix(vec3(.10, .085, .045), vec3(.2, .17, .09), fib), loam = mix(vec3(.075, .05, .035), vec3(.15, .11, .07), n);
          vec3 c = mix(thatch, loam, smoothstep(.12, .3, y + (n - .5) * .15));
          c = mix(c, vec3(.3, .26, .21), smoothstep(.9, .95, st) * smoothstep(.25, .4, y));                 // stones
          c *= 1. - .5 * smoothstep(.55, .6, vn(vec2(q.x * 90., y * 3.))) * smoothstep(.75, .78, fract(q.x * 21. + n * 3.)); // roots
          c *= mix(1., .55, smoothstep(.7, 1., y));
          c = mix(c, vec3(.55, .6, .7), frost * .45 * smoothstep(.55, .9, vn(vec3(vWP * 220.))));
          diffuseColor.rgb = c; }`),
    }))
    soil.receiveShadow = true, scene.add(soil)
    const top = new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF, 2 * HALF).rotateX(-Math.PI / 2), lit(new THREE.MeshStandardMaterial({ color: 0x1c1a0c, roughness: 1 }), {
      key: 'thatch', uniforms: { frost: { value: o.frost ?? 0 }, snowOn: { value: o.snowOn ?? 0 } }, fhead: 'uniform float frost, snowOn;',
      frag: s => s.replace('#include <color_fragment>', `#include <color_fragment>
        { float n = fb(vWP.xz * 18.), f = vn(vWP.xz * 160.);
          diffuseColor.rgb = mix(vec3(.05, .045, .02), vec3(.13, .12, .05), n * .7 + f * .3);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.6, .65, .75), frost * .3 * f + snowOn * smoothstep(.35, .6, n)); }`),
    }))
    top.receiveShadow = true, scene.add(top)
    const bot = new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF, 2 * HALF).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050403 }))
    bot.position.y = -SOIL, scene.add(bot)
  }

  // ------------------------------------------------ the posts and the line
  const wood = lit(new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.85 }), {
    key: 'wood', uniforms: { frost: { value: o.frost ?? 0 } }, fhead: 'uniform float frost;',
    frag: s => s.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 p = vWP; float g = fb(vec2((p.x + p.z) * 60., p.y * 3.)), ring = fract(g * 7. + (p.x - p.z) * 20.);
        vec3 c = mix(vec3(.16, .11, .07), vec3(.34, .25, .16), smoothstep(.2, .8, ring) * .6 + g * .4);
        c *= .75 + .25 * vn(vec2((p.x + p.z) * 400., p.y * 8.));
        c = mix(c, vec3(.7, .74, .82), frost * .35 * smoothstep(.6, .9, vn(p * 300.)));
        diffuseColor.rgb = c; }`),
  })
  const POSTS = [V(-POSTX, 0, POSTZ), V(POSTX, 0, POSTZ)], EYES = []
  for (const [k, b] of POSTS.entries()) {
    const lean = (k ? -1 : 1) * 0.02, post = new THREE.Group()
    post.position.copy(b), (post.rotation.z = lean), (post.rotation.y = k ? 0.08 : -0.05)
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.07, POSTH + SOIL, 0.07), wood); sh.position.y = (POSTH - SOIL) / 2
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.035, 4).rotateY(Math.PI / 4), wood); cap.position.y = POSTH + 0.0175
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0025, 6, 14), new THREE.MeshStandardMaterial({ color: 0x8a8a90, metalness: 0.9, roughness: 0.35 }))
    eye.position.set(k ? -0.045 : 0.045, LINEY - 0.0, 0), eye.rotation.y = Math.PI / 2
    post.add(sh, cap, eye), sh.castShadow = sh.receiveShadow = true, scene.add(post), post.updateMatrixWorld(true)
    EYES.push(eye.getWorldPosition(V()).add(V(k ? -0.012 : 0.012, 0, 0)))
  }
  const LINE = chain(EYES[0], EYES[1], 56, 1.012, 1 / 0.03)
  const at = x => LINE.reduce((b, id) => (Math.abs(P[id * 3] - x) < Math.abs(P[b * 3] - x) ? id : b), LINE[0])
  const rope = tubes(1, LINE.length, 0.0032, 5, lit(new THREE.MeshStandardMaterial({ color: 0xb8ad94, roughness: 0.9 }), { key: 'rope', trans: 0.3 }))
  rope.castShadow = true, scene.add(rope)

  // ------------------------------------------------ the cloths: two ivory linens, a vermilion scarf with a fringe
  const top = x => ppos(at(x)).y
  const mk = (x0, w, h, nx, ny, gsm) => { const a = at(x0), b = at(x0 + w); return cloth(V(P[a * 3], top(x0) - 0.004, P[a * 3 + 2]), P[b * 3] - P[a * 3], h, nx, ny, gsm, { '0,0': a, [`${nx - 1},0`]: b }) }
  const A = mk(-0.86, 0.62, 0.78, 17, 21, 0.16), B = mk(-0.13, 0.5, 0.62, 14, 17, 0.16), S = mk(0.5, 0.19, 1.06, 6, 29, o.scarfGsm ?? 0.32)
  A.name = 'A', B.name = 'B', S.name = 'S'
  const FR = [] // the fringe: a strand from each bottom stitch of the scarf
  for (let i = 0; i < S.nx; i++) {
    const b = S.at(i, S.ny - 1), ids = [b]
    for (let k = 1; k < 5; k++) ids.push(particle(P[b * 3], P[b * 3 + 1] - k * 0.018, P[b * 3 + 2], 1 / 0.0006)), link(ids[k - 1], ids[k], 1, 0.018)
    FR.push(ids)
  }
  const clothMat = (col, kind, trans, tint) => lit(new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.82, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(col).multiplyScalar(0.6), side: THREE.DoubleSide }), {
    key: 'cloth', trans, wrap: 0.35, spec: [8, 0.0],
    uniforms: { uSize: { value: new THREE.Vector2() }, uKind: { value: kind }, uTint: { value: new THREE.Color(tint) }, uThread: { value: new THREE.Color(kind ? 0xe8dcc4 : 0x9a8a6a) }, frost: { value: o.frost ?? 0 } },
    fhead: 'uniform vec2 uSize; uniform float uKind, frost; uniform vec3 uTint, uThread;',
    vert: s => s.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\n varying vec2 vU2;').replace('#include <uv_vertex>', '#include <uv_vertex>\n vU2 = uv;'),
    frag: s => s.replace('#include <uv_pars_fragment>', '#include <uv_pars_fragment>\n varying vec2 vU2;').replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 m = vU2 * uSize;                                     // metres across, metres down
        vec2 e = min(m, uSize - m); float d = min(e.x, e.y), hem = .022;
        // the weave: linen slubs (irregular threads, thick and thin), or the scarf's knitted ribs; faded where they'd alias
        float fw = length(fwidth(m)) * 300.;
        float wv = uKind < .5 ? (vn(vec2(m.x * 900., m.y * 9.)) * .5 + vn(vec2(m.x * 9., m.y * 900.)) * .5) : .5 + .5 * sin(m.x * 2. * 3.14159 / .006);
        float slub = uKind < .5 ? vn(vec2(m.x * 40., m.y * 700.)) : vn(vec2(m.x * 300., m.y * 12.));
        diffuseColor.rgb *= mix(.9 + .2 * wv, 1., clamp(fw, 0., 1.)) * (.93 + .1 * slub);
        // the hem: folded twice, so thicker (less light through), its fold a soft ridge; and stitched along it
        float inHem = 1. - smoothstep(hem - .002, hem, d);
        lTrans *= mix(1., .3, inHem); lTint = uTint;
        diffuseColor.rgb *= 1. - .18 * exp(-pow((d - hem) / .0025, 2.)) - .06 * inHem;
        float along = e.x < e.y ? m.y : m.x, sd = abs(d - hem * .55), stitch = step(.45, fract(along / .009));
        float ln = smoothstep(.0018 + fwidth(d), .0008, sd) * stitch;
        diffuseColor.rgb = mix(diffuseColor.rgb, uThread, ln * .85);
        lTrans *= 1. - ln * .5;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .84, .92), frost * .25 * smoothstep(.6, .95, vn(vWP * 260.)) * inHem);
      }`),
  })
  const TR = o.clothTrans ?? 0.4, mats = { A: clothMat(0xe9e1cc, 0, TR, 0xffd9a8), B: clothMat(0xefe6d2, 0, TR, 0xffd9a8), S: clothMat(0xd8341c, 1, TR * 0.6, 0xff5a20) }
  for (const c of CLOTHS) {
    const n = c.nx * c.ny, g = new THREE.BufferGeometry(), uv = new Float32Array(n * 2), idx = []
    for (let j = 0; j < c.ny; j++) for (let i = 0; i < c.nx; i++) uv.set([i / (c.nx - 1), j / (c.ny - 1)], (j * c.nx + i) * 2)
    for (let j = 0; j < c.ny - 1; j++) for (let i = 0; i < c.nx - 1; i++) { const a = j * c.nx + i; idx.push(a, a + c.nx, a + 1, a + 1, a + c.nx, a + c.nx + 1) }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)), g.setIndex(idx)
    const mesh = new THREE.Mesh(g, mats[c.name]); mesh.material.userData.u.uSize.value.set(c.w, c.h)
    mesh.castShadow = true, (mesh.frustumCulled = false), scene.add(mesh), (c.mesh = mesh)
  }
  const fringe = tubes(FR.length, 5, 0.0022, 4, lit(new THREE.MeshStandardMaterial({ color: 0xc02a14, roughness: 0.9 }), { key: 'fringe', trans: 0.5 }))
  fringe.castShadow = true, scene.add(fringe)
  // the pegs: two-pronged wooden clothes-pegs at the pinned corners
  const pegG = (() => { const a = new THREE.BoxGeometry(0.009, 0.072, 0.0065), b = a.clone(); a.translate(0, -0.012, 0.0045), b.translate(0, -0.012, -0.0045); const s = new THREE.CylinderGeometry(0.004, 0.004, 0.016, 8).rotateX(Math.PI / 2); s.translate(0, 0.006, 0); return mergeG3([a, b, s]) })()
  const PEGS = CLOTHS.flatMap(c => [c.at(0, 0), c.at(c.nx - 1, 0)])
  const pegs = new THREE.InstancedMesh(pegG, lit(new THREE.MeshStandardMaterial({ color: 0xb89a70, roughness: 0.7 }), { key: 'peg' }), PEGS.length)
  pegs.castShadow = true, (pegs.frustumCulled = false), scene.add(pegs)

  // ------------------------------------------------ the grass: 92,000 instanced blades
  const NB = o.blades ?? 92000
  const blade = new THREE.InstancedBufferGeometry()
  {
    const T = [0, 0.16, 0.34, 0.52, 0.68, 0.82, 0.92], pos = [], idx = []
    for (const t of T) pos.push(-1, t, 0, 1, t, 0)
    pos.push(0, 1, 0)
    for (let k = 0; k < T.length - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    idx.push((T.length - 1) * 2, (T.length - 1) * 2 + 1, T.length * 2)
    blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), blade.setIndex(idx)
    blade.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3))
    const ip = new Float32Array(NB * 4), ib = new Float32Array(NB * 4)
    seed(2020)
    let n = 0, guard = 0
    while (n < NB && guard++ < NB * 8) {
      const x = rr(-HALF + 0.006, HALF - 0.006), z = rr(-HALF + 0.006, HALF - 0.006)
      if (exclude(x, z) || POSTS.some(p => Math.abs(x - p.x) < 0.045 && Math.abs(z - p.z) < 0.045)) continue
      const cl = fbm2(x * 3.1 + 11, z * 3.1 - 4)
      if (rr() > 0.35 + 0.75 * cl) continue
      const tall = rr() < 0.012, edge = Math.max(Math.abs(x), Math.abs(z)) / HALF
      const h = tall ? rr(0.24, 0.34) : (0.075 + 0.085 * Math.pow(rr(), 1.3)) * (0.75 + 0.5 * cl)
      const w = tall ? rr(0.0018, 0.0026) : rr(0.0026, 0.0048) * (h > 0.13 ? 1.1 : 1)
      // the rest lean: random, but out over the cut near the edges (grass leans into the open)
      let la = rr(TAU)
      if (edge > 0.93) { const ox = Math.abs(x) > Math.abs(z) ? Math.sign(x) : 0, oz = ox ? 0 : Math.sign(z); la = Math.atan2(oz, ox) + rr(-0.6, 0.6) }
      ip.set([x, z, h, w], n * 4), ib.set([rr(TAU), (tall ? 0.7 : rr(0.65, 1.35)) * (h < 0.1 ? 1.2 : 1), la + (rr() < 0.15 ? 1 : 0) * 0.5 + (edge > 0.93 ? 20 : 0), rr()], n * 4)
      n++
    }
    blade.setAttribute('ip', new THREE.InstancedBufferAttribute(ip, 4)), blade.setAttribute('ib', new THREE.InstancedBufferAttribute(ib, 4))
    blade.instanceCount = n
  }
  const grass = new THREE.Mesh(blade, lit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }), {
    key: 'grass', trans: 0.6, wrap: 0.5, spec: [30, 0.05],
    uniforms: { tWind: { value: windTex }, frost: { value: o.frost ?? 0 }, snowOn: { value: o.snowOn ?? 0 } },
    vhead: 'attribute vec4 ip, ib; uniform sampler2D tWind; uniform float uT; varying float vT, vS, vH; vec3 gPos;',
    fhead: 'varying float vT, vS, vH; uniform float frost, snowOn;',
    vert: s => s.replace('#include <beginnormal_vertex>', `
        float t = position.y, u = position.x; vec2 root = ip.xy; float h = ip.z, w0 = ip.w, sd = ib.w;
        vec2 wv = texture2D(tWind, (root + 2.4) / 4.8).xy * .8;
        float edge = step(13., ib.z), la = ib.z - edge * 20.;
        vec2 rd = vec2(cos(la), sin(la)); float rest = (.12 + .5 * fract(sd * 7.31)) * (1. + edge * 1.4);
        float sp = length(wv), ph = uT * (4.5 + 3. * fract(sd * 13.7)) + sd * 60. + dot(root, vec2(3.1, 2.3));
        vec2 b = rd * rest + wv * (.42 / ib.y);
        float bl = length(b); vec2 D = bl > 1e-4 ? b / bl : rd;
        b += D * sin(ph) * (.03 + .09 * sp) / ib.y + vec2(-D.y, D.x) * sin(ph * 1.3 + 2.) * .04 * sp;
        float ang = clamp(length(b), 1e-3, 1.5); D = b / max(length(b), 1e-4);
        float a = ang * t, px = (1. - cos(a)) / ang * h, py = sin(a) / ang * h;
        vec3 Dd = vec3(D.x, 0., D.y), tang = Dd * sin(a) + vec3(0., cos(a), 0.);
        vec3 Sv = vec3(cos(ib.x), 0., sin(ib.x)); Sv = normalize(Sv - tang * dot(Sv, tang) + vec3(1e-4, 0., 0.));
        float w = w0 * pow(max(1. - t, 0.), .55) * (1. + .25 * sin(t * 3.14159));
        vec3 objectNormal = normalize(cross(Sv, tang) + Sv * u * .5);
        gPos = vec3(root.x, 0., root.y) + Dd * px + vec3(0., py, 0.) + Sv * u * w;
        vT = t; vS = sd; vH = h;
      `).replace('#include <begin_vertex>', 'vec3 transformed = gPos;'),
    frag: s => s.replace('#include <color_fragment>', `#include <color_fragment>
      { float t = vT;
        vec3 base = vec3(.03, .045, .012), mid = mix(vec3(.12, .2, .05), vec3(.2, .23, .07), fract(vS * 3.7)), tip = mix(vec3(.24, .23, .09), vec3(.16, .21, .07), fract(vS * 5.3));
        vec3 c = mix(base, mid, smoothstep(0., .45, t)); c = mix(c, tip, smoothstep(.55, 1., t) * (.4 + .6 * fract(vS * 11.1)));
        c *= .75 + .45 * fb(vWP.xz * 4. + 2.);
        // hoarfrost: needles growing on the upper half and the tips, a rime that catches the light
        float fr = frost * smoothstep(.4, .95, t) * step(.35, fract(vS * 17.3));
        c = mix(c, vec3(.5, .55, .66), fr * .75); lSpec *= .5 + fr * 1.5;
        float sn = snowOn * smoothstep(.45, .8, t) * step(.3, fract(vS * 2.9)) * (.6 + .4 * fb(vWP.xz * 9.)); c = mix(c, vec3(.6, .63, .7), sn); lTrans *= 1. - sn * .7;
        diffuseColor.rgb = c; lTrans *= 1. - fr * .6; lTint = vec3(.9, 1.1, .5); }`),
  }))
  grass.frustumCulled = false, (grass.receiveShadow = true), scene.add(grass)

  // ------------------------------------------------ the wind: breeze + the disturbance strokes leave behind
  const S0 = o.breeze ?? 1.25, DIR = o.dir ?? Math.atan2(1, 0.35)
  const breeze = (x, z, t, out) => {
    const th = DIR + 0.28 * Math.sin((TAU * 3 * t) / LOOP) + 0.12 * Math.sin((TAU * 7 * t) / LOOP + 1), dx = Math.cos(th), dz = Math.sin(th)
    const g1 = Math.pow(0.5 + 0.5 * Math.sin((x * dx + z * dz) * 4.19 - (TAU * 48 * t) / LOOP), 3)
    const c2 = Math.cos(th + 0.5), s2 = Math.sin(th + 0.5), g2 = Math.pow(0.5 + 0.5 * Math.sin((x * c2 + z * s2) * 2.6 - (TAU * 25 * t) / LOOP + 2), 2)
    const s = S0 * (0.3 + 0.6 * g1 + 0.4 * g2) * (0.75 + 0.25 * Math.sin((TAU * 2 * t) / LOOP + 0.7))
    out[0] = dx * s, (out[1] = dz * s)
  }
  const bb = [0, 0]
  const stepWind = (t, dt) => {
    const dec = Math.exp(-dt / 1.6)
    for (let j = 0; j < WN; j++) for (let i = 0; i < WN; i++) {
      const k = j * WN + i, x = -WD / 2 + (i + 0.5) * WH, z = -WD / 2 + (j + 0.5) * WH
      const ux = WX[k], uz = WZ[k]
      TX[k] = bil(PX, x - ux * dt, z - uz * dt) * dec, (TZ[k] = bil(PZ, x - ux * dt, z - uz * dt) * dec)
    }
    for (let j = 0; j < WN; j++) for (let i = 0; i < WN; i++) { // a little diffusion
      const k = j * WN + i, l = i > 0 ? k - 1 : k, r = i < WN - 1 ? k + 1 : k, d = j > 0 ? k - WN : k, u = j < WN - 1 ? k + WN : k
      PX[k] = TX[k] * 0.8 + (TX[l] + TX[r] + TX[d] + TX[u]) * 0.05, (PZ[k] = TZ[k] * 0.8 + (TZ[l] + TZ[r] + TZ[d] + TZ[u]) * 0.05)
    }
    for (let j = 0; j < WN; j++) for (let i = 0; i < WN; i++) {
      const k = j * WN + i
      breeze(-WD / 2 + (i + 0.5) * WH, -WD / 2 + (j + 0.5) * WH, t, bb)
      WX[k] = bb[0] + PX[k], (WZ[k] = bb[1] + PZ[k])
      WT[k * 4] = THREE.DataUtils.toHalfFloat(WX[k]), (WT[k * 4 + 1] = THREE.DataUtils.toHalfFloat(WZ[k]))
    }
    windTex.needsUpdate = true
  }
  // a gust from a stroke: the air along the segment pushed toward the stroke's velocity
  const gust = (x0, z0, x1, z1, vx, vz, r = 0.3) => {
    const sp = Math.hypot(vx, vz), cap = 7; if (sp > cap) (vx *= cap / sp), (vz *= cap / sp)
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 0.05))
    for (let s = 0; s <= n; s++) {
      const cx = lerp(x0, x1, s / n), cz = lerp(z0, z1, s / n)
      const i0 = Math.max(0, Math.floor((cx - r * 2 + WD / 2) / WH)), i1 = Math.min(WN - 1, Math.ceil((cx + r * 2 + WD / 2) / WH))
      const j0 = Math.max(0, Math.floor((cz - r * 2 + WD / 2) / WH)), j1 = Math.min(WN - 1, Math.ceil((cz + r * 2 + WD / 2) / WH))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * WN + i, x = -WD / 2 + (i + 0.5) * WH, z = -WD / 2 + (j + 0.5) * WH, g = Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r)) * (0.5 / (n + 1)) * 3
        PX[k] += (vx - PX[k]) * Math.min(1, g), (PZ[k] += (vz - PZ[k]) * Math.min(1, g))
      }
    }
  }

  // ------------------------------------------------ cloth dynamics
  const FG = [0, 0]
  const aero = t => {
    FA.fill(0)
    for (const c of CLOTHS) {
      const T = c.tris, kq = 0.5 * 1.2 * 1.1
      for (let q = 0; q < T.length; q += 3) {
        const a = T[q] * 3, b = T[q + 1] * 3, d = T[q + 2] * 3
        const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[d] - P[a], e2y = P[d + 1] - P[a + 1], e2z = P[d + 2] - P[a + 2]
        let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x
        const A2 = Math.hypot(nx, ny, nz); if (A2 < 1e-9) continue
        nx /= A2, (ny /= A2), (nz /= A2)
        const cx = (P[a] + P[b] + P[d]) / 3, cy = (P[a + 1] + P[b + 1] + P[d + 1]) / 3, cz = (P[a + 2] + P[b + 2] + P[d + 2]) / 3
        wind(cx, cz, FG)
        const tb = Math.sin(t * 11.3 + cx * 9 + cy * 7) * 0.22 + Math.sin(t * 17.9 - cz * 11 + cy * 5) * 0.15, wm = Math.hypot(FG[0], FG[1])
        const vx = (P[a] - PP[a] + P[b] - PP[b] + P[d] - PP[d]) / 3 / SUBDT, vy = (P[a + 1] - PP[a + 1] + P[b + 1] - PP[b + 1] + P[d + 1] - PP[d + 1]) / 3 / SUBDT, vz = (P[a + 2] - PP[a + 2] + P[b + 2] - PP[b + 2] + P[d + 2] - PP[d + 2]) / 3 / SUBDT
        const vv = Math.hypot(vx, vy, vz), vc = vv > 12 ? 12 / vv : 1
        const rx = FG[0] * (1 + tb) - vx * vc, ry = wm * tb * 0.5 - vy * vc, rz = FG[1] * (1 - tb * 0.6) - vz * vc
        const vn = rx * nx + ry * ny + rz * nz, f = (kq * vn * Math.abs(vn) * A2 * 0.5) / 3
        for (const p of [a, b, d]) FA[p] += f * nx, (FA[p + 1] += f * ny), (FA[p + 2] += f * nz)
        // skin friction: a little drag along the cloth
        const tx = rx - vn * nx, ty = ry - vn * ny, tz = rz - vn * nz, fs = (0.02 * A2 * 0.5) / 3
        for (const p of [a, b, d]) FA[p] += fs * tx, (FA[p + 1] += fs * ty), (FA[p + 2] += fs * tz)
      }
    }
  }
  const aeroDrag = () => {
    for (const [id, A] of DRAG) {
      const o3 = id * 3; wind(P[o3], P[o3 + 2], FG)
      const rx = FG[0] - (P[o3] - PP[o3]) / SUBDT, ry = -(P[o3 + 1] - PP[o3 + 1]) / SUBDT, rz = FG[1] - (P[o3 + 2] - PP[o3 + 2]) / SUBDT, v = Math.min(12, Math.hypot(rx, ry, rz)), f = 0.5 * 1.2 * 0.6 * A * v
      FA[o3] += f * rx, (FA[o3 + 1] += f * ry), (FA[o3 + 2] += f * rz)
    }
  }
  let SUBDT = 1 / 180
  const PIN = V()
  const grab = { id: -1, target: V(), plane: new THREE.Plane(), im: 0, scripted: false }
  const solve = dt => {
    SUBDT = dt
    const dt2 = dt * dt
    for (let i = 0; i < NP; i++) {
      const o3 = i * 3, im = IM[i]; if (im === 0) continue
      for (let c = 0; c < 3; c++) {
        const x = P[o3 + c], v = (x - PP[o3 + c]) * 0.996
        PP[o3 + c] = x, (P[o3 + c] = x + v + (FA[o3 + c] * im + (c === 1 ? -9.81 : 0)) * dt2)
      }
    }
    for (let it = 0; it < 10; it++) {
      for (let q = 0; q < CON.length; q++) {
        const C = CON[q], i = C[0] * 3, j = C[1] * 3, wi = IM[C[0]], wj = IM[C[1]], w = wi + wj; if (w === 0) continue
        const dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], dz = P[j + 2] - P[i + 2], L = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9
        const s = (C[3] * (L - C[2])) / (L * w)
        P[i] += dx * s * wi, (P[i + 1] += dy * s * wi), (P[i + 2] += dz * s * wi), (P[j] -= dx * s * wj), (P[j + 1] -= dy * s * wj), (P[j + 2] -= dz * s * wj)
      }
    }
    if (grab.id >= 0) { // a hand: strong, but it can't pull the cloth further from the pegs than the cloth reaches
      const c = CLOTHS.find(c => c.ids.includes(grab.id)), k = c.ids.indexOf(grab.id), i = k % c.nx, j = (k / c.nx) | 0, dx = c.w / (c.nx - 1), dy = c.h / (c.ny - 1)
      const pins = [[c.at(0, 0), Math.hypot(i * dx, j * dy) * 1.08], [c.at(c.nx - 1, 0), Math.hypot((c.nx - 1 - i) * dx, j * dy) * 1.08]]
      for (let it = 0; it < 4; it++) for (const [pi, d] of pins) { ppos(pi, PIN); const v = grab.target.clone().sub(PIN), l = v.length(); if (l > d) grab.target.copy(PIN).addScaledVector(v, d / l) }
      const g = grab.id * 3; for (let q = 0; q < 3; q++) P[g + q] += (grab.target.getComponent(q) - P[g + q]) * 0.5
    }
    for (const [s, r] of SPH) { // the cloth pushed out of the spheres (and the spheres off the cloth)
      const so = s * 3, ws = IM[s]
      for (const c of CLOTHS) for (const id of c.ids) {
        const o3 = id * 3, dx = P[o3] - P[so], dy = P[o3 + 1] - P[so + 1], dz = P[o3 + 2] - P[so + 2], d2 = dx * dx + dy * dy + dz * dz
        if (d2 >= r * r || d2 < 1e-12) continue
        const d = Math.sqrt(d2), k = (r - d) / d, wc = IM[id], w = wc + ws; if (w === 0) continue
        P[o3] += dx * k * (wc / w), (P[o3 + 1] += dy * k * (wc / w)), (P[o3 + 2] += dz * k * (wc / w))
        P[so] -= dx * k * (ws / w), (P[so + 1] -= dy * k * (ws / w)), (P[so + 2] -= dz * k * (ws / w))
      }
    }
    for (let i = 0; i < NP; i++) { // the cloth rests on the grass (soft: it sinks a little), not through the posts
      const o3 = i * 3
      if (P[o3 + 1] < 0.07 && Math.abs(P[o3]) < HALF && Math.abs(P[o3 + 2]) < HALF) { P[o3 + 1] = 0.07; PP[o3] = lerp(PP[o3], P[o3], 0.3), (PP[o3 + 2] = lerp(PP[o3 + 2], P[o3 + 2], 0.3)) }
      for (const p of POSTS) { const dx = P[o3] - p.x, dz = P[o3 + 2] - p.z; if (Math.abs(dx) < 0.05 && Math.abs(dz) < 0.05 && P[o3 + 1] < POSTH) Math.abs(dx) > Math.abs(dz) ? (P[o3] = p.x + Math.sign(dx) * 0.05) : (P[o3 + 2] = p.z + Math.sign(dz) * 0.05) }
    }
  }

  // ------------------------------------------------ pointer: strokes → gusts; press near the cloth → pull it
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = V(), last = { x: 0, y: 0, t: 0, ok: false }, gplane = new THREE.Plane(V(0, 1, 0), -0.18)
  let lastUser = -1e9, now = 0
  const cv = renderer.domElement, rect = () => cv.getBoundingClientRect()
  const toNdc = e => { const r = rect(); return ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1) }
  const proj = V()
  const pickCloth = e => {
    const r = rect(); let best = -1, bd = (o.grabPx ?? 34) ** 2 * (e.pointerType === 'touch' ? 2.2 : 1)
    for (const c of CLOTHS) for (const id of c.ids) {
      if (IM[id] === 0 || LINE.includes(id)) continue
      ppos(id, proj).project(camera)
      const dx = ((proj.x + 1) / 2) * r.width + r.left - e.clientX, dy = ((1 - proj.y) / 2) * r.height + r.top - e.clientY, d = dx * dx + dy * dy
      if (d < bd) (bd = d), (best = id)
    }
    return best
  }
  if (!REC) {
    cv.addEventListener('pointerdown', e => {
      lastUser = now; const id = pickCloth(e)
      if (id >= 0) {
        release(), (grab.id = id), (grab.scripted = false), cv.setPointerCapture(e.pointerId)
        grab.plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(V()).negate(), ppos(id)), grab.target.copy(ppos(id)), (cv.style.cursor = 'grabbing')
      }
      last.ok = false
    })
    cv.addEventListener('pointermove', e => {
      lastUser = now
      ray.setFromCamera(toNdc(e), camera)
      if (grab.id >= 0 && !grab.scripted) { if (ray.ray.intersectPlane(grab.plane, hit)) grab.target.copy(hit).setY(Math.max(0.08, hit.y)); return }
      if (!ray.ray.intersectPlane(gplane, hit)) return (last.ok = false)
      const tt = e.timeStamp / 1000
      if (last.ok && tt > last.t) {
        const dtt = Math.max(1 / 120, tt - last.t)
        if (Math.abs(hit.x) < 2.3 && Math.abs(hit.z) < 2.3) gust(last.x, last.y, hit.x, hit.z, (hit.x - last.x) / dtt, (hit.z - last.y) / dtt)
      }
      Object.assign(last, { x: hit.x, y: hit.z, t: tt, ok: true })
      if (e.pointerType === 'mouse') cv.style.cursor = pickCloth(e) >= 0 ? 'grab' : 'default'
    })
    const up = () => { if (!grab.scripted) release(), (cv.style.cursor = 'default'); last.ok = false }
    cv.addEventListener('pointerup', up), cv.addEventListener('pointercancel', up), cv.addEventListener('pointerleave', () => (last.ok = false))
  }
  function release() {
    if (grab.id < 0) return
    const g = grab.id * 3
    for (let c = 0; c < 3; c++) { const v = P[g + c] - PP[g + c], m = 4 * SUBDT; if (Math.abs(v) > m) PP[g + c] = P[g + c] - Math.sign(v) * m }
    grab.id = -1
  }

  // ------------------------------------------------ the script: what happens when nobody's touching (and in the recording)
  const CL = { A, B, S }, GUSTS = o.gusts ?? [], PULLS = o.pulls ?? []
  let prevT = 0
  const script = (t, dt) => {
    const tau = t % LOOP
    for (const [t0, x0, z0, x1, z1, d, sp] of GUSTS) {
      if (tau < t0 || tau > t0 + d) continue
      const u0 = clamp((tau - dt - t0) / d), u1 = clamp((tau - t0) / d), len = Math.hypot(x1 - x0, z1 - z0), v = len / d
      gust(lerp(x0, x1, u0), lerp(z0, z1, u0), lerp(x0, x1, u1), lerp(z0, z1, u1), ((x1 - x0) / len) * Math.min(sp, v * 3), ((z1 - z0) / len) * Math.min(sp, v * 3), 0.34)
    }
    for (const pl of PULLS) {
      const [t0, t1, cn, i, j, off] = pl, c = CL[cn], id = c.at(i < 0 ? c.nx + i : i, j < 0 ? c.ny + j : j)
      if (tau >= t0 && tau < t1) {
        if (grab.id !== id) release(), (grab.id = id), (grab.scripted = true), (pl.start = ppos(id, V()))
        const k = smooth(clamp((tau - t0) / Math.min(1.2, (t1 - t0) * 0.7)))
        grab.target.copy(pl.start).add(V(...off).multiplyScalar(k)).add(V(0.02 * Math.sin(tau * 9), 0.015 * Math.sin(tau * 7), 0))
      } else if (grab.scripted && grab.id === id && (tau >= t1 || tau < t0)) release(), (grab.scripted = false)
    }
    prevT = tau
  }

  // ------------------------------------------------ the camera: 46° above, the square framed whatever the screen's shape
  const EL = (46 * Math.PI) / 180, TGT = V(0, o.tgtY ?? 0.3, 0.06)
  const frame = (t, p) => {
    const az = (o.az ?? 0.2) + 0.035 * Math.sin(p * TAU), d = (o.dist ?? 7.1) * Math.max(1, Math.pow(1 / camera.aspect, 0.92))
    camera.position.set(TGT.x + Math.sin(az) * Math.cos(EL) * d, TGT.y + Math.sin(EL) * d, TGT.z + Math.cos(az) * Math.cos(EL) * d)
    camera.lookAt(TGT), camera.updateProjectionMatrix()
  }

  // ------------------------------------------------ snow, carried by the same wind (o.flakes: how many)
  const flakes = o.flakes ? (() => {
    const N = o.flakes, B = [2.3, 2.6], pos = new Float32Array(N * 3), col = new Float32Array(N * 3), sd = new Float32Array(N), vel = new Float32Array(N)
    seed(77)
    const spawn = (i, y) => { pos.set([rr(-B[0], B[0]), y ?? B[1], rr(-B[0], B[0])], i * 3), (sd[i] = rr()), (vel[i] = rr(0.35, 0.75)) }
    for (let i = 0; i < N; i++) spawn(i, rr(-0.1, B[1]))
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)), g.setAttribute('color', new THREE.BufferAttribute(col, 3)), g.setAttribute('sd', new THREE.BufferAttribute(sd, 1))
    const m = new THREE.ShaderMaterial({
      uniforms: { res: U.res, size: { value: o.flakeSize ?? 0.011 } }, transparent: true, depthWrite: false, vertexColors: true,
      vertexShader: `attribute float sd; uniform vec2 res; uniform float size; varying vec3 vC; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; vC = color;
          gl_PointSize = clamp(size * (.6 + sd * .8) * res.y / -mv.z, 1.5, res.y * .02); vA = smoothstep(-.12, .0, position.y); }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC, vA * smoothstep(.5, .1, r)); }`,
    })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false, scene.add(pts)
    const w = [0, 0], amb = new THREE.Color(o.flakeAmb ?? 0x8a90b0)
    return { pts, step: dt => {
      for (let i = 0; i < N; i++) {
        const o3 = i * 3, x = pos[o3], y = pos[o3 + 1], z = pos[o3 + 2], s = sd[i]; wind(x, z, w)
        const hf = clamp(y / 0.6, 0.25, 1.1), sw = Math.sin(now * (1.3 + s) + s * 40) * 0.12
        pos[o3] = x + (w[0] * hf * 0.9 + sw) * dt, (pos[o3 + 1] = y - vel[i] * dt), (pos[o3 + 2] = z + (w[1] * hf * 0.9 + Math.cos(now * (1.1 + s) + s * 30) * 0.12) * dt)
        const inT = Math.abs(pos[o3]) < HALF && Math.abs(pos[o3 + 2]) < HALF
        if (pos[o3 + 1] < (inT ? 0.06 + 0.06 * s : -0.11) || Math.abs(pos[o3]) > B[0] + 0.3 || Math.abs(pos[o3 + 2]) > B[0] + 0.3) spawn(i)
        let r = amb.r, gg = amb.g, b = amb.b
        for (let k = 0; k < NL; k++) { const L = LP[k], dx = L.x - pos[o3], dy = L.y - pos[o3 + 1], dz = L.z - pos[o3 + 2], a = L.w / (dx * dx + dy * dy + dz * dz + 0.01) * 0.25; r += LC[k].r * a, (gg += LC[k].g * a), (b += LC[k].b * a) }
        col[o3] = r, (col[o3 + 1] = gg), (col[o3 + 2] = b)
      }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true
    } }
  })() : null

  // ------------------------------------------------ per frame
  let lt = 0, first = true, nanSeen = false; const DBGNAN = location.search.includes('nan')
  const tmpV = Array.from({ length: LINE.length }, () => V()), frV = FR.map(s => s.map(() => V())), tv = V(), qq = new THREE.Quaternion(), mm = new THREE.Matrix4()
  const update = (t, p) => {
    now = t
    let dt = first ? 1 / 60 : clamp(t - lt, 0, 1 / 20)
    if (dt < 0.002 && !first) dt = 0; else lt = t // a frame drawn twice at (almost) the same time doesn't step
    if (first) { first = false; stepWind(t, 1 / 60); aero(t), aeroDrag(); for (let k = 0; k < 360; k++) solve(1 / 180) } // settle
    frame(t, p)
    if (dt > 0) {
      if (REC || now - lastUser > 7) script(t, dt)
      stepWind(t, dt)
      const n = Math.max(1, Math.min(6, Math.ceil(dt * 180)))
      aero(t), aeroDrag()
      if (DBGNAN && !nanSeen) for (let i = 0; i < NP * 3; i++) if (!Number.isFinite(FA[i]) || !Number.isFinite(P[i]) || !Number.isFinite(PP[i])) { nanSeen = true; console.error('pre-solve bad at t=' + t.toFixed(3) + ' i=' + ((i / 3) | 0) + ' FA ' + FA[i] + ' P ' + P[i] + ' PP ' + PP[i] + ' grab ' + grab.id + ' dt ' + dt); break }
      for (let k = 0; k < n; k++) { solve(dt / n); if (DBGNAN && !nanSeen) for (let i = 0; i < NP * 3; i++) if (!Number.isFinite(P[i])) { nanSeen = true; console.error('solve bad t=' + t.toFixed(3) + ' sub ' + k + ' i=' + ((i / 3) | 0) + ' im ' + IM[(i / 3) | 0]); break } }
      if (flakes) flakes.step(dt)
      if (DBGNAN && !nanSeen) for (let i = 0; i < NP * 3; i++) if (!Number.isFinite(P[i])) { nanSeen = true; console.error('NaN at t=' + t.toFixed(2) + ' particle ' + ((i / 3) | 0) + ' of ' + NP + ' cloths ' + CLOTHS.map(c => c.name + ':' + c.ids[0] + '-' + c.ids.at(-1)).join(' ')); break }
    }
    for (const c of CLOTHS) {
      const a = c.mesh.geometry.attributes.position
      for (let k = 0; k < c.ids.length; k++) a.array.set(P.subarray(c.ids[k] * 3, c.ids[k] * 3 + 3), k * 3)
      a.needsUpdate = true, c.mesh.geometry.computeVertexNormals(), c.mesh.geometry.computeBoundingSphere()
    }
    LINE.forEach((id, k) => ppos(id, tmpV[k])), rope.set([tmpV])
    FR.forEach((s, q) => s.forEach((id, k) => ppos(id, frV[q][k]))), fringe.set(frV, (s, u) => 0.0026 * (1 - u * 0.5))
    PEGS.forEach((id, k) => {
      const li = LINE.indexOf(id), a = ppos(LINE[Math.max(0, li - 1)], V()), b = ppos(LINE[Math.min(LINE.length - 1, li + 1)], V())
      tv.subVectors(b, a).normalize(); qq.setFromUnitVectors(V(1, 0, 0), tv)
      mm.compose(ppos(id, V()).add(V(0, 0.002, 0.004)), qq, V(1, 1, 1)), pegs.setMatrixAt(k, mm)
    })
    pegs.instanceMatrix.needsUpdate = true
  }
  return { update, wind, gust, CL, LINE, POSTS, EYES, key, hemi, grass, back, flakes, cloths: CLOTHS, grab }
}

// three geometries into one (positions, normals only)
function mergeG3(gs) {
  const pos = [], nor = [], idx = []; let b = 0
  for (const g0 of gs) { const g = g0.index ? g0 : g0; const p = g.attributes.position.array, n = g.attributes.normal.array; pos.push(...p), nor.push(...n); for (const i of g.index.array) idx.push(i + b); b += p.length / 3 }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)), g.setIndex(idx); return g
}
