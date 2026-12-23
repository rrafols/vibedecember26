// a · ice storm: a street the morning-before-dawn after a night of freezing rain, the power out since midnight.
// Rain falls at −2 °C and freezes where it lands: every twig is cased in clear ice, icicles hang from the undersides of the
// branches, the gutters, the sills, the fences, the cars and the wires; the thin branches bow under the load and the birches
// are bent to the ground. The lines sag deep under their ice and gallop in the wind (the slow up-and-down a coat of ice
// gives a wire); a limb has come down on the primary and arcs, the flash lighting the clouds blue-green, as other
// transformers go all over town. A crew is out: a bucket truck at the pole, its beacons turning. Day 19, nineteen lights:
// thirteen candles in the windows of the dark houses, the truck's two beacons, its two headlights, the lineman's flood, the arc.
import { go, THREE, U, TAU, REC, pointer } from '../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js'
import { mergeGeometries as mergeG } from 'three/addons/utils/BufferGeometryUtils.js'

// ---- the kit: seeded randomness, a transform helper, soft glow sprites
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let sd = 7
const rr = (a = 1, b) => { sd = (sd * 16807) % 2147483647; const u = (sd - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
const seed = s => (sd = s)
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lerp = (a, b, t) => a + (b - a) * t
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? V(s, s, s) : s)
let GT = null
const glowTex = () => {
  if (GT) return GT
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,1)'), r.addColorStop(0.15, 'rgba(255,255,255,.55)'), r.addColorStop(0.45, 'rgba(255,255,255,.12)'), r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r, g.fillRect(0, 0, 128, 128); return (GT = new THREE.CanvasTexture(c))
}
const halo = (color, size = 1, o = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s }

const LOOP = 60, NL = 19, NW = 13, ICEW = 0.007 // nineteen lights, thirteen of them candles; the ice on every twig (m)
const Q = new URLSearchParams(location.search), DBG = Q.has('dbg')
const ROAD = 4, PZ = -5.4, POLES = [-135, -90, -45, 0, 45, 90, 135] // road half-width, the pole line, the poles
const W1 = (TAU * 24) / LOOP // the wires gallop at 0.4 Hz (and their second mode at 0.6)
const flick = (t, i) => 0.78 + 0.1 * Math.sin((t * TAU * 131) / LOOP + i * 7.1) + 0.07 * Math.sin((t * TAU * 73) / LOOP + i * 3.3) + 0.05 * Math.sin((t * TAU * 229) / LOOP + i * 1.7)
// the arc on the line (start, length), and the flashes elsewhere in town (start, length, direction)
const ARC = [[19.4, 1.9], [23.2, 0.8], [35.6, 2.6], [41.2, 0.6]]
const SKYF = [[5.5, 1.5, [-0.8, 0.22, -0.5]], [11.2, 0.9, [0.6, 0.15, -0.8]], [47.5, 1.7, [0.9, 0.25, 0.3]], [55.4, 1.1, [-0.3, 0.18, 0.95]]]
const pulse = (t, t0, d, k) => { const u = (t - t0) / d; if (u < 0 || u > 1) return 0; return smooth(u / 0.04) * (1 - smooth((u - 0.8) / 0.2)) * (0.15 + 0.85 * Math.pow(hash(Math.floor(t * 22) + k * 31.7), 0.6)) * (hash(Math.floor(t * 6) + k * 7.3) < 0.25 ? 0.15 : 1) }
const arcI = t => ARC.reduce((s, [t0, d], k) => Math.max(s, pulse(t, t0, d, k)), 0)
const skyI = t => SKYF.reduce((s, [t0, d], k) => (pulse(t, t0, d, k + 9) > s.i ? { i: pulse(t, t0, d, k + 9), d: SKYF[k][2] } : s), { i: 0, d: [0, 1, 0] })

// the twig the film opens on, and the shots: from, to (eye and target), lens; the first one a macro, the depth of field on
let TW = V(-8.6, 3.0, 5.0), TD = V(-1, 0, 0) // (moved in front of a candle-lit window once the houses are built)
const SHOTS = [
  { t: [0, 15], p: [[-8.585, 3.035, 5.165], [-8.63, 3.02, 5.15]], l: [[-8.6, 2.995, 5.0], [-8.6, 2.995, 5.0]], fov: 34, near: 0.004, dof: 1 },
  { t: [15, 30], p: [[-34, 0.5, 1.6], [-27, 0.62, 1.1]], l: [[6, 3.2, -2.5], [6, 3.6, -2.5]], fov: 42 },
  { t: [30, 45], p: [[10.5, 1.3, 0.8], [13.5, 1.5, -0.2]], l: [[23, 6.5, -7], [23, 7.2, -7]], fov: 50 },
  { t: [45, 60], p: [[-21, 1.4, 9.6], [-14, 1.6, 8.6]], l: [[1, 2.6, 17], [2, 2.6, 17]], fov: 45 },
]

go('ice storm', ({ scene, camera, renderer, composer }) => {
  scene.children.slice().forEach(c => c.isLight && scene.remove(c))
  camera.far = 1500
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFShadowMap), (renderer.transmissionResolutionScale = 0.75)
  const FOGC = new THREE.Color(0.016, 0.016, 0.02)
  scene.background.copy(FOGC), scene.fog.color.copy(FOGC), (scene.fog.density = 0.016)
  const hemi = new THREE.HemisphereLight(0x3a3842, 0x16161a, 0.5); scene.add(hemi)

  // an environment to reflect: the overcast lit from beneath by the town beyond (the power is out only here), snow below
  {
    const es = new THREE.Scene()
    es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 vD; void main(){ float h = vD.y; vec3 c = h > 0. ? mix(vec3(.07, .05, .042), vec3(.016, .016, .02), smoothstep(0., .6, h)) : mix(vec3(.05, .048, .05), vec3(.03, .03, .034), smoothstep(0., -.4, h)); gl_FragColor = vec4(c, 1.); }` })))
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(es, 0).texture, (scene.environmentIntensity = 1)
  }

  const NOISE = `float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float h31(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
    float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= .5; } return s / .9375; }`
  // the nineteen lights as uniforms too (position + intensity, colour, spot direction + cut-off: −2 for all round), for the
  // things drawn by hand: the road, the rain, the sparks
  const LP = Array.from({ length: NL }, () => new THREE.Vector4()), LC = Array.from({ length: NL }, () => new THREE.Color()), LD = Array.from({ length: NL }, () => new THREE.Vector4(0, -1, 0, -2))
  const LU = { LP: { value: LP }, LC: { value: LC }, LD: { value: LD } }
  const LIT = `uniform vec4 LP[${NL}], LD[${NL}]; uniform vec3 LC[${NL}];
    vec3 lightAt(vec3 p, vec3 n, float wrap){ vec3 s = vec3(0.); for (int k = 0; k < ${NL}; k++) { vec3 l = LP[k].xyz - p; float d2 = dot(l, l) + .02; vec3 ld = l * inversesqrt(d2);
      float cone = LD[k].w < -1.5 ? 1. : smoothstep(LD[k].w, mix(LD[k].w, 1., .4), dot(-ld, LD[k].xyz)); s += LC[k] * LP[k].w * cone * clamp((dot(n, ld) + wrap) / (1. + wrap), 0., 1.) / d2; } return s; }`
  const FU = { fogC: { value: FOGC }, fogD: { value: 0.016 }, time: U.time, phase: U.phase, res: U.res, amb: { value: new THREE.Color(0.006, 0.006, 0.008) } }

  // ---- an emitter for the many small pieces (boxes placed by a matrix, quads, triangles), straight into arrays
  const _bx = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), _bp = _bx.attributes.position.array, _bn = _bx.attributes.normal.array, _v = V(), _nm = new THREE.Matrix3()
  const emitter = () => {
    const p = [], n = [], c = []
    const E = {
      box(mat, sx, sy, sz, col) { _nm.setFromMatrix4(mat); for (let i = 0; i < 36; i++) { _v.set(_bp[i * 3] * sx, _bp[i * 3 + 1] * sy, _bp[i * 3 + 2] * sz).applyMatrix4(mat), p.push(_v.x, _v.y, _v.z); _v.set(_bn[i * 3], _bn[i * 3 + 1], _bn[i * 3 + 2]).applyMatrix3(_nm).normalize(), n.push(_v.x, _v.y, _v.z), c.push(col[0], col[1], col[2]) } },
      tri(a, b, d, col) { const nn = b.clone().sub(a).cross(d.clone().sub(a)).normalize(); for (const q of [a, b, d]) p.push(q.x, q.y, q.z), n.push(nn.x, nn.y, nn.z), c.push(col[0], col[1], col[2]) },
      quad(a, b, d, e, col) { E.tri(a, b, d, col), E.tri(a, d, e, col) },
      geom(g) { const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), o.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)), o.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return o },
      mesh(mat, o = {}) { const m = new THREE.Mesh(E.geom(), mat); m.castShadow = o.cast ?? true, (m.receiveShadow = true), scene.add(m); return m },
      get count() { return p.length / 9 },
    }
    return E
  }
  const UP = V(0, 1, 0)
  const basis = (pos, ex, ey, ez) => new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(pos)
  const rod = (E, a, b, s, col) => { const d = b.clone().sub(a), l = d.length(), ez = d.normalize(), ex = Math.abs(ez.y) < 0.9 ? UP.clone().cross(ez).normalize() : V(1, 0, 0), ey = ez.clone().cross(ex); E.box(basis(a.clone().addScaledVector(ez, l / 2), ex, ey, ez), s, s, l, col) }

  // ---- glazed things: a physically based material with a clear coat of ice on it
  const glazed = (o = {}) => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.7, clearcoat: 1, clearcoatRoughness: 0.035, side: THREE.DoubleSide, ...o })
  const barkM = glazed({ side: THREE.FrontSide }), trimM = glazed(), metalM = glazed({ metalness: 0.6, roughness: 0.45 })
  // houses: lap siding on the walls, shingles on the roofs, read off the world position
  const houseM = glazed()
  houseM.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP, vWN;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP, vWN; ${NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>
      if (abs(vWN.y) < .3) diffuseColor.rgb *= .72 + .28 * smoothstep(.0, .025, fract(vWP.y / .19)) ;
      else if (vWN.y > .3) { float row = floor(vWP.y / .13); float tab = fract((vWP.x + vWP.z) / .33 + h21(vec2(row, 3.)) ); diffuseColor.rgb *= (.75 + .25 * smoothstep(0., .02, fract(vWP.y / .13))) * (.9 + .2 * h21(vec2(row, floor((vWP.x + vWP.z) / .33 + h21(vec2(row, 3.)))))) * (.85 + .15 * smoothstep(.0, .03, tab)); }`)
  }
  houseM.customProgramCacheKey = () => 'house'

  // ---- the icicles: one shape, rippled, drawn in thousands; ice you see through, bright where a light catches it
  const icG = (() => { const pts = []; for (let i = 0; i <= 5; i++) { const y = -i / 5, r = Math.pow(1 + y, 0.85) * (1 + 0.1 * Math.sin(i * 2.7)); pts.push(new THREE.Vector2(Math.max(0.02, r), y)) } return new THREE.LatheGeometry(pts.reverse(), 5) })()
  const iceM = new THREE.MeshPhysicalMaterial({ color: 0xe6f2ff, roughness: 0.06, metalness: 0, transmission: 1, thickness: 0.02, ior: 1.31, specularIntensity: 1, envMapIntensity: 1.6, transparent: false })
  const ICL = [], DETAIL = [] // icicles: [x, y, z, length, tilt]; the small things left out of the road's reflection
  const icicle = (x, y, z, L, tilt = 0.06) => ICL.push([x, y, z, L, tilt])

  // ---- tubes: tapered, along polylines, parallel-transported rings (the branches, the wires, the limb)
  const tubes = () => {
    const P = [], N = [], C = [], I = [], X = []
    return {
      add(pts, rads, col, sides, extra) {
        const base = P.length / 3, n = V(), t = V(), b = V()
        t.subVectors(pts[1], pts[0]).normalize(), n.copy(Math.abs(t.y) < 0.9 ? UP : V(1, 0, 0)).cross(t).normalize()
        for (let i = 0; i < pts.length; i++) {
          if (i < pts.length - 1) t.subVectors(pts[i + 1], pts[i]).normalize()
          n.addScaledVector(t, -n.dot(t)).normalize(), b.crossVectors(t, n)
          const cc = typeof col === 'function' ? col(i) : col
          for (let k = 0; k < sides; k++) { const a = (k / sides) * TAU, cx = Math.cos(a), sy = Math.sin(a), nx = n.x * cx + b.x * sy, ny = n.y * cx + b.y * sy, nz = n.z * cx + b.z * sy; P.push(pts[i].x + nx * rads[i], pts[i].y + ny * rads[i], pts[i].z + nz * rads[i]), N.push(nx, ny, nz), C.push(cc[0], cc[1], cc[2]); if (extra) X.push(...extra(i)) }
        }
        for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sides; k++) { const a = base + i * sides + k, b2 = base + i * sides + ((k + 1) % sides); I.push(a, b2, a + sides, b2, b2 + sides, a + sides) }
      },
      geom(xn) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); if (xn) g.setAttribute(xn, new THREE.Float32BufferAttribute(X, 4)); g.setIndex(I); return g },
      get tris() { return I.length / 3 },
    }
  }

  // ---- the houses: frame houses, a storey or two, gabled, sided, porches, garages; the windows (their rooms drawn behind
  //      the glass) dark but for a few with a candle; gutters fringed with icicles
  seed(7)
  const HOUSES = [], WINS = [], DRV = []
  for (const side of [1, -1]) for (let x = -125; x <= 125; x += 25) HOUSES.push({ x: x + rr(-3, 3) + (side < 0 ? 12 : 0), side, w: rr(9, 12), d: rr(8, 10), fl: rr() < 0.6 ? 2 : 1, set: rr(15, 18), col: Math.floor(rr(6)), garage: rr() < 0.55, pitch: rr(0.5, 0.75), porch: rr() < 0.7, h: rr() })
  const SIDING = [[0.3, 0.32, 0.34], [0.46, 0.42, 0.34], [0.2, 0.25, 0.3], [0.52, 0.52, 0.5], [0.3, 0.13, 0.1], [0.24, 0.28, 0.22]], WHITE = [0.62, 0.62, 0.6], SHING = [0.06, 0.06, 0.065]
  {
    const ew = emitter(), er = emitter(), et = emitter()
    for (const h of HOUSES) {
      const H = M(h.x, 0, h.side * h.set, 0, h.side > 0 ? 0 : Math.PI), P = (x, y, z) => V(x, y, z).applyMatrix4(H), at = (x, y, z, ry = 0) => H.clone().multiply(M(x, y, z, 0, ry))
      const { w, d, fl } = h, hh = fl * 2.7, e = 0.5 + hh, tp = Math.tan(h.pitch), ov = 0.45, X = w / 2 + ov, ye = e - ov * tp, ry = e + (d / 2) * tp, sc = SIDING[h.col]
      ew.box(at(0, hh / 2 + 0.5, d / 2), w, hh, d, sc), et.box(at(0, 0.25, d / 2), w + 0.12, 0.5, d + 0.12, [0.25, 0.25, 0.24])
      for (const sx of [-1, 1]) ew.tri(P((sx * w) / 2, e, 0), P((sx * w) / 2, e, d), P((sx * w) / 2, ry, d / 2), sc) // gable ends
      const th = 0.16 // the roof: two slabs, eaves, soffits, a ridge cap
      er.quad(P(-X, ye + th, -ov), P(-X, ry + th, d / 2), P(X, ry + th, d / 2), P(X, ye + th, -ov), SHING), er.quad(P(-X, ye + th, d + ov), P(X, ye + th, d + ov), P(X, ry + th, d / 2), P(-X, ry + th, d / 2), SHING)
      et.quad(P(-X, ye, -ov), P(X, ye, -ov), P(X, ry, d / 2), P(-X, ry, d / 2), WHITE), et.quad(P(-X, ye, d + ov), P(-X, ry, d / 2), P(X, ry, d / 2), P(X, ye, d + ov), WHITE)
      for (const zz of [-ov, d + ov]) et.quad(P(-X, ye, zz), P(-X, ye + th, zz), P(X, ye + th, zz), P(X, ye, zz), WHITE)
      for (const sx of [-X, X]) for (const [z0, y0, z1, y1] of [[-ov, ye, d / 2, ry], [d / 2, ry, d + ov, ye]]) et.quad(P(sx, y0, z0), P(sx, y1, z1), P(sx, y1 + th, z1), P(sx, y0 + th, z0), WHITE)
      et.box(at(0, ry + th + 0.03, d / 2), 2 * X, 0.08, 0.3, SHING)
      // gutters along both eaves, a downspout, and the fringe under them
      for (const [zz, s] of [[-ov - 0.06, -1], [d + ov + 0.06, 1]]) {
        et.box(at(0, ye - 0.02, zz), 2 * X, 0.13, 0.13, WHITE), et.box(at(X - 0.15, (ye + 0.5) / 2, zz + 0.03 * s), 0.08, ye - 0.5, 0.08, WHITE)
        if (s < 0) for (let x = -X + 0.05; x < X; x += rr(0.04, 0.11)) { const q = P(x, ye - 0.08, zz); icicle(q.x, q.y, q.z, 0.04 + Math.pow(rr(), 2.2) * (0.75 + 0.4 * Math.sin(x * 1.3 + h.h * 9)), 0.04) }
      }
      // chimney
      const cx = (h.h - 0.5) * w * 0.6; et.box(at(cx, ry + 0.4, d * 0.7), 0.7, 2.2, 0.7, [0.22, 0.1, 0.07]), et.box(at(cx, ry + 1.52, d * 0.7), 0.82, 0.08, 0.82, [0.3, 0.3, 0.3])
      // the door, the porch with its roof on two posts and its steps
      const dx = (h.h < 0.5 ? -1 : 1) * w * 0.18
      et.box(at(dx, 1.55, -0.03), 1.0, 2.1, 0.06, [[0.3, 0.04, 0.03], [0.04, 0.1, 0.06], [0.05, 0.06, 0.12], [0.1, 0.06, 0.04]][Math.floor(h.h * 4)]), et.box(at(dx, 1.55, -0.07), 1.2, 2.3, 0.04, WHITE)
      if (h.porch) {
        et.box(at(dx, 0.45, -1.3), 3.4, 0.12, 2.5, [0.3, 0.3, 0.3]), et.box(at(dx, 0.2, -2.8), 1.6, 0.2, 0.5, [0.3, 0.3, 0.3]), et.box(at(dx, 0.35, -2.6), 1.6, 0.12, 0.4, [0.3, 0.3, 0.3])
        for (const px of [-1.55, 1.55]) et.box(at(dx + px, 1.6, -2.45), 0.14, 2.3, 0.14, WHITE)
        er.quad(P(dx - 1.9, 2.75, -2.75), P(dx - 1.9, 3.05, 0), P(dx + 1.9, 3.05, 0), P(dx + 1.9, 2.75, -2.75), SHING), et.box(at(dx, 2.72, -2.7), 3.8, 0.12, 0.12, WHITE)
        for (let x = dx - 1.9; x < dx + 1.9; x += rr(0.05, 0.12)) { const q = P(x, 2.66, -2.7); icicle(q.x, q.y, q.z, 0.03 + Math.pow(rr(), 2.4) * 0.5, 0.04) }
        // the porch rail, with its own fringe
        for (const s of [-1, 1]) { et.box(at(dx + s * 1.1, 1.3, -2.45), 0.9, 0.06, 0.06, WHITE); for (let x = 0.75; x < 1.55; x += 0.12) et.box(at(dx + s * x, 0.95, -2.45), 0.04, 0.7, 0.04, WHITE); for (let x = 0.7; x < 1.55; x += rr(0.05, 0.1)) { const q = P(dx + s * x, 1.26, -2.45); icicle(q.x, q.y, q.z, 0.02 + Math.pow(rr(), 2) * 0.12) } }
      }
      // the garage: to one side, a lower gable, a panelled door; the driveway out to the street
      const gx = (dx > 0 ? -1 : 1) * (w / 2 + 3.2)
      if (h.garage) {
        ew.box(at(gx, 1.55, 3.5), 6.2, 2.1, 7, sc), et.box(at(gx, 2.7, 3.5), 6.6, 0.2, 7.4, WHITE)
        er.quad(P(gx - 3.4, 2.8, -0.2), P(gx - 3.4, 3.9, 3.5), P(gx + 3.4, 3.9, 3.5), P(gx + 3.4, 2.8, -0.2), SHING)
        for (let k = 0; k < 4; k++) et.box(at(gx, 0.85 + k * 0.5, -0.04), 4.8, 0.46, 0.05, [0.55, 0.55, 0.53])
        for (let x = gx - 3.3; x < gx + 3.3; x += rr(0.05, 0.12)) { const q = P(x, 2.72, -0.25); icicle(q.x, q.y, q.z, 0.04 + Math.pow(rr(), 2.2) * 0.6, 0.04) }
      }
      const dw = P(h.garage ? gx : -dx * 2.2, 0, 0); DRV.push(new THREE.Vector4(dw.x - 1.7 * 1, dw.x + 1.7, h.side, 0))
      // the windows: front, per floor, spaced to the wall, and one or two on each side
      const wins = []
      for (let f = 0; f < fl; f++) { const nw = Math.max(2, Math.floor(w / 2.6)); for (let k = 0; k < nw; k++) { const x = -w / 2 + ((k + 0.5) * w) / nw; if (f === 0 && Math.abs(x - dx) < 1.3) continue; wins.push([x, 0.5 + f * 2.7 + 1.55, 0, 0]) } }
      for (let f = 0; f < fl; f++) for (const s of [-1, 1]) if (!(h.garage && s * gx > 0 && f === 0)) wins.push([(s * w) / 2, 0.5 + f * 2.7 + 1.55, d * 0.35, s])
      for (const [x, y, z, s] of wins) {
        const ww = 1.0, wh = 1.45, fr = s === 0 ? at(x, y, z) : at(x, y, z, (-s * Math.PI) / 2), Pn = V(0, 0, -1).transformDirection(fr), Pt = V(1, 0, 0).transformDirection(fr), c = V().setFromMatrixPosition(fr)
        WINS.push({ c, n: Pn, t: Pt, w: ww, h: wh, front: s === 0, house: h, hs: rr() })
        const tb = (lx, ly, sx, sy, sz = 0.07) => et.box(fr.clone().multiply(M(lx, ly, -0.035)), sx, sy, sz, WHITE)
        tb(0, wh / 2 + 0.08, ww + 0.3, 0.16), tb(-ww / 2 - 0.06, 0, 0.12, wh), tb(ww / 2 + 0.06, 0, 0.12, wh), et.box(fr.clone().multiply(M(0, -wh / 2 - 0.05, -0.08)), ww + 0.3, 0.07, 0.18, WHITE)
        if (h.col % 2 === 0 && s === 0) for (const sx of [-1, 1]) et.box(fr.clone().multiply(M(sx * (ww / 2 + 0.42), 0, -0.04)), 0.5, wh + 0.1, 0.04, [0.03, 0.06, 0.04])
        for (let k = -ww / 2 - 0.12; k < ww / 2 + 0.12; k += rr(0.04, 0.09)) { const q = V(k, -wh / 2 - 0.09, -0.16).applyMatrix4(fr); icicle(q.x, q.y, q.z, 0.02 + Math.pow(rr(), 2.5) * 0.22) }
      }
      // a mailbox at the curb
      const mb = P(dx * 2.2 > 0 ? -2.5 : 2.5, 0, -(h.set - ROAD - 1.0)); et.box(M(mb.x, 0.6, mb.z), 0.1, 1.2, 0.1, [0.15, 0.1, 0.06]), et.box(M(mb.x, 1.25, mb.z, 0, h.side > 0 ? 0 : Math.PI), 0.25, 0.25, 0.5, [0.05, 0.05, 0.05])
    }
    ew.mesh(houseM), er.mesh(houseM), et.mesh(trimM)
  }

  // the candles: thirteen front windows near the middle of the street, at most two to a house; three more rooms where a
  // torch is moving about; the rest dark
  {
    seed(19); const cand = WINS.filter(w => w.front && Math.abs(w.c.x) < 70).sort(() => rr() - 0.5), per = new Map(); let nc = 0, nf = 0
    for (const w of cand) { const k = per.get(w.house) || 0; if (nc < NW && k < 2 && w.c.y < 4) (w.type = 1), (w.li = nc++), per.set(w.house, k + 1); else if (nf < 3 && k === 0) (w.type = 2), nf++ }
    const pos = [], nor = [], wi = [], wk = [], wt = []
    WINS.forEach((W, i) => {
      const { c, n, t, w, h } = W, up = UP, pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
      for (const [u, v] of pts) { const p = c.clone().addScaledVector(t, u).addScaledVector(up, v).addScaledVector(n, 0.005); pos.push(p.x, p.y, p.z), nor.push(n.x, n.y, n.z), wi.push(u, v, w, h), wk.push(W.type || 0, W.hs, W.li ?? i, 0), wt.push(t.x, t.y, t.z) }
    })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)), g.setAttribute('wi', new THREE.Float32BufferAttribute(wi, 4)), g.setAttribute('wk', new THREE.Float32BufferAttribute(wk, 4)), g.setAttribute('wt', new THREE.Float32BufferAttribute(wt, 3))
    // interior mapping: the ray through the glass is followed into a room (walls, floor, ceiling, a sofa against the back
    // wall), lit by the candle on the sill table; curtains drawn half across; frozen rain running down the glass bends it all
    const m = new THREE.ShaderMaterial({
      uniforms: { ...FU, skyC: { value: new THREE.Color(0.03, 0.026, 0.026) } },
      vertexShader: `attribute vec4 wi, wk; attribute vec3 wt; varying vec4 v_wi, v_wk; varying vec3 v_wt, vN, vW; void main(){ v_wi = wi; v_wk = wk; v_wt = wt; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float time, fogD; uniform vec3 fogC, skyC; varying vec4 v_wi, v_wk; varying vec3 v_wt, vN, vW; ${NOISE}
        float flick(float t, float i){ return .78 + .1 * sin(t * 6.2831853 * 131. / 60. + i * 7.1) + .07 * sin(t * 6.2831853 * 73. / 60. + i * 3.3) + .05 * sin(t * 6.2831853 * 229. / 60. + i * 1.7); }
        vec2 box(vec3 ro, vec3 rd, vec3 lo, vec3 hi){ vec3 a = (lo - ro) / rd, b = (hi - ro) / rd; vec3 n = min(a, b), f = max(a, b); return vec2(max(max(n.x, n.y), n.z), min(min(f.x, f.y), f.z)); }
        void main(){
          vec3 T = normalize(v_wt), N = normalize(vN), B = vec3(0., 1., 0.), Vw = normalize(vW - cameraPosition);
          vec2 q = v_wi.xy; float hs = v_wk.y, typ = v_wk.x;
          float run = vn(vec2(q.x * 11. + hs * 40., q.y * 1.4 - hs * 9.)), bead = vn(q * 26. + hs * 17.);
          vec3 rd = normalize(vec3(dot(Vw, T) + (run - .5) * .1 + (bead - .5) * .03, dot(Vw, B) + (bead - .5) * .05, max(dot(Vw, -N), .04)));
          vec3 ro = vec3(q, 0.);
          float RW = 1.8 + hs, RD = 3.5 + hs * 2., FL = -1.55, CE = 1.15;
          vec3 tt = (vec3(rd.x > 0. ? RW : -RW, rd.y > 0. ? CE : FL, RD) - ro) / rd;
          float t = min(min(tt.x, tt.y), tt.z); vec3 hp = ro + rd * t;
          vec3 wall = mix(vec3(.45, .38, .3), vec3(.3, .36, .4), h21(vec2(hs * 9.))) * (.9 + .1 * step(.5, fract(hp.x * 3. + hp.z * 3.)));
          vec3 alb = t == tt.y ? (rd.y > 0. ? vec3(.55) : vec3(.22, .13, .07) * (.75 + .25 * h21(vec2(floor(hp.x * 6.), 1.)))) : wall;
          vec2 sb = box(ro, rd, vec3(-1.2, FL, RD - .9), vec3(1.2, FL + .85, RD)); if (sb.x > 0. && sb.x < sb.y && sb.x < t) { t = sb.x; hp = ro + rd * t; alb = mix(vec3(.25, .08, .06), vec3(.12, .14, .2), hs); }
          vec2 tb = box(ro, rd, vec3(-.45 + (hs - .5), FL, .35), vec3(.45 + (hs - .5), -.85, .9)); if (tb.x > 0. && tb.x < tb.y && tb.x < t) { t = tb.x; hp = ro + rd * t; alb = vec3(.2, .12, .06); }
          float fl = flick(time, v_wk.z); vec3 cp = vec3(hs - .5, -.62, .62), L = vec3(0.), col;
          if (typ > .5 && typ < 1.5) { vec3 dl = cp - hp; L = vec3(1., .52, .2) * fl * 1.1 / (dot(dl, dl) + .25); }
          if (typ > 1.5) { vec2 sc = vec2(sin(time * .9 + hs * 20.) * 1.2, sin(time * .6 + hs * 9.) * .5 - .3); float r = length(hp.xy - sc); L = vec3(.9, .95, 1.) * (smoothstep(.6, .1, r) * 1.4 + .05) * step(RD - .95, hp.z); }
          col = alb * (L + .004);
          if (typ > .5 && typ < 1.5) { vec3 fp = cp + vec3(0., .14, 0.); float along = max(dot(fp - ro, rd), 0.); float dd = length(ro + rd * along - fp); col += vec3(1., .72, .36) * fl * (exp(-dd * dd * 9000.) * 8. + exp(-dd * 14.) * .35) * step(along, t + .01); }
          // curtains, lit through from the room
          float ce = v_wi.z * .5 - .2 - .06 * sin(q.y * 7. + hs * 20.) - (q.y + v_wi.w * .5) * .08, cu = smoothstep(-.01, .01, abs(q.x) - ce);
          vec3 cl = vec3(0.); if (typ > .5 && typ < 1.5) { vec3 dl = cp - vec3(q, .1); cl = vec3(1., .55, .22) * fl * .9 / (dot(dl, dl) + .3); }
          vec3 cc = mix(vec3(.6, .5, .38), vec3(.45, .2, .18), step(.5, h21(vec2(hs * 3.)))) * (.75 + .25 * sin(q.x * 60. + sin(q.y * 4.))) ;
          col = mix(col, cc * (cl * .8 + .004), cu * step(.25, h21(vec2(hs * 5.))));
          // the sash: a meeting rail across the middle and the muntins of the upper pane
          float bar = max(1. - smoothstep(.015, .03, abs(q.y - .02)), (1. - smoothstep(.012, .024, abs(q.x))) * step(0., q.y));
          bar = max(bar, (1. - smoothstep(.012, .024, abs(q.y - v_wi.w * .27))) * step(0., q.y));
          col = mix(col, vec3(.4) * (L * .02 + .01), bar);
          // the glass, glazed: the sky in it, and the frozen runs catching it
          float F = .04 + .96 * pow(1. - abs(dot(Vw, N)), 5.);
          col = mix(col, skyC, F * .8) + skyC * (.15 + .3 * smoothstep(.55, .8, run)) ;
          float dist = length(vW - cameraPosition); col = mix(fogC, col, exp(-fogD * fogD * dist * dist));
          gl_FragColor = vec4(col, 1.);
        }`,
    })
    const wm = new THREE.Mesh(g, m); scene.add(wm)
  }

  // the twig hangs before one of the candle-lit windows, a couple of metres out; the macro looks through it at the window
  {
    const MW = WINS.filter(w => w.type === 1 && w.house.side > 0 && w.c.y < 3).sort((a, b) => Math.abs(a.c.x - 14) - Math.abs(b.c.x - 14))[0]
    TW = MW.c.clone().addScaledVector(MW.n, 1.5).add(V(-1.1, -0.3, 0)), TD.set(-3 - TW.x, 0, -2 - TW.z).normalize() // looking through it toward the truck
    const e0 = TW.clone().addScaledVector(TD, -0.16).add(V(0, -0.012, 0)), e1 = TW.clone().addScaledVector(TD, -0.15).add(V(0, -0.02, 0)).addScaledVector(UP.clone().cross(TD), 0.03)
    SHOTS[0].p = [e0.toArray(), e1.toArray()], SHOTS[0].l = [TW.toArray(), TW.clone().addScaledVector(UP.clone().cross(TD), 0.01).toArray()]
    if (DBG) console.log('macro window', MW.c.toArray().map(v => v.toFixed(2)).join(','), 'twig', TW.toArray().map(v => v.toFixed(3)).join(','))
  }
  // ---- the trees: maples (the old street trees, and the ones whose limbs come down on the lines), birch clumps bent to the
  //      snow under their ice. Each grown branch by branch: the thick limbs reach up, everything thinner than a few
  //      centimetres sags under its load, the twigs hang. Ice on all of it; icicles under whatever lies near level
  const SP = {
    maple: { depth: 6, kids: [2, 3.6], ang: [0.45, 0.9], lr: 0.72, taper: 0.6, wob: 0.07, up: 0.06, sag: 0.22, sagR: 0.045, bark: [0.05, 0.045, 0.042], twig: [0.06, 0.04, 0.035], seg: 0.32, f0: 0.55 },
    birch: { depth: 4, kids: [3, 5], ang: [0.5, 0.9], lr: 0.62, taper: 0.4, wob: 0.035, up: 0, sag: 0.55, sagR: 0.12, bark: [0.55, 0.55, 0.52], twig: [0.12, 0.06, 0.045], seg: 0.25, f0: 0.25 },
  }
  const IMAX = 60000
  const grow = (T, S, p0, d0, len, r0, lvl) => {
    const n = Math.max(2, Math.ceil(len / S.seg)), pts = [p0.clone()], rad = [], d = d0.clone(), r1 = r0 * S.taper
    for (let i = 1; i <= n; i++) { const r = lerp(r0, r1, i / n); d.x += rr(-S.wob, S.wob), (d.z += rr(-S.wob, S.wob)), (d.y += rr(-S.wob, S.wob) + S.up * clamp(r / 0.1) - S.sag * (1 - clamp(r / S.sagR)) * (len / n)); d.normalize(); pts.push(pts[i - 1].clone().addScaledVector(d, len / n)) }
    for (let i = 0; i <= n; i++) rad.push(lerp(r0, r1, i / n) + ICEW)
    const bark = S.depth - lvl >= 3 && S.twig ? S.twig : S.bark
    T.add(pts, rad, S === SP.birch && lvl === S.depth ? i => (hash(i * 3.1 + p0.x) < 0.25 ? [0.08, 0.07, 0.06] : bark) : bark, r0 > 0.1 ? 9 : r0 > 0.025 ? 6 : 4)
    for (let i = 0; i < n; i++) {
      const a = pts[i], t = pts[i + 1].clone().sub(a), sl = t.length(); t.divideScalar(sl); const hz = 1 - Math.abs(t.y), rm = (rad[i] + rad[i + 1]) / 2
      if (rm > 0.09 || hz < 0.3) continue
      const dn = V(0, -1, 0).addScaledVector(t, t.y).normalize()
      for (let k = rr(0.02, 0.1); k < sl; k += rr(0.035, 0.12) / hz) if (ICL.length < IMAX) { const q = a.clone().addScaledVector(t, k).addScaledVector(dn, rm * 0.8); icicle(q.x, q.y, q.z, 0.008 + Math.pow(rr(), 2.6) * (0.04 + rm * 1.6) * hz) }
    }
    if (lvl <= 0) return
    const nk = Math.round(rr(...S.kids))
    for (let k = 0; k < nk; k++) {
      const last = k === nk - 1, f = last ? 1 : rr(lvl === S.depth ? S.f0 : 0.3, 0.95), i = Math.min(n, Math.round(f * n)), ri = rad[i] - ICEW
      const base = (i < n ? pts[i + 1].clone().sub(pts[i]) : pts[n].clone().sub(pts[n - 1])).normalize(), ax = base.clone().cross(V(rr(-1, 1), rr(-1, 1), rr(-1, 1))).normalize()
      grow(T, S, pts[i], base.clone().applyAxisAngle(ax, last ? rr(0.1, 0.35) : rr(...S.ang)), len * S.lr * rr(0.75, 1.1) * (last ? 1 : 1.1 - f * 0.4), Math.max(0.004, ri * (last ? 0.72 : rr(0.45, 0.65))), lvl - 1)
    }
  }
  const TREEM = []
  const plant = (x, z, S, o = {}) => { const T = tubes(); if (S === SP.birch) { for (let k = 0; k < 3; k++) { const a = o.lean + rr(-0.5, 0.5), d = V(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize(); grow(T, S, V(x + rr(-0.3, 0.3), 0.2, z + rr(-0.3, 0.3)), d, rr(6.5, 8.5), rr(0.06, 0.08), S.depth) } } else grow(T, S, V(x, 0.1, z), V(rr(-0.05, 0.05), 1, rr(-0.05, 0.05)).normalize(), o.h ?? rr(3.2, 4.2), o.r ?? rr(0.22, 0.32), S.depth); const m = new THREE.Mesh(T.geom(), barkM); m.castShadow = m.receiveShadow = true, scene.add(m), TREEM.push(m); return T }
  seed(21)
  const nearDrive = x => DRV.some(d => x > d.x - 2.5 && x < d.y + 2.5)
  for (let x = -112; x < 112; x += rr(15, 21)) if (Math.abs(x + 10) > 8 && !nearDrive(x)) plant(x, 5.5 + rr(-0.3, 0.3), SP.maple)
  for (let x = -108; x < 112; x += rr(19, 27)) if (Math.abs(x) > 5 && Math.abs(x - 27) > 6 && !nearDrive(x)) plant(x, -rr(8.5, 10.5), SP.maple)
  plant(27, -10.5, SP.maple, { h: 4.4, r: 0.34 })
  for (const [x, z, lean] of [[-31, 11, 0.4], [7, 11.5, 2.6], [-4, -11.5, -1.2], [44, 12, 1.5], [-57, -11, 0.3]]) plant(x, z, SP.birch, { lean })
  if (DBG) console.log('tree tris', TREEM.reduce((s, m) => s + m.geometry.index.count / 3, 0), 'icicles', ICL.length)

  // ---- the lines: poles, crossarms, pin insulators, the transformer; three primaries, the neutral, a phone cable, the
  //      service drops to the houses. Each span a catenary with its ice load (sag ~ span²·weight / 8·tension), and the
  //      galloping on top of it, done in the vertex shader (first and second modes, the iced wire a wing in the wind)
  const ARCX = 23, ARCZ = PZ - 1.0
  const cat = (a, b, sag, x0 = null, dip = 0) => s => { const p = a.clone().lerp(b, s); p.y -= sag * 4 * s * (1 - s); if (dip) { const k = clamp(1 - Math.abs(p.x - x0) / 22.5); p.y -= dip * k } return p }
  let WIRE_IC = null
  const WIRES = [] // { f(s), len, r, amp1, amp2, ph }
  for (let i = 0; i < POLES.length - 1; i++) {
    const x0 = POLES[i], x1 = POLES[i + 1], hit = x0 === 0
    for (const [dz, y, r, sag, amp] of [[-1.0, 11.35, 0.022, 1.7, 0.55], [1.0, 11.35, 0.022, 1.7, 0.5], [0, 12.25, 0.022, 1.6, 0.6], [0.2, 9.6, 0.02, 1.5, 0.35], [0.25, 7.2, 0.035, 1.2, 0.15]]) {
      const pinned = hit && dz === -1.0, a = V(x0, y, PZ + dz), b = V(x1, y, PZ + dz)
      WIRES.push({ f: cat(a, b, sag, ARCX, pinned ? 0.55 : 0), len: x1 - x0, r, amp1: pinned ? 0.03 : amp * rr(0.7, 1.2), amp2: pinned ? 0 : amp * rr(0.15, 0.3), ph: rr(TAU) })
    }
  }
  for (const h of HOUSES) { if (Math.abs(h.x) > 120) continue; const px = POLES.reduce((b, x) => (Math.abs(x - h.x) < Math.abs(b - h.x) ? x : b)), a = V(px, 9.3, PZ + 0.2), b = V(h.x + (h.side > 0 ? -1 : 1) * 2, 0.5 + h.fl * 2.7 - 0.2, h.side * (h.set + 0.3)); WIRES.push({ f: cat(a, b, 0.7), len: a.distanceTo(b), r: 0.016, amp1: 0.08, amp2: 0.02, ph: rr(TAU) }) }
  const P_ARC = WIRES[(POLES.indexOf(0)) * 5].f((ARCX - 0) / 45).add(V(0, 0.02, 0))
  {
    const T = tubes(), WI = []
    for (const w of WIRES) {
      const n = Math.ceil(w.len / 0.6), pts = [], rad = []; for (let i = 0; i <= n; i++) pts.push(w.f(i / n)), rad.push(w.r)
      T.add(pts, rad, [0.06, 0.06, 0.065], 6, i => [i / n, w.amp1, w.amp2, w.ph])
      for (let s = rr(0.005, 0.02); s < 1; s += rr(0.002, 0.006) * (45 / w.len)) { const p = w.f(s); if (rr() < 0.75) WI.push([p.x, p.y - w.r * 0.9, p.z, 0.015 + Math.pow(rr(), 2.4) * 0.12, s, w]) }
    }
    const gal = m => { m.onBeforeCompile = s => { s.uniforms.time = U.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 gs; uniform float time;').replace('#include <project_vertex>', `
        float gp = 3.14159265 * gs.x; vec3 gd = vec3(0., gs.y * sin(gp) * sin(${W1.toFixed(6)} * time + gs.w) + gs.z * sin(2. * gp) * sin(${(W1 * 1.5).toFixed(6)} * time + gs.w * 1.7), gs.y * .3 * sin(gp) * cos(${W1.toFixed(6)} * time + gs.w));
        vec4 mvPosition = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition.xyz += gd; mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`) }; m.customProgramCacheKey = () => 'gallop' + m.type; return m }
    const wm = new THREE.Mesh(T.geom('gs'), gal(glazed({ roughness: 0.5, side: THREE.FrontSide }))); wm.frustumCulled = false, scene.add(wm)
    const ig = icG.clone(), im = new THREE.InstancedMesh(ig, gal(iceM.clone()), WI.length), gs = new Float32Array(WI.length * 4)
    WI.forEach(([x, y, z, L, s, w], i) => { im.setMatrixAt(i, M(x, y, z, rr(-0.05, 0.05), rr(TAU), rr(-0.05, 0.05), V(0.09 * L + 0.003, L, 0.09 * L + 0.003))), gs.set([s, w.amp1, w.amp2, w.ph], i * 4) })
    ig.setAttribute('gs', new THREE.InstancedBufferAttribute(gs, 4)), (im.frustumCulled = false), scene.add(im)
    WIRE_IC = im
    if (DBG) console.log('wires', WIRES.length, 'wire icicles', WI.length)
  }
  // the poles themselves
  const POLEG = []
  {
    const E = emitter(), wood = [0.16, 0.13, 0.1], gal_ = [0.3, 0.31, 0.33], porc = [0.42, 0.5, 0.45]
    for (const x of POLES) {
      const pole = new THREE.CylinderGeometry(0.12, 0.17, 12.6, 10).translate(x, 6.3, PZ)
      E.box(M(x, 11.2, PZ), 0.1, 0.12, 2.5, wood)
      for (const s of [-1, 1]) rod(E, V(x, 10.5, PZ), V(x, 11.15, PZ + s * 0.75), 0.04, gal_)
      for (const [dz, y] of [[-1.0, 11.25], [1.0, 11.25], [0, 12.15]]) for (let k = 0; k < 3; k++) E.box(M(x, y + k * 0.045, PZ + dz, 0, k * 0.5), 0.13 - k * 0.025, 0.035, 0.13 - k * 0.025, porc)
      E.box(M(x, 9.6, PZ + 0.12), 0.06, 0.18, 0.2, gal_), E.box(M(x, 7.2, PZ + 0.15), 0.05, 0.12, 0.2, gal_)
      E.box(M(x, 8.0, PZ + 0.9), 0.08, 0.08, 1.6, gal_), E.box(M(x, 7.95, PZ + 1.85), 0.3, 0.14, 0.6, [0.2, 0.2, 0.22]) // the street light: dead
      POLEG.push(pole)
    }
    // the transformer on the pole by the truck: a can, its bushings, the cutout
    const tx = new THREE.CylinderGeometry(0.36, 0.36, 1.05, 16).translate(0.0, 8.6, PZ - 0.5); POLEG.push(tx)
    for (const dz of [-0.15, 0.15]) E.box(M(0, 9.2, PZ - 0.5 + dz), 0.07, 0.16, 0.07, porc)
    E.box(M(0, 10.3, PZ - 0.62), 0.06, 0.45, 0.06, porc), rod(E, V(0, 10.55, PZ - 0.62), V(0, 11.3, PZ - 1.0), 0.02, [0.15, 0.1, 0.05]), rod(E, V(0, 10.1, PZ - 0.62), V(0, 9.25, PZ - 0.35), 0.02, [0.15, 0.1, 0.05])
    E.mesh(metalM)
    const pg = mergeG(POLEG.map(g => { g = g.toNonIndexed(); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.15), 3)); return g }))
    const pm = new THREE.Mesh(pg, barkM); pm.castShadow = pm.receiveShadow = true, scene.add(pm)
    for (const x of POLES) for (let k = 0; k < 2.4; k += rr(0.06, 0.12)) icicle(x, 11.13, PZ - 1.2 + k, 0.02 + Math.pow(rr(), 2) * 0.2)
  }

  // ---- the limb: torn from the big maple, hinged at the tear, lying across the near primary and over toward the street;
  //      its twigs hang off it, iced like the rest. Where it rests on the wire, it arcs
  {
    const T = tubes(), S = { ...SP.maple, depth: 3, sag: 0.35, up: 0 }, a = V(26.6, 8.0, -9.9), b = P_ARC.clone().add(V(0, 0.1, 0)), c = V(19.5, 6.2, -2.6)
    const curve = new THREE.QuadraticBezierCurve3(a, b.clone().multiplyScalar(2).sub(a.clone().add(c).multiplyScalar(0.5)), c), pts = curve.getPoints(30), rad = pts.map((_, i) => lerp(0.13, 0.03, i / 30) + ICEW)
    T.add(pts, rad, S.bark, 8); seed(5)
    for (let i = 3; i < 30; i += 2) grow(T, S, pts[i], V(rr(-1, 1), rr(-0.6, 0.5), rr(-1, 1)).normalize(), rr(0.8, 2.2), rad[i] * 0.45, 3)
    T.add([V(26.6, 7.9, -9.9), V(26.65, 8.2, -9.85)], [0.16, 0.17], [0.55, 0.45, 0.3], 8) // the pale tear in the wood
    const m = new THREE.Mesh(T.geom(), barkM); m.castShadow = true, scene.add(m), TREEM.push(m)
  }

  // ---- the truck: a bucket truck, cab and utility body, the turret and the two booms worked out to reach the crossarm,
  //      the bucket with the lineman in it; outriggers down; beacons on the cab; cones out round it
  const TRUCK = V(-3, 0, -2.0), TROT = Math.PI, LIGHTS = []
  const BUCKET = V(-0.85, 9.45, -4.25)
  const lineman = {}
  {
    const TG = [], E = emitter(), W_ = [0.68, 0.68, 0.66], D_ = [0.03, 0.03, 0.035], Y_ = [0.62, 0.48, 0.05], O_ = [0.6, 0.2, 0.03], G_ = [0.02, 0.025, 0.03]
    const TM = M(TRUCK.x, 0, TRUCK.z, 0, TROT), L = (x, y, z, ry = 0) => TM.clone().multiply(M(x, y, z, 0, ry)), Lp = (x, y, z) => V(x, y, z).applyMatrix4(TM)
    E.box(L(0, 0.85, 0), 7.6, 0.28, 1.0, D_) // frame
    // cab from its profile
    const PR = [[1.45, 0.95], [3.9, 0.95], [3.95, 1.55], [2.95, 1.72], [2.55, 2.65], [1.5, 2.7]], zw = y => (y > 1.9 ? 1.08 : 1.18)
    for (let i = 0; i < PR.length; i++) { const j = (i + 1) % PR.length, [x0, y0] = PR[i], [x1, y1] = PR[j]; E.quad(Lp(x0, y0, -zw(y0)), Lp(x1, y1, -zw(y1)), Lp(x1, y1, zw(y1)), Lp(x0, y0, zw(y0)), W_); for (const s of [-1, 1]) E.tri(Lp(2.4, 1.6, s * 1.18), Lp(x0, y0, s * zw(y0)), Lp(x1, y1, s * zw(y1)), W_) }
    E.quad(Lp(2.93, 1.76, -1.02), Lp(2.57, 2.6, -1.0), Lp(2.57, 2.6, 1.0), Lp(2.93, 1.76, 1.02), G_)
    for (const s of [-1, 1]) E.quad(Lp(1.65, 1.75, s * 1.19), Lp(2.85, 1.75, s * 1.19), Lp(2.55, 2.55, s * 1.1), Lp(1.65, 2.55, s * 1.1), G_), E.box(L(2.7, 2.0, s * 1.32), 0.08, 0.3, 0.2, D_)
    E.box(L(3.97, 1.2, 0), 0.06, 0.5, 2.0, [0.3, 0.3, 0.32]), E.box(L(4.02, 0.75, 0), 0.2, 0.25, 2.3, [0.25, 0.25, 0.26])
    // the body: compartments with their seams and handles, the deck
    E.box(L(-1.1, 1.7, 0), 5.0, 1.5, 2.4, W_), E.box(L(-1.1, 2.47, 0), 5.0, 0.06, 2.42, [0.3, 0.3, 0.3])
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { E.box(L(-3.3 + k * 1.25, 1.7, s * 1.205), 0.03, 1.35, 0.02, D_), E.box(L(-2.7 + k * 1.25, 1.95, s * 1.21), 0.16, 0.04, 0.03, [0.4, 0.4, 0.4]) }
    // wheels: front singles, rear duals
    const wheels = []
    for (const [x, z, wd] of [[3.1, 1.05, 0.3], [3.1, -1.05, 0.3], [-2.0, 0.95, 0.55], [-2.0, -0.95, 0.55]]) wheels.push(new THREE.CylinderGeometry(0.52, 0.52, wd, 18).rotateX(Math.PI / 2).translate(x, 0.52, z).applyMatrix4(TM))
    for (const g of wheels) { const n = g.toNonIndexed(); n.deleteAttribute('uv'); n.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 3).fill(0.025), 3)); TG.push(n) }
    // outriggers
    for (const s of [-1, 1]) E.box(L(-3.2, 1.0, s * 1.35), 0.2, 0.2, 0.6, Y_), E.box(L(-3.2, 0.5, s * 1.6), 0.14, 1.0, 0.14, Y_), E.box(L(-3.2, 0.03, s * 1.6), 0.6, 0.06, 0.6, [0.1, 0.1, 0.1])
    // turret and booms: solved so the bucket hangs at the crossarm
    const tp = Lp(-0.8, 2.95, 0), L1 = 5.6, L2 = 5.4, tgt = BUCKET.clone().add(V(0, 0.9, 0)), hd = V(tgt.x - tp.x, 0, tgt.z - tp.z), hl = hd.length(); hd.normalize()
    const dv = tgt.y - tp.y, dd = Math.hypot(hl, dv), al = Math.atan2(dv, hl), be = Math.acos(clamp((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd), -1, 1)), th = al + be
    const elbow = tp.clone().addScaledVector(hd, Math.cos(th) * L1).add(V(0, Math.sin(th) * L1, 0))
    E.box(M(tp.x, 2.7, tp.z), 0.9, 0.45, 0.9, W_)
    rod(E, tp, elbow, 0.32, W_), rod(E, elbow, tgt, 0.26, W_), rod(E, elbow.clone().lerp(tgt, 0.55), tgt, 0.27, O_), rod(E, tp.clone().lerp(elbow, 0.2).add(V(0, -0.2, 0)), tp.clone().lerp(elbow, 0.55), 0.12, [0.4, 0.4, 0.42])
    // the bucket, and the lineman: hard hat, hi-vis jacket with its strips, arms up at the crossarm
    const bk = M(BUCKET.x, BUCKET.y, BUCKET.z, 0, Math.atan2(hd.x, hd.z))
    E.box(bk, 0.8, 1.1, 0.8, Y_), E.box(bk.clone().multiply(M(0, 0.57, 0)), 0.86, 0.06, 0.86, [0.1, 0.1, 0.1])
    const lm = (x, y, z, sx, sy, sz, c) => E.box(bk.clone().multiply(M(x, y, z)), sx, sy, sz, c)
    lm(0, 0.85, 0, 0.42, 0.6, 0.28, [0.55, 0.6, 0.06]), lm(0, 0.82, 0, 0.44, 0.06, 0.3, [0.9, 0.9, 0.85]), lm(0, 1.29, 0, 0.18, 0.22, 0.2, [0.25, 0.17, 0.12])
    E.box(bk.clone().multiply(M(0, 1.42, 0)), 0.26, 0.12, 0.28, [0.7, 0.7, 0.68])
    const sh = V(0.24, 1.08, 0).applyMatrix4(bk), sh2 = V(-0.24, 1.08, 0).applyMatrix4(bk), hand = V(0, 11.0, PZ + 0.55), hand2 = V(-0.2, 10.95, PZ + 0.85)
    rod(E, sh, sh.clone().lerp(hand, 0.5).add(V(0, -0.1, 0)), 0.1, [0.55, 0.6, 0.06]), rod(E, sh.clone().lerp(hand, 0.5).add(V(0, -0.1, 0)), hand, 0.09, [0.55, 0.6, 0.06])
    rod(E, sh2, sh2.clone().lerp(hand2, 0.5).add(V(0, -0.15, 0)), 0.1, [0.55, 0.6, 0.06]), rod(E, sh2.clone().lerp(hand2, 0.5).add(V(0, -0.15, 0)), hand2, 0.09, [0.55, 0.6, 0.06])
    lineman.flood = V(0.45, 1.25, 0.3).applyMatrix4(bk), E.box(M(lineman.flood.x, lineman.flood.y, lineman.flood.z), 0.22, 0.16, 0.12, D_)
    // cones
    for (const [x, z] of [[-9, -1.2], [-9.5, -3.3], [3.5, -2], [5.5, -3.2], [-12, 0.4]]) { const cg = new THREE.ConeGeometry(0.17, 0.72, 12).translate(x, 0.36, z).toNonIndexed(); cg.deleteAttribute('uv'); const cc = new Float32Array(cg.attributes.position.count * 3); for (let i = 0; i < cg.attributes.position.count; i++) { const y = cg.attributes.position.getY(i); cc.set(y > 0.38 && y < 0.5 ? [0.8, 0.8, 0.8] : [0.6, 0.12, 0.02], i * 3) } cg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); TG.push(cg); E.box(M(x, 0.02, z), 0.42, 0.04, 0.42, [0.05, 0.05, 0.05]) }
    E.mesh(glazed({ roughness: 0.45 }))
    const wg = new THREE.Mesh(mergeG(TG), barkM); wg.castShadow = true, scene.add(wg)
    // icicles off the truck: bumper, body, mirrors, boom
    for (let x = -3.55; x < 3.9; x += rr(0.05, 0.12)) for (const s of [-1, 1]) { const q = Lp(x, x > 1.4 ? 0.95 : 0.93, s * (x > 1.4 ? 1.2 : 1.22)); icicle(q.x, q.y, q.z, 0.02 + Math.pow(rr(), 2) * 0.2) }
    for (let k = 0.05; k < 0.95; k += rr(0.01, 0.025)) { const q = tp.clone().lerp(elbow, k); icicle(q.x, q.y - 0.17, q.z, 0.02 + Math.pow(rr(), 2.5) * 0.25); const q2 = elbow.clone().lerp(tgt, k); icicle(q2.x, q2.y - 0.14, q2.z, 0.02 + Math.pow(rr(), 2.5) * 0.2) }
    // the lights: beacons on the cab roof, headlights, the flood in the bucket
    for (const s of [-1, 1]) {
      const p = Lp(1.9, 2.82, s * 0.55), sl = new THREE.SpotLight(0xff8a1c, 0, 0, 0.32, 0.55, 2); sl.position.copy(p), scene.add(sl, sl.target), LIGHTS.push(sl)
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 8, 0, TAU, 0, Math.PI / 2).translate(p.x, p.y - 0.05, p.z), new THREE.MeshBasicMaterial({ color: 0xff7a10 })); scene.add(dome), (sl.userData.dome = dome)
      const hl = halo(0xff8a20, 1.6, 0); hl.position.copy(p), scene.add(hl), (sl.userData.halo = hl)
    }
    const flood = new THREE.SpotLight(0xdfe8ff, 0, 0, 0.5, 0.6, 2); flood.position.copy(lineman.flood), flood.target.position.set(0, 10.8, PZ - 0.2), flood.castShadow = true, flood.shadow.mapSize.set(2048, 2048), (flood.shadow.bias = -0.0004), (flood.shadow.normalBias = 0.02), (flood.shadow.camera.near = 0.3), (flood.shadow.camera.far = 30); scene.add(flood, flood.target), LIGHTS.push(flood)
    const fh = halo(0xe8f0ff, 0.6, 0.5); fh.position.copy(lineman.flood), scene.add(fh)
    for (const s of [-1, 1]) {
      const p = Lp(3.98, 1.2, s * 0.8), sl = new THREE.SpotLight(0xffe2b8, 0, 0, 0.42, 0.45, 2); sl.position.copy(p), sl.target.position.copy(Lp(30, -1.5, s * 2)), scene.add(sl, sl.target), LIGHTS.push(sl)
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16).rotateY(Math.PI / 2).translate(p.x - 0.02, p.y, p.z), new THREE.MeshBasicMaterial({ color: 0xfff0dd })); scene.add(lens)
      const hl = halo(0xffe8c8, 2.2, 0.7); hl.position.copy(p).add(V(-0.05, 0, 0)), scene.add(hl)
    }
  }

  // ---- the candle-lit windows' light on the snow outside, and the arc
  const WL = []
  for (const W of WINS) if (W.type === 1) { const l = new THREE.PointLight(0xff9a48, 0, 0, 2); l.position.copy(W.c).addScaledVector(W.n, 0.45).add(V(0, -0.35, 0)), scene.add(l), (WL[W.li] = l) }
  const arcL = new THREE.PointLight(0x9fe2ff, 0, 0, 2); arcL.position.copy(P_ARC).add(V(-0.6, 1.1, 0.7)) // (off the wire: a light on a surface blooms the frame white), scene.add(arcL)
  const arcH = halo(0xbfeaff, 3, 0), arcC = halo(0xffffff, 0.6, 0); arcH.position.copy(P_ARC), arcC.position.copy(P_ARC), scene.add(arcH, arcC)
  const ALL = [...WL, ...LIGHTS, arcL] // 13 + 2 + 1 + 2 + 1
  if (DBG) console.log('lights', ALL.length)

  // ---- the cars at the curb and in the driveways, cased in ice
  {
    const cb = emitter(), cd = emitter(), W1c = [1, 1, 1]
    const PR = [[-2.05, 0.3], [2.05, 0.3], [2.1, 0.72], [1.05, 0.86], [0.5, 1.38], [-1.15, 1.42], [-1.7, 0.98], [-2.08, 0.9]], zw = y => (y > 1 ? 0.72 : 0.87)
    const side = PR.map(([x, y]) => [V(x, y, -zw(y)), V(x, y, zw(y))]), ctr = [V(-0.2, 0.8, -0.87), V(-0.2, 0.8, 0.87)]
    for (let i = 0; i < PR.length; i++) { const j = (i + 1) % PR.length; cb.quad(side[i][0], side[j][0], side[j][1], side[i][1], W1c); for (const k of [0, 1]) cb.tri(ctr[k], side[i][k], side[j][k], W1c) }
    const glass = [0.05, 0.055, 0.065], gl = (a, b, c, d) => cd.quad(a, b, c, d, glass)
    gl(V(1.0, 0.9, -0.74), V(0.53, 1.34, -0.68), V(0.53, 1.34, 0.68), V(1.0, 0.9, 0.74)), gl(V(-1.66, 1.0, -0.7), V(-1.14, 1.38, -0.66), V(-1.14, 1.38, 0.66), V(-1.66, 1.0, 0.7))
    for (const z of [-0.725, 0.725]) gl(V(-1.5, 1.0, z * 1.005), V(0.85, 1.0, z * 1.005), V(0.42, 1.33, z * 1.005), V(-1.08, 1.36, z * 1.005))
    for (const z of [-0.6, 0.6]) cd.box(M(2.08, 0.62, z), 0.04, 0.12, 0.3, [0.5, 0.45, 0.32]), cd.box(M(-2.09, 0.7, z), 0.04, 0.1, 0.28, [0.25, 0.02, 0.01])
    for (const z of [-0.95, 0.95]) cd.box(M(0.75, 1.0, z), 0.12, 0.1, 0.12, [0.03, 0.03, 0.03])
    const wheel = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16).rotateX(Math.PI / 2).toNonIndexed(); wheel.deleteAttribute('uv'), wheel.setAttribute('color', new THREE.BufferAttribute(new Float32Array(wheel.attributes.position.count * 3).fill(0.02), 3))
    const dg = mergeG([cd.geom(), ...[-1.35, 1.32].flatMap(x => [-0.78, 0.78].map(z => wheel.clone().translate(x, 0.32, z)))]), bg = cb.geom()
    seed(33); const CC = [0x4a4d52, 0x0b0c0f, 0x6a0d0a, 0x0e1c3c, 0x8a8a88, 0x1d2a1d]
    const spots = [[-17, 3.0, 0], [14, 3.0, 0], [38, 3.0, Math.PI], ...HOUSES.filter(h => Math.abs(h.x) < 80 && h.garage && rr() < 0.7).map(h => { const d = DRV[HOUSES.indexOf(h)]; return [(d.x + d.y) / 2, h.side * 11.5, Math.PI / 2] })]
    for (const [x, z, a] of spots) {
      if (Math.hypot(x + 17.5, z - 9) < 9) continue // (out of the last shot's foreground)
      const mt = new THREE.MeshPhysicalMaterial({ color: CC[Math.floor(rr(CC.length))], roughness: 0.35, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.03, vertexColors: true, side: THREE.DoubleSide })
      const T = M(x, 0, z, 0, a), b = new THREE.Mesh(bg, mt), d = new THREE.Mesh(dg, trimM); b.applyMatrix4(T), d.applyMatrix4(T), (b.castShadow = d.castShadow = b.receiveShadow = true), scene.add(b, d)
      for (let u = -2.0; u < 2.05; u += rr(0.04, 0.1)) for (const s of [-1, 1]) { const q = V(u, 0.29, s * 0.86).applyMatrix4(T); icicle(q.x, q.y, q.z, 0.015 + Math.pow(rr(), 2.2) * 0.14) }
      for (const s of [-1, 1]) for (let u = -0.8; u < 0.8; u += rr(0.04, 0.09)) { const q = V(s * 2.08, 0.29, u).applyMatrix4(T); icicle(q.x, q.y, q.z, 0.015 + Math.pow(rr(), 2.2) * 0.12) }
    }
  }

  // ---- picket fences along some of the front yards, a fringe under each rail
  {
    const E = emitter(); seed(41)
    for (const h of HOUSES) {
      if (Math.abs(h.x) > 90 || rr() < 0.45) continue
      const z = h.side * 7.9, d = DRV[HOUSES.indexOf(h)]
      for (let x = h.x - 12; x < h.x + 12; x += 0.16) { if (x > d.x - 0.3 && x < d.y + 0.3) continue; if (Math.abs(x - h.x) < 0.8 && h.porch) continue; E.box(M(x, 0.55, z), 0.08, 1.0, 0.025, WHITE); E.tri(V(x - 0.04, 1.05, z + 0.013), V(x + 0.04, 1.05, z + 0.013), V(x, 1.12, z + 0.013), WHITE) }
      for (const y of [0.3, 0.85]) for (let x = h.x - 12; x < h.x + 12; x += 2.4) { if (x + 2.4 > d.x - 0.3 && x < d.y + 0.3) continue; E.box(M(x + 1.2, y, z + h.side * 0.035), 2.4, 0.07, 0.04, WHITE); for (let k = 0; k < 2.4; k += rr(0.03, 0.08)) icicle(x + k, y - 0.035, z + h.side * 0.035, 0.01 + Math.pow(rr(), 2) * 0.1) }
    }
    E.mesh(trimM)
  }

  // ---- the ground: old snow under a crust of ice, lawns, sidewalks (glazed concrete), driveways; the crust glitters, each
  //      grain its own facet catching the lights. Plough ridges along both curbs
  {
    const SZ = 300, g = new THREE.PlaneGeometry(SZ, 90, 600, 180).rotateX(-Math.PI / 2), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), az = Math.abs(z); p.setY(i, az < ROAD + 0.3 ? -0.3 : az < 7.6 && az > 6 ? 0.16 : 0.2 + (az > 7.6 ? (hash(Math.floor(x * 0.7) + Math.floor(z * 0.7) * 131) * 0.02 + Math.sin(x * 0.4 + z * 0.3) * 0.03) : 0)) }
    g.computeVertexNormals()
    const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.85, clearcoat: 1, clearcoatRoughness: 0.12 })
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { DRV: { value: DRV } })
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; uniform vec4 DRV[${DRV.length}]; ${NOISE} float snowy;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float az = abs(vWP.z); float walk = step(6., az) * step(az, 7.6), drv = 0.;
          for (int k = 0; k < ${DRV.length}; k++) drv = max(drv, step(DRV[k].x, vWP.x) * step(vWP.x, DRV[k].y) * step(.5, vWP.z * DRV[k].z) * step(4.6, az) * step(az, 17.));
          float pave = max(walk, drv), ptch = smoothstep(.45, .7, fbm(vWP.xz * .8));
          vec3 sn = vec3(.62, .64, .7) * (.9 + .1 * fbm(vWP.xz * 3.));
          vec3 cs = mix(vec3(.14, .14, .15) * (.8 + .3 * vn(vWP.xz * 9.)), sn * .9, ptch * .7);
          diffuseColor.rgb = mix(sn, cs, pave); snowy = 1. - pave * (1. - ptch);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(.35, .85, snowy);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { vec3 gc = floor(vWP * 42.); float gh = h31(gc), far = smoothstep(8., 22., length(vWP - cameraPosition));
            vec3 gr = vec3(h31(gc + 1.7), h31(gc + 3.1), h31(gc + 5.3)) - .5;
            normal = normalize(normal + gr * 1.7 * step(.5, gh) * (1. - far) * snowy); }`)
        .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\n clearcoatNormal = normal;')
    }
    m.customProgramCacheKey = () => 'ground'
    const gm = new THREE.Mesh(g, m); gm.receiveShadow = true, scene.add(gm)
    // the plough ridges: lumpy banks along the curbs, dirty on the road side, broken at the driveways
    const rp = [], ri = [], rc = [], NX = 1200, NS = 9
    for (const sd of [-1, 1]) {
      const base = rp.length / 3
      for (let i = 0; i <= NX; i++) {
        const x = -150 + (i * 300) / NX, gap = DRV.some(d => d.z === sd && x > d.x + 0.3 && x < d.y - 0.3) ? 0.12 : 1, hh = (0.35 + 0.35 * (Math.sin(x * 0.31) * 0.5 + 0.5) * hash(Math.floor(x * 1.3)) + 0.15 * Math.sin(x * 2.3)) * gap
        for (let k = 0; k <= NS; k++) { const u = k / NS, z = sd * (ROAD - 0.25 + u * 1.6) + 0.12 * Math.sin(x * 0.9 + k), y = 0.02 + hh * Math.pow(Math.sin(u * Math.PI), 1.3) * (0.75 + 0.5 * hash(Math.floor(x * 2.1) * 3 + k)) + 0.05 * hash(i * 7 + k); rp.push(x, y, z); const dirt = clamp(1 - u * 2.2) * 0.5; rc.push(lerp(0.62, 0.22, dirt), lerp(0.64, 0.2, dirt), lerp(0.7, 0.18, dirt)) }
      }
      for (let i = 0; i < NX; i++) for (let k = 0; k < NS; k++) { const a = base + i * (NS + 1) + k, b = a + NS + 1; sd > 0 ? ri.push(a, a + 1, b, b, a + 1, b + 1) : ri.push(a, b, a + 1, b, b + 1, a + 1) }
    }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)), rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3)), rg.setIndex(ri), rg.computeVertexNormals()
    const rgm = new THREE.Mesh(rg, glazed({ roughness: 0.8, clearcoatRoughness: 0.1 })); rgm.receiveShadow = true, scene.add(rgm)
  }

  // ---- the road: black ice over asphalt, a mirror (the beacons, the headlights, the flashes in it), ripples frozen in,
  //      packed snow left between the wheel tracks and along the crown
  DETAIL.push(WIRE_IC)
  {
    const sh = {
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 amb, fogC; uniform float fogD, time; varying vec4 vUv; varying vec3 vW; ${NOISE} ${LIT}
        void main(){
          vec3 Vv = normalize(cameraPosition - vW); float F = .02 + .98 * pow(1. - max(Vv.y, 0.), 5.);
          float az = abs(vW.z), tr = min(abs(az - 1.15), abs(az - 2.85));
          float sn = smoothstep(.3, .75, tr) * smoothstep(.35, .62, fbm(vW.xz * vec2(.25, 1.1)) + .12) + smoothstep(3.4, 3.9, az) * .8; sn = clamp(sn, 0., 1.);
          float rip = fbm(vW.xz * vec2(1.3, 2.4) + fbm(vW.xz * .3) * 2.);
          vec2 d = (vec2(fbm(vW.xz * 4.), fbm(vW.xz * 4. + 7.)) - .5) * .02 + (rip - .5) * vec2(.006, .014);
          vec4 u = vUv; u.xy += d * u.w * (1. + sn * 2.); vec3 r = vec3(0.);
          for (int k = 0; k < 4; k++) { vec2 o = (vec2(float(k - (k / 2) * 2), float(k / 2)) - .5) * (.003 + sn * .01) * u.w; r += texture2DProj(tDiffuse, vec4(u.xy + o, u.zw)).rgb; } r *= .25;
          vec3 asph = vec3(.022, .022, .025) * (.75 + .5 * vn(vW.xz * 11.)) ;
          float yl = (1. - smoothstep(.05, .07, abs(az - .12))) * step(.5, fract(vW.x * .0 + .7));
          vec3 base = mix(mix(asph, vec3(.42, .3, .04), yl * .8), vec3(.5, .52, .57) * (.85 + .15 * rip), sn);
          vec3 lit = amb + lightAt(vW + vec3(0., .02, 0.), vec3(0., 1., 0.), 0.) / 3.14159;
          float gl = mix(1., .35, sn);
          vec3 col = base * lit + r * (F * .9 + .06) * gl;
          float dist = length(cameraPosition - vW); col = mix(fogC, col, exp(-fogD * fogD * dist * dist));
          gl_FragColor = vec4(col, 1.); }`,
    }
    const road = new Reflector(new THREE.PlaneGeometry(300, 2 * ROAD + 0.6), { shader: sh, textureWidth: 1024, textureHeight: 1024, clipBias: 0.003, multisample: 0 })
    road.rotation.x = -Math.PI / 2, (road.position.y = 0), scene.add(road)
    Object.assign(road.material.uniforms, LU, { amb: FU.amb, fogC: FU.fogC, fogD: FU.fogD, time: U.time })
    const rb = road.onBeforeRender; road.onBeforeRender = function (...a) { DETAIL.forEach(m => m && (m.visible = false)); rb.apply(this, a); DETAIL.forEach(m => m && (m.visible = true)) }
  }

  // ---- the sky: the low deck of cloud, lit orange from beneath by the town that still has power, and the flashes in it
  const SKY = { fl: { value: new THREE.Vector4(0, 1, 0, 0) }, arcP: { value: P_ARC }, arcI: { value: 0 }, time: U.time }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), new THREE.ShaderMaterial({
    uniforms: SKY, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform vec4 fl; uniform vec3 arcP; uniform float arcI, time; varying vec3 vD; ${NOISE}
      void main(){
        vec3 d = normalize(vD); float h = max(d.y, 0.);
        vec2 cu = d.xz / (d.y + .1) * .9 + vec2(time * .006, time * .002);
        float c = fbm(cu * .7), c2 = fbm(cu * 2.1 + 5.);
        vec3 col = mix(vec3(.055, .038, .03), vec3(.016, .016, .02), smoothstep(0., .55, h)) * (.65 + .7 * c);
        float fa = max(dot(d, normalize(fl.xyz)), 0.);
        col += vec3(.3, .78, 1.) * fl.w * (pow(fa, 5.) * .16 + .01) * (.35 + 1.3 * c2 * c);
        float aa = max(dot(d, normalize(arcP - cameraPosition)), 0.);
        col += vec3(.4, .85, 1.) * arcI * (pow(aa, 6.) * .12 + .01) * (.4 + c2);
        col *= smoothstep(-.3, .02, d.y);
        gl_FragColor = vec4(col, 1.);
      }`,
  }))
  dome.renderOrder = -10, scene.add(dome)

  // ---- the freezing rain: streaks (each drop as far as it falls in a 1/30 s shutter), lit by whichever lights are near,
  //      bright where one is behind it (rain scatters forward); the box goes with the eye
  const RAIN = { box: { value: V(44, 20, 44) } }
  {
    const n = 26000, sd = new Float32Array(n * 8), e = new Float32Array(n * 2); seed(12)
    for (let i = 0; i < n; i++) { const s = [rr(), rr(), rr(), rr()]; sd.set(s, i * 8), sd.set(s, i * 8 + 4), (e[i * 2 + 1] = 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)), g.setAttribute('sd', new THREE.BufferAttribute(sd, 4)), g.setAttribute('e', new THREE.BufferAttribute(e, 1))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...FU, ...LU, ...RAIN }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 sd; attribute float e; uniform float phase, fogD; uniform vec3 box, amb; varying vec3 vC; ${LIT}
        void main(){
          float k = floor(17. + sd.w * 6.), u = fract(sd.y + phase * k), sp = box.y * k / 60.;
          vec3 vel = vec3(1.6, -sp, .5);
          vec3 p = vec3(sd.x * box.x, box.y * (1. - u), sd.z * box.z) + vec3(1.6, 0., .5) * (1. - u) * box.y / sp;
          vec3 lo = cameraPosition - box * .5; p.xz = lo.xz + mod(p.xz - lo.xz, box.xz); p.y += -.2;
          if (e > .5) p -= vel * .033;
          vec3 vc = normalize(cameraPosition - p), s = vec3(0.);
          for (int j = 0; j < ${NL}; j++) { vec3 l = LP[j].xyz - p; float d2 = dot(l, l) + .3; vec3 ld = l * inversesqrt(d2);
            float cone = LD[j].w < -1.5 ? 1. : smoothstep(LD[j].w, mix(LD[j].w, 1., .4), dot(-ld, LD[j].xyz));
            s += LC[j] * LP[j].w * cone / d2 * (.08 + 1.6 * pow(max(dot(-ld, vc), 0.), 6.)); }
          float dist = length(p - cameraPosition);
          vC = min(s * .018 + amb * 2., vec3(.35)) * smoothstep(.25, 1.5, dist) * exp(-dist * .06) * (1. - e * .8);
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
    })
    const rain = new THREE.LineSegments(g, m); rain.frustumCulled = false, (rain.visible = !Q.has('norain')), scene.add(rain), DETAIL.push(rain)
  }

  // ---- the sparks: molten metal thrown off the arc, falling with drag, cooling from white through orange to red, out
  //      when they reach the snow. Each born in one of the arc's bursts; streaks for the shutter
  {
    const n = 1400, at = new Float32Array(n * 8), v0 = new Float32Array(n * 6), e = new Float32Array(n * 2); seed(8)
    for (let i = 0; i < n; i++) {
      const [t0, d] = ARC[Math.floor(Math.pow(rr(), 0.8) * ARC.length)]; let b = t0 + rr() * d * 0.85; for (let k = 0; k < 6 && pulse(b, t0, d, ARC.findIndex(a => a[0] === t0)) < 0.5; k++) b = t0 + rr() * d * 0.85
      const s = [b, rr(0.6, 2.2), rr(0.35, 1.1), rr()], th = rr(TAU), sp = rr(1.5, 7), up = rr(-0.8, 0.6), v = [Math.cos(th) * sp, up * sp, Math.sin(th) * sp]
      at.set(s, i * 8), at.set(s, i * 8 + 4), v0.set(v, i * 6), v0.set(v, i * 6 + 3), (e[i * 2 + 1] = 1)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)), g.setAttribute('sp', new THREE.BufferAttribute(at, 4)), g.setAttribute('v0', new THREE.BufferAttribute(v0, 3)), g.setAttribute('e', new THREE.BufferAttribute(e, 1))
    const m = new THREE.ShaderMaterial({
      uniforms: { time: U.time, P0: { value: P_ARC } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 sp; attribute vec3 v0; attribute float e; uniform float time; uniform vec3 P0; varying vec3 vC;
        vec3 X(float tau, float a){ vec3 vT = vec3(.8, -9.81, .3) * tau; return P0 + vT * a + (v0 - vT) * tau * (1. - exp(-a / tau)); }
        void main(){
          float a = mod(time - sp.x, 60.), life = sp.y, on = step(a, life);
          vec3 p = X(sp.z, a), q = X(sp.z, max(a - .035, 0.)); float dead = step(p.y, .22); p.y = max(p.y, .22); q.y = max(q.y, .22);
          vec3 pp = e > .5 ? q : p; float k = clamp(a / life, 0., 1.);
          vec3 c = mix(vec3(1., .95, .8), vec3(1., .45, .08), smoothstep(0., .35, k)); c = mix(c, vec3(.6, .08, .01), smoothstep(.4, 1., k));
          vC = c * on * (1. - dead * .85) * (1. - k * .6) * (e > .5 ? .25 : 1.) * 3.;
          gl_Position = projectionMatrix * viewMatrix * vec4(pp, 1.);
        }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
    })
    const sp = new THREE.LineSegments(g, m); sp.frustumCulled = false, scene.add(sp)
  }

  // ---- the twig the film opens on: red maple, its buds at the nodes, cased in a clear sheath thicker underneath, lumpy
  //      where the drops froze one on another, icicles growing from it; bubbles caught in the ice; a drop forming at each
  //      icicle's tip, swelling until its weight beats the surface tension, then falling
  const MACRO = new THREE.Group(); scene.add(MACRO)
  const DROPS = []
  {
    const AX = UP.clone().cross(TD).normalize(), SIDE = UP.clone().cross(AX).normalize(), N = 140, len = 0.34, spine = s => TW.clone().addScaledVector(AX, (s - 0.5) * len).addScaledVector(UP, 0.012 * Math.sin(s * 3.2) - 0.02 * s * s).addScaledVector(SIDE, 0.008 * Math.sin(s * 5 + 1)), nodes = [0.18, 0.46, 0.74]
    const stem = tubes(), pts = [], rad = []; for (let i = 0; i <= N; i++) pts.push(spine(i / N)), rad.push(0.0022 * (1.15 - (i / N) * 0.35) + 0.0006 * nodes.reduce((s, nd) => s + Math.exp(-Math.pow((i / N - nd) / 0.012, 2)), 0))
    stem.add(pts, rad, i => (hash(i * 0.7) < 0.15 ? [0.12, 0.1, 0.08] : [0.07, 0.03, 0.022]), 12)
    const BUD = []
    for (const nd of nodes) for (const s of [-1, 1]) { const p = spine(nd), dir = UP.clone().multiplyScalar(0.45 * s).addScaledVector(SIDE, 0.9 * s).normalize(); BUD.push(new THREE.SphereGeometry(0.0016, 12, 8).scale(1, 1.7, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir)).translate(p.x + dir.x * 0.0035, p.y + dir.y * 0.0035, p.z + dir.z * 0.0035)) }
    { const p = spine(1).addScaledVector(AX, 0.003), d = AX.clone().add(V(0, 0.1, 0)).normalize(); BUD.push(new THREE.SphereGeometry(0.0021, 12, 8).scale(1, 1.8, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d)).translate(p.x, p.y, p.z)) }
    const budG = mergeG(BUD.map(g => { g = g.toNonIndexed(); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0).map((_, i) => [0.35, 0.04, 0.03][i % 3]), 3)); return g }))
    const sm = new THREE.Mesh(stem.geom(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })), bm = new THREE.Mesh(budG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }))
    MACRO.add(sm, bm)
    // the sheath: rings round the spine, radius = bark + ice, the ice deeper below (what runs round freezes at the bottom)
    const RS = 28, sp = [], si = []; seed(4); const BEADS = Array.from({ length: 70 }, () => [rr(), rr(TAU), rr(0.0003, 0.0011), rr(0.006, 0.02)]) // drops frozen on, one over another
    const TIPS = [[0.3, 0.022], [0.57, 0.038], [0.62, 0.012], [0.88, 0.028]]
    for (let i = 0; i <= N; i++) {
      const s = i / N, c = pts[i], t = (i < N ? pts[i + 1].clone().sub(c) : c.clone().sub(pts[i - 1])).normalize(), nn = V(0, 1, 0).addScaledVector(t, -t.y).normalize(), bb = t.clone().cross(nn)
      for (let k = 0; k < RS; k++) {
        const a = (k / RS) * TAU, dn = Math.max(0, -Math.cos(a)), lump = BEADS.reduce((q, [bs, ba, bA, bw]) => q + bA * Math.exp(-Math.pow((s - bs) / bw, 2)) * Math.pow(Math.max(0, Math.cos(a - ba)), 2), 0) + 0.0002 * Math.sin(s * 37)
        let r = rad[i] + 0.0016 + 0.0022 * Math.pow(dn, 1.5) + lump
        for (const nd of nodes) r += 0.0026 * Math.exp(-Math.pow((s - nd) / 0.02, 2)) * Math.pow(Math.max(0, Math.sin(a)) + Math.max(0, -Math.sin(a)), 2) * 0.8
        for (const [ts, L] of TIPS) r += L * 0.18 * Math.exp(-Math.pow((s - ts) / 0.025, 2)) * Math.pow(dn, 6)
        const dir = nn.clone().multiplyScalar(Math.cos(a)).addScaledVector(bb, Math.sin(a)); sp.push(c.x + dir.x * r, c.y + dir.y * r - 0.0008 * dn, c.z + dir.z * r)
      }
    }
    for (let i = 0; i < N; i++) for (let k = 0; k < RS; k++) { const a = i * RS + k, b = i * RS + ((k + 1) % RS); si.push(a, b, a + RS, b, b + RS, a + RS) }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)), sg.setIndex(si), sg.computeVertexNormals()
    const sheathM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.06, transmission: 1, thickness: 0.014, ior: 1.31, specularIntensity: 1, envMapIntensity: 2.5, attenuationColor: new THREE.Color(0.8, 0.9, 1), attenuationDistance: 0.025 })
    MACRO.add(new THREE.Mesh(sg, sheathM))
    // the icicles off it, and their drops
    for (const [ts, L] of TIPS) {
      const p = spine(ts), pts2 = []; for (let i = 0; i <= 14; i++) { const y = i / 14; pts2.push(new THREE.Vector2(Math.max(0.0002, L * 0.13 * Math.pow(1 - y, 0.9) * (1 + 0.12 * Math.sin(y * 31))), -y * L)) }
      const ig = new THREE.LatheGeometry(pts2.reverse(), 20).translate(p.x, p.y - rad[Math.round(ts * N)] - 0.003, p.z); MACRO.add(new THREE.Mesh(ig, sheathM))
      const tip = V(p.x, p.y - rad[Math.round(ts * N)] - 0.003 - L, p.z), dm = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), sheathM); MACRO.add(dm), DROPS.push({ tip, m: dm, per: LOOP / Math.round(LOOP / rr(2.2, 4.5)), off: rr() })
    }
    // bubbles in the ice
    const bub = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xcfd8e0, roughness: 0.2, emissive: 0x0b0d10 }), 90)
    for (let i = 0; i < 90; i++) { const s = rr(0.02, 0.98), c = spine(s), a = rr(TAU), r = 0.0024 + rr(0.0002, 0.0018); c.addScaledVector(UP, Math.cos(a) * r - 0.0006).addScaledVector(SIDE, Math.sin(a) * r), bub.setMatrixAt(i, M(c.x, c.y, c.z, 0, 0, 0, rr(0.00008, 0.00035))) }
    MACRO.add(bub)
    // the rest of the tree it hangs from: a few more iced twigs behind, out of focus
    const T2 = tubes(); seed(13); for (let k = 0; k < 5; k++) grow(T2, { ...SP.maple, depth: 1, sag: 0.4 }, TW.clone().addScaledVector(TD, rr(0.45, 1.3)).addScaledVector(AX, rr(-0.6, 0.2)).add(V(0, rr(-0.15, 0.3), 0)), AX.clone().multiplyScalar(rr(0.5, 1)).add(V(rr(-0.3, 0.3), rr(-0.3, 0.2), rr(-0.3, 0.3))).normalize(), rr(0.3, 0.7), rr(0.002, 0.004), 1)
    const tm = new THREE.Mesh(T2.geom(), barkM); MACRO.add(tm)
  }

  // ---- all the icicles: instanced in tiles (so what is off screen is culled), each tilted a little, lengths as grown
  {
    const T = new Map(); seed(77)
    for (const q of ICL) { const k = Math.floor(q[0] / 24) + ',' + Math.floor(q[2] / 24); (T.get(k) || T.set(k, []).get(k)).push(q) }
    for (const l of T.values()) { const im = new THREE.InstancedMesh(icG, iceM, l.length); l.forEach(([x, y, z, L, tl], i) => im.setMatrixAt(i, M(x, y, z, rr(-tl, tl), rr(TAU), rr(-tl, tl), V(0.1 * L + 0.0025, L, 0.1 * L + 0.0025)))); im.computeBoundingSphere(), scene.add(im), DETAIL.push(im) }
  }

  // ---- the camera: four shots; the first a macro, the depth of field on for it
  const bokeh = new BokehPass(scene, camera, { focus: 0.16, aperture: 0.06, maxblur: 0.016 }); composer.insertPass(bokeh, 1)
  const ms = new THREE.Vector2(), CAMO = Q.get('cam')?.split(',').map(Number)
  const look = V(), pos = V(), lk = V()

  return (t, p) => {
    const tt = (((t % LOOP) + LOOP) % LOOP)
    // lights: the candles, the beacons turning (one turn a second, the two half a turn apart), the flood and the
    // headlights steady, the arc
    WL.forEach((l, i) => (l.intensity = 4 * flick(t, i)))
    const [b1, b2, fl, h1, h2] = LIGHTS
    ;[b1, b2].forEach((b, k) => {
      const a = tt * TAU * 1 + k * Math.PI, d = V(Math.cos(a), -0.12, Math.sin(a)); b.target.position.copy(b.position).add(d), (b.intensity = 260)
      const tc = camera.position.clone().sub(b.position).normalize(), f = Math.pow(Math.max(0, d.dot(tc)), 6)
      b.userData.dome.material.color.setRGB(1, 0.48, 0.06).multiplyScalar(0.5 + 6 * f), (b.userData.halo.material.opacity = 0.15 + 1.2 * f), b.userData.halo.scale.setScalar(1.2 + 3 * f)
    })
    fl.intensity = 160, (h1.intensity = h2.intensity = 260)
    const ai = arcI(tt); arcL.intensity = ai * 800, (arcH.material.opacity = ai * 0.5), arcH.scale.setScalar(0.8 + 1.5 * ai), (arcC.material.opacity = Math.min(1, ai * 2)), arcC.scale.setScalar(0.2 + 0.3 * ai)
    const sk = skyI(tt); SKY.fl.value.set(...sk.d, sk.i), (SKY.arcI.value = ai)
    hemi.intensity = 1.3 + sk.i * 0.3 + ai * 0.2, hemi.color.setRGB(0.23 + sk.i * 0.2, 0.22 + sk.i * 0.5, 0.26 + sk.i * 0.6)
    scene.fog.color.copy(FOGC).add(new THREE.Color(0.012, 0.03, 0.04).multiplyScalar(sk.i + ai * 0.5))
    ALL.forEach((l, k) => { LP[k].set(l.position.x, l.position.y, l.position.z, l.intensity); LC[k].copy(l.color); if (l.isSpotLight) { const d = l.target.position.clone().sub(l.position).normalize(); LD[k].set(d.x, d.y, d.z, Math.cos(l.angle)) } else LD[k].set(0, -1, 0, -2) })
    // the drops at the twig's icicle tips
    for (const D of DROPS) { const u = (((tt / D.per + D.off) % 1) + 1) % 1, g = 0.82, r = 0.0026 * Math.cbrt(Math.min(u, g) / g); let y = D.tip.y - r * 0.9; if (u > g) { const a = (u - g) * D.per; y -= 4.9 * a * a } D.m.position.set(D.tip.x, y, D.tip.z), D.m.scale.set(r, r * (u > g ? 1.15 : 1.05), r), (D.m.visible = r > 0.0003 && D.tip.y - y < 0.5) }
    // the camera
    const S = SHOTS.find(s => tt >= s.t[0] && tt < s.t[1]) || SHOTS[0], u = smooth((tt - S.t[0]) / (S.t[1] - S.t[0]))
    pos.set(...S.p[0]).lerp(V(...S.p[1]), u), look.set(...S.l[0]).lerp(V(...S.l[1]), u)
    if (pointer.active && !REC) ms.lerp(pointer, 0.05)
    if (CAMO) pos.set(CAMO[0], CAMO[1], CAMO[2]), look.set(CAMO[3], CAMO[4], CAMO[5])
    camera.position.copy(pos), camera.lookAt(look)
    const dd = pos.distanceTo(look), R = V().setFromMatrixColumn(camera.matrix, 0)
    camera.position.addScaledVector(R, ms.x * dd * 0.04).add(V(0, ms.y * dd * 0.025, 0)), camera.lookAt(look)
    camera.fov = CAMO?.[6] || S.fov, (camera.near = S.near || 0.08), camera.updateProjectionMatrix()
    bokeh.enabled = !!S.dof && !Q.has('nodof'), (bokeh.uniforms.focus.value = dd)
    MACRO.visible = !!S.dof || !!CAMO
    dome.position.copy(camera.position)
  }
}, { loop: LOOP, eye: [-30, 2, 2], fog: 0.016, bloom: 0.7, parallax: 0, poster: 0.42 })
