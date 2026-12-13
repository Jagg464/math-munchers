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
    remaining: inGame ? s.remaining : null, ease: inGame ? s.easeSteps : null, eff: inGame ? s.eff : null, bumps: inGame ? s.levelHits : null, card: inGame ? !!s.answerCard : null,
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
const calm = (page) => page.evaluate(() => { window.__mmGame.freezeUntil = 1e12; window.__mmGame.bumpGuardUntil = 1e12; }); // no enemy surprises while testing
async function clearLevel(page) {
  await calm(page);
  for (const cell of (await st(page)).cells.filter((c) => c.correct && !c.munched)) {
    if (!(await goTo(page, cell.c, cell.r))) break;
    await page.keyboard.press('Space'); await page.sleep(190);
  }
}
async function dismissCard(page, ms = 12000) { // wait for the wrong-answer card, then tap it away
  const t0 = Date.now();
  while (Date.now() - t0 < 4000 && !(await page.evaluate(() => !!window.__mmGame.answerCard))) await page.sleep(100);
  await page.sleep(450);
  const box = await page.locator('canvas').boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.2);
  while (Date.now() - t0 < ms && (await page.evaluate(() => !!window.__mmGame.answerCard))) await page.sleep(100);
  await page.sleep(300);
}
async function waitScene(page, key, ms = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if ((await st(page)).active.includes(key)) return true; await page.sleep(250); }
  return false;
}
async function wrongMunch(page) {
  const w = (await st(page)).cells.find((c) => !c.correct && !c.munched);
  await goTo(page, w.c, w.r);
  await page.evaluate(() => { window.__mmGame.freezeUntil = 1e12; window.__mmGame.bumpGuardUntil = 1e12; });
  await page.keyboard.press('Space'); await page.sleep(350);
  await dismissCard(page);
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

/* ===== C. high tier: enemy easing, bumps never kill, MENU ends the session ===== */
console.log('\n== C. high tier, bumps, menu ==');
{
  const page = await newPage();
  await page.goto(URL, { waitUntil: 'networkidle' });
  await seed(page, { ...blank, rating: 4.0, levels: 8 });
  await page.evaluate(() => {
    const run = { level: 7, score: 4000, totalCorrect: 40, totalWrong: 3, bestCombo: 8, rating: 5.0, startRating: 4, lastEff: 4.6, lastRule: null, beaten: [] };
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
  check(s.ease === 2 && s.enemies.length === n0 - 1, 'after 2 mistakes one enemy flies away (' + n0 + ' -> ' + s.enemies.length + ')');
  check(Math.abs(s.rating - 4.4) < 1e-6, 'rating dipped 0.3 per mistake: 5.0 -> ' + s.rating);
  // enemy bump: put an enemy on the ship
  const bump = await page.evaluate(() => {
    const g = window.__mmGame; const e = g.enemies[0];
    g.prevPos = { c: g.player.c, r: g.player.r };
    e.c = g.player.c; e.r = g.player.r; g.bumpGuardUntil = 0;
    const before = { rating: g.run.rating, bumps: g.levelHits };
    g.checkCollisions();
    return { before, after: { rating: g.run.rating, bumps: g.levelHits }, ended: g.ended, active: window.__mathMunchers.scene.getScenes(true).map((x) => x.scene.key) };
  });
  await page.sleep(400);
  s = await st(page);
  check(bump.after.bumps === bump.before.bumps + 1 && !bump.ended && s.active[0] === 'Game', 'an enemy bump does not end the game (bumps ' + bump.after.bumps + ')');
  check(bump.after.rating < bump.before.rating, 'an enemy bump eases the rating: ' + bump.before.rating.toFixed(2) + ' -> ' + bump.after.rating.toFixed(2));
  for (let i = 0; i < 6; i++) { await wrongMunch(page); }
  s = await st(page);
  check(s.active[0] === 'Game' && !s.ended, 'many mistakes never cause a game over');
  // MENU -> finish -> summary saves the high score
  const box = await page.locator('canvas').boundingBox(); const sc = box.width / 1024;
  await page.mouse.click(box.x + 661 * sc, box.y + 748 * sc); await page.sleep(500);
  await shot(page, '15-menu-finish-confirm');
  await page.mouse.click(box.x + (512 - 150) * sc, box.y + 460 * sc);
  check(await waitScene(page, 'GameOver'), 'MENU -> YES, FINISH shows the session summary');
  await page.sleep(1200);
  const best = await page.evaluate(() => localStorage.getItem('mathMunchers2.best'));
  check(Number(best) >= 4000, 'summary saved the high score (' + best + ')');
  await shot(page, '07-session-summary');
  const saved = (await progress(page)).rating;
  await page.keyboard.press('Enter');
  await waitScene(page, 'Game'); await page.sleep(800);
  const run = await page.evaluate(() => window.__mmGame.run);
  check(Math.abs(run.rating - saved) < 1e-6 && run.lives === undefined, 'play again starts at the saved rating ' + run.rating + ' and has no lives');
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


/* ===== G. stray munch: only MUNCH!/Space/Enter munch, never taps, swipes, holds ===== */
console.log('\n== G. stray munch checks ==');
{
  const page = await newPage({ viewport: { width: 1024, height: 800 }, hasTouch: true });
  await page.goto(URL, { waitUntil: 'networkidle' }); await page.sleep(1300);
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle' }); await page.sleep(1300);
  const box = await page.locator('canvas').boundingBox(); const sc = box.width / 1024;
  const X = (x) => box.x + x * sc, Y = (y) => box.y + y * sc;
  const cell = (c, r) => [X(62 + c * 150 + 75), Y(142 + r * 108 + 54)];
  const counts = () => page.evaluate(() => { const g = window.__mmGame; return { munches: g.run.totalCorrect + g.run.totalWrong, p: { ...g.player }, started: g.started, card: !!g.answerCard }; });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
  async function swipe(x1, y1, x2, y2, steps = 8) {
    await touch('touchStart', [[x1, y1]]);
    for (let i = 1; i <= steps; i++) { await touch('touchMove', [[x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps]]); await page.sleep(16); }
    await touch('touchEnd', []);
  }

  // hold Enter from the menu: starts the game and the level, must not munch
  await page.keyboard.press('Enter'); await page.sleep(1800); // menu -> level intro
  await page.keyboard.down('Space'); await page.sleep(1600);   // hold Space on the intro: starts the level, must not munch
  await page.keyboard.up('Space'); await page.sleep(400);
  let c = await counts();
  check(c.started && c.munches === 0, 'holding Space on the level intro starts the level without munching (munches ' + c.munches + ')');
  await calm(page);

  // tap own tile (touch)
  let [x, y] = cell(c.p.c, c.p.r);
  await touch('touchStart', [[x, y]]); await page.sleep(80); await touch('touchEnd', []); await page.sleep(300);
  let c2 = await counts();
  check(c2.munches === 0, 'touch tap on the ship\'s own tile does not munch');

  // tap a neighbour: moves only
  [x, y] = cell(c.p.c + 1, c.p.r);
  await touch('touchStart', [[x, y]]); await page.sleep(60); await touch('touchEnd', []); await page.sleep(300);
  c2 = await counts();
  check(c2.p.c === c.p.c + 1 && c2.munches === 0, 'touch tap on the next tile moves there and does not munch');

  // tap the tile it just moved to, again and again
  for (let i = 0; i < 3; i++) { await touch('touchStart', [[x, y]]); await page.sleep(60); await touch('touchEnd', []); await page.sleep(200); }
  c2 = await counts();
  check(c2.munches === 0, 'repeated taps on the current tile never munch');

  // swipes in 4 directions, including a swipe that starts on the current tile
  let [sx, sy] = cell(c2.p.c, c2.p.r);
  await swipe(sx, sy, sx + 120, sy); await page.sleep(300);
  [sx, sy] = cell((await counts()).p.c, (await counts()).p.r);
  await swipe(sx, sy, sx, sy + 110); await page.sleep(300);
  [sx, sy] = cell((await counts()).p.c, (await counts()).p.r);
  await swipe(sx, sy, sx - 120, sy); await page.sleep(300);
  // short swipe (< 40px) that ends on the current tile
  [sx, sy] = cell((await counts()).p.c, (await counts()).p.r);
  await swipe(sx - 10, sy, sx + 15, sy, 4); await page.sleep(300);
  // swipe out and back to the start
  await swipe(sx, sy, sx + 90, sy); await page.sleep(50);
  c2 = await counts();
  check(c2.munches === 0, 'swipes (incl. short ones and swipes starting on the current tile) never munch');

  // swipe that starts on the field and ends on the MUNCH! button
  [sx, sy] = cell(3, 4);
  await swipe(sx, sy, X(875), Y(748), 12); await page.sleep(300);
  c2 = await counts();
  check(c2.munches === 0, 'a swipe that ends on the MUNCH! button does not munch');

  // press MUNCH!, slide off, release elsewhere
  await touch('touchStart', [[X(875), Y(748)]]); await page.sleep(40);
  await touch('touchMove', [[X(800), Y(748)]]); await touch('touchMove', [[X(700), Y(600)]]); await page.sleep(40);
  await touch('touchEnd', []); await page.sleep(300);
  c2 = await counts();
  check(c2.munches === 0, 'pressing MUNCH! and sliding away does not munch');

  // two fingers: one on the current tile, one elsewhere
  [sx, sy] = cell(c2.p.c, c2.p.r);
  const [ox, oy] = cell(Math.min(5, c2.p.c + 1), Math.min(4, c2.p.r + 1));
  await touch('touchStart', [[sx, sy]]); await page.sleep(40);
  await touch('touchStart', [[sx, sy], [ox, oy]]); await page.sleep(40);
  await touch('touchEnd', [[ox, oy]]); await page.sleep(40);
  await touch('touchEnd', []); await page.sleep(300);
  c2 = await counts();
  check(c2.munches === 0, 'multi-touch on the field never munches');

  // long press on current tile
  [sx, sy] = cell(c2.p.c, c2.p.r);
  await touch('touchStart', [[sx, sy]]); await page.sleep(1500); await touch('touchEnd', []); await page.sleep(300);
  c2 = await counts();
  check(c2.munches === 0, 'long-pressing the current tile does not munch');

  // held Space: exactly one munch
  await page.keyboard.down('Space'); await page.sleep(1500); await page.keyboard.up('Space'); await page.sleep(300);
  c2 = await counts();
  check(c2.munches === 1, 'holding Space munches exactly once (munches ' + c2.munches + ')');
  if (c2.card) { await dismissCard(page); }

  // move to a tile that is not munched yet (re-munching an empty spot is not a munch)
  const freshTile = async () => {
    const s = await st(page);
    const cell = s.cells.find((c) => !c.munched && (c.c !== s.player.c || c.r !== s.player.r));
    if (cell) await goTo(page, cell.c, cell.r);
    await calm(page);
  };
  await freshTile();

  // held Enter: exactly one more
  await page.keyboard.down('Enter'); await page.sleep(1500); await page.keyboard.up('Enter'); await page.sleep(300);
  c2 = await counts();
  check(c2.munches === 2, 'holding Enter munches exactly once more (munches ' + c2.munches + ')');
  if (c2.card) { await dismissCard(page); }

  await freshTile();

  // deliberate tap on MUNCH!
  await touch('touchStart', [[X(875), Y(748)]]); await page.sleep(60); await touch('touchEnd', []); await page.sleep(300);
  c2 = await counts();
  check(c2.munches === 3, 'a tap on the MUNCH! button munches (munches ' + c2.munches + ')');
  if (c2.card) { await dismissCard(page); }
  await page.context().close();
}

/* ===== H. wrong answer: shows the answer, then replaces the tile; miss recorded ===== */
console.log('\n== H. wrong answer ==');
{
  const page = await newPage();
  await page.goto(URL, { waitUntil: 'networkidle' });
  await seed(page, { ...blank, rating: 3.0, levels: 5 });
  await page.evaluate(() => {
    const run = { level: 5, score: 0, totalCorrect: 0, totalWrong: 0, bestCombo: 0, rating: 3.0, startRating: 3.0, lastEff: 2.8, lastRule: null, beaten: [] };
    window.__mathMunchers.scene.getScenes(true).forEach((x) => x.scene.start('Game', { run }));
  });
  await page.sleep(1800); await page.keyboard.press('Space'); await page.sleep(500);
  await calm(page);
  const w = (await st(page)).cells.find((c) => !c.correct);
  await goTo(page, w.c, w.r);
  const remaining0 = (await st(page)).remaining;
  console.log('   remaining before wrong munch', remaining0);
  await page.keyboard.press('Space'); await page.sleep(700);
  const card = await page.evaluate(() => { const a = window.__mmGame.answerCard; return a ? a.c.list.filter((o) => o.text).map((o) => o.text) : null; });
  check(!!card && card[1].includes(String(w.value)), 'wrong munch shows the answer: ' + JSON.stringify(card && card[1]) + ' for tile ' + w.label);
  await shot(page, '14-wrong-answer-popup');
  const prog = await progress(page);
  check(w.key ? !!(prog.facts[w.key] && prog.facts[w.key].miss >= 1) : true, 'the miss is recorded for practice (' + (w.key || 'plain number tile') + ')');
  // movement is ignored while the card is up
  const pBefore = (await st(page)).player;
  await page.keyboard.press('ArrowRight'); await page.sleep(200);
  check(!!(await st(page)).card, 'the card stays up while reading');
  await page.keyboard.press('Space'); await page.sleep(700); // dismiss
  let s = await st(page);
  check(!s.card, 'a key press closes the card');
  const after = s.cells.find((c) => c.c === w.c && c.r === w.r);
  check(after.label !== w.label, 'the wrong tile is replaced by a new option: ' + w.label + ' -> ' + after.label);
  check(s.player.c === pBefore.c && s.player.r === pBefore.r, 'closing the card does not move or munch');
  const expected = remaining0 + (after.correct ? 1 : 0);
  check(s.remaining === expected, 'LEFT count stays correct after the replacement (' + remaining0 + ' -> ' + s.remaining + ', new tile correct: ' + after.correct + ')');
  // auto-dismiss after ~3 s
  const w2 = s.cells.find((c) => !c.correct && !c.munched);
  await goTo(page, w2.c, w2.r);
  await page.keyboard.press('Space'); await page.sleep(500);
  check(!!(await st(page)).card, 'second wrong munch shows the card again');
  await page.sleep(3400);
  s = await st(page);
  const after2 = s.cells.find((c) => c.c === w2.c && c.r === w2.r);
  check(!s.card && after2.label !== w2.label, 'the card closes by itself after about 3 s and the tile is replaced: ' + w2.label + ' -> ' + after2.label);
  await shot(page, '13-hud-no-lives');
  await page.context().close();
}

console.log('\nCONSOLE ERRORS:', errors.length ? errors : 'none');
console.log(fails ? fails + ' CHECK(S) FAILED' : 'ALL CHECKS PASSED');
await browser.close();
process.exit(fails || errors.length ? 1 : 0);
