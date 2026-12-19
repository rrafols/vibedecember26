// santa's run: an old natural-ice bobsleigh run on a forested mountainside on Christmas Eve, and Santa taking it. A
// trough of packed snow glazed with ice, nearly 1.2 km of it and wide enough for the team, snaking down the slope
// through a right kink, the big left-hander, an S, the horseshoe, under a footbridge, the slalom, the hairpin, a right and
// a left, the long right sweep, under a second footbridge to the finish, the outer walls banked past the vertical to an
// overhanging lip; eight stands full of people with lanterns, chalets with lit windows, a decorated tree at the finish,
// strings of coloured lights sagging along both lips, twenty-eight floodlamps on gallows poles. Santa's sleigh comes down
// it behind eight reindeer in pairs and Rudolph leading, lifts off past the finish, flies a wide arc out over the valley
// across the moon and back high over the run, hooks round behind the start and comes down onto the top of the run for the
// next pass.
// What is simulated: the whole loop is integrated when the page loads (480 Hz, semi-implicit Euler, two loops; the second
// is kept, its last half second blended into the end of the first so it runs on into itself). The sleigh is a 6-DOF rigid
// body (mass, box inertia tensor, quaternion orientation, Euler's equations for the spin) standing on eight runner points
// and four guard points; each touches the analytic trough (a pipe of radius 2.4 m between the lips) through a penalty
// spring-damper, with anisotropic Coulomb friction (μ 0.012 along the runner, 0.18 across), the front runners steered
// by Santa toward the run's heading and down off the wall when he rides above the balance line; gravity, quadratic air
// drag and angular damping act on it. The team are five bodies (four pairs, Rudolph): their hooves hold them to the ice
// (penalty contact) and drive them toward a pace with limited force; they read the run fifty metres ahead and ease off for
// the curves, so neither they nor the sleigh they pull take the banking above 50°, and each pair runs a touch faster or
// slower to keep its distance to the pair ahead. The wheelers are buckled to the sleigh's pole through a neck yoke (two
// stiff spring-dampers, either side of the pair), and the pole is stiff in pitch and yaw too, so the sleigh trails in line
// behind its team, banks with the wheelers, and is steered and held back through the pole; the other pairs are joined
// by traces, ropes that pull and never push. Past the finish the team flies in file: Rudolph follows a timed path with a
// PD force (magic, but forces); the path is a smoothed curve through the waypoints, flown no faster than lets the team
// round each turn banked 47°, the cruise on the straights set so they land on time. Each pair flies the same line behind
// him at the length of its traces. Each reindeer banks into its turn like an aircraft (the apparent gravity of the turn,
// not the traces' pull, down through its feet; never past 50°, never inverted) and rolls toward it at a finite rate, on
// the ice too. The sleigh hangs from the pole on a lift applied above its centre of mass, so it banks into the turns
// and swings; on the way back Santa lines it up over the trough and it settles onto its runners. The sack is a damped spring mass and Santa leans against the lateral g, both driven by the sleigh's
// own acceleration; the reindeer's bells are pendulums driven by their bodies'. Spray, hoof kicks and the sparkle trail
// are particles thrown from the stored states, so any frame of the loop is exact.
// The models are built in code: lofts (rings of their own size swept along smoothed paths), tubes, lathes and lumpy
// ellipsoids, coloured per vertex. The sleigh: a lacquered tub with gold filigree, swan-neck scrolls, runners curling on
// S-braces, a buttoned velvet seat, a tartan rug, bells, two brass lanterns, the sack of wrapped presents. Santa: coat,
// fur, belt, beard and moustache, spectacles, stocking cap, mittens on the reins. The reindeer: a sculpted body with
// its coat dark on the back and pale under, a shaggy throat, a head with ears, eyes and nostrils, antlers with tines,
// a red harness, and legs of three bones run by inverse kinematics through a transverse gallop (each hoof planted on
// the ice through its stance), blending to a flying stretch in the air. The pines come in three levels of detail
// (branch whorls with snow along them near the eye, ragged tiers in the middle distance, plain tiers far off), each
// tree sorted into one every frame by its distance from the camera.
// Lights: the twenty-eight floodlamps and four moving or point lights (Rudolph's red nose, the sleigh's two lanterns, the tree)
// are a loop in every lit material, through three's physical BRDF, with soft analytic shadows of the sleigh and team;
// about two and a half thousand fairy lights glow on the lips (their light baked onto the snow and ice around them), the crowd's
// lanterns, windows, the tree's lights and star, the stars and a faint aurora. Ice anisotropic and grooved along the run,
// snow that glints, flakes lit in the lamp cones, and a motion-blur pass reprojecting every pixel.
// Click: Santa throws a present at the spot; it tumbles as a rigid box on the same contact and friction model, knocks
// against posts, benches, roofs, lamp poles, people and the other presents, thuds into the snow throwing up a puff, and
// crashes through the pines' boughs (they drag at it, sway and drop their snow); once still it sleeps until knocked.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// ---- the kit: seeded randomness and noise, a geometry bag (merged per material), a hand-held camera rig, shader snow,
//      soft glow sprites, a night sky, vertex paint
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let sd = 7
const rr = (a = 1, b) => { sd = (sd * 16807) % 2147483647; const u = (sd - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
const seed = s => (sd = s)
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const hash2 = (x, y) => hash(x * 12.9898 + y * 78.233)
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lerp = (a, b, t) => a + (b - a) * t
const vn1 = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u }
const fbm1 = (x, o = 4) => { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) (s += a * vn1(x)), (n += a), (x = x * 2.07 + 13.1), (a *= 0.5); return s / n }
const vn2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v) }
const fbm2 = (x, y, o = 5) => { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) (s += a * vn2(x, y)), (n += a), ([x, y] = [x * 1.9 + y * 0.6 + 7.3, y * 1.9 - x * 0.6 + 3.1]), (a *= 0.5); return s / n }
const ridged = (x, y, o = 5) => { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) (s += a * (1 - Math.abs(vn2(x, y) * 2 - 1))), (n += a), ([x, y] = [x * 2.03 + 1.7, y * 2.03 - 4.1]), (a *= 0.5); return s / n }

// a transform: position, Euler (YXZ) and scale in one call
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? V(s, s, s) : s)
const mul = (...m) => m.reduce((a, b) => a.multiply(b), new THREE.Matrix4())

// ---- a bag: static pieces, already placed, merged into one mesh per material
const only = g => { g = g.index ? g.toNonIndexed() : g; const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); if (!g.attributes.normal) g.computeVertexNormals(); o.setAttribute('normal', g.attributes.normal); if (g.attributes.uv) o.setAttribute('uv', g.attributes.uv); else o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (g.attributes.color) o.setAttribute('color', g.attributes.color); return o }
const bag = () => {
  const B = new Map()
  const add = (g, m, mat) => { g = only(g); if (mat) g.applyMatrix4(mat); (B.get(m) || B.set(m, []).get(m)).push(g); return g }
  const build = (parent, o = {}) => {
    const out = []
    for (const [m, gs] of B) {
      const col = gs.some(g => g.attributes.color); if (col) gs.forEach(g => { if (!g.attributes.color) { const c = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(c, 3)) } })
      const mesh = new THREE.Mesh(mergeGeometries(gs), m); mesh.castShadow = o.cast ?? true, (mesh.receiveShadow = o.receive ?? true), parent.add(mesh), out.push(mesh)
    }
    B.clear(); return out
  }
  return { add, build }
}

// ---- a hand on a dolly: a closed loop of camera keys (eased, with holds), plus a small head move that follows the mouse
const rig = (keys, o = {}) => {
  const pc = new THREE.CatmullRomCurve3(keys.map(k => V(...k.p)), true, 'centripetal'), lc = new THREE.CatmullRomCurve3(keys.map(k => V(...k.l)), true, 'centripetal')
  const W = keys.map(k => k.w ?? 1), T = W.reduce((a, b) => a + b, 0), n = keys.length, ms = new THREE.Vector2(), R = V(), Up = V()
  const at = p => { let a = (((p % 1) + 1) % 1) * T, i = 0; while (i < n - 1 && a > W[i]) (a -= W[i]), i++; const hold = keys[i].hold ?? 0.25, f = clamp((a / W[i] - hold / 2) / (1 - hold)); return (i + smooth(smooth(f))) / n }
  return (camera, p) => {
    const u = at(p), pos = pc.getPoint(u), look = lc.getPoint(u)
    if (pointer.active && !REC) ms.lerp(pointer, o.follow ?? 0.05)
    camera.position.copy(pos), camera.lookAt(look)
    const d = pos.distanceTo(look), k = o.mouse ?? 0.5
    R.setFromMatrixColumn(camera.matrix, 0), Up.setFromMatrixColumn(camera.matrix, 1)
    camera.position.addScaledVector(R, ms.x * k * d * 0.1).addScaledVector(Up, ms.y * k * d * 0.06)
    camera.lookAt(look)
    return { pos, look, dist: d }
  }
}

// ---- snow as points, all in the shader: each flake falls a whole number of times per loop (so the video loops), drifts on
//      its own slow sway, and is drawn as a soft disc that shrinks with distance. follow: the box is relative to the eye
//      and wraps round it, so it snows wherever the camera goes
const snow = (scene, o = {}) => {
  const n = o.n ?? 6000, [x0, x1, y0, y1, z0, z1] = o.box ?? [-10, 10, 0, 10, -10, 10], a = new Float32Array(n * 4), p = new Float32Array(n * 3)
  seed(o.seed ?? 99); for (let i = 0; i < n; i++) a.set([rr(), rr(), rr(), rr()], i * 4)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)), g.setAttribute('seed', new THREE.BufferAttribute(a, 4))
  const m = new THREE.ShaderMaterial({
    uniforms: { phase: U.phase, lo: { value: V(x0, y0, z0) }, hi: { value: V(x1, y1, z1) }, size: { value: o.size ?? 0.05 }, falls: { value: o.falls ?? 3 }, col: { value: new THREE.Color(o.color ?? 0xe8eeff) }, wind: { value: o.wind ?? 0.6 }, alpha: { value: o.alpha ?? 0.85 }, res: U.res },
    vertexShader: `attribute vec4 seed; uniform float phase, size, falls, wind; uniform vec3 lo, hi; uniform vec2 res; varying float vA;
      void main(){
        vec3 d = hi - lo; float k = floor(falls + seed.w * 3.); float u = fract(seed.y + phase * k);
        float sw = 6.2831853 * (phase * (1. + floor(seed.z * 3.)) + seed.x);
        vec3 p = vec3(lo.x + fract(seed.x + wind * u * 0.12) * d.x + 0.25 * sin(sw), hi.y - u * d.y, lo.z + seed.z * d.z + 0.25 * cos(sw * 1.3));
        float under = 1.;
        #ifdef FOLLOW
          // the box slides with the eye across the ground (flakes stay put in the world and only wrap round far away,
          // faded out before they get there); up and down it stays where it is, so it snows down to the ground everywhere
          p.xz = cameraPosition.xz + mod(p.xz - cameraPosition.xz - lo.xz, d.xz) + lo.xz;
          under = smoothstep(.5 * d.x, .32 * d.x, length(p.xz - cameraPosition.xz));
        #endif
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        gl_PointSize = min(size * (0.6 + seed.w) * res.y / -mv.z, res.y * 0.012); vA = under * smoothstep(0., .06, u) * smoothstep(1., .9, u);
      }`,
    fragmentShader: `uniform vec3 col; uniform float alpha; varying float vA; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q); if (r > .5) discard; gl_FragColor = vec4(col, alpha * vA * smoothstep(.5, .2, r)); }`,
    transparent: true, depthWrite: false, defines: o.follow ? { FOLLOW: 1 } : {},
  })
  const pts = new THREE.Points(g, m); pts.frustumCulled = false, scene.add(pts); return pts
}

// ---- soft round glow (for halos round lamps, beams' ends, sparks)
let GT = null
const glowTex = () => {
  if (GT) return GT
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,1)'), r.addColorStop(0.15, 'rgba(255,255,255,.55)'), r.addColorStop(0.45, 'rgba(255,255,255,.12)'), r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r, g.fillRect(0, 0, 128, 128); return (GT = new THREE.CanvasTexture(c))
}
const halo = (color, size = 1, o = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s }

// ---- a night sky: a dome shaded from the horizon glow up to black, and stars (small, varied, a few bright)
const sky = (scene, o = {}) => {
  const r = o.r ?? 150, top = new THREE.Color(o.top ?? 0x02040c), hor = new THREE.Color(o.horizon ?? 0x1a2240)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 24), new THREE.ShaderMaterial({
    uniforms: { top: { value: top }, hor: { value: hor }, glow: { value: new THREE.Color(o.glow ?? 0x000000) }, gdir: { value: V(...(o.gdir ?? [0, 0, -1])).normalize() } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform vec3 top, hor, glow, gdir; varying vec3 vD; void main(){ float h = clamp(vD.y, 0., 1.); vec3 c = mix(hor, top, pow(h, .45)); c += glow * pow(max(0., dot(vD, gdir)), 6.) * (1. - h); gl_FragColor = vec4(c, 1.); }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  }))
  dome.renderOrder = -10, scene.add(dome)
  const n = o.stars ?? 2500, p = new Float32Array(n * 3), s = new Float32Array(n)
  seed(o.seed ?? 31); for (let i = 0; i < n; i++) { const u = rr(), v = rr() * 0.92 + 0.08, th = u * TAU, ph = Math.acos(1 - v); p.set([Math.sin(ph) * Math.cos(th) * r * 0.95, Math.cos(ph) * r * 0.95, Math.sin(ph) * Math.sin(th) * r * 0.95], i * 3), (s[i] = Math.pow(rr(), 8) * 3 + 0.4) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)), g.setAttribute('sz', new THREE.BufferAttribute(s, 1))
  const st = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { res: U.res }, vertexShader: `attribute float sz; uniform vec2 res; varying float vS; void main(){ vS = sz; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = sz * res.y / 900.; }`, fragmentShader: `varying float vS; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vec3(.85, .9, 1.) * min(1., vS * .5), smoothstep(.5, 0., r)); }`, transparent: true, depthWrite: false, fog: false }))
  st.renderOrder = -9, scene.add(st)
  return { dome, stars: st }
}

// ---- a cone of light in the air (a beam), additive, bright at the source and fading with length and at its rim
const beam = (len, r0, r1, color, k = 0.35) => {
  const g = new THREE.CylinderGeometry(r0, r1, len, 24, 8, true).translate(0, -len / 2, 0).rotateX(-Math.PI / 2)
  const m = new THREE.ShaderMaterial({
    uniforms: { col: { value: new THREE.Color(color) }, k: { value: k }, len: { value: len } },
    vertexShader: `varying float vZ; varying vec3 vN, vV; void main(){ vZ = position.z; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 col; uniform float k, len; varying float vZ; varying vec3 vN, vV; void main(){ float f = pow(abs(dot(vN, vV)), 1.5); float a = k * f * pow(1. - clamp(vZ / len, 0., 1.), 1.6); gl_FragColor = vec4(col * a, 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  })
  return new THREE.Mesh(g, m)
}

// vertex colours from a function of position and normal (snow on what faces up, strata, grime…)
const paint = (g, f) => { const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3), col = new THREE.Color(); for (let i = 0; i < p.count; i++) { f(col, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)); c.set([col.r, col.g, col.b], i * 3) } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g }

// ==== BEGIN SHARED (copied into e.js) ====
const D = Math.PI / 180, DS = 0.25, RC = 2.4, WID = RC - 1.8, G = 9.81, Y0 = 58   // WID: how much wider the trough is than a 1.8 m one
const softplus = (x, k) => k * Math.log1p(Math.exp(x / k)), clampN = (x, a, b) => Math.min(b, Math.max(a, x)), smoothN = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)), lerpN = (a, b, t) => a + (b - a) * t
// the run, piece by piece: [length m, turn °, grade]. A long start straight, a right kink, the big left-hander, an S, the
// horseshoe, the slalom (three linked turns), the hairpin, a right, a left, the long right sweep, the last kink, the outrun
const SEG = [[90, 0, 0.1], [45, 45, 0.11], [30, 0, 0.12], [70, -130, 0.09], [30, 0, 0.12], [45, 70, 0.11], [45, -70, 0.11], [30, 0, 0.12],
  [85, 185, 0.08], [30, 0, 0.12], [40, -60, 0.1], [40, 60, 0.1], [40, -60, 0.1], [35, 0, 0.12], [80, -170, 0.08], [30, 0, 0.12],
  [55, 90, 0.1], [30, 0, 0.12], [60, -80, 0.1], [35, 0, 0.12], [60, 120, 0.09], [30, 0, 0.12], [40, -45, 0.1], [35, 0, 0.09], [75, 0, -0.03]]
const SEG0 = SEG.reduce((a, s) => (a.push(a[a.length - 1] + s[0]), a), [0])   // where each piece starts
const TOTAL = SEG0[SEG.length], S_TO = SEG0[SEG.length - 1], FIN = S_TO - 8, START = 75, S_LAND = 45, N = Math.ceil(TOTAL / DS) + 1
const blur = (a, w) => { const r = Math.round(w / DS), o = new Float32Array(a.length), pre = new Float64Array(a.length + 1); for (let i = 0; i < a.length; i++) pre[i + 1] = pre[i] + a[i]; for (let i = 0; i < a.length; i++) { const lo = Math.max(0, i - r), hi = Math.min(a.length, i + r + 1); o[i] = (pre[hi] - pre[lo]) / (hi - lo) } return o }
const segArr = k => { const a = new Float32Array(N); let s0 = 0; for (const sg of SEG) { for (let i = Math.round(s0 / DS); i < Math.min(N, Math.round((s0 + sg[0]) / DS)); i++) a[i] = k === 1 ? (sg[1] * D) / sg[0] : sg[2]; s0 += sg[0] } return a }
const K = blur(blur(segArr(1), 6), 6), GR = blur(blur(segArr(2), 10), 10), KB = blur(K, 12), BL = new Float32Array(N), BR = new Float32Array(N)
for (let i = 0; i < N; i++) { const b = Math.min(1, Math.abs(KB[i]) * 35); BL[i] = (40 + (KB[i] < 0 ? 64 * b : 0)) * D; BR[i] = -(40 + (KB[i] > 0 ? 64 * b : 0)) * D }
const TP = new Float32Array(N * 3), TT = new Float32Array(N * 3), TL = new Float32Array(N * 3), TU = new Float32Array(N * 3)
{
  let x = 0, y = Y0, z = 0, ph = 0
  for (let i = 0; i < N; i++) { TP[i * 3] = x, (TP[i * 3 + 1] = y), (TP[i * 3 + 2] = z); ph += K[i] * DS; x += Math.sin(ph) * DS, (z += Math.cos(ph) * DS), (y -= GR[i] * DS) }
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3; let tx = TP[b] - TP[a], ty = TP[b + 1] - TP[a + 1], tz = TP[b + 2] - TP[a + 2]; const tn = Math.hypot(tx, ty, tz); tx /= tn, (ty /= tn), (tz /= tn)
    const ln = Math.hypot(tz, tx), lx = tz / ln, lz = -tx / ln
    TT[i * 3] = tx, (TT[i * 3 + 1] = ty), (TT[i * 3 + 2] = tz), (TL[i * 3] = lx), (TL[i * 3 + 1] = 0), (TL[i * 3 + 2] = lz)
    TU[i * 3] = ty * lz - 0, (TU[i * 3 + 1] = tz * lx - tx * lz), (TU[i * 3 + 2] = 0 - ty * lx)
  }
}
// the run's footprint (the landscape, the sky and the cameras are laid out round it)
const BB = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, y0: 1e9, y1: -1e9 }
for (let i = 0; i < N; i++) BB.x0 = Math.min(BB.x0, TP[i * 3]), (BB.x1 = Math.max(BB.x1, TP[i * 3])), (BB.z0 = Math.min(BB.z0, TP[i * 3 + 2])), (BB.z1 = Math.max(BB.z1, TP[i * 3 + 2])), (BB.y0 = Math.min(BB.y0, TP[i * 3 + 1])), (BB.y1 = Math.max(BB.y1, TP[i * 3 + 1]))
const CX = (BB.x0 + BB.x1) / 2, CZ = (BB.z0 + BB.z1) / 2, CY = (BB.y0 + BB.y1) / 2
// scalar track lookup into a scratch record
const TK = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, lx: 0, ly: 0, lz: 0, ux: 0, uy: 0, uz: 0, k: 0, g: 0, bl: 0, br: 0 }
const trk = s => {
  const f = clampN(s / DS, 0, N - 1.0001), i = Math.floor(f), u = f - i, a = i * 3, b = a + 3, v = 1 - u
  TK.px = TP[a] * v + TP[b] * u, (TK.py = TP[a + 1] * v + TP[b + 1] * u), (TK.pz = TP[a + 2] * v + TP[b + 2] * u)
  TK.tx = TT[a] * v + TT[b] * u, (TK.ty = TT[a + 1] * v + TT[b + 1] * u), (TK.tz = TT[a + 2] * v + TT[b + 2] * u)
  TK.lx = TL[a] * v + TL[b] * u, (TK.ly = 0), (TK.lz = TL[a + 2] * v + TL[b + 2] * u)
  TK.ux = TU[a] * v + TU[b] * u, (TK.uy = TU[a + 1] * v + TU[b + 1] * u), (TK.uz = TU[a + 2] * v + TU[b + 2] * u)
  TK.k = K[i] * v + K[i + 1] * u, (TK.g = GR[i] * v + GR[i + 1] * u), (TK.bl = BL[i] * v + BL[i + 1] * u), (TK.br = BR[i] * v + BR[i + 1] * u)
  return TK
}
const proj = (x, y, z, s) => { for (let it = 0; it < 3; it++) { trk(s); s = clampN(s + (x - TK.px) * TK.tx + (y - TK.py) * TK.ty + (z - TK.pz) * TK.tz, 0, TOTAL) } trk(s); return s }
// the trough as a contact surface: a point's penetration into the ice (a pipe of radius RC, between the lips plus a little
// overhang), the normal back toward the pipe's axis, and the angle round the U
const CT = { pen: 0, nx: 0, ny: 0, nz: 0, phi: 0, s: 0 }
const contact = (x, y, z, s, ext = 0.15) => {
  s = proj(x, y, z, s); CT.s = s
  const dx = x - TK.px, dy = y - TK.py, dz = z - TK.pz, along = dx * TK.tx + dy * TK.ty + dz * TK.tz
  if (Math.abs(along) > 0.6) return false
  const u = dx * TK.lx + dy * TK.ly + dz * TK.lz, w = dx * TK.ux + dy * TK.uy + dz * TK.uz, cw = RC - w, r = Math.hypot(u, cw), pen = r - RC
  if (pen <= 0 || pen > 0.9) return false
  const phi = Math.atan2(u, cw); if (phi > TK.bl + ext || phi < TK.br - ext) return false
  CT.pen = pen, (CT.phi = phi), (CT.nx = (-u * TK.lx + cw * TK.ux) / r), (CT.ny = (-u * TK.ly + cw * TK.uy) / r), (CT.nz = (-u * TK.lz + cw * TK.uz) / r)
  return true
}

// ---- the whole loop, integrated: the sleigh a rigid body on its runners, the team bodies pulling it on sprung traces
const TEAM = 5, SPACE = [2.6, 2.45, 2.45, 2.45, 2.6], TMASS = [320, 300, 300, 300, 160], BANK = 50 * D   // the steepest the team (and Santa) will take the banking
const BS = 14, FREC = 14 + TEAM * BS + TEAM + 1   // floats per stored frame (14 for the sleigh, 14 per team body, tensions, lift)
function simulate(LOOP, WAY) {
  const HZ = 480, dt = 1 / HZ, REC = 8, vLand = 15
  const m = 460, Ib = [m / 12 * (1.0 + 7.3), m / 12 * (1.5 + 7.3), m / 12 * (1.5 + 1.0)]   // box 1.22 × 1.0 × 2.7
  // body points: runners (3 each), the curled fronts, guards at the body's upper corners
  const PTS = []; for (const x of [-0.5, 0.5]) { for (const z of [-1.15, -0.2, 0.75]) PTS.push([x, -0.3, z, 1]); PTS.push([x, -0.1, 1.32, 1]) } for (const x of [-0.66, 0.66]) for (const z of [-1.0, 0.9]) PTS.push([x, 0.35, z, 0])
  const HITCH = [0, 0.18, 1.45], LIFTP = [0, 0.6, -0.05]
  // state
  let s0 = S_LAND + 2.5; trk(s0)
  const v00 = vLand, X = [TK.px + TK.ux * 0.32, TK.py + TK.uy * 0.32, TK.pz + TK.uz * 0.32], Vv = [TK.tx * v00, TK.ty * v00, TK.tz * v00]
  let q = quatFromBasis([TK.lx, TK.ly, TK.lz], [TK.ux, TK.uy, TK.uz], [TK.tx, TK.ty, TK.tz]); const W = [0, 0, 0]
  let sS = s0
  const team = []; { let sp = s0; for (let k = 0; k < TEAM; k++) { sp += SPACE[k]; trk(sp); team.push({ x: [TK.px, TK.py, TK.pz], v: [TK.tx * vLand, TK.ty * vLand, TK.tz * vLand], n: [TK.ux, TK.uy, TK.uz], s: sp, fly: null, gait: 0, fb: 0, s0: sp, bell: [0, 0, 0, 0], spr: 0, a: [0, 0, 0] }) } }
  team.forEach(b => (b.lead = (b.s0 - S_LAND) / vLand))
  const sack = [0, 0, 0, 0, 0, 0]; let lean = 0, sprL = 0, sprR = 0, contactN = 0
  const tens = new Float32Array(TEAM), upT = [0, 1, 0]
  const nFrames = Math.round(LOOP * 60), out = new Float32Array(nFrames * FREC), tail = new Float32Array(30 * FREC)
  const F = [0, 0, 0], Tq = [0, 0, 0], R = new Float64Array(9)
  const total = 2 * LOOP * HZ
  const abLP = [0, G, 0]; let lift = 0, touched = false, maxPen = 0, minClear = 1e9, offTrack = 0
  for (let step = 0; step < total; step++) {
    const t = step * dt
    rot(q, R)   // columns: right, up, fwd
    F[0] = 0, (F[1] = -m * G), (F[2] = 0), (Tq[0] = Tq[1] = Tq[2] = 0)
    // contacts
    let sl = 0, sr = 0, nC = 0
    // Santa steers the front runners: toward the run's heading, and down off the wall when he's above the balance line
    trk(sS)
    const su = (X[0] - TK.px) * TK.lx + (X[2] - TK.pz) * TK.lz, sw = (X[0] - TK.px) * TK.ux + (X[1] - TK.py) * TK.uy + (X[2] - TK.pz) * TK.uz, sth = Math.atan2(su, RC - sw)
    const sv = Vv[0] * TK.tx + Vv[1] * TK.ty + Vv[2] * TK.tz, seq = clampN(Math.atan2(-sv * sv * TK.k, G), -BANK, BANK), lipD = sth > 0 ? TK.bl - sth : sth - TK.br
    const steer = clampN(1.5 * (TK.tx * R[0] + TK.ty * R[1] + TK.tz * R[2]) - 0.35 * (sth - seq) - Math.sign(sth) * 0.8 * Math.max(0, 0.35 - lipD), -0.25, 0.25)
    for (let p = 0; p < PTS.length; p++) {
      const [bx, by, bz, runner] = PTS[p], rx = R[0] * bx + R[3] * by + R[6] * bz, ry = R[1] * bx + R[4] * by + R[7] * bz, rz = R[2] * bx + R[5] * by + R[8] * bz
      const px = X[0] + rx, py = X[1] + ry, pz = X[2] + rz
      if (!contact(px, py, pz, sS, 0.25)) continue
      nC++, (maxPen = Math.max(maxPen, CT.pen))
      const vx = Vv[0] + W[1] * rz - W[2] * ry, vy = Vv[1] + W[2] * rx - W[0] * rz, vz = Vv[2] + W[0] * ry - W[1] * rx
      const vn = vx * CT.nx + vy * CT.ny + vz * CT.nz, Fn = Math.max(0, 160000 * CT.pen - 3200 * vn)
      // friction: along the runner (the body's forward, in the surface plane) and across it
      // the front runners steer (Santa turns them toward the run ahead)
      let fx = R[6] + (bz > 0.5 ? steer * R[0] : 0), fy = R[7] + (bz > 0.5 ? steer * R[1] : 0), fz = R[8] + (bz > 0.5 ? steer * R[2] : 0); const fd = fx * CT.nx + fy * CT.ny + fz * CT.nz; fx -= fd * CT.nx, (fy -= fd * CT.ny), (fz -= fd * CT.nz); const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl, (fy /= fl), (fz /= fl)
      const sx = CT.ny * fz - CT.nz * fy, sy = CT.nz * fx - CT.nx * fz, sz = CT.nx * fy - CT.ny * fx
      const va = vx * fx + vy * fy + vz * fz, vs = vx * sx + vy * sy + vz * sz
      const mua = runner ? 0.012 : 0.25, mus = runner ? 0.18 : 0.2
      const Fa = -mua * Fn * va / (Math.abs(va) + 0.05), Fs = -Math.sign(vs) * Math.min(mus * Fn, 2600 * Math.abs(vs))
      const cx = CT.nx * Fn + fx * Fa + sx * Fs, cy = CT.ny * Fn + fy * Fa + sy * Fs, cz = CT.nz * Fn + fz * Fa + sz * Fs
      F[0] += cx, (F[1] += cy), (F[2] += cz), (Tq[0] += ry * cz - rz * cy), (Tq[1] += rz * cx - rx * cz), (Tq[2] += rx * cy - ry * cx)
      const spr = Math.min(1, (Fn / 4000) * (0.15 + Math.abs(vs) * 0.6) + (runner ? 0 : Fn / 3000)); if (bx < 0) sr = Math.max(sr, spr); else sl = Math.max(sl, spr)
      sS = CT.s
    }
    contactN = nC
    sS = proj(X[0], X[1], X[2], sS)
    // air drag; in flight Santa's lift, applied above the centre of mass, so the sleigh hangs level in the apparent gravity
    const sp = Math.hypot(Vv[0], Vv[1], Vv[2]); F[0] -= 0.55 * sp * Vv[0], (F[1] -= 0.55 * sp * Vv[1]), (F[2] -= 0.55 * sp * Vv[2])
    if (team[0].fly && team[0].fly.t1 - t > 8) touched = false
    if (nC && team[0].fly && team[0].fly.t1 - t < 6) touched = true
    lift = team[0].fly && !touched ? Math.min(1, lift + dt * 2) : Math.max(0, lift - dt * (nC ? 8 : 1.5))
    // near the ice on the way in, the magic gives way and the sleigh settles onto its runners
    trk(sS); const hA = (X[0] - TK.px) * TK.ux + (X[1] - TK.py) * TK.uy + (X[2] - TK.pz) * TK.uz, uA = (X[0] - TK.px) * TK.lx + (X[2] - TK.pz) * TK.lz
    const flying = lift * (team[0].fly && team[0].fly.t1 - t < 4 ? 0.55 + 0.45 * smoothN((hA - 0.5) / 3) : 1)
    // the approach: Santa flies the sleigh down onto the run, lining it up over the trough, level, its nose down the run
    if (team[0].fly && team[0].fly.t1 - t < 7 && !touched) {
      const r = smoothN((7 - (team[0].fly.t1 - t)) / 3), vu = Vv[0] * TK.lx + Vv[2] * TK.lz, vh = Vv[0] * TK.ux + Vv[1] * TK.uy + Vv[2] * TK.uz
      const hT = 0.32 + Math.max(0, team[0].fly.t1 - t - 1.2) * 0.9, Fu = -m * r * (3 * uA + 3 * vu), Fh = -m * r * (2 * (hA - hT) + 2.5 * vh)
      F[0] += TK.lx * Fu + TK.ux * Fh, (F[1] += TK.uy * Fh), (F[2] += TK.lz * Fu + TK.uz * Fh)
      const ka = 2500 * r, ax = R[4] * TK.uz - R[5] * TK.uy + R[7] * TK.tz - R[8] * TK.ty, ay = R[5] * TK.ux - R[3] * TK.uz + R[8] * TK.tx - R[6] * TK.tz, az = R[3] * TK.uy - R[4] * TK.ux + R[6] * TK.ty - R[7] * TK.tx
      Tq[0] += ka * ax, (Tq[1] += ka * ay), (Tq[2] += ka * az)
    }
    // off the ice with the team on the run (a bad bounce): the snow banks outside the lips shove it back in
    if (!nC && !team[0].fly && (Math.abs(uA) > 1.4 + WID || hA < -0.2)) { const Fu = -m * (8 * uA + 4 * (Vv[0] * TK.lx + Vv[2] * TK.lz)); F[0] += TK.lx * Fu, (F[2] += TK.lz * Fu); if (hA < 0.3) { const Fw = m * (12 * (0.4 - hA)); F[0] += TK.ux * Fw, (F[1] += TK.uy * Fw), (F[2] += TK.uz * Fw) } }
    if (flying > 0) { const L = m * G * 0.93 * flying, lx = R[0] * LIFTP[0] + R[3] * LIFTP[1] + R[6] * LIFTP[2], ly = R[1] * LIFTP[0] + R[4] * LIFTP[1] + R[7] * LIFTP[2], lz = R[2] * LIFTP[0] + R[5] * LIFTP[1] + R[8] * LIFTP[2]; F[1] += L, (Tq[0] += -lz * L), (Tq[2] += lx * L) }
    // aerodynamic damping of the spin; a weathervane torque turning the nose into the airflow when airborne
    for (let k = 0; k < 3; k++) Tq[k] -= (nC ? 260 : 300) * W[k]
    if (!nC && sp > 3) { const ax = R[7] * Vv[2] - R[8] * Vv[1], ay = R[8] * Vv[0] - R[6] * Vv[2], az = R[6] * Vv[1] - R[7] * Vv[0]; Tq[0] += 6 * ax, (Tq[1] += 6 * ay), (Tq[2] += 6 * az) }
    // the traces: springs from the hitch to the wheelers, pair to pair, the leaders to Rudolph; slack when short
    const hx = X[0] + R[0] * HITCH[0] + R[3] * HITCH[1] + R[6] * HITCH[2], hy = X[1] + R[1] * HITCH[0] + R[4] * HITCH[1] + R[7] * HITCH[2], hz = X[2] + R[2] * HITCH[0] + R[5] * HITCH[1] + R[8] * HITCH[2]
    const hvx = Vv[0] + W[1] * (hz - X[2]) - W[2] * (hy - X[1]), hvy = Vv[1] + W[2] * (hx - X[0]) - W[0] * (hz - X[2]), hvz = Vv[2] + W[0] * (hy - X[1]) - W[1] * (hx - X[0])
    const TF = team.map(() => [0, 0, 0])
    for (let k = 0; k < TEAM; k++) {
      const b = team[k], ax = k ? team[k - 1].x[0] + team[k - 1].n[0] * 0.5 : hx, ay = k ? team[k - 1].x[1] + team[k - 1].n[1] * 0.5 : hy, az = k ? team[k - 1].x[2] + team[k - 1].n[2] * 0.5 : hz
      const avx = k ? team[k - 1].v[0] : hvx, avy = k ? team[k - 1].v[1] : hvy, avz = k ? team[k - 1].v[2] : hvz
      const bx = b.x[0] + b.n[0] * 0.5, by = b.x[1] + b.n[1] * 0.5, bz = b.x[2] + b.n[2] * 0.5
      let dx = bx - ax, dy = by - ay, dz = bz - az; const d = Math.hypot(dx, dy, dz); dx /= d, (dy /= d), (dz /= d)
      if (k === 0) {
        // the pole: rigid to the sleigh, its neck yoke buckled to both wheelers' collars (either side of the pair), so the pair
        // steers and banks the sleigh through it, and the sleigh drags on the pair
        let ux = b.v[0], uy = b.v[1], uz = b.v[2]; const ul = Math.hypot(ux, uy, uz) || 1; (ux /= ul), (uy /= ul), (uz /= ul)
        const sx = b.n[1] * uz - b.n[2] * uy, sy = b.n[2] * ux - b.n[0] * uz, sz = b.n[0] * uy - b.n[1] * ux   // the pair's side (up × ahead), as the sleigh's own
        tens[0] = 0
        for (const sd of [-1, 1]) {
          const lx = sd * 0.55, ly = HITCH[1], lz = HITCH[2] + SPACE[0], px = R[0] * lx + R[3] * ly + R[6] * lz, py = R[1] * lx + R[4] * ly + R[7] * lz, pz = R[2] * lx + R[5] * ly + R[8] * lz
          const Ax = bx + sx * sd * 0.55, Ay = by + sy * sd * 0.55, Az = bz + sz * sd * 0.55
          const rvx = Vv[0] + W[1] * pz - W[2] * py - b.v[0], rvy = Vv[1] + W[2] * px - W[0] * pz - b.v[1], rvz = Vv[2] + W[0] * py - W[1] * px - b.v[2]
          const Sx = 30000 * (X[0] + px - Ax) + 2200 * rvx, Sy = 30000 * (X[1] + py - Ay) + 2200 * rvy, Sz = 30000 * (X[2] + pz - Az) + 2200 * rvz
          TF[0][0] += Sx, (TF[0][1] += Sy), (TF[0][2] += Sz), (tens[0] -= Sx * R[6] + Sy * R[7] + Sz * R[8])
          F[0] -= Sx, (F[1] -= Sy), (F[2] -= Sz), (Tq[0] -= py * Sz - pz * Sy), (Tq[1] -= pz * Sx - px * Sz), (Tq[2] -= px * Sy - py * Sx)
        }
        // the pole is stiff in pitch as well: it keeps the sleigh trailing in line behind the pair, so it can't hang under
        // them on a climb or swing over the top of them
        Tq[0] += 60000 * (R[7] * uz - R[8] * uy) - 2500 * W[0], (Tq[1] += 60000 * (R[8] * ux - R[6] * uz) - 2500 * W[1]), (Tq[2] += 60000 * (R[6] * uy - R[7] * ux) - 2500 * W[2])
        continue
      }
      const dd = (b.v[0] - avx) * dx + (b.v[1] - avy) * dy + (b.v[2] - avz) * dz, T = d > SPACE[k] ? Math.max(0, 90000 * (d - SPACE[k]) + 7000 * dd) : d < SPACE[k] - 0.25 ? -30000 * (SPACE[k] - 0.25 - d) - 3000 * Math.max(0, -dd) : 0 // a rope: it pulls, never pushes; bodies only shoulder each other off when they crowd
      tens[k] = T
      TF[k][0] -= dx * T, (TF[k][1] -= dy * T), (TF[k][2] -= dz * T)
      if (k) (TF[k - 1][0] += dx * T), (TF[k - 1][1] += dy * T), (TF[k - 1][2] += dz * T)
      else { F[0] += dx * T, (F[1] += dy * T), (F[2] += dz * T); const rx = hx - X[0], ry = hy - X[1], rz = hz - X[2]; Tq[0] += ry * dz * T - rz * dy * T, (Tq[1] += rz * dx * T - rx * dz * T), (Tq[2] += rx * dy * T - ry * dx * T) }
    }
    // the team: on the run, hooves on the ice pushing toward a pace; in the air, flying a path to the top of the run
    for (let k = 0; k < TEAM; k++) {
      const b = team[k], mk = TMASS[k], f = TF[k]
      if (!b.fly && b.s > S_TO) { b.fly = flightPlan(b, t, LOOP, vLand, WAY) }
      if (b.fly && (t >= b.fly.t1 || (t > b.fly.t1 - 2 && contact(b.x[0], b.x[1], b.x[2], S_LAND)))) { b.fly = null, (b.s = S_LAND) }
      if (b.fly) {
        // a team in file: Rudolph flies the planned line; each pair behind flies the same line, as far back along it as the
        // traces between them, so the team strings out and swings exactly as a towed chain would
        const Ld = team[TEAM - 1]; let follow = k < TEAM - 1 && !!Ld.fly && b.fly.t1 - t > 1.2, Q = null
        if (follow) { let back = 0; for (let j = k + 1; j < TEAM; j++) back += SPACE[j] + 0.5; const L0 = herm(Ld.fly, t).p.slice(); let tq = t - back / Math.max(5, Math.hypot(...HP.v)); for (let it = 0; it < 4; it++) { const H = herm(Ld.fly, tq); tq -= (back - Math.hypot(H.p[0] - L0[0], H.p[1] - L0[1], H.p[2] - L0[2])) / Math.max(5, Math.hypot(...H.v)) } if (tq < Ld.fly.T[0]) follow = false; else Q = herm(Ld.fly, tq) }
        if (!follow) Q = herm(b.fly, t)
        for (let j = 0; j < 3; j++) f[j] += mk * (Q.a[j] + 30 * (Q.p[j] - b.x[j]) + 11 * (Q.v[j] - b.v[j]))
        // (gravity and the magic lift cancel; what's left is the acceleration asked for)
        // up: a coordinated turn. The body banks so the apparent gravity of its own turn (the path's acceleration across
        // its flight, plus g) points down through its feet; the pull of the traces along the line and any speeding up or
        // slowing down don't tip it, and it never banks past 50°
        const vl = Math.hypot(...Q.v) || 1, vx = Q.v[0] / vl, vy = Q.v[1] / vl, vz = Q.v[2] / vl, aT = Q.a[0] * vx + Q.a[1] * vy + Q.a[2] * vz
        upT[0] = Q.a[0] - aT * vx, (upT[1] = Math.max(0.5 * G, Q.a[1] - aT * vy + G)), (upT[2] = Q.a[2] - aT * vz)   // (a push-over never turns it on its back)
        const hl = Math.hypot(upT[0], upT[2]), mx = upT[1] * Math.tan(50 * D); if (hl > mx) (upT[0] *= mx / hl), (upT[2] *= mx / hl)
        b.spr = 0
      } else {
        f[1] -= mk * G
        b.s = proj(b.x[0], b.x[1], b.x[2], b.s)
        const tk = TK, vs = b.v[0] * tk.tx + b.v[1] * tk.ty + b.v[2] * tk.tz, kAh = Math.max(...[0, 6, 12, 18, 24, 30, 36, 42, 48].map(d => Math.abs(at(K, b.s + d)))), pace = Math.min(24, 16 + (b.s - S_LAND) * 0.05, Math.sqrt((G * Math.tan(BANK)) / Math.max(1e-4, kAh)))
        const gap = k < TEAM - 1 ? Math.hypot(team[k + 1].x[0] - b.x[0], team[k + 1].x[1] - b.x[1], team[k + 1].x[2] - b.x[2]) - SPACE[k + 1] : 0, Fp = clampN(mk * (1.6 * (pace - vs) + 4 * gap), -mk * 6, mk * 4.5); f[0] += tk.tx * Fp, (f[1] += tk.ty * Fp), (f[2] += tk.tz * Fp)
        const hit = contact(b.x[0], b.x[1], b.x[2], b.s)
        if (!hit) {
          // off the ice (just landed, or thrown over a lip): steer back over the trough
          const dx = b.x[0] - TK.px, dy = b.x[1] - TK.py, dz = b.x[2] - TK.pz, u = dx * TK.lx + dz * TK.lz, vu = b.v[0] * TK.lx + b.v[2] * TK.lz
          const w = dx * TK.ux + dy * TK.uy + dz * TK.uz, vw = b.v[0] * TK.ux + b.v[1] * TK.uy + b.v[2] * TK.uz
          const Fu = -mk * (12 * u + 6 * vu); f[0] += TK.lx * Fu, (f[2] += TK.lz * Fu)
          if (w < -0.3 || w > 3) { const Fw = -mk * (10 * (w - 0.2) + 5 * vw); f[0] += TK.ux * Fw, (f[1] += TK.uy * Fw), (f[2] += TK.uz * Fw) }
        }
        if (hit) {
          const vn = b.v[0] * CT.nx + b.v[1] * CT.ny + b.v[2] * CT.nz, Fn = Math.max(0, mk * 900 * CT.pen - mk * 22 * vn)
          f[0] += CT.nx * Fn, (f[1] += CT.ny * Fn), (f[2] += CT.nz * Fn)
          // hooves don't slide: damp the motion round the U (they settle at the balance line)
          const ex = Math.cos(CT.phi) * TK.lx + Math.sin(CT.phi) * TK.ux, ey = Math.cos(CT.phi) * TK.ly + Math.sin(CT.phi) * TK.uy, ez = Math.cos(CT.phi) * TK.lz + Math.sin(CT.phi) * TK.uz
          const vt = b.v[0] * ex + b.v[1] * ey + b.v[2] * ez, beq = clampN(Math.atan2(-vs * vs * TK.k, G), -BANK, BANK), Fl = mk * (5 * (beq - CT.phi) * RC - 3 * vt); f[0] += ex * Fl, (f[1] += ey * Fl), (f[2] += ez * Fl)
          upT[0] = CT.nx, (upT[1] = CT.ny), (upT[2] = CT.nz), (b.spr = Math.min(1, vs / 25))
        } else upT[0] = b.n[0], (upT[1] = b.n[1]), (upT[2] = b.n[2])
      }
      // the body turns toward its new up at a finite rate (a reindeer rolls, it doesn't snap), from the ice to the air too
      { const r = Math.min(1, dt * 7); for (let j = 0; j < 3; j++) b.n[j] += (upT[j] / (Math.hypot(...upT) || 1) - b.n[j]) * r; const nl = Math.hypot(...b.n) || 1; for (let j = 0; j < 3; j++) b.n[j] /= nl }
      for (let j = 0; j < 3; j++) (b.a[j] = f[j] / mk), (b.v[j] += b.a[j] * dt), (b.x[j] += b.v[j] * dt)
      // the gait: strides a second rising with the speed on the ice (longer and quicker strides), a slow easy beat in the air;
      // fb eases between the galloping and the flying pose
      b.fb += ((b.fly ? 1 : 0) - b.fb) * Math.min(1, dt * 2.2)
      b.gait += lerpN(1 + 0.18 * Math.hypot(b.v[0], b.v[1], b.v[2]), 1.3, b.fb) * dt
      // the bells: pendulums driven by the body's acceleration (swing fore/aft and side to side)
      const ab = [f[0] / mk, f[1] / mk + G, f[2] / mk]
      const fa = ab[0] * b.v[0] + ab[2] * b.v[2], la = (ab[0] * b.v[2] - ab[2] * b.v[0])
      const vv = Math.hypot(b.v[0], b.v[2]) || 1
      b.bell[1] += (-40 * Math.sin(b.bell[0]) - 1.2 * b.bell[1] - (fa / vv) * 0.25 * Math.cos(b.bell[0])) * dt, (b.bell[0] += b.bell[1] * dt)
      b.bell[3] += (-40 * Math.sin(b.bell[2]) - 1.2 * b.bell[3] - (la / vv) * 0.25 * Math.cos(b.bell[2]) + 6 * Math.sin(b.gait * TAU)) * dt, (b.bell[2] += b.bell[3] * dt)
    }
    // integrate the sleigh: semi-implicit Euler; ω from the world-frame inverse inertia
    const ax = F[0] / m, ay = F[1] / m, az = F[2] / m
    Vv[0] += ax * dt, (Vv[1] += ay * dt), (Vv[2] += az * dt), (X[0] += Vv[0] * dt), (X[1] += Vv[1] * dt), (X[2] += Vv[2] * dt)
    // L = I ω; dω = I⁻¹ (τ − ω × Iω) dt, in body coordinates
    const wb = [R[0] * W[0] + R[1] * W[1] + R[2] * W[2], R[3] * W[0] + R[4] * W[1] + R[5] * W[2], R[6] * W[0] + R[7] * W[1] + R[8] * W[2]]
    const tb = [R[0] * Tq[0] + R[1] * Tq[1] + R[2] * Tq[2], R[3] * Tq[0] + R[4] * Tq[1] + R[5] * Tq[2], R[6] * Tq[0] + R[7] * Tq[1] + R[8] * Tq[2]]
    const Lb = [Ib[0] * wb[0], Ib[1] * wb[1], Ib[2] * wb[2]], gy = [wb[1] * Lb[2] - wb[2] * Lb[1], wb[2] * Lb[0] - wb[0] * Lb[2], wb[0] * Lb[1] - wb[1] * Lb[0]]
    for (let k = 0; k < 3; k++) wb[k] += ((tb[k] - gy[k]) / Ib[k]) * dt
    W[0] = R[0] * wb[0] + R[3] * wb[1] + R[6] * wb[2], (W[1] = R[1] * wb[0] + R[4] * wb[1] + R[7] * wb[2]), (W[2] = R[2] * wb[0] + R[5] * wb[1] + R[8] * wb[2])
    q = qint(q, W, dt)
    // the sack (a damped spring mass) and Santa's lean, both driven by the sleigh's acceleration in its own frame
    const ab = [R[0] * ax + R[1] * (ay + G) + R[2] * az, R[3] * ax + R[4] * (ay + G) + R[5] * az, R[6] * ax + R[7] * (ay + G) + R[8] * az]
    for (let k = 0; k < 3; k++) { abLP[k] += (ab[k] - abLP[k]) * dt * 1.5; sack[3 + k] += (-140 * sack[k] - 7 * sack[3 + k] - (ab[k] - abLP[k]) * 0.012) * dt, (sack[k] += sack[3 + k] * dt) }
    lean += (clampN(-ab[0] / G * 0.35, -0.6, 0.6) - lean) * Math.min(1, dt * 6)
    sprL = Math.max(sl, sprL - dt * 3), (sprR = Math.max(sr, sprR - dt * 3))
    if (step % 8 === 0) {
      const fi = Math.floor(step / REC), L = Math.round(LOOP * 60)
      const rec = fi >= L ? out.subarray((fi - L) * FREC, (fi - L + 1) * FREC) : fi >= L - 30 ? tail.subarray((fi - L + 30) * FREC, (fi - L + 31) * FREC) : null
      if (rec && fi - L < L) {
        rec.set([X[0], X[1], X[2], q[0], q[1], q[2], q[3], sprL, sprR, nC, sack[0], sack[1], sack[2], lean])
        team.forEach((b, k) => rec.set([b.x[0], b.x[1], b.x[2], b.v[0], b.v[1], b.v[2], b.n[0], b.n[1], b.n[2], b.gait, b.spr, b.bell[0], b.bell[2], b.fb], 14 + k * BS))
        rec.set(tens, 14 + TEAM * BS), (rec[FREC - 1] = lift)
      }
    }
  }
  // close the loop: the last half second of the recorded loop fades into the loop before it (which runs on into this one's start)
  const L = Math.round(LOOP * 60)
  for (let i = 0; i < 30; i++) {
    const w = smoothN((i + 1) / 30), a = (L - 30 + i) * FREC
    const b = i * FREC; if (out[a + 3] * tail[b + 3] + out[a + 4] * tail[b + 4] + out[a + 5] * tail[b + 5] + out[a + 6] * tail[b + 6] < 0) for (let j = 3; j < 7; j++) tail[b + j] *= -1
    for (let j = 0; j < FREC; j++) { const isD = j >= 14 && (j - 14) % BS === 9 && j < 14 + TEAM * BS; if (!isD) out[a + j] = lerpN(out[a + j], tail[b + j], w) }
  }
  return { out, L }
}
// rotation matrix (column-major: right, up, fwd) from a quaternion; quaternion from a basis; integrate ω
function rot(q, R) { const [x, y, z, w] = q; R[0] = 1 - 2 * (y * y + z * z), (R[1] = 2 * (x * y + z * w)), (R[2] = 2 * (x * z - y * w)), (R[3] = 2 * (x * y - z * w)), (R[4] = 1 - 2 * (x * x + z * z)), (R[5] = 2 * (y * z + x * w)), (R[6] = 2 * (x * z + y * w)), (R[7] = 2 * (y * z - x * w)), (R[8] = 1 - 2 * (x * x + y * y)) }
function quatFromBasis(r, u, f) {
  const m00 = r[0], m01 = u[0], m02 = f[0], m10 = r[1], m11 = u[1], m12 = f[1], m20 = r[2], m21 = u[2], m22 = f[2], tr = m00 + m11 + m22
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s] }
  if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s] }
  if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s] }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11); return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]
}
function qint(q, w, dt) { const [x, y, z, s] = q, h = 0.5 * dt; let nx = x + h * (w[0] * s + w[1] * z - w[2] * y), ny = y + h * (w[1] * s + w[2] * x - w[0] * z), nz = z + h * (w[2] * s + w[0] * y - w[1] * x), nw = s - h * (w[0] * x + w[1] * y + w[2] * z); const l = Math.hypot(nx, ny, nz, nw); return [nx / l, ny / l, nz / l, nw / l] }
// the flight: a smooth line from where this body left the run, through the waypoints, onto the top of the run; and a
// speed along it (easing up from the take-off speed, cruising, easing down to the landing speed) timed to land when the
// loop comes round. The line is a centripetal Catmull-Rom, resampled every metre and smoothed, so its curvature (and with
// it the banking it asks of the team) changes continuously instead of kinking at the waypoints
function flightPlan(b, t, LOOP, vLand, WAY) {
  const n = Math.floor(t / LOOP), t1 = (n + 1) * LOOP - b.lead
  trk(S_LAND); const pe = [TK.px - TK.ux * 0.15, TK.py - TK.uy * 0.15, TK.pz - TK.uz * 0.15], ve = [TK.tx * vLand, TK.ty * vLand - 1.5, TK.tz * vLand]
  const P = [b.x.slice(), ...WAY.map(w => w.slice(0, 3)), pe].map(p => new THREE.Vector3(...p)), M = P.length + 2
  const v0 = new THREE.Vector3(...b.v).normalize(), v1 = new THREE.Vector3(...ve).normalize()
  const cr = new THREE.CatmullRomCurve3([P[0].clone().addScaledVector(v0, -25), ...P, P[P.length - 1].clone().addScaledVector(v1, 25)], false, 'centripetal')
  const raw = [P[0].clone()]
  for (let i = 1; i < M - 2; i++) { const k = Math.max(4, Math.ceil(P[i].distanceTo(P[i - 1]))); for (let j = 1; j <= k; j++) raw.push(cr.getPoint((i + j / k) / (M - 1))) }
  // even metres along it
  const ev = [raw[0].clone()]; let acc = 0
  for (let i = 1; i < raw.length; i++) { let d = raw[i].distanceTo(raw[i - 1]); while (acc + d >= 1) { const u = (1 - acc) / d; const q = raw[i - 1].clone().lerp(raw[i], u); ev.push(q), (raw[i - 1] = q), (d = raw[i].distanceTo(q)), (acc = 0) } acc += d }
  if (ev[ev.length - 1].distanceTo(raw[raw.length - 1]) < 0.5) ev[ev.length - 1].copy(raw[raw.length - 1]); else ev.push(raw[raw.length - 1].clone())
  // smoothed: a moving average 12 m each way, narrowing to nothing at the ends (so it still starts and ends where it must)
  const nE = ev.length, sm = new Float64Array(nE * 3)
  for (let i = 0; i < nE; i++) { const w = Math.min(12, i, nE - 1 - i); let x = 0, y = 0, z = 0; for (let j = -w; j <= w; j++) (x += ev[i + j].x), (y += ev[i + j].y), (z += ev[i + j].z); sm[i * 3] = x / (2 * w + 1), (sm[i * 3 + 1] = y / (2 * w + 1)), (sm[i * 3 + 2] = z / (2 * w + 1)) }
  const S = new Float64Array(nE); for (let i = 1; i < nE; i++) S[i] = S[i - 1] + Math.hypot(sm[i * 3] - sm[i * 3 - 3], sm[i * 3 + 1] - sm[i * 3 - 2], sm[i * 3 + 2] - sm[i * 3 - 1])
  // the speed: no more than lets the team round each part of the line banked 47° (v² κ = g tan 47°), easing up from the
  // take-off speed and down to the landing speed at 6 m/s² at most; the cruise on the straights is whatever lands it on time
  const T = t1 - t, L = S[nE - 1], vs0 = Math.hypot(...b.v), vlim = new Float64Array(nE), v = new Float64Array(nE), tc = new Float64Array(nE)
  for (let i = 0; i < nE; i++) { let k = 0; for (let j = Math.max(1, i - 10); j <= Math.min(nE - 2, i + 10); j++) { const d = S[j + 1] - S[j - 1] || 2; k = Math.max(k, Math.hypot(sm[j * 3 + 3] - 2 * sm[j * 3] + sm[j * 3 - 3], sm[j * 3 + 4] - 2 * sm[j * 3 + 1] + sm[j * 3 - 2], sm[j * 3 + 5] - 2 * sm[j * 3 + 2] + sm[j * 3 - 1]) / ((d / 2) * (d / 2))) } vlim[i] = S[i] < 20 || S[i] > S[nE - 1] - 30 ? 1e9 : Math.sqrt((G * Math.tan(47 * D)) / Math.max(1e-5, k)) }   // (not the take-off and the touch-down: those fly at their own speeds)
  const profile = vc => {
    for (let i = 0; i < nE; i++) v[i] = Math.min(vc, vlim[i]); v[0] = vs0, (v[nE - 1] = vLand)
    for (let i = 1; i < nE; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 12 * (S[i] - S[i - 1])))
    for (let i = nE - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 12 * (S[i + 1] - S[i])))
    for (let i = 1; i < nE; i++) tc[i] = tc[i - 1] + (S[i] - S[i - 1]) / Math.max(1, (v[i] + v[i - 1]) / 2)
    return tc[nE - 1]
  }
  let lo = 5, hi = 150; for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (profile(m) > T) lo = m; else hi = m }
  const vc = hi; if (profile(vc) > T + 0.05) console.warn('flight: the line is too long to fly in the time', L, T)
  return { T: [t, t1], t1, sm, S, nE, v: v.slice(), tc: tc.slice(), dur: T, vc }
}
const HP = { p: [0, 0, 0], v: [0, 0, 0], a: [0, 0, 0] }
const pathAt = (fp, s, o) => { const { S, sm, nE } = fp; s = clampN(s, 0, S[nE - 1]); let lo = 0, hi = nE - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] > s) hi = m; else lo = m } const u = (s - S[lo]) / (S[hi] - S[lo] || 1); for (let j = 0; j < 3; j++) o[j] = sm[lo * 3 + j] * (1 - u) + sm[hi * 3 + j] * u; return o }
const PA = [0, 0, 0], PB2 = [0, 0, 0], PC = [0, 0, 0]
function herm(fp, t) {
  const { S, v, tc, nE } = fp, tt = clampN(t - fp.T[0], 0, tc[nE - 1]); let lo = 0, hi = nE - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tc[m] > tt) hi = m; else lo = m }
  const w = (tt - tc[lo]) / (tc[hi] - tc[lo] || 1), s = S[lo] + (S[hi] - S[lo]) * w, sp = v[lo] + (v[hi] - v[lo]) * w, dvds = (v[hi] - v[lo]) / (S[hi] - S[lo] || 1), h = 3
  pathAt(fp, s, HP.p), pathAt(fp, s - h, PA), pathAt(fp, s + h, PB2)
  // the tangent and the curvature from differences along the line; a = v dv/ds t + v² κ
  let tx = PB2[0] - PA[0], ty = PB2[1] - PA[1], tz = PB2[2] - PA[2]; const tl = Math.hypot(tx, ty, tz) || 1; (tx /= tl), (ty /= tl), (tz /= tl)
  const edge = s < h || s > S[nE - 1] - h
  for (let j = 0; j < 3; j++) { const tj = [tx, ty, tz][j], k = edge ? 0 : (PB2[j] - 2 * HP.p[j] + PA[j]) / (h * h); HP.v[j] = tj * sp, (HP.a[j] = tj * sp * dvds + k * sp * sp) }
  return HP
}


const LOOP = 98, NL = 28
// the way back: on from the outrun climbing, a wide left turn (a half circle 130 m round) out over the west of the valley,
// back high across the run, a hook (a half circle 85 m round) behind the start gate, and a long straight run in down onto
// the top of the run [x, y, z]
const arc = (cx, cz, r, h0, h1, y0, y1, n) => Array.from({ length: n + 1 }, (_, i) => { const h = (h0 + ((h1 - h0) * i) / n) * D, u = i / n; return [cx + r * Math.sin(h + Math.PI / 2), lerpN(y0, y1, u), cz + r * Math.cos(h + Math.PI / 2)] })
const WAY = [...arc(-358, 470, 130, -45, -225, -42, 35, 8), [-330, 62, 258], [-230, 84, 120], [-185, 98, 0], [-172, 104, -80], ...arc(-85, -130, 85, 180, 0, 106, 80, 8), [0, 70, -60], [0, 59, 12]]
const at = (A, s) => { const f = clampN(s / DS, 0, N - 1.0001), i = Math.floor(f), u = f - i; return A[i] * (1 - u) + A[i + 1] * u }
const cen = (s, o = V()) => (trk(s), o.set(TK.px, TK.py, TK.pz))
const F3 = { P: V(), T: V(), L: V(), U: V() }
const frm = s => (trk(s), F3.P.set(TK.px, TK.py, TK.pz), F3.T.set(TK.tx, TK.ty, TK.tz).normalize(), F3.L.set(TK.lx, 0, TK.lz).normalize(), F3.U.set(TK.ux, TK.uy, TK.uz).normalize(), F3)
const surf = (s, th, P, n) => { const f = frm(s), sn = Math.sin(th), cs = Math.cos(th); P.copy(f.P).addScaledVector(f.L, RC * sn).addScaledVector(f.U, RC * (1 - cs)); n && n.copy(f.U).multiplyScalar(cs).addScaledVector(f.L, -sn); return P }
const vcol = (g, c) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); const col = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) (a[i] = col.r), (a[i + 1] = col.g), (a[i + 2] = col.b); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }
const VB = () => { const L = []; return { add: (g, c, m) => (L.push(m ? vcol(g, c).applyMatrix4(m) : vcol(g, c)), L), geo: () => mergeGeometries(L) } }

go("santa's run", ({ scene, camera, renderer, composer }) => {
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.1)), (scene.environmentIntensity = 0.06)
  const bg = new THREE.Color(C.bg), haze = new THREE.Color(C.haze), acc = new THREE.Color(C.accent)
  const fogC = bg.clone().lerp(haze, 0.09)
  scene.background = fogC.clone(), (scene.fog = new THREE.FogExp2(fogC, 0.0042))
  scene.add(new THREE.HemisphereLight(haze.clone().multiplyScalar(0.5), 0x0a0c14, 0.1))
  camera.far = 2600, camera.updateProjectionMatrix()

  // ---- the physics, all of it, once
  const SIM = simulate(LOOP, WAY), RD = SIM.out, NF = SIM.L; window.__SIM = { RD, NF, FREC, TEAM, SPACE, LOOP, BS, S_TO, S_LAND, FIN }
  const fr = new Float32Array(FREC), frP = new Float32Array(FREC)
  const isDist = j => j >= 14 && j < 14 + TEAM * BS && (j - 14) % BS === 9
  const sampleAll = (t, o) => {
    const u = ((((t % LOOP) + LOOP) % LOOP) * 60) % NF, i0 = Math.floor(u), i1 = (i0 + 1) % NF, w = u - i0, a = i0 * FREC, b = i1 * FREC
    let sg = RD[a + 3] * RD[b + 3] + RD[a + 4] * RD[b + 4] + RD[a + 5] * RD[b + 5] + RD[a + 6] * RD[b + 6] < 0 ? -1 : 1
    for (let j = 0; j < FREC; j++) { const y1 = i1 === 0 && isDist(j) ? 2 * RD[a + j] - RD[(i0 - 1) * FREC + j] : RD[b + j] * (j >= 3 && j < 7 ? sg : 1); o[j] = RD[a + j] * (1 - w) + y1 * w }
    const ql = Math.hypot(o[3], o[4], o[5], o[6]); for (let j = 3; j < 7; j++) o[j] /= ql
    return o
  }
  // when the sleigh passes a point of the run (on the ice), and when it takes off: the cuts are timed from these
  const sAt = new Float32Array(NF); { let sv = S_LAND; for (let i = 0; i < NF; i++) { const a = i * FREC; sv = RD[a + FREC - 1] > 0.05 ? S_LAND : proj(RD[a], RD[a + 1], RD[a + 2], sv); sAt[i] = sv } }
  const tS = s => { for (let i = 0; i < NF; i++) if (sAt[i] >= s && RD[i * FREC + FREC - 1] < 0.05) return i / 60; return LOOP / 2 }
  const T_TO = (() => { for (let i = 60; i < NF; i++) if (RD[i * FREC + FREC - 1] > 0.05) return i / 60; return LOOP - 30 })()
  const fld = (t, j) => { const u = ((((t % LOOP) + LOOP) % LOOP) * 60) % NF, i0 = Math.floor(u), i1 = (i0 + 1) % NF, w = u - i0; return RD[i0 * FREC + j] * (1 - w) + RD[i1 * FREC + j] * w }
  // the gallop: a whole number of strides per loop for each body
  const GAL = Array.from({ length: TEAM }, (_, k) => { const j = 14 + k * BS + 9, d0 = RD[j], d1 = RD[(NF - 1) * FREC + j] + (RD[(NF - 1) * FREC + j] - RD[(NF - 2) * FREC + j]); return { d0, D: d1 - d0, n: Math.max(1, Math.round(d1 - d0)) } })
  const sleighM = (o, m) => m.compose(V(o[0], o[1], o[2]), new THREE.Quaternion(o[3], o[4], o[5], o[6]), V(1, 1, 1))

  // ---- the floodlamps: on the inside of the curves, alternating on the straights, aimed at the track ahead
  const lampCol = new THREE.Color(0xffe6d0).lerp(acc, 0.4), lamps = []
  for (let i = 0; i < NL; i++) {
    const s = START - 12 + (i * (FIN - START + 10)) / (NL - 1), kb = at(KB, s), side = Math.abs(kb) > 0.008 ? Math.sign(kb) : i % 2 ? 1 : -1, f = frm(s)
    const foot = f.P.clone().addScaledVector(f.L, side * (4.8 + WID)), head = f.P.clone().addScaledVector(f.L, side * (1.5 + WID * 0.5)).addScaledVector(f.U, 7.4)
    lamps.push({ s, side, foot, head, dir: cen(s + 3).sub(head).normalize(), T: f.T.clone(), L: f.L.clone() })
  }
  const NP4 = 4, ptW = Array.from({ length: NP4 }, () => V(0, -999, 0)), ptCol = Array.from({ length: NP4 }, () => new THREE.Color(0, 0, 0))
  const LU = {
    lampV: { value: lamps.map(() => V()) }, lampDV: { value: lamps.map(() => V()) }, lampW: { value: lamps.map(l => l.head) }, lampDW: { value: lamps.map(l => l.dir) },
    lampCol: { value: lampCol }, lampI: { value: 75 }, lampSpec: { value: 0.1 }, occV: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, occI: { value: new Array(24).fill(-1) },
    ptV: { value: ptW.map(() => V()) }, ptW: { value: ptW }, ptC: { value: ptCol },
  }
  const PARS = `uniform vec3 lampV[${NL}]; uniform vec3 lampDV[${NL}]; uniform vec3 lampCol; uniform float lampI, lampSpec; uniform vec3 ptV[4]; uniform vec3 ptC[4];
    #ifdef LSHADOW
    uniform vec4 occV[24]; uniform float occI[24];
    #endif
    #ifdef SPARKLE
    varying vec3 vWP;
    float h31(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    #endif
    #ifdef FAIRY
    varying vec3 vFairy;
    #endif
  `
  const LOOPGL = `{
    float sh[${NL}]; for (int i = 0; i < ${NL}; i++) sh[i] = 1.;
    #ifdef LSHADOW
    for (int k = 0; k < 24; k++) { int li = int(occI[k]); if (li < 0) continue; vec3 Lv = lampV[li] - geometryPosition; float dl = length(Lv); vec3 Ld = Lv / dl; vec3 c = occV[k].xyz - geometryPosition; float tc = clamp(dot(c, Ld), 0., dl); float dd = length(c - Ld * tc); float r = occV[k].w; sh[li] *= mix(1., mix(.12, 1., smoothstep(r * .3, r * 1.05 + tc * .05, dd)), step(.12, tc)); }
    #endif
    #ifdef SPARKLE
    vec3 cell = floor(vWP * 26.); float gh = h31(cell); vec3 gn = normalize(geometryNormal + (vec3(h31(cell + 1.7), h31(cell + 2.3), h31(cell + 3.9)) - .5) * 1.3);
    float gfade = smoothstep(45., 4., length(geometryPosition)) * step(.86, gh);
    #endif
    for (int i = 0; i < ${NL}; i++) {
      vec3 Lv = lampV[i] - geometryPosition; float d2 = dot(Lv, Lv); vec3 Ld = Lv * inversesqrt(d2);
      float cone = smoothstep(.5, .86, dot(-Ld, lampDV[i]));
      if (cone <= 0.) continue;
      IncidentLight dl; dl.direction = Ld; dl.visible = true; dl.color = lampCol * (lampI * cone * sh[i] / (d2 + 6.));
      ReflectedLight rl = ReflectedLight(vec3(0.), vec3(0.), vec3(0.), vec3(0.));
      RE_Direct(dl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, rl);
      reflectedLight.directDiffuse += rl.directDiffuse; reflectedLight.directSpecular += rl.directSpecular * lampSpec;
      #ifdef SPARKLE
      reflectedLight.directSpecular += lampSpec * dl.color * pow(max(dot(gn, normalize(Ld + geometryViewDir)), 0.), 400.) * 6. * gfade * max(dot(geometryNormal, Ld), 0.);
      #endif
    }
    for (int i = 0; i < 4; i++) {
      vec3 Lv = ptV[i] - geometryPosition; float d2 = dot(Lv, Lv);
      IncidentLight dl; dl.direction = Lv * inversesqrt(d2); dl.visible = true; dl.color = ptC[i] / (d2 + .5);
      ReflectedLight rl = ReflectedLight(vec3(0.), vec3(0.), vec3(0.), vec3(0.));
      RE_Direct(dl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, rl);
      reflectedLight.directDiffuse += rl.directDiffuse; reflectedLight.directSpecular += rl.directSpecular * .3;
    }
    #ifdef FAIRY
    totalEmissiveRadiance += vFairy;
    #endif
  }
  `
  const lit = (m, defs = {}, key = '') => {
    m.defines = { ...(m.defines || {}), ...defs }
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, LU)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <lights_fragment_end>', LOOPGL + '#include <lights_fragment_end>')
      let vs = sh.vertexShader
      if (defs.SPARKLE) vs = vs.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <fog_vertex>', `#include <fog_vertex>\n{ vec4 wq = vec4(transformed, 1.); \n#ifdef USE_INSTANCING\n wq = instanceMatrix * wq; \n#endif\n vWP = (modelMatrix * wq).xyz; }`)
      if (defs.FAIRY) vs = vs.replace('#include <common>', '#include <common>\nattribute vec3 fairy; varying vec3 vFairy;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvFairy = fairy;')
      sh.vertexShader = vs
    }
    m.customProgramCacheKey = () => 'santa16e-' + key + Object.keys(defs).join(',')
    return m
  }
  const LAMPW = `uniform vec3 lampW[${NL}]; uniform vec3 lampDW[${NL}]; uniform vec3 lampCol; uniform float lampI; uniform vec3 ptW[4]; uniform vec3 ptC[4];
    vec3 lampsAt(vec3 p){ vec3 s = vec3(0.); for (int i = 0; i < ${NL}; i++) { vec3 L = p - lampW[i]; float d2 = dot(L, L); float c = smoothstep(.5, .86, dot(L * inversesqrt(d2), lampDW[i])); s += c / (d2 + 6.); } s *= lampI * lampCol;
      for (int i = 0; i < 4; i++) { vec3 L = p - ptW[i]; s += ptC[i] / (dot(L, L) + .5); } return s; }`

  // ---- the fairy lights: strings along both lips, sagging between little posts; their glow is baked onto the snow and ice
  const FAIRY_C = [0xff3a30, 0x30ff70, 0x4a70ff, 0xffc040, acc.getHex(), 0xfff0e0].map(c => new THREE.Color(c))
  const bulbs = []   // [x, y, z, r, g, b, phase, s, side]
  for (const sd of [1, -1]) for (let s = START - 30, k = 0; s < FIN + 8; s += 0.9, k++) {
    const th = sd > 0 ? at(BL, s) : at(BR, s), P = surf(s, th, V()), f = frm(s), u = (s / 4.5) % 1
    P.addScaledVector(f.L, sd * 0.28).addScaledVector(f.U, 0.14 + 0.5 - 0.24 * 4 * u * (1 - u))
    const c = FAIRY_C[(k + (sd > 0 ? 0 : 3)) % FAIRY_C.length]
    bulbs.push([P.x, P.y, P.z, c.r, c.g, c.b, hash(k * 1.7 + sd), s, sd])
  }
  const bulbsBySide = { 1: bulbs.filter(b => b[8] > 0), [-1]: bulbs.filter(b => b[8] < 0) }
  const fairyAt = (x, y, z, s, sd, k) => { const L = bulbsBySide[sd], i0 = Math.max(0, Math.floor((s - (START - 30)) / 0.9) - 4); let r = 0, g = 0, b = 0; for (let i = i0; i < Math.min(L.length, i0 + 9); i++) { const B = L[i], d2 = (B[0] - x) ** 2 + (B[1] - y) ** 2 + (B[2] - z) ** 2, w = k / (d2 + 0.08); r += B[3] * w, (g += B[4] * w), (b += B[5] * w) } return [r, g, b] }

  // ---- the ice: the U of the trough, grooved along the run by the runners, anisotropic, clear-coated; rime toward the lips
  const groove = (() => {
    const W = 64, H = 256, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d'), im = g.createImageData(W, H), h = new Float32Array(H)
    seed(5); for (let k = 0; k < 90; k++) { const y = rr(H), d = rr(0.2, 1), wd = rr(0.6, 3); for (let j = 0; j < H; j++) { const dy = Math.min(Math.abs(j - y), H - Math.abs(j - y)); h[j] -= d * Math.exp(-(dy * dy) / (wd * wd)) } }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const dh = (h[(j + 1) % H] - h[(j + H - 1) % H]) * 0.35 + 0.15 * Math.sin(i * 0.4 + j), q = (j * W + i) * 4, n = V(0, -dh, 1).normalize(); im.data.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], q) }
    g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping, (t.colorSpace = THREE.NoColorSpace); return t
  })()
  const iceM = lit(new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.16, metalness: 0, specularIntensity: 0.4, anisotropy: 0.9, clearcoat: 0.15, clearcoatRoughness: 0.08, normalMap: groove, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.4 }), { LSHADOW: 1, FAIRY: 1 }, 'ice')
  const snowM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.3 }), { LSHADOW: 1, SPARKLE: 1 }, 'snow')
  const wallM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.3 }), { LSHADOW: 1, SPARKLE: 1, FAIRY: 1 }, 'wall')
  const snowM2 = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.3 }), { SPARKLE: 1 }, 'snow2')
  const iceMesh = (() => {
    const NK = 26, step = 2, rings = Math.floor((N - 1) / step) + 1, cnt = rings * NK, pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), tan = new Float32Array(cnt * 4), uv = new Float32Array(cnt * 2), col = new Float32Array(cnt * 3), fai = new Float32Array(cnt * 3), idx = []
    const P = V(), n = V(), c = new THREE.Color(), clear = new THREE.Color(0.09, 0.12, 0.18), rime = new THREE.Color(0.36, 0.4, 0.5)
    for (let j = 0; j < rings; j++) {
      const s = j * step * DS, lo = at(BR, s), hi = at(BL, s), T = frm(s).T.clone()
      for (let k = 0; k < NK; k++) {
        const th = lerp(lo, hi, k / (NK - 1)), q = j * NK + k
        surf(s, th, P, n), pos.set([P.x, P.y, P.z], q * 3), nor.set([n.x, n.y, n.z], q * 3), tan.set([T.x, T.y, T.z, 1], q * 4), uv.set([s / 3, (th * RC) / 2.2], q * 2)
        const edge = Math.max(smooth((th - hi + 0.35) / 0.35), smooth((lo + 0.35 - th) / 0.35)), patch = smooth(fbm2(s * 0.12, th * 3) * 2.2 - 0.9)
        c.copy(clear).lerp(rime, clamp(edge * 0.85 + patch * 0.45)), col.set([c.r, c.g, c.b], q * 3)
        if (edge > 0.05) fai.set(fairyAt(P.x, P.y, P.z, s, th > 0 ? 1 : -1, 0.006 * edge), q * 3)
      }
    }
    for (let j = 0; j < rings - 1; j++) for (let k = 0; k < NK - 1; k++) { const a = j * NK + k, b = a + NK; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)), g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)), g.setAttribute('tangent', new THREE.BufferAttribute(tan, 4)), g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)), g.setAttribute('color', new THREE.BufferAttribute(col, 3)), g.setAttribute('fairy', new THREE.BufferAttribute(fai, 3)), g.setIndex(idx)
    const m = new THREE.Mesh(g, iceM); scene.add(m); return m
  })()
  const snowCol = (c, x, y, z, k = 1) => c.setRGB(0.27, 0.29, 0.36).multiplyScalar(k * (0.86 + 0.2 * fbm2(x * 0.3, z * 0.3)))
  const wallMeshes = []
  {
    const step = 2, rings = Math.floor((N - 1) / step) + 1, prof = [[0, 0], [0.12, 0.1], [0.45, 0.14], [0.8, 0.02], [1.6, -0.45], [2.8, -0.9], [3.6, -1.1]], NK = prof.length
    for (const sd of [1, -1]) {
      const pos = new Float32Array(rings * NK * 3), fai = new Float32Array(rings * NK * 3), idx = [], P = V(), out = V()
      for (let j = 0; j < rings; j++) {
        const s = j * step * DS, th = sd > 0 ? at(BL, s) : at(BR, s), f = frm(s); surf(s, th, P)
        const h = RC * (1 - Math.cos(th))
        for (let k = 0; k < NK; k++) {
          const [du, dw] = prof[k], drop = k >= 4 ? (h + 0.2) * ((k - 3) / 3) : 0; out.copy(P).addScaledVector(f.L, sd * du).addScaledVector(f.U, dw - drop * 0.9); pos.set([out.x, out.y, out.z], (j * NK + k) * 3)
          if (k < 5) fai.set(fairyAt(out.x, out.y, out.z, s, sd, 0.012), (j * NK + k) * 3)
        }
      }
      for (let j = 0; j < rings - 1; j++) for (let k = 0; k < NK - 1; k++) { const a = j * NK + k, b = a + NK; sd > 0 ? idx.push(a, b, a + 1, b, b + 1, a + 1) : idx.push(a, a + 1, b, b, a + 1, b + 1) }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)), g.setIndex(idx), g.computeVertexNormals()
      paint(g, (c, x, y, z) => snowCol(c, x, y, z, 1.12)), g.setAttribute('fairy', new THREE.BufferAttribute(fai, 3))
      const m = new THREE.Mesh(g, wallM); scene.add(m), wallMeshes.push(m)
    }
  }

  // ---- the mountainside: a plane fitted to the run, hills, valley walls, a col behind the start (the way the sleigh comes
  //      in); flattened to the run's level near it
  let fa = 0, fb = 0, fc = 0
  { let sx = 0, sz = 0, sy = 0, sxx = 0, szz = 0, sxz = 0, sxy = 0, szy = 0, n = 0; for (let i = 0; i < N; i += 8) { const x = TP[i * 3], y = TP[i * 3 + 1], z = TP[i * 3 + 2]; n++, (sx += x), (sz += z), (sy += y), (sxx += x * x), (szz += z * z), (sxz += x * z), (sxy += x * y), (szy += z * y) }
    const m = new THREE.Matrix3().set(n, sx, sz, sx, sxx, sxz, sz, sxz, szz).invert(), r = V(sy, sxy, szy).applyMatrix3(m); fa = r.x, (fb = r.y), (fc = r.z) }
  const H0 = (x, z) => fa + fb * x + fc * Math.max(z, 0) +   // (behind the start, where the sleigh comes in, the slope doesn't go on climbing)
    (fbm2(x * 0.012, z * 0.012) - 0.5) * 14 + (ridged(x * 0.02 + 3, z * 0.02) - 0.5) * 8 + Math.max(0, Math.abs(x - CX) - (BB.x1 - BB.x0) / 2 - 75) * 0.35 - 26 * smooth((10 - z) / 45) * Math.exp(-(((x + 10) / 80) ** 2)) + Math.max(0, -z - 200) * 0.4
  const GX0 = Math.floor(BB.x0 - 260), GX1 = Math.ceil(BB.x1 + 160), GZ0 = -260, GZ1 = Math.ceil(BB.z1 + 110), GS = 2.8, GW = Math.round((GX1 - GX0) / GS), GH = Math.round((GZ1 - GZ0) / GS)
  const HD = new Float32Array((GW + 1) * (GH + 1)), DD = new Float32Array((GW + 1) * (GH + 1)), SS = new Float32Array((GW + 1) * (GH + 1))
  const terrain = (() => {
    for (let j = 0; j <= GH; j++) for (let i = 0; i <= GW; i++) {
      const x = GX0 + i * GS, z = GZ0 + j * GS, q = j * (GW + 1) + i
      let best = 1e9, bi = 0; for (let k = 0; k < N; k += 32) { const dx = TP[k * 3] - x, dz = TP[k * 3 + 2] - z, d = dx * dx + dz * dz; if (d < best) (best = d), (bi = k) }
      if (best < 3600) for (let k = Math.max(0, bi - 160); k < Math.min(N, bi + 160); k += 2) { const dx = TP[k * 3] - x, dz = TP[k * 3 + 2] - z, d = dx * dx + dz * dz; if (d < best) (best = d), (bi = k) }
      const d = Math.sqrt(best), ty = TP[bi * 3 + 1] - 0.5, h0 = H0(x, z), w = smooth((d - 4.5) / 20)
      DD[q] = d, (SS[q] = bi * DS), (HD[q] = lerp(ty, h0, w) + (fbm2(x * 0.15, z * 0.15) - 0.5) * 0.6 * w)
    }
    const g = new THREE.PlaneGeometry(GX1 - GX0, GZ1 - GZ0, GW, GH).rotateX(-Math.PI / 2), p = g.attributes.position
    for (let q = 0; q < p.count; q++) { const i = q % (GW + 1), j = Math.floor(q / (GW + 1)); p.setXYZ(q, GX0 + i * GS, HD[q], GZ0 + j * GS) }
    g.computeVertexNormals()
    paint(g, (c, x, y, z, nx, ny) => { snowCol(c, x, y, z); c.lerp(new THREE.Color(0.1, 0.1, 0.12), smooth((0.8 - ny) / 0.2) * 0.8) })
    const m = new THREE.Mesh(g, snowM); scene.add(m); return m
  })()
  const ground = (x, z) => { const fi = clamp((x - GX0) / GS, 0, GW - 0.001), fj = clamp((z - GZ0) / GS, 0, GH - 0.001), i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, q = j * (GW + 1) + i; return lerp(lerp(HD[q], HD[q + 1], u), lerp(HD[q + GW + 1], HD[q + GW + 2], u), v) }

  // the sky: a dome, far mountains (no fog of their own), stars, a faint aurora; the moon is placed later, for the flight
  {
    const n = 220, pos = [], idx = [], cx = CX, cz = CZ
    for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, r = 900 + 80 * fbm1(i * 0.05), h = 60 + 220 * ridged(i * 0.035, 3.3) * (0.6 + 0.6 * Math.max(0, -Math.cos(a))); pos.push(cx + Math.sin(a) * r, -30, cz + Math.cos(a) * r, cx + Math.sin(a) * r, h, cz + Math.cos(a) * r) }
    for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setIndex(idx)
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { a: { value: fogC.clone().multiplyScalar(1.5) }, b: { value: fogC.clone().multiplyScalar(0.6) } }, vertexShader: `varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `uniform vec3 a, b; varying float vY; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(200., 0., vY)), 1.); }`, side: THREE.DoubleSide, fog: false, depthWrite: false }))
    m.renderOrder = -8, scene.add(m)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1900, 32, 16), new THREE.ShaderMaterial({ uniforms: { hor: { value: fogC.clone().multiplyScalar(1.25) }, top: { value: bg.clone().multiplyScalar(0.6) } }, vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `uniform vec3 hor, top; varying vec3 vD; void main(){ gl_FragColor = vec4(mix(hor, top, pow(clamp(vD.y, 0., 1.), .5)), 1.); }`, side: THREE.BackSide, fog: false, depthWrite: false }))
    dome.position.set(CX, 0, CZ), (dome.renderOrder = -10), scene.add(dome)
    const ns = 2600, sp = new Float32Array(ns * 3), sa = new Float32Array(ns * 2); seed(31)
    for (let i = 0; i < ns; i++) { const th = rr(TAU), ph = Math.acos(1 - rr(0.95)), r = 1400; sp.set([Math.sin(ph) * Math.cos(th) * r + CX, Math.cos(ph) * r, Math.sin(ph) * Math.sin(th) * r + CZ], i * 3), sa.set([Math.pow(rr(), 7) * 3 + 0.5, rr()], i * 2) }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)), sg.setAttribute('a', new THREE.BufferAttribute(sa, 2))
    const st = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { res: U.res, phase: U.phase }, vertexShader: `attribute vec2 a; uniform vec2 res; uniform float phase; varying float vB; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; vB = min(1., a.x * .45) * (.75 + .25 * sin(6.2831853 * (phase * 9. + a.y))); gl_PointSize = a.x * res.y / 1000.; }`, fragmentShader: `varying float vB; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vec3(.85, .9, 1.) * vB * .6, smoothstep(.5, 0., r)); }`, transparent: true, depthWrite: false, fog: false }))
    st.renderOrder = -9, scene.add(st)
    // the aurora: two folded curtains far off over the ridge, haze at the foot, the accent at the top, drifting
    const am = new THREE.ShaderMaterial({
      uniforms: { phase: U.phase, c0: { value: haze.clone().multiplyScalar(0.35) }, c1: { value: acc.clone().multiplyScalar(0.3) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float phase; uniform vec3 c0, c1; varying vec2 vUv;
        void main(){ float x = vUv.x, ph = phase * 6.2831853;
          float f = .5 + .5 * sin(x * 37. + sin(x * 9. + ph) * 2.4 + ph * 2.) * sin(x * 13. - ph + sin(x * 5. - ph * 2.));
          float rays = .6 + .4 * sin(x * 160. + sin(x * 21. + ph) * 4.);
          float a = pow(clamp(f, 0., 1.), 2.) * rays * smoothstep(0., .25, vUv.y) * smoothstep(1., .35, vUv.y) * smoothstep(0., .1, x) * smoothstep(1., .9, x);
          gl_FragColor = vec4(mix(c0, c1, smoothstep(.2, .9, vUv.y)) * a, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    })
    for (const [a0, a1, r, y0, y1] of [[2.3, 3.6, 1100, 140, 520], [3.3, 4.4, 1180, 180, 460]]) {
      const g = new THREE.PlaneGeometry(1, 1, 160, 1), p = g.attributes.position
      for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5, a = lerp(a0, a1, u), rr2 = r + 60 * Math.sin(u * 11 + a0); p.setXYZ(i, CX + Math.sin(a) * rr2, lerp(y0, y1, v) + 30 * Math.sin(u * 7), CZ + Math.cos(a) * rr2) }
      const m = new THREE.Mesh(g, am); m.renderOrder = -8, scene.add(m)
    }
  }

  // ---- what a thrown present can hit besides the snow and the ice: boxes (posts, rails, benches, the bridges, the gates,
  //      the chalets and their roofs), upright cylinders (lamp poles, trunks, people) and the boughs of the pines (soft:
  //      they drag at it, give, shake and drop their snow). Kept in a grid of 4 m cells
  const COLG = new Map(), CSZ = 4, ckey = (i, j) => (i + 4096) * 8192 + (j + 4096)
  const colAdd = (c, x, z, r) => { r += 0.8; for (let i = Math.floor((x - r) / CSZ); i <= Math.floor((x + r) / CSZ); i++) for (let j = Math.floor((z - r) / CSZ); j <= Math.floor((z + r) / CSZ); j++) { const k = ckey(i, j); let a = COLG.get(k); if (!a) COLG.set(k, (a = [])); a.push(c) } }
  const colBox = (m, w, h, d) => { const e = m.elements; colAdd({ t: 0, e: Float64Array.from(e), h: [w / 2, h / 2, d / 2] }, e[12], e[14], Math.hypot(w, h, d) / 2) }
  const colCyl = (x, z, y0, y1, r) => colAdd({ t: 1, x, z, y0, y1, r }, x, z, r)
  const colTree = (ti, x, z, yb, yt, R) => colAdd({ t: 2, ti, x, z, yb, yt, R }, x, z, R)

  // ---- wood: lamp poles, stands, the footbridge, the start gate, the finish, the timing hut, chalets
  const woodM = lit(new THREE.MeshStandardMaterial({ color: 0x3a2b20, roughness: 0.85 })), darkM = lit(new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }))
  const creamM = lit(new THREE.MeshStandardMaterial({ color: 0x8a8476, roughness: 0.6 })), redM = lit(new THREE.MeshStandardMaterial({ color: 0x6a1e22, roughness: 0.7 }))
  const winM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb060).multiplyScalar(1.6) })
  const WB = bag(), heading = T => Math.atan2(T.x, T.z)
  const boxAt = (m, w, h, d, P, ry, rx = 0, rz = 0) => { const mm = M(P.x, P.y, P.z, rx, ry, rz); colBox(mm, w, h, d); WB.add(new THREE.BoxGeometry(w, h, d), m, mm) }
  const glows = []   // [x, y, z, r, g, b, size, twinkle phase (−1 steady)]
  const halos = [], bulbM = new THREE.MeshBasicMaterial({ color: lampCol.clone().multiplyScalar(4) })
  for (const l of lamps) {
    const top = l.foot.clone().setY(l.head.y + 0.6), base = l.foot.clone().setY(l.foot.y - 1)
    WB.add(new THREE.CylinderGeometry(0.09, 0.14, top.y - base.y, 7).translate(0, (top.y - base.y) / 2, 0), woodM, M(base.x, base.y, base.z)), colCyl(base.x, base.z, base.y, top.y, 0.13)
    const mid = top.clone().lerp(l.head.clone().setY(top.y), 0.5), arm = top.distanceTo(l.head.clone().setY(top.y)), ay = Math.atan2(l.head.x - top.x, l.head.z - top.z)
    boxAt(woodM, 0.1, 0.12, arm + 0.3, mid, ay), boxAt(woodM, 0.06, 0.06, 1.6, top.clone().lerp(mid, 0.6).add(V(0, -0.5, 0)), ay, -0.7)
    WB.add(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 5).translate(0, -0.27, 0), darkM, M(l.head.x, top.y, l.head.z))
    WB.add(new THREE.BoxGeometry(0.14, 0.05, arm + 0.3), snowM2, M(mid.x, mid.y + 0.08, mid.z, 0, ay))
    const sh = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.34, 16, 1, true).translate(0, -0.12, 0), darkM); sh.position.copy(l.head), sh.quaternion.setFromUnitVectors(V(0, -1, 0), l.dir), scene.add(sh)
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), bulbM); b.position.copy(l.head).addScaledVector(l.dir, 0.1), scene.add(b)
    const hl = halo(lampCol.clone().lerp(acc, 0.25), 3.2, 0.75); hl.material.fog = false, hl.position.copy(b.position), scene.add(hl)
    const hl2 = halo(lampCol, 0.9, 0.9); hl2.material.fog = false, hl2.position.copy(b.position), scene.add(hl2)
    halos.push([hl, 3.2], [hl2, 0.9])
  }
  {
    const bm = new THREE.ShaderMaterial({
      uniforms: { col: { value: lampCol }, len: { value: 9 } },
      vertexShader: `varying float vZ; varying vec3 vN, vV; void main(){ vZ = position.z; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 col; uniform float len; varying float vZ; varying vec3 vN, vV; void main(){ float f = pow(abs(dot(vN, vV)), 2.); float a = .05 * f * pow(clamp(1. - vZ / len, 0., 1.), 1.5) * smoothstep(0., .6, vZ); gl_FragColor = vec4(col * a, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    })
    const g = new THREE.CylinderGeometry(0.3, 5.4, 9, 24, 1, true).translate(0, -4.5, 0).rotateX(-Math.PI / 2)
    for (const l of lamps) { const m = new THREE.Mesh(g, bm); m.position.copy(l.head), m.lookAt(l.head.clone().add(l.dir)), scene.add(m) }
  }
  // the fairy strings' wire and posts
  {
    const wp = []; for (const sd of [1, -1]) { const L = bulbsBySide[sd]; for (let i = 0; i < L.length - 1; i++) wp.push(L[i][0], L[i][1], L[i][2], L[i + 1][0], L[i + 1][1], L[i + 1][2]) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1a1a14 })))
    for (const sd of [1, -1]) for (let s = START - 30; s < FIN + 8; s += 4.5) { const th = sd > 0 ? at(BL, s) : at(BR, s), P = surf(s, th, V()), f = frm(s); P.addScaledVector(f.L, sd * 0.28).addScaledVector(f.U, 0.38); WB.add(new THREE.CylinderGeometry(0.025, 0.03, 0.55, 5), woodM, M(P.x, P.y, P.z)) }
  }
  // the stands: on the outside of the big turns (to watch the team ride the wall), by the slalom, and along the finish
  const STANDS = [{ s0: 178, s1: 212, side: 1, rows: 4 }, { s0: 272, s1: 300, side: -1, rows: 5 }, { s0: 400, s1: 432, side: 1, rows: 4 }, { s0: 548, s1: 574, side: -1, rows: 4 },
    { s0: 668, s1: 702, side: 1, rows: 5 }, { s0: 772, s1: 800, side: -1, rows: 4 }, { s0: 952, s1: 986, side: -1, rows: 5 }, { s0: FIN - 26, s1: FIN - 2, side: 1, rows: 5 }]
  const fans = []
  STANDS.forEach((st, si) => {
    for (let s = st.s0; s < st.s1; s += 0.8) {
      const f = frm(s), ry = heading(f.T), d0 = 5.8 + WID
      for (let r = 0; r < st.rows; r++) {
        const P = f.P.clone().addScaledVector(f.L, st.side * (d0 + r * 0.85)), y = f.P.y + 0.6 + r * 0.5
        boxAt(woodM, 0.86, 0.08, 0.84, P.clone().setY(y), ry), boxAt(woodM, 0.86, 0.5, 0.04, P.clone().setY(y - 0.25).addScaledVector(f.L, -st.side * 0.42), ry)
        WB.add(new THREE.BoxGeometry(0.86, 0.04, 0.3), snowM2, M(P.x, y + 0.06, P.z, 0, ry).multiply(M(0, 0, st.side * 0.25)))
        if (Math.round(s / 0.8) % 4 === 0) boxAt(woodM, 0.1, y - f.P.y + 2.2, 0.1, P.clone().setY((y + f.P.y - 2.2) / 2), ry)
        if (hash(s * 7.3 + r * 13 + si) < 0.66) fans.push([P.x + (hash(s + r) - 0.5) * 0.3, y + 0.04, P.z, ry + (st.side > 0 ? Math.PI : 0) + Math.PI / 2 + (hash(s * 3 + r) - 0.5) * 0.5, si])
      }
      const P = f.P.clone().addScaledVector(f.L, st.side * (d0 - 0.5)); boxAt(woodM, 0.05, 0.05, 0.82, P.clone().setY(f.P.y + 1.4), ry)
      if (Math.round(s / 0.8) % 3 === 0) boxAt(woodM, 0.06, 1.0, 0.06, P.clone().setY(f.P.y + 0.9), ry)
    }
  })
  // two footbridges over the run, people on them, lights along the rails
  const BRSS = [486, 1020]
  BRSS.forEach((BRS, bi) => {
    const f = frm(BRS), ry = heading(f.T), yd = f.P.y + 4.6
    boxAt(woodM, 2.2, 0.25, 18, f.P.clone().setY(yd), ry + Math.PI / 2), WB.add(new THREE.BoxGeometry(2.2, 0.08, 18), snowM2, M(f.P.x, yd + 0.16, f.P.z, 0, ry + Math.PI / 2))
    for (const sd of [-1, 1]) {
      for (let k = -8; k <= 8; k += 1) { const P = f.P.clone().addScaledVector(f.L, k).addScaledVector(f.T, sd * 1.0); boxAt(woodM, 0.07, 1.0, 0.07, P.setY(yd + 0.6), ry) }
      boxAt(woodM, 0.08, 0.08, 17, f.P.clone().addScaledVector(f.T, sd * 1.0).setY(yd + 1.1), ry + Math.PI / 2)
      for (const e of [-1, 1]) { const P = f.P.clone().addScaledVector(f.L, e * 6.5).addScaledVector(f.T, sd * 0.9); boxAt(woodM, 0.25, 6, 0.25, P.setY(yd - 3), ry) }
    }
    for (let k = -6; k <= 6; k += 1.1) if (hash(k * 3.3) < 0.75) { const P = f.P.clone().addScaledVector(f.L, k).addScaledVector(f.T, -0.6); fans.push([P.x, yd + 0.12, P.z, ry + Math.PI, STANDS.length + bi]) }
    // a garland of lights along the bridge rail
    for (let k = -8; k <= 8; k += 0.6) for (const sd of [-1, 1]) { const P = f.P.clone().addScaledVector(f.L, k).addScaledVector(f.T, sd * 1.05).setY(yd + 1.0 - 0.15 * Math.cos(k * 1.2)); const c = FAIRY_C[Math.floor(hash(k * 5 + sd + bi * 17) * 6)]; bulbs.push([P.x, P.y, P.z, c.r, c.g, c.b, hash(k * 9 + sd + bi), -1, 0]) }
  })
  {
    // the start: a gate over the run, a shed beside it with lit windows
    const f = frm(START), ry = heading(f.T)
    for (const sd of [-1, 1]) boxAt(woodM, 0.25, 4.6, 3.5, f.P.clone().addScaledVector(f.L, sd * (2.6 + WID)).setY(f.P.y + 1.9), ry)
    boxAt(woodM, 5.8 + 2 * WID, 0.25, 4, f.P.clone().setY(f.P.y + 4.3), ry), WB.add(new THREE.BoxGeometry(6 + 2 * WID, 0.3, 4.2), snowM2, M(f.P.x, f.P.y + 4.55, f.P.z, 0, ry))
    boxAt(creamM, 3.2, 0.6, 0.08, f.P.clone().setY(f.P.y + 3.8).addScaledVector(f.T, 2.05), ry)
    for (let k = -2.7 - WID; k <= 2.7 + WID; k += 0.45) { const P = f.P.clone().addScaledVector(f.L, k).addScaledVector(f.T, 2.1).setY(f.P.y + 4.1); const c = FAIRY_C[Math.floor(hash(k * 7) * 6)]; bulbs.push([P.x, P.y, P.z, c.r, c.g, c.b, hash(k * 3.1), -1, 0]) }
  }
  const chalet = (P, ry, w, d, h, wins) => {
    const y = P.y
    boxAt(woodM, w, h, d, P.clone().setY(y + h / 2 - 0.3), ry)
    const R0 = M(P.x, y + h - 0.3, P.z, 0, ry)
    for (const sd of [-1, 1]) { WB.add(new THREE.BoxGeometry(w / 2 + 0.6, 0.18, d + 0.8), woodM, R0.clone().multiply(M(sd * w * 0.24, w * 0.18, 0, 0, 0, -sd * 0.62))); colBox(R0.clone().multiply(M(sd * w * 0.24, w * 0.18 + 0.1, 0, 0, 0, -sd * 0.62)), w / 2 + 0.7, 0.45, d + 1.0); WB.add(new THREE.BoxGeometry(w / 2 + 0.7, 0.3, d + 1.0), snowM2, R0.clone().multiply(M(sd * w * 0.24, w * 0.18 + 0.2, 0, 0, 0, -sd * 0.62))) }
    WB.add(new THREE.BoxGeometry(0.5, 1.6, 0.5), woodM, R0.clone().multiply(M(w * 0.25, w * 0.4, d * 0.2))), colBox(R0.clone().multiply(M(w * 0.25, w * 0.4, d * 0.2)), 0.5, 1.6, 0.5)
    for (const [fx, fy, side] of wins) {
      const m = R0.clone().multiply(M(side === 0 ? fx * w * 0.5 : side * (w / 2 + 0.03), fy - h / 2 - 0.2, side === 0 ? d / 2 + 0.03 : fx * d * 0.4, 0, side === 0 ? 0 : side * Math.PI / 2, 0))
      WB.add(new THREE.PlaneGeometry(0.7, 0.85), winM, m), WB.add(new THREE.BoxGeometry(0.85, 0.08, 0.08), snowM2, m.clone().multiply(M(0, -0.46, 0.04)))
      const p = V().setFromMatrixPosition(m); glows.push([p.x, p.y, p.z, 1, 0.62, 0.3, 1.4, -1])
    }
  }
  {
    // the finish: a banner on two posts, the timing hut with its clock and lit windows; the decorated tree
    const f = frm(FIN), ry = heading(f.T)
    for (const sd of [-1, 1]) boxAt(woodM, 0.2, 4.4, 0.2, f.P.clone().addScaledVector(f.L, sd * (2.6 + WID)).setY(f.P.y + 2), ry)
    boxAt(creamM, 5.4 + 2 * WID, 0.7, 0.06, f.P.clone().setY(f.P.y + 3.8), ry), boxAt(redM, 5.4 + 2 * WID, 0.12, 0.07, f.P.clone().setY(f.P.y + 3.4), ry)
    const P = f.P.clone().addScaledVector(f.L, -6.5 - WID).addScaledVector(f.T, 3); P.y = f.P.y
    chalet(P, ry, 3, 2.6, 2.6, [[-0.4, 1.6, 0], [0.4, 1.6, 0], [0, 1.6, 1]])
    const cP = P.clone().addScaledVector(f.L, 1.52).setY(f.P.y + 1.8)
    WB.add(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24).rotateZ(Math.PI / 2), creamM, M(cP.x, cP.y, cP.z, 0, ry))
  }
  // chalets out on the slope, windows lit
  //    (only where no other part of the run passes closer)
  for (const [s, sd, d, w] of [[100, -1, 26, 6], [250, 1, 32, 7], [330, -1, 30, 6], [455, -1, 26, 6], [600, 1, 36, 5], [740, -1, 28, 6], [830, 1, 30, 7], [900, -1, 34, 5], [1060, 1, 30, 6], [200, 1, 44, 5]]) {
    const f = frm(s), P = f.P.clone().addScaledVector(f.L, sd * (d + WID)); P.y = ground(P.x, P.z) - 0.2
    { const i = clamp(Math.round((P.x - GX0) / GS), 0, GW), j = clamp(Math.round((P.z - GZ0) / GS), 0, GH); if (DD[j * (GW + 1) + i] < d - 4) continue }
    chalet(P, heading(f.T) + (sd > 0 ? -Math.PI / 2 : Math.PI / 2), w, w * 0.8, 3.2, [[-0.5, 1.7, 0], [0.5, 1.7, 0], [-0.4, 1.7, 1], [0.4, 1.7, 1], [0, 1.7, -1]])
  }
  // the Christmas tree at the finish: tiers of boughs, baubles, a spiral of lights, the star
  const TREE = (() => { const f = frm(FIN + 6), P = f.P.clone().addScaledVector(f.L, -9.5 - WID); P.y = ground(P.x, P.z) - 0.1; return P })()
  {
    const B = VB(), H = 9
    B.add(new THREE.CylinderGeometry(0.2, 0.3, 1.6, 8).translate(0, 0.8, 0), 0x2a1a10), colCyl(TREE.x, TREE.z, TREE.y, TREE.y + 8, 0.3), colTree(-1, TREE.x, TREE.z, TREE.y + 1.2, TREE.y + 10.2, 3.1)
    for (let k = 0; k < 8; k++) { const r = 3.0 * (1 - k / 8.5), h = 2.2; B.add(new THREE.ConeGeometry(r, h, 14, 1).translate(0, 1.2 + k * 0.98 + h / 2, 0), 0x0a1a12) }
    const tg = B.geo(); paint(tg, (c, x, y, z, nx, ny) => c.setRGB(0.03, 0.07, 0.05).lerp(new THREE.Color(0.42, 0.45, 0.53), smooth((ny - 0.4) / 0.3) * 0.7 * (y > 1.6 ? 1 : 0)))
    const tm = new THREE.Mesh(tg, lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { SPARKLE: 1 }, 'xtree')); tm.position.copy(TREE), scene.add(tm)
    const OB = VB(); seed(66)
    for (let i = 0; i < 70; i++) { const y = rr(1.6, 8.4), r = 3.0 * (1 - (y - 1.2) / 8.6) * 0.92, a = rr(TAU); OB.add(new THREE.SphereGeometry(0.12, 8, 6), [0xc02020, 0xd0a030, 0x2040c0, 0xc0c0d0][i % 4], M(Math.cos(a) * r, y, Math.sin(a) * r)) }
    const om = new THREE.Mesh(OB.geo(), lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.7 }), {}, 'baubles')); om.position.copy(TREE), scene.add(om)
    for (let i = 0; i < 200; i++) { const u = i / 200, y = 1.5 + u * 7.4, r = 3.05 * (1 - (y - 1.2) / 8.6) + 0.05, a = u * TAU * 7; const c = FAIRY_C[i % 6]; bulbs.push([TREE.x + Math.cos(a) * r, TREE.y + y, TREE.z + Math.sin(a) * r, c.r, c.g, c.b, hash(i * 3.7), -1, 0]) }
    const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + Math.PI / 2, r = i % 2 ? 0.2 : 0.5; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r) }
    const star = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false }).translate(0, 0, -0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd070).multiplyScalar(2.2) })); star.position.copy(TREE).add(V(0, H + 0.6, 0)), scene.add(star)
    const sh2 = halo(0xffd080, 5, 0.8); sh2.material.fog = false, sh2.position.copy(star.position), scene.add(sh2), halos.push([sh2, 5])
    glows.push([star.position.x, star.position.y, star.position.z, 1, 0.8, 0.4, 3, -1])
    ptW[3].copy(TREE).add(V(0, 4, 0)), ptCol[3].setRGB(1, 0.75, 0.55).multiplyScalar(14)
  }
  WB.build(scene)

  // ---- the moon, placed where the flight crosses it seen from the valley floor; moonlight
  const MOONCAM = V(), MOONDIR = V(), MOONT = T_TO + 6.6
  {
    sampleAll(MOONT + 0.5, fr); const P2 = V(fr[0], fr[1], fr[2]); sampleAll(MOONT, fr); const P = V(fr[0], fr[1], fr[2]), sideH = V().crossVectors(P2.sub(P), V(0, 1, 0)).setY(0).normalize()
    // a spot on the valley floor off to one side of the flight (the lower side), so it crosses the moon in profile
    const A = P.clone().addScaledVector(sideH, 95), B = P.clone().addScaledVector(sideH, -95); MOONCAM.copy(ground(A.x, A.z) < ground(B.x, B.z) ? A : B); MOONCAM.y = ground(MOONCAM.x, MOONCAM.z) + 3
    const dir = MOONDIR.copy(P).sub(MOONCAM).normalize(), mp = MOONCAM.clone().addScaledVector(dir, 1300)
    const md = new THREE.Mesh(new THREE.CircleGeometry(36, 48), new THREE.ShaderMaterial({ vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `varying vec2 vU; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
      void main(){ vec2 p = vU * 2. - 1.; float m = n(p * 3. + 4.) * .6 + n(p * 7.) * .3; vec3 c = mix(vec3(1., .98, .92), vec3(.62, .64, .72), smoothstep(.42, .7, m)) * (1. - .25 * dot(p, p)); gl_FragColor = vec4(c * .75, 1.); }`, fog: false }))
    md.position.copy(mp), md.lookAt(MOONCAM), (md.renderOrder = -7), scene.add(md)
    const mh = halo(0xd8e0ff, 240, 0.32); mh.material.fog = false, mh.position.copy(mp), (mh.renderOrder = -7), scene.add(mh)
    const ml = new THREE.DirectionalLight(0x9fb0e0, 0.35); ml.position.copy(dir).multiplyScalar(100), scene.add(ml)
  }

  // two cameras that stand in the trees: beside the outrun for the take-off, on the hill behind the start for the way in
  const TOCAM = (() => { const f = frm(S_TO + 30), P = f.P.clone().addScaledVector(f.L, -22).addScaledVector(f.U, 2.5); P.y = Math.max(P.y, ground(P.x, P.z) + 2); return P })(), LASTCAM = V(62, ground(62, -50) + 24, -50)
  for (const [x, y, z] of fans) colCyl(x, z, y - 0.5, y + 1.25, 0.2)
  // ---- the crowd: one figure, instanced, arms lifted in the shader as the sleigh goes by; every few holds up a lantern
  const cheer = { value: new Array(STANDS.length + BRSS.length).fill(0) }
  {
    const part = (g, k) => { g = g.toNonIndexed(); g.deleteAttribute('uv'); g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g }
    const fig = mergeGeometries([
      part(new THREE.CylinderGeometry(0.17, 0.27, 1.15, 8).translate(0, 0.58, 0), 0), part(new THREE.SphereGeometry(0.11, 8, 6).translate(0, 1.32, 0), 0),
      part(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 8).translate(0, 1.46, 0), 0), part(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 10).translate(0, 1.4, 0), 0),
      part(new THREE.BoxGeometry(0.08, 0.55, 0.08).translate(-0.22, 0.95, 0), 1), part(new THREE.BoxGeometry(0.08, 0.55, 0.08).translate(0.22, 0.95, 0), 2),
    ])
    const m = lit(new THREE.MeshStandardMaterial({ roughness: 0.85 }), { FAN: 1 }, 'fan'), ob = m.onBeforeCompile
    m.onBeforeCompile = sh => {
      ob(sh), (sh.uniforms.cheer = cheer)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute float part; attribute vec2 fanI; uniform float cheer[${STANDS.length + BRSS.length}];`).replace('#include <begin_vertex>', `#include <begin_vertex>
        if (part > .5) { float c = cheer[int(fanI.x + .5)] * step(.3, fract(fanI.y * 7.31)); float a = -c * (2.4 + .4 * sin(fanI.y * 40. + position.y)) - .15; vec3 o = vec3(0., 1.22, 0.); vec3 q = transformed - o; transformed = o + vec3(q.x, q.y * cos(a) - q.z * sin(a), q.y * sin(a) + q.z * cos(a)); }`)
    }
    const im = new THREE.InstancedMesh(fig, m, fans.length), fi = new Float32Array(fans.length * 2), coats = [0x2a2320, 0x1e2430, 0x3a3028, 0x2b2b2b, 0x6a2224, 0x30362a, 0x5a4a38, 0x2a3a5a]
    const LB = VB()
    fans.forEach(([x, y, z, ry, si], i) => {
      im.setMatrixAt(i, M(x, y, z, 0, ry, 0, rr(0.92, 1.08))), im.setColorAt(i, new THREE.Color(coats[Math.floor(hash(i * 1.7) * coats.length)])), fi.set([si, hash(i * 9.1)], i * 2)
      if (hash(i * 3.3 + 1) < 0.2) { const p = V(0.28, 1.15, 0.25).applyAxisAngle(V(0, 1, 0), ry).add(V(x, y, z)); LB.add(new THREE.BoxGeometry(0.11, 0.16, 0.11), 0xffc070, M(p.x, p.y, p.z, 0, ry)); glows.push([p.x, p.y, p.z, 1, 0.66, 0.32, 0.9, hash(i) * 0.3 - 2]) }
    })
    fig.setAttribute('fanI', new THREE.InstancedBufferAttribute(fi, 2)), scene.add(im)
    scene.add(new THREE.Mesh(LB.geo(), new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.4, 1.2, 1) })))
  }

  // ---- the lights' little bulbs (instanced) and the glow round every small light (one additive point system)
  {
    const nb = bulbs.length, im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 6, 4), new THREE.ShaderMaterial({
      uniforms: { phase: U.phase },
      vertexShader: `attribute vec4 bc; uniform float phase; varying vec3 vC; void main(){ float tw = .65 + .35 * sin(6.2831853 * (phase * 13. + bc.w)); vC = bc.rgb * (.8 + .6 * tw); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
    }), nb), bc = new Float32Array(nb * 4)
    bulbs.forEach((b, i) => { im.setMatrixAt(i, M(b[0], b[1], b[2])), bc.set([b[3], b[4], b[5], b[6]], i * 4); glows.push([b[0], b[1], b[2], b[3], b[4], b[5], 0.3, b[6]]) })
    im.geometry.setAttribute('bc', new THREE.InstancedBufferAttribute(bc, 4)), (im.frustumCulled = false), scene.add(im)
    const n = glows.length, p = new Float32Array(n * 3), c = new Float32Array(n * 4), sz = new Float32Array(n)
    glows.forEach((g, i) => (p.set(g.slice(0, 3), i * 3), c.set([g[3], g[4], g[5], g[7]], i * 4), (sz[i] = g[6])))
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(p, 3)), gg.setAttribute('gc', new THREE.BufferAttribute(c, 4)), gg.setAttribute('sz', new THREE.BufferAttribute(sz, 1))
    const pm = new THREE.Points(gg, new THREE.ShaderMaterial({
      uniforms: { phase: U.phase, res: U.res },
      vertexShader: `attribute vec4 gc; attribute float sz; uniform float phase; uniform vec2 res; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; float tw = gc.w < -.5 ? .85 + .15 * sin(6.2831853 * (phase * 7. + gc.w)) : .65 + .35 * sin(6.2831853 * (phase * 13. + gc.w));
          float px = sz * res.y * 1.6 / -mv.z; vC = gc.rgb * tw * .4 * exp(-length(mv.xyz) * .0035) * min(1., px / 3.); gl_PointSize = clamp(px, 2., res.y * .12); }`,
      fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float a = exp(-r * r * 6.) + .25 * exp(-r * r * 30.); gl_FragColor = vec4(vC * a, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }))
    pm.frustumCulled = false, scene.add(pm)
  }

  // ---- modelling: a loft (rings round a path, each an ellipse of its own size, capped), tapered tubes along curves,
  //      rounded boxes, lumps along the normals; parts coloured by a function of where they are
  const loft = (path, rad, o = {}) => {
    const n = o.n ?? 14, m = path.length, upv = o.up ?? V(0, 1, 0), pos = [], idx = [], T = V(), N = V(), B = V()
    for (let i = 0; i < m; i++) {
      T.subVectors(path[Math.min(m - 1, i + 1)], path[Math.max(0, i - 1)]).normalize()
      N.copy(upv).addScaledVector(T, -upv.dot(T)); if (N.lengthSq() < 1e-6) N.set(T.y, -T.x, 0).normalize(); N.normalize(); B.crossVectors(N, T)
      const [rx, ry] = rad[i]
      for (let j = 0; j < n; j++) { const a = (j / n) * TAU, c = Math.cos(a), s = Math.sin(a); pos.push(path[i].x + B.x * rx * c + N.x * ry * s, path[i].y + B.y * rx * c + N.y * ry * s, path[i].z + B.z * rx * c + N.z * ry * s) }
    }
    for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n; idx.push(a, b, c, b, d, c) }
    if (o.cap !== false) {
      const c0 = m * n; pos.push(path[0].x, path[0].y, path[0].z, path[m - 1].x, path[m - 1].y, path[m - 1].z)
      for (let j = 0; j < n; j++) { const j1 = (j + 1) % n; idx.push(c0, j1, j, c0 + 1, (m - 1) * n + j, (m - 1) * n + j1) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setIndex(idx), g.computeVertexNormals(); return g
  }
  const cpath = (pts, k = 16) => new THREE.CatmullRomCurve3(pts.map(p => V(...p))).getPoints(k)
  const tube = (pts, r0, r1, o = {}) => { const P = cpath(pts, o.k ?? 18); return loft(P, P.map((_, i) => { const r = lerp(r0, r1, i / (P.length - 1)); return [r, r * (o.flat ?? 1)] }), { n: o.n ?? 7, up: o.up }) }
  const lumpy = (g, amp, f = 9) => { const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = amp * (vn2(x * f + z * 1.7, y * f - z * 2.3) * 2 - 1); p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d) } g.computeVertexNormals(); return g }
  const rbox = (w, h, d, e = 0.25, seg = 14) => { const g = new THREE.SphereGeometry(1, seg, seg - 2), p = g.attributes.position, f = v => Math.sign(v) * Math.pow(Math.abs(v), e); for (let i = 0; i < p.count; i++) p.setXYZ(i, f(p.getX(i)) * w / 2, f(p.getY(i)) * h / 2, f(p.getZ(i)) * d / 2); g.computeVertexNormals(); return g }
  const ell = (rx, ry, rz, seg = 14) => new THREE.SphereGeometry(1, seg, Math.max(4, seg - 4)).scale(rx, ry, rz)
  // a bag that takes a flat colour or a function of the (placed) position and normal
  const PB0 = () => {
    const L = []
    const add = (g, c, m) => {
      g = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
      if (!g.attributes.normal) g.computeVertexNormals(); if (m) g.applyMatrix4(m)
      if (typeof c === 'function') paint(g, c); else { const col = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) (a[i] = col.r), (a[i + 1] = col.g), (a[i + 2] = col.b); g.setAttribute('color', new THREE.BufferAttribute(a, 3)) }
      L.push(g); return g
    }
    return { add, geo: () => mergeGeometries(L), n: () => L.length }
  }
  const CC = (r, g, b) => new THREE.Color(r, g, b)

  // ---- the sleigh: a lacquered tub between swept side panels, gold filigree, a swan-neck scroll at the front, a buttoned
  //      seat and backrest, runners curling at both ends on S-braces, a strap of bells, two hexagonal lanterns, the sack
  const goldM = lit(new THREE.MeshStandardMaterial({ color: 0xc89a40, roughness: 0.28, metalness: 1 }), {}, 'gold')
  const lacM = lit(new THREE.MeshPhysicalMaterial({ color: 0x8a1018, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 }), {}, 'lac')
  const vcM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), {}, 'vc'), furM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), {}, 'fur')
  const glossM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.15 }), {}, 'gloss')
  const sleigh = new THREE.Group(); scene.add(sleigh)
  const addTo = (parent, geo, mat) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m }
  {
    const LAC = PB0(), GOLD = PB0(), SOFT = PB0(), GL = PB0()
    // the tub: the side profile smoothed through its points, extruded across, bevelled
    const prof = [[-1.15, -0.05], [-1.25, 0.55], [-1.2, 0.82], [-1.0, 0.9], [-0.85, 0.75], [-0.8, 0.4], [0.35, 0.36], [0.8, 0.45], [1.1, 0.7], [1.25, 0.98], [1.12, 1.12], [0.98, 1.02], [1.02, 0.85], [1.0, 0.1], [0.7, -0.05]]
    const sh = new THREE.Shape(); sh.moveTo(...prof[0]); sh.splineThru(prof.slice(1).map(([z, y]) => new THREE.Vector2(z, y))); sh.closePath()
    LAC.add(new THREE.ExtrudeGeometry(sh, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 4, curveSegments: 40 }).translate(0, 0, -0.45).rotateY(-Math.PI / 2), 0xffffff)
    // the side panels: a top edge sweeping from the high back down past the seat and up into the dash
    const top = [[-1.22, 1.0], [-1.05, 0.98], [-0.75, 0.8], [-0.3, 0.66], [0.25, 0.64], [0.7, 0.72], [1.0, 0.95], [1.18, 1.1]]
    const ps = new THREE.Shape(); ps.moveTo(-1.18, 0.0); ps.lineTo(-1.22, 0.5); ps.splineThru(top.map(([z, y]) => new THREE.Vector2(z, y))); ps.lineTo(1.12, 0.3); ps.quadraticCurveTo(1.05, 0.02, 0.8, 0.0); ps.closePath()
    for (const sd of [-1, 1]) {
      LAC.add(new THREE.ExtrudeGeometry(ps, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 30 }).rotateY(-Math.PI / 2).translate(sd * 0.5 + (sd > 0 ? 0.05 : 0), 0, 0), 0xffffff)
      // gold rope along the top edge, and along the bottom
      GOLD.add(tube(top.map(([z, y]) => [sd * 0.535, y + 0.012, z]), 0.024, 0.024, { k: 60, n: 8 }), 0xffffff)
      GOLD.add(tube([[sd * 0.54, 0.03, -1.16], [sd * 0.54, 0.02, 0], [sd * 0.54, 0.03, 0.85]], 0.016, 0.016, { k: 12, n: 6 }), 0xffffff)
      // filigree: three C-scrolls and a pair of leaves on each panel
      for (const [cz, cy, s, fl] of [[-0.75, 0.48, 0.13, 1], [0.0, 0.36, 0.16, -1], [0.72, 0.42, 0.13, 1]]) {
        const pts = []; for (let i = 0; i <= 26; i++) { const th = (i / 26) * Math.PI * 2.6, r = s * Math.exp(-0.32 * th); pts.push([sd * 0.565, cy + r * Math.sin(th), cz + fl * r * Math.cos(th)]) }
        GOLD.add(tube(pts, 0.014, 0.006, { k: 40, n: 6 }), 0xffffff)
        GOLD.add(tube([[sd * 0.565, cy - s * 0.2, cz - fl * s * 1.05], [sd * 0.565, cy - s * 0.55, cz - fl * s * 1.6], [sd * 0.565, cy - s * 0.35, cz - fl * s * 2.3]], 0.01, 0.004, { k: 12, n: 5 }), 0xffffff)
      }
      // the swan-neck scroll rising off the dash
      { const pts = [[sd * 0.4, 1.08, 1.12], [sd * 0.4, 1.22, 1.22]]; for (let i = 0; i <= 22; i++) { const th = (i / 22) * Math.PI * 2.2, r = 0.2 * Math.exp(-0.3 * th); pts.push([sd * 0.4, 1.1 + r * Math.cos(th), 1.38 + r * Math.sin(th)]) } GOLD.add(tube(pts, 0.035, 0.012, { k: 50, n: 8 }), 0xffffff) }
      // runners: curled over at the front into a spiral, tucked up at the back; S-braces to the body; a gold ball at each brace
      const rp = [[sd * 0.5, 0.02, -1.5], [sd * 0.5, -0.17, -1.52], [sd * 0.5, -0.27, -1.35], [sd * 0.5, -0.29, 0], [sd * 0.5, -0.27, 1.2], [sd * 0.5, -0.15, 1.55], [sd * 0.5, 0.15, 1.75], [sd * 0.5, 0.45, 1.72], [sd * 0.5, 0.6, 1.55], [sd * 0.5, 0.55, 1.4], [sd * 0.5, 0.45, 1.42], [sd * 0.5, 0.44, 1.52], [sd * 0.5, 0.5, 1.55]]
      GOLD.add(tube(rp, 0.036, 0.02, { k: 90, n: 8 }), 0xffffff)
      for (const z of [-1.0, -0.2, 0.6]) { GOLD.add(tube([[sd * 0.5, -0.27, z], [sd * 0.5, -0.2, z + 0.1], [sd * 0.5, -0.08, z - 0.02], [sd * 0.49, 0.0, z + 0.06]], 0.02, 0.018, { k: 12, n: 6 }), 0xffffff); GOLD.add(ell(0.03, 0.03, 0.03, 8), 0xffffff, M(sd * 0.5, -0.13, z + 0.04)) }
      // the lantern bracket
      GOLD.add(tube([[sd * 0.55, 0.62, 0.85], [sd * 0.62, 0.66, 0.85], [sd * 0.64, 0.72, 0.85]], 0.012, 0.012, { k: 8, n: 5 }), 0xffffff)
    }
    // cross bars between the runners
    for (const z of [-1.0, 0.6]) GOLD.add(new THREE.CylinderGeometry(0.014, 0.014, 1.0, 6).rotateZ(Math.PI / 2), 0xffffff, M(0, -0.22, z + 0.08))
    // the seat, the backrest (buttoned: dimples of a darker velvet), the footboard, a tartan rug
    const velvet = (c, x, y, z) => c.setRGB(0.2, 0.06, 0.07).multiplyScalar(0.85 + 0.3 * vn2(x * 30, z * 30 + y * 20))
    SOFT.add(rbox(0.96, 0.16, 0.7, 0.22), velvet, M(0, 0.47, -0.42))
    SOFT.add(rbox(0.94, 0.5, 0.16, 0.22), velvet, M(0, 0.78, -0.92, -0.2))
    for (let i = -2; i <= 2; i++) for (const y of [0.66, 0.86]) SOFT.add(ell(0.018, 0.018, 0.01, 6), 0xc89a40, M(i * 0.17, y, -0.83 + (y - 0.66) * -0.2))
    SOFT.add(new THREE.BoxGeometry(0.9, 0.04, 0.5), 0x2a1a12, M(0, 0.4, 0.6))
    { const g = new THREE.BoxGeometry(0.9, 0.025, 0.75, 16, 1, 16), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), u = (z + 0.375) / 0.75; p.setXYZ(i, x * (1 + 0.06 * u), p.getY(i) + 0.72 - 0.45 * smooth((u - 0.45) / 0.55) - 0.04 * Math.cos(x * 9) * u, z * 0.9 + 0.05) } g.computeVertexNormals()
      SOFT.add(g, (c, x, y, z) => { const a = Math.abs(Math.sin(x * 14)) > 0.8 ? 1 : 0, b = Math.abs(Math.sin(z * 14 + 0.4)) > 0.8 ? 1 : 0; c.setRGB(0.42, 0.06, 0.06).lerp(CC(0.06, 0.2, 0.1), 0.5 * (a + b)).lerp(CC(0.8, 0.7, 0.4), a * b * 0.6) }) }
    // a strap of bells across the dash
    GL.add(tube([[-0.42, 0.95, 1.16], [0, 0.88, 1.24], [0.42, 0.95, 1.16]], 0.018, 0.018, { k: 16, n: 6, flat: 0.4 }), 0x6a1010)
    const bellG = new THREE.LatheGeometry([[0, -0.05], [0.04, -0.045], [0.035, -0.02], [0.022, 0.02], [0.012, 0.035], [0, 0.04]].map(([x, y]) => new THREE.Vector2(x, y)), 12)
    for (let i = -2; i <= 2; i++) GOLD.add(bellG, 0xffffff, M(i * 0.17, 0.86 - 0.04 * (1 - Math.abs(i) / 2), 1.22))
    addTo(sleigh, LAC.geo(), lacM), addTo(sleigh, GOLD.geo(), goldM), addTo(sleigh, SOFT.geo(), furM), addTo(sleigh, GL.geo(), glossM)
  }
  // lanterns on the front corners: a hexagonal brass cage round a flame, a pointed roof with a finial and a carrying ring
  const lanterns = [-0.64, 0.64].map(x => {
    const g = new THREE.Group(); g.position.set(x, 0.95, 0.85), sleigh.add(g)
    const F = PB0()
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; F.add(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 4), 0xffffff, M(Math.cos(a) * 0.075, 0, Math.sin(a) * 0.075)) }
    F.add(new THREE.CylinderGeometry(0.095, 0.085, 0.03, 6), 0xffffff, M(0, -0.12, 0)), F.add(new THREE.CylinderGeometry(0.06, 0.04, 0.04, 6), 0xffffff, M(0, -0.15, 0))
    F.add(new THREE.ConeGeometry(0.1, 0.1, 6), 0xffffff, M(0, 0.16, 0)), F.add(new THREE.CylinderGeometry(0.098, 0.098, 0.02, 6), 0xffffff, M(0, 0.115, 0))
    F.add(ell(0.018, 0.018, 0.018, 8), 0xffffff, M(0, 0.225, 0)), F.add(new THREE.TorusGeometry(0.03, 0.006, 5, 12), 0xffffff, M(0, 0.26, 0))
    F.add(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 5), 0xffffff, M(0, -0.32, 0))
    addTo(g, F.geo(), goldM)
    addTo(g, new THREE.CylinderGeometry(0.068, 0.068, 0.2, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb050).multiplyScalar(1.4), transparent: true, opacity: 0.85 }))
    addTo(g, ell(0.022, 0.045, 0.022, 8).translate(0, -0.03, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc060).multiplyScalar(4) }))
    g.add(halo(0xffb060, 1.4, 0.9))
    return g
  })
  // the sack: a sagging, creased burlap bag tied at the neck, presents in ribbons and bows spilling from the top
  const sack = new THREE.Group(); sack.position.set(0, 0.95, -0.78), sleigh.add(sack)
  {
    const S = PB0(), sg = new THREE.SphereGeometry(1, 28, 20), p = sg.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), crease = 0.05 * Math.sin(a * 7 + y * 3) * (1 - Math.abs(y)); p.setXYZ(i, x * (0.44 + crease) * (1 - 0.3 * Math.max(0, y)) * (1 + 0.08 * Math.max(0, -y)), y * 0.48, z * (0.41 + crease) * (1 - 0.3 * Math.max(0, y))) }
    sg.computeVertexNormals(), lumpy(sg, 0.012, 14)
    S.add(sg, (c, x, y, z) => c.setRGB(0.4, 0.27, 0.16).multiplyScalar(0.8 + 0.35 * vn2(x * 40 + z * 13, y * 40)))
    S.add(lumpy(tube([[0, 0.32, 0], [0, 0.42, 0.0], [0.02, 0.5, 0.03]], 0.17, 0.12, { n: 14 }), 0.02, 20), (c, x, y, z) => c.setRGB(0.42, 0.29, 0.17).multiplyScalar(0.8 + 0.3 * vn2(x * 40, y * 40)))
    S.add(new THREE.TorusGeometry(0.15, 0.018, 6, 18).rotateX(Math.PI / 2), 0x8a6a3a, M(0, 0.38, 0))
    seed(9)
    for (let i = 0; i < 7; i++) {
      const w = rr(0.14, 0.26), h = rr(0.12, 0.24), d = rr(0.12, 0.22), m = M(rr(-0.16, 0.16), 0.52 + rr(0.08), rr(-0.12, 0.12), rr(-0.5, 0.5), rr(TAU), rr(-0.5, 0.5))
      const col = [0xc02028, 0x206030, 0xd0b040, 0x3050a0, 0xe0e0e8, 0x8030a0, 0x20a0a0][i], rib = i % 2 ? 0xd0a030 : 0xe8e8f0
      S.add(rbox(w, h, d, 0.12, 10), col, m), S.add(new THREE.BoxGeometry(w * 1.02, h * 1.02, 0.03), rib, m), S.add(new THREE.BoxGeometry(0.03, h * 1.02, d * 1.02), rib, m)
      for (const sd of [-1, 1]) S.add(new THREE.TorusGeometry(0.035, 0.01, 5, 12), rib, m.clone().multiply(M(sd * 0.03, h / 2 + 0.02, 0, 0, Math.PI / 2, sd * 0.6)))
    }
    addTo(sack, S.geo(), vcM)
  }

  // ---- Santa: a red coat over a round belly, white fur at the hem, cuffs, collar and down the front, a wide black belt and
  //      a gold buckle; a full curly beard, a curled moustache, rosy cheeks, half-moon glasses, eyebrows; the long hat
  //      flopping back with its pompom; mittens on the reins; boots on the footboard. He leans with the sleigh's lateral g
  const santa = new THREE.Group(); santa.position.set(0, 0.5, -0.25), sleigh.add(santa)
  const hands = []
  {
    const S = PB0(), G2 = PB0()
    const red = (c, x, y, z, nx, ny) => c.setRGB(0.6, 0.04, 0.07).multiplyScalar(0.78 + 0.3 * vn2(x * 12 + z * 7, y * 16) + 0.12 * ny)
    const fur = (c, x, y, z) => c.setRGB(0.92, 0.9, 0.86).multiplyScalar(0.82 + 0.22 * vn2(x * 40 + z * 23, y * 40))
    const skin = (c, x, y, z) => c.setRGB(0.86, 0.6, 0.5).lerp(CC(0.9, 0.45, 0.42), 0.2 * vn2(x * 30, y * 30))
    // the coat: rings up the body, the belly well forward
    const ys = [0.0, 0.08, 0.2, 0.34, 0.48, 0.6, 0.7, 0.77, 0.81], rxz = [[0.3, 0.27], [0.34, 0.31], [0.38, 0.36], [0.385, 0.37], [0.36, 0.3], [0.33, 0.25], [0.29, 0.2], [0.18, 0.14], [0.08, 0.08]], zc = [0, 0.02, 0.05, 0.06, 0.04, 0.01, -0.01, 0, 0]
    S.add(loft(ys.map((y, i) => V(0, y, zc[i])), rxz, { n: 28, up: V(0, 0, 1) }), red)
    const onCoat = (y, a, out = 0) => { const i = Math.max(0, ys.findIndex(v => v >= y) - 1), u = (y - ys[i]) / (ys[i + 1] - ys[i] || 1), rx = lerp(rxz[i][0], rxz[i + 1][0], u), rz = lerp(rxz[i][1], rxz[i + 1][1], u), z0 = lerp(zc[i], zc[i + 1], u); return V(Math.sin(a) * (rx + out), y, z0 + Math.cos(a) * (rz + out)) }
    // fur: the hem, the front edge, the collar
    for (let k = 0; k < 40; k++) { const a = (k / 40) * TAU, P = onCoat(0.06, a, 0.01); S.add(lumpy(ell(0.055, 0.05, 0.05, 8), 0.012, 30), fur, M(P.x, P.y, P.z)) }
    for (let y = 0.1; y < 0.72; y += 0.045) { const P = onCoat(y, 0, 0.005); S.add(lumpy(ell(0.04, 0.035, 0.03, 8), 0.01, 30), fur, M(P.x, P.y, P.z)) }
    for (let k = 0; k < 22; k++) { const a = (k / 22) * TAU, P = onCoat(0.76, a, 0.02); S.add(lumpy(ell(0.05, 0.045, 0.045, 8), 0.01, 30), fur, M(P.x, P.y, P.z)) }
    // the belt and the buckle
    { const P = []; for (let k = 0; k <= 40; k++) P.push(onCoat(0.34, (k / 40) * TAU, 0.012)); G2.add(loft(P, P.map(() => [0.012, 0.045]), { n: 6, cap: false }), 0x101010) }
    { const P = onCoat(0.34, 0, 0.03); for (const [w, h, x, y] of [[0.16, 0.025, 0, 0.055], [0.16, 0.025, 0, -0.055], [0.025, 0.13, 0.07, 0], [0.025, 0.13, -0.07, 0]]) G2.add(new THREE.BoxGeometry(w, h, 0.02), 0xd8a840, M(P.x + x, P.y + y, P.z)) }
    // head, face, beard
    S.add(ell(0.125, 0.13, 0.125, 18), skin, M(0, 0.94, 0.03))
    for (const sd of [-1, 1]) { S.add(ell(0.045, 0.04, 0.03, 10), (c) => c.setRGB(0.92, 0.45, 0.42), M(sd * 0.062, 0.915, 0.125)); G2.add(ell(0.02, 0.016, 0.01, 8), 0xf0f0f0, M(sd * 0.042, 0.96, 0.145)); G2.add(ell(0.011, 0.011, 0.008, 6), 0x101010, M(sd * 0.042, 0.96, 0.152)); S.add(lumpy(ell(0.04, 0.015, 0.018, 8), 0.004, 50), fur, M(sd * 0.045, 0.993, 0.14, 0, 0, sd * -0.2)) }
    S.add(ell(0.034, 0.03, 0.034, 10), (c) => c.setRGB(0.9, 0.5, 0.45), M(0, 0.925, 0.16))
    for (const sd of [-1, 1]) { G2.add(new THREE.TorusGeometry(0.03, 0.004, 5, 16), 0xd8b050, M(sd * 0.042, 0.958, 0.165)); G2.add(new THREE.CylinderGeometry(0.003, 0.003, 0.1, 4).rotateX(Math.PI / 2), 0xd8b050, M(sd * 0.075, 0.962, 0.115)) }
    G2.add(new THREE.CylinderGeometry(0.003, 0.003, 0.025, 4).rotateZ(Math.PI / 2), 0xd8b050, M(0, 0.962, 0.168))
    for (const sd of [-1, 1]) S.add(tube([[sd * 0.005, 0.9, 0.158], [sd * 0.05, 0.89, 0.15], [sd * 0.1, 0.885, 0.12], [sd * 0.13, 0.905, 0.08]], 0.026, 0.007, { k: 14, n: 8 }), fur)
    seed(4)
    for (let r = 0; r < 7; r++) { const v = r / 6, w = 0.125 * (1 - 0.55 * v), y = 0.88 - 0.25 * v, z = 0.07 + 0.13 * v + 0.03 * Math.sin(v * 3); const nC = Math.max(2, Math.round(6 - v * 3)); for (let c = 0; c < nC; c++) { const u = nC > 1 ? c / (nC - 1) * 2 - 1 : 0, rad = 0.055 * (1 - 0.4 * v); S.add(lumpy(ell(rad, rad * 1.15, rad * 0.8, 10), 0.012, 35), fur, M(u * w, y - Math.abs(u) * 0.02 * (1 - v) + rr(-0.01, 0.01), z - Math.abs(u) * 0.05 * (1 - v))) } }
    for (let k = 0; k < 9; k++) { const a = Math.PI * 0.55 + (k / 8) * Math.PI * 0.9; S.add(lumpy(ell(0.045, 0.05, 0.04, 8), 0.01, 35), fur, M(Math.sin(a) * 0.12, 0.93 + rr(-0.02, 0.02), 0.03 + Math.cos(a) * 0.12)) }
    // the hat: a long red stocking bent back over his head, a fur brim, the pompom
    { const hp = cpath([[0, 0.99, 0.01], [0, 1.08, -0.01], [0.02, 1.18, -0.06], [0.06, 1.25, -0.15], [0.1, 1.25, -0.25], [0.13, 1.17, -0.31]], 20), hr = [0.135, 0.128, 0.115, 0.095, 0.07, 0.045, 0.02]; S.add(loft(hp, hp.map((_, i) => { const u = i / (hp.length - 1), r = lerp(0.135, 0.018, Math.pow(u, 0.85)); return [r, r] }), { n: 18 }), red) }
    S.add(lumpy(new THREE.TorusGeometry(0.13, 0.042, 10, 28), 0.012, 30), fur, M(0, 1.0, 0.01, Math.PI / 2 - 0.12))
    S.add(lumpy(ell(0.055, 0.055, 0.055, 12), 0.014, 30), fur, M(0.135, 1.15, -0.32))
    // legs forward to the footboard, boots with fur tops
    for (const x of [-0.13, 0.13]) {
      S.add(loft([V(x, 0.12, 0.0), V(x, 0.11, 0.2), V(x * 1.05, 0.1, 0.4)], [[0.1, 0.1], [0.095, 0.09], [0.085, 0.085]], { n: 12 }), red)
      S.add(loft([V(x * 1.05, 0.1, 0.4), V(x * 1.05, -0.05, 0.47), V(x * 1.05, -0.12, 0.5)], [[0.08, 0.08], [0.072, 0.072], [0.07, 0.07]], { n: 12 }), red)
      G2.add(loft([V(x * 1.05, -0.1, 0.5), V(x * 1.05, -0.24, 0.52), V(x * 1.05, -0.33, 0.53)], [[0.078, 0.078], [0.072, 0.075], [0.07, 0.075]], { n: 12 }), 0x0c0c0c)
      G2.add(rbox(0.13, 0.09, 0.26, 0.3, 12), 0x0c0c0c, M(x * 1.05, -0.36, 0.6)); G2.add(new THREE.BoxGeometry(0.13, 0.025, 0.27), 0x2a1a10, M(x * 1.05, -0.405, 0.6))
      S.add(lumpy(new THREE.TorusGeometry(0.08, 0.03, 8, 18), 0.01, 30), fur, M(x * 1.05, -0.1, 0.5, Math.PI / 2 - 0.2))
    }
    addTo(santa, S.geo(), furM), addTo(santa, G2.geo(), glossM)
    // arms out to the reins: upper arm, a bent elbow, forearm, fur cuff, a mitten with its thumb
    for (const sd of [-1, 1]) {
      const A = PB0(), A2 = PB0()
      A.add(loft(cpath([[0, 0.05, 0], [0, -0.14, 0.01], [0, -0.28, 0.03], [0, -0.4, 0.01], [0, -0.48, -0.02]], 10), [0.085, 0.08, 0.075, 0.075, 0.072, 0.07, 0.068, 0.066, 0.065, 0.064, 0.063].map(r => [r, r * 1.05]), { n: 12, up: V(0, 0, 1) }), red)
      A.add(lumpy(new THREE.TorusGeometry(0.07, 0.032, 8, 16), 0.01, 30), fur, M(0, -0.48, -0.02, Math.PI / 2))
      A2.add(rbox(0.1, 0.13, 0.08, 0.35, 12), 0x14301c, M(0, -0.57, -0.01)), A2.add(ell(0.025, 0.045, 0.025, 8), 0x14301c, M(sd * -0.045, -0.54, 0.03, 0.3, 0, sd * 0.4))
      const arm = new THREE.Group(); arm.position.set(sd * 0.33, 0.68, 0.05), arm.rotation.set(-1.15, 0, sd * 0.25), santa.add(arm)
      addTo(arm, A.geo(), furM), addTo(arm, A2.geo(), glossM)
      const hd = new THREE.Object3D(); hd.position.set(0, -0.6, 0), arm.add(hd), hands.push(hd)
    }
  }
  sleigh.traverse(o => o.isMesh && (o.frustumCulled = false))

  // ---- the reindeer: a sculpted body (rings fitted to a barrel chest, high withers, a sloping rump), its coat dark on the
  //      back, warm on the flanks, pale beneath, a white rump and a cream mane hanging under the neck; a head with a long
  //      muzzle, eyes, ears; branching antlers with a brow shovel; a short tail. Legs in three segments (upper leg, cannon,
  //      pastern and a split hoof with dewclaws) on hip, knee and fetlock joints, posed every frame by a gallop (each hoof
  //      planted on the ice while it is down) or, in the air, the flying stretch. A red harness with collar, saddle pad,
  //      girth and bells. Rudolph's nose glows
  const deerM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), {}, 'deer')
  const C_BACK = CC(0.06, 0.034, 0.018), C_SIDE = CC(0.17, 0.1, 0.055), C_PALE = CC(0.42, 0.35, 0.26), C_CREAM = CC(0.6, 0.54, 0.43), C_LEG = CC(0.08, 0.05, 0.03), C_HOOF = CC(0.02, 0.016, 0.014)
  const coat = (c, x, y, z, nx, ny, nz) => {
    const n = vn2(x * 22 + z * 9, y * 22 - z * 13), back = smooth((ny - 0.25) / 0.6), belly = smooth((-ny - 0.15) / 0.5)
    c.copy(C_SIDE).lerp(C_BACK, back * 0.85).lerp(C_PALE, belly)
    c.lerp(C_CREAM, smooth((-z - 0.66) / 0.14) * smooth((1.32 - y) / 0.2) * (1 - back * 0.7))   // the rump patch
    c.lerp(C_PALE, smooth((z - 0.45) / 0.15) * smooth((1.2 - y) / 0.15) * 0.7)                 // the chest
    c.multiplyScalar(0.82 + 0.3 * n)
  }
  const neckCoat = (c, x, y, z, nx, ny, nz) => { coat(c, x, y, z, nx, ny, nz); c.lerp(C_CREAM, smooth((nz - 0.2) / 0.5) * smooth((1.75 - y) / 0.3)) }
  const faceCoat = (c, x, y, z, nx, ny, nz) => { const n = vn2(x * 30 + z * 9, y * 30); c.copy(C_SIDE).lerp(C_BACK, smooth((z - 0.95) / 0.12) * 0.7).lerp(C_PALE, smooth((-ny - 0.3) / 0.4) * 0.6).lerp(C_CREAM, smooth((Math.abs(x) - 0.06) / 0.03) * smooth((1.0 - z) / 0.08) * 0.4); c.multiplyScalar(0.82 + 0.3 * n) }
  const legCoat = (c, x, y, z, nx, ny, nz) => c.copy(C_LEG).multiplyScalar(0.8 + 0.3 * vn2(x * 30 + z * 20, y * 30))
  const antlerC = (c, x, y, z) => c.setRGB(0.36, 0.29, 0.21).lerp(CC(0.72, 0.64, 0.52), smooth((y - 2.2) / 0.5)).multiplyScalar(0.85 + 0.25 * vn2(x * 40, y * 40 + z * 20))
  // geometry shared by every reindeer (built once)
  const DEER = (() => {
    const B = PB0(), H = PB0(), EY = PB0()
    // the body
    const NB = 28, path = [], rad = []
    for (let i = 0; i < NB; i++) {
      const u = i / (NB - 1), z = lerp(-0.92, 0.7, u), e = Math.pow(Math.sin(Math.PI * clamp(u, 0.02, 0.98)), u < 0.5 ? 0.3 : 0.42)
      const w = 0.2 + 0.07 * Math.exp(-(((u - 0.2) / 0.12) ** 2)) + 0.08 * Math.exp(-(((u - 0.52) / 0.18) ** 2)) + 0.03 * Math.exp(-(((u - 0.82) / 0.09) ** 2))
      const h = 0.25 + 0.07 * Math.exp(-(((u - 0.52) / 0.2) ** 2)) + 0.05 * Math.exp(-(((u - 0.8) / 0.1) ** 2))
      path.push(V(0, 1.13 + 0.05 * Math.exp(-(((u - 0.82) / 0.12) ** 2)) - 0.02 * Math.exp(-(((u - 0.1) / 0.1) ** 2)), z)), rad.push([Math.max(0.03, w * e), Math.max(0.03, h * e)])
    }
    B.add(lumpy(loft(path, rad, { n: 22 }), 0.006, 14), coat)
    // the neck, and the mane hanging under it
    const np = cpath([[0, 1.18, 0.46], [0, 1.4, 0.62], [0, 1.6, 0.76], [0, 1.76, 0.86]], 10)
    H.add(lumpy(loft(np, np.map((_, i) => { const u = i / (np.length - 1); return [lerp(0.19, 0.085, u), lerp(0.23, 0.1, u)] }), { n: 16 }), 0.006, 14), neckCoat)
    // the shaggy throat: a ridge of pale hair under the neck
    { const mp = cpath([[0, 1.16, 0.6], [0, 1.36, 0.74], [0, 1.56, 0.86], [0, 1.7, 0.9]], 10); H.add(lumpy(loft(mp, mp.map((_, i) => { const u = i / (mp.length - 1); return [lerp(0.11, 0.06, u), lerp(0.1, 0.05, u) * (0.6 + 0.8 * Math.sin(Math.PI * u))] }), { n: 12 }), 0.014, 22), neckCoat) }
    // the head: skull to muzzle
    const hp = cpath([[0, 1.84, 0.79], [0, 1.835, 0.88], [0, 1.8, 0.98], [0, 1.765, 1.08], [0, 1.75, 1.15]], 12), hr = [[0.1, 0.11], [0.098, 0.105], [0.08, 0.085], [0.062, 0.066], [0.05, 0.05]]
    H.add(loft(hp, hp.map((_, i) => { const f = (i / (hp.length - 1)) * 4, a = Math.floor(Math.min(3, f)), w = f - a; return [lerp(hr[a][0], hr[a + 1][0], w), lerp(hr[a][1], hr[a + 1][1], w)] }), { n: 16 }), faceCoat)
    H.add(ell(0.06, 0.055, 0.05, 12), faceCoat, M(0, 1.735, 1.1))   // the lips and chin
    for (const sd of [-1, 1]) {
      EY.add(ell(0.023, 0.02, 0.02, 10), 0x0a0605, M(sd * 0.075, 1.84, 0.93))
      H.add(ell(0.03, 0.012, 0.028, 8), C_BACK.getHex(), M(sd * 0.072, 1.857, 0.93))
      H.add(ell(0.038, 0.1, 0.02, 10).translate(0, 0.08, 0), (c, x, y, z, nx) => c.copy(Math.abs(nx) > 0.5 && nx * sd < 0 ? C_PALE : C_SIDE), M(sd * 0.085, 1.88, 0.82, -0.3, 0, sd * -1.15))
      EY.add(ell(0.012, 0.009, 0.008, 6), 0x050505, M(sd * 0.022, 1.765, 1.165))   // nostrils
    }
    // the tail
    H.add(lumpy(ell(0.045, 0.08, 0.035, 8), 0.01, 30), (c, x, y, z, nx, ny, nz) => c.copy(C_PALE).lerp(C_SIDE, smooth((ny - 0.2) / 0.5) * 0.8), M(0, 1.27, -0.92, -0.7))
    // the harness: a padded collar with studs, the saddle pad, the girth, the breast strap
    const HR = PB0(), red = 0x8a1820
    HR.add(new THREE.TorusGeometry(0.22, 0.05, 10, 26), red, M(0, 1.33, 0.53, 0.82))
    for (let k = 0; k < 14; k++) { const a = (k / 14) * TAU; HR.add(ell(0.014, 0.014, 0.014, 6), 0xd8a840, M(0, 1.33, 0.53, 0.82).multiply(M(Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0.045))) }
    const TH = 1.15, arc = (r1, r2, z) => Array.from({ length: 19 }, (_, i) => { const a = Math.PI - TH + (i / 18) * 2 * TH; return V(r1 * Math.sin(a), 1.135 - r2 * Math.cos(a), z) })
    HR.add(new THREE.CylinderGeometry(1, 1, 0.3, 24, 1, true, Math.PI - TH, 2 * TH).rotateX(Math.PI / 2).scale(0.29, 0.33, 1).translate(0, 1.135, 0.07), (c, x, y, z) => c.set(red).multiplyScalar(0.85 + 0.25 * vn2(x * 30, z * 30)))
    for (const z of [-0.08, 0.22]) HR.add(loft(arc(0.295, 0.335, z), arc(0, 0, 0).map(() => [0.012, 0.012]), { n: 6, up: V(0, 0, 1) }), 0xc89a40)
    HR.add(new THREE.TorusGeometry(0.03, 0.007, 6, 14), 0xc89a40, M(0, 1.49, 0.07)), HR.add(ell(0.035, 0.015, 0.05, 8), 0xc89a40, M(0, 1.468, 0.07))
    { const P = []; for (let k = 0; k <= 30; k++) { const a = (k / 30) * TAU; P.push(V(Math.cos(a) * 0.315, 1.13 + Math.sin(a) * 0.36, 0.1)) } HR.add(loft(P, P.map(() => [0.012, 0.035]), { n: 6, cap: false, up: V(0, 0, 1) }), red) }
    { const P = []; for (let k = 0; k <= 16; k++) { const a = Math.PI * (0.15 + 0.7 * (k / 16)); P.push(V(Math.cos(a) * 0.27, 1.12 + Math.sin(a) * 0.06 - 0.02, 0.56 + Math.sin(a) * 0.08)) } HR.add(loft(P, P.map(() => [0.012, 0.03]), { n: 6, cap: false }), red) }
    // the antlers (Rudolph's are a size smaller): a main beam sweeping back, up and forward to a palm of points; a brow shovel (on the left), a bez tine
    const AN = PB0(), antler = (sd, s) => {
      const X = (p) => [sd * p[0] * s, 1.9 + (p[1] - 1.9) * s, 0.84 + (p[2] - 0.84) * s]
      AN.add(tube([[0.05, 1.9, 0.84], [0.12, 2.02, 0.78], [0.2, 2.17, 0.7], [0.26, 2.33, 0.69], [0.28, 2.48, 0.76], [0.25, 2.6, 0.86], [0.2, 2.67, 0.96]].map(X), 0.032, 0.012, { k: 24, n: 8 }), antlerC)
      AN.add(tube([[0.07, 1.95, 0.85], [0.08, 2.0, 0.95], [0.06, 1.99, 1.04]].map(X), 0.017, 0.008, { k: 10, n: 6 }), antlerC)
      if (sd < 0) AN.add(ell(0.012, 0.05, 0.045, 8), antlerC, M(...X([0.055, 2.0, 1.05]), 0.3))
      for (const t of [[[0.13, 2.04, 0.78], [0.17, 2.12, 0.88], [0.18, 2.17, 0.98]], [[0.26, 2.37, 0.69], [0.3, 2.45, 0.61], [0.32, 2.51, 0.56]], [[0.25, 2.6, 0.86], [0.31, 2.71, 0.88], [0.33, 2.76, 0.86]], [[0.27, 2.52, 0.79], [0.34, 2.62, 0.77], [0.37, 2.66, 0.74]], [[0.2, 2.67, 0.96], [0.22, 2.75, 1.02], [0.21, 2.79, 1.06]]]) AN.add(tube(t.map(X), 0.013, 0.005, { k: 8, n: 6 }), antlerC)
    }
    for (const sd of [-1, 1]) antler(sd, 1)
    return { body: B.geo(), head: H.geo(), eyes: EY.geo(), harness: HR.geo(), antlers: AN.geo() }
  })()
  // legs: [x, y, z] of the hip or shoulder; segment lengths
  const LEGS = [[-0.14, 1.06, 0.42, 1], [0.14, 1.06, 0.42, 1], [-0.14, 1.1, -0.58, 0], [0.14, 1.1, -0.58, 0]]
  const LL = { 1: [0.5, 0.42, 0.17], 0: [0.55, 0.45, 0.17] }
  const legGeo = (front) => {
    const [L1, L2] = LL[front], U = PB0(), Lo = PB0(), Ft = PB0()
    const ur = front ? [[0.08, 0.11], [0.075, 0.1], [0.062, 0.08], [0.05, 0.062], [0.042, 0.052], [0.046, 0.056]] : [[0.11, 0.19], [0.1, 0.16], [0.08, 0.12], [0.06, 0.08], [0.045, 0.058], [0.05, 0.065]]
    U.add(loft(ur.map((_, i) => V(0, 0.08 - (i / (ur.length - 1)) * (L1 + 0.08), front ? 0 : 0.02 * Math.sin((i / 5) * Math.PI))), ur, { n: 12, up: V(0, 0, 1) }), coat)
    Lo.add(loft([0, 0.15, 0.5, 0.85, 1].map(u => V(0, -u * L2, 0)), [[0.042, 0.048], [0.034, 0.04], [0.03, 0.035], [0.032, 0.038], [0.036, 0.042]], { n: 10, up: V(0, 0, 1) }), legCoat)
    // pastern with a pale sock, the two toes of the hoof, dewclaws behind
    Ft.add(loft([V(0, 0.01, 0), V(0, -0.05, 0.01), V(0, -0.1, 0.03)], [[0.036, 0.04], [0.033, 0.038], [0.034, 0.04]], { n: 10, up: V(0, 0, 1) }), (c, x, y) => c.copy(C_CREAM).lerp(C_LEG, smooth((y + 0.02) / 0.03)))
    for (const s of [-1, 1]) { Ft.add(ell(0.032, 0.045, 0.06, 10), C_HOOF.getHex(), M(s * 0.03, -0.13, 0.045, 0.25)); Ft.add(new THREE.ConeGeometry(0.012, 0.04, 5), C_HOOF.getHex(), M(s * 0.03, -0.06, -0.035, -2.6)) }
    return { up: U.geo(), lo: Lo.geo(), ft: Ft.geo() }
  }
  const LEGG = { 1: legGeo(1), 0: legGeo(0) }
  const eyeM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.2 }), {}, 'eye')
  const harnM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15 }), {}, 'harn')
  const NECK = V(0, 1.22, 0.5)
  const makeDeer = (rudolph = false) => {
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body)
    addTo(body, DEER.body, deerM), addTo(body, DEER.harness, harnM)
    // the neck and head turn on a pivot at the shoulders
    const neck = new THREE.Group(); neck.position.copy(NECK), body.add(neck)
    const inNeck = geo => geo.clone().translate(-NECK.x, -NECK.y, -NECK.z)
    addTo(neck, DEER.headN || (DEER.headN = inNeck(DEER.head)), deerM), addTo(neck, DEER.eyesN || (DEER.eyesN = inNeck(DEER.eyes)), eyeM)
    const ant = addTo(neck, DEER.antN || (DEER.antN = inNeck(DEER.antlers)), deerM)
    if (rudolph) ant.scale.setScalar(0.82), ant.position.set(0, (1.9 - NECK.y) * 0.18, (0.84 - NECK.z) * 0.18)
    const legs = LEGS.map(([x, y, z, front]) => {
      const G = LEGG[front], [L1, L2] = LL[front]
      const hip = new THREE.Group(); hip.position.set(x, y, z), body.add(hip), addTo(hip, G.up, deerM)
      const knee = new THREE.Group(); knee.position.y = -L1, hip.add(knee), addTo(knee, G.lo, deerM)
      const fet = new THREE.Group(); fet.position.y = -L2, knee.add(fet), addTo(fet, G.ft, deerM)
      return { hip, knee, fet, front, x, y, z, L1, L2 }
    })
    const bells = new THREE.Group(); bells.position.set(0, 1.2, 0.68), body.add(bells)
    { const Bb = PB0(), bellG = new THREE.LatheGeometry([[0, -0.05], [0.04, -0.045], [0.035, -0.02], [0.022, 0.02], [0.012, 0.035], [0, 0.04]].map(([x, y]) => new THREE.Vector2(x, y)), 10); for (const x of [-0.11, 0, 0.11]) { Bb.add(bellG, 0xffffff, M(x, -0.09 - (x === 0 ? 0.04 : 0), 0)); Bb.add(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 3), 0xffffff, M(x, -0.02, 0)) } addTo(bells, Bb.geo(), goldM) }
    let nose = null
    if (rudolph) { nose = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.06, 0.03).multiplyScalar(5) })); nose.position.set(0, 1.755 - NECK.y, 1.18 - NECK.z), neck.add(nose); const h2 = halo(0xff3018, 0.55, 1); h2.position.copy(nose.position), neck.add(h2) }
    g.traverse(o => o.isMesh && (o.frustumCulled = false)), scene.add(g)
    return { g, body, neck, legs, bells, nose }
  }
  const deer = []; window.__deer = deer
  for (let k = 0; k < TEAM; k++) for (const sd of k < TEAM - 1 ? [-1, 1] : [0]) deer.push({ k, sd, ...makeDeer(k === TEAM - 1) })
  // the harness, as straps: a gold pole from the sleigh to the wheelers' neck yoke; leather traces from the wheelers'
  // collars back along their flanks to the sleigh; a central line forward between the pairs to Rudolph, each reindeer's
  // tug strap running from its collar back to it; neck straps joining each pair; the reins from Santa's hands
  const harnessM = lit(new THREE.MeshStandardMaterial({ color: 0x7a1818, roughness: 0.55 }), {}, 'harness')
  const hLeather = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), harnessM, 220), hGold = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10), goldM, 8)
  for (const m of [hLeather, hGold]) (m.frustumCulled = false), (m.castShadow = false), scene.add(m)
  // Rudolph's nose glows from afar too
  const noseHalo = halo(0xff2a18, 2.4, 1); noseHalo.material.fog = false, scene.add(noseHalo), halos.push([noseHalo, 2.4])

  // ---- the pines, instanced, in three levels of detail chosen per tree every frame by its distance from the eye:
  //      near, a spruce of drooping branch whorls (each branch a flattened, sagging frond with snow lying along its top);
  //      middle, tiers of ragged cones with snow painted on what faces up; far, four plain tiers
  const PINE = []
  {
    let snowK = 1; const needles = (c, x, y, z, nx, ny) => { const n = vn2(x * 6 + z * 4, y * 5), sn = snowK * smooth((ny - 0.35 + 0.35 * (n - 0.5)) / 0.25) * smooth((y - 1.2) / 0.6) * (snowK < 1 ? smooth((vn2(x * 2.5 + 9, y * 3 + z * 2.5) - 0.3) / 0.3) : 1); c.setRGB(0.025, 0.05, 0.04).lerp(CC(0.05, 0.08, 0.055), n).lerp(CC(0.44, 0.47, 0.55), sn) }
    const bark = (c, x, y, z) => c.setRGB(0.12, 0.08, 0.06).multiplyScalar(0.7 + 0.5 * vn2(y * 8, Math.atan2(z, x) * 3))
    const snowC = (c, x, y, z) => c.setRGB(0.47, 0.5, 0.58).multiplyScalar(0.9 + 0.15 * vn2(x * 10 + z * 7, y * 10))
    const H = 9.8
    // near: ~2.5k triangles
    const P0 = PB0(); seed(77)
    P0.add(loft([V(0, -0.3, 0), V(0, 3, 0), V(0, 7, 0), V(0, H, 0)], [[0.24, 0.24], [0.17, 0.17], [0.09, 0.09], [0.02, 0.02]], { n: 8, up: V(0, 0, 1) }), bark)
    for (let w = 0; w < 16; w++) {
      const y = 1.25 + w * 0.52, u = (y - 1.25) / (H - 1.25), L = 2.4 * Math.pow(1 - u, 0.95) + 0.22, nb = Math.max(4, Math.round(8 - u * 4)), a0 = rr(TAU)
      for (let k = 0; k < nb; k++) {
        const a = a0 + (k / nb) * TAU + rr(-0.25, 0.25), Lk = L * rr(0.85, 1.12), droop = 0.38 + 0.3 * (1 - u) + rr(-0.08, 0.08)
        const fr = new THREE.ConeGeometry(0.3 * Lk, Lk, 6, 2).rotateZ(-Math.PI / 2).translate(Lk / 2, 0, 0).scale(1, 0.34, 1)
        { const q = fr.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i); q.setY(i, q.getY(i) - 0.12 * (x / Lk) ** 2 * Lk) } }
        P0.add(fr.rotateZ(-droop * 0.6).rotateY(a).translate(0, y, 0), needles)
        if (u < 0.92) P0.add(new THREE.SphereGeometry(1, 6, 3, 0, TAU, 0, Math.PI / 2).scale(Lk * 0.42, 0.07 + 0.03 * (1 - u), Lk * 0.17).translate(Lk * 0.42, 0.07, 0).rotateZ(-droop * 0.6).rotateY(a).translate(0, y, 0), snowC)
      }
    }
    P0.add(new THREE.ConeGeometry(0.25, 0.9, 6).translate(0, H + 0.2, 0), needles)
    // middle: ragged tiers
    snowK = 0.75; const P1 = PB0(); seed(78)
    P1.add(new THREE.CylinderGeometry(0.1, 0.22, 2.4, 6).translate(0, 0.9, 0), bark)
    for (let k = 0; k < 8; k++) {
      const u = k / 7.5, r = 2.6 * Math.pow(1 - u, 0.95) + 0.25, h = 2.2 * (1 - u * 0.45), y = 1.25 + k * 1.05, g = new THREE.ConeGeometry(r, h, 11, 2, true), q = g.attributes.position
      for (let i = 0; i < q.count; i++) { const x = q.getX(i), yy = q.getY(i), z = q.getZ(i); if (yy < -h / 2 + 0.01) { const a = Math.atan2(z, x), j = 0.75 + 0.35 * hash(a * 7 + k); q.setXYZ(i, x * j, yy - 0.35 * (j - 0.6), z * j) } }
      g.computeVertexNormals(), P1.add(g.translate(0, y + h / 2, 0), needles)
    }
    // far: four tiers
    const P2 = PB0()
    P2.add(new THREE.CylinderGeometry(0.12, 0.2, 2, 4).translate(0, 0.8, 0), bark)
    for (let k = 0; k < 4; k++) { const u = k / 3.6, r = 2.6 * (1 - u) + 0.3, h = 3.2 * (1 - u * 0.4); P2.add(new THREE.ConeGeometry(r, h, 7, 1).translate(0, 1.3 + k * 2.1 + h / 2, 0), needles) }
    const treeM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { SPARKLE: 1 }, 'tree')
    PINE.push(P0.geo(), P1.geo(), P2.geo()); PINE.mat = treeM
  }
  const TREES = {}
  {
    // where the sleigh flies low (the approach), keep the trees away
    const low = []; for (let i = 0; i < NF; i += 6) { const a = i * FREC, x = RD[a], y = RD[a + 1], z = RD[a + 2]; if (RD[a + FREC - 1] > 0.05 && y - ground(x, z) < 30) low.push([x, z]) }
    // the view from the crane on the second footbridge up the long sweep stays clear
    const BRV = [], bc = frm(BRSS[1]).P; for (let q = 950; q <= 1005; q += 11) { const c = cen(q); BRV.push([bc.x, bc.z, c.x, c.z]) }
    const pts = []; seed(21)
    for (let j = 0; j <= GH; j += 2) for (let i = 0; i <= GW; i += 2) {
      const q = j * (GW + 1) + i, d = DD[q], s = SS[q]; if (d < 9) continue
      const x = GX0 + i * GS + rr(-2, 2), z = GZ0 + j * GS + rr(-2, 2)
      if (BRV.some(([ax, az, bx, bz]) => { const ux = bx - ax, uz = bz - az, u = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1); return Math.hypot(x - ax - ux * u, z - az - uz * u) < 6 })) continue
      if (STANDS.some(st => s > st.s0 - 6 && s < st.s1 + 6 && d < 16) || (Math.abs(s - START) < 10 && d < 16) || (s > FIN - 6 && d < 20) || BRSS.some(b => Math.abs(s - b) < 8 && d < 14) || Math.hypot(x - TREE.x, z - TREE.z) < 8 || Math.hypot(x - MOONCAM.x, z - MOONCAM.z) < 60 || Math.hypot(x - TOCAM.x, z - TOCAM.z) < 30 || Math.hypot(x - LASTCAM.x, z - LASTCAM.z) < 25) continue
      if (low.some(([lx, lz]) => (lx - x) ** 2 + (lz - z) ** 2 < 400)) continue
      const dens = smooth(fbm2(x * 0.03, z * 0.03) * 2.4 - 0.7) * (d < 30 ? 0.6 : 1) * (1 - smooth((d - 170) / 40))
      if (rr() < dens * 0.85) pts.push([x, ground(x, z) - 0.2, z, rr(TAU), rr(0.7, 1.35)])
    }
    const n = pts.length, mats = new Float32Array(n * 16), pos = new Float32Array(n * 3), m4 = new THREE.Matrix4()
    pts.forEach(([x, y, z, r, k], i) => { const ky = k * rr(0.88, 1.15); m4.copy(M(x, y, z, 0, r, 0, V(k, ky, k))).toArray(mats, i * 16), pos.set([x, y + 4 * k, z], i * 3), colCyl(x, z, y, y + 8 * ky, 0.24 * k), colTree(i, x, z, y + 0.9 * ky, y + 10.4 * ky, 2.55 * k) })
    TREES.base = pts.map(([x, y, z]) => [x, y, z])
    const ims = PINE.slice(0, 3).map((g, l) => { const im = new THREE.InstancedMesh(g, PINE.mat, l === 0 ? 420 : n); im.frustumCulled = false, (im.count = 0), scene.add(im); return im })
    Object.assign(TREES, { n, mats, pos, ims, cnt: [0, 0, 0] })
  }
  // every frame: which level of detail each tree gets (nearest first into the detailed one, up to its 420), skipping
  // those well behind the eye
  const WOB = new Map(), wm0 = new THREE.Matrix4(), wm1 = new THREE.Matrix4(), wax = V()
  const treeLoD = cam => {
    const { n, mats, pos, ims, cnt } = TREES, cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, f = V(0, 0, -1).transformDirection(cam.matrixWorld), A = ims.map(m => m.instanceMatrix.array)
    cnt[0] = cnt[1] = cnt[2] = 0
    for (let i = 0; i < n; i++) {
      const dx = pos[i * 3] - cx, dy = pos[i * 3 + 1] - cy, dz = pos[i * 3 + 2] - cz, d2 = dx * dx + dy * dy + dz * dz
      if (d2 > 400 && dx * f.x + dy * f.y + dz * f.z < -0.3 * Math.sqrt(d2)) continue
      let l = d2 < 55 * 55 ? 0 : d2 < 170 * 170 ? 1 : 2; if (l === 0 && cnt[0] >= 420) l = 1
      if (WOB.size && WOB.has(i)) {
        // a pine that a present went through: sways about its foot, dying away
        const w = WOB.get(i), a = nowT - w.t0, th = w.a * Math.exp(-a * 1.5) * Math.sin(a * 6.5) - w.a * 0.35 * Math.exp(-a * 4), [bx, by, bz] = TREES.base[i]
        if (a > 4) WOB.delete(i)
        wm1.makeRotationAxis(wax.set(w.ax, 0, w.az), th), wm0.makeTranslation(bx, by, bz).multiply(wm1).multiply(wm1.makeTranslation(-bx, -by, -bz)), wm1.fromArray(mats, i * 16), wm0.multiply(wm1).toArray(A[l], cnt[l] * 16)
      } else A[l].set(mats.subarray(i * 16, i * 16 + 16), cnt[l] * 16)
      cnt[l]++
    }
    ims.forEach((m, l) => { m.count = cnt[l]; const a = m.instanceMatrix; if (a.clearUpdateRanges) a.clearUpdateRanges(), a.addUpdateRange(0, Math.max(16, cnt[l] * 16)); a.needsUpdate = true })
  }

  // ---- motion blur: per-pixel velocity by reprojecting the depth with last frame's camera; the sleigh and the reindeer from
  //      a buffer of proxies drawn with their previous poses
  const velScene = new THREE.Scene()
  const velMat = () => new THREE.ShaderMaterial({
    uniforms: { prevMVP: { value: new THREE.Matrix4() } },
    vertexShader: `uniform mat4 prevMVP; varying vec4 vC, vP; varying float vZ; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vZ = -mv.z; vC = projectionMatrix * mv; vP = prevMVP * vec4(position, 1.); gl_Position = vC; }`,
    fragmentShader: `varying vec4 vC, vP; varying float vZ; void main(){ gl_FragColor = vec4((vC.xy / vC.w - vP.xy / vP.w) * .5, vZ, 1.); }`,
  })
  const proxyOf = root => {
    root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), parts = []
    root.traverse(o => { if (o.isMesh && o.material.blending !== THREE.AdditiveBlending) { const q = o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld)); for (const k of Object.keys(q.attributes)) if (k !== 'position') q.deleteAttribute(k); parts.push(q.index ? q.toNonIndexed() : q) } })
    const p = new THREE.Mesh(mergeGeometries(parts), velMat()); p.matrixAutoUpdate = false, (p.frustumCulled = false), velScene.add(p); return p
  }
  const sleighProxy = proxyOf(sleigh)
  deer.forEach(d => (d.proxy = proxyOf(d.g)))
  const MB = { invPV: { value: new THREE.Matrix4() }, prevPV: { value: new THREE.Matrix4() }, cn: { value: 0.1 }, cf: { value: 2600 }, k: { value: 0.5 } }
  class Blur extends Pass {
    constructor() {
      super()
      this.vel = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType })
      this.q = new FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: { tColor: { value: null }, tDepth: { value: null }, tVel: { value: null }, res: { value: new THREE.Vector2() }, ...MB },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
        fragmentShader: `uniform sampler2D tColor, tDepth, tVel; uniform mat4 invPV, prevPV; uniform float cn, cf, k; uniform vec2 res; varying vec2 vUv;
          float vz(float d){ return cn * cf / ((cf - cn) * d - cf); }
          float dynAt(vec2 q){ vec4 s = texture2D(tVel, q); return s.a > .5 && s.z < -vz(texture2D(tDepth, q).x) + .3 ? 1. : 0.; }
          void main(){
            float d = texture2D(tDepth, vUv).x;
            vec4 w = invPV * vec4(vUv * 2. - 1., d * 2. - 1., 1.); w /= w.w;
            vec4 pc = prevPV * w; vec2 v = vUv - (pc.xy / pc.w * .5 + .5);
            if (pc.w <= 0.) v = vec2(0.);
            vec4 sv = texture2D(tVel, vUv); float dyn = sv.a > .5 && sv.z < -vz(d) + .3 ? 1. : 0.;
            if (dyn > .5) v = sv.xy;
            v *= k; float L = length(v * res), mx = res.y * .05; if (L > mx) { v *= mx / L; L = mx; }
            vec4 c0 = texture2D(tColor, vUv);
            if (L < 1.) { gl_FragColor = c0; return; }
            float j = fract(sin(dot(vUv * res, vec2(12.9898, 78.233))) * 43758.5453);
            vec3 acc = vec3(0.); float wt = 0.;
            for (int i = 0; i < 12; i++) { float f = (float(i) + j) / 12. - .5; vec2 q = vUv + v * f; float ww = abs(dynAt(q) - dyn) < .5 ? 1. : .08; acc += texture2D(tColor, q).rgb * ww; wt += ww; }
            gl_FragColor = vec4(acc / wt, c0.a);
          }`,
      }))
    }
    setSize(w, h) { this.vel.setSize(w, h), this.q.material.uniforms.res.value.set(w, h) }
    render(r, wb, rb) {
      const u = this.q.material.uniforms, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha()
      r.setRenderTarget(this.vel), r.setClearColor(0, 0), r.clear(), r.render(velScene, camera), r.setClearColor(cc, ca)
      u.tColor.value = rb.texture, (u.tDepth.value = rb.depthTexture), (u.tVel.value = this.vel.texture)
      r.setRenderTarget(this.renderToScreen ? null : wb), this.q.render(r)
    }
  }
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height)
  const blurPass = new Blur(); composer.insertPass(blurPass, 1), blurPass.setSize(composer.renderTarget1.width, composer.renderTarget1.height)

  // ---- falling snow, lit by the lamps (and Rudolph's nose) it falls through
  {
    const n = 30000, a = new Float32Array(n * 4); seed(99); for (let i = 0; i < n; i++) a.set([rr(), rr(), rr(), rr()], i * 4)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('seed', new THREE.BufferAttribute(a, 4))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...LU, phase: U.phase, res: U.res, amb: { value: haze.clone().multiplyScalar(0.06) } },
      vertexShader: `attribute vec4 seed; uniform float phase; uniform vec2 res; uniform vec3 amb; varying vec3 vC; varying float vA; ${LAMPW}
        void main(){
          vec3 lo = vec3(-30., -10., -30.), d = vec3(60., 30., 60.);
          float k = floor(5. + seed.w * 3.); float u = fract(seed.y + phase * k); float sw = 6.2831853 * (phase * (1. + floor(seed.z * 3.)) + seed.x);
          vec3 p = vec3(seed.x * d.x + .3 * sin(sw) + u * 6., d.y - u * d.y, seed.z * d.z + .3 * cos(sw * 1.3)) + lo;
          p.xz = cameraPosition.xz + mod(p.xz - cameraPosition.xz - lo.xz, d.xz) + lo.xz; p.y += cameraPosition.y;
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          vC = amb + lampsAt(p) * .16;
          gl_PointSize = clamp(.05 * (.6 + seed.w) * res.y * 1.6 / -mv.z, 1., res.y * .015);
          vA = smoothstep(0., .05, u) * smoothstep(1., .92, u) * smoothstep(30., 20., length(p.xz - cameraPosition.xz));
        }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC, vA * smoothstep(.5, .1, r)); }`,
      transparent: true, depthWrite: false,
    })
    const p = new THREE.Points(g, m); p.frustumCulled = false, scene.add(p)
  }

  // ---- spray (runners, hooves, landing) and the sparkle trail: particles that are functions of when they were thrown
  const NSP = 2 * 160 + (2 * (TEAM - 1) + 1) * 40, NSK = 1400
  const pts = (n, add, amb) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('a', new THREE.BufferAttribute(new Float32Array(n * 4), 4))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...LU, res: U.res, amb: { value: amb } },
      vertexShader: `attribute vec4 a; uniform vec2 res; uniform vec3 amb; varying vec3 vC; varying float vA; ${LAMPW}
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; vC = ${add ? 'a.yzw' : 'amb + lampsAt(position) * .16'}; vA = a.x; gl_PointSize = clamp(${add ? '.12' : '(.06 + a.y)'} * res.y * 1.6 / -mv.z, 1., res.y * .05); }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; ${add ? 'gl_FragColor = vec4(vC * vA * exp(-r * r * 14.), 1.);' : 'gl_FragColor = vec4(vC, vA * smoothstep(.5, 0., r));'} }`,
      transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    })
    const p = new THREE.Points(g, m); p.frustumCulled = false, scene.add(p); return p
  }
  const spray = pts(NSP, false, haze.clone().multiplyScalar(0.3)), sparks = pts(NSK, true, haze.clone())
  const tmpM = new THREE.Matrix4(), tq = new THREE.Quaternion(), RR = new Float64Array(9)
  const emit = (q0, n, life, tau, src, k) => {
    const pa = spray.geometry.attributes.position, aa = spray.geometry.attributes.a
    const nc = Math.round(LOOP / life)
    for (let j = 0; j < n; j++) {
      const q = q0 + j, o = j / n, cyc = ((Math.floor(tau / life + o) % nc) + nc) % nc, age = (tau / life + o - cyc) * life, te = tau - age, r = hash(j * 13.1 + cyc * 7.7 + k * 31)
      const e = src(te, r); if (!e) { pa.setXYZ(q, 0, -999, 0); continue }
      const [px, py, pz, vx, vy, vz] = e, c = 2.4, ex = (1 - Math.exp(-c * age)) / c, gy = 9.8 * (age / c - ex / c)
      pa.setXYZ(q, px + vx * ex, py + vy * ex - gy, pz + vz * ex), aa.setXY(q, Math.pow(1 - age / life, 1.5) * 0.85, 0.05 + 0.2 * age)
    }
  }
  const sprayAll = t => {
    let q = 0
    // the runners: thrown off the back of each, away from the wall when scraping, harder on impacts (and on landing)
    for (const sd of [-1, 1]) {
      emit(q, 160, LOOP / 64, t, (te, r) => {
        const sp = fld(te, sd < 0 ? 8 : 7); if (r > sp * 0.95) return null
        const x = fld(te, 0), y = fld(te, 1), z = fld(te, 2), qx = fld(te, 3), qy = fld(te, 4), qz = fld(te, 5), qw = fld(te, 6); rot([qx, qy, qz, qw], RR)
        const vx = (fld(te + 0.02, 0) - x) / 0.02, vy = (fld(te + 0.02, 1) - y) / 0.02, vz = (fld(te + 0.02, 2) - z) / 0.02
        const r2 = hash(r * 91 + 3), r3 = hash(r * 57 + 5), bx = sd * 0.5, by = -0.28, bz = -1.2
        const px = x + RR[0] * bx + RR[3] * by + RR[6] * bz, py = y + RR[1] * bx + RR[4] * by + RR[7] * bz, pz = z + RR[2] * bx + RR[5] * by + RR[8] * bz
        const up = 1 + 2.5 * r3, sideV = sd * (1 + 3 * r2)
        return [px, py, pz, vx * 0.5 + RR[3] * up + RR[0] * sideV, vy * 0.5 + RR[4] * up + RR[1] * sideV, vz * 0.5 + RR[5] * up + RR[2] * sideV]
      }, sd)
      q += 160
    }
    // the hooves: kicked up behind each reindeer on the ice
    deer.forEach((d, i) => {
      emit(q, 40, LOOP / 80, t, (te, r) => {
        const b = 14 + d.k * BS, sp = fld(te, b + 10); if (r > sp * 0.8) return null
        const vx = fld(te, b + 3), vy = fld(te, b + 4), vz = fld(te, b + 5), v = Math.hypot(vx, vy, vz) || 1, nx = fld(te, b + 6), ny = fld(te, b + 7), nz = fld(te, b + 8)
        const fx = vx / v, fz = vz / v, sx = ny * fz - nz * 0, sz = nx * 0 - ny * fx, r2 = hash(r * 31 + 1)
        const px = fld(te, b) + sx * d.sd * 0.5 - fx * 0.5, py = fld(te, b + 1) + 0.05, pz = fld(te, b + 2) + sz * d.sd * 0.5 - fz * 0.5
        return [px, py, pz, vx * 0.35 - fx * 2 + (r2 - 0.5) * 2, vy * 0.35 + ny * (1.5 + 2 * r2), vz * 0.35 - fz * 2 + (hash(r * 7) - 0.5) * 2]
      }, 10 + i)
      q += 40
    })
    spray.geometry.attributes.position.needsUpdate = true, (spray.geometry.attributes.a.needsUpdate = true)
    // the sparkle trail in flight: dust off the sleigh's runners and Rudolph, drifting down, twinkling out
    const pa = sparks.geometry.attributes.position, aa = sparks.geometry.attributes.a, life = LOOP / 16
    for (let j = 0; j < NSK; j++) {
      const o = j / NSK, cyc = ((Math.floor(t / life + o) % 16) + 16) % 16, age = (t / life + o - cyc) * life, te = t - age, r = hash(j * 3.1 + cyc * 17.3), fromRud = r < 0.3
      const lf = fld(te, FREC - 1); if (lf < 0.3) { pa.setXYZ(j, 0, -999, 0); continue }
      const b = fromRud ? 14 + (TEAM - 1) * BS : 0, x = fld(te, b), y = fld(te, b + 1) + (fromRud ? 1.7 : -0.25), z = fld(te, b + 2)
      const r1 = hash(r * 13 + 1) - 0.5, r2 = hash(r * 29 + 2) - 0.5, r3 = hash(r * 41 + 3) - 0.5, e = 1 - Math.exp(-age * 1.5)
      pa.setXYZ(j, x + r1 * 3 * e, y - age * 0.7 + r2 * 2 * e, z + r3 * 3 * e)
      const tw = 0.5 + 0.5 * Math.sin(age * 23 + r * 40), c = r3 > 0.15 ? [1, 0.78, 0.4] : r3 < -0.2 ? [acc.r, acc.g, acc.b] : [0.9, 0.95, 1]
      const a = lf * Math.pow(1 - age / life, 1.3) * (0.4 + 0.6 * tw) * 1.3; aa.setXYZW(j, a, c[0], c[1], c[2])
    }
    pa.needsUpdate = true, (aa.needsUpdate = true)
  }

  // ---- the camera: a newsreel cut of the loop
  const scratch = new THREE.PerspectiveCamera(), CAM = { p: V(), l: V(), up: V(0, 1, 0), fov: 35, fog: 0.0042 }
  const cS = new Float32Array(FREC), mS = new THREE.Matrix4(), hcs = [0, 1, 2, 3, 4].map(k => cen(SEG0[8] + (SEG[8][0] * k) / 4)).reduce((a, b) => a.add(b), V()).divideScalar(5)   // over the horseshoe
  const SP = (t, o = V()) => (sampleAll(t, cS), o.set(cS[0], cS[1], cS[2]))
  const TB = (t, k, o = V()) => (sampleAll(t, cS), o.set(cS[14 + k * BS], cS[15 + k * BS], cS[16 + k * BS]))
  const sOf = P => { let best = 1e9, bi = 0; for (let k = 0; k < N; k += 16) { const d = (TP[k * 3] - P.x) ** 2 + (TP[k * 3 + 1] - P.y) ** 2 + (TP[k * 3 + 2] - P.z) ** 2; if (d < best) (best = d), (bi = k) } return proj(P.x, P.y, P.z, bi * DS) }
  const [t1, t2, t3, t4, t5, t6, t7] = [255, 380, 478, 640, 748, 950, 1014].map(tS), TO = T_TO
  const onBoard = (t, fov) => { sampleAll(t, cS), sleighM(cS, mS); const P = V(cS[0], cS[1], cS[2]), fwd = V(0, 0, 1).transformDirection(mS), upS = V(0, 1, 0).transformDirection(mS), U = cS[FREC - 1] > 0.3 ? V(0, 1, 0) : frm(sOf(P)).U.clone(); CAM.p.copy(P).addScaledVector(fwd, -4.2).addScaledVector(U, 2.4).addScaledVector(upS, 0.6); CAM.l.copy(P).addScaledVector(fwd, 12).addScaledVector(U, 0.8), CAM.up.set(0, 1, 0).lerp(upS, 0.3).normalize(), (CAM.fov = fov) }
  const SHOTS = [
    // the landing at the top: from beside the start gate, looking back up the way they come in
    [LOOP - 4.5, LOOP + 3, t => { const f = frm(58); CAM.p.copy(f.P).addScaledVector(f.L, 6.5 + WID).addScaledVector(f.U, 3.2); const a = TB(t, TEAM - 1), b = SP(t); CAM.l.copy(a).lerp(b, 0.6).add(V(0, 0.8, 0)), CAM.up.set(0, 1, 0), (CAM.fov = 40) }],
    // chase behind the sleigh, down the start straight and the big left-hander
    [3, t1, t => { const P = SP(t), s = sOf(P), c = cen(s), f = frm(Math.max(0, s - 11)); CAM.p.copy(f.P).addScaledVector(f.U, 4.8).addScaledVector(P.clone().sub(c), 0.5); const g = frm(s + 9); CAM.l.copy(g.P).addScaledVector(g.U, 0.6).lerp(P, 0.35), CAM.up.set(0, 1, 0), (CAM.fov = 50) }],
    // alongside Rudolph through the S, looking back down the team at the sleigh
    [t1, t2, t => { const R = TB(t, TEAM - 1), s = sOf(R), f = frm(s + 3); CAM.p.copy(f.P).addScaledVector(f.L, at(KB, s) >= 0 ? 3.4 + WID : -3.4 - WID).addScaledVector(f.U, 2.6); const S = SP(t); CAM.l.copy(R).lerp(S, 0.45).add(V(0, 1, 0)), CAM.up.set(0, 1, 0), (CAM.fov = 50) }],
    // a crane over the horseshoe
    [t2, t3, t => { const u = (t - t2) / (t3 - t2), a = -0.8 + u * 0.9, P = SP(t); CAM.p.copy(hcs).add(V(Math.sin(a) * 30, 21 + u * 6, Math.cos(a) * 30)); CAM.l.copy(hcs).lerp(P, 0.7), CAM.up.set(0, 1, 0), (CAM.fov = 44) }],
    // on board, over Santa's shoulder: under the first footbridge and through the slalom
    [t3, t4, t => onBoard(t, 56)],
    // the hairpin, from just over the front row of its stand
    [t4, t5, t => { const st = STANDS[4], s = (st.s0 + st.s1) / 2, f = frm(s); CAM.p.copy(f.P).addScaledVector(f.L, st.side * (5.8 + WID - 0.6)).addScaledVector(f.U, 5.5).addScaledVector(f.T, -4); CAM.l.copy(SP(t)).add(V(0, 0.5, 0)), CAM.up.set(0, 1, 0), (CAM.fov = 34) }],
    // overhead, following: the team's pattern through the right and the left
    [t5, t6, t => { const P = SP(t), s = sOf(P), f = frm(s); CAM.p.copy(P).addScaledVector(f.T, -7).add(V(0, 17, 0)); CAM.l.copy(P).addScaledVector(f.T, 7), CAM.up.set(0, 1, 0), (CAM.fov = 52) }],
    // from a crane on the second footbridge, looking up the long sweep as they come at it (cut before they pass under)
    [t6, t7, t => { const f = frm(BRSS[1]); CAM.p.copy(f.P).addScaledVector(f.T, -0.6).add(V(0, 4.6 + 5.5, 0)); CAM.l.copy(SP(t)).add(V(0, 0.6, 0)), CAM.up.set(0, 1, 0), (CAM.fov = 27) }],
    // the finish: low, telephoto, by the tree
    [t7, TO, t => { const f = frm(FIN + 16); CAM.p.copy(f.P).addScaledVector(f.L, -3.6 - WID).addScaledVector(f.U, 3.2); CAM.l.copy(SP(t)).add(V(0, 0.6, 0)), CAM.up.set(0, 1, 0), (CAM.fov = 26) }],
    // the take-off, from the snow beside the outrun, in profile
    [TO, TO + 4, t => { CAM.p.copy(TOCAM); const S = SP(t), R = TB(t, TEAM - 1); CAM.l.copy(S).lerp(R, 0.5), CAM.up.set(0, 1, 0), (CAM.fov = 48) }],
    // across the moon, from the valley floor
    [TO + 4, TO + 9.1, t => { CAM.p.copy(MOONCAM); CAM.l.copy(MOONCAM).add(SP(t).sub(MOONCAM).normalize().multiplyScalar(0.62).addScaledVector(MOONDIR, 0.38)), CAM.up.set(0, 1, 0), (CAM.fov = 28), (CAM.fog = 0.0025) }],
    // flying alongside, the lit run down in the valley beyond
    [TO + 9.1, TO + 15, t => { const P = SP(t), v = SP(t + 0.1).sub(P).normalize(), side = V().crossVectors(v, V(0, 1, 0)).normalize(); const runC = V(CX, CY, CZ), sd = Math.sign(side.dot(runC.clone().sub(P))) || 1; CAM.p.copy(P).addScaledVector(side, -sd * 13).addScaledVector(v, -6).add(V(0, 5, 0)); CAM.l.copy(P).addScaledVector(runC.clone().sub(P).normalize(), 3).addScaledVector(v, 5), CAM.up.set(0, 1, 0), (CAM.fov = 46), (CAM.fog = 0.003) }],
    // on board in the air, over Santa's shoulder, the team strung out ahead across the sky
    [TO + 15, TO + 21, t => { onBoard(t, 58), (CAM.fog = 0.003) }],
    // the long view of the lit run from beyond its far end, the sleigh's lights crossing high over it
    [TO + 21, TO + 28, t => { const u = (t - TO - 21) / 7; CAM.p.set(CX + lerp(60, 10, u), BB.y1 + lerp(100, 88, u), BB.z1 + lerp(110, 96, u)); CAM.l.set(CX + lerp(-5, -25, u), CY, CZ + lerp(-60, -90, u)), CAM.up.set(0, 1, 0), (CAM.fov = 46), (CAM.fog = 0.0017) }],
    // on the hill behind the start, beside the way in: the team coming round the hook and past, down onto the run
    [TO + 28, LOOP - 4.5, t => { const u = (t - TO - 28) / (LOOP - 4.5 - TO - 28); CAM.p.copy(LASTCAM); CAM.l.copy(SP(t)), CAM.up.set(0, 1, 0), (CAM.fov = lerp(30, 50, smooth(u))), (CAM.fog = 0.0028) }],
  ]
  window.__shots = () => SHOTS.map(s => [s[0], s[1]])
  const shotOf = t => { const m = ((t % LOOP) + LOOP) % LOOP; for (let i = 0; i < SHOTS.length; i++) { const [a, b] = SHOTS[i]; if ((m >= a && m < b) || (m + LOOP >= a && m + LOOP < b)) return i } return 0 }
  const camAt = (t, shot) => { const [a, , fn] = SHOTS[shot], m = ((t % LOOP) + LOOP) % LOOP; CAM.fog = 0.0042; fn(m < a ? m + LOOP : m) }
  const applyCam = c => { c.position.copy(CAM.p), c.up.copy(CAM.up), c.lookAt(CAM.l), (c.fov = CAM.fov), (c.aspect = camera.aspect), (c.near = 0.1), (c.far = 2600), c.updateProjectionMatrix(), c.updateMatrixWorld(true) }

  // ---- click: Santa throws a present at the spot; a rigid box on the same contact and friction model (live only)
  const presents = [], ray = new THREE.Raycaster(), hitMeshes = [terrain, iceMesh, ...wallMeshes]
  const PB = { h: [0.44, 0.34, 0.44], m: 12 }, PIb = [(PB.m / 3) * (PB.h[1] ** 2 + PB.h[2] ** 2), (PB.m / 3) * (PB.h[0] ** 2 + PB.h[2] ** 2), (PB.m / 3) * (PB.h[0] ** 2 + PB.h[1] ** 2)] // a big present, so it reads from the camera
  const makePresent = c => { const B = VB(); B.add(new THREE.BoxGeometry(0.44, 0.34, 0.44), c); B.add(new THREE.BoxGeometry(0.45, 0.35, 0.07), 0xe0c060); B.add(new THREE.BoxGeometry(0.07, 0.35, 0.45), 0xe0c060); B.add(new THREE.TorusGeometry(0.06, 0.02, 6, 12), 0xe0c060, M(0, 0.2, 0, 0, 0.6, 0)); const m = new THREE.Mesh(B.geo(), vcM); m.scale.setScalar(2), scene.add(m); return m }
  let nowT = 0, np = 0
  if (!REC) renderer.domElement.addEventListener('pointerdown', () => {
    if (!pointer.active) return
    ray.setFromCamera(pointer, camera); const hit = ray.intersectObjects(hitMeshes)[0]
    sampleAll(nowT, fr), sleighM(fr, mS); const from = V(0, 1.4, 0.2).applyMatrix4(mS), to = hit ? hit.point : from.clone().add(V().subVectors(SP(nowT + 0.1), from).normalize().multiplyScalar(15))
    const T = clamp(from.distanceTo(to) / 18, 0.5, 2.2), v = to.clone().sub(from).divideScalar(T).add(V(0, 4.9 * T, 0))
    let p = presents.length < 10 ? null : presents[np++ % 10]
    if (!p) presents.push((p = { mesh: makePresent([0xc02028, 0x206030, 0x3050a0, 0x8030a0, 0xd0b040][presents.length % 5]) }))
    seed(500 + np + presents.length)
    Object.assign(p, { x: from.toArray(), v: v.toArray(), q: [0, 0, 0, 1], w: [rr(-8, 8), rr(-8, 8), rr(-8, 8)], s: 200, age: 0, sleep: false, calm: 0, tree: null })
  })
  // snow knocked loose: off the ground where a present lands, off a bough it goes through, off a roof or a bench (live)
  const NPF = 900, puffs = pts(NPF, false, haze.clone().multiplyScalar(0.3)), PF = { x: new Float32Array(NPF * 3), v: new Float32Array(NPF * 3), age: new Float32Array(NPF).fill(9), life: new Float32Array(NPF).fill(1), n: 0 }
  const puff = (x, y, z, n, f) => { for (let j = 0; j < n; j++) { const q = PF.n++ % NPF, o = f(j); PF.x.set([x + o[0], y + o[1], z + o[2]], q * 3), PF.v.set([o[3], o[4], o[5]], q * 3), (PF.age[q] = 0), (PF.life[q] = o[6]) } }
  const stepPuffs = dt => {
    const pa = puffs.geometry.attributes.position, aa = puffs.geometry.attributes.a, dr = Math.exp(-2.6 * dt)
    for (let q = 0; q < NPF; q++) {
      const a = (PF.age[q] += dt), L = PF.life[q]; if (a > L) { pa.setXYZ(q, 0, -999, 0); continue }
      const k = q * 3; PF.v[k] *= dr, (PF.v[k + 1] = PF.v[k + 1] * dr - 4.5 * dt), (PF.v[k + 2] *= dr)
      PF.x[k] += PF.v[k] * dt, (PF.x[k + 1] += PF.v[k + 1] * dt), (PF.x[k + 2] += PF.v[k + 2] * dt)
      pa.setXYZ(q, PF.x[k], PF.x[k + 1], PF.x[k + 2]), aa.setXY(q, Math.pow(1 - a / L, 1.5) * 0.8, 0.05 + 0.22 * Math.min(a, 1))
    }
    pa.needsUpdate = true, (aa.needsUpdate = true)
  }
  // the deepest contact of a point (grown to a sphere of radius rad) with the boxes and cylinders in its cell
  const HIT = { pen: 0, nx: 0, ny: 0, nz: 0 }
  const colAt = (px, py, pz, rad) => {
    HIT.pen = 0; const L = COLG.get(ckey(Math.floor(px / CSZ), Math.floor(pz / CSZ))); if (!L) return 0
    for (const c of L) {
      let pen = 0, nx = 0, ny = 0, nz = 0
      if (c.t === 0) {
        const e = c.e, h = c.h, dx = px - e[12], dy = py - e[13], dz = pz - e[14]
        const l0 = dx * e[0] + dy * e[1] + dz * e[2], l1 = dx * e[4] + dy * e[5] + dz * e[6], l2 = dx * e[8] + dy * e[9] + dz * e[10]
        const o0 = l0 - clamp(l0, -h[0], h[0]), o1 = l1 - clamp(l1, -h[1], h[1]), o2 = l2 - clamp(l2, -h[2], h[2]), d = Math.hypot(o0, o1, o2)
        if (d > 0) { if (d >= rad) continue; pen = rad - d; const a = o0 / d, b = o1 / d, g = o2 / d; (nx = a * e[0] + b * e[4] + g * e[8]), (ny = a * e[1] + b * e[5] + g * e[9]), (nz = a * e[2] + b * e[6] + g * e[10]) }
        else { const q0 = h[0] - Math.abs(l0), q1 = h[1] - Math.abs(l1), q2 = h[2] - Math.abs(l2), k = q0 < q1 ? (q0 < q2 ? 0 : 2) : q1 < q2 ? 1 : 2, sg = Math.sign([l0, l1, l2][k]) || 1; pen = rad + [q0, q1, q2][k]; (nx = sg * e[k * 4]), (ny = sg * e[k * 4 + 1]), (nz = sg * e[k * 4 + 2]) }
      } else if (c.t === 1) {
        const dx = px - c.x, dz = pz - c.z, r = Math.hypot(dx, dz), qr = Math.min(r, c.r), qy = clamp(py, c.y0, c.y1), orr = r - qr, oy = py - qy, d = Math.hypot(orr, oy)
        if (d > 0) { if (d >= rad) continue; pen = rad - d; const ux = r > 1e-6 ? dx / r : 1, uz = r > 1e-6 ? dz / r : 0; (nx = (ux * orr) / d), (ny = oy / d), (nz = (uz * orr) / d) }
        else { const qs = c.r - r, qt = c.y1 - py, qb = py - c.y0; if (qs < qt && qs < qb) { pen = rad + qs; (nx = r > 1e-6 ? dx / r : 1), (nz = r > 1e-6 ? dz / r : 0) } else if (qt < qb) (pen = rad + qt), (ny = 1); else (pen = rad + qb), (ny = -1) }
      } else continue
      if (pen > HIT.pen) (HIT.pen = pen), (HIT.nx = nx), (HIT.ny = ny), (HIT.nz = nz)
    }
    return HIT.pen
  }
  // the pine (or the finish tree) whose boughs a point is in, and how deep (0 at the tips, 1 at the trunk)
  const boughsAt = (px, py, pz) => {
    const L = COLG.get(ckey(Math.floor(px / CSZ), Math.floor(pz / CSZ))); if (!L) return null
    for (const c of L) { if (c.t !== 2 || py < c.yb || py > c.yt) continue; const r = Math.hypot(px - c.x, pz - c.z), R = (c.R * (c.yt - py)) / (c.yt - c.yb) + 0.25; if (r < R) return [c, 1 - r / R] }
    return null
  }
  // a force between a present and the world (or another present, o) at a point r from its centre (ro from o's), as a
  // spring-damper along the normal with Coulomb friction across it; remembers the hardest knock for the snow it throws
  const push = (p, rx, ry, rz, nx, ny, nz, pen, k, c, mu, kind, o, ox, oy, oz, st = 700) => {
    let vx = p.v[0] + p.w[1] * rz - p.w[2] * ry, vy = p.v[1] + p.w[2] * rx - p.w[0] * rz, vz = p.v[2] + p.w[0] * ry - p.w[1] * rx
    if (o) (vx -= o.v[0] + o.w[1] * oz - o.w[2] * oy), (vy -= o.v[1] + o.w[2] * ox - o.w[0] * oz), (vz -= o.v[2] + o.w[0] * oy - o.w[1] * ox)
    const vn = vx * nx + vy * ny + vz * nz, Fn = Math.max(0, k * Math.min(pen, 0.2) - c * vn), tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, tl = Math.hypot(tx, ty, tz), Ff = Math.min(mu * Fn, st * tl) / (tl || 1)
    const cx = nx * Fn - tx * Ff, cy = ny * Fn - ty * Ff, cz = nz * Fn - tz * Ff
    p.F[0] += cx, (p.F[1] += cy), (p.F[2] += cz), (p.T[0] += ry * cz - rz * cy), (p.T[1] += rz * cx - rx * cz), (p.T[2] += rx * cy - ry * cx)
    if (o) (o.F[0] -= cx), (o.F[1] -= cy), (o.F[2] -= cz), (o.T[0] -= oy * cz - oz * cy), (o.T[1] -= oz * cx - ox * cz), (o.T[2] -= ox * cy - oy * cx)
    if (o && o.sleep && -vn > 0.25) (o.sleep = false), (o.calm = 0)
    if (-vn > p.imp.s) Object.assign(p.imp, { s: -vn, x: p.x[0] + rx, y: p.x[1] + ry, z: p.x[2] + rz, nx, ny, nz, kind })
  }
  const PR = Math.min(...PB.h)   // the sphere inside the box, for thin things (rails, poles) that pass between its corners
  const corner = (p, c, o) => { const R = p.R, bx = (c & 1 ? 1 : -1) * PB.h[0], by = (c & 2 ? 1 : -1) * PB.h[1], bz = (c & 4 ? 1 : -1) * PB.h[2]; (o[0] = R[0] * bx + R[3] * by + R[6] * bz), (o[1] = R[1] * bx + R[4] * by + R[7] * bz), (o[2] = R[2] * bx + R[5] * by + R[8] * bz); return o }
  const cr = [0, 0, 0]
  const stepPresents = (dt) => {
    const live = presents.filter(p => p.x)
    for (const p of live) rot(p.q, p.R || (p.R = new Float64Array(9))), (p.F = [0, -PB.m * G, 0]), (p.T = [0, 0, 0])
    for (const p of live) {
      if (p.sleep) continue
      for (let c = 0; c < 8; c++) {
        const [rx, ry, rz] = corner(p, c, cr), px = p.x[0] + rx, py = p.x[1] + ry, pz = p.x[2] + rz
        // the ice of the trough, or the snow of the mountainside
        if (contact(px, py, pz, p.s, 0.25)) (p.s = CT.s), push(p, rx, ry, rz, CT.nx, CT.ny, CT.nz, CT.pen, 6000, 60, 0.35, 'ice', null, 0, 0, 0, 80)
        else { const gy = ground(px, pz); if (py < gy) { const e = 0.5, hx = ground(px + e, pz) - ground(px - e, pz), hz = ground(px, pz + e) - ground(px, pz - e), l = Math.hypot(hx, 2 * e, hz); push(p, rx, ry, rz, -hx / l, (2 * e) / l, -hz / l, gy - py, 6000, 300, 0.6, 'snow') } }
        // everything standing on it
        if (colAt(px, py, pz, 0) > 0) push(p, rx, ry, rz, HIT.nx, HIT.ny, HIT.nz, HIT.pen, 20000, 160, 0.4, 'thing')
      }
      if (colAt(p.x[0], p.x[1], p.x[2], PR) > 0) push(p, 0, 0, 0, HIT.nx, HIT.ny, HIT.nz, HIT.pen, 20000, 160, 0.4, 'thing')
      // through the boughs: they drag at it (harder nearer the trunk), set it spinning, and the tree sways and sheds its snow
      const B = boughsAt(p.x[0], p.x[1], p.x[2])
      if (B) {
        const [c, u] = B, v = Math.hypot(...p.v), kd = (2 + 7 * u) * v
        for (let k = 0; k < 3; k++) (p.F[k] -= kd * p.v[k]), (p.T[k] -= 0.6 * p.w[k])
        if (p.tree !== c && v > 1.5) {
          const hv = Math.hypot(p.v[0], p.v[2]) || 1
          if (c.ti >= 0) WOB.set(c.ti, { t0: nowT, ax: p.v[2] / hv, az: -p.v[0] / hv, a: Math.min(0.06, 0.0008 * PB.m * v) })
          const [x, y, z] = p.x, n = Math.round(clamp(v * 4, 15, 70))
          puff(x, y, z, n, j => { const a = rr(TAU), r = rr(0.2, 1.8), h = rr(-0.5, 2.5); return [Math.cos(a) * r, h, Math.sin(a) * r, p.v[0] * 0.15 + rr(-0.6, 0.6), rr(-0.3, 0.8), p.v[2] * 0.15 + rr(-0.6, 0.6), rr(1.5, 3)] })
          puff(c.x, y + 1.5, c.z, 25, j => { const a = rr(TAU), r = rr(0.3, (c.R * (c.yt - y)) / (c.yt - c.yb)), h = rr(0, c.yt - y - 1.5); return [Math.cos(a) * r, h, Math.sin(a) * r, rr(-0.4, 0.4), rr(-0.5, 0), rr(-0.4, 0.4), rr(1.8, 3.2)] })
        }
      }
      p.tree = B ? B[0] : null
    }
    // presents on presents: the axis (of the six face normals) along which the two boxes overlap least is the contact
    // normal; every corner of either box that is past the other's extent along it pushes there
    const ext = (R, ux, uy, uz) => PB.h[0] * Math.abs(R[0] * ux + R[1] * uy + R[2] * uz) + PB.h[1] * Math.abs(R[3] * ux + R[4] * uy + R[5] * uz) + PB.h[2] * Math.abs(R[6] * ux + R[7] * uy + R[8] * uz)
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j], dx = a.x[0] - b.x[0], dy = a.x[1] - b.x[1], dz = a.x[2] - b.x[2]
      if (a.sleep && b.sleep) continue
      if (dx * dx + dy * dy + dz * dz > 2.2) continue
      let best = 1e9, nx = 0, ny = 0, nz = 0, sep = false
      for (let k = 0; k < 6 && !sep; k++) {
        const R = k < 3 ? b.R : a.R, ux = R[(k % 3) * 3], uy = R[(k % 3) * 3 + 1], uz = R[(k % 3) * 3 + 2], sd = dx * ux + dy * uy + dz * uz, o = ext(a.R, ux, uy, uz) + ext(b.R, ux, uy, uz) - Math.abs(sd)
        if (o <= 0) sep = true; else if (o < best) (best = o), (nx = Math.sign(sd || 1) * ux), (ny = Math.sign(sd || 1) * uy), (nz = Math.sign(sd || 1) * uz)
      }
      if (sep) continue
      const ea = ext(a.R, nx, ny, nz), eb = ext(b.R, nx, ny, nz)
      for (let c = 0; c < 8; c++) {
        const [rx, ry, rz] = corner(a, c, cr), ox = dx + rx, oy = dy + ry, oz = dz + rz, d = eb - (ox * nx + oy * ny + oz * nz)
        if (d > 0 && d < best + 0.05) push(a, rx, ry, rz, nx, ny, nz, d, 12000, 100, 0.4, 'gift', b, ox, oy, oz)
      }
      for (let c = 0; c < 8; c++) {
        const [rx, ry, rz] = corner(b, c, cr), ox = rx - dx, oy = ry - dy, oz = rz - dz, d = ea + (ox * nx + oy * ny + oz * nz)
        if (d > 0 && d < best + 0.05) push(b, rx, ry, rz, -nx, -ny, -nz, d, 12000, 100, 0.4, 'gift', a, ox, oy, oz)
      }
    }
    // integrate: Newton for the centre, Euler's equations (in the box's own axes) for the spin. One that has lain still
    // for a moment sleeps (its friction can't creep) until something knocks it
    for (const p of live) {
      if (p.sleep) continue
      const R = p.R, F = p.F, Tq = p.T
      for (let k = 0; k < 3; k++) (p.v[k] += (F[k] / PB.m) * dt), (p.x[k] += p.v[k] * dt), (Tq[k] -= 0.02 * p.w[k])
      const wb = [0, 1, 2].map(k => R[k * 3] * p.w[0] + R[k * 3 + 1] * p.w[1] + R[k * 3 + 2] * p.w[2]), tb = [0, 1, 2].map(k => R[k * 3] * Tq[0] + R[k * 3 + 1] * Tq[1] + R[k * 3 + 2] * Tq[2])
      const Lb = wb.map((w, k) => w * PIb[k]), gy2 = [wb[1] * Lb[2] - wb[2] * Lb[1], wb[2] * Lb[0] - wb[0] * Lb[2], wb[0] * Lb[1] - wb[1] * Lb[0]]
      for (let k = 0; k < 3; k++) wb[k] += ((tb[k] - gy2[k]) / PIb[k]) * dt
      p.w = [R[0] * wb[0] + R[3] * wb[1] + R[6] * wb[2], R[1] * wb[0] + R[4] * wb[1] + R[7] * wb[2], R[2] * wb[0] + R[5] * wb[1] + R[8] * wb[2]], (p.q = qint(p.q, p.w, dt))
      p.calm = Math.hypot(...p.v) < 0.08 && Math.hypot(...p.w) < 0.15 ? (p.calm || 0) + dt : 0
      if (p.calm > 0.6) (p.sleep = true), (p.v = [0, 0, 0]), (p.w = [0, 0, 0])
    }
  }
  window.__P = () => ({ presents, makePresent, presentsFrame, stepPuffs, TREES, WOB, colAt, boughsAt, HIT, COLG, ground, setNow: t => (nowT = t) })
  // a frame of presents: substeps, then the snow each knock throws up
  const presentsFrame = dt => {
    if (!presents.length) return
    for (const p of presents) p.imp = { s: 0 }
    const n = Math.max(1, Math.ceil(dt * 480)); for (let i = 0; i < n; i++) stepPresents(dt / n)
    for (const p of presents) {
      const h = p.imp; if (h.s < 2 || nowT - (p.puffT || -9) < 0.12) continue
      p.puffT = nowT
      const n = Math.round(clamp(h.s * (h.kind === 'snow' ? 6 : 3), 6, 60)), sp = h.s * (h.kind === 'snow' ? 0.35 : 0.2)
      if (h.kind !== 'gift') puff(h.x, h.y, h.z, n, () => { const a = rr(TAU), s1 = rr(0.3, 1), tx = Math.cos(a), tz = Math.sin(a); return [rr(-0.2, 0.2), rr(0, 0.1), rr(-0.2, 0.2), h.nx * sp * s1 + tx * sp * rr(0.3, 1), h.ny * sp * s1 + rr(0, 0.5), h.nz * sp * s1 + tz * sp * rr(0.3, 1), rr(0.8, 2)] })
    }
  }

  // ---- per frame
  const tv = V(), fw = V(), up = V(), sd3 = V(), mD = new THREE.Matrix4(), mP = new THREE.Matrix4(), qD = new THREE.Quaternion()
  const deerPose = (o, k, sd, m) => {
    const b = 14 + k * BS; up.set(o[b + 6], o[b + 7], o[b + 8]).normalize(); fw.set(o[b + 3], o[b + 4], o[b + 5]); fw.addScaledVector(up, -fw.dot(up)).normalize()
    sd3.crossVectors(up, fw); m.makeBasis(sd3, up, fw).setPosition(o[b] + sd3.x * sd * 0.55, o[b + 1] + sd3.y * sd * 0.55, o[b + 2] + sd3.z * sd * 0.55); return m
  }
  // ---- the gallop: a transverse gallop (left hind, right hind, left fore, right fore, then all four off the ground), each
  //      hoof planted on the ice through its stance (it slides back under the body exactly as the body runs over it) and
  //      swung forward in an arc, lifted and curled; the leg reaches it by two-bone inverse kinematics (the knee of a fore
  //      leg folds forward of the line, the hock of a hind leg behind it), the hoof kept flat while it is down. In the air,
  //      the flying stretch: fore legs reaching and tucked, hind legs streaming back, paddling slowly
  const FOOT = [0.42, 0.52, 0.0, 0.1], DUTY = 0.3, ikA = [0, 0]
  const ik = (L1, L2, fy, fz, front) => {
    const d = clamp(Math.hypot(fy, fz), 0.08, L1 + L2 - 1e-3), phi = Math.atan2(-fz, -fy)
    const al = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), be = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1))
    if (front) (ikA[0] = phi - al), (ikA[1] = Math.PI - be); else (ikA[0] = phi + al), (ikA[1] = -(Math.PI - be))
    return ikA
  }
  const gaitLegs = (d, p1, v, pitch, bob, fb) => {
    const f = 1 + 0.18 * v, SL = clamp((v * DUTY) / f, 0.05, 1.2), kv = smooth(v / 9), cp = Math.cos(pitch), sp = Math.sin(pitch)
    d.legs.forEach((L, i) => {
      const q = (((p1 - FOOT[i]) % 1) + 1) % 1, zc = L.z + (L.front ? 0.1 : 0.04)
      let fz, fy, abs
      if (q < DUTY) { const u = q / DUTY; fz = zc + SL * (0.5 - u), (fy = 0), (abs = -0.1 * (1 - u) + 0.35 * u * u) }
      else { const r = (q - DUTY) / (1 - DUTY), e = smooth(r); fz = zc + SL * (-0.5 + e) + (L.front ? 0.06 : 0) * Math.sin(Math.PI * r), (fy = (L.front ? 0.34 : 0.27) * kv * Math.pow(Math.sin(Math.PI * r), 0.75)), (abs = (L.front ? 1.5 : 0.9) * Math.sin(Math.PI * Math.min(1, r * 1.15)) * kv) }
      // the fetlock above the hoof; into the body's frame (the body bobs and pitches over the ground)
      const Fy = fy + 0.15, Fz = fz - 0.04, hy = bob + L.y * cp - L.z * sp, hz = L.y * sp + L.z * cp, dy = Fy - hy, dz = Fz - hz
      const [a1, a2] = ik(L.L1, L.L2, dy * cp + dz * sp, -dy * sp + dz * cp, L.front)
      let A1 = a1, A2 = a2, A3 = abs - pitch - a1 - a2
      if (fb > 0) {
        const w = Math.sin(TAU * (p1 + (L.x > 0 ? 0.08 : 0)))
        const F1 = L.front ? -1.05 + 0.28 * w : 0.95 - 0.25 * w, F2 = L.front ? 1.75 - 0.35 * w : -0.35 - 0.2 * w, F3 = L.front ? 0.7 : 0.45
        A1 = lerp(A1, F1, fb), (A2 = lerp(A2, F2, fb)), (A3 = lerp(A3, F3, fb))
      }
      L.hip.rotation.x = A1, (L.knee.rotation.x = A2), (L.fet.rotation.x = A3)
    })
  }
  let lastT = 0
  return (t, p) => {
    nowT = t; const dt = clamp(t - lastT, 0, 0.05); lastT = t
    const shot = shotOf(t)
    camAt(t - 1 / 60, shot), applyCam(scratch), MB.prevPV.value.multiplyMatrices(scratch.projectionMatrix, scratch.matrixWorldInverse)
    camAt(t, shot), applyCam(camera), (scene.fog.density = CAM.fog)
    if (window.__camF) { const F = new Float32Array(FREC), cf = (c, tt) => { sampleAll(tt, F); window.__camF(c, F, tt, THREE); c.updateMatrixWorld(true) }; MB.k.value = window.__mbk ?? 0.5; cf(scratch, t - 1 / 60), MB.prevPV.value.multiplyMatrices(scratch.projectionMatrix, scratch.matrixWorldInverse), cf(camera, t) }
    camera.updateMatrixWorld(true), treeLoD(camera)
    MB.invPV.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert()
    for (const [h, k] of halos) h.scale.setScalar(Math.max(k, h.position.distanceTo(camera.position) * k * 0.006))
    // the state now and a 60th ago
    sampleAll(t, fr), sampleAll(t - 1 / 60, frP)
    sleighM(fr, mD), sleigh.matrixAutoUpdate = false, sleigh.matrix.copy(mD), (sleigh.matrixWorldNeedsUpdate = true)
    sleighM(frP, mP), sleighProxy.matrix.copy(mD), sleighProxy.matrixWorld.copy(mD), sleighProxy.material.uniforms.prevMVP.value.multiplyMatrices(MB.prevPV.value, mP)
    sack.position.set(fr[10] * 0.8, 0.95 + fr[11] * 0.8, -0.78 + fr[12] * 0.8), sack.rotation.set(fr[12] * 0.6, 0, -fr[10] * 0.6), (sack.scale.y = 1 - fr[11] * 0.6)
    santa.rotation.z = -fr[13] * 0.9
    lanterns.forEach((l, i) => l.rotation.set(fr[12] * 2, 0, fr[10] * 2 + Math.sin(t * 7 + i) * 0.03))
    // the team
    deer.forEach(d => {
      deerPose(fr, d.k, d.sd, mD), d.g.matrixAutoUpdate = false, d.g.matrix.copy(mD), (d.g.matrixWorldNeedsUpdate = true)
      deerPose(frP, d.k, d.sd, mP), d.proxy.matrix.copy(mD), d.proxy.matrixWorld.copy(mD), d.proxy.material.uniforms.prevMVP.value.multiplyMatrices(MB.prevPV.value, mP)
      const b = 14 + d.k * BS, Gk = GAL[d.k], ph = ((fr[b + 9] - Gk.d0) / Gk.D) * Gk.n + (d.sd > 0 ? 0.04 : 0), fb = smooth(fr[b + 13]), p1 = ph - Math.floor(ph)
      const v = Math.hypot(fr[b + 3], fr[b + 4], fr[b + 5]), kv = smooth(v / 9)
      // the body rocks through the stride (nose up as the hind legs drive, down as the fore legs land) and is lowest with
      // the fore legs under it; in the air it stretches out, nose a little up, with a slow swell
      const pitch = lerp(-0.065 * kv * Math.cos(TAU * (p1 - 0.18)), -0.1 + 0.035 * Math.sin(TAU * p1), fb), bob = lerp(kv * (-0.03 + 0.03 * Math.cos(TAU * (p1 - 0.9))), 0.02 * Math.sin(TAU * p1), fb)
      d.body.position.y = bob, (d.body.rotation.x = pitch)
      d.neck.rotation.x = lerp(0.07 * kv * Math.cos(TAU * (p1 - 0.62)) - 0.5 * pitch, 0.32 + 0.04 * Math.sin(TAU * (p1 - 0.2)), fb)
      gaitLegs(d, p1, v, pitch, bob, fb)
      d.bells.rotation.set(fr[b + 11], 0, fr[b + 12])
    })
    // lights that move: Rudolph's nose, the lanterns
    const rud = deer[deer.length - 1]; rud.g.updateMatrixWorld(true); rud.nose.getWorldPosition(ptW[0]); noseHalo.position.copy(ptW[0]); ptCol[0].setRGB(1, 0.06, 0.03).multiplyScalar(3.6 * (0.92 + 0.08 * Math.sin(p * TAU * 31)))
    sleigh.updateMatrixWorld(true); lanterns.forEach((l, i) => (l.getWorldPosition(ptW[1 + i]), ptCol[1 + i].setRGB(1, 0.62, 0.3).multiplyScalar(1.3)))
    for (let i = 0; i < NP4; i++) LU.ptV.value[i].copy(ptW[i]).applyMatrix4(camera.matrixWorldInverse)
    lamps.forEach((l, i) => (LU.lampV.value[i].copy(l.head).applyMatrix4(camera.matrixWorldInverse), LU.lampDV.value[i].copy(l.dir).transformDirection(camera.matrixWorldInverse)))
    // shadow casters: the sleigh (two spheres) for the two lamps nearest it; each team body for its nearest lamp
    let oc = 0; const sP = tv.set(fr[0], fr[1], fr[2]).clone()
    lamps.map((l, i) => [l.head.distanceToSquared(sP), i]).sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, li]) => { for (const z of [0.6, -0.6]) { const c = V(0, 0.5, z).applyMatrix4(sleigh.matrix).applyMatrix4(camera.matrixWorldInverse); LU.occV.value[oc].set(c.x, c.y, c.z, 0.75), (LU.occI.value[oc++] = li) } })
    for (let k = 0; k < TEAM; k++) { const b = 14 + k * BS, P = V(fr[b], fr[b + 1] + 1.1, fr[b + 2]), li = lamps.reduce((bi, l, i) => (l.head.distanceToSquared(P) < lamps[bi].head.distanceToSquared(P) ? i : bi), 0), c = P.applyMatrix4(camera.matrixWorldInverse); LU.occV.value[oc].set(c.x, c.y, c.z, k < TEAM - 1 ? 0.9 : 0.6), (LU.occI.value[oc++] = li) }
    for (; oc < 24; oc++) LU.occI.value[oc] = -1
    // the harness
    let nL = 0, nG = 0; const hq = new THREE.Quaternion(), hm = new THREE.Matrix4(), hc = V(), hd = V(), hsc = V(), YUP = V(0, 1, 0)
    const rod = (mesh, a, b, r) => { hd.subVectors(b, a); const l = hd.length() || 1e-4; hq.setFromUnitVectors(YUP, hd.multiplyScalar(1 / l)), hc.addVectors(a, b).multiplyScalar(0.5), hsc.set(r, l, r); mesh.setMatrixAt(mesh === hGold ? nG++ : nL++, hm.compose(hc, hq, hsc)) }
    const rope = (a, b, sag, r, n = 8) => { let p = a.clone(); for (let i = 1; i <= n; i++) { const u = i / n, q2 = a.clone().lerp(b, u); q2.y -= sag * 4 * u * (1 - u); rod(hLeather, p, q2, r), (p = q2) } }
    const dw = (k, sd) => { const d = deer.find(e => e.k === k && e.sd === sd); d.g.updateMatrixWorld(true); return d.g.matrixWorld }
    const at3w = (k, sd, x, y, z) => V(x, y, z).applyMatrix4(dw(k, sd))
    sleigh.updateMatrixWorld(true)
    const yoke = at3w(0, -1, 0.18, 1.3, 0.48).lerp(at3w(0, 1, -0.18, 1.3, 0.48), 0.5)
    rod(hGold, V(0, 0.32, 1.45).applyMatrix4(sleigh.matrix), yoke, 0.045), rod(hGold, at3w(0, -1, 0.22, 1.3, 0.48), at3w(0, 1, -0.22, 1.3, 0.48), 0.032)
    for (const sd of [-1, 1]) { const c = at3w(0, sd, sd * 0.2, 1.3, 0.46), f = at3w(0, sd, sd * 0.26, 1.06, -0.6); rope(c, f, 0.02, 0.022, 3), rope(f, V(sd * 0.56, 0.3, 1.42).applyMatrix4(sleigh.matrix), 0.06, 0.022, 4) }
    let prev = yoke
    for (let k = 1; k < TEAM; k++) {
      const solo = k === TEAM - 1, back = solo ? at3w(k, 0, 0, 1.15, -1.0) : at3w(k, -1, 0.55, 1.15, -1.0), T = fr[14 + TEAM * BS + k]
      rope(prev, back, clamp(0.3 - T / 4000, 0.03, 0.3), 0.024), (prev = back)
      for (const sd of solo ? [-1, 1] : [-1, 1]) { const dsd = solo ? 0 : sd, c = at3w(k, dsd, solo ? sd * 0.2 : -sd * 0.2, 1.3, 0.46); rope(c, back, 0.05, 0.018, 4) }
      if (!solo) rod(hLeather, at3w(k, -1, 0.2, 1.36, 0.5), at3w(k, 1, -0.2, 1.36, 0.5), 0.018)
    }
    for (const sd of [-1, 1]) { hands[(sd + 1) / 2].getWorldPosition(tv); rope(tv.clone(), at3w(TEAM - 2, sd, 0, 1.72, 0.95), 0.45, 0.012, 10) }
    hLeather.count = nL, (hGold.count = nG), (hLeather.instanceMatrix.needsUpdate = true), (hGold.instanceMatrix.needsUpdate = true)
    // the crowd cheers as the sleigh goes by
    const cheers = [...STANDS.map(st => smooth(1 - cen((st.s0 + st.s1) / 2).distanceTo(sP) / 35)), ...BRSS.map(b => smooth(1 - cen(b).distanceTo(sP) / 35))]
    cheers.forEach((c, i) => (cheer.value[i] = c * (0.6 + 0.4 * Math.abs(Math.sin(p * TAU * 57 + i)))))
    sprayAll(t)
    // presents in flight and tumbling (live only)
    if (!REC || window.__giftRec) { presentsFrame(dt), stepPuffs(dt); for (const pr of presents) pr.mesh.position.fromArray(pr.x), pr.mesh.quaternion.set(...pr.q) }
  }
}, { loop: LOOP, eye: [0, 30, 60], fog: 0.0042, bloom: 0.6, parallax: 0, drift: 0, poster: 0.3, dpr: 1.5 })
