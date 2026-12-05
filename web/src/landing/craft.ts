// The crew's ship as a hairline wireframe: habitat module, docking node, truss, two pairs of
// solar arrays and a dish antenna for the Earth link. About 6 units across, centred on the origin.
import * as THREE from 'three'

type V = [number, number, number]

export function craftGeometry(): THREE.BufferGeometry {
  const v: number[] = []
  const seg = (a: V, b: V) => v.push(...a, ...b)
  // A ring around the x axis at x, radius r.
  const ringX = (x: number, r: number, n = 32) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const b = ((i + 1) / n) * Math.PI * 2
      seg([x, Math.cos(a) * r, Math.sin(a) * r], [x, Math.cos(b) * r, Math.sin(b) * r])
    }
  }
  // A ring around the y axis at height y, radius r, centred on (cx, cz).
  const ringY = (cx: number, y: number, cz: number, r: number, n = 28) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const b = ((i + 1) / n) * Math.PI * 2
      seg([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], [cx + Math.cos(b) * r, y, cz + Math.sin(b) * r])
    }
  }

  // Habitat module with rounded ends.
  const R = 0.46
  for (let x = -1.2; x <= 1.21; x += 0.4) ringX(x, R)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    seg([-1.2, c * R, s * R], [1.2, c * R, s * R])
    seg([1.2, c * R, s * R], [1.36, c * R * 0.68, s * R * 0.68])
    seg([-1.2, c * R, s * R], [-1.36, c * R * 0.68, s * R * 0.68])
  }
  ringX(1.36, R * 0.68)
  ringX(-1.36, R * 0.68)
  // Docking node.
  ringX(1.36, 0.2, 20)
  ringX(1.8, 0.2, 20)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    seg([1.36, Math.cos(a) * 0.2, Math.sin(a) * 0.2], [1.8, Math.cos(a) * 0.2, Math.sin(a) * 0.2])
  }

  // Truss across the module, with zigzag bracing.
  const T = 3.1
  for (const x of [-0.14, 0.14]) {
    seg([x, 0, -T], [x, 0, -R])
    seg([x, 0, R], [x, 0, T])
  }
  for (let z = R; z < T - 0.01; z += 0.3) {
    for (const sz of [-1, 1]) seg([-0.14, 0, sz * z], [0.14, 0, sz * Math.min(T, z + 0.3)])
  }

  // Solar arrays: two panels per side, gridded.
  const panel = (x0: number, x1: number, z0: number, z1: number) => {
    for (let i = 0; i <= 3; i++) {
      const x = x0 + ((x1 - x0) * i) / 3
      seg([x, 0, z0], [x, 0, z1])
    }
    for (let i = 0; i <= 6; i++) {
      const z = z0 + ((z1 - z0) * i) / 6
      seg([x0, 0, z], [x1, 0, z])
    }
  }
  for (const sz of [-1, 1]) {
    panel(0.2, 0.95, sz * 0.9, sz * T)
    panel(-0.95, -0.2, sz * 0.9, sz * T)
  }

  // Dish antenna on a boom, pointing up and out.
  const cx = -0.8
  const base = R
  const top = 1.15
  seg([cx, base, 0], [cx, top, 0])
  const rings = [0.14, 0.3, 0.46, 0.6]
  rings.forEach(r => ringY(cx, top + 0.28 * (r / 0.6) ** 2, 0, r))
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    let prev: V = [cx, top, 0]
    for (const r of rings) {
      const p: V = [cx + Math.cos(a) * r, top + 0.28 * (r / 0.6) ** 2, Math.sin(a) * r]
      seg(prev, p)
      prev = p
    }
  }
  seg([cx, top, 0], [cx, top + 0.55, 0])

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  return geo
}
