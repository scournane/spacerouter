// Where each check goes: camera, then the router on the laptop, then the cloud model or the
// on-device model, then the hand-off queue to Earth. The parent picks the link state from scroll;
// one packet travels the active route on a loop (still with reduced motion).
import { useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

export type LinkState = 'connected' | 'degraded' | 'offline'

type Pt = [number, number]
type Box = { cx: number; cy: number; w: number; h: number }
type NodeId = 'camera' | 'router' | 'cloud' | 'device' | 'earth'
type Layout = {
  nodes: Record<NodeId, Box>
  toModel: (m: Box) => Pt[]
  toEarth: (m: Box) => Pt[]
  linkLabel: { x: number; y: number; align: 'left' | 'center' | 'right' }
  height: number
}

const NODE_TEXT: Record<NodeId, { title: string; sub: string }> = {
  camera: { title: 'Camera', sub: "Crew's hands" },
  router: { title: 'Router', sub: 'Checks the link' },
  cloud: { title: 'Cloud model', sub: 'About 1 s' },
  device: { title: 'On-device model', sub: 'On the laptop' },
  earth: { title: 'Earth', sub: '20 min one way' },
}
const LINK_TEXT: Record<LinkState, string> = { connected: 'Link up', degraded: 'No reply', offline: 'No link' }

const NODE_H = 66
const PACKET = 26

// Wide: left to right, models stacked. Narrow: top to bottom, models side by side.
function layout(W: number, room: number): Layout {
  if (W >= 560) {
    const H = Math.round(Math.max(250, Math.min(360, room)))
    const cy = H / 2
    const at = (x0: number, w: number, y: number): Box => ({ cx: x0 + w / 2, cy: y, w, h: NODE_H })
    const nodes = {
      camera: at(0, W * 0.15, cy),
      router: at(W * 0.185, W * 0.17, cy),
      cloud: at(W * 0.43, W * 0.27, H * 0.17),
      device: at(W * 0.43, W * 0.27, H * 0.83),
      earth: at(W * 0.84, W * 0.16, cy),
    }
    const xs = (nodes.router.cx + nodes.router.w / 2 + nodes.cloud.cx - nodes.cloud.w / 2) / 2
    const xe = (nodes.cloud.cx + nodes.cloud.w / 2 + nodes.earth.cx - nodes.earth.w / 2) / 2
    return {
      nodes,
      toModel: m => [[nodes.camera.cx, cy], [nodes.router.cx, cy], [xs, cy], [xs, m.cy], [m.cx, m.cy]],
      toEarth: m => [[m.cx, m.cy], [xe, m.cy], [xe, cy], [nodes.earth.cx, cy]],
      linkLabel: { x: xs - 12, y: (cy + nodes.cloud.cy) / 2, align: 'right' },
      height: H,
    }
  }
  const H = 420
  const cx = W / 2
  const at = (x: number, w: number, y: number): Box => ({ cx: x, cy: y, w, h: NODE_H })
  const nodes = {
    camera: at(cx, W * 0.5, 33),
    router: at(cx, W * 0.5, 120),
    cloud: at(W * 0.24, W * 0.47, 250),
    device: at(W * 0.76, W * 0.47, 250),
    earth: at(cx, W * 0.5, H - 33),
  }
  const ys = 185
  const ye = 318
  return {
    nodes,
    toModel: m => [[cx, nodes.camera.cy], [cx, nodes.router.cy], [cx, ys], [m.cx, ys], [m.cx, m.cy]],
    toEarth: m => [[m.cx, m.cy], [m.cx, ye], [cx, ye], [cx, nodes.earth.cy]],
    linkLabel: { x: nodes.cloud.cx, y: ys - 16, align: 'center' },
    height: H,
  }
}

const pathD = (pts: Pt[]) => 'M' + pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L')
const lengthOf = (pts: Pt[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0)
// The polyline cut off `before` px short of its end (where the packet gives up on the cloud).
function cut(pts: Pt[], before: number): Pt[] {
  const keep = lengthOf(pts) - before
  const out: Pt[] = [pts[0]]
  let s = 0
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]
    const [bx, by] = pts[i]
    const seg = Math.hypot(bx - ax, by - ay)
    if (s + seg >= keep) {
      const u = (keep - s) / seg
      out.push([ax + (bx - ax) * u, ay + (by - ay) * u])
      return out
    }
    out.push(pts[i])
    s += seg
  }
  return out
}

type Leg = { pts: Pt[] | null; dur: number }

function legsFor(state: LinkState, L: Layout): Leg[] {
  const { cloud, device } = L.nodes
  if (state === 'connected') {
    return [{ pts: L.toModel(cloud), dur: 1.0 }, { pts: null, dur: 0.25 }, { pts: L.toEarth(cloud), dur: 2.6 }, { pts: null, dur: 0.7 }]
  }
  const toDevice = { pts: L.toModel(device), dur: 1.1 }
  const rest = [{ pts: null, dur: 0.25 }, { pts: L.toEarth(device), dur: 2.6 }, { pts: null, dur: 0.7 }]
  if (state === 'offline') return [toDevice, ...rest]
  // Degraded: the check heads for the cloud, gets no reply, and reruns on the laptop.
  const attempt = cut(L.toModel(cloud), cloud.w / 2 + 34)
  return [{ pts: attempt, dur: 0.9 }, { pts: null, dur: 0.45 }, toDevice, ...rest]
}

const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2)

export function RoutingDiagram({ state }: { state: LinkState }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const packetRef = useRef<SVGPathElement>(null)
  const [width, setWidth] = useState(0)
  const [room, setRoom] = useState(() => window.innerHeight - 470)
  const [still, setStill] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth)
      setRoom(window.innerHeight - 470)
    })
    ro.observe(el)
    setWidth(el.clientWidth)
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setStill(mq.matches)
    mq.addEventListener('change', onChange)
    return () => {
      ro.disconnect()
      mq.removeEventListener('change', onChange)
    }
  }, [])

  const L = useMemo(() => (width ? layout(width, room) : null), [width, room])
  const active = state === 'connected' ? 'cloud' : 'device'

  // The packet: one short dash moved along the current leg's path.
  useEffect(() => {
    const path = packetRef.current
    if (!L || !path || still) return
    const legs = legsFor(state, L)
    const total = legs.reduce((s, l) => s + l.dur, 0)
    const lens = legs.map(l => (l.pts ? lengthOf(l.pts) : 0))
    let current = -1
    let raf = 0
    const t0 = performance.now()
    const tick = (now: number) => {
      let t = ((now - t0) / 1000) % total
      let i = 0
      while (t > legs[i].dur && i < legs.length - 1) t -= legs[i++].dur
      const leg = legs[i]
      if (i !== current) {
        current = i
        if (leg.pts) {
          path.setAttribute('d', pathD(leg.pts))
          path.style.strokeDasharray = `${PACKET} ${lens[i] + PACKET}`
        }
        path.style.visibility = leg.pts ? 'visible' : 'hidden'
      }
      if (leg.pts) path.style.strokeDashoffset = String(PACKET - ease(Math.min(1, t / leg.dur)) * lens[i])
      raf = requestAnimationFrame(tick)
    }
    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden) raf = requestAnimationFrame(tick)
    }
    document.addEventListener('visibilitychange', onVisibility)
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [L, state, still])

  const label =
    state === 'connected'
      ? 'Link up: camera to router to the cloud model, then to Earth.'
      : state === 'degraded'
        ? 'No reply from the cloud: the check reruns on the on-device model, then goes to Earth.'
        : 'No link: camera to router to the on-device model, then to Earth.'

  return (
    <div ref={wrapRef} role="img" aria-label={label} className="relative w-full" style={{ height: L?.height ?? 380 }}>
      {L && (
        <>
          <svg className="absolute inset-0 overflow-visible" width={width} height={L.height} aria-hidden>
            {/* Inactive route first, so the active one draws over their shared segment. */}
            {(active === 'cloud' ? (['device', 'cloud'] as const) : (['cloud', 'device'] as const)).map(m => {
              const on = m === active
              const broken = m === 'cloud' && state !== 'connected'
              return (
                <g key={m} className="transition-opacity duration-500" style={{ opacity: on ? 1 : broken && state === 'offline' ? 0.35 : 0.7 }}>
                  <path
                    d={pathD(L.toModel(L.nodes[m]).slice(1))}
                    fill="none"
                    stroke={on ? 'var(--foreground)' : 'var(--faint)'}
                    strokeWidth={on ? 1.5 : 1}
                    strokeDasharray={broken && state === 'degraded' ? '2 6' : undefined}
                  />
                  <path d={pathD(L.toEarth(L.nodes[m]))} fill="none" stroke={on ? 'var(--foreground)' : 'var(--faint)'} strokeWidth={1} strokeDasharray="3 5" />
                </g>
              )
            })}
            <path d={pathD(L.toModel(L.nodes.cloud).slice(0, 2))} fill="none" stroke="var(--foreground)" strokeWidth={1.5} />
            <path ref={packetRef} fill="none" stroke="var(--foreground)" strokeWidth={3} strokeLinecap="butt" style={{ visibility: 'hidden' }} />
          </svg>

          <span
            className={cn(
              'absolute text-sm font-semibold tracking-[0.12em] whitespace-nowrap uppercase transition-colors duration-500',
              state === 'connected' ? 'text-foreground' : 'text-muted-foreground',
            )}
            style={{
              left: L.linkLabel.x,
              top: L.linkLabel.y,
              transform: `translate(${L.linkLabel.align === 'right' ? '-100%' : L.linkLabel.align === 'center' ? '-50%' : '0'}, -50%)`,
            }}
          >
            {LINK_TEXT[state]}
          </span>

          {(Object.keys(L.nodes) as NodeId[]).map(id => {
            const b = L.nodes[id]
            const dim = (id === 'cloud' || id === 'device') && id !== active
            return (
              <div
                key={id}
                className={cn(
                  'absolute flex flex-col justify-center rounded-lg border bg-background px-3 transition-[border-color,color] duration-500',
                  dim ? 'border-border text-muted-foreground' : 'border-foreground text-foreground',
                )}
                style={{ left: b.cx - b.w / 2, top: b.cy - b.h / 2, width: b.w, height: b.h }}
              >
                <span className="text-[15px] leading-tight font-bold tracking-[0.08em] uppercase">{NODE_TEXT[id].title}</span>
                <span className="text-sm leading-tight text-muted-foreground">{NODE_TEXT[id].sub}</span>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
