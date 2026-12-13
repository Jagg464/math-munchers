import Phaser from 'phaser';
import { W, MAX_LIVES } from '../config.js';
import { Starfield } from '../ui/Starfield.js';
import { txt, panel, makeButton } from '../ui/ui.js';
import { vocabFor, makeBonusQuestion } from '../logic/vocab.js';
import { weakWords, recordWord } from '../logic/progress.js';
import { sfx } from '../audio.js';

const BONUS_POINTS = 250;

export default class LevelCompleteScene extends Phaser.Scene {
  constructor() { super('LevelComplete'); }

  init(data) {
    this.run = { ...data.run };
    this.summary = data.summary;
  }

  create() {
    this.starfield = new Starfield(this);
    this.cameras.main.fadeIn(250);
    this.leaving = false;
    this.stage = 'summary';
    const s = this.summary;
    if (s.bonusLife) this.run.lives = Math.min(MAX_LIVES, this.run.lives + 1);

    this.confetti = this.add.particles(0, -10, 'confetti', {
      x: { min: 0, max: W }, speedY: { min: 120, max: 260 }, speedX: { min: -60, max: 60 },
      rotate: { start: 0, end: 540 }, lifespan: 4200, quantity: 2, frequency: 90,
      tint: [0xffd23f, 0xff70a6, 0x4cc9f0, 0x9ef01a, 0xff6b35],
    }).setDepth(-1);
    this.time.delayedCall(2500, () => this.confetti.stop());

    this.page = this.add.container(0, 0);
    this.page.add(panel(this, W / 2, 400, 880, 720));
    const title = txt(this, W / 2, 98, `LEVEL ${s.level} CLEAR!`, 60, '#ffd23f', { strokeThickness: 10 }).setScale(0);
    this.tweens.add({ targets: title, scale: 1, duration: 450, ease: 'Back.Out' });
    this.page.add(title);

    const lines = [
      [`Right munches: ${s.correct}     Oops: ${s.wrong}     Time: ${s.seconds}s`, '#ffffff'],
      [`Time bonus: +${s.timeBonus}`, '#80ffdb'],
    ];
    if (s.perfect) lines.push([`PERFECT! No mistakes: +${s.perfect}`, '#ffd23f']);
    if (s.bonusLife) lines.push(['BONUS SHIP! +1 life', '#ff70a6']);
    if (s.beaten.length) lines.push([`★ You beat ${s.beaten.join(', ')}! ★`, '#80ffdb']);
    if (s.rankUp) lines.push([`RANK UP! New rank: ${s.tierName.toUpperCase()}`, '#ff9e00']);
    lines.push([`SCORE: ${this.run.score.toLocaleString()}`, '#ffe066']);
    lines.forEach(([str, col], i) => this.page.add(txt(this, W / 2, 158 + i * 33, str, 24, col)));

    // Word Power vocab card
    const v = vocabFor(s.word);
    const cy = 520;
    const card = this.add.graphics();
    card.fillStyle(0x000000, 0.35); card.fillRoundedRect(W / 2 - 360 + 6, cy - 125 + 10, 720, 250, 26);
    card.fillStyle(0x3a0ca3, 1); card.fillRoundedRect(W / 2 - 360, cy - 125, 720, 250, 26);
    card.lineStyle(5, 0xffd23f, 1); card.strokeRoundedRect(W / 2 - 360, cy - 125, 720, 250, 26);
    this.page.add(card);
    this.page.add(txt(this, W / 2, cy - 98, 'WORD POWER', 22, '#7bdff2'));
    const word = txt(this, W / 2, cy - 50, v.word, 56, '#ffd23f', { strokeThickness: 9 });
    this.tweens.add({ targets: word, scale: 1.06, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.page.add(word);
    this.page.add(txt(this, W / 2, cy + 14, `means ${v.meaning}`, 27, '#ffffff', { wordWrap: { width: 660 } }));
    this.page.add(txt(this, W / 2, cy + 85, v.example, 22, '#cdb4ff', { wordWrap: { width: 660 } }));

    this.hasBonus = s.level % 2 === 0;
    this.nextBtn = makeButton(this, W / 2, 698, 320, 70, this.hasBonus ? 'BONUS ROUND ▶' : 'NEXT LEVEL ▶', () => this.next(), { color: 0x06c48f, fontSize: 32 });
    this.page.add(this.nextBtn);

    this.input.keyboard.on('keydown', (e) => {
      if (this.stage === 'question') {
        const idx = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code];
        if (idx !== undefined) this.answer(idx);
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') this.next();
    });
  }

  next() {
    if (this.stage === 'summary' && this.hasBonus) this.showBonus();
    else if (this.stage !== 'question') this.goNext();
  }

  showBonus() {
    this.stage = 'question';
    this.page.destroy();
    // missed words come back first; otherwise alternate "which word means" and "which spelling"
    const weak = weakWords().find((w) => w !== this.summary.word) || null;
    const type = weak ? 'spelling' : (this.summary.level / 2) % 2 === 1 ? 'meaning' : 'spelling';
    this.q = makeBonusQuestion(type, { tier: this.summary.tier, levelWord: this.summary.word, weak });
    const c = this.add.container(0, 0);
    this.page = c;
    c.add(panel(this, W / 2, 400, 880, 700));
    c.add(txt(this, W / 2, 110, this.q.title, 54, '#ffd23f', { strokeThickness: 9 }));
    c.add(txt(this, W / 2, 165, `Get it right for +${BONUS_POINTS} points`, 24, '#80ffdb'));
    c.add(txt(this, W / 2, 250, this.q.question, 32, '#ffffff', { wordWrap: { width: 760 } }));
    this.choiceBtns = this.q.choices.map((ch, i) =>
      makeButton(this, W / 2, 370 + i * 95, 480, 78, `${i + 1})  ${ch}`, () => this.answer(i), { color: 0x4361ee, fontSize: 34 }));
    c.add(this.choiceBtns);
    this.hintText = txt(this, W / 2, 650, 'Tap an answer or press 1, 2 or 3', 22, '#b8b5ff');
    c.add(this.hintText);
  }

  answer(i) {
    if (this.stage !== 'question') return;
    this.stage = 'answered';
    const correctIdx = this.q.choices.indexOf(this.q.answer);
    this.choiceBtns.forEach((b, j) => {
      b.setEnabled(false);
      if (j === correctIdx) b.setColor(0x06c48f);
      else if (j === i) b.setColor(0xe63946);
    });
    const right = i === correctIdx;
    const res = recordWord(this.q.word, right); // spelling words he misses come back later
    let msg;
    if (right) {
      this.run.score += BONUS_POINTS;
      sfx.bonus();
      const b = this.choiceBtns[i];
      const fx = this.add.particles(0, 0, 'star', {
        speed: { min: 100, max: 300 }, lifespan: 900, scale: { start: 0.9, end: 0 }, gravityY: 300,
        tint: [0xffd23f, 0xff70a6, 0x4cc9f0], emitting: false,
      });
      fx.explode(30, b.x, b.y);
      msg = [res.beat ? `★ You beat the word ${this.q.word}! +${BONUS_POINTS} ★` : `CORRECT! +${BONUS_POINTS}   Score: ${this.run.score.toLocaleString()}`, '#9ef01a'];
    } else {
      sfx.wrong();
      msg = [`Good try! The answer is ${this.q.answer}. We'll practice it again.`, '#ffb3c1'];
    }
    this.hintText.destroy();
    this.page.add(txt(this, W / 2, 640, msg[0], 28, msg[1]));
    this.time.delayedCall(400, () => {
      this.stage = 'done';
      this.page.add(makeButton(this, W / 2, 712, 320, 66, 'NEXT LEVEL ▶', () => this.goNext(), { color: 0x06c48f, fontSize: 30 }));
    });
  }

  goNext() {
    if (this.leaving) return;
    this.leaving = true;
    this.run.level += 1;
    this.cameras.main.fadeOut(250, 11, 6, 48);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Game', { run: this.run }));
  }

  update(_t, delta) { this.starfield.update(delta); }
}
