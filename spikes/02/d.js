import { go, THREE, U, TAU, noise, raymarch } from '../../lib/stage.js'
import { V, night, ground, tree, lantern, flicker, Rope, hang, links, iron, snow, grabbing, lightColor } from './kit.js'

// d · beams: day 2's lanterns, with the air between made visible. The snowy air scatters the candlelight, and what the
// lanterns' iron lets through is computed exactly from the frame (six posts, two hoops, the roof, the ring at the foot), so
// the shadows on the ground stand up as beams: bright wedges between the posts, a dark cone over each roof, a column of light
// falling through the open foot. As the lanterns swing, the beams sweep the air; flakes flash as they cross one.
const LOOP = 12, NC = 10, LINK = 0.13
// what the frame lets through, in the lantern's own frame (d: unit direction from the flame)
const GOBO = `
  float band(float x, float c, float w){ return smoothstep(w, w * .35, abs(x - c)); }
  float gobo(vec3 d){
    float el = asin(clamp(d.y, -1., 1.)), az = atan(d.z, d.x), k = 1. - smoothstep(.62, .7, el);   // roof
    k *= 1. - band(el, -.855, .1);                                                                     // ring at the foot
    k *= (1. - band(el, .552, .035)) * (1. - band(el, -.552, .035));                                   // hoops
    float pa = mod(az + .5236, 1.0472) - .5236;
    return k * (1. - band(pa, 0., .065) * step(abs(el), .86));                                         // posts
  }`

go('beams', ({ scene, camera, renderer }) => {
  const lc = lightColor()
  night(scene, renderer, { moon: 0.6 }), ground(scene)
  const T = tree(scene), lan = [lantern(scene, lc), lantern(scene, lc)]
  const ropes = [-1.15, 1.25].map(x => { const h = T.hookAt(x); return new Rope(Array.from({ length: NC }, (_, i) => h.clone().add(V(0, -i * LINK, 0))), LINK, Array.from({ length: NC }, (_, i) => (i ? (i === NC - 1 ? 0.2 : 1) : 0))) })
  const place = links(scene, ropes, iron()), grab = grabbing(camera, () => ropes.map(r => r.end()))

  // the lights' positions and frames (world → lantern), shared by the air and the snow
  const LP = [V(), V()], LR = [new THREE.Matrix3(), new THREE.Matrix3()]
  const air = raymarch(noise + GOBO + `
    uniform vec3 LP[2], lc, haze; uniform mat3 LR[2]; uniform float phase; varying vec3 vRay;
    void main(){
      vec3 rd = normalize(vRay), ro = cameraPosition, acc = vec3(0.);
      float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453), a = phase * 6.2831853, prev = 1.;
      for (int i = 0; i < 80; i++) {
        float s = (float(i) + j) / 80., t = 1.5 + 22. * s * s, dt = 44. * s / 80.;
        vec3 p = ro + rd * t;
        if (p.y < -1.7) break;
        float dens = .55 + .45 * snoise(p * .7 + vec3(cos(a), sin(a) - a * 0., 0.) * .5);         // drifting snow-laden air
        for (int k = 0; k < 2; k++) {
          vec3 v = p - LP[k]; float r2 = max(dot(v, v), .04); vec3 d = v * inversesqrt(r2);
          acc += lc * gobo(LR[k] * d) * dens * (1. + .5 * dot(d, rd)) / (1. + r2 * 2.2) * dt;
        }
        acc += haze * dens * .0016 * dt;
      }
      gl_FragColor = vec4(acc * .12, 1.);
    }`, { ...U, LP: { value: LP }, LR: { value: LR }, lc: { value: lc } })
  air.material.blending = THREE.AdditiveBlending, (air.renderOrder = 5), scene.add(air)

  const sn = snow(renderer, scene, { lights: LP, lc, beam: GOBO + 'uniform mat3 LR[2]; float beam(int i, vec3 p){ return gobo(LR[i] * normalize(p - LP[i])); }', beamUniforms: { LR: { value: LR } } })

  let last = 0, simT = 0
  const m3 = new THREE.Matrix3()
  const advance = (p, dt) => {
    const n = Math.max(1, Math.round(dt * 240)), g = grab()
    for (let s = 0; s < n; s++) {
      ropes.forEach((r, ci) => {
        const a = p * TAU + ci * 2.1, wx = (Math.sin(a * 2) * 0.9 + Math.sin(a * 5 + 1) * 0.4 + Math.sin(a * 9) * 0.2) * 2.2, wz = (Math.sin(a * 3 + 2) * 0.5 + Math.cos(a * 7) * 0.2) * 2.2
        r.step(dt / n, (i, acc) => acc.add(V(wx, 0, wz).multiplyScalar(i === NC - 1 ? 1 : 0.25)))
        if (g.i === ci) r.end().lerp(g.at, 0.25)
      })
      for (let it = 0; it < 14; it++) {
        ropes.forEach(r => r.solve())
        const A = ropes[0].end(), B = ropes[1].end(), d = B.clone().sub(A), l = d.length()
        if (l < 0.42) d.multiplyScalar((0.42 - l) / l / 2), A.sub(d), B.add(d)
      }
    }
    simT += dt, sn.step(dt, simT, 0.35 + Math.sin(p * TAU * 2) * 0.25, Math.sin(p * TAU * 3) * 0.12)
  }
  for (let i = 0; i < 360; i++) advance(((i - 360) / 60 / LOOP + 1) % 1, 1 / 60)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 30)
    last = t
    if (dt > 0) advance(p, dt)
    lan.forEach((L, i) => {
      hang(L, ropes[i]), flicker(L, p, i * 1.7), L.g.updateMatrixWorld(true), L.light.getWorldPosition(LP[i])
      LR[i].copy(m3.setFromMatrix4(L.g.matrixWorld).transpose())
    })
    place()
  }
}, { loop: LOOP, eye: [0, 1.4, 10.5], fog: 0.035, bloom: 0.6, blend: 2, drift: 0.5, parallax: 0.4, dpr: 1 })
