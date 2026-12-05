import { useState } from 'react'
import { AlertTriangle, Check, CheckCircle, CheckVerified01, CpuChip01, HelpCircle, Send01, Signal01, XCircle } from '@untitledui/icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Health, Phase, RunCheck, Step, Verdict } from '@/types'

// One entrance for things that appear because the state changed (a verdict, Mars mode):
// short, ease-out, from slightly below and blurred. Off under reduced motion.
const ENTER =
  'transition-[opacity,translate,filter] duration-[220ms] ease-(--ease-out-strong) starting:translate-y-3 starting:opacity-0 starting:blur-[4px] motion-reduce:transition-none'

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
      <h1 className="text-xl font-bold tracking-[0.1em] uppercase">Flight Surgeon</h1>
      <span className="mr-auto" />
      <Tag className="border-unsure text-unsure">Training</Tag>
      <Tag className="border-unsure text-unsure">Protocol {reviewStatus.toLowerCase()}</Tag>
      <button
        type="button"
        onClick={onToggleMars}
        title="Mars mode (M)"
        aria-pressed={health?.mars_switch ?? false}
        aria-keyshortcuts="M"
        className="rounded-(--radius) transition-colors duration-150 hover:bg-foreground/10 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <Tag className={cn(health?.problem || local ? 'border-fix text-fix' : 'text-muted-foreground')}>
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

// The number leads; what it counts down to reads as a sentence under it, not a label over it.
export function EarthPanel({ msLeft, lastMs, local }: { msLeft: number | null; lastMs: number | null; local: boolean }) {
  return (
    <Outline className={cn('p-5 short:p-4', msLeft !== null && 'border-foreground')}>
      <div className="text-6xl leading-none font-semibold tabular-nums short:text-5xl">{msLeft === null ? '--:--' : clock(msLeft)}</div>
      <div className="mt-3 flex items-center gap-2 text-lg text-muted-foreground short:mt-2">
        <Signal01 size={16} className="shrink-0" />
        {msLeft === null ? 'Earth not called yet' : msLeft > 0 ? 'until a doctor on Earth replies' : "Earth's reply is due"}
      </div>
      <div className="mt-5 flex min-h-7 items-center gap-2 border-t pt-4 text-lg short:mt-3 short:pt-3">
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
  const position = done ? steps.length : index + 1
  return (
    <Outline className="p-5 short:p-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-3xl font-semibold text-balance">{done ? 'All steps checked' : steps[index]?.title}</h2>
        <span className="shrink-0 text-lg text-muted-foreground tabular-nums">
          <span aria-hidden>
            {position}/{steps.length}
          </span>
          <span className="sr-only">
            Step {position} of {steps.length}
          </span>
        </span>
      </div>
      <ol className="mt-4 space-y-2 text-lg short:mt-2 short:space-y-1">
        {steps.map((s, i) => {
          const isDone = done || i < index
          return (
            <li key={s.id} className={cn('flex items-center gap-2', isDone ? 'text-pass' : i === index ? 'text-foreground' : 'text-muted-foreground')}>
              <span className="w-6 tabular-nums">{isDone ? <Check size={20} /> : `${i + 1}.`}</span>
              {s.title}
              {isDone && <span className="sr-only">(done)</span>}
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
// Each new verdict re-enters (keyed by kind); the live region stays mounted so screen readers hear it.
export function VerdictBanner({ verdict }: { verdict: Verdict }) {
  const show = verdict.kind !== 'idle' && verdict.kind !== 'done'
  const spoken = show ? [verdict.title, verdict.reason].filter(Boolean).join('. ') : ''
  const { box, icon: Icon } = VERDICT_STYLE[verdict.kind]
  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {spoken}
      </div>
      {show && (
        <div key={verdict.kind} aria-hidden className={cn('absolute inset-x-6 bottom-6 flex items-center gap-5 rounded-(--radius) px-7 py-5', box, ENTER)}>
          {Icon && <Icon size={56} className="shrink-0" />}
          <div>
            <div className={cn('font-bold uppercase tracking-[0.02em]', verdict.kind === 'checking' ? 'text-3xl' : 'text-[64px] leading-none')}>
              {verdict.title}
            </div>
            {verdict.reason && <div className="mt-2 text-xl text-pretty">{verdict.reason}</div>}
          </div>
        </div>
      )}
    </>
  )
}

// DESIGN.md hero: the camera is the full-bleed image, and the text block floats in its left third.
export function StartScreen() {
  return (
    <div className="absolute inset-0 flex flex-col justify-center bg-black/70 px-14">
      <div className="max-w-[560px]">
        <p className="text-[64px] leading-none font-bold tracking-[0.02em] uppercase">Flight Surgeon</p>
        <p className="mt-5 text-2xl leading-snug text-pretty">An AI coach that watches your hands and catches mistakes as they happen.</p>
        <p className="label mt-8 text-muted-foreground">Press Call Earth to begin</p>
      </div>
    </div>
  )
}

// Mars mode readout over the camera, big enough to read from the back of the booth.
export function MarsHud() {
  return (
    <div className={cn('label absolute top-6 left-6 flex items-center gap-2.5 rounded-(--radius) border border-fix bg-black/70 px-4 py-2.5 text-lg text-fix', ENTER)}>
      <CpuChip01 size={22} /> Mars mode · On-device model
    </div>
  )
}

const RESULT = {
  yes: { Icon: CheckCircle, tone: 'text-pass', word: 'Passed' },
  no: { Icon: XCircle, tone: 'text-fix', word: 'Fix' },
  cant_tell: { Icon: HelpCircle, tone: 'text-unsure', word: "Couldn't tell" },
} as const

export function RunRecord({ checks, summary }: { checks: RunCheck[]; summary: string }) {
  return (
    <div className="absolute inset-0 flex flex-col gap-[18px] overflow-y-auto overscroll-contain bg-black/90 p-8">
      <div className="flex items-center gap-4">
        <CheckVerified01 size={48} className="shrink-0 text-pass" />
        <div>
          <h2 className="text-[64px] leading-none font-bold tracking-[0.02em] text-pass uppercase">Complete</h2>
          <p className="mt-2 text-xl text-pretty">{summary}</p>
        </div>
      </div>
      <h3 className="label mt-4 text-muted-foreground">Training record</h3>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-[18px]">
        {checks.map((c, i) => {
          const { Icon, tone, word } = RESULT[c.answer]
          return (
            <Outline key={i} className="overflow-hidden">
              {c.image && (
                <img
                  src={c.image}
                  alt={`Camera frame checked for ${c.stepTitle}`}
                  width={1280}
                  height={720}
                  className="aspect-video h-auto w-full -scale-x-100 object-cover"
                />
              )}
              <div className="flex items-start gap-2 p-4">
                <Icon size={20} className={cn('mt-0.5 shrink-0', tone)} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-semibold">
                      <span className="sr-only">{word}: </span>
                      {c.stepTitle}
                    </span>
                    <span className="text-sm text-muted-foreground tabular-nums">{c.at}</span>
                  </div>
                  <div className="mt-1 break-words text-muted-foreground text-pretty">{c.reason}</div>
                </div>
              </div>
            </Outline>
          )
        })}
      </div>
    </div>
  )
}

export function Caption({ text }: { text: string }) {
  return (
    <Outline className="mx-6 flex min-h-24 items-center justify-center px-6 py-5 text-center text-3xl leading-tight font-medium text-balance">
      <p role="status" aria-live="polite">
        {text}
      </p>
    </Outline>
  )
}

// Type to the coach. Answers come back as the caption (and are spoken), so this panel only
// holds the box and echoes what was asked. Empty submits are ignored; the button only disables
// while a question is in flight.
export function AskPanel({ onAsk, asking, asked }: { onAsk: (q: string) => void; asking: boolean; asked: string | null }) {
  const [text, setText] = useState('')
  function submit(e: React.FormEvent) {
    e.preventDefault()
    const q = text.trim()
    if (!q || asking) return
    onAsk(q)
    setText('')
  }
  return (
    <Outline className="p-5 short:p-4">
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
      {asked && (
        <p className="mt-3 truncate text-muted-foreground short:mt-2" title={asked}>
          You asked: “{asked}”
        </p>
      )}
    </Outline>
  )
}
