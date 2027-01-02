// Temel parçalar: yazı, simge, küre, kutu, ok, yol, akış, tanecik, dalga ve gösterge.
import { randomFrom } from '../random.js';
import { C, W, ease, lerp, unit } from '../video/look.js';
import { coat } from './brush.js';
import { curves, tween } from './flow.js';
import { amount, blend, emblem, fade, glow, lay, panel, rich, sphere, tagged, tone, type, upper, word } from './draw.js';
import { mood } from './mood.js';
import { Node, now } from './node.js';

const point = (target) => (typeof target?.spot === 'function' ? target.spot() : target);
const isPoint = (target) => Number.isFinite(point(target)?.x) && Number.isFinite(point(target)?.y);

/** Filmin başlığı: altta ortada, ışıklı çizgiyle açılır. */
export class Title extends Node {
  constructor(text, { over = '', ...more } = {}) {
    super({ x: W / 2, y: 540, hud: true, ...more });
    Object.assign(this, { text: rich(text).text, over, width: 620, height: 110 });
  }

  *show(seconds = 1.1) {
    this.enter('bloom', 0.6);
    yield* tween(this, { shown: 1 }, seconds, curves.linear);
  }

  arrive() {}

  draw(g) {
    const p = ease(this.shown), block = type.fit(this.text, { width: 620, height: 96, max: 46, min: 24, rows: 2, weight: 700, family: 'display', leading: 1.1, balance: true }), own = g.globalAlpha;
    const top = 62 - block.height;
    g.fillStyle = C.accent;
    g.fillRect(-250 * p, top - 12, 500 * p, 2);
    g.globalAlpha = own * ease((this.shown - 0.2) / 0.6);
    if (this.over) word(g, upper(this.over), 0, top - 26, { size: 17, color: C.muted, align: 'center', spacing: 3 });
    type.draw(block, 0, top + 12 * (1 - p), { color: C.ink, align: 'center', ctx: g });
    g.globalAlpha = own;
  }
}

/** Yazı. `width` verilirse satırlara bölünür; `**böyle**` yazılan yerler `tint` rengindedir. `align: 'left'` ise x sol kenardır. */
export class Label extends Node {
  constructor(text, { size = 34, weight = 600, width = 0, align = 'center', family = 'display', color = 'white', rows = 8, ...more } = {}) {
    super(more);
    Object.assign(this, { size, weight, room: width, align, family, rows, color: tone(color), swap: 1 });
    this.set(text);
  }

  /** Metni hemen değiştirir. */
  set(text) {
    this.content = rich(text);
    this.block = type.fit(this.content.text, { width: this.room || 1180, max: this.size, min: Math.min(15, this.size), rows: this.rows, weight: this.weight, family: this.family, leading: 1.24, balance: Boolean(this.room), breaks: true });
    this.width = this.block.width;
    this.height = this.block.height;
  }

  /** Eski yazı yukarı söner, yenisi alttan gelir. */
  *write(text, seconds = 0.5) {
    this.old = { content: this.content, block: this.block };
    this.set(text);
    this.swap = 0;
    yield* tween(this, { swap: 1 }, seconds, curves.linear);
  }

  spot(dx = 0, dy = 0) { return super.spot(dx + (this.align === 'left' ? this.width / 2 : 0), dy); }

  enter() { super.enter(''); }

  arrive() {}

  draw(g) {
    const own = g.globalAlpha, left = this.align === 'left', look = { color: this.color, accent: this.tint, align: left ? 'left' : 'center' };
    for (const [{ content, block }, part, way] of this.swap < 1 ? [[this.old, 1 - 2 * this.swap, -1], [this, 2 * this.swap - 1, 1]] : [[this, 1, 0]]) {
      if (part <= 0) continue;
      g.globalAlpha = own * part;
      lay(g, content, block, 0, -block.height / 2 + way * (1 - part) * 16, { ...look, reveal: ease(this.shown) });
    }
    g.globalAlpha = own;
  }
}

/** Değişen sayı: `value` alanı `tween` ile oynatılır. */
export class Counter extends Node {
  constructor({ value = 0, unit: measure = '', digits = 0, size = 60, label = '', color = 'white', ...more } = {}) {
    super(more);
    Object.assign(this, { value, unit: measure, digits, size, label, color: tone(color) });
    this.measure();
  }

  measure() {
    this.width = type.fit(amount(this.value, this.unit, this.digits), { width: 1180, max: this.size, rows: 1, weight: 700, family: 'display' }).width;
    this.height = this.size + (this.label ? 34 : 0);
  }

  step() { this.measure(); }

  draw(g) {
    word(g, amount(this.value, this.unit, this.digits), 0, this.size * 0.35, { size: this.size, weight: 700, color: blend(this.color, this.tint, this.lit), align: 'center' });
    if (this.label) word(g, this.label, 0, this.size * 0.35 + 34, { size: 22, color: C.muted, align: 'center' });
  }
}

/** Emojiden hologram simge. `natural: true` kendi renkleriyle çizer. `label` altına yazılır. */
export class Icon extends Node {
  constructor(sign, { size = 100, label = '', natural = false, ...more } = {}) {
    super(more);
    Object.assign(this, { sign: String(sign), size, label, natural, round: true, phase: (this.x * 7 + this.y * 3) % 6 });
    this.width = size * 1.12;
    this.height = size + (label ? 66 : 0);
  }

  step(dt) { this.phase += dt * 1.7; }

  shine() {}

  draw(g) {
    const { size, tint, lit, label } = this, k = size / 270, bob = Math.sin(this.phase) * size * 0.018;
    glow(g, 0, bob, size * 0.95, tint, 0.2 + 0.5 * lit);
    g.drawImage(emblem(this.sign, tint, this.natural), -160 * k, -160 * k + bob, 320 * k, 320 * k);
    if (label) tagged(g, label, 0, size / 2 + 30, { size: 24 });
  }
}

/** Gölgeli küre: atom, tanecik, gezegen, düğüm. `text` içine, `label` altına yazılır. */
export class Ball extends Node {
  constructor(text = '', { r = 40, sign = '', label = '', ...more } = {}) {
    super(more);
    Object.assign(this, { text: String(text), r, sign, label, round: true });
  }

  get r() { return this.width / 2; }

  set r(value) { this.width = this.height = value * 2; }

  draw(g) {
    const { r, text, tint } = this;
    glow(g, 0, 0, r * 2, tint, 0.22 + 0.5 * this.lit);
    sphere(g, 0, 0, r, tint, this.sign);
    if (text) {
      const { size } = type.fit(text, { width: r * 1.6, max: r * 0.95, min: 9, rows: 1, weight: 700, family: 'display' });
      word(g, text, 0, size * 0.35, { size, weight: 700, color: C.on, align: 'center' });
    }
    if (this.label) tagged(g, this.label, 0, r + 28);
  }
}

/** Yazılı hologram levhası: solunda simge, altında açıklama olabilir. Yüksekliği verilmezse metne uyar. */
export class Box extends Node {
  constructor(text, { width = 280, height = 0, icon = '', note = '', size = 28, ...more } = {}) {
    super(more);
    Object.assign(this, { width, room: height, icon, note: rich(note), size, ink: 1 });
    this.set(text);
  }

  /** Levha yerinde dururken yazısı değişir. */
  *write(text, seconds = 0.5) {
    yield* tween(this, { ink: 0 }, seconds * 0.4, curves.linear);
    this.set(text);
    yield* tween(this, { ink: 1 }, seconds * 0.6, curves.linear);
  }

  set(text) {
    this.text = rich(text);
    const wide = this.width - 40 - (this.icon ? 66 : 0), limit = this.room ? this.room - 24 : Infinity;
    const fit = (source, max, rows, weight, height) => type.fit(source.text, { width: wide, height, max, min: 13, rows, weight, family: weight > 500 ? 'display' : 'sans', leading: 1.22, balance: true, breaks: true });
    this.head = fit(this.text, this.size, 4, 700, this.note.text ? limit * 0.55 : limit);
    this.foot = this.note.text ? fit(this.note, this.size * 0.74, 5, 400, limit - this.head.height - 6) : null;
    this.high = this.head.height + (this.foot ? this.foot.height + 6 : 0);
    this.height = this.room || Math.max(this.high + 32, this.icon ? 84 : 0);
  }

  arrive() {}

  draw(g) {
    const { width: w, height: h, tint, shown, lit, icon } = this, own = g.globalAlpha;
    panel(g, -w / 2, -h / 2, w, h, { tint, open: ease(shown * 1.5), lit });
    g.globalAlpha = own * ease((shown - 0.5) * 2) * this.ink;
    const left = -w / 2 + 20 + (icon ? 66 : 0), x = left + (w / 2 - 20 - left) / 2, top = -this.high / 2;
    if (icon) {
      const k = 54 / 270;
      g.drawImage(emblem(icon, tint), -w / 2 + 46 - 160 * k, -160 * k, 320 * k, 320 * k);
    }
    lay(g, this.text, this.head, icon ? left : x, top, { accent: tint, align: icon ? 'left' : 'center' });
    if (this.foot) lay(g, this.note, this.foot, icon ? left : x, top + this.head.height + 6, { color: C.muted, accent: tint, align: icon ? 'left' : 'center' });
    g.globalAlpha = own;
  }
}

/** Konuşma balonu. `side`: kuyruğunun yönü ('left', 'right', 'bottom'); `who`: konuşanın adı. */
export class Bubble extends Node {
  constructor(text, { width = 340, size = 28, side = 'left', who = '', ...more } = {}) {
    super(more);
    Object.assign(this, { size, side, who, room: width });
    this.set(text);
  }

  set(text) {
    this.text = rich(text);
    this.block = type.fit(this.text.text, { width: this.room - 48, max: this.size, min: 15, rows: 6, weight: 600, leading: 1.3, balance: true, breaks: true });
    this.width = Math.min(this.room, this.block.width + 48);
    this.height = this.block.height + 34 + (this.who ? 24 : 0);
  }

  /** Balon kapanır, yeni sözle yeniden açılır. */
  *write(text, seconds = 0.5) {
    yield* this.hide(seconds * 0.35);
    this.set(text);
    yield* this.show(seconds * 0.65);
  }

  draw(g) {
    const { width: w, height: h, tint, side, who, lit } = this, body = new Path2D(), x = w / 2, y = h / 2;
    body.roundRect(-x, -y, w, h, 20);
    if (side === 'bottom') { body.moveTo(-18, y - 1); body.lineTo(0, y + 22); body.lineTo(18, y - 1); } else {
      const way = side === 'right' ? 1 : -1;
      body.moveTo(way * (x - 1), -14); body.lineTo(way * (x + 24), 10); body.lineTo(way * (x - 1), 20);
    }
    g.fillStyle = blend(C.plate, tint, 0.16 + 0.2 * lit);
    g.fill(body);
    g.strokeStyle = fade(tint, 0.75);
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(-x, -y, w, h, 20);
    g.stroke();
    if (who) word(g, who, -x + 24, -y + 28, { size: 18, color: tint });
    lay(g, this.text, this.block, 0, -y + 17 + (who ? 24 : 0), { accent: tint });
  }
}

/** Ok ucu. */
function head(g, x, y, turn, size) {
  g.beginPath();
  for (const side of [-0.48, 0.48]) {
    g.moveTo(x - size * Math.cos(turn + side), y - size * Math.sin(turn + side));
    g.lineTo(x, y);
  }
  g.stroke();
}

/** İki parça ya da { x, y } noktası arasındaki ok; parçalar yürürse ok da izler. `bend` -1..1 büküm, `stream` 0..1 üstünden akan ışık. */
export class Arrow extends Node {
  constructor(from, to, { thick = 4, bend = 0, label = '', dashed = false, both = false, gap = 12, tip = true, ...more } = {}) {
    if (!isPoint(from) || !isPoint(to)) throw new Error('Arrow(from, to): both ends must be a piece or { x, y }');
    super(more);
    Object.assign(this, { from, to, thick, bend, label, dashed, both, gap, tip, stream: 0, pace: 150, run: 0, pulses: [] });
  }

  /** Okun üstündeki nokta; `p` 0 başı, 1 ucu. */
  at(p) {
    const { from, to } = this, a = typeof from.edge === 'function' ? from.edge(point(to), this.gap) : from, b = typeof to.edge === 'function' ? to.edge(point(from), this.gap) : to;
    const cx = (a.x + b.x) / 2 - (b.y - a.y) * this.bend * 0.6, cy = (a.y + b.y) / 2 + (b.x - a.x) * this.bend * 0.6, q = 1 - p;
    return { x: q * q * a.x + 2 * p * q * cx + p * p * b.x, y: q * q * a.y + 2 * p * q * cy + p * p * b.y };
  }

  spot() { return this.at(0.5); }

  get long() { const a = this.at(0), b = this.at(1); return Math.hypot(b.x - a.x, b.y - a.y); }

  /** Okun üstünden ışık atımları geçirir. */
  *send(count = 1, seconds = 0.9, tint = this.tint) {
    this.enter('');
    this.shown ||= 1;
    const flows = Array.from({ length: count }, (_, i) => ({ p: -i * 0.28, tint: tone(tint) }));
    this.pulses.push(...flows);
    now.stage?.sound('tick', 0.5);
    for (const pulse of flows.toReversed()) pulse.flow = tween(pulse, { p: 1 }, seconds * (1 - pulse.p), curves.linear);
    let live = flows;
    while (live.length) {
      live = live.filter((pulse) => !pulse.flow.next().done);
      yield;
    }
    this.pulses = this.pulses.filter((pulse) => !flows.includes(pulse));
  }

  step(dt) { this.run += dt * this.pace; }

  paint(g) {
    if (!(this.shown > 0) || !(this.alpha > 0)) return;
    const { tint, thick, lit } = this, p = ease(this.shown), long = Math.max(1, this.long), own = g.globalAlpha * unit(this.alpha);
    g.save();
    g.globalAlpha = own;
    g.strokeStyle = blend(tint, C.bright, lit * 0.7);
    g.lineWidth = thick * (1 + 0.5 * lit);
    g.lineCap = g.lineJoin = 'round';
    if (this.dashed) g.setLineDash([thick * 2.2, thick * 2.6]);
    g.beginPath();
    for (let i = 0; i <= 32; i++) { const q = this.at((i / 32) * p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); }
    g.stroke();
    g.setLineDash([]);
    const size = Math.min(10 + thick * 2.2, long * 0.4);
    for (const [end, back, wanted] of [[p, Math.max(0, p - 0.06), this.tip], [0, 0.06, this.both]]) {
      if (!wanted) continue;
      const a = this.at(end), b = this.at(back);
      head(g, a.x, a.y, Math.atan2(a.y - b.y, a.x - b.x), size);
    }
    if (this.stream > 0) for (let s = this.run % 34; s < long * p; s += 34) { const q = this.at(s / long); glow(g, q.x, q.y, thick * 3.4, tint, unit(this.stream)); }
    for (const pulse of this.pulses) {
      if (pulse.p < 0 || pulse.p > 1) continue;
      const q = this.at(pulse.p);
      glow(g, q.x, q.y, 30, pulse.tint, 1);
      glow(g, q.x, q.y, 11, C.bright, 1);
    }
    if (this.label) {
      const a = this.at(0.47), b = this.at(0.53), turn = Math.atan2(b.y - a.y, b.x - a.x), q = this.at(0.5), side = this.bend > 0 ? 1 : -1;
      const wide = type.fit(this.label, { width: 400, max: 22, rows: 1, weight: 700, family: 'display' }).width / 2, far = 22 + Math.abs(Math.sin(turn)) * wide;
      g.globalAlpha = own * ease((this.shown - 0.5) * 2);
      tagged(g, this.label, q.x - Math.sin(turn) * far * side, q.y + Math.cos(turn) * far * side + 8, { color: blend(tint, C.bright, 0.35) });
    }
    g.restore();
  }
}

/** Noktaları sık aralıklarla yeniden dizer; `smooth` ise aralarından yumuşak eğri geçer. */
function trail(points, { smooth, closed }) {
  const list = points.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : point(p)));
  if (list.length < 2 || list.some((p) => !isPoint(p))) throw new Error('Path: points must be at least two [x, y] pairs');
  if (closed) list.push(list[0]);
  const out = [], get = (i) => (closed ? list[(i + list.length - 1) % (list.length - 1)] : list[Math.max(0, Math.min(list.length - 1, i))]);
  for (let i = 0; i < list.length - 1; i++) {
    const [a, b, c, d] = [get(i - 1), list[i], list[i + 1], get(i + 2)], count = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.y - b.y) / 7));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      if (!smooth) { out.push({ x: lerp(b.x, c.x, t), y: lerp(b.y, c.y, t) }); continue; }
      const bend = (p, q, r, s) => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3);
      out.push({ x: bend(a.x, b.x, c.x, d.x), y: bend(a.y, b.y, c.y, d.y) });
    }
  }
  out.push({ ...list.at(-1) });
  return out;
}

/** Kendini çizen yol ya da şekil. Noktalar (x, y) ye göredir; x ve y verilmezse doğrudan sahnedeki yerlerdir. */
export class Path extends Node {
  constructor(points, { thick = 4, smooth = false, closed = false, fill = '', dashed = false, tip = false, ...more } = {}) {
    if (!Array.isArray(points)) throw new Error('Path: the first argument must be an array of [x, y] points');
    super({ x: 0, y: 0, ...more });
    Object.assign(this, { thick, smooth, closed, fill, dashed, tip });
    this.set(points);
  }

  set(points) {
    this.points = trail(points, this);
    this.steps = this.points.reduce((sum, p, i) => [...sum, i ? sum[i - 1] + Math.hypot(p.x - this.points[i - 1].x, p.y - this.points[i - 1].y) : 0], []);
    this.long = this.steps.at(-1);
    const xs = this.points.map((p) => p.x), ys = this.points.map((p) => p.y);
    this.middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    this.width = Math.max(...xs) - Math.min(...xs);
    this.height = Math.max(...ys) - Math.min(...ys);
  }

  spot(dx = this.middle.x, dy = this.middle.y) { return super.spot(dx, dy); }

  local(p) {
    const goal = unit(p) * this.long, i = Math.max(1, this.steps.findIndex((s) => s >= goal)), a = this.points[i - 1], b = this.points[i] ?? a, part = (goal - this.steps[i - 1]) / (this.steps[i] - this.steps[i - 1] || 1);
    return { x: lerp(a.x, b.x, part), y: lerp(a.y, b.y, part), turn: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  /** Yolun üstündeki noktanın dünyadaki yeri; `p` 0..1. */
  at(p) { const q = this.local(p); return { ...this.spot(q.x, q.y), turn: q.turn }; }

  /** Parçayı yol boyunca götürür. `turn: true` ise parça yola göre döner. */
  *ride(node, seconds = 2, { from = 0, to = 1, turn = false, curve = curves.smooth } = {}) {
    if (!(node instanceof Node)) throw new Error('path.ride(piece, seconds): the first argument must be a piece');
    const move = { p: from }, flow = tween(move, { p: to }, seconds, curve);
    this.rail = true;
    while (!flow.next().done) {
      const q = this.at(move.p);
      Object.assign(node, { x: q.x, y: q.y }, turn ? { angle: (q.turn * 180) / Math.PI } : {});
      yield;
    }
  }

  /** Başka bir şekle dönüşür. */
  *morph(points, seconds = 1) {
    const before = this.points, goal = trail(points, this), count = Math.max(before.length, goal.length), pick = (list, i) => list[Math.round((i / (count - 1)) * (list.length - 1))], move = { p: 0 }, flow = tween(move, { p: 1 }, seconds);
    while (!flow.next().done) {
      this.points = Array.from({ length: count }, (_, i) => ({ x: lerp(pick(before, i).x, pick(goal, i).x, move.p), y: lerp(pick(before, i).y, pick(goal, i).y, move.p) }));
      this.loose = true;
      yield;
    }
    this.loose = false;
    this.set(points);
  }

  arrive() {}

  shine() {}

  draw(g) {
    const p = ease(this.shown), { points, thick, tint, lit } = this, own = g.globalAlpha, goal = p * this.long;
    const count = p >= 1 || this.loose ? points.length : Math.max(2, this.steps.findIndex((s) => s > goal)), line = new Path2D();
    points.slice(0, count).forEach((q, i) => { if (i) line.lineTo(q.x, q.y); else line.moveTo(q.x, q.y); });
    if (this.closed && p >= 1) line.closePath();
    if (this.fill) {
      // Görünümünü seçen filmde adı verilen renk boyadır: arkası görünmez.
      g.globalAlpha = own * (mood.chosen && this.fill !== true ? 1 : 0.28 + 0.3 * lit) * ease((this.shown - 0.4) / 0.6);
      if (mood.chosen && this.fill !== true) {
        const { middle: { x, y }, width: w, height: h } = this;
        g.fillStyle = coat(g, this.fill, [x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
      } else g.fillStyle = tone(this.fill === true ? tint : this.fill);
      g.fill(line);
    }
    g.lineCap = g.lineJoin = 'round';
    if (lit > 0) {
      g.globalAlpha = own * 0.35 * lit;
      g.strokeStyle = tint;
      g.lineWidth = thick * 3.6;
      g.stroke(line);
    }
    g.globalAlpha = own;
    g.strokeStyle = blend(tint, C.bright, lit * 0.6);
    g.lineWidth = thick;
    if (this.dashed) g.setLineDash([thick * 2.2, thick * 2.6]);
    g.stroke(line);
    g.setLineDash([]);
    if (this.tip) { const q = this.local(p); head(g, q.x, q.y, q.turn, 10 + thick * 2.2); }
  }
}

/** Yol, ok ya da nokta dizisi boyunca akan tanecikler. `speed` saniyede birim; `count` tanecik sayısı. */
export class Stream extends Node {
  constructor(path, { count = 12, speed = 120, r = 7, sign = '', natural = '', ...more } = {}) {
    super({ x: 0, y: 0, ...more });
    this.way = Array.isArray(path) ? new Path(path, { smooth: true }) : path;
    if (typeof this.way?.at !== 'function') throw new Error('Stream(path): path must be a Path, an Arrow or an array of [x, y] points');
    Object.assign(this, { count, speed, r, sign, icon: natural, run: 0 });
    this.way.rail = true;
  }

  spot() { return this.way.at(0.5); }

  enter() { super.enter('draw', 0.4); }

  step(dt) { this.run += this.speed * dt; }

  paint(g) {
    if (!(this.shown > 0) || !(this.alpha > 0)) return;
    const { way, r, tint, run } = this, long = Math.max(1, way.long), count = Math.max(1, Math.round(this.count)), edge = Math.min(0.06, r / long);
    g.save();
    const own = g.globalAlpha * unit(this.alpha) * ease(this.shown);
    for (let i = 0; i < count; i++) {
      const p = (((i / count + run / long) % 1) + 1) % 1, q = way.at(p), side = Math.sin(run * 0.05 + i * 2.4) * r * 0.35;
      g.globalAlpha = own * unit(Math.min(p, 1 - p) / edge);
      if (this.icon) g.drawImage(emblem(this.icon, tint), q.x - r * 1.6, q.y - r * 1.6 + side, r * 3.2, r * 3.2);
      else sphere(g, q.x, q.y + side, r, tint, this.sign);
    }
    g.restore();
  }
}

/** Kutu içinde uçuşan tanecikler: gaz, kalabalık, çözelti. `speed` hızları, `spread` 0..1 ortadan ne kadar yayıldıkları; `wall` kutuyu da çizer. */
export class Particles extends Node {
  constructor({ width = 320, height = 220, count = 30, speed = 90, spread = 1, r = 8, wall = false, sign = '', other = '', share = 0, ...more } = {}) {
    super({ width, height, ...more });
    const random = randomFrom(Math.round(width * 7 + count));
    Object.assign(this, { count, speed, spread, r, wall, sign, other, share });
    this.dots = Array.from({ length: 200 }, () => ({ x: random() * 2 - 1, y: random() * 2 - 1, turn: random() * 6.28, pace: 0.6 + random() * 0.8 }));
  }

  step(dt) {
    for (const dot of this.dots) {
      dot.x += (Math.cos(dot.turn) * dot.pace * this.speed * dt) / (this.width / 2);
      dot.y += (Math.sin(dot.turn) * dot.pace * this.speed * dt) / (this.height / 2);
      if (Math.abs(dot.x) > 1) { dot.x = Math.sign(dot.x) * (2 - Math.abs(dot.x)); dot.turn = Math.PI - dot.turn; }
      if (Math.abs(dot.y) > 1) { dot.y = Math.sign(dot.y) * (2 - Math.abs(dot.y)); dot.turn = -dot.turn; }
    }
  }

  draw(g) {
    const { width: w, height: h, r, tint } = this;
    if (this.wall) {
      g.fillStyle = fade(C.graph, 0.55);
      g.strokeStyle = fade(tint, 0.6);
      g.lineWidth = 2.5;
      g.beginPath();
      g.roundRect(-w / 2, -h / 2, w, h, 14);
      g.fill();
      g.stroke();
    }
    this.dots.slice(0, Math.round(this.count)).forEach((dot, i) => {
      sphere(g, dot.x * (w / 2 - r - 3) * this.spread, dot.y * (h / 2 - r - 3) * this.spread, r, this.other && (i * 0.618) % 1 < this.share ? this.other : tint, this.sign);
    });
  }
}

/** Yürüyen dalga: ses, ışık, deniz. `length` dalga boyu, `tall` genlik, `speed` saniyede birim. */
export class Wave extends Node {
  constructor({ width = 520, length = 130, tall = 50, speed = 120, thick = 4, ...more } = {}) {
    super({ width, ...more });
    Object.assign(this, { length, tall, speed, thick, run: 0 });
  }

  step(dt) {
    this.run += this.speed * dt;
    this.height = Math.abs(this.tall) * 2;
  }

  arrive() {}

  draw(g) {
    const { width: w, length, tall, run, thick, tint } = this, end = w * ease(this.shown), line = new Path2D();
    for (let x = 0; x <= end; x += 4) {
      const y = -Math.sin(((x - run) / length) * 2 * Math.PI) * tall * unit(Math.min(x, w - x) / 24);
      if (x) line.lineTo(x - w / 2, y); else line.moveTo(-w / 2, y);
    }
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = fade(tint, 0.2);
    g.lineWidth = thick * 3;
    g.stroke(line);
    g.strokeStyle = tint;
    g.lineWidth = thick;
    g.stroke(line);
  }
}

/** Gösterge: 'dial' ibreli kadran, 'bar' yatay çubuk, 'tank' dolan kap. `value` alanı `tween` ile oynatılır. */
export class Meter extends Node {
  constructor({ kind = 'dial', value = 0, min = 0, max = 100, unit: measure = '', digits = 0, label = '', width, height, ...more } = {}) {
    const size = { dial: [230, 150], bar: [320, 30], tank: [120, 220] }[kind];
    if (!size) throw new Error(`Meter: kind "${kind}" is not one of dial, bar, tank`);
    super({ width: width ?? size[0], height: height ?? size[1], ...more });
    Object.assign(this, { kind, value, min, max, unit: measure, digits, label, needle: value, turning: 0, time: 0 });
  }

  step(dt) {
    this.time += dt;
    // İbre değere yaylanarak gider.
    this.turning += ((this.value - this.needle) * 130 - this.turning * 17) * dt;
    this.needle += this.turning * dt;
  }

  draw(g) {
    const { kind, width: w, height: h, tint, needle, min, max, time } = this, part = unit((needle - min) / (max - min || 1)), text = amount(this.value, this.unit, this.digits);
    g.lineCap = 'round';
    if (kind === 'dial') {
      const r = w / 2 - 10, y = h / 2 - 22, from = Math.PI * 1.02, span = Math.PI * 0.96;
      g.lineWidth = 15;
      g.strokeStyle = C.track;
      g.beginPath();
      g.arc(0, y, r, from, from + span);
      g.stroke();
      if (part > 0.004) {
        g.strokeStyle = tint;
        g.beginPath();
        g.arc(0, y, r, from, from + span * part);
        g.stroke();
      }
      const turn = from + span * part, x2 = Math.cos(turn) * (r - 20), y2 = y + Math.sin(turn) * (r - 20);
      g.strokeStyle = C.ink;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(x2, y2);
      g.stroke();
      glow(g, x2, y2, 26, tint, 0.9);
      g.fillStyle = C.ink;
      g.beginPath();
      g.arc(0, y, 8, 0, 7);
      g.fill();
      word(g, text, 0, y + 42, { size: 30, weight: 700, color: C.ink, align: 'center' });
      if (this.label) word(g, this.label, 0, y + 70, { size: 20, color: C.muted, align: 'center' });
      return;
    }
    const tank = kind === 'tank', r = tank ? 14 : h / 2;
    g.fillStyle = C.well;
    g.strokeStyle = fade(tint, 0.6);
    g.lineWidth = 2.5;
    g.beginPath();
    g.roundRect(-w / 2, -h / 2, w, h, r);
    g.fill();
    g.save();
    g.clip();
    const light = tank ? g.createLinearGradient(0, h / 2, 0, -h / 2) : g.createLinearGradient(-w / 2, 0, w / 2, 0);
    light.addColorStop(0, blend(tint, C.shade, 0.45));
    light.addColorStop(1, tint);
    g.fillStyle = light;
    g.beginPath();
    if (tank) {
      const level = h / 2 - h * part;
      g.moveTo(-w / 2, h / 2);
      for (let x = -w / 2; x <= w / 2; x += 6) g.lineTo(x, level + Math.sin(x * 0.06 + time * 3) * 3 * unit(part * 8) * unit((1 - part) * 8));
      g.lineTo(w / 2, h / 2);
    } else g.rect(-w / 2, -h / 2, w * part, h);
    g.fill();
    g.restore();
    g.stroke();
    if (tank) {
      tagged(g, text, 0, 9, { size: 26 });
      if (this.label) tagged(g, this.label, 0, h / 2 + 32);
    } else {
      word(g, text, w / 2, -h / 2 - 12, { size: 26, weight: 700, color: C.ink, align: 'right' });
      if (this.label) word(g, this.label, -w / 2, -h / 2 - 12, { size: 22, color: C.muted });
    }
  }
}

