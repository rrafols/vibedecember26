import { go, THREE, U, TAU, noise } from '../../lib/stage.js'
import { V, GH, night, ground, tree, lantern, flicker, Rope, hang, links, iron, snow, grabbing, lightColor } from './kit.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// g · glass: day 2's lanterns glazed with old, rippled glass. Each pane is a thin lens of uneven thickness: looking in, you
// see the flame bent and broken in it; the light going out is bent the same way, so the snow beneath each lantern is laced
// with caustics, traced ray by ray (100 000 a lantern, every frame) from the flame through the ripple of the glass to the
// ground, and they wobble as the lantern swings. Frost creeps across the panes from their corners and recedes again; where
// it lies, the glass glows with scattered light and the caustics fade. Light reaches the ground straight only through the
// open foot of the lantern: everything else comes through the glass.
const LOOP = 12, NC = 10, LINK = 0.13, RN = 128, AREA = new THREE.Vector4(-5, -6, 10, 10)
const PANE = `
  float frostAt(vec2 uv, float pane, float grow){
    float d = min(min(length(uv), length(uv - vec2(1., 0.))), min(length(uv - vec2(0., 1.)), length(uv - 1.)));
    d = min(d, uv.y * .7);
    float n = snoise(vec3(uv * vec2(6., 12.), pane * 7.)) * .5 + snoise(vec3(uv * vec2(19., 31.), pane * 3. + 1.)) * .25;
    float needles = pow(1. - abs(snoise(vec3(uv * vec2(5., 40.) + n, pane))), 6.);
    return smoothstep(grow, grow - .12, d + n * .12) * (.45 + .55 * needles);
  }
  vec2 wave(vec2 uv, float pane){ return vec2(snoise(vec3(uv * vec2(3., 6.), pane * 5. + 2.)), snoise(vec3(uv * vec2(3., 6.) + 9., pane * 5. + 7.))); }`

go('glass', ({ scene, camera, renderer }) => {
  const lc = lightColor(), grow = { value: 0 }
  night(scene, renderer, { moon: 0.55 })

  // caustics land in a texture over the ground
  const caus = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false })
  ground(scene, { uniforms: { tCaus: { value: caus.texture }, area: { value: AREA }, lcC: { value: lc } }, frag: {
    head: 'uniform sampler2D tCaus; uniform vec4 area; uniform vec3 lcC;',
    body: 'vec2 cu = (vGp.xz - area.xy) / area.zw; if (cu.x > 0. && cu.y > 0. && cu.x < 1. && cu.y < 1.) totalEmissiveRadiance += diffuseColor.rgb * lcC * texture2D(tCaus, cu).r * .3;',
  } })
  const T = tree(scene)

  // the panes: six per lantern, between the posts; they cast shadows, so the candle's light only leaves through them as caustics
  const paneGeo = mergeGeometries(Array.from({ length: 6 }, (_, i) => {
    const a = ((i + 0.5) / 6) * TAU, g = new THREE.PlaneGeometry(0.128, 0.29).rotateY(Math.PI / 2 - a).translate(Math.cos(a) * 0.1126, 0, Math.sin(a) * 0.1126)
    return g.setAttribute('pane', new THREE.Float32BufferAttribute(new Array(4).fill(i), 1))
  }))
  const PU = { ...U, grow, lc: { value: lc }, flameW: { value: V() } }
  const lan = [0, 1].map(i => {
    const L = lantern(scene, lc, { glass: false, intensity: 1.6, shadow: 1024 }), u = { ...PU, flameW: { value: V() } }
    const panes = new THREE.Mesh(paneGeo, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'attribute float pane; varying vec2 vUv; varying float vPane; varying vec3 vW, vN; void main(){ vUv = uv; vPane = pane; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: noise + PANE + `
        uniform vec3 lc, haze, flameW; uniform float grow; varying vec2 vUv; varying float vPane; varying vec3 vW, vN;
        void main(){
          vec3 v = normalize(cameraPosition - vW), n = normalize(vN), tg = normalize(cross(vec3(0., 1., 0.), n));
          vec2 wv = wave(vUv, vPane); vec3 bent = normalize(-v + (tg * wv.x + vec3(0., wv.y, 0.)) * .12);   // the ripple bends the view
          vec3 w = flameW - vW; float along = dot(w, bent); vec3 e = (w - bent * along) * vec3(1., .45, 1.); float d2 = dot(e, e) * step(0., along);
          float fr = frostAt(vUv, vPane, grow), glow = exp(-d2 * 2500.) * 2.5 + exp(-d2 * 300.) * .06 * step(0., along);
          float F = .04 + .96 * pow(1. - abs(dot(n, v)), 5.);
          gl_FragColor = vec4(lc * glow * (1. - fr * .9) + lc * fr * (.03 + glow * .5 + .08 * exp(-dot(w, w) * 40.)) + haze * F * .03 + lc * .003, 1.);
        }`,
    }))
    panes.castShadow = true, L.body.add(panes), (L.flame.visible = false) // the flame is seen only through the glass
    return { ...L, u }
  })

  // the rays: from the flame through every point of every pane, bent by the ripple, dimmed by frost, onto the ground
  const pu = new Float32Array(6 * RN * RN * 3)
  for (let p = 0, k = 0; p < 6; p++) for (let i = 0; i < RN; i++) for (let j = 0; j < RN; j++, k += 3) pu.set([p, (i + 0.5) / RN, (j + 0.5) / RN], k)
  const rg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6 * RN * RN * 3), 3)).setAttribute('pu', new THREE.BufferAttribute(pu, 3))
  const cScene = new THREE.Scene(), cCam = new THREE.Camera()
  const rays = lan.map(L => {
    const m = new THREE.Points(rg, new THREE.ShaderMaterial({
      uniforms: { LM: { value: L.body.matrixWorld }, grow, area: { value: AREA } }, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true,
      vertexShader: noise + GH + PANE + `
        uniform mat4 LM; uniform float grow; uniform vec4 area; attribute vec3 pu; varying float vI;
        void main(){
          float pane = pu.x, a = (pane + .5) * 1.0471976; vec2 uv = pu.yz;
          vec3 nrm = vec3(cos(a), 0., sin(a)), tg = vec3(-sin(a), 0., cos(a)), q = nrm * .1126 + tg * (uv.x - .5) * .128 + vec3(0., (uv.y - .5) * .29, 0.);
          vec2 wv = wave(uv, pane); vec3 d = normalize(normalize(q - vec3(0., -.005, 0.)) + (tg * wv.x + vec3(0., wv.y, 0.)) * .12);
          vI = 1. - frostAt(uv, pane, grow) * .9;
          vec3 o = (LM * vec4(q, 1.)).xyz, dw = normalize(mat3(LM) * d);
          if (dw.y > -.03) { gl_Position = vec4(9., 9., 9., 1.); return; }
          float t = (gh(o.xz) - o.y) / dw.y; vec3 h = o + dw * t; t = (gh(h.xz) - o.y) / dw.y; h = o + dw * t;
          gl_Position = vec4((h.x - area.x) / area.z * 2. - 1., (h.z - area.y) / area.w * 2. - 1., 0., 1.); gl_PointSize = 1.;
        }`,
      fragmentShader: 'varying float vI; void main(){ gl_FragColor = vec4(vI, 0., 0., 1.); }',
    }))
    m.frustumCulled = false, cScene.add(m)
    return m
  })

  const ropes = [-1.15, 1.25].map(x => { const h = T.hookAt(x); return new Rope(Array.from({ length: NC }, (_, i) => h.clone().add(V(0, -i * LINK, 0))), LINK, Array.from({ length: NC }, (_, i) => (i ? (i === NC - 1 ? 0.2 : 1) : 0))) })
  const place = links(scene, ropes, iron()), grab = grabbing(camera, () => ropes.map(r => r.end()))
  const LP = [V(), V()], sn = snow(renderer, scene, { n: 256, lights: LP, lc })

  let last = 0, simT = 0
  const advance = (p, dt) => {
    const n = Math.max(1, Math.round(dt * 240)), g = grab()
    for (let s = 0; s < n; s++) {
      ropes.forEach((r, ci) => {
        const a = p * TAU + ci * 2.1
        r.step(dt / n, (i, acc) => acc.add(V((Math.sin(a * 2) * 0.7 + Math.sin(a * 5 + 1) * 0.3) * 1.6, 0, Math.sin(a * 3 + 2) * 0.6).multiplyScalar(i === NC - 1 ? 1 : 0.25)))
        if (g.i === ci) r.end().lerp(g.at, 0.25)
      })
      for (let it = 0; it < 14; it++) {
        ropes.forEach(r => r.solve())
        const A = ropes[0].end(), B = ropes[1].end(), d = B.clone().sub(A), l = d.length()
        if (l < 0.42) d.multiplyScalar((0.42 - l) / l / 2), A.sub(d), B.add(d)
      }
    }
    simT += dt, sn.step(dt, simT, 0.3, 0.05)
  }
  for (let i = 0; i < 360; i++) advance(((i - 360) / 60 / LOOP + 1) % 1, 1 / 60)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (dt > 0) advance(p, dt)
    grow.value = 0.18 + 0.5 * (0.5 - 0.5 * Math.cos(p * TAU))
    lan.forEach((L, i) => { hang(L, ropes[i]), flicker(L, p, i * 1.7), L.g.updateMatrixWorld(true), L.light.getWorldPosition(LP[i]), L.u.flameW.value.copy(LP[i]) })
    place()
    renderer.setRenderTarget(caus), renderer.clear(), renderer.render(cScene, cCam), renderer.setRenderTarget(null)
  }
}, { loop: LOOP, eye: [0.3, 0.9, 6.2], fog: 0.035, bloom: 0.6, blend: 2, drift: 0.4, parallax: 0.4 })
