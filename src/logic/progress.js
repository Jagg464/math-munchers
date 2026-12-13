// Long-term memory of what he knows and what he is still learning (localStorage).
import { ADAPT } from '../config.js';
import { tileFromFact } from './rules.js';
import { clampRating } from './levels.js';

const KEY = 'mathMunchers2.progress.v1';
const blank = () => ({ v: 1, rating: 0, levels: 0, beaten: 0, facts: {}, rules: {}, words: {} });
let data = null;

function load() {
  if (data) return data;
  try {
    const raw = globalThis.localStorage && globalThis.localStorage.getItem(KEY);
    data = raw ? { ...blank(), ...JSON.parse(raw) } : blank();
  } catch { data = blank(); }
  return data;
}
function save() {
  try { globalThis.localStorage && globalThis.localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage blocked */ }
}

/** Forget the in-memory copy so the next call re-reads localStorage (used by tests). */
export function reloadProgress() { data = null; return load(); }
export function peekProgress() { return load(); }

export function resetProgress() {
  data = blank();
  save();
}

// ---- skill rating ----
export const getStartRating = () => clampRating(load().rating);
export function setStartRating(r) { load().rating = Math.round(clampRating(r) * 100) / 100; save(); }
export function noteLevelDone() { load().levels++; save(); }
export const hasPlayed = () => load().levels > 0;

// ---- facts ("7×8", "56÷7", "13−6") ----
const isLearning = (f) => (f.miss > 0 || f.slow > 0) && !f.mastered;
const factWeight = (f) => (f.miss + 0.5 * f.slow) * (f.box === 0 ? 1.5 : 1);

/**
 * Records a munch of a fact. Returns { beat: true } when a fact he used to miss is now mastered.
 * Facts he always gets right are not stored at all.
 */
export function recordFact(tile, ok, slow = false) {
  if (!tile.key) return { beat: false };
  const d = load();
  let f = d.facts[tile.key];
  if (!f) {
    if (ok && !slow) return { beat: false };
    f = d.facts[tile.key] = { op: tile.kind, x: tile.x, y: tile.y, seen: 0, miss: 0, slow: 0, box: 0, mastered: false };
  }
  f.seen++;
  let beat = false;
  if (!ok) { f.miss++; f.box = 0; f.mastered = false; }
  else if (slow) { f.slow++; f.mastered = false; }
  else if (isLearning(f)) {
    f.box++;
    if (f.box >= ADAPT.masterAfter) { f.mastered = true; beat = true; d.beaten++; }
  }
  save();
  return { beat };
}

/** A weighted random sample of the facts he is still working on, as ready-to-use tiles. */
export function weakFacts(max = 6) {
  const pool = Object.entries(load().facts).filter(([, f]) => isLearning(f)).map(([key, f]) => ({ key, f, w: factWeight(f) }));
  const out = [];
  while (out.length < max && pool.length) {
    let r = Math.random() * pool.reduce((s, p) => s + p.w, 0);
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) { r -= pool[i].w; if (r <= 0) { idx = i; break; } }
    const t = tileFromFact(pool[idx].f);
    if (t) out.push(t);
    pool.splice(idx, 1);
  }
  return out;
}

// ---- mission types ----
export function recordRule(id, ok) {
  const d = load();
  const r = d.rules[id] || (d.rules[id] = { right: 0, wrong: 0 });
  if (ok) r.right++; else r.wrong++;
  if (r.right + r.wrong > 40) { r.right = Math.round(r.right / 2); r.wrong = Math.round(r.wrong / 2); }
  save();
}
/** Mission-choice weights: 1 for normal, up to ~3 for a type he often misses. */
export function ruleWeights() {
  const out = {};
  for (const [id, r] of Object.entries(load().rules)) {
    const total = r.right + r.wrong;
    out[id] = total < 3 ? 1 : 1 + 4 * Math.max(0, (r.wrong + 0.5) / (total + 2) - 0.15);
  }
  return out;
}

// ---- vocabulary / spelling ----
export function recordWord(word, ok) {
  const d = load();
  let w = d.words[word];
  if (!w) {
    if (ok) return { beat: false };
    w = d.words[word] = { miss: 0, box: 0, mastered: false };
  }
  let beat = false;
  if (!ok) { w.miss++; w.box = 0; w.mastered = false; }
  else if (w.miss > 0 && !w.mastered) {
    w.box++;
    if (w.box >= ADAPT.masterAfter) { w.mastered = true; beat = true; }
  }
  save();
  return { beat };
}
export const weakWords = () => Object.entries(load().words).filter(([, w]) => w.miss > 0 && !w.mastered).map(([k]) => k);

// ---- for the start / game over screens ----
export function practiceSpots(n = 3) {
  const facts = Object.entries(load().facts).filter(([, f]) => isLearning(f))
    .sort((a, b) => factWeight(b[1]) - factWeight(a[1])).slice(0, n).map(([k]) => k);
  return { facts, words: weakWords().slice(0, n) };
}
export function practiceNote() {
  const { facts, words } = practiceSpots(3);
  if (facts.length) return 'Practice spots: ' + facts.join('   •   ');
  if (words.length) return 'Word practice: ' + words.join('   •   ');
  return hasPlayed() ? 'Practice spots: all clear! Great job!' : '';
}
