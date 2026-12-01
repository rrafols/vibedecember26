import { go, THREE, C, U, R, TAU, noise, pointer } from '../../lib/stage.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// b · wick: one candle on a wooden table: a copper wick, so the flame burns green (copper salts colour a flame green).
// The pillar has burnt unevenly: a deep notch in its rim lets a fan of light out across the table, and everywhere else
// the rim shades the table, as a real pillar candle does. Wax has run down its sides into a pool. The light reaches into
// the wax (a subsurface glow) and casts soft shadows from pine cones and a sprig of fir. The flame is raymarched volume
// along a chain of points pushed by draughts and buoyancy; a thread of smoke rises from it. Sweep the mouse past it.
const LOOP = 10, TOP = 0.3, BASE = -1.0, RAD = 0.5
const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const vn = (x, y, z = 0) => { // value noise, -1..1
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), L = (a, b, t) => a + (b - a) * t
  return L(L(L(hash(X, Y, Z), hash(X + 1, Y, Z), u), L(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), L(L(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), L(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1
}
const around = (a, f, seed) => vn(Math.cos(a) * f + 7, Math.sin(a) * f + 3, seed) // noise that wraps around the candle
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const NOTCH = 2.2 // toward the camera, on the left
const sag = a => { const d = Math.atan2(Math.sin(a - NOTCH), Math.cos(a - NOTCH)); return 0.24 * Math.exp(-(d * d) / 0.25) + 0.06 * Math.max(0, around(a, 1.3, 5) + 0.2) + 0.012 * around(a, 5, 9) }
const lipY = a => TOP - sag(a)

go('wick', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFSoftShadowMap)
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.08)), (scene.environmentIntensity = 0.02) // the room is lit by the candle alone

  const glow = { value: 1 }, flamePos = new THREE.Vector3(0, TOP + 0.14, 0), lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.35)
  const waxMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xe9e2d2).lerp(new THREE.Color(C.ink), 0.3).multiplyScalar(0.7), roughness: 0.42 })
  waxMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { fl: { value: flamePos }, lc: { value: lc }, glow })
    s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = 'uniform vec3 fl, lc; uniform float glow; varying vec3 vWp;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\nfloat dl = distance(vWp, fl); totalEmissiveRadiance += lc * glow * (exp(-dl * 5.) * .8 + exp(-dl * 1.7) * .05);') // light scattered inside the wax
  }
  const add = (geo, mat = waxMat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; scene.add(m); return m }

  // the pillar: a lathe, then melted: the rim sags (deeply at the notch), the walls are hand-dipped uneven
  const prof = []
  for (let i = 0; i <= 16; i++) { const r = 0.44 * (i / 16); prof.push([r, TOP - 0.1 + 0.09 * (r / 0.44) ** 3]) }
  prof.push([0.465, TOP + 0.005], [0.49, TOP - 0.005], [0.5, TOP - 0.04])
  for (let i = 1; i <= 48; i++) prof.push([0.5, TOP - 0.04 - (TOP - 0.04 - BASE) * (i / 48) ** 1.2])
  prof.reverse() // a lathe's profile runs bottom to top, or its faces point inward
  let body = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 220)
  const P = body.attributes.position
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x)
    const ny = y - sag(a) * (r / RAD) ** 2 * sstep(TOP - 0.45, TOP, y)
    const nr = r * (1 + (0.014 * around(a, 3, y * 3) + 0.005 * around(a, 11, y * 14)) * sstep(0.35, 0.5, r) - 0.03 * sstep(TOP - 0.3, TOP, y) * sstep(0.4, 0.5, r))
    P.setXYZ(i, Math.cos(a) * nr, ny, Math.sin(a) * nr)
  }
  body.deleteAttribute('normal'), body.deleteAttribute('uv')
  body = mergeVertices(body), body.computeVertexNormals()
  add(body)

  // drips: tubes hugging the wall from the rim down, thinning, each ending in a bead; the long ones run into the pool
  for (let k = 0; k < 13; k++) {
    let a0 = R(TAU)
    for (let j = 0; j < 3; j++) { const b = R(TAU); if (sag(b) > sag(a0)) a0 = b } // wax runs where the rim is lowest
    const y0 = lipY(a0), yEnd = Math.max(BASE + 0.015, y0 - 0.1 - R(0.1, 1.2) * (0.4 + sag(a0) * 4))
    const pts = [[0.43, y0 + 0.005, a0], [0.485, y0 - 0.012, a0], [0.507, y0 - 0.06, a0]]
    for (let i = 1; i <= 14; i++) { const s = i / 14; pts.push([0.507, y0 - 0.06 + (yEnd - y0 + 0.06) * s, a0 + 0.06 * vn(k * 3.1, s * 2.5, 2)]) }
    if (yEnd <= BASE + 0.02) pts.push([0.56, BASE + 0.01, pts.at(-1)[2]])
    const curve = new THREE.CatmullRomCurve3(pts.map(([r, y, a]) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)))
    const TS = 64, RS = 10, tube = new THREE.TubeGeometry(curve, TS, 1, RS), tp = tube.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3()
    for (let i = 0; i <= TS; i++) {
      const s = i / TS, rad = 0.024 * (1 - 0.45 * s) * (0.75 + 0.25 * (vn(k, s * 5, 4) + 1)) + 0.016 * Math.exp(-(((1 - s) / 0.07) ** 2))
      curve.getPointAt(s, c)
      for (let j = 0; j <= RS; j++) { const n = i * (RS + 1) + j; v.fromBufferAttribute(tp, n).sub(c).multiplyScalar(rad).add(c), tp.setXYZ(n, v.x, v.y, v.z) }
    }
    tube.computeVertexNormals(), add(tube)
    const bead = add(new THREE.SphereGeometry(0.03, 16, 10)); bead.position.copy(curve.getPointAt(1)), bead.scale.set(1, yEnd <= BASE + 0.02 ? 0.4 : 1.1, 1)
  }

  // the pool at the foot, and a few drops spilled on the table
  const pool = new THREE.Shape()
  for (let i = 0; i <= 160; i++) { const a = (i / 160) * TAU, r = 0.56 + 0.26 * Math.max(0, around(a, 1.4, 13) + 0.15) + 0.03 * around(a, 6, 17); pool[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r) }
  const pg = new THREE.ExtrudeGeometry(pool, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.035, bevelSegments: 4, curveSegments: 4 })
  pg.rotateX(-Math.PI / 2).translate(0, BASE + 0.012, 0), add(pg)
  for (let i = 0; i < 9; i++) { const d = add(new THREE.SphereGeometry(1, 20, 10)), a = R(TAU), r = R(0.95, 1.9), s = R(0.025, 0.06); d.position.set(Math.cos(a) * r, BASE, Math.sin(a) * r), d.scale.set(s, s * 0.3, s * R(0.7, 1.3)) }

  // the wick: a curled, charred thread, its tip a glowing bead
  const wickC = new THREE.CatmullRomCurve3([[0, TOP - 0.12, 0], [0.004, TOP - 0.04, 0], [0.012, TOP + 0.04, 0], [0.03, TOP + 0.1, 0.005], [0.052, TOP + 0.125, 0.012]].map(a => new THREE.Vector3(...a)))
  add(new THREE.TubeGeometry(wickC, 24, 0.011, 8), new THREE.MeshStandardMaterial({ color: 0x080706, roughness: 1 }))
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(C.accent).multiplyScalar(3) }))
  tip.position.copy(wickC.getPointAt(1)), scene.add(tip)

  // the table: dark wood, its grain and sheen from noise
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a5240, roughness: 0.5 })
  wood.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'varying vec3 vWp;\n' + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float fz = vWp.z + snoise(vec3(vWp.xz * vec2(.12, .5), 2.)) * .45, ring = fract(fz * 6.5 + snoise(vec3(vWp.xz * .8, 5.)) * .15);
        float g = smoothstep(0., .12, ring) * smoothstep(1., .55, ring) * .5 + snoise(vec3(vWp.x * 1.5, vWp.z * 45., 0.)) * .12 + .5;
        diffuseColor.rgb *= .55 + .6 * g;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= .75 + .5 * g;')
  }
  const table = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), wood)
  table.position.y = BASE, (table.receiveShadow = true), scene.add(table)

  // pine cones: scales set on a golden-angle spiral (phyllotaxis), each a curled spoon, the lower ones drooping
  const scaleGeo = new THREE.SphereGeometry(1, 12, 8).scale(0.5, 0.16, 0.5).translate(0, 0, 0.5), sgp = scaleGeo.attributes.position
  for (let i = 0; i < sgp.count; i++) sgp.setY(i, sgp.getY(i) + sgp.getZ(i) ** 2 * 0.22)
  scaleGeo.computeVertexNormals()
  const coneMat = new THREE.MeshStandardMaterial({ color: 0x7a5538, roughness: 0.78 })
  const cone = (x, z, yaw, k = 1, n = 120, L = 0.95, Rm = 0.3) => {
    const g = new THREE.Group(), im = new THREE.InstancedMesh(scaleGeo, coneMat, n), m = new THREE.Matrix4(), q = new THREE.Quaternion()
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), rr = Rm * Math.sin(Math.PI * (0.12 + 0.88 * t)) ** 0.7 * (1 - 0.35 * t) + 0.02
      q.setFromEuler(new THREE.Euler(-(-0.35 + 1.25 * t), i * 2.39996, 0, 'YXZ'))
      m.compose(new THREE.Vector3(0, t * L, 0), q, new THREE.Vector3(0.12 + 0.1 * Math.sin(Math.PI * t), 0.25, rr + 0.05)), im.setMatrixAt(i, m)
    }
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, L, 8).translate(0, L / 2, 0), coneMat)
    im.castShadow = im.receiveShadow = core.castShadow = true
    g.add(im, core), g.scale.setScalar(k), g.rotation.set(0, yaw, Math.PI / 2), g.position.set(x, BASE + 0.3 * k, z)
    scene.add(g)
  }
  cone(-2.2, 0.2, 0.4), cone(0.7, 2.5, 2.6, 0.8), cone(2.1, -1.5, -0.8, 1.1)

  // a sprig of fir: a stem, side twigs, and ~2000 needles spiralling round them
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5a4430, roughness: 0.8 }), needleMat = new THREE.MeshStandardMaterial({ color: 0x355a40, roughness: 0.5 })
  const curves = [new THREE.CatmullRomCurve3([[-3.0, 0.9], [-2.4, 1.35], [-1.8, 1.75], [-1.15, 2.25], [-0.6, 2.75]].map(([x, z]) => new THREE.Vector3(x, BASE + 0.07, z)))]
  for (let k = 0; k < 9; k++) {
    const s = 0.08 + (k / 9) * 0.8, o = curves[0].getPointAt(s), tg = curves[0].getTangentAt(s), side = k % 2 ? 1 : -1, len = R(0.35, 0.6) * (1 - s * 0.4)
    const d = new THREE.Vector3(tg.x * 0.6 - tg.z * side * 0.8, 0, tg.z * 0.6 + tg.x * side * 0.8).normalize()
    curves.push(new THREE.CatmullRomCurve3([o, o.clone().addScaledVector(d, len * 0.5).add(new THREE.Vector3(0, 0.02, 0)), o.clone().addScaledVector(d, len).addScaledVector(tg, len * 0.3).add(new THREE.Vector3(0, 0.03, 0))]))
  }
  const needles = []
  curves.forEach((c, ci) => {
    add(new THREE.TubeGeometry(c, 40, ci ? 0.008 : 0.014, 6), stemMat)
    const L = c.getLength()
    for (let l = 0.01; l < L; l += 0.016) for (let j = 0; j < 5; j++) {
      const s = l / L, tg = c.getTangentAt(s), ph = j * 1.2566 + l * 37, side = new THREE.Vector3(0, 1, 0).cross(tg).normalize(), up = tg.clone().cross(side)
      const d = tg.clone().multiplyScalar(0.55).addScaledVector(side, Math.cos(ph)).addScaledVector(up, Math.sin(ph)).normalize()
      d.y = Math.max(d.y, -0.12), d.normalize()
      needles.push([c.getPointAt(s), d, R(0.08, 0.12) * (ci ? 0.85 : 1) * (s > 0.92 ? 0.6 : 1)])
    }
  })
  const nim = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.003, 0.0055, 1, 4).translate(0, 0.5, 0), needleMat, needles.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0)
  needles.forEach(([p, d, l], i) => nim.setMatrixAt(i, m.compose(p, q.setFromUnitVectors(Y, d), new THREE.Vector3(1, l, 1))))
  nim.castShadow = nim.receiveShadow = true, scene.add(nim)

  // the light, with soft shadows; it rides the flame
  const light = new THREE.PointLight(lc, 2.4, 0, 1.25)
  light.castShadow = true, light.shadow.mapSize.set(1024, 1024), (light.shadow.bias = -0.002), (light.shadow.normalBias = 0.02), (light.shadow.camera.near = 0.02)
  scene.add(light)
  // and from behind, a little lilac night through a window: a cool fill and a second, fainter set of shadows
  const night = new THREE.DirectionalLight(C.haze, 0.45)
  night.position.set(5, 6, -7), (night.castShadow = true), night.shadow.mapSize.set(1024, 1024), (night.shadow.bias = -0.001)
  Object.assign(night.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 25 })
  scene.add(night)

  // the flame: a chain of points (verlet), pinned at the wick, pulled up by buoyancy, pushed by draughts
  const NP = 7, base0 = new THREE.Vector3(0.014, TOP + 0.0, 0)
  const sp = Array.from({ length: NP }, (_, i) => base0.clone().add(new THREE.Vector3(0, i * 0.06, 0))), old = sp.map(v => v.clone())
  const sim = (dt, wx, wz, len) => {
    for (let i = 1; i < NP; i++) {
      const p = sp[i], o = old[i], vx = (p.x - o.x) * 0.86, vy = (p.y - o.y) * 0.86, vz = (p.z - o.z) * 0.86, k = (i / NP) * dt * dt
      o.copy(p), p.set(p.x + vx + wx * k, p.y + vy + 9 * dt * dt, p.z + vz + wz * k)
    }
    for (let it = 0; it < 8; it++) for (let i = 1; i < NP; i++) {
      const a = sp[i - 1], b = sp[i], d = b.clone().sub(a), l = d.length(), c = (l - len) / l
      i === 1 ? b.addScaledVector(d, -c) : (a.addScaledVector(d, c / 2), b.addScaledVector(d, -c / 2))
    }
  }
  const FU = { ...U, sp: { value: sp }, flick: glow }
  const flame = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.7), new THREE.ShaderMaterial({
    uniforms: FU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: noise + `
      uniform vec3 sp[${NP}], accent; uniform float phase, flick; varying vec3 vW;
      vec2 turb(vec3 p){   // noise flowing upward, two layers crossfaded so it loops
        float c = fract(phase * 15.), w = 1. - abs(2. * c - 1.); vec3 s = p * vec3(13., 5., 13.);
        vec3 o1 = vec3(0., c * 4., 0.), o2 = vec3(0., fract(c + .5) * 4., 0.);
        return vec2(snoise(s - o1), snoise(s - o1 + 17.)) * w + vec2(snoise(s - o2 + 31.), snoise(s - o2 + 47.)) * (1. - w);
      }
      void main(){
        vec3 rd = normalize(vW - cameraPosition), col = vec3(0.);
        float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453), H = sp[${NP - 1}].y - sp[0].y;
        for (int i = 0; i < 48; i++) {
          vec3 p = vW + rd * (float(i) + j) * .021;
          float s0 = clamp((p.y - sp[0].y) / H, 0., 1.);
          p.xz += turb(p) * .028 * s0 * s0 * flick;
          float d = 9., s = 0.;
          for (int k = 0; k < ${NP - 1}; k++) {
            vec3 pa = p - sp[k], ba = sp[k + 1] - sp[k]; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.), dd = length(pa - ba * h);
            if (dd < d) { d = dd; s = (float(k) + h) / ${(NP - 1).toFixed(1)}; }
          }
          float w = .07 * sin(3.14159 * (.18 + .82 * pow(s, .75))), q = d / max(w, 1e-3);
          float shell = smoothstep(1.05, .8, q) * smoothstep(.3, .85, q);
          float core = smoothstep(.8, .15, q) * smoothstep(.03, .2, s) * smoothstep(.85, .35, s);
          float blue = smoothstep(1.05, .55, q) * smoothstep(.24, .0, s);
          float tip = smoothstep(1., .0, q) * smoothstep(.55, 1., s);
          col += vec3(1., .9, .72) * core * 5. + accent * (shell * 2.4 + tip * 1.4) + vec3(.2, .45, 1.) * blue * 1.8;
        }
        gl_FragColor = vec4(col * .021 * 9. * flick, 1.);
      }`,
  }))
  flame.position.set(0, TOP + 0.33, 0), scene.add(flame)

  // smoke: three threads off the flame's tip, each point the smoke given off a moment ago, so the shapes travel upward
  const NS = 240, sAttr = [], kAttr = []
  for (let k = 0; k < 3; k++) for (let i = 0; i < NS; i++) sAttr.push(i / (NS - 1)), kAttr.push(k)
  const sgeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NS * 9), 3)).setAttribute('s', new THREE.Float32BufferAttribute(sAttr, 1)).setAttribute('k', new THREE.Float32BufferAttribute(kAttr, 1))
  sgeo.setIndex(Array.from({ length: 3 }, (_, k) => Array.from({ length: NS - 1 }, (_, i) => [k * NS + i, k * NS + i + 1]).flat()).flat())
  const SU = { ...U, tip: { value: sp[NP - 1] }, lc: { value: lc }, lean: { value: 0 } }
  const smoke = new THREE.LineSegments(sgeo, new THREE.ShaderMaterial({
    uniforms: SU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float s, k; uniform vec3 tip; uniform float phase, lean; varying float vA;
      void main(){
        float age = s * 6., a = 6.2831853 * (phase - age / ${LOOP}.), sp = age * .05 + age * age * .02;
        vec3 p = tip + vec3(lean * age * .05, .04 + age * .26 + age * age * .012, 0.);
        p.x += sp * (sin(a * 3. + k * 2.1 + age * 1.3) * 1.3 + sin(a * 8. + age * 2.3 + k) * .5);
        p.z += sp * (cos(a * 4. + k * 3.7 + age * 1.1) * 1.3 + sin(a * 5. + age * 1.9) * .4);
        vec3 d = p - tip; vA = smoothstep(0., .04, s) * (1. - s) * (1. - s) * (.15 + 1. / (1. + dot(d, d) * 3.));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `uniform vec3 lc, haze; varying float vA; void main(){ gl_FragColor = vec4(mix(lc, haze, .65) * vA * .26, 1.); }`,
  }))
  smoke.frustumCulled = false, scene.add(smoke)

  // draughts: a slow loop-safe sway, plus whatever the mouse stirs up
  let last = 0, px = 0, push = 0, lean = 0
  const step = (t, p, dt) => {
    const q = p * TAU, len = 0.06 * (1 + 0.07 * Math.sin(q * 13) + 0.05 * Math.sin(q * 29 + 1) + 0.06 * Math.sin(q * 4)) / (1 + Math.abs(push) * 0.15)
    const wx = Math.sin(q * 3) * 1.1 + Math.sin(q * 7 + 1) * 0.5 + push * 9, wz = Math.cos(q * 2) * 0.8 + Math.sin(q * 5) * 0.4
    for (let n = Math.max(1, Math.round(dt * 120)), i = 0; i < n; i++) sim(dt / n, wx, wz, len)
    lean = wx / 9
  }
  for (let i = 0; i < 240; i++) step(0, 0, 1 / 60)
  return (t, p) => {
    const q = p * TAU, dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (pointer.active) push += (pointer.x - px) * 4, (px = pointer.x)
    push *= 0.92
    if (dt > 0) step(t, p, dt)
    const flick = 1 + Math.sin(q * 13) * 0.05 + Math.sin(q * 29 + 1) * 0.04 + Math.sin(q * 3) * 0.04 - Math.min(0.4, Math.abs(push) * 0.2)
    glow.value = flick, (SU.lean.value = lean)
    flamePos.copy(sp[3]), light.position.copy(sp[3]), (light.intensity = 2.4 * flick)
  }
}, { loop: LOOP, eye: [0, 2.6, 8.5], fog: 0.03, bloom: 0.28, drift: 0.5, blend: 0.5 })
