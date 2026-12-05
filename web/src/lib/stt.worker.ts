// Transcribes the crew's voice with Whisper (base.en, quantized, about 77 MB) on this laptop,
// off the main thread. It downloads once from Hugging Face and the browser caches it, so
// dictation keeps working in Mars mode.
import { pipeline } from '@huggingface/transformers'

const MODEL = 'Xenova/whisper-base.en'
const post = (msg: unknown) => (self as unknown as Worker).postMessage(msg)

type Asr = (audio: Float32Array) => Promise<{ text: string } | { text: string }[]>

const ready = pipeline('automatic-speech-recognition', MODEL, { dtype: 'q8', device: 'wasm' }) as unknown as Promise<Asr>
ready.then(
  () => post({ type: 'ready' }),
  err => post({ type: 'failed', error: String(err) }),
)

let queue: Promise<void> = Promise.resolve()

self.onmessage = (e: MessageEvent<{ id: number; audio: Float32Array }>) => {
  const { id, audio } = e.data
  queue = queue.then(async () => {
    try {
      const asr = await ready
      const out = await asr(audio)
      const text = (Array.isArray(out) ? out[0]?.text : out.text) ?? ''
      post({ type: 'text', id, text: text.trim() })
    } catch (err) {
      post({ type: 'text', id, error: String(err) })
    }
  })
}
