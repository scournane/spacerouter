// The only file that talks to the LLM provider. The API key never leaves the server.
import { buildSystemPrompt, buildQuestionPrompt, parseAnswer, buildAskPrompt, cleanReply, OUT_OF_SCOPE, buildProtocolPrompt, parseProtocol } from './prompt.js';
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

// A typed question, answered from the protocol only. Routed like a check: cloud when it's
// reachable, the laptop when it isn't (or when the cloud call fails). Never throws.
async function callChat(target, system, question) {
  const body = {
    model: target.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: question },
    ],
  };
  if (target.provider === 'xai' || target.provider === 'local') body.temperature = 0;
  if (/^gpt-oss/.test(target.model)) body.reasoning_effort = 'low';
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

export async function askQuestion(protocol, step, question) {
  const t0 = Date.now();
  const system = buildAskPrompt(protocol, step);
  const p = cloudProblem();
  const r = offline.route(p);
  const reply = (raw, extra) => {
    const answer = cleanReply(raw) || OUT_OF_SCOPE;
    return { answer, grounded: answer !== OUT_OF_SCOPE, error: false, ms: Date.now() - t0, ...extra };
  };
  const fail = (answer, extra) => ({ answer, grounded: false, error: true, ms: Date.now() - t0, ...extra });
  if (r === 'none') return fail(`The coach can't answer yet: ${p}`, { model: config.model, mode: 'cloud', fell_back: false });

  let fellBack = false;
  if (r === 'cloud') {
    try {
      return reply(await callChat(config, system, question), { model: config.model, mode: 'cloud', fell_back: false });
    } catch (err) {
      console.error('[ask]', err.message);
      if (!offline.canFallBack()) return fail(`Couldn't reach the AI coach: ${err.message}`, { model: config.model, mode: 'cloud', fell_back: false });
      fellBack = true;
    }
  }

  try {
    return reply(await callChat(offline.localChat, system, question), { model: offline.localChat.model, mode: 'local', fell_back: fellBack });
  } catch (err) {
    console.error('[ask:local]', err.message);
    const hint = err.cause?.code === 'ECONNREFUSED' ? 'Ollama is not running' : err.message;
    return fail(`The on-device coach couldn't answer: ${hint}`, { model: offline.localChat.model, mode: 'local', fell_back: fellBack });
  }
}

// Write steps for a custom injury (see buildProtocolPrompt). Routed like a question.
// Returns {protocol, ms, model, mode} or {error, ms}. Never throws.
export async function writeProtocol(description) {
  const t0 = Date.now();
  const system = buildProtocolPrompt();
  const user = `Injury: ${description}`;
  const p = cloudProblem();
  const r = offline.route(p);
  const done = (raw, extra) => ({ ...parseProtocol(raw, description), ms: Date.now() - t0, ...extra });
  if (r === 'none') return { error: `No AI is reachable: ${p}`, ms: 0 };
  if (r === 'cloud') {
    try {
      return done(await callChat(config, system, user), { model: config.model, mode: 'cloud' });
    } catch (err) {
      console.error('[write]', err.message);
      if (!offline.canFallBack()) return { error: `Couldn't reach the AI: ${err.message}`, ms: Date.now() - t0 };
    }
  }
  try {
    return done(await callChat(offline.localChat, system, user), { model: offline.localChat.model, mode: 'local' });
  } catch (err) {
    console.error('[write:local]', err.message);
    return { error: err.cause?.code === 'ECONNREFUSED' ? 'Ollama is not running.' : `The on-device AI failed: ${err.message}`, ms: Date.now() - t0 };
  }
}
