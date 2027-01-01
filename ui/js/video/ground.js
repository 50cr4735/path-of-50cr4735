// Filmin zemini: düz lacivert boşluk ve 50cr4735'in arkasındaki ışık. Üstünde hiçbir şey kımıldamaz,
// göz yalnızca anlatılana gitsin. Sahneler arasındaki sayısal yırtılma da burada.
import { randomFrom } from '../random.js';
import { H, STRIP, W, sheet, swing } from './look.js';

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

export class Ground {
  constructor() {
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
  }

  /** `light`: 50cr4735'in arkasındaki ışık { x, y, r, power }. */
  draw(ctx, light) {
    ctx.drawImage(this.base, 0, 0);
    if (light.power <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = light.power;
    ctx.drawImage(this.halo, light.x - light.r, light.y - light.r, light.r * 2, light.r * 2);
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
