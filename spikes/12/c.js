import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// kamakura: a snowfield above a river on the night of the festival, twelve snow huts built for it, each with a little
// brazier inside and children sitting round it. The light comes out of the doors in fans across the snow, glows through
// the walls where the snow is thin, and runs down into the black water in long broken streaks. Snow falling the whole time.
// Through the loop each hut in turn has its fire stirred up and glows brighter for a moment: twelve, one after another.
// Click a hut: stir its fire (and knock the snow off its roof). Click anywhere else: a gust down the valley.
const N = 12, RIV = 5.2, WY = -2.1, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const HUTS = [[-3.5, 1.3, 1.05], [0.3, 2.0, 1.15], [3.7, 1.0, 1.0], [-5.4, -2.4, 1.1], [-1.9, -3.0, 1.2], [1.7, -2.2, 0.95], [5.2, -2.9, 1.1],
  [-4.4, -7.4, 1.15], [-0.4, -8.0, 1.25], [4.0, -7.0, 1.05], [-2.6, -12.6, 1.2], [2.8, -12.2, 1.1]]
const EYE = [0, 3.9, 17.5]
go('kamakura', ({ scene, camera }) => {
  scene.children.forEach(o => { if (o.isDirectionalLight) o.intensity *= 0.2; if (o.isHemisphereLight) o.intensity *= 0.4 }), (scene.environmentIntensity = 0.1)
  const fc = new THREE.Color('#ff9a48').lerp(new THREE.Color(C.accent), 0.1)
  // ---- the land: a rolling snowfield climbing to hills at the back, the riverbed cut across the front, huts sat level
  const raw = (x, z) => -1.5 + 0.22 * Math.sin(x * 0.31) * Math.cos(z * 0.27) + 0.1 * Math.sin(x * 0.9 + z * 0.7) + 0.05 * Math.sin(x * 2.3 - z * 1.7) + Math.max(0, -z - 7) * 0.16 + Math.max(0, -z - 20) * 0.2
  const hutY = HUTS.map(([x, z]) => raw(x, z) - 0.1)
  const H = (x, z) => {
    let y = raw(x, z)
    HUTS.forEach(([hx, hz, s], i) => { const d = Math.hypot(x - hx, z - hz); y += (hutY[i] + 0.06 - y) * sm(s + 1.4, s * 0.9, d) })
    const rz = Math.abs(z - RIV - 0.35 * Math.sin(x * 0.23) - 0.2 * Math.sin(x * 0.61)); return y + (-2.6 - y) * sm(2.0, 1.4, rz)
  }
  const gg = new THREE.PlaneGeometry(90, 66, 270, 200).rotateX(-Math.PI / 2).translate(0, 0, -12), gp = gg.attributes.position
  for (let i = 0; i < gp.count; i++) gp.setY(i, H(gp.getX(i), gp.getZ(i)))
  gg.computeVertexNormals()
  const DIR = HUTS.map(([x, z]) => { const a = Math.atan2(EYE[0] - x, EYE[2] - z) + (R() - 0.5) * 0.9; return a })
  const LPu = { value: HUTS.map(([x, z], i) => V(x, hutY[i] + 0.35, z)) }, LIu = { value: new Array(N).fill(1) }, LDu = { value: DIR.map(a => new THREE.Vector2(Math.sin(a), Math.cos(a))) }
  const LU = { LP: LPu, LI: LIu, LD: LDu, fc: { value: fc } }
  const LIGHT = `uniform vec3 LP[${N}], fc; uniform float LI[${N}]; uniform vec2 LD[${N}];
    vec3 hut(vec3 P, vec3 Nn, float wrap){ vec3 s = vec3(0.); for (int i = 0; i < ${N}; i++){ vec3 d = P - LP[i]; float r2 = dot(d, d);
      float fan = .1 + .9 * smoothstep(.3, .92, dot(normalize(d.xz + 1e-4), LD[i])); float ndl = clamp(dot(Nn, -d * inversesqrt(r2 + 1e-4)) * (1. - wrap) + wrap, 0., 1.);
      s += fc * LI[i] * fan * ndl / (r2 * r2 * .35 + r2 * .5 + .25); } return s; }
    float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`
  const FOG = 'vec3 fogc = haze * .05 + vec3(.018, .022, .036); float fd = length(vW - cameraPosition); c = mix(c, fogc, 1. - exp(-max(fd - 12., 0.) * .035));'
  const MOON = 'vec3 moon = vec3(.03, .045, .085) * (.35 + .65 * max(dot(Nn, normalize(vec3(-.4, .8, -.45))), 0.));'
  scene.add(new THREE.Mesh(gg, new THREE.ShaderMaterial({ uniforms: { ...U, ...LU },
    vertexShader: 'varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: noise + LIGHT + `uniform vec3 haze; uniform float time; varying vec3 vW, vN;
      void main(){ vec3 Nn = normalize(vN + vec3(snoise(vec3(vW.xz * 1.7, 1.)), 0., snoise(vec3(vW.xz * 1.7, 4.))) * .06); ${MOON}
        vec3 L = hut(vW, Nn, .45); float wet = smoothstep(-2.0, -2.3, vW.y);
        vec3 c = vec3(.8, .86, 1.) * (moon + L * .45) * (1. - wet * .8);
        // trodden snow in front of each door: a darker, scuffed patch
        for (int i = 0; i < ${N}; i++){ vec2 d = vW.xz - LP[i].xz - LD[i] * 1.9; float tr = smoothstep(1.1, .3, length(d * vec2(1., 1.)) ) * (.5 + .5 * snoise(vec3(vW.xz * 5., 2.))); c *= 1. - tr * .35; }
        float g = step(.9965, h1(floor(vW.xz * 38.))) * smoothstep(.3, .9, snoise(vec3(vW.xz * 6., cameraPosition.x * 2.)));
        c += g * (L * .8 + vec3(.25, .3, .4) * .3);
        ${FOG} gl_FragColor = vec4(c, 1.); }` })))

  // ---- the huts: domes of packed snow, a door each; through the door the fire and the children round it
  const prof = []; for (let k = 0; k <= 24; k++) { const a = (k / 24) * Math.PI / 2; prof.push(new THREE.Vector2(Math.max(Math.sin(a), 1e-3) * (1 + 0.04 * Math.sin(a * 9)), Math.cos(a) * 0.9 + 0.02)) }
  prof.reverse(); prof.unshift(new THREE.Vector2(1.08, -0.15))
  const dg = new THREE.LatheGeometry(prof, 64), dome = new THREE.InstancedMesh(dg, new THREE.ShaderMaterial({ uniforms: { ...U, ...LU },
    vertexShader: `uniform float LI[${N}]; varying vec3 vL, vW, vN; varying float vI, vK; void main(){ vL = position; vI = LI[gl_InstanceID]; vK = float(gl_InstanceID);
      vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: noise + LIGHT + `uniform vec3 haze; uniform float time; varying vec3 vL, vW, vN; varying float vI, vK;
      void main(){ vec3 Nn = normalize(vN + vec3(snoise(vW * 4.), snoise(vW * 4. + 7.), snoise(vW * 4. + 3.)) * .08); ${MOON}
        float ang = atan(vL.x, vL.z), y = vL.y, e = pow(ang / .5, 2.) + pow(max(y, 0.) / .6, 2.);
        float thin = (1. - smoothstep(.0, .85, y)) * (.6 + .4 * snoise(vL * 3. + 2.));
        vec3 c = vec3(.84, .87, .95) * (moon + hut(vW, Nn, 0.) * .3) + fc * vec3(1., .72, .45) * vI * (.02 + .11 * thin);
        c += vec3(.8, .85, 1.) * .015 * pow(1. - abs(dot(Nn, normalize(cameraPosition - vW))), 3.);
        if (e < 1. && y > -.02) {
          // the inside: warm walls, the brazier low in the middle, two or three small figures sat round it
          float x = ang, fl = .85 + .15 * sin(time * 9. + vK * 3.) * sin(time * 5.3 + vK);
          vec3 ic = fc * vI * fl * (1.15 - .75 * e) * vec3(1., .8, .62) + fc * vI * fl * 2.2 * exp(-x * x * 30. - pow(y - .07, 2.) * 70.);
          float kids = 0.; for (int k = 0; k < 3; k++){ float px = (float(k) - 1.) * .27 + (h1(vec2(vK, 3.)) - .5) * .08, sz = .8 + .4 * h1(vec2(vK, float(k)));
            if (h1(vec2(vK, float(k) + 9.)) < .25) continue;
            kids = max(kids, smoothstep(.055, .045, length(vec2(x - px, (y - .33 * sz) * 1.1)) / sz));
            kids = max(kids, smoothstep(.1, .09, length(vec2((x - px) * 1.25, (y - .13 * sz) * .75)) / sz)); }
          c = mix(ic, ic * .08, kids * smoothstep(.95, .7, e));
        } else if (e < 1.38 && y > -.02) c = mix(fc * vI * vec3(1., .78, .55) * (.55 + .3 * snoise(vL * 12.)), c, smoothstep(1., 1.38, e));
        ${FOG} gl_FragColor = vec4(c, 1.); }` }), N)
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion()
  HUTS.forEach(([x, z, s], i) => dome.setMatrixAt(i, mtx.compose(V(x, hutY[i], z), q.setFromAxisAngle(V(0, 1, 0), DIR[i]), V(s, s * (0.95 + R(0.15)), s))))
  scene.add(dome)
  // a soft halo in each doorway for the bloom to take
  const DOOR = HUTS.map(([x, z, s], i) => V(x + Math.sin(DIR[i]) * s * 0.98, hutY[i] + 0.3 * s, z + Math.cos(DIR[i]) * s * 0.98))
  const hg = new THREE.BufferGeometry().setFromPoints(DOOR); hg.setAttribute('k', new THREE.BufferAttribute(new Float32Array(N).map((_, i) => i), 1))
  scene.add(Object.assign(new THREE.Points(hg, new THREE.ShaderMaterial({ uniforms: { ...U, ...LU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float LI[${N}]; uniform vec2 res; attribute float k; varying float vI; void main(){ vI = LI[int(k)]; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = 1.6 * res.y / (2. * .3153 * -mv.z); }`,
    fragmentShader: 'uniform vec3 fc; varying float vI; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(fc * vI * exp(-r * r * 5.) * .22, 1.); }' })), { frustumCulled: false }))

  // ---- pines behind and either side, dark, a little snow on their tiers
  const PT = []; for (let k = 0; k < 4; k++) PT.push(new THREE.ConeGeometry(0.9 - k * 0.18, 1.1, 9).translate(0, 0.9 + k * 0.62, 0))
  PT.push(new THREE.CylinderGeometry(0.08, 0.1, 0.8, 6).translate(0, 0.3, 0))
  const pg = mergeGeometries(PT.map(g => g.toNonIndexed())), pc = []; for (let i = 0; i < pg.attributes.position.count; i++) { const ny = pg.attributes.normal.getY(i); pc.push(...(ny > 0.55 ? [0.09, 0.1, 0.13] : [0.02, 0.035, 0.03])) }
  pg.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3))
  const PP = []; for (let k = 0; k < 400 && PP.length < 46; k++) { const x = R(-24, 24), z = R(-32, 2); if (HUTS.some(([hx, hz, s]) => Math.hypot(x - hx, z - hz) < s + 2.2) || (Math.abs(x) < 7.5 && z > -17)) continue; PP.push([x, z, R(0.8, 1.6)]) }
  const pines = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), PP.length)
  PP.forEach(([x, z, s], i) => pines.setMatrixAt(i, mtx.compose(V(x, H(x, z) - 0.1, z), q.setFromAxisAngle(V(0, 1, 0), R(TAU)), V(s, s * R(0.9, 1.3), s)))), scene.add(pines)

  // ---- sky: the dark, mountains under snow far up the valley, a sky full of stars where the snow thins
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(260, 110), new THREE.ShaderMaterial({ uniforms: { ...U }, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 haze, ink; varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec2 q = vUv * vec2(260., 110.); vec3 c = mix(haze * .05 + vec3(.018, .022, .036), vec3(.004, .006, .014), smoothstep(.3, .75, vUv.y));
        vec2 cl = floor(q * 2.); c += ink * step(.994, h(cl)) * h(cl + 3.) * .3 * smoothstep(.36, .55, vUv.y);
        float m = .33 + .06 * snoise(vec3(q.x * .02, 1., 1.)) + .03 * snoise(vec3(q.x * .07, 2., 1.)) + .008 * snoise(vec3(q.x * .3, 3., 1.));
        if (vUv.y < m) c = mix(vec3(.03, .036, .055), vec3(.05, .058, .08), smoothstep(m - .08, m, vUv.y) * (.5 + .5 * snoise(vec3(q * .15, 5.))));
        gl_FragColor = vec4(c, 1.); }` }))
  sky.position.set(0, 12, -62), scene.add(sky)

  // ---- the river: black water, the huts' light pulled down it in long streaks
  const water = new Reflector(new THREE.PlaneGeometry(90, 4.6), { textureWidth: 1024, textureHeight: 1024, color: 0x8a8a8a })
  const wu = water.material.uniforms; wu.time = U.time
  water.material.fragmentShader = water.material.fragmentShader.replace('uniform vec3 color;', 'uniform vec3 color; uniform float time;').replace('vec4 base = texture2DProj( tDiffuse, vUv );', `vec2 st = vUv.xy / vUv.w; vec4 base = vec4(0.);
      for (int k = -5; k <= 5; k++){ float o = float(k) * .009, yy = st.y + o; vec2 s2 = st + vec2(.0022 * sin(yy * 170. + time * 1.7 + sin(st.x * 23.) * 2.) * sin(yy * 37. - time * .9) + .0012 * sin(st.x * 140. + yy * 60. + time), o); base += texture2D(tDiffuse, s2) * (1. - abs(float(k)) / 6.); }
      base /= 6.;`).replace('gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );', 'gl_FragColor = vec4( base.rgb * color * .9 + vec3(.004, .006, .012), 1.0 );')
  water.rotation.x = -Math.PI / 2, water.position.set(0, WY, RIV), scene.add(water)

  // ---- snow falling, lit by the huts it passes; a gust pushes it all sideways
  const NS = 2400, sg = new THREE.BufferGeometry(), sf = new Float32Array(NS * 4)
  for (let i = 0; i < NS; i++) sf.set([R(-14, 14), R(), R(-16, 9), R(0.6, 1.4)], i * 4)
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3)), sg.setAttribute('f', new THREE.BufferAttribute(sf, 4))
  const GX = { value: 0 }
  scene.add(Object.assign(new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { ...U, ...LU, gx: GX }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: LIGHT + `attribute vec4 f; uniform float phase, gx; uniform vec2 res; varying vec3 vC; varying float vA;
      void main(){ float Hh = 9., y = -2.4 + Hh - mod((phase * 3. * f.w + f.y) * Hh, Hh);
        vec3 p = vec3(mod(f.x + gx * f.w + 14. + sin(phase * 6.283 * 3. + f.y * 40.) * .25, 28.) - 14., y, f.z);
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.045 * res.y / (2. * .3153 * -mv.z), 1.);
        vC = vec3(.06, .07, .1) + hut(p, vec3(0., 1., 0.), 1.) * .5; vA = smoothstep(-2.4, -1.6, y); }`,
    fragmentShader: 'varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 3.) * vA, 1.); }' })), { frustumCulled: false }))
  // snow knocked off a roof
  const NP = 360, pgm = new THREE.BufferGeometry(), ppos = new Float32Array(NP * 3), pb = new Float32Array(NP), pv = new Float32Array(NP * 3); let pk = 0
  pgm.setAttribute('position', new THREE.BufferAttribute(ppos, 3)), pgm.setAttribute('b', new THREE.BufferAttribute(pb, 1))
  scene.add(Object.assign(new THREE.Points(pgm, new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float b; uniform vec2 res; varying float vB; void main(){ vB = b; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = .07 * res.y / (2. * .3153 * -mv.z); }',
    fragmentShader: 'varying float vB; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(.5, .52, .6) * vB * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false }))
  const puff = i => { const [x, z, s] = HUTS[i]; for (let j = 0; j < 60; j++, pk = (pk + 1) % NP) { const a = R(TAU), r = R(0.9) * s; ppos.set([x + Math.cos(a) * r, hutY[i] + s * 0.9 * Math.sqrt(1 - (r / s) ** 2) + 0.05, z + Math.sin(a) * r], pk * 3), pv.set([Math.cos(a) * R(0.5, 1.6), R(0.5, 2), Math.sin(a) * R(0.5, 1.6)], pk * 3), (pb[pk] = 1) } }

  // ---- input: click a hut to stir its fire, anywhere else for a gust
  const ST = HUTS.map(() => ({ stir: 0 })), sp = V()
  let downAt = 0, last = 0, wind = 0, hover = -1
  const pick = () => { let best = -1, bd = 1e9; DOOR.forEach((d, i) => { sp.copy(d).project(camera); const dd = Math.hypot(sp.x - pointer.x, (sp.y - pointer.y + 0.02) * 0.9) * (1 + sp.z * 0); const lim = 0.1 * HUTS[i][2] * (15 / d.distanceTo(camera.position)); if (dd < lim && dd < bd) (bd = dd), (best = i) }); return best }
  if (!REC) {
    addEventListener('pointerdown', () => (downAt = performance.now()))
    addEventListener('pointerup', () => { if (performance.now() - downAt > 300) return; const i = pick(); if (i >= 0) { ST[i].stir = 1, puff(i) } else wind = 1 })
  }
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30); last = t
    if (!REC && pointer.active) { const h = pick(); if (h !== hover) (hover = h), (document.body.style.cursor = h >= 0 ? 'pointer' : '') }
    // in the loop: a roll call, each hut stirred once in turn
    const roll = (p * N) % N, seg = Math.floor(roll), f = roll - seg
    ST.forEach((s, i) => {
      if (REC) s.stir = i === seg ? Math.sin(f * Math.PI) ** 2 : 0
      else s.stir *= Math.exp(-dt * 0.7)
      const fl = 0.82 + 0.08 * Math.sin(t * 7.3 + i * 2.1) * Math.sin(t * 3.1 + i) + 0.05 * Math.sin(t * 17 + i * 5)
      LIu.value[i] = fl * (1 + 1.1 * s.stir)
    })
    wind = REC ? 0.35 * Math.pow(Math.max(0, Math.sin(p * TAU - 0.5)), 3) : wind * Math.exp(-dt * 0.8)
    if (REC) GX.value = 1.4 * Math.sin(p * TAU) // the drift sways back and forth so the loop closes
    else GX.value += wind * dt * 5
    for (let i = 0; i < NP; i++) {
      if (pb[i] <= 0) continue
      pv[i * 3 + 1] -= dt * 4, pv[i * 3] += wind * dt * 3
      ppos[i * 3] += pv[i * 3] * dt, ppos[i * 3 + 1] += pv[i * 3 + 1] * dt, ppos[i * 3 + 2] += pv[i * 3 + 2] * dt, (pb[i] -= dt * 0.6)
    }
    pgm.attributes.position.needsUpdate = pgm.attributes.b.needsUpdate = true
  }
}, { loop: 24, eye: EYE, fog: 0.012, bloom: 0.85, poster: 0.5, parallax: 0.6 })
