// Dictation for the chat box: record from the mic, then transcribe on this laptop with Whisper
// (see stt.worker.ts). The model loads in the background when the app opens.

let worker: Worker | null = null
let failed = false
let nextId = 0
const waiting = new Map<number, (text: string | null) => void>()

function fail(reason: unknown) {
  failed = true
  console.warn('[dictation] Whisper unavailable.', reason)
  for (const done of waiting.values()) done(null)
  waiting.clear()
}

try {
  worker = new Worker(new URL('./stt.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = e => {
    const m = e.data
    if (m.type === 'ready') console.info('[dictation] Whisper ready')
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

export const dictationSupported = () => !failed && !!worker && !!navigator.mediaDevices?.getUserMedia

// Whisper wants 16 kHz mono. Decoding through a 16 kHz AudioContext resamples for free.
async function toPcm(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext({ sampleRate: 16_000 })
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer())
    return audio.getChannelData(0)
  } finally {
    void ctx.close()
  }
}

function transcribe(pcm: Float32Array): Promise<string | null> {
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
        const text = await transcribe(await toPcm(new Blob(chunks, { type: rec.mimeType })))
        return text && !/^\[.*\]$|^\(.*\)$/.test(text) ? text : null // drop "[BLANK_AUDIO]" and "(silence)"
      } catch {
        return null
      }
    },
  }
}
