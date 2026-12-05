import { useEffect, useRef, useState } from 'react'
import { CheckCircle, HelpCircle, Send01, XClose, XCircle } from '@untitledui/icons'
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
      {item.image && <img src={item.image} alt="" className="mt-2 aspect-video w-full rounded-(--radius) -scale-x-100 object-cover" />}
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

export function Feed({ items, onClose }: { items: FeedItem[]; onClose: () => void }) {
  const [now, setNow] = useState(() => Date.now())
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' })
  }, [items.length])

  const lastEarth = [...items].reverse().find(i => i.kind === 'earth')?.id

  return (
    <aside className="flex w-[400px] shrink-0 flex-col border-l">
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
    </aside>
  )
}
