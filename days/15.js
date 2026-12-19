// lamplighter: Clarence Park, St Albans, on a snowed-in night. In the middle its Victorian bandstand; round it, laid out
// from OpenStreetMap (15.park.js), the real park: the paths, the playground, the cricket pavilion and field, the nets and
// the floodlit pitch, the football club's stands, the drinking fountain, old planes and limes, the railings, and beyond
// them the terraces and villas of Hatfield Road, Clarence Road, York Road and Lemsford Road, the railway in its cutting.
// The park's own gas lamps burn along its paths; fifteen more stand in a ring round the bandstand. A lamplighter in a long coat and a hat walks the ring with his
// pole: at each lamp he stops, turns, reaches up and the mantle catches, warm, and a pool of light opens on the snow. But
// gas is dear: a lamp burns most of a round and then gutters and goes out, just before he comes back to it, so he never
// stops. His footprints fill in behind him.
// Click a lamp to blow it out; he'll light it again when he gets there. Drag to look round, right-drag (or shift-drag, or
// two fingers) to walk over the ground, wheel or pinch to go towards what you're looking at, WASD / arrows to walk, Q / E
// to rise and sink: the camera is yours until you double-click (or press Esc), when it glides back to the tour.
import { go, THREE, C, U, TAU, REC, pointer } from '../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BLD, ROADS, PATHS, FENCES, RAILS, AREAS, POI, TREES } from './15.park.js'

// ---- the kit: seeded randomness and noise, a geometry bag (merged per material), a hand-held camera rig, shader snow that
//      loops with the piece, soft glow sprites, a night sky, vertex paint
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

const N = 15, LOOP = 45, RL = 13, RW = 11.6

go('lamplighter', ({ scene, camera, renderer }) => {
  camera.far = 900, camera.updateProjectionMatrix()
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFSoftShadowMap)
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.1)), (scene.environmentIntensity = 0.08)
  // an overcast night, snowing: no moon, the cloud lit from below by the town (St Albans lies to the west)
  scene.fog = new THREE.FogExp2(0x262228, 0.011)
  const sky0 = new THREE.DirectionalLight(0x8a90b0, 0.3); sky0.position.set(-12, 40, 18), (sky0.castShadow = true), sky0.shadow.mapSize.set(2048, 2048)
  Object.assign(sky0.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 5, far: 100 }), (sky0.shadow.bias = -0.0004), (sky0.shadow.normalBias = 0.04)
  scene.add(sky0, new THREE.HemisphereLight(0x5e5052, 0x2a2a34, 1.6))
  sky(scene, { r: 420, top: 0x121016, horizon: 0x3e3234, glow: 0x3a2a20, gdir: [-1, 0.12, 0.3], stars: 0 })

  const sn = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), iron = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.5, metalness: 0.7 })
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.85 })
  const snowC = new THREE.Color(0x5c6478), snowHi = snowC.clone().multiplyScalar(1.14), trod = new THREE.Color(0x3e404c), tc = new THREE.Color()
  const snowy = (g, k = 1) => paint(g, (c, x, y, z) => c.copy(snowC).multiplyScalar(k * (1.04 + 0.08 * hash(Math.round(x * 7) + Math.round(z * 5) * 13 + Math.round(y * 9) * 7))))

  // the ground: snow, gently uneven, trodden down along his ring
  const hgt = (x, z) => { const r = Math.hypot(x, z); return 0.1 * fbm2(x * 0.04, z * 0.04) + 0.06 * fbm2(x * 0.25, z * 0.25) - 0.08 * Math.exp(-(((r - RW) / 0.7) ** 2)) }
  // a snow that glints: here and there a crystal catches the light, and which ones changes as the eye moves
  const glint = m => { m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; float gh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          vec3 vd = normalize(cameraPosition - vWP); float g = gh(floor(vWP * 38.) + floor(vd * 14.));
          float d = length(cameraPosition - vWP); gl_FragColor.rgb += vec3(.9, .95, 1.) * step(.9965, g) * smoothstep(40., 4., d) * (.25 + 2.5 * dot(gl_FragColor.rgb, vec3(.33)));`)
    }, (m.customProgramCacheKey = () => 'snow-glint'); return m }
  const gsn = glint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }))
  {
    const inner = new THREE.RingGeometry(0.01, 34, 180, 70).rotateX(-Math.PI / 2), q = inner.attributes.position
    for (let i = 0; i < q.count; i++) q.setY(i, hgt(q.getX(i), q.getZ(i)))
    inner.computeVertexNormals(), paint(inner, (c, x, y, z) => { const r = Math.hypot(x, z), ring = Math.exp(-(((r - RW) / 0.6) ** 2)); c.copy(snowC).lerp(trod, ring * 0.7).multiplyScalar(0.94 + 0.12 * fbm2(x * 0.7, z * 0.7)) })
    const outer = new THREE.PlaneGeometry(760, 760, 190, 190).rotateX(-Math.PI / 2), o = outer.attributes.position
    for (let i = 0; i < o.count; i++) { const x = o.getX(i), z = o.getZ(i), r = Math.hypot(x, z); o.setY(i, hgt(x, z) - 0.02 - 0.5 * (1 - smooth((r - 29) / 4))) }
    outer.computeVertexNormals(), paint(outer, (c, x, y, z) => c.copy(snowC).multiplyScalar(0.94 + 0.12 * fbm2(x * 0.3, z * 0.3)))
    for (const g of [inner, outer]) { const m = new THREE.Mesh(g, gsn); m.receiveShadow = true, scene.add(m) }
  }

  const B = bag()
  const box = (w, h, d, mat, m) => B.add(mat === sn ? snowy(new THREE.BoxGeometry(w, h, d)) : new THREE.BoxGeometry(w, h, d), mat, m)
  const tint = (g, hex) => paint(g, c => c.set(hex))
  const poly = f => { const p = []; for (let i = 0; i < f.length; i += 2) p.push([f[i], f[i + 1]]); return p }
  const axes = f => { // centre, long axis, half-lengths of a footprint
    const p = poly(f), n = p.length, cx = p.reduce((s, q) => s + q[0], 0) / n, cz = p.reduce((s, q) => s + q[1], 0) / n
    let xx = 0, xz = 0, zz = 0; for (const [x, z] of p) (xx += (x - cx) ** 2), (xz += (x - cx) * (z - cz)), (zz += (z - cz) ** 2)
    const a = 0.5 * Math.atan2(2 * xz, xx - zz), ux = Math.cos(a), uz = Math.sin(a); let lu = 0, lv = 0
    for (const [x, z] of p) (lu = Math.max(lu, Math.abs((x - cx) * ux + (z - cz) * uz))), (lv = Math.max(lv, Math.abs(-(x - cx) * uz + (z - cz) * ux)))
    return { cx, cz, ux, uz, lu, lv, a }
  }
  const onA = (A, u, v) => [A.cx + A.ux * u - A.uz * v, A.cz + A.uz * u + A.ux * v]
  const place = (x, z, ang = 0) => M(x, hgt(x, z), z, 0, -ang, 0)

  // ---- roads and paths: strips laid on the snow. Roads ploughed to grey slush with dark wheel ruts and banks of
  //      thrown-up snow along both kerbs; the park paths trodden into blue-grey troughs
  const ribM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const resample = (f, step) => { const P = []; for (let i = 0; i < f.length - 2; i += 2) { const ax = f[i], az = f[i + 1], bx = f[i + 2], bz = f[i + 3], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step)); for (let k = 0; k < n; k++) P.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]) } P.push([f[f.length - 2], f[f.length - 1]]); return P }
  const ribbon = (f, cross, lift) => {
    const P = resample(f, 2), pos = [], col = [], idx = [], m = cross.length
    P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; (tx /= l), (tz /= l)
      for (const [o, h, c] of cross) { const x = p[0] - tz * o, z = p[1] + tx * o, j = hash(i * 7.3 + o * 3.1); pos.push(x, hgt(x, z) + lift + h * (0.8 + 0.4 * j), z), col.push(c.r * (0.95 + 0.1 * j), c.g * (0.95 + 0.1 * j), c.b * (0.95 + 0.1 * j)) } })
    for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, c = a + m, d = c + 1; idx.push(a, b, c, b, d, c) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)), g.setIndex(idx), g.computeVertexNormals(); return g
  }
  {
    const S = snowC.clone().multiplyScalar(1.05), K = new THREE.Color(0x3a3c46), R0 = new THREE.Color(0x3a3c44), RUT = new THREE.Color(0x202228), T1 = new THREE.Color(0x4a4e5e), T2 = new THREE.Color(0x3a3d4a)
    ROADS.forEach(([w, f], i) => {
      const h = w / 2, lanes = w > 5 ? [-h / 2, h / 2] : [0]
      const cross = [[-h - 1.7, 0, S], [-h - 0.8, 0.55, S], [-h - 0.15, 0.15, S], [-h, 0.02, K]]
      lanes.forEach((c, k) => { cross.push([c - 0.8, 0, RUT], [c, 0, R0], [c + 0.8, 0, RUT]); if (k < lanes.length - 1) cross.push([(c + lanes[k + 1]) / 2, 0.01, K]) })
      cross.push([h, 0.02, K], [h + 0.15, 0.15, S], [h + 0.8, 0.55, S], [h + 1.7, 0, S])
      B.add(ribbon(f, cross, 0.03 + 0.003 * (i % 7)), ribM)
    })
    PATHS.forEach(([w, f], i) => { const h = w / 2; B.add(ribbon(f, [[-h - 0.4, 0, S], [-h, 0, T1], [-0.3, -0.02, T2], [0.3, -0.02, T2], [h, 0, T1], [h + 0.4, 0, S]], 0.02 + 0.002 * (i % 5)), ribM) })
    RAILS.forEach(f => B.add(ribbon(f, [[-2.2, 0, S], [-1.6, 0.02, T2], [-0.78, 0.05, RUT], [-0.7, 0.03, S], [0.7, 0.03, S], [0.78, 0.05, RUT], [1.6, 0.02, T2], [2.2, 0, S]], 0.03), ribM))
  }

  // ---- the buildings: each an oriented block of brick (red, yellow stock, a few rendered) with rows of sash windows,
  //      dark tonight; slate roofs deep in snow, chimney stacks capped with it; a pavilion, stands, a church
  const fac = (() => {
    const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), x = c.getContext('2d')
    x.fillStyle = '#d8d4cc', x.fillRect(0, 0, 128, 128)
    for (let r = 0; r < 32; r++) for (let k = 0; k < 9; k++) { x.fillStyle = `rgba(${90 + ((r * 31 + k * 17) % 40)},${70 + ((r * 13 + k * 29) % 30)},60,.18)`, x.fillRect(((k * 16 + (r % 2) * 8) % 136) - 8, r * 4, 15, 3) }
    x.fillStyle = '#e8e4dc', x.fillRect(36, 14, 56, 6), x.fillRect(34, 98, 60, 6)
    x.fillStyle = '#c8c2b8', x.fillRect(38, 20, 52, 78), x.fillStyle = '#0c1016', x.fillRect(42, 24, 44, 70)
    x.fillStyle = '#c8c2b8', x.fillRect(42, 56, 44, 4), x.fillRect(62, 24, 4, 70)
    x.fillStyle = 'rgba(60,40,40,.5)', x.fillRect(42, 24, 10, 70), x.fillRect(76, 24, 10, 70)
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping, (t.colorSpace = THREE.SRGBColorSpace), (t.anisotropy = 4); return t
  })()
  const wallM = new THREE.MeshStandardMaterial({ map: fac, vertexColors: true, roughness: 0.9 }), roofM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
  const BRICK = [0x7a3e30, 0x8a4a36, 0x6e3a2e, 0x8e7a5a, 0x9a8a6a, 0xa09c92, 0x7a4434]
  const facade = (w, H, d, col) => { const g = new THREE.BoxGeometry(w, H, d), uv = g.attributes.uv; for (let i = 0; i < 24; i++) { const f = i >> 2; if (f === 2 || f === 3) uv.setXY(i, 0.02, 0.02); else uv.setXY(i, (uv.getX(i) * (f < 2 ? d : w)) / 3.4, (uv.getY(i) * H) / 2.9) } return tint(g, col) }
  const gable = (L, S, rise, brick) => { // ridge along x, overhang at the eaves; snow on the slopes, brick in the gables
    const o = 0.35, x0 = -L / 2 - 0.15, x1 = L / 2 + 0.15, z0 = -S / 2 - o, z1 = S / 2 + o, e = -o * (rise / (S / 2))
    const p = [x0, e, z0, x1, e, z0, x1, rise, 0, x0, e, z0, x1, rise, 0, x0, rise, 0, x1, e, z1, x0, e, z1, x0, rise, 0, x1, e, z1, x0, rise, 0, x1, rise, 0,
      -L / 2, 0, -S / 2, -L / 2, 0, S / 2, -L / 2, rise, 0, L / 2, 0, S / 2, L / 2, 0, -S / 2, L / 2, rise, 0]
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.computeVertexNormals()
    return paint(g, (c, x, y, z, nx, ny) => (Math.abs(nx) > 0.9 ? c.set(brick) : c.copy(snowHi).multiplyScalar(y < 0.05 ? 0.72 : 0.92 + 0.08 * hash(Math.round(x * 3)))))
  }
  const stadium = AREAS.stadium && axes(AREAS.stadium[0]), cricket = axes(AREAS.pitch_cricket[0])
  seed(23)
  for (const [x, z, w, d, a, lv, roof, kind] of BLD) {
    const brick = BRICK[Math.floor(hash(x * 0.37 + z * 1.13) * BRICK.length)], H = kind === 1 ? 3.4 : lv * 2.9 + 0.6, T = (px, py, pz, ry = 0) => place(x, z, a).multiply(M(px, py, pz, 0, ry, 0))
    if (kind === 3) { // a football stand: back wall, raked terrace, a roof sloping down to the pitch
      const s = stadium && (stadium.cx - x) * -Math.sin(a) + (stadium.cz - z) * Math.cos(a) > 0 ? 1 : -1
      B.add(facade(w, H, 0.4, 0x5a5650), wallM, T(0, H / 2, -s * (d / 2 - 0.2)))
      for (let k = 0; k < 5; k++) box(w - 0.6, 0.5 + k * 0.9, d / 6, stone, T(0, (0.5 + k * 0.9) / 2, s * (d / 2 - (d / 6) * (k + 0.5)))), box(w - 0.6, 0.14, d / 6, sn, T(0, 0.5 + k * 0.9 + 0.05, s * (d / 2 - (d / 6) * (k + 0.5))))
      const g = snowy(new THREE.BoxGeometry(w + 0.6, 0.3, d + 1.5)); g.rotateX(s * 0.12), B.add(g, roofM, T(0, H + 0.3, s * 0.4))
      for (let k = -2; k <= 2; k++) box(0.25, H, 0.25, iron, T((k * w) / 5, H / 2, s * (d / 2 + 0.3)))
      continue
    }
    B.add(facade(w, H, d, kind === 1 ? 0xc8c0a8 : brick), wallM, T(0, H / 2, 0))
    if (roof === 0) { box(w + 0.1, 0.28, d + 0.1, sn, T(0, H + 0.14, 0)); continue }
    const L = Math.max(w, d), Sx = Math.min(w, d), turn = w >= d ? 0 : Math.PI / 2
    if (kind === 1) { // the cricket pavilion: hipped roof, a veranda facing the field, a little clock turret
      B.add(snowy(new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4).scale((w + 1.4) / Math.SQRT2, 2.6, (d + 1.4) / Math.SQRT2)), roofM, T(0, H + 1.3, 0))
      const s = (cricket.cx - x) * -Math.sin(a) + (cricket.cz - z) * Math.cos(a) > 0 ? 1 : -1
      B.add(snowy(new THREE.BoxGeometry(w, 0.16, 2.6).rotateX(s * 0.18)), roofM, T(0, H - 0.4, s * (d / 2 + 1.3)))
      for (let k = 0; k <= 6; k++) B.add(tint(new THREE.BoxGeometry(0.16, H - 0.5, 0.16), 0xc8c0a8), stone, T(-w / 2 + (k * w) / 6, (H - 0.5) / 2, s * (d / 2 + 2.4)))
      B.add(facade(1.6, 1.6, 1.6, 0xc8c0a8), wallM, T(0, H + 2.4, 0)), B.add(snowy(new THREE.ConeGeometry(1.25, 1.4, 4).rotateY(Math.PI / 4)), roofM, T(0, H + 3.9, 0))
      continue
    }
    const rise = (Sx / 2) * (roof === 2 ? 1.5 : 0.85)
    B.add(gable(L, Sx, rise, brick), roofM, T(0, H, 0, turn))
    if (kind === 4 && w * d > 300) { // the church tower and spire
      B.add(facade(5, H + 9, 5, brick), wallM, T(-w / 2 + 2.5, (H + 9) / 2, 0)), B.add(snowy(new THREE.ConeGeometry(3.4, 11, 8)), roofM, T(-w / 2 + 2.5, H + 9 + 5.5, 0))
    }
    if (kind === 0 && L > 5) for (const f of L > 11 ? [-0.32, 0.32] : [hash(x) > 0.5 ? 0.3 : -0.3]) {
      const cx = f * L, ch = rise + 1.0
      B.add(tint(new THREE.BoxGeometry(0.7, ch, 1.3), brick), stone, T(0, 0, 0, turn).multiply(M(cx, H + ch / 2, 0)))
      B.add(snowy(new THREE.BoxGeometry(0.78, 0.14, 1.38)), roofM, T(0, 0, 0, turn).multiply(M(cx, H + ch + 0.07, 0)))
      for (const pz of [-0.35, 0, 0.35]) B.add(tint(new THREE.CylinderGeometry(0.1, 0.12, 0.4, 6), 0x7a4a3a), stone, T(0, 0, 0, turn).multiply(M(cx, H + ch + 0.3, pz)))
    }
  }

  // ---- fences: the park's iron railings, chain-link round the pitches, brick walls and hedges along the gardens
  const bars = (w, h, draw) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'); draw(x); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t }
  const railM = new THREE.MeshStandardMaterial({ color: 0x14181a, roughness: 0.5, metalness: 0.6, alphaTest: 0.5, side: THREE.DoubleSide,
    map: bars(64, 128, x => { x.fillStyle = '#fff'; for (let k = 0; k < 4; k++) { x.fillRect(k * 16 + 6, 10, 4, 118); x.beginPath(), x.moveTo(k * 16 + 4, 12), x.lineTo(k * 16 + 8, 0), x.lineTo(k * 16 + 12, 12), x.fill() } x.fillRect(0, 18, 64, 5), x.fillRect(0, 108, 64, 5) }) })
  const meshM = new THREE.MeshStandardMaterial({ color: 0x1a2420, roughness: 0.6, metalness: 0.4, alphaTest: 0.4, side: THREE.DoubleSide,
    map: bars(128, 128, x => { x.strokeStyle = 'rgba(255,255,255,.7)', (x.lineWidth = 1.5); for (let k = -128; k < 256; k += 10) x.beginPath(), x.moveTo(k, 0), x.lineTo(k + 128, 128), x.moveTo(k, 128), x.lineTo(k + 128, 0), x.stroke(); x.fillStyle = '#fff', x.fillRect(0, 0, 7, 128), x.fillRect(0, 0, 128, 5) }) })
  const hedgeM = new THREE.MeshStandardMaterial({ color: 0x18221a, roughness: 0.95 })
  const segs = f => { const s = []; for (let i = 0; i < f.length - 2; i += 2) { const ax = f[i], az = f[i + 1], bx = f[i + 2], bz = f[i + 3], L = Math.hypot(bx - ax, bz - az); if (L > 0.2) s.push({ x: (ax + bx) / 2, z: (az + bz) / 2, L, a: Math.atan2(bz - az, bx - ax) }) } return s }
  const strip = (s, h, period, mat) => { const g = new THREE.PlaneGeometry(s.L, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * s.L) / period); B.add(g, mat, place(s.x, s.z, s.a).multiply(M(0, h / 2, 0))) }
  for (const [k, f] of FENCES) {
    const closed = f[0] === f[f.length - 2] && f[1] === f[f.length - 1], S = segs(f), len = S.reduce((t, s) => t + s.L, 0)
    for (const s of S) {
      if (k === 0) closed && len < 520 ? strip(s, 3.4, 3, meshM) : strip(s, 1.7, 0.6, railM)
      else if (k === 1) B.add(tint(new THREE.BoxGeometry(s.L, 1.5, 0.35), 0x6e3a2e), stone, place(s.x, s.z, s.a).multiply(M(0, 0.75, 0))), B.add(snowy(new THREE.CapsuleGeometry(0.2, s.L, 3, 6).rotateZ(Math.PI / 2).scale(1, 0.55, 1.1)), sn, place(s.x, s.z, s.a).multiply(M(0, 1.54, 0)))
      else B.add(new THREE.BoxGeometry(s.L, 1.7, 1.2), hedgeM, place(s.x, s.z, s.a).multiply(M(0, 0.85, 0))), B.add(snowy(new THREE.CapsuleGeometry(0.62, s.L, 3, 8).rotateZ(Math.PI / 2).scale(1, 0.3, 1)), sn, place(s.x, s.z, s.a).multiply(M(0, 1.72, 0)))
    }
  }
  // the gate piers where the paths come in through the railings
  {
    const park = AREAS.park[0], edges = segs(park)
    for (const [x, z] of POI.gates) {
      let best = null, bd = 6; for (const s of edges) { const dx = x - s.x, dz = z - s.z, t = clamp((dx * Math.cos(s.a) + dz * Math.sin(s.a)) / s.L + 0.5), px = s.x + (t - 0.5) * s.L * Math.cos(s.a), pz = s.z + (t - 0.5) * s.L * Math.sin(s.a), dd = Math.hypot(x - px, z - pz); if (dd < bd) (bd = dd), (best = s) }
      if (!best) continue
      for (const o of [-1.9, 1.9]) { const px = x + Math.cos(best.a) * o, pz = z + Math.sin(best.a) * o; B.add(tint(new THREE.BoxGeometry(0.7, 2.3, 0.7), 0x6e3a2e), stone, place(px, pz, best.a).multiply(M(0, 1.15, 0))), B.add(tint(new THREE.BoxGeometry(0.86, 0.16, 0.86), 0x8a8478), stone, place(px, pz, best.a).multiply(M(0, 2.36, 0))), B.add(snowy(new THREE.SphereGeometry(0.42, 10, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.4, 1)), sn, place(px, pz, best.a).multiply(M(0, 2.43, 0))) }
    }
  }

  // ---- the grounds: sightscreens at the ends of the cricket field, goals and floodlight pylons at the football ground,
  //      floodlights and nets by the hockey pitch, the playground's climbing frame and swings, the drinking fountain
  for (const e of [-1, 1]) { const [x, z] = onA(cricket, e * (cricket.lu - 6), 0); B.add(tint(new THREE.BoxGeometry(0.2, 4.4, 8), 0x8a9098), stone, place(x, z, cricket.a).multiply(M(0, 2.6, 0))), box(0.4, 0.16, 8.1, sn, place(x, z, cricket.a).multiply(M(0, 4.86, 0))); for (const o of [-3, 3]) box(0.2, 0.6, 0.2, iron, place(x, z, cricket.a).multiply(M(0.3, 0.3, o))) }
  const pylon = (x, z, h, ang) => { B.add(new THREE.CylinderGeometry(0.22, 0.45, h, 8), iron, place(x, z).multiply(M(0, h / 2, 0))); B.add(new THREE.BoxGeometry(3.2, 1.8, 0.4), iron, place(x, z, ang).multiply(M(0, h + 0.6, 0, -0.35, 0, 0))); box(3.3, 0.12, 0.7, sn, place(x, z, ang).multiply(M(0, h + 1.55, -0.3))) }
  if (stadium) {
    for (const e of [-1, 1]) { const [x, z] = onA(stadium, e * Math.min(50, stadium.lu - 8), 0), T = place(x, z, stadium.a + Math.PI / 2); for (const o of [-3.66, 3.66]) B.add(tint(new THREE.CylinderGeometry(0.06, 0.06, 2.44, 8), 0x9aa0a8), stone, T.clone().multiply(M(o, 1.22, 0))); B.add(tint(new THREE.CylinderGeometry(0.06, 0.06, 7.32, 8).rotateZ(Math.PI / 2), 0x9aa0a8), stone, T.clone().multiply(M(0, 2.44, 0))), box(7.4, 0.06, 0.12, sn, T.clone().multiply(M(0, 2.52, 0))) }
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const [x, z] = onA(stadium, u * Math.min(46, stadium.lu - 4), v * Math.min(40, stadium.lv - 2)); pylon(x, z, 22, Math.atan2(stadium.cz - z, stadium.cx - x) - Math.PI / 2) }
  }
  if (AREAS.pitch_tennis) { const A = axes(AREAS.pitch_tennis[0]); for (const u of [-0.9, 0, 0.9]) for (const v of [-1, 1]) { const [x, z] = onA(A, u * A.lu * 0.7, v * (A.lv * 0.55)); pylon(x, z, 13, Math.atan2(A.cz - z, A.cx - x) - Math.PI / 2) } }
  if (AREAS.pitch_cricket_nets) { const A = axes(AREAS.pitch_cricket_nets[0]); for (let k = -1; k <= 1; k++) for (const u of [-1, 1]) { const [x, z] = onA(A, u * Math.min(A.lu, 14), k * 3.2); B.add(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), iron, place(x, z).multiply(M(0, 1.6, 0))) } for (let k = -1; k <= 1; k++) { const [x, z] = onA(A, 0, k * 3.2); strip({ x, z, L: 2 * Math.min(A.lu, 14), a: A.a }, 3.2, 3, meshM) } }
  if (AREAS.pitch_basketball) { const A = axes(AREAS.pitch_basketball[0]); for (const e of [-1, 1]) { const [x, z] = onA(A, e * (A.lu - 1), 0); B.add(new THREE.CylinderGeometry(0.07, 0.07, 3.3, 8), iron, place(x, z).multiply(M(0, 1.65, 0))), B.add(tint(new THREE.BoxGeometry(0.06, 1.05, 1.8), 0x8a9098), stone, place(x, z, A.a).multiply(M(-e * 0.3, 3.3, 0))), box(0.1, 0.06, 1.8, sn, place(x, z, A.a).multiply(M(-e * 0.3, 3.85, 0))) } }
  for (const f of AREAS.platform || []) { const A = axes(f); B.add(tint(new THREE.BoxGeometry(2 * A.lu, 0.9, 2 * A.lv), 0x5a5856), stone, place(A.cx, A.cz, A.a).multiply(M(0, 0.45, 0))), box(2 * A.lu, 0.1, 2 * A.lv - 0.2, sn, place(A.cx, A.cz, A.a).multiply(M(0, 0.95, 0))) }
  {
    const A = axes(AREAS.playground[0]), W = new THREE.MeshStandardMaterial({ color: 0x5a3e2a, roughness: 0.85 }), T = (u, v, px = 0, py = 0, pz = 0, ry = 0) => { const [x, z] = onA(A, u, v); return place(x, z, A.a).multiply(M(px, py, pz, 0, ry, 0)) }
    // the climbing frame: four posts, a deck, a little pitched roof, a slide off one side
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.add(new THREE.BoxGeometry(0.14, 3.4, 0.14), W, T(-8, 6, px, 1.7, pz))
    B.add(new THREE.BoxGeometry(2.2, 0.12, 2.2), W, T(-8, 6, 0, 1.5, 0)), box(2.1, 0.1, 2.1, sn, T(-8, 6, 0, 1.6, 0)), B.add(gable(2.2, 2.2, 0.9, 0x5a3e2a), roofM, T(-8, 6, 0, 3.4, 0))
    const sl = new THREE.BoxGeometry(3.6, 0.06, 0.6); B.add(tint(sl, 0x3a5a6a), stone, T(-8, 6, 2.6, 0.78, 0).multiply(M(0, 0, 0, 0, 0, -0.42))), B.add(snowy(new THREE.BoxGeometry(3.6, 0.05, 0.5)), sn, T(-8, 6, 2.6, 0.84, 0).multiply(M(0, 0, 0, 0, 0, -0.42)))
    // the swings: two A-frames, a beam, two seats on chains
    for (const e of [-2.1, 2.1]) for (const s of [-1, 1]) B.add(new THREE.BoxGeometry(0.12, 2.8, 0.12), W, T(6, -4, e, 1.35, s * 0.55).multiply(M(0, 0, 0, s * 0.38, 0, 0)))
    B.add(new THREE.BoxGeometry(4.5, 0.16, 0.16), W, T(6, -4, 0, 2.65, 0)), box(4.5, 0.08, 0.14, sn, T(6, -4, 0, 2.76, 0))
    for (const e of [-0.9, 0.9]) { for (const s of [-0.2, 0.2]) B.add(new THREE.CylinderGeometry(0.01, 0.01, 2.1, 4), iron, T(6, -4, e + s, 1.6, 0)); B.add(tint(new THREE.BoxGeometry(0.5, 0.05, 0.2), 0x202020), stone, T(6, -4, e, 0.55, 0)), box(0.5, 0.05, 0.2, sn, T(6, -4, e, 0.59, 0)) }
    // springers and a roundabout
    for (const [u, v, c] of [[-2, -6, 0x8a3a2a], [1, -9, 0x3a6a4a]]) B.add(tint(new THREE.CapsuleGeometry(0.22, 0.5, 4, 8).rotateZ(Math.PI / 2), c), stone, T(u, v, 0, 0.6, 0)), box(0.3, 0.06, 0.2, sn, T(u, v, 0, 0.84, 0))
    B.add(tint(new THREE.CylinderGeometry(1.4, 1.4, 0.12, 20), 0x5a5a5a), stone, T(-4, 12, 0, 0.35, 0)), B.add(snowy(new THREE.CylinderGeometry(1.36, 1.36, 0.08, 20)), sn, T(-4, 12, 0, 0.45, 0))
  }
  if (POI.fountain) { // the Victorian drinking fountain by the Hatfield Road gate: granite steps, a pedestal with basins, a column and an urn
    const [x, z] = POI.fountain, T = (py, sx = 1) => place(x, z).multiply(M(0, py, 0))
    for (const [w, h, y] of [[2.8, 0.25, 0.12], [2.2, 0.25, 0.37], [1.2, 1.3, 1.15], [0.6, 1.4, 2.5], [0.9, 0.2, 3.3]]) B.add(tint(new THREE.BoxGeometry(w, h, w), 0x6a686c), stone, T(y)), box(w + 0.04, 0.08, w + 0.04, sn, T(y + h / 2 + 0.03))
    for (let k = 0; k < 4; k++) B.add(tint(new THREE.SphereGeometry(0.4, 12, 6, 0, TAU, Math.PI / 2, Math.PI / 2), 0x5a585c), stone, place(x, z, (k * Math.PI) / 2).multiply(M(0.75, 0.9, 0)))
    B.add(tint(new THREE.SphereGeometry(0.4, 14, 10).scale(1, 1.3, 1), 0x6a686c), stone, T(3.8)), B.add(snowy(new THREE.SphereGeometry(0.36, 12, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.5, 1)), sn, T(4.2))
  }

  // ---- the trees: old London planes and limes, bare, every branch carrying a line of snow along its top; the bark of
  //      the planes flaking in patches. Six grown templates, instanced round the park and along the streets
  const treeM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
  const grow = (sd, s, spread) => {
    seed(sd); const parts = [], UP = V(0, 1, 0), b1 = new THREE.Color(0x4a4638), b2 = new THREE.Color(0x6a6650), b3 = new THREE.Color(0x2e2c26), treeSnow = snowHi.clone().multiplyScalar(1.25)
    const br = (p, d, l, r, lv) => {
      const g = new THREE.CylinderGeometry(r * 0.68, r, l, lv < 2 ? 9 : lv < 4 ? 5 : 3, lv < 2 ? 4 : 1, true).translate(0, l / 2, 0)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d)).translate(p.x, p.y, p.z)
      const flat = 1 - Math.abs(d.y) * 0.5
      paint(g, (c, x, y, z, nx, ny) => { const m = fbm2(x * 1.7 + y * 0.6, z * 1.7 - y * 0.9); c.copy(b3).lerp(m > 0.55 ? b2 : b1, lv < 2 ? 0.6 + 0.4 * smooth((m - 0.3) * 3) : 0.7); const k = smooth((ny - 0.12) / 0.4) * flat * (lv < 1 ? 0.55 : 1); c.lerp(treeSnow, k) })
      parts.push(g)
      if (lv >= 5) return
      const e = p.clone().addScaledVector(d, l), n = lv === 0 ? 4 : lv < 4 ? 3 : 2
      for (let k = 0; k < n; k++) { const a = rr(TAU), nd = d.clone().multiplyScalar(lv === 0 ? 0.9 : 1.15).add(V(Math.cos(a) * spread, rr(0.15, 0.75), Math.sin(a) * spread)).normalize(); br(e.clone().addScaledVector(d, -l * rr(0, 0.25) * (lv > 0 ? 1 : 0)), nd, l * rr(0.62, 0.8), r * 0.64, lv + 1) }
    }
    br(V(0, -0.3, 0), V(0, 1, 0), 4.2 * s, 0.4 * s, 0)
    return mergeGeometries(parts)
  }
  const KINDS = [grow(3, 1.0, 1.1), grow(5, 1.0, 1.25), grow(8, 0.95, 0.95), grow(11, 1.05, 1.15), grow(13, 0.7, 0.8), grow(17, 0.65, 0.9)]
  {
    const by = KINDS.map(() => []), Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler()
    TREES.forEach(([x, z, t], i) => { if (Math.hypot(x, z) < 20) return; const k = t === 2 ? 4 + (i % 2) : i % 4, s = t === 2 ? 1.1 + 0.35 * hash(i) : 1.5 + 0.7 * hash(i + 0.5); by[k].push(Mx.clone().compose(V(x, hgt(x, z) - 0.05, z), Q.setFromEuler(E.set(0, hash(i * 3.1) * TAU, 0)), V(s, s * (0.9 + 0.2 * hash(i * 1.7)), s))) })
    KINDS.forEach((g, k) => { if (!by[k].length) return; const m = new THREE.InstancedMesh(g, treeM, by[k].length); by[k].forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = m.receiveShadow = true, scene.add(m) })
  }

  // ---- the bandstand: an octagon of cast iron on a low brick plinth; green columns with the city's arms (a gold saltire
  //      on blue) on their bases, scrolled brackets and roundels under the eaves, a white bell-cast roof with a finial.
  //      Tonight a thick quilt of snow on the roof with a rounded lip at the eaves and icicles under it; a white line along
  //      the top of every arch, bracket and roundel; caps on the capitals and bases; drifts banked against the plinth
  {
    const GREEN = new THREE.Color(0x14463e)
    const green = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.3 }), soffit = new THREE.MeshStandardMaterial({ color: 0x585c5c, roughness: 0.85, side: THREE.DoubleSide })
    const G = (g, m = null) => B.add(paint(m ? g.applyMatrix4(m) : g, (c, x, y, z, nx, ny) => c.copy(GREEN).lerp(snowHi, smooth((ny - 0.55) / 0.3))), green)
    const arms = (() => { const c = document.createElement('canvas'); c.width = 64, (c.height = 80); const x = c.getContext('2d'); x.fillStyle = '#1a1c20', x.fillRect(0, 0, 64, 80)
      x.beginPath(), x.moveTo(6, 6), x.lineTo(58, 6), x.lineTo(58, 44), x.quadraticCurveTo(58, 68, 32, 76), x.quadraticCurveTo(6, 68, 6, 44), x.closePath(), (x.fillStyle = '#1a3272'), x.fill(), x.save(), x.clip()
      x.strokeStyle = '#b08a24', (x.lineWidth = 11), x.beginPath(), x.moveTo(4, 4), x.lineTo(60, 76), x.moveTo(60, 4), x.lineTo(4, 76), x.stroke(), x.restore()
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }) })()
    const PH = 0.45, RC = 4.3, E = PH + 3.25, dir = k => [Math.sin((k * TAU) / 8), Math.cos((k * TAU) / 8)]
    // the plinth: brick sides, a concrete floor that stays dry under the roof, a rim of snow where the eaves don't reach
    B.add(paint(new THREE.CylinderGeometry(5.0, 5.08, PH, 8, 1).toNonIndexed(), (c, x, y, z, nx, ny) => (ny > 0.5 ? c.set(0x5a646c) : c.set(0x4e2a22))), stone, M(0, PH / 2, 0))
    B.add(paint(new THREE.CylinderGeometry(5.12, 5.12, 0.09, 8, 1).toNonIndexed(), (c, x, y, z, nx, ny) => (ny > 0.5 ? c.set(0x5a646c) : c.set(0x48241c))), stone, M(0, PH - 0.02, 0))
    B.add(snowy(new THREE.RingGeometry(4.55, 5.16, 8, 3).rotateX(-Math.PI / 2)), sn, M(0, PH + 0.04, 0))
    // drifts against the plinth, deeper on the side the wind came from (north-east)
    {
      const n = 96, rows = [[5.08, PH + 0.02], [5.4, PH * 0.75], [5.9, PH * 0.4], [6.6, 0.08], [7.2, -0.06]], pos = [], idx = []
      for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, wind = 0.55 + 0.45 * Math.max(0, Math.cos(a - 2.4)), oct = Math.cos(TAU / 16) / Math.cos((a % (TAU / 8)) - TAU / 16), j = 0.85 + 0.3 * fbm2(Math.cos(a) * 3, Math.sin(a) * 3)
        rows.forEach(([r, h], k) => { const rr2 = k === 0 ? r * oct : r * oct + (r - 5.08) * (wind * j - 0.6), x = Math.sin(a) * rr2, z = Math.cos(a) * rr2; pos.push(x, k === rows.length - 1 ? hgt(x, z) - 0.04 : Math.max(hgt(x, z) + 0.02, h * (k === 0 ? 1 : wind * j)), z) }) }
      for (let i = 0; i < n; i++) for (let k = 0; k < rows.length - 1; k++) { const a = i * rows.length + k, b = a + 1, c = a + rows.length, d = c + 1; idx.push(a, b, c, b, d, c) }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setIndex(idx), g.computeVertexNormals(); B.add(snowy(g.toNonIndexed()), gsn)
    }
    seed(41); const icicle = new THREE.MeshStandardMaterial({ color: 0x8aa0b4, roughness: 0.15, transparent: true, opacity: 0.8 })
    for (let k = 0; k < 8; k++) {
      const [sx, sz] = dir(k), a = (k * TAU) / 8, X = RC * sx, Z = RC * sz
      // a column: a stout base with the arms on it, a slim shaft with a ring, a flared capital, a scroll out to the eaves
      G(new THREE.CylinderGeometry(0.2, 0.23, 1.0, 14), M(X, PH + 0.5, Z)), G(new THREE.CylinderGeometry(0.25, 0.25, 0.08, 14), M(X, PH + 0.04, Z)), G(new THREE.CylinderGeometry(0.24, 0.2, 0.08, 14), M(X, PH + 1.02, Z))
      B.add(snowy(new THREE.SphereGeometry(0.23, 14, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.32, 1)), sn, M(X, PH + 1.06, Z))
      B.add(new THREE.PlaneGeometry(0.24, 0.3), arms, M(X + sx * 0.212, PH + 0.6, Z + sz * 0.212, 0, a, 0))
      G(new THREE.CylinderGeometry(0.07, 0.085, 2.1, 10), M(X, PH + 2.1, Z)), G(new THREE.TorusGeometry(0.09, 0.025, 6, 12).rotateX(Math.PI / 2), M(X, PH + 1.9, Z))
      G(new THREE.CylinderGeometry(0.17, 0.08, 0.26, 10), M(X, E - 0.12, Z))
      const out = new THREE.QuadraticBezierCurve3(V(X, E - 0.75, Z), V(X + sx * 0.08, E + 0.05, Z + sz * 0.08), V(X + sx * 1.05, E + 0.12, Z + sz * 1.05))
      G(new THREE.TubeGeometry(out, 14, 0.032, 6)), G(new THREE.TorusGeometry(0.13, 0.024, 8, 16), M(X + sx * 0.42, E - 0.22, Z + sz * 0.42, 0, a + Math.PI / 2, 0))
      // the bay to the next column: an eaves beam, an arch beneath it, roundels in the spandrels
      const [tx, tz] = dir(k + 1), X2 = RC * tx, Z2 = RC * tz, ma = a + TAU / 16, mr = RC * Math.cos(TAU / 16), side = 2 * RC * Math.sin(TAU / 16)
      G(new THREE.BoxGeometry(side, 0.2, 0.09), M(mr * Math.sin(ma), E - 0.02, mr * Math.cos(ma), 0, ma, 0))
      const arch = new THREE.QuadraticBezierCurve3(V(X, E - 0.75, Z), V((X + X2) / 2, E + 0.51, (Z + Z2) / 2), V(X2, E - 0.75, Z2))
      G(new THREE.TubeGeometry(arch, 28, 0.034, 6))
      for (const f of [0.15, 0.85]) G(new THREE.TorusGeometry(0.14, 0.026, 8, 18), M(lerp(X, X2, f), E - 0.27, lerp(Z, Z2, f), 0, ma, 0))
      for (const f of [0.32, 0.68]) G(new THREE.TorusGeometry(0.07, 0.022, 6, 14), M(lerp(X, X2, f), E - 0.16, lerp(Z, Z2, f), 0, ma, 0))
      // the snow's lip along this edge of the roof, drooping a little, and the icicles hanging from the fascia under it
      const RE = 5.62, ax = RE * sx, az = RE * sz, bx = RE * tx, bz = RE * tz, L = Math.hypot(bx - ax, bz - az)
      B.add(snowy(new THREE.CapsuleGeometry(0.14, L, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.75, 1)), sn, M((ax + bx) / 2, E + 0.06, (az + bz) / 2, 0, ma, 0))
      for (let j = 0; j < 9; j++) { const f = (j + 0.5 + rr(-0.3, 0.3)) / 9, l = Math.pow(rr(), 2) * 0.55 + 0.06, rad = 5.57 - 0.02; B.add(new THREE.ConeGeometry(0.018 + l * 0.05, l, 6).rotateX(Math.PI), icicle, M(lerp(sx, tx, f) * rad, E - 0.18 - l / 2, lerp(sz, tz, f) * rad)) }
    }
    // the roof: shallow at the eaves, steepening to the top; snow lying thick on it, thinning on the steep upper part
    const prof = [[5.55, -0.02], [5.45, 0.14], [4.7, 0.36], [3.8, 0.76], [2.8, 1.32], [1.8, 2.0], [0.9, 2.75], [0.3, 3.25], [0.1, 3.4]].map(([r, y]) => new THREE.Vector2(r, y * 0.55))
    const roof = new THREE.LatheGeometry(prof, 8).toNonIndexed(); roof.computeVertexNormals()
    B.add(tint(roof, 0x8e9294), stone, M(0, E + 0.02, 0))
    const quilt = new THREE.LatheGeometry(prof.map((p, i) => new THREE.Vector2(p.x + 0.04, p.y + (i < 2 ? 0.14 : 0.18 - 0.02 * i))), 32), qp = quilt.attributes.position
    for (let i = 0; i < qp.count; i++) { const x = qp.getX(i), z = qp.getZ(i), r = Math.hypot(x, z), a = Math.atan2(x, z), oct = Math.cos(TAU / 16) / Math.cos((((a % (TAU / 8)) + TAU / 8) % (TAU / 8)) - TAU / 16); qp.setX(i, x * oct), qp.setZ(i, z * oct), qp.setY(i, qp.getY(i) + 0.05 * fbm2(x * 1.3, z * 1.3) * (r / 5.5)) }
    quilt.computeVertexNormals(); B.add(snowy(quilt.toNonIndexed(), 1.08), sn, M(0, E + 0.05, 0))
    const und = new THREE.LatheGeometry(prof, 8).toNonIndexed(); und.computeVertexNormals(); B.add(und, soffit, M(0, E - 0.04, 0))
    B.add(paint(new THREE.CylinderGeometry(5.56, 5.56, 0.24, 8, 1, true).toNonIndexed(), c => c.set(0x9a9c9a)), stone, M(0, E - 0.06, 0)), G(new THREE.CylinderGeometry(5.58, 5.58, 0.05, 8, 1, true).toNonIndexed(), M(0, E - 0.19, 0))
    G(new THREE.CylinderGeometry(0.12, 0.16, 0.3, 8), M(0, E + 1.95, 0)), G(new THREE.SphereGeometry(0.13, 12, 8), M(0, E + 2.2, 0)), G(new THREE.ConeGeometry(0.05, 0.5, 8), M(0, E + 2.55, 0)), G(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 8), M(0, E + 1.72, 0))
    B.add(snowy(new THREE.SphereGeometry(0.15, 12, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.55, 1)), sn, M(0, E + 2.27, 0))
  }

  // ---- benches round the bandstand: slatted, iron-ended, each with a soft pillow of snow on the seat and a ridge along
  //      the back rail; on one somebody has sat and brushed half of it away
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + 0.2 + Math.PI / 4, r = 7.2, T = (x, y, z, rx = 0) => M(Math.cos(a) * r, 0, Math.sin(a) * r, 0, -a + Math.PI / 2, 0).multiply(M(x, y, z, rx, 0, 0))
    for (let j = 0; j < 3; j++) box(2.6, 0.06, 0.16, wood, T(0, 0.55, -0.25 + j * 0.2)); for (let j = 0; j < 2; j++) box(2.6, 0.12, 0.06, wood, T(0, 0.8 + j * 0.2, 0.32))
    for (const s of [-1, 1]) box(0.08, 0.55, 0.6, iron, T(s * 1.1, 0.28, 0)), B.add(new THREE.BoxGeometry(0.08, 0.7, 0.08), iron, T(s * 1.1, 0.85, 0.32))
    const sat = k === 1, L = sat ? 1.1 : 2.5
    B.add(snowy(new THREE.CapsuleGeometry(0.28, L - 0.5, 6, 12).rotateZ(Math.PI / 2).scale(1, 0.42, 1.05)), sn, T(sat ? 0.7 : 0, 0.64, 0))
    if (sat) B.add(snowy(new THREE.BoxGeometry(1.2, 0.03, 0.56), 0.9), sn, T(-0.6, 0.6, 0))
    B.add(snowy(new THREE.CapsuleGeometry(0.06, 2.45, 4, 8).rotateZ(Math.PI / 2).scale(1, 1.1, 1.3)), sn, T(0, 1.06, 0.32))
    B.add(snowy(new THREE.SphereGeometry(0.5, 12, 6, 0, TAU, 0, Math.PI / 2).scale(2.2, 0.35, 1.1)), sn, T(0, hgt(Math.cos(a) * r, Math.sin(a) * r), 0.05))
  }

  // ---- the gas lamps: a stepped base, a fluted post, a crossbar for his ladder, a four-paned lantern with a cap of snow
  const post = (P, a) => { const T = (x, y, z, rx = 0, ry = 0, rz = 0) => M(P.x, 0, P.z, 0, -a, 0).multiply(M(x, y, z, rx, ry, rz))
    B.add(new THREE.CylinderGeometry(0.28, 0.36, 0.5, 8), iron, T(0, 0.25, 0)), B.add(new THREE.CylinderGeometry(0.2, 0.26, 0.3, 8), iron, T(0, 0.65, 0))
    B.add(new THREE.CylinderGeometry(0.09, 0.13, 3.0, 12), iron, T(0, 2.3, 0)), B.add(new THREE.SphereGeometry(0.13, 10, 6), iron, T(0, 3.8, 0))
    B.add(new THREE.BoxGeometry(0.06, 0.06, 0.9), iron, T(0, 3.55, 0)), B.add(new THREE.CylinderGeometry(0.15, 0.1, 0.2, 8), iron, T(0, 3.95, 0))
    B.add(new THREE.CylinderGeometry(0.3, 0.18, 0.08, 4, 1).rotateY(Math.PI / 4), iron, T(0, 4.08, 0))
    for (let j = 0; j < 4; j++) { const aa = (j / 4) * TAU + Math.PI / 4; B.add(new THREE.BoxGeometry(0.03, 0.62, 0.03), iron, T(Math.cos(aa) * 0.3, 4.4, Math.sin(aa) * 0.3)) }
    B.add(new THREE.ConeGeometry(0.46, 0.38, 4, 1).rotateY(Math.PI / 4), iron, T(0, 4.9, 0)), B.add(snowy(new THREE.ConeGeometry(0.45, 0.13, 4, 1).rotateY(Math.PI / 4), 1.08), sn, T(0, 5.05, 0))
    B.add(new THREE.SphereGeometry(0.06, 8, 6), iron, T(0, 5.18, 0)), B.add(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), iron, T(0, 5.3, 0))
    B.add(snowy(new THREE.SphereGeometry(0.4, 12, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.3, 1)), sn, T(0, 0.5, 0)), B.add(snowy(new THREE.SphereGeometry(0.75, 14, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.32, 1)), sn, T(0, hgt(P.x, P.z) - 0.02, 0))
  }
  // the fifteen he tends, in a ring round the bandstand
  const LA = [], ang = k => (k / N) * TAU + 0.2 + Math.PI / N
  const lampOf = k => { const a = ang(k); return V(Math.cos(a) * RL, 0, Math.sin(a) * RL) }
  for (let k = 0; k < N; k++) { const P = lampOf(k); post(P, ang(k)), LA.push({ P, a: ang(k), lit: (k + 0.72) / N, blown: -99, b: 0 }) }
  // and the park's own, already burning: one every so often along the paths, set back a little at the path's edge,
  // alternating sides, kept clear of the trees, the pitches and the buildings
  const PK = []
  {
    const park = poly(AREAS.park[0]), inPoly = (x, z, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > z) !== (q[j][1] > z) && x < ((q[j][0] - q[i][0]) * (z - q[i][1])) / (q[j][1] - q[i][1] + 1e-9) + q[i][0]) c = !c; return c }
    const clear = Object.entries(AREAS).filter(([k]) => k.startsWith('pitch') || k === 'stadium' || k === 'playground').flatMap(([, v]) => v.map(poly))
    const ok = (x, z) => Math.hypot(x, z) > 22 && inPoly(x, z, park) && !clear.some(q => inPoly(x, z, q)) && BLD.every(b => Math.hypot(x - b[0], z - b[1]) > Math.max(b[2], b[3]) / 2 + 2.5) && TREES.every(t => Math.hypot(x - t[0], z - t[1]) > 2.2) && PK.every(q => Math.hypot(x - q.x, z - q.z) > 20)
    let side = 1
    PATHS.forEach(([w, f]) => { const P = resample(f, 1); let run = 12; for (let i = 1; i < P.length; i++) { run += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (run < 26) continue; const a = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]), o = side * (w / 2 + 0.9), x = P[i][0] - Math.sin(a) * o, z = P[i][1] + Math.cos(a) * o; if (!ok(x, z)) continue; PK.push({ x, z, a: a + Math.PI / 2, k: hash(PK.length * 1.31) }), (run = 0), (side = -side) } })
    PK.forEach(q => post(V(q.x, 0, q.z), q.a))
  }
  B.build(scene)
  // glass (one instanced mesh, coloured per lamp), mantles, halos, pools of light on the snow
  const glassG = new THREE.CylinderGeometry(0.32, 0.22, 0.6, 4, 1, true).rotateY(Math.PI / 4)
  const glass = new THREE.InstancedMesh(glassG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }), N)
  const mantle = new THREE.InstancedMesh(new THREE.SphereGeometry(0.08, 10, 8).scale(1, 1.4, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), N)
  const poolTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'), g.addColorStop(0.35, 'rgba(255,255,255,.45)'), g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g, x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c) })()
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: poolTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), N)
  LA.forEach((l, k) => { const m = M(l.P.x, 4.4, l.P.z); glass.setMatrixAt(k, m), mantle.setMatrixAt(k, m), pools.setMatrixAt(k, M(l.P.x, 0.25, l.P.z, 0, 0, 0, V(9, 1, 9))); l.h = halo(0xffc070, 2.6, 0), l.h.position.set(l.P.x, 4.4, l.P.z), scene.add(l.h) })
  glass.setColorAt(0, new THREE.Color()), mantle.setColorAt(0, new THREE.Color()), pools.setColorAt(0, new THREE.Color()), scene.add(glass, mantle, pools)
  // the park lamps' lanterns, mantles and pools all in one go; their halos flicker a little each
  const NP = PK.length, WARM0 = new THREE.Color(0xffb468)
  const pGlass = new THREE.InstancedMesh(glassG, new THREE.MeshBasicMaterial({ color: WARM0.clone().multiplyScalar(1.9), transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, fog: false }), NP)
  const pMantle = new THREE.InstancedMesh(mantle.geometry, new THREE.MeshBasicMaterial({ color: WARM0.clone().multiplyScalar(3.9), fog: false }), NP)
  const pPools = new THREE.InstancedMesh(pools.geometry, new THREE.MeshBasicMaterial({ map: poolTex, color: WARM0.clone().multiplyScalar(0.26), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), NP)
  PK.forEach((q, k) => { const m = M(q.x, 4.4, q.z); pGlass.setMatrixAt(k, m), pMantle.setMatrixAt(k, m), pPools.setMatrixAt(k, M(q.x, hgt(q.x, q.z) + 0.06, q.z, 0, 0, 0, V(10, 1, 10))); q.h = halo(0xffc070, 3.2, 0.8), (q.h.material.fog = false), q.h.position.set(q.x, 4.4, q.z), scene.add(q.h) })
  scene.add(pGlass, pMantle, pPools)
  // five clustered lights do the real lighting of the ring, each standing for three lamps; four more go to whichever park
  // lamps are nearest the eye, each fading out as another comes nearer, so nothing pops
  const NL = [0, 1, 2, 3].map(() => { const l = new THREE.PointLight(0xffb060, 0, 22, 1.3); scene.add(l); return l }), near = PK.map(() => 0)
  const PLs = [0, 1, 2, 3, 4].map(() => { const l = new THREE.PointLight(0xffb060, 0, 24, 1.3); l.position.y = 4.2, scene.add(l); return l })

  // ---- the lamplighter: coat, hat, scarf, his pole with a little flame at the hook
  const coat = new THREE.MeshStandardMaterial({ color: 0x24242c, roughness: 0.9 }), skin = new THREE.MeshStandardMaterial({ color: 0xb08a78, roughness: 0.7 }), scarf = new THREE.MeshStandardMaterial({ color: 0x7a2a26, roughness: 0.9 })
  const mk = (g, m, p, r = [0, 0, 0]) => { const o = new THREE.Mesh(g, m); o.position.set(...p), o.rotation.set(...r); return o }
  const man = new THREE.Group(); scene.add(man)
  const body = new THREE.Group(); man.add(body)
  body.add(mk(new THREE.CylinderGeometry(0.22, 0.38, 1.1, 14), coat, [0, 1.05, 0]))
  body.add(mk(new THREE.CapsuleGeometry(0.22, 0.4, 4, 12), coat, [0, 1.6, 0]))
  body.add(mk(new THREE.TorusGeometry(0.14, 0.06, 8, 14).rotateX(Math.PI / 2), scarf, [0, 1.92, 0]))
  body.add(mk(new THREE.SphereGeometry(0.14, 14, 10), skin, [0, 2.08, 0]))
  body.add(mk(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 16), coat, [0, 2.18, 0]))
  body.add(mk(new THREE.CylinderGeometry(0.13, 0.14, 0.26, 14), coat, [0, 2.31, 0]))
  body.add(mk(new THREE.BoxGeometry(0.26, 0.04, 0.02), scarf, [0.06, 1.75, 0.2], [0, 0, -0.3]))
  const legs = [-1, 1].map(s => { const g = new THREE.Group(); g.position.set(s * 0.1, 0.75, 0), man.add(g); g.add(mk(new THREE.CapsuleGeometry(0.07, 0.6, 4, 8), coat, [0, -0.38, 0])); g.add(mk(new THREE.BoxGeometry(0.12, 0.08, 0.24), iron, [0, -0.72, 0.05])); return g })
  const arm = (s, len) => { const g = new THREE.Group(); g.position.set(s * 0.28, 1.75, 0), body.add(g); g.add(mk(new THREE.CapsuleGeometry(0.06, len, 4, 8), coat, [0, -len / 2 - 0.04, 0])); return g }
  const armR = arm(1, 0.5), armL = arm(-1, 0.5)
  const pole = new THREE.Group(); armR.add(pole), pole.position.set(0, -0.55, 0.05)
  pole.add(mk(new THREE.CylinderGeometry(0.018, 0.022, 3.1, 6), wood, [0, 1.2, 0]))
  pole.add(mk(new THREE.TorusGeometry(0.06, 0.01, 6, 10, Math.PI * 1.3), iron, [0.04, 2.78, 0]))
  const ember = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9040).multiplyScalar(1.5) })); ember.position.set(0, 2.72, 0), pole.add(ember)
  man.traverse(c => c.isMesh && (c.castShadow = true))

  // footprints: little pressed ovals all round his ring, each appearing when he steps there and filling slowly with snow
  const NFp = 480, feet = new THREE.InstancedMesh(new THREE.CircleGeometry(0.1, 10).scale(1, 1.7, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2a2c3c, transparent: true, opacity: 0.55, depthWrite: false }), NFp)
  feet.renderOrder = 1, scene.add(feet)
  snow(scene, { n: 22000, box: [-48, 48, 0, 30, -48, 48], size: 0.05, falls: 3, wind: 0.6, alpha: 0.6, follow: true })

  // where he is: each of fifteen legs of the round he walks from the last lamp to the next (60%), then stops, turns out,
  // raises the pole (the lamp catches at 72%), lowers it, turns back
  const walkPh = 0.58, OFF = 0.08 /* he stops a pace short of each lamp and reaches over to it */, at = p => { const s = (((p % 1) + 1) % 1) * N, k = Math.floor(s), u = s - k, w = smooth(clamp(u / walkPh)); const a0 = ang(k - 1) - OFF, a1 = ang(k) - OFF, a = lerp(a0, a1, w); return { k, u, a, walking: u < walkPh, w } }
  // a footprint every stride along each walking leg
  const FP = []; for (let j = 0; j < NFp; j++) { const s = Math.floor(j / (NFp / N)), i = j % (NFp / N), u = (i / (NFp / N)) * walkPh, a = lerp(ang(s - 1), ang(s), smooth(u / walkPh)) - OFF, side = i % 2 ? 1 : -1; FP.push({ a, ph: (s + u) / N, side }) }
  const Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = V(), S = V(), col = new THREE.Color(), WARM = new THREE.Color(0xffb468)

  // ---- click a lamp to blow it out
  const ray = new THREE.Raycaster(), hit = []
  const pick = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 5.4, 6), new THREE.MeshBasicMaterial({ visible: false }), N); LA.forEach((l, k) => pick.setMatrixAt(k, M(l.P.x, 2.7, l.P.z))), scene.add(pick)
  const PUFF = []
  // a click is a press and release that hardly moved: a drag is the camera's
  const cv = renderer.domElement, press = { x: 0, y: 0, on: false, moved: 0 }, ptrs = new Map()
  cv.addEventListener('contextmenu', e => e.preventDefault())
  cv.addEventListener('pointerdown', e => { ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 1) Object.assign(press, { x: e.clientX, y: e.clientY, on: true, moved: 0 }); else press.moved = 99; FREE.pinch = 0 })
  cv.addEventListener('pointermove', e => {
    const q = ptrs.get(e.pointerId); if (!q || !e.buttons) return
    const dx = e.clientX - q.x, dy = e.clientY - q.y; (q.x = e.clientX), (q.y = e.clientY)
    press.moved = Math.max(press.moved, Math.hypot(e.clientX - press.x, e.clientY - press.y)); if (press.moved <= 4 || REC) return
    takeCamera()
    if (ptrs.size >= 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (FREE.pinch) FREE.want.addScaledVector(ahead(), (d - FREE.pinch) * 0.012 * above()); FREE.pinch = d; walk(dx / 2, dy / 2) }
    else if (e.buttons & 2 || e.shiftKey) walk(dx, dy)
    else (FREE.zt = 0), (FREE.wy += dx * 0.0032), (FREE.wp = clamp(FREE.wp + dy * 0.0032, -1.35, 1.35)) // grab the view: it follows the hand
  })
  const lift = e => { ptrs.delete(e.pointerId); FREE.pinch = 0; const click = press.on && press.moved <= 4 && !ptrs.size; if (!ptrs.size) press.on = false; if (click && e.type === 'pointerup') blow() }
  cv.addEventListener('pointerup', lift), cv.addEventListener('pointercancel', lift)
  const blow = () => { if (!pointer.active) return; ray.setFromCamera(pointer, camera); hit.length = 0; pick.raycast(ray, hit); hit.sort((a, b) => a.distance - b.distance); if (hit[0]) { const l = LA[hit[0].instanceId]; l.blown = cycle(l, U.time.value / LOOP); PUFF.push({ l, t: performance.now() / 1000 }) } }
  const cycle = (l, T) => Math.floor(T - l.lit)
  const smokeN = 200, sp = new Float32Array(smokeN * 3).fill(-99), sgeo = new THREE.BufferGeometry(); sgeo.setAttribute('position', new THREE.BufferAttribute(sp, 3))
  const puffs = new THREE.Points(sgeo, new THREE.PointsMaterial({ color: 0x6a6a74, size: 0.35, map: halo(0xffffff).material.map, transparent: true, opacity: 0.4, depthWrite: false })); puffs.frustumCulled = false, scene.add(puffs)

  const cam = rig([
    { p: [-38, 15, 46], l: [2, 3, -8], w: 1.9, hold: 0.25 },
    { p: [3.1, 2.4, 10.7], l: [-3.1, 1.8, 9.9], w: 1.82, hold: 0.3 }, // where the walk with him begins…
    { p: [-9.9, 2.4, 5.1], l: [-10.3, 1.8, -1.1], w: 0.7, hold: 0.3 }, // …and where it ends
    { p: [-6.2, 1.6, -7.8], l: [0, 3.4, 0], w: 0.65, hold: 0.3 },
    { p: [9, 2.2, -14], l: [-4, 2.4, 6], w: 0.65, hold: 0.25 },
    { p: [30.6, 2.0, -25.7], l: [0, 3, 0], w: 0.65, hold: 0.3 },
    { p: [-8, 44, 12], l: [0, 0, -6], w: 0.63, hold: 0.3 },
  ], { mouse: 0.2, follow: 0.05 })

  // ---- the free camera: you stand somewhere and look round; drags, the wheel and the keys only say where you'd like to be
  //      and to look, and the camera eases there, so it glides rather than jerks. It starts exactly where the tour was
  const FREE = { on: false, back: 0, last: 0, from: V(), fromQ: new THREE.Quaternion(), pos: V(), want: V(), yaw: 0, pitch: 0, wy: 0, wp: 0, pinch: 0, keys: new Set(), focus: null, zt: 0 }
  const EUL = new THREE.Euler(0, 0, 0, 'YXZ'), FW = V(), RT = V()
  function takeCamera() { if (REC || FREE.on) return; FREE.on = true, (FREE.back = 0); FREE.pos.copy(camera.position), FREE.want.copy(camera.position); EUL.setFromQuaternion(camera.quaternion, 'YXZ'); (FREE.yaw = FREE.wy = EUL.y), (FREE.pitch = FREE.wp = EUL.x) }
  const giveBack = () => { if (!FREE.on) return; FREE.on = false, (FREE.back = 1), FREE.from.copy(camera.position), FREE.fromQ.copy(camera.quaternion), FREE.keys.clear() }
  const above = () => clamp(FREE.want.y - hgt(FREE.want.x, FREE.want.z), 1.6, 40) // moves scale with height: slow on foot, quicker from the air
  const ahead = () => FW.set(0, 0, -1).applyEuler(EUL.set(FREE.wp, FREE.wy, 0, 'YXZ'))
  const walk = (dx, dy) => { FREE.zt = 0; const s = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / innerHeight) * Math.min(150, above() / Math.max(0.3, -Math.sin(FREE.wp))); // the ground stays under the cursor
    RT.set(Math.cos(FREE.wy), 0, -Math.sin(FREE.wy)), FW.set(-Math.sin(FREE.wy), 0, -Math.cos(FREE.wy)); FREE.want.addScaledVector(RT, -dx * s).addScaledVector(FW, dy * s) } // drag the ground under you
  if (!REC) {
    // the wheel zooms on what you're looking at: the point where your gaze meets the ground (or a little way ahead if you're
    // looking up). In, you move towards it; out, you back away and rise like a crane; either way it stays in the middle
    cv.addEventListener('wheel', e => {
      e.preventDefault(); takeCamera()
      const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY, dir = ahead().clone(), W = FREE.want
      // the point is chosen when a zoom starts and held for the whole gesture (a trackpad sends dozens of small events)
      const now = performance.now(); let F = now - FREE.zt < 600 ? FREE.focus : null; FREE.zt = now
      if (!F) { if (dir.y < -0.04) { const s = (W.y - 1) / -dir.y; if (s < 140) F = W.clone().addScaledVector(dir, s) } if (!F) F = W.clone().addScaledVector(dir, 25); FREE.focus = F }
      const v = W.clone().sub(F), d = v.length(), k = Math.exp(clamp(dy * 0.0016, -0.25, 0.25)); v.normalize()
      if (k > 1) v.y += (k - 1) * 0.7, v.normalize()
      W.copy(F).addScaledVector(v, clamp(d * k, 3, 110))
      const L = F.clone().sub(W).normalize(), yaw = Math.atan2(-L.x, -L.z); let dyaw = yaw - FREE.wy; dyaw -= Math.round(dyaw / TAU) * TAU
      if (W.y - hgt(W.x, W.z) > 4) FREE.wy += dyaw, (FREE.wp = clamp(Math.asin(clamp(L.y, -1, 1)), -1.35, 1.35))
      else (W.y = Math.max(W.y, hgt(W.x, W.z) + 1.7)), (FREE.wp += (-0.1 - FREE.wp) * 0.35) // down at eye level: look up and ahead, not at your feet
    }, { passive: false })
    cv.addEventListener('dblclick', giveBack)
    const KEYS = ['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']
    addEventListener('keydown', e => { const k = e.key.toLowerCase(); if (k === 'escape') return giveBack(); if (KEYS.includes(k)) takeCamera(), FREE.keys.add(k), (FREE.fast = e.shiftKey) })
    addEventListener('keyup', e => FREE.keys.delete(e.key.toLowerCase())), addEventListener('blur', () => FREE.keys.clear())
  }
  const freeFrame = dt => {
    const K = FREE.keys, v = 6 * (FREE.fast ? 3 : 1) * Math.max(1, above() / 5) * dt, f = (K.has('w') || K.has('arrowup') ? 1 : 0) - (K.has('s') || K.has('arrowdown') ? 1 : 0), r = (K.has('d') ? 1 : 0) - (K.has('a') ? 1 : 0), u = (K.has('e') ? 1 : 0) - (K.has('q') ? 1 : 0), turn = (K.has('arrowleft') ? 1 : 0) - (K.has('arrowright') ? 1 : 0)
    if (f || r || u || turn) FREE.zt = 0
    if (f || r || u) RT.set(Math.cos(FREE.wy), 0, -Math.sin(FREE.wy)), FW.set(-Math.sin(FREE.wy), 0, -Math.cos(FREE.wy)), FREE.want.addScaledVector(FW, f * v).addScaledVector(RT, r * v), (FREE.want.y += u * v)
    FREE.wy += turn * 1.4 * dt
    // stay in the world: above the snow, under the cloud, within the map
    const R = Math.hypot(FREE.want.x, FREE.want.z); if (R > 170) FREE.want.x *= 170 / R, (FREE.want.z *= 170 / R) // the park and the streets round it
    FREE.want.y = clamp(FREE.want.y, hgt(FREE.want.x, FREE.want.z) + 0.6, 55)
    if (FREE.want.y < 9) for (const [x, z, k] of TREES) { const dx = FREE.want.x - x, dz = FREE.want.z - z, d = Math.hypot(dx, dz), rad = k === 2 ? 0.9 : 1.3; if (d < rad && d > 1e-4) (FREE.want.x = x + (dx / d) * rad), (FREE.want.z = z + (dz / d) * rad) } // not through the trunks
    const ka = 1 - Math.exp(-dt * 10), kp = 1 - Math.exp(-dt * 5)
    FREE.yaw += (FREE.wy - FREE.yaw) * ka, (FREE.pitch += (FREE.wp - FREE.pitch) * ka), FREE.pos.lerp(FREE.want, kp)
    FREE.pos.y = Math.max(FREE.pos.y, hgt(FREE.pos.x, FREE.pos.z) + 0.5)
    camera.position.copy(FREE.pos), camera.quaternion.setFromEuler(EUL.set(FREE.pitch, FREE.yaw, 0, 'YXZ'))
  }

  return (t, p) => {
    const view = cam(camera, p)
    const T = t / LOOP, now = performance.now() / 1000
    // the man
    const m = at(p), x = Math.cos(m.a) * RW, z = Math.sin(m.a) * RW
    man.position.set(x, hgt(x, z) - 0.03, z)
    // for a while the camera walks with him, a few paces behind on his own path: the lamps on one side, the bandstand on the other
    // it doesn't copy his stop-and-go: it dollies along at his average pace (he walks a little ahead of it, stops, and it
    // catches him up), so the shot moves like a camera on a track
    const ch = smooth((p - 0.272) / 0.05) * (1 - smooth((p - 0.48) / 0.05))
    if (ch > 0) { const am = ang(0) + (p * N - 0.79) * (TAU / N) - OFF, ca = am - 0.5, cr = RW - 0.5; P.set(Math.cos(ca) * cr, 2.4, Math.sin(ca) * cr); camera.position.lerp(P, ch); S.set(Math.cos(am + 0.08) * (RW - 1.2), 1.8, Math.sin(am + 0.08) * (RW - 1.2)).lerp(P.set(Math.cos(m.a + 0.12) * (RW - 0.8), 1.8, Math.sin(m.a + 0.12) * (RW - 0.8)), 0.5); camera.lookAt(S.lerp(view.look, 1 - ch)) } // its gaze goes halfway to where he really is
    const dt = Math.min(0.1, Math.max(0, t - FREE.last)); FREE.last = t
    if (FREE.on) freeFrame(dt)
    else {
      if (FREE.back > 0) { // handing back: glide from where you left it into the tour
        const k = smooth(1 - FREE.back); FREE.back = Math.max(0, FREE.back - dt / 1.8)
        camera.position.lerpVectors(FREE.from, camera.position, k), camera.quaternion.slerpQuaternions(FREE.fromQ, camera.quaternion.clone(), k)
      }
    }
    const turn = m.walking ? 0 : smooth((m.u - walkPh) / 0.06) * (1 - smooth((m.u - 0.9) / 0.08))
    man.rotation.y = lerp(-m.a, -m.a + Math.PI / 2 - 0.6, turn) // facing along the ring (anticlockwise), or turned to the lamp ahead of him
    const stride = m.walking ? Math.sin(m.w * 22 * Math.PI) * (1 - Math.abs(2 * m.w - 1) ** 6) : 0
    legs[0].rotation.x = 0.5 * stride, (legs[1].rotation.x = -0.5 * stride), (body.position.y = 0.03 * Math.abs(stride)), (armL.rotation.x = -0.35 * stride)
    const reach = m.walking ? 0 : smooth((m.u - walkPh - 0.04) / 0.08) * (1 - smooth((m.u - 0.8) / 0.08))
    armR.rotation.x = lerp(-0.25, -2.6, reach), (pole.rotation.x = lerp(0.75, 3.12, reach)), (body.rotation.x = -0.05 * reach)
    ember.visible = true
    // footprints: from the moment he steps there they sink in, and fill with snow over most of a round
    FP.forEach((f, j) => { const age = (((p - f.ph) % 1) + 1) % 1, o = 1 - smooth(age / 0.85), a = f.a, ox = Math.cos(a) * (RW + f.side * 0.13), oz = Math.sin(a) * (RW + f.side * 0.13); P.set(ox, hgt(ox, oz) + 0.015, oz), Q.setFromEuler(new THREE.Euler(0, -a, 0)), S.setScalar(age < 0.995 ? o : 0), feet.setMatrixAt(j, Mx.compose(P, Q, S)) })
    feet.instanceMatrix.needsUpdate = true
    // the lamps: catching (a flare and a settle), burning with a breath of flicker, guttering, out
    LA.forEach((l, k) => {
      const age = (((T - l.lit) % 1) + 1) % 1, cyc = cycle(l, T)
      let b = smooth(age / 0.008) * (1 + 0.6 * Math.exp(-age * 300)) * (1 - smooth((age - 0.8) / 0.05))
      b *= 1 + 0.05 * Math.sin(t * 9 + k * 3) * Math.sin(t * 3.3 + k)
      if (age > 0.76 && age < 0.85) b *= 0.65 + 0.35 * Math.sin(t * 40 + k) * Math.sin(t * 17.7)
      if (!REC && l.blown === cyc) b = 0
      l.b = Math.max(0, b)
      col.copy(WARM).multiplyScalar(0.12 + 1.8 * l.b), glass.setColorAt(k, col)
      col.setRGB(0.25, 0.22, 0.2).lerp(WARM, l.b).multiplyScalar(0.4 + 3.5 * l.b), mantle.setColorAt(k, col)
      col.copy(WARM).multiplyScalar(0.28 * l.b), pools.setColorAt(k, col)
      l.h.material.opacity = 0.85 * l.b
    })
    glass.instanceColor.needsUpdate = mantle.instanceColor.needsUpdate = pools.instanceColor.needsUpdate = true
    if (NP) {
      const cx = camera.position.x, cz = camera.position.z; PK.forEach((q, k) => (near[k] = Math.hypot(q.x - cx, q.z - cz))); const ord = PK.map((_, k) => k).sort((a, b) => near[a] - near[b]), d5 = near[ord[Math.min(4, NP - 1)]]
      NL.forEach((l, i) => { const k = ord[i]; if (k === undefined) return (l.intensity = 0); const q = PK[k]; l.position.set(q.x, 4.2, q.z), (l.intensity = 12 * clamp((d5 - near[k]) / 6) * (1 + 0.04 * Math.sin(t * 7 + q.k * 20))) })
      PK.forEach((q, k) => (q.h.material.opacity = (0.75 + 0.06 * Math.sin(t * (5 + q.k * 4) + q.k * 30)) * (0.35 + 0.65 * Math.exp(-near[k] / 90))))
    }
    PLs.forEach((pl, i) => { let s = 0; P.set(0, 0, 0); for (let j = 0; j < 3; j++) { const l = LA[i * 3 + j]; s += l.b, P.addScaledVector(l.P, l.b + 0.001) } pl.intensity = 12 * s; if (s > 0.01) pl.position.set(P.x / (s + 0.003), 4.2, P.z / (s + 0.003)) })
    // puffs of smoke from blown lamps
    for (let i = PUFF.length - 1; i >= 0; i--) if (now - PUFF[i].t > 4) PUFF.splice(i, 1)
    for (let i = 0; i < smokeN; i++) { const pf = PUFF[i % Math.max(1, PUFF.length)]; if (!pf) { sp[i * 3 + 1] = -99; continue } const age = now - pf.t, h = hash(i); sp.set([pf.l.P.x + Math.sin(i * 1.7) * 0.3 * age, 4.6 + age * (0.4 + h * 0.6), pf.l.P.z + Math.cos(i * 2.3) * 0.3 * age], i * 3) }
    sgeo.attributes.position.needsUpdate = true
  }
}, { loop: LOOP, eye: [-38, 15, 46], fog: 0.011, bloom: 0.4, poster: 0.05, parallax: 0 })
