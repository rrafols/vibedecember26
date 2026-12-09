import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../lib/stage.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import * as SKY from '../lib/sky.js'
import { stars } from '../lib/stars.js'

// sleeper: the night train over the viaduct. Nine arches of stone carry the line across a river between two tunnels; a
// steam engine brings nine sleeping cars out of the mountain and across. Day 9, nine lights: each car is lit from inside, and
// its light leaves through the windows, so the panes are thrown out as moving squares on the parapets, the snow, the pines.
// The sky is the real one over Vilanova i la Geltrú harbour, looking out to sea (south-east): live, tonight's (now, or once
// it's dark); recorded, 23:30 on the 9th of December 2026, a new moon, so only the stars, Sirius low over the viaduct with
// Orion above it. When there is a moon it lights the snow and the viaduct's shadow reaches toward you. Below, the river is open down its middle, black,
// flowing, carrying grease ice; shelf ice along both banks, frost smoke over the water. The snow is physical, as on day 8:
// every flake at its own terminal velocity, carried by the valley's wind and stirred by the train's slipstream.
// Click a carriage: its blinds come down (or up). Click anywhere else: a blizzard comes down the valley (click again: it
// passes). Hold: the driver opens the regulator.
// Move: look round the valley.
const LOOP = 30, NCAR = 9, DECK = 30.6, PORT = 52, SPAN = (2 * PORT) / NCAR, CARL = 19.5, GAP = 0.8, LOCO = 22
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const patch = (mat, key, fn) => ((mat.onBeforeCompile = fn), (mat.customProgramCacheKey = () => key), mat)
const n2 = (x, z) => Math.sin(x * 0.021 + Math.sin(z * 0.017) * 1.7) * Math.cos(z * 0.019 - x * 0.006) + 0.5 * Math.sin(x * 0.053 + z * 0.041 + 1.3) * Math.sin(z * 0.047 - 0.7) + 0.25 * Math.sin(x * 0.11 - z * 0.09)
const H = (x, z) => { // the valley: walls up to the line, the hills it tunnels into, mountains beyond, the river's bed
  const ax = Math.abs(x)
  return 34 * sm(10, 58, ax) + 26 * sm(48, 64, ax) * Math.exp(-(z * z) / 2500) + 150 * sm(64, 320, ax) * (0.7 + 0.3 * n2(x * 0.5, z * 0.5)) + 6 * n2(x, z) * sm(8, 30, ax)
    - 2.5 * (1 - sm(5, 11, ax)) + 90 * sm(-150, -520, z) * (0.6 + 0.4 * n2(x * 0.3, z)) + 50 * sm(160, 600, z)
}
const headAt = p => -70 + 340 * p // where the engine's front is, over the loop: out of one tunnel and the last car into the other

// the light out of a carriage goes through its windows: every car's lamp (its decay carries the car's number and blinds)
// is masked by the car's own side, so the panes are cast on whatever they reach
THREE.ShaderChunk.lights_pars_begin += `
float twH(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); }
float trainWin(vec3 Lw, float decay, vec3 Pw){
  float code = (decay - 2.) * 1e4; if (code < .5) return 1.;
  float k = floor(code - .999), bl = clamp((code - 1. - k) / .9, 0., 1.);
  vec3 S = vec3(Lw.x, ${(DECK + 3.25).toFixed(2)}, 0.), d = Pw - S;                       // lamps along the ceiling
  if (abs(d.z) < 1.5) return Pw.y > ${(DECK + 1.05).toFixed(2)} ? 1. : 0.;
  vec3 h = S + d * (1.45 / abs(d.z));                                                      // where the ray leaves through the side
  float u = h.x - (Lw.x - ${(CARL / 2).toFixed(2)}), wy = (h.y - ${(DECK + 0.1 + 2.35).toFixed(2)}) / .95;
  float cell = floor((u - 1.6) / 2.1), cu = fract((u - 1.6) / 2.1);
  float win = step(0., cell) * step(cell, 7.) * smoothstep(.1, .17, cu) * smoothstep(.9, .83, cu) * smoothstep(-.04, .04, wy) * smoothstep(1.04, .96, wy);
  float down = clamp(step(twH(vec2(cell, k)), .22) + bl, 0., 1.);
  return .1 + win * mix(2.2, .35, down); }
`
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin
  .replace('PointLight pointLight;', 'PointLight pointLight; mat3 twR = transpose(mat3(viewMatrix)); vec3 twT = viewMatrix[3].xyz, twP = twR * (geometryPosition - twT);')
  .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight ); directLight.color *= trainWin(twR * (pointLight.position - twT), pointLight.decay, twP);')

go('sleeper', ({ scene, camera, renderer }) => {
  camera.near = 0.3, (camera.far = 4000), (camera.fov = 38), camera.updateProjectionMatrix(), (renderer.toneMappingExposure = 1.15)
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.07)), (scene.environmentIntensity = 0.05)
  // ---- the real sky: where everything is, over Vilanova i la Geltrú harbour, facing out to sea
  const LAT = 41.2147, LON = 1.7253, FACE = 140
  const when = (() => { if (REC) return new Date('2026-12-09T22:30:00Z'); let d = new Date() // live: now, or (by day) as soon as it's dark
    const dark = x => { const J = SKY.jd(x); return SKY.horizon(SKY.sun(J), LAT, SKY.lst(J, LON)).alt < -15 }
    for (let k = 0; k < 120 && !dark(d); k++) d = new Date(d.getTime() + 15 * 60000); return d })()
  const J = SKY.jd(when), LST = SKY.lst(J, LON), dirOf = eq => V(...SKY.toScene(SKY.horizon(eq, LAT, LST), FACE))
  const mEq = SKY.moon(J), mH = SKY.horizon(mEq, LAT, LST); mH.alt -= Math.asin(Math.cos(mH.alt * Math.PI / 180) / mEq.dist) * 180 / Math.PI // parallax: the Moon is close
  const moonDir = V(...SKY.toScene(mH, FACE)), sunDir = dirOf(SKY.sun(J)), moonIl = mEq.illum
  const EQ = new THREE.Matrix4().makeBasis(dirOf({ ra: 0, dec: 0 }), dirOf({ ra: 90, dec: 0 }), dirOf({ ra: 0, dec: 90 })) // equatorial → scene
  const G3 = new THREE.Matrix3().set(...SKY.EQ2GAL.flat()).multiply(new THREE.Matrix3().setFromMatrix4(EQ).transpose()) // scene → galactic
  const moonUp = sm(-0.02, 0.1, moonDir.y), moon = new THREE.DirectionalLight(new THREE.Color(C.haze).lerp(new THREE.Color(C.ink), 0.6), 0.55 * Math.pow(moonIl, 1.3) * moonUp)
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFShadowMap)
  moon.target.position.set(0, 0, 50), moon.position.copy(moon.target.position).addScaledVector(moonDir, 320), (moon.castShadow = moon.intensity > 0.005), scene.add(moon, moon.target)
  const moonI0 = moon.intensity
  Object.assign(moon.shadow.camera, { left: -140, right: 140, top: 120, bottom: -120, near: 10, far: 700 }), moon.shadow.mapSize.set(2048, 2048), (moon.shadow.bias = -0.0004), (moon.shadow.normalBias = 0.12), moon.shadow.camera.updateProjectionMatrix()
  const CS = o => ((o.castShadow = o.receiveShadow = true), o)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3)
  const LP = Array.from({ length: NCAR }, () => V(0, -999, 0)), LI = new Array(NCAR).fill(1), blind = new Array(NCAR).fill(0)
  // the weather: bz is the blizzard (0 calm, 1 full), wv the wind now, wo the wind integrated over time (what carries the
  // frozen turbulence along, so it doesn't lurch when the wind changes)
  const BZ = { value: 0 }, FD = { value: 0.0035 }, WV = { value: V(-0.7, 0, 0.45) }, WO = { value: V() }, FOGC = new THREE.Color(C.bg), BLZ = new THREE.Color(C.bg).lerp(new THREE.Color(C.haze), 0.05).lerp(new THREE.Color(0x30343c), 0.35)
  const W = { ...U, LP: { value: LP }, LI: { value: LI }, lc: { value: lc }, blind: { value: blind }, bz: BZ, wv: WV, fd: FD, fogc: { value: FOGC } }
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
      { vec3 Vd = normalize(cameraPosition - vW), cell = floor(vW * 45.) + floor(Vd * 6.); float sp = step(.9975, fract(sin(dot(cell, vec3(12.9, 78.2, 37.7))) * 43758.)); totalEmissiveRadiance += vec3(.6, .7, .9) * sp * .5 * smoothstep(.7, .9, vNw.y) * smoothstep(60., 10., length(cameraPosition - vW)); }   // ice crystals: a glint, then not, as you move`)
  })
  const tg = new THREE.PlaneGeometry(1600, 1400, 320, 280).rotateX(-Math.PI / 2), tp = tg.attributes.position
  for (let i = 0; i < tp.count; i++) tp.setY(i, H(tp.getX(i), tp.getZ(i)))
  tg.computeVertexNormals()
  const terrain = L1(new THREE.Mesh(tg, terrainM)); terrain.receiveShadow = true, scene.add(terrain)
  // the spruces: a trunk, and tiers of branches round it, each tier a drooping skirt of branch lobes (jagged, tips curling up),
  // narrowing to the leader; snow lies on the tops of the tiers, the undersides stay black. Two builds of the same tree:
  // a detailed one for the trees you're close to, a light one for the far slopes
  const spruce = (tiers, seg, rings, seed, under = false) => { // under: each tier closed with its own underside (for one-sided drawing)
    let sd = seed; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647)
    const P = [], F = [], I = [], vert = (x, y, z, fr) => (P.push(x, y, z), F.push(fr), P.length / 3 - 1)
    for (let t = 0; t < tiers; t++) {
      const u = t / (tiers - 1), y0 = 0.2 + Math.pow(u, 0.92) * 1.22, Rt = 0.64 * Math.pow(1 - u * 0.9, 1.1) * (0.9 + 0.2 * rnd()), dr = 0.1 + 0.2 * (1 - u) * Rt / 0.64
      const K = 6 + Math.floor(rnd() * 3) + (t < tiers / 2 ? 1 : 0), ph = rnd() * TAU, c = vert(0, y0 + 0.05, 0, 0), ring = []
      for (let j = 1; j <= rings; j++) { const rho = j / rings, row = []
        for (let i = 0; i < seg; i++) { const th = (i / seg) * TAU, lobe = Math.pow(Math.abs(Math.sin((K * th) / 2 + ph)), 0.55)
          const r = Rt * rho * (0.55 + 0.45 * lobe) * (1 + (0.1 + 0.35 * Math.pow(rho, 4)) * (rnd() - 0.5)), y = y0 - dr * Math.pow(rho, 1.6) * (0.75 + 0.25 * lobe) + 0.035 * Math.pow(rho, 6) * lobe + 0.02 * (rnd() - 0.5)
          row.push(vert(r * Math.cos(th), y, r * Math.sin(th), rho * (0.5 + 0.5 * lobe))) }
        ring.push(row) }
      for (let i = 0; i < seg; i++) { const n = (i + 1) % seg; I.push(c, ring[0][n], ring[0][i]); for (let j = 0; j < rings - 1; j++) I.push(ring[j][i], ring[j][n], ring[j + 1][n], ring[j][i], ring[j + 1][n], ring[j + 1][i]) }
    }
    if (under) { const n = P.length / 3, m = I.length; for (let i = 0; i < n; i++) vert(P[i * 3], P[i * 3 + 1] - 0.012, P[i * 3 + 2], F[i]); for (let i = 0; i < m; i += 3) I.push(I[i] + n, I[i + 2] + n, I[i + 1] + n) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), g.setAttribute('fr', new THREE.Float32BufferAttribute(F, 1)), g.setIndex(I), g.computeVertexNormals()
    const tk = (geo, fr) => { geo.deleteAttribute('uv'); geo.setAttribute('fr', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(fr), 1)); return geo }
    return mergeGeometries([g, tk(new THREE.CylinderGeometry(0.025, 0.075, 1.5, 6).translate(0, 0.75, 0), -1), tk(new THREE.ConeGeometry(0.05, 0.22, 6).translate(0, 1.55, 0), 0.6)])
  }
  const noPoint = () => { const c = THREE.ShaderChunk.lights_fragment_begin, i = c.indexOf('#if ( NUM_POINT_LIGHTS > 0 )'), j = c.indexOf('#endif', c.indexOf('#pragma unroll_loop_end', i)) + 6; return c.slice(0, i) + c.slice(j) } // the lighting, minus the lamps
  const pineMat = near => patch(new THREE.MeshLambertMaterial({ color: 0xffffff, side: near ? THREE.DoubleSide : THREE.FrontSide }), 'spruce' + near, s => {   // no cut-out edges (discard would stop the GPU skipping hidden fragments): the mesh itself is ragged
    wpos(s)
    s.vertexShader = 'attribute float fr; varying float vFr;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFr = fr;')
    // (the far trees are out of the lamps' reach: they skip them)
    s.fragmentShader = (near ? '#define NEAR\n' : '') + 'varying float vFr;\n' + (near ? s.fragmentShader : s.fragmentShader.replace('#include <lights_fragment_begin>', noPoint())).replace('#include <color_fragment>', `#include <color_fragment>
      { float bark = step(vFr, -.5), fr = max(vFr, 0.), nb = snoise(vW * .35);
        #ifdef NEAR
        float n = snoise(vW * 6.5);
        #else
        float n = nb;
        #endif
        float ao = mix(.25, 1., smoothstep(.1, .9, fr));                                              // dark in toward the trunk
        vec3 nd = mix(vec3(.012, .03, .024), vec3(.03, .055, .04), n * .25 + .5) * ao * (.85 + .3 * nb);
        #ifdef NEAR
        float top = gl_FrontFacing ? 1. : 0.;
        #else
        float top = step(0., vNw.y);
        #endif
        float sn = top * smoothstep(.35, .8, vNw.y) * smoothstep(-.05, .35, snoise(vW * vec3(1.1, 2.2, 1.1)) * .55 + nb * .35 + (fr - .55) * 1.1);   // in clumps along the branch tops, not in the gaps   // snow on the tops of the tiers
        diffuseColor.rgb = bark > .5 ? vec3(.03, .025, .02) : mix(nd * (top > .5 ? 1. : .55), vec3(.62, .66, .76) * (.9 + .1 * n), sn); }`)
  })
  const NT = 7000, m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), e3 = new THREE.Euler()
  const pinesN = new THREE.InstancedMesh(spruce(9, 22, 3, 7), pineMat(1), NT), pinesF = new THREE.InstancedMesh(spruce(6, 11, 1, 11, true), pineMat(0), NT)
  let nn = 0, nf = 0, nc = 0
  for (let tries = 0; nn + nf + nc < NT && tries < NT * 6; tries++) {
    const x = R(-420, 420), z = R(-480, 160), h = H(x, z), sl = Math.hypot(H(x + 2, z) - h, H(x, z + 2) - h) / 2
    if (Math.abs(x) < 10 || (Math.abs(z) < 10 && Math.abs(x) < 90) || sl > 0.9 || h > 130 || (z > 12 && Math.abs(x) < 30 + z * 0.55)) continue
    const sc = R(7, 15) * (1 - 0.4 * sm(60, 130, h)), d = Math.hypot(x, z - 150), near = d < 190
    if (d > 560) { nc++, R(), R(), R(), R(), R(), R(); continue } // lost in the fog: not planted (same draws, so the rest keep their places)
    m4.compose(V(x, h - 0.3, z), qq.setFromEuler(e3.set(R(-0.05, 0.05), R(TAU), R(-0.05, 0.05))), V(sc * R(0.85, 1.15), sc * R(0.9, 1.1), sc * R(0.85, 1.15)))
    near ? pinesN.setMatrixAt(nn++, m4) : pinesF.setMatrixAt(nf++, m4)
  }
  pinesN.count = nn, (pinesF.count = nf), scene.add(L1(CS(pinesN)), L1(CS(pinesF)))

  // ---- the viaduct: piers, nine arches, deck, parapets, track; stone in courses, snow on every ledge
  // dressed stone: coursed ashlar with recessed joints (a real bump, not just a darker line), a ring of voussoirs round every
  // arch with its keystone, the barrel of the arch underneath, a cornice; stained where water runs off the deck, rimed with frost
  const RA = SPAN / 2 - 1.5, SPRING = DECK - 8.2
  const stoneM = (patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), 'stone', s => {
    wpos(s)
    s.fragmentShader = s.fragmentShader.replace('void main() {', `float sHgt = 0., sRough = .85, sSnow = 0.;
      float sh2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      vec3 stone(vec3 P, vec3 N){
        float onFace = step(.7, abs(N.z)), sx = step(.7, abs(N.x)), u = sx > .5 ? P.z : P.x, v = P.y;
        float ka = floor((P.x + ${PORT.toFixed(2)}) / ${SPAN.toFixed(4)}), acx = -${PORT.toFixed(2)} + (ka + .5) * ${SPAN.toFixed(4)};
        vec2 q = vec2(P.x - acx, P.y - ${SPRING.toFixed(2)}); float r = length(q), arch = step(abs(P.x), ${PORT.toFixed(2)}) * step(-.02, q.y);
        float vou = onFace * arch * step(r, ${(RA + 1.15).toFixed(3)}) * step(P.y, ${(DECK - 0.85).toFixed(2)});
        float bar = arch * (1. - onFace) * step(r, ${(RA + 0.2).toFixed(3)}) * step(abs(P.z), 3.32);
        float cor = step(${(DECK - 1.12).toFixed(2)}, v) * step(v, ${(DECK - 0.78).toFixed(2)}) * step(3.45, abs(P.z));
        vec2 id; float ex, ey, key = 0.;
        if (vou + bar > .5) {                                                                   // voussoirs: radial joints
          float n = 17., a = atan(q.y, q.x) / 3.14159265 * n, ca = floor(a), arc = 3.14159265 * max(r, .5) / n;
          ex = min(fract(a), 1. - fract(a)) * arc; key = step(abs(ca - floor(n * .5)), .5);
          if (vou > .5) { ey = min(r - ${RA.toFixed(3)}, ${(RA + 1.15).toFixed(3)} - r); id = vec2(ca, 1.); }
          else { float zz = (P.z + 3.3 + mod(ca, 2.) * .45) / .9; ey = min(fract(zz), 1. - fract(zz)) * .9; id = vec2(ca, floor(zz) + 7.); }
        } else if (cor > .5) { float cu = u / 1.7; ex = min(fract(cu), 1. - fract(cu)) * 1.7; ey = min(v - ${(DECK - 1.12).toFixed(2)}, ${(DECK - 0.78).toFixed(2)} - v); id = vec2(floor(cu), 99.); }
        else {                                                                                   // coursed ashlar, joints broken course to course
          float row = floor(v / .68), bl = 1.25 + 1.1 * sh2(vec2(row, 3.)), uu = u + sh2(vec2(row, 7.)) * 3.1, col = floor(uu / bl);
          ex = min(fract(uu / bl), 1. - fract(uu / bl)) * bl; ey = min(fract(v / .68), 1. - fract(v / .68)) * .68; id = vec2(col, row);
          if (N.y > .6 || N.y < -.6) { vec2 t = P.xz / vec2(1.3, .9); ex = min(fract(t.x), 1. - fract(t.x)) * 1.3; ey = min(fract(t.y), 1. - fract(t.y)) * .9; id = floor(t); } }
        float e = min(ex, ey), mort = smoothstep(.012, .03, e), h = sh2(id), h2 = sh2(id + 17.);
        sHgt = (mort - 1.) * .03 + .014 * smoothstep(.02, .16, e) + .005 * snoise(P * 7.) + key * .04 * mort;   // pillowed faces, sunk joints, chisel marks
        vec3 c = mix(vec3(.33, .3, .27), vec3(.27, .27, .28), h) * (.72 + .5 * h2) * (.88 + .24 * snoise(P * 1.3 + id.xyx));
        c *= 1. + .25 * (vou + bar) * (1. - .5 * h) + .3 * key + .18 * cor;                         // the arch stones and the cornice: a paler, finer stone
        c = mix(vec3(.05, .05, .055), c, mort);
        float stain = onFace * smoothstep(.15, .75, snoise(vec3(u * 2.2, v * .07, 3.)) * .6 + .4) * smoothstep(${(DECK - 14).toFixed(1)}, ${(DECK - 1.5).toFixed(1)}, v) * step(v, ${(DECK - 1.1).toFixed(2)});   // where the deck drains
        c *= 1. - .45 * stain; sRough = mix(mix(.95, .78, mort), .5, stain);
        float frost = smoothstep(.1, .6, N.y + .3 * snoise(P * 2.)) * .35 + (1. - mort) * .3 * step(-.2, N.y) * smoothstep(.2, .7, snoise(P * .9));   // rime, and snow lodged in the joints
        sSnow = clamp(smoothstep(.55, .8, N.y) + smoothstep(.5, 1., snoise(P * .7) * .5 + .5) * .15 * step(0., N.y), 0., 1.);
        return mix(c, vec3(.7, .74, .82), clamp(frost * .6 + sSnow, 0., 1.)); }
      void main() {`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = stone(vW, normalize(vNw));')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(sRough, .8, sSnow);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 vp = -vViewPosition, dpx = dFdx(vp), dpy = dFdy(vp); float hx = dFdx(sHgt), hy = dFdy(sHgt);   // the bump: three's perturbNormalArb, from the height above
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (hx * r1 + hy * r2) * (1. - sSnow)); }`)
  }))
  const via = new THREE.Group(); scene.add(via)
  const add = (g, x, y, z) => { const m = L1(CS(new THREE.Mesh(g, stoneM))); m.position.set(x, y, z), via.add(m); return m }
  for (let k = 0; k <= NCAR; k++) {
    const x = -PORT + k * SPAN, gnd = Math.min(H(x, -3.5), H(x, 3.5)) - 2, h = SPRING - gnd
    if (h > 0.5) { const g = new THREE.BoxGeometry(3, h, 7.2, 1, 6, 1), pp = g.attributes.position; for (let i = 0; i < pp.count; i++) { const f = 1 + (0.5 - (pp.getY(i) / h + 0.5)) * Math.min(0.35, h / 70); pp.setX(i, pp.getX(i) * f), pp.setZ(i, pp.getZ(i) * f) } g.computeVertexNormals(), add(g, x, gnd + h / 2, 0) }
    if (k < NCAR) {
      const sh = new THREE.Shape(), rA = RA, hh = DECK - 0.8 - SPRING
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

  // ---- the river: open down its middle where the current keeps it from freezing: black water, rippled, mirroring the
  // viaduct, the train and the hills, carrying grease ice downstream; shelf ice along both banks; boulders; frost smoke
  const CHAN = `float chX(float z){ return 1.6 * sin(z * .023 + .5) + .7 * sin(z * .061 + 2.); }
    float chW(float z){ return max(1.55 + .95 * sin(z * .037 + 1.3) + .5 * sin(z * .11), 0.); }
    float iceD(vec2 p){ return abs(p.x - chX(p.y)) - chW(p.y) + .35 * snoise(vec3(p * .6, 1.)) + .15 * snoise(vec3(p * 2.1, 2.)); }   // >0: on the ice
  `
  const water = new Reflector(new THREE.PlaneGeometry(24, 1400), { textureWidth: 1024, textureHeight: 1024, multisample: 0, shader: {
    name: 'river', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv = textureMatrix * vec4(position, 1.); vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + CHAN + `uniform sampler2D tDiffuse; uniform float time, phase, fd, LI[${NCAR}]; uniform vec3 haze, ink, fogc, lc, LP[${NCAR}]; varying vec4 vUv; varying vec3 vW;
      // the current: fastest mid-stream, slow by the ice. The surface is carried rigidly in two layers (mid-stream, and by the
      // ice), blended across the channel, so nothing smears or fades; each layer is periodic down the river (PER) and moves a
      // whole number of periods in the 30 s loop, so the recording closes on itself
      const float PER = 38.4, TP = 6.2831853;
      float pn(vec2 q, vec2 k, float sd){ float a = q.y * TP / PER, r = k.y * PER / TP; return snoise(vec3(q.x * k.x + sd, r * cos(a), r * sin(a))); }
      float rip(vec2 q){ return pn(q, vec2(1.3, .8), 0.) * .55 + pn(q, vec2(3.6, 2.7), 3.) * .22; }
      // what rides on it: ripple slope; how rough it is (rough patches scatter the sky, slicks and boils mirror it); foam lines
      vec4 surf(vec2 q, float sd){
        q.x += sd * 5.;
        float e = .07, h = rip(q); vec2 g = vec2(rip(q + vec2(e, 0.)) - h, rip(q + vec2(0., e)) - h) / e;
        float rough = smoothstep(-.35, .55, pn(q, vec2(.45, .13), 5.)), boil = smoothstep(.45, .8, pn(q, vec2(.6, .4), 9.));
        float foam = smoothstep(.55, .85, pn(q, vec2(2.4, .22), 13.)) * smoothstep(-.2, .5, pn(q, vec2(.8, 1.1), 17.));
        rough *= 1. - .9 * boil;
        return vec4(g * (.15 + 1.2 * rough), foam, rough); }
      // drifting ice: the channel split into lanes across it, each at its own speed (fast mid-stream, slow at the ice), so a
      // floe moves rigidly and never smears. Floe cells repeat every 24 down a lane and each lane's speed moves a whole
      // number of repeats per 30 s loop, so the recording closes seamlessly
      float hash2(vec2 v){ return fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453); }
      vec2 floes(vec2 p){
        float w = max(chW(p.y), .4), n = (p.x - chX(p.y)) / w, NL = 4., l0 = floor((n * .5 + .5) * NL), CL = 1.6, lw = 2. * w / NL, best = 0., rim = 0.;
        for (int j = -1; j <= 1; j++) {                                                                // this lane and its neighbours: a floe can overhang its lane
          float li = l0 + float(j); if (li < 0. || li > NL - 1.) continue;
          float lc = (li + .5) / NL * 2. - 1., sp = (abs(lc) < .5 ? 2. : 1.) * 24. * CL / 30., s = p.y - sp * time + hash2(vec2(li, 3.)) * 9.;
          for (int k = -1; k <= 1; k++) {
            float ci = floor(s / CL) + float(k), id = mod(ci, 24.); vec2 h = vec2(hash2(vec2(li, id)), hash2(vec2(id, li + 7.)));
            if (h.x > .3) continue;
            float cs = (ci + .5 + (h.y - .5) * .5) * CL, cn = lc + (hash2(vec2(id * 1.7, li)) - .5) * .35 / NL * 2.;
            float big = step(.85, hash2(vec2(id * 3.3, li + 1.))); vec2 d = vec2((n - cn) * w / (lw * (.22 + .2 * h.y + .3 * big)), (s - cs) / (CL * (.22 + .3 * hash2(vec2(id, li * 3.1)) + .5 * big)));
            float a = atan(d.y, d.x), r = length(d) * (1. + .12 * sin(a * 3. + h.x * 40.) + .07 * sin(a * 5. + h.y * 30.));
            float m = 1. - smoothstep(.85, 1., r); best = max(best, m); rim = max(rim, m * smoothstep(.55, .9, r));
          }
        }
        return vec2(best, rim); }
      void main(){
        vec2 p = vW.xz; float w = max(chW(p.y), .4), xa = p.x - chX(p.y), n = xa / w, U = max(1. - n * n, 0.), V1 = PER / 30.;
        vec4 Sm = surf(vec2(xa, p.y - 2. * V1 * time), 0.), Se = surf(vec2(xa, p.y - V1 * time), 1.), K = mix(Se, Sm, smoothstep(.15, .7, U));
        float edge = smoothstep(-.8, 0., iceD(p));
        vec2 gr = K.xy * (.7 + .6 * edge);
        float sw = smoothstep(.25, .7, snoise(vec3(p * .1, 11.)));                                      // standing waves over the shallows: they stay put, the water runs through
        gr.y += cos(p.y * 5.2 + sin(p.x * 1.4) * 1.6) * .16 * sw * (.4 + U);
        vec3 N = normalize(vec3(-gr.x * .12, 1., -gr.y * .12)), Vv = normalize(cameraPosition - vW);
        vec4 uv = vUv; uv.xy += gr * .06 * uv.w;                                                       // the ripples bend the mirror
        vec3 refl = texture2DProj(tDiffuse, uv).rgb, deep = vec3(.003, .006, .009);
        float fr = .02 + .98 * pow(max(1. - max(dot(N, Vv), 0.), 0.), 5.);
        vec3 c = mix(deep, refl, clamp(fr * 1.1 + .08, 0., 1.));
        c += (haze * .035 + ink * .015) * K.w * (.4 + .6 * min(length(gr), 1.5));                     // rough water catches the sky overhead: a sheen streaming over the slicks
        vec3 Ng = normalize(vec3(-gr.x * .3, 1., -gr.y * .3));                                         // (the small facets, steeper than the mean surface)
        for (int i = 0; i < ${NCAR}; i++) { vec3 H = normalize(normalize(LP[i] - vW) + Vv);               // the windows' light glittering on the ripples, streaming
          c += lc * LI[i] * pow(max(dot(Ng, H), 0.), 160.) * (fr + .05) * 14. * (1. - edge); }
        float sp = phase * TP * 9.;
        float white = clamp(K.z * (.35 + .65 * U) + sw * .3 * step(.55, snoise(vec3(p.x * 3. + 3. * cos(sp), p.y * 2. + 3. * sin(sp), 5.))), 0., 1.);
        c = mix(c, vec3(.08, .088, .1) + haze * .02, white * .65);
        vec2 fl = floes(p); c *= 1. - .6 * smoothstep(0., .25, fl.x);                                  // the dark waterline round each floe
        c = mix(c, (vec3(.075, .082, .095) + haze * .02) * (1. + .3 * fl.y) * (.85 + .3 * snoise(vec3(p * 4., 9.))), smoothstep(.2, .6, fl.x));
        float fz = length(vW - cameraPosition);
        gl_FragColor = vec4(mix(c * (1. - .5 * edge), fogc, 1. - exp(-fd * fd * fz * fz)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` } })
  water.material.uniforms.time = U.time, (water.material.uniforms.phase = U.phase), (water.material.uniforms.haze = U.haze), (water.material.uniforms.ink = U.ink), (water.material.uniforms.fd = FD), (water.material.uniforms.fogc = { value: FOGC }), Object.assign(water.material.uniforms, { LI: W.LI, LP: W.LP, lc: W.lc })
  water.rotation.x = -Math.PI / 2, water.position.set(0, -2.2, 0), scene.add(water)
  water.getReflectionCamera(camera).layers.set(1)
  const iceM = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }), 'shelfice', s => {
    wpos(s)
    s.fragmentShader = s.fragmentShader.replace('void main() {', CHAN + 'float iRough = .2;\nvoid main() {').replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p = vW.xz; float d = iceD(p); if (d < 0.) discard;
        float sn = smoothstep(.3, 2.6, d + 1.3 * snoise(vec3(p * .14, 3.)) + .5 * snoise(vec3(p * .8, 4.)));   // snow drifted on toward the banks
        float crack = smoothstep(.035, .0, abs(snoise(vec3(p * .42, 5.)))) + .6 * smoothstep(.02, .0, abs(snoise(vec3(p * 1.4, 6.))));
        vec2 bc = floor(p * 16.); float bub = step(.965, fract(sin(dot(bc, vec2(12.9, 78.2))) * 43758.5)) * smoothstep(.35, .1, length(fract(p * 16.) - .5));
        float rim = smoothstep(.35, .0, d);                                                                 // the new, frosted edge
        vec3 ice = vec3(.025, .035, .05) * (.8 + .4 * snoise(vec3(p * .3, 7.))) + vec3(.5, .55, .62) * (crack * .35 + bub * .25);
        diffuseColor.rgb = mix(mix(ice, vec3(.55, .6, .68), rim * .7), vec3(.72, .76, .84) * (.92 + .08 * snoise(vW * 1.3)), sn);
        iRough = mix(mix(.08, .7, rim), .9, sn); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = iRough;')
  })
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(26, 1400, 1, 1).rotateX(-Math.PI / 2), iceM); ice.position.y = -2.08, (ice.receiveShadow = true), scene.add(ice)
  // boulders along the banks, snow on their tops
  { const NB = 140, rocks = new THREE.InstancedMesh((() => { const g = mergeVertices(new THREE.IcosahedronGeometry(1, 3).deleteAttribute('normal').deleteAttribute('uv')), pp = g.attributes.position; for (let i = 0; i < pp.count; i++) { const v = V().fromBufferAttribute(pp, i), k = 1 + 0.25 * Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 2.7 - v.x); pp.setXYZ(i, v.x * k, v.y * k * 0.75, v.z * k) } g.computeVertexNormals(); return g })(), terrainM, NB)
    let nb = 0
    for (let i = 0; i < NB * 3 && nb < NB; i++) { const z = R(-140, 160), sd = R() < 0.5 ? -1 : 1, x = 1.6 * Math.sin(z * 0.023 + 0.5) + 0.7 * Math.sin(z * 0.061 + 2) + sd * R(2.2, 8), sc = R(0.35, 1.6) * (R() < 0.15 ? 1.8 : 1)
      if (z > 12 && Math.abs(x) < 3) continue
      rocks.setMatrixAt(nb++, m4.compose(V(x, Math.max(H(x, z), -2.1) - sc * 0.25, z), qq.setFromEuler(e3.set(R(-0.3, 0.3), R(TAU), R(-0.3, 0.3))), V(sc * R(0.8, 1.4), sc, sc * R(0.8, 1.3)))) }
    rocks.count = nb, scene.add(L1(CS(rocks))) }
  // frost smoke: the open water is warmer than the air, and steams
  { const NF = 2600, fp = new Float32Array(NF * 4); for (let i = 0; i < NF; i++) fp.set([R(-150, 170), R(), R(), R()], i * 4)
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(NF * 3), 3)).setAttribute('f', new THREE.BufferAttribute(fp, 4))
    scene.add(Object.assign(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: W, transparent: true, depthWrite: false,
      vertexShader: noise + CHAN + `uniform float phase, bz, fd, LI[${NCAR}]; uniform vec3 LP[${NCAR}], lc, haze, ink, wv; uniform vec2 res; attribute vec4 f; varying vec4 vC;
        void main(){ float a = fract(phase * 3. + f.y), z = f.x + a * 9.; vec3 p = vec3(chX(z) + (f.z - .5) * 2. * chW(z), -2.1 + a * (1.2 + 2.4 * f.w), z);
          p.x += sin(a * 4. + f.w * 20.) * .6 * a; p += vec3(wv.x, -.15, wv.z) * a * 1.6 * bz;      // a blizzard flattens it and tears it away
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          vec3 c = haze * .05 + ink * .015; for (int i = 0; i < ${NCAR}; i++) { vec3 q = LP[i] - p; c += lc * LI[i] * 4. / (40. + dot(q, q)); }
          gl_PointSize = (2.5 + a * 5.) * res.y * .9 / -mv.z;
          vC = vec4(c, sin(a * 3.14159) * .075 * smoothstep(.2, .8, chW(z)) * exp(-fd * fd * mv.z * mv.z)); }`,
      fragmentShader: 'varying vec4 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(1., .2, r)); }' })), { frustumCulled: false }))
  }

  // ---- the sky: the Milky Way where it really is, a thin veil of cloud, the Moon (if it's up) in its real phase
  scene.add(L1(new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { haze: U.haze, ink: U.ink, moonDir: { value: moonDir }, sunDir: { value: sunDir }, moonIl: { value: moonIl }, G: { value: G3 }, bg: { value: new THREE.Color(C.bg) }, bz: BZ, fogc: { value: FOGC } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 haze, ink, moonDir, sunDir, bg, fogc; uniform float moonIl, bz; uniform mat3 G; varying vec3 vD;
      void main(){
        vec3 d = normalize(vD); float up = max(d.y, 0.), ext = smoothstep(-.02, .25, d.y);              // extinction: the low sky dims what's behind it
        vec3 c = mix(bg * 1.3 + haze * .025 + vec3(.012, .02, .01) * exp(-up * 9.), bg * .55, smoothstep(0., .5, up));   // airglow low down
        vec3 g = G * d; float b = asin(clamp(g.z, -1., 1.)), l = atan(g.y, g.x);                      // galactic latitude, longitude
        float band = exp(-b * b / .03) * (.4 + .6 * exp(-l * l / 1.4)) + .9 * exp(-(l * l + b * b * 5.) / .06);
        float cl = (snoise(g * 5.) * .5 + .5) * (snoise(g * 14.) * .3 + .7), dust = smoothstep(.15, .6, snoise(g * 8. + 3.)) * exp(-b * b / .006);
        c += vec3(.72, .78, 1.) * band * cl * (1. - .75 * dust) * .05 * ext;
        float veil = smoothstep(-.1, .7, snoise(d * vec3(2., 7., 2.)) + snoise(d * 9.) * .3);           // thin high cloud, barely there
        if (moonDir.y > -.05) {
          float md = dot(d, moonDir), R = .0068; vec3 o = d - moonDir * md; float r = length(o) / R;
          c += mix(haze, ink, .5) * moonIl * (.05 * pow(max(md, 0.), 80.) + .15 * pow(max(md, 0.), 2000.) + .03 * veil * pow(max(md, 0.), 8.)) * ext;
          if (md > 0. && r < 1.) { vec3 n = o / R - moonDir * sqrt(1. - r * r);                          // the disc, lit from where the Sun is
            float lit = smoothstep(-.06, .06, dot(n, sunDir)), mar = .75 + .25 * smoothstep(-.2, .4, snoise(n * 3.));
            c = mix(c, ink * (lit * 1.6 * mar + .015), smoothstep(1., .9, r) * ext); }
        }
        c += haze * veil * .006 * smoothstep(.0, .3, up);
        c = mix(c, fogc * (1. - .35 * up), bz * .95);                                                  // the blizzard closes the sky
        gl_FragColor = vec4(c, 1.);
      }`,
  }))))
  // the stars, every one to magnitude 5.8 in its real place, and the planets: points on the celestial sphere, turned to tonight
  { const st = stars(), K2 = K => { const t = K / 100, r = t <= 66 ? 1 : 1.29 * Math.pow(t - 60, -0.1332), g = t <= 66 ? 0.39 * Math.log(t) - 0.63 : 1.13 * Math.pow(t - 60, -0.0755), b = t >= 66 ? 1 : t <= 19 ? 0 : 0.543 * Math.log(t - 10) - 1.19; return [r, g, b].map(v => Math.min(1, Math.max(0, v))) }
    for (const [p, q] of Object.entries(SKY.PLANETS)) st.push({ ...SKY.planet(p, J), mag: q.mag, K: q.K, pl: 1 })
    const n = st.length, pos = new Float32Array(n * 3), at = new Float32Array(n * 4), D = Math.PI / 180
    st.forEach((o, i) => { pos.set([Math.cos(o.dec * D) * Math.cos(o.ra * D) * 2800, Math.cos(o.dec * D) * Math.sin(o.ra * D) * 2800, Math.sin(o.dec * D) * 2800], i * 3); const c = K2(o.K); at.set([o.mag, ...c.map(v => 0.45 + 0.55 * v)].slice(0, 4), i * 4); if (o.pl) at[i * 4] -= 100 })
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('st', new THREE.BufferAttribute(at, 4))
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...U, bz: BZ }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `uniform vec2 res; uniform float time, bz; attribute vec4 st; varying vec3 vC;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.); vec3 d = normalize(w.xyz); float pl = step(st.x, -50.), m = st.x + pl * 100.;
          float am = 1. / max(d.y + .15 * exp(-d.y * 9.), .02);                                    // airmass: stars dim and redden near the horizon
          m += .22 * (am - 1.); float f = pow(10., -.4 * (m - 1.)), seed = fract(sin(dot(position.xy, vec2(12.9898, 78.233))) * 43758.5);
          float tw = 1. + (1. - pl) * .45 * (1. - smoothstep(.05, .7, d.y)) * sin(time * (11. + seed * 17.) + seed * 60.) * sin(time * 3.1 + seed * 9.);   // planets don't twinkle
          gl_PointSize = clamp(1.8 + 2.6 * pow(f, .3), 1.6, 8.) * res.y / 900.;
          vC = mix(st.yzw, st.yzw * vec3(1., .82, .62), smoothstep(1.5, 8., am)) * min(pow(f, .5) * 3.2, 4.) * tw * step(-.02, d.y) * (1. - bz);
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * (exp(-r * r * 5.) + .25 * exp(-r * r * 1.2)), 1.); }' }))
    pts.matrixAutoUpdate = false, pts.matrix.copy(EQ), (pts.frustumCulled = false), scene.add(L1(pts)) }

  // ---- the train: an engine (boiler, cab, tender, rods), nine sleeping cars (instanced: windows, blinds, people), bogies
  const coachG = (() => {
    const sh = new THREE.Shape(); sh.moveTo(-1.45, 0), sh.lineTo(1.45, 0), sh.lineTo(1.45, 2.85), sh.quadraticCurveTo(1.3, 3.55, 0, 3.62), sh.quadraticCurveTo(-1.3, 3.55, -1.45, 2.85), sh.closePath()
    return new THREE.ExtrudeGeometry(sh, { depth: CARL, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.06, bevelSegments: 2, curveSegments: 10 }).rotateY(Math.PI / 2).translate(-CARL / 2, 0.95, 0)
  })()
  coachG.setAttribute('ci', new THREE.InstancedBufferAttribute(Float32Array.from({ length: NCAR }, (_, k) => k), 1))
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

  // ---- smoke from the chimney and steam from the whistle. Each particle is born at its own moment of the loop, where the
  // chimney was then (the history below), in a chuff: four beats to a turn of the drivers. It leaves fast, carrying the
  // engine's speed for a breath, then drag hands it to the air: left behind, rising on its own warmth, drifting on the valley
  // wind, swelling and churning as it mixes, thinning out. Drawn as soft lobed puffs, lit from below by the windows
  const NSM = 3600, smG = new THREE.BufferGeometry(), sme = new Float32Array(NSM * 4)
  for (let i = 0; i < NSM; i++) sme.set([i / NSM, R(), R(), R()], i * 4)
  smG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NSM * 3), 3)), smG.setAttribute('e', new THREE.BufferAttribute(sme, 4))
  const HIST = 512, hist = new Float32Array(HIST) // where the chimney was (x) at each 1/HIST of the loop: the smoke remembers
  const SMU = { ...W, hist: { value: new THREE.DataTexture(hist, HIST, 1, THREE.RedFormat, THREE.FloatType) }, whist: { value: -99 }, whx: { value: 0 }, vT: { value: 340 / LOOP } }
  for (let i = 0; i < HIST; i++) hist[i] = headAt(i / HIST) - 1.2
  SMU.hist.value.needsUpdate = true
  const smoke = new THREE.Points(smG, new THREE.ShaderMaterial({
    uniforms: SMU, transparent: true, depthWrite: false,
    vertexShader: noise + `uniform float phase, LI[${NCAR}], whist, whx, time, vT; uniform vec3 LP[${NCAR}], lc, haze, ink, wv; uniform vec2 res; uniform sampler2D hist; uniform float fd; attribute vec4 e;
      varying vec4 vA; varying vec3 vL; varying vec2 vS; varying float vF;
      void main(){
        float age = fract(phase - e.x) * ${LOOP}., x0 = texture2D(hist, vec2(e.x, .5)).r;
        float wa = (x0 + 1.2) / .95, chuff = pow(.5 + .5 * cos(wa * 4.), 3.);                      // the exhaust beats
        vec3 W = wv;
        vec3 p = vec3(x0, ${(DECK + 5.4).toFixed(2)}, 0.);
        p.x += vT * .3 * (1. - exp(-age / .3));                                                       // carried forward a moment, then left behind
        p.y += (3.2 + 2. * chuff) * (1. - exp(-age / .4)) + 1.1 * age * exp(-age / 9.);                // the blast up, then buoyancy, tiring as it cools
        p += W * age * smoothstep(0., 3., age);
        float r = .45 + 1.05 * sqrt(age) + .2 * age;                                                  // swelling as it mixes in
        vec3 ed = vec3(snoise(vec3(e.yz * 9., age * .22)), snoise(vec3(e.zw * 9., age * .22 + 4.)) * .6, snoise(vec3(e.wy * 9., age * .22 + 8.)));
        p += ed * (.35 + .75 * r) + (e.yzw - .5) * r * 1.1;                                          // eddies, and the spread within the puff
        float a = smoothstep(0., .12, age) * exp(-age / 4.8) * (.45 + .55 * chuff) * step(abs(x0), ${(PORT + 1).toFixed(1)});
        float w = time - whist;                                                                       // the whistle: a jet of steam, straight up, then gone
        if (e.w < .1 && w > 0. && w < 3.2) { float g = 1. - exp(-w * 2.5); p = vec3(whx + (e.y - .5) * 1.5 - w * 2., ${(DECK + 5.).toFixed(2)} + g * 5.5 + e.z * 1.5 * g, (e.z - .5) * 1.8 * g); r = .3 + w * .9; a = (1. - smoothstep(.6, 3.2, w)) * .9; age = w; }
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        if (a < .012) { gl_PointSize = 0.; gl_Position = vec4(2., 2., 2., 1.); return; }               // faded: not drawn at all
        vL = vec3(0.); for (int i = 0; i < ${NCAR}; i++) { vec3 d = LP[i] - p; vL += lc * LI[i] * 14. / (10. + dot(d, d)); }
        vA = vec4(mix(ink, haze, .4) * .07 + haze * .02, a * .5);
        gl_PointSize = min(2. * r * res.y / (2. * .3443 * -mv.z), 260. * res.y / 900.);
        vS = vec2(e.y * 37. + e.z * 11., age); vF = 1. - exp(-fd * fd * mv.z * mv.z);
      }`,
    fragmentShader: noise + `uniform vec3 fogc; varying vec4 vA; varying vec3 vL; varying vec2 vS; varying float vF;
      void main(){ vec2 q = (gl_PointCoord - .5) * 2.; q.y = -q.y; float r = length(q);
        if (r > 1.) discard; float n = snoise(vec3(q * 1.9 + vS.x, vS.y * .3)) * .8;   // cauliflower lobes, churning
        float d = smoothstep(1., .3, r + n * .45); if (d < .01) discard;
        vec3 N = normalize(vec3(q, sqrt(max(1. - r * r, 0.)) + .3) + vec3(n * .3, n * .3, 0.));
        vec3 c = vA.rgb * (.55 + .6 * max(N.y, 0.)) + vL * (.35 + .9 * max(-N.y, 0.) + .3 * N.z);      // sky from above, the windows from below
        gl_FragColor = vec4(mix(c, fogc, vF), d * vA.a); }`,
  }))
  smoke.frustumCulled = false, L1(smoke), scene.add(smoke)
  // ---- snow, as on day 8: a GPU particle sim. Each flake falls at its own terminal velocity (aggregates: .8·D^.16 m/s, rimed ones
  // faster) and relaxes onto the air in τ = v/g. The air: a log-law valley wind with frozen turbulence carried in it, and the
  // train dragging a slipstream along its length and a wake behind it. Flakes land on the hills, the viaduct, the ice; the box
  // of falling snow travels with the camera (it wraps round you), so it is snowing everywhere you look
  const SN = 448, NFL = SN * SN, BX = 80, BZ0 = -175, BZ1 = 30, BY = 46, TRL = LOCO + NCAR * (CARL + GAP)
  const SU = { tP: { value: null }, tV: { value: null }, dt: { value: 1 / 60 }, T: { value: 0 }, cam: { value: V() }, hx: { value: 0 }, tv: { value: 0 }, bz: BZ, wv: WV, wo: WO }
  const SIMH = `uniform sampler2D tP, tV; uniform float dt, T, hx, tv, bz; uniform vec3 cam, wv, wo; varying vec2 vUv;
    float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float smJ(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
    float n2(float x, float z){ return sin(x * .021 + sin(z * .017) * 1.7) * cos(z * .019 - x * .006) + .5 * sin(x * .053 + z * .041 + 1.3) * sin(z * .047 - .7) + .25 * sin(x * .11 - z * .09); }
    float Hf(float x, float z){ float ax = abs(x); return 34. * smJ(10., 58., ax) + 26. * smJ(48., 64., ax) * exp(-z * z / 2500.) + 150. * smJ(64., 320., ax) * (.7 + .3 * n2(x * .5, z * .5)) + 6. * n2(x, z) * smJ(8., 30., ax)
      - 2.5 * (1. - smJ(5., 11., ax)) + 90. * smJ(-150., -520., z) * (.6 + .4 * n2(x * .3, z)) + 50. * smJ(160., 600., z); }   // the valley, as H() above
    float ground(vec3 p){ return max(Hf(p.x, p.z), -2.1); }
    bool solid(vec3 p){                                                                                   // the viaduct
      if (abs(p.x) > ${(PORT + 4).toFixed(1)} || abs(p.z) > 3.9 || p.y > ${(DECK + 1.1).toFixed(2)}) return false;
      if (abs(p.z) > 3.37) return p.y > ${(DECK - 1.1).toFixed(2)};                                       // parapets, cornice
      if (p.y > ${(DECK - 0.8).toFixed(2)}) return p.y < ${DECK.toFixed(2)};                               // the deck
      if (abs(p.z) > 3.3) return false;
      float k = floor((p.x + ${PORT.toFixed(2)}) / ${SPAN.toFixed(4)} + .5), px = -${PORT.toFixed(2)} + k * ${SPAN.toFixed(4)};
      if (p.y < ${SPRING.toFixed(2)}) return abs(p.x - px) < 1.6;                                          // piers
      float ac = -${PORT.toFixed(2)} + (floor((p.x + ${PORT.toFixed(2)}) / ${SPAN.toFixed(4)}) + .5) * ${SPAN.toFixed(4)};
      return length(vec2(p.x - ac, p.y - ${SPRING.toFixed(2)})) > ${RA.toFixed(3)}; }                     // spandrels, not the arch's opening
    vec3 abc(vec3 x){ return vec3(sin(x.z) + cos(x.y), sin(x.x) + cos(x.z), sin(x.y) + cos(x.x)) * .5; }
    vec3 airAt(vec3 p){
      vec3 W = wv; float hag = max(p.y - ground(p), 0.), prof = clamp(log((hag + .3) / .3) / log(30. / .3), .12, 1.3);
      vec3 q = p - wo, u = W * prof + (abc(q * .07 + vec3(0., T * .03, 0.)) * .85 + abc(q * .31 + vec3(3., 1., T * .12)) * .3) * (.5 + .5 * prof) * (1. + 2.2 * bz);
      float tail = hx - ${TRL.toFixed(1)}, sp = abs(tv);                                                 // the train
      if (sp > .2 && abs(p.x) < ${(PORT + 30).toFixed(1)}) {
        vec2 yz = vec2(p.y - ${(DECK + 2.2).toFixed(2)}, p.z); float rr = max(length(yz * vec2(1.3, 1.)) - 1.9, 0.);
        float along = clamp((hx - p.x) / ${TRL.toFixed(1)}, 0., 1.), dl = .6 + 4. * along;                 // the boundary layer, thickening toward the tail
        float onB = step(tail, p.x) * step(p.x, hx + 3.), behind = max(tail - p.x, 0.), dw = dl + behind * .12;
        float sl = onB * exp(-rr * rr / (dl * dl)) + (1. - onB) * step(p.x, tail) * exp(-behind / 30.) * exp(-rr * rr / (dw * dw));
        u.x += tv * .55 * sl;
        vec2 out2 = normalize(yz + vec2(1e-3)); u.yz += out2 * sp * .12 * sl * sin(p.x * .35 - T * 6.);     // shed vortices: the wake wobbles
        float bow = exp(-(p.x - hx) * (p.x - hx) / 6. - rr * rr / 4.); u.yz += out2 * sp * .5 * bow; u.x += tv * .3 * bow; }
      return u; }
    vec4 fl(vec2 uv){ float a = hsh(uv * 431.7), D = 1.5 + 9. * a * a, rim = step(.72, hsh(uv * 97.3 + 3.));
      return vec4(D, .8 * pow(D, .16) * (1. + .35 * rim), hsh(uv * 53.1 + 7.) * 6.2831853, 4. + 7. * hsh(uv * 11.9 + 1.)); }
    bool near(vec2 uv){ return hsh(uv * 3.71 + .3) < .35 * bz; }                                         // in a blizzard, a share of the flakes crowd round you
    vec3 spawnN(vec2 uv, float s){ return vec3(cam.x - 16. + 32. * hsh(uv * 71.3 + s), cam.y + 6. + 8. * hsh(uv * 19.7 + s * 1.3), cam.z - 42. + 48. * hsh(uv * 37.9 + s * .7)); }
    vec3 spawn0(vec2 uv, float s){ return vec3(cam.x - ${BX}. + ${2 * BX}. * hsh(uv * 71.3 + s), cam.y + ${BY}. - 10. * hsh(uv * 19.7 + s * 1.3), cam.z + ${BZ0}. + ${BZ1 - BZ0}. * hsh(uv * 37.9 + s * .7)); }
    vec3 spawn(vec2 uv, float s){ return near(uv) ? spawnN(uv, s) : spawn0(uv, s); }
  `
  const simRT = () => new THREE.WebGLRenderTarget(SN, SN, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false })
  const dbl = () => { let a = simRT(), b = simRT(); return { get r() { return a }, get w() { return b }, swap() { [a, b] = [b, a] } } }
  const sP = dbl(), sV = dbl(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false, qs.add(quad)
  const simMat = fs => new THREE.ShaderMaterial({ uniforms: SU, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: SIMH + fs, depthTest: false, depthWrite: false })
  const velM = simMat(`void main(){ vec4 P = texture2D(tP, vUv), Vo = texture2D(tV, vUv); if (P.w > 0.) { gl_FragColor = vec4(0.); return; }
      vec4 k = fl(vUv); float vt = k.y, tau = vt / 9.81, ph = k.z + T * k.w;
      vec3 tgt = airAt(P.xyz) + vec3(0., -vt, 0.) + vec3(cos(ph), .35 * sin(ph * 2.), sin(ph)) * vt * (.18 + .1 * sin(k.z * 3.));
      gl_FragColor = vec4(tgt + (Vo.xyz - tgt) * exp(-dt / tau), 1.); }`)
  const posM = simMat(`void main(){ vec4 P = texture2D(tP, vUv); vec3 v = texture2D(tV, vUv).xyz, p = P.xyz; float w = P.w;
      if (w > 0.) { w -= dt; if (w <= 0.) { p = spawn(vUv, T); w = -1.; }
        else if (hsh(vUv * 5.3 + fract(T * 7.13)) < bz * bz * dt * 1.2) { w = -1.; p.y += .15; }                                  // blowing snow: the gale lifts it off the ground again
        else if (abs(tv) > .2 && length(airAt(p + vec3(0., .1, 0.)) - wv * .3) > 2.5 && p.y > ${(DECK - 0.9).toFixed(2)}) { w = -1.; p.y += .08; } }   // the train's wind lifts it off the deck again
      else { p += v * dt;
        if (near(vUv)) { p.x = cam.x - 16. + mod(p.x - cam.x + 16., 32.); p.z = cam.z - 42. + mod(p.z - cam.z + 42., 48.); if (p.y > cam.y + 16.) p.y = cam.y + 6. + 8. * hsh(vUv * 5.1 + T); if (p.y < cam.y - 12.) p.y += 26.; }   // a slab of it round your eyes
        else { p.x = cam.x - ${BX}. + mod(p.x - cam.x + ${BX}., ${2 * BX}.); p.z = cam.z + ${BZ0}. + mod(p.z - cam.z - ${BZ0}., ${BZ1 - BZ0}.);
        if (p.y > cam.y + ${BY + 4}.) p.y -= 12.; }
        float g = ground(p);
        if (p.y < g || solid(p)) { p.y = max(p.y, g) + .02; w = .8 + 5. * hsh(vUv * 9.1 + floor(T * 3.)); }
        else if (abs(p.z) < 1.5 && p.y > ${(DECK + 0.3).toFixed(2)} && p.y < ${(DECK + 4.4).toFixed(2)} && p.x < hx && p.x > hx - ${TRL.toFixed(1)}) p = spawn(vUv, T); }   // hit the train: gone
      gl_FragColor = vec4(p, w); }`)
  const pass = (m, out) => { quad.material = m, renderer.setRenderTarget(out), renderer.render(qs, qc) }
  const simStep = d => { SU.dt.value = d, (SU.tP.value = sP.r.texture), (SU.tV.value = sV.r.texture); pass(velM, sV.w), sV.swap(); SU.tV.value = sV.r.texture; pass(posM, sP.w), sP.swap(); renderer.setRenderTarget(null) }
  { const p0 = new Float32Array(NFL * 4), v0 = new Float32Array(NFL * 4), c0 = V(-14, 20, 165)
    for (let i = 0; i < NFL; i++) { const x = c0.x + R(-BX, BX), z = c0.z + R(BZ0, BZ1); p0.set([x, Math.max(H(x, z), -2) + R(0.3, 1) * (c0.y + BY - Math.max(H(x, z), -2)), z, -1], i * 4), v0.set([-0.7, -1, 0.45, 1], i * 4) }
    for (const [d, t] of [[p0, sP], [v0, sV]]) { const tx = new THREE.DataTexture(d, SN, SN, THREE.RGBAFormat, THREE.FloatType); tx.needsUpdate = true; pass(new THREE.ShaderMaterial({ uniforms: { s: { value: tx } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D s; varying vec2 vUv; void main(){ gl_FragColor = texture2D(s, vUv); }' }), t.r) }
    renderer.setRenderTarget(null)
    SU.cam.value.copy(c0); for (let k = 0; k < 150; k++) (SU.T.value = (k - 150) / 30), WO.value.set(-0.7, 0, 0.45).multiplyScalar(SU.T.value), simStep(1 / 30) } // settle
  const fuv = new Float32Array(NFL * 2); for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) fuv.set([(i + 0.5) / SN, (j + 0.5) / SN], (j * SN + i) * 2)
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(NFL * 3), 3)).setAttribute('fuv', new THREE.BufferAttribute(fuv, 2)),
    new THREE.ShaderMaterial({ uniforms: { ...W, tP: SU.tP, tV: SU.tV, T: SU.T }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform sampler2D tP, tV; uniform float T, bz, fd, LI[${NCAR}]; uniform vec3 LP[${NCAR}], lc, haze, ink; uniform vec2 res; attribute vec2 fuv; varying vec3 vC, vG; varying float vR;
      float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec4 P = texture2D(tP, fuv); float a = hsh(fuv * 431.7), D = 1.5 + 9. * a * a, sh = hsh(fuv * 17.3), lie = step(0., P.w);
        vec4 mv = viewMatrix * vec4(P.xyz, 1.); float z = max(-mv.z, .1);
        float px = D * .011 * res.y / (2. * .3443 * z) * (1. - .55 * lie), coc = 2.2 * res.y / 900. * smoothstep(9., 1.5, z) * 5. / z;
        float s = max(px + coc, 1.3 * res.y / 900.); gl_PointSize = s;
        float tw = .65 + .35 * sin(T * (5. + 9. * sh) + sh * 40.);
        vec3 c = haze * .05 + ink * .025; for (int i = 0; i < ${NCAR}; i++) { vec3 q = LP[i] - P.xyz; c += lc * LI[i] * 9. / (4. + dot(q, q)); }
        c *= .8 + .4 * tw;
        if (lie > .5) c *= step(.88, sh) * (1. + 2.5 * step(.6, tw)) * smoothstep(0., .5, P.w);
        vC = c * min(1., (px * px + 1.) / (s * s)) * (.4 + .6 * min(px, 1.)); vR = coc / s;
        // motion blur: the flake drawn as the streak it makes in one exposure (in a gale, long ones)
        vec3 vel = texture2D(tV, fuv).xyz * (1. - lie), dx = vel * (.005 + .005 * bz);
        vec4 c0 = projectionMatrix * viewMatrix * vec4(P.xyz + dx, 1.), c1 = projectionMatrix * viewMatrix * vec4(P.xyz - dx, 1.);
        vec2 d = (c0.w > .1 && c1.w > .1) ? (c0.xy / c0.w - c1.xy / c1.w) * .5 * res : vec2(0.);
        float L = min(length(d), 160.), S = min(s + L, 500.); vG = vec3(L > .01 ? normalize(d) * L / S * .5 : vec2(0.), s / S);
        gl_PointSize = S; vC *= pow(s / S, .55) * (1. + 1.5 * bz) * exp(-fd * fd * z * z);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC, vG; varying float vR; void main(){ vec2 q = gl_PointCoord - .5; q.y = -q.y; vec2 h = vG.xy;
      float r = length(q - h * clamp(dot(q, h) / max(dot(h, h), 1e-6), -1., 1.)) / (.5 * vG.z); if (r > 1.) discard;
      gl_FragColor = vec4(vC * mix(exp(-r * r * 3.), smoothstep(1., .8, r) * (.75 + .25 * r * r), vR), 1.); }` }))
  flakes.frustumCulled = false, scene.add(flakes)

  // ---- input
  let s = 0, last = 0, holding = false, downAt = 0, rate = 1, whistleT = -99, bz = 0, bzT = 0, lastI = -1
  const blindT = new Array(NCAR).fill(0), carX = new Array(NCAR).fill(0)
  addEventListener('pointerdown', () => ((holding = true), (downAt = performance.now())))
  addEventListener('pointerup', e => {
    holding = false
    if (performance.now() - downAt > 250) return
    const sx = (e.clientX / innerWidth) * 2 - 1, sy = 1 - (e.clientY / innerHeight) * 2
    let best = -1, bd = 0.07
    carX.forEach((x, k) => { const pr = V(x, DECK + 2.6, 0).project(camera), d = Math.hypot((pr.x - sx) * camera.aspect, pr.y - sy); if (pr.z < 1 && d < bd) (bd = d), (best = k) })
    if (best >= 0) blindT[best] = 1 - blindT[best]
    else bzT = 1 - bzT
  })
  const camP = V(-14, 20, 165), look = V(0, 25, 0), cp = V(), lk = V()
  ;[coaches, under, bellows, bogie, wheels].forEach(CS), engine.traverse(o => o.isMesh && CS(o))
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    rate += ((holding && performance.now() - downAt > 250 ? 2.6 : 1) - rate) * Math.min(1, dt * 1.2)
    s = REC ? p : (s + (dt * rate) / LOOP) % 1
    const hx = headAt(s), lt = s * LOOP
    // the smoke's memory: where the chimney was at each moment of the loop (recorded: all of it, closed form)
    // (indexed by the loop's clock, which the smoke ages by, not by the train's progress, which lags it whenever a frame is
    // slow or the regulator is open: indexed by that, the smoke came out of a carriage)
    if (!REC) { const i = Math.floor(p * HIST) % HIST; let j = lastI < 0 || lastI === i ? i : (lastI + 1) % HIST; for (;;) { hist[j] = hx - 1.2; if (j === i) break; j = (j + 1) % HIST } lastI = i, (SMU.hist.value.needsUpdate = true) }
    // the weather: the blizzard builds over a few seconds, gusting, and dies away the same
    bz += ((REC ? 0 : bzT) - bz) * Math.min(1, dt * 0.3); BZ.value = bz
    const gust = 1 + 0.4 * Math.sin(t * 0.7) * Math.sin(t * 1.9 + 1) + 0.15 * Math.sin(t * 4.3)
    WV.value.set(-0.7 - 11 * bz * gust, 0, 0.45 + 2.5 * bz * gust)
    REC ? WO.value.set(-0.7, 0, 0.45).multiplyScalar(t % 600) : WO.value.addScaledVector(WV.value, dt)
    scene.fog.density = FD.value = 0.0035 + 0.006 * bz, scene.fog.color.copy(FOGC.set(C.bg).lerp(BLZ, sm(0, 1, bz))), (moon.intensity = moonI0 * (1 - 0.85 * bz))
    SMU.whist.value = REC ? (lt > 8 && lt < 11 ? t - (lt - 8) : -99) : whistleT, (SMU.whx.value = hx - 1.5), (SMU.vT.value = (340 / LOOP) * (REC ? 1 : rate))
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
      LP[k].set(cx, DECK + 2.6, 0), lights[k].position.copy(LP[k]), (lights[k].intensity = 260 * LI[k] * vis), (lights[k].decay = 2 + (1 + k + 0.9 * blind[k]) * 1e-4) // the decay carries the car and its blinds to the window mask
    }
    ;[coaches, under, bellows, bogie, wheels].forEach(o => (o.instanceMatrix.needsUpdate = true))
    cabGlow.material.color.copy(new THREE.Color(C.accent).multiplyScalar(0.4 + 0.2 * Math.sin(t * 9) * Math.sin(t * 5.3)))
    // the camera: down in the valley, turning to keep the train in view (recorded); or riding alongside it
    const ax = REC ? -10 + 22 * p : -10 + (pointer.active ? pointer.x * 30 : 0)
    cp.set(ax, 20 + (REC ? 4 * Math.sin(p * TAU) : pointer.active ? pointer.y * 10 : 0), 165 - (REC ? 25 * Math.sin(p * Math.PI) : 0)), lk.set(Math.max(-38, Math.min(38, hx - 60)) * 0.45, 22, 0)
    camP.lerp(cp, REC ? 1 : 0.06), look.lerp(lk, REC ? 1 : 0.06)
    camera.position.copy(camP), camera.lookAt(look), camera.updateMatrixWorld()
    // the snow, one step: it knows where the train is and how fast it goes, and travels with you
    SU.hx.value = hx, (SU.tv.value = (340 / LOOP) * (REC ? 1 : rate)), SU.cam.value.copy(camP), (SU.T.value = t % 600); if (dt > 0) simStep(dt)
  }
}, { loop: LOOP, eye: [-14, 20, 165], fog: 0.0035, bloom: 0.85, blend: 3, drift: 0, parallax: 0, poster: 0.42 })
