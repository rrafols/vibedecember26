import { go, THREE, C, U, R, TAU, noise, pointer, raymarch } from '../../lib/stage.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'

// c · one star: a polar sea under one low star. The swell is 36 Gerstner waves whose speeds obey deep-water dispersion
// (ω² = g·k), each chosen to cross a whole number of times per loop, plus 16 capillary ripples for glitter. The water
// reflects the sky by Fresnel, glitters with the star (GGX), glows through its crests and foams where the surface folds
// (the Jacobian of the waves). Over it, a cloud deck silvered round the star. Ice floes, cut from a Voronoi diagram, ride
// the swell, heaving and tilting with the waves longer than they are; a faceted berg stands off. The mouse rains ripples
// into the water near you (a wave-equation sim on the GPU) and draws the star along the horizon.
const LOOP = 24, G = 9.81, NW = 36, ND = 16, NT = NW + ND, CHOP = 0.8
const hash = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const vn = (x, y, z = 0) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = t => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), L = (a, b, t) => a + (b - a) * t
  return L(L(L(hash(X, Y, Z), hash(X + 1, Y, Z), u), L(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), u), v), L(L(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), u), L(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1
}

// the spectrum: wave i crosses n_i times per loop, so ω = 2πn/LOOP and, by dispersion, k = ω²/g
const waves = []
for (let i = 0; i < NT; i++) {
  const n = i < NW ? Math.round(5 * 12 ** (i / (NW - 1))) : 62 + (i - NW) * 6, w = (TAU * n) / LOOP, k = (w * w) / G
  const ang = Math.PI / 2 + 0.15 + R(-1, 1) * (0.35 + 0.9 * Math.min(1, i / NW)), A = 0.0065 * (TAU / k) ** 0.85 * R(0.6, 1.2)
  waves.push({ d: [Math.cos(ang), Math.sin(ang)], k, A, n, phi: R(TAU), Q: i < NW ? CHOP / (k * A * NW) : 0 })
}
const surf = (x, z, r, p) => { // the swell as a floe of radius r feels it: shorter waves average out under it
  let h = 0, dx = 0, dz = 0
  for (let i = 0; i < NW; i++) {
    const w = waves[i], A = w.A / (1 + (w.k * r) ** 2), th = w.k * (w.d[0] * x + w.d[1] * z) - TAU * w.n * p + w.phi, c = Math.cos(th) * w.Q * A
    h += A * Math.sin(th), (dx += c * w.d[0]), (dz += c * w.d[1])
  }
  return [h, dx, dz]
}

const WAV = `
  uniform vec4 W0[${NT}], W1[${NT}]; uniform float phase;
  void waves(vec2 x, float dist, float fk, int i0, int i1, inout vec3 P, inout vec3 N, inout float J){
    for (int i = i0; i < i1; i++) {
      vec4 a = W0[i], b = W1[i];
      float fl = a.z * dist * fk, A = a.w / (1. + fl * fl);       // filtered with distance, so the far sea doesn't alias
      float th = a.z * dot(a.xy, x) - 6.2831853 * b.x * phase + b.y, s = sin(th), c = cos(th), WA = a.z * A;
      P.xz += b.z * A * a.xy * c; P.y += A * s;
      N.xz -= a.xy * WA * c; N.y -= b.z * WA * s; J -= b.z * WA * s;
    }
  }`
const RIP = `
  uniform sampler2D tRip; uniform vec4 ripR; uniform float ripOn;
  float rip(vec2 x){
    vec2 u = (x - ripR.xy) / ripR.zw;
    if (ripOn < .5 || u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) return 0.;
    vec2 e = smoothstep(0., .12, u) * smoothstep(1., .88, u); return texture2D(tRip, u).x * e.x * e.y;
  }`
const SKY = `
  uniform vec3 sdir, ink, accent, bgc, haze;
  vec3 starC(){ return mix(accent, ink, .45); }
  float clouds(vec3 rd){
    if (rd.y < .001) return 0.;
    vec2 uv = rd.xz / (rd.y + .04) * .9, dr = vec2(cos(phase * 6.2831853), sin(phase * 6.2831853)) * .3;
    float n = snoise(vec3(uv * .35 + dr, 1.)) * .55 + snoise(vec3(uv * .9 - dr * 1.4, 4.)) * .3 + snoise(vec3(uv * 2.3 + dr * 2., 7.)) * .15;
    return smoothstep(-.05, .55, n) * smoothstep(.0, .08, rd.y);
  }
  vec3 sky(vec3 rd){
    float sd = max(dot(rd, sdir), 0.), y = max(rd.y, 0.), cl = clouds(rd);
    vec3 c = bgc + (accent * .02 + ink * .008) * exp(-y * 12.) + haze * .14 * smoothstep(.005, .14, y) * (1. - pow(sd, 6.) * .75) * (.55 + .45 * snoise(vec3(rd.x * 2.5, y * 5., 2.))) + starC() * (pow(sd, 24.) * .015 + pow(sd, 3.) * .002);
    vec3 cc = bgc * .4 + haze * .09 * smoothstep(.0, .1, y) * (1. - pow(sd, 8.) * .8) + starC() * (pow(sd, 90.) * .25 + pow(sd, 14.) * .04 + pow(sd, 3.) * .004);   // cloud: dark, silver-edged near the star
    c = mix(c, cc, cl * .9);
    return c + starC() * (pow(sd, 60000.) * 30. + pow(sd, 4000.) * .2) * (1. - cl * .85);
  }`

go('one star', ({ scene, camera, renderer }) => {
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.15)), (scene.environmentIntensity = 0.04) // the star lights this world
  const sdir = new THREE.Vector3(), EL = 0.085, starCol = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.45)
  const setStar = a => sdir.set(Math.sin(a), EL, -Math.cos(a)).normalize()
  setStar(0)
  const starLight = new THREE.DirectionalLight(starCol, 1.6)
  scene.add(starLight)
  const skyLight = new THREE.DirectionalLight(C.haze, 0.4) // the lilac upper sky lights the ice from above and behind you
  skyLight.position.set(-3, 10, 8), scene.add(skyLight)

  // ripples: the wave equation on a 256² grid over the water in front of you
  const rgpu = new GPUComputationRenderer(256, 256, renderer)
  const rVar = rgpu.addVariable('tR', `
    uniform vec2 drop; uniform float amt;
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy, e = 1. / resolution.xy; vec4 c = texture2D(tR, uv);
      float s = texture2D(tR, uv + vec2(e.x, 0.)).x + texture2D(tR, uv - vec2(e.x, 0.)).x + texture2D(tR, uv + vec2(0., e.y)).x + texture2D(tR, uv - vec2(0., e.y)).x;
      vec2 d = (uv - drop) * resolution.xy;
      gl_FragColor = vec4((s * .5 - c.y) * .992 + amt * exp(-dot(d, d) * .15), c.x, 0., 1.);
    }`, rgpu.createTexture())
  rgpu.setVariableDependencies(rVar, [rVar])
  Object.assign(rVar.material.uniforms, { drop: { value: new THREE.Vector2(-1, -1) }, amt: { value: 0 } })
  const err = rgpu.init()
  if (err) throw new Error(err)

  const SU = { ...U, sdir: { value: sdir }, bgc: { value: new THREE.Color(C.bg) },
    W0: { value: waves.map(w => new THREE.Vector4(w.d[0], w.d[1], w.k, w.A)) }, W1: { value: waves.map(w => new THREE.Vector4(w.n, w.phi, w.Q, 0)) },
    tRip: { value: null }, ripR: { value: new THREE.Vector4(-10, -8, 20, 20) }, ripOn: { value: 0 } }

  // the sky, behind everything
  const sky = raymarch(noise + 'uniform float phase;' + SKY + `
    varying vec3 vRay;
    void main(){ vec3 rd = normalize(vRay); rd.y = max(rd.y, 0.); gl_FragColor = vec4(sky(normalize(rd)), 1.); }`, SU)
  sky.material.transparent = false, (sky.renderOrder = -1), scene.add(sky)

  // the sea: a grid dense at your feet and stretched to the horizon
  const NX = 700, NZ = 700, g = new THREE.PlaneGeometry(1, 1, NX - 1, NZ - 1), gp = g.attributes.position, guv = g.attributes.uv
  for (let i = 0; i < gp.count; i++) { const u = guv.getX(i), v = guv.getY(i), z = 14 - 400 * v ** 2.3; gp.setXYZ(i, (u * 2 - 1) * (8 + (14 - z) * 1.1), 0, z) }
  const sea = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: SU, side: THREE.DoubleSide,
    vertexShader: WAV + RIP + `
      varying vec2 vX; varying vec3 vP;
      void main(){
        vec2 x = position.xz; float dist = length(vec3(x.x, 0., x.y) - cameraPosition);
        vec3 P = vec3(x.x, 0., x.y), N = vec3(0., 1., 0.); float J = 1.;
        waves(x, dist, .01, 0, ${NW}, P, N, J);
        P.y += rip(x) * .06;
        vX = x; vP = P; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.);
      }`,
    fragmentShader: noise + WAV + RIP + SKY + `
      varying vec2 vX; varying vec3 vP;
      void main(){
        float dist = length(vP - cameraPosition);
        vec3 P = vec3(0.), N = vec3(0., 1., 0.); float J = 1.;
        waves(vX, dist, .005, 0, ${NT}, P, N, J);
        if (ripOn > .5) { float e = ripR.z / 256.; N.xz -= vec2(rip(vX + vec2(e, 0.)) - rip(vX - vec2(e, 0.)), rip(vX + vec2(0., e)) - rip(vX - vec2(0., e))) / (2. * e) * .06; }
        N = normalize(N);
        vec3 V = normalize(cameraPosition - vP), Rf = reflect(-V, N); Rf.y = abs(Rf.y);
        float nv = clamp(dot(N, V), 0., 1.), F = .02 + .98 * pow(1. - nv, 5.);
        vec3 col = mix(bgc * .5 + haze * .004, sky(normalize(Rf)), F);
        vec3 H = normalize(V + sdir); float nh = clamp(dot(N, H), 0., 1.), a2 = .0009, dd = nh * nh * (a2 - 1.) + 1.;
        col += starC() * a2 / (3.14159 * dd * dd) * F * .06;                                          // glitter (GGX)
        col += accent * .03 * clamp(vP.y * 2.5, 0., 1.) * pow(clamp(dot(-V, sdir) * .5 + .5, 0., 1.), 6.); // light through the crests
        float foam = smoothstep(.62, .2, J) * (.55 + .45 * snoise(vec3(vX * 3., 2.)));
        col += (ink * .02 + starC() * .04) * foam;                                                       // where the surface folds over
        float fog = 1. - exp(-dist * dist * 3.5e-5);
        gl_FragColor = vec4(mix(col, sky(normalize(vec3(-V.x, 0., -V.z))), fog), 1.);
      }`,
  }))
  sea.frustumCulled = false, scene.add(sea)

  // ice: Voronoi cells, shrunk apart, thinned out, extruded into bevelled floes
  const iceMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(C.ink).lerp(new THREE.Color(0x9fd8e0), 0.3).multiplyScalar(0.32), roughness: 0.35, flatShading: true, emissive: new THREE.Color(C.haze).multiplyScalar(0.012) })
  const clip = (poly, nx, nz, d) => {
    const out = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = a[0] * nx + a[1] * nz - d, db = b[0] * nx + b[1] * nz - d
      if (da <= 0) out.push(a)
      if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) }
    }
    return out
  }
  const seeds = Array.from({ length: 220 }, () => [R(-26, 26), R(-70, -7)]), keep = seeds.map(() => R() > 0.5), floes = []
  seeds.forEach(([sx, sz], i) => {
    if (!keep[i]) return
    let poly = [[-30, -75], [30, -75], [30, -3], [-30, -3]]
    seeds.forEach(([tx, tz], j) => { if (i !== j) { const nx = tx - sx, nz = tz - sz; poly = clip(poly, nx, nz, (nx * (sx + tx)) / 2 + (nz * (sz + tz)) / 2) } })
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cz = poly.reduce((s, p) => s + p[1], 0) / poly.length, k = R(0.62, 0.85)
    const local = poly.map(([x, z]) => [(x - cx) * k, (z - cz) * k]), r = Math.max(...local.map(([x, z]) => Math.hypot(x, z)))
    if (r < 0.4) return
    const thick = R(0.25, 0.55), geo = new THREE.ExtrudeGeometry(new THREE.Shape(local.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: thick, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.08, bevelSegments: 2 })
    geo.rotateX(-Math.PI / 2).translate(0, thick * 0.18 - thick - 0.06, 0)
    const mesh = new THREE.Mesh(geo, iceMat)
    scene.add(mesh), floes.push({ mesh, cx, cz, r })
  })
  // the berg: a displaced, faceted lump, cut flat under the water
  const bg = new THREE.IcosahedronGeometry(1, 4), bp = bg.attributes.position
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), f = 1 + 0.32 * vn(x * 1.6 + 5, y * 1.6, z * 1.6) + 0.12 * vn(x * 4, y * 4 + 9, z * 4)
    bp.setXYZ(i, x * f * 5, Math.max(y * f, -0.3) * 2.8 * (1 - 0.25 * Math.max(0, x)), z * f * 3.5)
  }
  bg.computeVertexNormals()
  const berg = new THREE.Mesh(bg, iceMat)
  berg.position.set(-15, -0.4, -78), (berg.rotation.y = 0.5), scene.add(berg)

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), prev = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3()
  let az = 0
  return (t, p) => {
    const RU = rVar.material.uniforms
    RU.amt.value = 0
    if (pointer.active) {
      az += (pointer.x * 0.5 - az) * 0.03, (SU.ripOn.value = 1)
      if (ray.setFromCamera(pointer, camera), ray.ray.intersectPlane(plane, hit)) {
        const R4 = SU.ripR.value
        RU.drop.value.set((hit.x - R4.x) / R4.z, (hit.z - R4.y) / R4.w), (RU.amt.value = Math.min(1, hit.distanceTo(prev) * 3)), prev.copy(hit)
      }
      rgpu.compute()
    }
    SU.tRip.value = rgpu.getCurrentRenderTarget(rVar).texture
    setStar(az), starLight.position.copy(sdir).multiplyScalar(100)
    // each floe floats on the swell it can feel: heave from the mean height under it, tilt from the slope across it
    for (const f of floes) {
      const [h, dx, dz] = surf(f.cx, f.cz, f.r * 0.5, p), s = f.r * 0.7
      const hx = surf(f.cx + s, f.cz, f.r * 0.5, p)[0] - surf(f.cx - s, f.cz, f.r * 0.5, p)[0], hz = surf(f.cx, f.cz + s, f.r * 0.5, p)[0] - surf(f.cx, f.cz - s, f.r * 0.5, p)[0]
      f.mesh.position.set(f.cx + dx, h, f.cz + dz), f.mesh.quaternion.setFromUnitVectors(Y, nrm.set(-hx / (2 * s), 1, -hz / (2 * s)).normalize())
    }
  }
}, { loop: LOOP, eye: [0, 1.4, 12], fog: 0.008, bloom: 0.45, drift: 0.5, dpr: 1.5 })
