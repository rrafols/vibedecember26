import { go, THREE, C, U, R, TAU, noise, pointer, raymarch } from '../../lib/stage.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'

// a · ash: one live coal hanging in a dark room full of ash. 262 144 flakes are simulated on the GPU: carried by curl-noise
// turbulence, settling under gravity, heated as they pass the coal and lifted in its convection plume, which draws air in
// at its foot and twists as it rises. Each flake is a tumbling sliver lit only by the coal, so the room is drawn by what
// the light touches. The coal itself is a cracked, glowing lump inside its own rising smoke. Drag the mouse to stir the air.
const S = 512, LO = [-7, -4.5, -6], SZ = [14, 9.5, 10]
const v3 = a => `vec3(${a.map(x => x.toFixed(2)).join(', ')})`
const curl = noise + `
vec3 curl(vec3 p){
  const float e = .08; vec3 dx = vec3(e, 0., 0.), dy = vec3(0., e, 0.), dz = vec3(0., 0., e), o1 = vec3(31.4, 7.7, 19.1), o2 = vec3(-12.3, 41.9, 3.3);
  float a = snoise(p + o2 + dy) - snoise(p + o2 - dy), b = snoise(p + o1 + dz) - snoise(p + o1 - dz);
  float c = snoise(p + dz) - snoise(p - dz), d = snoise(p + o2 + dx) - snoise(p + o2 - dx);
  float f = snoise(p + o1 + dx) - snoise(p + o1 - dx), g = snoise(p + dy) - snoise(p - dy);
  return vec3(a - b, c - d, f - g) / (2. * e);
}`

go('ash', ({ scene, camera, renderer }) => {
  const emberAt = (p, out) => { const q = p * TAU; return out.set(Math.sin(q) * 1.5, Math.sin(q * 2) * 0.45 - 0.5, Math.cos(q) * 1.1) }
  const glow = { value: 1 }

  // the coal: a displaced lump, charcoal plates split by glowing cracks (3D Voronoi edges), hotter at its rim
  const coal = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 24), new THREE.ShaderMaterial({
    uniforms: { ...U, glow },
    vertexShader: noise + `
      varying vec3 vO, vV;
      void main(){
        vec3 p = position * (1. + snoise(position * 6.) * .16 + snoise(position * 17.) * .05);
        vO = position * 7.; vec4 mv = modelViewMatrix * vec4(p, 1.); vV = mv.xyz; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 accent, ink; uniform float glow; varying vec3 vO, vV;
      vec3 h3(vec3 p){ p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
      void main(){
        vec3 i = floor(vO), f = fract(vO); float f1 = 9., f2 = 9.;
        for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec3 g = vec3(x, y, z), d = g + h3(i + g) - f; float l = dot(d, d);
          if (l < f1) { f2 = f1; f1 = l; } else if (l < f2) f2 = l;
        }
        float edge = sqrt(f2) - sqrt(f1), crack = smoothstep(.07, .0, edge), core = smoothstep(.018, .0, edge);
        vec3 n = normalize(cross(dFdx(vV), dFdy(vV))); float rim = 1. - abs(n.z);
        vec3 c = vec3(.006) + accent * (.12 * rim * rim * rim + .01) * glow + accent * crack * 2.2 * glow + mix(accent, ink, .5) * core * 3. * glow;
        gl_FragColor = vec4(c, 1.);
      }`,
  }))
  scene.add(coal)

  // the simulation: position + temperature, velocity
  const gpu = new GPUComputationRenderer(S, S, renderer)
  const p0 = gpu.createTexture(), w0 = gpu.createTexture()
  for (let i = 0; i < S * S; i++) p0.image.data.set([LO[0] + R(SZ[0]), LO[1] + R(SZ[1]), LO[2] + R(SZ[2]), 0], i * 4)
  const posVar = gpu.addVariable('texturePos', curl + `
    uniform float dt; uniform vec3 ember;
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(texturePos, uv); vec3 v = texture2D(textureVel, uv).xyz;
      vec3 p = P.xyz + v * dt; float r = distance(p, ember);
      float T = clamp(P.w + dt * (4. / (1. + r * r * 9.) - P.w * .6), 0., 4.);
      vec3 q = ${v3(LO)} + mod(p - ${v3(LO)}, ${v3(SZ)});
      if (distance(p, q) > .01) T = 0.;        // left the room: comes back in cold on the other side
      gl_FragColor = vec4(q, T);
    }`, p0)
  const velVar = gpu.addVariable('textureVel', curl + `
    uniform float dt, time, mouseOn; uniform vec3 ember, mouse, mouseV;
    void main(){
      vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(texturePos, uv), V = texture2D(textureVel, uv);
      vec3 p = P.xyz, v = V.xyz;
      vec3 f = curl(p * .22 + vec3(0., -time * .04, time * .015)) * .5 + curl(p * .8 + vec3(11., time * .1, 0.)) * .15;  // turbulence
      f.y += P.w * 1.3 - .14;                                                     // buoyancy of the heated air, against gravity
      vec3 d = p - ember; float r = length(d);
      f += d / max(r, 1e-3) * 2.5 * exp(-r * r * 20.);                           // the hot boundary layer keeps flakes off the coal
      vec2 ax = ember.xz - p.xz; float h = p.y - ember.y;
      float k = exp(-dot(ax, ax) * .7) * smoothstep(-.8, .2, h) * exp(-max(h, 0.) * .35);
      f.xz += (ax * .8 + vec2(-ax.y, ax.x) * .9) * k;                             // the plume draws air in at its foot and twists
      vec3 m = p - mouse; float mk = exp(-dot(m, m) * .8) * mouseOn;
      f += (cross(vec3(0., 0., 1.), m) * 2.5 + mouseV * 1.5) * mk;                // stirred by the hand
      gl_FragColor = vec4((v + f * dt) * exp(-dt * 1.5), V.w);                   // drag
    }`, w0)
  gpu.setVariableDependencies(posVar, [posVar, velVar]), gpu.setVariableDependencies(velVar, [posVar, velVar])
  const PU = posVar.material.uniforms, VU = velVar.material.uniforms
  Object.assign(PU, { dt: { value: 0 }, ember: { value: coal.position } })
  Object.assign(VU, { dt: PU.dt, time: { value: 0 }, ember: PU.ember, mouse: { value: new THREE.Vector3(0, 0, 99) }, mouseV: { value: new THREE.Vector3() }, mouseOn: { value: 0 } })
  const err = gpu.init()
  if (err) throw new Error(err)

  // the flakes: irregular slivers, one instance per simulated particle, tumbling about their own axes
  const base = new THREE.BufferGeometry(), ring = [0, 0, 0]
  for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + R(-0.3, 0.3), r = R(0.55, 1); ring.push(Math.cos(a) * r, Math.sin(a) * r, 0) }
  base.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3)), base.setIndex(Array.from({ length: 7 }, (_, i) => [0, i + 1, ((i + 1) % 7) + 1]).flat())
  const geo = new THREE.InstancedBufferGeometry().copy(base)
  geo.instanceCount = S * S
  const ref = new Float32Array(S * S * 2), rnd = new Float32Array(S * S * 4)
  for (let i = 0; i < S * S; i++) ref.set([((i % S) + 0.5) / S, (Math.floor(i / S) + 0.5) / S], i * 2), rnd.set([R(), R(), R(), R()], i * 4)
  geo.setAttribute('ref', new THREE.InstancedBufferAttribute(ref, 2)), geo.setAttribute('rnd', new THREE.InstancedBufferAttribute(rnd, 4))
  const FU = { ...U, tPos: { value: null }, tVel: { value: null }, ember: PU.ember, glow, bgc: { value: new THREE.Color(C.bg) }, simt: VU.time }
  const flakes = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: FU, side: THREE.DoubleSide,
    vertexShader: `
      uniform sampler2D tPos, tVel; uniform vec3 ember, bgc, ink, accent, haze; uniform float simt, glow;
      attribute vec2 ref; attribute vec4 rnd; varying vec3 vC;
      void main(){
        vec4 P = texture2D(tPos, ref);
        vec3 ax = normalize(rnd.xyz - .5 + 1e-4); float an = rnd.w * 6.2831853 + simt * (.4 + 2.5 * rnd.x), c = cos(an), s = sin(an);
        mat3 M = c * mat3(1.) + s * mat3(0., ax.z, -ax.y, -ax.z, 0., ax.x, ax.y, -ax.x, 0.) + (1. - c) * outerProduct(ax, ax);
        float sz = .014 + .035 * rnd.y * rnd.y;
        vec3 wp = P.xyz + M * (position * vec3(1., .45 + .6 * rnd.z, 1.) * sz);
        vec3 n = M * vec3(0., 0., 1.), L = ember - wp; float r2 = dot(L, L); L *= inversesqrt(r2);
        float I = (abs(dot(n, L)) * .8 + .2) * glow / (1. + r2 * 5.);
        vec3 alb = mix(vec3(.04), ink * .5, rnd.y), lc = mix(accent, ink, .3);
        vec4 mv = viewMatrix * vec4(wp, 1.);
        vC = mix(bgc, alb * mix(lc, haze, .25 * smoothstep(.05, .6, I)) * I * 3. + haze * .012, exp(-.018 * dot(mv.xyz, mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }`,
  }))
  flakes.frustumCulled = false
  scene.add(flakes)

  // the air: faint drifting smoke everywhere, thick in the plume over the coal, lit by the coal (inverse square)
  const smoke = raymarch(noise + `
    uniform vec3 ember, accent, ink, haze; uniform float phase; varying vec3 vRay;
    float flow(vec3 p){ float c = fract(phase * 4.), w = 1. - abs(2. * c - 1.);
      return snoise(p - vec3(0., c * 2.4, 0.)) * w + snoise(p - vec3(0., fract(c + .5) * 2.4, 0.) + 23.) * (1. - w); }
    void main(){
      vec3 rd = normalize(vRay), ro = cameraPosition; float a = phase * 6.2831853, acc = 0., air = 0., far = 0.;
      float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      for (int i = 0; i < 32; i++) {
        vec3 p = ro + rd * (2.5 + (float(i) + j) * .42), q = p - ember;
        float amb = .5 + .5 * snoise(p * .3 + vec3(cos(a), sin(a), 0.) * .4);
        float h = q.y, plume = exp(-dot(q.xz, q.xz) / (.03 + max(h, 0.) * .16)) * smoothstep(-.3, .15, h) * exp(-max(h, 0.) * .3) * max(.5 + .9 * flow(p * vec3(2.2, 1.3, 2.2)), 0.);
        float fall = 1. / (1. + dot(q, q) * 3.5); acc += plume * 1.4 * fall; air += amb * amb * .22 * fall; far += amb * amb;
      }
      gl_FragColor = vec4(mix(accent, ink, .2) * acc * .018 + mix(haze, accent, .15) * air * .05 + haze * far * .0016, 1.); // the plume takes the coal's colour, the room's air is lilac
    }`, { ...U, ember: PU.ember })
  smoke.material.blending = THREE.AdditiveBlending, smoke.renderOrder = 5
  scene.add(smoke)

  // settle the room before the first frame
  let simT = 0, last = 0
  const step = dt => { simT += dt, (PU.dt.value = dt), (VU.time.value = simT), gpu.compute() }
  emberAt(0, coal.position)
  for (let i = 0; i < 300; i++) step(1 / 60)

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3(), prev = new THREE.Vector3()
  return (t, p) => {
    const q = p * TAU
    emberAt(p, coal.position), coal.rotation.set(q, q * 2, 0)
    glow.value = 1 + Math.sin(q * 3) * 0.12 + Math.sin(q * 11 + 1) * 0.05
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (pointer.active && (ray.setFromCamera(pointer, camera), ray.ray.intersectPlane(plane, hit))) {
      if (dt > 0) VU.mouseV.value.subVectors(hit, prev).divideScalar(dt).clampLength(0, 6)
      prev.copy(hit), VU.mouse.value.copy(hit), (VU.mouseOn.value = 1)
    }
    if (dt > 0) step(dt)
    FU.tPos.value = gpu.getCurrentRenderTarget(posVar).texture
    FU.tVel.value = gpu.getCurrentRenderTarget(velVar).texture
  }
}, { loop: 12, eye: [0, 0.3, 9], fog: 0.03, bloom: 0.85, blend: 3, dpr: 1.5, parallax: 0.5 })
