import { go, THREE, C, U, R, TAU, pointer, REC } from '../../lib/stage.js'
import { V, f, sm, Yv, lightColor, world, clockDirs, seeds, stem, stemTop, bracts, receptacle, grass, ground, sky, treeline } from './kit.js'

// meadow: a whole field of clocks at night, two thousand of them, and the wind going over it in waves you can see, bending
// them in rows; where a gust crest passes, seeds peel off and stream away downwind, thirty thousand at a time in the air.
// Eight seeds glow: wishes riding the stream across the field, lighting the frost as they pass. Click the field: a gust rings
// out from there, bending the clocks away and stripping a burst of seeds. Hold: the wind gets up.
// Everything is closed-form in time (gust crests travel one field-length per loop), so it loops.
const LOOP = 24, SPAN = 6000, CS = SPAN / LOOP, NC = 4200, NP = 26000, NR = 9000
const GD = new THREE.Vector2(1, 0.32).normalize()
const WIND = `
  uniform float wt, hold; uniform vec4 ring;
  const vec2 GD = vec2(${f(GD.x)}, ${f(GD.y)});
  float bands(vec2 p){ float s = 0.; for (int k = 0; k < 3; k++) { float x = mod(dot(p, GD) - ${f(CS)} * wt - float(k) * 2100., ${f(SPAN)}) - ${f(SPAN / 2)}; s += exp(-x * x / 160000.) * (k == 1 ? 1. : .7); } return s; }
  float ringA(vec2 p){ float age = wt - ring.z; if (age < 0. || age > 9.) return 0.; float x = length(p - ring.xy) - age * 320.; return ring.w * exp(-x * x / 30000.) * exp(-age * .3); }
  vec2 bendAt(vec2 p, float h){ vec2 rd = normalize(p - ring.xy + 1e-3); return (GD * (bands(p) * .5 + .08 + hold * .4) + rd * ringA(p) * .9) * h * .32; }`
// the same in JS (the hero clock bends by it)
const bandsJ = (x, z, t) => { let s = 0; for (let k = 0; k < 3; k++) { const d = x * GD.x + z * GD.y - CS * t - k * 2100, m = ((d % SPAN) + SPAN) % SPAN - SPAN / 2; s += Math.exp((-m * m) / 160000) * (k === 1 ? 1 : 0.7) } return s }

go('meadow', ({ scene, camera, renderer }) => {
  camera.near = 0.5, (camera.far = 9000), camera.updateProjectionMatrix()
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.05)), (scene.environmentIntensity = 0.02)
  const lc = lightColor(), MOON = V(0.25, 0.16, -1).normalize(), LP = Array.from({ length: 8 }, () => V(0, -999, 0)), LI = new Array(8).fill(0)
  const W = { ...world({ LP, LI, moonDir: MOON, lc }), wt: U.time, hold: { value: 0 }, ring: { value: new THREE.Vector4(0, 0, -99, 0) } }
  scene.add(sky(W), treeline(5200, [80, 380]), ground(W))
  const moon = new THREE.DirectionalLight(C.haze, 0.4); moon.position.copy(MOON).multiplyScalar(500), scene.add(moon)
  const lights = LP.map(() => { const l = new THREE.PointLight(lc, 0, 900, 2); scene.add(l); return l })
  const glows = LP.map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(4) })); scene.add(m); return m })

  // the field of clocks: stems (instanced, bent in the shader) and heads (points drawn as fluff, carried by the same bend)
  const cl = []
  for (let i = 0; i < NC; i++) {
    const d = 170 + 3700 * R() ** 1.7, a = R(-1.25, 1.25), x = Math.sin(a) * d * 1.4, z = 30 - Math.cos(a) * d
    if (Math.hypot(x + 6, z + 40) < 25 || (Math.abs(x) < 20 && z > -10)) continue
    cl.push([x, z, R(16, 34), R()])
  }
  const n = cl.length, st = new Float32Array(n * 4)
  cl.forEach((c, i) => st.set(c, i * 4))
  const stemG = new THREE.InstancedBufferGeometry().copy(new THREE.CylinderGeometry(0.09, 0.12, 1, 5, 8, true).translate(0, 0.5, 0))
  stemG.setAttribute('cl', new THREE.InstancedBufferAttribute(st, 4)), (stemG.instanceCount = n)
  const stemM = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.haze).lerp(new THREE.Color(0x4a3a40), 0.6).multiplyScalar(0.25), roughness: 0.4 })
  stemM.onBeforeCompile = s => {
    Object.assign(s.uniforms, W)
    s.vertexShader = WIND + '\nattribute vec4 cl;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position; float yy = position.y; transformed.y *= cl.z;
      vec2 b = bendAt(cl.xy, cl.z); transformed.xz += cl.xy + b * yy * yy; transformed.y -= dot(b, b) * yy * yy * yy / (cl.z * 1.5);`)
  }
  const stems = new THREE.Mesh(stemG, stemM); stems.frustumCulled = false, scene.add(stems)
  const headG = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)).setAttribute('cl', new THREE.BufferAttribute(st, 4))
  const heads = new THREE.Points(headG, new THREE.ShaderMaterial({
    uniforms: W, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: WIND + `uniform vec3 LP[8], lc, haze, moonDir; uniform float LI[8]; uniform vec2 res; attribute vec4 cl; varying vec3 vC; varying float vS;
      void main(){ vec2 b = bendAt(cl.xy, cl.z); vec3 p = vec3(cl.x + b.x, cl.z - dot(b, b) / (cl.z * 1.5), cl.y + b.y);
        vec4 mv = viewMatrix * vec4(p, 1.); vec3 vd = normalize(p - cameraPosition);
        vec3 c = haze * (.025 + .4 * pow(max(dot(vd, moonDir), 0.), 4.));
        for (int i = 0; i < 8; i++) { vec3 d = LP[i] - p; c += lc * LI[i] * 2500. / (2500. + dot(d, d)); }
        vC = c * (1. - .35 * min(length(b) / 8., 1.)); vS = cl.w; gl_PointSize = 3.8 * res.y / -mv.z * 1.2; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vS;
      void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = length(q); if (r > 1.) discard;
        float a = atan(q.y, q.x), rays = pow(abs(sin(a * 23. + vS * 40.)), 6.) * smoothstep(.15, .8, r), fluff = (.35 + .65 * r * r) * smoothstep(1., .7, r);
        gl_FragColor = vec4(vC * (fluff * .35 + rays * .2 * smoothstep(1., .75, r)), 1.); }`,
  }))
  heads.frustumCulled = false, scene.add(heads)

  // seeds in the air: each one leaves a clock when a gust crest passes it, rides the wind up and away, and is gone; the ring
  // burst's seeds likewise when your gust reaches their clock. All drawn as tiny pappus umbrellas
  const mkSeeds = (N, burst) => {
    const p = new Float32Array(N * 3), k = new Float32Array(N * 4)
    for (let i = 0; i < N; i++) { const c = cl[Math.floor(R(n))]; p.set([c[0], c[2], c[1]], i * 3), k.set([Math.floor(R(3)), R(0, 1.6), R(5, 13), R()], i * 4) }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)).setAttribute('k', new THREE.BufferAttribute(k, 4))
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: W, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: WIND + `uniform vec3 LP[8], lc, haze, moonDir; uniform float LI[8]; uniform vec2 res; attribute vec4 k; varying vec3 vC; varying float vR;
        void main(){ vec3 o = position; float age;
          ${burst ? 'age = wt - (ring.z + length(o.xz - ring.xy) / 320. + k.y * .6); if (ring.w < .1 || length(o.xz - ring.xy) > 2400.) age = -1.;'
                  : `float tk = (dot(o.xz, GD) - float(int(k.x)) * 2100.) / ${f(CS)}; age = mod(wt - tk - k.y, ${LOOP}.);`}
          float life = k.z, h = k.w, a = smoothstep(0., .4, age) * (1. - smoothstep(life - 2.5, life, age)) * step(0., age) * step(age, life);
          vec2 rd = ${burst ? 'normalize(o.xz - ring.xy + 1e-3)' : 'GD'};
          float run = 140. * age + 260. * (1. - exp(-age * 1.1)) + 120. * hold * age;
          vec3 p = o + vec3(rd.x * run, 70. * (1. - exp(-age * 1.4)) + 9. * age * (h - .3) + 25. * sin(age * .9 + h * 30.), rd.y * run)
                     + vec3(-rd.y, 0., rd.x) * (60. * sin(age * .7 + h * 17.) + 30. * sin(age * 1.9 + h * 5.)) * (1. - exp(-age));
          vec4 mv = viewMatrix * vec4(p, 1.); vec3 vd = normalize(p - cameraPosition);
          vec3 c = haze * (.05 + 1.2 * pow(max(dot(vd, moonDir), 0.), 5.)) ;
          for (int i = 0; i < 8; i++) { vec3 d = LP[i] - p; c += lc * LI[i] * 1600. / (1600. + dot(d, d)); }
          vC = c * a; vR = h * 6.28; gl_PointSize = max(1.5, 1.7 * res.y / -mv.z * 1.2); gl_Position = projectionMatrix * mv; if (a <= 0.) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: `varying vec3 vC; varying float vR;
        void main(){ vec2 q = gl_PointCoord * 2. - 1.; q = mat2(cos(vR), -sin(vR), sin(vR), cos(vR)) * q; float r = length(q); if (r > 1.) discard;
          float a = atan(q.y, q.x), um = smoothstep(.25, 0., abs(q.y + .2 - r * r * .35)) * step(-.1, q.y + .3) * (.5 + .5 * pow(abs(sin(a * 9.)), 3.)) + smoothstep(.12, 0., abs(q.x)) * step(q.y, -.2) * .6;
          gl_FragColor = vec4(vC * max(um, .15 * (1. - r)), 1.); }`,
    }))
    m.frustumCulled = false
    return m
  }
  scene.add(mkSeeds(NP, false), mkSeeds(NR, true))

  // the foreground clock, close by the camera, every seed drawn
  const H = 27, HP = V(-7, 0, -38), bend = { value: V() }
  const hs = stem(H, bend, W); hs.position.copy(HP), scene.add(hs)
  const head = new THREE.Group(); head.add(receptacle(W), bracts(W)), scene.add(head)
  const dirs = clockDirs(230), S = seeds(dirs.length, W, { fall: 0.02, gain: 0.03 }), sq = dirs.map(d => new THREE.Quaternion().setFromUnitVectors(Yv, d))
  scene.add(S.lines, S.ach)

  // the field
  scene.add(grass(W, { n: 110000, r0: 0, r1: 450, h: [3, 11], at: V(0, 0, 30) }), grass(W, { n: 60000, r0: 450, r1: 2600, h: [5, 16], at: V(0, 0, 30) }))

  // the eight wishes: each leaves a clock on a crest, rides up the stream, fades far off; then another
  const wish = Array.from({ length: 8 }, (_, k) => ({ c: [R(-500, 300), R(-700, -120), R(20, 32)], t0: (k / 8) * LOOP, h: R() }))
  let holding = false, hold = 0, down = 0, last = 0
  addEventListener('pointerdown', () => ((holding = true), (down = performance.now()))), addEventListener('pointerup', e => {
    holding = false
    if (performance.now() - down < 250) { // a click: a ring of wind from where it hit the field
      const ray = new THREE.Raycaster(); ray.setFromCamera(pointer, camera)
      const tt = ray.ray.direction.y < -1e-3 ? -ray.ray.origin.y / ray.ray.direction.y : 1500, hit = ray.ray.at(Math.min(tt, 3000), V())
      W.ring.value.set(hit.x, hit.z, U.time.value, 1.6)
    }
  })
  const hp = V(), hq = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), sp = V(), cam = { a: 0, h: 0 }
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    hold += ((holding && performance.now() - down > 250 ? 1 : 0) - hold) * Math.min(1, dt * 2), (W.hold.value = hold)
    // camera: low in the grass, looking out over the field toward the moon
    cam.a += ((REC ? 0.12 * Math.sin(p * TAU) : pointer.active ? -pointer.x * 0.35 : 0) - cam.a) * (REC ? 1 : 0.04)
    cam.h += ((REC ? 3 * Math.sin(p * TAU * 2) : pointer.active ? -pointer.y * 10 : 0) - cam.h) * (REC ? 1 : 0.04)
    camera.position.set(Math.sin(p * TAU) * 6 + Math.sin(t * 1.7) * hold * 0.6, 29 + cam.h, 30), camera.lookAt(Math.sin(cam.a) * 400, 24 + cam.h * 0.5, 30 - Math.cos(cam.a) * 400), camera.updateMatrixWorld()
    // the hero bends by the same wind
    const bb = (bandsJ(HP.x, HP.z, t) * 0.5 + 0.08 + hold * 0.4) * H * 0.32
    bend.value.set(GD.x * bb + Math.sin(t * W0(3)) * 0.4, 0, GD.y * bb)
    stemTop(H, bend.value, hp, hq), hp.add(HP), head.position.copy(hp), head.quaternion.copy(hq)
    dirs.forEach((d, i) => {
      sp.copy(d).multiplyScalar(0.3).applyQuaternion(hq).add(hp), q1.copy(hq).multiply(sq[i])
      const qv = 0.04 + bb * 0.012
      q2.setFromEuler(e.set(Math.sin(t * 11 + i) * qv, 0, Math.cos(t * 13 + i * 1.7) * qv)), q1.multiply(q2)
      S.set(i, sp, q1, 1, 1, 1)
    })
    S.commit()
    wish.forEach((w, k) => {
      const age = (((t - w.t0) % LOOP) + LOOP) % LOOP, life = 20, a = sm(0, 1.5, age) * (1 - sm(life - 3, life, age))
      const run = 70 * age + 200 * (1 - Math.exp(-age)), [x, z, hh] = w.c
      LP[k].set(x + GD.x * run - GD.y * 80 * Math.sin(age * 0.4 + k), hh + 90 * (1 - Math.exp(-age * 0.3)) + 20 * Math.sin(age * 0.8 + k * 2), z + GD.y * run + GD.x * 80 * Math.sin(age * 0.4 + k))
      LI[k] = a, lights[k].position.copy(LP[k]), (lights[k].intensity = a * 2600), glows[k].position.copy(LP[k]), glows[k].scale.setScalar(Math.max(0.001, a * (0.6 + LP[k].distanceTo(camera.position) / 400)))
    })
  }
}, { loop: LOOP, eye: [0, 30, 30], fog: 0.00035, bloom: 0.8, drift: 0, parallax: 0 })
const W0 = k => (TAU / LOOP) * k
