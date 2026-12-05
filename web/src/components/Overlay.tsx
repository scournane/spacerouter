import { useEffect, useReducer, useRef, useState } from 'react'
import { Clock } from '@untitledui/icons'
import { findBlob, sampleVideo, type Box, type ColorSpec } from '@/lib/track'
import { frameToVideo, onScreen, ringAround } from '@/lib/videoMap'
import { cn } from '@/lib/utils'
import type { Protocol, Verdict } from '@/types'

const RING_COLOR = { pass: 'border-pass', fix: 'border-fix', help: 'border-fix', unsure: 'border-unsure' } as const

const TARGETS = ['wound', 'hand'] as const
type Target = (typeof TARGETS)[number]
const TRACK_MS = 100
// A mark stays up through a few missed frames so it doesn't flicker.
const HOLD_MS = 400
// Show the framing hint once the wound or the glove has been missing this long.
const HINT_MS = 1500

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

// "Tourniquet on 03:12", counting up from the moment it went on. Ticks on its own so the
// rest of the page doesn't re-render every second.
export function TourniquetClock({ since, label, className }: { since: number; label: string; className?: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <span className={cn('label inline-flex items-center gap-2 rounded-(--radius) border border-foreground bg-background px-3 py-1.5 text-xl tabular-nums', className)}>
      <Clock size={20} /> {label} {mmss(now - since)}
    </span>
  )
}

// Moves a mark's brackets onto a box found in the frame, or hides it if the box is off screen.
function place(mark: HTMLElement, box: Box, video: HTMLVideoElement) {
  const a = frameToVideo([box.x0, box.y0], video)
  const b = frameToVideo([box.x1, box.y1], video)
  const left = Math.max(0, Math.min(a[0], b[0]))
  const right = Math.min(1, Math.max(a[0], b[0]))
  const top = Math.max(0, a[1])
  const bottom = Math.min(1, b[1])
  if (right <= left || bottom <= top) return void (mark.style.display = 'none')
  mark.style.display = ''
  mark.style.left = `${left * 100}%`
  mark.style.top = `${top * 100}%`
  mark.style.width = `${(right - left) * 100}%`
  mark.style.height = `${(bottom - top) * 100}%`
}

// Marks drawn over the live camera. Nothing here takes clicks.
// ring: where the AI looked on the last check, in the verdict color, while the verdict is up.
// clock: the tourniquet timer, top left, once the tourniquet is on.
// tracking: Star White brackets on the wound and the glove, found by color 10 times a second.
// They never take a status color: only a check says pass or fix.
// assess: on the Assess step, hint to reframe when the wound or the glove can't be found.
export function Overlay({
  video,
  verdict,
  appliedAt,
  words,
  colors,
  tracking,
  assess,
}: {
  video: React.RefObject<HTMLVideoElement | null>
  verdict: Verdict
  appliedAt: number | null
  words: Protocol['overlay']
  colors: { [t in Target]?: ColorSpec | null }
  tracking: boolean
  assess: boolean
}) {
  // Re-place the ring when the video box or the camera resolution changes.
  const [, relayout] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const el = video.current
    if (!el) return
    const ro = new ResizeObserver(relayout)
    ro.observe(el)
    el.addEventListener('resize', relayout)
    return () => {
      ro.disconnect()
      el.removeEventListener('resize', relayout)
    }
  }, [video])

  const marks = useRef<Record<Target, HTMLDivElement | null>>({ wound: null, hand: null })
  const hint = useRef<HTMLDivElement>(null)
  // The tracking loop reads this, so a new step or verdict doesn't restart it.
  const showHint = assess && verdict.kind === 'idle'
  const hintAllowed = useRef(showHint)
  useEffect(() => {
    hintAllowed.current = showHint
    if (!showHint && hint.current) hint.current.style.display = 'none'
  }, [showHint])

  // Positions are written straight to the DOM, not through React state, 10 times a second.
  useEffect(() => {
    const hideAll = () => {
      for (const t of TARGETS) if (marks.current[t]) marks.current[t]!.style.display = 'none'
      if (hint.current) hint.current.style.display = 'none'
    }
    if (!tracking) return hideAll()
    const canvas = document.createElement('canvas')
    const start = performance.now()
    const seen: Record<Target, number> = { wound: start, hand: start }
    // A target with no color set (the glove, until its color is known) is not tracked or hinted.
    const targets = TARGETS.filter(t => colors[t])
    const timer = setInterval(() => {
      const el = video.current
      if (!el || document.hidden) return
      const sample = sampleVideo(el, canvas)
      if (!sample) return
      const { data, w, h } = sample
      const now = performance.now()
      for (const t of targets) {
        const mark = marks.current[t]
        const box = findBlob(data, w, h, colors[t]!)
        if (box) seen[t] = now
        if (!mark) continue
        if (box) place(mark, box, el)
        else if (now - seen[t] > HOLD_MS) mark.style.display = 'none'
      }
      if (hint.current) hint.current.style.display = hintAllowed.current && targets.some(t => now - seen[t] > HINT_MS) ? '' : 'none'
    }, TRACK_MS)
    return () => {
      clearInterval(timer)
      hideAll()
    }
  }, [tracking, colors, video])

  const el = video.current
  const color = verdict.kind in RING_COLOR ? RING_COLOR[verdict.kind as keyof typeof RING_COLOR] : null
  const ring =
    color && verdict.point && el?.videoWidth
      ? ringAround(verdict.point, verdict.box, el.videoWidth, el.videoHeight, el.clientWidth, el.clientHeight)
      : null
  // Sized to circle the wound or strap when there's a box, else a fixed ring.
  const ringPx = ring?.d && el ? Math.max(48, ring.d * el.clientWidth + 16) : 96

  return (
    <div className="pointer-events-none absolute inset-0">
      {TARGETS.map(t => (
        <div key={t} ref={node => void (marks.current[t] = node)} className="absolute" style={{ display: 'none' }}>
          <span className="absolute -top-2 -left-2 size-5 border-t-2 border-l-2 border-foreground" />
          <span className="absolute -top-2 -right-2 size-5 border-t-2 border-r-2 border-foreground" />
          <span className="absolute -bottom-2 -left-2 size-5 border-b-2 border-l-2 border-foreground" />
          <span className="absolute -right-2 -bottom-2 size-5 border-r-2 border-b-2 border-foreground" />
          <span className="label absolute bottom-full left-0 mb-3 bg-background/80 px-1.5 text-base whitespace-nowrap">{words[t]}</span>
        </div>
      ))}
      {ring && onScreen([ring.x, ring.y]) && (
        <span
          className={cn('absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-4', color)}
          style={{ left: `${ring.x * 100}%`, top: `${ring.y * 100}%`, width: ringPx, height: ringPx }}
        />
      )}
      <div
        ref={hint}
        className="label absolute top-6 left-1/2 -translate-x-1/2 rounded-(--radius) border border-foreground bg-background px-4 py-2 text-xl whitespace-nowrap"
        style={{ display: 'none' }}
      >
        {words.frame_hint}
      </div>
      {appliedAt !== null && <TourniquetClock since={appliedAt} label={words.timer} className="absolute top-6 left-6" />}
    </div>
  )
}
