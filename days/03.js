import { go, THREE, C, U, R, TAU, DAY, noise, pointer } from '../lib/stage.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// eddy: paper lanterns (one per light: three on the 3rd) afloat on a winter pond under a lilac moon. The water is a fluid
// simulation on the GPU (stable fluids: semi-Lagrangian advection, a pressure solve to keep it incompressible, vorticity
// confinement to keep its eddies alive): a slow gyre turns the pond, and the stones in its path shed vortex streets behind
// them, dimpling the surface. The lanterns are rigid floats: dragged by the current, spun by its curl, knocking off the
// stones and each other, pushing back on the water, leaving wakes of foam that the flow winds into trails. Three frogs keep
// to their circuits of stepping stones: crouch, leap, reach, land; each takeoff and landing rings the water (a second,
// wave-equation sim) and kicks up a puff of snow. Ice shelves the shore, mist drifts over the water, reeds and cattails
// stand frozen at the edge. Drag the mouse across the water to stir it.
const LOOP = 16, N = 256, L = 9, RAD = 4, WALL = 3.62, H = L / N
// stones: x, z, radius, flat (stepping stones are low and flat)
const ROCKS = [[-1.3, -0.7, 0.36, 0], [1.4, 0.9, 0.3, 0], [0.4, -2, 0.4, 0], [-1.9, 1.6, 0.26, 0], [2.2, -1.05, 0.22, 0], [-0.3, 0.5, 0.2, 1], [0.5, 1.75, 0.18, 1], [-0.9, 2.4, 0.17, 1], [1, -0.7, 0.19, 1], [-2.5, -0.2, 0.2, 1], [2.7, 0.4, 0.17, 1], [-0.6, -1.8, 0.18, 1]]
// each frog's circuit of stones, and where in the loop it sets off
const FROGS = [{ path: [0, 5, 6, 7, 3, 9], off: 0 }, { path: [8, 1, 10, 4, 2, 11], off: 0.37 }, { path: [6, 1, 5], off: 0.71 }]
const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const vn = (x, y, z = 0) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), Lr = (a, b, t) => a + (b - a) * t
  return Lr(Lr(Lr(hash(X, Y, Z), hash(X + 1, Y, Z), u), Lr(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), Lr(Lr(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), Lr(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1
}
const f = x => x.toFixed(4), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const bankY = (x, z) => { const r = Math.hypot(x, z); return Math.min(1, Math.max(0, (r - RAD + 0.15) / 1.4)) ** 0.7 * 0.55 - 0.05 + 0.12 * vn(x * 0.7, z * 0.7, 2) * Math.min(1, Math.max(0, r - RAD + 0.15)) }

const HEAD = `
  varying vec2 vUv; uniform vec2 tx;
  float solid(vec2 uv){
    vec2 w = (uv - .5) * ${f(L)};
    if (length(w) > ${f(WALL)}) return 1.;
    ${ROCKS.map(([x, z, r]) => `if (distance(w, vec2(${f(x)}, ${f(z)})) < ${f(r)}) return 1.;`).join(' ')}
    return 0.;
  }`
// world position, world normal, and a lift (object space) for shaders on plain or instanced meshes
const WORLD = `
  vec4 wpos = vec4(transformed, 1.); vec3 wnrm = objectNormal; mat3 toW = mat3(modelMatrix);
  #ifdef USE_INSTANCING
    wpos = instanceMatrix * wpos; wnrm = mat3(instanceMatrix) * wnrm; toW = toW * mat3(instanceMatrix);
  #endif
  wpos = modelMatrix * wpos; wnrm = normalize(mat3(modelMatrix) * wnrm);`

go('eddy', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.1)), (scene.environmentIntensity = 0.03)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3), haze = new THREE.Color(C.haze)
  // a lilac moon, low behind the pond, casting long shadows
  const moon = new THREE.DirectionalLight(C.haze, 0.75)
  moon.position.set(-5, 8, -7), (moon.castShadow = true), moon.shadow.mapSize.set(2048, 2048), (moon.shadow.bias = -0.0006)
  Object.assign(moon.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 }), scene.add(moon)

  scene.fog.color.lerp(haze, 0.14), (scene.fog.density = 0.03) // lilac air

  // --- the solver: full-screen passes between float render targets
  const rt = () => new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })
  const dbl = () => { let a = rt(), b = rt(); return { get r() { return a }, get w() { return b }, swap() { [a, b] = [b, a] } } }
  const vel = dbl(), dye = dbl(), prs = dbl(), rip = dbl(), div = rt(), curl = rt()
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera()
  quad.frustumCulled = false, qs.add(quad)
  const tx = { value: new THREE.Vector2(1 / N, 1 / N) }
  const mat = (fs, uniforms = {}) => new THREE.ShaderMaterial({ uniforms: { tx, ...uniforms }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: HEAD + fs, depthTest: false, depthWrite: false })
  const pass = (m, out) => { quad.material = m, renderer.setRenderTarget(out), renderer.render(qs, qc) }

  const NL = DAY, sp = { value: Array.from({ length: NL + 1 }, () => new THREE.Vector4()) }, spR = { value: [...Array(NL).fill(0.4), 0.6] } // a push per lantern, then the mouse
  const dyeSp = { value: Array.from({ length: NL }, () => new THREE.Vector3()) }, dt = { value: 1 / 60 }, drops = { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }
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
      float target = .85 * smoothstep(.3, 1.8, rr) * smoothstep(${f(WALL)}, ${f(WALL - 1.6)}, rr) * (1. + .25 * sin(phase * 12.566));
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
      ${ROCKS.map(([x, z, r]) => `{ float e = (distance(w, vec2(${f(x)}, ${f(z)})) - ${f(r)}) / .09; q.b += exp(-e * e) * length(v) * dt * .9; }`).join(' ')}
      gl_FragColor = vec4(min(q, vec3(1.5)) * (1. - solid(vUv)), 1.);
    }`, { tV: { value: null }, tQ: { value: null }, dt, dyeSp })
  // rings on the water: the wave equation, struck where the frogs leave and land
  const mRip = mat(`uniform sampler2D tR; uniform vec4 drops[4];
    void main(){
      if (solid(vUv) > .5) { gl_FragColor = vec4(0.); return; }
      vec4 c = texture2D(tR, vUv);
      float s = texture2D(tR, vUv + vec2(tx.x, 0.)).x + texture2D(tR, vUv - vec2(tx.x, 0.)).x + texture2D(tR, vUv + vec2(0., tx.y)).x + texture2D(tR, vUv - vec2(0., tx.y)).x;
      float h = (s * .5 - c.y) * .988; vec2 w = (vUv - .5) * ${f(L)};
      for (int i = 0; i < 4; i++) { float e = (distance(w, drops[i].xy) - drops[i].z) / .06; h += drops[i].w * exp(-e * e); }
      gl_FragColor = vec4(h, c.x, 0., 1.);
    }`, { tR: { value: null }, drops })

  const stepFluid = () => {
    mCurl.uniforms.tV.value = vel.r.texture, pass(mCurl, curl)
    mForce.uniforms.tV.value = vel.r.texture, (mForce.uniforms.tC.value = curl.texture), pass(mForce, vel.w), vel.swap()
    mAdvV.uniforms.tV.value = vel.r.texture, pass(mAdvV, vel.w), vel.swap()
    mDiv.uniforms.tV.value = vel.r.texture, pass(mDiv, div)
    mJac.uniforms.tD.value = div.texture
    for (let i = 0; i < 28; i++) mJac.uniforms.tP.value = prs.r.texture, pass(mJac, prs.w), prs.swap()
    mGrad.uniforms.tP.value = prs.r.texture, (mGrad.uniforms.tV.value = vel.r.texture), pass(mGrad, vel.w), vel.swap()
    mAdvD.uniforms.tV.value = vel.r.texture, (mAdvD.uniforms.tQ.value = dye.r.texture), pass(mAdvD, dye.w), dye.swap()
    mRip.uniforms.tR.value = rip.r.texture, pass(mRip, rip.w), rip.swap()
    renderer.setRenderTarget(null)
  }
  const px = new Float32Array(4), sample = (target, x, z) => {
    renderer.readRenderTargetPixels(target, Math.min(N - 1, Math.max(0, Math.floor((x / L + 0.5) * N))), Math.min(N - 1, Math.max(0, Math.floor((z / L + 0.5) * N))), 1, 1, px)
    return px
  }

  // --- the pond surface: dark water reflecting a lilac sky (brighter toward the horizon), dimpled where the water spins and
  // ringed where the frogs strike it, glinting with the lanterns, foam drawn by the flow and lit by them
  const LP = Array.from({ length: NL }, () => V())
  const WU = { ...U, tC: { value: null }, tD: { value: null }, tR: { value: null }, LP: { value: LP }, lc: { value: lc }, bgc: { value: new THREE.Color(C.bg) } }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(L, L, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: WU,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform sampler2D tC, tD, tR; uniform vec3 LP[${NL}], lc, haze, ink, bgc; uniform float phase; varying vec3 vW;
      float hgt(vec2 w){
        vec2 uv = w / ${f(L)} + .5; float a = phase * 6.2831853;
        vec2 o = vec2(${f(2.5 / N)}, 0.);
        float c = (abs(texture2D(tC, uv).x) * 2. + abs(texture2D(tC, uv + o).x) + abs(texture2D(tC, uv - o).x) + abs(texture2D(tC, uv + o.yx).x) + abs(texture2D(tC, uv - o.yx).x)) / 6.; // the dimples, smoothed: the grid mustn't show
        return -c * .005 + texture2D(tR, uv).x * .012 + .0008 * (sin(w.x * 3.1 + a * 5.) + sin(w.y * 2.7 - a * 4. + w.x) + sin((w.x + w.y) * 4.3 + a * 7.)) * .33;
      }
      vec3 spec(vec3 n, vec3 v, vec3 lp){
        vec3 l = lp - vW; float d2 = dot(l, l); l = normalize(l); vec3 h = normalize(l + v);
        float nh = clamp(dot(n, h), 0., 1.), a2 = .045, dd = nh * nh * (a2 - 1.) + 1.;
        return lc * a2 / (3.14159 * dd * dd) * 1.6 / (1. + d2 * .35);
      }
      void main(){
        vec2 w = vW.xz; float r = length(w); if (r > ${f(RAD)}) discard;
        float e = ${f(H * 2.5)}, hc = hgt(w);
        vec3 n = normalize(vec3(-(hgt(w + vec2(e, 0.)) - hc) / e, 1., -(hgt(w + vec2(0., e)) - hc) / e));
        vec3 v = normalize(cameraPosition - vW), rf = reflect(-v, n);
        float F = .02 + .98 * pow(1. - clamp(dot(n, v), 0., 1.), 5.);
        vec3 sky = bgc + haze * (.07 + .2 * (1. - clamp(rf.y, 0., 1.))) + ink * .006;
        float il = 0.; vec3 sl = vec3(0.);
        for (int i = 0; i < ${NL}; i++) { vec3 d = LP[i] - vW; il += 1. / (1. + dot(d, d) * 1.1); sl += spec(n, v, LP[i]); }
        vec3 col = mix(bgc * .6 + haze * .006 + lc * il * .025, sky, F) + sl * F * 4.;
        vec3 q = texture2D(tD, w / ${f(L)} + .5).rgb; float foam = clamp(q.r + q.b * .5, 0., 1.5);
        col += (lc * il * .55 + haze * .06 + ink * .008) * foam;
        gl_FragColor = vec4(col, 1.);
      }`,
  }))
  scene.add(water)

  // the ice shelf round the shore: thin, cracked, pale lilac, its inner edge ragged, snow drifted on its outer edge
  const iceMat = new THREE.MeshStandardMaterial({ color: haze.clone().lerp(new THREE.Color(C.ink), 0.45).multiplyScalar(0.55), roughness: 0.12 })
  iceMat.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vIp;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvIp = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + `varying vec3 vIp;
      vec2 h2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
      float cracks(vec2 p){ vec2 i = floor(p), fr = fract(p); float f1 = 9., f2 = 9.;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), d = g + h2(i + g) - fr; float l = dot(d, d); if (l < f1) { f2 = f1; f1 = l; } else if (l < f2) f2 = l; }
        return smoothstep(.07, 0., sqrt(f2) - sqrt(f1)); }
      ` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float ir = length(vIp.xz), ia = atan(vIp.z, vIp.x), edge = ${f(WALL)} + .08 * sin(ia * 7. + 1.) + .1 * snoise(vec3(vIp.xz * 1.3, 1.));
        if (ir < edge) discard;
        float ck = max(cracks(vIp.xz * 3.2), cracks(vIp.xz * 9. + 4.) * .5);
        diffuseColor.rgb *= mix(.45, 1., smoothstep(edge, edge + .3, ir)) * (1. - ck * .55);
        float drift = smoothstep(${f(RAD - 0.15)}, ${f(RAD + 0.2)}, ir + snoise(vec3(vIp.xz * 2.5, 3.)) * .15);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .6, .7), drift);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.12, .8, drift) + ck * .3;')
  }
  const ice = new THREE.Mesh(new THREE.RingGeometry(WALL - 0.3, RAD + 0.3, 220, 4).rotateX(-Math.PI / 2), iceMat)
  ice.position.y = 0.012, (ice.receiveShadow = true), scene.add(ice)

  // the bank: a snowy rim rising from the shore, lilac in the moonlight
  const bank = new THREE.RingGeometry(RAD - 0.15, 13, 200, 24).rotateX(-Math.PI / 2), bp = bank.attributes.position
  for (let i = 0; i < bp.count; i++) bp.setY(i, bankY(bp.getX(i), bp.getZ(i)))
  bank.computeVertexNormals()
  const bankM = new THREE.Mesh(bank, new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).lerp(haze, 0.18).multiplyScalar(0.58), roughness: 0.85 }))
  bankM.receiveShadow = true, scene.add(bankM)

  // stone: layered rock, glazed with ice at the waterline, snow lying (and built up) on what faces the sky
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 })
  rockMat.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vRp, vRn;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      ${WORLD}
      float cap = smoothstep(.5, .85, wnrm.y); transformed += inverse(toW) * vec3(0., .035 * cap, 0.);
      vRp = wpos.xyz; vRn = wnrm;`)
    s.fragmentShader = noise + 'varying vec3 vRp, vRn;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float n = snoise(vRp * 2.3) * .5 + snoise(vRp * 7.) * .25, strata = .5 + .5 * sin(vRp.y * 38. + n * 3.);
      vec3 rock = mix(vec3(.11, .1, .1), vec3(.2, .18, .17), strata * .6 + n * .3);
      float glaze = smoothstep(.09, .02, abs(vRp.y - .01)) * (.7 + .3 * n), snowy = smoothstep(.5, .82, vRn.y + n * .15);
      diffuseColor.rgb = mix(mix(rock, vec3(.3, .28, .42), glaze), vec3(.5, .49, .6), snowy);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .12, glaze * (1. - snowy));')
  }
  const tops = []
  ROCKS.forEach(([x, z, r, flat], k) => {
    let g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i), b = p.getY(i), c = p.getZ(i), ridge = 1 - Math.abs(vn(a * 3.5 + k, b * 3.5, c * 3.5 - k))
      const s = 1 + 0.22 * vn(a * 1.6 + k * 7, b * 1.6, c * 1.6) + 0.1 * ridge + 0.04 * vn(a * 9, b * 9 + k, c * 9)
      p.setXYZ(i, a * s, Math.max(b * s, flat ? -0.6 : -1) * (flat ? 0.45 : 0.75), c * s)
    }
    g.deleteAttribute('normal'), g.deleteAttribute('uv'), (g = mergeVertices(g)), g.computeVertexNormals()
    const m = new THREE.Mesh(g, rockMat)
    m.position.set(x, flat ? -0.05 : -0.12, z), m.scale.setScalar(r * 1.15), (m.rotation.y = k), (m.castShadow = m.receiveShadow = true), scene.add(m)
    m.updateMatrixWorld(), tops.push(m)
  })
  // where a frog sits on each stone: straight down onto its top
  const down = new THREE.Raycaster()
  const seat = tops.map((m, k) => { down.set(V(ROCKS[k][0], 3, ROCKS[k][1]), V(0, -1, 0)); const h = down.intersectObject(m)[0]; return h ? h.point.clone().add(V(0, 0.03, 0)) : V(ROCKS[k][0], 0.15, ROCKS[k][1]) })

  // pebbles on the bank, and a fallen log half-buried in snow
  const pebGeo = (() => { let g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const s = 1 + 0.25 * vn(p.getX(i) * 2, p.getY(i) * 2, p.getZ(i) * 2); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.6, p.getZ(i) * s) } g.deleteAttribute('normal'), g.deleteAttribute('uv'), (g = mergeVertices(g)), g.computeVertexNormals(); return g })()
  const pebbles = new THREE.InstancedMesh(pebGeo, rockMat, 420), pm = new THREE.Matrix4(), pq = new THREE.Quaternion()
  for (let i = 0; i < 420; i++) {
    const a = R(TAU), r = RAD + 0.25 + R() ** 1.5 * 1.2, x = Math.cos(a) * r, z = Math.sin(a) * r, s = R(0.015, 0.045)
    pebbles.setMatrixAt(i, pm.compose(V(x, bankY(x, z) - s * 0.2, z), pq.setFromEuler(new THREE.Euler(R(-0.3, 0.3), R(TAU), R(-0.3, 0.3))), V(s, s, s * R(0.7, 1.3))))
  }
  pebbles.castShadow = pebbles.receiveShadow = true, scene.add(pebbles)
  const bark = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.9 })
  bark.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vWn;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWn = normalize(mat3(modelMatrix) * objectNormal);')
    s.fragmentShader = 'varying vec3 vWn;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .72, .8), smoothstep(.35, .8, vWn.y));')
  }
  const logPts = [2.45, 2.62, 2.8, 2.98].map((a, i) => { const r = RAD + 0.55 + i * 0.05, x = Math.cos(a) * r, z = Math.sin(a) * r; return V(x, bankY(x, z) + 0.08, z) })
  const logC = new THREE.CatmullRomCurve3(logPts), logG = new THREE.TubeGeometry(logC, 40, 1, 12), lp = logG.attributes.position, lcv = V(), lv = V()
  for (let i = 0; i <= 40; i++) { logC.getPointAt(i / 40, lcv); for (let j = 0; j <= 12; j++) { const n = i * 13 + j; lv.fromBufferAttribute(lp, n).sub(lcv).multiplyScalar((0.17 - 0.05 * (i / 40)) * (1 + 0.06 * vn(i * 0.5, j))).add(lcv), lp.setXYZ(n, lv.x, lv.y, lv.z) } }
  logG.computeVertexNormals()
  const log = new THREE.Mesh(logG, bark)
  log.castShadow = log.receiveShadow = true, scene.add(log)

  // reeds and cattails round the edge, frozen into the ice, swaying, frost on their tips
  const sway = `#include <begin_vertex>
    vec4 iw = instanceMatrix * vec4(position, 1.); float hh = max(iw.y + .05, 0.), k = hh * hh, ip = instanceMatrix[3].x * .7 + instanceMatrix[3].z * .5, a = phase * 6.2831853;
    transformed.x += k * (.06 * sin(a * 2. + ip) + .03 * sin(a * 5. + ip * 2.)); transformed.z += k * .04 * sin(a * 3. + ip * 1.3); vH = hh;`
  const swaying = (color, frost) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8 })
    m.onBeforeCompile = s => {
      s.uniforms.phase = U.phase
      s.vertexShader = 'uniform float phase; varying float vH;\n' + s.vertexShader.replace('#include <begin_vertex>', sway)
      s.fragmentShader = 'varying float vH;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.6, .58, .72), smoothstep(.55, 1.3, vH) * ${f(frost)});`)
    }
    return m
  }
  const NR = 2600, reeds = new THREE.InstancedMesh(new THREE.ConeGeometry(0.02, 1, 5).translate(0, 0.5, 0), swaying(0x3a3a2a, 0.55), NR), rm = new THREE.Matrix4(), rq = new THREE.Quaternion(), heads = []
  for (let i = 0; i < NR; i++) {
    const clump = Math.floor(R(40)), ca = (clump / 40) * TAU + vn(clump, 1) * 0.3, a = ca + R(-0.09, 0.09), r = RAD + R(-0.35, 0.5), h = R(0.5, 1.4), x = Math.cos(a) * r, z = Math.sin(a) * r
    rq.setFromEuler(new THREE.Euler(R(-0.15, 0.15), R(TAU), R(-0.15, 0.15)))
    reeds.setMatrixAt(i, rm.compose(V(x, -0.05, z), rq, V(1, h, 1)))
    if (h > 1.05 && R() < 0.35) heads.push(rm.compose(V(x, -0.05, z), rq, V(1, 1, 1)).clone().multiply(new THREE.Matrix4().makeTranslation(0, h * 0.8, 0)))
  }
  reeds.castShadow = reeds.receiveShadow = true, scene.add(reeds)
  const cattails = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.026, 0.11, 4, 10), swaying(0x3d2b1e, 0.3), heads.length)
  heads.forEach((m, i) => cattails.setMatrixAt(i, m)), (cattails.castShadow = true), scene.add(cattails)

  // mist over the water: three thin sheets, drifting and turning a little, lilac, warmed where the lanterns are
  const mists = [0.07, 0.2, 0.36].map((y, k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L + 2, L + 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { ...U, LP: { value: LP }, lc: { value: lc }, layer: { value: k } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: noise + `
        uniform vec3 LP[${NL}], lc, haze; uniform float phase, layer; varying vec3 vW;
        void main(){
          float a = .35 * sin(phase * 6.2831853 + layer * 2.), c = cos(a), s = sin(a), r = length(vW.xz);
          vec2 q = mat2(c, -s, s, c) * vW.xz, o = vec2(cos(phase * 6.2831853), sin(phase * 6.2831853)) * .6;
          float n = snoise(vec3(q * .45 + o, layer * 3.)) * .6 + snoise(vec3(q * 1.1 - o * 1.3, layer * 3. + 5.)) * .4;
          float d = smoothstep(-.1, .8, n) * smoothstep(${f(RAD + 0.8)}, ${f(RAD - 0.6)}, r) * (.55 + .45 * smoothstep(.3, 2.5, r));
          float il = 0.; for (int i = 0; i < ${NL}; i++) { vec3 e = LP[i] - vW; il += 1. / (1. + dot(e, e) * 2.5); }
          gl_FragColor = vec4((haze * .03 + lc * il * .035) * d, 1.);
        }`,
    }))
    m.position.y = y, (m.renderOrder = 4), scene.add(m)
    return m
  })

  // the lanterns: paper on a frame of thin wood, on a float of slats, a candle's light in each
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.8 }), flick = Array.from({ length: NL }, () => ({ value: 1 }))
  const paperMat = k => new THREE.ShaderMaterial({ // lit from within: the paper glows, brighter at its heart, its fibres and the ribs behind it showing
    uniforms: { lc: { value: lc }, ink: U.ink, flick: flick[k] },
    vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 lc, ink; uniform float flick; varying vec2 vUv; varying vec3 vN;
      void main(){
        vec2 c = vUv - .5; float vig = 1. - dot(c, c) * 1.8, fib = .82 + .18 * snoise(vec3(vUv * vec2(42., 9.), abs(vN.x) * 3. + vN.z));
        float rib = 1. - .4 * (smoothstep(.012, 0., abs(vUv.x - .34)) + smoothstep(.012, 0., abs(vUv.x - .66)) + smoothstep(.012, 0., abs(vUv.y - .5)));
        gl_FragColor = vec4(mix(lc, ink, .2) * vig * fib * rib * (vN.y > .5 ? .25 : 1.) * .6 * flick, 1.);
      }`,
  })
  const lan = Array.from({ length: NL }, (_, i) => { const a = 0.3 + (i / NL) * TAU; return [Math.cos(a) * 2, Math.sin(a) * 2] }).map(([x, z], i) => {
    const g = new THREE.Group(), add = (geo, m, y, cast = true) => { const o = new THREE.Mesh(geo, m); o.position.y = y, (o.castShadow = cast), g.add(o); return o }
    for (let s = 0; s < 4; s++) { const o = add(new THREE.BoxGeometry(0.5, 0.035, 0.11), wood, 0.03); o.position.z = -0.18 + s * 0.12 }
    for (const zz of [-0.15, 0.15]) { const o = add(new THREE.BoxGeometry(0.06, 0.03, 0.5), wood, 0.0); o.position.x = zz }
    add(new THREE.BoxGeometry(0.36, 0.4, 0.36), paperMat(i), 0.26, false)
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const o = add(new THREE.BoxGeometry(0.022, 0.44, 0.022), wood, 0.26); o.position.x = a * 0.185, (o.position.z = b * 0.185) }
    for (const y of [0.06, 0.46]) for (const [w, d] of [[0.39, 0.02], [0.02, 0.39]]) for (const sgn of [-1, 1]) { const o = add(new THREE.BoxGeometry(w, 0.02, d), wood, y); w > d ? (o.position.z = sgn * 0.185) : (o.position.x = sgn * 0.185) }
    const arch = add(new THREE.TorusGeometry(0.15, 0.01, 6, 20, Math.PI), wood, 0.47)
    arch.rotation.y = i
    const light = new THREE.PointLight(lc, 0.95, 0, 1.6)
    light.position.y = 0.22, (light.castShadow = true), light.shadow.mapSize.set(512, 512), (light.shadow.bias = -0.004), (light.shadow.camera.near = 0.05), g.add(light)
    scene.add(g)
    return { g, light, p: new THREE.Vector2(x, z), v: new THREE.Vector2(), u: new THREE.Vector2(), a: R(TAU), w: 0, k: i }
  })

  // --- the frogs: a body, head and throat; glossy eyes with lilac irises; legs of jointed segments, set each frame from a
  // pose: crouched (sitting), compressed (about to leap), or stretched out behind (in flight)
  // low-poly: faceted solids, flat-shaded; each facet its own shade of green, the underside paler
  const facets = (geo, under) => {
    geo = geo.toNonIndexed()
    const p = geo.attributes.position, c = [], a = new THREE.Color(0x4f6136), b = new THREE.Color(0x2f3d22), pale = new THREE.Color(0x9a9274)
    for (let i = 0; i < p.count; i += 3) {
      const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, k = hash(i, 7, 3), col = a.clone().lerp(b, k * 0.8)
      if (under && cy < -0.25) col.lerp(pale, 0.75)
      for (let j = 0; j < 3; j++) c.push(col.r, col.g, col.b)
    }
    return geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
  }
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.45 })
  const belly = new THREE.MeshStandardMaterial({ color: 0x9a9274, flatShading: true, roughness: 0.5 }), eyeM = new THREE.MeshStandardMaterial({ color: haze.clone().multiplyScalar(0.6), flatShading: true, roughness: 0.15 }), pupilM = new THREE.MeshStandardMaterial({ color: 0x050505, flatShading: true, roughness: 0.1 })
  const seg = (r, l) => facets(new THREE.CylinderGeometry(r * 0.8, r, l + r * 2, 3).translate(0, (l + r * 2) / 2, 0)) // a triangular prism along +y from its joint
  const toe = l => facets(new THREE.ConeGeometry(0.006, l, 3).translate(0, l / 2, 0))
  const Y = V(0, 1, 0)
  const frog = () => {
    const root = new THREE.Group(), body = new THREE.Group(), mesh = (geo, m, pos, sc) => { const o = new THREE.Mesh(geo, m); pos && o.position.copy(pos), sc && o.scale.copy(sc), (o.castShadow = o.receiveShadow = true), body.add(o); return o }
    const ball = facets(new THREE.IcosahedronGeometry(1, 0), true), gem = new THREE.OctahedronGeometry(1, 0), oct = new THREE.TetrahedronGeometry(1, 0), lump = new THREE.OctahedronGeometry(1, 0)
    mesh(ball, skin, V(0, 0.055, -0.01), V(0.075, 0.048, 0.1)), mesh(ball, skin, V(0, 0.07, 0.085), V(0.068, 0.04, 0.062))
    const throat = mesh(lump, belly, V(0, 0.042, 0.095), V(0.045, 0.024, 0.04))
    for (const sx of [-1, 1]) mesh(gem, eyeM, V(sx * 0.04, 0.1, 0.1), V(0.023, 0.023, 0.023)), mesh(oct, pupilM, V(sx * 0.052, 0.105, 0.113), V(0.011, 0.012, 0.011))
    const legs = [-1, 1].flatMap(side => [
      { side, back: true, hip: V(side * 0.055, 0.045, -0.07), segs: [0.07, 0.07, 0.05].map((l, i) => mesh(seg([0.016, 0.012, 0.009][i], l), skin)), lens: [0.07 + 0.032, 0.07 + 0.024, 0.05 + 0.018], toes: [0, 1].map(() => mesh(toe(0.04), skin)) },
      { side, back: false, hip: V(side * 0.05, 0.04, 0.06), segs: [0.035, 0.03].map((l, i) => mesh(seg([0.01, 0.008][i], l), skin)), lens: [0.035 + 0.02, 0.03 + 0.016], toes: [0, 1].map(() => mesh(toe(0.025), skin)) },
    ])
    root.add(body), root.scale.setScalar(1.05), scene.add(root)
    return { root, body, throat, legs }
  }
  const lerpDir = (a, b, t) => a.clone().lerp(b, t).normalize()
  const dirs = side => ({ // body space: x right, y up, z forward. folded (sitting) and stretched (flying)
    back: [[V(side * 0.6, -0.3, 0.75), V(side * 0.25, -0.35, -0.9), V(side * 0.3, -0.15, 0.95)], [V(side * 0.25, -0.3, -0.9), V(side * 0.1, -0.35, -0.93), V(side * 0.05, -0.25, -0.97)]],
    front: [[V(side * 0.3, -0.9, 0.25), V(side * 0.15, -0.3, 0.95)], [V(side * 0.2, -0.25, 0.95), V(side * 0.1, -0.2, 0.98)]],
  })
  const q = new THREE.Quaternion(), tq = new THREE.Quaternion()
  const pose = (F, e, reach, breath) => { // e: 0 sitting, 1 stretched, < 0 compressed; reach: front legs forward
    F.throat.scale.y = 0.024 * (1 + 0.35 * breath)
    for (const leg of F.legs) {
      const D = dirs(leg.side)[leg.back ? 'back' : 'front'], t = leg.back ? Math.max(0, e) : reach, sq = leg.back ? Math.max(0, -e) : 0
      let at = leg.hip.clone()
      leg.segs.forEach((m, i) => {
        const d = lerpDir(D[0][i], D[1][i], t)
        if (sq) d.y -= sq * 0.3 * (i === 1 ? -1 : 1), d.normalize()
        m.position.copy(at), m.quaternion.copy(q.setFromUnitVectors(Y, d)), at = at.clone().addScaledVector(d, leg.lens[i])
      })
      const fd = lerpDir(D[0][D[0].length - 1], D[1][D[1].length - 1], t)
      leg.toes.forEach((m, k) => { m.position.copy(at), m.quaternion.copy(q.setFromUnitVectors(Y, fd.clone().applyAxisAngle(Y, (k - 0.5) * 0.7).normalize())) })
    }
  }
  // the timetable: each frog's hops round its circuit, evenly through the loop (a little jittered), each a ballistic arc
  const frogs = FROGS.map(Fd => {
    const K = Fd.path.length, hops = Fd.path.map((a, k) => {
      const b = Fd.path[(k + 1) % K], A = seat[a], B = seat[b], d = Math.hypot(B.x - A.x, B.z - A.z)
      return { a, b, A, B, d, t0: ((((k + Fd.off * K + R(-0.15, 0.15)) / K) * LOOP) % LOOP + LOOP) % LOOP, T: 0.45 + d * 0.12, h: 0.22 + d * 0.18, yaw: Math.atan2(B.x - A.x, B.z - A.z) }
    }).sort((x, y) => x.t0 - y.t0)
    return { ...frog(), hops, puff: V(), puffT: 9 }
  })
  const angLerp = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t
  const placeFrog = (F, tau, p, fi) => {
    const n = F.hops.length
    let k = n - 1
    for (let i = 0; i < n; i++) if (F.hops[i].t0 <= tau) k = i
    const hop = F.hops[k], since = (tau - hop.t0 + LOOP) % LOOP, next = F.hops[(k + 1) % n], until = (next.t0 - tau + LOOP) % LOOP, breath = Math.sin(p * TAU * 40 + fi * 2)
    if (since < hop.T) { // in the air
      const u = since / hop.T, pos = hop.A.clone().lerp(hop.B, u)
      pos.y += 4 * hop.h * u * (1 - u)
      const rise = hop.B.y - hop.A.y + 4 * hop.h * (1 - 2 * u)
      F.root.position.copy(pos), (F.root.rotation.y = hop.yaw), (F.body.rotation.x = -Math.atan2(rise, hop.d) * 0.8), (F.body.position.y = 0)
      pose(F, THREE.MathUtils.smoothstep(u, 0, 0.22) * (1 - THREE.MathUtils.smoothstep(u, 0.6, 0.95)), THREE.MathUtils.smoothstep(u, 0.45, 0.85), 0)
      F.puffT = 9
    } else { // sitting: turn toward the next stone before leaping, crouch for it, absorb the landing
      const land = since - hop.T, crouch = THREE.MathUtils.smoothstep(0.28 - until, 0, 0.28), squash = Math.exp(-land * 9)
      F.root.position.copy(hop.B), (F.root.rotation.y = angLerp(hop.yaw, next.yaw, THREE.MathUtils.smoothstep(0.9 - until, 0, 0.6)))
      F.body.rotation.x = -0.12 * crouch + 0.1 * squash, (F.body.position.y = -0.015 * (crouch + squash))
      pose(F, -0.5 * (crouch + squash), 0, breath), F.puff.copy(hop.B), (F.puffT = land)
    }
  }
  // the snow each landing kicks up: particles in closed form from the time since the frog came down
  const NPF = 48, pAttr = new Float32Array(FROGS.length * NPF * 4)
  for (let i = 0; i < FROGS.length * NPF; i++) pAttr.set([Math.floor(i / NPF), R(TAU), R(0.3, 1), R()], i * 4)
  const puffU = { ...U, LP: { value: LP }, lc: { value: lc }, puff: { value: frogs.map(F => new THREE.Vector4()) } }
  const puffs = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(FROGS.length * NPF * 3), 3)).setAttribute('pa', new THREE.BufferAttribute(pAttr, 4)), new THREE.ShaderMaterial({
    uniforms: puffU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec4 puff[${FROGS.length}]; uniform vec3 LP[${NL}], lc, haze; uniform vec2 res; attribute vec4 pa; varying vec3 vC;
      void main(){
        vec4 P = puff[int(pa.x)]; float t = P.w, sp = pa.z;
        vec3 p = P.xyz + vec3(cos(pa.y), 0., sin(pa.y)) * sp * .22 * (1. - exp(-t * 5.)) + vec3(0., sp * .5 * t - 1.2 * t * t, 0.);
        float il = 0.; for (int i = 0; i < ${NL}; i++) { vec3 d = LP[i] - p; il += 1. / (1. + dot(d, d) * 3.); }
        vC = (lc * il * .8 + haze * .12) * smoothstep(.8, .1, t) * step(0., t);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1.5 + 2. * pa.w) * res.y / 900. * 7. / -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  puffs.frustumCulled = false, scene.add(puffs)
  // takeoffs and landings strike the water round the stone: rings, queued for the ripple pass
  const queue = []
  const strike = (t0, t1) => frogs.forEach(F => F.hops.forEach(h => {
    const within = t => (t1 >= t0 ? t > t0 && t <= t1 : t > t0 || t <= t1)
    if (within(h.t0)) queue.push([ROCKS[h.a][0], ROCKS[h.a][1], ROCKS[h.a][2] + 0.05, 0.25])
    if (within((h.t0 + h.T) % LOOP)) queue.push([ROCKS[h.b][0], ROCKS[h.b][1], ROCKS[h.b][2] + 0.05, 0.45])
  }))

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(V(0, 1, 0), 0), hit = V(), prev = V()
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
        if (l < m) { d.divideScalar(l), o.p.addScaledVector(d, m - l); const vd = o.v.dot(d); if (vd < 0) o.v.addScaledVector(d, -1.4 * vd) }
      }
      const rr = o.p.length(); if (rr > WALL - 0.45) { o.p.multiplyScalar((WALL - 0.45) / rr); const vd = o.v.dot(o.p) / o.p.length(); if (vd > 0) o.v.addScaledVector(o.p.clone().normalize(), -1.4 * vd) }
    }
    for (let i = 0; i < NL; i++) for (let j = i + 1; j < NL; j++) { // the lanterns knock into each other
      const A = lan[i], B = lan[j], d = B.p.clone().sub(A.p), l = d.length()
      if (l < 0.72) { d.divideScalar(l), A.p.addScaledVector(d, -(0.72 - l) / 2), B.p.addScaledVector(d, (0.72 - l) / 2); const rv = B.v.clone().sub(A.v).dot(d); if (rv < 0) A.v.addScaledVector(d, rv * 0.75), B.v.addScaledVector(d, -rv * 0.75) }
    }
    lan.forEach((o, i) => { sp.value[i].set(o.p.x, o.p.y, (o.v.x - o.u.x) * 0.25, (o.v.y - o.u.y) * 0.25), dyeSp.value[i].set(o.p.x, o.p.y, 0.05 + o.v.length() * 0.08) })
    sp.value[NL].z = sp.value[NL].w = 0
    if (mouseOn && ray.ray.intersectPlane(plane, hit)) { const mv = hit.clone().sub(prev).divideScalar(Math.max(h, 1e-3)).clampLength(0, 4); sp.value[NL].set(hit.x, hit.z, mv.x * 0.15, mv.z * 0.15), prev.copy(hit) }
    drops.value.forEach((d, i) => d.set(...(queue[i] || [0, 0, 0, 0]))), queue.splice(0, 4)
    dt.value = h, stepFluid()
  }
  for (let i = 0; i < 480; i++) { const p0 = ((i - 480) / 60 / LOOP + 1) % 1, p1 = ((i - 479) / 60 / LOOP + 1) % 1; strike(p0 * LOOP, p1 * LOOP), step(p1, 1 / 60) }

  let last = 0, lastTau = 0
  return (t, p) => {
    const h = Math.min(Math.max(t - last, 0), 1 / 30), tau = p * LOOP
    last = t
    if (pointer.active) { ray.setFromCamera(pointer, camera); if (!mouseOn && ray.ray.intersectPlane(plane, prev)) mouseOn = true }
    if (h > 0) strike(lastTau, tau), step(p, h)
    lastTau = tau
    lan.forEach((o, i) => {
      const bob = Math.sin(p * TAU * 3 + i * 2) * 0.015, tilt = o.v.clone().sub(o.u).multiplyScalar(0.25), k = 1 + Math.sin(p * TAU * 13 + i * 3) * 0.05 + Math.sin(p * TAU * 31 + i) * 0.03
      o.g.position.set(o.p.x, bob, o.p.y), o.g.rotation.set(tilt.y + Math.sin(p * TAU * 2 + i) * 0.03, o.a, -tilt.x + Math.cos(p * TAU * 2 + i) * 0.03)
      o.light.intensity = 0.95 * k, (flick[i].value = k), o.light.getWorldPosition(LP[i])
    })
    frogs.forEach((F, i) => { placeFrog(F, tau, p, i), puffU.puff.value[i].set(F.puff.x, F.puff.y, F.puff.z, F.puffT) })
    WU.tC.value = curl.texture, (WU.tD.value = dye.r.texture), (WU.tR.value = rip.r.texture)
  }
}, { loop: LOOP, eye: [0, 7, 7.5], fog: 0.03, bloom: 0.45, blend: 3, drift: 0.4, parallax: 0.3 })
