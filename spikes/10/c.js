import { go, THREE, C, U, R, TAU, pointer, REC } from '../../lib/stage.js'
import { V, sm, rig, parts, stamens, tube, snowfall, glows, NL } from './kit.js'

// moonflower: Ipomoea alba, the vine that flowers for the night. Its buds are furled in a spiral; at dusk each one untwists
// and spreads, in a minute or two, into a white disc a hand across, and stays open till morning. Over the loop the night
// passes: the ten buds open one after another, each lighting as it opens, until all ten shine; toward dawn they fold away.
// A moon low behind the vine, snow in the air. Hover a flower: it opens (or closes) for you.
const LOOP = 24
go('moonflower', ({ scene, camera }) => {
  const { S, LP, LI } = rig(scene, { moonI: 0.22, amb: 0.12, moon: V(-0.55, 0.3, -0.8) })
  scene.add(snowfall(S, { n: 900, box: [3.4, 3.8, 2.4], y0: -2, loop: LOOP, size: 0.014 }), glows(S, { size: 0.24 }))
  // the moon, far behind: a soft disc and its halo
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.ShaderMaterial({ uniforms: { ink: U.ink, haze: U.haze }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 ink, haze; varying vec2 vUv; void main(){ float r = length(vUv - .5) * 16.; vec3 c = mix(ink, haze, .3) * (smoothstep(1.02, .98, r) * .5 + exp(-r * .9) * .08 + exp(-r * .25) * .02); gl_FragColor = vec4(c, 1.); }` }))
  moon.position.set(-11, 9, -40), moon.lookAt(0, 0, 0), scene.add(moon)

  // the vine: up from the lower left, over the top and down the right, wandering, with a heart-shaped leaf at each node
  const pts = [V(-1.9, -2.2, -0.1), V(-1.5, -0.8, 0.1), V(-1.2, 0.4, -0.05), V(-0.5, 1.15, 0.05), V(0.4, 1.3, -0.1), V(1.2, 0.85, 0.05), V(1.6, -0.1, -0.05), V(1.7, -1.3, 0.1), V(1.5, -2.3, 0)]
  pts.forEach((p, i) => i && i < pts.length - 1 && p.add(V(R(-0.12, 0.12), R(-0.12, 0.12), R(-0.08, 0.08))))
  const vine = new THREE.CatmullRomCurve3(pts)
  scene.add(tube(vine, S, { n: 240, rad: 8, r: t => 0.028 - 0.008 * t, c0: '#2c3e26', c1: '#3e5432', trans: 0.2 }))
  // a thinner stem twining round the main one
  const tw = new THREE.Curve(); tw.getPoint = (t, o = V()) => { const p = vine.getPointAt(t), tg = vine.getTangentAt(t), n = V().crossVectors(tg, V(0, 0, 1)).normalize(), b = V().crossVectors(tg, n); const a = t * 70; return o.copy(p).addScaledVector(n, Math.cos(a) * 0.04).addScaledVector(b, Math.sin(a) * 0.04) }
  scene.add(tube(tw, S, { n: 600, rad: 5, r: () => 0.012, c0: '#34482c', trans: 0.2 }))
  const leafF = { op: { value: 1 } }, leaves = [], Y = V(0, 1, 0)
  for (let i = 0; i < 26; i++) {
    const t = 0.03 + (0.94 * i) / 25 + R(-0.01, 0.01), p = vine.getPointAt(t), tg = vine.getTangentAt(t), side = i % 2 ? 1 : -1
    const out = V().crossVectors(tg, V(0, 0, 1)).normalize().multiplyScalar(side).add(V(0, 0, R(0.2, 0.7))).normalize(), sz = R(0.8, 1.15)
    leaves.push({ L: 0.36 * sz, W: 0.15 * sz, cup: 0.15, ruf: 0.04, phiO: R(1.2, 1.5), kO: R(-1.2, -0.5), tip: 1, base: 0.3, at: p.clone().addScaledVector(out, 0.03),
      quat: new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), out), c0: '#2a4a2c', c1: '#3c6036', veins: 0.7, trans: 0.5 })
  }
  // parts() orients by azimuth/tilt; leaves here want an arbitrary direction, so set their matrices after
  const lm = parts(leaves, S, leafF, { veinN: 3 }), M4 = new THREE.Matrix4()
  leaves.forEach((l, i) => lm.setMatrixAt(i, M4.compose(l.at, l.quat.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), R(-0.5, 0.5))), V(1, 1, 1))))
  scene.add(lm)

  // ten flowers, on long tubes off the vine, facing out toward you; each opens at its own moment of the night
  const toCam = V(0, 0.1, 1).normalize(), heads = []
  for (let k = 0; k < NL; k++) {
    const t = 0.1 + (0.8 * k) / (NL - 1) + R(-0.02, 0.02), p = vine.getPointAt(t), tg = vine.getTangentAt(t)
    const out = V().crossVectors(tg, V(0, 0, 1)).normalize().multiplyScalar(k % 2 ? 1 : -1), axis = toCam.clone().multiplyScalar(1.1).add(out.multiplyScalar(0.7)).add(V(R(-0.2, 0.2), R(-0.2, 0.2), 0)).normalize()
    const H = p.clone().addScaledVector(axis, 0.36)
    const tc = new THREE.CatmullRomCurve3([p, p.clone().addScaledVector(out, 0.1).addScaledVector(axis, 0.12), H.clone().addScaledVector(axis, -0.12), H])
    scene.add(tube(tc, S, { n: 30, rad: 8, r: u => 0.014 + 0.02 * Math.pow(u, 4), c0: '#5a7a48', c1: '#e8f0d8', trans: 0.6 }))
    const F = { op: { value: 0 }, gl: { value: 1 } }, g = new THREE.Group()
    const lobes = Array.from({ length: 5 }, (_, i) => ({ L: 0.3, W: 0.215, cup: 0.06, ruf: 0.05, phiC: 0.02, phiO: R(1.4, 1.55), kC: -0.4, kO: R(-0.4, -0.1), tip: 0.3, base: 0.55, cupC: 5, twist: 2.6,
      delay: 0, az: (i * TAU) / 5, at: V(0, -0.02, 0), c0: '#c8dcb0', c1: '#f6f8f0', veins: 0.45, trans: 0.85 }))
    g.add(parts(lobes, S, F, { seg: [14, 24], veinN: 1, shut: 0.3 }))
    g.add(...stamens([...Array.from({ length: 5 }, (_, i) => ({ L: 0.07, r: 0.003, phiC: 0, phiO: 0.12, as: 0.008, az: (i * TAU) / 5, c: '#f0f0e0', ac: '#f6f0c8', glow: 1, delay: 0.5 })), { L: 0.09, r: 0.004, phiO: 0.02, as: 0.01, c: '#f0f4e8', ac: '#ffffff', glow: 0.6, delay: 0.5 }], S, F))
    g.position.copy(H), g.quaternion.setFromUnitVectors(Y, axis).multiply(new THREE.Quaternion().setFromAxisAngle(Y, R(TAU))), scene.add(g)
    const o0 = 0.06 + 0.045 * ((k * 3) % NL), c0 = 0.8 + 0.015 * k
    heads.push({ g, F, H, axis, o0, c0, flip: 0 })
  }

  const sp = V(); let hov = -1
  addEventListener('pointermove', () => { let best = -1, bd = 0.1; heads.forEach((h, k) => { sp.copy(h.H).project(camera); const d = Math.hypot(sp.x - pointer.x, sp.y - pointer.y); if (d < bd) (bd = d), (best = k) }); if (best !== hov && best >= 0 && !REC) heads[best].flip = 1 - heads[best].flip; hov = best })
  return (t, p) => {
    heads.forEach((h, k) => {
      let o = sm(h.o0, h.o0 + 0.07, p) * (1 - sm(h.c0, h.c0 + 0.06, p))      // the night: open at its moment, fold toward dawn
      h.cur = h.cur ?? o; const tgt = h.flip ? 1 - o : o; h.cur += (tgt - h.cur) * (REC ? 1 : 0.05)
      h.F.op.value = h.cur
      h.g.position.copy(h.H).add(sp.set(Math.sin(t * 0.9 + k) * 0.01, Math.sin(t * 1.3 + k * 2) * 0.008, 0))
      LP[k].copy(h.axis).multiplyScalar(0.05).add(h.g.position)
      LI[k] = 0.0022 * Math.pow(sm(0.3, 1, h.cur), 1.5) * (0.92 + 0.08 * Math.sin(t * 2 + k))
    })
  }
}, { loop: LOOP, eye: [0, 0, 7.4], fog: 0.05, bloom: 0.8, poster: 0.7 })
