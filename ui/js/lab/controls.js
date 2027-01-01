// Oyunun denetimleri: çizilmezler, uygulama bunları kendi düğmeleriyle gösterir. Yapay zekâ yalnızca ne istediğini söyler.

const text = (value, name) => {
  const clean = String(value ?? '').trim();
  if (!clean) throw new Error(`${name}: the label is empty`);
  return clean;
};
const list = (value, name, least = 2) => {
  if (!Array.isArray(value) || value.length < least) throw new Error(`${name}: give an array of at least ${least} items`);
  const clean = value.map((item) => text(item, name));
  if (new Set(clean).size < clean.length) throw new Error(`${name}: every item must be different`);
  return clean;
};

/** Sürgü: değeri sayıdır. */
export function slider(label, min, max, { step = 1, unit = '', start = min } = {}) {
  if (![min, max, step, start].every(Number.isFinite) || max <= min || step <= 0 || start < min || start > max) throw new Error(`slider("${label}"): min, max, step and start must be numbers, min < max, and start between them`);
  return { kind: 'slider', label: text(label, 'slider'), min, max, step, unit, start };
}

/** Seçenekler: değeri seçilen metindir; `start` verilmezse baştan seçili olan yoktur. */
export function choice(label, options, { start = null } = {}) {
  const items = list(options, `choice("${label}")`);
  if (start !== null && !items.includes(start)) throw new Error(`choice("${label}"): start "${start}" is not one of the options`);
  return { kind: 'choice', label: text(label, 'choice'), items, start };
}

/** Açma kapama düğmesi: değeri true ya da false. */
export const toggle = (label, { start = false } = {}) => ({ kind: 'toggle', label: text(label, 'toggle'), start: Boolean(start) });

/** Sahnede bir yere dokunma: { ad: parça ya da { x, y } }; değeri dokunulan yerin adıdır. */
export function spot(label, places, { r = 0 } = {}) {
  const names = Object.keys(places ?? {});
  if (names.length < 2) throw new Error(`spot("${label}"): give at least two places, { name: piece or { x, y } }`);
  for (const name of names) if (typeof places[name]?.spot !== 'function' && !(Number.isFinite(places[name]?.x) && Number.isFinite(places[name]?.y))) throw new Error(`spot("${label}"): "${name}" must be a piece or { x, y }`);
  return { kind: 'spot', label: text(label, 'spot'), items: names, places, r, start: null };
}

/** Sıralama: değeri öğelerin o anki sırasıdır. Doğru sırayla değil, karışık verilir; uygulama ayrıca karıştırır. */
export const order = (label, items) => { const clean = list(items, `order("${label}")`, 3); return { kind: 'order', label: text(label, 'order'), items: clean, start: [...clean] }; };

/** Eşleme: her öğe bir yuvaya konur; değeri { öğe: yuva } dır, konmamış öğe yazılmaz. */
export function match(label, items, slots) {
  return { kind: 'match', label: text(label, 'match'), items: list(items, `match("${label}")`), slots: list(slots, `match("${label}") slots`), start: {} };
}
