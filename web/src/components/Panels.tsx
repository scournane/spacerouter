import { AlertTriangle, Check, CheckCircle, CheckVerified01, CpuChip01, HelpCircle, Signal01, XCircle } from '@untitledui/icons'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { Health, Phase, Step, Verdict } from '@/types'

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
      <h1 className="text-xl font-semibold tracking-tight">Flight Surgeon</h1>
      <span className="mr-auto text-sm text-muted-foreground">AI coach that watches hands-on work</span>
      <Badge variant="outline">Training</Badge>
      <Badge variant="outline">Protocol: {reviewStatus.toLowerCase()}</Badge>
      <button type="button" onClick={onToggleMars} title="Mars mode (M)">
        <Badge variant="outline" className={cn(health?.problem && 'border-fix text-fix', local && 'border-unsure text-foreground')}>
          {local && <CpuChip01 size={14} />}
          {health?.problem ??
            (local ? `Mars mode: on-device model ${health?.local_model}` : `Cloud model: ${health?.model ?? '…'}`)}
        </Badge>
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
    <Card className={cn('gap-1 px-5 py-4', msLeft !== null && 'ring-foreground/30')}>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Signal01 size={16} />
        Reply from Earth
      </div>
      <div className="text-6xl font-semibold tabular-nums tracking-tight">
        {msLeft === null ? '--:--' : clock(msLeft)}
      </div>
      <div className="text-sm text-muted-foreground">
        {msLeft === null ? 'Not called' : msLeft > 0 ? 'Waiting for a doctor on Earth' : 'Reply due'}
      </div>
      <div className="min-h-6 pt-1 text-base font-medium text-[#a7cdb0]">
        {lastMs !== null && `AI coach answered${local ? ' on this laptop' : ''} in ${(lastMs / 1000).toFixed(1)} s`}
      </div>
    </Card>
  )
}

export function StepPanel({ steps, index, phase }: { steps: Step[]; index: number; phase: Phase }) {
  const done = phase === 'done'
  return (
    <Card className="gap-2 px-5 py-4">
      <div className="text-sm text-muted-foreground">{done ? 'Complete' : `Step ${index + 1} of ${steps.length}`}</div>
      <div className="text-3xl font-semibold tracking-tight">{done ? 'All steps checked' : steps[index]?.title}</div>
      <ol className="mt-1 space-y-1 text-base">
        {steps.map((s, i) => {
          const isDone = done || i < index
          return (
            <li
              key={s.id}
              className={cn('flex items-center gap-2', isDone ? 'text-[#a7cdb0]' : i === index ? 'text-foreground' : 'text-faint')}
            >
              <span className="w-5 tabular-nums">{isDone ? <Check size={18} /> : `${i + 1}.`}</span>
              {s.title}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

const VERDICT_STYLE = {
  idle: { box: '', icon: null },
  checking: { box: 'text-muted-foreground', icon: null },
  pass: { box: 'bg-pass text-white ring-0', icon: CheckCircle },
  fix: { box: 'bg-fix text-white ring-0', icon: XCircle },
  unsure: { box: 'bg-unsure text-white ring-0', icon: HelpCircle },
  help: { box: 'bg-fix text-white ring-0', icon: AlertTriangle },
  done: { box: 'bg-pass text-white ring-0', icon: CheckVerified01 },
} as const

export function VerdictPanel({ verdict }: { verdict: Verdict }) {
  const { box, icon: Icon } = VERDICT_STYLE[verdict.kind]
  return (
    <Card className={cn('flex-1 items-center justify-center gap-3 px-6 text-center', box)}>
      {verdict.kind !== 'idle' && (
        <>
          <div className="flex items-center gap-3">
            {Icon && <Icon size={52} />}
            <span className={cn('font-bold tracking-tight', verdict.kind === 'checking' ? 'text-3xl' : 'text-6xl')}>
              {verdict.title}
            </span>
          </div>
          {verdict.reason && <p className="max-w-md text-xl leading-snug">{verdict.reason}</p>}
        </>
      )}
    </Card>
  )
}

export function Caption({ text }: { text: string }) {
  return (
    <div className="mx-6 flex min-h-24 items-center justify-center rounded-xl border bg-black px-6 py-4 text-center text-3xl leading-tight font-medium">
      {text}
    </div>
  )
}
