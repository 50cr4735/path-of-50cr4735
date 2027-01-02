// Çiziciye bağlı ne varsa burada saklanır: yüzey resimleri, mercek, gökyüzü. Çizici yenilenince hepsi baştan kurulur.
export const store = { brush: null };

/** Çizici yenilenene kadar saklanan şey; yalnızca çizim sırasında çağrılır. */
export function keep(name, make) {
  const { brush } = store;
  if (!brush.kept.has(name)) brush.kept.set(name, make(brush));
  return brush.kept.get(name);
}
