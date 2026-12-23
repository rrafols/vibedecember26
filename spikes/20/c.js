// c · luminarias: it's snowing on the washing. Twenty paper bags ring the square of lawn, each weighted with sand and
// holding a tea light, their walls glowing and a star punched in each so the flame shows through; the snow comes down
// through the light on the same wind that moves the grass and the cloth, settling on the tips. The cold light behind
// (the colour of the solstice air) throws the cloth's shadows over the snowy turf; the bags warm it from the edges, and
// the linen from below. Stroke and the snow swirls with the gust. Day 20, twenty lights: the luminarias.
import { go, THREE, U, TAU, REC, C } from '../../lib/stage.js'
import { V, rr, seed, hash, clamp, smooth, halo } from './kit.js'
import { meadow, lit, LP, LC, NL, wind, HALF, SHIELD } from './meadow.js'

const LOOP = 60
// round the square, 0.13 m in from the cut, evenly by perimeter (the corners get one each)
const BAGS = [], IN = HALF - 0.13, PER = 8 * IN
for (let k = 0; k < NL; k++) {
  let s = ((k + 0.5) / NL) * PER, x, z, a
  if (s < 2 * IN) (x = -IN + s), (z = IN), (a = 0)
  else if ((s -= 2 * IN) < 2 * IN) (x = IN), (z = IN - s), (a = Math.PI / 2)
  else if ((s -= 2 * IN) < 2 * IN) (x = IN - s), (z = -IN), (a = Math.PI)
  else (s -= 2 * IN), (x = -IN), (z = -IN + s), (a = -Math.PI / 2)
  BAGS.push([x + (hash(k * 3.1) - 0.5) * 0.03, z + (hash(k * 5.7) - 0.5) * 0.03, a + (hash(k) - 0.5) * 0.4])
}
const BW = 0.11, BD = 0.08, BH = 0.18

go('luminarias', ({ scene, camera, renderer }) => {
  const haze = new THREE.Color(C.haze); SHIELD.value = 0.22
  const m = meadow({ scene, camera, renderer }, {
    loop: LOOP, frost: 0.15, snowOn: 0.75, breeze: 1.0, flakes: 3200, flakeSize: 0.012, flakeAmb: 0x9098b8,
    exclude: (x, z) => BAGS.some(([a, b]) => Math.abs(x - a) < 0.08 && Math.abs(z - b) < 0.08),
    key: { pos: V(1.5, 3.4, -3.0), color: haze.clone().lerp(new THREE.Color(0xb0b8ff), 0.4).getHex(), intensity: 16, angle: 0.6 },
    hemi: [0x384070, 0x2a2c30, 0.24], ground: [0x3a3f22, 0x14160d], bokeh: 0xd0f0e6,
    gusts: [[6, -2, -1, 1.8, 1.2, 1.0, 6], [17, 1.8, 1.6, -1.6, -1.4, 1.1, 6.5], [29.5, -1.9, 0.6, 1.9, 0.2, 0.9, 7], [44, 0.6, 2, -0.6, -2, 1.0, 6], [55, 2, -0.6, -2, 0.9, 1.2, 5.5]],
    pulls: [[24, 26.5, 'S', 2, -1, [0.38, 0.28, 0.42]], [38, 40.2, 'A', 0, -1, [-0.18, 0.3, 0.45]], [50, 51.5, 'B', -1, -1, [0.12, 0.2, 0.42]]],
  })

  // the bags: four creased walls and a folded cuff, kraft-white paper; a star punched in the face; sand, a tea light
  const bagG = (() => {
    const g = new THREE.CylinderGeometry(0.5, 0.47, 1, 4, 6, true).rotateY(Math.PI / 4).translate(0, 0.5, 0), p = g.attributes.position
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const cr = 0.025 * Math.sin(y * 19 + x * 7) * (1 - Math.abs(Math.abs(x) - Math.abs(z)) * 1.2); p.setXYZ(i, x * (1 + cr), y, z * (1 + cr)) }
    g.computeVertexNormals(); return g
  })()
  const paper = lit(new THREE.MeshStandardMaterial({ color: 0xefe3cc, roughness: 0.9, side: THREE.DoubleSide }), {
    key: 'bag', trans: 2.2, wrap: 0.5, spec: [6, 0.0], noShield: true,
    uniforms: { snowOn: { value: 0.55 } }, fhead: 'uniform float snowOn; varying vec3 vOP;', vhead: 'varying vec3 vOP;',
    vert: s => s.replace('#include <begin_vertex>', '#include <begin_vertex>\n vOP = position;'),
    frag: s => s.replace('#include <color_fragment>', `#include <color_fragment>
      { // paper fibre, a darker band where the cuff folds over, damp at the foot where the snow wets it
        diffuseColor.rgb *= .9 + .12 * vn(vOP.xy * vec2(40., 90.)) + .05 * vn(vOP.zy * 300.);
        diffuseColor.rgb *= 1. - .25 * smoothstep(.83, .86, vOP.y) * (1. - smoothstep(.9, .92, vOP.y));
        lTrans *= mix(1., .35, smoothstep(.84, .87, vOP.y)); lTint = vec3(1., .78, .5);
        diffuseColor.rgb *= 1. - .3 * (1. - smoothstep(.0, .12, vOP.y)); lTrans *= .4 + .6 * smoothstep(.0, .25, vOP.y);
        // the punched star on the faces that look along z (front and back): the flame's light straight through
        vec2 q = vec2(abs(vOP.z) > abs(vOP.x) ? vOP.x : vOP.z, vOP.y - .5) / vec2(.5, .5) * vec2(1., 1.6);
        float a = atan(q.y, q.x), r = length(q), st = .2 * (.55 + .45 * cos(5. * a)) ;
        holeK = smoothstep(st + .02, st - .01, r) * step(abs(abs(vOP.z) > abs(vOP.x) ? vOP.z : vOP.x), .9);
      }`).replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb += holeK * vec3(1., .62, .3) * 1.8 * uFl;').replace('void main() {', 'uniform float uFl; void main() { float holeK = 0.;'),
  })
  paper.userData.u.uFl = { value: 1 }
  const bags = new THREE.InstancedMesh(bagG, paper, NL), sand = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), lit(new THREE.MeshStandardMaterial({ color: 0x9a8466, roughness: 1 }), { key: 'sand' }), NL)
  const mm = new THREE.Matrix4(), qq = new THREE.Quaternion()
  BAGS.forEach(([x, z, a], k) => {
    qq.setFromEuler(new THREE.Euler(0, a, 0))
    bags.setMatrixAt(k, mm.compose(V(x, 0.0, z), qq, V(BW, BH * (0.9 + 0.2 * hash(k * 9.1)), BD)))
    sand.setMatrixAt(k, mm.compose(V(x, 0.0, z), qq, V(BW * 0.9, 0.025, BD * 0.9)))
  })
  bags.castShadow = true, (bags.receiveShadow = false), scene.add(bags, sand)
  const warm = new THREE.Color(1, 0.6, 0.28)
  const halos = BAGS.map(() => { const h = halo(warm, 0.1, 0.25); scene.add(h); return h })
  const w = [0, 0], G = BAGS.map(() => 0)

  return (t, p) => {
    m.update(t, p)
    let mean = 0
    BAGS.forEach(([x, z], k) => {
      wind(x, z, w); const sp = Math.hypot(w[0], w[1])
      G[k] = Math.max(G[k] * 0.98, smooth((sp - 2.5) / 3))
      const fl = (0.85 + 0.08 * Math.sin(t * 8.3 + k * 1.9) + 0.07 * Math.sin(t * 19.1 + k * 4.4) + 0.05 * (hash(Math.floor(t * 12) + k * 13) - 0.5)) * (1 - 0.6 * G[k])
      LP[k].set(x, 0.05, z, 0.05 * fl), LC[k].copy(warm), (mean += fl / NL)
      halos[k].position.set(x, 0.14, z), (halos[k].material.opacity = 0.18 * fl)
    })
    paper.userData.u.uFl.value = mean
  }
}, { loop: LOOP, blend: 1.5, parallax: 0, drift: 0, bloom: 0.38, fog: 0.02, poster: 0.42 })
