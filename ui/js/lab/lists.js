// Sırayla açılan parçalar: adımlar, zaman çizgisi, çizelge, önce-sonra, hücreler, cümle ve özet.
// Hepsinde `next()` sıradaki satırı getirir, `show()` kalanların hepsini, `mark(i)` birini aydınlatır (ilki 0).
import { C, ease, spring, unit } from '../video/look.js';
import { all, curves, stagger, tween } from './flow.js';
import { TINT, blend, emblem, fade, glow, lay, panel, rich, tagged, tone, type, word } from './draw.js';
import { mood } from './mood.js';
import { Node, now } from './node.js';

const plainText = (value) => rich(value).text;

class List extends Node {
  constructor(items, more) {
    super(more);
    const name = this.constructor.name;
    if (!Array.isArray(items) || !items.length) throw new Error(`${name}: the first argument must be a non-empty array`);
    this.rows = items.map((item) => ({ ...(item !== null && typeof item === 'object' && !Array.isArray(item) ? item : { text: item }), p: 0, lit: 0 }));
    this.turn = 0;
  }

  /** Sıradaki satırı getirir; önceki satırın parıltısı söner. */
  *next(seconds = 0.7) {
    const { rows, turn } = this, row = rows[turn];
    if (!row) {
      now.stage?.note(`${this.constructor.name}.next(): called more than ${rows.length} times, there is no row left`);
      return;
    }
    this.enter('');
    now.stage?.sound('dot', 0.7, { pitch: (turn % 5) + 1 });
    this.shown = 1;
    this.turn += 1;
    yield* all(tween(row, { p: 1, lit: 1 }, seconds, curves.linear), ...rows.slice(0, turn).filter(({ lit }) => lit > 0).map((old) => tween(old, { lit: 0 }, 0.4)));
  }

  *show(seconds = 0.6, gap = 0.16) {
    this.enter();
    this.shown = 1;
    const left = this.rows.slice(this.turn);
    this.turn = this.rows.length;
    yield* stagger(gap, ...left.map((row) => () => tween(row, { p: 1 }, seconds, curves.linear)));
  }

  /** Yalnızca i. satırı aydınlatır; -1 hepsini söndürür. */
  *mark(i = -1, seconds = 0.4) {
    if (i >= this.rows.length) now.stage?.note(`${this.constructor.name}.mark(${i}): there are only ${this.rows.length} rows, the first is 0`);
    now.stage?.host.notice(this);
    yield* all(...this.rows.map((row, k) => tween(row, { lit: k === i ? 1 : 0 }, seconds)));
  }

  arrive() {}

  shine() {}
}

/** Alt alta adımlar ya da maddeler: 'metin' ya da { text, note, icon, tint }. `numbers: false` ise numara yerine nokta. */
export class Steps extends List {
  constructor(items, { width = 620, size = 32, gap = 16, numbers = true, ...more } = {}) {
    super(items, { width, ...more });
    Object.assign(this, { numbers });
    let high = 0;
    for (; size >= 17; size -= 1) {
      for (const row of this.rows) {
        row.rich = rich(row.text);
        row.small = rich(row.note);
        row.block = type.fit(row.rich.text, { width: width - 104, max: size, min: 15, rows: 3, weight: 600, family: 'display', leading: 1.2 });
        row.foot = row.small.text ? type.fit(row.small.text, { width: width - 104, max: size * 0.7, min: 14, rows: 3 }) : null;
        row.high = Math.max(56, row.block.height + (row.foot?.height ?? 0) + 24);
      }
      high = this.rows.reduce((sum, row) => sum + row.high, 0) + gap * (items.length - 1);
      if (high <= (more.height ?? 540)) break;
    }
    this.height = high;
    let y = -high / 2;
    for (const row of this.rows) {
      row.y = y + row.high / 2;
      y += row.high + gap;
    }
  }

  /** i. satırın ya da parçanın içindeki noktanın yeri. */
  at(i) { return this.spot(-this.width / 2 + 40, this.rows[i]?.y ?? 0); }

  draw(g) {
    const own = g.globalAlpha, left = -this.width / 2;
    this.rows.forEach((row, i) => {
      if (row.p <= 0) return;
      const { y, high, block, foot, lit, icon } = row, p = ease(row.p), tint = tone(row.tint, this.tint), before = this.rows[i - 1];
      g.globalAlpha = own * p;
      if (before) {
        g.fillStyle = fade(tint, 0.35);
        g.fillRect(left + 39, before.y + 26, 2, (y - 26 - before.y - 26) * p);
      }
      panel(g, left + 76, y - high / 2, (this.width - 76) * p, high, { tint, lit: lit * 0.7, cut: 12 });
      const k = spring(unit(row.p * 1.4));
      if (icon) {
        glow(g, left + 40, y, 44, tint, 0.2 + 0.4 * lit);
        g.drawImage(emblem(icon, tint), left + 40 - 34 * k, y - 34 * k, 68 * k, 68 * k);
      } else {
        glow(g, left + 40, y, 46, tint, 0.25 + 0.4 * lit);
        g.fillStyle = blend(C.plate, tint, 0.12 + 0.88 * lit);
        g.strokeStyle = tint;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(left + 40, y, (this.numbers ? 25 : 11) * k, 0, 7);
        g.fill();
        g.stroke();
        if (this.numbers) word(g, String(i + 1), left + 40, y + 10, { size: 28, weight: 700, color: lit > 0.5 ? C.on : tint, align: 'center' });
      }
      const top = y - (block.height + (foot?.height ?? 0)) / 2;
      lay(g, row.rich, block, left + 98, top, { accent: tint, align: 'left', reveal: ease(row.p * 1.1) });
      if (foot) lay(g, row.small, foot, left + 98, top + block.height, { color: C.muted, accent: tint, align: 'left' });
    });
    g.globalAlpha = own;
  }
}

/** Zaman çizgisi: { when, what, icon, tint }; olaylar eşit aralıklıdır, levhaları bir üstte bir altta durur. */
export class Timeline extends List {
  constructor(events, { width = 780, ...more } = {}) {
    super(events, { width, height: 440, ...more });
    const slot = width / this.rows.length, wide = this.rows.length > 2 ? Math.min(300, slot * 1.72) : Math.min(340, slot - 24);
    this.wide = wide;
    this.rows.forEach((row, i) => {
      row.x = -width / 2 + slot * (i + 0.5);
      row.side = this.rows.length > 2 && i % 2 ? 1 : -1;
      // Uçtaki levhalar çizginin dışına taşmaz.
      row.card = Math.max(-width / 2 + wide / 2, Math.min(width / 2 - wide / 2, row.x));
      row.top = type.fit(plainText(row.when), { width: wide - 36, max: 34, min: 18, rows: 1, weight: 700, family: 'display' });
      row.body = type.fit(plainText(row.what ?? row.text), { width: wide - 36 - (row.icon ? 54 : 0), max: 24, min: 14, rows: 4, height: 96, leading: 1.24 });
    });
  }

  at(i) { return this.spot(this.rows[i]?.x ?? 0, 0); }

  draw(g) {
    const own = g.globalAlpha, { width: w, rows, wide } = this, reach = rows.reduce((far, row, i) => Math.max(far, row.p > 0 ? (rows[i - 1]?.x ?? -w / 2) + (row.x - (rows[i - 1]?.x ?? -w / 2)) * ease(row.p * 1.6) : -w / 2), -w / 2);
    g.lineCap = 'round';
    g.lineWidth = 4;
    g.strokeStyle = C.track;
    g.beginPath();
    g.moveTo(-w / 2, 0);
    g.lineTo(w / 2, 0);
    g.stroke();
    g.strokeStyle = this.tint;
    g.beginPath();
    g.moveTo(-w / 2, 0);
    g.lineTo(reach, 0);
    g.stroke();
    glow(g, reach, 0, 34, this.tint, 0.8);
    for (const row of rows) {
      if (row.p <= 0) continue;
      const { x, side, card, top, body, lit, icon } = row, tint = tone(row.tint, this.tint), p = ease((row.p - 0.35) / 0.65), high = top.height + body.height + 30, y = side < 0 ? -44 - high : 44;
      g.globalAlpha = own;
      g.fillStyle = blend(C.plate, tint, 0.2 + 0.8 * lit);
      g.strokeStyle = tint;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, 0, 10 * spring(unit(row.p * 2)), 0, 7);
      g.fill();
      g.stroke();
      if (p <= 0) continue;
      g.globalAlpha = own * p * 0.7;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, 14 * side);
      g.lineTo(x, 44 * side);
      g.stroke();
      g.globalAlpha = own * p;
      panel(g, card - wide / 2, y, wide, high, { tint, open: p, lit: lit * 0.6 });
      if (p < 0.9) continue;
      type.draw(top, card - wide / 2 + 18, y + 12, { color: tint, ctx: g });
      type.draw(body, card - wide / 2 + 18 + (icon ? 54 : 0), y + 16 + top.height, { color: C.body, ctx: g });
      if (icon) g.drawImage(emblem(icon, tint), card - wide / 2 + 10, y + 12 + top.height, 56, 56);
    }
    g.globalAlpha = own;
  }
}

/** Çizelge: satır dizilerinin dizisi. `head: true` ise ilk satır başlıktır ve baştan görünür. `mark(satır, sütun)` bir hücreyi aydınlatır. */
export class Table extends List {
  constructor(rows, { width = 760, head = true, size = 26, ...more } = {}) {
    super(rows.map((cells) => ({ cells: [cells].flat().map(plainText) })), { width, ...more });
    this.head = head;
    const count = Math.max(...this.rows.map(({ cells }) => cells.length)), needs = Array.from({ length: count }, (_, c) => Math.max(...this.rows.map(({ cells }) => type.fit(cells[c] ?? '', { width: 1000, max: size, rows: 1, weight: 600, family: 'display' }).width)) + 44);
    // Sütunlar içeriğine göre pay alır; hiçbiri ortalamanın yarısından dar olmaz.
    const shares = needs.map((need) => Math.max(need, (width / count) * 0.55)), total = shares.reduce((a, b) => a + b, 0);
    let x = -width / 2;
    this.columns = shares.map((share) => { const wide = (share / total) * width, column = { x, wide }; x += wide; return column; });
    for (const row of this.rows) {
      row.blocks = row.cells.map((text, c) => type.fit(text, { width: this.columns[c].wide - 28, max: size, min: 13, rows: 3, weight: 600, family: 'display', leading: 1.16 }));
      row.high = Math.max(50, ...row.blocks.map((block) => block.height + 22));
      row.hits = {};
    }
    this.height = this.rows.reduce((sum, { high }) => sum + high, 0);
    let y = -this.height / 2;
    for (const row of this.rows) { row.y = y; y += row.high; }
    if (head) { this.rows[0].p = 1; this.turn = 1; }
  }

  *mark(r, c, seconds = 0.4) {
    if (c === undefined) return void (yield* super.mark(r, seconds));
    const row = this.rows[r];
    if (!row?.cells[c] && row?.cells[c] !== '') return void now.stage?.note(`Table.mark(${r}, ${c}): there is no such cell, the first is (0, 0)`);
    row.hits[c] ??= { p: 0 };
    now.stage?.sound('tick', 0.5);
    yield* tween(row.hits[c], { p: 1 }, seconds);
  }

  /** Hücrenin ortası. */
  at(r, c) { const row = this.rows[r], column = this.columns[c]; return this.spot(column.x + column.wide / 2, row.y + row.high / 2); }

  draw(g) {
    const own = g.globalAlpha, { width: w, height: h, tint } = this;
    g.fillStyle = C.slab;
    g.fillRect(-w / 2, -h / 2, w, h * ease(Math.max(...this.rows.map((row, i) => (row.p * (i + 1)) / this.rows.length))));
    this.rows.forEach((row, r) => {
      if (row.p <= 0) return;
      const title = this.head && r === 0, p = ease(row.p);
      g.globalAlpha = own * p;
      g.fillStyle = title ? fade(tint, 0.2) : fade(tint, 0.02 + 0.2 * row.lit + (r % 2 ? 0 : 0.04));
      g.fillRect(-w / 2, row.y, w * p, row.high);
      g.fillStyle = fade(tint, title ? 0.9 : 0.2);
      g.fillRect(-w / 2, row.y + row.high - (title ? 2.5 : 1), w * p, title ? 2.5 : 1);
      row.blocks.forEach((block, c) => {
        const { x, wide } = this.columns[c], hit = row.hits[c]?.p ?? 0;
        if (hit > 0) {
          g.fillStyle = fade(tint, 0.3 * hit);
          g.strokeStyle = fade(tint, hit);
          g.lineWidth = 2.5;
          g.beginPath();
          g.roundRect(x + 4, row.y + 4, wide - 8, row.high - 8, 8);
          g.fill();
          g.stroke();
        }
        type.draw(block, x + wide / 2, row.y + (row.high - block.height) / 2, { color: title ? tint : blend(C.body, C.bright, Math.max(hit, row.lit)), align: 'center', ctx: g });
      });
    });
    g.globalAlpha = own;
  }
}

/** Neden ve sonuç satırları: { name, from, to, note, icon, tint }: "V  3 V → 6 V  2 kat". */
export class Change extends List {
  constructor(rows, { width = 560, size = 32, ...more } = {}) {
    super(rows, { width, height: rows?.length * 72, ...more });
    this.size = size;
  }

  draw(g) {
    const own = g.globalAlpha, left = -this.width / 2, { size, width: w, rows } = this;
    const fit = (text, wide, max, weight = 700) => type.fit(plainText(text), { width: wide, max, min: 13, rows: 1, weight, family: 'display' });
    rows.forEach((row, i) => {
      if (row.p <= 0) return;
      const y = (i - (rows.length - 1) / 2) * 72, p = ease(row.p * 1.8), q = ease((row.p - 0.35) * 2.4), tint = tone(row.tint, this.tint), wide = { name: w * 0.26, value: w * 0.2, note: w * 0.2 };
      const put = (text, x, room, max, color, align) => { const block = fit(text, room, max); word(g, plainText(text), x, y + block.size * 0.35, { size: block.size, weight: 700, color, align }); };
      g.globalAlpha = own * p;
      if (row.icon) g.drawImage(emblem(row.icon, tint), left, y - 30, 60, 60);
      put(row.name, left + (row.icon ? 64 : 0), wide.name - (row.icon ? 64 : 0), size, tint, 'left');
      put(row.from, left + wide.name + wide.value, wide.value - 8, size, C.muted, 'right');
      g.globalAlpha = own * q;
      const x = left + wide.name + wide.value + w * 0.015, long = w * 0.06;
      g.strokeStyle = C.muted;
      g.lineWidth = 2.6;
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + long * q, y);
      g.moveTo(x + long * q - 8, y - 8);
      g.lineTo(x + long * q, y);
      g.lineTo(x + long * q - 8, y + 8);
      g.stroke();
      put(row.to, x + long + w * 0.025, wide.value - 8, size, C.ink, 'left');
      if (!row.note) return;
      g.fillStyle = C.plate;
      g.strokeStyle = tint;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(w / 2 - wide.note, y - 20, wide.note, 40, 9);
      g.fill();
      g.stroke();
      put(row.note, w / 2 - wide.note / 2, wide.note - 14, size * 0.72, tint, 'center');
    });
    g.globalAlpha = own;
  }
}

/** Kapanış özeti: { icon ya da symbol, text, tint }. 50cr4735 `front` yerindeyken solda durur. `close(metin)` son sözü alta yazar. */
export class Recap extends List {
  constructor(rows, { width = 590, ...more } = {}) {
    super(rows, { x: 372, y: 290, width, hud: true, ...more });
    Object.assign(this, { last: null, done: 0, placed: 'x' in more });
    this.pitch = Math.min(112, 430 / this.rows.length);
    this.height = this.pitch * this.rows.length;
    for (const row of this.rows) {
      row.rich = rich(row.text);
      row.block = type.fit(row.rich.text, { width: width - 104, height: this.pitch - 10, max: 38, min: 17, rows: 2, weight: 700, family: 'display', leading: 1.14, balance: true });
    }
  }

  /** 50cr4735 sağda durmuyorsa ortaya geçer. */
  enter(...more) {
    if (!this.shown && !this.placed && mood.chosen && !now.stage?.host.fronted) this.x = 640;
    super.enter(...more);
  }

  *close(text = '') {
    this.last = rich(text);
    now.stage?.sound('win', 0.8);
    yield* tween(this, { done: 1 }, 1, curves.out);
  }

  draw(g) {
    const own = g.globalAlpha, side = Math.min(76, this.pitch - 18), left = -this.width / 2;
    this.rows.forEach(({ symbol, icon, rich: text, block, tint: color, p, lit }, i) => {
      if (p <= 0) return;
      const q = ease(p), x = left - 40 * (1 - q), y = (i - (this.rows.length - 1) / 2) * this.pitch, tint = tone(color, this.tint);
      g.globalAlpha = own * q;
      glow(g, x + side / 2, y, side, tint, 0.3 + 0.3 * lit);
      g.fillStyle = C.plate;
      g.strokeStyle = tint;
      g.lineWidth = 2.4;
      g.beginPath();
      g.roundRect(x, y - side / 2, side, side, 16);
      g.fill();
      g.stroke();
      if (icon) g.drawImage(emblem(icon, tint), x + side * 0.05, y - side * 0.45, side * 0.9, side * 0.9);
      else {
        const { size } = type.fit(plainText(symbol ?? String(i + 1)), { width: side - 14, max: side * 0.68, min: 12, rows: 1, weight: 600, family: 'serif' });
        word(g, plainText(symbol ?? String(i + 1)), x + side / 2, y + size * 0.33, { size, family: 'serif', color: tint, align: 'center' });
      }
      lay(g, text, block, x + side + 28, y - block.height / 2, { accent: tint, align: 'left' });
    });
    if (this.last?.text && this.done > 0) {
      g.globalAlpha = own * this.done;
      const block = type.fit(this.last.text, { width: this.width + 20, height: 90, max: 46, min: 20, rows: 2, weight: 700, family: 'display', leading: 1.12, balance: true }), y = this.height / 2 + 26;
      g.fillStyle = C.accent;
      g.fillRect(left, y, 180 * this.done, 3);
      lay(g, this.last, block, left, y + 14, { accent: TINT.amber, align: 'left' });
    }
    g.globalAlpha = own;
  }
}

/** Kareler ızgarası: bellek gözleri, takvim, kesir, olasılık. */
export class Cells extends Node {
  constructor({ columns = 5, rows = 3, size = 58, gap = 7, ...more } = {}) {
    super(more);
    Object.assign(this, { columns, lines: rows, size, gap, width: columns * (size + gap) - gap, height: rows * (size + gap) - gap });
    this.cells = Array.from({ length: columns * rows }, () => ({ fill: 0, lit: 0, text: '', tint: '' }));
  }

  /** i. gözün dünyadaki yeri; soldan sağa, yukarıdan aşağıya, ilki 0. */
  at(i) { const [x, y] = this.place(i); return this.spot(x, y); }

  place(i) { const pitch = this.size + this.gap; return [(i % this.columns) * pitch - this.width / 2 + this.size / 2, Math.floor(i / this.columns) * pitch - this.height / 2 + this.size / 2]; }

  /** Verilen gözleri sırayla doldurur: sayı ya da sayı dizisi. */
  *fill(which, { tint = '', text = '', gap = 0.08, seconds = 0.4, to = 1 } = {}) {
    if (!this.shown) yield* this.show(0.4);
    const list = [which].flat().map((i) => this.cells[i]).filter(Boolean);
    if (list.length < [which].flat().length) now.stage?.note(`Cells.fill(${JSON.stringify(which)}): there are only ${this.cells.length} cells, the first is 0`);
    list.forEach((cell, k) => Object.assign(cell, { tint: tint || cell.tint, text: String(Array.isArray(text) ? text[k] ?? '' : text || cell.text) }));
    now.stage?.sound('tick', 0.5);
    yield* stagger(gap, ...list.map((cell) => () => tween(cell, { fill: to }, seconds, curves.out)));
  }

  empty(which, more = {}) { return this.fill(which, { ...more, to: 0 }); }

  draw(g) {
    const { size } = this, own = g.globalAlpha, count = this.cells.length;
    this.cells.forEach((cell, i) => {
      const [x, y] = this.place(i), p = ease((this.shown * (count + 8) - i) / 8), tint = tone(cell.tint, this.tint);
      if (p <= 0) return;
      g.globalAlpha = own * p;
      if (cell.fill > 0) glow(g, x, y, size, tint, 0.22 * cell.fill);
      g.fillStyle = blend(C.well, tint, 0.72 * cell.fill);
      g.strokeStyle = fade(tint, 0.3 + 0.7 * cell.fill);
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(x - size / 2, y - size / 2, size, size, size * 0.16);
      g.fill();
      g.stroke();
      if (!cell.text) return;
      const { size: high } = type.fit(cell.text, { width: size - 10, max: size * 0.5, min: 9, rows: 1, weight: 700, family: 'display' });
      word(g, cell.text, x, y + high * 0.35, { size: high, weight: 700, color: cell.fill > 0.5 ? C.on : C.body, align: 'center' });
    });
    g.globalAlpha = own;
  }
}

/** Sözcükleri ayrı ayrı gösterilebilen cümle; `notes[i]` i. sözcüğün altına yazılır (çeviri, tür, okunuş). Dil dersleri için. */
export class Phrase extends List {
  constructor(text, { size = 46, width = 780, notes = [], ...more } = {}) {
    super([text].flat().join(' ').trim().split(/\s+/).map((piece, i) => ({ text: piece, note: notes[i] ?? '', tint: '' })), more);
    const lines = [[]];
    for (; size >= 20; size -= 2) {
      lines.length = 1;
      lines[0] = [];
      let x = 0;
      for (const row of this.rows) {
        row.wide = Math.max(type.fit(row.text, { width: 2000, max: size, rows: 1, weight: 700, family: 'display' }).width, row.note ? type.fit(row.note, { width: 2000, max: 20, rows: 1, weight: 600, family: 'display' }).width : 0) + size * 0.34;
        if (x + row.wide > width && x > 0) { lines.push([]); x = 0; }
        lines.at(-1).push(row);
        x += row.wide;
      }
      if (lines.length <= 3) break;
    }
    const pitch = size * 1.3 + (notes.length ? 32 : 10);
    lines.forEach((line, i) => {
      let x = -line.reduce((sum, row) => sum + row.wide, 0) / 2;
      for (const row of line) { Object.assign(row, { x: x + row.wide / 2, y: (i - (lines.length - 1) / 2) * pitch }); x += row.wide; }
    });
    Object.assign(this, { size, pitch, width: Math.max(...lines.map((line) => line.reduce((sum, row) => sum + row.wide, 0))), height: pitch * lines.length });
  }

  index(which) { return typeof which === 'number' ? which : this.rows.findIndex(({ text }) => text.toLowerCase().startsWith(String(which).toLowerCase())); }

  /** i. sözcüğün (ya da sözcüğün kendisinin) yeri. */
  at(which) { const row = this.rows[this.index(which)] ?? this.rows[0]; return this.spot(row.x, row.y); }

  /** Sözcüğü rengiyle öne çıkarır, altına not yazar. */
  *mark(which, { tint = 'amber', note } = {}, seconds = 0.5) {
    const row = this.rows[this.index(which)];
    if (!row) return void now.stage?.note(`Phrase.mark(${JSON.stringify(which)}): there is no such word`);
    Object.assign(row, { tint, note: note ?? row.note, lit: 0 });
    now.stage?.sound('tick', 0.5);
    yield* all(tween(row, { lit: 1 }, seconds), row.p < 1 ? tween(row, { p: 1 }, seconds, curves.linear) : []);
  }

  /** Sözcüğün yerine yenisi gelir. */
  *swap(which, text, seconds = 0.6) {
    const row = this.rows[this.index(which)];
    if (!row) return void now.stage?.note(`Phrase.swap(${JSON.stringify(which)}): there is no such word`);
    yield* tween(row, { p: 0 }, seconds / 2);
    row.text = String(text);
    yield* tween(row, { p: 1 }, seconds / 2, curves.out);
  }

  draw(g) {
    const own = g.globalAlpha, { size } = this;
    for (const { text, note, tint: color, x, y, p, lit, wide } of this.rows) {
      if (p <= 0) continue;
      const q = ease(p), tint = tone(color, this.tint), { size: high } = type.fit(text, { width: wide, max: size, min: 12, rows: 1, weight: 700, family: 'display' });
      g.globalAlpha = own * q;
      if (lit > 0) {
        g.fillStyle = fade(tint, 0.16 * lit);
        g.beginPath();
        g.roundRect(x - wide / 2 + 3, y - size * 0.68, wide - 6, size * 1.28, 9);
        g.fill();
        g.fillStyle = tint;
        g.fillRect(x - (wide / 2 - 8) * lit, y + size * 0.52, (wide - 16) * lit, 3);
      }
      word(g, text, x, y + high * 0.35 + 14 * (1 - q), { size: high, weight: 700, color: blend(C.ink, tint, color ? Math.max(lit, 0.75) : lit), align: 'center' });
      if (note) tagged(g, note, x, y + size * 0.52 + 25, { size: 20, weight: 600, color: color ? tint : C.muted });
    }
    g.globalAlpha = own;
  }
}
