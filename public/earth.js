// "Call Earth" delay demo: a countdown only. Nothing here is offline or simulated AI.
import { renderEarth } from './ui.js';

let endsAt = null;
let timer = null;

export function startEarth(minutes) {
  endsAt = Date.now() + minutes * 60_000;
  clearInterval(timer);
  timer = setInterval(() => renderEarth(endsAt - Date.now()), 250);
  renderEarth(endsAt - Date.now());
}

export function resetEarth() {
  clearInterval(timer);
  endsAt = null;
  renderEarth(null);
}

export const earthRunning = () => endsAt !== null;

export const earthLeftText = () => {
  if (endsAt === null) return '';
  const s = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
  return `${Math.floor(s / 60)} minutes ${s % 60} seconds`;
};
