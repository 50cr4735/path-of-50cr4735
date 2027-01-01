// Filmin zemini: her zaman uygulamanın lacivert boşluğu. Üstüne dersin kendi çizdiği bir manzara gelebilir.
import { Ground } from '../video/ground.js';
import { C, H, STRIP, W } from '../video/look.js';
import { mood } from './mood.js';

const DARK = { power: 0 };

export class Setting {
  constructor() { this.ground = new Ground(); }

  /** Yuvarlak pencerede duran 50cr4735'in arkasına ışık düşmez. */
  draw(ctx, stage) { this.ground.draw(ctx, mood.neon ? stage.host.light() : DARK); }

  /** Kamerayla birlikte kayan manzara; `middle`: kameranın ekrandaki ortası. */
  scenery(ctx, stage, middle) {
    const { density: d, camera: { x, y, zoom } } = stage;
    for (const view of stage.views) {
      if (!(view.shown > 0) || view.broken) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, STRIP);
      ctx.clip();
      ctx.globalAlpha = Math.min(1, view.shown);
      ctx.setTransform(d * zoom, 0, 0, d * zoom, d * (middle.x - x * zoom), d * (middle.y - y * zoom));
      try { view.draw(ctx, stage); } catch (error) {
        if (stage.strict) throw error;
        view.broken = true;
        // Yarım kalan çizimin açık bıraktığı katmanlar kapanır.
        ctx.reset();
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.fillStyle = C.bg;
        ctx.fillRect(0, 0, W, H);
        this.draw(ctx, stage);
        continue;
      }
      ctx.restore();
    }
  }
}

/** 50cr4735'in, görünümünü seçen filmlerde durduğu yuvarlak pencere. */
export function porthole(ctx, x, y, r, draw) {
  ctx.save();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.clip();
  const fill = ctx.createRadialGradient(x, y - r * 0.2, r * 0.1, x, y, r);
  fill.addColorStop(0, '#16394a');
  fill.addColorStop(1, '#07121c');
  ctx.fillStyle = fill;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  draw();
  ctx.restore();
  ctx.strokeStyle = C.accent;
  ctx.lineWidth = Math.max(3, r * 0.025);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.stroke();
  ctx.restore();
}
