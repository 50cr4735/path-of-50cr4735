// Ekranın üstündeki parçacıklar: kıvılcım, ikili kod, cam kırığı, puan çekirdeği, defne yaprağı.
import { $, raise } from './dom.js';

const COLORS = {
  spark: ['#00f0ff', '#bdf8ff', '#00d2b4', '#ffffff'],
  bit: ['#6ff3f4', '#00d2b4', '#00c8dc'],
  shard: ['#1f5f76', '#00b8c8', '#8af6fa', '#12384d'],
  leaf: ['#4fe3dc', '#00c8b4', '#8af6f0', '#18a7b8'],
};
const CORE = '#6ff3f4', CORE_LOW = '#0b7f92';

let canvas, ctx, last = 0, running = false;
const bits = [];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (low, high) => low + Math.random() * (high - low);
const still = () => document.documentElement.classList.contains('calm');

function resize() {
  const scale = Math.min(devicePixelRatio, 1.5);
  canvas.width = innerWidth * scale;
  canvas.height = innerHeight * scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
}

function hexagon(c, r) {
  c.beginPath();
  for (let i = 0; i < 6; i++) c.lineTo(Math.sin((i * Math.PI) / 3) * r, Math.cos((i * Math.PI) / 3) * r);
  c.closePath();
}

// Çekirdek ve yaprak bir kez resme çizilir, her karede yalnızca resmi basılır. Dönerken basıklaşan bir
// eğriyi her karede yeniden çizmek Intel sürücüsünü çökertiyor, bütün pencerenin grafiği düşüyordu.
// Çizimler 1 birim yarıçaplıdır.
const SHAPES = {
  core(c) {
    c.fillStyle = CORE_LOW;
    hexagon(c, 1); c.fill();
    c.strokeStyle = CORE;
    c.lineWidth = 0.2;
    c.stroke();
    c.fillStyle = '#eaffff';
    hexagon(c, 0.42); c.fill();
  },
  leaf(c, color) {
    c.beginPath();
    c.moveTo(-1, 0);
    c.quadraticCurveTo(0, -0.66, 1, 0);
    c.quadraticCurveTo(0, 0.66, -1, 0);
    c.fillStyle = `${color}44`;
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 0.14;
    c.stroke();
    c.beginPath(); c.moveTo(-1, 0); c.lineTo(0.7, 0); c.stroke();
  },
};
const UNIT = 24, EDGE = 30;
const stamps = {};

/** Parçanın hazır resmi. İşlemcide çizilir, ekran kartı sıfırlansa da kaybolmaz. */
function stamp(kind, color) {
  const canvas = new OffscreenCanvas(EDGE * 2, EDGE * 2), c = canvas.getContext('2d', { willReadFrequently: true });
  c.translate(EDGE, EDGE);
  c.scale(UNIT, UNIT);
  SHAPES[kind](c, color);
  return canvas.transferToImageBitmap();
}

function press({ kind, color, size }) {
  const r = (size * EDGE) / UNIT;
  ctx.drawImage((stamps[kind + color] ??= stamp(kind, color)), -r, -r, r * 2, r * 2);
}

const DRAW = {
  core(bit) {
    // Yatay ölçek altıgene dönüş verir.
    ctx.scale(Math.max(0.16, Math.abs(Math.cos(bit.spin * 2))), 1);
    press(bit);
  },
  leaf(bit) {
    ctx.rotate(bit.spin);
    ctx.scale(1, 0.3 + 0.7 * Math.abs(Math.cos(bit.spin * 1.7)));
    press(bit);
  },
  spark(bit) {
    ctx.rotate(Math.atan2(bit.vy, bit.vx));
    ctx.fillStyle = bit.color;
    ctx.fillRect(-bit.size * 1.8, -bit.size * 0.17, bit.size * 3.6, bit.size * 0.34);
  },
  bit(bit) {
    ctx.fillStyle = bit.color;
    ctx.font = `600 ${bit.size * 2.6}px Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(bit.turn > 0 ? '1' : '0', 0, bit.size);
  },
  shard(bit) {
    ctx.rotate(bit.spin);
    ctx.fillStyle = bit.color;
    ctx.beginPath();
    ctx.moveTo(-bit.size, -bit.size * 0.5); ctx.lineTo(bit.size * 0.8, -bit.size * 0.8);
    ctx.lineTo(bit.size * 0.5, bit.size); ctx.closePath(); ctx.fill();
  },
};

function frame(now) {
  const dt = Math.min(0.04, (now - last) / 1000);
  last = now;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  for (let i = bits.length - 1; i >= 0; i--) {
    const bit = bits[i];
    bit.age += dt;
    if (bit.age < 0) continue;
    if (bit.age > bit.life || bit.y > innerHeight + 40) { bits.splice(i, 1); continue; }
    if (bit.target) {
      // Çekirdekler önce saçılır, sonra hedefe (puan sayacına) uçar.
      const pull = Math.max(0, bit.age / bit.life - 0.35) / 0.65;
      bit.x += bit.vx * dt * (1 - pull);
      bit.y += bit.vy * dt * (1 - pull);
      bit.x += (bit.target.x - bit.x) * pull ** 3;
      bit.y += (bit.target.y - bit.y) * pull ** 3;
      bit.vy += 500 * dt;
    } else {
      bit.vy += bit.gravity * dt;
      bit.vx *= 1 - bit.drag * dt;
      bit.vy *= 1 - bit.drag * dt;
      bit.x += (bit.vx + Math.sin(bit.age * bit.sway + bit.phase) * bit.drift) * dt;
      bit.y += bit.vy * dt;
    }
    bit.spin += bit.turn * dt;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (bit.life - bit.age) * (bit.target ? 8 : 2.5)) * bit.alpha;
    ctx.translate(bit.x, bit.y);
    DRAW[bit.kind](bit);
    ctx.restore();
  }
  running = bits.length > 0;
  if (running) requestAnimationFrame(frame);
  else ctx.clearRect(0, 0, innerWidth, innerHeight);
}

function add(kind, x, y, values) {
  bits.push({
    kind, x, y, vx: 0, vy: 0, age: 0, life: 1, size: 5, gravity: 600, drag: 0.6, alpha: 1,
    sway: 0, drift: 0, phase: between(0, 6), spin: between(0, 6), turn: between(-6, 6),
    color: COLORS[kind] && pick(COLORS[kind]), ...values,
  });
}

function start() {
  if (!canvas) {
    canvas = $('#fx');
    ctx = canvas.getContext('2d');
    resize();
    addEventListener('resize', resize);
    // Ekran kartı sıfırlanınca tuvalin ölçeği de sıfırlanır.
    canvas.addEventListener('contextrestored', resize);
  }
  raise(canvas);
  if (running) return;
  running = true;
  last = performance.now();
  requestAnimationFrame(frame);
}

const center = (node) => {
  const box = node.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
};

/** Bir noktadan ya da öğenin ortasından her yöne saçılma. kind: spark, bit, shard */
export function burst(from, kind = 'spark', count = 18, power = 320) {
  if (still()) return;
  const { x, y } = from instanceof Element ? center(from) : from;
  const light = kind === 'bit';
  start();
  for (let i = 0; i < count; i++) {
    const angle = between(0, Math.PI * 2), speed = between(0.35, 1) * power;
    add(kind, x, y, {
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - power * (light ? 0.2 : 0.45),
      life: between(0.5, 1.1), size: light ? between(3.5, 6) : between(3, 8),
      gravity: light ? 60 : 600, drag: light ? 2.4 : 0.8, alpha: light ? 0.85 : 1,
    });
  }
}

/** Puan çekirdekleri `from` öğesinden saçılıp `to` öğesine uçar. */
export function cores(from, to, count = 12) {
  if (still()) return;
  const { x, y } = center(from);
  start();
  for (let i = 0; i < count; i++) {
    add('core', x + between(-20, 20), y, {
      vx: between(-240, 240), vy: between(-420, -160), age: -i * 0.035,
      life: between(0.95, 1.25), size: between(7, 11), target: center(to), turn: between(4, 9),
    });
  }
}

/** Yukarıdan süzülen neon defne yaprakları. */
export function leaves(count = 70) {
  if (still()) return;
  start();
  for (let i = 0; i < count; i++) {
    add('leaf', between(0, innerWidth), between(-60, -20), {
      vy: between(60, 150), gravity: 24, drag: 0.1, sway: between(1.2, 2.6), drift: between(30, 90),
      age: -between(0, 2.4), life: between(5, 8), size: between(7, 14), turn: between(-2.4, 2.4),
    });
  }
}
