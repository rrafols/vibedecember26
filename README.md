# the long night ’26

An advent calendar of generative pieces made with [three.js](https://threejs.org) for December 2026, by **bp ^ fzn**: one door a day, from the 1st to the 24th.

Advent counts down through the darkest weeks of the year, and the solstice falls on the 21st. So the calendar is one arc: the night deepens until the 21st, then light returns through to first light on the 24th. Every entry follows the same three rules:

1. **Day N has exactly N lights.** One light on the 1st, twenty-four on the 24th: candles, sparks, stars, lanterns, fireflies. You can always count them, and the piece turns on them. (One exception, kept on purpose: the 2nd has three lanterns.)
2. **Every piece opens like a door.** It starts behind a frosted pane etched with its number. Click to open it from where you click, or wait and it melts open.
3. **The stage follows the calendar.** All entries share one stage (pale ink, bloom, film grain, vignette, camera drift, typography), and its palette is set by the date. See [The calendar](#the-calendar).

Every entry builds to **one self-contained HTML file**, with three.js, shaders, CSS and code all inline. Each file opens from disk with a double-click and works offline. Every entry also gets a frame-exact, seamlessly looping video.

`docs/index.html` is the calendar itself: 24 doors in scattered order, each locked until its date. Open it as `docs/index.html?all` to see every door.

## Entries

| | Day | Interaction |
|---|---|---|

## The calendar

The stage works out each day's palette from its number (`DAY`), blending between three moods:

| Day | Background | Ink | Accent (the lights) | Haze (the air) |
|---|---|---|---|---|
| 1, the aurora | teal-black `#04080a` | frost `#e6f2ec` | aurora green `#3dffb0` | pale lilac `#b9a8ff` |
| 21, the solstice | indigo-black `#020510` | cold lilac `#cfd8ff` | magenta `#c03cff` | pale green `#9fe8cf` |
| 24, first light | warm black `#0a0806` | warm white `#fff4e0` | gold `#ffcf70` | dawn rose `#ffb4c8` |

Days 1–21 move from the first mood to the second; days 22–24 move on to the third, through amber. The two aurora colours trade places: `accent` is for the lights, `haze` for what surrounds them (sky, smoke, fill light, shadows). Lights, bloom, shader uniforms (`U.ink`, `U.accent`, `U.haze`) and the CSS colours all follow it, so the thumbnails read as one gradient across the month.

## Getting started

Requirements:
- [Node.js](https://nodejs.org). The project was developed on Node 26; recent versions should work.
- [Google Chrome](https://www.google.com/chrome/), only for recording videos. The recorder drives the installed Chrome headless. ffmpeg is bundled through `ffmpeg-static`, so it doesn't need to be installed.

```sh
npm install
npm run new            # scaffold today's entry as days/NN.js and build it (or: npm run new -- 12)
npm run dev            # rebuild on every save; open docs/NN.html and refresh
npm run build          # build every entry to docs/NN.html, plus docs/index.html
npm run publish        # build, then record today's video → docs/videos/NN.mp4 + NN.jpg poster
npm run publish -- 3 7 --size 1080x1920 --fps 60 --seconds 20 --crf 22
```

Without a day number, `new` and `publish` use today's date. A new entry starts titled `'untitled'`, with N lights circling a stone as a placeholder; it's built but kept off the calendar until you give it a real title.

## Writing an entry

An entry is one file, `days/NN.js`:

```js
import { go, THREE, C, U, R, TAU, DAY, noise, pointer } from '../lib/stage.js'

go('title', ({ scene, camera, renderer }) => {
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 0), new THREE.MeshStandardMaterial({ color: C.ink, metalness: 1, roughness: 0.15 }))
  scene.add(mesh)
  return (t, p) => mesh.rotation.set(p * TAU, p * TAU * 2, 0) // t: seconds · p: 0→1 over one loop
}, { loop: 10, eye: [0, 0, 10], drift: 1, bloom: 0.9, fog: 0.045 })
```

`go(title, setup, options)` creates the shared stage, calls `setup` once, then calls the function it returns on every frame. The title appears in the label and the page title.

| Option | Default | Meaning |
|---|---|---|
| `loop` | `10` | Loop length in seconds; also the default video length |
| `eye` | `[0, 0, 10]` | Camera position; the camera always looks at the origin |
| `drift` | `1` | Strength of the slow camera drift and mouse parallax (`0` turns it off) |
| `bloom` | `0.9` | Bloom strength |
| `fog` | `0.045` | Exponential fog density |
| `blend` | `0` | Seconds of crossfade the recorder adds at the loop point. Use it for stateful simulations that can't loop on their own |
| `dpr` | `2` | Maximum pixel ratio when viewed live. Use `1` for heavy raymarched days so they stay smooth on high-density screens |
| `parallax` | `1` | How much the camera follows the mouse. Use `0` when the cursor is a tool, so what it points at stays put |
| `poster` | `0.5` | Where in the loop the recorder takes the still image, from `0` to `1`. Redo only the still with `node scripts/record.mjs 5 --poster` |
| `door` | `true` | The frosted advent door the piece opens behind. `false` skips it |

| Export | What it is |
|---|---|
| `THREE` | three.js |
| `C` | This day's palette as hex values: `bg`, `ink`, `accent`, `haze` (see [The calendar](#the-calendar)) |
| `DAY` | The day number, 1–24. Day N has exactly N lights |
| `U` | Shared shader uniforms: `time`, `phase`, `res`, `ink`, `accent`, `haze`. Pass them as `uniforms: U`, or spread them into your own: `{ ...U, mine: { value: 0 } }` |
| `R` | Seeded random: `R()` gives [0,1), `R(a)` gives [0,a), `R(a, b)` gives [a,b) |
| `noise` | GLSL 3D simplex noise, `snoise(vec3)`; prepend it to a shader string |
| `TAU` | 2π |
| `raymarch(fragmentShader, uniforms)` | A full-screen quad for raymarched scenes. The fragment shader gets `varying vec3 vRay` (the world-space view ray) and `cameraPosition`; discarded pixels show the stage background. |
| `pointer` | The mouse in normalized device coordinates, for `raycaster.setFromCamera(pointer, camera)`. `pointer.active` turns true once the mouse moves; it never does while recording |

### Rules for perfect loops

- **Animate with the phase**: `p` in JavaScript, `phase` in GLSL. Use only whole cycles per loop, such as `sin(p * TAU * n)` or a circle through noise space. The default video is exactly one loop long, so it repeats without a seam.
- **Use `R`, never `Math.random`, `Date` or `performance.now`**, so every render, live or recorded, is identical.
- **Simulations are the exception.** A day that carries state from frame to frame can't return exactly to its first frame. Set `blend` and the recorder renders past the loop and crossfades the end into the start.
- **Guard against NaN in shaders.** `pow()` of a negative number is NaN, and bloom smears a single NaN pixel over the whole frame, which turns it black. Clamp first, and write squares as `x * x`.
- **Keep interaction additive.** Mouse effects only apply when `pointer.active` is true, so recordings are unaffected.

## How it works

### Build

`scripts/build.mjs` turns each `days/NN.js` into a standalone `docs/NN.html`:

1. **esbuild** bundles the entry with the shared stage and only the parts of three.js it uses.
2. **Terser** minifies it with safe settings. Its `unsafe` options break three.js.
3. The result is deflated at maximum compression and inlined as base64. The browser's built-in `DecompressionStream` unpacks it in about 50 ms.

That takes an entry from about 760 KB to about 250 KB.

`npm run build -- --roadroller` packs with [Roadroller](https://github.com/lifthrasiir/roadroller) instead. That gets an entry down to about 175 KB, but unpacking takes several seconds on every page load and packing takes about 25 s per entry. It's best kept for size-limited submissions. `npm run dev` skips packing entirely, so rebuilds stay instant.

### Recording

`scripts/record.mjs` opens `docs/NN.html?record` in headless Chrome. In record mode the page doesn't animate in real time. Instead, it exposes `window.__frame(t)`, and the recorder renders each frame at an exact time step, so heavy scenes never drop frames. It captures every frame and pipes it to ffmpeg (H.264, `yuv420p`, `+faststart`). The advent door is part of the recording: it opens over the first 2.6 s and frosts over again in the last 2.6 s, so the loop stays seamless. It also saves a poster image, taken from the middle of the loop unless the day sets `poster`.

Recording options:

| Option | Default | Meaning |
|---|---|---|
| `--size` | `1080x1080` | Output size, for example `1080x1920` for vertical video |
| `--fps` | `60` | Frame rate |
| `--seconds` | one loop | Duration |
| `--crf` | `22` | x264 quality. Higher values give smaller files; detailed scenes with grain compress poorly, so 26–28 suits web copies |
| `--poster` | off | Only redo the poster image (`docs/videos/NN.jpg`), at the day's `poster` point; no video |

Recording has been tested on macOS. The browser flags request Metal for GPU rendering; on other platforms Chrome should fall back to its default backend.

## Project layout

```
days/       one file per entry (NN.js)
lib/        shared stage: renderer, post-processing, the calendar's palette, the door, noise, label styles
scripts/    build, record and scaffold scripts
docs/       generated output, published by GitHub Pages: NN.html, index.html (the calendar), videos/
```

`docs/` is generated, so make changes in `days/`, `lib/` or `scripts/` and rebuild.

## License

[Apache License 2.0](LICENSE)
