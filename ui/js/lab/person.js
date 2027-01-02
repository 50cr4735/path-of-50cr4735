// İnsan: dil, tarih, alışkanlık ve sağlık derslerinin kişisi. Kol ve bacakları duruşlara göre oynar, konuşur, yürür.
import { lerp } from '../video/look.js';
import { shape } from './brush.js';
import { blend, tagged, tone } from './draw.js';
import { all, curves, tween } from './flow.js';
import { Node, now } from './node.js';

/** Derece; 0 aşağı sarkar, artı değer gövdeden dışarı açılır. `a`: üst kol, `b`: ön kolun ona göre açısı. */
const REST = { la: 9, lb: 4, ra: 9, rb: 4, ll: 0, lk: 0, rl: 0, rk: 0, lean: 0, nod: 0, sit: 0 };
const POSES = {
  stand: {}, think: { ra: 22, rb: -176, la: 20, lb: -88, nod: 6 }, point: { ra: 84, rb: 4 }, wave: { ra: 118, rb: 48 },
  happy: { la: 138, lb: 16, ra: 138, rb: 16, nod: -3 }, explain: { la: 32, lb: 70, ra: 32, rb: 70 }, hold: { la: 16, lb: -72, ra: 16, rb: -72 },
  sad: { la: 3, lb: 0, ra: 3, rb: 0, nod: 12, lean: 2 }, sit: { sit: 1, la: 14, lb: -40, ra: 14, rb: -40 },
};
/** Ağzın kıvrımı, kaşların yüksekliği ve eğimi (artı: iç uçlar yukarıda). */
const FACES = { calm: [0.35, 0, 0], happy: [1, 0.06, 0], sad: [-0.8, 0.04, 0.14], surprised: [0, 0.2, 0], angry: [-0.6, -0.08, -0.15] };
const HAIRS = ['short', 'long', 'bun', 'curly', 'scarf', 'bald'];

export class Person extends Node {
  constructor({ tall = 330, skin = '#e0a981', hair = '#3a2a22', style = 'short', top = '#3f7fb0', legs = '#2f3f57', shoes = '#1d2530', pose = 'stand', mood = 'calm', beard = false, glasses = false, label = '', ...more } = {}) {
    super(more);
    if (!HAIRS.includes(style)) throw new Error(`Person: style is one of ${HAIRS.join(', ')}`);
    Object.assign(this, { tall, skin, hair, style, top, legs, shoes, beard, glasses, label, talk: 0, stride: 0, body: { ...REST }, face: [...FACES.calm] });
    Object.assign(this.body, this.wanted(pose));
    this.mood = mood;
    this.width = tall * 0.42;
    this.height = tall;
  }

  set mood(name) {
    if (!FACES[name]) throw new Error(`Person: mood is one of ${Object.keys(FACES).join(', ')}`);
    this.feels = name;
  }

  get mood() { return this.feels; }

  wanted(pose) {
    if (!POSES[pose]) throw new Error(`Person: pose is one of ${Object.keys(POSES).join(', ')}`);
    return { ...REST, ...POSES[pose] };
  }

  /** Yeni bir duruşa geçer. */
  *pose(name, seconds = 0.5) { yield* tween(this.body, this.wanted(name), seconds); }

  /** Yürüyerek gider. */
  *walk(x, seconds = 2) {
    const far = Math.abs(x - this.x) / (this.tall * 0.42), swing = { p: 0 }, go = all(tween(this, { x }, seconds, curves.linear), tween(swing, { p: 1 }, seconds, curves.linear));
    while (!go.next().done) {
      this.stride = Math.sin(swing.p * far * Math.PI) * Math.min(1, swing.p * 8, (1 - swing.p) * 8);
      yield;
    }
    this.stride = 0;
  }

  /** Elin yeri: bir şey tutturmak ya da okla göstermek için. `side`: resimdeki sol ya da sağ el. */
  hand(side = 'right') { const [, , x, y] = this.arm(side === 'left' ? -1 : 1); return this.spot(x, y); }

  /** Omuzdan ele: dirseğin ve elin yeri. */
  arm(way) {
    const { tall: t, body, stride } = this, a = ((way < 0 ? body.la : body.ra) + way * stride * 20) * (Math.PI / 180), b = a + ((way < 0 ? body.lb : body.rb) * Math.PI) / 180;
    const sx = way * t * 0.098, sy = -t * 0.264 + this.drop, ex = sx + way * Math.sin(a) * t * 0.152, ey = sy + Math.cos(a) * t * 0.152;
    return [ex, ey, ex + way * Math.sin(b) * t * 0.17, ey + Math.cos(b) * t * 0.17, sx, sy];
  }

  /** Otururken gövde alçalır. */
  get drop() { return this.body.sit * this.tall * 0.2; }

  step(dt) {
    const goal = FACES[this.feels], k = 1 - Math.exp(-dt * 7);
    this.face = this.face.map((value, i) => lerp(value, goal[i], k));
  }

  draw(g, stage) {
    const { tall: t, body, stride, drop } = this, time = stage.time + this.x * 0.01, breath = Math.sin(time * 1.7) * t * 0.0022;
    const limb = (points, thick, color) => shape(g, { points, open: true, line: color, thick });
    const top = tone(this.top), legs = tone(this.legs), skin = tone(this.skin), hip = t * 0.02 + drop, foot = t * 0.478;
    // Bacaklar: yürürken öne arkaya, otururken öne uzanır.
    for (const way of [-1, 1]) {
      const step = way * stride * t * 0.085, x = way * t * 0.05, knee = body.sit > 0 ? [x + way * t * 0.035 * body.sit, lerp(t * 0.25, hip + t * 0.055, body.sit)] : [x + step * 0.55, t * 0.245 - Math.abs(step) * 0.14], end = [x + step + way * t * 0.018 * body.sit, foot - Math.max(0, step) * 0.16];
      limb([[x, hip], knee, [end[0], end[1] - t * 0.02]], t * 0.082, way < 0 ? blend(legs, '#04101c', 0.16) : legs);
      shape(g, { d: `M${end[0] - t * 0.036} ${end[1] + t * 0.02}v${-t * 0.02}q0 ${-t * 0.026} ${t * 0.034} ${-t * 0.026}q${t * 0.036} 0 ${t * 0.046} ${t * 0.046}Z`, fill: this.shoes });
    }
    g.save();
    g.translate(0, drop + breath);
    g.rotate((body.lean * Math.PI) / 180);
    g.translate(0, -drop);
    if (this.style === 'long') this.mane(g, t, drop);
    const y = (part) => part * t + drop;
    shape(g, { d: `M${-t * 0.06} ${y(-0.302)}Q${-t * 0.13} ${y(-0.29)} ${-t * 0.128} ${y(-0.225)}L${-t * 0.098} ${y(0.045)}Q0 ${y(0.066)} ${t * 0.098} ${y(0.045)}L${t * 0.128} ${y(-0.225)}Q${t * 0.13} ${y(-0.29)} ${t * 0.06} ${y(-0.302)}Z`, fill: top });
    shape(g, { d: `M${-t * 0.03} ${y(-0.34)}V${y(-0.3)}Q0 ${y(-0.262)} ${t * 0.03} ${y(-0.3)}V${y(-0.34)}Z`, fill: blend(skin, '#3a1408', 0.16), clean: true });
    this.head(g, t, drop, skin, time);
    for (const way of [-1, 1]) {
      const [ex, ey, hx, hy, sx, sy] = this.arm(way), color = blend(top, '#04101c', way < 0 ? 0.2 : 0.1);
      limb([[ex, ey], [hx, hy]], t * 0.046, color);
      limb([[sx, sy + t * 0.008], [ex, ey]], t * 0.058, color);
      const long = Math.hypot(hx - ex, hy - ey) || 1, ux = (hx - ex) / long, uy = (hy - ey) / long;
      shape(g, { circle: [hx + ux * t * 0.018, hy + uy * t * 0.018, t * 0.027], fill: skin });
    }
    g.restore();
    if (this.label) tagged(g, this.label, 0, t * 0.5 + 30, { size: 24 });
  }

  /** Omuza inen saç ve örtünün arkası gövdenin arkasında kalır. */
  mane(g, t, drop) { shape(g, { d: `M${-t * 0.088} ${-t * 0.41 + drop}Q${-t * 0.13} ${-t * 0.3 + drop} ${-t * 0.1} ${-t * 0.215 + drop}Q0 ${-t * 0.19 + drop} ${t * 0.1} ${-t * 0.215 + drop}Q${t * 0.13} ${-t * 0.3 + drop} ${t * 0.088} ${-t * 0.41 + drop}Z`, fill: this.hair }); }

  head(g, t, drop, skin, time) {
    const [smile, lift, slant] = this.face, r = t * 0.078, dark = blend(this.hair, '#02060b', 0.3), blink = time % 3.7 < 0.13 ? 0.12 : 1, { style, hair } = this;
    g.save();
    g.translate(0, -t * 0.405 + drop);
    g.rotate((this.body.nod * Math.PI) / 180);
    if (style === 'bun') shape(g, { circle: [0, -r * 1.3, r * 0.42], fill: hair });
    if (style === 'curly') for (const [x, y] of [[-1, -0.3], [-0.85, -0.85], [-0.35, -1.2], [0.3, -1.22], [0.84, -0.86], [1, -0.3], [-1, 0.25], [1, 0.25]]) shape(g, { circle: [x * r, y * r, r * 0.46], fill: hair, clean: true });
    if (style !== 'scarf') for (const way of [-1, 1]) shape(g, { circle: [way * r * 0.98, r * 0.12, r * 0.2], fill: skin, clean: true });
    shape(g, { oval: [0, 0, r, r * 1.16], fill: skin });
    if (this.beard) shape(g, { d: `M${-r * 0.98} ${r * 0.12}Q${-r * 0.9} ${r * 1.34} 0 ${r * 1.42}Q${r * 0.9} ${r * 1.34} ${r * 0.98} ${r * 0.12}Q${r * 0.66} ${r * 0.56} 0 ${r * 0.44}Q${-r * 0.66} ${r * 0.56} ${-r * 0.98} ${r * 0.12}Z`, fill: hair });
    if (style === 'scarf') shape(g, { d: `M0 ${-r * 1.34}C${-r * 1.5} ${-r * 1.34} ${-r * 1.36} ${r * 0.5} ${-r * 1.1} ${r * 1.5}Q0 ${r * 2.1} ${r * 1.1} ${r * 1.5}C${r * 1.36} ${r * 0.5} ${r * 1.5} ${-r * 1.34} 0 ${-r * 1.34}ZM0 ${-r * 0.78}C${r * 0.86} ${-r * 0.78} ${r * 0.98} ${r * 0.2} ${r * 0.6} ${r * 0.84}Q0 ${r * 1.42} ${-r * 0.6} ${r * 0.84}C${-r * 0.98} ${r * 0.2} ${-r * 0.86} ${-r * 0.78} 0 ${-r * 0.78}Z`, fill: hair, hole: true });
    else if (style !== 'bald') shape(g, { d: `M${-r * 1.05} ${r * 0.06}Q${-r * 1.2} ${-r * 1.32} 0 ${-r * 1.36}Q${r * 1.2} ${-r * 1.32} ${r * 1.05} ${r * 0.06}Q${r * 0.86} ${-r * 0.5} ${r * 0.42} ${-r * 0.62}Q${-r * 0.3} ${-r * 0.44} ${-r * 0.74} ${-r * 0.6}Q${-r * 0.98} ${-r * 0.4} ${-r * 1.05} ${r * 0.06}Z`, fill: hair });
    for (const way of [-1, 1]) {
      const x = way * r * 0.36;
      shape(g, { oval: [x, r * 0.1, r * 0.1, r * 0.13 * blink * (1 + 1.4 * Math.max(0, lift - 0.06))], fill: '#1b222bff' });
      shape(g, { points: [[x - way * r * 0.19, -r * (0.2 + lift + slant)], [x + way * r * 0.19, -r * (0.19 + lift - slant)]], open: true, line: style === 'bald' ? '#3a2a22' : dark, thick: r * 0.085 });
      if (this.glasses) shape(g, { circle: [x, r * 0.1, r * 0.28], line: '#dfe8ee', thick: r * 0.06 });
    }
    if (this.glasses) shape(g, { points: [[-r * 0.08, r * 0.08], [r * 0.08, r * 0.08]], open: true, line: '#dfe8ee', thick: r * 0.06 });
    shape(g, { points: [[0, r * 0.2], [r * 0.07, r * 0.4], [-r * 0.03, r * 0.42]], open: true, line: blend(skin, '#3a1408', 0.32), thick: r * 0.06 });
    const open = this.talk > 0 ? this.talk * (0.25 + 0.75 * Math.abs(Math.sin(time * 9.3) * Math.sin(time * 5.1 + 1))) : Math.max(0, lift - 0.1) * 9, m = r * 0.7;
    if (open > 0.06) shape(g, { oval: [0, m, r * 0.2, r * 0.2 * open], fill: '#5a1a1cff' });
    else shape(g, { d: `M${-r * 0.3} ${m - r * 0.06 * smile}Q0 ${m + r * 0.24 * smile} ${r * 0.3} ${m - r * 0.06 * smile}`, line: blend(skin, '#4a0f0c', 0.6), thick: r * 0.085 });
    g.restore();
  }

  /** Konuşur: ağzı `seconds` boyunca oynar. */
  *speak(seconds = 2) {
    yield* tween(this, { talk: 1 }, 0.15);
    for (let n = Math.round(Math.max(0, seconds - 0.3) * 60); n > 0; n--) yield;
    yield* tween(this, { talk: 0 }, 0.15);
  }

  enter(...more) { super.enter(...more); now.stage?.host.notice(this); }
}
