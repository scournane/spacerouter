// The fallback speech-to-text path (stt.ts picks it only when Chrome's own recognition can't run):
// record from the mic and transcribe with Moonshine in a worker (stt.worker.ts). The worker
// starts on first use, so nothing downloads unless it's needed.

let worker: Worker | null = null
let failed = false
let nextId = 0
const waiting = new Map<number, (text: string | null) => void>()

function fail(reason: unknown) {
  failed = true
  console.warn('[speech] Moonshine unavailable.', reason)
  for (const done of waiting.values()) done(null)
  waiting.clear()
}

function ensureWorker() {
  if (worker || failed) return
  try {
    worker = new Worker(new URL('./stt.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = e => {
      const m = e.data
      if (m.type === 'ready') console.info(`[speech] Moonshine ready on ${m.device}`)
      else if (m.type === 'failed') fail(m.error)
      else if (m.type === 'text') {
        const done = waiting.get(m.id)
        waiting.delete(m.id)
        done?.(m.error ? null : m.text)
      }
    }
    worker.onerror = e => fail(e.message)
  } catch (err) {
    fail(err)
  }
}


// The model wants 16 kHz mono. Decoding through a 16 kHz AudioContext resamples for free.
async function toPcm(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext({ sampleRate: 16_000 })
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer())
    return audio.getChannelData(0)
  } finally {
    void ctx.close()
  }
}

// What these models tend to "hear" in noise or silence.
const JUNK = /^(thank you\.?|thanks for watching\.?|you\.?|bye\.?|\.+|okay\.?|uh+\.?|um+\.?)$/i
const clean = (text: string | null) => {
  const t = (text ?? '').trim()
  if (!t || /^\[.*\]$|^\(.*\)$/.test(t) || JUNK.test(t)) return null
  if (/\b(\w+)(?:[\s,.]+\1\b){3,}/i.test(t)) return null // the same word 4+ times: a model loop, not speech
  return t
}

function transcribe(pcm: Float32Array): Promise<string | null> {
  ensureWorker()
  // Quiet speakers and far mics come through faint; bring the peak up so the model hears them.
  let peak = 0
  for (const v of pcm) peak = Math.max(peak, Math.abs(v))
  if (peak > 0.003 && peak < 0.6) {
    const gain = 0.8 / peak
    for (let i = 0; i < pcm.length; i++) pcm[i] *= gain
  }
  return new Promise(resolve => {
    if (!worker || failed) return resolve(null)
    const id = ++nextId
    waiting.set(id, resolve)
    worker.postMessage({ id, audio: pcm }, [pcm.buffer])
  })
}

export type Recording = { stop: () => Promise<string | null>; cancel: () => void }

// Starts recording. stop() ends it and resolves with the transcript (null if nothing came out).
export async function startRecording(): Promise<Recording> {
  ensureWorker() // start loading while they talk
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
  const rec = new MediaRecorder(stream)
  const chunks: Blob[] = []
  rec.ondataavailable = e => e.data.size && chunks.push(e.data)
  const stopped = new Promise<void>(r => (rec.onstop = () => r()))
  rec.start()
  const end = () => {
    if (rec.state !== 'inactive') rec.stop()
    for (const t of stream.getTracks()) t.stop()
  }
  return {
    cancel: end,
    async stop() {
      end()
      await stopped
      if (!chunks.length) return null
      try {
        return clean(await transcribe(await toPcm(new Blob(chunks, { type: rec.mimeType }))))
      } catch {
        return null
      }
    },
  }
}

// ---- Voice mode: hands-free, like ChatGPT or Claude voice ----
// Listens all the time, notices when you start and stop talking from the loudness (the noise
// floor adapts to the room), transcribes each turn and hands it to onText. It ignores the mic
// whenever busy() says so: while the coach is speaking or an answer is on its way.

export type VoiceState = 'listening' | 'hearing' | 'transcribing'
export type VoiceMode = 'off' | 'starting' | VoiceState

const RATE = 16_000
const FRAME = 1024 // 64 ms at 16 kHz
const START_FRAMES = 3 // about 0.2 s of speech to start a turn
const END_FRAMES = 11 // about 0.7 s of quiet ends it
const MAX_FRAMES = 235 // 15 s cap per turn
const MIN_SECONDS = 0.5

export async function startVoiceMode(
  onText: (text: string) => void,
  onState: (s: VoiceState) => void,
  busy: () => boolean,
): Promise<() => void> {
  ensureWorker()
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  })
  const ctx = new AudioContext({ sampleRate: RATE })
  const src = ctx.createMediaStreamSource(stream)
  const proc = ctx.createScriptProcessor(FRAME, 1, 1)
  src.connect(proc)
  proc.connect(ctx.destination) // a processor only runs when connected; its output is silence

  let floor = 0.01
  let preroll: Float32Array[] = []
  let turn: Float32Array[] = []
  let loudRun = 0
  let quietRun = 0
  let active = false
  let transcribing = false
  let stopped = false
  const set = (s: VoiceState) => !stopped && onState(s)

  function reset() {
    active = false
    turn = []
    preroll = []
    loudRun = 0
    quietRun = 0
  }

  async function finish() {
    const frames = turn
    reset()
    if (frames.length * FRAME < MIN_SECONDS * RATE) return set('listening')
    const pcm = new Float32Array(frames.length * FRAME)
    frames.forEach((f, i) => pcm.set(f, i * FRAME))
    transcribing = true
    set('transcribing')
    const text = clean(await transcribe(pcm).catch(() => null))
    transcribing = false
    set('listening')
    if (!stopped && text && text.length > 1) onText(text.slice(0, 300))
  }

  proc.onaudioprocess = e => {
    e.outputBuffer.getChannelData(0).fill(0)
    if (stopped || transcribing) return
    if (busy()) {
      if (active || preroll.length) reset()
      set('listening')
      return
    }
    const x = new Float32Array(e.inputBuffer.getChannelData(0))
    let sum = 0
    for (const v of x) sum += v * v
    const rms = Math.sqrt(sum / x.length)
    const loud = rms > Math.max(0.012, floor * 3)

    if (!active) {
      preroll.push(x)
      if (preroll.length > 5) preroll.shift()
      if (loud) {
        if (++loudRun >= START_FRAMES) {
          active = true
          turn = [...preroll]
          quietRun = 0
          set('hearing')
        }
      } else {
        loudRun = 0
        floor = floor * 0.95 + rms * 0.05
      }
      return
    }
    turn.push(x)
    quietRun = loud ? 0 : quietRun + 1
    if (quietRun >= END_FRAMES || turn.length >= MAX_FRAMES) void finish()
  }

  set('listening')
  return () => {
    stopped = true
    proc.onaudioprocess = null
    src.disconnect()
    proc.disconnect()
    for (const t of stream.getTracks()) t.stop()
    void ctx.close()
  }
}
