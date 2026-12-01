import { go, THREE, U, R, TAU, noise } from '../../lib/stage.js'
import { V, GROUND, GH, night, ground, tube, lantern, flicker, Rope, hang, links, iron, snow, grabbing, lightColor } from './kit.js'

// e · burden: the tree carries the snow. Every branch is a damped spring in a hierarchy (a twig rides on its branch, the
// branch on the limb, the limb on the trunk). Snow builds on whatever lies near-horizontal and weighs it down, the load of
// the twigs passed down to what holds them; when a branch's load gives way it drops in a clump that breaks into powder, and
// the branch springs back, overshoots and settles. The lanterns hang from the limb, so every fall up the tree jolts their
// chains and sets them swinging again. The powder falls through the lantern light. Grab a lantern to swing it yourself.
const LOOP = 16, NC = 9, LINK = 0.13, NP = 150
const W0 = [2, 2.6, 7, 11], ZETA = 0.08, GK = [0, 0.012, 0.18, 0.55]

go('burden', ({ scene, camera, renderer }) => {
  const lc = lightColor()
  night(scene, renderer, { moon: 0.9 }), ground(scene)

  // bark per branch: the snow on it grows as a lump on its upper side (its own `load`)
  const barkFor = load => {
    const m = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.9 })
    m.onBeforeCompile = s => {
      s.uniforms.load = load
      s.vertexShader = 'uniform float load; varying float vSnow; varying vec3 vWn;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vWn = normalize(mat3(modelMatrix) * objectNormal); float up = smoothstep(.1, .7, vWn.y);
        vSnow = up * smoothstep(0., .25, load);
        transformed += transpose(mat3(modelMatrix)) * vec3(0., 1., 0.) * load * up * .07;`)
      s.fragmentShader = 'varying float vSnow; varying vec3 vWn;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .82, .87), clamp(vSnow + smoothstep(.6, .95, vWn.y) * .35, 0., 1.));')
    }
    return m
  }

  // the tree as a hierarchy: each branch a group along its own +y, its rest pose relative to its parent
  const B = [], UP = V(0, 1, 0), X = V(1, 0, 0)
  const branch = (parent, s, wdir, len, r, depth) => {
    const y = wdir.clone().normalize(), x = Math.abs(y.y) > 0.97 ? V(1, 0, 0) : V().crossVectors(y, UP).normalize(), z = V().crossVectors(x, y)
    const qw = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), g = new THREE.Group(), load = { value: 0 }
    const pts = [V()]
    for (let i = 1; i <= 4; i++) pts.push(V(R(-0.04, 0.04) * len, (len * i) / 4, R(-0.04, 0.04) * len))
    const mesh = new THREE.Mesh(tube(pts, r, r * 0.35, 7).geo, barkFor(load))
    mesh.castShadow = mesh.receiveShadow = true, g.add(mesh)
    if (parent) g.position.set(0, s * parent.len, 0), parent.g.add(g)
    else scene.add(g)
    const rest = (parent ? parent.qw.clone().invert() : new THREE.Quaternion()).multiply(qw), horiz = Math.sqrt(Math.max(0, 1 - y.y * y.y))
    g.quaternion.copy(rest)
    const b = { g, len, depth, rest, qw, load, th: 0, w: 0, kids: [], cap: depth ? horiz * Math.min(1.3, len * 0.6) * R(0.6, 1) : 0, n: R() < 0.35 ? 2 : 1, ph: R(), sum: 0 }
    if (parent) parent.kids.push(b)
    B.push(b)
    return b
  }
  const twigs = (b, count, depth) => {
    for (let k = 0; k < count; k++) {
      const s = R(0.25, 0.95), d = V(0, 1, 0).applyQuaternion(b.qw).add(V(R(-1, 1), R(0, 0.9), R(-1, 1)).multiplyScalar(0.9)).normalize()
      const c = branch(b, s, d, b.len * R(0.22, 0.42), Math.max(0.012, 0.6 * (b.len > 3 ? 0.11 : 0.05) * (1 - s * 0.5)), depth)
      if (depth < 3) twigs(c, 2, depth + 1)
    }
  }
  const trunk = branch(null, 0, V(0.08, 1, 0.03), 6, 0.3, 0)
  trunk.g.position.set(-3.6, GROUND - 0.4, -1.2)
  const limb = branch(trunk, 0.74, V(1, 0.1, 0.1), 8.5, 0.17, 1), crown = branch(trunk, 1, V(0.15, 1, -0.1), 2.2, 0.12, 1)
  twigs(limb, 9, 2), twigs(crown, 3, 2), twigs(trunk, 2, 2)
  scene.updateMatrixWorld(true)
  const hookOn = x => { let best = 0, bd = 9; for (let s = 0; s <= 1; s += 0.005) { const w = limb.g.localToWorld(V(0, s * limb.len, 0)); if (Math.abs(w.x - x) < bd) (bd = Math.abs(w.x - x)), (best = s) } return V(0, best * limb.len, 0) }
  const hooks = [hookOn(-1.15), hookOn(1.25)]

  // the lanterns on their chains
  const lan = [lantern(scene, lc), lantern(scene, lc)]
  const ropes = hooks.map(h => { const w = limb.g.localToWorld(h.clone()).add(V(0, -0.12, 0)); return new Rope(Array.from({ length: NC }, (_, i) => w.clone().add(V(0, -i * LINK, 0))), LINK, Array.from({ length: NC }, (_, i) => (i ? (i === NC - 1 ? 0.2 : 1) : 0))) })
  const place = links(scene, ropes, iron()), grab = grabbing(camera, () => ropes.map(r => r.end()))
  const LP = [V(), V()]

  // the falls: each branch's clump and powder, in closed form from the time since it let go (so it loops)
  const NB = B.length, BB = Array.from({ length: NB }, () => V()), BT = Array.from({ length: NB }, () => V()), BS = Array.from({ length: NB }, () => new THREE.Vector2())
  const bi = new Float32Array(NB * NP), seed = new Float32Array(NB * NP * 4)
  for (let i = 0; i < NB * NP; i++) (bi[i] = Math.floor(i / NP)), seed.set([R(), R(), R(), R()], i * 4)
  const pg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NB * NP * 3), 3)).setAttribute('bi', new THREE.BufferAttribute(bi, 1)).setAttribute('seed', new THREE.BufferAttribute(seed, 4))
  const powder = new THREE.Points(pg, new THREE.ShaderMaterial({
    uniforms: { ...U, BB: { value: BB }, BT: { value: BT }, BS: { value: BS }, LP: { value: LP }, lc: { value: lc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: noise + GH + `
      uniform vec3 BB[${NB}], BT[${NB}], LP[2], lc, haze, ink; uniform vec2 BS[${NB}], res; attribute float bi; attribute vec4 seed; varying vec3 vC;
      void main(){
        int b = int(bi); float tau = BS[b].x, amt = BS[b].y, clump = step(seed.z, .22);
        vec3 p0 = mix(BB[b], BT[b], .3 + .7 * seed.x) + vec3(0., .05, 0.);
        vec3 v0 = vec3((seed.y - .5) * .5, .15 * seed.w, (seed.w - .5) * .5) * (1. - clump * .7), vt = vec3(.25, -(clump > 0. ? 3.2 : .9 + seed.x * .6), .05);
        float k = clump > 0. ? 1.2 : 2.5 + seed.z * 3.;
        vec3 sp = (vec3(seed.y, seed.w, seed.x) - .5) * tau * .35 * (1. - clump);       // powder spreads as it falls
        vec3 p = p0 + vt * tau + (v0 - vt) * (1. - exp(-k * tau)) / k + sp;
        float g = gh(p.xz), landed = step(p.y, g); p.y = max(p.y, g + .01);
        float a = amt * smoothstep(0., .04, tau) * (1. - smoothstep(1.8, 3.2, tau)) * (1. - landed * .7);
        float lit = 0.; for (int i = 0; i < 2; i++) { vec3 d = p - LP[i]; lit += 1. / (1. + dot(d, d) * 4.); }
        vC = (lc * lit * 1.4 + haze * .06 + ink * .02) * a;
        vec4 mv = viewMatrix * vec4(p, 1.);
        gl_PointSize = (clump > 0. ? 7. * exp(-tau * .6) + 2. : 1.4 + 2. * seed.w) * res.y / 900. * 8. / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  powder.frustumCulled = false, scene.add(powder)
  const sn = snow(renderer, scene, { n: 256, lights: LP, lc })

  // the springs: each branch bends under its own snow and half of what it carries, rings when the snow lets go
  const qx = new THREE.Quaternion(), tmp = V()
  const physics = (p, dt) => {
    for (let i = B.length - 1; i >= 0; i--) { const b = B[i]; b.load.value = b.cap * ((p * b.n + b.ph) % 1); b.sum = b.load.value + b.kids.reduce((s, k) => s + k.sum * 0.5, 0) }
    for (const b of B) {
      if (!b.depth) continue
      const w0 = W0[b.depth], eq = -Math.min(0.6, b.sum * GK[b.depth]), wind = Math.sin(p * TAU * 3 + b.ph * 9) * 0.6 + Math.sin(p * TAU * 7 + b.ph * 5) * 0.3
      b.w += (-w0 * w0 * (b.th - eq) - 2 * ZETA * w0 * b.w + wind * (b.depth > 1 ? 1 : 0.15)) * dt, (b.th += b.w * dt)
      b.g.quaternion.copy(b.rest).multiply(qx.setFromAxisAngle(X, b.th))
    }
  }
  let last = 0, simT = 0
  const advance = (p, dt) => {
    const n = Math.max(1, Math.round(dt * 240)), g = grab()
    for (let s = 0; s < n; s++) {
      physics(p, dt / n), trunk.g.updateMatrixWorld(true)
      ropes.forEach((r, ci) => {
        r.p[0].copy(limb.g.localToWorld(tmp.copy(hooks[ci]))).add(V(0, -0.12, 0))
        r.step(dt / n, (i, acc) => acc.add(V(Math.sin(p * TAU * 2 + ci) * 0.6, 0, 0).multiplyScalar(i === NC - 1 ? 1 : 0.2)))
        if (g.i === ci) r.end().lerp(g.at, 0.25)
      })
      for (let it = 0; it < 14; it++) {
        ropes.forEach(r => r.solve())
        const A = ropes[0].end(), Bn = ropes[1].end(), d = Bn.clone().sub(A), l = d.length()
        if (l < 0.42) d.multiplyScalar((0.42 - l) / l / 2), A.sub(d), Bn.add(d)
      }
    }
    simT += dt, sn.step(dt, simT, 0.3 + Math.sin(p * TAU * 2) * 0.2, Math.sin(p * TAU * 3) * 0.1)
  }
  for (let i = 0; i < 480; i++) advance(((i - 480) / 60 / LOOP + 1) % 1, 1 / 60)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (dt > 0) advance(p, dt)
    lan.forEach((L, i) => { hang(L, ropes[i]), flicker(L, p, i * 1.7), L.g.updateMatrixWorld(true), L.light.getWorldPosition(LP[i]) })
    B.forEach((b, i) => { b.g.localToWorld(BB[i].set(0, 0, 0)), b.g.localToWorld(BT[i].set(0, b.len, 0)), BS[i].set((((p * b.n + b.ph) % 1) * LOOP) / b.n, b.cap > 0.05 ? Math.min(1, b.cap) : 0) })
    place()
  }
}, { loop: LOOP, eye: [0, 1.4, 10.5], fog: 0.035, bloom: 0.6, blend: 2, drift: 0.5, parallax: 0.4 })
