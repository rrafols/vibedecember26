import { go, THREE, C, U, R, TAU, noise, pointer } from '../../lib/stage.js'

// a · snowflake: a snow crystal growing from a single frozen cell, by Reiter's model (2005) of how ice grows from vapour.
// On a hexagonal grid, each cell holds water. A cell is receptive if it is ice or touches ice: receptive cells keep what
// they hold and gain a little more from the air (γ); the vapour elsewhere diffuses (α). Where the vapour runs short the
// growth slows, so the tips outgrow the faces and the crystal branches into six arms, then side-branches: the shape comes
// out of the physics. It runs on the GPU, many steps a frame. The ice is shaded by how much it has gathered (thicker toward
// the centre, ridged along the arms), and six lanterns ride above the six arms as they reach out. Hold the mouse over the
// crystal to breathe on it: more vapour there, and new branches sprout. Each loop, a new crystal.
const LOOP = 20, N = 360, STEPS = 30, ALPHA = 1, BETA = 0.42, GAMMA = 0.0009, CELL = 0.012
const f = x => x.toFixed(5)

go('snowflake', ({ scene, camera, renderer }) => {
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.1)), (scene.environmentIntensity = 0.03)
  const lc = new THREE.Color(C.accent).lerp(new THREE.Color(C.ink), 0.3)

  // ---- the model: two passes a step, between float targets; texel (q, r) is the hex cell in axial coordinates
  const rt = () => new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false })
  let S0 = rt(), S1 = rt()
  const UV = rt()
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera()
  quad.frustumCulled = false, qs.add(quad)
  const tx = { value: new THREE.Vector2(1 / N, 1 / N) }, breath = { value: new THREE.Vector3(0, 0, 0) }
  const HEX = `varying vec2 vUv; uniform vec2 tx;
    vec2 cellOf(vec2 uv){ return floor(uv * ${N}.) - ${N / 2}.; }
    float edge(vec2 uv){ vec2 c = cellOf(uv); float q = c.x, r = c.y; return max(max(abs(q), abs(r)), abs(q + r)); }   // hex distance from the centre`
  const mat = (fs, u = {}) => new THREE.ShaderMaterial({ uniforms: { tx, ...u }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: HEX + '\n' + fs, depthTest: false, depthWrite: false })
  const pass = (m, out) => { quad.material = m, renderer.setRenderTarget(out), renderer.render(qs, qc) }
  const mInit = mat(`void main(){ gl_FragColor = vec4(edge(vUv) < .5 ? 1. : ${f(BETA)}, 0., 0., 1.); }`)
  // pass 1: who is receptive; split each cell into what diffuses (u) and what stays (v, plus γ from the air)
  const mSplit = mat(`uniform sampler2D tS; uniform vec3 breath;
    void main(){
      float s = texture2D(tS, vUv).x;
      float n = max(max(max(texture2D(tS, vUv + vec2(tx.x, 0.)).x, texture2D(tS, vUv - vec2(tx.x, 0.)).x), max(texture2D(tS, vUv + vec2(0., tx.y)).x, texture2D(tS, vUv - vec2(0., tx.y)).x)),
                    max(texture2D(tS, vUv + vec2(tx.x, -tx.y)).x, texture2D(tS, vUv + vec2(-tx.x, tx.y)).x));     // the six axial neighbours
      bool rec = s >= 1. || n >= 1.;
      vec2 c = cellOf(vUv); float b = breath.z * exp(-dot(c - breath.xy, c - breath.xy) / 300.);        // the breath: vapour added where the mouse is
      gl_FragColor = rec ? vec4(0., s + ${f(GAMMA)}, 1., 1.) : vec4(s + b * .004, 0., 0., 1.);
    }`, { tS: { value: null }, breath })
  // pass 2: diffuse u among the six neighbours, put v back; the outer ring is held at the background vapour level
  const mDiff = mat(`uniform sampler2D tU;
    void main(){
      if (edge(vUv) > ${N / 2 - 2}.) { gl_FragColor = vec4(${f(BETA)}, 0., 0., 1.); return; }
      vec4 c = texture2D(tU, vUv);
      float sum = texture2D(tU, vUv + vec2(tx.x, 0.)).x + texture2D(tU, vUv - vec2(tx.x, 0.)).x + texture2D(tU, vUv + vec2(0., tx.y)).x + texture2D(tU, vUv - vec2(0., tx.y)).x + texture2D(tU, vUv + vec2(tx.x, -tx.y)).x + texture2D(tU, vUv + vec2(-tx.x, tx.y)).x;
      gl_FragColor = vec4(c.x + ${f(ALPHA / 12)} * (sum - 6. * c.x) + c.y, 0., 0., 1.);
    }`, { tU: { value: null } })
  const reset = () => { pass(mInit, S0), renderer.setRenderTarget(null) }
  const grow = k => {
    for (let i = 0; i < k; i++) mSplit.uniforms.tS.value = S0.texture, pass(mSplit, UV), (mDiff.uniforms.tU.value = UV.texture), pass(mDiff, S1), ([S0, S1] = [S1, S0])
    renderer.setRenderTarget(null)
  }
  // how far the arm along +q has reached: read the row through the centre
  const row = new Float32Array(N * 4)
  const reach = () => { renderer.readRenderTargetPixels(S0, 0, N / 2, N, 1, row); let r = 0; for (let q = N / 2; q < N; q++) if (row[q * 4] >= 1) r = q - N / 2; return r }

  // ---- the crystal: a grid laid out as hexagons, lifted by how much ice each cell holds, cut where there is none
  const g = new THREE.PlaneGeometry(1, 1, N - 1, N - 1), gp = g.attributes.position, guv = g.attributes.uv
  for (let i = 0; i < gp.count; i++) { const q = guv.getX(i) * N - N / 2, r = guv.getY(i) * N - N / 2; gp.setXYZ(i, (q + r / 2) * CELL, 0, (r * Math.sqrt(3)) / 2 * CELL) }
  const LP = Array.from({ length: 6 }, () => new THREE.Vector3()), CU = { ...U, tS: { value: S0.texture }, LP: { value: LP }, lc: { value: lc }, tx }
  const crystal = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: CU, side: THREE.DoubleSide, transparent: true,
    vertexShader: `uniform sampler2D tS; uniform vec2 tx; varying float vS; varying vec3 vW, vN;
      float h(vec2 uv){ float s = texture2D(tS, uv).x; return s >= 1. ? .004 + min(s - 1., .6) * .07 : 0.; }
      void main(){
        float s = texture2D(tS, uv).x, hc = h(uv);
        vec3 p = position + vec3(0., hc, 0.);
        vN = normalize(vec3(-(h(uv + vec2(tx.x, 0.)) - hc) / ${f(CELL)}, 1., -(h(uv + vec2(0., tx.y)) - hc) / ${f(CELL)}));
        vS = s; vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform vec3 LP[6], lc, haze, ink; uniform float phase; varying float vS; varying vec3 vW, vN;
      void main(){
        if (vS < 1.) discard;
        vec3 n = normalize(vN), v = normalize(cameraPosition - vW), col = vec3(0.);
        float thick = clamp((vS - 1.) * 2.2, 0., 1.);
        for (int k = 0; k < 6; k++) {
          vec3 l = LP[k] - vW; float d2 = dot(l, l); l = normalize(l); vec3 hh = normalize(l + v);
          float spec = pow(max(dot(n, hh), 0.), 120.) * 1.6, through = pow(max(dot(-v, l), 0.), 3.) * .2;   // glints off the facets; light through the ice
          col += lc * (max(dot(n, l), 0.) * .12 + spec + through) / (1. + d2 * 8.);
        }
        float F = .04 + .96 * pow(1. - abs(dot(n, v)), 5.);
        col += mix(haze * .025, ink * .06, thick) + haze * F * .12 + ink * smoothstep(.03, 0., vS - 1.) * .18;   // body, sheen, and the growing edge
        gl_FragColor = vec4(col, 1.);
      }`,
  }))
  crystal.frustumCulled = false, scene.add(crystal)

  // ---- the six lanterns: small lights riding above the six arms, a little behind their tips
  const orbM = new THREE.MeshBasicMaterial({ color: lc.clone().multiplyScalar(2.4) })
  const orbs = LP.map(() => { const o = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), orbM); scene.add(o); return o })
  // drifting motes of ice in the dark around it (in closed form: they loop)
  const NM = 4000, mp = new Float32Array(NM * 4)
  for (let i = 0; i < NM; i++) mp.set([R(-4, 4), R(-1.5, 2.5), R(-4, 4), R()], i * 4)
  const motes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NM * 3), 3)).setAttribute('m', new THREE.BufferAttribute(mp, 4)), new THREE.ShaderMaterial({
    uniforms: { ...U, LP: { value: LP }, lc: { value: lc } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform vec3 LP[6], lc, haze; uniform vec2 res; uniform float phase; attribute vec4 m; varying vec3 vC;
      void main(){ float a = (phase + m.w) * 6.2831853; vec3 p = m.xyz + vec3(sin(a), cos(a * 2.) * .5 - fract(phase + m.w) * 0., cos(a)) * .25;
        float lit = 0.; for (int k = 0; k < 6; k++) { vec3 d = LP[k] - p; lit += 1. / (1. + dot(d, d) * 8.); }
        vC = (lc * lit + haze * .05) * (.3 + .7 * m.w); vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1. + 2. * m.w) * res.y / 900. * 4. / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * smoothstep(.5, .1, r), 1.); }',
  }))
  motes.frustumCulled = false, scene.add(motes)

  // the breath: where the mouse lies on the crystal's plane, in cells
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3()
  let holding = false
  addEventListener('pointerdown', () => (holding = true)), addEventListener('pointerup', () => (holding = false))

  reset()
  let lastP = -1, arm = 0, frame = 0
  return (t, p) => {
    if (p < lastP) reset(), (arm = 0) // a new loop: a new crystal
    lastP = p
    breath.value.z = 0
    if (holding && pointer.active && (ray.setFromCamera(pointer, camera), ray.ray.intersectPlane(plane, hit))) {
      const r = hit.z / ((Math.sqrt(3) / 2) * CELL), q = hit.x / CELL - r / 2
      breath.value.set(q, r, 1)
    }
    if (p < 0.88) grow(STEPS) // grow; in the last stretch of the loop it rests, then the next begins
    if (frame++ % 8 === 0) arm = reach()
    CU.tS.value = S0.texture
    // the lanterns ride the arms: just behind each tip, a little above, bobbing
    const R0 = Math.max(0.1, arm * CELL * 0.92)
    LP.forEach((L, k) => {
      const a = (k / 6) * TAU
      L.set(Math.cos(a) * R0, 0.2 + Math.sin(p * TAU * 3 + k) * 0.03, Math.sin(a) * R0), orbs[k].position.copy(L)
    })
  }
}, { loop: LOOP, eye: [0, 3.4, 3.4], fog: 0.03, bloom: 0.55, blend: 2, drift: 0.6, parallax: 0.4 })
