// Builds the spikes: spikes/NN/x.js → spikes/NN/x.html, unpacked (dev-style), same page shell and stage as a real day.
//   node spikes/build.mjs 01        (add --watch to rebuild on save; add letters to build only those: node spikes/build.mjs 16 ac)
import * as esbuild from 'esbuild'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const d = String(process.argv[2] || 1).padStart(2, '0'), dir = `spikes/${d}`, watch = process.argv.includes('--watch')
const css = (await esbuild.transform(readFileSync('lib/style.css', 'utf8'), { loader: 'css', minify: true })).code.trim()
const only = process.argv.slice(3).find(a => /^[a-z]+$/.test(a)) // e.g. `node spikes/build.mjs 16 c` builds just c (others may be mid-edit)
const files = readdirSync(dir).filter(f => /^[a-z]\.js$/.test(f) && (!only || only.includes(f[0])))

const ctx = await esbuild.context({
  entryPoints: files.map(f => `${dir}/${f}`), outdir: dir, bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, logLevel: 'error',
  plugins: [{ name: 'html', setup: b => b.onEnd(r => {
    for (const f of r.outputFiles || []) {
      const x = f.path.match(/([a-z])\.js$/)[1]
      writeFileSync(`${dir}/${x}.html`, `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>spike ${d}${x}</title><style>${css}</style><body data-day=${d}><script>${f.text}</script></html>`)
      console.log(`  ${dir}/${x}.html`)
    }
  }) }],
})
watch ? (await ctx.watch(), console.log('watching…')) : (await ctx.rebuild(), await ctx.dispose())
