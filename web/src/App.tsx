import { useEffect, useRef, useState } from 'react'
import { Camera01, Loading02 } from '@untitledui/icons'
import { CaseList, type CaseSummary } from '@/components/Cases'
import { ChatButton, Feed } from '@/components/Feed'
import {
  ActionCard,
  BigButton,
  CONNECT_ICONS,
  DescribePage,
  FramingGuide,
  Handoff,
  IntakePage,
  StartPage,
  StepCard,
  TopBar,
  VerdictBanner,
  type CheckState,
} from '@/components/Panels'
import { useCamera } from '@/hooks/useCamera'
import { getHealth, getProtocol, postAsk, postCheck, postCustomProtocol, setMars } from '@/lib/api'
import { EARTH_ONE_WAY_MIN } from '@/lib/earth'
import { onSpeakingChange, speak, stopSpeech, unlockSpeech } from '@/lib/speech'
import type { FeedItem, Health, Phase, Protocol, RunCheck, Tone, Verdict } from '@/types'

const MAX_STRIKES = 2
const VERDICT_WORD = { yes: 'PASS', no: 'FIX', cant_tell: 'UNCLEAR' } as const

// Everything about one injury. Several can run side by side, each in its own chat.
type Case = CaseSummary & {
  verdict: Verdict
  caption: string
  busy: boolean
  checks: RunCheck[]
  summary: string
  intakeIndex: number
  asking: boolean
  custom?: Protocol // AI-written steps for a custom injury (not reviewed)
  describing: boolean // on the "Describe the injury" page
  writing: boolean // waiting for the AI to write the steps
  writeError?: string
}

function newCase(number: number, phase: Phase = 'start', feed: FeedItem[] = []): Case {
  return {
    id: crypto.randomUUID(),
    number,
    createdAt: Date.now(),
    phase,
    index: 0,
    answers: [],
    feed,
    verdict: { kind: 'idle' },
    caption: '',
    busy: false,
    checks: [],
    summary: '',
    intakeIndex: 0,
    asking: false,
    describing: false,
    writing: false,
  }
}

export default function App() {
  const [protocol, setProtocol] = useState<Protocol | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [cases, setCases] = useState<Case[]>(() => [newCase(1)])
  const [activeId, setActiveId] = useState(() => cases[0].id)
  const [feedOpen, setFeedOpen] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => onSpeakingChange(setSpeaking), [])
  const [online, setOnline] = useState(() => navigator.onLine)
  const [connectStartedAt, setConnectStartedAt] = useState(() => Date.now())
  const [shownRows, setShownRows] = useState(0)
  const [, setTick] = useState(0)

  // Per-case bookkeeping outside React state. Reset swaps in a case with a new id, so a check
  // that was in flight finds its case gone and drops its result. Checks and answers that land
  // while you're on another case are still posted to their own case, just not spoken.
  const active = useRef(activeId)
  const live = useRef(new Set([activeId]))
  const tallies = useRef<Record<string, { strikes: Record<string, number>; fixes: number; busy: boolean }>>({})
  const tally = (id: string) => (tallies.current[id] ??= { strikes: {}, fixes: 0, busy: false })
  const feedId = useRef(0)

  const current = cases.find(c => c.id === activeId) ?? cases[0]
  const { phase, index, verdict, caption, busy, checks, summary, feed, intakeIndex, answers, asking } = current
  // The steps this case follows: its AI-written ones for a custom injury, else the reviewed protocol.
  const steps = current.custom ?? protocol

  function patch(id: string, fn: (c: Case) => Partial<Case>) {
    setCases(list => list.map(c => (c.id === id ? { ...c, ...fn(c) } : c)))
  }

  const camera = useCamera()

  useEffect(() => {
    getProtocol().then(setProtocol)
  }, [])

  // The server can switch to the on-device model whenever the cloud drops, so keep the badge live.
  useEffect(() => {
    const refresh = () => getHealth().then(setHealth).catch(() => {})
    refresh()
    const timer = setInterval(refresh, 2000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  // Systems check: tick the rows off one at a time, top to bottom, in place.
  useEffect(() => {
    if (phase !== 'start') return
    const timer = setInterval(() => {
      setShownRows(n => Math.min(5, n + 1))
      setTick(t => t + 1)
    }, 500)
    return () => clearInterval(timer)
  }, [phase])

  async function toggleMars() {
    await setMars(!health?.mars_switch)
    getHealth().then(setHealth).catch(() => {})
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Typing an "m" into the coach box must not flip Mars mode.
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, [contenteditable="true"]') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'm' || e.key === 'M') toggleMars()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  function post(id: string, kind: FeedItem['kind'], text: string, tone: Tone = 'info', image?: string | null, point?: [number, number] | null) {
    const item = { id: ++feedId.current, kind, text, at: Date.now(), tone, image, point }
    patch(id, c => ({ feed: [...c.feed, item] }))
  }

  function say(id: string, text: string) {
    patch(id, () => ({ caption: text }))
    post(id, 'ai', text)
    return active.current === id ? speak(text) : Promise.resolve()
  }

  function selectCase(id: string) {
    if (id === active.current) return
    stopSpeech()
    active.current = id
    setActiveId(id)
  }

  // A new injury skips the systems check (it already passed) and opens straight on intake.
  function onNewCase() {
    unlockSpeech()
    if (cases.every(c => c.phase === 'start')) return
    const number = Math.max(...cases.map(c => c.number)) + 1
    const event: FeedItem = { id: ++feedId.current, kind: 'earth', text: 'MEDICAL EVENT\nCrew member injured. AI coach engaged on Mars.\nIntake follows.', at: Date.now(), tone: 'info' }
    const c = newCase(number, 'intake', [event])
    live.current.add(c.id)
    setCases(list => [...list, c])
    setFeedOpen(false)
    selectCase(c.id)
  }

  // Type to the coach (from the feed). The server answers from the protocol only, or says it's
  // out of scope, on the cloud model or the laptop in Mars mode. The answer is posted, captioned and spoken.
  async function onAsk(question: string) {
    unlockSpeech()
    const id = current.id
    if (!steps || asking) return
    const stepId = phase === 'done' ? null : (steps.steps[index]?.id ?? null)
    post(id, 'crew', question)
    patch(id, () => ({ asking: true }))
    const r = await postAsk(stepId, question, id, current.custom?.id)
    if (!live.current.has(id)) return
    patch(id, () => ({ asking: false }))
    if (r.error) return post(id, 'ai', r.answer, 'unsure')
    say(id, r.answer)
  }

  // ---- Systems check rows ----
  const waited = Date.now() - connectStartedAt
  const cameraRow: CheckState = camera.error ? 'fail' : camera.ready ? 'ok' : 'checking'
  const hasKey = !!health?.model
  const timedOut = waited > 6000
  const cloudRow: CheckState = !health
    ? timedOut ? 'off' : 'checking'
    : health.link_up === true
      ? 'ok'
      : !hasKey || !online || health.link_up === false || timedOut
        ? 'off'
        : 'checking'
  const localRow: CheckState = !health
    ? timedOut ? 'fail' : 'checking'
    : health.local_ready === true
      ? 'ok'
      : health.local_ready === false
        ? 'fail'
        : timedOut
          ? 'fail'
          : 'checking'
  const rows = [
    { icon: CONNECT_ICONS.camera, label: 'Camera', state: cameraRow, detail: camera.error ? 'Blocked. Allow the camera and reload.' : camera.ready ? 'Live' : 'Starting…' },
    { icon: CONNECT_ICONS.network, label: 'Network', state: (online ? 'ok' : 'off') as CheckState, detail: online ? 'Online' : 'No Wi-Fi' },
    {
      icon: CONNECT_ICONS.cloud,
      label: 'Cloud AI',
      state: cloudRow,
      detail: cloudRow === 'ok' ? `Reachable · ${health?.model}` : cloudRow === 'checking' ? 'Reaching the model…' : !hasKey ? 'No API key' : 'Unreachable',
    },
    {
      icon: CONNECT_ICONS.local,
      label: 'On-device AI',
      state: localRow,
      detail: localRow === 'ok' ? `Ready · ${health?.local_model}` : localRow === 'checking' ? 'Loading…' : 'Not running',
    },
    { icon: CONNECT_ICONS.earth, label: 'Earth link', state: 'ok' as CheckState, detail: `Connected · ${EARTH_ONE_WAY_MIN} min each way` },
  ]
  const settled = shownRows >= rows.length && rows.every(r => r.state !== 'checking')
  const aiReady = cloudRow === 'ok' || localRow === 'ok'
  const connectVerdict = !settled ? null : cloudRow === 'ok' ? 'Online' : localRow === 'ok' ? 'Mars mode' : 'No AI reachable'
  const startReady = settled && aiReady && cameraRow === 'ok'

  // ---- Run ----
  function onStart() {
    unlockSpeech()
    if (!protocol) return
    const id = current.id
    post(id, 'earth', 'MEDICAL EVENT\nCrew member injured. AI coach engaged on Mars.\nIntake follows.')
    patch(id, () => ({ phase: 'intake', intakeIndex: 0, answers: [] }))
  }

  function onAnswer(option: { label: string; stop?: boolean }) {
    if (!protocol) return
    const id = current.id
    const q = protocol.intake[intakeIndex]
    const next = [...answers, { question: q.question, answer: option.label }]
    patch(id, () => ({ answers: next }))
    post(id, 'crew', `${q.question} ${option.label}.`)
    // "Something else": the crew describes it and the AI writes steps for it.
    if (option.stop && q.id === 'what') {
      patch(id, () => ({ describing: true, writeError: undefined }))
      return
    }
    if (option.stop) {
      post(id, 'earth', `INTAKE\n${next.map(a => `${a.question} ${a.answer}`).join('\n')}\nOutside this protocol. Crew told to get help.`, 'unsure')
      patch(id, () => ({ phase: 'stopped' }))
      say(id, protocol.intake_stop)
      return
    }
    if (intakeIndex < protocol.intake.length - 1) return patch(id, () => ({ intakeIndex: intakeIndex + 1 }))
    post(id, 'earth', `INTAKE\n${next.map(a => `${a.question} ${a.answer}`).join('\n')}\nProtocol selected: tourniquet.`)
    patch(id, () => ({ phase: 'running', index: 0 }))
    say(id, `Earth has the intake. Messages take ${EARTH_ONE_WAY_MIN} minutes, so I'll work with you now. ${protocol.steps[0].say}`)
  }

  async function onDescribe(description: string) {
    const id = current.id
    patch(id, () => ({ writing: true, writeError: undefined }))
    post(id, 'crew', `The injury: ${description}.`)
    const r = await postCustomProtocol(description)
    if (!live.current.has(id)) return
    if (!r.protocol) return patch(id, () => ({ writing: false, writeError: r.error }))
    const P = r.protocol
    patch(id, () => ({ custom: P, label: description, total: P.steps.length, describing: false, writing: false, phase: 'running', index: 0 }))
    post(
      id,
      'earth',
      `INTAKE\n${answers.map(a => `${a.question} ${a.answer}`).join('\n')}\nCustom injury: ${description}\n${P.steps.length} steps written by the AI on Mars. Not reviewed.`,
      'unsure',
    )
    say(id, `Earth has the intake. These steps were written by the AI and aren't reviewed, so they're for training only. ${P.steps[0].say}`)
  }

  function onDescribeBack() {
    patch(current.id, c => ({ describing: false, writeError: undefined, answers: c.answers.slice(0, -1) }))
  }

  // Intake Back: drop the last answer and ask that question again.
  function onIntakeBack() {
    const id = current.id
    if (intakeIndex === 0) return
    patch(id, c => ({ intakeIndex: c.intakeIndex - 1, answers: c.answers.slice(0, -1) }))
  }

  async function onCheck() {
    unlockSpeech()
    const id = current.id
    const t = tally(id)
    if (!steps || t.busy || phase !== 'running') return
    const P = steps
    const step = P.steps[index]

    t.busy = true
    const reason = health?.mode === 'local' ? 'Looking at the photo. About 5 seconds on this laptop.' : 'Looking at the photo.'
    patch(id, () => ({ busy: true, verdict: { kind: 'checking', title: 'Checking', reason } }))
    post(id, 'crew', 'Check my work.')
    const image = camera.grabFrame()
    const r = image
      ? await postCheck(step.id, image, id, current.custom?.id)
      : { answer: 'cant_tell' as const, reason: 'Camera is not running. Allow the camera and reload.', ms: null, seen: '' }
    if (!live.current.has(id)) return
    // A pass keeps the button locked until the next step is up, so the same step can't be checked twice.
    if (r.answer !== 'yes') {
      t.busy = false
      patch(id, () => ({ busy: false }))
    }
    patch(id, c => ({ checks: [...c.checks, { stepTitle: step.title, answer: r.answer, reason: r.reason, image, at: new Date().toISOString() }] }))

    const secs = r.ms !== null ? `${(r.ms / 1000).toFixed(1)} s` : ''
    const tone: Tone = r.answer === 'yes' ? 'pass' : r.answer === 'no' ? 'fix' : 'unsure'
    post(
      id,
      'earth',
      [
        `${step.title.toUpperCase()} · ${VERDICT_WORD[r.answer]}`,
        `AI read: ${r.seen || r.reason}`,
        r.answer === 'no' ? `Correction given: ${step.fix}` : '',
        secs ? `Judged on Mars in ${secs}.` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      tone,
      image,
      r.point,
    )

    if (r.answer === 'yes') {
      patch(id, () => ({ verdict: { kind: 'pass', title: 'Pass', reason: `${r.reason || step.pass}${secs ? ` · AI ${secs}` : ''}` } }))
      await say(id, step.pass)
      if (!live.current.has(id)) return
      t.busy = false
      patch(id, () => ({ busy: false, verdict: { kind: 'idle' } }))
      if (index === P.steps.length - 1) return finish(id, P)
      patch(id, () => ({ index: index + 1 }))
      say(id, P.steps[index + 1].say)
      return
    }

    if (r.answer === 'no') {
      t.fixes++
      t.strikes[step.id] = (t.strikes[step.id] ?? 0) + 1
      if (t.strikes[step.id] >= MAX_STRIKES) {
        patch(id, () => ({ phase: 'help', verdict: { kind: 'help', title: 'Get help', reason: r.reason } }))
        post(id, 'earth', `ALERT\nTwo failed checks on "${step.title}". Crew told to stop and get help.`, 'fix')
        say(id, P.get_help)
      } else {
        patch(id, () => ({ verdict: { kind: 'fix', title: 'Fix', reason: `${r.reason}${secs ? ` · AI ${secs}` : ''}` } }))
        say(id, step.fix)
      }
      return
    }

    patch(id, () => ({ verdict: { kind: 'unsure', title: "Can't tell", reason: r.reason } }))
    say(id, P.cant_tell)
  }

  function finish(id: string, P: Protocol) {
    const at = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const n = P.steps.length
    const fixes = tally(id).fixes
    const line = `${P.custom ? 'Care finished' : 'Tourniquet on'} at ${at}. ${n} of ${n} checks passed, ${fixes} correction${fixes === 1 ? '' : 's'}.`
    post(id, 'earth', `HAND-OFF REPORT\n${line}\nRequesting Earth's plan for next care.`, 'pass')
    patch(id, () => ({ phase: 'done', summary: line }))
    say(id, `${P.done.say} The full report reaches Earth in ${EARTH_ONE_WAY_MIN} minutes.`)
  }

  // Starts the case you're looking at over. Other injuries are left alone.
  function onReset() {
    stopSpeech()
    const fresh = newCase(current.number)
    live.current.delete(current.id)
    live.current.add(fresh.id)
    setCases(list => list.map(c => (c.id === current.id ? fresh : c)))
    active.current = fresh.id
    setActiveId(fresh.id)
    setShownRows(0)
    setConnectStartedAt(Date.now())
    setFeedOpen(false)
  }

  const step = steps?.steps[index]
  // The card's headline is always the step's instruction. Anything else the coach said last
  // (a correction, an answer, "can't see") sits under it instead of replacing it.
  const note = step && caption && !caption.includes(step.say) && caption !== steps?.steps[index - 1]?.pass ? caption : undefined
  const stage =
    phase === 'start' || phase === 'intake'
      ? null
      : phase === 'done'
        ? 2
        : step?.phase === 'assess'
          ? 0
          : 1

  return (
    <div className="grid h-full grid-rows-[auto_1fr]">
      <TopBar
        stage={stage}
        health={health}
        onToggleMars={toggleMars}
        onReset={onReset}
      />

      <div className="flex min-h-0">
        {(cases.length > 1 || phase !== 'start') && (
          <CaseList cases={cases} activeId={activeId} protocol={protocol} onSelect={selectCase} onNew={onNewCase} />
        )}
        <main className="relative min-h-0 min-w-0 flex-1 overflow-clip bg-black">
          <video ref={camera.videoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" />

          {phase === 'running' && verdict.kind === 'idle' && <FramingGuide show={step?.show} right={feedOpen ? 'calc(420px + 10%)' : '10%'} />}

          <VerdictBanner verdict={verdict} right={feedOpen ? 'right-[444px]' : 'right-[180px]'} />

          {phase === 'running' && steps && (
            <StepCard
              steps={steps.steps}
              badge={current.custom ? 'AI-written · not reviewed' : undefined}
              index={index}
              note={note}
              noteTone={verdict.kind === 'fix' ? 'fix' : verdict.kind === 'unsure' ? 'unsure' : 'info'}
              speaking={speaking}
              onRepeat={() => {
                unlockSpeech()
                if (step) speak(note ? `${note} ${step.say}` : step.say)
              }}
              onStopSpeaking={stopSpeech}
              right={feedOpen ? 'right-[444px]' : 'right-6'}
            >
              <BigButton variant="primary" onClick={onCheck} disabled={busy} className="px-10 text-2xl">
                {busy ? <Loading02 size={26} className="animate-spin" /> : <Camera01 size={26} />} {busy ? 'Checking…' : 'Check my work'}
              </BigButton>
            </StepCard>
          )}

          {(phase === 'help' || phase === 'stopped') && <ActionCard label="Stop" text={caption} right={feedOpen ? 'right-[444px]' : 'right-6'} />}

          {phase === 'done' && <Handoff summary={summary} uplinks={feed.filter(i => i.kind === 'earth')} checks={checks} />}

          {!['start', 'intake'].includes(phase) && (
            <>
              {!feedOpen && <ChatButton count={feed.filter(i => i.kind === 'earth').length} onClick={() => setFeedOpen(true)} />}
              <Feed items={feed} open={feedOpen} onClose={() => setFeedOpen(false)} onSend={onAsk} sending={asking} />
            </>
          )}

          {phase === 'intake' && current.describing && (
            <DescribePage key={current.id} writing={current.writing} error={current.writeError} onSubmit={onDescribe} onBack={onDescribeBack} />
          )}

          {phase === 'intake' && !current.describing && protocol && (
            <IntakePage
              question={protocol.intake[intakeIndex].question}
              options={protocol.intake[intakeIndex].options}
              index={intakeIndex}
              total={protocol.intake.length}
              answers={answers}
              onAnswer={onAnswer}
              onBack={onIntakeBack}
            />
          )}

          {phase === 'start' && (
            <StartPage rows={rows} shown={shownRows} status={connectVerdict} ready={startReady} onStart={onStart} />
          )}
        </main>

      </div>
    </div>
  )
}
