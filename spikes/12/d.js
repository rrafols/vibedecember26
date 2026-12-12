import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// sky lanterns: a frozen lake at night, people out on the ice letting paper lanterns go. Each one is lit on the ice,
// fills with hot air, lifts, and the wind takes it: it is calmer down low and stronger and turning higher up, so the
// lanterns lean when they reach the faster air, bump into each other, spin, and drift away up the valley until the
// fuel runs out. Real buoyancy (lift goes with the heat inside), drag, wind shear, a righting moment from the low
// burner, soft collisions. Each lantern is one of the twelve lights: it lights the ice, the snow, and the people under it.
// Click the ice: light the nearest lantern. Drag across the sky: a gust. Sweep through lanterns: you blow them aside.
const N = 12, ICE = -3.4, LOOP = 24, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let s2 = 7; const r2 = (a = 1, b) => { s2 = (s2 * 16807) % 2147483647; const u = (s2 - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
go('sky lanterns', ({ scene, camera }) => {
  scene.children.forEach(o => { if (o.isDirectionalLight) o.intensity *= 0.15; if (o.isHemisphereLight) o.intensity *= 0.35 }), (scene.environmentIntensity = 0.06)
  const fc = new THREE.Color('#ff9440').lerp(new THREE.Color(C.accent), 0.08)
  const LPu = { value: Array.from({ length: N }, () => V(0, -99, 0)) }, LIu = { value: new Array(N).fill(0) }
  const LIGHT = `uniform vec3 LP[${N}], fc; uniform float LI[${N}];
    vec3 lamps(vec3 P, vec3 Nn, float wrap){ vec3 s = vec3(0.); for (int i = 0; i < ${N}; i++){ vec3 d = LP[i] - P; float r2 = dot(d, d);
      s += fc * LI[i] * clamp(dot(Nn, d) * inversesqrt(r2 + 1e-4) * (1. - wrap) + wrap, 0., 1.) / (r2 * .35 + .4); } return s; }`

  // ---- the lake: black ice that mirrors the lanterns, scored with cracks, snow blown into drifts across it
  const ice = new Reflector(new THREE.PlaneGeometry(120, 80), { textureWidth: 1024, textureHeight: 1024, color: 0x808080 })
  Object.assign(ice.material.uniforms, { time: U.time, LP: LPu, LI: LIu, fc: { value: fc }, haze: U.haze })
  ice.material.vertexShader = ice.material.vertexShader.replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec3 vW;').replace('vUv = textureMatrix * vec4( position, 1.0 );', 'vUv = textureMatrix * vec4( position, 1.0 ); vW = (modelMatrix * vec4(position, 1.)).xyz;')
  ice.material.fragmentShader = noise + LIGHT + ice.material.fragmentShader.replace('varying vec4 vUv;', 'varying vec4 vUv; varying vec3 vW; uniform float time; uniform vec3 haze;')
    .replace('vec4 base = texture2DProj( tDiffuse, vUv );', `vec2 st = vUv.xy / vUv.w; vec2 w2 = vW.xz;
      float crk = pow(1. - abs(snoise(vec3(w2 * .35, 1.))), 18.) + .6 * pow(1. - abs(snoise(vec3(w2 * 1.1, 3.))), 24.);
      float drift = smoothstep(.15, .6, snoise(vec3(w2.x * .18 + w2.y * .05, w2.y * .45, 2.)) + .35 * snoise(vec3(w2 * 1.4, 5.)));
      vec2 jit = vec2(snoise(vec3(w2 * 2., 7.)), snoise(vec3(w2 * 2., 9.))) * .004;
      vec4 base = vec4(0.); for (int k = -3; k <= 3; k++) base += texture2D(tDiffuse, st + jit + vec2(0., float(k) * .0035)) / 7.;`)
    .replace('gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );', `vec3 Lm = lamps(vW, vec3(0., 1., 0.), .25);
      vec3 c = base.rgb * .62 * (1. - drift * .85) + vec3(.008, .012, .022);
      c += vec3(.75, .82, .95) * (vec3(.03, .04, .07) + Lm * .5) * drift;
      c += (Lm * .5 + vec3(.04, .05, .08)) * crk * .35 * (1. - drift);
      float fd = length(vW - cameraPosition); c = mix(c, haze * .04 + vec3(.01, .013, .024), 1. - exp(-max(fd - 20., 0.) * .03));
      gl_FragColor = vec4(c, 1.);`)
  ice.rotation.x = -Math.PI / 2, ice.position.set(0, ICE, -20), scene.add(ice)

  // ---- the far shore: snowbanks, a dark wall of pines, mountains, stars
  const shore = new THREE.Mesh(new THREE.PlaneGeometry(160, 30, 160, 30).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8890a0, roughness: 1 }))
  { const p = shore.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, Math.max(0, (-z + 15) * 0.25 + Math.sin(x * 0.13) * 1.2 + Math.sin(x * 0.41) * 0.4) - 0.3) } shore.geometry.computeVertexNormals() }
  shore.position.set(0, ICE, -62), scene.add(shore)
  const PT = []; for (let k = 0; k < 4; k++) PT.push(new THREE.ConeGeometry(1 - k * 0.2, 1.3, 8).translate(0, 1 + k * 0.7, 0))
  const pines = new THREE.InstancedMesh(mergeGeometries(PT), new THREE.MeshStandardMaterial({ color: 0x0b120f, roughness: 1 }), 140), mt = new THREE.Matrix4(), qq = new THREE.Quaternion()
  for (let i = 0; i < 140; i++) { const x = r2(-70, 70), z = -50 - r2(0, 12), s = r2(0.8, 1.7); pines.setMatrixAt(i, mt.compose(V(x, ICE + Math.max(0, (-z + 62 - 15 + 15) * 0) + (-(z + 62) + 15) * 0.25 + Math.sin(x * 0.13) * 1.2 - 0.6, z), qq.setFromAxisAngle(V(0, 1, 0), r2(TAU)), V(s, s * r2(0.9, 1.4), s))) }
  scene.add(pines)
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(400, 160), new THREE.ShaderMaterial({ uniforms: { ...U }, depthWrite: false, fog: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 haze, ink; varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec2 q = vUv * vec2(400., 160.); vec3 c = mix(haze * .05 + vec3(.012, .016, .03), vec3(.003, .005, .012), smoothstep(.2, .7, vUv.y));
        vec2 cl = floor(q * 1.5); c += ink * step(.993, h(cl)) * h(cl + 3.) * .35 * smoothstep(.25, .45, vUv.y);
        float m = .2 + .07 * snoise(vec3(q.x * .012, 1., 1.)) + .025 * snoise(vec3(q.x * .05, 2., 1.));
        if (vUv.y < m) c = mix(vec3(.022, .026, .04), vec3(.05, .056, .075), smoothstep(m - .05, m, vUv.y) * (.4 + .6 * snoise(vec3(q * .08, 5.))));
        gl_FragColor = vec4(c, 1.); }` }))
  sky.position.set(0, 30, -110), scene.add(sky)

  // ---- people on the ice, dark against the light: bodies, heads, a few with arms up where they've just let one go
  const pm = new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 0.9 })
  const SPOTS = Array.from({ length: N }, (_, i) => { const a = (i / (N - 1) - 0.5) * 2; return V(a * 6.2 + r2(-0.4, 0.4), ICE, 2.6 - Math.abs(a) * 2.2 - (i % 2) * 2.2 + r2(-0.5, 0.5)) })
  const FIG = [[1, 1], [3, -1], [5, 1], [6, -1], [8, 1], [10, -1], [11, 1]].map(([k, sd]) => { const s = SPOTS[k], g = new THREE.Group(), h = r2(0.85, 1.05)
    g.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.75 * h, 4, 10).translate(0, 0.6 * h, 0), pm), new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10).translate(0, 1.18 * h, 0), pm))
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.55, 3, 6).translate(0, -0.3, 0), pm); arm.position.set(0.2 * sd, 0.98 * h, 0), g.add(arm)
    g.position.set(s.x + 0.55 * sd, ICE, s.z + 0.15), g.rotation.y = r2(-0.6, 0.6), scene.add(g); return { g, arm, k, sd } })

  // ---- the lanterns: tapered paper on a bamboo hoop, ribs, a burner hung in the mouth
  const prof = [[0.3, 0], [0.31, 0.04], [0.36, 0.35], [0.41, 0.72], [0.42, 0.9], [0.38, 1.0], [0.26, 1.07], [0.001, 1.1]].map(([x, y]) => new THREE.Vector2(x, y))
  const lg = new THREE.LatheGeometry(prof, 32)
  const lan = new THREE.InstancedMesh(lg, new THREE.ShaderMaterial({ uniforms: { ...U, LI: LIu, fc: { value: fc } }, side: THREE.DoubleSide,
    vertexShader: `uniform float LI[${N}]; varying vec3 vL; varying float vI, vK, vF; varying vec3 vN, vV;
      void main(){ vL = position; vI = LI[gl_InstanceID]; vK = float(gl_InstanceID); vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vec4 mv = viewMatrix * w;
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz); vF = length(instanceMatrix[1].xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: noise + `uniform vec3 fc; uniform float time; varying vec3 vL; varying float vI, vK, vF; varying vec3 vN, vV;
      void main(){ float y = vL.y, a = atan(vL.x, vL.z), rib = smoothstep(.06, .0, abs(fract(a / 6.283 * 8.) - .5) * 2. - .94);
        float fib = .8 + .2 * snoise(vec3(a * 6., y * 30., vK)) + .08 * snoise(vec3(a * 40., y * 120., vK));
        float hoop = smoothstep(.06, .03, y);
        float fl = .9 + .1 * sin(time * 11. + vK * 3.) * sin(time * 6.7 + vK);
        float glow = vI * fl * (.45 + 1.4 * exp(-y * 2.2)) * (gl_FrontFacing ? 1. : 1.35);
        vec3 c = fc * vec3(1., .78, .5) * glow * fib * (1. - rib * .55) + vec3(.1, .095, .09) * (.25 + .75 * fib) * (1. - rib * .4) * max(.0, 1. - vI * 3.);
        c = mix(c, vec3(.05, .03, .015) * (.2 + vI), hoop);
        c += fc * vI * .5 * pow(1. - abs(dot(normalize(vN), vV)), 2.);
        gl_FragColor = vec4(c * vF, 1.); }` }), N)
  lan.frustumCulled = false, scene.add(lan)
  const PL = Array.from({ length: N }, () => { const l = new THREE.PointLight(fc, 0, 0, 1.8); scene.add(l); return l })

  // halos (big and soft, for the haze) and burner flames (small and hot)
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); hg.setAttribute('k', new THREE.BufferAttribute(new Float32Array(N * 2).map((_, i) => i), 1))
  scene.add(Object.assign(new THREE.Points(hg, new THREE.ShaderMaterial({ uniforms: { ...U, LI: LIu, fc: { value: fc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float LI[${N}]; uniform vec2 res; attribute float k; varying float vI, vH; void main(){ int i = int(k) % ${N}; vH = step(${N}.5, k); vI = LI[i];
      vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = (vH > .5 ? .22 : 3.4) * res.y / (2. * .3153 * -mv.z); }`,
    fragmentShader: `uniform vec3 fc; varying float vI, vH; void main(){ vec2 d = gl_PointCoord - .5; float r = length(d) * 2.;
      gl_FragColor = vec4(vH > .5 ? mix(fc, vec3(1., .9, .7), .6) * vI * exp(-r * r * 6.) * 1.6 : fc * vI * exp(-r * r * 4.) * .08, 1.); }` })), { frustumCulled: false }))
  // embers
  const NE = 700, eg = new THREE.BufferGeometry(), ep = new Float32Array(NE * 3), ev = new Float32Array(NE * 3), eb = new Float32Array(NE); let ek = 0
  eg.setAttribute('position', new THREE.BufferAttribute(ep, 3)), eg.setAttribute('b', new THREE.BufferAttribute(eb, 1))
  scene.add(Object.assign(new THREE.Points(eg, new THREE.ShaderMaterial({ uniforms: { ...U, fc: { value: fc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float b; uniform vec2 res; varying float vB; void main(){ vB = b; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.05 * res.y / (2. * .3153 * -mv.z), 1.); }',
    fragmentShader: 'uniform vec3 fc; varying float vB; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(mix(fc * .6, vec3(1., .85, .5), vB) * vB * vB * exp(-r * r * 3.) * 1.5, 1.); }' })), { frustumCulled: false }))
  // a little snow in the air, lit by the lanterns it passes
  const NS = 1800, sg = new THREE.BufferGeometry(), sf = new Float32Array(NS * 4)
  for (let i = 0; i < NS; i++) sf.set([r2(-16, 16), r2(), r2(-24, 10), r2(0.5, 1.3)], i * 4)
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3)), sg.setAttribute('f', new THREE.BufferAttribute(sf, 4))
  const GX = { value: 0 }
  scene.add(Object.assign(new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { ...U, LP: LPu, LI: LIu, fc: { value: fc }, gx: GX }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: LIGHT + `attribute vec4 f; uniform float phase, gx; uniform vec2 res; varying vec3 vC;
      void main(){ float Hh = 16., y = ${ICE.toFixed(1)} + Hh - mod((phase * 2. * f.w + f.y) * Hh, Hh);
        vec3 p = vec3(mod(f.x + gx * f.w + 16. + sin(phase * 6.283 * 2. + f.y * 40.) * .3, 32.) - 16., y, f.z);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.04 * res.y / (2. * .3153 * -mv.z), 1.);
        vC = vec3(.035, .04, .06) + lamps(p, vec3(0., 1., 0.), 1.) * .7; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false }))

  // ---- the physics
  // state: 0 waiting dark on the ice, 1 lit and filling, 2 flying, 3 out and fading
  const L = SPOTS.map((s, i) => ({ i, p: s.clone(), v: V(), st: 0, heat: 0, fuel: 0, fade: 1, tx: 0, tz: 0, wx: 0, wz: 0, yaw: r2(TAU), wy: 0, flame: 0, sz: r2(0.92, 1.08), seed: r2(100), relit: 0 }))
  const gust = V(), wind = (p, t, out) => {   // calm near the ice, stronger and veering with height, slow eddies through it all
    const h = Math.max(0, p.y - ICE)
    out.set(0.25 * Math.sin(t * 0.13 + p.z * 0.05) + 0.06 * h * Math.sin(0.4 + t * 0.05) + 0.25 * Math.sin(p.y * 0.4 + t * 0.31 + p.x * 0.2),
      0.12 * Math.sin(p.x * 0.5 + t * 0.7) * Math.min(1, h * 0.2), -0.15 - 0.075 * h + 0.2 * Math.sin(p.x * 0.3 + t * 0.23))
    return out.multiplyScalar(Math.min(1, h * 0.4 + 0.1)).add(gust)
  }
  const light = l => { if (l.st !== 0) return false; l.st = 1, (l.fuel = r2(13, 15)), (l.flame = 0), (l.fade = 1); return true }
  const w = V(), rel = V(), d = V(), ray = new THREE.Ray(), tmp = V()
  let simT = -LOOP, roll = -1, pDown = false, downAt = 0, ppx = 0, ppy = 0, sweep = 0
  const DT = 1 / 90
  const step = t => {
    // the evening's rhythm: one lantern lit every LOOP/12 seconds
    const k = Math.floor((((t / LOOP) % 1) + 1) % 1 * N); if (k !== roll) { roll = k; light(L[(k * 5) % N]) }
    gust.multiplyScalar(Math.exp(-DT * 0.9))
    for (const l of L) {
      if (l.st === 0) { l.p.lerp(SPOTS[l.i], 0.05), l.v.set(0, 0, 0), (l.heat = Math.max(0, l.heat - DT * 0.2)), (l.fade = Math.min(1, l.fade + DT * 0.5)); continue }
      if (l.st >= 1 && l.fuel > 0) { l.fuel -= DT, (l.flame = Math.min(1, l.flame + DT * 1.5) * (l.fuel < 2 ? l.fuel / 2 : 1)), (l.heat += (l.flame - l.heat) * DT * 0.45) } else (l.flame = 0), (l.heat -= l.heat * DT * 0.12)
      if (l.fuel <= 0 && l.st < 3) l.st = 3
      // lift: hot air in the bag against its paper and wire; drag against the moving air
      wind(l.p, t, w), rel.subVectors(w, l.v)
      const lift = 2.6 * l.heat - 1.05, onIce = l.p.y <= ICE + 1e-3
      l.v.addScaledVector(rel, DT * 0.9 * (1 + rel.length() * 0.6) * (onIce ? 0 : 1)), (l.v.y += (onIce && lift < 0 ? 0 : lift) * DT)
      if (l.st === 1 && l.p.y > ICE + 0.3) l.st = 2
      l.p.addScaledVector(l.v, DT)
      if (l.p.y < ICE) l.p.y = ICE, (l.v.y = Math.max(0, l.v.y)), l.v.multiplyScalar(0.9)
      // the bag tilts towards the air rushing past it (top first), the burner hangs low and pulls it back upright
      const ax = rel.x * 0.9 - l.v.x * 0.0, az = rel.z * 0.9
      l.wx += (-12 * l.tz - 1.6 * l.wx + ax * 4) * DT, (l.wz += (-12 * l.tx - 1.6 * l.wz - az * 4) * DT)
      l.tz += l.wx * DT, (l.tx += l.wz * DT), (l.wy *= Math.exp(-DT * 0.4)), (l.yaw += l.wy * DT)
      if (l.st === 3) { l.fade -= DT * 0.22; if (l.fade <= 0 || l.p.y > ICE + 40) { l.st = 0, l.fade = 0, l.p.copy(SPOTS[l.i]).y -= 0.0, l.tx = l.tz = l.wx = l.wz = 0 } }
      // embers off the burner, now and then
      if (l.flame > 0.3 && r2() < DT * 9 * l.flame) { ep.set([l.p.x + r2(-0.08, 0.08), l.p.y + 0.12, l.p.z + r2(-0.08, 0.08)], ek * 3), ev.set([l.v.x + r2(-0.2, 0.2), l.v.y + r2(0.1, 0.5), l.v.z + r2(-0.2, 0.2)], ek * 3), (eb[ek] = 1), (ek = (ek + 1) % NE) }
    }
    // soft collisions: bags are spheres about their middles; they push apart and set each other turning
    for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) {
      const A = L[a], B = L[b]; if (A.st === 0 && B.st === 0) continue
      d.subVectors(B.p, A.p); const dl = d.length(), mn = 0.82 * (A.sz + B.sz) * 0.5; if (dl > mn || dl < 1e-5) continue
      d.multiplyScalar(1 / dl); const push = (mn - dl) * 0.5; A.p.addScaledVector(d, -push), B.p.addScaledVector(d, push)
      const vn = tmp.subVectors(B.v, A.v).dot(d); if (vn < 0) { A.v.addScaledVector(d, vn * 0.65), B.v.addScaledVector(d, -vn * 0.65) }
      const tw = (d.x * (B.v.z - A.v.z) - d.z * (B.v.x - A.v.x)) * 2; A.wy += tw, (B.wy -= tw), (A.wx += d.x * 0.6), (B.wx -= d.x * 0.6)
    }
    for (let i = 0; i < NE; i++) { if (eb[i] <= 0) continue; ev[i * 3 + 1] += DT * 0.3; for (let c = 0; c < 3; c++) ep[i * 3 + c] += ev[i * 3 + c] * DT; eb[i] -= DT * 0.55 }
  }
  while (simT < 0) step(simT), (simT += DT)   // the evening has already been going a while

  // ---- input
  if (!REC) {
    addEventListener('pointerdown', () => { pDown = true, (downAt = performance.now()), (ppx = pointer.x), (ppy = pointer.y) })
    addEventListener('pointerup', () => {
      pDown = false; if (performance.now() - downAt > 280) return
      ray.origin.copy(camera.position), ray.direction.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize()
      if (ray.direction.y < 0) { const hit = ray.at((ICE - ray.origin.y) / ray.direction.y, tmp); let best = null, bd = 1e9; L.forEach(l => { if (l.st !== 0) return; const dd = l.p.distanceTo(hit); if (dd < bd) (bd = dd), (best = l) }); if (best) light(best) }
    })
  }
  const lastP = new THREE.Vector2(); let last = 0
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = V(), lp = new Float32Array(N * 6)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 0.1); last = t
    if (!REC && dt > 0) {
      const mvx = (pointer.x - lastP.x) / dt, mvy = (pointer.y - lastP.y) / dt; lastP.copy(pointer)
      if (pDown) gust.x += mvx * dt * 2.2, (gust.y += mvy * dt * 0.8)
      sweep = Math.min(1, Math.hypot(mvx, mvy) * 0.2)
      ray.origin.copy(camera.position), ray.direction.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize()
      if (sweep > 0.05) for (const l of L) { if (l.st === 0) continue; ray.closestPointToPoint(tmp.copy(l.p).y += 0.55, d); const dd = d.distanceTo(tmp); if (dd < 1.4) { l.v.addScaledVector(tmp.sub(d).normalize(), sweep * (1.4 - dd) * 2.5 * dt * 10), (l.v.x += mvx * 0.06 * dt * 10), (l.wy += (r2() - 0.5) * sweep * 3) } }
    }
    if (t < simT - 1) simT = t
    let n = 0; while (simT < t && n++ < 400) step(simT), (simT += DT)
    L.forEach((l, i) => {
      const s = l.sz * (0.92 + 0.08 * Math.min(1, l.heat * 1.5)) * Math.max(0.001, l.st === 3 ? l.fade : Math.min(1, l.fade * 3)), inf = l.st === 0 ? 0.3 : Math.min(1, 0.3 + l.heat * 1.6)
      E.set(l.tx, l.yaw, l.tz, 'YXZ'), Q.setFromEuler(E), lan.setMatrixAt(i, M.compose(l.p, Q, S.set(s, s * (0.96 + 0.04 * l.heat) * inf, s)))
      const vis = Math.min(1, l.fade * 2), I = l.flame * vis * (0.85 + 0.1 * Math.sin(t * 11 + l.seed) * Math.sin(t * 6.7 + l.seed) + 0.05 * Math.sin(t * 23 + l.seed))
      LIu.value[i] = I + 0.06 * l.heat * vis
      tmp.set(0, 0.12, 0).applyQuaternion(Q).add(l.p), LPu.value[i].set(0, 0.45, 0).applyQuaternion(Q).add(l.p)
      PL[i].position.copy(LPu.value[i]), (PL[i].intensity = 6 * I)
      lp.set([LPu.value[i].x, LPu.value[i].y, LPu.value[i].z], i * 3), lp.set([tmp.x, tmp.y, tmp.z], (N + i) * 3)
    })
    hg.attributes.position.array.set(lp), (hg.attributes.position.needsUpdate = true)
    lan.instanceMatrix.needsUpdate = true, (eg.attributes.position.needsUpdate = eg.attributes.b.needsUpdate = true)
    // the people: an arm goes up after their lantern leaves
    FIG.forEach(f => { const l = L[f.k], up = l.st === 2 && l.p.y - ICE < 4 ? 1 : 0; f.arm.rotation.z += ((up ? 2.6 : 0.15) * f.sd - f.arm.rotation.z) * Math.min(1, dt * 3) })
    GX.value += (gust.x * 0.4 + 0.15) * dt
    if (REC) GX.value = 0.8 * Math.sin(p * TAU)
  }
}, { loop: LOOP, eye: [0, 0.6, 19], fog: 0.008, bloom: 0.9, poster: 0.5, parallax: 0.5, blend: 3 })
