import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Camera01, CheckCircle, CheckVerified01 } from '@untitledui/icons'
import { BigButton, Tag } from '@/components/Panels'
import { cn } from '@/lib/utils'
import type { Phase, Protocol, Verdict } from '@/types'

// How long a step picked for review stays open before the rail returns to the current step.
const REVIEW_MS = 5000
// One wheel or trackpad flick moves one step.
const WHEEL_STEP = 30
const WHEEL_PAUSE_MS = 200
const PAD = 24

type Item = { title: string; say: string; tags: string[] }

// The camera page's left column: every step on one line, and one box for the step in hand.
// Done steps sit above the box with a pass check, upcoming steps below it, dim.
// Scroll, Up/Down or a click opens another step read-only; it snaps back after a few seconds.
export function StepRail({
  protocol,
  index,
  phase,
  verdict,
  busy,
  onCheck,
}: {
  protocol: Protocol
  index: number
  phase: Phase
  verdict: Verdict
  busy: boolean
  onCheck: () => void
}) {
  const treat = protocol.steps.filter(s => s.phase === 'treat')
  const items: Item[] = [
    ...protocol.steps.map(s => ({
      title: s.title,
      say: s.say,
      tags: s.phase === 'treat' ? ['Treat', `${treat.indexOf(s) + 1} of ${treat.length}`] : ['Assess'],
    })),
    { title: 'Hand off', say: protocol.done.say, tags: [] },
  ]
  const current = phase === 'done' ? items.length - 1 : index

  const [review, setReview] = useState<number | null>(null)
  const expanded = review ?? current

  // A new step, a check or a reset brings the rail back to the step in hand.
  useEffect(() => setReview(null), [current, phase, verdict.kind])

  useEffect(() => {
    if (review === null) return
    const t = setTimeout(() => setReview(null), REVIEW_MS)
    return () => clearTimeout(t)
  }, [review])

  const move = useCallback(
    (delta: number) =>
      setReview(r => {
        const next = Math.max(0, Math.min(items.length - 1, (r ?? current) + delta))
        return next === current ? null : next
      }),
    [current, items.length],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, [contenteditable="true"]') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        move(e.key === 'ArrowUp' ? -1 : 1)
      } else if (e.key === 'Escape') setReview(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [move])

  // A gesture ends at the first pause in wheel events, so a flick with its momentum is one step.
  const wheel = useRef({ sum: 0, last: -Infinity, moved: false })
  function onWheel(e: React.WheelEvent) {
    const w = wheel.current
    if (e.timeStamp - w.last > WHEEL_PAUSE_MS) Object.assign(w, { sum: 0, moved: false })
    w.last = e.timeStamp
    w.sum += e.deltaY
    if (w.moved || Math.abs(w.sum) < WHEEL_STEP) return
    w.moved = true
    move(Math.sign(w.sum))
  }

  // The list sits at the top of the rail and scrolls up only as far as it takes to keep the open
  // box in view. When the open step changes, each line slides from where it was to where it is
  // now (a plain eased translate), so a pass reads as the next step moving up into place.
  const rail = useRef<HTMLElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const rows = useRef<(HTMLLIElement | null)[]>([])
  const lastTops = useRef<number[]>([])
  // Returns where each line sits on the rail once any slide has finished.
  const scroll = useCallback(() => {
    const box = rows.current[expanded]
    if (!rail.current || !list.current || !box) return []
    const room = rail.current.clientHeight - PAD
    const shift = Math.max(PAD - box.offsetTop, Math.min(0, room - box.offsetTop - box.offsetHeight))
    list.current.style.transform = `translateY(${shift}px)`
    return rows.current.map(el => shift + (el?.offsetTop ?? 0))
  }, [expanded])
  useLayoutEffect(() => {
    const tops = scroll()
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    rows.current.forEach((el, i) => {
      const from = lastTops.current[i]
      if (!el || still || from === undefined || from === tops[i]) return
      el.style.transition = 'none'
      el.style.transform = `translateY(${from - tops[i]}px)`
      void el.offsetHeight
      el.style.transition = 'transform 300ms var(--ease-out-strong)'
      el.style.transform = ''
    })
    lastTops.current = tops
  }, [scroll])
  // The open box grows when a fix or a stop line shows, and the rail changes with the window.
  useEffect(() => {
    if (!rail.current || !list.current) return
    const ro = new ResizeObserver(() => void (lastTops.current = scroll()))
    ro.observe(list.current)
    ro.observe(rail.current)
    return () => ro.disconnect()
  }, [scroll])

  if (phase === 'stopped') {
    return (
      <aside className="w-[360px] shrink-0 border-r p-6">
        <div className="rounded-(--radius) border border-foreground bg-card p-6">
          <Tag className="border-fix bg-fix text-foreground">Stop</Tag>
          <p className="mt-4 text-2xl leading-snug text-fix">{protocol.intake_stop}</p>
        </div>
      </aside>
    )
  }

  return (
    <aside ref={rail} onWheel={onWheel} className="relative w-[360px] shrink-0 overflow-hidden border-r" aria-label="Steps">
      <ol
        ref={list}
        className="relative px-5 pt-6"
      >
        {items.map((item, i) => {
          const done = i < current || (phase === 'done' && i === current)
          const open = i === expanded
          return (
            <li key={item.title} ref={el => void (rows.current[i] = el)} className="py-1.5">
              {open ? (
                <StepBox
                  item={item}
                  live={i === current}
                  done={done}
                  isHandoff={i === items.length - 1}
                  step={protocol.steps[i]}
                  protocol={protocol}
                  phase={phase}
                  verdict={verdict}
                  busy={busy}
                  onCheck={onCheck}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setReview(i === current ? null : i)}
                  className={cn(
                    'flex min-h-14 w-full items-center gap-3 rounded-(--radius) px-5 text-left text-[22px] leading-tight transition-colors duration-150 hover:bg-foreground/5',
                    done ? 'text-muted-foreground' : i === current ? 'text-foreground' : 'text-faint',
                  )}
                >
                  {done && <CheckCircle size={24} className="shrink-0 text-pass" />}
                  {item.title}
                </button>
              )}
            </li>
          )
        })}
      </ol>
    </aside>
  )
}

// The one open box. live: the step in hand, with its Check button and the last verdict's line.
// Otherwise it's a step opened for review: its title and instruction only.
function StepBox({
  item,
  live,
  done,
  isHandoff,
  step,
  protocol,
  phase,
  verdict,
  busy,
  onCheck,
}: {
  item: Item
  live: boolean
  done: boolean
  isHandoff: boolean
  step: Protocol['steps'][number] | undefined
  protocol: Protocol
  phase: Phase
  verdict: Verdict
  busy: boolean
  onCheck: () => void
}) {
  const help = live && phase === 'help'
  // After a check, the instruction line becomes the protocol's answer to it, in the verdict color.
  const line =
    help
      ? { text: protocol.get_help, color: 'text-fix' }
      : live && step && verdict.kind === 'fix'
        ? { text: step.fix, color: 'text-fix' }
        : live && verdict.kind === 'unsure'
          ? { text: protocol.cant_tell, color: 'text-unsure' }
          : live && step && verdict.kind === 'pass'
            ? { text: step.pass, color: 'text-pass' }
            : { text: item.say, color: 'text-foreground' }
  const tags = live ? item.tags : [...item.tags, done ? 'Done' : 'Next']

  return (
    <div
      key={`${item.title}-${live}`}
      className={cn(
        'animate-in fade-in rounded-(--radius) border p-5 duration-200',
        live ? 'border-foreground bg-card' : 'border-faint',
      )}
    >
      {(tags.length > 0 || help) && (
        <div className="flex flex-wrap gap-2">
          {tags.map(t => (
            <Tag
              key={t}
              className={cn(t === 'Done' ? 'border-pass text-pass' : t === 'Next' ? 'border-faint text-faint' : 'border-faint text-muted-foreground')}
            >
              {t}
            </Tag>
          ))}
          {help && <Tag className="border-fix bg-fix text-foreground">Get help</Tag>}
        </div>
      )}
      <div className={cn('flex items-start gap-3 text-[28px] leading-tight font-bold', (tags.length > 0 || help) && 'mt-4')}>
        {isHandoff && done && <CheckVerified01 size={32} className="mt-0.5 shrink-0 text-pass" />}
        {item.title}
      </div>
      <p key={line.text} className={cn('animate-in fade-in mt-3 text-[23px] leading-snug duration-300', line.color)}>
        {line.text}
      </p>
      {live && phase === 'running' && !isHandoff && (
        <BigButton onClick={onCheck} disabled={busy} className={cn('mt-6 h-20 w-full justify-center text-2xl', verdict.kind === 'pass' && 'disabled:border-pass disabled:text-pass')}>
          {verdict.kind === 'pass' ? <CheckCircle size={26} /> : <Camera01 size={26} />}
          {verdict.kind === 'pass' ? 'Passed' : busy ? 'Checking…' : 'Check'}
        </BigButton>
      )}
    </div>
  )
}
