// Finds the prop's colored parts (red wound, glove) in a small copy of the camera frame.
// Pure functions over RGBA pixels, so they run in Node tests as well as the browser.

type Range = { hue: [number, number]; sat: [number, number]; val: [number, number] }

// hue in degrees (a range like [345, 15] wraps through red), sat and val from 0 to 1,
// area as fractions of the frame: blobs smaller or bigger than this are ignored.
// grow (optional): a looser color that only widens the outline of a blob already found,
// so the faint ends of a marker line count without letting skin start a blob of its own.
export type ColorSpec = Range & { area: [number, number]; grow?: Range }

// A found blob, as fractions of the frame from the top-left (same space as grabFrame and point).
export type Box = { x0: number; y0: number; x1: number; y1: number; area: number }

// Width of the copy the tracker samples. Small keeps it cheap at 10 frames a second.
export const TRACK_WIDTH = 160

// Ignore specks of a few pixels whatever the area setting says.
const MIN_PIXELS = 12
// A real target fills a fair part of its own box. Scattered noise that happens to touch doesn't.
const MIN_FILL = 0.2
// Hits this many pixels apart (at TRACK_WIDTH) join into one blob.
const MERGE = 1

export function matches(r: number, g: number, b: number, spec: Range): boolean {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (d === 0) return false
  const v = max / 255
  const s = d / max
  if (v < spec.val[0] || v > spec.val[1] || s < spec.sat[0] || s > spec.sat[1]) return false
  let h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  if (h < 0) h += 360
  const [lo, hi] = spec.hue
  return lo <= hi ? h >= lo && h <= hi : h >= lo || h <= hi
}

// Every connected patch of the spec's color that passes the size and fill checks, biggest first.
// Strokes a pixel or two apart (marker lines, tape seen past a strap) count as one patch.
export function findBlobs(rgba: ArrayLike<number>, w: number, h: number, spec: ColorSpec): Box[] {
  const n = w * h
  const hit = new Uint8Array(n)
  for (let i = 0, p = 0; i < n; i++, p += 4) if (matches(rgba[p], rgba[p + 1], rgba[p + 2], spec)) hit[i] = 1

  // Grow every hit by MERGE pixels so nearby strokes join. Only real hits count toward area.
  const r = Math.max(1, Math.round((MERGE * w) / TRACK_WIDTH))
  const mask = new Uint8Array(n)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!hit[y * w + x]) continue
      for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++)
        for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) mask[yy * w + xx] = 1
    }

  const minPx = Math.max(MIN_PIXELS, spec.area[0] * n)
  const maxPx = spec.area[1] * n
  const stack = new Int32Array(n)
  const blobs: (Box & { seeds: number[] })[] = []

  for (let start = 0; start < n; start++) {
    if (mask[start] !== 1) continue
    mask[start] = 2
    let top = 0
    stack[top++] = start
    let count = 0
    let grown = 0
    let minX = w, minY = h, maxX = -1, maxY = -1
    const seeds: number[] = []
    while (top) {
      const i = stack[--top]
      const x = i % w
      const y = (i - x) / w
      grown++
      if (hit[i]) {
        count++
        seeds.push(i)
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
      // 8 neighbours, so thin diagonal strips stay one blob.
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= w) continue
          const j = ny * w + nx
          if (mask[j] === 1) {
            mask[j] = 2
            stack[top++] = j
          }
        }
      }
    }
    if (count < minPx || count > maxPx) continue
    if (grown / ((maxX - minX + 1 + 2 * r) * (maxY - minY + 1 + 2 * r)) < MIN_FILL) continue
    blobs.push({ x0: minX, y0: minY, x1: maxX + 1, y1: maxY + 1, area: count / n, seeds })
  }

  // Widen each blob's outline through touching pixels of the looser color.
  if (spec.grow) {
    const seen = new Uint8Array(n)
    for (const b of blobs) {
      let top = 0
      for (const i of b.seeds) if (!seen[i]) (seen[i] = 1), (stack[top++] = i)
      while (top) {
        const i = stack[--top]
        const x = i % w
        const y = (i - x) / w
        if (x < b.x0) b.x0 = x
        if (x + 1 > b.x1) b.x1 = x + 1
        if (y < b.y0) b.y0 = y
        if (y + 1 > b.y1) b.y1 = y + 1
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue
            const j = ny * w + nx
            if (seen[j]) continue
            seen[j] = 1
            if (hit[j] || matches(rgba[j * 4], rgba[j * 4 + 1], rgba[j * 4 + 2], spec.grow)) stack[top++] = j
          }
      }
    }
  }

  return blobs
    .sort((a, b) => b.area - a.area)
    .map(b => ({ x0: b.x0 / w, y0: b.y0 / h, x1: b.x1 / w, y1: b.y1 / h, area: b.area }))
}

// The biggest blob, or null.
export function findBlob(rgba: ArrayLike<number>, w: number, h: number, spec: ColorSpec): Box | null {
  return findBlobs(rgba, w, h, spec)[0] ?? null
}

// The model's point is often a little off. If a red blob is near it, use the nearest one instead:
// its center as the point and its outline as the box. Otherwise null, so the model's answer stands.
export function snapToBlob(point: readonly [number, number], blobs: Box[], maxDist = 0.2) {
  let best: Box | null = null
  let bestDist = maxDist
  for (const b of blobs) {
    const d = Math.hypot((b.x0 + b.x1) / 2 - point[0], (b.y0 + b.y1) / 2 - point[1])
    if (d <= bestDist) (best = b), (bestDist = d)
  }
  if (!best) return null
  return {
    point: [(best.x0 + best.x1) / 2, (best.y0 + best.y1) / 2] as [number, number],
    box: [best.x0, best.y0, best.x1, best.y1] as [number, number, number, number],
  }
}

// A small copy of the whole camera frame, not cropped or mirrored: the same space as grabFrame.
export function sampleVideo(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
  if (!video.videoWidth) return null
  const w = TRACK_WIDTH
  const h = Math.round((w * video.videoHeight) / video.videoWidth)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  // Average pixels when shrinking, so thin red lines keep their color instead of turning to noise.
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(video, 0, 0, w, h)
  return { data: ctx.getImageData(0, 0, w, h).data, w, h }
}
