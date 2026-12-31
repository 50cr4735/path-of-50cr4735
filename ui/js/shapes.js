// Siyah figür çizimlerinin yol verileri. DOM'a dokunmaz: arayüzde SVG, video işçisinde
// Path2D olarak kullanılır.

export const SHIP = {
  size: [330, 212],
  sail: 'M92 38H210C219 68 220 98 208 128 172 138 130 138 95 128 85 98 84 68 92 38Z',
  sailLines: 'M90 52H213M96 122C132 131 172 131 207 122M121 53C116 78 116 102 121 126M181 53C187 78 187 102 181 126',
  ropes: 'M151 26L52 146M151 26L268 142M151 26V148',
  mast: 'M88 33H214V38H88ZM149 20H153V150H149Z',
  hull: 'M22 112C28 150 42 176 74 190H262C286 190 304 188 326 180 306 175 292 168 288 156 285 142 290 130 299 120 284 124 272 136 268 150H66C50 142 43 122 47 98 49 84 40 74 29 78 19 82 21 95 31 96 24 100 20 105 22 112Z',
  cuts: 'M38 132C44 146 54 156 66 158H284M50 168H292M66 178H300',
  oars: Array.from({ length: 10 }, (_, i) => `M${92 + i * 16} 160l-15 40`).join(''),
  eye: [277, 166],
};

export const DOLPHIN = {
  size: [140, 84],
  body: 'M10 58C22 28 54 12 90 20 104 23 114 31 122 39L136 45C130 50 120 51 110 49 96 55 80 56 66 56 63 64 56 69 48 72 51 65 51 60 49 55 38 56 30 60 24 67 23 74 17 79 6 82 11 75 11 69 8 65 2 63-2 63-6 64-1 59 4 58 10 58Z',
  fin: 'M60 20C58 11 53 5 44 1 45 9 45 16 44 25Z',
  cuts: 'M30 48C52 36 82 34 112 44M124 45L112 44',
  eye: [108, 35],
};

/** Tapınak cephesi: { fill, cuts } yol verileri. */
export function templePaths(columns, width, height) {
  const left = 34, span = width - 2 * left, gap = span / columns;
  const top = height * 0.36, base = height - 24;
  const shapes = [], lines = [];
  for (let i = 0; i < 3; i++) {
    shapes.push(`M${left - 22 + i * 7} ${height - i * 8}H${width - left + 22 - i * 7}V${height - 8 - i * 8}H${left - 22 + i * 7}Z`);
    lines.push(`M${left - 20 + i * 7} ${height - 8 - i * 8}H${width - left + 20 - i * 7}`);
  }
  for (let i = 0; i < columns; i++) {
    const x = left + gap * (i + 0.5), w = gap * 0.27;
    shapes.push(`M${x - w} ${base}L${x - w * 0.78} ${top + 13}H${x + w * 0.78}L${x + w} ${base}Z`);
    shapes.push(`M${x - w * 0.8} ${top + 14}L${x - w * 1.35} ${top + 5}H${x + w * 1.35}L${x + w * 0.8} ${top + 14}Z`);
    for (const f of [-0.45, 0, 0.45]) lines.push(`M${x + w * f} ${base - 2}L${x + w * f * 0.8} ${top + 17}`);
  }
  shapes.push(`M${left - 6} ${top + 5}V${top - 22}H${width - left + 6}V${top + 5}Z`);
  lines.push(`M${left - 6} ${top - 7}H${width - left + 6}`);
  for (let i = 0; i <= columns * 2; i++) {
    const x = left + (span * i) / (columns * 2);
    lines.push(`M${x - 2.6} ${top - 9}V${top - 19}M${x + 2.6} ${top - 9}V${top - 19}`);
  }
  shapes.push(`M${left - 16} ${top - 22}L${width / 2} 12L${width - left + 16} ${top - 22}Z`);
  lines.push(`M${left + 16} ${top - 29}L${width / 2} 25L${width - left - 16} ${top - 29}Z`);
  shapes.push(`M${width / 2 - 7} 16L${width / 2} 0L${width / 2 + 7} 16Z`);
  return { fill: shapes.join(''), cuts: lines.join('') };
}

export function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// Meander (Yunan anahtarı): birim kare kenarı 1, yükseklik 4, periyot 5.
const KEY = [[0, 0], [4, 0], [4, 3], [2, 3], [2, 2], [3, 2], [3, 1], [1, 1], [1, 4], [5, 4]];

export const meanderPath = (n) => `M0 4${Array.from({ length: n }, (_, i) => KEY.map(([x, y]) => `L${i * 5 + x} ${y}`).join('')).join('')}`;

// Taşa kazınmış gibi köşeli harfler: 7 birim boyunda, 4,6 birim eninde.
const O = 'M1.4 0H3.2L4.6 1.7V5.3L3.2 7H1.4L0 5.3V1.7Z';
export const GLYPHS = {
  P: 'M0 7V0H3.3L4.3 1V2.9L3.3 3.9H0',
  A: 'M0 7L2.3 0L4.6 7M.9 4.3L3.9 5',
  T: 'M0 0H4.6M2.3 0V7',
  H: 'M0 0V7M4.4 0V7M0 3.5H4.4',
  F: 'M4.2 0H0V7M0 3.5H3.4',
  O,
  0: `${O}M2.3 3.3V3.7`,
  5: 'M4.2 0H.4L.1 3.1L3 2.9L4.4 4.1V5.6L3.1 7H1.1L0 6.1',
  S: 'M4.4 1.2L3.2 0H1.2L0 1.2V2.4L1.2 3.3L3.2 3.7L4.4 4.7V5.8L3.2 7H1.2L0 5.8',
  C: 'M4.4 1.5L3.2 0H1.4L0 1.7V5.3L1.4 7H3.2L4.4 5.5',
  R: 'M0 7V0H3.3L4.3 1V2.9L3.3 3.9H0M2 3.9L4.5 7',
  4: 'M3.3 7V0L0 4.9H4.7',
  7: 'M0 0H4.4L1.5 7',
  3: 'M.1 0H4.2L1.9 2.8L3.5 3L4.4 4.1V5.6L3.1 7H1.1L0 6.1',
  E: 'M4.2 0H0V7H4.2M0 3.5H3.3',
};

export const GLYPH_STEP = 6.3;
