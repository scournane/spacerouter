// The only file that talks to the LLM provider. The API key never leaves the server.
import { buildSystemPrompt, buildQuestionPrompt, parseAnswer } from './prompt.js';
import * as offline from './offline.js';

const BASE_URLS = {
  xai: 'https://api.x.ai/v1',
  openai: 'https://api.openai.com/v1',
};

const provider = (process.env.PROVIDER || 'xai').toLowerCase();
export const config = {
  provider,
  model: process.env.MODEL || '',
  apiKey: process.env.API_KEY || '',
  baseUrl: process.env.BASE_URL || BASE_URLS[provider],
  timeoutMs: Number(process.env.TIMEOUT_MS || 20000),
};

export function cloudProblem() {
  if (!config.apiKey) return 'API_KEY missing in .env';
  if (!config.model) return 'MODEL missing in .env (run `npm run models`)';
  if (!config.baseUrl) return `Unknown PROVIDER "${config.provider}" (set BASE_URL for OpenAI-compatible APIs)`;
  return null;
}

// What stops the NEXT check from working. With offline mode, a missing cloud key is fine
// as long as the laptop model is up.
export function configProblem() {
  const p = cloudProblem();
  const r = offline.route(p);
  if (r === 'none') return p;
  if (r === 'local') return offline.localProblem();
  return null;
}

// OpenAI-compatible chat completions with one image (works for xAI Grok, OpenAI and Ollama).
async function callVision(target, system, text, jpegB64) {
  const body = {
    model: target.model,
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpegB64}`, detail: 'high' } },
          { type: 'text', text },
        ],
      },
    ],
  };
  if (target.provider === 'xai' || target.provider === 'local') body.temperature = 0;
  const res = await fetch(`${target.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${target.apiKey}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(target.timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(data.error || data).slice(0, 300)}`);
  return data.choices?.[0]?.message?.content ?? '';
}

// Ask the step's yes/no question about one frame. Never throws: failures become cant_tell.
// Goes to the cloud when it's reachable, else (or if the cloud call fails) to the laptop model.
export async function askStep(protocol, step, jpegB64) {
  const t0 = Date.now();
  const system = buildSystemPrompt(protocol);
  const text = buildQuestionPrompt(step);
  const p = cloudProblem();
  const r = offline.route(p);
  const fail = (reason, extra) => ({ answer: 'cant_tell', reason, seen: '', ms: Date.now() - t0, ...extra });
  if (r === 'none') return fail(p, { ms: 0, model: config.model, mode: 'cloud', fell_back: false });

  let fellBack = false;
  if (r === 'cloud') {
    try {
      const raw = await callVision(config, system, text, jpegB64);
      return { ...parseAnswer(raw), ms: Date.now() - t0, raw, model: config.model, mode: 'cloud', fell_back: false };
    } catch (err) {
      console.error('[model]', err.message);
      if (!offline.canFallBack()) return fail(`Model call failed: ${err.message}`, { model: config.model, mode: 'cloud', fell_back: false });
      fellBack = true;
    }
  }

  try {
    const raw = await callVision(offline.local, system, text, jpegB64);
    return { ...parseAnswer(raw), ms: Date.now() - t0, raw, model: offline.local.model, mode: 'local', fell_back: fellBack };
  } catch (err) {
    console.error('[model:local]', err.message);
    const hint = err.cause?.code === 'ECONNREFUSED' ? 'Ollama is not running' : err.message;
    return fail(`On-device model failed: ${hint}`, { model: offline.local.model, mode: 'local', fell_back: fellBack });
  }
}
