// c · ropeway: a gondola lift crossing a gorge in a night snowstorm. The haul rope runs from the valley station over
// three lattice pylons, the middle span hanging a hundred metres above the gorge, up to the mountain station and back;
// seventeen cabins ride it, lit inside (the seventeen lights), swinging in the gusts, lurching as they run over the
// sheave trains on the pylon heads. The storm comes through in waves: snow driven sideways, cloud tearing past the
// pylons, the village lights in the valley floor coming and going.
// What is simulated (240 Hz, the whole loop replayed from its start): the rope's shape in every span is the shape of a
// taut cable under its own weight (6 kg/m) and the cabins in it (800 kg each with their passengers) at the rope's
// tension: a parabola of the rope's weight plus a kink under every cabin, so a span sags deeper as cabins move into it;
// on top of that each span rings in its first mode (string frequency from its length, tension and mass), kicked
// whenever its load changes (a cabin running onto or off a pylon). Each cabin hangs from its grip on a 3.2 m hanger: a
// spherical pendulum driven by its grip's acceleration (the rope's curve over the sheaves, the span's bounce) and by
// the wind on its side (½ρC_dAv², from a gusting storm wind), damped by the hanger's pivot and the air.
// The 17 cabins and the rope speed are set so the line comes round to the same picture after a whole loop.
// Click: a gust, from the direction you're looking.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm1, fbm2, ridged, M, bag, rig, snow, sky, halo, paint } from './kit.js'

const LOOP = 60, HZ = 240, G = 9.81, NCAB = 17, H = 60000, MU = 6, MC = 800, HL = 3.2, ZL = 3.2, RW = 3.2

go('ropeway', ({ scene, camera, renderer }) => {
  camera.far = 3000, camera.updateProjectionMatrix()
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.05)), (scene.environmentIntensity = 0.04), (scene.fog.density = 0.0022), scene.fog.color.set(0x161b28), scene.background.set(0x0b0e16)
  const moon = new THREE.DirectionalLight(0x8a9ad0, 1.1); moon.position.set(-300, 400, 200), scene.add(moon, new THREE.HemisphereLight(0x3a4668, 0x080a10, 0.45))
  sky(scene, { r: 2000, top: 0x05070e, horizon: 0x1a2030, stars: 600 })

  // ---- the mountain: a gorge running north–south (along z), the line crossing it west to east, climbing
  const ground = (x, z) => {
    const gorge = -95 * Math.exp(-(((x + 10 + 18 * Math.sin(z * 0.012)) / 46) ** 2)), slope = x * 0.42 + 40 * smooth((x + 260) / 200) - 40
    return slope + gorge + 46 * ridged(x * 0.004 + 3, z * 0.004, 5) + 6 * fbm2(x * 0.03, z * 0.03) - 20 * smooth((-x - 180) / 120)
  }
  const terrM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })
  {
    const g = new THREE.PlaneGeometry(1600, 1600, 320, 320).rotateX(-Math.PI / 2), p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)))
    g.computeVertexNormals(), paint(g, (c, x, y, z, nx, ny) => { const rock = smooth((0.5 - ny) / 0.15) * (0.6 + 0.4 * fbm2(x * 0.05, z * 0.05)); c.setRGB(0.42, 0.45, 0.52).multiplyScalar(0.85 + 0.25 * fbm2(x * 0.08, z * 0.08)).lerp(new THREE.Color(0.05, 0.05, 0.055).multiplyScalar(0.7 + 0.6 * fbm2(x * 0.2, y * 0.2)), rock * 0.9) })
    scene.add(new THREE.Mesh(g, terrM))
  }
  // firs where the slope allows, instanced
  {
    const pts = []; seed(12)
    for (let i = 0; i < 26000 && pts.length < 7000; i++) {
      const x = rr(-700, 700), z = rr(-700, 700), e = 2, ny = 2 * e / Math.hypot(ground(x + e, z) - ground(x - e, z), 2 * e, ground(x, z + e) - ground(x, z - e))
      if (ny < 0.86 || fbm2(x * 0.01, z * 0.01) < 0.45 || Math.abs(z) < 14) continue
      pts.push([x, ground(x, z), z, rr(0.7, 1.4)])
    }
    const tg = new THREE.ConeGeometry(2.4, 11, 7).translate(0, 5.5, 0); paint(tg, (c, x, y, z, nx, ny) => c.setRGB(0.02, 0.04, 0.03).lerp(new THREE.Color(0.42, 0.44, 0.5), smooth((ny - 0.15) / 0.3) * 0.85))
    const im = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), pts.length)
    pts.forEach(([x, y, z, k], i) => im.setMatrixAt(i, M(x, y - 0.5, z, 0, rr(TAU), 0, k))), scene.add(im)
  }
  // the village in the valley floor (warm windows), far below to the west
  {
    const n = 300, p = new Float32Array(n * 3); seed(4)
    for (let i = 0; i < n; i++) { const x = rr(-560, -380), z = rr(-160, 200) + 0.3 * x; p.set([x, ground(x, z) + rr(1, 6), z], i * 3) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffa858, size: 2.2, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })))
  }

  // ---- the line: stations and pylons (x, height of the sheaves above the ground)
  const SUP = [[-230, 9], [-120, 26], [-46, 34], [52, 30], [150, 22], [240, 9]].map(([x, h]) => ({ x, y: ground(x, 0) + h, h }))
  const XA = SUP[0].x, XB = SUP[SUP.length - 1].x, DX = XB - XA, LT = 2 * DX + 2 * Math.PI * RW
  const VR = (6 * LT) / (NCAB * LOOP)   // six cabin spacings a loop: the same picture after a loop
  const spanOf = x => { for (let i = 0; i < SUP.length - 1; i++) if (x <= SUP[i + 1].x) return i; return SUP.length - 2 }
  // where the loop parameter σ puts a grip: [x, line (+1 up, −1 down), bullwheel angle or null]
  const onLoop = s => {
    s = ((s % LT) + LT) % LT
    if (s < DX) return [XA + s, 1, null]
    s -= DX; if (s < Math.PI * RW) return [XB, 0, s / RW]
    s -= Math.PI * RW; if (s < DX) return [XB - s, -1, null]
    return [XA, 0, Math.PI + (s - DX) / RW]
  }

  // ---- the simulation
  const NSP = SUP.length - 1, mode = [0, 1].map(() => Array.from({ length: NSP }, () => ({ a: 0, w: 0, m0: 0, m1: 0, m2: 0 })))
  const cab = Array.from({ length: NCAB }, (_, k) => ({ s0: (k * LT) / NCAB, th: 0, ph: 0, wt: 0, wp: 0, P: [V(), V(), V()], acc: V() }))
  const wind = t => { const p = ((t % LOOP) + LOOP) % LOOP / LOOP; return 9 + 9 * Math.max(0, Math.sin(TAU * p * 3 + 1)) ** 2 + 6 * (fbm1(p * 12) - 0.5) + 4 * Math.sin(TAU * p * 7) }
  const gust = { v: 0 }
  // the static shape of a span under its weight and the cabins in it, at x
  const loads = [[], []]
  const staticY = (line, i, x) => {
    const a = SUP[i], b = SUP[i + 1], L = b.x - a.x, u = x - a.x
    let y = a.y + ((b.y - a.y) * u) / L - (MU * G * u * (L - u)) / (2 * H)
    for (const xk of loads[line === 1 ? 0 : 1]) { if (xk <= a.x || xk >= b.x) continue; const uk = xk - a.x; y -= (MC * G * (u < uk ? u * (L - uk) : uk * (L - u))) / (H * L) }
    return y
  }
  const ropeY = (line, x) => { const i = spanOf(x), a = SUP[i], b = SUP[i + 1], md = mode[line === 1 ? 0 : 1][i]; return staticY(line, i, x) + md.a * Math.sin((Math.PI * (x - a.x)) / (b.x - a.x)) }
  const gripAt = (s, o) => { const [x, line, ang] = onLoop(s); if (ang !== null) return o.set(x + (x === XB ? 1 : -1) * Math.sin(ang) * RW, SUP[x === XB ? NSP : 0].y, Math.cos(ang) * RW * (x === XB ? 1 : -1)); return o.set(x, ropeY(line, x), line * RW) }
  let simT = 0
  const step = (t, dt) => {
    loads[0].length = loads[1].length = 0
    cab.forEach(c => { const [x, line] = onLoop(c.s0 + VR * t); if (line) loads[line === 1 ? 0 : 1].push(x) })
    // each span rings: its first mode, kicked by the change in how far its middle hangs (the load moving)
    mode.forEach((L, li) => L.forEach((md, i) => {
      const a = SUP[i], b = SUP[i + 1], len = b.x - a.x, m = staticY(li ? -1 : 1, i, (a.x + b.x) / 2)
      md.m2 = md.m1, (md.m1 = md.m0), (md.m0 = m)
      const forcing = md.m2 !== 0 ? -(md.m0 - 2 * md.m1 + md.m2) / (dt * dt) : 0, om = (Math.PI / len) * Math.sqrt(H / (MU + (MC * 1.5) / len))
      md.w += (-om * om * md.a - 2 * 0.04 * om * md.w + 0.8 * forcing) * dt, (md.a += md.w * dt)
    }))
    // the cabins: the grip's acceleration from its last positions; the hanger a pendulum along the line and across it
    const wv = wind(t) + gust.v, Fw = 0.5 * 1.25 * 1.1 * 6 * wv * Math.abs(wv) / MC
    cab.forEach((c, k) => {
      const P0 = gripAt(c.s0 + VR * t, c.P[2]); c.P.unshift(c.P.pop())
      if (t > 2 * dt || c.P[2].lengthSq() > 0) c.acc.copy(c.P[0]).addScaledVector(c.P[1], -2).add(c.P[2]).divideScalar(dt * dt).clampLength(0, 30); else c.acc.set(0, 0, 0)
      const [x, line] = onLoop(c.s0 + VR * t), dir = line || 0, ax = c.acc.x * (dir || 1), az = c.acc.z, gy = G + c.acc.y
      c.wt += (-(gy / HL) * Math.sin(c.th) - (ax / HL) * Math.cos(c.th) - 0.35 * c.wt) * dt, (c.th += c.wt * dt)
      c.wp += (-(gy / HL) * Math.sin(c.ph) - ((az - Fw * (0.8 + 0.4 * hash(k))) / HL) * Math.cos(c.ph) - 0.3 * c.wp) * dt, (c.ph += c.wp * dt)
    })
    gust.v *= Math.exp(-dt / 3)
  }
  // settle into the loop's own rhythm, keep the state at the loop's start
  //   (three loops on, each cabin is where the one SH places behind it started, so the states are handed along)
  const PRE = 3, SH = (PRE * 6) % NCAB
  { for (let k = 0; k < PRE * LOOP * HZ; k++) step(k / HZ, 1 / HZ) }
  const S0 = JSON.stringify({ mode, cab: cab.map((_, k) => { const c = cab[(((k - SH) % NCAB) + NCAB) % NCAB]; return [c.th, c.ph, c.wt, c.wp, c.P.map(v => v.toArray())] }) })
  const restore = () => { const s = JSON.parse(S0); s.mode.forEach((L, li) => L.forEach((m, i) => Object.assign(mode[li][i], m))); cab.forEach((c, i) => { [c.th, c.ph, c.wt, c.wp] = s.cab[i]; s.cab[i][4].forEach((a, j) => c.P[j].fromArray(a)) }), (simT = 0) }
  restore()

  // ---- the stations and pylons
  const steelM = new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.5, metalness: 0.7 }), concM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
  const B = bag()
  SUP.slice(1, -1).forEach(s => {
    const y0 = ground(s.x, 0) - 1, h = s.y - y0 - 1.2, legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]]
    for (const [a, b] of legs) { const top = V(a * 0.8, h, b * 0.8), bot = V(a * 2.6, 0, b * 2.6), d = top.clone().sub(bot); B.add(new THREE.CylinderGeometry(0.16, 0.2, d.length(), 6).translate(0, d.length() / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())), steelM, M(s.x + bot.x, y0, bot.z)) }
    // the lattice: X-bracing on every face, every few metres
    for (let y = 0; y < h - 2; y += 3.2) { const w0 = lerp(2.6, 0.8, y / h), w1 = lerp(2.6, 0.8, (y + 3.2) / h); for (const [f, ax] of [[1, 0], [-1, 0], [1, 1], [-1, 1]]) for (const sg of [-1, 1]) { const A = V(sg * w0, y, f * w0), Bq = V(-sg * w1, y + 3.2, f * w1); if (ax) (A.x = f * w0), (A.z = sg * w0), (Bq.x = f * w1), (Bq.z = -sg * w1); const d = Bq.clone().sub(A); B.add(new THREE.CylinderGeometry(0.05, 0.05, d.length(), 4).translate(0, d.length() / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())), steelM, M(s.x + A.x, y0 + A.y, A.z)) } }
    // the head: a crossarm, two sheave trains (eight wheels each) and a ladder platform
    B.add(new THREE.BoxGeometry(1.2, 0.6, 2 * RW + 2), steelM, M(s.x, s.y - 0.9, 0))
    for (const z of [-RW, RW]) { B.add(new THREE.BoxGeometry(5, 0.3, 0.3), steelM, M(s.x, s.y - 0.45, z)); for (let k = 0; k < 8; k++) B.add(new THREE.CylinderGeometry(0.25, 0.25, 0.12, 12).rotateX(Math.PI / 2), steelM, M(s.x - 2.2 + k * 0.63, s.y - 0.25 - 0.06 * Math.cos((k - 3.5) * 0.4), z)) }
  })
  for (const s of [SUP[0], SUP[SUP.length - 1]]) {
    const y0 = ground(s.x, 0), dx = s === SUP[0] ? -1 : 1
    B.add(paint(new THREE.BoxGeometry(22, 12, 16), (c, x, y, z, nx, ny) => c.setRGB(0.18, 0.18, 0.2).lerp(new THREE.Color(0.45, 0.47, 0.55), smooth((ny - 0.5) / 0.3))), concM, M(s.x + dx * 9, y0 + 4, 0))
    B.add(new THREE.CylinderGeometry(RW + 0.3, RW + 0.3, 0.4, 40), steelM, M(s.x, s.y + 0.3, 0))
  }
  B.build(scene)

  // ---- the rope: thin cylinders, segment by segment, along the shape of every span (and round the bullwheels)
  const NSEG = 520, ropeIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 5).translate(0, 0.5, 0).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.4, metalness: 0.8 }), NSEG)
  ropeIM.frustumCulled = false, scene.add(ropeIM)
  // ---- the cabins: rounded, big windows, a roof with snow, the hanger up to the grip; lit inside
  const cabGeo = (() => {
    const K = []
    const body = new THREE.BoxGeometry(2.1, 2.1, 1.7, 6, 6, 6), p = body.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x / 1.05, z / 0.85); p.setXYZ(i, x * (1 - 0.12 * (y / 1.05) ** 2), y, z * (1 - 0.1 * (y / 1.05) ** 2)) }
    body.computeVertexNormals(); paint(body, (c, x, y, z) => { const win = y > -0.1 && y < 0.85 && (Math.abs(x) < 0.9 || Math.abs(z) < 0.72) && !(Math.abs(x) > 0.3 && Math.abs(x) < 0.36) ; c.set(win ? 0xffb868 : y < -0.6 ? 0x8b1a1a : 0xb52424) })
    K.push(body.translate(0, -HL - 0.95, 0))
    const roof = new THREE.SphereGeometry(1.2, 16, 8, 0, TAU, 0, Math.PI / 2).scale(1, 0.28, 0.82); paint(roof, c => c.setRGB(0.55, 0.57, 0.64)); K.push(roof.translate(0, -HL + 0.1, 0))
    const hang = new THREE.CylinderGeometry(0.06, 0.06, HL, 6).translate(0, -HL / 2, 0); paint(hang, c => c.setRGB(0.3, 0.3, 0.32)); K.push(hang)
    const grip = new THREE.BoxGeometry(0.6, 0.35, 0.35); paint(grip, c => c.setRGB(0.25, 0.25, 0.28)); K.push(grip)
    return K
  })()
  const cabMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 })
  cabMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * step(.6, vColor.r - vColor.b) * step(.4, vColor.g) * 1.4;') }
  cabMat.customProgramCacheKey = () => 'cab17'
  const cabs = cab.map(() => {
    const g = new THREE.Group(), sw = new THREE.Group(); g.add(sw), scene.add(g)
    const K = bag(); cabGeo.forEach(q => K.add(q.clone(), cabMat)); K.build(sw)
    const L = new THREE.PointLight(0xffb060, 30, 0, 2); L.position.y = -HL - 0.8, sw.add(L)
    const hl = halo(0xffb060, 7, 0.35); hl.position.y = -HL - 0.9, sw.add(hl)
    return { g, sw, L }
  })

  // ---- the storm: driven snow (two scales), cloud tearing through the gorge
  snow(scene, { n: 40000, box: [-60, 60, 0, 50, -60, 60], follow: true, size: 0.045, falls: 3, wind: 3.5 })
  const cloudM = new THREE.ShaderMaterial({
    uniforms: { time: U.time, phase: U.phase },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float phase; varying vec3 vW; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
      float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 7.; a *= .5; } return s; }
      void main(){ vec2 p = vW.xz * .006 + vec2(phase * 6., phase * -2.); float n = fbm(p) * fbm(p * 1.7 + 3.); float a = smoothstep(.2, .45, n) * .45 * smoothstep(1900., 300., length(vW.xz - cameraPosition.xz));
        gl_FragColor = vec4(vec3(.13, .14, .18) + vec3(.1, .07, .04) * n, a); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  })
  for (const y of [40, 75, 120, 190]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), cloudM); c.position.y = y, scene.add(c) }

  const ray = new THREE.Raycaster()
  if (!REC) renderer.domElement.addEventListener('pointerdown', () => { if (pointer.active) gust.v += 14 })

  // the camera: riding alongside a cabin over the gorge, at a pylon head, from the gorge floor, from across the valley
  const tmp = V(), rp = [V(), V()]
  const cam = rig([
    { p: [-20, 70, 70], l: [-20, 20, 0], w: 1.2, hold: 0.3 },
    { p: [-40, 48, 16], l: [10, 40, 0], w: 1 },
    { p: [-14, -22, 34], l: [-10, 40, 0], w: 1.2, hold: 0.3 },
    { p: [60, 36, -20], l: [-30, 30, 0], w: 1 },
    { p: [-330, 60, 240], l: [20, 50, 0], w: 1.3 },
  ], { mouse: 0.4 })

  const mI = new THREE.Matrix4(), q = new THREE.Quaternion(), Z = V(0, 0, 1)
  return t => {
    cam(camera, U.phase.value)
    if (t < simT - 0.5 || (REC && t < simT)) restore()
    while (simT < t) step(simT, 1 / HZ), (simT += 1 / HZ)
    // the rope
    let k = 0
    const seg = (a, b) => { const d = b.clone().sub(a), l = d.length(); q.setFromUnitVectors(Z, d.divideScalar(l)); mI.compose(a, q, V(1, 1, l)); ropeIM.setMatrixAt(k++, mI) }
    const per = (NSEG - 40) / 2
    for (const line of [1, -1]) for (let i = 0; i < per; i++) { const x0 = XA + (i / per) * DX, x1 = XA + ((i + 1) / per) * DX; seg(V(x0, ropeY(line, x0), line * RW), V(x1, ropeY(line, x1), line * RW)) }
    for (const [x, y, s] of [[XB, SUP[NSP].y, 1], [XA, SUP[0].y, -1]]) for (let i = 0; i < 20; i++) { const a0 = (i / 20) * Math.PI, a1 = ((i + 1) / 20) * Math.PI; seg(V(x + s * Math.sin(a0) * RW, y, s * Math.cos(a0) * RW), V(x + s * Math.sin(a1) * RW, y, s * Math.cos(a1) * RW)) }
    ropeIM.instanceMatrix.needsUpdate = true
    // the cabins
    cab.forEach((c, i) => {
      const P = gripAt(c.s0 + VR * t, tmp), [x, line] = onLoop(c.s0 + VR * t), C2 = cabs[i]
      C2.g.position.copy(P), C2.g.rotation.y = line === -1 ? Math.PI : 0
      C2.sw.rotation.set(c.ph * (line === -1 ? -1 : 1), 0, -c.th)
      C2.L.intensity = 30 * (0.95 + 0.05 * Math.sin(t * 3 + i))
    })
  }
}, { loop: LOOP, eye: [-20, 70, 70], fog: 0.0022, bloom: 0.55, parallax: 0, poster: 0.3 })
