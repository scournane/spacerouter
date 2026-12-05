import { useEffect, useRef, useState } from 'react'
import { Camera01 } from '@untitledui/icons'
import { ChatButton, Feed } from '@/components/Feed'
import { Overlay } from '@/components/Overlay'
import {
  ActionCard,
  BigButton,
  CONNECT_ICONS,
  Handoff,
  IntakePage,
  StartPage,
  TopBar,
  VerdictBanner,
  type CheckState,
} from '@/components/Panels'
import { useCamera } from '@/hooks/useCamera'
import { getHealth, getProtocol, postAsk, postCheck, setMars } from '@/lib/api'
import { EARTH_ONE_WAY_MIN } from '@/lib/earth'
import { findBlobs, sampleVideo, snapToBlob } from '@/lib/track'
import { speak, stopSpeech, unlockSpeech } from '@/lib/speech'
import type { FeedItem, Health, Phase, Protocol, RunCheck, Spot, Tone, Verdict } from '@/types'

const MAX_STRIKES = 2
const VERDICT_WORD = { yes: 'Pass', no: 'Fix', cant_tell: "Can't tell" } as const

// Intake answers as one short line for Earth: "A crewmate, heavy bleeding from an arm or leg, left arm, just now."
const intakeLine = (list: { answer: string }[]) =>
  `${list.map((a, i) => (i ? a.answer[0].toLowerCase() + a.answer.slice(1) : a.answer)).join(', ')}.`

export default function App() {
  const [protocol, setProtocol] = useState<Protocol | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [phase, setPhase] = useState<Phase>('start')
  const [index, setIndex] = useState(0)
  const [verdict, setVerdict] = useState<Verdict>({ kind: 'idle' })
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState(false)
  const [checks, setChecks] = useState<RunCheck[]>([])
  const [summary, setSummary] = useState('')
  const [feed, setFeed] = useState<FeedItem[]>([])
  const [feedOpen, setFeedOpen] = useState(false)
  const [intakeIndex, setIntakeIndex] = useState(0)
  const [answers, setAnswers] = useState<{ question: string; answer: string }[]>([])
  const [online, setOnline] = useState(() => navigator.onLine)
  const [connectStartedAt, setConnectStartedAt] = useState(() => Date.now())
  const [shownRows, setShownRows] = useState(0)
  const [, setTick] = useState(0)
  const [asking, setAsking] = useState(false)
  const [appliedAt, setAppliedAt] = useState<number | null>(null)

  // Per-run bookkeeping. Reset swaps in a new object, so a check that was in flight
  // when Reset was pressed sees a different run and drops its result.
  const run = useRef({ id: crypto.randomUUID(), strikes: {} as Record<string, number>, fixes: 0, busy: false, appliedAt: null as number | null })
  const feedId = useRef(0)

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

  function post(kind: FeedItem['kind'], text: string, tone: Tone = 'info', image?: string | null, spot?: Spot, stepId?: string) {
    const item = { id: ++feedId.current, kind, text, at: Date.now(), tone, image, ...spot, stepId }
    setFeed(list => [...list, item])
  }

  // An update sent to Earth: a title line, an optional verdict label, one short detail sentence, small metadata.
  function uplink(u: Pick<FeedItem, 'title' | 'verdict' | 'text' | 'meta' | 'image' | 'point' | 'box'> & { tone?: Tone }) {
    const item: FeedItem = { tone: 'info', ...u, id: ++feedId.current, kind: 'earth', at: Date.now() }
    setFeed(list => [...list, item])
  }

  function say(text: string, stepId?: string) {
    setCaption(text)
    post('ai', text, 'info', undefined, undefined, stepId)
    return speak(text)
  }

  // Type to the coach (from the feed). The server answers from the protocol only, or says it's
  // out of scope, on the cloud model or the laptop in Mars mode. The answer is posted, captioned and spoken.
  async function onAsk(question: string) {
    unlockSpeech()
    if (!protocol || asking) return
    const myRun = run.current
    const stepId = phase === 'done' ? null : (protocol.steps[index]?.id ?? null)
    post('crew', question)
    setAsking(true)
    const r = await postAsk(stepId, question, myRun.id)
    if (run.current !== myRun) return
    setAsking(false)
    if (r.error) return post('ai', r.answer, 'unsure')
    say(r.answer)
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
    uplink({ title: 'Medical event', text: 'Crew member injured, AI coach engaged.', meta: 'Intake follows' })
    setPhase('intake')
    setIntakeIndex(0)
    setAnswers([])
  }

  function onAnswer(option: { label: string; stop?: boolean }) {
    if (!protocol) return
    const q = protocol.intake[intakeIndex]
    const next = [...answers, { question: q.question, answer: option.label }]
    setAnswers(next)
    post('crew', `${q.question} ${option.label}.`)
    if (option.stop) {
      uplink({ title: 'Intake', verdict: 'Get help', text: intakeLine(next), meta: 'Outside this protocol', tone: 'unsure' })
      setPhase('stopped')
      say(protocol.intake_stop)
      return
    }
    if (intakeIndex < protocol.intake.length - 1) return setIntakeIndex(intakeIndex + 1)
    uplink({ title: 'Intake', text: intakeLine(next), meta: 'Tourniquet protocol selected' })
    setPhase('running')
    setIndex(0)
    say(`Earth has the intake. Messages take ${EARTH_ONE_WAY_MIN} minutes, so I'll work with you now. ${protocol.steps[0].say}`, protocol.steps[0].id)
  }

  async function onCheck() {
    unlockSpeech()
    if (!protocol || run.current.busy || phase !== 'running') return
    const myRun = run.current
    const step = protocol.steps[index]

    myRun.busy = true
    setBusy(true)
    post('crew', 'Check my work.')
    setVerdict({ kind: 'checking', title: 'Checking' })
    const image = camera.grabFrame()
    // The red tape in the same frame, to correct the AI's ring on the Assess step.
    const sample = camera.videoRef.current && sampleVideo(camera.videoRef.current, document.createElement('canvas'))
    const wounds = sample ? findBlobs(sample.data, sample.w, sample.h, protocol.setup.colors.wound) : []
    const r = image
      ? await postCheck(step.id, image, myRun.id)
      : { answer: 'cant_tell' as const, reason: 'Camera is not running. Allow the camera and reload.', ms: null, seen: '' }
    if (run.current !== myRun) return
    // A pass keeps the button locked until the next step is up, so the same step can't be checked twice.
    if (r.answer !== 'yes') {
      myRun.busy = false
      setBusy(false)
    }
    setChecks(list => [...list, { stepTitle: step.title, answer: r.answer, reason: r.reason, image, at: new Date().toISOString() }])

    // On Assess the AI looks at the wound, so a red blob near its point is the better ring.
    // Later steps look at the strap, so their ring stays where the AI put it.
    const snapped = step.phase === 'assess' && r.point ? snapToBlob(r.point, wounds) : null
    const spot: Spot = snapped ?? { point: r.point, box: r.box }
    const secs = r.ms !== null ? `${(r.ms / 1000).toFixed(1)} s` : ''
    const tone: Tone = r.answer === 'yes' ? 'pass' : r.answer === 'no' ? 'fix' : 'unsure'
    uplink({
      title: step.title,
      verdict: VERDICT_WORD[r.answer],
      text: r.reason || r.seen || '',
      meta: [secs && `Checked in ${secs}`, r.answer === 'no' && 'Correction given'].filter(Boolean).join(' · '),
      tone,
      image,
      ...spot,
    })

    if (r.answer === 'yes') {
      // The tourniquet timer starts the moment its check passes.
      if (step.id === protocol.overlay.timer_step) {
        myRun.appliedAt = Date.now()
        setAppliedAt(myRun.appliedAt)
      }
      setVerdict({ kind: 'pass', title: 'Pass', reason: `${r.reason || step.pass}${secs ? ` · AI ${secs}` : ''}`, ...spot })
      await say(step.pass)
      if (run.current !== myRun) return
      myRun.busy = false
      setBusy(false)
      setVerdict({ kind: 'idle' })
      if (index === protocol.steps.length - 1) return finish()
      setIndex(index + 1)
      say(protocol.steps[index + 1].say, protocol.steps[index + 1].id)
      return
    }

    if (r.answer === 'no') {
      myRun.fixes++
      myRun.strikes[step.id] = (myRun.strikes[step.id] ?? 0) + 1
      if (myRun.strikes[step.id] >= MAX_STRIKES) {
        setPhase('help')
        setVerdict({ kind: 'help', title: 'Get help', reason: r.reason, ...spot })
        uplink({ title: step.title, verdict: 'Get help', text: 'Failed twice, crew told to stop and get help.', tone: 'fix' })
        say(protocol.get_help)
      } else {
        setVerdict({ kind: 'fix', title: 'Fix', reason: `${r.reason}${secs ? ` · AI ${secs}` : ''}`, ...spot })
        say(step.fix, step.id)
      }
      return
    }

    setVerdict({ kind: 'unsure', title: "Can't tell", reason: r.reason, ...spot })
    say(protocol.cant_tell)
  }

  function finish() {
    if (!protocol) return
    const at = new Date(run.current.appliedAt ?? Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const n = protocol.steps.length
    const fixes = run.current.fixes
    const line = `${protocol.overlay.applied_at} ${at}. ${n} of ${n} checks passed, ${fixes} correction${fixes === 1 ? '' : 's'}.`
    uplink({
      title: 'Hand-off report',
      verdict: 'Complete',
      text: `${protocol.overlay.applied_at} ${at}, requesting a plan for next care.`,
      meta: `${n} of ${n} checks passed · ${fixes} correction${fixes === 1 ? '' : 's'}`,
      tone: 'pass',
    })
    setPhase('done')
    setSummary(line)
    say(`${protocol.done.say} The full report reaches Earth in ${EARTH_ONE_WAY_MIN} minutes.`)
  }

  function onReset() {
    stopSpeech()
    run.current = { id: crypto.randomUUID(), strikes: {}, fixes: 0, busy: false, appliedAt: null }
    setPhase('start')
    setIntakeIndex(0)
    setAnswers([])
    setShownRows(0)
    setConnectStartedAt(Date.now())
    setIndex(0)
    setBusy(false)
    setChecks([])
    setSummary('')
    setFeed([])
    setFeedOpen(false)
    setVerdict({ kind: 'idle' })
    setCaption('')
    setAsking(false)
    setAppliedAt(null)
  }

  const step = protocol?.steps[index]
  // The 3D how-to mirrors to the injured arm from the intake; a leg or no answer shows a left arm.
  const where = answers.find(a => a.question === protocol?.intake.find(q => q.id === 'where')?.question)?.answer ?? ''
  const details = protocol?.visual && { labels: protocol.visual, steps: protocol.steps, side: /right arm/i.test(where) ? ('right' as const) : ('left' as const) }
  const treatSteps = protocol?.steps.filter(s => s.phase === 'treat') ?? []
  const stage =
    phase === 'start' || phase === 'intake'
      ? null
      : phase === 'done'
        ? 2
        : step?.phase === 'assess'
          ? 0
          : 1
  const stepLabel =
    step?.phase === 'treat'
      ? `Treat · step ${treatSteps.indexOf(step) + 1} of ${treatSteps.length} · ${step.title}`
      : `Assess · ${step?.title ?? ''}`

  return (
    <div className="grid h-full grid-rows-[auto_1fr]">
      <TopBar
        stage={stage}
        health={health}
        onToggleMars={toggleMars}
        onReset={onReset}
      />

      <div className="flex min-h-0">
        <main className="relative min-h-0 min-w-0 flex-1 overflow-clip bg-black">
          <video ref={camera.videoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" />

          {protocol && (
            <Overlay
              video={camera.videoRef}
              verdict={verdict}
              appliedAt={appliedAt}
              words={protocol.overlay}
              colors={protocol.setup.colors}
              tracking={phase === 'running' || phase === 'help' || phase === 'stopped'}
              assess={phase === 'running' && step?.phase === 'assess'}
            />
          )}

          <VerdictBanner verdict={verdict} right={feedOpen ? 'right-[444px]' : 'right-[104px]'} top={appliedAt !== null ? 'top-20' : 'top-6'} />

          {phase === 'running' && (
            <ActionCard label={stepLabel} text={caption} right={feedOpen ? 'right-[444px]' : 'right-6'}>
              <BigButton onClick={onCheck} disabled={busy} className="px-10 text-2xl">
                <Camera01 size={26} /> {busy ? 'Checking…' : 'Check'}
              </BigButton>
            </ActionCard>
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
