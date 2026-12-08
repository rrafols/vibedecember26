import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Reflector } from 'three/addons/objects/Reflector.js'

// sleeper: the night train over the viaduct. Eight arches of stone carry the line across a frozen river between two
// tunnels; a steam engine brings eight sleeping cars out of the mountain and across, each lit from inside (the eight
// lights), their glow sliding along the parapets, the snow and the pines below, mirrored in the river ice, the smoke above
// them lit by the windows. Snow is falling. Click a carriage: its blinds come down (or up). Click anywhere else: the whistle.
// Hold: the driver opens the regulator. Double-click: ride alongside the train. Move: look round the valley.
const LOOP = 30, NCAR = 8, DECK = 30.6, SPAN = 13, PORT = 52, CARL = 19.5, GAP = 0.8, LOCO = 22
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const patch = (mat, key, fn) => ((mat.onBeforeCompile = fn), (mat.customProgramCacheKey = () => key), mat)
const n2 = (x, z) => Math.sin(x * 0.021 + Math.sin(z * 0.017) * 1.7) * Math.cos(z * 0.019 - x * 0.006) + 0.5 * Math.sin(x * 0.053 + z * 0.041 + 1.3) * Math.sin(z * 0.047 - 0.7) + 0.25 * Math.sin(x * 0.11 - z * 0.09)
const H = (x, z) => { // the valley: walls up to the line, the hills it tunnels into, mountains beyond, the river's bed
  const ax = Math.abs(x)
  return 34 * sm(10, 58, ax) + 26 * sm(48, 64, ax) * Math.exp(-(z * z) / 2500) + 150 * sm(64, 320, ax) * (0.7 + 0.3 * n2(x * 0.5, z * 0.5)) + 6 * n2(x, z) * sm(8, 30, ax)
    - 2.5 * (1 - sm(5, 11, ax)) + 90 * sm(-150, -520, z) * (0.6 + 0.4 * n2(x * 0.3, z)) + 50 * sm(160, 600, z)
}
const headAt = p => -70 + 318 * p // where the engine's front is, over the loop: out of one tunnel and the last car into the other

go('sleeper', ({ scene, camera, renderer }) => {
  camera.near = 0.3, (camera.far = 4000), (camera.fov = 38), camera.updateProjectionMatrix(), (renderer.toneMappingExposure = 1.15)
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.07)), (scene.environmentIntensity = 0.05)
  const moonDir = V(-0.45, 0.32, -1).normalize(), moon = new THREE.DirectionalLight(C.haze, 0.18); moon.position.copy(moonDir).multiplyScalar(100), scene.add(moon)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3)
  const LP = Array.from({ length: NCAR }, () => V(0, -999, 0)), LI = new Array(NCAR).fill(1), blind = new Array(NCAR).fill(0)
  const W = { ...U, LP: { value: LP }, LI: { value: LI }, lc: { value: lc }, blind: { value: blind } }
  const lights = LP.map(() => { const l = new THREE.PointLight(lc, 120, 110, 2); scene.add(l); return l })
  const L1 = o => (o.layers.enable(1), o) // things the river ice reflects

  // ---- snow on everything: world-space materials with snow settling on what faces up
  const wpos = s => (s.vertexShader = 'varying vec3 vW, vNw;\n' + s.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
    { vec4 w4 = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
      w4 = instanceMatrix * w4; vNw = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
      #else
      vNw = normalize(mat3(modelMatrix) * objectNormal);
      #endif
      vW = (modelMatrix * w4).xyz; }`), (s.fragmentShader = noise + 'varying vec3 vW, vNw;\n' + s.fragmentShader))
  const terrainM = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), 'terrain', s => {
    wpos(s)
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float rock = smoothstep(.82, .64, vNw.y + .08 * snoise(vW * .08)), n = snoise(vW * .05) * .5 + .5;
      vec3 snow = mix(vec3(.62, .66, .76), vec3(.8, .82, .9), n) * (.92 + .08 * snoise(vW * 1.3));
      diffuseColor.rgb = mix(snow, vec3(.07, .07, .08) * (.7 + .6 * n), rock);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 cell = floor(vW * 3.); float sp = step(.985, fract(sin(dot(cell, vec3(12.9, 78.2, 37.7))) * 43758.)); totalEmissiveRadiance += vec3(.6, .7, .9) * sp * .25 * smoothstep(.7, .9, vNw.y); }`)
  })
  const tg = new THREE.PlaneGeometry(1600, 1400, 320, 280).rotateX(-Math.PI / 2), tp = tg.attributes.position
  for (let i = 0; i < tp.count; i++) tp.setY(i, H(tp.getX(i), tp.getZ(i)))
  tg.computeVertexNormals()
  scene.add(new THREE.Mesh(tg, terrainM))
  // the pines, snow on their boughs
  const pineG = mergeGeometries([new THREE.CylinderGeometry(0.06, 0.09, 0.5, 5).translate(0, 0.25, 0), ...[[0.55, 0.42, 0.5], [0.44, 0.38, 0.82], [0.33, 0.3, 1.1], [0.2, 0.26, 1.36]].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 12).translate(0, y, 0))].map(g => (g.deleteAttribute('uv'), g)))
  const pineM = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), 'pine', s => {
    wpos(s)
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(.018, .04, .032) * (.8 + .4 * snoise(vW * .9)), vec3(.6, .64, .74), smoothstep(.72, .95, vNw.y) * (.45 + .55 * smoothstep(-.4, .4, snoise(vW * .3))));')
  })
  const NT = 7000, pines = new THREE.InstancedMesh(pineG, pineM, NT), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), e3 = new THREE.Euler()
  let nt = 0
  for (let tries = 0; nt < NT && tries < NT * 6; tries++) {
    const x = R(-420, 420), z = R(-480, 160), h = H(x, z), sl = Math.hypot(H(x + 2, z) - h, H(x, z + 2) - h) / 2
    if (Math.abs(x) < 10 || (Math.abs(z) < 10 && Math.abs(x) < 90) || sl > 0.9 || h > 130 || (z > 12 && Math.abs(x) < 30 + z * 0.55)) continue
    const sc = R(7, 15) * (1 - 0.4 * sm(60, 130, h))
    pines.setMatrixAt(nt++, m4.compose(V(x, h - 0.3, z), qq.setFromEuler(e3.set(R(-0.05, 0.05), R(TAU), R(-0.05, 0.05))), V(sc * R(0.85, 1.1), sc, sc * R(0.85, 1.1))))
  }
  pines.count = nt, scene.add(pines)

  // ---- the viaduct: piers, eight arches, deck, parapets, track; stone in courses, snow on every ledge
  const stoneM = (patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), 'stone', s => {
    wpos(s)
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float row = floor(vW.y / .62), u = (abs(vNw.x) > .7 ? vW.z : vW.x) + row * .53, col = floor(u / 1.25);
        float mort = smoothstep(.0, .05, fract(vW.y / .62)) * smoothstep(.0, .04, fract(u / 1.25));
        float bk = fract(sin(row * 17.3 + col * 7.1) * 4375.8);
        vec3 st = vec3(.22, .2, .19) * (.7 + .5 * bk) * (.85 + .3 * snoise(vW * 2.)) * (.45 + .55 * mort);
        float snow = smoothstep(.55, .8, vNw.y) + smoothstep(.5, 1., snoise(vW * .7) * .5 + .5) * .15 * step(.0, vNw.y);
        diffuseColor.rgb = mix(st, vec3(.75, .78, .86), clamp(snow, 0., 1.)); }`)
  }))
  const via = new THREE.Group(); scene.add(via)
  const add = (g, x, y, z) => { const m = L1(new THREE.Mesh(g, stoneM)); m.position.set(x, y, z), via.add(m); return m }
  const SPRING = DECK - 8.2
  for (let k = 0; k <= NCAR; k++) {
    const x = -PORT + k * SPAN, gnd = Math.min(H(x, -3.5), H(x, 3.5)) - 2, h = SPRING - gnd
    if (h > 0.5) { const g = new THREE.BoxGeometry(3, h, 7.2, 1, 6, 1), pp = g.attributes.position; for (let i = 0; i < pp.count; i++) { const f = 1 + (0.5 - (pp.getY(i) / h + 0.5)) * Math.min(0.35, h / 70); pp.setX(i, pp.getX(i) * f), pp.setZ(i, pp.getZ(i) * f) } g.computeVertexNormals(), add(g, x, gnd + h / 2, 0) }
    if (k < NCAR) {
      const sh = new THREE.Shape(), rA = SPAN / 2 - 1.5, hh = DECK - 0.8 - SPRING
      sh.moveTo(-SPAN / 2, 0), sh.lineTo(-rA, 0), sh.absarc(0, 0, rA, Math.PI, 0, true), sh.lineTo(SPAN / 2, 0), sh.lineTo(SPAN / 2, hh), sh.lineTo(-SPAN / 2, hh), sh.closePath()
      add(new THREE.ExtrudeGeometry(sh, { depth: 6.6, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -3.3), x + SPAN / 2, SPRING, 0)
    }
  }
  add(new THREE.BoxGeometry(2 * PORT + 8, 0.8, 7.6), 0, DECK - 0.4, 0)
  ;[-1, 1].forEach(sd => { add(new THREE.BoxGeometry(2 * PORT + 8, 1.1, 0.45), 0, DECK + 0.55, sd * 3.6); add(new THREE.BoxGeometry(2 * PORT + 8, 0.3, 0.9), 0, DECK - 0.95, sd * 3.85) })
  // the portals: stone faces with the tunnel mouth, dark inside
  ;[-1, 1].forEach(sd => {
    const sh = new THREE.Shape(); sh.moveTo(-9, -4), sh.lineTo(9, -4), sh.lineTo(9, 11), sh.lineTo(-9, 11), sh.closePath()
    const hole = new THREE.Path(); hole.moveTo(-2.9, 0), hole.lineTo(-2.9, 4.2), hole.absarc(0, 4.2, 2.9, Math.PI, 0, true), hole.lineTo(2.9, 0), hole.closePath(), sh.holes.push(hole)
    const pf = add(new THREE.ExtrudeGeometry(sh, { depth: 1.5, bevelEnabled: false, curveSegments: 16 }), sd * (PORT + 1.5), DECK, 0); pf.rotation.y = sd * Math.PI / 2
    const dark = L1(new THREE.Mesh(new THREE.BoxGeometry(30, 7.5, 5.6), new THREE.MeshBasicMaterial({ color: 0x000000 }))); dark.position.set(sd * (PORT + 17), DECK + 3.5, 0), via.add(dark)
  })
  // the track: rails and sleepers, on into the tunnels
  const railM = new THREE.MeshStandardMaterial({ color: 0x8a9098, metalness: 1, roughness: 0.3 })
  ;[-0.72, 0.72].forEach(z => { const r = L1(new THREE.Mesh(new THREE.BoxGeometry(2 * PORT + 60, 0.14, 0.08), railM)); r.position.set(0, DECK + 0.15, z), via.add(r) })
  const NSL = Math.floor((2 * PORT + 60) / 0.65), slp = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, 0.14, 2.5), new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.9 }), NSL)
  for (let i = 0; i < NSL; i++) slp.setMatrixAt(i, m4.makeTranslation(-PORT - 30 + i * 0.65, DECK + 0.03, 0))
  via.add(slp)

  // ---- the river: ice that mirrors the viaduct and the train (a planar reflection, only of what's on layer 1), with
  // snow drifted over it in patches and cracks through it
  const ice = new Reflector(new THREE.PlaneGeometry(24, 1400), { textureWidth: 1024, textureHeight: 1024, color: 0x5a6478, multisample: 0 })
  ice.rotation.x = -Math.PI / 2, ice.position.set(0, -2.2, 0), scene.add(ice)
  ice.getReflectionCamera(camera).layers.set(1)
  const iceTop = new THREE.Mesh(new THREE.PlaneGeometry(24, 1400).rotateX(-Math.PI / 2), patch(new THREE.MeshStandardMaterial({ color: 0xc0c8d8, roughness: 0.6, transparent: true, depthWrite: false }), 'icetop', s => {
    wpos(s)
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float drift = smoothstep(.1, .55, snoise(vW * vec3(.09, 1., .03)) + abs(vW.x) * .09), crack = smoothstep(.04, .0, abs(snoise(vW * vec3(.5, 1., .2)))) * .7;
        diffuseColor.a = clamp(drift + crack * .5, 0., 1.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .94, 1.), crack); }`)
  }))
  iceTop.position.set(0, -2.15, 0), scene.add(iceTop)

  // ---- the sky: stars, a moon behind thin cloud, the mountains' snow glowing faintly under it
  scene.add(L1(new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { haze: U.haze, ink: U.ink, moonDir: { value: moonDir }, bg: { value: new THREE.Color(C.bg) } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 haze, ink, moonDir, bg; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vD); float up = max(d.y, 0.);
        vec3 c = mix(bg * 1.4 + haze * .03, bg * .6, smoothstep(0., .5, up));
        float md = dot(d, moonDir), cl = smoothstep(-.2, .6, snoise(d * vec3(3., 9., 3.)) + snoise(d * 11.) * .4);
        c += haze * (.12 * pow(max(md, 0.), 60.) + .25 * pow(max(md, 0.), 600.)) * (1. - cl * .5) + ink * smoothstep(.9994, .9996, md) * .8 * (1. - cl * .7);
        c += haze * cl * .012 * smoothstep(.0, .3, up);
        vec3 cell = floor(d * 1100.); c += ink * step(.993, h(cell)) * pow(h(cell + 5.), 6.) * 1.2 * (1. - cl) * smoothstep(.02, .2, up);
        gl_FragColor = vec4(c, 1.);
      }`,
  }))))

  // ---- the train: an engine (boiler, cab, tender, rods), eight sleeping cars (instanced: windows, blinds, people), bogies
  const coachG = (() => {
    const sh = new THREE.Shape(); sh.moveTo(-1.45, 0), sh.lineTo(1.45, 0), sh.lineTo(1.45, 2.85), sh.quadraticCurveTo(1.3, 3.55, 0, 3.62), sh.quadraticCurveTo(-1.3, 3.55, -1.45, 2.85), sh.closePath()
    return new THREE.ExtrudeGeometry(sh, { depth: CARL, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.06, bevelSegments: 2, curveSegments: 10 }).rotateY(Math.PI / 2).translate(-CARL / 2, 0.95, 0)
  })()
  coachG.setAttribute('ci', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3, 4, 5, 6, 7]), 1))
  const coachM = (patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.2 }), 'coach', s => {
    Object.assign(s.uniforms, W)
    s.vertexShader = 'attribute float ci; varying float vCi; varying vec3 vLo, vNo;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCi = ci; vLo = position; vNo = normal;')
    s.fragmentShader = noise + `uniform float LI[${NCAR}], blind[${NCAR}]; uniform vec3 lc; varying float vCi; varying vec3 vLo, vNo;
      float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
      ` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        int k = int(vCi + .5); float side = step(.85, abs(vNo.z)), u = vLo.x + ${(CARL / 2).toFixed(2)};
        vec3 body = mix(vec3(.05, .07, .16), vec3(.1, .03, .05), step(2.05, vLo.y));                       // two-tone livery
        body = mix(body, vec3(.55, .42, .2), smoothstep(.03, .0, abs(vLo.y - 2.05)) * side);               // the gold line
        float roof = smoothstep(.55, .8, vNo.y); body = mix(body, mix(vec3(.12), vec3(.78, .8, .88), smoothstep(-.2, .4, snoise(vLo * vec3(.5, 2., 2.) + vCi * 9.))), roof);
        float cell = floor((u - 1.6) / 2.1), cu = fract((u - 1.6) / 2.1), wy = (vLo.y - 2.35) / .95;
        float win = side * step(0., cell) * step(cell, 7.) * step(.14, cu) * step(cu, .86) * step(0., wy) * step(wy, 1.);
        float down = step(hh(vec2(cell, vCi)), .22) + blind[k], person = step(.62, hh(vec2(cell + 7., vCi))) * smoothstep(.22, .12, length(vec2((cu - .5) * 1.6, wy - .35 - .25 * step(.5, hh(vec2(cell, vCi + 3.))))));
        float lit = LI[k] * mix(1. - person * .85, .3 + .2 * smoothstep(.0, .1, abs(fract(wy * 8.) - .5)), clamp(down, 0., 1.));
        vec3 glass = lc * lit * 1.6 * (.85 + .3 * wy);
        diffuseColor.rgb = mix(body, vec3(.02), win);
        float door = side * (step(u, 1.3) * step(.5, u) + step(${(CARL - 1.3).toFixed(2)}, u) * step(u, ${(CARL - 0.5).toFixed(2)})) * step(1., vLo.y) * step(vLo.y, 3.4);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .03, .05), door * (1. - win));`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glass * win;')
  }))
  const coaches = new THREE.InstancedMesh(coachG, coachM, NCAR); L1(coaches), (coaches.frustumCulled = false), scene.add(coaches)
  const darkM = new THREE.MeshStandardMaterial({ color: 0x101014, roughness: 0.6, metalness: 0.5 })
  const under = new THREE.InstancedMesh(new THREE.BoxGeometry(CARL - 1, 0.5, 2.4), darkM, NCAR), bellows = new THREE.InstancedMesh(new THREE.BoxGeometry(GAP + 0.4, 2.6, 2.1), darkM, NCAR)
  const bogie = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 0.45, 2.2), darkM, NCAR * 2), wheels = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.46, 0.46, 0.14, 16).rotateX(Math.PI / 2), darkM, NCAR * 8)
  ;[under, bellows, bogie, wheels].forEach(o => (L1(o), (o.frustumCulled = false), scene.add(o)))
  const engine = new THREE.Group(); L1(engine), scene.add(engine)
  const engM = new THREE.MeshStandardMaterial({ color: 0x0c0d12, roughness: 0.35, metalness: 0.6 }), brassM = new THREE.MeshStandardMaterial({ color: 0xb08840, roughness: 0.3, metalness: 1 })
  const part = (g, m, x, y, z) => { const o = L1(new THREE.Mesh(g, m)); o.position.set(x, y, z), engine.add(o); return o }
  part(new THREE.CylinderGeometry(1.0, 1.0, 8.6, 24).rotateZ(Math.PI / 2), engM, -4.6, 3.2, 0)
  part(new THREE.CylinderGeometry(1.08, 1.08, 1.3, 24).rotateZ(Math.PI / 2), engM, -0.6, 3.2, 0)
  part(new THREE.CylinderGeometry(0.34, 0.42, 1.3, 16), engM, -1.2, 4.6, 0), part(new THREE.SphereGeometry(0.55, 16, 10, 0, TAU, 0, Math.PI / 2), brassM, -4.8, 4.1, 0)
  part(new THREE.BoxGeometry(3.2, 3.1, 2.9), engM, -10.4, 3.4, 0), part(new THREE.BoxGeometry(3.6, 0.2, 3.2), engM, -10.4, 5.0, 0)
  const cabGlow = part(new THREE.PlaneGeometry(1.2, 0.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(C.accent).multiplyScalar(0.6) }), -9.7, 3.9, 1.46)
  part(new THREE.BoxGeometry(7, 2.7, 2.8), engM, -16.2, 2.5, 0), part(new THREE.BoxGeometry(6.2, 0.6, 2.4), new THREE.MeshStandardMaterial({ color: 0xa8b0c0, roughness: 0.9 }), -16.2, 4.0, 0)
  part(new THREE.BoxGeometry(21, 0.4, 2.7), engM, -9.6, 1.3, 0), part(new THREE.BoxGeometry(0.4, 1.2, 3.0), new THREE.MeshStandardMaterial({ color: 0x5a0e10, roughness: 0.5 }), 0.2, 1.4, 0)
  const drivers = [], rods = []
  ;[-1, 1].forEach(sd => {
    for (let k = 0; k < 3; k++) { const w = part(new THREE.CylinderGeometry(0.95, 0.95, 0.16, 24).rotateX(Math.PI / 2), engM, -4.2 - k * 2.2, 1.0, sd * 1.25); drivers.push(w); w.add(L1(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.2), brassM))) }
    for (let k = 0; k < 2; k++) part(new THREE.CylinderGeometry(0.45, 0.45, 0.14, 16).rotateX(Math.PI / 2), engM, -0.6 - k * 1.3, 0.5, sd * 1.2)
    rods.push(part(new THREE.BoxGeometry(4.6, 0.14, 0.08), brassM, -6.4, 1.0, sd * 1.38))
  })

  // ---- smoke from the chimney and steam from the whistle: closed-form particles, each born at its own moment on the loop
  const NSM = 4200, smG = new THREE.BufferGeometry(), sme = new Float32Array(NSM * 4)
  for (let i = 0; i < NSM; i++) sme.set([i / NSM, R(), R(), R()], i * 4)
  smG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NSM * 3), 3)), smG.setAttribute('e', new THREE.BufferAttribute(sme, 4))
  const HIST = 512, hist = new Float32Array(HIST) // where the chimney was (x) at each 1/HIST of the loop: the smoke remembers
  const SMU = { ...W, hist: { value: new THREE.DataTexture(hist, HIST, 1, THREE.RedFormat, THREE.FloatType) }, whist: { value: -99 }, whx: { value: 0 } }
  for (let i = 0; i < HIST; i++) hist[i] = headAt(i / HIST) - 1.2
  SMU.hist.value.needsUpdate = true
  const smoke = new THREE.Points(smG, new THREE.ShaderMaterial({
    uniforms: SMU, transparent: true, depthWrite: false,
    vertexShader: `uniform float phase, LI[${NCAR}], whist, whx, time; uniform vec3 LP[${NCAR}], lc, haze; uniform vec2 res; uniform sampler2D hist; attribute vec4 e; varying vec4 vC;
      void main(){
        float age = fract(phase - e.x) * ${LOOP}.;                      // seconds since this puff left the chimney
        float x0 = texture2D(hist, vec2(e.x, .5)).r, life = 9.;
        vec3 p = vec3(x0, ${(DECK + 5.3).toFixed(2)}, 0.);
        float g = 1. - exp(-age * .5);
        p += vec3(-4. * g - age * .8 + (e.y - .5) * age * .6, 1.6 + age * 1.7 - age * age * .035, -age * 1.6 + (e.z - .5) * age * 1.2);
        p += vec3(sin(age * 1.3 + e.w * 9.), sin(age * .9 + e.y * 7.) * .6, cos(age * 1.1 + e.z * 8.)) * age * .35;
        float a = (1. - smoothstep(life * .4, life, age)) * smoothstep(0., .25, age) * step(abs(x0), ${(PORT + 1).toFixed(1)});
        // the whistle: a white burst
        float wa = time - whist;
        if (e.w < .12 && wa > 0. && wa < 3.) { p = vec3(whx, ${(DECK + 5.1).toFixed(2)}, 0.) + vec3((e.y - .5) * 3. - wa * 3., wa * 2.2 + e.z * 1.5, (e.z - .5) * 2.5) * (1. - exp(-wa * 2.)); a = (1. - smoothstep(.5, 3., wa)) * 1.2; age = wa; }
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        vec3 c = haze * .1; for (int i = 0; i < ${NCAR}; i++) { vec3 d = LP[i] - p; c += lc * LI[i] * 6. / (6. + dot(d, d)); }
        gl_PointSize = (1.2 + age * .9) * (.6 + e.y * .8) * res.y * .55 / -mv.z;
        vC = vec4(c * .9, a * .22);
      }`,
    fragmentShader: 'varying vec4 vC; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(.5, .05, r)); }',
  }))
  smoke.frustumCulled = false, L1(smoke), scene.add(smoke)
  // falling snow, wrapping once a loop
  const NSN = 26000, sn = new Float32Array(NSN * 3), snd = new Float32Array(NSN * 2)
  for (let i = 0; i < NSN; i++) sn.set([R(-110, 110), R(0, 44), R(-40, 110)], i * 3), snd.set([R(0.5, 1.5), R()], i * 2)
  const snG = new THREE.BufferGeometry(); snG.setAttribute('position', new THREE.BufferAttribute(sn, 3)), snG.setAttribute('d', new THREE.BufferAttribute(snd, 2))
  scene.add(Object.assign(new THREE.Points(snG, new THREE.ShaderMaterial({
    uniforms: W, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float phase, LI[${NCAR}]; uniform vec3 LP[${NCAR}], lc, haze; uniform vec2 res; attribute vec2 d; varying vec3 vC;
      void main(){
        float a = phase * 6.2831853; vec3 p = position;
        p.y = mod(p.y - phase * 44., 44.) - 4.; p.x += 2.5 * sin(a * 2. + d.y * 6.28 + p.y * .1) - phase * 0.; p.z += 1.5 * cos(a * 3. + d.y * 9.);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        vec3 c = haze * .09; for (int i = 0; i < ${NCAR}; i++) { vec3 q = LP[i] - p; c += lc * LI[i] * 2. / (1. + dot(q, q)); }
        gl_PointSize = clamp(d.x * res.y * .05 / -mv.z, 1., 9.);
        vC = c * min(1., 30. / -mv.z);
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vC * smoothstep(.5, .0, r), 1.); }',
  })), { frustumCulled: false }))

  // ---- input
  let s = 0, last = 0, holding = false, downAt = 0, rate = 1, ride = 0, rideT = 0, whistleT = -99
  const blindT = new Array(NCAR).fill(0), carX = new Array(NCAR).fill(0)
  addEventListener('pointerdown', () => ((holding = true), (downAt = performance.now())))
  addEventListener('pointerup', e => {
    holding = false
    if (performance.now() - downAt > 250) return
    const sx = (e.clientX / innerWidth) * 2 - 1, sy = 1 - (e.clientY / innerHeight) * 2
    let best = -1, bd = 0.07
    carX.forEach((x, k) => { const pr = V(x, DECK + 2.6, 0).project(camera), d = Math.hypot((pr.x - sx) * camera.aspect, pr.y - sy); if (pr.z < 1 && d < bd) (bd = d), (best = k) })
    if (best >= 0) blindT[best] = 1 - blindT[best]
    else whistleT = U.time.value
  })
  addEventListener('dblclick', () => (rideT = 1 - rideT))
  const camP = V(-14, 20, 165), look = V(0, 25, 0), cp = V(), lk = V()
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    rate += ((holding && performance.now() - downAt > 250 ? 2.6 : 1) - rate) * Math.min(1, dt * 1.2)
    s = REC ? p : (s + (dt * rate) / LOOP) % 1
    const hx = headAt(s), lt = s * LOOP
    // the smoke's memory: where the chimney was at each moment of the loop (recorded: all of it, closed form)
    if (!REC) { const i = Math.floor(s * HIST) % HIST; hist[i] = hx - 1.2, (SMU.hist.value.needsUpdate = true) }
    SMU.whist.value = REC ? (lt > 8 && lt < 11 ? t - (lt - 8) : -99) : whistleT, (SMU.whx.value = hx - 1.5)
    // engine and cars along the line
    engine.position.set(hx, DECK + 0.1, 0)
    const wa = (hx / 0.95) % TAU
    drivers.forEach(w => (w.rotation.z = -wa)), rods.forEach(r => (r.position.y = 1.0 + 0.5 * Math.sin(-wa), (r.position.x = -6.4 + 0.5 * Math.cos(-wa))))
    for (let k = 0; k < NCAR; k++) {
      const cx = hx - LOCO - CARL / 2 - k * (CARL + GAP); carX[k] = cx
      coaches.setMatrixAt(k, m4.makeTranslation(cx, DECK + 0.1, 0)), under.setMatrixAt(k, m4.makeTranslation(cx, DECK + 0.9, 0)), bellows.setMatrixAt(k, m4.makeTranslation(cx + CARL / 2 + GAP / 2, DECK + 2.6, 0))
      ;[-1, 1].forEach((b, j) => {
        bogie.setMatrixAt(k * 2 + j, m4.makeTranslation(cx + b * 6.8, DECK + 0.75, 0))
        for (let w = 0; w < 4; w++) wheels.setMatrixAt(k * 8 + j * 4 + w, m4.compose(V(cx + b * 6.8 + (w % 2 ? 0.9 : -0.9), DECK + 0.6, w < 2 ? -0.75 : 0.75), qq.setFromAxisAngle(V(0, 0, 1), -hx / 0.46), V(1, 1, 1)))
      })
      blind[k] += ((REC ? (k === 5 && lt > 15 && lt < 21 ? 1 : 0) : blindT[k]) - blind[k]) * (REC ? 1 : Math.min(1, dt * 4))
      const vis = sm(-PORT - 6, -PORT + 4, cx) * (1 - sm(PORT - 4, PORT + 6, cx)) // in the tunnels the light goes with them
      LI[k] = (0.95 + 0.05 * Math.sin(t * 3 + k)) * (1 - 0.75 * blind[k]) * (0.15 + 0.85 * vis)
      LP[k].set(cx, DECK + 2.6, 0), lights[k].position.copy(LP[k]), (lights[k].intensity = 120 * LI[k] * vis)
    }
    ;[coaches, under, bellows, bogie, wheels].forEach(o => (o.instanceMatrix.needsUpdate = true))
    cabGlow.material.color.copy(new THREE.Color(C.accent).multiplyScalar(0.4 + 0.2 * Math.sin(t * 9) * Math.sin(t * 5.3)))
    // the camera: down in the valley, turning to keep the train in view (recorded); or riding alongside it
    ride += (rideT - ride) * Math.min(1, dt * 1.2)
    const ax = REC ? -10 + 22 * p : -10 + (pointer.active ? pointer.x * 30 : 0)
    cp.set(ax, 20 + (REC ? 4 * Math.sin(p * TAU) : pointer.active ? pointer.y * 10 : 0), 165 - (REC ? 25 * Math.sin(p * Math.PI) : 0)), lk.set(Math.max(-38, Math.min(38, hx - 60)) * 0.45, 22, 0)
    if (ride > 0.001) { const rx = Math.max(-36, Math.min(36, hx - 95)); cp.lerp(V(rx + 12, DECK + 5, 15), ride), lk.lerp(V(rx - 12, DECK + 2, 0), ride) } // alongside, staying over the viaduct
    camP.lerp(cp, REC ? 1 : 0.06), look.lerp(lk, REC ? 1 : 0.06)
    camera.position.copy(camP), camera.lookAt(look), camera.updateMatrixWorld()
  }
}, { loop: LOOP, eye: [-14, 20, 165], fog: 0.0035, bloom: 0.85, drift: 0, parallax: 0, poster: 0.42 })
