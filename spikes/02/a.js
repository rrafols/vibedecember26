import { go, THREE, C, U, R, TAU, noise, pointer } from '../../lib/stage.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'

// a · binary: two stars in orbit about their common centre of mass (two orbits per loop), and 262 144 grains of dust
// around them, integrated on the GPU under the gravity of both. The inner disk is torn into streams that pour through the
// gap onto the stars and wind into small disks of their own; dust that falls in, or is flung out, is replaced at the
// disk's outer edge. Every grain is drawn as the path it covered in the last instant, so the motion leaves trails; each
// star drags a glowing arc of its orbit. The light on the dust is the two stars' (inverse square). The mouse is a third mass.
const S = 512, LOOP = 20, PER = LOOP / 2, A = 1.6, Q = 0.6
const GM = (TAU / PER) ** 2 * A ** 3, GM1 = GM / (1 + Q), GM2 = (GM * Q) / (1 + Q), R1 = (A * Q) / (1 + Q), R2 = A / (1 + Q)
const starsAt = (t, a, b) => { const th = (TAU * t) / PER; a.set(Math.cos(th) * R1, 0, Math.sin(th) * R1), b.set(-Math.cos(th) * R2, 0, -Math.sin(th) * R2) }
const f = x => x.toFixed(5)

// a fresh grain on the outer disk, on a circular orbit about the pair (same hash in both shaders, so position and velocity agree)
const SPAWN = `
  uniform float GMt, seed;
  float h1(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void spawn(vec2 uv, out vec3 p, out vec3 v){
    float a = h1(uv + seed), b = h1(uv * 1.7 + seed + 3.1), c = h1(uv * 2.3 + seed + 7.7);
    float r = 2.6 + 5.5 * pow(a, .8), ph = b * 6.2831853;
    p = vec3(cos(ph) * r, (c - .5) * .12 * r * .2, sin(ph) * r);
    v = sqrt(GMt / r) * vec3(-sin(ph), 0., cos(ph)) * (1. + (c - .5) * .05);
  }
  bool gone(vec3 p, vec3 s1, vec3 s2){ return distance(p, s1) < .1 || distance(p, s2) < .07 || length(p) > 14.; }`

go('binary', ({ scene, camera, renderer }) => {
  const s1 = new THREE.Vector3(), s2 = new THREE.Vector3(), mouse = new THREE.Vector3(0, 0, 99)

  // the simulation
  const gpu = new GPUComputationRenderer(S, S, renderer)
  const p0 = gpu.createTexture(), v0 = gpu.createTexture()
  for (let i = 0; i < S * S; i++) {
    const r = 1.1 + 7 * R() ** 0.8, ph = R(TAU), k = Math.sqrt(GM / r) * (1 + R(-0.03, 0.03))
    p0.image.data.set([Math.cos(ph) * r, R(-0.04, 0.04) * r * 0.3, Math.sin(ph) * r, 0], i * 4), v0.image.data.set([-Math.sin(ph) * k, 0, Math.cos(ph) * k, 0], i * 4)
  }
  const posVar = gpu.addVariable('tPos', SPAWN + `
    uniform float dt; uniform vec3 s1, s2;
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(tPos, uv); vec3 v = texture2D(tVel, uv).xyz, p, sv;
      if (gone(P.xyz, s1, s2)) { spawn(uv, p, sv); gl_FragColor = vec4(p, 0.); return; }
      p = P.xyz + v * dt;
      float heat = max(P.w * exp(-dt * .7), max(.06 / (distance(p, s1) + .02), .04 / (distance(p, s2) + .02)) - .1);  // tidal heating near a star
      gl_FragColor = vec4(p, heat);
    }`, p0)
  const velVar = gpu.addVariable('tVel', SPAWN + `
    uniform float dt, gmm; uniform vec3 s1, s2, m;
    vec3 pull(vec3 p, vec3 c, float gm, float e){ vec3 d = c - p; float r2 = dot(d, d) + e; return d * gm * inversesqrt(r2 * r2 * r2); }
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec3 p = texture2D(tPos, uv).xyz, v = texture2D(tVel, uv).xyz, sp;
      if (gone(p, s1, s2)) { spawn(uv, sp, v); gl_FragColor = vec4(v, 0.); return; }
      v += (pull(p, s1, ${f(GM1)}, .004) + pull(p, s2, ${f(GM2)}, .003) + pull(p, m, gmm, .25)) * dt;
      v.y -= p.y * dt * .4;                                         // gas drag settles the disk into its plane
      gl_FragColor = vec4(v, 0.);
    }`, v0)
  gpu.setVariableDependencies(posVar, [posVar, velVar]), gpu.setVariableDependencies(velVar, [posVar, velVar])
  const PU = posVar.material.uniforms, VU = velVar.material.uniforms
  Object.assign(PU, { dt: { value: 0 }, s1: { value: s1 }, s2: { value: s2 }, GMt: { value: GM }, seed: { value: 0 } })
  Object.assign(VU, { dt: PU.dt, s1: PU.s1, s2: PU.s2, GMt: PU.GMt, seed: PU.seed, m: { value: mouse }, gmm: { value: 0 } })
  const err = gpu.init()
  if (err) throw new Error(err)

  // the dust: one line per grain, from where it is back along its velocity
  const base = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3))
  const geo = new THREE.InstancedBufferGeometry().copy(base)
  geo.instanceCount = S * S
  const ref = new Float32Array(S * S * 2), rnd = new Float32Array(S * S)
  for (let i = 0; i < S * S; i++) ref.set([((i % S) + 0.5) / S, (Math.floor(i / S) + 0.5) / S], i * 2), (rnd[i] = R())
  geo.setAttribute('ref', new THREE.InstancedBufferAttribute(ref, 2)), geo.setAttribute('rnd', new THREE.InstancedBufferAttribute(rnd, 1))
  const c1 = new THREE.Color(C.accent), c2 = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.55)
  const DU = { ...U, tPos: { value: null }, tVel: { value: null }, s1: PU.s1, s2: PU.s2, c1: { value: c1 }, c2: { value: c2 } }
  const dust = new THREE.LineSegments(geo, new THREE.ShaderMaterial({
    uniforms: DU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform sampler2D tPos, tVel; uniform vec3 s1, s2, c1, c2, ink, haze; attribute vec2 ref; attribute float rnd; varying vec3 vC;
      void main(){
        vec4 P = texture2D(tPos, ref); vec3 v = texture2D(tVel, ref).xyz;
        vec3 p = P.xyz - v * position.x * .09;                                  // the trail: where it was 0.09 s ago
        vec3 d1 = p - s1, d2 = p - s2;
        vec3 lit = c1 / (1. + dot(d1, d1) * 1.6) * 1.2 + c2 / (1. + dot(d2, d2) * 2.2) * .8;
        float hot = clamp(P.w, 0., 3.);
        vC = (lit * (.35 + .65 * rnd) * .5 + haze * .02 + mix(c1, ink, .5) * hot * .35) * (1. - position.x * .85);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC * .55, 1.); }`,
  }))
  dust.frustumCulled = false, scene.add(dust)

  // the stars: boiling surfaces (granulation, loop-safe), darker at the limb, each with a corona
  const starMat = (col, seed) => new THREE.ShaderMaterial({
    uniforms: { ...U, col: { value: col } },
    vertexShader: `varying vec3 vN, vO, vV; void main(){ vN = normalize(normalMatrix * normal); vO = position; vec4 mv = modelViewMatrix * vec4(position, 1.); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: noise + `
      uniform vec3 col, ink; uniform float phase; varying vec3 vN, vO, vV;
      void main(){
        float a = phase * 6.2831853, mu = clamp(dot(normalize(vN), normalize(vV)), 0., 1.);
        float g = snoise(normalize(vO) * 9. + vec3(cos(a), sin(a), ${seed}.) * .6) * .5 + snoise(normalize(vO) * 23. + vec3(sin(a * 2.), cos(a * 2.), ${seed}.) * .4) * .3;
        gl_FragColor = vec4(mix(col, ink, .55 + .3 * g) * (2.2 + 1.2 * g) * (.35 + .65 * pow(mu, .45)), 1.);
      }`,
  })
  const star1 = new THREE.Mesh(new THREE.SphereGeometry(0.13, 48, 32), starMat(c1, 1)), star2 = new THREE.Mesh(new THREE.SphereGeometry(0.095, 48, 32), starMat(c2, 5))
  scene.add(star1, star2)

  // the orbit trails: ribbons along each star's path just behind it, facing the camera, thinning to nothing
  const NT = 160, trail = (rad, flip, col, w) => {
    const g = new THREE.BufferGeometry(), s = [], side = [], idx = []
    for (let i = 0; i < NT; i++) s.push(i / (NT - 1), i / (NT - 1)), side.push(-1, 1), i < NT - 1 && idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NT * 6), 3)).setAttribute('s', new THREE.Float32BufferAttribute(s, 1)).setAttribute('side', new THREE.Float32BufferAttribute(side, 1)).setIndex(idx)
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...U, col: { value: col } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `
        attribute float s, side; uniform float phase; varying float vS;
        vec3 at(float th){ return vec3(cos(th), 0., sin(th)) * ${f(rad)} * ${flip}.; }
        void main(){
          float th = phase * 6.2831853 * 2. - s * 2.4; vec3 p = at(th), t = normalize(at(th + .01) - p), v = normalize(cameraPosition - p);
          vS = s; gl_Position = projectionMatrix * viewMatrix * vec4(p + normalize(cross(t, v)) * side * ${f(w)} * (1. - s), 1.);
        }`,
      fragmentShader: `uniform vec3 col; varying float vS; void main(){ gl_FragColor = vec4(col * (1. - vS) * (1. - vS) * 1.4, 1.); }`,
    }))
    m.frustumCulled = false, scene.add(m)
  }
  trail(R1, 1, c1, 0.05), trail(R2, -1, c2, 0.035)

  // settle the disk: run the half-minute before the loop begins
  let simT = -30, last = 0, frame = 0
  const step = dt => { for (let k = 0; k < 2; k++) simT += dt / 2, starsAt(simT, s1, s2), (PU.dt.value = dt / 2), (PU.seed.value = (frame++ % 997) * 0.013), gpu.compute() }
  while (simT < -1 / 60) step(1 / 60)
  simT = 0

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (pointer.active && (ray.setFromCamera(pointer, camera), ray.ray.intersectPlane(plane, mouse))) VU.gmm.value += (0.7 - VU.gmm.value) * 0.05
    if (dt > 0) simT = t - dt, step(dt)
    starsAt(t, s1, s2), star1.position.copy(s1), star2.position.copy(s2), star1.rotation.y = star2.rotation.y = p * TAU
    DU.tPos.value = gpu.getCurrentRenderTarget(posVar).texture, (DU.tVel.value = gpu.getCurrentRenderTarget(velVar).texture)
  }
}, { loop: LOOP, eye: [0, 4.2, 9.5], fog: 0.012, bloom: 0.9, blend: 3, dpr: 1.5, drift: 0.6 })
