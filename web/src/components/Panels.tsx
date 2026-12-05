import { useEffect, useState } from 'react'
import type { VoiceMode } from '@/lib/dictation'
import {
  AlertTriangle,
  ArrowLeft,
  Headphones01,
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
import { cn } from '@/lib/utils'
import { EARTH_ONE_WAY_MS } from '@/lib/earth'
import type { FeedItem, Health, RunCheck, Step, Verdict } from '@/types'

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
  // Reset wipes the case on screen, so it takes a second tap (no dialog to dismiss mid-task).
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (!confirming) return
    const t = setTimeout(() => setConfirming(false), 4000)
    return () => clearTimeout(t)
  }, [confirming])
  return (
    <header className="flex items-center gap-6 border-b px-6 py-3">
      <span className="text-xl font-semibold">Flight Surgeon</span>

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
        <div className="text-[64px] leading-none font-bold tracking-tight">Flight Surgeon</div>
        <p className="mt-6 text-2xl leading-snug">
          Flight Surgeon watches your hands through the camera and checks each step as you treat an injury.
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

// The one card at the bottom of the camera: what to do now, and the action for it.
// right: pulls the card in beside the chat panel while it's open, so Check stays reachable.
export function ActionCard({ label, text, children, right = 'right-6' }: { label: string; text: string; children?: React.ReactNode; right?: string }) {
  return (
    <div className={cn('absolute bottom-6 left-6 flex items-center gap-6 rounded-(--radius) border border-border bg-background px-7 py-5 transition-[right] duration-300 ease-(--ease-out-strong) motion-reduce:transition-none', right)}>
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

// The bottom card while treating: the plan (every step with its status), the instruction for
// this step (it stays put), the coach's latest note under it, and the actions.
export function StepCard({
  steps,
  index,
  note,
  noteTone = 'info',
  speaking,
  onRepeat,
  onStopSpeaking,
  children,
  right = 'right-6',
  badge,
  voice = 'off',
  onToggleVoice,
}: {
  badge?: string
  voice?: VoiceMode
  onToggleVoice?: () => void
  steps: Step[]
  index: number
  note?: string
  noteTone?: 'info' | 'fix' | 'unsure'
  speaking: boolean
  onRepeat: () => void
  onStopSpeaking: () => void
  children?: React.ReactNode
  right?: string
}) {
  const step = steps[index]
  return (
    <div className={cn('absolute bottom-6 left-6 rounded-[24px] border border-border bg-background px-7 pt-5 pb-6 transition-[right] duration-300 ease-(--ease-out-strong) motion-reduce:transition-none', right)}>
      <ol className="flex flex-wrap items-center gap-2" aria-label="Steps">
        {steps.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === index ? 'step' : undefined}
            className={cn(
              'flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium',
              i < index ? 'text-pass' : i === index ? 'bg-foreground text-background' : 'text-faint',
            )}
          >
            {i < index ? <CheckCircle size={16} /> : <span className="tabular-nums">{i + 1}</span>}
            {s.title}
          </li>
        ))}
        {badge && (
          <li className="ml-auto flex items-center gap-1.5 rounded-full border border-unsure/50 px-3 py-1 text-sm font-medium text-unsure">
            <AlertTriangle size={14} /> {badge}
          </li>
        )}
        {onToggleVoice && (
          <li className={cn(!badge && 'ml-auto')}>
            <button
              type="button"
              onClick={onToggleVoice}
              disabled={voice === 'starting'}
              aria-pressed={voice !== 'off'}
              className={cn(
                'flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors',
                voice !== 'off' ? 'border-foreground bg-foreground text-background' : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <Headphones01 size={14} /> Hands-free {voice !== 'off' ? 'on' : 'off'}
            </button>
          </li>
        )}
      </ol>
      <div className="mt-4 flex flex-wrap items-end justify-end gap-x-6 gap-y-4">
        <div className="min-w-[min(100%,340px)] flex-[1_1_340px]">
          <div key={step?.id} className="animate-in fade-in text-3xl leading-tight font-semibold duration-300">
            {step?.say}
          </div>
          {note && (
            <div key={note} className={cn('animate-in fade-in mt-2 text-xl leading-snug duration-300', noteTone === 'fix' ? 'text-fix' : noteTone === 'unsure' ? 'text-unsure' : 'text-muted-foreground')}>
              {note}
            </div>
          )}
          <div className="mt-3 text-base text-muted-foreground" aria-live="polite">
            {voice === 'hearing'
              ? 'Hearing you…'
              : voice === 'transcribing'
                ? 'Writing it down…'
                : voice !== 'off'
                  ? 'Listening. Say “check” when you’re ready, or “repeat”.'
                  : 'Press Space to check. Turn on hands-free to say “check” instead.'}
          </div>
        </div>
        <button
          type="button"
          onClick={speaking ? onStopSpeaking : onRepeat}
          className="flex h-16 shrink-0 items-center gap-2 rounded-full px-5 text-lg font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          {speaking ? <StopCircle size={22} /> : <VolumeMax size={22} />}
          {speaking ? (
            <>
              <SpeakingBars /> Stop
            </>
          ) : (
            'Repeat'
          )}
        </button>
        {children}
      </div>
    </div>
  )
}

function SpeakingBars() {
  return (
    <span className="flex h-4 items-end gap-0.5" aria-hidden>
      {[0, 150, 300].map(d => (
        <span key={d} className="w-1 rounded-full bg-current" style={{ height: d === 150 ? '100%' : '60%' }} />
      ))}
    </span>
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

const VERDICT_STYLE = {
  idle: { box: '', icon: null },
  checking: { box: 'border border-border bg-background text-foreground', icon: Loading02 },
  pass: { box: 'bg-pass text-foreground', icon: CheckCircle },
  fix: { box: 'bg-fix text-foreground', icon: XCircle },
  unsure: { box: 'bg-unsure text-background', icon: HelpCircle },
  help: { box: 'bg-fix text-foreground', icon: AlertTriangle },
  done: { box: 'bg-pass text-foreground', icon: CheckVerified01 },
} as const

// right: keeps the banner clear of the chat button, or of the chat panel when it's open.
// top: moves the banner under the tourniquet timer once that is showing.
export function VerdictBanner({ verdict, right = 'right-[104px]', top = 'top-6' }: { verdict: Verdict; right?: string; top?: string }) {
  if (verdict.kind === 'idle' || verdict.kind === 'done') return null
  const { box, icon: Icon } = VERDICT_STYLE[verdict.kind]
  const checking = verdict.kind === 'checking'
  return (
    <div className={cn('animate-in fade-in slide-in-from-top-2 absolute left-6 flex items-center gap-5 rounded-(--radius) px-7 py-5 transition-[right] duration-300 ease-(--ease-out-strong)', top, right, box)}>
      {Icon && <Icon size={checking ? 36 : 56} className={cn('shrink-0', checking && 'animate-spin')} />}
      <div>
        <div className={cn('font-bold', checking ? 'text-3xl' : 'text-5xl leading-none')}>
          {verdict.title}
        </div>
        {verdict.reason && <div className="mt-2 text-xl">{verdict.reason}</div>}
      </div>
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
