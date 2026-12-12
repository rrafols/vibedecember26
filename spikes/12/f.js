import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// snow globe: on a dark table, a glass globe with a hill inside, a church on top and a path winding up to it lit by
// twelve little lamps. It is a real little tank of water: the globe sits on a spring, and when it's shaken the water
// lags behind the glass, sloshes, and the slosh breaks into swirls; the flakes are carried by that flow, slower than
// it because they drag, then settle out at their own speeds when it calms, the heavy glitter first and the snow last,
// and pile up on the hill and the roofs until the next shake lifts them. The glass shows the room, the lamps glint
// off the far side of it, and the glitter catches the lamps as it turns.
// Drag the globe to shake it (the harder, the bigger the storm). Click it for a knock.
const N = 12, RG = 2.1, LOOP = 24, NF = 4200, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let s2 = 5; const r2 = (a = 1, b) => { s2 = (s2 * 16807) % 2147483647; const u = (s2 - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
const hill = (x, z) => -1.15 + 0.75 * Math.exp(-((x - 0.25) ** 2 + (z + 0.25) ** 2) / 0.75) + 0.06 * Math.sin(x * 3.1) * Math.cos(z * 2.7)
go('snow globe', ({ scene, camera }) => {
  scene.children.forEach(o => { if (o.isDirectionalLight) o.intensity *= 0.12; if (o.isHemisphereLight) o.intensity *= 0.3 }), (scene.environmentIntensity = 0.05)
  const fc = new THREE.Color('#ffb060').lerp(new THREE.Color(C.accent), 0.08)
  const BASE = V(0, 0.25, 0)
  // ---- the room: a table, a window far behind with snow outside
  const cv = document.createElement('canvas'); cv.width = 1024, (cv.height = 256); const g = cv.getContext('2d')
  g.fillStyle = '#3a2416', g.fillRect(0, 0, 1024, 256)
  for (let i = 0; i < 260; i++) { g.strokeStyle = `hsla(${22 + r2(10)},${40 + r2(20)}%,${10 + r2(14)}%,${r2(0.2, 0.5)})`, (g.lineWidth = r2(1, 4)); g.beginPath(); const y = r2(256); g.moveTo(0, y); for (let x = 0; x <= 1024; x += 32) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 6 + Math.sin(x * 0.043 + i * 3) * 2); g.stroke() }
  const wt = new THREE.CanvasTexture(cv); wt.colorSpace = THREE.SRGBColorSpace, (wt.wrapS = wt.wrapT = THREE.RepeatWrapping), wt.repeat.set(1, 3)
  const table = new THREE.Mesh(new THREE.PlaneGeometry(30, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: wt, roughness: 0.32, metalness: 0.1 }))
  table.position.set(0, -2.45, -2), scene.add(table)
  const win = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), new THREE.ShaderMaterial({ uniforms: { ...U }, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform float time; uniform vec3 haze; varying vec2 vUv; void main(){ vec2 q = vUv * vec2(9., 7.);
      float frame = step(.2, q.x) * step(q.x, 8.8) * step(.2, q.y) * step(q.y, 6.8) * (1. - step(abs(q.x - 4.5), .1)) * (1. - step(abs(q.y - 3.9), .1));
      vec3 c = mix(vec3(.004, .006, .012), haze * .06 + vec3(.02, .028, .05), smoothstep(.0, .6, vUv.y)) * (1. - smoothstep(.15, .0, vUv.y) * .5);
      float sn = smoothstep(.55, .9, snoise(vec3(q * 3., time * .5) - vec3(0., time * .9, 0.))) * .5; c += vec3(.03, .035, .05) * sn;
      float fr = smoothstep(.2, 1., snoise(vec3(q * 1.3, 2.)) * .5 + .5 - min(min(q.x, 9. - q.x), min(q.y, 7. - q.y)) * .35); c += vec3(.03, .04, .06) * fr;
      gl_FragColor = vec4(c * frame * .6, 1.); }` }))
  win.position.set(-3.5, 2.2, -16), scene.add(win)

  // ---- the globe on its spring: everything inside is a child of this group
  const G = new THREE.Group(); G.position.copy(BASE), scene.add(G)
  const prof = [[0.001, -2.7], [2.0, -2.7], [2.05, -2.62], [1.95, -2.5], [1.7, -2.35], [1.62, -2.1], [1.75, -2.0], [1.72, -1.9], [1.5, -1.82], [1.3, -1.6], [0.001, -1.6]].map(([x, y]) => new THREE.Vector2(x, y))
  const stand = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), new THREE.MeshStandardMaterial({ color: 0x2a140a, roughness: 0.5, metalness: 0.05, envMapIntensity: 0.15 }))
  stand.position.y = 2.7 - 2.7 - 0.0, scene.add(stand)  // the stand stays on the table; the globe rocks on it
  stand.position.set(BASE.x, BASE.y, BASE.z)
  const brassRing = new THREE.Mesh(new THREE.TorusGeometry(1.46, 0.05, 10, 64).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb08a40, metalness: 0.9, roughness: 0.25 }))
  brassRing.position.y = -1.72, G.add(brassRing)
  // the hill: a snow surface clipped to the inside of the glass
  const hg = new THREE.CircleGeometry(1, 120, 0, TAU); { const p = hg.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getY(i)); let x = Math.cos(a) * r * RG, z = -Math.sin(a) * r * RG, y = hill(x, z); const rmax = Math.sqrt(Math.max(0, RG * RG - y * y)) * 0.985; const hr = Math.hypot(x, z); if (hr > rmax) (x *= rmax / hr), (z *= rmax / hr); p.setXYZ(i, x, hill(x, z), z) } hg.computeVertexNormals() }
  const snowM = new THREE.MeshStandardMaterial({ color: 0xd8e0ee, roughness: 0.85 }); G.add(new THREE.Mesh(hg, snowM))
  // church on the top, houses down the slope, firs
  const wallM = new THREE.MeshStandardMaterial({ color: 0x6a4a3a, roughness: 0.8 }), roofM = new THREE.MeshStandardMaterial({ color: 0xc8d0dc, roughness: 0.8 }), darkM = new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 0.8 })
  const house = (x, z, w, h, d, rot, tower) => { const y = hill(x, z), o = new THREE.Group(); o.position.set(x, y - 0.03, z), (o.rotation.y = rot), G.add(o)
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), wallM), rf = new THREE.Mesh(new THREE.CylinderGeometry(0.001, w * 0.62, h * 0.55, 4, 1).rotateY(Math.PI / 4).scale(1, 1, d / w).translate(0, h + h * 0.27, 0), roofM)
    o.add(b, rf); for (const sx of [-0.25, 0.25]) o.add(new THREE.Mesh(new THREE.PlaneGeometry(w * 0.16, h * 0.22).translate(sx * w, h * 0.55, d / 2 + 0.002), darkM))
    if (tower) { o.add(new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, h * 1.6, w * 0.4).translate(-w * 0.25, h * 0.8, 0), wallM), new THREE.Mesh(new THREE.ConeGeometry(w * 0.32, h * 0.9, 4).rotateY(Math.PI / 4).translate(-w * 0.25, h * 2.05, 0), roofM)) }
  }
  house(0.25, -0.35, 0.42, 0.32, 0.6, 0.3, true), house(-0.75, 0.35, 0.3, 0.22, 0.32, -0.4), house(0.95, 0.55, 0.28, 0.2, 0.3, 0.6), house(-0.2, 0.95, 0.26, 0.18, 0.28, 0.1), house(-1.05, -0.6, 0.28, 0.2, 0.3, 0.9)
  const firM = new THREE.MeshStandardMaterial({ color: 0x14281e, roughness: 0.9 })
  for (const [x, z, s] of [[-0.45, -0.2, 0.32], [0.75, -0.15, 0.28], [-1.3, 0.2, 0.36], [1.25, -0.6, 0.34], [0.45, 0.95, 0.26], [-0.6, -1.05, 0.3], [1.4, 0.3, 0.24], [-1.5, -0.3, 0.27]]) {
    const f = new THREE.Mesh(mergeGeometries([0, 1, 2].map(k => new THREE.ConeGeometry(s * (0.45 - k * 0.1), s * 0.55, 8).translate(0, s * (0.35 + k * 0.32), 0))), firM); f.position.set(x, hill(x, z) - 0.02, z), G.add(f)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(s * 0.2, s * 0.2, 8).translate(0, s * 1.1, 0), roofM); cap.position.copy(f.position), G.add(cap)
  }
  // the path: up and round the hill to the church door, twelve lamps along it
  const path = []; for (let k = 0; k <= 60; k++) { const u = k / 60, a = -0.6 + u * TAU * 0.9, r = 1.55 - u * 1.2; path.push(V(Math.cos(a) * r + 0.25 * u, 0, Math.sin(a) * r * 0.9 - 0.25 * u + 0.15 * (1 - u))) }
  path.forEach(p => (p.y = hill(p.x, p.z) + 0.004))
  { const pos = [], idx = []; path.forEach((p, k) => { const nb = path[Math.min(60, k + 1)], pr = path[Math.max(0, k - 1)], dx = nb.x - pr.x, dz = nb.z - pr.z, l = Math.hypot(dx, dz) || 1, w = 0.055 * (1 - k / 90)
      for (const sd of [-1, 1]) { const x = p.x - dz / l * w * sd, z = p.z + dx / l * w * sd; pos.push(x, hill(x, z) + 0.006, z) } if (k) idx.push(k * 2 - 2, k * 2 - 1, k * 2, k * 2 - 1, k * 2 + 1, k * 2) })
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), pg.setIndex(idx), pg.computeVertexNormals()
    G.add(new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: 0x8a7a6a, roughness: 1, side: THREE.DoubleSide }))) }
  const postM = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5, metalness: 0.6 })
  const LAMP = Array.from({ length: N }, (_, i) => { const u = (i + 0.5) / N, p = path[Math.round(u * 60)], side = i % 2 ? 1 : -1, nb = path[Math.min(60, Math.round(u * 60) + 1)], dir = nb.clone().sub(p).normalize()
    const x = p.x - dir.z * 0.09 * side, z = p.z + dir.x * 0.09 * side, y = hill(x, z), o = V(x, y, z)
    G.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.2, 6).translate(x, y + 0.1, z), postM)))
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8).translate(x, y + 0.215, z), new THREE.MeshBasicMaterial({ color: fc.clone().multiplyScalar(1.1) })); G.add(head)
    const l = new THREE.PointLight(fc, 0.12, 0, 2); l.position.set(x, y + 0.215, z), G.add(l)
    return { l, p: V(x, y + 0.215, z), head, seed: r2(100) } })
  const LPu = { value: LAMP.map(l => l.p) }, LIu = { value: new Array(N).fill(1) }

  // ---- the glass: back face first (the lamps glint off its inside), then the front with the room in it
  const glassShader = back => new THREE.ShaderMaterial({ uniforms: { ...U, LP: LPu, LI: LIu, fc: { value: fc }, gc: { value: V() } }, transparent: true, depthWrite: false, side: back ? THREE.BackSide : THREE.FrontSide,
    vertexShader: 'varying vec3 vW, vN, vL; void main(){ vL = position; vW = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 LP[${N}], fc, gc; uniform float LI[${N}]; varying vec3 vW, vN, vL;
      void main(){ vec3 Vd = normalize(gc - vW), Nn = normalize(vN) * ${back ? '-1.' : '1.'}; float ndv = max(dot(Nn, Vd), 0.), fr = .04 + .96 * pow(1. - ndv, 5.);
        vec3 c = vec3(0.); float a = 0.;
        ${back ? `for (int i = 0; i < ${N}; i++){ vec3 L = LP[i] - vW; float d2 = dot(L, L); L *= inversesqrt(d2); vec3 H = normalize(L + Vd); c += fc * LI[i] * pow(max(dot(Nn, H), 0.), 900.) * .07 / (d2 * .3 + .2); }
          c += vec3(.03, .04, .06) * fr * .4;` : `
          // the room in the glass: the window behind the camera's shoulder, a soft band of the table, a dark rim
          vec3 r = reflect(-Vd, Nn); float wnd = smoothstep(.08, .0, abs(r.x + .45) - .22) * smoothstep(.08, .0, abs(r.y - .35) - .2) * step(.0, r.z);
          float bar = smoothstep(.015, .0, abs(r.x + .45)) + smoothstep(.015, .0, abs(r.y - .35));
          c = vec3(.5, .6, .8) * wnd * (1. - bar) * .28 + vec3(.25, .14, .08) * smoothstep(-.1, -.5, r.y) * .15 + vec3(.06, .08, .12) * fr;
          for (int i = 0; i < ${N}; i++){ vec3 L = LP[i] - vW; c += fc * LI[i] * .004 / (dot(L, L) + .5); }
          a = .05 + fr * .9;`}
        gl_FragColor = vec4(c, ${back ? 'clamp(length(c) * 3., 0., 1.)' : 'clamp(a + length(c), 0., 1.)'}); }` })
  const sph = new THREE.SphereGeometry(RG, 96, 64)
  const gBack = new THREE.Mesh(sph, glassShader(true)), gFront = new THREE.Mesh(sph, glassShader(false)); gBack.renderOrder = 1, (gFront.renderOrder = 3), G.add(gBack, gFront)

  // ---- the water and what's in it
  const fp = new Float32Array(NF * 3), fv = new Float32Array(NF * 3), fk = new Float32Array(NF * 2), set = new Uint8Array(NF)
  for (let i = 0; i < NF; i++) { const ra = Math.sqrt(r2()) * 1.55, aa = r2(TAU), x = Math.cos(ra * 0 + aa) * ra, z = Math.sin(aa) * ra; fp.set([x, hill(x, z) + 0.01, z], i * 3), (set[i] = 1); fk.set([r2() < 0.18 ? 1 : 0, r2(1)], i * 2) }  // [glitter?, seed]
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3)), fg.setAttribute('k', new THREE.BufferAttribute(fk, 2))
  const flakes = new THREE.Points(fg, new THREE.ShaderMaterial({ uniforms: { ...U, LP: LPu, LI: LIu, fc: { value: fc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 LP[${N}], fc; uniform float LI[${N}], time; uniform vec2 res; attribute vec2 k; varying vec3 vC;
      void main(){ vec3 l = vec3(0.); float near = 0.; for (int i = 0; i < ${N}; i++){ vec3 d = LP[i] - position; float r2 = dot(d, d); l += fc * LI[i] / (r2 * 14. + .25); near = max(near, LI[i] / (r2 * 30. + .3)); }
        vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv;
        float tw = pow(abs(sin(time * (2. + 5. * k.y) + k.y * 60.)), 30.);
        vC = k.x > .5 ? mix(vec3(1., .8, .45), vec3(1.), .3) * (.04 + l * .15 + tw * near * 1.8) : vec3(.85, .88, .95) * (.06 + l * .22);
        gl_PointSize = max((k.x > .5 ? .018 : .03 + .015 * k.y) * res.y / (2. * .3153 * -mv.z), 1.); }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 3.), 1.); }' }))
  flakes.frustumCulled = false, (flakes.renderOrder = 2), G.add(flakes)

  // the flow: a bulk slosh (the water lagging the glass) plus a handful of swirls the slosh feeds
  const VX = Array.from({ length: 8 }, () => ({ c: V(r2(-1.1, 1.1), r2(-0.5, 0.6), r2(-1.1, 1.1)), a: V(r2(-1, 1), r2(-0.25, 0.25), r2(-1, 1)).normalize(), s: 0 }))
  const slosh = V(), gpos = V(), gvel = V(), gacc = V(), target = V(), tmp = V(), q = V()
  let turb = 0, simT = -LOOP, held = false, lastHit = -99, knock = V()
  const flow = (x, y, z, out) => {
    const r2_ = x * x + y * y + z * z, wall = 1 - r2_ / (RG * RG)
    out.copy(slosh).multiplyScalar(Math.max(0, wall))
    for (const v of VX) { if (Math.abs(v.s) < 1e-3) continue; const dx = x - v.c.x, dy = y - v.c.y, dz = z - v.c.z, e = v.s * Math.exp(-(dx * dx + dy * dy + dz * dz) / 1.3); out.x += (v.a.y * dz - v.a.z * dy) * e, (out.y += (v.a.z * dx - v.a.x * dz) * e), (out.z += (v.a.x * dy - v.a.y * dx) * e) }
    const E = turb * Math.max(0, wall); if (E > 0.01) out.x += E * Math.sin(y * 3.1 + z * 1.7 + simT * 0.9), (out.y += E * Math.sin(z * 2.9 + x * 2.3 + simT * 1.1) * 0.8), (out.z += E * Math.sin(x * 3.3 + y * 2.1 - simT * 0.8))
    return out
  }
  const DT = 1 / 60
  const step = t => {
    // the globe: to its target on a stiff spring while held / scripted, back to rest on a softer one
    const ph = ((t / LOOP) % 1 + 1) % 1
    if (REC || t - lastHit > 40) { const sh = ph < 0.1 ? Math.sin(ph / 0.1 * Math.PI) : 0; target.set(Math.sin(t * 9.5) * 0.35 * sh, Math.sin(t * 13 + 1) * 0.15 * sh, Math.sin(t * 7 + 2) * 0.12 * sh) }
    else if (!held) target.set(0, 0, 0)
    const k = held || (REC || t - lastHit > 40) && ph < 0.1 ? 260 : 60, c = held ? 22 : 4
    gacc.set(0, 0, 0).addScaledVector(tmp.subVectors(target, gpos), k).addScaledVector(gvel, -c).add(knock), knock.set(0, 0, 0)
    gvel.addScaledVector(gacc, DT), gpos.addScaledVector(gvel, DT)
    // the water lags: in the glass's frame it's pushed by -acceleration, the walls pull it back into step
    slosh.addScaledVector(gacc, -DT * 0.45).multiplyScalar(Math.exp(-DT * 0.6))
    const A = gacc.length(); turb = VX.reduce((a, v) => a + Math.abs(v.s), 0) / VX.length * 0.22 + slosh.length() * 0.3
    for (const v of VX) { v.s += (tmp.crossVectors(v.c, gacc).dot(v.a) * 0.6 + Math.sign(v.s || 1) * A * 0.25) * DT; v.s = Math.max(-3, Math.min(3, v.s)) * Math.exp(-DT * 0.32); v.c.x += Math.sin(t * 0.3 + v.a.x * 9) * DT * 0.1, (v.c.z += Math.cos(t * 0.27 + v.a.z * 9) * DT * 0.1) }
    // flakes: drag towards the flow, settle at their own speed, stop on the ground, get picked up again by strong flow
    for (let i = 0; i < NF; i++) {
      const j = i * 3; let x = fp[j], y = fp[j + 1], z = fp[j + 2]
      flow(x, y, z, q)
      if (set[i]) { if (q.lengthSq() < 0.1) continue; set[i] = 0 }
      const glit = fk[i * 2] > 0.5, vs = glit ? 0.16 : 0.05 + 0.06 * fk[i * 2 + 1], tau = glit ? 0.25 : 0.12
      fv[j] += (q.x - fv[j]) * DT / tau, (fv[j + 1] += (q.y - vs - fv[j + 1]) * DT / tau), (fv[j + 2] += (q.z - fv[j + 2]) * DT / tau)
      x += fv[j] * DT, y += fv[j + 1] * DT, z += fv[j + 2] * DT
      const rr = Math.hypot(x, y, z), lim = RG * 0.97; if (rr > lim) { x *= lim / rr, y *= lim / rr, z *= lim / rr; const dn = (fv[j] * x + fv[j + 1] * y + fv[j + 2] * z) / lim; fv[j] -= dn * x / lim, fv[j + 1] -= dn * y / lim, fv[j + 2] -= dn * z / lim }
      const hy = hill(x, z) + 0.008; if (y < hy) { y = hy; if (q.lengthSq() < 0.03) (set[i] = 1), fv.fill(0, j, j + 3) }
      fp[j] = x, fp[j + 1] = y, fp[j + 2] = z
    }
  }
  while (simT < 0) step(simT), (simT += DT)

  // ---- input
  const ray = new THREE.Ray(), wp = V()
  const onGlobe = () => { ray.origin.copy(camera.position), ray.direction.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize(); return ray.distanceToPoint(wp.copy(BASE).add(gpos)) < RG * 1.05 }
  let downAt = 0, grab0 = V(), hover = false
  const planeHit = out => { ray.origin.copy(camera.position), ray.direction.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize(); return ray.at((BASE.z - ray.origin.z) / ray.direction.z, out) }
  if (!REC) {
    addEventListener('pointerdown', () => { if (!onGlobe()) return; held = true, (downAt = performance.now()), (lastHit = simT), planeHit(grab0).sub(gpos) })
    addEventListener('pointerup', () => { if (!held) return; held = false, (lastHit = simT); if (performance.now() - downAt < 220) knock.set(r2(-1, 1), r2(0.2, 1), r2(-0.5, 0.5)).multiplyScalar(260) })
  }
  let last = 0
  return (t, p) => {
    if (!REC && pointer.active) {
      if (held) { planeHit(tmp).sub(grab0), target.set(Math.max(-1.2, Math.min(1.2, tmp.x)), Math.max(-0.5, Math.min(0.8, tmp.y)), 0), (lastHit = simT), (document.body.style.cursor = 'grabbing') }
      else { const h = onGlobe(); if (h !== hover) (hover = h), (document.body.style.cursor = h ? 'grab' : '') }
    }
    if (t < simT - 1) simT = t
    let n = 0; while (simT < t && n++ < 30) step(simT), (simT += DT)
    if (simT < t) simT = t
    fg.attributes.position.needsUpdate = true
    if (0) window.__dbg = () => { let a = 0, y = 0; for (let i = 0; i < NF; i++) if (!set[i]) a++, (y += fp[i * 3 + 1]); return [a, (y / Math.max(a, 1)).toFixed(2), slosh.length().toFixed(2), gacc.length().toFixed(1), VX.map(v => v.s.toFixed(2)).join(',')] }
    // the globe rocks on its stand rather than sliding: tilt with the offset, rise a hair
    G.position.copy(BASE).add(tmp.set(gpos.x * 0.35, Math.max(-0.02, gpos.y * 0.3), gpos.z * 0.2)), G.rotation.set(gpos.z * 0.25, 0, -gpos.x * 0.22)
    LAMP.forEach((l, i) => { const fl = 0.9 + 0.06 * Math.sin(t * 5 + l.seed) * Math.sin(t * 3.3 + l.seed) + 0.04 * Math.sin(t * 17 + l.seed); LIu.value[i] = fl, (l.l.intensity = 0.12 * fl) })
    G.updateMatrixWorld(), G.worldToLocal(gBack.material.uniforms.gc.value.copy(camera.position)), gFront.material.uniforms.gc.value.copy(gBack.material.uniforms.gc.value)
    last = t
  }
}, { loop: LOOP, eye: [0, 1.4, 10.5], fog: 0.01, bloom: 0.8, poster: 0.62, parallax: 0.5, blend: 3 })
