// Renders stills of built pages headless, to check a spike or a day without opening a browser.
//   node spikes/shot.mjs <out dir> <page.html>... [--at 0.3,0.6] [--size 900]
// Each page is driven frame by frame in record mode (half a second of frames before each still, so simulations settle a
// little), and saved as <out>/<name>-<t>.png. Errors from the page (shader compile failures and the like) are printed.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
const puppeteer = createRequire(import.meta.url)('puppeteer-core')
const { values: o, positionals: [out, ...files] } = parseArgs({ allowPositionals: true, options: { at: { type: 'string', default: '0.3,0.6' }, size: { type: 'string', default: '900' } } })
mkdirSync(out, { recursive: true })
const b = await puppeteer.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] })
for (const f of files) {
  const p = await b.newPage(), n = basename(f, '.html')
  p.on('pageerror', e => console.error(n, e.message)), p.on('console', m => m.type() === 'error' && console.error(n, m.text().slice(0, 800)))
  await p.setViewport({ width: +o.size, height: +o.size })
  await p.goto(pathToFileURL(f) + '?record'), await p.waitForFunction('window.__ready', { timeout: 60000 })
  const L = await p.evaluate('window.__loop')
  for (const t of o.at.split(',').map(Number)) {
    for (let i = 0; i <= 30; i++) await p.evaluate(x => window.__frame(x), t * L - 0.5 + i / 60)
    await p.screenshot({ path: `${out}/${n}-${t}.png` })
  }
  await p.close()
}
await b.close()
