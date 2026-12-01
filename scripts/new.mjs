// Scaffold a day, then build:  npm run new  (today)   ·   npm run new -- 12
import { existsSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const d = String(process.argv[2] || new Date().getDate()).padStart(2, '0'), f = `days/${d}.js`
if (existsSync(f)) console.log(`✗ ${f} already exists`), process.exit(1)

writeFileSync(f, `import { go, THREE, C, U, R, TAU, DAY } from '../lib/stage.js'

// day N has exactly N lights: here, N lights circling a dark stone (replace with the day's own piece)
go('untitled', ({ scene }) => {
  scene.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 0), new THREE.MeshStandardMaterial({ color: C.ink, metalness: 1, roughness: 0.15 })))
  const lights = Array.from({ length: DAY }, () => scene.add(new THREE.Mesh(new THREE.SphereGeometry(0.05), new THREE.MeshBasicMaterial({ color: C.accent }))).children.at(-1))
  return (t, p) => lights.forEach((m, i) => m.position.setFromCylindricalCoords(2.2, p * TAU + (i / DAY) * TAU, Math.sin(p * TAU * 2 + i) * 0.4)) // p (0→1 per loop): seamless video
})
`)
console.log(`✓ ${f}  →  docs/${d}.html`)
execFileSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit' }) // built here, not chained in package.json: npm hands `-- 12` to the last command
