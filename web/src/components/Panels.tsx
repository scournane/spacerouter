import { useEffect, useState } from 'react'
import type { VoiceMode } from '@/lib/dictation'
import {
  AlertTriangle,
  ArrowLeft,
  Plus,
  Camera01,
  CheckCircle,
  CheckVerified01,
  Circle,
  CpuChip01,
  Globe02,
  HelpCircle,
  Loading02,
  RefreshCcw01,
  Send01,
  StopCircle,
  VolumeMax,
  Wifi,
  XCircle,
} from '@untitledui/icons'
import { TourniquetClock } from '@/components/Overlay'
import { RouteIsland } from '@/components/RouteIsland'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { EARTH_ONE_WAY_MS } from '@/lib/earth'
import type { FeedItem, Health, RunCheck, Step } from '@/types'
import { Logo } from '@/components/Logo'

export function TopBar({
  health,
  onToggleMars,
  onReset,
}: {
  health: Health | null
  onToggleMars: () => void
  onReset: () => void
}) {
  // Reset wipes the case on screen, so it takes a second tap (no dialog to dismiss mid-task).
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (!confirming) return
    const t = setTimeout(() => setConfirming(false), 4000)
    return () => clearTimeout(t)
  }, [confirming])
  return (
    <header className="flex items-center gap-6 border-b px-6 py-3">
      <Logo className="mr-auto text-xl" />

      <RouteIsland health={health} onToggleMars={onToggleMars} />
      <button
        type="button"
        onClick={() => {
          if (!confirming) return setConfirming(true)
          setConfirming(false)
          onReset()
        }}
        className={cn(
          'flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors',
          confirming ? 'bg-fix text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        )}
      >
        <RefreshCcw01 size={16} /> {confirming ? 'Tap again to restart this injury' : 'Restart'}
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
    <div className="absolute inset-0 grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-center gap-16 bg-background px-16">
      <div className="max-w-[620px]">
        <div className="text-[64px] leading-none font-bold tracking-tight">SpaceRouter</div>
        <p className="mt-6 text-2xl leading-snug">
          SpaceRouter watches your hands through the camera and checks each step as you treat an injury.
          If something is off, it tells you how to fix it right away, and it keeps doctors on Earth updated as you work.
        </p>
        <BigButton variant="primary" onClick={onStart} disabled={!ready} className="mt-12 px-12 text-2xl">
          {ready ? 'Start' : 'Preparing…'}
        </BigButton>
      </div>

      <div>
        <div className="label flex items-center gap-3 text-muted-foreground">
          {!status && <Loading02 size={16} className="animate-spin" />}
          {status ?? 'Systems check'}
        </div>
        <ol className="relative mt-6 ml-3 border-l border-border">
          {rows.map((r, i) => {
            const waiting = i >= shown
            return (
              <li key={r.label} className="relative pb-7 pl-9">
                <span className="absolute -left-[12px] top-0.5 bg-background">
                  {waiting ? <Circle size={22} className="text-faint" /> : <StatusIcon state={r.state} />}
                </span>
                <div className={cn('label flex items-center gap-2 text-lg', waiting && 'text-faint')}>
                  <r.icon size={18} className={waiting ? 'text-faint' : 'text-muted-foreground'} /> {r.label}
                </div>
                <div
                  className={cn(
                    'mt-1 text-lg',
                    waiting ? 'text-faint' : r.state === 'ok' ? 'text-foreground' : r.state === 'checking' ? 'text-muted-foreground' : 'text-unsure',
                  )}
                >
                  {waiting ? 'Waiting' : r.detail}
                </div>
              </li>
            )
          })}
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
  onBack,
}: {
  question: string
  options: { label: string; stop?: boolean }[]
  index: number
  total: number
  answers: { question: string; answer: string }[]
  onAnswer: (option: { label: string; stop?: boolean }) => void
  onBack?: () => void
}) {
  return (
    <div className="absolute inset-0 flex flex-col justify-center bg-background px-16">
      <div className="max-w-[860px]">
        <div className="flex items-center gap-4 text-muted-foreground">
          {index > 0 && onBack && (
            <button type="button" onClick={onBack} className="-ml-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent hover:text-foreground">
              <ArrowLeft size={16} /> Back
            </button>
          )}
          <span className="label">
            Question {index + 1} of {total}
          </span>
        </div>
        <div className="mt-3 h-1 w-full max-w-[420px] overflow-hidden rounded-full bg-border">
          <div className="h-full bg-foreground transition-[width] duration-500 ease-(--ease-out-strong)" style={{ width: `${(index / total) * 100}%` }} />
        </div>
        <div key={question} className="animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="mt-8 text-[48px] leading-tight font-bold">{question}</div>
          <div className="mt-8 flex flex-wrap gap-4">
            {options.map(o => (
              <BigButton key={o.label} onClick={() => onAnswer(o)} className="min-w-[200px] justify-center text-xl">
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

// The card at the bottom of the camera when the crew has to stop: the step card's red state,
// with what to do and, if any, the one way on.
// right: pulls the card in beside the chat panel while it's open.
export function ActionCard({ label, text, children, right = 'right-6' }: { label: string; text: string; children?: React.ReactNode; right?: string }) {
  return (
    <div className={cn('absolute bottom-6 left-6 flex flex-wrap items-center justify-end gap-x-6 gap-y-4 overflow-hidden rounded-[24px] border border-border bg-background px-7 pt-5 pb-6 transition-[right] duration-300 ease-(--ease-out-strong) motion-reduce:transition-none', right)}>
      <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-fix" />
      <div className="min-w-[min(100%,560px)] flex-[1_1_560px]">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-fix px-3 py-0.5 text-lg font-semibold text-foreground">
          <AlertTriangle size={18} /> {label}
        </span>
        <div key={text} className="animate-in fade-in mt-3 text-3xl leading-tight font-semibold text-pretty duration-300">
          {text}
        </div>
      </div>
      {children}
    </div>
  )
}

// primary: the one filled button on a screen, for the thing to do next. outline: choices.
export function BigButton({ className, variant = 'outline', ...props }: React.ComponentProps<'button'> & { variant?: 'primary' | 'outline' }) {
  return (
    <button
      type="button"
      className={cn(
        'flex h-16 shrink-0 items-center gap-3 rounded-full px-8 text-xl font-semibold whitespace-nowrap transition-[background-color,scale,opacity] duration-150 ease-(--ease-out-strong) focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground active:scale-[0.97] disabled:active:scale-100 motion-reduce:transition-none',
        variant === 'primary'
          ? 'bg-foreground text-background hover:opacity-90 disabled:bg-accent disabled:text-faint'
          : 'border-2 border-input hover:border-foreground hover:bg-foreground/5 disabled:border-border disabled:text-faint',
        className,
      )}
      {...props}
    />
  )
}

// Custom injury: the crew types it, and the AI writes steps for it (clearly labeled unreviewed).
export function DescribePage({
  writing,
  error,
  onSubmit,
  onBack,
}: {
  writing: boolean
  error?: string
  onSubmit: (description: string) => void
  onBack: () => void
}) {
  const [text, setText] = useState('')
  const ready = text.trim().length >= 3 && !writing
  return (
    <div className="absolute inset-0 flex flex-col justify-center bg-background px-16">
      <form
        className="max-w-[860px]"
        onSubmit={e => {
          e.preventDefault()
          if (ready) onSubmit(text.trim())
        }}
      >
        <div className="flex items-center gap-4 text-muted-foreground">
          <button type="button" onClick={onBack} disabled={writing} className="-ml-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40">
            <ArrowLeft size={16} /> Back
          </button>
          <span className="label">Custom injury</span>
        </div>
        <label htmlFor="injury" className="mt-6 block text-[48px] leading-tight font-bold">
          Describe the injury
        </label>
        <p className="mt-3 text-xl text-muted-foreground">Say what and where. The AI writes steps for it, and the camera checks each one.</p>
        <input
          id="injury"
          autoFocus
          autoComplete="off"
          maxLength={200}
          value={text}
          disabled={writing}
          onChange={e => setText(e.target.value)}
          placeholder="e.g. burn on the back of the right hand"
          className="mt-8 h-16 w-full rounded-full border-2 border-input bg-transparent px-7 text-2xl text-foreground transition-[border-color] placeholder:text-faint focus-visible:border-foreground focus-visible:outline-none disabled:opacity-60"
        />
        <div className="mt-6 flex items-center gap-5">
          <BigButton type="submit" variant="primary" disabled={!ready} className="px-10 text-xl">
            {writing ? <Loading02 size={24} className="animate-spin" /> : null}
            {writing ? 'Writing the steps…' : 'Write the steps'}
          </BigButton>
          <span className="flex items-center gap-2 text-base text-unsure">
            <AlertTriangle size={18} /> AI-written steps aren't reviewed by anyone medical. Training only.
          </span>
        </div>
        {writing && <p className="mt-5 text-lg text-muted-foreground">This takes about 20 seconds on the laptop, less in the cloud.</p>}
        {error && <p className="mt-5 text-xl text-fix">{error}</p>}
      </form>
    </div>
  )
}

// A quiet text button for a choice beside the main one, like moving on without the AI.
export function TextButton({ className, ...props }: React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={cn(
        'flex h-16 shrink-0 items-center gap-2 rounded-full px-5 text-lg font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-40',
        className,
      )}
      {...props}
    />
  )
}

// hold: the "hold still" count before the photo; checking: waiting for the AI. Both are neutral.
// text, if set, takes the instruction's place.
export type CardStatus = { tone: 'pass' | 'fix' | 'unsure' | 'hold' | 'checking'; word: string; text?: string }

const NEUTRAL_TAG = 'bg-foreground text-background'
const STATUS_TAG = { pass: 'bg-pass text-foreground', fix: 'bg-fix text-foreground', unsure: 'bg-unsure text-background', hold: NEUTRAL_TAG, checking: NEUTRAL_TAG } as const
const STATUS_EDGE = { pass: 'border-pass', fix: 'border-fix', unsure: 'border-unsure', hold: 'border-border', checking: 'border-border' } as const
const STATUS_ICON = { pass: CheckCircle, fix: XCircle, unsure: HelpCircle, hold: Camera01, checking: Loading02 } as const

// The bottom card while treating, and the only place a verdict shows on the camera: the step title
// and how far along you are (any number of steps), then the instruction and the actions on one row
// where they fit. During the hold-still count and after a check, the card takes the state's color
// on its outline and a small tag, and the verdict's line (the pass line, the correction, or
// "can't see") takes the instruction's place. The model's own reason stays in the chat.
// hint: one small line under the instruction (how to check, or what hands-free is hearing).
export function StepCard({
  steps,
  index,
  status,
  hint,
  speaking,
  onRepeat,
  onStopSpeaking,
  children,
  right = 'right-6',
  badge,
  voice = 'off',
  onToggleVoice,
  hintLive = false,
}: {
  badge?: string
  voice?: VoiceMode
  onToggleVoice?: () => void
  hintLive?: boolean // the hint is the words being heard right now: show it brighter
  steps: Step[]
  index: number
  status?: CardStatus
  hint?: string
  speaking: boolean
  onRepeat: () => void
  onStopSpeaking: () => void
  children?: React.ReactNode
  right?: string
}) {
  const step = steps[index]
  const headline = status?.text ?? step?.say
  const Icon = status && STATUS_ICON[status.tone]
  return (
    <div
      className={cn(
        'absolute bottom-6 left-6 overflow-hidden rounded-[24px] border-2 bg-background px-7 pt-5 pb-6 transition-[right,border-color] duration-300 ease-(--ease-out-strong) motion-reduce:transition-none',
        status ? STATUS_EDGE[status.tone] : 'border-border',
        right,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-lg">
        {status && Icon && (
          <span key={status.tone} role="status" className={cn('animate-in fade-in flex items-center gap-1.5 rounded-full px-3 py-0.5 font-semibold tabular-nums duration-300', STATUS_TAG[status.tone])}>
            <Icon size={18} className={cn(status.tone === 'checking' && 'animate-spin')} /> {status.word}
          </span>
        )}
        <span key={step?.id} className="animate-in fade-in font-medium text-muted-foreground duration-300">
          {step?.title}
        </span>
        <span className="text-faint tabular-nums">
          Step {index + 1} of {steps.length}
        </span>
        {badge && (
          <span className="ml-auto flex items-center gap-1.5 rounded-full border border-unsure/50 px-3 py-1 text-sm font-medium text-unsure">
            <AlertTriangle size={14} /> {badge}
          </span>
        )}
        {onToggleVoice && (
          <label htmlFor="hands-free" className={cn('flex cursor-pointer items-center gap-2 text-sm font-medium text-muted-foreground', !badge && 'ml-auto')}>
            <Switch id="hands-free" checked={voice !== 'off'} onCheckedChange={onToggleVoice} disabled={voice === 'starting'} className="data-[state=checked]:bg-foreground" />
            Hands-free
          </label>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-x-6 gap-y-4">
        <div className="min-w-[min(100%,560px)] flex-[1_1_560px]">
          <div key={headline} className="animate-in fade-in slide-in-from-bottom-1 text-3xl leading-tight font-semibold text-pretty duration-300">
            {headline}
          </div>
          {hint && (
            <div className={cn('mt-2 text-base', hintLive ? 'font-medium text-foreground' : 'text-muted-foreground')} aria-live="polite">
              {hint}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={speaking ? onStopSpeaking : onRepeat}
            aria-label={speaking ? 'Stop' : 'Repeat'}
            title={speaking ? 'Stop' : 'Repeat (R)'}
            className="flex size-16 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {speaking ? <StopCircle size={26} /> : <VolumeMax size={26} />}
          </button>
          {children}
        </div>
      </div>
    </div>
  )
}

// A dashed frame with what the camera needs to see, shown until the crew presses Check.
export function FramingGuide({ show, right }: { show?: string; right: string }) {
  if (!show) return null
  return (
    <div
      className="pointer-events-none absolute top-[14%] bottom-[38%] left-[10%] rounded-[28px] border-2 border-dashed border-white/55 transition-[right] duration-300 ease-(--ease-out-strong)"
      style={{ right }}
    >
      <span className="absolute -top-4 left-1/2 -translate-x-1/2 rounded-full bg-background px-4 py-1.5 text-base font-medium whitespace-nowrap">
        Show {show}
      </span>
    </div>
  )
}

const hhmmss = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })

export function Handoff({
  summary,
  uplinks,
  checks,
  appliedAt,
  timerLabel,
  onNew,
}: {
  summary: string
  uplinks: FeedItem[]
  checks: RunCheck[]
  appliedAt: number | null
  timerLabel: string
  onNew?: () => void
}) {
  const now = Date.now()
  return (
    <div className="absolute inset-0 grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-8 overflow-y-auto bg-background p-8">
      <div>
        <div className="flex items-center gap-4">
          <CheckVerified01 size={52} className="text-pass" />
          <div className="text-[64px] leading-none font-bold tracking-tight text-pass">Complete</div>
        </div>
        <div className="mt-3 text-xl">{summary}</div>
        {appliedAt !== null && <TourniquetClock since={appliedAt} label={timerLabel} className="mt-4" />}
        {onNew && (
          <BigButton variant="primary" onClick={onNew} className="mt-6 px-8 text-lg">
            <Plus size={22} /> Treat another injury
          </BigButton>
        )}

        <div className="label mt-8 text-muted-foreground">Sent to Earth</div>
        <ol className="mt-3 ml-2.5 border-l border-border">
          {uplinks.map(p => {
            const left = p.at + EARTH_ONE_WAY_MS - now
            return (
              <li key={p.id} className="relative pb-4 pl-6">
                <span className="absolute top-2 -left-[4.5px] size-2 rounded-full bg-muted-foreground" />
                <div className="text-lg">{p.title ?? p.text}{p.verdict ? ` · ${p.verdict}` : ''}</div>
                <div className="text-sm text-muted-foreground tabular-nums">
                  Mars {hhmmss(p.at)} · {left > 0 ? `reaches Earth in ${Math.ceil(left / 60_000)} min` : 'received on Earth'}
                </div>
              </li>
            )
          })}
        </ol>
      </div>

      {/* Starts below the Chat button in the top right corner. */}
      <div className="pt-14">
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
