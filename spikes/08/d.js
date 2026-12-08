import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// glowing suckers: a deep-sea octopus on its rock, a kilometre down. Like the real Stauroteuthis, its suckers have become
// photophores, and each arm ends in a lure: the eight lights. The arms are solved every frame as curves (curvature waves run
// down them, the tips curl, an arm lies on the sand where it meets it), and drawn as tubes bent on the GPU, with two rows of
// suckers that glow toward the tip. Marine snow drifts through the light; fish come to it. Move the mouse: the nearest arm
// reaches for it. Hold: the lures brighten and the fish swarm in. Click: you startle it: it blanches, jets back and inks.
const LOOP = 20, W0 = TAU / LOOP, NA = 8, NS = 48, L = 2.4
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const patch = (mat, key, fn) => ((mat.onBeforeCompile = fn), (mat.customProgramCacheKey = () => key), mat)
const hgt = (x, z) => 0.95 * Math.exp(-(x * x + z * z) / 1.6) + 0.22 * Math.sin(0.35 * x + 0.2 * z) * Math.sin(0.27 * z - 0.1 * x) + 0.02 * Math.sin(7 * x + 2.3 * Math.sin(0.8 * z)) - 0.1
const rad = s => 0.13 + (0.012 - 0.13) * Math.pow(Math.min(1, s), 0.8)

go('glowing suckers', ({ scene, camera, renderer }) => {
  camera.near = 0.05, (camera.far = 120), (camera.fov = 40), camera.updateProjectionMatrix(), (renderer.toneMappingExposure = 1.35)
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.06)), (scene.environmentIntensity = 0.06)
  const deep = new THREE.Color(C.bg).lerp(new THREE.Color(0x03121e), 0.6); scene.background = deep, scene.fog.color = deep
  const top = new THREE.DirectionalLight(C.haze, 0.12); top.position.set(0.3, 1, 0.2), scene.add(top) // the last of the light from far above
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.15)
  const LP = Array.from({ length: NA }, () => V()), LI = new Array(NA).fill(1)
  const W = { ...U, LP: { value: LP }, LI: { value: LI }, lc: { value: lc }, flash: { value: 0 }, cloud: { value: 0.4 }, cphase: { value: 0 } }
  const lights = LP.map(() => { const l = new THREE.PointLight(lc, 1, 9, 2); scene.add(l); return l })

  // ---- skin: a shared pattern (chromatophores, pale flecks, the dark "passing clouds" that sweep over an octopus)
  const SKIN = `uniform float flash, cloud, cphase, LI[${NA}]; uniform vec3 lc;
    vec3 skinCol(vec3 q, float under, float band){
      float n1 = snoise(q * 2.2) * .5 + .5, n2 = snoise(q * 7.5 + 3.);
      vec3 c = mix(vec3(.42, .07, .05), vec3(.78, .26, .12), n1);
      c = mix(c, vec3(.13, .03, .03), smoothstep(.3, .75, n2) * .65);
      c = mix(c, vec3(.85, .55, .42), smoothstep(.55, .9, snoise(q * 15.)) * .35);
      c *= 1. - smoothstep(.6, .95, sin(band * 15. - cphase) * .5 + .5) * cloud * .6;
      c = mix(c, vec3(.82, .66, .6), under * .7);
      return mix(c, vec3(.92, .88, .84), flash * .75) * .6;
    }`
  // ---- the arms: positions + frames per segment in a float texture, written every frame; the tube reads it
  const AD = new Float32Array((NS + 1) * NA * 2 * 4), AT = new THREE.DataTexture(AD, NS + 1, NA * 2, THREE.RGBAFormat, THREE.FloatType)
  AT.needsUpdate = true, (W.AT = { value: AT })
  const ARM = `uniform sampler2D AT;
    vec3 qrot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
    vec3 apos(int i, int row){ return texelFetch(AT, ivec2(clamp(i, 0, ${NS}), row), 0).xyz; }
    void armAt(float s, float arm, out vec3 P, out vec4 Q){
      float fi = clamp(s, 0., 1.) * ${NS}.; int i = int(min(floor(fi), ${NS - 1}.)); float u = fi - float(i); int row = int(arm + .5) * 2;
      vec3 p0 = apos(i - 1, row), p1 = apos(i, row), p2 = apos(i + 1, row), p3 = apos(i + 2, row);
      if (i == 0) p0 = 2. * p1 - p2;
      if (i + 2 > ${NS}) p3 = 2. * p2 - p1;
      P = .5 * (2. * p1 + (p2 - p0) * u + (2. * p0 - 5. * p1 + 4. * p2 - p3) * u * u + (3. * p1 - p0 - 3. * p2 + p3) * u * u * u);
      vec4 q0 = texelFetch(AT, ivec2(i, row + 1), 0), q1 = texelFetch(AT, ivec2(i + 1, row + 1), 0);
      Q = normalize(mix(q0, q1 * (dot(q0, q1) < 0. ? -1. : 1.), u));
    }
    float arad(float s){ return mix(.13, .012, pow(clamp(s, 0., 1.), .8)); }`
  const skinMat = (key, vert, frag) => patch(new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.22, sheen: 0.5, sheenColor: new THREE.Color(C.haze).multiplyScalar(0.4), sheenRoughness: 0.5 }), key, s => {
    Object.assign(s.uniforms, W)
    s.vertexShader = noise + ARM + vert.head + '\n' + s.vertexShader.replace('#include <beginnormal_vertex>', vert.normal).replace('#include <begin_vertex>', vert.begin)
    s.fragmentShader = noise + SKIN + '\nvarying vec3 vSA;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + frag.color).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + frag.emit)
  })
  // the tube: (s, angle) grid, one instance per arm
  const SEG = 150, RAD = 18, ap = [], ai = []
  for (let i = 0; i <= SEG; i++) for (let j = 0; j <= RAD; j++) ap.push(i / SEG, (j / RAD) * TAU, 0)
  for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) { const a = i * (RAD + 1) + j, b = a + RAD + 1; ai.push(a, b, a + 1, b, b + 1, a + 1) }
  const armG = new THREE.InstancedBufferGeometry(); armG.setIndex(ai), armG.setAttribute('position', new THREE.Float32BufferAttribute(ap, 3)), armG.setAttribute('normal', new THREE.Float32BufferAttribute(ap.map(() => 0), 3))
  armG.setAttribute('arm', new THREE.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3, 4, 5, 6, 7]), 1)), (armG.instanceCount = NA)
  const arms = new THREE.Mesh(armG, skinMat('arm', {
    head: 'attribute float arm; varying vec3 vSA;',
    normal: `vec3 aP; vec4 aQ; armAt(position.x, arm, aP, aQ); vec3 aN = qrot(aQ, vec3(1., 0., 0.)), aB = qrot(aQ, vec3(0., 0., 1.));
      vec3 nrm = cos(position.y) * aN + sin(position.y) * aB; vec3 objectNormal = nrm; vSA = vec3(position.x, position.y, arm);`,
    begin: `float wr = 1. + .05 * smoothstep(.6, 1., cos(position.y)) * sin(position.x * 240.);  // the sucker side is ridged
      vec3 transformed = aP + nrm * arad(position.x) * wr;`,
  }, {
    color: `float under = smoothstep(.1, .8, cos(vSA.y)); diffuseColor.rgb = skinCol(vec3(vSA.x * 9., cos(vSA.y) * .5 + vSA.z * 3., sin(vSA.y) * .5), under, vSA.x * 2. + vSA.z * .7);`,
    emit: `{ float under = smoothstep(.1, .8, cos(vSA.y)); int k = int(vSA.z + .5);
      totalEmissiveRadiance += lc * LI[k] * (smoothstep(.955, 1., vSA.x) * 5. + exp(-(1. - vSA.x) * 12.) * .3 * under); }`,
  }))
  arms.frustumCulled = false, scene.add(arms)
  // suckers: two alternating rows on the underside, cups that glow more toward the tip
  const NSU = 64, su = new Float32Array(NA * NSU * 3)
  for (let k = 0; k < NA; k++) for (let j = 0; j < NSU; j++) su.set([0.05 + (0.91 * j) / NSU, j % 2 ? 1 : -1, k], (k * NSU + j) * 3)
  const cupG = new THREE.LatheGeometry([[0, 0.12], [0.45, 0.2], [0.7, 0.42], [0.95, 0.45], [1, 0.3], [0.85, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 12)
  const suG = new THREE.InstancedBufferGeometry().copy(cupG); suG.setAttribute('su', new THREE.InstancedBufferAttribute(su, 3)), (suG.instanceCount = NA * NSU)
  const sucker = new THREE.Mesh(suG, skinMat('sucker', {
    head: 'attribute vec3 su; varying vec3 vSA;',
    normal: `vec3 aP; vec4 aQ; armAt(su.x, su.z, aP, aQ); vec3 aT = qrot(aQ, vec3(0., 1., 0.)), aN = qrot(aQ, vec3(1., 0., 0.)), aB = qrot(aQ, vec3(0., 0., 1.));
      float an = su.y * .36; vec3 yA = cos(an) * aN + sin(an) * aB, zA = normalize(cross(aT, yA)); mat3 bas = mat3(aT, yA, zA);
      vec3 objectNormal = bas * normal; vSA = vec3(su.x, an, su.z);`,
    begin: 'vec3 transformed = aP + yA * arad(su.x) * .84 + bas * (position * arad(su.x) * .5);',
  }, {
    color: 'diffuseColor.rgb = mix(vec3(.75, .6, .55), vec3(.95, .9, .85), flash) * .45;',
    emit: 'totalEmissiveRadiance += lc * LI[int(vSA.z + .5)] * exp(-(1. - vSA.x) * 7.) * 1.4;',
  }))
  sucker.material.side = THREE.DoubleSide, (sucker.frustumCulled = false), scene.add(sucker)

  // ---- the mantle (a bag that sweeps back, papillae, breathing), the eyes with their bar pupils
  const O0 = V(0, 1.42, 0), O = O0.clone(), body = new THREE.Group(); scene.add(body)
  W.breath = { value: 0 }
  const MSH = `uniform float breath;
    vec3 mshape(vec3 u){
      vec3 p = u * vec3(.5, .52, .5);
      p.z -= .42 * pow(max(u.y + .1, 0.), 2.); p.y += .1 * max(u.y, 0.); p.xz *= 1. + .12 * max(u.y, 0.);
      p *= 1. + breath * (.6 + .4 * u.y);
      p += u * (.025 * snoise(u * 2.4 + 7.) + .008 * smoothstep(.6, .95, snoise(u * 11.)));
      vec3 e1 = u - vec3(.62, -.35, .7), e2 = u - vec3(-.62, -.35, .7);
      return p + u * .07 * (exp(-dot(e1, e1) * 18.) + exp(-dot(e2, e2) * 18.));
    }`
  const mantle = new THREE.Mesh(new THREE.SphereGeometry(1, 120, 80), skinMat('mantle', {
    head: MSH + '\nvarying vec3 vSA;',
    normal: `vec3 u0 = normalize(position), t1 = normalize(cross(u0, abs(u0.y) > .9 ? vec3(1., 0., 0.) : vec3(0., 1., 0.))), t2 = cross(u0, t1);
      vec3 m0 = mshape(u0), m1 = mshape(normalize(u0 + t1 * .01)), m2 = mshape(normalize(u0 + t2 * .01));
      vec3 objectNormal = normalize(cross(m1 - m0, m2 - m0)); if (dot(objectNormal, u0) < 0.) objectNormal = -objectNormal; vSA = u0;`,
    begin: 'vec3 transformed = m0;',
  }, {
    color: 'diffuseColor.rgb = skinCol(vSA * 2.5 + 9., smoothstep(-.3, -.9, vSA.y) * .5, -vSA.y * 1.5 + 3.);',
    emit: '',
  }))
  mantle.position.y = 0.3, (mantle.rotation.x = -0.25), body.add(mantle)
  const eyeM = patch(new THREE.MeshPhysicalMaterial({ roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.04 }), 'eye', s => {
    s.vertexShader = 'varying vec3 vL;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = normalize(position);')
    s.fragmentShader = 'varying vec3 vL;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 c = vec3(.2, .08, .06);
      if (vL.z > .45) { c = mix(vec3(.5, .34, .1), vec3(.85, .65, .25), .5 + .5 * sin(atan(vL.y, vL.x) * 24.)) * .75; if (abs(vL.y) < .08 && abs(vL.x) < .55) c = vec3(.005); }
      diffuseColor.rgb = c;`)
  })
  ;[1, -1].forEach(sx => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 32, 24), eyeM); e.position.set(0.334 * sx, -0.196, 0.378)
    e.quaternion.setFromUnitVectors(V(0, 0, 1), V(0.62 * sx, -0.35, 0.7).normalize()), mantle.add(e)
  })
  const siphon = new THREE.Object3D(); siphon.position.set(-0.36, 0.02, 0.18), body.add(siphon)

  // ---- the sea floor: the rock mound it lives on, sand ripples, rocks, sea whips, sponges, brittle stars
  const gG = new THREE.PlaneGeometry(44, 44, 330, 330).rotateX(-Math.PI / 2), gp = gG.attributes.position
  for (let i = 0; i < gp.count; i++) gp.setY(i, hgt(gp.getX(i), gp.getZ(i)))
  gG.computeVertexNormals()
  scene.add(new THREE.Mesh(gG, patch(new THREE.MeshStandardMaterial({ color: new THREE.Color(0x9a8f7a).multiplyScalar(0.3), roughness: 0.95 }), 'sand', s => {
    s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'varying vec3 vW;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float rk = smoothstep(.35, .9, vW.y + snoise(vW * 1.7) * .3);   // the mound is rock, not sand
      diffuseColor.rgb *= (.7 + .45 * snoise(vW * 5.)) * (1. + .5 * step(.82, snoise(vW * 23.)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07, .065, .07) * (.8 + .4 * snoise(vW * 3.)), rk);`)
  })))
  const rockG = seed => {
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, 4).deleteAttribute('normal').deleteAttribute('uv')), p = g.attributes.position, v = V()
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = v.clone().normalize(); v.multiplyScalar(1 + 0.22 * Math.sin(n.x * 3 + seed) * Math.sin(n.y * 4 + seed * 2) + 0.12 * Math.sin(n.z * 7 + seed * 3) + 0.04 * Math.sin(n.x * 17 + n.z * 13 + seed) + 0.1 * Math.max(0, Math.sin(n.y * 9 + n.x * 5))), (v.y *= 0.65), p.setXYZ(i, v.x, v.y, v.z) }
    return g.computeVertexNormals(), g
  }
  const rockM = new THREE.MeshStandardMaterial({ color: new THREE.Color(0x3a3a40).multiplyScalar(0.4), roughness: 0.85 }), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), e3 = new THREE.Euler()
  for (let r = 0; r < 3; r++) {
    const im = new THREE.InstancedMesh(rockG(r * 2.1 + 1), rockM, 26)
    for (let i = 0; i < 26; i++) {
      const near = i < 9, a = R(TAU), d = near ? R(0.7, 1.5) : R(1.8, 14), x = Math.cos(a) * d, z = Math.sin(a) * d - (near ? 0 : 2), sc = near ? R(0.25, 0.55) : R(0.1, 0.6)
      im.setMatrixAt(i, m4.compose(V(x, hgt(x, z) - sc * 0.25, z), qq.setFromEuler(e3.set(R(-0.3, 0.3), R(TAU), R(-0.3, 0.3))), V(sc * R(0.8, 1.4), sc, sc * R(0.8, 1.3))))
    }
    scene.add(im)
  }
  const wave = (key, body) => patch(new THREE.MeshStandardMaterial({ roughness: 0.7 }), key, s => {
    s.uniforms.phase = U.phase
    s.vertexShader = 'uniform float phase;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + body)
  })
  const place = (n, r0, r1, f) => { const out = []; for (let i = 0; i < n; i++) { const a = R(TAU), d = R(r0, r1), x = Math.cos(a) * d, z = Math.sin(a) * d - 1.5; out.push(f(x, hgt(x, z), z, i)) } return out }
  const whipM = wave('whip', `{ vec3 b = instanceMatrix[3].xyz; float k = position.y * position.y, a = phase * 6.2831853, hh = length(instanceMatrix[1].xyz);
    transformed.x += k * (.12 * sin(a * 2. + b.x * 1.3 + b.z) + .05 * sin(a * 5. + b.z * 2.)) / hh; transformed.z += k * .08 * sin(a * 3. + b.z * 1.7) / hh; }`)
  whipM.color.set(0xb0402a).multiplyScalar(0.5)
  const whips = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.006, 0.016, 1, 5, 14).translate(0, 0.5, 0), whipM, 120)
  place(120, 1.4, 12, (x, y, z, i) => whips.setMatrixAt(i, m4.compose(V(x, y - 0.02, z), qq.setFromEuler(e3.set(R(-0.15, 0.15), 0, R(-0.15, 0.15))), V(1, R(0.5, 1.7), 1)))), scene.add(whips)
  const spongeG = new THREE.LatheGeometry([[0.001, 0], [0.06, 0], [0.07, 0.12], [0.085, 0.32], [0.095, 0.46], [0.08, 0.48], [0.07, 0.44], [0.06, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 14)
  const sponges = new THREE.InstancedMesh(spongeG, new THREE.MeshStandardMaterial({ color: new THREE.Color(0xc8b080).multiplyScalar(0.35), roughness: 1, side: THREE.DoubleSide }), 60)
  place(60, 0.9, 8, (x, y, z, i) => sponges.setMatrixAt(i, m4.compose(V(x, y - 0.03, z), qq.setFromEuler(e3.set(R(-0.25, 0.25), R(TAU), R(-0.25, 0.25))), V(1, 1, 1).multiplyScalar(R(0.5, 1.4))))), scene.add(sponges)
  const star = mergeGeometries([new THREE.CircleGeometry(0.03, 10), ...Array.from({ length: 5 }, (_, j) => new THREE.PlaneGeometry(0.18, 0.012).translate(0.11, 0, 0).rotateZ((j / 5) * TAU))]).rotateX(-Math.PI / 2)
  const starM = wave('star', `{ float a = phase * 6.2831853, an = atan(position.z, position.x), r = length(position.xz); transformed.y += .015 * r * r * 40. * sin(an * 5. + a * 4. + instanceMatrix[3].x * 3.); }`)
  starM.color.set(0xd09070).multiplyScalar(0.3), (starM.side = THREE.DoubleSide)
  const stars = new THREE.InstancedMesh(star, starM, 140)
  place(140, 1.2, 9, (x, y, z, i) => stars.setMatrixAt(i, m4.compose(V(x, y + 0.012, z), qq.setFromEuler(e3.set(0, R(TAU), 0)), V(1, 1, 1).multiplyScalar(R(0.6, 1.3))))), scene.add(stars)

  // ---- fish: three small schools wheeling round the rock; holding the lights brings them in
  const fishG = mergeGeometries([new THREE.SphereGeometry(1, 10, 6).scale(0.007, 0.016, 0.042), new THREE.PlaneGeometry(0.026, 0.024).rotateY(Math.PI / 2).translate(0, 0, -0.05)])
  const fishM = patch(new THREE.MeshStandardMaterial({ color: 0xb8c0c8, metalness: 0.75, roughness: 0.3, side: THREE.DoubleSide }), 'fish', s => {
    s.uniforms.phase = U.phase
    s.vertexShader = 'uniform float phase;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(phase * 6.2831853 * 90. + float(gl_InstanceID) * 1.7 + position.z * 50.) * .015 * smoothstep(.01, -.06, position.z);')
  })
  const NF = 70, fish = new THREE.InstancedMesh(fishG, fishM, NF * 3), fishD = Array.from({ length: NF * 3 }, (_, i) => ({ r: R(0.12, 0.45), ph: R(TAU), n: [2, 3, 4][i % 3] * (i % 2 ? 1 : -1), h: R(-0.2, 0.2) }))
  fish.frustumCulled = false, scene.add(fish)
  const school = (j, lt, glow, o) => {
    const ph = lt * W0, m = [1, -1, 2][j], a = ph * m + j * 2.1
    o.set(Math.cos(a) * (3.4 + j * 0.7), 1.5 + j * 0.5 + 0.4 * Math.sin(ph * 2 * m + j), Math.sin(a) * (2.6 + j * 0.5) - 2.2)
    return o.lerp(LP[(j * 3 + 1) % NA], glow * 0.55)
  }
  const fishAt = (i, lt, glow, o) => { const F = fishD[i], ph = lt * W0 * F.n + F.ph; school((i / NF) | 0, lt, glow, o); return o.add(V(Math.cos(ph) * F.r, Math.sin(ph * 2) * F.r * 0.3 + F.h, Math.sin(ph) * F.r)) }

  // ---- ink: a cloud blown from the siphon, spreading and settling, gone well before the loop closes
  const NI = 5000, ink = new THREE.BufferGeometry(), idir = new Float32Array(NI * 3), isp = new Float32Array(NI * 4)
  for (let i = 0; i < NI; i++) { const d = V(R(-1, 1), R(-0.6, 1), R(-1, 1)).normalize(); idir.set([d.x, d.y, d.z], i * 3), isp.set([R(0.05, 0.9) * R(0.4, 1), R(0.4, 1.3), R(), R(0, 0.35)], i * 4) }
  ink.setAttribute('position', new THREE.BufferAttribute(idir, 3)), ink.setAttribute('sp', new THREE.BufferAttribute(isp, 4))
  const IU = { age: { value: -1 }, S0: { value: V() }, jd: { value: V() }, res: U.res }
  const inkP = new THREE.Points(ink, new THREE.ShaderMaterial({
    uniforms: IU, transparent: true, depthWrite: false,
    vertexShader: `uniform float age; uniform vec3 S0, jd; uniform vec2 res; attribute vec4 sp; varying float vA;
      void main(){
        float ag = max(age - sp.w, 0.);
        vec3 p = S0 + position * sp.x * (1. - exp(-ag * 1.6)) - jd * .5 * (1. - exp(-ag * 2.)) + vec3(.18 * sin(ag * .9 + sp.z * 6.), .07 * ag, .18 * cos(ag * .7 + sp.z * 4.)) * min(ag, 3.) * .3;
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        gl_PointSize = min((.03 + .12 * min(ag, 4.)) * sp.y * res.y / max(-mv.z, .2), res.y * .06);
        vA = age < 0. ? 0. : smoothstep(0., .12, ag) * (1. - smoothstep(2., 6.2, ag)) * .16 * (.25 + .75 * fract(sp.z * 7.31));
      }`,
    fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(.008, .01, .018), vA * smoothstep(.5, .1, r)); }',
  }))
  inkP.frustumCulled = false, (inkP.renderOrder = 3), scene.add(inkP)

  // ---- marine snow (each flake falls a metre over the loop, fading in at the top and out at the bottom) and the lures' halos
  const NSN = 24000, sn = new Float32Array(NSN * 3), sd = new Float32Array(NSN * 4)
  for (let i = 0; i < NSN; i++) sn.set([R(-9, 9), R(-0.2, 6), R(-10, 6)], i * 3), sd.set([R(0.4, 1.6), R(), R(), R()], i * 4)
  const snowG = new THREE.BufferGeometry(); snowG.setAttribute('position', new THREE.BufferAttribute(sn, 3)), snowG.setAttribute('sd', new THREE.BufferAttribute(sd, 4))
  const snow = new THREE.Points(snowG, new THREE.ShaderMaterial({
    uniforms: W, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float phase, LI[${NA}]; uniform vec3 LP[${NA}], lc, haze; uniform vec2 res; attribute vec4 sd; varying vec3 vC;
      void main(){
        float a = phase * 6.2831853, fz = fract(phase + sd.y); vec3 p = position;
        p.y -= fz; p.x += .25 * sin(a + sd.z * 6.28); p.z += .2 * cos(a + sd.w * 6.28);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        vec3 c = haze * .03; for (int i = 0; i < ${NA}; i++) { vec3 d = LP[i] - p; c += lc * LI[i] * .12 / (.05 + dot(d, d)); }
        float dist = -mv.z; gl_PointSize = clamp(sd.x * res.y * .006 / dist, 1., 18.);
        vC = c * sin(3.1416 * fz) * exp(-dist * .1) * sd.x * .5;
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vC * smoothstep(.5, .0, r), 1.); }',
  }))
  snow.frustumCulled = false, scene.add(snow)
  const cv = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g2 = cv.getContext('2d'), gr = g2.createRadialGradient(64, 64, 0, 64, 64, 64)
  gr.addColorStop(0, 'rgba(255,255,255,1)'), gr.addColorStop(0.15, 'rgba(255,255,255,.35)'), gr.addColorStop(0.5, 'rgba(255,255,255,.06)'), gr.addColorStop(1, 'rgba(255,255,255,0)'), (g2.fillStyle = gr), g2.fillRect(0, 0, 128, 128)
  const haloT = new THREE.CanvasTexture(cv)
  const halos = LP.map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloT, color: lc, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); scene.add(s); return s })

  // ---- the arms, solved: start on the skirt, then step along integrating curvature (down/up), sideways bend and twist
  const q = new THREE.Quaternion(), qr = new THREE.Quaternion(), T = V(), N = V(), B = V(), p = V(), ax = V(), dv = V()
  const frame = () => (N.set(1, 0, 0).applyQuaternion(q), T.set(0, 1, 0).applyQuaternion(q), B.set(0, 0, 1).applyQuaternion(q))
  const rot = (axis, ang) => { if (Math.abs(ang) > 1e-7) qr.setFromAxisAngle(axis, ang), q.premultiply(qr), frame() }
  const steer = (dir, rate) => { ax.crossVectors(T, dir); const sn = ax.length(); if (sn > 1e-6) rot(ax.multiplyScalar(1 / sn), Math.atan2(sn, T.dot(dir)) * rate) }
  const S = { X: V(0, 1.6, 2), reach: 0, kR: 1, flee: 0, trail: V(0, -0.4, 1).normalize() }
  const tipT = Array.from({ length: NA }, () => V())
  const solveArm = (k, lt) => {
    const a = (k / NA) * TAU + TAU / 16, ph = lt * W0, ds = L / NS
    p.set(O.x + Math.cos(a) * 0.26, O.y - 0.25, O.z + Math.sin(a) * 0.26)
    T.set(Math.cos(a), -0.5, Math.sin(a)).normalize(), B.set(-Math.sin(a), 0, Math.cos(a)), N.crossVectors(T, B), q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(N, T, B))
    const rch = k === S.kR ? S.reach : 0, lift = sm(0.25, 1, 0.5 + 0.5 * Math.sin(ph * 2 + k * 2.3)) * 0.85, free = (1 - rch) * (1 - S.flee * 0.55)
    for (let i = 0; i <= NS; i++) {
      const s = i / NS, o = (k * 2 * (NS + 1) + i) * 4, o2 = ((k * 2 + 1) * (NS + 1) + i) * 4
      AD[o] = p.x, (AD[o + 1] = p.y), (AD[o + 2] = p.z), (AD[o2] = q.x), (AD[o2 + 1] = q.y), (AD[o2 + 2] = q.z), (AD[o2 + 3] = q.w)
      if (i === NS) break
      const kap = ((-0.9 + lift * 1.6) * (1 - sm(0, 0.3, s)) + 1.3 * Math.sin(TAU * 1.3 * s - ph * 3 + k * 1.9) * (0.25 + 0.9 * s) + 7 * Math.pow(sm(0.55, 1, s), 1.5) * (0.6 + 0.4 * Math.sin(ph * 2 + k * 1.3))) * free
      rot(B, kap * ds), rot(N, 0.9 * Math.sin(TAU * 0.8 * s - ph * 2 + 1.7 * k) * (0.2 + s) * free * ds), rot(T, 0.4 * Math.sin(ph + k) * free * ds)
      if (rch > 0.001) steer(dv.subVectors(S.X, p).normalize(), 0.28 * rch)
      if (S.flee > 0.001) steer(S.trail, 0.12 * S.flee * sm(0.1, 0.5, s))
      p.addScaledVector(T, ds)
      const g = hgt(p.x, p.z) + rad(s + 1 / NS) * 0.85
      if (p.y < g) { p.y = g; if (T.y < 0) steer(dv.set(T.x, 0, T.z).normalize(), 0.7) } // an arm meeting the sand lies along it
    }
    tipT[k].copy(T)
    return p
  }

  // ---- input: move (reach), hold (brighten), click (startle)
  let holding = false, downAt = 0, moveAt = -99, startT = -99, glowA = 0, last = 0
  addEventListener('pointermove', () => (moveAt = performance.now()))
  addEventListener('pointerdown', () => ((holding = true), (downAt = performance.now())))
  addEventListener('pointerup', () => { holding = false; if (performance.now() - downAt < 250 && U.time.value - startT > 5) startT = U.time.value })
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), Xl = V(), cd = V(), sp = V(), jd = V(0, 0.45, -1).normalize()
  return (t, ph) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    const lt = REC ? ph * LOOP : t, a = ph * TAU
    // the camera: a slow drift round the rock
    const ca = 0.35 * Math.sin(a) + (pointer.active && !REC ? pointer.x * 0.12 : 0), cr = 5.4 * Math.max(1, 0.85 / camera.aspect)
    camera.position.set(Math.sin(ca) * cr, 1.75 + 0.3 * Math.sin(a * 2), Math.cos(ca) * cr + 0.3), camera.lookAt(0, 1.05, 0), camera.updateMatrixWorld()
    // startle: blanch, jet back, ink
    const ag = REC ? lt - 13 : t - startT
    S.flee = ag > 0 ? sm(0, 0.25, ag) * (1 - sm(1.2, 4.5, ag)) : 0
    W.flash.value = ag > 0 ? sm(0, 0.08, ag) * Math.exp(-ag * 1.3) : 0
    W.cloud.value = 0.35 + 0.65 * (ag > 0 ? Math.exp(-ag * 0.4) : 0)
    W.cphase.value = a * 6 + (ag > 0 ? Math.min(ag, 6) * 6 : 0)
    O.copy(O0).addScaledVector(jd, 0.6 * S.flee), (O.y += 0.04 * Math.sin(a * 4))
    body.position.copy(O), (body.rotation.x = -0.4 * S.flee), (W.breath.value = 0.045 * Math.sin(a * 6) + 0.12 * S.flee)
    if (ag > 0 && ag < 7) { if (IU.age.value < 0 || IU.age.value > ag) siphon.getWorldPosition(IU.S0.value); IU.jd.value.copy(jd), (IU.age.value = ag) } else IU.age.value = -1
    // reach
    let want = 0
    if (REC) { want = sm(1.5, 3, lt) * (1 - sm(6.5, 8, lt)), S.kR = 1, S.X.set(1.1 + 0.6 * Math.sin(lt * 0.9), O0.y - 0.1 + 0.3 * Math.cos(lt * 1.3), 1.5) }
    else if (pointer.active && performance.now() - moveAt < 2500) {
      ray.setFromCamera(pointer, camera), camera.getWorldDirection(cd), plane.setFromNormalAndCoplanarPoint(cd.negate(), V(0, 1.2, 1.2))
      if (ray.ray.intersectPlane(plane, Xl)) {
        want = 1, Xl.sub(O).clampLength(0, 2.2).add(O), S.X.lerp(Xl, 0.2)
        if (S.reach < 0.15) { const an = Math.atan2(S.X.z - O.z, S.X.x - O.x) - TAU / 16; S.kR = ((Math.round(an / (TAU / NA)) % NA) + NA) % NA }
      }
    }
    S.reach = REC ? want : S.reach + (want - S.reach) * Math.min(1, dt * 2.5)
    glowA = REC ? sm(8, 9, lt) * (1 - sm(11, 12.5, lt)) : glowA + ((holding && performance.now() - downAt > 250 ? 1 : 0) - glowA) * Math.min(1, dt * 2)
    // arms, lures, lights
    const dim = ag > 0 ? sm(0, 0.3, ag) * (1 - sm(2, 5, ag)) : 0
    for (let k = 0; k < NA; k++) {
      LP[k].copy(solveArm(k, lt)).addScaledVector(tipT[k], 0.03)
      LI[k] = (0.75 + 0.9 * glowA) * (1 - 0.7 * dim) * (0.88 + 0.12 * Math.sin(a * 7 + k * 1.9)) * (k === S.kR ? 1 + 0.4 * S.reach : 1)
      lights[k].position.copy(LP[k]), (lights[k].intensity = 1.5 * LI[k])
      halos[k].position.copy(LP[k]), halos[k].scale.setScalar(0.6 * LI[k]), (halos[k].material.opacity = 0.4)
    }
    AT.needsUpdate = true
    // fish
    for (let i = 0; i < fish.count; i++) {
      fishAt(i, lt, glowA, sp), fishAt(i, lt + 0.05, glowA, cd)
      m4.lookAt(cd, sp, V(0, 1, 0)), m4.setPosition(sp), fish.setMatrixAt(i, m4)
    }
    fish.instanceMatrix.needsUpdate = true
  }
}, { loop: LOOP, eye: [0, 1.7, 5.5], fog: 0.1, bloom: 0.9, drift: 0, parallax: 0, poster: 0.45 })
