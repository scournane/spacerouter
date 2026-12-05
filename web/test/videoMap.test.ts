// Run with `npm test` (Node 22.18+ runs TypeScript directly).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frameToBox, onScreen } from '../src/lib/videoMap.ts'

const near = (a: number[], b: number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} vs ${b}`))

test('same aspect: only the mirror changes x', () => {
  near(frameToBox([0.25, 0.4], 1280, 720, 1600, 900), [0.75, 0.4])
  near(frameToBox([0.25, 0.4], 1280, 720, 1600, 900, false), [0.25, 0.4])
})

test('4:3 frame in a 16:9 box crops top and bottom', () => {
  // Shown at 1600x1200, so 150 px are cut off the top and the bottom.
  near(frameToBox([0.25, 0.5], 640, 480, 1600, 900, false), [0.25, 0.5])
  near(frameToBox([0.25, 0.8], 640, 480, 1600, 900), [0.75, (0.8 * 1200 - 150) / 900])
  assert.equal(onScreen(frameToBox([0.5, 0.05], 640, 480, 1600, 900)), false)
})

test('16:9 frame in a square box crops the sides', () => {
  // Shown at 1600x900, so 350 px are cut off each side.
  near(frameToBox([0.25, 0.5], 1280, 720, 900, 900, false), [50 / 900, 0.5])
  near(frameToBox([0.25, 0.5], 1280, 720, 900, 900), [1 - 50 / 900, 0.5])
  assert.equal(onScreen(frameToBox([0.1, 0.5], 1280, 720, 900, 900)), false)
})
