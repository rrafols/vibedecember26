// d · chandelier: a palace ballroom after the guests have gone, Christmas night. Tall windows on a moonlit, snowbound
// garden; panelled walls picked out in gilt, mirrors, a coffered ceiling; a waxed herringbone parquet that holds the
// whole room upside down in its shine. In the middle hangs the great chandelier: a gilt-bronze frame, two tiers of
// S-scroll arms, seventeen candles (the seventeen lights), swags of cut-crystal beads and a pendeloque drop under every
// arm. Once a loop the terrace doors at the far end blow open: snow gusts in, the flames all lean away from the draught,
// and the chandelier begins to swing.
// What is simulated: the chandelier is a spherical pendulum (3 m of chain from the ceiling rose; gravity, the push of the
// draught on its crystal, air drag), integrated at 240 Hz; each of its 17 crystal drops is a pendulum of its own hung from
// its arm, driven by how that arm accelerates (so the drops lag and swing when the frame moves and ring on after it
// stops). Each candle flame burns along the local "up" of the air: against gravity minus the acceleration of its wick
// plus the draught where it stands, so the flames lean back as the frame swings forward, and bow away from the doors.
// The draught is a jet from the doorway, decaying with distance and time. Light: every candle lights the room; the cut
// crystal throws spectra: for each drop, the light of its nearest candles is bent through it (a 40° deviation, spread
// into a rainbow by the glass's dispersion) and lands on the walls, ceiling and floor as little rainbows that slide
// across the panelling as the chandelier swings. The parquet reflects the room (a planar mirror, blurred by the boards'
// unevenness and fading with the Fresnel term); moonlight falls through the windows in shafts across the floor.
// Click: you push the chandelier (in the direction you're looking).
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm1, fbm2, M, bag, rig, snow, halo, paint, beam } from './kit.js'

const LOOP = 40, HZ = 240, G = 9.81, W = 16, Lr = 28, Hc = 10.5, CH = 3.2, NC = 17

go('chandelier', ({ scene, camera, renderer }) => {
  camera.far = 400, camera.updateProjectionMatrix()
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.03)), (scene.environmentIntensity = 0.05), (scene.fog.density = 0.005)
  const moonDir = V(-0.55, -0.42, 0.72).normalize()
  const moon = new THREE.DirectionalLight(0x93a6dc, 0.55); moon.position.copy(moonDir).multiplyScalar(-40), moon.target.position.set(0, 0, 0)
  moon.castShadow = true, moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 120 })
  scene.add(moon, moon.target, new THREE.HemisphereLight(0x2a3046, 0x0c0806, 0.08))
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFSoftShadowMap)

  // ---- materials: plaster panelling, gilt, wax-polished parquet (herringbone, per-board tone and grain, in the shader)
  const plasterM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
  const giltM = new THREE.MeshStandardMaterial({ color: 0xa8843a, roughness: 0.4, metalness: 1, envMapIntensity: 0.35 })
  const darkGiltM = new THREE.MeshStandardMaterial({ color: 0x7a5a24, roughness: 0.45, metalness: 1, envMapIntensity: 0.4 })
  const glassM = new THREE.MeshStandardMaterial({ color: 0x0a0e18, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.25 })
  const parquetM = new THREE.MeshStandardMaterial({ roughness: 0.35 })
  parquetM.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + 1.), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      // herringbone: boards 0.6 × 0.1 m, alternate rows at right angles
      vec2 p = vW.xz / .1; float row = floor((p.x + p.y) / 6.); vec2 q = mod(row, 2.) < 1. ? p : p.yx;
      float bi = floor(q.x / 6. + floor(q.y) * .5), along = fract(q.x / 6. + floor(q.y) * .5), id = hh(vec2(bi, floor(q.y)) + row * 7.);
      float gr = vn(vec2(q.x * 3. + id * 40., fract(q.y) * 30.)) * .5 + vn(vec2(q.x * .6, fract(q.y) * 80. + id * 9.)) * .5;
      float seam = smoothstep(.0, .04, fract(q.y)) * smoothstep(1., .96, fract(q.y)) * smoothstep(.0, .01, along) * smoothstep(1., .99, along);
      vec3 oak = mix(vec3(.17, .09, .045), vec3(.33, .19, .09), id) * (.75 + .5 * gr);
      diffuseColor.rgb = oak * mix(.35, 1., seam);
      float wear = vn(vW.xz * 1.3) * vn(vW.xz * .4);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = .22 + .35 * (1. - seam) + .25 * wear + .1 * gr;')
  }
  parquetM.customProgramCacheKey = () => 'parquet17'

  // ---- the room
  const B = bag(), WIN = []
  const plaster = (c, x, y, z, nx, ny, nz) => {
    // eau-de-nil damask above the dado, cream below and on the pilasters' faces
    const u = Math.abs(nx) > 0.5 ? z : x, dam = 0.5 + 0.5 * Math.sin(u * 9 + Math.sin(y * 7) * 1.6) * Math.sin(y * 9 + Math.sin(u * 7) * 1.6)
    if (y > 1.05 && y < Hc - 0.6) c.setRGB(0.07, 0.1, 0.09).lerp(new THREE.Color(0.12, 0.15, 0.12), smooth((dam - 0.55) / 0.2))
    else c.setRGB(0.3, 0.27, 0.22)
    c.multiplyScalar(0.92 + 0.1 * fbm2(x * 2 + z, y * 2))
  }
  const creamM = new THREE.MeshStandardMaterial({ color: 0x9a8f78, roughness: 0.7 })
  B.add(new THREE.PlaneGeometry(W, Lr).rotateX(-Math.PI / 2), parquetM)
  B.add(paint(new THREE.PlaneGeometry(W, Lr).rotateX(Math.PI / 2), plaster), plasterM, M(0, Hc, 0))
  // the long walls: the window wall (x = −W/2) and the mirror wall (x = +W/2), panelled between pilasters
  const bays = 7, bayL = Lr / bays
  for (const sx of [-1, 1]) {
    for (let k = 0; k < bays; k++) {
      const z = -Lr / 2 + (k + 0.5) * bayL, x = (sx * W) / 2
      if (sx < 0) {
        // a tall arched window: the reveal, the glazing bars, the glass; moonlight comes through it
        for (const [w, h, y] of [[bayL * 0.25, Hc, Hc / 2]]) for (const s of [-1, 1]) B.add(paint(new THREE.BoxGeometry(0.6, h, w), plaster), plasterM, M(x - 0.3, y, z + s * (bayL / 2 - w / 2)))
        B.add(paint(new THREE.BoxGeometry(0.6, 2.2, bayL * 0.5), plaster), plasterM, M(x - 0.3, Hc - 1.1, z)), B.add(paint(new THREE.BoxGeometry(0.6, 0.9, bayL * 0.5), plaster), plasterM, M(x - 0.3, 0.45, z))
        for (let b = 1; b < 3; b++) B.add(new THREE.BoxGeometry(0.06, 7.4, 0.05), darkGiltM, M(x - 0.4, 0.9 + 3.7, z - bayL * 0.25 + (b * bayL * 0.5) / 3))
        for (let b = 1; b < 6; b++) B.add(new THREE.BoxGeometry(0.06, 0.05, bayL * 0.5), darkGiltM, M(x - 0.4, 0.9 + (b * 7.4) / 6, z))
        const g = new THREE.Mesh(new THREE.PlaneGeometry(bayL * 0.5, 7.4).rotateY(Math.PI / 2), glassM); g.position.set(x - 0.45, 0.9 + 3.7, z), scene.add(g)
        WIN.push(V(x - 0.45, 4.6, z))
      } else {
        // a pier glass in a gilt frame between pilasters
        B.add(paint(new THREE.BoxGeometry(0.2, Hc, bayL), plaster), plasterM, M(x + 0.1, Hc / 2, z))
        B.add(new THREE.BoxGeometry(0.06, 6.4, bayL * 0.56), new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.04, metalness: 1, envMapIntensity: 0.8 }), M(x - 0.03, 4.4, z))
        for (const [w, h, y, dz] of [[0.14, 6.7, 4.4, bayL * 0.29], [0.14, 6.7, 4.4, -bayL * 0.29], [0.14, 0.14, 7.75, 0], [0.14, 0.14, 1.05, 0]]) B.add(new THREE.BoxGeometry(0.12, h, dz === 0 ? bayL * 0.6 : w), giltM, M(x - 0.06, y, z + dz))
        B.add(new THREE.TorusGeometry(0.5, 0.06, 8, 24, Math.PI).rotateY(Math.PI / 2), giltM, M(x - 0.08, 7.85, z))
      }
      // pilasters with gilt capitals, a dado rail, the cornice
      const pz = -Lr / 2 + k * bayL
      B.add(new THREE.BoxGeometry(0.3, Hc, 0.6), creamM, M(x - sx * 0.15, Hc / 2, pz))
      B.add(new THREE.BoxGeometry(0.36, 0.5, 0.7), giltM, M(x - sx * 0.18, Hc - 1.0, pz)), B.add(new THREE.BoxGeometry(0.36, 0.3, 0.7), giltM, M(x - sx * 0.18, 0.15, pz))
    }
    B.add(new THREE.BoxGeometry(0.12, 0.08, Lr), giltM, M((sx * W) / 2 - sx * 0.06, 1.0, 0))
    B.add(new THREE.BoxGeometry(0.5, 0.5, Lr), giltM, M((sx * W) / 2 - sx * 0.25, Hc - 0.25, 0))
  }
  // the end walls: the terrace doors at the far end (z = −Lr/2), a great mirror at the near end
  for (const sz of [-1, 1]) {
    const z = (sz * Lr) / 2
    for (const s of [-1, 1]) B.add(paint(new THREE.BoxGeometry(W / 2 - 1.4, Hc, 0.3), plaster), plasterM, M(s * (W / 4 + 0.7), Hc / 2, z + sz * 0.15))
    B.add(paint(new THREE.BoxGeometry(2.8, Hc - 4.2, 0.3), plaster), plasterM, M(0, 4.2 + (Hc - 4.2) / 2, z + sz * 0.15))
    B.add(new THREE.BoxGeometry(3.2, 0.25, 0.4), giltM, M(0, 4.3, z)), B.add(new THREE.BoxGeometry(0.25, 4.3, 0.4), giltM, M(-1.5, 2.15, z)), B.add(new THREE.BoxGeometry(0.25, 4.3, 0.4), giltM, M(1.5, 2.15, z))
    if (sz > 0) B.add(new THREE.BoxGeometry(2.8, 4.2, 0.05), new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.04, metalness: 1 }), M(0, 2.1, z + 0.05))
  }
  const frame = (cx, cy, cz, w, h, ax) => { for (const [dx, dy, ww, hh] of [[0, h / 2, w, 0.05], [0, -h / 2, w, 0.05], [w / 2, 0, 0.05, h], [-w / 2, 0, 0.05, h]]) B.add(new THREE.BoxGeometry(ax ? 0.04 : ww, hh, ax ? ww : 0.04), giltM, M(cx + (ax ? 0 : dx), cy + dy, cz + (ax ? dx : 0))) }
  for (const sz of [-1, 1]) for (const s of [-1, 1]) { const cx = s * (W / 4 + 0.7), z = (sz * Lr) / 2 - sz * 0.02; frame(cx, 5.2, z, 4.6, 6.6, false), frame(cx, 0.55, z, 4.6, 0.6, false) }
  for (const sx of [-1, 1]) for (let k = 0; k < bays; k++) frame((sx * W) / 2 - sx * 0.02, 0.55, -Lr / 2 + (k + 0.5) * bayL, bayL * 0.7, 0.6, true)
  // coffers on the ceiling, a rose round the chandelier's hook
  for (let i = -3; i <= 4; i++) B.add(new THREE.BoxGeometry(0.28, 0.4, Lr), creamM, M(-W / 2 + 1 + (i + 3) * 2, Hc - 0.2, 0)), B.add(new THREE.BoxGeometry(0.06, 0.05, Lr), giltM, M(-W / 2 + 1 + (i + 3) * 2, Hc - 0.42, 0))
  for (let j = -7; j <= 7; j++) B.add(new THREE.BoxGeometry(W, 0.4, 0.28), creamM, M(0, Hc - 0.2, j * 2)), B.add(new THREE.BoxGeometry(W, 0.05, 0.06), giltM, M(0, Hc - 0.42, j * 2))
  for (let i = -3; i <= 3; i++) for (let j = -6; j <= 6; j++) if (Math.abs(i) + Math.abs(j) > 1) B.add(new THREE.SphereGeometry(0.16, 12, 6, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI), giltM, M(-W / 2 + 2 + (i + 3) * 2, Hc - 0.02, j * 2 + 1))
  B.add(new THREE.CylinderGeometry(1.3, 1.5, 0.25, 48), giltM, M(0, Hc - 0.12, 0))
  B.build(scene)
  scene.traverse(o => o.isMesh && ((o.receiveShadow = true), (o.castShadow = false)))
  // the terrace doors: two glazed leaves that swing open with the gust
  const doors = [-1, 1].map(s => {
    const piv = new THREE.Group(); piv.position.set(s * 1.4, 0, -Lr / 2), scene.add(piv)
    const leaf = new THREE.Group(); piv.add(leaf)
    const DB = bag(); DB.add(new THREE.BoxGeometry(1.4, 4.2, 0.08).translate(-s * 0.7, 2.1, 0), darkGiltM); DB.build(leaf)
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 3.6), glassM); gl.position.set(-s * 0.7, 2.15, 0.05), leaf.add(gl)
    return piv
  })
  // outside: the garden under snow, clipped yews, the moon
  {
    const O = bag(), om = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }); seed(8)
    O.add(paint(new THREE.PlaneGeometry(200, 200, 60, 60).rotateX(-Math.PI / 2), (c, x, y, z) => c.setRGB(0.32, 0.35, 0.42).multiplyScalar(0.85 + 0.3 * fbm2(x * 0.1, z * 0.1))), om, M(0, -0.05, 0))
    for (let i = 0; i < 90; i++) { const x = -W / 2 - rr(4, 70), z = rr(-60, 60); const h = rr(2, 5); O.add(paint(new THREE.ConeGeometry(h * 0.35, h, 10), (c, px, py, pz, nx, ny) => c.setRGB(0.02, 0.05, 0.03).lerp(new THREE.Color(0.4, 0.43, 0.5), smooth((ny - 0.35) / 0.3))), om, M(x, h / 2, z)) }
    for (let i = 0; i < 40; i++) { const x = rr(-30, 30), z = -Lr / 2 - rr(6, 60), h = rr(2, 4); O.add(paint(new THREE.SphereGeometry(h / 2, 12, 8), (c, px, py, pz, nx, ny) => c.setRGB(0.02, 0.05, 0.03).lerp(new THREE.Color(0.4, 0.43, 0.5), smooth((ny - 0.3) / 0.3))), om, M(x, h / 2, z)) }
    O.build(scene)
    const mh = halo(0xc8d4ff, 14, 0.8); mh.position.copy(moonDir).multiplyScalar(-150), scene.add(mh)
    snow(scene, { n: 6000, box: [-80, -W / 2 - 1, 0, 20, -60, 60], size: 0.06, falls: 2, wind: 0.8 })
  }
  // shafts of moonlight through the windows, in the dust of the room
  WIN.forEach(w => { const b = beam(16, 1.2, 2.6, 0x8a9ad0, 0.05); b.position.copy(w), b.lookAt(w.clone().add(moonDir)), scene.add(b) })

  // ---- the floor's shine: a planar mirror over the parquet, faded by Fresnel and broken up by the boards
  const refl = new Reflector(new THREE.PlaneGeometry(W, Lr), {
    textureWidth: 1024, textureHeight: 1024, clipBias: 0.003,
    shader: {
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv = textureMatrix * vec4(position, 1.); vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform sampler2D tDiffuse; varying vec4 vUv; varying vec3 vW;
        float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec3 v = normalize(cameraPosition - vW); float F = .04 + .96 * pow(1. - v.y, 5.);
          vec2 p = vW.xz / .1; float row = floor((p.x + p.y) / 6.); vec2 q = mod(row, 2.) < 1. ? p : p.yx; float id = hh(vec2(floor(q.x / 6. + floor(q.y) * .5), floor(q.y)) + row * 7.);
          vec4 uv = vUv; uv.xy += (id - .5) * .012 * uv.w;
          vec3 c = vec3(0.); for (int i = 0; i < 5; i++) { vec2 o = vec2(float(i - 2) * .0025, hh(vec2(float(i), id)) * .004 - .002) * uv.w; c += texture2DProj(tDiffuse, uv + vec4(o, 0., 0.)).rgb; }
          gl_FragColor = vec4(c / 5. * (.08 + .7 * F) * vec3(1., .9, .78), 1.);
        }`,
    },
  })
  refl.rotation.x = -Math.PI / 2, (refl.position.y = 0.002), Object.assign(refl.material, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), scene.add(refl)

  // ---- the chandelier: a frame (crown, stem, bowl, two tiers of S-scroll arms), candles, crystal
  const chain = new THREE.Group(); chain.position.set(0, Hc, 0), scene.add(chain)   // pivots at the hook
  const ch = new THREE.Group(); ch.position.y = -CH, chain.add(ch)
  const CB = bag(), tubeAlong = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), 24, r, 8)
  CB.add(new THREE.CylinderGeometry(0.06, 0.06, CH, 8).translate(0, CH / 2, 0), darkGiltM)
  for (let k = 0; k < 14; k++) CB.add(new THREE.TorusGeometry(0.06, 0.018, 6, 12).rotateY((k % 2) * Math.PI / 2), darkGiltM, M(0, 0.4 + k * 0.2, 0))
  CB.add(new THREE.LatheGeometry([[0, -1.3], [0.12, -1.25], [0.2, -1.05], [0.5, -0.7], [0.62, -0.5], [0.5, -0.38], [0.14, -0.3], [0.1, 0.2], [0.24, 0.35], [0.1, 0.5], [0.08, 0.9], [0.2, 1.0], [0, 1.1]].map(([r, y]) => new THREE.Vector2(r, y)), 40), giltM)
  const CAND = [], DROPS = []
  const tiers = [[12, 1.25, -0.55, 0], [5, 0.62, 0.35, 0.3]]
  for (const [n, r, y0, a0] of tiers) for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU, ca = Math.cos(a), sa = Math.sin(a), P = (u, h) => [ca * u, h, sa * u]
    CB.add(tubeAlong([P(0.2, y0 - 0.05), P(r * 0.35, y0 - 0.25), P(r * 0.75, y0 - 0.1), P(r * 0.95, y0 + 0.12), P(r, y0 + 0.2)], 0.026), giltM)
    CB.add(tubeAlong([P(r * 0.5, y0 - 0.2), P(r * 0.55, y0 - 0.38), P(r * 0.45, y0 - 0.42), P(r * 0.4, y0 - 0.34)], 0.012), giltM)
    CB.add(new THREE.CylinderGeometry(0.1, 0.05, 0.05, 16).translate(...P(r, y0 + 0.23)), giltM)   // bobeche
    CAND.push({ base: V(...P(r, y0 + 0.25)), h: 0.24 + rr(-0.02, 0.02) })
    DROPS.push({ hang: V(...P(r * 0.98, y0 + 0.2)), L: 0.16, th: [0, 0], w: [0, 0] })
  }
  CB.build(ch)
  // candles: wax with a slight translucence, a wick; flames (shader) that burn along the local air's up; a light each
  const waxM = new THREE.MeshStandardMaterial({ color: 0xece3cf, roughness: 0.6, emissive: 0x3a2a10, emissiveIntensity: 0.4 })
  const flameMat = new THREE.ShaderMaterial({
    uniforms: { time: U.time },
    vertexShader: `uniform float time; attribute float seed; varying float vY; varying vec3 vN, vV; void main(){ vY = position.y / .09; vec3 p = position; float w = sin(time * 17. + seed * 9.) * .004 * vY; p.x += w;
      vec4 mv = modelViewMatrix * vec4(p, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vY; varying vec3 vN, vV; void main(){ float f = pow(abs(dot(vN, vV)), .8); vec3 c = mix(vec3(.4, .5, 1.2), mix(vec3(5., 3.2, 1.3), vec3(3., 1.3, .3), vY), smoothstep(.05, .3, vY)); gl_FragColor = vec4(c * f * smoothstep(1., .6, vY), 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })
  const flameGeo = new THREE.SphereGeometry(0.018, 12, 10).scale(1, 2.6, 1).translate(0, 0.045, 0); flameGeo.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(flameGeo.attributes.position.count), 1))
  CAND.forEach((c, i) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, c.h, 14).translate(0, c.h / 2, 0), waxM); m.position.copy(c.base), ch.add(m)
    c.flame = new THREE.Mesh(flameGeo, flameMat), c.flame.position.copy(c.base).add(V(0, c.h + 0.005, 0)), ch.add(c.flame)
    c.light = new THREE.PointLight(0xffb066, 1.6, 0, 2), c.light.position.copy(c.flame.position).add(V(0, 0.05, 0)), ch.add(c.light)
    c.halo = halo(0xffb060, 0.5, 0.7), c.halo.position.copy(c.light.position), ch.add(c.halo)
  })
  // the crystal: swags of beads between the arms, and a drop under each arm. Faceted; each facet sends back a glint of
  // a candle in a colour of its own (the dispersion of lead glass)
  const crystalM = new THREE.ShaderMaterial({
    uniforms: { time: U.time },
    vertexShader: `varying vec3 vN, vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vN, vW; float hh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main(){ vec3 v = normalize(vW - cameraPosition), n = normalize(vN); vec3 r = reflect(v, n), t = refract(v, n, .66);
        float k = hh(floor(n * 6.) + floor(vW * 40.)), s = pow(max(0., dot(normalize(r + t * .5), normalize(vec3(sin(k * 40.), .6, cos(k * 40.))))), 30.);
        vec3 spec = .5 + .5 * cos(6.2831 * (k + vec3(0., .33, .67)));
        float F = .1 + .9 * pow(1. - abs(dot(v, n)), 3.);
        gl_FragColor = vec4(vec3(.06, .065, .08) + vec3(1., .85, .6) * F * .35 + spec * s * 6., .55 + F * .4); }`,
    transparent: true, depthWrite: false,
  })
  {
    const XB = bag(), bead = new THREE.OctahedronGeometry(0.022, 0)
    for (const [n, r, y0, a0] of tiers) for (let i = 0; i < n; i++) {
      const a1 = a0 + (i / n) * TAU, a2 = a0 + ((i + 1) / n) * TAU
      for (let s = 1; s < 12; s++) { const u = s / 12, a = lerp(a1, a2, u), sag = Math.sin(Math.PI * u) * 0.22, rr0 = r * 0.96; XB.add(bead.clone(), crystalM, M(Math.cos(a) * rr0, y0 + 0.18 - sag, Math.sin(a) * rr0, u * 3, u * 5, 0)) }
    }
    for (let k = 0; k < 6; k++) for (let s = 0; s < 18; s++) { const a = (k / 6) * TAU + s * 0.06, y = -1.25 + s * 0.05; XB.add(bead.clone(), crystalM, M(Math.cos(a) * (0.15 + Math.sin((s / 17) * Math.PI) * 0.45), y, Math.sin(a) * (0.15 + Math.sin((s / 17) * Math.PI) * 0.45))) }
    XB.build(ch)
  }
  const dropGeo = new THREE.OctahedronGeometry(0.05, 0).scale(0.7, 1.6, 0.35).translate(0, -0.08, 0)
  DROPS.forEach(d => { d.g = new THREE.Group(); d.g.position.copy(d.hang), ch.add(d.g); const m = new THREE.Mesh(dropGeo, crystalM); m.position.y = -d.L + 0.08, d.g.add(m); d.tip = m })

  // ---- rainbows: each drop bends the light of its nearest candles (~40°) and spreads it into a spectrum on the room
  const NRB = DROPS.length * 3, rbGeo = new THREE.PlaneGeometry(1, 1)
  const rbMat = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vUv; void main(){ vec3 sp = clamp(vec3(1.5 - abs(vUv.x * 4. - 1.), 1.5 - abs(vUv.x * 4. - 2.), 1.5 - abs(vUv.x * 4. - 3.)), 0., 1.); float a = smoothstep(.5, .2, abs(vUv.y - .5)) * smoothstep(0., .15, vUv.x) * smoothstep(1., .85, vUv.x); gl_FragColor = vec4(sp * a * .9, 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  })
  const rainbows = new THREE.InstancedMesh(rbGeo, rbMat, NRB); rainbows.frustumCulled = false, scene.add(rainbows)
  const roomHit = (o, d) => { let tb = 1e9, n = V(); for (const [ax, lim] of [[0, W / 2], [1, Hc], [1, 0], [2, Lr / 2], [0, -W / 2], [2, -Lr / 2]]) { const dv = d.getComponent(ax), ov = o.getComponent(ax); if (Math.abs(dv) < 1e-6) continue; const t = (lim - ov) / dv; if (t > 0.01 && t < tb) (tb = t), n.set(0, 0, 0).setComponent(ax, -Math.sign(dv)) } return [o.clone().addScaledVector(d, tb), n, tb] }

  // ---- the draught: a jet from the doorway when the doors blow open, decaying in time and with distance
  const DOOR = V(0, 2, -Lr / 2)
  const draught = (t, P, o = V()) => { const lt = ((t % LOOP) + LOOP) % LOOP, a = lt - 6; if (a < 0) return o.set(0, 0, 0); const s = 5.5 * Math.exp(-a / 3.5) * smooth(a / 0.4), d = P.clone().sub(DOOR), r = d.length(); return o.copy(d).normalize().multiplyScalar(s / (1 + r * r * 0.012)) }
  const doorAngle = t => { const lt = ((t % LOOP) + LOOP) % LOOP, a = lt - 6; return a < 0 ? 0 : a < 26 ? 1.15 * smooth(a / 0.6) * (1 + 0.12 * Math.exp(-a) * Math.sin(a * 9)) : 1.15 * (1 - smooth((a - 26) / 4)) }

  // ---- the physics: the chandelier a spherical pendulum (small-angle about the hook), the drops pendula riding on it
  const PH = { th: [0, 0], w: [0, 0], push: [0, 0] }, wn = Math.sqrt(G / (CH + 0.6)), DTp = 1 / HZ
  const acc = new Map()
  const stepPh = (t, dt) => {
    // the draught's push on the crystal (≈ 0.5 ρ Cd A v², A ≈ 1 m²) over its mass (90 kg); drag; a click
    const dr = draught(t, V(0, Hc - CH, 0)), fx = 0.5 * 1.2 * 1.1 * dr.x * Math.abs(dr.x) / 90, fz = 0.5 * 1.2 * 1.1 * dr.z * Math.abs(dr.z) / 90
    const al = [0, 0]
    for (const [a, f] of [[0, fx], [1, fz]]) { al[a] = -wn * wn * PH.th[a] - 0.06 * PH.w[a] + (f + PH.push[a]) / (CH + 0.6); PH.w[a] += al[a] * dt, (PH.th[a] += PH.w[a] * dt) }
    PH.push = [0, 0]
    // the frame's acceleration at an arm (translational part of the swing, small angles): a ≈ L·θ̈ horizontally
    const ax = (CH + 0.6) * al[0], az = (CH + 0.6) * al[1]
    DROPS.forEach(d => {
      const L = d.L
      for (const [a, aa] of [[0, ax], [1, az]]) { const th = d.th[a], w = d.w[a]; d.w[a] += (-(G / L) * Math.sin(th) - (aa / L) * Math.cos(th) - 0.9 * w) * dt, (d.th[a] += d.w[a] * dt) }
    })
    PH.ax = ax, (PH.az = az)
  }
  // whole loops at load so the swing at the loop's start is what the end leaves (the swing mostly dies within a loop)
  let simT = 0
  for (let k = 0; k < LOOP * HZ * 2; k++) stepPh(k * DTp, DTp)
  const S0 = JSON.stringify({ PH, D: DROPS.map(d => [d.th, d.w]) }), restore = () => { const s = JSON.parse(S0); Object.assign(PH, s.PH); DROPS.forEach((d, i) => ([d.th, d.w] = s.D[i])); simT = 0 }
  restore()

  const ray = new THREE.Raycaster()
  if (!REC) renderer.domElement.addEventListener('pointerdown', () => { if (!pointer.active) return; const f = V(); camera.getWorldDirection(f); PH.push = [f.x * 30, f.z * 30] })

  const cam = rig([
    { p: [3.5, 1.7, 12.5], l: [0, 6.2, -2], w: 1.2, hold: 0.3 },
    { p: [-5, 2.6, 5], l: [1, 6.6, -1], w: 1 },
    { p: [1.6, 6.2, 2.6], l: [0, 6.7, 0], w: 1.1, hold: 0.35 },
    { p: [5.5, 1.4, -6], l: [-2, 3, -13], w: 1.1, hold: 0.3 },
    { p: [-3, 8.6, -8], l: [0, 4, 6], w: 1 },
  ], { mouse: 0.4 })

  const up = V(), tmp = V(), qd = new THREE.Quaternion(), mI = new THREE.Matrix4(), Y = V(0, 1, 0)
  return t => {
    cam(camera, U.phase.value)
    // fixed steps; recorded (or after a jump back), from the loop's start
    if (t < simT - 0.5 || (REC && t < simT)) restore()
    while (simT < t) stepPh(simT, DTp), (simT += DTp)
    chain.rotation.set(PH.th[1], 0, -PH.th[0])
    doors.forEach((d, i) => (d.rotation.y = (i ? -1 : 1) * doorAngle(t)))
    ch.updateWorldMatrix(true, true)
    // flames: along gravity minus the wick's acceleration, plus the draught where the candle is
    CAND.forEach((c, i) => {
      const P = c.flame.getWorldPosition(tmp.set(0, 0, 0)), dr = draught(t, P)
      up.set(-PH.ax * 0.9 - dr.x * 0.5, G, -PH.az * 0.9 - dr.z * 0.5).normalize()
      qd.setFromUnitVectors(Y, up); const pq = ch.getWorldQuaternion(new THREE.Quaternion()).invert(); c.flame.quaternion.copy(pq.multiply(qd))
      const fl = 0.85 + 0.1 * Math.sin(t * 13 + i * 2.1) * Math.sin(t * 7.7 + i) - 0.25 * smooth(dr.length() / 3)
      c.flame.scale.setScalar(fl), (c.light.intensity = 1.6 * fl), (c.halo.material.opacity = 0.6 * fl)
    })
    DROPS.forEach(d => d.g.rotation.set(d.th[1], 0, -d.th[0]))
    // the rainbows: from each drop, the two nearest candles' light bent ~40° (downward and out, turned by the drop's swing)
    let k = 0
    DROPS.forEach((d, i) => {
      const P = d.tip.getWorldPosition(V())
      for (let j = 0; j < 3; j++) {
        const cnd = CAND[(i + j * 5) % NC].light.getWorldPosition(V()), din = P.clone().sub(cnd).normalize()
        const ax2 = V().crossVectors(din, Y).normalize(); if (ax2.lengthSq() < 0.1) ax2.set(1, 0, 0)
        const dev = 0.7 + 0.15 * j + d.th[0] * 2 + d.th[1] * 1.5, dout = din.clone().applyAxisAngle(ax2, dev).applyAxisAngle(Y, (hash(i * 3 + j) - 0.5) * 1.2 + d.th[1] * 3)
        const [hp, n, dist] = roomHit(P, dout), sz = 0.08 + dist * 0.05
        mI.lookAt(V(), n, Math.abs(n.y) > 0.5 ? V(1, 0, 0) : Y).setPosition(hp.addScaledVector(n, 0.01)).multiply(new THREE.Matrix4().makeScale(sz * 3, sz, 1)).multiply(new THREE.Matrix4().makeRotationZ(hash(i + j * 7) * TAU))
        rainbows.setMatrixAt(k++, mI)
      }
    })
    rainbows.instanceMatrix.needsUpdate = true
  }
}, { loop: LOOP, eye: [3.5, 1.7, 12.5], fog: 0.005, bloom: 0.45, parallax: 0, poster: 0.25 })
