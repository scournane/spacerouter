import { AlertTriangle, Check, CheckCircle, CheckVerified01, CpuChip01, HelpCircle, Signal01, XCircle } from '@untitledui/icons'
import { cn } from '@/lib/utils'
import type { Health, Phase, RunCheck, Step, Verdict } from '@/types'

function Outline({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('rounded-(--radius) border border-border', className)}>{children}</div>
}

function Tag({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn('label inline-flex items-center gap-2 rounded-(--radius) border px-3 py-1.5', className)}>
      {children}
    </span>
  )
}

export function Header({
  health,
  reviewStatus,
  onToggleMars,
}: {
  health: Health | null
  reviewStatus: string
  onToggleMars: () => void
}) {
  const local = health?.mode === 'local'
  return (
    <header className="flex flex-wrap items-center gap-3 border-b px-6 py-3">
      <span className="text-xl font-bold tracking-[0.1em] uppercase">Flight Surgeon</span>
      <span className="mr-auto" />
      <Tag className="border-unsure text-unsure">Training</Tag>
      <Tag className="border-unsure text-unsure">Protocol {reviewStatus.toLowerCase()}</Tag>
      <button type="button" onClick={onToggleMars} title="Mars mode (M)">
        <Tag className={cn(health?.problem ? 'border-fix text-fix' : local ? 'border-fix text-fix' : 'text-muted-foreground')}>
          {local ? <CpuChip01 size={16} /> : <Signal01 size={16} />}
          {health?.problem ?? (local ? `Mars mode · ${health?.local_model}` : `Cloud · ${health?.model || '…'}`)}
        </Tag>
      </button>
    </header>
  )
}

function clock(ms: number) {
  const s = Math.ceil(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function EarthPanel({ msLeft, lastMs, local }: { msLeft: number | null; lastMs: number | null; local: boolean }) {
  return (
    <Outline className={cn('px-5 py-4', msLeft !== null && 'border-foreground')}>
      <div className="label flex items-center gap-2 text-muted-foreground">
        <Signal01 size={16} /> Reply from Earth
      </div>
      <div className="mt-1 text-6xl font-semibold tabular-nums">{msLeft === null ? '--:--' : clock(msLeft)}</div>
      <div className="text-base text-muted-foreground">
        {msLeft === null ? 'Not called' : msLeft > 0 ? 'Waiting for a doctor on Earth' : 'Reply due'}
      </div>
      <div className="mt-3 flex min-h-7 items-center gap-2 border-t pt-3 text-lg">
        {lastMs !== null && (
          <>
            <span className="label text-muted-foreground">AI coach</span>
            <span className="font-semibold tabular-nums">{(lastMs / 1000).toFixed(1)} s</span>
            {local && <span className="label text-fix">On this laptop</span>}
          </>
        )}
      </div>
    </Outline>
  )
}

export function StepPanel({ steps, index, phase }: { steps: Step[]; index: number; phase: Phase }) {
  const done = phase === 'done'
  return (
    <Outline className="px-5 py-4">
      <div className="label text-muted-foreground">{done ? 'Complete' : `Step ${index + 1} of ${steps.length}`}</div>
      <div className="mt-1 text-3xl font-semibold">{done ? 'All steps checked' : steps[index]?.title}</div>
      <ol className="mt-3 space-y-1.5 text-lg">
        {steps.map((s, i) => {
          const isDone = done || i < index
          return (
            <li key={s.id} className={cn('flex items-center gap-2', isDone ? 'text-pass' : i === index ? 'text-foreground' : 'text-faint')}>
              <span className="w-6 tabular-nums">{isDone ? <Check size={20} /> : `${i + 1}.`}</span>
              {s.title}
            </li>
          )
        })}
      </ol>
    </Outline>
  )
}

const VERDICT_STYLE = {
  idle: { box: '', icon: null },
  checking: { box: 'bg-black/80 text-foreground border border-border', icon: null },
  pass: { box: 'bg-pass text-white', icon: CheckCircle },
  fix: { box: 'bg-fix text-white', icon: XCircle },
  unsure: { box: 'bg-unsure text-black', icon: HelpCircle },
  help: { box: 'bg-fix text-white', icon: AlertTriangle },
  done: { box: 'bg-pass text-white', icon: CheckVerified01 },
} as const

// Sits over the bottom of the camera, so the verdict lands where everyone is already looking.
export function VerdictBanner({ verdict }: { verdict: Verdict }) {
  if (verdict.kind === 'idle' || verdict.kind === 'done') return null
  const { box, icon: Icon } = VERDICT_STYLE[verdict.kind]
  return (
    <div className={cn('absolute inset-x-6 bottom-6 flex items-center gap-5 rounded-(--radius) px-7 py-5', box)}>
      {Icon && <Icon size={56} className="shrink-0" />}
      <div>
        <div className={cn('font-bold uppercase tracking-[0.02em]', verdict.kind === 'checking' ? 'text-3xl' : 'text-[64px] leading-none')}>
          {verdict.title}
        </div>
        {verdict.reason && <div className="mt-2 text-xl">{verdict.reason}</div>}
      </div>
    </div>
  )
}

// DESIGN.md hero: the camera is the full-bleed image, and the text block floats in its left third.
export function StartScreen() {
  return (
    <div className="absolute inset-0 flex flex-col justify-center bg-black/70 px-14">
      <div className="max-w-[560px]">
        <div className="text-[64px] leading-none font-bold tracking-[0.02em] uppercase">Flight Surgeon</div>
        <div className="mt-5 text-2xl leading-snug">An AI coach that watches your hands and catches mistakes as they happen.</div>
        <div className="label mt-8 text-muted-foreground">Press Call Earth to begin</div>
      </div>
    </div>
  )
}

// Mars mode readout over the camera, big enough to read from the back of the booth.
export function MarsHud() {
  return (
    <div className="label absolute top-6 left-6 flex items-center gap-2.5 rounded-(--radius) border border-fix bg-black/70 px-4 py-2.5 text-lg text-fix">
      <CpuChip01 size={22} /> Mars mode · On-device model
    </div>
  )
}

export function RunRecord({ checks, summary }: { checks: RunCheck[]; summary: string }) {
  return (
    <div className="absolute inset-0 flex flex-col gap-4 overflow-y-auto bg-black/90 p-8">
      <div className="flex items-center gap-4">
        <CheckVerified01 size={48} className="text-pass" />
        <div>
          <div className="text-[64px] leading-none font-bold tracking-[0.02em] text-pass uppercase">Complete</div>
          <div className="mt-1 text-xl">{summary}</div>
        </div>
      </div>
      <div className="label mt-2 text-muted-foreground">Training record</div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {checks.map((c, i) => (
          <Outline key={i} className="overflow-hidden">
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
                <div className="font-semibold">
                  {c.stepTitle} <span className="font-normal text-muted-foreground tabular-nums">· {c.at}</span>
                </div>
                <div className="text-muted-foreground">{c.reason}</div>
              </div>
            </div>
          </Outline>
        ))}
      </div>
    </div>
  )
}

export function Caption({ text }: { text: string }) {
  return (
    <Outline className="mx-6 flex min-h-24 items-center justify-center px-6 py-4 text-center text-3xl leading-tight font-medium">
      {text}
    </Outline>
  )
}
