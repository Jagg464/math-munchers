import Phaser from 'phaser';
import { W, H } from '../config.js';
import { Starfield } from '../ui/Starfield.js';
import { txt, panel, makeButton } from '../ui/ui.js';
import { getBest } from '../storage.js';
import { TIERS } from '../config.js';
import { getStartRating, practiceNote, resetProgress, hasPlayed } from '../logic/progress.js';
import { tierIndex } from '../logic/levels.js';
import { sfx } from '../audio.js';

export default class StartScene extends Phaser.Scene {
  constructor() { super('Start'); }

  create() {
    this.leaving = false;
    this.help = null;
    this.confirm = null;
    this.starfield = new Starfield(this);
    this.cameras.main.fadeIn(300);

    // Floating decorative asteroids
    [[130, 340, '6 × 4', 0], [895, 340, '7 × 8', 1], [150, 590, '45 ÷ 5', 2], [880, 600, '9 × 9', 3]].forEach(([x, y, s, i]) => {
      const c = this.add.container(x, y, [this.add.image(0, 0, 'rock' + i), txt(this, 0, 0, s, 32)]).setScale(0.85).setAlpha(0.9);
      this.tweens.add({ targets: c, y: y - 18, angle: i % 2 ? 6 : -6, duration: 2200 + i * 300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    });

    const title = txt(this, W / 2, 120, 'MATH MUNCHERS', 84, '#ffd23f', { strokeThickness: 12 });
    title.setShadow(0, 8, '#ff006e', 0, true, true);
    const badge = txt(this, W / 2 + 330, 70, '2.0', 50, '#4cc9f0', { strokeThickness: 9 }).setAngle(12);
    this.tweens.add({ targets: badge, scale: 1.15, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.tweens.add({ targets: title, y: 128, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    txt(this, W / 2, 200, 'SPACE RANGERS', 36, '#7bdff2');
    txt(this, W / 2, 248, 'Munch the right asteroids. Dodge the drones!', 26, '#ffffff');

    const ship = this.add.image(W / 2, 340, 'ship').setScale(1.1);
    this.tweens.add({ targets: ship, y: 326, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    const flame = this.add.particles(0, 0, 'spark', {
      speed: { min: 60, max: 140 }, angle: { min: 80, max: 100 }, lifespan: 450,
      scale: { start: 0.9, end: 0 }, tint: [0xffd23f, 0xff6b35, 0xff006e], blendMode: 'ADD', frequency: 25,
    });
    flame.startFollow(ship, 0, 48);
    flame.setDepth(-1);

    makeButton(this, W / 2, 470, 320, 86, 'PLAY  ▶', () => this.play(), { color: 0x06c48f, fontSize: 42 });
    makeButton(this, W / 2, 572, 320, 66, 'HOW TO PLAY', () => this.showHelp(), { color: 0x3a86ff, fontSize: 30 });
    this.soundBtn = makeButton(this, 100, 750, 160, 44, '', () => this.toggleSound(), { color: 0x7b2cbf, fontSize: 22, silent: true });
    this.refreshSound();

    txt(this, W / 2, 652, `HIGH SCORE: ${getBest().toLocaleString()}`, 32, '#ffe066');
    if (hasPlayed()) txt(this, W / 2, 692, `Your rank: ${TIERS[tierIndex(getStartRating())].name}`, 20, '#80ffdb', { strokeThickness: 4 });
    const note = practiceNote();
    if (note) txt(this, W / 2, 722, note, 20, '#ffe066', { strokeThickness: 4, wordWrap: { width: 860 } });
    txt(this, W / 2, 764, 'ENTER = play   •   H = how to play   •   M = sound on/off', 18, '#b8b5ff', { strokeThickness: 3 });
    makeButton(this, W - 100, 750, 170, 44, 'PARENT: RESET', () => this.showReset(), { color: 0x5a189a, fontSize: 17 });

    this.input.keyboard.addCapture('UP,DOWN,LEFT,RIGHT,SPACE');
    this.input.keyboard.on('keydown', (e) => {
      if (this.help) {
        if (['Escape', 'Enter', 'Space', 'KeyH'].includes(e.code)) this.hideHelp();
        return;
      }
      if (this.confirm) {
        if (e.code === 'Escape') this.hideReset();
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') this.play();
      else if (e.code === 'KeyH') this.showHelp();
      else if (e.code === 'KeyM') this.toggleSound();
    });
  }

  refreshSound() { this.soundBtn.setLabel(sfx.isMuted() ? 'SOUND: OFF' : 'SOUND: ON'); }
  toggleSound() { sfx.toggleMute(); this.refreshSound(); }

  play() {
    if (this.leaving) return;
    this.leaving = true;
    sfx.click();
    this.cameras.main.fadeOut(250, 11, 6, 48);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Game', { run: null }));
  }

  showHelp() {
    if (this.help) return;
    sfx.click();
    const c = this.add.container(0, 0).setDepth(50);
    const dim = this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.6).setInteractive();
    c.add([dim, panel(this, W / 2, H / 2, 880, 700)]);
    c.add(txt(this, W / 2, 95, 'HOW TO PLAY', 46, '#ffd23f'));
    const lines = [
      '1. Read the MISSION at the top of the screen.',
      '2. Fly with the ARROW keys or W A S D.',
      '    Tablet: tap a rock next to you, swipe, or use the arrows.',
      '3. Press SPACE or ENTER, or tap the MUNCH! button.',
      '4. Munch EVERY rock that matches the mission to win the level.',
      '5. Oops? You see the answer, and a new rock pops in.',
      '6. Enemies only bump you back. You can never lose!',
      'COMBO: munch right answers in a row for x2, x3, x4 points!',
      'Go fast for a TIME BONUS.  P = pause.  MENU = finish.',
    ];
    lines.forEach((s, i) => c.add(txt(this, 110, 146 + i * 40, s, 24, i >= 6 ? '#7bdff2' : '#ffffff').setOrigin(0, 0.5)));
    c.add(this.add.image(200, 545, 'drone').setScale(0.9));
    c.add(txt(this, 250, 545, 'DRONE: flies back and forth', 24, '#ff8fa3').setOrigin(0, 0.5));
    c.add(this.add.image(200, 615, 'alien').setScale(0.85));
    c.add(txt(this, 250, 615, 'GLOBER: chases you! (level 3+)', 24, '#9ef01a').setOrigin(0, 0.5));
    c.add(makeButton(this, W / 2, 700, 240, 64, 'GOT IT!', () => this.hideHelp(), { color: 0x06c48f }));
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 200 });
    this.help = c;
  }

  showReset() {
    if (this.help || this.confirm) return;
    sfx.click();
    const c = this.add.container(0, 0).setDepth(60);
    c.add([this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.7).setInteractive(), panel(this, W / 2, H / 2, 720, 380, { border: 0xff4d6d })]);
    c.add(txt(this, W / 2, 275, 'PARENT: RESET PROGRESS?', 38, '#ffd23f'));
    c.add(txt(this, W / 2, 365, 'This clears the skill rank and the practice spots\n(missed facts and words) on this device.\nThe high score stays.', 24, '#ffffff', { align: 'center' }));
    c.add(makeButton(this, W / 2 - 160, 490, 280, 74, 'YES, RESET', () => { resetProgress(); this.scene.restart(); }, { color: 0xe63946, fontSize: 30 }));
    c.add(makeButton(this, W / 2 + 160, 490, 240, 74, 'CANCEL', () => this.hideReset(), { color: 0x3a86ff, fontSize: 30 }));
    this.confirm = c;
  }

  hideReset() {
    if (!this.confirm) return;
    this.confirm.destroy();
    this.confirm = null;
  }

  hideHelp() {
    if (!this.help) return;
    this.help.destroy();
    this.help = null;
  }

  update(_t, delta) { this.starfield.update(delta); }
}
