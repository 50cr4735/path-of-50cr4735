// Ekranın üstündeki parçacıklar: drahmiler, zeytin yaprakları, kıvılcım ve taş tozu.
import { $, raise } from './dom.js';

const COLORS = {
  leaf: ['#8fa03a', '#6f8128', '#b3c25a', '#d9743f'],
  spark: ['#f6c453', '#f2e6cf', '#e98a56'],
  dust: ['#8a7663', '#6b5a4b', '#a8937d'],
  shard: ['#d96b3b', '#1b1512', '#96431f'],
};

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

const DRAW = {
  coin(bit) {
    // Dönen sikke: yatay ölçek dönüşü verir.
    const turn = Math.cos(bit.spin * 2);
    ctx.scale(Math.max(0.12, Math.abs(turn)), 1);
    ctx.fillStyle = '#b97f1f';
    ctx.beginPath(); ctx.arc(0, 1.4, bit.size, 0, 7); ctx.fill();
    ctx.fillStyle = turn > 0 ? '#f6c453' : '#e3ab38';
    ctx.beginPath(); ctx.arc(0, 0, bit.size, 0, 7); ctx.fill();
    ctx.strokeStyle = '#b97f1f';
    ctx.lineWidth = bit.size * 0.14;
    ctx.beginPath(); ctx.arc(0, 0, bit.size * 0.68, 0, 7); ctx.stroke();
    ctx.fillStyle = '#b97f1f';
    ctx.fillRect(-bit.size * 0.3, -bit.size * 0.3, bit.size * 0.6, bit.size * 0.14);
    ctx.fillRect(-bit.size * 0.3, -bit.size * 0.3, bit.size * 0.14, bit.size * 0.6);
    ctx.fillRect(-bit.size * 0.02, -bit.size * 0.02, bit.size * 0.32, bit.size * 0.14);
  },
  leaf(bit) {
    ctx.rotate(bit.spin);
    ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(bit.spin * 1.7)));
    ctx.fillStyle = bit.color;
    ctx.beginPath();
    ctx.moveTo(-bit.size, 0);
    ctx.quadraticCurveTo(0, -bit.size * 0.62, bit.size, 0);
    ctx.quadraticCurveTo(0, bit.size * 0.62, -bit.size, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(27,21,18,.35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-bit.size, 0); ctx.lineTo(bit.size * 0.8, 0); ctx.stroke();
  },
  spark(bit) {
    ctx.rotate(Math.atan2(bit.vy, bit.vx));
    ctx.fillStyle = bit.color;
    ctx.fillRect(-bit.size * 1.6, -bit.size * 0.22, bit.size * 3.2, bit.size * 0.44);
  },
  dust(bit) {
    ctx.fillStyle = bit.color;
    ctx.beginPath(); ctx.arc(0, 0, bit.size, 0, 7); ctx.fill();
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
      // Sikkeler önce saçılır, sonra hedefe (puan sayacına) uçar.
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

/** Bir noktadan ya da öğenin ortasından her yöne saçılma. */
export function burst(from, kind = 'spark', count = 18, power = 320) {
  if (still()) return;
  const { x, y } = from instanceof Element ? center(from) : from;
  start();
  for (let i = 0; i < count; i++) {
    const angle = between(0, Math.PI * 2), speed = between(0.35, 1) * power;
    add(kind, x, y, {
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - power * 0.45,
      life: between(0.5, 1.1), size: kind === 'dust' ? between(1.5, 5) : between(3, 8),
      alpha: kind === 'dust' ? 0.6 : 1, drag: kind === 'dust' ? 3 : 0.8,
    });
  }
}

/** Sikkeler `from` öğesinden saçılıp `to` öğesine uçar. */
export function coins(from, to, count = 12) {
  if (still()) return;
  const { x, y } = center(from);
  start();
  for (let i = 0; i < count; i++) {
    add('coin', x + between(-20, 20), y, {
      vx: between(-240, 240), vy: between(-420, -160), age: -i * 0.035,
      life: between(0.95, 1.25), size: between(7, 11), target: center(to), turn: between(4, 9),
    });
  }
}

/** Yukarıdan süzülen zeytin yaprakları. */
export function leaves(count = 70) {
  if (still()) return;
  start();
  for (let i = 0; i < count; i++) {
    add('leaf', between(0, innerWidth), between(-60, -20), {
      vy: between(60, 150), gravity: 24, drag: 0.1, sway: between(1.2, 2.6), drift: between(30, 90),
      age: -between(0, 2.4), life: between(5, 8), size: between(6, 13), turn: between(-2.4, 2.4),
    });
  }
}
