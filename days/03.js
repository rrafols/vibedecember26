import { go, THREE, C, U, R, TAU, DAY, noise, pointer } from '../lib/stage.js'

// eddy: paper lanterns (one per light: three on the 3rd) afloat on a winter pond. The water is a fluid simulation on the GPU (stable fluids:
// semi-Lagrangian advection, a pressure solve to keep it incompressible, vorticity confinement to keep its eddies alive):
// a slow gyre turns the pond, and the rocks in its path shed vortex streets behind them, dimpling the surface. The lanterns
// are rigid floats: dragged by the current under them, spun by its curl, knocking off the rocks and each other, and pushing
// back on the water. Each leaves a wake of foam that the flow winds into trails; the foam, the reeds, the snow and the
// rocks are lit only by the two lanterns (and a little lilac sky). Drag the mouse across the water to stir it.
const LOOP = 16, N = 256, L = 9, RAD = 4, H = L / N
const ROCKS = [[-1.3, -0.7, 0.36], [1.4, 0.9, 0.3], [0.4, -2, 0.4], [-1.9, 1.6, 0.26], [2.2, -1.05, 0.22]]
const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const vn = (x, y, z = 0) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), Lr = (a, b, t) => a + (b - a) * t
  return Lr(Lr(Lr(hash(X, Y, Z), hash(X + 1, Y, Z), u), Lr(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), Lr(Lr(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), Lr(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1
}
const f = x => x.toFixed(4)

const HEAD = `
  varying vec2 vUv; uniform vec2 tx;
  float solid(vec2 uv){
    vec2 w = (uv - .5) * ${f(L)};
    if (length(w) > ${f(RAD)}) return 1.;
    ${ROCKS.map(([x, z, r]) => `if (distance(w, vec2(${f(x)}, ${f(z)})) < ${f(r)}) return 1.;`).join(' ')}
    return 0.;
  }`

go('eddy', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.1)), (scene.environmentIntensity = 0.03)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3)
  const sky = new THREE.DirectionalLight(C.haze, 0.3)
  sky.position.set(-4, 9, -6), scene.add(sky)

  // --- the solver: full-screen passes between float render targets
  const rt = () => new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })
  const dbl = () => { let a = rt(), b = rt(); return { get r() { return a }, get w() { return b }, swap() { [a, b] = [b, a] } } }
  const vel = dbl(), dye = dbl(), prs = dbl(), div = rt(), curl = rt()
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera()
  quad.frustumCulled = false, qs.add(quad)
  const tx = { value: new THREE.Vector2(1 / N, 1 / N) }
  const mat = (fs, uniforms = {}) => new THREE.ShaderMaterial({ uniforms: { tx, ...uniforms }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: HEAD + fs, depthTest: false, depthWrite: false })
  const pass = (m, out) => { quad.material = m, renderer.setRenderTarget(out), renderer.render(qs, qc) }

  const NL = DAY, sp = { value: Array.from({ length: NL + 1 }, () => new THREE.Vector4()) }, spR = { value: [...Array(NL).fill(0.4), 0.6] } // a push per lantern, then the mouse
  const dyeSp = { value: Array.from({ length: NL }, () => new THREE.Vector3()) }, dt = { value: 1 / 60 }
  const mCurl = mat(`uniform sampler2D tV; void main(){
      float l = texture2D(tV, vUv - vec2(tx.x, 0.)).y, r = texture2D(tV, vUv + vec2(tx.x, 0.)).y, b = texture2D(tV, vUv - vec2(0., tx.y)).x, t = texture2D(tV, vUv + vec2(0., tx.y)).x;
      gl_FragColor = vec4((r - l - t + b) / ${f(2 * H)}, 0., 0., 1.); }`, { tV: { value: null } })
  const mForce = mat(`uniform sampler2D tV, tC; uniform float dt, phase; uniform vec4 sp[${NL + 1}]; uniform float spR[${NL + 1}];
    void main(){
      if (solid(vUv) > .5) { gl_FragColor = vec4(0.); return; }
      vec2 v = texture2D(tV, vUv).xy;
      float l = texture2D(tC, vUv - vec2(tx.x, 0.)).x, r = texture2D(tC, vUv + vec2(tx.x, 0.)).x, b = texture2D(tC, vUv - vec2(0., tx.y)).x, t = texture2D(tC, vUv + vec2(0., tx.y)).x, c = texture2D(tC, vUv).x;
      vec2 fo = .5 * vec2(abs(t) - abs(b), abs(r) - abs(l)); fo /= length(fo) + 1e-4;
      v += fo * c * vec2(1., -1.) * .55 * dt;                                          // vorticity confinement
      vec2 w = (vUv - .5) * ${f(L)}; float rr = length(w); vec2 tg = vec2(-w.y, w.x) / max(rr, 1e-3);
      float target = .85 * smoothstep(.3, 1.8, rr) * smoothstep(${f(RAD)}, ${f(RAD - 1.6)}, rr) * (1. + .25 * sin(phase * 12.566));
      v += tg * (target - dot(v, tg)) * .35 * dt;                                       // the gyre that turns the pond
      for (int i = 0; i < ${NL + 1}; i++) { vec2 d = w - sp[i].xy; v += sp[i].zw * exp(-dot(d, d) / (spR[i] * spR[i])); }
      gl_FragColor = vec4(v, 0., 1.);
    }`, { tV: { value: null }, tC: { value: null }, dt, phase: U.phase, sp, spR })
  const mAdvV = mat(`uniform sampler2D tV; uniform float dt; void main(){
      if (solid(vUv) > .5) { gl_FragColor = vec4(0.); return; }
      gl_FragColor = vec4(texture2D(tV, vUv - dt * texture2D(tV, vUv).xy / ${f(L)}).xy * .9995, 0., 1.); }`, { tV: { value: null }, dt })
  const mDiv = mat(`uniform sampler2D tV; void main(){
      float l = texture2D(tV, vUv - vec2(tx.x, 0.)).x, r = texture2D(tV, vUv + vec2(tx.x, 0.)).x, b = texture2D(tV, vUv - vec2(0., tx.y)).y, t = texture2D(tV, vUv + vec2(0., tx.y)).y;
      gl_FragColor = vec4((r - l + t - b) / ${f(2 * H)}, 0., 0., 1.); }`, { tV: { value: null } })
  const mJac = mat(`uniform sampler2D tP, tD; float at(vec2 o, float c){ return solid(vUv + o) > .5 ? c : texture2D(tP, vUv + o).x; }
    void main(){ float c = texture2D(tP, vUv).x;
      gl_FragColor = vec4((at(vec2(-tx.x, 0.), c) + at(vec2(tx.x, 0.), c) + at(vec2(0., -tx.y), c) + at(vec2(0., tx.y), c) - texture2D(tD, vUv).x * ${f(H * H)}) * .25, 0., 0., 1.); }`, { tP: { value: null }, tD: { value: null } })
  const mGrad = mat(`uniform sampler2D tP, tV; float at(vec2 o, float c){ return solid(vUv + o) > .5 ? c : texture2D(tP, vUv + o).x; }
    void main(){
      if (solid(vUv) > .5) { gl_FragColor = vec4(0.); return; }
      float c = texture2D(tP, vUv).x;
      gl_FragColor = vec4(texture2D(tV, vUv).xy - vec2(at(vec2(tx.x, 0.), c) - at(vec2(-tx.x, 0.), c), at(vec2(0., tx.y), c) - at(vec2(0., -tx.y), c)) / ${f(2 * H)}, 0., 1.); }`, { tP: { value: null }, tV: { value: null } })
  const mAdvD = mat(`uniform sampler2D tV, tQ; uniform float dt; uniform vec3 dyeSp[${NL}];
    void main(){
      vec2 v = texture2D(tV, vUv).xy, w = (vUv - .5) * ${f(L)};
      vec3 q = texture2D(tQ, vUv - dt * v / ${f(L)}).rgb * .993;
      for (int i = 0; i < ${NL}; i++) { vec2 d = w - dyeSp[i].xy; q.r += exp(-dot(d, d) * 14.) * dyeSp[i].z * 2.5; }
      ${ROCKS.map(([x, z, r]) => `{ float e = (distance(w, vec2(${f(x)}, ${f(z)})) - ${f(r)}) / .09; q.b += exp(-e * e) * length(v) * dt * 2.5; }`).join(' ')}
      gl_FragColor = vec4(min(q, vec3(1.5)) * (1. - solid(vUv)), 1.);
    }`, { tV: { value: null }, tQ: { value: null }, dt, dyeSp })

  const stepFluid = () => {
    mCurl.uniforms.tV.value = vel.r.texture, pass(mCurl, curl)
    mForce.uniforms.tV.value = vel.r.texture, (mForce.uniforms.tC.value = curl.texture), pass(mForce, vel.w), vel.swap()
    mAdvV.uniforms.tV.value = vel.r.texture, pass(mAdvV, vel.w), vel.swap()
    mDiv.uniforms.tV.value = vel.r.texture, pass(mDiv, div)
    mJac.uniforms.tD.value = div.texture
    for (let i = 0; i < 28; i++) mJac.uniforms.tP.value = prs.r.texture, pass(mJac, prs.w), prs.swap()
    mGrad.uniforms.tP.value = prs.r.texture, (mGrad.uniforms.tV.value = vel.r.texture), pass(mGrad, vel.w), vel.swap()
    mAdvD.uniforms.tV.value = vel.r.texture, (mAdvD.uniforms.tQ.value = dye.r.texture), pass(mAdvD, dye.w), dye.swap()
    renderer.setRenderTarget(null)
  }
  const px = new Float32Array(4), sample = (target, x, z) => {
    renderer.readRenderTargetPixels(target, Math.min(N - 1, Math.max(0, Math.floor((x / L + 0.5) * N))), Math.min(N - 1, Math.max(0, Math.floor((z / L + 0.5) * N))), 1, 1, px)
    return px
  }

  // --- the pond surface: dark water reflecting a lilac sky, dimpled where the water spins, glinting with both lanterns,
  // foam drawn by the flow and lit by them
  const LP = Array.from({ length: NL }, () => new THREE.Vector3())
  const WU = { ...U, tC: { value: null }, tD: { value: null }, LP: { value: LP }, lc: { value: lc }, bgc: { value: new THREE.Color(C.bg) } }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(L, L, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: WU,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform sampler2D tC, tD; uniform vec3 LP[${NL}], lc, haze, ink, bgc; uniform float phase; varying vec3 vW;
      float hgt(vec2 w){
        vec2 uv = w / ${f(L)} + .5; float a = phase * 6.2831853;
        return -abs(texture2D(tC, uv).x) * .008 + .0012 * (sin(w.x * 3.1 + a * 5.) + sin(w.y * 2.7 - a * 4. + w.x) + sin((w.x + w.y) * 4.3 + a * 7.)) * .33;
      }
      vec3 spec(vec3 n, vec3 v, vec3 lp){
        vec3 l = lp - vW; float d2 = dot(l, l); l = normalize(l); vec3 h = normalize(l + v);
        float nh = clamp(dot(n, h), 0., 1.), a2 = .012, dd = nh * nh * (a2 - 1.) + 1.;
        return lc * a2 / (3.14159 * dd * dd) * 1.6 / (1. + d2 * .35);
      }
      void main(){
        vec2 w = vW.xz; float r = length(w); if (r > ${f(RAD)}) discard;
        float e = ${f(H)}, hc = hgt(w);
        vec3 n = normalize(vec3(-(hgt(w + vec2(e, 0.)) - hc) / e, 1., -(hgt(w + vec2(0., e)) - hc) / e));
        vec3 v = normalize(cameraPosition - vW), rf = reflect(-v, n);
        float F = .02 + .98 * pow(1. - clamp(dot(n, v), 0., 1.), 5.);
        vec3 sky = bgc + haze * .06 * smoothstep(0., .7, rf.y) + ink * .006;
        float il = 0.; vec3 sl = vec3(0.);
        for (int i = 0; i < ${NL}; i++) { vec3 d = LP[i] - vW; il += 1. / (1. + dot(d, d) * 1.1); sl += spec(n, v, LP[i]); }
        vec3 col = mix(bgc * .6 + lc * il * .025, sky, F) + sl * F * 6.;
        vec3 q = texture2D(tD, w / ${f(L)} + .5).rgb; float foam = clamp(q.r + q.g + q.b * .8, 0., 1.5);
        col += (lc * il * .9 + haze * .05 + ink * .01) * foam;
        col *= smoothstep(${f(RAD)}, ${f(RAD - 0.08)}, r);
        gl_FragColor = vec4(col, 1.);
      }`,
  }))
  scene.add(water)

  // the bank: a snowy rim rising from the water's edge
  const bank = new THREE.RingGeometry(RAD - 0.15, 13, 200, 24).rotateX(-Math.PI / 2), bp = bank.attributes.position
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), r = Math.hypot(x, z); bp.setY(i, Math.min(1, Math.max(0, (r - RAD + 0.15) / 1.4)) ** 0.7 * 0.55 - 0.05 + 0.12 * vn(x * 0.7, z * 0.7, 2) * Math.min(1, r - RAD + 0.15)) }
  bank.computeVertexNormals()
  const snowMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).multiplyScalar(0.55), roughness: 0.85 })
  const bankM = new THREE.Mesh(bank, snowMat)
  bankM.receiveShadow = true, scene.add(bankM)

  // rocks: lumps in the current, snow-capped
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x2c2a2b, roughness: 0.8, flatShading: true })
  rockMat.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vWn;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWn = normalize(mat3(modelMatrix) * objectNormal);')
    s.fragmentShader = 'varying vec3 vWn;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.6, .62, .68), smoothstep(.55, .85, vWn.y));')
  }
  ROCKS.forEach(([x, z, r], k) => {
    const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), s = 1 + 0.25 * vn(a * 1.8 + k * 7, b * 1.8, c * 1.8) + 0.08 * vn(a * 5, b * 5 + k, c * 5); p.setXYZ(i, a * s, b * s * 0.75, c * s) }
    g.computeVertexNormals()
    const m = new THREE.Mesh(g, rockMat)
    m.position.set(x, -0.12, z), m.scale.setScalar(r * 1.15), (m.rotation.y = k), (m.castShadow = m.receiveShadow = true), scene.add(m)
  })

  // reeds round the edge, swaying
  const NR = 2600, reedMat = new THREE.MeshStandardMaterial({ color: 0x3a3a2a, roughness: 0.8 })
  reedMat.onBeforeCompile = s => {
    s.uniforms.phase = U.phase
    s.vertexShader = 'uniform float phase;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float k = position.y * position.y, ip = instanceMatrix[3].x * .7 + instanceMatrix[3].z * .5, a = phase * 6.2831853;
      transformed.x += k * (.06 * sin(a * 2. + ip) + .03 * sin(a * 5. + ip * 2.)); transformed.z += k * .04 * sin(a * 3. + ip * 1.3);`)
  }
  const reeds = new THREE.InstancedMesh(new THREE.ConeGeometry(0.014, 1, 4).translate(0, 0.5, 0), reedMat, NR), rm = new THREE.Matrix4(), rq = new THREE.Quaternion()
  for (let i = 0; i < NR; i++) {
    const clump = Math.floor(R(40)), ca = (clump / 40) * TAU + vn(clump, 1) * 0.3, a = ca + R(-0.09, 0.09), r = RAD + R(-0.35, 0.5)
    rq.setFromEuler(new THREE.Euler(R(-0.15, 0.15), R(TAU), R(-0.15, 0.15)))
    reeds.setMatrixAt(i, rm.compose(new THREE.Vector3(Math.cos(a) * r, -0.05, Math.sin(a) * r), rq, new THREE.Vector3(1, R(0.5, 1.4), 1)))
  }
  reeds.castShadow = reeds.receiveShadow = true, scene.add(reeds)

  // the lanterns: paper boxes on wooden floats, a candle's light in each
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.8 })
  const paper = new THREE.MeshBasicMaterial({ color: lc.clone().lerp(new THREE.Color(C.ink), 0.15).multiplyScalar(0.75) }) // lit from within: paper glows, it isn't lit
  const lan = Array.from({ length: NL }, (_, i) => { const a = 0.3 + (i / NL) * TAU; return [Math.cos(a) * 2, Math.sin(a) * 2] }).map(([x, z], i) => {
    const g = new THREE.Group(), add = (geo, m, y, cast = true) => { const o = new THREE.Mesh(geo, m); o.position.y = y, (o.castShadow = cast), g.add(o); return o }
    add(new THREE.BoxGeometry(0.5, 0.06, 0.5), wood, 0.02)
    add(new THREE.BoxGeometry(0.36, 0.4, 0.36, 1, 1, 1), paper, 0.26, false)
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const o = add(new THREE.BoxGeometry(0.02, 0.42, 0.02), wood, 0.26); o.position.x = a * 0.18, (o.position.z = b * 0.18) }
    const light = new THREE.PointLight(lc, 1.3, 0, 1.6)
    light.position.y = 0.22, (light.castShadow = true), light.shadow.mapSize.set(512, 512), (light.shadow.bias = -0.004), (light.shadow.camera.near = 0.05), g.add(light)
    scene.add(g)
    return { g, light, p: new THREE.Vector2(x, z), v: new THREE.Vector2(), u: new THREE.Vector2(), a: R(TAU), w: 0, k: i }
  })

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), prev = new THREE.Vector3()
  let mouseOn = false
  const step = (p, h) => {
    // the floats: drag toward the current, spin with its curl, collide, and push back on the water
    for (const o of lan) {
      const u = sample(vel.r, o.p.x, o.p.y); o.u.set(u[0], u[1])
      const c = sample(curl, o.p.x, o.p.y)[0]
      o.v.addScaledVector(o.u.clone().sub(o.v), 3 * h), o.p.addScaledVector(o.v, h)
      o.w += (c * 0.5 - o.w) * 2 * h, (o.a += o.w * h)
      for (const [x, z, r] of ROCKS) {
        const d = o.p.clone().sub(new THREE.Vector2(x, z)), l = d.length(), m = r + 0.36
        if (l < m) { d.divideScalar(l), o.p.addScaledVector(d, m - l); const vn = o.v.dot(d); if (vn < 0) o.v.addScaledVector(d, -1.4 * vn) }
      }
      const rr = o.p.length(); if (rr > RAD - 0.5) { o.p.multiplyScalar((RAD - 0.5) / rr); const vn = o.v.dot(o.p) / o.p.length(); if (vn > 0) o.v.addScaledVector(o.p.clone().normalize(), -1.4 * vn) }
    }
    for (let i = 0; i < NL; i++) for (let j = i + 1; j < NL; j++) { // the lanterns knock into each other
      const A = lan[i], B = lan[j], d = B.p.clone().sub(A.p), l = d.length()
      if (l < 0.72) { d.divideScalar(l), A.p.addScaledVector(d, -(0.72 - l) / 2), B.p.addScaledVector(d, (0.72 - l) / 2); const rv = B.v.clone().sub(A.v).dot(d); if (rv < 0) A.v.addScaledVector(d, rv * 0.75), B.v.addScaledVector(d, -rv * 0.75) }
    }
    lan.forEach((o, i) => { sp.value[i].set(o.p.x, o.p.y, (o.v.x - o.u.x) * 0.25, (o.v.y - o.u.y) * 0.25), dyeSp.value[i].set(o.p.x, o.p.y, 0.05 + o.v.length() * 0.08) })
    sp.value[NL].z = sp.value[NL].w = 0
    if (mouseOn && ray.ray.intersectPlane(plane, hit)) { const mv = hit.clone().sub(prev).divideScalar(Math.max(h, 1e-3)).clampLength(0, 4); sp.value[NL].set(hit.x, hit.z, mv.x * 0.15, mv.z * 0.15), prev.copy(hit) }
    dt.value = h, stepFluid()
  }
  for (let i = 0; i < 480; i++) step(((i - 480) / 60 / LOOP + 1) % 1, 1 / 60)

  let last = 0
  return (t, p) => {
    const h = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (pointer.active) { ray.setFromCamera(pointer, camera); if (!mouseOn && ray.ray.intersectPlane(plane, prev)) mouseOn = true }
    if (h > 0) step(p, h)
    lan.forEach((o, i) => {
      const bob = Math.sin(p * TAU * 3 + i * 2) * 0.015, tilt = o.v.clone().sub(o.u).multiplyScalar(0.25)
      o.g.position.set(o.p.x, bob, o.p.y), o.g.rotation.set(tilt.y + Math.sin(p * TAU * 2 + i) * 0.03, o.a, -tilt.x + Math.cos(p * TAU * 2 + i) * 0.03)
      o.light.intensity = 1.3 * (1 + Math.sin(p * TAU * 13 + i * 3) * 0.05 + Math.sin(p * TAU * 31 + i) * 0.03)
      o.light.getWorldPosition(LP[i])
    })
    WU.tC.value = curl.texture, (WU.tD.value = dye.r.texture)
  }
}, { loop: LOOP, eye: [0, 7, 7.5], fog: 0.02, bloom: 0.6, blend: 3, drift: 0.4, parallax: 0.3 })
