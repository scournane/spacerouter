// Tiny server: serves the built frontend (web/dist), exposes the protocol, proxies checks to the model.
import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { askStep, askQuestion, writeProtocol, config, configProblem, cloudProblem } from './model.js';
import { randomUUID } from 'node:crypto';
import { logCheck } from './log.js';
import * as offline from './offline.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'web', 'dist');
const PROTOCOL = path.join(ROOT, 'protocol', 'tourniquet.json');
const PORT = Number(process.env.PORT || 3000);
// The landing page sits at / and the app at /demo. Every other path is a file in web/dist.
const PAGES = { '/': 'landing.html', '/demo': 'index.html', '/demo/': 'index.html' };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };

// Re-read on every request so protocol edits apply without a restart.
const loadProtocol = async () => JSON.parse(await fs.readFile(PROTOCOL, 'utf8'));

// Custom injuries: AI-written protocols, kept on disk so a restart doesn't strand a case.
const CUSTOM = path.join(ROOT, 'logs', 'custom-protocols');
const customs = new Map();
async function protocolFor(protocolId) {
  if (!protocolId) return loadProtocol();
  if (!/^c-[\w-]+$/.test(protocolId)) return null;
  if (!customs.has(protocolId)) {
    try {
      customs.set(protocolId, JSON.parse(await fs.readFile(path.join(CUSTOM, `${protocolId}.json`), 'utf8')));
    } catch {
      return null;
    }
  }
  return customs.get(protocolId);
}

// POST /api/protocols {description} -> the new protocol (with its id), or 422 {error}.
async function handleWrite(req, res) {
  const description = String((await readBody(req)).description || '').trim().slice(0, 200);
  if (!description) return send(res, 400, { error: 'Describe the injury first.' });
  const r = await writeProtocol(description);
  console.log(`[write] ${r.ms}ms ${r.mode || '-'} | ${description} -> ${r.error || `${r.protocol.steps.length} steps`}`);
  if (r.error) return send(res, 422, { error: r.error });
  const protocol = { ...r.protocol, id: `c-${randomUUID()}`, description, model: r.model, mode: r.mode };
  customs.set(protocol.id, protocol);
  await fs.mkdir(CUSTOM, { recursive: true });
  await fs.writeFile(path.join(CUSTOM, `${protocol.id}.json`), JSON.stringify(protocol, null, 2)).catch(err => console.error('[write:save]', err.message));
  send(res, 200, protocol);
}

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// API contract: POST /api/check {stepId, image: dataURL, runId}
//   -> {check_id, step_id, answer: "yes"|"no"|"cant_tell", reason, seen, point: [x,y] 0-1 or null, box: [x1,y1,x2,y2] 0-1 or null, ms, model}
async function handleCheck(req, res) {
  const { stepId, image, runId, protocolId } = await readBody(req);
  const protocol = await protocolFor(protocolId);
  if (!protocol) return send(res, 400, { error: `unknown protocol ${protocolId}` });
  const step = protocol.steps.find(s => s.id === stepId);
  if (!step) return send(res, 400, { error: `unknown step ${stepId}` });
  const b64 = String(image || '').replace(/^data:image\/\w+;base64,/, '');
  if (!b64) return send(res, 400, { error: 'no image' });

  const r = await askStep(protocol, step, b64);
  const out = {
    check_id: new Date().toISOString().replace(/[:.]/g, '-'),
    step_id: step.id, answer: r.answer, reason: r.reason, seen: r.seen, point: r.point ?? null, box: r.box ?? null, ms: r.ms, model: r.model || config.model,
    mode: r.mode, fell_back: r.fell_back,
  };
  console.log(`[check] ${step.id} -> ${r.answer} ${r.ms}ms ${r.mode}${r.fell_back ? ' (fell back)' : ''} | ${r.seen || r.reason}`);
  await logCheck(ROOT, { ...out, run_id: runId || null, protocol_id: protocolId || null, question: step.question }, b64)
    .catch(err => console.error('[log]', err.message));
  send(res, 200, out);
}

// Type to the coach: POST /api/ask {stepId (null once every step passed), question, runId}
//   -> {answer, grounded, error, ms, model, mode, fell_back}
// grounded=false means the protocol didn't cover it (the fixed out-of-scope line) or it failed.
async function handleAsk(req, res) {
  const { stepId, question, runId, protocolId } = await readBody(req);
  const q = String(question || '').trim().slice(0, 300);
  if (!q) return send(res, 400, { error: 'no question' });
  const protocol = await protocolFor(protocolId);
  if (!protocol) return send(res, 400, { error: `unknown protocol ${protocolId}` });
  const step = protocol.steps.find(s => s.id === stepId) || null;
  const r = await askQuestion(protocol, step, q);
  console.log(`[ask] ${step?.id ?? 'done'} ${r.ms}ms ${r.mode}${r.fell_back ? ' (fell back)' : ''} run=${runId || '-'} | ${q} -> ${r.answer}`);
  send(res, 200, r);
}

async function serveStatic(req, res) {
  const url = new URL(req.url, 'http://x');
  const rel = PAGES[url.pathname] ?? url.pathname.slice(1);
  const file = path.join(PUBLIC, path.normalize(rel));
  if (!file.startsWith(PUBLIC)) return send(res, 403, { error: 'forbidden' });
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  } catch {
    send(res, 404, { error: 'not found' });
  }
}

http.createServer(async (req, res) => {
  try {
    if (req.method === 'POST' && req.url === '/api/check') return await handleCheck(req, res);
    if (req.method === 'POST' && req.url === '/api/ask') return await handleAsk(req, res);
    if (req.method === 'POST' && req.url === '/api/protocols') return await handleWrite(req, res);
    if (req.url === '/api/protocol') return send(res, 200, await loadProtocol());
    if (req.method === 'POST' && req.url === '/api/mars') {
      offline.setMars((await readBody(req)).on);
      return send(res, 200, offline.status(cloudProblem()));
    }
    if (req.url === '/api/health') {
      return send(res, 200, { provider: config.provider, model: config.model, problem: configProblem(), ...offline.status(cloudProblem()) });
    }
    return await serveStatic(req, res);
  } catch (err) {
    console.error('[server]', err);
    send(res, 500, { error: err.message });
  }
}).listen(PORT, () => {
  console.log(`Flight Surgeon on http://localhost:${PORT}  provider=${config.provider} model=${config.model || '(unset)'}  on-device=${offline.local.model}  questions=${offline.localChat.model}`);
  if (!existsSync(path.join(PUBLIC, 'index.html'))) console.warn('  ! Frontend not built yet: run `npm run setup` once, then `npm run build`');
  const p = configProblem();
  if (p) console.warn(`  ! ${p}`);
  offline.startLinkCheck(config);
});
