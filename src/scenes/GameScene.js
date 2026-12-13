import Phaser from 'phaser';
import { W, H, GRID, START_LIVES, MAX_LIVES, ADAPT, ENEMY, TIERS } from '../config.js';
import { levelConfig, makeRule, effectiveRating, ratingAfterLevel, tierIndex, clampRating } from '../logic/levels.js';
import { buildBoard, shuffle, pick } from '../logic/rules.js';
import { getStartRating, setStartRating, recordFact, recordRule, weakFacts, ruleWeights, noteLevelDone } from '../logic/progress.js';
import { Starfield } from '../ui/Starfield.js';
import { txt, panel, makeButton } from '../ui/ui.js';
import { ROCK_COUNT } from '../ui/textures.js';
import { sfx } from '../audio.js';

const ANGLE = { '0,-1': 0, '1,0': 90, '0,1': 180, '-1,0': -90 };
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SHIP_OFFSET = { x: 50, y: 30 }; // ship rides on the corner so the number stays readable

export function newRun() {
  const rating = getStartRating(); // saved from the last game (a bit lower than where it ended)
  return {
    level: 1, score: 0, lives: START_LIVES, totalCorrect: 0, totalWrong: 0, bestCombo: 0,
    rating, startRating: rating, lastEff: 0, lastRule: null, beaten: [],
  };
}

export default class GameScene extends Phaser.Scene {
  constructor() { super('Game'); }

  init(data) {
    this.run = data && data.run ? { ...data.run } : newRun();
  }

  create() {
    // difficulty for this level comes from the (adaptive) skill rating
    this.eff = effectiveRating(this.run);
    this.run.lastEff = this.eff;
    this.cfg = levelConfig(this.run.level, this.eff);
    const weak = weakFacts(6); // facts he is still practicing
    this.rule = makeRule(this.cfg, { lastRule: this.run.lastRule, weights: ruleWeights(), weak });
    this.run.lastRule = this.rule.id;
    const tiles = buildBoard(this.rule, GRID.cols * GRID.rows, this.cfg, weak, ADAPT.weakPerBoard);
    this.tierBefore = tierIndex(this.run.rating);
    this.levelLost = 0;
    this.levelHits = 0;
    this.easeSteps = 0;
    this.beatenNow = [];
    this.lastMunchAt = 0;
    this.stepsSince = 0;
    this.remaining = tiles.filter((t) => t.correct).length;
    this.levelCorrect = 0;
    this.levelWrong = 0;
    this.combo = 0;
    this.elapsed = 0;
    this.started = false;
    this.paused = false;
    this.ended = false;
    this.moving = false;
    this.invulnUntil = 0;
    this.freezeUntil = 0;
    this.enemies = [];
    // scene objects are reused between levels, so reset every per-level field
    this.intro = null;
    this.introClosing = false;
    this.explain = null;
    this.pauseOverlay = null;
    this.down = null;
    this.lastTb = null;

    this.starfield = new Starfield(this);
    this.cameras.main.fadeIn(250);
    this.createGrid(tiles);
    this.createPlayer();
    this.createEnemies();
    this.createHud();
    this.createControls();
    this.createFx();
    this.setupInput();
    this.updateHud();
    this.showIntro();
    window.__mmGame = this; // test hook
  }

  // ---------- helpers ----------
  cellPos(c, r) {
    return { x: GRID.x0 + c * GRID.cw + GRID.cw / 2, y: GRID.y0 + r * GRID.ch + GRID.ch / 2 };
  }
  cellAt(c, r) { return this.cells[r * GRID.cols + c]; }
  inBounds(c, r) { return c >= 0 && r >= 0 && c < GRID.cols && r < GRID.rows; }
  inGrid(x, y) {
    return x >= GRID.x0 && y >= GRID.y0 && x < GRID.x0 + GRID.cols * GRID.cw && y < GRID.y0 + GRID.rows * GRID.ch;
  }
  canAct() { return this.started && !this.paused && !this.ended; }

  // ---------- build ----------
  createGrid(tiles) {
    const gw = GRID.cols * GRID.cw, gh = GRID.rows * GRID.ch;
    const g = this.add.graphics();
    g.fillStyle(0x0d0a2b, 0.5); g.fillRoundedRect(GRID.x0 - 8, GRID.y0 - 6, gw + 16, gh + 12, 22);
    g.lineStyle(2, 0x6f5cff, 0.55); g.strokeRoundedRect(GRID.x0 - 8, GRID.y0 - 6, gw + 16, gh + 12, 22);
    g.lineStyle(1, 0x8a7dff, 0.16);
    for (let c = 1; c < GRID.cols; c++) g.lineBetween(GRID.x0 + c * GRID.cw, GRID.y0, GRID.x0 + c * GRID.cw, GRID.y0 + gh);
    for (let r = 1; r < GRID.rows; r++) g.lineBetween(GRID.x0, GRID.y0 + r * GRID.ch, GRID.x0 + gw, GRID.y0 + r * GRID.ch);

    this.cells = [];
    let i = 0;
    for (let r = 0; r < GRID.rows; r++) {
      for (let c = 0; c < GRID.cols; c++) {
        const tile = tiles[i++];
        const { x, y } = this.cellPos(c, r);
        const rock = this.add.image(0, 0, 'rock' + ((c * 3 + r * 5 + this.run.level) % ROCK_COUNT));
        const len = tile.label.length;
        const label = txt(this, 0, 0, tile.label, len >= 8 ? 27 : len >= 6 ? 31 : 38, '#ffffff', { strokeThickness: 7 });
        const cont = this.add.container(x, y, [rock, label]).setScale(0);
        this.tweens.add({ targets: cont, scale: 1, duration: 380, delay: (r * GRID.cols + c) * 18, ease: 'Back.Out' });
        this.tweens.add({ targets: rock, angle: { from: -2.5, to: 2.5 }, duration: 1700 + Math.random() * 1300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
        this.cells.push({ c, r, tile, correct: tile.correct, munched: false, cont, rock, label });
      }
    }
  }

  createPlayer() {
    this.player = { c: 0, r: 0 };
    const { x, y } = this.cellPos(0, 0);
    // selection frame around the current rock
    const fg = this.add.graphics();
    fg.lineStyle(5, 0x4cc9f0, 1); fg.strokeRoundedRect(-GRID.cw / 2 + 3, -GRID.ch / 2 + 3, GRID.cw - 6, GRID.ch - 6, 22);
    fg.lineStyle(2, 0xffffff, 0.9); fg.strokeRoundedRect(-GRID.cw / 2 + 8, -GRID.ch / 2 + 8, GRID.cw - 16, GRID.ch - 16, 18);
    this.frame = this.add.container(x, y, [fg]).setDepth(12);
    this.tweens.add({ targets: fg, alpha: 0.45, duration: 500, yoyo: true, repeat: -1 });

    const glow = this.add.image(0, 0, 'glow').setTint(0x4cc9f0).setScale(1.3).setBlendMode(Phaser.BlendModes.ADD);
    this.shipImg = this.add.image(0, 0, 'ship').setScale(0.5);
    this.shipBody = this.add.container(0, 0, [glow, this.shipImg]);
    this.ship = this.add.container(x + SHIP_OFFSET.x, y + SHIP_OFFSET.y, [this.shipBody]).setDepth(20);
    this.tweens.add({ targets: this.shipBody, y: -4, duration: 550, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  createEnemies() {
    const spots = shuffle(this.cells.filter((cl) => Math.abs(cl.c - this.player.c) + Math.abs(cl.r - this.player.r) >= 3));
    const make = (type) => {
      const spot = spots.pop();
      if (!spot) return;
      const { x, y } = this.cellPos(spot.c, spot.r);
      const img = this.add.image(0, 0, type).setScale(type === 'drone' ? 0.82 : 0.86);
      const cont = this.add.container(x, y, [img]).setDepth(15).setAlpha(0).setScale(0.2);
      this.tweens.add({ targets: cont, alpha: 1, scale: 1, duration: 500, delay: 400, ease: 'Back.Out' });
      this.tweens.add({ targets: img, y: -5, duration: 420 + Math.random() * 200, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      const dir = pick(DIRS);
      this.enemies.push({ type, c: spot.c, r: spot.r, dir, cont, img, timer: null });
    };
    for (let i = 0; i < this.cfg.patrol; i++) make('drone');
    for (let i = 0; i < this.cfg.chase; i++) make('alien');
  }

  createHud() {
    const g = this.add.graphics().setDepth(30);
    g.fillStyle(0x140c3d, 0.88); g.fillRoundedRect(12, 8, W - 24, 52, 16);
    g.lineStyle(2, 0x7b6cff, 0.8); g.strokeRoundedRect(12, 8, W - 24, 52, 16);
    // mission banner
    g.fillStyle(0x000000, 0.35); g.fillRoundedRect(66, 74, 892, 60, 18);
    g.fillStyle(0xffd23f, 1); g.fillRoundedRect(62, 68, 900, 60, 18);
    g.fillStyle(0xffffff, 0.3); g.fillRoundedRect(72, 72, 880, 20, 10);
    g.lineStyle(4, 0x1b1033, 1); g.strokeRoundedRect(62, 68, 900, 60, 18);

    const d = (o) => o.setDepth(31);
    this.levelText = d(txt(this, 26, 34, '', 24, '#7bdff2').setOrigin(0, 0.5));
    this.scoreText = d(txt(this, 150, 34, '', 24, '#ffffff').setOrigin(0, 0.5));
    this.comboText = d(txt(this, 360, 34, '', 24, '#ffd23f').setOrigin(0, 0.5));
    this.timeText = d(txt(this, 590, 34, '', 22, '#80ffdb').setOrigin(0, 0.5));
    d(txt(this, 762, 34, 'SHIPS', 20, '#b8b5ff').setOrigin(0, 0.5));
    this.lifeIcons = [];
    for (let i = 0; i < MAX_LIVES; i++) this.lifeIcons.push(d(this.add.image(852 + i * 26, 34, 'ship').setScale(0.28)));

    d(txt(this, 76, 98, 'MISSION', 18, '#ffffff', { strokeThickness: 4 }).setOrigin(0, 0.5));
    const rl = this.rule.text.length; // long missions get a smaller font so they never touch the side labels
    this.ruleText = d(txt(this, W / 2, 98, this.rule.text, rl <= 26 ? 34 : rl <= 32 ? 29 : 26, '#1b1033', { stroke: '#ffffff', strokeThickness: 2 }));
    this.leftText = d(txt(this, 948, 98, '', 20, '#ffffff', { strokeThickness: 4 }).setOrigin(1, 0.5));
  }

  createControls() {
    const y = 748;
    const g = this.add.graphics();
    g.fillStyle(0x140c3d, 0.75); g.fillRoundedRect(12, 694, W - 24, 100, 20);
    const pad = [['◀', -1, 0, 70], ['▲', 0, -1, 160], ['▼', 0, 1, 250], ['▶', 1, 0, 340]];
    pad.forEach(([s, dc, dr, x]) => makeButton(this, x, y, 80, 76, s, () => this.tryMove(dc, dr), { color: 0x4361ee, fontSize: 34, silent: true }));
    this.pauseBtn = makeButton(this, 520, y, 120, 64, 'PAUSE', () => this.togglePause(), { color: 0x7b2cbf, fontSize: 24 });
    this.soundBtn = makeButton(this, 660, y, 120, 64, '', () => { sfx.toggleMute(); this.refreshSound(); }, { color: 0x7b2cbf, fontSize: 22, silent: true });
    this.refreshSound();
    makeButton(this, 875, y, 230, 80, 'MUNCH!', () => this.munch(), { color: 0xff6b35, fontSize: 38, silent: true });
  }

  refreshSound() { this.soundBtn.setLabel(sfx.isMuted() ? 'SOUND OFF' : 'SOUND ON'); }

  createFx() {
    this.sparks = this.add.particles(0, 0, 'spark', {
      speed: { min: 120, max: 380 }, angle: { min: 0, max: 360 }, lifespan: { min: 400, max: 800 },
      scale: { start: 1, end: 0 }, alpha: { start: 1, end: 0 }, blendMode: 'ADD',
      tint: [0xffe066, 0xff6b6b, 0x4cc9f0, 0x80ffdb, 0xffffff], emitting: false,
    }).setDepth(25);
    this.starBits = this.add.particles(0, 0, 'star', {
      speed: { min: 90, max: 280 }, angle: { min: 200, max: 340 }, lifespan: 900, gravityY: 420,
      scale: { start: 0.9, end: 0.1 }, rotate: { start: 0, end: 360 },
      tint: [0xffd23f, 0xff70a6, 0x4cc9f0, 0x9ef01a], emitting: false,
    }).setDepth(26);
  }

  setupInput() {
    const kb = this.input.keyboard;
    kb.addCapture('UP,DOWN,LEFT,RIGHT,SPACE,W,A,S,D');
    kb.on('keydown', (e) => {
      if (!this.started && !this.ended) {
        if (['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) this.beginLevel();
        return;
      }
      switch (e.code) {
        case 'ArrowUp': case 'KeyW': this.tryMove(0, -1); break;
        case 'ArrowDown': case 'KeyS': this.tryMove(0, 1); break;
        case 'ArrowLeft': case 'KeyA': this.tryMove(-1, 0); break;
        case 'ArrowRight': case 'KeyD': this.tryMove(1, 0); break;
        case 'Space': case 'Enter': if (!e.repeat) this.munch(); break;
        case 'KeyP': case 'Escape': this.togglePause(); break;
        case 'KeyM': sfx.toggleMute(); this.refreshSound(); break;
        default:
      }
    });

    this.input.on('pointerdown', (p) => { this.down = { x: p.x, y: p.y }; });
    this.input.on('pointerup', (p) => {
      const d = this.down;
      this.down = null;
      if (!this.started && !this.ended) { this.beginLevel(); return; }
      if (!d || !this.canAct() || !this.inGrid(d.x, d.y)) return;
      const dx = p.x - d.x, dy = p.y - d.y;
      if (Math.hypot(dx, dy) > 40) { // swipe
        if (Math.abs(dx) > Math.abs(dy)) this.tryMove(Math.sign(dx), 0); else this.tryMove(0, Math.sign(dy));
        return;
      }
      const c = Math.floor((p.x - GRID.x0) / GRID.cw), r = Math.floor((p.y - GRID.y0) / GRID.ch);
      if (!this.inBounds(c, r)) return;
      if (c === this.player.c && r === this.player.r) { this.munch(); return; }
      const ddx = c - this.player.c, ddy = r - this.player.r;
      if (Math.abs(ddx) >= Math.abs(ddy)) this.tryMove(Math.sign(ddx), 0); else this.tryMove(0, Math.sign(ddy));
    });
  }

  // ---------- level flow ----------
  showIntro() {
    const c = this.add.container(0, 0).setDepth(60);
    c.add(this.add.rectangle(W / 2, H / 2, W, H, 0x05031a, 0.72));
    c.add(panel(this, W / 2, 400, 780, 450));
    c.add(txt(this, W / 2, 248, `LEVEL ${this.run.level}`, 64, '#ffd23f', { strokeThickness: 10 }));
    const ti = this.cfg.tierIndex;
    c.add(txt(this, W / 2, 302, `RANK: ${this.cfg.tierName.toUpperCase()}  ${'★'.repeat(ti + 1)}${'☆'.repeat(TIERS.length - ti - 1)}`, 20, '#80ffdb', { strokeThickness: 4 }));
    c.add(txt(this, W / 2, 346, 'YOUR MISSION:', 24, '#7bdff2'));
    c.add(txt(this, W / 2, 394, this.rule.text, 38, '#ffffff', { wordWrap: { width: 740 } }));
    c.add(txt(this, W / 2, 452, this.rule.hint, 24, '#ffe066', { wordWrap: { width: 700 } }));
    const enemies = [];
    if (this.cfg.patrol) enemies.push(`${this.cfg.patrol} Drone${this.cfg.patrol > 1 ? 's' : ''}`);
    if (this.cfg.chase) enemies.push(`${this.cfg.chase} Glober${this.cfg.chase > 1 ? 's' : ''}`);
    c.add(txt(this, W / 2, 510, `Watch out: ${enemies.join(' + ')}`, 22, '#ff8fa3'));
    const go = txt(this, W / 2, 572, 'Press SPACE or TAP to start', 28, '#80ffdb');
    c.add(go);
    this.tweens.add({ targets: go, alpha: 0.35, duration: 600, yoyo: true, repeat: -1 });
    c.setScale(0.9).setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, scale: 1, duration: 300, ease: 'Back.Out' });
    this.intro = c;
  }

  beginLevel() {
    if (this.started || !this.intro || this.introClosing) return;
    this.introClosing = true;
    sfx.click();
    this.tweens.add({
      targets: this.intro, alpha: 0, duration: 200,
      onComplete: () => { this.intro.destroy(); this.intro = null; },
    });
    this.started = true;
    for (const e of this.enemies) {
      e.baseDelay = e.type === 'drone' ? this.cfg.patrolMs : this.cfg.chaseMs;
      e.timer = this.time.addEvent({
        delay: e.baseDelay,
        startAt: Math.random() * 300,
        loop: true,
        callback: () => this.stepEnemy(e),
      });
    }
  }

  togglePause() {
    if (!this.started || this.ended) return;
    this.paused = !this.paused;
    this.time.paused = this.paused;
    if (this.paused) {
      this.tweens.pauseAll();
      const c = this.add.container(0, 0).setDepth(70);
      c.add(this.add.rectangle(W / 2, H / 2, W, H, 0x05031a, 0.7).setInteractive());
      c.add(panel(this, W / 2, 380, 560, 300));
      c.add(txt(this, W / 2, 300, 'PAUSED', 64, '#ffd23f'));
      c.add(txt(this, W / 2, 370, this.rule.text, 28, '#ffffff'));
      c.add(makeButton(this, W / 2, 455, 260, 72, 'RESUME', () => this.togglePause(), { color: 0x06c48f }));
      this.pauseOverlay = c;
      this.pauseBtn.setLabel('PLAY');
    } else {
      this.tweens.resumeAll();
      if (this.pauseOverlay) this.pauseOverlay.destroy();
      this.pauseOverlay = null;
      this.pauseBtn.setLabel('PAUSE');
    }
  }

  // ---------- player ----------
  tryMove(dc, dr) {
    if (!this.canAct() || this.moving) return;
    this.shipImg.setAngle(ANGLE[`${dc},${dr}`]);
    const nc = this.player.c + dc, nr = this.player.r + dr;
    if (!this.inBounds(nc, nr)) {
      sfx.bump();
      this.tweens.add({ targets: this.ship, x: this.ship.x + dc * 8, y: this.ship.y + dr * 8, duration: 60, yoyo: true });
      return;
    }
    this.player.c = nc;
    this.player.r = nr;
    this.stepsSince++;
    const { x, y } = this.cellPos(nc, nr);
    this.moving = true;
    this.tweens.killTweensOf(this.ship);
    this.tweens.add({ targets: this.frame, x, y, duration: 100, ease: 'Quad.Out' });
    this.tweens.add({
      targets: this.ship, x: x + SHIP_OFFSET.x, y: y + SHIP_OFFSET.y, duration: 120, ease: 'Quad.Out',
      onComplete: () => { this.moving = false; },
    });
    sfx.move();
    this.checkCollisions();
  }

  munch() {
    if (!this.canAct()) return;
    const cell = this.cellAt(this.player.c, this.player.r);
    const { x, y } = this.cellPos(cell.c, cell.r);
    this.tweens.add({ targets: this.shipImg, scale: 0.66, duration: 80, yoyo: true });
    if (cell.munched) {
      sfx.bump();
      this.floatText(x, y, 'Already munched!', '#b8b5ff', 22);
      return;
    }
    if (cell.correct) {
      cell.munched = true;
      const slow = this.elapsed - this.lastMunchAt > ADAPT.slowBase + ADAPT.slowPerStep * this.stepsSince;
      this.lastMunchAt = this.elapsed;
      this.stepsSince = 0;
      const res = recordFact(cell.tile, true, slow);
      recordRule(this.rule.id, true);
      if (res.beat) this.celebrateBeat(cell, x, y);
      this.remaining--;
      this.combo++;
      this.levelCorrect++;
      this.run.totalCorrect++;
      this.run.bestCombo = Math.max(this.run.bestCombo, this.combo);
      const mult = Math.min(5, 1 + Math.floor((this.combo - 1) / 3));
      const pts = 100 * mult;
      this.run.score += pts;
      this.sparks.explode(30, x, y);
      this.starBits.explode(10, x, y);
      this.tweens.add({ targets: cell.cont, scale: 0, angle: 200, alpha: 0, duration: 280, ease: 'Back.In' });
      this.floatText(x, y - 10, `+${pts}`, '#ffe066', 34);
      sfx.munch(this.combo);
      if (mult > 1 && (this.combo - 1) % 3 === 0) this.popCombo(mult);
      this.updateHud();
      if (this.remaining === 0) this.levelClear();
    } else {
      this.levelWrong++;
      this.run.totalWrong++;
      this.combo = 0;
      this.lastMunchAt = this.elapsed;
      this.stepsSince = 0;
      recordFact(cell.tile, false);
      recordRule(this.rule.id, false);
      cell.rock.setTint(0xff6b6b);
      this.time.delayedCall(450, () => cell.rock.clearTint());
      this.tweens.add({ targets: cell.cont, x: x + 8, duration: 50, yoyo: true, repeat: 3, onComplete: () => cell.cont.setX(x) });
      this.cameras.main.shake(220, 0.008);
      sfx.wrong();
      this.freezeUntil = this.time.now + 1600; // give time to read the explanation
      const tip = this.levelWrong >= 2 ? `  Tip: ${this.rule.hint}` : '';
      this.showExplain(`Oops! ${this.rule.why(cell.tile)}${tip}`, '#ffd6e0');
      this.loseLife();
    }
  }

  loseLife() {
    this.run.lives--;
    this.levelLost++;
    // adaptive: every ship lost makes things a little easier, right now and for the next level
    this.run.rating = clampRating(this.run.rating - ADAPT.lifeLost);
    this.easeSteps++;
    this.easeEnemies();
    this.invulnUntil = this.time.now + 2000;
    this.tweens.add({ targets: this.shipBody, alpha: 0.25, duration: 120, yoyo: true, repeat: 7, onComplete: () => this.shipBody.setAlpha(1) });
    this.updateHud();
    if (this.run.lives <= 0) this.gameOver();
  }

  checkCollisions() {
    if (!this.canAct() || this.time.now < this.invulnUntil) return;
    const hit = this.enemies.find((e) => e.c === this.player.c && e.r === this.player.r);
    if (!hit) return;
    this.levelHits++;
    sfx.hit();
    this.combo = 0;
    this.cameras.main.shake(300, 0.012);
    this.cameras.main.flash(180, 255, 60, 90);
    this.sparks.explode(20, this.ship.x, this.ship.y);
    this.showExplain((hit.type === 'drone' ? 'ZAP! A Drone hit you. Watch where it flies!' : 'GLOOP! A Glober caught you. Keep moving!') + ' The enemies will slow down.', '#ffb3c1');
    this.relocate(hit);
    this.loseLife();
  }

  relocate(e) {
    const spots = shuffle(this.cells.filter((cl) =>
      Math.abs(cl.c - this.player.c) + Math.abs(cl.r - this.player.r) >= 3 && !this.occupied(cl.c, cl.r, e)));
    const s = spots[0];
    if (!s) return;
    e.c = s.c; e.r = s.r;
    const { x, y } = this.cellPos(s.c, s.r);
    this.tweens.killTweensOf(e.cont);
    this.tweens.add({
      targets: e.cont, alpha: 0, scale: 0.2, duration: 200,
      onComplete: () => { e.cont.setPosition(x, y); this.tweens.add({ targets: e.cont, alpha: 1, scale: 1, duration: 400, delay: 300, ease: 'Back.Out' }); },
    });
  }

  // ---------- enemies ----------
  /** After a ship is lost: enemies step slower, and after a couple of losses one flies away. */
  easeEnemies() {
    for (const e of this.enemies) {
      if (e.timer) e.timer.delay = e.baseDelay * (1 + ENEMY.easePerDeath * this.easeSteps);
    }
    if (this.easeSteps >= ENEMY.removeAtDeaths && this.enemies.length > 1) {
      const gone = this.enemies.find((e) => e.type === 'alien') || this.enemies[this.enemies.length - 1];
      this.enemies = this.enemies.filter((e) => e !== gone);
      if (gone.timer) gone.timer.remove();
      this.tweens.killTweensOf(gone.cont);
      this.tweens.add({ targets: gone.cont, alpha: 0, scale: 0.1, y: gone.cont.y - 40, duration: 500, onComplete: () => gone.cont.destroy() });
    }
  }

  celebrateBeat(cell, x, y) {
    this.beatenNow.push(cell.tile.key);
    this.run.beaten.push(cell.tile.key);
    this.floatText(Phaser.Math.Clamp(x, 190, W - 190), y - 52, `★ You beat ${cell.tile.key}! ★`, '#80ffdb', 28);
    this.sparks.explode(18, x, y - 20);
    sfx.bonus();
  }

  occupied(c, r, self) { return this.enemies.some((o) => o !== self && o.c === c && o.r === r); }

  stepEnemy(e) {
    if (!this.canAct() || this.time.now < this.freezeUntil) return;
    let next = null;
    if (e.type === 'drone') {
      for (let attempt = 0; attempt < 2 && !next; attempt++) {
        const nc = e.c + e.dir[0], nr = e.r + e.dir[1];
        if (this.inBounds(nc, nr) && !this.occupied(nc, nr, e)) next = [nc, nr];
        else e.dir = [-e.dir[0], -e.dir[1]];
      }
      // later levels: drones sometimes turn a corner
      if (next && this.run.level >= 4 && Math.random() < 0.12) e.dir = pick(DIRS);
    } else {
      const dx = this.player.c - e.c, dy = this.player.r - e.r;
      const opts = [];
      if (Math.random() < this.cfg.chaseSmart) {
        const h = dx ? [Math.sign(dx), 0] : null, v = dy ? [0, Math.sign(dy)] : null;
        if (Math.abs(dx) >= Math.abs(dy)) { if (h) opts.push(h); if (v) opts.push(v); } else { if (v) opts.push(v); if (h) opts.push(h); }
      }
      opts.push(...shuffle(DIRS.slice()));
      for (const [ddc, ddr] of opts) {
        const nc = e.c + ddc, nr = e.r + ddr;
        if (this.inBounds(nc, nr) && !this.occupied(nc, nr, e)) { next = [nc, nr]; break; }
      }
    }
    if (!next) return;
    const dc = next[0] - e.c;
    e.c = next[0];
    e.r = next[1];
    if (dc) e.img.setFlipX(dc < 0);
    const { x, y } = this.cellPos(e.c, e.r);
    this.tweens.add({ targets: e.cont, x, y, duration: 230, ease: 'Quad.InOut' });
    this.checkCollisions();
  }

  stopEnemies() { for (const e of this.enemies) if (e.timer) e.timer.remove(); }

  // ---------- endings ----------
  levelClear() {
    this.ended = true;
    this.stopEnemies();
    const timeBonus = this.timeBonus();
    const perfect = this.levelWrong === 0 ? 500 : 0;
    const bonusLife = (this.run.level === 2 || this.run.level % 3 === 0) && this.run.lives < MAX_LIVES;
    this.run.score += timeBonus + perfect;
    // adaptive rating: a clean/fast level steps up, a rough one holds or eases (ships lost already dipped it)
    const seconds = Math.round(this.elapsed / 1000);
    const adapt = ratingAfterLevel({
      rating: this.run.rating, eff: this.eff, correct: this.levelCorrect, wrong: this.levelWrong,
      hits: this.levelHits, seconds, par: this.cfg.parTime,
    });
    this.run.rating = adapt.rating;
    const tierAfter = tierIndex(this.run.rating);
    setStartRating(this.run.rating - ADAPT.restartDrop); // saved right away so closing the tab is safe
    noteLevelDone();
    this.updateHud();
    sfx.levelUp();
    for (let i = 0; i < 6; i++) {
      this.time.delayedCall(i * 140, () => {
        const x = Phaser.Math.Between(150, W - 150), y = Phaser.Math.Between(200, 600);
        this.sparks.explode(26, x, y);
        this.starBits.explode(10, x, y);
      });
    }
    for (const e of this.enemies) this.tweens.add({ targets: e.cont, alpha: 0, scale: 0.1, duration: 400 });
    const t = txt(this, W / 2, 400, 'LEVEL CLEAR!', 90, '#ffd23f', { strokeThickness: 12 }).setDepth(80).setScale(0);
    this.tweens.add({ targets: t, scale: 1, duration: 500, ease: 'Back.Out' });
    this.time.delayedCall(1900, () => {
      this.cameras.main.fadeOut(250, 11, 6, 48);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start('LevelComplete', {
          run: this.run,
          summary: {
            level: this.run.level, correct: this.levelCorrect, wrong: this.levelWrong,
            timeBonus, perfect, bonusLife, word: this.rule.word, seconds,
            tier: this.cfg.tierIndex, tierAfter, tierName: TIERS[tierAfter].name, rankUp: tierAfter > this.tierBefore,
            beaten: this.beatenNow.slice(),
          },
        });
      });
    });
  }

  gameOver() {
    this.ended = true;
    // next game starts a bit lower than where this one ended
    setStartRating(this.run.rating - ADAPT.restartDrop);
    this.stopEnemies();
    sfx.gameOver();
    this.sparks.explode(40, this.ship.x, this.ship.y);
    this.tweens.add({ targets: this.ship, alpha: 0, scale: 2, angle: 180, duration: 600 });
    const t = txt(this, W / 2, 400, 'OUT OF SHIPS!', 80, '#ff4d6d', { strokeThickness: 12 }).setDepth(80).setScale(0);
    this.tweens.add({ targets: t, scale: 1, duration: 500, ease: 'Back.Out' });
    this.time.delayedCall(2600, () => {
      this.cameras.main.fadeOut(300, 11, 6, 48);
      this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('GameOver', { run: this.run }));
    });
  }

  // ---------- HUD / fx ----------
  timeBonus() { return Math.max(0, Math.round(this.cfg.parTime - this.elapsed / 1000)) * 10; }

  updateHud() {
    this.levelText.setText(`LEVEL ${this.run.level}`);
    this.scoreText.setText(`SCORE ${this.run.score.toLocaleString()}`);
    const mult = Math.min(5, 1 + Math.floor((Math.max(1, this.combo) - 1) / 3));
    this.comboText.setText(this.combo > 0 ? `COMBO ${this.combo}  x${mult}` : 'COMBO -');
    this.leftText.setText(`LEFT: ${this.remaining}`);
    this.lifeIcons.forEach((img, i) => img.setVisible(i < this.run.lives));
    this.timeText.setText(`TIME +${this.timeBonus()}`);
  }

  floatText(x, y, s, color, size = 30) {
    const t = txt(this, x, y, s, size, color).setDepth(40);
    this.tweens.add({ targets: t, y: y - 70, alpha: 0, duration: 950, ease: 'Cubic.Out', onComplete: () => t.destroy() });
  }

  popCombo(mult) {
    sfx.combo();
    const t = txt(this, W / 2, 330, `COMBO x${mult}!`, 72, '#ff70a6', { strokeThickness: 10 }).setDepth(45).setScale(0.3);
    this.tweens.add({ targets: t, scale: 1.1, duration: 300, ease: 'Back.Out' });
    this.tweens.add({ targets: t, alpha: 0, y: 290, delay: 700, duration: 400, onComplete: () => t.destroy() });
  }

  showExplain(message, color) {
    if (this.explain) this.explain.destroy();
    const c = this.add.container(W / 2, 630).setDepth(50);
    const long = message.length > 62;
    const bg = panel(this, 0, 0, 900, long ? 104 : 84, { fill: 0x3d0b2e, border: 0xff4d6d, radius: 20 });
    const t = txt(this, 0, 0, message, long ? 24 : 28, color, { wordWrap: { width: 860 } });
    c.add([bg, t]);
    c.setScale(0.8).setAlpha(0);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 200, ease: 'Back.Out' });
    this.explain = c;
    this.time.delayedCall(3000, () => {
      if (this.explain !== c) return;
      this.tweens.add({ targets: c, alpha: 0, duration: 300, onComplete: () => { c.destroy(); if (this.explain === c) this.explain = null; } });
    });
  }

  update(_t, delta) {
    this.starfield.update(delta);
    if (this.canAct()) {
      this.elapsed += delta;
      const tb = this.timeBonus();
      if (tb !== this.lastTb) { this.lastTb = tb; this.timeText.setText(`TIME +${tb}`); }
    }
  }
}
