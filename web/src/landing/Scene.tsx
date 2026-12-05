// The landing's 3D layer: one transparent canvas between the section bands and the text. It holds
// Mars (hero), the crew's ship (how it works) and a small Mars with the ship (Earth link). Each
// keeps its place (scenes.ts). Mars turns as you scroll (and drifts slowly at rest); the scenes
// hand over between sections. Loaded lazily so three.js stays out of the landing's first chunk.
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { craftGeometry } from './craft'
import { bakeFragment, bakeVertex, planetFragment, planetVertex, starFragment, starVertex } from './marsShaders'
import { placeFor, SCENES, type Item, type Mix } from './scenes'

const FOV = 20
const DIST = 12
const SPIN = 0.5 // degrees per second of idle drift
const SCROLL_SPIN = 40 // degrees per screen of scroll
const BAKE_W = 4096
const STRIP = 128 // rows baked per frame, so the bake never stalls the page
const CRAFT_SPAN = 6.2 // the ship model's width in its own units

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (v: number) => v * v * (3 - 2 * v)
const NONE: Mix = { mars: 0, craft: 0, small: 0, stars: 0 }
const mixLerp = (a: Mix, b: Mix, t: number): Mix => ({
  mars: a.mars + (b.mars - a.mars) * t,
  craft: a.craft + (b.craft - a.craft) * t,
  small: a.small + (b.small - a.small) * t,
  stars: a.stars + (b.stars - a.stars) * t,
})
// Scroll crossfade: what is leaving fades over the first 60% of the way to the next section,
// what is arriving over the last 60%, so the two scenes barely overlap.
const crossfade = (a: Mix, b: Mix, t: number): Mix => {
  const out = smooth(clamp01(t / 0.6))
  const inn = smooth(clamp01((t - 0.4) / 0.6))
  const ch = (x: number, y: number) => x + (y - x) * (y > x ? inn : out)
  return { mars: ch(a.mars, b.mars), craft: ch(a.craft, b.craft), small: ch(a.small, b.small), stars: ch(a.stars, b.stars) }
}

type Range = { mix: Mix; start: number; end: number }

function measure(): Range[] {
  const vh = window.innerHeight
  return [...document.querySelectorAll<HTMLElement>('[data-scene]')].map(el => {
    const start = el.getBoundingClientRect().top + window.scrollY
    return { mix: SCENES[el.dataset.scene ?? ''] ?? NONE, start, end: start + Math.max(0, el.offsetHeight - vh) }
  })
}

// Which visuals show at this scroll position, crossfading between sections. `snap` skips the
// fade (reduced motion).
function mixAt(ranges: Range[], y: number, snap: boolean): Mix {
  if (!ranges.length) return SCENES.hero
  if (y <= ranges[0].start) return ranges[0].mix
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i]
    if (y <= r.end) return r.mix
    const next = ranges[i + 1]
    if (next && y < next.start) {
      const t = (y - r.end) / Math.max(1, next.start - r.end)
      if (snap) return t < 0.5 ? r.mix : next.mix
      return crossfade(r.mix, next.mix, t)
    }
  }
  return ranges[ranges.length - 1].mix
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
  const mat = new THREE.ShaderMaterial({
    vertexShader: starVertex, fragmentShader: starFragment,
    uniforms: { uPixelRatio: { value: 1 }, uOpacity: { value: 1 } },
    depthWrite: false, transparent: true,
  })
  return new THREE.Points(geo, mat)
}

export default function Scene() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      return // no WebGL: the page reads fine without it
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    const css = getComputedStyle(document.documentElement)
    const sky = new THREE.Color(css.getPropertyValue('--background').trim() || '#000')
    const ink = new THREE.Color(css.getPropertyValue('--foreground').trim() || '#fff')
    renderer.setClearColor(0x000000, 0)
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

    // Two planets share the baked textures: the big hero Mars and the small one by the ship.
    const sphere = new THREE.SphereGeometry(1, 256, 128)
    const planet = (lon: number) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: planetVertex, fragmentShader: planetFragment, transparent: true,
        uniforms: {
          uAlbedo: { value: albedoRT.texture }, uNormal: { value: normalRT.texture }, uEncode: { value: encode },
          uSun: { value: new THREE.Vector3(-0.85, 0.32, 0.55) }, uExposure: { value: 1.45 },
          uSky: { value: new THREE.Vector3().fromArray(sky.clone().convertLinearToSRGB().toArray()) },
          uOpacity: { value: 1 },
        },
      })
      const mesh = new THREE.Mesh(sphere, mat)
      const lean = new THREE.Group()
      lean.rotation.set(0.3, 0, -0.32) // north pole tipped toward us, a little axial lean
      lean.add(mesh)
      scene.add(lean)
      return { lean, mesh, mat, lon }
    }
    const mars = planet(-95)
    const smallMars = planet(70)

    const shipGeo = craftGeometry()
    const ship = () => {
      const mat = new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: 1, depthWrite: false })
      const lines = new THREE.LineSegments(shipGeo, mat)
      lines.rotation.set(0.5, -0.7, 0.12)
      scene.add(lines)
      return { lines, mat }
    }
    const craft = ship()
    const smallCraft = ship()

    let vw = 0
    let vh = 0
    let ranges: Range[] = []
    const layout = () => {
      const toWorld = (Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * DIST * 2) / vh
      const put = (obj: THREE.Object3D, item: Item, span: number) => {
        const p = placeFor(item, vw, vh)
        obj.position.set((p.x - vw / 2) * toWorld, (vh / 2 - p.y) * toWorld, 0)
        obj.scale.setScalar((p.size * toWorld) / span)
      }
      put(mars.lean, 'mars', 2)
      put(smallMars.lean, 'smallMars', 2)
      put(craft.lines, 'craft', CRAFT_SPAN)
      put(smallCraft.lines, 'smallCraft', CRAFT_SPAN)
    }
    const resize = () => {
      vw = window.innerWidth
      vh = window.innerHeight
      renderer.setSize(vw, vh, false)
      camera.aspect = vw / vh
      camera.updateProjectionMatrix()
      ;(stars.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value = pixelRatio
      layout()
      ranges = measure()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(document.body)
    window.addEventListener('resize', resize)

    let cur = mixAt(ranges, window.scrollY, still.matches)
    let spin = 0
    const apply = (m: Mix) => {
      const show = (obj: THREE.Object3D, o: number) => (obj.visible = o > 0.005)
      mars.mat.uniforms.uOpacity.value = m.mars
      show(mars.lean, m.mars)
      smallMars.mat.uniforms.uOpacity.value = m.small
      show(smallMars.lean, m.small)
      craft.mat.opacity = m.craft * 0.9
      show(craft.lines, m.craft)
      smallCraft.mat.opacity = m.small * 0.9
      show(smallCraft.lines, m.small)
      ;(stars.material as THREE.ShaderMaterial).uniforms.uOpacity.value = m.stars
      show(stars, m.stars)
      const turn = THREE.MathUtils.degToRad(spin + (still.matches ? 0 : (window.scrollY / Math.max(1, vh)) * SCROLL_SPIN))
      mars.mesh.rotation.y = -Math.PI / 2 - THREE.MathUtils.degToRad(mars.lon) - turn
      smallMars.mesh.rotation.y = -Math.PI / 2 - THREE.MathUtils.degToRad(smallMars.lon) - turn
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
    let wasBlank = false
    const frame = (now: number) => {
      raf = 0
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      if (!baked) {
        baked = bakeStep()
        if (!baked) {
          raf = requestAnimationFrame(frame)
          return
        }
        bakeScene.children[0].removeFromParent()
        bakeMat.dispose()
        // Compile every material now, so the first crossfade to the ship doesn't stall.
        scene.traverse(o => void (o.visible = true))
        renderer.compile(scene, camera)
        setReady(true)
      }
      if (still.matches) {
        apply(mixAt(ranges, window.scrollY, true))
        renderer.render(scene, camera)
        return // one frame; redrawn on scroll and resize
      }
      spin += SPIN * dt
      const target = mixAt(ranges, window.scrollY, false)
      cur = mixLerp(cur, target, 1 - Math.exp(-dt * 6))
      // Nothing showing (routing, footage, closing): draw the empty frame once, then idle.
      const blank = Math.max(cur.mars, cur.craft, cur.small, cur.stars) < 0.005
      if (!blank || !wasBlank) {
        apply(cur)
        renderer.render(scene, camera)
      }
      wasBlank = blank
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
    const redrawStill = () => still.matches && baked && start()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('resize', redrawStill)
    window.addEventListener('scroll', redrawStill, { passive: true })
    still.addEventListener('change', start)
    start()

    return () => {
      stop()
      ro.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('resize', redrawStill)
      window.removeEventListener('scroll', redrawStill)
      document.removeEventListener('visibilitychange', onVisibility)
      still.removeEventListener('change', start)
      albedoRT.dispose()
      normalRT.dispose()
      bakeMat.dispose()
      sphere.dispose()
      mars.mat.dispose()
      smallMars.mat.dispose()
      shipGeo.dispose()
      craft.mat.dispose()
      smallCraft.mat.dispose()
      stars.geometry.dispose()
      ;(stars.material as THREE.Material).dispose()
      renderer.dispose()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="landing-scene pointer-events-none fixed inset-0 z-[1] h-full w-full transition-opacity duration-[1600ms] ease-out"
      style={{ opacity: ready ? undefined : 0 }}
    />
  )
}
