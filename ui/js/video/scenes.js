// Ders videosunun kareleri. Her ders dönen bir vazonun üstündeki friz gibidir: sahneler
// yan yana durur, vazo döndükçe sıradaki sahne gelir. Sokrates ve altyazı yerinde kalır.
import { drawSocrates } from '../mascot.js';
import { GLYPHS, GLYPH_STEP, SHIP, meanderPath, randomFrom, templePaths } from '../shapes.js';
import { diagram } from './diagram.js';
import { C, ease, unit } from './look.js';
import { FPS } from './timeline.js';
import { Type, plain, raise } from './type.js';

export const W = 1280, H = 720;

const FLOOR = 616, STRIP = 640;
/** Vazonun bir sahne dönme süresi ve sahneleri ayıran dikey bandın eni. */
const TURN = 0.9, BAND = 48;
/** Başlıkların sol kenarı, içeriğin sol kenarı (Sokrates'in sağı) ve ortak sağ kenar. */
const LEFT = 84, BODY = 356, RIGHT = 1206;

const swing = (value) => { const p = unit(value); return p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2; };
const spring = (value) => { const p = unit(value) - 1; return 1 + 2.7 * p ** 3 + 1.7 * p * p; };

// ---- Zeminler -----------------------------------------------------------------

/** Bir kez çizilip her karede kopyalanan yüzey. */
function sheet(width, height, paint) {
  const canvas = new OffscreenCanvas(width, height);
  paint(canvas.getContext('2d'));
  return canvas;
}

function frieze(ctx, x, y, width, height, ground, color, size) {
  const count = Math.round(width / (5 * size)), fit = width / (count * 5);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.fillStyle = ground;
  ctx.fillRect(x, y, width, height);
  ctx.translate(x, y + (height - 4 * size) / 2);
  ctx.scale(fit, size);
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.56;
  ctx.stroke(new Path2D(meanderPath(count)));
  ctx.restore();
}

/** Çömlekçi çarkının bıraktığı ince yatay izler. */
function turned(ctx, random, colors, count) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(0, random() * FLOOR, W, 0.8 + random() * 3);
  }
}

const GROUNDS = {
  paper: (ctx, random) => {
    ctx.fillStyle = C.paper;
    ctx.fillRect(0, 0, W, FLOOR);
    for (let i = 0; i < 520; i++) {
      const across = i % 4 !== 0, length = 120 + random() * 520, x = random() * W - 60, y = random() * FLOOR;
      ctx.strokeStyle = random() < 0.55 ? 'rgba(140, 96, 48, .075)' : 'rgba(255, 252, 240, .24)';
      ctx.lineWidth = 0.7 + random() * 1.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      if (across) ctx.lineTo(x + length, y + (random() - 0.5) * 5);
      else ctx.lineTo(x + (random() - 0.5) * 5, y + length * 0.7);
      ctx.stroke();
    }
    const edge = ctx.createRadialGradient(W * 0.55, FLOOR * 0.48, 280, W * 0.55, FLOOR * 0.48, 820);
    edge.addColorStop(0, 'rgba(150, 92, 40, 0)');
    edge.addColorStop(1, 'rgba(150, 92, 40, .3)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, W, FLOOR);
  },
  clay: (ctx, random) => {
    const fill = ctx.createLinearGradient(0, 0, 0, FLOOR);
    fill.addColorStop(0, '#de7544');
    fill.addColorStop(1, '#c9592b');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, W, FLOOR);
    turned(ctx, random, ['rgba(255, 214, 170, .05)', 'rgba(110, 40, 12, .06)'], 90);
  },
  ink: (ctx, random) => {
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, FLOOR);
    const sheen = ctx.createRadialGradient(W * 0.68, 60, 40, W * 0.68, 60, 900);
    sheen.addColorStop(0, 'rgba(132, 86, 56, .34)');
    sheen.addColorStop(1, 'rgba(132, 86, 56, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, FLOOR);
    turned(ctx, random, ['rgba(255, 220, 180, .016)', 'rgba(0, 0, 0, .12)'], 70);
  },
};

/** Zemin rengine göre: başlık, metin, üst bant ve bant deseni renkleri. */
const TONES = {
  paper: { heading: C.ink, text: C.ink, soft: C.faint, band: C.ink, key: C.clay },
  clay: { heading: C.ink, text: C.ink, soft: '#4a1d0a', band: C.ink, key: C.clayHi },
  ink: { heading: C.bone, text: C.bone, soft: C.bone2, band: C.clay, key: C.ink },
};

const GROUND_OF = { title: 'clay', compare: 'paper', code: 'ink', recap: 'ink' };

// ---- Sahne türleri: her biri (film, entry, t) alır; t sahnenin başından saniye -------

const KINDS = {
  title(f, entry, t) {
    const { ctx, type } = f, { scene } = entry;
    const first = entry.index === 0;
    f.sun(1022, 500 - 230 * ease((t + 0.3) / 2.6), 192, t);
    f.sea(t, 0);
    if (first) f.ship(560 + 190 * ease((t + 0.4) / 6) + t * 5, 556, 1.16, t);
    else f.temple(760, 566, 1.08);
    f.sea(t, 1);
    const tag = type.fit(f.labels.step, { width: 400, max: 27, weight: 600 });
    f.appear((t - 0.25) / 0.5, -24, () => {
      ctx.fillStyle = C.ink;
      ctx.fillRect(LEFT, 74, tag.width + 36, 44);
      type.draw(tag, LEFT + 18, 74 + (44 - tag.height) / 2, { color: C.gold });
    });
    const heading = type.fit(plain(scene.heading), { width: 760, height: 172, max: 86, min: 34, rows: 3, weight: 700, leading: 1.02, balance: true });
    type.draw(heading, LEFT, 132, { color: C.ink, reveal: ease((t - 0.45) / 1) });
    const hook = type.fit(plain(scene.body), { width: 620, max: 35, min: 22, rows: 2, style: 'italic', leading: 1.18 });
    f.appear((t - 1.3) / 0.7, 0, () => type.draw(hook, LEFT + 2, 144 + heading.height, { color: C.ink }), 14);
  },

  points(f, entry, t) {
    const top = f.heading(entry, t), { ctx, type } = f;
    for (const [k, { block, y }] of f.rows(entry.scene.items, { x: BODY + 62, top, max: 45, weight: 600, loose: 44 }).entries()) {
      const p = f.cue(entry, t, k);
      f.key(BODY + 4, y + block.pitch / 2 - 17, 8.4, p, k === f.latest(entry, t) ? C.clayLo : C.ink);
      f.appear(p, 30, () => type.draw(block, BODY + 62, y, { color: C.ink }));
    }
    ctx.globalAlpha = 1;
  },

  definition(f, entry, t) {
    const { ctx, type } = f, { scene } = entry;
    const term = type.fit(plain(scene.heading), { width: RIGHT - LEFT, height: 100, max: 84, min: 34, rows: 2, weight: 700, leading: 1.04, balance: true });
    type.draw(term, LEFT, 76, { color: C.clayLo, reveal: ease((t - 0.1) / 0.8) });
    const top = 76 + term.height + 26, shard = Boolean(scene.note);
    const body = type.fit(plain(scene.body), { width: RIGHT - BODY - 34, height: (shard ? 420 : 560) - top, max: 46, min: 24, leading: 1.26 });
    const grow = ease((t - 0.5) / 0.7);
    ctx.fillStyle = C.ink;
    ctx.fillRect(BODY, top + 4, 7, (body.height - 6) * grow);
    type.draw(body, BODY + 34, top, { color: C.ink, reveal: ease((t - 0.7) / 1.8) });
    if (!shard) return;
    // Gündelik benzetme bir çömlek kırığının (ostrakon) üstündedir.
    const p = f.cue(entry, t, 0, 0.5);
    if (p <= 0) return;
    const note = type.fit(plain(scene.note), { width: 540, height: 96, max: 33, min: 20, style: 'italic', rows: 3, balance: true });
    const w = note.width + 132, h = Math.max(116, note.height + 62), cy = Math.min(596 - h / 2, top + body.height + 40 + h / 2);
    ctx.save();
    ctx.translate(RIGHT - w / 2 - 10, cy - 260 * (1 - ease(p)) ** 2);
    ctx.rotate(-0.035 + (1 - spring(p)) * 0.5);
    f.shard(w, h);
    type.draw(note, 0, -note.height / 2, { color: C.ink, align: 'center' });
    ctx.restore();
  },

  compare(f, entry, t) {
    const { ctx, type } = f, { scene } = entry;
    const top = f.heading(entry, t) - 6, bottom = 596, gap = 20;
    const width = (RIGHT + 26 - BODY - gap) / 2, split = scene.left_items.length;
    // Siyah figür ile kırmızı figür: aynı vazonun iki yüzü.
    [[scene.left_title, scene.left_items, 0, C.ink, C.clayHi, C.bone], [scene.right_title, scene.right_items, split, C.clay, C.ink, C.ink]]
      .forEach(([title, items, offset, ground, accent, color], side) => {
        const x = BODY + side * (width + gap);
        const open = ease((t - 0.25 - side * 0.22) / 0.7);
        if (open <= 0) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, bottom - (bottom - top) * open, width, (bottom - top) * open);
        ctx.clip();
        ctx.fillStyle = ground;
        ctx.fillRect(x, top, width, bottom - top);
        ctx.drawImage(f.plate(width, ground, accent), x, bottom - 24);
        const head = type.fit(plain(title), { width: width - 56, height: 74, max: 36, min: 20, rows: 2, weight: 700, leading: 1.06, balance: true });
        type.draw(head, x + 28, top + 20, { color: accent });
        const line = top + 32 + head.height;
        ctx.fillStyle = accent;
        ctx.fillRect(x + 28, line, (width - 56) * open, 3);
        for (const [k, { block, y }] of f.rows(items, { x: x + 56, right: x + width - 24, top: line + 18, bottom: bottom - 40, max: 32, loose: 26 }).entries()) {
          f.appear(f.cue(entry, t, offset + k), side ? 24 : -24, () => {
            ctx.fillStyle = accent;
            f.diamond(x + 38, y + block.pitch / 2, 8);
            type.draw(block, x + 56, y, { color });
          });
        }
        ctx.restore();
      });
  },

  steps(f, entry, t) {
    const { ctx, type } = f, items = entry.scene.items;
    const top = f.heading(entry, t), count = items.length;
    const pitch = Math.min(82, (FLOOR - top - 4) / count), high = pitch - 7;
    // Basamaklar yukarıdan düşer; ilk adım en alttadır.
    items.forEach((item, k) => {
      const since = t - entry.lead - entry.cues[k];
      if (since <= 0) return;
      const fall = unit(since / 0.3), hit = since - 0.3;
      const x = BODY - 6 + k * Math.min(40, 170 / count), y = FLOOR - (k + 1) * pitch + 7;
      const drop = -(1 - fall * fall) * (y + high), bounce = hit > 0 ? -Math.abs(Math.sin(hit * 17)) * 7 * Math.exp(-hit * 10) : 0;
      ctx.save();
      ctx.translate(0, drop + bounce);
      const newest = k === f.latest(entry, t);
      ctx.fillStyle = newest ? '#33261e' : C.ink;
      ctx.fillRect(x, y, RIGHT + 30 - x, high);
      ctx.fillStyle = newest ? C.gold : C.clay;
      ctx.fillRect(x, y, RIGHT + 30 - x, 4);
      const number = type.fit(String(k + 1), { width: 60, max: Math.min(50, high * 0.74), weight: 700 });
      type.draw(number, x + 40, y + 3 + (high - number.height) / 2, { color: newest ? C.gold : C.clayHi, align: 'center' });
      const text = type.fit(plain(item), { width: RIGHT - x - 82, height: high - 10, max: 34, min: 18, rows: 2, weight: 600, leading: 1.1 });
      type.draw(text, x + 78, y + 3 + (high - text.height) / 2, { color: C.bone });
      ctx.restore();
      if (hit > 0 && hit < 0.6) f.dust(x, RIGHT + 30, y + high, hit / 0.6, k);
    });
  },

  code(f, entry, t) {
    const { ctx, type } = f, { scene, lead, clip } = entry;
    const top = f.heading(entry, t), code = scene.body.replaceAll('\t', '  ').trimEnd().split('\n');
    const rows = Math.max(3, code.length), longest = Math.max(24, ...code.map((line) => line.length));
    const open = ease((t - 0.2) / 0.6), width = RIGHT + 26 - BODY, height = Math.min(FLOOR - 26 - top, 62 + rows * 42);
    const y = top + (FLOOR - 26 - top - height) * 0.32;
    if (open <= 0) return;
    ctx.save();
    ctx.globalAlpha = open;
    ctx.fillStyle = '#0e0a08';
    ctx.fillRect(BODY, y, width, height);
    ctx.strokeStyle = C.ink3;
    ctx.lineWidth = 2;
    ctx.strokeRect(BODY + 1, y + 1, width - 2, height - 2);
    ctx.fillStyle = C.clay;
    ctx.fillRect(BODY, y, width * open, 5);
    if (scene.note) {
      const name = type.fit(plain(scene.note), { width: 260, max: 21, family: 'sans', weight: 600 });
      type.draw(name, BODY + width - name.width - 18, y + 12, { color: C.clayHi });
    }
    const pitch = (height - 58) / rows;
    const size = Math.floor(Math.min(29, pitch * 0.72, (width - 92) / (longest * 0.602)));
    const total = code.reduce((sum, line) => sum + line.length + 1, 0);
    let left = unit((t - lead - 0.1) / Math.max(1.4, clip.seconds * 0.62)) * total;
    const done = left >= total;
    code.forEach((line, i) => {
      if (left <= 0 && i > 0) return;
      const base = y + 44 + pitch * (i + 0.5) + size * 0.34;
      ctx.font = `400 ${size}px "Cascadia Code", Consolas, "Noto Sans Mono", monospace`;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'right';
      ctx.fillStyle = C.ink3;
      ctx.fillText(String(i + 1), BODY + 46, base);
      ctx.textAlign = 'left';
      let x = BODY + 66, room = left;
      for (const [text, color] of highlight(line, scene.note)) {
        const shown = text.slice(0, Math.max(0, Math.ceil(room)));
        ctx.fillStyle = color;
        ctx.fillText(shown, x, base);
        x += ctx.measureText(shown).width;
        room -= text.length;
      }
      left -= line.length + 1;
      if ((left <= 0 || (done && i === code.length - 1)) && Math.floor(t * 2.2) % 2 === 0) {
        ctx.fillStyle = C.gold;
        ctx.fillRect(x + 2, base - size * 0.86, size * 0.5, size * 1.08);
      }
    });
    ctx.restore();
  },

  formula(f, entry, t) {
    const { ctx, type } = f, { scene } = entry;
    const top = f.heading(entry, t), items = scene.items;
    const area = items.length ? 190 : 330;
    f.brackets(BODY, top + 4, RIGHT + 20 - BODY, area - 8, ease((t - 0.3) / 0.8));
    type.formula(plain(scene.body), (BODY + RIGHT) / 2 + 10, top + area / 2, { width: RIGHT - BODY - 70, max: 104, color: C.clayLo, reveal: ease((t - 0.7) / 1.3) });
    if (!items.length) return;
    for (const [k, { block, y }] of f.rows(items.map(raise), { x: BODY + 50, top: top + area + 14, max: 33, loose: 18 }).entries()) {
      f.appear(f.cue(entry, t, k), 26, () => {
        ctx.fillStyle = C.clay;
        f.diamond(BODY + 22, y + block.pitch / 2, 9);
        type.draw(block, BODY + 50, y, { color: C.ink });
      });
    }
  },

  chart(f, entry, t) {
    const { ctx, type } = f, { scene } = entry, { labels, values } = scene;
    let top = f.heading(entry, t);
    const last = entry.lead + entry.cues.at(-1);
    if (scene.note) {
      const note = type.fit(plain(scene.note), { width: RIGHT - LEFT, max: 27, min: 18, rows: 2, style: 'italic' });
      f.appear((t - last - 0.7) / 0.6, 0, () => type.draw(note, LEFT + 2, top - 22, { color: C.faint }), 10);
      top += note.height - 10;
    }
    const slot = (RIGHT + 20 - BODY) / labels.length, wide = Math.min(118, slot * 0.54);
    const names = labels.map((label) => type.fit(plain(label), { width: slot - 14, height: 58, max: 27, min: 16, rows: 2, weight: 600, leading: 1.06, balance: true }));
    const high = Math.max(0, ...values), low = Math.min(0, ...values);
    const bottom = FLOOR - 14 - Math.max(...names.map((name) => name.height)), room = bottom - top - (low < 0 ? 100 : 56);
    const zero = top + 46 + room * (high / (high - low || 1));
    const best = values.indexOf(Math.max(...values));
    const digit = Math.min(40, ...values.map((value) => type.fit(f.amount(value, scene.unit, value), { width: slot - 10, max: 40, rows: 1, weight: 700 }).size));
    ctx.fillStyle = C.ink;
    ctx.fillRect(BODY, zero, (RIGHT + 20 - BODY) * ease((t - 0.3) / 0.8), 5);
    labels.forEach((label, k) => {
      const p = ease((t - entry.lead - entry.cues[k]) / 1.1);
      const x = BODY + slot * (k + 0.5);
      f.appear((t - 0.6 - k * 0.12) / 0.5, 0, () => type.draw(names[k], x, bottom + 8, { color: C.ink, align: 'center' }), 10);
      if (p <= 0) return;
      const size = (Math.abs(values[k]) / (high - low || 1)) * room * p;
      f.column(x, zero, wide, values[k] < 0 ? -size : size, values[k] < 0 ? C.wine : k === best ? C.clayLo : C.ink);
      const text = type.fit(f.amount(values[k] * p, scene.unit, values[k]), { width: slot, max: digit, rows: 1, weight: 700 });
      type.draw(text, x, values[k] < 0 ? zero + size + 6 : zero - size - text.height - 4, { color: k === best ? C.clayLo : C.ink, align: 'center' });
    });
  },

  diagram(f, entry, t) {
    const top = f.heading(entry, t);
    diagram(f, entry, t, { x: BODY, y: top, width: RIGHT + 26 - BODY, height: 594 - top });
  },

  example(f, entry, t) {
    const { ctx, type } = f, { scene } = entry;
    const top = f.heading(entry, t);
    const body = type.fit(plain(scene.body), { width: RIGHT - BODY - 40, height: 122, max: 37, min: 21, rows: 4, weight: 600, leading: 1.2 });
    const height = body.height + 58, open = ease((t - 0.25) / 0.6);
    ctx.save();
    ctx.globalAlpha = open;
    ctx.fillStyle = '#f8efdb';
    ctx.fillRect(BODY, top, RIGHT + 24 - BODY, height);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(BODY + 1.5, top + 1.5, RIGHT + 21 - BODY, height - 3);
    ctx.lineWidth = 1;
    ctx.strokeRect(BODY + 8, top + 8, RIGHT + 8 - BODY, height - 16);
    const tag = type.fit(f.labels.example, { width: 260, max: 23, weight: 700 });
    ctx.fillStyle = C.clayLo;
    ctx.fillRect(BODY + 22, top - 15, tag.width + 28, 33);
    type.draw(tag, BODY + 36, top - 15 + (33 - tag.height) / 2, { color: '#fff4e0' });
    type.draw(body, BODY + 30, top + 32, { color: C.ink, reveal: ease((t - 0.5) / 1) });
    ctx.restore();
    if (!scene.items.length) return;
    const rows = f.rows(scene.items, { x: BODY + 84, top: top + height + 20, max: 35, loose: 20 });
    rows.forEach(({ block, y }, k) => {
      const p = f.cue(entry, t, k), cy = y + block.pitch / 2;
      if (p <= 0) return;
      if (k) {
        const from = rows[k - 1].y + rows[k - 1].block.pitch / 2 + 22;
        ctx.fillStyle = C.clayLo;
        ctx.fillRect(BODY + 38.5, from, 3, (cy - 22 - from) * ease(p));
      }
      ctx.fillStyle = C.clayLo;
      ctx.beginPath();
      ctx.arc(BODY + 40, cy, 21 * spring(p), 0, 7);
      ctx.fill();
      const number = type.fit(String(k + 1), { width: 40, max: 27, weight: 700 });
      f.appear(p, 0, () => type.draw(number, BODY + 40, cy - number.height / 2, { color: '#fff4e0', align: 'center' }));
      f.appear(p, 28, () => type.draw(block, BODY + 84, y, { color: C.ink }));
    });
  },

  recap(f, entry, t) {
    const { ctx, type } = f;
    f.wreath(BODY + 430, 366, 236, unit((t - 0.2) / Math.max(3, entry.length * 0.7)));
    const top = f.heading(entry, t);
    for (const [k, { block, y }] of f.rows(entry.scene.items, { x: BODY + 74, top, max: 45, weight: 600, loose: 44 }).entries()) {
      const p = f.cue(entry, t, k), cy = y + block.pitch / 2;
      if (p <= 0) continue;
      ctx.save();
      ctx.translate(BODY + 30, cy);
      ctx.fillStyle = C.gold;
      ctx.beginPath();
      ctx.arc(0, 0, 24 * spring(p), 0, 7);
      ctx.fill();
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'butt';
      ctx.setLineDash([36 * ease((p - 0.35) / 0.65), 100]);
      ctx.beginPath();
      ctx.moveTo(-11, 1);
      ctx.lineTo(-3, 9);
      ctx.lineTo(12, -9);
      ctx.stroke();
      ctx.restore();
      f.appear(p, 30, () => type.draw(block, BODY + 74, y, { color: C.bone }));
    }
  },

  /** Dersin sonunda uygulamanın adı taşa kazınır. */
  ending(f, entry, t) {
    const { ctx } = f;
    f.sun(800, 330 - 40 * ease(t / 1.4), 210, t);
    f.temple(576, 612, 1.12);
    const word = (glyphs, x, y, size, delay, color) => glyphs.forEach((glyph, i) => {
      const p = ease((t - delay - i * 0.045) / 0.45);
      if (p <= 0 || glyph === ' ') return;
      ctx.save();
      ctx.translate(x + i * GLYPH_STEP * size, y);
      ctx.scale(size, size);
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.92;
      ctx.lineJoin = 'miter';
      ctx.setLineDash([40 * p, 40]);
      ctx.stroke(f.path(GLYPHS[glyph]));
      ctx.restore();
    });
    word([...'PATH OF'], BODY + 8, 96, 5.4, 0, C.ink);
    word([...'50CR4735'], BODY + 8, 160, 16, 0.15, C.ink);
  },
};

// Dile özgü olmayan yalın renklendirme: yorum, metin, sayı ve sık anahtar sözcükler.
const KEYWORDS = /^(?:abstract|and|as|async|await|boolean|break|case|catch|char|class|const|continue|def|default|del|do|double|elif|else|end|enum|except|export|extends|false|False|final|finally|float|fn|for|foreach|from|func|function|global|if|impl|import|in|include|int|interface|is|lambda|let|long|loop|match|mod|move|mut|namespace|new|nil|None|not|null|or|package|pass|print|println|private|protected|pub|public|raise|return|select|self|SELECT|FROM|WHERE|static|string|String|struct|super|switch|this|throw|trait|true|True|try|type|typeof|union|use|using|val|var|void|while|with|yield)$/;

function highlight(line, language) {
  const hash = /python|ruby|bash|shell|yaml|toml|perl|^r$/i.test(language);
  const comment = hash ? /#.*/ : /sql|lua|haskell/i.test(language) ? /--.*/ : /\/\/.*|\/\*.*?\*\//;
  const pattern = new RegExp(`(${comment.source})|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`[^\`]*\`)|(\\b\\d[\\w.]*)|([\\p{L}_]\\w*)|([^\\p{L}\\d"'\`#/-]+|.)`, 'gu');
  return [...line.matchAll(pattern)].map(([text, note, string, number, word]) => [
    text, note ? '#a08f7a' : string ? C.olive : number ? C.gold : word && KEYWORDS.test(word) ? C.clayHi : C.bone,
  ]);
}

// ---- Film ---------------------------------------------------------------------

export class Film {
  /** `plan`: timeline() sonucu. `mouth`: kare başına ses düzeyi (0..1). */
  constructor(ctx, { plan, lang, labels, mouth }) {
    Object.assign(this, { ctx, plan, lang, labels, mouth });
    this.type = new Type(ctx);
    this.paths = new Map();
    this.grounds = Object.fromEntries(Object.entries(GROUNDS).map(([name, paint]) => [name, sheet(W, FLOOR, (c) => {
      paint(c, randomFrom(50));
      frieze(c, 0, 0, W, 36, TONES[name].band, TONES[name].key, 5);
    })]));
    // İki sahnenin arasından geçen dikey bant.
    this.pillar = sheet(BAND, FLOOR, (c) => {
      c.translate(BAND, 0);
      c.rotate(Math.PI / 2);
      frieze(c, 0, 0, FLOOR, BAND, C.ink, C.clay, 6.4);
      c.fillStyle = C.clay;
      c.fillRect(0, 3, FLOOR, 2.5);
      c.fillRect(0, BAND - 5.5, FLOOR, 2.5);
    });
    // İlerleme şeridi: geçilmemiş ve geçilmiş hâli.
    [this.ahead, this.passed] = ['#5e3a26', C.gold].map((color) => sheet(W, STRIP - FLOOR, (c) => {
      frieze(c, 0, 0, W, STRIP - FLOOR, C.ink, color, 3.6);
      c.fillStyle = C.clay;
      c.fillRect(0, 0, W, 2);
    }));
    this.plates = new Map();
    this.voiced = mouth.some((value) => value > 0);
    this.entries = plan.scenes.map((entry, index) => ({ ...entry, index, kind: entry.scene.kind }));
    this.entries.push({ kind: 'ending', index: this.entries.length, start: plan.ending, lead: 0, length: plan.seconds - plan.ending, cues: [], scene: {}, clip: { seconds: 0, words: [] } });
    for (const entry of this.entries) {
      entry.acts = this.acting(entry);
      entry.captions = this.captions(entry);
    }
  }

  path(d) {
    if (!this.paths.has(d)) this.paths.set(d, new Path2D(d));
    return this.paths.get(d);
  }

  draw(time) {
    const { ctx, entries } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let i = entries.length - 1;
    while (i > 0 && time < entries[i].start - TURN / 2) i -= 1;
    const turn = i ? swing((time - entries[i].start + TURN / 2) / TURN) : 1;
    const shift = turn * (W + BAND);
    if (turn < 1) {
      this.scene(entries[i - 1], time, -shift);
      this.scene(entries[i], time, W + BAND - shift);
      ctx.drawImage(this.pillar, W - shift, 0);
    } else this.scene(entries[i], time, 0);
    this.strip(time);
    this.socrates(time, entries[i]);
    this.caption(time, entries[i]);
    const dark = Math.max(1 - time / 0.5, 1 - (this.plan.seconds - time) / 0.45);
    if (dark > 0) {
      ctx.globalAlpha = unit(dark);
      ctx.fillStyle = C.ink;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  scene(entry, time, x) {
    const { ctx } = this, ground = entry.kind === 'ending' ? 'clay' : GROUND_OF[entry.kind] ?? 'paper';
    ctx.save();
    ctx.translate(x, 0);
    ctx.beginPath();
    ctx.rect(0, 0, W, FLOOR);
    ctx.clip();
    ctx.drawImage(this.grounds[ground], 0, 0);
    this.tone = TONES[ground];
    KINDS[entry.kind](this, entry, time - entry.start);
    ctx.restore();
  }

  // ---- Sahnelerin ortak parçaları ----

  /** Başlığı yazar; içeriğin başlayabileceği yüksekliği döndürür. */
  heading(entry, t) {
    const block = this.type.fit(plain(entry.scene.heading), { width: RIGHT - LEFT + 20, height: 124, max: 60, min: 30, rows: 2, weight: 700, leading: 1.04, balance: true });
    this.type.draw(block, LEFT, 68, { color: this.tone.heading, reveal: ease((t - 0.1) / 0.8) });
    return 68 + block.height + 34;
  }

  /** k. öğenin belirme oranı. */
  cue(entry, t, k, seconds = 0.55) {
    return unit((t - entry.lead - entry.cues[k]) / seconds);
  }

  /** Şu an anlatılan (en son beliren) öğe. */
  latest(entry, t) {
    let k = -1;
    while (k + 1 < entry.cues.length && t >= entry.lead + entry.cues[k + 1]) k += 1;
    return k;
  }

  appear(p, dx, draw, dy = 0) {
    if (p <= 0) return;
    const { ctx } = this, e = ease(p);
    ctx.save();
    ctx.globalAlpha *= e;
    ctx.translate(dx * (1 - e), dy * (1 - e));
    draw();
    ctx.restore();
  }

  /** Satırları aynı boyda dizer ve verilen alana dikey olarak yerleştirir. */
  rows(texts, { x, right = RIGHT + 14, top, bottom = 598, max, weight = 400, loose = 34 }) {
    const options = { width: right - x, min: 17, weight, leading: 1.16 };
    let size = max, blocks, total;
    do {
      blocks = texts.map((text) => this.type.fit(plain(text), { ...options, max: size }));
      size = Math.min(size, ...blocks.map((block) => block.size)) - 1;
      total = blocks.reduce((sum, block) => sum + block.height, 0) + 12 * (texts.length - 1);
    } while (total > bottom - top && size >= 17);
    // En küçük boya düşen satır varsa hepsi o boya iner.
    const common = Math.min(...blocks.map((block) => block.size));
    blocks = blocks.map((block, i) => (block.size === common ? block : this.type.fit(plain(texts[i]), { ...options, max: common })));
    const height = blocks.reduce((sum, block) => sum + block.height, 0);
    const gap = Math.min(loose, (bottom - top - height) / Math.max(1, texts.length));
    let y = top + Math.max(0, (bottom - top - height - gap * (texts.length - 1)) * 0.42);
    return blocks.map((block) => {
      const row = { block, y };
      y += block.height + gap;
      return row;
    });
  }

  diamond(x, y, r) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.lineTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.fill();
  }

  /** Panellerin altındaki meander kuşağı. */
  plate(width, ground, color) {
    if (!this.plates.has(ground)) this.plates.set(ground, sheet(width, 24, (c) => frieze(c, 0, 0, width, 24, ground, color, 3.4)));
    return this.plates.get(ground);
  }

  /** Tek bir meander motifi: çizilerek beliren madde imi. */
  key(x, y, size, p, color) {
    if (p <= 0) return;
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.62;
    ctx.setLineDash([26 * ease(p), 40]);
    ctx.stroke(this.path('M0 4.3V0H4V3H2V2H3V1H1V4H5.2'));
    ctx.restore();
  }

  brackets(x, y, width, height, p) {
    const { ctx } = this, long = 46 * p;
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + width, y, -1, 1], [x, y + height, 1, -1], [x + width, y + height, -1, -1]]) {
      ctx.moveTo(cx + long * sx, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + long * sy);
    }
    if (p > 0) ctx.stroke();
  }

  /** Kırık çömlek parçası: ortası (0, 0). */
  shard(w, h) {
    const { ctx } = this;
    const edge = [[-0.5, -0.3], [-0.42, -0.5], [-0.05, -0.44], [0.3, -0.52], [0.47, -0.36], [0.44, 0.02], [0.51, 0.3], [0.36, 0.5], [0.02, 0.45], [-0.3, 0.53], [-0.47, 0.34], [-0.44, 0.05]];
    for (const [dx, dy, color] of [[5, 9, 'rgba(60, 26, 8, .4)'], [0, 5, C.clayLo], [0, 0, C.clay]]) {
      ctx.beginPath();
      edge.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * w + dx, y * h + dy));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-0.38 * w, -0.33 * h);
    ctx.lineTo(0.37 * w, -0.36 * h);
    ctx.moveTo(-0.37 * w, 0.35 * h);
    ctx.lineTo(0.38 * w, 0.33 * h);
    ctx.stroke();
  }

  /** Grafikteki çubuk: yivli bir Dor sütunu. `size` negatifse aşağı uzar. */
  column(x, base, width, size, color) {
    const { ctx } = this;
    const long = Math.abs(size), cap = Math.min(20, long * 0.4), neck = width * 0.42, foot = width * 0.5;
    ctx.save();
    ctx.translate(x, base);
    if (size < 0) ctx.scale(1, -1);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-foot, 0);
    ctx.lineTo(-neck, cap - long);
    ctx.lineTo(neck, cap - long);
    ctx.lineTo(foot, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-neck, cap - long + 0.5);
    ctx.lineTo(-width * 0.6, cap * 0.45 - long);
    ctx.lineTo(-width * 0.6, -long);
    ctx.lineTo(width * 0.6, -long);
    ctx.lineTo(width * 0.6, cap * 0.45 - long);
    ctx.lineTo(neck, cap - long + 0.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(239, 225, 198, .55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const part of [-0.6, -0.2, 0.2, 0.6]) {
      ctx.moveTo(part * foot, -3);
      ctx.lineTo(part * neck, cap - long + 5);
    }
    if (long > 34) ctx.stroke();
    ctx.restore();
  }

  /** "56 %", "%56", "3,2 km": sayı ve birim dersin dilinde yazılır. */
  amount(value, name, final) {
    const digits = Number.isInteger(final) ? 0 : Math.min(2, String(final).split('.')[1]?.length ?? 0);
    const options = { minimumFractionDigits: digits, maximumFractionDigits: digits };
    if (name.trim() === '%') return new Intl.NumberFormat(this.lang, { ...options, style: 'percent' }).format(value / 100);
    return `${new Intl.NumberFormat(this.lang, options).format(value)}${name ? ` ${plain(name)}` : ''}`;
  }

  dust(from, to, y, p, seed) {
    const { ctx } = this, random = randomFrom(seed * 97 + 5);
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.55;
    ctx.fillStyle = '#b89a6c';
    for (let i = 0; i < 26; i++) {
      const x = from + random() * (to - from), drift = (random() - 0.5) * 70, up = random() * 34;
      ctx.beginPath();
      ctx.arc(x + drift * ease(p), y - up * ease(p), (2 + random() * 6) * (0.5 + p), 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  sun(x, y, r, t) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = C.gold;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    ctx.fill();
    ctx.rotate(t * 0.05);
    ctx.strokeStyle = '#d98a2b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, 7);
    ctx.moveTo(r * 0.68, 0);
    ctx.arc(0, 0, r * 0.68, 0, 7);
    ctx.stroke();
    ctx.fillStyle = '#d98a2b';
    for (let i = 0; i < 28; i++) {
      ctx.rotate((Math.PI * 2) / 28);
      ctx.beginPath();
      ctx.moveTo(r * 0.71, -r * 0.055);
      ctx.lineTo(r * 0.87, 0);
      ctx.lineTo(r * 0.71, r * 0.055);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Koşan dalgalar; `front` öndeki koyu sıra. */
  sea(t, front) {
    const { ctx } = this, size = front ? 1 : 0.8, step = 74 * size, y = front ? 556 : 528;
    ctx.save();
    ctx.translate(-((t * (front ? 26 : -15)) % step) - step, y);
    ctx.fillStyle = front ? C.ink : C.clayLo;
    ctx.beginPath();
    for (let x = 0; x < W + step * 3; x += step) {
      const p = (dx, dy) => [x + dx * size, dy * size];
      ctx.moveTo(...p(0, 34));
      ctx.bezierCurveTo(...p(10, 8), ...p(30, -4), ...p(47, 1));
      ctx.bezierCurveTo(...p(66, 6), ...p(68, 28), ...p(53, 31));
      ctx.bezierCurveTo(...p(42, 32), ...p(38, 20), ...p(47, 16));
      ctx.bezierCurveTo(...p(34, 14), ...p(28, 34), ...p(74.5, 34));
      ctx.lineTo(...p(74.5, 120));
      ctx.lineTo(...p(0, 120));
    }
    ctx.fill();
    ctx.restore();
  }

  ship(x, y, size, t) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y + Math.sin(t * 1.3) * 4);
    ctx.rotate(Math.sin(t * 1.1) * 0.018);
    ctx.scale(size, size);
    ctx.translate(-SHIP.size[0] / 2, -190);
    const stroke = (d, color, width) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(this.path(d)); };
    const fill = (d, color) => { ctx.fillStyle = color; ctx.fill(this.path(d)); };
    stroke(SHIP.ropes, C.ink, 1.4);
    fill(SHIP.sail, C.paper);
    stroke(SHIP.sailLines, '#c9a878', 1.6);
    ctx.save();
    ctx.translate(133, 72);
    ctx.scale(7.2, 7.2);
    stroke(meanderPath(1), '#b8481f', 0.55);
    ctx.restore();
    fill(SHIP.mast + SHIP.hull, C.ink);
    stroke(SHIP.cuts, C.clay, 2);
    ctx.save();
    ctx.translate(Math.sin(t * 1.9) * 6, Math.cos(t * 1.9) * 2);
    stroke(SHIP.oars, C.ink, 3.2);
    ctx.restore();
    for (const [r, color] of [[6.5, C.bone], [3, C.ink]]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(...SHIP.eye, r, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  temple(x, y, size) {
    const { ctx } = this, { fill, cuts } = this.house ??= templePaths(6, 400, 250);
    ctx.save();
    ctx.translate(x, y - 250 * size);
    ctx.scale(size, size);
    ctx.fillStyle = C.ink;
    ctx.fill(this.path(fill));
    ctx.strokeStyle = C.clay;
    ctx.lineWidth = 1.6;
    ctx.stroke(this.path(cuts));
    ctx.restore();
  }

  /** Arka plandaki soluk defne çelengi: yaprakları özet ilerledikçe açılır. */
  wreath(x, y, r, p) {
    const { ctx } = this, count = 17;
    ctx.save();
    ctx.translate(x, y);
    for (const side of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const grow = ease(p * (count + 4) / 4 - i / 4);
        if (grow <= 0) break;
        const angle = Math.PI / 2 - side * (0.16 + i * 0.158);
        for (const tilt of [0.62, -0.62]) {
          ctx.save();
          ctx.rotate(angle);
          ctx.translate(r, 0);
          ctx.rotate(-side * Math.PI / 2 + tilt);
          ctx.fillStyle = tilt > 0 ? '#46511f' : '#38411b';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(28 * grow, -19 * grow, 62 * grow, 0);
          ctx.quadraticCurveTo(28 * grow, 19 * grow, 0, 0);
          ctx.fill();
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  // ---- Alt şerit, altyazı ve Sokrates ----

  strip(time) {
    const { ctx } = this, passed = Math.round(W * unit(time / this.plan.ending));
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, STRIP, W, H - STRIP);
    ctx.drawImage(this.ahead, 0, FLOOR);
    // Ders ilerledikçe meander altına döner.
    if (passed) ctx.drawImage(this.passed, 0, 0, passed, STRIP - FLOOR, 0, FLOOR, passed, STRIP - FLOOR);
  }

  /** Anlatımı en çok iki satırlık altyazılara böler. */
  captions({ scene, clip }) {
    if (!scene.narration) return [];
    const text = scene.narration, width = 1120, chunks = [];
    this.captionFont ??= `600 27px "Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans", sans-serif`;
    const split = (from, to) => this.type.lines(text.slice(from, to), this.captionFont, width).map((line) => ({ ...line, from: line.from + from, to: line.to + from }));
    let from = 0, to = 0;
    const flush = () => {
      const lines = split(from, to);
      for (let i = 0; i < lines.length; i += 2) chunks.push(lines.slice(i, i + 2));
      from = to;
    };
    for (const { 0: sentence, index } of text.matchAll(/[^.!?…。！？]+(?:[.!?…。！？]+["”’»）)]*\s*|$)/g)) {
      const end = index + sentence.length;
      if (to > from && split(from, end).length > 2) flush();
      to = end;
    }
    to = text.length;
    if (to > from) flush();
    return chunks.map((lines) => ({ lines, start: clip.words.find((word) => word.to > lines[0].from)?.start ?? 0 }));
  }

  caption(time, entry) {
    const { ctx } = this, t = time - entry.start - entry.lead;
    if (t < -0.35 || t > entry.clip.seconds + 0.5) return;
    const chunk = entry.captions.findLast(({ start }) => start <= t + 0.04) ?? entry.captions[0];
    if (!chunk) return;
    const word = entry.clip.words.findLast(({ start }) => start <= t + 0.04);
    const pitch = 35, top = STRIP + (H - STRIP - chunk.lines.length * pitch) / 2;
    ctx.save();
    ctx.globalAlpha = unit(Math.min((t + 0.35) / 0.25, (entry.clip.seconds + 0.5 - t) / 0.3));
    ctx.font = this.captionFont;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    chunk.lines.forEach((line, i) => {
      let x = (W - line.width) / 2;
      const y = top + i * pitch + 26;
      // Söylenmiş kısım, söylenen sözcük, kalan kısım.
      const a = Math.min(line.to, Math.max(line.from, word?.from ?? 0)), b = Math.min(line.to, Math.max(line.from, word?.to ?? 0));
      for (const [from, to, color] of [[line.from, a, C.bone], [a, b, C.gold], [b, line.to, '#a89a84']]) {
        const text = entry.scene.narration.slice(from, to);
        ctx.fillStyle = color;
        ctx.fillText(text, x, y);
        x += ctx.measureText(text).width;
      }
    });
    ctx.restore();
  }

  /** Sahne boyunca duruşlar: { at, pose, smile, brow, laurel }. */
  acting({ kind, lead, cues, clip, length }) {
    const calm = { smile: 0.5, brow: 0, laurel: 0 };
    const asks = kind === 'definition' || kind === 'example';
    const acts = [{ at: -9, pose: 'rest', ...calm }, { at: 0.3, pose: kind === 'ending' ? 'up' : asks ? 'think' : 'open', ...calm, brow: asks ? 0.5 : 0.25 }];
    if (kind === 'ending') return [acts[0], { ...acts[1], smile: 1, laurel: 1 }];
    const talk = (from, to) => {
      // Öğeler arasında uzun boşluk varsa el hareketleriyle konuşur.
      for (let at = from + 1.5, k = 0; at < to - 1; at += 2.1, k += 1) acts.push({ at, pose: k % 2 ? 'open' : 'rest', ...calm });
    };
    let last = 0.6;
    for (const cue of cues) {
      const at = lead + cue - 0.12;
      if (at - last > 0.5) {
        talk(last, at);
        acts.push({ at, pose: 'point', ...calm, brow: 0.3 });
        last = at;
      }
    }
    talk(last, lead + clip.seconds);
    if (kind === 'recap') acts.push({ at: lead + clip.seconds - 0.6, pose: 'up', smile: 1, brow: 0.2, laurel: 1 });
    return acts.filter((act) => act.at < length).sort((a, b) => a.at - b.at);
  }

  socrates(time, entry) {
    const { ctx } = this, t = time - entry.start;
    const now = Math.max(0, entry.acts.findLastIndex((act) => act.at <= t));
    const act = entry.acts[now], from = entry.acts[now - 1] ?? act;
    const blend = ease((t - act.at) / 0.42);
    const mood = (key) => from[key] + (act[key] - from[key]) * blend;
    const frame = Math.round(time * FPS);
    let mouth = ((this.mouth[frame - 1] ?? 0) + 2 * (this.mouth[frame] ?? 0) + (this.mouth[frame + 1] ?? 0)) / 4;
    const speaking = t > entry.lead && t < entry.lead + entry.clip.seconds;
    if (!this.voiced && speaking) mouth = 0.2 + 0.6 * Math.abs(Math.sin(time * 8.3) * Math.sin(time * 4.7));
    // Göz kırpmaları düzensiz ama her çizimde aynıdır.
    const beat = time / 3.3, phase = (beat - Math.floor(beat)) * 3.3 - 0.4 - ((Math.floor(beat) * 0.618) % 1) * 2.4;
    const pointing = (act.pose === 'point' ? blend : 0) + (from.pose === 'point' ? 1 - blend : 0);
    ctx.fillStyle = 'rgba(27, 21, 18, .28)';
    ctx.beginPath();
    ctx.ellipse(168, FLOOR + 1, 116, 9, 0, 0, 7);
    ctx.fill();
    drawSocrates(ctx, {
      x: 168, y: FLOOR + 3, scale: 1.16, flip: true, time, blend, pose: act.pose, from: from.pose, mouth,
      blink: phase > 0 && phase < 0.17 ? Math.sin((phase / 0.17) * Math.PI) : 0,
      lookX: -0.75 * pointing + 0.12 * Math.sin(time * 0.7), lookY: -0.35 * pointing,
      smile: mood('smile') * (mouth > 0.25 ? 0.6 : 1), brow: mood('brow'), laurel: mood('laurel'),
    });
  }
}
