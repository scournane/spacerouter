import { useEffect, useRef, useState } from 'react'
import { Camera01, CheckCircle, XCircle } from '@untitledui/icons'
import { ActionCard, BigButton, Handoff, Intro, MarsHud, TopBar, VerdictBanner } from '@/components/Panels'
import { useCamera } from '@/hooks/useCamera'
import { EARTH_ONE_WAY_MIN, useEarthLink } from '@/hooks/useEarthLink'
import { getHealth, getProtocol, postCheck, setMars } from '@/lib/api'
import { speak, stopSpeech, unlockSpeech } from '@/lib/speech'
import type { Health, Phase, Protocol, RunCheck, Verdict } from '@/types'

const MAX_STRIKES = 2

export default function App() {
  const [protocol, setProtocol] = useState<Protocol | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [phase, setPhase] = useState<Phase>('intro')
  const [index, setIndex] = useState(0)
  const [verdict, setVerdict] = useState<Verdict>({ kind: 'idle' })
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState(false)
  const [checks, setChecks] = useState<RunCheck[]>([])
  const [summary, setSummary] = useState('')

  // Per-run bookkeeping. Reset swaps in a new object, so a check that was in flight
  // when Reset was pressed sees a different run and drops its result.
  const run = useRef({ id: crypto.randomUUID(), strikes: {} as Record<string, number>, fixes: 0, busy: false })

  const camera = useCamera()
  const earth = useEarthLink()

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

  async function toggleMars() {
    await setMars(!health?.mars_switch)
    getHealth().then(setHealth).catch(() => {})
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'm' || e.key === 'M') toggleMars()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  function say(text: string) {
    setCaption(text)
    return speak(text)
  }

  function onBegin() {
    unlockSpeech()
    if (!protocol) return
    earth.send('Medical event reported')
    setPhase('triage')
    say(`Message sent to Earth. It reaches them in ${EARTH_ONE_WAY_MIN} minutes, so I'll work with you now. ${protocol.triage.question}`)
  }

  function onTriage(yes: boolean) {
    if (!protocol) return
    if (!yes) {
      earth.send('No heavy limb bleeding reported')
      setPhase('stopped')
      say(protocol.triage.no)
      return
    }
    earth.send('Heavy bleeding from a limb')
    setPhase('running')
    setIndex(0)
    say(protocol.steps[0].say)
  }

  async function onCheck() {
    unlockSpeech()
    if (!protocol || run.current.busy || phase !== 'running') return
    const myRun = run.current
    const step = protocol.steps[index]

    myRun.busy = true
    setBusy(true)
    setVerdict({ kind: 'checking', title: 'Checking…' })
    const image = camera.grabFrame()
    const r = image
      ? await postCheck(step.id, image, myRun.id)
      : { answer: 'cant_tell' as const, reason: 'Camera is not running. Allow the camera and reload.', ms: null }
    if (run.current !== myRun) return
    myRun.busy = false
    setBusy(false)
    setChecks(list => [...list, { stepTitle: step.title, answer: r.answer, reason: r.reason, image, at: new Date().toISOString() }])

    const secs = r.ms !== null ? ` · AI ${(r.ms / 1000).toFixed(1)} s` : ''

    if (r.answer === 'yes') {
      earth.send(`${step.title}: done`, 'pass')
      setVerdict({ kind: 'pass', title: 'Pass', reason: `${r.reason || step.pass}${secs}` })
      await say(step.pass)
      if (run.current !== myRun) return
      setVerdict({ kind: 'idle' })
      if (index === protocol.steps.length - 1) return finish()
      setIndex(index + 1)
      say(protocol.steps[index + 1].say)
      return
    }

    if (r.answer === 'no') {
      earth.send(`${step.title}: corrected (${r.reason})`, 'fix')
      myRun.fixes++
      myRun.strikes[step.id] = (myRun.strikes[step.id] ?? 0) + 1
      if (myRun.strikes[step.id] >= MAX_STRIKES) {
        setPhase('help')
        setVerdict({ kind: 'help', title: 'Get help', reason: r.reason })
        say(protocol.get_help)
      } else {
        setVerdict({ kind: 'fix', title: 'Fix', reason: `${r.reason}${secs}` })
        say(step.fix)
      }
      return
    }

    setVerdict({ kind: 'unsure', title: "Can't tell", reason: r.reason })
    say(protocol.cant_tell)
  }

  function finish() {
    if (!protocol) return
    const at = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const n = protocol.steps.length
    const fixes = run.current.fixes
    earth.send('Hand-off report: tourniquet applied', 'pass')
    setPhase('done')
    setSummary(`Tourniquet on at ${at}. ${n} of ${n} checks passed, ${fixes} correction${fixes === 1 ? '' : 's'}.`)
    say(`${protocol.done.say} The full report reaches Earth in ${EARTH_ONE_WAY_MIN} minutes.`)
  }

  function onReset() {
    stopSpeech()
    earth.reset()
    run.current = { id: crypto.randomUUID(), strikes: {}, fixes: 0, busy: false }
    setPhase('intro')
    setIndex(0)
    setBusy(false)
    setChecks([])
    setSummary('')
    setVerdict({ kind: 'idle' })
    setCaption('')
  }

  const step = protocol?.steps[index]
  const treatSteps = protocol?.steps.filter(s => s.phase === 'treat') ?? []
  const stage =
    phase === 'intro' ? null : phase === 'done' ? 2 : phase === 'triage' || step?.phase === 'assess' ? 0 : 1
  const stepLabel =
    step?.phase === 'treat'
      ? `Treat · step ${treatSteps.indexOf(step) + 1} of ${treatSteps.length} · ${step.title}`
      : `Assess · ${step?.title ?? ''}`

  return (
    <div className="grid h-full grid-rows-[auto_1fr]">
      <TopBar
        stage={stage}
        health={health}
        enRoute={earth.enRoute}
        nextArrivalMs={earth.nextArrivalMs}
        onToggleMars={toggleMars}
        onReset={onReset}
      />

      <main className="relative min-h-0 overflow-hidden bg-black">
        <video ref={camera.videoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" />

        {health?.mode === 'local' && verdict.kind === 'idle' && phase !== 'intro' && phase !== 'done' && <MarsHud />}
        <VerdictBanner verdict={verdict} />

        {phase === 'triage' && protocol && (
          <ActionCard label="Assess" text={caption}>
            <BigButton onClick={() => onTriage(true)}>
              <CheckCircle size={24} /> Yes
            </BigButton>
            <BigButton onClick={() => onTriage(false)}>
              <XCircle size={24} /> No
            </BigButton>
          </ActionCard>
        )}

        {phase === 'running' && (
          <ActionCard label={stepLabel} text={caption}>
            <BigButton onClick={onCheck} disabled={busy} className="px-10 text-2xl">
              <Camera01 size={26} /> {busy ? 'Checking…' : 'Check'}
            </BigButton>
          </ActionCard>
        )}

        {(phase === 'help' || phase === 'stopped') && <ActionCard label="Stop" text={caption} />}

        {phase === 'done' && (
          <Handoff summary={summary} packets={earth.packets} arrivesAt={earth.arrivesAt} checks={checks} />
        )}

        {phase === 'intro' && <Intro onBegin={onBegin} />}

        {camera.error && (
          <div className="absolute inset-x-6 top-6 rounded-(--radius) border border-fix bg-black/85 px-6 py-4 text-xl text-fix">
            Camera problem: {camera.error}. Allow the camera and reload.
          </div>
        )}
      </main>
    </div>
  )
}
