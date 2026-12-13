import Phaser from 'phaser';
import { W, H } from '../config.js';

/** Gradient sky + drifting nebulas + 3 parallax star layers. */
export class Starfield {
  constructor(scene) {
    const g = scene.add.graphics().setDepth(-10);
    g.fillGradientStyle(0x0b0630, 0x0b0630, 0x2a0f5c, 0x0f2a5c, 1);
    g.fillRect(0, 0, W, H);
    [[0xff4fd8, 180, 170], [0x4cc9f0, 840, 600], [0x7b2cbf, 560, 330]].forEach(([tint, x, y], i) => {
      const n = scene.add.image(x, y, 'nebula').setTint(tint).setAlpha(0.32).setScale(2.6)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(-9);
      scene.tweens.add({ targets: n, x: x + 50, y: y + 25, scale: 3, duration: 9000 + i * 2500, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    });
    this.layers = [['stars_far', 0.008], ['stars_mid', 0.022], ['stars_near', 0.05]].map(([k, s]) => ({
      ts: scene.add.tileSprite(0, 0, W, H, k).setOrigin(0).setDepth(-8),
      s,
    }));
  }

  update(delta) {
    for (const l of this.layers) l.ts.tilePositionY -= l.s * delta;
  }
}
