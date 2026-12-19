// a · St Albans: the abbey's nave at night in deep winter, snowing outside. The longest nave in England, built by the
// Normans out of Roman brick and tile carried up the hill from Verulamium: massive square piers and plain round arches,
// limewashed, the flat red-brown bricks showing where the plaster has gone; the western bays rebuilt Gothic after the 1323
// collapse (pointed arches, ashlar, clustered shafts); thirteenth-century crucifixions painted on the west faces of the
// north piers, faded to ochre and red; the flat painted boarded ceiling, and higher, the tower ceiling of red and white
// roses over the crossing, where the brick shows bare; the rose window in the north transept; St Cuthbert's screen with
// the organ on it, the great Wallingford screen behind the high altar (Advent: violet frontals), and behind that, the
// shrine of St Alban on its Purbeck marble pedestal under its red canopy, watched from the oak watching loft. Snow lies on
// the sills and on the aisle roofs outside the clerestory; the moon is low in the south-east.
// Sixteen lights, and nothing else burns: twelve tall candles on iron prickets lining the nave's central walk (two rows
// of six), and four at the corners of the shrine. Everything inside is lit by them and by the cold moonlight through the
// windows, all in my own shading: every surface sums the sixteen flames (inverse square, with analytic occlusion by the
// arcades and screens: the building is regular, so a ray to a flame or to the moon is blocked or let through by testing
// where it crosses each wall's plane against the arch and window outlines), and the moon reaches only what a window lets
// it. The air is done the same way in a post pass over the depth buffer: the candles' glow in the incense haze is the
// closed-form single-scattering integral along each pixel's ray (no marching), and the moon shafts are raymarched through
// fbm haze with the same window tests and a forward-scattering phase; dust motes sparkle only where a shaft or a flame
// finds them. The flames are a small physical sim: each a damped spring leaning into a draught field, flickering, and
// guttering when the wind is strong, trailing smoke as they recover.
// The camera walks in procession: from the west door down the nave past the painted piers, up over the screen to the tower
// ceiling, over the high altar screen down to the shrine, then back west along the clerestory to the great west window.
// Click: the west door swings open. A gust runs down the nave, blows snow in along the floor, and the flames lean and
// gutter one row after another until the doors swing to again and it settles.
import { go, THREE, C, U, TAU, REC, pointer } from '../../lib/stage.js'
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { V, rr, seed, hash, smooth, clamp, lerp, fbm2, M, bag, rig, snow, sky } from './kit.js'

const LOOP = 72, NL = 17 // 16 flames + the cold light through the open door (0 while it's shut)
// the plan, in metres: the nave runs from the west wall (z = W) to the crossing (z = 0); x is south (+) / north (−)
const W = 50, HX = 5, AT = 2, AX = 13.6, CEIL = 20, TOWER = 27, EZ = -42, SCR1 = 12, SCR2 = -28, SHZ = -34.5
const GZS = 25, GZN = 30 // the Gothic bays at the west end: five on the south, four on the north
const AR_N = { hw: 1.4, y0: 0, sp: 6.6, pt: 0 }, AR_G = { hw: 1.85, y0: 0, sp: 5.8, pt: 1 }
const TR_N = { hw: 1.1, y0: 10.4, sp: 12.2, pt: 0 }, TR_G = { hw: 1.45, y0: 10.4, sp: 11.6, pt: 1 }
const CL_N = { hw: 0.75, y0: 14.8, sp: 17.4, pt: 0 }, CL_G = { hw: 0.9, y0: 14.6, sp: 17.0, pt: 1 }
const AW_N = { hw: 0.8, y0: 3.4, sp: 6.2, pt: 0 }, AW_G = { hw: 1.1, y0: 2.8, sp: 5.6, pt: 1 }
const MOON = V(0.72, 0.3, -0.5).normalize()

// ---- GLSL shared by every surface, the air pass and the particles: the flames, and the aperture tests
const COMMON = /* glsl */ `
#define NL ${NL}
#define W_ ${W}.
#define EZ_ ${EZ}.
uniform vec3 lP[NL]; uniform vec3 lC[NL]; uniform float lI[NL];
uniform vec3 moonDir, moonCol;
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + 1.), f.x), f.y), f.z); }
// how far inside an arched opening (u across from its centre, y up): round (pt 0) or pointed (pt 1, radius .8 of the span)
float arch(float u, float y, float hw, float y0, float sp, float pt, float sf){
  u = abs(u); float d;
  if (y < sp) d = min(hw - u, y - y0);
  else if (pt < .5) d = hw - length(vec2(u, y - sp));
  else { float R = 1.6 * hw; d = R - length(vec2(u + R - hw, y - sp)); }
  return smoothstep(-sf, sf, d);
}
float mull(float u, float w){ return smoothstep(w + .03, w - .03, abs(u)); }
// through the arcade (q on the plane |x| = 6)
float apA(vec3 q, float side){
  if (q.z > W_) return 0.;
  if (q.z >= 0.) { float u = mod(q.z, 5.) - 2.5, zc = q.z - u; bool g = side > 0. ? zc > ${GZS}. : zc > ${GZN}.;
    return g ? arch(u, q.y, 1.85, -9., 5.8, 1., .06) : arch(u, q.y, 1.4, -9., 6.6, 0., .06); }
  if (q.z > -1.2 || q.z < -10.8) return 0.;
  return arch(q.z + 6., q.y, 3.6, -9., 11.5, 0., .06);
}
float clere(vec3 q){ float u = mod(q.z, 5.) - 2.5, zc = q.z - u; if (zc > W_ || zc < 0.) return 0.;
  return zc > ${GZS}. ? arch(u, q.y, .9, 14.72, 17., 1., .04) : arch(u, q.y, .75, 14.92, 17.4, 0., .04); }
float clereP(vec3 q){ float u = mod(q.z + 17., 5.) - 2.5; return arch(u, q.y, .75, 14.92, 17.4, 0., .04); }
float towerWin(vec3 q){ float u = min(abs(q.z + 3.6), abs(q.z + 8.4)); return arch(u, q.y, .55, 21.5, 24.4, 0., .05); }
float stWin(vec3 q){ float u = q.z + 6.; return arch(u, q.y, 2.4, 6.12, 13., 1., .06) * (1. - mull(u - .8, .07)) * (1. - mull(u + .8, .07)); }
float aisleWin(vec3 q){ if (q.z > W_ - .3 || q.z < .3) return 0.; float u = mod(q.z, 5.) - 2.5, zc = q.z - u;
  if (zc > ${GZS}.) return arch(u, q.y, 1.1, 2.92, 5.6, 1., .05) * (1. - mull(u, .06));
  return arch(u, q.y, .8, 3.52, 6.2, 0., .05); }
// the moon (from low in the south-east) through whatever windows lie between p and the sky
float moonVis(vec3 p){
  vec3 L = moonDir;
  if (p.z > W_ + 2.1 || abs(p.x) > 23.3 || p.y > 27.5 || p.z < EZ_ - 1.3) return 1.;
  float v = 1.;
  if (p.x < -6.) {
    vec3 q = p + L * ((-6. - p.x) / L.x);
    if (q.z >= 0.) { if (q.y > 9.6 || q.z > W_) return 0.; v = apA(q, -1.); }
    else if (q.z > -1.2 || q.z < -10.8 || q.y > 14.5) return 0.;
    else v = arch(q.z + 6., q.y, 3.6, -9., 11.5, 0., .06);
    if (v <= 0.) return 0.;
    p = q;
  }
  if (p.x < 6.) {
    vec3 q = p + L * ((6. - p.x) / L.x);
    if (q.z > W_) return 0.;
    if (q.z >= 0.) {
      if (q.y > 20.) return 0.;
      if (q.y > 14.) return v * clere(q);
      if (q.y > 9.6) return 0.;
      v *= apA(q, 1.); if (v <= 0.) return 0.;
      p = q;
    } else if (q.z > -1.2) return 0.;
    else if (q.z > -10.8) {
      if (q.y > 20.5) return v * towerWin(q);
      if (q.y > 14.5) return 0.;
      v *= arch(q.z + 6., q.y, 3.6, -9., 11.5, 0., .06); if (v <= 0.) return 0.;
      vec3 r = q + L * ((22.6 - q.x) / L.x);
      if (r.y > 20. || r.z > -1.2 || r.z < -10.8) return 0.;
      return v * stWin(r);
    } else if (q.z > EZ_) { return q.y > 14. && q.y < 20. ? v * clereP(q) : 0.; }
    else return 0.;
  }
  if (p.z >= 0.) { vec3 q = p + L * ((${AX + 0.6} - p.x) / L.x); if (q.y > 9.6 || q.z > W_) return 0.; return v * aisleWin(q); }
  if (p.z > -1.2 || p.z < -10.8) return 0.;
  vec3 q = p + L * ((22.6 - p.x) / L.x); if (q.y > 20. || q.z > -1.2 || q.z < -10.8) return 0.;
  return v * stWin(q);
}
// a flame's light reaching b from a: the arcades, St Cuthbert's screen and the Wallingford screen stand between
float occ(vec3 a, vec3 b){
  float o = 1.;
  if ((a.x + 6.) * (b.x + 6.) < 0.) o *= apA(mix(a, b, (-6. - a.x) / (b.x - a.x)), -1.);
  if ((a.x - 6.) * (b.x - 6.) < 0.) o *= apA(mix(a, b, (6. - a.x) / (b.x - a.x)), 1.);
  if ((a.z - ${SCR1}.) * (b.z - ${SCR1}.) < 0.) { vec3 q = mix(a, b, (${SCR1}. - a.z) / (b.z - a.z)); if (abs(q.x) < 5. && q.y < 6.4) o *= arch(abs(q.x) - 2.5, q.y, .6, -9., 2.2, 1., .05); }
  if ((a.z - ${SCR2}.) * (b.z - ${SCR2}.) < 0.) { vec3 q = mix(a, b, (${SCR2}. - a.z) / (b.z - a.z)); if (abs(q.x) < 5. && q.y < 12.6) o *= arch(abs(q.x) - 3.6, q.y, .55, -9., 2.2, 1., .05); }
  return o;
}
`
// procedural albedo per kind: 1 Norman (Roman brick, limewash), 2 ashlar, 3 the floor
const ALBEDO = /* glsl */ `
float fb3(vec3 p){ return vn3(p) * .55 + vn3(p * 2.13 + 7.1) * .3 + vn3(p * 4.7 + 3.3) * .15; }
vec3 albedo(vec3 p, vec3 n){
  vec2 st = abs(n.x) > .6 ? p.zy : abs(n.z) > .6 ? p.xy : p.xz;
  #if KIND == 1 || KIND == 2
    bool goth = (KIND == 2) || (abs(p.x) > 4.9 && abs(p.x) < 7.2 && p.z > (p.x > 0. ? ${GZS}. : ${GZN}.) + .7 && p.z < W_);
    if (goth) {
      // ashlar: pale clunch and limestone blocks, thin joints
      vec2 b = vec2(st.x / .62 + floor(st.y / .36) * .5, st.y / .36), id = floor(b), f = fract(b), w = fwidth(b);
      float j = (1. - smoothstep(.0, w.x * 1.5 + .02, min(f.x, 1. - f.x))) + (1. - smoothstep(.0, w.y * 1.5 + .04, min(f.y, 1. - f.y)));
      j *= 1. - smoothstep(.3, .8, max(w.x, w.y));
      vec3 c = vec3(.56, .53, .46) * (.86 + .22 * h31(vec3(id, 3.))) * (.85 + .3 * fb3(p * 1.7));
      return mix(c, vec3(.36, .34, .3), clamp(j, 0., 1.) * .6) * mix(.75, 1., smoothstep(0., 2., p.y));
    }
    // Roman brick: long flat tiles in thick mortar, under limewash that has flaked away in patches
    float cr = p.z < 0. && p.z > -12. ? -.25 : 0.;
    vec2 b = vec2(st.x / .44 + floor(st.y / .075) * .37, st.y / .075), id = floor(b), f = fract(b), w = fwidth(b);
    float mort = max(1. - smoothstep(.0, .3, min(f.y, 1. - f.y)), 1. - smoothstep(.0, .06, min(f.x, 1. - f.x)));
    float aa = smoothstep(.25, .7, max(w.x * .5, w.y));
    vec3 brick = vec3(.42, .19, .12) * (.7 + .5 * h31(vec3(id, 1.))) + vec3(.04, .03, 0.) * h31(vec3(id, 9.));
    brick = mix(mix(brick, vec3(.5, .46, .4), mort), vec3(.44, .27, .19), aa);
    float pl = smoothstep(.47, .55, fb3(p * vec3(.45, .3, .45)) + .12 + cr + .1 * smoothstep(6., 1., p.y));
    vec3 lime = vec3(.63, .59, .5) * (.82 + .25 * fb3(p * 2.3)) - vec3(.08, .07, .04) * smoothstep(.55, .9, fb3(p * .9 + 4.));
    return mix(brick, lime, pl) * mix(.7, 1., smoothstep(0., 1.6, p.y));
  #elif KIND == 3
    // the floor: worn stone flags, black marble ledger stones in the walk, a few brass-lettered
    vec2 b = vec2(p.x / 1.1 + floor(p.z / .78) * .41, p.z / .78), id = floor(b), f = fract(b), w = fwidth(b);
    float j = max(1. - smoothstep(.0, w.x + .02, min(f.x, 1. - f.x)), 1. - smoothstep(.0, w.y + .03, min(f.y, 1. - f.y)));
    float r = h31(vec3(id, 5.)); vec3 c = mix(vec3(.4, .38, .34), vec3(.3, .29, .27), r) * (.8 + .35 * fb3(p * 1.3));
    if (abs(p.x) < 1.2 && r > .72 && p.z > -12.) c = vec3(.06, .06, .065) + .03 * fb3(p * 9.);
    return mix(c, vec3(.14, .13, .12), j * .7);
  #else
    return vec3(1.);
  #endif
}
`
const LU = {
  lP: { value: Array.from({ length: NL }, () => V()) }, lC: { value: Array.from({ length: NL }, () => new THREE.Color()) }, lI: { value: new Array(NL).fill(0) },
  moonDir: { value: MOON }, moonCol: { value: new THREE.Color() }, ambS: { value: new THREE.Color() }, ambG: { value: new THREE.Color() },
}
const lit = (mat, kind = 0) => {
  mat.defines = { ...(mat.defines || {}), KIND: kind }
  mat.customProgramCacheKey = () => 'sta16-' + kind
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, LU)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP, vWN;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wq = vec4(transformed, 1.); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wq = instanceMatrix * wq; wn = mat3(instanceMatrix) * wn;
        #endif
        vWP = (modelMatrix * wq).xyz; vWN = normalize(mat3(modelMatrix) * wn); }`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP, vWN;\nuniform vec3 ambS, ambG;\n${COMMON}\n${ALBEDO}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= albedo(vWP, normalize(vWN));')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        vec3 Nw = inverseTransformDirection(normal, viewMatrix), Vw = normalize(cameraPosition - vWP), E = vec3(0.), Sp = vec3(0.);
        float shin = exp2(11. * (1. - roughnessFactor)) + 2., mv = max(dot(Nw, moonDir), 0.);
        #if KIND != 9
          for (int i = 0; i < NL; i++) {
            if (lI[i] <= 0.) continue;
            vec3 Lv = lP[i] - vWP; float d2 = dot(Lv, Lv); if (d2 > 260.) continue; vec3 L = Lv * inversesqrt(d2);
            float nl = dot(Nw, L); if (nl <= 0.) continue;
            float o = occ(vWP + Nw * .04, lP[i]); if (o <= 0.) continue;
            vec3 e = lC[i] * (lI[i] * o * nl / (d2 + .04));
            E += e; Sp += e * pow(max(dot(Nw, normalize(L + Vw)), 0.), shin) * (shin + 8.) / 25.;
          }
          if (mv > 0.) mv *= moonVis(vWP + Nw * .06);
        #endif
        E += moonCol * mv + mix(ambG, ambS, Nw.y * .5 + .5);
        reflectedLight.directDiffuse += diffuseColor.rgb * E * .3;
        reflectedLight.directSpecular += Sp * .05 * (1. - roughnessFactor * .8);
      }`)
  }
  return mat
}
const std = (o, kind = 0) => lit(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, envMapIntensity: 0.3, ...o }), kind)

// ---- canvases: the nave ceiling (one bay), the tower ceiling, and the wall paintings
const canvas = (w, h, f) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace, (t.anisotropy = 8); return t }
const age = (g, w, h, n, k = 1) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(40,26,14,${rr(0.02, 0.1) * k})`; g.beginPath(), g.arc(rr(w), rr(h), rr(2, 30), 0, TAU), g.fill() } }
const naveCeil = () => canvas(1024, 512, (g, w, h) => {
  seed(5), (g.fillStyle = '#3a2116'), g.fillRect(0, 0, w, h)
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const x = (i * w) / 4, y = (j * h) / 2, pw = w / 4, ph = h / 2
    g.fillStyle = '#a88f68', g.fillRect(x + 10, y + 10, pw - 20, ph - 20)
    g.strokeStyle = '#7a2a1c', (g.lineWidth = 7), g.strokeRect(x + 18, y + 18, pw - 36, ph - 36)
    g.strokeStyle = '#2f4a36', (g.lineWidth = 3), g.strokeRect(x + 28, y + 28, pw - 56, ph - 56)
    const cx = x + pw / 2, cy = y + ph / 2
    g.fillStyle = (i + j) & 1 ? '#7a2a1c' : '#2f4a36', g.beginPath(), g.arc(cx, cy, 64, 0, TAU), g.fill()
    g.strokeStyle = '#b8862e', (g.lineWidth = 6), g.stroke()
    g.fillStyle = '#b8862e'
    for (let k = 0; k < 4; k++) { const a = (k * TAU) / 4 + TAU / 8; g.beginPath(), g.arc(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26, 22, 0, TAU), g.fill() }
    g.fillStyle = (i + j) & 1 ? '#2f4a36' : '#7a2a1c', g.beginPath(), g.arc(cx, cy, 14, 0, TAU), g.fill()
    // leafy sprays in the corners
    g.strokeStyle = '#2f4a36', (g.lineWidth = 3)
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.beginPath(); g.moveTo(cx + sx * 70, cy + sy * 50); g.quadraticCurveTo(cx + sx * 95, cy + sy * 90, cx + sx * 75, cy + sy * 70); g.stroke() }
  }
  age(g, w, h, 500)
})
const towerCeil = () => canvas(1024, 1024, (g, w, h) => {
  seed(8), (g.fillStyle = '#2a1810'), g.fillRect(0, 0, w, h)
  const n = 8, s = w / n, grounds = ['#1f3a2a', '#6a1e18', '#1d2850']
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = i * s, y = j * s, cx = x + s / 2, cy = y + s / 2, red = (i + j) & 1
    g.fillStyle = grounds[(i * 3 + j) % 3], g.fillRect(x + 6, y + 6, s - 12, s - 12)
    g.strokeStyle = '#b8862e', (g.lineWidth = 4), g.strokeRect(x + 10, y + 10, s - 20, s - 20)
    // a Tudor-ish rose: five outer petals, five inner, gold seeds, green barbs
    g.fillStyle = '#2f5a30'; for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU + 0.63; g.beginPath(), g.moveTo(cx, cy), g.lineTo(cx + Math.cos(a - 0.15) * 46, cy + Math.sin(a - 0.15) * 46), g.lineTo(cx + Math.cos(a) * 54, cy + Math.sin(a) * 54), g.lineTo(cx + Math.cos(a + 0.15) * 46, cy + Math.sin(a + 0.15) * 46), g.fill() }
    for (const [r, c] of [[38, red ? '#a3271c' : '#d8cfba'], [22, red ? '#d8cfba' : '#a3271c']]) { g.fillStyle = c; for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; g.beginPath(), g.arc(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, r * 0.52, 0, TAU), g.fill() } }
    g.fillStyle = '#c9952e', g.beginPath(), g.arc(cx, cy, 8, 0, TAU), g.fill()
  }
  age(g, w, h, 700, 0.8)
})
const paintings = () => canvas(1024, 512, (g, w, h) => {
  seed(21)
  const fig = (x, y, s, robe, cloak) => { // a standing figure: robe, cloak, head with halo
    g.fillStyle = robe, g.beginPath(), g.moveTo(x - 9 * s, y), g.quadraticCurveTo(x - 20 * s, y + 70 * s, x - 22 * s, y + 118 * s), g.lineTo(x + 22 * s, y + 118 * s), g.quadraticCurveTo(x + 20 * s, y + 70 * s, x + 9 * s, y), g.fill()
    g.fillStyle = cloak, g.beginPath(), g.moveTo(x - 10 * s, y + 4 * s), g.quadraticCurveTo(x - 26 * s, y + 50 * s, x - 14 * s, y + 96 * s), g.lineTo(x + 4 * s, y + 40 * s), g.fill()
    g.strokeStyle = '#c98a2e', (g.lineWidth = 3), g.beginPath(), g.arc(x, y - 12 * s, 15 * s, 0, TAU), g.stroke()
    g.fillStyle = '#d9c3a0', g.beginPath(), g.arc(x, y - 12 * s, 9 * s, 0, TAU), g.fill()
    g.strokeStyle = '#7a2a1c', (g.lineWidth = 1.5), g.stroke()
  }
  for (let k = 0; k < 4; k++) {
    const x0 = k * 256
    g.fillStyle = '#c8ae82', g.fillRect(x0, 0, 256, 512)
    g.strokeStyle = '#8a2f1f', (g.lineWidth = 9), g.strokeRect(x0 + 12, 12, 232, 488)
    g.lineWidth = 4, g.beginPath(), g.moveTo(x0 + 12, 318), g.lineTo(x0 + 244, 318), g.stroke()
    g.fillStyle = '#b49466', g.fillRect(x0 + 20, 20, 216, 294)
    // the Crucifixion: the cross, Christ, Mary and John
    const cx = x0 + 128
    g.fillStyle = '#5e2416', g.fillRect(cx - 7, 46, 14, 262), g.fillRect(cx - 74, 92, 148, 12)
    g.strokeStyle = '#e0cba6', (g.lineWidth = 8), g.lineCap = 'round'
    g.beginPath(), g.moveTo(cx - 64, 100), g.quadraticCurveTo(cx - 30, 108, cx, 118), g.quadraticCurveTo(cx + 30, 108, cx + 64, 100), g.stroke()
    g.fillStyle = '#e0cba6', g.beginPath(), g.moveTo(cx - 12, 114), g.lineTo(cx + 12, 114), g.lineTo(cx + 8, 190), g.lineTo(cx - 8, 190), g.fill()
    g.fillStyle = '#efe6d2', g.fillRect(cx - 13, 178, 26, 22)
    g.lineWidth = 6, g.beginPath(), g.moveTo(cx - 4, 198), g.quadraticCurveTo(cx + 6, 240, cx + 1, 276), g.moveTo(cx + 4, 198), g.quadraticCurveTo(cx + 8, 240, cx + 1, 276), g.stroke()
    g.strokeStyle = '#c98a2e', (g.lineWidth = 3), g.beginPath(), g.arc(cx + 4, 92, 16, 0, TAU), g.stroke()
    g.fillStyle = '#e0cba6', g.beginPath(), g.arc(cx + 4, 94, 10, 0, TAU), g.fill()
    fig(x0 + 58, 176, 1, ['#7d3424', '#6a2c22', '#7d4a2a', '#6e3a2a'][k], '#3e4a56')
    fig(x0 + 198, 176, 1, ['#5f6a4a', '#7d3424', '#5a5f46', '#7a5a2c'][k], '#8a2f1f')
    // below: the Virgin and Child, an Annunciation, a bishop saint, a Virgin and Child again
    if (k === 1) { fig(x0 + 80, 372, 0.95, '#efe2c4', '#8a5a2a'); g.fillStyle = '#9a7a4a'; g.beginPath(), g.moveTo(x0 + 70, 372), g.quadraticCurveTo(x0 + 30, 340, x0 + 40, 420), g.fill(); fig(x0 + 178, 372, 0.95, '#3e4a6a', '#7d3424'); g.strokeStyle = '#5e6a3a', (g.lineWidth = 4), g.beginPath(), g.moveTo(x0 + 128, 470), g.lineTo(x0 + 128, 400), g.stroke() }
    else if (k === 2) { fig(x0 + 128, 360, 1.05, '#efe2c4', '#8a2f1f'); g.strokeStyle = '#c98a2e', (g.lineWidth = 4), g.beginPath(), g.moveTo(x0 + 160, 490), g.lineTo(x0 + 160, 350), g.arc(x0 + 150, 350, 10, 0, Math.PI, true), g.stroke(); g.fillStyle = '#efe2c4', g.beginPath(), g.moveTo(x0 + 118, 340), g.lineTo(x0 + 128, 316), g.lineTo(x0 + 138, 340), g.fill() }
    else { fig(x0 + 128, 360, 1.05, '#3e4a6a', '#7d3424'); g.fillStyle = '#e0cba6', g.beginPath(), g.arc(x0 + 116, 404, 13, 0, TAU), g.fill(); g.strokeStyle = '#c98a2e', (g.lineWidth = 2), g.beginPath(), g.arc(x0 + 116, 396, 11, 0, TAU), g.stroke() }
  }
  // seven hundred years: limewashed over at the Reformation, uncovered, faded: flaked patches down to the plaster, grime
  const id = g.getImageData(0, 0, w, h), d = id.data
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, n = fbm2(x / 38, y / 38, 4), f = fbm2(x / 7 + 40, y / 7, 3), loss = smooth((n * 0.75 + f * 0.25 - 0.57) / 0.05)
    const fade = 0.72 + 0.25 * fbm2(x / 90 + 9, y / 90, 3), grime = 0.85 + 0.15 * f
    for (let c = 0; c < 3; c++) d[i + c] = lerp(lerp(200, d[i + c], fade) * grime, [176, 160, 132][c] * grime, loss)
    d[i + 3] = 255 * (1 - 0.35 * loss) * (0.9 + 0.1 * f)
  }
  g.putImageData(id, 0, 0), age(g, w, h, 600, 0.8)
})

go('St Albans, the nave', ({ scene, camera, renderer, composer }) => {
  camera.far = 400, camera.updateProjectionMatrix()
  renderer.shadowMap.enabled = false
  scene.children.forEach(c => c.isLight && (c.intensity *= 0.02)), (scene.environmentIntensity = 0.05)
  scene.background = new THREE.Color(0x030510), (scene.fog = null)
  const haze = new THREE.Color(C.haze), accent = new THREE.Color(C.accent)
  LU.moonCol.value.set(0x9ab8d8).lerp(haze, 0.35).multiplyScalar(1.0)
  LU.ambS.value.set(0x1a2236).multiplyScalar(0.035), LU.ambG.value.set(0x3a2214).multiplyScalar(0.03)
  sky(scene, { r: 160, top: 0x05060f, horizon: 0x1c2036, glow: 0x30304e, gdir: MOON.toArray(), stars: 0 })

  // ---- materials
  const norman = std({ color: 0xffffff, roughness: 0.92 }, 1), ashlar = std({ color: 0xffffff, roughness: 0.8 }, 2)
  const floorM = std({ color: 0xffffff, roughness: 0.38, envMapIntensity: 0.5 }, 3)
  const wood = std({ color: 0x3a2618, roughness: 0.7 }), darkWood = std({ color: 0x23160e, roughness: 0.75 })
  const iron = std({ color: 0x1c1a18, roughness: 0.45, metalness: 0.3 }), wax = std({ color: 0xd8c8a4, roughness: 0.6, emissive: 0x1a0e04 })
  const violet = std({ color: new THREE.Color(0x4a1f6a).lerp(accent, 0.15), roughness: 0.9 }), gold = std({ color: 0x8a6a30, roughness: 0.35, metalness: 0.5 })
  const marble = std({ color: 0x3a3e38, roughness: 0.3 }), cloth = std({ color: 0x6e1218, roughness: 0.95, side: THREE.DoubleSide }), voidM = std({ color: 0x050403, roughness: 1 })
  const pipe = std({ color: 0x8a8a88, roughness: 0.25, metalness: 0.6 }), statue = std({ color: 0x8a8478, roughness: 0.8 })
  const snowM = std({ color: 0x5c6478, roughness: 0.95 }, 9), outDark = std({ color: 0x0c0e14, roughness: 1 }, 9)
  const ceilM = std({ color: 0xffffff, map: naveCeil(), roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0.012 }), towM = std({ color: 0xffffff, map: towerCeil(), roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0.02 })
  ceilM.emissiveMap = ceilM.map, (towM.emissiveMap = towM.map)
  ceilM.map.wrapS = ceilM.map.wrapT = THREE.RepeatWrapping
  const paintM = std({ color: 0xbababa, map: paintings(), transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })

  // ---- walls: each a Shape (the arches of its arcade cut up from the floor, its windows as holes) extruded to its thickness,
  //      laid along the plan by a basis (eu along the wall, up, ew through it, outwards)
  const B = bag(), glass = [], sills = [], mullions = []
  const archTo = (P, a, b, sp, pt) => {
    const hw = (b - a) / 2
    if (pt === 2) P.lineTo(b, sp)
    else if (!pt) P.absarc((a + b) / 2, sp, hw, Math.PI, 0, true)
    else { const R = 1.6 * hw, th = Math.acos((hw - R) / R); P.absarc(a + R, sp, R, Math.PI, th, true), P.absarc(b - R, sp, R, Math.PI - th, 0, true) }
  }
  const outline = (P, u, o) => { const a = u - o.hw, b = u + o.hw; P.moveTo(a, o.y0), P.lineTo(a, o.sp), archTo(P, a, b, o.sp, o.pt), P.lineTo(b, o.y0), P.lineTo(a, o.y0); return P }
  const basis = (eu, ew, org) => new THREE.Matrix4().makeBasis(V(...eu), V(0, 1, 0), V(...ew)).setPosition(V(...org))
  const wall = (mat, Mb, len, h, depth, arches = [], wins = [], o = {}) => {
    const s = new THREE.Shape(); s.moveTo(0, 0)
    for (const a of [...arches].sort((p, q) => p.u - q.u)) { const l = a.u - a.hw, r = a.u + a.hw; s.lineTo(l, 0), s.lineTo(l, a.sp), archTo(s, l, r, a.sp, a.pt), s.lineTo(r, 0) }
    s.lineTo(len, 0), s.lineTo(len, h), s.lineTo(0, h)
    for (const w of wins) {
      s.holes.push(w.round ? new THREE.Path().absarc(w.u, w.y, w.r, 0, TAU, false) : outline(new THREE.Path(), w.u, w))
      if (w.noGlass) continue
      const gl = new THREE.ShapeGeometry(w.round ? new THREE.Shape().absarc(w.u, w.y, w.r, 0, TAU, false) : outline(new THREE.Shape(), w.u, w), 16)
      gl.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, depth - (o.gin ?? 0.4)).premultiply(Mb)), (w.round ? (rose.push(gl)) : glass.push(gl))
      if (!w.round) {
        // snow drifted on the outer sill
        const sg = new THREE.CylinderGeometry(0.2, 0.2, w.hw * 2 - 0.04, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).scale(1, 0.6, 1)
        sills.push(sg.applyMatrix4(new THREE.Matrix4().makeTranslation(w.u, w.y0, depth - 0.18).premultiply(Mb)))
        if (w.mull) for (const mu of w.mull) mullions.push(new THREE.BoxGeometry(0.12, w.sp + 1.5 * w.hw - w.y0, 0.18).translate(w.u + mu, (w.sp + 1.5 * w.hw + w.y0) / 2, depth - 0.4).applyMatrix4(Mb))
      }
    }
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 }); g.applyMatrix4(Mb), B.add(g, mat)
  }
  const rose = []
  // nave arcades, triforium, clerestory
  for (const side of [-1, 1]) {
    const Mb = side < 0 ? basis([0, 0, 1], [-1, 0, 0], [-HX, 0, 0]) : basis([0, 0, -1], [1, 0, 0], [HX, 0, W]), zu = z => (side < 0 ? z : W - z)
    const arches = [], wins = [], aw = []
    for (let k = 0; k < 10; k++) {
      const zc = W - 5 * (k + 0.5), g = zc > (side > 0 ? GZS : GZN), u = zu(zc)
      arches.push({ u, ...(g ? AR_G : AR_N) }), wins.push({ u, ...(g ? TR_G : TR_N), noGlass: true }, { u, ...(g ? CL_G : CL_N) })
      aw.push({ u, ...(g ? AW_G : AW_N), mull: g ? [0] : null })
      // Gothic piers: clustered shafts on their faces
      if (g && k < 9) { const zp = zc - 2.5; for (const [dx, dz] of [[0.15, 0], [1.85, 0], [1, 0.62], [1, -0.62]]) B.add(new THREE.CylinderGeometry(0.17, 0.19, 5.8, 10), ashlar, M(side * (HX + dx), 2.9, zp + dz)) }
      if (k < 9) { const zp = zc - 2.5; B.add(new THREE.BoxGeometry(2.3, 0.3, g ? 1.6 : 2.4), g ? ashlar : norman, M(side * (HX + 1), (g ? AR_G : AR_N).sp, zp)) } // impost
    }
    wall(norman, Mb, W, CEIL + 0.5, AT, arches, wins)
    // the aisle: outer wall with its windows, its ceiling, the triforium's back wall, and its snowy roof outside
    wall(norman, side < 0 ? basis([0, 0, 1], [-1, 0, 0], [-AX, 0, 0]) : basis([0, 0, -1], [1, 0, 0], [AX, 0, W]), W, 10, 1.2, [], aw, { gin: 0.35 })
    B.add(new THREE.PlaneGeometry(AX - HX - AT + 0.2, W).rotateX(Math.PI / 2), darkWood, M(side * (HX + AT + (AX - HX - AT) / 2), 9.6, W / 2))
    B.add(new THREE.PlaneGeometry(W, 5).rotateY((-side * Math.PI) / 2), voidM, M(side * 8.6, 12, W / 2))
    B.add(new THREE.BoxGeometry(8, 0.3, W + 2), snowM, mul(M(side * 10.6, 12.5, W / 2), M(0, 0, 0, 0, 0, -side * 0.5)))
  }
  // the west wall: the door, the great west window, the aisles' west windows
  wall(ashlar, basis([1, 0, 0], [0, 0, 1], [-14.2, 0, W]), 28.4, CEIL + 2, 2, [{ u: 14.2, hw: 1.7, sp: 4.6, pt: 2 }],
    [{ u: 14.2, hw: 3.6, y0: 8, sp: 13.4, pt: 1, mull: [-2.16, -0.72, 0.72, 2.16] }, { u: 4.2, hw: 1, y0: 3, sp: 5.8, pt: 1 }, { u: 24.2, hw: 1, y0: 3, sp: 5.8, pt: 1 }], { gin: 0.5 })
  B.add(new THREE.TorusGeometry(1.2, 0.08, 6, 32), ashlar, M(0, 17.2, W + 1.5)), B.add(new THREE.BoxGeometry(7.2, 0.14, 0.2), ashlar, M(0, 13.4, W + 1.5))
  // the crossing: west and east arches under the tower (spanning the transepts too), north and south arches, the tower windows
  wall(norman, basis([-1, 0, 0], [0, 0, -1], [22, 0, 0]), 44, TOWER, 1.2, [{ u: 22, hw: 4.2, sp: 12, pt: 0 }, { u: 12, hw: 2.4, sp: 6.4, pt: 0 }, { u: 32, hw: 2.4, sp: 6.4, pt: 0 }])
  wall(norman, basis([-1, 0, 0], [0, 0, -1], [22, 0, -10.8]), 44, TOWER, 1.2, [{ u: 22, hw: 4.2, sp: 12, pt: 0 }])
  for (const side of [-1, 1]) {
    const tw = [2.4, 7.2].map(u => ({ u, hw: 0.55, y0: 21.5, sp: 24.4, pt: 0 }))
    wall(norman, side < 0 ? basis([0, 0, 1], [-1, 0, 0], [-HX, 0, -10.8]) : basis([0, 0, -1], [1, 0, 0], [HX, 0, -1.2]), 9.6, TOWER, 1.2, [{ u: 4.8, hw: 3.6, sp: 11.5, pt: 0 }], tw, { gin: 0.3 })
    // the transept: its end wall (the rose to the north, a great Perpendicular window to the south), its ceiling
    if (side < 0) wall(norman, basis([0, 0, 1], [-1, 0, 0], [-22, 0, -12]), 12, 21, 1.2, [], [{ u: 6, y: 13.2, r: 4.2, round: true }, { u: 3.6, hw: 0.6, y0: 3, sp: 6.5, pt: 1 }, { u: 8.4, hw: 0.6, y0: 3, sp: 6.5, pt: 1 }], { gin: 0.4 })
    else wall(norman, basis([0, 0, -1], [1, 0, 0], [22, 0, 0]), 12, 21, 1.2, [], [{ u: 6, hw: 2.4, y0: 6, sp: 13, pt: 1, mull: [-0.8, 0.8] }], { gin: 0.4 })
    B.add(new THREE.PlaneGeometry(16, 12).rotateX(Math.PI / 2), darkWood, M(side * 14, CEIL, -6))
  }
  // presbytery and the Saint's Chapel: blind below, clerestory above; the east wall
  for (const side of [-1, 1]) {
    const cl = [0, 1, 2, 3, 4, 5].map(k => -14.5 - 5 * k), Mb = side < 0 ? basis([0, 0, 1], [-1, 0, 0], [-HX, 0, EZ]) : basis([0, 0, -1], [1, 0, 0], [HX, 0, -12])
    wall(norman, Mb, 30, CEIL + 0.5, AT, [], cl.map(z => ({ u: side < 0 ? z - EZ : -12 - z, ...CL_N })))
    for (const z of [-17, -22, -27, -32, -37]) B.add(new THREE.BoxGeometry(0.5, CEIL, 0.6), norman, M(side * (HX - 0.2), CEIL / 2, z)) // wall shafts
    for (let z = -13; z > EZ; z -= 1.25) B.add(new THREE.BoxGeometry(0.25, 3.4, 0.25), ashlar, M(side * (HX - 0.12), 1.7, z)) // blind arcading
    B.add(new THREE.BoxGeometry(0.3, 0.25, 30), ashlar, M(side * (HX - 0.12), 3.5, -27))
  }
  wall(norman, basis([-1, 0, 0], [0, 0, -1], [7, 0, EZ]), 14, CEIL + 0.5, 1.2, [], [{ u: 7, hw: 2.4, y0: 8, sp: 13, pt: 1, mull: [-0.8, 0.8] }])
  // ceilings: the nave's painted boards (with moulded ribs and bosses), the presbytery's, the tower's roses
  {
    const g = new THREE.PlaneGeometry(10, W).rotateX(Math.PI / 2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 10)
    B.add(g, ceilM, M(0, CEIL, W / 2))
    const gp = new THREE.PlaneGeometry(10, 30).rotateX(Math.PI / 2), up = gp.attributes.uv; for (let i = 0; i < up.count; i++) up.setY(i, up.getY(i) * 6)
    B.add(gp, ceilM, M(0, CEIL, -27))
    for (const x of [-5, -2.5, 0, 2.5, 5]) B.add(new THREE.BoxGeometry(0.16, 0.16, W), darkWood, M(x, CEIL - 0.08, W / 2)), B.add(new THREE.BoxGeometry(0.16, 0.16, 30), darkWood, M(x, CEIL - 0.08, -27))
    for (let z = -42; z <= W; z += 2.5) if (z > 0.5 || z < -11.5) B.add(new THREE.BoxGeometry(10, 0.16, 0.16), darkWood, M(0, CEIL - 0.08, z))
    for (let z = -42; z <= W; z += 2.5) if (z > 0.5 || z < -11.5) for (const x of [-2.5, 0, 2.5]) B.add(new THREE.BoxGeometry(0.3, 0.12, 0.3), gold, M(x, CEIL - 0.18, z))
    B.add(new THREE.PlaneGeometry(10, 9.6).rotateX(Math.PI / 2), towM, M(0, TOWER, -6))
    for (let k = 0; k <= 8; k++) B.add(new THREE.BoxGeometry(0.12, 0.12, 9.6), darkWood, M(-5 + (k * 10) / 8, TOWER - 0.06, -6)), B.add(new THREE.BoxGeometry(10, 0.12, 0.12), darkWood, M(0, TOWER - 0.06, -10.8 + (k * 9.6) / 8))
  }
  // the floor; outside: the snow, the porch step, yews and the town's dark roofs beyond
  B.add(new THREE.PlaneGeometry(46, W - EZ + 2).rotateX(-Math.PI / 2), floorM, M(0, 0, (W + EZ) / 2 + 1))
  B.add(new THREE.PlaneGeometry(200, 120).rotateX(-Math.PI / 2), snowM, M(0, 0, W + 62))
  B.add(new THREE.BoxGeometry(5, 0.2, 1.6), snowM, M(0, 0.1, W + 2.8))
  seed(41); for (let i = 0; i < 14; i++) { const x = rr(-40, 40), z = W + rr(14, 50); if (Math.abs(x) < 3 && z < W + 22) continue; const h = rr(4, 9); B.add(new THREE.ConeGeometry(h * 0.32, h, 8), outDark, M(x, h / 2, z)) }
  for (let i = 0; i < 10; i++) { const x = -60 + i * 13 + rr(-3, 3), z = W + rr(60, 80), h = rr(6, 12); B.add(new THREE.BoxGeometry(rr(8, 12), h, 6), outDark, M(x, h / 2, z)), B.add(new THREE.BoxGeometry(rr(8, 12), 0.4, 7), snowM, mul(M(x, h + 0.6, z), M(0, 0, 0, 0.25))) }

  // ---- St Cuthbert's screen with the organ on it; the nave altar
  {
    wall(ashlar, basis([-1, 0, 0], [0, 0, -1], [5, 0, SCR1 + 0.6]), 10, 6.4, 1.2, [{ u: 2.5, hw: 0.6, sp: 2.2, pt: 1 }, { u: 7.5, hw: 0.6, sp: 2.2, pt: 1 }])
    for (let k = 0; k < 13; k++) { const x = -4.6 + k * 0.766; if (Math.abs(Math.abs(x) - 2.5) < 0.8) continue; B.add(new THREE.BoxGeometry(0.1, 2.6, 0.12), ashlar, M(x, 4.1, SCR1 + 0.66)) }
    B.add(new THREE.BoxGeometry(10.2, 0.3, 1.5), ashlar, M(0, 6.4, SCR1)), B.add(new THREE.BoxGeometry(10, 0.25, 0.25), ashlar, M(0, 2.7, SCR1 + 0.7))
    for (let k = 0; k < 20; k++) B.add(new THREE.BoxGeometry(0.22, 0.3, 0.3), ashlar, M(-4.75 + k * 0.5, 6.7, SCR1 + 0.6))
    for (const s of [-1, 1]) {
      B.add(new THREE.BoxGeometry(3.2, 4.6, 1.3), darkWood, M(s * 3.2, 8.9, SCR1)), B.add(new THREE.BoxGeometry(3.4, 0.3, 1.5), gold, M(s * 3.2, 11.3, SCR1))
      for (let k = 0; k < 9; k++) { const h = 2.2 + 1.6 * Math.sin((k / 8) * Math.PI); B.add(new THREE.CylinderGeometry(0.11, 0.11, h, 10), pipe, M(s * (1.85 + k * 0.33), 7.4 + h / 2, SCR1 + 0.7)), B.add(new THREE.ConeGeometry(0.11, 0.2, 10), pipe, M(s * (1.85 + k * 0.33), 7.3, SCR1 + 0.7, Math.PI)) }
    }
    B.add(new THREE.BoxGeometry(2.6, 1.0, 1.0), ashlar, M(0, 0.5, SCR1 + 1.6)), B.add(new THREE.BoxGeometry(2.7, 0.92, 0.04), violet, M(0, 0.5, SCR1 + 2.12)), B.add(new THREE.BoxGeometry(2.8, 0.06, 1.1), violet, M(0, 1.02, SCR1 + 1.6))
    B.add(new THREE.BoxGeometry(5, 0.15, 3), ashlar, M(0, 0.075, SCR1 + 1.8))
  }
  // ---- the Wallingford screen: tiers of niches with their saints; the high altar before it
  const sts = []
  {
    wall(ashlar, basis([-1, 0, 0], [0, 0, -1], [5, 0, SCR2 + 0.4]), 10, 12.6, 0.8, [{ u: 1.4, hw: 0.55, sp: 2.2, pt: 1 }, { u: 8.6, hw: 0.55, sp: 2.2, pt: 1 }])
    const fz = SCR2 + 0.42
    for (let t = 0; t < 3; t++) {
      const y = 3.2 + t * 3.0
      B.add(new THREE.BoxGeometry(10, 0.22, 0.4), ashlar, M(0, y - 0.15, fz + 0.1))
      for (let k = 0; k < 8; k++) { const x = -4.5 + k * (9 / 7); B.add(new THREE.BoxGeometry(0.16, 2.7, 0.35), ashlar, M(x, y + 1.3, fz + 0.1)) }
      for (let k = 0; k < 7; k++) {
        const x = -4.5 + (k + 0.5) * (9 / 7)
        B.add(new THREE.BoxGeometry(1.0, 2.3, 0.06), voidM, M(x, y + 1.15, fz + 0.01))
        B.add(new THREE.ConeGeometry(0.55, 0.6, 4), ashlar, M(x, y + 2.55, fz + 0.2, 0, Math.PI / 4)), B.add(new THREE.ConeGeometry(0.07, 0.5, 4), ashlar, M(x, y + 3.0, fz + 0.2))
        if (!(t === 1 && k === 3)) sts.push([x, y + 0.95, fz + 0.22])
      }
    }
    B.add(new THREE.BoxGeometry(0.14, 2.4, 0.14), gold, M(0, 7.4, fz + 0.3)), B.add(new THREE.BoxGeometry(1.3, 0.14, 0.14), gold, M(0, 7.9, fz + 0.3))
    for (let k = 0; k < 24; k++) B.add(new THREE.BoxGeometry(0.2, 0.3, 0.5), ashlar, M(-4.8 + k * 0.42, 12.75, SCR2))
    B.add(new THREE.BoxGeometry(3.2, 1.05, 1.1), ashlar, M(0, 0.53, SCR2 + 1.4)), B.add(new THREE.BoxGeometry(3.3, 0.95, 0.04), violet, M(0, 0.5, SCR2 + 1.97)), B.add(new THREE.BoxGeometry(3.4, 0.06, 1.2), violet, M(0, 1.08, SCR2 + 1.4))
    for (let k = 0; k < 3; k++) B.add(new THREE.BoxGeometry(6 - k, 0.16, 3.4 - k * 0.6), ashlar, M(0, 0.08 + k * 0.16, SCR2 + 1.7 + k * 0.2))
  }
  // ---- the shrine: Purbeck marble pedestal with its niches, the red canopy above; the oak watching loft
  {
    const z = SHZ
    B.add(new THREE.BoxGeometry(1.6, 0.25, 3.3), marble, M(0, 0.125, z)), B.add(new THREE.BoxGeometry(1.15, 1.8, 2.8), marble, M(0, 1.15, z)), B.add(new THREE.BoxGeometry(1.4, 0.16, 3.05), marble, M(0, 2.13, z))
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const zz = z - 1.2 + k * 0.6; B.add(new THREE.BoxGeometry(0.06, 1.3, 0.08), marble, M(s * 0.6, 1.15, zz)); if (k < 4) B.add(new THREE.BoxGeometry(0.03, 0.55, 0.36), voidM, M(s * 0.585, 1.1, zz + 0.3)) }
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.add(new THREE.ConeGeometry(0.08, 0.5, 4), marble, M(sx * 0.62, 2.45, z + sz * 1.45))
    // the canopy: a gabled red tester with a deep valance, edged in gold
    const roof = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.9, 0), new THREE.Vector2(0.9, 0), new THREE.Vector2(0, 0.62)]), { depth: 3.4, bevelEnabled: false }).translate(0, 0, -1.7)
    B.add(roof, cloth, M(0, 5.2, z))
    for (const s of [-1, 1]) B.add(new THREE.BoxGeometry(0.04, 0.55, 3.4), cloth, M(s * 0.86, 4.93, z)), B.add(new THREE.BoxGeometry(1.76, 0.55, 0.04), cloth, M(0, 4.93, z + s * 1.7)), B.add(new THREE.BoxGeometry(0.06, 0.06, 3.5), gold, M(s * 0.88, 4.64, z)), B.add(new THREE.BoxGeometry(1.8, 0.06, 0.06), gold, M(0, 4.64, z + s * 1.72))
    B.add(new THREE.BoxGeometry(0.06, 0.06, 3.5), gold, M(0, 5.83, z))
    for (let k = 0; k < 14; k++) B.add(new THREE.BoxGeometry(0.05, 0.1, 0.05), gold, M(k < 7 ? -0.83 : 0.83, 4.55, z - 1.5 + (k % 7) * 0.5))
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.add(new THREE.CylinderGeometry(0.008, 0.008, CEIL - 5.2, 4), iron, M(sx * 0.8, (CEIL + 5.2) / 2, z + sz * 1.6))
    // the watching loft, against the north side: panelled cupboards below, an open gallery above
    const lx = -HX + 1.1, z0 = z - 3.4, z1 = z + 3.0, L = z1 - z0
    B.add(new THREE.BoxGeometry(2.2, 2.6, L), darkWood, M(lx - 0.1, 1.3, (z0 + z1) / 2))
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) B.add(new THREE.BoxGeometry(0.06, 0.95, 0.6), wood, M(lx + 1.02, 0.75 + j * 1.15, z0 + 0.4 + i * (L - 0.8) / 7))
    B.add(new THREE.BoxGeometry(2.5, 0.2, L + 0.2), wood, M(lx, 2.7, (z0 + z1) / 2))
    for (let i = 0; i <= 8; i++) B.add(new THREE.BoxGeometry(0.16, 2.5, 0.16), wood, M(lx + 1.1, 4.0, z0 + (i * L) / 8))
    B.add(new THREE.BoxGeometry(0.1, 0.1, L), wood, M(lx + 1.1, 3.7, (z0 + z1) / 2)), B.add(new THREE.BoxGeometry(0.4, 0.3, L + 0.4), wood, M(lx + 1.0, 5.35, (z0 + z1) / 2))
    for (let i = 0; i < 24; i++) B.add(new THREE.BoxGeometry(0.04, 0.5, 0.04), wood, M(lx + 1.1, 3.2, z0 + 0.13 + (i * (L - 0.26)) / 23))
    for (let i = 0; i < 16; i++) B.add(new THREE.ConeGeometry(0.06, 0.25, 4), wood, M(lx + 1.1, 5.6, z0 + (i * L) / 15))
  }
  // ---- the sixteen candles on their iron prickets: two rows of six down the nave walk, four at the shrine
  const CAN = []
  for (let k = 0; k < 6; k++) for (const s of [-1, 1]) CAN.push({ x: s * 1.3, z: 46 - 6 * k, top: 1.72 })
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) CAN.push({ x: sx * 1.2, z: SHZ + sz * 1.95, top: 1.72 })
  console.assert(CAN.length === 16, 'candles', CAN.length)
  CAN.forEach(c => {
    for (let k = 0; k < 3; k++) { const a = (k / 3) * TAU; B.add(new THREE.BoxGeometry(0.03, 0.03, 0.34), iron, mul(M(c.x + Math.cos(a) * 0.13, 0.09, c.z + Math.sin(a) * 0.13, 0, -a + Math.PI / 2), M(0, 0, 0, 0.45))) }
    B.add(new THREE.CylinderGeometry(0.022, 0.03, 1.2, 8), iron, M(c.x, 0.75, c.z)), B.add(new THREE.SphereGeometry(0.05, 8, 6), iron, M(c.x, 0.5, c.z))
    B.add(new THREE.CylinderGeometry(0.13, 0.06, 0.05, 14), iron, M(c.x, 1.36, c.z)), B.add(new THREE.CylinderGeometry(0.04, 0.042, 0.33, 12), wax, M(c.x, 1.545, c.z))
    B.add(new THREE.CylinderGeometry(0.003, 0.003, 0.02, 3), voidM, M(c.x, 1.715, c.z))
  })
  // the window glass and the leading of the great windows; snow drifted on the sills
  mullions.forEach(g => B.add(g, ashlar)), sills.forEach(g => B.add(g, snowM))
  B.build(scene, { cast: false, receive: false })
  // the saints in their niches, and the chairs down the nave (instanced)
  {
    const st = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.17, 0.95, 4, 8), statue, sts.length), m = new THREE.Matrix4()
    sts.forEach((p, i) => st.setMatrixAt(i, m.makeTranslation(...p))), scene.add(st)
    const cg = [new THREE.BoxGeometry(0.44, 0.04, 0.42).translate(0, 0.45, 0), new THREE.BoxGeometry(0.44, 0.38, 0.03).translate(0, 0.72, 0.2)]
    for (const [x, z] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.19], [0.19, 0.19]]) cg.push(new THREE.BoxGeometry(0.03, 0.45, 0.03).translate(x, 0.225, z))
    for (const x of [-0.19, 0.19]) cg.push(new THREE.BoxGeometry(0.03, 0.9, 0.03).translate(x, 0.45, 0.2))
    const geo = bagGeo(cg), P = []
    for (let r = 0; r < 26; r++) for (const s of [-1, 1]) for (let k = 0; k < 6; k++) P.push([s * (1.85 + k * 0.5), 0, 19.6 + r * 0.95])
    const ch = new THREE.InstancedMesh(geo, wood, P.length)
    P.forEach((p, i) => ch.setMatrixAt(i, m.makeTranslation(...p))), scene.add(ch)
  }
  function bagGeo(gs) { const b = bag(), o = new THREE.Object3D(); gs.forEach(g => b.add(g, wood)); const [mesh] = b.build(o); return mesh.geometry }
  function mul(a, b) { return a.clone().multiply(b) }

  // the wall paintings, on the west faces of the north Norman piers
  {
    const gs = [25, 20, 15].map((zp, k) => { const g = new THREE.PlaneGeometry(1.75, 3.8), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i)) / 4); return g.translate(-HX - 1, 4.0, zp + 1.1 + 0.015) })
    const b = bag(); gs.forEach(g => b.add(g, paintM)), b.build(scene)
  }
  // glass: leaded quarries, the night behind them (moonlit to the south), a little of the sky's violet
  const glassM = new THREE.ShaderMaterial({
    uniforms: { moonDir: LU.moonDir, tint: { value: new THREE.Color(0x2a3456).lerp(haze, 0.1) }, vio: { value: new THREE.Color(accent).multiplyScalar(0.25) } },
    vertexShader: `varying vec3 vWP, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 moonDir, tint, vio; varying vec3 vWP, vN;
      void main(){
        vec2 st = abs(vN.x) > .5 ? vWP.zy : vWP.xy;
        vec2 q = vec2(st.x + st.y, st.x - st.y) / .22, f = abs(fract(q) - .5), w = fwidth(q);
        float lead = smoothstep(.5 - w.x * 1.2 - .02, .5 - .005, max(f.x, f.y)) * (1. - smoothstep(.3, .6, max(w.x, w.y)));
        float m = .35 + 1.4 * pow(max(dot(vN, moonDir), 0.), 1.5);
        vec3 c = tint * m * (.75 + .5 * smoothstep(0., 20., vWP.y)) + vio * smoothstep(8., 20., vWP.y) * .2;
        gl_FragColor = vec4(c * (1. - lead), mix(.3, .9, lead));
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  })
  { const b = bag(); glass.forEach(g => b.add(g, glassM)); b.build(scene).forEach(m => (m.renderOrder = 3)) }
  // the rose: Alan Younger's glass, deep blues, violets, magenta and gold, faint with the snow-light on the north side
  const roseM = new THREE.ShaderMaterial({
    uniforms: { cen: { value: V(-22.8, 13.2, -6) }, vio: { value: accent } },
    vertexShader: `varying vec3 vWP; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 cen, vio; varying vec3 vWP;
      float h(float n){ return fract(sin(n * 91.7) * 4375.5); }
      void main(){
        vec2 d = vec2(vWP.z - cen.z, vWP.y - cen.y); float r = length(d) / 4.2, a = atan(d.y, d.x) / 6.2831853 + .5;
        float ring = r < .22 ? 0. : r < .62 ? 1. : 2., n = ring == 0. ? 1. : ring == 1. ? 12. : 24., s = floor(a * n), fa = fract(a * n);
        vec3 pal[5]; pal[0] = vec3(.08, .12, .45); pal[1] = vio * .8; pal[2] = vec3(.5, .08, .25); pal[3] = vec3(.55, .38, .08); pal[4] = vec3(.1, .3, .4);
        int ci = int(mod(s * 7. + ring * 3. + floor(h(s + ring * 40.) * 3.), 5.));
        vec3 c = pal[0]; for (int i = 0; i < 5; i++) if (i == ci) c = pal[i];
        c *= .5 + .5 * h(floor(vWP.y * 6.) * 13. + floor(vWP.z * 6.));
        float lead = max(smoothstep(.05, .0, min(fa, 1. - fa) * (r * 6.)), max(smoothstep(.025, .0, abs(r - .22)), smoothstep(.025, .0, abs(r - .62))));
        lead = max(lead, smoothstep(.03, 0., abs(fract(r * 9.) - .5) * .11));
        gl_FragColor = vec4(c * (1. - lead) * .16, mix(.6, .97, lead));
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  })
  rose.forEach(g => { const m = new THREE.Mesh(g, roseM); m.renderOrder = 3, scene.add(m) })
  // the tracery ring of the rose
  { const b = bag(); b.add(new THREE.TorusGeometry(4.2 * 0.62, 0.07, 6, 48).rotateY(Math.PI / 2), ashlar, M(-22.8, 13.2, -6)); for (let k = 0; k < 12; k++) b.add(new THREE.BoxGeometry(0.12, 0.12, 4.2 * 0.4), ashlar, mul(M(-22.8, 13.2, -6, k * TAU / 12), M(0, 0, 4.2 * 0.42))); b.build(scene) }

  // ---- outside: snow falling past the west front, beyond the clerestories and the transepts
  const sn = [snow(scene, { n: 4500, box: [-30, 30, 0, 32, W + 2.5, W + 40], size: 0.06, falls: 2, wind: 0.6, color: 0x707a92, alpha: 0.8 })]
  for (const s of [-1, 1]) for (const [x0, x1, y0, z0, z1, n] of [[7.5, 40, 10, 0.5, W, 4000], [7.5, 40, 10, EZ - 2, -12, 2000], [23.5, 45, 0, -12, 0.5, 1200]])
    sn.push(snow(scene, { n, box: s > 0 ? [x0, x1, y0, 34, z0, z1] : [-x1, -x0, y0, 34, z0, z1], size: 0.07, falls: 2, wind: 0.5, color: s > 0 ? 0x7a84a0 : 0x5a6278, alpha: 0.75, seed: 7 + n + (s > 0 ? 1 : 0) }))
  sn.forEach(s => (s.renderOrder = 1))

  // ---- the west door: two oak leaves on iron straps, swinging in
  const leaves = [-1, 1].map(s => {
    const piv = new THREE.Group(); piv.position.set(s * 1.7, 0, W + 0.5), scene.add(piv)
    const b = bag(); b.add(new THREE.BoxGeometry(1.7, 4.55, 0.12), darkWood, M(-s * 0.85, 2.28, 0))
    for (const y of [0.8, 2.2, 3.7]) b.add(new THREE.BoxGeometry(1.4, 0.08, 0.04), iron, M(-s * 0.75, y, -0.07))
    for (let k = 0; k < 6; k++) b.add(new THREE.BoxGeometry(0.02, 4.4, 0.02), wood, M(-s * (0.15 + k * 0.28), 2.28, -0.065))
    b.build(piv); return piv
  })

  // ---- particles: dust motes in the air, snow blown in at the door, candle smoke. All lit in the vertex shader by the
  //      flames and by the moon through the windows, so a mote only shows where light finds it
  const pmat = (defs, o = {}) => new THREE.ShaderMaterial({
    defines: defs, uniforms: { ...LU, phase: U.phase, res: U.res, drift: { value: V() }, size: { value: o.size ?? 0.012 }, tint: { value: new THREE.Color(o.tint ?? 0xffffff) } },
    vertexShader: `${COMMON}
      attribute vec4 sd; uniform float phase, size; uniform vec2 res; uniform vec3 drift, tint; varying vec3 vC; varying float vA;
      void main(){
        vec3 p = position;
        #ifdef MOTE
          p += vec3(sin(6.2832 * (phase * 2. + sd.x)) * .5, sin(6.2832 * (phase * 3. + sd.y)) * .35, cos(6.2832 * (phase * 2. + sd.z)) * .5);
          p.z = mod(p.z + drift.z * (.5 + sd.w) - ${EZ}., ${W - EZ}.) + ${EZ}.; p.x += drift.x * sd.w;
          float a = .8;
        #else
          float a = sd.x;
        #endif
        vec3 c = moonCol * moonVis(p) * 2.;
        for (int i = 0; i < NL; i++) { vec3 d = lP[i] - p; float d2 = dot(d, d); if (d2 < 200.) c += lC[i] * lI[i] * occ(p, lP[i]) / (d2 + .05) * .12; }
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(size * (.6 + sd.w) * res.y / -mv.z, 1., res.y * .02);
        vC = c * tint; vA = a;
        #ifndef MOTE
          vC *= 3.;
        #endif
      }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vC * vA * smoothstep(.5, .1, r), 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })
  const pts = (n, mat, fill) => { const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), s = new Float32Array(n * 4); fill && fill(p, s); g.setAttribute('position', new THREE.BufferAttribute(p, 3)), g.setAttribute('sd', new THREE.BufferAttribute(s, 4)); const o = new THREE.Points(g, mat); o.frustumCulled = false, scene.add(o); return o }
  seed(77)
  const motes = pts(9000, pmat({ MOTE: 1 }, { size: 0.01, tint: 0xfff4e8 }), (p, s) => { for (let i = 0; i < 9000; i++) p.set([rr(-12.5, 12.5), rr(0.2, 19), rr(EZ, W)], i * 3), s.set([rr(), rr(), rr(), rr()], i * 4) })
  const NF = 1500, flakes = pts(NF, pmat({}, { size: 0.045, tint: 0xd8e4ff }))
  const F = { p: flakes.geometry.attributes.position.array, s: flakes.geometry.attributes.sd.array, v: new Float32Array(NF * 3), age: new Float32Array(NF).fill(-1), land: new Uint8Array(NF), next: 0 }
  const NS = 400, smoke = pts(NS, pmat({}, { size: 0.05, tint: 0x6a6460 }))
  const S = { p: smoke.geometry.attributes.position.array, s: smoke.geometry.attributes.sd.array, age: new Float32Array(NS).fill(-1), v: new Float32Array(NS * 3), next: 0 }

  // ---- the flames: one instanced quad each, bent in 3D along its lean and drawn as a teardrop
  const fq = new THREE.InstancedBufferGeometry(); fq.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)), fq.setIndex([0, 1, 2, 0, 2, 3])
  const fBase = new Float32Array(48), fLean = new Float32Array(64)
  CAN.forEach((c, i) => fBase.set([c.x, c.top, c.z], i * 3))
  fq.setAttribute('base', new THREE.InstancedBufferAttribute(fBase, 3)), fq.setAttribute('lean', new THREE.InstancedBufferAttribute(fLean, 4)), (fq.instanceCount = 16)
  const flames = new THREE.Mesh(fq, new THREE.ShaderMaterial({
    vertexShader: `attribute vec3 base; attribute vec4 lean; varying vec2 vQ; varying float vI;
      void main(){
        float v = position.y, hgt = .085 * lean.z;
        vec3 ax = vec3(lean.x, 1., lean.y);
        vec3 p = base + vec3(lean.x * v * v, v, lean.y * v * v) * hgt;
        vec3 tng = normalize(vec3(2. * lean.x * v, 1., 2. * lean.y * v)), vd = normalize(cameraPosition - p), sd = normalize(cross(tng, vd));
        p += sd * position.x * .021 * (1. + .3 * (lean.z - 1.)) * 1.;
        vQ = position.xy; vI = lean.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `varying vec2 vQ; varying float vI;
      void main(){
        float v = vQ.y, w = pow(clamp(sin(3.14159 * pow(v, .62)), 0., 1.), .8) * (1. - .3 * v), d = abs(vQ.x) / max(w, .001);
        if (d > 1.) discard;
        float core = smoothstep(1., .2, d) * smoothstep(.0, .25, v);
        vec3 c = mix(vec3(1., .42, .1), vec3(1., .86, .6), core) * (1.3 + 2.2 * core);
        c = mix(vec3(.12, .2, .9) * .8, c, smoothstep(.05, .3, v));
        gl_FragColor = vec4(c * vI * smoothstep(1., .7, d), 1.);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }))
  flames.frustumCulled = false, (flames.renderOrder = 5), scene.add(flames)

  // the light table: the 16 flames, then the door
  const warm = new THREE.Color(1.0, 0.56, 0.24)
  CAN.forEach((c, i) => (LU.lP.value[i].set(c.x, c.top + 0.06, c.z), LU.lC.value[i].copy(warm)))
  LU.lP.value[16].set(0, 2.4, W - 0.4), LU.lC.value[16].set(0x8fa8d0).lerp(haze, 0.3)

  // ---- the air: a pass after the render, before bloom, over the colour and depth of the scene
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height)
  composer.renderTarget1.depthTexture.type = composer.renderTarget2.depthTexture.type = THREE.UnsignedIntType
  //      the scattering is smooth, so it's done at half resolution and added back over the full-resolution picture
  const airM = new THREE.ShaderMaterial({
    uniforms: { ...LU, tDepth: { value: null }, invProj: { value: new THREE.Matrix4() }, camW: { value: new THREE.Matrix4() }, camP: { value: V() }, time: U.time, drift: { value: V() }, hz: { value: new THREE.Color(0xffffff).lerp(haze, 0.25) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `${COMMON}
      uniform sampler2D tDepth; uniform mat4 invProj, camW; uniform vec3 camP, drift, hz; uniform float time; varying vec2 vUv;
      float dens(vec3 p){
        float n = vn3(p * vec3(.2, .3, .2) + drift) * .65 + vn3(p * .55 + drift * 1.6 + 9.) * .35;
        float d = mix(.25, 1.35, n * n * 1.4) * mix(1., .45, smoothstep(3., 20., p.y));
        bool out_ = p.z > W_ + 2. || abs(p.x) > 23.2 || p.y > 27.;
        return out_ ? d * .35 : d;
      }
      void main(){
        float z = texture2D(tDepth, vUv).x;
        vec4 v = invProj * vec4(vUv * 2. - 1., z * 2. - 1., 1.); v /= v.w;
        vec3 wp = (camW * vec4(v.xyz, 1.)).xyz, rd = wp - camP; float T = length(rd); rd /= T; T = min(T, 110.);
        // the candles: closed-form in-scattering along the ray, density taken where the ray passes nearest the flame
        vec3 S = vec3(0.);
        for (int i = 0; i < NL; i++) {
          if (lI[i] <= 0.) continue;
          vec3 c = lP[i] - camP; float b = dot(c, rd), h = sqrt(max(dot(c, c) - b * b, 0.) + .0009);
          if (h > 12. || b < -12.) continue;
          float A = (atan((T - b) / h) - atan(-b / h)) / h;
          vec3 q = camP + rd * clamp(b, 0., T);
          S += lC[i] * lI[i] * A * exp(-h * .3) * occ(q, lP[i]) * (.5 + .5 * dens(q));
        }
        // the moon: marched through the haze, let in by the windows
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), Tm = min(T, 50.), st = Tm / 48., M = 0.;
        for (int i = 0; i < 48; i++) { vec3 p = camP + rd * (st * (float(i) + j)); M += dens(p) * moonVis(p); }
        M *= st;
        float g = .55, ct = dot(rd, moonDir), ph = (1. - g * g) / (12.566 * pow(1. + g * g - 2. * g * ct, 1.5)) + .03;
        gl_FragColor = vec4(S * hz * .0055 + moonCol * M * ph * .16, 1.);
      }`,
    depthTest: false, depthWrite: false,
  })
  const compM = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, tAir: { value: null }, tDepth: { value: null }, invProj: airM.uniforms.invProj },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `uniform sampler2D tDiffuse, tAir, tDepth; uniform mat4 invProj; varying vec2 vUv;
      void main(){
        vec4 v = invProj * vec4(vUv * 2. - 1., texture2D(tDepth, vUv).x * 2. - 1., 1.); float T = min(length(v.xyz / v.w), 110.);
        gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb * exp(-.004 * T) + texture2D(tAir, vUv).rgb, 1.);
      }`,
    depthTest: false, depthWrite: false,
  })
  const airRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }), airQ = new FullScreenQuad(airM), compQ = new FullScreenQuad(compM)
  const air = Object.assign(new Pass(), {
    uniforms: airM.uniforms,
    setSize: (w, h) => airRT.setSize(Math.ceil(w / 2), Math.ceil(h / 2)),
    render(r, wb, rb) {
      airM.uniforms.tDepth.value = compM.uniforms.tDepth.value = rb.depthTexture
      r.setRenderTarget(airRT), airQ.render(r)
      compM.uniforms.tDiffuse.value = rb.texture, (compM.uniforms.tAir.value = airRT.texture)
      r.setRenderTarget(this.renderToScreen ? null : wb), compQ.render(r)
    },
  })
  { const sz = new THREE.Vector2(); renderer.getDrawingBufferSize(sz), air.setSize(sz.x, sz.y) }
  composer.insertPass(air, 1)

  // ---- the procession
  const cam0 = rig([
    { p: [0, 1.7, 49], l: [0, 3.8, 10], w: 1.2, hold: 0.45 },
    { p: [-0.5, 1.75, 33], l: [-5.5, 3.6, 24], w: 1.0, hold: 0.2 },
    { p: [0.7, 1.8, 29.5], l: [-4.6, 3.3, 15], w: 0.9, hold: 0.3 },
    { p: [0, 7.6, 13.6], l: [0, 20, -4], w: 1.0, hold: 0.1 },
    { p: [0, 11.5, -4.5], l: [0.3, 27, -8], w: 1.0, hold: 0.3 },
    { p: [1.5, 14.6, -27], l: [0, 2, -38], w: 0.7, hold: 0 },
    { p: [4.2, 8, -40.8], l: [-0.5, 3, -34], w: 0.6, hold: 0 },
    { p: [4.4, 3.0, -41.4], l: [-0.6, 3.0, -34.2], w: 1.3, hold: 0.45 },
    { p: [0.5, 18, -32], l: [0, 12, 0], w: 0.8, hold: 0.05 },
    { p: [0, 15.5, -14], l: [0, 13, 50], w: 1.0, hold: 0.1 },
    { p: [0, 13.5, 22], l: [0, 12, 52], w: 1.0, hold: 0.3 },
    { p: [0, 5, 42], l: [0, 3, 10], w: 0.8, hold: 0 },
  ], { mouse: 0.3, follow: 0.05 })
  const cam = (c, p) => cam0(c, location.hash === '#gust' ? 0.02 : p) // DEBUG

  // ---- the gust: click opens the door; its front runs east down the nave, falling off with distance
  let g0 = -1e9, want = false, last = 0
  renderer.domElement.addEventListener('pointerdown', () => { if (!REC && pointer.active) want = true })
  const doorAt = s => (s < 0 ? 0 : s < 1.3 ? smooth(s / 1.3) : s < 6 ? 1 : s < 8.5 ? 1 - smooth((s - 6) / 2.5) : 0)
  const wind = (x, y, z, t, p, o) => {
    o[0] = 0.05 * Math.sin(TAU * p * 3 + z * 0.3), o[1] = 0.02, o[2] = 0.04 * Math.sin(TAU * p * 5 + x)
    const dz = W + 0.4 - z
    if (dz > 0 && g0 > -1e8) {
      const D = doorAt(t - g0 - dz / 7)
      if (D > 0) {
        const sp = 1.4 + 0.22 * dz, Uw = 6.5 * D * Math.exp(-dz / 22) * Math.exp((-x * x) / (2 * sp * sp)) * (0.55 + 0.45 * Math.exp(-y / 2.5)), tb = Math.sin(t * 7.3 + z * 0.9) * Math.sin(t * 4.1 + x * 1.7)
        o[2] -= Uw * (1 + 0.35 * tb), (o[0] += Uw * (x / (dz + 4) + 0.3 * Math.sin(t * 5.7 + z * 0.6 + y))), (o[1] += Uw * 0.15 * Math.sin(t * 6.1 + x * 2 + z * 0.5))
      }
    }
    return o
  }
  const FL = CAN.map((c, i) => ({ lx: 0, lz: 0, vx: 0, vz: 0, g: 1, ph: hash(i * 3.1) }))
  const w3 = [0, 0, 0], drift = V()

  return (t, p) => {
    const dt = clamp(t - last, 0, 1 / 20); last = t
    if (want) (want = false), (g0 = t)
    cam(camera, p)
    const D = doorAt(t - g0)
    leaves[0].rotation.y = -D * 1.3, (leaves[1].rotation.y = D * 1.3)
    LU.lI.value[16] = D * 1.6

    // flames: a damped spring leaning into the wind, guttering when it's strong, a flicker of its own (periodic in the loop)
    CAN.forEach((c, i) => {
      const f = FL[i]; wind(c.x, c.top, c.z, t, p, w3)
      const sp = Math.hypot(w3[0], w3[2]), om = 15, ze = 0.22, tx = clamp(w3[0] * 0.16, -1.4, 1.4), tz = clamp(w3[2] * 0.16, -1.4, 1.4)
      const jit = 0.04 * Math.sin(TAU * (p * 61 + f.ph)) * Math.sin(TAU * (p * 97 + f.ph * 3)) + sp * 0.12 * Math.sin(t * 23 + i)
      f.vx += (om * om * (tx + jit - f.lx) - 2 * ze * om * f.vx) * dt, (f.vz += (om * om * (tz + jit * 0.7 - f.lz) - 2 * ze * om * f.vz) * dt)
      f.lx += f.vx * dt, (f.lz += f.vz * dt)
      const gt = Math.max(0.12, 1 / (1 + (sp / 2.4) ** 3)); f.g += (gt - f.g) * (gt < f.g ? 5 : 0.5) * dt
      const fl = 1 + 0.07 * Math.sin(TAU * (p * 37 + f.ph)) + 0.05 * Math.sin(TAU * (p * 83 + f.ph * 2)) + 0.03 * Math.sin(TAU * (p * 151 + f.ph * 5))
      const I = f.g * fl * (1 - (1 - f.g) * 0.3 * (0.5 + 0.5 * Math.sin(t * 31 + i * 5)))
      fLean.set([f.lx, f.lz, (0.6 + 0.4 * f.g) * (1 + 0.5 * Math.hypot(f.lx, f.lz)) * (0.92 + 0.08 * fl), I], i * 4)
      LU.lI.value[i] = 1.25 * I
      LU.lP.value[i].set(c.x + f.lx * 0.04, c.top + 0.05, c.z + f.lz * 0.04)
      // a guttered flame smokes as it recovers
      if (f.g < 0.6 && hash(t * 13.7 + i) < dt * 30) { const k = S.next++ % NS; S.p.set([c.x, c.top + 0.08, c.z], k * 3), S.v.set([0, 0.25, 0], k * 3), (S.age[k] = 0) }
    })
    fq.attributes.lean.needsUpdate = true
    // snow through the open door, along the floor
    if (D > 0.05) for (let n = Math.floor(D * 500 * dt + hash(t) ); n > 0; n--) { const k = F.next++ % NF; F.p.set([lerp(-1.6, 1.6, hash(t * 7 + n)), hash(t * 3 + n * 1.3) * 3.5 * D, W + 1.2], k * 3), F.v.set([0, 0, -2], k * 3), (F.age[k] = 0), (F.land[k] = 0), F.s.set([1, 0, 0, hash(n + t)], k * 4) }
    for (let k = 0; k < NF; k++) {
      if (F.age[k] < 0) continue
      F.age[k] += dt; const i = k * 3
      if (!F.land[k]) {
        wind(F.p[i], F.p[i + 1], F.p[i + 2], t, p, w3)
        for (let a = 0; a < 3; a++) F.v[i + a] += (w3[a] - F.v[i + a]) * 3 * dt
        F.v[i + 1] -= 0.9 * dt, (F.v[i] += Math.sin(t * 9 + k) * 0.6 * dt)
        for (let a = 0; a < 3; a++) F.p[i + a] += F.v[i + a] * dt
        if (F.p[i + 1] <= 0.01) (F.p[i + 1] = 0.01), (F.land[k] = 1)
      }
      F.s[k * 4] = clamp(F.age[k] / 0.2) * (F.land[k] ? clamp(1 - (F.age[k] - 10) / 15) : 1)
      if (F.age[k] > 25) (F.age[k] = -1), (F.s[k * 4] = 0)
    }
    flakes.geometry.attributes.position.needsUpdate = flakes.geometry.attributes.sd.needsUpdate = true
    for (let k = 0; k < NS; k++) {
      if (S.age[k] < 0) continue
      S.age[k] += dt; const i = k * 3; wind(S.p[i], S.p[i + 1], S.p[i + 2], t, p, w3)
      S.p[i] += (w3[0] * 0.5 + Math.sin(S.age[k] * 3 + k) * 0.05) * dt, (S.p[i + 1] += (0.3 + w3[1]) * dt), (S.p[i + 2] += (w3[2] * 0.5 + Math.cos(S.age[k] * 2.3 + k) * 0.05) * dt)
      S.s[k * 4] = 0.5 * clamp(S.age[k] / 0.3) * clamp(1 - S.age[k] / 5), (S.s[k * 4 + 3] = 0.3 + S.age[k] * 0.4)
      if (S.age[k] > 5) (S.age[k] = -1), (S.s[k * 4] = 0)
    }
    smoke.geometry.attributes.position.needsUpdate = smoke.geometry.attributes.sd.needsUpdate = true
    // the haze drifts with the draught (the gust pushes it east)
    wind(0, 2, 30, t, p, w3); drift.x += w3[0] * dt * 0.05, (drift.z += (w3[2] * 0.05 - 0.0) * dt)
    const ph = TAU * p
    air.uniforms.drift.value.set(drift.x * 0.2 + 0.6 * Math.sin(ph), 0.4 * Math.sin(ph * 2) - 0.0, drift.z * 0.2 + 0.6 * Math.cos(ph))
    motes.material.uniforms.drift.value.set(drift.x, 0, drift.z * 4)
    camera.updateMatrixWorld()
    air.uniforms.invProj.value.copy(camera.projectionMatrixInverse), air.uniforms.camW.value.copy(camera.matrixWorld), air.uniforms.camP.value.copy(camera.position)
  }
}, { loop: LOOP, eye: [0, 1.7, 49], fog: 0, bloom: 0.55, poster: 0.03, parallax: 0 })
