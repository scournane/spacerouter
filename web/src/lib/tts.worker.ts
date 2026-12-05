// Renders speech with Kokoro-82M (open source, Apache-2.0) off the main thread, so the camera
// never stutters. The model downloads from Hugging Face the first time, and the browser keeps
// it cached after that, so the voice keeps working in Mars mode.
import { KokoroTTS } from 'kokoro-js'

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX'
const VOICE = 'af_heart'

type Gpu = { requestAdapter(): Promise<unknown> }
const post = (msg: unknown) => (self as unknown as Worker).postMessage(msg)

async function load() {
  const gpu = (navigator as Navigator & { gpu?: Gpu }).gpu
  const adapter = gpu ? await gpu.requestAdapter().catch(() => null) : null
  // WebGPU wants fp32 (the quantized model sounds wrong there). Without a GPU, q8 on WASM is
  // a quarter the download and still fast enough for short lines.
  const device = adapter ? 'webgpu' : 'wasm'
  const tts = await KokoroTTS.from_pretrained(MODEL, { dtype: adapter ? 'fp32' : 'q8', device })
  return { tts, device }
}

const ready = load()
ready.then(
  ({ device }) => post({ type: 'ready', device }),
  err => post({ type: 'failed', error: String(err) }),
)

// One line at a time: the model isn't safe to run twice at once.
let queue: Promise<void> = Promise.resolve()

self.onmessage = (e: MessageEvent<{ id: number; text: string }>) => {
  const { id, text } = e.data
  queue = queue.then(async () => {
    try {
      const { tts } = await ready
      const audio = await tts.generate(text, { voice: VOICE })
      post({ type: 'audio', id, blob: audio.toBlob() })
    } catch (err) {
      post({ type: 'audio', id, error: String(err) })
    }
  })
}
