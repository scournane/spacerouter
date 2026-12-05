// Looping 3D how-to for one protocol step, drawn as a wireframe arm (View details in the feed).
// Loaded lazily, so three.js stays out of the main bundle. Units are centimetres.
import { useEffect, useRef, useState } from 'react'
import { Clock } from '@untitledui/icons'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { cn } from '@/lib/utils'
import type { VisualLabels } from '@/types'

type Size = 'small' | 'medium' | 'large'
type LabelKey = 'hand' | 'shoulder' | 'wound' | 'target' | 'time'

// len scales lengths, girth scales circumference, gap is wound edge to strap edge (2 to 3 in).
const SIZES: Record<Size, { name: string; len: number; girth: number; gap: number }> = {
  small: { name: 'Small', len: 0.86, girth: 0.84, gap: 5 },
  medium: { name: 'Medium', len: 1, girth: 1, gap: 6 },
  large: { name: 'Large', len: 1.12, girth: 1.18, gap: 7 },
}
const STRAP_W = 3.8 // a real tourniquet strap is about 1.5 in wide at every arm size
const LOOP = 5.2 // seconds, including the hold at the end
const END = 4 // any time after the last motion: the still end state

const WHITE = 0xf0f0fa
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const ease = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2)
const seg = (t: number, a: number, b: number) => ease(clamp01((t - a) / (b - a)))
const smooth = (a: number, b: number, v: number) => {
  const u = clamp01((v - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const lerp = (a: number, b: number, u: number) => a + (b - a) * u

// ---- Limb: a surface of revolution along X, drawn as rings and lengthwise lines ----

type Profile = { x: number; r: number; ring: boolean }[]

// Capsule profile: rounded cap, body sampled from rFn over [0, len], rounded cap.
function capsule(len: number, rFn: (x: number) => number, capEnd = 1): Profile {
  const p: Profile = []
  const r0 = rFn(0)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * (Math.PI / 2)
    p.push({ x: -r0 * Math.cos(a), r: r0 * Math.sin(a), ring: i === 3 })
  }
  const n = Math.max(8, Math.round(len / 0.6))
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * len
    p.push({ x, r: rFn(x), ring: i % 4 === 0 })
  }
  const r1 = rFn(len)
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2)
    p.push({ x: len + r1 * capEnd * Math.sin(a), r: r1 * Math.cos(a), ring: i === 3 })
  }
  return p
}

class Limb {
  group = new THREE.Group()
  private solid: THREE.BufferGeometry
  private hull: THREE.BufferGeometry
  private lines: THREE.BufferGeometry
  private base: { geo: THREE.BufferGeometry; x: Float32Array; r: Float32Array; c: Float32Array; s: Float32Array }[] = []

  constructor(
    profile: Profile,
    mats: Mats,
    { sy = 1, sz = 1, seg = 40, meridians = 12, outline = 0.22 }: { sy?: number; sz?: number; seg?: number; meridians?: number; outline?: number } = {},
  ) {
    // Hull profile: pushed out along the 2D normal so its back faces draw a clean silhouette.
    const hullProf = profile.map((p, i) => {
      const a = profile[Math.max(0, i - 1)]
      const b = profile[Math.min(profile.length - 1, i + 1)]
      const dx = b.x - a.x
      const dr = b.r - a.r
      const l = Math.hypot(dx, dr) || 1
      return { x: p.x - (dr / l) * outline, r: Math.max(0, p.r + (dx / l) * outline), ring: false }
    })
    this.solid = this.surface(profile, seg, sy, sz)
    this.hull = this.surface(hullProf, seg, sy, sz)

    // Lines sit a hair outside the surface so the black occluder never hides them.
    const xs: number[] = []
    const rs: number[] = []
    const cs: number[] = []
    const ss: number[] = []
    const add = (x: number, r: number, a: number) => {
      xs.push(x)
      rs.push(r * 1.004 + 0.02)
      cs.push(Math.cos(a) * sy)
      ss.push(Math.sin(a) * sz)
    }
    for (const p of profile) {
      if (!p.ring || p.r < 0.05) continue
      for (let j = 0; j < 64; j++) {
        add(p.x, p.r, (j / 64) * Math.PI * 2)
        add(p.x, p.r, ((j + 1) / 64) * Math.PI * 2)
      }
    }
    for (let k = 0; k < meridians; k++) {
      const a = (k / meridians) * Math.PI * 2
      for (let i = 0; i < profile.length - 1; i++) {
        add(profile[i].x, profile[i].r, a)
        add(profile[i + 1].x, profile[i + 1].r, a)
      }
    }
    this.lines = new THREE.BufferGeometry()
    this.lines.setAttribute('position', new THREE.BufferAttribute(new Float32Array(xs.length * 3), 3))
    this.base.push({ geo: this.lines, x: new Float32Array(xs), r: new Float32Array(rs), c: new Float32Array(cs), s: new Float32Array(ss) })
    this.pinch(() => 1)

    const solid = new THREE.Mesh(this.solid, mats.occluder)
    const hull = new THREE.Mesh(this.hull, mats.hull)
    const lines = new THREE.LineSegments(this.lines, mats.wire)
    solid.renderOrder = 0
    lines.renderOrder = 2
    this.group.add(solid, hull, lines)
  }

  private surface(profile: Profile, seg: number, sy: number, sz: number) {
    const n = profile.length
    const x = new Float32Array(n * seg)
    const r = new Float32Array(n * seg)
    const c = new Float32Array(n * seg)
    const s = new Float32Array(n * seg)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2
        const v = i * seg + j
        x[v] = profile[i].x
        r[v] = profile[i].r
        c[v] = Math.cos(a) * sy
        s[v] = Math.sin(a) * sz
      }
    const index: number[] = []
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < seg; j++) {
        const a = i * seg + j
        const b = i * seg + ((j + 1) % seg)
        const d = (i + 1) * seg + j
        const e = (i + 1) * seg + ((j + 1) % seg)
        index.push(a, b, d, b, e, d) // counter-clockwise from outside
      }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * seg * 3), 3))
    geo.setIndex(index)
    this.base.push({ geo, x, r, c, s })
    return geo
  }

  // Scale the radius along the limb: 1 everywhere except where the strap squeezes it.
  pinch(scale: (x: number) => number) {
    for (const b of this.base) {
      const pos = b.geo.getAttribute('position') as THREE.BufferAttribute
      const arr = pos.array as Float32Array
      for (let v = 0; v < b.x.length; v++) {
        const r = b.r[v] * scale(b.x[v])
        arr[v * 3] = b.x[v]
        arr[v * 3 + 1] = r * b.c[v]
        arr[v * 3 + 2] = r * b.s[v]
      }
      pos.needsUpdate = true
      b.geo.computeBoundingSphere()
    }
  }
}

type Mats = ReturnType<typeof makeMats>

function makeMats() {
  return {
    // Flat black body that hides the lines on the far side. No lights, no shading.
    occluder: new THREE.MeshBasicMaterial({ color: 0x000000, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    hull: new THREE.MeshBasicMaterial({ color: WHITE, side: THREE.BackSide }),
    wire: new THREE.LineBasicMaterial({ color: WHITE, transparent: true, opacity: 0.42, depthWrite: false }),
    ink: new THREE.LineBasicMaterial({ color: WHITE, transparent: true, depthWrite: false }),
    hatch: new THREE.LineBasicMaterial({ color: WHITE, transparent: true, depthWrite: false }),
    dash: new THREE.LineDashedMaterial({ color: WHITE, dashSize: 0.7, gapSize: 0.5, transparent: true, depthWrite: false }),
    strap: new THREE.MeshBasicMaterial({ color: WHITE, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    edge: new THREE.LineBasicMaterial({ color: 0x000000 }),
  }
}

// ---- The scene: arm, wound, strap, target, labels, loop ----

type Built = {
  root: THREE.Group
  update: (t: number) => Partial<Record<LabelKey, number>>
  anchors: Record<LabelKey, THREE.Object3D>
}

function buildArm(size: Size, side: 'left' | 'right', step: string, mats: Mats): Built {
  const { len, girth: g, gap } = SIZES[size]
  const U = 30 * len // upper arm
  const F = 26 * len // forearm
  const H = 18 * len // hand
  const BEND = 0.24 // elbow bend, radians

  const root = new THREE.Group()
  const arm = new THREE.Group()
  root.add(arm)

  // Forearm: elbow at x = 0, wrist at x = F.
  const foreR = (x: number) => {
    const u = x / F
    return g * (u < 0.18 ? lerp(4.0, 4.35, smooth(0, 0.18, u)) : lerp(4.35, 2.75, smooth(0.18, 1, u)))
  }
  const fore = new Limb(capsule(F, foreR, 0.5), mats)
  arm.add(fore.group)

  // Upper arm: built along +X, turned around so it runs from the elbow back to the shoulder.
  const upperR = (x: number) => g * lerp(4.2, 5.2, smooth(0, 1, x / U))
  const upper = new Limb(capsule(U, upperR), mats)
  upper.group.rotation.z = Math.PI - BEND // shoulder end rises a little
  arm.add(upper.group)

  // Hand: a flat mitten (like the glove on the prop) with a thumb toward the viewer.
  const handR = (x: number) => {
    const u = x / H
    return g * (u < 0.35 ? lerp(2.9, 4.3, smooth(0, 0.35, u)) : lerp(4.3, 3.6, smooth(0.35, 1, u)))
  }
  const hand = new Limb(capsule(H, handR, 0.6), mats, { sy: 0.38, meridians: 10 })
  hand.group.position.x = F + 0.6 * len
  arm.add(hand.group)
  const thumb = new Limb(capsule(6.5 * len, () => g * 1.15), mats, { meridians: 8 })
  thumb.group.position.set(F + 3.5 * len, 0, 2.6 * g)
  thumb.group.rotation.y = -0.65
  arm.add(thumb.group)

  // Wound on the forearm, far enough from the elbow that the strap never lands on the joint.
  const woundW = 3.5 * len
  const elbowClear = 4.5 * g
  const woundNear = Math.max(0.58 * F, elbowClear + STRAP_W + gap + 3) // elbow-side edge
  const woundFar = woundNear + woundW
  const strapAt = woundNear - gap - STRAP_W / 2 // strap centre when placed
  const strapFrom = woundNear + 0.4 // starts on the wound edge, then slides up

  const hatch = new THREE.Group()
  {
    const pts: number[] = []
    const lines = 44
    const steps = 6
    for (let k = 0; k < lines; k++) {
      const a0 = (k / lines) * Math.PI * 2
      for (let i = 0; i < steps; i++) {
        for (const u of [i / steps, (i + 1) / steps]) {
          const x = lerp(woundNear, woundFar, u)
          const a = a0 + u * 0.9
          const r = foreR(x) + 0.05
          pts.push(x, r * Math.cos(a), r * Math.sin(a))
        }
      }
    }
    for (const x of [woundNear, woundFar])
      for (let j = 0; j < 64; j++)
        for (const jj of [j, j + 1]) {
          const a = (jj / 64) * Math.PI * 2
          const r = foreR(x) + 0.06
          pts.push(x, r * Math.cos(a), r * Math.sin(a))
        }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    const m = new THREE.LineSegments(geo, mats.hatch)
    m.renderOrder = 3
    hatch.add(m)
  }
  arm.add(hatch)

  // Widest arm radius under the strap, so the band never cuts into the black body by accident.
  const bandR = (x: number) => Math.max(foreR(x - STRAP_W / 2), foreR(x), foreR(x + STRAP_W / 2))
  const squeeze = 0.16 // how far the sleeve pinches in, as a share of the radius

  // Strap: an open white band, plus the free end that gets pulled and then laid flat.
  const strapGeo = new THREE.CylinderGeometry(1, 1, STRAP_W, 64, 1, true)
  strapGeo.rotateZ(Math.PI / 2)
  const strap = new THREE.Mesh(strapGeo, mats.strap)
  strap.renderOrder = 1
  const tailPivot = new THREE.Group()
  const tailGeo = new THREE.BoxGeometry(STRAP_W * 0.8, 1, 0.14)
  tailGeo.translate(0, 0.5, 0)
  const tail = new THREE.Mesh(tailGeo, mats.strap)
  const tailEdges = new THREE.LineSegments(new THREE.EdgesGeometry(tailGeo), mats.edge)
  tailPivot.add(tail, tailEdges)
  arm.add(strap, tailPivot)

  // Target zone: dashed rings at both edges of where the strap belongs, joined top and bottom.
  const target = new THREE.Group()
  {
    const zr = bandR(strapAt) + 1.2 * g
    const x0 = strapAt - STRAP_W / 2 - 1
    const x1 = strapAt + STRAP_W / 2 + 1
    for (const x of [x0, x1]) {
      const pts: THREE.Vector3[] = []
      for (let j = 0; j <= 72; j++) {
        const a = (j / 72) * Math.PI * 2
        pts.push(new THREE.Vector3(x, zr * Math.cos(a), zr * Math.sin(a)))
      }
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mats.dash)
      l.computeLineDistances()
      target.add(l)
    }
    for (const y of [zr, -zr]) {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x0, y, 0), new THREE.Vector3(x1, y, 0)]), mats.dash)
      l.computeLineDistances()
      target.add(l)
    }
  }
  arm.add(target)

  // Dimension line from the wound edge to the strap edge, above the arm.
  const dim = new THREE.Group()
  const dimY = foreR(woundNear) + 3.2 * g
  {
    const a = strapAt + STRAP_W / 2
    const b = woundNear
    const pts = [a, dimY, 0, b, dimY, 0, a, dimY - 0.8, 0, a, dimY + 0.8, 0, b, dimY - 0.8, 0, b, dimY + 0.8, 0]
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    dim.add(new THREE.LineSegments(geo, mats.ink))
  }
  arm.add(dim)

  // Label anchors, in the arm's own space so they follow the mirror and the orbit.
  const anchor = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
    const o = new THREE.Object3D()
    o.position.set(x, y, z)
    parent.add(o)
    return o
  }
  const anchors: Record<LabelKey, THREE.Object3D> = {
    hand: anchor(hand.group, H * 0.75, -4.3 * g * 0.38 - 1),
    shoulder: anchor(upper.group, U, 5.4 * g),
    wound: anchor(arm, (woundNear + woundFar) / 2, foreR(woundFar) + 1.2),
    target: anchor(arm, (strapAt + STRAP_W / 2 + woundNear) / 2, dimY + 0.6),
    time: anchor(arm, strapAt, 0),
  }

  // Left arm: hand to the viewer's right, thumb toward the viewer. A right arm is its mirror image.
  if (side === 'right') root.scale.x = -1
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(arm)
  const c = box.getCenter(new THREE.Vector3())
  arm.position.sub(new THREE.Vector3(c.x * root.scale.x, c.y, c.z))

  const placeStrap = (x: number, tight: number) => {
    const r = lerp(bandR(x) + 0.9 * g, bandR(x) * (1 - squeeze) + 0.12, tight)
    strap.position.set(x, 0, 0)
    strap.scale.set(1, r, r)
    tailPivot.position.set(x, r, 0)
    return r
  }

  const update = (t: number): Partial<Record<LabelKey, number>> => {
    hatch.visible = true
    mats.hatch.opacity = 1
    strap.visible = tailPivot.visible = target.visible = dim.visible = false
    fore.pinch(() => 1)

    if (step === 'assess') {
      // The wound band draws in, then its label, then both ends of the arm.
      const w = seg(t, 0.2, 1.2)
      mats.hatch.opacity = w
      hatch.visible = w > 0
      return { wound: seg(t, 1.2, 1.8), hand: seg(t, 2.0, 2.7), shoulder: seg(t, 2.0, 2.7) }
    }

    if (step === 'place') {
      // The loose strap slides from the wound edge up to its spot above the wound.
      strap.visible = target.visible = true
      mats.dash.opacity = 1
      placeStrap(lerp(strapFrom, strapAt, seg(t, 0.5, 2.6)), 0)
      const d = seg(t, 2.6, 3.2)
      dim.visible = d > 0
      mats.ink.opacity = d
      return { hand: 1, shoulder: 1, target: d }
    }

    if (step === 'tighten') {
      // Pull: the band shrinks into the arm and the free end gets longer. Then it is laid flat.
      strap.visible = tailPivot.visible = true
      const pull = seg(t, 0.4, 2.0)
      const fasten = seg(t, 2.1, 2.8)
      const plateau = STRAP_W / 2
      fore.pinch(x => {
        const d = Math.abs(x - strapAt)
        return 1 - squeeze * pull * (1 - smooth(plateau, plateau + 2.2, d))
      })
      placeStrap(strapAt, pull)
      tailPivot.scale.y = lerp(lerp(1.6, 5, pull), 3, fasten) * g
      tailPivot.rotation.x = fasten * (Math.PI / 2)
      anchors.time.position.y = bandR(strapAt) + 1.5
      return { hand: 1, shoulder: 1, time: seg(t, 2.9, 3.4) }
    }
    return { hand: 1, shoulder: 1 }
  }

  return { root, update, anchors }
}

function disposeTree(o: THREE.Object3D) {
  o.traverse(c => {
    if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose()
  })
}

const LABEL_SIDE: Record<LabelKey, 'above' | 'below'> = { hand: 'below', shoulder: 'below', wound: 'above', target: 'above', time: 'above' }

class ArmScene {
  renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(28, 16 / 9, 1, 2000)
  private controls: OrbitControls
  private mats = makeMats()
  private built: Built | null = null
  private start = performance.now()
  private visible = false
  private resize: ResizeObserver
  private motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private onMotion = () => this.sync()
  private w = 1
  private h = 1
  private fitWidth = 1
  private host: HTMLDivElement
  private labels: Partial<Record<LabelKey, HTMLElement | null>>

  constructor(host: HTMLDivElement, labels: Partial<Record<LabelKey, HTMLElement | null>>) {
    this.host = host
    this.labels = labels
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setClearColor(0x000000, 1)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const canvas = this.renderer.domElement
    canvas.style.display = 'block'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    host.prepend(canvas)

    // Look from the front and a little above; drag to turn. No zoom or pan, so the feed still scrolls.
    this.camera.position.set(0, 0.75, 1)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableZoom = false
    this.controls.enablePan = false
    this.controls.addEventListener('change', () => {
      if (!this.animating()) this.render()
    })

    // Fit the camera to the Large arm, so the three sizes read as different sizes.
    const probe = buildArm('large', 'left', '', this.mats)
    const pb = new THREE.Box3().setFromObject(probe.root)
    this.fitWidth = pb.max.x - pb.min.x
    disposeTree(probe.root)

    this.resize = new ResizeObserver(() => this.layout())
    this.resize.observe(host)
    this.motion.addEventListener('change', this.onMotion)
    this.layout()
  }

  private animating() {
    return this.visible && !this.motion.matches
  }

  private layout() {
    this.w = Math.max(1, this.host.clientWidth)
    this.h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(this.w, this.h, false)
    this.camera.aspect = this.w / this.h
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect)
    const dist = (this.fitWidth * 0.52) / Math.tan(half)
    this.camera.position.copy(this.camera.position.clone().sub(this.controls.target).setLength(dist).add(this.controls.target))
    this.camera.updateProjectionMatrix()
    this.controls.update()
    this.render()
  }

  set(size: Size, side: 'left' | 'right', step: string) {
    if (this.built) {
      this.scene.remove(this.built.root)
      disposeTree(this.built.root)
    }
    this.built = buildArm(size, side, step, this.mats)
    this.scene.add(this.built.root)
    this.start = performance.now()
    this.render()
  }

  setVisible(v: boolean) {
    this.visible = v
    this.sync()
  }

  private sync() {
    this.renderer.setAnimationLoop(this.animating() ? () => this.render() : null)
    this.render()
  }

  render() {
    if (!this.built) return
    const t = this.motion.matches ? END : ((performance.now() - this.start) / 1000) % LOOP
    const shown = this.built.update(t)
    this.renderer.render(this.scene, this.camera)
    const v = new THREE.Vector3()
    for (const key of Object.keys(LABEL_SIDE) as LabelKey[]) {
      const el = this.labels[key]
      if (!el) continue
      const o = shown[key] ?? 0
      el.style.opacity = String(o)
      if (o <= 0) continue
      this.built.anchors[key].getWorldPosition(v).project(this.camera)
      // Keep the whole label inside the view, even when its anchor sits near the edge.
      const half = el.offsetWidth / 2 + 6
      const x = Math.min(this.w - half, Math.max(half, ((v.x + 1) / 2) * this.w))
      const y = ((1 - v.y) / 2) * this.h
      const dy = LABEL_SIDE[key] === 'above' ? 'calc(-100% - 6px)' : '6px'
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, ${dy})`
    }
  }

  dispose() {
    this.renderer.setAnimationLoop(null)
    this.resize.disconnect()
    this.motion.removeEventListener('change', this.onMotion)
    this.controls.dispose()
    if (this.built) disposeTree(this.built.root)
    for (const m of Object.values(this.mats)) m.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}

export default function Arm3D({
  stepId,
  caption,
  labels,
  side,
}: {
  stepId: string
  caption?: string
  labels: VisualLabels
  side: 'left' | 'right'
}) {
  const [size, setSize] = useState<Size>('medium')
  const [failed, setFailed] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<ArmScene | null>(null)
  const refs = useRef<Partial<Record<LabelKey, HTMLElement | null>>>({})

  useEffect(() => {
    const el = host.current
    if (!el) return
    let s: ArmScene
    try {
      s = new ArmScene(el, refs.current)
    } catch {
      setFailed(true)
      return
    }
    scene.current = s
    // Only draw while the view is on screen (the feed list scrolls, the panel slides away).
    const io = new IntersectionObserver(([e]) => s.setVisible(e.isIntersecting))
    io.observe(el)
    return () => {
      io.disconnect()
      s.dispose()
      scene.current = null
    }
  }, [])

  useEffect(() => {
    scene.current?.set(size, side, stepId)
  }, [size, side, stepId])

  const text: Record<LabelKey, string> = {
    hand: labels.hand_end,
    shoulder: labels.shoulder_end,
    wound: labels.wound,
    target: labels.target,
    time: labels.note_time,
  }

  return (
    <div className="mt-2">
      <div ref={host} className="relative aspect-video w-full cursor-grab touch-none overflow-hidden rounded-(--radius) border border-border bg-background active:cursor-grabbing">
        {/* Which arm, in the corner away from the shoulder. */}
        <span className={cn('label pointer-events-none absolute top-2 text-muted-foreground', side === 'right' ? 'left-2.5' : 'right-2.5')}>
          {side === 'right' ? labels.right_arm : labels.left_arm}
        </span>
        {(Object.keys(text) as LabelKey[]).map(key => (
          <span
            key={key}
            ref={el => {
              refs.current[key] = el
            }}
            className={cn(
              'label pointer-events-none absolute top-0 left-0 flex items-center gap-1.5 bg-background/80 px-1 leading-tight whitespace-nowrap opacity-0',
              key === 'target' && 'max-w-44 text-center whitespace-normal',
            )}
          >
            {key === 'time' && <Clock size={16} />}
            {text[key]}
          </span>
        ))}
        {failed && <span className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-muted-foreground">This screen can't show the 3D view.</span>}
      </div>
      {caption && <p className="mt-2 text-[15px] leading-relaxed">{caption}</p>}
      <div className="mt-2 flex gap-2" role="group" aria-label="Arm size">
        {(Object.keys(SIZES) as Size[]).map(k => (
          <button
            key={k}
            type="button"
            aria-pressed={size === k}
            onClick={() => setSize(k)}
            className={cn(
              'label rounded-full border px-3 py-1 transition-[border-color,color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground focus-visible:outline-solid',
              size === k ? 'border-foreground text-foreground' : 'border-faint text-muted-foreground hover:border-muted-foreground',
            )}
          >
            {SIZES[k].name}
          </button>
        ))}
      </div>
    </div>
  )
}
