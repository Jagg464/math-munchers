// All art is drawn in code with Phaser Graphics, then baked into textures.
const gfx = (scene) => scene.make.graphics({ x: 0, y: 0 }, false);

function starPoints(cx, cy, outer, inner, n) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

export const ROCK_COUNT = 4;

export function makeTextures(scene) {
  // Starfield layers
  [['stars_far', 160, 1, 0.55], ['stars_mid', 60, 1.6, 0.8], ['stars_near', 22, 2.4, 1]].forEach(([key, count, r, a]) => {
    const g = gfx(scene);
    const tints = [0xffffff, 0xcfe8ff, 0xffe9c4, 0xffd6f5];
    for (let i = 0; i < count; i++) {
      g.fillStyle(tints[i % tints.length], a * (0.5 + Math.random() * 0.5));
      g.fillCircle(Math.random() * 512, Math.random() * 512, r * (0.6 + Math.random() * 0.6));
    }
    g.generateTexture(key, 512, 512);
    g.destroy();
  });

  // Soft blobs: nebula and glow
  [['nebula', 128, 26], ['glow', 40, 14]].forEach(([key, R, steps]) => {
    const g = gfx(scene);
    for (let i = 0; i < steps; i++) {
      g.fillStyle(0xffffff, 0.05);
      g.fillCircle(R, R, R - (i * R) / steps);
    }
    g.generateTexture(key, R * 2, R * 2);
    g.destroy();
  });

  // Particles
  {
    const g = gfx(scene);
    g.fillStyle(0xffffff, 0.35); g.fillCircle(8, 8, 8);
    g.fillStyle(0xffffff, 1); g.fillCircle(8, 8, 4.5);
    g.generateTexture('spark', 16, 16); g.destroy();
  }
  {
    const g = gfx(scene);
    g.fillStyle(0xffffff, 1); g.fillPoints(starPoints(12, 12, 11.5, 5, 5), true);
    g.generateTexture('star', 24, 24); g.destroy();
  }
  {
    const g = gfx(scene);
    g.fillStyle(0xffffff, 1); g.fillRect(0, 0, 10, 6);
    g.generateTexture('confetti', 10, 6); g.destroy();
  }

  // Player ship (points up)
  {
    const g = gfx(scene);
    g.fillStyle(0xff9f1c, 1); g.fillTriangle(36, 74, 60, 74, 48, 95);
    g.fillStyle(0xffe066, 1); g.fillTriangle(41, 74, 55, 74, 48, 87);
    g.fillStyle(0xe63946, 1);
    g.fillTriangle(48, 30, 10, 76, 48, 64);
    g.fillTriangle(48, 30, 86, 76, 48, 64);
    g.lineStyle(3, 0x1b1033, 1);
    g.strokeTriangle(48, 30, 10, 76, 48, 64);
    g.strokeTriangle(48, 30, 86, 76, 48, 64);
    g.fillStyle(0xf4f6ff, 1); g.fillEllipse(48, 46, 34, 62);
    g.fillStyle(0x3a86ff, 1); g.fillRect(32, 56, 32, 7);
    g.fillStyle(0x4cc9f0, 1); g.fillCircle(48, 37, 10);
    g.fillStyle(0xffffff, 0.85); g.fillCircle(44.5, 33.5, 3.5);
    g.lineStyle(3, 0x1b1033, 1); g.strokeEllipse(48, 46, 34, 62); g.strokeCircle(48, 37, 10);
    g.generateTexture('ship', 96, 96); g.destroy();
  }

  // Asteroid tiles in 4 colours
  const ROCKS = [
    [0xb3a6ff, 0x7a68d8, 0x3d2f8f],
    [0x8fd0ff, 0x4a8ad6, 0x22477f],
    [0xf0b98a, 0xb27a4c, 0x6b4428],
    [0x9ff0c9, 0x3fae86, 0x1f6b52],
  ];
  ROCKS.forEach(([light, base, dark], idx) => {
    const g = gfx(scene);
    g.fillStyle(0x000000, 0.3); g.fillRoundedRect(7, 11, 125, 82, 32);
    g.fillStyle(base, 1);
    g.fillRoundedRect(4, 4, 126, 82, 32);
    g.fillCircle(26, 26, 20);
    g.fillCircle(108, 64, 21);
    g.fillStyle(light, 0.85); g.fillEllipse(50, 24, 72, 20);
    g.fillStyle(dark, 0.5);
    g.fillCircle(106, 26, 9); g.fillCircle(24, 66, 8); g.fillCircle(118, 50, 5); g.fillCircle(78, 76, 5);
    g.fillStyle(light, 0.45); g.fillCircle(104, 23, 3.5); g.fillCircle(22, 63, 3);
    g.lineStyle(4, dark, 1); g.strokeRoundedRect(4, 4, 126, 82, 32);
    g.generateTexture('rock' + idx, 136, 96); g.destroy();
  });

  // Drone (patrols)
  {
    const g = gfx(scene);
    g.lineStyle(3, 0xffffff, 0.9); g.lineBetween(40, 15, 40, 6);
    g.fillStyle(0xffe066, 1); g.fillCircle(40, 6, 4.5);
    g.fillStyle(0xffd1dc, 1); g.fillEllipse(40, 29, 40, 32);
    g.lineStyle(3, 0x1b1033, 1); g.strokeEllipse(40, 29, 40, 32);
    g.fillStyle(0xffffff, 1); g.fillCircle(40, 28, 10);
    g.fillStyle(0x1b1033, 1); g.fillCircle(40, 30, 5.5);
    g.fillStyle(0xffffff, 1); g.fillCircle(38, 27, 2);
    g.fillStyle(0xff4d6d, 1); g.fillEllipse(40, 46, 76, 24);
    g.fillStyle(0xc9184a, 1); g.fillEllipse(40, 52, 58, 9);
    g.fillStyle(0xffe066, 1); [16, 28, 40, 52, 64].forEach((x) => g.fillCircle(x, 45, 3.3));
    g.lineStyle(3, 0x1b1033, 1); g.strokeEllipse(40, 46, 76, 24);
    g.generateTexture('drone', 80, 72); g.destroy();
  }

  // Glober alien (chases)
  {
    const g = gfx(scene);
    g.lineStyle(3, 0x9ef01a, 1); g.lineBetween(26, 22, 17, 8); g.lineBetween(46, 22, 55, 8);
    g.fillStyle(0xff70a6, 1); g.fillCircle(17, 7, 5.5); g.fillCircle(55, 7, 5.5);
    g.fillStyle(0x70e000, 1); g.fillCircle(36, 43, 26);
    g.fillStyle(0xb5f44a, 1); g.fillEllipse(36, 55, 30, 16);
    g.fillStyle(0x38b000, 1); g.fillCircle(18, 36, 4); g.fillCircle(55, 48, 3);
    g.fillStyle(0xffffff, 1); g.fillCircle(27, 39, 8.5); g.fillCircle(45, 39, 8.5);
    g.fillStyle(0x1b1033, 1); g.fillCircle(29, 41, 4.2); g.fillCircle(47, 41, 4.2);
    g.lineStyle(3, 0x1b1033, 1); g.lineBetween(18, 28, 32, 32); g.lineBetween(54, 28, 40, 32);
    g.fillStyle(0x1b1033, 1); g.fillEllipse(36, 57, 22, 10);
    g.fillStyle(0xffffff, 1); g.fillTriangle(29, 53, 33, 53, 31, 57); g.fillTriangle(39, 53, 43, 53, 41, 57);
    g.lineStyle(3, 0x1b1033, 1); g.strokeCircle(36, 43, 26);
    g.generateTexture('alien', 72, 76); g.destroy();
  }
}
