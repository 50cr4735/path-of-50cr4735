// Hazır üç boyutlu konular: gök cisimleri ve moleküller.
import { glow } from './draw.js';
import { Body, Cluster, Mark, Rod, Solid, sky } from './space.js';
import { keep } from './store.js';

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

/** Yeryüzü haritası: karalar beyaz, denizler siyah. */
function atlas() {
  const map = new OffscreenCanvas(2048, 1024), c = map.getContext('2d'), at = ([lon, lat]) => [((lon + 180) / 360) * 2048, ((90 - lat) / 180) * 1024];
  const shape = (points) => {
    c.beginPath();
    points.forEach((point) => c.lineTo(...at(point)));
    c.closePath();
    c.fill();
  };
  c.fillStyle = '#000';
  c.fillRect(0, 0, 2048, 1024);
  c.fillStyle = c.strokeStyle = '#fff';
  c.lineJoin = 'round';
  c.lineWidth = 7;
  for (const land of LANDS) {
    shape(land);
    c.stroke();
  }
  c.fillStyle = '#000';
  SEAS.forEach(shape);
  return new THREE.CanvasTexture(map);
}

const NOISE = `float h(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
// Kraterler: her hücrede bir çukur ve çevresinde kabarık kenar.
float pits(vec3 p) { vec3 b = floor(p - .5); float s = 0.;
  for (int i = 0; i < 8; i++) { vec3 c = b + vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1); float r = .14 + .3 * h(c + 3.7); vec3 m = c + .5 + (vec3(h(c + 1.3), h(c + 5.1), h(c + 9.2)) - .5) * .5;
    float d = length(p - m) / r; s += r * (d < 1. ? (d * d - .75) : .25 * exp(-(d - 1.) * 5.)); } return s; }`;
/** Yüzeylerin resmi, küre açılmış halde: rengi ve (a kanalında) yüksekliği. Küre başına bir kez çizilir; her karede hesaplanmaz. */
const SURFACES = {
  earth: `uniform sampler2D map; vec4 surface(vec3 o) { float a = fbm(o * 14.) - .48, b = fbm(o * 14. + 31.) - .48, lat = abs(o.y);
    float land = smoothstep(.42, .58, texture2D(map, vUv + vec2(a, b) * vec2(.028, .05)).r), shore = smoothstep(.02, .5, textureLod(map, vUv + vec2(b, a) * .05, 4.).r);
    float dry = smoothstep(.34, .14, abs(lat - .36) + (fbm(o * 5.) - .5) * .5), high = fbm(o * 11.);
    vec3 ground = mix(vec3(.13, .34, .15), vec3(.24, .42, .17), high); ground = mix(ground, vec3(.72, .58, .34), dry * .85); ground = mix(ground, vec3(.42, .40, .33), smoothstep(.72, .86, lat));
    vec3 color = mix(mix(vec3(.02, .11, .27), vec3(.05, .30, .44), shore), ground * (.78 + .5 * high), land);
    color = mix(color, vec3(.90, .95, .98), smoothstep(.90, .955, lat + a * .12));
    float cloud = smoothstep(.53, .78, fbm(o * vec3(3.2, 5.4, 3.2) + fbm(o * 6.) * 1.1 + 4.)) * .62;
    return vec4(mix(color, vec3(.93, .96, 1.), cloud), fbm(o * 9.) * land * (1. - cloud) * .012); }`,
  rock: `uniform float air; vec4 surface(vec3 o) { float a = fbm(o * 2.6), f = fbm(o * 13.); vec3 color = mix(one, two, smoothstep(.32, .62, a)) * (.82 + .45 * f);
    color = mix(color, vec3(.93, .95, .97), air * smoothstep(.93, .96, abs(o.y) + (f - .5) * .06));
    return vec4(color, (fbm(o * 4.) * .30 + (pits(o * 3.4) * .5 + pits(o * 8. + 4.) * .22) * (1. - air * .7)) * .17); }`,
  gas: `uniform float spot; vec4 surface(vec3 o) { float swirl = fbm(o * vec3(5., 15., 5.) + fbm(o * 7.) * 1.4), y = o.y * 11. + (swirl - .5) * 1.5;
    float band = .5 + .5 * sin(y * 1.55) * cos(y * .57 + 1.); vec3 color = mix(one, two, smoothstep(.1, .85, band)); color = mix(color, vec3(.95, .89, .78), .5 * smoothstep(.62, .95, band)) * (.84 + .32 * swirl);
    vec2 e = vec2(atan(o.z, o.x) + 1.9, asin(o.y) + .38) / vec2(.26, .13); float d = length(e) + (swirl - .5) * .25;
    return vec4(mix(color, vec3(.74, .30, .17) * (.85 + .3 * sin(d * 9.)), spot * smoothstep(1.05, .8, d)), 0.); }`,
  ice: `vec4 surface(vec3 o) { return vec4(mix(one, two, .42 + .3 * o.y + .5 * (fbm(o * vec3(2., 11., 2.)) - .4)), 0.); }`,
  // Güneş'te renk değil, kaynayan yüzeyin taneleri ve lekeleri saklanır.
  star: `vec4 surface(vec3 o) { return vec4(fbm(o * 6.), fbm(o * 17.), smoothstep(.36, .28, fbm(o * 3.1 + 2.)), 0.); }`,
};
const color = (value) => ({ value: new THREE.Color().setStyle(value, THREE.LinearSRGBColorSpace) });

/** Cismin yüzey resmini çizer; ekran kartı yoksa küçük ve az ayrıntılı, yoksa oyunun başı takılır. */
function unrolled({ gl, density, slow }, name) {
  const [kind, one, two] = WORLDS[name], wide = slow ? 256 : density > 1 ? (kind === 'earth' ? 2048 : 1536) : density > 0.5 ? 1024 : 512, map = kind === 'earth' ? atlas() : null;
  const target = new THREE.WebGLRenderTarget(wide, wide / 2, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: slow ? 1 : 4, depthBuffer: false });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, uniforms: { one: color(one), two: color(two), air: { value: name === 'mars' ? 1 : 0 }, spot: { value: name === 'jupiter' ? 1 : 0 }, map: { value: map } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform vec3 one, two; varying vec2 vUv;\n${slow ? NOISE.replace('i < 5', 'i < 2') : NOISE}\n${SURFACES[kind]}
      void main() { float a = vUv.x * 6.2831853, b = vUv.y * 3.1415927; gl_FragColor = surface(vec3(-cos(a) * sin(b), -cos(b), sin(a) * sin(b))); }`,
  }));
  sheet.frustumCulled = false;
  const fresh = gl.shadowMap.needsUpdate;
  gl.shadowMap.needsUpdate = false;
  gl.setRenderTarget(target);
  gl.render(sheet, new THREE.Camera());
  gl.setRenderTarget(null);
  gl.shadowMap.needsUpdate = fresh;
  sheet.geometry.dispose();
  sheet.material.dispose();
  map?.dispose();
  return target.texture;
}

const VERTEX = `varying vec3 vP, vO; varying vec2 vUv; varying mat3 vM;
void main() { vUv = uv; vO = normal; vM = mat3(modelMatrix); vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
/** Renkler ekrana göredir; film merceğinden geçecekse ışığa çevrilir. */
const FILM = 'if (lens > .5) gl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.), vec3(2.2)) * 1.1;';
/** Gündüzü ve gecesi ışığın yerine göre belli olan yüzey; engebesi ışıkta seçilir. */
const LIT = `uniform sampler2D skin; uniform vec3 sun, eye, air; uniform float faint, lit, dim, thick, rough, lens; varying vec3 vP, vO; varying vec2 vUv; varying mat3 vM;
void main() {
  vec3 o = normalize(vO), color = texture2D(skin, vUv).rgb; float a = vUv.x * 6.2831853, b = vUv.y * 3.1415927;
  vec3 slope = vec3(0.);
  if (rough > 0.) { vec2 d = 1. / vec2(textureSize(skin, 0));
    slope = vec3(sin(a), 0., cos(a)) * (texture2D(skin, vUv + vec2(d.x, 0.)).a - texture2D(skin, vUv - vec2(d.x, 0.)).a) / (d.x * 12.566 * max(.08, sin(b)))
      + vec3(-cos(a) * cos(b), sin(b), sin(a) * cos(b)) * (texture2D(skin, vUv + vec2(0., d.y)).a - texture2D(skin, vUv - vec2(0., d.y)).a) / (d.y * 6.283); }
  vec3 whole = normalize(vM * o), n = normalize(vM * (o - slope)), l = normalize(sun - vP);
  float face = dot(whole, l), day = smoothstep(-.10, .18, face), view = max(dot(whole, normalize(eye - vP)), 0.);
  color *= dim + day * (.14 + .88 * max(dot(n, l), 0.)) + lit * .2;
  gl_FragColor = vec4(mix(color, air * (.06 + .94 * smoothstep(-.25, .5, face)), thick * pow(1. - view, 2.6)), faint); ${FILM}
}`;
const BURNING = `uniform sampler2D skin; uniform vec3 eye, one, two; uniform float faint, lit, time, lens; varying vec3 vP, vO; varying vec2 vUv; varying mat3 vM;
void main() { float face = max(dot(normalize(vM * vO), normalize(eye - vP)), 0.), g = texture2D(skin, vUv + vec2(time * .0016, 0.)).r, f = texture2D(skin, vUv - vec2(time * .0012, 0.)).g, dark = texture2D(skin, vUv).b;
  gl_FragColor = vec4(mix(one, two, clamp(pow(face, .6) * .75 + (g - .45) * 1.1 + (f - .5) * .5, 0., 1.)) * (.66 + .34 * g + .2 * lit) * (1. - .45 * dark) + vec3(.16, .05, 0.) * (1. - face), faint); ${FILM} }`;
/** Kenardaki havanın rengi ve kalınlığı; kaya için yüzeyin kendi rengi. */
const AIR = { earth: ['#4dadff', 0.8], rock: [null, 0.12], gas: [null, 0.35], ice: [null, 0.55], star: [null, 0] };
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
    const [air, thick] = AIR[kind];
    this.skin = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: this.star ? BURNING : LIT,
      uniforms: { ...sky, skin: { value: null }, one: color(one), two: color(two), air: color(air ?? two), thick: { value: name === 'mars' ? 0.5 : thick }, rough: { value: kind === 'rock' || kind === 'earth' ? 1 : 0 }, dim: { value: 0 }, faint: { value: 1 }, lit: { value: 0 } },
    });
    this.part(new THREE.SphereGeometry(1, 96, 64), this.skin, false);
    const light = Object.assign(new THREE.MeshBasicMaterial(), { userData: { solid: 1 } });
    this.pole = [this.part(new THREE.CylinderGeometry(0.014, 0.014, 2.9, 12), light), this.part(new THREE.ConeGeometry(0.05, 0.15, 20), light)];
    if (!(ring ?? ringed)) return;
    // Gezegenin gölgesi halkanın üstüne düşer.
    const disc = this.part(new THREE.RingGeometry(1.28, 2.25, 128, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, depthWrite: false, uniforms: { sun: sky.sun, lens: sky.lens, mid: { value: new THREE.Vector3() }, size: { value: 1 }, faint: { value: 1 } },
      vertexShader: 'varying float far; varying vec3 vP; void main() { far = length(position.xz); vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform vec3 sun, mid; uniform float faint, size, lens; varying float far; varying vec3 vP; float h1(float x) { return fract(sin(floor(x) * 91.7) * 4371.3); }
        float v(float x) { return mix(h1(x), h1(x + 1.), smoothstep(0., 1., fract(x))); }
        void main() { float a = smoothstep(1.28, 1.36, far) * smoothstep(2.25, 2.2, far) * (.35 + .45 * v(far * 26.) + .25 * v(far * 90.)) * (1. - .9 * smoothstep(.045, .025, abs(far - 1.95)));
          vec3 l = normalize(sun - vP), c = mid - vP; float t = dot(c, l), d = length(c - l * t) / size, dark = step(0., t) * smoothstep(1.03, .97, d);
          gl_FragColor = vec4(mix(vec3(.72, .60, .42), vec3(.93, .85, .69), v(far * 14.)) * (1. - .88 * dark), clamp(a, 0., 1.) * faint); ${FILM} }`,
    }), false);
    disc.material.userData.clear = true;
    this.disc = disc.material.uniforms;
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
    const { uniforms } = this.skin;
    if (this.object.visible) uniforms.skin.value = keep(this.name, (pen) => unrolled(pen, this.name));
    uniforms.lit.value = this.lit;
    // Güneş sahnedeyse gece yüzü de seçilsin: hangi gezegen olduğu belli kalır.
    uniforms.dim.value = this.space?.sun ? 0.3 : 0.055;
    if (this.disc) {
      this.disc.mid.value.copy(this.centre());
      this.disc.size.value = this.reach;
    }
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
const ATOMS = { H: ['#f2fdff', 0.34], C: ['#566b7d', 0.5], O: ['rose', 0.48], N: ['blue', 0.49], S: ['amber', 0.58], P: ['orange', 0.56], F: ['green', 0.44], Cl: ['green', 0.58], Br: ['orange', 0.62], I: ['violet', 0.68], Na: ['violet', 0.6], K: ['violet', 0.68], Mg: ['teal', 0.58], Ca: ['teal', 0.66], Fe: ['orange', 0.6] };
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
