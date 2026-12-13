// Pure-logic tests (no browser): node scripts/logic-test.mjs  (or: npm run test:logic)
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const { TIERS, ADAPT } = await import('../src/config.js');
const { RULES, buildBoard, mul, sub } = await import('../src/logic/rules.js');
const { levelConfig, makeRule, effectiveRating, ratingAfterLevel, tierIndex } = await import('../src/logic/levels.js');
const P = await import('../src/logic/progress.js');
const { makeBonusQuestion, VOCAB, wordPool } = await import('../src/logic/vocab.js');

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL:', msg); } };

// 1. Every tier x every mission: valid boards, enough correct tiles, nothing outside 100
let boards = 0;
TIERS.forEach((tier, ti) => {
  const cfg = levelConfig(3, ti + 0.5);
  for (const id of tier.rules) {
    for (let n = 0; n < 150; n++) {
      const rule = RULES[id](cfg, { weak: [] });
      const tiles = buildBoard(rule, 30, cfg);
      boards++;
      ok(tiles.length === 30, id + ' tile count');
      const good = tiles.filter((t) => t.correct).length;
      ok(good >= 3 && good <= 20, tier.name + '/' + id + ' correct count ' + good);
      for (const t of tiles) {
        ok(Number.isInteger(t.value) && t.value >= 1 && t.value <= 100, tier.name + '/' + id + ' bad value ' + t.label);
        ok(rule.check(t) === t.correct, tier.name + '/' + id + ' correct flag mismatch ' + t.label);
        ok(cfg.ops.includes(t.kind) || (rule.kinds || []).includes(t.kind), tier.name + '/' + id + ' unexpected kind ' + t.kind);
        if (t.kind === 'mul') ok(t.x * t.y <= 100, 'product over 100 ' + t.label);
        if (t.kind === 'div') ok(t.x <= 100, 'dividend over 100 ' + t.label);
        if (t.kind === 'add') ok(t.value <= tier.addMax, 'sum over addMax ' + t.label);
        if (rule.text.length > 44) ok(false, 'mission text too long: ' + rule.text);
      }
    }
  }
});
console.log('boards checked:', boards);

// 2. Starter tier is 2nd grade: add/sub within 20, no multiply/divide, nothing above 20
{
  const cfg = levelConfig(1, 0);
  ok(cfg.tierName === 'Starter' && cfg.grade === 2, 'level 1 fresh = Starter / grade 2');
  let maxSeen = 0; const kinds = new Set();
  for (let n = 0; n < 300; n++) {
    const rule = makeRule(cfg, {});
    for (const t of buildBoard(rule, 30, cfg)) { maxSeen = Math.max(maxSeen, t.value, t.kind === 'add' ? t.x : 0, t.kind === 'sub' ? t.x : 0); kinds.add(t.kind); }
  }
  ok(maxSeen <= 20, 'Starter values within 20, saw ' + maxSeen);
  ok(!kinds.has('mul') && !kinds.has('div'), 'Starter has no mul/div: ' + [...kinds]);
  console.log('Starter kinds:', [...kinds].join(','), 'max value', maxSeen, 'enemies', cfg.patrol, 'drone(s) +', cfg.chase, 'chasers, drone step ms', cfg.patrolMs);
  const c5 = levelConfig(8, 5.5);
  ok(c5.patrolMs < cfg.patrolMs && c5.patrol > cfg.patrol && c5.chase > cfg.chase, 'later tiers have more/faster enemies');
}

// 3. Warm-up caps and jump limit
{
  const run = { level: 1, rating: 4.5, lastEff: 0 };
  ok(tierIndex(effectiveRating(run)) === 1, 'level 1 capped to Explorer for a high rating, got ' + effectiveRating(run));
  run.level = 2; run.lastEff = effectiveRating({ ...run, level: 1 });
  ok(effectiveRating(run) < 2, 'level 2 still 2nd grade, got ' + effectiveRating(run));
  run.level = 3; run.lastEff = 1.99;
  ok(effectiveRating(run) <= 1.99 + ADAPT.maxJump + 1e-9, 'jump limit');
  ok(effectiveRating({ level: 5, rating: 0.2, lastEff: 3 }) === 0.2, 'rating can drop straight away');
}

// 4. Rating moves: clean/fast up, deaths down
{
  const clean = ratingAfterLevel({ rating: 1, eff: 1, correct: 10, wrong: 0, hits: 0, seconds: 20, par: 80 });
  ok(clean.rating >= 2.1, 'clean+fast level raises rating by >=1.2, got ' + clean.delta);
  const slowClean = ratingAfterLevel({ rating: 1, eff: 1, correct: 10, wrong: 0, hits: 0, seconds: 70, par: 80 });
  ok(Math.abs(slowClean.delta - ADAPT.clean) < 1e-9, 'clean but slow = +' + ADAPT.clean);
  const rough = ratingAfterLevel({ rating: 3, eff: 3, correct: 10, wrong: 4, hits: 1, seconds: 60, par: 80 });
  ok(rough.delta < 0, 'a rough level lowers the rating');
  ok(ratingAfterLevel({ rating: 0, eff: 0, correct: 5, wrong: 5, hits: 2, seconds: 60, par: 80 }).rating === 0, 'rating floors at 0');
  ok(ratingAfterLevel({ rating: 5.9, eff: 5, correct: 10, wrong: 0, hits: 0, seconds: 5, par: 80 }).rating < 6, 'rating caps below tier count');
}

// 5. Practice facts: miss -> shows up in boards -> beaten after 2 clean munches
{
  P.resetProgress();
  const f = mul(7, 8);
  ok(!P.recordFact(mul(3, 4), true).beat && Object.keys(P.peekProgress().facts).length === 0, 'always-right facts are not stored');
  P.recordFact(f, false); P.recordFact(sub(13, 6), false); P.recordFact(mul(8, 7), false);
  ok(P.peekProgress().facts['7×8'].miss === 2, '7x8 and 8x7 are the same fact');
  ok(P.practiceNote().includes('7×8') && P.practiceNote().includes('13−6'), 'practice note lists facts: ' + P.practiceNote());
  const cfg = levelConfig(5, 4.5);
  let hits = 0, trials = 200;
  for (let n = 0; n < trials; n++) {
    const rule = RULES.equals(cfg, { weak: P.weakFacts(6) });
    const tiles = buildBoard(rule, 30, cfg, P.weakFacts(6));
    if (tiles.some((t) => t.key === '7×8')) hits++;
    ok(!tiles.some((t) => t.key === '13−6'), 'subtraction fact is not injected where it does not belong');
  }
  console.log('boards containing 7×8 when it is a practice fact: ' + hits + '/' + trials);
  ok(hits > trials * 0.5, '7x8 shows up often enough');
  ok(P.recordFact(f, true).beat === false, 'first right answer is not mastery yet');
  ok(P.recordFact(f, true).beat === true, 'second right answer beats the fact');
  ok(!P.practiceNote().includes('7×8'), 'beaten fact leaves the practice list');
  P.recordFact(f, false);
  ok(P.practiceNote().includes('7×8'), 'a new miss brings it back');
  // slow-but-right facts become practice facts too, and need fast answers to be beaten
  P.resetProgress(); P.recordFact(mul(6, 9), true, true);
  ok(P.practiceNote().includes('6×9'), 'slow fact is practiced');
  P.recordFact(mul(6, 9), true, false); ok(P.recordFact(mul(6, 9), true, false).beat, 'slow fact beaten with fast answers');
}

// 6. Mission choice leans toward missed types
{
  P.resetProgress();
  for (let i = 0; i < 8; i++) P.recordRule('quotient', false);
  for (let i = 0; i < 8; i++) P.recordRule('multiples', true);
  const w = P.ruleWeights();
  ok(w.quotient > 2.5 && w.multiples === 1, 'quotient weight high, multiples normal: ' + JSON.stringify(w));
  const cfg = levelConfig(6, 3.5);
  const counts = {};
  for (let i = 0; i < 1000; i++) { const id = makeRule(cfg, { weights: w }).id; counts[id] = (counts[id] || 0) + 1; }
  ok(counts.quotient > counts.parity * 1.5, 'quotient chosen more often: ' + JSON.stringify(counts));
}

// 7. Words: 2nd-grade early, 3rd-grade later; misses come back
{
  P.resetProgress();
  ok(wordPool(0).every((w) => VOCAB[w].grade === 2) && wordPool(3).every((w) => VOCAB[w].grade === 3), 'word pools by tier');
  for (let i = 0; i < 100; i++) {
    const q = makeBonusQuestion(i % 2 ? 'spelling' : 'meaning', { tier: 0, levelWord: 'SUM' });
    ok(q.choices.length === 3 && q.choices.includes(q.answer), 'bonus question shape');
    ok(q.choices.every((c) => VOCAB[c] || VOCAB[q.answer].wrong.includes(c)), 'bonus choices valid');
    if (q.title === 'WORD BONUS') ok(q.choices.every((c) => VOCAB[c].grade === 2), 'tier 0 meaning question uses grade 2 words: ' + q.choices);
  }
  P.recordWord('PRODUCT', false);
  ok(P.weakWords().includes('PRODUCT'), 'missed word is remembered');
  ok(makeBonusQuestion('spelling', { tier: 3, levelWord: 'FACTOR', weak: 'PRODUCT' }).answer === 'PRODUCT', 'weak word is asked');
  P.recordWord('PRODUCT', true); ok(P.recordWord('PRODUCT', true).beat, 'word beaten after 2 right');
  ok(P.weakWords().length === 0, 'beaten word leaves the list');
}

// 8. Persistence + reset
{
  P.resetProgress(); P.setStartRating(3.456);
  ok(P.reloadProgress().rating === 3.46 || P.getStartRating() === 3.46, 'rating saved: ' + P.getStartRating());
  P.resetProgress(); ok(P.getStartRating() === 0 && P.practiceNote() === '', 'reset clears everything');
}
console.log(fails ? 'LOGIC TESTS FAILED: ' + fails : 'LOGIC TESTS PASSED');
process.exit(fails ? 1 : 0);
