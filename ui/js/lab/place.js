// Yapılar, odalar ve eşyalar: duvarları kalın, pencereleri girintili; her yüzeyi gerçek bir malzemedir.
import { randomFrom } from '../random.js';
import { Effect, Lamp } from './effect.js';
import { dress } from './matter.js';
import { Body, Cluster } from './space.js';

/** Aynı malzemeli parçaları tek örgüde toplar. */
class Stack {
  constructor() { this.piles = new Map(); this.base = new THREE.Matrix4(); }

  /** `cloth`: 'planks' ya da [malzeme, { tint, size }]; `glass` ve `dim` camdır. */
  put(shape, cloth, at = [0, 0, 0], turn = [0, 0, 0]) {
    const key = JSON.stringify(cloth), pile = this.piles.get(key) ?? { cloth: [cloth].flat(), at: [], face: [], index: [] }, first = pile.at.length / 3;
    const matrix = this.base.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at)), flat = new THREE.Matrix3().getNormalMatrix(matrix), v = new THREE.Vector3(), position = shape.getAttribute('position'), normal = shape.getAttribute('normal');
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      pile.at.push(v.x, v.y, v.z);
      v.fromBufferAttribute(normal, i).applyMatrix3(flat).normalize();
      pile.face.push(v.x, v.y, v.z);
    }
    if (shape.index) for (const i of shape.index.array) pile.index.push(first + i); else for (let i = 0; i < position.count; i++) pile.index.push(first + i);
    this.piles.set(key, pile);
    shape.dispose();
    return this;
  }

  box(w, h, d, cloth, x = 0, y = 0, z = 0, turn) { return this.put(new THREE.BoxGeometry(w, h, d), cloth, [x, y, z], turn); }

  /** `y` alt yüzüdür; `turn` ortasından döndürür. */
  pole(r, h, cloth, x = 0, y = 0, z = 0, { top = r, sides = 32, turn } = {}) { return this.put(new THREE.CylinderGeometry(top, r, h, sides), cloth, [x, y + h / 2, z], turn); }

  lathe(points, cloth, x = 0, y = 0, z = 0, sides = 48) { return this.put(new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), sides), cloth, [x, y, z]); }

  /** O yere ve yöne taşınmış olarak çizer. */
  from(at, turn, draw) {
    const keep = this.base;
    this.base = keep.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(...at));
    draw();
    this.base = keep;
    return this;
  }

  /** Parçaları cisme ekler; camların malzemesini geri verir. */
  done(body, { inward = false } = {}) {
    const panes = [];
    for (const { cloth: [name, more = {}], at, face, index } of this.piles.values()) {
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      shape.setAttribute('normal', new THREE.Float32BufferAttribute(face, 3));
      shape.setIndex(index);
      let material;
      if (name === 'glass' || name === 'dim') {
        material = new THREE.MeshStandardMaterial({ color: '#1b2730', roughness: 0.06, metalness: 0.1 });
        material.userData = { solid: 1, casts: true, takes: true };
        if (name === 'glass') panes.push(material);
      } else material = dress(name, more);
      if (inward) material.side = THREE.FrontSide;
      body.part(shape, material, false);
    }
    return panes;
  }
}

/** Delikli duvar: pencerelerin ve kapının yeri gerçekten oyulur. Duvarın dış yüzü z = 0'dadır. */
function wall(s, wide, tall, holes, cloth, { thick = 0.24, trim = ['planks', { tint: '#5d4630', size: 0.5 }], top = null, glass = true, random = () => 0 } = {}) {
  const shape = new THREE.Shape((top ?? [[-wide / 2, 0], [wide / 2, 0], [wide / 2, tall], [-wide / 2, tall]]).map(([x, y]) => new THREE.Vector2(x, y)));
  for (const { x, y, w, h, arch } of holes) {
    const hole = new THREE.Path(), high = arch ? h - w / 2 : h;
    hole.moveTo(x - w / 2, y);
    hole.lineTo(x - w / 2, y + high);
    if (arch) hole.absarc(x, y + high, w / 2, Math.PI, 0, true); else hole.lineTo(x + w / 2, y + high);
    hole.lineTo(x + w / 2, y);
    hole.closePath();
    shape.holes.push(hole);
  }
  s.put(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 10 }), cloth, [0, 0, -thick]);
  for (const { x, y, w, h, arch, door = false, open = false, bars = true } of holes) {
    if (open) continue;
    const bar = 0.055, deep = -thick * 0.62;
    if (door) {
      s.box(w, h, 0.06, trim, x, y + h / 2, deep);
      for (const k of [-1, 1]) for (const [b, t] of [[0.28, 0.34], [0.72, 0.36]]) s.box(w * 0.34, h * t, 0.03, trim, x + k * w * 0.22, y + h * b, deep + 0.035);
      s.put(new THREE.SphereGeometry(0.04, 16, 12), 'gold', [x + w * 0.38, y + h * 0.47, deep + 0.07]);
      continue;
    }
    if (glass) s.box(w, h - (arch ? 0.02 : 0), 0.02, random() < 0.45 ? 'dim' : 'glass', x, y + h / 2, deep);
    for (const k of [-1, 1]) s.box(bar, arch ? h - w / 2 : h, 0.07, trim, x + k * (w / 2 - bar / 2), y + (arch ? h - w / 2 : h) / 2, deep + 0.03);
    for (const k of arch ? [0] : [0, 1]) s.box(w, bar, 0.07, trim, x, y + k * (h - bar) + bar / 2, deep + 0.03);
    if (bars) { s.box(bar * 0.6, h, 0.05, trim, x, y + h / 2, deep + 0.03); s.box(w, bar * 0.6, 0.05, trim, x, y + h * 0.58, deep + 0.03); }
    s.box(w + 0.16, 0.07, 0.2, ['stone', { size: 0.4 }], x, y - 0.035, 0.03);
  }
}

/** Surun dişleri. */
const teeth = (s, long, y, z, cloth, size = 0.6) => { const count = Math.max(1, Math.floor(long / (size * 2))); for (let i = 0; i < count; i++) s.box(size, size * 1.1, 0.4, cloth, (i - (count - 1) / 2) * (long / count), y + size * 0.55, z); };
const ROUND = (r, count, draw) => { for (let i = 0; i < count; i++) { const a = (i / count) * Math.PI * 2; draw(Math.sin(a) * r, Math.cos(a) * r, a); } };
const dome = (r, squash = 1, more = 0) => new THREE.SphereGeometry(r, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2 + more).scale(1, squash, 1);

const BUILDINGS = {
  house(s, { wide = 8, deep = 6.5, floors = 1, walls = 'plaster', tint = '#e8dcc6', roof = 'roof', roofTint = null, trim = '#5d4630', random }) {
    const tall = floors * 2.8 + 0.2, cloth = [walls, tint && walls === 'plaster' ? { tint } : {}], frame = ['planks', { tint: trim, size: 0.5 }], rise = deep * 0.4, more = { trim: frame, random }, count = Math.max(2, Math.round(wide / 2.5));
    const row = (many, long, door = -1) => Array.from({ length: floors }, (_, f) => Array.from({ length: many }, (_, i) => ({ x: ((i + 0.5) / many - 0.5) * long * 0.96, ...(f === 0 && i === door ? { y: 0.02, w: 1.05, h: 2.15, door: true } : { y: f * 2.8 + 0.95, w: 1.05, h: 1.3 }) }))).flat();
    s.box(wide + 0.16, 0.5, deep + 0.16, 'stone', 0, 0, 0);
    s.from([0, 0.25, deep / 2], 0, () => wall(s, wide, tall, row(count, wide, Math.floor(count / 2)), cloth, more));
    s.from([0, 0.25, -deep / 2], Math.PI, () => wall(s, wide, tall, row(count, wide), cloth, more));
    for (const k of [-1, 1]) s.from([(k * wide) / 2, 0.25, 0], (k * Math.PI) / 2, () => wall(s, deep, tall, row(Math.max(1, Math.round(deep / 3.4)), deep), cloth, { ...more, top: [[-deep / 2, 0], [deep / 2, 0], [deep / 2, tall], [0, tall + rise], [-deep / 2, tall]] }));
    s.box(wide * 0.16 + 0.7, 0.16, 0.9, 'stone', (Math.floor(count / 2) + 0.5) / count * wide * 0.96 - wide * 0.48, 0.1, deep / 2 + 0.4);
    const slope = Math.atan2(rise, deep / 2), long = (deep / 2 + 0.55) / Math.cos(slope);
    for (const k of [-1, 1]) {
      s.box(wide + 1, 0.13, long, [roof, { tint: roofTint }], 0, 0.25 + tall + rise - (long / 2) * Math.sin(slope) + 0.1, (k * long * Math.cos(slope)) / 2, [k * slope, 0, 0]);
      for (const e of [-1, 1]) s.box(0.1, 0.24, long, frame, e * (wide / 2 + 0.5), 0.25 + tall + rise - (long / 2) * Math.sin(slope) + 0.04, (k * long * Math.cos(slope)) / 2, [k * slope, 0, 0]);
    }
    s.put(new THREE.CylinderGeometry(0.11, 0.11, wide + 1, 20), [roof, { tint: roofTint, size: 0.6 }], [0, 0.25 + tall + rise + 0.12, 0], [0, 0, Math.PI / 2]);
    s.box(0.75, 1.7, 0.75, 'brick', wide * 0.28, 0.25 + tall + rise * 0.75 + 0.5, -deep * 0.14).box(0.9, 0.12, 0.9, 'stone', wide * 0.28, 0.25 + tall + rise * 0.75 + 1.4, -deep * 0.14);
    return { foot: [wide / 2 + 0.3, deep / 2 + 0.3], top: tall + rise };
  },
  block(s, { wide = 14, deep = 12, floors = 8, walls = 'concrete', tint = null, random }) {
    const tall = floors * 3.1 + 0.8, cloth = [walls, { tint }], frame = ['steel', { tint: '#3a3f44' }];
    const row = (long, door) => { const many = Math.round(long / 2.5); return Array.from({ length: floors }, (_, f) => Array.from({ length: many }, (_, i) => (f === 0 && door ? { x: ((i + 0.5) / many - 0.5) * long * 0.97, y: 0.1, w: long / many - 0.35, h: 2.5, bars: false } : { x: ((i + 0.5) / many - 0.5) * long * 0.97, y: f * 3.1 + 0.95, w: 1.5, h: 1.6, bars: false }))).flat(); };
    for (const [long, off, turn, door] of [[wide, deep / 2, 0, 1], [deep, wide / 2, Math.PI / 2, 0], [wide, deep / 2, Math.PI, 0], [deep, wide / 2, -Math.PI / 2, 0]]) s.from([Math.sin(turn) * off, 0, Math.cos(turn) * off], turn, () => { wall(s, long, tall, row(long, door), cloth, { trim: frame, random, thick: 0.35 }); s.box(long + 0.3, 0.25, 0.35, 'concrete', 0, tall, 0); if (door) s.box(long + 0.6, 0.18, 1.3, frame, 0, 2.95, 0.6); });
    s.box(wide - 0.2, 0.2, deep - 0.2, 'concrete', 0, tall - 0.3, 0).box(wide * 0.3, 2.4, deep * 0.3, 'concrete', wide * 0.12, tall + 1, 0);
    return { foot: [wide / 2 + 0.4, deep / 2 + 0.4], top: tall };
  },
  tower(s, { wide = 7, tall = 16, walls = 'stone', roof = 'roof', roofTint = null }) {
    const r = wide / 2;
    s.pole(r * 1.1, tall, walls, 0, 0, 0, { top: r * 0.92, sides: 48 }).pole(r * 0.92, 0.9, walls, 0, tall, 0, { top: r * 1.12, sides: 48 });
    if (roof) s.put(new THREE.ConeGeometry(r * 1.3, r * 2.1, 48), [roof, { tint: roofTint }], [0, tall + 0.9 + r * 1.05, 0]);
    else ROUND(r * 1.02, 14, (x, z, a) => s.box(0.7, 0.9, 0.35, walls, x, tall + 1.3, z, [0, a, 0]));
    for (let y = 3; y < tall - 1; y += 3.4) ROUND(r * (1.09 - 0.18 * (y / tall)), 4, (x, z, a) => s.box(0.34, 1.3, 0.2, 'glass', x, y, z, [0, a + y, 0]));
    s.box(1.5, 2.6, 0.3, ['planks', { tint: '#4a3524' }], 0, 1.3, r * 1.08);
    return { foot: [r * 1.2, r * 1.2], top: tall + r * 2 };
  },
  castle(s, { wide = 36, deep = 30, tall = 7, walls = 'stone', roof = 'roof', roofTint = '#4b5a6b' }) {
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { s.from([(x * wide) / 2, 0, (z * deep) / 2], 0, () => { s.pole(2.9, tall + 4.5, walls, 0, 0, 0, { top: 2.6, sides: 40 }).pole(2.6, 0.9, walls, 0, tall + 4.5, 0, { top: 3.1, sides: 40 }).put(new THREE.ConeGeometry(3.5, 5.4, 40), [roof, { tint: roofTint }], [0, tall + 8.1, 0]); ROUND(2.66, 3, (a, b, c) => s.box(0.3, 1.2, 0.2, 'glass', a, tall + 2, b, [0, c, 0])); }); }
    for (const [long, off, turn] of [[wide, deep / 2, 0], [deep, wide / 2, Math.PI / 2], [wide, deep / 2, Math.PI], [deep, wide / 2, -Math.PI / 2]]) s.from([Math.sin(turn) * off, 0, Math.cos(turn) * off], turn, () => { wall(s, long, tall, turn ? [] : [{ x: 0, y: 0.01, w: 3.4, h: 4.6, arch: true, open: true }], walls, { thick: 1.6 }); teeth(s, long - 4, tall, -0.25, walls, 0.75); });
    for (let i = -3; i <= 3; i++) s.box(0.12, 4.6, 0.12, 'iron', i * 0.5, 2.3, deep / 2 - 0.9);
    for (let i = 0; i < 8; i++) s.box(3.4, 0.12, 0.1, 'iron', 0, 0.3 + i * 0.6, deep / 2 - 0.9);
    const w = wide * 0.38, d = deep * 0.36, h = tall + 8;
    for (const [long, off, turn] of [[w, d / 2, 0], [d, w / 2, Math.PI / 2], [w, d / 2, Math.PI], [d, w / 2, -Math.PI / 2]]) s.from([Math.sin(turn) * off, 0, Math.cos(turn) * off - deep * 0.12], turn, () => { wall(s, long, h, [0, 1, 2].flatMap((f) => [-1, 0, 1].map((i) => ({ x: i * long * 0.27, y: 3 + f * 4, w: 0.9, h: 2, arch: true }))), walls, { thick: 0.7 }); teeth(s, long, h, -0.2, walls, 0.8); });
    s.box(w - 0.6, 0.4, d - 0.6, walls, 0, h - 0.5, -deep * 0.12);
    return { foot: [wide / 2 + 2.5, deep / 2 + 2.5], top: h };
  },
  temple(s, { wide = 15, deep = 24, tall = 7, walls = 'marble', roof = 'roof', roofTint = null, columns = 6 }) {
    for (let i = 0; i < 3; i++) s.box(wide + 2.4 - i * 0.9, 0.34, deep + 2.4 - i * 0.9, walls, 0, 0.17 + i * 0.34, 0);
    const side = Math.round((columns * deep) / wide), r = (wide / columns) * 0.2, base = 1.02;
    const column = (x, z) => {
      const flute = new THREE.CylinderGeometry(r * 0.8, r, tall - 0.7, 60, 8), at = flute.getAttribute('position');
      for (let i = 0; i < at.count; i++) { const a = Math.atan2(at.getX(i), at.getZ(i)), t = at.getY(i) / tall, k = (1 - 0.055 * Math.abs(Math.sin(a * 10))) * (1 + 0.05 * Math.cos(t * 2.4)); at.setX(i, at.getX(i) * k); at.setZ(i, at.getZ(i) * k); }
      flute.computeVertexNormals();
      s.put(flute, walls, [x, base + (tall - 0.7) / 2, z]).pole(r * 0.82, 0.32, walls, x, base + tall - 0.7, z, { top: r * 1.35 }).box(r * 2.9, 0.34, r * 2.9, walls, x, base + tall - 0.2, z);
    };
    for (let i = 0; i < columns; i++) for (const k of [-1, 1]) column(((i + 0.5) / columns - 0.5) * wide, (k * (deep - wide / columns)) / 2);
    for (let i = 1; i < side - 1; i++) for (const k of [-1, 1]) column((k * (wide - wide / columns)) / 2, ((i + 0.5) / side - 0.5) * deep);
    s.box(wide * 0.58, tall, deep * 0.68, walls, 0, base + tall / 2, 0).box(1.9, tall * 0.68, 0.2, ['planks', { tint: '#4a2f1c' }], 0, base + tall * 0.34, deep * 0.34 + 0.06);
    s.box(wide, 0.7, deep, walls, 0, base + tall + 0.3, 0).box(wide + 0.5, 0.28, deep + 0.5, walls, 0, base + tall + 0.78, 0);
    const rise = wide * 0.2, y = base + tall + 0.92, slope = Math.atan2(rise, wide / 2), long = wide / 2 / Math.cos(slope) + 0.45;
    s.put(new THREE.ExtrudeGeometry(new THREE.Shape([[-wide / 2, 0], [wide / 2, 0], [0, rise]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: deep - 0.8, bevelEnabled: false }), walls, [0, y, -deep / 2 + 0.4]);
    for (const k of [-1, 1]) s.box(long, 0.16, deep + 0.7, [roof, { tint: roofTint }], (k * long * Math.cos(slope)) / 2, y + rise - (long / 2) * Math.sin(slope) + 0.12, 0, [0, 0, -k * slope]);
    return { foot: [wide / 2 + 1.3, deep / 2 + 1.3], top: y + rise };
  },
  mosque(s, { wide = 20, minarets = 2, walls = 'stone', tint = '#cfc6b4', roofTint = '#7d8a93' }) {
    const cloth = [walls, { tint }], lead = ['steel', { tint: roofTint, rough: 0.35 }], h = wide * 0.42, r = wide * 0.34;
    for (const [off, turn] of [[wide / 2, 0], [wide / 2, Math.PI / 2], [wide / 2, Math.PI], [wide / 2, -Math.PI / 2]]) s.from([Math.sin(turn) * off, 0, Math.cos(turn) * off], turn, () => { wall(s, wide, h, [...[-0.36, -0.18, 0.18, 0.36].flatMap((x) => [{ x: x * wide, y: 1.1, w: 1.2, h: 2.4, arch: true }, { x: x * wide, y: h * 0.58, w: 1.1, h: 2, arch: true }]), ...(turn ? [{ x: 0, y: 1.1, w: 1.2, h: 2.4, arch: true }] : [{ x: 0, y: 0.05, w: 2.4, h: 4.2, arch: true, door: true }])], cloth, { thick: 0.7 }); s.box(wide + 0.4, 0.35, 0.5, cloth, 0, h, 0); });
    s.box(wide - 0.3, 0.3, wide - 0.3, lead, 0, h - 0.05, 0).pole(r * 1.02, wide * 0.1, cloth, 0, h, 0, { sides: 48 });
    ROUND(r * 1.02, 16, (x, z, a) => s.box(0.7, 1.3, 0.16, 'glass', x, h + wide * 0.05, z, [0, a, 0]));
    s.put(dome(r, 0.92), lead, [0, h + wide * 0.1, 0]).pole(0.09, 2, 'gold', 0, h + wide * 0.1 + r * 0.92, 0).put(new THREE.SphereGeometry(0.28, 20, 14), 'gold', [0, h + wide * 0.1 + r * 0.92 + 0.6, 0]).put(new THREE.TorusGeometry(0.34, 0.07, 10, 30, Math.PI * 1.5), 'gold', [0, h + wide * 0.1 + r * 0.92 + 2.2, 0], [0, 0, Math.PI * 0.75]);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s.put(dome(wide * 0.11), lead, [x * wide * 0.37, h + 0.1, z * wide * 0.37]);
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]].slice(0, minarets)) s.from([x * (wide / 2 + 1.2), 0, z * (wide / 2 - 0.6)], 0, () => {
      const up = wide * 1.25;
      s.box(2.5, h * 0.8, 2.5, cloth, 0, h * 0.4, 0).pole(1.15, up - h * 0.8, cloth, 0, h * 0.8, 0, { top: 0.85, sides: 20 });
      for (const y of [0.66, 0.84]) s.pole(0.95, 0.9, cloth, 0, up * y - 0.9, 0, { top: 1.6, sides: 20 }).pole(1.62, 0.75, cloth, 0, up * y, 0, { sides: 20 });
      s.put(new THREE.ConeGeometry(1.05, 4.6, 24), lead, [0, up + 2.3, 0]).pole(0.05, 1.2, 'gold', 0, up + 4.5, 0);
    });
    return { foot: [wide / 2 + 2.4, wide / 2 + 0.8], top: h + r * 1.3 };
  },
  hut(s, { wide = 5, walls = 'planks', tint = null, roof = 'thatch' }) {
    const r = wide / 2;
    s.pole(r, 2.1, [walls, { tint }], 0, 0, 0, { sides: 40 }).box(1, 1.85, 0.25, ['planks', { tint: '#3d2c1d' }], 0, 0.92, r - 0.02).box(1.2, 0.14, 0.3, 'bark', 0, 1.92, r);
    s.lathe([[r + 0.75, 1.75], [r + 0.8, 1.95], [r * 0.55, 3.4], [0.12, 4.5], [0, 4.55]], roof).lathe([[0, 2.3], [r + 0.75, 1.75]], roof);
    ROUND(r + 0.02, 10, (x, z) => s.pole(0.08, 2.1, 'bark', x, 0, z, { sides: 10 }));
    return { foot: [r + 0.2, r + 0.2], top: 4.5 };
  },
  tent(s, { wide = 4, deep = 5, tint = '#c9b48b' }) {
    const h = wide * 0.62, slope = Math.atan2(h, wide / 2), long = h / Math.sin(slope), cloth = ['cloth', { tint }];
    for (const k of [-1, 1]) s.box(long + 0.1, 0.03, deep, cloth, (k * wide) / 4, h / 2, 0, [0, 0, -k * slope]);
    s.put(new THREE.ExtrudeGeometry(new THREE.Shape([[-wide / 2, 0], [wide / 2, 0], [0, h]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.03, bevelEnabled: false }), cloth, [0, 0, -deep / 2]);
    for (const z of [-deep / 2, deep / 2]) s.pole(0.045, h + 0.25, 'bark', 0, 0, z, { sides: 12 });
    return { foot: [wide / 2, deep / 2], top: h };
  },
  pyramid(s, { wide = 60, steps = 34, walls = 'stone', tint = '#c9ad7b' }) {
    const high = (wide * 0.62) / steps;
    for (let i = 0; i < steps; i++) s.box(wide * (1 - i / steps), high, wide * (1 - i / steps), [walls, { tint, size: 1.6 }], 0, (i + 0.5) * high, 0);
    return { foot: [wide / 2, wide / 2], top: wide * 0.62 };
  },
  bridge(s, { wide = 4, long = 18, walls = 'stone' }) {
    const r = long * 0.3, h = r * 0.72 + 0.9, top = Array.from({ length: 21 }, (_, i) => { const t = i / 20; return [(t - 0.5) * long, 0.25 + h * Math.sin(Math.PI * t) ** 0.8]; }), shape = new THREE.Shape([[-long / 2, -1.5], ...top, [long / 2, -1.5]].map(([x, y]) => new THREE.Vector2(x, y))), hole = new THREE.Path();
    hole.moveTo(-r, -1.4);
    hole.absellipse(0, -0.2, r, r * 0.72, Math.PI, 0, true);
    hole.lineTo(r, -1.4);
    shape.holes.push(hole);
    s.put(new THREE.ExtrudeGeometry(shape, { depth: wide, bevelEnabled: false, curveSegments: 30 }), walls, [0, 0, -wide / 2]);
    for (const k of [-1, 1]) for (let i = 0; i < 20; i++) { const [a, b] = [top[i], top[i + 1]]; s.box(Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.05, 0.85, 0.3, walls, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.4, k * (wide / 2 - 0.15), [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])]); }
    return { foot: [long / 2, wide / 2], top: h, over: (x) => 0.25 + h * Math.sin(Math.PI * Math.min(1, Math.max(0, x / long + 0.5))) ** 0.8 };
  },
  wall(s, { wide = 10, tall = 2.4, walls = 'brick', tint = null }) {
    s.box(wide, tall, 0.4, [walls, { tint }], 0, tall / 2, 0).box(wide + 0.1, 0.12, 0.56, 'stone', 0, tall + 0.06, 0);
    return { foot: [wide / 2, 0.3], top: tall };
  },
  windmill(s, { tall = 9, walls = 'plaster', tint = '#efe9dc', roof = 'thatch' }) {
    s.pole(2.7, tall, [walls, { tint }], 0, 0, 0, { top: 1.9, sides: 40 }).put(new THREE.ConeGeometry(2.5, 2.4, 40), roof, [0, tall + 1.2, 0]).box(1, 2, 0.3, ['planks', { tint: '#4a3524' }], 0, 1, 2.6);
    for (const y of [3.6, 6]) s.box(0.7, 0.9, 0.2, 'glass', 0, y, 2.72 - (y / tall) * 0.8);
    s.pole(0.16, 1.4, 'bark', 0, tall - 0.9, 2.3, { turn: [Math.PI / 2, 0, 0] });
    return { foot: [2.9, 2.9], top: tall + 2, sails: [0, tall - 0.2, 2.95] };
  },
};

/** Yapı. Ön yüzü +z'ye bakar. `lights` 0–1: pencerelerdeki ışık; `tween` ile yanar. */
export class Building extends Body {
  constructor(kind = 'house', { lights = 0, seed = 1, x, y, z, spin, scale, ...given } = {}) {
    if (!BUILDINGS[kind]) throw new Error(`Building: there is no "${kind}"; use ${Object.keys(BUILDINGS).join(', ')}`);
    super(Object.fromEntries(Object.entries({ x, y, z, spin, scale, lights }).filter(([, value]) => value !== undefined)));
    const s = new Stack(), { foot, top, sails, over } = BUILDINGS[kind](s, { ...given, random: randomFrom(seed * 19 + 1) });
    Object.assign(this, { kind, foot, top, over, r: Math.max(top, ...foot) * 0.6 });
    this.raise = () => {
      this.panes = s.done(this);
      if (sails) this.turner(sails);
    };
  }

  /** Değirmenin kanatları. */
  turner(at) {
    const s = new Stack(), hub = new THREE.Group(), holder = { part: (shape, material) => { const mesh = new THREE.Mesh(shape, material); mesh.receiveShadow = true; this.parts.push({ mesh, material, follow: false, solid: 1 }); hub.add(mesh); } };
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, [c, n] = [Math.cos(a), Math.sin(a)]; s.box(0.14, 6, 0.14, 'bark', -n * 3, c * 3, 0, [0, 0, a]).box(1.1, 4.6, 0.04, ['cloth', { tint: '#e7dcc4' }], -n * 3.6 + c * 0.6, c * 3.6 + n * 0.6, 0.02, [0, 0, a]); }
    s.done(holder);
    hub.position.set(...at);
    this.object.add(hub);
    this.hub = hub;
  }

  settle() { super.settle(); if (this.hub && this.space) this.hub.rotation.z = (this.space.time ?? 0) * 0.35 * (this.space.wind ?? 1); }

  refresh() {
    super.refresh();
    for (const pane of this.panes ?? []) pane.emissive.setRGB(1, 0.5, 0.17).multiplyScalar(0.3 * Math.max(0, this.lights));
  }

  centre() { return super.centre().add(new THREE.Vector3(0, this.top * 0.45 * this.wide, 0)); }
}

/** Oda: kamera önden (+z) bakar, ön duvar içeriden görünür ama kamerayı kapatmaz. Pencerelerden gerçek güneş girer. */
export class Room extends Body {
  constructor({ wide = 6.4, deep = 5.2, tall = 2.9, floor = 'planks', walls = 'plaster', tint = '#e6dccb', ceiling = 'plaster', windows = ['left'], door = null, beams = false, trim = '#6a4d33', style = 'plain', ...more } = {}) {
    super(more);
    const list = [windows].flat(), sides = ['left', 'right', 'back', 'front'];
    for (const side of [...list, ...(door ? [door] : [])]) if (!sides.includes(side)) throw new Error(`Room: windows and door are walls: ${sides.join(', ')}`);
    Object.assign(this, { size: [wide, tall, deep], room: true, foot: [wide / 2 + 0.3, deep / 2 + 0.3], r: wide / 2 });
    const s = new Stack(), cloth = [walls, walls === 'plaster' ? { tint } : {}], frame = ['planks', { tint: trim, size: 0.5 }], arch = style === 'old', inside = { wide, tall, deep };
    for (const [side, long, at, turn] of [['back', wide, [0, 0, -deep / 2], 0], ['left', deep, [-wide / 2, 0, 0], Math.PI / 2], ['right', deep, [wide / 2, 0, 0], -Math.PI / 2], ['front', wide, [0, 0, deep / 2], Math.PI]]) s.from(at, turn, () => {
      const holes = [], many = list.includes(side) ? Math.max(1, Math.round(long / 2.7)) : 0;
      for (let i = 0; i < many; i++) holes.push({ x: ((i + 0.5) / many - 0.5) * long * 0.94, y: 0.85, w: 1.25, h: Math.min(1.65, tall - 1.15), arch });
      if (door === side) { const x = many ? long * 0.5 - 0.9 : 0; for (let i = holes.length - 1; i >= 0; i--) if (Math.abs(holes[i].x - x) < 1.3) holes.splice(i, 1); holes.push({ x, y: 0.02, w: 0.95, h: 2.1, door: true }); }
      if (side === 'front' && !holes.length) s.put(new THREE.PlaneGeometry(long, tall), cloth, [0, tall / 2, 0]); else wall(s, long, tall, holes, cloth, { trim: frame, glass: false, thick: 0.28 });
      if (side !== 'front') s.box(long, 0.13, 0.03, frame, 0, 0.065, 0.015);
    });
    s.put(new THREE.PlaneGeometry(wide, deep), floor, [0, 0.012, 0], [-Math.PI / 2, 0, 0]).put(new THREE.PlaneGeometry(wide, deep), [ceiling, ceiling === 'plaster' ? { tint: '#efeae0' } : {}], [0, tall, 0], [Math.PI / 2, 0, 0]);
    // Tavanın ve ön duvarın dışından ışık sızmaz.
    s.box(wide + 0.8, 0.2, deep + 0.8, 'concrete', 0, tall + 0.35, 0);
    if (beams) for (let i = 0; i < Math.round(wide / 1.1); i++) s.box(0.16, 0.2, deep, frame, ((i + 0.5) / Math.round(wide / 1.1) - 0.5) * wide, tall - 0.1, 0);
    this.inside = inside;
    this.raise = () => s.done(this, { inward: true });
  }

  /** Nokta odanın içinde mi? */
  holds({ x, y, z }) { const [w, h, d] = this.size; return Math.abs(x - this.x) < w / 2 && Math.abs(z - this.z) < d / 2 + 2.5 && y > -0.2 && y < h; }
}

const oak = ['planks', { tint: '#8a5f3c', size: 0.5 }], dark = ['planks', { tint: '#5a3b25', size: 0.5 }];
/** Eşyalar: ölçüleri gerçektir, y = 0 yere değdikleri yerdir. `top` üstüne bir şey konacak yükseklik. */
const PROPS = {
  table: (s, { wide = 1.6, deep = 0.85, cloth = oak }) => { s.box(wide, 0.05, deep, cloth, 0, 0.735, 0).box(wide - 0.16, 0.09, deep - 0.16, cloth, 0, 0.665, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(0.075, 0.71, 0.075, cloth, x * (wide / 2 - 0.09), 0.355, z * (deep / 2 - 0.09)); return { top: 0.76, foot: [wide / 2, deep / 2] }; },
  round: (s, { wide = 1.1, cloth = oak }) => { s.pole(wide / 2, 0.045, cloth, 0, 0.715, 0, { sides: 56 }).pole(0.07, 0.7, cloth, 0, 0.02, 0).pole(0.3, 0.05, cloth, 0, 0, 0); return { top: 0.76, foot: [wide / 2, wide / 2] }; },
  chair: (s, { cloth = oak }) => { s.box(0.44, 0.04, 0.44, cloth, 0, 0.44, 0); for (const x of [-1, 1]) { s.box(0.045, 0.44, 0.045, cloth, x * 0.19, 0.22, 0.19).box(0.045, 0.95, 0.045, cloth, x * 0.19, 0.475, -0.19).box(0.025, 0.03, 0.34, cloth, x * 0.19, 0.2, 0); } for (const y of [0.62, 0.75, 0.88]) s.box(0.36, 0.06, 0.02, cloth, 0, y, -0.19); return { top: 0.46, foot: [0.22, 0.22] }; },
  bench: (s, { wide = 1.6, cloth = oak }) => { s.box(wide, 0.06, 0.38, cloth, 0, 0.43, 0); for (const x of [-1, 1]) s.box(0.07, 0.4, 0.34, cloth, x * (wide / 2 - 0.16), 0.2, 0); return { top: 0.46, foot: [wide / 2, 0.2] }; },
  bed: (s, { tint = '#6f86a0', cloth = dark }) => { s.box(1.05, 0.12, 2.05, cloth, 0, 0.27, 0).box(1.05, 0.85, 0.06, cloth, 0, 0.43, -1.02).box(1.05, 0.5, 0.06, cloth, 0, 0.25, 1.02).put(round(0.98, 0.18, 1.96, 0.07), ['cloth', { tint: '#e9e4da', size: 0.4 }], [0, 0.42, 0]).put(round(1.04, 0.1, 1.35, 0.045), ['cloth', { tint, size: 0.4 }], [0, 0.5, 0.3]).put(round(0.62, 0.14, 0.38, 0.065), ['cloth', { tint: '#f2eee6', size: 0.4 }], [0, 0.56, -0.74]); return { top: 0.56, foot: [0.53, 1.03] }; },
  shelf: (s, { wide = 1.2, tall = 2, cloth = dark, random }) => {
    for (const x of [-1, 1]) s.box(0.03, tall, 0.3, cloth, x * (wide / 2), tall / 2, 0);
    s.box(wide, tall, 0.015, cloth, 0, tall / 2, -0.145);
    const rows = Math.round(tall / 0.38), tints = ['#7c2f2b', '#2f4b66', '#3e5a3c', '#a1793a', '#5b4268', '#c9b892', '#37322e'];
    for (let i = 0; i <= rows; i++) { const y = (i / rows) * (tall - 0.03) + 0.015; s.box(wide, 0.025, 0.3, cloth, 0, y, 0); for (let x = -wide / 2 + 0.05; i < rows && x < wide / 2 - 0.1 - random() * 0.25; ) { const w = 0.022 + random() * 0.035, h = 0.2 + random() * 0.1; s.box(w * 0.94, h, 0.17 + random() * 0.05, ['leather', { tint: tints[Math.floor(random() * tints.length)], size: 0.5 }], x + w / 2, y + 0.013 + h / 2, 0.02); x += w; } }
    return { top: tall, foot: [wide / 2, 0.16] };
  },
  cabinet: (s, { wide = 1, tall = 0.95, cloth = oak }) => { s.box(wide, tall - 0.06, 0.45, cloth, 0, tall / 2, 0).box(wide + 0.06, 0.04, 0.5, cloth, 0, tall - 0.02, 0); for (const x of [-1, 1]) s.box(wide * 0.45, tall - 0.2, 0.02, cloth, x * wide * 0.24, tall / 2 - 0.01, 0.235).put(new THREE.SphereGeometry(0.018, 14, 10), 'gold', [x * 0.05, tall / 2, 0.26]); return { top: tall, foot: [wide / 2, 0.25] }; },
  lamp: (s, { tint = '#e9d3a4' }) => { s.pole(0.12, 0.02, 'iron').pole(0.012, 0.34, 'iron', 0, 0.02, 0).lathe([[0.15, 0.3], [0.1, 0.5]], ['cloth', { tint, size: 0.3 }]); return { top: 0.5, lamp: { y: 0.4, power: 0.5, bulb: 0.028 } }; },
  streetlamp: (s) => { s.pole(0.13, 0.5, 'iron', 0, 0, 0, { top: 0.08 }).pole(0.05, 3.2, 'iron', 0, 0.5, 0, { top: 0.04 }).pole(0.1, 0.42, 'glass', 0, 3.74, 0, { top: 0.15, sides: 6 }).put(new THREE.ConeGeometry(0.22, 0.2, 6), 'iron', [0, 4.26, 0]).pole(0.12, 0.04, 'iron', 0, 3.7, 0); return { top: 4.3, lamp: { y: 3.95, power: 2.2, bulb: 0.17 } }; },
  candle: (s) => { s.pole(0.055, 0.012, 'gold').pole(0.02, 0.05, 'gold', 0, 0.01, 0).pole(0.014, 0.16, ['plaster', { tint: '#f0e6cf', size: 0.2 }], 0, 0.05, 0); return { top: 0.21, fire: { y: 0.215, size: 0.05, light: 7 } }; },
  lantern: (s) => { s.pole(0.085, 0.03, 'iron').pole(0.085, 0.03, 'iron', 0, 0.22, 0).put(new THREE.ConeGeometry(0.08, 0.06, 20), 'iron', [0, 0.28, 0]).put(new THREE.TorusGeometry(0.05, 0.005, 8, 24), 'iron', [0, 0.34, 0]); ROUND(0.075, 4, (x, z) => s.pole(0.005, 0.2, 'iron', x, 0.03, z, { sides: 8 })); return { top: 0.3, fire: { y: 0.06, size: 0.1, light: 5 } }; },
  torch: (s) => { s.pole(0.025, 1.5, 'bark', 0, 0, 0, { top: 0.035 }).pole(0.05, 0.16, ['cloth', { tint: '#3a2d22', size: 0.2 }], 0, 1.42, 0, { top: 0.065 }); return { top: 1.6, fire: { y: 1.55, size: 0.32, light: 4 } }; },
  campfire: (s, { random }) => { ROUND(0.52, 10, (x, z, a) => s.put(new THREE.IcosahedronGeometry(0.13 + random() * 0.05, 2).scale(1.1, 0.75, 1), 'rock', [x, 0.06, z], [a, a * 2, 0])); for (let i = 0; i < 6; i++) { const a = i * 1.05; s.pole(0.05, 0.75, 'bark', Math.sin(a) * 0.16, -0.16, Math.cos(a) * 0.16, { sides: 12, turn: [Math.cos(a) * -0.75, 0, Math.sin(a) * 0.75] }); } return { top: 0.4, foot: [0.7, 0.7], fire: { y: 0.16, size: 0.85, light: 2.2 }, sparks: 1 }; },
  fireplace: (s, { walls = 'stone' }) => { for (const x of [-1, 1]) s.box(0.35, 1.1, 0.5, walls, x * 0.72, 0.55, 0); s.box(1.9, 0.18, 0.6, walls, 0, 1.19, 0).box(1.3, 1.6, 0.4, walls, 0, 2.08, -0.04).box(1.1, 1.1, 0.06, ['rock', { tint: '#1d1a18' }], 0, 0.55, -0.22).box(1.8, 0.06, 0.75, walls, 0, 0.03, 0.08); for (let i = 0; i < 4; i++) s.pole(0.055, 0.7, 'bark', -0.35, -0.24 + (i % 2) * 0.09, (i - 1.5) * 0.07, { sides: 12, turn: [0, (i - 1.5) * 0.15, Math.PI / 2] }); return { top: 1.28, foot: [0.95, 0.4], fire: { y: 0.16, size: 0.6, light: 3.4 }, sparks: 1 }; },
  barrel: (s) => { s.lathe([[0, 0], [0.27, 0], [0.335, 0.3], [0.345, 0.45], [0.335, 0.6], [0.27, 0.9], [0.24, 0.9], [0.24, 0.87], [0, 0.87]], ['planks', { tint: '#7c5533', size: 0.5 }]); for (const [y, r] of [[0.14, 0.307], [0.32, 0.342], [0.58, 0.342], [0.76, 0.307]]) s.put(new THREE.CylinderGeometry(r, r, 0.045, 48, 1, true), 'iron', [0, y, 0]); return { top: 0.9, foot: [0.3, 0.3] }; },
  crate: (s, { size = 0.7 }) => { s.box(size * 0.94, size * 0.94, size * 0.94, oak, 0, size / 2, 0); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s.box(size * 0.11, size, size * 0.11, dark, x * size * 0.45, size / 2, z * size * 0.45); for (const y of [0.055, 0.945]) for (const k of [-1, 1]) s.box(size, size * 0.11, size * 0.05, dark, 0, y * size, k * size * 0.48).box(size * 0.05, size * 0.11, size, dark, k * size * 0.48, y * size, 0); return { top: size, foot: [size / 2, size / 2] }; },
  chest: (s) => { s.box(0.9, 0.42, 0.5, dark, 0, 0.21, 0).put(new THREE.CylinderGeometry(0.25, 0.25, 0.9, 32, 1, false, 0, Math.PI), dark, [0, 0.42, 0], [0, 0, Math.PI / 2]); for (const x of [-0.36, 0, 0.36]) s.box(0.06, 0.43, 0.515, 'iron', x, 0.215, 0).put(new THREE.CylinderGeometry(0.258, 0.258, 0.06, 32, 1, false, 0, Math.PI), 'iron', [x, 0.42, 0], [0, 0, Math.PI / 2]); s.box(0.1, 0.13, 0.03, 'gold', 0, 0.39, 0.265); return { top: 0.67, foot: [0.45, 0.26] }; },
  pot: (s, { tint = '#a85f3a', size = 0.5 }) => { s.lathe([[0, 0], [0.16, 0], [0.3, 0.2], [0.34, 0.42], [0.27, 0.66], [0.15, 0.82], [0.17, 0.95], [0.21, 1], [0.18, 1], [0.13, 0.9], [0.12, 0.8], [0, 0.78]].map(([x, y]) => [x * size, y * size]), ['plaster', { tint, size: 0.3 }]); return { top: size, foot: [size * 0.3, size * 0.3] }; },
  cup: (s, { tint = '#d9d3c6' }) => { s.lathe([[0, 0], [0.03, 0], [0.038, 0.05], [0.04, 0.09], [0.036, 0.09], [0.033, 0.02], [0, 0.015]], ['plaster', { tint, size: 0.2, rough: -0.5 }]).put(new THREE.TorusGeometry(0.022, 0.005, 10, 24), ['plaster', { tint, size: 0.2, rough: -0.5 }], [0.045, 0.048, 0]); return { top: 0.09 }; },
  book: (s, { tint = '#7c2f2b', open = false }) => { if (open) for (const k of [-1, 1]) s.box(0.16, 0.012, 0.23, ['leather', { tint, size: 0.4 }], k * 0.082, 0.008, 0, [0, 0, k * 0.06]).box(0.15, 0.022, 0.215, ['plaster', { tint: '#efe6d2', size: 0.2 }], k * 0.078, 0.022, 0, [0, 0, k * 0.08]); else s.box(0.17, 0.04, 0.24, ['leather', { tint, size: 0.4 }], 0, 0.02, 0).box(0.165, 0.03, 0.232, ['plaster', { tint: '#e9dfc8', size: 0.2 }], 0.005, 0.02, 0); return { top: 0.04 }; },
  board: (s, { wide = 2.6, tint = '#23382f' }) => { for (const k of [-1, 1]) s.box(0.06, 0.95, 0.05, dark, k * (wide / 2 + 0.02), 0.47, 0.005).box(0.07, 0.05, 0.6, dark, k * (wide / 2 + 0.02), 0.03, 0.005); s.box(wide, 1.2, 0.03, ['plaster', { tint, size: 0.6 }], 0, 1.55, 0); for (const y of [0.93, 2.17]) s.box(wide + 0.1, 0.06, 0.05, dark, 0, y, 0.005); for (const k of [-1, 1]) s.box(0.06, 1.3, 0.05, dark, k * (wide / 2 + 0.02), 1.55, 0.005); return { top: 2.2 }; },
  rug: (s, { wide = 2.4, deep = 1.6, tint = '#8e3b33' }) => { s.box(wide, 0.014, deep, ['cloth', { tint, size: 0.8 }], 0, 0.02, 0).box(wide - 0.3, 0.016, deep - 0.3, ['cloth', { tint: '#c9a46a', size: 0.8 }], 0, 0.021, 0).box(wide - 0.38, 0.018, deep - 0.38, ['cloth', { tint, size: 0.8 }], 0, 0.022, 0); return { top: 0.03 }; },
  fence: (s, { wide = 6, cloth = ['planks', { tint: '#8d7a63', size: 0.5 }] }) => { const many = Math.round(wide / 1.6); for (let i = 0; i <= many; i++) s.box(0.11, 1.15, 0.11, cloth, (i / many - 0.5) * wide, 0.55, 0); for (const y of [0.4, 0.68, 0.96]) s.box(wide, 0.09, 0.04, cloth, 0, y, 0.06); return { top: 1.1, foot: [wide / 2, 0.15] }; },
  well: (s) => { s.lathe([[0.62, 0], [0.9, 0], [0.9, 0.8], [0.62, 0.8], [0.62, 0]], 'stone').pole(0.62, 0.02, ['lava', { tint: '#0a1418' }], 0, 0.3, 0); for (const k of [-1, 1]) s.box(0.12, 2.1, 0.12, dark, k * 0.78, 1.05, 0).box(1.05, 0.06, 1.9, 'thatch', 0, 2.4, 0, [0, 0, 0]) ; s.pole(0.07, 1.6, 'bark', -0.8, 0.85, 0, { turn: [0, 0, Math.PI / 2] }).pole(0.015, 0.7, 'cloth', 0, 0.95, 0.07); return { top: 0.8, foot: [0.95, 0.95] }; },
  cart: (s) => { s.box(1.1, 0.07, 1.9, oak, 0, 0.78, 0); for (const k of [-1, 1]) { s.box(0.05, 0.42, 1.9, oak, k * 0.55, 1, 0).box(0.07, 0.07, 1.5, dark, k * 0.38, 0.76, 1.6).put(new THREE.TorusGeometry(0.52, 0.045, 12, 48), dark, [k * 0.68, 0.56, 0], [0, Math.PI / 2, 0]).pole(0.09, 0.14, dark, k * 0.68, 0.49, 0, { turn: [0, 0, Math.PI / 2] }); for (let i = 0; i < 5; i++) s.box(0.035, 1.02, 0.05, dark, k * 0.68, 0.56, 0, [(i * Math.PI) / 5, 0, 0]); } s.box(1.1, 0.42, 0.05, oak, 0, 1, -0.95); return { top: 0.82, foot: [0.75, 1] }; },
  boat: (s, { long = 4.6, tint = '#7a5233' }) => {
    const shape = new THREE.BufferGeometry(), at = [], index = [], rows = 28, cols = 13, line = (u, v, out) => { const w = 0.85 * Math.sin(Math.PI * Math.min(1, 0.06 + u * 0.97)) ** 0.62 * (u > 0.5 ? 1 : 0.92 + 0.08 * u), a = (v - 0.5) * Math.PI, rise = 0.16 + 0.42 * (u * 2 - 1) ** 2, hollow = Math.cos(a) ** 0.8; return [Math.sin(a) * w * (1 - 0.15 * hollow) - Math.sign(Math.sin(a)) * out, 0.5 + rise - hollow * (0.62 + rise * 0.7) + out * hollow * 1.2, (u - 0.5) * long]; };
    for (const out of [0, 0.045]) { const first = at.length / 3; for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) at.push(...line(i / rows, j / cols, out)); for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = first + i * (cols + 1) + j, b = a + cols + 1; if (out) index.push(a, b, a + 1, a + 1, b, b + 1); else index.push(a, a + 1, b, a + 1, b + 1, b); } }
    for (const j of [0, cols]) for (let i = 0; i < rows; i++) { const a = i * (cols + 1) + j, b = a + cols + 1, off = (rows + 1) * (cols + 1); if (j) index.push(a, a + off, b, b, a + off, b + off); else index.push(a, b, a + off, b, b + off, a + off); }
    shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    shape.setIndex(index);
    shape.computeVertexNormals();
    s.put(shape, ['planks', { tint, size: 0.6 }]);
    for (const z of [-0.9, 0.1, 1.1]) s.box(1.45 - Math.abs(z) * 0.2, 0.04, 0.24, oak, 0, 0.42, z);
    return { top: 0.44, foot: [0.8, long / 2], float: -0.3 };
  },
  column: (s, { tall = 4, walls = 'marble' }) => { s.box(1, 0.2, 1, walls, 0, 0.1, 0).pole(0.38, tall - 0.6, walls, 0, 0.2, 0, { top: 0.32, sides: 40 }).pole(0.34, 0.2, walls, 0, tall - 0.4, 0, { top: 0.5 }).box(1.05, 0.2, 1.05, walls, 0, tall - 0.1, 0); return { top: tall, foot: [0.5, 0.5] }; },
  sign: (s) => { s.pole(0.05, 1.7, 'bark', 0, 0, 0, { sides: 12 }).box(0.95, 0.4, 0.05, oak, 0, 1.45, 0.06); return { top: 1.7 }; },
  hay: (s) => { s.put(round(1.1, 0.65, 0.75, 0.12), ['thatch', { size: 0.5 }], [0, 0.32, 0]); return { top: 0.65, foot: [0.55, 0.38] }; },
  anvil: (s) => { s.pole(0.26, 0.5, 'bark').box(0.3, 0.1, 0.22, 'iron', 0, 0.55, 0).box(0.16, 0.14, 0.14, 'iron', 0, 0.66, 0).box(0.55, 0.12, 0.2, 'steel', 0, 0.78, 0).put(new THREE.ConeGeometry(0.09, 0.3, 24), 'steel', [0.4, 0.79, 0], [0, 0, -Math.PI / 2]); return { top: 0.84, foot: [0.28, 0.28] }; },
  sword: (s) => { s.box(0.045, 0.82, 0.008, ['steel', { size: 0.3 }], 0, 0.5, 0).box(0.2, 0.03, 0.035, 'gold', 0, 0.09, 0).pole(0.014, 0.16, ['leather', { tint: '#3a2416', size: 0.3 }], 0, -0.08, 0).put(new THREE.SphereGeometry(0.024, 16, 12), 'gold', [0, -0.09, 0]); return { top: 0.9 }; },
};

/** Kenarları yumuşak kutu. */
function round(w, h, d, r) {
  const shape = new THREE.BoxGeometry(w, h, d, 10, 6, 10), at = shape.getAttribute('position'), normal = shape.getAttribute('normal'), v = new THREE.Vector3(), c = new THREE.Vector3(w, h, d).multiplyScalar(0.5).subScalar(r);
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    const near = v.clone().clamp(c.clone().negate(), c), n = v.sub(near).normalize();
    at.setXYZ(i, near.x + n.x * r, near.y + n.y * r, near.z + n.z * r);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return shape;
}

/** Eşya. `power` lambanın ya da ateşin gücüdür (0–1) ve `tween` ile yanar. */
export class Prop extends Cluster {
  constructor(kind = 'table', { matter, tint, seed = 1, power = 1, x, y, z, spin, tilt, lean, scale, ...given } = {}) {
    if (!PROPS[kind]) throw new Error(`Prop: there is no "${kind}"; use ${Object.keys(PROPS).join(', ')}`);
    super([], Object.fromEntries(Object.entries({ x, y, z, spin, tilt, lean, scale, power }).filter(([, value]) => value !== undefined)));
    const s = new Stack(), more = { ...given, random: randomFrom(seed * 37 + 3), ...(tint && { tint }), ...((matter || tint) && { cloth: [matter ?? 'planks', { tint: tint ?? null, size: 0.5 }] }), ...(matter && { walls: matter }) };
    const { top, foot = null, fire, lamp, sparks, float = 0 } = PROPS[kind](s, more);
    Object.assign(this, { kind, top, foot, float, r: Math.max(0.15, top / 2, ...(foot ?? [0])) });
    this.raise = () => s.done(this);
    if (fire) this.glow = this.add(new Effect('fire', { ...fire, seed }));
    if (sparks) this.add(new Effect('sparks', { y: 0.3, size: 0.8, seed }));
    if (lamp) this.glow = this.add(new Lamp(lamp));
    if (this.glow) this.full = lamp?.power ?? 1;
  }

  settle() {
    super.settle();
    // Tekne suyun üstünde yüzer ve dalgayla yatar.
    const { space } = this;
    if (this.float && space?.land?.wet && space.land.height(this.x, this.z) < -0.3) {
      const time = space.time ?? 0, at = (dx, dz) => space.land.wave(this.x + dx, this.z + dz, time);
      this.object.position.y = this.y + at(0, 0) + this.float;
      this.object.rotation.x += Math.atan2(at(0, -1) - at(0, 1), 2) * 0.8;
      this.object.rotation.z += Math.atan2(at(1, 0) - at(-1, 0), 2) * 0.8;
    }
  }

  refresh() {
    if (this.glow) for (const one of this.bodies) one.power = this.power * (one === this.glow ? this.full : 1);
    super.refresh();
  }

  centre() { return super.centre().add(new THREE.Vector3(0, this.top * 0.5 * this.wide, 0)); }
}
