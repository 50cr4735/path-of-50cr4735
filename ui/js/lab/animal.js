// Hayvan: dört ayaklılar ve kuşlar. Bedeni kilden örülür, iskeletle yürür, koşar, otlar, yatar, uçar.
import { ease, lerp, unit } from '../video/look.js';
import { tween } from './flow.js';
import { grade } from './grade.js';
import { dress } from './matter.js';
import { now } from './node.js';
import { around, bind, blob, field, mesh, tube } from './sculpt.js';
import { Body, placeOf } from './space.js';

const RAD = Math.PI / 180;
/**
 * Ölçüler omuz yüksekliği 1 iken: `long` gövde boyu, `body` gövde kalınlığı, `neck` boynun boyu ve dikliği, `head` başın boyu,
 * `snout` burun payı, `leg` bacak kalınlığı, `tail` kuyruk boyu, `ear` kulak boyu.
 */
const KINDS = {
  horse: { tall: 1.5, long: 1.02, body: 0.2, neck: [0.5, 52], thick: 0.11, head: 0.36, snout: 0.62, leg: 0.05, tail: 0.66, tailR: 0.062, ear: 0.1, mane: true, coat: '#6b4327', hoof: true },
  donkey: { tall: 1.15, long: 1, body: 0.2, neck: [0.42, 46], thick: 0.1, head: 0.38, snout: 0.6, leg: 0.05, tail: 0.38, tailR: 0.022, ear: 0.22, mane: true, coat: '#7d7368', hoof: true },
  cow: { tall: 1.4, long: 1.12, body: 0.26, neck: [0.28, 18], thick: 0.15, head: 0.36, snout: 0.58, leg: 0.06, tail: 0.5, tailR: 0.02, ear: 0.13, horn: 0.16, coat: '#f0ebe2', patch: '#2b2320', hoof: true },
  sheep: { tall: 0.75, long: 1.05, body: 0.33, neck: [0.24, 40], thick: 0.15, head: 0.3, snout: 0.5, leg: 0.05, tail: 0.14, tailR: 0.05, ear: 0.13, coat: '#e6dfd0', skin: '#3a322c', woolly: true, hoof: true },
  goat: { tall: 0.75, long: 1, body: 0.22, neck: [0.34, 50], thick: 0.09, head: 0.32, snout: 0.55, leg: 0.045, tail: 0.14, tailR: 0.04, ear: 0.16, horn: 0.24, coat: '#8b6a48', hoof: true },
  deer: { tall: 1.15, long: 0.98, body: 0.18, neck: [0.46, 56], thick: 0.08, head: 0.3, snout: 0.58, leg: 0.036, tail: 0.1, tailR: 0.035, ear: 0.14, antler: 0.5, coat: '#8f5f37', belly: '#d9c3a0', hoof: true },
  dog: { tall: 0.58, long: 1.02, body: 0.2, neck: [0.26, 46], thick: 0.12, head: 0.42, snout: 0.42, leg: 0.052, tail: 0.46, tailR: 0.032, up: 1, ear: 0.13, coat: '#a5713d', belly: '#e9d9bd' },
  wolf: { tall: 0.8, long: 1.08, body: 0.21, neck: [0.25, 36], thick: 0.16, head: 0.42, snout: 0.5, leg: 0.05, tail: 0.5, tailR: 0.055, ear: 0.13, coat: '#6c6862', belly: '#bdb6a9' },
  fox: { tall: 0.42, long: 1.15, body: 0.2, neck: [0.26, 38], thick: 0.12, head: 0.42, snout: 0.5, leg: 0.045, tail: 0.85, tailR: 0.1, ear: 0.2, coat: '#b9581f', belly: '#efe5d5' },
  cat: { tall: 0.28, long: 1.25, body: 0.22, neck: [0.2, 42], thick: 0.14, head: 0.32, blunt: true, snout: 0.22, leg: 0.055, tail: 0.95, tailR: 0.045, up: 1, ear: 0.17, coat: '#8a7a68', belly: '#d8ccba' },
  lion: { tall: 1.1, long: 1.15, body: 0.21, neck: [0.27, 32], thick: 0.15, head: 0.3, snout: 0.38, blunt: true, leg: 0.062, tail: 0.8, tailR: 0.022, tuft: true, ear: 0.08, ruff: true, coat: '#b98a4c', belly: '#dcc295' },
  bear: { tall: 1.15, long: 1.2, body: 0.32, neck: [0.24, 20], thick: 0.2, head: 0.34, snout: 0.42, blunt: true, leg: 0.1, tail: 0.06, tailR: 0.05, ear: 0.08, coat: '#4a3020' },
  camel: { tall: 1.85, long: 0.92, body: 0.2, neck: [0.62, 38], thick: 0.08, head: 0.28, snout: 0.6, leg: 0.042, tail: 0.3, tailR: 0.018, ear: 0.05, hump: 0.2, coat: '#b88f5c' },
  elephant: { tall: 2.9, long: 1.02, body: 0.33, neck: [0.16, 20], thick: 0.19, head: 0.36, snout: 0.2, leg: 0.088, tail: 0.36, tailR: 0.016, trunk: 0.72, ear: 0.52, coat: '#77716b', bald: true, tusk: 0.3 },
  bird: { tall: 0.3, wing: true, coat: '#54626e', belly: '#d9d3c6' },
  eagle: { tall: 0.75, wing: true, coat: '#3c2a1c', belly: '#5a4028', crown: '#efe9dc' },
};
const LEGS = [['FR', -1, 1], ['FL', 1, 1], ['HR', -1, -1], ['HL', 1, -1]];

export class Animal extends Body {
  constructor(kind = 'horse', { tall, tint, patch, seed = 1, ...more } = {}) {
    const shape = KINDS[kind];
    if (!shape) throw new Error(`Animal: there is no "${kind}"; use ${Object.keys(KINDS).join(', ')}`);
    super(more);
    Object.assign(this, { kind, shape, tall: tall ?? shape.tall, coat: tint ?? shape.coat, patch: patch ?? shape.patch, seed, far3: 0, pace: 0, gait: 0, gaze: null, aim3: [0, 0], low: 0, rest: 0, fly: 0, want: { low: 0, rest: 0, fly: 0 }, r: ((tall ?? shape.tall) * (shape.long ?? 1)) / 2, foot: [0.1, 0.1] });
    if (this.y > 0.5 && shape.wing) this.fly = 1;
    this.layout();
    this.raise = () => this.build();
  }

  /** Kemikler. Gövde +z'ye bakar. */
  layout() {
    const { shape: k } = this, place = {}, bone = (name, up, at) => { place[name] = { up, at }; };
    if (k.wing) {
      bone('body', null, [0, 0.62, 0]); bone('neck', 'body', [0, 0.76, 0.2]); bone('head', 'neck', [0, 0.92, 0.3]); bone('tail', 'body', [0, 0.56, -0.28]);
      for (const [s, x] of [['R', -1], ['L', 1]]) { bone(`wing${s}`, 'body', [0.11 * x, 0.72, 0.1]); bone(`tip${s}`, `wing${s}`, [0.62 * x, 0.72, 0.12]); bone(`thigh${s}`, 'body', [0.09 * x, 0.46, 0]); bone(`shin${s}`, `thigh${s}`, [0.09 * x, 0.26, -0.03]); }
    } else {
      const y = 1 - k.body * 0.95, [far, rise] = k.neck, half = k.long / 2, root = [0, 1 - k.body * 0.55, half - 0.1], end = [0, root[1] + Math.sin(rise * RAD) * far, root[2] + Math.cos(rise * RAD) * far];
      bone('hips', null, [0, y, -half + 0.16]); bone('chest', 'hips', [0, y, 0.02]); bone('neck', 'chest', root); bone('mid', 'neck', root.map((v, i) => (v + end[i]) / 2)); bone('head', 'mid', end);
      bone('tail', 'hips', [0, 1 - k.body * 0.45, -half + 0.02]); bone('tail2', 'tail', [0, 1 - k.body * 0.45 - k.tail * 0.34, -half - k.tail * 0.18]);
      if (k.trunk) { const a = [0, end[1] - 0.1, end[2] + k.head * 0.72]; bone('nose', 'head', a); bone('nose2', 'nose', [0, a[1] - k.trunk * 0.45, a[2] + 0.05]); }
      for (const [s, x, f] of LEGS) { const z = f > 0 ? half - 0.16 : -half + 0.13, w = k.body * 0.55; bone(`thigh${s}`, f > 0 ? 'chest' : 'hips', [x * w, y - k.body * 0.2, z]); bone(`shin${s}`, `thigh${s}`, [x * w, 0.43, z + (f > 0 ? 0.01 : 0.03)]); bone(`foot${s}`, `shin${s}`, [x * w, 0.17, z - (f > 0 ? 0 : 0.06)]); }
    }
    const names = Object.keys(place);
    this.place = place;
    this.order = Object.fromEntries(names.map((name, i) => [name, i]));
    this.bones = names.map((name) => Object.assign(new THREE.Bone(), { name }));
    this.rig = new THREE.Group();
    names.forEach((name, i) => { const { up, at } = place[name], from = up ? place[up].at : [0, 0, 0]; this.bones[i].position.set(...at.map((v, c) => v - from[c])); (up ? this.bones[this.order[up]] : this.rig).add(this.bones[i]); });
    this.object.add(this.rig);
    this.bone = Object.fromEntries(this.bones.map((one) => [one.name, one]));
  }

  parts3() {
    const { shape: k, place } = this, at = (name) => place[name].at;
    if (k.wing) return [blob([0, 0.64, 0], [0.145, 0.15, 0.3], { bone: 'body', k: 0.05 }), tube([0, 0.72, 0.16], [0, 0.92, 0.3], 0.1, 0.08, { bone: 'neck', k: 0.06 }), blob([0, 0.94, 0.32], [0.088, 0.09, 0.105], { bone: 'head', k: 0.03 }), ...['R', 'L'].flatMap((s, i) => { const x = i ? 1 : -1; return [tube(at(`thigh${s}`), at(`shin${s}`), 0.062, 0.03, { bone: `thigh${s}`, k: 0.05 })]; })];
    const half = k.long / 2, y = 1 - k.body, [hz] = [at('head')[2]], hy = at('head')[1], drop = k.trunk ? 0.3 : 0.42, jaw = k.head * (k.blunt ? 0.74 : 1), nose = [0, hy - Math.sin(drop) * jaw, hz + Math.cos(drop) * jaw], wide = k.head * 0.25;
    const list = [
      blob([0, y, half * 0.52], [k.body * 0.82, k.body, half * 0.55], { bone: 'chest', k: 0.09 }), blob([0, y + 0.01, -half * 0.55], [k.body * 0.84, k.body * 0.95, half * 0.5], { bone: 'hips', k: 0.09 }), tube([0, y - 0.01, half * 0.4], [0, y, -half * 0.4], k.body * 0.9, k.body * 0.86, { bone: (x, b, z) => { const t = unit(z / half + 0.5); return { chest: t, hips: 1 - t }; }, k: 0.08 }),
      tube([0, at('neck')[1] - 0.05, at('neck')[2] - 0.04], at('mid'), k.thick * 1.45, k.thick * 1.05, { bone: 'neck', k: 0.09 }), tube(at('mid'), at('head'), k.thick * 1.05, k.thick * 0.85, { bone: 'mid', k: 0.05 }),
      blob([0, hy + 0.01, hz + k.head * 0.16], [wide, wide * 1.12, k.head * 0.34], { bone: 'head', k: 0.04 }), tube([0, hy - 0.01, hz + k.head * 0.25], nose, wide * 0.84, wide * (k.blunt ? 0.74 : 0.42 + 0.35 * k.snout), { bone: 'head', k: 0.04 }),
      tube(at('tail'), at('tail2'), k.tailR * 0.9, k.tailR * 1.15, { bone: 'tail', k: 0.03 }), tube(at('tail2'), [0, at('tail2')[1] - k.tail * 0.5, at('tail2')[2] - k.tail * 0.12], k.tailR * 1.15, k.tuft ? k.tailR : k.tailR * 0.5, { bone: 'tail2', k: 0.02 }),
      ...(k.tuft ? [blob([0, at('tail2')[1] - k.tail * 0.5, at('tail2')[2] - k.tail * 0.12], [0.04, 0.07, 0.04], { bone: 'tail2' })] : []), ...(k.hump ? [blob([0, 1.02, -0.03], [k.body * 0.6, k.hump, 0.2], { bone: 'hips', k: 0.1 })] : []),
    ];
    if (k.trunk) { const [a, b] = [at('nose'), at('nose2')]; list.push(tube([0, a[1] + 0.05, a[2] - 0.08], b, 0.085, 0.055, { bone: 'nose', k: 0.05 }), tube(b, [0, b[1] - k.trunk * 0.5, b[2] + 0.02], 0.055, 0.035, { bone: 'nose2', k: 0.02 })); }
    for (const [s, , f] of LEGS) {
      const [a, b, c] = [at(`thigh${s}`), at(`shin${s}`), at(`foot${s}`)], r = k.leg;
      list.push(blob([a[0], a[1] + 0.03, a[2]], [r * 1.5, k.body * 0.75, r * (f > 0 ? 2.1 : 2.7)], { bone: `thigh${s}`, k: 0.07 }), tube([a[0], a[1] - 0.05, a[2]], b, r * 1.55, r * 0.98, { bone: `thigh${s}`, k: 0.05 }), tube(b, c, r * 0.98, r * 0.72, { bone: `shin${s}`, k: 0.02 }), tube(c, [c[0], 0.045, c[2] + 0.015], r * 0.74, r * 0.95, { bone: `foot${s}`, k: 0.02 }), ...(k.hoof || k.trunk ? [] : [blob([c[0], 0.035, c[2] + 0.045], [r * 1.05, 0.035, r * 1.5], { bone: `foot${s}`, k: 0.02 })]));
    }
    return list;
  }

  build() {
    const { shape: k, place, order, coat } = this, skeleton = new THREE.Skeleton(this.bones), parts = this.parts3(), cell = 0.0125 / grade.fine, [low, high] = around(parts, 0.02), fur = k.bald ? dress('leather', { tint: '#ffffff', size: 0.9, rough: 0.25 }) : dress('fur', { tint: '#ffffff', size: k.woolly ? 0.5 : 0.28 });
    Object.keys(place).forEach((name, i) => skeleton.boneInverses[i].makeTranslation(...place[name].at.map((v) => -v)));
    const body = mesh(field(parts, k.woolly ? (d, x, y, z) => (y > 0.42 && z < place.head.at[2] - 0.05 ? d - 0.02 - 0.016 * Math.sin(x * 46 + Math.sin(z * 30)) * Math.sin(y * 42 + Math.sin(x * 33)) * Math.sin(z * 44) : d) : null), [low.map((v) => v - cell * 2), high.map((v) => v + cell * 2)], cell), at = body.getAttribute('position'), paint = new Float32Array(at.count * 3);
    const main = new THREE.Color(coat), belly = new THREE.Color(k.belly ?? coat).lerp(main, k.belly ? 0 : 0.15), dark = new THREE.Color(k.skin ?? coat).multiplyScalar(k.skin ? 1 : 0.38), spots = this.patch && new THREE.Color(this.patch), c = new THREE.Color(), hz = place.head.at[2], tip = k.wing ? 9 : hz + k.head * (k.blunt ? 0.76 : 1);
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), z = at.getZ(i);
      c.copy(main);
      if (spots) { const n = Math.sin(x * 6 + this.seed * 3 + Math.sin(z * 5 + this.seed)) + Math.sin(z * 6.5 + this.seed * 7 + Math.sin(y * 7)) + Math.sin(y * 5 + x * 4); c.lerp(spots, unit((n - 0.5) * 6)); }
      if (k.wing) c.lerp(belly, unit((z - 0.05) * 5) * unit((0.78 - y) * 6)); else c.lerp(belly, unit((1 - k.body * 1.5 - y) * 9) * (1 - unit((Math.abs(x) - k.body * 0.3) * 14) * Math.exp(-(((Math.abs(z) - k.long / 2 + 0.15) * 7) ** 4))) * unit((y - 1 + k.body * 2.3) * 12));
      if (k.crown && y > 0.8) c.set(k.crown);
      if (!k.wing) { c.lerp(dark, 0.85 * unit((z - tip + k.head * 0.16) / 0.05) * Number(!k.trunk)); if (k.hoof) c.lerp(dark, unit((0.075 - y) * 60)); if (k.skin && (z > hz - 0.02 || y < 0.42)) c.copy(dark); else if (!k.skin) c.lerp(dark, 0.35 * unit((0.3 - y) * 5)); }
      c.multiplyScalar(0.9 + 0.1 * Math.sin(x * 9 + z * 7));
      paint.set([c.r, c.g, c.b], i * 3);
    }
    body.setAttribute('color', new THREE.BufferAttribute(paint, 3));
    bind(body, parts, order, 30);
    fur.vertexColors = true;
    const main3 = new THREE.SkinnedMesh(body, fur);
    main3.frustumCulled = false;
    main3.receiveShadow = true;
    main3.bind(skeleton, new THREE.Matrix4());
    this.rig.add(main3);
    this.parts.push({ mesh: main3, material: fur, follow: false, solid: 1 });
    this.trim(main, dark);
  }

  /** Göz, kulak, boynuz, yele, gaga ve kanat: kemiklere asılı ayrı parçalar. */
  trim(main, dark) {
    const { shape: k, bone, place } = this, hang = (name, shape, material, [x, y, z], turn = [0, 0, 0]) => { const one = new THREE.Mesh(shape, material), at = place[name].at; one.position.set(x - at[0], y - at[1], z - at[2]); one.rotation.set(...turn); one.receiveShadow = true; bone[name].add(one); this.parts.push({ mesh: one, material, follow: false, solid: 1 }); return one; };
    const hair = (color, size = 0.28) => dress('fur', { tint: `#${color.getHexString()}`, size }), eye = new THREE.MeshStandardMaterial({ color: '#120b07', roughness: 0.08 }), horn = dress('leather', { tint: '#b9a98a', size: 0.4, rough: -0.1 }), coat = hair(main);
    eye.userData = { solid: 1 };
    coat.side = THREE.DoubleSide;
    // Noktalar hayvanın kendi ölçüsündedir; kemiğin yerine göre kaydırılır.
    const spike = (points, r, end, name = 'head') => taper(points.map((p) => p.map((v, i) => v - place[name].at[i])), r, end);
    if (k.wing) {
      const beak = dress('leather', { tint: '#c99a2e', size: 0.3, rough: -0.2 });
      hang('head', new THREE.ConeGeometry(0.03, 0.12, 12).rotateX(Math.PI / 2 + 0.15), beak, [0, 0.925, 0.465]);
      for (const [s, x] of [['R', -1], ['L', 1]]) {
        hang('head', new THREE.SphereGeometry(0.014, 16, 12), eye, [0.074 * x, 0.96, 0.365]);
        hang(`wing${s}`, feathers(0.56, 0.34, 0.3, x), coat, place[`wing${s}`].at);
        hang(`tip${s}`, feathers(0.72, 0.3, 0.05, x), coat, place[`tip${s}`].at);
        const c = place[`shin${s}`].at;
        hang(`shin${s}`, spike([c, [c[0], 0.03, c[2] + 0.03]], 0.02, 0.014, `shin${s}`), beak, c);
        for (const a of [-0.5, 0, 0.5]) hang(`shin${s}`, new THREE.CylinderGeometry(0.006, 0.011, 0.11, 8).rotateX(Math.PI / 2).translate(0, 0, 0.05), beak, [c[0], 0.012, c[2] + 0.03], [0, a, 0]);
      }
      hang('tail', feathers(0.36, 0.2, 0.14, 1).rotateY(Math.PI / 2).translate(0, 0, 0), coat, [0, 0.58, -0.22], [-0.15, 0, 0]);
      return;
    }
    const [, hy, hz] = place.head.at, w = k.head * 0.25, r = Math.max(0.011, k.head * 0.05);
    for (const x of [-1, 1]) {
      hang('head', new THREE.SphereGeometry(r, 18, 14), eye, [x * w * 0.84, hy + w * 0.42, hz + k.head * 0.32]);
      const wide = k.trunk ? k.ear * 0.9 : k.ear * 0.4, shape = new THREE.SphereGeometry(1, 18, 12).scale(wide * 0.5, k.ear * 0.5, k.trunk ? 0.014 : 0.02).translate(0, k.trunk ? -k.ear * 0.15 : k.ear * 0.42, 0);
      hang('head', shape, k.trunk ? dress('leather', { tint: `#${main.getHexString()}`, rough: 0.25 }) : hair(k.skin ? dark : main), [x * w * (k.trunk ? 2.5 : 0.62), hy + w * (k.trunk ? 0.2 : 0.8), hz + k.head * 0.02], k.trunk ? [0, x * 0.55, x * 0.12] : [-0.1, x * 0.5, -x * (k.hoof ? 0.75 : 0.25)]);
      const top = [x * w * 0.45, hy + w * 0.9, hz + k.head * 0.06];
      if (k.horn) hang('head', spike([top, [top[0] + x * k.horn * 0.6, top[1] + k.horn * 0.25, top[2]], [top[0] + x * k.horn * 0.7, top[1] + k.horn, top[2] + k.horn * (k.horn > 0.2 ? -0.5 : 0.2)]], 0.024, 0.005), horn, place.head.at);
      if (k.antler) { const a = k.antler, mid = [top[0] + x * a * 0.35, top[1] + a * 0.5, top[2] - a * 0.25], end = [top[0] + x * a * 0.5, top[1] + a, top[2] + a * 0.05]; hang('head', spike([top, mid, end], 0.016, 0.006), horn, place.head.at); for (const t of [0.35, 0.62, 0.82]) { const p = top.map((v, i) => lerp(lerp(v, mid[i], t), lerp(mid[i], end[i], t), t)); hang('head', spike([p, [p[0] + x * 0.03, p[1] + a * 0.14, p[2] + a * 0.16], [p[0] + x * 0.02, p[1] + a * 0.28, p[2] + a * 0.2]], 0.01, 0.004), horn, place.head.at); } }
      if (k.tusk) hang('head', spike([[x * 0.09, hy - 0.1, hz + k.head * 0.7], [x * 0.11, hy - 0.2, hz + k.head * 0.95], [x * 0.1, hy - 0.16, hz + k.head * 1.25]], 0.022, 0.006), dress('marble', { tint: '#efe6cf', size: 0.4 }), place.head.at);
    }
    if (k.mane) {
      const [a, b, c] = [place.neck.at, place.mid.at, place.head.at], lift = ([x, y, z], n) => [x, y + n * 0.75, z - n * 0.65], ridge = (p, q, name) => hang(name, mesh(field([tube(lift(p, k.thick * 1.15), lift(q, k.thick * 0.95), 0.03, 0.03, { k: 0.02 })], (d, x, y, z) => d - 0.012 - 0.009 * Math.sin(y * 80 + z * 60) * Math.sin(y * 31 - z * 47)), around([tube(lift(p, k.thick * 1.15), lift(q, k.thick * 0.95), 0.06)], 0.02), 0.012).translate(...place[name].at.map((v) => -v)), hair(dark, 0.3), place[name].at);
      ridge([0, a[1] + 0.05, a[2] + 0.02], b, 'neck');
      ridge(b, [0, c[1] + 0.06, c[2] + 0.05], 'mid');
    }
    if (k.ruff) { const [, y, z] = place.mid.at, big = k.thick, around3 = [blob([0, y - 0.03, z + 0.03], [big * 1.75, big * 2.05, big * 1.35], { k: 0.05 }), blob([0, hy, hz + 0.01], [big * 1.45, big * 1.6, big * 0.75], { k: 0.06 })], curls = (d, x, b, c) => d - 0.018 * Math.sin(Math.atan2(x, b - y) * 17 + c * 30) * Math.sin(c * 38 + b * 22), lows = around(around3, 0.04); hang('mid', mesh(field(around3, curls), lows, 0.016).translate(...place.mid.at.map((v) => -v)), hair(new THREE.Color('#5d3517'), 0.35), place.mid.at); }
  }

  /** Oraya yürür ya da uçar; `speed` metre/saniye. */
  *walk(x, z = this.z, { speed = this.tall * 1.1 + 0.3, y = this.y, turn = null } = {}) {
    if (![x, z, speed].every(Number.isFinite) || !(speed > 0)) throw new Error('animal.walk(x, z, { speed }): x and z are places on the ground in metres');
    const from = [this.x, this.y, this.z], far = Math.hypot(x - from[0], y - from[1], z - from[2]), first = this.spin;
    if (far > 0.05) {
      const way = Math.atan2(x - from[0], z - from[2]) / RAD, goal = first + ((((way - first + 180) % 360) + 360) % 360) - 180, count = Math.max(1, Math.round((far / speed) * 60));
      for (let n = 1; n <= count; n++) {
        this.spin = lerp(first, goal, ease(Math.min(1, (n / 60) * 1.4)));
        [this.x, this.y, this.z] = [x, y, z].map((to, i) => lerp(from[i], to, n / count));
        this.pace = speed * Math.min(1, n / 20, (count - n) / 20 + 0.15);
        this.far3 += this.pace / 60;
        yield;
      }
    }
    this.pace = 0;
    if (turn !== null) yield* tween(this, { spin: turn }, 0.8);
  }

  *turn(to, seconds = 0.9) { const at = typeof to === 'number' ? null : placeOf('animal.turn', to), goal = at ? Math.atan2(at.x - this.x, at.z - this.z) / RAD : to; yield* tween(this, { spin: this.spin + ((((goal - this.spin + 180) % 360) + 360) % 360) - 180 }, seconds); }

  watch(target = null) { if (target) placeOf('animal.watch', target); this.gaze = target; return this; }

  *change(goal, seconds) { Object.assign(this.want, goal); yield* tween({ p: 0 }, { p: 1 }, seconds); }

  /** Otlar: başını yere indirir. */
  graze(seconds = 1.4) { return this.change({ low: 1, rest: 0 }, seconds); }

  stand(seconds = 1.2) { return this.change({ low: 0, rest: 0, fly: 0 }, seconds); }

  lie(seconds = 1.8) { return this.change({ rest: 1, low: 0 }, seconds); }

  /** Kuş kanat çırpar; yeri `y` ve `walk(x, z, { y })` ile değişir. */
  take(seconds = 0.6) { return this.change({ fly: 1 }, seconds); }

  step(dt) {
    const pull = 1 - Math.exp(-dt * 3.5);
    for (const key of ['low', 'rest', 'fly']) this[key] += (Math.max(this.want[key], key === 'fly' && this.shape.wing && this.y > (this.space?.floorAt?.(this.x, this.z) ?? 0) + 0.3 ? 1 : 0) - this[key]) * pull;
    this.gait += (this.pace - this.gait) * (1 - Math.exp(-dt * 8));
    let [yaw, rise] = [0, 0];
    if (this.gaze) { const at = placeOf('animal.watch', this.gaze), a = Math.atan2(at.x - this.x, at.z - this.z) / RAD - this.spin; yaw = Math.max(-70, Math.min(70, ((((a + 180) % 360) + 360) % 360) - 180)); rise = Math.max(-30, Math.min(30, Math.atan2(at.y - this.y - this.tall, Math.hypot(at.x - this.x, at.z - this.z)) / RAD)); }
    this.aim3 = [this.aim3[0] + (yaw + Math.sin((now.stage?.time ?? 0) * 0.5 + this.seed) * 5 - this.aim3[0]) * pull, this.aim3[1] + (rise - this.aim3[1]) * pull];
  }

  settle() {
    super.settle();
    const { bone: b, shape: k, place, object } = this;
    if (!b) return;
    object.scale.multiplyScalar(this.tall);
    const time = (now.stage?.time ?? 0) + this.seed * 2.3, speed = this.gait / this.tall, go = unit(speed / 0.5), run = unit((speed - 2.2) / 2), phase = (this.far3 / (this.tall * lerp(1.15, 2.1, run))) * 6.2831853, [yaw, rise] = this.aim3.map((v) => v * RAD);
    if (k.wing) {
      const air = this.fly, glide = k.tall > 0.5 ? 0.5 + 0.5 * Math.sin(time * 0.7) : 0.15, flap = Math.sin(time * (k.tall > 0.5 ? 7 : 17)) * (1 - glide * 0.85), hop = Math.abs(Math.sin(this.far3 * 9)) * go * (1 - air);
      b.body.position.set(0, place.body.at[1] + hop * 0.12 - flap * 0.05 * air, 0);
      b.body.rotation.x = lerp(-0.25, 0.28, air);
      for (const [s, x] of [['R', -1], ['L', 1]]) { b[`wing${s}`].rotation.set(0, (1 - air) * x * 1.35, x * lerp(-1.25, 0.12 + flap * 0.75, air)); b[`tip${s}`].rotation.set(0, (1 - air) * x * 0.5, x * lerp(0.25, flap * 0.55 - 0.12, air)); b[`thigh${s}`].rotation.x = lerp(0.25, 1.35, air) + Math.sin(phase * 2 + x) * 0.3 * go * (1 - air); b[`shin${s}`].rotation.x = air * 0.3; }
      b.neck.rotation.set(-rise * 0.4 + 0.1, yaw * 0.5, 0);
      b.head.rotation.set(-rise * 0.4 + lerp(0.15, -0.25, air), yaw * 0.5, 0);
      return;
    }
    const still = 1 - go, breath = Math.sin(time * 1.3) * still, { low, rest } = this, bob = Math.sin(phase * 2) * 0.012 * go * (1 - run) + Math.sin(phase) * 0.05 * run;
    b.hips.position.y = place.hips.at[1] + bob - rest * (place.hips.at[1] - k.body * 0.95);
    b.hips.rotation.set(Math.sin(phase + 0.6) * 0.11 * run, Math.sin(phase) * 0.03 * go, Math.sin(phase) * 0.02 * go * (1 - run));
    b.chest.rotation.set(-Math.sin(phase + 1.2) * 0.13 * run + breath * 0.004, -Math.sin(phase) * 0.03 * go, 0);
    const down = low * (1 - go) * ((k.neck[1] + 62) * RAD) * 0.62;
    b.neck.rotation.set(down + Math.sin(phase * 2 + 1) * 0.03 * go - rise * 0.3 + run * 0.22 - rest * 0.1, yaw * 0.35, 0);
    b.mid.rotation.set(down * 0.55 + breath * 0.015 - rise * 0.2, yaw * 0.35, 0);
    b.head.rotation.set(-down * 0.62 + Math.sin(phase * 2) * 0.03 * go + low * still * Math.sin(time * 5) * 0.03, yaw * 0.3, Math.sin(time * 0.6) * 0.03 * still);
    b.tail.rotation.set((k.up ? 1.5 : 0.12) + run * 0.8, Math.sin(time * (k.up ? 6 : 1.7)) * (k.up ? 0.4 : 0.18), 0);
    b.tail2.rotation.set(k.up ? 0.5 : 0.1 + run * 0.4, Math.sin(time * (k.up ? 6 : 1.7) - 0.8) * 0.3, 0);
    if (b.nose) { b.nose.rotation.set(Math.sin(time * 0.9) * 0.14 - 0.06, Math.sin(time * 0.7) * 0.12, 0); b.nose2.rotation.set(Math.sin(time * 0.9 - 0.7) * 0.25 - 0.1, Math.sin(time * 0.7 - 0.7) * 0.18, 0); }
    for (const [s, x, f] of LEGS) {
      // Yürürken bacaklar sırayla, koşarken önler ve arkalar birlikte atılır.
      const walk = { HL: 0, FL: 0.25, HR: 0.5, FR: 0.75 }[s], leap = { HL: 0, HR: 0.12, FL: 0.5, FR: 0.62 }[s], a = phase - lerp(walk, leap, run) * 6.2831853, swing = Math.sin(a), lift = Math.max(0, Math.cos(a));
      const thigh = -swing * lerp(0.36, 0.78, run) * go, knee = lift * lerp(0.75, 1.3, run) * go;
      b[`thigh${s}`].rotation.set(thigh + (f > 0 ? -knee * 0.45 : -knee * 0.25) - rest * (f > 0 ? 1.15 : 1.35), 0, x * 0.02 + rest * x * 0.16);
      b[`shin${s}`].rotation.set((f > 0 ? knee * 1.25 : knee * 0.9) + rest * (f > 0 ? 2.5 : 2.25), 0, 0);
      b[`foot${s}`].rotation.set(f > 0 ? knee * 0.7 : -knee * 0.3 - thigh * 0.3 + rest * -0.7, 0, 0);
    }
  }

  centre() { super.centre(); return this.bone ? (this.bone.chest ?? this.bone.body).getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(); }
}

/** Ucu incelen kıvrık boru. */
function taper(points, r, end) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), rows = 18, sides = 10, shape = new THREE.TubeGeometry(curve, rows, 1, sides), at = shape.getAttribute('position'), mid = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= rows; i++) { curve.getPointAt(i / rows, mid); for (let j = 0; j <= sides; j++) { const n = i * (sides + 1) + j; v.fromBufferAttribute(at, n).sub(mid).multiplyScalar(lerp(r, end, i / rows)).add(mid); at.setXYZ(n, v.x, v.y, v.z); } }
  return shape;
}

/** Üst üste binen tüylerden kanat; kökten uca `long`, tüy boyu `deep`. */
function feathers(long, deep, round, side) {
  const at = [], index = [], count = Math.round(long * 30);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1), x = t * long * side, far = deep * (1 - round * (1 - t)) * (1 - 0.42 * t * t), lean = t * 0.5 * side, w = (long / count) * 1.5, n = at.length / 3, y = (i % 2) * 0.004;
    at.push(x - w, y, 0.03, x + w, y, 0.03, x - w + lean * far * 0.5, y - 0.004, -far * 0.6, x + w + lean * far * 0.5, y - 0.004, -far * 0.6, x + lean * far, y - 0.008, -far);
    index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2, n + 2, n + 3, n + 4);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}
