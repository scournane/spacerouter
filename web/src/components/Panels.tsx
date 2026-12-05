import { useState } from 'react'
import {
  AlertTriangle,
  Camera01,
  CheckCircle,
  CheckVerified01,
  CpuChip01,
  Globe02,
  HelpCircle,
  Loading02,
  RefreshCcw01,
  Send01,
  Signal01,
  Wifi,
  XCircle,
} from '@untitledui/icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { EARTH_ONE_WAY_MS } from '@/lib/earth'
import type { FeedItem, Health, RunCheck, Verdict } from '@/types'

function Tag({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn('label inline-flex items-center gap-2 rounded-(--radius) border px-3 py-1.5', className)}>
      {children}
    </span>
  )
}

const PHASES = ['Assess', 'Treat', 'Hand off'] as const

export function TopBar({
  stage,
  health,
  onToggleMars,
  onReset,
}: {
  stage: number | null
  health: Health | null
  onToggleMars: () => void
  onReset: () => void
}) {
  const local = health?.mode === 'local'
  return (
    <header className="flex items-center gap-6 border-b px-6 py-3">
      <span className="text-xl font-bold tracking-[0.1em] uppercase">Flight Surgeon</span>

      <ol className="flex items-center gap-3">
        {PHASES.map((name, i) => {
          const done = stage !== null && i < stage
          const current = stage === i
          return (
            <li key={name} className="flex items-center gap-3">
              {i > 0 && (
                <span className="relative h-px w-10 overflow-hidden bg-border">
                  <span
                    className="absolute inset-y-0 left-0 bg-pass transition-[width] duration-700 ease-out"
                    style={{ width: stage !== null && i <= stage ? '100%' : '0%' }}
                  />
                </span>
              )}
              <span
                className={cn(
                  'label flex items-center gap-1.5 transition-colors duration-500',
                  done ? 'text-pass' : current ? 'text-foreground' : 'text-faint',
                )}
              >
                {done && <CheckCircle size={14} />}
                {name}
              </span>
            </li>
          )
        })}
      </ol>

      <span className="mr-auto" />

      <button type="button" onClick={onToggleMars} title="Mars mode (M)">
        <Tag className={cn(local ? 'border-fix text-fix' : 'text-muted-foreground')}>
          {local ? <CpuChip01 size={16} /> : <Signal01 size={16} />}
          {local ? 'Mars mode · on-device AI' : 'Cloud AI'}
        </Tag>
      </button>
      <button type="button" onClick={onReset} className="label flex items-center gap-2 text-muted-foreground hover:text-foreground">
        <RefreshCcw01 size={16} /> Reset
      </button>
    </header>
  )
}

export type CheckState = 'checking' | 'ok' | 'off' | 'fail'
export type CheckRowData = { icon: typeof Wifi; label: string; state: CheckState; detail: string }

export const CONNECT_ICONS = { camera: Camera01, network: Wifi, cloud: Globe02, local: CpuChip01, earth: Send01 }

function StatusIcon({ state }: { state: CheckState }) {
  if (state === 'checking') return <Loading02 size={22} className="animate-spin text-muted-foreground" />
  if (state === 'ok') return <CheckCircle size={22} className="text-pass" />
  if (state === 'off') return <AlertTriangle size={22} className="text-unsure" />
  return <XCircle size={22} className="text-fix" />
}

// The page before the camera: what this is, and a vertical timeline of systems coming up.
export function StartPage({
  rows,
  shown,
  status,
  ready,
  onStart,
}: {
  rows: CheckRowData[]
  shown: number
  status: string | null
  ready: boolean
  onStart: () => void
}) {
  return (
    <div className="absolute inset-0 grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-center gap-16 bg-black px-16">
      <div className="max-w-[620px]">
        <div className="text-[64px] leading-none font-bold tracking-[0.02em] uppercase">Flight Surgeon</div>
        <p className="mt-6 text-2xl leading-snug">
          Flight Surgeon watches your hands through the camera and checks each step as you treat an injury.
          If something is off, it tells you how to fix it right away, and it keeps doctors on Earth updated as you work.
        </p>
        <BigButton onClick={onStart} disabled={!ready} className="mt-12 px-12 text-2xl">
          {ready ? 'Start' : 'Preparing…'}
        </BigButton>
      </div>

      <div>
        <div className="label flex items-center gap-3 text-muted-foreground">
          {!status && <Loading02 size={16} className="animate-spin" />}
          {status ?? 'Systems check'}
        </div>
        <ol className="relative mt-6 ml-3 border-l border-border">
          {rows.slice(0, shown).map(r => (
            <li key={r.label} className="animate-in fade-in slide-in-from-left-2 relative pb-7 pl-9 duration-500">
              <span className="absolute -left-[12px] top-0.5 bg-black">
                <StatusIcon state={r.state} />
              </span>
              <div className="label flex items-center gap-2 text-lg">
                <r.icon size={18} className="text-muted-foreground" /> {r.label}
              </div>
              <div className={cn('mt-1 text-lg', r.state === 'ok' ? 'text-foreground' : r.state === 'checking' ? 'text-muted-foreground' : 'text-unsure')}>
                {r.detail}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

// One question at a time before the camera starts.
export function IntakePage({
  question,
  options,
  index,
  total,
  answers,
  onAnswer,
}: {
  question: string
  options: { label: string; stop?: boolean }[]
  index: number
  total: number
  answers: { question: string; answer: string }[]
  onAnswer: (option: { label: string; stop?: boolean }) => void
}) {
  return (
    <div className="absolute inset-0 flex flex-col justify-center bg-black px-16">
      <div className="max-w-[860px]">
        <div className="label text-muted-foreground">
          Intake · {index + 1} of {total}
        </div>
        <div className="mt-3 h-1 w-full max-w-[420px] overflow-hidden rounded-full bg-border">
          <div className="h-full bg-foreground transition-[width] duration-500 ease-(--ease-out-strong)" style={{ width: `${(index / total) * 100}%` }} />
        </div>
        <div key={question} className="animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="mt-8 text-[48px] leading-tight font-bold">{question}</div>
          <div className="mt-8 flex flex-wrap gap-4">
            {options.map(o => (
              <BigButton key={o.label} onClick={() => onAnswer(o)} className="text-lg tracking-[0.06em]">
                {o.label}
              </BigButton>
            ))}
          </div>
        </div>
        {answers.length > 0 && (
          <ol className="mt-12 space-y-2 text-lg text-muted-foreground">
            {answers.map(a => (
              <li key={a.question} className="flex gap-3">
                <CheckCircle size={20} className="mt-1 text-pass" /> {a.question} <span className="text-foreground">{a.answer}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}

// The one card at the bottom of the camera: what to do now, and the action for it.
export function ActionCard({ label, text, children }: { label: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="absolute inset-x-6 bottom-6 flex items-center gap-6 rounded-(--radius) border border-border bg-black/85 px-7 py-5">
      <div className="min-w-0 flex-1">
        <div className="label text-muted-foreground">{label}</div>
        <div key={text} className="animate-in fade-in mt-1 text-3xl leading-tight font-medium duration-300">
          {text}
        </div>
      </div>
      {children}
    </div>
  )
}

export function BigButton({ className, ...props }: React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'label flex h-16 shrink-0 items-center gap-3 rounded-(--radius) border-2 border-foreground px-8 text-xl font-bold transition-[background-color,scale] duration-150 ease-(--ease-out-strong) hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground active:scale-[0.97] disabled:border-faint disabled:text-faint disabled:active:scale-100 motion-reduce:transition-none',
        className,
      )}
      {...props}
    />
  )
}

const VERDICT_STYLE = {
  idle: { box: '', icon: null },
  checking: { box: 'border border-border bg-black/85 text-foreground', icon: Loading02 },
  pass: { box: 'bg-pass text-white', icon: CheckCircle },
  fix: { box: 'bg-fix text-white', icon: XCircle },
  unsure: { box: 'bg-unsure text-black', icon: HelpCircle },
  help: { box: 'bg-fix text-white', icon: AlertTriangle },
  done: { box: 'bg-pass text-white', icon: CheckVerified01 },
} as const

export function VerdictBanner({ verdict }: { verdict: Verdict }) {
  if (verdict.kind === 'idle' || verdict.kind === 'done') return null
  const { box, icon: Icon } = VERDICT_STYLE[verdict.kind]
  const checking = verdict.kind === 'checking'
  return (
    <div className={cn('animate-in fade-in slide-in-from-top-2 absolute inset-x-6 top-6 flex items-center gap-5 rounded-(--radius) px-7 py-5 duration-300', box)}>
      {Icon && <Icon size={checking ? 36 : 56} className={cn('shrink-0', checking && 'animate-spin')} />}
      <div>
        <div className={cn('font-bold tracking-[0.02em] uppercase', checking ? 'text-3xl' : 'text-[64px] leading-none')}>
          {verdict.title}
        </div>
        {verdict.reason && <div className="mt-2 text-xl">{verdict.reason}</div>}
      </div>
    </div>
  )
}

const hhmmss = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })

export function Handoff({ summary, uplinks, checks }: { summary: string; uplinks: FeedItem[]; checks: RunCheck[] }) {
  const now = Date.now()
  return (
    <div className="absolute inset-0 grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-8 overflow-y-auto bg-black/95 p-8">
      <div>
        <div className="flex items-center gap-4">
          <CheckVerified01 size={52} className="text-pass" />
          <div className="text-[64px] leading-none font-bold tracking-[0.02em] text-pass uppercase">Complete</div>
        </div>
        <div className="mt-3 text-xl">{summary}</div>

        <div className="label mt-8 text-muted-foreground">Sent to Earth</div>
        <ol className="mt-3 ml-2.5 border-l border-border">
          {uplinks.map(p => {
            const left = p.at + EARTH_ONE_WAY_MS - now
            return (
              <li key={p.id} className="relative pb-4 pl-6">
                <Send01 size={18} className="absolute top-0.5 -left-2.5 bg-black text-muted-foreground" />
                <div className="text-lg">{p.text.split('\n')[0]}</div>
                <div className="text-sm text-muted-foreground tabular-nums">
                  Mars {hhmmss(p.at)} · {left > 0 ? `reaches Earth in ${Math.ceil(left / 60_000)} min` : 'received on Earth'}
                </div>
              </li>
            )
          })}
        </ol>
      </div>

      <div>
        <div className="label text-muted-foreground">Training record</div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {checks.map((c, i) => (
            <div key={i} className="overflow-hidden rounded-(--radius) border border-border">
              {c.image && <img src={c.image} alt="" className="aspect-video w-full -scale-x-100 object-cover" />}
              <div className="flex items-start gap-2 p-3">
                {c.answer === 'yes' ? (
                  <CheckCircle size={20} className="mt-0.5 shrink-0 text-pass" />
                ) : c.answer === 'no' ? (
                  <XCircle size={20} className="mt-0.5 shrink-0 text-fix" />
                ) : (
                  <HelpCircle size={20} className="mt-0.5 shrink-0 text-unsure" />
                )}
                <div>
                  <div className="font-semibold">{c.stepTitle}</div>
                  <div className="text-muted-foreground">{c.reason}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// Type to the coach. The question and answer go in the feed above this box (and the answer
// is spoken), so this only holds the box. Empty submits are ignored; the button only disables
// while a question is in flight.
export function AskPanel({ onAsk, asking }: { onAsk: (q: string) => void; asking: boolean }) {
  const [text, setText] = useState('')
  function submit(e: React.FormEvent) {
    e.preventDefault()
    const q = text.trim()
    if (!q || asking) return
    onAsk(q)
    setText('')
  }
  return (
    <form onSubmit={submit}>
      <label htmlFor="ask-coach" className="label text-muted-foreground">
        Ask the coach
      </label>
      <div className="mt-3 flex gap-3 short:mt-2">
        <input
          id="ask-coach"
          name="question"
          type="text"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={300}
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="How tight should the strap be…"
          className="h-12 short:h-11 min-w-0 flex-1 rounded-(--radius) border border-input bg-transparent px-4 text-lg text-foreground transition-[border-color] duration-150 placeholder:text-muted-foreground hover:border-muted-foreground focus-visible:border-foreground focus-visible:outline-none"
        />
        <Button
          type="submit"
          variant="outline"
          disabled={asking}
          className="h-12 short:h-11 gap-2 rounded-(--radius) border-foreground bg-transparent px-4 text-base font-bold tracking-[0.1em] uppercase duration-150 ease-(--ease-out-strong) hover:bg-foreground/10 active:scale-[0.97] focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground focus-visible:outline-solid disabled:border-faint disabled:opacity-100 disabled:text-faint motion-reduce:transition-none"
        >
          <Send01 size={20} /> {asking ? 'Asking…' : 'Ask'}
        </Button>
      </div>
    </form>
  )
}
