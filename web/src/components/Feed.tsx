import { useEffect, useRef, useState } from 'react'
import { CheckCircle, HelpCircle, MessageChatSquare, Send01, XClose, XCircle } from '@untitledui/icons'
import { EARTH_ONE_WAY_MS } from '@/lib/earth'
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
    <div className="relative mt-2 overflow-hidden rounded-(--radius)">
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
    <div className="animate-in fade-in slide-in-from-bottom-2 rounded-(--radius) border border-border p-3 duration-300">
      <div className="label flex items-center gap-2 text-xs text-muted-foreground">
        <Icon size={14} className={TONE_COLOR[item.tone]} /> To Earth · {hhmmss(item.at)}
      </div>
      {item.image && <Shot src={item.image} point={item.point} tone={item.tone} />}
      <div className="mt-2 font-mono text-sm leading-snug whitespace-pre-line">
        <Typed text={item.text} live={live} />
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-border">
        <div className="h-full bg-foreground transition-[width] duration-1000" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="mt-1 text-xs text-muted-foreground tabular-nums">
        {left > 0 ? `Reaches Earth in ${mins} min` : 'Received on Earth'}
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

// Slides in over the right side of the camera page. Children (the ask box) sit under the messages.
export function Feed({ items, open, onClose, children }: { items: FeedItem[]; open: boolean; onClose: () => void; children?: React.ReactNode }) {
  const [now, setNow] = useState(() => Date.now())
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' })
  }, [items.length, open])

  const lastEarth = [...items].reverse().find(i => i.kind === 'earth')?.id

  return (
    <aside
      className={cn(
        'absolute inset-y-0 right-0 z-20 flex w-[420px] flex-col border-l bg-black/95 transition-transform duration-300 ease-(--ease-out-strong)',
        open ? 'translate-x-0' : 'pointer-events-none translate-x-full',
      )}
      aria-hidden={!open}
    >
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <span className="label">Link to Earth</span>
        <span className="text-sm text-muted-foreground">· 20 min each way</span>
        <button type="button" onClick={onClose} className="ml-auto text-muted-foreground hover:text-foreground" aria-label="Close">
          <XClose size={20} />
        </button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {items.map(item =>
          item.kind === 'earth' ? (
            <Uplink key={item.id} item={item} now={now} live={item.id === lastEarth} />
          ) : (
            <div
              key={item.id}
              className={cn(
                'animate-in fade-in slide-in-from-bottom-2 max-w-[85%] rounded-(--radius) px-3 py-2 text-sm duration-300',
                item.kind === 'crew' ? 'ml-auto bg-foreground text-background' : 'border border-border',
              )}
            >
              <div className={cn('label mb-0.5 text-[11px]', item.kind === 'crew' ? 'text-background/60' : 'text-muted-foreground')}>
                {item.kind === 'crew' ? 'Crew' : 'Flight Surgeon'}
              </div>
              {item.text}
            </div>
          ),
        )}
        <div ref={end} />
      </div>
      {open && children && <div className="border-t p-4">{children}</div>}
    </aside>
  )
}
