// Devre takımı: pil, direnç, ampermetre ve telin içinde gerçekten akan elektronlar.
// Elektronların hızı I = V / R ile hesaplanır; gerilim ya da direnç değişince akış da değişir.
import { randomFrom } from '../random.js';
import { C, ease, lerp, unit } from '../video/look.js';
import { TINT, ball, blend, fade, glow, number, stamp, upper, word } from './draw.js';
import { Node } from './node.js';
import { inNight } from './theme.js';

/** Gerilim, akım ve direncin rengi film boyunca değişmez. */
const HUE = { V: TINT.amber, I: TINT.cyan, R: TINT.violet };

/** Elektronların yaklaşık aralığı ve ampermetre sonuna dayandığındaki hızları. */
const GAP = 26, SPEED = 208;
/** Direnç gövdesinin iç yarıçapı ve yarı boyu. */
const BODY = { wide: 15, long: 50 };
/** Direnç renk kodu: 0–9. */
const BANDS = ['#0b0b10', '#8d5026', '#e5483d', '#ff8a30', '#ffd93b', '#39c46a', '#3c84f0', '#a066f0', '#98a3ad', '#f6fafc'];

const ELECTRON = () => ball('#b9fdff', '#16d6e4', '#04505e', '−');
const ION = () => ball('#f0b48c', '#9c5631', '#32170b', '+');
const BLOCK = () => ball('#dccdff', '#7c57dc', '#25124f', '');

/** Köşeleri yuvarlak kapalı yol; pilin eksi ucundan başlar, elektronların gittiği yönde döner. */
class Track {
  constructor(w, h, r) {
    const x = w / 2, y = h / 2, q = Math.PI / 2;
    const line = (ax, ay, bx, by) => ({ long: Math.hypot(bx - ax, by - ay), at: (p) => ({ x: ax + (bx - ax) * p, y: ay + (by - ay) * p, dx: Math.sign(bx - ax), dy: Math.sign(by - ay) }) });
    const bend = (cx, cy, from) => ({ long: r * q, at: (p) => { const a = from - q * p; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), dx: Math.sin(a), dy: -Math.cos(a) }; } });
    this.parts = [
      line(-x, 0, -x, y - r), bend(-x + r, y - r, Math.PI), line(-x + r, y, x - r, y), bend(x - r, y - r, q),
      line(x, y - r, x, -y + r), bend(x - r, -y + r, 0), line(x - r, -y, -x + r, -y), bend(-x + r, -y + r, -q), line(-x, -y + r, -x, 0),
    ];
    this.long = this.parts.reduce((sum, part) => sum + part.long, 0);
    const until = (count, more) => this.parts.slice(0, count).reduce((sum, part) => sum + part.long, 0) + more;
    this.bottom = until(2, x - r);
    this.right = until(4, y - r);
    this.top = until(6, x - r);
    this.path = new Path2D();
    this.path.moveTo(-x, 0);
    this.path.lineTo(-x, y - r);
    this.path.arc(-x + r, y - r, r, Math.PI, q, true);
    this.path.lineTo(x - r, y);
    this.path.arc(x - r, y - r, r, q, 0, true);
    this.path.lineTo(x, -y + r);
    this.path.arc(x - r, -y + r, r, 0, -q, true);
    this.path.lineTo(-x + r, -y);
    this.path.arc(-x + r, -y + r, r, -q, -2 * q, true);
    this.path.closePath();
  }

  at(s) {
    let left = ((s % this.long) + this.long) % this.long;
    for (const part of this.parts) {
      if (left <= part.long) return part.at(left / part.long);
      left -= part.long;
    }
    return this.parts[0].at(0);
  }
}

/** Yakından bakınca telin bir noktasında görünen elektron sayısı. */
const NEAR = 3;

/** Direncin içindeki engeller: ilk n tanesi her zaman eşit dağılmış olur. */
function blocks(count) {
  const random = randomFrom(33), all = [], picked = [];
  for (let row = 0; row < 13; row++) for (let k = 0; k < 4; k++) {
    all.push({ x: -11.6 + k * 7.4 + (row % 2 ? 1.9 : 0) + (random() - 0.5) * 2.6, y: -46 + row * 7.7 + (random() - 0.5) * 2.6, phase: random() * 9 });
  }
  picked.push(all.splice(22, 1)[0]);
  while (picked.length < count) {
    const far = (a) => Math.min(...picked.map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
    all.sort((a, b) => far(b) - far(a));
    picked.push(all.shift());
  }
  return picked;
}

/**
 * Pil, direnç, ampermetre ve akan elektronlar. `volts` ve `ohms` tween ile değiştirilir, akım kendiliğinden uyar.
 * `lab: 0` lambalı ve anahtarlı gündelik devredir (`lamp`, `closed`). `names`: etiketlerin dersin dilindeki adları.
 */
export class Circuit extends Node {
  constructor({ width = 560, height = 316, volts = 3, ohms = 300, range, names = {}, counted = '', ...more } = {}) {
    super({ width, height, ...more });
    Object.assign(this, { volts, ohms, strong: Math.max(volts * 2, 9), base: ohms, names: { V: 'V', I: 'I', R: 'R', ...names }, counted });
    /** Ampermetrenin son değeri (amper); verilmezse başlangıçtaki akımın dört katına yakın yuvarlak sayı. */
    const wish = range ?? (4 * volts) / ohms, ten = 10 ** Math.floor(Math.log10(wish));
    this.range = range ?? [1, 2, 4, 10].map((k) => k * ten).find((value) => value >= wish * 0.99);
    /** Anahtar; lamba ışığı; 0 gündelik devre, 1 deney devresi; sayaç halkası; bilinmeyen akım; direncin içi; akışın hızı; süre halkası. */
    Object.assign(this, { closed: 1, lamp: 0, lab: 1, gate: 0, unknown: 0, xray: 0, pace: 1, passed: 0, timer: 0 });
    /** Değer etiketlerinin görünürlüğü: tween(circuit.tags, { V: 1 }) */
    this.tags = { V: 0, I: 0, R: 0 };
    /** Ampermetrenin kadranındaki birim küçük olabilir; provada kusur sayılmaz. */
    this.fine = true;
    this.beats = { V: 0, I: 0, R: 0 };
    this.track = new Track(width, height, 36);
    this.blocks = blocks(36);
    Object.assign(this, { flow: 0, phase: 0, needle: 0, turning: 0, ring: 0, time: 0 });
  }

  get amps() { return this.closed < 1 ? 0 : this.volts / this.ohms; }

  /** Parçaların sahnedeki yeri: 'V' pil, 'I' ampermetre ya da anahtar, 'R' direnç ya da lamba, 'top' üst tel. */
  spot(name, dy = 0) {
    if (typeof name !== 'string') return super.spot(name, dy);
    const { width: w, height: h } = this, place = { V: [-w / 2, 0], I: [0, h / 2], R: [w / 2, 0], top: [0, -h / 2] }[name];
    if (!place) throw new Error(`circuit.spot: "${name}" is not one of V, I, R, top`);
    return super.spot(...place);
  }

  arrive() {}

  shine() {}

  /** Parçayı ve değerini bir an parlatır. */
  hit(name) { this.beats[name] = 1; }

  step(dt, stage) {
    const { track } = this, near = stage.camera.zoom * this.scale > 4 ? NEAR : 1, count = Math.round(track.long / GAP) * near;
    const turn = () => Math.floor(((track.top - this.phase) / track.long) * count), before = turn();
    this.time += dt;
    this.flow += (Math.min(1.6, this.amps / this.range) * SPEED - this.flow) * (1 - Math.exp(-dt * 8));
    this.phase += this.flow * this.pace * dt;
    // Ölçüm kapısından bir elektron daha geçti.
    if (turn() !== before && this.gate > 0.4) {
      this.ring = 1;
      this.passed += 1;
      stage.sound('tick', 0.35 * this.gate, { pitch: 1 + (this.amps / this.range) * 0.5 });
    }
    this.ring *= Math.exp(-dt * 6);
    this.turning += (((this.amps / this.range) * 40 * (1 - this.unknown) - this.needle) * 150 - this.turning * 17) * dt;
    this.needle += this.turning * dt;
    for (const key of Object.keys(this.beats)) this.beats[key] *= Math.exp(-dt * 2.2);
  }

  draw(g, stage) { inNight(() => this.board(g, stage)); }

  board(g, stage) {
    const { track, width: w, height: h, lab, scale } = this, zoom = stage.camera.zoom * scale, detail = unit((zoom - 2.4) / 2.6), inside = Math.max(detail, this.xray);
    const { view } = stage, sees = (x, y, r) => this.x + (x + r) * scale > view.left && this.x + (x - r) * scale < view.right && this.y + (y + r) * scale > view.top && this.y + (y - r) * scale < view.bottom;
    const own = g.globalAlpha, heat = unit((this.amps / this.range) * Math.sqrt(this.ohms / this.base) * 1.3);
    g.lineJoin = 'round';

    // Tel: ışıklı cidarlı bir boru.
    const open = this.closed < 1 && lab < 0.5;
    g.save();
    if (this.shown < 1) g.setLineDash([track.long * this.shown, track.long]);
    else if (open) g.setLineDash([track.bottom - 44, 88, track.long]);
    for (const [wide, color] of [[17.4, '#12b6c4'], [15 + 1.7 * detail, '#06121d'], [9, 'rgba(0, 150, 172, .13)'], [3.4, 'rgba(120, 236, 246, .07)']]) {
      g.lineWidth = wide;
      g.strokeStyle = color;
      g.stroke(track.path);
    }
    if (detail > 0) {
      g.globalAlpha = own * detail;
      for (let k = 0; k <= 16; k++) {
        g.lineWidth = 16.7 * (1 - k / 17);
        g.strokeStyle = blend('#135a6c', '#040b13', Math.min(1, (k / 9) ** 0.7));
        g.stroke(track.path);
      }
      g.globalAlpha = own;
    }
    g.restore();

    if (detail > 0) this.lattice(g, detail, sees, own);

    if (lab > 0) {
      g.globalAlpha = own * lab;
      this.resistor(g, inside, heat);
      g.globalAlpha = own;
    }
    this.electrons(g, detail, sees, open);
    this.battery(g);
    if (lab < 1) {
      g.globalAlpha = own * (1 - lab);
      this.bulb(g);
      this.lever(g);
      g.globalAlpha = own;
    }
    if (lab > 0) {
      g.globalAlpha = own * lab;
      this.stripes(g, inside);
      this.meter(g);
      g.globalAlpha = own;
    }
    if (this.gate > 0) this.counter(g, own, detail);
    this.labels(g, own);
    g.globalAlpha = own;
  }

  /** Telin bakırı: yerinde titreşen artı yüklü atomlar. */
  lattice(g, detail, sees, own) {
    const { track, width: w, lab, time } = this, ion = ION(), count = Math.round(track.long / 6.5);
    g.globalAlpha = own * detail;
    for (let i = 0; i < count; i++) {
      const p = track.at((i * track.long) / count), row = i % 4, side = row % 2 ? 0 : row ? 5.9 : -5.9;
      const x = p.x - p.dy * side + 0.22 * Math.sin(time * 11 + i * 1.7), y = p.y + p.dx * side + 0.22 * Math.sin(time * 9 + i * 2.1);
      if (lab > 0.5 && Math.abs(x - w / 2) < 30 && Math.abs(y) < 64) continue;
      if (sees(x, y, 3)) stamp(g, ion, x, y, 1.95);
    }
    g.globalAlpha = own;
  }

  electrons(g, detail, sees, open) {
    const { track, phase, time, width: w, lab, flow, pace } = this, count = Math.round(track.long / GAP), ball_ = ELECTRON(), own = g.globalAlpha;
    const many = detail > 0 ? NEAR : 1, total = count * many, step = track.long / total, tail = Math.min(9, flow * 0.15) * (0.5 + 0.5 * pace);
    for (let i = 0; i < total; i++) {
      const lead = i % many === 0, s = (i * step + phase) % track.long;
      if (this.shown < 1 && s > track.long * this.shown) continue;
      if (open && Math.abs(s - track.bottom) < 52) continue;
      const p = track.at(s);
      // Uzaktan hafifçe salınır; yakından atom sıralarının arasında dolanır.
      const near = (i % 2 ? 3 : -3) + 0.9 * Math.sin(time * 2.1 + i * 2.39) + 0.5 * Math.sin(time * 5.3 + i * 4.1);
      let side = lerp(2.1 * Math.sin(time * 4.3 + i * 2.39) + 0.8 * Math.sin(time * 9.1 + i * 4.1), near, detail);
      let x = p.x - p.dy * side, y = p.y + p.dx * side;
      const within = lab > 0.5 && Math.abs(p.x - w / 2) < 1 && Math.abs(p.y) < BODY.long + 8;
      if (within) {
        // Direncin içinde engellerin çevresinden dolanır.
        const inside = unit((BODY.long + 8 - Math.abs(p.y)) / 16);
        let way = (i % 5 - 2) * 4.6 * inside + side * (1 - inside);
        for (const block of this.active()) {
          const dx = way - block.x, dy = p.y - block.y, close = Math.exp(-(dy * dy) / 26 - (dx * dx) / 34);
          way += (dx < 0 ? -1 : 1) * close * 5.2 * block.size;
          if (close > 0.5) block.struck = Math.max(block.struck ?? 0, close);
        }
        x = p.x + Math.max(-BODY.wide + 3, Math.min(BODY.wide - 3, way));
      }
      if (!sees(x, y, 12)) continue;
      const r = 3.5 - 2 * detail, seen = lead ? 1 : detail;
      if (detail > 0 && !within) {
        // Ardında sönen iz.
        const ex = x - p.dx * tail, ey = y - p.dy * tail, light = g.createLinearGradient(x, y, ex, ey);
        light.addColorStop(0, 'rgba(0, 240, 255, .55)');
        light.addColorStop(1, 'rgba(0, 240, 255, 0)');
        g.globalAlpha = own * seen * detail;
        g.fillStyle = light;
        g.beginPath();
        g.moveTo(x - p.dy * r * 0.8, y + p.dx * r * 0.8);
        g.lineTo(ex, ey);
        g.lineTo(x + p.dy * r * 0.8, y - p.dx * r * 0.8);
        g.fill();
        g.globalAlpha = own;
      }
      glow(g, x, y, r * 3.6, C.cyan, 0.42 * seen);
      g.globalAlpha = own * seen;
      stamp(g, ball_, x, y, r);
      g.globalAlpha = own;
    }
  }

  /** Direnç büyüdükçe artan engeller. */
  active() {
    const want = Math.max(2, Math.min(34, 9 + (this.ohms / this.base - 1) * 12.5));
    return this.blocks.filter((block, i) => {
      block.size = ease(want - i);
      return block.size > 0.01;
    });
  }

  bone(g) {
    g.beginPath();
    g.moveTo(-21, -50);
    g.quadraticCurveTo(-21, -62, -9, -62);
    g.lineTo(9, -62);
    g.quadraticCurveTo(21, -62, 21, -50);
    g.bezierCurveTo(21, -42, 17, -42, 17, -33);
    g.lineTo(17, 33);
    g.bezierCurveTo(17, 42, 21, 42, 21, 50);
    g.quadraticCurveTo(21, 62, 9, 62);
    g.lineTo(-9, 62);
    g.quadraticCurveTo(-21, 62, -21, 50);
    g.bezierCurveTo(-21, 42, -17, 42, -17, 33);
    g.lineTo(-17, -33);
    g.bezierCurveTo(-17, -42, -21, -42, -21, -50);
    g.closePath();
  }

  resistor(g, detail, heat) {
    const { beats, time } = this, own = g.globalAlpha;
    g.save();
    g.translate(this.width / 2, 0);
    glow(g, 0, 0, 96, '#ff7a3c', 0.42 * heat * (1 - 0.5 * detail));
    glow(g, 0, 0, 100, HUE.R, 0.14 + 0.6 * beats.R);
    this.bone(g);
    const fill = g.createLinearGradient(-21, 0, 21, 0);
    fill.addColorStop(0, '#2a1d4d');
    fill.addColorStop(0.5, '#120c22');
    fill.addColorStop(1, '#2a1d4d');
    g.fillStyle = fill;
    g.fill();
    const warm = blend('#7c57dc', '#ff8a4a', heat * 0.55);
    for (const block of this.active()) {
      const shake = 0.35 + 1.1 * heat, x = block.x + shake * Math.sin(time * 23 + block.phase * 7), y = block.y + shake * Math.sin(time * 19 + block.phase * 5);
      block.struck = (block.struck ?? 0) * 0.9;
      glow(g, x, y, 11, '#ffb169', block.struck * 0.9 * (0.3 + heat));
      g.globalAlpha = own * (0.55 + 0.45 * detail);
      stamp(g, BLOCK(), x, y, 3.5 * block.size);
      g.globalAlpha = own;
      if (heat > 0.1) glow(g, x, y, 7, warm, 0.35 * heat);
    }
    g.restore();
  }

  /** Gövdenin önü: ışıklı kenar ve değeri söyleyen gerçek renk kodu. */
  stripes(g, detail) {
    const own = g.globalAlpha, power = Math.max(0, Math.floor(Math.log10(Math.max(10, this.ohms))) - 1), lead = Math.min(99, Math.round(this.ohms / 10 ** power)), digits = [Math.floor(lead / 10), lead % 10, Math.min(9, power)];
    g.save();
    g.translate(this.width / 2, 0);
    this.bone(g);
    g.save();
    g.clip();
    g.globalAlpha = own * (1 - detail);
    [[-53, BANDS[digits[0]]], [-27, BANDS[digits[1]]], [-7, BANDS[digits[2]]], [44, '#d8b45c']].forEach(([y, color]) => {
      g.fillStyle = color;
      g.fillRect(-24, y, 48, 9);
      g.fillStyle = 'rgba(255, 255, 255, .16)';
      g.fillRect(-24, y, 48, 1.2);
    });
    g.restore();
    g.globalAlpha = own;
    this.bone(g);
    g.strokeStyle = HUE.R;
    g.lineWidth = 2 - detail;
    g.stroke();
    g.restore();
  }

  battery(g) {
    const { time, volts, beats } = this, level = unit(volts / this.strong);
    g.save();
    g.translate(-this.width / 2, 0);
    glow(g, 0, 0, 130, HUE.V, 0.1 + 0.34 * level + 0.5 * beats.V);
    g.fillStyle = '#c98f2c';
    g.beginPath();
    g.roundRect(-13, -79, 26, 14, [5, 5, 0, 0]);
    g.fill();
    const body = g.createLinearGradient(-34, 0, 34, 0);
    for (const [at, color] of [[0, '#0b1626'], [0.3, '#2b4866'], [0.55, '#16293f'], [1, '#08111e']]) body.addColorStop(at, color);
    g.fillStyle = body;
    g.beginPath();
    g.roundRect(-34, -67, 68, 134, 12);
    g.fill();
    g.strokeStyle = HUE.V;
    g.lineWidth = 2;
    g.stroke();
    // Doluluk penceresi: gerilim kadar ışık, itme yönünde akan oklar.
    g.beginPath();
    g.roundRect(-22, -50, 44, 100, 7);
    g.fillStyle = '#050b14';
    g.fill();
    g.save();
    g.clip();
    const high = 100 * (0.06 + 0.94 * level), light = g.createLinearGradient(0, 50 - high, 0, 50);
    light.addColorStop(0, fade(HUE.V, 0.85));
    light.addColorStop(1, fade(HUE.V, 0.28));
    g.fillStyle = light;
    g.fillRect(-22, 50 - high, 44, high);
    g.strokeStyle = '#fff3d6';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const y = -62 + ((((time * (8 + level * 80)) / 26 + i) % 5) * 26);
      g.save();
      g.globalAlpha *= unit(level * 6) * 0.8 * unit((52 - Math.abs(y)) / 18);
      g.beginPath();
      g.moveTo(-10, y - 5);
      g.lineTo(0, y + 5);
      g.lineTo(10, y - 5);
      g.stroke();
      g.restore();
    }
    g.restore();
    word(g, '+', 30, -72, { size: 26, weight: 700, color: HUE.V, align: 'center' });
    word(g, '−', 30, 92, { size: 26, weight: 700, color: C.cyan, align: 'center' });
    g.restore();
  }

  meter(g) {
    const { needle, beats, unknown, timer, time } = this, own = g.globalAlpha, r = 60, from = Math.PI * 0.86, to = Math.PI * 2.14, turn = (value) => from + (to - from) * unit(value / 40);
    g.save();
    g.translate(0, this.height / 2);
    glow(g, 0, 0, 120, C.cyan, 0.14 + 0.6 * beats.I);
    const face = g.createRadialGradient(0, -14, 6, 0, 0, r);
    face.addColorStop(0, '#123047');
    face.addColorStop(1, '#050c16');
    g.fillStyle = face;
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fill();
    g.strokeStyle = C.cyan;
    g.lineWidth = 2.4;
    g.stroke();
    g.strokeStyle = 'rgba(0, 240, 255, .2)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(0, 0, r - 11, from, to);
    g.stroke();
    g.strokeStyle = C.cyan;
    g.beginPath();
    g.arc(0, 0, r - 11, from, turn(Math.max(0, needle)));
    g.stroke();
    for (let value = 0; value <= 40; value += 5) {
      const a = turn(value), big = value % 10 === 0;
      g.strokeStyle = big ? '#c9f8fd' : '#4f8fa3';
      g.lineWidth = big ? 2 : 1.2;
      g.beginPath();
      g.moveTo(Math.cos(a) * (r - 17), Math.sin(a) * (r - 17));
      g.lineTo(Math.cos(a) * (r - (big ? 25 : 22)), Math.sin(a) * (r - (big ? 25 : 22)));
      g.stroke();
    }
    const a = turn(Math.max(-1, needle));
    g.globalAlpha = own * (1 - 0.8 * unknown);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-Math.cos(a) * 9, -Math.sin(a) * 9);
    g.lineTo(Math.cos(a) * (r - 20), Math.sin(a) * (r - 20));
    g.stroke();
    g.fillStyle = C.cyan;
    g.beginPath();
    g.arc(0, 0, 5, 0, 7);
    g.fill();
    word(g, this.range < 1 ? 'mA' : 'A', 0, 34, { size: 15, family: 'sans', color: '#8fd6e2', align: 'center' });
    g.globalAlpha = own * unknown;
    if (unknown > 0) word(g, '?', 0, 19, { size: 56 + 4 * Math.sin(time * 5), weight: 700, color: '#ffffff', align: 'center' });
    // Düşünme süresi: halka boşalır.
    if (timer > 0) {
      g.globalAlpha = own;
      g.strokeStyle = HUE.V;
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(0, 0, r + 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * timer);
      g.stroke();
    }
    g.globalAlpha = own;
    g.restore();
  }

  bulb(g) {
    const { lamp } = this;
    g.save();
    g.translate(this.width / 2, -4);
    glow(g, 0, -8, 460, '#ffc46b', lamp * 0.34);
    glow(g, 0, -8, 170, '#ffd88a', lamp * 0.5);
    const glass = g.createRadialGradient(0, -12, 3, 0, -8, 56);
    glass.addColorStop(0, blend('#0b1c2a', '#fff6d8', lamp));
    glass.addColorStop(0.45, blend('#081624', '#ffd77a', lamp * 0.92));
    glass.addColorStop(1, blend('#07131f', '#a8641c', lamp * 0.9));
    g.fillStyle = glass;
    g.strokeStyle = blend('#39c7d6', '#ffe9bd', lamp);
    g.lineWidth = 2.6;
    g.beginPath();
    g.arc(0, -8, 52, Math.PI * 0.69, Math.PI * 0.31);
    g.quadraticCurveTo(20, 46, 19, 56);
    g.lineTo(-19, 56);
    g.quadraticCurveTo(-20, 46, -30.5, 34.5);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = blend('#4f8fa3', '#ffffff', lamp);
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(-9, 56);
    g.lineTo(-15, -4);
    for (let i = 0; i <= 8; i++) g.lineTo(-15 + (30 * i) / 8, -8 - (i % 2 ? 11 : 0));
    g.lineTo(9, 56);
    g.stroke();
    glow(g, 0, -12, 40, '#fff6da', lamp * 0.8);
    g.fillStyle = '#1b3348';
    g.strokeStyle = '#4f8fa3';
    g.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.roundRect(-19 + i * 1.5, 57 + i * 7.5, 38 - i * 3, 6, 3);
      g.fill();
      g.stroke();
    }
    g.restore();
  }

  lever(g) {
    const { closed } = this;
    g.save();
    g.translate(0, this.height / 2);
    g.save();
    g.translate(-44, 0);
    g.rotate(-0.62 * (1 - closed));
    const bar = g.createLinearGradient(0, -6, 0, 6);
    bar.addColorStop(0, '#d9f7fb');
    bar.addColorStop(1, '#3d8ea0');
    g.fillStyle = bar;
    g.beginPath();
    g.roundRect(0, -5, 92, 10, 5);
    g.fill();
    g.fillStyle = HUE.V;
    g.beginPath();
    g.roundRect(70, -12, 30, 15, 7);
    g.fill();
    g.restore();
    for (const x of [-44, 44]) {
      g.fillStyle = '#0a1c2b';
      g.strokeStyle = C.cyan;
      g.lineWidth = 2.6;
      g.beginPath();
      g.arc(x, 0, 10, 0, 7);
      g.fill();
      g.stroke();
    }
    g.restore();
  }

  /** Ölçüm kapısı: telin kesitinden geçen her elektronda parlar; yakından bakınca sayar. */
  counter(g, own, detail) {
    const { gate, ring, passed } = this;
    g.save();
    g.globalAlpha = own * gate;
    g.translate(0, -this.height / 2);
    glow(g, 0, 0, (30 + 16 * ring) * (1 - 0.3 * detail), C.cyan, (0.18 + 0.6 * ring) * (1 - 0.5 * detail));
    g.strokeStyle = blend('#3fd0de', '#ffffff', ring);
    g.lineWidth = 2.2 - 1.85 * detail;
    g.beginPath();
    g.ellipse(0, 0, 4, 12.5 - 1.5 * detail, 0, 0, 7);
    g.stroke();
    g.globalAlpha = own * gate * ring * 0.7;
    g.beginPath();
    g.ellipse(0, 0, 4 + 3 * (1 - ring), 12.5 - 1.5 * detail + 5 * (1 - ring), 0, 0, 7);
    g.stroke();
    if (detail > 0.5) {
      g.globalAlpha = own * gate * unit(detail * 2 - 1);
      word(g, String(passed), 0, -15.9, { size: 4.6 + 0.6 * ring, weight: 700, color: '#ffffff', align: 'center' });
      if (this.counted) word(g, this.counted, 0, -13.4, { size: 1.75, family: 'sans', color: '#a9ccd9', align: 'center' });
    }
    g.restore();
  }

  labels(g, own) {
    const { tags, beats, volts, ohms, width: w, height: h, unknown, names, range } = this;
    const near = (value) => number(value, Math.abs(value) >= 100 ? 0 : Math.abs(value - Math.round(value)) < 0.03 ? 0 : Math.abs(value) < 1 ? 2 : 1), small = range < 1;
    const list = [
      ['V', names.V, `${near(volts)} V`, -w / 2 - 50, -2, 'right'],
      ['I', names.I, unknown > 0.5 ? `? ${small ? 'mA' : 'A'}` : `${near(this.amps * (small ? 1000 : 1))} ${small ? 'mA' : 'A'}`, 78, h / 2 + 44, 'left'],
      ['R', names.R, `${near(ohms > 100 ? Math.round(ohms / 10) * 10 : ohms)} Ω`, w / 2 + 38, -2, 'left'],
    ];
    for (const [key, name, value, x, y, align] of list) {
      if (tags[key] <= 0) continue;
      const grow = Math.max(1, 0.8 / this.scale), size = (1 + 0.16 * beats[key]) * grow;
      g.save();
      g.globalAlpha = own * tags[key];
      g.translate(x, y + (key === 'I' ? (grow - 1) * 30 : 0));
      g.scale(size, size);
      word(g, upper(name), 0, -14, { size: 17, color: '#a9c2d0', align, spacing: 1.2 });
      word(g, value, 0, 20, { size: 35, weight: 700, color: HUE[key], align });
      g.restore();
    }
  }
}
