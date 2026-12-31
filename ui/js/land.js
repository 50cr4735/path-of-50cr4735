// Siyah figürlü vazo resmi gibi manzara: gemi, yunuslar, tepeler, tapınak, zeytinler.
// Hepsi SVG'dir; `land.to({...})` ile ekrana göre belirir ve yer değiştirir.
import { h, s, $ } from './dom.js';
import { DOLPHIN, SHIP, meanderPath, randomFrom, templePaths } from './shapes.js';

export { randomFrom };

const ink = (d, extra) => s('path', { d, class: 'ink', ...extra });
const cut = (d, extra) => s('path', { d, class: 'cut', ...extra });

const dot = (cls, r, [cx, cy]) => s('circle', { class: cls, r, cx, cy });
const box = (size) => `0 0 ${size.join(' ')}`;

export function ship() {
  return s('svg', { class: 'ship', viewBox: box(SHIP.size) },
    s('g', { class: 'hull' },
      s('path', { class: 'cut rope', d: SHIP.ropes }),
      s('path', { class: 'sail', d: SHIP.sail }), s('path', { class: 'sail-line', d: SHIP.sailLines }),
      s('g', { transform: 'translate(133 72) scale(7.2)' }, s('path', { class: 'emblem', d: meanderPath(1) })),
      ink(SHIP.mast + SHIP.hull), cut(SHIP.cuts), dot('bone', 6.5, SHIP.eye), dot('ink', 3, SHIP.eye),
      s('path', { class: 'oars', d: SHIP.oars })));
}

const dolphin = () => s('svg', { class: 'dolphin', viewBox: box(DOLPHIN.size) },
  ink(DOLPHIN.body), ink(DOLPHIN.fin), cut(DOLPHIN.cuts), dot('bone', 2.8, DOLPHIN.eye));

export function temple(columns = 6, width = 400, height = 250) {
  const { fill, cuts } = templePaths(columns, width, height);
  return s('svg', { class: 'temple', viewBox: box([width, height]) }, ink(fill), cut(cuts));
}

/** Zeytin ağacı: kıvrılan gövde, dallar ve tek tek yapraklar. */
export function olive(seed) {
  const random = randomFrom(seed);
  const wood = {}, leafs = [], fruit = [];
  const leaf = (x, y, angle, length) => {
    const tx = x + Math.cos(angle) * length, ty = y + Math.sin(angle) * length;
    const px = -Math.sin(angle) * length * 0.2, py = Math.cos(angle) * length * 0.2;
    const mx = (x + tx) / 2, my = (y + ty) / 2;
    const r = (n) => n.toFixed(1);
    leafs.push(`M${r(x)} ${r(y)}Q${r(mx + px)} ${r(my + py)} ${r(tx)} ${r(ty)}Q${r(mx - px)} ${r(my - py)} ${r(x)} ${r(y)}Z`);
  };
  const grow = (x, y, angle, length, depth) => {
    const turn = angle + (random() - 0.5) * 0.55;
    const x2 = x + Math.cos(turn) * length, y2 = y + Math.sin(turn) * length;
    const cx = x + Math.cos(angle) * length * 0.55, cy = y + Math.sin(angle) * length * 0.55;
    (wood[depth] ??= []).push(`M${x.toFixed(1)} ${y.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`);
    if (depth <= 1) {
      const count = depth === 0 ? 7 : 4;
      for (let i = 1; i <= count; i++) {
        const part = i / count, lx = x + (x2 - x) * part, ly = y + (y2 - y) * part;
        for (const side of [-1, 1]) leaf(lx, ly, turn + side * (0.5 + random() * 0.4), 15 + random() * 9);
        if (random() < 0.05) fruit.push([lx, ly + 5]);
      }
      if (depth === 0) leaf(x2, y2, turn, 20);
    }
    if (depth === 0) return;
    const forks = depth === 4 ? 3 : 2 + (random() < 0.45 ? 1 : 0);
    for (let i = 0; i < forks; i++) {
      grow(x2, y2, turn + (i - (forks - 1) / 2) * (0.62 + random() * 0.3), length * (0.66 + random() * 0.16), depth - 1);
    }
  };
  grow(200, 400, -Math.PI / 2, 104, 4);
  return s('svg', { class: 'olive', viewBox: '0 0 400 400' },
    s('g', { class: 'wood' }, Object.entries(wood).map(([depth, d]) => s('path', { d: d.join(''), 'stroke-width': [2, 4, 8, 14, 26][depth] }))),
    ink('M182 402C190 384 192 366 194 340L206 340C208 366 212 384 224 402Z'),
    ink(leafs.join('')),
    fruit.map(([cx, cy]) => s('circle', { cx, cy, r: 4, class: 'fruit' })));
}

const cypress = (x, base, height) => {
  const w = height * 0.13;
  return `M${x} ${base}V${base - 6}C${x - w * 1.3} ${base - height * 0.12} ${x - w} ${base - height * 0.6} ${x} ${base - height}C${x + w} ${base - height * 0.6} ${x + w * 1.3} ${base - height * 0.12} ${x} ${base - 6}Z`;
};

const hills = () => s('svg', { class: 'hills', viewBox: '0 0 1600 300', preserveAspectRatio: 'none' },
  s('path', { class: 'far', d: 'M0 300V206C120 176 210 118 330 132 430 144 470 196 580 190 700 184 760 96 900 84 1030 74 1090 150 1200 146 1320 142 1430 70 1600 92V300Z' }),
  s('path', { class: 'near', d: 'M0 300V262C160 250 260 214 400 226 560 240 640 276 800 264 960 252 1060 188 1220 176 1380 166 1480 206 1600 190V300Z' }),
  s('path', { class: 'near', d: [[92, 246, 70], [118, 243, 92], [146, 240, 62], [352, 226, 58], [376, 226, 84], [1420, 186, 88], [1452, 192, 66], [1040, 196, 60]].map((c) => cypress(...c)).join('') }));

class Land {
  start() {
    this.node = $('#land');
    this.node.append(
      hills(),
      h('div', { class: 'far-temple' }, temple(6)),
      ship(), dolphin(),
      h('div', { class: 'grove left' }, olive(11)),
      h('div', { class: 'grove right' }, olive(23)),
      s('svg', { class: 'shore', viewBox: '0 0 1600 200', preserveAspectRatio: 'none' },
        ink('M0 34C190 22 370 62 540 138 680 192 900 194 1050 150 1240 84 1420 44 1600 52V200H0Z'),
        cut('M0 44C190 32 366 72 536 147 678 200 902 203 1053 159 1243 93 1422 54 1600 62', { 'vector-effect': 'non-scaling-stroke' })),
    );
    this.x = this.y = this.tx = this.ty = 0;
    addEventListener('pointermove', (event) => {
      this.tx = event.clientX / innerWidth - 0.5;
      this.ty = event.clientY / innerHeight - 0.5;
      if (!this.busy) { this.busy = true; requestAnimationFrame(() => this.follow()); }
    }, { passive: true });
  }

  /** İmleci izleyen hafif derinlik kayması. */
  follow() {
    this.x += (this.tx - this.x) * 0.08;
    this.y += (this.ty - this.y) * 0.08;
    this.node.style.setProperty('--mx', this.x.toFixed(4));
    this.node.style.setProperty('--my', this.y.toFixed(4));
    this.busy = Math.abs(this.tx - this.x) + Math.abs(this.ty - this.y) > 0.002;
    if (this.busy) requestAnimationFrame(() => this.follow());
  }

  /** { sea: 0..1, ship: x (0..1), shore: vh, hills, temple, grove, dolphin } — verilmeyenler gizlenir. */
  to({ sea = 0.75, ship: at, shore = 25, ...shown }) {
    const { style, classList } = this.node;
    style.setProperty('--sea', `${sea * 100}%`);
    // Ekranlar da kıyının yüksekliğini bilir: Sokrates onun üstünde durur.
    document.documentElement.style.setProperty('--shore', `${shore}vh`);
    if (at !== undefined) style.setProperty('--ship', `${at * 100}%`);
    classList.toggle('show-ship', at !== undefined);
    for (const name of ['hills', 'temple', 'grove', 'dolphin']) classList.toggle(`show-${name}`, Boolean(shown[name]));
  }
}

export const land = new Land();
