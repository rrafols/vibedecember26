import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// the pyramid: a carved Christmas pyramid on a table by a window, moonlight and snow outside. Thirteen candles stand
// on its frame, eight round the foot and five up on the rail; their heat rises through the blades at the top and turns
// them, and the blades turn the shaft and the three tiers of turned-wood figures (carollers and their houses, shepherds
// and sheep, angels with trumpets). The turning is worked out, not animated: the updraft from the candles that are
// burning (the high ones count for more) drives the pitched blades, air drag and the friction of the glass bearing
// hold it back, and it has to overcome static friction to start at all. The flames lean in the air the blades drag
// round, stretch in the updraft, and bow when a draught comes through.
// Click a candle: snuff it (the pyramid slows), click again: light it. Drag sideways across the pyramid: give it a turn.
// Move fast anywhere else: a draught.
const N = 13, TY = -2.1, LOOP = 24, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let s2 = 17; const r2 = (a = 1, b) => { s2 = (s2 * 16807) % 2147483647; const u = (s2 - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
go('pyramid', ({ scene, camera }) => {
  scene.children.forEach(o => { if (o.isDirectionalLight) o.intensity *= 0.25; if (o.isHemisphereLight) o.intensity *= 0.45 }), (scene.environmentIntensity = 0.1)
  const A = new THREE.Color(C.accent), Hz = new THREE.Color(C.haze)
  const fc = new THREE.Color('#ffb070').lerp(A, 0.12)   // candlelight, cooled a little toward the night
  const BAG = new Map(), put = (g, m, bag = BAG) => { if (!bag.has(m)) bag.set(m, []); bag.get(m).push(g.index ? g.toNonIndexed() : g); return g }
  const flush = (bag, parent) => bag.forEach((gs, m) => { const g = mergeGeometries(gs.map(g => g.index ? g.toNonIndexed() : g)), n = g.attributes.normal.array; for (let i = 0; i < n.length; i += 3) if (!(Number.isFinite(n[i]) && Number.isFinite(n[i + 1]) && Number.isFinite(n[i + 2])) || n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2] < 0.5) n.set([0, 1, 0], i); parent.add(new THREE.Mesh(g, m)) })
  const tex = draw => { const c = document.createElement('canvas'); c.width = c.height = 512; draw(c.getContext('2d'), 512); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping, (t.colorSpace = THREE.SRGBColorSpace), (t.anisotropy = 8); return t }
  const woodT = tex((g, n) => { g.fillStyle = '#7a5434', g.fillRect(0, 0, n, n); for (let i = 0; i < 300; i++) { g.strokeStyle = `hsla(${24 + r2(10)},${40 + r2(20)}%,${22 + r2(20)}%,${r2(0.15, 0.4)})`, (g.lineWidth = r2(1, 3)); g.beginPath(); const y = r2(n); g.moveTo(0, y); for (let x = 0; x <= n; x += 32) g.lineTo(x, y + Math.sin(x * 0.012 + i) * 5); g.stroke() } })
  const tableT = tex((g, n) => { g.fillStyle = '#2a1c14', g.fillRect(0, 0, n, n); for (let i = 0; i < 260; i++) { g.strokeStyle = `hsla(${20 + r2(10)},${30 + r2(20)}%,${8 + r2(10)}%,${r2(0.2, 0.5)})`, (g.lineWidth = r2(1, 4)); g.beginPath(); const y = r2(n); g.moveTo(0, y); for (let x = 0; x <= n; x += 32) g.lineTo(x, y + Math.sin(x * 0.01 + i * 3) * 4); g.stroke() } })
  const woodM = new THREE.MeshStandardMaterial({ map: woodT, roughness: 0.55, color: 0xd8c0a0 }), darkWood = new THREE.MeshStandardMaterial({ map: woodT, roughness: 0.5, color: 0x6a4a34 })
  const gold = new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 0.9, roughness: 0.3 }), brass = new THREE.MeshStandardMaterial({ color: 0xb08a40, metalness: 0.9, roughness: 0.3 })
  const paint = ['#' + A.getHexString(), '#' + A.clone().lerp(Hz, 0.5).getHexString(), '#a8a296', '#2a3a6a', '#4a6a8a', '#9fc8c0', '#7a3a4a'].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }))
  const skin = new THREE.MeshStandardMaterial({ color: 0xb08a70, roughness: 0.6 }), fleece = new THREE.MeshStandardMaterial({ color: 0x9c978e, roughness: 0.95 }), black = new THREE.MeshStandardMaterial({ color: 0x1a1614, roughness: 0.6 })
  const fir = new THREE.MeshStandardMaterial({ color: 0x2a4a3a, roughness: 0.8 }), felt = new THREE.MeshStandardMaterial({ color: 0x3a5a4e, roughness: 0.95 })

  // ---- the room: a table, the wall, a window with the night in it
  const table = new THREE.Mesh(new THREE.BoxGeometry(14, 0.2, 8).translate(0, TY - 0.1, -1), new THREE.MeshStandardMaterial({ map: tableT, roughness: 0.3, metalness: 0.05 })); scene.add(table)
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 16), new THREE.MeshStandardMaterial({ color: 0x3a4050, roughness: 0.95 })); wall.position.set(0, 3, -5.5), scene.add(wall)
  const win = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 5.2), new THREE.ShaderMaterial({ uniforms: { ...U }, depthWrite: true,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform float time; uniform vec3 haze, ink; varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){ vec2 q = vUv * vec2(4.4, 5.2); vec3 c = mix(haze * .09 + vec3(.01, .015, .03), vec3(.004, .006, .014), smoothstep(.2, .9, vUv.y));
        vec2 cl = floor(q * 30.); c += ink * step(.994, h(cl)) * .4 * smoothstep(.45, .6, vUv.y);
        float roofs = .22 + .05 * step(.5, fract(q.x * .9)) + .04 * sin(q.x * 3.);   // snowy roofs across the street
        if (vUv.y < roofs) c = mix(vec3(.015, .018, .028), haze * .14, smoothstep(roofs - .03, roofs, vUv.y));
        float sn = smoothstep(.6, .95, snoise(vec3(q * 4., time * .4) - vec3(0., time * 1.2, 0.))); c += haze * .08 * sn;
        float fr = smoothstep(.3, 1.1, snoise(vec3(q * 1.6, 3.)) * .5 + .5 - min(min(q.x, 4.4 - q.x), min(q.y, 5.2 - q.y)) * .5); c += haze * .06 * fr;
        gl_FragColor = vec4(c, 1.); }` }))
  win.position.set(-2.6, 2.6, -5.45), scene.add(win)
  for (const [w, h, x, y] of [[4.8, 0.2, -2.6, 0], [4.8, 0.2, -2.6, 5.2], [0.2, 5.4, -4.9, 2.6], [0.2, 5.4, -0.3, 2.6], [0.12, 5.2, -2.6, 2.6], [4.4, 0.12, -2.6, 3.3]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.16), new THREE.MeshStandardMaterial({ color: 0x5a6070, roughness: 0.7 })); m.position.set(x, y, -5.4), scene.add(m) }
  // moonlight through the window, cold, onto the table
  const moon = new THREE.DirectionalLight(Hz, 0.5); moon.position.set(-4, 6, -8), scene.add(moon)
  // a doily under the pyramid
  const doily = new THREE.Mesh(new THREE.CircleGeometry(2.6, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.9, color: 0x50505a, transparent: true, map: tex((g, n) => { g.clearRect(0, 0, n, n); g.translate(n / 2, n / 2); g.fillStyle = '#d8d8e0'; for (let r = 40; r < 250; r += 26) for (let k = 0; k < Math.floor(r / 6); k++) { const a = (k / Math.floor(r / 6)) * TAU; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 3 + (r % 3), 0, TAU); g.lineWidth = 1.5, g.strokeStyle = '#d8d8e0', g.stroke() } g.beginPath(); g.arc(0, 0, 45, 0, TAU); g.fill() }) }))
  doily.position.y = TY + 0.005, scene.add(doily)

  // ---- the fixed frame: an octagonal base, eight turned posts, two rails, a candle at every foot and five up on the rail
  const P = new THREE.Group(); P.position.y = TY, scene.add(P)
  const FR = new Map()
  put(new THREE.CylinderGeometry(2.0, 2.08, 0.14, 8).translate(0, 0.07, 0), darkWood, FR), put(new THREE.CylinderGeometry(1.9, 1.96, 0.06, 8).translate(0, 0.17, 0), woodM, FR)
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + TAU / 16; put(new THREE.SphereGeometry(0.1, 10, 8).translate(Math.cos(a) * 1.85, -0.02, Math.sin(a) * 1.85), darkWood, FR) }
  const postProf = [[0.001, 0], [0.09, 0], [0.09, 0.08], [0.06, 0.12], [0.07, 0.3], [0.045, 0.5], [0.06, 0.9], [0.04, 1.4], [0.065, 1.6], [0.04, 1.9], [0.05, 2.3], [0.08, 2.36], [0.06, 2.42], [0.03, 2.55], [0.05, 2.62], [0.001, 2.7]].map(([x, y]) => new THREE.Vector2(x, y))
  const RP = 1.75, POSTS = []
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + TAU / 16, x = Math.cos(a) * RP, z = Math.sin(a) * RP; POSTS.push(V(x, 0, z)); put(new THREE.LatheGeometry(postProf, 12).translate(x, 0.2, z), woodM, FR) }
  for (const [y, h] of [[1.32, 0.07], [2.5, 0.09]]) for (let k = 0; k < 8; k++) { const a = POSTS[k], b = POSTS[(k + 1) % 8], m = a.clone().add(b).multiplyScalar(0.5), L = a.distanceTo(b); put(new THREE.BoxGeometry(L, h, 0.07).rotateY(-Math.atan2(b.z - a.z, b.x - a.x)).translate(m.x, y, m.z), darkWood, FR) }
  // fretwork panels between the posts at the foot: little stars cut through
  for (let k = 0; k < 8; k++) { const a = POSTS[k], b = POSTS[(k + 1) % 8], m = a.clone().add(b).multiplyScalar(0.5), L = a.distanceTo(b) - 0.12, sh = new THREE.Shape(); sh.moveTo(-L / 2, 0), sh.lineTo(L / 2, 0), sh.lineTo(L / 2, 0.24), sh.quadraticCurveTo(0, 0.42, -L / 2, 0.24), sh.lineTo(-L / 2, 0)
    for (const sx of [-0.3, 0, 0.3]) { const hp = new THREE.Path(); for (let j = 0; j < 10; j++) { const aa = (j / 10) * TAU + Math.PI / 2, rr = j % 2 ? 0.035 : 0.08; j ? hp.lineTo(sx * L + Math.cos(aa) * rr, 0.15 + Math.sin(aa) * rr) : hp.moveTo(sx * L + Math.cos(aa) * rr, 0.15 + Math.sin(aa) * rr) } sh.holes.push(hp) }
    put(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }).translate(0, 0, -0.015).rotateY(-Math.atan2(b.z - a.z, b.x - a.x)).translate(m.x, 0.2, m.z), woodM, FR) }
  // candles: brass dish, wax, wick; eight on brackets at the feet of the posts, five on the upper rail
  const CAND = []
  POSTS.forEach((p, k) => { const a = Math.atan2(p.z, p.x), x = Math.cos(a) * (RP + 0.28), z = Math.sin(a) * (RP + 0.28); put(new THREE.BoxGeometry(0.34, 0.05, 0.12).rotateY(-a).translate(Math.cos(a) * (RP + 0.14), 0.3, Math.sin(a) * (RP + 0.14)), darkWood, FR); CAND.push({ base: V(x, 0.33, z), h: r2(0.42, 0.52), w: 0.6 }) })
  for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU + 0.3, x = Math.cos(a) * (RP * 0.93 + 0.1), z = Math.sin(a) * (RP * 0.93 + 0.1); CAND.push({ base: V(x, 2.56, z), h: r2(0.3, 0.38), w: 1.0 }) }
  const wax = new THREE.MeshStandardMaterial({ color: 0xcab89a, roughness: 0.45, emissive: 0x3a1c08, emissiveIntensity: 0.5 })
  CAND.forEach(c => { const { x, y, z } = c.base; put(new THREE.CylinderGeometry(0.1, 0.07, 0.04, 14).translate(x, y + 0.02, z), brass, FR), put(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 10).translate(x, y + 0.07, z), brass, FR), put(new THREE.CylinderGeometry(0.03, 0.032, c.h, 12).translate(x, y + 0.08 + c.h / 2, z), wax, FR), put(new THREE.CylinderGeometry(0.003, 0.003, 0.04, 4).translate(x, y + 0.1 + c.h, z), black, FR); c.top = V(x, y + 0.12 + c.h, z) })
  flush(FR, P)

  // ---- the turning part: the shaft on its glass bearing, three tiers, the blades and the star on top
  const S = new THREE.Group(); P.add(S)
  const SB = new Map()
  put(new THREE.CylinderGeometry(0.035, 0.035, 4.6, 10).translate(0, 2.5, 0), woodM, SB), put(new THREE.SphereGeometry(0.07, 12, 10).translate(0, 0.22, 0), new THREE.MeshStandardMaterial({ color: 0xc8d8e8, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.7 }), SB)
  const TIER = [[0.32, 1.45], [1.45, 1.05], [2.62, 0.68]]
  TIER.forEach(([y, r]) => { put(new THREE.CylinderGeometry(r, r, 0.05, 48).translate(0, y, 0), woodM, SB), put(new THREE.CylinderGeometry(r - 0.03, r - 0.03, 0.012, 48).translate(0, y + 0.03, 0), felt, SB), put(new THREE.TorusGeometry(r, 0.022, 6, 64).rotateX(Math.PI / 2).translate(0, y, 0), darkWood, SB)
    for (let k = 0; k < Math.round(r * 30); k++) { const a = (k / Math.round(r * 30)) * TAU; put(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 4).translate(Math.cos(a) * (r - 0.03), y + 0.07, Math.sin(a) * (r - 0.03)), darkWood, SB) }
    put(new THREE.TorusGeometry(r - 0.03, 0.008, 4, 64).rotateX(Math.PI / 2).translate(0, y + 0.11, 0), darkWood, SB) })
  // a turned figure: a bell of a robe, arms, a head, a hat; it faces outward
  const robe = [[0.001, 0], [0.11, 0], [0.1, 0.03], [0.085, 0.12], [0.06, 0.22], [0.045, 0.28], [0.03, 0.3], [0.001, 0.31]].map(([x, y]) => new THREE.Vector2(x, y))
  const person = (x, y, z, s, pm, kind) => {
    const a = Math.atan2(z, x), rot = g => g.rotateY(-a + Math.PI / 2).translate(x, y, z)
    put(rot(new THREE.LatheGeometry(robe, 14).scale(s, s, s)), pm, SB), put(rot(new THREE.SphereGeometry(0.05 * s, 12, 10).translate(0, 0.35 * s, 0)), skin, SB)
    if (kind === 'angel') { put(rot(new THREE.SphereGeometry(0.055 * s, 12, 8, 0, TAU, 0, Math.PI / 2).translate(0, 0.37 * s, 0)), gold, SB); for (const k of [-1, 1]) put(rot(new THREE.SphereGeometry(1, 10, 8).scale(0.012 * s, 0.13 * s, 0.07 * s).rotateZ(k * 0.4).translate(k * 0.07 * s, 0.26 * s, -0.06 * s)), paint[2], SB); put(rot(new THREE.ConeGeometry(0.025 * s, 0.16 * s, 8).rotateX(-Math.PI / 2.4).translate(0, 0.3 * s, 0.1 * s)), gold, SB) }
    else if (kind === 'shepherd') { put(rot(new THREE.ConeGeometry(0.06 * s, 0.06 * s, 10).translate(0, 0.41 * s, 0)), paint[6], SB); put(rot(new THREE.CylinderGeometry(0.006 * s, 0.006 * s, 0.42 * s, 4).translate(0.08 * s, 0.2 * s, 0.03 * s)), darkWood, SB) }
    else { put(rot(new THREE.CylinderGeometry(0.045 * s, 0.05 * s, 0.05 * s, 10).translate(0, 0.42 * s, 0)), black, SB); put(rot(new THREE.BoxGeometry(0.07 * s, 0.09 * s, 0.01 * s).translate(0, 0.25 * s, 0.065 * s)), paint[2], SB) }   // carollers with their song sheets
    for (const k of [-1, 1]) put(rot(new THREE.CylinderGeometry(0.014 * s, 0.014 * s, 0.13 * s, 6).rotateX(-1.1).translate(k * 0.04 * s, 0.24 * s, 0.05 * s)), pm, SB)
  }
  const sheep = (x, y, z, s) => { const a = Math.atan2(z, x) + Math.PI / 2, rot = g => g.rotateY(-a).translate(x, y, z); put(rot(new THREE.SphereGeometry(1, 12, 10).scale(0.09 * s, 0.065 * s, 0.06 * s).translate(0, 0.1 * s, 0)), fleece, SB); put(rot(new THREE.SphereGeometry(0.03 * s, 10, 8).translate(0.1 * s, 0.14 * s, 0)), black, SB); for (const [lx, lz] of [[-0.05, -0.03], [-0.05, 0.03], [0.05, -0.03], [0.05, 0.03]]) put(rot(new THREE.CylinderGeometry(0.008 * s, 0.008 * s, 0.07 * s, 4).translate(lx * s, 0.035 * s, lz * s)), black, SB) }
  const tree = (x, y, z, s) => { for (let k = 0; k < 3; k++) put(new THREE.ConeGeometry(s * (0.13 - k * 0.03), s * 0.17, 10).translate(x, y + s * (0.12 + k * 0.1), z), fir, SB); put(new THREE.CylinderGeometry(0.01 * s, 0.012 * s, 0.06 * s, 6).translate(x, y + 0.03 * s, z), darkWood, SB) }
  const house = (x, y, z, s) => { const a = Math.atan2(z, x), rot = g => g.rotateY(-a + Math.PI / 2).translate(x, y, z); put(rot(new THREE.BoxGeometry(0.22 * s, 0.18 * s, 0.18 * s).translate(0, 0.09 * s, 0)), paint[2], SB); put(rot(new THREE.CylinderGeometry(0.001, 0.16 * s, 0.12 * s, 4, 1).rotateY(Math.PI / 4).translate(0, 0.24 * s, 0)), paint[3], SB); put(rot(new THREE.BoxGeometry(0.04 * s, 0.07 * s, 0.005).translate(0, 0.035 * s, 0.091 * s)), darkWood, SB) }
  // tier one: carollers in a ring, their houses and firs between them
  for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU; person(Math.cos(a) * 1.08, TIER[0][0] + 0.03, Math.sin(a) * 1.08, 1.25, paint[[0, 1, 3, 4, 0, 6, 1][k]], 'caroller') }
  for (let k = 0; k < 7; k++) { const a = ((k + 0.5) / 7) * TAU; k % 2 ? tree(Math.cos(a) * 1.15, TIER[0][0] + 0.03, Math.sin(a) * 1.15, 1.6) : house(Math.cos(a) * 1.1, TIER[0][0] + 0.03, Math.sin(a) * 1.1, 1.5) }
  // tier two: shepherds and their flock
  for (let k = 0; k < 3; k++) { const a = (k / 3) * TAU; person(Math.cos(a) * 0.75, TIER[1][0] + 0.03, Math.sin(a) * 0.75, 1.1, paint[[4, 5, 1][k]], 'shepherd') }
  for (let k = 0; k < 9; k++) { const a = ((k + 0.5) / 9) * TAU + r2(-0.1, 0.1); sheep(Math.cos(a) * r2(0.55, 0.85), TIER[1][0] + 0.03, Math.sin(a) * r2(0.55, 0.85), 1.1) }
  // tier three: angels with trumpets
  for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU; person(Math.cos(a) * 0.48, TIER[2][0] + 0.03, Math.sin(a) * 0.48, 1.0, paint[[2, 1, 2, 5][k]], 'angel') }
  tree(0.001, TIER[2][0] + 0.03, 0.001, 1.2)
  // the blades: eight, pitched, on a hub at the top of the shaft; a star above
  const blade = new THREE.Shape(); blade.moveTo(0, -0.08), blade.lineTo(1.9, -0.17), blade.quadraticCurveTo(2.15, 0, 1.9, 0.17), blade.lineTo(0, 0.08), blade.lineTo(0, -0.08)
  const BY = 4.55, PITCH = 0.5
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; put(new THREE.ExtrudeGeometry(blade, { depth: 0.012, bevelEnabled: false }).rotateX(Math.PI / 2).rotateX(PITCH).translate(0.25, 0, 0).rotateY(a).translate(0, BY, 0), woodM, SB); put(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6).rotateZ(Math.PI / 2).translate(0.15, 0, 0).rotateY(a).translate(0, BY, 0), darkWood, SB) }
  put(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 16).translate(0, BY, 0), darkWood, SB), put(new THREE.SphereGeometry(0.06, 12, 10).translate(0, BY + 0.1, 0), gold, SB)
  { const st = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + Math.PI / 2, rr = k % 2 ? 0.08 : 0.2; k ? st.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : st.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) } put(new THREE.ExtrudeGeometry(st, { depth: 0.03, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01 }).translate(0, BY + 0.36, -0.015), gold, SB) }
  flush(SB, S)

  // ---- flames (billboards that lean and stretch), their lights, a little smoke when one goes out
  const flameM = () => new THREE.ShaderMaterial({ uniforms: { ...U, on: { value: 1 }, lean: { value: 0 }, tall: { value: 1 }, seed: { value: r2(10) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform float time, on, lean, tall, seed; varying vec2 vUv;
      void main(){ vec2 q = vUv - vec2(.5, .18); float y = q.y / (.62 * tall); float fl = snoise(vec3(y * 2., time * 3. + seed, seed)) * .05 + sin(time * 13. + seed) * .012;
        q.x -= (lean + fl) * y * y * 1.6; float w = .13 * pow(max(1. - y, 0.), .55) * sqrt(max(y + .12, 0.)) * 2.3, d = abs(q.x) / max(w, 1e-3);
        float core = smoothstep(1., .2, d) * step(-.12, y) * step(y, 1.);
        vec3 c = mix(vec3(.3, .4, 1.), vec3(1., .5, .16), smoothstep(-.05, .2, y)); c = mix(c, vec3(1., .82, .55), smoothstep(.15, .5, y) * smoothstep(1., .3, d) * (1. - smoothstep(.6, .95, y)));
        float glow = exp(-dot(q * vec2(3., 1.6), q * vec2(3., 1.6)) * 4.) * .3;
        gl_FragColor = vec4((c * core * .95 + vec3(1., .55, .22) * glow * 1.3) * on, 1.); }` })
  CAND.forEach((c, i) => { c.fm = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.36), flameM()); c.fm.position.copy(c.top).y += 0.1, P.add(c.fm); c.light = new THREE.PointLight(fc, 0.4, 0, 1.7); c.light.position.copy(c.top).y += 0.1, P.add(c.light); Object.assign(c, { on: 1, onT: 1, heat: 1, lean: 0, smokeT: -99, seed: r2(100) }) })
  const NSM = N * 24, smg = new THREE.BufferGeometry(), smp = new Float32Array(NSM * 3), smb = new Float32Array(NSM)
  smg.setAttribute('position', new THREE.BufferAttribute(smp, 3)), smg.setAttribute('b', new THREE.BufferAttribute(smb, 1))
  P.add(Object.assign(new THREE.Points(smg, new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false,
    vertexShader: 'attribute float b; uniform vec2 res; varying float vB; void main(){ vB = b; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = .05 * (1. + (1. - b) * 3.) * res.y / (2. * .3153 * -mv.z); }',
    fragmentShader: 'varying float vB; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(.7, .72, .78), exp(-r * r * 3.) * vB * .22); }' })), { frustumCulled: false }))
  // warm air shimmering up through the blades: a faint column of motes
  const NM = 400, mg = new THREE.BufferGeometry(), mf = new Float32Array(NM * 4); for (let i = 0; i < NM; i++) mf.set([r2(TAU), r2(0.3, 1.9), r2(), r2(0.5, 1.5)], i * 4)
  mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NM * 3), 3)), mg.setAttribute('f', new THREE.BufferAttribute(mf, 4))
  const SPIN = { value: 0 }, UP = { value: 0 }
  P.add(Object.assign(new THREE.Points(mg, new THREE.ShaderMaterial({ uniforms: { ...U, spin: SPIN, up: UP, fc: { value: fc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 f; uniform float time, spin, up; uniform vec2 res; varying float vA; void main(){ float y = mod(f.z * 4.6 + time * (.15 + up * .25) * f.w, 4.6), a = f.x + spin * (.3 + y * .15);
      vec3 p = vec3(cos(a) * f.y, y + .1, sin(a) * f.y); vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(.02 * res.y / (2. * .3153 * -mv.z), 1.); vA = sin(y / 4.6 * 3.1416) * up; }`,
    fragmentShader: 'uniform vec3 fc; varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(fc * vA * .06 * exp(-r * r * 3.), 1.); }' })), { frustumCulled: false }))

  // ---- the physics of the turning
  let w = 0.7, th = 0, draught = V(), flick = 0
  const I = 1.2, TANB = Math.tan(PITCH), RE = 1.45, KT = 0.9, MUK = 0.05, MUS = 0.09, KD = 0.25
  const DT = 1 / 120
  let simT = -LOOP
  const step = t => {
    // the evening: a draught from the window a third of the way through, two candles gutter and come back later on
    if (REC || true) { const ph = ((t / LOOP) % 1 + 1) % 1; if (REC) { draught.set(0.5 * Math.pow(Math.max(0, Math.sin((ph - 0.3) * TAU * 2)), 6) * (ph > 0.3 && ph < 0.55 ? 1 : 0), 0, 0); CAND[3].onT = CAND[11].onT = ph > 0.62 && ph < 0.8 ? 0 : 1 } }
    let Q = 0; for (const c of CAND) { c.on += (c.onT - c.on) * Math.min(1, DT * (c.onT ? 2.5 : 14)); c.heat += (c.on - c.heat) * DT * 0.35; Q += c.heat * c.w }
    const Uu = 0.62 * Math.sqrt(Q) * (1 - Math.min(0.5, draught.length() * 0.6))
    let tau = KT * Uu * (Uu * TANB - w * RE) + flick - KD * w * Math.abs(w)
    flick *= Math.exp(-DT * 6)
    if (Math.abs(w) < 0.01 && Math.abs(tau) < MUS) w = 0
    else { tau -= MUK * Math.sign(w || tau); w += (tau / I) * DT }
    th += w * DT
    for (const c of CAND) { const r = Math.hypot(c.top.x, c.top.z), swirl = w * (0.08 + 0.12 * c.top.y / 3) * r, tang = V(-c.top.z, 0, c.top.x).normalize(); c.leanTarget = { x: draught.x - tang.x * swirl, z: draught.z - tang.z * swirl } }
    UP.value = Uu / 2, (SPIN.value = th)
  }
  while (simT < 0) step(simT), (simT += DT)
  // ---- input
  const sp = V(), cam = V(); let downAt = 0, pdx = 0, lastP = new THREE.Vector2(), dragging = false
  const pickCandle = () => { let best = null, bd = 0.05; CAND.forEach(c => { sp.copy(c.top).applyMatrix4(P.matrixWorld).project(camera); const d = Math.hypot(sp.x - pointer.x, sp.y - pointer.y); if (d < bd) (bd = d), (best = c) }); return best }
  if (!REC) {
    addEventListener('pointerdown', () => { downAt = performance.now(), (dragging = Math.abs(pointer.x) < 0.45 && pointer.y > -0.6 && pointer.y < 0.7), lastP.copy(pointer) })
    addEventListener('pointerup', () => { dragging = false; if (performance.now() - downAt > 280) return; const c = pickCandle(); if (c) { c.onT = c.onT ? 0 : 1; if (!c.onT) c.smokeT = simT } })
  }
  let last = 0
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 0.1); last = t
    if (!REC && dt > 0) {
      const vx = (pointer.x - lastP.x) / dt, vy = (pointer.y - lastP.y) / dt; lastP.copy(pointer)
      if (dragging) flick += vx * 1.2
      else if (pointer.active) { const sp2 = Math.hypot(vx, vy); if (sp2 > 1.5) draught.x = THREE.MathUtils.clamp(draught.x + vx * 0.01, -0.8, 0.8) }
      draught.multiplyScalar(Math.exp(-dt * 1.2))
      document.body.style.cursor = pickCandle() ? 'pointer' : dragging ? 'grabbing' : ''
    }
    if (t < simT - 1) simT = t
    let n = 0; while (simT < t && n++ < 600) step(simT), (simT += DT)
    S.rotation.y = -th
    camera.getWorldPosition(cam)
    CAND.forEach((c, i) => {
      const u = c.fm.material.uniforms, lt = c.leanTarget || { x: 0, z: 0 }
      // lean in screen terms: the part of the wind that crosses the view
      const right = sp.set(1, 0, 0).applyQuaternion(camera.quaternion), lx = lt.x * right.x + lt.z * right.z
      c.lean += (lx - c.lean) * Math.min(1, dt * 5)
      const fl = 0.86 + 0.08 * Math.sin(t * 9 + c.seed) * Math.sin(t * 5.3 + c.seed * 2) + 0.06 * Math.sin(t * 21 + c.seed) - Math.min(0.3, Math.abs(c.lean) * 0.4)
      u.on.value = c.on, (u.lean.value = c.lean + 0.02 * Math.sin(t * 2.1 + i)), (u.tall.value = 0.9 + UP.value * 0.25)
      c.fm.quaternion.copy(camera.quaternion), c.light.intensity = 0.4 * fl * c.on
      c.light.position.set(c.top.x + lt.x * 0.04, c.top.y + 0.1, c.top.z + lt.z * 0.04)
      // smoke after it's snuffed
      const age = simT - c.smokeT
      for (let j = 0; j < 24; j++) { const k = i * 24 + j, uu = age * 0.5 - j * 0.035, live = age < 4 && uu > 0 && uu < 1; smb[k] = live ? (1 - uu) * (1 - age / 4) : 0; smp.set([c.top.x + Math.sin(uu * 9 + i + t) * 0.05 * uu + lt.x * uu * 0.4, c.top.y - 0.05 + uu * 1.3, c.top.z + lt.z * uu * 0.4], k * 3) }
    })
    smg.attributes.position.needsUpdate = smg.attributes.b.needsUpdate = true
  }
}, { loop: LOOP, eye: [0.4, 2.2, 10.5], fog: 0.01, bloom: 0.8, poster: 0.5, parallax: 0.5, blend: 3 })
