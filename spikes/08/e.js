import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'

// orrery: a brass orrery in an observatory on a winter night; the dome's shutter is open and snow falls through the slit.
// Its eight planets are glass lamps, the eight lights, and they light the brass, the gears and the room as they go round.
// The gearing is real: one layshaft, turned by the crank, carries eight pinions; each meshes with a wheel on its own tube
// round the central arbor, and the tooth counts give each planet a whole number of turns per loop (12, 8, 6, 5, 4, 3, 2, 1),
// so the wheels mesh tooth for tooth and the loop closes. Drag sideways: turn the crank (back and forth). Hold: it runs fast.
// Click a planet: go and look at it (click again to come back). Double-click: close or open the shutter.
const LOOP = 40, T0 = 0.78, NL = 4 // layshaft turns per loop
const PL = [ // turns per loop, wheel / pinion teeth, arm radius, lamp size
  { n: 12, Na: 12, Nb: 36, R: 0.2, s: 0.026 }, { n: 8, Na: 16, Nb: 32, R: 0.31, s: 0.036 }, { n: 6, Na: 20, Nb: 30, R: 0.43, s: 0.04, moon: 1 }, { n: 5, Na: 24, Nb: 30, R: 0.55, s: 0.032 },
  { n: 4, Na: 24, Nb: 24, R: 0.71, s: 0.072, moon: 4 }, { n: 3, Na: 32, Nb: 24, R: 0.86, s: 0.062, ring: 1 }, { n: 2, Na: 40, Nb: 20, R: 0.99, s: 0.046 }, { n: 1, Na: 48, Nb: 12, R: 1.1, s: 0.045 },
]
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const patch = (mat, key, fn) => ((mat.onBeforeCompile = fn), (mat.customProgramCacheKey = () => key), mat)

go('orrery', ({ scene, camera, renderer }) => {
  camera.near = 0.02, (camera.far = 200), camera.updateProjectionMatrix(), (renderer.toneMappingExposure = 1.1)
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.1)), (scene.environmentIntensity = 0.04)
  const env = scene.environment
  const brass = patch(new THREE.MeshStandardMaterial({ color: 0xc09048, metalness: 1, roughness: 0.3, envMap: env, envMapIntensity: 0.35 }), 'brass', s => {
    s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'varying vec3 vW;\n' + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= .85 + .3 * snoise(vW * 9.);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + .18 * snoise(vW * 23.) + .1 * snoise(vW * 4.), .08, 1.);')
  })
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 1, roughness: 0.25, envMap: env, envMapIntensity: 0.3 })
  const wood = patch(new THREE.MeshStandardMaterial({ color: 0x4a2216, roughness: 0.45 }), 'wood', s => {
    s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'varying vec3 vW;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat gr = sin(vW.x * 70. + vW.z * 9. + snoise(vW * vec3(2., 2., 8.)) * 5.) * .5 + .5; diffuseColor.rgb *= .7 + .45 * gr * gr;')
  })
  const lcs = PL.map((_, i) => new THREE.Color(C.accent).lerp(new THREE.Color(i % 3 === 1 ? C.haze : C.ink), [0.1, 0.35, 0.25][i % 3]))
  const LP = PL.map(() => V()), LI = PL.map(() => 1)
  const lights = PL.map((_, i) => { const l = new THREE.PointLight(lcs[i], 0.4, 0, 2); scene.add(l); return l })

  // ---- gears: an involute-ish tooth outline extruded, with spoked windows; lying flat, turning about y
  const gearG = (N, m, th) => {
    const rp = (m * N) / 2, ra = rp + m, rd = rp - 1.25 * m, sh = new THREE.Shape(), w = TAU / N
    for (let k = 0; k < N; k++) {
      const a0 = k * w
      ;[[rd, a0 - w * 0.5], [rd, a0 - w * 0.3], [rp, a0 - w * 0.2], [ra, a0 - w * 0.12], [ra, a0 + w * 0.12], [rp, a0 + w * 0.2], [rd, a0 + w * 0.3]].forEach(([r, a], j) => (k === 0 && j === 0 ? sh.moveTo(r * Math.cos(a), r * Math.sin(a)) : sh.lineTo(r * Math.cos(a), r * Math.sin(a))))
    }
    sh.closePath()
    const hub = new THREE.Path(); hub.absarc(0, 0, Math.min(0.012, rp * 0.3), 0, TAU, true), sh.holes.push(hub)
    const ro = rd - m * 1.4, ri = Math.max(rp * 0.32, 0.02)
    if (ro - ri > 0.025) for (let k = 0, ns = N > 30 ? 6 : 5; k < ns; k++) {
      const a1 = (k / ns) * TAU + 0.16, a2 = ((k + 1) / ns) * TAU - 0.16, pth = new THREE.Path()
      pth.absarc(0, 0, ro, a1, a2, false), pth.absarc(0, 0, ri, a2 + 0.08, a1 - 0.08, true), pth.closePath(), sh.holes.push(pth)
    }
    return new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: true, bevelThickness: th * 0.12, bevelSize: m * 0.1, bevelSegments: 1, curveSegments: 5 }).rotateX(-Math.PI / 2)
  }
  const orr = new THREE.Group(); scene.add(orr)
  const D = 0.32, PSI = -0.75, LAY = V(D * Math.cos(PSI), 0, -D * Math.sin(PSI)) // the layshaft, beside the arbor
  const wheels = [], pinions = []
  PL.forEach((P, i) => {
    const m = (2 * D) / (P.Na + P.Nb), y = T0 + 0.035 + i * 0.032
    const wa = new THREE.Mesh(gearG(P.Na, m, 0.012), brass); wa.position.set(0, y, 0), orr.add(wa), wheels.push(wa)
    const wb = new THREE.Mesh(gearG(P.Nb, m, 0.012), brass); wb.position.set(LAY.x, y, LAY.z), orr.add(wb), pinions.push(wb)
    // its tube up through the ones above, to its arm
    const rt = 0.008 + i * 0.005, ay = T0 + 0.33 + (7 - i) * 0.022
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(rt, rt, ay - y + 0.006, 16, 1, true).translate(0, (ay - y) / 2 + y, 0), brass); orr.add(tube)
    // the arm, its post, the cup, the lamp
    const arm = new THREE.Group(); arm.position.y = ay, orr.add(arm), (P.arm = arm)
    const bar = new THREE.Mesh(new THREE.BoxGeometry(P.R, 0.007, 0.014).translate(P.R / 2, 0, 0), brass); arm.add(bar)
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(rt + 0.006, rt + 0.006, 0.02, 20), brass); arm.add(collar)
    const py = T0 + 0.64 - ay
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, py, 8).translate(P.R, py / 2, 0), steel); arm.add(post)
    const cup = new THREE.Mesh(new THREE.SphereGeometry(P.s * 0.75, 20, 10, 0, TAU, Math.PI * 0.55, Math.PI * 0.45), brass); cup.position.set(P.R, py - P.s * 0.2, 0), arm.add(cup)
    P.lampAt = V(P.R, py, 0)
  })
  const shaft = (x, z, y0, y1, r) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, 12).translate(0, (y1 + y0) / 2, 0), steel); c.position.set(x, 0, z), orr.add(c); return c }
  shaft(0, 0, T0, T0 + 0.66, 0.006), shaft(LAY.x, LAY.z, T0, T0 + 0.32, 0.007)
  // the crank: a bevel off the layshaft's foot, a shaft out to the table's edge, a handle
  const CR = V(Math.cos(PSI) * 0.98, T0 + 0.02, -Math.sin(PSI) * 0.98), crank = new THREE.Group(); crank.position.copy(CR), crank.lookAt(LAY.x, CR.y, LAY.z), orr.add(crank)
  const cshaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, CR.distanceTo(V(LAY.x, CR.y, LAY.z)), 10).rotateX(Math.PI / 2).translate(0, 0, CR.distanceTo(V(LAY.x, CR.y, LAY.z)) / 2), steel); crank.add(cshaft)
  const cwheel = new THREE.Group(); crank.add(cwheel)
  cwheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.12, 0.01).translate(0, 0.05, -0.01), brass))
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 12).rotateX(Math.PI / 2).translate(0, 0.1, -0.045), wood); cwheel.add(knob)
  // the sun: a brass globe with rays, on the fixed arbor; the zodiac ring; moons; Saturn's ring
  const sun = new THREE.Group(); sun.position.y = T0 + 0.64, orr.add(sun)
  sun.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 5), brass))
  for (let k = 0; k < 16; k++) { const r = new THREE.Mesh(new THREE.ConeGeometry(0.012, k % 2 ? 0.05 : 0.08, 4).translate(0, 0.075 + (k % 2 ? 0.025 : 0.04), 0), brass); r.rotation.z = (k / 16) * TAU, sun.add(r) }
  const ringZ = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.28, 160).rotateX(-Math.PI / 2), brass); ringZ.position.y = T0 + 0.6, orr.add(ringZ)
  const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.006, 0.03), brass, 72), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion()
  for (let k = 0; k < 72; k++) { const a = (k / 72) * TAU; ticks.setMatrixAt(k, m4.compose(V(Math.cos(a) * 1.24, T0 + 0.604, -Math.sin(a) * 1.24), qq.setFromAxisAngle(V(0, 1, 0), a), V(1, 1, k % 6 ? 0.6 : 1.6))) }
  orr.add(ticks)
  for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4, c = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.58, 10).translate(0, T0 + 0.3, 0), brass); c.position.set(Math.cos(a) * 1.24, 0, -Math.sin(a) * 1.24), orr.add(c) }
  const ivory = new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: 0.35 })
  PL.forEach(P => {
    if (P.moon) { P.moonArm = new THREE.Group(); P.moonArm.position.copy(P.lampAt), P.arm.add(P.moonArm); for (let j = 0; j < P.moon; j++) { const r = P.s + 0.025 + j * 0.018, mm = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), ivory); mm.position.set(Math.cos(j * 2.1) * r, 0, Math.sin(j * 2.1) * r), P.moonArm.add(mm); P.moonArm.add(new THREE.Mesh(new THREE.BoxGeometry(r, 0.002, 0.003).translate(r / 2, 0, 0).rotateY(-j * 2.1), steel)) } }
    if (P.ring) { const rg = new THREE.Mesh(new THREE.RingGeometry(P.s * 1.35, P.s * 2.1, 64).rotateX(-Math.PI / 2 + 0.45), new THREE.MeshStandardMaterial({ color: 0xc8a870, metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.3 })); rg.position.copy(P.lampAt), P.arm.add(rg) }
  })
  // the lamps: glass globes etched like their planets, lit from inside
  const lampU = PL.map((_, i) => ({ c: { value: lcs[i] }, I: { value: 1 }, k: { value: i } }))
  const lamps = PL.map((P, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(P.s, 40, 28), new THREE.ShaderMaterial({
      uniforms: lampU[i],
      vertexShader: 'varying vec3 vN, vP, vV; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: noise + `uniform vec3 c; uniform float I, k; varying vec3 vN, vP, vV;
        void main(){
          vec3 u = normalize(vP); float pat;
          if (k > 3.5 && k < 7.5) pat = .5 + .5 * sin(u.y * (14. + k * 2.) + snoise(u * 3. + k) * 1.6);           // banded giants
          else pat = smoothstep(-.1, .3, snoise(u * 2.6 + k * 4.));                                                  // rocky: continents
          float fr = pow(max(1. - abs(dot(vN, vV)), 0.), 2.);
          gl_FragColor = vec4(c * I * (.45 + .7 * pat + .9 * fr), 1.);
        }`,
    }))
    P.arm.add(m), m.position.copy(P.lampAt)
    return m
  })

  // ---- the table, the room, the dome with its open slit, the sky beyond, snow falling through
  const table = new THREE.Group(); scene.add(table)
  table.add(new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.36, 0.05, 96).translate(0, T0 - 0.025, 0), wood))
  table.add(new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.012, 8, 160).rotateX(Math.PI / 2).translate(0, T0 - 0.01, 0), brass))
  table.add(new THREE.Mesh(new THREE.LatheGeometry([[0.001, 0], [0.32, 0], [0.3, 0.05], [0.14, 0.12], [0.09, 0.3], [0.12, 0.42], [0.08, 0.6], [0.16, T0 - 0.05], [0.001, T0 - 0.05]].map(([x, y]) => new THREE.Vector2(x, y)), 32), wood))
  const RR = 5.6, WH = 3.4
  const floor = new THREE.Mesh(new THREE.CircleGeometry(RR, 96).rotateX(-Math.PI / 2), patch(new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.55 }), 'floor', s => {
    s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'varying vec3 vW;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float pl = floor(vW.x / .18), off = fract(sin(pl * 12.9) * 43758.) * 3., seam = smoothstep(.0, .01, fract(vW.x / .18)) * smoothstep(.0, .015, fract((vW.z + off) / 1.6));
      diffuseColor.rgb *= (.65 + .35 * fract(sin(pl * 7.1 + floor((vW.z + off) / 1.6) * 3.3) * 4378.)) * (.8 + .25 * sin(vW.z * 40. + snoise(vW * vec3(3., 1., .5)) * 4.)) * (.35 + .65 * seam);`)
  }))
  scene.add(floor)
  const rug = new THREE.Mesh(new THREE.CircleGeometry(2.1, 96).rotateX(-Math.PI / 2), patch(new THREE.MeshStandardMaterial({ color: 0x3a1018, roughness: 1 }), 'rug', s => {
    s.vertexShader = 'varying vec2 vR;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = position.xz;')
    s.fragmentShader = 'varying vec2 vR;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float r = length(vR), a = atan(vR.y, vR.x); float b = step(.5, fract(r * 6.)) * .35 + step(.7, fract(a * 4. + r * 2.)) * smoothstep(1.2, 1.9, r) * .4;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.35, .25, .1), b) * (1. - smoothstep(2., 2.1, r) * .4);`)
  }))
  rug.position.y = 0.004, scene.add(rug)
  const SLIT = Math.PI / 2 + 0.25, SW = 0.11, slitU = { open: { value: 1 } } // the slit: azimuth (toward -z, a little off), half-width (rad)
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(RR, RR, WH, 96, 1, true).translate(0, WH / 2, 0), patch(new THREE.MeshStandardMaterial({ color: 0x5a5048, roughness: 0.9, side: THREE.BackSide }), 'wall', s => {
    s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'varying vec3 vW;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float wains = step(vW.y, 1.05); diffuseColor.rgb = mix(diffuseColor.rgb * (.8 + .3 * snoise(vW * 2.)), vec3(.18, .09, .06) * (.8 + .2 * sin(atan(vW.z, vW.x) * 220.)), wains);
      diffuseColor.rgb *= 1. - .5 * smoothstep(.02, 0., abs(vW.y - 1.05)) ;`)
  }))
  scene.add(wall)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(RR, 96, 40, 0, TAU, 0, Math.PI / 2), patch(new THREE.MeshStandardMaterial({ color: 0x4a4a52, roughness: 0.6, metalness: 0.3, side: THREE.BackSide }), 'dome', s => {
    Object.assign(s.uniforms, slitU)
    s.vertexShader = 'varying vec3 vD;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = position;')
    s.fragmentShader = 'uniform float open; varying vec3 vD;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { float az = atan(-vD.z, vD.x), d = abs(mod(az - ${SLIT.toFixed(4)} + 3.14159, 6.28318) - 3.14159) * length(vD.xz) / ${RR.toFixed(2)};
        if (d < ${SW.toFixed(3)} * open || length(vD.xz) < ${(RR * SW).toFixed(3)} * open * 1.2 && vD.z < 0.) discard; }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float pl = fract(atan(vD.z, vD.x) * 48. / 6.2831); diffuseColor.rgb *= .7 + .3 * smoothstep(0., .04, pl) * smoothstep(1., .96, pl); }')
  }))
  dome.position.y = WH, scene.add(dome)
  for (let k = 0; k < 24; k++) { const rib = new THREE.Mesh(new THREE.TorusGeometry(RR - 0.06, 0.04, 6, 40, Math.PI / 2), wood); rib.rotation.set(0, (k / 24) * TAU, 0), (rib.position.y = WH), scene.add(rib) }
  // the sky through the slit: stars and the Milky Way
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { haze: U.haze, ink: U.ink },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 haze, ink; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vD), c = vec3(.004, .006, .014) + haze * .02 * smoothstep(.5, -.2, d.y);
        float band = exp(-pow(dot(d, normalize(vec3(.3, .2, .9))) * 3.2, 2.)) * (.6 + .4 * snoise(d * 5.)) * (.7 + .3 * snoise(d * 19.));
        c += mix(haze, ink, .4) * band * .09;
        vec3 cell = floor(d * 300.); float st = step(.985 - band * .03, h(cell)); c += ink * st * pow(h(cell + 3.), 6.) * 2.5;
        gl_FragColor = vec4(c, 1.);
      }`,
  })))
  // snow: through the slit, a slanting column of it, lit by the lamps as it passes them; it piles below
  const NSN = 9000, sn = new Float32Array(NSN * 3), sd = new Float32Array(NSN * 4)
  for (let i = 0; i < NSN; i++) sn.set([R(0, 1), R(-1, 1), R(0, 1)], i * 3), sd.set([R(0.5, 1.5), R(), R(), R()], i * 4)
  const snowG = new THREE.BufferGeometry(); snowG.setAttribute('position', new THREE.BufferAttribute(sn, 3)), snowG.setAttribute('sd', new THREE.BufferAttribute(sd, 4))
  const SU = { ...U, LP: { value: LP }, LI: { value: LI }, lc: { value: lcs[4] }, open: slitU.open }
  const snow = new THREE.Points(snowG, new THREE.ShaderMaterial({
    uniforms: SU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float phase, open, LI[8]; uniform vec3 LP[8], lc, haze; uniform vec2 res; attribute vec4 sd; varying vec3 vC;
      void main(){
        float a = phase * 6.2831853, H = ${(WH + RR + 0.5).toFixed(2)}, y = mod(position.z * H - phase * H * 6. * (.8 + .4 * sd.w), H);
        float r = position.x * ${(RR - 0.3).toFixed(2)}, w = position.y * (.25 + r * ${SW.toFixed(3)} * .9);
        vec3 dir = vec3(cos(${SLIT.toFixed(4)}), 0., -sin(${SLIT.toFixed(4)})), side = vec3(-dir.z, 0., dir.x);
        vec3 p = dir * r + side * w + vec3(0., y, 0.);
        p += dir * (H - y) * .12 + vec3(.15 * sin(a * 3. + sd.y * 6.28 + y), 0., .15 * cos(a * 2. + sd.z * 6.28 + y * .7));
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        vec3 c = haze * .3 * (.5 + .5 * smoothstep(3., 9., y)); for (int i = 0; i < 8; i++) { vec3 d = LP[i] - p; c += lc * LI[i] * .02 / (.02 + dot(d, d)); }
        gl_PointSize = clamp(sd.x * res.y * .006 / -mv.z, 1., 10.);
        vC = c * open * smoothstep(0., .4, y);
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vC * smoothstep(.5, 0., r), 1.); }',
  }))
  snow.frustumCulled = false, scene.add(snow)
  const pile = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a90a0, roughness: 0.9 }))
  { const p = pile.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); p.setY(i, 0.12 * Math.max(0, 1 - r * r) * (0.8 + 0.4 * Math.sin(x * 9 + z * 7))) } pile.geometry.computeVertexNormals() }
  pile.scale.set(0.9, 1, 0.6), pile.position.set(Math.cos(SLIT) * 3.4, 0.005, -Math.sin(SLIT) * 3.4), (pile.rotation.y = SLIT), scene.add(pile)
  // the telescope on its pier, looking out of the slit; shelves of books; a desk
  const scope = new THREE.Group(); scope.position.set(Math.cos(SLIT + 0.55) * 3.6, 0, -Math.sin(SLIT + 0.55) * 3.6), scene.add(scope)
  scope.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.3, 24).translate(0, 0.65, 0), new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.7 })))
  const otaM = new THREE.MeshStandardMaterial({ color: 0x1e3a2e, roughness: 0.35, metalness: 0.3, envMap: env, envMapIntensity: 0.3 }), ota = new THREE.Group(); ota.position.y = 1.45, scope.add(ota)
  ota.add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.4, 32).translate(0, 0.6, 0), otaM))
  for (let k = 0; k < 4; k++) ota.add(new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.012, 8, 32).rotateX(Math.PI / 2).translate(0, -0.4 + k * 0.7, 0), brass))
  ota.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.18, 12).rotateZ(Math.PI / 2).translate(0.1, -0.5, 0), brass))
  ota.lookAt(scope.position.clone().add(V(Math.cos(SLIT) * -2, 6, -Math.sin(SLIT) * -2 + 0))), ota.rotateX(Math.PI / 2)
  const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7 }), 900), shelfM = wood
  let nb = 0
  for (const az of [-Math.PI / 2 - 0.9, -Math.PI / 2 + 0.9, 0.2, Math.PI - 0.2]) {
    const c = V(Math.cos(az) * (RR - 0.25), 0, -Math.sin(az) * (RR - 0.25)), rotY = az + Math.PI / 2
    const sh = new THREE.Group(); sh.position.copy(c), (sh.rotation.y = rotY), scene.add(sh)
    sh.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2.6, 0.05).translate(0, 1.3, -0.17), shelfM))
    for (let r = 0; r < 6; r++) {
      sh.add(new THREE.Mesh(new THREE.BoxGeometry(2, 0.03, 0.34).translate(0, 0.1 + r * 0.42, 0), shelfM))
      for (let x = -0.97; x < 0.95 && nb < 900; nb++) {
        const w = R(0.025, 0.06), h = R(0.22, 0.36), lean = R() < 0.08 ? R(-0.3, 0.3) : 0
        m4.compose(V(x + w / 2, 0.115 + r * 0.42 + h / 2, R(-0.02, 0.02)), qq.setFromAxisAngle(V(0, 0, 1), lean), V(w, h, R(0.2, 0.28)))
        books.setMatrixAt(nb, m4.premultiply(sh.matrix.compose(sh.position, sh.quaternion, sh.scale))), books.setColorAt(nb, new THREE.Color().setHSL(R(0, 0.12) + (R() < 0.3 ? 0.55 : 0), R(0.3, 0.6), R(0.08, 0.22))), (x += w + R(0, 0.006))
      }
    }
  }
  books.count = nb, scene.add(books)
  const desk = new THREE.Group(); desk.position.set(Math.cos(-0.5) * 3.9, 0, -Math.sin(-0.5) * 3.9), (desk.rotation.y = -0.5 + Math.PI / 2), scene.add(desk)
  desk.add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.8).translate(0, 0.76, 0), wood))
  for (const [x, z] of [[-0.75, -0.35], [0.75, -0.35], [-0.75, 0.35], [0.75, 0.35]]) desk.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.74, 0.05).translate(x, 0.37, z), wood))
  const paperM = new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 0.9 })
  for (let k = 0; k < 9; k++) { const pp = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.29).rotateX(-Math.PI / 2), paperM); pp.position.set(R(-0.6, 0.6), 0.787 + k * 0.001, R(-0.25, 0.25)), (pp.rotation.y = R(-0.5, 0.5)), desk.add(pp) }

  // ---- input: drag sideways to crank (scrub), hold to run fast, click a planet to go and look, double-click: the shutter
  let tt = 0, last = 0, holding = false, downAt = 0, downX = 0, lastX = 0, rate = 1, focus = -1, focusA = 0, slitT = 1
  addEventListener('pointerdown', e => ((holding = true), (downAt = performance.now()), (downX = lastX = e.clientX)))
  addEventListener('pointermove', e => { if (holding && Math.abs(e.clientX - downX) > 10) (tt += ((e.clientX - lastX) / innerWidth) * LOOP * 0.35), (downX = -1e9); lastX = e.clientX })
  addEventListener('pointerup', e => {
    holding = false
    if (performance.now() - downAt > 250 || downX === -1e9) return
    const sx = (e.clientX / innerWidth) * 2 - 1, sy = 1 - (e.clientY / innerHeight) * 2
    let best = -1, bd = 0.08
    LP.forEach((p, i) => { const pr = p.clone().project(camera), d = Math.hypot((pr.x - sx) * camera.aspect, pr.y - sy); if (d < bd) (bd = d), (best = i) })
    focus = best === focus ? -1 : best
  })
  addEventListener('dblclick', () => (slitT = 1 - slitT))
  const look = V(0, T0 + 0.45, 0), camP = V(0, 1.75, 3), want = V(), wpos = V(), cpos = V(), tmp = V()
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    rate += ((holding && downX !== -1e9 && performance.now() - downAt > 250 ? 6 : 1) - rate) * Math.min(1, dt * 3)
    tt = REC ? p * LOOP : tt + dt * rate
    const ph = tt / LOOP, thL = -TAU * NL * ph // the layshaft
    slitU.open.value += (slitT - slitU.open.value) * Math.min(1, dt * 0.8)
    PL.forEach((P, i) => {
      pinions[i].rotation.y = thL
      // the wheel it drives: meshed tooth into gap (from the layshaft's angle, by the tooth ratio)
      const psiA = PSI + Math.PI, th = psiA + Math.PI - Math.PI / P.Na - (thL - psiA) * (P.Nb / P.Na)
      wheels[i].rotation.y = th, (P.arm.rotation.y = th + i * 2.39)
      if (P.moonArm) P.moonArm.rotation.y = -TAU * ph * (P.moon > 1 ? 9 : 5)
      lamps[i].rotation.y = TAU * ph * (i % 2 ? 3 : -2)
      lamps[i].getWorldPosition(LP[i])
      LI[i] = (1 + (focus === i ? 1.2 * focusA : 0)) * (0.92 + 0.08 * Math.sin(tt * 2.1 + i * 1.7))
      lights[i].position.copy(LP[i]), (lights[i].intensity = 0.1 * LI[i]), (lampU[i].I.value = LI[i])
    })
    cwheel.rotation.z = thL * 2, (sun.rotation.y = TAU * ph * 2)
    // the camera: round the orrery (recorded: a slow orbit and push-in); a clicked planet draws it close
    focusA += ((focus >= 0 && !REC ? 1 : 0) - focusA) * Math.min(1, dt * 1.5)
    const az = REC ? 0.25 + 0.55 * Math.sin(p * TAU) : 0.25 + (pointer.active ? pointer.x * 0.9 : 0), cr = (4.1 - (REC ? 0.4 * Math.sin(p * TAU * 2) : 0)) * Math.max(1, 0.9 / camera.aspect)
    const up = REC ? sm(0.42, 0.56, p) * (1 - sm(0.7, 0.86, p)) : pointer.active ? sm(0.3, 0.9, pointer.y) : 0 // look up at the slit and the snow coming through
    cpos.set(Math.sin(az) * cr * (1 - 0.15 * up), 2.45 - 1.3 * up + (REC ? 0.25 * Math.cos(p * TAU) : pointer.active ? -Math.min(pointer.y, 0.3) * 0.8 : 0), Math.cos(az) * cr), want.set(0, T0 + 0.38 + 1.9 * up, -1.5 * up)
    if (focus >= 0) { tmp.copy(LP[focus]).setY(0).normalize(); wpos.copy(LP[focus]).addScaledVector(tmp, 0.55).add(V(0, 0.18, 0)), cpos.lerp(wpos, focusA), want.lerp(LP[focus], focusA) }
    look.lerp(want, REC ? 1 : 0.08)
    camP.lerp(cpos, REC ? 1 : 0.08), camera.position.copy(camP), camera.lookAt(look), camera.updateMatrixWorld()
  }
}, { loop: LOOP, eye: [0, 2.45, 4.1], fog: 0.008, bloom: 0.55, drift: 0, parallax: 0, poster: 0.3 })
