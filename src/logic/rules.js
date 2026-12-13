// Math rules ("missions") and tile generators.
// Everything stays within 100: add/subtract within 20 then 100, multiply/divide within 100.

export const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const MINUS = '\u2212';

// ---- tiles. "key" identifies a fact for practice tracking (7×8 and 8×7 are the same fact) ----
export const mul = (a, b) => ({ label: `${a} × ${b}`, value: a * b, kind: 'mul', x: a, y: b, key: `${Math.min(a, b)}×${Math.max(a, b)}` });
export const div = (n, d) => ({ label: `${n} ÷ ${d}`, value: n / d, kind: 'div', x: n, y: d, key: `${n}÷${d}` });
export const add = (a, b) => ({ label: `${a} + ${b}`, value: a + b, kind: 'add', x: a, y: b, key: `${Math.min(a, b)}+${Math.max(a, b)}` });
export const sub = (a, b) => ({ label: `${a} ${MINUS} ${b}`, value: a - b, kind: 'sub', x: a, y: b, key: `${a}${MINUS}${b}` });
export const num = (n) => ({ label: String(n), value: n, kind: 'num' });

export function tileFromFact(f) {
  if (f.op === 'mul') return mul(f.x, f.y);
  if (f.op === 'div') return div(f.x, f.y);
  if (f.op === 'add') return add(f.x, f.y);
  if (f.op === 'sub') return sub(f.x, f.y);
  return null;
}

const factorsOf = (t) => (t.kind === 'mul' ? [t.x, t.y] : t.kind === 'div' ? [t.y, t.x / t.y] : []);
const tableSide = (cfg) => cfg.mulSet || range(2, cfg.maxFactor);

function randMul(cfg) {
  for (let i = 0; i < 60; i++) {
    const a = pick(tableSide(cfg)), b = rand(2, cfg.mulB);
    if (a * b <= 100) return Math.random() < 0.5 ? mul(a, b) : mul(b, a);
  }
  return mul(2, 5);
}
function randDiv(cfg) {
  for (let i = 0; i < 60; i++) {
    const a = pick(tableSide(cfg)), b = rand(2, cfg.mulB);
    if (a * b <= 100) return Math.random() < 0.5 ? div(a * b, a) : div(a * b, b);
  }
  return div(10, 2);
}
/** A sum tile that equals v, or null if v is out of range for this tier. */
export function addTo(cfg, v) {
  if (v < 4 || v > cfg.addMax) return null;
  const lo = v > 30 ? 10 : 2;
  const a = rand(lo, v - 2);
  return Math.random() < 0.5 ? add(a, v - a) : add(v - a, a);
}
/** A subtraction tile whose answer is v, or null. */
export function subTo(cfg, v) {
  if (v < 1 || cfg.addMax - v < 2) return null;
  const y = rand(2, Math.max(2, Math.min(cfg.addMax <= 20 ? 12 : 50, cfg.addMax - v)));
  return v + y <= cfg.addMax ? sub(v + y, y) : null;
}
const randAdd = (cfg) => addTo(cfg, rand(5, cfg.addMax)) || add(3, 4);
const randSub = (cfg) => {
  const x = rand(6, cfg.addMax);
  return sub(x, rand(2, Math.max(2, Math.min(x - 2, cfg.addMax <= 20 ? 12 : 60))));
};

export function randomTile(cfg, ops = cfg.ops) {
  switch (pick(ops)) {
    case 'num': return num(rand(2, cfg.maxNum));
    case 'add': return randAdd(cfg);
    case 'sub': return randSub(cfg);
    case 'div': return randDiv(cfg);
    default: return randMul(cfg);
  }
}

// "6 × 4 = 24, and 24" or just "17"
const lead = (t) => (t.kind === 'num' ? `${t.value}` : `${t.label} = ${t.value}, and ${t.value}`);

function mulPairs(T, cfg) {
  const out = [];
  for (const a of tableSide(cfg)) {
    const b = T / a;
    if (Number.isInteger(b) && b >= 2 && b <= cfg.mulB) out.push([a, b]);
  }
  return out;
}
const divisorsOf = (T) => range(1, T).filter((d) => T % d === 0);

/** With some probability, choose a target that matches one of the player's practice facts. */
function weakTarget(ctx, kinds, valid) {
  const vals = (ctx.weak || []).filter((t) => kinds.includes(t.kind) && valid(t.value)).map((t) => t.value);
  return vals.length && Math.random() < 0.6 ? pick(vals) : null;
}

export const RULES = {
  multiples(cfg, ctx = {}) {
    let n = pick(cfg.multOf);
    const fs = (ctx.weak || []).flatMap(factorsOf).filter((v) => cfg.multOf.includes(v));
    if (fs.length && Math.random() < 0.5) n = pick(fs);
    const skip = cfg.grade === 2;
    return {
      id: 'multiples', word: skip ? 'COUNT' : 'MULTIPLE', kinds: ['num', 'add', 'sub', 'mul', 'div'],
      text: skip ? `Munch numbers you say counting by ${n}s` : `Munch MULTIPLES of ${n}`,
      hint: `Count by ${n}s: ${[1, 2, 3, 4, 5].map((k) => k * n).join(', ')} ...`,
      check: (t) => t.value % n === 0,
      why: (t) => (skip ? `${lead(t)} is not said when you count by ${n}s.` : `${lead(t)} is not a multiple of ${n}.`),
      gen: () => randomTile(cfg),
      genCorrect: () => {
        const op = pick(cfg.ops);
        if (op === 'num') { const k = Math.floor(cfg.maxNum / n); return k >= 1 ? num(n * rand(1, k)) : null; }
        if (op === 'mul') { const k = rand(2, cfg.mulB); return n * k <= 100 ? (Math.random() < 0.5 ? mul(n, k) : mul(k, n)) : null; }
        if (op === 'div') {
          const q = n * rand(1, Math.max(1, Math.floor(cfg.maxFactor / n))), d = rand(2, cfg.mulB);
          return q * d <= 100 ? div(q * d, d) : null;
        }
        const v = n * rand(1, Math.max(1, Math.floor(cfg.addMax / n)));
        return op === 'add' ? addTo(cfg, v) : subTo(cfg, v);
      },
    };
  },

  equals(cfg, ctx = {}) {
    const opts = cfg.equalsT.filter((T) => mulPairs(T, cfg).length >= 2);
    const T = weakTarget(ctx, ['mul', 'div'], (v) => opts.includes(v)) ?? pick(opts.length ? opts : [12]);
    const pairs = mulPairs(T, cfg).length ? mulPairs(T, cfg) : [[3, 4]];
    const useDiv = cfg.ops.includes('div');
    return {
      id: 'equals', word: 'EQUAL', kinds: ['mul', 'div'],
      text: `Munch facts that EQUAL ${T}`,
      hint: `Find every fact whose answer is ${T}. Like ${pairs[0][0]} × ${pairs[0][1]} = ${T}.`,
      check: (t) => t.value === T,
      why: (t) => `${t.label} = ${t.value}, not ${T}.`,
      gen: () => {
        if (Math.random() < 0.4) { // near-miss facts make kids really check
          const [a, b] = pick(pairs);
          const b2 = b + 1 <= cfg.mulB && Math.random() < 0.5 ? b + 1 : Math.max(2, b - 1);
          if (a * b2 <= 100) return Math.random() < 0.5 ? mul(a, b2) : mul(b2, a);
        }
        return randomTile(cfg, useDiv ? ['mul', 'mul', 'div'] : ['mul']);
      },
      genCorrect: () => {
        if (useDiv && T * 2 <= 100 && Math.random() < 0.3) {
          const d = rand(2, Math.min(10, Math.floor(100 / T)));
          return div(T * d, d);
        }
        const [a, b] = pick(pairs);
        return Math.random() < 0.5 ? mul(a, b) : mul(b, a);
      },
    };
  },

  sums(cfg, ctx = {}) {
    const opts = cfg.sumT.filter((v) => addTo(cfg, v));
    const T = weakTarget(ctx, ['add'], (v) => opts.includes(v)) ?? pick(opts.length ? opts : [10]);
    const ex = addTo(cfg, T) || add(4, 6);
    const delta = cfg.addMax > 20 ? [-10, -1, 1, 10] : [-2, -1, 1, 2];
    return {
      id: 'sums', word: 'SUM', kinds: ['add'],
      text: `Munch SUMS that EQUAL ${T}`,
      hint: `Add the two numbers. Like ${ex.label} = ${T}.`,
      check: (t) => t.value === T,
      why: (t) => `${t.label} = ${t.value}, not ${T}.`,
      gen: () => (Math.random() < 0.45 && addTo(cfg, T + pick(delta))) || randomTile(cfg, ['add']),
      genCorrect: () => addTo(cfg, T),
    };
  },

  differences(cfg, ctx = {}) {
    const opts = cfg.diffT.filter((v) => subTo(cfg, v));
    const T = weakTarget(ctx, ['sub'], (v) => opts.includes(v)) ?? pick(opts.length ? opts : [5]);
    const ex = subTo(cfg, T) || sub(9, 4);
    const delta = cfg.addMax > 20 ? [-10, -1, 1, 10] : [-2, -1, 1, 2];
    return {
      id: 'differences', word: 'DIFFERENCE', kinds: ['sub'],
      text: `Munch DIFFERENCES that EQUAL ${T}`,
      hint: `Take away to find the difference. Like ${ex.label} = ${T}.`,
      check: (t) => t.value === T,
      why: (t) => `${t.label} = ${t.value}, not ${T}.`,
      gen: () => (Math.random() < 0.45 && T + pick(delta) >= 1 && subTo(cfg, T + pick(delta))) || randomTile(cfg, ['sub']),
      genCorrect: () => subTo(cfg, T),
    };
  },

  parity(cfg) {
    const even = Math.random() < 0.6;
    const word = even ? 'EVEN' : 'ODD';
    const what = cfg.grade === 2 ? 'numbers' : 'products';
    return {
      id: 'parity', word, kinds: ['num', 'add', 'sub', 'mul'],
      text: `Munch ${word} ${what}`,
      hint: even ? 'EVEN numbers end in 0, 2, 4, 6 or 8.' : 'ODD numbers end in 1, 3, 5, 7 or 9.',
      check: (t) => (t.value % 2 === 0) === even,
      why: (t) => `${lead(t)} is ${t.value % 2 === 0 ? 'EVEN' : 'ODD'}.`,
      gen: () => randomTile(cfg, cfg.parityOps),
    };
  },

  quotient(cfg) {
    const q = rand(2, Math.min(cfg.mulB, 9));
    return {
      id: 'quotient', word: 'QUOTIENT', kinds: ['div'],
      text: `Munch QUOTIENTS of ${q}`,
      hint: `The QUOTIENT is the answer when you divide: ${q * 3} ÷ 3 = ${q}`,
      check: (t) => t.value === q,
      why: (t) => `${t.label} = ${t.value}. The quotient is ${t.value}, not ${q}.`,
      gen: () => randomTile(cfg, ['div']),
      genCorrect: () => {
        for (let i = 0; i < 20; i++) { const d = rand(2, cfg.maxFactor); if (q * d <= 100) return div(q * d, d); }
        return div(q * 2, 2);
      },
    };
  },

  factors(cfg) {
    const T = pick(cfg.factorT.length ? cfg.factorT : [12, 18, 20, 24]);
    const divs = divisorsOf(T).filter((d) => d <= 24);
    return {
      id: 'factors', word: 'FACTOR', kinds: ['num'],
      text: `Munch FACTORS of ${T}`,
      hint: `A FACTOR of ${T} divides ${T} with nothing left over.`,
      check: (t) => T % t.value === 0,
      why: (t) => `${T} ÷ ${t.value} has a remainder, so ${t.value} is not a factor of ${T}.`,
      gen: () => num(rand(2, 16)),
      genCorrect: () => num(pick(divs)),
    };
  },

  compare(cfg) {
    const greater = Math.random() < 0.5;
    const n = pick(cfg.compareN);
    const word = greater ? (cfg.grade === 2 ? 'MORE' : 'GREATER') : 'LESS';
    const phrase = greater ? (cfg.grade === 2 ? 'MORE' : 'GREATER') : 'LESS';
    return {
      id: 'compare', word, kinds: ['num', 'add', 'sub', 'mul'],
      text: `Munch answers ${phrase} than ${n}`,
      hint: greater ? `${phrase} than ${n} means bigger than ${n}.` : `LESS than ${n} means smaller than ${n}.`,
      check: (t) => (greater ? t.value > n : t.value < n),
      why: (t) => `${lead(t)} is ${t.value === n ? 'equal to' : greater ? 'not ' + phrase.toLowerCase() + ' than' : 'not less than'} ${n}.`,
      gen: () => randomTile(cfg, cfg.compareOps),
    };
  },
};

const MAX_WEAK_ON_BOARD = 4;

/**
 * Builds the tiles for one board: roughly a third are correct. "weak" is a list of the player's
 * practice facts; a few of them are swapped in (correct ones first so he can "beat" them).
 */
export function buildBoard(rule, count, cfg, weak = [], maxWeak = MAX_WEAK_ON_BOARD) {
  const nCorrect = rand(Math.round(count * 0.27), Math.round(count * 0.37));
  const seen = new Map();
  const draw = (want) => {
    const g = want && rule.genCorrect ? rule.genCorrect : rule.gen;
    let fallback = null;
    for (let i = 0; i < 400; i++) {
      const t = g();
      if (!t || !Number.isInteger(t.value) || t.value < 1 || t.value > 100 || rule.check(t) !== want) continue;
      if (!fallback) fallback = t;
      if (!seen.get(t.label) || i > 80) {
        seen.set(t.label, (seen.get(t.label) || 0) + 1);
        return t;
      }
    }
    return fallback;
  };
  const tiles = [];
  for (let i = 0; i < count; i++) {
    const want = i < nCorrect;
    const t = draw(want) || draw(!want) || num(rand(2, 30));
    tiles.push({ ...t, correct: rule.check(t) });
  }
  // safety net: a level must always have something to munch
  for (let tries = 0; tries < 60 && tiles.filter((t) => t.correct).length < 3; tries++) {
    const t = draw(true);
    const idx = tiles.findIndex((x) => !x.correct);
    if (t && idx >= 0) tiles[idx] = { ...t, correct: true };
  }
  for (let v = 1; v <= 100 && tiles.filter((t) => t.correct).length < 3; v++) {
    const t = num(v), idx = tiles.findIndex((x) => !x.correct);
    if (rule.check(t) && idx >= 0 && !tiles.some((x) => x.label === t.label)) tiles[idx] = { ...t, correct: true };
  }

  // light spaced repetition: mix in some of his practice facts
  const used = new Set(tiles.map((t) => t.label));
  const injected = new Set();
  const eligible = weak
    .filter((w) => cfg.ops.includes(w.kind) && (!rule.kinds || rule.kinds.includes(w.kind)) && Number.isInteger(w.value) && w.value >= 1 && w.value <= 100)
    .filter((w) => !((w.kind === 'add' || w.kind === 'sub') && w.x > cfg.addMax))
    .map((w) => ({ w, ok: rule.check(w) }))
    .sort((a, b) => Number(b.ok) - Number(a.ok));
  let n = 0;
  for (const { w, ok } of eligible) {
    if (n >= maxWeak) break;
    if (used.has(w.label)) continue;
    const idx = tiles.findIndex((t, i) => t.correct === ok && !injected.has(i));
    if (idx < 0) continue;
    tiles[idx] = { ...w, correct: ok, weak: true };
    injected.add(idx); used.add(w.label); n++;
  }
  return shuffle(tiles);
}

/**
 * A fresh tile to replace a wrong one. About 1 in 3 is a correct tile (so the board stays
 * interesting), and it avoids labels that are already on the board when it can.
 */
export function replacementTile(rule, cfg, avoidLabels = []) {
  const avoid = new Set(avoidLabels);
  const want = Math.random() < 0.35;
  let fallback = null;
  for (let i = 0; i < 300; i++) {
    const g = want && rule.genCorrect ? rule.genCorrect : rule.gen;
    const t = g();
    if (!t || !Number.isInteger(t.value) || t.value < 1 || t.value > 100) continue;
    if (rule.check(t) !== want && i < 150) continue;
    if (!fallback) fallback = t;
    if (!avoid.has(t.label)) return { ...t, correct: rule.check(t) };
  }
  if (fallback) return { ...fallback, correct: rule.check(fallback) };
  for (let v = 1; v <= 100; v++) { const t = num(v); if (!avoid.has(t.label)) return { ...t, correct: rule.check(t) }; }
  const t = num(1);
  return { ...t, correct: rule.check(t) };
}

/** "7 × 8 = 56" (or just "23" for a plain number tile): the answer to show after a wrong munch. */
export function answerLine(t) {
  return t.kind === 'num' ? `${t.value}` : `${t.label} = ${t.value}`;
}
