// Sahnedeki her parçanın temeli: yeri, boyu, belirmesi, parlaması ve grupları.
import { C, ease, spring, unit } from '../video/look.js';
import { curves, stagger, tween } from './flow.js';
import { glow, tone } from './draw.js';
import { mood } from './mood.js';

/** O an kurulan sahne; parçalar `show()` ile kendilerini buna ekler. `brush`: çizilmekte olan parça; `made`: provada her yeni parçayı gören işlev. */
export const now = { stage: null, brush: null, made: null };

/** Boş alanın ortası: 50cr4735 solda duruyorsa sağa kayar. Görünüm seçmeyen filmlerde o hep oradadır. */
const middle = () => (now.stage?.bare ? 640 : mood.chosen ? now.stage?.free.x ?? 640 : 820);

const NUMBERS = ['x', 'y', 'scale', 'angle', 'alpha', 'width', 'height', 'size', 'r', 'z'];

/** Yapay zekânın yazdığı seçeneklerde sayı beklenen yere başka şey geldiyse nedenini söyler. */
export function checked(name, more) {
  if (more === null || typeof more !== 'object') throw new Error(`${name}: options must be an object`);
  const out = {};
  for (const [key, value] of Object.entries(more)) {
    if (value === undefined) continue;
    if (NUMBERS.includes(key) && !Number.isFinite(value)) throw new Error(`${name}: ${key} must be a number, it is ${String(value)}`);
    out[key] = value;
  }
  return out;
}

/** Parçanın üstünde durduğu parça. Dersin kendi alanlarından biri de `on` adını taşıyabilir. */
const ridden = (node) => (node.on instanceof Node ? node.on : null);

/** Yerini kendi bulan parçaların (üç boyutlu cisim, grafik noktası) yalnız ortası bilinir; dönüşleri ve ölçekleri taşınmaz. */
const simple = (node) => node.spot === Node.prototype.spot;

const STILL = { y: 0, turn: 0 };
const phases = new WeakMap();
/** Salınmanın o andaki yeri ve eğimi; herkes kendi zamanında salınır. Dersin kendi çiziminde `sway` adlı alan dersindir. */
function rocking(node) {
  const { sway } = node;
  if (!(sway > 0) || node instanceof Drawing) return STILL;
  if (!phases.has(node)) phases.set(node, (node.x * 0.7 + node.y * 0.3) % 6);
  const t = (now.stage?.time ?? 0) + phases.get(node);
  return { y: Math.sin(t * 1.5) * sway, turn: Math.sin(t * 1.1 + 1) * Math.min(4, sway * 0.22) };
}

/** Çizim alanını parçanın yerine taşır. */
function seat(g, node) {
  const { y, turn } = rocking(node), angle = node.angle + turn;
  const under = node.parent ? null : ridden(node);
  if (under && simple(under)) seat(g, under);
  else if (under) {
    const at = under.spot();
    g.translate(at.x, at.y);
  }
  g.translate(node.x, node.y + y);
  if (angle) g.rotate((angle * Math.PI) / 180);
  if (node.scale !== 1) g.scale(node.scale, node.scale);
}

export class Node {
  #tint = C.accent;

  /**
   * (x, y) parçanın ortasıdır. `hud`: kameradan etkilenmez. `z`: büyük olan üstte çizilir.
   * `on`: üstünde durduğu parça; yeri ondan ölçülür, onunla birlikte gider, sırası (`z`) kendinindir.
   * `sway`: suda ya da havada duran parçanın kendi kendine salınması.
   */
  constructor(more = {}) {
    const rides = more?.on instanceof Node;
    Object.assign(this, { x: rides ? 0 : middle(), y: rides ? 0 : 320, scale: 1, angle: 0, alpha: 1, shown: 0, lit: 0, z: 0, hud: false, width: 0, height: 0, round: false, stage: null, parent: null });
    Object.assign(this, checked(this.constructor.name, more));
    now.made?.(this);
  }

  get tint() { return this.#tint; }

  set tint(color) { this.#tint = tone(color); }

  /** Parçanın içindeki (dx, dy) noktasının dünyadaki yeri. */
  spot(dx = 0, dy = 0) {
    const rock = rocking(this), turn = ((this.angle + rock.turn) * Math.PI) / 180, c = Math.cos(turn) * this.scale, s = Math.sin(turn) * this.scale;
    const x = this.x + dx * c - dy * s, y = this.y + rock.y + dx * s + dy * c, under = ridden(this);
    return this.parent ? this.parent.spot(x, y) : !under ? { x, y } : simple(under) ? under.spot(x, y) : { x: under.spot().x + x, y: under.spot().y + y };
  }

  /** İçinde bulunduğu gruplarla birlikte ölçeği. */
  get grown() { return this.scale * ((this.parent ?? (ridden(this) && simple(this.on) ? this.on : null))?.grown ?? 1); }

  /** Kenarının `goal` noktasına bakan yeri; oklar buradan başlar. */
  edge(goal, gap = 12) {
    const at = this.spot(), dx = goal.x - at.x, dy = goal.y - at.y, long = Math.hypot(dx, dy) || 1, k = this.grown / 2;
    const reach = this.round ? this.width * k : Math.min((this.width * k * long) / (Math.abs(dx) || 1e-6), (this.height * k * long) / (Math.abs(dy) || 1e-6));
    const go = Math.min(reach + gap, long * 0.48);
    return { x: at.x + (dx / long) * go, y: at.y + (dy / long) * go };
  }

  /** Sahnede değilse sahneye girer; 50cr4735 ona bakar. */
  enter(tune = 'dot', power = 0.3) {
    const { stage } = now;
    let top = this;
    while (top.parent) {
      top = top.parent;
      top.shown ||= 1;
    }
    if (!stage) return;
    if (!top.stage) stage.add(top);
    if (!this.hud) stage.host.notice(this);
    if (tune) stage.sound(tune, power, { pitch: 1 + (stage.entries++ % 5) });
  }

  // ---- Akışlar: `yield*` ile beklenir ya da `stage.run()` ile arkada yürür ----

  *show(seconds = 0.6) {
    this.enter();
    yield* tween(this, { shown: 1 }, seconds, curves.linear);
  }

  *hide(seconds = 0.4) {
    if (!this.shown) return;
    yield* tween(this, { alpha: 0 }, seconds);
    Object.assign(this, { shown: 0, alpha: 1 });
  }

  *to(goal, seconds = 0.8, curve = curves.smooth) { yield* tween(this, goal, seconds, curve); }

  /** Bir an parlar. */
  *pulse(seconds = 1.1) {
    now.stage?.host.notice(this);
    this.lit = 1;
    yield* tween(this, { lit: 0 }, seconds, curves.in);
  }

  /** Yanlışta olduğu gibi iki yana sallanır. */
  *shake(seconds = 0.5) {
    const { x } = this, wave = { p: 0 };
    const move = tween(wave, { p: 1 }, seconds, curves.linear);
    while (!move.next().done) {
      this.x = x + Math.sin(wave.p * 26) * 12 * (1 - wave.p);
      yield;
    }
    this.x = x;
  }

  // ---- Çizim ----

  /** Belirme biçimi; kendi belirişi olan parçalar bunu boşaltır. */
  arrive(g, p) {
    const k = 0.84 + 0.16 * spring(p);
    g.globalAlpha *= ease(p);
    g.scale(k, k);
  }

  /** Parladığında arkasına düşen ışık. */
  shine(g) {
    if (this.lit > 0) glow(g, 0, 0, Math.max(this.width, this.height, 60) * 0.85, this.tint, 0.5 * this.lit);
  }

  paint(g, stage) {
    if (!(this.shown > 0) || !(this.alpha > 0)) return;
    const outer = now.brush;
    now.brush = this;
    g.save();
    g.globalAlpha *= unit(this.alpha);
    seat(g, this);
    if (this.shown < 1) this.arrive(g, this.shown);
    this.shine(g);
    this.draw(g, stage);
    g.restore();
    now.brush = outer;
  }

  draw() {}
}

/** Birlikte hareket eden parçalar; yerleri grubun ortasına göredir. */
export class Group extends Node {
  constructor(children = [], more = {}) {
    super(more);
    this.children = [];
    this.add(...[children].flat());
  }

  add(...nodes) {
    for (const node of nodes.flat()) {
      if (!(node instanceof Node)) throw new Error('Group: children must be pieces such as Icon, Box or Label');
      node.parent = this;
      this.children.push(node);
    }
    this.width = Math.max(0, ...this.children.map((node) => 2 * Math.abs(node.x) + node.width * node.scale));
    this.height = Math.max(0, ...this.children.map((node) => 2 * Math.abs(node.y) + node.height * node.scale));
    return nodes[0];
  }

  /** Gizli çocukları sırayla belirir. */
  *show(seconds = 0.6, gap = 0.12) {
    this.enter('');
    this.shown = 1;
    yield* stagger(gap, ...this.children.filter((node) => !node.shown).map((node) => () => node.show(seconds)));
  }

  arrive() {}

  step(dt, stage) { for (const node of this.children) node.step?.(dt, stage); }

  draw(g, stage) { for (const node of this.children) node.paint(g, stage); }
}

/** Dersin kendi çizimi: `ink(g, me, stage)`; başlangıç noktası (x, y) dir. Eklenen sayısal alanlar `tween` ile oynatılır. */
export class Drawing extends Node {
  constructor(ink, more = {}) {
    if (typeof ink !== 'function') throw new Error('Drawing: the first argument must be a function (g, me, stage) => { ... }');
    super(more);
    this.ink = ink;
  }

  draw(g, stage) { this.ink(g, this, stage); }
}

// ---- Yerleşim ----

const list = (nodes, name) => {
  if (!Array.isArray(nodes)) throw new Error(`${name}: the first argument must be an array of pieces`);
  return nodes;
};

/** Parçaları yan yana dizer; (x, y) sıranın ortasıdır. */
export function row(nodes, { x = middle(), y = 320, gap = 28 } = {}) {
  const wide = list(nodes, 'row').map((node) => node.width * node.scale);
  let at = x - (wide.reduce((sum, value) => sum + value, 0) + gap * (nodes.length - 1)) / 2;
  nodes.forEach((node, i) => {
    Object.assign(node, { x: at + wide[i] / 2, y });
    at += wide[i] + gap;
  });
  return nodes;
}

/** Parçaları alt alta dizer; (x, y) sütunun ortasıdır. */
export function column(nodes, { x = middle(), y = 320, gap = 20 } = {}) {
  const high = list(nodes, 'column').map((node) => node.height * node.scale);
  let at = y - (high.reduce((sum, value) => sum + value, 0) + gap * (nodes.length - 1)) / 2;
  nodes.forEach((node, i) => {
    Object.assign(node, { x, y: at + high[i] / 2 });
    at += high[i] + gap;
  });
  return nodes;
}

export function grid(nodes, { x = middle(), y = 320, columns = 3, gap = 28 } = {}) {
  const wide = Math.max(...list(nodes, 'grid').map((node) => node.width * node.scale)) + gap, high = Math.max(...nodes.map((node) => node.height * node.scale)) + gap;
  const rows = Math.ceil(nodes.length / columns);
  nodes.forEach((node, i) => {
    const line = Math.floor(i / columns), count = line === rows - 1 ? nodes.length - line * columns : columns;
    Object.assign(node, { x: x + (i % columns - (count - 1) / 2) * wide, y: y + (line - (rows - 1) / 2) * high });
  });
  return nodes;
}

/** Parçaları çember üstüne dizer; ilki `from` açısındadır (derece, -90 yukarısı). */
export function ring(nodes, { x = middle(), y = 320, r = 190, from = -90 } = {}) {
  list(nodes, 'ring').forEach((node, i) => {
    const turn = ((from + (360 * i) / nodes.length) * Math.PI) / 180;
    Object.assign(node, { x: x + r * Math.cos(turn), y: y + r * Math.sin(turn) });
  });
  return nodes;
}
