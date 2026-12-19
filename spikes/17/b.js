// b · snow globe: an old snow globe on a windowsill at night, the street outside snowed in under a low moon. Inside
// the glass, on its little hill, a village at Christmas: a church, houses, firs, and seventeen street lanterns lit along
// its lanes (the seventeen lights). Every so often the sill is jolted (a door slams somewhere in the house), the globe
// rocks on its base, and the snow inside lifts and swirls and slowly settles again over the roofs.
// What is simulated: the globe is a rigid body rocking on the rounded rim of its base (a damped rocking pendulum, set off
// by the jolt or by your click). The water inside lags behind the glass: its rotation relaxes toward the globe's with
// the spin-up time of a viscous fluid in a sphere, so every rock of the glass leaves the water turning the other way
// relative to it, and a wash of turbulence (a drifting, divergence-free Arnold–Beltrami–Childress flow, its energy fed
// by the glass's angular acceleration and dying away viscously) stirs it. Five thousand flakes ride that flow: snow
// (slightly denser than the water, so it sinks at its Stokes speed, size squared) and glitter (heavier, and it tumbles,
// flashing as it turns). A flake that reaches the ground or a roof rests there until the flow over it is strong enough
// to pick it up again. The water is a lens: the village and the room behind are seen through a sphere of water
// (refraction at its front face and, for the room, at its back face too, so the window outside hangs upside down in it),
// with a Fresnel sheen and the moon's highlight on the glass.
// Click the globe: you knock it (harder than the door).
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm1, fbm2, M, bag, rig, snow, halo, paint } from './kit.js'

const LOOP = 36, DT = 1 / 60, NF = 5000, R = 1

go('snow globe', ({ scene, camera, renderer }) => {
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.05)), (scene.environmentIntensity = 0.06), (scene.fog.density = 0.004)
  const moonDir = V(0.35, 0.5, -1).normalize()
  const moon = new THREE.DirectionalLight(0xa8b8e8, 0.28); moon.position.copy(moonDir).multiplyScalar(30), scene.add(moon, new THREE.HemisphereLight(0x485878, 0x0c0a0c, 0.18))

  // ---- the room: a deep sill, the window and its frost, the street outside
  const B = bag(), woodM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), wallM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  const grain = (c, x, y, z) => c.setRGB(0.22, 0.12, 0.06).multiplyScalar(0.75 + 0.35 * fbm1(x * 3 + Math.sin(z * 9) * 0.3) + 0.15 * Math.sin(x * 40 + fbm1(z * 4) * 6))
  B.add(paint(new THREE.BoxGeometry(14, 0.3, 3.2), grain), woodM, M(0, -1.35, -0.6))
  for (const [w, h, x, y] of [[4, 9, -4.6, 2], [4, 9, 4.6, 2], [14, 3, 0, 5.5], [14, 1.4, 0, -2.2]]) B.add(paint(new THREE.BoxGeometry(w, h, 0.5), c => c.setRGB(0.16, 0.15, 0.17)), wallM, M(x, y, -2.25))
  for (const x of [-2.6, 0, 2.6]) B.add(paint(new THREE.BoxGeometry(0.16, 5.4, 0.2), grain), woodM, M(x, 1.5, -2.1))
  for (const y of [-1.15, 1.5, 4.1]) B.add(paint(new THREE.BoxGeometry(5.4, 0.16, 0.2), grain), woodM, M(0, y, -2.1))
  B.build(scene, { cast: false })
  // the pane: frost creeping in from the corners of each light
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), new THREE.ShaderMaterial({
    uniforms: { time: U.time },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
      void main(){ vec2 q = fract(vUv * 2.), e = min(q, 1. - q); float d = min(e.x, e.y) + .25 * length(e), n = vn(vUv * 40.) * .5 + vn(vUv * 140.) * .3;
        float fr = smoothstep(.22, .02, d + (n - .4) * .12); gl_FragColor = vec4(vec3(.55, .6, .72) * fr * .35, fr * .8); }`,
    transparent: true, depthWrite: false,
  })); pane.position.set(0, 1.5, -2.05), scene.add(pane)
  // outside: a snowy street, the houses opposite with a few windows lit, the moon low over the roofs
  {
    const O = bag(), houseM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }); seed(3)
    for (let i = 0; i < 14; i++) {
      const x = -36 + i * 5.4 + rr(-0.8, 0.8), w = rr(4.4, 5.4), h = rr(6, 10), z = -26 - rr(0, 3)
      O.add(paint(new THREE.BoxGeometry(w, h, 6), (c, px, py, pz, nx, ny) => c.setRGB(0.06, 0.06, 0.08)), houseM, M(x, h / 2 - 3, z))
      O.add(paint(new THREE.CylinderGeometry(0.01, w * 0.62, 2.6, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1.4), (c, px, py, pz, nx, ny) => c.setRGB(0.08, 0.08, 0.1).lerp(new THREE.Color(0.5, 0.53, 0.62), smooth((ny - 0.3) / 0.3))), houseM, M(x, h - 3 + 1.3, z))
    }
    O.add(paint(new THREE.PlaneGeometry(120, 40).rotateX(-Math.PI / 2), c => c.setRGB(0.4, 0.43, 0.5)), houseM, M(0, -3, -12))
    O.build(scene, { cast: false })
    const n = 60, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) p.set([-34 + rr(0, 70), rr(-1.5, 5), -22.8 - rr(0, 2)], i * 3)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffb46a, size: 0.9, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })))
    const mh = halo(0xc8d4ff, 9, 0.9); mh.position.set(14, 12, -60), scene.add(mh)
    const m = new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdfe6ff).multiplyScalar(1.6), fog: false })); m.position.set(14, 12, -60), scene.add(m)
    snow(scene, { n: 5000, box: [-14, 14, -3, 12, -24, -3], size: 0.05, falls: 2, wind: 0.3 })
  }

  // ---- the globe: a turned walnut base with a brass band, the glass sphere on it; inside (layer 1) the village
  const globe = new THREE.Group(), inner = new THREE.Group(); scene.add(globe), globe.add(inner)
  const brassM = new THREE.MeshStandardMaterial({ color: 0x8a6a30, roughness: 0.38, metalness: 1, envMapIntensity: 0.25 })
  {
    const prof = [[0, -1.2], [1.08, -1.2], [1.12, -1.15], [1.1, -1.05], [0.98, -0.98], [0.96, -0.9], [0.92, -0.86], [0.86, -0.8], [0.8, -0.78], [0, -0.78]].map(([r, y]) => new THREE.Vector2(r, y))
    const G2 = bag(); G2.add(paint(new THREE.LatheGeometry(prof, 64), grain), woodM); G2.add(new THREE.TorusGeometry(0.97, 0.025, 8, 64).rotateX(Math.PI / 2).translate(0, -0.93, 0), brassM)
    G2.add(new THREE.BoxGeometry(0.42, 0.1, 0.02).translate(0, -1.05, 1.06).rotateX(-0.25), brassM)
    G2.build(globe)
  }
  const IN = 1, inside = o => (o.traverse(c => c.layers.set(IN)), o)
  const villM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), winM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb35a).multiplyScalar(0.9) })
  const groundY = (x, z) => -0.56 + 0.16 * (1 - (x * x + z * z) / 0.85) + 0.03 * fbm2(x * 4 + 3, z * 4)
  const SOL = []   // boxes a flake can rest on: [x0, x1, z0, z1, top(x,z)]
  {
    const VB = bag(), snowy = (base) => (c, x, y, z, nx, ny) => c.copy(base).lerp(new THREE.Color(0.55, 0.57, 0.62), smooth((ny - 0.45) / 0.3))
    const g = new THREE.CircleGeometry(0.93, 64, 0).rotateX(-Math.PI / 2), p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, groundY(p.getX(i), p.getZ(i))); g.computeVertexNormals()
    VB.add(paint(g, (c, x, y, z) => c.setRGB(0.5, 0.52, 0.58).multiplyScalar(0.9 + 0.2 * fbm2(x * 20, z * 20))), villM)
    VB.add(paint(new THREE.CylinderGeometry(0.93, 0.95, 0.3, 64, 1, true).translate(0, -0.66, 0), c => c.setRGB(0.6, 0.62, 0.68)), villM)
    const house = (x, z, w, d, h, ry, col, church) => {
      const y = groundY(x, z) - 0.02, base = new THREE.Color(col)
      VB.add(paint(new THREE.BoxGeometry(w, h, d), c => c.copy(base)), villM, M(x, y + h / 2, z, 0, ry))
      const roof = new THREE.CylinderGeometry(0.001, w * 0.72, h * 0.6, 4, 1).rotateY(Math.PI / 4).scale(1, 1, d / w)
      VB.add(paint(roof, snowy(new THREE.Color(0.25, 0.08, 0.06))), villM, M(x, y + h + h * 0.3, z, 0, ry))
      for (const s of [-1, 1]) VB.add(new THREE.PlaneGeometry(w * 0.18, h * 0.26), winM, M(x, y + h * 0.55, z, 0, ry).multiply(M(s * w * 0.22, 0, d / 2 + 0.002)))
      if (church) { VB.add(paint(new THREE.BoxGeometry(w * 0.4, h * 1.3, w * 0.4), c => c.copy(base)), villM, M(x, y + h * 1.25 / 2 + h * 0.4, z, 0, ry).multiply(M(0, 0, -d / 2))); VB.add(paint(new THREE.ConeGeometry(w * 0.3, h * 0.9, 4).rotateY(Math.PI / 4), snowy(new THREE.Color(0.12, 0.14, 0.16))), villM, M(x, y + h * 1.7 + h * 0.4, z, 0, ry).multiply(M(0, 0, -d / 2))) }
      SOL.push([x, z, Math.max(w, d) * 0.55, y + h * 1.25])
    }
    house(0.05, -0.2, 0.26, 0.4, 0.2, 0.2, 0xb9a98e, true)
    seed(41)
    for (const [x, z, col] of [[-0.45, 0.1, 0x8f3b2e], [0.45, 0.05, 0x3d5a6e], [-0.25, 0.45, 0xd8c7a0], [0.3, 0.45, 0x6e4a2f], [-0.55, -0.35, 0x4d6b4a], [0.55, -0.4, 0xa48d6b]]) house(x, z, rr(0.14, 0.2), rr(0.14, 0.2), rr(0.12, 0.17), rr(-0.6, 0.6), col)
    for (let i = 0; i < 16; i++) { const a = rr(TAU), r = rr(0.25, 0.85), x = Math.cos(a) * r, z = Math.sin(a) * r; if (SOL.some(([sx, sz, sr]) => Math.hypot(x - sx, z - sz) < sr + 0.05)) continue; const h = rr(0.12, 0.26); for (let k = 0; k < 3; k++) VB.add(paint(new THREE.ConeGeometry(h * (0.42 - k * 0.1), h * 0.5, 8), snowy(new THREE.Color(0.04, 0.12, 0.07))), villM, M(x, groundY(x, z) + h * (0.25 + k * 0.25), z)) }
    VB.build(inner)
  }
  // the seventeen lanterns along the lanes, each a little light
  const LAN = []
  {
    const LB = bag(), ironM = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 }), glassM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc070).multiplyScalar(1.6) })
    for (let i = 0; i < 17; i++) {
      const a = (i / 17) * TAU * 1.6 + 0.3, r = 0.28 + 0.5 * ((i * 0.618) % 1), x = Math.cos(a) * r, z = Math.sin(a) * r, y = groundY(x, z)
      LB.add(new THREE.CylinderGeometry(0.006, 0.008, 0.16, 5), ironM, M(x, y + 0.08, z)), LB.add(new THREE.BoxGeometry(0.03, 0.035, 0.03), glassM, M(x, y + 0.175, z))
      const L = new THREE.PointLight(0xffa850, 0.02, 0.7, 2); L.position.set(x, y + 0.18, z), inner.add(L), LAN.push(L)
    }
    LB.build(inner)
  }
  inside(inner), scene.traverse(o => o.isLight && o.layers.enableAll())

  // ---- the water as a lens: the village (layer 1) and the room (layer 0) are drawn to their own targets, then the glass
  //      sphere refracts them: a ray into the water meets the village at about the globe's middle; one that crosses it
  //      leaves through the back face, bent again, into the room
  const rtA = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }), rtB = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
  const GU = { tA: { value: rtA.texture }, tB: { value: rtB.texture }, vp: { value: new THREE.Matrix4() }, ctr: { value: V() }, mdir: { value: moonDir }, time: U.time }
  const glass = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64, 0, TAU, 0, Math.PI * 0.86), new THREE.ShaderMaterial({
    uniforms: GU,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D tA, tB; uniform mat4 vp; uniform vec3 ctr, mdir; varying vec3 vW;
      vec2 scr(vec3 p){ vec4 c = vp * vec4(p, 1.); return c.xy / c.w * .5 + .5; }
      void main(){
        vec3 d = normalize(vW - cameraPosition), n = normalize(vW - ctr);
        float F = .03 + .97 * pow(1. - max(dot(-d, n), 0.), 5.);
        vec3 d1 = refract(d, n, 1. / 1.33);
        // the village: where the bent ray crosses the plane through the middle, facing the eye
        vec3 fw = normalize(ctr - cameraPosition); float t = dot(ctr - vW, fw) / dot(d1, fw);
        vec4 A = texture2D(tA, scr(vW + d1 * t));
        // the room: out through the back of the sphere
        float b = dot(vW - ctr, d1), tb = -b + sqrt(max(b * b - dot(vW - ctr, vW - ctr) + ${(R * R).toFixed(3)}, 0.));
        vec3 pb = vW + d1 * tb, nb = normalize(pb - ctr), d2 = refract(d1, -nb, 1.33); if (dot(d2, d2) < .01) d2 = reflect(d1, -nb);
        vec3 B = texture2D(tB, scr(pb + d2 * 6.)).rgb;
        vec3 col = mix(B * .7, A.rgb, A.a) * vec3(.93, .97, 1.);
        // the glass itself: a Fresnel sheen of the dark room, the moon's highlight and a cold rim
        vec3 r = reflect(d, n); col = mix(col, vec3(.02, .022, .03) + vec3(.12, .13, .17) * smoothstep(-.2, .8, r.y), F * .7);
        col += vec3(1., 1., 1.1) * pow(max(dot(r, mdir), 0.), 600.) * 6. + vec3(.6, .7, 1.) * pow(max(dot(r, mdir), 0.), 40.) * .25;
        gl_FragColor = vec4(col, 1.);
      }`,
  })); glass.layers.set(2), globe.add(glass)
  camera.layers.enable(2)

  // ---- the flakes: snow and glitter, in the globe's own frame
  seed(77)
  const P = new Float32Array(NF * 3), Vv = new Float32Array(NF * 3), K = new Float32Array(NF * 2)   // K: kind (0 snow, 1 glitter), rest
  const groundAt = (x, z) => { let y = groundY(x, z); for (const [sx, sz, sr, top] of SOL) if (Math.abs(x - sx) < sr * 0.8 && Math.abs(z - sz) < sr * 0.8) y = Math.max(y, top - Math.hypot(x - sx, z - sz) * 0.6); return y }
  const reset0 = () => { seed(77); for (let i = 0; i < NF; i++) { let x, z; do { (x = rr(-0.9, 0.9)), (z = rr(-0.9, 0.9)) } while (x * x + z * z > 0.8); P.set([x, groundAt(x, z) + 0.004, z], i * 3), Vv.set([0, 0, 0], i * 3), (K[i * 2] = rr() < 0.22 ? 1 : 0), (K[i * 2 + 1] = 1) } }
  const flakes = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: { res: U.res, time: U.time },
    vertexShader: `attribute float kind; uniform vec2 res; uniform float time; varying float vK, vF;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; vK = kind;
        float s = fract(sin(float(gl_VertexID) * 12.9898) * 43758.5453); vF = kind > .5 ? pow(max(0., sin(time * (6. + s * 9.) + s * 40.)), 16.) : 0.;
        gl_PointSize = (kind > .5 ? .008 : .011) * (.6 + s) * res.y / -mv.z; }`,
    fragmentShader: `varying float vK, vF; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard;
      vec3 c = vK > .5 ? mix(vec3(.7, .55, .25), vec3(4., 3.4, 2.), vF) : vec3(.95, .97, 1.); gl_FragColor = vec4(c, smoothstep(.5, .15, r)); }`,
    transparent: true, depthWrite: false,
  }))
  flakes.geometry.setAttribute('position', new THREE.BufferAttribute(P, 3)), flakes.geometry.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(NF), 1)), (flakes.frustumCulled = false), inner.add(inside(flakes))

  // ---- the globe rocking on its base, the water lagging behind it
  const S = { th: [0, 0], w: [0, 0], wf: [0, 0], k: 0, kick: 0 }
  const knockAt = [1.2]   // the door, once a loop
  const stepAll = (t, dt) => {
    const lt = ((t % LOOP) + LOOP) % LOOP
    for (const k0 of knockAt) if (lt >= k0 && lt < k0 + dt * 1.01) S.kick = 1
    if (S.kick) { S.w[0] += S.kick * 1.4, (S.w[1] += S.kick * 0.6), (S.kick = 0) }
    // rocking: gravity rights it on the curve of its rim; damped (the felt under the base)
    const al = [0, 0]
    for (const a of [0, 1]) { al[a] = -26 * Math.sin(S.th[a]) - 2.2 * S.w[a]; S.w[a] += al[a] * dt, (S.th[a] += S.w[a] * dt) }
    // the water's rotation relaxes toward the glass's (spin-up time ~1.2 s); turbulence fed by the glass's jerk, decaying
    for (const a of [0, 1]) S.wf[a] += ((S.w[a] - S.wf[a]) / 1.2) * dt
    S.k += (Math.hypot(al[0], al[1]) * 0.004 - S.k / 5.5) * dt
    const wr = [S.wf[0] - S.w[0], S.wf[1] - S.w[1]], tk = Math.sqrt(Math.max(0, S.k)), ph = t * 0.4
    for (let i = 0; i < NF; i++) {
      const j = i * 3, x = P[j], y = P[j + 1], z = P[j + 2], gl = K[i * 2] > 0.5, r2 = x * x + y * y + z * z, prof = Math.max(0, 1 - r2)
      // the flow relative to the glass: the lagging rotation (about x and z), the ABC wash, zero at the wall
      let ux = (wr[1] * y) * prof, uy = (wr[0] * -z - wr[1] * x) * prof, uz = (wr[0] * y) * prof
      const k = 4.2
      ux += tk * (Math.sin(k * z + ph) + Math.cos(k * y + ph * 1.3)) * prof, (uy += tk * (Math.sin(k * x + ph * 0.7) + Math.cos(k * z + ph))) * prof, (uz += tk * (Math.sin(k * y + ph * 1.3) + Math.cos(k * x + ph * 0.7)) * prof)
      const sp = Math.hypot(ux, uy, uz)
      if (K[i * 2 + 1] > 0.5) { if (sp < 0.05 + hash(i) * 0.08) continue; K[i * 2 + 1] = 0 }   // resting until the flow lifts it
      // drag ties it to the water (relaxation time ~0.1 s), less so for glitter; it sinks at its Stokes speed
      const vs = gl ? 0.11 + 0.05 * hash(i * 3) : 0.035 + 0.035 * hash(i * 7), tau = gl ? 0.25 : 0.08, f = Math.min(1, dt / tau)
      Vv[j] += (ux - Vv[j]) * f, (Vv[j + 1] += (uy - vs - Vv[j + 1]) * f), (Vv[j + 2] += (uz - Vv[j + 2]) * f)
      let nx = x + Vv[j] * dt, ny = y + Vv[j + 1] * dt, nz = z + Vv[j + 2] * dt
      const rr2 = Math.hypot(nx, ny, nz); if (rr2 > 0.95) { const s = 0.95 / rr2; (nx *= s), (ny *= s), (nz *= s) }
      const gy = groundAt(nx, nz); if (ny <= gy) { (ny = gy + 0.003), (K[i * 2 + 1] = 1), Vv.fill(0, j, j + 3) }
      P[j] = nx, (P[j + 1] = ny), (P[j + 2] = nz)
    }
  }
  // the loop's start: run one whole loop from flakes lying everywhere, keep where they lie at its end
  reset0()
  for (let k = 0; k < LOOP / DT; k++) stepAll(k * DT, DT)
  const P0 = P.slice(), K0 = K.slice(), S0 = JSON.stringify(S)
  { const ka = flakes.geometry.attributes.kind; for (let i = 0; i < NF; i++) ka.array[i] = K[i * 2] }
  let steps = 0
  const restart = () => { P.set(P0), K.set(K0), Vv.fill(0), Object.assign(S, JSON.parse(S0)), (steps = 0) }
  restart()

  const ray = new THREE.Raycaster()
  if (!REC) renderer.domElement.addEventListener('pointerdown', () => { if (!pointer.active) return; ray.setFromCamera(pointer, camera); ray.layers.set(2); if (ray.intersectObject(glass).length) S.kick = 2.4 })

  const cam = rig([
    { p: [0, 0.2, 3.6], l: [0, -0.1, 0], w: 1.2, hold: 0.35 },
    { p: [1.8, 0.9, 2.6], l: [0, -0.2, 0], w: 1 },
    { p: [0.4, -0.1, 2.2], l: [0, -0.35, 0], w: 1.1, hold: 0.3 },
    { p: [-2.2, 0.6, 2.6], l: [0.1, -0.1, 0], w: 1 },
    { p: [-0.6, 2.4, 3.2], l: [0, -0.3, 0], w: 1 },
  ], { mouse: 0.5 })

  const sz = new THREE.Vector2()
  return t => {
    cam(camera, U.phase.value)
    const target = Math.floor(t / DT)
    if (REC) { if (target < steps) restart(); while (steps < target) stepAll(steps++ * DT, DT) }
    else { if (target < steps || target - steps > 120) { restart(); steps = Math.max(0, target - 1) } while (steps < target) stepAll(steps++ * DT, DT) }
    flakes.geometry.attributes.position.needsUpdate = true
    // the glass rocks on the rim of its base (a pivot at the base's edge, on the side it leans to)
    globe.position.set(0, 0, 0), globe.rotation.set(S.th[0] * 0.6, 0, -S.th[1] * 0.6)
    const lean = V(Math.sin(-S.th[1] * 0.6), 0, Math.sin(S.th[0] * 0.6)).multiplyScalar(1.1), piv = V(Math.sign(lean.x) * 1.1 * Math.min(1, Math.abs(lean.x) * 40), -1.2, Math.sign(lean.z) * 1.1 * Math.min(1, Math.abs(lean.z) * 40))
    globe.position.copy(piv).sub(piv.clone().applyEuler(globe.rotation))
    globe.updateMatrixWorld(true), GU.ctr.value.setFromMatrixPosition(globe.matrixWorld)
    LAN.forEach((L, i) => (L.intensity = 0.02 * (0.9 + 0.1 * Math.sin(t * 9 + i * 3) * Math.sin(t * 5.3 + i))))
    // the two targets for the lens
    renderer.getDrawingBufferSize(sz); if (rtA.width !== sz.x) rtA.setSize(sz.x, sz.y), rtB.setSize(sz.x, sz.y)
    camera.updateMatrixWorld(), GU.vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const bg = scene.background
    camera.layers.set(0), renderer.setRenderTarget(rtB), renderer.render(scene, camera)
    camera.layers.set(IN), (scene.background = null), renderer.setClearColor(0x000000, 0), renderer.setRenderTarget(rtA), renderer.clear(), renderer.render(scene, camera)
    scene.background = bg, renderer.setRenderTarget(null), camera.layers.set(0), camera.layers.enable(2)
  }
}, { loop: LOOP, eye: [0, 0.2, 3.6], fog: 0.004, bloom: 0.45, parallax: 0, poster: 0.1, blend: 2 })
