// Hazır üç boyutlu konular: gök cisimleri ve moleküller.
import { glow } from './draw.js';
import { Body, Cluster, Mark, Rod, Solid, sky } from './space.js';

const RAD = Math.PI / 180;

/** Kabaca kıyı çizgileri: [boylam, enlem] */
const LANDS = [
  [[-17, 15], [-16, 21], [-9, 31], [-2, 35], [10, 37], [20, 32], [32, 31], [37, 21], [43, 12], [51, 12], [42, -1], [40, -15], [35, -22], [32, -29], [26, -34], [18, -34], [12, -17], [13, -6], [9, 3], [-4, 5], [-12, 8]],
  [[44, -25], [49, -14], [50, -16], [47, -25]],
  [[-9, 37], [-9, 43], [-1, 44], [-4, 48], [3, 51], [8, 54], [11, 57], [6, 58], [6, 62], [15, 69], [28, 71], [42, 67], [60, 69], [70, 73], [100, 77], [113, 74], [140, 73], [170, 70], [180, 69], [179, 64], [163, 60], [162, 54], [156, 51], [156, 58], [142, 59], [137, 54], [141, 49], [131, 43], [128, 36], [126, 39], [121, 40], [122, 31], [115, 23], [108, 21], [109, 12], [105, 9], [101, 13], [103, 2], [99, 8], [98, 16], [92, 22], [87, 21], [80, 15], [80, 9], [77, 8], [73, 18], [70, 22], [62, 25], [57, 26], [51, 28], [48, 30], [56, 25], [59, 22], [52, 16], [44, 12], [39, 20], [34, 28], [35, 36], [27, 37], [26, 41], [22, 37], [19, 42], [13, 45], [18, 40], [15, 38], [10, 44], [3, 43], [0, 39], [-5, 36]],
  [[-5, 50], [1, 51], [-2, 56], [-5, 58], [-4, 54]],
  [[130, 32], [136, 34], [141, 36], [142, 43], [140, 41], [135, 35]],
  [[96, 5], [104, -2], [106, -6], [101, -2]], [[109, 1], [117, 6], [118, 0], [115, -4], [110, -2]], [[131, -1], [141, -3], [150, -10], [143, -8], [138, -7]],
  [[114, -22], [122, -18], [130, -12], [136, -12], [140, -17], [142, -11], [146, -19], [153, -26], [150, -37], [144, -39], [138, -35], [131, -31], [124, -33], [115, -34]],
  [[172, -35], [178, -38], [172, -43], [167, -46], [172, -41]],
  [[-168, 66], [-156, 71], [-128, 70], [-110, 68], [-95, 72], [-82, 68], [-94, 60], [-82, 55], [-78, 62], [-65, 59], [-56, 52], [-66, 45], [-70, 42], [-76, 35], [-81, 31], [-80, 25], [-84, 30], [-97, 27], [-95, 18], [-87, 21], [-88, 16], [-83, 10], [-78, 8], [-85, 10], [-95, 16], [-106, 21], [-113, 31], [-124, 41], [-124, 48], [-135, 58], [-152, 59], [-165, 55]],
  [[-78, 7], [-72, 12], [-60, 9], [-50, 0], [-35, -6], [-39, -14], [-41, -22], [-48, -27], [-57, -36], [-65, -42], [-68, -52], [-74, -51], [-73, -38], [-70, -19], [-76, -13], [-81, -4]],
  [[-52, 60], [-43, 60], [-22, 70], [-20, 80], [-35, 83], [-60, 81], [-68, 76], [-54, 69]],
  [[-180, -79], [-150, -76], [-100, -73], [-62, -65], [-58, -74], [-20, -73], [20, -70], [60, -67], [110, -66], [150, -69], [180, -78], [180, -90], [-180, -90]],
];
const SEAS = [[[28, 42], [34, 42], [41, 42], [38, 45], [33, 45], [30, 46]], [[49, 37], [54, 38], [52, 45], [48, 45]]];

let chart = null;

/** Yeryüzü haritası: kırmızı kanal karalar, yeşil kanal enlem ve boylam çizgileri. */
function atlas() {
  if (chart) return chart;
  const map = new OffscreenCanvas(2048, 1024), c = map.getContext('2d'), at = ([lon, lat]) => [((lon + 180) / 360) * 2048, ((90 - lat) / 180) * 1024];
  const shape = (points) => {
    c.beginPath();
    points.forEach((point) => c.lineTo(...at(point)));
    c.closePath();
    c.fill();
  };
  c.fillStyle = '#000';
  c.fillRect(0, 0, 2048, 1024);
  c.fillStyle = c.strokeStyle = '#f00';
  c.lineJoin = 'round';
  c.lineWidth = 7;
  for (const land of LANDS) {
    shape(land);
    c.stroke();
  }
  c.fillStyle = '#000';
  SEAS.forEach(shape);
  c.globalCompositeOperation = 'lighter';
  c.strokeStyle = '#0f0';
  c.lineWidth = 2;
  c.beginPath();
  for (let lon = -180; lon <= 180; lon += 30) { c.moveTo(...at([lon, 90])); c.lineTo(...at([lon, -90])); }
  for (let lat = -60; lat <= 60; lat += 30) { c.moveTo(...at([-180, lat])); c.lineTo(...at([180, lat])); }
  c.stroke();
  chart = new THREE.CanvasTexture(map);
  chart.anisotropy = 8;
  return chart;
}

const VERTEX = `varying vec3 vN, vP, vO; varying vec2 vUv;
void main() { vUv = uv; vO = normal; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
const NOISE = `float h(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
/** Gündüzü ve gecesi ışığın yerine göre belli olan yüzey. */
const LIT = `uniform vec3 sun, eye, one, two; uniform float faint, lit; varying vec3 vN, vP, vO; varying vec2 vUv;
${NOISE}
vec4 shade(vec3 color) {
  vec3 n = normalize(vN); float face = dot(n, normalize(sun - vP)), day = smoothstep(-.10, .22, face);
  color *= mix(.3, .5 + .55 * max(face, 0.), day) + lit * .5;
  color += mix(color, vec3(.1, .6, .72), .5) * pow(1. - max(dot(n, normalize(eye - vP)), 0.), 3.2) * (.3 + .7 * day);
  return vec4(color, faint);
}`;
const SURFACES = {
  earth: `uniform sampler2D map; void main() { vec4 m = texture2D(map, vUv); gl_FragColor = shade(mix(one, two, smoothstep(.3, .7, m.r)) + vec3(.02, .18, .2) * m.g * .55); }`,
  rock: `void main() { vec3 p = vO * 3.; float a = n3(p) * .5 + n3(p * 2.7) * .3 + n3(p * 7.) * .2; float pit = smoothstep(.62, .78, n3(p * 1.9 + 9.)); gl_FragColor = shade(mix(one, two, smoothstep(.3, .75, a)) * (1. - .35 * pit)); }`,
  gas: `void main() { float y = vO.y * 9. + n3(vO * vec3(2., 9., 2.)) * 1.1; gl_FragColor = shade(mix(one, two, .5 + .5 * sin(y * 1.7) * cos(y * .6))); }`,
  ice: `void main() { gl_FragColor = shade(mix(one, two, .5 + .35 * vO.y + .15 * n3(vO * vec3(1., 6., 1.)))); }`,
  star: `uniform float time; void main() { float face = max(dot(normalize(vN), normalize(eye - vP)), 0.), grain = n3(vO * 5. + time * .12) * .6 + n3(vO * 12. - time * .1) * .4;
    gl_FragColor = vec4(mix(one, two, face * .75 + grain * .35) * (.62 + .3 * grain), faint); }`,
};
/** Gök cismi: yüzeyin türü, iki rengi, olağan ekseni (derece) ve varsa halkası. */
const WORLDS = {
  earth: ['earth', '#042b4a', '#128566', 23.4], sun: ['star', '#d94d0a', '#ffbd4d', 0], moon: ['rock', '#4d5761', '#a8b0b5', 1.5],
  mercury: ['rock', '#574c42', '#9e8c7a', 0], venus: ['gas', '#9e6b29', '#dbb36b', 177], mars: ['rock', '#702908', '#c76133', 25],
  jupiter: ['gas', '#754a2e', '#d1ab82', 3], saturn: ['gas', '#8f6e3b', '#d6ba80', 26.7, true], uranus: ['ice', '#298799', '#7ad1d9', 98], neptune: ['ice', '#123399', '#4073e0', 28],
};

/** Gezegen, Ay ya da Güneş. `tilt` verilmezse gerçek eğikliğiyle durur; `axis` dönme eksenini gösterir. */
export class Globe extends Body {
  constructor(name = 'earth', { axis = 0, ring, ...more } = {}) {
    const world = WORLDS[name];
    if (!world) throw new Error(`Globe: there is no "${name}"; use ${Object.keys(WORLDS).join(', ')}, or a Solid sphere for anything else`);
    const [kind, one, two, lean, ringed = false] = world;
    super({ r: 1, tilt: -lean, tint: name === 'sun' ? 'amber' : 'cyan', axis: Number(axis), ...more });
    Object.assign(this, { name, globe: true, star: kind === 'star', marks: [] });
    const color = (value) => ({ value: new THREE.Color().setStyle(value, THREE.LinearSRGBColorSpace) });
    this.skin = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: LIT + SURFACES[kind], uniforms: { ...sky, one: color(one), two: color(two), faint: { value: 1 }, lit: { value: 0 }, ...(kind === 'earth' && { map: { value: null } }) } });
    this.part(new THREE.SphereGeometry(1, 96, 64), this.skin, false);
    const light = Object.assign(new THREE.MeshBasicMaterial(), { userData: { solid: 1 } });
    this.pole = [this.part(new THREE.CylinderGeometry(0.014, 0.014, 2.9, 12), light), this.part(new THREE.ConeGeometry(0.05, 0.15, 20), light)];
    if (ring ?? ringed) this.part(new THREE.RingGeometry(1.35, 2.2, 128, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, vertexShader: 'varying float far; void main() { far = length(position.xz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float faint; varying float far; void main() { float a = smoothstep(1.35, 1.42, far) * smoothstep(2.2, 2.12, far) * (.45 + .3 * sin(far * 34.) + .2 * sin(far * 91.)) * (1. - .85 * smoothstep(.03, .0, abs(far - 1.93))); gl_FragColor = vec4(vec3(.82, .70, .48), clamp(a, 0., 1.) * faint); }',
      uniforms: { faint: { value: 1 } }, depthWrite: false,
    }), false).material.userData.clear = true;
  }

  settle() {
    super.settle();
    this.object.scale.multiplyScalar(Math.max(1e-4, this.r));
    if (!this.pole) return;
    const [bar, tip] = this.pole;
    bar.visible = tip.visible = this.axis > 0.01;
    bar.scale.y = Math.max(0.01, this.axis);
    tip.position.y = 1.52 * this.axis;
  }

  refresh() {
    super.refresh();
    if (this.skin.uniforms.map) this.skin.uniforms.map.value = atlas();
    this.skin.uniforms.lit.value = this.lit;
    for (const mark of this.marks) mark.refresh();
  }

  /** Enlemi ve boylamı verilen yer: öbür cisimler gibi gösterilir; oklar onu gösterebilir. */
  pin(text, lat, lon, more = {}) {
    if (![lat, lon].every(Number.isFinite)) throw new Error('globe.pin(text, latitude, longitude): both must be numbers');
    const a = lat * RAD, b = lon * RAD, mark = new Mark(text, { dot: 0.03, tint: 'white', ...more, x: Math.cos(a) * Math.cos(b) * 1.005, y: Math.sin(a) * 1.005, z: -Math.cos(a) * Math.sin(b) * 1.005 });
    mark.parent = this;
    this.marks.push(mark);
    this.object.add(mark.object);
    return mark;
  }

  halo(g) {
    const { faint } = this, at = this.spot();
    if (this.star && faint > 0.01 && !at.behind) glow(g, at.x, at.y, Math.min(1400, this.reach * this.near() * 3.1), 'amber', 0.5 * faint);
  }

  words(g) {
    super.words(g);
    if (this.object.visible) for (const mark of this.marks) mark.words(g);
  }
}

/** Atomların rengi ve çizilen yarıçapı. */
const ATOMS = { H: ['white', 0.34], C: ['#566b7d', 0.5], O: ['rose', 0.48], N: ['blue', 0.49], S: ['amber', 0.58], P: ['orange', 0.56], F: ['green', 0.44], Cl: ['green', 0.58], Br: ['orange', 0.62], I: ['violet', 0.68], Na: ['violet', 0.6], K: ['violet', 0.68], Mg: ['teal', 0.58], Ca: ['teal', 0.66], Fe: ['orange', 0.6] };
const around = (count, r, y, from = 0) => Array.from({ length: count }, (_, i) => [r * Math.cos(((from + (360 * i) / count) * Math.PI) / 180), y, r * Math.sin(((from + (360 * i) / count) * Math.PI) / 180)]);
const star = (middle, outer, places) => ({ atoms: [[middle, 0, 0, 0], ...places.map((at) => [outer, ...at])], bonds: places.map((_, i) => [0, i + 1]) });
const pair = (a, b, long, lines = 1) => ({ atoms: [[a, -long / 2, 0, 0], [b, long / 2, 0, 0]], bonds: [[0, 1, lines]] });
/** Bağ uzunlukları (ångström) ve açıları gerçektir. */
const MOLECULES = {
  H2: () => pair('H', 'H', 0.74), O2: () => pair('O', 'O', 1.21, 2), N2: () => pair('N', 'N', 1.1, 3), HCl: () => pair('H', 'Cl', 1.27), NaCl: () => pair('Na', 'Cl', 2.36), CO: () => pair('C', 'O', 1.13, 3),
  H2O: () => star('O', 'H', [[-0.757, -0.587, 0], [0.757, -0.587, 0]]),
  CO2: () => ({ atoms: [['C', 0, 0, 0], ['O', -1.16, 0, 0], ['O', 1.16, 0, 0]], bonds: [[0, 1, 2], [0, 2, 2]] }),
  SO2: () => ({ atoms: [['S', 0, 0, 0], ['O', -1.235, -0.723, 0], ['O', 1.235, -0.723, 0]], bonds: [[0, 1, 2], [0, 2, 2]] }),
  NH3: () => star('N', 'H', around(3, 0.94, -0.37, 90)),
  CH4: () => star('C', 'H', [[0, 1.09, 0], ...around(3, 1.028, -0.363, 90)]),
  C2H4: () => ({ atoms: [['C', -0.67, 0, 0], ['C', 0.67, 0, 0], ['H', -1.24, 0.93, 0], ['H', -1.24, -0.93, 0], ['H', 1.24, 0.93, 0], ['H', 1.24, -0.93, 0]], bonds: [[0, 1, 2], [0, 2], [0, 3], [1, 4], [1, 5]] }),
  C2H2: () => ({ atoms: [['C', -0.6, 0, 0], ['C', 0.6, 0, 0], ['H', -1.66, 0, 0], ['H', 1.66, 0, 0]], bonds: [[0, 1, 3], [0, 2], [1, 3]] }),
  C2H6: () => {
    const hands = (x, from) => around(3, 1.028, 0, from).map(([y, , z]) => ['H', x, y, z]);
    return { atoms: [['C', -0.77, 0, 0], ['C', 0.77, 0, 0], ...hands(-1.13, 0), ...hands(1.13, 60)], bonds: [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [1, 6], [1, 7]] };
  },
  C6H6: () => ({
    atoms: [...around(6, 1.39, 0).map((at) => ['C', ...at]), ...around(6, 2.48, 0).map((at) => ['H', ...at])],
    bonds: [0, 1, 2, 3, 4, 5].flatMap((i) => [[i, (i + 1) % 6, i % 2 ? 1 : 2], [i, i + 6]]),
  }),
};

/** Molekül: bilinen bir formül ya da { atoms: [['O', x, y, z], ...], bonds: [[0, 1, kaç çizgi], ...] }. `atoms[i]` ve `links[i]` ayrı ayrı oynatılabilir. */
export class Molecule extends Cluster {
  constructor(formula = 'H2O', { names = true, spread = 1.5, ...more } = {}) {
    const made = typeof formula === 'string' ? MOLECULES[formula]?.() : formula;
    if (!Array.isArray(made?.atoms)) throw new Error(`Molecule: "${formula}" is not known; use ${Object.keys(MOLECULES).join(', ')}, or give { atoms: [['O', x, y, z], ...], bonds: [[0, 1], ...] }`);
    const atoms = made.atoms.map(([name, x, y, z = 0]) => {
      const [tint, r] = ATOMS[name] ?? ['cyan', 0.5];
      return new Solid('sphere', { r, x: x * spread, y: y * spread, z: z * spread, tint, label: names ? name : '', side: 'middle' });
    });
    const links = (made.bonds ?? []).map(([a, b, lines = 1]) => {
      if (!atoms[a] || !atoms[b]) throw new Error(`Molecule: bond [${a}, ${b}] names an atom that does not exist; the first atom is 0`);
      return new Rod(atoms[a], atoms[b], { thick: lines > 1 ? 0.055 : 0.09, lines, tint: 'grey' });
    });
    super([...links, ...atoms], more);
    Object.assign(this, { atoms, links });
  }
}
