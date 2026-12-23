// 20 · luminarias: it's snowing on the washing, out in a meadow that runs on past the dark. Twenty paper bags stand in a
// ring round the line, each weighted with sand and holding a tea light, their walls glowing and a star punched in each so
// the flame shows through; a string of old coloured bulbs is swagged between the posts in front of the cloth, swinging.
// The snow comes down hard on the same wind that moves the grass and the cloth, onto bare grass: it settles in specks on
// the thatch, joins up, and rises, burying the blades from the roots; it loads the faces of the blades that bow over till
// they bow further. A gust — the breeze at its strongest, or your stroke — or the cloth dragging through the grass knocks
// the clumps off them, the blades spring back, and the loose powder lifts and streams low along the surface. A cold light behind
// (the colour of the solstice air) throws the cloth's shadows over the snow. Take a corner of the cloth and pull, let go
// and it flies. Day 20: twenty luminarias (and a string of twenty lights for the season).
import { go, THREE, U, TAU, REC, C } from '../lib/stage.js'
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js'

// ---------------------------------------------------------------- kit
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let sd = 7
const rr = (a = 1, b) => { sd = (sd * 16807) % 2147483647; const u = (sd - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
const seed = s => (sd = s)
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const hash2 = (x, y) => hash(x * 12.9898 + y * 78.233)
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lerp = (a, b, t) => a + (b - a) * t
const vn2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v) }
const fbm2 = (x, y, o = 5) => { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) (s += a * vn2(x, y)), (n += a), ([x, y] = [x * 1.9 + y * 0.6 + 7.3, y * 1.9 - x * 0.6 + 3.1]), (a *= 0.5); return s / n }
let GT = null
const glowTex = () => {
  if (GT) return GT
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,1)'), r.addColorStop(0.15, 'rgba(255,255,255,.55)'), r.addColorStop(0.45, 'rgba(255,255,255,.12)'), r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r, g.fillRect(0, 0, 128, 128); return (GT = new THREE.CanvasTexture(c))
}
const halo = (color, size = 1, o = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s }
// the meadow: open ground running out of the frame on every side and on past the dark, seen from 46° above; tapered blades,
// instanced, thick round the washing line and thinning away into the field, their roots anchored and the rest bent in the
// vertex shader as an arc of constant curvature (so a blade keeps its length however far it bends); two wooden posts with a
// line between them, two ivory linen cloths and a vermilion wool scarf pegged to it by their top corners. The lens is
// focused on the washing: the field beyond goes soft, the near grass a little.
// One wind field drives all of it: a breeze (periodic in the loop, gusts travelling down it) plus a disturbance field that
// mouse and touch strokes write into, carried downwind and dying away; the grass samples it as a texture, the cloth and the
// snow read the same numbers on the CPU. The cloth is Verlet (structural, shear and bend constraints) with a per-triangle
// pressure force from the wind relative to the cloth, so it billows, flaps and settles; grab it and pull, let go and it flies.
// Light comes in arrays: LP (xyz, intensity) and LC (colour) hold the twenty lights, and everything — grass, ground, cloth,
// posts — is lit by them in its shader, the cloth translucent to the ones behind it (warm backlight), thinner in its weave
// than in its doubled hems. One shadow-casting key throws the cloth's moving shadows.

const NL = 40, NSH = 20 // the twenty luminarias (lights in bags: shielded, see SHIELD) and the twenty bulbs of the string
const FIELD = [-6, 6, -8, 4], MID = [0, -0.3], DIG = 0.1 // where the grass grows (x0 x1 z0 z1, past the frame on every side), its thickest point, how deep the posts go
// the snow lying: none at first (it starts on bare grass); it builds toward DMAX with a time constant of TFALL seconds,
// deeper on the drifts and thinner in the scours (sH, the same in every shader), burying the grass from the roots up
const FALL = { value: 0 }, DMAX = 0.11, TFALL = 70
const POSTX = 1.02, POSTZ = -0.34, POSTH = 1.46, LINEY = 1.38

// ---------------------------------------------------------------- shared GLSL: noise, and the array lights
const NOISE = `
  float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float h1(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
  float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h1(i), h1(i + vec3(1, 0, 0)), f.x), mix(h1(i + vec3(0, 1, 0)), h1(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h1(i + vec3(0, 0, 1)), h1(i + vec3(1, 0, 1)), f.x), mix(h1(i + vec3(0, 1, 1)), h1(i + 1.), f.x), f.y), f.z); }
  float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = mat2(.8, -.6, .6, .8) * p * 2.03 + 7.; a *= .5; } return s / .9375; }
  float fb(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 7.; a *= .5; } return s / .9375; }
`
// the drifts' shape, baked once (32 m round the washing, 6 cm cells): depth = FALL × this
const DG = [-16, -18], DGS = 32, DGN = 512, DGA = new Float32Array(DGN * DGN), DGB = new Uint8Array(DGN * DGN * 4)
for (let j = 0; j < DGN; j++) for (let i = 0; i < DGN; i++) {
  const x = DG[0] + ((i + 0.5) / DGN) * DGS, z = DG[1] + ((j + 0.5) / DGN) * DGS, k = j * DGN + i
  DGA[k] = clamp(0.5 + 0.9 * fbm2(x * 0.42 + 3, z * 0.42 + 3, 4) + 0.3 * (fbm2(x * 1.9 - 5, z * 1.9 - 5, 3) - 0.5), 0, 1.99), (DGB[k * 4] = (DGA[k] / 2) * 255)
}
const depTex = new THREE.DataTexture(DGB, DGN, DGN, THREE.RGBAFormat, THREE.UnsignedByteType)
depTex.magFilter = depTex.minFilter = THREE.LinearFilter, (depTex.needsUpdate = true)
const snowAt = (x, z) => { // the depth lying at (x, z), as the shaders have it
  const fx = clamp(((x - DG[0]) / DGS) * DGN - 0.5, 0, DGN - 1.001), fz = clamp(((z - DG[1]) / DGS) * DGN - 0.5, 0, DGN - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * DGN + i
  return FALL.value * ((DGA[k] * (1 - u) + DGA[k + 1] * u) * (1 - v) + (DGA[k + DGN] * (1 - u) + DGA[k + DGN + 1] * u) * v)
}
const SNH = `uniform sampler2D tDep; float sH(vec2 p){ return uFall * 2. * texture2D(tDep, (p - vec2(${DG[0].toFixed(1)}, ${DG[1].toFixed(1)})) / ${DGS.toFixed(1)}).r; }`
const LP = Array.from({ length: NL }, () => new THREE.Vector4(0, -10, 0, 0))
const LC = Array.from({ length: NL }, () => new THREE.Color(0, 0, 0))
// how much of the twenty lights' sideways light gets out (1: bare flames; less: lights in bags, only up through the top)
const SHIELD = { value: 1 }
const CAP = { value: 0 } // how much snow sits on what faces up (posts, line, pegs, sockets)
const KEY = { KP: { value: V(0, 5, -5) }, KC: { value: new THREE.Color(0, 0, 0) } } // the shadow key, for translucency

// lit(material, { trans, spec, frag, vert, key }): a standard/physical material lit as well by the twenty array lights (wrapped
// diffuse, a soft specular, and light through it from behind as `lTrans`, which a material's own code may change per pixel)
const lit = (m, o = {}) => {
  const u = { LP: { value: LP }, LC: { value: LC }, uTrans: { value: o.trans ?? 0 }, uSpec: { value: new THREE.Vector2(...(o.spec ?? [24, 0.15])) }, uWrap: { value: o.wrap ?? 0.2 }, uShield: o.noShield ? { value: 1 } : SHIELD, uCap: CAP, ...KEY, uT: U.time, ...(o.uniforms || {}) }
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
        vWP = (mm * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(mm) * objectNormal); }
      ${o.vl || ''}`)
    if (o.vl) s.vertexShader = 'varying vec3 vLD, vLT;\n' + s.vertexShader
    s.fragmentShader = `#define NL ${NL}
      #define NSH ${NSH}
      varying vec3 vWP, vWN; uniform vec4 LP[NL]; uniform vec3 LC[NL]; uniform vec3 KP, KC; uniform float uTrans, uWrap, uT, uShield; uniform vec2 uSpec;
      ${o.vl ? 'varying vec3 vLD, vLT;' : ''}
      ${NOISE} ${o.fhead || ''}\n` + s.fragmentShader
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n float lTrans = uTrans; vec3 lTint = vec3(1.); float lSpec = uSpec.y;')
    if (o.frag) s.fragmentShader = o.frag(s.fragmentShader)
    if (o.cap) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.64, .67, .75), uCap * smoothstep(${o.cap[0].toFixed(2)}, ${o.cap[1].toFixed(2)}, normalize(vWN).y) * (.7 + .3 * vn(vWP.xz * 90. + vWP.y * 40.)));`)
      .replace('uniform vec2 uSpec;', 'uniform vec2 uSpec; uniform float uCap;')
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      { vec3 wn = normalize(vWN) * (gl_FrontFacing ? 1. : -1.), Vd = normalize(cameraPosition - vWP), acc = vec3(0.), sp = vec3(0.);
        ${o.vl ? 'acc = vLD + vLT * lTrans * lTint;' : ''}${o.lmf || ''}
        for (int i = 0; i < ${o.vl || o.lmf ? 0 : 'NL'}; i++) {
          vec3 L = LP[i].xyz - vWP; float d2 = dot(L, L) + 1e-4; L *= inversesqrt(d2);
          float att = LP[i].w / (d2 + .006) * mix(i < NSH ? uShield : 1., 1., smoothstep(.35, .8, -L.y)), nd = dot(wn, L);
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
const WN = 64, WD = 12, WH = WD / WN
const PX = new Float32Array(WN * WN), PZ = new Float32Array(WN * WN), TX = new Float32Array(WN * WN), TZ = new Float32Array(WN * WN)
const WX = new Float32Array(WN * WN), WZ = new Float32Array(WN * WN)
const WT = new Uint16Array(WN * WN * 4)
const windTex = new THREE.DataTexture(WT, WN, WN, THREE.RGBAFormat, THREE.HalfFloatType)
windTex.magFilter = windTex.minFilter = THREE.LinearFilter, (windTex.wrapS = windTex.wrapT = THREE.ClampToEdgeWrapping)
const bil = (A, x, z) => {
  const fx = clamp((x + WD / 2) / WH - 0.5, 0, WN - 1.001), fz = clamp((z + WD / 2) / WH - 0.5, 0, WN - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * WN + i
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + WN] * (1 - u) + A[k + WN + 1] * u) * v
}
const wind = (x, z, out = [0, 0]) => ((out[0] = bil(WX, x, z)), (out[1] = bil(WZ, x, z)), out)

// ---------------------------------------------------------------- particles (the line, the cloth, anything a spike hangs)
const MAXP = 3000
const P = new Float32Array(MAXP * 3), PP = new Float32Array(MAXP * 3), IM = new Float32Array(MAXP), FA = new Float32Array(MAXP * 3)
const CON = [] // [i, j, rest, stiffness]
const SPH = [] // [particle, radius]: things the cloth can't pass through (a spike's bulbs, say)
const DRAG = [] // [particle, area m²]: things the wind pushes (a spike's bulbs, say)
let NP = 0
const particle = (x, y, z, im = 1) => { const i = NP++; P.set([x, y, z], i * 3), PP.set([x, y, z], i * 3), (IM[i] = im); return i }
const dist = (i, j) => Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2])
const link = (i, j, k = 1, rest) => CON.push([i, j, rest ?? dist(i, j), k])
const ppos = (i, v = new THREE.Vector3()) => v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])

// a hanging chain from a to b (both ends pinned if asked), length = span × slack
const chain = (a, b, n, slack = 1.01, im = 1, pin = true) => {
  const ids = [], L = a.distanceTo(b) * slack, sag = Math.sqrt(Math.max(0, L * L - a.distanceToSquared(b))) * 0.6
  for (let k = 0; k < n; k++) { const s = k / (n - 1), p = a.clone().lerp(b, s); p.y -= sag * 4 * s * (1 - s); ids.push(particle(p.x, p.y, p.z, pin && (k === 0 || k === n - 1) ? 0 : im)) }
  for (let k = 0; k < n - 1; k++) link(ids[k], ids[k + 1], 1, L / (n - 1))
  for (let k = 0; k < n - 2; k++) link(ids[k], ids[k + 2], 0.05, (2 * L) / (n - 1))
  return ids
}
const CLOTHS = []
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
const tubes = (strands, n, r, seg, mat) => {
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

// ---------------------------------------------------------------- the light map: the twenty lights summed once a frame over the
// ground near them (a hand's height up), for the grass to read in one fetch instead of twenty sums at every vertex
const LM0 = [-3.2, -3.4], LMS = [6.4, 6.2]
const LMT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false })
LMT.texture.magFilter = LMT.texture.minFilter = THREE.LinearFilter, (LMT.texture.generateMipmaps = false)
const lmScene = new THREE.Scene(), lmCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
lmScene.add(Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { LP: { value: LP }, LC: { value: LC }, uShield: SHIELD, uFall: FALL }, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `#define NL ${NL}
    uniform vec4 LP[NL]; uniform vec3 LC[NL]; uniform float uShield, uFall; varying vec2 vU;
    #define NSH ${NSH}
    void main(){
      vec3 p = vec3(${LM0[0].toFixed(2)} + vU.x * ${LMS[0].toFixed(2)}, .06 + uFall, ${LM0[1].toFixed(2)} + vU.y * ${LMS[1].toFixed(2)}), e = vec3(0.);
      for (int i = 0; i < NL; i++) { vec3 L = LP[i].xyz - p; float d2 = dot(L, L) + 1e-4; L *= inversesqrt(d2); e += LC[i] * LP[i].w / (d2 + .006) * mix(i < NSH ? uShield : 1., 1., smoothstep(.35, .8, -L.y)); }
      vec2 q = abs(vU - .5) * 2.; e *= smoothstep(1., .85, max(q.x, q.y)); // nothing much is left at the edge; fade to it
      gl_FragColor = vec4(e, 1.);
    }`,
})), { frustumCulled: false }))
const LMGLSL = `{ vec2 lu = (vWP.xz - vec2(${LM0[0].toFixed(2)}, ${LM0[1].toFixed(2)})) / vec2(${LMS[0].toFixed(2)}, ${LMS[1].toFixed(2)});
  vec3 E = all(greaterThan(lu, vec2(0.))) && all(lessThan(lu, vec2(1.))) ? texture2D(tLM, lu).rgb : vec3(0.); vLD = E * .55; vLT = E * .45; }`

const LMF = `{ vec2 lu = (vWP.xz - vec2(${LM0[0].toFixed(2)}, ${LM0[1].toFixed(2)})) / vec2(${LMS[0].toFixed(2)}, ${LMS[1].toFixed(2)});
  acc = all(greaterThan(lu, vec2(0.))) && all(lessThan(lu, vec2(1.))) ? texture2D(tLM, lu).rgb : vec3(0.); }`

// ---------------------------------------------------------------- snow on the blades: how much each patch of grass is carrying
// (0..1, 6 cm cells over the field). It builds while it snows; a gust (your stroke, or a hard one in the breeze) or the cloth
// dragging through the grass shakes it off in puffs, and the blades, unloaded, spring back up
const SNN = 192, SNX = (FIELD[1] - FIELD[0]) / SNN, SNZ = (FIELD[3] - FIELD[2]) / SNN
const SL = new Float32Array(SNN * SNN), SLB = new Uint8Array(SNN * SNN * 4)
const snowTex = new THREE.DataTexture(SLB, SNN, SNN, THREE.RGBAFormat, THREE.UnsignedByteType)
snowTex.magFilter = snowTex.minFilter = THREE.LinearFilter

// ================================================================ the meadow
// o: { exclude(x,z), frost (0..1), snowOn (0..1: snow lying on the turf), breeze (m/s), dir (radians, the way it blows),
//      ground: [near, far] olive colours, bokeh: colour, key: { pos, color, intensity }, hemi: [sky, ground, k],
//      gusts: [[t, x0,z0, x1,z1, dur, speed]], pulls: [[t0, t1, cloth, i, j, [dx,dy,dz]]], scarfGsm }
const meadow = ({ scene, camera, renderer, composer }, o = {}) => {
  const LOOP = o.loop ?? 60, exclude = o.exclude || (() => false)
  scene.children.slice().forEach(c => c.isLight && scene.remove(c))
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFShadowMap)
  renderer.domElement.style.touchAction = 'none'
  scene.environment = null
  const G0 = new THREE.Color(o.ground?.[0] ?? 0x20230f), G1 = new THREE.Color(o.ground?.[1] ?? 0x0c0e07)
  const FOG = new THREE.Color(o.fogC ?? G1)
  scene.background = FOG.clone(), scene.fog.color.copy(FOG), (scene.fog.density = o.fogD ?? 0.035)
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
  // and the open sky behind the eye, faint, on the faces the key doesn't reach
  const fill = new THREE.DirectionalLight(o.fill?.[0] ?? 0x9aa0d0, o.fill?.[1] ?? 0.35); fill.position.set(0.6, 2.5, 6), scene.add(fill)

  // ------------------------------------------------ the ground: thatch and roots under the blades, the field's colour further off,
  // the snow lying on it in drifts; it takes the cloth's shadows and the pools of the lights, and fades into the fog
  // (a grid packed tight round the washing and stretched out to the horizon: the snow's surface is real geometry, so it
  // buries the blades from the roots up as it rises)
  const groundG = (() => {
    const N = 320, pos = [], idx = [], f = u => 7.5 * u + 62.5 * Math.pow(u, 7)
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pos.push(f((i / N) * 2 - 1) + MID[0], 0, f((j / N) * 2 - 1) + MID[1])
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; idx.push(a, c, b, b, c, d) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3)), g.setIndex(idx)
    return g
  })()
  const ground = new THREE.Mesh(groundG, lit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), {
    key: 'ground', lmf: LMF, wrap: 0.3, uniforms: { G0: { value: G0 }, tLM: { value: LMT.texture }, frost: { value: o.frost ?? 0 }, uFall: FALL, tDep: { value: depTex } },
    vhead: 'uniform float uFall; varying float vDep;' + NOISE + SNH,
    vert: s => s.replace('#include <beginnormal_vertex>', `
        vec2 gp = position.xz; float h0 = sH(gp), ee = .05; vDep = h0;
        vec3 objectNormal = normalize(vec3(h0 - sH(gp + vec2(ee, 0.)), ee, h0 - sH(gp + vec2(0., ee))));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, h0, position.z);'),
    fhead: 'uniform vec3 G0; uniform float frost; uniform sampler2D tLM; varying float vDep; float gSpk = 0., gSn = 0.; vec3 gE = vec3(0.);',
    frag: s => s.replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p = vWP.xz; float r = length(p - vec2(${MID[0].toFixed(1)}, ${MID[1].toFixed(1)}));
        float n = fb(p * .55 + 3.), n2 = fb(p * 1.6 - 9.), th = fb(p * 18.);
        vec3 c = mix(vec3(.04, .045, .02), G0 * (.6 + .5 * n), smoothstep(1.2, 4.5, r) * .5 + th * .3);
        // the first snow lies in specks and patches on the thatch between the blades; as it deepens they join up and close over
        float tn = .6 * fb(p * 11. + 4.) + .4 * vn(p * 70.), sn = clamp((vDep / .03 - .9 * tn + .15) * 1.8, 0., 1.); sn = sn * sn * (3. - 2. * sn); gSn = sn;
        c = mix(c, vec3(.6, .63, .71) * (.9 + .1 * n2), sn);
        c = mix(c, c * vec3(1.05, 1.1, 1.25) + .03, frost * .3);
        // glitter: a crystal here and there turned just right to the eye
        vec2 gc = floor(p * 90.); float gh = h1(gc), gv = h1(gc + floor(cameraPosition.xz * 9.) * .37);
        gSpk = sn * step(.985, gh) * smoothstep(.6, 1., gv) * smoothstep(9., 3., length(cameraPosition - vWP));
        vec2 lu = clamp((p - vec2(${LM0[0].toFixed(2)}, ${LM0[1].toFixed(2)})) / vec2(${LMS[0].toFixed(2)}, ${LMS[1].toFixed(2)}), 0., 1.); gE = texture2D(tLM, lu).rgb;
        diffuseColor.rgb = c; }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 p = vWP.xz; float e = .01, h0 = fb(p * 7. + 1.), hx = fb((p + vec2(e, 0.)) * 7. + 1.), hz = fb((p + vec2(0., e)) * 7. + 1.);
        vec3 bump = vec3(-(hx - h0) / e, 0., -(hz - h0) / e) * .012 * gSn;
        normal = normalize(normal + (viewMatrix * vec4(bump, 0.)).xyz); }`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb += gSpk * (vec3(.5, .55, .7) + gE * 6.);'),
  }))
  ground.receiveShadow = true, (ground.frustumCulled = false), scene.add(ground)

  // ------------------------------------------------ the posts and the line
  const wood = lit(new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.85 }), {
    key: 'wood', cap: [0.5, 0.8], uniforms: { frost: { value: o.frost ?? 0 } }, fhead: 'uniform float frost;',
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
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.07, POSTH + DIG, 0.07), wood); sh.position.y = (POSTH - DIG) / 2
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.035, 4).rotateY(Math.PI / 4), wood); cap.position.y = POSTH + 0.0175
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0025, 6, 14), new THREE.MeshStandardMaterial({ color: 0x8a8a90, metalness: 0.9, roughness: 0.35 }))
    eye.position.set(k ? -0.045 : 0.045, LINEY - 0.0, 0), eye.rotation.y = Math.PI / 2
    post.add(sh, cap, eye), sh.castShadow = sh.receiveShadow = true, scene.add(post), post.updateMatrixWorld(true)
    EYES.push(eye.getWorldPosition(V()).add(V(k ? -0.012 : 0.012, 0, 0)))
  }
  const LINE = chain(EYES[0], EYES[1], 56, 1.012, 1 / 0.03)
  const at = x => LINE.reduce((b, id) => (Math.abs(P[id * 3] - x) < Math.abs(P[b * 3] - x) ? id : b), LINE[0])
  const rope = tubes(1, LINE.length, 0.0032, 5, lit(new THREE.MeshStandardMaterial({ color: 0xb8ad94, roughness: 0.9 }), { key: 'rope', trans: 0.3, cap: [0.2, 0.7] }))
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
  const pegs = new THREE.InstancedMesh(pegG, lit(new THREE.MeshStandardMaterial({ color: 0xb89a70, roughness: 0.7 }), { key: 'peg', cap: [0.5, 0.85] }), PEGS.length)
  pegs.castShadow = true, (pegs.frustumCulled = false), scene.add(pegs)

  // ------------------------------------------------ the grass: instanced blades over the whole field, thickest round the line
  const QQ = new URLSearchParams(location.search), NB = +(QQ.get('nb') || 240000)
  const blade = new THREE.InstancedBufferGeometry()
  {
    const T = [0, 0.24, 0.48, 0.68, 0.84], pos = [], idx = []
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
      const x = rr(FIELD[0], FIELD[1]), z = rr(FIELD[2], FIELD[3])
      if (exclude(x, z) || POSTS.some(p => Math.abs(x - p.x) < 0.045 && Math.abs(z - p.z) < 0.045)) continue
      // thick round the line, thinning away (the far field is out of focus: there the ground's own colour carries it)
      // (full over the near half of the frame and round the line; thinning only toward the back and the sides)
      const d = Math.hypot(Math.max(0, Math.abs(x) - 2.4), Math.max(0, -1.7 - z, z - 2.6)), rho = Math.max(0.03, Math.exp(-d / 0.8))
      const cl = fbm2(x * 3.1 + 11, z * 3.1 - 4)
      if (rr() > rho * (0.35 + 0.75 * cl)) continue
      const tall = rr() < 0.012, far = 1 + 0.35 * d
      const h = tall ? rr(0.24, 0.34) : (0.075 + 0.085 * Math.pow(rr(), 1.3)) * (0.75 + 0.5 * cl)
      const w = (tall ? rr(0.0018, 0.0026) : rr(0.003, 0.0055) * (h > 0.13 ? 1.1 : 1)) * far
      ip.set([x, z, h, w], n * 4), ib.set([rr(TAU), (tall ? 0.7 : rr(0.65, 1.35)) * (h < 0.1 ? 1.2 : 1), rr(TAU) + (rr() < 0.15 ? 1 : 0) * 0.5, rr()], n * 4)
      n++
    }
    blade.setAttribute('ip', new THREE.InstancedBufferAttribute(ip, 4)), blade.setAttribute('ib', new THREE.InstancedBufferAttribute(ib, 4))
    blade.instanceCount = n
  }
  const grass = new THREE.Mesh(blade, lit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }), {
    key: 'grass', trans: 0.6, wrap: 0.5, spec: [30, 0.0], vl: LMGLSL,
    uniforms: { tWind: { value: windTex }, tLM: { value: LMT.texture }, tSnowL: { value: snowTex }, frost: { value: o.frost ?? 0 }, uFall: FALL, tDep: { value: depTex } },
    vhead: 'attribute vec4 ip, ib; uniform sampler2D tWind, tLM, tSnowL; uniform float uT, uFall; varying float vT, vS, vH, vN1, vN2, vLd, vUp, vAb, vDp, vU2; vec3 gPos;' + NOISE + SNH,
    fhead: 'varying float vT, vS, vH, vN1, vN2, vLd, vUp, vAb, vDp, vU2; uniform float frost;',
    vert: s => s.replace('#include <beginnormal_vertex>', `
        float t = position.y, u = position.x; vec2 root = ip.xy; float h = ip.z, w0 = ip.w, sd = ib.w;
        vec2 wv = texture2D(tWind, (root + ${(WD / 2).toFixed(1)}) / ${WD.toFixed(1)}).xy * .8;
        // the snow lying round it holds the buried part still
        float dep = sH(root), bf = clamp(dep / h, 0., 1.); wv *= 1. - .75 * bf;
        float edge = step(13., ib.z), la = ib.z - edge * 20.;
        vec2 rd = vec2(cos(la), sin(la)); float rest = (.12 + .5 * fract(sd * 7.31)) * (1. + edge * 1.4);
        float sp = length(wv), ph = uT * (4.5 + 3. * fract(sd * 13.7)) + sd * 60. + dot(root, vec2(3.1, 2.3));
        // the snow it carries: each blade takes it (and loses it) at its own point, so a patch whitens and clears blade by
        // blade, not all at once; its weight bows the free part over along its lean
        float SLd = texture2D(tSnowL, (root - vec2(${FIELD[0].toFixed(1)}, ${FIELD[2].toFixed(1)})) / vec2(${(FIELD[1] - FIELD[0]).toFixed(1)}, ${(FIELD[3] - FIELD[2]).toFixed(1)})).r, th = fract(sd * 5.17) * .6;
        float ld = smoothstep(th, th + .3, SLd) * (1. - bf);
        vec2 b = rd * (rest + ld * .55 / ib.y) + wv * (.42 / ib.y) * (1. - .35 * ld);
        float bl = length(b); vec2 D = bl > 1e-4 ? b / bl : rd;
        b += D * sin(ph) * (.03 + .09 * sp) * (1. - .6 * ld) / ib.y + vec2(-D.y, D.x) * sin(ph * 1.3 + 2.) * .04 * sp;
        float ang = clamp(length(b), 1e-3, 1.5); D = b / max(length(b), 1e-4);
        float a = ang * t, px = (1. - cos(a)) / ang * h, py = sin(a) / ang * h;
        vec3 Dd = vec3(D.x, 0., D.y), tang = Dd * sin(a) + vec3(0., cos(a), 0.);
        vec3 Sv = vec3(cos(ib.x), 0., sin(ib.x)); Sv = normalize(Sv - tang * dot(Sv, tang) + vec3(1e-4, 0., 0.));
        float w = w0 * pow(max(1. - t, 0.), .55) * (1. + .25 * sin(t * 3.14159)) + w0 * ld * .4 * smoothstep(.45, .9, t) * (1. - smoothstep(.9, 1., t));
        vec3 objectNormal = normalize(cross(Sv, tang) + Sv * u * .5); vUp = normalize(cross(Sv, tang)).y;
        gPos = vec3(root.x, 0., root.y) + Dd * px + vec3(0., py, 0.) + Sv * u * w;
        vT = t; vS = sd; vH = h; vN1 = fb(root * 4. + 2.); vN2 = fb(root * 9.); vLd = ld; vAb = gPos.y - dep; vDp = dep; vU2 = u;
      `).replace('#include <begin_vertex>', 'vec3 transformed = gPos;'),
    frag: s => s.replace('#include <color_fragment>', `#include <color_fragment>
      { float t = vT;
        vec3 base = vec3(.03, .045, .012), mid = mix(vec3(.12, .2, .05), vec3(.2, .23, .07), fract(vS * 3.7)), tip = mix(vec3(.24, .23, .09), vec3(.16, .21, .07), fract(vS * 5.3));
        vec3 c = mix(base, mid, smoothstep(0., .45, t)); c = mix(c, tip, smoothstep(.55, 1., t) * (.4 + .6 * fract(vS * 11.1)));
        c *= .75 + .45 * vN1;
        // hoarfrost: needles growing on the upper half and the tips, a rime that catches the light
        float fr = frost * smoothstep(.4, .95, t) * step(.35, fract(vS * 17.3));
        c = mix(c, vec3(.5, .55, .66), fr * .75); lSpec *= .5 + fr * 1.5;
        // snow sits only on the side of the blade that faces up, where it's bowed over (an upright or edge-on blade sheds it),
        // in clumps along it
        float up = gl_FrontFacing ? vUp : -vUp, cl = vn(vec2(t * 9. + vS * 70., vS * 31.));
        float sn = vLd * smoothstep(.05, .5, up) * smoothstep(.15, .5, t) * smoothstep(.15, .7, cl + .3 * vLd);
        // and where it comes out of the snow, the snow banked against it and frosting it
        float gc = smoothstep(.012, .035, vDp); sn = max(sn, smoothstep(.02, .0, vAb) * gc * .85);
        // the snow lying lights the grass from below: blades over it are never as dark as over bare ground
        totalEmissiveRadiance += c * vec3(.8, .85, 1.) * (.08 * gc + .03 * smoothstep(.0, .012, vDp)) * (1. - .5 * t);
        c = mix(c, vec3(.62, .65, .73) * (.9 + .1 * vN2), clamp(sn * 1.1, 0., .85)); lTrans *= 1. - sn * .8;
        // a blade narrower than a pixel stands for what's round it too: lean it toward the ground behind (else each one
        // snaps all-dark or all-white against the snow, a salt-and-pepper no eye sees)
        float px = 2. / max(fwidth(vU2), 1e-4), sub = 1. - clamp(px * .7, 0., 1.);
        c = mix(c, mix(vec3(.05, .055, .03), vec3(.6, .63, .71), smoothstep(.01, .03, vDp)), sub * .6);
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
      if (P[o3 + 1] < 0.07) { P[o3 + 1] = 0.07; PP[o3] = lerp(PP[o3], P[o3], 0.3), (PP[o3 + 2] = lerp(PP[o3 + 2], P[o3 + 2], 0.3)) }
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
        if (Math.abs(hit.x) < WD / 2 - 0.3 && Math.abs(hit.z) < WD / 2 - 0.3) gust(last.x, last.y, hit.x, hit.z, (hit.x - last.x) / dtt, (hit.z - last.y) / dtt)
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

  // ------------------------------------------------ the camera: 46° above, the washing framed whatever the screen's shape
  const EL = (46 * Math.PI) / 180, TGT = V(0, o.tgtY ?? 0.3, 0.06)
  const frame = (t, p) => {
    const az = (o.az ?? 0.2) + 0.035 * Math.sin(p * TAU), d = (o.dist ?? 7.1) * Math.max(1, Math.pow(1 / camera.aspect, 0.92))
    camera.position.set(TGT.x + Math.sin(az) * Math.cos(EL) * d, TGT.y + Math.sin(EL) * d, TGT.z + Math.cos(az) * Math.cos(EL) * d)
    camera.lookAt(TGT), camera.updateProjectionMatrix()
  }

  // ------------------------------------------------ snow, carried by the same wind (o.flakes: how many)
  const flakes = o.flakes ? (() => {
    const N = o.flakes, B = [FIELD[0] + 1, FIELD[1] - 1, FIELD[2] + 1, FIELD[3] - 0.5, 3.2], pos = new Float32Array(N * 3), col = new Float32Array(N * 3), sd = new Float32Array(N), vel = new Float32Array(N)
    seed(77)
    const spawn = (i, y) => { pos.set([rr(B[0], B[1]), y ?? B[4], rr(B[2], B[3])], i * 3), (sd[i] = rr()), (vel[i] = rr(0.45, 0.95)) }
    let par = 0
    for (let i = 0; i < N; i++) spawn(i, rr(0, B[4]))
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)), g.setAttribute('color', new THREE.BufferAttribute(col, 3)), g.setAttribute('sd', new THREE.BufferAttribute(sd, 1))
    const m = new THREE.ShaderMaterial({
      uniforms: { res: U.res, size: { value: o.flakeSize ?? 0.011 } }, transparent: true, depthWrite: false, vertexColors: true,
      vertexShader: `attribute float sd; uniform vec2 res; uniform float size; varying vec3 vC; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; vC = color;
          gl_PointSize = clamp(size * (.6 + sd * .8) * res.y / -mv.z, 1.5, res.y * .02); vA = smoothstep(.0, .12, position.y); }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC, vA * smoothstep(.5, .1, r)); }`,
    })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false, scene.add(pts)
    const w = [0, 0], amb = new THREE.Color(o.flakeAmb ?? 0x8a90b0)
    return { pts, step: dt => {
      par ^= 1
      for (let i = 0; i < N; i++) {
        const o3 = i * 3, x = pos[o3], y = pos[o3 + 1], z = pos[o3 + 2], s = sd[i]; wind(x, z, w)
        const hf = clamp(y / 0.6, 0.25, 1.1), sw = Math.sin(now * (1.3 + s) + s * 40) * 0.12
        pos[o3] = x + (w[0] * hf * 0.9 + sw) * dt, (pos[o3 + 1] = y - vel[i] * dt), (pos[o3 + 2] = z + (w[1] * hf * 0.9 + Math.cos(now * (1.1 + s) + s * 30) * 0.12) * dt)
        if (pos[o3 + 1] < snowAt(pos[o3], pos[o3 + 2]) + 0.01 + 0.05 * s || pos[o3] < B[0] - 0.5 || pos[o3] > B[1] + 0.5 || pos[o3 + 2] < B[2] - 0.5 || pos[o3 + 2] > B[3] + 0.5) spawn(i)
        if ((i & 1) !== par) continue
        let r = amb.r, gg = amb.g, b = amb.b
        for (let k = 0; k < NL; k++) { const L = LP[k], dx = L.x - pos[o3], dy = L.y - pos[o3 + 1], dz = L.z - pos[o3 + 2], a = L.w / (dx * dx + dy * dy + dz * dz + 0.01) * 0.25; r += LC[k].r * a, (gg += LC[k].g * a), (b += LC[k].b * a) }
        col[o3] = r, (col[o3 + 1] = gg), (col[o3 + 2] = b)
      }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true
    } }
  })() : null

  // ------------------------------------------------ the snow on the blades, and what a gust takes off: clumps dropping from the
  // blades, and loose powder lifted off the surface and streamed along it low (spindrift)
  seed(4242)
  const SR = new Float32Array(SNN * SNN) // some patches catch more than others
  for (let j = 0; j < SNN; j++) for (let i = 0; i < SNN; i++) SR[j * SNN + i] = 0.45 + 1.1 * fbm2((FIELD[0] + i * SNX) * 1.3, (FIELD[2] + j * SNZ) * 1.3) + rr(-0.05, 0.05)
  const SHK = new Float32Array(WN * WN), RATE = o.snowRate ?? 0.035
  const NPF = 9000, pf = new Float32Array(NPF * 3), pv = new Float32Array(NPF * 3), pa = new Float32Array(NPF).fill(1), pk = new Float32Array(NPF), pl = new Float32Array(NPF).fill(1)
  let pfi = 0
  const shed = (x, y, z, k) => { // k 0: powder, 1: a clump off a blade
    const i = pfi++ % NPF, w = wind(x, z, [0, 0]); pa[i] = 0, (pk[i] = k), (pl[i] = k ? rr(0.6, 1.1) : rr(1.0, 2.4))
    pf.set([x, y, z], i * 3)
    if (k) pv.set([w[0] * 0.3 + rr(-0.1, 0.1), rr(-0.1, 0.25), w[1] * 0.3 + rr(-0.1, 0.1)], i * 3)
    else pv.set([w[0] * 0.6, rr(0.15, 0.8), w[1] * 0.6], i * 3)
  }
  const pfG = new THREE.BufferGeometry(); pfG.setAttribute('position', new THREE.BufferAttribute(pf, 3)), pfG.setAttribute('age', new THREE.BufferAttribute(pa, 1)), pfG.setAttribute('kind', new THREE.BufferAttribute(pk, 1))
  const puffs = new THREE.Points(pfG, new THREE.ShaderMaterial({
    uniforms: { res: U.res, tLM: { value: LMT.texture } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float age, kind; uniform vec2 res; uniform sampler2D tLM; varying float vA; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(mix(.028 * (1. + age * 1.6), .016, kind) * res.y / -mv.z, 1.5, res.y * .04);
        vA = step(age, 1.) * mix(.05 * smoothstep(0., .15, age) * (1. - age) * (1. - age), .7 * (1. - pow(age, 4.)), kind);
        vec2 lu = (position.xz - vec2(${LM0[0].toFixed(2)}, ${LM0[1].toFixed(2)})) / vec2(${LMS[0].toFixed(2)}, ${LMS[1].toFixed(2)});
        vC = vec3(.5, .54, .66) + texture2D(tLM, clamp(lu, 0., 1.)).rgb * 1.2; }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC, vA * smoothstep(.5, .05, r)); }`,
  }))
  puffs.frustumCulled = false, scene.add(puffs)
  // the powder also drawn as streaks along its flight (what the eye sees of snow blowing: lines, not dots)
  const stA = new Float32Array(NPF * 6), stL = new Float32Array(NPF * 2), stG = new THREE.BufferGeometry()
  stG.setAttribute('position', new THREE.BufferAttribute(stA, 3)), stG.setAttribute('al', new THREE.BufferAttribute(stL, 1))
  const streaks = new THREE.LineSegments(stG, new THREE.ShaderMaterial({
    uniforms: { tLM: { value: LMT.texture } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float al; uniform sampler2D tLM; varying float vA; varying vec3 vC;
      void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); vA = al;
        vec2 lu = (position.xz - vec2(${LM0[0].toFixed(2)}, ${LM0[1].toFixed(2)})) / vec2(${LMS[0].toFixed(2)}, ${LMS[1].toFixed(2)});
        vC = vec3(.5, .54, .66) + texture2D(tLM, clamp(lu, 0., 1.)).rgb * 1.2; }`,
    fragmentShader: 'varying float vA; varying vec3 vC; void main(){ gl_FragColor = vec4(vC, vA); }',
  }))
  streaks.frustumCulled = false, (streaks.userData.noDepth = true), scene.add(streaks)
  const seen = (x, z) => Math.abs(x) < 4.6 && z > -6 && z < 3.4
  const stepSnow = dt => {
    const fall = FALL.value, loose = smooth(fall / 0.012), cap = smooth((fall - 0.008) / 0.05) // powder to lift once there's some lying; the blades carry no more than has fallen
    let spawned = 0, drift = 0
    for (let j = 0; j < WN; j++) for (let i = 0; i < WN; i++) { // how hard each bit of grass is being shaken, and the powder the gusts lift
      const k = j * WN + i, p = Math.hypot(PX[k], PZ[k]), w = Math.hypot(WX[k], WZ[k])
      SHK[k] = smooth((p - 0.9) / 2.4) * 1.6 + smooth((w - 2.4) / 2) * 0.4
      const x = -WD / 2 + (i + 0.5) * WH, z = -WD / 2 + (j + 0.5) * WH, ex = Math.max(w - 2.3, (p - 0.8) * 0.9)
      if (ex <= 0 || !loose || !seen(x, z)) continue
      for (let n = ex * 16 * dt * loose; n > 0 && drift < 140; n--) if (n >= 1 || rr() < n) { const sx = x + rr(-WH / 2, WH / 2), sz = z + rr(-WH / 2, WH / 2); shed(sx, snowAt(sx, sz) + rr(0.003, 0.02), sz, 0), drift++ }
    }
    for (let j = 0; j < SNN; j++) for (let i = 0; i < SNN; i++) {
      const k = j * SNN + i, x = FIELD[0] + (i + 0.5) * SNX, z = FIELD[2] + (j + 0.5) * SNZ, sh = bil(SHK, x, z), L = SL[k]
      const loss = L * Math.min(0.5, sh * 0.9 * dt)
      SL[k] = L - loss + RATE * SR[k] * dt * Math.max(0, cap - L)
      if (loss > 0.0015 && spawned < 120 && seen(x, z) && rr() < loss * 22) shed(x + rr(-SNX, SNX), snowAt(x, z) + rr(0.015, 0.09), z + rr(-SNZ, SNZ), 1), spawned++
    }
    for (const c of CLOTHS) for (const id of c.ids) { // the cloth dragging through the grass knocks it off
      const o3 = id * 3; if (P[o3 + 1] > fall + 0.12) continue
      const i = Math.floor((P[o3] - FIELD[0]) / SNX), j = Math.floor((P[o3 + 2] - FIELD[2]) / SNZ); if (i < 1 || j < 1 || i >= SNN - 1 || j >= SNN - 1) continue
      const v = Math.hypot(P[o3] - PP[o3], P[o3 + 2] - PP[o3 + 2]) / SUBDT, f = Math.min(1, v * dt * 6)
      for (const k of [j * SNN + i, j * SNN + i + 1, (j + 1) * SNN + i]) { if (SL[k] > 0.15 && rr() < f * SL[k]) shed(P[o3], fall + 0.05, P[o3 + 2], 1); SL[k] *= 1 - f }
      if (loose && rr() < f * 0.5) shed(P[o3], fall + 0.01, P[o3 + 2], 0)
    }
    for (let k = 0; k < SNN * SNN; k++) SLB[k * 4] = SL[k] * 255
    snowTex.needsUpdate = true
    const w = [0, 0]
    for (let i = 0; i < NPF; i++) {
      if (pa[i] >= 1) continue
      const o3 = i * 3, gy = snowAt(pf[o3], pf[o3 + 2]); wind(pf[o3], pf[o3 + 2], w)
      if (pk[i]) { // a clump: drops, the air only nudging it
        pv[o3] += (w[0] * 0.3 - pv[o3]) * 1.5 * dt, (pv[o3 + 1] += (-1.4 - pv[o3 + 1]) * 5 * dt), (pv[o3 + 2] += (w[1] * 0.3 - pv[o3 + 2]) * 1.5 * dt)
      } else { // powder: carried with the wind (slower down by the surface), tumbling, settling slowly
        const hf = clamp((pf[o3 + 1] - gy) / 0.2, 0.35, 1.1)
        pv[o3] += (w[0] * hf - pv[o3]) * 4 * dt, (pv[o3 + 1] += ((-0.22 - pv[o3 + 1]) * 2.5 + rr(-2.5, 2.5)) * dt), (pv[o3 + 2] += (w[1] * hf - pv[o3 + 2]) * 4 * dt)
      }
      pf[o3] += pv[o3] * dt, (pf[o3 + 1] += pv[o3 + 1] * dt), (pf[o3 + 2] += pv[o3 + 2] * dt), (pa[i] += dt / pl[i])
      if (pf[o3 + 1] < gy) { // reached the surface: a clump sinks in; powder skips on (and is spent sooner)
        pf[o3 + 1] = gy
        if (pk[i]) pa[i] = 1; else (pv[o3 + 1] = Math.abs(pv[o3 + 1]) * 0.35 + rr(0.1)), (pa[i] += 0.08)
      }
    }
    for (let i = 0; i < NPF; i++) {
      const o3 = i * 3, o6 = i * 6, a = pa[i] < 1 && !pk[i] ? 0.5 * smooth(pa[i] / 0.1) * (1 - pa[i]) : 0
      stL[i * 2] = a, (stL[i * 2 + 1] = 0)
      if (!a) continue
      stA[o6] = pf[o3], (stA[o6 + 1] = pf[o3 + 1]), (stA[o6 + 2] = pf[o3 + 2])
      stA[o6 + 3] = pf[o3] - pv[o3] * 0.08, (stA[o6 + 4] = pf[o3 + 1] - pv[o3 + 1] * 0.08), (stA[o6 + 5] = pf[o3 + 2] - pv[o3 + 2] * 0.08)
    }
    stG.attributes.position.needsUpdate = stG.attributes.al.needsUpdate = true
    pfG.attributes.position.needsUpdate = pfG.attributes.age.needsUpdate = pfG.attributes.kind.needsUpdate = true
  }

  // ------------------------------------------------ the lens: focused on the washing. (The depth is drawn without the grass,
  // the snow or the glows — the depth material doesn't know how they move — so they take the depth of what's behind them)
  const dof = new BokehPass(scene, camera, { focus: 7, aperture: o.aperture ?? 0.0017, maxblur: 0.01 }); if (!QQ.has('nodof')) composer.insertPass(dof, 1)
  const dofR = dof.render.bind(dof), hide = []
  dof.render = (...a) => {
    scene.traverse(c => c.visible && (c === grass || c.isPoints || c.isSprite || c.userData.noDepth) && hide.push(c)), hide.forEach(c => (c.visible = false))
    dofR(...a), hide.forEach(c => (c.visible = true)), (hide.length = 0)
  }
  const FOC = V(0, 0.75, -0.3)

  // ------------------------------------------------ per frame
  let lt = 0, first = true
  const tmpV = Array.from({ length: LINE.length }, () => V()), frV = FR.map(s => s.map(() => V())), tv = V(), qq = new THREE.Quaternion(), mm = new THREE.Matrix4()
  const update = (t, p) => {
    now = t
    let dt = first ? 1 / 60 : clamp(t - lt, 0, 1 / 20)
    if (dt < 0.002 && !first) dt = 0; else lt = t // a frame drawn twice at (almost) the same time doesn't step
    if (first) { first = false; stepWind(t, 1 / 60); aero(t), aeroDrag(); for (let k = 0; k < 360; k++) solve(1 / 180) } // settle
    frame(t, p), (dof.uniforms.focus.value = camera.position.distanceTo(FOC))
    renderer.setRenderTarget(LMT), renderer.render(lmScene, lmCam), renderer.setRenderTarget(null)
    if (dt > 0) {
      if (REC || now - lastUser > 7) script(t, dt)
      stepWind(t, dt)
      const n = Math.max(1, Math.min(6, Math.ceil(dt * 180)))
      aero(t), aeroDrag()
      for (let k = 0; k < n; k++) solve(dt / n)
      FALL.value += (DMAX - FALL.value) * (1 - Math.exp(-dt / TFALL)), (CAP.value = 0.9 * smooth(FALL.value / 0.03))
      if (flakes) flakes.step(dt)
      stepSnow(dt)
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
  return { update, key, hemi, grass, ground, flakes, dof, puffs }
}

// three geometries into one (positions, normals only)
function mergeG3(gs) {
  const pos = [], nor = [], idx = []; let b = 0
  for (const g0 of gs) { const g = g0.index ? g0 : g0; const p = g.attributes.position.array, n = g.attributes.normal.array; pos.push(...p), nor.push(...n); for (const i of g.index.array) idx.push(i + b); b += p.length / 3 }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)), g.setIndex(idx); return g
}

// ================================================================ the piece

const LOOP = 60
// the bags stand in a ring round the line (an ellipse, wide enough to pass outside the posts), each turned to face the middle
const BAGS = []
for (let k = 0; k < NSH; k++) {
  const a = ((k + 0.5) / NSH) * TAU + (hash(k * 2.3) - 0.5) * 0.08, x = 1.38 * Math.cos(a) + (hash(k * 3.1) - 0.5) * 0.04, z = -0.28 + 1.12 * Math.sin(a) + (hash(k * 5.7) - 0.5) * 0.04
  BAGS.push([x, z, -a + Math.PI / 2 + (hash(k) - 0.5) * 0.3])
}
const BW = 0.11, BD = 0.08, BH = 0.18

go('luminarias', ({ scene, camera, renderer, composer }) => {
  const haze = new THREE.Color(C.haze); SHIELD.value = 0.22
  const m = meadow({ scene, camera, renderer, composer }, {
    loop: LOOP, frost: 0.15, snowOn: 1, breeze: 1.0, flakes: 11000, flakeSize: 0.013, flakeAmb: 0x9098b8,
    exclude: (x, z) => BAGS.some(([a, b]) => Math.abs(x - a) < 0.08 && Math.abs(z - b) < 0.08),
    key: { pos: V(0.9, 4.6, -2.0), color: haze.clone().lerp(new THREE.Color(0xb0b8ff), 0.4).getHex(), intensity: 16, angle: 0.6 },
    hemi: [0x4a5288, 0x30323a, 0.8], fill: [0xc4c4dc, 0.5], ground: [0x3e4428, 0x14160d], fogC: 0x1a1f1c, fogD: 0.035,
    gusts: [[6, -2, -1, 1.8, 1.2, 1.0, 6], [17, 1.8, 1.6, -1.6, -1.4, 1.1, 6.5], [29.5, -1.9, 0.6, 1.9, 0.2, 0.9, 7], [44, 0.6, 2, -0.6, -2, 1.0, 6], [55, 2, -0.6, -2, 0.9, 1.2, 5.5]],
    pulls: [[24, 26.5, 'S', 2, -1, [0.38, 0.28, 0.42]], [38, 40.2, 'A', 0, -1, [-0.18, 0.3, 0.45]], [50, 51.5, 'B', -1, -1, [0.12, 0.2, 0.42]]],
  })

  // the bags: four creased walls and a folded cuff, kraft-white paper; a star punched in the face; sand, a tea light
  const bagG = (() => {
    const g = new THREE.CylinderGeometry(0.5, 0.47, 1, 4, 6, true).rotateY(Math.PI / 4).translate(0, 0.5, 0), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const cr = 0.025 * Math.sin(y * 19 + x * 7) * (1 - Math.abs(Math.abs(x) - Math.abs(z)) * 1.2); p.setXYZ(i, x * (1 + cr), y, z * (1 + cr)) }
    g.computeVertexNormals(); return g
  })()
  const paper = lit(new THREE.MeshStandardMaterial({ color: 0xefe3cc, roughness: 0.9, side: THREE.DoubleSide }), {
    key: 'bag', trans: 2.2, wrap: 0.5, spec: [6, 0.0], noShield: true,
    uniforms: { snowOn: { value: 0.55 } }, fhead: 'uniform float snowOn; varying vec3 vOP;', vhead: 'varying vec3 vOP;',
    vert: s => s.replace('#include <begin_vertex>', '#include <begin_vertex>\n vOP = position;'),
    frag: s => s.replace('#include <color_fragment>', `#include <color_fragment>
      { // paper fibre, a darker band where the cuff folds over, damp at the foot where the snow wets it
        diffuseColor.rgb *= .9 + .12 * vn(vOP.xy * vec2(40., 90.)) + .05 * vn(vOP.zy * 300.);
        diffuseColor.rgb *= 1. - .25 * smoothstep(.83, .86, vOP.y) * (1. - smoothstep(.9, .92, vOP.y));
        lTrans *= mix(1., .35, smoothstep(.84, .87, vOP.y)); lTint = vec3(1., .78, .5);
        diffuseColor.rgb *= 1. - .3 * (1. - smoothstep(.0, .12, vOP.y)); lTrans *= .4 + .6 * smoothstep(.0, .25, vOP.y);
        // the punched star on the faces that look along z (front and back): the flame's light straight through
        vec2 q = vec2(abs(vOP.z) > abs(vOP.x) ? vOP.x : vOP.z, vOP.y - .5) / vec2(.5, .5) * vec2(1., 1.6);
        float a = atan(q.y, q.x), r = length(q), st = .2 * (.55 + .45 * cos(5. * a)) ;
        holeK = smoothstep(st + .02, st - .01, r) * step(abs(abs(vOP.z) > abs(vOP.x) ? vOP.z : vOP.x), .9);
      }`).replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb += holeK * vec3(1., .62, .3) * 1.8 * uFl;').replace('void main() {', 'uniform float uFl; void main() { float holeK = 0.;'),
  })
  paper.userData.u.uFl = { value: 1 }
  const bags = new THREE.InstancedMesh(bagG, paper, NSH), sand = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), lit(new THREE.MeshStandardMaterial({ color: 0x9a8466, roughness: 1 }), { key: 'sand' }), NSH)
  const mm = new THREE.Matrix4(), qq = new THREE.Quaternion()
  BAGS.forEach(([x, z, a], k) => {
    qq.setFromEuler(new THREE.Euler(0, a, 0))
    bags.setMatrixAt(k, mm.compose(V(x, 0.0, z), qq, V(BW, BH * (0.9 + 0.2 * hash(k * 9.1)), BD)))
    sand.setMatrixAt(k, mm.compose(V(x, 0.0, z), qq, V(BW * 0.9, 0.025, BD * 0.9)))
  })
  bags.castShadow = true, (bags.receiveShadow = false), scene.add(bags, sand)
  const warm = new THREE.Color(1, 0.6, 0.28)
  const halos = BAGS.map(() => { const h = halo(warm, 0.1, 0.25); scene.add(h); return h })
  const w = [0, 0], G = BAGS.map(() => 0)

  // the string of lights: old-fashioned glass bulbs, red, green, blue, amber and the solstice's magenta, on a dark green flex
  // swagged from post-top to post-top in front of the washing; it swings on the wind, knocks against the cloth, and wears
  // a line of snow along its top
  const NBU = NL - NSH, PAL = [0xff2a14, 0x22ff4a, 0x2a56ff, 0xffa21c, C.accent].map(c => new THREE.Color(c))
  const CW = chain(V(-POSTX + 0.04, POSTH - 0.03, POSTZ + 0.05), V(POSTX - 0.04, POSTH - 0.03, POSTZ + 0.05), 2 * NBU + 3, 1.12, 1 / 0.004)
  const BU = []
  for (let k = 0; k < NBU; k++) {
    const a = CW[2 + 2 * k], b = particle(P[a * 3], P[a * 3 + 1] - 0.03, P[a * 3 + 2] + 0.005, 1 / 0.012)
    link(a, b, 1, 0.03), SPH.push([b, 0.026]), DRAG.push([b, 0.0011]), BU.push([a, b])
  }
  CW.forEach(id => SPH.push([id, 0.014]))
  const flexM = lit(new THREE.MeshStandardMaterial({ color: 0x0c2414, roughness: 0.5 }), { key: 'flex', spec: [40, 0.3], cap: [0.3, 0.8] })
  const flex = tubes(1, CW.length, 0.0022, 5, flexM); flex.castShadow = true, scene.add(flex)
  const bulbG = new THREE.LatheGeometry([[0, 0], [0.0075, 0.004], [0.0118, 0.016], [0.0108, 0.03], [0.0062, 0.041], [0, 0.047]].map(([x, y]) => new THREE.Vector2(x, -y)), 14)
  const bulbs = new THREE.InstancedMesh(bulbG, new THREE.MeshBasicMaterial({ color: 0xffffff }), NBU)
  const socks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0062, 0.0072, 0.016, 10).translate(0, 0.006, 0), lit(new THREE.MeshStandardMaterial({ color: 0x0e2a16, roughness: 0.5 }), { key: 'socket', cap: [0.5, 0.9] }), NBU)
  bulbs.frustumCulled = socks.frustumCulled = false, (socks.castShadow = true), scene.add(bulbs, socks)
  const glows = BU.map((_, k) => { const h = halo(PAL[k % PAL.length], 0.15, 0.5); scene.add(h); return h })
  const cwp = CW.map(() => V()), ba = V(), bb = V(), dn = V(), Y = V(0, 1, 0), q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), col = new THREE.Color(), ONE = V(1, 1, 1)

  return (t, p) => {
    m.update(t, p)
    let mean = 0
    BAGS.forEach(([x, z], k) => {
      wind(x, z, w); const sp = Math.hypot(w[0], w[1])
      G[k] = Math.max(G[k] * 0.98, smooth((sp - 2.5) / 3))
      const fl = (0.85 + 0.08 * Math.sin(t * 8.3 + k * 1.9) + 0.07 * Math.sin(t * 19.1 + k * 4.4) + 0.05 * (hash(Math.floor(t * 12) + k * 13) - 0.5)) * (1 - 0.6 * G[k])
      LP[k].set(x, Math.max(0.05, FALL.value + 0.03), z, 0.05 * fl), LC[k].copy(warm), (mean += fl / NSH)
      halos[k].position.set(x, 0.14, z), (halos[k].material.opacity = 0.18 * fl)
    })
    paper.userData.u.uFl.value = mean
    CW.forEach((id, k) => ppos(id, cwp[k])), flex.set([cwp])
    BU.forEach(([a, b], k) => {
      ppos(a, ba), ppos(b, bb), dn.subVectors(bb, ba).normalize(), q.setFromUnitVectors(Y.set(0, -1, 0), dn), Y.set(0, 1, 0)
      // each bulb breathes slowly on its own, and a soft chase runs along the string now and then
      const tw = 0.72 + 0.18 * Math.sin(t * 0.9 + k * 2.4) + 0.25 * Math.max(0, Math.sin(t * 1.6 - k * 0.55)) ** 6
      M4.compose(ba.clone().addScaledVector(dn, 0.012), q, ONE), socks.setMatrixAt(k, M4)
      M4.compose(ba.clone().addScaledVector(dn, 0.018), q, ONE), bulbs.setMatrixAt(k, M4)
      bulbs.setColorAt(k, col.copy(PAL[k % PAL.length]).multiplyScalar(2.2 * tw).lerp(new THREE.Color(1, 1, 1).multiplyScalar(2.2 * tw), 0.18))
      const c = ba.clone().addScaledVector(dn, 0.04)
      glows[k].position.copy(c), (glows[k].material.opacity = 0.38 * tw)
      LP[NSH + k].set(c.x, c.y, c.z, 0.016 * tw), LC[NSH + k].copy(PAL[k % PAL.length])
    })
    socks.instanceMatrix.needsUpdate = bulbs.instanceMatrix.needsUpdate = true, (bulbs.instanceColor.needsUpdate = true)
  }
}, { loop: LOOP, blend: 1.5, parallax: 0, drift: 0, bloom: 0.38, fog: 0.035, poster: 0.42, dpr: 1 })
