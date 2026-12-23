// a · festoon: the washing left out on the longest night. A string of twenty bulbs is clipped along the line, each on a
// short drop, swinging in the wind behind the cloth; the linen glows with them from behind (the hems darker, doubled),
// the scarf goes ember-red where one hangs at its back, and they pool warm light into the grass beneath. A cold moon
// low behind throws the cloth's shadows forward across the turf; a little snow comes through on the same wind.
// Stroke the grass and the gust runs downwind through it and into the washing; take a corner and pull, let go.
// Day 20, twenty lights: the bulbs.
import { go, THREE, U, TAU, REC } from '../../lib/stage.js'
import { V, rr, seed, hash, clamp, halo } from './kit.js'
import { meadow, lit, LP, LC, NL, P, IM, SPH, DRAG, particle, link, ppos, tubes, chain, POSTX, POSTZ } from './meadow.js'

const LOOP = 60, LI = +(new URLSearchParams(location.search).get('li') || 0.045)
const flick = (t, i) => i === 13 ? 0.55 + 0.45 * Math.max(0, Math.sin(t * 23 + Math.sin(t * 3.1) * 4)) * (hash(Math.floor(t * 9)) > 0.2 ? 1 : 0.2) : 0.93 + 0.07 * Math.sin(t * 5.3 + i * 2.1)

go('festoon', ({ scene, camera, renderer }) => {
  const m = meadow({ scene, camera, renderer }, {
    loop: LOOP, frost: 0.08, flakes: 1400, flakeAmb: 0x707898, breeze: 1.6,
    key: { pos: V(-1.3, 3.9, -2.6), color: 0xb9b2ff, intensity: +(new URLSearchParams(location.search).get("ki") || 22), angle: 0.62 },
    hemi: [0x3a4080, 0x1c1e0e, 0.4], ground: [0x3a4019, 0x13160a], bokeh: 0xffc37a,
    gusts: [[5, -1.9, -1.4, 1.2, 1.5, 0.9, 6], [15.5, 1.8, -1.2, -1.0, 1.6, 1.0, 6], [31, -2, 0.4, 2, -0.2, 1.1, 5.5], [46, 0.2, -2, -0.4, 2, 0.8, 7], [53, -1.6, 1.4, 1.6, -1.2, 1.2, 5]],
    pulls: [[21, 23.4, 'S', 3, -1, [0.42, 0.22, 0.5]], [37.5, 39.6, 'A', 0, -1, [-0.2, 0.32, 0.42]], [49.5, 50.8, 'B', -1, -1, [0.15, 0.1, 0.45]]],
  })

  // the festoon: its own wire, strung from the backs of the posts a little behind the line and sagging below it, a bulb
  // every ten centimetres on a short drop, so the linen has them glowing at its back
  const FW = chain(V(-POSTX + 0.03, 1.25, POSTZ - 0.07), V(POSTX - 0.03, 1.25, POSTZ - 0.07), 42, 1.008, 1 / 0.02)
  const arm = lit(new THREE.MeshStandardMaterial({ color: 0x4a3828, roughness: 0.85 }), { key: 'arm' })
  for (const sx of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.1), arm); b.position.set(sx * (POSTX - 0.03), 1.255, POSTZ - 0.045), (b.castShadow = true), scene.add(b) }
  const BU = [], WIRE = []
  for (let k = 0; k < NL; k++) {
    const a = FW[1 + 2 * k], len = 0.025 + 0.025 * hash(k * 7.7)
    const w = particle(P[a * 3], P[a * 3 + 1] - len, P[a * 3 + 2] - 0.01, 1 / 0.002), b = particle(P[a * 3], P[a * 3 + 1] - len - 0.032, P[a * 3 + 2] - 0.012, 1 / 0.014)
    link(a, w, 1, Math.hypot(len, 0.01)), link(w, b, 1, 0.032)
    SPH.push([b, 0.032]), DRAG.push([b, 0.0018]), BU.push(b), WIRE.push([a, w, b])
  }
  const warm = new THREE.Color(1, 0.56, 0.24)
  // the bulbs: a glass globe round a glowing filament, a black socket above
  const globe = new THREE.InstancedMesh(new THREE.SphereGeometry(0.019, 16, 12).scale(1, 1.25, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true }), NL)
  const sock = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.009, 0.011, 0.026, 10), lit(new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5 }), { key: 'sock', spec: [40, 0.3] }), NL)
  globe.frustumCulled = sock.frustumCulled = false, (sock.castShadow = true), scene.add(globe, sock)
  const halos = BU.map(() => { const h = halo(warm, 0.16, 0.5); scene.add(h); return h })
  const drops = tubes(NL, 3, 0.0012, 4, lit(new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.6 }), { key: 'drop' }))
  const fwire = tubes(1, FW.length, 0.0016, 4, drops.material); scene.add(drops, fwire)
  const fwp = FW.map(() => V())
  const pa = V(), pb = V(), up = V(), q = new THREE.Quaternion(), mm = new THREE.Matrix4(), col = new THREE.Color(), Y = V(0, 1, 0)
  const pts = WIRE.map(() => [V(), V(), V()])

  return (t, p) => {
    m.update(t, p)
    for (let k = 0; k < NL; k++) {
      const [a, w, b] = WIRE[k]
      ppos(a, pts[k][0]), ppos(w, pts[k][1]), ppos(b, pts[k][2])
      up.subVectors(pts[k][1], pts[k][2]).normalize(), q.setFromUnitVectors(Y, up)
      const f = flick(t, k)
      pa.copy(pts[k][2]).addScaledVector(up, -0.012), mm.compose(pa, q, V(1, 1, 1)), globe.setMatrixAt(k, mm)
      globe.setColorAt(k, col.copy(warm).multiplyScalar(2.4 * f).lerp(new THREE.Color(1, 0.9, 0.7).multiplyScalar(3.2 * f), 0.35))
      pb.copy(pts[k][2]).addScaledVector(up, 0.012), mm.compose(pb, q, V(1, 1, 1)), sock.setMatrixAt(k, mm)
      halos[k].position.copy(pa), (halos[k].material.opacity = 0.32 * f)
      LP[k].set(pa.x, pa.y, pa.z, LI * f), LC[k].copy(warm)
    }
    globe.instanceMatrix.needsUpdate = sock.instanceMatrix.needsUpdate = true, (globe.instanceColor.needsUpdate = true)
    drops.set(pts), FW.forEach((id, k) => ppos(id, fwp[k])), fwire.set([fwp])
  }
}, { loop: LOOP, blend: 1.5, parallax: 0, drift: 0, bloom: 0.4, fog: 0.02, poster: 0.42 })
