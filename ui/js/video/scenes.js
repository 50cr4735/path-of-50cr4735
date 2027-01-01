// Ders videosunun kareleri. Ders, 50cr4735'in göz ışığıyla açtığı bir hologramdır: o
// köşede anlatır, öğeler anlatım sırasıyla belirir, sahneler sayısal bir yırtılmayla
// değişir. İlerleme çubuğu ile altyazı yerinde kalır.
import { randomFrom } from '../random.js';
import { caption, captions } from './captions.js';
import { diagram } from './diagram.js';
import { Ground } from './ground.js';
import { highlight } from './highlight.js';
import { C, FLOOR, H, STRIP, W, ease, sheet, spring, unit } from './look.js';
import { Sage, acting } from './sage.js';
import { Type, plain, raise } from './type.js';

/** Bir sahneden ötekine geçiş süresi. */
const TURN = 0.9;
/** Başlıkların sol kenarı, içeriğin sol kenarı (50cr4735'in sağı) ve ortak sağ kenar. */
const LEFT = 84, BODY = 360, RIGHT = 1206;
const NAME = [...'50cr4735'], NOISE = '0123456789abcdef#%&/<>*+=';

// ---- Sahne türleri: her biri (film, entry, t) alır; t sahnenin başından saniye -------

const KINDS = {
  title(f, entry, t) {
    const { type } = f, { scene } = entry;
    const heading = type.fit(plain(scene.heading), { width: 640, height: 250, max: 84, min: 32, rows: 4, weight: 700, family: 'display', leading: 1.05, balance: true });
    const hook = type.fit(plain(scene.body), { width: 590, max: 31, min: 20, rows: 3, leading: 1.34 });
    const top = Math.max(76, (FLOOR - 122 - heading.height - hook.height) * 0.46);
    f.tag(LEFT, top, f.labels.step, (t - 0.25) / 0.5);
    f.neon(heading, LEFT, top + 64, ease((t - 0.45) / 1));
    const line = top + 64 + heading.height + 22;
    f.rule(LEFT, line, 300, ease((t - 1) / 0.8));
    f.appear((t - 1.3) / 0.7, 0, () => type.draw(hook, LEFT + 2, line + 26, { color: C.muted }), 14);
  },

  points(f, entry, t) {
    const top = f.heading(entry, t);
    const rows = f.rows(entry.scene.items, { x: BODY + 66, top, max: 41, weight: 600, loose: 44 });
    f.wire(BODY + 28, rows.map(({ block, y }) => y + block.pitch / 2), 13, (k) => f.cue(entry, t, k));
    rows.forEach((row, k) => {
      const { p, lit } = f.item(entry, t, k, row, BODY + 66);
      f.pad(BODY + 28, row.y + row.block.pitch / 2, 11, p, lit);
    });
  },

  definition(f, entry, t) {
    const { ctx, type } = f, { scene } = entry;
    const term = type.fit(plain(scene.heading), { width: RIGHT - LEFT, height: 104, max: 80, min: 32, rows: 2, weight: 700, family: 'display', leading: 1.06, balance: true });
    f.neon(term, LEFT, 72, ease((t - 0.1) / 0.8));
    const room = 72 + term.height + 32, card = Boolean(scene.note);
    const body = type.fit(plain(scene.body), { width: RIGHT - BODY - 34, height: (card ? 430 : 572) - room, max: 44, min: 22, leading: 1.34 });
    const note = type.fit(plain(scene.note), { width: 640, height: 96, max: 32, min: 19, rows: 3, balance: true });
    const w = note.width + 136, high = card ? Math.max(98, note.height + 52) : 0;
    const top = room + Math.max(0, (560 - room - body.height - high) * 0.34);
    const light = ctx.createLinearGradient(0, top, 0, top + body.height);
    light.addColorStop(0, C.cyan);
    light.addColorStop(1, C.teal);
    ctx.fillStyle = light;
    ctx.fillRect(BODY, top + 6, 5, (body.height - 12) * ease((t - 0.5) / 0.7));
    f.write(body, BODY + 34, top, ease((t - 0.7) / 1.8));
    if (!card) return;
    // Gündelik benzetme ayrı bir kartta durur.
    const p = f.cue(entry, t, 0, 0.5), x = RIGHT + 20 - w, y = Math.min(602 - high, top + body.height + 40);
    f.panel(x, y, w, high, { accent: C.violet, open: ease(p) });
    f.appear((p - 0.35) / 0.65, 0, () => {
      const like = type.fit('≈', { width: 80, max: 56, weight: 600, family: 'display' });
      type.draw(like, x + 50, y + (high - like.height) / 2, { color: C.violet, align: 'center' });
      type.draw(note, x + 92, y + (high - note.height) / 2, { color: C.text });
    });
    if (p > 0) f.target = { x, top: y + 12, bottom: y + high - 12 };
  },

  compare(f, entry, t) {
    const { ctx, type } = f, { scene } = entry;
    const top = f.heading(entry, t) - 6, bottom = 600, gap = 22;
    const width = (RIGHT + 26 - BODY - gap) / 2;
    [[scene.left_title, scene.left_items, 0, C.cyan, C.soft], [scene.right_title, scene.right_items, scene.left_items.length, C.violet, '#d6c4ff']]
      .forEach(([title, items, offset, accent, color], side) => {
        const x = BODY + side * (width + gap), open = ease((t - 0.25 - side * 0.22) / 0.7);
        f.panel(x, top, width, bottom - top, { accent, open });
        f.appear((open - 0.6) / 0.4, 0, () => {
          const head = type.fit(plain(title), { width: width - 56, height: 76, max: 33, min: 19, rows: 2, weight: 700, family: 'display', leading: 1.1, balance: true });
          type.draw(head, x + 28, top + 20, { color });
          const line = top + 32 + head.height;
          ctx.fillStyle = accent;
          ctx.fillRect(x + 28, line, (width - 56) * open, 2);
          f.rows(items, { x: x + 60, right: x + width - 20, top: line + 18, bottom: bottom - 20, max: 34, loose: 36 }).forEach((row, k) => {
            const { p, lit } = f.item(entry, t, offset + k, row, x + 60, { from: x + 12, to: x + width - 12, accent });
            f.diamond(x + 40, row.y + row.block.pitch / 2, 7, p, lit, accent);
          });
        });
      });
  },

  steps(f, entry, t) {
    const { ctx, type } = f, { items } = entry.scene;
    const top = f.heading(entry, t), count = items.length;
    const pitch = Math.min(84, (FLOOR - 8 - top) / count), high = pitch - 9;
    // Basamaklar yukarıdan iner; ilk adım en alttadır.
    items.forEach((item, k) => {
      const since = t - entry.lead - entry.cues[k];
      if (since <= 0) return;
      const fall = unit(since / 0.3), hit = since - 0.3, lit = f.lit(entry, t, k);
      const x = BODY - 2 + k * Math.min(40, 170 / count), y = FLOOR - 4 - (k + 1) * pitch + 9, width = RIGHT + 26 - x;
      const bounce = hit > 0 ? -Math.abs(Math.sin(hit * 17)) * 6 * Math.exp(-hit * 10) : 0;
      ctx.save();
      ctx.translate(0, bounce - (1 - fall * fall) * (y + high));
      f.slab(x, y, width, high, lit);
      const number = type.fit(String(k + 1), { width: 60, max: Math.min(46, high * 0.68), weight: 700, family: 'display' });
      type.draw(number, x + 42, y + 1 + (high - number.height) / 2, { color: lit > 0.5 ? C.cyan : C.soft, align: 'center' });
      const text = type.fit(plain(item), { width: width - 104, height: high - 10, max: 31, min: 17, rows: 2, weight: 600, leading: 1.16 });
      type.draw(text, x + 80, y + 1 + (high - text.height) / 2, { color: C.text });
      ctx.restore();
      if (lit > 0) f.target = { x, top: y + 6, bottom: y + high - 6 };
      if (hit > 0 && hit < 0.6) f.sparks(x, x + width, y + high, hit / 0.6, k);
    });
  },

  code(f, entry, t) {
    const { ctx, type } = f, { scene, lead, clip } = entry;
    const top = f.heading(entry, t), code = scene.body.replaceAll('\t', '  ').trimEnd().split('\n');
    const count = Math.max(3, code.length), longest = Math.max(24, ...code.map((line) => line.length));
    const open = ease((t - 0.2) / 0.6), width = RIGHT + 26 - BODY, high = Math.min(FLOOR - 22 - top, 64 + count * 42);
    const y = top + (FLOOR - 22 - top - high) * 0.32;
    f.panel(BODY, y, width, high, { open, fill: 'rgba(4, 9, 17, .94)' });
    if (open < 1) return;
    [C.cyan, C.teal, C.deep].forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(BODY + 26 + i * 18, y + 19, 9, 9);
    });
    if (scene.note) {
      const name = type.fit(plain(scene.note), { width: 260, max: 20, family: 'mono', weight: 600 });
      type.draw(name, BODY + width - name.width - 28, y + 23 - name.height / 2, { color: C.faint });
    }
    const pitch = (high - 62) / count;
    const size = Math.floor(Math.min(28, pitch * 0.7, (width - 92) / (longest * 0.602)));
    const total = code.reduce((sum, line) => sum + line.length + 1, 0);
    let left = unit((t - lead - 0.1) / Math.max(1.4, clip.seconds * 0.62)) * total;
    const done = left >= total;
    code.forEach((line, i) => {
      if (left <= 0 && i > 0) return;
      const base = y + 46 + pitch * (i + 0.5) + size * 0.34;
      ctx.font = `400 ${size}px "Cascadia Mono", "Cascadia Code", Consolas, "Noto Sans Mono", monospace`;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#3c5d74';
      ctx.fillText(String(i + 1), BODY + 48, base);
      ctx.textAlign = 'left';
      let x = BODY + 68, room = left;
      for (const [text, color] of highlight(line, scene.note)) {
        const shown = text.slice(0, Math.max(0, Math.ceil(room)));
        ctx.fillStyle = color;
        ctx.fillText(shown, x, base);
        x += ctx.measureText(shown).width;
        room -= text.length;
      }
      left -= line.length + 1;
      if ((left <= 0 || (done && i === code.length - 1)) && Math.floor(t * 2.2) % 2 === 0) {
        ctx.fillStyle = C.cyan;
        ctx.fillRect(x + 2, base - size * 0.86, size * 0.5, size * 1.08);
      }
    });
  },

  formula(f, entry, t) {
    const { type } = f, { scene } = entry;
    const top = f.heading(entry, t), { items } = scene, area = items.length ? 186 : 330;
    f.brackets(BODY, top + 4, RIGHT + 20 - BODY, area - 8, ease((t - 0.3) / 0.8));
    type.formula(plain(scene.body), (BODY + RIGHT) / 2 + 10, top + area / 2, { width: RIGHT - BODY - 80, max: 100, color: C.tint, glow: 'rgba(0, 226, 236, .7)', reveal: ease((t - 0.7) / 1.3) });
    if (!items.length) return;
    f.rows(items.map(raise), { x: BODY + 54, top: top + area + 16, max: 31, loose: 18 }).forEach((row, k) => {
      const { p, lit } = f.item(entry, t, k, row, BODY + 54);
      f.diamond(BODY + 26, row.y + row.block.pitch / 2, 8, p, lit);
    });
  },

  chart(f, entry, t) {
    const { ctx, type } = f, { scene } = entry, { labels, values } = scene;
    let top = f.heading(entry, t);
    if (scene.note) {
      const note = type.fit(plain(scene.note), { width: RIGHT - LEFT, max: 25, min: 17, rows: 2 });
      f.appear((t - entry.lead - entry.cues.at(-1) - 0.7) / 0.6, 0, () => type.draw(note, LEFT + 2, top - 20, { color: C.muted }), 10);
      top += note.height - 6;
    }
    const span = RIGHT + 20 - BODY, slot = span / labels.length, wide = Math.min(58, slot * 0.42);
    const names = labels.map((label) => type.fit(plain(label), { width: slot - 14, height: 60, max: 25, min: 15, rows: 2, weight: 600, leading: 1.14, balance: true }));
    const high = Math.max(0, ...values), low = Math.min(0, ...values);
    const bottom = FLOOR - 12 - Math.max(...names.map((name) => name.height)), room = bottom - top - (low < 0 ? 100 : 56);
    const zero = top + 46 + room * (high / (high - low || 1)), best = values.indexOf(Math.max(...values));
    const digit = Math.min(38, ...values.map((value) => type.fit(f.amount(value, scene.unit, value), { width: slot - 10, max: 38, rows: 1, weight: 700, family: 'display' }).size));
    const now = f.latest(entry, t);
    values.forEach((value, k) => {
      const p = ease((t - entry.lead - entry.cues[k]) / 1.1), x = BODY + slot * (k + 0.5);
      f.appear((t - 0.6 - k * 0.12) / 0.5, 0, () => type.draw(names[k], x, bottom + 8, { color: C.muted, align: 'center' }), 10);
      if (p <= 0) return;
      const size = (Math.abs(value) / (high - low || 1)) * room * p;
      // Tek dizi, tek vurgu: en yüksek değer parlar, ötekiler geride durur.
      f.bar(x, zero, wide, value < 0 ? -size : size, value < 0 ? C.violet : C.deep, k === best);
      const text = type.fit(f.amount(value * p, scene.unit, value), { width: slot, max: digit, rows: 1, weight: 700, family: 'display' });
      const tip = value < 0 ? zero + size + 6 : zero - size - text.height - 4;
      type.draw(text, x, tip, { color: k === best ? '#ffffff' : C.text, align: 'center' });
      if (k === now) f.target = { x: x - text.width / 2 - 6, top: tip, bottom: tip + text.height };
    });
    ctx.fillStyle = '#4b7288';
    ctx.fillRect(BODY, zero, span * ease((t - 0.3) / 0.8), 2);
  },

  diagram(f, entry, t) {
    const top = f.heading(entry, t);
    diagram(f, entry, t, { x: BODY, y: top, width: RIGHT + 26 - BODY, height: 596 - top });
  },

  example(f, entry, t) {
    const { ctx, type } = f, { scene } = entry;
    const top = f.heading(entry, t) + 6, width = RIGHT + 24 - BODY;
    const body = type.fit(plain(scene.body), { width: width - 60, height: 124, max: 33, min: 19, rows: 4, weight: 600, leading: 1.28 });
    const high = body.height + 62, open = ease((t - 0.25) / 0.6);
    f.panel(BODY, top, width, high, { open });
    f.tag(BODY + 26, top - 18, f.labels.example, (t - 0.45) / 0.4, 21);
    f.write(body, BODY + 30, top + 36, ease((t - 0.5) / 1));
    if (!scene.items.length) return;
    const rows = f.rows(scene.items, { x: BODY + 78, top: top + high + 22, max: 35, loose: 34 });
    f.wire(BODY + 36, rows.map(({ block, y }) => y + block.pitch / 2), 20, (k) => f.cue(entry, t, k));
    rows.forEach((row, k) => {
      const { p, lit } = f.item(entry, t, k, row, BODY + 78), cy = row.y + row.block.pitch / 2;
      f.disc(BODY + 36, cy, 19, p, lit);
      const number = type.fit(String(k + 1), { width: 40, max: 24, weight: 700, family: 'display' });
      f.appear(p, 0, () => type.draw(number, BODY + 36, cy - number.height / 2, { color: lit > 0.5 ? C.on : C.soft, align: 'center' }));
      ctx.globalAlpha = 1;
    });
  },

  recap(f, entry, t) {
    const { ctx } = f;
    f.wreath(BODY + 470, 356, 232, unit((t - 0.2) / Math.max(3, entry.length * 0.7)));
    const top = f.heading(entry, t);
    f.rows(entry.scene.items, { x: BODY + 78, top, max: 40, weight: 600, loose: 44 }).forEach((row, k) => {
      const { p, lit } = f.item(entry, t, k, row, BODY + 78);
      if (p <= 0) return;
      f.disc(BODY + 34, row.y + row.block.pitch / 2, 22, p, 1);
      ctx.save();
      ctx.translate(BODY + 34, row.y + row.block.pitch / 2);
      ctx.strokeStyle = C.on;
      ctx.globalAlpha = 0.85 + 0.15 * lit;
      ctx.lineWidth = 5;
      ctx.setLineDash([36 * ease((p - 0.35) / 0.65), 100]);
      ctx.beginPath();
      ctx.moveTo(-10, 1);
      ctx.lineTo(-3, 8);
      ctx.lineTo(11, -8);
      ctx.stroke();
      ctx.restore();
    });
  },

  /** Dersin sonunda uygulamanın adı şifresi çözülür gibi yazılır. */
  ending(f, entry, t) {
    const { ctx, type } = f;
    const small = type.fit('PATH OF', { width: 500, max: 38, weight: 600, family: 'display' });
    f.appear((t - 0.1) / 0.5, -20, () => type.draw(small, LEFT + 6, 208, { color: C.soft }));
    const random = randomFrom(Math.floor(t * 18) * 77 + 3), size = 126;
    const light = ctx.createLinearGradient(0, 250, 0, 390);
    light.addColorStop(0, '#ffffff');
    light.addColorStop(1, C.cyan);
    ctx.save();
    ctx.font = type.fit('50cr4735', { width: 900, max: size, weight: 700, family: 'display' }).font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0, 226, 236, .6)';
    ctx.shadowBlur = 34;
    let x = LEFT;
    NAME.forEach((letter, i) => {
      const width = ctx.measureText(letter).width, done = t > 0.45 + i * 0.09;
      ctx.globalAlpha = unit((t - i * 0.04) / 0.2);
      ctx.fillStyle = done ? light : C.teal;
      ctx.fillText(done ? letter : NOISE[Math.floor(random() * NOISE.length)], x + width / 2, 364);
      x += width;
    });
    ctx.restore();
    f.rule(LEFT + 4, 398, x - LEFT - 8, ease((t - 0.3) / 1));
  },
};

// ---- Film ---------------------------------------------------------------------

export class Film {
  /** `plan`: timeline() sonucu. `mouth`: kare başına ses düzeyi (0..1). `portrait`: loadPortrait() sonucu. */
  constructor(ctx, { plan, lang, labels, mouth, portrait }) {
    Object.assign(this, { ctx, plan, lang, labels });
    this.type = new Type(ctx);
    this.ground = new Ground();
    this.sage = new Sage(portrait, mouth);
    this.signs = new Map();
    this.entries = plan.scenes.map((entry, index) => ({ ...entry, index, kind: entry.scene.kind }));
    this.entries.push({ kind: 'ending', index: this.entries.length, start: plan.ending, lead: 0, length: plan.seconds - plan.ending, cues: [], scene: {}, clip: { seconds: 0, words: [] } });
    for (const entry of this.entries) {
      entry.acts = acting(entry);
      entry.captions = entry.scene.narration ? captions(this.type, entry.scene.narration, entry.clip.words) : [];
    }
    // İlerleme çubuğu: her sahne süresince bir dilim.
    this.slices = this.entries.slice(0, -1).map(({ start, length }) => [(start / plan.ending) * W, ((start + length) / plan.ending) * W - 5]);
    this.current = ctx.createLinearGradient(0, 0, W, 0);
    this.current.addColorStop(0, C.cyan);
    this.current.addColorStop(1, C.teal);
  }

  draw(time) {
    const { ctx, entries, ground, sage } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let i = entries.length - 1;
    while (i > 0 && time < entries[i].start - TURN / 2) i -= 1;
    const entry = entries[i], before = entries[i - 1];
    const turn = before ? unit((time - entry.start + TURN / 2) / TURN) : 1;
    const stand = sage.stand(time, before, entry, turn);
    ground.draw(ctx, time, sage.light(stand));
    sage.draw(ctx, time, entry, stand, this.target);
    this.target = null;
    if (turn < 1) ground.tear(ctx, turn, time, () => this.scene(before, time), () => this.scene(entry, time));
    else {
      this.scene(entry, time);
      sage.beam(ctx, this.target);
    }
    this.frame(entry);
    this.strip(time);
    caption(ctx, this.type, entry.scene.narration, entry.captions, entry.clip.words, time - entry.start - entry.lead, entry.clip.seconds);
    const dark = Math.max(1 - time / 0.5, 1 - (this.plan.seconds - time) / 0.45);
    if (dark > 0) {
      ctx.globalAlpha = unit(dark);
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  scene(entry, time) {
    this.ctx.save();
    KINDS[entry.kind](this, entry, time - entry.start);
    this.ctx.restore();
  }

  // ---- Zamanlama ----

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

  /** Öğenin ışığı: anlatılırken 1, sıradaki belirince söner. */
  lit(entry, t, k) {
    return this.cue(entry, t, k) * (k + 1 < entry.cues.length ? 1 - this.cue(entry, t, k + 1) : 1);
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

  // ---- Yazı ----

  /** Başlığı yazar; içeriğin başlayabileceği yüksekliği döndürür. */
  heading(entry, t) {
    const block = this.type.fit(plain(entry.scene.heading), { width: RIGHT - LEFT + 10, height: 124, max: 56, min: 28, rows: 2, weight: 700, family: 'display', leading: 1.08, balance: true });
    this.neon(block, LEFT, 66, ease((t - 0.1) / 0.8));
    this.rule(LEFT, 66 + block.height + 10, 150, ease((t - 0.35) / 0.7));
    return 66 + block.height + 40;
  }

  /** Işıklı başlık: parıltısıyla bir kez çizilir, sonra satır satır açılır. */
  neon(block, x, y, reveal) {
    if (reveal <= 0) return;
    const { ctx } = this, pad = 44, count = block.lines.length;
    if (!this.signs.has(block)) {
      this.signs.set(block, sheet(block.width + pad * 2, block.height + pad * 2, (c) => {
        const light = c.createLinearGradient(0, pad, 0, pad + block.height);
        light.addColorStop(0, '#ffffff');
        light.addColorStop(1, '#7df3fa');
        c.shadowColor = 'rgba(0, 214, 228, .55)';
        c.shadowBlur = 26;
        this.type.draw(block, pad, pad, { color: light, ctx: c });
      }));
    }
    const sign = this.signs.get(block);
    block.lines.forEach((line, i) => {
      const part = unit(reveal * count - i);
      if (part <= 0) return;
      const top = i ? pad + i * block.pitch : 0, high = (i === count - 1 ? sign.height : pad + (i + 1) * block.pitch) - top;
      const wide = part < 1 ? pad + line.width * part : sign.width;
      ctx.drawImage(sign, 0, top, wide, high, x - pad, y - pad + top, wide, high);
      if (part < 1) this.cursor({ x: x + line.width * part, top: y + i * block.pitch, bottom: y + (i + 1) * block.pitch });
    });
  }

  /** Metni tarayarak yazar. */
  write(block, x, y, reveal) {
    const edge = this.type.draw(block, x, y, { color: C.text, reveal });
    if (edge) this.cursor(edge);
  }

  cursor({ x, top, bottom }) {
    const { ctx } = this;
    ctx.fillStyle = C.cyan;
    ctx.fillRect(x, top + 5, 3, bottom - top - 10);
    ctx.save();
    ctx.globalAlpha *= 0.16;
    ctx.fillRect(x - 16, top + 5, 16, bottom - top - 10);
    ctx.restore();
  }

  /** Satırları aynı boyda dizer ve verilen alana dikey olarak yerleştirir. */
  rows(texts, { x, right = RIGHT + 12, top, bottom = 596, max, weight = 400, loose = 34 }) {
    const options = { width: right - x, min: 16, weight, leading: 1.22 };
    let size = max, blocks, total;
    do {
      blocks = texts.map((text) => this.type.fit(plain(text), { ...options, max: size }));
      size = Math.min(size, ...blocks.map((block) => block.size)) - 1;
      total = blocks.reduce((sum, block) => sum + block.height, 0) + 12 * (texts.length - 1);
    } while (total > bottom - top && size >= 16);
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

  /** Anlatım sırası gelince taranarak beliren satır; sıradaki gelene kadar ışıklı kalır. */
  item(entry, t, k, { block, y }, x, { from = BODY - 2, to = RIGHT + 24, accent = C.cyan } = {}) {
    const { ctx } = this, p = this.cue(entry, t, k), lit = this.lit(entry, t, k);
    if (lit > 0) {
      const light = ctx.createLinearGradient(from, 0, to, 0);
      light.addColorStop(0, `${accent}30`);
      light.addColorStop(1, `${accent}00`);
      ctx.save();
      ctx.globalAlpha *= lit;
      ctx.fillStyle = light;
      ctx.fillRect(from, y - 9, to - from, block.height + 18);
      ctx.fillStyle = accent;
      ctx.fillRect(from, y - 9, 3, block.height + 18);
      ctx.restore();
      this.target = { x: from, top: y, bottom: y + block.height };
    }
    ctx.save();
    ctx.globalAlpha *= 0.8 + 0.2 * lit;
    this.write(block, x, y, ease(p));
    ctx.restore();
    return { p, lit };
  }

  /** "56 %", "%56", "3,2 km": sayı ve birim dersin dilinde yazılır. */
  amount(value, name, final) {
    const digits = Number.isInteger(final) ? 0 : Math.min(2, String(final).split('.')[1]?.length ?? 0);
    const options = { minimumFractionDigits: digits, maximumFractionDigits: digits };
    if (name.trim() === '%') return new Intl.NumberFormat(this.lang, { ...options, style: 'percent' }).format(value / 100);
    return `${new Intl.NumberFormat(this.lang, options).format(value)}${name ? ` ${plain(name)}` : ''}`;
  }

  // ---- Şekiller ----

  /** Köşeleri kesik levhanın çevresi. */
  outline(x, y, w, h, cut) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(x + cut, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - cut);
    ctx.lineTo(x + w - cut, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + cut);
    ctx.closePath();
  }

  /** Ortasından iki yana açılan hologram levhası. */
  panel(x, y, w, h, { accent = C.cyan, open = 1, fill = 'rgba(11, 25, 43, .84)' } = {}) {
    if (open <= 0) return;
    const { ctx } = this, high = h * open, top = y + (h - high) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 3, top - 2, w + 6, high + 4);
    ctx.clip();
    this.outline(x, y, w, h, 18);
    ctx.fillStyle = fill;
    ctx.fill();
    const light = ctx.createLinearGradient(0, y, 0, y + Math.min(h, 130));
    light.addColorStop(0, `${accent}26`);
    light.addColorStop(1, `${accent}00`);
    ctx.fillStyle = light;
    ctx.fill();
    ctx.strokeStyle = `${accent}80`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + w - 30, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + 30);
    ctx.moveTo(x, y + h - 30);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x + 30, y + h);
    ctx.stroke();
    ctx.restore();
    if (open < 1) {
      ctx.fillStyle = C.tint;
      ctx.fillRect(x, top - 1, w, 2);
      ctx.fillRect(x, top + high - 1, w, 2);
    }
  }

  /** Merdivenin bir basamağı. */
  slab(x, y, w, h, lit) {
    const { ctx } = this;
    this.outline(x, y, w, h, 12);
    const fill = ctx.createLinearGradient(x, 0, x + w, 0);
    fill.addColorStop(0, '#15304a');
    fill.addColorStop(1, '#0c1a2c');
    ctx.fillStyle = fill;
    ctx.fill();
    if (lit > 0) {
      const light = ctx.createLinearGradient(x, 0, x + w, 0);
      light.addColorStop(0, `${C.cyan}3d`);
      light.addColorStop(1, `${C.cyan}00`);
      ctx.save();
      ctx.globalAlpha *= lit;
      ctx.fillStyle = light;
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = lit > 0.5 ? C.cyan : '#1e8499';
    ctx.fillRect(x + 12, y, w - 12, 3);
  }

  /** Eğik kenarlı ışıklı etiket. */
  tag(x, y, text, p, max = 25) {
    const { type, ctx } = this, block = type.fit(text, { width: 420, max, rows: 1, weight: 600, family: 'display' });
    const w = block.width + 46, h = block.size + 17;
    this.appear(p, -24, () => {
      const light = ctx.createLinearGradient(x, 0, x + w, 0);
      light.addColorStop(0, C.cyan);
      light.addColorStop(1, C.teal);
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.moveTo(x + 11, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w - 11, y + h);
      ctx.lineTo(x, y + h);
      ctx.fill();
      type.draw(block, x + w / 2, y + (h - block.height) / 2, { color: C.on, align: 'center' });
    });
  }

  /** Başlık altı çizgisi: ucunda lehim noktası. */
  rule(x, y, width, p) {
    if (p <= 0) return;
    const { ctx } = this, end = x + width * p;
    const light = ctx.createLinearGradient(x, 0, x + width, 0);
    light.addColorStop(0, C.cyan);
    light.addColorStop(1, `${C.cyan}55`);
    ctx.fillStyle = light;
    ctx.fillRect(x, y, width * p, 3);
    ctx.fillStyle = C.soft;
    ctx.beginPath();
    ctx.arc(end + 4, y + 1.5, 4, 0, 7);
    ctx.fill();
  }

  /** Öğeleri birbirine bağlayan hat. */
  wire(x, stops, r, shown) {
    const { ctx } = this;
    ctx.fillStyle = '#22687c';
    for (let k = 1; k < stops.length; k++) {
      const p = ease(shown(k));
      if (p > 0) ctx.fillRect(x - 1, stops[k - 1] + r, 2, (stops[k] - stops[k - 1] - 2 * r) * p);
    }
  }

  /** Devre noktası: madde imi. */
  pad(x, y, r, p, lit) {
    if (p <= 0) return;
    const { ctx } = this, k = spring(p);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.fillStyle = C.bg;
    ctx.strokeStyle = lit > 0.5 ? C.cyan : '#2f93aa';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = C.cyan;
    ctx.globalAlpha *= 0.45 + 0.55 * lit;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.4, 0, 7);
    ctx.fill();
    ctx.restore();
  }

  /** Dolu yuvarlak: numara ya da onay imi taşır. */
  disc(x, y, r, p, lit) {
    if (p <= 0) return;
    const { ctx } = this, light = ctx.createLinearGradient(x, y - r, x, y + r);
    light.addColorStop(0, C.cyan);
    light.addColorStop(1, C.teal);
    ctx.beginPath();
    ctx.arc(x, y, r * spring(p), 0, 7);
    ctx.fillStyle = '#123149';
    ctx.fill();
    ctx.save();
    ctx.globalAlpha *= lit;
    ctx.fillStyle = light;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = C.teal;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  diamond(x, y, r, p, lit, color = C.cyan) {
    if (p <= 0) return;
    const { ctx } = this, k = r * spring(p);
    ctx.save();
    ctx.globalAlpha *= 0.6 + 0.4 * lit;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - k, y);
    ctx.lineTo(x, y - k);
    ctx.lineTo(x + k, y);
    ctx.lineTo(x, y + k);
    ctx.fill();
    ctx.restore();
  }

  brackets(x, y, width, height, p) {
    if (p <= 0) return;
    const { ctx } = this, long = 46 * p;
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + width, y, -1, 1], [x, y + height, 1, -1], [x + width, y + height, -1, -1]]) {
      ctx.moveTo(cx + long * sx, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + long * sy);
    }
    ctx.stroke();
  }

  /** Grafik çubuğu: tabanı düz, ucu yuvarlak. `size` negatifse aşağı uzar. */
  bar(x, base, width, size, color, best) {
    const { ctx } = this, long = Math.abs(size), r = Math.min(7, long);
    ctx.save();
    ctx.translate(x - width / 2, base);
    if (size < 0) ctx.scale(1, -1);
    ctx.beginPath();
    ctx.roundRect(0, -long, width, long, [r, r, 0, 0]);
    if (best) {
      const light = ctx.createLinearGradient(0, -long, 0, 0);
      light.addColorStop(0, C.cyan);
      light.addColorStop(1, '#00a79a');
      ctx.fillStyle = light;
      ctx.shadowColor = 'rgba(0, 226, 236, .5)';
      ctx.shadowBlur = 24;
    } else ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  /** Basamak yerine oturunca sıçrayan kıvılcımlar. */
  sparks(from, to, y, p, seed) {
    const { ctx } = this, random = randomFrom(seed * 97 + 5);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.strokeStyle = C.soft;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 30; i++) {
      const x = from + random() * (to - from), side = (random() - 0.5) * 80 * ease(p), up = (8 + random() * 52) * ease(p), long = (5 + random() * 12) * (1 - p);
      ctx.moveTo(x + side, y - up);
      ctx.lineTo(x + side * 1.12, y - up - long);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Özetin arkasındaki neon defne çelengi: yaprakları özet ilerledikçe açılır. */
  wreath(x, y, r, p) {
    const { ctx } = this, count = 17;
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0, 210, 200, .24)';
    ctx.fillStyle = 'rgba(0, 196, 190, .06)';
    for (const side of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const grow = ease((p * (count + 4)) / 4 - i / 4);
        if (grow <= 0) break;
        const angle = Math.PI / 2 - side * (0.16 + i * 0.158);
        for (const tilt of [0.62, -0.62]) {
          ctx.save();
          ctx.rotate(angle);
          ctx.translate(r, 0);
          ctx.rotate((-side * Math.PI) / 2 + tilt);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(28 * grow, -19 * grow, 62 * grow, 0);
          ctx.quadraticCurveTo(28 * grow, 19 * grow, 0, 0);
          ctx.fill();
          ctx.moveTo(0, 0);
          ctx.lineTo(46 * grow, 0);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  // ---- Çerçeve, ilerleme çubuğu ve altyazı ----

  frame(entry) {
    const { ctx } = this, total = this.entries.length - 1;
    ctx.strokeStyle = 'rgba(0, 210, 222, .42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [x, side] of [[22, 1], [W - 22, -1]]) {
      ctx.moveTo(x + 26 * side, 21);
      ctx.lineTo(x, 21);
      ctx.lineTo(x, 47);
    }
    ctx.stroke();
    if (entry.index === total) return;
    ctx.font = '600 15px "Cascadia Mono", Consolas, "Noto Sans Mono", monospace';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = C.faint;
    ctx.textAlign = 'left';
    ctx.fillText('50cr4735', 40, 41);
    ctx.textAlign = 'right';
    ctx.fillText(`${String(entry.index + 1).padStart(2, '0')}/${String(total).padStart(2, '0')}`, W - 40, 41);
  }

  strip(time) {
    const { ctx } = this, at = W * unit(time / this.plan.ending);
    ctx.fillStyle = '#04070e';
    ctx.fillRect(0, STRIP, W, H - STRIP);
    ctx.fillStyle = '#16394a';
    for (const [from, to] of this.slices) ctx.fillRect(from, STRIP - 6, to - from, 5);
    ctx.fillStyle = this.current;
    for (const [from, to] of this.slices) if (at > from) ctx.fillRect(from, STRIP - 6, Math.min(at, to) - from, 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(at - 2, STRIP - 8, 4, 9);
  }
}
