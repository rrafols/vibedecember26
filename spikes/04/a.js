import { go, THREE, C, U, R, TAU, noise, pointer } from '../../lib/stage.js'

// a · clockwork: a brass orrery run by a watch movement. A balance wheel swings on its hairspring (which breathes in and out
// as it winds and unwinds); a lever rocks with it and lets the escape wheel advance half a tooth at every tick. The escape
// wheel drives a train of gears (cut tooth by tooth, meshing as they turn, each at the ratio of its teeth), and through the
// column four arms, each turning a whole number of times per loop, carry four glass lamps around: the light swings the
// shadows of gears, spokes and arms across the table and up the wall. Hold the mouse down to wind it on faster.
const LOOP = 20, TICKS = 120, M = 0.03, BASEY = 0.2 // 120 ticks a loop: the escape wheel (15 teeth, half a tooth a tick) turns 4 times, and every gear comes round to a matching angle
const f = x => x.toFixed(4), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

// a gear's outline: z teeth of module m (pitch radius m·z/2), flanks curved toward the tip, an axle hole, spoke windows
function gearShape(z, m, { hole = 0.025, spokes = 0, saw = false } = {}) {
  const r = (m * z) / 2, ra = r + m, rf = r - 1.25 * m, p = TAU / z, s = new THREE.Shape()
  const prof = saw ? [[rf, -0.5], [rf, -0.2], [ra, 0.02], [ra * 0.985, 0.12], [rf, 0.42]]
    : [[rf, -0.5], [rf, -0.33], [r - 0.5 * m, -0.28], [r, -0.235], [r + 0.5 * m, -0.18], [ra, -0.11], [ra, 0.11], [r + 0.5 * m, 0.18], [r, 0.235], [r - 0.5 * m, 0.28], [rf, 0.33]]
  for (let k = 0; k < z; k++) for (const [rr, fr] of prof) { const a = (k + fr) * p; s[k || fr !== prof[0][1] ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr) }
  s.closePath()
  const h = new THREE.Path(); h.absarc(0, 0, hole, 0, TAU, true), s.holes.push(h)
  const ri = Math.max(hole * 2.6, 0.06), ro = rf - 1.4 * m
  if (spokes && ro - ri > 0.05) for (let k = 0; k < spokes; k++) {
    const a0 = (k / spokes) * TAU + 0.16, a1 = ((k + 1) / spokes) * TAU - 0.16, w = new THREE.Path()
    w.absarc(0, 0, ro, a0, a1, false), w.lineTo(Math.cos(a1) * ri, Math.sin(a1) * ri), w.absarc(0, 0, ri, a1, a0, true), w.closePath(), s.holes.push(w)
  }
  return s
}
const gearGeo = (z, opts, depth = 0.04) => new THREE.ExtrudeGeometry(gearShape(z, M, opts), { depth, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 1, curveSegments: 8 }).rotateX(-Math.PI / 2)

go('clockwork', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.12)), (scene.environmentIntensity = 0.18)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3)
  const brass = new THREE.MeshStandardMaterial({ color: 0x9a8a68, metalness: 1, roughness: 0.38 }), steel = new THREE.MeshStandardMaterial({ color: 0x8a96b8, metalness: 1, roughness: 0.25 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x6d5430, metalness: 1, roughness: 0.45 })
  const put = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z), (m.castShadow = m.receiveShadow = true), scene.add(m); return m }

  // the room: a table of dark wood, a plaster wall behind, both lilac in the dim
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.5 })
  wood.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'varying vec3 vWp;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float fz = vWp.z + snoise(vec3(vWp.xz * vec2(.12, .5), 2.)) * .45, ring = fract(fz * 6.5 + snoise(vec3(vWp.xz * .8, 5.)) * .15);
      float g = smoothstep(0., .12, ring) * smoothstep(1., .55, ring) * .5 + snoise(vec3(vWp.x * 1.5, vWp.z * 45., 0.)) * .12 + .5;
      diffuseColor.rgb *= .55 + .6 * g;`)
  }
  const table = put(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), wood)
  const wall = put(new THREE.PlaneGeometry(30, 12), new THREE.MeshStandardMaterial({ color: new THREE.Color(C.haze).lerp(new THREE.Color(0x777777), 0.6).multiplyScalar(0.35), roughness: 0.95 }), 0, 6, -4.2)
  table.castShadow = wall.castShadow = false

  // the base: a turned plinth, a brass plate, a ring of engraving
  const plinth = new THREE.LatheGeometry([[0, 0], [2.45, 0], [2.5, 0.04], [2.45, 0.09], [2.38, 0.1], [2.36, 0.16], [2.3, 0.18], [0, 0.18]].map(([x, y]) => new THREE.Vector2(x, y)), 128)
  put(plinth, new THREE.MeshStandardMaterial({ color: 0x241811, roughness: 0.35 }))
  put(new THREE.CylinderGeometry(2.28, 2.28, 0.02, 128), new THREE.MeshStandardMaterial({ color: 0x3a362e, metalness: 0.9, roughness: 0.55 }), 0, 0.19)
  put(new THREE.TorusGeometry(2.15, 0.008, 6, 160).rotateX(Math.PI / 2), dark, 0, 0.2)

  // the train: gears on a plane, each meshing the one before (centres at the sum of pitch radii)
  const spec = [{ z: 48, s: 4, at: [0, 0] }, { z: 24, s: 4, from: 0, ang: 200 }, { z: 36, s: 6, from: 1, ang: 120 }, { z: 15, from: 2, ang: 60, saw: true }, { z: 20, s: 4, from: 0, ang: -20 }, { z: 30, s: 5, from: 4, ang: -100 }]
  const gears = spec.map(g => ({ ...g, r: (M * g.z) / 2 }))
  gears.forEach((g, i) => {
    if (i) { const p = gears[g.from], a = (g.ang * Math.PI) / 180, d = p.r + g.r; g.x = p.x + Math.cos(a) * d, (g.y = p.y + Math.sin(a) * d), (g.alpha = a) } else (g.x = g.at[0]), (g.y = g.at[1])
    g.mesh = put(gearGeo(g.z, { spokes: g.s || 0, saw: g.saw, hole: 0.022 }), g.saw ? steel : brass, g.x, BASEY + 0.06, -g.y)
    put(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 12), steel, g.x, BASEY + 0.06, -g.y) // arbor
    put(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 16), dark, g.x, BASEY + 0.135, -g.y) // jewel setting
  })
  const E = gears[3]

  // the escapement: lever and balance wheel beside the escape wheel; the hairspring a ribbon wound in its shader
  const bx = E.x - 0.55, by = E.y + 0.05, lx = (E.x + bx) / 2, ly = (E.y + by) / 2
  const lever = put(new THREE.BoxGeometry(0.34, 0.012, 0.03), steel, lx, BASEY + 0.1, -ly)
  const balance = new THREE.Group()
  balance.position.set(bx, BASEY + 0.16, -by), scene.add(balance)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.018, 8, 64).rotateX(Math.PI / 2), brass); rim.castShadow = true, balance.add(rim)
  for (let k = 0; k < 3; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.01, 0.02), brass); s.rotation.y = (k / 3) * Math.PI, (s.castShadow = true), balance.add(s) }
  for (let k = 0; k < 12; k++) { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8), brass), a = (k / 12) * TAU; sc.position.set(Math.cos(a) * 0.28, 0, Math.sin(a) * 0.28), balance.add(sc) } // timing screws
  const NS = 300, sa = [], sd = [], si = []
  for (let i = 0; i < NS; i++) sa.push(i / (NS - 1), i / (NS - 1)), sd.push(-1, 1), i < NS - 1 && si.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  const springG = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NS * 6), 3)).setAttribute('s', new THREE.Float32BufferAttribute(sa, 1)).setAttribute('d', new THREE.Float32BufferAttribute(sd, 1)).setIndex(si)
  const SPU = { phi: { value: 0 } }
  const spring = new THREE.Mesh(springG, new THREE.ShaderMaterial({
    uniforms: SPU, side: THREE.DoubleSide,
    vertexShader: `attribute float s, d; uniform float phi; varying float vS;
      void main(){ float a = s * 6.2831853 * 9. + phi * s, r = .03 + .17 * s; vS = s; gl_Position = projectionMatrix * modelViewMatrix * vec4(cos(a) * r, d * .006, sin(a) * r, 1.); }`,
    fragmentShader: 'varying float vS; void main(){ gl_FragColor = vec4(vec3(.12, .14, .22) * (.6 + .4 * sin(vS * 300.)), 1.); }',
  }))
  spring.position.y = 0.03, balance.add(spring)

  // the column, and four arms carrying the lamps (the inner ones turning faster), with moons on the outer two
  const ARMS = [{ n: 4, L: 0.75, h: 0.62 }, { n: 3, L: 1.15, h: 0.9 }, { n: 2, L: 1.55, h: 1.18 }, { n: 1, L: 1.95, h: 1.46 }]
  put(new THREE.CylinderGeometry(0.1, 0.16, 0.25, 24), brass, 0, BASEY + 0.2)
  ARMS.forEach((a, k) => {
    const g = new THREE.Group(); g.position.y = BASEY + a.h, scene.add(g), (a.g = g)
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.09 - k * 0.018, 0.09 - k * 0.018, 0.28, 20), k % 2 ? dark : brass); tube.position.y = -0.14, (tube.castShadow = true), g.add(tube)
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, a.L + 0.35, 10).rotateZ(Math.PI / 2), brass); rod.position.x = (a.L - 0.35) / 2, (rod.castShadow = true), g.add(rod)
    const cw = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), dark); cw.position.x = -0.35, (cw.castShadow = true), g.add(cw)
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 8), brass); post.position.set(a.L, 0.08, 0), (post.castShadow = true), g.add(post)
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.03, 0.04, 16), brass); cup.position.set(a.L, 0.16, 0), (cup.castShadow = true), g.add(cup)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(1.6) })); bulb.position.set(a.L, 0.25, 0), g.add(bulb)
    const light = new THREE.PointLight(lc, 0.45, 0, 1.5); light.position.copy(bulb.position), (light.castShadow = true), light.shadow.mapSize.set(512, 512), (light.shadow.bias = -0.003), (light.shadow.camera.near = 0.09), g.add(light)
    a.moons = []
    if (k >= 2) for (let j = 0; j < k - 1; j++) {
      const mg = new THREE.Group(); mg.position.set(a.L, 0.25, 0), g.add(mg)
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.2 + j * 0.1, 6).rotateZ(Math.PI / 2), brass); arm.position.x = 0.1 + j * 0.05, mg.add(arm)
      const moon = new THREE.Mesh(new THREE.SphereGeometry(0.03 - j * 0.008, 16, 12), steel); moon.position.x = 0.2 + j * 0.1, (moon.castShadow = true), mg.add(moon)
      a.moons.push({ g: mg, n: 6 + j * 4 })
    }
  })
  put(new THREE.SphereGeometry(0.06, 16, 12), brass, 0, BASEY + 1.62), put(new THREE.ConeGeometry(0.03, 0.12, 12), brass, 0, BASEY + 1.72) // finial

  // the haze: a cool lilac fill from the side, faint
  const fill = new THREE.DirectionalLight(C.haze, 0.25); fill.position.set(-6, 4, 5), scene.add(fill)

  // time: the escapement turns time into ticks; a tick moves the escape wheel half a tooth, quickly, with a little recoil
  const tickAngle = tk => { const n = Math.floor(tk), fr = tk - n, e = THREE.MathUtils.smoothstep(fr, 0, 0.16) - 0.06 * THREE.MathUtils.smoothstep(fr, 0.16, 0.22) * (1 - THREE.MathUtils.smoothstep(fr, 0.22, 0.45)); return ((n + e) * TAU) / TICKS }
  let extra = 0, holding = false, last = 0
  addEventListener('pointerdown', () => (holding = true)), addEventListener('pointerup', () => (holding = false))
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (holding && pointer.active) extra += dt * 6 * (0.3 + Math.abs(pointer.x))
    const tk = p * TICKS + extra, thE = -tickAngle(tk) * 4
    // the train, from the escape wheel outward: each gear at minus its parent's angle times the tooth ratio, phased to mesh
    const th = []
    th[3] = thE
    const order = [[2, 3], [1, 2], [0, 1], [4, 0], [5, 4]]
    for (const [i, j] of order) {
      const gi = gears[i], gj = gears[j], a = gi.from === j ? gi.alpha : (gj.alpha ?? 0) + Math.PI
      th[i] = (-gj.z / gi.z) * th[j] + Math.PI / gi.z + a * (1 + gj.z / gi.z)
    }
    gears.forEach((g, i) => (g.mesh.rotation.y = th[i]))
    // the balance swings once for every two ticks; the lever rocks with it; the hairspring winds and unwinds
    const sw = Math.sin((tk / 2) * TAU)
    balance.rotation.y = sw * 2.4, (SPU.phi.value = sw * 2.4), (lever.rotation.y = Math.tanh(sw * 4) * 0.18 + 0.5)
    // the arms: whole turns per loop, ticking with the train
    const thArm = tickAngle(tk) * 1
    ARMS.forEach((a, k) => { a.g.rotation.y = thArm * a.n + k * 1.7; a.moons.forEach(m => (m.g.rotation.y = thArm * m.n)) })
  }
}, { loop: LOOP, eye: [0, 3.6, 7.6], fog: 0.02, bloom: 0.55, drift: 0.4, parallax: 0.3 })
