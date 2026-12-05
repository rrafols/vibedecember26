import { go, THREE, C, U, R, TAU, noise, pointer, raymarch } from '../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// under the ice: the view from beneath a frozen lake. Five holes (one per light, on the 5th) have been cut in the ice, a lantern hung over each on a
// tripod. The ice is opaque (it casts the lanterns' shadows), so their light enters the water only through the holes: five
// shafts reaching down through the murk, rippled by the water stirring in each hole (caustics, in the shafts and on the
// bed). Cracks and frozen bubbles glow faintly in the ice near the holes. A shoal of 400 perch (flocking: separation,
// alignment, cohesion, drawn toward the light) flashes silver as it crosses a shaft; weeds sway, bubbles rise, motes drift.
// The fish flee the mouse.
const LOOP = 16, BED = -5.5, NF = 400
const HOLES = [[-1.7, 0.5, 0.48], [1.0, -1.3, 0.4], [2.1, 1.5, 0.52], [-0.5, -2.9, 0.44], [0.2, 2.0, 0.42]]
const f = x => x.toFixed(4), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const ragged = (k, a) => 1 + 0.14 * Math.sin(3 * a + k * 1.7) + 0.08 * Math.sin(7 * a + k * 3.1) + 0.04 * Math.sin(13 * a + k)
const HOLE = `
  float holeAt(vec2 xz, int k){
    vec4 h = holes[k]; vec2 d = xz - h.xy; float a = atan(d.y, d.x), kk = float(k);
    float r = h.z * (1. + .14 * sin(3. * a + kk * 1.7) + .08 * sin(7. * a + kk * 3.1) + .04 * sin(13. * a + kk));
    return smoothstep(r, r - .04, length(d));
  }
  float anyHole(vec2 xz){ float m = 0.; for (int k = 0; k < 5; k++) m = max(m, holeAt(xz, k)); return m; }
  float caust(vec2 q, float phase){                                  // the hole's rippled surface, focusing light
    float a = phase * 6.2831853; vec3 c = vec3(cos(a), sin(a), 0.) * .7;
    return pow(1. - abs(snoise(vec3(q * 2.6, 0.) + c)), 7.) + .6 * pow(1. - abs(snoise(vec3(q * 5.1 + 7., 3.) - c * 1.4)), 9.);
  }`

go('under the ice', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.05)), (scene.environmentIntensity = 0.02)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3), haze = new THREE.Color(C.haze)
  const murk = new THREE.Color(C.bg).lerp(haze, 0.06).multiplyScalar(1.4)
  scene.background = murk, (scene.fog.color = murk), (scene.fog.density = 0.11)
  const holes = HOLES.map(([x, z, r]) => new THREE.Vector4(x, z, r, 0)), LP = HOLES.map(() => V())
  const HU = { holes: { value: holes }, LP: { value: LP }, lc: { value: lc } }

  // the ice: a slab with five ragged holes (invisible, but it casts the shadows), and its underside, bumpy and glowing
  const slabShape = new THREE.Shape(); slabShape.moveTo(-15, -15), slabShape.lineTo(15, -15), slabShape.lineTo(15, 15), slabShape.lineTo(-15, 15), slabShape.closePath()
  HOLES.forEach(([x, z, r], k) => { const h = new THREE.Path(); for (let i = 0; i <= 64; i++) { const a = (i / 64) * TAU, rr = r * ragged(k, a); h[i ? 'lineTo' : 'moveTo'](x + Math.cos(-a) * rr, -z + Math.sin(-a) * rr) } slabShape.holes.push(h) })
  const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(slabShape, { depth: 0.35, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
  slab.castShadow = true, scene.add(slab)
  const under = new THREE.Mesh(new THREE.PlaneGeometry(30, 30, 300, 300).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...U, ...HU, murk: { value: murk } },
    vertexShader: noise + `varying vec3 vW; void main(){ vec3 p = position; p.y -= .06 * (snoise(vec3(p.xz * .6, 1.)) * .5 + .5) + .03 * snoise(vec3(p.xz * 2.2, 4.));
      vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: noise + `uniform vec4 holes[5]; uniform vec3 LP[5], lc, haze, murk; uniform float phase; varying vec3 vW;` + HOLE + `
      vec2 h2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
      vec2 cells(vec2 p){ vec2 i = floor(p), fr = fract(p); float f1 = 9., f2 = 9.;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), d = g + h2(i + g) - fr; float l = dot(d, d); if (l < f1) { f2 = f1; f1 = l; } else if (l < f2) f2 = l; }
        return vec2(sqrt(f1), sqrt(f2) - sqrt(f1)); }
      void main(){
        if (anyHole(vW.xz) > .5) discard;
        float near = 0.; for (int k = 0; k < 5; k++) near += exp(-max(distance(vW.xz, holes[k].xy) - holes[k].z, 0.) * 2.2);
        vec2 cr = cells(vW.xz * .7 + snoise(vec3(vW.xz * .5, 6.)) * .4), bb = cells(vW.xz * 9. + 3.);
        float crack = smoothstep(.025, 0., cr.y) * smoothstep(.1, .5, snoise(vec3(vW.xz * .35, 9.))), bubble = smoothstep(.12, .04, bb.x) * step(.82, h2(floor(vW.xz * 9. + 3.)).x);
        vec3 c = murk * .6 + haze * .025 + lc * near * (.06 + crack * .35 + bubble * .6) + haze * crack * .02;
        float fog = exp(-length(vW - cameraPosition) * .08);
        gl_FragColor = vec4(mix(murk, c, fog), 1.);
      }`,
  }))
  under.frustumCulled = false, scene.add(under)

  // over each hole: a tripod of poles and a lantern hanging from it, its light; the water in the hole, rippling
  const pole = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.8 }), lanternGlow = new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(2) })
  const lights = HOLES.map(([x, z, r], k) => {
    const g = new THREE.Group(); g.position.set(x, 0.35, z), scene.add(g)
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + k, base = V(Math.cos(a) * (r + 0.35), 0, Math.sin(a) * (r + 0.35)), top = V(0, 1.3, 0), m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, base.distanceTo(top), 6), pole); m.position.copy(base).add(top).multiplyScalar(0.5), m.quaternion.setFromUnitVectors(V(0, 1, 0), top.clone().sub(base).normalize()), g.add(m) }
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.14), lanternGlow); lamp.position.y = 0.75, g.add(lamp)
    const light = new THREE.PointLight(lc, 7, 0, 1.25); light.position.y = 0.72, (light.castShadow = true), light.shadow.mapSize.set(1024, 1024), (light.shadow.bias = -0.002), (light.shadow.camera.near = 0.1), (light.shadow.camera.far = 30), g.add(light)
    const pool = new THREE.Mesh(new THREE.CircleGeometry(r * 1.3, 48).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { ...U, lc: { value: lc }, k: { value: k } }, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: noise + `uniform vec3 lc, haze; uniform float phase, k; varying vec2 vP;
        void main(){ float a = phase * 6.2831853, n = snoise(vec3(vP * 9., k) + vec3(cos(a), sin(a), 0.) * .6);
          gl_FragColor = vec4(haze * .12 + lc * (.5 + .5 * n) * .8 * exp(-length(vP) * 2.), 1.); }`,
    }))
    pool.position.y = -0.07, g.add(pool)
    return light
  })

  // the bed: silt in ripples, lit through the holes (the shadows do that), with the caustics laid over it
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x4a4436, roughness: 0.95 })
  bedMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, HU, { phase: U.phase })
    s.vertexShader = noise + 'varying vec3 vBp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += .45 * snoise(vec3(position.xz * .12, 1.)) + .04 * sin(position.x * 4. + snoise(vec3(position.xz * .5, 2.)) * 3.);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBp = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'uniform vec4 holes[5]; uniform vec3 LP[5], lc; uniform float phase; varying vec3 vBp;\n' + HOLE + '\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      for (int k = 0; k < 5; k++) { vec3 v = LP[k] - vBp; vec2 q = vBp.xz + v.xz * (-vBp.y / v.y); float m = holeAt(q, k); totalEmissiveRadiance += diffuseColor.rgb * lc * m * caust(q, phase) * .5 / (1. + dot(v, v) * .05); }`)
  }
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(40, 40, 220, 220).rotateX(-Math.PI / 2), bedMat)
  bed.position.y = BED, (bed.receiveShadow = true), scene.add(bed)
  const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x35302a, roughness: 0.85, flatShading: true }), 50), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion()
  for (let i = 0; i < 50; i++) { const s = R(0.1, 0.5); rocks.setMatrixAt(i, m4.compose(V(R(-9, 9), BED - 0.1, R(-9, 5)), q4.setFromEuler(new THREE.Euler(R(TAU), R(TAU), R(TAU))), V(s, s * 0.6, s * R(0.8, 1.3)))) }
  rocks.castShadow = rocks.receiveShadow = true, scene.add(rocks)
  // weeds: tall ribbons in clumps, swaying in the slow current
  const weedM = new THREE.MeshStandardMaterial({ color: 0x2a3a22, roughness: 0.7, side: THREE.DoubleSide })
  weedM.onBeforeCompile = s => {
    s.uniforms.phase = U.phase
    s.vertexShader = 'uniform float phase;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float hh = position.y, ip = instanceMatrix[3].x * 1.3 + instanceMatrix[3].z, a = phase * 6.2831853;
      transformed.x += hh * hh * (.12 * sin(a * 2. + ip + hh * 2.) + .05 * sin(a * 5. + ip * 2.)); transformed.z += hh * hh * .08 * sin(a * 3. + ip * .7 + hh);`)
  }
  const NW = 1400, weeds = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.06, 1, 1, 8).translate(0, 0.5, 0), weedM, NW)
  for (let i = 0; i < NW; i++) { const c = Math.floor(R(30)), cx = Math.sin(c * 7.1) * 7, cz = Math.cos(c * 3.3) * 6 - 2, h = R(0.6, 2.2); weeds.setMatrixAt(i, m4.compose(V(cx + R(-0.6, 0.6), BED - 0.05, cz + R(-0.6, 0.6)), q4.setFromAxisAngle(V(0, 1, 0), R(TAU)), V(1, h, 1))) }
  weeds.castShadow = weeds.receiveShadow = true, scene.add(weeds)

  // the shafts: light in the murk, wherever the line to a lantern passes through its hole
  const shafts = raymarch(noise + `uniform vec4 holes[5]; uniform vec3 LP[5], lc; uniform float phase; varying vec3 vRay;` + HOLE + `
    void main(){
      vec3 rd = normalize(vRay), ro = cameraPosition, acc = vec3(0.);
      float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453), a = phase * 6.2831853;
      for (int i = 0; i < 72; i++) {
        float s = (float(i) + j) / 72., t = .3 + 24. * s * s, dt = 48. * s / 72.;
        vec3 p = ro + rd * t;
        if (p.y > 0. || p.y < ${f(BED)}) break;
        float dens = .55 + .45 * snoise(p * .7 + vec3(cos(a), sin(a), 0.) * .5);
        for (int k = 0; k < 5; k++) {
          vec3 v = LP[k] - p; vec2 q = p.xz + v.xz * (-p.y / v.y); float m = holeAt(q, k);
          if (m > 0.) acc += lc * m * dens * (.35 + caust(q, phase) * 1.3) * exp(-length(v) * .16) / (1. + dot(v, v) * .02) * dt;
        }
      }
      gl_FragColor = vec4(acc * .09, 1.);
    }`, { ...U, ...HU })
  shafts.material.blending = THREE.AdditiveBlending, (shafts.renderOrder = 5), scene.add(shafts)

  // motes in the water, bright only inside the shafts; bubbles rising from the bed
  const NM = 30000, mp = new Float32Array(NM * 4)
  for (let i = 0; i < NM; i++) mp.set([R(-9, 9), R(BED, 0), R(-9, 5), R()], i * 4)
  const motes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NM * 3), 3)).setAttribute('m', new THREE.BufferAttribute(mp, 4)), new THREE.ShaderMaterial({
    uniforms: { ...U, ...HU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: noise + `uniform vec4 holes[5]; uniform vec3 LP[5], lc, haze; uniform vec2 res; uniform float phase; attribute vec4 m; varying vec3 vC;` + HOLE + `
      void main(){
        float a = phase * 6.2831853 + m.w * 6.2831853; vec3 p = m.xyz + vec3(sin(a), cos(a * 2.) * .5, cos(a)) * .15;
        float lit = 0.; for (int k = 0; k < 5; k++) { vec3 v = LP[k] - p; lit += holeAt(p.xz + v.xz * (-p.y / v.y), k) * exp(-length(v) * .2); }
        vC = (lc * lit * 1.4 + haze * .02) * (.4 + .6 * m.w);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1. + 1.5 * m.w) * res.y / 900. * 4. / -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  motes.frustumCulled = false, scene.add(motes)
  const NB = 300, bp = new Float32Array(NB * 4)
  for (let i = 0; i < NB; i++) { const vent = Math.floor(R(3)); bp.set([[-2.5, 1.5, 3][vent] + R(-0.1, 0.1), [0.5, -2, 2][vent] + R(-0.1, 0.1), R(), R(0.5, 1)], i * 4) }
  const bubbles = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NB * 3), 3)).setAttribute('b', new THREE.BufferAttribute(bp, 4)), new THREE.ShaderMaterial({
    uniforms: { ...U, ...HU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 LP[5], lc, haze, ink; uniform vec2 res; uniform float phase; attribute vec4 b; varying vec3 vC;
      void main(){
        float u = fract(phase * 4. + b.z), y = ${f(BED)} + u * ${f(-BED - 0.05)}; vec3 p = vec3(b.x + sin(u * 40. + b.z * 9.) * .04, y, b.y + cos(u * 37. + b.z * 5.) * .04);
        float lit = 0.; for (int k = 0; k < 5; k++) { vec3 v = LP[k] - p; lit += 1. / (1. + dot(v, v) * .15); }
        vC = (ink * .05 + lc * lit * .25 + haze * .04) * smoothstep(0., .05, u) * smoothstep(1., .9, u);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (2. + 3. * b.w) * res.y / 900. * 5. / -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * (smoothstep(.5, .35, r) * .4 + smoothstep(.3, .45, r) * smoothstep(.5, .45, r)), 1.); }',
  }))
  bubbles.frustumCulled = false, scene.add(bubbles)

  // the shoal: low-poly perch, flocking; their tails sway in the vertex shader; silvery, so they flash in the light
  const tri = (a, b, c) => { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.computeVertexNormals(); return g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)) }
  const bodyG = new THREE.SphereGeometry(1, 8, 6).scale(0.035, 0.06, 0.17)
  const fishG = mergeGeometries([bodyG.toNonIndexed(), tri([0, 0, -0.15], [0, 0.06, -0.25], [0, -0.06, -0.25]), tri([0, 0.05, 0.04], [0, 0.1, -0.02], [0, 0.05, -0.08]), tri([0, -0.05, 0], [0, -0.08, -0.04], [0, -0.05, -0.07])].map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }))
  const swim = new THREE.InstancedBufferAttribute(new Float32Array(NF), 1)
  fishG.setAttribute('swim', swim)
  const fishM = new THREE.MeshStandardMaterial({ color: 0x8a9670, metalness: 0.65, roughness: 0.3, side: THREE.DoubleSide, flatShading: true })
  fishM.onBeforeCompile = s => {
    s.vertexShader = 'attribute float swim; varying vec3 vFp;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vFp = position; float tail = max(0., -position.z); transformed.x += sin(swim - position.z * 14.) * (.006 + tail * tail * 1.6);`)
    s.fragmentShader = 'varying vec3 vFp;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= 1. - .45 * step(.5, fract(vFp.z * 22.)) * step(0., vFp.y);       // the perch's dark bars
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .8, .74), smoothstep(-.01, -.05, vFp.y));`)
  }
  const shoal = new THREE.InstancedMesh(fishG, fishM, NF)
  shoal.castShadow = shoal.receiveShadow = true, (shoal.frustumCulled = false), scene.add(shoal)
  const fish = Array.from({ length: NF }, () => ({ p: V(R(-5, 5), R(-4.5, -1), R(-5, 3)), v: V(R(-1, 1), R(-0.1, 0.1), R(-1, 1)).setLength(R(0.6, 1)), ph: R(TAU) }))
  const cell = 1.2, key = p => `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)},${Math.floor(p.z / cell)}`, grid = new Map()
  const sep = V(), ali = V(), coh = V(), acc = V(), d = V(), pred = V(0, 99, 0)
  const flock = dt => {
    grid.clear()
    fish.forEach(F => { const k = key(F.p); grid.has(k) ? grid.get(k).push(F) : grid.set(k, [F]) })
    for (const F of fish) {
      sep.set(0, 0, 0), ali.set(0, 0, 0), coh.set(0, 0, 0)
      let n = 0
      const cx = Math.floor(F.p.x / cell), cy = Math.floor(F.p.y / cell), cz = Math.floor(F.p.z / cell)
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const G of grid.get(`${cx + x},${cy + y},${cz + z}`) || []) {
        if (G === F) continue
        const l2 = d.subVectors(F.p, G.p).lengthSq()
        if (l2 > cell * cell) continue
        if (l2 < 0.12) sep.addScaledVector(d, 1 / (l2 + 0.01))
        ali.add(G.v), coh.add(G.p), n++
      }
      acc.set(0, 0, 0).addScaledVector(sep, 0.05)
      if (n) acc.addScaledVector(ali.divideScalar(n).sub(F.v), 0.8).addScaledVector(coh.divideScalar(n).sub(F.p), 0.5)
      // drawn toward the nearest shaft, mid-water
      let best = 1e9, bx = 0, bz = 0
      for (const [x, z] of HOLES) { const l = (F.p.x - x) ** 2 + (F.p.z - z) ** 2; if (l < best) (best = l), (bx = x), (bz = z) }
      acc.x += (bx - F.p.x) * 0.12, (acc.z += (bz - F.p.z) * 0.12), (acc.y += (-2.6 - F.p.y) * 0.15)
      // stay in the water; flee the hand
      if (F.p.y > -0.6) acc.y -= 3; if (F.p.y < BED + 0.8) acc.y += 3
      const r = Math.hypot(F.p.x, F.p.z + 1); if (r > 7) (acc.x -= (F.p.x / r) * 2), (acc.z -= ((F.p.z + 1) / r) * 2)
      const pd = d.subVectors(F.p, pred), pl = pd.length(); if (pl < 2.2) acc.addScaledVector(pd, (8 / (pl + 0.1)) / pl)
      const cd = d.subVectors(F.p, camera.position), cl = cd.length(); if (cl < 3.2) acc.addScaledVector(cd, (6 * (3.2 - cl)) / cl) // and keep clear of the lens
      F.v.addScaledVector(acc, dt), F.v.y *= 0.97
      const sp = F.v.length(); F.v.multiplyScalar(THREE.MathUtils.clamp(sp, 0.55, pl < 2.2 ? 3 : 1.4) / sp)
      F.p.addScaledVector(F.v, dt), (F.ph += dt * (8 + sp * 6))
    }
  }
  const Z = V(0, 0, 1), up = V(0, 1, 0), mx = new THREE.Matrix4(), fwd = V(), side = V(), upv = V()
  const placeFish = () => {
    fish.forEach((F, i) => {
      fwd.copy(F.v).normalize(), side.crossVectors(up, fwd).normalize(), upv.crossVectors(fwd, side)
      mx.makeBasis(side, upv, fwd).setPosition(F.p), shoal.setMatrixAt(i, mx), (swim.array[i] = F.ph)
    })
    shoal.instanceMatrix.needsUpdate = true, (swim.needsUpdate = true)
  }

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(V(0, 1, 0), 2.5)
  let last = 0
  for (let i = 0; i < 400; i++) flock(1 / 60)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (pointer.active && (ray.setFromCamera(pointer, camera), ray.ray.intersectPlane(plane, pred))); else pred.set(0, 99, 0)
    if (dt > 0) flock(dt)
    placeFish()
    lights.forEach((l, k) => { l.intensity = 7 * (1 + Math.sin(p * TAU * 9 + k * 2) * 0.04 + Math.sin(p * TAU * 23 + k) * 0.03); l.getWorldPosition(LP[k]) })
  }
}, { loop: LOOP, eye: [0, -3.2, 6.4], fog: 0.11, bloom: 0.75, blend: 3, drift: 0.5, parallax: 0.35, dpr: 1 })
