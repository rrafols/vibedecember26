// d · drift: a ground blizzard on a moorland road at night. The sky is clear (a low moon, stars) but a gale is lifting the
// snow that's already down and moving it: across the fields, over the dry-stone walls, through the gate, round the stone
// barn and the hawthorns, and down into the road, where a car has been left. Sixteen snow poles mark the road's west verge,
// each with a small lamp on top: the sixteen lights, still standing when the road itself has gone under.
// How it works: wind transport of snow on the GPU over a 96 m heightfield (384² cells, a fixed 1/30 s step). Each step a
// wind pass works out the wind over every cell from the terrain plus the snow plus the obstacles: a shelter angle marched
// upwind (Winstral's Sx: in the lee of a wall or the barn the wind drops away, with a weak reverse eddy close behind),
// stagnation on windward faces, speed-up over crests and round corners, flow turned aside by rising ground, hawthorns
// and the gate as porous drag, and gust cells carried along with the wind. Then a transport pass: blowing snow is a mass
// per cell, advected semi-Lagrangian downwind; where it carries less than the wind's capacity (∝ u² − u_t²) it picks snow
// up, where more it drops it, so drifts grow in the lee, cornices push out over the road and crests and gaps scour.
// The threshold u_t rises as exposed snow is wind-packed (a glazed crust that resists), and falls again under fresh
// deposit; steep faces slump past a cohesive angle of repose. The same wind drives 40k streamers (saltating grains that
// hop low, a few in suspension) drawn as short streaks wherever snow is actually moving, and six terrain-hugging shells
// of ground-blizzard haze whose density is the blowing-snow flux. The snow is drawn from the sim: sastrugi carved along
// the wind on scoured glaze (specular, bluish), ripples and sparkle on fresh powder, the road's tarmac where it's swept
// bare, moon shadows marched through the heightfield, and the sixteen lamps glowing in the snow and the drift haze.
// The gale veers and gusts on a loop; the recording crossfades its tail into its head.
// Click the ground: the wind swings round to blow from there, with a hard gust, and the drifts re-form.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm2, M, bag, rig, halo, sky, paint } from './kit.js'

const NL = 16, LOOP = 48, N = 384, D = 96, CELL = D / N, DT = 1 / 30, PW = 256, PH = 160

go('drift', ({ scene, camera, renderer }) => {
  camera.far = 420, camera.updateProjectionMatrix()
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.1)), (scene.environmentIntensity = 0.1)
  const fogC = new THREE.Color(0x0e1626).lerp(new THREE.Color(C.haze), 0.05)
  scene.fog = new THREE.FogExp2(fogC, 0.0135)
  const moonDir = V(-0.57, 0.19, -0.8).normalize()
  const moonL = new THREE.DirectionalLight(0xb4c0ff, 0.9); moonL.position.copy(moonDir).multiplyScalar(60), scene.add(moonL, new THREE.HemisphereLight(0x50607a, 0x181c28, 0.5))
  sky(scene, { r: 300, top: 0x01030a, horizon: fogC.getHex(), glow: 0x1c2440, gdir: [moonDir.x, 0.3, moonDir.z], stars: 2600 })
  { const mp = moonDir.clone().multiplyScalar(270), md = new THREE.Mesh(new THREE.CircleGeometry(4.2, 40), new THREE.MeshBasicMaterial({ color: 0xe8ecff, fog: false })); md.position.copy(mp), md.lookAt(0, 0, 0), scene.add(md); const mh = halo(0xc8d4ff, 24, 0.5); mh.position.copy(mp), (mh.material.fog = false), scene.add(mh) }

  // ---- the land: moor rising to the west, a road in a shallow cut curving north through it
  const xr = z => 4.5 * Math.sin(z * 0.045 + 0.6) + 1.8 * Math.sin(z * 0.11 - 0.4)
  const moor = (x, z) => 2.8 * (fbm2(x * 0.025 + 3, z * 0.025) - 0.5) + 0.35 * (fbm2(x * 0.1, z * 0.1) - 0.5) + 1.6 * smooth((-x - 18) / 40)
  const Bf = (x, z) => { const d = Math.abs(x - xr(z)), r = Math.hypot(x, z); const far = 7 * smooth((r - 70) / 110) * (0.4 + fbm2(x * 0.012, z * 0.012)); return lerp(moor(x, z), moor(xr(z), z) - 0.3, 1 - smooth((d - 2.6) / 2.2)) + far }
  const wxy = i => ((i + 0.5) / N) * D - D / 2

  // ---- the obstacles, rasterised into the static ground texture: R ground, G solid height (walls, barn, car),
  //      B porous drag (hawthorns, gate), A road
  const G = new Float32Array(N * N * 4), S = new Float32Array(N * N * 4)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = wxy(i), z = wxy(j), k = (j * N + i) * 4, d = Math.abs(x - xr(z)); G[k] = Bf(x, z), (G[k + 3] = 1 - smooth((d - 2.4) / 0.4)) }
  const stamp = (x, z, r, f) => { const i0 = Math.floor(((x - r) / D + 0.5) * N), i1 = Math.ceil(((x + r) / D + 0.5) * N), j0 = Math.floor(((z - r) / D + 0.5) * N), j1 = Math.ceil(((z + r) / D + 0.5) * N); for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) f((j * N + i) * 4, wxy(i) - x, wxy(j) - z) }
  const solid = (k, h) => (G[k + 1] = Math.max(G[k + 1], h)), porous = (k, h) => (G[k + 2] = Math.max(G[k + 2], h))

  const LP = Array.from({ length: NL }, () => V()), LC = new THREE.Color(C.accent)
  const LU = { lampP: { value: LP }, lampC: { value: LC } }
  // the sixteen lamps light the meshes too: added straight into the standard materials
  const lampify = m => { m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, LU)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 lampP[16]; uniform vec3 lampC;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        for (int i = 0; i < 16; i++) { vec3 Lv = (viewMatrix * vec4(lampP[i], 1.)).xyz + vViewPosition; float d2 = dot(Lv, Lv); reflectedLight.directDiffuse += diffuseColor.rgb * lampC * max(dot(normal, Lv * inversesqrt(d2)), 0.) * .6 / (.6 + d2); }`)
    }, (m.customProgramCacheKey = () => 'lamp16'); return m }

  const stoneM = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }))
  const woodM = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))
  const carM = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, envMapIntensity: 0.05 }))
  const glassM = lampify(new THREE.MeshStandardMaterial({ color: 0x05070c, roughness: 0.45, metalness: 0, envMapIntensity: 0.05 }))
  const snowCap = new THREE.Color(0x5c6478), tc = new THREE.Color()
  const capped = (g, base, k = 0.6) => paint(g, (c, x, y, z, nx, ny) => c.copy(base).lerp(snowCap, smooth((ny - k) / 0.25)))
  const B = bag()

  // dry-stone walls: coursed stones, through-stones and a cope of upright slabs, following the ground
  const wall = pts => {
    for (let s = 0; s < pts.length - 1; s++) {
      const [ax, az] = pts[s], [bx, bz] = pts[s + 1], L = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax)
      for (let u = 0; u <= L; u += 0.1) stamp(ax + ((bx - ax) * u) / L, az + ((bz - az) * u) / L, 0.34, (k, dx, dz) => Math.hypot(dx, dz) < 0.34 && solid(k, 1.3))
      for (let r = 0; r < 4; r++) {
        const n = Math.max(1, Math.round(L / 0.42)), wd = 0.66 - r * 0.07
        for (let q = 0; q < n; q++) {
          const u = Math.min(L, ((q + 0.5 + (r % 2) * 0.45) / n) * L), x = ax + ((bx - ax) * u) / L, z = az + ((bz - az) * u) / L
          tc.setRGB(0.07, 0.07, 0.08).lerp(new THREE.Color(0.1, 0.085, 0.07), rr()).multiplyScalar(rr(0.75, 1.15))
          const col = tc.clone(); B.add(paint(new THREE.IcosahedronGeometry(0.5, 0).scale((L / n) * rr(1.05, 1.25), rr(0.26, 0.34), wd * rr(0.95, 1.1)), (c, x, y, z, nx, ny) => c.copy(col).lerp(snowCap, (r === 3 ? 0.5 : 0.18) * smooth((ny - 0.7) / 0.25))), stoneM, M(x, Bf(x, z) + 0.13 + r * 0.25, z, -ang + rr(-0.08, 0.08), rr(-0.05, 0.05), rr(-0.06, 0.06)))
        }
      }
      const nc = Math.round(L / 0.15)
      for (let q = 0; q < nc; q++) { const u = ((q + 0.5) / nc) * L, x = ax + ((bx - ax) * u) / L, z = az + ((bz - az) * u) / L, h = rr(0.24, 0.34); tc.setRGB(0.13, 0.13, 0.145).multiplyScalar(rr(0.8, 1.2)); B.add(paint(new THREE.BoxGeometry(0.15, h, 0.44), (c, x, y, z, nx, ny) => c.copy(tc).lerp(snowCap, 0.45 * smooth((ny - 0.5) / 0.3))), stoneM, M(x, Bf(x, z) + 1.0 + h / 2, z, -ang + rr(-0.06, 0.06), 0, rr(-0.18, 0.18))) }
    }
  }
  seed(16)
  const along = (off, z0, z1, gaps) => { const out = []; let cur = []; for (let z = z0; z >= z1 - 0.01; z -= 1.5) { const g = gaps.some(([a, b]) => z < a && z > b); if (g) { cur.length > 1 && out.push(cur), (cur = []) } else cur.push([xr(z) + off, z]) } cur.length > 1 && out.push(cur); return out }
  along(-4.8, 47, -47, [[1.6, -1.6], [-24, -29]]).forEach(wall)
  along(5, 47, -47, [[14, 10.5]]).forEach(wall)
  wall([[xr(19) - 4.8, 19], [-20, 20.5], [-33, 18], [-47, 19.5]])
  wall([[xr(-13) - 4.8, -13], [-18, -15], [-30, -12.5], [-47, -16]])
  wall([[xr(-36) + 5, -36], [24, -34], [47, -38]])

  // the barn: stone walls, a slate roof (scoured on the windward slope, snow on the lee), a door on the lee side
  const BX = -15, BZ = 3, BW = 5.6, BL = 10, BE = 3.0, BR = 1.7
  {
    const by = Bf(BX, BZ) - 0.3
    B.add(paint(new THREE.BoxGeometry(BW, BE + 0.3, BL), (c, x, y, z) => c.setRGB(0.2, 0.19, 0.19).multiplyScalar(0.8 + 0.35 * hash(Math.floor(y * 3.5) * 17 + Math.floor((x + z) * 2.2 + (Math.floor(y * 3.5) % 2) * 0.5)))), stoneM, M(BX, by + (BE + 0.3) / 2, BZ))
    const gab = new THREE.Shape([new THREE.Vector2(-BW / 2, 0), new THREE.Vector2(BW / 2, 0), new THREE.Vector2(0, BR)])
    for (const s of [-1, 1]) B.add(paint(new THREE.ShapeGeometry(gab), c => c.setRGB(0.19, 0.18, 0.18)), stoneM, M(BX, by + BE + 0.3, BZ + (s * BL) / 2, s > 0 ? 0 : Math.PI))
    const sl = Math.hypot(BW / 2, BR) + 0.35, pa = Math.atan2(BR, BW / 2)
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(sl, 0.14, BL + 0.6)
      paint(g, (c, x, y, z, nx, ny) => { const up = ny > 0.5, lee = s > 0; c.setRGB(0.11, 0.12, 0.14); if (up) c.lerp(snowCap, lee ? 0.92 : 0.25 + 0.5 * smooth(fbm2(x * 3 + s, z * 0.8) * 2 - 0.8)) })
      B.add(g, stoneM, M(BX + s * (BW / 4 + 0.05), by + BE + 0.3 + BR / 2 + 0.02, BZ, 0, 0, -s * pa))
    }
    B.add(paint(new THREE.BoxGeometry(0.12, 2.2, 2.4), c => c.setRGB(0.07, 0.055, 0.045)), woodM, M(BX + BW / 2 + 0.03, by + 1.1, BZ + 1.5))
    stamp(BX, BZ, 6, (k, dx, dz) => Math.abs(dx) < BW / 2 + 0.1 && Math.abs(dz) < BL / 2 + 0.1 && solid(k, Bf(BX, BZ) - G[k] - 0.3 + BE + 0.3 + BR * (1 - Math.abs(dx) / (BW / 2))))
  }

  // the gate in the west wall: five bars and a brace, hung between two stone gateposts
  {
    const z0 = 1.6, z1 = -1.6, gx = z => xr(z) - 4.8, wd = (c => c.setRGB(0.16, 0.13, 0.1))
    for (const z of [z0, z1]) B.add(capped(new THREE.BoxGeometry(0.45, 1.5, 0.45), new THREE.Color(0.22, 0.21, 0.22)), stoneM, M(gx(z), Bf(gx(z), z) + 0.75, z))
    const cx = gx(0), cy = Bf(cx, 0), L = Math.hypot(gx(z0) - gx(z1), z0 - z1) - 0.5, ry = Math.atan2(gx(z0) - gx(z1), z0 - z1)
    for (let b = 0; b < 5; b++) B.add(capped(new THREE.BoxGeometry(0.06, 0.09, L), new THREE.Color(0.16, 0.13, 0.1), 0.8), woodM, M(cx, cy + 0.3 + b * 0.2, 0, ry))
    B.add(paint(new THREE.BoxGeometry(0.06, 0.08, Math.hypot(L, 0.8)), wd), woodM, M(cx, cy + 0.7, 0, ry, Math.atan2(0.8, L)))
    for (let u = -1.3; u <= 1.3; u += 0.1) stamp(xr(u) - 4.8, u, 0.3, k => porous(k, 0.75))
  }

  // hawthorns, flagged by the prevailing wind: branches lean and reach downwind (east)
  const barkM = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
  const TREES = [[-9, 26, 1.1], [-24, -22, 1.3], [10, -9, 1], [11, 31, 0.9], [-7, -36, 1.2], [-29, 9, 1]]
  {
    const up = V(0, 1, 0), lean = V(1, 0, -0.2).normalize(), q = new THREE.Quaternion(), bark = new THREE.Color(0.1, 0.085, 0.075)
    const branch = (p, dir, len, r, d) => {
      const g = new THREE.CylinderGeometry(r * 0.68, r, len, 5).translate(0, len / 2, 0); capped(g, bark, 0.45)
      q.setFromUnitVectors(up, dir); B.add(g, barkM, new THREE.Matrix4().compose(p, q, V(1, 1, 1)))
      if (d === 0) return
      const e = p.clone().addScaledVector(dir, len), n = d > 2 ? 2 : 3
      for (let i = 0; i < n; i++) { const nd = dir.clone().add(V(rr(-0.8, 0.8), rr(-0.25, 0.45), rr(-0.8, 0.8))).addScaledVector(lean, 0.9).normalize(); branch(e.clone().addScaledVector(dir, -len * rr(0, 0.3)), nd, len * rr(0.6, 0.8), r * 0.62, d - 1) }
    }
    for (const [x, z, s] of TREES) {
      branch(V(x, Bf(x, z) - 0.2, z), V(0.5, 1, -0.1).normalize(), 1.3 * s, 0.16 * s, 4)
      stamp(x + 1.1, z, 3.4 * s, (k, dx, dz) => porous(k, 1.5 * clamp(1 - Math.hypot(dx * 0.8, dz) / (2.6 * s))))
    }
  }

  // a car left in the road, half in the west lane; it will go under
  {
    const z = 7, x = xr(z) - 0.9, ry = Math.atan2(xr(z + 0.5) - xr(z - 0.5), 1), y = Bf(x, z), body = new THREE.Color(0.035, 0.045, 0.05)
    const g = new THREE.Group(); g.position.set(x, y, z), (g.rotation.y = ry)
    const add = (geo, m, mat) => { geo.applyMatrix4(mat); return geo }
    // a small hatchback: its side profile extruded across, the glass a slightly wider extrusion of the cabin
    const ext = (pts, w) => { const sh = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v))); return new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -w / 2).rotateY(Math.PI / 2) }
    const parts = [[capped(ext([[-2, 0.3], [2, 0.3], [2.05, 0.72], [1.25, 0.92], [0.45, 1.42], [-1.45, 1.47], [-1.98, 1.05]], 1.62), body, 0.75), carM, M()],
      [ext([[1.12, 0.97], [0.47, 1.36], [-1.4, 1.41], [-1.88, 1.04]], 1.68), glassM, M(0, 0.005, 0)]]
    for (const s of [-1, 1]) for (const t of [-1, 1]) parts.push([paint(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 14).rotateZ(Math.PI / 2), c => c.setRGB(0.03, 0.03, 0.035)), carM, M(s * 0.8, 0.33, t * 1.35)])
    parts.push([paint(new THREE.BoxGeometry(1.45, 0.12, 1.7), c => c.copy(snowCap)), stoneM, M(0, 1.52, -0.5, 0, 0.03)])
    g.updateMatrixWorld()
    for (const [geo, m, mat] of parts) B.add(add(geo, m, mat), m, g.matrixWorld)
    stamp(x, z, 3, (k, dx, dz) => { const c = Math.cos(ry), s = Math.sin(ry), lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) < 0.95 && Math.abs(lz) < 2.1) solid(k, Math.abs(lz + 0.25) < 1.2 ? 1.55 : 0.98) })
  }

  // the sixteen snow poles along the west verge, each with its lamp
  const poleM = lampify(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }))
  const bulbM = new THREE.MeshBasicMaterial({ color: LC.clone().multiplyScalar(5), fog: false })
  for (let i = 0; i < NL; i++) {
    const z = 30 - i * 4.5, x = xr(z) - 3.1, y = Bf(x, z) - 0.2
    B.add(paint(new THREE.CylinderGeometry(0.035, 0.045, 2.55, 7), (c, px, py) => c.setRGB(...(py > 0.75 && py < 1.0 ? [0.5, 0.09, 0.08] : [0.06, 0.06, 0.07]))), poleM, M(x, y + 1.275, z))
    B.add(paint(new THREE.CylinderGeometry(0.07, 0.06, 0.1, 10), c => c.setRGB(0.07, 0.07, 0.08)), poleM, M(x, y + 2.6, z))
    B.add(new THREE.SphereGeometry(0.06, 12, 8), bulbM, M(x, y + 2.7, z))
    LP[i].set(x, y + 2.7, z)
    const h = halo(LC, 1.5, 0.85); h.position.copy(LP[i]), scene.add(h)
    const h2 = halo(LC, 5, 0.16); h2.position.copy(LP[i]), scene.add(h2)
  }
  B.build(scene, { cast: false, receive: false })

  // the snow already down: even on the fields, thin on the ploughed road, the plough's banks along its edges
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = wxy(i), z = wxy(j), k = (j * N + i) * 4, d = Math.abs(x - xr(z))
    S[k] = lerp(0.55 + 0.25 * fbm2(x * 0.08, z * 0.08), 0.04, G[k + 3]) + 0.45 * Math.exp(-(((d - 3.1) / 0.5) ** 2)), (S[k + 2] = 0.35), (S[k + 3] = 0.3)
  }
  const dtex = (a, w, h, lin) => { const t = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; t.needsUpdate = true; return t }
  const gTex = dtex(G, N, N, true), sInit = dtex(S, N, N, true)
  const rt = (w, h, lin) => new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: lin ? THREE.LinearFilter : THREE.NearestFilter, magFilter: lin ? THREE.LinearFilter : THREE.NearestFilter, depthBuffer: false })
  let sA = rt(N, N, true), sB = rt(N, N, true), pA = rt(PW, PH, false), pB = rt(PW, PH, false)
  const s0 = rt(N, N, true), wRT = rt(N, N, true)
  const P = new Float32Array(PW * PH * 4); seed(5); for (let i = 0; i < PW * PH; i++) P.set([rr(-D / 2, D / 2), rr(-D / 2, D / 2), rr(), 0], i * 4)
  const pInit = dtex(P, PW, PH, false)

  // ---- the GPU passes
  const SU = { tS: { value: null }, tG: { value: gTex }, tW: { value: wRT.texture }, tP: { value: null }, tS0: { value: s0.texture }, D: { value: D }, NN: { value: N },
    wdir: { value: new THREE.Vector2(1, 0) }, goff: { value: new THREE.Vector2() }, U0: { value: 10 }, dt: { value: DT }, frame: { value: 0 }, focus: { value: new THREE.Vector2(0, 5) },
    relax: { value: 0.0025 }, ...LU, moonDir: { value: moonDir }, moonCol: { value: new THREE.Color(0.75, 0.8, 1.05) }, skyCol: { value: new THREE.Color(C.haze).multiplyScalar(0.05).lerp(new THREE.Color(0.02, 0.025, 0.05), 0.5) },
    fogC: { value: fogC }, fogD: { value: 0.0135 }, time: U.time }
  const COMMON = `uniform sampler2D tS, tG, tW, tP, tS0; uniform float D, NN, dt, frame, relax, U0; uniform vec2 wdir, goff, focus;
    vec2 w2uv(vec2 p){ return p / D + .5; }
    float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hsh(i), hsh(i + vec2(1., 0.)), f.x), mix(hsh(i + vec2(0., 1.)), hsh(i + 1.), f.x), f.y); }
    bool inDom(vec2 uv){ return uv.x > 0. && uv.x < 1. && uv.y > 0. && uv.y < 1.; }
    float Hw(vec2 uv){ vec4 g = texture2D(tG, uv); return g.x + max(g.y, texture2D(tS, uv).x) + .6 * g.z; }  // the surface the wind sees
  `
  const QV = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`
  const pm = (fs, u = SU) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: QV, fragmentShader: COMMON + 'varying vec2 vUv;\n' + fs, depthTest: false, depthWrite: false })
  const copyU = { src: { value: null } }, copyM = new THREE.ShaderMaterial({ uniforms: copyU, vertexShader: QV, fragmentShader: `uniform sampler2D src; varying vec2 vUv; void main(){ gl_FragColor = texture2D(src, vUv); }`, depthTest: false, depthWrite: false })

  // wind over every cell
  const windM = pm(`void main(){
    vec2 uv = vUv, w = wdir; float h0 = Hw(uv), sx = -1., sd = -1.;
    for (int i = 1; i <= 22; i++) { float d = .35 * float(i) * (1. + .08 * float(i)); sx = max(sx, (Hw(uv - w * d / D) - h0) / d); }
    for (int i = 1; i <= 6; i++) { float d = .4 * float(i); sd = max(sd, (Hw(uv + w * d / D) - h0) / d); }
    float e = 1.2 / D; vec2 gr = vec2(Hw(uv + vec2(e, 0.)) - Hw(uv - vec2(e, 0.)), Hw(uv + vec2(0., e)) - Hw(uv - vec2(0., e))) / 2.4;
    vec2 perp = gr - dot(gr, w) * w; float up = dot(gr, w);
    vec4 g = texture2D(tG, uv);
    float f = mix(1.2, 1., smoothstep(-.2, 0., sx));       // exposed crest
    f *= 1. - .93 * smoothstep(.02, .3, sx);               // lee
    f *= 1. - .6 * smoothstep(.12, .6, sd);                // windward stagnation
    f *= 1. + .5 * clamp(up, -.4, .6);                     // up a slope
    f *= 1. + .35 * min(length(perp), 1.5);                // round a corner
    f *= 1. - .55 * smoothstep(0., 1., g.z);               // through a hawthorn or the gate
    vec2 p = (uv - .5) * D;
    f *= .55 + .9 * (vn(p * .07 - goff * .07) * .65 + vn(p * .19 - goff * .19 + 9.) * .35);   // gust cells, carried on the wind
    vec2 dir = normalize(w - .7 * perp + 1e-5);
    vec2 u = dir * U0 * f - w * U0 * .22 * smoothstep(.3, .7, sx);   // and a weak eddy back towards the wall close behind it
    gl_FragColor = vec4(u, length(u), sx);
  }`)
  // snow transport: saltation/suspension mass advected downwind, eroding below capacity, depositing above it
  const tranM = pm(`void main(){
    vec2 uv = vUv, tx = vec2(1. / NN); float cell = D / NN;
    vec4 s = texture2D(tS, uv), g = texture2D(tG, uv), wv = texture2D(tW, uv);
    vec2 adv = .6 * (.65 * wv.xy + .35 * wdir * U0), back = uv - adv * dt / D;
    float ut0 = 4.6, capIn = .00055 * max(0., U0 * U0 * .9 - ut0 * ut0) * .85;
    float Ma = inDom(back) ? texture2D(tS, back).y : capIn;
    vec4 n0 = texture2D(tS, uv + vec2(tx.x, 0.)), n1 = texture2D(tS, uv - vec2(tx.x, 0.)), n2 = texture2D(tS, uv + vec2(0., tx.y)), n3 = texture2D(tS, uv - vec2(0., tx.y));
    if (g.y > .05) { float mn = (n0.x + n1.x + n2.x + n3.x) * .25; gl_FragColor = vec4(mn > g.y + .05 ? mn : min(mn, g.y - .15), Ma, 0., 1.); return; }  // inside a wall: keep the snow continuous, let the drift pass over
    float ut = mix(ut0, 8.5, s.z), cap = .00055 * max(0., wv.z * wv.z - ut * ut);
    float Sn = s.x, E = 0., Dp = 0.;
    if (Ma < cap) E = min(.35 * (cap - Ma) * dt, Sn); else Dp = .8 * (Ma - cap) * dt;
    Sn += Dp - E; float Mn = Ma + E - Dp;
    // slumping past a cohesive angle of repose, and a little smoothing, among the cells that aren't wall
    float acc = 0., h = g.x + s.x;
    vec2 off[4]; off[0] = vec2(tx.x, 0.); off[1] = -off[0]; off[2] = vec2(0., tx.y); off[3] = -off[2];
    vec4 nb[4]; nb[0] = n0; nb[1] = n1; nb[2] = n2; nb[3] = n3;
    for (int i = 0; i < 4; i++) {
      vec4 gn = texture2D(tG, uv + off[i]); if (gn.y > .05) continue;
      float dh = gn.x + nb[i].x - h, ex = abs(dh) - cell * .95;
      if (ex > 0.) acc += sign(dh) * .12 * ex;
      acc += .012 * (nb[i].x - s.x);
    }
    Sn = max(0., Sn + acc + (texture2D(tS0, uv).x - Sn) * relax * dt);
    float hard = clamp(s.z + dt * .05 * smoothstep(6., 12., wv.z) + E * 3., 0., 1.);
    hard = mix(hard, 0., clamp(Dp * 25., 0., 1.));
    float fresh = clamp(mix(s.w - dt * .03, 1., clamp(Dp * 40., 0., 1.)) * (1. - clamp(E * 40., 0., 1.)), 0., 1.);
    gl_FragColor = vec4(Sn, Mn, hard, fresh);
  }`)
  // the streamers: grains carried on the same wind, respawned (deterministically) when they die or leave
  const partM = pm(`void main(){
    vec4 p = texture2D(tP, vUv); vec2 uv = w2uv(p.xy); vec4 wv = texture2D(tW, uv);
    float k = hsh(vUv * 91.7), fac = k < .8 ? .55 : .9;
    p.xy += wv.xy * fac * dt;
    p.z += dt / mix(1.2, 3.5, hsh(vUv * 13.1));
    if (p.z > 1. || !inDom(w2uv(p.xy))) {
      float r1 = hsh(vUv + frame * .0137), r2 = hsh(vUv.yx * 1.7 + frame * .0219), r3 = hsh(vUv * 3.3 + frame * .031);
      p.xy = r3 < .65 ? focus + (vec2(r1, r2) - .5) * vec2(56., 64.) : (vec2(r1, r2) - .5) * D; p.z = 0.;
    }
    gl_FragColor = p;
  }`)
  const qScene = new THREE.Scene(), qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false, qScene.add(quad)
  const pass = (m, target) => { quad.material = m, renderer.setRenderTarget(target), renderer.render(qScene, qCam) }
  const copy = (src, target) => { copyU.src.value = src, pass(copyM, target) }

  // ---- the gale: veering and gusting on the loop; a click swings it round with a gust that fades back into the loop
  const A0 = -0.22, ovr = { a: 0, t0: -1e9 }
  const windAt = ts => {
    const p = (ts / LOOP) % 1, a = p * TAU
    let ang = A0 + 0.5 * Math.sin(a) + 0.12 * Math.sin(3 * a + 1.3), u = 11.5 + 3.5 * Math.sin(a - 1.2) + 1.2 * Math.sin(5 * a) + 0.6 * Math.sin(11 * a + 2)
    const e = ts - ovr.t0
    if (e >= 0 && e < 60) { const k = Math.exp(-e / 22), d = Math.atan2(Math.sin(ovr.a - ang), Math.cos(ovr.a - ang)); ang += d * k, (u += 5 * Math.exp(-e / 5) * smooth(e / 0.6)) }
    return [ang, u]
  }
  let steps = 0, goff = new THREE.Vector2(), goff0 = new THREE.Vector2(), fly = V(), fly0 = V()
  const step = () => {
    const [ang, u] = windAt(steps * DT), w = SU.wdir.value.set(Math.cos(ang), Math.sin(ang))
    SU.U0.value = u, SU.frame.value = steps
    goff.addScaledVector(w, u * 0.7 * DT), SU.goff.value.copy(goff), fly.x += w.x * u * 0.8 * DT, (fly.z += w.y * u * 0.8 * DT), (fly.y += 0.7 * DT)
    SU.tS.value = sA.texture, pass(windM, wRT)
    pass(tranM, sB), ([sA, sB] = [sB, sA]), (SU.tS.value = sA.texture)
    SU.tP.value = pA.texture, pass(partM, pB), ([pA, pB] = [pB, pA]), (SU.tP.value = pA.texture)
    steps++
  }
  // the warm-up: the storm has been blowing for a while before the piece starts
  copy(sInit, sA), copy(pInit, pA), (SU.relax.value = 0)
  for (let i = 0; i < 1200; i++) step()
  copy(sA.texture, s0), goff0.copy(goff), fly0.copy(fly), (SU.relax.value = 0.0025)
  const reset = () => { copy(s0.texture, sA), copy(pInit, pA), (steps = 0), goff.copy(goff0), fly.copy(fly0); for (let i = 0; i < 90; i++) step(); steps = 0, goff.copy(goff0), fly.copy(fly0) }
  // a reset replays the start from s0; the particles get 3 s to spread out (then the clock is put back)
  reset(), renderer.setRenderTarget(null)

  // ---- the snow surface: displaced from the sim, shaded from it
  const snowM = outer => new THREE.ShaderMaterial({ uniforms: SU, defines: outer ? { OUTER: 1 } : {},
    vertexShader: COMMON + `varying vec3 vP;
      void main(){
        vec3 p = (modelMatrix * vec4(position, 1.)).xyz; vec2 uv = w2uv(p.xz);
        if (inDom(uv)) { float ef = 1. - smoothstep(0., 3. / D, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y))); p.y = mix(texture2D(tG, uv).x + texture2D(tS, uv).x, position.y, ef); }
        vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: COMMON + `uniform vec3 lampP[16]; uniform vec3 lampC, moonDir, moonCol, skyCol, fogC; uniform float fogD; varying vec3 vP;
      float Hs(vec2 uv){ return texture2D(tG, uv).x + texture2D(tS, uv).x; }
      float Hsh(vec2 uv){ vec4 g = texture2D(tG, uv); return g.x + max(g.y, texture2D(tS, uv).x) + .8 * g.z; }
      float detail(vec2 p, vec2 w, float hard){
        vec2 wp = vec2(-w.y, w.x), q = vec2(dot(p, w), dot(p, wp));
        float sa = 1. - abs(2. * vn(vec2(q.x * .45, q.y * 2.4)) - 1.); sa = sa * sa * sa * (.6 + .4 * vn(q * 1.6 + 4.));
        float sb = 1. - abs(2. * vn(vec2(q.x * 1.1, q.y * 6.) + 7.) - 1.); sb *= sb;
        float rip = sin(q.x * 7.5 + 2.5 * vn(q * .9)) * .5 + .5;
        return hard * (.025 * sa + .01 * sb) * smoothstep(.2, .7, vn(p * .2 + 3.)) + (1. - hard) * .004 * rip * smoothstep(.3, .8, vn(p * .35));
      }
      void main(){
        vec2 uv = w2uv(vP.xz); bool ins = inDom(uv);
        #ifdef OUTER
          if (abs(vP.x) < D * .5 - .4 && abs(vP.z) < D * .5 - .4) discard;
        #endif
        vec4 s = vec4(.35, 0., .35, .3), g = vec4(0.), wv = vec4(wdir * 8., 8., 0.);
        vec3 Nn = normalize(cross(dFdx(vP), dFdy(vP))); if (Nn.y < 0.) Nn = -Nn;
        float ef = 1.;
        if (ins) {
          ef = 1. - smoothstep(0., 3. / D, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)));
          s = mix(texture2D(tS, uv), s, ef); g = texture2D(tG, uv); wv = mix(texture2D(tW, uv), wv, ef);
          float e = 1. / NN, c2 = 2. * D / NN;
          vec3 Nt = normalize(vec3(-(Hs(uv + vec2(e, 0.)) - Hs(uv - vec2(e, 0.))) / c2, 1., -(Hs(uv + vec2(0., e)) - Hs(uv - vec2(0., e))) / c2));
          Nn = normalize(mix(Nt, Nn, ef));
        }
        float hard = s.z, fresh = s.w;
        vec2 w = normalize(wv.xy + wdir * .3);
        float ee = .035, d0 = detail(vP.xz, w, hard);
        vec3 N = normalize(Nn + vec3(-(detail(vP.xz + vec2(ee, 0.), w, hard) - d0) / ee, 0., -(detail(vP.xz + vec2(0., ee), w, hard) - d0) / ee));
        vec3 alb = vec3(.13, .145, .19) * (.9 + .14 * vn(vP.xz * .6));
        alb = mix(alb, vec3(.07, .09, .135), hard * .8);
        alb *= 1. + .25 * fresh;
        alb = mix(alb, vec3(.045, .045, .055), g.w * smoothstep(.07, .01, s.x));   // the tarmac, where the road's swept bare
        // moon shadows: marched through the heightfield toward the moon (walls, barn, car, drifts)
        float sh = 1.;
        if (ins) {
          vec2 md = normalize(moonDir.xz); float sl = moonDir.y / length(moonDir.xz), h0 = vP.y + .03;
          for (int i = 1; i <= 28; i++) { float t = .2 * float(i) * (1. + .03 * float(i)); vec2 q = uv + md * t / D; if (!inDom(q)) break; sh = min(sh, clamp(1. - (Hsh(q) - h0 - t * sl) * 2.5 / (1. + t * .25), 0., 1.)); }
          sh = mix(sh, 1., ef);
        }
        float ndl = max(dot(N, moonDir), 0.);
        vec3 col = alb * (moonCol * ndl * sh + skyCol * (.6 + .4 * N.y));
        vec3 lamp = vec3(0.); vec3 Vd = normalize(cameraPosition - vP); float spl = 0.;
        for (int i = 0; i < 16; i++) { vec3 L = lampP[i] - vP; float d2 = dot(L, L); vec3 l = L * inversesqrt(d2); float k = 1. / (.4 + d2); lamp += vec3(max(dot(N, l), 0.) * k); spl += pow(max(dot(N, normalize(l + Vd)), 0.), 60.) * k; }
        col += alb * lampC * lamp.x * 2.2;
        // glaze: a sheen of moon and lamps on the wind-packed crust; sparkle on the fresh powder
        float spec = pow(max(dot(N, normalize(moonDir + Vd)), 0.), 40.);
        col += hard * (moonCol * spec * sh * .07 * smoothstep(.35, .75, vn(vP.xz * 2.3)) + lampC * spl * .8) + skyCol * pow(1. - max(dot(N, Vd), 0.), 5.) * hard * 2.;
        float gl = hsh(floor(vP.xz * 42.) + floor(Vd.xz * 11.) * 7.13), dist = length(cameraPosition - vP);
        col += vec3(.85, .9, 1.) * step(.997 - .0015 * fresh, gl) * smoothstep(30., 3., dist) * (ndl * sh * .5 + lamp.x * 1.5) * (.3 + .7 * (1. - hard));
        col = mix(col, fogC, 1. - exp(-fogD * fogD * dist * dist));
        gl_FragColor = vec4(col, 1.);
      }`,
  })
  {
    const mk = (size, seg, outer) => {
      const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2), p = g.attributes.position
      for (let i = 0; i < p.count; i++) p.setY(i, Bf(p.getX(i), p.getZ(i)) + 0.35)
      const mesh = new THREE.Mesh(g, snowM(outer)); mesh.frustumCulled = false, scene.add(mesh); return mesh
    }
    mk(D, N, false), mk(400, 200, true)
  }

  // ---- ground-blizzard haze: shells hugging the snow, as dense as the blowing snow beneath them, lit by moon and lamps
  {
    const g = new THREE.PlaneGeometry(D, D, 128, 128).rotateX(-Math.PI / 2)
    const H = [0.12, 0.32, 0.6, 0.95, 1.45, 2.2]
    H.forEach((hk, i) => {
      const m = new THREE.ShaderMaterial({ uniforms: { ...SU, hk: { value: hk } }, transparent: true, depthWrite: false,
        vertexShader: COMMON + `uniform float hk; varying vec3 vP; varying vec2 vU;
          void main(){ vec3 p = position; vec2 uv = w2uv(p.xz); vU = uv; vec4 g = texture2D(tG, uv); p.y = g.x + texture2D(tS, uv).x + hk; vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
        fragmentShader: COMMON + `uniform float hk; uniform vec3 lampP[16]; uniform vec3 lampC, moonDir, moonCol, skyCol, fogC; uniform float fogD; varying vec3 vP; varying vec2 vU;
          void main(){
            vec4 s = texture2D(tS, vU), wv = texture2D(tW, vU);
            vec2 w = wdir, wp = vec2(-w.y, w.x), q = vec2(dot(vP.xz - goff * 1.25, w), dot(vP.xz, wp));
            float st = vn(vec2(q.x * .1, q.y * 1.5) + hk * 3.) * .6 + vn(vec2(q.x * .35, q.y * 4.) + hk * 7.) * .4;
            float flux = s.y * wv.z, dens = (1. - exp(-(flux * 3.5 + .35 * smoothstep(6., 15., wv.z)) * 1.2)) * exp(-hk / .6) * smoothstep(.3, .8, st);
            vec2 ed = min(vU, 1. - vU); dens *= smoothstep(0., .06, min(ed.x, ed.y)) * (1. - smoothstep(.05, .5, texture2D(tG, vU).y));
            vec3 Vd = normalize(vP - cameraPosition); float dist = length(vP - cameraPosition);
            vec3 c = skyCol * 3. + moonCol * (.12 + 1.3 * pow(max(dot(Vd, moonDir), 0.), 12.));
            for (int i = 0; i < 16; i++) { vec3 L = lampP[i] - vP; c += lampC * .5 / (.8 + dot(L, L)); }
            float a = dens * .16 * exp(-pow(fogD * dist, 2.));
            gl_FragColor = vec4(mix(c, fogC, 1. - exp(-fogD * fogD * dist * dist)), a);
          }`,
      })
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false, (mesh.renderOrder = 2 + i), scene.add(mesh)
    })
  }

  // ---- the streamers: each grain a short streak along its velocity, visible where snow is actually moving
  {
    const n = PW * PH, ref = new Float32Array(n * 4), end = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { const u = ((i % PW) + 0.5) / PW, v = (Math.floor(i / PW) + 0.5) / PH; ref.set([u, v, u, v], i * 4), (end[i * 2 + 1] = 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)), g.setAttribute('ref', new THREE.BufferAttribute(ref, 2)), g.setAttribute('endp', new THREE.BufferAttribute(end, 1))
    const m = new THREE.ShaderMaterial({ uniforms: SU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: COMMON + `attribute vec2 ref; attribute float endp; uniform vec3 lampP[16]; uniform vec3 lampC, moonDir, moonCol, skyCol; uniform float fogD; varying vec3 vC;
        void main(){
          vec4 p = texture2D(tP, ref); vec2 uv = w2uv(p.xy);
          vec4 s = texture2D(tS, uv), g = texture2D(tG, uv), wv = texture2D(tW, uv);
          float k = hsh(ref * 91.7), k2 = hsh(ref * 37.3), salt = step(k, .8);
          float hmax = salt > .5 ? mix(.03, .38, k2 * k2) : mix(.4, 2.6, k2);
          float hop = salt > .5 ? abs(sin(p.z * 6.2832 * mix(2., 5., k2))) : .6 + .4 * sin(p.z * 6. + k2 * 6.);
          float y = g.x + max(s.x, g.y * step(.05, g.y)) + hmax * hop + .02;
          float fac = salt > .5 ? .55 : .9;
          vec3 pos = vec3(p.x, y, p.y) - vec3(wv.x, 0., wv.y) * fac * mix(.025, .06, k2) * endp;
          float flux = s.y * wv.z;
          float a = clamp(flux * 2.2 + (1. - salt) * .6 * smoothstep(6., 14., wv.z), 0., 1.) * smoothstep(0., .1, p.z) * smoothstep(1., .8, p.z) * mix(.45, 1., salt) * (1. - endp) * smoothstep(1.5, 4., wv.z) * (1. - .85 * step(.05, g.y));
          vec3 vd = normalize(pos - cameraPosition); float dist = length(pos - cameraPosition);
          vec3 c = skyCol * 3. + moonCol * (.15 + 1.2 * pow(max(dot(vd, moonDir), 0.), 18.));
          for (int i = 0; i < 16; i++) { vec3 L = lampP[i] - pos; c += lampC * 1.2 / (.4 + dot(L, L)); }
          vC = c * a * .16 * exp(-pow(fogD * dist, 2.)) * smoothstep(.5, 3., dist);
          gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.);
        }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
    })
    const L = new THREE.LineSegments(g, m); L.frustumCulled = false, (L.renderOrder = 9), scene.add(L)
  }

  // ---- spindrift in the air: flakes torn off the drifts and carried, thinning with height
  {
    const n = 7000, sd = new Float32Array(n * 4); seed(8); for (let i = 0; i < n; i++) sd.set([rr(), rr(), rr(), rr()], i * 4)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('sd', new THREE.BufferAttribute(sd, 4))
    const FU = { fly: { value: fly }, res: U.res, ctr: { value: V() } }
    const m = new THREE.ShaderMaterial({ uniforms: { ...SU, ...FU }, transparent: true, depthWrite: false,
      vertexShader: COMMON + `attribute vec4 sd; uniform vec3 fly, ctr, moonDir, moonCol, skyCol; uniform vec2 res; uniform float fogD; varying float vA; varying vec3 vC;
        void main(){
          vec2 lo = ctr.xz - 30.; vec3 p;
          p.xz = lo + mod(sd.xz * 60. + fly.xz * (.7 + .6 * sd.w) - lo, 60.);
          p.y = texture2D(tG, w2uv(p.xz)).x + .3 + mod(sd.y * 7. - fly.y * (.6 + sd.w), 7.);
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          gl_PointSize = min(.03 * (.6 + sd.w) * res.y / -mv.z, 2.5);
          float dist = -mv.z; vec3 vd = normalize(p - cameraPosition);
          vA = exp(-(p.y - texture2D(tG, w2uv(p.xz)).x) / 2.) * .35 * smoothstep(30., 12., length(p.xz - ctr.xz)) * exp(-pow(fogD * dist, 2.));
          vC = skyCol * 4. + moonCol * (.4 + 2. * pow(max(dot(vd, moonDir), 0.), 4.));
        }`,
      fragmentShader: `varying float vA; varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC, vA * smoothstep(.5, .1, r)); }`,
    })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false, (pts.renderOrder = 10), scene.add(pts)
    var flyCtr = FU.ctr.value
  }

  // ---- click: the wind swings round to blow from where you clicked, across the road, with a gust
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(V(0, 1, 0), -0.5), hit = V()
  if (!REC) renderer.domElement.addEventListener('pointerdown', () => {
    if (!pointer.active) return
    ray.setFromCamera(pointer, camera); if (!ray.ray.intersectPlane(plane, hit)) return
    const tx = xr(hit.z), dx = tx - hit.x, dz = SU.focus.value.y - hit.z
    ovr.a = Math.abs(dx) > 2 ? Math.atan2(dz * 0.3, dx) : windAt(steps * DT)[0] + Math.PI * 0.6, (ovr.t0 = steps * DT)
  })

  const cam = rig([
    { p: [9, 7.5, 44], l: [-3, 0, 8], w: 1.2, hold: 0.3 },
    { p: [17, 3, 20], l: [-4, 1, 2], w: 1 },
    { p: [15, 2.4, 6], l: [-5, 1.6, -12], w: 1.1, hold: 0.3 },
    { p: [-3, 5, 20], l: [2, 0.5, 2], w: 1 },
    { p: [4, 12, 38], l: [-3, 0, -10], w: 1 },
  ], { mouse: 0.4, follow: 0.05 })

  return t => {
    const { look: lk } = cam(camera, U.phase.value)
    SU.focus.value.set(lk.x * 0.6, lk.z * 0.6 + 4), flyCtr.set(camera.position.x, 0, camera.position.z - 18)
    // fixed steps; recorded (or jumped), it replays from the loop's start so every frame is the same whenever it's asked for
    let target = Math.floor(t / DT)
    if (REC) { if (target < steps) reset(); while (steps < target) step() }
    else { if (target - steps > 3) steps = target - 3; while (steps < target) step() }
    renderer.setRenderTarget(null)
    SU.tS.value = sA.texture, (SU.tP.value = pA.texture)
  }
}, { loop: LOOP, blend: 4, eye: [10, 9, 52], fog: 0.0135, bloom: 0.6, parallax: 0, poster: 0.45 })
