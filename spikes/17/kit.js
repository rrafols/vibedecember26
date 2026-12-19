// the kit for day 17's spikes: seeded randomness and noise, a geometry bag (merged per material), a hand-held camera rig,
// shader snow that loops with the piece, soft glow sprites and a night sky. Day 17: seventeen lights.
import { THREE, TAU, REC, pointer, U } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let sd = 7
export const rr = (a = 1, b) => { sd = (sd * 16807) % 2147483647; const u = (sd - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
export const seed = s => (sd = s)
export const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
export const hash2 = (x, y) => hash(x * 12.9898 + y * 78.233)
export const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a, b, t) => a + (b - a) * t
const vn1 = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u }
export const fbm1 = (x, o = 4) => { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) (s += a * vn1(x)), (n += a), (x = x * 2.07 + 13.1), (a *= 0.5); return s / n }
const vn2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v) }
export const fbm2 = (x, y, o = 5) => { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) (s += a * vn2(x, y)), (n += a), ([x, y] = [x * 1.9 + y * 0.6 + 7.3, y * 1.9 - x * 0.6 + 3.1]), (a *= 0.5); return s / n }
export const ridged = (x, y, o = 5) => { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) (s += a * (1 - Math.abs(vn2(x, y) * 2 - 1))), (n += a), ([x, y] = [x * 2.03 + 1.7, y * 2.03 - 4.1]), (a *= 0.5); return s / n }

// a transform: position, Euler (YXZ) and scale in one call
export const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? V(s, s, s) : s)
export const mul = (...m) => m.reduce((a, b) => a.multiply(b), new THREE.Matrix4())

// ---- a bag: static pieces, already placed, merged into one mesh per material
const only = g => { g = g.index ? g.toNonIndexed() : g; const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); if (!g.attributes.normal) g.computeVertexNormals(); o.setAttribute('normal', g.attributes.normal); if (g.attributes.uv) o.setAttribute('uv', g.attributes.uv); else o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (g.attributes.color) o.setAttribute('color', g.attributes.color); return o }
export const bag = () => {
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
export const rig = (keys, o = {}) => {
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
export const snow = (scene, o = {}) => {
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
export const glowTex = () => {
  if (GT) return GT
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,1)'), r.addColorStop(0.15, 'rgba(255,255,255,.55)'), r.addColorStop(0.45, 'rgba(255,255,255,.12)'), r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r, g.fillRect(0, 0, 128, 128); return (GT = new THREE.CanvasTexture(c))
}
export const halo = (color, size = 1, o = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s }

// ---- a night sky: a dome shaded from the horizon glow up to black, and stars (small, varied, a few bright)
export const sky = (scene, o = {}) => {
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
export const beam = (len, r0, r1, color, k = 0.35) => {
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
export const paint = (g, f) => { const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3), col = new THREE.Color(); for (let i = 0; i < p.count; i++) { f(col, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)); c.set([col.r, col.g, col.b], i * 3) } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g }
