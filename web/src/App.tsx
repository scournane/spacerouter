import { useEffect, useRef, useState } from 'react'
import { Camera01, RefreshCcw01, Signal01 } from '@untitledui/icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { AskPanel, Caption, EarthPanel, Header, MarsHud, RunRecord, StartScreen, StepPanel, VerdictBanner } from '@/components/Panels'
import { useCamera } from '@/hooks/useCamera'
import { useEarth } from '@/hooks/useEarth'
import { getHealth, getProtocol, postAsk, postCheck, setMars } from '@/lib/api'
import { speak, stopSpeech, unlockSpeech } from '@/lib/speech'
import type { Health, Phase, Protocol, RunCheck, Verdict } from '@/types'

const EARTH_DELAY_MIN = 20
const MAX_STRIKES = 2
const START_CAPTION = 'Press Call Earth to start.'

export default function App() {
  const [protocol, setProtocol] = useState<Protocol | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [index, setIndex] = useState(0)
  const [verdict, setVerdict] = useState<Verdict>({ kind: 'idle' })
  const [caption, setCaption] = useState(START_CAPTION)
  const [busy, setBusy] = useState(false)
  const [lastMs, setLastMs] = useState<number | null>(null)
  const [lastLocal, setLastLocal] = useState(false)
  const [checks, setChecks] = useState<RunCheck[]>([])
  const [summary, setSummary] = useState('')
  const [asking, setAsking] = useState(false)
  const [asked, setAsked] = useState<string | null>(null)

  // Per-run bookkeeping. Reset swaps in a new object, so a check that was in flight
  // when Reset was pressed sees a different run and drops its result.
  const run = useRef({ id: crypto.randomUUID(), strikes: {} as Record<string, number>, fixes: 0, busy: false })

  const camera = useCamera()
  const earth = useEarth()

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
      // Typing an "m" into the coach box must not flip Mars mode.
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, [contenteditable="true"]') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'm' || e.key === 'M') toggleMars()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (camera.error) setCaption(`Camera problem: ${camera.error}. Allow the camera and reload.`)
  }, [camera.error])

  function say(text: string) {
    setCaption(text)
    return speak(text)
  }

  // Type to the coach. The server answers from the protocol only (or says it's out of scope),
  // on the cloud model or, in Mars mode, the laptop model. The answer is captioned and spoken.
  async function onAsk(question: string) {
    unlockSpeech()
    if (!protocol || asking) return
    const myRun = run.current
    const stepId = phase === 'done' ? null : (protocol.steps[index]?.id ?? null)
    setAsking(true)
    setAsked(question)
    const r = await postAsk(stepId, question, myRun.id)
    if (run.current !== myRun) return
    setAsking(false)
    if (r.ms !== null) {
      setLastMs(r.ms)
      setLastLocal(r.mode === 'local')
    }
    if (r.error) {
      setCaption(r.answer)
      return
    }
    say(r.answer)
  }

  function onCallEarth() {
    unlockSpeech()
    if (!protocol || earth.running) return
    earth.start(EARTH_DELAY_MIN)
    const intro = `Message sent to Earth. The reply is ${EARTH_DELAY_MIN} minutes away, so I'll coach you now.`
    if (phase === 'idle') {
      setPhase('running')
      say(`${intro} ${protocol.steps[index].say}`)
    } else {
      say(intro)
    }
  }

  async function onCheck() {
    unlockSpeech()
    if (!protocol || run.current.busy || phase === 'help' || phase === 'done') return
    const myRun = run.current
    const step = protocol.steps[index]
    if (phase === 'idle') setPhase('running')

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
    setLastMs(r.ms)
    setLastLocal(r.mode === 'local')
    const at = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })
    setChecks(list => [...list, { stepTitle: step.title, answer: r.answer, reason: r.reason, image, at }])

    if (r.answer === 'yes') {
      setVerdict({ kind: 'pass', title: 'Pass', reason: r.reason || step.pass })
      await say(step.pass)
      if (run.current !== myRun) return
      if (index === protocol.steps.length - 1) return finish()
      setIndex(index + 1)
      say(protocol.steps[index + 1].say)
      return
    }

    if (r.answer === 'no') {
      myRun.fixes++
      myRun.strikes[step.id] = (myRun.strikes[step.id] ?? 0) + 1
      if (myRun.strikes[step.id] >= MAX_STRIKES) {
        setPhase('help')
        setVerdict({ kind: 'help', title: 'Get help', reason: r.reason })
        say(protocol.get_help)
      } else {
        setVerdict({ kind: 'fix', title: 'Fix', reason: r.reason })
        say(step.fix)
      }
      return
    }

    setVerdict({ kind: 'unsure', title: "Can't tell", reason: r.reason })
    say(protocol.cant_tell)
  }

  function finish() {
    if (!protocol) return
    setPhase('done')
    const at = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const n = protocol.steps.length
    const fixes = run.current.fixes
    setVerdict({ kind: 'done', title: 'Complete' })
    setSummary(`Tourniquet on at ${at}. ${n} of ${n} steps checked, ${fixes} correction${fixes === 1 ? '' : 's'}.`)
    const earthLine = earth.running ? ` Earth's reply is still ${earth.leftInWords()} away.` : ''
    say(`${protocol.done.say}${earthLine}`)
  }

  function onReset() {
    stopSpeech()
    earth.reset()
    run.current = { id: crypto.randomUUID(), strikes: {}, fixes: 0, busy: false }
    setPhase('idle')
    setIndex(0)
    setBusy(false)
    setLastMs(null)
    setChecks([])
    setSummary('')
    setVerdict({ kind: 'idle' })
    setCaption(START_CAPTION)
    setAsking(false)
    setAsked(null)
  }

  const canCheck = !busy && (phase === 'idle' || phase === 'running')

  return (
    <div className="grid h-full grid-rows-[auto_1fr_auto_auto]">
      <Header health={health} reviewStatus={protocol?.review_status ?? ''} onToggleMars={toggleMars} />

      <main className="grid min-h-0 grid-cols-[1fr_420px] gap-[18px] px-6 pt-[18px]">
        <section className="relative min-h-0 overflow-hidden bg-black">
          <video ref={camera.videoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" />
          {phase === 'idle' && verdict.kind === 'idle' && <StartScreen />}
          <VerdictBanner verdict={verdict} />
          {phase === 'done' && <RunRecord checks={checks} summary={summary} />}
          {health?.mode === 'local' && phase !== 'done' && <MarsHud />}
        </section>
        <aside className="flex min-h-0 flex-col gap-[18px] overflow-y-auto overscroll-contain short:gap-3">
          <EarthPanel msLeft={earth.msLeft} lastMs={lastMs} local={lastLocal} />
          {protocol && <StepPanel steps={protocol.steps} index={index} phase={phase} />}
          <AskPanel onAsk={onAsk} asking={asking} asked={asked} />
        </aside>
      </main>

      <div className="pt-[18px]">
        <Caption text={caption} />
      </div>

      <div className="flex gap-[18px] px-6 pt-[18px] pb-6">
        <OutlineButton onClick={onCallEarth} disabled={earth.running}>
          <Signal01 size={24} /> Call Earth
        </OutlineButton>
        <OutlineButton onClick={onCheck} disabled={!canCheck} primary>
          <Camera01 size={24} /> {busy ? 'Checking…' : 'Check my work'}
        </OutlineButton>
        <OutlineButton onClick={onReset}>
          <RefreshCcw01 size={24} /> Reset
        </OutlineButton>
      </div>
    </div>
  )
}

function OutlineButton({
  primary,
  className,
  ...props
}: React.ComponentProps<typeof Button> & { primary?: boolean }) {
  return (
    <Button
      variant="outline"
      className={cn(
        'h-16 gap-3 rounded-(--radius) border-foreground bg-transparent px-7 text-lg font-bold tracking-[0.1em] uppercase duration-150 ease-(--ease-out-strong) hover:bg-foreground/10 active:scale-[0.97] focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground focus-visible:outline-solid disabled:border-faint disabled:opacity-100 disabled:text-faint motion-reduce:transition-none',
        primary && 'flex-1 border-2 text-2xl',
        className,
      )}
      {...props}
    />
  )
}
