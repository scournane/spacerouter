// The fallback speech-to-text model (see stt.ts): Moonshine base, an open model built for short,
// live speech. It runs on the GPU through WebGPU when there is one, so a sentence takes a fraction
// of a second. Downloaded once from Hugging Face (about 150 MB) and cached by the browser, so it
// keeps working offline. Only loaded when Chrome's own recognition can't be used.
import { pipeline } from '@huggingface/transformers'

const MODEL = 'onnx-community/moonshine-base-ONNX'
const post = (msg: unknown) => (self as unknown as Worker).postMessage(msg)

type Gpu = { requestAdapter(): Promise<unknown> }
type Asr = (audio: Float32Array) => Promise<{ text: string } | { text: string }[]>

async function load() {
  const gpu = (navigator as Navigator & { gpu?: Gpu }).gpu
  const adapter = gpu ? await gpu.requestAdapter().catch(() => null) : null
  // The full-precision encoder keeps accuracy; the decoder is quantized to stay small.
  const asr = (await pipeline('automatic-speech-recognition', MODEL, {
    device: adapter ? 'webgpu' : 'wasm',
    dtype: { encoder_model: 'fp32', decoder_model_merged: adapter ? 'q4' : 'q8' },
  })) as unknown as Asr
  await asr(new Float32Array(16_000)) // warm up, so the first real sentence isn't slow
  return { asr, device: adapter ? 'webgpu' : 'wasm' }
}

const ready = load()
ready.then(
  ({ device }) => post({ type: 'ready', device }),
  err => post({ type: 'failed', error: String(err) }),
)

let queue: Promise<void> = Promise.resolve()

self.onmessage = (e: MessageEvent<{ id: number; audio: Float32Array }>) => {
  const { id, audio } = e.data
  queue = queue.then(async () => {
    try {
      const { asr } = await ready
      const out = await asr(audio)
      const text = (Array.isArray(out) ? out[0]?.text : out.text) ?? ''
      post({ type: 'text', id, text: text.trim() })
    } catch (err) {
      post({ type: 'text', id, error: String(err) })
    }
  })
}
