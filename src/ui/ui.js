import Phaser from 'phaser';
import { FONT } from '../config.js';
import { sfx } from '../audio.js';

export function txt(scene, x, y, str, size = 28, color = '#ffffff', extra = {}) {
  return scene.add.text(x, y, str, {
    fontFamily: FONT,
    fontSize: `${size}px`,
    fontStyle: 'bold',
    color,
    stroke: '#1b1033',
    strokeThickness: Math.max(3, Math.round(size / 6)),
    align: 'center',
    padding: { x: 6, y: 6 },
    ...extra,
  }).setOrigin(0.5);
}

export function panel(scene, x, y, w, h, { fill = 0x1a1150, alpha = 0.92, border = 0x8a7dff, radius = 24 } = {}) {
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.35); g.fillRoundedRect(x - w / 2 + 6, y - h / 2 + 10, w, h, radius);
  g.fillStyle(fill, alpha); g.fillRoundedRect(x - w / 2, y - h / 2, w, h, radius);
  g.lineStyle(4, border, 1); g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, radius);
  return g;
}

/** Chunky cartoon button. Returns a container with setLabel / setColor / setEnabled helpers. */
export function makeButton(scene, x, y, w, h, label, onClick, opts = {}) {
  let color = opts.color ?? 0x3a86ff;
  const r = Math.min(22, h / 2);
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  let enabled = true;
  const draw = (hover) => {
    const fill = hover ? Phaser.Display.Color.IntegerToColor(color).lighten(12).color : color;
    g.clear();
    g.fillStyle(0x000000, 0.4); g.fillRoundedRect(-w / 2 + 3, -h / 2 + 7, w, h, r);
    g.fillStyle(fill, 1); g.fillRoundedRect(-w / 2, -h / 2, w, h, r);
    g.fillStyle(0xffffff, 0.2); g.fillRoundedRect(-w / 2 + 7, -h / 2 + 5, w - 14, h * 0.38, r * 0.7);
    g.lineStyle(3, 0xffffff, 0.9); g.strokeRoundedRect(-w / 2, -h / 2, w, h, r);
  };
  draw(false);
  const t = txt(scene, 0, 0, label, opts.fontSize ?? 30, '#ffffff');
  c.add([g, t]);
  c.setSize(w, h);
  c.setInteractive({ useHandCursor: true });
  c.on('pointerover', () => draw(true));
  c.on('pointerout', () => draw(false));
  c.on('pointerdown', () => {
    if (!enabled) return;
    scene.tweens.add({ targets: c, scale: 0.92, duration: 70, yoyo: true });
    if (!opts.silent) sfx.click();
    onClick();
  });
  c.setLabel = (s) => { t.setText(s); return c; };
  c.setColor = (col) => { color = col; draw(false); return c; };
  c.setEnabled = (e) => { enabled = e; c.setAlpha(e ? 1 : 0.85); return c; };
  c.label = t;
  return c;
}
