// Shared pieces for the day-2 lantern spikes (d–h): night, snowy ground, sky, tree, lanterns, verlet ropes, chain links,
// ribbons, GPU snow, grabbing. Spike-only: a spike promoted to days/ gets the parts it uses inlined.
import { THREE, C, U, R, TAU, noise, pointer } from '../../lib/stage.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const GROUND = -1.8
export const GH = `float gh(vec2 p){ return ${GROUND.toFixed(2)} + snoise(vec3(p * .18, 1.)) * .35 + snoise(vec3(p * .6, 4.)) * .08; }`
export const lightColor = () => new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3)
const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
export const vn = (x, y, z = 0) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), L = (a, b, t) => a + (b - a) * t
  return L(L(L(hash(X, Y, Z), hash(X + 1, Y, Z), u), L(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), L(L(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), L(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1
}

// the room is lit by the lanterns: stage fill turned down, a lilac moon, a sky dome that's lilac toward the horizon
export function night(scene, renderer, { moon = 0.9, at = [-6, 8, -5] } = {}) {
  renderer.shadowMap.enabled = true
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.1)), (scene.environmentIntensity = 0.03)
  const m = new THREE.DirectionalLight(C.haze, moon)
  m.position.set(...at), scene.add(m)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), new THREE.ShaderMaterial({
    uniforms: { ...U, bgc: { value: new THREE.Color(C.bg) } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 haze, bgc; varying vec3 vD; void main(){ gl_FragColor = vec4(bgc + haze * .05 * exp(-max(vD.y, 0.) * 4.), 1.); }',
  })))
  return m
}

// snowy ground: a plane displaced in its vertex shader by `height` (GLSL defining gh(vec2)), normals from the same function.
// `frag` = { head, body } adds GLSL to the fragment shader (body runs after emissive; vGp is the world position)
export function ground(scene, { height = GH, uniforms = {}, frag, size = 40, segs = 240, color } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: color ?? new THREE.Color(C.ink).multiplyScalar(0.62), roughness: 0.85 })
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = noise + height + '\nvarying vec3 vGp;\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', 'float e = .05, hc = gh(position.xz), hx = gh(position.xz + vec2(e, 0.)), hz = gh(position.xz + vec2(0., e));\nvec3 objectNormal = normalize(vec3(hc - hx, e, hc - hz));')
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, hc, position.z); vGp = transformed;')
    if (frag) s.fragmentShader = frag.head + '\nvarying vec3 vGp;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + frag.body)
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size, segs, segs).rotateX(-Math.PI / 2), mat)
  m.receiveShadow = true, (m.frustumCulled = false), scene.add(m)
  return m
}

// a tapered tube along points (radius r0 → r1)
export function tube(pts, r0, r1, rs = 8) {
  const curve = new THREE.CatmullRomCurve3(pts), TS = Math.max(8, Math.round(curve.getLength() * 16)), g = new THREE.TubeGeometry(curve, TS, 1, rs), tp = g.attributes.position, c = V(), v = V()
  for (let i = 0; i <= TS; i++) {
    curve.getPointAt(i / TS, c)
    for (let j = 0; j <= rs; j++) { const n = i * (rs + 1) + j; v.fromBufferAttribute(tp, n).sub(c).multiplyScalar(r0 + (r1 - r0) * (i / TS)).add(c), tp.setXYZ(n, v.x, v.y, v.z) }
  }
  g.computeVertexNormals()
  return { geo: g, curve }
}

// bark with snow lying on whatever faces up
export function barkMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.9 })
  m.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vWn;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWn = normalize(mat3(modelMatrix) * objectNormal);')
    s.fragmentShader = 'varying vec3 vWn;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.75, .77, .82), smoothstep(.45, .85, vWn.y));')
  }
  return m
}

// the bare tree of day 2: trunk at the left, a long limb across the top, recursive twigs; hookAt(x) finds a point under the limb
export function tree(scene) {
  const geos = [], add = (pts, r0, r1) => { const t = tube(pts, r0, r1); geos.push(t.geo); return t.curve }
  const grow = (o, dir, len, r, depth) => {
    const pts = [o.clone()], d = dir.clone()
    for (let i = 1; i <= 4; i++) d.add(V(R(-0.3, 0.3), R(-0.12, 0.22), R(-0.3, 0.3))).normalize(), pts.push(pts[i - 1].clone().addScaledVector(d, len / 4))
    const c = add(pts, r, r * 0.3)
    if (depth > 0) for (let k = 0; k < (depth > 1 ? 3 : 2); k++) {
      const s = R(0.35, 0.95)
      grow(c.getPointAt(s), c.getTangentAt(s).add(V(R(-1, 1), R(-0.2, 0.8), R(-1, 1)).multiplyScalar(0.9)).normalize(), len * R(0.45, 0.7), r * (1 - s * 0.6) * 0.6, depth - 1)
    }
  }
  const trunk = add([V(-3.6, GROUND - 0.4, -1.2), V(-3.5, 0, -1.1), V(-3.25, 1.8, -1), V(-3.05, 3.3, -0.9), V(-2.8, 4.6, -1)], 0.3, 0.12)
  const limb = add([V(-3.2, 2.2, -1), V(-2.2, 2.6, -0.8), V(-0.6, 2.85, -0.55), V(1.4, 2.95, -0.35), V(3.6, 3.3, -0.25), V(5, 3.9, -0.3)], 0.17, 0.035)
  grow(trunk.getPointAt(1), V(0.2, 1, 0), 2.2, 0.12, 3)
  for (let k = 0; k < 3; k++) grow(trunk.getPointAt(R(0.5, 0.9)), V(R(-1, 0.3), R(0.4, 1), R(-1, 1)).normalize(), R(1.2, 2), 0.09, 2)
  for (let k = 0; k < 7; k++) { const s = 0.12 + (k / 7) * 0.8; grow(limb.getPointAt(s), V(R(-0.4, 0.6), R(0.4, 1.1), R(-0.8, 0.8)).normalize(), R(0.7, 1.4) * (1 - s * 0.4), 0.06 * (1 - s * 0.5), k % 2 ? 2 : 3) }
  const mesh = new THREE.Mesh(mergeGeometries(geos), barkMaterial())
  mesh.castShadow = mesh.receiveShadow = true, scene.add(mesh)
  const hookAt = x => { let b = 0; for (let s = 0; s <= 1; s += 0.002) if (Math.abs(limb.getPointAt(s).x - x) < Math.abs(limb.getPointAt(b).x - x)) b = s; return limb.getPointAt(b).add(V(0, -0.13, 0.02)) }
  return { mesh, limb, hookAt }
}

// a lantern: iron frame (6 posts, 2 hoops, roof, chimney, handle, an open ring at the foot), glass, candle, flame, light.
// The group's origin is the handle; `body` holds the rest, the flame at its origin
export const iron = () => new THREE.MeshStandardMaterial({ color: 0x45454c, roughness: 0.4, metalness: 0.55 })
export function lantern(scene, lc, { glass = true, intensity = 1.4, shadow = 512, ironMat = iron() } = {}) {
  const g = new THREE.Group(), body = new THREE.Group(), part = (geo, mat, y, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.y = y, (m.castShadow = cast), body.add(m); return m }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, m = part(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 5), ironMat, 0); m.position.x = Math.cos(a) * 0.13, (m.position.z = Math.sin(a) * 0.13) }
  for (const y of [-0.08, 0.08]) part(new THREE.TorusGeometry(0.13, 0.005, 4, 24).rotateX(Math.PI / 2), ironMat, y)
  part(new THREE.ConeGeometry(0.19, 0.14, 6), ironMat, 0.22), part(new THREE.CylinderGeometry(0.03, 0.035, 0.06, 8), ironMat, 0.31)
  part(new THREE.TorusGeometry(0.04, 0.007, 6, 16), ironMat, 0.37), part(new THREE.TorusGeometry(0.135, 0.018, 6, 6).rotateX(Math.PI / 2), ironMat, -0.16)
  if (glass) part(new THREE.CylinderGeometry(0.128, 0.128, 0.3, 6, 1, true), new THREE.MeshStandardMaterial({ color: C.ink, transparent: true, opacity: 0.16, roughness: 0.05, emissive: lc, emissiveIntensity: 0.4, depthWrite: false }), 0, false)
  part(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 12), new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).multiplyScalar(0.6), emissive: lc, emissiveIntensity: 0.25 }), -0.1, false)
  const flame = part(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(4) }), -0.015, false)
  flame.scale.set(0.014, 0.035, 0.014)
  const light = new THREE.PointLight(lc, intensity, 0, 1.5)
  light.position.y = -0.005, (light.castShadow = !!shadow)
  if (shadow) light.shadow.mapSize.set(shadow, shadow), (light.shadow.bias = -0.004), (light.shadow.camera.near = 0.03)
  body.add(light), (body.position.y = -0.4), g.add(body), scene.add(g)
  return { g, body, light, flame, base: intensity }
}
// the candle's flicker, loop-safe
export const flicker = (L, p, seed) => {
  const k = 1 + Math.sin(p * TAU * 11 + seed) * 0.06 + Math.sin(p * TAU * 23 + seed * 3) * 0.04
  L.light.intensity = L.base * k, L.flame.scale.set(0.014, 0.035 * k, 0.014)
}

// a verlet rope: points (Vector3s, may be shared with another rope: list those indices in `shared` so only one integrates
// them), link lengths, inverse masses (0 = pinned)
export class Rope {
  constructor(p, link, inv, shared = []) { this.p = p, (this.o = p.map(v => v.clone())), (this.link = typeof link === 'number' ? p.slice(1).map(() => link) : link), (this.inv = inv), (this.shared = new Set(shared)) }
  step(dt, force, damp = 0.996) {
    const a = V(), v = V()
    this.p.forEach((p, i) => {
      if (!this.inv[i] || this.shared.has(i)) return
      const o = this.o[i]
      v.subVectors(p, o).multiplyScalar(damp), o.copy(p), force(i, a.set(0, -9.8, 0)), p.add(v).addScaledVector(a, dt * dt)
    })
  }
  solve() {
    const d = V()
    for (let i = 1; i < this.p.length; i++) {
      const a = this.p[i - 1], b = this.p[i], wa = this.inv[i - 1], wb = this.inv[i], w = wa + wb
      if (!w) continue
      d.subVectors(b, a)
      const l = d.length(), k = (l - this.link[i - 1]) / (l * w)
      a.addScaledVector(d, k * wa), b.addScaledVector(d, -k * wb)
    }
  }
  end() { return this.p[this.p.length - 1] }
}
// hang a lantern from the last two points of a rope
const Y = V(0, 1, 0), tq = V()
export const hang = (L, rope) => { const n = rope.p.length; L.g.position.copy(rope.p[n - 1]), L.g.quaternion.setFromUnitVectors(Y, tq.subVectors(rope.p[n - 2], rope.p[n - 1]).normalize()) }

// chain links along ropes (alternating 90°): returns place(), call after the physics
export function links(scene, ropes, mat, skip = () => false) {
  const n = ropes.reduce((s, r) => s + r.p.length - 1, 0), im = new THREE.InstancedMesh(new THREE.TorusGeometry(0.03, 0.008, 6, 14).scale(1, 2, 1), mat, n)
  im.castShadow = true, scene.add(im)
  const q = new THREE.Quaternion(), qy = new THREE.Quaternion(), m = new THREE.Matrix4(), one = V(1, 1, 1), zero = V(0, 0, 0), d = V(), c = V()
  return () => {
    let k = 0
    ropes.forEach((r, ri) => { for (let i = 1; i < r.p.length; i++, k++) {
      const a = r.p[i - 1], b = r.p[i]
      q.setFromUnitVectors(Y, d.subVectors(a, b).normalize()).multiply(qy.setFromAxisAngle(Y, (i % 2) * Math.PI / 2))
      im.setMatrixAt(k, m.compose(c.addVectors(a, b).multiplyScalar(0.5), q, skip(ri, i) ? zero : one))
    } })
    im.instanceMatrix.needsUpdate = true
  }
}
// rods between rope points (rope, bars): returns place()
export function rods(scene, rope, radius, mat, from = 1, to = rope.p.length) {
  const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(radius, radius, 1, 6), mat, to - from), q = new THREE.Quaternion(), m = new THREE.Matrix4(), d = V(), c = V(), s = V()
  im.castShadow = true, scene.add(im)
  return () => {
    for (let i = from; i < to; i++) { const a = rope.p[i - 1], b = rope.p[i]; d.subVectors(b, a), im.setMatrixAt(i - from, m.compose(c.addVectors(a, b).multiplyScalar(0.5), q.setFromUnitVectors(Y, d.clone().normalize()), s.set(1, d.length(), 1))) }
    im.instanceMatrix.needsUpdate = true
  }
}

// a ribbon through a list of points, facing the camera; `fade` > 0 thins and dims it toward the end of the list
export function ribbon(scene, n, col, { width = 0.02, fade = 2.2, gain = 0.9 } = {}) {
  const g = new THREE.BufferGeometry(), idx = [], f = []
  for (let i = 0; i < n; i++) f.push(i / (n - 1), i / (n - 1)), i < n - 1 && idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 3)).setAttribute('f', new THREE.Float32BufferAttribute(f, 1)).setIndex(idx)
  const alpha = { value: 1 }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { col: { value: col }, alpha }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute float f; varying float vF; void main(){ vF = f; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 col; uniform float alpha; varying float vF; void main(){ gl_FragColor = vec4(col * ${fade ? `pow(1. - vF, ${fade.toFixed(2)})` : '1.'} * ${gain.toFixed(3)} * alpha, 1.); }`,
  }))
  m.frustumCulled = false, scene.add(m)
  const pa = g.attributes.position, side = V(), view = V(), dir = V()
  const set = (pts, camera) => {
    const k = pts.length
    for (let i = 0; i < n; i++) {
      const p = pts[Math.min(i, k - 1)], nx = pts[Math.min(i + 1, k - 1)], pr = pts[Math.max(Math.min(i, k - 1) - 1, 0)], w = i >= k ? 0 : width * (fade ? 1 - i / n : 1) + 0.002
      dir.subVectors(nx, pr)
      if (dir.lengthSq() < 1e-10) dir.set(1, 0, 0)
      side.crossVectors(dir, view.subVectors(camera.position, p)).normalize().multiplyScalar(w)
      pa.setXYZ(i * 2, p.x - side.x, p.y - side.y, p.z - side.z), pa.setXYZ(i * 2 + 1, p.x + side.x, p.y + side.y, p.z + side.z)
    }
    pa.needsUpdate = true
  }
  return { mesh: m, set, alpha }
}

// GPU snow: falling (w < 0), lying where it landed (w counts up) until it melts and falls again from the top. Lit by the
// lights in `lights` (Vector3s), each through `beam` (GLSL: float beam(int i, vec3 p), 1 by default). `drift` moves all of it
export function snow(renderer, scene, { n = 384, lights, lc, height = GH, uniforms = {}, beam = 'float beam(int i, vec3 p){ return 1.; }', beamUniforms = {}, box = [-9, 9, -10, 6] } = {}) {
  const [x0, x1, z0, z1] = box, NL = lights.length
  const gpu = new GPUComputationRenderer(n, n, renderer), s0 = gpu.createTexture()
  for (let i = 0; i < n * n; i++) s0.image.data.set([R(x0, x1), R(GROUND, 6), R(z0, z1), -1], i * 4)
  const v = gpu.addVariable('tSnow', noise + height + `
    uniform float dt, time; uniform vec2 wind; uniform vec3 drift;
    float hs(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(tSnow, uv); vec3 p = P.xyz; float w = P.w;
      if (w < 0.) {
        vec3 turb = vec3(snoise(p * .45 + vec3(0., time * .15, 0.)), snoise(p * .45 + 9.), snoise(p * .45 + vec3(17., 0., time * .1)));
        p += (vec3(wind.x, -.5 - hs(uv) * .35, wind.y) + turb * vec3(.45, .15, .3)) * dt;
        float g = gh(p.xz);
        if (p.y < g) { p.y = g + .008; w = 0.; }
      } else if ((w += dt) > 4. + hs(uv * 3.) * 3.) {
        p = vec3(${x0.toFixed(2)} + hs(uv + time) * ${(x1 - x0).toFixed(2)}, 6. + hs(uv * 1.3 + time) * 1.5, ${z0.toFixed(2)} + hs(uv * 2.1 + time) * ${(z1 - z0).toFixed(2)}); w = -1.;
      }
      p += drift * dt;
      p.x = mod(p.x - ${x0.toFixed(2)}, ${(x1 - x0).toFixed(2)}) + ${x0.toFixed(2)}; p.z = mod(p.z - ${z0.toFixed(2)}, ${(z1 - z0).toFixed(2)}) + ${z0.toFixed(2)};
      gl_FragColor = vec4(p, w);
    }`, s0)
  gpu.setVariableDependencies(v, [v])
  const SU = v.material.uniforms
  Object.assign(SU, uniforms, { dt: { value: 0 }, time: { value: 0 }, wind: { value: new THREE.Vector2() }, drift: { value: V() } })
  const err = gpu.init()
  if (err) throw new Error(err)
  const ref = new Float32Array(n * n * 2), rnd = new Float32Array(n * n)
  for (let i = 0; i < n * n; i++) ref.set([((i % n) + 0.5) / n, (Math.floor(i / n) + 0.5) / n], i * 2), (rnd[i] = R())
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * n * 3), 3)).setAttribute('ref', new THREE.BufferAttribute(ref, 2)).setAttribute('rnd', new THREE.BufferAttribute(rnd, 1))
  const FU = { ...U, ...beamUniforms, tSnow: { value: null }, LP: { value: lights }, lc: { value: lc }, simt: SU.time }
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: FU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform sampler2D tSnow; uniform vec3 LP[${NL}], lc, haze, ink; uniform vec2 res; uniform float simt; attribute vec2 ref; attribute float rnd; varying vec3 vC;
      ${beam}
      void main(){
        vec4 P = texture2D(tSnow, ref); float lit = 0.;
        for (int i = 0; i < ${NL}; i++) { vec3 d = P.xyz - LP[i]; lit += beam(i, P.xyz) / (1. + dot(d, d) * 5.); }
        float glint = pow(abs(sin(simt * (1.5 + rnd * 4.) + rnd * 40.)), 12.);
        float lying = step(0., P.w), fade = lying > 0. ? clamp(1. - P.w / 6., 0., 1.) : 1.;
        vC = (lc * lit * (.35 + 2.2 * glint) + haze * .035 + ink * .01) * fade * (lying > 0. ? .6 + 1.5 * glint : 1.);
        vec4 mv = viewMatrix * vec4(P.xyz, 1.);
        gl_PointSize = (1.2 + 2.2 * rnd) * res.y / 900. * 8. / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  pts.frustumCulled = false, scene.add(pts)
  return {
    step(dt, t, wx, wz, drift) { SU.dt.value = dt, (SU.time.value = t), SU.wind.value.set(wx, wz), drift && SU.drift.value.copy(drift), gpu.compute(), (FU.tSnow.value = gpu.getCurrentRenderTarget(v).texture) },
    uniforms: FU,
  }
}

// grab a rope's end with the mouse: press near it, drag it in the plane it hangs in, let go
export function grabbing(camera, ends) {
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), s = V(), g = { i: -1, at: V() }
  addEventListener('pointerdown', () => ends().forEach((e, i) => { if (s.copy(e).project(camera), Math.hypot(s.x - pointer.x, s.y - pointer.y) < 0.12) (g.i = i), g.at.copy(e) }))
  addEventListener('pointerup', () => (g.i = -1))
  return () => {
    if (g.i < 0) return g
    const e = ends()[g.i]
    plane.setFromNormalAndCoplanarPoint(V(0, 0, 1), e), ray.setFromCamera(pointer, camera), ray.ray.intersectPlane(plane, g.at)
    return g
  }
}
