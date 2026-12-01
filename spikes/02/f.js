import { go, THREE, C, R, TAU } from '../../lib/stage.js'
import { V, GROUND, night, ground, lantern, flicker, Rope, hang, links, iron, snow, lightColor, vn } from './kit.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// f · procession: two lanterns carried along a path through a snowbound fir forest, by walkers you never see: only the
// lanterns, swinging from their hands on short chains (pendulums on a moving, bobbing pivot), and the footprints pressing
// into the snow beneath them. The camera walks behind. The forest, the path, the prints and the falling snow all move past
// at walking pace: one loop is forty steps, and the world (tiled to that length) comes round exactly. The nearest trees
// catch the light and throw their shadows across the path, then fall back into the dark.
const LOOP = 24, SPEED = 1.1, D = LOOP * SPEED, STEP = D / 40, NC = 4, LINK = 0.12, WALK = [-0.42, 0.48]
const f = x => x.toFixed(4)
const HEIGHT = `
  uniform float scroll;
  float base(vec2 p){
    float a = 6.2831853 * (p.y - scroll) / ${f(D)}; vec2 cz = vec2(cos(a), sin(a)) * ${f((D / TAU) * 0.18)};
    return snoise(vec3(p.x * .18, cz)) * .3 + snoise(vec3(p.x * .6, cz * 3.3)) * .06;
  }
  float prints(vec2 p){                                          // footprints behind each walker, alternating feet
    float zz = p.y - scroll, h = 0.;
    for (int w = 0; w < 2; w++) {
      float wx = w == 0 ? ${f(WALK[0])} : ${f(WALK[1])}, s = zz / ${f(STEP)} + float(w) * .5, n = floor(s), side = mod(n, 2.) * 2. - 1.;
      vec2 d = vec2((p.x - wx - side * .12) / .065, (fract(s) - .5) * ${f(STEP)} / .14);
      h += smoothstep(1., .55, length(d));
    }
    return h * smoothstep(.1, .6, p.y);
  }
  float gh(vec2 p){ return ${f(GROUND)} + base(p) - .12 * exp(-p.x * p.x / .6) - .05 * prints(p); }`

go('procession', ({ scene, camera, renderer }) => {
  const lc = lightColor(), scroll = { value: 0 }
  night(scene, renderer, { moon: 0.5, at: [-4, 9, -8] }), ground(scene, { height: HEIGHT, uniforms: { scroll }, size: 60, segs: 300 })

  // a fir: drooping tiers with ragged, snow-laden rims, on a trunk; vertex-coloured (needles dark, snow pale)
  const firGeo = (() => {
    const parts = [], dark = new THREE.Color(0x14231b), snowC = new THREE.Color(C.ink).multiplyScalar(0.75)
    const colour = (g, f) => { const p = g.attributes.position, n = g.attributes.normal, c = []; for (let i = 0; i < p.count; i++) { const k = f(p.getX(i), p.getY(i), p.getZ(i), n.getY(i)); c.push(...dark.clone().lerp(snowC, k).toArray()) } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g }
    for (let t = 0; t < 9; t++) {
      const y = 0.5 + t * 0.42, r = 1.3 * (1 - t / 9) ** 0.9 + 0.12, g = new THREE.ConeGeometry(r, 0.75, 16, 2, true).translate(0, y + 0.375, 0), p = g.attributes.position
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), rr = Math.hypot(x, z) / r, a = Math.atan2(z, x), j = 1 + 0.16 * vn(Math.cos(a) * 3 + t, Math.sin(a) * 3, t); p.setXYZ(i, x * j, p.getY(i) - 0.18 * rr * rr * (1 + 0.5 * vn(a * 2, t)), z * j) }
      g.computeVertexNormals(), parts.push(colour(g.deleteAttribute('uv'), (x, y, z, ny) => Math.min(1, Math.max(0, (ny - 0.35) * 2.2 + 0.25 * vn(x * 4, y * 4, z * 4)))))
    }
    parts.push(colour(new THREE.CylinderGeometry(0.07, 0.12, 1.2, 8).translate(0, 0.4, 0).deleteAttribute('uv'), () => 0.05))
    return mergeGeometries(parts)
  })()
  const firMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
  const trees = []
  for (let i = 0; i < 420; i++) {
    let x = R(-22, 22)
    if (Math.abs(x) < 1.7) x = Math.sign(x || 1) * R(1.7, 4)
    trees.push({ x, z0: R(D), s: R(0.7, 1.4), a: R(TAU) })
  }
  const near = trees.filter(t => Math.abs(t.x) < 7), far = trees.filter(t => Math.abs(t.x) >= 7)
  const forest = [near, far].map((list, k) => { const im = new THREE.InstancedMesh(firGeo, firMat, list.length); im.castShadow = !k, (im.receiveShadow = true), (im.frustumCulled = false), scene.add(im); return { im, list } })
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Yax = V(0, 1, 0)
  const placeTrees = sc => forest.forEach(({ im, list }) => { list.forEach((t, i) => im.setMatrixAt(i, m4.compose(V(t.x, GROUND - 0.15 + 0.3 * vn(t.x * 0.2, t.z0 * 0.2), ((t.z0 + sc) % D) - D * 0.85), q.setFromAxisAngle(Yax, t.a), V(t.s, t.s, t.s)))), (im.instanceMatrix.needsUpdate = true) })

  // the lanterns, carried: each chain's top is a hand, walking (bobbing with each step, swinging fore and aft)
  const lan = WALK.map(() => lantern(scene, lc, { intensity: 1.6 }))
  const hand = (w, p, out) => { const s = p * 40 + w * 0.5; return out.set(WALK[w] + 0.08, 0.95 + 0.035 * Math.abs(Math.sin(Math.PI * s)), 0.1 * Math.sin(Math.PI * s)) }
  const ropes = WALK.map((_, w) => { const h = hand(w, 0, V()); return new Rope(Array.from({ length: NC }, (_, i) => h.clone().add(V(0, -i * LINK, 0))), LINK, Array.from({ length: NC }, (_, i) => (i ? (i === NC - 1 ? 0.25 : 1) : 0))) })
  const place = links(scene, ropes, iron())
  const LP = [V(), V()], sn = snow(renderer, scene, { n: 320, lights: LP, lc, height: HEIGHT, uniforms: { scroll }, box: [-9, 9, -20, 6] })

  let last = 0, simT = 0
  const advance = (p, dt) => {
    const n = Math.max(1, Math.round(dt * 240))
    for (let s = 0; s < n; s++) {
      const ps = p + (s / n) * (dt / LOOP)
      ropes.forEach((r, w) => { hand(w, ps, r.p[0]), r.step(dt / n, (i, a) => a.add(V(0, 0, i === NC - 1 ? 0.25 : 0.05))) }) // the air they walk into
      for (let it = 0; it < 10; it++) ropes.forEach(r => r.solve())
    }
    simT += dt, sn.step(dt, simT, 0.15, 0.1, V(0, 0, SPEED))
  }
  for (let i = 0; i < 300; i++) advance(((i - 300) / 60 / LOOP + 1) % 1, 1 / 60)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    scroll.value = p * D, placeTrees(p * D)
    if (dt > 0) advance(p, dt)
    lan.forEach((L, i) => { hang(L, ropes[i]), flicker(L, p, i * 1.7), L.light.getWorldPosition(LP[i]) })
    place()
    // the camera walks a few steps behind, bobbing a little with its own stride
    const s = p * 40
    camera.position.set(0.7 + Math.sin(p * TAU * 2) * 0.15, 2.1 + 0.03 * Math.abs(Math.sin(Math.PI * s)), 6), camera.lookAt(0.1, 0.2, -4)
  }
}, { loop: LOOP, eye: [0, 1.6, 4.4], fog: 0.07, bloom: 0.6, blend: 2, drift: 0, parallax: 0 })
