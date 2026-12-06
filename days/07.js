import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../lib/stage.js'

// strandbeest: a beach animal of tubing in the manner of Theo Jansen, walking a snowy shore at night. Each leg is his
// eleven-bar linkage, solved exactly every frame from the crank angle (circle by circle, with his "holy numbers"): the crank
// turns, and the foot traces his loop, flat along the ground for half the turn, lifted for the rest. Five crank modules,
// three phases, ten legs; the ground slides back exactly as fast as the planted feet push it, and each foot leaves its
// prints. Seven lanterns (one per light, on the 7th) hang swinging under the spine; their light throws the moving forest of legs across the snow.
// Hold the mouse down and it hurries.
const LOOP = 16, REVS = 8, S = 0.014, AXLE = 1.3
const [La, Lb, Lc, Ld, Le, Lf, Lg, Lh, Li, Lj, Lk, Ll, Lm] = [38, 41.5, 39.3, 40.1, 55.8, 39.4, 36.7, 65.7, 49, 50, 61.9, 7.8, 15]
const f = x => x.toFixed(5), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
// the point at distance r0 from p0 and r1 from p1, on the given side of p0→p1
const cc = (p0, r0, p1, r1, side) => { const dx = p1[0] - p0[0], dy = p1[1] - p0[1], D = Math.hypot(dx, dy), A = (r0 * r0 - r1 * r1 + D * D) / (2 * D), H = Math.sqrt(Math.max(0, r0 * r0 - A * A)), x = p0[0] + (dx * A) / D, y = p0[1] + (dy * A) / D; return [x - (side * dy * H) / D, y + (side * dx * H) / D] }
const PIV = [-La, -Ll]
const solve = th => { // one leg, in Jansen's units, crank axle at the origin
  const A = [Lm * Math.cos(th), Lm * Math.sin(th)], B = cc(A, Lj, PIV, Lb, -1), Cj = cc(A, Lk, PIV, Lc, 1), D = cc(B, Le, PIV, Ld, -1), E = cc(D, Lf, Cj, Lg, -1), F = cc(E, Lh, Cj, Li, -1)
  return { O: [0, 0], A, B, C: Cj, D, E, F, P: PIV }
}
// the stride: find the planted half of the turn, how far the foot slides in it, and where it touches down
const foot = Array.from({ length: 360 }, (_, i) => solve((i / 360) * TAU).F), ymin = Math.min(...foot.map(p => p[1]))
const planted = foot.map(p => p[1] < ymin + 1.5)
const td = planted.findIndex((on, i) => on && !planted[(i + 359) % 360]), lo = planted.findIndex((on, i) => !on && planted[(i + 359) % 360])
const span = ((lo - td + 360) % 360) || 180, slide = (foot[(lo + 359) % 360][0] - foot[td][0]) * S // metres the planted foot moves in body coordinates
const STRIDE = (slide * 360) / span // ground travel per crank turn: the planted foot's speed, held for the whole turn
const BARS = [['O', 'A'], ['A', 'B'], ['A', 'C'], ['P', 'B'], ['P', 'C'], ['B', 'D'], ['P', 'D'], ['D', 'E'], ['C', 'E'], ['E', 'F'], ['C', 'F']]
const MODULES = [-1.6, -0.8, 0, 0.8, 1.6].map((z, k) => ({ z, ph: ((k * 2) % 3) * (TAU / 3) }))

go('strandbeest', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.1)), (scene.environmentIntensity = 0.04)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3), haze = new THREE.Color(C.haze)
  const moon = new THREE.DirectionalLight(C.haze, 0.45); moon.position.set(-6, 9, -4), scene.add(moon)
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), new THREE.ShaderMaterial({ uniforms: { ...U, bgc: { value: new THREE.Color(C.bg) } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 haze, bgc; varying vec3 vD; void main(){ gl_FragColor = vec4(bgc + haze * .06 * exp(-max(vD.y, 0.) * 5.), 1.); }' })))

  // the legs: every bar a tube between two joints, every joint a hub; ten legs, a front and a mirrored back one per module
  const legs = []
  MODULES.forEach(m => { legs.push({ m, mirror: 1, z: m.z - 0.13 }), legs.push({ m, mirror: -1, z: m.z + 0.13 }) })
  const tubeM = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).lerp(haze, 0.25).multiplyScalar(0.4), roughness: 0.5 }), hubM = new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.5, metalness: 0.5 })
  const bars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6), tubeM, legs.length * BARS.length), hubs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), hubM, legs.length * 7)
  bars.castShadow = bars.receiveShadow = hubs.castShadow = true, scene.add(bars, hubs)
  const toW = (p, leg) => V(leg.mirror * p[0] * S, AXLE + p[1] * S, leg.z)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Yv = V(0, 1, 0), a = V(), b = V(), d = V()
  const feet = legs.map(() => V())
  const placeLegs = th => {
    legs.forEach((leg, li) => {
      const t = leg.mirror > 0 ? th + leg.m.ph : Math.PI - (th + leg.m.ph), J = solve(t)
      BARS.forEach(([u, v], bi) => { a.copy(toW(J[u], leg)), b.copy(toW(J[v], leg)), d.subVectors(b, a); bars.setMatrixAt(li * BARS.length + bi, m4.compose(a.clone().add(b).multiplyScalar(0.5), q.setFromUnitVectors(Yv, d.clone().normalize()), V(1, d.length(), 1))) })
      ;['A', 'B', 'C', 'D', 'E', 'F', 'P'].forEach((k, hi) => hubs.setMatrixAt(li * 7 + hi, m4.makeTranslation(toW(J[k], leg))))
      feet[li].copy(toW(J.F, leg))
    })
    bars.instanceMatrix.needsUpdate = hubs.instanceMatrix.needsUpdate = true
  }

  // the frame: the crankshaft along the body, the rails through the fixed pivots, cross-bracing, and a spine up top
  const frame = []
  const rod = (p0, p1, r) => { const dd = p1.clone().sub(p0); frame.push(new THREE.CylinderGeometry(r, r, dd.length(), 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Yv, dd.normalize())).translate(...p0.clone().add(p1).multiplyScalar(0.5).toArray())) }
  rod(V(0, AXLE, -1.9), V(0, AXLE, 1.9), 0.025)
  for (const s of [1, -1]) rod(V(s * La * S, AXLE - Ll * S, -1.9), V(s * La * S, AXLE - Ll * S, 1.9), 0.022)
  for (const z of [-1.9, -0.4, 0.4, 1.9]) { rod(V(-La * S, AXLE - Ll * S, z), V(La * S, AXLE - Ll * S, z), 0.016); rod(V(-La * S, AXLE - Ll * S, z), V(0, AXLE + 0.65, z), 0.016); rod(V(La * S, AXLE - Ll * S, z), V(0, AXLE + 0.65, z), 0.016) }
  rod(V(0, AXLE + 0.65, -1.9), V(0, AXLE + 0.65, 1.9), 0.025)
  const frameM = new THREE.Mesh(frame.reduce((acc, g) => acc ? mergeTwo(acc, g) : g, null), tubeM)
  function mergeTwo(g0, g1) { const a0 = g0.toNonIndexed(), a1 = g1.toNonIndexed(), p = new Float32Array([...a0.attributes.position.array, ...a1.attributes.position.array]), n = new Float32Array([...a0.attributes.normal.array, ...a1.attributes.normal.array]); return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)).setAttribute('normal', new THREE.BufferAttribute(n, 3)) }
  frameM.castShadow = frameM.receiveShadow = true, scene.add(frameM)
  // sails over the spine, catching the wind
  const sailM = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).lerp(haze, 0.3).multiplyScalar(0.55), emissive: lc, emissiveIntensity: 0.08, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false })
  sailM.onBeforeCompile = s => { s.uniforms.phase = U.phase; s.vertexShader = 'uniform float phase;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat w = uv.x * (1. - uv.y); transformed.z += w * (.12 * sin(phase * 6.2831853 * 6. + position.x * 4.) + .05 * sin(phase * 6.2831853 * 13. + position.y * 7.));') }
  for (const z of [-1.25, 0, 1.25]) { // wings of thin fabric: triangles (a fine grid, so they can ripple)
    const g = new THREE.PlaneGeometry(0.9, 0.55, 12, 8), gp = g.attributes.position
    for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), y = gp.getY(i) + 0.275, w = 0.45 * (1 - y / 0.55); gp.setXY(i, THREE.MathUtils.clamp(x, -w, w) + y * 0.25, y) }
    const sm = new THREE.Mesh(g, sailM); sm.position.set(0, AXLE + 0.66, z), (sm.rotation.y = Math.PI / 2), (sm.castShadow = true), scene.add(sm) }

  // the seven lanterns, round paper ones, swinging on cords under the spine
  const paperM = new THREE.ShaderMaterial({ uniforms: { lc: { value: lc } },
    vertexShader: 'varying vec3 vO, vN; varying vec3 vV; void main(){ vO = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 lc; varying vec3 vO, vN, vV; void main(){ float a = atan(vO.z, vO.x), rib = 1. - .45 * smoothstep(.06, 0., abs(fract(a * 1.9099) - .5) - .44), mu = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(lc * (.45 + .75 * mu) * rib * 1.1, 1.); }' })
  const LP = [], lan = Array.from({ length: 7 }, (_, k) => -1.65 + k * 0.55).map((z, k) => {
    const g = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16).scale(1, 1.15, 1), paperM), cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.03, 12), hubM), base = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.025, 12), hubM), cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.36, 4), hubM)
    body.position.y = -0.48, (cap.position.y = -0.38), (base.position.y = -0.585), (cord.position.y = -0.2), g.add(body, cap, base, cord), g.position.set(0, AXLE + 0.63, z), scene.add(g)
    const light = new THREE.PointLight(lc, 0.5, 0, 1.6); light.position.y = -0.48, (light.castShadow = true), light.shadow.mapSize.set(512, 512), (light.shadow.bias = -0.003), (light.shadow.camera.near = 0.05), g.add(light)
    LP.push(V()); return { g, light, ang: V(0, 0, 0), vel: V(), k }
  })

  // the beach: snow over sand in drifts, sliding past (tiled to the loop's travel), with the feet's prints; the sea beyond
  const TRAVEL = STRIDE * REVS, scroll = { value: 0 }
  const td0 = (td / 360) * TAU, prints = legs.map(leg => { const t0 = leg.mirror > 0 ? td0 - leg.m.ph : Math.PI - td0 - leg.m.ph; return new THREE.Vector4(toW(solve(leg.mirror > 0 ? td0 : td0).F, leg).x, leg.z, ((t0 % TAU) + TAU) % TAU, 0) })
  const HEIGHT = `uniform float scroll; uniform vec4 prints[${legs.length}];
    float dunes(vec2 p){ float a = 6.2831853 * (p.x - scroll) / ${f(TRAVEL)}; vec2 c = vec2(cos(a), sin(a)) * ${f((TRAVEL / TAU) * 0.25)};
      return snoise(vec3(c, p.y * .25)) * .12 + snoise(vec3(c * 3., p.y * .8)) * .03; }
    float printAt(vec2 p){                                                     // each foot's prints: one per turn, behind where it is planted
      float h = 0.;
      for (int i = 0; i < ${legs.length}; i++) { vec4 P = prints[i];
        float g = (p.x - P.x) - (scroll - P.z * ${f(STRIDE / TAU)}), k = g / ${f(STRIDE)}, u = (fract(k) - .5) * ${f(Math.abs(STRIDE))};
        vec2 d = vec2(u / .09, (p.y - P.y) / .05); h += smoothstep(1., .5, length(d)) * step(0., (p.x - P.x) * ${f(Math.sign(STRIDE))}); }
      return h; }
    float gh(vec2 p){ return dunes(p) - .05 * printAt(p) - .5 * smoothstep(5.5, 10., -p.y); }`
  const snowM = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).lerp(haze, 0.15).multiplyScalar(0.6), roughness: 0.85 })
  snowM.onBeforeCompile = s => {
    Object.assign(s.uniforms, { scroll, prints: { value: prints } })
    s.fragmentShader = 'varying vec3 vGp;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat wet = smoothstep(-6.3, -8.6, vGp.z); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07, .06, .07), wet);').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .15, smoothstep(-6.3, -8.6, vGp.z));')
    s.vertexShader = noise + HEIGHT + '\nvarying vec3 vGp;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'float e = .03, hc = gh(position.xz), hx = gh(position.xz + vec2(e, 0.)), hz = gh(position.xz + vec2(0., e));\nvec3 objectNormal = normalize(vec3(hc - hx, e, hc - hz));').replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, hc, position.z); vGp = transformed;')
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 18, 420, 260).rotateX(-Math.PI / 2).translate(0, 0, -3), snowM)
  ground.receiveShadow = true, (ground.frustumCulled = false), scene.add(ground)
  const seaM = new THREE.ShaderMaterial({ vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: noise + `uniform vec3 haze, bgc, ink; uniform float phase, scroll; varying vec3 vW;
      void main(){ float x = vW.x - scroll, n = snoise(vec3(x * .4, vW.z * 1.5, 1.)) * .5 + .5;
        float roll = sin(vW.z * 1.6 - phase * 6.2831853 * 8. + snoise(vec3(x * .3, vW.z * .2, 3.)) * 2.5);                        // swells running in to the shore
        float surf = smoothstep(.82, 1., roll) * smoothstep(-24., -10.5, vW.z) * (.5 + .5 * snoise(vec3(x * 1.5, vW.z * 3., 5.)));
        gl_FragColor = vec4(bgc * .6 + haze * (.02 + .05 * n * n) + (ink * .05 + haze * .08) * surf, 1.); }`, uniforms: { ...U, bgc: { value: new THREE.Color(C.bg) }, scroll } })
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(200, 60).rotateX(-Math.PI / 2), seaM); sea.position.set(0, -0.35, -40), scene.add(sea)

  // dune grass in tufts either side of the path, sliding past with the ground and set on its height, swaying
  const grassM = new THREE.MeshStandardMaterial({ color: 0x5a5040, roughness: 0.9, side: THREE.DoubleSide })
  grassM.onBeforeCompile = s => {
    Object.assign(s.uniforms, { scroll, prints: { value: prints }, phase: U.phase })
    s.vertexShader = noise + HEIGHT + '\nuniform float phase;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 base = instanceMatrix[3].xyz, wb = base; wb.x = mod(base.x + scroll + 15., 30.) - 15.; wb.y = gh(wb.xz) - .02;
      float k = position.y * position.y * 4., a = phase * 6.2831853;
      transformed.x += k * (.08 * sin(a * 3. + wb.x * 1.3) + .04 * sin(a * 7. + wb.z)); transformed.z += k * .03 * sin(a * 5. + wb.x);
      transformed += inverse(mat3(instanceMatrix)) * (wb - base);`)
  }
  const NG = 3200, grass = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.025, 0.45, 1, 4).translate(0, 0.22, 0), grassM, NG), gm = new THREE.Matrix4(), gq = new THREE.Quaternion()
  for (let i = 0; i < NG; i++) {
    const c = Math.floor(R(220)), cx = ((c * 7.31) % 30) - 15, cz = R(-6, -3), x = cx + R(-0.35, 0.35), z = cz + R(-0.35, 0.35)   // the dunes beyond the path
    grass.setMatrixAt(i, gm.compose(V(x, 0, z), gq.setFromEuler(new THREE.Euler(R(-0.3, 0.3), R(TAU), R(-0.3, 0.3))), V(1, R(0.5, 1.4), 1)))
  }
  grass.receiveShadow = true, (grass.frustumCulled = false), scene.add(grass)

  // snow in the air, blowing (closed form: it loops)
  const NF = 6000, fk = new Float32Array(NF * 4)
  for (let i = 0; i < NF; i++) fk.set([R(-10, 10), R(-10, 6), R(), R()], i * 4)
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NF * 3), 3)).setAttribute('k', new THREE.BufferAttribute(fk, 4)), new THREE.ShaderMaterial({
    uniforms: { ...U, LP: { value: LP }, lc: { value: lc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 LP[7], lc, haze, ink; uniform vec2 res; uniform float phase; attribute vec4 k; varying vec3 vC;
      void main(){ float u = fract(phase * 2. + k.z); vec3 p = vec3(k.x - u * 4., 5. - u * 5.5, k.y);
        float lit = 0.; for (int i = 0; i < 7; i++) { vec3 d = LP[i] - p; lit += 1. / (1. + dot(d, d) * 4.); }
        vC = (lc * lit + haze * .05 + ink * .02) * smoothstep(0., .05, u) * smoothstep(1., .9, u);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1.2 + 2. * k.w) * res.y / 900. * 6. / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  flakes.frustumCulled = false, scene.add(flakes)

  // the walk: the crank angle drives everything; the ground slides by the stride per turn
  let theta = 0, last = 0, hurry = 1, holding = false
  addEventListener('pointerdown', () => (holding = true)), addEventListener('pointerup', () => (holding = false))
  const swing = (dt, p) => lan.forEach(L => { // each lantern a pendulum, nudged by the gait (loop-safe forcing) and the wind
    const fz = Math.sin(theta * 3 + L.k) * 0.6 + Math.sin(p * TAU * 2 + L.k) * 0.4, fx = Math.cos(theta * 3 + L.k * 2) * 0.8
    L.vel.x += (-9.8 / 0.45 * L.ang.x + fx) * dt - L.vel.x * 0.6 * dt, L.vel.z += (-9.8 / 0.45 * L.ang.z + fz) * dt - L.vel.z * 0.6 * dt
    L.ang.addScaledVector(L.vel, dt), L.g.rotation.set(L.ang.z, 0, -L.ang.x)
  })
  for (let i = 0; i < 300; i++) swing(1 / 60, i / 300)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    hurry += ((holding ? 2.2 : 1) - hurry) * 0.03
    theta = REC ? p * TAU * REVS : theta + ((TAU * REVS) / LOOP) * hurry * dt // recorded: exactly the loop's turns; live: it keeps walking
    scroll.value = (theta / TAU) * STRIDE
    placeLegs(theta)
    for (let n = 0; n < 4; n++) swing(dt / 4, p)
    lan.forEach((L, i) => L.light.getWorldPosition(LP[i]))
    const ca = 0.75 + Math.sin(p * TAU) * 0.45, cr = 7.6 * Math.max(1, 1 / camera.aspect) // the camera circles the walker, slowly, once a loop
    camera.position.set(Math.sin(ca) * cr, 1.7 + Math.sin(p * TAU * 2) * 0.25, Math.cos(ca) * cr), camera.lookAt(0, 0.85, 0)
  }
}, { loop: LOOP, eye: [5.2, 2.1, 6.2], fog: 0.03, bloom: 0.6, blend: 1, drift: 0, parallax: 0 })
