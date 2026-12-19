// e · icebreaker: a red-hulled icebreaker forcing a channel through the pack at night. The pack is some nine hundred floes
// (a Voronoi tiling, each floe a slab of ice under its own snow); where the bow meets them they are shoved aside, tilt up
// and raft over their neighbours, and the ones dead ahead go under; behind the stern the channel stays open, full of
// brash ice and foam, slowly closing. The ship: a raked spoon bow, bulwarks, a white house with its bridge and wings, a
// mast with a turning radar, the funnel smoking, lifeboats, a crane. The fifteen lights are hers: two masthead lights,
// red and green sidelights, the stern light, two searchlights sweeping the ice ahead, six floods along the house and two
// aft. All the ice motion is a function of where a floe is relative to the hull, so the pack can wrap round and the
// loop never ends.
// Click the ice: the searchlights swing to it.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm1, fbm2, M, bag, rig, snow, halo, sky, beam, paint } from './kit.js'

const N = 15, LOOP = 40, W = 120, ZH = 44

go('icebreaker', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFSoftShadowMap)
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.1)), (scene.environmentIntensity = 0.06)
  scene.fog = new THREE.FogExp2(0x060a14, 0.012)
  const moon = new THREE.DirectionalLight(0x9aacdf, 0.3); moon.position.set(-20, 30, 25), (moon.castShadow = true), moon.shadow.mapSize.set(2048, 2048)
  Object.assign(moon.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 5, far: 100 }), (moon.shadow.bias = -0.0004), (moon.shadow.normalBias = 0.04)
  scene.add(moon, new THREE.HemisphereLight(0x50608a, 0x0a0c12, 0.12))
  sky(scene, { r: 260, top: 0x02030a, horizon: 0x1a2236, glow: 0x3a4660, gdir: [-0.6, 0.15, 0.6], stars: 2500 })
  const mn = halo(0xdde4ff, 30, 0.7); mn.position.set(-120, 60, 140), scene.add(mn)

  // ---- the sea, black, a little gloss
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x03070c, roughness: 0.12, metalness: 0.6 })); sea.position.y = -0.05, (sea.receiveShadow = true), scene.add(sea)

  // ---- the pack: a jittered grid of sites, periodic in x; each floe is its Voronoi cell, clipped against its neighbours
  const CS = 3.6, NX = Math.round(W / CS), NZ = Math.round((2 * ZH) / CS), site = []
  seed(42); for (let i = 0; i < NX; i++) { site.push([]); for (let j = 0; j < NZ; j++) site[i].push([(i + 0.5 + rr(-0.42, 0.42)) * (W / NX) - W / 2, (j + 0.5 + rr(-0.42, 0.42)) * CS - ZH, rr()]) }
  const clip = (poly, px, pz, nx, nz) => { const out = [], d = q => (q[0] - px) * nx + (q[1] - pz) * nz; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], da = d(a), db = d(b); if (da <= 0) out.push(a); if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) } } return out }
  const pos = [], nor = [], col = [], ac = [], snowC = new THREE.Color(0x58607a), iceC = new THREE.Color(0x22405a), tc = new THREE.Color()
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const [sx, sz, r] = site[i][j]; let poly = [[sx - 2 * CS, sz - 2 * CS], [sx + 2 * CS, sz - 2 * CS], [sx + 2 * CS, sz + 2 * CS], [sx - 2 * CS, sz + 2 * CS]]
    for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) { if (!di && !dj) continue; const jj = j + dj; if (jj < 0 || jj >= NZ) continue; const ii = (i + di + NX) % NX, sh = i + di < 0 ? -W : i + di >= NX ? W : 0, [ox, oz] = site[ii][jj], qx = ox + sh; const mx = (sx + qx) / 2, mz = (sz + oz) / 2; poly = clip(poly, mx, mz, qx - sx, oz - sz) }
    poly = poly.map(([x, z]) => { const dx = x - sx, dz = z - sz, l = Math.hypot(dx, dz); const k = Math.max(0, l - 0.12) / l; return [sx + dx * k, sz + dz * k] })
    const th = 0.28 + 0.22 * r, top = th + 0.06, push = (x, y, z, n, c) => { pos.push(x, y, z), nor.push(...n), col.push(c.r, c.g, c.b), ac.push(sx, sz, r) }
    // the top: a fan from a raised centre (snow drifted on it)
    tc.copy(snowC).multiplyScalar(0.85 + 0.25 * hash(i * 31 + j))
    for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length]; push(sx, top + 0.08, sz, [0, 1, 0], tc), push(b[0], top, b[1], [0, 1, 0], tc), push(a[0], top, a[1], [0, 1, 0], tc) }
    // the sides: blue ice, a band of snow at the top edge
    for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], n = [b[1] - a[1], 0, -(b[0] - a[0])], l = Math.hypot(n[0], n[2]); n[0] /= l, (n[2] /= l); const c2 = iceC.clone().multiplyScalar(0.8 + 0.4 * r); push(a[0], -0.25, a[1], n, c2), push(b[0], -0.25, b[1], n, c2), push(b[0], top, b[1], n, tc), push(a[0], -0.25, a[1], n, c2), push(b[0], top, b[1], n, tc), push(a[0], top, a[1], n, tc) }
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), pg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)), pg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)), pg.setAttribute('aC', new THREE.Float32BufferAttribute(ac, 3))
  const HULL_GLSL = `
    uniform float uP, uW;
    attribute vec3 aC;
    float hwl(float x){ if (x > 9.) return 0.; if (x > 2.5) return 4.2 * sqrt((9. - x) / 6.5); if (x > -13.) return 4.2; return 0.; }
    // where a floe is now (relative to the ship) and what the hull has done to it: shift along, shove aside, tilt, sink
    vec4 floe(out float ang){
      float xr = mod(aC.x - uP * uW + uW * .5, uW) - uW * .5, az = abs(aC.y), s = aC.y >= 0. ? 1. : -1.;
      float tgt = (xr > 9. ? 0. : xr > 2.5 ? hwl(xr) : xr > -13. ? 4.2 : 4.2 - 0.8 * smoothstep(-13., -55., xr)) + 1.6;
      float inP = step(az, tgt) * step(xr, 11.);
      float nz = s * (tgt + 0.25 * az * (tgt - az) / max(tgt, .01));
      float dz = (nz - aC.y) * inP;
      float sink = smoothstep(2.4, 1.0, az) * smoothstep(11., 7.5, xr) * 3.0;
      ang = -s * inP * (1. - az / max(tgt, .01)) * (0.5 + 0.9 * aC.z) * smoothstep(11., 6., xr) * (0.35 + 0.65 * smoothstep(-60., -13., xr));
      float bob = 0.04 * sin(uP * 6.2831853 * 8. + aC.z * 40.);
      return vec4(xr - aC.x, -sink + bob, dz, 0.);
    }`
  const iceM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 })
  iceM.onBeforeCompile = sh => {
    sh.uniforms.uP = U.phase, (sh.uniforms.uW = { value: W })
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + HULL_GLSL)
      .replace('#include <beginnormal_vertex>', `float fa; vec4 FL = floe(fa); mat3 RX = mat3(1., 0., 0., 0., cos(fa), sin(fa), 0., -sin(fa), cos(fa)); vec3 objectNormal = RX * normal;`)
      .replace('#include <begin_vertex>', `vec3 cc = vec3(aC.x, 0., aC.y); vec3 transformed = RX * (position - cc) + cc + FL.xyz;`)
  }
  iceM.customProgramCacheKey = () => 'floes'
  const pack = new THREE.Mesh(pg, iceM); pack.frustumCulled = false, (pack.receiveShadow = true), scene.add(pack)

  // brash ice in the channel, and foam: in the ship's frame
  const NB = 1600, brash = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.32, 0), new THREE.MeshStandardMaterial({ color: 0x5a7088, roughness: 0.6 }), NB), BD = []
  seed(9); for (let i = 0; i < NB; i++) BD.push([rr(-W / 2, W / 2), rr(-4.8, 4.8), rr(0.4, 1.4), rr(TAU)]); scene.add(brash)
  const hwl = x => (x > 9 ? 0 : x > 2.5 ? 4.2 * Math.sqrt((9 - x) / 6.5) : x > -13 ? 4.2 : 0)
  const NF = 2400, fpos = new Float32Array(NF * 3), FD = []; seed(10); for (let i = 0; i < NF; i++) FD.push([rr(), rr(), rr()])
  const fgeo = new THREE.BufferGeometry(); fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3))
  const foam = new THREE.Points(fgeo, new THREE.PointsMaterial({ color: 0x4a5e74, size: 0.22, transparent: true, opacity: 0.55, depthWrite: false })); foam.frustumCulled = false, scene.add(foam)

  // ---- the ship (heading +x)
  const red = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }), whiteM = new THREE.MeshStandardMaterial({ color: 0x7a7e86, roughness: 0.6, metalness: 0.15 })
  const deckM = new THREE.MeshStandardMaterial({ color: 0x3a3a3c, roughness: 0.8 }), glassM = new THREE.MeshStandardMaterial({ color: 0x0a1a20, roughness: 0.08, metalness: 0.8 }), blackM = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.7 }), orange = new THREE.MeshStandardMaterial({ color: 0xd8641c, roughness: 0.6 }), yellow = new THREE.MeshStandardMaterial({ color: 0xc89a2a, roughness: 0.5 }), snowM = new THREE.MeshStandardMaterial({ color: 0x626a7c, roughness: 0.95 })
  const ship = new THREE.Group(); scene.add(ship)
  const hw = (x, y) => { const stem = 7 + (y + 4) * 0.5, f = clamp((stem - x) / 6.5), aft = clamp((x + 13.2) / 1.4), bil = y < -2.5 ? Math.sqrt(Math.max(0, 1 - ((y + 2.5) / 1.5) ** 2)) : 1; return 4.2 * Math.sqrt(f) * Math.sqrt(aft) * (1 + 0.035 * Math.max(0, y)) * bil }
  {
    const B = bag(), xs = [], ys = []; for (let x = -13.2; x <= 11.6; x += 0.25) xs.push(x); for (let y = -4; y <= 5.3001; y += 0.25) ys.push(y)
    for (const s of [-1, 1]) {
      const p = [], c = []
      for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
        const q = [[xs[i], ys[j]], [xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]]].map(([x, y]) => [x, y, s * hw(x, y)])
        const tri = s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]; for (const k of tri) { p.push(...q[k]); const [x, y] = q[k], scr = Math.abs(y) < 0.8 ? smooth(fbm2(x * 1.5, y * 4 + s) * 2 - 0.7) : 0; c.push(...new THREE.Color(0x8a1a16).lerp(new THREE.Color(0x4a4448), scr * 0.8).lerp(new THREE.Color(0x8a8e96), y > 5.1 ? 1 : 0).toArray()) }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)), g.computeVertexNormals(), B.add(g, red)
    }
    const dp = []; for (let i = 0; i < xs.length - 1; i++) { const a = hw(xs[i], 4.5), b = hw(xs[i + 1], 4.5); dp.push(xs[i], 4.5, -a, xs[i], 4.5, a, xs[i + 1], 4.5, b, xs[i], 4.5, -a, xs[i + 1], 4.5, b, xs[i + 1], 4.5, -b) }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)), dg.computeVertexNormals(), B.add(dg, deckM)
    // the house: three decks stepping up, rows of windows, the bridge with its slanted glass and wings, snow on the roofs
    const box = (w, h, d, x, y, z, m = whiteM) => B.add(new THREE.BoxGeometry(w, h, d), m, M(x, y, z))
    box(11, 2.6, 7.2, -3.5, 5.8, 0), box(9, 2.4, 6.6, -3.2, 8.3, 0), box(5.2, 2.6, 6.4, 0.2, 10.8, 0)
    box(2.2, 0.3, 9.6, 0.4, 11.4, 0), box(1.0, 1.4, 1.0, 0.4, 10.6, 4.4), box(1.0, 1.4, 1.0, 0.4, 10.6, -4.4)
    for (const [w, h, d, x, y] of [[11.2, 0.12, 7.4, -3.5, 7.16], [9.2, 0.12, 6.8, -3.2, 9.56], [5.4, 0.14, 6.6, 0.2, 12.16]]) box(w, h, d, x, y, 0, snowM)
    for (const s of [-1, 1]) { for (let k = 0; k < 9; k++) box(0.6, 0.45, 0.05, -8.2 + k * 1.15, 6.1, s * 3.62, glassM); for (let k = 0; k < 7; k++) box(0.6, 0.45, 0.05, -7.2 + k * 1.15, 8.5, s * 3.32, glassM) }
    B.add(new THREE.BoxGeometry(0.1, 1.0, 6.0), glassM, M(2.85, 11.2, 0, 0, 0, -0.35)); for (const s of [-1, 1]) box(4.4, 1.0, 0.06, 0.2, 11.2, s * 3.22, glassM)
    // the mast, the funnel, the foremast, a crane, lifeboats, bitts on the foredeck, rails
    B.add(new THREE.CylinderGeometry(0.16, 0.22, 7, 8), whiteM, M(0.2, 15.6, 0)), box(0.2, 0.2, 3.2, 0.2, 16.4, 0), box(1.2, 0.12, 1.2, 0.2, 14.2, 0)
    B.add(new THREE.CylinderGeometry(1.3, 1.5, 5.5, 18).scale(1.4, 1, 1), yellow, M(-6.5, 12.3, 0)), B.add(new THREE.CylinderGeometry(1.32, 1.32, 1.0, 18).scale(1.4, 1, 1), blackM, M(-6.5, 15.4, 0))
    B.add(new THREE.CylinderGeometry(0.12, 0.16, 4.5, 8), whiteM, M(11, 7.0, 0))
    B.add(new THREE.CylinderGeometry(0.35, 0.45, 2.2, 10), yellow, M(6.2, 5.6, 1.6)), B.add(new THREE.BoxGeometry(5, 0.35, 0.35).translate(2.4, 0, 0), yellow, M(6.2, 6.8, 1.6, 0, 2.6, 0.35))
    for (const s of [-1, 1]) { B.add(new THREE.CapsuleGeometry(0.75, 3.2, 4, 10).rotateZ(Math.PI / 2), orange, M(-5.5, 8.0, s * 4.4)); box(4.4, 0.3, 0.6, -5.5, 8.85, s * 4.4, snowM) }
    for (let k = 0; k < 4; k++) B.add(new THREE.CylinderGeometry(0.18, 0.18, 0.6, 10), blackM, M(8 - k * 1.2, 4.8, (k % 2 ? 1 : -1) * 1.8))
    // snow lying on the foredeck and in the lee of the bulwarks
    seed(30); for (let k = 0; k < 60; k++) { const x = rr(2.5, 10.5), z = rr(-1, 1) * hw(x, 4.5) * 0.9; B.add(new THREE.SphereGeometry(rr(0.3, 0.8), 8, 5).scale(1.4, 0.25, 1), snowM, M(x, 4.5, z)) }
    B.build(ship)
    const rail = []; for (const s of [-1, 1]) for (let i = 0; i < xs.length - 1; i += 2) { const a = xs[i], b = xs[Math.min(xs.length - 1, i + 2)]; rail.push(a, 6.0, s * hw(a, 5.3), b, 6.0, s * hw(b, 5.3), a, 5.3, s * hw(a, 5.3), a, 6.0, s * hw(a, 5.3)) }
    const rl = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(rail, 3)), new THREE.LineBasicMaterial({ color: 0x3a3e46 })); ship.add(rl)
  }
  const radar = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 3.4), blackM); radar.position.set(0.2, 14.5, 0), ship.add(radar)

  // ---- her fifteen lights
  const LAMP = [], lamp = (x, y, z, c, size = 1.6, k = 3) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) })); m.position.set(x, y, z), ship.add(m); const h = halo(c, size, 0.9); h.position.set(x, y, z), ship.add(h); LAMP.push({ m, h }); return m }
  lamp(0.2, 19.3, 0, 0xffffff), lamp(11, 9.4, 0, 0xffffff), lamp(0.4, 11.8, -4.9, 0xff2020), lamp(0.4, 11.8, 4.9, 0x20ff60), lamp(-13.3, 6.4, 0, 0xffffff)
  const SEARCH = [-1, 1].map(s => {
    const g = new THREE.Group(); g.position.set(2.6, 12.6, s * 2.4), ship.add(g)
    const hd = new THREE.Group(); g.add(hd); hd.add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.5, 14).rotateX(Math.PI / 2), blackM))
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.26, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xeef4ff).multiplyScalar(3) })); lens.position.z = 0.26, hd.add(lens)
    const bm = beam(60, 0.25, 6, 0xc8d8ff, 0.14); bm.position.z = 0.3, hd.add(bm)
    const sl = new THREE.SpotLight(0xdde8ff, 30, 90, 0.09, 0.6, 1.2); sl.position.set(0, 0, 0.3), hd.add(sl), hd.add(sl.target), sl.target.position.set(0, 0, 10)
    const h = halo(0xeef4ff, 2.2, 0.9); h.position.z = 0.4, hd.add(h); LAMP.push({ m: lens, h })
    return { g, hd, s }
  })
  for (const s of [-1, 1]) for (const x of [-7.6, -3.6, 0.4]) lamp(x, x > 0 ? 9.6 : 9.2, s * (x > 0 ? 3.3 : 3.45), 0xffe2b0, 1.4, 2.5)
  for (const s of [-1, 1]) lamp(-8.6, 11.5, s * 1.4, 0xffe2b0, 1.4, 2.5)
  console.assert(LAMP.length === N, 'lights', LAMP.length)
  const flood = [-1, 1].map(s => { const l = new THREE.PointLight(0xffd8a0, 6, 22, 1.4); l.position.set(-3, 8.5, s * 6.5), ship.add(l); return l }), aftL = new THREE.PointLight(0xffd8a0, 6, 18, 1.4); aftL.position.set(-11, 9, 0), ship.add(aftL)
  ship.traverse(c => c.isMesh && !c.material.blending && c.material.type !== 'MeshBasicMaterial' && (c.castShadow = c.receiveShadow = true))

  // ---- funnel smoke
  const NS = 900, spos = new Float32Array(NS * 3), SD = []; seed(12); for (let i = 0; i < NS; i++) SD.push([rr(), rr(), rr()])
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(spos, 3))
  const smoke = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0x2a2c34, size: 1.4, map: halo(0xffffff).material.map, transparent: true, opacity: 0.35, depthWrite: false })); smoke.frustumCulled = false, scene.add(smoke)
  snow(scene, { n: 6000, box: [-60, 60, 0, 30, -50, 50], size: 0.07, falls: 2, wind: 2, alpha: 0.6 })

  // ---- click the ice: the searchlights swing to it
  const ray = new THREE.Raycaster(), PL = new THREE.Plane(V(0, 1, 0), -0.2), AIM = { t: -99, p: V() }
  renderer.domElement.addEventListener('pointerdown', () => { if (!pointer.active) return; ray.setFromCamera(pointer, camera); const q = ray.ray.intersectPlane(PL, V()); if (q) (AIM.t = performance.now() / 1000), AIM.p.copy(q) })

  const cam = rig([
    { p: [32, 9, 24], l: [2, 3, 0], w: 1.0, hold: 0.25 },
    { p: [26, 4.5, 13], l: [7, 3, 0], w: 1.1, hold: 0.3 },
    { p: [-0.6, 11.7, 7.2], l: [30, 2, -1], w: 1.1, hold: 0.25 },
    { p: [-12, 50, 32], l: [-4, 0, 0], w: 1.2, hold: 0.3 },
    { p: [-44, 5.5, -13], l: [-14, 2, 0], w: 1.1, hold: 0.25 },
    { p: [-6, 14, -30], l: [0, 4, 0], w: 1.0 },
  ], { mouse: 0.5, follow: 0.06 })

  const Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = V(), S = V(), T = V()
  return (t, p) => {
    cam(camera, p)
    // she pitches when she rides up on the ice, and rolls a little
    const bump = Math.pow(Math.max(0, Math.sin(TAU * p * 6)), 6)
    ship.rotation.set(0.012 * Math.sin(TAU * p * 3), 0, 0.006 * Math.sin(TAU * p * 4) + 0.012 * bump), (ship.position.y = 0.12 * bump)
    radar.rotation.y = TAU * p * 20
    // the searchlights sweep the pack ahead, or look where you clicked
    const now = performance.now() / 1000, ak = REC ? 0 : smooth((now - AIM.t) / 1.2) * (1 - smooth((now - AIM.t - 8) / 2))
    SEARCH.forEach(({ g, hd, s }, i) => {
      const a = TAU * p * 2 + i * Math.PI, tx = 34 + 14 * Math.sin(a), tz = s * (6 + 12 * (0.5 + 0.5 * Math.sin(a * 0.5 + i))), base = V(tx, 0, tz)
      if (ak > 0) { ship.worldToLocal(T.copy(AIM.p)); base.lerp(T, ak) }
      hd.lookAt(ship.localToWorld(base.clone()))
    })
    // brash in the channel: carried along with the pack, shoved clear of the hull
    BD.forEach(([bx, bz, s, r], i) => { const xr = ((bx - p * W + W * 1.5) % W) - W / 2, show = xr < 5 && xr > -58; let z = bz; const h = hwl(xr); if (Math.abs(z) < h + 0.3) z = Math.sign(z || 1) * (h + 0.3 + Math.abs(z) * 0.1); P.set(xr, 0.02 + 0.05 * Math.sin(TAU * p * 8 + r * 7), z + Math.sin(xr * 0.1 + r) * 0.3), Q.setFromEuler(E.set(r, r * 2 + p * 3, r * 0.5)), S.setScalar(show ? s : 0), brash.setMatrixAt(i, Mx.compose(P, Q, S)) })
    brash.instanceMatrix.needsUpdate = true
    FD.forEach(([a, b, c], i) => { const u = (a + p * 6) % 1, x = -11 - u * 34 + (b < 0.25 ? 18 * (1 - u) : 0), side = b < 0.25 ? Math.sign(c - 0.5) * (hwl(x) + 0.25) : (c - 0.5) * (3 + u * 6); fpos.set([x, 0.06, side + Math.sin(u * 20 + a * 9) * 0.2], i * 3) })
    fgeo.attributes.position.needsUpdate = true
    SD.forEach(([a, b, c], i) => { const u = (a + p * 5) % 1; spos.set([-6.5 - u * 22 + Math.sin(u * 7 + b * 9) * 0.6, 15.8 + u * 7 + Math.sin(u * 5 + c * 9) * 0.8, (b - 0.5) * (0.8 + u * 6)], i * 3) })
    sg.attributes.position.needsUpdate = true
    LAMP.forEach((l, i) => (l.h.material.opacity = 0.8 + 0.1 * Math.sin(t * 3 + i)))
  }
}, { loop: LOOP, eye: [30, 10, 24], fog: 0.012, bloom: 0.4, poster: 0.05, parallax: 0 })
