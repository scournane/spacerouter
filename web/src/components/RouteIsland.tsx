// The AI badge in the top bar. Click it and it grows in place into a small panel that shows
// where checks go: the laptop, the cloud model, the local model and Earth. Dots follow real
// events: one leaves when a photo is sent and comes back when /api/check answers, and one
// leaves on the Earth line for every uplink.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CpuChip01, Globe02, Signal01 } from '@untitledui/icons'
import { Switch } from '@/components/ui/switch'
import { EARTH_ONE_WAY_MIN } from '@/lib/earth'
import { onRoute } from '@/lib/route'
import { cn } from '@/lib/utils'
import type { Health } from '@/types'

type Route = 'cloud' | 'local' | 'earth'
type Leg = { route: Route; from: number; to: number; dur: number }
// legs[0] is the leg in progress, started at `start`. A waiting packet holds at the end of its last leg.
type Packet = { legs: Leg[]; start: number; waiting: boolean }
type Row = { id: string; route: 'cloud' | 'local' | null; fellBack: boolean; ms: number | null; pending: boolean }

const PANEL_W = 400
const W = 368 // diagram width (panel minus padding)
const H = 112
const LAPTOP = { x: 0, w: 84, h: 32 }
const DEST = { x: 236, w: 132, h: 28 }
const Y: Record<Route, number> = { cloud: 16, local: 56, earth: 96 }
const pathFor = (r: Route) => `M${LAPTOP.w} ${H / 2} C160 ${H / 2} 160 ${Y[r]} ${DEST.x} ${Y[r]}`
const LEG_MS = 520 // laptop to a model, one way
const EARTH_MS = 1600
const POOL = 6
const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2)

function statusLine(h: Health | null): string {
  if (!h) return 'Reaching the server…'
  if (h.mode === 'none') return 'No model reachable. Check the API key and Ollama.'
  const localDown = h.mode === 'local' && h.local_ready === false
  if (h.mars_switch) return localDown ? 'Mars mode on, but the local model is not running.' : 'Mars mode on. Checks stay on this laptop.'
  if (h.link_up === true) return h.mode === 'local' ? `Cloud link up (ping ${h.ping_status ?? 200}), checks run on this laptop.` : `Cloud link up (ping ${h.ping_status ?? 200}).`
  if (h.link_up === null || h.link_up === undefined) return 'Checking the cloud link…'
  const why = h.ping_status === 401 ? 'Cloud key rejected (401)' : h.ping_status ? `Cloud answered ${h.ping_status}` : 'Cloud unreachable'
  return localDown ? `${why}, and the local model is not running.` : `${why}. Checks run on this laptop.`
}

function rowText(r: Row) {
  if (r.pending) return r.route === 'local' ? 'Sending to local model…' : 'Sending to cloud model…'
  if (!r.route) return 'No answer from the server'
  if (r.fellBack) return 'Cloud failed, rerouted to local model'
  return r.route === 'cloud' ? 'Cloud model' : 'Local model'
}

export function RouteIsland({ health, onToggleMars }: { health: Health | null; onToggleMars: () => void }) {
  const local = health?.mode === 'local'
  const active: Route | null = health?.mode === 'cloud' || health?.mode === 'local' ? health.mode : null
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [pill, setPill] = useState({ w: 120, h: 34 })
  const [bodyH, setBodyH] = useState(0)

  const islandRef = useRef<HTMLDivElement>(null)
  const sizerRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const paths = useRef<Partial<Record<Route, SVGPathElement | null>>>({})
  const dots = useRef<(SVGCircleElement | null)[]>([])
  const packets = useRef(new Map<string, Packet>())
  const raf = useRef(0)
  const healthRef = useRef(health)
  useEffect(() => {
    healthRef.current = health
  }, [health])

  // The collapsed island is exactly the old badge; the open one is the badge row plus the body.
  useLayoutEffect(() => {
    const sizer = sizerRef.current
    const body = bodyRef.current
    if (!sizer || !body) return
    const measure = () => {
      setPill({ w: sizer.offsetWidth, h: sizer.offsetHeight })
      setBodyH(body.offsetHeight)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(sizer)
    ro.observe(body)
    measure()
    return () => ro.disconnect()
  }, [])

  // Click outside or Esc closes it.
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!islandRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Packets live here, in the always-mounted island, so checks run while it's closed still show when it opens.
  useEffect(() => {
    const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dur = (from: number, to: number, ms = LEG_MS) => (still() ? 0 : ms * Math.abs(to - from))

    // Drop finished legs. A waiting packet holds at the end of its last leg.
    const advance = (p: Packet, now: number) => {
      while (p.legs.length) {
        const leg = p.legs[0]
        if (now - p.start < leg.dur || (p.legs.length === 1 && p.waiting)) break
        p.start += leg.dur
        p.legs.shift()
      }
    }

    const frame = (now: number) => {
      let i = 0
      for (const [id, p] of packets.current) {
        advance(p, now)
        const leg = p.legs[0]
        if (!leg) {
          packets.current.delete(id)
          continue
        }
        const path = paths.current[leg.route]
        const dot = dots.current[i]
        if (!path || !dot) continue
        const u = leg.dur ? Math.min(1, (now - p.start) / leg.dur) : 1
        const at = path.getPointAtLength(path.getTotalLength() * (leg.from + (leg.to - leg.from) * ease(u)))
        dot.setAttribute('cx', at.x.toFixed(1))
        dot.setAttribute('cy', at.y.toFixed(1))
        dot.style.visibility = 'visible'
        i++
      }
      for (; i < POOL; i++) if (dots.current[i]) dots.current[i]!.style.visibility = 'hidden'
      raf.current = packets.current.size ? requestAnimationFrame(frame) : 0
    }
    const kick = () => {
      if (!raf.current) raf.current = requestAnimationFrame(frame)
    }

    const off = onRoute(e => {
      const now = performance.now()
      if (e.type === 'uplink') {
        packets.current.set(`earth-${now}`, { legs: [{ route: 'earth', from: 0, to: 1, dur: dur(0, 1, EARTH_MS) }], start: now, waiting: false })
        return kick()
      }
      if (e.type === 'sent') {
        // Fallback is only known when the answer lands, so the dot leaves on the route the server is on now.
        const route: 'cloud' | 'local' = healthRef.current?.mode === 'local' ? 'local' : 'cloud'
        packets.current.set(e.id, { legs: [{ route, from: 0, to: 1, dur: dur(0, 1) }], start: now, waiting: true })
        setRows(list => [{ id: e.id, route, fellBack: false, ms: null, pending: true }, ...list].slice(0, 3))
        return kick()
      }

      setRows(list => list.map(r => (r.id === e.id ? { ...r, route: e.mode ?? null, fellBack: e.fellBack, ms: e.ms, pending: false } : r)))
      const p = packets.current.get(e.id)
      if (!p) return
      advance(p, now)
      const last = p.legs[p.legs.length - 1]
      let route = last.route
      let frac = last.to
      // Holding at a model: the way back starts now, not when the hold began.
      if (p.legs.length === 1 && now - p.start >= last.dur) {
        p.legs = []
        p.start = now
      }
      const go = (to: Route) => {
        if (route !== to) {
          if (frac > 0) p.legs.push({ route, from: frac, to: 0, dur: dur(frac, 0) })
          route = to
          frac = 0
        }
        if (frac < 1) p.legs.push({ route, from: frac, to: 1, dur: dur(frac, 1) })
        frac = 1
      }
      // The answer's real path: the cloud first if it fell back, then whoever answered.
      if (e.mode) for (const r of e.fellBack ? (['cloud', 'local'] as const) : [e.mode]) go(r)
      if (frac > 0) p.legs.push({ route, from: frac, to: 0, dur: dur(frac, 0) })
      p.waiting = false
      kick()
    })
    return () => {
      off()
      cancelAnimationFrame(raf.current)
      raf.current = 0
    }
  }, [])

  const badge = (
    <>
      <span className={cn('size-2 shrink-0 rounded-full', health?.mode === 'none' ? 'bg-fix' : local ? 'bg-unsure' : 'bg-pass')} />
      {local ? <CpuChip01 size={16} /> : <Signal01 size={16} />}
      {local ? 'Mars mode · on this laptop' : 'Cloud AI'}
    </>
  )
  const node = (r: Route) =>
    cn(
      'absolute flex items-center gap-2 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-300',
      r === active ? 'border-foreground text-foreground' : 'border-border text-muted-foreground',
    )

  return (
    <div className="relative">
      {/* Holds the badge's place in the top bar; the island floats over it. */}
      <div ref={sizerRef} aria-hidden className="invisible flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium whitespace-nowrap">
        {badge}
      </div>

      <div
        ref={islandRef}
        className={cn(
          'absolute top-0 right-0 z-50 overflow-hidden border border-border',
          open ? 'bg-card' : 'bg-background hover:bg-accent',
        )}
        style={{
          width: open ? PANEL_W : pill.w,
          height: open ? pill.h + bodyH : pill.h,
          borderRadius: open ? 'var(--radius)' : pill.h / 2,
          transitionProperty: 'width, height, border-radius, background-color',
          transitionDuration: open ? '280ms' : '220ms',
          // A touch of overshoot opening (spring-ish), a plain strong ease-out closing.
          transitionTimingFunction: open ? 'cubic-bezier(0.34, 1.25, 0.64, 1)' : 'var(--ease-out-strong)',
        }}
      >
        <div className="relative" style={{ height: pill.h - 2 }}>
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            aria-expanded={open}
            title={open ? 'Close' : 'Show how checks are routed'}
            className="flex h-full w-full items-center gap-2 px-3.5 text-sm font-medium whitespace-nowrap"
          >
            {badge}
          </button>
          <label
            inert={!open}
            className={cn(
              'absolute inset-y-0 right-3 flex items-center gap-2 text-sm text-muted-foreground transition-opacity',
              open ? 'opacity-100 delay-100 duration-200' : 'opacity-0 duration-100',
            )}
            title="Or press M"
          >
            Mars mode
            <Switch checked={!!health?.mars_switch} onCheckedChange={onToggleMars} />
          </label>
        </div>

        <div
          ref={bodyRef}
          inert={!open}
          className={cn('absolute right-0 px-4 pt-2 pb-4 transition-opacity', open ? 'opacity-100 delay-75 duration-200' : 'opacity-0 duration-100')}
          style={{ width: PANEL_W, top: pill.h - 2 }}
        >
          <div
            role="img"
            aria-label={`Checks go from the laptop to the ${active === 'local' ? 'local' : active === 'cloud' ? 'cloud' : 'no'} model. Earth is ${EARTH_ONE_WAY_MIN} minutes away.`}
            className="relative"
            style={{ width: W, height: H }}
          >
            <svg className="absolute inset-0" width={W} height={H} aria-hidden>
              {/* The active route draws last, so it sits on top where the routes meet. */}
              {(['earth', 'cloud', 'local'] as Route[])
                .sort((a, b) => Number(a === active) - Number(b === active))
                .map(r => (
                  <path
                    key={r}
                    ref={el => {
                      paths.current[r] = el
                    }}
                    d={pathFor(r)}
                    fill="none"
                    strokeLinecap="round"
                    className="transition-[stroke] duration-300"
                    stroke={r === active ? 'var(--foreground)' : 'var(--faint)'}
                    strokeWidth={r === active ? 1.5 : 1}
                    strokeDasharray={r === 'earth' ? '1 5' : r === active ? undefined : '3 4'}
                  />
                ))}
              {Array.from({ length: POOL }, (_, i) => (
                <circle
                  key={i}
                  ref={el => {
                    dots.current[i] = el
                  }}
                  r={3.5}
                  fill="var(--foreground)"
                  style={{ visibility: 'hidden' }}
                />
              ))}
            </svg>
            <div
              className="absolute flex items-center justify-center rounded-full border border-foreground text-[13px] font-medium"
              style={{ left: LAPTOP.x, top: H / 2 - LAPTOP.h / 2, width: LAPTOP.w, height: LAPTOP.h }}
            >
              Laptop
            </div>
            {(['cloud', 'local', 'earth'] as const).map(r => (
              <div key={r} className={node(r)} style={{ left: DEST.x, top: Y[r] - DEST.h / 2, width: DEST.w, height: DEST.h }}>
                {r === 'cloud' ? <Globe02 size={14} /> : r === 'local' ? <CpuChip01 size={14} /> : null}
                {r === 'cloud' ? 'Cloud model' : r === 'local' ? 'Local model' : 'Earth'}
                {r === 'earth' && <span className="ml-auto text-faint">{EARTH_ONE_WAY_MIN} min</span>}
              </div>
            ))}
          </div>

          <p className="mt-3 text-[13px] text-muted-foreground">{statusLine(health)}</p>

          <ul className="mt-3 border-t border-border">
            {rows.length === 0 && <li className="pt-2.5 text-[13px] text-faint">No checks yet</li>}
            {rows.map(r => (
              <li key={r.id} className="flex items-center gap-2 border-b border-border py-2 text-[13px] last:border-b-0">
                {r.route === 'local' ? <CpuChip01 size={14} className="text-muted-foreground" /> : <Globe02 size={14} className="text-muted-foreground" />}
                <span className={r.pending ? 'text-muted-foreground' : 'text-foreground'}>{rowText(r)}</span>
                <span className="ml-auto text-muted-foreground tabular-nums">{r.ms !== null ? `${(r.ms / 1000).toFixed(1)} s` : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
