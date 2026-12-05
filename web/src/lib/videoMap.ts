// Maps a point in the camera frame onto the element that shows it.
//
// The frame is what grabFrame sends: the full camera image, not cropped, not mirrored, with
// x and y as fractions from the top-left. The live video and the chat photos show that frame
// with object-cover (scaled to fill the box, overflow cut off evenly on both sides) and
// mirrored, so the crew sees themselves like in a mirror.
//
// Returns fractions of the box (0 to 1 when the point is on screen). A point that falls in the
// cropped-off part comes back outside 0..1.
export function frameToBox(
  [x, y]: readonly [number, number],
  frameW: number,
  frameH: number,
  boxW: number,
  boxH: number,
  mirror = true,
): [number, number] {
  if (!frameW || !frameH || !boxW || !boxH) return [mirror ? 1 - x : x, y]
  const scale = Math.max(boxW / frameW, boxH / frameH)
  const offX = (boxW - frameW * scale) / 2
  const offY = (boxH - frameH * scale) / 2
  const bx = (x * frameW * scale + offX) / boxW
  const by = (y * frameH * scale + offY) / boxH
  // The crop is centered, so mirroring the box is the same as mirroring the frame.
  return [mirror ? 1 - bx : bx, by]
}

export const onScreen = ([x, y]: readonly [number, number]) => x >= 0 && x <= 1 && y >= 0 && y <= 1

export type FrameBox = readonly [number, number, number, number]

// A ring on the point, big enough to circle the box [x1, y1, x2, y2] if there is one.
// x and y are fractions of the element; d is the ring's diameter as a fraction of the
// element's width, or null when there is no box to size it from.
export function ringAround(
  point: readonly [number, number],
  box: FrameBox | null | undefined,
  frameW: number,
  frameH: number,
  boxW: number,
  boxH: number,
  mirror = true,
) {
  const [x, y] = frameToBox(point, frameW, frameH, boxW, boxH, mirror)
  if (!box) return { x, y, d: null }
  const a = frameToBox([box[0], box[1]], frameW, frameH, boxW, boxH, mirror)
  const b = frameToBox([box[2], box[3]], frameW, frameH, boxW, boxH, mirror)
  return { x, y, d: Math.hypot((b[0] - a[0]) * boxW, (b[1] - a[1]) * boxH) / boxW }
}

// The same mapping for the live video element: its frame size and its box on the page.
export function frameToVideo(point: readonly [number, number], video: HTMLVideoElement, mirror = true) {
  return frameToBox(point, video.videoWidth, video.videoHeight, video.clientWidth, video.clientHeight, mirror)
}
