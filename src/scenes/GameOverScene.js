import Phaser from 'phaser';
import { W, TIERS } from '../config.js';
import { Starfield } from '../ui/Starfield.js';
import { txt, panel, makeButton } from '../ui/ui.js';
import { getBest, saveBest } from '../storage.js';
import { getStartRating, practiceNote } from '../logic/progress.js';
import { tierIndex } from '../logic/levels.js';
import { pick } from '../logic/rules.js';

/** Session summary, shown when the player presses MENU -> YES, FINISH. Nobody can lose. */
export default class GameOverScene extends Phaser.Scene {
  constructor() { super('GameOver'); }

  init(data) { this.run = data.run; }

  create() {
    this.starfield = new Starfield(this);
    this.cameras.main.fadeIn(300);
    this.leaving = false;
    const run = this.run;
    const isNew = saveBest(run.score);
    const best = getBest();

    panel(this, W / 2, 410, 820, 720);
    txt(this, W / 2, 118, 'GREAT FLYING!', 76, '#ffd23f', { strokeThickness: 12 });
    txt(this, W / 2, 190, pick(['Nice work, Ranger!', 'Your math power is growing!', 'Every munch makes you stronger!']), 28, '#7bdff2');
    txt(this, W / 2, 240, `You reached LEVEL ${run.level}`, 30, '#ffffff');
    txt(this, W / 2, 292, 'SCORE', 26, '#b8b5ff');
    const score = txt(this, W / 2, 340, '0', 64, '#ffe066', { strokeThickness: 10 });
    this.tweens.addCounter({ from: 0, to: run.score, duration: 1000, ease: 'Cubic.Out', onUpdate: (tw) => score.setText(Math.round(tw.getValue()).toLocaleString()) });
    txt(this, W / 2, 405, `BEST: ${best.toLocaleString()}`, 32, '#ffd23f');

    const total = run.totalCorrect + run.totalWrong;
    const acc = total ? Math.round((run.totalCorrect / total) * 100) : 0;
    txt(this, W / 2, 462, `Right munches: ${run.totalCorrect}    Accuracy: ${acc}%    Best combo: ${run.bestCombo}`, 24, '#ffffff');

    if (isNew && run.score > 0) {
      const nb = txt(this, W / 2, 515, 'NEW HIGH SCORE!', 44, '#ff70a6', { strokeThickness: 8 });
      this.tweens.add({ targets: nb, scale: 1.12, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      this.add.particles(0, -10, 'confetti', {
        x: { min: 0, max: W }, speedY: { min: 120, max: 260 }, speedX: { min: -60, max: 60 },
        rotate: { start: 0, end: 540 }, lifespan: 4200, quantity: 2, frequency: 80,
        tint: [0xffd23f, 0xff70a6, 0x4cc9f0, 0x9ef01a, 0xff6b35],
      }).setDepth(-1);
    }

    const nextTier = TIERS[tierIndex(getStartRating())].name;
    const beaten = [...new Set(run.beaten || [])];
    if (beaten.length) txt(this, W / 2, 565, `★ You beat ${beaten.slice(0, 4).join(', ')}! ★`, 24, '#80ffdb');
    txt(this, W / 2, beaten.length ? 598 : 575, `Next game starts a little easier (rank: ${nextTier}). You've got this!`, 22, '#cdb4ff');
    const note = practiceNote();
    if (note) txt(this, W / 2, beaten.length ? 632 : 612, note, 22, '#ffe066', { wordWrap: { width: 760 } });

    makeButton(this, W / 2 - 150, 688, 260, 74, 'PLAY AGAIN', () => this.go('Game'), { color: 0x06c48f, fontSize: 32 });
    makeButton(this, W / 2 + 150, 688, 220, 74, 'MENU', () => this.go('Start'), { color: 0x3a86ff, fontSize: 32 });
    txt(this, W / 2, 750, 'ENTER = play again   •   ESC = menu', 20, '#b8b5ff');

    this.input.keyboard.on('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'Enter' || e.code === 'Space') this.go('Game');
      else if (e.code === 'Escape') this.go('Start');
    });
  }

  go(key) {
    if (this.leaving) return;
    this.leaving = true;
    this.cameras.main.fadeOut(250, 11, 6, 48);
    // run: null makes the Game scene build a brand-new run (Phaser would otherwise reuse the old scene data)
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start(key, { run: null }));
  }

  update(_t, delta) { this.starfield.update(delta); }
}
