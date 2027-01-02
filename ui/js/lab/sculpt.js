// Kil: yumuşakça birbirine kaynayan topaklardan ve tüplerden örgü çıkarır. İnsanlar, hayvanlar ve organlar bununla kurulur.
import { grade } from './grade.js';
import { dress } from './matter.js';
import { Body, skin } from './space.js';

/** Parça: `a`-`b` arası, uçlarda `r` ve `s` kalınlığında tüp ya da `size` verilmişse elipsoit. `k` kaynama payı, `cut` oyar, `bone` iskeletteki yeri. */
export const tube = (a, b, r, s = r, more = {}) => ({ a, b, r, s, k: 0.02, ...more });
export const blob = (a, size, more = {}) => ({ a, size: Array.isArray(size) ? size : [size, size, size], k: 0.02, ...more });

function reachOf(part, x, y, z) {
  const { a, size } = part;
  let p = x - a[0], q = y - a[1], r = z - a[2];
  if (size) {
    if (part.turn) { const c = Math.cos(part.turn), s = Math.sin(part.turn); [p, q] = [p * c + q * s, q * c - p * s]; }
    const [u, v, w] = size, one = Math.hypot(p / u, q / v, r / w), two = Math.hypot(p / (u * u), q / (v * v), r / (w * w));
    return two < 1e-9 ? -Math.min(u, v, w) : (one * (one - 1)) / two;
  }
  const { b } = part, e = b[0] - a[0], f = b[1] - a[1], g = b[2] - a[2], t = Math.min(1, Math.max(0, (p * e + q * f + r * g) / (e * e + f * f + g * g || 1)));
  p -= e * t;
  q -= f * t;
  r -= g * t;
  return Math.sqrt(p * p + q * q + r * r) - (part.r + (part.s - part.r) * t);
}

/** Bütün parçaların ortak yüzeyine uzaklık. */
export const field = (parts, shape) => (x, y, z) => {
  let d = 1e3;
  for (const part of parts) {
    const e = reachOf(part, x, y, z), { k } = part;
    if (part.cut) { const h = Math.max(k - Math.abs(d + e), 0) / k; d = Math.max(d, -e) + h * h * k * 0.25; } else { const h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; }
  }
  return shape ? shape(d, x, y, z) : d;
};

/** Uzaklık alanından örgü: yüzeyin geçtiği her hücreye bir köşe düşer. `box`: [en az, en çok], `cell`: hücre boyu. */
export function mesh(f, [low, high], cell) {
  const n = low.map((from, i) => Math.ceil((high[i] - from) / cell / 4) * 4 + 1), [nx, ny, nz] = n, data = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k), px = (i) => low[0] + i * cell, py = (j) => low[1] + j * cell, pz = (k) => low[2] + k * cell;
  // Yüzeyden uzak öbekler tek değerle dolar.
  for (let k = 0; k < nz; k += 4) for (let j = 0; j < ny; j += 4) for (let i = 0; i < nx; i += 4) {
    const d = f(px(i + 2), py(j + 2), pz(k + 2)), skip = Math.abs(d) > cell * 5.5;
    for (let c = k; c < Math.min(nz, k + 4); c++) for (let b = j; b < Math.min(ny, j + 4); b++) for (let a = i; a < Math.min(nx, i + 4); a++) data[at(a, b, c)] = skip ? d : f(px(a), py(b), pz(c));
  }
  const seat = new Int32Array(nx * ny * nz).fill(-1), spots = [], index = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let x = 0, y = 0, z = 0, count = 0;
    const v = [data[at(i, j, k)], data[at(i + 1, j, k)], data[at(i, j + 1, k)], data[at(i + 1, j + 1, k)], data[at(i, j, k + 1)], data[at(i + 1, j, k + 1)], data[at(i, j + 1, k + 1)], data[at(i + 1, j + 1, k + 1)]];
    if (v.every((d) => d > 0) || v.every((d) => d <= 0)) continue;
    for (let e = 0; e < 8; e++) for (const bit of [1, 2, 4]) if (!(e & bit)) { const p = v[e], q = v[e | bit]; if (p > 0 === q > 0) continue; const t = p / (p - q); x += (e & 1) + (bit === 1 ? t : 0); y += ((e >> 1) & 1) + (bit === 2 ? t : 0); z += ((e >> 2) & 1) + (bit === 4 ? t : 0); count += 1; }
    seat[at(i, j, k)] = spots.length / 3;
    spots.push(px(i + x / count), py(j + y / count), pz(k + z / count));
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = data[at(i, j, k)] <= 0;
    for (const [far, [a, b, c, d]] of [[at(i + 1, j, k), [at(i, j, k), at(i, j - 1, k), at(i, j - 1, k - 1), at(i, j, k - 1)]], [at(i, j + 1, k), [at(i, j, k), at(i, j, k - 1), at(i - 1, j, k - 1), at(i - 1, j, k)]], [at(i, j, k + 1), [at(i, j, k), at(i - 1, j, k), at(i - 1, j - 1, k), at(i, j - 1, k)]]]) {
      if (data[far] <= 0 === inside) continue;
      const q = [seat[a], seat[b], seat[c], seat[d]];
      if (q.includes(-1)) continue;
      if (inside) index.push(q[0], q[1], q[2], q[0], q[2], q[3]); else index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  // Köşeler yüzeye oturtulur, normaller alanın eğiminden alınır: az köşeyle de pürüzsüz görünür.
  const face = new Float32Array(spots.length), e = cell * 0.5;
  for (let i = 0; i < spots.length; i += 3) {
    let [x, y, z] = [spots[i], spots[i + 1], spots[i + 2]], g;
    for (let turn = 0; turn < 2; turn++) {
      const d = f(x, y, z);
      g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
      const far = Math.hypot(...g) || 1;
      g = g.map((value) => value / far);
      if (turn) break;
      const go = Math.max(-e, Math.min(e, d)) * 0.9;
      [x, y, z] = [x - g[0] * go, y - g[1] * go, z - g[2] * go];
    }
    [spots[i], spots[i + 1], spots[i + 2]] = [x, y, z];
    face.set(g, i);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
  shape.setAttribute('normal', new THREE.BufferAttribute(face, 3));
  shape.setIndex(index);
  return shape;
}

/** Parçaların sığdığı kutu. */
export function around(parts, more = 0) {
  const low = [1e3, 1e3, 1e3], high = [-1e3, -1e3, -1e3];
  for (const { a, b = a, r = 0, s = r, size = [0, 0, 0], cut } of parts) if (!cut) for (let i = 0; i < 3; i++) { low[i] = Math.min(low[i], a[i] - r - size[i] - more, b[i] - s - size[i] - more); high[i] = Math.max(high[i], a[i] + r + size[i] + more, b[i] + s + size[i] + more); }
  return [low, high];
}

/** Köşelerin iskelete bağı: en yakın kemiklerin payı uzaklıkla hızla azalır. */
export function bind(shape, parts, bones, sharp = 55) {
  const at = shape.getAttribute('position'), index = new Uint16Array(at.count * 4), weight = new Float32Array(at.count * 4), held = parts.filter((part) => part.bone && !part.cut);
  for (let i = 0; i < at.count; i++) {
    const near = new Map();
    for (const part of held) {
      const d = reachOf(part, at.getX(i), at.getY(i), at.getZ(i)), names = typeof part.bone === 'function' ? part.bone(at.getX(i), at.getY(i), at.getZ(i)) : { [part.bone]: 1 };
      for (const [name, share] of Object.entries(names)) near.set(name, Math.max(near.get(name) ?? 0, share * Math.exp(-Math.max(d, -0.02) * sharp)));
    }
    const best = [...near].sort((a, b) => b[1] - a[1]).slice(0, 4), all = best.reduce((sum, [, w]) => sum + w, 0) || 1;
    best.forEach(([name, w], k) => { index[i * 4 + k] = bones[name]; weight[i * 4 + k] = w / all; });
  }
  shape.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  shape.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  return shape;
}

/**
 * Kilden cisim: parçaları { from: [x, y, z], to: [x, y, z], r, end } (tüp) ya da { at: [x, y, z], size: r | [x, y, z] } (topak) olarak alır.
 * `tint` verilen parçalar o renkte olur; `hollow: true` oyar. `blend` parçaların birbirine ne kadar kaynadığıdır.
 */
export class Clay extends Body {
  constructor(shapes = [], { matter = null, blend = 0.15, fine = 1, ...more } = {}) {
    super(more);
    if (!Array.isArray(shapes) || !shapes.length) throw new Error('Clay: give a list of shapes: { from: [x, y, z], to: [x, y, z], r, end } or { at: [x, y, z], size: r or [x, y, z] }');
    const parts = shapes.map(({ from, to, r, end, at, size, hollow = false, tint = null, blend: own = blend }, i) => {
      const good = at ? [at, size].flat() : [from, to, r, end ?? r].flat();
      if (good.length < 4 || !good.every(Number.isFinite)) throw new Error(`Clay: shape ${i} needs { from, to, r } or { at, size }`);
      return at ? blob(at, size, { cut: hollow, k: own, tint }) : tube(from, to, r, end ?? r, { cut: hollow, k: own, tint });
    });
    const [low, high] = around(parts, blend * 0.3);
    this.r = Math.max(...low.map((v, i) => Math.max(Math.abs(v), Math.abs(high[i]))));
    this.raise = () => {
      const long = Math.max(...high.map((v, i) => v - low[i])), cell = long / (78 * grade.fine * Math.min(1.5, fine)), made = mesh(field(parts), [low.map((v) => v - cell * 2), high.map((v) => v + cell * 2)], cell), colored = parts.some(({ tint }) => tint);
      const material = matter ? dress(matter, { tint: colored ? '#ffffff' : more.tint ?? null, size: Math.min(1, long / 2) }) : skin(this.tint);
      if (colored) {
        const at = made.getAttribute('position'), paint = new Float32Array(at.count * 3), own = parts.map(({ tint }) => new THREE.Color(tint ?? more.tint ?? '#ffffff'));
        for (let i = 0; i < at.count; i++) {
          let all = 0;
          const sum = [0, 0, 0];
          parts.forEach((part, k) => { if (part.cut) return; const w = Math.exp(-Math.max(-0.05 * long, reachOf(part, at.getX(i), at.getY(i), at.getZ(i))) * (90 / long)); all += w; [own[k].r, own[k].g, own[k].b].forEach((value, c) => { sum[c] += value * w; }); });
          paint.set(sum.map((value) => value / (all || 1)), i * 3);
        }
        made.setAttribute('color', new THREE.BufferAttribute(paint, 3));
        material.vertexColors = true;
        material.color.set('#ffffff');
      }
      this.part(made, material, !matter && !colored);
    };
  }
}
