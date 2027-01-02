// Manzara katmanları: gök, tepeler, deniz, toprak, ağaçlar, evler, oda. Film bunları üst üste koyarak derse uygun yeri kurar.
// Hepsi gece görünümündedir: zemin lacivert göğün ya da duvarın kendisidir, katmanlar koyu ve sakindir.
import { randomFrom } from '../random.js';
import { lerp, unit } from '../video/look.js';
import { blend, fade, tone } from './draw.js';
import { Node } from './node.js';

/** Kamera gezebilsin diye resmin dışına da taşan alan. */
const LEFT = -300, RIGHT = 1580, BOTTOM = 900;

/** Aynı seçeneklerle bir kez hazırlanan şekiller. */
const kept = new Map();
function once(name, key, make) {
  const id = `${name}${JSON.stringify(key)}`;
  if (!kept.has(id)) {
    if (kept.size > 300) kept.clear();
    kept.set(id, make());
  }
  return kept.get(id);
}

function fall(g, top, bottom, ...colors) {
  const paint = g.createLinearGradient(0, top, 0, bottom);
  colors.forEach((color, i) => paint.addColorStop(i / (colors.length - 1), color));
  return paint;
}

const fill = (g, color, path) => { g.fillStyle = color; g.fill(path); };
const line = (g, color, thick, path) => { g.strokeStyle = color; g.lineWidth = thick; g.lineCap = g.lineJoin = 'round'; g.stroke(path); };
const disc = (path, x, y, r) => { path.moveTo(x + r, y); path.arc(x, y, r, 0, 7); };

/** Suyun yüzeyi: arkadaki deniz ile öndeki su aynı dalgayı çizer. */
const wave = (x, t, k = 0) => Math.sin(x / 61 + t * 1.25 + k) * 4 + Math.sin(x / 25 - t * 0.9 + k * 2) * 1.7;
function surface(t, y, { from = LEFT, to = RIGHT, k = 0, bottom = 0 } = {}) {
  const path = new Path2D();
  for (let x = from; x < to; x += 10) path.lineTo(x, y + wave(x, t, k));
  path.lineTo(to, y + wave(to, t, k));
  if (!bottom) return path;
  path.lineTo(to, bottom);
  path.lineTo(from, bottom);
  path.closePath();
  return path;
}

function sky(g, { time: t }, { stars = 70, moon = null, glow = '', horizon = 420, clouds = 0, seed = 1 } = {}) {
  if (glow) {
    g.fillStyle = fall(g, horizon - 300, horizon, fade(glow, 0), fade(glow, 0.3));
    g.fillRect(LEFT, horizon - 300, RIGHT - LEFT, BOTTOM - horizon + 300);
  }
  const own = g.globalAlpha;
  for (const [i, { x, y, r, pace }] of once('stars', [stars, seed], () => { const random = randomFrom(seed * 97 + 5); return Array.from({ length: stars }, () => ({ x: lerp(LEFT, RIGHT, random()), y: random() ** 1.4 * 330, r: 0.6 + random() * 1, pace: random() })); }).entries()) {
    const path = new Path2D();
    disc(path, x, y, r);
    g.globalAlpha = own * (0.18 + 0.4 * pace + 0.1 * Math.sin(t * (0.6 + pace) + i));
    fill(g, '#cfe6f5', path);
  }
  g.globalAlpha = own;
  if (moon) {
    const [x, y, r = 30] = moon, halo = g.createRadialGradient(x, y, 0, x, y, r * 4.3), body = new Path2D(), spots = new Path2D(), light = new Path2D();
    halo.addColorStop(0, 'rgba(207, 232, 247, .3)');
    halo.addColorStop(1, 'rgba(207, 232, 247, 0)');
    disc(light, x, y, r * 4.3);
    fill(g, halo, light);
    disc(body, x, y, r);
    fill(g, '#dcebf4', body);
    for (const [dx, dy, k] of [[-0.32, -0.24, 0.2], [0.32, 0.3, 0.14], [0.1, -0.52, 0.1]]) disc(spots, x + dx * r, y + dy * r, k * r);
    fill(g, '#bccfdc', spots);
  }
  for (const { x, y, k, parts } of once('clouds', [clouds, seed], () => { const random = randomFrom(seed * 31 + 9); return Array.from({ length: clouds }, (_, i) => ({ x: lerp(LEFT, RIGHT, (i + random() * 0.7) / clouds), y: 60 + random() * 130, k: 0.7 + random() * 0.8, parts: Array.from({ length: 5 }, (_, n) => [(n - 2) * 34, -4 - random() * 17 * (2.4 - Math.abs(n - 2)), 20 + random() * 8]) })); })) {
    const path = new Path2D(), at = LEFT + ((x - LEFT + t * 5 * k) % (RIGHT - LEFT));
    for (const [dx, dy, r] of parts) disc(path, at + dx * k, y + dy * k, r * k);
    path.roundRect(at - 92 * k, y - 20 * k, 184 * k, 46 * k, 20 * k);
    fill(g, 'rgba(62, 92, 122, .28)', path);
  }
}

/** `y`: eteği, `high`: boyu. `sharp`: kayalık dağ; `snow`: karlı doruklar. */
function hills(g, { y = 430, high = 90, color = '#0e2638', seed = 1, sharp = false, snow = false } = {}) {
  const { body, caps, shade } = once('hills', [y, high, seed, sharp], () => {
    const random = randomFrom(seed * 53 + 3), made = { body: new Path2D(), caps: new Path2D(), shade: new Path2D() };
    made.body.moveTo(LEFT, BOTTOM);
    if (!sharp) {
      const [a, b] = [random() * 900, random() * 900], wide = 210 + random() * 90;
      for (let x = LEFT; x <= RIGHT; x += 16) made.body.lineTo(x, y - high * (0.52 + 0.33 * Math.sin((x + a) / wide) + 0.15 * Math.sin((x + b) / (wide * 0.37))));
    } else {
      let x = LEFT - 60;
      while (x < RIGHT + 200) {
        const wide = high * (0.9 + random() * 0.7), tall = high * (0.55 + random() * 0.45), px = x + wide * (0.42 + random() * 0.16), py = y - tall, foot = x + wide;
        made.body.lineTo(x, y - high * 0.12);
        made.body.lineTo(px, py);
        const cut = 0.3, l = lerp(px, x, cut), r = lerp(px, foot, cut), low = lerp(py, y, cut);
        made.caps.addPath(new Path2D(`M${px} ${py}L${r} ${low}L${lerp(px, r, 0.55)} ${low - tall * 0.06}L${px} ${low + tall * 0.05}L${lerp(px, l, 0.5)} ${low - tall * 0.07}L${l} ${low}Z`));
        made.shade.addPath(new Path2D(`M${px} ${py}L${foot} ${y - high * 0.12}L${foot} ${BOTTOM}L${px - wide * 0.06} ${BOTTOM}L${px + wide * 0.08} ${lerp(py, y, 0.5)}Z`));
        x = foot;
      }
    }
    made.body.lineTo(RIGHT, BOTTOM);
    return made;
  });
  fill(g, fall(g, y - high, y + 40, blend(color, '#9fc4dc', 0.1), tone(color, '#0e2638')), body);
  if (sharp) fill(g, 'rgba(2, 8, 16, .28)', shade);
  if (snow) fill(g, 'rgba(206, 226, 240, .5)', caps);
}

/** `y`: yüzey, `floor`: dibin yüksekliği (0: dip görünmez). */
function sea(g, { time: t }, { y = 335, floor = 592, color = '#15608c', rays = true } = {}) {
  const base = tone(color, '#15608c'), own = g.globalAlpha;
  fill(g, fade(blend(base, '#5fb4dd', 0.18), 0.6), surface(t, y - 5, { k: 1.7, bottom: BOTTOM }));
  fill(g, fall(g, y, 640, base, blend(base, '#051523', 0.5), '#051523'), surface(t, y, { bottom: BOTTOM }));
  if (rays) for (let i = 0; i < 6; i++) {
    const x = -60 + i * 262, s = Math.sin(t * 0.22 + i * 1.9) * 30, high = (floor || 640) - y;
    g.globalAlpha = own * (0.55 + 0.35 * Math.sin(t * 0.5 + i * 2.3));
    fill(g, fall(g, y + 6, y + high * 1.05, 'rgba(159, 227, 255, .2)', 'rgba(159, 227, 255, 0)'), new Path2D(`M${x + s} ${y + 6}l${47 + i * 6} 0l${-80 + s} ${high}l${-127 - i * 5} 0Z`));
  }
  g.globalAlpha = own;
  if (floor) fill(g, fall(g, floor - 14, 650, '#4b7d8c', '#163646'), new Path2D(`M${LEFT} ${floor + 9}C130 ${floor - 15} 330 ${floor + 17} 640 ${floor}S1130 ${floor - 7} ${RIGHT} ${floor + 11}V${BOTTOM}H${LEFT}Z`));
  for (const { x, go, pace, r } of once('motes', [], () => { const random = randomFrom(77); return Array.from({ length: 30 }, () => ({ x: lerp(LEFT, RIGHT, random()), go: random(), pace: 0.03 + random() * 0.05, r: 1 + random() * 2 })); })) {
    const p = (go + t * pace) % 1, path = new Path2D();
    path.arc(x + Math.sin(t + x) * 5, lerp(floor || 640, y + 12, p), r, 0, 7);
    line(g, `rgba(169, 228, 251, ${0.4 * Math.sin(p * Math.PI)})`, 0.9, path);
  }
}

const GROUND = { grass: '#234f38', sand: '#5f5039', snow: '#5d7385', earth: '#5a412e', road: '#2a3541', stone: '#4a5661' };
/** Üstünde durulan yer. `y`: üst kenarı. */
function ground(g, { y = 480, kind = 'grass', color = '', seed = 1 } = {}) {
  const base = tone(color || GROUND[kind] || kind, GROUND.grass), { edge, bits } = once('ground', [y, kind, seed], () => {
    const random = randomFrom(seed * 71 + 2), flat = kind === 'road' || kind === 'stone', made = { edge: new Path2D(), bits: new Path2D() };
    const top = (x) => (flat ? y : y + Math.sin(x / 190 + seed) * 5 + Math.sin(x / 73) * 2);
    for (let x = LEFT; x <= RIGHT; x += 20) made.edge.lineTo(x, top(x));
    for (let i = 0; i < (kind === 'road' ? 0 : 150); i++) {
      const x = lerp(LEFT, RIGHT, random()), deep = random() ** 1.5, at = top(x) + deep * (640 - y);
      if (kind === 'grass') { const tall = 5 + deep * 9 + random() * 4; made.bits.addPath(new Path2D(`M${x - 4} ${at}q-1 ${-tall * 0.6} -4 ${-tall * 0.8}M${x} ${at}v${-tall}M${x + 4} ${at}q1 ${-tall * 0.6} 4 ${-tall * 0.8}`)); } else { const r = 1 + deep * 3 + random() * 1.5; made.bits.moveTo(x + r, at + 4); made.bits.ellipse(x, at + 4, r * 1.5, r * 0.8, 0, 0, 7); }
    }
    return made;
  });
  const body = new Path2D(edge);
  body.lineTo(RIGHT, BOTTOM);
  body.lineTo(LEFT, BOTTOM);
  body.closePath();
  fill(g, fall(g, y, 645, blend(base, '#dff2ff', 0.1), base, blend(base, '#03080f', 0.62)), body);
  line(g, fade(blend(base, '#dff2ff', 0.45), 0.7), 2.4, edge);
  if (kind === 'grass') line(g, fade(blend(base, '#bfe6a0', 0.3), 0.5), 1.6, bits);
  else fill(g, fade(blend(base, kind === 'snow' ? '#ffffff' : '#02060b', 0.4), 0.45), bits);
  if (kind === 'road') {
    g.fillStyle = 'rgba(226, 232, 238, .5)';
    for (let x = LEFT; x < RIGHT; x += 120) g.fillRect(x, y + (632 - y) * 0.46, 62, 6);
  }
}

/** Ağaçlar: `round` yapraklı, `fir` çam. */
function trees(g, { y = 480, count = 9, high = 130, color = '#1c4434', kind = 'round', from = -260, to = 1540, seed = 1 } = {}) {
  const base = tone(color, '#1c4434');
  for (const { trunk, dark, light } of once('trees', [y, count, high, kind, from, to, seed], () => {
    const random = randomFrom(seed * 41 + 7);
    return Array.from({ length: count }, (_, i) => {
      const x = lerp(from, to, (i + 0.15 + random() * 0.7) / count), h = high * (0.72 + random() * 0.4), made = { trunk: new Path2D(`M${x - h * 0.035} ${y + 6}L${x - h * 0.02} ${y - h * 0.5}H${x + h * 0.02}L${x + h * 0.035} ${y + 6}Z`), dark: new Path2D(), light: new Path2D() };
      if (kind === 'fir') for (let n = 0; n < 4; n++) {
        const w = h * (0.27 - n * 0.055), b = y - h * (0.12 + n * 0.2), t = b - h * 0.34;
        made.dark.addPath(new Path2D(`M${x} ${t}L${x + w} ${b}Q${x} ${b + h * 0.05} ${x - w} ${b}Z`));
        made.light.addPath(new Path2D(`M${x} ${t}L${x - w * 0.15} ${b}Q${x - w * 0.6} ${b} ${x - w} ${b}Z`));
      } else for (const [dx, dy, r] of [[-0.17, 0.5, 0.17], [0.17, 0.52, 0.17], [0, 0.66, 0.22], [-0.1, 0.78, 0.15], [0.11, 0.8, 0.14]]) {
        disc(made.dark, x + dx * h, y - dy * h, r * h);
        disc(made.light, x + dx * h - r * h * 0.28, y - dy * h - r * h * 0.26, r * h * 0.55);
      }
      return made;
    });
  })) {
    fill(g, blend('#3a2a20', base, 0.25), trunk);
    fill(g, fall(g, y - high, y, blend(base, '#8fd0a0', 0.14), blend(base, '#02080c', 0.2)), dark);
    fill(g, fade(blend(base, '#a8e0b0', 0.3), 0.35), light);
  }
}

/** Evler ve ışıklı pencereler. `kind`: 'city' yüksek yapılar, 'old' çatılı evler. */
function town(g, { y = 480, high = 220, color = '#16283a', kind = 'city', lights = 0.35, from = LEFT, to = RIGHT, seed = 1 } = {}) {
  const base = tone(color, '#16283a'), old = kind === 'old', made = once('town', [y, high, kind, lights, from, to, seed], () => {
    const random = randomFrom(seed * 67 + 11), out = { walls: [new Path2D(), new Path2D()], roofs: new Path2D(), dark: new Path2D(), lit: new Path2D() };
    for (let x = from, i = 0; x < to; i++) {
      const w = (old ? 74 : 62) + random() * (old ? 46 : 70), h = high * (old ? 0.36 + random() * 0.3 : 0.34 + random() ** 1.5 * 0.66), top = y - h;
      out.walls[i % 2].rect(x, top, w, h + 8);
      if (old) out.roofs.addPath(new Path2D(`M${x - 7} ${top}L${x + w / 2} ${top - w * (0.42 + random() * 0.22)}L${x + w + 7} ${top}Z`));
      else if (random() < 0.35) out.walls[i % 2].rect(x + w * 0.44, top - 26, 4, 26);
      const columns = Math.max(2, Math.floor((w - 14) / 20)), pitch = (w - 14) / columns, rows = Math.floor((h - 16) / (old ? 34 : 25));
      for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) (random() < lights ? out.lit : out.dark).rect(x + 7 + pitch * c + pitch * 0.22, top + 13 + r * (old ? 34 : 25), pitch * 0.56, old ? 17 : 12);
      x += w + (old ? 6 + random() * 16 : random() * 10);
    }
    return out;
  });
  fill(g, fall(g, y - high, y, blend(base, '#8fb4cf', 0.16), blend(base, '#02060b', 0.25)), made.walls[0]);
  fill(g, fall(g, y - high, y, blend(base, '#8fb4cf', 0.07), blend(base, '#02060b', 0.4)), made.walls[1]);
  if (old) fill(g, blend(blend(base, '#7c3a2c', 0.45), '#02060b', 0.1), made.roofs);
  fill(g, 'rgba(3, 9, 16, .5)', made.dark);
  fill(g, 'rgba(255, 207, 122, .8)', made.lit);
}

/** İç mekân: duvar, süpürgelik, döşeme; `window: [sol, üst, en, boy]`, `lamp: [x, y]` tavandan sarkar. */
function room(g, { floor = 510, wall = '#12283a', boards = '#3a2b22', window: hole = null, lamp = null, shelf = null } = {}) {
  const tint = tone(wall, '#12283a'), wood = tone(boards, '#3a2b22');
  g.fillStyle = fall(g, 0, floor, fade(tint, 0.55), fade(blend(tint, '#7fb0cc', 0.1), 0.85));
  g.fillRect(LEFT, -200, RIGHT - LEFT, floor + 200);
  g.fillStyle = fall(g, floor, 645, blend(wood, '#ffe2b8', 0.08), blend(wood, '#03070c', 0.55));
  g.fillRect(LEFT, floor, RIGHT - LEFT, BOTTOM - floor);
  const seams = new Path2D();
  for (let i = -14; i <= 14; i++) { seams.moveTo(640 + i * 92, floor + 10); seams.lineTo(640 + i * 150, BOTTOM); }
  line(g, 'rgba(3, 7, 12, .35)', 2, seams);
  g.fillStyle = blend(tint, '#9fc4dc', 0.2);
  g.fillRect(LEFT, floor - 9, RIGHT - LEFT, 13);
  if (hole) {
    const [x, y, w, h] = hole, pane = new Path2D(), bars = new Path2D(), stars = new Path2D();
    pane.rect(x, y, w, h);
    fill(g, fall(g, y, y + h, '#0a1a33', '#1d4468'), pane);
    for (const [a, b] of [[0.16, 0.2], [0.36, 0.5], [0.62, 0.16], [0.84, 0.42], [0.24, 0.76], [0.72, 0.68]]) disc(stars, x + w * a, y + h * b, 1.5);
    fill(g, 'rgba(220, 238, 250, .75)', stars);
    bars.rect(x, y, w, h);
    bars.moveTo(x + w / 2, y);
    bars.lineTo(x + w / 2, y + h);
    bars.moveTo(x, y + h * 0.5);
    bars.lineTo(x + w, y + h * 0.5);
    line(g, blend(tint, '#c9dbe6', 0.34), 7, bars);
    g.fillStyle = blend(tint, '#c9dbe6', 0.42);
    g.fillRect(x - 12, y + h + 3, w + 24, 9);
  }
  if (shelf) {
    const [x, y, w] = shelf;
    once('shelf', shelf, () => { const random = randomFrom(Math.round(x + y)), list = []; for (let at = x + 8; at < x + w - 20;) { const wide = 11 + random() * 11, tall = 40 + random() * 26; list.push([at, wide, tall, ['#7c4a46', '#3f6478', '#6f6440', '#4c6650', '#5f5178'][Math.floor(random() * 5)]]); at += wide + (random() < 0.15 ? 20 : 2); } return list; })
      .forEach(([at, wide, tall, color]) => { g.fillStyle = color; g.fillRect(at, y - tall, wide, tall); g.fillStyle = 'rgba(255, 255, 255, .14)'; g.fillRect(at, y - tall + 8, wide, 4); });
    g.fillStyle = blend(wood, '#ffe2b8', 0.16);
    g.fillRect(x, y, w, 9);
  }
  if (lamp) {
    const [x, y] = lamp, cone = new Path2D(`M${x - 24} ${y}L${x - 250} ${floor + 70}H${x + 250}L${x + 24} ${y}Z`), cord = new Path2D(`M${x} -200V${y - 24}`);
    fill(g, fall(g, y, floor + 70, 'rgba(255, 214, 140, .2)', 'rgba(255, 214, 140, .02)'), cone);
    line(g, '#31475a', 3, cord);
    fill(g, '#54697b', new Path2D(`M${x - 34} ${y}Q${x - 28} ${y - 30} ${x} ${y - 32}Q${x + 28} ${y - 30} ${x + 34} ${y}Z`));
    fill(g, '#ffe2a6', new Path2D(`M${x - 15} ${y}a15 11 0 0 0 30 0Z`));
  }
}

/** Masa ya da tezgâh: `y` üst yüzeyi. Uçları resmin içindeyse ayakları görünür. */
function table(g, { y = 500, color = '#5b4231', from = LEFT, to = RIGHT } = {}) {
  const base = tone(color, '#5b4231'), w = to - from, whole = w > 1100;
  g.fillStyle = fall(g, y + 20, 645, blend(base, '#03070c', 0.25), blend(base, '#03070c', 0.7));
  if (whole) g.fillRect(from + 14, y + 20, w - 28, BOTTOM - y);
  else {
    g.fillRect(from + 22, y + 20, w - 44, 26);
    for (const x of [from + 30, to - 52]) g.fillRect(x, y + 20, 22, 640 - y);
  }
  g.fillStyle = fall(g, y, y + 24, blend(base, '#ffe6c4', 0.3), base);
  g.fillRect(from, y, w, 24);
  g.fillStyle = 'rgba(2, 6, 10, .35)';
  g.fillRect(from + 14, y + 24, w - 28, 8);
}

/** Canlının içi: ağır ağır yüzen yumuşak hücreler. */
function tissue(g, { time: t }, { color = '#6b2740', count = 26, seed = 1 } = {}) {
  const base = tone(color, '#6b2740');
  g.fillStyle = fall(g, -50, 650, fade(blend(base, '#02060b', 0.4), 0.6), fade(base, 0.5));
  g.fillRect(LEFT, -200, RIGHT - LEFT, BOTTOM + 200);
  for (const { x, y, r, go } of once('tissue', [count, seed], () => { const random = randomFrom(seed * 83 + 1); return Array.from({ length: count }, () => ({ x: lerp(LEFT, RIGHT, random()), y: lerp(-20, 640, random()), r: 46 + random() * 64, go: random() * 6 })); })) {
    const a = x + Math.sin(t * 0.2 + go) * 12, b = y + Math.cos(t * 0.17 + go) * 10, cell = new Path2D(), core = new Path2D();
    cell.ellipse(a, b, r * 1.15, r, go, 0, 7);
    core.ellipse(a + r * 0.14, b, r * 0.3, r * 0.26, go, 0, 7);
    fill(g, fade(blend(base, '#ffb9a8', 0.16), 0.3), cell);
    line(g, fade(blend(base, '#ffb9a8', 0.4), 0.26), 2.5, cell);
    fill(g, fade(blend(base, '#02060b', 0.35), 0.4), core);
  }
}

/** Yerin altı: `y` den aşağıya katmanlar. */
function layers(g, { y = 300, colors = ['#4a3526', '#5d4630', '#3e4650', '#2c333d'], seed = 1 } = {}) {
  const each = (640 - y) / colors.length;
  colors.forEach((color, i) => {
    const base = tone(color, '#4a3526'), top = y + each * i, { body, edge, stones } = once('layers', [y, colors.length, i, seed], () => {
      const random = randomFrom(seed * 19 + i), made = { body: new Path2D(), edge: new Path2D(), stones: new Path2D() }, shift = random() * 500;
      for (let x = LEFT; x <= RIGHT; x += 20) made.edge.lineTo(x, top + Math.sin((x + shift) / 160) * each * 0.09 + Math.sin((x + shift) / 57) * each * 0.03);
      made.body.addPath(made.edge);
      made.body.lineTo(RIGHT, BOTTOM);
      made.body.lineTo(LEFT, BOTTOM);
      for (let n = 0; n < 34; n++) { const x = lerp(LEFT, RIGHT, random()), b = top + each * (0.25 + random() * 0.6), r = 3 + random() * 8; made.stones.moveTo(x + r, b); made.stones.ellipse(x, b, r, r * 0.66, random() * 3, 0, 7); }
      return made;
    });
    fill(g, fall(g, top, top + each, blend(base, '#ffe9cf', 0.08), blend(base, '#02060b', 0.2)), body);
    fill(g, fade(blend(base, '#ffe9cf', 0.22), 0.4), stones);
    line(g, fade(blend(base, '#ffe9cf', 0.34), 0.6), 2, edge);
  });
}

const needs = (name, draw) => (g, ...rest) => {
  if (typeof g?.createLinearGradient !== 'function') throw new Error(`scenery.${name}(g, ...): the first argument must be the g of stage.backdrop((g, stage) => { ... })`);
  g.save();
  draw(g, ...rest);
  g.restore();
};
/** Zamanla kımıldayanlar sahneyi ikinci sırada ister: sky(g, stage, { ... }). Öbürleri de öyle çağrılabilir. */
const still = (draw) => (g, a, b) => draw(g, typeof a?.look === 'function' ? b : a);
const moving = (draw) => (g, stage, more) => {
  if (!Number.isFinite(stage?.time)) throw new Error('scenery.sky, sea and tissue need the stage as the second argument: scenery.sky(g, stage, { ... })');
  draw(g, stage, more);
};
export const scenery = Object.fromEntries([
  ...Object.entries({ sky, sea, tissue }).map(([name, draw]) => [name, needs(name, moving(draw))]),
  ...Object.entries({ hills, ground, trees, town, room, table, layers }).map(([name, draw]) => [name, needs(name, still(draw))]),
]);

/** Parçaların önündeki saydam su: içindekiler suyun altında görünür. `width` verilmezse bütün resmi kaplar. `y`: yüzey. */
export class Water extends Node {
  constructor({ depth = 0, width = 0, ...more } = {}) {
    super({ x: width ? 640 : 0, y: 335, z: 2, tint: '#3aa3d4', ...more });
    /** Kabın dibi yerinde kalır; `y` değişince su yükselir ya da alçalır. */
    this.foot = depth ? this.y + depth : BOTTOM;
    this.wide = width;
  }

  /** Yüzeyin o andaki yüksekliği. */
  level(x = 640) { return this.y + wave(x, this.stage?.time ?? 0); }

  arrive(g, p) { g.globalAlpha *= unit(p); }

  shine() {}

  draw(g, stage) {
    const { wide, tint } = this, from = wide ? -wide / 2 : LEFT, to = wide ? wide / 2 : RIGHT, bottom = Math.max(1, this.foot - this.y), t = stage.time;
    fill(g, fall(g, 0, bottom, fade(tint, 0.34), fade(blend(tint, '#062338', 0.75), 0.5)), surface(t, 0, { from, to, bottom }));
    line(g, fade(blend(tint, '#dff6ff', 0.62), 0.9), 2.8 + this.lit * 2, surface(t, 0, { from, to }));
  }
}
