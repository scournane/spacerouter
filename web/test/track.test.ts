// Run with `npm test`. Uses the colors in protocol/tourniquet.json, so it tests what the app runs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findBlob, findBlobs, snapToBlob, type ColorSpec } from '../src/lib/track.ts'
import { ringAround } from '../src/lib/videoMap.ts'

const protocol = JSON.parse(readFileSync(new URL('../../protocol/tourniquet.json', import.meta.url), 'utf8'))
const { wound } = protocol.setup.colors as { wound: ColorSpec }
// Glove tracking is off in the protocol until the real glove color is known; test the
// tracker with a blue nitrile glove so it is ready when a color is set.
const hand: ColorSpec = protocol.setup.colors.hand ?? { hue: [195, 235], sat: [0.4, 1], val: [0.3, 1], area: [0.004, 0.15] }

const W = 160
const H = 90
type RGB = [number, number, number]

function frame(bg: RGB) {
  const px = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i++) px.set([...bg, 255], i * 4)
  return px
}
function rect(px: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number, c: RGB) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set([...c, 255], (y * W + x) * 4)
}
function ellipse(px: Uint8ClampedArray, cx: number, cy: number, rx: number, ry: number, c: RGB) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) px.set([...c, 255], (y * W + x) * 4)
}

const WALL: RGB = [200, 200, 205]
const TAPE: RGB = [205, 25, 40]

test('finds a band of red tape where it is', () => {
  const px = frame(WALL)
  rect(px, 20, 40, 140, 62, [225, 205, 190]) // the sleeve
  rect(px, 70, 40, 78, 62, TAPE)
  const box = findBlob(px, W, H, wound)
  assert.ok(box)
  assert.deepEqual([box.x0, box.y0, box.x1, box.y1], [70 / W, 40 / H, 78 / W, 62 / H])
})

test('joins marker strokes a pixel apart into one wound', () => {
  const px = frame([230, 190, 170])
  for (let x = 60; x < 100; x += 4) rect(px, x, 40, x + 2, 48, TAPE) // stitches with 2 px gaps
  rect(px, 60, 43, 100, 45, TAPE)
  const box = findBlob(px, W, H, wound)
  assert.ok(box)
  assert.deepEqual([box.x0, box.x1], [60 / W, 100 / W])
})

// Face colors measured in captures/ (hue, sat, val): red but darker than tape, or leaning orange.
test('a face with rosy cheeks and lips is not a wound', () => {
  const px = frame(WALL)
  ellipse(px, 80, 45, 28, 36, [224, 172, 150]) // skin
  ellipse(px, 66, 52, 8, 6, [115, 46, 50]) // shadowed cheek, 356/0.60/0.45
  ellipse(px, 94, 52, 8, 6, [173, 75, 55]) // lit cheek, 10/0.68/0.68
  ellipse(px, 80, 66, 9, 4, [120, 42, 47]) // lips, 356/0.65/0.47
  ellipse(px, 72, 25, 7, 10, [115, 38, 29]) // shadowed knuckles, 6/0.75/0.45
  assert.equal(findBlob(px, W, H, wound), null)
  assert.equal(findBlob(px, W, H, hand), null)
})

test('specks and a whole red shirt are ignored', () => {
  const specks = frame(WALL)
  rect(specks, 10, 10, 12, 12, TAPE)
  rect(specks, 100, 70, 103, 72, TAPE)
  assert.equal(findBlob(specks, W, H, wound), null)
  const shirt = frame(TAPE)
  assert.equal(findBlob(shirt, W, H, wound), null)
})

test('red just past 0 degrees still counts (hue wraps)', () => {
  const px = frame(WALL)
  rect(px, 30, 30, 45, 50, [210, 30, 70]) // hue about 347
  assert.ok(findBlob(px, W, H, wound))
})

test('finds the placeholder blue glove', () => {
  const px = frame(WALL)
  rect(px, 120, 30, 145, 55, [70, 120, 210])
  const box = findBlob(px, W, H, hand)
  assert.ok(box)
  assert.deepEqual([box.x0, box.y0], [120 / W, 30 / H])
})

test('snaps the ring to the nearest red blob near the point, not to one far away', () => {
  const near = { x0: 0.5, y0: 0.5, x1: 0.6, y1: 0.54, area: 0.004 }
  const bigFar = { x0: 0.05, y0: 0.05, x1: 0.25, y1: 0.25, area: 0.04 }
  assert.deepEqual(snapToBlob([0.48, 0.45], [bigFar, near])?.point, [0.55, 0.52])
  assert.deepEqual(snapToBlob([0.48, 0.45], [bigFar, near])?.box, [0.5, 0.5, 0.6, 0.54])
  assert.equal(snapToBlob([0.9, 0.9], [bigFar, near]), null)
  assert.equal(snapToBlob([0.5, 0.5], []), null)
})

test('a faint end of a marker line widens the wound, but faint red alone is not one', () => {
  const faint: RGB = [190, 95, 80] // about 8/0.58/0.75: passes grow, not the strict color
  const px = frame([235, 215, 205])
  rect(px, 60, 40, 80, 46, TAPE)
  rect(px, 80, 40, 95, 46, faint)
  rect(px, 20, 70, 40, 76, faint) // faint red on its own
  const boxes = findBlobs(px, W, H, wound)
  assert.equal(boxes.length, 1)
  assert.deepEqual([boxes[0].x0, boxes[0].x1], [60 / W, 95 / W])
})

test('ring size comes from the box', () => {
  // A box 0.3 wide and 0.4 tall in a same-shape element: diagonal 0.5 of the width.
  const r = ringAround([0.5, 0.5], [0.35, 0.3, 0.65, 0.7], 100, 100, 100, 100)
  assert.ok(Math.abs((r.d ?? 0) - 0.5) < 1e-9)
  assert.equal(ringAround([0.5, 0.5], null, 100, 100, 100, 100).d, null)
})
