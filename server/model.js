// The only file that talks to the LLM provider. The API key never leaves the server.
import { buildSystemPrompt, buildQuestionPrompt, parseAnswer } from './prompt.js';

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

export function configProblem() {
  if (!config.apiKey) return 'API_KEY missing in .env';
  if (!config.model) return 'MODEL missing in .env (run `npm run models`)';
  if (!config.baseUrl) return `Unknown PROVIDER "${config.provider}" (set BASE_URL for OpenAI-compatible APIs)`;
  return null;
}

// OpenAI-compatible chat completions with one image (works for xAI Grok and OpenAI).
async function callVision(system, text, jpegB64) {
  const body = {
    model: config.model,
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
  if (config.provider === 'xai') body.temperature = 0;
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(config.timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(data.error || data).slice(0, 300)}`);
  return data.choices?.[0]?.message?.content ?? '';
}

// Ask the step's yes/no question about one frame. Never throws: failures become cant_tell.
export async function askStep(protocol, step, jpegB64) {
  const t0 = Date.now();
  const problem = configProblem();
  if (problem) return { answer: 'cant_tell', reason: problem, seen: '', ms: 0 };
  try {
    const raw = await callVision(buildSystemPrompt(protocol), buildQuestionPrompt(step), jpegB64);
    return { ...parseAnswer(raw), ms: Date.now() - t0, raw };
  } catch (err) {
    console.error('[model]', err.message);
    return { answer: 'cant_tell', reason: `Model call failed: ${err.message}`, seen: '', ms: Date.now() - t0 };
  }
}
