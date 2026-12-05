# Offline (Mars) mode

Owner: Person 2 (Samson). Branch: `samson/offline-mode` (main stays cloud-only until the team agrees to merge).

When the cloud can't be reached, every **Check my work** goes to a vision model running on the
laptop through [Ollama](https://ollama.com). It gets the same prompt and the same yes/no question
from the protocol, and returns the same `/api/check` shape, so nothing else in the app changes.
Voice already runs in the browser, and there's no microphone, so the photo check is the only
part that needed an offline path.

## How it decides

| Situation | Who answers |
| --- | --- |
| Cloud reachable (a real `200` from the provider's `/models` with your key) | Cloud model |
| Cloud call fails mid-check | Retries on the laptop (`fell_back: true` in the response) |
| Wi-Fi off, cloud unreachable, or a bad key | Laptop model, within about 2 seconds |
| Mars switch on (press **M** or click the model badge) | Laptop model |
| No `API_KEY` in `.env` at all | Laptop model |

The badge at the top right turns red and reads **Mars mode · <model>** whenever the laptop is
answering, and the AI coach time under the Earth countdown adds "on this laptop".

## Setup (download at home, not on venue Wi-Fi)

1. Install Ollama from https://ollama.com/download and open it once.
2. Pull the vision model (about 3 GB):

       ollama pull qwen3-vl:4b-instruct

3. Nothing to add to `.env` for the default model. To try another, set `LOCAL_MODEL`
   (for example `gemma3:4b` if Qwen is slow on your laptop).
4. `npm start`, then open http://localhost:3000

The first local check loads the model into memory and can take 10 to 30 seconds. Do one check in
Mars mode before the demo so it's warm.

## Hour 6 test

1. `npm start`, then open http://localhost:3000. The badge should say `Cloud · <model>`.
2. Turn the Wi-Fi off. Within a few seconds the badge flips to Mars mode.
3. Press **Check my work** with the prop in view. You should get PASS, FIX or CAN'T TELL with
   "on this laptop" under the Earth countdown.
4. Turn the Wi-Fi back on. The badge goes back to the cloud model.

## Typing to the coach

Open the chat (the round button at the top right of the camera) and type in the box at the
bottom; Enter sends it. Your question shows as a Crew message, and the answer as a Flight
Surgeon message that's also captioned and spoken. It comes from the cloud model normally and
from the laptop in Mars mode, with the same fallback as checks. Typing an "m" in the box
doesn't flip Mars mode.

The model may only restate the protocol. Anything it doesn't cover (doses, medicines, other
injuries) gets "That's outside this training step. Ask the flight surgeon on Earth."

On the laptop, questions go to the same vision model by default, so there's nothing extra to
download. To answer with OpenAI's open model instead (a good line for the OpenAI judges):

    ollama pull gpt-oss:20b                 # about 13 GB, needs 16 GB+ of memory
    LOCAL_CHAT_MODEL=gpt-oss:20b npm start

## Voice

The coach speaks with [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX),
an open neural voice (Apache-2.0) that runs in Chrome on the laptop, on the GPU through WebGPU.
It downloads once the first time the page opens (about 330 MB, or 90 MB without WebGPU), and
the browser keeps it cached, so it works in Mars mode too. Open the page once on good Wi-Fi
before the demo. The protocol's lines are rendered in the background as soon as it loads.

Until it's ready, or if a new line takes more than 2.5 seconds to render, the old system voice
reads it, so nothing ever waits on the voice. The console logs `[voice] Kokoro ready on webgpu`
when it's loaded.

Speech to text uses Chrome's own recognition. Online it's Google's cloud model; in Mars mode, or
with no network, it's Chrome's on-device model (Chrome 139+, the English pack is about 60 MB and
Chrome fetches it once), so the audio never leaves the laptop. Words show up while you talk. If
the cloud drops mid-sentence it switches to on-device by itself, and if Chrome's recognition can't
run at all (another browser, or offline without the pack) it falls back to Moonshine base, an open
model that runs on the GPU and downloads only then (about 150 MB). The console logs
`[speech] engine: cloud | device | model`. To force one at the booth, add `?stt=cloud`,
`?stt=device` or `?stt=model` to the URL.

To talk instead of typing, tap the mic in the chat box, speak (the words fill the box as you go),
and tap it again. Check them, then press Enter.

For no buttons at all, turn on Hands-free (on the step card, or the round button in the chat box).
It listens the whole time and the line under the instruction shows what it hears. "Check" (or
"I'm done") starts a check, "repeat" replays the step, "next step" moves on after a FIX, intake
questions can be answered out loud ("left arm"), and anything else goes to the coach, who answers
out loud. It stops listening while the coach talks so it never hears itself. In a very loud room,
the chat box mic is the safer choice.

## Accuracy for the proof slide

The team's eval script works for the laptop model too:

    FORCE_MODE=local npm run eval -- --n 3

Compare it with the cloud run (`npm run eval -- --n 3`). Laptop models are slower and usually a bit
less accurate, so the pitch number should be whichever mode you demo in.

## If something's off

- Badge says "Can't reach the on-device model": Ollama isn't running. Open the Ollama app.
- Badge says "On-device model not downloaded": run the `ollama pull` line above.
- `/api/health` shows `ping_status: 401`: the cloud API key is wrong, so it's quietly using the
  laptop. `403` usually means venue Wi-Fi is blocking the provider (try a phone hotspot).
- `OFFLINE=0 npm start` turns all of this off, so the app behaves exactly like main.
