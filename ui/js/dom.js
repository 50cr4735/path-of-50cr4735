// Küçük DOM yardımcıları. Metin her zaman düğüm olarak eklenir; model çıktısı
// hiçbir yerde HTML olarak yorumlanmaz.

const SVG = 'http://www.w3.org/2000/svg';

function fill(node, props, children) {
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2).toLowerCase(), value);
    else if (name === 'style' && typeof value === 'object') {
      for (const [key, v] of Object.entries(value)) node.style.setProperty(key, v);
    } else if (name === 'data') Object.assign(node.dataset, value);
    else if (name === 'value' || name === 'checked' || name === 'disabled') node[name] = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat(3).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export const h = (tag, props, ...children) => fill(document.createElement(tag), props, children);
export const s = (tag, props, ...children) => fill(document.createElementNS(SVG, tag), props, children);

export const $ = (selector, root = document) => root.querySelector(selector);
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Açık pencerelerin (dialog) de üstünde görünsün diye en üst katmana taşır. */
export function raise(node) {
  if (node.matches(':popover-open')) node.hidePopover();
  node.showPopover();
}

/** `**kalın**` ve `` `kod` `` işaretlerini düğümlere çevirir. */
export function rich(text) {
  return String(text ?? '')
    .split(/(\s*```[\s\S]*?```\s*|\*\*[^*]+\*\*|`[^`]+`)/)
    .filter(Boolean)
    .map((part) => {
      const block = part.trim().match(/^```(?:[\w+#.-]*\n)?([\s\S]*?)```$/);
      if (block) return h('code', { class: 'snippet' }, block[1].trimEnd());
      if (part.length > 4 && part.startsWith('**')) return h('strong', null, part.slice(2, -2));
      if (part.length > 2 && part.startsWith('`')) return h('code', null, part.slice(1, -1));
      return part;
    });
}

// Çizgi ikonlar: 24 birimlik ızgara, yuvarlak uçlar; neon tüp gibi durur.
const ICONS = {
  back: 'M20 12H5M11 5l-7 7 7 7',
  next: 'M4 12h15M13 5l7 7-7 7',
  close: 'M5 5l14 14M19 5L5 19',
  check: 'M4 13l5 5L20 6',
  lock: 'M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 017 0V11M12 14.5v2.5',
  play: 'M7 4.5v15L20 12z',
  pause: 'M7 5v14M17 5v14',
  update: 'M19.5 12a7.5 7.5 0 11-2.2-5.3M20 3v5h-5',
  gear: 'M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1',
  captions: 'M3 5.5h18v13H3zM7 13h4M13 13h4M7 16h7',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  save: 'M12 3v12M6.5 10L12 15.5 17.5 10M4 20h16',
  open: 'M10 5H4v15h15v-6M13 4h7v7M20 4l-9 9',
  folder: 'M3 6h6l2 2.5h10V19H3z',
  file: 'M6 3h8l5 5v13H6zM14 3v5h5',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.2h.01',
  trash: 'M4 6.5h16M9 6.5V4h6v2.5M6.5 6.5L7.5 20h9l1-13.5M10 10.5v6M14 10.5v6',
  plus: 'M12 4v16M4 12h16',
  key: 'M8 11a4 4 0 100 8 4 4 0 000-8zM11 12l8-8M16 7l3 3',
  retry: 'M4.5 12a7.5 7.5 0 112.2 5.3M4 21v-5h5',
  sound: 'M4 9.5v5h4l5 4v-13l-5 4zM16.5 9a4 4 0 010 6M19 6.5a8 8 0 010 11',
  // Ders bölümleri: oyun kolu, soru, yapılacak iş.
  game: 'M8 7h8a5.5 5.5 0 015.3 6.9l-.6 2.2a2.5 2.5 0 01-4.4.8L15 15H9l-1.3 1.9a2.5 2.5 0 01-4.4-.8l-.6-2.2A5.5 5.5 0 018 7zM8 9.5v3M6.5 11h3M15 11h.01M17.3 11h.01',
  quiz: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.4 9.6a2.7 2.7 0 115.2.9c-.4 1.3-2.6 1.6-2.6 3.1M12 16.9h.01',
  build: 'M20 6.8a4.6 4.6 0 01-6.1 5.5l-6.6 6.6a2.05 2.05 0 01-2.9-2.9l6.6-6.6A4.6 4.6 0 0116.5 3.3l-2.7 2.7.5 2.7 2.7.5z',
  // Kaynak seçimi: yalnızca belge, belge ve başka kaynaklar.
  shield: 'M12 3l7.5 2.8v5.4c0 4.6-3 7.9-7.5 9.8-4.5-1.9-7.5-5.2-7.5-9.8V5.8zM8.7 12l2.3 2.3 4.3-4.6',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z',
  share: 'M12 15.5V3.5M7.5 8L12 3.5 16.5 8M5 12v8.5h14V12',
  student: 'M12 4L2.5 9 12 14l9.5-5zM6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5M21.5 9v6',
  teacher: 'M3.5 4h17v11.5h-17zM8 20.5l4-5 4 5M7.5 11.8l3-3 2.6 2 3.4-3.6',
  // Ders filmi, terim listesi ve terim türleri.
  film: 'M5 4.5h14a2 2 0 012 2v11a2 2 0 01-2 2H5a2 2 0 01-2-2v-11a2 2 0 012-2zM10 8.7v6.6l5.4-3.3z',
  terms: 'M12 6.3C9.8 4.9 7 4.4 3.2 4.8v13.6c3.8-.4 6.6.1 8.8 1.5 2.2-1.4 5-1.9 8.8-1.5V4.8C17 4.4 14.2 4.9 12 6.3zM12 6.3v13.6M6.3 9.2h2.8M6.3 12.7h2.8M14.9 9.2h2.8M14.9 12.7h2.8',
  formula: 'M18 5.5V4H6l6.5 8L6 20h12v-1.5',
  person: 'M12 3.5a4 4 0 100 8 4 4 0 000-8zM4.5 20.5c.4-4 3.3-6.3 7.5-6.3s7.1 2.3 7.5 6.3z',
  eye: 'M2.5 12C5 7.8 8.2 5.7 12 5.7s7 2.1 9.5 6.3c-2.5 4.2-5.7 6.3-9.5 6.3S5 16.2 2.5 12zM12 9.3a2.7 2.7 0 100 5.4 2.7 2.7 0 000-5.4z',
  steps: 'M3 20h4.5v-5H12v-5h4.5V5H21',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.5V12l3 2',
};

const SOLID = {
  github: 'M12 1.5a10.5 10.5 0 00-3.32 20.46c.52.1.72-.22.72-.5l-.02-1.95c-2.64.49-3.32-.64-3.53-1.23-.12-.3-.63-1.23-1.08-1.48-.37-.2-.89-.68-.01-.7.83-.01 1.42.77 1.61 1.08.95 1.59 2.46 1.14 3.06.87.1-.68.37-1.14.67-1.4-2.33-.27-4.77-1.17-4.77-5.18 0-1.14.4-2.09 1.07-2.82-.1-.26-.47-1.34.11-2.78 0 0 .88-.27 2.88 1.08a9.8 9.8 0 015.26 0c2-1.37 2.88-1.08 2.88-1.08.58 1.44.21 2.52.1 2.78.68.73 1.08 1.67 1.08 2.82 0 4.03-2.45 4.92-4.79 5.18.38.33.71.96.71 1.94l-.02 2.88c0 .28.2.6.73.5A10.5 10.5 0 0012 1.5z',
  // Enerji hücresi: quiz ve oyundaki haklar.
  cell: 'M9.5 2h5v2H17a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6a2 2 0 012-2h2.5zM12.7 7L8.5 13.4h2.9L10.9 18l4.6-6.6h-3.1z',
  // Şimşek: üst üste çalışılan günler.
  bolt: 'M13.5 1.5L4.5 13.8h5.8L9 22.5l10-13h-6.2z',
  // Veri çekirdeği: kazanılan puan.
  core: 'M12 1.5l9.2 5.25v10.5L12 22.5l-9.2-5.25V6.75zM12 4.2L5.2 8.1v7.8l6.8 3.9 6.8-3.9V8.1zM12 7.6l3.9 2.2v4.4L12 16.4l-3.9-2.2V9.8z',
  star: 'M12 2.5l2.7 6.3 6.8.6-5.2 4.5 1.6 6.7-5.9-3.6-5.9 3.6 1.6-6.7-5.2-4.5 6.8-.6z',
};

/**
 * Neyi açtığını anlatan simgelerin kendi renkleri; uygulamanın camgöbeğinden ayrılırlar. Ok, onay,
 * oynatma düğmesi gibi yön ve durum simgeleri burada yoktur, yazının rengini alırlar.
 */
const TONES = {
  film: '#ff6b81', file: '#ffb443', game: '#9be15d', quiz: '#c792ff', build: '#ff8f4d',
  terms: '#6ea8ff', formula: '#ffb443', person: '#ff8fc7', globe: '#5fd3a2', eye: '#a9b8ff',
  steps: '#ff7ad9', student: '#ffcf5c', teacher: '#c792ff', image: '#ff9ad5', folder: '#ffcf5c',
  key: '#ffd75e', gear: '#a9b8ff', trash: '#ff7f88', save: '#7fdc8f', open: '#8fb4ff', share: '#ff8fc7',
  shield: '#7ee0a1', clock: '#ffcf5c', update: '#7ee0a1', core: '#ffc94d', bolt: '#ff9d3c',
};
/** Kapalı şekiller: içleri renklerinin ince katıyla dolar. */
const FILLED = new Set(['film', 'file', 'game', 'quiz', 'build', 'terms', 'person', 'globe', 'eye', 'student', 'teacher', 'image', 'folder', 'key', 'gear', 'trash', 'shield', 'clock']);

/** Simgenin rengi; kendi rengi yoksa boş. */
export const tone = (name) => TONES[name];

export function icon(name, size = 20) {
  const solid = SOLID[name], own = TONES[name];
  return s('svg', { class: `icon${own ? ' tone' : ''}${FILLED.has(name) ? ' filled' : ''}`, style: own && { '--tone': own }, viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' },
    s('path', solid
      ? { d: solid, fill: 'currentColor', 'fill-rule': 'evenodd' }
      : { d: ICONS[name], fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}
