import { go, THREE, C, U, R, TAU, noise, pointer, REC } from '../../lib/stage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// corner, in snow: the same crossing on a winter night. The flakes are a GPU particle sim: each one falls at its own terminal
// velocity (aggregates, after Locatelli & Hobbs: v = .8·D^.16 m/s, rimed ones faster) and relaxes onto the air around it in a
// tenth of a second (τ = v/g). The air is a log-law wind with frozen turbulence carried along in it (a divergence-free ABC flow),
// and every car drags a bow wave, a slipstream and a pair of trailing vortices through it. Flakes land on a heightmap of the
// street (roofs, awnings, the footbridge; nothing gets under them), lie there glinting, and a passing car's wake lifts them again.
// Day 8, eight lights: the eight neon signs are the only lamps; they light the snow in the air and the snow on everything.
// Tyres cut slush tracks through the snow on the road, the plough has banked it at the kerbs, feet have packed the pavements.
// Click a sign to switch it off or on · click the crossing to hurry the lights · hold for a blizzard · move to look around
const LOOP = 30, RW = 5, SWK = 8.5, CURB = 0.15
const f = x => x.toFixed(5), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const mod = (a, n) => ((a % n) + n) % n
// tag every vertex of a geometry with constant attributes (so merged parts can be told apart in a shader)
const tag = (g, attrs = {}) => {
  g = g.index ? g.toNonIndexed() : g
  if (g.attributes.uv) g.deleteAttribute('uv')
  const n = g.attributes.position.count
  for (const [k, v] of Object.entries(attrs)) { const a = new Float32Array(n * v.length); for (let i = 0; i < n; i++) a.set(v, i * v.length); g.setAttribute(k, new THREE.BufferAttribute(a, v.length)) }
  return g
}
const rod = (p0, p1, r, seg = 5) => { const d = p1.clone().sub(p0), l = d.length(); return new THREE.CylinderGeometry(r, r, l, seg).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate(...p0.clone().add(p1).multiplyScalar(0.5).toArray()) }

// ---- the signal cycle: street A (along x) goes, then street B (along z), then the scramble: everyone crosses every way
const A_GO = [0, 8], B_GO = [9.5, 17.5], WALK = [19, 26], FLASH = 28.5
const sigA = c => (c < A_GO[1] ? 2 : c < A_GO[1] + 1 ? 1 : 0), sigB = c => (c >= B_GO[0] && c < B_GO[1] ? 2 : c >= B_GO[1] && c < B_GO[1] + 1 ? 1 : 0)
const walkSig = c => (c >= WALK[0] && c < WALK[1] ? 2 : c >= WALK[1] && c < FLASH ? 1 : 0)

go('corner', ({ scene, camera, renderer }) => {
  camera.far = 900, (camera.fov = 42), camera.updateProjectionMatrix()
  scene.children.filter(o => o.isLight).forEach(l => (l.intensity *= 0.04)), (scene.environmentIntensity = 0.02)
  const ink = new THREE.Color(C.ink), acc = new THREE.Color(C.accent), hz = new THREE.Color(C.haze), bgc = new THREE.Color(C.bg)
  const hue = (c, dh, l = 0.58, s = 1) => { const h = {}; c.getHSL(h); return new THREE.Color().setHSL(mod(h.h + dh, 1), Math.min(1, Math.max(h.s, 0.75) * s), l) }
  const L1 = o => (o.traverse(c => c.layers.enable(1)), o) // things the wet road mirrors
  const m4s = new THREE.Matrix4()

  // the neon, from the day's colours: its accent, its haze, and the accent turned round the wheel
  const NEON = [hue(acc, 0.33), acc.clone(), hue(acc, 0.25, 0.62), hue(hz, 0, 0.72), hue(acc, -0.12), hue(acc, 0.4, 0.6), hue(acc, 0.12, 0.6), hue(acc, 0.3, 0.66), hue(acc, -0.05, 0.6)]
  const NL = 8, LP = Array.from({ length: NL }, () => V()), LC = NEON.slice(0, NL).map(c => c.clone()), LI = new Float32Array(NL)
  const flash = { value: 0 }, dens = { value: 0.6 }, gust = { value: 0 }
  const WU = { ...U, LP: { value: LP }, LC: { value: LC }, flash, dens, bgc: { value: bgc }, refl: { value: null }, rmat: { value: new THREE.Matrix4() }, rres: { value: new THREE.Vector2() }, hmap: { value: null }, gust, wst: { value: 0 }, cdn: { value: 0 } }
  const LIGHTS = 'uniform vec3 LP[8], LC[8]; uniform float flash;\nvec3 neonAt(vec3 p, float k){ vec3 c = vec3(0.); for (int i = 0; i < 8; i++) { vec3 d = LP[i] - p; c += LC[i] / (1. + dot(d, d) * k); } return c; }\n'
  const SKYG = '(haze * .16 + accent * .06 + ink * .05)' // the low cloud's glow, which snow picks up (it's lit by the whole city)
  const hsh = 'float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat hsh3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n'

  // ---- sky: low cloud lit from below by the city
  scene.add(L1(new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({ uniforms: WU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: noise + `uniform vec3 haze, accent, bgc, ink; uniform float phase, flash; varying vec3 vD;
      void main(){ vec3 d = normalize(vD); float up = max(d.y, 0.), a = phase * 6.2831853;
        float cl = snoise(vec3(d.xz / (d.y + .2) * 1.2 + vec2(cos(a), sin(a)) * .3, 1.)) * .5 + .5;
        vec3 c = bgc * 1.25 + (haze * .1 + accent * .045 + ink * .02) * exp(-up * 2.5) * (.6 + .6 * cl);   // snow cloud, low, lit orange-pink from below
        gl_FragColor = vec4(c, 1.); }` }))))

  // ---- the buildings: blocks on three corners (yours is an open plaza), shops on the ground floor, towers into the murk
  const B = [], boxes = []
  const box = (x0, x1, z0, z1, h, y0 = 0) => { const id = B.length; B.push({ x0, x1, z0, z1, h }); boxes.push(tag(new THREE.BoxGeometry(x1 - x0, h - y0, z1 - z0).translate((x0 + x1) / 2, (h + y0) / 2, (z0 + z1) / 2), { bid: [id] })); return id }
  const blockAt = (sx, sz, corner) => { // buildings fronting both streets, the corner one first
    const cw = corner.w, ch = corner.h, x0 = sx * SWK, z0 = sz * SWK, mn = (a, b) => [Math.min(a, b), Math.max(a, b)]
    box(...mn(x0, x0 + sx * cw), ...mn(z0, z0 + sz * cw), ch)
    if (corner.tier) box(...mn(x0 + sx * 2, x0 + sx * (cw - 1)), ...mn(z0 + sz * 2, z0 + sz * (cw - 1)), ch + corner.tier, ch)
    for (const along of ['x', 'z']) {
      let s = cw
      while (s < 75) {
        const w = R(5.5, 11), h = R(9, 34) * (R() < 0.15 ? 1.8 : 1), d = R(10, 16)
        if (along === 'x') box(...mn(x0 + sx * s, x0 + sx * (s + w)), ...mn(z0, z0 + sz * d), h)
        else box(...mn(x0, x0 + sx * d), ...mn(z0 + sz * s, z0 + sz * (s + w)), h)
        if (R() < 0.35) along === 'x' ? box(...mn(x0 + sx * (s + 1), x0 + sx * (s + w - 1)), ...mn(z0 + sz * 3, z0 + sz * d), h + R(4, 14), h) : box(...mn(x0 + sx * 3, x0 + sx * d), ...mn(z0 + sz * (s + 1), z0 + sz * (s + w - 1)), h + R(4, 14), h)
        s += w + (R() < 0.1 ? 1.5 : 0) // now and then an alley
      }
    }
  }
  blockAt(1, -1, { w: 12, h: 17, tier: 0 }) // the corner: yours to look at
  blockAt(1, 1, { w: 10, h: 30, tier: 9 })
  blockAt(-1, -1, { w: 11, h: 19, tier: 0 })
  const TOPS = [] // aircraft warning lights on the tall ones
  for (let i = 0; i < 90; i++) { // towers behind, in every direction but straight back at you
    const a = R(-2.2, 1.1) - Math.PI / 4, r = R(55, 190), cx = Math.cos(a) * r + 10, cz = Math.sin(a) * r - 10, w = R(10, 26), h = R(50, 150)
    box(cx - w / 2, cx + w / 2, cz - w / 2, cz + w / 2, h)
    if (h > 70) TOPS.push(V(cx - w / 2, h + 0.4, cz - w / 2), V(cx + w / 2, h + 0.4, cz + w / 2)); if (h > 110) TOPS.push(V(cx, h * 0.66, cz - w / 2 - 0.2))
  }
  for (let i = 0; i < 14; i++) { const x = -24 - i * 9 - R(4), z = R(12, 30); box(x - 4, x + 4, z, z + R(8, 14), R(12, 40)) } // low row far down the plaza side

  const SHOP = `float shopKey(float u, float ax, float sg){ return floor(u / 3.2) + ax * 101. + sg * 37.; }
    float shopType(float sc){ float r = hsh(vec2(sc, 6.)); return hsh(vec2(sc, 2.)) < .17 ? 0. : r < .24 ? 2. : r < .5 ? 3. : r < .6 ? 4. : 1.; }   // 0 shuttered, 1 shop, 2 konbini, 3 noodles, 4 arcade
    vec3 shopTint(float sc, float ty){ vec3 t = mix(ink * vec3(1., .78, .55), mix(haze, accent, hsh(vec2(sc, 4.))), hsh(vec2(sc, 3.)));
      return ty > 1.5 && ty < 2.5 ? mix(vec3(.85, .95, 1.), haze, .25) * 1.4 : ty > 2.5 && ty < 3.5 ? ink * vec3(1., .72, .45) * 1.1 : ty > 3.5 ? mix(accent, vec3(1., .3, .6), .5) * 1.2 : t; }
    vec3 spillF(float d, float u, float ax, float sg){                       // a shop's light on the wet pavement in front of it
      if (d < 0. || abs(u) < ${f(SWK - 0.2)}) return vec3(0.);
      float sc = shopKey(u, ax, sg), ty = shopType(sc), su = fract(u / 3.2) * 3.2, sp = .25 + d * .35;
      if (ty < .5) return vec3(0.);
      float along = smoothstep(.12 - sp, .12 + sp, su) * smoothstep(3.08 + sp, 3.08 - sp, su);
      return shopTint(sc, ty) * along * exp(-d * .75) * (ty > 1.5 && ty < 2.5 ? 1.6 : 1.); }
    vec3 spill(vec2 p){ vec3 c = spillF(${f(SWK)} - p.x, p.y, 1., -1.) + spillF(${f(SWK)} + p.x, p.y, 1., 1.) + spillF(${f(SWK)} - p.y, p.x, 0., -1.) + spillF(${f(SWK)} + p.y, p.x, 0., 1.);
      for (int i = 0; i < 2; i++) { float z = i == 0 ? -11.2 : -12.3; c += vec3(.75, .9, 1.) * exp(-(p.y - z) * (p.y - z) * 2.5) * exp(-max(${f(SWK)} - p.x, 0.) * 1.4) * step(0., p.x) * .8; }  // the vending machines
      return c; }`
  // a lit room behind a pane: cast the eye ray into a box (S wide/tall, D deep) from where it crosses the glass
  const ROOM = `vec3 room(vec2 l, vec2 S, float D, vec3 r, float sd, vec3 tint, float shop){
      float tx = r.x > 0. ? (S.x - l.x) / r.x : -l.x / min(r.x, -1e-4);
      float ty = r.y > 0. ? (S.y - l.y) / r.y : -l.y / min(r.y, -1e-4);
      float tz = D / max(r.z, 1e-4), t = min(min(tx, ty), tz);
      vec3 h = vec3(l + r.xy * t, r.z * t), c;
      if (t == tz) {                                                                   // back wall: shelves of goods, or a picture
        if (shop > 1.5 && shop < 2.5) { float door = step(.05, fract(h.x / .72)) * step(.25, h.y) * step(h.y, 2.3), shelf = step(.12, fract((h.y - .25) / .35));     // konbini: a wall of fridges
          float it = floor(h.x / .14), row = floor((h.y - .25) / .35);
          c = mix(tint * .25, tint * (.7 + .3 * shelf) + vec3(hsh(vec2(it, row + sd)), hsh(vec2(row, it)), hsh(vec2(it + 3., row))) * .35 * shelf * step(.3, hsh(vec2(it, row) + sd)), door); }
        else if (shop > 2.5 && shop < 3.5) { vec2 mq = vec2(fract(h.x / .55), h.y - 1.95); float board = step(.08, mq.x) * step(mq.x, .92) * step(abs(mq.y), .28);   // noodles: menu boards over the kitchen
          float txt = step(.45, hsh(floor(vec2(h.x * 9., h.y * 11.)) + sd)) * step(.3, fract(h.x * 9.)) * step(.35, fract(h.y * 11.));
          c = tint * .14 * (1. + step(h.y, 1.3) * step(.5, fract(h.x * 2.))) + board * mix(vec3(.9, .85, .7), tint, .4) * (.35 - .3 * txt); }
        else if (shop > 3.5) { vec2 g = vec2(fract(h.x / .7), fract((h.y - .3) / .9)), id = floor(vec2(h.x / .7, (h.y - .3) / .9));          // arcade: rows of cabinets, screens going
          float scr = step(.15, g.x) * step(g.x, .85) * step(.35, g.y) * step(g.y, .85) * step(h.y, 2.1) * step(.3, h.y);
          vec3 sc = .5 + .5 * cos(6.2831853 * (hsh(id + sd) + vec3(0., .33, .67)) + phase * 6.2831853 * 6.);
          c = tint * .1 + scr * sc * (.6 + .4 * step(.5, fract(phase * 60. + hsh(id)))); }
        else if (shop > .5) { float row = floor((h.y - .5) / .42), it = floor(h.x / .22), on = step(.5, h.y) * step(h.y, 2.7) * step(.2, fract((h.y - .5) / .42));
          c = tint * .22 + mix(tint, vec3(hsh(vec2(it, row + sd)), hsh(vec2(row, it + sd)), hsh(vec2(it + sd, 3.))), .55) * on * .6 * step(.25, hsh(vec2(it, row) + sd)); }
        else { vec2 pc = (h.xy - S * vec2(.5, .58)) / (S * vec2(.2, .14)); float pic = step(abs(pc.x), 1.) * step(abs(pc.y), 1.) * step(.5, hsh(vec2(sd, 4.)));
          c = tint * .3 + pic * mix(tint, vec3(hsh(vec2(sd, 5.)), hsh(vec2(sd, 6.)), hsh(vec2(sd, 7.))), .7) * .35; }
      } else if (t == ty) {
        vec2 lq = vec2(h.x - S.x * .5, h.z - D * .5);
        c = r.y > 0. ? (shop > .5 ? tint * (.12 + 2. * step(fract(h.x / 1.1), .07) * step(.3, h.z)) : tint * (.22 + 1.6 * exp(-dot(lq, lq) * 1.6)))   // ceiling: strip lights, or a lamp
                     : tint * .07 * (1. + step(.5, fract(h.x * 1.7) + fract(h.z * 1.7) - .5));                                     // floor
      } else c = tint * .18 * (shop > .5 ? 1. + .9 * step(.25, fract((h.y - .5) / .42)) * step(.5, hsh(vec2(floor(h.z / .3), floor(h.y / .42)) + sd)) : 1.);
      float ds = .7 + hsh(vec2(sd, 8.)) * (D - 1.2), ts = ds / max(r.z, 1e-4);                     // someone in there, against the light
      if (ts < t && hsh(vec2(sd, 9.)) > (shop > .5 ? .15 : .4)) { vec2 q = l + r.xy * ts; float xs = .3 + hsh(vec2(sd, 10.)) * (S.x - .6);
        float body = step(abs(q.x - xs), .21 - .06 * smoothstep(1., 1.45, q.y)) * step(q.y, 1.45) * step(shop > .5 ? .0 : -1., q.y), head = step(length(vec2(q.x - xs, q.y - 1.6)), .12);
        if (body + head > 0.) { c = tint * .012; t = ts; } }
      if (shop > .5) { float tc = .95 / max(r.z, 1e-4); vec2 q = l + r.xy * tc;                    // the counter, its top catching the light
        if (tc < t && q.y < 1.02 && q.x > (shop > 2.5 && shop < 3.5 ? .1 : S.x * .45) && q.x < S.x - .1) { c = tint * (.03 + .5 * smoothstep(.93, 1.02, q.y)); t = tc; }
        if (shop > 2.5 && shop < 3.5) { float ts2 = .6 / max(r.z, 1e-4); vec2 q2 = l + r.xy * ts2;   // stools
          if (ts2 < t && q2.y < .72 && fract(q2.x / .6) > .4 && fract(q2.x / .6) < .6 && (q2.y > .6 || abs(fract(q2.x / .6) - .5) < .03)) c = tint * .02; } }
      return c / (1. + t * .12); }`
  const bldM = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05, envMapIntensity: 0.9 })
  bldM.onBeforeCompile = s => {
    Object.assign(s.uniforms, WU)
    s.vertexShader = 'attribute float bid; varying float vBid; varying vec3 vWP, vWN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBid = bid; vWP = position; vWN = normal;')
    s.fragmentShader = noise + hsh + LIGHTS + 'uniform vec3 ink, haze, accent; uniform float phase; varying float vBid; varying vec3 vWP, vWN;\nvec3 bEm = vec3(0.); float bRough = .6, bSn = 0.;\n' + SHOP + '\n' + ROOM + '\n' + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 n = normalize(vWN); float b = vBid, roof = step(.5, n.y), ax = step(.5, abs(n.x)), u = ax > .5 ? vWP.z : vWP.x, v = vWP.y;
        vec3 rd = normalize(vWP - cameraPosition), r = vec3(ax > .5 ? rd.z : rd.x, rd.y, -dot(rd, n));
        float fh = 3. + hsh(vec2(b, 1.)) * .7, cw = 1.2 + hsh(vec2(b, 2.)) * 1.1;
        vec2 cell = vec2(floor(u / cw), floor((v - 4.6) / fh)), fc = vec2(fract(u / cw), fract((v - 4.6) / fh));
        float above = step(4.6, v) * (1. - roof);
        float win = step(.14, fc.x) * step(fc.x, .86) * step(.2, fc.y) * step(fc.y, .88) * above;
        float frame = (1. - win) * step(.1, fc.x) * step(fc.x, .9) * step(.15, fc.y) * step(fc.y, .93) * above;
        float lit = step(.5 - .15 * hsh(vec2(b, 5.)), hsh(cell + b * 7.13)), r3 = hsh(cell * 2.3 + b), sd = hsh(cell + b * 3.1) * 50.;
        vec3 wc = mix(mix(ink * vec3(1., .8, .58), haze, hsh(cell * 1.7 + b)), accent, step(.84, r3));
        vec3 con = mix(vec3(.045, .045, .055), ink * .08, hsh(vec2(b, 3.))) * (.7 + .3 * hsh(floor(vec2(u * .5, v * 2.)) + b));
        con *= 1. - .5 * step(.5, fract(v / fh - 4.6 / fh + .04)) * step(fract(v / fh - 4.6 / fh), .06) * above;   // floor slabs
        diffuseColor.rgb = mix(con, vec3(.008), win) * (1. - frame * .6);
        float sill = step(.11, fc.y) * step(fc.y, .2) * step(.08, fc.x) * step(fc.x, .92) * above * step(.25, hsh(cell + b * 1.7 + 21.));          // snow on the sills
        float slab = step(fract(v / fh - 4.6 / fh), .03) * above;                                                          // and on the floor slabs' lips
        float sn = max(roof * (.85 + .15 * snoise(vec3(vWP.xz * .4, b))), max(sill * (.6 + .4 * fract(fc.x * 3.1 + hsh(cell))), slab * .5));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .44, .48), sn); bSn = sn;
        bRough = win > .5 ? .05 : mix(mix(.45, .7, hsh(vec2(b, 4.))), .9, sn);
        if (win > .5) {
          vec3 rm = room(fc * vec2(cw, fh), vec2(cw, fh), 3.4, r, sd, wc, 0.);
          float curtain = step(.6, hsh(cell + 11.)) * (step(fc.x, .14 + .28 * hsh(cell + 12.)) + step(.86 - .28 * hsh(cell + 13.), fc.x));
          float blind = step(.75, hsh(cell + 9.)) * smoothstep(.42, .5, fract(fc.y * 16.)) * step(.2 + .5 * hsh(cell + 14.), fc.y);
          float tv = step(.95, r3) * (.6 + .4 * sin(phase * 6.2831853 * 40. + r3 * 50.));
          bEm = lit * (rm * (1. - blind * .85) * (1. - curtain) + wc * curtain * .1) * (.28 + .45 * hsh(cell + 3.)) + accent * tv * win * .3;
        }
        float shop = step(.4, v) * step(v, 4.2) * (1. - roof);
        if (shop > .5) {
          float sg = sign(n.x + n.z), sw = 3.2, su = fract(u / sw) * sw, sc = shopKey(u, ax, sg), ty = shopType(sc);
          vec3 sh = shopTint(sc, ty);
          float glass = step(.12, su) * step(su, sw - .12) * step(v, 3.3), fascia = step(3.42, v) * step(v, 4.12) * step(.06, su) * step(su, sw - .06);
          if (ty < .5) {                                                                                     // a rolled-down shutter, posters, a lit notice
            diffuseColor.rgb = vec3(.05, .05, .056) * (.55 + .45 * step(.5, fract(v * 7.))); bRough = .35;
            vec2 pq = vec2(su - .75 - hsh(vec2(sc, 11.)) * 1.5, v - 1.7); float post = step(abs(pq.x), .32) * step(abs(pq.y), .45);
            vec3 pc = mix(sh, vec3(hsh(vec2(sc, 12.)), hsh(vec2(sc, 13.)), hsh(vec2(sc, 14.))), .6);
            diffuseColor.rgb = mix(diffuseColor.rgb, pc * .2, post);
            bEm = sh * .03 * step(3.6, v) + post * pc * (.05 + .05 * step(.5, fract(pq.y * 5. + .2))) + ink * .5 * step(abs(su - 2.75), .12) * step(abs(v - 1.15), .05);
          } else {
            diffuseColor.rgb = mix(vec3(.02), vec3(.004), glass); bRough = glass > .5 ? .04 : .5;
            bEm = room(vec2(su, v - .4), vec2(sw, 2.9), ty > 1.5 && ty < 2.5 ? 6. : 4.6, r, sc, sh, ty) * glass * (ty > 1.5 && ty < 2.5 ? 1.25 : .85);
            if (fascia > .5) { float txt = step(.42, hsh(floor(vec2(su * 7., v * 9.)) + sc)) * step(.25, fract(su * 7.)) * step(.3, fract(v * 9.)) * step(abs(v - 3.77), .22);   // the name over the door
              bEm = sh * (.05 + .55 * txt); }
            vec2 oq = vec2(su - (sw - .62), v - 2.55); float ob = step(abs(oq.x), .3) * step(abs(oq.y), .11), orim = ob * (1. - step(abs(oq.x), .255) * step(abs(oq.y), .068));
            float ol = step(.5, hsh(vec2(sc, 16.))) * step(.1, fract(phase * 90. + hsh(vec2(sc, 15.)))) * (step(.2, fract(phase * 7. + hsh(vec2(sc, 17.)))) * .7 + .3);   // OPEN, buzzing
            bEm += orim * mix(vec3(1., .25, .4), accent, step(.5, hsh(vec2(sc, 18.)))) * ol * 1.6 + ob * (1. - orim) * step(.5, fract(oq.x * 9.)) * step(abs(oq.y), .03) * ol * .5;
            if (ty > 3.5) {                                                                                  // the arcade: chasing bulbs round the front
              float top = step(abs(v - 3.38), .09), side = step(min(su, sw - su), .1) * step(.4, v) * step(v, 3.3);
              float k = top > .5 ? su / .2 : (v + (su > sw * .5 ? 7. : 0.)) / .2, lb = length(vec2(fract(k) - .5, top > .5 ? (v - 3.38) / .2 : (min(su, sw - su) - .05) / .2));
              bEm += (top + side) * smoothstep(.36, .15, lb) * ink * vec3(1., .8, .55) * (.25 + 2.2 * step(.6, fract(floor(k) / 4. - phase * 60.))); }
          }
        }
        bEm *= 1. - roof; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = bRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += bEm + diffuseColor.rgb * ' + SKYG + ' * bSn;')
  }
  const bld = L1(new THREE.Mesh(mergeGeometries(boxes), bldM)); scene.add(bld)

  // ---- the street: snow on it, tyres cutting slush tracks (which mirror the signs, smeared), berms at the kerbs, packed pavements
  const reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType })
  WU.refl.value = reflRT.texture
  const HX0 = -46, HZ0 = -52, HS = 96, HN = 384 // the heightmap: what a falling flake meets, over 96 m square
  const WET = noise + hsh + LIGHTS + `uniform sampler2D refl, hmap; uniform mat4 rmat; uniform float phase, dens; uniform vec3 ink, haze, accent, bgc; varying vec3 vGW;
    float hAt(vec2 p){ return texture2D(hmap, (p - vec2(${f(HX0)}, ${f(HZ0)})) / ${f(HS)}).r; }
    float rut(float d, float x, float k){ float w = .19 + .05 * snoise(vec3(x * .21, k, 7.)); return smoothstep(w, w * .35, abs(d - .1 * snoise(vec3(x * .06, k, 5.)))); }
    float prints(vec2 p, float s){                                                               // footprints: little packed ovals, every which way
      vec2 g = p / vec2(.36, .3), c = floor(g), q = fract(g) - .5; float a = hsh(c) * 6.2831853;
      q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; return step(hsh(c + 5.), s) * smoothstep(.3, .2, length(q * vec2(1., 2.1))); }`
  const wetMat = (kind) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.4 })
    m.customProgramCacheKey = () => 'ground' + kind
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, WU)
      s.vertexShader = 'varying vec3 vGW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGW = position;')
      s.fragmentShader = WET + SHOP + '\nvec3 nW = vec3(0., 1., 0.), wSpill = vec3(0.); float wRough = .4, wMir = .3, wPud = 0., wSnow = 0.;\n' + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 p = vGW.xz; float ax = abs(p.x), az = abs(p.y);
          float drift = snoise(vec3(p * .35, 1.)) * .6 + snoise(vec3(p * 1.7, 2.)) * .25 + snoise(vec3(p * 6., 3.)) * .1;   // the snow's own surface: drifts, scallops
          float snow, slush, packd; vec3 c;
          ${kind === 0 ? `
          float lane = (step(ax, .08) * step(9., az) + step(az, .08) * step(9., ax)) * step(.45, fract((ax + az) * .25));
          float stop = step(abs(az - 9.3), .2) * step(ax, ${f(RW)}) * step(.0, sign(p.x) * sign(p.y) * -1.) + step(abs(ax - 9.3), .2) * step(az, ${f(RW)}) * step(.0, sign(p.x) * sign(p.y));
          float zeb = (step(abs(ax - 6.9), 1.3) * step(az, ${f(RW - 0.3)}) * step(.5, fract(p.y * .9)) + step(abs(az - 6.9), 1.3) * step(ax, ${f(RW - 0.3)}) * step(.5, fract(p.x * .9)));
          float paint = clamp(lane + stop + zeb, 0., 1.) * (.55 + .45 * snoise(vec3(p * 1.3, 4.)));
          vec3 asph = mix(vec3(.02, .021, .025) * (.8 + .4 * snoise(vec3(p * 3., 3.))), ink * .45, paint);
          float onA = step(az, ${f(RW)}), onB = step(ax, ${f(RW)}), box = onA * onB;
          float tr = 0.;                                                                          // two ruts per lane, where the wheels run
          for (int i = 0; i < 4; i++) { float o = (i < 2 ? 2.5 : -2.5) + (i == 0 || i == 2 ? .84 : -.84);
            tr = max(tr, rut(p.y - o, p.x, float(i)) * onA); tr = max(tr, rut(p.x - o, p.y, float(i) + 4.) * onB); }
          float churn = box * smoothstep(-.2, .4, snoise(vec3(p * .5, 9.)) + .35);               // the box: everyone's tracks at once
          float xing = (step(abs(ax - 6.9), 1.4) * onA + step(abs(az - 6.9), 1.4) * onB) * (1. - box);
          float dk = ${f(RW)} - min(ax, az), berm = smoothstep(.95, .15, dk) * (1. - xing) * (1. - box * step(.9, max(ax, az) - min(ax, az)));   // ploughed up against the kerb
          slush = clamp(max(tr, churn) * (1. - berm) + step(length(p - vec2(0., -18.)), 1.4) + step(length(p - vec2(17., 0.)), 1.4) + step(length(p - vec2(-3.2, 2.8)), 1.4), 0., 1.);   // the drains steam it clear
          packd = clamp(xing * (.55 + .45 * prints(p, .8)) + (onA + onB) * .35, 0., 1.) * (1. - slush);
          snow = 1.;
          c = asph;
          float hb = berm * (.6 + .4 * drift);
          nW = normalize(vec3(-sign(p.x) * step(az, ax) * hb * .6 * (1. - onB), 1., -sign(p.y) * step(ax, az) * hb * .6 * (1. - onA)));
          wRough = mix(.38, .65, paint); ` : `
          vec2 t = fract(p / .6); float grout = step(t.x, .04) + step(t.y, .04);
          c = mix(vec3(.045, .045, .05) * (.8 + .4 * hsh(floor(p / .6))), vec3(.015), clamp(grout, 0., 1.));
          float e = min(ax, az) - ${f(RW)}, plaza = step(${f(SWK)}, -p.x) * step(${f(SWK)}, p.y);
          float sheltered = step(${f(CURB + 0.6)}, hAt(p));                                                       // under an awning, a bridge: dry
          float tread = smoothstep(.05, .45, e) * smoothstep(${f(SWK - RW - 0.15)}, ${f(SWK - RW - 0.7)}, e) * (1. - plaza);
          tread = max(tread, plaza * smoothstep(1.1, .3, abs(p.x + p.y * .3 + 14. + 2. * snoise(vec3(p * .05, 3.)))));   // one path across the plaza
          packd = clamp(tread * (.55 + .3 * snoise(vec3(p * .8, 6.)) + .4 * prints(p, .7)), 0., 1.);
          slush = tread * smoothstep(.25, .7, snoise(vec3(p * .3, 8.))) * .6;
          snow = 1. - sheltered; packd *= snow; slush *= snow;
          nW = vec3(0., 1., 0.);
          wRough = .5; `}
          float deep = snow * (1. - slush) * (1. - packd * .7);
          vec3 sc = mix(vec3(.36, .38, .43), vec3(.46, .48, .52), .5 + .5 * drift);                                 // a touch blue in the shadows
          vec3 pk = vec3(.15, .155, .17) * (.8 + .4 * drift);
          c = mix(c, pk, packd * snow); c = mix(c, sc, deep); c = mix(c, c * .55 + vec3(.012, .013, .016), slush);
          vec3 gn = vec3(snoise(vec3(p * 2.5, 11.)), 0., snoise(vec3(p * 2.5, 12.))) * .12 * deep + vec3(snoise(vec3(p * 9., 1.)), 0., snoise(vec3(p * 9., 2.))) * .03 * slush;
          nW = normalize(nW + gn);
          diffuseColor.rgb = c; wRough = mix(mix(wRough, .07, slush), .85, deep); wPud = slush; wSnow = deep; wSpill = spill(p);
          wMir = slush * 1.05 + packd * .12; }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = wRough;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * nW);')
        .replace('#include <opaque_fragment>', `{ vec3 Vv = normalize(cameraPosition - vGW); float fres = .04 + .96 * pow(max(1. - max(dot(nW, Vv), 0.), 0.), 5.);
          vec4 rc = rmat * vec4(vGW.x, 0., vGW.z, 1.); vec2 ruv = rc.xy / rc.w + nW.xz * .02;
          vec3 rf = vec3(0.); float wsum = 0., sp = (1. - wPud) * .03 + .006;                                       // slush smears the mirror downward: neon streaks
          for (int k = 0; k < 9; k++) { float o = float(k) - 2.; float w = exp(-o * o * .08); rf += texture2D(refl, ruv + vec2(0., o * sp)).rgb * w; wsum += w; }
          rf /= wsum;
          vec2 gc = floor(vGW.xz * 70.); float gl = step(.9965, hsh(gc + floor(dot(Vv.xz, vec2(9., 7.)) * 4.))) * wSnow;   // ice crystals catching a sign, then not, as you move
          outgoingLight += diffuseColor.rgb * ${SKYG} * (wSnow + .4 * (1. - wPud)) * step(.5, wSnow + wPud + .01) + rf * mix(.45, 1., fres) * wMir * 1.5 + wSpill * (.14 + .25 * wPud + .3 * wSnow) + gl * (neonAt(vGW, .05) * 3. + ink * .15); }
        #include <opaque_fragment>`)
    }
    return m
  }
  const road = new THREE.Mesh(new THREE.PlaneGeometry(400, 400, 1, 1).rotateX(-Math.PI / 2), wetMat(0)); scene.add(road)
  const walks = []
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    walks.push(new THREE.BoxGeometry(SWK - RW, CURB, SWK - RW).translate(sx * (RW + SWK) / 2, CURB / 2, sz * (RW + SWK) / 2)) // the corner squares
    walks.push(new THREE.BoxGeometry(150, CURB, SWK - RW).translate(sx * (SWK + 75), CURB / 2, sz * (RW + SWK) / 2))
    walks.push(new THREE.BoxGeometry(SWK - RW, CURB, 150).translate(sx * (RW + SWK) / 2, CURB / 2, sz * (SWK + 75)))
  }
  walks.push(new THREE.BoxGeometry(150, CURB, 150).translate(-SWK - 75, CURB / 2, SWK + 75)) // your plaza
  scene.add(new THREE.Mesh(mergeGeometries(walks.map(g => tag(g))), wetMat(1)))

  // ---- the nine signs: tubes bent into glyphs on dark backings; each one a light
  const STROKES = [[[0, 0], [1, 0]], [[0, .5], [1, .5]], [[0, 1], [1, 1]], [[0, 0], [0, 1]], [[.5, 0], [.5, 1]], [[1, 0], [1, 1]], [[0, 1], [1, 0]], [[.5, .5], [1, 0]], [[0, .5], [.5, 1], [1, .5]], [[.2, .8], [.8, .8], [.8, .2]], [[.5, 1], [.5, .5], [0, 0]], [[0, .25], [1, .25]]]
  const glyph = (ox, oy, s, out) => { const n = 2 + Math.floor(R(3)), used = new Set(); for (let k = 0; k < n; k++) { let i = Math.floor(R(STROKES.length)); if (used.has(i)) continue; used.add(i); const st = STROKES[i]; for (let j = 0; j < st.length - 1; j++) out.push([V(ox + st[j][0] * s, oy + st[j][1] * s, 0), V(ox + st[j + 1][0] * s, oy + st[j + 1][1] * s, 0)]) } }
  const SIGNS = [ // where (world), facing (normal), width, height, layout, double-sided blade
    { p: V(7.75, 9.5, -7.75), n: V(-1, 0, 1), w: 2.2, h: 9, lay: 'v' },        // the corner, top to bottom
    { p: V(14.5, 5.3, -8.35), n: V(0, 0, 1), w: 6.5, h: 1.5, lay: 'h' },      // over a shop on street A
    { p: V(21, 10, -8.5), n: V(-1, 0, 0), w: 1.6, h: 7.5, lay: 'v', blade: V(0, 0, 1) },
    { p: V(8.35, 5.4, -14.5), n: V(-1, 0, 0), w: 5.5, h: 1.4, lay: 'h' },     // over a shop on street B
    { p: V(8.5, 12.5, -21), n: V(0, 0, 1), w: 1.8, h: 10, lay: 'v', blade: V(-1, 0, 0) },
    { p: V(15.6, 3.25, -6.95), n: V(0, 0, 1), w: 1.5, h: 1.5, lay: 'o' },     // the ramen stall
    { p: V(-15.5, 5.2, -8.35), n: V(0, 0, 1), w: 5.5, h: 1.3, lay: 'a' },     // to your left, an arrow
    { p: V(13, 20.4, -13), n: V(-1, 0, 1), w: 11, h: 3.6, lay: 'h', roof: 1 }, // on the roof of the corner
  ]
  const darkM = new THREE.MeshStandardMaterial({ color: 0x0a0a0d, roughness: 0.5, metalness: 0.6 })
  const snowy = (m, key) => { m.customProgramCacheKey = () => key
    m.onBeforeCompile = s => {
      s.vertexShader = 'varying vec3 vSN, vSP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSN = normalize(mat3(modelMatrix) * objectNormal); vSP = (modelMatrix * vec4(position, 1.)).xyz;')
      s.fragmentShader = noise + 'varying vec3 vSN, vSP;\n' + s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat sn = smoothstep(.5, .85, vSN.y) * smoothstep(-.45, .1, snoise(vSP * 1.4) * .7 + snoise(vSP * 5.) * .3); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.44, .46, .5), sn);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .85, sn);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0., sn);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ' + SKYG + ' * sn;')
      s.fragmentShader = 'uniform vec3 haze, accent, ink;\n' + s.fragmentShader; Object.assign(s.uniforms, { haze: U.haze, accent: U.accent, ink: U.ink }) } }
  snowy(darkM, 'snow-dark')
  const hits = [], signs = SIGNS.map((S, k) => {
    const g = new THREE.Group(), segs = [], col = NEON[k], r = S.roof ? 0.07 : 0.035
    const nrm = S.n.clone().normalize(), right = S.blade ? S.blade.clone() : V(0, 1, 0).cross(nrm).normalize().negate()
    // layout in the sign's own plane: x across, y up
    const W = S.w, H = S.h
    if (S.lay === 'v') { const s = W * 0.62, n = Math.floor((H - 0.4) / (s * 1.25)); for (let i = 0; i < n; i++) glyph(-s / 2, H / 2 - 0.3 - (i + 1) * s * 1.25 + s * 0.2, s, segs) }
    else if (S.lay === 'h') { const s = H * 0.6, n = Math.floor((W - 0.4) / (s * 1.3)); for (let i = 0; i < n; i++) glyph(-W / 2 + 0.3 + i * s * 1.3, -s / 2, s, segs) }
    else if (S.lay === 'o') { const N = 28; for (let i = 0; i < N; i++) { const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU; segs.push([V(Math.cos(a0) * W * 0.45, Math.sin(a0) * W * 0.45, 0), V(Math.cos(a1) * W * 0.45, Math.sin(a1) * W * 0.45, 0)]) }
      const bw = [[-0.4, 0], [-0.3, -0.25], [0.3, -0.25], [0.4, 0], [-0.4, 0]]; for (let i = 0; i < 4; i++) segs.push([V(bw[i][0] * W * 0.8, bw[i][1] * W * 0.8, 0), V(bw[i + 1][0] * W * 0.8, bw[i + 1][1] * W * 0.8, 0)])
      for (const x of [-0.12, 0.04, 0.2]) segs.push([V(x * W, 0.05 * W, 0), V((x + 0.05) * W, 0.32 * W, 0)]) }
    else if (S.lay === 'a') { const pts = [[-W / 2 + 0.3, -0.25], [W / 2 - 1.1, -0.25], [W / 2 - 1.1, -0.5], [W / 2 - 0.25, 0], [W / 2 - 1.1, 0.5], [W / 2 - 1.1, 0.25], [-W / 2 + 0.3, 0.25], [-W / 2 + 0.3, -0.25]]; for (let i = 0; i < pts.length - 1; i++) segs.push([V(pts[i][0], pts[i][1] * H, 0), V(pts[i + 1][0], pts[i + 1][1] * H, 0)]); const s = 0.6; for (let i = 0; i < 3; i++) glyph(-W / 2 + 0.6 + i * 0.85, -s / 2, s, segs) }
    // a border tube round the glyphs (not the round one)
    if (S.lay !== 'o' && S.lay !== 'a') { const bx = W / 2 - 0.1, by = H / 2 - 0.1; const c = [[-bx, -by], [bx, -by], [bx, by], [-bx, by], [-bx, -by]]; for (let i = 0; i < 4; i++) segs.push([V(c[i][0], c[i][1], 0), V(c[i + 1][0], c[i + 1][1], 0)]) }
    const sides = S.blade ? [1, -1] : [1]
    const tubes = []
    for (const sd of sides) for (const [a, b] of segs) tubes.push(rod(V(a.x, a.y, 0.13 * sd), V(b.x, b.y, 0.13 * sd), r, 6))
    const neonM = new THREE.MeshBasicMaterial({ color: col.clone() })
    const tm = new THREE.Mesh(mergeGeometries(tubes), neonM)
    const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, S.blade ? 0.16 : 0.12), darkM)
    if (S.roof) { const fr = []; for (const x of [-W / 2 + 0.5, 0, W / 2 - 0.5]) fr.push(rod(V(x, -H / 2, -0.2), V(x, -H / 2 - 2.6, -0.8), 0.06)); fr.push(rod(V(-W / 2, -H / 2 - 0.1, -0.1), V(W / 2, -H / 2 - 0.1, -0.1), 0.05)); g.add(new THREE.Mesh(mergeGeometries(fr), darkM)) }
    g.add(back, tm)
    // the frame of the sign in the world: its local z along the face normal (blades: along the street, their face across it)
    const zA = S.blade ? V(0, 1, 0).cross(S.blade).normalize() : nrm, xA = V(0, 1, 0).cross(zA).normalize().negate()
    g.matrix.makeBasis(xA, V(0, 1, 0), zA).setPosition(S.blade ? S.p.clone().addScaledVector(S.blade, W / 2 + 0.25) : S.p), g.matrixAutoUpdate = false
    if (S.blade) { const br = []; for (const y of [H / 2 - 0.4, -H / 2 + 0.4]) br.push(rod(V(W / 2, y, 0), V(W / 2 + 0.3, y, 0), 0.04)); g.add(new THREE.Mesh(mergeGeometries(br), darkM)) }
    scene.add(L1(g))
    const low = !S.blade && S.lay !== 'v' && S.p.y < 7
    const out = S.blade ? S.p.clone().addScaledVector(S.blade, W / 2 + 0.25) : S.p.clone().addScaledVector(nrm, low ? 2.2 : 0.9).add(V(0, low ? 1.1 : 0, 0)), light = new THREE.PointLight(col, 0, 60, 2)
    light.position.copy(out), scene.add(light)
    // haze round it: a soft glow, facing you
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { c: { value: col.clone() }, sz: { value: Math.max(W, H) * 2.4 + 3 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'uniform float sz; varying vec2 vU; void main(){ vU = position.xy; vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.); mv.xy += position.xy * sz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 c; varying vec2 vU; void main(){ float r = length(vU) * 2.; gl_FragColor = vec4(c * (exp(-r * r * 5.) * .1 + exp(-r * r * 30.) * .12) * smoothstep(1., .7, r), 1.); }' }))
    halo.position.copy(S.p.clone().addScaledVector(S.blade ? S.blade : nrm, S.blade ? W / 2 + 0.25 : 0.3)), (halo.frustumCulled = false), scene.add(L1(halo))
    const hit = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, H + 0.6, 1.2), new THREE.MeshBasicMaterial({ visible: false })); hit.matrix.copy(g.matrix), (hit.matrixAutoUpdate = false), (hit.userData.k = k), scene.add(hit), hits.push(hit)
    LP[k].copy(out)
    return { neonM, light, halo, col, on: 1, lvl: 1, flick: S.lay === 'a' ? 1 : k === 2 ? 0.5 : 0, area: W * H, lowF: low ? 0.55 : 1 }
  })
  // the stage's lights also light what the puddles show
  const lvl = (k, t) => { // each sign's brightness: a buzz, and the broken ones stutter (on the loop's clock)
    const S = signs[k], a = (t / LOOP) * TAU
    let v = 0.94 + 0.06 * Math.sin(a * 37 + k * 3)
    if (S.flick) { const c = Math.floor((t / LOOP) * 240) % 240, h = Math.sin(c * 12.9898 + k * 78.233) * 43758.5453 % 1; if (Math.abs(h) < 0.12 * S.flick || (c > 170 + k && c < 180 + k)) v *= 0.15 }
    return v
  }

  // ---- awnings, the ramen stall, vending machines, AC units, fire escape, cables, signals: the clutter of a corner
  const clut = [], cl = (g, c) => clut.push(tag(g, { color: c.toArray ? c.toArray() : c }))
  const cl0 = g => scene.add(L1(new THREE.Mesh(g, darkM)))
  const metal = [0.03, 0.03, 0.035]
  const AWN = [{ x: 14.5, z: -8.5, n: V(0, 0, 1), w: 7, c: hue(acc, 0.33, 0.25) }, { x: 25, z: -8.5, n: V(0, 0, 1), w: 6, c: hue(hz, 0, 0.3) }, { x: 8.5, z: -14.5, n: V(-1, 0, 0), w: 6, c: hue(acc, 0, 0.22) }, { x: 8.5, z: -26, n: V(-1, 0, 0), w: 7, c: hue(acc, 0.2, 0.25) }, { x: -15.5, z: -8.5, n: V(0, 0, 1), w: 6, c: hue(acc, -0.1, 0.22) }, { x: 8.5, z: 19, n: V(-1, 0, 0), w: 6, c: hue(acc, 0.4, 0.22) }]
  const drips = [] // front edges of awnings, where the water runs off
  for (const a of AWN) {
    const t = V(0, 1, 0).cross(a.n).normalize(), base = V(a.x, 4.15, a.z), front = base.clone().addScaledVector(a.n, 1.6).add(V(0, -0.55, 0))
    const g = new THREE.BufferGeometry(), A0 = base.clone().addScaledVector(t, -a.w / 2), A1 = base.clone().addScaledVector(t, a.w / 2), F0 = front.clone().addScaledVector(t, -a.w / 2), F1 = front.clone().addScaledVector(t, a.w / 2)
    const pos = [A0, F0, F1, A0, F1, A1, F0, F0.clone().add(V(0, -0.3, 0)), F1.clone().add(V(0, -0.3, 0)), F0, F1.clone().add(V(0, -0.3, 0)), F1].flatMap(v => v.toArray())
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), g.computeVertexNormals(), cl(g, a.c)
    drips.push([F0.clone().add(V(0, -0.3, 0)), F1.clone().add(V(0, -0.3, 0))])
  }
  // icicles where the meltwater ran off the awnings and froze
  for (const [a, b] of drips) { const n = Math.floor(a.distanceTo(b) / 0.11); for (let k = 0; k < n; k++) { const L = R() < 0.25 ? R(0.18, 0.55) : R(0.03, 0.16), r = 0.012 + L * 0.05
    cl(new THREE.ConeGeometry(r, L, 5).rotateX(Math.PI).translate(...a.clone().lerp(b, (k + R(0.2, 0.8)) / n).add(V(0, -L / 2, 0)).toArray()), [0.22, 0.25, 0.3]) } }
  // ramen stall against the wall on street A: counter, roof, curtains, stools, a pot
  { const x = 15.6, z = -7.6, wood = [0.06, 0.035, 0.025]
    cl(new THREE.BoxGeometry(3, 1.05, 1.2).translate(x, 0.67, z), wood), cl(new THREE.BoxGeometry(3.3, 0.06, 1.5).translate(x, 1.22, z + 0.1), [0.08, 0.05, 0.03])
    cl(new THREE.BoxGeometry(3.4, 0.12, 2).rotateX(-0.18).translate(x, 2.55, z + 0.3), [0.05, 0.02, 0.02])
    for (const sx of [-1.5, 1.5]) cl(new THREE.BoxGeometry(0.08, 2.3, 0.08).translate(x + sx, 1.3, z + 0.55), wood)
    for (let i = 0; i < 6; i++) cl(new THREE.PlaneGeometry(0.48, 0.65).translate(x - 1.25 + i * 0.5, 2.05, z + 1.22), hue(hz, 0.5, 0.35).toArray())
    for (let i = 0; i < 3; i++) cl(new THREE.CylinderGeometry(0.2, 0.2, 0.7, 10).translate(x - 0.9 + i * 0.9, 0.5, z + 1.25), metal)
    cl(new THREE.CylinderGeometry(0.28, 0.25, 0.35, 12).translate(x + 0.8, 1.42, z - 0.2), [0.08, 0.08, 0.09]) }
  // vending machines: glowing fronts are emissive, not lamps
  const vend = []
  for (const z of [-11.2, -12.3]) { cl(new THREE.BoxGeometry(0.9, 1.9, 1.05).translate(SWK + 0.5, CURB + 0.95, z), [0.05, 0.05, 0.06]); vend.push(new THREE.PlaneGeometry(0.95, 1.2).rotateY(-Math.PI / 2).translate(SWK - 0.02, CURB + 1.15, z)) }
  // AC units on the walls you can see, and their drips
  for (let i = 0; i < 140; i++) {
    const side = Math.floor(R(4)), y = 5.5 + Math.floor(R(7)) * 3.2 + 0.4
    const g = new THREE.BoxGeometry(0.85, 0.6, 0.45)
    if (side === 0) { const x = R(9.5, 50); g.translate(x, y, -SWK + 0.22) } else if (side === 1) { const z = R(-50, -9.5); g.rotateY(Math.PI / 2).translate(SWK - 0.22, y, z) } else if (side === 2) { const z = R(9.5, 40); g.rotateY(Math.PI / 2).translate(SWK - 0.22, y, z) } else { const x = R(-40, -9.5); g.translate(x, y, -SWK + 0.22) }
    cl(g, [0.09, 0.09, 0.1])
  }
  // fire escape up the corner building's street-B side: landings, rails, stairs
  for (let fl = 0; fl < 6; fl++) {
    const y = 4.6 + fl * 3.2, z0 = -30, z1 = -25, x = SWK - 0.6
    cl(new THREE.BoxGeometry(1.2, 0.06, z1 - z0).translate(x, y, (z0 + z1) / 2), metal)
    cl(new THREE.BoxGeometry(0.04, 0.04, z1 - z0).translate(x - 0.58, y + 1, (z0 + z1) / 2), metal)
    for (let k = 0; k <= 8; k++) cl(new THREE.BoxGeometry(0.03, 1, 0.03).translate(x - 0.58, y + 0.5, z0 + (k * (z1 - z0)) / 8), metal)
    if (fl < 5) cl(rod(V(x - 0.1, y, fl % 2 ? z0 + 0.4 : z1 - 0.4), V(x - 0.1, y + 3.2, fl % 2 ? z1 - 2.5 : z0 + 2.5), 0.25, 4).scale(1, 1, 1), metal)
  }
  // cables slung across both streets
  const cab = []
  for (let i = 0; i < 26; i++) {
    const acrossA = i % 2 === 0, s = R(9.5, 45), y0 = R(5.5, 14), y1 = y0 + R(-2, 2)
    const p0 = acrossA ? V(s, y0, -SWK) : V(SWK, y0, -s), p1 = acrossA ? V(s + R(-4, 4), y1, SWK) : V(-SWK, y1, -s + R(-4, 4)), sag = R(0.6, 1.8), pts = []
    for (let k = 0; k <= 12; k++) { const u = k / 12; pts.push(p0.clone().lerp(p1, u).add(V(0, -sag * 4 * u * (1 - u), 0))) }
    cab.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.02, 3))
  }
  cab.forEach(g => cl(g, [0.01, 0.01, 0.012]))
  // signal poles on the four corners, arms out over the lanes
  const heads = []
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1]]) { // (none on your corner: it would stand in the way)
    const px = sx * (RW + 0.5), pz = sz * (RW + 0.5)
    cl(new THREE.CylinderGeometry(0.09, 0.11, 6, 8).translate(px, 3, pz), metal)
    // a head for street A traffic facing the cars arriving at this corner, one for street B
    cl(rod(V(px, 5.6, pz), V(px, 5.6, pz - sz * 3.2), 0.06), metal), cl(rod(V(px, 5.3, pz), V(px - sx * 3.2, 5.3, pz), 0.06), metal)
    heads.push({ p: V(px, 5.3, pz - sz * 3), face: V(sx, 0, 0), st: 'A' }, { p: V(px - sx * 3, 5.0, pz), face: V(0, 0, sz), st: 'B' }) // over street A, facing its traffic (along x); over B, facing along z
    heads.push({ p: V(px + sx * 0.05, 2.6, pz - sz * 0.25), face: V(0, 0, -sz), st: 'W' }, { p: V(px - sx * 0.25, 2.6, pz + sz * 0.05), face: V(-sx, 0, 0), st: 'W' })
  }
  const lampsA = [], lampsB = [], lampsW = []
  for (const h of heads) {
    const yaw = Math.atan2(h.face.x, h.face.z), q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw)
    if (h.st === 'W') { cl(new THREE.BoxGeometry(0.72, 0.62, 0.16).applyQuaternion(q).translate(...h.p.toArray()), metal); lampsW.push(new THREE.PlaneGeometry(0.66, 0.56).translate(0, 0, 0.085).applyQuaternion(q).translate(...h.p.toArray())) }
    else { cl(new THREE.BoxGeometry(0.4, 1.15, 0.3).applyQuaternion(q).translate(...h.p.toArray()), metal); for (let k = 0; k < 3; k++) (h.st === 'A' ? lampsA : lampsB).push({ k, g: new THREE.CircleGeometry(0.13, 14).translate(0, 0.36 - k * 0.36, 0.16).applyQuaternion(q).translate(...h.p.toArray()) }) }
  }
  // ---- the depth of the walls you see: balconies with LED edges, pipes, ducts; a footbridge over street A, a railway over street B
  const leds = [] // emissive strips (not lamps): each vertex knows how far along its strip it is, for chasers
  const ledRod = (p0, p1, r, col, mode = 0) => {
    const d = p1.clone().sub(p0), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, 4, Math.max(1, Math.ceil(l / 0.2)), true)
    const n = g.attributes.position.count, lk = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) lk.set([g.attributes.position.getY(i) + l / 2, mode], i * 2)
    g.setAttribute('lk', new THREE.BufferAttribute(lk, 2))
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate(...p0.clone().add(p1).multiplyScalar(0.5).toArray())
    leds.push(tag(g, { col3: col.toArray() }))
  }
  const faceTop = (F, c) => { let h = 0; for (const b of B) { if (F[0] === 'z' ? (Math.abs(b.z0 - F[1]) < 1e-3 || Math.abs(b.z1 - F[1]) < 1e-3) && c > b.x0 && c < b.x1 : (Math.abs(b.x0 - F[1]) < 1e-3 || Math.abs(b.x1 - F[1]) < 1e-3) && c > b.z0 && c < b.z1) h = Math.max(h, b.h) } return h }
  const FACES = [['z', -SWK, 9.5, 60, V(0, 0, 1)], ['x', SWK, -60, -9.5, V(-1, 0, 0)], ['x', SWK, 9.5, 45, V(-1, 0, 0)], ['z', -SWK, -60, -9.5, V(0, 0, 1)]] // the walls you can see
  const at = (F, c, y, out) => (F[0] === 'z' ? V(c, y, F[1] + F[4].z * out) : V(F[1] + F[4].x * out, y, c))
  const boxOn = (F, c, y, out, w, h, d) => (F[0] === 'z' ? new THREE.BoxGeometry(w, h, d) : new THREE.BoxGeometry(d, h, w)).translate(...at(F, c, y, out).toArray())
  const dim = (c, k) => c.clone().multiplyScalar(k)
  for (const F of FACES) for (let c = F[2] + 1.5; c < F[3] - 3; c += R(2.6, 4.2)) {
    const w = R(2.2, 3), top = Math.min(faceTop(F, c + 0.2), faceTop(F, c + w - 0.2))
    if (top < 10 || R() < 0.4) continue
    const col = NEON[Math.floor(R(9))], strip = R() < 0.6, mode = R() < 0.3 ? 1 : 0
    for (let y = 7.8 + Math.floor(R(2)) * 3.3; y < top - 1.6; y += 3.3) {
      if (R() < 0.22) continue
      cl(boxOn(F, c + w / 2, y, 0.5, w, 0.12, 1), [0.04, 0.04, 0.045])
      cl(boxOn(F, c + w / 2, y + 1.02, 0.97, w, 0.05, 0.05), metal)
      for (let k = 0; k <= 7; k++) cl(boxOn(F, c + (k / 7) * w, y + 0.5, 0.97, 0.025, 1, 0.025), metal)
      for (const e of [0, w]) cl(boxOn(F, c + e, y + 1.02, 0.5, 0.05, 0.05, 1), metal)
      if (R() < 0.3) cl(boxOn(F, c + R(0.4, w - 0.4), y + 0.35, 0.6, 0.4, 0.55, 0.4), [0.05, 0.08, 0.05]) // a plant, a crate
      if (strip) ledRod(at(F, c, y - 0.07, 1), at(F, c + w, y - 0.07, 1), 0.022, dim(col, 1.1), mode)
    }
  }
  for (let i = 0; i < 26; i++) { const F = FACES[i % 4], c = R(F[2] + 1, F[3] - 1), top = faceTop(F, c); if (top > 6) cl(rod(at(F, c, 0.1, 0.16), at(F, c, top, 0.16), R(0.05, 0.11), 6), [0.035, 0.035, 0.04]) } // drainpipes
  for (let i = 0; i < 14; i++) { // ducts along the walls, on brackets
    const F = FACES[i % 4], c = R(F[2] + 2, F[3] - 10), l = R(4, 10), y = R(4.8, 12)
    if (faceTop(F, c) < y + 1 || faceTop(F, c + l) < y + 1) continue
    cl(boxOn(F, c + l / 2, y, 0.45, l, 0.45, 0.5), [0.06, 0.06, 0.065])
    for (let k = 0; k <= l; k += 1.5) cl(boxOn(F, c + k, y - 0.3, 0.3, 0.05, 0.08, 0.6), metal)
  }
  // the footbridge across street A
  const BX = 20.5, BY = 6.4
  cl(new THREE.BoxGeometry(2.6, 0.35, 2 * SWK).translate(BX, BY - 0.18, 0), [0.045, 0.045, 0.05])
  for (const sx of [-1, 1]) { cl(new THREE.BoxGeometry(0.05, 1.1, 2 * SWK).translate(BX + sx * 1.27, BY + 0.55, 0), [0.012, 0.014, 0.018]); for (let z = -SWK; z <= SWK; z += 1.4) cl(new THREE.BoxGeometry(0.06, 1.15, 0.06).translate(BX + sx * 1.27, BY + 0.57, z), metal)
    ledRod(V(BX + sx * 1.3, BY - 0.37, -SWK), V(BX + sx * 1.3, BY - 0.37, SWK), 0.03, dim(NEON[sx > 0 ? 1 : 3], 1.2), 1), ledRod(V(BX + sx * 1.27, BY + 1.13, -SWK), V(BX + sx * 1.27, BY + 1.13, SWK), 0.02, dim(ink, 0.5)) }
  // the railway, high over street B, in and out of the buildings
  // the sky line: an elevated track square to your view, high behind the corner, threading the towers
  const VY = 23.5, VA = -0.729, VCt = V(18, 0, -19.4), VM = new THREE.Matrix4().makeRotationY(VA).setPosition(VCt), vp = (x, y, z) => V(x, y, z).applyMatrix4(VM), vg = g => g.applyMatrix4(VM)
  cl(vg(new THREE.BoxGeometry(240, 1.1, 5.6).translate(0, VY - 0.55, 0)), [0.035, 0.035, 0.04])
  for (const sz of [-1, 1]) { cl(vg(new THREE.BoxGeometry(240, 0.75, 0.16).translate(0, VY + 0.37, sz * 2.72)), [0.04, 0.04, 0.045]); for (const o of [-0.72, 0.72]) cl(vg(new THREE.BoxGeometry(240, 0.1, 0.08).translate(0, VY + 0.05, sz * 1.3 + o)), metal)
    ledRod(vp(-120, VY - 1.13, sz * 2.8), vp(120, VY - 1.13, sz * 2.8), 0.05, dim(NEON[sz > 0 ? 6 : 0], 1.3), 1) }
  for (const x of [-52, -24, 26, 54]) cl(vg(new THREE.BoxGeometry(1.6, VY - 1.1, 1.8).translate(x, (VY - 1.1) / 2, 0)), [0.04, 0.04, 0.045]), cl(vg(new THREE.BoxGeometry(1.4, 1.6, 7).translate(x, VY - 1.9, 0)), [0.04, 0.04, 0.045])
  for (let x = -96; x <= 96; x += 12) cl(rod(vp(x, VY, 2.6), vp(x, VY + 4.2, 2.6), 0.06), metal), cl(rod(vp(x, VY + 4, 2.6), vp(x, VY + 4, -1.6), 0.04), metal)
  // LED strips: under the awnings, over the shopfronts, round the corner building's roof
  for (const a of AWN) { const t = V(0, 1, 0).cross(a.n).normalize(), f = V(a.x, 4.15 - 0.85, a.z).addScaledVector(a.n, 1.6); ledRod(f.clone().addScaledVector(t, -a.w / 2), f.clone().addScaledVector(t, a.w / 2), 0.03, dim(hue(a.c, 0, 0.6), 1.3), R() < 0.4 ? 1 : 0) }
  { const h = 17.05, x0 = SWK, x1 = SWK + 12, z0 = -SWK - 12, z1 = -SWK; ledRod(V(x0, h, z1), V(x1, h, z1), 0.04, dim(NEON[2], 1)), ledRod(V(x0, h, z0), V(x0, h, z1), 0.04, dim(NEON[2], 1)) }
  // strings of paper lanterns slung across both streets (glowing, not lamps)
  const lanP = [], lanC = []
  for (let i = 0; i < 9; i++) {
    const acrossA = i < 4, s0 = acrossA ? 10.5 + i * 4.2 : 10.5 + (i - 4) * 3.6, y0 = R(5.2, 6.6), sag = R(0.5, 1)
    const p0 = acrossA ? V(s0, y0, -SWK) : V(SWK, y0, -s0), p1 = acrossA ? V(s0 + R(-2, 2), y0, SWK) : V(-SWK, y0, -s0 + R(-2, 2)), pts = []
    for (let k = 0; k <= 12; k++) { const u = k / 12; pts.push(p0.clone().lerp(p1, u).add(V(0, -sag * 4 * u * (1 - u), 0))) }
    cl(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 3), [0.01, 0.01, 0.01])
    const n = Math.floor(p0.distanceTo(p1) / 0.85), c0 = NEON[[0, 2, 5, 7][i % 4]]
    for (let k = 1; k < n; k++) { const u = k / n; lanP.push(p0.clone().lerp(p1, u).add(V(0, -sag * 4 * u * (1 - u) - 0.2, 0))), lanC.push(k % 3 ? c0 : hue(c0, 0.1, 0.62)) }
  }
  const lanterns = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial(), lanP.length)
  lanP.forEach((pp, i) => { lanterns.setMatrixAt(i, m4s.compose(pp, new THREE.Quaternion(), V(0.13, 0.17, 0.13))), lanterns.setColorAt(i, dim(lanC[i], 0.8)) })
  scene.add(L1(lanterns))
  const clM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide, envMapIntensity: 0.7 })
  snowy(clM, 'snow-clutter')
  scene.add(L1(new THREE.Mesh(mergeGeometries(clut), clM)))
  const glowM = new THREE.ShaderMaterial({ uniforms: WU,
    vertexShader: 'attribute vec3 col3; attribute vec2 lk; varying vec3 vC; varying vec2 vK; void main(){ vC = col3; vK = lk; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform float phase; varying vec3 vC; varying vec2 vK; void main(){ float k = vK.y > .5 ? .2 + .8 * step(.55, fract(vK.x * .9 - phase * 24.)) : 1.; gl_FragColor = vec4(vC * k, 1.); }' })
  scene.add(L1(new THREE.Mesh(mergeGeometries(leds), glowM)))
  // small glyph boards stacked up the walls and stuck out on brackets: shop names in no language, flat light, not lamps
  const SEG = 'const vec2 SA[10] = vec2[10](vec2(0.,0.), vec2(0.,.5), vec2(0.,1.), vec2(0.,0.), vec2(.5,0.), vec2(1.,0.), vec2(0.,1.), vec2(.5,.5), vec2(0.,.5), vec2(.2,.8));\nconst vec2 SB[10] = vec2[10](vec2(1.,0.), vec2(1.,.5), vec2(1.,1.), vec2(0.,1.), vec2(.5,1.), vec2(1.,1.), vec2(1.,0.), vec2(1.,0.), vec2(.5,1.), vec2(.8,.2));\nfloat segD(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h); }\n'
  const NGB = 120, gbI = new Float32Array(NGB * 4), gbC = new Float32Array(NGB * 3)
  const boards = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: WU, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 ib; attribute vec3 ic; varying vec2 vU; varying vec4 vB; varying vec3 vC; void main(){ vU = uv; vB = ib; vC = ic; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: hsh + SEG + `uniform float phase; varying vec2 vU; varying vec4 vB; varying vec3 vC;
      void main(){ vec2 g = vU * vB.yz, c = floor(g), q = (fract(g) - .5) * 1.4 + .5; float s = vB.x + c.x * 7.13 + c.y * 3.7, d = 9.;
        for (int k = 0; k < 10; k++) if (hsh(vec2(s, float(k))) > .6) d = min(d, segD(q, SA[k], SB[k]));
        float gly = smoothstep(.11, .05, d) + .3 * exp(-d * d * 30.);
        vec2 e = min(vU, 1. - vU) * vB.yz; float edge = smoothstep(.07, .03, min(e.x, e.y));
        float bl = vB.w > .5 ? step(.2, fract(phase * 24. + vB.x)) : 1.;
        gl_FragColor = vec4(vC * ((gly * 1.1 + edge * .7) * bl + .015), 1.); }` }), NGB)
  for (let i = 0; i < NGB; i++) {
    const lo = i >= NGB - 40, F = FACES[i % 4], c = R(F[2] + 0.5, F[3] - 2), vert = lo || R() < 0.6, blade = lo || R() < 0.35
    const w = lo ? R(0.4, 0.55) : vert ? R(0.55, 0.85) : R(1.6, 3.4), h = lo ? R(0.75, 1.2) : vert ? R(1.8, 4.5) : R(0.5, 0.7), y = lo ? R(2.9, 3.4) : R(4.6 + h / 2, Math.max(5 + h, Math.min(faceTop(F, c) - h / 2 - 0.3, 15)))
    if (faceTop(F, c) < y + h / 2) { boards.setMatrixAt(i, m4s.makeScale(0, 0, 0)); continue }
    const nrm = F[4], tan = V(0, 1, 0).cross(nrm).normalize(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), blade ? tan : nrm)
    boards.setMatrixAt(i, m4s.compose(at(F, c, y, blade ? w / 2 + (lo ? 0.1 : 0.2) : 0.06), q, V(w, h, 1)))
    const col = NEON[Math.floor(R(9))]; gbC.set(dim(col, R(0.7, 1.2)).toArray(), i * 3), gbI.set([R(100), vert ? 1 : Math.round(w / h * 0.8), vert ? Math.round(h / w * 0.85) : 1, R() < 0.12 ? 1 : 0], i * 4)
  }
  boards.geometry.setAttribute('ib', new THREE.InstancedBufferAttribute(gbI, 4)), boards.geometry.setAttribute('ic', new THREE.InstancedBufferAttribute(gbC, 3)), (boards.frustumCulled = false), scene.add(L1(boards))
  // the big screen on the left-hand block: two koi circling, glyph rain, scanlines
  const screenM = new THREE.ShaderMaterial({ uniforms: WU,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: hsh + `uniform float phase; uniform vec3 haze, accent, ink; varying vec2 vU;
      float koi(vec2 p, float ph, float dir){ float d = 9.; for (int i = 0; i < 10; i++) { float s = float(i) / 9., a = ph - s * .95 * dir; vec2 c = vec2(cos(a), sin(a)) * vec2(.27, .3) + vec2(.5, .6); d = min(d, length(p - c) - (.05 * sin(3.14159 * (s * .8 + .15)) + .008)); }
        float a = ph - 1.05 * dir; vec2 tl = vec2(cos(a), sin(a)) * vec2(.27, .3) + vec2(.5, .6); return min(d, length((p - tl) * vec2(1., 1.)) - .03); }
      vec3 frame(vec2 p, float a){
        vec3 c = mix(accent * .05, haze * .08, p.y);
        c += haze * .12 * smoothstep(.02, 0., abs(fract(length(p - vec2(.5, .6)) * 6. - a * 4.) - .5) - .45) * smoothstep(.5, .1, length(p - vec2(.5, .6)));
        float k1 = koi(p, a * 2., 1.), k2 = koi(p, -a * 2. + 3.14159, -1.);
        c += mix(accent, ink, .3) * (smoothstep(.006, -.006, k1) * 1.3 + exp(-max(k1, 0.) * 30.) * .3);
        c += mix(haze, vec3(1., .4, .5), .4) * (smoothstep(.006, -.006, k2) * 1.3 + exp(-max(k2, 0.) * 30.) * .3);
        float col = floor(p.x * 18.), cy = p.y * 30. + a * 3. * (2. + floor(hsh(vec2(col, 1.)) * 3.));
        c += accent * .5 * step(.55, hsh(vec2(col, floor(cy)))) * step(.2, fract(cy)) * step(p.y, .22) * step(.04, fract(p.x * 18.));
        c += ink * .7 * step(.9, p.y) * step(p.y, .95) * step(.3, fract(p.x * 9.)) * step(.1, p.x) * step(p.x, .9);
        return c; }
      void main(){ float a = phase * 6.2831853, gl = step(.93, hsh(vec2(floor(phase * 96.), floor(vU.y * 24.)))); vec2 p = vU + vec2(gl * .03, 0.);
        vec3 c = vec3(frame(p + vec2(.004, 0.), a).r, frame(p, a).g, frame(p - vec2(.004, 0.), a).b);
        c *= .75 + .25 * sin(vU.y * 900.); float e = min(min(vU.x, 1. - vU.x), min(vU.y, 1. - vU.y)); c += haze * .5 * smoothstep(.012, .004, e);
        gl_FragColor = vec4(c, 1.); }` })
  const bb = new THREE.Mesh(new THREE.PlaneGeometry(11, 15), screenM); bb.position.set(-21, 17, -SWK + 0.25), scene.add(L1(bb))
  cl0(new THREE.BoxGeometry(11.6, 15.6, 0.4).translate(-21, 17, -SWK + 0.02)); for (const x of [-25, -17]) cl0(new THREE.BoxGeometry(0.3, 10, 0.3).translate(x, 5, -SWK + 0.2))
  // aircraft warning lights on the towers, and the railway's masts: slow red blinks
  const blP = new Float32Array(TOPS.length * 3); TOPS.forEach((v, i) => blP.set(v.toArray(), i * 3))
  const blinkers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(blP, 3)), new THREE.ShaderMaterial({ uniforms: WU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float phase; uniform vec2 res; varying float vB; void main(){ vec4 mv = viewMatrix * vec4(position, 1.); float o = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453); vB = step(fract(phase * 12. + o * .3), .14); gl_PointSize = max(3., 900. / -mv.z) * res.y / 900. * (.6 + vB); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vB; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .12, .18) * (exp(-r * r * 6.) * (.15 + 2.5 * vB)), 1.); }' }))
  blinkers.frustumCulled = false, scene.add(L1(blinkers))
  // vending fronts: a grid of lit cans
  scene.add(L1(new THREE.Mesh(mergeGeometries(vend.map(g => tag(g))), new THREE.ShaderMaterial({ uniforms: WU, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: hsh + 'uniform vec3 ink, haze, accent; varying vec2 vU; void main(){ vec2 g = vU * vec2(5., 4.); vec2 c = floor(g), q = fract(g); float can = step(.2, q.x) * step(q.x, .8) * step(.15, q.y) * step(q.y, .9); vec3 col = mix(ink, mix(haze, accent, hsh(c)), .6) * (.08 + .5 * can * hsh(c + 3.)); gl_FragColor = vec4(col * .6, 1.); }' }))))
  // signal lamps: three materials per head group, switched by the cycle
  const lampMat = () => new THREE.MeshBasicMaterial({ color: 0x000000 })
  const SIGC = [new THREE.Color(1, 0.12, 0.28), new THREE.Color(1, 0.55, 0.1), acc.clone().lerp(ink, 0.2)]
  const mkLamps = (arr, n) => { const ms = Array.from({ length: n }, lampMat); arr.forEach(l => {}); for (let k = 0; k < n; k++) { const g = arr.filter(l => l.k === k).map(l => l.g); scene.add(L1(new THREE.Mesh(mergeGeometries(g), ms[k]))) } return ms }
  const mA = mkLamps(lampsA, 3), mB = mkLamps(lampsB, 3)
  scene.add(L1(new THREE.Mesh(mergeGeometries(lampsW), new THREE.ShaderMaterial({ uniforms: WU,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float wst, cdn, phase; uniform vec3 ink; varying vec2 vU;
      float sg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
      float digit(vec2 p, int d){ int m = d == 0 ? 63 : d == 1 ? 6 : d == 2 ? 91 : d == 3 ? 79 : d == 4 ? 102 : d == 5 ? 109 : d == 6 ? 125 : d == 7 ? 7 : d == 8 ? 127 : 111; float e = 9.;
        if ((m & 1) != 0) e = min(e, sg(p, vec2(.25, .9), vec2(.75, .9))); if ((m & 2) != 0) e = min(e, sg(p, vec2(.75, .9), vec2(.75, .5))); if ((m & 4) != 0) e = min(e, sg(p, vec2(.75, .5), vec2(.75, .1)));
        if ((m & 8) != 0) e = min(e, sg(p, vec2(.25, .1), vec2(.75, .1))); if ((m & 16) != 0) e = min(e, sg(p, vec2(.25, .1), vec2(.25, .5))); if ((m & 32) != 0) e = min(e, sg(p, vec2(.25, .9), vec2(.25, .5)));
        if ((m & 64) != 0) e = min(e, sg(p, vec2(.25, .5), vec2(.75, .5))); return smoothstep(.1, .05, e); }
      void main(){ vec2 u = vU; vec3 c = vec3(.004);
        if (u.x < .5) { vec2 q = vec2(u.x * 2., u.y < .5 ? u.y * 2. : u.y * 2. - 1.);
          if (u.y >= .5) { float d = length((q - vec2(.5, .4)) * vec2(1., 1.2)) - .2;                                   // the hand
            for (int f = 0; f < 4; f++) d = min(d, sg(q, vec2(.36 + float(f) * .09, .5), vec2(.36 + float(f) * .09, .78)) - .035);
            d = min(d, sg(q, vec2(.3, .38), vec2(.2, .55)) - .035);
            float on = wst < .5 ? 1. : wst < 1.5 ? step(.5, fract(phase * 60.)) : 0.;
            c += vec3(1., .35, .08) * smoothstep(.02, -.01, d) * (.04 + 2.2 * on); }
          else { float d = length(q - vec2(.52, .84)) - .08;                                                              // the walker
            d = min(d, sg(q, vec2(.52, .72), vec2(.47, .42)) - .05); d = min(d, sg(q, vec2(.47, .42), vec2(.36, .1)) - .04); d = min(d, sg(q, vec2(.47, .42), vec2(.62, .12)) - .04);
            d = min(d, sg(q, vec2(.51, .66), vec2(.36, .48)) - .03); d = min(d, sg(q, vec2(.51, .66), vec2(.66, .52)) - .03);
            c += mix(ink, vec3(.85, 1., 1.), .5) * smoothstep(.02, -.01, d) * (.04 + 2.2 * step(1.5, wst)); } }
        else if (cdn > .5) { vec2 q = vec2((u.x - .5) * 4., (u.y - .25) * 2.);                                         // the countdown
          int n = int(cdn + .5); float g = q.x < 1. ? (n >= 10 ? digit(q, n / 10) : 0.) : digit(q - vec2(1., 0.), n - (n / 10) * 10);
          c += vec3(1., .45, .1) * g * step(0., q.y) * step(q.y, 1.) * 1.8; }
        gl_FragColor = vec4(c, 1.); }` }))))

  // ---- cars: four lanes, queuing at their stop lines on red, pulling away on green (closed form on the cycle's clock)
  const carG = (() => {
    const parts = [], P = (g, part) => parts.push(tag(g, { part: [part] }))
    const ext = (pts, depth, bev) => { const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))); return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 2, curveSegments: 1 }).translate(0, 0, -depth / 2) }
    P(ext([[-2.22, 0.34], [2.18, 0.34], [2.27, 0.46], [2.24, 0.62], [1.92, 0.75], [0.85, 0.86], [-1.5, 0.9], [-2.12, 0.86], [-2.26, 0.72], [-2.27, 0.46]], 1.72, 0.05), 0) // body
    P(ext([[0.86, 0.85], [0.08, 1.33], [-1.05, 1.37], [-1.6, 0.89]], 1.5, 0.03), 1) // glasshouse
    P(new THREE.BoxGeometry(0.06, 0.07, 1.62).translate(2.27, 0.6, 0), 2) // headlight bar
    P(new THREE.BoxGeometry(0.06, 0.08, 1.74).translate(-2.3, 0.7, 0), 3) // tail bar
    for (const x of [-1.42, 1.38]) for (const z of [-0.84, 0.84]) { P(new THREE.CylinderGeometry(0.35, 0.35, 0.26, 16).rotateX(Math.PI / 2).translate(x, 0.35, z), 4); P(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 10).rotateX(Math.PI / 2).translate(x, 0.35, z), 6) }
    P(new THREE.BoxGeometry(3.9, 0.04, 1.6).translate(0, 0.24, 0), 5) // underglow strip
    return mergeGeometries(parts)
  })()
  const carM = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.55, envMapIntensity: 1.3 })
  carM.onBeforeCompile = s => {
    Object.assign(s.uniforms, WU)
    s.vertexShader = 'attribute float part, cfade; attribute vec3 paint; attribute vec2 cst; varying float vPart, vFade, vUpN; varying vec3 vPaint, vOP; varying vec2 vCst;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part; vPaint = paint; vCst = cst; vFade = cfade; vUpN = normal.y; vOP = position;')
    s.fragmentShader = noise + 'uniform vec3 ink, accent, haze; varying float vPart, vFade, vUpN; varying vec3 vPaint, vOP; varying vec2 vCst; vec3 cEm = vec3(0.); float cR = .25;\n' + s.fragmentShader
      .replace('#include <clipping_planes_fragment>', 'if (vFade < .999 && fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;\n#include <clipping_planes_fragment>')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float pp = vPart;
        diffuseColor.rgb = pp < .5 ? vPaint : pp < 1.5 ? vec3(.006, .008, .01) : pp < 3.5 ? vec3(.05) : pp < 4.5 ? vec3(.008) : pp < 5.5 ? vec3(.02) : vec3(.12);
        cR = pp < .5 ? .16 : pp < 1.5 ? .03 : pp > 5.5 ? .2 : .7;
        if (pp > 1.5 && pp < 2.5) cEm = ink * .9;
        if (pp > 2.5 && pp < 3.5) cEm = vec3(1., .1, .22) * (.35 + .9 * vCst.x);
        if (pp > 4.5) cEm = mix(accent, haze, .5) * .25 * max(vCst.y, 0.);
        float park = step(vCst.y, -.5), sn = (pp < 1.5 ? 1. : 0.) * smoothstep(.55, .9, vUpN) * smoothstep(-.5 + .55 * park - .3 * step(.5, pp), .2, snoise(vOP * 2.3 + vPaint * 40.)) * step(vCst.y, .5);   // snow on the roof and bonnet (parked: all over)
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.44, .46, .5), sn); cR = mix(cR, .85, sn);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cR;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - sn;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cEm + diffuseColor.rgb * ' + SKYG + ' * sn;')
  }
  const LANES = [{ ax: 'x', d: 1, off: 2.5, g: A_GO }, { ax: 'x', d: -1, off: -2.5, g: A_GO }, { ax: 'z', d: 1, off: -2.5, g: B_GO }, { ax: 'z', d: -1, off: 2.5, g: B_GO }]
  // per lane and per cycle: cars arriving on amber/red stop and queue (one car length and a gap apart), leave one by one on green;
  // cars arriving on green after the queue has cleared flow straight through. Solved here, read off in closed form below
  const VC = 10, AC = 3.5, BC = 3.5, TB = VC / BC, DB = (VC * TB) / 2, TA = VC / AC, DA = (VC * TA) / 2, SL = -11.6, GAP = 6.4, HD = 1.3, RT = 0.8
  const cars = [], carCol = () => (R() < 0.3 ? hue(acc, 0.12, 0.45) : R() < 0.5 ? new THREE.Color(0.05, 0.05, 0.06) : hue(hz, R(-0.2, 0.3), R(0.2, 0.55), 0.5))
  LANES.forEach(ln => {
    const g0 = ln.g[0], G = ln.g[1] - ln.g[0], nq = R() < 0.5 ? 3 : 4, span = LOOP - G - 1.4
    for (let k = 0; k < nq; k++) cars.push({ ln, sq: SL - k * GAP, ta: g0 + G + 0.7 + ((k + R(0.15, 0.85)) * span) / nq, td: g0 + LOOP + RT + k * HD, len: R() < 0.2 ? 1.25 : 1, paint: carCol() })
    const tdL = RT + (nq - 1) * HD, sL0 = SL - (nq - 1) * GAP
    for (let a = tdL + TA + (6.5 + SL - sL0 - DA) / VC + R(0, 0.5); a < G - 1; a += R(1.8, 2.6)) cars.push({ ln, free: 1, ta: g0 + a, len: R() < 0.2 ? 1.25 : 1, paint: carCol() })
  })
  const NC3 = cars.length * 3, NFLY = 4, NCAR = NC3 + 3 + NFLY
  const carsM = new THREE.InstancedMesh(carG, carM, NCAR)
  const paintA = new THREE.InstancedBufferAttribute(new Float32Array(NCAR * 3), 3), cstA = new THREE.InstancedBufferAttribute(new Float32Array(NCAR * 2), 2), cfA = new THREE.InstancedBufferAttribute(new Float32Array(NCAR).fill(1), 1)
  carsM.geometry.setAttribute('paint', paintA), carsM.geometry.setAttribute('cst', cstA), carsM.geometry.setAttribute('cfade', cfA), (carsM.frustumCulled = false), scene.add(L1(carsM))
  // the train: two passes a loop, one each way, three cars, lit windows (and someone in most of them)
  const trainG = (() => { const parts = [], P = (g, part) => parts.push(tag(g, { part: [part] }))
    P(new THREE.BoxGeometry(15.4, 2.9, 2.9).translate(0, 1.85, 0), 0), P(new THREE.BoxGeometry(14.6, 0.75, 2.96).translate(0, 2.15, 0), 1), P(new THREE.BoxGeometry(0.06, 0.25, 2.2).translate(7.72, 1.2, 0), 2), P(new THREE.BoxGeometry(15.4, 0.12, 2.96).translate(0, 1.0, 0), 3)
    return mergeGeometries(parts) })()
  const trainM = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.6, envMapIntensity: 1.2 })
  trainM.onBeforeCompile = s => { Object.assign(s.uniforms, WU)
    s.vertexShader = 'attribute float part; varying float vPart, vTUp; varying vec3 vTP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part; vTP = position; vTUp = normal.y;')
    s.fragmentShader = hsh + 'uniform vec3 ink, haze, accent; varying float vPart, vTUp; varying vec3 vTP; vec3 tEm = vec3(0.);\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = vPart < .5 ? mix(vec3(.07, .075, .085), vec3(.4, .42, .46), step(.5, vTUp) * step(.3, hsh(floor(vTP.xz * vec2(1.5, 3.))))) : vec3(.01);
      if (vPart > .5 && vPart < 1.5) { float w = fract(vTP.x / 1.2); tEm = mix(ink * vec3(1., .85, .7), haze, .3) * .3 * step(.08, w) * (1. - step(.5, hsh(vec2(floor(vTP.x / 1.2), 2.))) * .8 * step(abs(w - .5), .18) * step(vTP.y, 2.3)); }
      if (vPart > 1.5 && vPart < 2.5) tEm = ink * 1.5;
      if (vPart > 2.5) tEm = accent * .5;`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tEm;') }
  const train = new THREE.InstancedMesh(trainG, trainM, 6); train.frustumCulled = false, scene.add(L1(train))
  const TRAINS = [{ t0: 1, d: 1, z: 1.3 }, { t0: 12, d: -1, z: -1.3 }], TV = 14, TL = 15.8, TSPAN = 130
  cars.forEach((c, i) => { for (let o = 0; o < 3; o++) paintA.setXYZ(i * 3 + o, c.paint.r, c.paint.g, c.paint.b) })
  const parked = [[-2.9 + 0.1, -26, 0], [-2.9 + 0.1, -33, 0], [2.9 - 0.1, -40, Math.PI]] // two parked on B, one across
  const carS = (c, tt) => { // where along its lane (its centre), and how hard it's braking; null when off the street
    let s, br = 0
    if (c.free) s = SL + VC * (tt - c.ta)
    else if (tt < c.ta - TB) s = c.sq - DB - VC * (c.ta - TB - tt)
    else if (tt < c.ta) (s = c.sq - 0.5 * BC * (c.ta - tt) ** 2), (br = 0.55)
    else if (tt < c.td) (s = c.sq), (br = 1)
    else if (tt < c.td + TA) s = c.sq + 0.5 * AC * (tt - c.td) ** 2
    else s = c.sq + DA + VC * (tt - c.td - TA)
    return s > -75 && s < 75 ? [s, br] : null
  }
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), Y = V(0, 1, 0), sc = V(), tp = V()

  // ---- people: they come out of doors and down the pavements, wait at the corners, cross when it's their turn
  const pedG = (() => {
    const parts = [], P = (g, part, di = 0) => parts.push(tag(g, { part: [part], di: [di] }))
    for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; P(new THREE.BoxGeometry(0.012, 0.09, 0.012).translate(0.12 + Math.cos(a) * 0.57, 1.88, 0.12 + Math.sin(a) * 0.57), 6, (k * 7) % 12 / 12) } // drips off the rim
    P(new THREE.CylinderGeometry(0.17, 0.25, 0.8, 7).translate(0, 1.22, 0), 0) // coat
    P(new THREE.SphereGeometry(0.115, 8, 6).translate(0.02, 1.74, 0), 1) // head
    P(new THREE.BoxGeometry(0.13, 0.86, 0.13).translate(0, 0.43, 0.1), 2) // legs
    P(new THREE.BoxGeometry(0.13, 0.86, 0.13).translate(0, 0.43, -0.1), 3)
    P(new THREE.CylinderGeometry(0.012, 0.012, 0.75, 4).translate(0.12, 1.6, 0.12), 4) // umbrella shaft
    P(new THREE.ConeGeometry(0.58, 0.28, 10, 1, true).translate(0.12, 2.05, 0.12), 5) // canopy
    return mergeGeometries(parts)
  })()
  const pedM = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide })
  pedM.onBeforeCompile = s => {
    Object.assign(s.uniforms, WU)
    s.vertexShader = 'uniform float phase; attribute float part, di, pf; attribute vec4 pw; attribute vec3 coat; varying float vPart, vFade, vPUp; varying vec4 vPw; varying vec3 vCoat, vPW;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vPart = part; vPw = pw; vCoat = coat; vFade = pf;
      if (part > 5.5) transformed = vec3(0., 1.2, 0.);
      vPUp = normal.y;
      if (part > 1.5 && part < 3.5) { float a = sin(pw.x + (part > 2.5 ? 3.14159 : 0.)) * .3 * pw.y; vec3 q = transformed - vec3(0., .88, 0.); transformed = vec3(0., .88, 0.) + vec3(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a), q.z); }
      if (part > 3.5 && pw.z < 0.) transformed = vec3(0., 1.2, 0.);
      transformed.y += abs(sin(pw.x)) * .035 * pw.y;
      if (part > 3.5 && pw.y < .5) { float j = sin(phase * 6.2831853 * 11. + coat.r * 71. + coat.b * 13.) * .09 + sin(phase * 6.2831853 * 17. + coat.g * 37.) * .05; transformed.xz += vec2(j, -j * .6) * max(transformed.y - 1.2, 0.); }
      vPW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;`)
    s.fragmentShader = LIGHTS + 'uniform vec3 ink, haze, accent; varying float vPart, vFade, vPUp; varying vec4 vPw; varying vec3 vCoat, vPW; vec3 pEm = vec3(0.);\n' + s.fragmentShader
      .replace('#include <clipping_planes_fragment>', 'if (vFade < .999 && fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;\n#include <clipping_planes_fragment>')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = vPart < .5 ? vCoat : vPart < 1.5 ? vec3(.04, .03, .03) : vPart < 3.5 ? vec3(.02) : vPart < 4.5 ? vec3(.05) : mix(vec3(.008), mix(haze, accent, fract(vPw.z * 3.7)), .04 + .08 * abs(vPw.z));
        if (vPart > 4.5 && vPart < 5.5 && vPw.w > .5) pEm = mix(haze, accent, fract(vPw.z * 3.7)) * .5;      // a see-through umbrella with lit ribs
        float sn = vPart > 4.5 && vPart < 5.5 ? (gl_FrontFacing ? smoothstep(.3, .8, vPUp) * .85 : 0.) : vPw.z < 0. && vPart < 1.5 ? smoothstep(.55, .95, vPUp) * .8 : 0.;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.44, .46, .5), sn); pEm = pEm * (1. - sn) + diffuseColor.rgb * ${SKYG} * sn;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float fr = pow(max(1. - abs(dot(normal, normalize(vViewPosition))), 0.), 2.5); pEm += neonAt(vPW, .035) * fr * .55 * step(vPart, 5.5); }\ntotalEmissiveRadiance += pEm;')
  }
  const CN = [[1, 1], [1, -1], [-1, -1], [-1, 1]], cornerPt = c => V(CN[c][0] * 6.9, CURB, CN[c][1] * 6.9)
  const armPt = (c, arm, d, lat) => (arm === 0 ? V(CN[c][0] * (SWK + d), CURB, CN[c][1] * (RW + 0.4 + lat)) : V(CN[c][0] * (RW + 0.4 + lat), CURB, CN[c][1] * (SWK + d)))
  const peds = []
  const legs = pts => { const L = []; let acc = 0; for (let i = 0; i < pts.length - 1; i++) { const d = pts[i].distanceTo(pts[i + 1]); L.push(d), (acc += d) } return { L, acc } }
  const kerbPt = (c, ax, back, lat) => { const p = cornerPt(c); p[ax] = CN[c][ax === 'x' ? 0 : 1] * (RW + 0.35 + back); p[ax === 'x' ? 'z' : 'x'] += lat; return p }
  for (let i = 0; i < 420 && peds.filter(q => q.kind === 'x').length < 70; i++) { // crossers: door → kerb → wait for the walk → across (hurrying if it flashes) → door
    const [a, b] = [[0, 1], [1, 0], [1, 2], [2, 1]][Math.floor(R(4))], ax = CN[a][0] === CN[b][0] ? 'z' : 'x', lat = R(-2.1, 2.1)
    const sp = R(1.2, 1.6), Wa = kerbPt(a, ax, R(0, 2.3) * R(), lat), Wb = kerbPt(b, ax, R(0.3, 1.5), lat + R(-0.4, 0.4))
    const O = armPt(a, Math.floor(R(2)), R(1, 9), R(0.2, 2.7)), E = armPt(b, Math.floor(R(2)), R(1, 9), R(0.2, 2.7))
    const tw = R(WALK[0] - 16, WALK[1] - 3.5), tc = Math.max(tw, WALK[0] + R(0.2, 1)), D = Wa.distanceTo(Wb)
    let pts = [O, Wa, Wa, Wb], ts = [tw - O.distanceTo(Wa) / sp, tw, tc, tc + D / sp]
    if (ts[3] > WALK[1]) { const f = (sp * (WALK[1] - tc)) / D, M = Wa.clone().lerp(Wb, f), vh = Math.max(sp * 1.5, ((1 - f) * D) / (FLASH - 0.3 - WALK[1])); if (vh > 3.2) continue; pts = [O, Wa, Wa, M, Wb]; ts = [ts[0], tw, tc, WALK[1], WALK[1] + ((1 - f) * D) / vh] }
    pts.push(E), ts.push(ts[ts.length - 1] + Wb.distanceTo(E) / sp)
    if (ts[ts.length - 1] - ts[0] > LOOP - 0.5) continue
    peds.push({ kind: 'x', t0: ts[0], pts, ts, sp, umb: R() < 0.85 ? R(-1, 1) : -1, glow: R() < 0.2, coat: hue(hz, R(-0.3, 0.3), R(0.08, 0.3), 0.35), h: R(0.9, 1.08) })
  }
  for (let i = 0; i < 90; i++) { // walkers: along a pavement and round its corner, never crossing
    const c = Math.floor(R(3)), lat = R(0.2, 2.7), d0 = R(3, 24), d1 = R(3, 24), sp = R(1.1, 1.55), back = R() < 0.5
    let O = armPt(c, 0, d0, lat), E = armPt(c, 1, d1, lat), M = V(CN[c][0] * (RW + 0.4 + lat), CURB, CN[c][1] * (RW + 0.4 + lat))
    if (back) [O, E] = [E, O]
    const t0 = R(LOOP), t1 = t0 + O.distanceTo(M) / sp, t2 = t1 + M.distanceTo(E) / sp
    if (t2 - t0 > LOOP - 0.5) continue
    peds.push({ kind: 'w', t0, pts: [O, M, E], ts: [t0, t1, t2], sp, umb: R() < 0.85 ? R(-1, 1) : -1, glow: R() < 0.2, coat: hue(hz, R(-0.3, 0.3), R(0.08, 0.3), 0.35), h: R(0.9, 1.08) })
  }
  for (let i = 0; i < 10; i++) { const lat = R(-0.8, 0.8), sp = R(1.1, 1.5), t0 = R(LOOP), back = R() < 0.5, O = V(BX + lat, BY, -SWK + 0.3), E = V(BX + lat, BY, SWK - 0.3); peds.push({ kind: 'w', t0, pts: back ? [E, O] : [O, E], ts: [t0, t0 + (2 * SWK - 0.6) / sp], sp, umb: R() < 0.5 ? R(-1, 1) : -1, glow: R() < 0.3, coat: hue(hz, R(-0.3, 0.3), R(0.08, 0.3), 0.35), h: R(0.9, 1.08) }) }
  // customers at the ramen counter, standing still
  for (let i = 0; i < 3; i++) peds.push({ kind: 's', p: V(14.7 + i * 0.9, CURB, -6.05), yaw: -Math.PI / 2, umb: -1, glow: false, coat: hue(hz, R(-0.3, 0.3), 0.08, 0.4), h: R(0.95, 1.05) })
  const NP = peds.length, pedsM = new THREE.InstancedMesh(pedG, pedM, NP)
  const pwA = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4), coatA = new THREE.InstancedBufferAttribute(new Float32Array(NP * 3), 3), pfA = new THREE.InstancedBufferAttribute(new Float32Array(NP).fill(1), 1)
  pedsM.geometry.setAttribute('pw', pwA), pedsM.geometry.setAttribute('coat', coatA), pedsM.geometry.setAttribute('pf', pfA), (pedsM.frustumCulled = false), scene.add(L1(pedsM))
  peds.forEach((p, i) => coatA.setXYZ(i, p.coat.r, p.coat.g, p.coat.b))
  const pedAt = (pd, t) => { // position, heading, walking? on the cycle clock; null while indoors
    const tt = mod(t - pd.ts[0], LOOP) + pd.ts[0]
    if (tt > pd.ts[pd.ts.length - 1]) return null
    for (let i = 0; i < pd.ts.length - 1; i++) if (tt <= pd.ts[i + 1]) {
      const u = (tt - pd.ts[i]) / Math.max(1e-6, pd.ts[i + 1] - pd.ts[i]), a = pd.pts[i], b = pd.pts[i + 1], mv = a.distanceToSquared(b) > 1e-4
      const dir = mv ? b.clone().sub(a) : pd.pts[i + 2].clone().sub(pd.pts[i + 1])
      // the walk's phase from the distance walked (so feet don't slide)
      let dist = 0; for (let j = 0; j < i; j++) dist += pd.pts[j].distanceTo(pd.pts[j + 1]); dist += a.distanceTo(b) * u
      const life = Math.min(tt - pd.ts[0], pd.ts[pd.ts.length - 1] - tt)
      return { p: a.clone().lerp(b, u), yaw: Math.atan2(-dir.z, dir.x), mv: mv ? 1 : 0, ph: dist * 4.2, fade: sm(0, 0.8, life) }
    }
    return null
  }

  // ---- snow. First what a flake can land on: a heightmap of the street, roofs, awnings, the stall, the footbridge, the railway
  const hm = new Float32Array(HN * HN * 4), cellOf = v => (v / HS) * HN
  const raise = (x0, x1, z0, z1, h) => { const i0 = Math.max(0, Math.floor(cellOf(x0 - HX0))), i1 = Math.min(HN - 1, Math.ceil(cellOf(x1 - HX0)) - 1), j0 = Math.max(0, Math.floor(cellOf(z0 - HZ0))), j1 = Math.min(HN - 1, Math.ceil(cellOf(z1 - HZ0)) - 1)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) hm[(j * HN + i) * 4] = Math.max(hm[(j * HN + i) * 4], h) }
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) { const x = HX0 + ((i + 0.5) / HN) * HS, z = HZ0 + ((j + 0.5) / HN) * HS; hm[(j * HN + i) * 4] = Math.abs(x) < RW || Math.abs(z) < RW ? 0 : CURB }
  for (const b of B) raise(b.x0, b.x1, b.z0, b.z1, b.h)
  for (const a of AWN) { const t = V(0, 1, 0).cross(a.n).normalize(), c0 = V(a.x, 0, a.z).addScaledVector(t, -a.w / 2), c1 = V(a.x, 0, a.z).addScaledVector(t, a.w / 2).addScaledVector(a.n, 1.6)
    raise(Math.min(c0.x, c1.x), Math.max(c0.x, c1.x), Math.min(c0.z, c1.z), Math.max(c0.z, c1.z), 3.9) }
  raise(15.6 - 1.7, 15.6 + 1.7, -7.6 - 0.7, -7.6 + 1.3, 2.6) // the stall's roof
  raise(BX - 1.3, BX + 1.3, -SWK, SWK, BY) // the footbridge
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) { const q = V(HX0 + ((i + 0.5) / HN) * HS, 0, HZ0 + ((j + 0.5) / HN) * HS).applyMatrix4(new THREE.Matrix4().copy(VM).invert()); if (Math.abs(q.z) < 2.8) hm[(j * HN + i) * 4] = Math.max(hm[(j * HN + i) * 4], VY) } // the railway deck
  const hmap = new THREE.DataTexture(hm, HN, HN, THREE.RGBAFormat, THREE.FloatType); hmap.needsUpdate = true; WU.hmap.value = hmap
  // the flakes: position (w: >0 lying, seconds left) and velocity, one texel each, stepped on the GPU
  const SN = 384, NF = SN * SN, X0 = -42, X1 = 40, Z0 = -46, Z1 = 36, TOP = 28
  const NCW = 32, CW = Array.from({ length: NCW }, () => new THREE.Vector4()), CL = new Float32Array(NCW) // the cars: x, z, vx, vz; and their half-lengths
  const SU = { tP: { value: null }, tV: { value: null }, dt: { value: 1 / 60 }, T: { value: 0 }, CW: { value: CW }, CL: { value: CL }, nCar: { value: 0 }, hmap: WU.hmap, gust }
  const SIMH = hsh + `uniform sampler2D tP, tV, hmap; uniform float dt, T, gust; uniform vec4 CW[${NCW}]; uniform float CL[${NCW}]; uniform int nCar; varying vec2 vUv;
    float hAt(vec2 p){ return texture2D(hmap, (p - vec2(${f(HX0)}, ${f(HZ0)})) / ${f(HS)}).r; }
    vec3 abc(vec3 x){ return vec3(sin(x.z) + cos(x.y), sin(x.x) + cos(x.z), sin(x.y) + cos(x.x)) * .5; }            // Arnold-Beltrami-Childress: divergence-free
    vec3 windAt(vec3 p){
      float g = 1. + 2.6 * gust; vec3 W = vec3(1.25, 0., .55) * g;
      float prof = clamp(log((max(p.y, 0.) + .3) / .3) / log(25. / .3), .12, 1.25);                   // the log law: slow near the ground
      vec3 q = p - W * T;                                                                                    // frozen turbulence, carried by the mean wind
      return W * prof + (abc(q * .17 + vec3(0., T * .07, 0.)) * .62 + abc(q * .6 + vec3(3., 1., T * .2)) * .24) * g * (.55 + .45 * prof); }
    vec3 wakeAt(vec3 p){                                                                                     // what the cars do to the air
      vec3 u = vec3(0.);
      for (int i = 0; i < ${NCW}; i++) { if (i >= nCar) break; vec4 c = CW[i]; float sp = length(c.zw); if (sp < .3) continue;
        vec2 d = c.zw / sp, sd = vec2(-d.y, d.x), r = p.xz - c.xy; float al = dot(r, d), la = dot(r, sd), hl = CL[i], hf = exp(-max(p.y - 1.1, 0.) * 1.3);
        float bow = exp(-(al - hl) * (al - hl) * .5 - la * la * .7);                                       // pushed aside and up ahead of it
        u.xz += (sd * sign(la) * .55 + d * .45) * sp * bow * hf; u.y += sp * .22 * bow * hf;
        float b = max(-al - hl, 0.), wd = .95 + b * .11, wk = exp(-b * .14) * step(al, hl) * exp(-la * la / (wd * wd)) * hf;   // the slipstream, widening behind
        u.xz += c.zw * .5 * wk + sd * (la / wd) * sp * .22 * wk;                                             // dragged along, rolled outwards…
        u.y += sp * .28 * wk * (1. - 1.6 * la * la / (wd * wd)); }                                           // …up the middle, down the sides: the trailing vortex pair
      return u; }
    bool inCar(vec3 p){ for (int i = 0; i < ${NCW}; i++) { if (i >= nCar) break; vec4 c = CW[i]; float sp = length(c.zw); vec2 d = sp > 1e-5 ? c.zw / sp : vec2(1., 0.), r = p.xz - c.xy;
      if (abs(dot(r, d)) < CL[i] && abs(dot(r, vec2(-d.y, d.x))) < .9 && p.y < 1.35) return true; } return false; }
    vec4 fl(vec2 uv){ float a = hsh(uv * 431.7), D = 1.5 + 9. * a * a, rim = step(.72, hsh(uv * 97.3 + 3.));   // diameter (mm), rimed or not
      return vec4(D, .8 * pow(D, .16) * (1. + .35 * rim), hsh(uv * 53.1 + 7.) * 6.2831853, 4. + 7. * hsh(uv * 11.9 + 1.)); }  // D, terminal velocity, flutter phase and rate
    vec3 spawn(vec2 uv, float s){ return vec3(${X0}. + ${X1 - X0}. * hsh(uv * 71.3 + s), ${TOP}. - 7. * hsh(uv * 19.7 + s * 1.3), ${Z0}. + ${Z1 - Z0}. * hsh(uv * 37.9 + s * .7)); }
  `
  const simRT = () => new THREE.WebGLRenderTarget(SN, SN, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false })
  const dbl = () => { let a = simRT(), b = simRT(); return { get r() { return a }, get w() { return b }, swap() { [a, b] = [b, a] } } }
  const sP = dbl(), sV = dbl()
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false, qs.add(quad)
  const simMat = fs => new THREE.ShaderMaterial({ uniforms: SU, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: SIMH + fs, depthTest: false, depthWrite: false })
  const velM = simMat(`void main(){ vec4 P = texture2D(tP, vUv), Vo = texture2D(tV, vUv); if (P.w > 0.) { gl_FragColor = vec4(0.); return; }
      vec4 k = fl(vUv); float vt = k.y, tau = vt / 9.81, ph = k.z + T * k.w;
      vec3 flut = vec3(cos(ph), .35 * sin(ph * 2.), sin(ph)) * vt * (.18 + .1 * sin(k.z * 3.));          // tumbling aggregates wander side to side
      vec3 tgt = windAt(P.xyz) + wakeAt(P.xyz) + vec3(0., -vt, 0.) + flut;
      gl_FragColor = vec4(tgt + (Vo.xyz - tgt) * exp(-dt / tau), 1.); }`)                                // Stokes drag: relax onto the air in τ = v/g
  const posM = simMat(`void main(){ vec4 P = texture2D(tP, vUv); vec3 v = texture2D(tV, vUv).xyz, p = P.xyz; float w = P.w;
      if (w > 0.) { w -= dt; vec3 u = wakeAt(p + vec3(0., .1, 0.));
        if (length(u) > 1.6 && p.y < .5) { w = -1.; p.y += .06; }                                         // a car's wake lifts it again
        else if (w <= 0.) { p = spawn(vUv, T); w = -1.; } }
      else { p += v * dt;
        p.x = ${X0}. + mod(p.x - ${X0}., ${X1 - X0}.); p.z = ${Z0}. + mod(p.z - ${Z0}., ${Z1 - Z0}.);   // the street is a periodic box: what blows out comes back in
        if (p.y > ${TOP + 3}.) p.y -= 8.;
        float g = hAt(p.xz);
        if (p.y < g) { p.y = g + .012; w = .6 + 4.5 * hsh(vUv * 9.1 + floor(T * 3.)); }                     // landed: lies a while (glinting), then melts into the cover
        else if (inCar(p)) p = spawn(vUv, T); }
      gl_FragColor = vec4(p, w); }`)
  const pass = (m, out) => { quad.material = m, renderer.setRenderTarget(out), renderer.render(qs, qc) }
  const step = d => { SU.dt.value = d, (SU.tP.value = sP.r.texture), (SU.tV.value = sV.r.texture); pass(velM, sV.w), sV.swap(); SU.tV.value = sV.r.texture; pass(posM, sP.w), sP.swap(); renderer.setRenderTarget(null) }
  { const p0 = new Float32Array(NF * 4), v0 = new Float32Array(NF * 4) // start: flakes everywhere in the air, falling
    for (let i = 0; i < NF; i++) { const x = R(X0, X1), z = R(Z0, Z1); p0.set([x, R(0.3, TOP), z, -1], i * 4), v0.set([1.2, -1, 0.5, 1], i * 4) }
    for (const [d, t] of [[p0, sP], [v0, sV]]) { const tx = new THREE.DataTexture(d, SN, SN, THREE.RGBAFormat, THREE.FloatType); tx.needsUpdate = true; pass(new THREE.ShaderMaterial({ uniforms: { s: { value: tx } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D s; varying vec2 vUv; void main(){ gl_FragColor = texture2D(s, vUv); }' }), t.r) }
    renderer.setRenderTarget(null) }
  // drawn as soft points: sized by the flake, lit by whatever sign is near, defocused (and dimmed) when they pass close to you
  const fuv = new Float32Array(NF * 2); for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) fuv.set([(i + 0.5) / SN, (j + 0.5) / SN], (j * SN + i) * 2)
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(NF * 3), 3)).setAttribute('fuv', new THREE.BufferAttribute(fuv, 2)),
    new THREE.ShaderMaterial({ uniforms: { ...WU, tP: SU.tP, T: SU.T }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: hsh + LIGHTS + `uniform sampler2D tP; uniform float dens, T, gust; uniform vec2 res; uniform vec3 haze, ink, accent; attribute vec2 fuv; varying vec3 vC; varying float vS, vR;
      void main(){ vec4 P = texture2D(tP, fuv); float a = hsh(fuv * 431.7), D = 1.5 + 9. * a * a, sh = hsh(fuv * 17.3), lie = step(0., P.w);
        vec4 mv = viewMatrix * vec4(P.xyz, 1.); float z = max(-mv.z, .1);
        float px = D * .011 * res.y / (2. * .3839 * z) * (1. - .55 * lie);                 // its true size, on screen (fov 42°)…
        float coc = 2.2 * res.y / 900. * smoothstep(9., 1.5, z) * 5. / z;                     // …plus the blur of being too close to focus
        float s = max(px + coc, 1.4 * res.y / 900.); gl_PointSize = s * step(sh, dens + .35 * gust);
        float tw = .65 + .35 * sin(T * (5. + 9. * sh) + sh * 40.);                            // a tumbling crystal flashes now and then
        vec3 c = neonAt(P.xyz, .07) * (.8 + .4 * tw) + ${SKYG} * .9;
        if (lie > .5) c *= step(.86, sh) * (1.2 + 2.5 * step(.6, tw)) * smoothstep(0., .5, P.w);   // lying: only the few that catch a light
        vC = c * min(1., (px * px + 1.) / (s * s)) * (.4 + .6 * min(px, 1.)); vS = s; vR = coc / s;
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'varying vec3 vC; varying float vS, vR; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = mix(exp(-r * r * 3.), smoothstep(1., .8, r) * (.75 + .25 * r * r), vR); gl_FragColor = vec4(vC * a, 1.); }' }))
  flakes.frustumCulled = false, scene.add(flakes)
  for (let k = 0; k < 120; k++) (SU.T.value = (k - 120) / 30), step(1 / 30) // settle: some lying, the air already stirred
  // steam: from three drains and the ramen pot
  const VENTS = [V(0, 0, -18), V(17, 0, 0), V(-3.2, 0, 2.8), V(16.4, 1.6, -7.8)], NST = 70, stP = new Float32Array(VENTS.length * NST * 3), stK = new Float32Array(VENTS.length * NST * 2)
  VENTS.forEach((v, j) => { for (let i = 0; i < NST; i++) stP.set(v.toArray(), (j * NST + i) * 3), stK.set([i / NST + R(0.01), j === 3 ? 0.4 : 1], (j * NST + i) * 2) })
  const steam = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(stP, 3)).setAttribute('k', new THREE.BufferAttribute(stK, 2)), new THREE.ShaderMaterial({ uniforms: WU, transparent: true, depthWrite: false,
    vertexShader: LIGHTS + `uniform float phase; uniform vec2 res; uniform vec3 haze, ink; attribute vec2 k; varying vec3 vC; varying float vA;
      void main(){ float a = fract(phase * 6. + k.x), h = a * 5.5 * k.y; vec3 p = position + vec3(sin(a * 7. + k.x * 40.) * .3 * a + a * 1.5, h, cos(a * 5. + k.x * 30.) * .3 * a);
        vec4 mv = viewMatrix * vec4(p, 1.); gl_PointSize = (1.2 + a * 5.) * k.y * res.y / 900. * 80. / -mv.z;
        vA = sin(a * 3.14159) * .12; vC = neonAt(p, .05) * .45 + haze * .06 + ink * .02; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: noise + 'varying vec3 vC; varying float vA; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2.; float a = vA * smoothstep(1., .2, r) * (.6 + .4 * snoise(vec3(q * 3., vA * 20.))); gl_FragColor = vec4(vC, a); }' }))
  steam.frustumCulled = false, scene.add(steam)

  // ---- holograms over the street: an ad on a tower, a slow knot turning above street B
  const holoM = new THREE.ShaderMaterial({ uniforms: WU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vU; varying vec3 vP; void main(){ vU = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: hsh + `uniform vec3 haze, accent; uniform float phase; varying vec2 vU; varying vec3 vP;
      void main(){ float a = phase * 6.2831853, scan = .6 + .4 * sin(vU.y * 400. - a * 30.);
        vec2 c = vU - vec2(.5, .62); float ring = smoothstep(.02, .0, abs(length(c * vec2(1., 1.6)) - .22 - .02 * sin(a * 4.))) ;
        float cols = step(.6, hsh(vec2(floor(vU.x * 14.), floor(vU.y * 40. - a * 6. * (1. + hsh(vec2(floor(vU.x * 14.), 1.))))))) * step(vU.y, .38);
        float bar = step(.42, vU.y) * step(vU.y, .45) * step(.15, vU.x) * step(vU.x, .85);
        float edge = smoothstep(.0, .02, vU.x) * smoothstep(1., .98, vU.x) * smoothstep(.0, .02, vU.y) * smoothstep(1., .98, vU.y);
        float glitch = step(.97, hsh(vec2(floor(a * 8.), floor(vU.y * 20.))));
        vec3 col = (haze * ring * 1.2 + accent * cols * .5 + haze * bar) * scan * edge * (1. - glitch * .7) + accent * .03 * edge;
        gl_FragColor = vec4(col * .7, 1.); }` })
  const ad = new THREE.Mesh(new THREE.PlaneGeometry(14, 24), holoM); ad.position.set(36, 34, -40), ad.rotation.y = -0.6, scene.add(L1(ad))
  const knotM = new THREE.ShaderMaterial({ uniforms: WU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN, vV; varying float vY; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.); vV = -mv.xyz; vY = position.y; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 haze, accent; uniform float phase; varying vec3 vN, vV; varying float vY; void main(){ float fr = pow(max(1. - abs(dot(normalize(vN), normalize(vV))), 0.), 2.); float scan = .55 + .45 * sin(vY * 9. - phase * 6.2831853 * 20.); gl_FragColor = vec4(mix(haze, accent, .5) * fr * scan * .45, 1.); }' })
  const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(3, 0.7, 160, 16, 2, 3), knotM); knot.position.set(-2, 26, -46), scene.add(L1(knot))

  // ---- wet glossy things (glass, paint, metal, wet walls) see the signs: one capture of the street, every sign full on
  { const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), cube = new THREE.CubeCamera(0.2, 600, cubeRT)
    cube.position.set(4, 4.5, -4), scene.add(cube)
    const hide = [flakes, steam, blinkers, ...signs.map(S => S.halo)], fog = scene.fog
    signs.forEach(S => S.neonM.color.copy(S.col).multiplyScalar(3.2)), hide.forEach(o => (o.visible = false)), (scene.fog = null)
    cube.update(renderer, scene), hide.forEach(o => (o.visible = true)), (scene.fog = fog)
    for (const m of [bldM, carM, clM, trainM]) { // only the mirror part of the env: no diffuse wash
      const ob = m.onBeforeCompile, key = String(ob) + '|specIBL'; m.customProgramCacheKey = () => key // each keeps its own program
      m.onBeforeCompile = (s, r) => { ob && ob.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '')) }
      ;(m.envMap = cubeRT.texture), (m.needsUpdate = true) } }

  // ---- the mirror: everything on layer 1, seen from under the street
  const rc = new THREE.PerspectiveCamera(); rc.layers.set(1)
  scene.traverse(o => o.isLight && o.layers.enable(1))
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)

  // ---- input
  let downAt = -1, holdT = 0, warp = 1, warpTo = -1, ct = 0, last = 0
  const ray = new THREE.Raycaster(), az = { v: 0, h: 0 }
  addEventListener('pointerdown', () => (downAt = performance.now()))
  addEventListener('pointerup', () => {
    if (downAt < 0) return
    const quick = performance.now() - downAt < 250
    downAt = -1
    if (!quick) return
    ray.setFromCamera(pointer, camera)
    const h = ray.intersectObjects(hits)[0]
    if (h) { const S = signs[h.object.userData.k]; S.on = 1 - S.on, (S.switchT = last); return }
    const t = -ray.ray.origin.y / ray.ray.direction.y
    if (t > 0) { const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t); if (Math.abs(p.x) < 10 && Math.abs(p.z) < 10) warpTo = [A_GO[0], B_GO[0], WALK[0]].map(b => b + (b <= ct ? LOOP : 0)).sort((a, b) => a - b)[0] - ct }
  })

  const target = V(6, 9, -6)
  return (t, p) => {
    const dt = Math.min(Math.max(t - last, 0), 1 / 20)
    last = t
    const holding = downAt > 0 && performance.now() - downAt > 250
    holdT += ((holding ? 1 : 0) - holdT) * Math.min(1, dt * 2.5)
    // the clock: recorded, exactly the loop; live, it runs (and can be hurried to the next phase)
    if (REC) ct = p * LOOP
    else {
      if (warpTo > 0) { warp += (7 - warp) * Math.min(1, dt * 3); warpTo -= warp * dt } else warp += (1 - warp) * Math.min(1, dt * 3) // hurrying: run the clock fast until the next phase
      ct = mod(ct + dt * warp, LOOP)
    }
    // snow: hold for a blizzard (the wind gets up, more of it, and the far end of the street goes)
    gust.value = holdT, (dens.value = 0.6 + 0.4 * holdT), (scene.fog.density = 0.016 + 0.02 * holdT)
    // signs
    signs.forEach((S, k) => {
      let v = lvl(k, REC ? t : t)
      if (!REC) { const u = t - (S.switchT ?? -9); const st = u < 0.5 ? (Math.sin(u * 90) > 0 ? 1 - S.on : S.on) : S.on; v *= st }
      S.lvl = REC ? v : S.lvl + (v - S.lvl) * 0.5
      const I = S.lvl
      S.neonM.color.copy(S.col).multiplyScalar(0.06 + 3.2 * I), S.halo.material.uniforms.c.value.copy(S.col).multiplyScalar(I)
      S.light.intensity = I * (3 + S.area * 0.3) * S.lowF, LC[k].copy(S.col).multiplyScalar(I * (0.45 + S.area * 0.02))
    })
    // signals
    const sa = sigA(ct), sb = sigB(ct), sw = walkSig(ct), blink = Math.sin(ct * TAU * 2) > 0
    const setL = (ms, st) => ms.forEach((m, k) => m.color.copy(k === 2 - st ? SIGC[k === 0 ? 0 : k === 1 ? 1 : 2] : SIGC[0]).multiplyScalar(k === 2 - st ? 3 : 0.03))
    // heads: lamp 0 is top (red), 1 amber, 2 green; st: 0 red, 1 amber, 2 green
    const lit = (ms, st) => { const on = st === 2 ? 2 : st === 1 ? 1 : 0; ms.forEach((m, k) => m.color.copy(SIGC[k === 0 ? 0 : k === 1 ? 1 : 2]).multiplyScalar(k === on ? 3 : 0.03)) }
    lit(mA, sa), lit(mB, sb)
    WU.wst.value = sw, (WU.cdn.value = sw > 0 ? Math.ceil(FLASH - ct) : 0)
    // cars
    let nc = 0, clock = REC ? 1 : warp
    const addCar = (x, z, vx, vz, hl) => { if (nc < NCW && x > X0 && x < X1 && z > Z0 && z < Z1) CW[nc].set(x, z, vx, vz), (CL[nc++] = hl) }
    cars.forEach((c, ci) => { for (let o = 0; o < 3; o++) { // each car three times over, a loop apart: a long wait at the light can outlast one cycle
      const i = ci * 3 + o, r = carS(c, ct + (o - 1) * LOOP)
      if (!r) { carsM.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue }
      const [s, br] = r, ln = c.ln, r2 = carS(c, ct + (o - 1) * LOOP + 0.05), v = r2 ? ((r2[0] - s) / 0.05) * ln.d * clock : 0
      if (ln.ax === 'x') addCar(ln.d * s, ln.off, v, 0, 2.25 * c.len); else addCar(ln.off, ln.d * s, 0, v, 2.25 * c.len)
      if (ln.ax === 'x') tp.set(ln.d * s, 0, ln.off), q4.setFromAxisAngle(Y, ln.d > 0 ? 0 : Math.PI)
      else tp.set(ln.off, 0, ln.d * s), q4.setFromAxisAngle(Y, ln.d > 0 ? -Math.PI / 2 : Math.PI / 2)
      carsM.setMatrixAt(i, m4.compose(tp, q4, sc.set(c.len, 1, 1))), cstA.setXY(i, br, 0), cfA.setX(i, sm(74, 52, Math.abs(s)))
    } })
    parked.forEach(([x, z, yaw], j) => { const i = NC3 + j; addCar(x, z, 0, 0.001, 2.25); carsM.setMatrixAt(i, m4.compose(tp.set(x, 0, z), q4.setFromAxisAngle(Y, -Math.PI / 2 + yaw), sc.set(1, 1, 1))), paintA.setXYZ(i, 0.04, 0.04, 0.05), cstA.setXY(i, 0, -1) })
    for (let j = 0; j < NFLY; j++) { // spinners up between the towers
      const i = NC3 + 3 + j, a = p * TAU * (j % 2 ? 1 : -1) + j * 1.7, r = 50 + j * 18
      tp.set(10 + Math.cos(a) * r, 34 + j * 9 + Math.sin(a * 2) * 2, -20 + Math.sin(a) * r * 0.6)
      q4.setFromAxisAngle(Y, Math.atan2(-(Math.cos(a) * 0.6) * (j % 2 ? 1 : -1), -Math.sin(a) * (j % 2 ? 1 : -1)))
      carsM.setMatrixAt(i, m4.compose(tp, q4, sc.set(0.9, 0.6, 0.9))), paintA.setXYZ(i, 0.03, 0.03, 0.04), cstA.setXY(i, 0.5, 1)
    }
    carsM.instanceMatrix.needsUpdate = paintA.needsUpdate = cstA.needsUpdate = cfA.needsUpdate = true
    SU.nCar.value = nc, (SU.T.value = t % 600); if (dt > 0) step(dt) // the flakes, one step
    TRAINS.forEach((T, j) => { const tt = mod(ct - T.t0, LOOP), front = -T.d * TSPAN + T.d * TV * tt
      for (let k = 0; k < 3; k++) { const x = front - T.d * (k * TL + TL / 2); train.setMatrixAt(j * 3 + k, tt < (2 * TSPAN) / TV ? m4.compose(tp.set(x, VY, T.z).applyMatrix4(VM), q4.setFromAxisAngle(Y, VA + (T.d > 0 ? 0 : Math.PI)), sc.set(1, 1, 1)) : m4.makeScale(0, 0, 0)) } })
    train.instanceMatrix.needsUpdate = true
    // people
    peds.forEach((pd, i) => {
      let st
      if (pd.kind === 's') st = { p: pd.p, yaw: pd.yaw, mv: 0, ph: 0, fade: 1 }
      else st = pedAt(pd, ct)
      if (!st) { pedsM.setMatrixAt(i, m4.makeScale(0, 0, 0)); return }
      pedsM.setMatrixAt(i, m4.compose(st.p, q4.setFromAxisAngle(Y, st.yaw), sc.setScalar(pd.h)))
      pwA.setXYZW(i, st.ph, st.mv, pd.umb, pd.glow ? 1 : 0), pfA.setX(i, st.fade)
    })
    pedsM.instanceMatrix.needsUpdate = pwA.needsUpdate = pfA.needsUpdate = true
    knot.rotation.set(p * TAU, p * TAU * 2, 0)
    // the camera: across the street from the corner, a little above the crowd
    if (REC) (az.v = Math.sin(p * TAU) * 0.08), (az.h = Math.sin(p * TAU * 2) * 0.3)
    else if (!pointer.active) (az.v += (Math.sin(p * TAU) * 0.08 - az.v) * 0.05), (az.h += (Math.sin(p * TAU * 2) * 0.3 - az.h) * 0.05)
    else (az.v += (pointer.x * 0.38 - az.v) * 0.04), (az.h += (pointer.y * 2.6 - az.h) * 0.04)
    const R0 = 34 * Math.max(1, 0.9 / camera.aspect), a0 = 2.3 + az.v
    camera.position.set(target.x + Math.cos(a0) * R0, 6.2 + az.h + flash.value * 0.03, target.z + Math.sin(a0) * R0), camera.lookAt(target.x, target.y + az.h * 0.3, target.z)
    camera.updateMatrixWorld()
    // the mirror camera: the same view, from under the road
    rc.fov = camera.fov, (rc.aspect = camera.aspect), (rc.near = camera.near), (rc.far = camera.far), rc.updateProjectionMatrix()
    rc.position.set(camera.position.x, -camera.position.y, camera.position.z), rc.up.set(0, 1, 0)
    rc.lookAt(target.x, -(target.y + az.h * 0.3), target.z), rc.updateMatrixWorld()
    WU.rmat.value.copy(bias).multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse)
    const w = Math.max(256, Math.round(U.res.value.x / 2)), h = Math.max(256, Math.round(U.res.value.y / 2))
    if (reflRT.width !== w || reflRT.height !== h) reflRT.setSize(w, h)
    renderer.setRenderTarget(reflRT), renderer.render(scene, rc), renderer.setRenderTarget(null)
  }
}, { loop: LOOP, eye: [0, 4, 20], fog: 0.016, bloom: 0.5, blend: 3, drift: 0, parallax: 0, poster: 0.7 })
