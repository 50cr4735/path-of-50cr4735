// Grafikler: eksenler, işlev eğrisi, ölçümle ilerleyen çizgi, noktalar, "iki kat" okları ve çubuklar.
import { C, ease, unit } from '../video/look.js';
import { all, curves, stagger, tween } from './flow.js';
import { amount, blend, emblem, fade, glow, number, tagged, tone, type, word } from './draw.js';
import { Node, now } from './node.js';

/** Eksen aralığı için yuvarlak adım: 1, 2, 2.5, 5 ve katları. */
function stepFor(span) {
  const raw = span / 5, ten = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((k) => k * ten).find((step) => step >= raw * 0.99);
}

/** Grafiğin içindeki çizgi, nokta ya da alan: kendi `show`, `hide`, `to`, `pulse` akışları vardır. */
class Inner extends Node {
  constructor(graph, more) {
    super(more);
    this.parent = graph;
    graph.parts.push(this);
  }

  enter(tune, power) {
    this.parent.wake();
    super.enter(tune, power);
  }
}

class Curve extends Inner {
  constructor(graph, { thick = 4, label = '', dashed = false, ...more }) {
    super(graph, more);
    Object.assign(this, { thick, label, dashed, points: [], live: false, named: 0 });
  }

  *show(seconds = 1.2) {
    this.enter('draw', 0.5);
    yield* tween(this, { shown: 1 }, seconds);
    if (this.label) yield* tween(this, { named: 1 }, 0.4, curves.out);
  }

  /** Ölçüm çizgisini bitirir, ucuna adını yazar. */
  *finish() {
    this.live = false;
    yield* tween(this, { named: 1 }, 0.5, curves.out);
  }

  /** Çizginin ucu (ya da x değerindeki noktası) sahnede nerede. */
  tip(x) {
    const at = x === undefined ? this.points.at(-1) : this.points.reduce((best, p) => (Math.abs(p[0] - x) < Math.abs(best[0] - x) ? p : best));
    return this.parent.at(...(at ?? [0, 0]));
  }

  spot() { return this.points.length ? this.tip() : this.parent.spot(); }

  step() {
    if (!this.live || !this.read) return;
    const [x, y] = this.read(), last = this.points.at(-1), { across, up } = this.parent;
    if (!last || Math.hypot((x - last[0]) / (across.max - across.min), (y - last[1]) / (up.max - up.min)) > 0.002) this.points.push([x, y]);
  }
}

/**
 * Eksenli grafik. `across` ve `up`: { name, unit, min, max, step, tint }; `step: 0` eksene sayı yazmaz. (x, y) ortasıdır.
 * `curve(işlev)` eğri, `trace(() => [x, y])` ölçümü izleyen çizgi, `dot(x, y)` nokta, `area(işlev, a, b)` altındaki alan verir.
 */
export class Graph extends Node {
  constructor({ width = 480, height = 360, across = {}, up = {}, ...more } = {}) {
    super({ width, height, ...more });
    const axis = (given, tint) => {
      const min = given.min ?? 0, max = given.max ?? 10;
      if (!(max > min)) throw new Error(`Graph: max (${max}) must be greater than min (${min})`);
      const step = given.step === 0 || (given.step > 0 && (max - min) / given.step <= 24) ? given.step : stepFor(max - min);
      return { name: '', unit: '', ...given, min, max, step, tint: tone(given.tint, tint) };
    };
    Object.assign(this, { across: axis(across, '#9fd8e4'), up: axis(up, '#9fd8e4'), parts: [], leaps: [], probe: 0 });
  }

  /** Değerlerin sahnedeki yeri. */
  at(x, y) { return this.spot(...this.local(x, y)); }

  local(x, y) {
    const { across, up, width, height } = this;
    return [((x - across.min) / (across.max - across.min) - 0.5) * width, (0.5 - (y - up.min) / (up.max - up.min)) * height];
  }

  *show(seconds = 1.1) {
    this.enter('draw', 0.5);
    yield* tween(this, { shown: 1 }, seconds, curves.linear);
  }

  /** Eksenler gösterilmeden çizgi istendiyse önce onlar çizilir. */
  wake() {
    if (this.shown) return;
    this.shown = 0.001;
    now.stage?.run(this.show());
  }

  /** İşlevin eğrisi; `show()` ile soldan sağa çizilir. */
  curve(fn, { from = this.across.min, to = this.across.max, ...more } = {}) {
    if (typeof fn !== 'function') throw new Error('graph.curve(fn): fn must be a function of x');
    const line = new Curve(this, { tint: this.tint, ...more });
    for (let i = 0; i <= 160; i++) { const x = from + ((to - from) * i) / 160, y = fn(x); if (Number.isFinite(y)) line.points.push([x, y]); }
    return line;
  }

  /** Değişen değerleri izleyen çizgi: `read` her karede [x, y] verir. Bitince `finish()`. */
  trace(read, more = {}) {
    if (typeof read !== 'function') throw new Error('graph.trace(read): read must be a function returning [x, y]');
    const line = new Curve(this, { tint: this.tint, ...more });
    Object.assign(line, { read, live: true, shown: 1 });
    this.wake();
    return line;
  }

  dot(x, y, { label = '', guide = false, r = 7, ...more } = {}) { return Object.assign(new Inner(this, { tint: 'white', ...more }), { kind: 'dot', at: [x, y], label, guide, r, spot: () => this.at(x, y) }); }

  area(fn, from, to, more = {}) {
    const points = [];
    for (let i = 0; i <= 80; i++) { const x = from + ((to - from) * i) / 80; points.push([x, fn(x)]); }
    return Object.assign(new Inner(this, { tint: this.tint, ...more }), { kind: 'area', points });
  }

  /** İki noktanın eksenlerdeki farkını oklarla gösterir: leap([1, 10], [2, 20], '2 kat'). `hide` ile söner. */
  leap(from, to, text = '', text2 = text) {
    const pair = Object.assign(new Inner(this, {}), { kind: 'leap', from, to, texts: [text, text2], across: 0, up: 0 });
    return (function* () {
      pair.shown = 1;
      pair.enter('chime', 0.5);
      yield* tween(pair, { across: 1 }, 0.7);
      yield* tween(pair, { up: 1 }, 0.7);
      return pair;
    })();
  }

  step(dt, stage) { for (const part of this.parts) part.step?.(dt, stage); }

  arrive() {}

  draw(g) {
    const { width: w, height: h, across, up, shown } = this, own = g.globalAlpha, grid = ease((shown - 0.3) / 0.7), left = -w / 2, bottom = h / 2;
    g.globalAlpha = own * ease(shown * 2) * 0.86;
    g.fillStyle = '#030912';
    g.beginPath();
    g.roundRect(left - 78, -bottom - 58, w + 150, h + 122, 16);
    g.fill();
    g.globalAlpha = own * grid;
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(120, 210, 230, .13)';
    const ticks = ({ min, max, step }) => (step ? Array.from({ length: Math.floor((max - min) / step + 1.001) }, (_, i) => +(Math.ceil(min / step - 1e-6) * step + i * step).toFixed(10)).filter((value) => value <= max + 1e-9) : []);
    const columns = ticks(across), lines = ticks(up);
    g.beginPath();
    for (const value of columns) { const [x] = this.local(value, 0); g.moveTo(x, -bottom); g.lineTo(x, bottom); }
    for (const value of lines) { const [, y] = this.local(0, value); g.moveTo(left, y); g.lineTo(-left, y); }
    g.stroke();
    for (const value of columns) word(g, number(value), this.local(value, 0)[0], bottom + 26, { size: 18, family: 'sans', color: C.muted, align: 'center' });
    for (const value of lines) if (value !== up.min || up.min !== 0) word(g, number(value), left - 12, this.local(0, value)[1] + 6, { size: 18, family: 'sans', color: C.muted, align: 'right' });

    // Eksenler uzayarak çizilir; sıfır aralığın içindeyse oradan geçer.
    g.globalAlpha = own;
    const p = ease(shown / 0.7), x0 = across.min < 0 && across.max > 0 ? this.local(0, 0)[0] : left, y0 = up.min < 0 && up.max > 0 ? this.local(0, 0)[1] : bottom;
    const right = left + (w + 24) * p, top = bottom - (h + 24) * p;
    g.strokeStyle = '#9fd8e4';
    g.lineWidth = 2.5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, top); g.lineTo(x0, bottom);
    g.moveTo(left, y0); g.lineTo(right, y0);
    g.moveTo(right - 9, y0 - 6); g.lineTo(right, y0); g.lineTo(right - 9, y0 + 6);
    g.moveTo(x0 - 6, top + 9); g.lineTo(x0, top); g.lineTo(x0 + 6, top + 9);
    g.stroke();
    g.globalAlpha = own * grid;
    const named = (axis) => (axis.unit ? `${axis.name} (${axis.unit})` : axis.name), size = (text) => type.fit(text || ' ', { width: w, max: 20, min: 12, rows: 1, weight: 600, family: 'display' }).size;
    word(g, named(across), -left, bottom + 52, { size: size(named(across)), color: across.tint, align: 'right' });
    word(g, named(up), x0 + 16, -bottom - 22, { size: size(named(up)), color: up.tint });

    g.save();
    g.beginPath();
    g.rect(left - 4, -bottom - 4, w + 8, h + 8);
    g.clip();
    for (const part of this.parts) if (part.kind === 'area' && part.shown > 0) this.shade(g, part, own);
    for (const part of this.parts) if (part instanceof Curve && part.shown > 0) this.stroke(g, part, own);
    g.restore();
    for (const part of this.parts) if (part instanceof Curve && part.shown > 0) this.tail(g, part, own);
    for (const part of this.parts) {
      if (part.shown <= 0 || part.alpha <= 0) continue;
      if (part.kind === 'leap') this.stairs(g, part, own * part.alpha);
      if (part.kind === 'dot') this.pin(g, part, own * part.alpha);
    }
    const live = this.parts.findLast((part) => part.live);
    if (live && this.probe > 0 && live.points.length) this.reader(g, live, own * this.probe);
    g.globalAlpha = own;
  }

  shade(g, { points, tint, shown, alpha }, own) {
    const count = Math.max(2, Math.round(points.length * ease(shown))), base = this.local(0, Math.max(this.up.min, Math.min(this.up.max, 0)))[1];
    g.globalAlpha = own * alpha * 0.34;
    g.fillStyle = tint;
    g.beginPath();
    g.moveTo(this.local(points[0][0], 0)[0], base);
    for (const [x, y] of points.slice(0, count)) g.lineTo(...this.local(x, y));
    g.lineTo(this.local(points[count - 1][0], 0)[0], base);
    g.fill();
    g.globalAlpha = own;
  }

  visible({ points, shown, live }) { return live ? points : points.slice(0, Math.max(1, Math.round(points.length * unit(shown)))); }

  stroke(g, line, own) {
    const points = this.visible(line), path = new Path2D();
    if (points.length < 2) return;
    points.forEach(([x, y], i) => { const q = this.local(x, y); if (i) path.lineTo(...q); else path.moveTo(...q); });
    g.globalAlpha = own * line.alpha;
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = fade(line.tint, 0.18 + 0.25 * line.lit);
    g.lineWidth = line.thick * 3.2;
    if (!line.dashed) g.stroke(path);
    g.strokeStyle = line.tint;
    g.lineWidth = line.thick;
    if (line.dashed) g.setLineDash([9, 9]);
    g.stroke(path);
    g.setLineDash([]);
    g.globalAlpha = own;
  }

  /** Çizilmekte olan ucun ışığı ve bitince adı. */
  tail(g, line, own) {
    const points = this.visible(line), last = points.at(-1);
    if (!last) return;
    const [x, y] = this.local(...last), inside = Math.abs(y) <= this.height / 2 + 6;
    g.globalAlpha = own * line.alpha;
    if ((line.live || line.shown < 1) && inside) {
      glow(g, x, y, 46, line.tint, 1);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(x, y, 7, 0, 7);
      g.fill();
    }
    if (line.named > 0) {
      const high = Math.max(-this.height / 2 + 12, Math.min(this.height / 2 - 6, y)), near = x > this.width * 0.3;
      g.globalAlpha = own * line.alpha * line.named;
      tagged(g, line.label, near ? x - 8 : x + 14, near ? high - 16 : high + 8, { size: 23, color: blend(line.tint, '#ffffff', 0.45), align: near ? 'right' : 'left' });
    }
    g.globalAlpha = own;
  }

  pin(g, { at, tint, shown, lit, label, guide, r }, own) {
    const [x, y] = this.local(...at), k = ease(shown), { height: h, width: w } = this;
    if (guide) {
      g.globalAlpha = own * k * 0.75;
      g.setLineDash([4, 6]);
      g.lineWidth = 1.8;
      g.strokeStyle = tint;
      g.beginPath();
      g.moveTo(x, h / 2); g.lineTo(x, y); g.lineTo(-w / 2, y);
      g.stroke();
      g.setLineDash([]);
    }
    g.globalAlpha = own * k;
    glow(g, x, y, r * 4.4, tint, 0.7 + 0.3 * lit);
    g.fillStyle = '#06101c';
    g.beginPath();
    g.arc(x, y, (r + 2.5) * k, 0, 7);
    g.fill();
    g.fillStyle = tint;
    g.beginPath();
    g.arc(x, y, r * k, 0, 7);
    g.fill();
    if (label) tagged(g, label, x + (x > w * 0.3 ? -14 : 14), y - 14, { color: tint, align: x > w * 0.3 ? 'right' : 'left' });
    g.globalAlpha = own;
  }

  /** Ölçüm ucunun eksenlerdeki karşılığı. */
  reader(g, { points }, alpha) {
    const last = points.at(-1), [x, y] = this.local(...last), bottom = this.height / 2, left = -this.width / 2, { across, up } = this;
    g.globalAlpha = alpha * 0.8;
    g.setLineDash([5, 6]);
    g.lineWidth = 1.6;
    for (const [tint, a, b] of [[across.tint, x, bottom], [up.tint, left, y]]) {
      g.strokeStyle = tint;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(a, b);
      g.stroke();
    }
    g.setLineDash([]);
    g.globalAlpha = alpha;
    for (const [text, tint, a, b] of [[amount(last[0], across.unit, 1), across.tint, x, bottom + 20], [amount(last[1], up.unit, 1), up.tint, left - 40, y]]) {
      const wide = Math.max(74, type.fit(text, { width: 300, max: 20, rows: 1, weight: 700, family: 'display' }).width + 20);
      g.fillStyle = '#071521';
      g.strokeStyle = tint;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(a - wide / 2, b - 16, wide, 32, 8);
      g.fill();
      g.stroke();
      word(g, text, a, b + 7, { size: 20, weight: 700, color: tint, align: 'center' });
    }
  }

  stairs(g, { from, to, texts, across, up }, own) {
    const a = this.local(...from), b = this.local(...to), bottom = this.height / 2, left = -this.width / 2;
    for (const [part, tint, lines] of [[across, this.across.tint, [a, b].map((q) => [q[0], bottom, ...q])], [up, this.up.tint, [a, b].map((q) => [left, q[1], ...q])]]) {
      g.globalAlpha = own * unit(part * 3) * 0.75;
      g.setLineDash([4, 6]);
      g.lineWidth = 1.8;
      g.strokeStyle = tint;
      g.beginPath();
      for (const [x1, y1, x2, y2] of lines) { g.moveTo(x1, y1); g.lineTo(x2, y2); }
      g.stroke();
      g.setLineDash([]);
    }
    this.arc(g, a[0], bottom - 2, b[0], bottom - 2, 0, -38, this.across.tint, across, texts[0], own);
    this.arc(g, left + 2, a[1], left + 2, b[1], 42, 0, this.up.tint, up, texts[1], own);
  }

  /** İki nokta arasında bükülen, ucu oklu bağ. */
  arc(g, x1, y1, x2, y2, bx, by, tint, p, text, alpha) {
    if (p <= 0) return;
    const at = (t) => ({ x: (1 - t) ** 2 * x1 + 2 * t * (1 - t) * ((x1 + x2) / 2 + bx * 2) + t * t * x2, y: (1 - t) ** 2 * y1 + 2 * t * (1 - t) * ((y1 + y2) / 2 + by * 2) + t * t * y2 });
    g.globalAlpha = alpha;
    g.strokeStyle = tint;
    g.lineWidth = 3.4;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i <= 24; i++) { const q = at((i / 24) * p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); }
    const tip = at(p), back = at(Math.max(0, p - 0.14)), turn = Math.atan2(tip.y - back.y, tip.x - back.x);
    for (const side of [-0.5, 0.5]) { g.moveTo(tip.x - 12 * Math.cos(turn + side), tip.y - 12 * Math.sin(turn + side)); g.lineTo(tip.x, tip.y); }
    g.stroke();
    if (!text) return;
    const middle = at(0.5);
    g.globalAlpha = alpha * ease((p - 0.5) * 2);
    tagged(g, text, middle.x + (bx ? 12 : 0), middle.y + (bx ? 7 : -11), { color: tint, align: bx ? 'left' : 'center' });
  }
}

/** Çubuk grafik: { label, value, tint, icon }. `next()` sıradaki çubuğu büyütür, `set(i, değer)` değiştirir. */
export class Bars extends Node {
  constructor(items, { width = 640, height = 360, unit: measure = '', max, digits = 1, ...more } = {}) {
    super({ width, height, ...more });
    if (!Array.isArray(items) || !items.length) throw new Error('Bars: the first argument must be an array of { label, value }');
    this.rows = items.map((item) => ({ ...item, value: Number(item.value), p: 0, lit: 0 }));
    if (this.rows.some(({ value }) => !Number.isFinite(value))) throw new Error('Bars: every value must be a number');
    Object.assign(this, { turn: 0, unit: measure, digits, top: max ?? Math.max(...this.rows.map(({ value }) => value), 1e-9) });
  }

  *next(seconds = 0.9) {
    const row = this.rows[this.turn++];
    if (!row) return void now.stage?.note(`Bars.next(): called more than ${this.rows.length} times`);
    this.enter('');
    this.shown = 1;
    now.stage?.sound('rise', 0.45);
    yield* all(tween(row, { p: 1, lit: 1 }, seconds), ...this.rows.filter((old) => old !== row && old.lit > 0).map((old) => tween(old, { lit: 0 }, 0.4)));
  }

  *show(seconds = 0.9, gap = 0.18) {
    this.enter('rise', 0.45);
    this.shown = 1;
    const left = this.rows.slice(this.turn);
    this.turn = this.rows.length;
    yield* stagger(gap, ...left.map((row) => () => tween(row, { p: 1 }, seconds)));
  }

  *set(i, value, seconds = 0.9) {
    if (!this.rows[i]) return void now.stage?.note(`Bars.set(${i}): there are only ${this.rows.length} bars, the first is 0`);
    yield* all(tween(this.rows[i], { value, lit: 1 }, seconds), ...this.rows.filter((old, k) => k !== i && old.lit > 0).map((old) => tween(old, { lit: 0 }, 0.4)));
  }

  *mark(i = -1, seconds = 0.4) { yield* all(...this.rows.map((row, k) => tween(row, { lit: k === i ? 1 : 0 }, seconds))); }

  /** i. çubuğun tepesi. */
  at(i) { return this.spot(...this.head(i)); }

  head(i) { const slot = this.width / this.rows.length, { value, p } = this.rows[i]; return [-this.width / 2 + slot * (i + 0.5), this.height / 2 - 34 - Math.max(0, (this.height - 84) * (value / this.top) * p)]; }

  arrive() {}

  shine() {}

  draw(g) {
    const { width: w, height: h, rows } = this, own = g.globalAlpha, slot = w / rows.length, wide = Math.min(76, slot * 0.5), base = h / 2 - 34;
    g.fillStyle = '#4b7288';
    g.fillRect(-w / 2, base, w, 2);
    rows.forEach((row, i) => {
      const [x, top] = this.head(i), tint = tone(row.tint, this.tint), p = unit(row.p * 1.6), long = base - top;
      if (row.p <= 0) return;
      g.globalAlpha = own * p;
      const light = g.createLinearGradient(0, top, 0, base);
      light.addColorStop(0, blend(tint, '#ffffff', 0.25 * row.lit));
      light.addColorStop(1, blend(tint, '#02050b', 0.55));
      if (row.lit > 0) glow(g, x, top, wide * 1.6, tint, 0.45 * row.lit);
      g.fillStyle = light;
      g.beginPath();
      g.roundRect(x - wide / 2, top, wide, Math.max(1, long), [Math.min(8, long), Math.min(8, long), 0, 0]);
      g.fill();
      const text = amount(row.value * row.p, this.unit, this.digits), size = type.fit(text, { width: slot - 8, max: 32, min: 12, rows: 1, weight: 700, family: 'display' }).size;
      word(g, text, x, top - 12, { size, weight: 700, color: '#f2fdff', align: 'center' });
      if (row.icon) g.drawImage(emblem(row.icon, tint), x - 30, top - 70 - size * 0.8, 60, 60);
      const name = type.fit(String(row.label ?? ''), { width: slot - 10, height: 56, max: 23, min: 12, rows: 2, weight: 600, family: 'display', leading: 1.14, balance: true });
      type.draw(name, x, base + 8, { color: '#c5d8e4', align: 'center', ctx: g });
    });
    g.globalAlpha = own;
  }
}
