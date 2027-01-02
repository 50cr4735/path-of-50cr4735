// Şekillerin boyanması: malzemeler, kendiliğinden gölgelenen renkler ve SVG yolu, nokta ya da ölçüyle tarif edilen parçalar.
import { unit } from '../video/look.js';
import { TINT, blend, glow, tone, word } from './draw.js';

/** Malzemeler: sol üstten sağ alta geçen tonlar ve kenar ışığı. */
const MATERIAL = {
  steel: { stops: ['#e9f0f5', '#a9bac7', '#c9d5de', '#6c7f8e'], edge: '#f0f6fa' },
  iron: { stops: ['#8c98a3', '#56626d', '#6f7c87', '#333d47'], edge: '#aab6c0' },
  gold: { stops: ['#fff0b8', '#e3b04b', '#f3cf73', '#94641d'], edge: '#ffeeb0' },
  copper: { stops: ['#f6c6a2', '#c9784a', '#dd956a', '#7b3d1f'], edge: '#f7cfae' },
  wood: { stops: ['#dba565', '#c08a4c', '#b17a3e', '#8a5a2c'], edge: '#eac08a' },
  stone: { stops: ['#a8b0b6', '#7f8990', '#737c84', '#4b545c'], edge: '#bcc5cb' },
  earth: { stops: ['#8a6444', '#6d4c33', '#5d402b', '#3c291c'], edge: '#a37c58' },
  leaf: { stops: ['#9fd86f', '#63ad4b', '#4c9441', '#2b6330'], edge: '#b8e68c' },
  paper: { stops: ['#fbf6e8', '#f0e7d0', '#e8dcc0', '#cdbd99'], edge: '#fffaf0' },
  glass: { stops: ['#e4f6ff8c', '#9fd6f03d', '#bfe6f852', '#5d9dbd66'], edge: '#dff4ff' },
  water: { stops: ['#7fd0f2e0', '#3a9fd0d6', '#2b86b6dc', '#155a86e6'], edge: '#b4e8fb' },
};

const channels = (color) => [1, 3, 5, 7].map((at) => parseInt(color.slice(at, at + 2) || 'ff', 16));
/** Saydamlığı da olan iki rengin arası. */
const between = (from, to, part) => { const a = channels(from), b = channels(to); return `#${a.map((v, i) => Math.round(v + (b[i] - v) * part).toString(16).padStart(2, '0')).join('')}`; };
const SEE = /^#[0-9a-f]{8}$|^rgba|^hsla|\//i;

/** Boyanın dört tonu. `fill`: malzeme, renk ya da yukarıdan aşağıya geçen renkler. Saydam renk olduğu gibi kalır: null. */
export function tones(fill) {
  if (Array.isArray(fill)) return fill.length > 1 ? [0, 1, 2, 3].map((i) => { const at = (i / 3) * (fill.length - 1), k = Math.min(fill.length - 2, Math.floor(at)); return between(hex(fill[k]), hex(fill[k + 1]), at - k); }) : tones(fill[0]);
  if (Object.hasOwn(MATERIAL, fill)) return MATERIAL[fill].stops;
  if (SEE.test(fill)) return null;
  const base = tone(fill, TINT.grey);
  return [blend(base, '#ffffff', 0.2), base, blend(base, '#04101c', 0.14), blend(base, '#04101c', 0.4)];
}
const hex = (color) => (/^#[0-9a-f]{8}$/i.test(color) ? color : tone(color, TINT.grey));

/** Parlayan parçanın ışığının rengi. */
const lamp = (fill) => String(Array.isArray(fill) ? fill[Math.floor(fill.length / 2)] : MATERIAL[fill]?.stops[0] ?? fill).slice(0, 7);
const edgeOf = (fill) => (Array.isArray(fill) ? blend(tone(String(fill[0]).slice(0, 7), TINT.grey), '#ffffff', 0.25) : MATERIAL[fill]?.edge ?? (SEE.test(fill) ? '' : blend(tone(fill, TINT.grey), '#ffffff', 0.34)));

/** `box`: [sol, üst, sağ, alt]. Renk listesi yukarıdan aşağıya, öbürleri çapraz geçer; `round` top gibi ışık alır. */
export function coat(g, fill, [x1, y1, x2, y2], { round = false, stops = tones(fill) } = {}) {
  if (!stops) return String(fill);
  const w = x2 - x1, h = y2 - y1, r = Math.max(w, h) / 2 || 1;
  const paint = round ? g.createRadialGradient(x1 + w * 0.34, y1 + h * 0.28, r * 0.05, x1 + w * 0.42, y1 + h * 0.4, r * 1.35) : Array.isArray(fill) ? g.createLinearGradient(0, y1, 0, y2) : g.createLinearGradient(x1 + w * 0.2, y1, x2 - w * 0.2, y2);
  stops.forEach((color, i) => paint.addColorStop(i / (stops.length - 1), color));
  return paint;
}

// ---- Şekiller ----

const SIZES = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** SVG yolunu [harf, sayılar][] yapar. Yayın bayrakları bitişik yazılabilir. */
function read(d) {
  const out = [];
  for (const [, letter, rest] of String(d).matchAll(/([a-zA-Z])([^a-zA-Z]*(?:e[-+]?\d+[^a-zA-Z]*)*)/g)) {
    const size = SIZES[letter.toUpperCase()];
    if (size === undefined) throw new Error(`a shape: "${letter}" is not a letter of an SVG path in '${String(d).slice(0, 40)}'`);
    const numbers = [], source = rest.replaceAll(',', ' ');
    for (let at = 0; ;) {
      const flag = size === 7 && [3, 4].includes(numbers.length % 7), found = (flag ? /^\s*([01])/ : /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/i).exec(source.slice(at));
      if (!found) { if (source.slice(at).trim()) throw new Error(`a shape: cannot read '${source.slice(at).trim().slice(0, 20)}' in the SVG path '${String(d).slice(0, 40)}'`); break; }
      numbers.push(Number(found[1]));
      at += found[0].length;
    }
    if (size ? !numbers.length || numbers.length % size : numbers.length) throw new Error(`a shape: "${letter}" needs ${size} numbers, it has ${numbers.length}, in the SVG path '${String(d).slice(0, 40)}'`);
    for (let i = 0; i < Math.max(1, numbers.length); i += size || 1) out.push([i && letter === 'M' ? 'L' : i && letter === 'm' ? 'l' : letter, numbers.slice(i, i + size)]);
  }
  if (!out.length || !/m/i.test(out[0][0])) throw new Error(`a shape: an SVG path starts with M, this one is '${String(d).slice(0, 40)}'`);
  return out;
}

const join = (list) => list.map(([letter, numbers]) => letter + numbers.map((n) => Math.round(n * 1000) / 1000).join(' ')).join('');

/** Yolun kabaca kapladığı yer; boyanın geçişi buna göre kurulur. */
function extent(list) {
  const xs = [], ys = [];
  let x = 0, y = 0, sx = 0, sy = 0;
  const put = (a, b) => { xs.push(a); ys.push(b); };
  for (const [letter, n] of list) {
    const up = letter.toUpperCase(), own = letter !== up, ox = own ? x : 0, oy = own ? y : 0;
    if (up === 'Z') { [x, y] = [sx, sy]; continue; }
    if (up === 'H') x = ox + n[0];
    else if (up === 'V') y = oy + n[0];
    else {
      if (up === 'A') { const mx = (x + ox + n[5]) / 2, my = (y + oy + n[6]) / 2, far = Math.hypot(ox + n[5] - x, oy + n[6] - y) / 2, full = far > Math.max(n[0], n[1]) * 0.9; put(mx - (full ? n[0] : far), my - (full ? n[1] : far)); put(mx + (full ? n[0] : far), my + (full ? n[1] : far)); }
      // Eğrinin denetim noktaları biraz dışarıda kalır; yarı yoldaki yer yeter.
      if (up === 'C' || up === 'S' || up === 'Q') for (let i = 0; i < n.length - 2; i += 2) put((ox + n[i] + x) / 2, (oy + n[i + 1] + y) / 2);
      [x, y] = [ox + n.at(-2), oy + n.at(-1)];
    }
    if (up === 'M') [sx, sy] = [x, y];
    put(x, y);
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

const known = new Map();
function kept(key, make) {
  if (!known.has(key)) {
    if (known.size > 800) known.clear();
    known.set(key, make());
  }
  return known.get(key);
}

const KINDS = ['d', 'points', 'circle', 'oval', 'box', 'text', 'parts'];
const four = (value, least, name) => { if (!Array.isArray(value) || value.length < least || value.some((n) => !Number.isFinite(n))) throw new Error(`a shape: ${name} must be ${{ circle: '[x, y, r]', oval: '[x, y, rx, ry]', box: '[left, top, width, height, corner]' }[name]}`); return value; };

/** Parçanın çizgisi ve kapladığı yer: { path, box } */
export function form(part) {
  const { d, points, circle, oval, box } = part;
  if (d) return kept(d, () => ({ path: new Path2D(d), box: extent(read(d)) }));
  if (points) {
    if (!Array.isArray(points) || points.length < 2 || points.some((p) => !Number.isFinite(p?.[0]) || !Number.isFinite(p?.[1]))) throw new Error('a shape: points must be at least two [x, y] pairs');
    return kept(`${part.open ? 'o' : 'c'}${points.join()}`, () => { const text = `M${points.map((p) => p.join(' ')).join('L')}${part.open ? '' : 'Z'}`; return { path: new Path2D(text), box: extent(read(text)) }; });
  }
  const path = new Path2D();
  if (circle) { const [x, y, r] = four(circle, 3, 'circle'); path.arc(x, y, Math.max(0, r), 0, 7); return { path, box: [x - r, y - r, x + r, y + r] }; }
  if (oval) { const [x, y, a, b] = four(oval, 4, 'oval'); path.ellipse(x, y, Math.max(0, a), Math.max(0, b), 0, 0, 7); return { path, box: [x - a, y - b, x + a, y + b] }; }
  if (box) { const [x, y, w, h, r = 0] = four(box, 4, 'box'); path.roundRect(x, y, w, h, Math.max(0, r)); return { path, box: [x, y, x + w, y + h] }; }
  throw new Error(`a shape needs one of ${KINDS.join(', ')}; this one has ${Object.keys(part).join(', ') || 'nothing'}`);
}

/** Bir parçayı çizer: konumu (x, y), dönüşü ve ölçeği kendi içindedir; `times: [kaç, dx, dy]` yineler. */
export function shape(g, part) {
  const { x = 0, y = 0, angle = 0, scale = 1, alpha = 1, times } = part;
  if (!(alpha > 0) || !(scale > 0)) return;
  const [count, dx = 0, dy = 0] = Array.isArray(times) ? times : [1];
  g.save();
  g.globalAlpha *= unit(alpha);
  for (let i = 0; i < count; i++) {
    g.save();
    g.translate(x + dx * i, y + dy * i);
    if (angle) g.rotate((angle * Math.PI) / 180);
    if (scale !== 1) g.scale(scale, scale);
    figure(g, part);
    g.restore();
  }
  g.restore();
}

function figure(g, part) {
  const { fill, line, thick, round, text, stops } = part;
  if (part.parts) return void part.parts.forEach((one) => shape(g, one));
  if (text !== undefined) return void word(g, text, 0, 0, { size: part.size ?? 24, weight: part.weight ?? 700, color: part.color ?? '#ffffff', align: part.align ?? 'center' });
  const { path, box } = form(part);
  if (part.glow > 0) glow(g, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, Math.max(box[2] - box[0], box[3] - box[1]) * 1.4, lamp(fill ?? line), part.glow);
  if (fill) {
    g.fillStyle = coat(g, fill, box, { round, ...(stops ? { stops } : {}) });
    g.fill(path, part.hole ? 'evenodd' : 'nonzero');
  }
  const edge = line ?? (fill && thick !== 0 && !part.clean ? edgeOf(fill) : '');
  if (!edge || edge === 'none' || thick === 0) return;
  g.strokeStyle = tone(edge, edge);
  g.lineWidth = thick ?? (line ? 4 : 1.6);
  g.lineCap = g.lineJoin = 'round';
  if (part.dashed) g.setLineDash([g.lineWidth * 2.4, g.lineWidth * 2.6]);
  g.stroke(path);
  g.setLineDash([]);
}

/** İki SVG yolunun arası: harfleri aynı, sayıları farklı olmalıdır. Döner: (0..1) => yol */
export function bridge(from, to) {
  const a = read(from), b = read(to);
  if (a.length !== b.length || a.some(([letter], i) => letter !== b[i][0])) throw new Error(`morph: both SVG paths need the same letters in the same order, here they are ${a.map(([l]) => l).join('')} and ${b.map(([l]) => l).join('')}`);
  return (p) => join(a.map(([letter, numbers], i) => [letter, numbers.map((n, k) => n + (b[i][1][k] - n) * p)]));
}

export const mixed = (from, to, p) => from.map((color, i) => between(color, to[i], p));
