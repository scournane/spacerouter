// Reliability check: run every labelled frame N times against its step's yes/no question.
// Layout: eval/<stepId>/<yes|no|cant_tell>/*.jpg   (the label is the TRUE answer)
// Usage:  npm run eval -- [dir] [--n 5]
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { askStep, configProblem } from '../server/model.js';

const args = process.argv.slice(2);
const ni = args.indexOf('--n');
const n = ni >= 0 ? Number(args[ni + 1]) || 5 : 5;
const dir = args.find((a, i) => !a.startsWith('--') && (ni < 0 || i !== ni + 1)) || 'eval';
const protocol = JSON.parse(await fs.readFile('protocol/tourniquet.json', 'utf8'));
if (configProblem()) { console.error(configProblem()); process.exit(1); }

// Resize/convert like the browser does (max 1024px JPEG). macOS sips handles HEIC from phones.
async function loadJpegB64(file) {
  const tmp = path.join(os.tmpdir(), `fs-eval-${process.pid}-${path.basename(file)}.jpg`);
  try {
    execFileSync('sips', ['-s', 'format', 'jpeg', '-Z', '1024', file, '--out', tmp], { stdio: 'ignore' });
    return (await fs.readFile(tmp)).toString('base64');
  } catch {
    return (await fs.readFile(file)).toString('base64');
  }
}

const cases = [];
for (const stepId of await fs.readdir(dir).catch(() => [])) {
  const step = protocol.steps.find(s => s.id === stepId);
  if (!step) continue;
  for (const label of ['yes', 'no', 'cant_tell']) {
    const ldir = path.join(dir, stepId, label);
    for (const f of await fs.readdir(ldir).catch(() => [])) {
      if (/\.(jpe?g|png|heic)$/i.test(f)) cases.push({ step, label, file: path.join(ldir, f) });
    }
  }
}
if (!cases.length) { console.error(`No images under ${dir}/<stepId>/<yes|no>/`); process.exit(1); }
console.log(`${cases.length} images x ${n} runs\n`);

const jobs = cases.flatMap(c => Array.from({ length: n }, () => c));
const results = new Map(cases.map(c => [c, []]));
const times = [];
let next = 0;
async function worker() {
  while (next < jobs.length) {
    const c = jobs[next++];
    c.b64 ??= await loadJpegB64(c.file);
    const r = await askStep(protocol, c.step, c.b64);
    results.get(c).push(r);
    if (r.ms) times.push(r.ms);
    process.stdout.write(r.answer === c.label ? '.' : 'x');
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log('\n');

const table = {};
for (const [c, rs] of results) {
  const counts = {};
  for (const r of rs) counts[r.answer] = (counts[r.answer] || 0) + 1;
  const key = `${c.step.id} truth=${c.label}`;
  const row = (table[key] ??= { yes: 0, no: 0, cant_tell: 0, total: 0 });
  for (const [k, v] of Object.entries(counts)) row[k] += v;
  row.total += rs.length;
  const ok = counts[c.label] || 0;
  console.log(`${ok === rs.length ? 'PASS' : 'FAIL'} ${ok}/${rs.length}  ${c.file}  ${JSON.stringify(counts)}`);
  const bad = rs.find(r => r.answer !== c.label);
  if (bad) console.log(`       e.g. "${bad.seen || bad.reason}"`);
}

console.log('\n                         model said:  yes   no   cant_tell');
for (const [k, v] of Object.entries(table)) {
  console.log(`${k.padEnd(36)}${String(v.yes).padStart(5)}${String(v.no).padStart(5)}${String(v.cant_tell).padStart(10)}   (of ${v.total})`);
}
console.log('\nDemo risk: "truth=yes" rows answered "no" = false FIX (a 2nd one stops the run).');
times.sort((a, b) => a - b);
const pct = p => (times[Math.floor((times.length - 1) * p)] / 1000).toFixed(1);
if (times.length) console.log(`latency p50 ${pct(0.5)}s  p90 ${pct(0.9)}s  max ${pct(1)}s`);
