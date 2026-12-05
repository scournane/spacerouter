// Speech is best effort. Captions carry every line, and nothing waits on speech longer
// than a bounded estimate, so a stuck voice can't hang a run.
//
// The voice is Kokoro-82M, an open neural text-to-speech model running in a worker on this
// laptop (on the GPU when Chrome has WebGPU). It downloads once, then works offline. The
// protocol's fixed lines are rendered ahead of time so they play instantly. Until Kokoro is
// ready, or if a new line takes too long to render, the system voice reads it instead.
import { EARTH_ONE_WAY_MIN } from '@/lib/earth'
import type { Protocol } from '@/types'

const RENDER_WAIT_MS = 1500 // longest a new line waits for Kokoro before the system voice takes it

let voice: SpeechSynthesisVoice | null = null
let unlocked = false

function pickVoice() {
  const voices = speechSynthesis.getVoices()
  voice =
    voices.find(v => /Samantha|Google US English|Daniel/.test(v.name)) ??
    voices.find(v => v.lang?.startsWith('en')) ??
    null
}
speechSynthesis.onvoiceschanged = pickVoice
pickVoice()

// ---- Kokoro ----

let kokoro: 'loading' | 'ready' | 'failed' = 'loading'
let worker: Worker | null = null
let nextId = 0
const waiting = new Map<number, (url: string | null) => void>()
const clips = new Map<string, Promise<string | null>>()

function giveUp(reason: unknown) {
  kokoro = 'failed'
  console.warn('[voice] Kokoro unavailable, using the system voice.', reason)
  for (const done of waiting.values()) done(null)
  waiting.clear()
}

try {
  worker = new Worker(new URL('./tts.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = e => {
    const m = e.data
    if (m.type === 'ready') {
      kokoro = 'ready'
      console.info(`[voice] Kokoro ready on ${m.device}`)
      void prepareProtocol()
    } else if (m.type === 'failed') {
      giveUp(m.error)
    } else if (m.type === 'audio') {
      const done = waiting.get(m.id)
      waiting.delete(m.id)
      done?.(m.blob ? URL.createObjectURL(m.blob) : null)
    }
  }
  worker.onerror = e => giveUp(e.message)
} catch (err) {
  giveUp(err)
}

// The audio for a line, rendered once and reused.
function render(text: string): Promise<string | null> {
  let clip = clips.get(text)
  if (!clip) {
    clip = new Promise(resolve => {
      if (!worker || kokoro === 'failed') return resolve(null)
      const id = ++nextId
      waiting.set(id, resolve)
      worker.postMessage({ id, text })
    })
    clips.set(text, clip)
  }
  return clip
}

function within<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>(r => setTimeout(() => r(null), ms))])
}

// Render every fixed line in the protocol, one at a time, so they play instantly later.
// The two composed lines mirror App.tsx. If they drift, they're just rendered when spoken.
async function prepareProtocol() {
  try {
    const p: Protocol = await fetch('/api/protocol').then(r => r.json())
    const lines = [
      `Earth has the intake. Messages take ${EARTH_ONE_WAY_MIN} minutes, so I'll work with you now. ${p.steps[0]?.say}`,
      ...p.steps.flatMap(s => [s.pass, s.say, s.fix]),
      p.cant_tell,
      p.get_help,
      p.intake_stop,
      `${p.done.say} The full report reaches Earth in ${EARTH_ONE_WAY_MIN} minutes.`,
    ]
    for (const line of lines) if (line) await render(line)
  } catch {
    // Lines render when they're first spoken instead.
  }
}

// ---- Playback ----

let current = 0
let audio: HTMLAudioElement | null = null
let endAudio: (() => void) | null = null

const maxMs = (text: string) => 1500 + text.split(/\s+/).length * 450

// Voice mode stops listening while the coach talks (and for a moment after), so it never
// transcribes the coach's own voice.
let talking = 0
let quietAt = 0
export const isSpeaking = () => talking > 0 || performance.now() < quietAt + 350

// The screen shows when the coach is talking (with Stop), like a voice assistant's light.
const listeners = new Set<(speaking: boolean) => void>()
export function onSpeakingChange(fn: (speaking: boolean) => void) {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
function talk<T>(p: Promise<T>): Promise<T> {
  if (talking++ === 0) for (const fn of listeners) fn(true)
  return p.finally(() => {
    talking--
    quietAt = performance.now()
    if (talking === 0) for (const fn of listeners) fn(false)
  })
}

// Must run inside a click handler, or browsers block speech.
export function unlockSpeech() {
  if (unlocked) return
  unlocked = true
  speechSynthesis.speak(new SpeechSynthesisUtterance(''))
}

export async function speak(text: string): Promise<void> {
  stopSpeech()
  if (!text) return
  const token = ++current
  const url = kokoro === 'ready' || clips.has(text) ? await within(render(text), RENDER_WAIT_MS) : null
  if (token !== current) return // stopped or replaced while rendering
  if (url && (await talk(playClip(url, text)))) return
  if (token !== current) return
  return talk(speakSystem(text))
}

// Resolves true once the clip finishes, or false if the browser refused to play it.
function playClip(url: string, text: string): Promise<boolean> {
  return new Promise(resolve => {
    const a = new Audio(url)
    audio = a
    const finish = (played: boolean) => {
      clearTimeout(timer)
      a.onended = a.onerror = null
      if (audio === a) audio = null
      endAudio = null
      resolve(played)
    }
    const timer = setTimeout(() => finish(true), maxMs(text))
    endAudio = () => finish(true)
    a.onended = () => finish(true)
    a.onerror = () => finish(false)
    a.play().catch(() => finish(false))
  })
}

function speakSystem(text: string): Promise<void> {
  const u = new SpeechSynthesisUtterance(text)
  if (voice) u.voice = voice
  u.rate = 1.05
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(done, maxMs(text))
    u.onend = done
    u.onerror = done
    speechSynthesis.speak(u)
  })
}

export function stopSpeech() {
  current++
  speechSynthesis.cancel()
  audio?.pause()
  endAudio?.()
}
