import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { CheckCircle, Cube01, HelpCircle, MessageChatSquare, Send01, XClose, XCircle } from '@untitledui/icons'
import { EARTH_ONE_WAY_MIN, EARTH_ONE_WAY_MS } from '@/lib/earth'
import { cn } from '@/lib/utils'
import { onScreen, ringAround } from '@/lib/videoMap'
import type { FeedItem, Spot, Step, VisualLabels } from '@/types'

// three.js only loads when someone opens View details.
const Arm3D = lazy(() => import('./Arm3D'))

export type Details = { labels: VisualLabels; steps: Step[]; side: 'left' | 'right' }

// Chat type scale (booth screen, read from 3 m): title 18px, body 17px, labels and metadata 14px.
const TONE_ICON = { info: Send01, pass: CheckCircle, fix: XCircle, unsure: HelpCircle } as const
const TONE_COLOR = { info: 'text-foreground', pass: 'text-pass', fix: 'text-fix', unsure: 'text-unsure' } as const
const TONE_RULE = { info: 'border-l-foreground', pass: 'border-l-pass', fix: 'border-l-fix', unsure: 'border-l-unsure' } as const
const SWEEP_MS = 1800

// Types out the newest Earth update so the feed reads as the agent writing it live.
function Typed({ text, live }: { text: string; live: boolean }) {
  const [n, setN] = useState(live ? 0 : text.length)
  useEffect(() => {
    if (n >= text.length) return
    const t = setTimeout(() => setN(c => Math.min(text.length, c + 2)), 18)
    return () => clearTimeout(t)
  }, [n, text])
  return (
    <>
      {text.slice(0, n)}
      {n < text.length && <span className="ml-0.5 inline-block h-[1em] w-[0.45em] translate-y-[0.15em] bg-foreground/70" />}
    </>
  )
}

// The photo sent to Earth, mirrored and cropped to 16:9 like the live camera, with a ring where the AI looked.
function Shot({ src, spot, tone }: { src: string; spot: Spot; tone: FeedItem['tone'] }) {
  const [size, setSize] = useState<[number, number]>([16, 9])
  const ring = spot.point ? ringAround(spot.point, spot.box, size[0], size[1], 16, 9) : null
  return (
    <div className="relative mt-2 overflow-hidden rounded-(--radius)">
      <img
        src={src}
        alt=""
        className="aspect-video w-full -scale-x-100 object-cover"
        onLoad={e => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
      />
      {ring && onScreen([ring.x, ring.y]) && (
        <span
          className={cn('absolute aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px]', RING_COLOR[tone])}
          style={{ left: `${ring.x * 100}%`, top: `${ring.y * 100}%`, width: ring.d ? `max(32px, calc(${ring.d * 100}% + 8px))` : '56px' }}
        />
      )}
    </div>
  )
}

const RING_COLOR = { info: 'border-foreground', pass: 'border-pass', fix: 'border-fix', unsure: 'border-unsure' } as const

// The bar beside "Sending to Earth": progress over the trip, and one thin line running out along it
// while the message is in transit. All cards sweep in step. No sweep with reduced motion.
function Transmit({ progress }: { progress: number }) {
  const [delay] = useState(() => -(Date.now() % SWEEP_MS))
  return (
    <span className="relative h-3.5 w-20 shrink-0 overflow-hidden" aria-hidden>
      <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-border">
        <span className="block h-full bg-muted-foreground transition-[width] duration-1000" style={{ width: `${progress * 100}%` }} />
      </span>
      <span className="absolute inset-0 motion-reduce:hidden" style={{ animation: `uplink-sweep ${SWEEP_MS}ms ease-in ${delay}ms infinite` }}>
        <span className="absolute inset-y-0 right-0 w-0.5 bg-foreground" />
      </span>
    </span>
  )
}

// An update sent to Earth: transmission status, then title and verdict, photo, one detail sentence, metadata.
function Uplink({ item, now, live }: { item: FeedItem; now: number; live: boolean }) {
  const Icon = TONE_ICON[item.tone]
  const progress = Math.min(1, (now - item.at) / EARTH_ONE_WAY_MS)
  const left = item.at + EARTH_ONE_WAY_MS - now
  const mins = Math.ceil(left / 60_000)
  return (
    <div className={cn('animate-in fade-in slide-in-from-bottom-2 rounded-(--radius) border border-l-[3px] border-border p-4 duration-300', TONE_RULE[item.tone])}>
      <div className="label flex items-center gap-2 text-muted-foreground tabular-nums">
        <Send01 size={16} className="shrink-0" />
        {left > 0 ? (
          <>
            Sending to Earth
            <Transmit progress={progress} />
            {mins} min
          </>
        ) : (
          'Received on Earth'
        )}
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div className="text-lg leading-snug font-semibold">{item.title}</div>
        {item.verdict && (
          <span className={cn('label ml-auto flex shrink-0 items-center gap-1.5 font-semibold', TONE_COLOR[item.tone])}>
            <Icon size={18} />
            {item.verdict}
          </span>
        )}
      </div>
      {item.image && <Shot src={item.image} spot={item} tone={item.tone} />}
      {item.text && (
        <p className="mt-2 text-[17px] leading-snug">
          <Typed text={item.text} live={live} />
        </p>
      )}
      {item.meta && <div className="mt-1 text-sm text-muted-foreground tabular-nums">{item.meta}</div>}
    </div>
  )
}

export function ChatButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open the link to Earth"
      className="absolute top-6 right-6 flex size-16 items-center justify-center rounded-full border-2 border-foreground bg-black/80 transition-[scale] duration-150 ease-(--ease-out-strong) hover:bg-black active:scale-[0.95]"
    >
      <MessageChatSquare size={28} />
      {count > 0 && (
        <span className="absolute -top-1 -right-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-foreground px-1.5 text-sm font-semibold text-background tabular-nums">
          {count}
        </span>
      )}
    </button>
  )
}

// Type to the coach from the bottom of the feed. Empty sends are ignored; the button only
// disables while an answer is on its way.
function Composer({ onSend, sending }: { onSend: (text: string) => void; sending: boolean }) {
  const [text, setText] = useState('')
  function submit(e: React.FormEvent) {
    e.preventDefault()
    const q = text.trim()
    if (!q || sending) return
    onSend(q)
    setText('')
  }
  return (
    <form onSubmit={submit} className="flex gap-2 border-t p-3">
      <label htmlFor="ask-coach" className="sr-only">
        Ask the coach
      </label>
      <input
        id="ask-coach"
        name="question"
        type="text"
        autoComplete="off"
        enterKeyHint="send"
        maxLength={300}
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder="Ask the coach…"
        className="h-11 min-w-0 flex-1 rounded-(--radius) border border-input bg-transparent px-3 text-base text-foreground transition-[border-color] duration-150 placeholder:text-muted-foreground hover:border-muted-foreground focus-visible:border-foreground focus-visible:outline-none"
      />
      <button
        type="submit"
        disabled={sending}
        aria-label={sending ? 'Waiting for the answer' : 'Send'}
        className="flex size-11 shrink-0 items-center justify-center rounded-(--radius) border border-foreground transition-[scale,background-color] duration-150 ease-(--ease-out-strong) hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground focus-visible:outline-solid active:scale-[0.95] disabled:border-faint disabled:text-faint motion-reduce:transition-none"
      >
        <Send01 size={20} />
      </button>
    </form>
  )
}

// View details: a looping 3D how-to of the step this coach message belongs to.
function StepDetails({ item, details, expanded, onToggle }: { item: FeedItem; details: Details; expanded: boolean; onToggle: () => void }) {
  const step = details.steps.find(s => s.id === item.stepId)
  if (!step) return null
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="label mt-2 flex items-center gap-1.5 rounded-(--radius) border border-foreground px-2.5 py-1 transition-[scale,background-color] duration-150 ease-(--ease-out-strong) hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground focus-visible:outline-solid active:scale-[0.97] motion-reduce:transition-none"
      >
        <Cube01 size={16} />
        {expanded ? 'Hide details' : 'View details'}
      </button>
      {expanded && (
        <Suspense fallback={<div className="mt-2 aspect-video w-full rounded-(--radius) border border-border" />}>
          <Arm3D stepId={step.id} caption={step.visual?.caption} labels={details.labels} side={details.side} />
        </Suspense>
      )}
    </>
  )
}

// Slides in over the right side of the camera page.
export function Feed({
  items,
  open,
  onClose,
  onSend,
  sending = false,
  details,
}: {
  items: FeedItem[]
  open: boolean
  onClose: () => void
  onSend?: (text: string) => void
  sending?: boolean
  details?: Details
}) {
  const [now, setNow] = useState(() => Date.now())
  const [shown, setShown] = useState<number | null>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  // Scroll only the message list, and only while the panel is open. (scrollIntoView also
  // scrolled the camera area sideways to reach the hidden panel, cutting off the caption.)
  useEffect(() => {
    const el = list.current
    if (open && el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [items.length, open, sending])

  const lastEarth = [...items].reverse().find(i => i.kind === 'earth')?.id

  return (
    <aside
      className={cn(
        'absolute inset-y-0 right-0 z-20 flex w-[420px] flex-col border-l bg-black/95 transition-transform duration-300 ease-(--ease-out-strong)',
        open ? 'translate-x-0' : 'pointer-events-none translate-x-full',
      )}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="flex items-center gap-3 border-b px-4 py-3">
        <span className="label text-base font-semibold">Link to Earth</span>
        <span className="label rounded-(--radius) border border-border px-2 py-0.5 text-muted-foreground tabular-nums">
          {EARTH_ONE_WAY_MIN} min signal delay
        </span>
        <button type="button" onClick={onClose} className="ml-auto text-muted-foreground hover:text-foreground" aria-label="Close">
          <XClose size={20} />
        </button>
      </div>
      <div ref={list} className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
        {items.map(item =>
          item.kind === 'earth' ? (
            <Uplink key={item.id} item={item} now={now} live={item.id === lastEarth} />
          ) : (
            <div
              key={item.id}
              className={cn(
                'animate-in fade-in slide-in-from-bottom-2 max-w-[85%] rounded-(--radius) px-4 py-3 text-[17px] leading-snug duration-300',
                item.kind === 'crew' ? 'ml-auto border border-foreground' : 'bg-surface',
                shown === item.id && 'max-w-none',
              )}
            >
              <div className="label mb-1 text-muted-foreground">{item.kind === 'crew' ? 'Crew' : 'Flight Surgeon'}</div>
              {item.text}
              {item.kind === 'ai' && item.stepId && details && (
                <StepDetails item={item} details={details} expanded={shown === item.id && open} onToggle={() => setShown(s => (s === item.id ? null : item.id))} />
              )}
            </div>
          ),
        )}
        {sending && (
          <div className="animate-in fade-in max-w-[85%] rounded-(--radius) bg-surface px-4 py-3 text-[17px] leading-snug text-muted-foreground duration-300" role="status">
            <div className="label mb-1">Flight Surgeon</div>
            Thinking…
          </div>
        )}
      </div>
      {onSend && <Composer onSend={onSend} sending={sending} />}
    </aside>
  )
}
