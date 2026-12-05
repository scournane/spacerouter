// Run logic / state machine (middle owner). The model only answers each step's yes/no
// question; every spoken line comes from protocol/tourniquet.json and is also captioned.
import { startCamera, grabFrame } from './camera.js';
import { speak, unlockVoice, stopSpeaking } from './voice.js';
import { startEarth, resetEarth, earthRunning, earthLeftText } from './earth.js';
import * as ui from './ui.js';

const EARTH_DELAY_MIN = 20;
const MAX_STRIKES = 2;
const video = document.getElementById('video');
let protocol;
let run; // replaced on Reset; async work checks `run === myRun` before touching state

const fresh = () => ({ phase: 'idle', i: 0, strikes: {}, fixes: 0, busy: false, id: crypto.randomUUID() });
const step = () => protocol.steps[run.i];

function say(text) {
  ui.caption(text);
  return speak(text);
}

function render() {
  ui.renderSteps(protocol.steps, run.i, run.phase);
  ui.setButtons({ check: !run.busy && (run.phase === 'idle' || run.phase === 'running'), earth: !earthRunning() });
  ui.setChecking(run.busy);
}

function beginRun() {
  run.phase = 'running';
  run.i = 0;
}

function onCallEarth() {
  unlockVoice();
  if (earthRunning()) return;
  startEarth(EARTH_DELAY_MIN);
  const intro = `Message sent to Earth. The reply is ${EARTH_DELAY_MIN} minutes away, so I'll coach you now.`;
  if (run.phase === 'idle') {
    beginRun();
    say(`${intro} ${step().say}`);
  } else {
    say(intro);
  }
  render();
}

async function onCheck() {
  unlockVoice();
  if (run.busy || run.phase === 'help' || run.phase === 'done') return;
  if (run.phase === 'idle') beginRun();
  const myRun = run;
  const st = step();
  run.busy = true;
  render();
  ui.flash();
  ui.showVerdict('checking', 'Checking…', st.title);
  const image = grabFrame(video);

  let r;
  if (!image) r = { answer: 'cant_tell', reason: 'Camera is not running. Allow the camera and reload.', ms: null };
  else try {
    const res = await fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stepId: st.id, image, runId: run.id }),
    });
    r = await res.json();
    if (!res.ok) throw new Error(r.error || res.status);
  } catch (e) {
    r = { answer: 'cant_tell', reason: `Connection problem: ${e.message}`, ms: null };
  }
  if (myRun !== run) return; // Reset was pressed while checking
  run.busy = false;
  ui.showLatency(r.ms, r.mode);

  if (r.answer === 'yes') {
    ui.showVerdict('pass', 'PASS', r.reason || st.pass);
    render();
    await say(st.pass);
    if (myRun !== run) return;
    if (run.i === protocol.steps.length - 1) return finish();
    run.i++;
    render();
    say(step().say);
    return;
  }

  if (r.answer === 'no') {
    run.fixes++;
    run.strikes[st.id] = (run.strikes[st.id] || 0) + 1;
    if (run.strikes[st.id] >= MAX_STRIKES) {
      run.phase = 'help';
      ui.showVerdict('help', 'STOP: GET HELP', r.reason);
      say(protocol.get_help);
    } else {
      ui.showVerdict('fix', 'FIX', r.reason);
      say(st.fix);
    }
  } else {
    ui.showVerdict('unclear', "CAN'T TELL", r.reason);
    say(protocol.cant_tell);
  }
  render();
}

function finish() {
  run.phase = 'done';
  const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  ui.showDone({ at, steps: protocol.steps.length, fixes: run.fixes });
  const earth = earthRunning() ? ` Earth's reply is still ${earthLeftText()} away.` : '';
  say(`${protocol.done.say}${earth}`);
  render();
}

function onReset() {
  stopSpeaking();
  resetEarth();
  run = fresh();
  ui.showVerdict('idle');
  ui.showLatency(null);
  ui.caption('Press Call Earth to start.');
  render();
}

// Offline (Mars) mode: keep the badge live, since the server can switch to the laptop model
// whenever the cloud drops. M (or a click on the badge) flips the Mars switch by hand.
let health = {};
async function refreshHealth() {
  try {
    health = await (await fetch('/api/health')).json();
    ui.setModelBadge(health, protocol.review_status);
  } catch { /* server restarting: keep the last badge */ }
}

async function toggleMars() {
  await fetch('/api/mars', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: !health.mars_switch }) }).catch(() => {});
  refreshHealth();
}

async function init() {
  protocol = await (await fetch('/api/protocol')).json();
  await refreshHealth();
  setInterval(refreshHealth, 2000);
  document.getElementById('model').onclick = toggleMars;
  document.addEventListener('keydown', e => { if (e.key === 'm' || e.key === 'M') toggleMars(); });
  document.getElementById('earth-btn').onclick = onCallEarth;
  document.getElementById('check').onclick = onCheck;
  document.getElementById('reset').onclick = onReset;
  onReset();
  startCamera(video).catch(e => ui.caption(`Camera problem: ${e.message}. Allow the camera and reload.`));
}

init();
