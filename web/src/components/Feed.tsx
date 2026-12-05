import { useEffect, useRef, useState } from 'react'
import { ArrowUp, CheckCircle, HelpCircle, MessageChatSquare, Microphone01, Recording02, Send01, StopCircle, XClose, XCircle } from '@untitledui/icons'
import { dictationSupported, startRecording, startVoiceMode, type Recording, type VoiceState } from '@/lib/dictation'
import { EARTH_ONE_WAY_MS } from '@/lib/earth'
import { isSpeaking, stopSpeech } from '@/lib/speech'
import { cn } from '@/lib/utils'
import type { FeedItem } from '@/types'

const hhmmss = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })
const TONE_ICON = { info: Send01, pass: CheckCircle, fix: XCircle, unsure: HelpCircle } as const
const TONE_COLOR = { info: 'text-foreground', pass: 'text-pass', fix: 'text-fix', unsure: 'text-unsure' } as const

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
      {n < text.length && <span className="ml-0.5 inline-block h-4 w-2 translate-y-0.5 bg-foreground/70" />}
    </>
  )
}

// The photo sent to Earth, mirrored like the live camera, with a ring where the AI looked.
function Shot({ src, point, tone }: { src: string; point?: [number, number] | null; tone: FeedItem['tone'] }) {
  return (
    <div className="relative mt-2 overflow-hidden rounded-2xl">
      <img src={src} alt="" className="aspect-video w-full -scale-x-100 object-cover" />
      {point && (
        <span
          className={cn('absolute size-14 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px]', RING_COLOR[tone])}
          style={{ left: `${(1 - point[0]) * 100}%`, top: `${point[1] * 100}%` }}
        />
      )}
    </div>
  )
}

const RING_COLOR = { info: 'border-foreground', pass: 'border-pass', fix: 'border-fix', unsure: 'border-unsure' } as const

function Uplink({ item, now, live }: { item: FeedItem; now: number; live: boolean }) {
  const Icon = TONE_ICON[item.tone]
  const progress = Math.min(1, (now - item.at) / EARTH_ONE_WAY_MS)
  const left = item.at + EARTH_ONE_WAY_MS - now
  const mins = Math.ceil(left / 60_000)
  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 rounded-[20px] border border-border bg-card p-4 duration-300">
      <div className="label flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
        <Icon size={14} className={TONE_COLOR[item.tone]} />
        {left > 0 ? (
          <>
            Sending to Earth
            <span className="h-1 w-16 overflow-hidden rounded-full bg-border">
              <span className="block h-full bg-foreground transition-[width] duration-1000" style={{ width: `${progress * 100}%` }} />
            </span>
            {mins} min
          </>
        ) : (
          'Received on Earth'
        )}
        <span className="ml-auto">{hhmmss(item.at)}</span>
      </div>
      {item.image && <Shot src={item.image} point={item.point} tone={item.tone} />}
      <div className="mt-2 text-[15px] leading-relaxed whitespace-pre-line">
        <Typed text={item.text} live={live} />
      </div>
    </div>
  )
}

export function ChatButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open the link to Earth"
      className="absolute top-6 right-6 flex size-16 items-center justify-center rounded-full border border-border bg-card/90 shadow-lg backdrop-blur transition-[scale,background-color] duration-150 ease-(--ease-out-strong) hover:bg-accent active:scale-[0.95]"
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
  const [mic, setMic] = useState<'idle' | 'recording' | 'transcribing'>('idle')
  const [voice, setVoice] = useState<'off' | 'starting' | VoiceState>('off')
  const rec = useRef<Recording | null>(null)
  const stopVoice = useRef<(() => void) | null>(null)
  const input = useRef<HTMLInputElement>(null)
  // Voice mode reads these from the audio thread's callback, so keep them current.
  const live = useRef({ onSend, sending })
  useEffect(() => {
    live.current = { onSend, sending }
  })

  useEffect(
    () => () => {
      rec.current?.cancel()
      stopVoice.current?.()
    },
    [],
  )

  // Hands-free: talk, pause, and it sends. The coach answers out loud, then it listens again.
  async function toggleVoice() {
    if (voice !== 'off') {
      stopVoice.current?.()
      stopVoice.current = null
      setVoice('off')
      return
    }
    setVoice('starting')
    try {
      stopSpeech()
      stopVoice.current = await startVoiceMode(
        words => live.current.onSend(words),
        setVoice,
        () => isSpeaking() || live.current.sending,
      )
    } catch {
      setVoice('off') // mic blocked or missing
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const q = text.trim()
    if (!q || sending || mic !== 'idle') return
    onSend(q)
    setText('')
  }

  // Tap to talk, tap again to stop. The words land in the box to check or edit, like dictation.
  async function toggleMic() {
    if (mic === 'transcribing') return
    if (mic === 'recording') {
      const r = rec.current
      rec.current = null
      setMic('transcribing')
      const words = r ? await r.stop() : null
      setMic('idle')
      if (words) setText(t => (t.trim() ? `${t.trim()} ${words}` : words).slice(0, 300))
      input.current?.focus()
      return
    }
    try {
      stopSpeech() // so the mic doesn't hear the coach
      rec.current = await startRecording()
      setMic('recording')
    } catch {
      setMic('idle') // mic blocked or missing: typing still works
    }
  }

  const placeholder =
    voice === 'hearing'
      ? 'Hearing you…'
      : voice === 'transcribing'
        ? 'Writing it down…'
        : voice !== 'off'
          ? sending
            ? 'Getting the answer…'
            : 'Voice mode on · just talk'
          : mic === 'recording'
            ? 'Listening… tap the mic to stop'
            : mic === 'transcribing'
              ? 'Writing it down…'
              : 'Ask the coach…'
  const ghost =
    'flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-[scale,background-color,color] duration-150 ease-(--ease-out-strong) hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-foreground focus-visible:outline-solid active:scale-[0.92] disabled:opacity-40 motion-reduce:transition-none'
  const circle =
    'flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-[scale,opacity] duration-150 ease-(--ease-out-strong) hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground focus-visible:outline-solid active:scale-[0.92] disabled:opacity-40 motion-reduce:transition-none'
  const canDictate = dictationSupported()
  const typed = text.trim().length > 0

  return (
    <form onSubmit={submit} className="px-3 pt-1 pb-3">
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
            disabled={mic === 'transcribing'}
            aria-pressed={mic === 'recording'}
            aria-label={mic === 'recording' ? 'Stop and transcribe' : 'Talk instead of typing'}
            title="Dictate"
            className={cn(ghost, mic === 'recording' && 'animate-pulse bg-foreground text-background hover:bg-foreground hover:text-background')}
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
            onClick={toggleVoice}
            disabled={voice === 'starting' || mic !== 'idle'}
            aria-pressed={voice !== 'off'}
            aria-label={voice !== 'off' ? 'Turn voice mode off' : 'Voice mode: just talk, no buttons'}
            title={voice !== 'off' ? 'End voice mode' : 'Voice mode'}
            className={cn(circle, voice !== 'off' && 'ring-2 ring-foreground/30 ring-offset-2 ring-offset-muted', voice === 'hearing' && 'animate-pulse')}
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

// Slides in over the right side of the camera page.
export function Feed({
  items,
  open,
  onClose,
  onSend,
  sending = false,
}: {
  items: FeedItem[]
  open: boolean
  onClose: () => void
  onSend?: (text: string) => void
  sending?: boolean
}) {
  const [now, setNow] = useState(() => Date.now())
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
        'absolute inset-y-0 right-0 z-20 flex w-[420px] flex-col border-l border-border bg-background/95 backdrop-blur-xl transition-transform duration-300 ease-(--ease-out-strong)',
        open ? 'translate-x-0' : 'pointer-events-none translate-x-full',
      )}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <div className="min-w-0">
          <div className="text-base font-semibold">Link to Earth</div>
          <div className="text-sm text-muted-foreground">20 min each way</div>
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
            <Uplink key={item.id} item={item} now={now} live={item.id === lastEarth} />
          ) : (
            <div
              key={item.id}
              className={cn(
                'animate-in fade-in slide-in-from-bottom-2 w-fit max-w-[85%] rounded-[20px] px-4 py-2.5 text-[15px] leading-relaxed duration-300',
                item.kind === 'crew' ? 'ml-auto rounded-br-md bg-foreground text-background' : 'rounded-bl-md bg-muted',
              )}
            >
              <span className="sr-only">{item.kind === 'crew' ? 'Crew: ' : 'Flight Surgeon: '}</span>
              {item.text}
            </div>
          ),
        )}
        {sending && (
          <div className="animate-in fade-in w-fit rounded-[20px] rounded-bl-md bg-muted px-4 py-2.5 text-[15px] text-muted-foreground duration-300" role="status">
            <span className="animate-pulse">Thinking…</span>
          </div>
        )}
      </div>
      {onSend && <Composer onSend={onSend} sending={sending} />}
    </aside>
  )
}
