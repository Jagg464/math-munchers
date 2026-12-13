import Phaser from 'phaser';
import { W, H, GRID, ADAPT, ENEMY, TIERS } from '../config.js';
import { levelConfig, makeRule, effectiveRating, ratingAfterLevel, tierIndex, clampRating } from '../logic/levels.js';
import { buildBoard, shuffle, pick, replacementTile, answerLine } from '../logic/rules.js';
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
    level: 1, score: 0, totalCorrect: 0, totalWrong: 0, totalBumps: 0, bestCombo: 0,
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
    this.freezeUntil = 0;
    this.enemies = [];
    // scene objects are reused between levels, so reset every per-level field
    this.intro = null;
    this.introClosing = false;
    this.explain = null;
    this.pauseOverlay = null;
    this.gestures = new Map(); // pointer id -> where that finger/mouse went down
    this.munchKeyLock = false; // a held Space/Enter must be released before it can munch
    this.answerCard = null;
    this.prevPos = null;       // the cell the ship came from (used to knock it back after a bump)
    this.bumpGuardUntil = 0;
    this.quitConfirm = null;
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
  canAct() { return this.started && !this.paused && !this.ended && !this.answerCard && !this.quitConfirm; }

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
    d(this.add.image(940, 34, 'ship').setScale(0.34).setAngle(90)); // just decoration now: there are no lives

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
    this.pauseBtn = makeButton(this, 445, y, 100, 64, 'PAUSE', () => this.togglePause(), { color: 0x7b2cbf, fontSize: 22 });
    this.soundBtn = makeButton(this, 553, y, 104, 64, '', () => { sfx.toggleMute(); this.refreshSound(); }, { color: 0x7b2cbf, fontSize: 18, silent: true });
    this.refreshSound();
    makeButton(this, 661, y, 100, 64, 'MENU', () => this.askQuit(), { color: 0x5a189a, fontSize: 22 });
    // The ONLY touch way to munch. It acts on release (a real tap), and never while a finger is sliding.
    this.munchBtn = makeButton(this, 875, y, 230, 80, 'MUNCH!', () => {}, { color: 0xff6b35, fontSize: 38, silent: true });
    this.munchBtn.off('pointerdown');
    this.munchBtn.on('pointerup', (pointer) => {
      const g = this.gestures.get(pointer.id);
      if (!g || !g.onMunch) return;            // the press did not start on this button (e.g. a swipe that ended here)
      if (Math.hypot(pointer.x - g.x, pointer.y - g.y) > 40) return; // a slide, not a tap
      this.tweens.add({ targets: this.munchBtn, scale: 0.92, duration: 70, yoyo: true });
      this.munch();
    });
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
    kb.on('keydown', (e) => this.onKey(e));
    kb.on('keyup', (e) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') this.munchKeyLock = false;
    });
    // if the window loses focus while a key is held, the keyup may never arrive
    this.game.events.on('blur', () => { this.munchKeyLock = false; });

    this.input.on('pointerdown', (p) => {
      const b = this.munchBtn;
      const onMunch = Math.abs(p.x - b.x) <= b.width / 2 && Math.abs(p.y - b.y) <= b.height / 2;
      this.gestures.set(p.id, { x: p.x, y: p.y, onMunch, moved: false });
    });
    this.input.on('pointermove', (p) => {
      const g = this.gestures.get(p.id);
      if (g && Math.hypot(p.x - g.x, p.y - g.y) > 40) g.moved = true;
    });
    this.input.on('pointerup', (p) => this.onPointerUp(p));
    this.input.on('pointerupoutside', (p) => { this.gestures.delete(p.id); });
    this.input.on('gameout', () => { this.gestures.clear(); });
  }

  onKey(e) {
    const isMunchKey = e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter';
    if (this.quitConfirm) {
      if (e.code === 'Escape') this.closeQuit();
      return;
    }
    if (this.answerCard) { // any key press (not a held repeat) closes the answer card, nothing else happens
      if (!e.repeat && (isMunchKey || e.code === 'Escape')) this.dismissAnswer(); // arrows neither move nor close it
      return;
    }
    if (!this.started && !this.ended) {
      if (['Space', 'Enter', 'NumpadEnter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        this.beginLevel();
        if (isMunchKey) this.munchKeyLock = true; // holding it down must not munch the first tile
      }
      return;
    }
    switch (e.code) {
      case 'ArrowUp': case 'KeyW': this.tryMove(0, -1); break;
      case 'ArrowDown': case 'KeyS': this.tryMove(0, 1); break;
      case 'ArrowLeft': case 'KeyA': this.tryMove(-1, 0); break;
      case 'ArrowRight': case 'KeyD': this.tryMove(1, 0); break;
      // munch only on a fresh press: auto-repeat while the key is held is ignored
      case 'Space': case 'Enter': case 'NumpadEnter':
        if (!e.repeat && !this.munchKeyLock) this.munch();
        break;
      case 'KeyP': case 'Escape': this.togglePause(); break;
      case 'KeyM': sfx.toggleMute(); this.refreshSound(); break;
      default:
    }
  }

  /**
   * Touch / mouse on the asteroid field only ever MOVES the ship (tap a rock, or swipe).
   * It never munches: munching needs the MUNCH! button, Space or Enter.
   */
  onPointerUp(p) {
    const g = this.gestures.get(p.id);
    this.gestures.delete(p.id);
    if (this.answerCard) { // a tap closes the answer card
      if (this.time.now - this.answerCard.shownAt > 350) this.dismissAnswer();
      return;
    }
    if (!this.started && !this.ended) { this.beginLevel(); return; }
    if (!g || g.onMunch || !this.canAct() || !this.inGrid(g.x, g.y)) return;
    const dx = p.x - g.x, dy = p.y - g.y;
    if (g.moved || Math.hypot(dx, dy) > 40) { // swipe: move in the swipe direction
      if (Math.hypot(dx, dy) < 12) return;
      if (Math.abs(dx) > Math.abs(dy)) this.tryMove(Math.sign(dx), 0); else this.tryMove(0, Math.sign(dy));
      return;
    }
    // a tap: use where the finger went DOWN, so a little finger roll does not pick a neighbour
    const c = Math.floor((g.x - GRID.x0) / GRID.cw), r = Math.floor((g.y - GRID.y0) / GRID.ch);
    if (!this.inBounds(c, r)) return;
    if (c === this.player.c && r === this.player.r) return; // tapping your own rock does nothing
    const ddx = c - this.player.c, ddy = r - this.player.r;
    if (Math.abs(ddx) >= Math.abs(ddy)) this.tryMove(Math.sign(ddx), 0); else this.tryMove(0, Math.sign(ddy));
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
    this.prevPos = { c: this.player.c, r: this.player.r };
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
      this.wrongMunch(cell, x, y);
    }
  }

  /** Wrong munch: record the miss, show the answer, then swap in a fresh tile. No lives to lose. */
  wrongMunch(cell, x, y) {
    this.levelWrong++;
    this.run.totalWrong++;
    this.combo = 0;
    this.lastMunchAt = this.elapsed;
    this.stepsSince = 0;
    recordFact(cell.tile, false); // weak-spot tracking still learns from the miss
    recordRule(this.rule.id, false);
    this.struggle();
    cell.rock.setTint(0xff6b6b);
    this.tweens.add({ targets: cell.cont, x: x + 8, duration: 50, yoyo: true, repeat: 3, onComplete: () => cell.cont.setX(x) });
    this.cameras.main.shake(220, 0.008);
    sfx.wrong();
    this.updateHud();
    this.showAnswer(cell);
  }

  /** Adaptive: a mistake or an enemy bump eases the difficulty a little, right away and for later. */
  struggle() {
    this.run.rating = clampRating(this.run.rating - ADAPT.missDip);
    this.easeSteps++;
    this.easeEnemies();
  }

  showAnswer(cell) {
    const t = cell.tile;
    const c = this.add.container(W / 2, 410).setDepth(75);
    const dim = this.add.rectangle(0, 0, W, H, 0x05031a, 0.55);
    const bg = panel(this, 0, 0, 760, 330, { fill: 0x1a1150, border: 0xffd23f, radius: 28 });
    c.add([dim, bg]);
    c.add(txt(this, 0, -118, 'Oops! Here is the answer:', 30, '#ffb3c1'));
    c.add(txt(this, 0, -42, answerLine(t), t.kind === 'num' ? 84 : 76, '#ffd23f', { strokeThickness: 10 }));
    const why = this.rule.why(t);
    c.add(txt(this, 0, 40, why, why.length > 60 ? 22 : 26, '#ffffff', { wordWrap: { width: 700 } }));
    c.add(txt(this, 0, 118, 'A new rock is coming!   (tap to keep going)', 22, '#80ffdb'));
    c.setScale(0.8).setAlpha(0);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 220, ease: 'Back.Out' });
    this.answerCard = { c, cell, shownAt: this.time.now, shownReal: performance.now() };
  }

  dismissAnswer() {
    const a = this.answerCard;
    if (!a || a.closing) return;
    a.closing = true;
    this.tweens.add({ targets: a.c, alpha: 0, duration: 180, onComplete: () => a.c.destroy() });
    this.answerCard = null;
    this.replaceTile(a.cell);
  }

  /** Swaps the wrong tile for a new option so the board stays playable. */
  replaceTile(cell) {
    const avoid = this.cells.filter((o) => o !== cell && !o.munched).map((o) => o.tile.label);
    const t = replacementTile(this.rule, this.cfg, avoid);
    const wasCorrect = cell.correct;
    cell.tile = t;
    cell.correct = t.correct;
    cell.munched = false;
    if (t.correct && !wasCorrect) this.remaining++;
    if (!t.correct && wasCorrect) this.remaining--;
    const len = t.label.length;
    cell.label.setText(t.label).setFontSize(len >= 8 ? 27 : len >= 6 ? 31 : 38);
    cell.rock.clearTint();
    this.tweens.killTweensOf(cell.cont);
    cell.cont.setAngle(0).setAlpha(1).setScale(0);
    this.tweens.add({ targets: cell.cont, scale: 1, duration: 380, ease: 'Back.Out' });
    this.sparks.explode(12, cell.cont.x, cell.cont.y);
    this.updateHud();
  }

  /** Enemy bump: gentle knock-back and a flicker. No lives, no game over. */
  checkCollisions() {
    if (!this.canAct() || this.time.now < this.bumpGuardUntil) return;
    const hit = this.enemies.find((e) => e.c === this.player.c && e.r === this.player.r);
    if (!hit) return;
    this.levelHits++;
    this.run.totalBumps = (this.run.totalBumps || 0) + 1;
    this.bumpGuardUntil = this.time.now + 1500;
    sfx.hit();
    this.combo = 0;
    this.cameras.main.shake(200, 0.008);
    this.sparks.explode(14, this.ship.x, this.ship.y);
    this.tweens.add({ targets: this.shipBody, alpha: 0.25, duration: 120, yoyo: true, repeat: 6, onComplete: () => this.shipBody.setAlpha(1) });
    this.knockBack();
    this.relocate(hit); // the enemy zips away so it does not sit on top of him
    this.struggle();
    this.floatText(Phaser.Math.Clamp(this.ship.x, 160, W - 160), this.ship.y - 40, hit.type === 'drone' ? 'Bump! Watch the Drone!' : 'Bump! Watch the Glober!', '#ffb3c1', 24);
    this.updateHud();
  }

  knockBack() {
    const back = this.prevPos;
    if (!back || (back.c === this.player.c && back.r === this.player.r)) return;
    if (this.enemies.some((e) => e.c === back.c && e.r === back.r)) return;
    const from = { c: this.player.c, r: this.player.r };
    this.player.c = back.c;
    this.player.r = back.r;
    this.prevPos = from;
    const { x, y } = this.cellPos(back.c, back.r);
    this.tweens.killTweensOf(this.ship);
    this.tweens.add({ targets: this.frame, x, y, duration: 160, ease: 'Quad.Out' });
    this.tweens.add({ targets: this.ship, x: x + SHIP_OFFSET.x, y: y + SHIP_OFFSET.y, duration: 180, ease: 'Quad.Out', onComplete: () => { this.moving = false; } });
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
  /** After mistakes / bumps: enemies step slower, and after a couple of them one flies away. */
  easeEnemies() {
    for (const e of this.enemies) {
      if (e.timer) e.timer.delay = e.baseDelay * (1 + ENEMY.easePerMiss * this.easeSteps);
    }
    if (this.easeSteps >= ENEMY.removeAtMisses && this.enemies.length > 1) {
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
    this.run.score += timeBonus + perfect;
    // adaptive rating: a clean/fast level steps up, a rough one holds or eases (mistakes and bumps already dipped it)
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
            timeBonus, perfect, word: this.rule.word, seconds, bumps: this.levelHits,
            tier: this.cfg.tierIndex, tierAfter, tierName: TIERS[tierAfter].name, rankUp: tierAfter > this.tierBefore,
            beaten: this.beatenNow.slice(),
          },
        });
      });
    });
  }

  // ---------- quit to the summary screen ----------
  askQuit() {
    if (this.quitConfirm || this.ended) return;
    if (this.answerCard) this.dismissAnswer();
    this.wasPaused = this.paused;
    if (!this.paused) { this.paused = true; this.time.paused = true; this.tweens.pauseAll(); }
    const c = this.add.container(0, 0).setDepth(90);
    c.add(this.add.rectangle(W / 2, H / 2, W, H, 0x05031a, 0.7).setInteractive());
    c.add(panel(this, W / 2, 390, 640, 320));
    c.add(txt(this, W / 2, 300, 'FINISH AND SEE YOUR SCORE?', 36, '#ffd23f'));
    c.add(txt(this, W / 2, 360, `Score: ${this.run.score.toLocaleString()}    Level ${this.run.level}`, 26, '#ffffff'));
    c.add(makeButton(this, W / 2 - 150, 460, 250, 74, 'YES, FINISH', () => this.endSession(), { color: 0x06c48f, fontSize: 28 }));
    c.add(makeButton(this, W / 2 + 150, 460, 230, 74, 'KEEP PLAYING', () => this.closeQuit(), { color: 0x3a86ff, fontSize: 26 }));
    this.quitConfirm = c;
  }

  closeQuit() {
    if (!this.quitConfirm) return;
    this.quitConfirm.destroy();
    this.quitConfirm = null;
    if (!this.wasPaused) { this.paused = false; this.time.paused = false; this.tweens.resumeAll(); }
  }

  endSession() {
    if (this.ended) return;
    this.ended = true;
    if (this.quitConfirm) { this.quitConfirm.destroy(); this.quitConfirm = null; }
    this.paused = false;
    this.time.paused = false;
    this.tweens.resumeAll();
    setStartRating(this.run.rating - ADAPT.restartDrop);
    this.stopEnemies();
    this.scene.start('GameOver', { run: this.run });
  }

  // ---------- HUD / fx ----------
  timeBonus() { return Math.max(0, Math.round(this.cfg.parTime - this.elapsed / 1000)) * 10; }

  updateHud() {
    this.levelText.setText(`LEVEL ${this.run.level}`);
    this.scoreText.setText(`SCORE ${this.run.score.toLocaleString()}`);
    const mult = Math.min(5, 1 + Math.floor((Math.max(1, this.combo) - 1) / 3));
    this.comboText.setText(this.combo > 0 ? `COMBO ${this.combo}  x${mult}` : 'COMBO -');
    this.leftText.setText(`LEFT: ${this.remaining}`);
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
    // close the answer card after ~3 real seconds (Phaser's clock runs slow when frames are slow)
    if (this.answerCard && !this.paused && performance.now() - this.answerCard.shownReal > 3000) this.dismissAnswer();
    if (this.canAct()) {
      this.elapsed += delta;
      const tb = this.timeBonus();
      if (tb !== this.lastTb) { this.lastTb = tb; this.timeText.setText(`TIME +${tb}`); }
    }
  }
}
