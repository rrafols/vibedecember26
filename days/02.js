import { go, THREE, C, U, R, TAU, noise, pointer } from '../lib/stage.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// lanterns: three iron lanterns hang on chains from the long limb of a bare, snow-dusted tree. The chains are verlet
// ropes (links held at length, the lanterns heavy at their ends) swung by a gusting wind; the lanterns knock together when
// they meet. Each holds a candle: its light (one of three: day 2 breaks the rule of N lights, on purpose) throws the shadows of the lantern's own iron frame across the snow
// in moving spokes, and the tree's branches over everything. Their swing is drawn into the dark as a long-exposure trail.
// Snow falls through it all, a lot of it (a GPU sim of 330 000 flakes); once a loop a gust swells into a blizzard. Hold the
// mouse down (away from the lanterns) to raise one yourself: it blows toward where you point: it drifts in the wind, settles on the ground and glints in the lantern light
// before it melts in. Grab a lantern with the mouse and swing it.
const LOOP = 12, GROUND = -1.8, NC = 10, LINK = 0.13
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const GH = `float gh(vec2 p){ return ${GROUND.toFixed(2)} + snoise(vec3(p * .18, 1.)) * .35 + snoise(vec3(p * .6, 4.)) * .08; }`

go('lanterns', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.1)), (scene.environmentIntensity = 0.03)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3)
  const moon = new THREE.DirectionalLight(C.haze, 0.9)
  moon.position.set(-6, 8, -5), scene.add(moon)
  // the sky: dark, lilac toward the horizon, so the far snow has something to meet
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), new THREE.ShaderMaterial({ uniforms: { ...U, bgc: { value: new THREE.Color(C.bg) } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 haze, bgc; varying vec3 vD; void main(){ gl_FragColor = vec4(bgc + haze * .05 * exp(-max(vD.y, 0.) * 4.), 1.); }' })))

  // the ground: a plane displaced into drifts in its vertex shader, normals from the same height function
  const snowMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).multiplyScalar(0.62), roughness: 0.85 })
  snowMat.onBeforeCompile = s => {
    s.vertexShader = noise + GH + '\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', 'float e = .05, hc = gh(position.xz), hx = gh(position.xz + vec2(e, 0.)), hz = gh(position.xz + vec2(0., e));\nvec3 objectNormal = normalize(vec3(hc - hx, e, hc - hz));')
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, hc, position.z);')
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40, 240, 240).rotateX(-Math.PI / 2), snowMat)
  ground.receiveShadow = true, scene.add(ground)

  // the tree: tapered tubes, recursively branched; snow lies on whatever faces up
  const geos = []
  const tube = (pts, r0, r1) => {
    const curve = new THREE.CatmullRomCurve3(pts), TS = Math.max(8, Math.round(curve.getLength() * 16)), RS = 8, g = new THREE.TubeGeometry(curve, TS, 1, RS), tp = g.attributes.position, c = V(), v = V()
    for (let i = 0; i <= TS; i++) {
      curve.getPointAt(i / TS, c)
      for (let j = 0; j <= RS; j++) { const n = i * (RS + 1) + j; v.fromBufferAttribute(tp, n).sub(c).multiplyScalar(r0 + (r1 - r0) * (i / TS)).add(c), tp.setXYZ(n, v.x, v.y, v.z) }
    }
    g.computeVertexNormals(), geos.push(g)
    return curve
  }
  const grow = (o, dir, len, r, depth) => {
    const pts = [o.clone()], d = dir.clone()
    for (let i = 1; i <= 4; i++) d.add(V(R(-0.3, 0.3), R(-0.12, 0.22), R(-0.3, 0.3))).normalize(), pts.push(pts[i - 1].clone().addScaledVector(d, len / 4))
    const c = tube(pts, r, r * 0.3)
    if (depth > 0) for (let k = 0; k < (depth > 1 ? 3 : 2); k++) {
      const s = R(0.35, 0.95), t = c.getTangentAt(s)
      grow(c.getPointAt(s), t.add(V(R(-1, 1), R(-0.2, 0.8), R(-1, 1)).multiplyScalar(0.9)).normalize(), len * R(0.45, 0.7), r * (1 - s * 0.6) * 0.6, depth - 1)
    }
  }
  const trunk = tube([V(-3.6, GROUND - 0.4, -1.2), V(-3.5, 0, -1.1), V(-3.25, 1.8, -1), V(-3.05, 3.3, -0.9), V(-2.8, 4.6, -1)], 0.3, 0.12)
  const limb = tube([V(-3.2, 2.2, -1), V(-2.2, 2.6, -0.8), V(-0.6, 2.85, -0.55), V(1.4, 2.95, -0.35), V(3.6, 3.3, -0.25), V(5, 3.9, -0.3)], 0.17, 0.035)
  grow(trunk.getPointAt(1), V(0.2, 1, 0), 2.2, 0.12, 3)
  for (let k = 0; k < 3; k++) { const s = R(0.5, 0.9); grow(trunk.getPointAt(s), V(R(-1, 0.3), R(0.4, 1), R(-1, 1)).normalize(), R(1.2, 2), 0.09, 2) }
  for (let k = 0; k < 7; k++) { const s = 0.12 + (k / 7) * 0.8; grow(limb.getPointAt(s), V(R(-0.4, 0.6), R(0.4, 1.1), R(-0.8, 0.8)).normalize(), R(0.7, 1.4) * (1 - s * 0.4), 0.06 * (1 - s * 0.5), k % 2 ? 2 : 3) }
  const bark = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.9 })
  bark.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vWn;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWn = normalize(mat3(modelMatrix) * objectNormal);')
    s.fragmentShader = 'varying vec3 vWn;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat sn = smoothstep(.45, .85, vWn.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.75, .77, .82), sn);')
  }
  const tree = new THREE.Mesh(mergeGeometries(geos), bark)
  tree.castShadow = tree.receiveShadow = true, scene.add(tree)
  const hookAt = x => { let best = 0; for (let s = 0; s <= 1; s += 0.002) if (Math.abs(limb.getPointAt(s).x - x) < Math.abs(limb.getPointAt(best).x - x)) best = s; return limb.getPointAt(best).add(V(0, -0.13, 0.02)) }

  // a lantern: iron frame (posts, roof, base, handle), glass, a candle, and the light, whose shadows the frame throws
  const iron = new THREE.MeshStandardMaterial({ color: 0x45454c, roughness: 0.4, metalness: 0.55 })
  const glass = new THREE.MeshStandardMaterial({ color: C.ink, transparent: true, opacity: 0.16, roughness: 0.05, emissive: lc, emissiveIntensity: 0.4, depthWrite: false })
  const lantern = flick => {
    const g = new THREE.Group(), body = new THREE.Group(), part = (geo, mat, y, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.y = y, (m.castShadow = cast), body.add(m); return m }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, m = part(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 5), iron, 0); m.position.x = Math.cos(a) * 0.13, (m.position.z = Math.sin(a) * 0.13) }
    for (const y of [-0.08, 0.08]) part(new THREE.TorusGeometry(0.13, 0.005, 4, 24).rotateX(Math.PI / 2), iron, y)
    part(new THREE.ConeGeometry(0.19, 0.14, 6), iron, 0.22), part(new THREE.CylinderGeometry(0.03, 0.035, 0.06, 8), iron, 0.31)
    part(new THREE.TorusGeometry(0.04, 0.007, 6, 16), iron, 0.37), part(new THREE.TorusGeometry(0.135, 0.018, 6, 6).rotateX(Math.PI / 2), iron, -0.16) // an open ring: the light falls through
    part(new THREE.CylinderGeometry(0.128, 0.128, 0.3, 6, 1, true), glass, 0, false)
    part(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 12), new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).multiplyScalar(0.6), emissive: lc, emissiveIntensity: 0.25 }), -0.1, false)
    const flame = part(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(4) }), -0.015, false)
    flame.scale.set(0.014, 0.035, 0.014)
    const light = new THREE.PointLight(lc, 1, 0, 1.5)
    light.position.y = -0.005, (light.castShadow = true), light.shadow.mapSize.set(512, 512), (light.shadow.bias = -0.004), (light.shadow.camera.near = 0.03)
    body.add(light), (body.position.y = -0.4), g.add(body), scene.add(g)
    return { g, light, flame, flick }
  }

  // the chains: verlet ropes, pinned at the hook, the lantern a heavy bob at the end
  const chains = [-1.7, 0.15, 1.95].map((x, ci) => {
    const hook = hookAt(x), nodes = Array.from({ length: NC }, (_, i) => hook.clone().add(V(0, -i * LINK, 0)))
    return { hook, nodes, old: nodes.map(n => n.clone()), inv: nodes.map((_, i) => (i === 0 ? 0 : i === NC - 1 ? 0.2 : 1)), ph: ci * 2.1, lantern: lantern(ci * 1.7), trail: [], grab: null }
  })
  const linkGeo = new THREE.TorusGeometry(0.03, 0.008, 6, 14).scale(1, 2, 1), links = new THREE.InstancedMesh(linkGeo, iron, chains.length * (NC - 1))
  links.castShadow = true, scene.add(links)
  const G = V(0, -9.8, 0), tmp = V(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), Y = V(0, 1, 0), m4 = new THREE.Matrix4(), one = V(1, 1, 1)
  const gale = V() // the storm's push on the lanterns
  const sim = (dt, ph) => {
    for (const ch of chains) {
      const a = ph * TAU + ch.ph, wind = V(Math.sin(a * 2) * 0.9 + Math.sin(a * 5 + 1) * 0.4 + Math.sin(a * 9) * 0.2, 0, Math.sin(a * 3 + 2) * 0.5 + Math.cos(a * 7) * 0.2).multiplyScalar(2.2)
      ch.nodes.forEach((p, i) => {
        if (!ch.inv[i]) return
        const o = ch.old[i], v = tmp.subVectors(p, o).multiplyScalar(0.996)
        o.copy(p), p.add(v).addScaledVector(G, dt * dt).addScaledVector(wind, dt * dt * (i === NC - 1 ? 1 : 0.25)).addScaledVector(gale, dt * dt * (i === NC - 1 ? 1 : 0.35))
      })
      if (ch.grab) ch.nodes[NC - 1].lerp(ch.grab, 0.25)
    }
    for (let it = 0; it < 14; it++) {
      for (const { nodes, inv } of chains) for (let i = 1; i < NC; i++) {
        const a = nodes[i - 1], b = nodes[i], d = tmp.subVectors(b, a), l = d.length(), w = inv[i - 1] + inv[i], k = (l - LINK) / (l * w)
        a.addScaledVector(d, k * inv[i - 1]), b.addScaledVector(d, -k * inv[i])
      }
      for (let i = 0; i < chains.length; i++) for (let j = i + 1; j < chains.length; j++) { // the lanterns knock together
        const A = chains[i].nodes[NC - 1], B = chains[j].nodes[NC - 1], d = tmp.subVectors(B, A), l = d.length()
        if (l < 0.42) d.multiplyScalar((0.42 - l) / l / 2), A.sub(d), B.add(d)
      }
    }
  }
  const place = () => chains.forEach(({ nodes, lantern: L }, ci) => {
    const end = nodes[NC - 1]
    L.g.position.copy(end), L.g.quaternion.setFromUnitVectors(Y, tmp.subVectors(nodes[NC - 2], end).normalize())
    for (let i = 1; i < NC; i++) {
      const a = nodes[i - 1], b = nodes[i]
      q.setFromUnitVectors(Y, tmp.subVectors(a, b).normalize()).multiply(qy.setFromAxisAngle(Y, (i % 2) * Math.PI / 2))
      links.setMatrixAt(ci * (NC - 1) + i - 1, m4.compose(tmp.addVectors(a, b).multiplyScalar(0.5), q, one))
    }
    links.instanceMatrix.needsUpdate = true
  })

  // the long exposure: each light's recent path as a ribbon facing the camera, fading behind it
  const NH = 110
  const ribbons = chains.map(() => {
    const g = new THREE.BufferGeometry(), idx = [], f = []
    for (let i = 0; i < NH; i++) f.push(i / (NH - 1), i / (NH - 1)), i < NH - 1 && idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NH * 6), 3)).setAttribute('f', new THREE.Float32BufferAttribute(f, 1)).setIndex(idx)
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { col: { value: lc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'attribute float f; varying float vF; void main(){ vF = f; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 col; varying float vF; void main(){ gl_FragColor = vec4(col * pow(1. - vF, 2.2) * .9, 1.); }',
    }))
    m.frustumCulled = false, scene.add(m)
    return m
  })
  const lp = V(), side = V(), view = V()
  const drawTrails = () => chains.forEach((ch, ci) => {
    ch.lantern.light.getWorldPosition(lp), ch.trail.unshift(lp.clone())
    if (ch.trail.length > NH) ch.trail.pop()
    while (ch.trail.length < NH) ch.trail.push(lp.clone())
    const pa = ribbons[ci].geometry.attributes.position
    ch.trail.forEach((p, i) => {
      const n = ch.trail[Math.min(i + 1, NH - 1)], pr = ch.trail[Math.max(i - 1, 0)], w = 0.02 * (1 - i / NH) + 0.002
      side.subVectors(n, pr).cross(view.subVectors(camera.position, p)).normalize().multiplyScalar(w)
      pa.setXYZ(i * 2, p.x - side.x, p.y - side.y, p.z - side.z), pa.setXYZ(i * 2 + 1, p.x + side.x, p.y + side.y, p.z + side.z)
    })
    pa.needsUpdate = true
  })

  // snow: falling (w < 0), then lying where it landed (w counts up) until it melts and falls again from the top. `storm` (0..1)
  // turns it into a blizzard: the wind rises and gusts, the flakes are flung sideways and fall faster, lying snow is lifted
  // and driven along the ground or snatched back into the air
  const SN = 576, BX = 12, BZ0 = -12, BZ1 = 7, gpu = new GPUComputationRenderer(SN, SN, renderer), s0 = gpu.createTexture()
  for (let i = 0; i < SN * SN; i++) s0.image.data.set([R(-BX, BX), R(GROUND, 6), R(BZ0, BZ1), -1], i * 4)
  const FALL = `float hs(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float fall(vec2 uv, float storm){ return (.5 + hs(uv) * .35) * (1. + storm * .9); }`
  const snowVar = gpu.addVariable('tSnow', noise + GH + FALL + `
    uniform float dt, time, storm; uniform vec2 wind;
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(tSnow, uv); vec3 p = P.xyz; float w = P.w;
      if (w < 0.) {
        vec3 q = p * (.45 + storm * .25) + vec3(time * storm * .6, time * .15, 0.);
        vec3 turb = vec3(snoise(q), snoise(q + 9.), snoise(q + vec3(17., 0., time * .1)));
        p += (vec3(wind.x, -fall(uv, storm), wind.y) + turb * vec3(.45, .15, .3) * (1. + storm * 3.5)) * dt;
        float g = gh(p.xz);
        if (p.y < g) { p.y = g + .008; w = 0.; }
      } else {
        float drive = smoothstep(.25, .9, storm);
        p.xz += wind * dt * .55 * drive * (.4 + hs(uv * 5.));                      // driven along the ground
        p.y = gh(p.xz) + .008 + .05 * drive * hs(uv + floor(time * 8.));             // skittering
        if (hs(uv + time) < drive * dt * 1.2) w = -1.;                              // snatched back into the air
        else if ((w += dt) > 4. + hs(uv * 3.) * 3.) {
          p = vec3(hs(uv + time) * ${2 * BX}. - ${BX}., 6. + hs(uv * 1.3 + time) * 1.5, hs(uv * 2.1 + time) * ${BZ1 - BZ0}. + ${BZ0}.); w = -1.;
        }
      }
      p.x = mod(p.x + ${BX}., ${2 * BX}.) - ${BX}.; p.z = mod(p.z - ${BZ0}., ${BZ1 - BZ0}.) + ${BZ0}.;
      gl_FragColor = vec4(p, w);
    }`, s0)
  gpu.setVariableDependencies(snowVar, [snowVar])
  const SU = snowVar.material.uniforms
  Object.assign(SU, { dt: { value: 0 }, time: { value: 0 }, wind: { value: new THREE.Vector2() }, storm: { value: 0 } })
  const err = gpu.init()
  if (err) throw new Error(err)
  const sref = new Float32Array(SN * SN * 2), srnd = new Float32Array(SN * SN)
  for (let i = 0; i < SN * SN; i++) sref.set([((i % SN) + 0.5) / SN, (Math.floor(i / SN) + 0.5) / SN], i * 2), (srnd[i] = R())
  const LP = chains.map(() => V())
  const FU = { ...U, tSnow: { value: null }, LP: { value: LP }, lc: { value: lc }, simt: SU.time, storm: SU.storm, wind: SU.wind }
  // each flake is drawn twice: as a soft dot, and as the streak it leaves in the wind (which only shows as the storm rises)
  const FLAKE = `
      uniform sampler2D tSnow; uniform vec3 LP[${LP.length}], lc, haze, ink; uniform vec2 res, wind; uniform float simt, storm; attribute vec2 ref; attribute float rnd; varying vec3 vC;
      ${FALL}
      vec3 shade(vec4 P){
        float lit = 0.;
        for (int i = 0; i < ${LP.length}; i++) { vec3 d = P.xyz - LP[i]; lit += 1. / (1. + dot(d, d) * 5.); }
        float glint = pow(abs(sin(simt * (1.5 + rnd * 4.) + rnd * 40.)), 12.);              // a flake turning to catch the light
        float lying = step(0., P.w), fade = lying > 0. ? clamp(1. - P.w / 6., 0., 1.) : 1.;
        return (lc * lit * (.3 + 1.9 * glint) + haze * .022 + ink * .006) * fade * (lying > 0. ? .6 + 1.5 * glint : 1.);
      }`
  const mkGeo = streak => {
    const g = streak ? new THREE.InstancedBufferGeometry().copy(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3))) : new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(SN * SN * 3), 3))
    const A = streak ? THREE.InstancedBufferAttribute : THREE.BufferAttribute
    if (streak) g.instanceCount = SN * SN
    return g.setAttribute('ref', new A(sref, 2)).setAttribute('rnd', new A(srnd, 1))
  }
  const dots = new THREE.Points(mkGeo(false), new THREE.ShaderMaterial({
    uniforms: FU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: FLAKE + `
      void main(){
        vec4 P = texture2D(tSnow, ref); vec4 mv = viewMatrix * vec4(P.xyz, 1.);
        vC = shade(P) * (1. - storm * .7 * step(P.w, 0.));
        gl_PointSize = (1.2 + 2.2 * rnd) * res.y / 900. * 8. / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  const streaks = new THREE.LineSegments(mkGeo(true), new THREE.ShaderMaterial({
    uniforms: FU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: FLAKE + `
      void main(){
        vec4 P = texture2D(tSnow, ref); float air = step(P.w, 0.);
        vec3 v = vec3(wind.x, -fall(ref, storm), wind.y), p = P.xyz - v * position.x * (.03 + storm * .06) * air;
        vC = shade(P) * smoothstep(.1, .6, storm) * air * (1. - position.x * .8) * .55;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }',
  }))
  dots.frustumCulled = streaks.frustumCulled = false, scene.add(dots, streaks)

  // grabbing: press near a lantern, drag it in the plane it hangs in, let go
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), hit = V(), scr = V()
  let holding = false
  addEventListener('pointerdown', () => {
    for (const ch of chains) if (scr.copy(ch.nodes[NC - 1]).project(camera), Math.hypot(scr.x - pointer.x, scr.y - pointer.y) < 0.12) ch.grab = ch.nodes[NC - 1].clone()
    holding = !chains.some(ch => ch.grab) // anywhere else: hold to call up the blizzard
  })
  addEventListener('pointerup', () => (chains.forEach(ch => (ch.grab = null)), (holding = false)))

  const FOCUS = V(-0.6, 0.9, -0.8) // the limb, the lanterns under it
  // the storm: left alone, one gust swells and dies each loop; held down, the mouse raises a blizzard blowing toward where it points
  let last = 0, simT = 0, held = 0, dir = 1
  const fog0 = scene.fog.density, fogC = new THREE.Color(C.bg), fogStorm = new THREE.Color(C.bg).lerp(new THREE.Color(C.haze), 0.12), wind = new THREE.Vector2()
  const advance = (p, dt) => {
    const a = p * TAU, gust = (0.5 - 0.5 * Math.cos(a)) ** 2
    held += ((holding ? 1 : 0) - held) * dt * (holding ? 1.1 : 0.45)
    if (holding) dir += (THREE.MathUtils.clamp(pointer.x * 1.6, -1.4, 1.4) - dir) * dt * 2
    else dir += (1 - dir) * dt * 0.3
    const storm = Math.max(0.1 + 0.45 * gust, held), w = storm * (1 + 0.35 * Math.sin(a * 7) + 0.2 * Math.sin(a * 13 + 1))
    wind.set(0.35 + Math.sin(a * 2) * 0.25 + dir * w * 4.5, Math.sin(a * 3) * 0.12 + w * 1.2)
    gale.set(wind.x * 0.55, 0, wind.y * 0.4).multiplyScalar(storm)
    const n = Math.max(1, Math.round(dt * 240))
    for (let i = 0; i < n; i++) sim(dt / n, p)
    simT += dt, (SU.dt.value = dt), (SU.time.value = simT), SU.wind.value.copy(wind), (SU.storm.value = storm), gpu.compute()
    scene.fog.density = fog0 * (1 + storm * 1.2), scene.fog.color.copy(fogC).lerp(fogStorm, storm)
  }
  for (let i = 0; i < 360; i++) advance(((i - 360) / 60 / LOOP + 1) % 1, 1 / 60)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    // the camera turns slowly about the tree, a little to either side and back, once a loop
    const ang = Math.sin(p * TAU) * 0.3, rad = 11 * Math.max(1, 1 / camera.aspect)
    camera.position.set(FOCUS.x + Math.sin(ang) * rad, 1.5 + Math.sin(p * TAU * 2) * 0.15, FOCUS.z + Math.cos(ang) * rad), camera.lookAt(FOCUS)
    for (const ch of chains) if (ch.grab) {
      plane.setFromNormalAndCoplanarPoint(V(0, 0, 1), ch.nodes[NC - 1]), ray.setFromCamera(pointer, camera)
      if (ray.ray.intersectPlane(plane, hit)) ch.grab.copy(hit)
    }
    if (dt > 0) advance(p, dt)
    place(), drawTrails()
    chains.forEach(({ lantern: L }, i) => {
      const st = SU.storm.value, k = 1 + (Math.sin(p * TAU * 11 + L.flick) * 0.06 + Math.sin(p * TAU * 23 + L.flick * 3) * 0.04) * (1 + st * 3) - st * 0.25 // the candles gutter in the wind
      L.light.intensity = 1 * k, L.flame.scale.set(0.014 * (1 + st * 0.3), 0.035 * k * (1 - st * 0.3), 0.014), L.light.getWorldPosition(LP[i])
    })
    FU.tSnow.value = gpu.getCurrentRenderTarget(snowVar).texture
  }
}, { loop: LOOP, eye: [0, 1.4, 10.5], fog: 0.035, bloom: 0.6, blend: 2, drift: 0, parallax: 0 })
