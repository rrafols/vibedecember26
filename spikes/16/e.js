// e · santa's run: an old natural-ice bobsleigh run on a forested mountainside on Christmas Eve, and Santa taking it. A
// trough of packed snow glazed with ice, five hundred metres of it, snaking down the slope through a right-hander, a
// horseshoe, an S, under a footbridge, round the shamrock to the finish, the outer walls banked past the vertical to an
// overhanging lip; stands full of people with lanterns, chalets with lit windows, a decorated tree at the finish, strings
// of coloured lights sagging along both lips, sixteen floodlamps on gallows poles. Santa's sleigh comes down it behind
// eight reindeer in pairs and Rudolph leading, lifts off past the finish, flies a wide arc over the valley across the
// moon, and comes back down onto the top of the run for the next pass.
// What is simulated: the whole loop is integrated when the page loads (480 Hz, semi-implicit Euler, two loops; the second
// is kept, its last half second blended into the end of the first so it runs on into itself). The sleigh is a 6-DOF rigid
// body (mass, box inertia tensor, quaternion orientation, Euler's equations for the spin) standing on eight runner points
// and four guard points; each touches the analytic trough (a pipe of radius 1.8 m between the lips) through a penalty
// spring-damper, with anisotropic Coulomb friction (μ 0.012 along the runner, 0.18 across), the front runners steered
// by Santa toward the run's heading and down off the wall when he rides above the balance line; gravity, quadratic air
// drag and angular damping act on it. The team are five bodies (four pairs, Rudolph): their hooves hold them to the ice
// (penalty contact), drive them toward a pace with limited force and hold them near the balance line on the banking; the
// wheelers are fixed to the sleigh by shafts (a stiff spring at the shaft tips, so the sleigh is towed and steered through
// them), the other pairs by sprung traces that pull and push. Past the finish the team flies: each body follows a timed
// Hermite path with a PD force (magic, but forces) while the sleigh hangs from the shafts on a lift applied above its
// centre of mass, so it banks into the turns and swings; on the way back Santa lines it up over the trough and it settles
// onto its runners. The sack is a damped spring mass and Santa leans against the lateral g, both driven by the sleigh's
// own acceleration; the reindeer's bells are pendulums driven by their bodies'. Spray, hoof kicks and the sparkle trail
// are particles thrown from the stored states, so any frame of the loop is exact.
// Lights: the sixteen floodlamps and four moving or point lights (Rudolph's nose, the sleigh's two lanterns, the tree)
// are a loop in every lit material, through three's physical BRDF, with soft analytic shadows of the sleigh and team;
// about a thousand fairy lights glow on the lips (their light baked onto the snow and ice around them), the crowd's
// lanterns, windows, the tree's lights and star, the stars and a faint aurora. Ice anisotropic and grooved along the run,
// snow that glints, flakes lit in the lamp cones, and a motion-blur pass reprojecting every pixel.
// Click: Santa throws a present at the spot; it tumbles as a rigid box on the same contact and friction model, and settles.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { V, rr, seed, hash, hash2, smooth, clamp, lerp, fbm1, fbm2, ridged, M, bag, halo, paint } from './kit.js'

// ==== BEGIN SHARED (copied into e.js) ====
const D = Math.PI / 180, DS = 0.25, RC = 1.8, G = 9.81, Y0 = 58
const softplus = (x, k) => k * Math.log1p(Math.exp(x / k)), clampN = (x, a, b) => Math.min(b, Math.max(a, x)), smoothN = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)), lerpN = (a, b, t) => a + (b - a) * t
const SEG = [[90, 0, 0.11], [30, 30, 0.13], [20, 0, 0.15], [45, -110, 0.11], [22, 0, 0.15], [58, 170, 0.1], [20, 0, 0.15],
  [32, -65, 0.12], [30, 65, 0.12], [30, 0, 0.16], [55, -140, 0.1], [24, 0, 0.15], [34, 50, 0.12], [30, 0, 0.1], [60, 0, -0.03]]
const START = 75, FIN = 512, S_TO = 520, S_LAND = 45
const TOTAL = SEG.reduce((a, s) => a + s[0], 0), N = Math.ceil(TOTAL / DS) + 1
const blur = (a, w) => { const r = Math.round(w / DS), o = new Float32Array(a.length), pre = new Float64Array(a.length + 1); for (let i = 0; i < a.length; i++) pre[i + 1] = pre[i] + a[i]; for (let i = 0; i < a.length; i++) { const lo = Math.max(0, i - r), hi = Math.min(a.length, i + r + 1); o[i] = (pre[hi] - pre[lo]) / (hi - lo) } return o }
const segArr = k => { const a = new Float32Array(N); let s0 = 0; for (const sg of SEG) { for (let i = Math.round(s0 / DS); i < Math.min(N, Math.round((s0 + sg[0]) / DS)); i++) a[i] = k === 1 ? (sg[1] * D) / sg[0] : sg[2]; s0 += sg[0] } return a }
const K = blur(blur(segArr(1), 6), 6), GR = blur(blur(segArr(2), 10), 10), KB = blur(K, 12), BL = new Float32Array(N), BR = new Float32Array(N)
for (let i = 0; i < N; i++) { const b = Math.min(1, Math.abs(KB[i]) * 35); BL[i] = (40 + (KB[i] < 0 ? 64 * b : 0)) * D; BR[i] = -(40 + (KB[i] > 0 ? 64 * b : 0)) * D }
const TP = new Float32Array(N * 3), TT = new Float32Array(N * 3), TL = new Float32Array(N * 3), TU = new Float32Array(N * 3)
{
  let x = 0, y = Y0, z = 0, ph = 0
  for (let i = 0; i < N; i++) { TP[i * 3] = x, (TP[i * 3 + 1] = y), (TP[i * 3 + 2] = z); ph += K[i] * DS; x += Math.sin(ph) * DS, (z += Math.cos(ph) * DS), (y -= GR[i] * DS) }
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3; let tx = TP[b] - TP[a], ty = TP[b + 1] - TP[a + 1], tz = TP[b + 2] - TP[a + 2]; const tn = Math.hypot(tx, ty, tz); tx /= tn, (ty /= tn), (tz /= tn)
    const ln = Math.hypot(tz, tx), lx = tz / ln, lz = -tx / ln
    TT[i * 3] = tx, (TT[i * 3 + 1] = ty), (TT[i * 3 + 2] = tz), (TL[i * 3] = lx), (TL[i * 3 + 1] = 0), (TL[i * 3 + 2] = lz)
    TU[i * 3] = ty * lz - 0, (TU[i * 3 + 1] = tz * lx - tx * lz), (TU[i * 3 + 2] = 0 - ty * lx)
  }
}
// scalar track lookup into a scratch record
const TK = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, lx: 0, ly: 0, lz: 0, ux: 0, uy: 0, uz: 0, k: 0, g: 0, bl: 0, br: 0 }
const trk = s => {
  const f = clampN(s / DS, 0, N - 1.0001), i = Math.floor(f), u = f - i, a = i * 3, b = a + 3, v = 1 - u
  TK.px = TP[a] * v + TP[b] * u, (TK.py = TP[a + 1] * v + TP[b + 1] * u), (TK.pz = TP[a + 2] * v + TP[b + 2] * u)
  TK.tx = TT[a] * v + TT[b] * u, (TK.ty = TT[a + 1] * v + TT[b + 1] * u), (TK.tz = TT[a + 2] * v + TT[b + 2] * u)
  TK.lx = TL[a] * v + TL[b] * u, (TK.ly = 0), (TK.lz = TL[a + 2] * v + TL[b + 2] * u)
  TK.ux = TU[a] * v + TU[b] * u, (TK.uy = TU[a + 1] * v + TU[b + 1] * u), (TK.uz = TU[a + 2] * v + TU[b + 2] * u)
  TK.k = K[i] * v + K[i + 1] * u, (TK.g = GR[i] * v + GR[i + 1] * u), (TK.bl = BL[i] * v + BL[i + 1] * u), (TK.br = BR[i] * v + BR[i + 1] * u)
  return TK
}
const proj = (x, y, z, s) => { for (let it = 0; it < 3; it++) { trk(s); s = clampN(s + (x - TK.px) * TK.tx + (y - TK.py) * TK.ty + (z - TK.pz) * TK.tz, 0, TOTAL) } trk(s); return s }
// the trough as a contact surface: a point's penetration into the ice (a pipe of radius RC, between the lips plus a little
// overhang), the normal back toward the pipe's axis, and the angle round the U
const CT = { pen: 0, nx: 0, ny: 0, nz: 0, phi: 0, s: 0 }
const contact = (x, y, z, s, ext = 0.15) => {
  s = proj(x, y, z, s); CT.s = s
  const dx = x - TK.px, dy = y - TK.py, dz = z - TK.pz, along = dx * TK.tx + dy * TK.ty + dz * TK.tz
  if (Math.abs(along) > 0.6) return false
  const u = dx * TK.lx + dy * TK.ly + dz * TK.lz, w = dx * TK.ux + dy * TK.uy + dz * TK.uz, cw = RC - w, r = Math.hypot(u, cw), pen = r - RC
  if (pen <= 0 || pen > 0.9) return false
  const phi = Math.atan2(u, cw); if (phi > TK.bl + ext || phi < TK.br - ext) return false
  CT.pen = pen, (CT.phi = phi), (CT.nx = (-u * TK.lx + cw * TK.ux) / r), (CT.ny = (-u * TK.ly + cw * TK.uy) / r), (CT.nz = (-u * TK.lz + cw * TK.uz) / r)
  return true
}

// ---- the whole loop, integrated: the sleigh a rigid body on its runners, the team bodies pulling it on sprung traces
const TEAM = 5, SPACE = [2.6, 2.3, 2.3, 2.3, 2.5], TMASS = [320, 300, 300, 300, 160]
const FREC = 14 + TEAM * 13 + TEAM + 1   // floats per stored frame
function simulate(LOOP, WAY) {
  const HZ = 480, dt = 1 / HZ, REC = 8, vLand = 15
  const m = 460, Ib = [m / 12 * (1.0 + 7.3), m / 12 * (1.5 + 7.3), m / 12 * (1.5 + 1.0)]   // box 1.22 × 1.0 × 2.7
  // body points: runners (3 each), the curled fronts, guards at the body's upper corners
  const PTS = []; for (const x of [-0.5, 0.5]) { for (const z of [-1.15, -0.2, 0.75]) PTS.push([x, -0.3, z, 1]); PTS.push([x, -0.1, 1.32, 1]) } for (const x of [-0.66, 0.66]) for (const z of [-1.0, 0.9]) PTS.push([x, 0.35, z, 0])
  const HITCH = [0, 0.18, 1.45], LIFTP = [0, 0.6, -0.05]
  // state
  let s0 = S_LAND + 2.5; trk(s0)
  const v00 = vLand, X = [TK.px + TK.ux * 0.32, TK.py + TK.uy * 0.32, TK.pz + TK.uz * 0.32], Vv = [TK.tx * v00, TK.ty * v00, TK.tz * v00]
  let q = quatFromBasis([TK.lx, TK.ly, TK.lz], [TK.ux, TK.uy, TK.uz], [TK.tx, TK.ty, TK.tz]); const W = [0, 0, 0]
  let sS = s0
  const team = []; { let sp = s0; for (let k = 0; k < TEAM; k++) { sp += SPACE[k]; trk(sp); team.push({ x: [TK.px, TK.py, TK.pz], v: [TK.tx * vLand, TK.ty * vLand, TK.tz * vLand], n: [TK.ux, TK.uy, TK.uz], s: sp, fly: null, dist: 0, s0: sp, bell: [0, 0, 0, 0], spr: 0 }) } }
  team.forEach(b => (b.lead = (b.s0 - S_LAND) / vLand))
  const sack = [0, 0, 0, 0, 0, 0]; let lean = 0, sprL = 0, sprR = 0, contactN = 0
  const tens = new Float32Array(TEAM)
  const nFrames = Math.round(LOOP * 60), out = new Float32Array(nFrames * FREC), tail = new Float32Array(30 * FREC)
  const F = [0, 0, 0], Tq = [0, 0, 0], R = new Float64Array(9)
  const total = 2 * LOOP * HZ
  const abLP = [0, G, 0]; let lift = 0, touched = false, maxPen = 0, minClear = 1e9, offTrack = 0
  for (let step = 0; step < total; step++) {
    const t = step * dt
    rot(q, R)   // columns: right, up, fwd
    F[0] = 0, (F[1] = -m * G), (F[2] = 0), (Tq[0] = Tq[1] = Tq[2] = 0)
    // contacts
    let sl = 0, sr = 0, nC = 0
    // Santa steers the front runners: toward the run's heading, and down off the wall when he's above the balance line
    trk(sS)
    const su = (X[0] - TK.px) * TK.lx + (X[2] - TK.pz) * TK.lz, sw = (X[0] - TK.px) * TK.ux + (X[1] - TK.py) * TK.uy + (X[2] - TK.pz) * TK.uz, sth = Math.atan2(su, RC - sw)
    const sv = Vv[0] * TK.tx + Vv[1] * TK.ty + Vv[2] * TK.tz, seq = Math.atan2(-sv * sv * TK.k, G), lipD = sth > 0 ? TK.bl - sth : sth - TK.br
    const steer = clampN(1.5 * (TK.tx * R[0] + TK.ty * R[1] + TK.tz * R[2]) - 0.35 * (sth - seq) - Math.sign(sth) * 0.8 * Math.max(0, 0.35 - lipD), -0.25, 0.25)
    for (let p = 0; p < PTS.length; p++) {
      const [bx, by, bz, runner] = PTS[p], rx = R[0] * bx + R[3] * by + R[6] * bz, ry = R[1] * bx + R[4] * by + R[7] * bz, rz = R[2] * bx + R[5] * by + R[8] * bz
      const px = X[0] + rx, py = X[1] + ry, pz = X[2] + rz
      if (!contact(px, py, pz, sS, 0.25)) continue
      nC++, (maxPen = Math.max(maxPen, CT.pen))
      const vx = Vv[0] + W[1] * rz - W[2] * ry, vy = Vv[1] + W[2] * rx - W[0] * rz, vz = Vv[2] + W[0] * ry - W[1] * rx
      const vn = vx * CT.nx + vy * CT.ny + vz * CT.nz, Fn = Math.max(0, 160000 * CT.pen - 3200 * vn)
      // friction: along the runner (the body's forward, in the surface plane) and across it
      // the front runners steer (Santa turns them toward the run ahead)
      let fx = R[6] + (bz > 0.5 ? steer * R[0] : 0), fy = R[7] + (bz > 0.5 ? steer * R[1] : 0), fz = R[8] + (bz > 0.5 ? steer * R[2] : 0); const fd = fx * CT.nx + fy * CT.ny + fz * CT.nz; fx -= fd * CT.nx, (fy -= fd * CT.ny), (fz -= fd * CT.nz); const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl, (fy /= fl), (fz /= fl)
      const sx = CT.ny * fz - CT.nz * fy, sy = CT.nz * fx - CT.nx * fz, sz = CT.nx * fy - CT.ny * fx
      const va = vx * fx + vy * fy + vz * fz, vs = vx * sx + vy * sy + vz * sz
      const mua = runner ? 0.012 : 0.25, mus = runner ? 0.18 : 0.2
      const Fa = -mua * Fn * va / (Math.abs(va) + 0.05), Fs = -Math.sign(vs) * Math.min(mus * Fn, 2600 * Math.abs(vs))
      const cx = CT.nx * Fn + fx * Fa + sx * Fs, cy = CT.ny * Fn + fy * Fa + sy * Fs, cz = CT.nz * Fn + fz * Fa + sz * Fs
      F[0] += cx, (F[1] += cy), (F[2] += cz), (Tq[0] += ry * cz - rz * cy), (Tq[1] += rz * cx - rx * cz), (Tq[2] += rx * cy - ry * cx)
      const spr = Math.min(1, (Fn / 4000) * (0.15 + Math.abs(vs) * 0.6) + (runner ? 0 : Fn / 3000)); if (bx < 0) sr = Math.max(sr, spr); else sl = Math.max(sl, spr)
      sS = CT.s
    }
    contactN = nC
    sS = proj(X[0], X[1], X[2], sS)
    // air drag; in flight Santa's lift, applied above the centre of mass, so the sleigh hangs level in the apparent gravity
    const sp = Math.hypot(Vv[0], Vv[1], Vv[2]); F[0] -= 0.55 * sp * Vv[0], (F[1] -= 0.55 * sp * Vv[1]), (F[2] -= 0.55 * sp * Vv[2])
    if (team[0].fly && team[0].fly.t1 - t > 8) touched = false
    if (nC && team[0].fly && team[0].fly.t1 - t < 6) touched = true
    lift = team[0].fly && !touched ? Math.min(1, lift + dt * 2) : Math.max(0, lift - dt * (nC ? 8 : 1.5))
    // near the ice on the way in, the magic gives way and the sleigh settles onto its runners
    trk(sS); const hA = (X[0] - TK.px) * TK.ux + (X[1] - TK.py) * TK.uy + (X[2] - TK.pz) * TK.uz, uA = (X[0] - TK.px) * TK.lx + (X[2] - TK.pz) * TK.lz
    const flying = lift * (team[0].fly && team[0].fly.t1 - t < 4 ? 0.55 + 0.45 * smoothN((hA - 0.5) / 3) : 1)
    // the approach: Santa flies the sleigh down onto the run, lining it up over the trough, level, its nose down the run
    if (team[0].fly && team[0].fly.t1 - t < 7 && !touched) {
      const r = smoothN((7 - (team[0].fly.t1 - t)) / 3), vu = Vv[0] * TK.lx + Vv[2] * TK.lz, vh = Vv[0] * TK.ux + Vv[1] * TK.uy + Vv[2] * TK.uz
      const hT = 0.32 + Math.max(0, team[0].fly.t1 - t - 1.2) * 0.9, Fu = -m * r * (3 * uA + 3 * vu), Fh = -m * r * (2 * (hA - hT) + 2.5 * vh)
      F[0] += TK.lx * Fu + TK.ux * Fh, (F[1] += TK.uy * Fh), (F[2] += TK.lz * Fu + TK.uz * Fh)
      const ka = 2500 * r, ax = R[4] * TK.uz - R[5] * TK.uy + R[7] * TK.tz - R[8] * TK.ty, ay = R[5] * TK.ux - R[3] * TK.uz + R[8] * TK.tx - R[6] * TK.tz, az = R[3] * TK.uy - R[4] * TK.ux + R[6] * TK.ty - R[7] * TK.tx
      Tq[0] += ka * ax, (Tq[1] += ka * ay), (Tq[2] += ka * az)
    }
    // off the ice with the team on the run (a bad bounce): the snow banks outside the lips shove it back in
    if (!nC && !team[0].fly && (Math.abs(uA) > 1.4 || hA < -0.2)) { const Fu = -m * (8 * uA + 4 * (Vv[0] * TK.lx + Vv[2] * TK.lz)); F[0] += TK.lx * Fu, (F[2] += TK.lz * Fu); if (hA < 0.3) { const Fw = m * (12 * (0.4 - hA)); F[0] += TK.ux * Fw, (F[1] += TK.uy * Fw), (F[2] += TK.uz * Fw) } }
    if (flying > 0) { const L = m * G * 0.93 * flying, lx = R[0] * LIFTP[0] + R[3] * LIFTP[1] + R[6] * LIFTP[2], ly = R[1] * LIFTP[0] + R[4] * LIFTP[1] + R[7] * LIFTP[2], lz = R[2] * LIFTP[0] + R[5] * LIFTP[1] + R[8] * LIFTP[2]; F[1] += L, (Tq[0] += -lz * L), (Tq[2] += lx * L) }
    // aerodynamic damping of the spin; a weathervane torque turning the nose into the airflow when airborne
    for (let k = 0; k < 3; k++) Tq[k] -= (nC ? 260 : 300) * W[k]
    if (!nC && sp > 3) { const ax = R[7] * Vv[2] - R[8] * Vv[1], ay = R[8] * Vv[0] - R[6] * Vv[2], az = R[6] * Vv[1] - R[7] * Vv[0]; Tq[0] += 6 * ax, (Tq[1] += 6 * ay), (Tq[2] += 6 * az) }
    // the traces: springs from the hitch to the wheelers, pair to pair, the leaders to Rudolph; slack when short
    const hx = X[0] + R[0] * HITCH[0] + R[3] * HITCH[1] + R[6] * HITCH[2], hy = X[1] + R[1] * HITCH[0] + R[4] * HITCH[1] + R[7] * HITCH[2], hz = X[2] + R[2] * HITCH[0] + R[5] * HITCH[1] + R[8] * HITCH[2]
    const hvx = Vv[0] + W[1] * (hz - X[2]) - W[2] * (hy - X[1]), hvy = Vv[1] + W[2] * (hx - X[0]) - W[0] * (hz - X[2]), hvz = Vv[2] + W[0] * (hy - X[1]) - W[1] * (hx - X[0])
    const TF = team.map(() => [0, 0, 0])
    for (let k = 0; k < TEAM; k++) {
      const b = team[k], ax = k ? team[k - 1].x[0] + team[k - 1].n[0] * 0.5 : hx, ay = k ? team[k - 1].x[1] + team[k - 1].n[1] * 0.5 : hy, az = k ? team[k - 1].x[2] + team[k - 1].n[2] * 0.5 : hz
      const avx = k ? team[k - 1].v[0] : hvx, avy = k ? team[k - 1].v[1] : hvy, avz = k ? team[k - 1].v[2] : hvz
      const bx = b.x[0] + b.n[0] * 0.5, by = b.x[1] + b.n[1] * 0.5, bz = b.x[2] + b.n[2] * 0.5
      let dx = bx - ax, dy = by - ay, dz = bz - az; const d = Math.hypot(dx, dy, dz); dx /= d, (dy /= d), (dz /= d)
      if (k === 0) {
        // the shafts: fixed to the sleigh, they hold the wheelers on the sleigh's line, SPACE[0] ahead of the hitch
        const tx = hx + R[6] * SPACE[0] - bx, ty = hy + R[7] * SPACE[0] - by, tz = hz + R[8] * SPACE[0] - bz
        const rvx = hvx + (W[1] * R[8] - W[2] * R[7]) * SPACE[0] - b.v[0], rvy = hvy + (W[2] * R[6] - W[0] * R[8]) * SPACE[0] - b.v[1], rvz = hvz + (W[0] * R[7] - W[1] * R[6]) * SPACE[0] - b.v[2]
        const Sx = 16000 * tx + 2600 * rvx, Sy = 16000 * ty + 2600 * rvy, Sz = 16000 * tz + 2600 * rvz
        TF[0][0] += Sx, (TF[0][1] += Sy), (TF[0][2] += Sz), (tens[0] = -(Sx * R[6] + Sy * R[7] + Sz * R[8]))
        // the reaction on the sleigh, at the tip of the shafts
        const px = hx + R[6] * SPACE[0] - X[0], py = hy + R[7] * SPACE[0] - X[1], pz = hz + R[8] * SPACE[0] - X[2]
        F[0] -= Sx, (F[1] -= Sy), (F[2] -= Sz), (Tq[0] -= py * Sz - pz * Sy), (Tq[1] -= pz * Sx - px * Sz), (Tq[2] -= px * Sy - py * Sx)
        continue
      }
      const dd = (b.v[0] - avx) * dx + (b.v[1] - avy) * dy + (b.v[2] - avz) * dz, T = k === 0 ? 18000 * (d - SPACE[0]) + 3000 * dd + 60000 * Math.max(0, d - SPACE[0] - 1.5) : clampN(16000 * (d - SPACE[k]) + 1600 * dd, -3000, 4000)
      tens[k] = T
      TF[k][0] -= dx * T, (TF[k][1] -= dy * T), (TF[k][2] -= dz * T)
      if (k) (TF[k - 1][0] += dx * T), (TF[k - 1][1] += dy * T), (TF[k - 1][2] += dz * T)
      else { F[0] += dx * T, (F[1] += dy * T), (F[2] += dz * T); const rx = hx - X[0], ry = hy - X[1], rz = hz - X[2]; Tq[0] += ry * dz * T - rz * dy * T, (Tq[1] += rz * dx * T - rx * dz * T), (Tq[2] += rx * dy * T - ry * dx * T) }
    }
    // the team: on the run, hooves on the ice pushing toward a pace; in the air, flying a path to the top of the run
    for (let k = 0; k < TEAM; k++) {
      const b = team[k], mk = TMASS[k], f = TF[k]
      if (!b.fly && b.s > S_TO) { b.fly = flightPlan(b, t, LOOP, vLand, WAY) }
      if (b.fly && (t >= b.fly.t1 || (t > b.fly.t1 - 2 && contact(b.x[0], b.x[1], b.x[2], S_LAND)))) { b.fly = null, (b.s = S_LAND) }
      if (b.fly) {
        const P = herm(b.fly, t)
        for (let j = 0; j < 3; j++) f[j] += mk * (P.a[j] + 30 * (P.p[j] - b.x[j]) + 11 * (P.v[j] - b.v[j]))
        f[1] += mk * G
        // up: banked into the turn (the lift leans with the apparent gravity)
        const ux = P.a[0], uy = P.a[1] + G, uz = P.a[2], ul = Math.hypot(ux, uy, uz); b.n[0] = ux / ul, (b.n[1] = uy / ul), (b.n[2] = uz / ul)
        b.spr = 0
      } else {
        f[1] -= mk * G
        b.s = proj(b.x[0], b.x[1], b.x[2], b.s)
        const tk = TK, vs = b.v[0] * tk.tx + b.v[1] * tk.ty + b.v[2] * tk.tz, pace = Math.min(24, 16 + (b.s - S_LAND) * 0.05)
        const Fp = clampN(mk * 1.6 * (pace - vs), -mk * 4, mk * 4.5); f[0] += tk.tx * Fp, (f[1] += tk.ty * Fp), (f[2] += tk.tz * Fp)
        const hit = contact(b.x[0], b.x[1], b.x[2], b.s)
        if (!hit) {
          // off the ice (just landed, or thrown over a lip): steer back over the trough
          const dx = b.x[0] - TK.px, dy = b.x[1] - TK.py, dz = b.x[2] - TK.pz, u = dx * TK.lx + dz * TK.lz, vu = b.v[0] * TK.lx + b.v[2] * TK.lz
          const w = dx * TK.ux + dy * TK.uy + dz * TK.uz, vw = b.v[0] * TK.ux + b.v[1] * TK.uy + b.v[2] * TK.uz
          const Fu = -mk * (12 * u + 6 * vu); f[0] += TK.lx * Fu, (f[2] += TK.lz * Fu)
          if (w < -0.3 || w > 3) { const Fw = -mk * (10 * (w - 0.2) + 5 * vw); f[0] += TK.ux * Fw, (f[1] += TK.uy * Fw), (f[2] += TK.uz * Fw) }
        }
        if (hit) {
          const vn = b.v[0] * CT.nx + b.v[1] * CT.ny + b.v[2] * CT.nz, Fn = Math.max(0, mk * 900 * CT.pen - mk * 22 * vn)
          f[0] += CT.nx * Fn, (f[1] += CT.ny * Fn), (f[2] += CT.nz * Fn)
          // hooves don't slide: damp the motion round the U (they settle at the balance line)
          const ex = Math.cos(CT.phi) * TK.lx + Math.sin(CT.phi) * TK.ux, ey = Math.cos(CT.phi) * TK.ly + Math.sin(CT.phi) * TK.uy, ez = Math.cos(CT.phi) * TK.lz + Math.sin(CT.phi) * TK.uz
          const vt = b.v[0] * ex + b.v[1] * ey + b.v[2] * ez, beq = Math.atan2(-vs * vs * TK.k, G), Fl = mk * (5 * (beq - CT.phi) * RC - 3 * vt); f[0] += ex * Fl, (f[1] += ey * Fl), (f[2] += ez * Fl)
          b.n[0] = CT.nx, (b.n[1] = CT.ny), (b.n[2] = CT.nz), (b.spr = Math.min(1, vs / 25))
        }
      }
      for (let j = 0; j < 3; j++) (b.v[j] += (f[j] / mk) * dt), (b.x[j] += b.v[j] * dt)
      b.dist += Math.hypot(b.v[0], b.v[1], b.v[2]) * dt
      // the bells: pendulums driven by the body's acceleration (swing fore/aft and side to side)
      const ab = [f[0] / mk, f[1] / mk + G, f[2] / mk]
      const fa = ab[0] * b.v[0] + ab[2] * b.v[2], la = (ab[0] * b.v[2] - ab[2] * b.v[0])
      const vv = Math.hypot(b.v[0], b.v[2]) || 1
      b.bell[1] += (-40 * Math.sin(b.bell[0]) - 1.2 * b.bell[1] - (fa / vv) * 0.25 * Math.cos(b.bell[0])) * dt, (b.bell[0] += b.bell[1] * dt)
      b.bell[3] += (-40 * Math.sin(b.bell[2]) - 1.2 * b.bell[3] - (la / vv) * 0.25 * Math.cos(b.bell[2]) + 6 * Math.sin(b.dist * 2.4)) * dt, (b.bell[2] += b.bell[3] * dt)
    }
    // integrate the sleigh: semi-implicit Euler; ω from the world-frame inverse inertia
    const ax = F[0] / m, ay = F[1] / m, az = F[2] / m
    Vv[0] += ax * dt, (Vv[1] += ay * dt), (Vv[2] += az * dt), (X[0] += Vv[0] * dt), (X[1] += Vv[1] * dt), (X[2] += Vv[2] * dt)
    // L = I ω; dω = I⁻¹ (τ − ω × Iω) dt, in body coordinates
    const wb = [R[0] * W[0] + R[1] * W[1] + R[2] * W[2], R[3] * W[0] + R[4] * W[1] + R[5] * W[2], R[6] * W[0] + R[7] * W[1] + R[8] * W[2]]
    const tb = [R[0] * Tq[0] + R[1] * Tq[1] + R[2] * Tq[2], R[3] * Tq[0] + R[4] * Tq[1] + R[5] * Tq[2], R[6] * Tq[0] + R[7] * Tq[1] + R[8] * Tq[2]]
    const Lb = [Ib[0] * wb[0], Ib[1] * wb[1], Ib[2] * wb[2]], gy = [wb[1] * Lb[2] - wb[2] * Lb[1], wb[2] * Lb[0] - wb[0] * Lb[2], wb[0] * Lb[1] - wb[1] * Lb[0]]
    for (let k = 0; k < 3; k++) wb[k] += ((tb[k] - gy[k]) / Ib[k]) * dt
    W[0] = R[0] * wb[0] + R[3] * wb[1] + R[6] * wb[2], (W[1] = R[1] * wb[0] + R[4] * wb[1] + R[7] * wb[2]), (W[2] = R[2] * wb[0] + R[5] * wb[1] + R[8] * wb[2])
    q = qint(q, W, dt)
    // the sack (a damped spring mass) and Santa's lean, both driven by the sleigh's acceleration in its own frame
    const ab = [R[0] * ax + R[1] * (ay + G) + R[2] * az, R[3] * ax + R[4] * (ay + G) + R[5] * az, R[6] * ax + R[7] * (ay + G) + R[8] * az]
    for (let k = 0; k < 3; k++) { abLP[k] += (ab[k] - abLP[k]) * dt * 1.5; sack[3 + k] += (-140 * sack[k] - 7 * sack[3 + k] - (ab[k] - abLP[k]) * 0.012) * dt, (sack[k] += sack[3 + k] * dt) }
    lean += (clampN(-ab[0] / G * 0.35, -0.6, 0.6) - lean) * Math.min(1, dt * 6)
    sprL = Math.max(sl, sprL - dt * 3), (sprR = Math.max(sr, sprR - dt * 3))
    if (step % 8 === 0) {
      const fi = Math.floor(step / REC), L = Math.round(LOOP * 60)
      const rec = fi >= L ? out.subarray((fi - L) * FREC, (fi - L + 1) * FREC) : fi >= L - 30 ? tail.subarray((fi - L + 30) * FREC, (fi - L + 31) * FREC) : null
      if (rec && fi - L < L) {
        rec.set([X[0], X[1], X[2], q[0], q[1], q[2], q[3], sprL, sprR, nC, sack[0], sack[1], sack[2], lean])
        team.forEach((b, k) => rec.set([b.x[0], b.x[1], b.x[2], b.v[0], b.v[1], b.v[2], b.n[0], b.n[1], b.n[2], b.dist, b.spr, b.bell[0], b.bell[2]], 14 + k * 13))
        rec.set(tens, 14 + TEAM * 13), (rec[FREC - 1] = lift)
      }
    }
  }
  // close the loop: the last half second of the recorded loop fades into the loop before it (which runs on into this one's start)
  const L = Math.round(LOOP * 60)
  for (let i = 0; i < 30; i++) {
    const w = smoothN((i + 1) / 30), a = (L - 30 + i) * FREC
    const b = i * FREC; if (out[a + 3] * tail[b + 3] + out[a + 4] * tail[b + 4] + out[a + 5] * tail[b + 5] + out[a + 6] * tail[b + 6] < 0) for (let j = 3; j < 7; j++) tail[b + j] *= -1
    for (let j = 0; j < FREC; j++) { const isD = j >= 14 && (j - 14) % 13 === 9 && j < 14 + TEAM * 13; if (!isD) out[a + j] = lerpN(out[a + j], tail[b + j], w) }
  }
  return { out, L }
}
// rotation matrix (column-major: right, up, fwd) from a quaternion; quaternion from a basis; integrate ω
function rot(q, R) { const [x, y, z, w] = q; R[0] = 1 - 2 * (y * y + z * z), (R[1] = 2 * (x * y + z * w)), (R[2] = 2 * (x * z - y * w)), (R[3] = 2 * (x * y - z * w)), (R[4] = 1 - 2 * (x * x + z * z)), (R[5] = 2 * (y * z + x * w)), (R[6] = 2 * (x * z + y * w)), (R[7] = 2 * (y * z - x * w)), (R[8] = 1 - 2 * (x * x + y * y)) }
function quatFromBasis(r, u, f) {
  const m00 = r[0], m01 = u[0], m02 = f[0], m10 = r[1], m11 = u[1], m12 = f[1], m20 = r[2], m21 = u[2], m22 = f[2], tr = m00 + m11 + m22
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s] }
  if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s] }
  if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s] }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11); return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]
}
function qint(q, w, dt) { const [x, y, z, s] = q, h = 0.5 * dt; let nx = x + h * (w[0] * s + w[1] * z - w[2] * y), ny = y + h * (w[1] * s + w[2] * x - w[0] * z), nz = z + h * (w[2] * s + w[0] * y - w[1] * x), nw = s - h * (w[0] * x + w[1] * y + w[2] * z); const l = Math.hypot(nx, ny, nz, nw); return [nx / l, ny / l, nz / l, nw / l] }
// the flight: a Hermite spline in time from where this body left the run, through the waypoints, to the top of the run,
// timed to land when the loop comes round
function flightPlan(b, t, LOOP, vLand, WAY) {
  const n = Math.floor(t / LOOP), t1 = (n + 1) * LOOP - b.lead
  trk(S_LAND); const pe = [TK.px - TK.ux * 0.15, TK.py - TK.uy * 0.15, TK.pz - TK.uz * 0.15], ve = [TK.tx * vLand, TK.ty * vLand - 1.5, TK.tz * vLand]
  const P = [b.x.slice(), ...WAY.map(w => w.slice(0, 3)), pe], SP = [Math.hypot(...b.v), ...WAY.map(w => w[3]), vLand]
  const len = []; for (let i = 0; i < P.length - 1; i++) len.push(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1], P[i + 1][2] - P[i][2]))
  // segment times from the speeds wanted at the knots; the middle segments take up the slack so it lands on time
  const dts = len.map((l, i) => (2 * l) / (SP[i] + SP[i + 1])), ends = dts[0] + dts[1] + dts[dts.length - 1] + dts[dts.length - 2], mid = dts.reduce((a, c) => a + c, 0) - ends, kmid = (t1 - t - ends) / mid
  const T = [t]; dts.forEach((d, i) => T.push(T[i] + (i < 2 || i >= dts.length - 2 ? d : d * kmid)))
  const Vs = P.map((p, i) => { if (i === 0) return b.v.slice(); if (i === P.length - 1) return ve; const d = [0, 1, 2].map(j => P[i + 1][j] - P[i - 1][j]), l = Math.hypot(...d), sp = (SP[i] * (i < 2 || i >= P.length - 2 ? 1 : 1 / kmid)); return d.map(x => (x / l) * sp) })
  return { P, T, V: Vs, t1 }
}
const HP = { p: [0, 0, 0], v: [0, 0, 0], a: [0, 0, 0] }
function herm(fp, t) {
  const { P, T, V } = fp; let i = 0; while (i < T.length - 2 && t > T[i + 1]) i++
  const h = T[i + 1] - T[i], u = clampN((t - T[i]) / h, 0, 1), u2 = u * u, u3 = u2 * u
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2
  const d00 = (6 * u2 - 6 * u) / h, d10 = 3 * u2 - 4 * u + 1, d01 = (-6 * u2 + 6 * u) / h, d11 = 3 * u2 - 2 * u
  const a00 = (12 * u - 6) / (h * h), a10 = (6 * u - 4) / h, a01 = (-12 * u + 6) / (h * h), a11 = (6 * u - 2) / h
  for (let j = 0; j < 3; j++) { const p0 = P[i][j], p1 = P[i + 1][j], v0 = V[i][j], v1 = V[i + 1][j]; HP.p[j] = h00 * p0 + h10 * h * v0 + h01 * p1 + h11 * h * v1; HP.v[j] = d00 * p0 + d10 * v0 + d01 * p1 + d11 * v1; HP.a[j] = a00 * p0 + a10 * v0 + a01 * p1 + a11 * v1 }
  return HP
}


const LOOP = 52, NL = 16
const WAY = [[40, 35, 470, 32], [-40, 70, 450, 38], [-105, 100, 340, 40], [-115, 115, 180, 40], [-95, 112, 20, 34], [-75, 104, -110, 30], [-25, 92, -160, 26], [5, 78, -95, 22], [0, 66, -40, 18], [0, 59.0, 12, 16]]
const at = (A, s) => { const f = clampN(s / DS, 0, N - 1.0001), i = Math.floor(f), u = f - i; return A[i] * (1 - u) + A[i + 1] * u }
const cen = (s, o = V()) => (trk(s), o.set(TK.px, TK.py, TK.pz))
const F3 = { P: V(), T: V(), L: V(), U: V() }
const frm = s => (trk(s), F3.P.set(TK.px, TK.py, TK.pz), F3.T.set(TK.tx, TK.ty, TK.tz).normalize(), F3.L.set(TK.lx, 0, TK.lz).normalize(), F3.U.set(TK.ux, TK.uy, TK.uz).normalize(), F3)
const surf = (s, th, P, n) => { const f = frm(s), sn = Math.sin(th), cs = Math.cos(th); P.copy(f.P).addScaledVector(f.L, RC * sn).addScaledVector(f.U, RC * (1 - cs)); n && n.copy(f.U).multiplyScalar(cs).addScaledVector(f.L, -sn); return P }
const vcol = (g, c) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.attributes.normal) g.computeVertexNormals(); const col = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) (a[i] = col.r), (a[i + 1] = col.g), (a[i + 2] = col.b); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }
const VB = () => { const L = []; return { add: (g, c, m) => (L.push(m ? vcol(g, c).applyMatrix4(m) : vcol(g, c)), L), geo: () => mergeGeometries(L) } }

go("santa's run", ({ scene, camera, renderer, composer }) => {
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.1)), (scene.environmentIntensity = 0.06)
  const bg = new THREE.Color(C.bg), haze = new THREE.Color(C.haze), acc = new THREE.Color(C.accent)
  const fogC = bg.clone().lerp(haze, 0.09)
  scene.background = fogC.clone(), (scene.fog = new THREE.FogExp2(fogC, 0.0042))
  scene.add(new THREE.HemisphereLight(haze.clone().multiplyScalar(0.5), 0x0a0c14, 0.1))
  camera.far = 2000, camera.updateProjectionMatrix()

  // ---- the physics, all of it, once
  const SIM = simulate(LOOP, WAY), RD = SIM.out, NF = SIM.L
  const fr = new Float32Array(FREC), frP = new Float32Array(FREC)
  const isDist = j => j >= 14 && j < 14 + TEAM * 13 && (j - 14) % 13 === 9
  const sampleAll = (t, o) => {
    const u = ((((t % LOOP) + LOOP) % LOOP) * 60) % NF, i0 = Math.floor(u), i1 = (i0 + 1) % NF, w = u - i0, a = i0 * FREC, b = i1 * FREC
    let sg = RD[a + 3] * RD[b + 3] + RD[a + 4] * RD[b + 4] + RD[a + 5] * RD[b + 5] + RD[a + 6] * RD[b + 6] < 0 ? -1 : 1
    for (let j = 0; j < FREC; j++) { const y1 = i1 === 0 && isDist(j) ? 2 * RD[a + j] - RD[(i0 - 1) * FREC + j] : RD[b + j] * (j >= 3 && j < 7 ? sg : 1); o[j] = RD[a + j] * (1 - w) + y1 * w }
    const ql = Math.hypot(o[3], o[4], o[5], o[6]); for (let j = 3; j < 7; j++) o[j] /= ql
    return o
  }
  const fld = (t, j) => { const u = ((((t % LOOP) + LOOP) % LOOP) * 60) % NF, i0 = Math.floor(u), i1 = (i0 + 1) % NF, w = u - i0; return RD[i0 * FREC + j] * (1 - w) + RD[i1 * FREC + j] * w }
  // the gallop: a whole number of strides per loop for each body
  const GAL = Array.from({ length: TEAM }, (_, k) => { const j = 14 + k * 13 + 9, d0 = RD[j], d1 = RD[(NF - 1) * FREC + j] + (RD[(NF - 1) * FREC + j] - RD[(NF - 2) * FREC + j]); return { d0, D: d1 - d0, n: Math.max(1, Math.round((d1 - d0) / 2.9)) } })
  const sleighM = (o, m) => m.compose(V(o[0], o[1], o[2]), new THREE.Quaternion(o[3], o[4], o[5], o[6]), V(1, 1, 1))

  // ---- the sixteen floodlamps: on the inside of the curves, alternating on the straights, aimed at the track ahead
  const lampCol = new THREE.Color(0xffe6d0).lerp(acc, 0.4), lamps = []
  for (let i = 0; i < NL; i++) {
    const s = START - 12 + (i * (FIN - START + 10)) / (NL - 1), kb = at(KB, s), side = Math.abs(kb) > 0.008 ? Math.sign(kb) : i % 2 ? 1 : -1, f = frm(s)
    const foot = f.P.clone().addScaledVector(f.L, side * 4.8), head = f.P.clone().addScaledVector(f.L, side * 1.5).addScaledVector(f.U, 7.4)
    lamps.push({ s, side, foot, head, dir: cen(s + 3).sub(head).normalize(), T: f.T.clone(), L: f.L.clone() })
  }
  const NP4 = 4, ptW = Array.from({ length: NP4 }, () => V(0, -999, 0)), ptCol = Array.from({ length: NP4 }, () => new THREE.Color(0, 0, 0))
  const LU = {
    lampV: { value: lamps.map(() => V()) }, lampDV: { value: lamps.map(() => V()) }, lampW: { value: lamps.map(l => l.head) }, lampDW: { value: lamps.map(l => l.dir) },
    lampCol: { value: lampCol }, lampI: { value: 75 }, lampSpec: { value: 0.1 }, occV: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, occI: { value: new Array(24).fill(-1) },
    ptV: { value: ptW.map(() => V()) }, ptW: { value: ptW }, ptC: { value: ptCol },
  }
  const PARS = `uniform vec3 lampV[16]; uniform vec3 lampDV[16]; uniform vec3 lampCol; uniform float lampI, lampSpec; uniform vec3 ptV[4]; uniform vec3 ptC[4];
    #ifdef LSHADOW
    uniform vec4 occV[24]; uniform float occI[24];
    #endif
    #ifdef SPARKLE
    varying vec3 vWP;
    float h31(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    #endif
    #ifdef FAIRY
    varying vec3 vFairy;
    #endif
  `
  const LOOPGL = `{
    float sh[16]; for (int i = 0; i < 16; i++) sh[i] = 1.;
    #ifdef LSHADOW
    for (int k = 0; k < 24; k++) { int li = int(occI[k]); if (li < 0) continue; vec3 Lv = lampV[li] - geometryPosition; float dl = length(Lv); vec3 Ld = Lv / dl; vec3 c = occV[k].xyz - geometryPosition; float tc = clamp(dot(c, Ld), 0., dl); float dd = length(c - Ld * tc); float r = occV[k].w; sh[li] *= mix(1., mix(.12, 1., smoothstep(r * .3, r * 1.05 + tc * .05, dd)), step(.12, tc)); }
    #endif
    #ifdef SPARKLE
    vec3 cell = floor(vWP * 26.); float gh = h31(cell); vec3 gn = normalize(geometryNormal + (vec3(h31(cell + 1.7), h31(cell + 2.3), h31(cell + 3.9)) - .5) * 1.3);
    float gfade = smoothstep(45., 4., length(geometryPosition)) * step(.86, gh);
    #endif
    for (int i = 0; i < 16; i++) {
      vec3 Lv = lampV[i] - geometryPosition; float d2 = dot(Lv, Lv); vec3 Ld = Lv * inversesqrt(d2);
      float cone = smoothstep(.5, .86, dot(-Ld, lampDV[i]));
      if (cone <= 0.) continue;
      IncidentLight dl; dl.direction = Ld; dl.visible = true; dl.color = lampCol * (lampI * cone * sh[i] / (d2 + 6.));
      ReflectedLight rl = ReflectedLight(vec3(0.), vec3(0.), vec3(0.), vec3(0.));
      RE_Direct(dl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, rl);
      reflectedLight.directDiffuse += rl.directDiffuse; reflectedLight.directSpecular += rl.directSpecular * lampSpec;
      #ifdef SPARKLE
      reflectedLight.directSpecular += lampSpec * dl.color * pow(max(dot(gn, normalize(Ld + geometryViewDir)), 0.), 400.) * 6. * gfade * max(dot(geometryNormal, Ld), 0.);
      #endif
    }
    for (int i = 0; i < 4; i++) {
      vec3 Lv = ptV[i] - geometryPosition; float d2 = dot(Lv, Lv);
      IncidentLight dl; dl.direction = Lv * inversesqrt(d2); dl.visible = true; dl.color = ptC[i] / (d2 + .5);
      ReflectedLight rl = ReflectedLight(vec3(0.), vec3(0.), vec3(0.), vec3(0.));
      RE_Direct(dl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, rl);
      reflectedLight.directDiffuse += rl.directDiffuse; reflectedLight.directSpecular += rl.directSpecular * .3;
    }
    #ifdef FAIRY
    totalEmissiveRadiance += vFairy;
    #endif
  }
  `
  const lit = (m, defs = {}, key = '') => {
    m.defines = { ...(m.defines || {}), ...defs }
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, LU)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <lights_fragment_end>', LOOPGL + '#include <lights_fragment_end>')
      let vs = sh.vertexShader
      if (defs.SPARKLE) vs = vs.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <fog_vertex>', `#include <fog_vertex>\n{ vec4 wq = vec4(transformed, 1.); \n#ifdef USE_INSTANCING\n wq = instanceMatrix * wq; \n#endif\n vWP = (modelMatrix * wq).xyz; }`)
      if (defs.FAIRY) vs = vs.replace('#include <common>', '#include <common>\nattribute vec3 fairy; varying vec3 vFairy;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvFairy = fairy;')
      sh.vertexShader = vs
    }
    m.customProgramCacheKey = () => 'santa16e-' + key + Object.keys(defs).join(',')
    return m
  }
  const LAMPW = `uniform vec3 lampW[16]; uniform vec3 lampDW[16]; uniform vec3 lampCol; uniform float lampI; uniform vec3 ptW[4]; uniform vec3 ptC[4];
    vec3 lampsAt(vec3 p){ vec3 s = vec3(0.); for (int i = 0; i < 16; i++) { vec3 L = p - lampW[i]; float d2 = dot(L, L); float c = smoothstep(.5, .86, dot(L * inversesqrt(d2), lampDW[i])); s += c / (d2 + 6.); } s *= lampI * lampCol;
      for (int i = 0; i < 4; i++) { vec3 L = p - ptW[i]; s += ptC[i] / (dot(L, L) + .5); } return s; }`

  // ---- the fairy lights: strings along both lips, sagging between little posts; their glow is baked onto the snow and ice
  const FAIRY_C = [0xff3a30, 0x30ff70, 0x4a70ff, 0xffc040, acc.getHex(), 0xfff0e0].map(c => new THREE.Color(c))
  const bulbs = []   // [x, y, z, r, g, b, phase, s, side]
  for (const sd of [1, -1]) for (let s = START - 30, k = 0; s < FIN + 8; s += 0.9, k++) {
    const th = sd > 0 ? at(BL, s) : at(BR, s), P = surf(s, th, V()), f = frm(s), u = (s / 4.5) % 1
    P.addScaledVector(f.L, sd * 0.28).addScaledVector(f.U, 0.14 + 0.5 - 0.24 * 4 * u * (1 - u))
    const c = FAIRY_C[(k + (sd > 0 ? 0 : 3)) % FAIRY_C.length]
    bulbs.push([P.x, P.y, P.z, c.r, c.g, c.b, hash(k * 1.7 + sd), s, sd])
  }
  const bulbsBySide = { 1: bulbs.filter(b => b[8] > 0), [-1]: bulbs.filter(b => b[8] < 0) }
  const fairyAt = (x, y, z, s, sd, k) => { const L = bulbsBySide[sd], i0 = Math.max(0, Math.floor((s - (START - 30)) / 0.9) - 4); let r = 0, g = 0, b = 0; for (let i = i0; i < Math.min(L.length, i0 + 9); i++) { const B = L[i], d2 = (B[0] - x) ** 2 + (B[1] - y) ** 2 + (B[2] - z) ** 2, w = k / (d2 + 0.08); r += B[3] * w, (g += B[4] * w), (b += B[5] * w) } return [r, g, b] }

  // ---- the ice: the U of the trough, grooved along the run by the runners, anisotropic, clear-coated; rime toward the lips
  const groove = (() => {
    const W = 64, H = 256, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d'), im = g.createImageData(W, H), h = new Float32Array(H)
    seed(5); for (let k = 0; k < 90; k++) { const y = rr(H), d = rr(0.2, 1), wd = rr(0.6, 3); for (let j = 0; j < H; j++) { const dy = Math.min(Math.abs(j - y), H - Math.abs(j - y)); h[j] -= d * Math.exp(-(dy * dy) / (wd * wd)) } }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const dh = (h[(j + 1) % H] - h[(j + H - 1) % H]) * 0.35 + 0.15 * Math.sin(i * 0.4 + j), q = (j * W + i) * 4, n = V(0, -dh, 1).normalize(); im.data.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], q) }
    g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping, (t.colorSpace = THREE.NoColorSpace); return t
  })()
  const iceM = lit(new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.16, metalness: 0, specularIntensity: 0.4, anisotropy: 0.9, clearcoat: 0.15, clearcoatRoughness: 0.08, normalMap: groove, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.4 }), { LSHADOW: 1, FAIRY: 1 }, 'ice')
  const snowM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.3 }), { LSHADOW: 1, SPARKLE: 1 }, 'snow')
  const wallM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.3 }), { LSHADOW: 1, SPARKLE: 1, FAIRY: 1 }, 'wall')
  const snowM2 = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.3 }), { SPARKLE: 1 }, 'snow2')
  const iceMesh = (() => {
    const NK = 26, step = 2, rings = Math.floor((N - 1) / step) + 1, cnt = rings * NK, pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), tan = new Float32Array(cnt * 4), uv = new Float32Array(cnt * 2), col = new Float32Array(cnt * 3), fai = new Float32Array(cnt * 3), idx = []
    const P = V(), n = V(), c = new THREE.Color(), clear = new THREE.Color(0.09, 0.12, 0.18), rime = new THREE.Color(0.36, 0.4, 0.5)
    for (let j = 0; j < rings; j++) {
      const s = j * step * DS, lo = at(BR, s), hi = at(BL, s), T = frm(s).T.clone()
      for (let k = 0; k < NK; k++) {
        const th = lerp(lo, hi, k / (NK - 1)), q = j * NK + k
        surf(s, th, P, n), pos.set([P.x, P.y, P.z], q * 3), nor.set([n.x, n.y, n.z], q * 3), tan.set([T.x, T.y, T.z, 1], q * 4), uv.set([s / 3, (th * RC) / 2.2], q * 2)
        const edge = Math.max(smooth((th - hi + 0.35) / 0.35), smooth((lo + 0.35 - th) / 0.35)), patch = smooth(fbm2(s * 0.12, th * 3) * 2.2 - 0.9)
        c.copy(clear).lerp(rime, clamp(edge * 0.85 + patch * 0.45)), col.set([c.r, c.g, c.b], q * 3)
        if (edge > 0.05) fai.set(fairyAt(P.x, P.y, P.z, s, th > 0 ? 1 : -1, 0.006 * edge), q * 3)
      }
    }
    for (let j = 0; j < rings - 1; j++) for (let k = 0; k < NK - 1; k++) { const a = j * NK + k, b = a + NK; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)), g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)), g.setAttribute('tangent', new THREE.BufferAttribute(tan, 4)), g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)), g.setAttribute('color', new THREE.BufferAttribute(col, 3)), g.setAttribute('fairy', new THREE.BufferAttribute(fai, 3)), g.setIndex(idx)
    const m = new THREE.Mesh(g, iceM); scene.add(m); return m
  })()
  const snowCol = (c, x, y, z, k = 1) => c.setRGB(0.27, 0.29, 0.36).multiplyScalar(k * (0.86 + 0.2 * fbm2(x * 0.3, z * 0.3)))
  const wallMeshes = []
  {
    const step = 2, rings = Math.floor((N - 1) / step) + 1, prof = [[0, 0], [0.12, 0.1], [0.45, 0.14], [0.8, 0.02], [1.6, -0.45], [2.8, -0.9], [3.6, -1.1]], NK = prof.length
    for (const sd of [1, -1]) {
      const pos = new Float32Array(rings * NK * 3), fai = new Float32Array(rings * NK * 3), idx = [], P = V(), out = V()
      for (let j = 0; j < rings; j++) {
        const s = j * step * DS, th = sd > 0 ? at(BL, s) : at(BR, s), f = frm(s); surf(s, th, P)
        const h = RC * (1 - Math.cos(th))
        for (let k = 0; k < NK; k++) {
          const [du, dw] = prof[k], drop = k >= 4 ? (h + 0.2) * ((k - 3) / 3) : 0; out.copy(P).addScaledVector(f.L, sd * du).addScaledVector(f.U, dw - drop * 0.9); pos.set([out.x, out.y, out.z], (j * NK + k) * 3)
          if (k < 5) fai.set(fairyAt(out.x, out.y, out.z, s, sd, 0.012), (j * NK + k) * 3)
        }
      }
      for (let j = 0; j < rings - 1; j++) for (let k = 0; k < NK - 1; k++) { const a = j * NK + k, b = a + NK; sd > 0 ? idx.push(a, b, a + 1, b, b + 1, a + 1) : idx.push(a, a + 1, b, b, a + 1, b + 1) }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)), g.setIndex(idx), g.computeVertexNormals()
      paint(g, (c, x, y, z) => snowCol(c, x, y, z, 1.12)), g.setAttribute('fairy', new THREE.BufferAttribute(fai, 3))
      const m = new THREE.Mesh(g, wallM); scene.add(m), wallMeshes.push(m)
    }
  }

  // ---- the mountainside: a plane fitted to the run, hills, valley walls, a col behind the start (the way the sleigh comes
  //      in); flattened to the run's level near it
  let fa = 0, fb = 0, fc = 0
  { let sx = 0, sz = 0, sy = 0, sxx = 0, szz = 0, sxz = 0, sxy = 0, szy = 0, n = 0; for (let i = 0; i < N; i += 8) { const x = TP[i * 3], y = TP[i * 3 + 1], z = TP[i * 3 + 2]; n++, (sx += x), (sz += z), (sy += y), (sxx += x * x), (szz += z * z), (sxz += x * z), (sxy += x * y), (szy += z * y) }
    const m = new THREE.Matrix3().set(n, sx, sz, sx, sxx, sxz, sz, sxz, szz).invert(), r = V(sy, sxy, szy).applyMatrix3(m); fa = r.x, (fb = r.y), (fc = r.z) }
  const H0 = (x, z) => fa + fb * x + fc * z + (fbm2(x * 0.012, z * 0.012) - 0.5) * 14 + (ridged(x * 0.02 + 3, z * 0.02) - 0.5) * 8 + Math.max(0, Math.abs(x - 35) - 110) * 0.35 - 22 * smooth(-z / 70) * Math.exp(-(((x + 20) / 90) ** 2)) + Math.max(0, -z - 200) * 0.4
  const GX0 = -220, GX1 = 260, GZ0 = -260, GZ1 = 520, GS = 2.4, GW = Math.round((GX1 - GX0) / GS), GH = Math.round((GZ1 - GZ0) / GS)
  const HD = new Float32Array((GW + 1) * (GH + 1)), DD = new Float32Array((GW + 1) * (GH + 1)), SS = new Float32Array((GW + 1) * (GH + 1))
  const terrain = (() => {
    for (let j = 0; j <= GH; j++) for (let i = 0; i <= GW; i++) {
      const x = GX0 + i * GS, z = GZ0 + j * GS, q = j * (GW + 1) + i
      let best = 1e9, bi = 0; for (let k = 0; k < N; k += 32) { const dx = TP[k * 3] - x, dz = TP[k * 3 + 2] - z, d = dx * dx + dz * dz; if (d < best) (best = d), (bi = k) }
      if (best < 3600) for (let k = Math.max(0, bi - 160); k < Math.min(N, bi + 160); k += 2) { const dx = TP[k * 3] - x, dz = TP[k * 3 + 2] - z, d = dx * dx + dz * dz; if (d < best) (best = d), (bi = k) }
      const d = Math.sqrt(best), ty = TP[bi * 3 + 1] - 0.5, h0 = H0(x, z), w = smooth((d - 4.5) / 20)
      DD[q] = d, (SS[q] = bi * DS), (HD[q] = lerp(ty, h0, w) + (fbm2(x * 0.15, z * 0.15) - 0.5) * 0.6 * w)
    }
    const g = new THREE.PlaneGeometry(GX1 - GX0, GZ1 - GZ0, GW, GH).rotateX(-Math.PI / 2), p = g.attributes.position
    for (let q = 0; q < p.count; q++) { const i = q % (GW + 1), j = Math.floor(q / (GW + 1)); p.setXYZ(q, GX0 + i * GS, HD[q], GZ0 + j * GS) }
    g.computeVertexNormals()
    paint(g, (c, x, y, z, nx, ny) => { snowCol(c, x, y, z); c.lerp(new THREE.Color(0.1, 0.1, 0.12), smooth((0.8 - ny) / 0.2) * 0.8) })
    const m = new THREE.Mesh(g, snowM); scene.add(m); return m
  })()
  const ground = (x, z) => { const fi = clamp((x - GX0) / GS, 0, GW - 0.001), fj = clamp((z - GZ0) / GS, 0, GH - 0.001), i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, q = j * (GW + 1) + i; return lerp(lerp(HD[q], HD[q + 1], u), lerp(HD[q + GW + 1], HD[q + GW + 2], u), v) }

  // the sky: a dome, far mountains (no fog of their own), stars, a faint aurora; the moon is placed later, for the flight
  {
    const n = 220, pos = [], idx = [], cx = 35, cz = 170
    for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, r = 900 + 80 * fbm1(i * 0.05), h = 60 + 220 * ridged(i * 0.035, 3.3) * (0.6 + 0.6 * Math.max(0, -Math.cos(a))); pos.push(cx + Math.sin(a) * r, -30, cz + Math.cos(a) * r, cx + Math.sin(a) * r, h, cz + Math.cos(a) * r) }
    for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setIndex(idx)
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { a: { value: fogC.clone().multiplyScalar(1.5) }, b: { value: fogC.clone().multiplyScalar(0.6) } }, vertexShader: `varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `uniform vec3 a, b; varying float vY; void main(){ gl_FragColor = vec4(mix(b, a, smoothstep(200., 0., vY)), 1.); }`, side: THREE.DoubleSide, fog: false, depthWrite: false }))
    m.renderOrder = -8, scene.add(m)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({ uniforms: { hor: { value: fogC.clone().multiplyScalar(1.25) }, top: { value: bg.clone().multiplyScalar(0.6) } }, vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `uniform vec3 hor, top; varying vec3 vD; void main(){ gl_FragColor = vec4(mix(hor, top, pow(clamp(vD.y, 0., 1.), .5)), 1.); }`, side: THREE.BackSide, fog: false, depthWrite: false }))
    dome.renderOrder = -10, scene.add(dome)
    const ns = 2600, sp = new Float32Array(ns * 3), sa = new Float32Array(ns * 2); seed(31)
    for (let i = 0; i < ns; i++) { const th = rr(TAU), ph = Math.acos(1 - rr(0.95)), r = 1400; sp.set([Math.sin(ph) * Math.cos(th) * r + 35, Math.cos(ph) * r, Math.sin(ph) * Math.sin(th) * r + 170], i * 3), sa.set([Math.pow(rr(), 7) * 3 + 0.5, rr()], i * 2) }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)), sg.setAttribute('a', new THREE.BufferAttribute(sa, 2))
    const st = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { res: U.res, phase: U.phase }, vertexShader: `attribute vec2 a; uniform vec2 res; uniform float phase; varying float vB; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; vB = min(1., a.x * .45) * (.75 + .25 * sin(6.2831853 * (phase * 9. + a.y))); gl_PointSize = a.x * res.y / 1000.; }`, fragmentShader: `varying float vB; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vec3(.85, .9, 1.) * vB * .6, smoothstep(.5, 0., r)); }`, transparent: true, depthWrite: false, fog: false }))
    st.renderOrder = -9, scene.add(st)
    // the aurora: two folded curtains far off over the ridge, haze at the foot, the accent at the top, drifting
    const am = new THREE.ShaderMaterial({
      uniforms: { phase: U.phase, c0: { value: haze.clone().multiplyScalar(0.35) }, c1: { value: acc.clone().multiplyScalar(0.3) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float phase; uniform vec3 c0, c1; varying vec2 vUv;
        void main(){ float x = vUv.x, ph = phase * 6.2831853;
          float f = .5 + .5 * sin(x * 37. + sin(x * 9. + ph) * 2.4 + ph * 2.) * sin(x * 13. - ph + sin(x * 5. - ph * 2.));
          float rays = .6 + .4 * sin(x * 160. + sin(x * 21. + ph) * 4.);
          float a = pow(clamp(f, 0., 1.), 2.) * rays * smoothstep(0., .25, vUv.y) * smoothstep(1., .35, vUv.y) * smoothstep(0., .1, x) * smoothstep(1., .9, x);
          gl_FragColor = vec4(mix(c0, c1, smoothstep(.2, .9, vUv.y)) * a, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    })
    for (const [a0, a1, r, y0, y1] of [[2.3, 3.6, 1100, 140, 520], [3.3, 4.4, 1180, 180, 460]]) {
      const g = new THREE.PlaneGeometry(1, 1, 160, 1), p = g.attributes.position
      for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5, a = lerp(a0, a1, u), rr2 = r + 60 * Math.sin(u * 11 + a0); p.setXYZ(i, 35 + Math.sin(a) * rr2, lerp(y0, y1, v) + 30 * Math.sin(u * 7), 170 + Math.cos(a) * rr2) }
      const m = new THREE.Mesh(g, am); m.renderOrder = -8, scene.add(m)
    }
  }

  // ---- wood: lamp poles, stands, the footbridge, the start gate, the finish, the timing hut, chalets
  const woodM = lit(new THREE.MeshStandardMaterial({ color: 0x3a2b20, roughness: 0.85 })), darkM = lit(new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }))
  const creamM = lit(new THREE.MeshStandardMaterial({ color: 0x8a8476, roughness: 0.6 })), redM = lit(new THREE.MeshStandardMaterial({ color: 0x6a1e22, roughness: 0.7 }))
  const winM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb060).multiplyScalar(1.6) })
  const WB = bag(), heading = T => Math.atan2(T.x, T.z)
  const boxAt = (m, w, h, d, P, ry, rx = 0, rz = 0) => WB.add(new THREE.BoxGeometry(w, h, d), m, M(P.x, P.y, P.z, rx, ry, rz))
  const glows = []   // [x, y, z, r, g, b, size, twinkle phase (−1 steady)]
  const halos = [], bulbM = new THREE.MeshBasicMaterial({ color: lampCol.clone().multiplyScalar(4) })
  for (const l of lamps) {
    const top = l.foot.clone().setY(l.head.y + 0.6), base = l.foot.clone().setY(l.foot.y - 1)
    WB.add(new THREE.CylinderGeometry(0.09, 0.14, top.y - base.y, 7).translate(0, (top.y - base.y) / 2, 0), woodM, M(base.x, base.y, base.z))
    const mid = top.clone().lerp(l.head.clone().setY(top.y), 0.5), arm = top.distanceTo(l.head.clone().setY(top.y)), ay = Math.atan2(l.head.x - top.x, l.head.z - top.z)
    boxAt(woodM, 0.1, 0.12, arm + 0.3, mid, ay), boxAt(woodM, 0.06, 0.06, 1.6, top.clone().lerp(mid, 0.6).add(V(0, -0.5, 0)), ay, -0.7)
    WB.add(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 5).translate(0, -0.27, 0), darkM, M(l.head.x, top.y, l.head.z))
    WB.add(new THREE.BoxGeometry(0.14, 0.05, arm + 0.3), snowM2, M(mid.x, mid.y + 0.08, mid.z, 0, ay))
    const sh = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.34, 16, 1, true).translate(0, -0.12, 0), darkM); sh.position.copy(l.head), sh.quaternion.setFromUnitVectors(V(0, -1, 0), l.dir), scene.add(sh)
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), bulbM); b.position.copy(l.head).addScaledVector(l.dir, 0.1), scene.add(b)
    const hl = halo(lampCol.clone().lerp(acc, 0.25), 3.2, 0.75); hl.material.fog = false, hl.position.copy(b.position), scene.add(hl)
    const hl2 = halo(lampCol, 0.9, 0.9); hl2.material.fog = false, hl2.position.copy(b.position), scene.add(hl2)
    halos.push([hl, 3.2], [hl2, 0.9])
  }
  {
    const bm = new THREE.ShaderMaterial({
      uniforms: { col: { value: lampCol }, len: { value: 9 } },
      vertexShader: `varying float vZ; varying vec3 vN, vV; void main(){ vZ = position.z; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 col; uniform float len; varying float vZ; varying vec3 vN, vV; void main(){ float f = pow(abs(dot(vN, vV)), 2.); float a = .05 * f * pow(clamp(1. - vZ / len, 0., 1.), 1.5) * smoothstep(0., .6, vZ); gl_FragColor = vec4(col * a, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    })
    const g = new THREE.CylinderGeometry(0.3, 5.4, 9, 24, 1, true).translate(0, -4.5, 0).rotateX(-Math.PI / 2)
    for (const l of lamps) { const m = new THREE.Mesh(g, bm); m.position.copy(l.head), m.lookAt(l.head.clone().add(l.dir)), scene.add(m) }
  }
  // the fairy strings' wire and posts
  {
    const wp = []; for (const sd of [1, -1]) { const L = bulbsBySide[sd]; for (let i = 0; i < L.length - 1; i++) wp.push(L[i][0], L[i][1], L[i][2], L[i + 1][0], L[i + 1][1], L[i + 1][2]) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1a1a14 })))
    for (const sd of [1, -1]) for (let s = START - 30; s < FIN + 8; s += 4.5) { const th = sd > 0 ? at(BL, s) : at(BR, s), P = surf(s, th, V()), f = frm(s); P.addScaledVector(f.L, sd * 0.28).addScaledVector(f.U, 0.38); WB.add(new THREE.CylinderGeometry(0.025, 0.03, 0.55, 5), woodM, M(P.x, P.y, P.z)) }
  }
  const STANDS = [{ s0: 148, s1: 178, side: 1, rows: 4 }, { s0: 220, s1: 256, side: -1, rows: 5 }, { s0: 392, s1: 420, side: 1, rows: 4 }, { s0: 488, s1: 510, side: 1, rows: 5 }]
  const fans = []
  STANDS.forEach((st, si) => {
    for (let s = st.s0; s < st.s1; s += 0.8) {
      const f = frm(s), ry = heading(f.T), d0 = 5.8
      for (let r = 0; r < st.rows; r++) {
        const P = f.P.clone().addScaledVector(f.L, st.side * (d0 + r * 0.85)), y = f.P.y + 0.6 + r * 0.5
        boxAt(woodM, 0.86, 0.08, 0.84, P.clone().setY(y), ry), boxAt(woodM, 0.86, 0.5, 0.04, P.clone().setY(y - 0.25).addScaledVector(f.L, -st.side * 0.42), ry)
        WB.add(new THREE.BoxGeometry(0.86, 0.04, 0.3), snowM2, M(P.x, y + 0.06, P.z, 0, ry).multiply(M(0, 0, st.side * 0.25)))
        if (Math.round(s / 0.8) % 4 === 0) boxAt(woodM, 0.1, y - f.P.y + 2.2, 0.1, P.clone().setY((y + f.P.y - 2.2) / 2), ry)
        if (hash(s * 7.3 + r * 13 + si) < 0.66) fans.push([P.x + (hash(s + r) - 0.5) * 0.3, y + 0.04, P.z, ry + (st.side > 0 ? Math.PI : 0) + Math.PI / 2 + (hash(s * 3 + r) - 0.5) * 0.5, si])
      }
      const P = f.P.clone().addScaledVector(f.L, st.side * (d0 - 0.5)); boxAt(woodM, 0.05, 0.05, 0.82, P.clone().setY(f.P.y + 1.4), ry)
      if (Math.round(s / 0.8) % 3 === 0) boxAt(woodM, 0.06, 1.0, 0.06, P.clone().setY(f.P.y + 0.9), ry)
    }
  })
  const BRS = 362
  {
    const f = frm(BRS), ry = heading(f.T), yd = f.P.y + 4.6
    boxAt(woodM, 2.2, 0.25, 18, f.P.clone().setY(yd), ry + Math.PI / 2), WB.add(new THREE.BoxGeometry(2.2, 0.08, 18), snowM2, M(f.P.x, yd + 0.16, f.P.z, 0, ry + Math.PI / 2))
    for (const sd of [-1, 1]) {
      for (let k = -8; k <= 8; k += 1) { const P = f.P.clone().addScaledVector(f.L, k).addScaledVector(f.T, sd * 1.0); boxAt(woodM, 0.07, 1.0, 0.07, P.setY(yd + 0.6), ry) }
      boxAt(woodM, 0.08, 0.08, 17, f.P.clone().addScaledVector(f.T, sd * 1.0).setY(yd + 1.1), ry + Math.PI / 2)
      for (const e of [-1, 1]) { const P = f.P.clone().addScaledVector(f.L, e * 6.5).addScaledVector(f.T, sd * 0.9); boxAt(woodM, 0.25, 6, 0.25, P.setY(yd - 3), ry) }
    }
    for (let k = -6; k <= 6; k += 1.1) if (hash(k * 3.3) < 0.75) { const P = f.P.clone().addScaledVector(f.L, k).addScaledVector(f.T, -0.6); fans.push([P.x, yd + 0.12, P.z, ry + Math.PI, 4]) }
    // a garland of lights along the bridge rail
    for (let k = -8; k <= 8; k += 0.6) for (const sd of [-1, 1]) { const P = f.P.clone().addScaledVector(f.L, k).addScaledVector(f.T, sd * 1.05).setY(yd + 1.0 - 0.15 * Math.cos(k * 1.2)); const c = FAIRY_C[Math.floor(hash(k * 5 + sd) * 6)]; bulbs.push([P.x, P.y, P.z, c.r, c.g, c.b, hash(k * 9 + sd), -1, 0]) }
  }
  {
    // the start: a gate over the run, a shed beside it with lit windows
    const f = frm(START), ry = heading(f.T)
    for (const sd of [-1, 1]) boxAt(woodM, 0.25, 4.6, 3.5, f.P.clone().addScaledVector(f.L, sd * 2.6).setY(f.P.y + 1.9), ry)
    boxAt(woodM, 5.8, 0.25, 4, f.P.clone().setY(f.P.y + 4.3), ry), WB.add(new THREE.BoxGeometry(6, 0.3, 4.2), snowM2, M(f.P.x, f.P.y + 4.55, f.P.z, 0, ry))
    boxAt(creamM, 3.2, 0.6, 0.08, f.P.clone().setY(f.P.y + 3.8).addScaledVector(f.T, 2.05), ry)
    for (let k = -2.7; k <= 2.7; k += 0.45) { const P = f.P.clone().addScaledVector(f.L, k).addScaledVector(f.T, 2.1).setY(f.P.y + 4.1); const c = FAIRY_C[Math.floor(hash(k * 7) * 6)]; bulbs.push([P.x, P.y, P.z, c.r, c.g, c.b, hash(k * 3.1), -1, 0]) }
  }
  const chalet = (P, ry, w, d, h, wins) => {
    const y = P.y
    boxAt(woodM, w, h, d, P.clone().setY(y + h / 2 - 0.3), ry)
    const R0 = M(P.x, y + h - 0.3, P.z, 0, ry)
    for (const sd of [-1, 1]) { WB.add(new THREE.BoxGeometry(w / 2 + 0.6, 0.18, d + 0.8), woodM, R0.clone().multiply(M(sd * w * 0.24, w * 0.18, 0, 0, 0, -sd * 0.62))); WB.add(new THREE.BoxGeometry(w / 2 + 0.7, 0.3, d + 1.0), snowM2, R0.clone().multiply(M(sd * w * 0.24, w * 0.18 + 0.2, 0, 0, 0, -sd * 0.62))) }
    WB.add(new THREE.BoxGeometry(0.5, 1.6, 0.5), woodM, R0.clone().multiply(M(w * 0.25, w * 0.4, d * 0.2)))
    for (const [fx, fy, side] of wins) {
      const m = R0.clone().multiply(M(side === 0 ? fx * w * 0.5 : side * (w / 2 + 0.03), fy - h / 2 - 0.2, side === 0 ? d / 2 + 0.03 : fx * d * 0.4, 0, side === 0 ? 0 : side * Math.PI / 2, 0))
      WB.add(new THREE.PlaneGeometry(0.7, 0.85), winM, m), WB.add(new THREE.BoxGeometry(0.85, 0.08, 0.08), snowM2, m.clone().multiply(M(0, -0.46, 0.04)))
      const p = V().setFromMatrixPosition(m); glows.push([p.x, p.y, p.z, 1, 0.62, 0.3, 1.4, -1])
    }
  }
  {
    // the finish: a banner on two posts, the timing hut with its clock and lit windows; the decorated tree
    const f = frm(FIN), ry = heading(f.T)
    for (const sd of [-1, 1]) boxAt(woodM, 0.2, 4.4, 0.2, f.P.clone().addScaledVector(f.L, sd * 2.6).setY(f.P.y + 2), ry)
    boxAt(creamM, 5.4, 0.7, 0.06, f.P.clone().setY(f.P.y + 3.8), ry), boxAt(redM, 5.4, 0.12, 0.07, f.P.clone().setY(f.P.y + 3.4), ry)
    const P = f.P.clone().addScaledVector(f.L, -6.5).addScaledVector(f.T, 3); P.y = f.P.y
    chalet(P, ry, 3, 2.6, 2.6, [[-0.4, 1.6, 0], [0.4, 1.6, 0], [0, 1.6, 1]])
    const cP = P.clone().addScaledVector(f.L, 1.52).setY(f.P.y + 1.8)
    WB.add(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24).rotateZ(Math.PI / 2), creamM, M(cP.x, cP.y, cP.z, 0, ry))
  }
  // chalets out on the slope, windows lit
  for (const [s, sd, d, w] of [[100, -1, 26, 6], [300, 1, 30, 7], [465, -1, 24, 6], [200, 1, 42, 5]]) {
    const f = frm(s), P = f.P.clone().addScaledVector(f.L, sd * d); P.y = ground(P.x, P.z) - 0.2
    chalet(P, heading(f.T) + (sd > 0 ? -Math.PI / 2 : Math.PI / 2), w, w * 0.8, 3.2, [[-0.5, 1.7, 0], [0.5, 1.7, 0], [-0.4, 1.7, 1], [0.4, 1.7, 1], [0, 1.7, -1]])
  }
  // the Christmas tree at the finish: tiers of boughs, baubles, a spiral of lights, the star
  const TREE = (() => { const f = frm(FIN + 6), P = f.P.clone().addScaledVector(f.L, -9.5); P.y = ground(P.x, P.z) - 0.1; return P })()
  {
    const B = VB(), H = 9
    B.add(new THREE.CylinderGeometry(0.2, 0.3, 1.6, 8).translate(0, 0.8, 0), 0x2a1a10)
    for (let k = 0; k < 8; k++) { const r = 3.0 * (1 - k / 8.5), h = 2.2; B.add(new THREE.ConeGeometry(r, h, 14, 1).translate(0, 1.2 + k * 0.98 + h / 2, 0), 0x0a1a12) }
    const tg = B.geo(); paint(tg, (c, x, y, z, nx, ny) => c.setRGB(0.03, 0.07, 0.05).lerp(new THREE.Color(0.42, 0.45, 0.53), smooth((ny - 0.4) / 0.3) * 0.7 * (y > 1.6 ? 1 : 0)))
    const tm = new THREE.Mesh(tg, lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { SPARKLE: 1 }, 'xtree')); tm.position.copy(TREE), scene.add(tm)
    const OB = VB(); seed(66)
    for (let i = 0; i < 70; i++) { const y = rr(1.6, 8.4), r = 3.0 * (1 - (y - 1.2) / 8.6) * 0.92, a = rr(TAU); OB.add(new THREE.SphereGeometry(0.12, 8, 6), [0xc02020, 0xd0a030, 0x2040c0, 0xc0c0d0][i % 4], M(Math.cos(a) * r, y, Math.sin(a) * r)) }
    const om = new THREE.Mesh(OB.geo(), lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.7 }), {}, 'baubles')); om.position.copy(TREE), scene.add(om)
    for (let i = 0; i < 200; i++) { const u = i / 200, y = 1.5 + u * 7.4, r = 3.05 * (1 - (y - 1.2) / 8.6) + 0.05, a = u * TAU * 7; const c = FAIRY_C[i % 6]; bulbs.push([TREE.x + Math.cos(a) * r, TREE.y + y, TREE.z + Math.sin(a) * r, c.r, c.g, c.b, hash(i * 3.7), -1, 0]) }
    const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + Math.PI / 2, r = i % 2 ? 0.2 : 0.5; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r) }
    const star = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false }).translate(0, 0, -0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd070).multiplyScalar(2.2) })); star.position.copy(TREE).add(V(0, H + 0.6, 0)), scene.add(star)
    const sh2 = halo(0xffd080, 5, 0.8); sh2.material.fog = false, sh2.position.copy(star.position), scene.add(sh2), halos.push([sh2, 5])
    glows.push([star.position.x, star.position.y, star.position.z, 1, 0.8, 0.4, 3, -1])
    ptW[3].copy(TREE).add(V(0, 4, 0)), ptCol[3].setRGB(1, 0.75, 0.55).multiplyScalar(14)
  }
  WB.build(scene)

  // ---- the moon, placed where the flight crosses it seen from the valley floor; moonlight
  const MOONCAM = V(), MOONDIR = V(), MOONT = 30
  {
    sampleAll(MOONT + 0.5, fr); const P2 = V(fr[0], fr[1], fr[2]); sampleAll(MOONT, fr); const P = V(fr[0], fr[1], fr[2]), sideH = V().crossVectors(P2.sub(P), V(0, 1, 0)).setY(0).normalize()
    // a spot on the valley floor off to one side of the flight (the lower side), so it crosses the moon in profile
    const A = P.clone().addScaledVector(sideH, 95), B = P.clone().addScaledVector(sideH, -95); MOONCAM.copy(ground(A.x, A.z) < ground(B.x, B.z) ? A : B); MOONCAM.y = ground(MOONCAM.x, MOONCAM.z) + 3
    const dir = MOONDIR.copy(P).sub(MOONCAM).normalize(), mp = MOONCAM.clone().addScaledVector(dir, 1300)
    const md = new THREE.Mesh(new THREE.CircleGeometry(36, 48), new THREE.ShaderMaterial({ vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `varying vec2 vU; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
      void main(){ vec2 p = vU * 2. - 1.; float m = n(p * 3. + 4.) * .6 + n(p * 7.) * .3; vec3 c = mix(vec3(1., .98, .92), vec3(.62, .64, .72), smoothstep(.42, .7, m)) * (1. - .25 * dot(p, p)); gl_FragColor = vec4(c * .75, 1.); }`, fog: false }))
    md.position.copy(mp), md.lookAt(MOONCAM), (md.renderOrder = -7), scene.add(md)
    const mh = halo(0xd8e0ff, 240, 0.32); mh.material.fog = false, mh.position.copy(mp), (mh.renderOrder = -7), scene.add(mh)
    const ml = new THREE.DirectionalLight(0x9fb0e0, 0.35); ml.position.copy(dir).multiplyScalar(100), scene.add(ml)
  }

  // ---- the pines: one tree, instanced, away from the run, the stands, the chalets and the way the sleigh comes in
  {
    const parts = [new THREE.CylinderGeometry(0.12, 0.2, 2.2, 6).translate(0, 1.1, 0)]
    for (let k = 0; k < 6; k++) { const r = 2.1 * (1 - k / 6.5), h = 2.6 * (1 - k * 0.08); parts.push(new THREE.ConeGeometry(r, h, 9, 1).translate(0, 1.6 + k * 1.45 + h / 2, 0)) }
    const g = mergeGeometries(parts.map(p => (p.index ? p.toNonIndexed() : p)).map(p => { p.deleteAttribute('uv'); return p }))
    paint(g, (c, x, y, z, nx, ny) => { c.setRGB(0.03, 0.055, 0.045).lerp(new THREE.Color(0.42, 0.45, 0.53), clamp(smooth((ny - 0.35) / 0.3) * (0.55 + 0.45 * hash2(Math.round(x * 3), Math.round(z * 3 + y)))) * (y > 2 ? 1 : 0)) })
    // where the sleigh flies low (the approach), keep the trees away
    const low = []; for (let i = 0; i < NF; i += 6) { const a = i * FREC, x = RD[a], y = RD[a + 1], z = RD[a + 2]; if (RD[a + FREC - 1] > 0.05 && y - ground(x, z) < 30) low.push([x, z]) }
    const pts = []; seed(21)
    for (let j = 0; j <= GH; j += 2) for (let i = 0; i <= GW; i += 2) {
      const q = j * (GW + 1) + i, d = DD[q], s = SS[q]; if (d < 9) continue
      const x = GX0 + i * GS + rr(-2, 2), z = GZ0 + j * GS + rr(-2, 2)
      if (STANDS.some(st => s > st.s0 - 6 && s < st.s1 + 6 && d < 16) || (Math.abs(s - START) < 10 && d < 16) || (s > FIN - 6 && d < 20) || (Math.abs(s - BRS) < 8 && d < 14) || Math.hypot(x - TREE.x, z - TREE.z) < 8 || Math.hypot(x - MOONCAM.x, z - MOONCAM.z) < 60) continue
      if (low.some(([lx, lz]) => (lx - x) ** 2 + (lz - z) ** 2 < 400)) continue
      const dens = smooth(fbm2(x * 0.03, z * 0.03) * 2.4 - 0.7) * (d < 30 ? 0.6 : 1) * (1 - smooth((Math.hypot(x - 35, z - 170) - 280) / 40))
      if (rr() < dens * 0.85) pts.push([x, ground(x, z) - 0.2, z, rr(TAU), rr(0.7, 1.35)])
    }
    const im = new THREE.InstancedMesh(g, lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { SPARKLE: 1 }, 'tree'), pts.length)
    pts.forEach(([x, y, z, r, k], i) => im.setMatrixAt(i, M(x, y, z, 0, r, 0, V(k, k * rr(0.9, 1.15), k)))), scene.add(im)
  }

  // ---- the crowd: one figure, instanced, arms lifted in the shader as the sleigh goes by; every few holds up a lantern
  const cheer = { value: [0, 0, 0, 0, 0] }
  {
    const part = (g, k) => { g = g.toNonIndexed(); g.deleteAttribute('uv'); g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g }
    const fig = mergeGeometries([
      part(new THREE.CylinderGeometry(0.17, 0.27, 1.15, 8).translate(0, 0.58, 0), 0), part(new THREE.SphereGeometry(0.11, 8, 6).translate(0, 1.32, 0), 0),
      part(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 8).translate(0, 1.46, 0), 0), part(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 10).translate(0, 1.4, 0), 0),
      part(new THREE.BoxGeometry(0.08, 0.55, 0.08).translate(-0.22, 0.95, 0), 1), part(new THREE.BoxGeometry(0.08, 0.55, 0.08).translate(0.22, 0.95, 0), 2),
    ])
    const m = lit(new THREE.MeshStandardMaterial({ roughness: 0.85 }), { FAN: 1 }, 'fan'), ob = m.onBeforeCompile
    m.onBeforeCompile = sh => {
      ob(sh), (sh.uniforms.cheer = cheer)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float part; attribute vec2 fanI; uniform float cheer[5];').replace('#include <begin_vertex>', `#include <begin_vertex>
        if (part > .5) { float c = cheer[int(fanI.x + .5)] * step(.3, fract(fanI.y * 7.31)); float a = -c * (2.4 + .4 * sin(fanI.y * 40. + position.y)) - .15; vec3 o = vec3(0., 1.22, 0.); vec3 q = transformed - o; transformed = o + vec3(q.x, q.y * cos(a) - q.z * sin(a), q.y * sin(a) + q.z * cos(a)); }`)
    }
    const im = new THREE.InstancedMesh(fig, m, fans.length), fi = new Float32Array(fans.length * 2), coats = [0x2a2320, 0x1e2430, 0x3a3028, 0x2b2b2b, 0x6a2224, 0x30362a, 0x5a4a38, 0x2a3a5a]
    const LB = VB()
    fans.forEach(([x, y, z, ry, si], i) => {
      im.setMatrixAt(i, M(x, y, z, 0, ry, 0, rr(0.92, 1.08))), im.setColorAt(i, new THREE.Color(coats[Math.floor(hash(i * 1.7) * coats.length)])), fi.set([si, hash(i * 9.1)], i * 2)
      if (hash(i * 3.3 + 1) < 0.2) { const p = V(0.28, 1.15, 0.25).applyAxisAngle(V(0, 1, 0), ry).add(V(x, y, z)); LB.add(new THREE.BoxGeometry(0.11, 0.16, 0.11), 0xffc070, M(p.x, p.y, p.z, 0, ry)); glows.push([p.x, p.y, p.z, 1, 0.66, 0.32, 0.9, hash(i) * 0.3 - 2]) }
    })
    fig.setAttribute('fanI', new THREE.InstancedBufferAttribute(fi, 2)), scene.add(im)
    scene.add(new THREE.Mesh(LB.geo(), new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.4, 1.2, 1) })))
  }

  // ---- the lights' little bulbs (instanced) and the glow round every small light (one additive point system)
  {
    const nb = bulbs.length, im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 6, 4), new THREE.ShaderMaterial({
      uniforms: { phase: U.phase },
      vertexShader: `attribute vec4 bc; uniform float phase; varying vec3 vC; void main(){ float tw = .65 + .35 * sin(6.2831853 * (phase * 13. + bc.w)); vC = bc.rgb * (.8 + .6 * tw); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
    }), nb), bc = new Float32Array(nb * 4)
    bulbs.forEach((b, i) => { im.setMatrixAt(i, M(b[0], b[1], b[2])), bc.set([b[3], b[4], b[5], b[6]], i * 4); glows.push([b[0], b[1], b[2], b[3], b[4], b[5], 0.3, b[6]]) })
    im.geometry.setAttribute('bc', new THREE.InstancedBufferAttribute(bc, 4)), (im.frustumCulled = false), scene.add(im)
    const n = glows.length, p = new Float32Array(n * 3), c = new Float32Array(n * 4), sz = new Float32Array(n)
    glows.forEach((g, i) => (p.set(g.slice(0, 3), i * 3), c.set([g[3], g[4], g[5], g[7]], i * 4), (sz[i] = g[6])))
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(p, 3)), gg.setAttribute('gc', new THREE.BufferAttribute(c, 4)), gg.setAttribute('sz', new THREE.BufferAttribute(sz, 1))
    const pm = new THREE.Points(gg, new THREE.ShaderMaterial({
      uniforms: { phase: U.phase, res: U.res },
      vertexShader: `attribute vec4 gc; attribute float sz; uniform float phase; uniform vec2 res; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; float tw = gc.w < -.5 ? .85 + .15 * sin(6.2831853 * (phase * 7. + gc.w)) : .65 + .35 * sin(6.2831853 * (phase * 13. + gc.w));
          float px = sz * res.y * 1.6 / -mv.z; vC = gc.rgb * tw * .4 * exp(-length(mv.xyz) * .0035) * min(1., px / 3.); gl_PointSize = clamp(px, 2., res.y * .12); }`,
      fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float a = exp(-r * r * 6.) + .25 * exp(-r * r * 30.); gl_FragColor = vec4(vC * a, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }))
    pm.frustumCulled = false, scene.add(pm)
  }

  // ---- the sleigh: a lacquered tub with scrolled sides, gold trim, curled runners, two lanterns, the sack of presents; Santa
  const goldM = lit(new THREE.MeshStandardMaterial({ color: 0xc89a40, roughness: 0.3, metalness: 1 }), {}, 'gold')
  const lacM = lit(new THREE.MeshPhysicalMaterial({ color: 0x8a1018, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 }), {}, 'lac')
  const vcM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), {}, 'vc'), furM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), {}, 'fur')
  const sleigh = new THREE.Group(); scene.add(sleigh)
  const sleighParts = []
  {
    // the body: a side profile (z forward, y up; runner bottoms at y = −0.3), extruded across, bevelled
    const prof = [[-1.15, -0.05], [-1.25, 0.55], [-1.2, 0.82], [-1.0, 0.9], [-0.85, 0.75], [-0.8, 0.4], [0.35, 0.36], [0.8, 0.45], [1.1, 0.7], [1.25, 0.98], [1.12, 1.12], [0.98, 1.02], [1.02, 0.85], [1.0, 0.1], [0.7, -0.05]]
    const sh = new THREE.Shape(); prof.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)))
    const bg2 = new THREE.ExtrudeGeometry(sh, { depth: 1.0, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 3, curveSegments: 4 }).translate(0, 0, -0.5).rotateY(-Math.PI / 2)
    const body = new THREE.Mesh(bg2, lacM); sleigh.add(body), sleighParts.push(body)
    // gold scroll trim along both sides of the profile, and a scroll at the front
    const curve = new THREE.CatmullRomCurve3(prof.slice(1, 13).map(([z, y]) => V(0, y, z)))
    for (const x of [-0.58, 0.58]) { const t = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, 0.03, 6), goldM); t.position.x = x, sleigh.add(t), sleighParts.push(t) }
    for (const x of [-0.58, 0.58]) { const sc = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 6, 18, Math.PI * 1.6), goldM); sc.position.set(x, 0.98, 1.08), (sc.rotation.y = Math.PI / 2), sleigh.add(sc), sleighParts.push(sc) }
    // the seat: a buttoned cushion; the dash board
    const cush = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.7), lit(new THREE.MeshStandardMaterial({ color: 0x2a3a20, roughness: 0.9 }), {}, 'cush')); cush.position.set(0, 0.44, -0.35), sleigh.add(cush), sleighParts.push(cush)
    // runners: curling up at the front, struts up to the body
    const rp = new THREE.CatmullRomCurve3([V(0, -0.27, -1.4), V(0, -0.29, 0), V(0, -0.27, 1.2), V(0, -0.15, 1.55), V(0, 0.15, 1.72), V(0, 0.38, 1.6), V(0, 0.33, 1.42)])
    for (const x of [-0.5, 0.5]) {
      const r = new THREE.Mesh(new THREE.TubeGeometry(rp, 60, 0.035, 6), goldM); r.position.x = x, sleigh.add(r), sleighParts.push(r)
      for (const z of [-1.0, -0.2, 0.6]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.32, 5), goldM); s.position.set(x, -0.12, z), sleigh.add(s), sleighParts.push(s) }
    }
  }
  // lanterns on the front corners
  const lanterns = [-0.62, 0.62].map(x => {
    const g = new THREE.Group(); g.position.set(x, 0.95, 0.85), sleigh.add(g)
    const fr2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.16), darkM); g.add(fr2)
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb050).multiplyScalar(3) })); g.add(core)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.1, 4), goldM); cap.position.y = 0.17, (cap.rotation.y = Math.PI / 4), g.add(cap)
    const h = halo(0xffb060, 1.4, 0.9); g.add(h)
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.35, 5), goldM); post.position.y = -0.25, g.add(post)
    return g
  })
  // the sack, and the presents in it
  const sack = new THREE.Group(); sack.position.set(0, 0.95, -0.78), sleigh.add(sack)
  {
    const sg = new THREE.SphereGeometry(1, 16, 12), p = sg.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i) * (0.42 + 0.06 * Math.sin(i)) * (1 - 0.25 * Math.max(0, y)), y * 0.48, p.getZ(i) * 0.4) }
    sg.computeVertexNormals(); sack.add(new THREE.Mesh(sg, lit(new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 1 }), {}, 'sack')))
    const PB = VB(); seed(9)
    for (let i = 0; i < 6; i++) { const w = rr(0.16, 0.3), h = rr(0.14, 0.28), m = M(rr(-0.22, 0.22), 0.35 + rr(0.1), rr(-0.15, 0.15), rr(-0.4, 0.4), rr(TAU), rr(-0.4, 0.4)); const col = [0xc02028, 0x206030, 0xd0b040, 0x3050a0, 0xe0e0e8, 0x8030a0][i]; PB.add(new THREE.BoxGeometry(w, h, w), col, m); PB.add(new THREE.BoxGeometry(w * 1.02, h * 1.02, 0.04), i % 2 ? 0xd0a030 : 0xe8e8f0, m); PB.add(new THREE.BoxGeometry(0.04, h * 1.02, w * 1.02), i % 2 ? 0xd0a030 : 0xe8e8f0, m) }
    sack.add(new THREE.Mesh(PB.geo(), vcM))
  }
  // Santa: coat, fur trim, belt and buckle, beard, hat and pompom; arms out to the reins; he leans with the sleigh's lateral g
  const santa = new THREE.Group(); santa.position.set(0, 0.5, -0.25), sleigh.add(santa)
  const hands = []
  {
    const S = VB(), red = 0xb0141c, white = 0xe8e4e0, skin = 0xd09a80, black = 0x141414
    S.add(new THREE.SphereGeometry(1, 16, 12), red, M(0, 0.42, 0, 0, 0, 0, V(0.36, 0.44, 0.33)))
    S.add(new THREE.TorusGeometry(0.33, 0.06, 8, 24), white, M(0, 0.12, 0, Math.PI / 2, 0, 0))
    S.add(new THREE.TorusGeometry(0.36, 0.045, 6, 24), black, M(0, 0.36, 0, Math.PI / 2, 0, 0, V(1, 1, 0.95)))
    S.add(new THREE.BoxGeometry(0.12, 0.1, 0.04), 0xd0a040, M(0, 0.36, 0.34))
    S.add(new THREE.BoxGeometry(0.08, 0.5, 0.04), white, M(0, 0.55, 0.3, -0.25))
    S.add(new THREE.SphereGeometry(0.135, 14, 10), skin, M(0, 0.94, 0.02))
    S.add(new THREE.SphereGeometry(1, 12, 10), white, M(0, 0.84, 0.08, 0.3, 0, 0, V(0.15, 0.17, 0.11)))
    S.add(new THREE.SphereGeometry(0.05, 8, 6), white, M(-0.05, 0.9, 0.13)), S.add(new THREE.SphereGeometry(0.05, 8, 6), white, M(0.05, 0.9, 0.13))
    S.add(new THREE.SphereGeometry(0.03, 8, 6), 0xe08070, M(0, 0.93, 0.15))
    S.add(new THREE.SphereGeometry(0.016, 6, 4), black, M(-0.045, 0.98, 0.125)), S.add(new THREE.SphereGeometry(0.016, 6, 4), black, M(0.045, 0.98, 0.125))
    S.add(new THREE.TorusGeometry(0.13, 0.045, 8, 20), white, M(0, 1.04, 0, Math.PI / 2 - 0.15, 0, 0))
    S.add(new THREE.ConeGeometry(0.13, 0.4, 14).translate(0, 0.2, 0), red, M(0, 1.05, -0.02, -0.55, 0, 0.1))
    S.add(new THREE.SphereGeometry(0.06, 10, 8), white, M(0.035, 1.26, -0.23))
    // legs forward on the footboard, boots
    for (const x of [-0.13, 0.13]) { S.add(new THREE.BoxGeometry(0.15, 0.15, 0.5), red, M(x, 0.08, 0.28)); S.add(new THREE.BoxGeometry(0.15, 0.4, 0.15), red, M(x, -0.12, 0.52)); S.add(new THREE.BoxGeometry(0.16, 0.12, 0.26), black, M(x, -0.3, 0.6)) }
    santa.add(new THREE.Mesh(S.geo(), furM))
    for (const sd of [-1, 1]) {
      const A = VB(); A.add(new THREE.CylinderGeometry(0.07, 0.065, 0.5, 8).translate(0, -0.25, 0), red); A.add(new THREE.TorusGeometry(0.07, 0.03, 6, 14), white, M(0, -0.5, 0, Math.PI / 2, 0, 0)); A.add(new THREE.SphereGeometry(0.07, 8, 6), black, M(0, -0.57, 0))
      const arm = new THREE.Mesh(A.geo(), furM); arm.position.set(sd * 0.32, 0.68, 0.05), arm.rotation.set(-1.15, 0, sd * 0.25), santa.add(arm)
      const hd = new THREE.Object3D(); hd.position.set(0, -0.57, 0), arm.add(hd), hands.push(hd)
    }
  }
  sleigh.traverse(o => o.isMesh && (o.frustumCulled = false))

  // ---- the reindeer: body, belly, neck and head, ears, branching antlers, tail; legs in two jointed segments with hooves;
  //      a red harness with a saddle pad and bells. Rudolph's nose glows
  const deerM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), {}, 'deer')
  const antlerGeo = (() => {
    const A = VB(), tube = (a, b, r) => { const d = b.clone().sub(a), l = d.length(); const g = new THREE.CylinderGeometry(r * 0.7, r, l, 5).translate(0, l / 2, 0); const m = new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1)); A.add(g, 0x8a7458, m) }
    const grow = (p, dir, len, r, depth, sd) => { const e = p.clone().addScaledVector(dir, len); tube(p, e, r); if (depth > 0) { grow(e, dir.clone().add(V(sd * 0.25, 0.2, -0.35)).normalize(), len * 0.75, r * 0.75, depth - 1, sd); grow(e, dir.clone().add(V(sd * 0.05, 0.35, 0.55)).normalize(), len * 0.55, r * 0.65, depth - 2, sd) } }
    for (const sd of [-1, 1]) grow(V(sd * 0.07, 0, 0), V(sd * 0.5, 1, -0.3).normalize(), 0.22, 0.025, 3, sd)
    return A.geo()
  })()
  const makeDeer = (rudolph = false) => {
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body)
    const B = VB(), fur = 0x6a4a32, pale = 0xb8a088, dark = 0x2a1a12
    B.add(new THREE.SphereGeometry(1, 16, 12), fur, M(0, 1.15, 0, 0, 0, 0, V(0.3, 0.34, 0.78)))
    B.add(new THREE.SphereGeometry(1, 12, 8), pale, M(0, 1.02, 0.05, 0, 0, 0, V(0.25, 0.22, 0.6)))
    B.add(new THREE.CylinderGeometry(0.13, 0.2, 0.7, 10), pale, M(0, 1.5, 0.62, 0.6))
    B.add(new THREE.SphereGeometry(1, 12, 10), fur, M(0, 1.82, 0.85, 0, 0, 0, V(0.13, 0.13, 0.22)))
    B.add(new THREE.SphereGeometry(1, 10, 8), dark, M(0, 1.76, 1.03, 0, 0, 0, V(0.08, 0.08, 0.1)))
    for (const sd of [-1, 1]) { B.add(new THREE.ConeGeometry(0.05, 0.16, 6), fur, M(sd * 0.12, 1.9, 0.8, 0, 0, sd * -1.2)); B.add(new THREE.SphereGeometry(0.018, 6, 4), 0x050505, M(sd * 0.1, 1.86, 0.97)) }
    B.add(new THREE.ConeGeometry(0.06, 0.16, 6), 0xd8d0c8, M(0, 1.32, -0.76, -2.2))
    // the harness: collar, saddle pad with gold trim, girth
    B.add(new THREE.TorusGeometry(0.2, 0.045, 8, 18), 0x9a1820, M(0, 1.42, 0.5, 0.95))
    B.add(new THREE.BoxGeometry(0.5, 0.06, 0.42), 0x9a1820, M(0, 1.48, 0.05)), B.add(new THREE.BoxGeometry(0.52, 0.065, 0.06), 0xc89a40, M(0, 1.48, 0.25)), B.add(new THREE.BoxGeometry(0.52, 0.065, 0.06), 0xc89a40, M(0, 1.48, -0.15))
    B.add(new THREE.TorusGeometry(0.33, 0.03, 6, 20), 0x9a1820, M(0, 1.15, 0.12, 0, Math.PI / 2, 0, V(1, 1.05, 1)))
    const geo = B.geo(), bm = new THREE.Mesh(geo, deerM); body.add(bm)
    const ant = new THREE.Mesh(antlerGeo, deerM); ant.position.set(0, 1.93, 0.78), body.add(ant)
    // legs: [x, y, z] of the hip or shoulder
    const legs = [[-0.17, 1.02, 0.5], [0.17, 1.02, 0.5], [-0.17, 1.02, -0.52], [0.17, 1.02, -0.52]].map(([x, y, z], i) => {
      const hip = new THREE.Group(); hip.position.set(x, y, z), body.add(hip)
      const ug = vcol(new THREE.CylinderGeometry(0.06, 0.09, 0.5, 7).translate(0, -0.25, 0), 0x5a3e2a); hip.add(new THREE.Mesh(ug, deerM))
      const knee = new THREE.Group(); knee.position.y = -0.5, hip.add(knee)
      const L = VB(); L.add(new THREE.CylinderGeometry(0.035, 0.045, 0.5, 6).translate(0, -0.25, 0), 0x4a3222); L.add(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 6), 0x151010, M(0, -0.52, 0)); knee.add(new THREE.Mesh(L.geo(), deerM))
      return { hip, knee, front: i < 2 }
    })
    const bells = new THREE.Group(); bells.position.set(0, 1.25, 0.66), body.add(bells)
    { const Bb = VB(); for (const x of [-0.1, 0, 0.1]) { Bb.add(new THREE.SphereGeometry(0.045, 8, 6), 0xd8a840, M(x, -0.1 - (x === 0 ? 0.04 : 0), 0)); Bb.add(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 3), 0x9a1820, M(x, -0.03, 0)) } bells.add(new THREE.Mesh(Bb.geo(), goldM)) }
    let nose = null
    if (rudolph) { nose = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.08, 0.04).multiplyScalar(3) })); nose.position.set(0, 1.77, 1.13), body.add(nose); const h = halo(0xff2a18, 1.8, 0.95); h.position.copy(nose.position), body.add(h); const h2 = halo(0xff4020, 0.5, 1); h2.position.copy(nose.position), body.add(h2) }
    g.traverse(o => o.isMesh && (o.frustumCulled = false)), scene.add(g)
    return { g, body, legs, bells, nose, geo }
  }
  const deer = []
  for (let k = 0; k < TEAM; k++) for (const sd of k < TEAM - 1 ? [-1, 1] : [0]) deer.push({ k, sd, ...makeDeer(k === TEAM - 1) })
  // harness lines: traces along each side through the collars to Rudolph; reins from Santa's hands to the leaders
  const lineGeo = new THREE.BufferGeometry(), NSEG = 12, nLines = 2 * TEAM + 2, linePos = new Float32Array(nLines * NSEG * 6)
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3))
  const traces = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x9a7a40 })); traces.frustumCulled = false, scene.add(traces)
  const shafts = [-1, 1].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6), goldM); m.frustumCulled = false, scene.add(m); return m })

  // ---- motion blur: per-pixel velocity by reprojecting the depth with last frame's camera; the sleigh and the reindeer from
  //      a buffer of proxies drawn with their previous poses
  const velScene = new THREE.Scene()
  const velMat = () => new THREE.ShaderMaterial({
    uniforms: { prevMVP: { value: new THREE.Matrix4() } },
    vertexShader: `uniform mat4 prevMVP; varying vec4 vC, vP; varying float vZ; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vZ = -mv.z; vC = projectionMatrix * mv; vP = prevMVP * vec4(position, 1.); gl_Position = vC; }`,
    fragmentShader: `varying vec4 vC, vP; varying float vZ; void main(){ gl_FragColor = vec4((vC.xy / vC.w - vP.xy / vP.w) * .5, vZ, 1.); }`,
  })
  const proxyOf = root => {
    root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), parts = []
    root.traverse(o => { if (o.isMesh && o.material.blending !== THREE.AdditiveBlending) { const q = o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld)); for (const k of Object.keys(q.attributes)) if (k !== 'position') q.deleteAttribute(k); parts.push(q.index ? q.toNonIndexed() : q) } })
    const p = new THREE.Mesh(mergeGeometries(parts), velMat()); p.matrixAutoUpdate = false, (p.frustumCulled = false), velScene.add(p); return p
  }
  const sleighProxy = proxyOf(sleigh)
  deer.forEach(d => (d.proxy = proxyOf(d.g)))
  const MB = { invPV: { value: new THREE.Matrix4() }, prevPV: { value: new THREE.Matrix4() }, cn: { value: 0.1 }, cf: { value: 2000 }, k: { value: 0.5 } }
  class Blur extends Pass {
    constructor() {
      super()
      this.vel = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType })
      this.q = new FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: { tColor: { value: null }, tDepth: { value: null }, tVel: { value: null }, res: { value: new THREE.Vector2() }, ...MB },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
        fragmentShader: `uniform sampler2D tColor, tDepth, tVel; uniform mat4 invPV, prevPV; uniform float cn, cf, k; uniform vec2 res; varying vec2 vUv;
          float vz(float d){ return cn * cf / ((cf - cn) * d - cf); }
          float dynAt(vec2 q){ vec4 s = texture2D(tVel, q); return s.a > .5 && s.z < -vz(texture2D(tDepth, q).x) + .3 ? 1. : 0.; }
          void main(){
            float d = texture2D(tDepth, vUv).x;
            vec4 w = invPV * vec4(vUv * 2. - 1., d * 2. - 1., 1.); w /= w.w;
            vec4 pc = prevPV * w; vec2 v = vUv - (pc.xy / pc.w * .5 + .5);
            if (pc.w <= 0.) v = vec2(0.);
            vec4 sv = texture2D(tVel, vUv); float dyn = sv.a > .5 && sv.z < -vz(d) + .3 ? 1. : 0.;
            if (dyn > .5) v = sv.xy;
            v *= k; float L = length(v * res), mx = res.y * .05; if (L > mx) { v *= mx / L; L = mx; }
            vec4 c0 = texture2D(tColor, vUv);
            if (L < 1.) { gl_FragColor = c0; return; }
            float j = fract(sin(dot(vUv * res, vec2(12.9898, 78.233))) * 43758.5453);
            vec3 acc = vec3(0.); float wt = 0.;
            for (int i = 0; i < 12; i++) { float f = (float(i) + j) / 12. - .5; vec2 q = vUv + v * f; float ww = abs(dynAt(q) - dyn) < .5 ? 1. : .08; acc += texture2D(tColor, q).rgb * ww; wt += ww; }
            gl_FragColor = vec4(acc / wt, c0.a);
          }`,
      }))
    }
    setSize(w, h) { this.vel.setSize(w, h), this.q.material.uniforms.res.value.set(w, h) }
    render(r, wb, rb) {
      const u = this.q.material.uniforms, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha()
      r.setRenderTarget(this.vel), r.setClearColor(0, 0), r.clear(), r.render(velScene, camera), r.setClearColor(cc, ca)
      u.tColor.value = rb.texture, (u.tDepth.value = rb.depthTexture), (u.tVel.value = this.vel.texture)
      r.setRenderTarget(this.renderToScreen ? null : wb), this.q.render(r)
    }
  }
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height)
  const blurPass = new Blur(); composer.insertPass(blurPass, 1), blurPass.setSize(composer.renderTarget1.width, composer.renderTarget1.height)

  // ---- falling snow, lit by the lamps (and Rudolph's nose) it falls through
  {
    const n = 30000, a = new Float32Array(n * 4); seed(99); for (let i = 0; i < n; i++) a.set([rr(), rr(), rr(), rr()], i * 4)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('seed', new THREE.BufferAttribute(a, 4))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...LU, phase: U.phase, res: U.res, amb: { value: haze.clone().multiplyScalar(0.06) } },
      vertexShader: `attribute vec4 seed; uniform float phase; uniform vec2 res; uniform vec3 amb; varying vec3 vC; varying float vA; ${LAMPW}
        void main(){
          vec3 lo = vec3(-30., -10., -30.), d = vec3(60., 30., 60.);
          float k = floor(5. + seed.w * 3.); float u = fract(seed.y + phase * k); float sw = 6.2831853 * (phase * (1. + floor(seed.z * 3.)) + seed.x);
          vec3 p = vec3(seed.x * d.x + .3 * sin(sw) + u * 6., d.y - u * d.y, seed.z * d.z + .3 * cos(sw * 1.3)) + lo;
          p.xz = cameraPosition.xz + mod(p.xz - cameraPosition.xz - lo.xz, d.xz) + lo.xz; p.y += cameraPosition.y;
          vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          vC = amb + lampsAt(p) * .16;
          gl_PointSize = clamp(.05 * (.6 + seed.w) * res.y * 1.6 / -mv.z, 1., res.y * .015);
          vA = smoothstep(0., .05, u) * smoothstep(1., .92, u) * smoothstep(30., 20., length(p.xz - cameraPosition.xz));
        }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC, vA * smoothstep(.5, .1, r)); }`,
      transparent: true, depthWrite: false,
    })
    const p = new THREE.Points(g, m); p.frustumCulled = false, scene.add(p)
  }

  // ---- spray (runners, hooves, landing) and the sparkle trail: particles that are functions of when they were thrown
  const NSP = 2 * 160 + (2 * (TEAM - 1) + 1) * 40, NSK = 1400
  const pts = (n, add, amb) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('a', new THREE.BufferAttribute(new Float32Array(n * 4), 4))
    const m = new THREE.ShaderMaterial({
      uniforms: { ...LU, res: U.res, amb: { value: amb } },
      vertexShader: `attribute vec4 a; uniform vec2 res; uniform vec3 amb; varying vec3 vC; varying float vA; ${LAMPW}
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; vC = ${add ? 'a.yzw' : 'amb + lampsAt(position) * .16'}; vA = a.x; gl_PointSize = clamp(${add ? '.12' : '(.06 + a.y)'} * res.y * 1.6 / -mv.z, 1., res.y * .05); }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; ${add ? 'gl_FragColor = vec4(vC * vA * exp(-r * r * 14.), 1.);' : 'gl_FragColor = vec4(vC, vA * smoothstep(.5, 0., r));'} }`,
      transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    })
    const p = new THREE.Points(g, m); p.frustumCulled = false, scene.add(p); return p
  }
  const spray = pts(NSP, false, haze.clone().multiplyScalar(0.3)), sparks = pts(NSK, true, haze.clone())
  const tmpM = new THREE.Matrix4(), tq = new THREE.Quaternion(), RR = new Float64Array(9)
  const emit = (q0, n, life, tau, src, k) => {
    const pa = spray.geometry.attributes.position, aa = spray.geometry.attributes.a
    const nc = Math.round(LOOP / life)
    for (let j = 0; j < n; j++) {
      const q = q0 + j, o = j / n, cyc = ((Math.floor(tau / life + o) % nc) + nc) % nc, age = (tau / life + o - cyc) * life, te = tau - age, r = hash(j * 13.1 + cyc * 7.7 + k * 31)
      const e = src(te, r); if (!e) { pa.setXYZ(q, 0, -999, 0); continue }
      const [px, py, pz, vx, vy, vz] = e, c = 2.4, ex = (1 - Math.exp(-c * age)) / c, gy = 9.8 * (age / c - ex / c)
      pa.setXYZ(q, px + vx * ex, py + vy * ex - gy, pz + vz * ex), aa.setXY(q, Math.pow(1 - age / life, 1.5) * 0.85, 0.05 + 0.2 * age)
    }
  }
  const sprayAll = t => {
    let q = 0
    // the runners: thrown off the back of each, away from the wall when scraping, harder on impacts (and on landing)
    for (const sd of [-1, 1]) {
      emit(q, 160, LOOP / 64, t, (te, r) => {
        const sp = fld(te, sd < 0 ? 8 : 7); if (r > sp * 0.95) return null
        const x = fld(te, 0), y = fld(te, 1), z = fld(te, 2), qx = fld(te, 3), qy = fld(te, 4), qz = fld(te, 5), qw = fld(te, 6); rot([qx, qy, qz, qw], RR)
        const vx = (fld(te + 0.02, 0) - x) / 0.02, vy = (fld(te + 0.02, 1) - y) / 0.02, vz = (fld(te + 0.02, 2) - z) / 0.02
        const r2 = hash(r * 91 + 3), r3 = hash(r * 57 + 5), bx = sd * 0.5, by = -0.28, bz = -1.2
        const px = x + RR[0] * bx + RR[3] * by + RR[6] * bz, py = y + RR[1] * bx + RR[4] * by + RR[7] * bz, pz = z + RR[2] * bx + RR[5] * by + RR[8] * bz
        const up = 1 + 2.5 * r3, sideV = sd * (1 + 3 * r2)
        return [px, py, pz, vx * 0.5 + RR[3] * up + RR[0] * sideV, vy * 0.5 + RR[4] * up + RR[1] * sideV, vz * 0.5 + RR[5] * up + RR[2] * sideV]
      }, sd)
      q += 160
    }
    // the hooves: kicked up behind each reindeer on the ice
    deer.forEach((d, i) => {
      emit(q, 40, LOOP / 80, t, (te, r) => {
        const b = 14 + d.k * 13, sp = fld(te, b + 10); if (r > sp * 0.8) return null
        const vx = fld(te, b + 3), vy = fld(te, b + 4), vz = fld(te, b + 5), v = Math.hypot(vx, vy, vz) || 1, nx = fld(te, b + 6), ny = fld(te, b + 7), nz = fld(te, b + 8)
        const fx = vx / v, fz = vz / v, sx = ny * fz - nz * 0, sz = nx * 0 - ny * fx, r2 = hash(r * 31 + 1)
        const px = fld(te, b) + sx * d.sd * 0.5 - fx * 0.5, py = fld(te, b + 1) + 0.05, pz = fld(te, b + 2) + sz * d.sd * 0.5 - fz * 0.5
        return [px, py, pz, vx * 0.35 - fx * 2 + (r2 - 0.5) * 2, vy * 0.35 + ny * (1.5 + 2 * r2), vz * 0.35 - fz * 2 + (hash(r * 7) - 0.5) * 2]
      }, 10 + i)
      q += 40
    })
    spray.geometry.attributes.position.needsUpdate = true, (spray.geometry.attributes.a.needsUpdate = true)
    // the sparkle trail in flight: dust off the sleigh's runners and Rudolph, drifting down, twinkling out
    const pa = sparks.geometry.attributes.position, aa = sparks.geometry.attributes.a, life = LOOP / 16
    for (let j = 0; j < NSK; j++) {
      const o = j / NSK, cyc = ((Math.floor(t / life + o) % 16) + 16) % 16, age = (t / life + o - cyc) * life, te = t - age, r = hash(j * 3.1 + cyc * 17.3), fromRud = r < 0.3
      const lf = fld(te, FREC - 1); if (lf < 0.3) { pa.setXYZ(j, 0, -999, 0); continue }
      const b = fromRud ? 14 + (TEAM - 1) * 13 : 0, x = fld(te, b), y = fld(te, b + 1) + (fromRud ? 1.7 : -0.25), z = fld(te, b + 2)
      const r1 = hash(r * 13 + 1) - 0.5, r2 = hash(r * 29 + 2) - 0.5, r3 = hash(r * 41 + 3) - 0.5, e = 1 - Math.exp(-age * 1.5)
      pa.setXYZ(j, x + r1 * 3 * e, y - age * 0.7 + r2 * 2 * e, z + r3 * 3 * e)
      const tw = 0.5 + 0.5 * Math.sin(age * 23 + r * 40), c = r3 > 0.15 ? [1, 0.78, 0.4] : r3 < -0.2 ? [acc.r, acc.g, acc.b] : [0.9, 0.95, 1]
      const a = lf * Math.pow(1 - age / life, 1.3) * (0.4 + 0.6 * tw) * 1.3; aa.setXYZW(j, a, c[0], c[1], c[2])
    }
    pa.needsUpdate = true, (aa.needsUpdate = true)
  }

  // ---- the camera: a newsreel cut of the loop
  const scratch = new THREE.PerspectiveCamera(), CAM = { p: V(), l: V(), up: V(0, 1, 0), fov: 35, fog: 0.0042 }
  const cS = new Float32Array(FREC), mS = new THREE.Matrix4(), hcs = [210, 225, 240, 255, 263].map(s => cen(s)).reduce((a, b) => a.add(b), V()).divideScalar(5)
  const SP = (t, o = V()) => (sampleAll(t, cS), o.set(cS[0], cS[1], cS[2]))
  const TB = (t, k, o = V()) => (sampleAll(t, cS), o.set(cS[14 + k * 13], cS[15 + k * 13], cS[16 + k * 13]))
  const sOf = P => { let best = 1e9, bi = 0; for (let k = 0; k < N; k += 16) { const d = (TP[k * 3] - P.x) ** 2 + (TP[k * 3 + 1] - P.y) ** 2 + (TP[k * 3 + 2] - P.z) ** 2; if (d < best) (best = d), (bi = k) } return proj(P.x, P.y, P.z, bi * DS) }
  const SHOTS = [
    // the landing at the top: from beside the start gate, looking back up the way they come in
    [LOOP - 4.5, LOOP + 3, t => { const f = frm(58); CAM.p.copy(f.P).addScaledVector(f.L, 6.5).addScaledVector(f.U, 3.2); const a = TB(t, TEAM - 1), b = SP(t); CAM.l.copy(a).lerp(b, 0.6).add(V(0, 0.8, 0)), CAM.up.set(0, 1, 0), (CAM.fov = 40) }],
    // chase behind the sleigh
    [3, 7.6, t => { const P = SP(t), s = sOf(P), c = cen(s), f = frm(Math.max(0, s - 11)); CAM.p.copy(f.P).addScaledVector(f.U, 4.8).addScaledVector(P.clone().sub(c), 0.5); const g = frm(s + 9); CAM.l.copy(g.P).addScaledVector(g.U, 0.6).lerp(P, 0.35), CAM.up.set(0, 1, 0), (CAM.fov = 50) }],
    // a crane over the horseshoe
    [7.6, 11.2, t => { const u = (t - 7.6) / 3.6, a = -0.8 + u * 0.9, P = SP(t); CAM.p.copy(hcs).add(V(Math.sin(a) * 26, 19 + u * 6, Math.cos(a) * 26)); CAM.l.copy(hcs).lerp(P, 0.7), CAM.up.set(0, 1, 0), (CAM.fov = 42) }],
    // alongside Rudolph, looking back down the team at the sleigh
    [11.2, 14.8, t => { const R = TB(t, TEAM - 1), s = sOf(R), f = frm(s + 3); CAM.p.copy(f.P).addScaledVector(f.L, at(KB, s) >= 0 ? 3.4 : -3.4).addScaledVector(f.U, 2.6); const S = SP(t); CAM.l.copy(R).lerp(S, 0.45).add(V(0, 1, 0)), CAM.up.set(0, 1, 0), (CAM.fov = 50) }],
    // on board, over Santa's shoulder, looking over the team
    [14.8, 19.6, t => { sampleAll(t, cS), sleighM(cS, mS); const P = V(cS[0], cS[1], cS[2]), fwd = V(0, 0, 1).transformDirection(mS), upS = V(0, 1, 0).transformDirection(mS), f = frm(sOf(P)); CAM.p.copy(P).addScaledVector(fwd, -4.2).addScaledVector(f.U, 2.4).addScaledVector(upS, 0.6); CAM.l.copy(P).addScaledVector(fwd, 12).addScaledVector(f.U, 0.8), CAM.up.set(0, 1, 0).lerp(upS, 0.3).normalize(), (CAM.fov = 56) }],
    // the finish: low, telephoto, by the tree
    [19.6, 22.2, t => { const f = frm(FIN + 16); CAM.p.copy(f.P).addScaledVector(f.L, -3.6).addScaledVector(f.U, 3.2); CAM.l.copy(SP(t)).add(V(0, 0.6, 0)), CAM.up.set(0, 1, 0), (CAM.fov = 26) }],
    // the take-off, from below on the outrun
    [22.2, 27, t => { const f = frm(S_TO + 34); CAM.p.copy(f.P).addScaledVector(f.L, 3.8).addScaledVector(f.U, 0.9); const S = SP(t), R = TB(t, TEAM - 1); CAM.l.copy(S).lerp(R, 0.5), CAM.up.set(0, 1, 0), (CAM.fov = 44) }],
    // across the moon, from the valley floor
    [27, 33.5, t => { CAM.p.copy(MOONCAM); CAM.l.copy(MOONCAM).add(SP(t).sub(MOONCAM).normalize().multiplyScalar(0.62).addScaledVector(MOONDIR, 0.38)), CAM.up.set(0, 1, 0), (CAM.fov = 28), (CAM.fog = 0.0025) }],
    // flying alongside, the lit run down in the valley beyond
    [33.5, 41, t => { const P = SP(t), v = SP(t + 0.1).sub(P).normalize(), side = V().crossVectors(v, V(0, 1, 0)).normalize(); const runC = V(50, 25, 260), sd = Math.sign(side.dot(runC.clone().sub(P))) || 1; CAM.p.copy(P).addScaledVector(side, -sd * 13).addScaledVector(v, -6).add(V(0, 5, 0)); CAM.l.copy(P).addScaledVector(runC.clone().sub(P).normalize(), 3).addScaledVector(v, 5), CAM.up.set(0, 1, 0), (CAM.fov = 46), (CAM.fog = 0.003) }],
    // the long view of the lit run, the sleigh's lights coming round behind the start
    [41, LOOP - 4.5, t => { const u = (t - 41) / (LOOP - 45.5); CAM.p.set(lerp(95, 25, u), lerp(160, 140, u), lerp(560, 540, u)); CAM.l.set(lerp(30, 15, u), 50, lerp(185, 160, u)), CAM.up.set(0, 1, 0), (CAM.fov = 44), (CAM.fog = 0.0022) }],
  ]
  const shotOf = t => { const m = ((t % LOOP) + LOOP) % LOOP; for (let i = 0; i < SHOTS.length; i++) { const [a, b] = SHOTS[i]; if ((m >= a && m < b) || (m + LOOP >= a && m + LOOP < b)) return i } return 0 }
  const camAt = (t, shot) => { const [a, , fn] = SHOTS[shot], m = ((t % LOOP) + LOOP) % LOOP; CAM.fog = 0.0042; fn(m < a ? m + LOOP : m) }
  const applyCam = c => { c.position.copy(CAM.p), c.up.copy(CAM.up), c.lookAt(CAM.l), (c.fov = CAM.fov), (c.aspect = camera.aspect), (c.near = 0.1), (c.far = 2000), c.updateProjectionMatrix(), c.updateMatrixWorld(true) }

  // ---- click: Santa throws a present at the spot; a rigid box on the same contact and friction model (live only)
  const presents = [], ray = new THREE.Raycaster(), hitMeshes = [terrain, iceMesh, ...wallMeshes]
  const PB = { h: [0.44, 0.34, 0.44], m: 12 }, PIb = [(PB.m / 3) * (PB.h[1] ** 2 + PB.h[2] ** 2), (PB.m / 3) * (PB.h[0] ** 2 + PB.h[2] ** 2), (PB.m / 3) * (PB.h[0] ** 2 + PB.h[1] ** 2)] // a big present, so it reads from the camera
  const makePresent = c => { const B = VB(); B.add(new THREE.BoxGeometry(0.44, 0.34, 0.44), c); B.add(new THREE.BoxGeometry(0.45, 0.35, 0.07), 0xe0c060); B.add(new THREE.BoxGeometry(0.07, 0.35, 0.45), 0xe0c060); B.add(new THREE.TorusGeometry(0.06, 0.02, 6, 12), 0xe0c060, M(0, 0.2, 0, 0, 0.6, 0)); const m = new THREE.Mesh(B.geo(), vcM); m.scale.setScalar(2), scene.add(m); return m }
  let nowT = 0, np = 0
  if (!REC) renderer.domElement.addEventListener('pointerdown', () => {
    if (!pointer.active) return
    ray.setFromCamera(pointer, camera); const hit = ray.intersectObjects(hitMeshes)[0]
    sampleAll(nowT, fr), sleighM(fr, mS); const from = V(0, 1.4, 0.2).applyMatrix4(mS), to = hit ? hit.point : from.clone().add(V().subVectors(SP(nowT + 0.1), from).normalize().multiplyScalar(15))
    const T = clamp(from.distanceTo(to) / 18, 0.5, 2.2), v = to.clone().sub(from).divideScalar(T).add(V(0, 4.9 * T, 0))
    let p = presents.length < 10 ? null : presents[np++ % 10]
    if (!p) presents.push((p = { mesh: makePresent([0xc02028, 0x206030, 0x3050a0, 0x8030a0, 0xd0b040][presents.length % 5]) }))
    seed(500 + np + presents.length)
    Object.assign(p, { x: from.toArray(), v: v.toArray(), q: [0, 0, 0, 1], w: [rr(-8, 8), rr(-8, 8), rr(-8, 8)], s: 200, age: 0 })
  })
  const stepPresent = (p, dt) => {
    const R = RR, F = [0, -PB.m * G, 0], Tq = [0, 0, 0]; rot(p.q, R)
    for (let c = 0; c < 8; c++) {
      const bx = (c & 1 ? 1 : -1) * PB.h[0], by = (c & 2 ? 1 : -1) * PB.h[1], bz = (c & 4 ? 1 : -1) * PB.h[2], rx = R[0] * bx + R[3] * by + R[6] * bz, ry = R[1] * bx + R[4] * by + R[7] * bz, rz = R[2] * bx + R[5] * by + R[8] * bz
      const px = p.x[0] + rx, py = p.x[1] + ry, pz = p.x[2] + rz
      let pen = 0, nx = 0, ny = 1, nz = 0
      if (contact(px, py, pz, p.s, 0.25)) (pen = CT.pen), (nx = CT.nx), (ny = CT.ny), (nz = CT.nz), (p.s = CT.s)
      else { const gy = ground(px, pz); if (py < gy) { pen = gy - py; const e = 0.5, hx = ground(px + e, pz) - ground(px - e, pz), hz = ground(px, pz + e) - ground(px, pz - e), l = Math.hypot(hx, 2 * e, hz); (nx = -hx / l), (ny = (2 * e) / l), (nz = -hz / l) } }
      if (pen <= 0) continue
      const vx = p.v[0] + p.w[1] * rz - p.w[2] * ry, vy = p.v[1] + p.w[2] * rx - p.w[0] * rz, vz = p.v[2] + p.w[0] * ry - p.w[1] * rx, vn = vx * nx + vy * ny + vz * nz
      const Fn = Math.max(0, 6000 * pen - 60 * vn), tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, tl = Math.hypot(tx, ty, tz), Ff = Math.min(0.35 * Fn, 80 * tl) / (tl || 1)
      const cx = nx * Fn - tx * Ff, cy = ny * Fn - ty * Ff, cz = nz * Fn - tz * Ff
      F[0] += cx, (F[1] += cy), (F[2] += cz), (Tq[0] += ry * cz - rz * cy), (Tq[1] += rz * cx - rx * cz), (Tq[2] += rx * cy - ry * cx)
    }
    for (let k = 0; k < 3; k++) (p.v[k] += (F[k] / PB.m) * dt), (p.x[k] += p.v[k] * dt), (Tq[k] -= 0.02 * p.w[k])
    const wb = [0, 1, 2].map(k => R[k * 3] * p.w[0] + R[k * 3 + 1] * p.w[1] + R[k * 3 + 2] * p.w[2]), tb = [0, 1, 2].map(k => R[k * 3] * Tq[0] + R[k * 3 + 1] * Tq[1] + R[k * 3 + 2] * Tq[2])
    const Lb = wb.map((w, k) => w * PIb[k]), gy2 = [wb[1] * Lb[2] - wb[2] * Lb[1], wb[2] * Lb[0] - wb[0] * Lb[2], wb[0] * Lb[1] - wb[1] * Lb[0]]
    for (let k = 0; k < 3; k++) wb[k] += ((tb[k] - gy2[k]) / PIb[k]) * dt
    p.w = [R[0] * wb[0] + R[3] * wb[1] + R[6] * wb[2], R[1] * wb[0] + R[4] * wb[1] + R[7] * wb[2], R[2] * wb[0] + R[5] * wb[1] + R[8] * wb[2]], (p.q = qint(p.q, p.w, dt))
  }

  // ---- per frame
  const tv = V(), fw = V(), up = V(), sd3 = V(), mD = new THREE.Matrix4(), mP = new THREE.Matrix4(), qD = new THREE.Quaternion()
  const deerPose = (o, k, sd, m) => {
    const b = 14 + k * 13; up.set(o[b + 6], o[b + 7], o[b + 8]).normalize(); fw.set(o[b + 3], o[b + 4], o[b + 5]); fw.addScaledVector(up, -fw.dot(up)).normalize()
    sd3.crossVectors(up, fw); m.makeBasis(sd3, up, fw).setPosition(o[b] + sd3.x * sd * 0.55, o[b + 1] + sd3.y * sd * 0.55, o[b + 2] + sd3.z * sd * 0.55); return m
  }
  let lastT = 0
  return (t, p) => {
    nowT = t; const dt = clamp(t - lastT, 0, 0.05); lastT = t
    const shot = shotOf(t)
    camAt(t - 1 / 60, shot), applyCam(scratch), MB.prevPV.value.multiplyMatrices(scratch.projectionMatrix, scratch.matrixWorldInverse)
    camAt(t, shot), applyCam(camera), (scene.fog.density = CAM.fog)
    MB.invPV.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert()
    for (const [h, k] of halos) h.scale.setScalar(Math.max(k, h.position.distanceTo(camera.position) * k * 0.006))
    // the state now and a 60th ago
    sampleAll(t, fr), sampleAll(t - 1 / 60, frP)
    sleighM(fr, mD), sleigh.matrixAutoUpdate = false, sleigh.matrix.copy(mD), (sleigh.matrixWorldNeedsUpdate = true)
    sleighM(frP, mP), sleighProxy.matrix.copy(mD), sleighProxy.matrixWorld.copy(mD), sleighProxy.material.uniforms.prevMVP.value.multiplyMatrices(MB.prevPV.value, mP)
    sack.position.set(fr[10] * 0.8, 0.95 + fr[11] * 0.8, -0.78 + fr[12] * 0.8), sack.rotation.set(fr[12] * 0.6, 0, -fr[10] * 0.6), (sack.scale.y = 1 - fr[11] * 0.6)
    santa.rotation.z = -fr[13] * 0.9
    lanterns.forEach((l, i) => l.rotation.set(fr[12] * 2, 0, fr[10] * 2 + Math.sin(t * 7 + i) * 0.03))
    // the team
    deer.forEach(d => {
      deerPose(fr, d.k, d.sd, mD), d.g.matrixAutoUpdate = false, d.g.matrix.copy(mD), (d.g.matrixWorldNeedsUpdate = true)
      deerPose(frP, d.k, d.sd, mP), d.proxy.matrix.copy(mD), d.proxy.matrixWorld.copy(mD), d.proxy.material.uniforms.prevMVP.value.multiplyMatrices(MB.prevPV.value, mP)
      const b = 14 + d.k * 13, Gk = GAL[d.k], ph = ((fr[b + 9] - Gk.d0) / Gk.D) * Gk.n + (d.sd > 0 ? 0.07 : 0), fly = fr[b + 10] < 0.01 && fr[FREC - 1] > 0.3
      d.body.position.y = 0.06 * Math.abs(Math.sin(ph * TAU)) - 0.03, (d.body.rotation.x = 0.07 * Math.sin(ph * TAU + 0.6) - (fly ? 0.08 : 0))
      d.legs.forEach((L, i) => { const off = [0, 0.1, 0.5, 0.6][i], a = (ph + off) * TAU, A = fly ? 0.55 : 0.6; L.hip.rotation.x = (L.front ? 1 : -1) * 0.12 + A * Math.sin(a) * (L.front ? 1 : -1) * -1 + (fly ? (L.front ? -0.5 : 0.5) : 0); L.knee.rotation.x = (L.front ? 1 : -1) * 0.9 * Math.max(0, Math.sin(a + 1.3)) })
      d.bells.rotation.set(fr[b + 11], 0, fr[b + 12])
    })
    // lights that move: Rudolph's nose, the lanterns
    const rud = deer[deer.length - 1]; rud.g.updateMatrixWorld(true); rud.nose.getWorldPosition(ptW[0]); ptCol[0].setRGB(1, 0.07, 0.03).multiplyScalar(2.4 * (0.9 + 0.1 * Math.sin(p * TAU * 31)))
    sleigh.updateMatrixWorld(true); lanterns.forEach((l, i) => (l.getWorldPosition(ptW[1 + i]), ptCol[1 + i].setRGB(1, 0.62, 0.3).multiplyScalar(1.3)))
    for (let i = 0; i < NP4; i++) LU.ptV.value[i].copy(ptW[i]).applyMatrix4(camera.matrixWorldInverse)
    lamps.forEach((l, i) => (LU.lampV.value[i].copy(l.head).applyMatrix4(camera.matrixWorldInverse), LU.lampDV.value[i].copy(l.dir).transformDirection(camera.matrixWorldInverse)))
    // shadow casters: the sleigh (two spheres) for the two lamps nearest it; each team body for its nearest lamp
    let oc = 0; const sP = tv.set(fr[0], fr[1], fr[2]).clone()
    lamps.map((l, i) => [l.head.distanceToSquared(sP), i]).sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, li]) => { for (const z of [0.6, -0.6]) { const c = V(0, 0.5, z).applyMatrix4(sleigh.matrix).applyMatrix4(camera.matrixWorldInverse); LU.occV.value[oc].set(c.x, c.y, c.z, 0.75), (LU.occI.value[oc++] = li) } })
    for (let k = 0; k < TEAM; k++) { const b = 14 + k * 13, P = V(fr[b], fr[b + 1] + 1.1, fr[b + 2]), li = lamps.reduce((bi, l, i) => (l.head.distanceToSquared(P) < lamps[bi].head.distanceToSquared(P) ? i : bi), 0), c = P.applyMatrix4(camera.matrixWorldInverse); LU.occV.value[oc].set(c.x, c.y, c.z, k < TEAM - 1 ? 0.9 : 0.6), (LU.occI.value[oc++] = li) }
    for (; oc < 24; oc++) LU.occI.value[oc] = -1
    // harness: shafts from the sleigh's front to the wheelers; traces along each side through the collars; reins
    const lp = linePos; let q = 0
    const seg = (a, b, sag) => { for (let i = 0; i < NSEG; i++) for (const u of [i / NSEG, (i + 1) / NSEG]) { const x = lerp(a.x, b.x, u), y = lerp(a.y, b.y, u) - sag * 4 * u * (1 - u), z = lerp(a.z, b.z, u); lp[q++] = x, (lp[q++] = y), (lp[q++] = z) } }
    const collar = (k, sd, o = V()) => { const d = deer.find(e => e.k === k && e.sd === sd) || deer[deer.length - 1]; d.g.updateMatrixWorld(true); return o.set(0, 1.42, 0.55).applyMatrix4(d.g.matrixWorld) }
    for (const sd of [-1, 1]) {
      const tip = V(sd * 0.45, 0.35, 1.45).applyMatrix4(sleigh.matrix), c0 = collar(0, sd), sh = shafts[(sd + 1) / 2], dv = c0.clone().sub(tip)
      sh.position.copy(tip).addScaledVector(dv, 0.5), sh.quaternion.setFromUnitVectors(V(0, 1, 0), dv.clone().normalize()), (sh.scale.y = dv.length())
      let a = c0; for (let k = 1; k < TEAM; k++) { const bb = collar(k, k < TEAM - 1 ? sd : 0), T = fr[14 + TEAM * 13 + k]; seg(a, bb, clamp(0.45 - T / 3000, 0.04, 0.45)), (a = bb) }
      hands[(sd + 1) / 2].getWorldPosition(tv); const head = V(0, 1.75, 0.95).applyMatrix4(deer.find(e => e.k === TEAM - 2 && e.sd === sd).g.matrixWorld); seg(tv.clone(), head, 0.5)
    }
    for (; q < lp.length; q++) lp[q] = 0
    lineGeo.attributes.position.needsUpdate = true
    // the crowd cheers as the sleigh goes by
    const cheers = [0, 0, 0, 0, 0]
    STANDS.forEach((st, i) => (cheers[i] = smooth(1 - cen((st.s0 + st.s1) / 2).distanceTo(sP) / 35)))
    cheers[4] = smooth(1 - cen(BRS).distanceTo(sP) / 35)
    cheers.forEach((c, i) => (cheer.value[i] = c * (0.6 + 0.4 * Math.abs(Math.sin(p * TAU * 57 + i)))))
    sprayAll(t)
    // presents in flight and tumbling (live only)
    if (!REC) for (const pr of presents) { for (let i = 0; i < 6; i++) stepPresent(pr, dt / 6); pr.mesh.position.fromArray(pr.x), pr.mesh.quaternion.set(...pr.q) }
  }
}, { loop: LOOP, eye: [0, 30, 60], fog: 0.0042, bloom: 0.6, parallax: 0, drift: 0, poster: 0.3, dpr: 1.5 })
