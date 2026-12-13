const BEST_KEY = 'mathMunchers2.best';
const MUTE_KEY = 'mathMunchers2.muted';

function get(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function set(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* storage blocked: ignore */ }
}

export function getBest() {
  const n = parseInt(get(BEST_KEY) || '0', 10);
  return Number.isFinite(n) ? n : 0;
}

/** Saves the score if it beats the best. Returns true for a new high score. */
export function saveBest(score) {
  if (score > getBest()) { set(BEST_KEY, String(score)); return true; }
  return false;
}

export function getMuted() { return get(MUTE_KEY) === '1'; }
export function setMuted(m) { set(MUTE_KEY, m ? '1' : '0'); }
