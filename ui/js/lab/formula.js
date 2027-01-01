// Formül: simgeler yerlerine uçar, dizilim değişince kayarak yer değiştirir, yerlerine sayılar geçer.
import { ease, lerp, unit } from '../video/look.js';
import { all, curves, stagger, tween } from './flow.js';
import { SERIF, blend, glow, tone } from './draw.js';
import { Node, now } from './node.js';

const SIGN = '#cfe2ec';
const ruler = new OffscreenCanvas(8, 8).getContext('2d');
const width = (text, size) => {
  ruler.font = `600 ${size}px ${SERIF}`;
  return ruler.measureText(text).width;
};

/** Dizilim parçaları: kesir, üs, alt simge ve kök. İçlerine 'metin', dizi ya da { key, text, tint } girer. */
export const over = (top, bottom) => ({ kind: 'over', top: [top].flat(), bottom: [bottom].flat() });
export const sup = (base, power) => ({ kind: 'raised', base: [base].flat(), small: [power].flat(), way: -1 });
export const sub = (base, index) => ({ kind: 'raised', base: [base].flat(), small: [index].flat(), way: 1 });
export const root = (inside) => ({ kind: 'root', inside: [inside].flat() });

/** Eşittir ve artı işaretlerinin ortası harflerinkinden bu kadar aşağıdadır (em); kesir çizgisi onlarla hizalanır. */
const AXIS = 0.08;
/** Kökün çizgisi, içindeki üssün ya da kesrin üstünden geçer. */
const peak = (items) => Math.max(...items.map((item) => (item?.kind === 'over' ? 0.95 : item?.kind === 'raised' && item.way < 0 ? 0.68 : 0.48)));
const foot = (items) => (items.some((item) => item?.kind === 'over') ? 0.98 : 0.42);

/** Öğenin yolunu kavislendirir. */
function* arch(token, seconds) {
  yield* tween(token, { lift: 1 }, seconds / 2, curves.out);
  yield* tween(token, { lift: 0 }, seconds / 2, curves.in);
}

const fresh = (place, more) => ({ ...place, alpha: 0, grow: 1, lift: 0, high: 0, shine: 0, trail: [], ...more });

/**
 * (x, y) ortasıdır; `align: 'left'` ise sol ucu. `tints`: simge -> renk. Dizilim: 'E = m c' ya da ['E', '=', over('a', 'b')].
 * Aynı yazılı öğeler dizilimler arasında aynı öğe sayılır; ikincisi 'x#2' diye anılır.
 */
export class Formula extends Node {
  constructor({ size = 84, align = 'center', tints = {}, ...more } = {}) {
    super({ shown: 1, ...more });
    Object.assign(this, { size, align, tints, tokens: new Map() });
  }

  items(spec) { return typeof spec === 'string' ? spec.trim().split(/\s+/) : [spec].flat(); }

  /** Dizilimdeki her öğenin parçanın içindeki yeri. */
  layout(spec) {
    const places = new Map(), list = this.items(spec);
    const name = (key) => { let unique = key; for (let i = 2; places.has(unique); i++) unique = `${key}#${i}`; return unique; };
    const row = (items, x, y, high) => {
      for (const item of items) {
        if (item?.kind === 'over') {
          const small = high * 0.76, wide = this.wide(item, high), line = y + high * AXIS;
          for (const [part, way] of [[item.top, -1], [item.bottom, 1]]) row(part, x + (wide - this.measure(part, small)) / 2, line + way * high * 0.5, small);
          places.set(name('/'), { bar: true, text: '', x: x + wide / 2, y: line, size: wide, tint: SIGN });
        } else if (item?.kind === 'raised') {
          row(item.base, x, y, high);
          row(item.small, x + this.measure(item.base, high) + high * 0.05, y + item.way * high * (item.way < 0 ? 0.36 : 0.26), high * 0.58);
        } else if (item?.kind === 'root') {
          places.set(name('√'), { hook: true, text: '', x: x + this.wide(item, high) / 2, y, size: this.wide(item, high), rise: high, peak: high * peak(item.inside), foot: high * foot(item.inside), tint: SIGN });
          row(item.inside, x + high * 0.52, y, high);
        } else {
          const { key, text, tint } = typeof item === 'object' && item !== null ? { key: String(item.key ?? item.text), text: String(item.text ?? item.key), tint: item.tint } : { key: String(item), text: String(item) };
          places.set(name(key), { text, x: x + width(text, high) / 2, y, size: high, tint: tone(tint ?? this.tints[key], SIGN) });
        }
        x += this.wide(item, high) + high * 0.24;
      }
    };
    const total = this.measure(list, this.size);
    row(list, this.align === 'left' ? 0 : -total / 2, 0, this.size);
    Object.assign(this, { width: total, height: this.size * (list.some((item) => item?.kind === 'over') ? 2 : 1.2) });
    return places;
  }

  wide(item, high) {
    if (item?.kind === 'over') return Math.max(this.measure(item.top, high * 0.76), this.measure(item.bottom, high * 0.76)) + high * 0.2;
    if (item?.kind === 'raised') return this.measure(item.base, high) + high * 0.05 + this.measure(item.small, high * 0.58);
    if (item?.kind === 'root') return this.measure(item.inside, high) + high * 0.62;
    return width(typeof item === 'object' && item !== null ? String(item.text ?? item.key) : String(item), high);
  }

  measure(items, high) { return items.reduce((sum, item, i) => sum + (i ? high * 0.24 : 0) + this.wide(item, high), 0); }

  /** Öğenin sahnedeki yeri. */
  at(key) { const token = this.tokens.get(key); return token ? this.spot(token.x, token.y) : this.spot(); }

  spot(dx = 0, dy = 0) { return super.spot(dx + (this.align === 'left' && dx === 0 ? this.width / 2 : 0), dy); }

  /** Bütün dizilimi soldan sağa yazar. */
  *write(spec, seconds = 1.1) {
    const places = [...this.layout(spec)].sort(([, a], [, b]) => a.x - b.x);
    this.enter('draw', 0.5);
    this.tokens.clear();
    yield* stagger(seconds / (places.length + 2), ...places.map(([key, place]) => () => {
      const token = fresh(place, { grow: 0.5 });
      this.tokens.set(key, token);
      return all(tween(token, { grow: 1 }, 0.5, curves.spring), tween(token, { alpha: 1 }, 0.3));
    }));
  }

  /** Dizilimin tek öğesini getirir: `from` ({ x, y } ya da parça) verilirse oradan uçar, yoksa yerinde belirir. */
  *bring(spec, key, from, seconds = from ? 0.95 : 0.45) {
    const place = this.layout(spec).get(key);
    if (!place) throw new Error(`formula.bring: "${key}" is not in ${JSON.stringify(spec)}`);
    const token = fresh(place);
    this.enter('');
    this.tokens.set(key, token);
    if (!from) {
      token.grow = 0.4;
      yield* all(tween(token, { grow: 1 }, seconds, curves.spring), tween(token, { alpha: 1 }, seconds * 0.6));
      return;
    }
    const begin = typeof from.spot === 'function' ? from.spot() : from, k = this.grown;
    now.stage?.sound('fly', 0.8);
    Object.assign(token, { x: (begin.x - this.x) / k, y: (begin.y - this.y) / k, size: 40, high: 46 });
    yield* all(tween(token, { x: place.x, y: place.y, size: place.size }, seconds), tween(token, { alpha: 1 }, seconds * 0.25), arch(token, seconds));
    token.shine = 1;
    yield* tween(token, { shine: 0 }, 0.7, curves.out);
  }

  /** Yeni dizilime geçer: ortak öğeler kayar, metni değişen öğe yerinde dönüşür, kalanlar belirir ya da söner. */
  *morph(spec, seconds = 0.9) {
    const goal = this.layout(spec), flows = [];
    this.enter('');
    for (const [key, token] of this.tokens) {
      const place = goal.get(key);
      if (!place) {
        flows.push(tween(token, { alpha: 0 }, seconds * 0.4));
        continue;
      }
      if (place.text !== token.text) {
        Object.assign(token, { old: token.text, text: place.text, swap: 0 });
        flows.push(tween(token, { swap: 1 }, seconds * 0.8));
      }
      flows.push(tween(token, { x: place.x, y: place.y, size: place.size, ...(place.hook && { rise: place.rise, peak: place.peak, foot: place.foot }) }, seconds));
      token.tint = place.tint;
      if (Math.abs(place.x - token.x) > this.size * 0.9) {
        token.high = place.x > token.x ? 30 : -30;
        flows.push(arch(token, seconds));
      }
    }
    for (const [key, place] of goal) {
      if (this.tokens.has(key)) continue;
      const token = fresh(place, { grow: 0.6 });
      this.tokens.set(key, token);
      flows.push((function* () {
        yield* tween({ p: 0 }, { p: 1 }, seconds * 0.4);
        yield* all(tween(token, { alpha: 1 }, seconds * 0.5), tween(token, { grow: 1 }, seconds * 0.6, curves.spring));
      })());
    }
    yield* all(...flows);
    for (const key of [...this.tokens.keys()]) if (!goal.has(key)) this.tokens.delete(key);
  }

  /** Öğeyi bir an parlatır. */
  *mark(key, seconds = 1) {
    const token = this.tokens.get(key);
    if (!token) return void now.stage?.note(`formula.mark: "${key}" is not on the screen`);
    token.shine = 1;
    yield* tween(token, { shine: 0 }, seconds, curves.in);
  }

  step() {
    for (const token of this.tokens.values()) {
      token.trail.unshift({ x: token.x, y: token.y - token.high * token.lift });
      token.trail.length = Math.min(token.trail.length, 22);
    }
  }

  arrive() {}

  draw(g) {
    const own = g.globalAlpha;
    for (const { text, old, swap = 1, bar, hook, x, y, size, rise, peak: roof, foot: low, tint, alpha, grow, lift, high, shine, trail } of this.tokens.values()) {
      if (alpha <= 0) continue;
      const top = y - high * lift;
      if (bar || hook) {
        g.globalAlpha = own * alpha;
        g.fillStyle = g.strokeStyle = tint;
        if (bar) {
          g.beginPath();
          g.roundRect(x - (size / 2) * ease(grow), top - 2, size * ease(grow), 4, 2);
          g.fill();
          continue;
        }
        const left = x - size / 2;
        g.lineWidth = 4;
        g.lineJoin = g.lineCap = 'round';
        g.beginPath();
        g.moveTo(left, top + rise * 0.1);
        g.lineTo(left + rise * 0.12, top + rise * 0.04);
        g.lineTo(left + rise * 0.26, top + low);
        g.lineTo(left + rise * 0.42, top - roof);
        g.lineTo(left + rise * 0.42 + (size - rise * 0.46) * ease(grow), top - roof);
        g.stroke();
        continue;
      }
      // Uçan simgenin ardındaki ışık; yavaşlarken izi de söner.
      if (lift > 0 && high > 40) trail.forEach((p, i) => {
        if (i < 3) return;
        const pace = Math.min(1, Math.hypot(p.x - trail[i - 1].x, p.y - trail[i - 1].y) / 12);
        glow(g, p.x, p.y, lerp(24, 5, i / trail.length), tint, 0.5 * pace * (1 - i / trail.length));
      });
      glow(g, x, top, size * (1.1 + 0.5 * shine), tint, 0.13 * alpha + 0.5 * shine);
      // Değişen metin: eskisi yukarı çekilip söner, yenisi alttan gelir.
      for (const [value, part, slide] of old && swap < 1 ? [[old, 1 - 2 * swap, -1], [text, 2 * swap - 1, 1]] : [[text, 1, 0]]) {
        if (part <= 0) continue;
        g.globalAlpha = own * unit(alpha) * part;
        g.font = `600 ${size * grow}px ${SERIF}`;
        g.textAlign = 'center';
        g.textBaseline = 'alphabetic';
        g.fillStyle = shine > 0 ? blend(tint, '#ffffff', shine) : tint;
        g.fillText(value, x, top + size * grow * 0.33 + slide * (1 - part) * size * 0.35);
      }
    }
    g.globalAlpha = own;
  }
}
