// Rendering only (frontend owner). No state lives here: app.js calls these.
const $ = id => document.getElementById(id);

export function caption(text) {
  $('caption').textContent = text;
}

export function setModelBadge(health, reviewStatus) {
  const where = health.mode === 'local' ? `🔴 Mars mode · on-device model: ${health.local_model}` : `cloud model: ${health.model}`;
  $('model').textContent = health.problem ? `⚠ ${health.problem}` : where;
  $('model').classList.toggle('warn', !!health.problem);
  $('review').textContent = `Protocol: ${reviewStatus}`;
}

export function renderSteps(steps, current, phase) {
  $('step-label').textContent = phase === 'done' ? 'Complete' : `Step ${current + 1} of ${steps.length}`;
  $('step-title').textContent = phase === 'done' ? 'All steps checked' : steps[current].title;
  $('steps').innerHTML = steps
    .map((s, i) => {
      const cls = phase === 'done' || i < current ? 'done' : i === current ? 'current' : '';
      return `<li class="${cls}">${s.title}</li>`;
    })
    .join('');
}

// kind: idle | checking | pass | fix | unclear | help | done
export function showVerdict(kind, title = '', reason = '') {
  $('verdict').className = `verdict ${kind}`;
  $('verdict-title').textContent = title;
  $('verdict-reason').textContent = reason;
}

export function showDone({ at, steps, fixes }) {
  showVerdict('done', '✓ COMPLETE', `Tourniquet on at ${at}. ${steps}/${steps} steps checked, ${fixes} correction${fixes === 1 ? '' : 's'}.`);
}

export function setButtons({ check, earth }) {
  $('check').disabled = !check;
  $('earth-btn').disabled = !earth;
}

export function setChecking(on) {
  $('check').textContent = on ? 'Checking…' : 'Check my work';
}

export function flash() {
  $('flash').classList.add('on');
  setTimeout(() => $('flash').classList.remove('on'), 150);
}

export function showLatency(ms, mode) {
  const where = mode === 'local' ? ' on this laptop' : '';
  $('ai-time').textContent = ms == null ? '' : `AI coach answered${where} in ${(ms / 1000).toFixed(1)} s`;
}

export function renderEarth(msLeft) {
  if (msLeft == null) {
    $('earth-time').textContent = '--:--';
    $('earth-status').textContent = 'Not called yet';
    $('earth').classList.remove('live');
    return;
  }
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  $('earth-time').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  $('earth-status').textContent = s > 0 ? 'Message sent. Waiting for a doctor on Earth…' : 'Reply due now';
  $('earth').classList.add('live');
}
