// Oyuncu: iskeleti olan, yürüyen, oturan, konuşan, bakan insan. Bedeni, yüzü ve giysileri kilden örülür.
import { ease, lerp, unit } from '../video/look.js';
import { curves, tween } from './flow.js';
import { grade } from './grade.js';
import { dress } from './matter.js';
import { now } from './node.js';
import { around, bind, blob, field, mesh, tube } from './sculpt.js';
import { Body, placeOf } from './space.js';
import { keep } from './store.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), RAD = Math.PI / 180;
const SIDES = { R: -1, L: 1 };
/** Kemikler: adı, bağlı olduğu kemik ve 1,75 m boyunda yeri. Kollar örgüde iki yana açık durur. */
const ARM = 42 * RAD, out = (from, long) => [from[0] + Math.sin(ARM) * long, from[1] - Math.cos(ARM) * long, from[2]];
const SHOULDER = [0.172, 1.405, -0.012], ELBOW = out(SHOULDER, 0.285), WRIST = out(ELBOW, 0.25), KNUCKLE = out(WRIST, 0.088), TIP = out(WRIST, 0.128);
const BONES = [['hips', null, [0, 0.94, 0]], ['spine', 'hips', [0, 1.06, -0.005]], ['chest', 'spine', [0, 1.21, -0.01]], ['neck', 'chest', [0, 1.455, -0.022]], ['head', 'neck', [0, 1.54, -0.008]],
  ...Object.entries(SIDES).flatMap(([s, k]) => [[`arm${s}`, 'chest', SHOULDER], [`fore${s}`, `arm${s}`, ELBOW], [`hand${s}`, `fore${s}`, WRIST], [`finger${s}`, `hand${s}`, KNUCKLE], [`tip${s}`, `finger${s}`, TIP],
    [`thigh${s}`, 'hips', [0.092, 0.92, 0]], [`shin${s}`, `thigh${s}`, [0.096, 0.5, 0.004]], [`foot${s}`, `shin${s}`, [0.098, 0.085, -0.01]]].map(([name, up, [x, y, z]]) => [name, up, [x * k, y, z]]))];
const ORDER = Object.fromEntries(BONES.map(([name], i) => [name, i])), PLACE = Object.fromEntries(BONES.map(([name, , at]) => [name, at]));
const both = (make) => Object.entries(SIDES).flatMap(([s, k]) => make(s, ([x, y, z]) => [x * k, y, z], k));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Yüz: gözlerin arası başlangıç noktasıdır; çene -0.118'de, tepe 0.118'dedir. */
const HEAD = [0, 1.645, 0.0];
function face({ woman, old, heavy }) {
  const jaw = woman ? 0.9 : 1.04, s = (list) => list.flatMap((part) => (part.a[0] === 0 && !(part.b?.[0]) ? [part] : [part, { ...part, a: [-part.a[0], part.a[1], part.a[2]], ...(part.b && { b: [-part.b[0], part.b[1], part.b[2]] }), turn: -(part.turn ?? 0) }]));
  return s([
    blob([0, 0.03, -0.014], [0.0745, 0.088, 0.092], { k: 0.01 }), blob([0, -0.038, 0.017], [0.0595 * jaw + heavy * 0.008, 0.07, 0.066], { k: 0.035 }), blob([0, 0.045, 0.034], [0.055, 0.04, 0.05], { k: 0.03 }),
    blob([0.037 * jaw, -0.07, 0.02], [0.014, 0.018, 0.028], { k: 0.035 }), blob([0, -0.098, 0.062], [0.02 * jaw, 0.012, 0.014], { k: 0.032 }),
    blob([0.044, -0.029, 0.052], [0.017, 0.014, 0.019], { k: 0.024 }), blob([0.03, -0.052, 0.058], [0.018 + heavy * 0.008, 0.024, 0.016], { k: 0.03 }),
    tube([0.009, 0.0235, 0.083], [0.046, 0.0225, 0.0655], woman ? 0.006 : 0.0085, 0.005, { k: 0.016 }),
    blob([0.0325, 0.0005, 0.0905], [0.0195, 0.0115, 0.017], { cut: true, k: 0.012 }),
    tube([0, 0.014, 0.083], [0, -0.027, 0.103], 0.0062, 0.0082, { k: 0.014 }), blob([0, -0.0315, 0.1045], [0.0088, 0.0078, 0.0085], { k: 0.01 }), blob([0.0108, -0.0345, 0.0935], [0.0062, 0.0058, 0.0085], { k: 0.008 }),
    blob([0.0058, -0.0405, 0.0985], [0.003, 0.0035, 0.0045], { cut: true, k: 0.004 }),
    tube([0, -0.0605, 0.0872], [0.0225, -0.0655, 0.0785], woman ? 0.0052 : 0.004, 0.0016, { k: 0.008 }), tube([0, -0.0715, 0.0856], [0.0175, -0.0685, 0.0798], woman ? 0.006 : 0.005, 0.0022, { k: 0.008 }),
    tube([0, -0.066, 0.0935], [0.0235, -0.0662, 0.084], 0.0012, 0.0005, { cut: true, k: 0.004 }),
    blob([0.0765, -0.004, -0.014], [0.0062, 0.0265, 0.0165], { k: 0.007, turn: -0.2 }), blob([0.0725, -0.027, -0.005], [0.0055, 0.008, 0.0075], { k: 0.009 }), blob([0.0835, -0.001, -0.009], [0.0055, 0.0165, 0.0085], { cut: true, k: 0.006 }),
    tube([0, -0.085, -0.02], [0, -0.215, -0.03], woman ? 0.04 : 0.049, woman ? 0.044 : 0.056, { k: 0.026 }), tube([0.02, -0.19, 0.03], [0.05, -0.06, -0.02], 0.009, 0.012, { k: 0.03 }),
    ...(old ? [tube([0.022, -0.036, 0.093], [0.034, -0.066, 0.074], 0.0016, 0.0012, { cut: true, k: 0.009 })] : []),
  ]);
}

const TORSO = ({ woman, heavy }) => [
  blob([0, 1.285, -0.008], [woman ? 0.148 : 0.168, 0.185, 0.108 + heavy * 0.03], { bone: 'chest', k: 0.06 }), blob([0, 1.1, 0.002 + heavy * 0.035], [(woman ? 0.118 : 0.138) + heavy * 0.05, 0.15, 0.094 + heavy * 0.07], { bone: 'spine', k: 0.07 }), blob([0, 0.94, -0.006], [(woman ? 0.16 : 0.15) + heavy * 0.04, 0.115, 0.108 + heavy * 0.04], { bone: 'hips', k: 0.07 }),
  tube([-0.145, 1.405, -0.014], [0.145, 1.405, -0.014], 0.052, 0.052, { bone: 'chest', k: 0.05 }), tube([0, 1.38, -0.02], [0, 1.52, -0.026], 0.075, 0.05, { bone: 'chest', k: 0.06 }), ...both((s, k) => [tube(k([0.03, 1.492, -0.035]), k([0.135, 1.425, -0.022]), 0.034, 0.036, { bone: 'chest', k: 0.05 })]),
  ...(woman ? both((s, k) => [blob(k([0.07, 1.265, 0.075]), [0.062, 0.062, 0.052], { bone: 'chest', k: 0.045 })]) : []),
];
const SLEEVE = (thick, wrist, more, end = 1) => both((s, k) => [tube(k(SHOULDER), k(ELBOW), thick * 1.1, thick * 0.88, { bone: `arm${s}`, k: 0.05 }), ...(end > 0 ? [tube(k(ELBOW), k(mix(ELBOW, WRIST, end)), thick * 0.88, wrist, { bone: `fore${s}`, k: 0.02, ...more })] : [])]);
const LEGS = (thick, knee, hem, to = 0.1) => both((s, k) => [tube(k([0.088, 0.9, -0.004]), k(PLACE.thighL.map((v, i) => (i === 1 ? 0.5 : PLACE.shinL[i]))), thick, knee, { bone: `thigh${s}`, k: 0.045 }), ...(to < 0.49 ? [tube(k(PLACE.shinL), k([0.098, to, -0.008]), knee, hem, { bone: `shin${s}`, k: 0.03 })] : [])]);
/** Eteğin köşeleri iki bacağın arasında paylaşılır. */
const split = (x, y) => { const t = unit((0.95 - y) / 0.5), side = unit(x / 0.16 + 0.5), low = unit((0.55 - y) / 0.4) * 0.75; return { hips: 1 - t * 0.85, thighL: t * side * (1 - low), thighR: t * (1 - side) * (1 - low), shinL: t * side * low, shinR: t * (1 - side) * low }; };
const SKIRT = (hem, wide) => [0.9, 0.74, 0.58, 0.42, 0.26, 0.1, -0.04].filter((y) => y > hem - 0.14).map((y) => blob([0, y, 0], [0.15 + (0.95 - y) * wide, 0.13, 0.115 + (0.95 - y) * wide * 0.85], { bone: split, k: 0.14 }));

const wave = (x, y, z, k) => Math.sin(x * 31 * k + y * 47 * k + Math.sin(z * 23 * k + y * 19 * k) * 2) * Math.sin(y * 29 * k - z * 37 * k + Math.sin(x * 21 * k) * 1.5);
/** Giysi: parçaları, kumaşı, kesildiği yerler ve kırışıkları. */
const WEAR = {
  shirt: (me) => ({ parts: [...TORSO(me), ...SLEEVE(0.05, 0.036)], hem: 0.93, neck: 0.068 }),
  tshirt: (me) => ({ parts: [...TORSO(me), ...SLEEVE(0.056, 0.05, {}, 0)], hem: 0.925, neck: 0.072, arm: 0.62 }),
  suit: (me) => ({ parts: [...TORSO(me).map((part) => ({ ...part, ...(part.size ? { size: part.size.map((v) => v + 0.016) } : { r: part.r + 0.012, s: part.s + 0.006 }) })), ...SLEEVE(0.06, 0.044)], hem: 0.8, neck: 0.066, open: 0.075 }),
  coat: (me) => ({ parts: [...TORSO(me).map((part) => ({ ...part, ...(part.size ? { size: part.size.map((v) => v + 0.02) } : { r: part.r + 0.014, s: part.s + 0.008 }) })), ...SLEEVE(0.066, 0.05), ...SKIRT(0.5, 0.16)], hem: 0.52, neck: 0.066, open: 0.05, folds: 1.5 }),
  robe: (me) => ({ parts: [...TORSO(me).map((part) => ({ ...part, ...(part.size && { size: part.size.map((v) => v + 0.02) }) })), ...SLEEVE(0.064, 0.085), ...SKIRT(0.08, 0.14)], hem: 0.06, neck: 0.068, folds: 2.2 }),
  dress: (me) => ({ parts: [...TORSO(me), ...SLEEVE(0.05, 0.04, {}, 0.1), ...SKIRT(0.34, 0.26)], hem: 0.36, neck: 0.085, folds: 1.8 }),
};

/** Saç: kafayı saran kabuk ile biçemin dökülen parçaları. `line` alnın saç çizgisi. */
const HAIR = {
  short: { grow: 0.0105, back: -0.075 }, long: { grow: 0.014, back: -0.1, more: [tube([0.055, 0.02, -0.045], [0.07, -0.2, -0.035], 0.038, 0.026, { k: 0.04 }), tube([0, 0.0, -0.08], [0, -0.24, -0.085], 0.055, 0.045, { k: 0.05 })] },
  bun: { grow: 0.01, back: -0.085, more: [blob([0, 0.055, -0.128], 0.036, { k: 0.02 })] }, curly: { grow: 0.026, back: -0.085, curl: 0.011 }, tail: { grow: 0.01, back: -0.085, more: [tube([0, 0.03, -0.115], [0, -0.16, -0.14], 0.024, 0.014, { k: 0.02 })] }, bald: null,
};
const HATS = ['cap', 'hat', 'beret', 'turban', 'scarf', 'helmet', 'crown', 'straw'];

const POSES = {
  stand: {}, think: { armR: [0.35, -0.75, 0.45], foreR: [-0.55, 0.75, 0.42], curlR: 0.7, armL: [0.3, -0.9, 0.35], foreL: [-0.95, 0.05, 0.4], head: [8, -10, 5] }, point: { armR: [0.42, -0.1, 0.9], foreR: [0.25, 0.08, 0.97], curlR: 0.1 },
  wave: { armR: [0.85, -0.25, 0.3], foreR: [0.3, 0.95, 0.15], curlR: 0, swingR: 1 }, explain: { armR: [0.35, -0.85, 0.35], foreR: [0.25, 0.1, 0.95], armL: [0.3, -0.88, 0.32], foreL: [0.1, 0.0, 1], curlR: 0.15, curlL: 0.15, lively: 1 },
  happy: { armR: [0.75, 0.55, 0.25], foreR: [0.2, 1, 0.1], armL: [0.75, 0.55, 0.25], foreL: [0.2, 1, 0.1], curlR: 0.9, curlL: 0.9, head: [-10, 0, 0] }, sad: { spine: [16, 0, 0], head: [26, 0, 0], armR: [0.08, -1, 0.12], armL: [0.08, -1, 0.12] },
  cross: { armR: [0.3, -0.85, 0.42], foreR: [-0.95, 0.12, 0.35], armL: [0.3, -0.9, 0.4], foreL: [-0.95, 0.02, 0.45], curlR: 0.5, curlL: 0.5 }, hold: { armR: [0.15, -0.95, 0.25], foreR: [-0.1, 0.05, 1], armL: [0.15, -0.95, 0.25], foreL: [-0.1, 0.05, 1], curlR: 0.6, curlL: 0.6 },
  write: { armR: [0.3, -0.8, 0.5], foreR: [-0.35, -0.15, 0.9], armL: [0.3, -0.8, 0.5], foreL: [-0.55, -0.15, 0.85], curlR: 0.8, curlL: 0.2, spine: [14, 0, 0], head: [22, 0, 0] }, hips: { armR: [0.75, -0.65, -0.1], foreR: [-0.75, -0.55, 0.4], armL: [0.75, -0.65, -0.1], foreL: [-0.75, -0.55, 0.4], curlR: 0.6, curlL: 0.6 },
  pray: { armR: [0.25, -0.85, 0.45], foreR: [-0.5, 0.6, 0.6], armL: [0.25, -0.85, 0.45], foreL: [-0.5, 0.6, 0.6], curlR: 0, curlL: 0, head: [16, 0, 0] }, fight: { armR: [0.3, -0.6, 0.6], foreR: [-0.35, 0.8, 0.5], armL: [0.3, -0.4, 0.8], foreL: [-0.3, 0.75, 0.6], curlR: 1, curlL: 1, spine: [8, 12, 0] },
};
const REST = { armR: [0.13, -1, 0.02], foreR: [0.06, -1, 0.2], armL: [0.13, -1, 0.02], foreL: [0.06, -1, 0.2], curlR: 0.35, curlL: 0.35, spine: [0, 0, 0], head: [0, 0, 0], lively: 0, swingR: 0, sit: 0, kneel: 0, lie: 0 };
const MOODS = { calm: [0.15, 0, 0, 1], happy: [1, 0.15, 0.1, 0.82], sad: [-0.75, 0.5, -0.5, 0.8], surprised: [0, 1, 0.3, 1.25], angry: [-0.45, -1, -0.9, 0.85], tired: [-0.1, 0.1, -0.2, 0.55] };

const flesh = (tint, own, lips = null) => {
  const material = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.52, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 fAt; void main() { fAt = position;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying vec3 fAt; uniform vec3 sunny, sunTint; float fh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); } float fn(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(mix(fh(i), fh(i + vec3(1, 0, 0)), f.x), mix(fh(i + vec3(0, 1, 0)), fh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(fh(i + vec3(0, 0, 1)), fh(i + vec3(1, 0, 1)), f.x), mix(fh(i + vec3(0, 1, 1)), fh(i + 1.), f.x), f.y), f.z); } void main() {`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n float blot = fn(fAt * 70.) * .6 + fn(fAt * 190.) * .4; diffuseColor.rgb *= .93 + .12 * blot; float pore = fn(fAt * 1400.);' + (lips ? `
 float ax = abs(fAt.x), ly = fAt.y + .0661, front = smoothstep(.055, .07, fAt.z), rise = .0078 * pow(max(0., 1. - pow(ax / .0235, 2.)), .8) - .0014 * exp(-pow(ax / .0035, 2.)), fall = .0092 * pow(max(0., 1. - pow(ax / .0205, 2.)), .7); float lip = front * (ly > 0. ? smoothstep(rise + .0009, rise - .0009, ly) : smoothstep(fall + .0012, fall - .0012, -ly)) * step(ax, .0235); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(${lips.join()}), lip * .9); pore = mix(pore, -.9, lip * .6); diffuseColor.rgb *= 1. - .82 * front * smoothstep(.0013, .0002, abs(ly + ax * ax * .6)) * smoothstep(.0245, .021, ax);` : ''))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * (.88 + .25 * pore);')
      // Işık derinin içinde dağılır: gölgenin sınırı kızarır ve yumuşar.
      .replace('#include <opaque_fragment>', 'float edge = dot(normal, sunny); outgoingLight += diffuseColor.rgb * sunTint * vec3(.10, .03, .018) * smoothstep(-.4, .05, edge) * smoothstep(.6, .05, edge);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => `flesh${lips ?? ''}`;
  material.userData = { solid: 1, casts: true, takes: true };
  return material;
};
const eyeball = (tint) => {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.08 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.iris = { value: new THREE.Color(tint) };
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 eAt; void main() { eAt = normalize(position);');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 eAt; uniform vec3 iris; void main() {').replace('#include <color_fragment>', `float r = acos(clamp(normalize(eAt).z, -1., 1.)), a = atan(eAt.y, eAt.x); vec3 white = mix(vec3(.80, .77, .74), vec3(.68, .42, .38), smoothstep(.75, 1.35, r));
      vec3 ring = iris * (.55 + .5 * smoothstep(.16, .44, r) + .22 * sin(a * 37. + sin(a * 11.) * 3.)) * mix(1., .28, smoothstep(.38, .47, r)); diffuseColor.rgb = mix(mix(vec3(.004), ring, smoothstep(.17, .2, r)), white, smoothstep(.455, .5, r)) * (.55 + .45 * smoothstep(.95, -.1, eAt.y));`);
  };
  material.customProgramCacheKey = () => 'eye';
  material.userData = { solid: 1, casts: false, takes: true };
  return material;
};

const shelf = new Map();
/** Aynı ölçüdeki örgüler bir kez kurulur. */
const made = (key, make) => { const name = `${key}/${grade.fine}`; if (!shelf.has(name)) { if (shelf.size > 60) shelf.clear(); shelf.set(name, make()); } return shelf.get(name); };

export class Actor extends Body {
  constructor({ tall, who = 'man', skin = '#c68e6c', hair = '#2a1d15', style, eyes = '#5b3b22', wear = 'shirt', top, legs = '#2e333d', shoes = '#2b2019', beard = false, hat = null, hatTint = '#5a3b26', glasses = false, heavy = 0, pose = 'stand', mood = 'calm', matter = 'cloth', talks = false, ...more } = {}) {
    super(more);
    const kinds = { man: 1.78, woman: 1.67, oldman: 1.72, oldwoman: 1.6, boy: 1.3, girl: 1.27 };
    // Rengi söylenmeyen kişiler birbirinin aynısı olmasın.
    top ??= { man: '#3f5f7d', woman: '#8a3f45', oldman: '#6b5a44', oldwoman: '#5c4a68', boy: '#4d7a4a', girl: '#c08a35' }[who];
    if (!kinds[who]) throw new Error(`Actor: who is one of ${Object.keys(kinds).join(', ')}`);
    if (!WEAR[wear]) throw new Error(`Actor: wear is one of ${Object.keys(WEAR).join(', ')}`);
    if (!POSES[pose]) throw new Error(`Actor: there is no pose "${pose}"; use ${Object.keys(POSES).join(', ')}`);
    if (hat && !HATS.includes(hat)) throw new Error(`Actor: hat is one of ${HATS.join(', ')}`);
    const woman = /woman|girl/.test(who), old = who.startsWith('old'), child = /boy|girl/.test(who), manner = style ?? (woman ? 'long' : 'short');
    if (!(manner in HAIR)) throw new Error(`Actor: style is one of ${Object.keys(HAIR).join(', ')}`);
    Object.assign(this, { tall: tall ?? kinds[who], who, mood, talks, held: [], gaze: null, step3: 0, pace: 0, mouth: 0, near3: null, r: (tall ?? kinds[who]) / 2, foot: [0.1, 0.1], seat: 0.46 });
    this.look3 = { woman: woman && !child, old, child, heavy: unit(heavy), skin, hair: old && hair === '#2a1d15' ? '#b9b5ae' : hair, style: manner, eyes, wear, top, legs, shoes, beard, hat, hatTint, glasses, matter };
    this.want = { ...REST, ...POSES[pose] };
    this.body = structuredClone(this.want);
    this.mind = [...(MOODS[mood] ?? MOODS.calm)];
    this.raise = () => this.build();
    this.bones = this.frame();
  }

  // ---- Kuruluş ----

  /** Kemikler örgü kurulmadan da durur: eller ve baş provada da yerini bilir. */
  frame() {
    const bones = BONES.map(([name]) => Object.assign(new THREE.Bone(), { name }));
    BONES.forEach(([, up, at], i) => { const home = up ? PLACE[up] : [0, 0, 0]; bones[i].position.set(at[0] - home[0], at[1] - home[1], at[2] - home[2]); if (up) bones[ORDER[up]].add(bones[i]); });
    this.rig = new THREE.Group();
    this.rig.add(bones[0]);
    this.object.add(this.rig);
    this.bone = Object.fromEntries(bones.map((bone) => [bone.name, bone]));
    if (this.look3.child) this.bone.head.scale.setScalar(1.26);
    return bones;
  }

  build() {
    const { look3: me } = this, fine = grade.fine, skeleton = new THREE.Skeleton(this.bones), own = { sunny: { value: new THREE.Vector3() }, sunTint: { value: new THREE.Color() } };
    this.own = own;
    this.rig.updateMatrixWorld(true);
    // Kemiklerin bağlandığı duruş, hepsi dik dururkendir; gövdenin yeri ve boyu hesaba katılmaz.
    const home = this.rig.matrixWorld.clone().invert();
    BONES.forEach(([, , at], i) => skeleton.boneInverses[i].makeTranslation(-at[0], -at[1], -at[2]));
    const worn = (key, parts, cell, material, shape = null, sharp = 55) => {
      const geometry = made(`${key}`, () => { const tight = parts.filter(({ cut }) => !cut); const [low, high] = around(tight, 0.012); const all = mesh(field(parts, shape), [low.map((v) => v - cell * 2), high.map((v) => v + cell * 2)], cell / fine); bind(all, parts, ORDER, sharp); if (material.vertexColors) all.setAttribute('color', new THREE.BufferAttribute(new Float32Array(all.getAttribute('position').count * 3).fill(1), 3)); return all; });
      const body = new THREE.SkinnedMesh(geometry, material);
      body.frustumCulled = false;
      body.bind(skeleton, new THREE.Matrix4());
      body.receiveShadow = true;
      this.parts.push({ mesh: body, material, follow: false, solid: 1 });
      this.rig.add(body);
      return body;
    };
    home.identity();
    const tone = new THREE.Color(me.skin), hide = flesh(tone.lerp(new THREE.Color().setScalar(tone.r * 0.3 + tone.g * 0.6 + tone.b * 0.1), 0.3), own), id = [me.woman, me.heavy].join();
    const cloth = (tint, size = 0.35) => dress(me.matter, { tint, size });
    const wear = WEAR[me.wear](me), { folds = 1 } = wear;
    worn(`${me.wear}/${id}`, wear.parts, 0.0105, cloth(me.top), (d, x, y, z) => {
      // Kırışıklar dirsekte, belde ve etekte toplanır.
      const bend = Math.exp(-(((Math.abs(x) - ELBOW[0]) * 9) ** 2) - (((y - ELBOW[1]) * 9) ** 2)) + 0.6 * Math.exp(-(((y - 1.05) * 8) ** 2)) + 0.25, skirt = y < 0.9 && folds > 1.4 ? Math.sin(Math.atan2(x, z) * 15 + Math.sin(y * 7) * 0.8) * 0.007 * folds * unit((0.95 - y) * 2.2) : 0;
      let e = d - wave(x, y, z, 1) * 0.0035 * bend * folds - wave(x + 3, y, z, 0.45) * 0.004 * bend + skirt;
      e = Math.max(e, wear.hem - y);
      e = Math.max(e, Math.min((Math.abs(x) - SHOULDER[0]) * Math.sin(ARM) + (SHOULDER[1] - y) * Math.cos(ARM) - (wear.arm ? 0.285 * wear.arm : 0.53), Math.abs(x) - 0.2));
      const neck = Math.hypot(x, (y - 1.535) * 0.62, z - 0.004) - wear.neck * (me.woman ? 0.95 : 1);
      e = Math.max(e, -neck);
      if (wear.open) e = Math.max(e, -(Math.max(Math.abs(x) - Math.max(0, (y - (1.47 - wear.open * 4.2)) * 0.26), 0.03 - z)));
      return Math.abs(neck) < 0.02 && y > 1.38 ? e - 0.004 * (1 - Math.abs(neck) / 0.02) : e;
    });
    if (me.wear === 'suit' || me.wear === 'coat') worn(`inner/${id}`, TORSO(me), 0.012, cloth('#e4e1da'), (d, x, y, z) => Math.max(d, 0.95 - y, -(Math.hypot(x, (y - 1.53) * 0.62, z - 0.006) - 0.06)));
    if (me.wear === 'suit') worn('tie', [tube([0, 1.435, 0.062], [0, 1.17, 0.112], 0.013, 0.023, { bone: 'chest' })], 0.006, cloth('#7d2430'));
    if (me.wear !== 'robe') worn(`legs/${id}/${me.wear === 'dress'}`, me.wear === 'dress' ? LEGS(0.072, 0.05, 0.036, 0.1) : [TORSO(me)[2], ...LEGS(0.084, 0.064, 0.056)], 0.011, me.wear === 'dress' ? hide : cloth(me.legs), (d, x, y, z) => Math.max(d - (me.wear === 'dress' ? 0 : wave(x, y, z, 0.8) * 0.003 * (0.3 + Math.exp(-(((y - 0.5) * 9) ** 2)) + Math.exp(-(((y - 0.14) * 12) ** 2)))), 0.07 - y, y - 0.985));
    worn('shoes', both((s, k) => [tube(k([0.098, 0.05, -0.045]), k([0.1, 0.034, 0.135]), 0.042, 0.036, { bone: `foot${s}`, k: 0.02 }), tube(k([0.098, 0.05, -0.02]), k([0.098, 0.12, -0.014]), 0.042, 0.043, { bone: `foot${s}`, k: 0.03 })]), 0.007, dress('leather', { tint: me.shoes, size: 0.5 }), (d, x, y) => Math.max(d, 0.004 - y, y - 0.125));
    if (wear.arm !== undefined || me.wear === 'dress') worn(`arms/${me.woman}`, SLEEVE(me.woman ? 0.036 : 0.043, me.woman ? 0.021 : 0.026), 0.009, hide);
    worn(`hands/${me.woman}`, both((s, k) => this.hand(s, k)), 0.0036, hide, null, 120);
    this.head(hide, skeleton);
  }

  hand(s, k) {
    const size = this.look3.woman ? 0.9 : 1, along = [Math.sin(ARM), -Math.cos(ARM), 0], at = (long, wide, deep = 0) => k([WRIST[0] + along[0] * long + deep * Math.cos(ARM), WRIST[1] + along[1] * long + deep * Math.sin(ARM), WRIST[2] + wide]), hand = `hand${s}`;
    return [tube(at(-0.05, 0), at(0.01, 0), 0.0255 * size, 0.0215 * size, { bone: hand }), tube(at(0.03, 0.014), at(0.082, 0.02), 0.0145 * size, 0.0125 * size, { bone: hand, k: 0.016 }), tube(at(0.03, -0.012), at(0.078, -0.02), 0.0145 * size, 0.0115 * size, { bone: hand, k: 0.016 }), tube(at(0.02, 0.0), at(0.08, 0.0), 0.0145 * size, 0.0125 * size, { bone: hand, k: 0.016 }),
      ...[[0.027, 0.076, 0.9], [0.009, 0.084, 1], [-0.009, 0.08, 0.95], [-0.026, 0.063, 0.82]].flatMap(([wide, long, thick]) => [tube(at(0.084, wide * 0.95), at(0.13, wide), 0.0095 * thick * size, 0.0086 * thick * size, { bone: `finger${s}`, k: 0.005 }), tube(at(0.13, wide), at(0.092 + long, wide), 0.0086 * thick * size, 0.0068 * thick * size, { bone: `tip${s}`, k: 0.004 })]),
      tube(at(0.022, 0.026), at(0.062, 0.05, -0.008), 0.0135 * size, 0.0105 * size, { bone: hand, k: 0.014 }), tube(at(0.062, 0.05, -0.008), at(0.1, 0.056, -0.012), 0.0102 * size, 0.0078 * size, { bone: hand, k: 0.006 })];
  }

  head(hide) {
    const { look3: me } = this, { fine } = grade, top = new THREE.Group(), home = this.bone.head;
    top.position.set(HEAD[0] - PLACE.head[0], HEAD[1] - PLACE.head[1], HEAD[2] - PLACE.head[2]);
    home.add(top);
    const place = (shape, material, at = [0, 0, 0], where = top) => { const one = new THREE.Mesh(shape, material); one.position.set(...at); one.receiveShadow = true; where.add(one); this.parts.push({ mesh: one, material, follow: false, solid: 1 }); return one; };
    const parts = face(me), skull = made(`face/${me.woman}/${me.old}/${me.heavy}`, () => {
      const shape = mesh(field(parts), [[-0.095, -0.2, -0.125], [0.095, 0.13, 0.125]], 0.0028 / fine), at = shape.getAttribute('position'), paint = new Float32Array(at.count * 3), open = new Float32Array(at.count * 3), smile = new Float32Array(at.count * 3);
      const near = (x, y, z, [a, b, c], r) => Math.exp(-(((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (r * r)));
      for (let i = 0; i < at.count; i++) {
        const x = at.getX(i), y = at.getY(i), z = at.getZ(i), ax = Math.abs(x);
        const upper = Math.min(...[parts.find((part) => part.a[1] === -0.0605), parts.find((part) => part.a[1] === -0.0715)].map((lip) => { const t = unit(ax / lip.b[0]); return Math.hypot(ax - lip.b[0] * t, (y - lerp(lip.a[1], lip.b[1], t)) * 1.1, (z - lerp(lip.a[2], lip.b[2], t)) * 0.8) - lerp(lip.r, lip.s, t); }));
        const lip = unit(1 - upper / 0.0022) * Number(z > 0.07), red = 0.5 * near(ax, y, z, [0.04, -0.035, 0.07], 0.022) + 0.45 * near(x, y, z, [0, -0.034, 0.105], 0.014) + 0.35 * near(ax, y, z, [0.08, -0.01, -0.01], 0.02), socket = 0.3 * near(ax, y, z, [0.031, -0.004, 0.08], 0.016);
        const shave = me.woman || me.child ? 0 : 0.16 * unit((-0.045 - y) / 0.02) * unit((z + 0.01) / 0.03) * unit((y + 0.13) / 0.02) * (1 - lip), tone = [1 - 0.12 * socket - shave, 1 - 0.26 * red - 0.28 * socket - shave, 1 - 0.3 * red - 0.22 * socket - shave * 0.8];
        for (let c = 0; c < 3; c++) paint[i * 3 + c] = tone[c];
        // Ağzın açılması: dudak çizgisinin altı çeneyle birlikte iner.
        const low = y < -0.0661 ? 1 : 0, front = unit((z + 0.02) / 0.06) * unit((y + 0.17) / 0.045), wide = Math.exp(-((ax / 0.05) ** 4));
        open.set([0, -0.017 * low * front * (0.35 + 0.65 * wide) * (1 - 0.55 * unit((ax - 0.012) / 0.012) * lip), -0.005 * low * front], i * 3);
        const corner = near(ax, y, z, [0.024, -0.066, 0.08], 0.017), cheek = near(ax, y, z, [0.04, -0.034, 0.07], 0.02);
        smile.set([Math.sign(x) * 0.0055 * corner, 0.0062 * corner + 0.003 * cheek, -0.0028 * corner + 0.002 * cheek], i * 3);
      }
      shape.setAttribute('color', new THREE.BufferAttribute(paint, 3));
      shape.morphAttributes.position = [new THREE.BufferAttribute(open, 3), new THREE.BufferAttribute(smile, 3)];
      shape.morphTargetsRelative = true;
      return shape;
    });
    this.skull = place(skull, flesh(hide.color, this.own, me.woman ? [0.86, 0.42, 0.44] : [0.84, 0.58, 0.56]));
    // Gözler: küre, kapaklar ve kaşlar.
    const ball = new THREE.SphereGeometry(0.016, 40, 28), lid = new THREE.SphereGeometry(0.0171, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.5), dark = new THREE.MeshStandardMaterial({ color: '#140d0a', roughness: 0.8 }), sight = eyeball(me.eyes), strand = this.furry(me.hair, 0.35);
    lid.setAttribute('color', new THREE.BufferAttribute(new Float32Array(lid.getAttribute('position').count * 3).fill(0.9), 3));
    dark.userData = { solid: 1 };
    this.eyes = [-1, 1].map((k) => {
      const nest = new THREE.Group();
      nest.position.set(0.0325 * k, 0, 0.0612);
      nest.rotation.y = 0.1 * k;
      top.add(nest);
      const eye = place(ball, sight, [0, 0, 0], nest), upper = new THREE.Group(), lower = new THREE.Group();
      nest.add(upper, lower);
      place(lid, hide, [0, 0, 0], upper);
      place(new THREE.TorusGeometry(0.0173, me.woman ? 0.0008 : 0.0005, 6, 24, Math.PI * 0.72).rotateX(Math.PI / 2).rotateY(-Math.PI * 0.14), dark, [0, 0, 0], upper);
      place(lid, hide, [0, 0, 0], lower);
      const brow = place(made(`brow/${me.woman}/${k}`, () => mesh(field([tube([0.014 * k, 0.0005, 0.0025], [0.033 * k, 0.0052, -0.0035], me.woman ? 0.0024 : 0.0038, me.woman ? 0.002 : 0.0033, { k: 0.004 }), tube([0.033 * k, 0.0052, -0.0035], [0.048 * k, 0.0008, -0.0135], me.woman ? 0.002 : 0.0033, 0.0017, { k: 0.004 })]), [[-0.056, -0.008, -0.022], [0.056, 0.014, 0.012]], 0.0012 / fine)), strand, [0, 0.0235, 0.0865]);
      return { eye, upper, lower, brow, k };
    });
    const tooth = new THREE.MeshStandardMaterial({ color: '#d8d0c2', roughness: 0.3 });
    tooth.userData = { solid: 1, takes: true };
    place(new THREE.TorusGeometry(0.0165, 0.0032, 6, 20, Math.PI * 0.9).rotateX(Math.PI / 2).rotateY(Math.PI * 0.95).scale(1, 1.3, 1), tooth, [0, -0.0605, 0.057]);
    this.coiffure(place);
  }

  furry(tint, size) { const one = dress('fur', { tint, size, rough: -0.34 }); return one; }

  coiffure(place) {
    const { look3: me } = this, { fine } = grade, style = HAIR[me.style], fur = this.furry(me.hair, 0.55), crown = (grow) => [blob([0, 0.028, -0.016], [0.0745 + grow, 0.09 + grow, 0.094 + grow], { k: 0.01 }), blob([0, 0.045, 0.034], [0.055 + grow, 0.04 + grow, 0.05 + grow], { k: 0.03 })];
    const hooded = me.hat === 'scarf';
    if (style && !hooded) {
      const parts = [...crown(style.grow), ...(style.more ?? []).flatMap((part) => (part.a[0] ? [part, { ...part, a: [-part.a[0], ...part.a.slice(1)], b: [-part.b[0], ...part.b.slice(1)] }] : [part]))], [low, high] = around(parts, 0.02);
      const under = me.hat && me.hat !== 'crown' ? 0.06 : 9;
      // Saç şapkanın altında kalır, içinden çıkmaz.
      place(made(`hair/${me.style}/${me.woman}/${under}`, () => mesh(field(parts, (d, x, y, z) => {
        const ax = Math.abs(x), line = me.woman ? 0.058 - ax * ax * 5 : 0.063 - ax * ax * 2.2 - 0.05 * unit((ax - 0.056) / 0.012) + 0.001 * Math.sin(x * 260 + Math.sin(x * 90) * 3), curl = style.curl ? style.curl * Math.sin(x * 190 + Math.sin(y * 120) * 2) * Math.sin(y * 170 + Math.sin(z * 130) * 2) * Math.sin(z * 180) : 0.001 * Math.sin(Math.atan2(x, z + 0.1) * 70 + y * 40 + Math.sin(y * 50) * 2) + 0.0018 * Math.sin(Math.atan2(x, z + 0.05) * 17 + y * 25);
        // Alın ve yüz açıkta kalır; kulağın önünde favori, ensede kısa bitiş.
        const cut = z > 0.01 ? line - y - Math.max(0, 0.035 - z) * 1.6 : -1, ear = me.style === 'long' || me.style === 'curly' ? -1 : Math.min(0.045 - Math.hypot((y + 0.012) * 1.1, z + 0.006) * 1, 0.02) * Number(y < 0.03);
        return Math.max(y - under, d + curl + (z > 0 ? 0.0075 * unit(1 - (y - line) / 0.035) * unit(z / 0.03) : 0), cut, ear > 0 ? ear * 0.6 : -1, style.back - y - (style.more ? 0.5 * unit((0.0 - z) / 0.03) : 0));
      }), [low.map((v) => v - 0.01), high.map((v) => v + 0.01)], 0.0036 / fine)), fur);
    }
    if (me.beard) place(made(`beard/${me.beard}`, () => mesh(field([...face(me).slice(1, 6).filter(({ cut }) => !cut).map((part) => ({ ...part, size: part.size.map((v) => v + 0.0075) })), ...(me.beard === 'long' ? [tube([0, -0.1, 0.05], [0, -0.19, 0.055], 0.035, 0.016, { k: 0.04 })] : [])], (d, x, y, z) => {
      const ax = Math.abs(x), mouth = Math.hypot(x * 0.78, (y + 0.067) * 1.5, 0) - 0.0165, edge = y + 0.028 + Math.max(0, 0.047 - ax) * 0.95;
      return Math.max(d + 0.0016 * Math.sin(x * 420 + Math.sin(y * 300)) * Math.sin(y * 260 + z * 300), edge, -mouth, -z - 0.01);
    }), [[-0.09, -0.23, -0.04], [0.09, 0.0, 0.12]], 0.0034 / fine)), fur);
    if (me.glasses) {
      const wire = dress('iron', { tint: '#1c1a19', size: 0.3 }), ring = new THREE.TorusGeometry(0.0205, 0.0014, 8, 32);
      for (const k of [-1, 1]) { place(ring, wire, [0.0315 * k, -0.002, 0.0985]).rotation.y = 0.12 * k; const arm = place(new THREE.CylinderGeometry(0.0012, 0.0012, 0.1, 6).rotateX(Math.PI / 2), wire, [0.066 * k, 0.003, 0.045]); arm.rotation.y = -0.28 * k; }
      place(new THREE.TorusGeometry(0.0115, 0.0012, 6, 12, Math.PI), wire, [0, 0, 0.101]);
    }
    if (!me.hat) return;
    const felt = (matter = 'cloth', size = 0.35, tint = me.hatTint) => dress(matter, { tint, size }), turned = (points) => new THREE.LatheGeometry((points[0][0] ? points : points.reverse()).map(([x, y]) => new THREE.Vector2(x, y)), 64), seat = [0, 0.052, -0.012];
    const hats = {
      hat: () => { place(turned([[0, 0.088], [0.05, 0.09], [0.078, 0.078], [0.091, 0.0], [0.102, -0.004], [0.15, -0.012], [0.153, -0.009], [0.102, 0.002]]).scale(1, 1, 1.12), felt(), seat); place(turned([[0.0925, 0.0], [0.0935, 0.012], [0.09, 0.024]]).scale(1, 1, 1.12), felt('cloth', 1, '#1d1714'), seat); },
      beret: () => { place(turned([[0, 0.073], [0.055, 0.068], [0.1, 0.042], [0.116, 0.02], [0.11, 0.006], [0.094, -0.006], [0.091, -0.014]]).scale(1, 1, 1.12), felt(), [0.006, 0.056, -0.014]).rotation.set(-0.06, 0, -0.14); },
      straw: () => place(turned([[0, 0.085], [0.05, 0.08], [0.085, 0.02], [0.1, 0.0], [0.21, -0.03], [0.21, -0.026], [0.1, 0.008]]), felt('thatch', 0.25, null), seat),
      cap: () => { place(new THREE.SphereGeometry(0.094, 40, 16, 0, 6.2831853, 0, 1.52).scale(1, 0.95, 1.14), felt(), [0, 0.035, -0.014]); place(new THREE.CylinderGeometry(0.085, 0.09, 0.005, 40, 1, false, -1.05, 2.1).scale(1, 1, 1.05), felt(), [0, 0.04, 0.062]); },
      turban: () => { for (let i = 0; i < 6; i++) { const one = place(new THREE.TorusGeometry(0.086 - Math.abs(i - 1) * 0.008, 0.024, 12, 48).rotateX(Math.PI / 2).scale(1, 1, 1.18), felt(), [0, 0.056 + i * 0.015, -0.012]); one.rotation.set(0.12 * Math.cos(i * 2.1), 0, 0.16 * Math.sin(i * 2.1)); } place(new THREE.SphereGeometry(0.06, 24, 16), felt(), [0, 0.115, -0.014]); },
      helmet: () => place(turned([[0, 0.105], [0.04, 0.098], [0.078, 0.07], [0.1, 0.01], [0.103, -0.03], [0.108, -0.032], [0.106, 0.01]]).scale(1, 1, 1.14), felt('steel', 1, null), [0, 0.03, -0.014]),
      crown: () => { place(turned([[0.088, 0], [0.092, 0], [0.095, 0.03], [0.091, 0.03], [0.088, 0]]).scale(1, 1, 1.14), felt('gold', 1, null), [0, 0.065, -0.014]); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.2831853; place(new THREE.ConeGeometry(0.014, 0.035, 4), felt('gold', 1, null), [Math.sin(a) * 0.093, 0.11, Math.cos(a) * 0.106 - 0.014]); } },
      scarf: () => place(made('scarf', () => mesh(field([...crown(0.013), blob([0, -0.05, -0.01], [0.083, 0.1, 0.085], { k: 0.04 }), tube([0, -0.14, 0.0], [0, -0.19, 0.0], 0.085, 0.12, { k: 0.05 })], (d, x, y, z) => Math.max(d + wave(x, y, z, 2) * 0.002, -(Math.hypot(x * 1.18, (y + 0.018) * 0.82, 0) - 0.071) - (z < 0.03 ? 1 : 0), -0.215 - y)), [[-0.14, -0.23, -0.14], [0.14, 0.15, 0.14]], 0.0045 / fine)), felt()),
    };
    hats[me.hat]();
  }

  // ---- Oyunculuk ----

  /** Duruş değiştirir; beden yeni duruşa akar. */
  *pose(name, seconds = 0.9) {
    if (!POSES[name]) throw new Error(`actor.pose("${name}"): use ${Object.keys(POSES).join(', ')}`);
    const { sit, kneel, lie } = this.want;
    this.want = { ...REST, ...POSES[name], sit, kneel, lie };
    yield* tween({ p: 0 }, { p: 1 }, seconds);
  }

  *change(goal, seconds) { Object.assign(this.want, goal); yield* tween({ p: 0 }, { p: 1 }, seconds); }

  /** Oturur; `high` oturduğu yerin yüksekliği. */
  sit(high = 0.46, seconds = 1.2) { this.seat = high; return this.change({ sit: 1, kneel: 0, lie: 0 }, seconds); }

  stand(seconds = 1.2) { return this.change({ sit: 0, kneel: 0, lie: 0 }, seconds); }

  kneel(seconds = 1.2) { return this.change({ kneel: 1, sit: 0, lie: 0 }, seconds); }

  lie(seconds = 1.8) { return this.change({ lie: 1, sit: 0, kneel: 0 }, seconds); }

  /** Yüzünü bir yere döner: derece, cisim ya da [x, y, z]. */
  *turn(to, seconds = 0.8) {
    let goal = to;
    if (typeof to !== 'number') { const at = placeOf('actor.turn', to); goal = Math.atan2(at.x - this.x, at.z - this.z) / RAD; }
    goal = this.spin + ((((goal - this.spin + 180) % 360) + 360) % 360) - 180;
    this.pace = Math.max(this.pace, 0.25);
    yield* tween(this, { spin: goal }, seconds);
    this.pace = 0;
  }

  /** Oraya yürür. `speed` metre/saniye: 1.3 yürüyüş, 3 ve üstü koşu. `turn` varınca bakacağı yön. */
  *walk(x, z = this.z, { speed = 1.3, turn = null } = {}) {
    if (![x, z, speed].every(Number.isFinite) || !(speed > 0)) throw new Error('actor.walk(x, z, { speed }): x and z are places on the ground in metres');
    const from = { x: this.x, z: this.z }, far = Math.hypot(x - from.x, z - from.z);
    if (far > 0.05) {
      const way = Math.atan2(x - from.x, z - from.z) / RAD, goal = this.spin + ((((way - this.spin + 180) % 360) + 360) % 360) - 180, count = Math.max(1, Math.round((far / speed) * 60)), first = this.spin;
      for (let n = 1; n <= count; n++) {
        const t = n / count, p = t < 0.5 ? t : t, gait = Math.min(1, t * count / 18, (1 - t) * count / 18 + 0.15);
        this.spin = lerp(first, goal, ease(Math.min(1, (n / 60) * 2.2)));
        const before = [this.x, this.z];
        this.x = lerp(from.x, x, p);
        this.z = lerp(from.z, z, p);
        this.pace = speed * gait;
        this.step3 += Math.hypot(this.x - before[0], this.z - before[1]);
        yield;
      }
    }
    this.pace = 0;
    if (turn !== null) yield* this.turn(turn, 0.6);
  }

  /** Bu kadar saniye konuşur; `talks = true` ise anlatıcının sesiyle birlikte oynar. */
  *speak(seconds = 2) { this.says = true; yield* tween({ p: 0 }, { p: 1 }, seconds, curves.linear); this.says = false; }

  /** Bir yere bakar; `null` serbest bırakır. */
  watch(target = null) { if (target) placeOf('actor.watch', target); this.gaze = target; return this; }

  /** Cismi eline alır: cisim artık elle birlikte gider. `null` bırakır. */
  hold(body, side = 'right', { x = 0, y = -0.1, z = 0.02 } = {}) {
    if (!(body instanceof Body)) throw new Error('actor.hold(piece, side): give a 3D piece that was added to the same World');
    this.held = this.held.filter((one) => one.body !== body);
    this.held.push({ body, side: side === 'left' ? 'L' : 'R', at: new THREE.Vector3(x, y, z) });
    return this;
  }

  drop(body = null) { this.held = this.held.filter((one) => body && one.body !== body); return this; }

  /** Eliyle bir yere uzanır ya da dokunur; `null` eli bırakır. */
  *reach(target, side = 'right', seconds = 0.9) {
    if (target) placeOf('actor.reach', target);
    this.near3 = target ? { target, side: side === 'left' ? 'L' : 'R', part: this.near3?.part ?? 0 } : this.near3;
    if (!this.near3) return;
    yield* tween(this.near3, { part: target ? 1 : 0 }, seconds);
    if (!target) this.near3 = null;
  }

  /** Elin uzaydaki yeri. */
  hand3(side = 'right') { this.object.updateWorldMatrix(true, true); const { x, y, z } = this.bone[side === 'left' ? 'fingerL' : 'fingerR'].getWorldPosition(new THREE.Vector3()); return { x, y, z }; }

  /** Yüzü: yakın çekimde kameranın bakacağı ve odaklanacağı canlı nokta. */
  get face() { const me = this; return { get x() { return me.eyeline().x; }, get y() { return me.eyeline().y - 0.02; }, get z() { return me.eyeline().z; } }; }

  // ---- Her kare ----

  step(dt, stage) {
    const pull = 1 - Math.exp(-dt * 5.5), { body, want } = this, mood = MOODS[this.mood] ?? MOODS.calm;
    for (const [key, goal] of Object.entries(want)) body[key] = Array.isArray(goal) ? body[key].map((value, i) => value + (goal[i] - value) * pull) : body[key] + (goal - body[key]) * pull;
    this.mind = this.mind.map((value, i) => value + (mood[i] - value) * pull);
    this.gait = (this.gait ?? 0) + (this.pace - (this.gait ?? 0)) * (1 - Math.exp(-dt * 9));
    if (this.pace && this.pace < 0.3) this.step3 += dt * 0.5;
    const { time } = stage, voice = this.says ? 0.25 + 0.7 * Math.abs(Math.sin(time * 9.1) * Math.sin(time * 5.3 + this.x)) : this.talks ? stage.talk : 0;
    this.mouth += (voice - this.mouth) * (1 - Math.exp(-dt * 24));
    this.chat = (this.chat ?? 0) + ((voice > 0.05 ? 1 : 0) - (this.chat ?? 0)) * (1 - Math.exp(-dt * 3));
    this.look(dt);
  }

  /** Başın ve gözlerin dönüşü bakılan yere yumuşakça gelir. */
  look(dt) {
    let yaw = 0, rise = 0;
    if (this.gaze) {
      const at = placeOf('actor.watch', this.gaze instanceof Actor ? this.gaze.eyeline() : this.gaze), eye = this.eyeline(), a = Math.atan2(at.x - eye.x, at.z - eye.z) / RAD - this.spin;
      yaw = Math.max(-75, Math.min(75, ((((a + 180) % 360) + 360) % 360) - 180));
      rise = Math.max(-40, Math.min(40, Math.atan2(at.y - eye.y, Math.hypot(at.x - eye.x, at.z - eye.z)) / RAD));
    }
    const t = now.stage?.time ?? 0, pull = 1 - Math.exp(-dt * 4);
    yaw += Math.sin(t * 0.37 + this.x * 3) * 3;
    this.aim3 ??= [0, 0];
    this.aim3 = [this.aim3[0] + (yaw - this.aim3[0]) * pull, this.aim3[1] + (rise - this.aim3[1]) * pull];
  }

  /** Gözlerinin yeri; karşısındaki oyuncu buna bakar. */
  eyeline() { const lower = this.body.sit * (0.92 - this.seat) * 0.95 + this.body.kneel * 0.42; return { x: this.x, y: this.y + (1.64 - lower) * (this.tall / 1.75), z: this.z }; }

  settle() {
    super.settle();
    const { bone, body: b, object } = this;
    if (!bone) return;
    object.scale.multiplyScalar(this.tall / 1.75);
    const time = (now.stage?.time ?? 0) + this.x * 1.7, gait = this.gait ?? 0, run = unit((gait - 2.1) / 1.4), stride = lerp(1.35, 2.3, run) * (this.tall / 1.75), phase = (this.step3 / stride) * 6.2831853, go = unit(gait / 1.1), breath = Math.sin(time * 1.5), idle = 1 - go;
    const { sit, kneel, lie } = b, upright = 1 - Math.max(sit, kneel, lie), talk = (this.chat ?? 0) * b.lively, sway = Math.sin(time * 0.6) * idle * upright;
    const seat = (this.seat / (this.tall / 1.75) + 0.085) - 0.94, drop = sit * seat + kneel * -0.45 + lie * (-0.94 + 0.13);
    bone.hips.position.set(sway * 0.008, 0.94 + drop + (Math.abs(Math.cos(phase)) - 0.6) * (0.035 + 0.045 * run) * go - 0.012 * run, 0);
    bone.hips.rotation.set(-lie * 90 * RAD + run * 0.1 * go, Math.sin(phase) * 0.1 * go, Math.cos(phase) * 0.025 * go + sway * 0.012);
    bone.spine.rotation.set(b.spine[0] * 0.55 * RAD + breath * 0.006 + 0.05 * go + 0.09 * run * go - sit * 0.05, b.spine[1] * 0.5 * RAD - Math.sin(phase) * 0.08 * go, b.spine[2] * 0.5 * RAD - sway * 0.014);
    bone.chest.rotation.set(b.spine[0] * 0.45 * RAD + breath * 0.012, b.spine[1] * 0.5 * RAD - Math.sin(phase) * 0.09 * go + talk * Math.sin(time * 1.3) * 0.05, b.spine[2] * 0.5 * RAD);
    const [yaw, rise] = this.aim3 ?? [0, 0], nod = (this.chat ?? 0) * (Math.sin(time * 2.6) * 2.2 + Math.sin(time * 4.1) * 1.2);
    bone.neck.rotation.set((b.head[0] * 0.4 - rise * 0.35 + nod * 0.4) * RAD - 0.03 * go, (b.head[1] * 0.4 + yaw * 0.38) * RAD, b.head[2] * 0.4 * RAD);
    bone.head.rotation.set((b.head[0] * 0.6 - rise * 0.5 + nod * 0.6) * RAD, (b.head[1] * 0.6 + yaw * 0.45) * RAD, b.head[2] * 0.6 * RAD + Math.sin(time * 0.43) * 0.012);
    for (const [s, k] of Object.entries(SIDES)) {
      const swing = Math.sin(phase + (k > 0 ? Math.PI : 0)), lifted = Math.max(0, Math.cos(phase + (k > 0 ? Math.PI : 0))), legs = go * upright;
      const thigh = -(sit * 86 + kneel * 2) * RAD - swing * lerp(0.42, 0.78, run) * legs - 0.12 * run * legs - lie * 0.02, knee = (sit * 84 + kneel * 92) * RAD + (lifted * lerp(0.95, 1.7, run) + 0.1 + 0.16 * run) * legs + 0.03;
      bone[`thigh${s}`].rotation.set(thigh, k * (sit * 0.07 + 0.05), k * (0.015 + sit * 0.06) - sway * 0.012);
      bone[`shin${s}`].rotation.set(knee, 0, 0);
      bone[`foot${s}`].rotation.set(-(thigh + knee) * (1 - lifted * legs * 0.6) * (1 - kneel) * (1 - lie) + kneel * 0.9 + lifted * 0.3 * legs + lie * 0.5, k * 0.14, 0);
      const arms = swing * lerp(0.42, 0.85, run) * go, lively = talk * Math.sin(time * 2.1 + k * 1.1) * 0.22, flap = b.swingR && s === 'R' ? Math.sin(time * 8) * 0.38 * b.swingR : 0, still = (1 - unit(Math.hypot(b[`arm${s}`][0] - 0.13, b[`arm${s}`][1] + 1, b[`arm${s}`][2] - 0.02) * 2));
      const upper = V(b[`arm${s}`][0] * k, b[`arm${s}`][1], b[`arm${s}`][2] + arms * still + lively * 0.4 + sit * 0.28 * still), fore = V((b[`fore${s}`][0] + flap) * k, b[`fore${s}`][1] + run * go * 1.5 * still + lively, b[`fore${s}`][2] + (arms * 0.9 + 0.35 * go * (0.4 + run * 2)) * still + sit * 0.95 * still);
      this.arm(s, k, upper.normalize(), fore.normalize());
      const curl = lerp(b[`curl${s}`], 0.75, this.held.some((one) => one.side === s) ? 1 : run * go * 0.6) + lively * 0.3;
      bone[`finger${s}`].rotation.set(0, 0, -k * curl * 1.35);
      bone[`tip${s}`].rotation.set(0, 0, -k * curl * 1.5);
    }
    if (this.near3?.part > 0) this.stretch(this.near3);
  }

  /** Kolu verilen yönlere çevirir; yönler gövdeye göredir. */
  arm(s, k, upper, fore) {
    const rest = V(Math.sin(ARM) * k, -Math.cos(ARM), 0), up = this.bone[`arm${s}`], low = this.bone[`fore${s}`], hinge = V().crossVectors(upper, fore);
    up.quaternion.setFromUnitVectors(rest, upper);
    if (hinge.lengthSq() > 1e-4) {
      // Dirsek bükülürken üst kol kendi ekseninde döner: avuç içe bakar.
      const flat = V(0, 0, 1).applyQuaternion(up.quaternion), goal = hinge.normalize().cross(upper).normalize(), twist = Math.atan2(V().crossVectors(flat, goal).dot(upper), flat.dot(goal)), much = unit(Math.acos(Math.max(-1, Math.min(1, upper.dot(fore)))) / 0.5);
      up.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(upper, twist * much));
    }
    low.quaternion.setFromUnitVectors(rest, fore.clone().applyQuaternion(up.quaternion.clone().invert()));
  }

  /** İki kemikli uzanma: el hedefe gelir, dirsek dışa ve aşağı kırılır. */
  stretch({ target, side, part }) {
    const k = SIDES[side], { chest } = this.bone;
    this.object.updateWorldMatrix(true, true);
    const goal = chest.worldToLocal(placeOf('actor.reach', target)), from = V(SHOULDER[0] * k - PLACE.chest[0], SHOULDER[1] - PLACE.chest[1], SHOULDER[2] - PLACE.chest[2]), way = goal.sub(from), long = Math.min(way.length(), 0.285 + 0.345 - 0.005), a = 0.285, c = 0.345, d = Math.max(long, 0.12);
    way.normalize();
    const pole = V(k * 0.6, -1, -0.25), side3 = pole.addScaledVector(way, -pole.dot(way)).normalize(), cos = Math.max(-1, Math.min(1, (a * a + d * d - c * c) / (2 * a * d))), upper = way.clone().multiplyScalar(cos).addScaledVector(side3, Math.sqrt(1 - cos * cos)), fore = way.multiplyScalar(d).addScaledVector(upper, -a).normalize(), before = [this.bone[`arm${side}`].quaternion.clone(), this.bone[`fore${side}`].quaternion.clone()];
    this.arm(side, k, upper.normalize(), fore);
    this.bone[`arm${side}`].quaternion.slerp(before[0], 1 - part);
    this.bone[`fore${side}`].quaternion.slerp(before[1], 1 - part);
    this.bone[`finger${side}`].rotation.z *= 1 - part * 0.6;
  }

  centre() { super.centre(); return this.bone ? this.bone.chest.getWorldPosition(new THREE.Vector3()) : V(0, 0, 0); }

  refresh() {
    super.refresh();
    const { space, mind, mouth } = this, time = now.stage?.time ?? 0, [smile, lift, frown, wide] = mind;
    if (!this.skull) return;
    if (space?.pen?.kept.has('heaven')) { const heaven = space.pen.kept.get('heaven'); this.own.sunny.value.copy(heaven.way).transformDirection(space.eye.matrixWorldInverse); this.own.sunTint.value.copy(heaven.sunlight); }
    this.skull.morphTargetInfluences = [Math.max(0, mouth * 1.15 + (this.mood === 'surprised' ? 0.45 : 0)), smile * (1 - mouth * 0.4)];
    const beat = time / 3.7 + this.x * 0.37 + this.z * 0.21, t = (beat - Math.floor(beat)) * 3.7 - 0.8 - ((Math.floor(beat) * 0.618) % 1) * 2, blink = t > 0 && t < 0.2 ? Math.sin((t / 0.2) * Math.PI) : 0, [yaw, rise] = this.aim3 ?? [0, 0];
    for (const { eye, upper, lower, brow, k } of this.eyes) {
      const dart = Math.sin(Math.floor(time * 0.9 + this.x) * 12.9898) * 0.05;
      eye.rotation.set(-rise * 0.006 - 0.02, yaw * 0.007 + dart - k * 0.1, 0);
      const open = Math.max(0, wide * (1 - blink));
      upper.rotation.x = lerp(0.3, -0.44, Math.min(1.25, open)) - rise * 0.004;
      lower.rotation.x = Math.PI + lerp(0.27, 0.42, Math.min(1.2, open)) - unit(smile) * 0.12;
      brow.position.y = 0.0225 + lift * 0.0042;
      brow.rotation.z = k * frown * 0.22;
    }
    for (const { body, side, at } of this.held) {
      const hand = this.bone[`hand${side}`];
      hand.updateWorldMatrix(true, false);
      const grip = V(at.x + Math.sin(ARM) * SIDES[side] * -at.y, at.y * Math.cos(ARM), at.z), spot = hand.localToWorld(grip);
      Object.assign(body, { x: spot.x, y: spot.y, z: spot.z });
    }
  }
}
