// Bundles every days/NN.js into ONE self-contained file: docs/NN.html (three.js + code + css inline, opens from file://).
// Also writes docs/index.html: the advent calendar, 24 doors, each locked until its date (open the page with ?all to see them all).
//   node scripts/build.mjs               esbuild → terser → deflate → base64, unpacked natively by the browser (~0.05s)
//   node scripts/build.mjs --roadroller  esbuild → terser → roadroller: ~30% smaller still, but ~6s black screen to decode
//   node scripts/build.mjs --watch       fast dev rebuilds, plain minified script
import * as esbuild from 'esbuild'
import { minify } from 'terser'
import { deflateRawSync, constants } from 'node:zlib'
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const watch = process.argv.includes('--watch'), rr = process.argv.includes('--roadroller')
const days = () => readdirSync('days').filter(f => /^\d+\.js$/.test(f)).map(f => f.slice(0, -3)).sort()
const css = (await esbuild.transform(readFileSync('lib/style.css', 'utf8'), { loader: 'css', minify: true })).code.trim()
const page = (title, body) => `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${title}</title><style>${css}</style>${body}</html>`
const draft = d => /go\(\s*['"]untitled['"]/.test(readFileSync(`days/${d}.js`, 'utf8')) // still titled 'untitled' → built, but kept out of the gallery
const kb = n => `${(n / 1024).toFixed(0)}K`

const pack = async js => {
  if (watch) return js
  js = (await minify(js, { ecma: 2020, compress: { passes: 2 }, mangle: true })).code // no `unsafe`: it breaks three's constructors
  if (rr) {
    const { Packer } = await import('roadroller'), p = new Packer([{ data: js, type: 'js', action: 'eval' }], {})
    await p.optimize(0)
    const { firstLine, secondLine } = p.makeDecoder()
    return firstLine + secondLine
  }
  const z = deflateRawSync(js, { level: 9, memLevel: 9, strategy: constants.Z_DEFAULT_STRATEGY }).toString('base64')
  return `fetch("data:;base64,${z}").then(r=>new Response(r.body.pipeThrough(new DecompressionStream("deflate-raw"))).text()).then(s=>(0,eval)(s))`
}

const write = async r => {
  if (r.errors.length) return
  mkdirSync('docs', { recursive: true })
  writeFileSync('docs/.nojekyll', '') // GitHub Pages: serve files as-is, no Jekyll
  for (const f of r.outputFiles) {
    const d = f.path.match(/(\d+)\.js$/)[1], html = page(`the long night ’26 · ${d}`, `<body data-day=${d}><script>${await pack(f.text)}</script>`)
    writeFileSync(`docs/${d}.html`, html)
    console.log(`  docs/${d}.html  ${kb(f.text.length)} → ${kb(html.length)}`)
  }
  // the calendar: 24 doors scattered as on a real one; a published day glows round its edge and shows its loop while the pointer is on it (click to open), a door stays shut until its date
  const have = new Set(days().filter(d => !draft(d))), pad = n => String(n).padStart(2, '0')
  const ORDER = [7, 19, 2, 13, 22, 5, 16, 10, 1, 24, 8, 20, 14, 3, 11, 18, 6, 23, 12, 4, 17, 9, 21, 15]
  const doors = ORDER.map(n => { const d = pad(n); return have.has(d)
    ? `<a class=door data-d=${n} href="${d}.html" style="--dl:${(-n * 0.77).toFixed(2)}s" aria-label="day ${n}"><video src="videos/${d}.mp4" preload=none muted loop playsinline onerror="this.remove()"></video><b>${d}</b></a>`
    : `<div class=door data-d=${n}><b>${d}</b></div>` }).join('')
  const lock = `const all=location.search.includes('all'),now=new Date();document.querySelectorAll('.door').forEach(e=>{if(!all&&now<new Date(2026,11,+e.dataset.d)){e.classList.add('locked'),e.removeAttribute('href'),e.querySelector('video')?.remove()}else if(e.tagName!=='A')e.classList.add('soon')})`
  // hover: the loop loads and plays, and fades in once it's actually playing; off, it fades and stops
  const peek = `document.querySelectorAll('a.door video').forEach(v=>{const a=v.parentNode;a.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')v.play().catch(()=>{})}),a.addEventListener('pointerleave',()=>{a.classList.remove('play'),setTimeout(()=>a.classList.contains('play')||v.pause(),600)}),v.addEventListener('playing',()=>a.matches(':hover')&&a.classList.add('play'))})`
  // the calendar fits the screen: try every column count, keep the one with the biggest square tiles; 6 per row whenever that is nearly as big
  const fit = `const g=document.querySelector('.grid'),h=g.querySelector('h1'),n=g.querySelectorAll('.door').length,px=v=>parseFloat(v)||0,f=()=>{const s=getComputedStyle(g),W=g.clientWidth-px(s.paddingLeft)-px(s.paddingRight),H=g.clientHeight-px(s.paddingTop)-px(s.paddingBottom)-h.offsetHeight-px(getComputedStyle(h).marginBottom)-2;let b=[0,6],six=0;for(let c=1;c<=n;c++){const r=Math.ceil(n/c),t=Math.min((W-(c-1)*2)/c,(H-(r-1)*2)/r);if(c===6)six=t;if(t>b[0]+.5||(Math.abs(t-b[0])<=.5&&Math.abs(c-6)<Math.abs(b[1]-6)))b=[t,c]}if(six>=b[0]*.8)b=[six,6];g.style.setProperty('--c',b[1]),g.style.setProperty('--s',Math.floor(b[0])+'px')};f(),addEventListener('resize',f)`
  writeFileSync('docs/index.html', page('the long night ’26', `<body><main class=grid><h1>the long night ’26 <span>an advent of light</span></h1>${doors}</main><script>${lock};${peek};${fit}</script>`))
  console.log(`✓ ${r.outputFiles.length} days → docs/   ${pathToFileURL('docs/index.html')}`)
}

const ctx = await esbuild.context({
  entryPoints: days().map(d => `days/${d}.js`),
  outdir: 'docs', bundle: true, minify: true, legalComments: 'none', format: 'iife', target: 'es2022', write: false, logLevel: 'error',
  plugins: [{ name: 'html', setup: b => b.onEnd(write) }],
})
watch ? (await ctx.watch(), console.log('watching… edit a day, then refresh its page')) : (await ctx.rebuild(), await ctx.dispose())
