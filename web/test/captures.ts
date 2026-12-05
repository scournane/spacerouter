// Runs the color tracker on the saved check photos and prints what it finds in each.
// Use it to tune protocol setup.colors on real frames: `npm run captures` (macOS, uses sips).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { findBlob, TRACK_WIDTH, type ColorSpec } from '../src/lib/track.ts'

const root = path.resolve(process.argv[2] ?? '../captures')
const protocol = JSON.parse(readFileSync(new URL('../../protocol/tourniquet.json', import.meta.url), 'utf8'))
const colors = protocol.setup.colors as Record<'wound' | 'hand', ColorSpec>

// sips writes a plain 24-bit BMP; turn it into RGBA.
function readBmp(file: string) {
  const b = readFileSync(file)
  const off = b.readUInt32LE(10), w = b.readInt32LE(18), hh = b.readInt32LE(22), bpp = b.readUInt16LE(28) / 8
  const h = Math.abs(hh)
  const stride = Math.ceil((w * bpp) / 4) * 4
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const row = hh < 0 ? y : h - 1 - y
    for (let x = 0; x < w; x++) {
      const p = off + row * stride + x * bpp
      rgba.set([b[p + 2], b[p + 1], b[p], 255], (y * w + x) * 4)
    }
  }
  return { rgba, w, h }
}

const jpegs = (dir: string): string[] =>
  readdirSync(dir).flatMap(f => {
    const p = path.join(dir, f)
    return statSync(p).isDirectory() ? jpegs(p) : /\.jpe?g$/i.test(f) ? [p] : []
  })

let files: string[] = []
try {
  files = jpegs(root).sort()
} catch {
  console.log(`No photos in ${root}`)
  process.exit(0)
}
const tmp = mkdtempSync(path.join(tmpdir(), 'track-'))
const fmt = (n: number) => n.toFixed(2)
for (const file of files) {
  const bmp = path.join(tmp, 'frame.bmp')
  execFileSync('sips', ['-Z', String(TRACK_WIDTH), '-s', 'format', 'bmp', file, '--out', bmp], { stdio: 'ignore' })
  const { rgba, w, h } = readBmp(bmp)
  const found = (['wound', 'hand'] as const).map(t => {
    if (!colors[t]) return `${t} off`
    const b = findBlob(rgba, w, h, colors[t])
    return `${t} ${b ? `at ${fmt((b.x0 + b.x1) / 2)},${fmt((b.y0 + b.y1) / 2)} box ${[b.x0, b.y0, b.x1, b.y1].map(fmt).join(',')}` : 'none'}`
  })
  console.log(`${path.relative(root, file).padEnd(48)} ${found.join('   ')}`)
}
rmSync(tmp, { recursive: true, force: true })
