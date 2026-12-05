// Browser speech, best effort only. Captions are the source of truth; nothing waits
// on speech for longer than a bounded estimate, so a stuck voice can't hang the run.
let voice = null;

function pickVoice() {
  const voices = speechSynthesis.getVoices();
  voice = voices.find(v => /Samantha|Google US English|Daniel/.test(v.name))
    || voices.find(v => v.lang?.startsWith('en')) || null;
}
speechSynthesis.onvoiceschanged = pickVoice;
pickVoice();

let unlocked = false;
export function unlockVoice() {
  if (unlocked) return;
  unlocked = true;
  speechSynthesis.speak(new SpeechSynthesisUtterance(''));
}

export function speak(text) {
  speechSynthesis.cancel();
  if (!text) return Promise.resolve();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.rate = 1.05;
  const maxMs = 1500 + text.split(/\s+/).length * 450;
  return new Promise(resolve => {
    const done = () => { clearTimeout(t); resolve(); };
    const t = setTimeout(done, maxMs);
    u.onend = u.onerror = done;
    speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  speechSynthesis.cancel();
}
