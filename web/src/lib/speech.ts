// Speech is best effort. Captions carry every line, and nothing waits on speech longer
// than a bounded estimate, so a stuck voice can't hang a run.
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

// Must run inside a click handler, or browsers block speech.
export function unlockSpeech() {
  if (unlocked) return
  unlocked = true
  speechSynthesis.speak(new SpeechSynthesisUtterance(''))
}

export function speak(text: string): Promise<void> {
  speechSynthesis.cancel()
  if (!text) return Promise.resolve()
  const u = new SpeechSynthesisUtterance(text)
  if (voice) u.voice = voice
  u.rate = 1.05
  const maxMs = 1500 + text.split(/\s+/).length * 450
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(done, maxMs)
    u.onend = done
    u.onerror = done
    speechSynthesis.speak(u)
  })
}

export function stopSpeech() {
  speechSynthesis.cancel()
}
