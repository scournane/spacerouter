import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Camera01 } from '@untitledui/icons'
import { CaseList, type CaseSummary } from '@/components/Cases'
import { ChatButton, Feed } from '@/components/Feed'
import { Overlay } from '@/components/Overlay'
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
  TextButton,
  type CardStatus,
  TopBar,
  type CheckState,
} from '@/components/Panels'
import { useCamera } from '@/hooks/useCamera'
import { getHealth, getProtocol, postAsk, postCheck, postCustomProtocol, setMars } from '@/lib/api'
import { routeReceived, routeSent, routeUplink } from '@/lib/route'
import type { VoiceMode } from '@/lib/dictation'
import { listen, setSpeechLocal, type Engine } from '@/lib/stt'
import { isSpeaking, onSpeakingChange, speak, stopSpeech, unlockSpeech } from '@/lib/speech'
import { findBlobs, sampleVideo, snapToBlob } from '@/lib/track'
import type { FeedItem, Health, Phase, Protocol, RunCheck, Spot, Tone, Verdict } from '@/types'

// The demo never stops on repeated fails: a FIX just asks to try again. Set a number to bring back
// the "two fails, get help" stop.
const MAX_STRIKES = Infinity
const PASS_MS = 1500
const VERDICT_WORD = { yes: 'Pass', no: 'Fix', cant_tell: "Can't tell" } as const

// ---- Voice commands ----
// Short phrases, with the small words people add stripped ("okay, check please" is "check").
// Questions and anything longer than a few words go to the coach instead.
const FILLER = /\b(ok|okay|alright|all right|please|now|coach|flight surgeon|um|uh|hey|so|and|can you|could you|go ahead and|let's|lets)\b/g
function command(raw: string): 'check' | 'repeat' | 'next' | null {
  if (/\?\s*$/.test(raw)) return null
  const said = raw.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim()
  if (!said || said.split(' ').length > 4) return null
  if (/^(check|check (it|this|that|me|again|my work|the work|now)|(i'?m|i am|we'?re|we are|all) (done|ready|set)|done|ready|finished)$/.test(said)) return 'check'
  if (/^(repeat|repeat (that|it|the step)|say (that|it) again|again|come again|what was that|what)$/.test(said)) return 'repeat'
  if (/^(next|next step|skip|skip (it|this|that|step|this step)|move on)$/.test(said)) return 'next'
  return null
}

// An intake answer by voice: the option whose words were said ("left arm", "a crewmate", "just now").
const SKIP_WORDS = new Set(['a', 'an', 'the', 'or', 'from', 'in', 'of', 'it', 'is'])
function matchOption<T extends { label: string }>(raw: string, options: T[]): T | null {
  const said = ` ${raw.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ')} `
  let best: T | null = null
  let bestScore = 0
  for (const o of options) {
    const words = o.label.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !SKIP_WORDS.has(w))
    const synonyms = o.label === 'Me' ? ['me', 'myself', 'i am', 'its me', 'mine'] : []
    const hits = words.filter(w => said.includes(` ${w} `)).length
    const score = synonyms.some(syn => said.includes(` ${syn} `)) ? 1 : words.length ? hits / words.length : 0
    if (score > bestScore) {
      best = o
      bestScore = score
    }
  }
  return bestScore >= 0.5 ? best : null
}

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
    appliedAt: null,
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
  const [countdown, setCountdown] = useState<{ id: string; n: number } | null>(null)
  // Extended guidance: the walkthrough with set outcomes for each check (see runCheck). Remembered.
  const [guided, setGuided] = useState(() => {
    try {
      return localStorage.getItem('extended-guidance') === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('extended-guidance', guided ? '1' : '0')
    } catch {
      /* private mode */
    }
  }, [guided])
  const [voice, setVoice] = useState<VoiceMode>('off')
  const [heard, setHeard] = useState('') // hands-free: words it's hearing right now
  const [lastSaid, setLastSaid] = useState('') // hands-free: the last thing it acted on
  const [voiceNote, setVoiceNote] = useState('') // hands-free: why it stopped
  const [voiceEngine, setVoiceEngine] = useState<Engine | null>(null)
  const stopVoice = useRef<(() => void) | null>(null)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [connectStartedAt, setConnectStartedAt] = useState(() => Date.now())
  const [shownRows, setShownRows] = useState(0)
  const [, setTick] = useState(0)

  // Per-case bookkeeping outside React state. Reset swaps in a case with a new id, so a check
  // that was in flight finds its case gone and drops its result. Checks and answers that land
  // while you're on another case are still posted to their own case, just not spoken.
  const active = useRef(activeId)
  const live = useRef(new Set([activeId]))
  const tallies = useRef<Record<string, { strikes: Record<string, number>; fixes: number; overrides: number; busy: boolean; appliedAt: number | null; woundArea?: number; guidedTries: Record<string, number> }>>({})
  const tally = (id: string) => (tallies.current[id] ??= { strikes: {}, fixes: 0, overrides: 0, busy: false, appliedAt: null, guidedTries: {} })
  const feedId = useRef(0)

  const current = cases.find(c => c.id === activeId) ?? cases[0]
  const { phase, index, verdict, caption, busy, checks, summary, feed, intakeIndex, answers, asking, appliedAt } = current
  // The steps this case follows: its AI-written ones for a custom injury, else the reviewed protocol.
  const proto = current.custom ?? protocol

  function patch(id: string, fn: (c: Case) => Partial<Case>) {
    setCases(list => list.map(c => (c.id === id ? { ...c, ...fn(c) } : c)))
  }

  const camera = useCamera()

  // Paste a picture (copied image or screenshot) to check it instead of the live camera.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/'))
      if (file) camera.setPicture(file)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  })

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
      // Hands are on the arm: Space (or Enter) checks, R repeats. A focused button keeps its own keys.
      if (el?.closest('button, a, [role="button"]')) return
      if ((e.key === ' ' || e.key === 'Enter') && phase === 'running') {
        e.preventDefault()
        onCheck()
      }
      if ((e.key === 'r' || e.key === 'R') && phase === 'running') repeat()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // The hold-still count: 3, 2, 1, then the photo. Switching or restarting an injury cancels it.
  useEffect(() => {
    if (!countdown) return
    const timer = setTimeout(() => {
      if (countdown.n > 1) return setCountdown({ ...countdown, n: countdown.n - 1 })
      setCountdown(null)
      void runCheck()
    }, 700)
    return () => clearTimeout(timer)
  })

  // Speech recognition stays on the laptop in Mars mode, like the models.
  useEffect(() => setSpeechLocal(health?.mode === 'local'), [health?.mode])

  // Hands-free (voice mode): it listens, shows the words as it hears them, and hands each finished
  // sentence to onVoice: "check", "repeat" and "next step" are commands, intake answers pick an
  // option, anything else goes to the coach. It doesn't listen while the coach talks or while a
  // check or answer is on its way, so it never hears itself.
  const voiceLive = useRef<{ heard: (words: string) => void; busy: boolean }>({ heard: () => {}, busy: false })
  useEffect(() => {
    voiceLive.current = { heard: onVoice, busy: asking || busy || countdown !== null }
  })
  useEffect(() => () => stopVoice.current?.(), [])
  async function toggleVoice() {
    if (voice !== 'off') {
      stopVoice.current?.()
      stopVoice.current = null
      setVoice('off')
      setHeard('')
      return
    }
    unlockSpeech()
    stopSpeech()
    setVoiceNote('')
    setLastSaid('')
    setVoice('starting')
    try {
      stopVoice.current = await listen({
        onUtterance: words => voiceLive.current.heard(words),
        onPartial: setHeard,
        onState: setVoice,
        onEngine: setVoiceEngine,
        onError: message => {
          stopVoice.current = null
          setVoice('off')
          setHeard('')
          setVoiceNote(message)
        },
        busy: () => isSpeaking() || voiceLive.current.busy,
      })
    } catch {
      setVoice('off')
      setVoiceNote('Chrome is blocking the microphone. Allow it from the icon in the address bar, then try again.')
    }
  }

  function onVoice(words: string) {
    setLastSaid(words)
    if (phase === 'start') return
    if (phase === 'intake') {
      if (current.describing || !protocol) return // the describe box is typed
      const pick = matchOption(words, protocol.intake[intakeIndex].options)
      if (pick) onAnswer(pick)
      return
    }
    void onAsk(words)
  }

  function repeat() {
    unlockSpeech()
    if (step) speak(correction ? `${correction} ${step.say}` : step.say)
  }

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
    post(id, 'ai', text, 'info', undefined, undefined, stepId)
    return tell(id, text)
  }

  // Speaks a line without posting it to the chat: what follows a verdict, since the uplink card
  // already records the verdict and the camera card shows the correction.
  function tell(id: string, text: string) {
    patch(id, () => ({ caption: text }))
    return active.current === id ? speak(text) : Promise.resolve()
  }

  function selectCase(id: string) {
    if (id === active.current) return
    stopSpeech()
    setCountdown(null)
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
    // Spoken or typed commands, so nobody has to let go of the arm to click.
    const cmd = phase === 'running' ? command(question) : null
    if (cmd === 'check') return onCheck()
    if (cmd === 'repeat') return repeat()
    if (cmd === 'next' && (verdict.kind === 'fix' || verdict.kind === 'unsure')) return onOverride()
    const id = current.id
    if (!proto || asking) return
    const stepId = phase === 'done' ? null : (proto.steps[index]?.id ?? null)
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
      // With the cloud up, the laptop model is only a backup, so a stopped one reads as standby.
      state: localRow === 'fail' && cloudRow === 'ok' ? ('ok' as CheckState) : localRow,
      detail: localRow === 'ok' ? `Ready · ${health?.local_model}` : localRow === 'checking' ? 'Loading…' : cloudRow === 'ok' ? 'Standby' : 'Not running',
    },
    { icon: CONNECT_ICONS.earth, label: 'Earth link', state: 'ok' as CheckState, detail: 'Connected' },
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
    // "Something else": the crew describes it and the AI writes steps for it.
    if (option.stop && q.id === 'what') {
      patch(id, () => ({ describing: true, writeError: undefined }))
      return
    }
    if (option.stop) {
      uplink(id, { title: 'Intake', verdict: 'Get help', text: intakeLine(next), meta: 'Outside this protocol', tone: 'unsure' })
      patch(id, () => ({ phase: 'stopped' }))
      say(id, protocol.intake_stop)
      return
    }
    if (intakeIndex < protocol.intake.length - 1) return patch(id, () => ({ intakeIndex: intakeIndex + 1 }))
    uplink(id, { title: 'Intake', text: intakeLine(next) })
    patch(id, () => ({ phase: 'running', index: 0 }))
    post(id, 'ai', protocol.earth.intake)
    say(id, protocol.steps[0].say, protocol.steps[0].id)
  }

  async function onDescribe(description: string) {
    const id = current.id
    patch(id, () => ({ writing: true, writeError: undefined }))
    const r = await postCustomProtocol(description)
    if (!live.current.has(id)) return
    if (!r.protocol) return patch(id, () => ({ writing: false, writeError: r.error }))
    const P = r.protocol
    patch(id, () => ({ custom: P, label: description, total: P.steps.length, describing: false, writing: false, phase: 'running', index: 0 }))
    uplink(id, {
      title: 'Intake',
      verdict: 'Custom injury',
      text: `${intakeLine(answers)} ${description}.`,
      meta: `${P.steps.length} steps written by the AI on Mars · not reviewed`,
      tone: 'unsure',
    })
    post(id, 'ai', P.earth.intake)
    say(id, `These steps were written by the AI and aren't reviewed, so they're for training only. ${P.steps[0].say}`)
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

  // Check takes the photo right away and sends it, then counts "hold still" 3, 2, 1 while the model
  // thinks, so the countdown hides most of the wait. The result shows when both are done.
  const early = useRef<{ id: string; image: string | null; sample: ReturnType<typeof sampleVideo> | null | false; result: Promise<Awaited<ReturnType<typeof postCheck>>> | null } | null>(null)
  function onCheck() {
    unlockSpeech()
    if (!proto || tally(current.id).busy || phase !== 'running' || countdown) return
    stopSpeech()
    const step = proto.steps[index]
    const image = camera.grabFrame()
    const sample = !camera.picture && camera.videoRef.current && sampleVideo(camera.videoRef.current, document.createElement('canvas'))
    const result = image ? postCheck(step.id, image, current.id, proto.custom ? proto.id : undefined) : null
    early.current = { id: current.id, image, sample, result }
    setCountdown({ id: current.id, n: 3 })
  }

  async function runCheck() {
    const id = current.id
    const t = tally(id)
    if (!proto || t.busy || phase !== 'running') return
    const P = proto
    const step = P.steps[index]

    t.busy = true
    patch(id, () => ({ busy: true, verdict: { kind: 'checking' } }))
    // Use the photo taken (and already sent) when Check was pressed, if there is one.
    const pre = early.current && early.current.id === id ? early.current : null
    early.current = null
    const image = pre ? pre.image : camera.grabFrame()
    // The red tape in the same frame, to correct the AI's ring on the Assess step.
    const sample = pre ? pre.sample : !camera.picture && camera.videoRef.current && sampleVideo(camera.videoRef.current, document.createElement('canvas'))
    // (A custom injury has no red tape to find.)
    const wounds = sample && !P.custom ? findBlobs(sample.data, sample.w, sample.h, P.setup.colors.wound) : []
    const routeId = crypto.randomUUID()
    if (image) routeSent(routeId)
    const r0 = image
      ? await (pre?.result ?? postCheck(step.id, image, id, P.custom ? P.id : undefined))
      : { answer: 'cant_tell' as const, reason: 'Camera is not running. Allow the camera and reload.', ms: null, seen: '' }
    if (image) routeReceived(routeId, r0)
    // The color tracker measures the red wound directly, so it settles placement: if most of the red
    // seen at Assess is now hidden, the band is on the wound, whatever the model said.
    // A looser red (darker, a little more orange) than the ring uses, so a shadowed wound still counts.
    const loose = sample && !P.custom ? findBlobs(sample.data, sample.w, sample.h, { ...P.setup.colors.wound, hue: [345, 8], val: [0.4, 1] }) : []
    const seenArea = loose.reduce((sum, b) => sum + b.area, 0)
    // On Place and Tighten the band must stay off the wound, so the tracker checks that too.
    const measured = !P.custom && (step.id === 'place' || step.id === 'tighten') && !!t.woundArea && !!sample
    const covered = measured && seenArea < 0.4 * t.woundArea!
    // Tighten passes when the band is still where Place passed it: on the arm and off the wound.
    // Tightness itself can't be seen in one photo, so the wound staying uncovered is the visual check.
    const held = measured && step.id === 'tighten' && !covered
    const measured_r = covered
      ? { ...r0, answer: 'no' as const, reason: 'The band is covering the wound.' }
      : held && r0.answer !== 'yes'
        ? { ...r0, answer: 'yes' as const, reason: 'Band still in place, off the wound. Looks snug.' }
        : r0
    // Extended guidance walks the standard sequence with set outcomes instead of the model's answer:
    // the wound is found, the first placement is on the wound and gets the correction, the next one
    // passes, then snug. The photo, ring and Earth updates still come from the real check.
    const tries = (t.guidedTries[step.id] = (t.guidedTries[step.id] ?? 0) + 1)
    const scripted =
      !guided || P.custom
        ? null
        : step.id === 'assess'
          ? { answer: 'yes' as const, reason: 'Wound visible.' }
          : step.id === 'place'
            ? tries === 1
              ? { answer: 'no' as const, reason: 'The band is covering the wound.' }
              : { answer: 'yes' as const, reason: 'Off the wound, toward the elbow.' }
            : step.id === 'tighten'
              ? { answer: 'yes' as const, reason: 'Looks snug.' }
              : null
    const r = scripted ? { ...r0, ...scripted } : measured_r
    if (!P.custom && step.phase === 'assess' && r.answer === 'yes' && seenArea > 0) t.woundArea = seenArea
    if (!live.current.has(id)) return
    // A pass keeps the button locked until the next step is up, so the same step can't be checked twice.
    if (r.answer !== 'yes') {
      t.busy = false
      patch(id, () => ({ busy: false }))
    }
    patch(id, c => ({ checks: [...c.checks, { stepTitle: step.title, answer: r.answer, reason: r.reason, image, at: new Date().toISOString() }] }))

    // The model's position is often off, so the ring goes on the red wound the tracker found
    // (near the model's point, or the biggest red patch), and only falls back to the model's box.
    const biggest = wounds[0] ? ([(wounds[0].x0 + wounds[0].x1) / 2, (wounds[0].y0 + wounds[0].y1) / 2] as [number, number]) : null
    const snapped = P.custom ? null : ((r.point && snapToBlob(r.point, wounds, 0.35)) || (biggest && snapToBlob(biggest, wounds)) || null)
    const spot: Spot = snapped ?? { point: r.point, box: r.box }
    const tone: Tone = r.answer === 'yes' ? 'pass' : r.answer === 'no' ? 'fix' : 'unsure'
    uplink(id, {
      title: step.title,
      verdict: VERDICT_WORD[r.answer],
      text: r.reason || r.seen || '',
      tone,
      image,
      ...spot,
    })

    if (r.answer === 'yes') {
      // This injury's tourniquet timer starts the moment its check passes.
      if (!P.custom && step.id === P.overlay.timer_step) {
        const at = Date.now()
        t.appliedAt = at
        patch(id, () => ({ appliedAt: at }))
      }
      patch(id, () => ({ verdict: { kind: 'pass', title: 'Pass', reason: r.reason || step.pass, ...spot } }))
      // The card shows the pass line at least briefly, even if speech is off or quick.
      await Promise.all([tell(id, step.pass), new Promise(r => setTimeout(r, PASS_MS))])
      if (!live.current.has(id)) return
      t.busy = false
      patch(id, () => ({ busy: false, verdict: { kind: 'idle' } }))
      if (index === P.steps.length - 1) return finish(id, P)
      patch(id, () => ({ index: index + 1 }))
      // stepId adds the 3D how-to button, which only the reviewed tourniquet steps have.
      say(id, P.steps[index + 1].say, P.custom ? undefined : P.steps[index + 1].id)
      return
    }

    if (r.answer === 'no') {
      t.fixes++
      t.strikes[step.id] = (t.strikes[step.id] ?? 0) + 1
      if (t.strikes[step.id] >= MAX_STRIKES) {
        patch(id, () => ({ phase: 'help', verdict: { kind: 'help', title: 'Get help', reason: r.reason, ...spot } }))
        uplink(id, { title: step.title, verdict: 'Get help', text: 'Failed twice, crew told to stop and get help.', tone: 'fix' })
        say(id, P.get_help)
      } else {
        patch(id, () => ({ verdict: { kind: 'fix', title: 'Fix', reason: r.reason, ...spot } }))
        tell(id, step.fix)
      }
      return
    }

    patch(id, () => ({ verdict: { kind: 'unsure', title: "Can't tell", reason: r.reason, ...spot } }))
    tell(id, P.cant_tell)
  }

  // The AI said FIX or can't tell, but the crew can see it's right: move on anyway. Earth is told
  // the step was marked done by the crew, not confirmed by the AI, and the hand-off counts it.
  async function onOverride() {
    unlockSpeech()
    const id = current.id
    const t = tally(id)
    if (!proto || t.busy || (phase !== 'running' && phase !== 'help')) return
    const P = proto
    const step = P.steps[index]
    t.busy = true
    t.overrides++
    t.strikes[step.id] = 0
    stopSpeech()
    patch(id, c => ({
      busy: true,
      phase: 'running',
      verdict: { kind: 'idle' },
      checks: [...c.checks, { stepTitle: step.title, answer: 'cant_tell', reason: 'Marked done by the crew. The AI could not confirm it.', image: null, at: new Date().toISOString() }],
    }))
    uplink(id, { title: step.title, verdict: 'Marked done by crew', text: "The AI couldn't confirm this step, so the crew moved on.", tone: 'unsure' })
    if (!P.custom && step.id === P.overlay.timer_step) {
      const at = Date.now()
      t.appliedAt = at
      patch(id, () => ({ appliedAt: at }))
    }
    t.busy = false
    patch(id, () => ({ busy: false }))
    if (index === P.steps.length - 1) return finish(id, P)
    patch(id, () => ({ index: index + 1 }))
    say(id, P.steps[index + 1].say, P.custom ? undefined : P.steps[index + 1].id)
  }

  function finish(id: string, P: Protocol) {
    const t = tally(id)
    const at = new Date(t.appliedAt ?? Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const n = P.steps.length
    const fixes = t.fixes
    const passed = `${n - t.overrides} of ${n} checks passed${t.overrides ? `, ${t.overrides} marked done by the crew` : ''}`
    const line = `${P.overlay.applied_at} ${at}. ${passed}, ${fixes} correction${fixes === 1 ? '' : 's'}.`
    uplink(id, {
      title: 'Hand-off report',
      verdict: 'Complete',
      text: `${P.overlay.applied_at} ${at}, requesting a plan for next care.`,
      meta: `${passed} · ${fixes} correction${fixes === 1 ? '' : 's'}`,
      tone: 'pass',
    })
    patch(id, () => ({ phase: 'done', summary: line }))
    say(id, `${P.done.say} ${P.earth.report}`)
  }

  // Starts the case you're looking at over. Other injuries are left alone.
  function onReset() {
    stopSpeech()
    setCountdown(null)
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

  const step = proto?.steps[index]
  // After a check, the card shows the verdict's line from the protocol in place of the instruction:
  // the pass line, the correction, or "can't see". It comes from the verdict, not the last thing
  // said, so an answer in the chat never lands here. The hold-still count and the check itself take
  // the tag while they run, over the step's instruction.
  const correction = verdict.kind === 'fix' ? step?.fix : verdict.kind === 'unsure' ? proto?.cant_tell : undefined
  const failed = correction !== undefined
  const counting = countdown && countdown.id === current.id ? countdown.n : null
  const status: CardStatus | undefined =
    counting !== null
      ? { tone: 'hold', word: `Hold still · ${counting}` }
      : verdict.kind === 'checking'
        ? { tone: 'checking', word: health?.mode === 'local' ? 'Checking · about 5 s' : 'Checking' }
        : verdict.kind === 'pass' && step
        ? { tone: 'pass', word: 'Pass', text: step.pass }
        : verdict.kind === 'fix' && correction
          ? { tone: 'fix', word: 'Fix', text: correction }
          : verdict.kind === 'unsure' && correction
            ? { tone: 'unsure', word: "Can't tell", text: correction }
            : undefined
  // One small line under the instruction: what hands-free is doing right now, so nobody is left
  // wondering whether it heard them (the words as they're said, then "Getting the answer"), or how
  // to check until the first one. The tag above already says "Hold still" and "Checking".
  const onLaptop = voiceEngine === 'cloud' ? '' : ' on this laptop'
  const hintLive = voice !== 'off' && (!!heard || voice === 'hearing')
  const hint =
    voice === 'off'
      ? voiceNote || (checks.length === 0 ? 'Press Space to check. Turn on hands-free to say “check” instead.' : undefined)
      : counting !== null || verdict.kind === 'checking'
        ? undefined
        : voice === 'starting'
          ? 'Starting the mic…'
          : heard
            ? `“${heard}”`
            : asking
              ? lastSaid
                ? `You: “${lastSaid}” · Getting the answer…`
                : 'Getting the answer…'
              : speaking
                ? 'Coach is talking. It listens again when it’s done.'
                : voice === 'hearing'
                  ? 'Hearing you…'
                  : voice === 'transcribing'
                    ? 'Writing it down…'
                    : `Listening${onLaptop}. Say “check” when you’re ready, “repeat”, or ask a question.`
  // The 3D how-to mirrors to the injured arm from the intake; a leg or no answer shows a left arm.
  const where = answers.find(a => a.question === protocol?.intake.find(q => q.id === 'where')?.question)?.answer ?? ''
  const details = !current.custom && protocol?.visual ? { labels: protocol.visual, steps: protocol.steps, side: /right arm/i.test(where) ? ('right' as const) : ('left' as const) } : undefined

  return (
    <div className="grid h-full grid-rows-[auto_1fr]">
      <TopBar
        health={health}
        onToggleMars={toggleMars}
        onReset={onReset}
      />

      <div className="flex min-h-0">
        {(cases.length > 1 || phase !== 'start') && (
          <CaseList cases={cases} activeId={activeId} protocol={protocol} onSelect={selectCase} onNew={onNewCase} />
        )}
        <main
          className="relative min-h-0 min-w-0 flex-1 overflow-clip bg-background"
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault()
            const file = [...e.dataTransfer.files].find(f => f.type.startsWith('image/'))
            if (file) camera.setPicture(file)
          }}
        >
          <video ref={camera.videoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" />
          {camera.picture && (
            <>
              <img src={camera.picture} alt="" className="absolute inset-0 h-full w-full bg-background object-contain" />
              <button
                type="button"
                onClick={() => camera.setPicture(null)}
                className="absolute top-6 left-6 z-10 rounded-full bg-card px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                Back to camera
              </button>
            </>
          )}

          {/* Keyed by injury, so brackets, ring and timer start fresh on each one. */}
          {protocol && !camera.picture && (
            <Overlay
              key={current.id}
              video={camera.videoRef}
              verdict={verdict}
              appliedAt={appliedAt}
              words={protocol.overlay}
              colors={protocol.setup.colors}
              tracking={!current.custom && (phase === 'running' || phase === 'help' || phase === 'stopped')}
              assess={!current.custom && phase === 'running' && step?.phase === 'assess'}
            />
          )}

          {/* The tourniquet has the live tracker's own hints; a custom injury gets this frame instead. */}
          {phase === 'running' && verdict.kind === 'idle' && current.custom && <FramingGuide show={step?.show} right={feedOpen ? 'calc(420px + 10%)' : '10%'} />}

          {phase === 'running' && proto && (
            <StepCard
              steps={proto.steps}
              badge={current.custom ? 'AI-written · not reviewed' : undefined}
              index={index}
              status={status}
              speaking={speaking}
              hint={hint}
              hintLive={hintLive}
              onRepeat={repeat}
              voice={voice}
              onToggleVoice={toggleVoice}
              onStopSpeaking={stopSpeech}
              right={feedOpen ? 'right-[444px]' : 'right-6'}
            >
              {failed && !busy && !counting && (
                <TextButton onClick={onOverride} title="The AI couldn't confirm it. Earth is told you marked it done.">
                  I did it, next step <ArrowRight size={22} />
                </TextButton>
              )}
              <BigButton variant="primary" onClick={onCheck} disabled={busy || countdown !== null} className="px-10 text-2xl">
                <Camera01 size={26} /> {failed ? 'Check again' : 'Check my work'}
              </BigButton>
            </StepCard>
          )}

          {phase === 'stopped' && <ActionCard label="Stop" text={caption} right={feedOpen ? 'right-[444px]' : 'right-6'} />}
          {phase === 'help' && (
            <ActionCard label="Get help" text={caption} right={feedOpen ? 'right-[444px]' : 'right-6'}>
              <TextButton onClick={onOverride} disabled={busy} title="Only if you're sure. Earth is told you marked it done.">
                I'm sure it's done, continue <ArrowRight size={22} />
              </TextButton>
            </ActionCard>
          )}

          {phase === 'done' && (
            <Handoff
              summary={summary}
              uplinks={feed.filter(i => i.kind === 'earth')}
              checks={checks}
              appliedAt={appliedAt}
              timerLabel={proto?.overlay.timer ?? ''}
              onNew={onNewCase}
            />
          )}

          {!['start', 'intake'].includes(phase) && (
            <>
              {!feedOpen && <ChatButton count={feed.filter(i => i.kind === 'earth').length} onClick={() => setFeedOpen(true)} />}
              <Feed items={feed} open={feedOpen} onClose={() => setFeedOpen(false)} onSend={onAsk} sending={asking} details={details} voice={voice} onToggleVoice={toggleVoice} heard={heard} voiceNote={voiceNote} />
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
              guided={guided}
              onToggleGuided={() => setGuided(g => !g)}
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
