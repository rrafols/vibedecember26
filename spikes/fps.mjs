// Times built pages live in headless Chrome (1920×1080, no vsync): median and 90th-percentile frame time.
//   node spikes/fps.mjs <page.html>...
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
const puppeteer = createRequire(import.meta.url)('puppeteer-core')
const wait = ms => new Promise(r => setTimeout(r, ms))
const b = await puppeteer.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
for (const f of process.argv.slice(2)) {
  const p = await b.newPage()
  await p.setViewport({ width: 1920, height: 1080 })
  await p.goto(pathToFileURL(f).href), await wait(5000)
  const ms = await p.evaluate(() => new Promise(res => { const t = []; let last = performance.now(); const tick = now => { t.push(now - last), (last = now), t.length < 240 ? requestAnimationFrame(tick) : res(t) }; requestAnimationFrame(tick) }))
  ms.sort((a, c) => a - c)
  console.log(f.split('/').pop(), `median ${ms[120].toFixed(1)} ms (${(1000 / ms[120]).toFixed(0)} fps)  p90 ${ms[216].toFixed(1)} ms`)
  await p.close()
}
await b.close()
