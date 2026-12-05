// Offline (Mars) mode, owned by Person 2. When the cloud can't be reached, or the Mars switch
// is on, checks go to a vision model running on this laptop through Ollama's OpenAI-compatible
// API. Same prompt, same yes/no question, same response shape: only the model changes.
const env = process.env;

export const local = {
  provider: 'local',
  baseUrl: env.LOCAL_BASE_URL || 'http://localhost:11434/v1',
  model: env.LOCAL_MODEL || 'qwen3-vl:4b-instruct',
  apiKey: 'ollama', // Ollama ignores it
  timeoutMs: Number(env.LOCAL_TIMEOUT_MS || 60000),
};

// Typed questions on the laptop. Defaults to the vision model you already pulled; set
// LOCAL_CHAT_MODEL=gpt-oss:20b to answer with OpenAI's open model instead (about 13 GB, 16 GB+ RAM).
export const localChat = { ...local, model: env.LOCAL_CHAT_MODEL || local.model };

const enabled = env.OFFLINE !== '0'; // OFFLINE=0 makes the app cloud-only, like main
const force = (env.FORCE_MODE || 'auto').toLowerCase(); // auto | cloud | local
const LINK_EVERY_MS = Number(env.LINK_EVERY_MS || 2000);

const state = {
  linkUp: null, // null = not checked yet (try the cloud, fall back if it fails)
  pingStatus: null,
  mars: false,
  localReady: null,
  localModelPulled: null,
};

export function setMars(on) {
  state.mars = !!on;
}

// Who answers the next check: 'cloud', 'local', or 'none' (cloud unusable and offline is off).
export function route(cloudProblem) {
  if (force === 'cloud' || !enabled) return cloudProblem ? 'none' : 'cloud';
  if (force === 'local') return 'local';
  if (cloudProblem || state.mars || state.linkUp === false) return 'local';
  return 'cloud';
}

// A failed cloud call can retry on the laptop (not when a mode is forced for testing).
export const canFallBack = () => enabled && force === 'auto';

export function localProblem() {
  if (state.localReady === false) return `Can't reach the on-device model at ${local.baseUrl}. Is Ollama running?`;
  if (state.localModelPulled === false) return `On-device model not downloaded. Run: ollama pull ${local.model}`;
  return null;
}

export function status(cloudProblem) {
  return {
    mode: route(cloudProblem), // cloud | local | none
    offline_enabled: enabled,
    link_up: state.linkUp,
    ping_status: state.pingStatus, // 401 = the cloud API key is wrong
    mars_switch: state.mars,
    local_model: local.model,
    local_chat_model: localChat.model,
    local_ready: state.localReady,
  };
}

async function pingCloud(cloud) {
  if (!cloud.apiKey || !cloud.baseUrl) return;
  try {
    const res = await fetch(`${cloud.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${cloud.apiKey}` },
      signal: AbortSignal.timeout(1500),
    });
    // Only a real 200 counts: a captive portal or venue proxy can answer anything else.
    state.linkUp = res.status === 200;
    state.pingStatus = res.status;
  } catch {
    state.linkUp = false;
    state.pingStatus = null;
  }
}

async function pingLocal() {
  try {
    const res = await fetch(`${local.baseUrl}/models`, { signal: AbortSignal.timeout(1000) });
    const ids = ((await res.json()).data || []).map(m => m.id);
    state.localReady = res.ok;
    state.localModelPulled = ids.includes(local.model) || ids.includes(`${local.model}:latest`);
  } catch {
    state.localReady = false;
    state.localModelPulled = null;
  }
}

// Called once by server.js. Scripts like `npm run eval` don't start it, so they never wait on it.
export function startLinkCheck(cloud) {
  if (!enabled) return;
  const tick = async () => {
    await Promise.all([pingCloud(cloud), pingLocal()]);
    setTimeout(tick, LINK_EVERY_MS).unref();
  };
  tick();
}
