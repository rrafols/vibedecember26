import { go, THREE, C, U, R, TAU, noise, pointer, raymarch } from '../../lib/stage.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// b · lighthouse: a lighthouse on a sea stack, a winter storm. In its lantern room a rotating optic carries six lamps, each
// behind a Fresnel bullseye (concentric prism rings), so six beams wheel through the falling snow, once round a loop:
// sweeping the sea, the rocks, the cloud, and you. The sea is 24 Gerstner waves (dispersion-exact, so it loops), steep enough
// to fold into whitecaps; where a crest strikes the stack it bursts into spray. The beams light what they cross: water, spray,
// snow. Hold the mouse down to raise the storm.
const LOOP = 16, G = 9.81, NW = 24, SEA = -5, LAMP = 3.2, HALF = 0.11
const f = x => x.toFixed(5), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const vn = (x, y, z = 0) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), L = (a, b, t) => a + (b - a) * t; return L(L(L(hash(X, Y, Z), hash(X + 1, Y, Z), u), L(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), L(L(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), L(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1 }

// the swell: wave i crosses n_i times per loop; deep-water dispersion gives its wavelength
const waves = []
for (let i = 0; i < NW; i++) {
  const n = Math.round(3 * 9 ** (i / (NW - 1))), w = (TAU * n) / LOOP, k = (w * w) / G, ang = -Math.PI / 2 + 0.5 + R(-1, 1) * (0.3 + 0.6 * (i / NW)), A = 0.012 * (TAU / k) ** 0.85 * R(0.7, 1.2)
  waves.push({ d: [Math.cos(ang), Math.sin(ang)], k, A, n, phi: R(TAU), Q: 0.85 / (k * A * NW) })
}
const heightAt = (x, z, p, storm) => waves.reduce((h, w) => h + w.A * storm * Math.sin(w.k * (w.d[0] * x + w.d[1] * z) - TAU * w.n * p + w.phi), 0)

go('lighthouse', ({ scene, camera, renderer }) => {
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.1)), (scene.environmentIntensity = 0.04)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.35), haze = new THREE.Color(C.haze)
  const moon = new THREE.DirectionalLight(C.haze, 0.3); moon.position.set(-6, 5, -8), scene.add(moon)
  const storm = { value: 1 }, beamA = { value: 0 }, lampPos = V(0, LAMP, 0)
  const BEAM = `uniform float beamA; uniform vec3 lampPos;
    float beam(vec3 p){                                       // how much of the six beams' light reaches p (they turn about the lamp)
      vec3 d = p - lampPos; float l = length(d); d /= l; float b = 0.;
      for (int k = 0; k < 6; k++) { float a = beamA + float(k) * 1.0471976; vec3 ax = normalize(vec3(cos(a), -.06, sin(a)));
        float c = dot(d, ax); b += smoothstep(${f(Math.cos(HALF))}, ${f(Math.cos(HALF * 0.35))}, c); }
      return b / (1. + l * l * .012);
    }`

  // ---- the sky: low cloud, dark, lit from below where a beam passes
  const sky = raymarch(noise + `uniform vec3 haze, ink, bgc; uniform float phase; varying vec3 vRay;` + BEAM + `
    void main(){ vec3 rd = normalize(vRay); float y = max(rd.y, 0.), a = phase * 6.2831853;
      vec2 uv = rd.xz / (rd.y + .08) * .6; float cl = smoothstep(-.1, .7, snoise(vec3(uv * .5 + vec2(cos(a), sin(a)) * .3, 1.)) * .6 + snoise(vec3(uv * 1.3, 4.)) * .4);
      vec3 c = bgc + haze * .05 * exp(-y * 5.) + haze * .03 * cl;
      c += ink * .25 * beam(cameraPosition + rd * 40.) * cl;                               // the beams on the cloud base
      gl_FragColor = vec4(c, 1.); }`, { ...U, bgc: { value: new THREE.Color(C.bg) }, beamA, lampPos: { value: lampPos } })
  sky.material.transparent = false, (sky.renderOrder = -1), scene.add(sky)

  // ---- the sea
  const SU = { ...U, W0: { value: waves.map(w => new THREE.Vector4(w.d[0], w.d[1], w.k, w.A)) }, W1: { value: waves.map(w => new THREE.Vector4(w.n, w.phi, w.Q, 0)) }, storm, beamA, lampPos: { value: lampPos }, lc: { value: lc }, bgc: { value: new THREE.Color(C.bg) } }
  const WAV = `uniform vec4 W0[${NW}], W1[${NW}]; uniform float phase, storm;
    void waves(vec2 x, float dist, inout vec3 P, inout vec3 N, inout float J){
      for (int i = 0; i < ${NW}; i++) { vec4 a = W0[i], b = W1[i]; float fl = a.z * dist * .012, A = a.w * storm / (1. + fl * fl);
        float th = a.z * dot(a.xy, x) - 6.2831853 * b.x * phase + b.y, s = sin(th), c = cos(th), WA = a.z * A;
        P.xz += b.z * A * a.xy * c; P.y += A * s; N.xz -= a.xy * WA * c; N.y -= b.z * WA * s; J -= b.z * WA * s; } }`
  const NX = 520, NZ = 520, sg = new THREE.PlaneGeometry(1, 1, NX - 1, NZ - 1), sp = sg.attributes.position, suv = sg.attributes.uv
  for (let i = 0; i < sp.count; i++) { const u = suv.getX(i), v = suv.getY(i), z = 22 - 260 * v ** 2.2; sp.setXYZ(i, (u * 2 - 1) * (10 + (22 - z) * 1.2), 0, z) }
  const sea = new THREE.Mesh(sg, new THREE.ShaderMaterial({
    uniforms: SU, side: THREE.DoubleSide,
    vertexShader: WAV + `varying vec3 vP; varying float vJ; varying vec3 vN;
      void main(){ vec2 x = position.xz; float dist = length(vec3(x.x, ${f(SEA)}, x.y) - cameraPosition);
        vec3 P = vec3(x.x, ${f(SEA)}, x.y), N = vec3(0., 1., 0.); float J = 1.; waves(x, dist, P, N, J);
        vP = P; vJ = J; vN = N; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.); }`,
    fragmentShader: noise + `uniform vec3 lc, haze, ink, bgc; uniform float phase; varying vec3 vP; varying float vJ; varying vec3 vN;` + BEAM + `
      void main(){
        vec3 n = normalize(vN + vec3(snoise(vec3(vP.xz * 3., phase * 6.2831853)), 0., snoise(vec3(vP.xz * 3. + 7., phase * 6.2831853))) * .08), v = normalize(cameraPosition - vP);
        float F = .02 + .98 * pow(1. - clamp(dot(n, v), 0., 1.), 5.), b = beam(vP);
        vec3 r = reflect(-v, n), col = mix(bgc * .5, bgc + haze * .06 * exp(-max(r.y, 0.) * 5.), F);
        col += lc * b * (.06 + F * 2.5 + .3 * pow(max(dot(r, normalize(lampPos - vP)), 0.), 40.));         // where a beam crosses the water: lit, and glinting
        float foam = smoothstep(.55, .1, vJ) * (.5 + .5 * snoise(vec3(vP.xz * 2.5, 3.)));                     // whitecaps where the crests fold
        col += (ink * .02 + haze * .03 + lc * b * .6) * foam;
        float fog = 1. - exp(-pow(length(vP - cameraPosition) * .012, 2.));
        gl_FragColor = vec4(mix(col, bgc + haze * .05, fog), 1.); }`,
  }))
  sea.frustumCulled = false, scene.add(sea)

  // ---- the stack: rocks heaped and fractured, snow on their tops
  const rockM = new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: 0.85, flatShading: true })
  rockM.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vWn;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWn = normalize(mat3(modelMatrix) * objectNormal);')
    s.fragmentShader = 'varying vec3 vWn;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .62, .7), smoothstep(.6, .9, vWn.y));')
  }
  const rocks = []
  for (let i = 0; i < 9; i++) {
    let gg = new THREE.IcosahedronGeometry(1, 3); const p = gg.attributes.position
    for (let j = 0; j < p.count; j++) { const a = p.getX(j), b = p.getY(j), c = p.getZ(j), s = 1 + 0.3 * vn(a * 1.5 + i * 7, b * 1.5, c * 1.5) + 0.1 * vn(a * 4, b * 4 + i, c * 4); p.setXYZ(j, a * s, b * s, c * s) }
    const a = (i / 9) * TAU + R(0.3), r = i ? R(1.2, 2.2) : 0, sc = i ? R(0.8, 1.5) : 2.1
    rocks.push(gg.scale(sc, sc * (i ? R(0.7, 1.3) : 1.15), sc).translate(Math.cos(a) * r, SEA - 0.2 + (i ? R(0, 0.6) : 1.6), Math.sin(a) * r))
  }
  const stack = new THREE.Mesh(mergeGeometries(rocks), rockM); stack.castShadow = stack.receiveShadow = true, scene.add(stack)

  // ---- the tower: turned profile, banded; gallery and railing; the lantern room's glazing bars; dome, vent, rod
  const towerM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })
  towerM.onBeforeCompile = s => {
    s.vertexShader = 'varying float vY;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvY = position.y;')
    s.fragmentShader = `varying float vY;\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb = mod(floor(vY * 1.1), 2.) < .5 ? vec3(.62, .6, .66) : vec3(.16, .14, .2);`)
  }
  const top0 = SEA + 3.1
  const prof = [[1.05, top0], [0.98, top0 + 0.2], [0.82, LAMP - 1.1], [0.95, LAMP - 1], [0.95, LAMP - 0.9], [0.62, LAMP - 0.9], [0.62, LAMP - 0.75]].map(([x, y]) => new THREE.Vector2(x, y))
  const tower = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), towerM); tower.castShadow = tower.receiveShadow = true, scene.add(tower)
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d1f26, roughness: 0.5, metalness: 0.6 }), parts = []
  for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; parts.push(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 4).translate(Math.cos(a) * 0.93, LAMP - 0.7, Math.sin(a) * 0.93)) } // railing posts
  for (const y of [LAMP - 0.52, LAMP - 0.68]) parts.push(new THREE.TorusGeometry(0.93, 0.012, 4, 64).rotateX(Math.PI / 2).translate(0, y, 0))
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; parts.push(new THREE.CylinderGeometry(0.015, 0.015, 0.95, 4).translate(Math.cos(a) * 0.6, LAMP, Math.sin(a) * 0.6)) } // astragals
  for (const y of [LAMP - 0.25, LAMP + 0.2]) parts.push(new THREE.TorusGeometry(0.6, 0.014, 4, 48).rotateX(Math.PI / 2).translate(0, y, 0))
  parts.push(new THREE.SphereGeometry(0.66, 32, 12, 0, TAU, 0, Math.PI / 2).translate(0, LAMP + 0.47, 0), new THREE.CylinderGeometry(0.12, 0.15, 0.2, 12).translate(0, LAMP + 1.15, 0), new THREE.SphereGeometry(0.11, 12, 8).translate(0, LAMP + 1.32, 0), new THREE.CylinderGeometry(0.01, 0.01, 0.6, 4).translate(0, LAMP + 1.6, 0))
  const ironM = new THREE.Mesh(mergeGeometries(parts.map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g })), iron); ironM.castShadow = true, scene.add(ironM)
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.95, 48, 1, true), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(0.12), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
  glass.position.y = LAMP, scene.add(glass)

  // ---- the optic: six bullseye panels on a turning frame, rings of prisms round a lens, a lamp behind each; six lights
  const optic = new THREE.Group(); optic.position.y = LAMP, scene.add(optic)
  const prismM = new THREE.MeshStandardMaterial({ color: lc.clone().lerp(new THREE.Color(C.ink), 0.6), emissive: lc, emissiveIntensity: 0.35, metalness: 0.2, roughness: 0.1 })
  const panel = mergeGeometries([new THREE.SphereGeometry(0.09, 16, 8, 0, TAU, 0, Math.PI / 3).rotateX(Math.PI / 2), ...[0.13, 0.17, 0.21, 0.25].map(r => new THREE.TorusGeometry(r, 0.016, 4, 32))].map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }))
  const lamps = []
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU, arm = new THREE.Group(); arm.rotation.y = -a, optic.add(arm)
    const pm = new THREE.Mesh(panel, prismM); pm.position.x = 0.36, (pm.rotation.y = Math.PI / 2), arm.add(pm)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(3) })); bulb.position.x = 0.18, arm.add(bulb)
    const spot = new THREE.SpotLight(lc, 60, 0, HALF * 1.1, 0.4, 1.4); spot.position.x = 0.2, arm.add(spot)
    const tgt = new THREE.Object3D(); tgt.position.set(10, -0.6, 0), arm.add(tgt), (spot.target = tgt)
    lamps.push(spot)
  }

  // ---- the beams in the air: marched at half resolution through the falling snow, then laid over the frame
  const air = raymarch(noise + `uniform vec3 lc, haze; uniform float phase; varying vec3 vRay;` + BEAM + `
    void main(){ vec3 rd = normalize(vRay), ro = cameraPosition, acc = vec3(0.); float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453), a = phase * 6.2831853;
      for (int i = 0; i < 48; i++) { float s = (float(i) + j) / 48., t = .5 + 70. * s * s, dt = 140. * s / 48.; vec3 p = ro + rd * t;
        if (p.y < ${f(SEA - 0.3)}) break;
        float dens = .5 + .5 * snoise(p * .25 + vec3(a * .3, -a * .5, 0.));                                  // snow-laden air, blowing through
        acc += lc * beam(p) * dens * dt; }
      vec3 d = lampPos - ro; float glare = pow(max(dot(rd, normalize(d)), 0.), 4000.) * 3.;                      // the lamp itself, through the glazing
      gl_FragColor = vec4(acc * .4 + lc * glare * .2, 1.); }`, { ...U, beamA, lampPos: { value: lampPos }, lc: { value: lc } })
  const volScene = new THREE.Scene(), volRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }); volScene.add(air)
  const lay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { tVol: { value: volRT.texture }, res: U.res }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `uniform sampler2D tVol; uniform vec2 res; void main(){ vec2 uv = gl_FragCoord.xy / res, o = 2. / res; gl_FragColor = vec4((texture2D(tVol, uv).rgb * 2. + texture2D(tVol, uv + o).rgb + texture2D(tVol, uv - o).rgb + texture2D(tVol, uv + vec2(o.x, -o.y)).rgb + texture2D(tVol, uv - vec2(o.x, -o.y)).rgb) / 6., 1.); }` }))
  lay.frustumCulled = false, (lay.renderOrder = 5), scene.add(lay)

  // ---- spray: when a crest strikes the stack, a burst (found once from the swell, so it loops); snow, streaming
  const bursts = []
  for (let i = 0; i < 160; i++) {
    const p = i / 160, a = ((i * 7) % 16) / 16 * TAU, x = Math.cos(a) * 2.3, z = Math.sin(a) * 2.3
    const h0 = heightAt(x, z, p - 1 / 160, 1), h1 = heightAt(x, z, p, 1), h2 = heightAt(x, z, p + 1 / 160, 1)
    if (h1 > h0 && h1 > h2 && h1 > 0.35 && bursts.length < 16) bursts.push(new THREE.Vector4(x, z, p, h1))
  }
  while (bursts.length < 16) bursts.push(new THREE.Vector4(0, 0, -9, 0))
  const NS = 16 * 220, spa = new Float32Array(NS * 4)
  for (let i = 0; i < NS; i++) spa.set([Math.floor(i / 220), R(), R(), R()], i * 4)
  const spray = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NS * 3), 3)).setAttribute('s', new THREE.BufferAttribute(spa, 4)), new THREE.ShaderMaterial({
    uniforms: { ...U, bursts: { value: bursts }, lc: { value: lc }, beamA, lampPos: { value: lampPos }, storm }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec4 bursts[16]; uniform vec3 lc, haze, ink; uniform vec2 res; uniform float phase, storm; attribute vec4 s; varying vec3 vC;` + BEAM + `
      void main(){ vec4 b = bursts[int(s.x)]; float t = fract(phase - b.z) * ${LOOP}.;
        vec3 o = vec3(b.x, ${f(SEA)} + b.w, b.y), out_ = normalize(vec3(b.x, 0., b.y)), v0 = (out_ * (.5 + s.y * 1.5) + vec3((s.z - .5) * 2., 3. + s.w * 5. * storm, (s.y - .5) * 2.)) * (.6 + .4 * storm);
        vec3 p = o + v0 * t + vec3(0., -4.9 * t * t, 0.) + vec3(1., 0., .3) * t * t * .8;
        float a = smoothstep(0., .05, t) * (1. - smoothstep(.6, 1.6, t)) * step(${f(SEA)}, p.y);
        vC = (ink * .06 + haze * .05 + lc * beam(p) * 1.5) * a;
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1.5 + 3. * s.w) * res.y / 900. * 10. / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  spray.frustumCulled = false, scene.add(spray)
  const NF = 9000, fk = new Float32Array(NF * 4)
  for (let i = 0; i < NF; i++) fk.set([R(-20, 20), R(-30, 15), R(), R()], i * 4)
  const snow = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NF * 3), 3)).setAttribute('k', new THREE.BufferAttribute(fk, 4)), new THREE.ShaderMaterial({
    uniforms: { ...U, lc: { value: lc }, beamA, lampPos: { value: lampPos } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 lc, haze, ink; uniform vec2 res; uniform float phase; attribute vec4 k; varying vec3 vC;` + BEAM + `
      void main(){ float u = fract(phase * 3. + k.z); vec3 p = vec3(k.x + u * 9., 10. - u * 14., k.y + sin(u * 9. + k.w * 6.) * .5);
        vC = (haze * .05 + ink * .02 + lc * beam(p) * 2.5) * smoothstep(0., .05, u) * smoothstep(1., .9, u);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1.2 + 2. * k.w) * res.y / 900. * 7. / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  snow.frustumCulled = false, scene.add(snow)

  let holding = false
  addEventListener('pointerdown', () => (holding = true)), addEventListener('pointerup', () => (holding = false))
  return (t, p) => {
    storm.value += ((holding ? 1.6 : 1) - storm.value) * 0.02
    beamA.value = -p * TAU, (optic.rotation.y = p * TAU)
    lamps.forEach((l, k) => (l.intensity = 60 * (1 + Math.sin(p * TAU * 13 + k) * 0.03)))
    const w = Math.max(2, Math.ceil(U.res.value.x / 2)), h = Math.max(2, Math.ceil(U.res.value.y / 2))
    if (volRT.width !== w || volRT.height !== h) volRT.setSize(w, h)
    renderer.setRenderTarget(volRT), renderer.render(volScene, camera), renderer.setRenderTarget(null)
  }
}, { loop: LOOP, eye: [14, 1.5, 27], fog: 0.012, bloom: 0.8, drift: 0.5, parallax: 0.3, dpr: 1.5 })
