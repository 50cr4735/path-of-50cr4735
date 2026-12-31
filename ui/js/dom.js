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

// Çizgi ikonlar: köşeli uçlar, 24 birimlik ızgara. Meander ile aynı dil.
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
  hand: 'M12 3v10M8 13V7M16 13V7M8 13c0 5 1.5 8 4 8s4-3 4-8',
};

const SOLID = {
  github: 'M12 1.5a10.5 10.5 0 00-3.32 20.46c.52.1.72-.22.72-.5l-.02-1.95c-2.64.49-3.32-.64-3.53-1.23-.12-.3-.63-1.23-1.08-1.48-.37-.2-.89-.68-.01-.7.83-.01 1.42.77 1.61 1.08.95 1.59 2.46 1.14 3.06.87.1-.68.37-1.14.67-1.4-2.33-.27-4.77-1.17-4.77-5.18 0-1.14.4-2.09 1.07-2.82-.1-.26-.47-1.34.11-2.78 0 0 .88-.27 2.88 1.08a9.8 9.8 0 015.26 0c2-1.37 2.88-1.08 2.88-1.08.58 1.44.21 2.52.1 2.78.68.73 1.08 1.67 1.08 2.82 0 4.03-2.45 4.92-4.79 5.18.38.33.71.96.71 1.94l-.02 2.88c0 .28.2.6.73.5A10.5 10.5 0 0012 1.5z',
  heart: 'M12 21S3 15.2 3 8.9C3 5.8 5.3 4 7.6 4c1.9 0 3.5 1 4.4 2.8C12.9 5 14.5 4 16.4 4 18.7 4 21 5.8 21 8.9 21 15.2 12 21 12 21z',
  // Kandil: üst üste çalışılan günler.
  lamp: 'M12 2.5c1.8 2.3 2.9 3.7 2.9 5.3a2.9 2.9 0 01-5.8 0c0-1.6 1.1-3 2.9-5.3zM3 13.2c2.2.2 3.9-.4 5-1.7h8c.5 1.3 1.5 1.9 3.3 1.8 1.5 0 2.2 1.2 1.7 2.3-1 2.3-3.1 3.2-5.5 3.4L16 21H8l.5-2c-2.9-.4-5-2.3-5.5-5.8z',
  // Baykuşlu drahmi: kazanılan puan.
  coin: 'M12 2a10 10 0 100 20 10 10 0 000-20zm0 2.2a7.8 7.8 0 110 15.6 7.8 7.8 0 010-15.6zM8.9 7l1.5 1.3h3.2L15.1 7v5.5c0 2.3-1.3 4.3-3.1 4.3s-3.1-2-3.1-4.3zm1.6 2.7a1.15 1.15 0 100 2.3 1.15 1.15 0 000-2.3zm3 0a1.15 1.15 0 100 2.3 1.15 1.15 0 000-2.3z',
  star: 'M12 2.5l2.7 6.3 6.8.6-5.2 4.5 1.6 6.7-5.9-3.6-5.9 3.6 1.6-6.7-5.2-4.5 6.8-.6z',
};

export function icon(name, size = 20) {
  const solid = SOLID[name];
  return s('svg', { class: 'icon', viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' },
    s('path', solid
      ? { d: solid, fill: 'currentColor', 'fill-rule': 'evenodd' }
      : { d: ICONS[name], fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'square', 'stroke-linejoin': 'miter' }));
}
