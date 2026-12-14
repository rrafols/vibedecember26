// Shared stage: one look for every day. Days only add things to `scene`.
// the long night ’26: an advent of light. The rules every day shares:
//   · day N has exactly N lights (candles, sparks, stars…), countable, and the piece turns on them
//   · every piece opens like an advent door: it starts behind a frosted pane etched with its number (built in here)
//   · the stage follows the calendar: the night deepens to the solstice on the 21st, then light returns to the 24th (built in here)
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
export { THREE }
export { noise } from './noise.js'

export const TAU = Math.PI * 2
// The calendar: three moods, and every day between them blended. Dec 1 is the aurora (teal-black, pale frost, one green light);
// the night deepens to the solstice on the 21st (indigo-black, cold lilac, magenta); then the light returns, through amber
// to the white-gold of first light on the 24th. Each mood has two aurora colours: `accent` for the lights, `haze` for the air
// around them (sky, smoke, fill and shadow). They trade places over the month: green lights in lilac air on the 1st, magenta
// lights in pale green air at the solstice, gold in dawn rose on the 24th.
export const DAY = Math.min(24, Math.max(1, +document.body?.dataset.day || 1))
const MOODS = [[1, { bg: 0x04080a, ink: 0xe6f2ec, accent: 0x3dffb0, haze: 0xb9a8ff }], [21, { bg: 0x020510, ink: 0xcfd8ff, accent: 0xc03cff, haze: 0x9fe8cf }], [24, { bg: 0x0a0806, ink: 0xfff4e0, accent: 0xffcf70, haze: 0xffb4c8 }]]
const mood = k => {
  const i = DAY <= 21 ? 0 : 1, [d0, a] = MOODS[i], [d1, b] = MOODS[i + 1], t = (DAY - d0) / (d1 - d0)
  return new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t).getHex()
}
export const C = { bg: mood('bg'), ink: mood('ink'), accent: mood('accent'), haze: mood('haze') } // this day's mood
for (const [k, v] of Object.entries(C)) document.documentElement.style.setProperty(`--${k}`, '#' + v.toString(16).padStart(6, '0'))
export const REC = location.search.includes('record')

// Seeded random so every run (and every recorded frame) is identical. R() [0,1)  R(a) [0,a)  R(a,b) [a,b)
let s = 1337
const rnd = () => ((s = (s + 0x6d2b79f5) | 0), (s = Math.imul(s ^ (s >>> 15), s | 1)), (s ^= s + Math.imul(s ^ (s >>> 7), s | 61)), ((s ^ (s >>> 14)) >>> 0) / 4294967296)
export const R = (a = 1, b) => (b === undefined ? rnd() * a : a + rnd() * (b - a))

// Shared uniforms — pass straight into any ShaderMaterial: `uniforms: { ...U }` or `uniforms: U`.
// Pointer in NDC (-1..1, y up) for raycasting: `ray.setFromCamera(pointer, camera)`. `.active` once the mouse moved (never while recording).
export const pointer = Object.assign(new THREE.Vector2(), { active: false })

// Full-screen raymarch quad. The fragment shader gets `varying vec3 vRay` (world-space view ray) and three's `cameraPosition`.
// Pixels it discards show the stage background, so a raymarched day keeps the same look.
export const raymarch = (fragmentShader, uniforms = U) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, fragmentShader, transparent: true, depthWrite: false, depthTest: false,
    vertexShader: `varying vec3 vRay; void main(){ vRay = (inverse(viewMatrix) * vec4((inverse(projectionMatrix) * vec4(position.xy, 1., 1.)).xyz, 0.)).xyz; gl_Position = vec4(position.xy, 1., 1.); }`,
  }))
  m.frustumCulled = false
  return m
}

export const U = {
  time: { value: 0 }, // seconds
  phase: { value: 0 }, // 0→1 over one loop: animate with this for seamless videos
  res: { value: new THREE.Vector2() }, // drawing-buffer px
  ink: { value: new THREE.Color(C.ink) },
  accent: { value: new THREE.Color(C.accent) },
  haze: { value: new THREE.Color(C.haze) },
}

/**
 * go(title, setup, options)
 *   setup({ scene, camera, renderer }) → optional (t, p) => {}   t: seconds, p: loop phase 0..1; return false when the picture hasn't changed
 *   options: { loop: 10 (s), eye: [0,0,10], drift: 1, bloom: .9, fog: .045, blend: 0 (s: recorder crossfades end→start, for stateful sims),
 *              dpr: 2 (max pixel ratio live; 1 for heavy raymarched days), parallax: 1 (camera follows the mouse; 0 when the cursor is a tool),
 *              poster: .5 (where in the loop the recorder takes the still, 0..1), door: true (the frosted pane; false to skip it) }
 */
export function go(title, setup, o = {}) {
  o = { loop: 10, eye: [0, 0, 10], drift: 1, bloom: 0.9, fog: 0.045, dpr: 2, parallax: 1, door: true, ...o }

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: REC })
  renderer.setPixelRatio(REC ? 1 : Math.min(devicePixelRatio, o.dpr))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  document.body.prepend(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(C.bg)
  scene.fog = new THREE.FogExp2(C.bg, o.fog)
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.3

  const key = new THREE.DirectionalLight(C.ink, 2)
  const rim = new THREE.DirectionalLight(C.haze, 2.5)
  key.position.set(3, 5, 4), rim.position.set(-4, -1, -6)
  scene.add(key, rim, new THREE.HemisphereLight(C.ink, C.bg, 0.25))

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200)
  const eye = new THREE.Vector3(...o.eye)

  // The door: the day's number, etched into a frosted pane
  const cv = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), g = cv.getContext('2d')
  g.fillStyle = '#fff', g.textAlign = 'center', g.textBaseline = 'middle', g.font = `200 360px ui-monospace, 'SF Mono', Menlo, monospace`, g.fillText(String(DAY), 256, 276)
  const door = { value: o.door ? 1 : 0 }, dorg = { value: new THREE.Vector2(0.5, 0.5) }

  // Post: bloom → tone map → the door → grain / vignette / chromatic fringe (same on every day)
  const composer = new EffectComposer(renderer)
  const fx = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: U.time, res: U.res, door, dorg, rs: U.res, tNum: { value: null }, ink: U.ink, accent: U.accent },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse, tNum; uniform float time, door; uniform vec2 res, rs, dorg; uniform vec3 ink, accent; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
      float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = mat2(.8, -.6, .6, .8) * p * 2.03 + 17.; a *= .5; } return s; }
      float needles(vec2 p, float a){ p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p; return pow(1. - abs(vn(p * vec2(3., 46.)) * 2. - 1.), 10.); }
      void main(){
        vec2 d = vUv - .5; float k = dot(d, d);
        vec2 o = d * k * .02;
        vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
        if (door > 0.) {
          // frost on the pane: the scene blurred behind it, crystals growing in needles and ferns, the number cleared through it;
          // it melts back from where the door was opened, a thin rim of light at the edge
          vec2 asp = vec2(rs.x / rs.y, 1.), q = vUv * asp;
          float n = fbm(q * 5.), dd = length((vUv - dorg) * asp) + (n - .5) * .35, rad = (1. - door) * 2.3;
          float f = smoothstep(rad - .12, rad, dd);
          if (f > 0.) {
            vec3 b = vec3(0.);
            for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, r = sqrt(float(i) + .5) / 3.5 * .022; b += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * vec2(1., asp.x)).rgb; }
            b /= 12.;
            float cry = fbm(q * 14. + 3.) * .6 + needles(q * 4., .7 + n) * .5 + needles(q * 6.5 + 9., -.9 + n) * .35;
            vec2 nu = (vUv - .5) * asp / .62 + .5;
            float num = nu.x > 0. && nu.x < 1. && nu.y > 0. && nu.y < 1. ? texture2D(tNum, nu).a : 0.;
            vec3 pane = b * mix(.32, .85, num) + ink * (.02 + .1 * cry * cry) * (1. - num * .85) + ink * num * .015;
            c = mix(c, pane, f);
          }
          c += accent * exp(-abs(dd - rad) * 60.) * .5 * step(.001, 1. - door) * step(.001, door) * smoothstep(0., .2, rad);
        }
        c *= mix(.25, 1., smoothstep(.8, .15, length(d)));
        c += (h(vUv * res + fract(floor(time * 24.) * .1373) * 91.) - .5) * .035;
        gl_FragColor = vec4(c, 1.);
      }`,
  })
  // ShaderPass copies its uniforms: the door's are wired back in live. (time and res stay the copies, as in November: the grain
  // there never moved, and the look is kept)
  Object.assign(fx.uniforms, { door, dorg, rs: U.res, tNum: { value: new THREE.CanvasTexture(cv) }, ink: U.ink, accent: U.accent })
  ;[new RenderPass(scene, camera), new UnrealBloomPass(new THREE.Vector2(), o.bloom, 0.6, 0.12), new OutputPass(), fx].forEach(p => composer.addPass(p))

  let shown = -1, dirty = true   // what the canvas last showed of the door; a resize clears the canvas
  const size = () => {
    const w = innerWidth, h = innerHeight
    renderer.setSize(w, h), composer.setSize(w, h)
    camera.aspect = w / h, camera.updateProjectionMatrix()
    renderer.getDrawingBufferSize(U.res.value)
    dirty = true
  }
  addEventListener('resize', size), size()

  const mouse = new THREE.Vector2(), m = new THREE.Vector2()
  addEventListener('pointermove', e => {
    mouse.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5)
    pointer.set(mouse.x * 2, -mouse.y * 2), (pointer.active = true)
  })

  const update = setup({ scene, camera, renderer, composer }) || (() => {})

  // opening the door: the first click opens it from where you clicked (and goes no further, so it doesn't fire the day's own
  // click); left alone it melts open by itself. Recorded, it opens at the start of the loop and frosts over at its end, so the
  // video still loops seamlessly
  const OPEN = 2.6, ease = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
  let opened = o.door ? Infinity : -Infinity
  if (o.door && !REC) addEventListener('pointerdown', e => {
    if (opened < Infinity) return
    dorg.value.set(e.clientX / innerWidth, 1 - e.clientY / innerHeight), (opened = -1), e.stopImmediatePropagation()
  }, { capture: true })
  const doorAt = t => {
    if (!o.door) return 0
    if (REC) return Math.max(1 - ease(t % o.loop / OPEN), ease((t % o.loop - (o.loop - OPEN)) / OPEN))
    if (opened === -1) opened = t
    if (opened === Infinity && t > 1.6) opened = t
    return 1 - ease((t - opened) / OPEN)
  }

  const frame = t => {
    const p = (t / o.loop) % 1, a = p * TAU
    U.time.value = t, U.phase.value = p
    m.lerp(mouse, 0.04)
    camera.position.copy(eye).multiplyScalar(Math.max(1, 1 / camera.aspect)) // keep framing in portrait
    camera.position.x += (Math.sin(a) * 0.6 + m.x * 2 * o.parallax) * o.drift
    camera.position.y += (Math.sin(a * 2) * 0.25 - m.y * 1.2 * o.parallax) * o.drift
    camera.lookAt(0, 0, 0)
    // a day whose picture only changes now and then (stop-motion) returns false when nothing has: the last picture stays up
    const same = update(t, p) === false
    door.value = doorAt(t)
    if (same && !REC && !dirty && door.value === shown) return
    shown = door.value, (dirty = false)
    composer.render()
  }

  // Labels: the only typography, identical everywhere (title bottom-left, author top-right)
  const day = document.body.dataset.day || ''
  document.body.insertAdjacentHTML('beforeend', `<div id=label><span>the long night ’26</span><span>${day} — ${title}</span></div><div id=author>bp ^ fzn</div>`)
  document.title = `${day} · ${title}`

  if (REC) renderer.domElement.style.cssText += 'opacity:1;transition:none', Object.assign(window, { __frame: frame, __loop: o.loop, __blend: o.blend || 0, __poster: o.poster ?? 0.5, __ready: true })
  else renderer.setAnimationLoop(ms => frame(ms / 1000)), requestAnimationFrame(() => document.body.classList.add('on'))
}
