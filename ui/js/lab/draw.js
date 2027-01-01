// Parçaların ortak çizim işleri: renkler, ışık lekeleri, küreler, hologram simgeler ve yazı.
import { C, sheet, unit } from '../video/look.js';
import { FAMILY, Type } from '../video/type.js';
import { mood } from './mood.js';

export const DISPLAY = 'Bahnschrift, "DIN Alternate", "Segoe UI Variable Display", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans SC", "Noto Sans", sans-serif';
export const SANS = '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans", sans-serif';
export const SERIF = '"Libertinus Serif", "Noto Serif SC", "Microsoft YaHei", serif';
export const MONO = '"Cascadia Mono", "Cascadia Code", Consolas, "Noto Sans Mono", "Microsoft YaHei", monospace';

/** Ders kodunun adıyla kullandığı renkler. Parçanın `tint` alanı rengin kendisini tutar; `TINT[me.tint]` de onu verir. */
export const TINT = {
  cyan: '#00f0ff', amber: '#f2b84b', violet: '#b490ff', teal: '#00d2b4', rose: '#ff7091',
  green: '#3dd68c', blue: '#5ca8ff', orange: '#ff9350', white: '#f2fdff', grey: '#8fa7b8',
};
for (const color of Object.values(TINT)) TINT[color] = color;

/** Ölçüm için bir kenarda duran tuval. */
const ruler = new OffscreenCanvas(8, 8).getContext('2d');
export const type = new Type(ruler);

/** Filmin dili: sayıların ve büyük harflerin yazılışı buna uyar. */
let tongue = 'en';
export const speak = (lang) => { tongue = lang || 'en'; };
export const upper = (text) => String(text).toLocaleUpperCase(tongue);
/** Sayı dersin dilinde: 0,5 / 0.5. `digits`: en çok kaç ondalık. */
export const number = (value, digits = 2) => new Intl.NumberFormat(tongue, { maximumFractionDigits: digits }).format(Object.is(Math.round(value * 10 ** digits), -0) ? 0 : value);

/** Birimiyle sayı: "3,2 km"; yüzde işareti dilin yazdığı yere gelir: "%56", "56%". */
export function amount(value, unit = '', digits = 2) {
  if (unit.trim() === '%') return new Intl.NumberFormat(tongue, { style: 'percent', maximumFractionDigits: digits }).format(value / 100);
  return unit ? `${number(value, digits)} ${unit}` : number(value, digits);
}

const kept = new Map();
const once = (key, make) => {
  if (!kept.has(key)) kept.set(key, make());
  return kept.get(key);
};

/** Renk adı ya da CSS rengi -> '#rrggbb' */
export function tone(color, other = TINT.cyan) {
  if (TINT[color]) return TINT[color];
  return once(`tone${color}`, () => {
    ruler.fillStyle = '#010203';
    ruler.fillStyle = String(color);
    return /^#[0-9a-f]{6}$/i.test(ruler.fillStyle) && ruler.fillStyle !== '#010203' ? ruler.fillStyle : null;
  }) ?? other;
}

/** Rengin yarı saydam hali: '#rrggbb' + 0..1 */
export const fade = (color, part) => tone(color) + Math.round(unit(part) * 255).toString(16).padStart(2, '0');

const channel = (color, at) => parseInt(color.slice(at, at + 2), 16);
/** İki rengin arası. */
export function blend(from, to, part) {
  const a = tone(from), b = tone(to);
  return `#${[1, 3, 5].map((at) => Math.round(channel(a, at) + (channel(b, at) - channel(a, at)) * unit(part)).toString(16).padStart(2, '0')).join('')}`;
}

/** Yumuşak ışık lekesi. */
const orb = (color) => once(`orb${color}`, () => sheet(256, 256, (c) => {
  const light = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, power] of [[0, 'ff'], [0.12, 'c8'], [0.3, '66'], [0.55, '24'], [0.8, '08'], [1, '00']]) light.addColorStop(at, color + power);
  c.fillStyle = light;
  c.fillRect(0, 0, 256, 256);
}));

export function glow(g, x, y, r, color = 'cyan', power = 1) {
  if (!(power > 0.004) || !(r > 0)) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= unit(power) * mood.halo;
  g.drawImage(orb(tone(color)), x - r, y - r, r * 2, r * 2);
  g.restore();
}

/** Işıklı küre resmi: elektron, atom, top. `sign`: üstündeki işaret ('−', '+' ya da boş). */
export const ball = (light, base, dark, sign = '') => once(`ball${light}${base}${dark}${sign}`, () => sheet(320, 320, (c) => {
  const body = c.createRadialGradient(132, 124, 6, 160, 160, 132);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.16, light);
  body.addColorStop(0.58, base);
  body.addColorStop(1, dark);
  c.fillStyle = body;
  c.beginPath();
  c.arc(160, 160, 130, 0, 7);
  c.fill();
  c.strokeStyle = light;
  c.globalAlpha = 0.5;
  c.lineWidth = 5;
  c.beginPath();
  c.arc(160, 160, 126, 0, 7);
  c.stroke();
  if (!sign) return;
  c.globalAlpha = 0.9;
  c.fillStyle = '#03202a';
  c.beginPath();
  c.roundRect(104, 148, 112, 24, 12);
  if (sign === '+') c.roundRect(148, 104, 24, 112, 12);
  c.fill();
}));

/** Küreyi yarıçapı `r` olacak biçimde çizer. */
export const stamp = (g, image, x, y, r) => g.drawImage(image, x - r * (160 / 130), y - r * (160 / 130), r * (320 / 130), r * (320 / 130));

/** Tek renkten türeyen küre. */
export function sphere(g, x, y, r, color = 'cyan', sign = '') {
  const tint = tone(color);
  stamp(g, ball(blend(tint, '#ffffff', 0.55), blend(tint, '#06101c', 0.12), blend(tint, '#02050b', 0.72), sign), x, y, r);
}

/** Lacivertin üstünde seçilmeyecek kadar koyu simgeyi açar. */
function lift(c) {
  const { data } = c.getImageData(0, 0, 320, 320);
  let light = 0, count = 0;
  for (let i = 0; i < data.length; i += 64) {
    if (data[i + 3] < 200) continue;
    light += 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
    count += 1;
  }
  const dark = unit((105 - light / (count || 1)) / 60);
  if (!count || dark <= 0) return;
  c.globalCompositeOperation = 'source-atop';
  c.globalAlpha = 0.2 + 0.25 * dark;
  c.fillStyle = '#d6e4ff';
  c.fillRect(0, 0, 320, 320);
}

/** Emojiden simge. Uygulamanın kendi görünümünde hologramdır: renkleri ışığa iner, sonra tek renge boyanır; üstünden tarama çizgileri geçer. `natural`: kendi renkleriyle kalır. */
export const emblem = (sign, color, natural) => once(`emblem${sign}${natural ? '' : mood.neon ? tone(color) : 'duz'}`, () => sheet(320, 320, (c) => {
  const tint = tone(color);
  c.font = `230px "Segoe UI Emoji", "Noto Color Emoji", "Apple Color Emoji", ${DISPLAY}`;
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#ffffff';
  let size = c.measureText(sign);
  const wide = size.actualBoundingBoxLeft + size.actualBoundingBoxRight, high = size.actualBoundingBoxAscent + size.actualBoundingBoxDescent;
  const fit = Math.min(1, 270 / Math.max(wide, high, 1));
  c.translate(160, 160);
  c.scale(fit, fit);
  c.fillText(sign, (size.actualBoundingBoxLeft - size.actualBoundingBoxRight) / 2, (size.actualBoundingBoxAscent - size.actualBoundingBoxDescent) / 2);
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (!mood.neon) return void lift(c);
  const image = c.getImageData(0, 0, 320, 320), { data } = image, base = [1, 3, 5].map((at) => channel(tint, at));
  // Simge koyu da olsa açık da olsa aynı aralığa yayılır.
  let low = 1, top = 0;
  for (let i = 0; i < data.length; i += 16) {
    if (data[i + 3] < 200) continue;
    const light = (0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]) / 255;
    low = Math.min(low, light);
    top = Math.max(top, light);
  }
  const span = Math.max(0.25, top - low);
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const row = Math.floor(i / 1280), line = row % 5 === 0 ? 0.72 : 1;
    if (natural) {
      for (let k = 0; k < 3; k++) data[i + k] *= 0.94 * line;
      continue;
    }
    const light = unit(((0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]) / 255 - low) / span);
    const dark = 0.3 + 0.7 * Math.min(1, light / 0.62), white = unit((light - 0.62) / 0.38) * 0.78;
    for (let k = 0; k < 3; k++) data[i + k] = (base[k] * dark + (255 - base[k] * dark) * white) * line;
    data[i + 3] *= 0.8 + 0.2 * light;
  }
  c.putImageData(image, 0, 0);
}));

/** Tek satır yazı. `align`: left, center, right. (x, y) yazının taban çizgisindedir. */
export function word(g, text, x, y, { size = 24, weight = 600, family = 'display', color = C.text, align = 'left', spacing = 0 } = {}) {
  g.font = `${weight} ${size}px ${FAMILY[family] ?? family}`;
  g.letterSpacing = `${spacing}px`;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillStyle = TINT[color] ?? color;
  g.fillText(String(text), x, y);
  g.letterSpacing = '0px';
}

/** `**vurgulu**` metni ayırır: { text, marks: [baş, son][] } */
export function rich(source) {
  const marks = [];
  let text = '';
  String(source ?? '').replaceAll('`', '').trim().split('**').forEach((piece, i) => {
    if (i % 2) marks.push([text.length, text.length + piece.length]);
    text += piece;
  });
  return { text, marks };
}

/** Dizilmiş metni çizer; vurgulu yerler `accent` rengindedir. `reveal` 0..1: soldan sağa açılır. */
export function lay(g, { text, marks }, block, x, y, { color = TINT.white, accent = TINT.cyan, align = 'center', reveal = 1 } = {}) {
  if (!marks.length || reveal < 1) return void type.draw(block, x, y, { color, align, reveal, ctx: g });
  g.font = block.font;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  block.lines.forEach((line, i) => {
    let at = align === 'center' ? x - line.width / 2 : x;
    const cuts = [line.from, ...marks.flat().filter((cut) => cut > line.from && cut < line.to), line.to];
    for (let k = 1; k < cuts.length; k++) {
      const part = text.slice(cuts[k - 1], cuts[k]);
      g.fillStyle = marks.some(([from, to]) => cuts[k - 1] >= from && cuts[k - 1] < to) ? accent : color;
      g.fillText(part, at, y + i * block.pitch + block.pitch / 2 + block.size * 0.35);
      at += g.measureText(part).width;
    }
  });
}

/** Çizimlerin üstünde de okunan küçük yazı: çevresi koyu. */
export function tagged(g, text, x, y, { size = 22, weight = 700, color = TINT.white, align = 'center', family = 'display' } = {}) {
  g.font = `${weight} ${size}px ${FAMILY[family] ?? family}`;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.lineWidth = size * 0.34;
  g.strokeStyle = C.outline;
  g.strokeText(String(text), x, y);
  g.fillStyle = tone(color, TINT.white);
  g.fillText(String(text), x, y);
}

/** Sade levha: yuvarlak köşeli, ince kenarlı. */
function slab(g, x, y, w, h, { tint, open, fill, lit }) {
  const high = h * open, top = y + (h - high) / 2, r = Math.min(16, h / 4, high / 2);
  const shape = (color) => {
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x, top, w, high, r);
    g.fill();
  };
  g.save();
  shape(fill);
  shape(fade(tint, 0.07 + 0.16 * lit));
  g.strokeStyle = fade(tint, 0.45 + 0.55 * lit);
  g.lineWidth = 2 + lit;
  g.stroke();
  g.restore();
}

/** Yazı levhası; `open` 0..1 ortasından açılır. (x, y) sol üst köşesidir. Uygulamanın görünümünde köşeleri kesik hologramdır. */
export function panel(g, x, y, w, h, { tint = TINT.cyan, open = 1, fill = C.slab, cut = Math.min(16, h / 4), lit = 0 } = {}) {
  if (open <= 0) return;
  if (!mood.neon) return void slab(g, x, y, w, h, { tint: tone(tint), open, fill, lit });
  const high = h * open, top = y + (h - high) / 2;
  const edge = new Path2D();
  edge.moveTo(x + cut, y);
  edge.lineTo(x + w, y);
  edge.lineTo(x + w, y + h - cut);
  edge.lineTo(x + w - cut, y + h);
  edge.lineTo(x, y + h);
  edge.lineTo(x, y + cut);
  edge.closePath();
  g.save();
  g.beginPath();
  g.rect(x - 3, top - 2, w + 6, high + 4);
  g.clip();
  g.fillStyle = fill;
  g.fill(edge);
  const light = g.createLinearGradient(0, y, 0, y + Math.min(h, 130));
  light.addColorStop(0, fade(tint, 0.15 + 0.3 * lit));
  light.addColorStop(1, fade(tint, 0.18 * lit));
  g.fillStyle = light;
  g.fill(edge);
  g.strokeStyle = fade(tint, 0.5 + 0.5 * lit);
  g.lineWidth = 1.5 + lit;
  g.stroke(edge);
  const long = Math.min(26, w / 4, h / 3);
  g.strokeStyle = tint;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x + w - long, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w, y + long);
  g.moveTo(x, y + h - long);
  g.lineTo(x, y + h);
  g.lineTo(x + long, y + h);
  g.stroke();
  g.restore();
  if (open < 1) {
    g.fillStyle = C.tint;
    g.fillRect(x, top - 1, w, 2);
    g.fillRect(x, top + high - 1, w, 2);
  }
}
