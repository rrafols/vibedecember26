// b · hoarfrost: the clearest, coldest night of the year, every blade grown a rime of needles. Twenty candles in jam jars:
// a path of them across the white lawn to the washing line, and a cluster in the grass behind it, so the linen glows from
// below, warm, its hems dark. A low moon behind throws the cloth's long shadows forward over the frost; diamond dust
// hangs in the air, catching the flames. The flames lean in the wind — the same wind that combs the grass — and gutter in
// the gusts you make, and come back. Day 20, twenty lights: the candles.
import { go, THREE, U, TAU, REC } from '../../lib/stage.js'
import { V, rr, seed, hash, clamp, smooth, halo } from './kit.js'
import { meadow, lit, LP, LC, NL, wind, NOISE } from './meadow.js'

const LOOP = 60
seed(311)
// where the jars stand: a path from the front corner up to the line, in pairs, and seven in the grass behind the cloths
const JARS = []
for (let k = 0; k < 13; k++) {
  const s = k / 12, side = k % 2 ? 1 : -1
  const cx = -0.78 + 1.35 * s + 0.22 * Math.sin(s * 3.6), cz = 0.98 - 1.08 * s, tx = 1.35 + 0.22 * 3.6 * Math.cos(s * 3.6), tz = -1.08, tl = Math.hypot(tx, tz)
  JARS.push([cx + (-tz / tl) * side * 0.11 + rr(-0.02, 0.02), cz + (tx / tl) * side * 0.11 + rr(-0.02, 0.02)])
}
for (const x of [-0.74, -0.5, -0.28, -0.04, 0.2, 0.44, 0.63]) JARS.push([x + rr(-0.04, 0.04), -0.58 + rr(-0.1, 0.06)])
const JR = 0.034, JH = 0.085

go('hoarfrost', ({ scene, camera, renderer }) => {
  const m = meadow({ scene, camera, renderer }, {
    loop: LOOP, frost: 1, breeze: 1.1, flakes: 700, flakeSize: 0.006, flakeAmb: 0x3a4060,
    exclude: (x, z) => JARS.some(([a, b]) => (x - a) ** 2 + (z - b) ** 2 < 0.05 * 0.05),
    key: { pos: V(1.0, 2.0, -4.0), color: 0xa8b0ff, intensity: 30, angle: 0.55 },
    hemi: [0x40487a, 0x262a2a, 0.42], ground: [0x3b4026, 0x14170d], bokeh: 0xd8e0ff,
    gusts: [[4, -2, 1.5, 1.6, -1.4, 1.1, 6], [13, 1.9, 0.9, -1.8, -0.3, 0.9, 7], [28, -0.4, 2, 0.2, -2, 0.8, 7.5], [42, 2, -1, -2, 1.6, 1.3, 5.5], [52.5, -1.8, -0.6, 1.8, 0.8, 0.9, 6.5]],
    pulls: [[18, 20.2, 'S', 3, -1, [-0.3, 0.3, 0.5]], [33, 35, 'B', 0, -1, [0.1, 0.25, 0.45]], [46.5, 48, 'A', -1, -1, [0.2, 0.15, 0.4]]],
  })

  // the jars: frosted glass (rime on the outside where the breath of the flame doesn't reach), a stub of candle, a flame
  const jarM = lit(new THREE.MeshStandardMaterial({ color: 0xdde6ff, roughness: 0.25, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }), {
    key: 'jar', trans: 1.4, wrap: 0.6, spec: [60, 0.6],
    frag: s => s.replace('#include <color_fragment>', `#include <color_fragment>
      { float fr = smoothstep(.45, .75, vn(vWP * 140.) * .6 + vn(vWP * 600.) * .4) * smoothstep(.03, .085, vWP.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .94, 1.), fr); diffuseColor.a = mix(diffuseColor.a, .8, fr); }`),
  })
  const jarG = new THREE.LatheGeometry([[0.0, 0], [JR * 0.92, 0], [JR, 0.006], [JR, JH - 0.012], [JR * 0.86, JH - 0.006], [JR * 0.9, JH]].map(([x, y]) => new THREE.Vector2(x, y)), 24)
  const jars = new THREE.InstancedMesh(jarG, jarM, NL); jars.renderOrder = 2
  const wax = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.022, 0.023, 1, 18).translate(0, 0.5, 0), lit(new THREE.MeshStandardMaterial({ color: 0xf2e6d0, roughness: 0.6 }), { key: 'wax', trans: 1.2, wrap: 0.8 }), NL)
  const mm = new THREE.Matrix4()
  const WAX = JARS.map((_, k) => 0.018 + 0.03 * hash(k * 3.3))
  JARS.forEach(([x, z], k) => {
    jars.setMatrixAt(k, mm.compose(V(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, k * 1.7, 0)), V(1, 0.85 + 0.3 * hash(k), 1)))
    wax.setMatrixAt(k, mm.compose(V(x, 0.004, z), new THREE.Quaternion(), V(1, WAX[k], 1)))
  })
  jars.castShadow = false, (wax.castShadow = true), scene.add(jars, wax)

  // the flames: a teardrop, hot white at the root and a blue skirt, leaning with the wind; a soft glow round each
  const flameG = new THREE.LatheGeometry(Array.from({ length: 12 }, (_, i) => { const t = i / 11; return new THREE.Vector2(Math.sin(Math.PI * Math.pow(t, 0.7)) * 0.0055 * (1 - t * 0.3), t * 0.03) }), 12)
  const flameM = new THREE.ShaderMaterial({
    uniforms: { t: U.time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying float vY; varying vec3 vN, vV; void main(){ vY = position.y / .03; vec4 w = modelMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying float vY; varying vec3 vN, vV; void main(){ float r = abs(dot(normalize(vN), vV)); float core = pow(r, 1.5);
      vec3 c = mix(vec3(.25, .4, 1.) * .6, vec3(1., .55, .18), smoothstep(.06, .25, vY)); c = mix(c, vec3(1., .9, .7), core * smoothstep(.1, .5, vY) * (1. - smoothstep(.6, 1., vY)));
      gl_FragColor = vec4(c * (2.2 + 2. * core) * (1. - smoothstep(.7, 1., vY)), 1.); }`,
  })
  const flames = JARS.map(() => { const f = new THREE.Mesh(flameG, flameM); scene.add(f); return f })
  const warm = new THREE.Color(1, 0.58, 0.26)
  const halos = JARS.map(() => { const h = halo(warm, 0.07, 0.4); scene.add(h); return h })
  // each flame's state: lean (follows the wind, lagging), and gutter (how far the gusts have knocked it down)
  const S = JARS.map(() => ({ lx: 0, lz: 0, g: 0 })), w = [0, 0], up = V(0, 1, 0), q = new THREE.Quaternion(), dir = V()

  return (t, p) => {
    m.update(t, p)
    const dt = 1 / 60
    JARS.forEach(([x, z], k) => {
      const s = S[k]; wind(x, z, w)
      const sp = Math.hypot(w[0], w[1]), shelter = 0.22 // the jar takes most of the wind
      s.lx += (w[0] * shelter - s.lx) * 0.15, (s.lz += (w[1] * shelter - s.lz) * 0.15)
      s.g = Math.max(s.g * 0.985, smooth((sp - 2.2) / 3)) // gutters in a gust, recovers over a few seconds
      const fl = 0.86 + 0.08 * Math.sin(t * 9.1 + k * 2.3) + 0.06 * Math.sin(t * 23.7 + k * 5.1) + 0.05 * (hash(Math.floor(t * 14) + k * 17) - 0.5)
      const I = fl * (1 - 0.7 * s.g), wob = 0.08 * Math.sin(t * 11 + k) * (0.3 + s.g)
      const y0 = 0.004 + WAX[k] + 0.004
      dir.set(s.lx + wob, 1, s.lz + 0.6 * wob).normalize(), q.setFromUnitVectors(up, dir)
      flames[k].position.set(x, y0, z), flames[k].quaternion.copy(q), flames[k].scale.set(1, 0.6 + 0.5 * I, 1)
      const fp = V(x, y0 + 0.012, z).addScaledVector(dir, 0.004)
      halos[k].position.copy(fp), (halos[k].material.opacity = 0.3 * I)
      LP[k].set(fp.x, fp.y, fp.z, 0.022 * I), LC[k].copy(warm)
    })
  }
}, { loop: LOOP, blend: 1.5, parallax: 0, drift: 0, bloom: 0.45, fog: 0.02, poster: 0.3 })
