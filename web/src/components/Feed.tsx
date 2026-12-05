import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowUp, CheckCircle, Cube01, HelpCircle, MessageChatSquare, Microphone01, Recording02, Send01, StopCircle, XClose, XCircle } from '@untitledui/icons'
import type { VoiceMode } from '@/lib/dictation'
import { dictate, joinText, speechSupported, type Dictation } from '@/lib/stt'
import { EARTH_ONE_WAY_MS } from '@/lib/earth'
import { stopSpeech } from '@/lib/speech'
import { cn } from '@/lib/utils'
import { onScreen, ringAround } from '@/lib/videoMap'
import type { FeedItem, Spot, Step, VisualLabels } from '@/types'

// three.js only loads when someone opens View details.
const Arm3D = lazy(() => import('./Arm3D'))

export type Details = { labels: VisualLabels; steps: Step[]; side: 'left' | 'right' }

const TONE_ICON = { info: Send01, pass: CheckCircle, fix: XCircle, unsure: HelpCircle } as const
const TONE_COLOR = { info: 'text-foreground', pass: 'text-pass', fix: 'text-fix', unsure: 'text-unsure' } as const
const SWEEP_MS = 1800

// The photo sent to Earth, mirrored and cropped to 16:9 like the live camera, with a ring where the AI looked.
function Shot({ src, spot, tone }: { src: string; spot: Spot; tone: FeedItem['tone'] }) {
  const [size, setSize] = useState<[number, number]>([16, 9])
  const ring = spot.point ? ringAround(spot.point, spot.box, size[0], size[1], 16, 9) : null
  return (
    <div className="relative mt-2 overflow-hidden rounded-2xl">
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

// The bar beside "Sending to Earth": a white fill for how far the message has travelled, and a
// fainter fill that keeps filling the rest of the bar while it is in transit. All cards move in
// step. No animation with reduced motion.
function Transmit({ progress }: { progress: number }) {
  const [delay] = useState(() => -(Date.now() % SWEEP_MS))
  const done = `${progress * 100}%`
  return (
    <span className="relative h-1 w-20 shrink-0 overflow-hidden rounded-full bg-border" aria-hidden>
      <span className="absolute inset-y-0 left-0 bg-foreground transition-[width] duration-1000" style={{ width: done }} />
      <span className="absolute inset-y-0 right-0 motion-reduce:hidden" style={{ left: done }}>
        <span
          className="block h-full origin-left bg-foreground/40"
          style={{ animation: `uplink-fill ${SWEEP_MS}ms ease-out ${delay}ms infinite` }}
        />
      </span>
    </span>
  )
}

// An update sent to Earth: transmission status, then title and verdict, photo, one detail sentence, and
// metadata only where it adds something (checks have none).
function Uplink({ item, now }: { item: FeedItem; now: number }) {
  const Icon = TONE_ICON[item.tone]
  const progress = Math.min(1, (now - item.at) / EARTH_ONE_WAY_MS)
  const left = item.at + EARTH_ONE_WAY_MS - now
  const mins = Math.ceil(left / 60_000)
  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 rounded-[20px] border border-border bg-card p-4 duration-300">
      <div className="label flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
        <Send01 size={14} className="shrink-0" />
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
        <div className="text-base leading-snug font-semibold">{item.title}</div>
        {item.verdict && (
          <span className={cn('ml-auto flex shrink-0 items-center gap-1.5 text-sm font-semibold', TONE_COLOR[item.tone])}>
            <Icon size={16} />
            {item.verdict}
          </span>
        )}
      </div>
      {item.image && <Shot src={item.image} spot={item} tone={item.tone} />}
      {item.text && (
        <p className="mt-2 text-[15px] leading-relaxed">
          {item.text}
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
      aria-label="Open the chat with Earth and the coach"
      className="absolute top-6 right-6 flex h-12 items-center gap-2 rounded-full border border-border bg-background pr-2 pl-4 text-base font-medium transition-[scale,background-color] duration-150 ease-(--ease-out-strong) hover:bg-accent active:scale-[0.96]"
    >
      <MessageChatSquare size={20} />
      Chat
      <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-foreground px-2 text-sm font-semibold text-background tabular-nums">
        {count}
      </span>
    </button>
  )
}

// Type to the coach from the bottom of the feed. Empty sends are ignored; the button only
// disables while an answer is on its way.
// voice / onToggleVoice: hands-free mode lives in the app (the step card can switch it on too).
function Composer({
  onSend,
  sending,
  voice,
  onToggleVoice,
  heard = '',
  voiceNote = '',
}: {
  onSend: (text: string) => void
  sending: boolean
  voice: VoiceMode
  onToggleVoice: () => void
  heard?: string // hands-free: what it's hearing right now
  voiceNote?: string // hands-free: why it stopped (mic blocked...)
}) {
  const [text, setText] = useState('')
  const [mic, setMic] = useState<'idle' | 'starting' | 'recording' | 'transcribing'>('idle')
  const [note, setNote] = useState('')
  const dict = useRef<Dictation | null>(null)
  const before = useRef('') // what was typed before the mic went on
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => () => dict.current?.cancel(), [])

  // A note (didn't catch that, mic blocked) clears itself after a few seconds.
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(''), 6000)
    return () => clearTimeout(t)
  }, [note])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const q = text.trim()
    if (!q || sending || mic !== 'idle') return
    onSend(q)
    setText('')
  }

  // Tap to talk, tap again to stop. Words appear in the box while you talk, to check or edit.
  async function toggleMic() {
    if (mic === 'transcribing' || mic === 'starting') return
    if (mic === 'recording') return dict.current?.stop()
    stopSpeech() // so the mic doesn't hear the coach
    setNote('')
    before.current = text.trim()
    setMic('starting')
    try {
      dict.current = await dictate({
        onText: t => setText(joinText(before.current, t).slice(0, 300)),
        onTranscribing: () => setMic('transcribing'),
        onDone: (t, error) => {
          dict.current = null
          setMic('idle')
          setText(joinText(before.current, t).slice(0, 300))
          if (error) setNote(error)
          else if (!t) setNote("Didn't catch that. Tap the mic and try again.")
          input.current?.focus()
        },
      })
      setMic(m => (m === 'starting' ? 'recording' : m))
    } catch {
      setMic('idle')
      setNote('Chrome is blocking the microphone. Allow it from the icon in the address bar, then try again.')
    }
  }

  const placeholder =
    voice !== 'off'
      ? heard
        ? `“${heard}”`
        : voice === 'hearing'
          ? 'Hearing you…'
          : voice === 'transcribing'
            ? 'Writing it down…'
            : voice === 'starting'
              ? 'Starting the mic…'
              : sending
                ? 'Getting the answer…'
                : 'Listening. Just talk.'
      : mic === 'starting'
        ? 'Starting the mic…'
        : mic === 'recording'
          ? 'Listening… tap the mic when you’re done'
          : mic === 'transcribing'
            ? 'Writing it down…'
            : 'Ask the coach…'
  const ghost =
    'flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-[scale,background-color,color] duration-150 ease-(--ease-out-strong) hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-foreground focus-visible:outline-solid active:scale-[0.92] disabled:opacity-40 motion-reduce:transition-none'
  const circle =
    'flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-[scale,opacity] duration-150 ease-(--ease-out-strong) hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground focus-visible:outline-solid active:scale-[0.92] disabled:opacity-40 motion-reduce:transition-none'
  const canDictate = speechSupported()
  const typed = text.trim().length > 0
  const shown = note || voiceNote

  return (
    <form onSubmit={submit} className="px-3 pt-1 pb-3">
      {shown && (
        <p role="status" className="animate-in fade-in mb-2 px-2 text-sm text-unsure duration-200">
          {shown}
        </p>
      )}
      <label htmlFor="ask-coach" className="sr-only">
        Ask the coach
      </label>
      <div className="flex items-center gap-1 rounded-full border border-border bg-muted py-1.5 pr-1.5 pl-4 transition-[border-color] duration-150 focus-within:border-input">
        <input
          ref={input}
          id="ask-coach"
          name="question"
          type="text"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={300}
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={placeholder}
          className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
        />
        {canDictate && voice === 'off' && (
          <button
            type="button"
            onClick={toggleMic}
            disabled={mic === 'transcribing' || mic === 'starting'}
            aria-pressed={mic === 'recording'}
            aria-label={mic === 'recording' ? 'Stop talking' : 'Talk instead of typing'}
            title="Dictate"
            className={cn(ghost, mic === 'recording' && 'bg-foreground text-background hover:bg-foreground hover:text-background')}
          >
            {mic === 'recording' ? <StopCircle size={20} /> : <Microphone01 size={20} />}
          </button>
        )}
        {typed && voice === 'off' ? (
          <button type="submit" disabled={sending || mic !== 'idle'} aria-label={sending ? 'Waiting for the answer' : 'Send'} className={circle}>
            <ArrowUp size={20} />
          </button>
        ) : canDictate ? (
          <button
            type="button"
            onClick={onToggleVoice}
            disabled={voice === 'starting' || mic !== 'idle'}
            aria-pressed={voice !== 'off'}
            aria-label={voice !== 'off' ? 'Turn voice mode off' : 'Voice mode: just talk, no buttons'}
            title={voice !== 'off' ? 'End voice mode' : 'Voice mode'}
            className={cn(circle, voice !== 'off' && 'ring-2 ring-foreground/30 ring-offset-2 ring-offset-muted')}
          >
            {voice !== 'off' ? <XClose size={20} /> : <Recording02 size={20} />}
          </button>
        ) : (
          <button type="submit" disabled={sending || !typed} aria-label="Send" className={circle}>
            <Send01 size={20} />
          </button>
        )}
      </div>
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
        className="mt-2 flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-sm font-medium transition-[scale,background-color] duration-150 ease-(--ease-out-strong) hover:bg-input focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground focus-visible:outline-solid active:scale-[0.97] motion-reduce:transition-none"
      >
        <Cube01 size={16} />
        {expanded ? 'Hide details' : 'View details'}
      </button>
      {expanded && (
        <Suspense fallback={<div className="mt-2 aspect-video w-full rounded-2xl border border-border" />}>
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
  voice = 'off',
  onToggleVoice = () => {},
  heard = '',
  voiceNote = '',
}: {
  items: FeedItem[]
  open: boolean
  onClose: () => void
  onSend?: (text: string) => void
  sending?: boolean
  details?: Details
  voice?: VoiceMode
  onToggleVoice?: () => void
  heard?: string
  voiceNote?: string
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

  // Only the latest step instruction keeps View details; older ones are just text.
  const lastStep = details ? [...items].reverse().find(i => i.kind === 'ai' && i.stepId)?.id : undefined

  return (
    <aside
      className={cn(
        'absolute inset-y-0 right-0 z-20 flex w-[420px] flex-col border-l border-border bg-background transition-transform duration-300 ease-(--ease-out-strong)',
        open ? 'translate-x-0' : 'pointer-events-none translate-x-full',
      )}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <div className="min-w-0">
          <div className="text-base font-semibold">Link to Earth</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label="Close"
        >
          <XClose size={18} />
        </button>
      </div>
      <div ref={list} className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain px-4 pb-4">
        {items.map(item =>
          item.kind === 'earth' ? (
            <Uplink key={item.id} item={item} now={now} />
          ) : (
            <div
              key={item.id}
              className={cn(
                'animate-in fade-in slide-in-from-bottom-2 w-fit max-w-[85%] rounded-[20px] px-4 py-2.5 text-[15px] leading-relaxed duration-300',
                item.kind === 'crew' ? 'ml-auto rounded-br-md bg-foreground text-background' : 'rounded-bl-md bg-muted',
                shown === item.id && item.id === lastStep && 'w-full max-w-none',
              )}
            >
              <span className="sr-only">{item.kind === 'crew' ? 'Crew: ' : 'Coach: '}</span>
              {item.text}
              {item.id === lastStep && details && (
                <StepDetails item={item} details={details} expanded={shown === item.id && open} onToggle={() => setShown(s => (s === item.id ? null : item.id))} />
              )}
            </div>
          ),
        )}
        {sending && (
          <div className="animate-in fade-in w-fit rounded-[20px] rounded-bl-md bg-muted px-4 py-2.5 text-[15px] text-muted-foreground duration-300" role="status">
            Getting the answer…
          </div>
        )}
      </div>
      {onSend && <Composer onSend={onSend} sending={sending} voice={voice} onToggleVoice={onToggleVoice} heard={heard} voiceNote={voiceNote} />}
    </aside>
  )
}
