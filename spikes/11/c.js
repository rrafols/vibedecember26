import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// orrery: a brass clockwork of the solar system on a table in a dark study, a snowy night in the window behind. Its eleven
// bodies are lamps: the sun a globe of white fire on the central column, and round it on stacked sleeves and long arms
// Mercury, Venus, Earth with the Moon on its own little arm, Mars, Jupiter, ringed Saturn, Uranus, Neptune, Pluto, each
// a glass orb lit from inside in its own colour. Each keeps its own year (whole turns per loop, the inner ones fast),
// driven from the drum below through a train of gears you can see turning. Dust drifts in the sun's light.
// Hold: you turn the crank, and the years fly. Click a planet: it flares.
const LOOP = 40, Y = 0.45, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const BODIES = [   // name, orbit radius, size, colour, turns per loop, arm height
  ['mercury', 0.75, 0.055, '#c8b8a8', 13], ['venus', 1.05, 0.085, '#ffe8b0', 8], ['earth', 1.4, 0.09, '#5aa0ff', 5], ['mars', 1.78, 0.065, '#ff6a40', 3],
  ['jupiter', 2.25, 0.2, '#ffc890', 2], ['saturn', 2.72, 0.17, '#f0dca0', 1], ['uranus', 3.12, 0.12, '#90f0f0', 1], ['neptune', 3.48, 0.115, '#5070ff', 1], ['pluto', 3.8, 0.04, '#e0b0c0', 1],
]
go('orrery', ({ scene, camera }) => {
  const brass = new THREE.MeshStandardMaterial({ color: 0xc09a50, metalness: 1, roughness: 0.32 }), dark = new THREE.MeshStandardMaterial({ color: 0x6a5230, metalness: 1, roughness: 0.45 })
  const wood = new THREE.MeshStandardMaterial({ color: 0x2a1810, roughness: 0.55 })
  // ---- the study: a round table, the floor, a tall window with the snowy night in it
  const table = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 0.12, 96), wood); table.position.y = -1.66, scene.add(table)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x120c08, roughness: 0.8 })); floor.rotation.x = -Math.PI / 2, (floor.position.y = -4.5), scene.add(floor)
  const win = new THREE.Group(); win.position.set(0, 2, -9), scene.add(win)
  const frame = new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 0.7 })
  for (const x of [-3.2, -1.07, 1.07, 3.2]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 9, 0.2), frame); m.position.x = x, win.add(m) }
  for (const y of [-4.5, -1.5, 1.5, 4.5]) { const m = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.16, 0.2), frame); m.position.y = y, win.add(m) }
  const night = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 9), new THREE.ShaderMaterial({ uniforms: { ...U },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform float phase; uniform vec3 haze, ink; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec2 q = vUv * vec2(6.4, 9.); vec3 c = mix(vec3(.01, .015, .03), haze * .05, smoothstep(.6, .0, vUv.y));
        vec2 cell = floor(q * 14.); float s = step(.985, h(cell)) * h(cell + 3.); c += ink * s * .35 * smoothstep(.25, .4, vUv.y);
        float hill = .2 + .06 * sin(q.x * .9) + .04 * snoise(vec3(q.x * .6, 1., 1.)); c = mix(c, vec3(.025, .03, .045), smoothstep(hill + .005, hill - .005, vUv.y));
        float a = phase * 6.2831853; for (int k = 0; k < 3; k++) { float fk = float(k); vec2 f = fract(q * (1.2 + fk * .5) + vec2(sin(a + fk) * .3, phase * (3. + fk) * 3.));
          vec2 id = floor(q * (1.2 + fk * .5) + vec2(sin(a + fk) * .3, phase * (3. + fk) * 3.)); float r = length(f - vec2(h(id), h(id + 7.))); c += vec3(.5) * smoothstep(.05 - fk * .012, 0., r) * .15; }
        gl_FragColor = vec4(c, 1.); }` }))
  night.position.z = -0.1, win.add(night)

  // ---- the drum and the gear train: a crank on the side drives a pinion, the pinion a great wheel under the column
  const gearGeo = (n, r, th, hole = 0.3) => {
    const s = new THREE.Shape(), m = r / n
    for (let i = 0; i < n * 4; i++) { const a = (i / (n * 4)) * TAU, k = i % 4, rr = k === 1 || k === 2 ? r + m * 1.1 : r - m * 1.1; i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) }
    const sp = Math.max(3, Math.min(6, Math.floor(n / 6)))
    for (let k = 0; k < sp; k++) { const a0 = (k / sp) * TAU + 0.25, a1 = ((k + 1) / sp) * TAU - 0.25, ri = r * hole, ro = r * 0.78, hp = new THREE.Path(); hp.moveTo(Math.cos(a0) * ri, Math.sin(a0) * ri); hp.absarc(0, 0, ro, a0, a1, false); hp.lineTo(Math.cos(a1) * ri, Math.sin(a1) * ri); hp.absarc(0, 0, ri, a1, a0, true); s.holes.push(hp) }
    return new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2)
  }
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.15, 0.5, 64, 1, true), dark); drum.position.y = -1.35, scene.add(drum)
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.04, 64), brass); lid.position.y = -1.08, scene.add(lid)
  const gears = []
  const gear = (n, r, th, x, y, z, ratio, mat = brass) => { const m = new THREE.Mesh(gearGeo(n, r, th), mat); m.position.set(x, y, z), scene.add(m), gears.push({ m, ratio }); return m }
  gear(60, 0.85, 0.05, 0, -1.06, 0, 1)                                   // the great wheel on the lid
  gear(15, 0.22, 0.05, 1.07, -1.06, 0, -4)                               // its pinion (60/15)
  gear(30, 0.42, 0.04, 1.07, -1.01, 0, -4, dark)                          // on the pinion's arbor
  gear(18, 0.26, 0.04, 1.74, -1.01, 0, 6.667)                             // driven by it (30/18)
  const crank = new THREE.Group(); crank.position.set(1.74, -1.0, 0), scene.add(crank)
  crank.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.06), brass), {}).translateX(0.25), new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8).translate(0.5, 0.1, 0), wood))
  gears.push({ m: crank, ratio: 6.667 })
  for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.3, 10), brass); leg.position.set(Math.cos(a) * 1.05, -1.48, Math.sin(a) * 1.05), scene.add(leg) }

  // ---- the column, the sun, and the bodies on their sleeves, arms and risers
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, Y + 1.06, 16), brass); col.position.y = (Y - 1.06) / 2, scene.add(col)
  const orb = (r, c, k) => new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), new THREE.ShaderMaterial({ uniforms: { ...U, c: { value: new THREE.Color(c) }, k: { value: k }, fl: { value: 1 } },
    vertexShader: 'varying vec3 vN, vP; void main(){ vN = normalize(normalMatrix * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 c; uniform float k, fl, time; varying vec3 vN, vP;
      void main(){ vec3 p = normalize(vP); float band = k > .5 ? .75 + .25 * sin(p.y * 22. + snoise(p * 3. + time * .05) * 2.) : .85 + .15 * snoise(p * 4.);
        float rim = pow(1. - abs(vN.z), 2.); vec3 col = c * band * (.7 + 1. * (1. - rim)) * fl + c * rim * .6;
        gl_FragColor = vec4(col, 1.); }` }))
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.34, 48, 32), new THREE.ShaderMaterial({ uniforms: { ...U },
    vertexShader: 'varying vec3 vP, vN; void main(){ vP = position; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform float time; varying vec3 vP, vN; void main(){ vec3 p = normalize(vP); float g = .6 + .4 * snoise(p * 5. + time * .15) * snoise(p * 11. - time * .1);
      gl_FragColor = vec4(vec3(1., .86, .62) * (1.1 + .6 * g) * (.6 + .4 * abs(vN.z)), 1.); }` }))
  sun.position.y = Y, scene.add(sun)
  const sunL = new THREE.PointLight(0xfff0d8, 2.6, 0, 1.6); sun.add(sunL)
  const B = [], ring = new THREE.MeshStandardMaterial({ color: 0xe8d8a8, transparent: true, opacity: 0.55, side: THREE.DoubleSide, roughness: 0.6 })
  BODIES.forEach(([name, r, size, c, turns], i) => {
    const h = -1.0 + 0.07 + i * 0.055, piv = new THREE.Group(); piv.position.y = h, scene.add(piv)
    piv.add(new THREE.Mesh(new THREE.CylinderGeometry(0.075 + i * 0.006, 0.075 + i * 0.006, 0.04, 20), brass))                         // its sleeve on the column
    piv.add(new THREE.Mesh(new THREE.BoxGeometry(r, 0.018, 0.035).translate(r / 2, 0, 0), brass))                                     // the arm
    const rise = Y - h; piv.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, rise, 8).translate(r, rise / 2, 0), brass))     // the riser
    const body = orb(size, c, name === 'jupiter' || name === 'saturn' ? 1 : 0); body.position.set(r, rise, 0), piv.add(body)
    piv.add(new THREE.Mesh(new THREE.CylinderGeometry(size * 0.35, size * 0.5, 0.03, 12).translate(r, rise - size - 0.01, 0), brass))  // its cup
    if (name === 'saturn') { const rg = new THREE.Mesh(new THREE.RingGeometry(size * 1.35, size * 2.3, 48), ring); rg.rotation.x = -Math.PI / 2 + 0.45, body.add(rg) }
    const light = new THREE.PointLight(c, 0.25 + size * 1.5, 0, 1.8); body.add(light)
    const o = { name, piv, body, light, turns, a0: R(TAU), flare: 0, base: light.intensity }
    if (name === 'earth') {   // the Moon on its own arm, turning round the Earth
      const mp = new THREE.Group(); mp.position.set(r, rise, 0), piv.add(mp)
      mp.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.01, 0.015).translate(0.12, -0.06, 0), brass), new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 6).translate(0.24, -0.03, 0), brass))
      const moon = orb(0.03, '#e8e8f0', 0); moon.position.set(0.24, 0, 0), mp.add(moon)
      const ml = new THREE.PointLight('#e8e8f0', 0.12, 0, 1.8); moon.add(ml)
      B.push({ name: 'moon', piv: mp, body: moon, light: ml, turns: 13, a0: R(TAU), flare: 0, base: 0.12, rel: true })
    }
    B.push(o)
  })
  // an armillary meridian: two great brass rings arching over it all
  for (const a of [0.35, -0.6]) { const m = new THREE.Mesh(new THREE.TorusGeometry(4.15, 0.025, 8, 160, Math.PI), brass); m.rotation.set(0, a, 0), (m.position.y = -1.6), scene.add(m) }

  // ---- dust in the sun's light
  const ND = 900, dg = new THREE.BufferGeometry(), df = new Float32Array(ND * 4)
  for (let i = 0; i < ND; i++) df.set([R(-5, 5), R(-1.6, 3.5), R(-4, 4), R()], i * 4)
  dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ND * 3), 3)), dg.setAttribute('f', new THREE.BufferAttribute(df, 4))
  scene.add(Object.assign(new THREE.Points(dg, new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 f; uniform float phase; uniform vec2 res; varying float vB;
      void main(){ float a = phase * 6.2831853; vec3 p = f.xyz + vec3(sin(a + f.w * 30.) * .3, sin(a * 2. + f.w * 20.) * .15, cos(a + f.w * 40.) * .3);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.02 * res.y / (2. * .3153 * -mv.z), 1.);
        vec3 d = p - vec3(0., ${Y.toFixed(2)}, 0.); vB = .5 / (dot(d, d) + .8) * (.5 + .5 * sin(a * 3. + f.w * 60.)); }`,
    fragmentShader: 'varying float vB; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .9, .75) * vB * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false }))

  // ---- input: hold to crank; a click on a body makes it flare
  let s = 0, last = 0, rate = 1, holding = false, downAt = 0
  if (!REC) {
    addEventListener('pointerdown', () => ((holding = true), (downAt = performance.now())))
    addEventListener('pointerup', () => {
      holding = false
      if (performance.now() - downAt > 250) return
      let best = null, bd = 0.08; const sp = V()
      B.forEach(o => { o.body.getWorldPosition(sp).project(camera); const d = Math.hypot(sp.x - pointer.x, sp.y - pointer.y); if (d < bd) (bd = d), (best = o) })
      if (best) best.flare = 1
    })
  }
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    rate += ((holding && performance.now() - downAt > 250 ? 8 : 1) - rate) * Math.min(1, dt * 1.5)
    s = REC ? p : (s + (dt * rate) / LOOP) % 1
    gears.forEach(g => (g.m.rotation.y = s * TAU * 3 * g.ratio))
    B.forEach(o => {
      o.piv.rotation.y = -(o.a0 + s * TAU * o.turns)
      o.flare *= Math.exp(-dt * 1.2)
      o.light.intensity = o.base * (1 + 4 * o.flare), (o.body.material.uniforms.fl.value = 1 + 2.5 * o.flare)
      o.body.rotation.y = t * (o.rel ? 0 : 0.6)
    })
    sunL.intensity = 2.6 * (0.95 + 0.05 * Math.sin(t * 3.1) * Math.sin(t * 1.7))
  }
}, { loop: LOOP, eye: [0, 4.6, 13.5], fog: 0.025, bloom: 0.6, poster: 0.3, parallax: 0.7 })
