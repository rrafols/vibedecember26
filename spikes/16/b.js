// b · rotary: a rotary snowplough opening a mountain line at night. A steam locomotive pushes the rotary (its own boiler,
// stack and pilot's cupola, a ten-scoop wheel turning in a hood at the front) through drifts deeper than the cab is high,
// in a narrow cutting between a craggy mountainside and a valley of firs. The wheel carves the cut and throws the snow up
// a chute in a great arc over the valley side. The arc is thousands of GPU particles, each one flown in the shader in
// closed form (ballistic flight with linear drag towards the wind, gravity, a launch speed set by the throttle when it
// left the chute) and stopped where it meets the ground; heavy chunks, fine powder that hangs and drifts downwind, spill
// round the wheel's rim, smoke from both stacks. Where they land the snow piles up: the same flights are run on the CPU
// for a few hundred samples, splatted into a bank heightfield (world-fixed, sliding to its angle of repose), and the
// terrain mesh is displaced by it. The world is periodic and scrolls past the train, so the cut, the bank and the loop
// never end. Snow is shaded with wrap lighting and glints; the thrown snow scatters the headlamp and searchlight (a
// forward-scattering phase function), and so does the falling snow.
// Sixteen lights: on the rotary the headlamp, two violet marker lamps on the hood, the searchlight on the cupola aimed at
// the plume, two lanterns at the cupola, and the flagman's lantern on the rear platform; on the engine its headlamp, two
// green markers on the smokebox, two cab lamps and the fireman's lantern on the running board; on the tender two red
// tail lamps and the back-up lamp.
// Click (and hold): open the throttle, the wheel spins up and the arc goes higher and further.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, M, bag, rig, halo, sky, beam } from './kit.js'

const N = 16, LOOP = 40, W = 160, VT = W / LOOP, K = TAU / W, XF = 7.15
const NX = 500, DX = W / NX, NZB = 128, DZ = 0.25, Z0 = -6
const CHUTE = [6.15, 5.05, 1.35], RDRV = W / (TAU * 32), RSM = W / (TAU * 53), RAIL = 0.18
const STACK_R = [-1.8, 6.4, 0], STACK_L = [-10.2, 5.0, 0]
const HEADP = V(7.05, 4.3, -0.95), HEADT = V(40, 0.5, -0.6), PLUMEP = V(3.4, 6.05, 0.75), PLUMET = V(1.5, 9.5, 9.5), AMBP = V(2.4, 5.2, 0)

// ---- the land: one formula, in GLSL and in JS. Periodic in x (sines with whole numbers of waves per W)
const ssJ = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const wvJ = (x, z) => 0.5 * Math.sin(3 * K * x + 0.31 * z) + 0.3 * Math.sin(7 * K * x - 0.53 * z + 1.3) + 0.15 * Math.sin(17 * K * x + 0.9 * z + 2.1) + 0.08 * Math.sin(29 * K * x - 1.7 * z + 0.4)
const gsJ = (x, z) => { const m = Math.max(0, -z - 3), v = Math.max(0, z - 3); return m * 0.5 + m * m * 0.006 + 0.25 * Math.min(m, 6) * Math.sin(5 * K * x + 0.2 * z) - 0.16 * v - 16 * ssJ(16, 55, z) }
const rkJ = (x, z) => ssJ(9, 15, -z) * (1.9 * Math.abs(Math.sin(9 * K * x + 0.35 * z)) + 1.1 * Math.abs(Math.sin(23 * K * x - 0.6 * z + 2)) + 0.6 * Math.abs(Math.sin(47 * K * x + 0.9 * z + 1)))
const dpJ = (x, z) => 2.6 + 0.8 * wvJ(x, z) + 0.4 * ssJ(3, 8, Math.abs(z)) - 0.9 * ssJ(10, 25, -z)
const topJ = (x, z) => { const g = gsJ(x, z); return Math.max(g + dpJ(x, z), g + rkJ(x, z) * 1.2 - 0.6) }
const cutHJ = z => 0.08 + Math.max(0, Math.abs(z) - 2.05) * 9
const LAND = `
  #define W_ ${W.toFixed(1)}
  #define K_ ${K.toFixed(8)}
  #define XF_ ${XF.toFixed(3)}
  #define VT_ ${VT.toFixed(3)}
  uniform sampler2D bankT; uniform float trainX;
  float wv(float x, float z){ return .5*sin(3.*K_*x+.31*z)+.3*sin(7.*K_*x-.53*z+1.3)+.15*sin(17.*K_*x+.9*z+2.1)+.08*sin(29.*K_*x-1.7*z+.4); }
  float gs(float x, float z){ float m = max(0., -z-3.), v = max(0., z-3.); return m*.5 + m*m*.006 + .25*min(m,6.)*sin(5.*K_*x+.2*z) - .16*v - 16.*smoothstep(16.,55.,z); }
  float rk(float x, float z){ return smoothstep(9.,15.,-z)*(1.9*abs(sin(9.*K_*x+.35*z)) + 1.1*abs(sin(23.*K_*x-.6*z+2.)) + .6*abs(sin(47.*K_*x+.9*z+1.))); }
  float dp(float x, float z){ return 2.6 + .8*wv(x,z) + .4*smoothstep(3.,8.,abs(z)) - .9*smoothstep(10.,25.,-z); }
  float topH(float x, float z, out float rock){ float g = gs(x,z), s = g + dp(x,z), r = g + rk(x,z)*1.2 - .6; rock = smoothstep(-.15,.3,r-s); return max(s, r); }
  float cutH(float z){ return .08 + max(0., abs(z)-2.05)*9.; }
  float cutM(float xr){ return smoothstep(XF_+.5, XF_-.3, xr) * smoothstep(-.5*W_, -.5*W_+26., xr); }
  float bf(float xr){ return smoothstep(-.5*W_, -.5*W_+26., xr) * smoothstep(XF_+3., XF_, xr); }
  float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+1.), f.x), f.y); }
  float bk(float x, float z){ float v = ((z - ${Z0.toFixed(1)}) / ${DZ} + .5) / ${NZB}.; if (v < 0. || v > 1.) return 0.; return texture2D(bankT, vec2(fract((x / ${DX.toFixed(5)} + .5) / ${NX}.), v)).r; }
  float HH(float x, float z, float xr, out float rock){ float t = topH(x,z,rock); float b = bk(x,z); return mix(t, min(t, cutH(z)), cutM(xr)) + b * bf(xr) * (.75 + .5 * vn(vec2(mod(x, W_) * 1.3, z * 1.6)) * smoothstep(0., .6, b)); }
  // in the train's frame (xr): the world point under it is trainX + xr
  float Hg(float xr, float z){ float r; return HH(trainX + xr, z, xr, r); }
  float spotL(vec3 P, vec3 L, vec3 D, float c0, float c1, float fall){ vec3 d = P-L; float r = max(length(d), .01); return smoothstep(c0,c1,dot(d/r,D)) / (1. + fall*r*r); }
`

go('rotary', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFShadowMap)
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.1)), (scene.environmentIntensity = 0.08)
  const FOG = new THREE.Color(0x070918), FD = 0.017
  scene.fog = new THREE.FogExp2(FOG, FD), (scene.background = FOG.clone())
  const haze = new THREE.Color(C.haze), accent = new THREE.Color(C.accent)
  const moon = new THREE.DirectionalLight(new THREE.Color(0x9ab4dc).lerp(haze, 0.25), 0.42); moon.position.set(-28, 42, -40), (moon.castShadow = true), moon.shadow.mapSize.set(2048, 2048)
  Object.assign(moon.shadow.camera, { left: -38, right: 38, top: 30, bottom: -30, near: 5, far: 140 }), (moon.shadow.bias = -0.0005), (moon.shadow.normalBias = 0.05)
  moon.target.position.set(-8, 0, 4), scene.add(moon, moon.target, new THREE.HemisphereLight(0x4a5a86, 0x0a0c14, 0.14))
  sky(scene, { r: 188, top: 0x020309, horizon: new THREE.Color(0x10152c).lerp(haze, 0.08).getHex(), glow: new THREE.Color(0x1a2440).lerp(haze, 0.3).getHex(), gdir: [-0.5, 0.25, -0.6], stars: 2800 })
  const mn = halo(0xe4ecff, 26, 0.75); mn.position.set(-80, 95, -110), scene.add(mn)

  // far ranges: a ring of ridges at the edge of the world, high behind the mountainside, low and pale across the valley
  {
    const n = 512, pos = [], hh = [], idx = []
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU, x = Math.cos(a), z = Math.sin(a), side = -z // +1 on the mountain side
      let h = 0, f = 1, amp = 1; for (let o = 0; o < 6; o++) { h += amp * (1 - Math.abs(Math.sin(a * 3 * f + o * 1.7 + Math.sin(a * 2 * f + o)))), (f *= 2.1), (amp *= 0.5) }
      h = 6 + h * (12 + 16 * Math.max(0, side)) + 14 * Math.max(0, side)
      pos.push(x * 172, -30, z * 172, x * 172, h, z * 172), hh.push(0, 1, 0, 1)
      if (i < n) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('hh', new THREE.Float32BufferAttribute(hh, 1)), g.setIndex(idx)
    const rm = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { hz: { value: new THREE.Color(0x10152c).lerp(haze, 0.1) } },
      vertexShader: `attribute float hh; varying float vH; varying vec3 vP; void main(){ vH = hh; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 hz; varying float vH; varying vec3 vP; void main(){ float s = smoothstep(.55, .95, vH) * (.6 + .4 * sin(vP.x * .3 + vP.z * .2)); vec3 c = mix(vec3(.018,.022,.04), vec3(.09,.1,.15), s); c = mix(c, hz, .35 * smoothstep(0., 1., -vP.z / 172.)); gl_FragColor = vec4(c, 1.); }`,
      side: THREE.DoubleSide, fog: false,
    }))
    rm.renderOrder = -8, scene.add(rm)
  }

  // ---- the bank: a heightfield of thrown snow, fixed to the world (x periodic over W), on the valley side
  const bank = new Float32Array(NX * NZB), baseCut = new Float32Array(NX * NZB)
  for (let j = 0; j < NZB; j++) for (let i = 0; i < NX; i++) { const x = i * DX, z = Z0 + j * DZ; baseCut[j * NX + i] = Math.min(topJ(x, z), cutHJ(z)) }
  const bankT = new THREE.DataTexture(bank, NX, NZB, THREE.RedFormat, THREE.FloatType)
  bankT.wrapS = THREE.RepeatWrapping, (bankT.magFilter = bankT.minFilter = THREE.NearestFilter), (bankT.needsUpdate = true)
  // the throttle as it was when each particle left the chute: thirty samples a second, the last four seconds
  const thArr = new Float32Array(128), thT = new THREE.DataTexture(thArr, 128, 1, THREE.RedFormat, THREE.FloatType); thT.magFilter = thT.minFilter = THREE.NearestFilter
  const PLC = new THREE.Color(0xeef2ff).lerp(new THREE.Color(C.haze), 0.3)
  const TR = { plumeC: { value: PLC }, trainX: { value: 0 }, bankT: { value: bankT }, thT: { value: thT }, headP: { value: HEADP }, headD: { value: HEADT.clone().sub(HEADP).normalize() }, plumeP: { value: PLUMEP }, plumeD: { value: PLUMET.clone().sub(PLUMEP).normalize() }, ambP: { value: AMBP } }

  // ---- the ground: one period of world, drawn twice (the copies slide so the train frame is always covered)
  {
    const zs = []; for (let z = -46; z < Z0; z += 1) zs.push(z); for (let j = 0; j < NZB; j++) zs.push(Z0 + j * DZ); for (let z = 27; z <= 64; z += 1.25) zs.push(z)
    const nx = NX + 1, nz = zs.length, p = new Float32Array(nx * nz * 3), idx = []
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) p.set([i * DX, 0, zs[j]], (j * nx + i) * 3)
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; idx.push(a, c, b, b, c, d) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)), g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nx * nz * 3), 3)), g.setIndex(idx)
    const m = new THREE.MeshStandardMaterial({ color: 0x5c6478, roughness: 0.92, metalness: 0 })
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, TR)
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + LAND + '\nvarying vec3 vSnow, vWp; varying float vRk, vCutW, vBank;')
        .replace('#include <beginnormal_vertex>', `
          float xw = position.x, zz = position.z, xr = mod(xw - trainX + .5*W_, W_) - .5*W_;
          float rock, r2; float h = HH(xw, zz, xr, rock);
          float hx = HH(xw + ${DX.toFixed(5)}, zz, xr + ${DX.toFixed(5)}, r2), hz = HH(xw, zz + .25, xr, r2);
          vec3 objectNormal = normalize(vec3(-(hx - h) / ${DX.toFixed(5)}, 1., -(hz - h) / .25));
          vSnow = vec3(xw, h, zz); vRk = rock; vBank = bk(xw, zz) * bf(xr);
          vCutW = cutM(xr) * step(abs(zz), 3.8) * smoothstep(.75, .35, objectNormal.y);`)
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, h, position.z);')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vSnow, vWp; varying float vRk, vCutW, vBank; uniform vec3 headP, headD, plumeP, plumeD;
          float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          float spotL(vec3 P, vec3 L, vec3 D, float c0, float c1, float fall){ vec3 d = P-L; float r = max(length(d), .01); return smoothstep(c0,c1,dot(d/r,D)) / (1. + fall*r*r); }`)
        .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', 'reflectedLight.directDiffuse += saturate( ( dot( geometryNormal, directLight.direction ) + .45 ) / 1.45 ) * directLight.color * diffuseBRDF * ( 1.0 - F );'))
        .replace('#include <color_fragment>', `#include <color_fragment>
          float gr = h3(floor(vSnow * 6.)) * .06 + h3(floor(vSnow * 1.3)) * .05;
          vec3 sn = vec3(.33, .36, .44) * (.94 + gr);
          float strata = .82 + .18 * sin(vSnow.y * 10. + 2. * sin(vSnow.x * .9) + h3(floor(vSnow.yyy * 6.)) * 1.5);
          sn = mix(sn, vec3(.22, .29, .42) * strata, vCutW);
          sn = mix(sn, vec3(.39, .42, .52) * (.9 + gr * 2.), clamp(vBank * 1.2, 0., .8));
          sn = mix(sn, vec3(.055, .055, .068) * (.8 + gr * 4.), vRk);
          sn *= mix(.85, 1., smoothstep(.05, .4, vSnow.y)) ;
          diffuseColor.rgb = sn;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            vec3 cp = floor(vSnow * 24.); float hh = h3(cp), tw = step(.55, fract(hh * 91. + dot(normalize(vViewPosition), vec3(3., 5., 7.)) * 1.5));
            float sp = step(.9965, hh) * tw * (1. - vRk);
            float lit = spotL(vWp, headP, headD, .9, .975, .002) * 2.5 + spotL(vWp, plumeP, plumeD, .82, .95, .004) * 1.5 + .04;
            totalEmissiveRadiance += sp * lit * vec3(1., .96, .9) * 1.1;
          }`)
    }
    m.customProgramCacheKey = () => 'rotary-ground'
    var grounds = [0, 1].map(() => { const me = new THREE.Mesh(g, m); me.frustumCulled = false, (me.receiveShadow = true), scene.add(me); return me })
  }

  // ---- the world's furniture (one period, drawn twice): firs, telegraph poles and their wires
  const worldA = new THREE.Group(), worldB = new THREE.Group(); scene.add(worldA, worldB)
  {
    const B = bag(), treeM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), poleM = new THREE.MeshStandardMaterial({ color: 0x1c1712, roughness: 0.9 }), snowM = new THREE.MeshStandardMaterial({ color: 0x5c6478, roughness: 0.95 }), insM = new THREE.MeshStandardMaterial({ color: 0x24303a, roughness: 0.3, metalness: 0.2 })
    const green = new THREE.Color(0x0c1712), white = new THREE.Color(0x5c6478), bark = new THREE.Color(0x15110e)
    const fir = (x, y, z, h, s) => {
      const tr = new THREE.CylinderGeometry(0.08 * h / 8, 0.16 * h / 8, h * 0.3, 6).translate(0, h * 0.15, 0); const cc = new Float32Array(tr.attributes.position.count * 3); for (let i = 0; i < cc.length; i += 3) cc.set(bark.toArray(), i); tr.setAttribute('color', new THREE.BufferAttribute(cc, 3)); B.add(tr, treeM, M(x, y, z))
      const n = 5 + Math.floor(rr() * 2)
      for (let k = 0; k < n; k++) {
        const f = k / n, r = h * 0.3 * (1 - f * 0.78) * s, ch = h * 0.34 * (1 - f * 0.4), y0 = h * (0.18 + 0.78 * f)
        const g = new THREE.ConeGeometry(r, ch, 9, 2).translate(0, y0 + ch / 2, 0), p = g.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color()
        for (let i = 0; i < p.count; i++) { const yy = (p.getY(i) - y0) / ch, rad = Math.hypot(p.getX(i), p.getZ(i)) / r; const sn = clamp(0.25 + yy * 0.8 + (rad < 0.85 ? 0.25 : -0.2) + (hash(i * 7.1 + k + x) - 0.5) * 0.5); col.copy(green).lerp(white, sn * 0.9); c.set([col.r, col.g, col.b], i * 3) }
        g.setAttribute('color', new THREE.BufferAttribute(c, 3)), B.add(g, treeM, M(x, y, z, 0, rr(TAU), 0))
      }
    }
    seed(77)
    for (let i = 0; i < 520; i++) {
      const x = rr(W), valley = rr() < 0.72, z = valley ? (rr() < 0.25 ? rr(9, 17) : rr(32, 62)) : -11 - Math.pow(rr(), 0.9) * 32
      if (!valley && rkJ(x, z) * 1.2 - 0.6 > dpJ(x, z) - 0.2) continue
            const h = valley && z < 20 ? rr(2.5, 5) : rr(5, 11) * (valley && z > 30 ? 1.2 : 1), y = gsJ(x, z) + dpJ(x, z) * 0.35
      fir(x, y, z, h, rr(0.85, 1.15))
    }
    // telegraph poles along the top of the cutting on the mountain side, buried to the crossarms' knees
    const POLES = []; for (let k = 0; k < 5; k++) POLES.push(6 + k * 32)
    const pz = -5.4, wires = []
    for (const x of POLES) {
      const y0 = gsJ(x, pz) - 0.4, top = y0 + 9.4
      B.add(new THREE.CylinderGeometry(0.11, 0.15, 9.4, 7).translate(0, 4.7, 0), poleM, M(x, y0, pz, 0, 0, 0.02))
      for (const [yy, w] of [[top - 0.45, 1.9], [top - 1.05, 1.4]]) {
        B.add(new THREE.BoxGeometry(0.12, 0.12, w), poleM, M(x, yy, pz)), B.add(new THREE.BoxGeometry(0.16, 0.06, w), snowM, M(x, yy + 0.09, pz))
        for (const s of [-1, -0.35, 0.35, 1]) B.add(new THREE.CylinderGeometry(0.04, 0.05, 0.16, 6), insM, M(x, yy + 0.13, pz + s * w * 0.45))
      }
      B.add(new THREE.SphereGeometry(0.2, 8, 4).scale(1, 0.4, 1), snowM, M(x, top + 0.02, pz))
    }
    POLES.forEach((x, k) => {
      const x2 = k < POLES.length - 1 ? POLES[k + 1] : POLES[0] + W, ya = gsJ(x, pz) - 0.4 + 9.4, yb = gsJ(x2 % W, pz) - 0.4 + 9.4
      for (const [dy, w] of [[-0.45 + 0.21, 1.9], [-1.05 + 0.21, 1.4]]) for (const s of [-1, -0.35, 0.35, 1]) {
        const n = 16; for (let i = 0; i < n; i++) { for (const f of [i / n, (i + 1) / n]) { const sag = 0.7 * 4 * f * (1 - f); wires.push(lerp(x, x2, f), lerp(ya, yb, f) + dy - sag, pz + s * w * 0.45) } }
      }
    })
    B.build(worldA, { cast: true, receive: true })
    const wl = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)), new THREE.LineBasicMaterial({ color: 0x0e1018 })); worldA.add(wl)
    worldA.children.forEach(c => { const d = c.isLineSegments ? new THREE.LineSegments(c.geometry, c.material) : new THREE.Mesh(c.geometry, c.material); d.castShadow = c.castShadow, (d.receiveShadow = c.receiveShadow), worldB.add(d) })
  }

  // ---- the track: two rails and sleepers in the cut (the sleepers scroll, the rails look the same everywhere)
  const sleepers = new THREE.Group(); scene.add(sleepers)
  {
    const B = bag(), steel = new THREE.MeshStandardMaterial({ color: 0x3a3e46, roughness: 0.35, metalness: 0.8 }), wood = new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 0.9 })
    for (const s of [-1, 1]) B.add(new THREE.BoxGeometry(170, 0.1, 0.08), steel, M(0, RAIL - 0.05, s * 0.72))
    B.build(scene, { cast: false })
    for (let x = -85; x < 85; x += 0.65) B.add(new THREE.BoxGeometry(0.24, 0.08, 2.4), wood, M(x, 0.06, 0))
    B.build(sleepers, { cast: false })
  }

  // ---- the train (in its own frame, heading +x)
  const train = new THREE.Group(); scene.add(train)
  const mat = (c, r = 0.6, m = 0.2, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o })
  const redM = mat(0x3c120f, 0.55, 0.15, { side: THREE.DoubleSide }), blackM = mat(0x0d0d10, 0.6, 0.4), steelM = mat(0x2c2f36, 0.4, 0.7), boilerM = mat(0x0d1411, 0.45, 0.45), brassM = mat(0x5a4520, 0.35, 0.8)
  const snowM = mat(0x5c6478, 0.95, 0), glassM = mat(0x08090c, 0.1, 0.9, { emissive: 0x1a0d04, emissiveIntensity: 0.6 }), coatM = mat(0x16181e, 0.9, 0), skinM = mat(0x3a2a22, 0.8, 0), trimM = mat(0x4a3a1c, 0.5, 0.5)
  const W_SPIN = []
  {
    const B = bag()
    const box = (w, h, d, x, y, z, m, rx = 0, ry = 0, rz = 0) => B.add(new THREE.BoxGeometry(w, h, d), m, M(x, y, z, rx, ry, rz))
    const cylX = (r0, r1, len, x, y, z, m, seg = 18) => B.add(new THREE.CylinderGeometry(r1, r0, len, seg).rotateZ(-Math.PI / 2), m, M(x, y, z))
    const cylY = (r0, r1, h, x, y, z, m, seg = 14) => B.add(new THREE.CylinderGeometry(r1, r0, h, seg), m, M(x, y, z))
    const pillow = (len, w, h, x, y, z) => B.add(new THREE.CapsuleGeometry(1, Math.max(0.01, len - 2), 4, 12).rotateZ(Math.PI / 2).scale(1, h, w / 2), snowM, M(x, y, z))
    // the rotary: body, roof, cupola, stack
    box(13.0, 0.35, 2.95, -1.0, 1.12, 0, blackM)
    box(12.6, 2.9, 3.1, -1.0, 2.75, 0, redM)
    box(12.9, 0.2, 3.36, -1.0, 4.3, 0, blackM), box(12.7, 0.22, 2.5, -1.0, 4.5, 0, redM), pillow(12.4, 2.6, 0.22, -1.3, 4.66, 0)
    for (const s of [-1, 1]) {
      for (const x of [-5.6, -3.6, -1.6, 0.6]) box(0.8, 0.62, 0.05, x, 3.35, s * 1.56, glassM), box(0.95, 0.08, 0.08, x, 3.72, s * 1.58, snowM)
      box(0.9, 2.0, 0.04, -6.5, 2.4, s * 1.57, blackM), box(12.6, 0.07, 0.03, -1.0, 1.55, s * 1.565, trimM), box(12.6, 0.07, 0.03, -1.0, 4.08, s * 1.565, trimM)
      for (let k = 0; k < 7; k++) box(0.05, 0.4, 0.05, -7.2 + k * 0.002, 1.6 + k * 0.38, s * 1.4, blackM)
    }
    box(2.4, 1.15, 2.4, 3.3, 5.15, 0, redM), box(2.75, 0.14, 2.75, 3.3, 5.8, 0, blackM), pillow(2.4, 2.4, 0.2, 3.3, 5.92, 0)
    box(0.05, 0.55, 1.9, 4.52, 5.2, 0, glassM); for (const s of [-1, 1]) box(1.8, 0.5, 0.05, 3.3, 5.2, s * 1.215, glassM)
    cylY(0.3, 0.27, 1.9, STACK_R[0], 5.4, 0, blackM), cylY(0.36, 0.4, 0.22, STACK_R[0], 6.35, 0, blackM)
    // the hood: a drum round the wheel, its flange, rim, the wing plates, the chute and its deflector
    B.add(new THREE.CylinderGeometry(1.95, 1.95, 1.7, 40, 1, true).rotateZ(-Math.PI / 2), redM, M(6.15, 2.1, 0))
    B.add(new THREE.CircleGeometry(1.95, 40).rotateY(Math.PI / 2), blackM, M(5.32, 2.1, 0))
    box(0.5, 4.0, 4.0, 5.3, 2.05, 0, redM)
    B.add(new THREE.TorusGeometry(1.95, 0.09, 8, 48).rotateY(Math.PI / 2), blackM, M(7.0, 2.1, 0))
    for (const s of [-1, 1]) box(1.5, 3.3, 0.1, 6.45, 1.75, s * 2.15, blackM, 0, s * 0.35, 0)
    box(1.15, 1.25, 1.2, 6.15, 4.35, 0.35, redM), box(1.3, 0.14, 1.9, 6.15, 5.1, 1.0, blackM, -0.55, 0, 0), box(1.3, 0.9, 0.1, 6.15, 4.75, -0.27, redM)
    pillow(1.6, 2.4, 0.18, 6.1, 4.1, -0.9)
    // headlamp bracket and housing; marker lamp brackets
    box(0.2, 0.35, 0.2, 6.85, 4.0, -0.95, blackM), cylX(0.3, 0.26, 0.5, 6.85, 4.3, -0.95, blackM)
    for (const s of [-1, 1]) box(0.12, 0.12, 0.3, 6.6, 3.0, s * 1.95, blackM), cylY(0.12, 0.12, 0.22, 6.6, 3.15, s * 2.05, blackM)
    cylY(0.2, 0.2, 0.3, PLUMEP.x, 5.95, PLUMEP.z, blackM)
    // rear platform and its rail
    box(1.1, 0.12, 3.1, -7.85, 1.3, 0, blackM); for (const s of [-1, 1]) box(0.05, 1.0, 0.05, -8.35, 1.85, s * 1.5, blackM); box(0.05, 0.05, 3.0, -8.35, 2.35, 0, blackM)
    // trucks under the rotary and tender
    const truck = (x, w = 2.6) => { for (const s of [-1, 1]) box(w, 0.42, 0.12, x, 0.72, s * 1.02, blackM), cylY(0.12, 0.12, 0.4, x - 0.5, 0.95, s * 1.02, steelM), cylY(0.12, 0.12, 0.4, x + 0.5, 0.95, s * 1.02, steelM); box(0.5, 0.35, 2.3, x, 1.0, 0, blackM) }
    truck(3.2), truck(-5.0)
    // couplers
    box(1.4, 0.25, 0.3, -8.1, 1.05, 0, blackM), box(1.0, 0.25, 0.3, -21.4, 1.05, 0, blackM)
    // the engine: pilot, smokebox, boiler, domes, chimney, cylinders, running boards, cab
    box(13.4, 0.35, 2.0, -15.2, 1.05, 0, blackM), box(0.5, 0.65, 2.7, -8.85, 0.65, 0, blackM, 0, 0, -0.3)
    cylX(1.02, 1.02, 1.5, -9.75, 2.75, 0, blackM), B.add(new THREE.CircleGeometry(0.95, 32).rotateY(Math.PI / 2), steelM, M(-8.99, 2.75, 0))
    for (const a of [0.4, -0.4]) box(0.04, 0.06, 0.8, -8.97, 2.75 + a, 0, brassM)
    cylX(0.95, 0.95, 7.0, -14.0, 2.75, 0, boilerM)
    for (const x of [-11.2, -13.4, -15.6, -17.3]) B.add(new THREE.TorusGeometry(0.96, 0.03, 6, 32).rotateY(Math.PI / 2), brassM, M(x, 2.75, 0))
    box(1.6, 1.8, 2.2, -18.1, 2.55, 0, boilerM)
    cylY(0.3, 0.36, 1.3, STACK_L[0], 4.2, 0, blackM), cylY(0.42, 0.42, 0.14, STACK_L[0], 4.85, 0, blackM)
    cylY(0.42, 0.38, 0.6, -12.8, 3.85, 0, boilerM), B.add(new THREE.SphereGeometry(0.38, 14, 8, 0, TAU, 0, Math.PI / 2), boilerM, M(-12.8, 4.15, 0))
    cylY(0.36, 0.32, 0.5, -15.0, 3.8, 0, boilerM), B.add(new THREE.SphereGeometry(0.32, 14, 8, 0, TAU, 0, Math.PI / 2), boilerM, M(-15.0, 4.05, 0))
    cylY(0.08, 0.08, 0.4, -16.8, 3.85, 0, brassM), cylY(0.06, 0.06, 0.5, -16.5, 3.9, 0.15, brassM)
    pillow(5.5, 1.2, 0.14, -13.9, 3.68, 0)
    box(0.5, 0.5, 0.5, -9.25, 4.0, 0, blackM)
    for (const s of [-1, 1]) {
      cylX(0.35, 0.35, 1.1, -10.6, 1.3, s * 1.2, blackM), box(1.0, 0.4, 0.45, -10.6, 1.8, s * 1.15, blackM)
      box(9.6, 0.06, 0.45, -13.6, 1.95, s * 1.32, blackM), box(9.4, 0.06, 0.35, -13.6, 2.0, s * 1.32, snowM)
      box(1.8, 0.06, 0.06, -10.6 - 1.4, 1.3, s * 1.2, steelM) // slide bar
      box(0.12, 0.12, 0.2, -9.1, 3.35, s * 0.85, blackM)
    }
    box(3.0, 2.7, 3.0, -19.7, 3.25, 0, boilerM), box(3.5, 0.14, 3.3, -19.75, 4.66, 0, blackM), pillow(3.3, 3.0, 0.18, -19.75, 4.78, 0)
    for (const s of [-1, 1]) { box(1.0, 0.8, 0.04, -19.3, 3.75, s * 1.51, glassM), box(0.04, 0.6, 0.7, -18.18, 3.95, s * 0.95, glassM), box(0.08, 0.3, 0.08, -18.35, 4.1, s * 1.55, blackM) }
    // the tender: tank, coal heaped with snow, rear ladder and lamp
    box(6.8, 2.1, 2.95, -25.1, 2.4, 0, boilerM), box(4.6, 0.55, 2.5, -23.6, 3.65, 0, blackM), pillow(4.4, 2.3, 0.42, -23.6, 3.95, 0), pillow(2.0, 2.6, 0.15, -27.0, 3.48, 0)
    for (let k = 0; k < 6; k++) box(0.6, 0.04, 0.05, -28.55, 1.6 + k * 0.32, 0.7, blackM)
    box(0.4, 0.4, 0.4, -28.6, 3.75, 0, blackM)
    truck(-22.9), truck(-27.3)
    B.build(train)
  }
  // the wheel: hub, ten scoops with knives, the rim; packed snow on the scoops
  const wheel = new THREE.Group(); wheel.position.set(6.62, 2.1, 0), train.add(wheel)
  {
    const B = bag()
    B.add(new THREE.CylinderGeometry(0.32, 0.45, 0.8, 16).rotateZ(-Math.PI / 2), steelM, M(0, 0, 0)), B.add(new THREE.ConeGeometry(0.32, 0.5, 16).rotateZ(-Math.PI / 2), steelM, M(0.6, 0, 0))
    B.add(new THREE.TorusGeometry(1.82, 0.06, 6, 48).rotateY(Math.PI / 2), steelM, M(0.25, 0, 0))
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU
      B.add(new THREE.BoxGeometry(0.7, 1.45, 0.05), steelM, M(0, 0, 0, a, 0, 0).multiply(M(0.05, 1.05, 0, 0, 0.55, 0)))
      B.add(new THREE.BoxGeometry(0.7, 1.4, 0.09), snowM, M(0, 0, 0, a, 0, 0).multiply(M(-0.05, 1.05, -0.1, 0, 0.55, 0)))
      B.add(new THREE.BoxGeometry(0.3, 0.04, 0.5), steelM, M(0, 0, 0, a, 0, 0).multiply(M(0.42, 1.65, 0.12, 0.3, 0.3, 0)))
    }
    B.build(wheel)
  }
  // running gear: instanced wheels (small and driving), rods
  const smallW = (() => { const g = new THREE.CylinderGeometry(RSM, RSM, 0.14, 20).rotateX(Math.PI / 2); return new THREE.InstancedMesh(g, steelM, 24) })()
  const SMX = []; for (const x of [3.2, -5.0, -22.9, -27.3]) SMX.push(x - 0.9, x + 0.9); SMX.push(-9.7)
  train.add(smallW), (smallW.castShadow = true)
  const drvG = (() => {
    const B = []
    B.push(new THREE.TorusGeometry(RDRV - 0.05, 0.06, 6, 32)), B.push(new THREE.CylinderGeometry(RDRV - 0.04, RDRV - 0.04, 0.1, 32).rotateX(Math.PI / 2).scale(1, 1, 0.3))
    for (let k = 0; k < 14; k++) B.push(new THREE.BoxGeometry(0.05, RDRV * 2 - 0.15, 0.05).rotateZ((k / 14) * Math.PI))
    B.push(new THREE.CylinderGeometry(0.15, 0.15, 0.16, 12).rotateX(Math.PI / 2), new THREE.BoxGeometry(0.3, 0.42, 0.08).translate(0, -0.42, 0.02))
    const only = g => { g = g.index ? g.toNonIndexed() : g; const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position), o.setAttribute('normal', g.attributes.normal); return o }
    const p = [], n = []; for (const g of B.map(only)) p.push(...g.attributes.position.array), n.push(...g.attributes.normal.array)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g
  })()
  const drv = new THREE.InstancedMesh(drvG, mat(0x1a1a1e, 0.5, 0.6), 8); drv.castShadow = true, train.add(drv)
  const DX4 = [-11.6, -13.2, -14.8, -16.4]
  const rodM = steelM, rods = [-1, 1].map(s => { const c = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.12, 0.06), rodM), mr = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 0.06), rodM), xh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.1), rodM); train.add(c, mr, xh); c.castShadow = mr.castShadow = true; return { c, mr, xh, s } })

  // crew: a flagman on the rotary's rear platform, the fireman on the running board
  const figure = (x, y, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, y, z), (g.rotation.y = ry), train.add(g)
    const add = (geo, m, px, py, pz) => { const me = new THREE.Mesh(geo, m); me.position.set(px, py, pz), (me.castShadow = true), g.add(me); return me }
    add(new THREE.BoxGeometry(0.16, 0.8, 0.16), coatM, 0, 0.4, -0.12), add(new THREE.BoxGeometry(0.16, 0.8, 0.16), coatM, 0, 0.4, 0.12)
    add(new THREE.CylinderGeometry(0.2, 0.3, 0.85, 10), coatM, 0, 1.2, 0), add(new THREE.SphereGeometry(0.12, 12, 8), skinM, 0, 1.75, 0), add(new THREE.CylinderGeometry(0.14, 0.15, 0.12, 12), coatM, 0, 1.86, 0)
    add(new THREE.BoxGeometry(0.1, 0.55, 0.1), coatM, 0, 1.25, 0.26)
    const arm = new THREE.Group(); arm.position.set(0, 1.55, -0.27), g.add(arm); add(new THREE.BoxGeometry(0.1, 0.62, 0.1), coatM, 0, 0, 0).removeFromParent(); const am = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 0.1), coatM); am.position.y = -0.31, arm.add(am)
    const lan = new THREE.Group(); lan.position.y = -0.72, arm.add(lan)
    const fr = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.22, 8), blackM); lan.add(fr)
    return { g, arm, lan }
  }
  const flag = figure(-7.95, 1.36, -1.05, 0), fire = figure(-13.4, 1.98, -1.32, -0.3)

  // ---- the sixteen lights
  const LAMP = [], lamp = (parent, x, y, z, c, size = 1.2, k = 2.5, r = 0.08) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) })); m.position.set(x, y, z), parent.add(m)
    const h = halo(c, size, 0.85); h.position.set(x, y, z), parent.add(h); LAMP.push({ m, h, o: 0.85 }); return m
  }
  lamp(train, HEADP.x, HEADP.y, HEADP.z, 0xfff2dc, 2.0, 2.5, 0.2)
  for (const s of [-1, 1]) lamp(train, 6.6, 3.3, s * 2.05, accent.getHex(), 1.3, 3)
  lamp(train, PLUMEP.x, PLUMEP.y + 0.18, PLUMEP.z, 0xf4f6ff, 1.6, 2.5, 0.15)
  for (const s of [-1, 1]) lamp(train, 2.02, 5.05, s * 1.32, 0xffc070, 1.1, 2.5)
  lamp(flag.lan, 0, 0, 0, 0xffb060, 1.1, 2.5, 0.06)
  lamp(train, -9.0, 4.0, 0, 0xffe6b8, 1.7, 3, 0.14)
  for (const s of [-1, 1]) lamp(train, -9.0, 3.35, s * 0.85, 0x40ff90, 0.7, 2)
  for (const s of [-1, 1]) lamp(train, -18.32, 4.1, s * 1.6, 0xffb868, 1.1, 2.5)
  lamp(fire.lan, 0, 0, 0, 0xffb060, 1.1, 2.5, 0.06)
  for (const s of [-1, 1]) lamp(train, -28.75, 3.1, s * 1.25, 0xff2418, 1.1, 3)
  lamp(train, -28.82, 3.75, 0, 0xfff0d8, 1.6, 3, 0.13)
  console.assert(LAMP.length === N, 'lights', LAMP.length)
  // the real lights: the headlamp's spot, the searchlight on the plume, the warm glow round the cupola and the cab
  const headSpot = new THREE.SpotLight(0xfff0dc, 22, 90, 0.26, 0.6, 1.3); headSpot.position.copy(HEADP), headSpot.target.position.copy(HEADT), train.add(headSpot, headSpot.target)
  const plumeSpot = new THREE.SpotLight(PLC, 12, 60, 0.42, 0.7, 1.3); plumeSpot.position.copy(PLUMEP), plumeSpot.target.position.copy(PLUMET), train.add(plumeSpot, plumeSpot.target)
  const ambL = new THREE.PointLight(0xffb870, 3, 12, 1.5); ambL.position.copy(AMBP), train.add(ambL)
  const cabL = new THREE.PointLight(0xff9a50, 3, 12, 1.5); cabL.position.set(-19.2, 3.6, -1.9), train.add(cabL)
  const hb = beam(42, 0.18, 6, 0xfff0dc, 0.05); hb.position.copy(HEADP), hb.lookAt(train.localToWorld(HEADT.clone())), train.add(hb)
  const pb = beam(22, 0.14, 4.5, PLC.getHex(), 0.035); pb.position.copy(PLUMEP), pb.lookAt(PLUMET), train.add(pb)

  // ---- the throw: chunks, powder, spill at the wheel, smoke from the stacks: all flown in the vertex shader
  const NC = 11000, NP = 4200, NS = 1600, NK = 1800, NT = NC + NP + NS + NK
  const sd = new Float32Array(NT * 4), kd = new Float32Array(NT), pp = new Float32Array(NT * 3)
  seed(5); for (let i = 0; i < NT; i++) sd.set([rr(), rr(), rr(), rr()], i * 4), (kd[i] = i < NC ? 0 : i < NC + NP ? 1 : i < NC + NP + NS ? 2 : 3)
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(pp, 3)), tg.setAttribute('sd', new THREE.BufferAttribute(sd, 4)), tg.setAttribute('kind', new THREE.BufferAttribute(kd, 1))
  const COMMON = `
    uniform vec3 headP, headD, plumeP, plumeD, ambP, fogC, plumeC; uniform float fogD, time;
    // light reaching P, with the phase of scattering towards the eye (forward-scattering g for fine snow)
    float hg(vec3 P, vec3 L, float g){ float c = dot(normalize(P-L), normalize(cameraPosition-P)); return .5 * (1.-g*g) / pow(max(1.+g*g-2.*g*c, 1e-3), 1.5); }
    vec3 light(vec3 P, float g){
      vec3 c = vec3(.07, .085, .125);
      c += vec3(1., .95, .86) * spotL(P, headP, headD, .9, .975, .002) * .9 * hg(P, headP, g);
      c += plumeC * spotL(P, plumeP, plumeD, .8, .95, .004) * 1.1 * hg(P, plumeP, g);
      vec3 d = P - ambP; c += vec3(1., .66, .35) * .25 / (1. + dot(d, d) * .25);
      return c;
    }`
  const throwM = new THREE.ShaderMaterial({
    uniforms: { ...TR, time: U.time, res: U.res, fogC: { value: FOG }, fogD: { value: FD } },
    vertexShader: `attribute vec4 sd; attribute float kind; uniform sampler2D thT; uniform vec2 res; varying vec3 vCol; varying float vA, vSoft;
      ${LAND}
      ${COMMON}
      float thr(float tb){ return texture2D(thT, vec2((mod(floor(tb * 30.), 128.) + .5) / 128., .5)).r; }
      vec3 traj(vec3 p0, vec3 v0, vec3 w, float k, float g, float t){ float e = (1. - exp(-k*t)) / k; return p0 + vec3(w.x*t + (v0.x-w.x)*e - VT_*t, -g/k*t + (v0.y + g/k)*e, w.z*t + (v0.z-w.z)*e); }
      void main(){
        float T = kind < .5 ? 4. : kind < 1.5 ? 8. : kind < 2.5 ? 2. : 5.;
        float age = fract(time / T + sd.x) * T, tb = time - age;
        vec3 P = vec3(0.); float a = 1., size = .1, alb = .8, g = .2; vSoft = 0.;
        float j1 = fract(sd.x * 13.7), j2 = fract(sd.y * 31.3), j3 = fract(sd.z * 17.9);
        if (kind < 1.5) {
          float q = thr(tb);
          float sp = (10. + 8. * q) * (.88 + .24 * sd.y), el = .8 + .22 * sd.z - .1 * q;
          vec3 v0 = vec3(VT_ + sp * .14 * (sd.w - .5), sp * sin(el), sp * cos(el));
          vec3 p0 = vec3(${CHUTE.join(',')}) + vec3((j1 - .5) * .5, (j2 - .5) * .3, (j3 - .5) * .4);
          if (kind < .5) {
            float k = .26 + .22 * fract(sd.y * 7.31); vec3 w = vec3(-1.2, 0., 1.8);
            float tl = 99.; vec3 pl = p0;
            for (int i = 4; i < 60; i++) { float tt = float(i) * .07; vec3 q3 = traj(p0, v0, w, k, 9.8, tt); if (q3.y < Hg(q3.x, q3.z)) { tl = tt; pl = q3; break; } }
            if (age < tl) P = traj(p0, v0, w, k, 9.8, age);
            else { P = pl; P.x -= VT_ * (age - tl); P.y = Hg(P.x, P.z) + .06; a = 1. - smoothstep(0., .6, age - tl); }
            size = (.07 + .22 * pow(sd.w, 4.)) * (.8 + .4 * q); g = .35;
            a *= smoothstep(0., .1, age);
          } else {
            float k = 1.4 + 1.4 * sd.w; vec3 w = vec3(-1.8, 0., 2.4);
            P = traj(p0, v0 * (.75 + .4 * j2), w, k, 2.2, age);
            P += age * .32 * vec3(sin(age * 1.3 + sd.x * 40.), .5 * sin(age * 1.9 + sd.y * 30.), sin(age * 1.1 + sd.z * 50.));
            P.y = max(P.y, Hg(P.x, P.z) + .5);
            size = (.6 + age * .45) * (.6 + .8 * sd.y); vSoft = 1.; g = .42;
            a = .036 * smoothstep(0., .5, age) * pow(1. - age / T, 1.6) * (.45 + .55 * q);
          }
        } else if (kind < 2.5) {
          float th = sd.y * 6.2831853, rad = 1.75 * sqrt(sd.z);
          vec3 p0 = vec3(XF_ + .1, 2.1 + rad * sin(th), rad * cos(th)), rd = vec3(0., sin(th), cos(th));
          vec3 v0 = vec3(VT_ + .8 + 2. * sd.w, 1.2, 0.) + rd * (1. + 2.2 * j1);
          float tl = 99.; vec3 pl = p0;
          for (int i = 2; i < 30; i++) { float tt = float(i) * .07; vec3 q3 = traj(p0, v0, vec3(0.), .6, 9.8, tt); if (q3.y < Hg(q3.x, q3.z) - .05) { tl = tt; pl = q3; break; } }
          if (age < tl) P = traj(p0, v0, vec3(0.), .6, 9.8, age); else { P = pl; P.x -= VT_ * (age - tl); a = 1. - smoothstep(0., .3, age - tl); }
          size = .03 + .08 * pow(sd.w, 2.); g = .3; a *= .7; if (j2 < .35) { size *= 5.; vSoft = 1.; a *= .1; g = .55; }
        } else {
          bool rot = sd.z < .55;
          vec3 p0 = rot ? vec3(${STACK_R.join(',')}) : vec3(${STACK_L.join(',')});
          vec3 v0 = vec3(VT_ + (j1 - .5), 2.5 + 2.5 * sd.w, (j2 - .5));
          P = traj(p0, v0, vec3(-1.6, 0., 1.1), .9, -1.1, age);
          P += age * .3 * vec3(sin(age * 1.1 + sd.x * 40.), .4 * sin(age * 1.7 + sd.y * 30.), sin(age * .9 + sd.z * 50.));
          size = (.35 + age * .7) * (.7 + .5 * j3); vSoft = 1.; alb = .12; g = .4;
          float chuff = rot ? .7 : .35 + .65 * pow(.5 + .5 * sin(VT_ * tb / ${RDRV.toFixed(5)} * 2.), 3.);
          a = .3 * smoothstep(0., .25, age) * pow(1. - age / T, 1.8) * chuff;
        }
        vec3 L = light(P, g);
        vec3 col = alb * L;
        if (kind < .5 || (kind > 1.5 && kind < 2.5 && vSoft < .5)) col += step(.965, fract(sd.w * 53. + time * floor(2. + sd.z * 4.))) * (L - vec3(.05)) * 2.5;
        vec4 mv = modelViewMatrix * vec4(P, 1.); gl_Position = projectionMatrix * mv;
        float px = size * projectionMatrix[1][1] * .5 * res.y / max(-mv.z, .1);
        gl_PointSize = clamp(px, 1., res.y * .06); a *= clamp(px, 0., 1.) * (vSoft > .5 ? smoothstep(2., 9., -mv.z) : smoothstep(.3, 2., -mv.z));
        float f = 1. - exp(-fogD * fogD * dot(mv.xyz, mv.xyz));
        vCol = mix(col, fogC, f); vA = a;
      }`,
    fragmentShader: `varying vec3 vCol; varying float vA, vSoft; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2.; if (r > 1.) discard; float m = vSoft > .5 ? exp(-r * r * 3.) * (1. - r) : smoothstep(1., .55, r); gl_FragColor = vec4(vCol, vA * m); }`,
    transparent: true, depthWrite: false,
  })
  const thrown = new THREE.Points(tg, throwM); thrown.frustumCulled = false, scene.add(thrown)

  // ---- falling snow, in the train's frame: it streams past, and shines where it crosses the beams
  {
    const n = 9000, a = new Float32Array(n * 4); seed(99); for (let i = 0; i < n; i++) a.set([rr(), rr(), rr(), rr()], i * 4)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), g.setAttribute('sd', new THREE.BufferAttribute(a, 4))
    const fm = new THREE.ShaderMaterial({
      uniforms: { ...TR, time: U.time, res: U.res, fogC: { value: FOG }, fogD: { value: FD } },
      vertexShader: `attribute vec4 sd; uniform vec2 res; varying vec3 vCol; varying float vA;
        ${LAND}
        ${COMMON}
        void main(){
          float u = fract(sd.y + time / ${(LOOP / 4).toFixed(2)});
          vec3 P = vec3(-50. + fract(sd.x - time * VT_ / 80.) * 80., 18. - u * 20., -30. + sd.z * 60.);
          P.x += .4 * sin(time * ${(TAU * 4 / LOOP).toFixed(6)} + sd.w * 40.); P.z += .4 * cos(time * ${(TAU * 5 / LOOP).toFixed(6)} + sd.x * 30.);
          vec3 L = light(P, .5);
          vec4 mv = modelViewMatrix * vec4(P, 1.); gl_Position = projectionMatrix * mv;
          float px = (.035 + .03 * sd.w) * projectionMatrix[1][1] * .5 * res.y / max(-mv.z, .1);
          gl_PointSize = clamp(px, 1., res.y * .012);
          float f = 1. - exp(-fogD * fogD * dot(mv.xyz, mv.xyz));
          vCol = mix(vec3(.55, .6, .72) * (.25 + L * .6), fogC, f); vA = .75 * clamp(px, 0., 1.) * smoothstep(0., .05, u) * step(Hg(P.x, P.z), P.y);
        }`,
      fragmentShader: `varying vec3 vCol; varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; gl_FragColor = vec4(vCol, vA * smoothstep(1., .3, r)); }`,
      transparent: true, depthWrite: false,
    })
    const fl = new THREE.Points(g, fm); fl.frustumCulled = false, scene.add(fl)
  }

  // ---- the CPU side of the throw: the same flights for a few hundred chunks, landed and splatted into the bank
  const S = 180, SAMP = []; seed(5); for (let i = 0; i < S; i++) SAMP.push([rr(), rr(), rr(), rr()])
  const bankAt = (x, z) => { const j = Math.round((z - Z0) / DZ); if (j < 0 || j >= NZB) return 0; const i = ((Math.round(x / DX) % NX) + NX) % NX; return bank[j * NX + i] }
  const groundCut = (x, z) => { const j = Math.round((z - Z0) / DZ); if (j < 0 || j >= NZB) return Math.min(topJ(x, z), cutHJ(z)); const i = ((Math.round(x / DX) % NX) + NX) % NX, a = j * NX + i; return baseCut[a] + bank[a] }
  const RATE = VT * 4.1 * 2.7 * 1.45 // m³/s thrown (cut section × speed × bulking)
  const W3 = [0.25, 0.5, 0.25]
  const qFun = p => 0.28 + 0.72 * Math.pow(0.5 - 0.5 * Math.cos(TAU * 2 * (p - 0.12)), 2)
  const wrapX = x => ((((x + W / 2) % W) + W) % W) - W / 2
  const bin = tt => ((Math.floor(tt * 30) % 128) + 128) % 128
  const step = (t, dt) => {
    const trainX = VT * t, q = thArr[bin(t - 1.4)]
    // ahead of the wheel the drift is untouched
    for (let i = 0; i < NX; i++) { const xr = wrapX(i * DX - trainX); if (xr > XF + 2) for (let j = 0; j < NZB; j++) bank[j * NX + i] = 0 }
    // land the samples
    const vol = (RATE * dt) / S / (DX * DZ)
    for (const [sx, sy, sz, sw] of SAMP) {
      const sp = (10 + 8 * q) * (0.88 + 0.24 * sy), el = 0.8 + 0.22 * sz - 0.1 * q, v0x = VT + sp * 0.14 * (sw - 0.5), v0y = sp * Math.sin(el), v0z = sp * Math.cos(el)
      const j1 = (sx * 13.7) % 1, j2 = (sy * 31.3) % 1, j3 = (sz * 17.9) % 1, px = CHUTE[0] + (j1 - 0.5) * 0.5, py = CHUTE[1] + (j2 - 0.5) * 0.3, pz = CHUTE[2] + (j3 - 0.5) * 0.4
      const k = 0.26 + 0.22 * ((sy * 7.31) % 1), wx = -1.2, wz = 1.8, gk = 9.8 / k
      for (let s = 4; s < 60; s++) {
        const tt = s * 0.07, e = (1 - Math.exp(-k * tt)) / k
        const x = px + wx * tt + (v0x - wx) * e - VT * tt, y = py - gk * tt + (v0y + gk) * e, z = pz + wz * tt + (v0z - wz) * e
        if (y < groundCut(trainX + x, z)) {
          const fx = (trainX + x) / DX, fz = (z - Z0) / DZ, i0 = Math.round(fx), j0 = Math.round(fz)
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const j = j0 + b; if (j < 0 || j >= NZB || Z0 + j * DZ < 2.5) continue; const i = (((i0 + a) % NX) + NX) % NX; bank[j * NX + i] += vol * W3[a + 1] * W3[b + 1] }
          break
        }
      }
    }
    // the bank slumps to its angle of repose (only the young part, round where it lands)
    const MX = 0.8 * DX, MZ = 0.8 * DZ, i0 = Math.floor((trainX - 26) / DX), i1 = Math.ceil((trainX + 6) / DX), jm = Math.ceil((2.6 - Z0) / DZ)
    for (let pass = 0; pass < 2; pass++) for (let ii = i0; ii < i1; ii++) {
      const c = ((ii % NX) + NX) % NX, c1 = (c + 1) % NX
      for (let j = jm; j < NZB; j++) {
        const a = j * NX + c
        for (const b of [j + 1 < NZB ? a + NX : -1, j * NX + c1]) {
          if (b < 0) continue
          const mx = b === a + NX ? MZ : MX, d = baseCut[a] + bank[a] - baseCut[b] - bank[b]
          if (d > mx) { const m = Math.min(bank[a], (d - mx) * 0.3); bank[a] -= m, (bank[b] += m) } else if (-d > mx) { const m = Math.min(bank[b], (-d - mx) * 0.3); bank[b] -= m, (bank[a] += m) }
        }
      }
    }
  }

  // ---- the throttle: rises and falls by itself twice a loop; hold the mouse down to open it right up
  let hold = false
  if (!REC) { renderer.domElement.addEventListener('pointerdown', () => (hold = true)); addEventListener('pointerup', () => (hold = false)); addEventListener('pointercancel', () => (hold = false)) }
  const qT = 2048, wheelTab = new Float32Array(qT + 1)
  { let s = 0; for (let i = 0; i <= qT; i++) { wheelTab[i] = s; s += TAU * (0.8 + 1.8 * qFun(i / qT)) * (LOOP / qT) } const tot = wheelTab[qT], want = Math.round(tot / TAU) * TAU; for (let i = 0; i <= qT; i++) wheelTab[i] *= want / tot }
  const wheelRec = p => { const f = (((p % 1) + 1) % 1) * qT, i = Math.floor(f); return lerp(wheelTab[i], wheelTab[Math.min(qT, i + 1)], f - i) }
  let qLive = 0.3, wheelA = 0, lastT = null, touched = false

  const cam = rig([
    { p: [23, 9.5, 23], l: [1, 4.5, 0], w: 1.1, hold: 0.3 },
    { p: [26, 5, 4.6], l: [4, 3.5, 0.5], w: 1.0, hold: 0.3 },
    { p: [21, 11, -11], l: [2, 4.5, 3], w: 1.0, hold: 0.3 },
    { p: [-4, 31, -24], l: [3, 3, 6], w: 1.0, hold: 0.25 },
    { p: [-34, 9, -7.5], l: [-12, 3, 1], w: 1.1, hold: 0.3 },
    { p: [-17, 10.5, -9.5], l: [2, 5, 5], w: 0.9, hold: 0.25 },
    { p: [-12, 16, 26], l: [0, 5, 0], w: 1.0, hold: 0.25 },
  ], { mouse: 0.4, follow: 0.05 })

  const Mx = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = V(), Sc = V(1, 1, 1)
  return (t, p) => {
    cam(camera, p)
    const trainX = VT * t
    // the throttle history, and the bank: rebuilt from twenty seconds back whenever time jumps (the first frame, a seek)
    const qAt = tt => qFun((((tt / LOOP) % 1) + 1) % 1)
    if (lastT === null || Math.abs(t - lastT) > 0.5) {
      for (let b = Math.floor(t * 30) - 127; b <= Math.floor(t * 30); b++) thArr[((b % 128) + 128) % 128] = qAt(b / 30)
      bank.fill(0)
      const t0 = t - 22; for (let s = 0; s < 22 * 20; s++) { const ts = t0 + s / 20; thArr[bin(ts)] = qAt(ts); step(ts, 1 / 20) }
      for (let b = Math.floor(t * 30) - 127; b <= Math.floor(t * 30); b++) thArr[((b % 128) + 128) % 128] = qAt(b / 30)
      lastT = t
    }
    const dt = clamp(t - lastT, 0, 0.1)
    if (hold) touched = true
    const qTarget = hold ? 1 : qAt(t)
    qLive = REC || !touched ? qAt(t) : qLive + (qTarget - qLive) * Math.min(1, dt * 1.2)
    for (let b = Math.floor(lastT * 30) + 1; b <= Math.floor(t * 30); b++) thArr[((b % 128) + 128) % 128] = REC || !touched ? qAt(b / 30) : qLive
    if (dt > 0) step(t, dt)
    lastT = t
    bankT.needsUpdate = thT.needsUpdate = true
    TR.trainX.value = ((trainX % W) + W) % W
    // the world slides under the train
    const o = -((((trainX + W / 2) % W) + W) % W) - W / 2
    grounds[0].position.x = worldA.position.x = o, (grounds[1].position.x = worldB.position.x = o + W)
    sleepers.position.x = -(((trainX % 0.65) + 0.65) % 0.65)
    // the wheel, the running gear, rods
    wheelA = REC || !touched ? wheelRec(p) : wheelA + TAU * (0.8 + 1.8 * qLive) * dt
    wheel.rotation.x = wheelA
    const as = -trainX / RSM, ad = -trainX / RDRV
    SMX.forEach((x, i) => { for (const s of [-1, 1]) { P.set(x, RAIL + RSM, s * 0.78), Q.setFromEuler(E.set(0, 0, as)), smallW.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), Mx.compose(P, Q, Sc)) } })
    smallW.instanceMatrix.needsUpdate = true
    DX4.forEach((x, i) => { for (const s of [-1, 1]) { P.set(x, RAIL + RDRV, s * 0.92), Q.setFromEuler(E.set(0, 0, ad + (s > 0 ? 0 : Math.PI / 2))), drv.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), Mx.compose(P, Q, Sc)) } })
    drv.instanceMatrix.needsUpdate = true
    rods.forEach(({ c, mr, xh, s }) => {
      const ph = ad + (s > 0 ? 0 : Math.PI / 2), cy = RAIL + RDRV, ox = 0.36 * Math.cos(ph), oy = 0.36 * Math.sin(ph)
      c.position.set(-14.0 + ox, cy + oy, s * 1.06)
      const pinX = -13.2 + ox, pinY = cy + oy, xhX = pinX + Math.sqrt(2.4 * 2.4 - (pinY - 1.3) ** 2)
      mr.position.set((pinX + xhX) / 2, (pinY + 1.3) / 2, s * 1.13), (mr.rotation.z = Math.atan2(pinY - 1.3, pinX - xhX) + Math.PI), xh.position.set(xhX, 1.3, s * 1.2)
    })
    // the crew: the flagman swings his lantern, the fireman's hangs and sways
    flag.arm.rotation.x = 0.35 + 0.08 * Math.sin(TAU * p * 8), (flag.arm.rotation.z = 0.9 * Math.sin(TAU * p * 16))
    fire.arm.rotation.z = 0.15 + 0.08 * Math.sin(TAU * p * 12), (fire.arm.rotation.x = 0.2)
    // lights: the cab glow flickers with the fire, lamp halos breathe a little
    cabL.intensity = 3 * (0.85 + 0.15 * Math.sin(TAU * p * 83) * Math.sin(TAU * p * 47))
    LAMP.forEach((l, i) => (l.h.material.opacity = l.o * (0.92 + 0.08 * Math.sin(TAU * p * 15 + i * 1.7))))
  }
}, { loop: LOOP, eye: [24, 9, 20], fog: 0.017, bloom: 0.45, poster: 0.05, parallax: 0, blend: 1 })
