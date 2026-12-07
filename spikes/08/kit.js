// Shared pieces for the day-8 dandelion spikes. Units are centimetres: a clock is ~3.8 cm across, a stem ~24 cm, the field
// runs out to tens of metres. Spike-only: a spike promoted to days/ gets the parts it uses inlined.
//   seeds()     every seed is a line drawing (beak + ~70 pappus filaments), instanced; lit as fibres: bright against the moon
//   clockDirs() seed directions over the receptacle, on the golden-angle spiral (the bottom left bare for the stem)
//   stem()      a hollow stem bent in its vertex shader by `bend` (the head's offset), stemTop() gives the head's pose
//   bracts(), receptacle(), rosette()   the rest of the plant;  grass(), ground(), sky(), treeline(), clocks()   the field
import { THREE, C, U, R, TAU, noise } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const f = x => x.toFixed(5)
export const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
export const lightColor = () => new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.25)
export const Yv = V(0, 1, 0)

// frost on any MeshStandardMaterial: whitened by noise, and glitter (tiny facets catching the moon and the lights)
const FROST_V = `varying vec3 vFW;`
const FROST_VB = `{ vec4 fw = vec4(transformed, 1.);
  #ifdef USE_INSTANCING
  fw = instanceMatrix * fw;
  #endif
  vFW = (modelMatrix * fw).xyz; }`
const FROST_F = `varying vec3 vFW; uniform vec3 LP[8], lc, ink, haze, moonDir; uniform float LI[8], frostK;
  float fh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`
const FROST_FB = `{ float fr = frostK * smoothstep(-.3, .6, snoise(vFW * FROSTS) + frostAmt);
  diffuseColor.rgb = mix(diffuseColor.rgb, ink * .55, clamp(fr, 0., 1.));
  vec3 cell = floor(vFW * GLINT), gn = normalize(vec3(fh(cell + 1.), fh(cell + 2.), fh(cell + 3.)) - .5);
  vec3 vv = normalize(vFW - cameraPosition), rr = reflect(vv, gn); float on = step(.82, fh(cell)) * fr;
  vec3 g = ink * pow(max(dot(rr, moonDir), 0.), 90.) * .9;
  for (int i = 0; i < 8; i++) { vec3 d = LP[i] - vFW; float l2 = dot(d, d); g += lc * LI[i] * pow(max(dot(rr, d * inversesqrt(l2)), 0.), 120.) * 6. / (1. + l2 * .004); }
  totalEmissiveRadiance += g * on; }`
export function frost(mat, W, { amount = '0.', before = '', vertex = '', rim = '0.', scale = '.35', glint = '40.' } = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, W)
    s.vertexShader = noise + FROST_V + before + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vertex + '\n' + FROST_VB)
    s.fragmentShader = noise + FROST_F + '\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n#define FROSTS ${scale}\n#define GLINT ${glint}\nfloat frostAmt = ${amount};\ntotalEmissiveRadiance += haze * ${rim} * pow(max(1. - abs(dot(normal, normalize(vViewPosition))), 0.), 3.);\n` + FROST_FB)
  }
  const key = JSON.stringify([amount, before, vertex, rim, scale, glint]); mat.customProgramCacheKey = () => key // every frost() shares one onBeforeCompile source: without a key three.js hands them all one program
  return mat
}
// the uniforms everything shares: the eight lights, the moon
export const world = ({ LP, LI, moonDir, lc }) => ({ ...U, LP: { value: LP }, LI: { value: LI }, lc: { value: lc }, moonDir: { value: moonDir }, frostK: { value: 1 }, bgc: { value: new THREE.Color(C.bg) } })

// ---- the clock: seed directions on the golden-angle spiral, the bottom cap left for the stem and the bracts
export const clockDirs = n => {
  const out = [], ga = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2
    if (y < -0.78) continue
    const r = Math.sqrt(1 - y * y), a = i * ga
    out.push(V(Math.cos(a) * r, y, Math.sin(a) * r))
  }
  return out
}

// ---- seeds: one seed = its beak (4 segments) then NF filaments (4 segments each), as a line drawing in a seed's own frame.
// position = (filament angle, distance along it 0..1, kind: 0 the beak, 1..2 a filament with its own curl). Per instance:
// ipos (where the seed's base is), iq (its orientation, +y out along the beak), ist (open 0 folded..1 clock..1.15 flying,
// alpha, scale, glow). Achenes are a separate InstancedMesh, posed by the same set().
export const NF = 72, BEAK = [0.42, 1.3], PAP = 0.64
export const SEED_GLSL = `
  vec3 qrot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  vec3 seedP(vec3 f, float open){
    if (f.z < .5) return vec3(0., mix(${f(BEAK[0])}, ${f(BEAK[1])}, f.y), 0.);
    float cu = f.z - 1.5, th = mix(.07, 1.28 + cu * .14, open) - f.y * (.32 + cu * .25) * min(open, 1.);
    return vec3(0., ${f(BEAK[1])}, 0.) + f.y * ${f(PAP)} * vec3(sin(th) * cos(f.x), cos(th), sin(th) * sin(f.x));
  }`
export function seeds(n, W, { nf = NF, fall = 2.5, gain = 1 } = {}) {
  const p = []
  for (let k = 0; k < 4; k++) p.push(0, k / 4, 0, 0, (k + 1) / 4, 0)
  for (let j = 0; j < nf; j++) {
    const a = ((j + R(-0.35, 0.35)) / nf) * TAU, l = R(0.8, 1.08), cu = R(1, 2)
    for (let k = 0; k < 4; k++) p.push(a, (k / 4) * l, cu, a, ((k + 1) / 4) * l, cu)
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), (g.instanceCount = n)
  const A = (k, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage), g.setAttribute(k, a); return a }
  const ipos = A('ipos', 3), iq = A('iq', 4), ist = A('ist', 4)
  const lines = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    uniforms: { ...W, fall: { value: fall }, gain: { value: gain } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 LP[8], lc, haze, ink, moonDir; uniform float LI[8], fall, gain; attribute vec3 ipos; attribute vec4 iq, ist; varying vec3 vC;
      ${SEED_GLSL}
      void main(){
        vec3 wp = ipos + qrot(iq, seedP(position, ist.x) * ist.z), vd = normalize(wp - cameraPosition);
        float fwd = pow(max(dot(vd, moonDir), 0.), 5.), tip = position.z < .5 ? 1. : 1. - position.y * .45;
        vec3 c = haze * (.03 + .55 * fwd) + ink * .012;                                // a fibre against the moon lights up
        for (int i = 0; i < 8; i++) { vec3 d = LP[i] - wp; c += lc * LI[i] * .45 / (1. + dot(d, d) * fall); }
        vC = c * ist.y * tip * (position.z < .5 ? .7 : .42 * mix(.18, 1., clamp(ist.x, 0., 1.))) * gain * (1. + ist.w * 2.)
          * min(1., pow(18. / distance(wp, cameraPosition), .75));  // folded, filaments overlap; far off, many share a pixel: neither should burn out
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }',
  }))
  lines.frustumCulled = false
  const prof = [[0, 0], [0.025, 0.02], [0.05, 0.1], [0.058, 0.2], [0.05, 0.3], [0.025, 0.39], [0.008, 0.43]].map(([x, y]) => new THREE.Vector2(x, y))
  const ach = new THREE.InstancedMesh(new THREE.LatheGeometry(prof, 7), frost(new THREE.MeshStandardMaterial({ color: new THREE.Color(0x6a5040).lerp(new THREE.Color(C.haze), 0.2).multiplyScalar(0.35), emissive: new THREE.Color(C.haze).multiplyScalar(0.01), roughness: 0.55 }), W, { amount: '-2.', rim: '.35' }), n)
  ach.frustumCulled = false
  const m4 = new THREE.Matrix4(), sv = V()
  const set = (i, pos, q, open, alpha, scale, glow = 0) => {
    ipos.setXYZ(i, pos.x, pos.y, pos.z), iq.setXYZW(i, q.x, q.y, q.z, q.w), ist.setXYZW(i, open, alpha, scale, glow)
    ach.setMatrixAt(i, m4.compose(pos, q, sv.setScalar(alpha > 0.02 ? scale : 0)))
  }
  const commit = () => { ipos.needsUpdate = iq.needsUpdate = ist.needsUpdate = ach.instanceMatrix.needsUpdate = true }
  return { lines, ach, set, commit, n }
}

// ---- the stem: a hollow tube, bent like a cantilever toward `bend` (the head's offset), shortening as it bends
export function stem(H, bend, W, { r0 = 0.17, r1 = 0.13 } = {}) {
  const m = frost(new THREE.MeshStandardMaterial({ color: new THREE.Color(C.haze).lerp(new THREE.Color(0x5a3a40), 0.6).multiplyScalar(0.22), emissive: new THREE.Color(C.haze).multiplyScalar(0.008), roughness: 0.35 }), { ...W, bend },
    { amount: '-.4', rim: '.22', before: `\nuniform vec3 bend;\n`, vertex: `float sY = position.y / ${f(H)}; transformed.xz += bend.xz * sY * sY; transformed.y -= dot(bend.xz, bend.xz) * sY * sY * sY / ${f(H * 1.5)};` })
  const s = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, H, 10, 48, true).translate(0, H / 2, 0), m)
  s.frustumCulled = false
  return s
}
export const stemTop = (H, b, pos, q) => { // where the bent stem ends, and which way it points there
  pos.set(b.x, H - (b.x * b.x + b.z * b.z) / (1.5 * H), b.z)
  return q.setFromUnitVectors(Yv, V((2 * b.x) / H, 1, (2 * b.z) / H).normalize())
}
// the involucre: bracts folded right back down the stem, curling at their tips
export function bracts(W, n = 15) {
  const gs = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + R(-0.1, 0.1), L = R(0.8, 1.3), pts = []
    for (let k = 0; k <= 8; k++) { const s = k / 8, el = -1.15 - s * 0.5 + s * s * 0.9, r = 0.2 + Math.cos(el) * s * L * 0.5 + s * s * 0.15; pts.push(V(Math.cos(a) * r, -0.15 + Math.sin(el) * s * L, Math.sin(a) * r)) }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.024, 4)
    g.deleteAttribute('uv'), gs.push(g)
  }
  return new THREE.Mesh(mergeGeometries(gs), frost(new THREE.MeshStandardMaterial({ color: new THREE.Color(C.haze).lerp(new THREE.Color(0x203020), 0.6).multiplyScalar(0.2), roughness: 0.6 }), W, { amount: '.2', rim: '.25' }))
}
// the receptacle: a pale dome, pitted where seeds sat
export function receptacle(W) {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).multiplyScalar(0.55), emissive: new THREE.Color(C.haze).multiplyScalar(0.04), roughness: 0.7 })
  m.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vO;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;')
    s.fragmentShader = 'varying vec3 vO;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 d = normalize(vO); float best = 9.; for (int i = 0; i < 120; i++) { float y = 1. - (float(i) + .5) / 60., r = sqrt(max(0., 1. - y * y)), a = float(i) * 2.3999632; best = min(best, length(d - vec3(cos(a) * r, y, sin(a) * r))); }
      diffuseColor.rgb *= .35 + .65 * smoothstep(.04, .12, best);`)
  }
  return new THREE.Mesh(new THREE.SphereGeometry(0.33, 28, 18).scale(1, 0.75, 1), m)
}
// the rosette: lion's-tooth leaves, flat to the ground, the teeth pointing back to the root
export function rosette(W, n = 7) {
  const gs = []
  for (let i = 0; i < n; i++) {
    const L = R(10, 16), Wd = R(2.2, 3.4), sh = new THREE.Shape(), T = 6
    sh.moveTo(0, 0)
    for (let k = 1; k <= T; k++) { const x0 = (L * (k - 0.6)) / T, x1 = (L * k) / T, w = Wd * Math.sin((Math.PI * k) / (T + 1)) ** 0.7; sh.lineTo(x0, w * 0.45), sh.lineTo(x1 - L * 0.22 / T, w) }
    sh.lineTo(L, 0)
    for (let k = T; k >= 1; k--) { const x0 = (L * (k - 0.6)) / T, x1 = (L * k) / T, w = Wd * Math.sin((Math.PI * k) / (T + 1)) ** 0.7; sh.lineTo(x1 - L * 0.22 / T, -w), sh.lineTo(x0, -w * 0.45) }
    const g = new THREE.ShapeGeometry(sh, 6).rotateX(-Math.PI / 2), p = g.attributes.position
    for (let j = 0; j < p.count; j++) { const x = p.getX(j), z = p.getZ(j); p.setY(j, 0.3 + Math.sin((Math.PI * x) / L) * 1.4 - (z * z) * 0.06 - (x / L) ** 2 * 0.8) }
    g.rotateY((i / n) * TAU + R(-0.2, 0.2)), g.deleteAttribute('uv'), g.computeVertexNormals(), gs.push(g)
  }
  return new THREE.Mesh(mergeGeometries(gs), frost(new THREE.MeshStandardMaterial({ color: new THREE.Color(C.haze).lerp(new THREE.Color(0x183020), 0.7).multiplyScalar(0.25), roughness: 0.55, side: THREE.DoubleSide }), W, { amount: '.3' }))
}

// ---- the field: frosted grass blades, instanced; they lean and sway with the wind (loop-safe: phase only)
export function grass(W, { n = 40000, r0 = 0, r1 = 400, h = [4, 14], at = V(), keep = () => true, sway = 1 } = {}) {
  const g = new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y ** 1.4 * 0.92)) }
  const mat = frost(new THREE.MeshStandardMaterial({ color: new THREE.Color(C.haze).lerp(new THREE.Color(0x1c2c1c), 0.75).multiplyScalar(0.3), roughness: 0.7, side: THREE.DoubleSide }), { ...W, sway: { value: sway }, gust: { value: 0 } }, {
    amount: 'vGy * 1.4 - .5', before: '\nuniform float phase, sway, gust; varying float vGy;\n',
    vertex: `vGy = position.y; vec3 b = instanceMatrix[3].xyz; float hh = length(instanceMatrix[1].xyz), a = phase * 6.2831853, k = position.y * position.y;
      vec3 o = vec3(.18 + .1 * sin(a * 3. + b.x * .03 + b.z * .02) + .07 * sin(a * 7. + b.z * .05) + gust * .5, 0., .06 * sin(a * 5. + b.x * .04)) * k * hh * sway;
      o.y = -dot(o.xz, o.xz) / (hh * 1.8);
      transformed += inverse(mat3(instanceMatrix)) * o;`,
  })
  mat.onBeforeCompile = (orig => s => { orig(s); s.fragmentShader = 'varying float vGy;\n' + s.fragmentShader })(mat.onBeforeCompile)
  const im = new THREE.InstancedMesh(g, mat, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler()
  let k = 0
  for (let tries = 0; k < n && tries < n * 4; tries++) {
    const r = Math.sqrt(R(r0 * r0, r1 * r1)), a = R(TAU), x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r
    if (!keep(x, z)) continue
    im.setMatrixAt(k++, m4.compose(V(x, 0, z), q.setFromEuler(e.set(R(-0.15, 0.15), R(TAU), R(-0.15, 0.15))), V(R(0.25, 0.5), R(h[0], h[1]), 1)))
  }
  im.count = k, (im.frustumCulled = false)
  return im
}
// frozen ground, dark between the blades
export function ground(W, size = 6000) {
  const g = new THREE.Mesh(new THREE.CircleGeometry(size, 64).rotateX(-Math.PI / 2), frost(new THREE.MeshStandardMaterial({ color: new THREE.Color(C.haze).lerp(new THREE.Color(0x141a14), 0.8).multiplyScalar(0.2), roughness: 0.9 }), W, { amount: '.1', scale: '.012', glint: '7.' }))
  return g
}
// sky: the moon low behind the scene, its halo, thin cloud, stars
export function sky(W, Rd = 6000) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(Rd, 48, 24), new THREE.ShaderMaterial({
    uniforms: W, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 haze, bgc, ink, moonDir; uniform float phase; varying vec3 vD;
      float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main(){ vec3 d = normalize(vD); float up = max(d.y, 0.), md = max(dot(d, moonDir), 0.), a = phase * 6.2831853;
        vec3 c = bgc + haze * (.05 * exp(-up * 6.) + .06 * pow(md, 60.) + .01 * pow(md, 6.));
        vec2 q = d.xz / (d.y + .1);
        float cl = smoothstep(.15, .85, snoise(vec3(q * .3 + vec2(cos(a), sin(a)) * .2, 1.)) * .6 + snoise(vec3(q * 1.3 + vec2(sin(a), cos(a)) * .25, 2.)) * .4 + .1) * smoothstep(.0, .3, d.y);
        vec3 id = floor(d * 190.); float st = step(.986, h3(id)) * smoothstep(.4, 0., length(fract(d * 190.) - .5)) * (.55 + .45 * sin(a * 6. + h3(id + 3.) * 60.)) * smoothstep(.02, .25, d.y);
        c += ink * st * .45 * (1. - cl);
        c = mix(c, bgc * 1.2 + haze * (.025 + .16 * pow(md, 12.)), cl * .7);
        c += ink * .5 * smoothstep(.99985, .99992, dot(d, moonDir)) * (1. - cl * .6);
        if (d.y < 0.) c = bgc * .9;
        gl_FragColor = vec4(c, 1.); }`,
  }))
  m.renderOrder = -1
  return m
}
// a ragged treeline far off, a hedge's silhouette against the sky
export function treeline(Rd = 5000, h = [60, 300]) {
  const N = 1600, pos = [], idx = []
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * TAU, n = Math.sin(a * 6) * 0.22 + Math.sin(a * 19 + 1) * 0.12 + Math.sqrt(Math.abs(Math.sin(a * 47 + 2))) * 0.14 + Math.sqrt(Math.abs(Math.sin(a * 113))) * 0.08 - 0.15, top = h[0] + (h[1] - h[0]) * (0.5 + n)
    pos.push(Math.cos(a) * Rd, -20, Math.sin(a) * Rd, Math.cos(a) * Rd, top, Math.sin(a) * Rd)
    if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx)
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(C.bg).multiplyScalar(0.7), side: THREE.DoubleSide, fog: false }))
}
// far clocks, as fuzzy balls on thin stems: points drawn as a ball of radiating filaments, lit against the moon
export function clocks(W, list, { size = 4 } = {}) {
  const n = list.length, pos = new Float32Array(n * 3), k = new Float32Array(n * 2)
  list.forEach(([x, y, z, s], i) => (pos.set([x, y, z], i * 3), k.set([s ?? 1, R()], i * 2)))
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('k', new THREE.BufferAttribute(k, 2))
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...W, size: { value: size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 LP[8], lc, haze, moonDir; uniform float LI[8], size, phase; uniform vec2 res; attribute vec2 k; varying vec3 vC; varying float vS;
      void main(){ vec3 p = position + vec3(sin(phase * 6.2831853 * 3. + k.y * 9.) * .6, 0., cos(phase * 6.2831853 * 2. + k.y * 7.) * .3) * k.x;
        vec4 mv = viewMatrix * vec4(p, 1.); vec3 vd = normalize(p - cameraPosition);
        vec3 c = haze * (.05 + .7 * pow(max(dot(vd, moonDir), 0.), 4.));
        for (int i = 0; i < 8; i++) { vec3 d = LP[i] - p; c += lc * LI[i] * 25. / (25. + dot(d, d)); }
        vC = c; vS = k.y; gl_PointSize = size * k.x * res.y / -mv.z * 1.2; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vS;
      void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = length(q); if (r > 1.) discard;
        float a = atan(q.y, q.x), rays = pow(abs(sin(a * 23. + vS * 40.)), 6.) * smoothstep(.15, .8, r), fluff = (.35 + .65 * r * r) * smoothstep(1., .7, r);
        gl_FragColor = vec4(vC * (fluff * .35 + rays * .2 * smoothstep(1., .75, r)), 1.); }`,
  }))
  pts.frustumCulled = false
  const st = [] // their stems, as lines
  list.forEach(([x, y, z]) => st.push(x, 0, z, x + R(-0.8, 0.8), y - 1.6, z))
  const stems = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(st, 3)), new THREE.LineBasicMaterial({ color: new THREE.Color(C.haze).multiplyScalar(0.05), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
  return [pts, stems]
}

// ---- the air: a divergence-free swirl (curl of a few travelling sine potentials), loop-periodic. JS for the simulated seeds.
// v = Σ A cos(k·p + φ + ωt) (k̂ × d): eddies 40–300 cm across, ~15 cm/s, turning over slowly
export function curlField(loop, n = 7, amp = 16) {
  const w0 = TAU / loop, terms = Array.from({ length: n }, (_, i) => {
    const k = V(R(-1, 1), R(-0.6, 0.6), R(-1, 1)).normalize().multiplyScalar(R(0.02, 0.14)), d = V(R(-1, 1), R(-1, 1), R(-1, 1)).normalize()
    return { k, c: k.clone().normalize().cross(d).multiplyScalar(amp * R(0.5, 1.2)), ph: R(TAU), w: w0 * Math.round(R(1, 6)) * (R() < 0.5 ? -1 : 1) }
  })
  return (p, t, o) => { for (const T of terms) o.addScaledVector(T.c, Math.cos(T.k.dot(p) + T.ph + T.w * t)); return o }
}

// ---- drifting seeds: thousands, closed-form (periodic: each crosses a box around `ctr` downwind once per loop, or twice),
// drawn as sprites of a seed seen side-on: the pappus fan, the beak, the achene; big and detailed when they pass the lens.
// `wo` (uniform) is extra distance blown downwind (a gust adds to it), `dens` how many are showing
export function drift(W, { n = 8000, box = [900, 220, 1400], ctr = V(0, 0, -300), U0 = 1, size = 1.6, loop = 24 } = {}) {
  const k = new Float32Array(n * 4), j = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) k.set([R(), R(), R(), Math.floor(R(1, 3))], i * 4), j.set([R(), R(), R(), R()], i * 4)
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)).setAttribute('k', new THREE.BufferAttribute(k, 4)).setAttribute('j', new THREE.BufferAttribute(j, 4))
  const u = { ...W, box: { value: V(...box) }, ctr: { value: ctr }, wo: { value: 0 }, dens: { value: 1 }, size: { value: size } }
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 LP[8], lc, haze, moonDir, box, ctr; uniform float LI[8], phase, wo, dens, size; uniform vec2 res; attribute vec4 k, j; varying vec3 vC; varying float vR, vT, vS;
      void main(){ float a = phase * 6.2831853;
        // downwind (+x) a whole number of box-lengths per loop; eddies as loop-periodic sines; slow fall and lift
        float x = mod(k.x * box.x + phase * box.x * k.w + wo * (.6 + .4 * j.x) - ctr.x + box.x * .5, box.x) - box.x * .5;
        vec3 p = vec3(x, 0., (k.z - .5) * box.z) + ctr;
        p.y = 4. + k.y * box.y + 18. * sin(a * 2. + j.y * 30.) + 10. * sin(a * 5. + j.z * 20. + x * .01);
        p.z += 25. * sin(a * 3. + j.x * 40. + x * .006);
        p.x += 20. * sin(a * 4. + j.w * 25.);
        float edge = smoothstep(.5, .4, abs(x) / box.x) * step(j.w, dens);
        vec4 mv = viewMatrix * vec4(p, 1.); vec3 vd = normalize(p - cameraPosition);
        vec3 c = haze * (.03 + 1.1 * pow(max(dot(vd, moonDir), 0.), 4.));
        for (int i = 0; i < 8; i++) { vec3 d = LP[i] - p; c += lc * LI[i] * 60. / (60. + dot(d, d)); }
        float px = size * res.y / -mv.z * 1.2;
        vC = c * edge * min(1., px / 2.) * (px > 2. ? 1. : px / 2.); vR = sin(a * 3. + j.z * 30.) * .35; vT = j.y; vS = px;
        gl_PointSize = clamp(px, 1.5, 160.); gl_Position = projectionMatrix * mv; if (edge <= 0. || mv.z > -2.) gl_Position = vec4(2., 2., 2., 1.); }`,
    fragmentShader: `varying vec3 vC; varying float vR, vT, vS;
      void main(){ vec2 q = gl_PointCoord * 2. - 1.; q.y = -q.y; float c = cos(vR), s = sin(vR); q = mat2(c, s, -s, c) * q;
        vec2 o = q - vec2(0., .05);                                                     // the beak's tip, where the fan springs from
        float e = length(o / vec2(.95, .32 + .1 * vT)), an = atan(o.y / (.32 + .1 * vT), o.x);
        float fan = step(-.12, o.y + o.x * o.x * .25) * smoothstep(1., .85, e) * (pow(abs(cos(an * (14. + 6. * vT))), mix(2., 40., smoothstep(4., 40., vS))) * .9 + .12);
        float tips = smoothstep(.1, 0., abs(e - .93)) * step(-.05, o.y);
        float beak = smoothstep(.025, 0., abs(q.x)) * step(-.72, q.y) * step(q.y, .05);
        float ach = smoothstep(1., .7, length((q - vec2(0., -.82)) / vec2(.05, .14)));
        float v = max(fan + tips * .5, beak * .8) + ach * .3;
        if (vS < 6.) v = smoothstep(1., 0., length(q)) * .5;                              // far: just a soft point
        gl_FragColor = vec4(vC * v, 1.); }`,
  }))
  pts.frustumCulled = false
  return { pts, u }
}

// ---- a light's trail: the last `n` positions as a fading line
export function trail(color, n = 90) {
  const pos = new Float32Array(n * 3), a = new Float32Array(n)
  for (let i = 0; i < n; i++) a[i] = 1 - i / (n - 1)
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('a', new THREE.BufferAttribute(a, 1))
  const m = new THREE.ShaderMaterial({ uniforms: { c: { value: color }, k: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float a; varying float vA; void main(){ vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 c; uniform float k; varying float vA; void main(){ gl_FragColor = vec4(c * vA * vA * k, 1.); }' })
  const line = new THREE.Line(g, m); line.frustumCulled = false
  let filled = false
  const push = (p, k) => {
    if (!filled) { for (let i = 0; i < n; i++) pos.set([p.x, p.y, p.z], i * 3); filled = true }
    pos.copyWithin(3, 0, (n - 1) * 3), pos.set([p.x, p.y, p.z], 0), (g.attributes.position.needsUpdate = true), (m.uniforms.k.value = k)
  }
  return { line, push, reset: () => (filled = false) }
}
