import { useEffect, useReducer, useState } from 'react'
import { Clock } from '@untitledui/icons'
import { frameToVideo, onScreen } from '@/lib/videoMap'
import { cn } from '@/lib/utils'
import type { Verdict } from '@/types'

const RING_COLOR = { pass: 'border-pass', fix: 'border-fix', help: 'border-fix', unsure: 'border-unsure' } as const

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
    <span className={cn('label inline-flex items-center gap-2 rounded-(--radius) border border-foreground bg-black/85 px-3 py-1.5 text-xl tabular-nums', className)}>
      <Clock size={20} /> {label} {mmss(now - since)}
    </span>
  )
}

// Marks drawn over the live camera. Nothing here takes clicks.
// ring: where the AI looked on the last check, in the verdict color, while the verdict is up.
// clock: the tourniquet timer, top left, once the tourniquet is on.
export function Overlay({
  video,
  verdict,
  appliedAt,
  timerLabel,
}: {
  video: React.RefObject<HTMLVideoElement | null>
  verdict: Verdict
  appliedAt: number | null
  timerLabel: string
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

  const el = video.current
  const color = verdict.kind in RING_COLOR ? RING_COLOR[verdict.kind as keyof typeof RING_COLOR] : null
  const ring = color && verdict.point && el?.videoWidth ? frameToVideo(verdict.point, el) : null

  return (
    <div className="pointer-events-none absolute inset-0">
      {ring && onScreen(ring) && (
        <span
          className={cn('absolute size-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-4', color)}
          style={{ left: `${ring[0] * 100}%`, top: `${ring[1] * 100}%` }}
        />
      )}
      {appliedAt !== null && <TourniquetClock since={appliedAt} label={timerLabel} className="absolute top-6 left-6" />}
    </div>
  )
}
