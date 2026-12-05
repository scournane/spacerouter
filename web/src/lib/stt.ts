// Speech to text for the chat box (dictation) and hands-free mode. Best engine first:
//
//  1. Chrome's own recognition (Web Speech API). Online it uses Google's cloud model, the most
//     accurate. In Mars mode, or with no network, it runs Chrome's on-device model
//     (processLocally), so nothing leaves the laptop. Words stream in while you talk, and the
//     on-device model is told to expect our words (tourniquet, strap, check...).
//  2. Moonshine, an open model running in a worker (dictation.ts), when Chrome's recognition
//     can't run: another browser, or offline without Chrome's on-device language pack.
//
// If the cloud drops mid-session it switches to on-device (or Moonshine) on its own.
import { startRecording, startVoiceMode, type VoiceState } from '@/lib/dictation'

export type Engine = 'cloud' | 'device' | 'model'
const LANG = 'en-US'

// Words this app expects. Chrome's on-device model leans toward them (contextual biasing).
const PHRASES = [
  'check', 'check my work', 'repeat', 'next step', 'tourniquet', 'strap', 'glove', 'red tape', 'wound',
  'gauze', 'bandage', 'shoulder', 'crewmate', 'left arm', 'right arm', 'left leg', 'right leg',
  'heavy bleeding', 'just now', 'flight surgeon', 'Earth', 'Mars',
]

// ---- Minimal Web Speech types (not in every TypeScript DOM lib yet) ----
type Alt = { transcript: string }
type Res = { isFinal: boolean; 0: Alt }
type ResultEvent = Event & { resultIndex: number; results: { length: number; [i: number]: Res } }
type RecError = Event & { error: string }
type Rec = {
  onspeechend?: (() => void) | null
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  processLocally?: boolean
  quality?: string
  phrases?: unknown[]
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: ResultEvent) => void) | null
  onerror: ((e: RecError) => void) | null
  onend: (() => void) | null
  onspeechstart: (() => void) | null
}
type RecClass = {
  new (): Rec
  available?: (o: { langs: string[]; processLocally?: boolean }) => Promise<string>
  install?: (o: { langs: string[]; processLocally?: boolean }) => Promise<boolean>
}
const w = window as unknown as {
  SpeechRecognition?: RecClass
  webkitSpeechRecognition?: RecClass
  SpeechRecognitionPhrase?: new (phrase: string, boost?: number) => unknown
}
const Recognizer = w.SpeechRecognition ?? w.webkitSpeechRecognition

export const speechSupported = () => !!Recognizer || !!navigator.mediaDevices?.getUserMedia

// ---- Picking the engine ----

// Mars mode keeps speech on the laptop too (the app sets this from the model badge).
let preferLocal = false
export function setSpeechLocal(local: boolean) {
  preferLocal = local
}

// After the cloud fails mid-session, skip it for a while (or until the network comes back).
let cloudDownUntil = 0
window.addEventListener('online', () => (cloudDownUntil = 0))

async function deviceReady(): Promise<boolean> {
  if (!Recognizer?.available) return false
  try {
    const s = await Recognizer.available({ langs: [LANG], processLocally: true })
    if (s === 'available') return true
    // Not on this laptop yet: ask Chrome to fetch its language pack (about 60 MB, once).
    if (s === 'downloadable' || s === 'downloading') return !!(await Recognizer.install?.({ langs: [LANG], processLocally: true }))
  } catch {
    // Older Chrome without on-device recognition.
  }
  return false
}

// Booth override: add ?stt=cloud, ?stt=device or ?stt=model to the URL to force an engine.
const forced = new URLSearchParams(location.search).get('stt') as Engine | null

// If Chrome keeps hearing speech (a second or more) but returning no words, it isn't working on
// this machine: switch to Moonshine instead of leaving the crew talking to nothing.
let chromeMisses = 0
const MAX_MISSES = 3
function noteSession(spokeMs: number, gotWords: boolean) {
  if (gotWords) chromeMisses = 0
  else if (spokeMs > 1000) chromeMisses++
  if (chromeMisses === MAX_MISSES) console.warn('[speech] Chrome heard speech but returned no words, switching to Moonshine.')
}

async function pickEngine(avoid?: Engine): Promise<Engine> {
  const engine = await choose(avoid)
  console.info(`[speech] engine: ${engine}`)
  return engine
}

async function choose(avoid?: Engine): Promise<Engine> {
  if (forced === 'cloud' || forced === 'device' || forced === 'model') return Recognizer || forced === 'model' ? forced : 'model'
  if (!Recognizer || chromeMisses >= MAX_MISSES) return 'model'
  const local = preferLocal || !navigator.onLine || Date.now() < cloudDownUntil || avoid === 'cloud'
  if (local && avoid !== 'device' && (await deviceReady())) return 'device'
  if (!local) return 'cloud'
  return 'model'
}

function make(engine: 'cloud' | 'device', continuous: boolean, extras: boolean): Rec {
  const r = new Recognizer!()
  r.lang = LANG
  r.continuous = continuous
  r.interimResults = true
  r.maxAlternatives = 1
  if ('processLocally' in r) r.processLocally = engine === 'device'
  if (extras && engine === 'cloud' && 'quality' in r) r.quality = 'dictation'
  if (extras && engine === 'device' && w.SpeechRecognitionPhrase && 'phrases' in r) {
    r.phrases = PHRASES.map(p => new w.SpeechRecognitionPhrase!(p, 3))
  }
  return r
}

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()
export const joinText = (a: string, b: string) => tidy(`${a} ${b}`)

function problem(error: string) {
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'Chrome is blocking the microphone. Allow it from the icon in the address bar, then try again.'
  if (error === 'audio-capture') return 'No microphone found. Plug one in or check Chrome’s mic settings.'
  if (error === 'network') return 'The connection dropped mid-sentence. Say it again: it will use the on-device model now.'
  return `Speech stopped (${error}). Try again.`
}

// ---- Dictation: tap the mic, talk, tap again. Words appear while you talk (Chrome engines). ----

export type Dictation = { engine: Engine; stop(): void; cancel(): void }
export type DictationEvents = {
  onText: (text: string) => void // everything heard so far, live
  onTranscribing?: () => void // Moonshine only: writing it down after you stop
  onDone: (text: string, error?: string) => void
}

export async function dictate(ev: DictationEvents): Promise<Dictation> {
  const engine = await pickEngine()
  if (engine === 'model') {
    const rec = await startRecording()
    return {
      engine,
      cancel: () => rec.cancel(),
      stop: () => {
        ev.onTranscribing?.()
        void rec.stop().then(t => ev.onDone(t ?? ''))
      },
    }
  }
  return dictateWithChrome(engine, ev, true)
}

function dictateWithChrome(engine: 'cloud' | 'device', ev: DictationEvents, extras: boolean): Dictation {
  const r = make(engine, true, extras)
  let finals = ''
  let interim = ''
  let error: string | undefined
  let retry = false
  let speechAt = 0
  let spokeMs = 0
  r.onspeechstart = () => (speechAt = performance.now())
  const speechEnd = () => {
    if (speechAt) spokeMs += performance.now() - speechAt
    speechAt = 0
  }
  r.onresult = e => {
    finals = ''
    interim = ''
    for (let i = 0; i < e.results.length; i++) {
      const t = e.results[i][0].transcript
      if (e.results[i].isFinal) finals = joinText(finals, t)
      else interim = joinText(interim, t)
    }
    ev.onText(joinText(finals, interim))
  }
  r.onspeechend = speechEnd
  r.onerror = e => {
    if (e.error === 'aborted' || e.error === 'no-speech') return
    if (e.error === 'network' && engine === 'cloud') cloudDownUntil = Date.now() + 120_000
    // Phrase hints or dictation quality not supported here: go again without them.
    if (extras && /phrases|quality|language-not-supported/.test(e.error) && !finals && !interim) retry = true
    else error = problem(e.error)
  }
  r.onend = () => {
    if (retry) {
      const again = dictateWithChrome(engine, ev, false)
      handle.stop = again.stop
      handle.cancel = again.cancel
      return
    }
    speechEnd()
    const text = joinText(finals, interim)
    noteSession(spokeMs, !!text)
    ev.onDone(text, error ?? (!text && spokeMs > 1000 ? "Heard you but couldn't make out the words. Try again a little closer to the mic." : undefined))
  }
  const handle: Dictation = {
    engine,
    stop: () => r.stop(),
    cancel: () => {
      r.onend = null
      r.abort()
    },
  }
  r.start()
  return handle
}

// ---- Hands-free: always listening, one utterance at a time ----

export type ListenEvents = {
  onUtterance: (text: string) => void
  onPartial: (text: string) => void // what it's hearing right now ('' when nothing)
  onState: (s: VoiceState) => void
  onEngine?: (e: Engine) => void
  onError: (message: string) => void // the mic can't be used; listening stopped
  busy: () => boolean // the coach is talking, or a check or answer is on its way
}

export async function listen(ev: ListenEvents): Promise<() => void> {
  let stopped = false
  let current: (() => void) | null = null
  const run = async (avoid?: Engine) => {
    if (stopped) return
    const engine = await pickEngine(avoid)
    ev.onEngine?.(engine)
    current =
      engine === 'model'
        ? await startVoiceMode(ev.onUtterance, ev.onState, ev.busy)
        : listenWithChrome(engine, ev, failed => void run(failed))
  }
  await run()
  return () => {
    stopped = true
    current?.()
  }
}

function listenWithChrome(engine: 'cloud' | 'device', ev: ListenEvents, onFail: (failed: Engine) => void): () => void {
  let stopped = false
  let running = false
  let pausedByUs = false
  let extras = true
  let rec: Rec | null = null
  let startedAt = 0
  let quickEnds = 0
  // Chrome can finish a sentence in pieces when you pause mid-way. Hold finished pieces briefly
  // and send them as one, so "how tight..." "...should it be" is one question, not two.
  let pending = ''
  let flushTimer = 0
  const flush = () => {
    clearTimeout(flushTimer)
    const t = tidy(pending)
    pending = ''
    if (!t || stopped) return
    ev.onPartial('')
    ev.onState('listening')
    ev.onUtterance(t)
  }

  const stop = () => {
    stopped = true
    clearTimeout(flushTimer)
    clearInterval(tick)
    if (rec) {
      rec.onend = null
      rec.abort()
    }
    ev.onPartial('')
  }

  const start = () => {
    if (stopped || running || ev.busy()) return
    const r = make(engine, true, extras)
    rec = r
    let speechAt = 0
    let spokeMs = 0
    let gotWords = false
    r.onspeechstart = () => {
      if (rec !== r) return
      speechAt = performance.now()
      ev.onState('hearing')
    }
    r.onspeechend = () => {
      if (speechAt) spokeMs += performance.now() - speechAt
      speechAt = 0
    }
    r.onresult = e => {
      if (rec !== r) return // an old session
      let partial = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = tidy(e.results[i][0].transcript)
        if (t) gotWords = true
        if (!e.results[i].isFinal) partial = joinText(partial, t)
        else if (t) pending = joinText(pending, t)
      }
      clearTimeout(flushTimer)
      if (partial) {
        ev.onPartial(joinText(pending, partial))
        ev.onState('hearing')
      } else if (pending) {
        ev.onPartial(pending)
        // A short command ("check") goes right away; a sentence waits a moment for its tail.
        flushTimer = window.setTimeout(flush, pending.split(' ').length <= 3 ? 250 : 650)
      }
    }
    r.onerror = e => {
      if (rec !== r) return
      if (e.error === 'aborted' || e.error === 'no-speech') return
      if (e.error === 'network' && engine === 'cloud') {
        cloudDownUntil = Date.now() + 120_000
        stop()
        onFail('cloud')
      } else if (e.error === 'language-not-supported' && engine === 'device') {
        stop()
        onFail('device')
      } else if (/phrases|quality/.test(e.error) && extras) {
        extras = false // onend starts again without them
      } else if (/not-allowed|audio-capture/.test(e.error)) {
        stop()
        ev.onError(problem(e.error))
      }
    }
    r.onend = () => {
      if (rec !== r) return
      running = false
      flush()
      ev.onPartial('')
      if (stopped) return
      if (!pausedByUs) {
        if (speechAt) spokeMs += performance.now() - speechAt
        noteSession(spokeMs, gotWords)
        if (chromeMisses >= MAX_MISSES) {
          stop()
          onFail(engine)
          return
        }
      }
      // Chrome ends a session on its own after a while or after silence; start a new one.
      // If it keeps dying the moment it starts, this engine isn't working: try the next one.
      if (!pausedByUs && Date.now() - startedAt < 1000) quickEnds++
      else quickEnds = 0
      pausedByUs = false
      if (quickEnds >= 4) {
        stop()
        onFail(engine)
        return
      }
      setTimeout(start, 150)
    }
    try {
      r.start()
      running = true
      startedAt = Date.now()
      ev.onState('listening')
    } catch {
      running = false
    }
  }

  // Never listen while the coach talks (or a check or answer is coming), so it can't hear itself.
  const tick = setInterval(() => {
    if (stopped) return
    if (ev.busy()) {
      if (running && rec) {
        pausedByUs = true
        rec.abort()
      }
    } else if (!running) start()
  }, 200)

  start()
  return stop
}
