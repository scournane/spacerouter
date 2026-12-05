import { useEffect, useRef, useState } from 'react'
import { Camera01, Loading02 } from '@untitledui/icons'
import { CaseList, type CaseSummary } from '@/components/Cases'
import { ChatButton, Feed } from '@/components/Feed'
import { Overlay } from '@/components/Overlay'
import {
  ActionCard,
  BigButton,
  CONNECT_ICONS,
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
import { getHealth, getProtocol, postAsk, postCheck, setMars } from '@/lib/api'
import { EARTH_ONE_WAY_MIN } from '@/lib/earth'
import { routeReceived, routeSent, routeUplink } from '@/lib/route'
import { onSpeakingChange, speak, stopSpeech, unlockSpeech } from '@/lib/speech'
import { findBlobs, sampleVideo, snapToBlob } from '@/lib/track'
import type { FeedItem, Health, Phase, Protocol, RunCheck, Spot, Tone, Verdict } from '@/types'

const MAX_STRIKES = 2
const VERDICT_WORD = { yes: 'Pass', no: 'Fix', cant_tell: "Can't tell" } as const

// Intake answers as one short line for Earth: "A crewmate, heavy bleeding from an arm or leg, left arm, just now."
const intakeLine = (list: { answer: string }[]) =>
  `${list.map((a, i) => (i ? a.answer[0].toLowerCase() + a.answer.slice(1) : a.answer)).join(', ')}.`

// The first update to Earth for every injury.
const medicalEvent = (id: number): FeedItem => ({
  id,
  kind: 'earth',
  at: Date.now(),
  tone: 'info',
  title: 'Medical event',
  text: 'Crew member injured, AI coach engaged.',
  meta: 'Intake follows',
})

// Everything about one injury. Several can run side by side, each in its own chat.
type Case = CaseSummary & {
  verdict: Verdict
  caption: string
  busy: boolean
  checks: RunCheck[]
  summary: string
  intakeIndex: number
  asking: boolean
  // When this injury's tourniquet check passed; drives its timer on the camera.
  appliedAt: number | null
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
    appliedAt: null,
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
  const tallies = useRef<Record<string, { strikes: Record<string, number>; fixes: number; busy: boolean; appliedAt: number | null }>>({})
  const tally = (id: string) => (tallies.current[id] ??= { strikes: {}, fixes: 0, busy: false, appliedAt: null })
  const feedId = useRef(0)

  const current = cases.find(c => c.id === activeId) ?? cases[0]
  const { phase, index, verdict, caption, busy, checks, summary, feed, intakeIndex, answers, asking, appliedAt } = current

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

  function post(id: string, kind: FeedItem['kind'], text: string, tone: Tone = 'info', image?: string | null, spot?: Spot, stepId?: string) {
    const item = { id: ++feedId.current, kind, text, at: Date.now(), tone, image, ...spot, stepId }
    patch(id, c => ({ feed: [...c.feed, item] }))
  }

  // An update sent to Earth: a title line, an optional verdict label, one short detail sentence, small metadata.
  function uplink(id: string, u: Pick<FeedItem, 'title' | 'verdict' | 'text' | 'meta' | 'image' | 'point' | 'box'> & { tone?: Tone }) {
    const item: FeedItem = { tone: 'info', ...u, id: ++feedId.current, kind: 'earth', at: Date.now() }
    patch(id, c => ({ feed: [...c.feed, item] }))
    routeUplink()
  }

  // stepId puts a View details button under the message for that step's 3D how-to.
  function say(id: string, text: string, stepId?: string) {
    patch(id, () => ({ caption: text }))
    post(id, 'ai', text, 'info', undefined, undefined, stepId)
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
    const c = newCase(number, 'intake', [medicalEvent(++feedId.current)])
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
    if (!protocol || asking) return
    const stepId = phase === 'done' ? null : (protocol.steps[index]?.id ?? null)
    post(id, 'crew', question)
    patch(id, () => ({ asking: true }))
    const r = await postAsk(stepId, question, id)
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
    patch(id, c => ({ feed: [...c.feed, medicalEvent(++feedId.current)] }))
    patch(id, () => ({ phase: 'intake', intakeIndex: 0, answers: [] }))
  }

  function onAnswer(option: { label: string; stop?: boolean }) {
    if (!protocol) return
    const id = current.id
    const q = protocol.intake[intakeIndex]
    const next = [...answers, { question: q.question, answer: option.label }]
    patch(id, () => ({ answers: next }))
    post(id, 'crew', `${q.question} ${option.label}.`)
    if (option.stop) {
      uplink(id, { title: 'Intake', verdict: 'Get help', text: intakeLine(next), meta: 'Outside this protocol', tone: 'unsure' })
      patch(id, () => ({ phase: 'stopped' }))
      say(id, protocol.intake_stop)
      return
    }
    if (intakeIndex < protocol.intake.length - 1) return patch(id, () => ({ intakeIndex: intakeIndex + 1 }))
    uplink(id, { title: 'Intake', text: intakeLine(next), meta: 'Tourniquet protocol selected' })
    patch(id, () => ({ phase: 'running', index: 0 }))
    post(id, 'ai', protocol.earth.intake)
    say(id, protocol.steps[0].say, protocol.steps[0].id)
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
    if (!protocol || t.busy || phase !== 'running') return
    const step = protocol.steps[index]

    t.busy = true
    const reason = health?.mode === 'local' ? 'Looking at the photo. About 5 seconds on this laptop.' : 'Looking at the photo.'
    patch(id, () => ({ busy: true, verdict: { kind: 'checking', title: 'Checking', reason } }))
    post(id, 'crew', 'Check my work.')
    const image = camera.grabFrame()
    // The red tape in the same frame, to correct the AI's ring on the Assess step.
    const sample = camera.videoRef.current && sampleVideo(camera.videoRef.current, document.createElement('canvas'))
    const wounds = sample ? findBlobs(sample.data, sample.w, sample.h, protocol.setup.colors.wound) : []
    const routeId = crypto.randomUUID()
    if (image) routeSent(routeId)
    const r = image
      ? await postCheck(step.id, image, id)
      : { answer: 'cant_tell' as const, reason: 'Camera is not running. Allow the camera and reload.', ms: null, seen: '' }
    if (image) routeReceived(routeId, r)
    if (!live.current.has(id)) return
    // A pass keeps the button locked until the next step is up, so the same step can't be checked twice.
    if (r.answer !== 'yes') {
      t.busy = false
      patch(id, () => ({ busy: false }))
    }
    patch(id, c => ({ checks: [...c.checks, { stepTitle: step.title, answer: r.answer, reason: r.reason, image, at: new Date().toISOString() }] }))

    // On Assess the AI looks at the wound, so a red blob near its point is the better ring.
    // Later steps look at the strap, so their ring stays where the AI put it.
    const snapped = step.phase === 'assess' && r.point ? snapToBlob(r.point, wounds) : null
    const spot: Spot = snapped ?? { point: r.point, box: r.box }
    const secs = r.ms !== null ? `${(r.ms / 1000).toFixed(1)} s` : ''
    const tone: Tone = r.answer === 'yes' ? 'pass' : r.answer === 'no' ? 'fix' : 'unsure'
    uplink(id, {
      title: step.title,
      verdict: VERDICT_WORD[r.answer],
      text: r.reason || r.seen || '',
      meta: [secs && `Checked in ${secs}`, r.answer === 'no' && 'Correction given'].filter(Boolean).join(' · '),
      tone,
      image,
      ...spot,
    })

    if (r.answer === 'yes') {
      // This injury's tourniquet timer starts the moment its check passes.
      if (step.id === protocol.overlay.timer_step) {
        const at = Date.now()
        t.appliedAt = at
        patch(id, () => ({ appliedAt: at }))
      }
      patch(id, () => ({ verdict: { kind: 'pass', title: 'Pass', reason: `${r.reason || step.pass}${secs ? ` · AI ${secs}` : ''}`, ...spot } }))
      await say(id, step.pass)
      if (!live.current.has(id)) return
      t.busy = false
      patch(id, () => ({ busy: false, verdict: { kind: 'idle' } }))
      if (index === protocol.steps.length - 1) return finish(id)
      patch(id, () => ({ index: index + 1 }))
      say(id, protocol.steps[index + 1].say, protocol.steps[index + 1].id)
      return
    }

    if (r.answer === 'no') {
      t.fixes++
      t.strikes[step.id] = (t.strikes[step.id] ?? 0) + 1
      if (t.strikes[step.id] >= MAX_STRIKES) {
        patch(id, () => ({ phase: 'help', verdict: { kind: 'help', title: 'Get help', reason: r.reason, ...spot } }))
        uplink(id, { title: step.title, verdict: 'Get help', text: 'Failed twice, crew told to stop and get help.', tone: 'fix' })
        say(id, protocol.get_help)
      } else {
        patch(id, () => ({ verdict: { kind: 'fix', title: 'Fix', reason: `${r.reason}${secs ? ` · AI ${secs}` : ''}`, ...spot } }))
        say(id, step.fix, step.id)
      }
      return
    }

    patch(id, () => ({ verdict: { kind: 'unsure', title: "Can't tell", reason: r.reason, ...spot } }))
    say(id, protocol.cant_tell)
  }

  function finish(id: string) {
    if (!protocol) return
    const t = tally(id)
    const at = new Date(t.appliedAt ?? Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const n = protocol.steps.length
    const fixes = t.fixes
    const line = `${protocol.overlay.applied_at} ${at}. ${n} of ${n} checks passed, ${fixes} correction${fixes === 1 ? '' : 's'}.`
    uplink(id, {
      title: 'Hand-off report',
      verdict: 'Complete',
      text: `${protocol.overlay.applied_at} ${at}, requesting a plan for next care.`,
      meta: `${n} of ${n} checks passed · ${fixes} correction${fixes === 1 ? '' : 's'}`,
      tone: 'pass',
    })
    patch(id, () => ({ phase: 'done', summary: line }))
    say(id, `${protocol.done.say} ${protocol.earth.report}`)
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

  const step = protocol?.steps[index]
  // The card's headline is always the step's instruction. Anything else the coach said last
  // (a correction, an answer, "can't see") sits under it instead of replacing it.
  const note = step && caption && !caption.includes(step.say) && caption !== protocol?.steps[index - 1]?.pass ? caption : undefined
  const stage =
    phase === 'start' || phase === 'intake'
      ? null
      : phase === 'done'
        ? 2
        : step?.phase === 'assess'
          ? 0
          : 1
  // The 3D how-to mirrors to the injured arm from the intake; a leg or no answer shows a left arm.
  const where = answers.find(a => a.question === protocol?.intake.find(q => q.id === 'where')?.question)?.answer ?? ''
  const details = protocol?.visual && { labels: protocol.visual, steps: protocol.steps, side: /right arm/i.test(where) ? ('right' as const) : ('left' as const) }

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

          {/* Keyed by injury, so brackets, ring and timer start fresh on each one. */}
          {protocol && (
            <Overlay
              key={current.id}
              video={camera.videoRef}
              verdict={verdict}
              appliedAt={appliedAt}
              words={protocol.overlay}
              colors={protocol.setup.colors}
              tracking={phase === 'running' || phase === 'help' || phase === 'stopped'}
              assess={phase === 'running' && step?.phase === 'assess'}
            />
          )}

          {phase === 'running' && verdict.kind === 'idle' && <FramingGuide show={step?.show} right={feedOpen ? 'calc(420px + 10%)' : '10%'} />}

          <VerdictBanner verdict={verdict} right={feedOpen ? 'right-[444px]' : 'right-[180px]'} top={appliedAt !== null ? 'top-20' : 'top-6'} />

          {phase === 'running' && protocol && (
            <StepCard
              steps={protocol.steps}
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

          {phase === 'done' && (
            <Handoff
              summary={summary}
              uplinks={feed.filter(i => i.kind === 'earth')}
              checks={checks}
              appliedAt={appliedAt}
              timerLabel={protocol?.overlay.timer ?? ''}
            />
          )}

          {!['start', 'intake'].includes(phase) && (
            <>
              {!feedOpen && <ChatButton count={feed.filter(i => i.kind === 'earth').length} onClick={() => setFeedOpen(true)} />}
              <Feed items={feed} open={feedOpen} onClose={() => setFeedOpen(false)} onSend={onAsk} sending={asking} details={details} />
            </>
          )}

          {phase === 'intake' && protocol && (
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
