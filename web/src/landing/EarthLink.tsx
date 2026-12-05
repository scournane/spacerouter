// The Earth link, drawn over the pinned section: the signal path from the ship (drawn in 3D by
// Scene.tsx at the same screen position) to Earth, with hand-off record cards travelling it.
// Each card is one check, drawn like the app's uplink card: the step and its verdict.
import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle, Send01, XCircle } from '@untitledui/icons'
import { placeFor } from './scenes'

const CARD_W = 228
const CARD_H = 72
const TRAVEL = 7 // seconds for a card to cross: the 20 minutes, compressed
const VERDICTS = [
  { title: 'Show the wound', text: 'Pass', icon: CheckCircle, className: 'text-pass' },
  { title: 'Place the tourniquet', text: 'Fix', icon: XCircle, className: 'text-fix' },
  { title: 'Tighten and secure', text: 'Pass', icon: CheckCircle, className: 'text-pass' },
]

export function EarthLink() {
  const ref = useRef<HTMLDivElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const cardRefs = useRef<(HTMLDivElement | null)[]>([])
  const [size, setSize] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const geo = useMemo(() => {
    const { w, h } = size
    if (!w || !h) return null
    const ship = placeFor('smallCraft', w, h)
    const earth = placeFor('earth', w, h)
    const r = earth.size / 2
    const dx = earth.x - ship.x
    const dy = earth.y - ship.y
    const len = Math.hypot(dx, dy)
    const ux = dx / len
    const uy = dy / len
    const a = { x: ship.x + ux * ship.size * 0.45, y: ship.y + uy * ship.size * 0.45 }
    const b = { x: earth.x - ux * (r + 14), y: earth.y - uy * (r + 14) }
    // Bow the path upward a little, like a long-haul link drawn on a map.
    const c = { x: (a.x + b.x) / 2 + uy * len * 0.18, y: (a.y + b.y) / 2 - Math.abs(ux) * len * 0.18 }
    const d = `M${a.x} ${a.y} Q${c.x} ${c.y} ${b.x} ${b.y}`
    // As many cards as fit along the path without touching.
    const cards = Math.max(1, Math.min(VERDICTS.length, Math.floor(len / 270)))
    return { d, earth, r, ship, cards }
  }, [size])

  // Cards ride the path on a loop, a few at a time; still with reduced motion.
  useEffect(() => {
    const path = pathRef.current
    if (!geo || !path) return
    const total = path.getTotalLength()
    const place = (i: number, u: number) => {
      const g = cardRefs.current[i]
      if (!g) return
      const p = path.getPointAtLength(u * total)
      g.style.transform = `translate(${p.x - CARD_W / 2}px, ${p.y - CARD_H / 2}px)`
      g.style.opacity = String(Math.min(1, u / 0.08, (1 - u) / 0.1))
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (let i = 0; i < geo.cards; i++) place(i, (i + 0.5) / geo.cards)
      return
    }
    let raf = 0
    let visible = false
    const t0 = performance.now()
    const tick = (now: number) => {
      const t = (now - t0) / 1000
      for (let i = 0; i < geo.cards; i++) place(i, ((t / TRAVEL + i / geo.cards) % 1 + 1) % 1)
      raf = requestAnimationFrame(tick)
    }
    const sync = () => {
      cancelAnimationFrame(raf)
      raf = visible && !document.hidden ? requestAnimationFrame(tick) : 0
    }
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      sync()
    })
    if (ref.current) io.observe(ref.current)
    document.addEventListener('visibilitychange', sync)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [geo])

  return (
    <div ref={ref} aria-hidden className="pointer-events-none absolute inset-0">
      {geo && (
        <>
          <svg className="absolute inset-0 h-full w-full overflow-visible">
            <path ref={pathRef} d={geo.d} fill="none" stroke="var(--foreground)" strokeOpacity={0.45} strokeWidth={1.25} strokeDasharray="2 7" />
            {/* Earth as a hairline globe */}
            <g transform={`translate(${geo.earth.x} ${geo.earth.y}) rotate(-18)`} fill="none" stroke="var(--foreground)" strokeWidth={1.25}>
              <circle r={geo.r} fill="var(--background)" />
              <ellipse rx={geo.r * 0.38} ry={geo.r} strokeOpacity={0.5} />
              <ellipse rx={geo.r * 0.78} ry={geo.r} strokeOpacity={0.5} />
              <line x1={-geo.r} x2={geo.r} strokeOpacity={0.5} />
              <line x1={-geo.r * 0.866} x2={geo.r * 0.866} y1={-geo.r * 0.5} y2={-geo.r * 0.5} strokeOpacity={0.5} />
              <line x1={-geo.r * 0.866} x2={geo.r * 0.866} y1={geo.r * 0.5} y2={geo.r * 0.5} strokeOpacity={0.5} />
            </g>
          </svg>
          {/* Checks on their way to Earth, like the app's uplink cards. Moved by transform only. */}
          {VERDICTS.slice(0, geo.cards).map((v, i) => (
            <div
              key={i}
              ref={el => void (cardRefs.current[i] = el)}
              className="absolute top-0 left-0 flex flex-col justify-center gap-1.5 rounded-[16px] border border-border bg-card px-3 will-change-[transform,opacity]"
              style={{ width: CARD_W, height: CARD_H, opacity: 0 }}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Send01 size={12} className="shrink-0" />
                Sending to Earth
              </span>
              <span className="flex items-center gap-2 text-sm leading-tight font-semibold text-foreground">
                <span className="truncate">{v.title}</span>
                <span className={`ml-auto flex shrink-0 items-center gap-1 ${v.className}`}>
                  <v.icon size={14} />
                  {v.text}
                </span>
              </span>
            </div>
          ))}
          <span
            className="absolute -translate-x-1/2 pt-4 text-center text-sm font-semibold tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase"
            style={{ left: geo.earth.x, top: geo.earth.y + geo.r }}
          >
            Earth
            <span className="block pt-1 text-xs tracking-[0.12em]">20 min one way</span>
          </span>
          <span
            className="absolute -translate-x-1/2 pt-1 text-sm font-semibold tracking-[0.14em] text-muted-foreground uppercase"
            style={{ left: geo.ship.x, top: geo.ship.y + geo.ship.size * 0.3 }}
          >
            Ship
          </span>
        </>
      )}
    </div>
  )
}
