// Parça listesiyle çizilen cisimler: gemi, kalp, makine, ev. Yapay zekâ bir cismi SVG yollarıyla ve malzemelerle kısaca tarif eder.
import { unit } from '../video/look.js';
import { bridge, form, mixed, shape, tones } from './brush.js';
import { amount, glow, tagged } from './draw.js';
import { curves, tween } from './flow.js';
import { Node } from './node.js';

/** Parçanın ve içindekilerin kapladığı yer, (x, y) den ölçülür. */
function reach(part) {
  const { x = 0, y = 0, scale = 1, times } = part;
  let box;
  if (part.parts) box = part.parts.map(reach).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  else if (part.text !== undefined) box = [-10, -20, 10, 4];
  else box = form(part).box;
  const [count, dx = 0, dy = 0] = Array.isArray(times) ? times : [1], far = [dx * (count - 1), dy * (count - 1)];
  return [x + box[0] * scale + Math.min(0, far[0]), y + box[1] * scale + Math.min(0, far[1]), x + box[2] * scale + Math.max(0, far[0]), y + box[3] * scale + Math.max(0, far[1])];
}

export class Figure extends Node {
  /** `parts`: arkadan öne şekiller. Adı olanlar `figure.part.<ad>` ile oynatılır. */
  constructor(parts, { label = '', ...more } = {}) {
    if (!Array.isArray(parts) || !parts.length) throw new Error("Figure: the first argument must be an array of shapes such as { d: 'M0 0H40V40Z', fill: 'steel' }");
    super(more);
    this.label = label;
    this.part = {};
    const own = (list) => list.map((one) => {
      if (!one || typeof one !== 'object') throw new Error('Figure: every shape must be an object such as { circle: [0, 0, 20], fill: "gold" }');
      const part = { x: 0, y: 0, angle: 0, scale: 1, alpha: 1, ...one };
      if (one.parts) part.parts = own(one.parts);
      if (one.name) this.part[one.name] = part;
      return part;
    });
    this.parts = own(parts);
    const [x1, y1, x2, y2] = reach({ parts: this.parts });
    this.frame = [x1, y1, x2, y2];
    this.width = more.width ?? 2 * Math.max(-x1, x2);
    this.height = more.height ?? 2 * Math.max(-y1, y2);
  }

  /** Adı verilen parça başka biçime ya da başka boyaya geçer: morph('hull', { d, fill }, 1.5). */
  *morph(name, goal, seconds = 1, curve = curves.smooth) {
    const part = this.part[name], { d, fill } = typeof goal === 'string' ? { d: goal } : goal ?? {};
    if (!part) throw new Error(`figure.morph: there is no shape named "${name}"; the names are ${Object.keys(this.part).join(', ') || 'none'}`);
    if (d && !part.d) throw new Error(`figure.morph: the shape "${name}" has no SVG path d`);
    const way = d ? bridge(part.d, d) : null, from = fill ? tones(part.fill) : null, to = fill ? tones(fill) : null;
    if (fill && (!from || !to)) throw new Error('figure.morph: a see-through colour cannot be mixed');
    const move = { p: 0 }, flow = tween(move, { p: 1 }, seconds, curve);
    while (!flow.next().done) {
      if (way) part.d = way(move.p);
      if (from) part.stops = mixed(from, to, unit(move.p));
      yield;
    }
    if (way) part.d = d;
    if (from) Object.assign(part, { fill, stops: undefined });
  }

  shine(g) { if (this.lit > 0) glow(g, 0, 0, Math.max(this.width, this.height) * 0.75, this.tint, 0.55 * this.lit); }

  draw(g) {
    for (const part of this.parts) shape(g, part);
    if (this.label) tagged(g, this.label, 0, this.frame[3] + 34, { size: 24 });
  }
}

/** Kuvvet, hız, akım: bir parçanın ortasından çıkan, boyu değeri kadar olan ok. */
const WAYS = { up: -90, down: 90, left: 180, right: 0 };
export class Force extends Node {
  constructor(target, { way = 'up', value = 100, length = 1, unit: measure = '', label = '', digits = 0, thick = 9, side = 1, ...more } = {}) {
    if (!(target instanceof Node) && !Number.isFinite(target?.x)) throw new Error('Force(piece, { way, value, length }): the first argument must be a piece or { x, y }');
    if (!Number.isFinite(WAYS[way] ?? way)) throw new Error("Force: way is 'up', 'down', 'left', 'right' or degrees (0 to the right, 90 down)");
    super({ x: 0, y: 0, z: 5, ...more });
    Object.assign(this, { target, way, value, length, measure, label, digits, thick, side });
  }

  get base() { const { target } = this, at = target instanceof Node ? target.spot() : target; return { x: at.x + this.x, y: at.y + this.y }; }

  spot() { const { x, y } = this.base, turn = ((WAYS[this.way] ?? this.way) * Math.PI) / 180, long = this.value * this.length; return { x: x + Math.cos(turn) * long, y: y + Math.sin(turn) * long }; }

  paint(g) {
    const { value, tint, lit } = this, p = unit(this.shown), long = value * this.length * curves.out(p) * (1 + 0.14 * lit);
    if (!(p > 0) || !(this.alpha > 0) || long < 1) return;
    const { x, y } = this.base, turn = ((WAYS[this.way] ?? this.way) * Math.PI) / 180, c = Math.cos(turn), s = Math.sin(turn), k = this.scale * (1 + 0.25 * lit), tip = Math.min(22 * k, long * 0.6), wide = tip * 0.72;
    g.save();
    g.globalAlpha *= unit(this.alpha) * Math.min(1, p * 2);
    g.translate(x, y);
    shape(g, { d: `M0 0L${c * (long - tip * 0.8)} ${s * (long - tip * 0.8)}`, line: tint, thick: this.thick * k });
    shape(g, { points: [[c * long, s * long], [c * (long - tip) - s * wide, s * (long - tip) + c * wide], [c * (long - tip) + s * wide, s * (long - tip) - c * wide]], fill: tint + 'ff', line: tint, thick: 4 });
    shape(g, { circle: [0, 0, 6 * k], fill: '#ffffffff' });
    const text = this.measure ? `${this.label ? `${this.label} ` : ''}${amount(value, this.measure, this.digits)}` : this.label;
    if (text && long > tip) {
      const flat = Math.abs(c) > 0.7, at = long - Math.min(18, long / 2);
      tagged(g, text, flat ? c * long * 0.6 : c * at + 24 * this.side, flat ? s * at - 22 * this.side : s * at + 8, { size: 23 * this.scale, color: tint, align: flat ? 'center' : this.side > 0 ? 'left' : 'right' });
    }
    g.restore();
  }
}
