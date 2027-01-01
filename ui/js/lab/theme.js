// Filmin görünümü. Zemin her filmde aynı laciverttir; simgeler ve renkler doğal durur, vurgu rengini ve yazıyı ders seçer.
import { C } from '../video/look.js';
import { FAMILY } from '../video/type.js';
import { TINT, blend, tone, type } from './draw.js';
import { NIGHT, mood } from './mood.js';

/** Başlıkların ve adların yazısı. */
const LETTERS = {
  plain: '"Segoe UI Variable Display", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans SC", "Noto Sans", sans-serif',
  book: 'Georgia, "Libertinus Serif", "Noto Serif SC", "Microsoft YaHei", serif',
};
const FILM = {
  mood: { chosen: true, neon: false, halo: 0.6, bloom: 0.1 },
  colors: { accent: '#5cc8e8' },
  tints: { cyan: '#5cc8e8', amber: '#f2b84b', violet: '#b39af0', teal: '#4fc7ad', rose: '#f27d93', green: '#74cf8a', blue: '#6aa9f5', orange: '#f59a5c', white: '#f4f8fb', grey: '#a5b2c0' },
};
const FIRST = { colors: { ...C }, tints: Object.fromEntries(Object.entries(TINT).filter(([name]) => !name.startsWith('#'))), display: FAMILY.display };

/** Zeminin en açık yeri; vurgu rengi bunun üstünde okunmalıdır. */
const GROUND = '#08202f';

/** Rengin göze gelen parlaklığı 0..1. */
function shine(color) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Zeminde okunmayan rengi okunana kadar açar. */
function legible(color) {
  let out = color;
  for (let part = 0.08; part <= 1 && (shine(out) + 0.05) / (shine(GROUND) + 0.05) < 4; part += 0.08) out = blend(color, C.ink, part);
  return out;
}

function dress({ colors, tints, mood: way } = {}, display = FIRST.display) {
  Object.assign(C, FIRST.colors, colors);
  Object.assign(TINT, FIRST.tints, tints);
  for (const color of Object.values(tints ?? {})) TINT[color] = color;
  FAMILY.display = display;
  Object.assign(mood, NIGHT, way);
  type.cache.clear();
}

/** Program baştan kurulmadan önce: görünüm yeniden uygulamanınkidir. */
export const undress = () => dress();

/**
 * Filmin görünümü; programın ilk satırında çağrılır. `accent`: başlık çizgisinin, altyazının ve rengi verilmeyen parçaların
 * rengi; `letters`: 'plain' ya da 'book'.
 */
export function theme({ accent, letters } = {}) {
  dress(FILM, LETTERS[letters] ?? LETTERS.plain);
  if (accent) C.accent = legible(tone(accent, C.accent));
}

/** Işığıyla anlatan parçaları (devre, kod penceresi) uygulamanın neon renkleriyle çizer. */
export function inNight(draw) {
  if (mood.neon) return void draw();
  const before = { colors: { ...C }, tints: { ...TINT }, mood: { ...mood } };
  Object.assign(C, FIRST.colors);
  Object.assign(TINT, FIRST.tints);
  Object.assign(mood, NIGHT, { bloom: before.mood.bloom });
  try { draw(); } finally {
    Object.assign(C, before.colors);
    Object.assign(TINT, before.tints);
    Object.assign(mood, before.mood);
  }
}
