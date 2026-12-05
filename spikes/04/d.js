import { go, THREE, C, U, R, TAU, noise, pointer } from '../../lib/stage.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// d · winter moths: four cast-iron street lamps along a snowy lane, and 25 600 moths. (The winter moth, Operophtera brumata,
// really is on the wing in December.) Each moth steers by holding the brightest light at a fixed angle off its heading,
// the rule that keeps a course by the moon, and that around a lamp winds into a spiral: they circle in, bump the glass,
// tumble off, and are drawn back. Their wings beat in the vertex shader; the lamps light them from behind and through, and
// their shadows flicker over the snow and up the posts. Wave the mouse through them and they scatter.
const LOOP = 16, S = 160
const LAMPS = [[-2.8, 0.6], [-0.3, -1.5], [2.3, -3.6], [4.9, -5.7]], HEAD = 2.45
const f = x => x.toFixed(4), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const GH = `float gh(vec2 p){ vec2 a = vec2(-2.8, .6), b = vec2(4.9, -5.7), ab = b - a; float t = clamp(dot(p - a, ab) / dot(ab, ab), -.3, 1.3), lane = length(p - a - ab * t);
  return snoise(vec3(p * .2, 1.)) * .18 + snoise(vec3(p * .7, 4.)) * .04 - .08 * smoothstep(1.3, .5, lane - .9); }`

go('winter moths', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.1)), (scene.environmentIntensity = 0.03)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3), haze = new THREE.Color(C.haze)
  const moon = new THREE.DirectionalLight(C.haze, 0.35); moon.position.set(-5, 8, -6), scene.add(moon)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), new THREE.ShaderMaterial({ uniforms: { ...U, bgc: { value: new THREE.Color(C.bg) } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 haze, bgc; varying vec3 vD; void main(){ gl_FragColor = vec4(bgc + haze * .05 * exp(-max(vD.y, 0.) * 4.), 1.); }' })))

  // the snow, a trodden lane through it
  const snowM = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).lerp(haze, 0.12).multiplyScalar(0.6), roughness: 0.85 })
  snowM.onBeforeCompile = s => { s.vertexShader = noise + GH + '\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'float e = .05, hc = gh(position.xz), hx = gh(position.xz + vec2(e, 0.)), hz = gh(position.xz + vec2(0., e));\nvec3 objectNormal = normalize(vec3(hc - hx, e, hc - hz));').replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, hc, position.z);') }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(50, 50, 250, 250).rotateX(-Math.PI / 2), snowM)
  ground.receiveShadow = true, scene.add(ground)

  // a lamp: a turned cast-iron post (foot, rings, fluted shaft), scrolls under a hexagonal lantern, snow on its roof
  const iron = new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.45, metalness: 0.6 }), snowCap = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).multiplyScalar(0.7), roughness: 0.9 })
  const lampGeo = (() => {
    const parts = [], prof = [[0, 0], [0.22, 0], [0.22, 0.05], [0.17, 0.08], [0.16, 0.2], [0.12, 0.26], [0.1, 0.42], [0.085, 0.46], [0.09, 0.5], [0.06, 0.55], [0.05, 1.9], [0.07, 1.94], [0.065, 1.98], [0.04, 2.02], [0.04, 2.15], [0.09, 2.18], [0.09, 2.21], [0, 2.21]]
    parts.push(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 24))
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; parts.push(new THREE.CylinderGeometry(0.012, 0.012, 1.3, 4).translate(Math.cos(a) * 0.052, 1.22, Math.sin(a) * 0.052)) } // fluting
    for (const y of [0.7, 1.3]) parts.push(new THREE.TorusGeometry(0.065, 0.012, 6, 20).rotateX(Math.PI / 2).translate(0, y, 0))
    for (const s of [-1, 1]) { // scrolls
      const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * TAU * 1.3, r = 0.16 * (1 - t * 0.75); pts.push(V(s * (0.05 + 0.16 - Math.cos(a) * r), 1.95 + Math.sin(a) * r * 0.9 + t * 0.12, 0)) }
      parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.012, 5))
    }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.52; parts.push(new THREE.CylinderGeometry(0.01, 0.01, 0.34, 4).translate(Math.cos(a) * 0.17, HEAD, Math.sin(a) * 0.17)) }
    parts.push(new THREE.CylinderGeometry(0.12, 0.17, 0.06, 6).translate(0, HEAD - 0.19, 0), new THREE.ConeGeometry(0.27, 0.2, 6).translate(0, HEAD + 0.27, 0), new THREE.CylinderGeometry(0.04, 0.05, 0.08, 8).translate(0, HEAD + 0.4, 0), new THREE.SphereGeometry(0.035, 10, 8).translate(0, HEAD + 0.47, 0))
    return mergeGeometries(parts.map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }))
  })()
  const glassM = new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(1.6), side: THREE.DoubleSide })
  const LP = LAMPS.map(([x, z]) => {
    const g = new THREE.Group(); g.position.set(x, -0.05, z), scene.add(g)
    const post = new THREE.Mesh(lampGeo, iron); post.castShadow = post.receiveShadow = true, g.add(post)
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.32, 6, 1, true).rotateY(0.52), glassM); glass.position.y = HEAD, g.add(glass)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.1, 6), snowCap); cap.position.y = HEAD + 0.33, (cap.receiveShadow = true), g.add(cap)
    const light = new THREE.PointLight(lc, 2.2, 0, 1.5); light.position.y = HEAD, (light.castShadow = true), light.shadow.mapSize.set(1024, 1024), (light.shadow.bias = -0.002), (light.shadow.camera.near = 0.2), g.add(light)
    return V(x, HEAD - 0.05, z)
  })

  // bare trees behind the lane, and a fence along it
  const bark = new THREE.MeshStandardMaterial({ color: 0x1e1a18, roughness: 0.9 }), tgeos = []
  const twig = (o, d, len, r, depth) => {
    const pts = [o.clone()], dir = d.clone()
    for (let i = 1; i <= 3; i++) dir.add(V(R(-0.3, 0.3), R(-0.1, 0.25), R(-0.3, 0.3))).normalize(), pts.push(pts[i - 1].clone().addScaledVector(dir, len / 3))
    const c = new THREE.CatmullRomCurve3(pts); tgeos.push(new THREE.TubeGeometry(c, 8, r, 5))
    if (depth) for (let k = 0; k < 3; k++) { const s = R(0.4, 0.95); twig(c.getPointAt(s), c.getTangentAt(s).add(V(R(-1, 1), R(0, 0.8), R(-1, 1))).normalize(), len * R(0.45, 0.65), r * 0.6, depth - 1) }
  }
  for (let i = 0; i < 7; i++) twig(V(-8 + i * 3.2 + R(-0.8, 0.8), -0.2, -7.5 - R(3)), V(R(-0.15, 0.15), 1, R(-0.15, 0.15)), R(3.5, 5.5), R(0.12, 0.2), 3)
  const trees = new THREE.Mesh(mergeGeometries(tgeos), bark); trees.castShadow = true, scene.add(trees)
  const fence = []
  for (let i = 0; i < 16; i++) { const t = i / 15, x = -3.6 + t * 9.6 - 0.9, z = 1.6 - t * 7.4 + 0.4; fence.push(new THREE.BoxGeometry(0.06, 0.8, 0.06).translate(x, 0.3, z)); if (i) fence.push(new THREE.BoxGeometry(0.03, 0.05, 0.62).lookAt(V(0.64, 0, -0.49)).translate(x - 0.32, 0.5, z + 0.25)) }
  const fm = new THREE.Mesh(mergeGeometries(fence), bark); fm.castShadow = fm.receiveShadow = true, scene.add(fm)

  // the moths: position + wingbeat phase, velocity
  const gpu = new GPUComputationRenderer(S, S, renderer), p0 = gpu.createTexture(), v0 = gpu.createTexture()
  for (let i = 0; i < S * S; i++) { const [x, z] = LAMPS[Math.floor(R(4))]; p0.image.data.set([x + R(-3, 3), R(0.6, 4), z + R(-3, 3), R(TAU)], i * 4), v0.image.data.set([R(-1, 1), R(-0.2, 0.2), R(-1, 1), 0], i * 4) }
  const L4 = `uniform vec3 L[4]; float hs(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`
  const posVar = gpu.addVariable('tPos', L4 + `
    uniform float dt, time;
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(tPos, uv); vec3 v = texture2D(tVel, uv).xyz, p = P.xyz + v * dt;
      float near = 1e9; for (int k = 0; k < 4; k++) near = min(near, distance(p, L[k]));
      if (near > 11.) { int k = int(hs(uv + fract(time)) * 3.99); p = L[k] + (vec3(hs(uv * 2. + time), hs(uv * 3. + time), hs(uv * 5. + time)) - .5) * vec3(6., 2., 6.); }   // wandered off: another arrives
      gl_FragColor = vec4(p, P.w + dt * (22. + hs(uv) * 12.));
    }`, p0)
  const velVar = gpu.addVariable('tVel', noise + L4 + `
    uniform float dt, time, handOn; uniform vec3 hand0, hand1;
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec3 p = texture2D(tPos, uv).xyz, v = texture2D(tVel, uv).xyz;
      float seed = hs(uv), spin = seed < .5 ? -1. : 1., ang = 1.15 + .35 * hs(uv * 3.1);
      vec3 best = vec3(0., 1., 0.); float bw = 0.;
      for (int k = 0; k < 4; k++) { vec3 d = L[k] - p; float w = 1. / dot(d, d); if (w > bw) { bw = w; best = d; } }   // the brightest light, as this moth sees it
      float dist = length(best); vec3 dn = best / dist;
      vec3 side = normalize(cross(dn, vec3(0., 1., 0.)) + 1e-4) * spin;
      vec3 want = normalize(dn * cos(ang) + side * sin(ang) + vec3(0., (hs(uv * 7.) - .5) * .5, 0.));   // the light held at a fixed angle: a spiral in
      vec3 wander = vec3(snoise(p * .6 + vec3(0., time * .3, 0.)), snoise(p * .6 + 11.), snoise(p * .6 + vec3(21., 0., time * .2)));
      float pull = smoothstep(10., 1.2, dist);
      vec3 dir = normalize(mix(normalize(wander + vec3(0., .1, 0.)), want, pull * .92 + .04));
      v += (dir * (1.1 + .8 * seed) - v) * 3.2 * dt + wander * 1.5 * dt;
      for (int k = 0; k < 4; k++) { vec3 d = p - L[k]; float l = length(d); if (l < .26) v = reflect(v, d / l) * .5 + d / l * .9; }       // the glass: bump, tumble off
      if (p.y < .35) v.y += 5. * dt; if (p.y > 5.) v.y -= 3. * dt;
      vec3 q = hand0 + hand1 * max(dot(p - hand0, hand1), 0.), e = p - q; float el = length(e);
      if (handOn > .5 && el < 1.2) v += e / el * 14. * dt / (el + .25);                              // the hand: scatter
      gl_FragColor = vec4(v, 1.);
    }`, v0)
  gpu.setVariableDependencies(posVar, [posVar, velVar]), gpu.setVariableDependencies(velVar, [posVar, velVar])
  const PU = posVar.material.uniforms, VU = velVar.material.uniforms
  Object.assign(PU, { dt: { value: 0 }, time: { value: 0 }, L: { value: LP } })
  Object.assign(VU, { dt: PU.dt, time: PU.time, L: PU.L, hand0: { value: V() }, hand1: { value: V(0, 0, -1) }, handOn: { value: 0 } })
  const err = gpu.init()
  if (err) throw new Error(err)

  // a moth: two wings (each a little quad), set on its velocity, beating; shading lit from the lamps and through the wing
  const wv = [], wl = []
  for (const s of [-1, 1]) { const q = [[0, 0.012], [0, -0.016], [s * 0.042, -0.024], [s * 0.04, 0.016]]; for (const i of [0, 1, 2, 0, 2, 3]) wv.push(q[i][0], 0, q[i][1]) }
  const base = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wv, 3))
  const geo = new THREE.InstancedBufferGeometry().copy(base)
  geo.instanceCount = S * S
  const ref = new Float32Array(S * S * 2), rnd = new Float32Array(S * S)
  for (let i = 0; i < S * S; i++) ref.set([((i % S) + 0.5) / S, (Math.floor(i / S) + 0.5) / S], i * 2), (rnd[i] = R())
  geo.setAttribute('ref', new THREE.InstancedBufferAttribute(ref, 2)), geo.setAttribute('rnd', new THREE.InstancedBufferAttribute(rnd, 1))
  const PLACE = `
    vec4 MP = texture2D(tPos, ref); vec3 mv = texture2D(tVel, ref).xyz;
    vec3 fw = normalize(mv + vec3(1e-4, 0., 0.)), rt = normalize(cross(fw, vec3(0., 1., 0.)) + 1e-4), upv = cross(rt, fw);
    float flap = sin(MP.w) * .95 + .25, sp = abs(position.x) * (.6 + rnd * .3);
    vec3 placed = MP.xyz + rt * sign(position.x) * sp * cos(flap) + upv * sp * sin(flap) + fw * position.z * (.6 + rnd * .3);`
  const MU = { ...U, tPos: { value: null }, tVel: { value: null }, L: PU.L, lc: { value: lc } }
  const moths = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: MU, side: THREE.DoubleSide,
    vertexShader: `uniform sampler2D tPos, tVel; uniform vec3 L[4], lc, haze, ink; attribute vec2 ref; attribute float rnd; varying vec3 vC; varying vec2 vW;
      void main(){
        ${PLACE}
        vec3 n = normalize(cross(rt * sign(position.x) * cos(flap) + upv * sin(flap), fw)), view = normalize(cameraPosition - placed), lit = vec3(0.);
        for (int k = 0; k < 4; k++) { vec3 d = L[k] - placed; float r2 = dot(d, d); d *= inversesqrt(r2);
          float front = abs(dot(n, d)), through = pow(max(dot(-view, d), 0.), 4.) * .9;      // lit on its face, and glowing when the lamp is behind it
          lit += lc * (front * .8 + through) / (1. + r2 * 1.8); }
        vec3 wing = mix(vec3(.42, .36, .3), haze * .7, .35) * (.8 + .4 * rnd);
        vC = wing * lit * 1.8 + haze * .012; vW = position.xz * vec2(1. / .042, 1. / .02);
        gl_Position = projectionMatrix * viewMatrix * vec4(placed, 1.);
      }`,
    fragmentShader: 'varying vec3 vC; varying vec2 vW; void main(){ float band = .75 + .25 * smoothstep(.1, .0, abs(fract(abs(vW.x) * 1.6) - .5) - .3); gl_FragColor = vec4(vC * band, 1.); }',
  }))
  // their shadows: the distance material places each moth the same way
  const dm = new THREE.MeshDistanceMaterial({ side: THREE.DoubleSide })
  dm.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tPos: MU.tPos, tVel: MU.tVel })
    s.vertexShader = 'uniform sampler2D tPos, tVel; attribute vec2 ref; attribute float rnd;\n' + s.vertexShader.replace('#include <begin_vertex>', `${PLACE}\nvec3 transformed = placed;`)
  }
  moths.customDistanceMaterial = dm, (moths.castShadow = true), (moths.frustumCulled = false), scene.add(moths)

  // a few flakes still falling (in closed form: they loop)
  const NFk = 5000, fk = new Float32Array(NFk * 4)
  for (let i = 0; i < NFk; i++) fk.set([R(-8, 9), R(-9, 4), R(), R()], i * 4)
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NFk * 3), 3)).setAttribute('k', new THREE.BufferAttribute(fk, 4)), new THREE.ShaderMaterial({
    uniforms: { ...U, L: PU.L, lc: { value: lc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 L[4], lc, haze, ink; uniform vec2 res; uniform float phase; attribute vec4 k; varying vec3 vC;
      void main(){ float u = fract(phase * 2. + k.z); vec3 p = vec3(k.x + sin(u * 12. + k.w * 9.) * .3, 6. - u * 6.5, k.y);
        float lit = 0.; for (int i = 0; i < 4; i++) { vec3 d = L[i] - p; lit += 1. / (1. + dot(d, d) * 2.); }
        vC = (lc * lit + haze * .05 + ink * .02) * smoothstep(0., .05, u) * smoothstep(1., .9, u);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1.5 + 2. * k.w) * res.y / 900. * 6. / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  flakes.frustumCulled = false, scene.add(flakes)

  let last = 0, simT = 0
  const step = dt => { simT += dt, (PU.dt.value = dt), (PU.time.value = simT), gpu.compute() }
  for (let i = 0; i < 600; i++) step(1 / 60)
  const ray = new THREE.Raycaster()
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (pointer.active) ray.setFromCamera(pointer, camera), VU.hand0.value.copy(ray.ray.origin), VU.hand1.value.copy(ray.ray.direction), (VU.handOn.value = 1)
    if (dt > 0) step(dt)
    MU.tPos.value = gpu.getCurrentRenderTarget(posVar).texture, (MU.tVel.value = gpu.getCurrentRenderTarget(velVar).texture)
  }
}, { loop: LOOP, eye: [0.4, 3.2, 9.5], fog: 0.04, bloom: 0.75, blend: 3, drift: 0.4, parallax: 0.3 })
