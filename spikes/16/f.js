// f · diamond dust: a high valley on a bitterly cold, still night, the air full of diamond dust: ice crystals, hexagonal
// plates and columns a fraction of a millimetre across, hanging and glittering. The moon stands over the head of the valley
// and makes halos in them, and the halos are not painted: at setup the GPU ray-traces some thirty million rays of moonlight
// through hexagonal prisms of ice (a Monte Carlo pass: every vertex of a huge point cloud is one ray, entering a crystal on a
// face chosen by its projected area, refracting with the dispersion of ice at three wavelengths, reflecting or refracting at
// every face by the Fresnel equations, totally internally reflected where it must, until it gets out; each lands as one
// additive point in a sky map). Four crystal populations, each with its own orientation statistics: tumbling crystals of
// every shape (the 22° halo, a faint 46°), plates falling flat and wobbling a degree or two (the moon dogs, the parhelic
// circle, the circumzenithal arc, a pillar through the moon), columns lying flat (the upper and lower tangent arcs), and
// Parry columns, two faces held level (the Parry arc). The sky is that map, mixed by the population in the air: the halo
// hangs on shells round the eye so the near slopes cut it and the far ones don't, the moon drifts and the halos go with it.
// Near you the same map tells each crystal when to flash: a plate or a column glints, in the colour the prism gives it, when
// it tumbles through the orientation that sends the moon to your eye, so the 22° ring is made of sparks.
// Sixteen skiers are out on a night tour, a loop of track across the valley floor and the frozen river, each with a lantern
// on a staff over the shoulder: the sixteen lights. Each lantern raises a light pillar in the plates: reflections in the
// level faces of the crystals above it, as tall as the layer of crystals is deep, as wide as the plates wobble.
// Left alone the air turns over once a loop (a mix → plates → columns); click to move it on yourself, and watch the
// halos and the pillars form and fade.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm1, fbm2, ridged, halo, sky, paint } from './kit.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const N = 16, LOOP = 48
const MW = 1024, MH = 512, E0 = (22 * Math.PI) / 180     // the halo map: equirectangular, azimuth from the moon's, for a moon at E0
const PASSES = 8, RAYS = 1 << 20                           // per population: 8 × 1M rays
const POPS = [                                             // what's in the air, by click: weights for random / plates / columns / Parry
  [0.55, 0.85, 0.55, 0.4],                                 // a mix
  [0.3, 1.0, 0.0, 0.0],                                    // plates
  [0.9, 0.0, 1.0, 0.75],                                   // columns
]

go('diamond dust', ({ scene, camera, renderer }) => {
  camera.far = 2000, camera.updateProjectionMatrix()
  renderer.shadowMap.enabled = true, (renderer.shadowMap.type = THREE.PCFShadowMap)
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.1)), (scene.environmentIntensity = 0.1)
  scene.fog = new THREE.FogExp2(0x080c1a, 0.0032)
  const acc = new THREE.Color(C.accent), hz = new THREE.Color(C.haze), moonCol = new THREE.Color(0xdfeaf0).lerp(hz, 0.25)

  // ============================================================================================================== halos
  // ---- the Monte Carlo: one ray per instance of a single point, traced in the vertex shader, splatted into the atlas
  //      (four rows, one per population; r, g, b = the three wavelengths)
  const fblend = renderer.extensions.has('EXT_float_blend') && renderer.extensions.has('EXT_color_buffer_float')
  const atlas = new THREE.WebGLRenderTarget(MW, MH * 4, { type: fblend ? THREE.FloatType : THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false })
  {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)), (g.instanceCount = RAYS)
    const mc = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { seed0: { value: 0 }, pop: { value: 0 }, L: { value: V(0, Math.sin(E0), -Math.cos(E0)) }, wgt: { value: fblend ? 1 : 1 / 16 } },
      vertexShader: `precision highp float; precision highp int;
        uniform uint seed0; uniform int pop; uniform vec3 L; uniform float wgt;
        flat out vec3 vC;
        uint st;
        uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
        float rnd(){ st = pcg(st); return float(st >> 8u) * (1. / 16777216.); }
        float gauss(){ return sqrt(-2. * log(max(rnd(), 1e-7))) * cos(6.2831853 * rnd()); }
        // unpolarised Fresnel reflectance, eta = n1 / n2, c = cos of incidence (> 0); 1 past the critical angle
        float fres(float c, float eta){ float s2 = eta * eta * (1. - c * c); if (s2 >= 1.) return 1.; float ct = sqrt(1. - s2);
          float rs = (eta * c - ct) / (eta * c + ct), rp = (c - eta * ct) / (c + eta * ct); return .5 * (rs * rs + rp * rp); }
        // the hexagonal prism: six prism faces at distance 1 from the c axis (z), two basal faces at ±H
        vec3 fn(int k){ if (k < 6) { float a = float(k) * 1.0471976; return vec3(cos(a), sin(a), 0.); } return vec3(0., 0., k == 6 ? 1. : -1.); }
        void main(){
          st = pcg(uint(gl_InstanceID) * 1664525u + pcg(seed0));
          gl_PointSize = 1.; gl_Position = vec4(2., 2., 2., 1.); vC = vec3(0.);
          int ch = int(min(rnd() * 3., 2.)); float ni = ch == 0 ? 1.3070 : ch == 1 ? 1.3105 : 1.3165;   // ice at 656, 546, 436 nm
          // orientation: the c axis a and the roll psi about it, and the half-length H (apothem 1)
          vec3 a; float psi = rnd() * 6.2831853, H;
          if (pop == 0) { float z = rnd() * 2. - 1., ph = rnd() * 6.2831853, r = sqrt(1. - z * z); a = vec3(r * cos(ph), z, r * sin(ph)); H = rnd() < .5 ? mix(1.2, 3., rnd()) : mix(.1, .35, rnd()); }
          else if (pop == 1) { float sg = rnd() < .72 ? .016 : .085; a = normalize(vec3(gauss() * sg, 1., gauss() * sg)); H = mix(.07, .3, rnd()); }
          else { float ph = rnd() * 6.2831853; a = normalize(vec3(cos(ph), gauss() * .02, sin(ph))); H = mix(1.1, 3., rnd()); if (pop == 3) psi = 1.5707963 + gauss() * .035; }
          vec3 b1 = normalize(cross(a, abs(a.y) < .95 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), b2 = cross(a, b1);
          vec3 X = cos(psi) * b1 + sin(psi) * b2, Y = cross(a, X), Z = a;
          vec3 dw = -L, d = vec3(dot(dw, X), dot(dw, Y), dot(dw, Z));
          // the face it enters: by projected area
          float S = 1.1547005, w[8], tot = 0.;
          for (int k = 0; k < 8; k++) { float c = -dot(fn(k), d), A = k < 6 ? S * 2. * H : 3.4641016; w[k] = c > 0. ? A * c : 0.; tot += w[k]; }
          float r = rnd() * tot; int f = 7; bool got = false;
          for (int k = 0; k < 8; k++) { if (!got && r < w[k]) { f = k; got = true; } r -= w[k]; }
          vec3 n = fn(f), p;
          if (f < 6) { vec3 t = vec3(-n.y, n.x, 0.); p = n + t * (rnd() - .5) * S + vec3(0., 0., (rnd() * 2. - 1.) * H); }
          else { vec2 q = vec2(0.); for (int i = 0; i < 12; i++) { q = vec2(rnd() * 2. - 1., (rnd() * 2. - 1.) * S); if (abs(q.x) <= 1. && abs(dot(q, vec2(.5, .8660254))) <= 1. && abs(dot(q, vec2(-.5, .8660254))) <= 1.) break; } p = vec3(q, n.z * H); }
          vec3 o = vec3(0.); bool out_ = false;
          if (rnd() < fres(-dot(d, n), 1. / ni)) { o = reflect(d, n); out_ = true; }
          else {
            d = refract(d, n, 1. / ni);
            for (int b = 0; b < 16; b++) {
              float tm = 1e9; int hf = 0;
              for (int k = 0; k < 8; k++) { vec3 m = fn(k); float dn = dot(m, d); if (dn > 1e-6) { float t = ((k < 6 ? 1. : H) - dot(m, p)) / dn; if (t < tm) { tm = t; hf = k; } } }
              p += d * tm; vec3 m = fn(hf);
              if (rnd() < fres(dot(d, m), ni)) d = reflect(d, m); else { o = refract(d, -m, ni); out_ = true; break; }
            }
          }
          if (!out_) return;
          vec3 s = -(X * o.x + Y * o.y + Z * o.z);              // where in the sky you see this light
          if (dot(s, L) > .99997) return;                        // straight through: that's the moon itself
          float az = atan(s.x, -s.z), el = asin(clamp(s.y, -1., 1.));
          float u = az / 6.2831853 + .5, v = (float(pop) + el / 3.1415927 + .5) / 4.;
          gl_Position = vec4(u * 2. - 1., v * 2. - 1., 0., 1.);
          vC = vec3(ch == 0 ? 1. : 0., ch == 1 ? 1. : 0., ch == 2 ? 1. : 0.) * wgt;
        }`,
      fragmentShader: `precision highp float; flat in vec3 vC; out vec4 fc; void main(){ fc = vec4(vC, 1.); }`,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true,
    })
    const pts = new THREE.Points(g, mc); pts.frustumCulled = false
    const sc = new THREE.Scene(); sc.add(pts)
    const oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), ac = renderer.autoClear, t0 = performance.now()
    renderer.autoClear = false, renderer.setRenderTarget(atlas), renderer.setClearColor(0, 0), renderer.clear()
    for (let pop = 0; pop < 4; pop++) for (let k = 0; k < PASSES; k++) (mc.uniforms.pop.value = pop), (mc.uniforms.seed0.value = pop * 1000 + k + 1), renderer.render(sc, oc)
    renderer.setRenderTarget(null), (renderer.autoClear = ac)
    const px = new Float32Array(4); if (fblend) renderer.readRenderTargetPixels(atlas, MW / 2, MH / 2, 1, 1, px)   // (waits for the GPU)
    console.log(`halo Monte Carlo: ${4 * PASSES * RAYS} rays, ${(performance.now() - t0).toFixed(0)} ms, ${fblend ? 'float' : 'half'} blend`)
    g.dispose(), mc.dispose()
  }
  const NRM = 3 / (PASSES * RAYS) / (fblend ? 1 : 1 / 16)  // counts → fraction of a population's light (×3: one wavelength a ray)
  const OM = (TAU / MW) * (Math.PI / MH)                    // a texel's solid angle at the horizon

  // ---- the mix: the populations in the air now, summed into one radiance map (a small tent blur against the grain)
  const W4 = new THREE.Vector4(...POPS[0])
  const hnow = new THREE.WebGLRenderTarget(MW, MH, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, depthBuffer: false })
  const mix = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { atlas: { value: atlas.texture }, w: { value: W4 }, k: { value: NRM / OM } },
    vertexShader: `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `precision highp float; uniform sampler2D atlas; uniform vec4 w; uniform float k; in vec2 vUv; out vec4 fc;
      vec3 at(ivec2 q, int r){ q.x = (q.x + ${MW}) % ${MW}; q.y = clamp(q.y, 0, ${MH - 1}); return texelFetch(atlas, ivec2(q.x, q.y + r * ${MH}), 0).rgb; }
      void main(){
        ivec2 q = ivec2(gl_FragCoord.xy); vec3 c = vec3(0.);
        for (int r = 0; r < 4; r++) { if (w[r] <= 0.) continue; vec3 s = vec3(0.);
          for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) s += at(q + ivec2(i, j), r) * float((2 - abs(i)) * (2 - abs(j)));
          c += w[r] * s / 16.; }
        float el = (vUv.y - .5) * 3.1415927;
        fc = vec4(c * k / max(cos(el), .01), 1.);
      }`,
    depthTest: false, depthWrite: false,
  }))
  const mixS = new THREE.Scene(); mixS.add(mix); mix.frustumCulled = false
  const mixC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

  // ---- the moon: where it is now (it drifts a little, and the halos with it)
  const MOON = { az: 0, el: E0 }, mdir = V()
  const moonAt = p => { MOON.az = 0.055 * Math.sin(TAU * p), (MOON.el = E0 + 0.022 * Math.sin(TAU * p + 1.1)); mdir.set(Math.sin(MOON.az) * Math.cos(MOON.el), Math.sin(MOON.el), -Math.cos(MOON.az) * Math.cos(MOON.el)) }
  moonAt(0)
  const MU = { value: new THREE.Vector2(0, E0) }
  const SKYLOOK = `uniform vec2 moon; const float E0 = ${E0.toFixed(6)};
    vec2 hmuv(vec3 d){ float az = atan(d.x, -d.z) - moon.x, el = asin(clamp(d.y, -1., 1.)) - (moon.y - E0);
      return vec2(fract(az / 6.2831853 + .5), clamp(el / 3.1415927 + .5, .001, .999)); }`

  // ---- the halo in the air: shells round the eye, each a slice of the crystal-filled air; terrain nearer than a shell hides it
  const KH = { value: 0.045 }
  const shells = [5, 14, 36, 90, 220].map((r, i, a) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 96, 48), new THREE.ShaderMaterial({
      uniforms: { hmap: { value: hnow.texture }, moon: MU, k: KH, wt: { value: [0.12, 0.18, 0.22, 0.24, 0.24][i] }, tint: { value: moonCol } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D hmap; uniform float k, wt; uniform vec3 tint; varying vec3 vW; ${SKYLOOK}
        void main(){ vec3 d = normalize(vW - cameraPosition); vec3 c = texture2D(hmap, hmuv(d)).rgb * k;
          c = c / (1. + max(max(c.r, c.g), c.b) * 1.2);      // a soft knee: the brightest spots (the moon dogs) don't blow out
          gl_FragColor = vec4(c * tint * wt * mix(.18, 1., smoothstep(-.03, .1, d.y)), 1.); }`,   // below the horizon the air is the cold pool's thin bottom
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }))
    m.renderOrder = 5 + i, m.frustumCulled = false, scene.add(m)
    return m
  })

  // ================================================================================================================= sky
  sky(scene, { r: 1200, top: 0x04071a, horizon: 0x1a2350, glow: 0x162a40, gdir: [0, 0.35, -1], stars: 3000 })
  {
    // the moon: a disc with its maria, limb-darkened, and the aureole round it (small crystals scatter forward)
    const R = 950, g = new THREE.PlaneGeometry(1, 1)
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { col: { value: moonCol } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 col; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
        void main(){
          float A = 26.;                          // the quad is 26 moon radii across: disc, then aureole
          vec2 q = vUv * A; float r = length(q);
          float disc = smoothstep(1.03, .97, r);
          float mar = vn(q * 1.6 + 3.) * .6 + vn(q * 4. + 7.) * .4; mar = smoothstep(.45, .75, mar);
          float limb = sqrt(max(0., 1. - min(r * r, 1.)));
          vec3 c = col * disc * (1.7 - .55 * mar) * (.55 + .45 * limb);
          float au = exp(-max(r - 1., 0.) / 2.2) * .22 + exp(-max(r - 1., 0.) / 9.) * .05;
          c += col * au * (1. - disc);
          float e = smoothstep(1., .8, length(vUv));
          gl_FragColor = vec4(c * e, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }))
    const rad = R * Math.tan((0.7 * Math.PI) / 180)      // a 1.4° moon (bigger than the real one: it reads)
    m.scale.setScalar(rad * 26), (m.renderOrder = -8), scene.add(m)
    var MOONM = { m, R }
  }

  // ============================================================================================================== valley
  const RIV = z => -16 + 15 * Math.sin(z / 47 + 0.8) + 6 * Math.sin(z / 19 + 2)          // the river's line (x of z)
  const TR = { cx: 4, cz: -58, a: 46, b: 21 }                                              // the ski loop: an ellipse
  const H = (x, z) => {
    const xc = x - 10 * Math.sin(z / 110), side = Math.max(0, Math.abs(xc) - 82), far = Math.max(0, -z - 200)
    let h = 0.35 * (fbm2(x * 0.03, z * 0.03) - 0.5) + 0.12 * (fbm2(x * 0.3, z * 0.3) - 0.5)
    h += 150 * smooth(side / 260) ** 1.3 * (0.5 + 0.75 * ridged(x * 0.008 + 3, z * 0.008)) + 6 * smooth(side / 30) * fbm2(x * 0.05, z * 0.05)
    h += 110 * smooth(far / 420) ** 1.2 * (0.45 + 0.8 * ridged(x * 0.006, z * 0.006 + 5)) + 4 * smooth(far / 30) * fbm2(x * 0.05 + 3, z * 0.05)
    h += 9.5 * Math.exp(-((x * x) / (2 * 34 * 34) + ((z - 40) ** 2) / (2 * 30 * 30)))   // the rise you stand on
    h -= 0.9 * smooth(1 - Math.abs(x - RIV(z)) / 7.5)                                    // the river's bed
    return h
  }
  const snowC = new THREE.Color(0x5c6478), rockC = new THREE.Color(0x1c1e26), blue = new THREE.Color(0x404a66)
  {
    const n = 300, pos = [], idx = [], warp = u => Math.sign(u) * Math.abs(u) ** 1.8
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = warp(i / n * 2 - 1) * 900, z = 20 + warp(j / n * 2 - 1) * 900; pos.push(x, H(x, z), z) }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setIndex(idx), g.computeVertexNormals()
    paint(g, (c, x, y, z, nx, ny) => { const f = fbm2(x * 0.05, z * 0.05); c.copy(snowC).multiplyScalar(0.85 + 0.25 * f).lerp(blue, 0.25 * smooth((y - 30) / 80)).lerp(rockC, smooth((0.78 - ny) / 0.16) * (0.5 + 0.5 * fbm2(x * 0.1, z * 0.1))) })
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 })
    // the snow's own glitter: every few centimetres a grain with its own facet; it flashes when the facet bisects moon and eye
    mat.onBeforeCompile = sh => {
      sh.uniforms.mdir = { value: mdir }, (sh.uniforms.gcol = { value: moonCol })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWP; uniform vec3 mdir, gcol;
        float gh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`).replace('#include <dithering_fragment>', `#include <dithering_fragment>
        { float dd = distance(vWP, cameraPosition); if (dd < 150.) {
            vec3 cell = floor(vWP * 7.), r3 = vec3(gh(cell), gh(cell + 7.1), gh(cell + 13.7));
            vec3 nf = normalize(vec3(r3.x - .5, .55, r3.z - .5)), hv = normalize(mdir + normalize(cameraPosition - vWP));
            float g = pow(clamp(dot(nf, hv), 0., 1.), 600.) * step(.4, r3.y);
            vec2 fc = fract(vWP.xz * 7.) - .5; g *= smoothstep(.32, .06, length(fc));
            gl_FragColor.rgb += gcol * g * 1.6 * smoothstep(150., 60., dd); } }`)
    }
    mat.customProgramCacheKey = () => 'f16snow'
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true, scene.add(m)
  }
  // the frozen river: a ribbon of black ice in its bed, dusted with snow in drifts
  {
    const pos = [], col = [], idx = [], ice = new THREE.Color(0x141c2a), dust = new THREE.Color(0x48506a), c = new THREE.Color(); let k = 0
    for (let z = -420; z <= 70; z += 1.5) {
      const x = RIV(z), dx = (RIV(z + 0.5) - RIV(z - 0.5)), nl = Math.hypot(dx, 1), w = 5.5 + 1.5 * Math.sin(z * 0.07) + fbm1(z * 0.05) * 2
      for (const s of [-1, -0.5, 0, 0.5, 1]) {
        const px = x + (s * w) / nl, pz = z - (s * w * dx) / nl
        pos.push(px, Math.max(H(px, pz) + 0.05, -0.62), pz)
        c.copy(ice).lerp(dust, clamp(smooth((fbm2(px * 0.15, pz * 0.15) - 0.42) / 0.2) * 0.85 + Math.abs(s) * 0.3)), col.push(c.r, c.g, c.b)
      }
      if (k) for (let s = 0; s < 4; s++) { const a = (k - 1) * 5 + s, b = k * 5 + s; idx.push(a, b, a + 1, a + 1, b, b + 1) }
      k++
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)), g.setIndex(idx), g.computeVertexNormals()
    const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0, specularIntensity: 0.07, polygonOffset: true, polygonOffsetFactor: -2 })); m.receiveShadow = true, scene.add(m)
  }
  // the ski track: a pair of grooves round the loop
  const TP = th => V(TR.cx + TR.a * Math.cos(th), 0, TR.cz + TR.b * Math.sin(th))
  {
    const pos = [], idx = []; let k = 0
    for (let i = 0; i <= 400; i++) {
      const th = (i / 400) * TAU, p = TP(th), t = V(-TR.a * Math.sin(th), 0, TR.b * Math.cos(th)).normalize(), s = V(-t.z, 0, t.x)
      for (const o of [-0.45, -0.25, 0.25, 0.45]) { const q = p.clone().addScaledVector(s, o); pos.push(q.x, H(q.x, q.z) + 0.14, q.z) }
      if (k) for (const s0 of [0, 2]) { const a = (k - 1) * 4 + s0, b = k * 4 + s0; idx.push(a, b, a + 1, a + 1, b, b + 1) }
      k++
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.setIndex(idx), g.computeVertexNormals()
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x343a50, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3 })); m.receiveShadow = true, scene.add(m)
  }

  // ---- pines: tiers of cones, snow lying on what faces up, scattered over the slopes; a few close by
  {
    const tiers = [], dark = new THREE.Color(0x0b1410), sn = new THREE.Color(0x7a849a)
    // each tier a skirt of branches: a cone whose rim is ragged (tips in and out) and droops under its snow
    for (let k = 0; k < 6; k++) {
      const y = 1.2 + k * 1.35, r = 2.4 * (1 - k / 6.6) + 0.25, h = 2.6 - k * 0.12, c = new THREE.ConeGeometry(r, h, 16, 3), p = c.attributes.position
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), yy = p.getY(i), rad = Math.hypot(x, z); if (rad < 1e-3) continue
        const j = Math.round(((Math.atan2(z, x) + TAU) % TAU) / (TAU / 16)) % 16, f = (h / 2 - yy) / h, jag = 1 + (hash(k * 31 + j) - 0.5) * 0.7 * f
        p.setXYZ(i, x * jag, yy - 0.35 * f * f * jag, z * jag)
      }
      tiers.push(c.translate(0, y + 1.1, 0))
    }
    tiers.push(new THREE.CylinderGeometry(0.16, 0.24, 2.4, 6).translate(0, 1.2, 0))
    const g = mergeGeometries(tiers.map(t => t.toNonIndexed()))
    g.computeVertexNormals()
    paint(g, (c, x, y, z, nx, ny) => { const a = Math.atan2(z, x), s = ny > 0.3 && hash(Math.floor(a * 3) * 7 + Math.floor(y * 1.2)) > 0.3 ? 1 : 0; c.copy(dark).lerp(sn, s * (0.6 + 0.3 * hash(Math.floor(a * 5) + y))) })
    const pts = []; seed(41)
    const ell = (x, z) => Math.hypot((x - TR.cx) / TR.a, (z - TR.cz) / TR.b)
    for (let i = 0; i < 6000 && pts.length < 1100; i++) {
      const x = rr(-420, 420), z = rr(-560, 70), h = H(x, z)
      if (Math.abs(x - RIV(z)) < 10 || (ell(x, z) > 0.55 && ell(x, z) < 1.55)) continue
      if (Math.abs(x) < 30 && z > -30) continue                                           // keep the view down the valley open
      const xc = Math.abs(x - 10 * Math.sin(z / 110)) - 82, dens = 0.25 + smooth(xc / 40) * (1 - smooth((h - 90) / 30)) + (z < -260 ? 0.4 * (1 - smooth((h - 60) / 30)) : 0)
      if (rr() > dens * 0.7 || Math.hypot(x, z - 30) < 8) continue
      pts.push([x, h - 0.3, z, rr(0.7, 1.5), rr(TAU)])
    }
    for (const [x, z, s] of [[-26, 14, 1.6], [-33, 4, 1.3], [-21, 26, 1.9], [30, 10, 1.5], [37, 22, 1.8], [24, -2, 1.1], [-40, -8, 1.2]]) pts.push([x, H(x, z) - 0.3, z, s, hash(x) * TAU])
    const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), pts.length), mt = new THREE.Matrix4(), q = new THREE.Quaternion()
    pts.forEach(([x, y, z, s, r], i) => im.setMatrixAt(i, mt.compose(V(x, y, z), q.setFromAxisAngle(V(0, 1, 0), r), V(s * 0.85, s * (0.9 + 0.3 * hash(i)), s * 0.85))))
    im.castShadow = im.receiveShadow = true, scene.add(im)
  }

  // ---- light: the moon (a key from where it hangs, long shadows toward you), the sky's blue fill
  const ML = new THREE.DirectionalLight(moonCol, 1.1); ML.castShadow = true, ML.shadow.mapSize.set(2048, 2048)
  Object.assign(ML.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 10, far: 600 }), (ML.shadow.bias = -0.0006), (ML.shadow.normalBias = 0.08)
  ML.target.position.set(0, 0, -40), scene.add(ML, ML.target, new THREE.HemisphereLight(0x3a4a78, 0x0c0e18, 0.4))

  // ============================================================================================================ skiers
  const coat = [0x5a2430, 0x1e2a48, 0x5a4a2a, 0x2a3a30, 0x40284a, 0x6a6a72, 0x2a2a2e, 0x5a3420].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }))
  const darkM = new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.7 }), skiM = new THREE.MeshStandardMaterial({ color: 0x3a3236, roughness: 0.5 })
  const lampM = new THREE.MeshBasicMaterial({ color: acc.clone().lerp(new THREE.Color(0xffffff), 0.45).multiplyScalar(2.2) })
  const G = {
    torso: new THREE.CapsuleGeometry(0.2, 0.55, 4, 8), head: new THREE.SphereGeometry(0.13, 10, 8), hat: new THREE.ConeGeometry(0.14, 0.22, 8),
    pack: new THREE.BoxGeometry(0.32, 0.42, 0.2), leg: new THREE.BoxGeometry(0.13, 0.85, 0.14).translate(0, -0.42, 0), ski: new THREE.BoxGeometry(0.08, 0.03, 1.8),
    pole: new THREE.CylinderGeometry(0.012, 0.012, 1.25, 4).translate(0, -0.62, 0), staff: new THREE.CylinderGeometry(0.02, 0.02, 1.4, 5).translate(0, 0.7, 0),
    lamp: new THREE.CylinderGeometry(0.07, 0.09, 0.18, 8), cap: new THREE.ConeGeometry(0.1, 0.08, 8),
  }
  const SK = []
  for (let i = 0; i < N; i++) {
    const g = new THREE.Group(), cm = coat[(i % 2) * 3],   // (they move two places a loop: every other one alike, so it loops)
      add = (geo, mat, x, y, z, par = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z), (m.castShadow = true), par.add(m); return m }
    const body = new THREE.Group(); body.position.y = 1.0, g.add(body)
    add(G.torso, cm, 0, 0.42, 0, body), add(G.head, darkM, 0, 0.98, 0.02, body), add(G.hat, cm, 0, 1.12, 0.02, body), add(G.pack, darkM, 0, 0.5, -0.2, body)
    const legs = [-1, 1].map(s => { const l = new THREE.Group(); l.position.set(s * 0.1, 0.05, 0), body.add(l); add(G.leg, darkM, 0, 0, 0, l); return l })
    const skis = [-1, 1].map(s => add(G.ski, skiM, s * 0.12, 0.03, 0.15))
    const poles = [-1, 1].map(s => { const pg = new THREE.Group(); pg.position.set(s * 0.3, 0.55, 0.05), body.add(pg); add(G.pole, darkM, 0, 0, 0, pg); return pg })
    const staff = new THREE.Group(); staff.position.set(0.12, 0.45, -0.24), (staff.rotation.x = -0.35), body.add(staff); add(G.staff, darkM, 0, 0, 0, staff)
    const lantern = new THREE.Group(); lantern.position.set(0, 1.4, 0), staff.add(lantern)
    const lc = new THREE.Group(); lantern.add(lc); add(G.lamp, lampM, 0, -0.17, 0, lc).castShadow = false; add(G.cap, darkM, 0, -0.04, 0, lc)
    const glow = halo(acc.clone().lerp(new THREE.Color(0xffffff), 0.2), 3.2, 0.9); glow.position.y = -0.17, lc.add(glow)
    scene.add(g), SK.push({ g, body, legs, skis, poles, lantern, lc, glow, ph: (i % 2) * 0.5 })
  }
  // a faint pool of lantern light on the snow under each
  const poolG = new THREE.CircleGeometry(4, 24).rotateX(-Math.PI / 2), poolM = new THREE.ShaderMaterial({
    uniforms: { col: { value: acc } }, vertexShader: `varying vec2 vU; void main(){ vU = position.xz / 4.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform vec3 col; varying vec2 vU; void main(){ float r = length(vU); gl_FragColor = vec4(col * .22 * exp(-r * r * 4.), 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4,
  })
  const pools = SK.map(() => { const m = new THREE.Mesh(poolG, poolM); scene.add(m); return m })

  // ---- the pillars: one quad per lantern, turned to face you about the vertical, carried up through the plate layer
  const PW = { value: 1 }, pillB = new Float32Array(N * 4 * 3)
  const pillar = (() => {
    const cor = [], idx = []
    for (let i = 0; i < N; i++) { cor.push(-1, 0, 1, 0, -1, 1, 1, 1); const a = i * 4; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pillB, 3)), g.setAttribute('cor', new THREE.Float32BufferAttribute(cor, 2)), g.setIndex(idx)
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { col: { value: acc.clone().lerp(new THREE.Color(0xffffff), 0.3) }, k: PW, time: U.time },
      vertexShader: `attribute vec2 cor; varying vec2 vC; varying float vH;
        void main(){
          vec3 b = position; vec3 v = b - cameraPosition; vec3 r = normalize(vec3(-v.z, 0., v.x));
          // the pillar: reflections in level plates of a layer 45 m deep reach up to twice that; tilts of a few degrees spread it
          float h = cor.y * 70., w = .8 + h * .025;
          vec3 p = b + vec3(0., h, 0.) + r * cor.x * w; vC = cor; vH = h;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `uniform vec3 col; uniform float k, time; varying vec2 vC; varying float vH;
        float hs(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          float x = vC.x, a = exp(-x * x * 4.) * exp(-vH / 20.) * smoothstep(0., 4., vH) + exp(-x * x * 16.) * exp(-vH / 4.) * .5;
          float gl = hs(floor(gl_FragCoord.xy * .5) + floor(time * 15.) * 7.13); a *= .65 + .7 * pow(gl, 6.) ;  // glitter: it's made of crystals
          gl_FragColor = vec4(col * a * k * .09, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    }))
    m.frustumCulled = false, (m.renderOrder = 4), scene.add(m)
    return m
  })()

  // ========================================================================================================= the dust
  // crystals in a box that rides with the eye; each one a plate, a column, a Parry column or a tumbler; it is seen only when
  // it sends you moonlight: how much the halo map says its kind sends that way, concentrated into the brief moment its
  // tumble lines it up
  const ND = 40000, A1 = new Float32Array(ND * 4), A2 = new Float32Array(ND * 4); seed(77)
  for (let i = 0; i < ND; i++) A1.set([rr(), rr(), rr(), rr()], i * 4), A2.set([Math.floor(rr(4)), rr(0.08, 0.92), 1 + Math.floor(rr(5)), rr(TAU)], i * 4)
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ND * 3), 3)), dg.setAttribute('a1', new THREE.BufferAttribute(A1, 4)), dg.setAttribute('a2', new THREE.BufferAttribute(A2, 4))
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { phase: U.phase, res: U.res, atlas: { value: atlas.texture }, w: { value: W4 }, k: { value: NRM / OM }, kh: KH, moon: MU, tint: { value: moonCol }, mdir: { value: mdir }, lo: { value: V(-17, -4, -38) }, size: { value: V(34, 16, 44) } },
    vertexShader: `precision highp float; uniform float phase, k, kh; uniform vec2 res; uniform sampler2D atlas; uniform vec4 w; uniform vec3 lo, size, tint, mdir;
      in vec4 a1, a2; out vec3 vC; out float vA;
      ${SKYLOOK}
      void main(){
        int ty = int(a2.x);
        // drifting down through the box a whole number of times a loop, swaying on the air
        float u = fract(a1.y + phase * (1. + floor(a1.w * 2.)));
        vec3 p = vec3(a1.x * size.x + .6 * sin(6.2831853 * (phase * 2. + a1.z)), size.y * (1. - u), a1.z * size.z + .6 * cos(6.2831853 * (phase + a1.x)));
        vec3 rel = lo + mod(p - cameraPosition - lo, size), q = (rel - lo) / size;
        vec3 e3 = smoothstep(0., .1, q) * smoothstep(1., .9, q); float edge = e3.x * e3.y * e3.z;
        vec3 wp = cameraPosition + rel, d = normalize(rel); float dist = length(rel);
        vec2 uv = hmuv(d); ivec2 px = ivec2(int(uv.x * ${MW}.), min(int(uv.y * ${MH}.), ${MH - 1}) + ty * ${MH});
        float el = (uv.y - .5) * 3.1415927;
        vec3 L = texelFetch(atlas, px, 0).rgb * k / max(cos(el), .01) * kh;
        float alive = smoothstep(a2.y - .08, a2.y + .08, w[ty]);
        // the tumble: a flash once each turn, brief and bright (mean 1)
        float fl = pow(max(0., cos(6.2831853 * (phase * a2.z * 7. + a2.w))), 70.) * 14.;
        vec3 c = L * fl * alive * 16.;
        float fwd = max(0., dot(d, mdir)); c += tint * (.012 + .05 * pow(fwd, 400.)) * alive;   // faint shimmer, brighter toward the moon
        c *= edge * clamp(7. / dist, .35, 1.6);
        c = min(c, vec3(3.5));
        vec4 mv = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mv;
        float s = clamp(16. / dist, 1.6, 8.) * res.y / 1080.;
        gl_PointSize = s * (1. + min(dot(c, vec3(.33)), 2.) * .35); vC = c; vA = a2.w + phase * 6.2831853 * (a2.z - 3.);
      }`,
    fragmentShader: `precision highp float; in vec3 vC; in float vA; out vec4 fc;
      void main(){ vec2 q = (gl_PointCoord - .5) * 2.; q = mat2(cos(vA), -sin(vA), sin(vA), cos(vA)) * q;
        float hx = max(abs(q.x) * .8660254 + abs(q.y) * .5, abs(q.y));          // a hexagon
        float a = smoothstep(1., .75, hx), core = exp(-dot(q, q) * 7.);
        float face = .55 + .45 * step(0., q.x * .5 + q.y * .8660254);                 // two facets catching differently
        fc = vec4(vC * (a * .45 * face + core), 1.); if (a + core < .01) discard; }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))
  dust.frustumCulled = false, (dust.renderOrder = 10), scene.add(dust)

  // ========================================================================================================== the loop
  // the population in the air: it cycles mix → plates → columns over the loop; a click moves it on (and the cycle with it)
  let off = 0, offT = 0
  renderer.domElement.addEventListener('pointerdown', () => { if (!REC) offT = Math.round(offT) + 1 })
  const popAt = q => {
    const i = Math.floor(q), f = smooth(clamp((q - i - 0.5) / 0.4)), a = POPS[((i % 3) + 3) % 3], b = POPS[(((i + 1) % 3) + 3) % 3]
    return a.map((x, k) => lerp(x, b[k], f))
  }
  const ms = new THREE.Vector2(), tmp = V()
  const fovFor = asp => clamp((2 * Math.atan(Math.tan((49 * Math.PI) / 180) / asp) * 180) / Math.PI, 60, 98)

  return (t, p) => {
    // the moon and the population
    moonAt(p), MU.value.set(MOON.az, MOON.el)
    if (!REC) off += (offT - off) * 0.025
    const w = popAt(3 * p + off); W4.set(...w)
    PW.value = clamp(w[1] + 0.25 * w[3])
    renderer.setRenderTarget(hnow), renderer.render(mixS, mixC), renderer.setRenderTarget(null)
    MOONM.m.position.copy(camera.position).addScaledVector(mdir, MOONM.R), MOONM.m.lookAt(camera.position)
    ML.position.copy(ML.target.position).addScaledVector(mdir, 300)

    // the camera: on the rise, looking up the valley at the moon; a slow sway, the mouse turns the head a little
    if (pointer.active && !REC) ms.lerp(pointer, 0.04)
    const a = TAU * p, cx = 3 * Math.sin(a), cz = 31 + 2 * Math.cos(a)
    camera.fov = fovFor(camera.aspect), camera.updateProjectionMatrix()
    camera.position.set(cx, H(cx, cz) + 1.8, cz)
    const yaw = 0.07 * Math.sin(a + 0.6) + ms.x * 0.08, pitch = 0.27 + 0.045 * Math.sin(2 * a) + ms.y * 0.05
    camera.lookAt(tmp.set(camera.position.x + Math.sin(yaw) * Math.cos(pitch) * 10, camera.position.y + Math.sin(pitch) * 10, camera.position.z - Math.cos(yaw) * Math.cos(pitch) * 10))
    shells.forEach(s => s.position.copy(camera.position))

    // the skiers: round the loop, two places on per loop of the piece, kick and glide
    SK.forEach((s, i) => {
      const th = TAU * (i / N + (2 * p) / N) + 0.3, P = TP(th), T = V(-TR.a * Math.sin(th), 0, TR.b * Math.cos(th)).normalize()
      s.g.position.set(P.x, H(P.x, P.z), P.z), (s.g.rotation.y = Math.atan2(T.x, T.z))
      const k = TAU * (p * 40 + s.ph), sw = Math.sin(k)
      s.legs[0].rotation.x = 0.45 * sw, (s.legs[1].rotation.x = -0.45 * sw)
      s.skis[0].position.z = 0.15 + 0.35 * sw, (s.skis[1].position.z = 0.15 - 0.35 * sw)
      s.poles[0].rotation.x = -0.3 - 0.5 * sw, (s.poles[1].rotation.x = -0.3 + 0.5 * sw)
      s.body.rotation.x = 0.18 + 0.04 * Math.cos(2 * k), (s.body.position.y = 1.0 + 0.04 * Math.cos(2 * k))
      s.lc.rotation.x = 0.35 + 0.12 * Math.sin(k + 0.8)
      s.g.updateMatrixWorld(true), s.glow.getWorldPosition(tmp)
      pools[i].position.set(tmp.x, H(tmp.x, tmp.z) + 0.06, tmp.z)
      s.glow.material.opacity = 0.85 + 0.1 * Math.sin(TAU * (p * 24 + s.ph))
      for (let c = 0; c < 4; c++) pillB.set([tmp.x, tmp.y, tmp.z], (i * 4 + c) * 3)
    })
    pillar.geometry.attributes.position.needsUpdate = true
  }
}, { loop: LOOP, eye: [0, 10, 30], fog: 0.0032, bloom: 0.55, poster: 0.3, parallax: 0, drift: 0 })
