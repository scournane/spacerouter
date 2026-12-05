import {
  AlertTriangle,
  CheckCircle,
  CheckVerified01,
  CpuChip01,
  HelpCircle,
  RefreshCcw01,
  Send01,
  Signal01,
  XCircle,
} from '@untitledui/icons'
import { cn } from '@/lib/utils'
import type { Health, Packet, RunCheck, Verdict } from '@/types'

function Tag({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn('label inline-flex items-center gap-2 rounded-(--radius) border px-3 py-1.5', className)}>
      {children}
    </span>
  )
}

export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const PHASES = ['Assess', 'Treat', 'Hand off'] as const

export function TopBar({
  stage,
  health,
  enRoute,
  nextArrivalMs,
  onToggleMars,
  onReset,
}: {
  stage: number | null
  health: Health | null
  enRoute: number
  nextArrivalMs: number | null
  onToggleMars: () => void
  onReset: () => void
}) {
  const local = health?.mode === 'local'
  return (
    <header className="flex items-center gap-6 border-b px-6 py-3">
      <span className="text-xl font-bold tracking-[0.1em] uppercase">Flight Surgeon</span>

      <ol className="flex items-center gap-2">
        {PHASES.map((name, i) => (
          <li key={name} className="flex items-center gap-2">
            {i > 0 && <span className="h-px w-6 bg-border" />}
            <span className={cn('label', stage === null ? 'text-faint' : i < stage ? 'text-pass' : i === stage ? 'text-foreground' : 'text-faint')}>
              {name}
            </span>
          </li>
        ))}
      </ol>

      <span className="mr-auto" />

      {nextArrivalMs !== null && (
        <Tag className="border-foreground text-foreground">
          <Send01 size={16} />
          Sending to Earth · {enRoute} en route · next lands {clock(nextArrivalMs)}
        </Tag>
      )}
      <button type="button" onClick={onToggleMars} title="Mars mode (M)">
        <Tag className={cn(health?.problem || local ? 'border-fix text-fix' : 'text-muted-foreground')}>
          {local ? <CpuChip01 size={16} /> : <Signal01 size={16} />}
          {health?.problem ?? (local ? 'Mars mode' : 'Cloud')}
        </Tag>
      </button>
      <button type="button" onClick={onReset} className="label flex items-center gap-2 text-muted-foreground hover:text-foreground">
        <RefreshCcw01 size={16} /> Reset
      </button>
    </header>
  )
}

export function Intro({ onBegin }: { onBegin: () => void }) {
  const lines = [
    ['Assess', 'Show the injury. The AI works out what it is with you.'],
    ['Treat', 'Follow each step. The AI checks your hands and corrects you the moment something is off.'],
    ['Earth', 'Everything is sent to doctors on Earth as you go. It takes 20 minutes to reach them.'],
  ]
  return (
    <div className="absolute inset-0 flex flex-col justify-center bg-black/80 px-14">
      <div className="max-w-[620px]">
        <div className="text-[64px] leading-none font-bold tracking-[0.02em] uppercase">Flight Surgeon</div>
        <div className="mt-5 text-2xl leading-snug">An AI coach that watches your hands and catches mistakes as they happen.</div>
        <ol className="mt-10 space-y-5">
          {lines.map(([k, v], i) => (
            <li key={k} className="flex gap-5 text-xl">
              <span className="label w-28 shrink-0 pt-1 text-muted-foreground">
                {i + 1} · {k}
              </span>
              <span>{v}</span>
            </li>
          ))}
        </ol>
        <BigButton onClick={onBegin} className="mt-12 px-12 text-2xl">
          Begin
        </BigButton>
        <div className="mt-4 text-sm text-faint">Training only. The 20-minute link to Earth is simulated.</div>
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
        <div className="mt-1 text-3xl leading-tight font-medium">{text}</div>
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
        'label flex h-16 shrink-0 items-center gap-3 rounded-(--radius) border-2 border-foreground px-8 text-xl font-bold hover:bg-foreground/10 disabled:border-faint disabled:text-faint',
        className,
      )}
      {...props}
    />
  )
}

const VERDICT_STYLE = {
  idle: { box: '', icon: null },
  checking: { box: 'border border-border bg-black/85 text-foreground', icon: null },
  pass: { box: 'bg-pass text-white', icon: CheckCircle },
  fix: { box: 'bg-fix text-white', icon: XCircle },
  unsure: { box: 'bg-unsure text-black', icon: HelpCircle },
  help: { box: 'bg-fix text-white', icon: AlertTriangle },
  done: { box: 'bg-pass text-white', icon: CheckVerified01 },
} as const

export function VerdictBanner({ verdict }: { verdict: Verdict }) {
  if (verdict.kind === 'idle' || verdict.kind === 'done') return null
  const { box, icon: Icon } = VERDICT_STYLE[verdict.kind]
  return (
    <div className={cn('absolute inset-x-6 top-6 flex items-center gap-5 rounded-(--radius) px-7 py-5', box)}>
      {Icon && <Icon size={56} className="shrink-0" />}
      <div>
        <div className={cn('font-bold tracking-[0.02em] uppercase', verdict.kind === 'checking' ? 'text-3xl' : 'text-[64px] leading-none')}>
          {verdict.title}
        </div>
        {verdict.reason && <div className="mt-2 text-xl">{verdict.reason}</div>}
      </div>
    </div>
  )
}

// Mars mode readout over the camera, big enough to read from the back of the booth.
export function MarsHud() {
  return (
    <div className="label absolute top-6 right-6 flex items-center gap-2.5 rounded-(--radius) border border-fix bg-black/70 px-4 py-2.5 text-lg text-fix">
      <CpuChip01 size={22} /> Mars mode · On-device model
    </div>
  )
}

const TONE_ICON = { info: Send01, pass: CheckCircle, fix: XCircle, unsure: HelpCircle } as const
const TONE_COLOR = { info: 'text-foreground', pass: 'text-pass', fix: 'text-fix', unsure: 'text-unsure' } as const
const hhmmss = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })

export function Handoff({
  summary,
  packets,
  arrivesAt,
  checks,
}: {
  summary: string
  packets: Packet[]
  arrivesAt: (p: Packet) => number
  checks: RunCheck[]
}) {
  const now = Date.now()
  return (
    <div className="absolute inset-0 grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-8 overflow-y-auto bg-black/95 p-8">
      <div>
        <div className="flex items-center gap-4">
          <CheckVerified01 size={52} className="text-pass" />
          <div className="text-[64px] leading-none font-bold tracking-[0.02em] text-pass uppercase">Complete</div>
        </div>
        <div className="mt-3 text-xl">{summary}</div>

        <div className="label mt-8 text-muted-foreground">Timeline · sent to Earth</div>
        <ol className="mt-3 ml-2.5 border-l border-border">
          {packets.map((p, i) => {
            const Icon = TONE_ICON[p.tone]
            const left = arrivesAt(p) - now
            return (
              <li key={i} className="relative pb-4 pl-6">
                <Icon size={20} className={cn('absolute top-0.5 -left-2.5 bg-black', TONE_COLOR[p.tone])} />
                <div className="text-lg">{p.label}</div>
                <div className="text-sm text-muted-foreground tabular-nums">
                  Mars {hhmmss(p.sentAt)} · {left > 0 ? `reaches Earth in ${clock(left)}` : 'received on Earth'}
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
