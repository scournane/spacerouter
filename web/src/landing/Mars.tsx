// The landing's Mars: one fixed full-screen canvas behind the story. Each section ([data-scene])
// has a pose (where the planet sits, how big, which longitude faces us), and scrolling eases
// between them. Loaded lazily so three.js stays out of the landing's first chunk.
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { bakeFragment, bakeVertex, planetFragment, planetVertex, starFragment, starVertex } from './marsShaders'

// x, y: planet centre as a fraction of the viewport. d: diameter over viewport height.
// lon: east longitude facing the viewer. tilt: north pole toward the viewer, radians.
// drift: degrees turned while a pinned section is scrolled through.
type Pose = { x: number; y: number; d: number; lon: number; tilt: number; drift?: number }
const POSES: Record<string, Pose> = {
  hero: { x: 0.7, y: 0.52, d: 0.84, lon: -95, tilt: 0.32 },
  how: { x: 0.74, y: 0.5, d: 0.7, lon: -150, tilt: 0.12 },
  routing: { x: 1.0, y: 0.5, d: 1.28, lon: 150, tilt: 0.05, drift: -40 },
  earth: { x: 0.75, y: 0.5, d: 0.58, lon: 70, tilt: -0.42 },
  closing: { x: 0.7, y: 0.52, d: 0.84, lon: -20, tilt: 0.25 },
}
// With reduced motion Mars holds one pose for the whole page, far enough right to clear the diagram.
const STILL: Pose = { x: 0.86, y: 0.5, d: 0.86, lon: -95, tilt: 0.32 }
const NARROW = 900 // below this width Mars sits above and behind the text

const FOV = 20
const DIST = 12
const SPIN = 0.4 // degrees per second, so the planet is never quite still
const BAKE_W = 4096
const STRIP = 128 // rows baked per frame, so the bake never stalls the page

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (v: number) => v * v * (3 - 2 * v)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

type Range = { pose: Pose; start: number; end: number }

function measure(): Range[] {
  const vh = window.innerHeight
  return [...document.querySelectorAll<HTMLElement>('[data-scene]')].map(el => {
    const start = el.getBoundingClientRect().top + window.scrollY
    return { pose: POSES[el.dataset.scene ?? 'hero'] ?? POSES.hero, start, end: start + Math.max(0, el.offsetHeight - vh) }
  })
}

// Where the story is at this scroll position, as a blended pose.
function poseAt(ranges: Range[], y: number): Pose {
  if (!ranges.length) return POSES.hero
  const inside = (r: Range) => ({ ...r.pose, lon: r.pose.lon + (r.pose.drift ?? 0) * clamp01((y - r.start) / Math.max(1, r.end - r.start)) })
  if (y <= ranges[0].start) return inside(ranges[0])
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i]
    if (y <= r.end) return inside(r)
    const next = ranges[i + 1]
    if (next && y < next.start) {
      const a = inside(r)
      const b = inside(next)
      const t = smooth(clamp01((y - r.end) / Math.max(1, next.start - r.end)))
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), d: lerp(a.d, b.d, t), lon: lerp(a.lon, b.lon, t), tilt: lerp(a.tilt, b.tilt, t) }
    }
  }
  return inside(ranges[ranges.length - 1])
}

function makeStars(): THREE.Points {
  const n = 900
  const pos = new Float32Array(n * 3)
  const size = new Float32Array(n)
  const bright = new Float32Array(n)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (rnd() - 0.5) * 70
    pos[i * 3 + 1] = (rnd() - 0.5) * 50
    pos[i * 3 + 2] = -30 - rnd() * 10
    size[i] = 1 + rnd() * rnd() * 1.6
    bright[i] = 0.12 + Math.pow(rnd(), 3) * 0.55
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1))
  geo.setAttribute('aBright', new THREE.BufferAttribute(bright, 1))
  const mat = new THREE.ShaderMaterial({ vertexShader: starVertex, fragmentShader: starFragment, uniforms: { uPixelRatio: { value: 1 } }, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending })
  return new THREE.Points(geo, mat)
}

export default function Mars() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    } catch {
      return // no WebGL: the page reads fine without the planet
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--background').trim() || '#000'
    const sky = new THREE.Color(bg)
    renderer.setClearColor(sky)
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
    renderer.setPixelRatio(pixelRatio)

    // Bake targets. Normals want more than 8 bits; fall back to 8-bit with encoding if needed.
    const ext = renderer.extensions
    const halfFloat = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float')
    const w = Math.min(BAKE_W, renderer.capabilities.maxTextureSize)
    const h = w / 2
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    const target = (type: THREE.TextureDataType) => {
      const rt = new THREE.WebGLRenderTarget(w, h, {
        type, depthBuffer: false, generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping,
      })
      rt.texture.anisotropy = anisotropy
      return rt
    }
    const albedoRT = target(THREE.UnsignedByteType)
    const normalRT = target(halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType)
    const encode = halfFloat ? 0 : 1

    const bakeMat = new THREE.ShaderMaterial({
      vertexShader: bakeVertex, fragmentShader: bakeFragment,
      uniforms: { uMode: { value: 0 }, uEps: { value: (Math.PI * 2) / w }, uEncode: { value: encode } },
      depthTest: false, depthWrite: false,
    })
    const bakeScene = new THREE.Scene()
    bakeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bakeMat))
    const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100)
    camera.position.set(0, 0, DIST)
    const stars = makeStars()
    scene.add(stars)
    const tiltGroup = new THREE.Group()
    const planetMat = new THREE.ShaderMaterial({
      vertexShader: planetVertex, fragmentShader: planetFragment,
      uniforms: {
        uAlbedo: { value: albedoRT.texture }, uNormal: { value: normalRT.texture }, uEncode: { value: encode },
        uSun: { value: new THREE.Vector3(-0.85, 0.32, 0.55) }, uExposure: { value: 1.45 },
        uSky: { value: new THREE.Vector3().fromArray(sky.clone().convertLinearToSRGB().toArray()) },
      },
    })
    const planet = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128), planetMat)
    tiltGroup.rotation.z = -0.32 // a little axial lean reads more like a photograph
    tiltGroup.add(planet)
    scene.add(tiltGroup)

    let vw = 0
    let vh = 0
    let ranges: Range[] = []
    const resize = () => {
      vw = window.innerWidth
      vh = window.innerHeight
      renderer.setSize(vw, vh, false)
      camera.aspect = vw / vh
      camera.updateProjectionMatrix()
      ;(stars.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value = pixelRatio
      ranges = measure()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(document.body)
    window.addEventListener('resize', resize)

    // Current pose eases toward the scroll pose, so even a jumpy wheel gives smooth motion.
    let cur = poseAt(ranges, window.scrollY)
    let spin = 0
    const place = (p: Pose) => {
      const halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * DIST
      const toWorld = (halfH * 2) / vh
      let { x, y, d } = p
      if (vw < NARROW) {
        x = 0.5
        y = 0.3
        d = Math.min((vw * 0.95) / vh, 0.62)
      }
      tiltGroup.position.set((x - 0.5) * vw * toWorld, (0.5 - y) * vh * toWorld, 0)
      tiltGroup.scale.setScalar((d * vh * toWorld) / 2)
      tiltGroup.rotation.x = p.tilt
      planet.rotation.y = -Math.PI / 2 - THREE.MathUtils.degToRad(p.lon + spin)
      stars.position.y = (window.scrollY / Math.max(1, document.documentElement.scrollHeight)) * 3
    }

    let bakeRow = 0
    const bakeStep = () => {
      const rows = Math.min(STRIP, h - bakeRow)
      for (const [mode, rt] of [[0, albedoRT], [1, normalRT]] as const) {
        bakeMat.uniforms.uMode.value = mode
        rt.scissor.set(0, bakeRow, w, rows)
        rt.scissorTest = true
        renderer.setRenderTarget(rt)
        renderer.render(bakeScene, bakeCam)
      }
      renderer.setRenderTarget(null)
      bakeRow += rows
      return bakeRow >= h
    }

    let raf = 0
    let last = performance.now()
    let baked = false
    const frame = (now: number) => {
      raf = 0
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (!baked) {
        baked = bakeStep()
        if (baked) {
          bakeScene.children[0].removeFromParent()
          bakeMat.dispose()
          setReady(true)
        } else {
          raf = requestAnimationFrame(frame)
          return
        }
      }
      if (still.matches) {
        place(STILL)
        renderer.render(scene, camera)
        return // one frame; redrawn only on resize
      }
      spin += SPIN * dt
      const target = poseAt(ranges, window.scrollY)
      const k = 1 - Math.exp(-dt * 5)
      cur = {
        x: lerp(cur.x, target.x, k), y: lerp(cur.y, target.y, k), d: lerp(cur.d, target.d, k),
        lon: lerp(cur.lon, target.lon, k), tilt: lerp(cur.tilt, target.tilt, k),
      }
      place(cur)
      renderer.render(scene, camera)
      raf = requestAnimationFrame(frame)
    }
    const start = () => {
      if (!raf && !document.hidden) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }
    const stop = () => {
      cancelAnimationFrame(raf)
      raf = 0
    }
    const onVisibility = () => (document.hidden ? stop() : start())
    const onResizeStill = () => still.matches && baked && start()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('resize', onResizeStill)
    still.addEventListener('change', start)
    start()

    return () => {
      stop()
      ro.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('resize', onResizeStill)
      document.removeEventListener('visibilitychange', onVisibility)
      still.removeEventListener('change', start)
      albedoRT.dispose()
      normalRT.dispose()
      bakeMat.dispose()
      planet.geometry.dispose()
      planetMat.dispose()
      stars.geometry.dispose()
      ;(stars.material as THREE.Material).dispose()
      renderer.dispose()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="landing-mars pointer-events-none fixed inset-0 z-0 h-full w-full transition-opacity duration-[1600ms] ease-out"
      style={{ opacity: ready ? undefined : 0 }}
    />
  )
}
