import { go, THREE, C, U, R, TAU, noise, pointer, raymarch } from '../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// under the ice: the view from beneath a frozen lake. Five holes (one per light, on the 5th) have been cut in the ice, a lantern hung over each on a
// tripod. The ice is opaque (it casts the lanterns' shadows), so their light enters the water only through the holes: five
// shafts reaching down through the murk, rippled by the water stirring in each hole (caustics, in the shafts and on the
// bed). Cracks and frozen bubbles glow faintly in the ice near the holes. A shoal of 400 perch (flocking: separation,
// alignment, cohesion, drawn toward the light) flashes silver as it crosses a shaft; weeds sway, bubbles rise, motes drift.
// Moonlight seeps through the ice where it is thin and bare of snow, and streams down through the water in pale lilac
// sheets, fading with depth; the water is lighter under the ice and black in the deep. The fish flee the mouse.
const LOOP = 16, BED = -5.5, NF = 400
const HOLES = [[-1.7, 0.5, 0.48], [1.0, -1.3, 0.4], [2.1, 1.5, 0.52], [-0.5, -2.9, 0.44], [0.2, 2.0, 0.42]]
const f = x => x.toFixed(4), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const ragged = (k, a) => 1 + 0.1 * Math.sin(2 * a + k * 1.7) + 0.07 * Math.sin(5 * a + k * 3.1) + 0.05 * Math.sin(9 * a + k * 0.7) + 0.03 * Math.sin(17 * a + k * 2.3) + 0.02 * Math.sin(29 * a + k * 5.1) // chipped by a spud bar: big lobes, small notches
const HOLE = `
  float holeAt(vec2 xz, int k){
    vec4 h = holes[k]; vec2 d = xz - h.xy; if (dot(d, d) > h.z * h.z * 1.7) return 0.; float a = atan(d.y, d.x), kk = float(k);
    float r = h.z * (1. + .1 * sin(2. * a + kk * 1.7) + .07 * sin(5. * a + kk * 3.1) + .05 * sin(9. * a + kk * .7) + .03 * sin(17. * a + kk * 2.3) + .02 * sin(29. * a + kk * 5.1));
    return smoothstep(r, r - .015, length(d));
  }
  float holeEdge(vec2 xz, int k){                                     // distance outside hole k's ragged edge
    vec4 h = holes[k]; vec2 d = xz - h.xy; float a = atan(d.y, d.x), kk = float(k);
    return length(d) - h.z * (1. + .1 * sin(2. * a + kk * 1.7) + .07 * sin(5. * a + kk * 3.1) + .05 * sin(9. * a + kk * .7) + .03 * sin(17. * a + kk * 2.3) + .02 * sin(29. * a + kk * 5.1));
  }
  float anyHole(vec2 xz){ float m = 0.; for (int k = 0; k < 5; k++) m = max(m, holeAt(xz, k)); return m; }
  float caust(vec2 q, float phase){                                  // the hole's rippled surface, focusing light
    float a = phase * 6.2831853; vec3 c = vec3(cos(a), sin(a), 0.) * .7;
    return pow(1. - abs(snoise(vec3(q * 2.6, 0.) + c)), 7.) + .6 * pow(1. - abs(snoise(vec3(q * 5.1 + 7., 3.) - c * 1.4)), 9.);
  }
  vec2 fromMoon(vec3 p){ vec3 md = normalize(vec3(.28, -1., -.18)); return p.xz - md.xz * (p.y / md.y); }  // where on the ice the moonlight reaching p came in (steep: bent by the water)
  float iceT(vec2 q, float phase){                                   // how much the ice lets through there: long sheets where the snow is thin, finer streaks within
    float a = phase * 6.2831853; vec3 o = vec3(cos(a), sin(a), 0.) * .2;
    float band = snoise(vec3(q.x * .55 + q.y * .25, q.y * .08 - q.x * .05, 1.) + o), fine = snoise(vec3(q * vec2(1.6, .35), 7.) - o * 1.5);
    return smoothstep(.38, .85, band) * (.25 + .75 * smoothstep(.0, .75, fine));
  }`

go('under the ice', ({ scene, camera, renderer }) => {
  renderer.shadowMap.enabled = true
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.05)), (scene.environmentIntensity = 0.02)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3), haze = new THREE.Color(C.haze)
  const murk = new THREE.Color(C.bg).lerp(haze, 0.06).multiplyScalar(1.4)
  scene.background = murk, (scene.fog.color = murk), (scene.fog.density = 0.075)
  const holes = HOLES.map(([x, z, r]) => new THREE.Vector4(x, z, r, 0)), LP = HOLES.map(() => V())
  const HU = { holes: { value: holes }, LP: { value: LP }, lc: { value: lc } }
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.ShaderMaterial({ uniforms: { ...U, murk: { value: murk } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 murk, haze; varying vec3 vD; void main(){ gl_FragColor = vec4(mix(murk * .15, murk * .75 + haze * .015, smoothstep(-.7, .6, vD.y)), 1.); }' })))
  const moonFill = new THREE.DirectionalLight(C.haze, 0.22) // the moonlight that comes through the ice, diffuse: no shadows
  moonFill.position.set(-2.8, 10, 1.8), scene.add(moonFill)

  // the ice: a slab with five ragged holes (it casts the shadows, and shows as the walls of the holes), and its underside
  const slabShape = new THREE.Shape(); slabShape.moveTo(-15, -15), slabShape.lineTo(15, -15), slabShape.lineTo(15, 15), slabShape.lineTo(-15, 15), slabShape.closePath()
  HOLES.forEach(([x, z, r], k) => { const h = new THREE.Path(); for (let i = 0; i <= 64; i++) { const a = (i / 64) * TAU, rr = r * ragged(k, a); h[i ? 'lineTo' : 'moveTo'](x + Math.cos(-a) * rr, -z + Math.sin(-a) * rr) } slabShape.holes.push(h) })
  const wallM = new THREE.ShaderMaterial({ // the walls of the holes: dark ice below, glowing where it meets the lit water at the top (no facets)
    uniforms: { ...U, lc: { value: lc }, murk: { value: murk } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: noise + `uniform vec3 lc, haze, murk; varying vec3 vW;
      void main(){ float h = smoothstep(.0, .35, vW.y), n = snoise(vec3(vW.xz * 6., vW.y * 9.)) * .5 + .5;
        gl_FragColor = vec4(murk * .5 + haze * .02 + lc * (.03 + .32 * h * h) * (.75 + .5 * n), 1.); }`,
  })
  const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(slabShape, { depth: 0.35, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2), wallM)
  slab.castShadow = true, scene.add(slab)
  const under = new THREE.Mesh(new THREE.PlaneGeometry(30, 30, 300, 300).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...U, ...HU, murk: { value: murk } },
    vertexShader: noise + `varying vec3 vW; void main(){ vec3 p = position; p.y -= .015 + .06 * (snoise(vec3(p.xz * .6, 1.)) * .5 + .5) + .03 * (snoise(vec3(p.xz * 2.2, 4.)) * .5 + .5);
      vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: noise + `uniform vec4 holes[5]; uniform vec3 LP[5], lc, haze, murk; uniform float phase; varying vec3 vW;` + HOLE + `
      vec2 h2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
      vec2 cells(vec2 p){ vec2 i = floor(p), fr = fract(p); float f1 = 9., f2 = 9.;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), d = g + h2(i + g) - fr; float l = dot(d, d); if (l < f1) { f2 = f1; f1 = l; } else if (l < f2) f2 = l; }
        return vec2(sqrt(f1), sqrt(f2) - sqrt(f1)); }
      void main(){
        if (anyHole(vW.xz) > .5) discard;
        float near = 0., rim = 0., stress = 0.;
        for (int k = 0; k < 5; k++) {
          vec4 h = holes[k]; vec2 d = vW.xz - h.xy; float e = holeEdge(vW.xz, k), r = length(d);
          near += exp(-max(e, 0.) * 2.2), rim += exp(-max(e, 0.) * 14.);                                    // light bleeding in at the cut edge
          float ang = atan(d.y, d.x) + snoise(vec3(d * 7., float(k) * 3.)) * .045 + snoise(vec3(d * 1.2, float(k) * 3. + 1.)) * .06;   // jagged rays where the ice was cut
          stress += smoothstep(.975, 1., abs(sin(ang * (3. + float(k)) + float(k)))) * smoothstep(h.z * 3.6, h.z * 1.05, r) * smoothstep(.2, .7, snoise(vec3(d * .9, float(k) + 20.)) + .4);
        }
        vec2 w = vW.xz + vec2(snoise(vec3(vW.xz * .3, 2.)), snoise(vec3(vW.xz * .3, 8.))) * .16 + vec2(snoise(vec3(vW.xz * 3.5, 13.)), snoise(vec3(vW.xz * 3.5, 17.))) * .035;   // mostly straight, kinked
        vec2 c1 = cells(w * .5), c2 = cells(w * 1.9 + 3.), bb = cells(vW.xz * 9. + 3.);
        float wid = .012 + .016 * smoothstep(-.3, .7, snoise(vec3(vW.xz * 1.1, 4.)));
        float main = smoothstep(wid, wid * .2, c1.y) * smoothstep(-.15, .35, snoise(vec3(vW.xz * .22, 9.)));    // main cracks: varying width, fading in and out
        float branch = smoothstep(.008, .0, c2.y) * smoothstep(.16, .02, c1.y) * .7;                         // finer cracks off them
        float feather = smoothstep(.1, .0, c1.y) * smoothstep(.35, .85, snoise(vec3(w * 3.2, 11.))) * .35;  // pale fracture planes along the main cracks
        float crack = max(main, max(branch, stress * .45)), bubble = smoothstep(.12, .04, bb.x) * step(.82, h2(floor(vW.xz * 9. + 3.)).x);
        float moonHere = iceT(vW.xz, phase);
        vec3 light = lc * near * .8 + haze * (.15 + moonHere * .9);                                          // what light reaches this bit of ice
        vec3 c = murk * .6 + haze * (.02 + moonHere * .11) + lc * near * (.05 + bubble * .55) + light * (crack * .3 + feather * .12) + lc * rim * .16;
        float fog = exp(-length(vW - cameraPosition) * .08);
        gl_FragColor = vec4(mix(murk, c, fog), 1.);
      }`,
  }))
  under.frustumCulled = false, scene.add(under)

  // over each hole: a tripod of poles and a lantern hanging from it, its light; the water in the hole, rippling
  const pole = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.8 }), lanternGlow = new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(2) })
  const lights = HOLES.map(([x, z, r], k) => {
    const g = new THREE.Group(); g.position.set(x, 0.35, z), scene.add(g)
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + k, base = V(Math.cos(a) * (r + 0.35), 0, Math.sin(a) * (r + 0.35)), top = V(0, 1.3, 0), m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, base.distanceTo(top), 6), pole); m.position.copy(base).add(top).multiplyScalar(0.5), m.quaternion.setFromUnitVectors(V(0, 1, 0), top.clone().sub(base).normalize()), g.add(m) }
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.14), lanternGlow); lamp.position.y = 0.75, g.add(lamp)
    const light = new THREE.PointLight(lc, 7, 0, 1.25); light.position.y = 0.72, (light.castShadow = true), light.shadow.mapSize.set(512, 512), (light.shadow.bias = -0.002), (light.shadow.camera.near = 0.1), (light.shadow.camera.far = 30), g.add(light)
    const pool = new THREE.Mesh(new THREE.CircleGeometry(r * 1.4, 64).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { ...U, lc: { value: lc }, k: { value: k }, LP: { value: LP }, murk: { value: murk } }, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vW; varying vec2 vP; void main(){ vP = position.xz; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: noise + `uniform vec3 lc, haze, murk, LP[5]; uniform float phase, k; varying vec3 vW; varying vec2 vP;
        vec2 h2(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
        void main(){
          float a = phase * 6.2831853; vec3 o = vec3(cos(a), sin(a), 0.) * .5;
          vec2 g = vec2(snoise(vec3(vW.xz * 5., k) + o), snoise(vec3(vW.xz * 5. + 5., k) - o)) * .1 + vec2(snoise(vec3(vW.xz * 13., k + 9.) - o * 2.), snoise(vec3(vW.xz * 13. + 3., k + 9.) + o * 2.)) * .04;
          vec3 v = normalize(vW - cameraPosition), n = normalize(vec3(g.x, -1., g.y)), t = refract(v, n, 1.33);   // water into air
          vec3 col;
          vec3 lit = lc * .16 * exp(-length(vP) * 1.5);                                             // the water in the hole, lit from above
          if (dot(t, t) < .5) col = murk * .9 + lit;                                                       // beyond the window: the water below, mirrored
          else { vec3 L = normalize(LP[int(k)] - vW); float s = max(dot(t, L), 0.); col = haze * .1 + lit + lc * (pow(s, 60.) * 4. + pow(s, 8.) * .5 + .05); }
          vec2 q = vP * 16. + vec2(sin(a + k), cos(a + k)) * .4, i = floor(q), fr = fract(q); float f1 = 9.;          // slush: broken ice afloat
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 gg = vec2(x, y), d = gg + h2(i + gg) - fr; f1 = min(f1, dot(d, d)); }
          float bits = step(.62, h2(floor(q + .5)).x) * smoothstep(.35, .15, sqrt(f1));
          gl_FragColor = vec4(col * (1. - bits * .75) + haze * bits * .02, 1.);
        }`,
    }))
    pool.position.y = -0.07, g.add(pool)
    return light
  })

  // the bed: silt in ripples, lit through the holes (the shadows do that), with the caustics laid over it
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x4a4436, roughness: 0.95 })
  bedMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, HU, { phase: U.phase, hazeB: U.haze })
    s.vertexShader = noise + 'varying vec3 vBp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += .45 * snoise(vec3(position.xz * .12, 1.)) + .04 * sin(position.x * 4. + snoise(vec3(position.xz * .5, 2.)) * 3.);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBp = (modelMatrix * vec4(transformed, 1.)).xyz;')
    s.fragmentShader = noise + 'uniform vec4 holes[5]; uniform vec3 LP[5], lc; uniform float phase; uniform vec3 hazeB; varying vec3 vBp;\n' + HOLE + '\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      for (int k = 0; k < 5; k++) { vec3 v = LP[k] - vBp; vec2 q = vBp.xz + v.xz * (-vBp.y / v.y); float m = holeAt(q, k); totalEmissiveRadiance += diffuseColor.rgb * lc * m * caust(q, phase) * .5 / (1. + dot(v, v) * .05); }
      { vec2 qm = fromMoon(vBp); totalEmissiveRadiance += diffuseColor.rgb * hazeB * iceT(qm, phase) * (.4 + caust(qm * 1.3, phase)) * .4 * exp(vBp.y * .17); }`)
  }
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(40, 40, 220, 220).rotateX(-Math.PI / 2), bedMat)
  bed.position.y = BED, (bed.receiveShadow = true), scene.add(bed)
  const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x35302a, roughness: 0.85, flatShading: true }), 50), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion()
  for (let i = 0; i < 50; i++) { const s = R(0.1, 0.5); rocks.setMatrixAt(i, m4.compose(V(R(-9, 9), BED - 0.1, R(-9, 5)), q4.setFromEuler(new THREE.Euler(R(TAU), R(TAU), R(TAU))), V(s, s * 0.6, s * R(0.8, 1.3)))) }
  rocks.castShadow = rocks.receiveShadow = true, scene.add(rocks)
  // weeds: tall ribbons in clumps, swaying in the slow current
  const weedM = new THREE.MeshStandardMaterial({ color: 0x2a3a22, roughness: 0.7, side: THREE.DoubleSide })
  weedM.onBeforeCompile = s => {
    s.uniforms.phase = U.phase
    s.vertexShader = 'uniform float phase;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float hh = position.y, ip = instanceMatrix[3].x * 1.3 + instanceMatrix[3].z, a = phase * 6.2831853;
      transformed.x += hh * hh * (.12 * sin(a * 2. + ip + hh * 2.) + .05 * sin(a * 5. + ip * 2.)); transformed.z += hh * hh * .08 * sin(a * 3. + ip * .7 + hh);`)
  }
  const NW = 1400, weeds = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.06, 1, 1, 8).translate(0, 0.5, 0), weedM, NW)
  for (let i = 0; i < NW; i++) { const c = Math.floor(R(30)), cx = Math.sin(c * 7.1) * 7, cz = Math.cos(c * 3.3) * 6 - 2, h = R(0.6, 2.2); weeds.setMatrixAt(i, m4.compose(V(cx + R(-0.6, 0.6), BED - 0.05, cz + R(-0.6, 0.6)), q4.setFromAxisAngle(V(0, 1, 0), R(TAU)), V(1, h, 1))) }
  weeds.receiveShadow = true, scene.add(weeds)

  // the shafts: light in the murk, wherever the line to a lantern passes through its hole
  const shafts = raymarch(noise + `uniform vec4 holes[5]; uniform vec3 LP[5], lc, haze; uniform float phase; varying vec3 vRay;` + HOLE + `
    void main(){
      vec3 rd = normalize(vRay), ro = cameraPosition, acc = vec3(0.); float moon = 0.;
      float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453), a = phase * 6.2831853;
      for (int i = 0; i < 44; i++) {
        float s = (float(i) + j) / 44., t = .3 + 24. * s * s, dt = 48. * s / 44.;
        vec3 p = ro + rd * t;
        if (p.y > 0. || p.y < ${f(BED)}) break;
        float dens = .55 + .45 * snoise(p * .7 + vec3(cos(a), sin(a), 0.) * .5);
        for (int k = 0; k < 5; k++) {
          vec3 v = LP[k] - p; vec2 q = p.xz + v.xz * (-p.y / v.y); float m = holeAt(q, k);
          if (m > 0.) acc += lc * m * dens * (.35 + caust(q, phase) * 1.3) * exp(-length(v) * .16) / (1. + dot(v, v) * .02) * dt;
        }
        moon += iceT(fromMoon(p), phase) * dens * exp(p.y * .17) * dt;
      }
      gl_FragColor = vec4(acc * .09 + haze * vec3(1.1, .82, 1.35) * moon * .04, 1.);  // the moon's streams, a deeper lilac than the air
    }`, { ...U, ...HU })
  // (it is soft light, so it is marched at half resolution into its own target, then laid over the frame)
  const volScene = new THREE.Scene(), volRT = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false })
  volScene.add(shafts)
  const lay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tVol: { value: volRT.texture }, res: U.res }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `uniform sampler2D tVol; uniform vec2 res;
      void main(){ vec2 uv = gl_FragCoord.xy / res, o = 2.2 / res; vec3 c = texture2D(tVol, uv).rgb * .28;   // a small blur over the jittered march: soft light, no speckle
        c += (texture2D(tVol, uv + vec2(o.x, o.y)).rgb + texture2D(tVol, uv + vec2(-o.x, o.y)).rgb + texture2D(tVol, uv + vec2(o.x, -o.y)).rgb + texture2D(tVol, uv - o).rgb) * .12;
        c += (texture2D(tVol, uv + vec2(o.x * 2., 0.)).rgb + texture2D(tVol, uv - vec2(o.x * 2., 0.)).rgb + texture2D(tVol, uv + vec2(0., o.y * 2.)).rgb + texture2D(tVol, uv - vec2(0., o.y * 2.)).rgb) * .06;
        gl_FragColor = vec4(c, 1.); }`,
  }))
  lay.frustumCulled = false, (lay.renderOrder = 5), scene.add(lay)
  const marchVolume = () => {
    const w = Math.max(2, Math.ceil(U.res.value.x / 2)), h = Math.max(2, Math.ceil(U.res.value.y / 2))
    if (volRT.width !== w || volRT.height !== h) volRT.setSize(w, h)
    renderer.setRenderTarget(volRT), renderer.render(volScene, camera), renderer.setRenderTarget(null)
  }

  // motes in the water, bright only inside the shafts; bubbles rising from the bed
  const NM = 30000, mp = new Float32Array(NM * 4)
  for (let i = 0; i < NM; i++) mp.set([R(-9, 9), R(BED, 0), R(-9, 5), R()], i * 4)
  const motes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NM * 3), 3)).setAttribute('m', new THREE.BufferAttribute(mp, 4)), new THREE.ShaderMaterial({
    uniforms: { ...U, ...HU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: noise + `uniform vec4 holes[5]; uniform vec3 LP[5], lc, haze; uniform vec2 res; uniform float phase; attribute vec4 m; varying vec3 vC;` + HOLE + `
      void main(){
        float a = phase * 6.2831853 + m.w * 6.2831853; vec3 p = m.xyz + vec3(sin(a), cos(a * 2.) * .5, cos(a)) * .15;
        float lit = 0.; for (int k = 0; k < 5; k++) { vec3 v = LP[k] - p; lit += holeAt(p.xz + v.xz * (-p.y / v.y), k) * exp(-length(v) * .2); }
        vC = (lc * lit * 1.4 + haze * (.02 + iceT(fromMoon(p), phase) * exp(p.y * .17) * .9)) * (.4 + .6 * m.w);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1. + 1.5 * m.w) * res.y / 900. * 4. / -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  motes.frustumCulled = false, scene.add(motes)
  const NB = 300, bp = new Float32Array(NB * 4)
  for (let i = 0; i < NB; i++) { const vent = Math.floor(R(3)); bp.set([[-2.5, 1.5, 3][vent] + R(-0.1, 0.1), [0.5, -2, 2][vent] + R(-0.1, 0.1), R(), R(0.5, 1)], i * 4) }
  const bubbles = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NB * 3), 3)).setAttribute('b', new THREE.BufferAttribute(bp, 4)), new THREE.ShaderMaterial({
    uniforms: { ...U, ...HU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 LP[5], lc, haze, ink; uniform vec2 res; uniform float phase; attribute vec4 b; varying vec3 vC;
      void main(){
        float u = fract(phase * 4. + b.z), y = ${f(BED)} + u * ${f(-BED - 0.05)}; vec3 p = vec3(b.x + sin(u * 40. + b.z * 9.) * .04, y, b.y + cos(u * 37. + b.z * 5.) * .04);
        float lit = 0.; for (int k = 0; k < 5; k++) { vec3 v = LP[k] - p; lit += 1. / (1. + dot(v, v) * .15); }
        vC = (ink * .05 + lc * lit * .25 + haze * .04) * smoothstep(0., .05, u) * smoothstep(1., .9, u);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (2. + 3. * b.w) * res.y / 900. * 5. / -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * (smoothstep(.5, .35, r) * .4 + smoothstep(.3, .45, r) * smoothstep(.5, .45, r)), 1.); }',
  }))
  bubbles.frustumCulled = false, scene.add(bubbles)

  // the shoal: low-poly perch, flocking; their tails sway in the vertex shader; silvery, so they flash in the light
  const tri = (a, b, c) => { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.computeVertexNormals(); return g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)) }
  const bodyG = new THREE.SphereGeometry(1, 8, 6).scale(0.035, 0.06, 0.17)
  const fishG = mergeGeometries([bodyG.toNonIndexed(), tri([0, 0, -0.15], [0, 0.06, -0.25], [0, -0.06, -0.25]), tri([0, 0.05, 0.04], [0, 0.1, -0.02], [0, 0.05, -0.08]), tri([0, -0.05, 0], [0, -0.08, -0.04], [0, -0.05, -0.07])].map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }))
  const swim = new THREE.InstancedBufferAttribute(new Float32Array(NF), 1)
  fishG.setAttribute('swim', swim)
  const fishM = new THREE.MeshStandardMaterial({ color: 0x8a9670, metalness: 0.65, roughness: 0.3, side: THREE.DoubleSide, flatShading: true })
  fishM.onBeforeCompile = s => {
    s.vertexShader = 'attribute float swim; varying vec3 vFp;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vFp = position; float tail = max(0., -position.z); transformed.x += sin(swim - position.z * 14.) * (.006 + tail * tail * 1.6);`)
    s.fragmentShader = 'varying vec3 vFp;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= 1. - .45 * step(.5, fract(vFp.z * 22.)) * step(0., vFp.y);       // the perch's dark bars
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .42, .38), smoothstep(-.01, -.05, vFp.y));`)
  }
  const shoal = new THREE.InstancedMesh(fishG, fishM, NF)
  shoal.castShadow = shoal.receiveShadow = true, (shoal.frustumCulled = false), scene.add(shoal)
  const fish = Array.from({ length: NF }, () => ({ p: V(R(-5, 5), R(-4.5, -1), R(-5, 3)), v: V(R(-1, 1), R(-0.1, 0.1), R(-1, 1)).setLength(R(0.6, 1)), ph: R(TAU), s: R(0.7, 1.25), roll: 0, pf: V(0, 0, 1) }))
  const cell = 1.2, KEY = (x, y, z) => ((x + 64) * 128 + (y + 64)) * 128 + (z + 64), key = p => KEY(Math.floor(p.x / cell), Math.floor(p.y / cell), Math.floor(p.z / cell)), grid = new Map()
  const sep = V(), ali = V(), coh = V(), acc = V(), d = V(), q = V(), handO = V(), handD = V(0, 0, -1)
  let handOn = false
  const flock = dt => {
    grid.clear()
    fish.forEach(F => { const k = key(F.p); grid.has(k) ? grid.get(k).push(F) : grid.set(k, [F]) })
    for (const F of fish) {
      sep.set(0, 0, 0), ali.set(0, 0, 0), coh.set(0, 0, 0)
      let n = 0
      const cx = Math.floor(F.p.x / cell), cy = Math.floor(F.p.y / cell), cz = Math.floor(F.p.z / cell)
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const G of grid.get(KEY(cx + x, cy + y, cz + z)) || []) {
        if (G === F) continue
        const l2 = d.subVectors(F.p, G.p).lengthSq()
        if (l2 > cell * cell) continue
        if (l2 < 0.12) sep.addScaledVector(d, 1 / (l2 + 0.01))
        ali.add(G.v), coh.add(G.p), n++
      }
      acc.set(0, 0, 0).addScaledVector(sep, 0.05)
      if (n) acc.addScaledVector(ali.divideScalar(n).sub(F.v), 0.8).addScaledVector(coh.divideScalar(n).sub(F.p), 0.5)
      // drawn toward the nearest shaft, mid-water
      let best = 1e9, bx = 0, bz = 0
      for (const [x, z] of HOLES) { const l = (F.p.x - x) ** 2 + (F.p.z - z) ** 2; if (l < best) (best = l), (bx = x), (bz = z) }
      acc.x += (bx - F.p.x) * 0.12, (acc.z += (bz - F.p.z) * 0.12), (acc.y += (-1.8 - F.p.y) * 0.2)
      // stay in the water; flee the hand
      if (F.p.y > -0.9) acc.y -= 3; if (F.p.y < BED + 0.8) acc.y += 3
      const r = Math.hypot(F.p.x, F.p.z + 1); if (r > 7) (acc.x -= (F.p.x / r) * 2), (acc.z -= ((F.p.z + 1) / r) * 2)
      let pl = 9 // the hand: the line under the cursor, at any depth; the fish dart away from it
      if (handOn) { q.copy(handO).addScaledVector(handD, Math.max(d.subVectors(F.p, handO).dot(handD), 0)); const pd = d.subVectors(F.p, q); pl = pd.length(); if (pl < 1.8) acc.addScaledVector(pd, 12 / (pl + 0.15) / pl) }
      const cd = d.subVectors(F.p, camera.position), cl = cd.length(); if (cl < 4.8) acc.addScaledVector(cd, (5 * (4.8 - cl)) / cl) // and keep clear of the lens
      F.v.addScaledVector(acc, dt), F.v.y *= 0.97
      const sp = F.v.length(); F.v.multiplyScalar(THREE.MathUtils.clamp(sp, 0.55, pl < 1.8 ? 3.2 : 1.4) / sp)
      F.p.addScaledVector(F.v, dt), (F.ph += dt * (8 + sp * 6))
    }
  }
  const up = V(0, 1, 0), mx = new THREE.Matrix4(), fwd = V(), side = V(), upv = V(), sd = V(), uu = V(), ff = V()
  const placeFish = () => {
    fish.forEach((F, i) => {
      fwd.copy(F.v).normalize(), side.crossVectors(up, fwd).normalize(), upv.crossVectors(fwd, side)
      F.roll = F.roll * 0.9 + THREE.MathUtils.clamp((F.pf.z * fwd.x - F.pf.x * fwd.z) * 40, -0.7, 0.7) * 0.1, F.pf.copy(fwd) // bank into the turn
      const c = Math.cos(F.roll) * F.s, sn = Math.sin(F.roll) * F.s
      sd.copy(side).multiplyScalar(c).addScaledVector(upv, sn), uu.copy(upv).multiplyScalar(c).addScaledVector(side, -sn), ff.copy(fwd).multiplyScalar(F.s)
      mx.makeBasis(sd, uu, ff).setPosition(F.p), shoal.setMatrixAt(i, mx), (swim.array[i] = F.ph)
    })
    shoal.instanceMatrix.needsUpdate = true, (swim.needsUpdate = true)
  }

  const ray = new THREE.Raycaster()
  let last = 0
  for (let i = 0; i < 400; i++) flock(1 / 60)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if ((handOn = pointer.active)) ray.setFromCamera(pointer, camera), handO.copy(ray.ray.origin), handD.copy(ray.ray.direction)
    if (dt > 0) flock(dt)
    placeFish()
    lights.forEach((l, k) => { l.intensity = 7 * (1 + Math.sin(p * TAU * 9 + k * 2) * 0.04 + Math.sin(p * TAU * 23 + k) * 0.03); l.getWorldPosition(LP[k]) })
    marchVolume()
  }
}, { loop: LOOP, eye: [0, -3.2, 6.4], fog: 0.075, bloom: 0.75, blend: 3, drift: 0.5, parallax: 0.35, dpr: 1 })
