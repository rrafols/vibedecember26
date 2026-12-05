import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../lib/stage.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'

// snow globe: a village of four houses under glass, a light in each. The walls are built with real openings, so each
// light leaves only through its windows, throwing window-shaped pools crossed by the shadows of the glazing bars onto the
// snow. The village is rendered on its own and seen through the globe: refracted by the water-filled sphere (a little
// differently for red, green and blue, so the edges fringe), with the room reflected in the glass. Inside, 65 000 flakes
// hang in thick liquid. The globe stands still, its snow settled, until you shake it: grab it and move the mouse back and
// forth. It tilts with your hand and rocks back on its base when you let go; the liquid swirls the way you shook it, the
// snow lifts off the ground and roofs, and settles slowly back onto them. It opens just after a shake, snow still flying.
// The camera walks slowly round the globe, once a loop.
const LOOP = 32, S = 256, GY = -0.42
const f = x => x.toFixed(4), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const gy = (x, z) => GY + 0.14 * (1 - Math.min(1, (x * x + z * z) / 0.81))
const GYS = `float gy(vec2 p){ return ${f(GY)} + .14 * (1. - min(1., dot(p, p) / .81)); }`
const HOUSES = [{ x: -0.34, z: 0.06, w: 0.22, d: 0.16, h: 0.14, rot: 0.3, roof: 'gable' }, { x: 0.2, z: -0.26, w: 0.15, d: 0.15, h: 0.24, rot: -0.4, roof: 'tower' }, { x: 0.32, z: 0.24, w: 0.24, d: 0.14, h: 0.12, rot: 1.2, roof: 'gable' }, { x: -0.08, z: -0.48, w: 0.14, d: 0.2, h: 0.14, rot: 0.15, roof: 'steeple' }]

go('snow globe', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.15)), (scene.environmentIntensity = 0.05)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3), haze = new THREE.Color(C.haze)

  // ---- the village, in its own scene (rendered to a texture, then seen through the glass)
  const inner = new THREE.Scene(), village = new THREE.Group()
  inner.add(village)
  const moon = new THREE.DirectionalLight(C.haze, 0.35); moon.position.set(-2, 3, 1.5), inner.add(moon), inner.add(new THREE.HemisphereLight(C.haze, C.bg, 0.15))
  const snowM = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).lerp(haze, 0.15).multiplyScalar(0.8), roughness: 0.85 })
  const plaster = new THREE.MeshStandardMaterial({ color: 0x8a8076, roughness: 0.9 }), timber = new THREE.MeshStandardMaterial({ color: 0x3b2a1f, roughness: 0.8 }), roofM = new THREE.MeshStandardMaterial({ color: 0x3d2f2c, roughness: 0.7 })
  const glow = new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(1.4) })
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z), (m.castShadow = cast), (m.receiveShadow = true), parent.add(m); return m }

  // the ground: a snowy mound filling the bottom of the globe
  const mound = new THREE.LatheGeometry(Array.from({ length: 40 }, (_, i) => { const r = (i / 39) * 0.93; return new THREE.Vector2(r, gy(r, 0)) }), 96)
  add(village, mound, snowM, 0, 0, 0, false)

  // a house: four walls with real window openings (so the light gets out only through them), glazing bars, glowing panes,
  // a door, a roof with snow on it, a chimney; the light inside
  const LP = []
  const facade = (w, h, wins) => {
    const s = new THREE.Shape(); s.moveTo(-w / 2, 0), s.lineTo(w / 2, 0), s.lineTo(w / 2, h), s.lineTo(-w / 2, h), s.closePath()
    for (const [cx, cy, ww, hh] of wins) { const p = new THREE.Path(); p.moveTo(cx - ww / 2, cy - hh / 2), p.lineTo(cx + ww / 2, cy - hh / 2), p.lineTo(cx + ww / 2, cy + hh / 2), p.lineTo(cx - ww / 2, cy + hh / 2), p.closePath(), s.holes.push(p) }
    return new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false })
  }
  HOUSES.forEach(Hs => {
    const g = new THREE.Group(), { w, d, h } = Hs, y0 = gy(Hs.x, Hs.z) - 0.01
    g.position.set(Hs.x, y0, Hs.z), (g.rotation.y = Hs.rot), village.add(g)
    const winH = Math.min(0.05, h * 0.3), winW = 0.035, wy = h * 0.55
    const walls = [[w, [0, 0, d / 2], 0, [[-w * 0.25, wy, winW, winH], [w * 0.25, wy, winW, winH]]], [w, [0, 0, -d / 2 - 0.008], 0, [[0, wy, winW, winH]]], [d, [w / 2, 0, 0], Math.PI / 2, [[0, wy, winW, winH]]], [d, [-w / 2, 0, 0], -Math.PI / 2, h > 0.2 ? [[0, wy, winW, winH], [0, wy + 0.08, winW, winH]] : [[0, wy, winW, winH]]]]
    for (const [ww, pos, ry, wins] of walls) {
      const f = new THREE.Group(); f.position.set(...pos), (f.rotation.y = ry), g.add(f)
      add(f, facade(ww, h, wins), plaster, 0, 0, -0.004)
      for (const [cx, cy, a, b] of wins) {
        add(f, new THREE.PlaneGeometry(a, b), glow, cx, cy, 0, false)
        add(f, new THREE.BoxGeometry(0.004, b, 0.006), timber, cx, cy, 0.002), add(f, new THREE.BoxGeometry(a, 0.004, 0.006), timber, cx, cy, 0.002) // glazing bars
        add(f, new THREE.BoxGeometry(a + 0.012, 0.006, 0.014), snowM, cx, cy - b / 2 - 0.003, 0.006) // snow on the sill
      }
    }
    add(g, new THREE.BoxGeometry(0.035, 0.06, 0.006), timber, 0, 0.03, d / 2 + 0.006) // door
    add(g, new THREE.BoxGeometry(w, 0.006, d), plaster, 0, h, 0) // ceiling, so the light stays in
    if (Hs.roof === 'gable' || Hs.roof === 'steeple') {
      const rs = new THREE.Shape(); rs.moveTo(-w / 2 - 0.025, 0), rs.lineTo(w / 2 + 0.025, 0), rs.lineTo(0, w * 0.5), rs.closePath()
      add(g, new THREE.ExtrudeGeometry(rs, { depth: d + 0.04, bevelEnabled: false }), roofM, 0, h, -d / 2 - 0.02)
      const ss = new THREE.Shape(); ss.moveTo(-w / 2 - 0.03, 0.012), ss.lineTo(w / 2 + 0.03, 0.012), ss.lineTo(0, w * 0.5 + 0.02), ss.closePath()
      add(g, new THREE.ExtrudeGeometry(ss, { depth: d + 0.05, bevelEnabled: false }), snowM, 0, h + 0.004, -d / 2 - 0.025)
      add(g, new THREE.BoxGeometry(0.025, 0.07, 0.025), plaster, w * 0.22, h + w * 0.3, -d * 0.2), add(g, new THREE.BoxGeometry(0.032, 0.01, 0.032), snowM, w * 0.22, h + w * 0.3 + 0.038, -d * 0.2)
      if (Hs.roof === 'steeple') add(g, new THREE.ConeGeometry(0.035, 0.2, 4), roofM, 0, h + w * 0.5 + 0.08, d * 0.3), add(g, new THREE.BoxGeometry(0.05, 0.08, 0.05), plaster, 0, h + w * 0.5 - 0.01, d * 0.3)
    } else {
      add(g, new THREE.ConeGeometry(w * 0.82, 0.16, 4).rotateY(Math.PI / 4), roofM, 0, h + 0.08, 0), add(g, new THREE.ConeGeometry(w * 0.6, 0.1, 4).rotateY(Math.PI / 4), snowM, 0, h + 0.1, 0)
    }
    const light = new THREE.PointLight(lc, 0.32, 0, 2)
    light.position.set(0, h * 0.5, 0), (light.castShadow = true), light.shadow.mapSize.set(512, 512), (light.shadow.bias = -0.002), (light.shadow.camera.near = 0.01), g.add(light)
    LP.push(V()), (Hs.light = light)
  })
  // firs (low, faceted, snow on the tiers) and a fence
  const firM = new THREE.MeshStandardMaterial({ color: 0x1f3326, roughness: 0.8, flatShading: true })
  for (let i = 0; i < 16; i++) {
    let x, z
    do { const a = R(TAU), r = R(0.25, 0.8); x = Math.cos(a) * r, (z = Math.sin(a) * r) } while (HOUSES.some(h => Math.hypot(h.x - x, h.z - z) < 0.2))
    const t = new THREE.Group(), s = R(0.7, 1.2); t.position.set(x, gy(x, z), z), t.scale.setScalar(s), village.add(t)
    add(t, new THREE.CylinderGeometry(0.008, 0.01, 0.04, 5), timber, 0, 0.02)
    for (let k = 0; k < 3; k++) { add(t, new THREE.ConeGeometry(0.07 - k * 0.018, 0.09, 7), firM, 0, 0.07 + k * 0.05); add(t, new THREE.ConeGeometry(0.05 - k * 0.014, 0.035, 7), snowM, 0, 0.1 + k * 0.05) }
  }
  for (let i = 0; i < 14; i++) { const a = -0.6 + i * 0.09, r = 0.62, x = Math.cos(a) * r, z = Math.sin(a) * r; add(village, new THREE.BoxGeometry(0.008, 0.05, 0.008), timber, x, gy(x, z) + 0.02, z); if (i) add(village, new THREE.BoxGeometry(0.006, 0.006, 0.06).lookAt(V(-Math.sin(a), 0, Math.cos(a))), timber, x, gy(x, z) + 0.035, z) }

  // the snow: hanging in thick liquid; falling slowly (w < 0), or lying where it came down (w ≥ 0) until stirred up
  const gpu = new GPUComputationRenderer(S, S, renderer), p0 = gpu.createTexture(), v0 = gpu.createTexture()
  for (let i = 0; i < S * S; i++) { let x, y, z; do { x = R(-0.9, 0.9), (y = R(-0.4, 0.9)), (z = R(-0.9, 0.9)) } while (x * x + y * y + z * z > 0.85); p0.image.data.set([x, y, z, -1], i * 4) }
  const HB = `uniform vec4 hb[${HOUSES.length}];`
  const CURL = noise + `vec3 curl(vec3 p){ const float e = .1; vec3 dx = vec3(e, 0., 0.), dy = vec3(0., e, 0.), dz = vec3(0., 0., e), o1 = vec3(31.4, 7.7, 19.1), o2 = vec3(-12.3, 41.9, 3.3);
    return vec3(snoise(p + o2 + dy) - snoise(p + o2 - dy) - snoise(p + o1 + dz) + snoise(p + o1 - dz), snoise(p + dz) - snoise(p - dz) - snoise(p + o2 + dx) + snoise(p + o2 - dx), snoise(p + o1 + dx) - snoise(p + o1 - dx) - snoise(p + dy) + snoise(p - dy)) / (2. * e); }`
  const posVar = gpu.addVariable('tP', GYS + HB + `
    uniform float dt, shake, time;
    float hs(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(tP, uv); vec3 v = texture2D(tV, uv).xyz, p = P.xyz; float w = P.w;
      if (w >= 0.) { w += dt; if (hs(uv + fract(time * 7.13)) < shake * dt * 5.) { w = -1.; p.y += .015; } }
      else {
        p += v * dt;
        float g = gy(p.xz); if (p.y < g) { p.y = g + .003; w = 0.; }
        for (int i = 0; i < ${HOUSES.length}; i++) { vec4 h = hb[i]; if (distance(p.xz, h.xy) < h.z && p.y < h.w && p.y > h.w - .08) { p.y = h.w + .003; w = 0.; } }
        float l = length(p); if (l > .95) p *= .95 / l;
      }
      gl_FragColor = vec4(p, w);
    }`, p0)
  const velVar = gpu.addVariable('tV', CURL + `
    uniform float dt, shake, time; uniform vec3 swirl;
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(tP, uv); vec3 v = texture2D(tV, uv).xyz, p = P.xyz;
      if (P.w >= 0.) { gl_FragColor = vec4(0., .3 * shake, 0., 1.); return; }
      vec3 u = (curl(p * 1.7 + vec3(0., time * .12, 0.)) * .55 + cross(swirl, p) * 1.2) * shake;    // the liquid, stirred by the shake
      v += (u - v) * 2.5 * dt; v.y -= .3 * dt;                                                     // syrupy drag; slow sinking
      if (length(p) > .94) v -= max(dot(v, normalize(p)), 0.) * normalize(p) * 1.5;                 // the glass
      gl_FragColor = vec4(v, 1.);
    }`, v0)
  gpu.setVariableDependencies(posVar, [posVar, velVar]), gpu.setVariableDependencies(velVar, [posVar, velVar])
  const PU = posVar.material.uniforms, VU = velVar.material.uniforms, hb = HOUSES.map(h => new THREE.Vector4(h.x, h.z, Math.max(h.w, h.d) * 0.62, gy(h.x, h.z) + h.h + (h.roof === 'tower' ? 0.12 : h.w * 0.3)))
  Object.assign(PU, { dt: { value: 0 }, shake: { value: 0 }, time: { value: 0 }, hb: { value: hb } })
  Object.assign(VU, { dt: PU.dt, shake: PU.shake, time: PU.time, swirl: { value: V(0, 1, 0) } })
  const err = gpu.init()
  if (err) throw new Error(err)
  const ref = new Float32Array(S * S * 2), rnd = new Float32Array(S * S)
  for (let i = 0; i < S * S; i++) ref.set([((i % S) + 0.5) / S, (Math.floor(i / S) + 0.5) / S], i * 2), (rnd[i] = R())
  const FU = { ...U, tP: { value: null }, LP: { value: LP }, lc: { value: lc }, simt: PU.time }
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(S * S * 3), 3)).setAttribute('ref', new THREE.BufferAttribute(ref, 2)).setAttribute('rnd', new THREE.BufferAttribute(rnd, 1)), new THREE.ShaderMaterial({
    uniforms: FU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform sampler2D tP; uniform vec3 LP[${HOUSES.length}], lc, haze, ink; uniform vec2 res; uniform float simt; attribute vec2 ref; attribute float rnd; varying vec3 vC;
      void main(){
        vec4 P = texture2D(tP, ref); vec3 wp = (modelMatrix * vec4(P.xyz, 1.)).xyz; float lit = 0.;
        for (int i = 0; i < ${HOUSES.length}; i++) { vec3 d = wp - LP[i]; lit += 1. / (1. + dot(d, d) * 60.); }
        float glint = pow(abs(sin(simt * (1. + rnd * 3.) + rnd * 40.)), 10.);
        vC = (lc * lit * (.3 + 1.6 * glint) + haze * .06 + ink * .03) * (P.w >= 0. ? .28 : 1.);
        vec4 mv = viewMatrix * vec4(wp, 1.); gl_PointSize = (1. + 1.6 * rnd) * res.y / 900. * 3.2 / -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .15, r), 1.); }',
  }))
  flakes.frustumCulled = false, village.add(flakes)

  // ---- the room: a table, a wall, the globe's turned base, and the glass
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.5 })
  wood.onBeforeCompile = s => {
    Object.assign(s.uniforms, { lcT: { value: lc } })
    s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'uniform vec3 lcT; varying vec3 vWp;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float fz = vWp.z + snoise(vec3(vWp.xz * vec2(.12, .5), 2.)) * .45, ring = fract(fz * 6.5 + snoise(vec3(vWp.xz * .8, 5.)) * .15);
      float g = smoothstep(0., .12, ring) * smoothstep(1., .55, ring) * .5 + snoise(vec3(vWp.x * 1.5, vWp.z * 45., 0.)) * .12 + .5;
      diffuseColor.rgb *= .55 + .6 * g;`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lcT * diffuseColor.rgb * .5 * exp(-length(vWp.xz) * 1.6);') // the village's glow, spilling through the glass
  }
  const room = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z), (m.receiveShadow = true), scene.add(m); return m }
  room(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), wood, 0, -1.32, 0)
  room(new THREE.PlaneGeometry(30, 12), new THREE.MeshStandardMaterial({ color: haze.clone().lerp(new THREE.Color(0x666666), 0.6).multiplyScalar(0.3), roughness: 0.95 }), 0, 4, -5)
  const globe = new THREE.Group(); scene.add(globe)
  const base = new THREE.LatheGeometry([[0, -1.32], [1.05, -1.32], [1.08, -1.28], [1.02, -1.22], [0.96, -1.06], [0.98, -1.0], [0.9, -0.93], [0.82, -0.9], [0, -0.9]].map(([x, y]) => new THREE.Vector2(x, y)), 128)
  const bm = new THREE.Mesh(base, new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.3 })); bm.castShadow = true, globe.add(bm)
  globe.add(new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.025, 10, 96).rotateX(Math.PI / 2).translate(0, -0.92, 0), new THREE.MeshStandardMaterial({ color: 0xb8924e, metalness: 1, roughness: 0.3 })))
  const rt = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, samples: 4 })
  const GU = { ...U, tIn: { value: rt.texture }, lc: { value: lc }, bgc: { value: new THREE.Color(C.bg) }, proj: { value: camera.projectionMatrix } }
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), new THREE.ShaderMaterial({
    uniforms: GU,
    vertexShader: 'varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D tIn; uniform vec3 haze, ink, lc, bgc; uniform mat4 proj; varying vec3 vW, vN;
      vec3 room(vec3 r){ return bgc + haze * .07 * smoothstep(-.3, .8, r.y) + ink * (pow(max(dot(r, normalize(vec3(-.55, .45, .7))), 0.), 90.) * 1.4 + pow(max(dot(r, normalize(vec3(.7, .2, .7))), 0.), 300.) * .6); }
      void main(){
        vec3 v = normalize(vW - cameraPosition), n = normalize(vN); float c = clamp(-dot(v, n), 0., 1.);
        vec3 col; vec3 back = bgc * 1.3 + haze * .03;
        for (int k = 0; k < 3; k++) {                                  // the water bends each colour a little differently
          vec3 t = refract(v, n, 1. / (1.33 + float(k) * .005)), q = vW + t * .95;
          vec4 cl = proj * viewMatrix * vec4(q, 1.); vec4 s = texture2D(tIn, cl.xy / cl.w * .5 + .5);
          col[k] = mix(back[k], s[k], clamp(s.a, 0., 1.));
        }
        float F = .04 + .96 * pow(1. - c, 5.);
        col *= mix(1., .55, pow(1. - c, 2.));                         // light lost at the rim
        gl_FragColor = vec4(col * (1. - F) + room(reflect(v, n)) * F + room(reflect(v, n)) * .04, 1.);
      }`,
  }))
  globe.add(glass)

  // the shake. Live, the globe is still until you shake it: press on it and move the mouse back and forth; every movement
  // stirs the liquid (energy that dies away slowly) and tilts the globe, which springs back and rocks when you let go.
  // Recorded, it is shaken once near the start of the loop.
  let last = 0, simT = 0, energy = 0, held = false
  const tilt = new THREE.Vector2(), tv = new THREE.Vector2(), aim = new THREE.Vector2(), at = new THREE.Vector2(), down = new THREE.Vector2()
  const ray = new THREE.Raycaster(), sph = new THREE.Sphere(V(), 1)
  if (!REC) {
    addEventListener('pointerdown', () => { ray.setFromCamera(pointer, camera); if (ray.ray.intersectsSphere(sph)) (held = true), down.copy(pointer), at.copy(pointer), (energy += 0.15), tv.x += pointer.x > 0 ? -0.6 : 0.6 })
    addEventListener('pointermove', () => {
      if (!held) return
      const dx = pointer.x - at.x, dy = pointer.y - at.y, m = Math.hypot(dx, dy)
      energy = Math.min(1.4, energy + m * 2.2)
      if (m > 1e-3) VU.swirl.value.lerp(V(-dy, dx > 0 ? -1 : 1, 0).normalize(), Math.min(1, m * 4)).normalize() // the liquid turns the way it was shaken
      at.copy(pointer)
    })
    addEventListener('pointerup', () => (held = false))
  }
  const recShake = p => { const s = (p * LOOP - 0.4 + LOOP) % LOOP; return Math.exp(-s * 0.35) * (s < LOOP - 0.5 ? 1 : 0) }
  const recWobble = p => { const s = (p * LOOP - 0.4 + LOOP) % LOOP; return 0.06 * Math.exp(-s * 1.6) * Math.sin(s * 9) }
  const advance = (p, dt) => {
    simT += dt, (PU.dt.value = dt), (PU.time.value = simT)
    if (REC) PU.shake.value = recShake(p)
    else {
      aim.set(held ? THREE.MathUtils.clamp((pointer.x - down.x) * -0.45, -0.28, 0.28) : 0, held ? THREE.MathUtils.clamp((pointer.y - down.y) * -0.3, -0.2, 0.2) : 0)
      tv.addScaledVector(tilt.clone().sub(aim), -60 * dt).multiplyScalar(Math.exp(-dt * 2.2)), tilt.addScaledVector(tv, dt) // a spring, lightly damped: it rocks
      energy *= Math.exp(-dt * 0.35), (PU.shake.value = Math.min(1.2, energy))
    }
    gpu.compute()
  }
  // live: let the snow settle completely first; recorded: run a whole loop, so the video loops
  for (let i = 0; i < (REC ? LOOP : 22) * 60; i++) advance(REC ? i / 60 / LOOP : 0, 1 / 60)
  if (!REC) { energy = 1.3, VU.swirl.value.set(0.3, 1, 0.2).normalize(), (tv.x = 0.9); for (let i = 0; i < 90; i++) advance(0, 1 / 60) } // open mid-shake: the snow already up
  const prevC = new THREE.Color()
  return (t, p) => {
    // the camera walks round the globe, once a loop, rising and dipping a little
    const ca0 = p * TAU, cr = 4.65 * Math.max(1, 1 / camera.aspect)
    camera.position.set(Math.sin(ca0) * cr, 0.55 + Math.sin(ca0 * 2) * 0.18, Math.cos(ca0) * cr), camera.lookAt(0, -0.05, 0)
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (dt > 0) advance(p, dt)
    if (REC) globe.rotation.set(0, 0, recWobble(p))
    else globe.rotation.set(tilt.y, 0, tilt.x)
    village.rotation.copy(globe.rotation)
    HOUSES.forEach((h, i) => { const k = 1 + Math.sin(p * TAU * 9 + i * 2) * 0.05; h.light.intensity = 0.32 * k; village.updateMatrixWorld(true), h.light.getWorldPosition(LP[i]) })
    FU.tP.value = gpu.getCurrentRenderTarget(posVar).texture
    // render the village (and its snow) as the camera sees it, for the glass to bend
    const ca = renderer.getClearAlpha(); renderer.getClearColor(prevC)
    renderer.setRenderTarget(rt), renderer.setClearColor(0x000000, 0), renderer.clear(), renderer.render(inner, camera), renderer.setRenderTarget(null), renderer.setClearColor(prevC, ca)
  }
}, { loop: LOOP, eye: [0, 0.5, 4.6], fog: 0.02, bloom: 0.6, blend: 3, drift: 0, parallax: 0 })
