// Filmin zemini: lacivert boşluk, ince ızgara, ufka uzanan neon zemin, akan 0 ve 1'ler.
// Uygulamadaki arka planın sakin bir eşi; sahneler arasındaki sayısal yırtılma da burada.
import { randomFrom } from '../random.js';
import { FLOOR, H, STRIP, W, sheet, swing } from './look.js';

/** Akan rakamların satır yüksekliği ve bir sütundaki rakam sayısı. */
const CELL = 18, LONG = 17;
const HORIZON = 540;
/** Geçişte ekranı bölen satırların yüksekliği. */
const BAND = 24;

function paintBase(c) {
  const fill = c.createLinearGradient(0, 0, 0, STRIP);
  fill.addColorStop(0, '#060b15');
  fill.addColorStop(0.55, '#08121f');
  fill.addColorStop(1, '#060c16');
  c.fillStyle = fill;
  c.fillRect(0, 0, W, H);
  const light = c.createRadialGradient(W * 0.64, 260, 30, W * 0.64, 260, 760);
  light.addColorStop(0, 'rgba(8, 92, 120, .34)');
  light.addColorStop(0.5, 'rgba(8, 72, 100, .14)');
  light.addColorStop(1, 'rgba(8, 60, 90, 0)');
  c.fillStyle = light;
  c.fillRect(0, 0, W, STRIP);

  c.strokeStyle = 'rgba(96, 214, 232, .042)';
  c.lineWidth = 1;
  c.beginPath();
  for (let x = 32.5; x < W; x += 64) { c.moveTo(x, 0); c.lineTo(x, HORIZON); }
  for (let y = 28.5; y < HORIZON; y += 64) { c.moveTo(0, y); c.lineTo(W, y); }
  c.stroke();

  // Zemin: kaçış noktasından açılan çizgiler ve ufuk ışığı.
  const fade = c.createLinearGradient(0, HORIZON, 0, STRIP);
  fade.addColorStop(0, 'rgba(0, 226, 236, 0)');
  fade.addColorStop(1, 'rgba(0, 226, 236, .2)');
  c.strokeStyle = fade;
  c.beginPath();
  for (let i = -16; i <= 16; i++) { c.moveTo(W / 2 + i * 46, HORIZON); c.lineTo(W / 2 + i * 190, STRIP); }
  c.stroke();
  const glow = c.createLinearGradient(0, HORIZON - 70, 0, HORIZON + 46);
  glow.addColorStop(0, 'rgba(0, 200, 214, 0)');
  glow.addColorStop(0.6, 'rgba(0, 200, 214, .1)');
  glow.addColorStop(1, 'rgba(0, 200, 214, 0)');
  c.fillStyle = glow;
  c.fillRect(0, HORIZON - 70, W, 116);

  const dark = c.createRadialGradient(W / 2, 300, 420, W / 2, 300, 860);
  dark.addColorStop(0, 'rgba(2, 5, 10, 0)');
  dark.addColorStop(1, 'rgba(2, 5, 10, .62)');
  c.fillStyle = dark;
  c.fillRect(0, 0, W, STRIP);

  // Değişmeyen ince kum: koyu geçişler sıkıştırılınca basamaklanmasın.
  const random = randomFrom(50), image = c.getImageData(0, 0, W, STRIP);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() + random() - 1) * 4.5;
    for (let k = 0; k < 3; k++) image.data[i + k] += grain;
  }
  c.putImageData(image, 0, 0);
}

/** Aşağı indikçe parlayan bir rakam sütunu. */
const strip = (random) => sheet(14, LONG * CELL, (c) => {
  c.font = '600 14px "Cascadia Mono", Consolas, "Noto Sans Mono", monospace';
  c.textAlign = 'center';
  for (let i = 0; i < LONG; i++) {
    const head = i === LONG - 1;
    c.fillStyle = head ? '#c8fbff' : '#16d2de';
    c.globalAlpha = head ? 1 : ((i + 1) / LONG) ** 1.7 * 0.8;
    c.fillText(random() < 0.5 ? '0' : '1', 7, i * CELL + 14);
  }
});

export class Ground {
  constructor() {
    const random = randomFrom(4735);
    this.base = sheet(W, H, paintBase);
    this.halo = sheet(512, 512, (c) => {
      const light = c.createRadialGradient(256, 256, 0, 256, 256, 256);
      light.addColorStop(0, 'rgba(0, 178, 196, .5)');
      light.addColorStop(0.45, 'rgba(0, 140, 168, .18)');
      light.addColorStop(1, 'rgba(0, 120, 150, 0)');
      c.fillStyle = light;
      c.fillRect(0, 0, 512, 512);
    });
    this.seam = sheet(260, 8, (c) => {
      const light = c.createLinearGradient(0, 0, 260, 0);
      light.addColorStop(0, 'rgba(0, 226, 236, 0)');
      light.addColorStop(0.5, 'rgba(0, 240, 255, .42)');
      light.addColorStop(1, 'rgba(0, 226, 236, 0)');
      c.fillStyle = light;
      c.fillRect(0, 0, 260, 8);
    });
    this.strips = Array.from({ length: 7 }, () => strip(random));
    // Kenarlardaki sütunlar belirgin, yazının arkasındakiler soluktur.
    this.rain = Array.from({ length: 17 }, (_, i) => {
      const x = Math.round((i + 0.2 + random() * 0.6) * (W / 17));
      return { x, speed: 46 + random() * 74, phase: random() * 2000, level: x > 90 && x < W - 90 ? 0.11 + random() * 0.07 : 0.34 };
    });
    this.motes = Array.from({ length: 22 }, () => ({ x: random() * W, phase: random(), speed: 7 + random() * 15, size: 1.4 + random() * 1.8 }));
  }

  /** `light`: 50cr4735'in arkasındaki ışık { x, y, r, power }. */
  draw(ctx, time, light) {
    ctx.drawImage(this.base, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (light.power > 0) {
      ctx.globalAlpha = light.power;
      ctx.drawImage(this.halo, light.x - light.r, light.y - light.r, light.r * 2, light.r * 2);
    }
    const high = LONG * CELL;
    this.rain.forEach((drop, i) => {
      // Sütun satır satır iner; rakamlar kaymaz, ışık yer değiştirir.
      const y = Math.floor(((time * drop.speed + drop.phase) % (FLOOR + high + 260)) / CELL) * CELL - high;
      // Köşelerdeki yazıların üstünden geçmez.
      const cut = drop.x < 140 || drop.x > W - 110 ? Math.max(0, 3 * CELL - y) : 0;
      if (cut >= high) return;
      ctx.globalAlpha = drop.level;
      ctx.drawImage(this.strips[(i + Math.floor(time * 1.6 + drop.phase)) % this.strips.length], 0, cut, 14, high - cut, drop.x, y + cut, 14, high - cut);
    });
    ctx.strokeStyle = '#00e2ec';
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const z = (i + ((time * 0.35) % 1)) / 6;
      ctx.globalAlpha = 0.2 * z;
      ctx.beginPath();
      ctx.moveTo(0, HORIZON + (STRIP - HORIZON) * z * z);
      ctx.lineTo(W, HORIZON + (STRIP - HORIZON) * z * z);
      ctx.stroke();
    }
    ctx.fillStyle = '#6ff3f4';
    for (const { x, phase, speed, size } of this.motes) {
      const way = (phase + (time * speed) / FLOOR) % 1;
      ctx.globalAlpha = Math.sin(way * Math.PI) * 0.4;
      ctx.fillRect(x + Math.sin(time * 0.4 + phase * 9) * 8, FLOOR * (1 - way), size, size);
    }
    ctx.restore();
  }

  /**
   * Sahne geçişi: sağdan sola geçen sayısal yırtık. `before` ve `after` iki yandaki
   * sahneleri çizer; her satırın kenarı başka yerdedir.
   */
  tear(ctx, turn, time, before, after) {
    const p = swing(turn), rows = Math.ceil(STRIP / BAND), random = randomFrom(Math.floor(time * 20) * 131 + 7);
    const wild = Math.sin(Math.PI * p) * 110, at = W + 130 - p * (W + 260);
    const edges = Array.from({ length: rows }, () => at + (random() - 0.5) * wild);
    for (const [draw, left] of [[before, true], [after, false]]) {
      ctx.save();
      ctx.beginPath();
      edges.forEach((x, i) => (left ? ctx.rect(0, i * BAND, Math.max(0, x), BAND) : ctx.rect(Math.max(0, x), i * BAND, W, BAND)));
      ctx.clip();
      draw();
      ctx.restore();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.seam, at - 130, 0, 260, STRIP);
    edges.forEach((x, i) => {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#a8fbff';
      ctx.fillRect(x - 1.5, i * BAND, 3, BAND);
      ctx.fillStyle = '#00d8e4';
      for (let k = 0; k < 3; k++) {
        ctx.globalAlpha = 0.1 + random() * 0.3;
        ctx.fillRect(x + (random() - 0.35) * 190, i * BAND + Math.floor(random() * 3) * 8, 10 + random() * 54, 7);
      }
    });
    ctx.restore();
  }
}
