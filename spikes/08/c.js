import { go, THREE, C, U, R, TAU, pointer, REC } from '../../lib/stage.js'
import { V, f, sm, Yv, lightColor, world, clockDirs, seeds, stem, stemTop, receptacle, rosette, grass, ground, sky, treeline, drift } from './kit.js'

// eight clocks: a ring of eight dandelions, each a turn further on through the same life, like a zoetrope. A bud rises on its
// stem, opens into a flower of ~150 strap florets, closes again, and opens a second time as a clock: the seeds push up out of
// the bud folded like a brush, then spread into the sphere, the bracts folding right back. The wind takes the seeds one by
// one, the stem tires and sinks, and a new bud comes up. Each plant's heart glows (the eight lights), brightest in flower.
// Hold the mouse down: time runs four times faster; hold and drag sideways to scrub it back and forth (the seeds fly back
// onto their clocks). Click a plant: blow it (a clock lets all its seeds go). Double-click: a gust round the ring. Move: look round.
const LOOP = 24, NP = 8, RING = 19, H = 22, NFL = 150, NBR = 14
go('eight clocks', ({ scene, camera, renderer }) => {
  camera.near = 0.2, (camera.far = 9000), camera.updateProjectionMatrix(), (renderer.toneMappingExposure = 1.7)
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.05)), (scene.environmentIntensity = 0.02)
  const lc = lightColor(), MOON = V(0.3, 0.22, -1).normalize(), LP = Array.from({ length: 8 }, () => V(0, -999, 0)), LI = new Array(8).fill(0)
  const W = world({ LP, LI, moonDir: MOON, lc })
  scene.add(sky(W), treeline(5000, [60, 300]), ground(W))
  const moon = new THREE.DirectionalLight(C.haze, 0.35); moon.position.copy(MOON).multiplyScalar(500), scene.add(moon)
  const lights = LP.map(() => { const l = new THREE.PointLight(lc, 0, 300, 2); scene.add(l); return l })
  const glows = LP.map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(3) })); scene.add(m); return m })

  // the plants
  const HP = Array.from({ length: NP }, () => V()), HQ = Array.from({ length: NP }, () => new THREE.Vector4(0, 0, 0, 1)), OPF = new Array(NP).fill(0), OPB = new Array(NP).fill(0), SC = new Array(NP).fill(1)
  const plants = Array.from({ length: NP }, (_, k) => {
    const a = (k / NP) * TAU, base = V(Math.cos(a) * RING, 0, Math.sin(a) * RING), bend = { value: V() }
    const s = stem(H, bend, W); s.position.copy(base), scene.add(s)
    const ro = rosette(W, 6); ro.position.copy(base), ro.scale.setScalar(0.8), scene.add(ro)
    const rec = receptacle(W); scene.add(rec)
    const dirs = clockDirs(240)
    return { k, base, bend, stem: s, rec, dirs, qs: dirs.map(d => new THREE.Quaternion().setFromUnitVectors(Yv, d)), hd: dirs.map(() => R()), h: R() }
  })
  // florets and bracts: straps, instanced over all eight plants, posed in the shader from each plant's head and openness
  const strapMat = (bract, color) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide, emissive: bract ? 0x000000 : lc.clone().multiplyScalar(0.0) })
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { hp: { value: HP }, hq: { value: HQ }, op: { value: bract ? OPB : OPF }, sc: { value: SC }, LP: W.LP, LI: W.LI, lc: W.lc })
      const head = (bract ? '#define BRACT\n' : '') + `
        vec4 qmul(vec4 a, vec4 b){ return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
        vec3 qrot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
        uniform vec3 hp[${NP}]; uniform vec4 hq[${NP}]; uniform float op[${NP}], sc[${NP}];
        attribute vec4 fl; varying float vFl; varying vec3 vWp;
        vec3 strap(vec3 p, out vec3 n){
          int k = int(fl.x + .5); float o = op[k];
          ${bract ? 'float th = mix(.1 + fl.w * .1, 2.5 - fl.w * .35, o), L = .9 + fl.w * .5; vec3 base = vec3(0., -.12, .27);'
                  : 'float th = mix(.04 + fl.z * .1, .5 + fl.z * 1.1 + fl.w * .15, o), L = mix(.5, 1.15, fl.z) * (.85 + .3 * fl.w); vec3 base = vec3(0., .06 + .12 * (1. - fl.z), .04 + .24 * fl.z);'}
          vec3 q = vec3(p.x, p.y * L, 0.);
          q.z -= p.y * p.y * L * .25 * o;                                 // each strap curls a little outward along its length
          float ct = cos(th), st = sin(th);
          q = vec3(q.x, q.y * ct - q.z * st, q.y * st + q.z * ct);        // tilt out from upright toward +z (outward)
          n = vec3(0., -st, ct);
          vec4 az = vec4(0., sin(fl.y * .5), 0., cos(fl.y * .5));        // then around the head to its azimuth
          q = qrot(az, q + base), n = qrot(az, n);
          return hp[k] + qrot(hq[k], q * sc[k]);
        }`
      s.vertexShader = head + "\n" + s.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 sn; vec3 sp = strap(position, sn); vec3 objectNormal = qrot(hq[int(fl.x + .5)], sn);')
        .replace('#include <begin_vertex>', 'vec3 transformed = sp; vFl = position.y; vWp = sp;')
      s.fragmentShader = `varying float vFl; varying vec3 vWp; uniform vec3 LP[8], lc; uniform float LI[8];\n` + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${bract ? '' : 'for (int i = 0; i < 8; i++) { vec3 d = LP[i] - vWp; totalEmissiveRadiance += lc * LI[i] * .18 * (1. - vFl * .6) / (1. + dot(d, d) * 3.); }  // the heart shines through the florets'}
        diffuseColor.rgb *= ${bract ? '1.' : '.8 + .4 * vFl'};`)
    }
    m.customProgramCacheKey = () => (bract ? "bract" : "floret") // one closure source for both: without a key they'd share a program
    return m
  }
  const strapG = (n, bract) => {
    const g0 = new THREE.PlaneGeometry(bract ? 0.12 : 0.11, 1, bract ? 1 : 4, 6).translate(0, 0.5, 0), p = g0.attributes.position
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i); p.setX(i, x * (bract ? 1 - y * 0.85 : 1)); if (!bract && y > 0.99) p.setY(i, 1 - (Math.round((x / 0.11 + 0.5) * 4) % 2) * 0.05) } // five teeth at a floret's tip
    const g = new THREE.InstancedBufferGeometry().copy(g0), fl = new Float32Array(NP * n * 4), ga = Math.PI * (3 - Math.sqrt(5))
    for (let k = 0; k < NP; k++) for (let i = 0; i < n; i++) fl.set([k, bract ? (i / n) * TAU + R(-0.1, 0.1) : i * ga, bract ? 1 : Math.sqrt((i + 1) / n), R()], (k * n + i) * 4)
    g.setAttribute('fl', new THREE.InstancedBufferAttribute(fl, 4)), (g.instanceCount = NP * n)
    return g
  }
  const florets = new THREE.Mesh(strapG(NFL, false), strapMat(false, new THREE.Color(C.ink).lerp(new THREE.Color(C.accent), 0.25).multiplyScalar(0.5)))
  const brs = new THREE.Mesh(strapG(NBR, true), strapMat(true, new THREE.Color(C.haze).lerp(new THREE.Color(0x203020), 0.6).multiplyScalar(0.25)))
  florets.frustumCulled = brs.frustumCulled = false, scene.add(florets, brs)
  // the seeds: every plant's slots, then every plant's flights
  const NS = plants.reduce((a, P) => a + P.dirs.length, 0), S = seeds(NS * 2, W, { nf: 44, fall: 6, gain: 0.12 })
  scene.add(S.lines, S.ach)

  const kp = (x, z) => plants.every(P => Math.hypot(x - P.base.x, z - P.base.z) > 3)
  scene.add(grass(W, { n: 34000, r0: 0, r1: 75, h: [0.8, 2.6], keep: kp }), grass(W, { n: 26000, r0: 75, r1: 150, h: [1.5, 4.5] }), grass(W, { n: 50000, r0: 150, r1: 1800, h: [5, 16] }))

  // a plant's life, s = 0..1 → its pose
  let tt = 0, last = 0, holding = false, rate = 1, downAt = 0, downX = 0, lastX = 0, scrub = 0, gustT = -99
  // hold: time runs fast; hold and drag sideways: scrub time back and forth; click a plant: blow it; double-click: a gust
  addEventListener('pointerdown', ev => ((holding = true), (downAt = performance.now()), (downX = lastX = ev.clientX)))
  addEventListener('pointermove', ev => { if (holding && Math.abs(ev.clientX - downX) > 12) (scrub += ((ev.clientX - lastX) / innerWidth) * LOOP * 0.6), (downX = -1e9); lastX = ev.clientX })
  addEventListener('pointerup', ev => {
    holding = false
    if (performance.now() - downAt > 250 || downX === -1e9) return
    const sx = (ev.clientX / innerWidth) * 2 - 1, sy = 1 - (ev.clientY / innerHeight) * 2
    let best = -1, bd = 0.15
    plants.forEach((P, k) => { const pr = HP[k].clone().project(camera), d = Math.hypot((pr.x - sx) * camera.aspect, pr.y - sy); if (d < bd) (bd = d), (best = k) })
    if (best >= 0) plants[best].blowAt = tt
  })
  addEventListener('dblclick', () => ((gustT = tt), plants.forEach(P => (P.blowAt = tt))))
  plants.forEach(P => ((P.blowAt = -99), (P.nod = 0)))
  const hq = new THREE.Quaternion(), sp = V(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), up = V(), fp = V()
  const D = drift(W, { n: 7000, box: [700, 160, 900], ctr: V(0, 0, -150), size: 1.5 }); scene.add(D.pts)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    rate += ((holding && downX !== -1e9 && performance.now() - downAt > 250 ? 4 : 1) - rate) * Math.min(1, dt * 3)
    tt = REC ? p * LOOP : tt + dt * rate + scrub
    scrub = 0
    const ph = tt / LOOP, gust = REC ? 0 : sm(0, 0.4, tt - gustT) * (1 - sm(1.5, 3, tt - gustT))
    D.u.wo.value = REC ? 0 : D.u.wo.value + dt * 300 * gust
    // the camera sways in front of the ring, looking across it
    const ca = 0.5 * Math.sin((REC ? p : ph) * TAU) + (pointer.active && !REC ? pointer.x * 1.6 : 0), cr = 56 * Math.max(1, 1 / camera.aspect)
    camera.position.set(Math.sin(ca) * cr, 20 + (pointer.active && !REC ? -pointer.y * 10 : 2 * Math.sin(ph * TAU * 2)), Math.cos(ca) * cr), camera.lookAt(0, 16.5, 0), camera.updateMatrixWorld()
    let j0 = 0
    plants.forEach((P, k) => {
      const s = (((ph + k / NP) % 1) + 1) % 1, cyc = Math.floor(ph + k / NP)
      // your breath on it: for a clock, its seeds go now (closed form: the blow just moves their release earlier, so scrubbing back undoes it)
      const bs = (((P.blowAt / LOOP + k / NP) % 1) + 1) % 1, bc = Math.floor(P.blowAt / LOOP + k / NP), blown = bc === cyc && bs > 0.56 && bs < 0.95 && s >= bs ? bs : 9
      const nod = Math.exp(-Math.abs(tt - P.blowAt) * 1.5) * Math.sin((tt - P.blowAt) * 7) * 3 * (tt > P.blowAt ? 1 : 0)
      const grow = sm(0, 0.12, s) * (1 - sm(0.9, 0.995, s)), droop = sm(0.82, 0.97, s)
      const sway = Math.sin(tt * 1.3 + k) * 0.5 + Math.sin(tt * 2.9 + k * 2) * 0.25 + nod + gust * 4
      P.stem.scale.set(1, Math.max(grow, 0.001), 1)
      P.bend.value.set((sway + droop * 9) * Math.cos((k / NP) * TAU + 1.2), 0, (sway + droop * 9) * Math.sin((k / NP) * TAU + 1.2))
      const hpos = HP[k]
      stemTop(H, P.bend.value, hpos, hq), (hpos.y *= grow), hpos.add(P.base)
      // bud → flower → bud → clock: florets open and close, the bracts fold back for the clock
      const fo = sm(0.15, 0.24, s) * (1 - sm(0.34, 0.42, s)), bo = sm(0.45, 0.55, s)
      OPF[k] = s > 0.44 ? 0 : fo, (OPB[k] = Math.max(sm(0.14, 0.2, s) * (1 - sm(0.36, 0.42, s)) * 0.55, bo))
      SC[k] = (0.3 + 0.7 * sm(0, 0.14, s)) * (s > 0.85 ? 1 - sm(0.92, 0.99, s) : 1)
      HQ[k].set(hq.x, hq.y, hq.z, hq.w)
      P.rec.position.copy(hpos), P.rec.quaternion.copy(hq), P.rec.scale.setScalar(SC[k] * (s > 0.45 ? 1 : 0.8))
      // seeds: up out of the closed bud as a brush, open to the sphere, then one by one (or all at once if blown) away
      const brush = sm(0.45, 0.5, s), open = sm(0.5, 0.58, s), org = up.set(P.base.x, H - 0.4, P.base.z)
      P.dirs.forEach((d, i) => {
        const j = j0 + i, h = P.hd[i], sd = Math.min(0.62 + 0.22 * h, blown + 0.012 * h)
        // a flight can run on past the plant's turn (into the next bud), so its age wraps
        const age = ((((s - sd) % 1) + 1) % 1) * LOOP, off = s >= sd && s < 0.995
        const dd = sp.copy(d).lerp(V(d.x * 0.25, 1, d.z * 0.25).normalize(), 1 - open).normalize()
        q1.copy(hq).multiply(q2.setFromUnitVectors(Yv, dd))
        const qv = 0.05 + 0.05 * sm(0.58, 0.8, s)
        q1.multiply(q2.setFromEuler(e.set(Math.sin(tt * 9 + i) * qv, 0, Math.cos(tt * 11 + i * 1.7) * qv)))
        dd.multiplyScalar(0.3 * SC[k]).applyQuaternion(hq).add(hpos)
        S.set(j, dd, q1, open, off ? 0 : brush * (s < 0.45 || s > 0.995 ? 0 : 1), 0.35 + 0.65 * brush, 0)
        if (age > 11) return S.set(NS + j, fp.set(0, -999, 0), q1, 1, 0, 1)
        // flying: downwind, lifted and sinking through eddies, swaying under the pappus, fading far off
        const E = 1 - Math.exp(-age), x0 = d.x * 1.6, z0 = d.z * 1.6
        fp.set(org.x + x0 + 26 * age + 28 * E + 14 * Math.sin(age * 0.7 + h * 9) * E + 7 * Math.sin(age * 1.9 + i) * E,
               org.y + d.y * 1.6 + 12 * (1 - Math.exp(-age * 0.8)) + 3.5 * age * (h - 0.35) + 6 * Math.sin(age * 0.9 + i) * E + 4 * Math.sin(age * 2.3 + h * 20) * E,
               org.z + z0 + 18 * Math.sin(age * 0.55 + i * 0.7) * E + 8 * Math.sin(age * 1.6 + h * 13) * E)
        q2.setFromUnitVectors(Yv, sp.set(0.15 * Math.sin(age * 2.6 + i), 1, 0.15 * Math.cos(age * 2.1 + h * 9)).normalize()).multiply(q1.setFromAxisAngle(Yv, age * (1 + h)))
        S.set(NS + j, fp, q2, 1.12, sm(0, 0.3, age) * (1 - sm(8, 11, age)), 1, 0)
      })
      j0 += P.dirs.length
      // the heart: brightest in flower, glowing in the clock, out in the bud and the bare stalk
      const I = fo * 1 + 0.55 * open * (1 - sm(0.7, 0.86, Math.min(s, blown + 0.1))) + 0.12 * sm(0.05, 0.14, s) * (1 - sm(0.86, 0.95, s))
      LP[k].copy(hpos).addScaledVector(V(0, 0.25, 0).applyQuaternion(hq), SC[k]), (LI[k] = I)
      lights[k].position.copy(LP[k]), (lights[k].intensity = I * 1.8), glows[k].position.copy(LP[k]), glows[k].scale.setScalar(Math.max(0.001, I * SC[k]))
    })
    S.commit()
  }
}, { loop: LOOP, eye: [0, 24, 52], fog: 0.0012, bloom: 0.8, drift: 0, parallax: 0 })
