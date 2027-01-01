// Yolun iki yanındaki devre kartı: dallanan hatlar, lehim noktaları, çipler ve ekranlar.
// Her yolculuk için hep aynı çizim çıksın diye rastgelelik tohumludur.
import { s } from './dom.js';
import { randomFrom } from './random.js';

/** İki nokta arasında 45° köşeli devre hattı; yukarı doğru çizilir. */
export function link(from, to) {
  const dx = to.x - from.x, rise = from.y - to.y, side = Math.sign(dx);
  const cut = Math.min(Math.abs(dx) / 2, rise * 0.28);
  const flat = Math.abs(dx) - 2 * cut, stem = rise / 2 - cut;
  return `V${from.y - stem}l${side * cut} ${-cut}h${side * flat}l${side * cut} ${-cut}V${to.y}`;
}

const round = Math.round;

function chip(x, y, w, h, random) {
  const legs = [];
  for (let at = 14; at < w - 6; at += 15) legs.push(`M${x + at} ${y}v-9M${x + at} ${y + h}v9`);
  for (let at = 14; at < h - 6; at += 15) legs.push(`M${x} ${y + at}h-9M${x + w} ${y + at}h9`);
  return [
    s('path', { class: 'legs', d: legs.join('') }),
    s('rect', { class: 'chip', x, y, width: w, height: h, rx: 6 }),
    s('text', { class: 'mark', x: x + w / 2, y: y + h / 2 + 5 }, `0x${Math.floor(random() * 0xffff).toString(16).toUpperCase().padStart(4, '0')}`),
  ];
}

function screen(x, y, w, h, random) {
  const rows = [];
  for (let at = 18; at < h - 8; at += 13) {
    const inset = 10 + Math.floor(random() * 3) * 9;
    rows.push(`M${round(x + inset)} ${round(y + at)}h${round((w - inset - 12) * (0.3 + random() * 0.7))}`);
  }
  return [s('rect', { class: 'chip', x, y, width: w, height: h, rx: 6 }), s('path', { class: 'code', d: rows.join('') })];
}

/** `middle`: yolun kapladığı yarı genişlik; devre bunun dışına çizilir. */
export function circuit({ width, height, top, middle, seed }) {
  const random = randomFrom(seed);
  const traces = [], pads = [], parts = [];
  for (const side of [-1, 1]) {
    const at = (x) => width / 2 + side * x;
    for (let y = top; y < height - 60; y += 34 + random() * 46) {
      let x = middle * (0.75 + random() * 0.5), now = y;
      let d = `M${round(at(x))} ${round(now)}`;
      pads.push([at(x), now]);
      const bends = 1 + Math.floor(random() * 3);
      for (let i = 0; i < bends; i++) {
        x += 30 + random() * width * 0.13;
        d += `H${round(at(x))}`;
        const step = (random() < 0.5 ? -1 : 1) * (14 + random() * 40);
        x += Math.abs(step);
        now += step;
        d += `L${round(at(x))} ${round(now)}`;
      }
      x += 20 + random() * width * 0.12;
      traces.push(`${d}H${round(at(x))}`);
      pads.push([at(x), now]);
    }
    for (let y = top + 260 + random() * 300; y < height - 320; y += 420 + random() * 420) {
      const w = 92 + random() * 60, h = 62 + random() * 54;
      const x = at(middle + width * (0.11 + random() * 0.14)) - w / 2;
      if (x < 10 || x + w > width - 10) continue;
      parts.push(...(random() < 0.5 ? chip : screen)(round(x), round(y), round(w), round(h), random));
    }
  }
  return s('svg', { class: 'circuit', width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' },
    s('defs', null, s('linearGradient', { id: 'current', gradientUnits: 'userSpaceOnUse', x1: 0, y1: top, x2: 0, y2: height },
      s('stop', { offset: 0, 'stop-color': '#4ff2f4', 'stop-opacity': 0.5 }), s('stop', { offset: 0.35, 'stop-color': '#12b9c8', 'stop-opacity': 0.27 }),
      s('stop', { offset: 1, 'stop-color': '#1487a0', 'stop-opacity': 0.2 }))),
    s('path', { class: 'lines', d: traces.join('') }),
    s('path', { class: 'pads', d: pads.map(([x, y]) => `M${round(x) - 4} ${round(y)}a4 4 0 1 0 8 0a4 4 0 1 0 -8 0`).join('') }),
    parts);
}
