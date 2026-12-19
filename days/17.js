// ropeway: a detachable gondola line crossing a gorge in a night snowstorm. The haul rope runs from the valley station
// over five lattice pylons, the long middle span hanging a hundred metres over a frozen river and a frozen waterfall, up
// to the mountain station and back; seventeen cabins ride it, lit inside (the seventeen lights), skis in
// their racks. In the stations each cabin lets go of the rope, brakes along a rail, creeps round the bullwheel with its
// doors open, and is shot back out to clamp on again. The storm comes in waves: snow driven in streaks, gust fronts
// running down the gorge, cloud tearing through; it eases for a while, the moon showing through over the gorge, and it
// comes back harder, with thundersnow over the valley.
// The camera stays on one stretch of the mountain, the span over the gorge, the cabins going up and coming down: up the
// line on a long lens toward the mountain; hanging between the lines as two cabins pass; by a pylon on the gorge's lip
// as one climbs up past; out over the gorge in the lull as two cross; down the line to the valley as the storm comes
// back with thundersnow.
// What is simulated (240 Hz; the loop's start state found by running three loops when the page loads):
// · the rope: each span hangs in the shape of a taut cable under its own weight (6.2 kg/m) and the cabins on it (820 kg
//   loaded) at the rope's tension: a parabola and a kink under each cabin, so a span sags deeper as cabins move into it.
//   Over each pylon it runs round an arc on the sheave train. Each span rings in its first mode (string frequency from
//   length, tension and mass), kicked by every change of its load.
// · the cabins: the grip on the rope, or on the station rail with its own speed profile (detach, brake at up to 2 m/s²,
//   creep at 0.6 m/s, accelerate, clamp on). From the grip the hanger and cabin swing as a 3-D pendulum, driven by:
//   the grip's acceleration (braking, the curve over the sheaves, the turn round the bullwheel, the span's bounce);
//   gravity; the wind on the cabin (½ρC_dA|v|v on its velocity through the air), damped at the pivot. The station's
//   guide rail catches and steadies it.
// · the wind: a storm strength over the loop, and gust fronts travelling down the gorge at 15 m/s, so each cabin feels a
//   gust when the front reaches it. It is stronger over the gorge, which funnels it. The snow (two layers of streaks
//   round the eye) is driven by the same wind and lit by the cabins it passes; snow shaken off the sheaves falls as
//   each grip runs over them.
// The cabins and the rope speed are set so the line comes round to the same picture after a loop (five cabin spacings).
// Click: a gust, from the direction you're looking.
import { go, THREE, U, TAU, REC, pointer } from '../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// ---- the kit: seeded randomness and noise, a geometry bag (merged per material), glow sprites, light cones, vertex paint
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let sd = 7
const rr = (a = 1, b) => { sd = (sd * 16807) % 2147483647; const u = (sd - 1) / 2147483646; return b === undefined ? u * a : a + u * (b - a) }
const seed = s => (sd = s)
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const hash2 = (x, y) => hash(x * 12.9898 + y * 78.233)
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const lerp = (a, b, t) => a + (b - a) * t
const mod = (a, n) => ((a % n) + n) % n
const vn2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v) }
const fbm2 = (x, y, o = 5) => { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) (s += a * vn2(x, y)), (n += a), ([x, y] = [x * 1.9 + y * 0.6 + 7.3, y * 1.9 - x * 0.6 + 3.1]), (a *= 0.5); return s / n }
const ridged = (x, y, o = 5) => { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) (s += a * (1 - Math.abs(vn2(x, y) * 2 - 1))), (n += a), ([x, y] = [x * 2.03 + 1.7, y * 2.03 - 4.1]), (a *= 0.5); return s / n }
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), typeof s === 'number' ? V(s, s, s) : s)
const only = g => { g = g.index ? g.toNonIndexed() : g; const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); if (!g.attributes.normal) g.computeVertexNormals(); o.setAttribute('normal', g.attributes.normal); if (g.attributes.uv) o.setAttribute('uv', g.attributes.uv); else o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (g.attributes.color) o.setAttribute('color', g.attributes.color); return o }
const bag = () => {
  const B = new Map()
  const add = (g, m, mat) => { g = only(g); if (mat) g.applyMatrix4(mat); (B.get(m) || B.set(m, []).get(m)).push(g); return g }
  const build = parent => {
    const out = []
    for (const [m, gs] of B) {
      if (gs.some(g => g.attributes.color)) gs.forEach(g => { if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.3), 3)) })
      const mesh = new THREE.Mesh(mergeGeometries(gs), m); parent.add(mesh), out.push(mesh)
    }
    B.clear(); return out
  }
  return { add, build }
}
let GT = null
const glowTex = () => {
  if (GT) return GT
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,1)'), r.addColorStop(0.15, 'rgba(255,255,255,.55)'), r.addColorStop(0.45, 'rgba(255,255,255,.12)'), r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r, g.fillRect(0, 0, 128, 128); return (GT = new THREE.CanvasTexture(c))
}
const halo = (color, size = 1, o = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s }
const beam = (len, r0, r1, color, k = 0.35) => {
  const g = new THREE.CylinderGeometry(r0, r1, len, 24, 8, true).translate(0, -len / 2, 0).rotateX(-Math.PI / 2)
  const m = new THREE.ShaderMaterial({
    uniforms: { col: { value: new THREE.Color(color) }, k: { value: k }, len: { value: len } },
    vertexShader: `varying float vZ; varying vec3 vN, vV; void main(){ vZ = position.z; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 col; uniform float k, len; varying float vZ; varying vec3 vN, vV; void main(){ float f = pow(abs(dot(vN, vV)), 1.5); float a = k * f * pow(max(1. - vZ / len, 0.), 1.6); gl_FragColor = vec4(col * a, 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  })
  return new THREE.Mesh(g, m)
}
const paint = (g, f) => { const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3), col = new THREE.Color(); for (let i = 0; i < p.count; i++) { f(col, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)); c.set([col.r, col.g, col.b], i * 3) } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g }
const flip = g => { g = only(g); const p = g.attributes.position.array, n = g.attributes.normal.array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { [p[i + 3 + k], p[i + 6 + k]] = [p[i + 6 + k], p[i + 3 + k]], [n[i + 3 + k], n[i + 6 + k]] = [n[i + 6 + k], n[i + 3 + k]] } for (let i = 0; i < n.length; i++) n[i] = -n[i]; if (g.attributes.color) { const c = g.attributes.color.array; for (let i = 0; i < c.length; i += 9) for (let k = 0; k < 3; k++) [c[i + 3 + k], c[i + 6 + k]] = [c[i + 6 + k], c[i + 3 + k]] } return g }
const tube = (a, b, r, seg = 6) => { const d = b.clone().sub(a), l = d.length(); return new THREE.CylinderGeometry(r, r, l, seg).translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.divideScalar(l))).translate(a.x, a.y, a.z) }

// ---- GLSL shared by the shaders: hashes and value noise without sin (stable at world scale)
const NOISE = `
  float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + 1.), f.x), f.y); }
  float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = mat2(.8, -.6, .6, .8) * p * 2.03 + 17.; a *= .5; } return s; }
`

const LOOP = 60, HZ = 240, G = 9.81, NCAB = 17
const TS = 12, TC = NCAB * TS, T0 = 6                  // a cabin every 12 s; once round the circuit in 204 s; the timing offset
const HT = 62000, MU = 6.2, MC = 820                   // rope tension (N), rope mass (kg/m), loaded cabin (kg)
const HL = 3.3, YC = -(HL + 1.15), LP = HL + 1.15      // hanger length, the cabin body's centre below the grip, pendulum length
const RW = 3.2, E = 16, HS = 6.4                       // bullwheel radius (the half gauge), station length, rope height in a station
const TST = 29, TR = 4.5, TUP = (TC - 2 * TST) / 2     // time in a station, braking / launch time, time on the rope each way
const XA = -230, XB = 240
const MD = V(-0.3, 0.4, 0.87).normalize()              // toward the moon
const WD = V(0.42, 0, 0.91).normalize(), WB = V(-WD.z, 0, WD.x), UF = 15   // the wind's direction, across it, gust fronts' speed

// ---- the storm over the loop: heavy, clearing in the middle (the moon over the gorge), back harder, a thundersnow burst
const storm = p => 1 - 0.45 * smooth((p - 0.52) / 0.08) * smooth((0.78 - p) / 0.08)
const GUSTS = [[0.1, 0.8, 0.03], [0.27, 0.9, 0.03], [0.44, 0.6, 0.03], [0.68, 1.1, 0.035], [0.92, 1, 0.03]]
const gustP = p => GUSTS.reduce((s, [c, a, w]) => { const d = mod(p - c + 0.5, 1) - 0.5; return s + a * Math.exp(-((d / w) ** 2)) }, 0)
const TURB = [[5, 0.4, 1.3], [7, 0.35, 4.1], [11, 0.3, 2.2], [17, 0.25, 5.0], [23, 0.2, 0.7], [31, 0.15, 3.3]]
const turb = p => TURB.reduce((s, [n, a, f]) => s + a * Math.sin(TAU * n * p + f), 0)
const wspd = p => 2.5 + 7 * storm(p) + 10 * gustP(p) + 1.8 * turb(p) * (0.4 + 0.6 * storm(p))
const FLASH = [[56.2, 0.06, 1], [56.35, 0.1, 1.6], [56.63, 0.35, 1.2], [58.6, 0.12, 0.5]]
const flashAt = t => { const m = mod(t, LOOP); return FLASH.reduce((s, [c, w, a]) => s + (m >= c ? a * Math.exp(-(m - c) / w) * (m - c < w * 6 ? 1 : 0) : 0), 0) }

// ---- the mountain: a gorge running north–south (along z), the line crossing it west to east, climbing; benches cut for the stations
const raw = (x, z) => {
  const gorge = -112 * Math.exp(-(((x + 10 + 18 * Math.sin(z * 0.012)) / 44) ** 2)), slope = -62 + 16.8 * Math.log(1 + Math.exp((x + 200) / 40))
  let y = slope + gorge + 46 * ridged(x * 0.004 + 3, z * 0.004, 5) + 6 * fbm2(x * 0.03, z * 0.03)
  // the gorge's walls are broken rock: buttresses and gullies down them, blocky roughness (no flat ledges: they read as sheets)
  const gm = Math.exp(-(((x + 10 + 18 * Math.sin(z * 0.012)) / 62) ** 4))
  if (gm > 0.01) y += gm * (9 * (ridged(x * 0.03 + 5, z * 0.012, 4) - 0.5) + 3.5 * (fbm2(x * 0.09, z * 0.09) - 0.5))
  // the summit behind the top station: a massif of ridges, rising beyond the station's bench (nothing changes up to it)
  y += 170 * Math.exp(-(((x - 540) / 170) ** 2) - (((z + 40) / 260) ** 2)) * (0.7 + 0.6 * ridged(x * 0.006 + 1, z * 0.006 + 2, 4)) * smooth((x - 260) / 150)
  // and out toward the edge of the map everything falls away into the valleys below the far ranges, so no ground ends in a cliff
  const er = smooth((Math.hypot(x * 0.85, z) - 650) / 520); if (er > 0) y = lerp(y, -72 + 24 * fbm2(x * 0.004, z * 0.004), er)
  return y
}
const STA = [XA, XB].map((x, i) => { const d = i ? 1 : -1, cx = x + d * 2 - d * E / 2; return { x, d, cx, hx: E / 2 + RW + 7, hz: RW + 9, y0: raw(cx, 0) } })
const ground = (x, z) => {
  let y = raw(x, z)
  for (const s of STA) {
    const dx = Math.max(Math.abs(x - s.cx) - s.hx, 0), dz = Math.max(Math.abs(z) - s.hz, 0), m = 1 - smooth(Math.hypot(dx, dz) / 22); if (m > 0) y = lerp(y, s.y0, m)
    // a cutting under the line where it leaves the station, so the cabins clear the ground as the rope drops away
    const u = -s.d * (x - (s.x - s.d * E)); if (s.d > 0 && u > -4 && u < 80) { const w = (1 - smooth((Math.abs(z) - 7) / 16)) * smooth((u + 4) / 4) * (1 - smooth((u - 50) / 30)); y = lerp(y, Math.min(y, s.y0 - 2.6 - 0.42 * Math.max(u, 0)), w) }
  }
  return y
}
const gx = z => -10 - 18 * Math.sin(z * 0.012)   // the gorge's axis

// ---- the line: stations, their entry sheaves, pylons (x, height of the rope above the ground)
const SUP = [[XA, HS, 1], [XA + E, HS, 1], [-150, 18], [-84, 26], [52, 26], [121, 21], [190, 16], [XB - E, HS, 2], [XB, HS, 2]].map(([x, h, st]) => ({ x, h, st, y: st ? STA[st - 1].y0 + h : ground(x, 0) + h }))
const NS = SUP.length, DX = XB - XA, VR = (DX - 2 * E) / TUP
const VS = (2 * E + Math.PI * RW - TR * VR) / (TST - TR)   // the creep speed in a station
const spanOf = x => { for (let i = 0; i < NS - 1; i++) if (x <= SUP[i + 1].x) return i; return NS - 2 }

go('ropeway', ({ scene, camera, renderer }) => {
  camera.far = 4000, camera.near = 0.1
  scene.children.slice().forEach(c => c.isLight && scene.remove(c))
  scene.background.set(0x0a0d15), scene.fog.color.setRGB(0.052, 0.058, 0.078)
  const DBG = location.search.includes('dbg') ? (window.__d = {}) : null

  // ---- a night sky for reflections: cloud-grey dome, the warm glow of the valley under it, the moon
  {
    const es = new THREE.Scene()
    es.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { md: { value: MD } },
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 md; varying vec3 vD; void main(){ vec3 d = normalize(vD); float h = d.y;
        vec3 c = mix(vec3(.07, .08, .11), vec3(.02, .025, .04), smoothstep(0., .7, h)) + vec3(.2, .11, .05) * exp(-abs(h) * 10.) * .5;
        if (h < 0.) c = mix(vec3(.09, .095, .11), c, exp(h * 6.));
        float m = dot(d, md); c += vec3(1.5, 1.6, 1.8) * smoothstep(.9993, .9996, m) + vec3(.2, .24, .32) * pow(max(m, 0.), 30.);
        gl_FragColor = vec4(c, 1.); }`,
    })))
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(es, 0.02).texture, (scene.environmentIntensity = 1)
  }
  const moon = new THREE.DirectionalLight(0x9aaadc, 1), hemi = new THREE.HemisphereLight(0x46526e, 0x0a0c12, 0.5)
  moon.position.copy(MD).multiplyScalar(500), scene.add(moon, moon.target, hemi)

  // ---- the lamps: lights that live in the shaders (station floods and downlights, the snowcat's headlamps, street lamps);
  //      every lit material and the snow read them. w: intensity; direction + cos of the cone (or −2: all round)
  const NL = 18, LMP = Array.from({ length: NL }, () => new THREE.Vector4(0, -1e4, 0, 0)), LMD = Array.from({ length: NL }, () => new THREE.Vector4(0, -1, 0, -2)), LMC = Array.from({ length: NL }, () => new THREE.Color(1, 0.75, 0.45))
  const LU = { LMP: { value: LMP }, LMD: { value: LMD }, LMC: { value: LMC }, uMD: { value: MD } }
  let nl = 0
  const lamp = (p, I, col = 0xffc488, dir = null, cone = 0.5) => { const i = nl++; LMP[i].set(p.x, p.y, p.z, I), LMC[i].set(col); if (dir) { const d = dir.clone().normalize(); LMD[i].set(d.x, d.y, d.z, Math.cos(cone)) } return i }
  const LAMPS = `uniform vec4 LMP[${NL}]; uniform vec4 LMD[${NL}]; uniform vec3 LMC[${NL}]; uniform vec3 uMD; varying vec3 vWP;
    vec3 lamps(vec3 p, vec3 n){ vec3 s = vec3(0.); for (int i = 0; i < ${NL}; i++) { vec3 d = LMP[i].xyz - p; float r2 = dot(d, d); vec3 l = d * inversesqrt(r2 + 1e-4);
      float sp = LMD[i].w < -1.5 ? 1. : smoothstep(LMD[i].w, LMD[i].w + .15, dot(-l, LMD[i].xyz)); s += LMC[i] * (LMP[i].w * sp * max(dot(n, l), 0.) / (r2 + 1.)); } return s; }`
  // patch a standard material: the world position, the lamps, and any extra code (cache keys kept apart per patch)
  const lit = (mat, key, x = {}) => {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, LU, x.uniforms || {})
      sh.vertexShader = `varying vec3 vWP; ${x.vpre || ''}\n` + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wq = instanceMatrix * wq;
        #endif
        vWP = (modelMatrix * wq).xyz; ${x.vmain || ''}`)
      sh.fragmentShader = `${LAMPS}\n${NOISE}\n${x.fpre || ''}\n` + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>\n${x.color || ''}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 wN = normalize((vec4(normal, 0.) * viewMatrix).xyz);
          totalEmissiveRadiance += diffuseColor.rgb * lamps(vWP, wN); ${x.emis || ''}`)
    }
    mat.customProgramCacheKey = () => 'r17' + key
    return mat
  }
  const std = (o, key, x) => lit(new THREE.MeshStandardMaterial(o), key, x)

  // ---- the ground: snow, rock where it's steep (strata, snow on the ledges), glints in the snow close by
  {
    // a grid fine over the gorge and round the stations (≈1.2 m), coarse far out (10 m)
    const axis = (lo, hi, fine) => { const a = []; for (let v = lo; v < hi; ) { a.push(v); const d = Math.min(...fine.map(([c, w]) => Math.max(0, Math.abs(v - c) - w))); v += lerp(1.25, d > 400 ? 10 : 5, smooth(d / 60)) } a.push(hi); return a }
    const xs = axis(-1300, 1300, [[-10, 100], [XA, 40], [XB, 40]]), zs = axis(-1300, 1300, [[0, 230]]), nx = xs.length, pos = new Float32Array(nx * zs.length * 3), idx = []
    zs.forEach((z, j) => xs.forEach((x, i) => pos.set([x, ground(x, z), z], (j * nx + i) * 3)))
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)), g.setIndex(idx)
    g.computeVertexNormals(), paint(g, (c, x, y, z) => c.setRGB(0.6, 0.63, 0.7).multiplyScalar(0.82 + 0.3 * fbm2(x * 0.06, z * 0.06)))
    const m = std({ vertexColors: true, roughness: 0.88, envMapIntensity: 0.6 }, 'terr', {
      color: `vec3 n0 = normalize((vec4(normalize(vNormal), 0.) * viewMatrix).xyz);
        float rk = smoothstep(.5, .3, n0.y + (fbm(vWP.xz * .05) - .5) * .14);
        float st = fbm(vec2(vWP.y * .3 + fbm(vWP.xz * .02) * 2., (vWP.x + vWP.z) * .008));
        vec3 rock = mix(vec3(.045, .045, .05), vec3(.15, .14, .13), st) * (.8 + .4 * fbm(vWP.xz * .15 + vWP.y * .2));
        rock = mix(rock, vec3(.42, .45, .52), smoothstep(.62, .78, fbm(vec2(vWP.y * .5, (vWP.x - vWP.z) * .05))) * .5);   // snow plastered on the faces in streaks
        diffuseColor.rgb = mix(diffuseColor.rgb, rock, rk); float snowM = 1. - rk;`,
      emis: `vec3 cl = floor(vWP * 24.); float gh = h31(cl);
        if (gh > .982) { vec3 vd = normalize(cameraPosition - vWP); vec3 fn = normalize(wN + (vec3(h31(cl + 1.7), h31(cl + 3.1), h31(cl + 5.3)) - .5) * 1.8);
          float gl = pow(max(dot(reflect(-vd, fn), uMD), 0.), 40.) * smoothstep(45., 8., length(cameraPosition - vWP)); totalEmissiveRadiance += vec3(.8, .9, 1.) * gl * snowM * 6. * uMoon; }`,
      fpre: 'uniform float uMoon;', uniforms: { uMoon: (LU.uMoon = { value: 1 }) },
    })
    scene.add(new THREE.Mesh(g, m))
  }
  // ---- far mountains all round, beyond the ground: ridges under snow, the moon on their faces, hazed by the distance
  const FAR = { storm: { value: 1 }, md: { value: MD }, flash: { value: 0 } }
  {
    const NA = 360, NRr = 26, pos = [], idx = []
    for (let j = 0; j <= NRr; j++) for (let i = 0; i <= NA; i++) {
      const a = (i / NA) * TAU, r = 1200 + 4600 * (j / NRr) ** 1.6, x = Math.cos(a) * r, z = Math.sin(a) * r, rise = smooth((r - 1200) / 1600)
      pos.push(x, -60 + rise * (260 + 900 * ridged(x * 0.0007 + 9, z * 0.0007, 6) ** 1.4 + 300 * smooth(x / 3000)), z)
    }
    for (let j = 0; j < NRr; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i; idx.push(a, a + NA + 1, a + 1, a + 1, a + NA + 1, a + NA + 2) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setIndex(idx), g.computeVertexNormals()
    scene.add(new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: FAR, fog: false,
      vertexShader: `varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float storm, flash; uniform vec3 md; varying vec3 vW, vN; ${NOISE}
        void main(){ vec3 n = normalize(vN); float rk = smoothstep(.75, .55, n.y + (fbm(vW.xz * .01) - .5) * .4);
          vec3 alb = mix(vec3(.6, .63, .7), vec3(.05, .05, .055), rk), c = alb * (max(dot(n, md), 0.) * (.05 + .6 * (1. - storm)) + .05 + flash * .8);
          float d = length(vW - cameraPosition), hz = 1. - exp(-d * mix(.00028, .0011, storm));
          gl_FragColor = vec4(mix(c, vec3(.052, .058, .078), hz), 1.); }`,
    })))
  }
  // a heightmap for the shaders that need to know where the ground is (cloud and spindrift fade out against it)
  const HM = 256, hm = new Float32Array(HM * HM)
  for (let j = 0; j < HM; j++) for (let i = 0; i < HM; i++) hm[j * HM + i] = ground(-900 + (i / (HM - 1)) * 1800, -900 + (j / (HM - 1)) * 1800)
  const tH = new THREE.DataTexture(hm, HM, HM, THREE.RedFormat, THREE.FloatType); tH.needsUpdate = true

  // ---- the frozen river along the gorge floor, and the frozen waterfall coming down its east wall
  const iceM = std({ vertexColors: true, roughness: 0.14, metalness: 0, envMapIntensity: 1.6 }, 'ice')
  {
    const NZ = 360, pos = [], col = [], idx = []
    let ymin = []
    for (let i = 0; i <= NZ; i++) { const z = -900 + (i / NZ) * 1800; let m = 1e9, xm = 0; for (let x = gx(z) - 40; x < gx(z) + 40; x += 1) { const y = ground(x, z); if (y < m) (m = y), (xm = x) } ymin.push([xm, m]) }
    ymin = ymin.map((_, i) => { let s = 0, w = 0; for (let k = -4; k <= 4; k++) { const q = ymin[clamp(i + k, 0, NZ)]; s += q[1], w++ } return [ymin[i][0], s / w] })
    for (let i = 0; i <= NZ; i++) {
      const z = -900 + (i / NZ) * 1800, [xm, y] = ymin[i]
      for (let k = 0; k <= 8; k++) { const x = xm - 16 + k * 4; pos.push(x, y + 0.9, z); const sn = smooth((fbm2(x * 0.08, z * 0.05) - 0.45) / 0.15); col.push(lerp(0.05, 0.55, sn), lerp(0.08, 0.58, sn), lerp(0.12, 0.66, sn)) }
    }
    for (let i = 0; i < NZ; i++) for (let k = 0; k < 8; k++) { const a = i * 9 + k; idx.push(a, a + 9, a + 1, a + 1, a + 9, a + 10) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)), g.setIndex(idx), g.computeVertexNormals()
    scene.add(new THREE.Mesh(g, iceM))
  }
  const FALL = { z: 88 }
  {
    // the curtain: columns of ice hugging the wall, from a lip 70 m up to the floor, fluted, thickest at the bottom
    const zc = FALL.z, xw = (y, z) => { let a = gx(z), b = gx(z) + 160; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; ground(m, z) < y ? (a = m) : (b = m) } return (a + b) / 2 }
    let yb = 1e9; for (let x = gx(zc) - 10; x < gx(zc) + 30; x++) yb = Math.min(yb, ground(x, zc))
    const yt = yb + 72, NU = 60, NV = 70, pos = [], col = [], idx = []
    FALL.yb = yb, FALL.yt = yt, FALL.x = xw(yb + 30, zc)
    for (let v = 0; v <= NV; v++) for (let u = 0; u <= NU; u++) {
      const fv = v / NV, y = yt - fv * (yt - yb), wid = lerp(11, 24, smooth(fv)) * (0.85 + 0.3 * fbm2(fv * 3, 1)), fu = u / NU - 0.5, z = zc + fu * 2 * wid
      const flute = Math.pow(Math.abs(Math.sin(fu * 22 + fbm2(fu * 4, fv * 2) * 3)), 0.6), edge = smooth((0.5 - Math.abs(fu)) / 0.2)
      const falls = smooth((Math.sin(fu * 9.5 + 1.3 + 0.8 * fbm2(fv * 2, 5)) + 0.35 + fv * 0.6) / 0.6), th = edge * falls * (0.6 + 2.6 * smooth(fv) + 1.4 * flute) * (0.7 + 0.6 * fbm2(fu * 8, fv * 6)) + 0.12
      const xs0 = xw(y, z) - 0.25, x = lerp(xs0, Math.min(xs0, lerp(xw(yt - 1, z), xw(yb + 3, z), fv) - 0.6), smooth((0.5 - Math.abs(fu)) / 0.35)) - th * edge, blue = 0.5 + 0.5 * flute
      pos.push(x, y + (fv > 0.97 ? 0 : 0), z), col.push(lerp(0.5, 0.68, blue) * (0.75 + 0.25 * falls), lerp(0.62, 0.76, blue) * (0.75 + 0.25 * falls), lerp(0.68, 0.8, blue) * (0.75 + 0.25 * falls))
    }
    for (let v = 0; v < NV; v++) for (let u = 0; u < NU; u++) { const a = v * (NU + 1) + u; idx.push(a, a + 1, a + NU + 1, a + 1, a + NU + 2, a + NU + 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)), g.setIndex(idx), g.computeVertexNormals()
    const m = std({ vertexColors: true, roughness: 0.22, envMapIntensity: 1.4, side: THREE.DoubleSide }, 'fall', { emis: 'totalEmissiveRadiance += vec3(.02, .07, .1) * pow(1. - abs(dot(wN, normalize(cameraPosition - vWP))), 2.) * (.5 + uMoon);', fpre: 'uniform float uMoon;', uniforms: { uMoon: LU.uMoon } })
    scene.add(new THREE.Mesh(g, m))
    // the columns: great icicles grown down the curtain from its ledges, fused at the foot
    { const cg = new THREE.LatheGeometry([[0, 0.06], [0.55, 0.03], [0.92, -0.06], [1, -0.16], [0.82, -0.4], [0.5, -0.72], [0.22, -0.92], [0.04, -1]].map(([r, y]) => new THREE.Vector2(r, y)), 9), q = cg.attributes.position
      for (let i = 0; i < q.count; i++) { const a = Math.atan2(q.getZ(i), q.getX(i)), y = q.getY(i), k = 1 + 0.18 * Math.sin(a * 3 + y * 9) + 0.12 * Math.sin(y * 23); q.setX(i, q.getX(i) * k), q.setZ(i, q.getZ(i) * k) }
      cg.computeVertexNormals(); paint(cg, (c, x, y) => c.setRGB(0.5, 0.7, 0.8).lerp(new THREE.Color(0.7, 0.75, 0.82), smooth(-y)))
      const n = 260, cm = new THREE.InstancedMesh(cg, m, n); seed(66)
      for (let i = 0; i < n; i++) { const fv = rr() ** 0.7, y = yt - fv * (yt - yb) * 0.85, wid = lerp(11, 24, smooth(fv)), z = zc + rr(-1, 1) * wid * 0.9, len = rr(3, 14) * (0.6 + fv), r = rr(0.35, 1.3) * (0.6 + fv * 0.8); cm.setMatrixAt(i, M(Math.min(xw(y, z) - 0.4, lerp(xw(yt - 1, z), xw(yb + 3, z), fv) - 0.6) - r * 0.9 - 1, Math.max(y, yb + len), z, rr(-0.06, 0.06), rr(TAU), rr(-0.06, 0.06), V(r, len, r))) }
      scene.add(cm)
      const mound = new THREE.SphereGeometry(1, 24, 10, 0, TAU, 0, Math.PI / 2); paint(mound, c => c.setRGB(0.55, 0.72, 0.8)); const mm = new THREE.Mesh(mound, m); mm.position.set(xw(yb + 2, zc) - 5, yb - 1, zc), mm.scale.set(9, 7, 17), scene.add(mm) }
    // icicles along the lip and the edges of the curtain
    const ig = new THREE.ConeGeometry(0.25, 1, 5).rotateX(Math.PI).translate(0, -0.5, 0), n = 160, im = new THREE.InstancedMesh(ig, m, n); seed(55)
    for (let i = 0; i < n; i++) { const z = FALL.z + rr(-30, 30), y = yt + rr(-3, 1), x = xw(y, z) - 0.3; im.setMatrixAt(i, M(x, y, z, 0, 0, 0, V(rr(0.5, 1.2), rr(0.8, 4.5), rr(0.5, 1.2)))) }
    // (cones point down: rotateX(π) flips the cone, so its tip hangs below the root)
    scene.add(im)
  }

  // ---- firs where the slope allows, laden with snow
  {
    const parts = [new THREE.CylinderGeometry(0.18, 0.3, 2.4, 6).translate(0, 1.2, 0)]
    for (let i = 0; i < 6; i++) {
      const r = 2.7 * (1 - i / 6.4), h = 3 - i * 0.28, y0 = 1.2 + i * 1.75, c = new THREE.ConeGeometry(r, h, 10, 2), q = c.attributes.position
      for (let k = 0; k < q.count; k++) if (q.getY(k) < -h / 2 + 0.01) { const a = Math.atan2(q.getZ(k), q.getX(k)); q.setY(k, q.getY(k) - 0.35 * (0.5 + 0.5 * Math.sin(a * 5 + i * 2))) }
      c.computeVertexNormals(), parts.push(c.translate(0, y0 + h / 2, 0))
    }
    parts.push(new THREE.ConeGeometry(0.5, 1.6, 6).translate(0, 12.4, 0))
    const tg = mergeGeometries(parts.map(only)); paint(tg, (c, x, y, z, nx, ny) => { const r = Math.hypot(x, z); c.setRGB(0.02, 0.045, 0.03).lerp(new THREE.Color(0.56, 0.6, 0.67), smooth((ny - 0.25) / 0.3) * (0.55 + 0.45 * hash(Math.floor(y * 3) + Math.floor(Math.atan2(z, x) * 3))) * (r > 0.5 ? 1 : 0.6)) })
    const pts = []; seed(12)
    for (let i = 0; i < 40000 && pts.length < 9000; i++) {
      const x = rr(-850, 850), z = rr(-850, 850), e = 2, ny = (2 * e) / Math.hypot(ground(x + e, z) - ground(x - e, z), 2 * e, ground(x, z + e) - ground(x, z - e))
      if (ny < 0.86 || fbm2(x * 0.01, z * 0.01) < 0.42 || Math.abs(z) < 12 || Math.abs(x - gx(z)) < 58 + 30 * fbm2(z * 0.02, 3) || STA.some(s => Math.abs(x - s.cx) < s.hx + 6 && Math.abs(z) < s.hz + 6)) continue
      pts.push([x, ground(x, z), z, rr(0.6, 1.35)])
    }
    const im = new THREE.InstancedMesh(tg, std({ vertexColors: true, roughness: 0.9 }, 'fir'), pts.length)
    pts.forEach(([x, y, z, k], i) => im.setMatrixAt(i, M(x, y - 0.4, z, rr(-0.04, 0.04), rr(TAU), 0, V(k, k * rr(0.85, 1.2), k)))), scene.add(im)
  }
  // ---- the village down the valley: chalets with lit windows, a church, street lamps; cars on the valley road
  const winM = std({ vertexColors: true, roughness: 0.7 }, 'win', { emis: 'totalEmissiveRadiance += vColor.rgb * step(.5, vColor.r - vColor.b) * step(.3, vColor.g) * 2.2;' })
  {
    const hs = []; const wall = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), roof = new THREE.CylinderGeometry(0.75, 0.75, 1.1, 3).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).scale(1, 0.55, 1).rotateY(Math.PI / 2).translate(0, 1.22, 0)
    paint(wall, c => c.setRGB(0.16, 0.11, 0.08)), paint(roof, (c, x, y, z, nx, ny) => c.setRGB(0.62, 0.64, 0.72).multiplyScalar(ny > 0.2 ? 1 : 0.3))
    hs.push(wall, roof)
    for (const [fx, fy, s] of [[-0.25, 0.35, 1], [0.25, 0.35, 1], [-0.25, 0.75, 1], [0.25, 0.75, 0.7]]) { const w = new THREE.PlaneGeometry(0.16, 0.18).translate(fx, fy, 0.505); paint(w, c => c.setRGB(1, 0.62, 0.28).multiplyScalar(s)); hs.push(w, w.clone().rotateY(Math.PI)) }
    for (const fz of [-0.2, 0.2]) { const w = new THREE.PlaneGeometry(0.16, 0.18).rotateY(Math.PI / 2).translate(0.505, 0.4, fz); paint(w, c => c.setRGB(1, 0.6, 0.26)); hs.push(w) }
    const hg = mergeGeometries(hs.map(only)), list = []; seed(4)
    const valley = (x, z) => ground(x, z)
    for (let i = 0; i < 4000 && list.length < 340; i++) {
      const near = i % 5 === 0, x = near ? rr(-300, -245) : rr(-720, -330), z = near ? rr(-90, 90) : rr(-260, 260) + 0.25 * x
      if (near && Math.abs(z) < 18) continue
      const e = 3, ny = (2 * e) / Math.hypot(valley(x + e, z) - valley(x - e, z), 2 * e, valley(x, z + e) - valley(x, z - e)); if (ny < 0.9) continue
      list.push([x, valley(x, z), z, rr(TAU), rr(7, 12), rr(5, 7), rr(7, 10)])
    }
    const im = new THREE.InstancedMesh(hg, winM, list.length), col = new THREE.Color()
    list.forEach(([x, y, z, a, w, h, d], i) => { im.setMatrixAt(i, M(x, y - 0.6, z, 0, a, 0, V(w, h, d))), im.setColorAt(i, col.setScalar(hash(i * 3.1) < 0.28 ? 0.15 : 1)) }), scene.add(im)
    // the church: nave, tower, lit clock and windows
    const cx = -470, cz = -40, cy = ground(cx, cz), B = bag()
    B.add(paint(new THREE.BoxGeometry(12, 9, 24).translate(0, 4.5, 0), c => c.setRGB(0.5, 0.48, 0.45)), winM, M(cx, cy, cz))
    B.add(paint(new THREE.CylinderGeometry(0.1, 9.5, 5, 4).rotateY(Math.PI / 4).scale(0.9, 1, 1.8).translate(0, 11.5, 0), (c, x, y, z, nx, ny) => c.setRGB(0.6, 0.62, 0.7)), winM, M(cx, cy, cz))
    B.add(paint(new THREE.BoxGeometry(5, 26, 5).translate(0, 13, 0), c => c.setRGB(0.5, 0.48, 0.45)), winM, M(cx, cy, cz + 14))
    B.add(paint(new THREE.ConeGeometry(3.8, 12, 4).rotateY(Math.PI / 4).translate(0, 32, 0), c => c.setRGB(0.55, 0.57, 0.65)), winM, M(cx, cy, cz + 14))
    for (const s of [-1, 1]) B.add(paint(new THREE.CircleGeometry(1.1, 20).translate(0, 21, 2.52), c => c.setRGB(1, 0.75, 0.4)), winM, M(cx, cy, cz + 14, 0, s > 0 ? 0 : Math.PI, 0))
    for (let k = 0; k < 4; k++) for (const s of [-1, 1]) B.add(paint(new THREE.PlaneGeometry(1.2, 3.2).rotateY((s * Math.PI) / 2).translate(s * 6.02, 4.5, -8 + k * 5), c => c.setRGB(1, 0.6, 0.25)), winM, M(cx, cy, cz))
    B.build(scene)
  }
  // street lamps: points of warm light along the village streets
  const VLAMP = []
  {
    seed(8); const p = []
    for (let i = 0; i < 160; i++) { const x = rr(-700, -320), z = rr(-240, 240) + 0.25 * x; p.push(x, ground(x, z) + 5, z) }
    for (let i = 0; i < 18; i++) { const x = -300 + i * 3, z = 16 + Math.sin(i) * 2; p.push(x, ground(x, z) + 4.5, z), VLAMP.push(V(x, ground(x, z) + 4.5, z)) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffb060, size: 2.6, map: glowTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })))
  }
  // cars on the valley road: pairs of headlamps and tail lamps, out and back along the road through the village
  const road = u => { const x = lerp(-780, -300, u), z = -150 + 0.3 * x + 60 * Math.sin(u * 5); return V(x, ground(x, z) + 0.9, z) }
  const cars = Array.from({ length: 8 }, (_, i) => { const g = new THREE.Group(); for (const s of [-0.7, 0.7]) { const h = halo(0xfff0d0, 3.2, 0.9); h.position.set(2.2, 0, s), g.add(h); const r = halo(0xff2010, 1.6, 0.7); r.position.set(-2.2, 0, s), g.add(r) } scene.add(g); return { g, u0: i / 8, dir: i % 2 ? 1 : -1, k: 1 + (i % 3) } })

  // ---- the line's geometry: the rope's shape (static: weight and the cabins on it; the ringing; the sheave trains)
  const mode = [0, 1].map(() => Array.from({ length: NS - 1 }, () => ({ a: 0, w: 0, m0: 0, m1: 0, m2: 0 })))
  const loads = [[], []]
  const staticY = (li, i, x) => {
    const a = SUP[i], b = SUP[i + 1], L = b.x - a.x, u = x - a.x
    let y = a.y + ((b.y - a.y) * u) / L - (MU * G * u * (L - u)) / (2 * HT)
    for (const xk of loads[li]) { if (xk <= a.x || xk >= b.x) continue; const uk = xk - a.x; y -= (MC * G * (u < uk ? u * (L - uk) : uk * (L - u))) / (HT * L) }
    return y
  }
  const spanY = (li, i, x) => staticY(li, i, x) + mode[li][i].a * Math.sin((Math.PI * (x - SUP[i].x)) / (SUP[i + 1].x - SUP[i].x))
  // over each support the rope runs round the sheave train: a smooth min (over a hump) or max (in a dip) of the two spans
  for (let j = 1; j < NS - 1; j++) { const e = 0.5, sl = (staticY(0, j - 1, SUP[j].x) - staticY(0, j - 1, SUP[j].x - e)) / e, sr = (staticY(0, j, SUP[j].x + e) - staticY(0, j, SUP[j].x)) / e; SUP[j].hump = sl > sr, (SUP[j].k = Math.max(Math.abs(sl - sr) * 2.6, 0.01)) }
  const ropeY = (li, x) => {
    const i = spanOf(x), j = x - SUP[i].x < SUP[i + 1].x - x ? i : i + 1
    let y = spanY(li, i, x)
    if (j > 0 && j < NS - 1 && Math.abs(x - SUP[j].x) < 3.2) {
      const yl = spanY(li, j - 1, x), yr = spanY(li, j, x), k = SUP[j].k, h = Math.max(k - Math.abs(yl - yr), 0) / k
      y = SUP[j].hump ? Math.min(yl, yr) - (h * h * k) / 4 : Math.max(yl, yr) + (h * h * k) / 4
    }
    return y
  }
  // ---- where a cabin is on the circuit: phase τ → grip position, heading, and what it is doing
  const sIn = u => { // distance along a station's rail after u seconds in it: brake (cosine ramp), creep, launch
    const A = VR - VS
    if (u < TR) return VS * u + A * (u / 2 + (TR / (2 * Math.PI)) * Math.sin((Math.PI * u) / TR))
    const s1 = VS * TR + (A * TR) / 2
    if (u < TST - TR) return s1 + VS * (u - TR)
    const w = u - (TST - TR)
    return s1 + VS * (TST - 2 * TR) + VS * w + A * (w / 2 - (TR / (2 * Math.PI)) * Math.sin((Math.PI * w) / TR))
  }
  const YA = SUP[0].y, YB = SUP[NS - 1].y
  const W = { p: V(), h: V(), seg: 0, s: 0, u: 0, x: 0 }
  const where = (tau, o = W) => {
    let u = mod(tau, TC)
    if (u < TUP) { const x = XA + E + VR * u; o.p.set(x, ropeY(0, x), RW), o.h.set(1, 0, 0), (o.seg = 0), (o.x = x); return o }
    u -= TUP
    if (u < TST) { const s = sIn(u); (o.seg = 1), (o.s = s), (o.u = u); if (s < E) o.p.set(XB - E + s, YB, RW), o.h.set(1, 0, 0); else if (s < E + Math.PI * RW) { const a = (s - E) / RW; o.p.set(XB + RW * Math.sin(a), YB, RW * Math.cos(a)), o.h.set(Math.cos(a), 0, -Math.sin(a)) } else o.p.set(XB - (s - E - Math.PI * RW), YB, -RW), o.h.set(-1, 0, 0); return o }
    u -= TST
    if (u < TUP) { const x = XB - E - VR * u; o.p.set(x, ropeY(1, x), -RW), o.h.set(-1, 0, 0), (o.seg = 2), (o.x = x); return o }
    u -= TUP
    { const s = sIn(u); (o.seg = 3), (o.s = s), (o.u = u); if (s < E) o.p.set(XA + E - s, YA, -RW), o.h.set(-1, 0, 0); else if (s < E + Math.PI * RW) { const a = (s - E) / RW; o.p.set(XA - RW * Math.sin(a), YA, -RW * Math.cos(a)), o.h.set(-Math.cos(a), 0, Math.sin(a)) } else o.p.set(XA + (s - E - Math.PI * RW), YA, RW), o.h.set(1, 0, 0); return o }
  }
  const tauOf = (k, t) => t + k * TS + T0

  // ---- the simulation
  const ven = x => 1 + 0.35 * Math.exp(-(((x + 10) / 85) ** 2))
  const windAt = (p, t, o) => { const tt = t - (p.x * WD.x + p.z * WD.z) / UF; return o.copy(WD).multiplyScalar(wspd(mod(tt / LOOP, 1)) * ven(p.x)).add(gust.v) }
  const gust = { v: V() }
  const cab = Array.from({ length: NCAB }, () => ({ u: V(0, -1, 0), w: V(), P: [V(), V(), V()], acc: V(), vel: V(), seg: 0, s: 0, uu: 0, h: V(1, 0, 0) }))
  const kD = (0.5 * 1.25 * 1.1 * 5.2) / MC, tw = V(), tf = V(), tv = V(), DOWN = V(0, -1, 0)
  let simT = 0
  const step = (t, dt) => {
    loads[0].length = loads[1].length = 0
    for (let k = 0; k < NCAB; k++) { where(tauOf(k, t)); if (W.seg === 0) loads[0].push(W.x); else if (W.seg === 2) loads[1].push(W.x) }
    mode.forEach((L, li) => L.forEach((md, i) => {
      const a = SUP[i], b = SUP[i + 1], len = b.x - a.x; if (len < E + 1) return
      const m = staticY(li, i, (a.x + b.x) / 2); md.m2 = md.m1, (md.m1 = md.m0), (md.m0 = m)
      const forcing = md.m2 !== 0 ? -(md.m0 - 2 * md.m1 + md.m2) / (dt * dt) : 0, om = (Math.PI / len) * Math.sqrt(HT / (MU + (MC * 1.5) / len))
      md.w += (-om * om * md.a - 2 * 0.05 * om * md.w + 0.8 * forcing) * dt, (md.a += md.w * dt)
    }))
    for (let k = 0; k < NCAB; k++) {
      const c = cab[k]; where(tauOf(k, t)); c.seg = W.seg, (c.s = W.s), (c.uu = W.u), c.h.copy(W.h)
      c.P.unshift(c.P.pop()), c.P[0].copy(W.p)
      if (c.P[2].lengthSq() > 0) c.acc.copy(c.P[0]).addScaledVector(c.P[1], -2).add(c.P[2]).divideScalar(dt * dt).clampLength(0, 30), c.vel.copy(c.P[0]).sub(c.P[1]).divideScalar(dt); else c.acc.set(0, 0, 0)
      // the cabin's velocity: the grip's plus the swing; the air's relative to it; the drag
      tv.copy(c.vel).addScaledVector(c.w, LP), windAt(tf.copy(W.p).addScaledVector(c.u, LP), t, tw).sub(tv)
      const inSt = c.seg === 1 || c.seg === 3, shield = inSt ? 0.15 : 1
      tf.copy(tw).multiplyScalar(kD * tw.length() * shield).add(V(0, -G, 0).sub(c.acc)).divideScalar(LP)
      tf.addScaledVector(c.u, -tf.dot(c.u)).addScaledVector(c.w, -0.16)
      if (inSt && c.s > 5 && c.s < 2 * E + Math.PI * RW - 1) tf.addScaledVector(tv.copy(c.u).sub(DOWN), -7).addScaledVector(c.w, -3.2)   // the guide rail
      c.w.addScaledVector(tf, dt).addScaledVector(c.u, -c.w.lengthSq() * dt), c.u.addScaledVector(c.w, dt).normalize(), c.w.addScaledVector(c.u, -c.w.dot(c.u))
    }
    gust.v.multiplyScalar(Math.exp(-dt / 3))
  }
  // settle into the loop's rhythm, keep the state at the loop's start (after three loops each cabin is where the one SH
  // places behind it started, so the states are handed along)
  const PRE = 3, SH = (PRE * (LOOP / TS)) % NCAB
  for (let k = 0; k < PRE * LOOP * HZ; k++) step(k / HZ, 1 / HZ)
  const S0 = { mode: JSON.stringify(mode), cab: cab.map((_, k) => { const c = cab[mod(k - SH, NCAB)]; return [c.u.clone(), c.w.clone(), c.P.map(v => v.clone())] }) }
  // (n loops on, cabin k stands where cabin k + 5n started: it takes that one's state)
  const restore = (n = 0) => { JSON.parse(S0.mode).forEach((L, li) => L.forEach((m, i) => Object.assign(mode[li][i], m))); cab.forEach((c, k) => { const [u, w, P] = S0.cab[mod(k + n * (LOOP / TS), NCAB)]; c.u.copy(u), c.w.copy(w), P.forEach((v, j) => c.P[j].copy(v)) }), (simT = n * LOOP) }
  restore()

  // ---- materials
  const steelM = std({ vertexColors: true, roughness: 0.45, metalness: 0.75, envMapIntensity: 0.8 }, 'steel')
  const darkM = std({ color: 0x1c1e22, roughness: 0.5, metalness: 0.6 }, 'dark')
  const concM = std({ vertexColors: true, roughness: 0.92 }, 'conc')
  const lampM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.62).multiplyScalar(4), fog: true })
  const redM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.04).multiplyScalar(3) })
  const snowy = (r, g, b, k = 0.55) => (c, x, y, z, nx, ny) => c.setRGB(r, g, b).lerp(new THREE.Color(0.62, 0.65, 0.72), smooth((ny - k) / 0.2))

  // ---- the pylons: lattice towers, ladder and cage, the head with its crossarm, catwalk, sheave trains, warning lights
  const B = bag(), aviation = [], SHV = []
  SUP.forEach((s, j) => {
    if (s.st) return
    const gy = ground(s.x, 0), top = s.y - 1.5, h = top - gy, wb = 2.4 + h * 0.06, wt = 0.75, wAt = y => lerp(wb, wt, y / h), sc = snowy(0.28, 0.3, 0.33)
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const bx = s.x + a * wb, bz = b * wb, by = ground(bx, bz) - 0.3
      B.add(paint(tube(V(bx, by, bz), V(s.x + a * wt, top, b * wt), 0.17, 6), sc), steelM)
      B.add(paint(new THREE.BoxGeometry(1.5, 1.6, 1.5), snowy(0.35, 0.34, 0.33)), concM, M(bx, by - 0.2, bz))
    }
    for (let y = Math.max(0, ground(s.x + wb, wb) - gy, ground(s.x - wb, -wb) - gy) + 0.5; y < h - 1; y += 2.8) {
      const y1 = Math.min(y + 2.8, h - 0.4), w0 = wAt(y), w1 = wAt(y1)
      for (const f of [-1, 1]) for (const sg of [-1, 1]) {
        B.add(paint(tube(V(s.x + sg * w0, gy + y, f * w0), V(s.x - sg * w1, gy + y1, f * w1), 0.045, 4), sc), steelM)
        B.add(paint(tube(V(s.x + f * w0, gy + y, sg * w0), V(s.x + f * w1, gy + y1, -sg * w1), 0.045, 4), sc), steelM)
      }
      for (const f of [-1, 1]) B.add(paint(tube(V(s.x - w0, gy + y, f * w0), V(s.x + w0, gy + y, f * w0), 0.05, 4), sc), steelM), B.add(paint(tube(V(s.x + f * w0, gy + y, -w0), V(s.x + f * w0, gy + y, w0), 0.05, 4), sc), steelM)
    }
    // the ladder up the middle, in its cage
    for (const dz of [-0.22, 0.22]) B.add(tube(V(s.x, gy, dz), V(s.x, top, dz), 0.025, 4), darkM)
    for (let y = gy + 0.3; y < top; y += 0.3) B.add(tube(V(s.x, y, -0.22), V(s.x, y, 0.22), 0.015, 3), darkM)
    for (let y = gy + 2.5; y < top; y += 1.1) B.add(new THREE.TorusGeometry(0.42, 0.012, 3, 14).rotateX(Math.PI / 2).translate(-0.3, 0, 0), darkM, M(s.x, y, 0))
    // the head: crossarm, catwalk with railings, two sheave trains on rocker beams
    B.add(paint(new THREE.BoxGeometry(1.1, 0.8, 2 * RW + 2.4), snowy(0.3, 0.32, 0.35)), steelM, M(s.x, top + 0.2, 0))
    B.add(paint(new THREE.BoxGeometry(0.9, 0.05, 2 * RW + 3.4), snowy(0.16, 0.17, 0.18, 0.5)), steelM, M(s.x + 1.0, top - 0.15, 0))
    B.add(tube(V(s.x + 1.42, top + 0.85, -(RW + 1.7)), V(s.x + 1.42, top + 0.85, RW + 1.7), 0.025, 4), darkM)
    for (let k = 0; k <= 8; k++) B.add(tube(V(s.x + 1.42, top - 0.15, -(RW + 1.7) + (k * (2 * RW + 3.4)) / 8), V(s.x + 1.42, top + 0.85, -(RW + 1.7) + (k * (2 * RW + 3.4)) / 8), 0.02, 4), darkM)
    for (const li of [0, 1]) {
      const z = li ? -RW : RW, xs = Array.from({ length: 8 }, (_, k) => s.x - 2.2 + k * 0.63)
      const ys = xs.map(x => ropeY(li, x)), sgn = s.hump ? -1 : 1
      B.add(paint(tube(V(xs[0] - 0.3, ys[0] + sgn * 0.42, z + 0.24), V(xs[7] + 0.3, ys[7] + sgn * 0.42, z + 0.24), 0.08, 4), snowy(0.3, 0.32, 0.35)), steelM)
      B.add(paint(tube(V(xs[0] - 0.3, ys[0] + sgn * 0.42, z - 0.24), V(xs[7] + 0.3, ys[7] + sgn * 0.42, z - 0.24), 0.08, 4), snowy(0.3, 0.32, 0.35)), steelM)
      B.add(tube(V(s.x, top + 0.5, z), V(s.x, ys[3] + sgn * 0.45, z), 0.12, 6), steelM)
      xs.forEach((x, k) => { const y = ys[k] + sgn * 0.27; SHV.push(M(x, y, z, 0, 0, 0)) })
    }
    // the red warning lamps on the crossarm's ends
    B.add(tube(V(s.x, top + 0.6, 0), V(s.x, top + 2.2, 0), 0.05, 5), darkM)
    for (const dz of [0]) { const p = V(s.x, top + 2.3, dz); B.add(new THREE.SphereGeometry(0.12, 8, 6), redM, M(p.x, p.y, p.z)); const hl = halo(0xff2010, 1.6, 0.7); hl.position.copy(p), scene.add(hl), aviation.push(hl) }
    // icicles under the crossarm
    seed(j * 7); for (let k = 0; k < 14; k++) B.add(new THREE.ConeGeometry(0.035, rr(0.2, 0.7), 4).rotateX(Math.PI).translate(0, -0.2, 0), iceM, M(s.x + rr(-0.5, 0.5), top - 0.2, rr(-RW - 1, RW + 1)))
  })
  {
    const sg = new THREE.CylinderGeometry(0.25, 0.25, 0.12, 16).rotateX(Math.PI / 2), tg = new THREE.TorusGeometry(0.24, 0.035, 5, 16)
    const sm = new THREE.InstancedMesh(mergeGeometries([only(paint(sg, c => c.setRGB(0.45, 0.47, 0.5))), only(paint(tg, c => c.setRGB(0.06, 0.06, 0.07)))]), steelM, SHV.length)
    SHV.forEach((m, i) => sm.setMatrixAt(i, m)), scene.add(sm)
  }

  const stander = jk => mergeGeometries([paint(new THREE.CapsuleGeometry(0.22, 0.6, 4, 10).translate(0, 1.15, 0), c => c.setRGB(...jk)), paint(new THREE.SphereGeometry(0.12, 12, 8).translate(0, 1.75, 0), c => c.setRGB(0.55, 0.4, 0.32)), paint(new THREE.SphereGeometry(0.13, 12, 6, 0, TAU, 0, Math.PI / 2).translate(0, 1.78, 0), c => c.setRGB(0.6, 0.05, 0.04)), ...[-0.1, 0.1].map(z => paint(new THREE.BoxGeometry(0.15, 0.8, 0.15).translate(0, 0.4, z), c => c.setRGB(0.07, 0.07, 0.08)))].map(only))
  // ---- the stations: a bench of concrete, the platform round the U, a curved roof on steel columns, glass windbreaks,
  //      the bullwheel turning under the roof, the rail and the tyre conveyor, a control cabin, floodlights on masts
  const bulls = [], glassM = new THREE.MeshStandardMaterial({ color: 0x0c1018, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.32, envMapIntensity: 1.6, depthWrite: false })
  STA.forEach((st, si) => {
    const xs = st.x, d = st.d, y0 = st.y0, Ys = y0 + HS, x0 = xs + d * (RW + 6), x1 = xs - d * (E + 3), cx = (x0 + x1) / 2, Lx = Math.abs(x0 - x1)
    // bench and platform
    B.add(paint(new THREE.BoxGeometry(Lx + 6, 6, 2 * (RW + 7)), snowy(0.34, 0.33, 0.32, 0.6)), concM, M(cx, y0 - 2.4, 0))
    const plat = new THREE.Shape(); plat.absarc(0, 0, RW + 4.2, -Math.PI / 2, Math.PI / 2, false), plat.lineTo(-E - 1, RW + 4.2), plat.lineTo(-E - 1, RW + 1.05), plat.lineTo(0, RW + 1.05), plat.absarc(0, 0, RW + 1.05, Math.PI / 2, -Math.PI / 2, true), plat.lineTo(-E - 1, -RW - 1.05), plat.lineTo(-E - 1, -RW - 4.2), plat.lineTo(0, -RW - 4.2)
    const pg = new THREE.ExtrudeGeometry(plat, { depth: 1.05, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2)
    B.add(paint(pg, (c, x, y, z, nx, ny) => c.setRGB(0.13, 0.13, 0.14).multiplyScalar(ny > 0.5 ? 1 : 1.8)), concM, M(xs, y0 - 0.05, 0, 0, d > 0 ? 0 : Math.PI, 0))
    // the yellow edge along the platform, ribbed mats, the attendant by the bullwheel end
    for (const sz of [-1, 1]) { B.add(paint(new THREE.BoxGeometry(E + 1, 0.02, 0.22), c => c.setRGB(0.75, 0.55, 0.05)), concM, M(xs - d * (E + 1) / 2, y0 + 1.01, sz * (RW + 1.2))); for (let k = 0; k < 7; k++) B.add(paint(new THREE.BoxGeometry(1.6, 0.025, 1.1), c => c.setRGB(0.06, 0.06, 0.065)), concM, M(xs - d * (2 + k * 2.1), y0 + 1.01, sz * (RW + 2.3))) }
    { const ar = new THREE.TorusGeometry(RW + 1.2, 0.11, 2, 40, Math.PI).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2); B.add(paint(ar, c => c.setRGB(0.75, 0.55, 0.05)), concM, M(xs, y0 + 1.01, 0, 0, d > 0 ? 0 : Math.PI, 0)) }
    B.add(stander(si ? [0.9, 0.35, 0.05] : [0.1, 0.25, 0.6]), winM, M(xs + d * (RW + 2.4), y0 + 1, RW + 2.2, 0, -d * 2.2, 0))
    // yellow safety edge
    // the roof: a flattened half-tube along the line, capped round the bullwheel end, snow on top
    const R0 = RW + 6.5, roofG = []
    const arch = new THREE.CylinderGeometry(R0, R0, E + 3, 40, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).scale(1, 0.32, 1).translate(-(E + 3) / 2, 0, 0)
    const cap = new THREE.SphereGeometry(R0, 40, 12, Math.PI / 2, Math.PI, 0, Math.PI / 2).scale(1, 0.32, 1)
    for (const g of [arch, cap]) roofG.push(paint(g, (c, x, y, z, nx, ny) => c.setRGB(0.25, 0.26, 0.28).lerp(new THREE.Color(0.66, 0.69, 0.76), smooth((ny - 0.35) / 0.25))))
    roofG.forEach(g => { B.add(g, concM, M(xs, Ys + 1.9, 0, 0, d > 0 ? 0 : Math.PI, 0)); B.add(flip(paint(g.clone().scale(0.985, 0.95, 0.985).translate(0, -0.12, 0), c => c.setRGB(0.1, 0.1, 0.11))), steelM, M(xs, Ys + 1.9, 0, 0, d > 0 ? 0 : Math.PI, 0)) })
    // roof edge band (light strip under the roof's rim)
    for (let k = 0; k <= 4; k++) for (const sz of [-1, 1]) B.add(tube(V(xs - d * (k * (E + 2)) / 4, y0 + 0.6, sz * (R0 - 0.5)), V(xs - d * (k * (E + 2)) / 4, Ys + 1.9, sz * (R0 - 0.5)), 0.16, 8), steelM)
    for (let k = 0; k < 6; k++) for (const sz of [-1, 1]) B.add(new THREE.BoxGeometry(2.2, 0.08, 0.3), lampM, M(xs - d * (k * 3.2 - 1), Ys + 2.9, sz * (RW + 2.6)))
    // windbreaks along the sides: glass panes in frames
    for (const sz of [-1, 1]) for (let k = 0; k < 5; k++) { const xa = xs - d * (k * (E + 2)) / 5, xb = xs - d * ((k + 1) * (E + 2)) / 5; B.add(new THREE.PlaneGeometry(Math.abs(xb - xa) - 0.2, 3.2), glassM, M((xa + xb) / 2, y0 + 3.4, sz * (R0 - 0.6), 0, Math.PI / 2 - (Math.PI / 2) * 1, 0)); B.add(tube(V(xa, y0 + 1.8, sz * (R0 - 0.6)), V(xa, y0 + 5, sz * (R0 - 0.6)), 0.05, 4), darkM) }
    // the bullwheel: rim, spokes, hub, its shaft up through the roof to the drive
    const bw = new THREE.Group(); bw.position.set(xs, Ys - 0.6, 0), scene.add(bw), bulls.push({ g: bw, d })
    const BW = bag(); BW.add(new THREE.TorusGeometry(RW, 0.09, 6, 64).rotateX(Math.PI / 2), steelM); BW.add(new THREE.CylinderGeometry(RW - 0.05, RW - 0.05, 0.22, 64, 1, true), darkM); BW.add(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 12), steelM)
    for (let k = 0; k < 8; k++) BW.add(tube(V(0, 0, 0), V(Math.cos((k * TAU) / 8) * RW, 0, Math.sin((k * TAU) / 8) * RW), 0.07, 5), steelM)
    BW.build(bw)
    B.add(new THREE.CylinderGeometry(0.22, 0.22, 3.2, 10), steelM, M(xs, Ys + 1, 0)), B.add(paint(new THREE.BoxGeometry(3.4, 2.2, 3), snowy(0.3, 0.3, 0.32, 0.6)), steelM, M(xs, Ys + 3.9, 0))
    // the rail the detached cabins run on, its hangers, the tyres that drive them
    const rp = []; for (let k = 0; k <= 120; k++) { where(si ? TUP + (k / 120) * TST * 0.999 : TC - TST + (k / 120) * TST * 0.999, W); rp.push(W.p.clone().add(V(0, 0.32, 0))) }
    B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp), 240, 0.07, 6), steelM)
    for (let k = 0; k <= 120; k += 4) { B.add(tube(rp[k], rp[k].clone().add(V(0, 1.5, 0)), 0.04, 4), darkM); B.add(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 10).rotateX(Math.PI / 2), darkM, M(rp[k].x, rp[k].y + 0.1, rp[k].z, 0, Math.atan2(-(rp[Math.min(k + 1, 120)].z - rp[k].z), rp[Math.min(k + 1, 120)].x - rp[k].x), 0)) }
    // the control cabin on the platform, lit, and a pair of lamp masts at the station's mouth throwing light down the line
    B.add(paint(new THREE.BoxGeometry(3, 2.6, 2.6).translate(0, 1.3, 0), (c, x, y, z) => c.setRGB(0.5, 0.12, 0.1).lerp(new THREE.Color(1, 0.7, 0.4), y > 0.9 && y < 2.1 && Math.abs(x) < 1.35 ? 1 : 0)), winM, M(xs + d * (RW + 2.4), y0 + 1, -(RW + 3.2), 0, Math.PI / 2, 0))
    B.add(paint(new THREE.BoxGeometry(3.4, 0.25, 3).translate(0, 2.7, 0), c => c.setRGB(0.6, 0.63, 0.7)), concM, M(xs + d * (RW + 2.4), y0 + 1, -(RW + 3.2), 0, Math.PI / 2, 0))
    for (const sz of [-1, 1]) {
      const mp = V(xs - d * (E + 2), y0 + 0.6, sz * (RW + 7.5)), top = mp.clone().add(V(0, 9, 0))
      B.add(tube(mp, top, 0.12, 6), darkM), B.add(new THREE.BoxGeometry(0.5, 0.35, 0.7), darkM, M(top.x, top.y, top.z))
      B.add(new THREE.PlaneGeometry(0.4, 0.55).rotateY(-d * Math.PI / 2), lampM, M(top.x - d * 0.26, top.y, top.z))
      const dir = V(-d * 1, -0.45, -sz * 0.25).normalize(), bm = beam(46, 0.25, 9, 0xffe2b8, 0.09); bm.position.copy(top), bm.lookAt(top.clone().add(dir)), scene.add(bm)
      lamp(top, 40, 0xffd6a0, dir, 0.42); const hl = halo(0xffe0b0, 3, 0.9); hl.position.copy(top).addScaledVector(dir, 0.4), scene.add(hl)
    }
    lamp(V(xs - d * E * 0.45, Ys + 2.4, 0), 16, 0xffcf98)
    for (const sz of [-1, 1]) for (const k of [0.5, 3.5]) lamp(V(xs - d * (k * 3.2 - 1), Ys + 2.8, sz * (RW + 2.6)), 7, 0xffd8a8)
  })
  lamp(V(-290, ground(-290, 16) + 4.5, 16), 8, 0xffb468)
  B.build(scene)

  // ---- the rope: segments along every span and round the bullwheels; a fine line as well so it reads from far away
  const NX = 620, NB = 28, NSEG = 2 * NX + 2 * NB
  const ropeIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.028, 0.028, 1, 6).translate(0, 0.5, 0).rotateX(Math.PI / 2), std({ color: 0x2a2c30, roughness: 0.32, metalness: 0.85, envMapIntensity: 1.2 }, 'rope'), NSEG)
  ropeIM.frustumCulled = false, scene.add(ropeIM)
  const ropeL = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(NSEG * 6), 3)), new THREE.LineBasicMaterial({ color: 0x5a6070, transparent: true, opacity: 0.55 }))
  ropeL.frustumCulled = false, scene.add(ropeL)
  const ropeVis = (li, x) => ropeY(li, x) - 0.6 * (smooth((XA + E - 2 - x) / 3) + smooth((x - (XB - E + 2)) / 3))

  // ---- the cabins: a rounded shell, the window band all round, a sliding door on the outer side, the roof with its snow,
  //      the hanger and grip; inside, benches, a ceiling lamp; skis in the racks outside; its number
  const shellM = std({ vertexColors: true, roughness: 0.32, metalness: 0.35, envMapIntensity: 1.2, side: THREE.DoubleSide }, 'shell')
  const inM = std({ vertexColors: true, roughness: 0.75 }, 'cabin-in')
  const cabGlass = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { md: { value: MD }, flash: { value: 0 }, moonK: { value: 1 }, wdir: { value: WD } }]),
    vertexShader: `varying vec3 vL, vN, vW; #include <fog_pars_vertex>
      void main(){ vL = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition; #include <fog_vertex> }`.replace(/#include <(\w+)>/g, '\n#include <$1>\n'),
    fragmentShader: `uniform vec3 md, wdir; uniform float flash, moonK; varying vec3 vL, vN, vW; ${NOISE} #include <fog_pars_fragment>
      void main(){
        vec3 v = normalize(vW - cameraPosition), n = normalize(vN); if (dot(n, v) > 0.) n = -n;
        float c = clamp(-dot(n, v), 0., 1.), F = .04 + .96 * pow(1. - c, 5.);
        vec3 r = reflect(v, n); float h = r.y;
        vec3 sky = mix(vec3(.07, .08, .11), vec3(.02, .025, .04), smoothstep(0., .7, h)) + vec3(.2, .11, .05) * exp(-abs(h) * 10.) * .5;
        if (h < 0.) sky = mix(vec3(.09, .095, .11), sky, exp(h * 6.));
        sky += vec3(2., 2.1, 2.3) * pow(max(dot(r, md), 0.), 300.) * moonK + vec3(.6, .65, .8) * flash;
        // condensation and frost: thicker low down and in the corners, lit warm from inside
        float y = vL.y - (${YC.toFixed(3)}), fr = smoothstep(.55, .9, fbm(vL.xz * 5. + vL.y * 3.) * .6 + smoothstep(0., -.15, y) * .6 + smoothstep(.7, .8, y) * .4);
        float ww = dot(normalize(vN), -wdir), crust = smoothstep(.62, .95, fbm(vL.xz * 26. + vL.y * 19. + 3.) * .75 + ww * .2 + smoothstep(.15, -.2, y) * .45) * smoothstep(.15, .45, ww);
        vec3 col = sky * F + vec3(1., .66, .36) * (fr * .05 + .003);
        float a = clamp(F + fr * .22 + .012, 0., 1.);
        col = mix(col, vec3(.16, .17, .2) * (.3 + .7 * moonK) + vec3(.12, .075, .04) * .5, crust); a = mix(a, 1., crust * .5);
        gl_FragColor = vec4(col, a);
        #include <fog_fragment>
        gl_FragColor.rgb *= gl_FragColor.a;
      }`.replace(/#include <(\w+)>/g, '\n#include <$1>\n'),
    transparent: true, depthWrite: false, fog: true, premultipliedAlpha: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
  // the shell: rings of a rounded rectangle (superellipse), tapering, with the band of windows and the door cut out
  const CA = 1.15, CB = 0.92, NR = 5, DOOR = 0.44
  const ring = (a, b, th) => { const c = Math.cos(th), s = Math.sin(th); return [a * Math.sign(c) * Math.abs(c) ** (2 / NR), b * Math.sign(s) * Math.abs(s) ** (2 / NR)] }
  const prof = y => y < -0.95 ? Math.sqrt(Math.max(0, 1 - ((y + 0.95) / 0.17) ** 2)) * 0.96 : y < 0.8 ? 1 - 0.04 * ((y + 0.15) / 0.95) ** 2 - 0.04 * smooth((-0.15 - y) / 0.8) : 0.96 * Math.sqrt(Math.max(0, 1 - ((y - 0.8) / 0.36) ** 2))
  const THS = (() => { const a = []; for (let i = 0; i < 56; i++) a.push((i / 56) * TAU); const dt = Math.acos((DOOR / CA) ** (NR / 2)); a.push(dt, Math.PI - dt); return a.sort((p, q) => p - q) })()
  const shellPart = (ys, keep, colf) => {
    const pos = [], col = [], idx = [], n = THS.length
    ys.forEach(y => { const k = prof(y); THS.forEach(th => { const [x, z] = ring(CA * k, CB * k, th); pos.push(x, y + YC, z); const c = colf(x, y, z); col.push(c[0], c[1], c[2]) }) })
    for (let r = 0; r < ys.length - 1; r++) for (let i = 0; i < n; i++) {
      const a = r * n + i, b = r * n + ((i + 1) % n), th = (THS[i] + (i === n - 1 ? THS[0] + TAU : THS[i + 1])) / 2, my = (ys[r] + ys[r + 1]) / 2
      if (!keep(th, my)) continue
      idx.push(a, a + n, b, b, a + n, b + n)
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)), g.setIndex(idx), g.computeVertexNormals(); return g
  }
  const isDoor = (th, y) => Math.sin(th) > 0 && Math.abs(Math.cos(th)) ** (2 / NR) * CA < DOOR && y < 0.79 && y > -0.95
  const RED = [0.48, 0.035, 0.03], RED2 = [0.3, 0.02, 0.02], CREAM = [0.75, 0.72, 0.64]
  const livery = (x, y) => (y > -0.36 && y < -0.28 ? CREAM : y < -0.9 ? [0.08, 0.08, 0.09] : y < -0.6 ? RED2 : RED)
  const ysL = [-1.12, -1.08, -1.02, -0.95, -0.8, -0.6, -0.36, -0.28, -0.15], ysG = [-0.15, 0.1, 0.35, 0.6, 0.8], ysR = [0.8, 0.86, 0.95, 1.02, 1.08, 1.12, 1.15, 1.159]
  const cabParts = (() => {
    const shell = shellPart(ysL, (th, y) => !isDoor(th, y), livery), glass = shellPart(ysG, (th, y) => !isDoor(th, y), () => [1, 1, 1])
    const roof = shellPart(ysR, () => true, (x, y) => (y > 1.0 ? [0.55, 0.57, 0.62] : [0.2, 0.21, 0.23]))
    // window frames: the rails top and bottom, the mullions round the band
    const fr = []
    for (const y of [-0.15, 0.8]) fr.push(shellPart([y - 0.03, y + 0.03], (th, my) => !isDoor(th, my), () => [0.1, 0.1, 0.11]).scale(1.012, 1, 1.012))
    for (const th of [0, Math.PI / 4, (3 * Math.PI) / 4, Math.PI, (5 * Math.PI) / 4, (3 * Math.PI) / 2, (7 * Math.PI) / 4, Math.acos((DOOR / CA) ** (NR / 2)), Math.PI - Math.acos((DOOR / CA) ** (NR / 2))]) {
      const [x, z] = ring(CA * 1.005, CB * 1.005, th); fr.push(paint(new THREE.BoxGeometry(0.06, 0.95, 0.06).translate(x, YC + 0.325, z), c => c.setRGB(0.1, 0.1, 0.11)))
    }
    const frame = mergeGeometries(fr.map(only))
    // the hanger (a C-shaped arm round the roof's edge), the grip with its wheels
    const hp = [V(0, -0.1, 0), V(0, -0.6, 0.15), V(0, -1.6, 0.5), V(0, -HL + 0.6, 0.45), V(0, -HL + 0.05, 0.05)]
    const hang = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hp), 24, 0.065, 8)
    const grip = [new THREE.BoxGeometry(0.8, 0.32, 0.36).translate(0, 0.02, 0), new THREE.BoxGeometry(0.5, 0.18, 0.2).translate(0, -0.18, 0)]
    for (const x of [-0.28, 0.28]) grip.push(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 12).rotateX(Math.PI / 2).translate(x, 0.32, 0.2))
    grip.push(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 10).translate(0, -0.9, 0.3))
    const metal = mergeGeometries([hang, ...grip].map(only)); paint(metal, c => c.setRGB(0.32, 0.33, 0.35))
    // inside: floor, two benches facing each other across the ends, the lamp in the ceiling
    const inn = [paint(new THREE.BoxGeometry(2.1, 0.05, 1.7).translate(0, YC - 0.93, 0), c => c.setRGB(0.12, 0.12, 0.13))]
    for (const s of [-1, 1]) inn.push(paint(new THREE.BoxGeometry(0.42, 0.1, 1.5).translate(s * 0.82, YC - 0.5, 0), c => c.setRGB(0.12, 0.2, 0.32)), paint(new THREE.BoxGeometry(0.08, 0.5, 1.5).translate(s * 1.04, YC - 0.22, 0), c => c.setRGB(0.12, 0.2, 0.32)), paint(new THREE.BoxGeometry(0.4, 0.42, 1.5).translate(s * 0.82, YC - 0.76, 0), c => c.setRGB(0.15, 0.15, 0.16)))
    const inner = mergeGeometries(inn.map(only))
    const lampG = new THREE.BoxGeometry(1.1, 0.03, 0.5).translate(0, YC + 0.82, 0)
    // a roof-load of snow, lumpy, lying on the dome
    const snowG = new THREE.SphereGeometry(1, 20, 8, 0, TAU, 0, Math.PI / 2.4), sp = snowG.attributes.position
    for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i); sp.setXYZ(i, x * CA * 0.92, YC + 1.02 + y * 0.2 + 0.03 * Math.sin(x * 9 + z * 7), z * CB * 0.9) }
    snowG.computeVertexNormals(), paint(snowG, c => c.setRGB(0.66, 0.69, 0.76))
    return { shell, glass, roof: mergeGeometries([only(roof), only(snowG)]), frame, metal, inner, lampG }
  })()
  // the door: two leaves (lower panel and glass), flat on the outer side
  const leaf = s => { const lo = new THREE.PlaneGeometry(DOOR, 0.8).translate((s * DOOR) / 2, YC - 0.55, 0), hi = new THREE.PlaneGeometry(DOOR, 0.95).translate((s * DOOR) / 2, YC + 0.325, 0); paint(lo, (c, x, y) => c.setRGB(...livery(x, y - YC))); return { lo, hi, fr: paint(new THREE.BoxGeometry(0.04, 1.7, 0.04).translate(s * DOOR, YC - 0.12, 0.01), c => c.setRGB(0.1, 0.1, 0.11)) } }
  const cabLampM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.85, 0.62).multiplyScalar(1.7), fog: true })
  const JK = [[0.6, 0.08, 0.05], [0.05, 0.2, 0.5], [0.8, 0.6, 0.05], [0.1, 0.4, 0.2], [0.85, 0.85, 0.85], [0.08, 0.08, 0.09], [0.5, 0.1, 0.5], [0.9, 0.35, 0.05]]
  const numTex = (() => { const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 64 }), g = c.getContext('2d'); g.fillStyle = '#fff', (g.font = '600 44px ui-monospace, Menlo, monospace'), (g.textAlign = 'center'), (g.textBaseline = 'middle'); for (let k = 0; k < 17; k++) g.fillText(String(k + 1).padStart(2, '0'), k * 60 + 30, 34); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t })()
  const numM = new THREE.MeshStandardMaterial({ map: numTex, transparent: true, color: 0xe8e2d0, roughness: 0.5, alphaTest: 0.3 })
  const cabs = cab.map((_, k) => {
    const g = new THREE.Group(); scene.add(g)
    const K = bag(); seed(100 + k * 13)
    K.add(cabParts.shell.clone(), shellM), K.add(cabParts.roof.clone(), shellM), K.add(cabParts.frame.clone(), shellM), K.add(cabParts.metal.clone(), shellM), K.add(cabParts.inner.clone(), inM)
    // skis in the racks on the ends
    for (const s of [-1, 1]) { K.add(tube(V(s * 1.17, YC - 0.25, -0.75), V(s * 1.17, YC - 0.25, 0.75), 0.02, 4), shellM); for (let i = 0; i < 4; i++) if (rr() < 0.6) { const c = JK[Math.floor(rr(JK.length))]; for (const dz of [0, 0.085]) { K.add(paint(new THREE.BoxGeometry(0.018, 1.62, 0.07).translate(s * 1.22, YC - 0.36, -0.55 + i * 0.33 + dz), q => q.setRGB(...c)), shellM); K.add(paint(new THREE.BoxGeometry(0.018, 0.12, 0.07).rotateZ(s * 0.35).translate(s * 1.235, YC + 0.5, -0.55 + i * 0.33 + dz), q => q.setRGB(...c)), shellM); K.add(paint(new THREE.BoxGeometry(0.05, 0.16, 0.06).translate(s * 1.24, YC - 0.3, -0.55 + i * 0.33 + dz), q => q.setRGB(0.1, 0.1, 0.11)), shellM) } } }
    K.add(cabParts.lampG.clone(), cabLampM)
    K.build(g)
    const gl = new THREE.Mesh(cabParts.glass, cabGlass); g.add(gl)
    // the doors
    const doors = [-1, 1].map(s => { const d = new THREE.Group(), lv = leaf(s), z = CB * prof(0) + 0.012; const m1 = new THREE.Mesh(lv.lo, shellM), m2 = new THREE.Mesh(lv.hi, cabGlass), m3 = new THREE.Mesh(lv.fr, shellM); d.add(m1, m2, m3), d.position.z = z, g.add(d); return { d, s } })
    // the number, on both sides
    const ng = new THREE.PlaneGeometry(0.34, 0.2), uv = ng.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (k * 60 + 2 + uv.getX(i) * 56) / 1024)
    for (const [z, ry, x] of [[CB * prof(-0.7) + 0.006, 0, 0.72], [-(CB * prof(-0.7) + 0.006), Math.PI, 0]]) { const n = new THREE.Mesh(ng, numM); n.position.set(x, YC - 0.7, z), (n.rotation.y = ry), g.add(n) }
    const L = new THREE.PointLight(0xffb468, 1.3, 0, 2); L.position.y = YC + 0.78, g.add(L)
    const hl = halo(0xffb060, 6, 0.3); hl.position.y = YC + 0.1, g.add(hl)
    return { g, L, doors, hl }
  })

  // ---- the snow: two clouds of flakes round the eye (near streaks, far flurry), driven by the storm's own wind, every
  //      flake lit by the cabins near it and the lamps; and the puffs knocked off the sheaves as each grip runs over them
  const NTAB = 1024, tab = new Float32Array(NTAB * 4)
  let ub = 0; for (let i = 0; i < NTAB; i++) ub += wspd(i / NTAB) / NTAB
  { let D = 0; for (let i = 0; i < NTAB; i++) { const p = i / NTAB, s = wspd(p); tab.set([D - ub * LOOP * p, s, 0, 0], i * 4); D += (s * LOOP) / NTAB } }
  const tW = new THREE.DataTexture(tab, NTAB, 1, THREE.RGBAFormat, THREE.FloatType); tW.needsUpdate = true
  const NLS = NCAB + NL, SLP = Array.from({ length: NLS }, () => new THREE.Vector4()), SLC = Array.from({ length: NLS }, () => new THREE.Color())
  const SU = { phase: U.phase, tW: { value: tW }, wd: { value: WD }, Ubar: { value: ub }, camV: { value: V() }, res: U.res, SLP: { value: SLP }, SLC: { value: SLC }, amb: { value: new THREE.Color() }, flash: { value: 0 }, fogC: { value: scene.fog.color }, fogD: { value: 0.002 }, stormK: { value: 1 } }
  const SNOWV = `attribute vec4 sd; attribute vec2 qd; uniform float phase, B, falls, size, alpha, Ubar, flash, fogD, stormK, near; uniform vec3 wd, camV, amb, fogC, ctr; uniform vec2 res; uniform sampler2D tW;
    uniform vec4 SLP[${NLS}]; uniform vec3 SLC[${NLS}]; varying vec2 vQ; varying float vA, vHL; varying vec3 vC;
    vec2 W(float p){ float x = p * ${NTAB}. - .5, i = floor(x), f = x - i; vec4 a = texture2D(tW, vec2((mod(i, ${NTAB}.) + .5) / ${NTAB}., .5)), b = texture2D(tW, vec2((mod(i + 1., ${NTAB}.) + .5) / ${NTAB}., .5)); return mix(a.xy, b.xy, f); }
    void main(){
      vec3 wb = vec3(-wd.z, 0., wd.x); float L = ${LOOP}.;
      float ca = dot(ctr, wd), cb = dot(ctr, wb), a0 = sd.x * B, b0 = sd.z * B, k = floor(falls + sd.w * 3.);
      float aE = ca + mod(a0 + Ubar * L * phase + W(phase).x - ca + B * .5, B) - B * .5;            // where it is, near enough
      float p2 = fract(phase - aE / ${UF}. / L); vec2 w = W(p2);                              // the wind it's in (fronts travel)
      float a = ca + mod(a0 + Ubar * L * p2 + w.x - ca + B * .5, B) - B * .5;
      float sw = 6.2831853 * (phase * (1. + floor(sd.z * 4.)) + sd.x);
      float b = cb + mod(b0 + .35 * sin(sw) - cb + B * .5, B) - B * .5;
      float y = ctr.y + mod(B * (sd.y - phase * k) - ctr.y + B * .5, B) - B * .5 + .25 * cos(sw);
      // each flake tumbles in its own eddies (stronger as the wind rises), so a gust doesn't move them all as one sheet;
      //   whole cycles per loop, so it comes round
      float k1 = 17. + floor(sd.y * 31.), k2 = 13. + floor(sd.x * 23.), k3 = 9. + floor(sd.w * 19.), T = 6.2831853, ek = .35 + w.y / 12.;
      float T1 = T * (phase * k1 + sd.z), T2 = T * (phase * k2 + sd.y * 1.7), T3 = T * (phase * k3 + sd.x * 2.3);
      vec3 tb = (wd * 1.3 * sin(T1) + wb * 1.0 * sin(T2) + vec3(0., .7 * sin(T3), 0.)) * ek;
      vec3 tv = (wd * 1.3 * cos(T1) * k1 + wb * 1.0 * cos(T2) * k2 + vec3(0., .7 * cos(T3) * k3, 0.)) * ek * T / L;
      vec3 p = wd * a + wb * b + vec3(0., y, 0.) + tb;
      vec3 vel = wd * w.y * (.8 + .4 * sd.x) + tv + vec3(0., -B * k / L, 0.) - camV;
      // what can't be seen (off screen, faded out) is dropped before the lights are summed
      vec4 mv = viewMatrix * vec4(p, 1.), cp = projectionMatrix * mv;
      float dist = length(p - cameraPosition), f0 = alpha * stormK * smoothstep(.5 * B, .32 * B, length(p - ctr)) * smoothstep(.15, .9, -mv.z) * smoothstep(near, near * 2. + .01, dist);
      if (f0 < .003 || any(greaterThan(abs(cp.xy), vec2(cp.w * 1.1 + .5)))) { gl_Position = vec4(0., 0., 2., 1.); vA = 0.; vQ = vec2(0.); vHL = 0.; vC = vec3(0.); return; }
      vec3 c = amb; float ins = 1.;
      for (int i = 0; i < ${NLS}; i++) { vec3 d = SLP[i].xyz - p; float r2 = dot(d, d); c += SLC[i] * (SLP[i].w / (r2 + 1.)); if (i < ${NCAB} && r2 < 1.7) ins = 0.; }
      c += vec3(.75, .8, 1.) * flash * .25;
      vec3 sv = mat3(viewMatrix) * vel * ${(1 / 160).toFixed(5)};
      float l = length(sv.xy); vec2 dir = l > 1e-5 ? sv.xy / l : vec2(1., 0.);
      float r = size * (.5 + sd.w), rp = -mv.z * 1.5 / (res.y * projectionMatrix[1][1]), rq = max(r, rp), hl = l * .5;
      mv.xy += dir * qd.x * (hl + rq) + vec2(-dir.y, dir.x) * qd.y * rq;
      gl_Position = projectionMatrix * mv;
      vQ = vec2(qd.x * (hl + rq), qd.y * rq) / rq; vHL = hl / rq;
      vC = mix(fogC, c, exp(-fogD * fogD * dist * dist));
      vA = f0 * (r * r) / (rq * rq) / (1. + vHL * .6) * ins;
      if (vA < .003) gl_Position = vec4(0., 0., 2., 1.);
    }`
  const SNOWF = `varying vec2 vQ; varying float vA, vHL; varying vec3 vC; void main(){ float d = length(vec2(max(abs(vQ.x) - vHL, 0.), vQ.y)); float a = vA * smoothstep(1., .15, d); if (a < .002) discard; gl_FragColor = vec4(vC * a, a); }`
  const SNOW = []
  const flakes = (n, B, size, falls, alpha, sdS, near = 0) => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('qd', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2)), g.setIndex([0, 1, 2, 0, 2, 3])
    const a = new Float32Array(n * 4); seed(sdS); for (let i = 0; i < n * 4; i++) a[i] = rr(); g.setAttribute('sd', new THREE.InstancedBufferAttribute(a, 4)), (g.instanceCount = n)
    const m = new THREE.ShaderMaterial({ uniforms: { ...SU, B: { value: B }, size: { value: size }, falls: { value: falls }, alpha: { value: alpha }, ctr: { value: V() }, near: { value: near } }, vertexShader: SNOWV, fragmentShader: SNOWF, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false, scene.add(mesh), SNOW.push(mesh); return mesh
  }
  // the drift must come round to where it started each loop: the boxes are whole fractions of a loop's drift
  const BOX = n => (ub * LOOP) / n
  flakes(34000, BOX(Math.round((ub * LOOP) / 26)), 0.008, 2, 0.8, 91), flakes(60000, BOX(Math.round((ub * LOOP) / 120)), 0.028, 3, 0.85, 92)
  // the deep layer: a box out ahead of the eye, for the snow between it and anything far off
  flakes(90000, BOX(Math.round((ub * LOOP) / 240)), 0.045, 3, 0.7, 93, 12)

  // the puffs: each time a grip runs over a sheave train, snow and rime shaken off fall and blow away
  const PUFF = [], NPP = 90
  SUP.forEach((s, j) => { if (s.st) return; PUFF.push([s.x, s.y, RW, mod((s.x - XA - E) / VR - T0, TS)], [s.x, s.y, -RW, mod(TUP + TST + (XB - E - s.x) / VR - T0, TS)]) })
  {
    const n = PUFF.length * NPP, g = new THREE.BufferGeometry(), src = new Float32Array(n * 4), sdA = new Float32Array(n * 4); seed(77)
    PUFF.forEach(([x, y, z, t0], i) => { for (let k = 0; k < NPP; k++) src.set([x, y, z, t0], (i * NPP + k) * 4), sdA.set([rr(), rr(), rr(), rr()], (i * NPP + k) * 4) })
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('src', new THREE.BufferAttribute(src, 4)), g.setAttribute('sd', new THREE.BufferAttribute(sdA, 4))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...SU, time: U.time },
      vertexShader: `attribute vec4 src, sd; uniform float time, fogD, stormK, flash; uniform vec3 wd, amb, fogC; uniform vec2 res; uniform vec4 SLP[${NLS}]; uniform vec3 SLC[${NLS}]; varying float vA; varying vec3 vC;
        void main(){ float age = mod(time - src.w - sd.w * .25, ${TS}.), tq = 1. - exp(-age / .8);
          vec3 p = src.xyz + vec3((sd.x - .5) * 4.4, -.2, (sd.y - .5) * .8) + vec3((sd.z - .5) * 1.5, .6 + sd.z, (sd.x - .5) * 1.5) * .8 * tq + vec3(0., -1.1 - sd.y * .8, 0.) * age + wd * (6. + 6. * stormK) * (age - .8 * tq);
          vec3 c = amb; for (int i = 0; i < ${NLS}; i++) { vec3 d = SLP[i].xyz - p; c += SLC[i] * (SLP[i].w / (dot(d, d) + 1.)); } c += flash;
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; float dist = -mv.z;
          gl_PointSize = clamp((.06 + .4 * sd.x * age) * res.y * projectionMatrix[1][1] * .5 / dist, 1., 24.);
          vA = smoothstep(0., .15, age) * exp(-age * .45) * .5 * min(1., 3. / (1. + age * age)) * smoothstep(1.5, 5., dist); vC = mix(fogC, c, exp(-fogD * fogD * dist * dist)); }`,
      fragmentShader: `varying float vA; varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); float a = vA * smoothstep(.5, .0, r); gl_FragColor = vec4(vC * a, a); }`,
      transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false, scene.add(pts)
  }

  // ---- the sky: dome (cloud glow, the moon when it clears, stars between the clouds), cloud decks, spindrift off the crests
  const SKY = { storm: { value: 1 }, flash: { value: 0 }, md: { value: MD }, phase: U.phase, tH: { value: tH } }
  {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({
      uniforms: SKY, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float storm, flash, phase; uniform vec3 md; varying vec3 vD; ${NOISE}
        void main(){ vec3 d = normalize(vD); float h = max(d.y, 0.), m = dot(d, md);
          vec3 c = mix(vec3(.052, .058, .078), vec3(.01, .013, .026), pow(h, .45)) + vec3(.06, .03, .012) * exp(-h * 9.) * smoothstep(-.1, .6, -d.x);
          c = mix(vec3(.052, .058, .078), c, smoothstep(0., .12, d.y));
          float clear = 1. - storm;
          vec2 sp = d.xz / (d.y + .25) * 700., cel = floor(sp); float hs = h21(cel), st = step(.997, hs) * smoothstep(.3, .0, length(fract(sp) - .5 - (vec2(h21(cel + 7.), h21(cel + 3.)) - .5) * .4)) * smoothstep(.06, .3, h) * (.4 + 3. * (hs - .997) / .003);
          c += vec3(.8, .85, 1.) * st * clear * clear * 1.5;
          c += vec3(.5, .55, .7) * pow(max(m, 0.), 2500.) * (.05 + .5 * clear) + vec3(.3, .33, .42) * pow(max(m, 0.), 120.) * (.02 + .12 * clear) + vec3(.15, .17, .22) * pow(max(m, 0.), 12.) * (.01 + .05 * clear);
          c += vec3(2.2, 2.25, 2.3) * smoothstep(.99990, .99993, m) * (.04 + .96 * clear) * (1. - .2 * fbm(d.xy * 2400.));
          c += vec3(.3, .33, .42) * flash * (.3 + .7 * h);
          gl_FragColor = vec4(c, 1.); }`,
    }))
    dome.renderOrder = -10, scene.add(dome)
    // the decks: noise in layers, thicker in the storm, silver toward the moon, warm over the valley, lit from inside by the flash
    const cm = new THREE.ShaderMaterial({
      uniforms: { ...SKY, k: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float phase, storm, flash, k; uniform vec3 md; uniform sampler2D tH; varying vec3 vW; ${NOISE}
        void main(){ vec2 p = vW.xz * (.0045 + k * .0015) + vec2(${WD.x.toFixed(3)}, ${WD.z.toFixed(3)}) * phase * (5. + k * 2.) + k * 13.;
          float n = fbm(p) * fbm(p * 1.8 + 3.7), cov = mix(.3, .16, storm) + k * .02, d = smoothstep(cov, cov + .22, n);
          float terr = texture2D(tH, clamp((vW.xz + 900.) / 1800., 0., 1.)).r, soft = smoothstep(0., 30., vW.y - terr);
          vec3 v = normalize(vW - cameraPosition); float sil = pow(max(dot(v, md), 0.), 6.);
          vec3 c = mix(vec3(.045, .05, .066), vec3(.095, .1, .12), n) * (.75 + .45 * (1. - storm)) + vec3(.12, .13, .17) * pow(max(dot(v, md), 0.), 30.) * (1. - d * .5) * (1. - storm * .7) + vec3(.2, .1, .04) * smoothstep(700., 150., length(vW.xz - vec2(-520., -120.))) * smoothstep(150., -40., vW.y) * .7;
          c += vec3(.28, .3, .38) * flash * (.3 + n);
          float a = d * soft * mix(.22, .5, storm) * (k < .5 ? .7 : 1.) * smoothstep(2600., 600., length(vW.xz - cameraPosition.xz)) * smoothstep(5., 60., abs(vW.y - cameraPosition.y)) * smoothstep(.03, .2, abs(v.y));
          gl_FragColor = vec4(c, a); }`,
    })
    ;[[250, 1], [320, 2], [400, 3], [490, 4]].forEach(([y, k]) => { const c = new THREE.Mesh(new THREE.PlaneGeometry(5200, 5200).rotateX(-Math.PI / 2), cm.clone()); c.material.uniforms = { ...SKY, k: { value: k } }, (c.position.y = y), (c.renderOrder = 2), scene.add(c) })
    // spindrift: plumes of snow torn off the crests and the station roofs, blown downwind
    const src = []; seed(5)
    for (let i = 0; i < 6000 && src.length < 26; i++) { const x = rr(-500, 700), z = rr(-600, 600), y = ground(x, z); if (y > ground(x - 30 * WD.x, z - 30 * WD.z) + 9 && y > ground(x + 25 * WD.x, z + 25 * WD.z) + 4) src.push([x, y + 1, z]) }
    const NPS = 110, g = new THREE.BufferGeometry(), s4 = new Float32Array(src.length * NPS * 4), q4 = new Float32Array(src.length * NPS * 4)
    src.forEach(([x, y, z], i) => { for (let k = 0; k < NPS; k++) s4.set([x + rr(-12, 12), y, z + rr(-12, 12), rr()], (i * NPS + k) * 4), q4.set([rr(), rr(), rr(), rr()], (i * NPS + k) * 4) })
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(src.length * NPS * 3), 3)), g.setAttribute('src', new THREE.BufferAttribute(s4, 4)), g.setAttribute('sd', new THREE.BufferAttribute(q4, 4))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...SU, storm: SKY.storm }, transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 src, sd; uniform float phase, storm, fogD; uniform vec3 wd, amb, fogC; uniform vec2 res; varying float vA; varying vec3 vC;
        void main(){ float k = 3. + floor(sd.x * 3.), age = fract(src.w + phase * k), T = ${LOOP}. / k;
          vec3 p = src.xyz + wd * (age * T * (9. + 9. * storm)) + vec3((sd.y - .5) * 2., .2 + sd.z * .6, (sd.z - .5) * 2.) * age * T * 1.6;
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; float dist = -mv.z;
          gl_PointSize = clamp((2. + age * 22.) * res.y * projectionMatrix[1][1] * .5 / dist, 1., 260.);
          vA = sin(3.14159 * age) * .1 * (.25 + .75 * storm) * smoothstep(20., 60., dist); vC = mix(fogC, amb * 1.5, exp(-fogD * fogD * dist * dist) * .9 + .1); }`,
      fragmentShader: `varying float vA; varying vec3 vC; ${NOISE} void main(){ vec2 q = gl_PointCoord - .5; float r = length(q); float a = vA * smoothstep(.5, .0, r) * (.6 + .8 * vn(q * 5. + vA * 40.)); gl_FragColor = vec4(vC * a, a); }`,
    })
    const pts = new THREE.Points(g, m); pts.frustumCulled = false, scene.add(pts)
  }

  // ---- the snowcat grooming the piste below the mountain station: lit cab, amber beacon, two headlamps (and their beams)
  const CAT = (() => {
    const g = new THREE.Group(), K = bag(); scene.add(g)
    K.add(paint(new THREE.BoxGeometry(4.6, 1.1, 3).translate(0, 1.15, 0), c => c.setRGB(0.6, 0.06, 0.04)), shellM)
    K.add(paint(new THREE.BoxGeometry(1.9, 1.3, 2.4).translate(0.7, 2.3, 0), (c, x, y, z) => c.setRGB(...(y > 1.8 ? [0.6, 0.06, 0.04] : [1, 0.68, 0.36]))), winM)
    for (const z of [-1.25, 1.25]) K.add(paint(new THREE.BoxGeometry(5, 0.9, 0.9).translate(0, 0.45, z), c => c.setRGB(0.05, 0.05, 0.05)), darkM)
    K.add(paint(new THREE.BoxGeometry(0.35, 1.1, 4.6).translate(3.1, 0.6, 0), c => c.setRGB(0.4, 0.4, 0.42)), steelM)
    K.add(paint(new THREE.BoxGeometry(1.4, 0.6, 4.2).translate(-3.2, 0.4, 0), c => c.setRGB(0.25, 0.25, 0.27)), steelM)
    for (const z of [-0.8, 0.8]) K.add(new THREE.BoxGeometry(0.06, 0.2, 0.3), lampM, M(2.32, 1.4, z))
    K.build(g)
    const bcn = halo(0xffa020, 3, 1); bcn.position.set(0.7, 3.2, 0), g.add(bcn)
    const beams = [-0.8, 0.8].map(z => { const b = beam(34, 0.2, 6, 0xfff0d8, 0.08); b.position.set(2.4, 1.4, z), b.lookAt(V(30, -4, z * 3)), g.add(b); return b })
    const hls = [-0.8, 0.8].map(z => { const h = halo(0xfff0d8, 2.4, 0.9); h.position.set(2.45, 1.4, z), g.add(h); return h })
    const L1 = lamp(V(), 0, 0xfff0d8, V(1, -0.1, 0), 0.38), L2 = lamp(V(), 0, 0xfff0d8, V(1, -0.1, 0), 0.38)
    return { g, bcn, L1, L2 }
  })()
  const catAt = (t, o) => { const a = (TAU * t) / LOOP, x = XB - 60 + 38 * Math.sin(a), z = 70 + 22 * Math.sin(2 * a); return o.set(x, ground(x, z), z) }

  if (!REC) renderer.domElement.addEventListener('pointerdown', () => { if (!pointer.active) return; const f = V(); camera.getWorldDirection(f), (f.y = 0), f.normalize(), gust.v.addScaledVector(f, 16) })

  // ---- the camera: shots across the loop
  const CAM = { p: V(), l: V(), up: V(0, 1, 0), fov: 40, fog: 0.0024 }
  const ST = STA.map(s => s.y0), body = (t, tau, o) => { const k = mod(Math.round((tau - t - T0) / TS), NCAB); return o.set(0, YC, 0).applyMatrix4(cabs[k].g.matrix) }
  const P1 = V(), P2 = V(), H1 = V()
  const WC = { p: V(), h: V() }
  const SHOTS = [
    // a long lens from the valley side, up the line: pylons, cabins coming down at us and climbing away, the mountain
    [0, 12, t => { const u = t / 12; CAM.p.set(lerp(-176, -168, u), lerp(27, 31, u), lerp(31, 22, u)); CAM.l.set(80, lerp(112, 116, u), -2), (CAM.fov = lerp(20, 18, u)), (CAM.fog = 0.0015) }],
    // hanging between the lines at window height: one cabin overtakes on the right, one comes down past on the left
    [12, 21, t => { const u = (t - 12) / 9, x = lerp(-33, -29, u); CAM.p.set(x, ropeY(0, x) - 4.0, 0.8); body(t, t + 18, P1), body(t, t + 126, P2); P1.lerp(P2, smooth((t - 14.8) / 1.6)); CAM.l.set(x + 40, ropeY(0, x + 40) - 6.5, 0.2).lerp(P1, 0.8 * smooth((t - 12.6) / 1.2) * (1 - smooth((t - 17.2) / 1.6))), (CAM.fov = 56), (CAM.fog = 0.0024) }],
    // just off the pylon on the gorge's lip, by its sheaves: a cabin climbs up out of the gorge and passes close below,
    //   another leaves down into it
    [21, 32, t => { const s = SUP[4]; CAM.p.set(s.x - 2.6, s.y - 1.1, RW + 2.3); body(t, t + 18, P1); CAM.l.set(s.x - 50, s.y - 19, lerp(1, -3, smooth((t - 26) / 3))).lerp(P1, 0.85 * smooth((t - 22) / 2) * (1 - smooth((t - 25.4) / 1.4))), (CAM.fov = 54), (CAM.fog = 0.0024) }],
    // the lull: from out over the gorge, tracking a cabin across the span as one coming down crosses it, the gust front
    [32, 46, t => { body(t, t - 6, P1); const x = P1.x; CAM.p.set(x + 10, ropeY(0, x) - 5, 62); CAM.l.copy(P1).add(V(2, -1, 0)), (CAM.fov = 26), (CAM.fog = 0.0014) }],
    // out over the gorge above the lip, down the line: the pylon, cabins going down and coming up, the valley beyond;
    //   the storm back harder, thundersnow over the valley
    [46, 60, t => { const u = (t - 46) / 14; CAM.p.set(lerp(62, 54, u), lerp(69, 72, u), lerp(72, 62, u)); CAM.l.set(-60, lerp(41, 38, u), -5), (CAM.fov = 24), (CAM.fog = 0.0019) }],
  ]
  const shotOf = t => { const m = mod(t, LOOP); for (let i = 0; i < SHOTS.length; i++) { const [a, b] = SHOTS[i]; if ((m >= a && m < b) || (m + LOOP >= a && m + LOOP < b)) return i } return 0 }
  const camAt = t => { const s = SHOTS[shotOf(t)], m = mod(t, LOOP); CAM.fog = 0.0024, CAM.up.set(0, 1, 0), s[2](m < s[0] ? m + LOOP : m) }

  const mB = new THREE.Matrix4(), q = new THREE.Quaternion(), ZZ = V(0, 0, 1), xa = V(), ya = V(), za = V(), tmp = V(), tmp2 = V(), prevCam = V(), sc1 = V(1, 1, 1)
  let lastT = -1
  return t => {
    if (t < simT - 0.5 || (REC && t < simT)) restore()
    else if (t - simT > 3) restore(Math.floor(t / LOOP))   // back from a hidden tab: pick the loop up at its last start
    while (simT < t) step(simT, 1 / HZ), (simT += 1 / HZ)
    const p = mod(t / LOOP, 1), S = storm(p), fl = flashAt(t), clear = 1 - S
    // the light: the moon through the cloud, the flash
    moon.intensity = 0.1 + 0.6 * clear + 1.1 * fl, moon.color.setRGB(0.6, 0.67, 0.86).lerp(new THREE.Color(0.85, 0.9, 1), clamp(fl)), (hemi.intensity = 0.27 + 0.15 * clear + 0.25 * fl)
    LU.uMoon.value = 0.15 + clear, SKY.storm.value = FAR.storm.value = S, (FAR.flash.value = fl), (SKY.flash.value = fl), (cabGlass.uniforms.flash.value = fl), (cabGlass.uniforms.moonK.value = 0.1 + clear)
    SU.flash.value = fl, SU.amb.value.setRGB(0.2, 0.22, 0.28).multiplyScalar(0.55 + 0.6 * clear), (SU.stormK.value = 0.25 + 0.75 * S)
    // the rope
    let k = 0
    const pa = ropeL.geometry.attributes.position.array
    const seg = (a, b) => { const d = tmp2.copy(b).sub(a), l = d.length(); q.setFromUnitVectors(ZZ, d.divideScalar(l)); mB.compose(a, q, sc1.set(1, 1, l)); ropeIM.setMatrixAt(k, mB); pa.set([a.x, a.y, a.z, b.x, b.y, b.z], k * 6), k++ }
    const A = V(), Bq = V()
    for (const li of [0, 1]) { const z = li ? -RW : RW; for (let i = 0; i < NX; i++) { const x0 = XA + (i / NX) * DX, x1 = XA + ((i + 1) / NX) * DX; seg(A.set(x0, ropeVis(li, x0), z), Bq.set(x1, ropeVis(li, x1), z)) } }
    for (const [x, y, s] of [[XB, YB - 0.6, 1], [XA, YA - 0.6, -1]]) for (let i = 0; i < NB; i++) { const a0 = (i / NB) * Math.PI, a1 = ((i + 1) / NB) * Math.PI; seg(A.set(x + s * Math.sin(a0) * RW, y, s * Math.cos(a0) * RW), Bq.set(x + s * Math.sin(a1) * RW, y, s * Math.cos(a1) * RW)) }
    ropeIM.instanceMatrix.needsUpdate = true, (ropeL.geometry.attributes.position.needsUpdate = true)
    bulls.forEach(b => (b.g.rotation.y = (-b.d * VR * t) / RW))
    // the cabins
    cab.forEach((c, i) => {
      const C2 = cabs[i]; where(tauOf(i, t))
      ya.copy(c.u).negate(), xa.copy(W.h).addScaledVector(ya, -W.h.dot(ya)).normalize(), za.crossVectors(xa, ya)
      mB.makeBasis(xa, ya, za).setPosition(W.p), C2.g.matrixAutoUpdate = false, C2.g.matrix.copy(mB), C2.g.matrixWorldNeedsUpdate = true
      // the doors open while it creeps round the bullwheel
      const inSt = W.seg === 1 || W.seg === 3, op = inSt ? smooth((W.u - TR - 1) / 1.6) * smooth((TST - TR - 1 - W.u) / 1.6) : 0
      C2.doors.forEach(({ d, s }) => { d.position.x = s * op * (DOOR - 0.03), (d.position.z = CB * prof(0) + 0.012 + 0.05 * Math.min(1, op * 4)) })
      C2.L.intensity = 1.3 * (0.97 + 0.03 * Math.sin(t * 2.3 + i))
      tmp.set(0, YC + 0.4, 0).applyMatrix4(mB); SLP[i].set(tmp.x, tmp.y, tmp.z, 3.2), SLC[i].setRGB(1, 0.62, 0.3)
    })
    for (let i = 0; i < NL; i++) SLP[NCAB + i].copy(LMP[i]).setW(LMP[i].w * 0.02), SLC[NCAB + i].copy(LMC[i])
    // the snowcat
    { const P = catAt(t, tmp), P2 = catAt(t + 0.2, tmp2), h = P2.sub(P).setY(0).normalize(), e = 2, nx = ground(P.x - e, P.z) - ground(P.x + e, P.z), nz = ground(P.x, P.z - e) - ground(P.x, P.z + e), up = V(nx, 2 * e, nz).normalize(), fx = h.clone().addScaledVector(up, -h.dot(up)).normalize(), fz = V().crossVectors(fx, up)
      CAT.g.matrixAutoUpdate = false, CAT.g.matrix.makeBasis(fx, up, fz).setPosition(P), (CAT.g.matrixWorldNeedsUpdate = true), CAT.bcn.material.opacity = 0.3 + 0.7 * Math.max(0, Math.sin(t * TAU * 1.5)) ** 4
      for (const [L, z] of [[CAT.L1, -0.8], [CAT.L2, 0.8]]) { const lp = V(2.5, 1.4, z).applyMatrix4(CAT.g.matrix); LMP[L].set(lp.x, lp.y, lp.z, 30); LMD[L].set(fx.x, fx.y - 0.12, fx.z, Math.cos(0.38)) } }
    aviation.forEach((h, i) => (h.material.opacity = 0.15 + 0.85 * smooth(Math.sin(TAU * t + i) * 3)))
    cars.forEach(c => { const u = mod(c.u0 + (c.dir * t * c.k) / LOOP, 1), P = road(u), P2 = road(mod(u + 0.002 * c.dir, 1)); c.g.position.copy(P), c.g.lookAt(P2), c.g.rotateY(-Math.PI / 2) })
    // the camera
    camAt(t)
    if (DBG && DBG.cam) { CAM.p.set(...DBG.cam.p), CAM.l.set(...DBG.cam.l), (CAM.fov = DBG.cam.fov || 40) }
    camera.position.copy(CAM.p), camera.up.copy(CAM.up), camera.lookAt(CAM.l), (camera.fov = CAM.fov), camera.updateProjectionMatrix(), camera.updateMatrixWorld(true)
    // the cabins' glow fades when the eye is close (else it fogs the whole cabin)
    cabs.forEach(C2 => (C2.hl.material.opacity = 0.3 * smooth((camera.position.distanceTo(tmp.setFromMatrixPosition(C2.g.matrix).add(V(0, YC, 0))) - 7) / 18) * clamp(CAM.fov / 40, 0.3, 1)))
    scene.fog.density = CAM.fog * (0.7 + 0.6 * S), (SU.fogD.value = scene.fog.density)
    const dt = t - lastT; SU.camV.value.copy(camera.position).sub(prevCam).divideScalar(Math.max(dt, 1e-3)); if (dt <= 0 || dt > 0.2 || SU.camV.value.length() > 60) SU.camV.value.set(0, 0, 0)
    { const f = camera.getWorldDirection(tmp2); SNOW.forEach((m, i) => { const c = m.material.uniforms.ctr.value.copy(camera.position); if (i === 2) c.addScaledVector(f, m.material.uniforms.B.value * 0.44) }) }
    prevCam.copy(camera.position), (lastT = t)
    if (DBG) Object.assign(DBG, { SU, camera, scene, ropeY, SUP, cab, where, tauOf, W, FALL, ground, STA, VR, VS, TUP })
  }
}, { loop: LOOP, eye: [-60, 60, 120], fog: 0.0024, bloom: 0.5, parallax: 0, poster: 0.45, blend: 1 })
