import { go, THREE, C, U, R, TAU, pointer, REC } from '../../lib/stage.js'
import { V, sm, Yv, lightColor, world, clockDirs, seeds, stem, stemTop, bracts, receptacle, rosette, grass, ground, sky, treeline, clocks, curlField, drift, trail } from './kit.js'

// wish: a dandelion clock in a frozen field, close enough to count its four hundred seeds; six more stand behind it, and the
// whole field is shedding: thousands of seeds drift past on the night air, some right by your eye. Hold the mouse down and
// blow (toward the cursor): any clock your breath reaches lets go of every seed whose drag beats how hard it's held, the side
// facing you first, and they ride the eddies (a real swirling wind, not a breeze in straight lines), sink, and settle in the
// frost. Double-click: a gust over the whole field. Eight of the hero's seeds glow (the eight lights); blown off they rise with
// trails, and clicking one makes the wish: it flares and goes up to the stars. The loop is a time-lapse: breath, gust, the
// seeds away, and the clocks growing back.
const LOOP = 24, W0 = TAU / LOOP, VT = 12 // sink speed (cm/s; really ~30, the night air is kinder)
go('wish', ({ scene, camera, renderer }) => {
  camera.near = 0.1, (camera.far = 9000), camera.updateProjectionMatrix()
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.05)), (scene.environmentIntensity = 0.02)
  const lc = lightColor(), MOON = V(0.22, 0.2, -1).normalize(), LP = Array.from({ length: 8 }, () => V(0, -999, 0)), LI = new Array(8).fill(0)
  const W = world({ LP, LI, moonDir: MOON, lc })
  scene.add(sky(W), treeline(5000, [60, 300]), ground(W))
  const moon = new THREE.DirectionalLight(C.haze, 0.35); moon.position.copy(MOON).multiplyScalar(500), scene.add(moon)
  const lights = LP.map(() => { const l = new THREE.PointLight(lc, 0, 400, 2); scene.add(l); return l })
  const glows = LP.map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(3) })); scene.add(m); return m })
  const trails = LP.map(() => { const T = trail(lc.clone().multiplyScalar(0.6)); scene.add(T.line); return T })

  // ---- the air: a swirling, loop-periodic breeze; your breath (a widening jet from the camera); a field-wide gust
  const curl = curlField(LOOP, 8, 18)
  const amb = (p, t, o) => curl(p, t, o.set(22 + 8 * Math.sin(t * W0 * 3 + 1), 0, 4 * Math.sin(t * W0 * 2)))
  const bO = V(), bD = V(0, 0, -1), tmp = V(), tmp2 = V()
  let bAmt = 0, gAmt = 0
  const windAt = (p, t, o) => {
    amb(p, t, o)
    if (gAmt > 0.01) o.add(tmp2.set(260, 30 + 25 * Math.sin(p.x * 0.05 + t * 3), 30 * Math.sin(p.z * 0.04 + t * 2)).multiplyScalar(gAmt))
    if (bAmt < 0.01) return o
    const d = tmp.subVectors(p, bO), al = d.dot(bD)
    if (al <= 0) return o
    const r2 = d.lengthSq() - al * al, sg = 1.6 + al * 0.2
    return o.addScaledVector(bD, bAmt * 380 * (4.6 / sg) * Math.exp(-r2 / (sg * sg)))
  }

  // ---- a clock: stem, head, seeds on their slots, and each seed's flight once it lets go
  const clocksA = []
  const makeClock = ({ base, H, n, nf = 72, gain = 0.07, fall = 8, hero = false }) => {
    const bend = { value: V() }, s = stem(H, bend, W); s.position.copy(base), scene.add(s)
    const ro = rosette(W, 7); ro.position.copy(base), ro.scale.setScalar(R(0.7, 1)), (ro.rotation.y = R(TAU)), scene.add(ro)
    const head = new THREE.Group(); head.add(receptacle(W), bracts(W)), scene.add(head)
    const dirs = clockDirs(n), N = dirs.length, S = seeds(N * 2, W, { nf, fall, gain })
    scene.add(S.lines, S.ach)
    const slot = dirs.map(d => ({ d, q: new THREE.Quaternion().setFromUnitVectors(Yv, d), thr: R(60, 190) * (1 + 0.5 * Math.max(0, -d.y)), gone: -1, grow: 1, lit: false, h: R() }))
    const fly = dirs.map(() => ({ on: false, p: V(), v: V(), q: new THREE.Quaternion(), age: 0, life: 12, spin: R(-2, 2), land: -1, a: 1, wish: -1, e: R(TAU) }))
    const C0 = { base, H, bend, head, dirs, N, S, slot, fly, b: { x: V(), v: V() }, full: 1, hp: V(), hq: new THREE.Quaternion(), hero }
    clocksA.push(C0)
    return C0
  }
  const hero = makeClock({ base: V(), H: 24, n: 440, hero: true })
  ;[[-16, -28, 20], [21, -46, 27], [-38, -75, 22], [44, -95, 30], [6, -135, 26], [-66, -150, 24]].forEach(([x, z, H]) => makeClock({ base: V(x, 0, z), H, n: 230, nf: 40, gain: 0.09, fall: 6 }))
  const lit = Array.from({ length: 8 }, (_, k) => { let best = 0, bd = 9; const a = (k / 8) * TAU + 0.4, want = V(Math.cos(a) * 0.62, Math.sin(a) * 0.62 + 0.05, 0.75).normalize(); hero.dirs.forEach((d, i) => { const e = d.distanceTo(want); if (e < bd) (bd = e), (best = i) }); return best })
  lit.forEach(i => (hero.slot[i].lit = true))

  // ---- the rest of the field: grass, far clocks, and the drifting seeds (thousands)
  const keep = (x, z) => clocksA.every(c => Math.hypot(x - c.base.x, z - c.base.z) > 2.5) && !(Math.abs(x) < 3 && z > -3 && z < 30)
  scene.add(grass(W, { n: 30000, r0: 0, r1: 260, h: [4, 15], keep }), grass(W, { n: 22000, r0: 260, r1: 1400, h: [6, 20] }))
  const far = []
  for (let i = 0; i < 160; i++) { const r = R(160, 1100), a = R(-2.7, -0.45); far.push([Math.cos(a) * r + R(-60, 60), R(14, 30), Math.sin(a) * r, R(0.8, 1.3)]) }
  scene.add(...clocks(W, far, { size: 3.8 }))
  const D = drift(W, { n: 9000, box: [900, 200, 1300], ctr: V(0, 0, -280), size: 1.7 })
  scene.add(D.pts)

  // ---- per clock, per frame
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), sp = V(), up = V(), w = V()
  const stemStep = (Ck, dt, t) => {
    windAt(sp.set(Ck.base.x + Ck.b.x.x, Ck.H, Ck.base.z + Ck.b.x.z), t, w)
    const s = w.length(), F = w.clone().setY(0).multiplyScalar(0.002 * Math.sqrt(s) * (0.25 + 0.75 * Ck.full))
    Ck.b.v.addScaledVector(F.sub(Ck.b.x.clone().multiplyScalar(5)), dt * 9).multiplyScalar(Math.exp(-dt * 2.6)), Ck.b.x.addScaledVector(Ck.b.v, dt)
    Ck.b.x.y = 0, Ck.b.x.clampLength(0, 4.5)
  }
  for (let i = 0; i < 600; i++) clocksA.forEach(Ck => stemStep(Ck, 1 / 60, i / 60))
  const tgOf = (Ck, s, i) => (Ck.hero ? (s.lit ? 19.5 + (lit.indexOf(i) / 8) * 2.5 : 13.5 + s.h * 6.5) : 14 + s.h * 6.5)
  const updateClock = (Ck, dt, t, lt) => {
    for (let n = 0; n < 2; n++) stemStep(Ck, dt / 2, t)
    Ck.bend.value.copy(Ck.b.x)
    stemTop(Ck.H, Ck.b.x, Ck.hp, Ck.hq), Ck.hp.add(Ck.base), Ck.head.position.copy(Ck.hp), Ck.head.quaternion.copy(Ck.hq)
    const { hp, hq, S, N } = Ck
    let on = 0
    Ck.slot.forEach((s, i) => {
      if (REC) {
        if (s.gone >= 0) s.grow = sm(tgOf(Ck, s, i), tgOf(Ck, s, i) + 2.2, lt)
        if (lt < 0.5) (s.gone = -1), (s.grow = 1)
      } else if (s.gone >= 0) s.grow = sm(s.gone + 10 + s.h * 4, s.gone + 12.5 + s.h * 4, t)
      if (s.gone >= 0 && s.grow >= 1) s.gone = -1
      sp.copy(s.d).multiplyScalar(0.3).applyQuaternion(hq).add(hp), q1.copy(hq).multiply(s.q)
      windAt(sp, t, w)
      const ws = w.length(), qv = Math.min(ws / 200, 1) * 0.12
      q2.setFromEuler(e.set(Math.sin(t * 11 + i) * qv, 0, Math.cos(t * 13 + i * 1.7) * qv)), q1.multiply(q2)
      if (s.gone < 0) {
        on++
        const face = 0.35 + 0.65 * Math.max(0, -up.copy(s.d).applyQuaternion(hq).dot(tmp2.copy(w).normalize()))
        if (ws * face > s.thr && (bAmt > 0.05 || gAmt > 0.05)) {
          const F = Ck.fly[i]; s.gone = t, (s.grow = 0)
          F.on = true, F.p.copy(sp).addScaledVector(V(0, 0.9, 0).applyQuaternion(q1), 1), F.v.copy(w).multiplyScalar(0.5).add(V(R(-30, 30), R(-10, 35), R(-30, 30))), F.q.copy(q1), (F.age = 0), (F.land = -1), (F.a = 1), (F.wish = -1)
          F.life = REC ? Math.min(R(9, 15), (s.lit ? 19 : 22.5) - lt) : s.lit ? 18 : R(14, 24)
        }
      }
      const g = s.gone < 0 ? 1 : s.grow
      S.set(i, sp, q1, s.gone < 0 ? 1 : sm(0.45, 1, g) * 0.97 + 0.03, s.gone < 0 || s.grow > 0 ? sm(0.05, 0.7, g) : 0, 0.25 + 0.75 * sm(0, 0.8, g), 0)
    })
    Ck.full = on / N
    // flights: carried by the eddies, each with its own sway; sinking (the wishes rise); landing in the frost
    Ck.fly.forEach((F, i) => {
      const j = N + i
      if (!F.on) return S.set(j, sp.set(0, -999, 0), q1.identity(), 1, 0, 1)
      F.age += dt
      if (F.land < 0) {
        windAt(F.p, t, w)
        if (Ck.slot[i].lit) { w.multiplyScalar(0.22), (w.y += 3.5 + 3 * Math.sin(F.age * 0.7 + i)), (w.x += 9 * Math.sin(F.age * 0.45 + i * 2)), (w.z += 7 * Math.cos(F.age * 0.38 + i)); if (F.wish >= 0) w.set(Math.sin(F.age * 3) * 20, 160, 0) }
        else w.y -= VT
        F.v.lerp(w, 1 - Math.exp(-dt / 0.12)), F.p.addScaledVector(F.v, dt)
        const gh = 3 + 6 * (0.5 + 0.5 * Math.sin(F.p.x * 0.7) * Math.sin(F.p.z * 0.9))
        if (F.p.y < gh) (F.p.y = gh), (F.land = F.age)
        const wb = 0.16 * Math.sin(F.age * 2.6 + F.e), wc = 0.16 * Math.cos(F.age * 2.1 + F.e * 1.3) // a pendulum's sway under the pappus
        q2.setFromUnitVectors(Yv, up.set(wb - F.v.x * 0.002, 1, wc - F.v.z * 0.002).normalize()), q1.setFromAxisAngle(Yv, F.spin * F.age), F.q.slerp(q2.multiply(q1), 1 - Math.exp(-dt * 3))
      }
      F.a = (1 - sm(F.life - 2.5, F.life, F.age)) * (Ck.slot[i].lit ? 1 - sm(F.wish >= 0 ? 300 : 140, F.wish >= 0 ? 900 : 420, F.p.y) : 1)
      if (F.a <= 0.002 || (REC && lt < 0.5)) (F.on = false), (F.a = 0)
      S.set(j, F.p, F.q, sm(0, 1.2, F.age) * 0.15 + 1, F.a, 1, 0)
    })
    S.commit()
  }

  // ---- input: hold to blow, double-click for a gust, click a flying wish to make it
  let holding = false, last = 0, downAt = 0, gustT = -99
  addEventListener('pointerdown', () => ((holding = true), (downAt = performance.now())))
  addEventListener('pointerup', ev => {
    holding = false
    if (performance.now() - downAt > 250) return
    const sx = (ev.clientX / innerWidth) * 2 - 1, sy = 1 - (ev.clientY / innerHeight) * 2
    lit.forEach((s, k) => { const F = hero.fly[s]; if (!F.on || F.wish >= 0) return; const pr = LP[k].clone().project(camera); if (Math.hypot((pr.x - sx) * camera.aspect, pr.y - sy) < 0.06) (F.wish = F.age), (F.life = F.age + 9) })
  })
  addEventListener('dblclick', () => (gustT = U.time.value))
  const ray = new THREE.Raycaster(), cam = { a: 0.3, h: 0 }, look = V(0, 24, 0)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    const lt = REC ? p * LOOP : t
    cam.a += ((REC ? 0.3 + 0.22 * Math.sin(p * TAU) : 0.3 + (pointer.active ? pointer.x * 0.55 : 0)) - cam.a) * (REC ? 1 : 0.04)
    cam.h += ((REC ? 0.8 * Math.sin(p * TAU * 2) : pointer.active ? -pointer.y * 5 : 0) - cam.h) * (REC ? 1 : 0.04)
    const cr = 14.5 * Math.max(1, 1 / camera.aspect)
    look.lerp(V(hero.b.x.x * 0.5, 23.7, hero.b.x.z * 0.5), REC ? 1 : 0.1)
    camera.position.set(Math.sin(cam.a) * cr, 22.4 + cam.h, Math.cos(cam.a) * cr), camera.lookAt(look), camera.updateMatrixWorld()
    // breath and gust
    bAmt += ((REC ? sm(3.5, 4.1, lt) * (1 - sm(5.6, 6.3, lt)) : holding && performance.now() - downAt > 120 ? 1 : 0) - bAmt) * Math.min(1, dt * 7)
    gAmt = REC ? sm(9, 9.8, lt) * (1 - sm(10.6, 12, lt)) : sm(0, 0.5, t - gustT) * (1 - sm(1.6, 3, t - gustT))
    bO.copy(camera.position)
    if (REC) bD.subVectors(V(Math.sin(lt * 2.2) * 1.2, 24.4, 0), bO).normalize()
    else ray.setFromCamera(pointer.active ? pointer : new THREE.Vector2(), camera), bD.copy(ray.ray.direction)
    // the drifting seeds: a gust hurries them downwind (recorded, they come back to rest, so the loop closes)
    D.u.wo.value = REC ? 320 * sm(9, 11.5, lt) * (1 - sm(12, 23.5, lt)) : D.u.wo.value + dt * 320 * gAmt + dt * 60 * bAmt
    clocksA.forEach(Ck => updateClock(Ck, dt, t, lt))
    // the eight lights: the hero's lit seeds, wherever they are; trails while they fly
    lit.forEach((s, k) => {
      const F = hero.fly[s], sl = hero.slot[s], flying = F.on && F.a > 0.02
      let I
      if (flying) LP[k].copy(F.p).addScaledVector(V(0, 1.3, 0).applyQuaternion(F.q), 1), (I = F.a * (F.wish >= 0 ? 1 + 3 * Math.exp(-(F.age - F.wish) * 1.5) : 1))
      else { sp.copy(sl.d).multiplyScalar(0.3).applyQuaternion(hero.hq).add(hero.hp), q1.copy(hero.hq).multiply(sl.q), LP[k].copy(sp).addScaledVector(V(0, 0.3 + sl.grow, 0).applyQuaternion(q1), 1), (I = sl.gone < 0 ? 1 : sm(0.3, 1, sl.grow)) }
      LI[k] = I * (0.85 + 0.15 * Math.sin(t * 3.1 + k * 1.3))
      lights[k].position.copy(LP[k]), (lights[k].intensity = LI[k] * 1.5), glows[k].position.copy(LP[k]), glows[k].scale.setScalar(Math.max(0.001, I * Math.max(1, LP[k].distanceTo(camera.position) / 16)))
      if (!flying) trails[k].reset()
      trails[k].push(LP[k], flying ? Math.min(1, F.age) * F.a : 0)
    })
  }
}, { loop: LOOP, eye: [0, 22, 14], fog: 0.0012, bloom: 0.8, drift: 0, parallax: 0, poster: 0.32 })
