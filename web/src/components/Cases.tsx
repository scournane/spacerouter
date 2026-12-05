import { AlertCircle, CheckCircle, HeartHand, Plus } from '@untitledui/icons'
import { cn } from '@/lib/utils'
import type { FeedItem, Phase, Protocol } from '@/types'

// One injury being treated. Each keeps its own intake, steps, checks and chat.
export type CaseSummary = {
  id: string
  number: number
  createdAt: number
  phase: Phase
  index: number
  answers: { question: string; answer: string }[]
  feed: FeedItem[]
  label?: string // a custom injury, as the crew typed it
  total?: number // steps in this case's protocol
}

function title(c: CaseSummary, protocol: Protocol | null) {
  if (c.label) return c.label.charAt(0).toUpperCase() + c.label.slice(1)
  const answer = (id: string) => {
    const q = protocol?.intake.find(i => i.id === id)?.question
    return c.answers.find(a => a.question === q)?.answer
  }
  const where = answer('where')
  const who = answer('patient')
  if (where) return `${where}${who ? ` · ${who === 'Me' ? 'me' : who.replace(/^A /, '').toLowerCase()}` : ''}`
  return `Injury ${c.number}`
}

function status(c: CaseSummary, protocol: Protocol | null) {
  const n = c.total ?? protocol?.steps.length ?? 0
  switch (c.phase) {
    case 'start':
      return 'Systems check'
    case 'intake':
      return 'Intake'
    case 'running':
      return `Step ${c.index + 1} of ${n}`
    case 'help':
      return 'Get help'
    case 'stopped':
      return 'Outside this protocol'
    case 'done':
      return 'Handed off to Earth'
  }
}

const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export function CaseList({
  cases,
  activeId,
  protocol,
  onSelect,
  onNew,
}: {
  cases: CaseSummary[]
  activeId: string
  protocol: Protocol | null
  onSelect: (id: string) => void
  onNew: () => void
}) {
  return (
    <nav aria-label="Injuries" className="flex w-72 shrink-0 flex-col border-r border-border bg-card">
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <span className="text-base font-semibold">Injuries</span>
        <button
          type="button"
          onClick={onNew}
          aria-label="New injury"
          title="New injury"
          className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground transition-[scale,background-color,color] duration-150 ease-(--ease-out-strong) hover:bg-accent hover:text-foreground active:scale-[0.92]"
        >
          <Plus size={18} />
        </button>
      </div>
      <ul className="flex-1 space-y-1 overflow-y-auto px-2 pb-3">
        {[...cases].reverse().map(c => {
          const last = [...c.feed].reverse().find(i => i.kind !== 'earth')
          const Icon = c.phase === 'done' ? CheckCircle : c.phase === 'help' || c.phase === 'stopped' ? AlertCircle : HeartHand
          const tone = c.phase === 'done' ? 'text-pass' : c.phase === 'help' || c.phase === 'stopped' ? 'text-fix' : 'text-foreground'
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onSelect(c.id)}
                aria-current={c.id === activeId ? 'true' : undefined}
                className={cn(
                  'flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors duration-150',
                  c.id === activeId ? 'bg-accent' : 'hover:bg-muted',
                )}
              >
                <span className={cn('mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-muted', tone)}>
                  <Icon size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-[15px] font-medium">{title(c, protocol)}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{time(last?.at ?? c.createdAt)}</span>
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {status(c, protocol)}
                    {last ? ` · ${last.text}` : ''}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
