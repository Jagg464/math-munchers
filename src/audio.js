// Tiny WebAudio synth: every sound is generated, no audio files needed.
import { getMuted, setMuted } from './storage.js';

let ctx = null;
let muted = getMuted();

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { ctx = new C(); } catch { return null; }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq, dur, { type = 'sine', vol = 0.12, slide = 0, delay = 0 } = {}) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.03);
}

const arp = (notes, step, opts) => notes.forEach((f, i) => tone(f, step * 1.6, { ...opts, delay: i * step }));

export const sfx = {
  isMuted: () => muted,
  toggleMute() { muted = !muted; setMuted(muted); if (!muted) this.click(); return muted; },
  click: () => tone(880, 0.05, { type: 'triangle', vol: 0.06 }),
  move: () => tone(620, 0.045, { type: 'triangle', vol: 0.04 }),
  bump: () => tone(130, 0.07, { type: 'square', vol: 0.04 }),
  munch(combo = 1) {
    const base = 440 * Math.pow(2, Math.min(combo, 12) / 12);
    tone(base, 0.08, { type: 'square', vol: 0.06 });
    tone(base * 1.5, 0.12, { type: 'triangle', vol: 0.08, delay: 0.06 });
  },
  combo: () => arp([784, 988, 1175, 1568], 0.06, { type: 'triangle', vol: 0.07 }),
  wrong() {
    tone(240, 0.25, { type: 'sawtooth', vol: 0.07, slide: -120 });
    tone(170, 0.3, { type: 'square', vol: 0.04, delay: 0.12, slide: -60 });
  },
  hit: () => tone(320, 0.45, { type: 'sawtooth', vol: 0.09, slide: -260 }),
  levelUp: () => arp([523, 659, 784, 1047, 1319], 0.09, { type: 'triangle', vol: 0.08 }),
  gameOver: () => arp([392, 330, 262, 196], 0.2, { type: 'triangle', vol: 0.08 }),
  bonus: () => arp([660, 880, 1320], 0.07, { type: 'square', vol: 0.05 }),
};
