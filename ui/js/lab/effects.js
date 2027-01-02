// Bir anlık etkiler: su sıçraması, toz, kabarcık, kıvılcım, duman, yaprak. Bittiğinde kendini kaldırır.
import { randomFrom } from '../random.js';
import { fade, glow, tone } from './draw.js';
import { Node } from './node.js';

const dot = (g, color, x, y, r) => { if (!(r > 0)) return; g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const ring = (g, color, thick, x, y, a, b) => { if (!(a > 0) || !(b > 0)) return; g.strokeStyle = color; g.lineWidth = thick; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.stroke(); };

/** Her etki: süresi, rengi, sesi, tanecik sayısı ve `s` saniye sonraki görüntüsü. Ölçüler `size` 1 içindir. */
const KINDS = {
  splash: { seconds: 1.5, tint: '#bfeaff', tune: 'dive', count: 20, draw(g, s, tint, bits) {
    for (const [a, b, c] of bits) { const turn = (a - 0.5) * 1.7, v = 220 + b * 230, y = -Math.cos(turn) * v * s + 510 * s * s; if (y < 5) dot(g, fade(tint, 0.85), Math.sin(turn) * v * s, y, (2.2 + c * 3.4) * (1 - s / 2)); }
    for (const d of [0, 0.16]) if (s > d) ring(g, fade(tint, Math.max(0, 0.8 - (s - d) * 0.8)), 2, 0, 0, (s - d) * 155, (s - d) * 14);
  } },
  dust: { seconds: 1.9, tint: '#9fb3bd', tune: 'press', count: 13, draw(g, s, tint, bits) {
    const far = 1 - (1 - Math.min(1, s / 1.4)) ** 3;
    bits.forEach(([a, b], i) => { const k = i / (bits.length - 1) - 0.5; dot(g, fade(tint, 0.34 * (1 - s / 1.9)), k * 210 * (0.35 + far), 3 - (1 - Math.abs(k) * 1.7) * 36 * far * (0.7 + a * 0.5), (7 + b * 10) * (0.5 + s * 0.9)); });
  } },
  bubbles: { seconds: 2.4, tint: '#c6efff', tune: '', count: 16, draw(g, s, tint, bits) {
    bits.forEach(([a, b, c], i) => { const t = s - (i / bits.length) * 1.1; if (t > 0 && t < 1.3) ring(g, fade(tint, 1 - t / 1.3), 1.4, (a - 0.5) * 34 + Math.sin(t * 5 + i) * 7, -t * (80 + b * 60), 2.4 + c * 4, 2.4 + c * 4); });
  } },
  sparks: { seconds: 0.9, tint: '#ffc15a', tune: 'tick', count: 22, draw(g, s, tint, bits) {
    g.lineCap = 'round';
    for (const [a, b, c] of bits) { const turn = a * 6.283, v = 120 + b * 260, at = (t) => [Math.cos(turn) * v * t, Math.sin(turn) * v * t + 260 * t * t], [x, y] = at(s), [u, w] = at(Math.max(0, s - 0.05)); g.strokeStyle = fade(tint, 1 - s / 0.9); g.lineWidth = 1.4 + c * 2; g.beginPath(); g.moveTo(u, w); g.lineTo(x, y); g.stroke(); }
    glow(g, 0, 0, 90, tint, 0.9 * (1 - s / 0.5));
  } },
  smoke: { seconds: 2.6, tint: '#a9b6c0', tune: '', count: 12, draw(g, s, tint, bits) {
    bits.forEach(([a, b], i) => { const t = s - (i / bits.length) * 0.9; if (t > 0 && t < 1.7) dot(g, fade(tint, 0.3 * (1 - t / 1.7)), (a - 0.5) * 20 + t * (10 + a * 26), -t * (54 + b * 34), 6 + t * 17); });
  } },
  leaves: { seconds: 2.8, tint: '#8cc862', tune: '', count: 14, draw(g, s, tint, bits) {
    for (const [a, b, c] of bits) { g.save(); g.translate((a - 0.5) * 240 + Math.sin(s * 2.4 + b * 6) * 26, -40 * b + s * (54 + c * 50)); g.rotate(s * 2 + a * 6); g.fillStyle = fade(tint, Math.min(1, (2.8 - s) * 1.6)); g.beginPath(); g.ellipse(0, 0, 9, 4, 0, 0, 7); g.fill(); g.restore(); }
  } },
};

export class Burst extends Node {
  constructor(kind, at, { size = 1, tint = '', ...more } = {}) {
    const own = KINDS[kind];
    if (!own) throw new Error(`stage.burst: there is no "${kind}"; use one of ${Object.keys(KINDS).join(', ')}`);
    super({ x: at.x, y: at.y, z: 3, scale: size, shown: 1, ...more });
    Object.assign(this, { own, color: tone(tint || own.tint), run: 0, bits: [] });
    const random = randomFrom(Math.round(at.x * 7 + at.y * 13) + kind.length);
    for (let i = 0; i < own.count; i++) this.bits.push([random(), random(), random()]);
  }

  step(dt, stage) {
    this.run += dt;
    if (this.run > this.own.seconds) stage.remove(this);
  }

  draw(g) { if (this.run < this.own.seconds) this.own.draw(g, this.run, this.color, this.bits); }
}

export const tuneOf = (kind) => KINDS[kind]?.tune ?? '';
