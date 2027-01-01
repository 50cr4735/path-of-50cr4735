// Video sahnelerinin ortak renkleri, ölçüleri ve hareket eğrileri. Renkler uygulamanınkilerle başlar;
// yapay zekânın yazdığı film `theme` çağırınca (lab/theme.js) vurgu rengi ve adı verilen renkler değişir.

export const W = 1280;
export const H = 720;
/** İçeriğin inebileceği en alt çizgi. */
export const FLOOR = 616;
/** Altyazı bandının üst kenarı. */
export const STRIP = 632;

export const C = {
  bg: '#060a13', panel: '#0c1829', panel2: '#14263e', edge: '#245468',
  text: '#e8f6fa', muted: '#a9bfd0', faint: '#7389a0',
  cyan: '#00f0ff', soft: '#6ff3f4', tint: '#d4fbff', teal: '#00d2b4', deep: '#23708a',
  violet: '#b490ff', amber: '#f2b84b', ok: '#3dd68c', on: '#041018',
  /** Yazının en belirgin, açıklamalardaki ve eksenlerdeki tonu. */
  ink: '#f2fdff', body: '#dcecf3', axis: '#9fd8e4',
  /** Küçük levha, çukur yüzey, boş gösterge yayı, grafiğin zemini ve ızgarası, büyük levha. */
  plate: '#071521', well: '#0b1c2e', track: '#123149', graph: '#030912', grid: 'rgba(120, 210, 230, .13)', slab: 'rgba(8, 21, 35, .9)',
  /** Parlarken gidilen renk, koyulaşırken gidilen renk ve çizim üstündeki yazının çevresi. */
  bright: '#ffffff', shade: '#02050b', outline: 'rgba(4, 10, 18, .86)',
  /** Altyazı bandı, henüz söylenmemiş sözler ve boş ilerleme çubuğu. */
  strip: '#04070e', later: '#8ba0b3', rail: '#16394a',
  accent: '#00f0ff',
};

export const unit = (value) => Math.min(1, Math.max(0, value));
export const lerp = (a, b, part) => a + (b - a) * part;
export const ease = (value) => 1 - (1 - unit(value)) ** 3;
export const swing = (value) => { const p = unit(value); return p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2; };
export const spring = (value) => { const p = unit(value) - 1; return 1 + 2.7 * p ** 3 + 1.7 * p * p; };

/**
 * Bir kez çizilip her karede kopyalanan yüzey. İşlemcide çizilir: ekran kartında yeni açılan tuvale yazılan
 * harfler, başka işçiler de yazı çizerken bazen eksik çıkıyor.
 */
export function sheet(width, height, paint) {
  const canvas = new OffscreenCanvas(Math.ceil(width), Math.ceil(height));
  paint(canvas.getContext('2d', { willReadFrequently: true }));
  return canvas;
}
