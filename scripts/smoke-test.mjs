import { chromium } from 'playwright';
import { readdirSync, unlinkSync } from 'node:fs';
const URL = process.env.URL || 'http://localhost:5173/';
const OUT = process.env.OUT || '/workspace/math-munchers/screenshots-test';
for (const f of readdirSync(OUT)) if (f.endsWith('.png')) unlinkSync(OUT + '/' + f);
const errors = [];
let fails = 0;
const check = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.sleep = (ms) => page.waitForTimeout(ms);
  return page;
}
const st = (page) => page.evaluate(() => {
  const g = window.__mathMunchers, s = window.__mmGame;
  const active = g.scene.getScenes(true).map((x) => x.scene.key);
  const inGame = active.includes('Game');
  return {
    active, started: inGame && s.started, ended: inGame && s.ended, player: inGame ? s.player : null,
    rating: inGame ? s.run.rating : null, lives: inGame ? s.run.lives : null, level: inGame ? s.run.level : null,
    remaining: inGame ? s.remaining : null, ease: inGame ? s.easeSteps : null, eff: inGame ? s.eff : null,
    tier: inGame ? s.cfg.tierName : null, grade: inGame ? s.cfg.grade : null, rule: inGame ? s.rule.text : null, ruleId: inGame ? s.rule.id : null,
    enemies: inGame ? s.enemies.map((e) => ({ type: e.type, delay: e.timer ? e.timer.delay : null, base: e.baseDelay })) : [],
    cells: inGame ? s.cells.map((c) => ({ c: c.c, r: c.r, correct: c.correct, munched: c.munched, label: c.tile.label, kind: c.tile.kind, key: c.tile.key, value: c.tile.value, x: c.tile.x, y: c.tile.y })) : [],
  };
});
const progress = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('mathMunchers2.progress.v1') || 'null'));
async function goTo(page, c, r) {
  for (let i = 0; i < 24; i++) {
    const s = await st(page);
    if (s.ended || !s.player) return false;
    const dc = c - s.player.c, dr = r - s.player.r;
    if (!dc && !dr) return true;
    await page.keyboard.press(dc ? (dc > 0 ? 'ArrowRight' : 'ArrowLeft') : (dr > 0 ? 'ArrowDown' : 'ArrowUp'));
    await page.sleep(165);
  }
  return false;
}
const calm = (page) => page.evaluate(() => { window.__mmGame.freezeUntil = 1e12; window.__mmGame.invulnUntil = 1e12; }); // no enemy surprises while testing
async function clearLevel(page) {
  await calm(page);
  for (const cell of (await st(page)).cells.filter((c) => c.correct && !c.munched)) {
    if (!(await goTo(page, cell.c, cell.r))) break;
    await page.keyboard.press('Space'); await page.sleep(190);
  }
}
async function waitScene(page, key, ms = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if ((await st(page)).active.includes(key)) return true; await page.sleep(250); }
  return false;
}
async function wrongMunch(page) {
  const w = (await st(page)).cells.find((c) => !c.correct && !c.munched);
  await goTo(page, w.c, w.r);
  await page.evaluate(() => { window.__mmGame.freezeUntil = 1e12; window.__mmGame.invulnUntil = 0; });
  await page.keyboard.press('Space'); await page.sleep(350);
  return w;
}
async function startGame(page) {
  await page.keyboard.press('Enter'); await page.sleep(1700);
  await page.keyboard.press('Space'); await page.sleep(500);
}
async function seed(page, obj) {
  await page.evaluate((o) => localStorage.setItem('mathMunchers2.progress.v1', JSON.stringify(o)), obj);
  await page.reload({ waitUntil: 'networkidle' }); await page.sleep(1300);
}
const blank = { v: 1, rating: 0, levels: 0, beaten: 0, facts: {}, rules: {}, words: {} };
const shot = (page, name) => page.screenshot({ path: OUT + '/' + name + '.png' });

/* ===== A. brand-new player: 2nd-grade start, clean level raises difficulty ===== */
console.log('\n== A. new player ==');
{
  const page = await newPage();
  await page.goto(URL, { waitUntil: 'networkidle' }); await page.sleep(1500);
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await page.sleep(1300);
  check((await st(page)).active[0] === 'Start', 'start screen loads');
  await shot(page, '01-start-screen');
  await page.keyboard.press('Enter'); await page.sleep(1700);
  let s = await st(page);
  await shot(page, '02-level1-intro');
  check(s.tier === 'Starter' && s.grade === 2, 'level 1 is Starter / 2nd grade (' + s.tier + ', rule: ' + s.rule + ')');
  const kinds = new Set(s.cells.map((c) => c.kind));
  check(![...kinds].some((k) => k === 'mul' || k === 'div'), 'level 1 has no multiply/divide tiles (kinds: ' + [...kinds] + ')');
  check(Math.max(...s.cells.map((c) => c.value), ...s.cells.filter((c) => c.x).map((c) => c.x)) <= 20, 'level 1 numbers all within 20');
  check(s.enemies.length === 1 && s.enemies[0].type === 'drone', 'level 1 has a single drone');
  await page.keyboard.press('Space'); await page.sleep(500);
  s = await st(page);
  check(s.enemies[0].delay >= 1900, 'level 1 drone is slow (steps every ' + s.enemies[0].delay + ' ms)');
  console.log('   level-1 tiles: ' + s.cells.slice(0, 8).map((c) => c.label).join(' | '));
  await calm(page);
  await page.waitForTimeout(150);
  await shot(page, '03-level1-2nd-grade-gameplay');
  const r0 = s.rating;
  await clearLevel(page); await waitScene(page, 'LevelComplete');
  s = await st(page);
  check(s.active[0] === 'LevelComplete', 'level 1 cleared');
  const lc = await page.evaluate(() => { const l = window.__mathMunchers.scene.getScene('LevelComplete'); return { rating: l.run.rating, word: l.summary.word, wrong: l.summary.wrong }; });
  check(lc.wrong === 0 && lc.rating >= r0 + 0.9, 'clean level RAISED the rating: ' + r0 + ' -> ' + lc.rating);
  const p = await progress(page);
  check(p && p.rating < lc.rating && p.rating >= 0, 'saved start rating is a bit lower (' + (p && p.rating) + ') than where it ended (' + lc.rating + ')');
  await page.sleep(300); await shot(page, '05-level-complete');
  await page.keyboard.press('Enter'); await page.sleep(1700);
  s = await st(page);
  check(s.level === 2 && s.grade === 2 && s.tier === 'Explorer', 'level 2 is still 2nd grade, one step up (' + s.tier + ': ' + s.rule + ')');
  console.log('   level-2 tiles: ' + s.cells.slice(0, 8).map((c) => c.label).join(' | '));
  check(s.cells.every((c) => c.kind !== 'div') && s.cells.filter((c) => c.kind === 'mul').every((c) => [2, 5, 10].includes(c.x) || [2, 5, 10].includes(c.y)), 'level 2 only has tiny x2/x5/x10 facts');
  await page.keyboard.press('Space'); await page.sleep(500);
  await clearLevel(page); await page.sleep(2700);
  await page.keyboard.press('Enter'); await page.sleep(900); // bonus round after level 2
  const q = await page.evaluate(() => { const l = window.__mathMunchers.scene.getScene('LevelComplete'); return l.q; });
  console.log('   bonus: ' + q.title + ' | ' + q.question + ' | ' + q.choices.join(', '));
  const easy = ['SUM', 'ADD', 'MORE', 'LESS', 'TOTAL', 'DIFFERENCE', 'SUBTRACT', 'COUNT', 'EQUAL', 'EVEN', 'ODD'];
  check(easy.includes(q.answer) && (q.title !== 'WORD BONUS' || q.choices.every((c) => easy.includes(c))), 'early bonus uses 2nd-grade words (' + q.answer + ')');
  await shot(page, '06-bonus-question');
  await page.keyboard.press('Digit' + (q.choices.indexOf(q.answer) + 1)); await page.sleep(900);
  await page.keyboard.press('Enter'); await page.sleep(1800);
  s = await st(page);
  check(s.level === 3 && s.grade === 3, 'level 3 moves up to 3rd-grade content (' + s.tier + ': ' + s.rule + ')');
  console.log('   level-3 tiles: ' + s.cells.slice(0, 8).map((c) => c.label).join(' | '));
  await page.keyboard.press('Space'); await page.sleep(500);
  await shot(page, '12-level3-3rd-grade');
  await page.context().close();
}

/* ===== B. returning player: warm-up cap, wrong munch eases things down ===== */
console.log('\n== B. returning player, mistakes ==');
{
  const page = await newPage();
  await page.goto(URL, { waitUntil: 'networkidle' });
  await seed(page, { ...blank, rating: 3.2, levels: 5 });
  await startGame(page);
  let s = await st(page);
  check(s.level === 1 && s.eff <= 1.0 && s.grade === 2, 'rating 3.2 still starts level 1 gently (' + s.tier + ', eff ' + s.eff + ')');
  await calm(page);
  const r0 = s.rating, d0 = s.enemies[0].delay;
  const w = await wrongMunch(page);
  s = await st(page);
  check(Math.abs(r0 - s.rating - 0.3) < 1e-6, 'a wrong munch lowers the rating immediately: ' + r0 + ' -> ' + s.rating);
  check(s.ease === 1 && s.enemies[0].delay > d0, 'enemies slow down after a lost ship: ' + d0 + ' -> ' + s.enemies[0].delay + ' ms');
  await shot(page, '04-wrong-explanation');
  const fact = (await progress(page)).rules;
  check(Object.values(fact).some((r) => r.wrong === 1), 'mission-type miss recorded');
  await clearLevel(page); await page.sleep(2700);
  const lc = await page.evaluate(() => { const l = window.__mathMunchers.scene.getScene('LevelComplete'); return l.run.rating; });
  console.log('   rating after a level with one mistake: ' + s.rating + ' -> ' + lc);
  check(lc < r0 + 0.5, 'a level with a mistake does not ramp up like a clean one');
  await page.context().close();
}

/* ===== C. high tier: enemy count eases, game over restarts lower ===== */
console.log('\n== C. high tier, deaths ==');
{
  const page = await newPage();
  await page.goto(URL, { waitUntil: 'networkidle' });
  await seed(page, { ...blank, rating: 4.0, levels: 8 });
  await page.evaluate(() => {
    const run = { level: 7, score: 4000, lives: 4, totalCorrect: 40, totalWrong: 3, bestCombo: 8, rating: 5.0, startRating: 4, lastEff: 4.6, lastRule: null, beaten: [] };
    window.__mathMunchers.scene.getScenes(true).forEach((x) => x.scene.start('Game', { run }));
  });
  await page.sleep(1800); await page.keyboard.press('Space'); await page.sleep(500);
  let s = await st(page);
  const n0 = s.enemies.length;
  check(s.tier === 'Legend' || s.tier === 'Captain', 'high rating gives a stretch tier (' + s.tier + ', ' + s.rule + ')');
  check(n0 >= 4, 'more enemies at high rating (' + n0 + ')');
  await calm(page);
  await wrongMunch(page); await wrongMunch(page);
  s = await st(page);
  check(s.ease === 2 && s.enemies.length === n0 - 1, 'after 2 lost ships one enemy flies away (' + n0 + ' -> ' + s.enemies.length + ')');
  check(Math.abs(s.rating - 4.4) < 1e-6, 'rating dipped 0.3 per lost ship: 5.0 -> ' + s.rating);
  const dying = await page.evaluate(() => { window.__mmGame.run.lives = 1; return window.__mmGame.run.rating; });
  await wrongMunch(page);
  check(await waitScene(page, 'GameOver'), 'game over reached');
  const saved = (await progress(page)).rating;
  check(saved < dying - 0.9, 'next game starts lower: died at rating ' + (dying - 0.3).toFixed(2) + ', saved ' + saved);
  await page.sleep(500); await shot(page, '07-game-over');
  await page.keyboard.press('Enter');
  await waitScene(page, 'Game'); await page.sleep(800);
  const run = await page.evaluate(() => window.__mmGame.run);
  check(Math.abs(run.rating - saved) < 1e-6 && run.lives === 4, 'play again starts at the saved lower rating ' + run.rating + ' with 4 ships');
  await page.context().close();
}

/* ===== D. weak facts come back, and beating one shows a message ===== */
console.log('\n== D. practice facts ==');
{
  const page = await newPage();
  await page.goto(URL, { waitUntil: 'networkidle' });
  const facts = { '7×8': { op: 'mul', x: 7, y: 8, seen: 3, miss: 3, slow: 0, box: 1, mastered: false }, '56÷7': { op: 'div', x: 56, y: 7, seen: 2, miss: 2, slow: 0, box: 0, mastered: false } };
  await seed(page, { ...blank, rating: 4.5, levels: 6, facts });
  let found = null, tries = 0;
  for (; tries < 12 && !found; tries++) {
    await page.evaluate((i) => {
      const run = { level: 6, score: 0, lives: 4, totalCorrect: 0, totalWrong: 0, bestCombo: 0, rating: 4.5, startRating: 4.5, lastEff: 4.0, lastRule: null, beaten: [] };
      window.__mathMunchers.scene.getScenes(true).forEach((x) => x.scene.start('Game', { run }));
    }, tries);
    await page.sleep(1600);
    const s = await st(page);
    found = s.cells.find((c) => c.key === '7×8' && c.correct);
    if (found) console.log('   board with practice fact after ' + (tries + 1) + ' tries; mission: ' + s.rule + '; also has 56÷7: ' + s.cells.some((c) => c.key === '56÷7'));
  }
  check(!!found, '7×8 (a practice fact) appears as a correct tile on a board');
  await page.keyboard.press('Space'); await page.sleep(500);
  await calm(page);
  await goTo(page, found.c, found.r);
  await page.keyboard.press('Space'); await page.sleep(220);
  const msg = await page.evaluate(() => window.__mmGame.children.list.filter((o) => o.text && o.text.includes('You beat')).map((o) => o.text));
  check(msg.length === 1 && msg[0].includes('7×8'), 'encouraging message shown: ' + JSON.stringify(msg));
  await shot(page, '09-beat-message');
  const p = await progress(page);
  check(p.facts['7×8'].mastered === true && p.beaten === 1, '7×8 marked as beaten in storage');
  await page.context().close();
}

/* ===== E. start screen practice note + parent reset ===== */
console.log('\n== E. practice note and reset ==');
{
  const page = await newPage();
  await page.goto(URL, { waitUntil: 'networkidle' });
  const facts = { '7×8': { op: 'mul', x: 7, y: 8, seen: 3, miss: 3, slow: 0, box: 0, mastered: false }, '56÷7': { op: 'div', x: 56, y: 7, seen: 2, miss: 2, slow: 0, box: 0, mastered: false }, '13−6': { op: 'sub', x: 13, y: 6, seen: 2, miss: 1, slow: 0, box: 0, mastered: false } };
  await seed(page, { ...blank, rating: 2.5, levels: 4, facts });
  await shot(page, '10-start-practice-spots');
  const box = await page.locator('canvas').boundingBox(); const sc = box.width / 1024;
  const click = (x, y) => page.mouse.click(box.x + x * sc, box.y + y * sc);
  await click(924, 750); await page.sleep(500);
  await shot(page, '11-reset-confirm');
  await click(672, 490); await page.sleep(400);
  check((await progress(page)).rating === 2.5, 'CANCEL keeps progress');
  await click(924, 750); await page.sleep(400);
  await click(352, 490); await page.sleep(900);
  const p = await progress(page);
  check(p.rating === 0 && Object.keys(p.facts).length === 0, 'YES, RESET clears rank and practice facts');
  check((await st(page)).active[0] === 'Start', 'back on start screen after reset');
  await page.context().close();
}

/* ===== F. tablet portrait, touch ===== */
console.log('\n== F. tablet portrait ==');
{
  const page = await newPage({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });
  await page.goto(URL, { waitUntil: 'networkidle' }); await page.sleep(1200);
  const box = await page.locator('canvas').boundingBox(); const sc = box.width / 1024;
  await page.touchscreen.tap(box.x + 512 * sc, box.y + 470 * sc); await page.sleep(1700);
  await page.touchscreen.tap(box.x + 512 * sc, box.y + 400 * sc); await page.sleep(600);
  const before = (await st(page)).player;
  await page.touchscreen.tap(box.x + 250 * sc, box.y + 748 * sc); await page.sleep(300);
  const after = (await st(page)).player;
  check(before.r === 0 && after.r === 1, 'touch: D-pad moves the ship');
  await shot(page, '08-tablet-portrait');
  await page.context().close();
}

console.log('\nCONSOLE ERRORS:', errors.length ? errors : 'none');
console.log(fails ? fails + ' CHECK(S) FAILED' : 'ALL CHECKS PASSED');
await browser.close();
process.exit(fails || errors.length ? 1 : 0);
