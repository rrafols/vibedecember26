import { go, THREE, C, TAU } from '../../lib/stage.js'
import { V, GROUND, night, ground, lantern, flicker, Rope, hang, links, rods, iron, snow, grabbing, lightColor, ribbon } from './kit.js'
import { Reflector } from 'three/addons/objects/Reflector.js'

// h · pendulums: a rope slung between two posts over a frozen pond, both lanterns hanging from it: one on a short chain,
// the other at the end of a wooden yoke that swings from the rope itself, a double pendulum, so its path never quite
// repeats. The rope couples them: energy passes from one to the other and back. The camera holds a long exposure: each
// light draws its whole path since the loop began, a figure that builds up over the loop, then fades as the loop closes
// so it can start again. The ice doubles it. Grab a lantern to throw it.
const LOOP = 16, N = 40, SPAN = 6.4, TOPY = 1.5, NC = 4, LINK = 0.12

go('pendulums', ({ scene, camera, renderer }) => {
  const lc = lightColor(), lc2 = lc.clone().lerp(new THREE.Color(C.ink), 0.4)
  night(scene, renderer, { moon: 0.7 }), ground(scene)

  // the frozen pond: a mirror, darkened, under the rope
  const ice = new Reflector(new THREE.CircleGeometry(3.6, 96), { textureWidth: 1024, textureHeight: 1024, color: 0x5a6478, clipBias: 0.003 })
  ice.rotation.x = -Math.PI / 2, (ice.position.y = GROUND + 0.28), scene.add(ice)

  // two posts, snow on their tops
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.85 }), snowM = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).multiplyScalar(0.7), roughness: 0.9 })
  for (const x of [-SPAN / 2, SPAN / 2]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, TOPY - GROUND + 0.4, 10), wood), cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.5, 1), snowM)
    post.position.set(x, (TOPY + GROUND) / 2 + 0.05, 0), cap.position.set(x, TOPY + 0.25, 0), (post.castShadow = post.receiveShadow = true), scene.add(post, cap)
  }

  // the rope (slack, so it sags), the chain from it, the yoke from it and the chain from the yoke
  const rope = new Rope(Array.from({ length: N }, (_, i) => V(-SPAN / 2 + (SPAN * i) / (N - 1), TOPY, 0)), (SPAN / (N - 1)) * 1.05, Array.from({ length: N }, (_, i) => (i === 0 || i === N - 1 ? 0 : 1)))
  const A = 13, B = 27
  const chainA = new Rope([rope.p[A], ...Array.from({ length: NC }, (_, i) => rope.p[A].clone().add(V(0.5 * (i + 1) / NC, -(i + 1) * LINK, 0.3 * (i + 1) / NC)))], LINK, [1, 1, 1, 1, 0.25], [0])
  const yoke = new Rope([rope.p[B], rope.p[B].clone().add(V(-0.45, -0.3, 0)), ...Array.from({ length: NC }, (_, i) => rope.p[B].clone().add(V(-0.45, -0.3 - (i + 1) * LINK, 0)))], [0.55, ...Array(NC).fill(LINK)], [1, 0.6, 1, 1, 1, 0.25], [0])
  const lan = [lantern(scene, lc, { intensity: 1.5 }), lantern(scene, lc2, { intensity: 1.5 })]
  const placeRope = rods(scene, rope, 0.012, new THREE.MeshStandardMaterial({ color: 0x4a3c30, roughness: 0.9 })), placeYoke = rods(scene, yoke, 0.02, wood, 1, 2)
  const placeLinks = links(scene, [chainA, yoke], iron(), (ri, i) => ri === 1 && i === 1)
  const grab = grabbing(camera, () => [chainA.end(), yoke.end()]), all = [rope, chainA, yoke]

  // the long exposure
  const NH = LOOP * 60 + 120, hist = [[], []], strokes = [lc, lc2].map(c => ribbon(scene, NH, c, { width: 0.009, fade: 0, gain: 0.8 }))
  const LP = [V(), V()], sn = snow(renderer, scene, { n: 256, lights: LP, lc })

  let last = 0, lastP = 0, simT = 0
  const advance = (p, dt) => {
    const n = Math.max(1, Math.round(dt * 300)), g = grab()
    for (let s = 0; s < n; s++) {
      const a = p * TAU, push = (r, k) => (i, acc) => { if (r === rope && i === 20) acc.add(V(Math.sin(a * 3) * 1.5, 0, Math.cos(a * 2) * 1.2)) } // a little loop-safe drive keeps them going
      all.forEach(r => r.step(dt / n, push(r), 0.9995))
      if (g.i === 0) chainA.end().lerp(g.at, 0.25)
      if (g.i === 1) yoke.end().lerp(g.at, 0.25)
      for (let it = 0; it < 16; it++) all.forEach(r => r.solve())
    }
    simT += dt, sn.step(dt, simT, 0.2, 0.05)
  }
  // start them moving: the yoke and the lantern thrown out of true
  yoke.p.slice(1).forEach((q, i) => q.add(V(0.5, 0.1, 0.4 * (i + 1) / 5)))
  for (let i = 0; i < 180; i++) advance(((i - 180) / 60 / LOOP + 1) % 1, 1 / 60)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (dt > 0) advance(p, dt)
    hang(lan[0], chainA), hang(lan[1], yoke)
    lan.forEach((L, i) => { flicker(L, p, i * 1.7), L.light.getWorldPosition(LP[i]) })
    placeRope(), placeYoke(), placeLinks()
    if (p < lastP) hist.forEach(h => (h.length = 0)) // the loop closed: a new exposure
    lastP = p
    hist.forEach((h, i) => { h.push(LP[i].clone()); if (h.length > NH) h.shift(); strokes[i].set(h.length ? h : [LP[i]], camera), (strokes[i].alpha.value = 1 - THREE.MathUtils.smoothstep(p, 0.82, 0.99)) })
  }
}, { loop: LOOP, eye: [0, 0.7, 11.5], fog: 0.03, bloom: 0.7, blend: 2, drift: 0.25, parallax: 0.3 })
