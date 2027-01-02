// Üç boyutlu sahne: cisimler Three.js ile çizilir, resim filmin ya da oyunun sahnesine tek parça olarak konur.
// Three.js yalnızca onu kullanan programların betiğine girer (`bundle.js`) ve `THREE` adıyla durur.
import { STRIP, W, ease, spring, unit } from '../video/look.js';
import { curves, stagger, tween } from './flow.js';
import { TINT, glow, tagged } from './draw.js';
import { grade } from './grade.js';
import { Lens } from './lens.js';
import { dress, ready } from './matter.js';
import { Node, now } from './node.js';
import { keep, store } from './store.js';

const RAD = Math.PI / 180, FOV = 35;
/** Görüş açısı ve resmin yarı boyu: 1 birim uzaklıktaki 1 birimlik cismin ekrandaki boyu. */
const FOCAL = STRIP / 2 / Math.tan((FOV / 2) * RAD);

/** Kendi gölgelendiricisi olan cisimlerin ortak bilgisi; her çizimden önce yenilenir. */
export const sky = { sun: { value: null }, eye: { value: null }, time: { value: 0 }, lens: { value: 0 } };

/** Bütün üç boyutlu sahneler tek bir çizicide, sırayla çizilir. */
export function painter(density) {
  const { brush } = store;
  if (brush?.density === density && brush.level === grade.level && !brush.gl.getContext().isContextLost()) return brush;
  // Çizici yenilenince ona bağlı ne varsa baştan kurulur.
  for (const thing of brush?.kept.values() ?? []) thing?.dispose?.();
  brush?.gl.dispose();
  store.brush = null;
  const canvas = new OffscreenCanvas(Math.round(W * density), Math.round(STRIP * density));
  let gl;
  try { gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }); } catch { throw new Error('Space: three-dimensional pictures do not work on this computer; draw this without Space'); }
  gl.setSize(canvas.width, canvas.height, false);
  gl.setClearColor(0x000000, 0);
  // Ekran kartı yoksa resmi işlemci çizer: gölgeler kapanır, yüzey resimleri küçülür.
  const raw = gl.getContext(), named = raw.getExtension('WEBGL_debug_renderer_info'), slow = /swiftshader|basic render|llvmpipe|software/i.test(named ? raw.getParameter(named.UNMASKED_RENDERER_WEBGL) : '');
  gl.shadowMap.enabled = !slow;
  gl.shadowMap.type = THREE.PCFShadowMap;
  gl.shadowMap.autoUpdate = false;
  gl.toneMapping = THREE.NeutralToneMapping;
  gl.toneMappingExposure = 0.9;
  return (store.brush = { gl, canvas, density, slow, level: grade.level, studio: studio(gl), lights: new Lights(density, !slow), kept: new Map() });
}

/** Cisimleri yumuşakça aydınlatan çevre: karanlık bir odada üstte geniş, yanlarda dar ışık panoları. */
function studio(gl) {
  const room = new THREE.Scene(), panel = (color, power, [x, y, z], [w, h]) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying float y; void main() { y = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying float y; void main() { gl_FragColor = vec4(mix(vec3(.012, .03, .05), vec3(.10, .19, .28), smoothstep(-.35, .9, y)), 1.); }' })));
  panel('#eaf6ff', 9, [-5, 9, 5], [8, 5]);
  panel('#cfe6f2', 3, [-11, 2, -5], [3, 9]);
  panel('#ffd9a8', 4, [11, 3, 1], [2, 8]);
  panel('#ffffff', 2.4, [2, 3, 12], [7, 1.6]);
  panel('#b8d4e6', 0.75, [-3, 0, 15], [26, 14]);
  const maker = new THREE.PMREMGenerator(gl), made = maker.fromScene(room, 0.03).texture;
  maker.dispose();
  return made;
}

/** Bütün sahnelerin ortak ışıkları: çizilen sahneye taşınır, böylece tek bir gölge resmi yeter. */
class Lights {
  constructor(density, shadows) {
    this.group = new THREE.Group();
    this.key = new THREE.DirectionalLight(0xfff3e2, 1.6);
    this.rim = new THREE.DirectionalLight(0x46d8ff, 0.35);
    this.sun = new THREE.PointLight(0xfff0d8, 2.6, 0, 0);
    const { shadow } = this.key, side = Math.min(grade.shadow, density > 1 ? 4096 : 2048);
    this.key.castShadow = shadows;
    shadow.mapSize.set(side, side);
    Object.assign(shadow, { radius: side / 400, normalBias: 0.03, bias: -0.0004 });
    this.group.add(this.key, this.key.target, this.rim, this.rim.target, this.sun);
  }

  /** `from`: ışığın yeri, `aim`: bakılan yer, `wide`: gölgelerin düştüğü alanın yarı boyu, `sunny`: ışığı sahnedeki bir cisim verir. */
  place(from, aim, eye, wide, sunny) {
    const { key, rim, sun } = this;
    key.visible = !sunny;
    sun.visible = sunny;
    sun.position.copy(from);
    key.target.position.copy(aim);
    key.position.copy(from).sub(aim).setLength(wide * 3).add(aim);
    Object.assign(key.shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide, near: 0.1, far: wide * 6 });
    key.shadow.camera.updateProjectionMatrix();
    rim.target.position.copy(aim);
    rim.position.copy(aim).multiplyScalar(2).sub(eye.position);
    rim.position.y += 5;
    this.daylight(false);
  }

  daylight(on) {
    const { key, rim } = this;
    if (!on) { key.color.set(0xfff3e2); key.intensity = 1.6; }
    rim.visible = !on;
  }

  /** Dünyanın güneşi ya da ayı: `way` ışığın geldiği yön, `wide` gölgelerin düştüğü alanın yarı boyu. */
  sunny(way, color, aim, wide) {
    const { key, sun } = this, { shadow } = key, grain = (wide * 2) / shadow.mapSize.x;
    sun.visible = false;
    key.visible = true;
    this.daylight(true);
    key.color.copy(color);
    key.intensity = 1;
    // Gölge resmi kendi noktalarına oturtulur; kamera yürürken kenarlar titremez.
    const side = new THREE.Vector3().crossVectors(Math.abs(way.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), way).normalize(), up = new THREE.Vector3().crossVectors(way, side);
    const at = side.clone().multiplyScalar(Math.round(aim.dot(side) / grain) * grain).addScaledVector(up, Math.round(aim.dot(up) / grain) * grain).addScaledVector(way, aim.dot(way));
    key.target.position.copy(at);
    key.position.copy(at).addScaledVector(way, 150);
    Object.assign(shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide, near: 1, far: 400 });
    Object.assign(shadow, { normalBias: grain * 1.4, bias: -0.00015, radius: Math.max(1, 0.03 / grain) });
    shadow.camera.updateProjectionMatrix();
  }
}

const finite = (name, at) => {
  if (![at?.x, at?.y, at?.z].every(Number.isFinite)) throw new Error(`${name} must be a 3D piece or { x, y, z } with three numbers`);
  return new THREE.Vector3(at.x, at.y, at.z);
};
/** Dizi, nesne ya da cisim olarak verilen yer; cisimler kımıldadıkça izlenir. */
export const placeOf = (name, at) => (at instanceof Body ? at.centre() : finite(name, Array.isArray(at) ? { x: at[0], y: at[1], z: at[2] ?? 0 } : at));

/** Kitin yüzeyi: mat, yumuşak ışıklı; `glass` ince kenarlı cam, `metal` maden. */
export function skin(tint = TINT.cyan, { glass = 0, metal = 0, flat = false } = {}) {
  const Cloth = glass > 0 ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const material = new Cloth({ flatShading: flat, roughness: glass ? 0.3 : metal ? 0.5 : 0.62, metalness: metal * 0.86, ...(glass > 0 && { clearcoat: 0.3, clearcoatRoughness: 0.3 }), transparent: glass > 0, side: glass > 0 ? THREE.DoubleSide : THREE.FrontSide, depthWrite: glass <= 0 });
  if (glass > 0) {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `float edge = pow(1. - abs(dot(normalize(normal), normalize(vViewPosition))), 2.6);
        vec3 shine = reflectedLight.directSpecular + reflectedLight.indirectSpecular + clearcoatSpecularDirect + clearcoatSpecularIndirect;
        shine *= .3; float veil = opacity * (.5 + edge * 2.6), gleam = clamp(max(shine.r, max(shine.g, shine.b)) * .8, 0., 1.);
        outgoingLight = (diffuseColor.rgb * (.24 + edge * .3) * veil + shine * opacity / ${(1 - 0.84 * glass).toFixed(3)} * .8) / max(veil + gleam * .8, .001);
        diffuseColor.a = min(1., veil + gleam * .8);
        #include <opaque_fragment>`);
    };
  }
  material.customProgramCacheKey = () => `kit${glass.toFixed(2)}/${metal}`;
  material.envMapIntensity = metal ? 4.4 : 0.8;
  material.userData = { solid: 1 - 0.84 * glass, casts: glass <= 0.3, takes: glass <= 0 };
  material.color.set(tint);
  return material;
}

/** Köşeleri yuvarlatılmış kutu. */
function softBox(w, h, d, round) {
  const shape = new THREE.BoxGeometry(1, 1, 1, 9, 9, 9).toNonIndexed(), at = shape.getAttribute('position'), face = shape.getAttribute('normal'), v = new THREE.Vector3(), n = new THREE.Vector3();
  const core = new THREE.Vector3(w, h, d).multiplyScalar(0.5).subScalar(round);
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    n.copy(v).normalize();
    at.setXYZ(i, core.x * Math.sign(v.x) + n.x * round, core.y * Math.sign(v.y) + n.y * round, core.z * Math.sign(v.z) + n.z * round);
    face.setXYZ(i, n.x, n.y, n.z);
  }
  return shape;
}

/** Kenarı kırılmış dönel cisim: kesiti verilen noktalardan geçer, köşeleri `round` kadar yuvarlanır. */
function softTurn(points, round) {
  const line = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]].map(([x, y]) => new THREE.Vector2(x, y));
    const back = a.clone().sub(b), on = c.clone().sub(b), cut = Math.min(round, back.length() * 0.45, on.length() * 0.45), p = b.clone().add(back.setLength(cut)), q = b.clone().add(on.setLength(cut));
    line.push([p.x + back.x * 0.05, p.y + back.y * 0.05]);
    for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; line.push([u * u * p.x + 2 * u * t * b.x + t * t * q.x, u * u * p.y + 2 * u * t * b.y + t * t * q.y]); }
    line.push([q.x + on.x * 0.05, q.y + on.y * 0.05]);
  }
  line.push(points.at(-1));
  return new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(Math.max(0, x), y)), 96);
}

const SOFT = {
  box: ({ size }) => softBox(...size, Math.min(0.09, Math.min(...size) * 0.16)),
  cylinder: ({ r, tall }) => softTurn([[0, -tall / 2], [r, -tall / 2], [r, tall / 2], [0, tall / 2]], Math.min(0.06, r * 0.14, tall * 0.2)),
  cone: ({ r, tall }) => softTurn([[0, -tall / 2], [r, -tall / 2], [0, tall / 2]], Math.min(0.05, r * 0.1)),
};

/** Uzayda yeri olan her şeyin temeli. Alanları sayıdır ve `tween` ile oynar; `spin` kendi ekseni, `tilt` yana, `lean` öne yatış (derece). */
export class Body extends Node {
  constructor(more = {}) {
    super({ x: 0, y: 0, round: true, spin: 0, tilt: 0, lean: 0, r: 0, label: '', side: 'below', ...more });
    if (typeof THREE === 'undefined') throw new Error('3D pieces need a Space: const space = new Space(); space.add(...)');
    this.object = new THREE.Group();
    this.object.rotation.order = 'ZXY';
    this.parts = [];
  }

  /** Ekrandaki eni ve boyu, sahne biriminde; oklar ve dokunma yerleri bunu kullanır. */
  get width() { return this.parent ? this.reach * 2 * this.near() : 0; }

  set width(value) { if (value) throw new Error(`${this.constructor.name}: a 3D piece has no width or height; use r, tall or size: [wide, high, deep]`); }

  get height() { return this.width; }

  set height(value) { this.width = value; }

  get grown() { return 1; }

  get space() {
    let top = this.parent;
    while (top && !(top instanceof Space)) top = top.parent;
    return top;
  }

  /** Ortasından en uzak noktasına uzaklığı. */
  get reach() { return (this.r || 1) * this.wide; }

  /** Kümelerle birlikte ölçeği. */
  get wide() { return this.scale * (this.parent instanceof Body ? this.parent.wide : 1); }

  get faint() { return unit(this.alpha) * ease(this.shown) * (this.parent instanceof Body ? this.parent.faint : 1); }

  /** Cismin parçası: malzemesi parçanın rengine ve görünürlüğüne uyar. */
  part(geometry, material = skin(this.tint, { metal: unit(Number(this.metal) || 0) }), follow = true) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = material.userData.takes === true;
    this.parts.push({ mesh, material, follow, solid: material.userData.solid ?? material.opacity });
    this.object.add(mesh);
    return mesh;
  }

  enter(tune = 'dot', power = 0.3) {
    if (!this.space) throw new Error(`${this.constructor.name}: put the piece into a Space before showing it: space.add(piece)`);
    super.enter(tune, power);
  }

  *shake(seconds = 0.5) {
    const { x } = this, wave = { p: 0 }, move = tween(wave, { p: 1 }, seconds, curves.linear);
    while (!move.next().done) {
      this.x = x + Math.sin(wave.p * 26) * 0.14 * (1 - wave.p);
      yield;
    }
    this.x = x;
  }

  /** Alanlarını üç boyutlu nesneye işler. */
  settle() {
    const { object } = this, size = this.scale * (0.72 + 0.28 * spring(this.shown || 1));
    object.position.set(this.x, this.y, this.z);
    object.rotation.set(this.lean * RAD, this.spin * RAD, this.tilt * RAD);
    object.scale.setScalar(Math.max(1e-4, size));
  }

  /** Uzaydaki yeri. */
  centre() {
    for (let at = this; at instanceof Body; at = at.parent) at.settle();
    this.object.updateWorldMatrix(true, false);
    return new THREE.Vector3().setFromMatrixPosition(this.object.matrixWorld);
  }

  /** O uzaklıkta bir birimin ekrandaki boyu. */
  near() {
    const { space } = this;
    return space ? (space.focal * space.scale) / Math.max(0.1, space.aimed().position.distanceTo(this.centre())) : 0;
  }

  /** Resimdeki yeri: iki boyutlu oklar ve yazılar da cismi gösterebilir. */
  spot() { return this.space ? this.space.flat(this.centre()) : { x: 640, y: 320 }; }

  refresh() {
    // Ağır örgüler ilk çizimde kurulur; filmin yalnızca yürütüldüğü provada zaman almaz.
    if (this.raise) { const { raise } = this; this.raise = null; raise(); }
    this.settle();
    const { faint, lit } = this;
    this.object.visible = faint > 0.003;
    for (const { mesh, material, follow, solid } of this.parts) {
      if (follow) material.color?.set(this.tint);
      if (material.emissive) material.emissive.copy(material.color).multiplyScalar(0.18 * lit);
      if (material.uniforms?.faint) material.uniforms.faint.value = faint;
      material.opacity = solid * faint;
      const clear = material.opacity < 0.995 || material.userData.clear === true;
      if (material.transparent !== clear) {
        material.transparent = clear;
        material.needsUpdate = true;
      }
      mesh.renderOrder = clear ? 1 : 0;
      mesh.castShadow = material.userData.casts === true && faint > 0.5;
    }
  }

  /** Cismin yazısı ve parıltısı, resmin üstüne. */
  words(g) {
    const { faint, label, side } = this;
    if (!this.object.visible || !(faint > 0.02)) return;
    const own = g.globalAlpha, at = this.spot(), far = this.reach * this.near();
    if (this.lit > 0) glow(g, at.x, at.y, Math.max(40, far * 1.9), this.tint, 0.2 * this.lit * faint);
    if (!label || at.behind) return;
    now.brush = this;
    g.globalAlpha = own * faint;
    const way = { below: [0, far + 30], above: [0, -far - 14], left: [-far - 14, 8], right: [far + 14, 8], middle: [0, 8] }[side] ?? [0, far + 30];
    tagged(g, label, at.x + way[0], at.y + way[1], { size: 24, align: side === 'left' ? 'right' : side === 'right' ? 'left' : 'center' });
    g.globalAlpha = own;
  }

  draw() {}
}

/** Birlikte duran, dönen ve taşınan cisimler; yerleri kümenin ortasına göredir. */
export class Cluster extends Body {
  constructor(bodies = [], more = {}) {
    super(more);
    this.bodies = [];
    this.add(...[bodies].flat());
  }

  get reach() { return this.r ? this.r * this.wide : Math.max(0.2, ...this.bodies.map((body) => Math.hypot(body.x, body.y, body.z) * this.wide + body.reach)); }

  add(...bodies) {
    for (const body of bodies.flat()) {
      if (!(body instanceof Body)) throw new Error('Cluster: only 3D pieces such as Solid, Rod or Globe belong here');
      body.parent = this;
      this.bodies.push(body);
      this.object.add(body.object);
    }
    return bodies.flat()[0];
  }

  /** Gizli cisimleri sırayla belirir. */
  *show(seconds = 0.6, gap = 0.08) {
    this.enter('');
    this.shown = 1;
    yield* stagger(gap, ...this.bodies.filter((body) => !body.shown).map((body) => () => body.show(seconds)));
  }

  refresh() {
    super.refresh();
    for (const body of this.bodies) body.refresh();
  }

  halo(g) { for (const body of this.bodies) body.halo?.(g); }

  words(g) {
    super.words(g);
    if (this.object.visible) for (const body of this.bodies) body.words(g);
  }
}

/** Kenarları ince çubuklarla belirginleştirir; WebGL çizgisi her boyda bir noktadır. */
function rims(geometry, thick) {
  const at = new THREE.EdgesGeometry(geometry, 24).getAttribute('position'), count = at.count / 2;
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(thick, thick, 1, 6), new THREE.MeshBasicMaterial(), count);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), matrix = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    a.fromBufferAttribute(at, i * 2);
    b.fromBufferAttribute(at, i * 2 + 1);
    const way = b.clone().sub(a), long = way.length();
    turn.setFromUnitVectors(up, way.divideScalar(long || 1));
    mesh.setMatrixAt(i, matrix.compose(a.add(b).multiplyScalar(0.5), turn, new THREE.Vector3(1, long + thick, 1)));
  }
  return mesh;
}

const SHAPES = {
  box: ({ size }) => new THREE.BoxGeometry(...size),
  sphere: ({ r }) => new THREE.SphereGeometry(r, 64, 40),
  cylinder: ({ r, tall }) => new THREE.CylinderGeometry(r, r, tall, 64),
  cone: ({ r, tall }) => new THREE.ConeGeometry(r, tall, 64),
  pyramid: ({ r, tall, sides }) => new THREE.ConeGeometry(r, tall, sides || 4).rotateY(Math.PI / (sides || 4)),
  prism: ({ r, tall, sides }) => new THREE.CylinderGeometry(r, r, tall, sides || 3).rotateY(Math.PI / (sides || 3)),
  ring: ({ r, thick }) => new THREE.TorusGeometry(r, thick, 24, 96).rotateX(Math.PI / 2),
};
const FLAT = ['pyramid', 'prism'];

/**
 * Cisim: hazır bir biçim adı, kalınlık verilecek bir çizgi dizisi [[x, y], ...], çevrilecek bir kesit ({ turned: true })
 * ya da THREE geometrisi/nesnesi. Ölçüleri de `tween` ile oynar.
 */
export class Solid extends Body {
  constructor(shape = 'box', { size = 2, glass = 0, metal = 0, edges, turned = false, matter = null, ...more } = {}) {
    super({ r: 1, tall: 2, deep: 0.5, thick: 0.12, sides: 0, ...more });
    const known = typeof shape === 'string' ? SHAPES[shape] : Array.isArray(shape) || shape?.isBufferGeometry || shape?.isObject3D;
    if (!known) throw new Error(`Solid: there is no shape "${shape}"; use ${Object.keys(SHAPES).join(', ')}, a list of points [[x, y], ...] or a THREE geometry`);
    this.size = Array.isArray(size) ? [...size] : [size, size, size];
    if (this.size.length !== 3 || !this.size.every((side) => side > 0)) throw new Error('Solid: size must be a number or [wide, high, deep]');
    // Kenar çizgisi köşeli cisimlerde ve camda durur; öbürlerinin köşeleri yuvarlatılır, ışık kenarı belli eder.
    Object.assign(this, { shape, glass, metal: unit(Number(metal)), turned, matter, dyed: 'tint' in more, edges: edges ?? (!matter && (FLAT.includes(shape) || (glass > 0 && (shape === 'box' || (Array.isArray(shape) && !turned))))) });
    if (shape.isObject3D) {
      this.object.add(shape);
      shape.traverse((one) => { one.castShadow = one.receiveShadow = true; });
    }
    else this.build();
  }

  get kind() { return `${this.size}/${this.r}/${this.tall}/${this.deep}/${this.thick}/${this.sides}`; }

  get reach() { return this.far * this.wide; }

  geometry() {
    const { shape, turned } = this;
    if (shape.isBufferGeometry) return shape;
    if (!Array.isArray(shape)) return (this.edges ? SHAPES[shape] : SOFT[shape] ?? SHAPES[shape])(this);
    const points = shape.map(([x, y]) => new THREE.Vector2(x, y));
    if (turned) return new THREE.LatheGeometry(points, 72);
    // Kenar, en kısa çizgiye sığacak kadar kırılır; yoksa ince dişler birbirine girer.
    const cut = this.edges ? 0 : Math.min(0.05, this.deep * 0.2, ...points.map((point, i) => point.distanceTo(points[(i + 1) % points.length]) * 0.25).filter((long) => long > 1e-4));
    return new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: this.deep - cut * 2, bevelEnabled: cut > 0, bevelThickness: cut, bevelSize: cut, bevelOffset: -cut, bevelSegments: 4 }).translate(0, 0, cut - this.deep / 2);
  }

  build() {
    const geometry = this.geometry();
    for (const { mesh } of this.parts) {
      this.object.remove(mesh);
      if (mesh.geometry !== this.shape) mesh.geometry.dispose();
    }
    this.parts = [];
    this.made = this.kind;
    geometry.computeBoundingSphere();
    this.far = geometry.boundingSphere.radius + geometry.boundingSphere.center.length();
    this.cloth ??= this.matter ? dress(this.matter, { tint: this.dyed ? this.tint : null, size: Math.min(1, 0.3 + this.far * 0.35) }) : skin(this.tint, { glass: this.glass, metal: this.metal, flat: FLAT.includes(this.shape) });
    if (this.turned) this.cloth.side = THREE.DoubleSide;
    this.part(geometry, this.cloth, !this.matter || this.dyed);
    if (!this.edges) return;
    const lines = rims(geometry, Math.max(0.008, this.far * 0.008));
    lines.material.userData = { solid: 0.9 };
    this.parts.push({ mesh: lines, material: lines.material, follow: true, solid: 0.9 });
    this.object.add(lines);
  }

  refresh() {
    if (!this.shape.isObject3D && this.made !== this.kind) this.build();
    super.refresh();
  }
}

/** İki yer arasındaki çubuk: bağ, eksen, ip; `tip` ile ok. Uçları cisimse onları izler. */
export class Rod extends Body {
  constructor(from, to, { thick = 0.05, tip = false, lines = 1, gap = 0, matter = null, ...more } = {}) {
    super(more);
    Object.assign(this, { from, to, thick, tip, gap, lines, long: 1 });
    this.ends();
    this.bars = Array.from({ length: Math.max(1, Math.min(3, lines)) }, () => this.part(new THREE.CylinderGeometry(1, 1, 1, 20), this.fabric(matter, 'tint' in more), !matter || 'tint' in more));
    this.head = tip ? this.part(new THREE.ConeGeometry(1, 1, 28), this.fabric(matter, 'tint' in more), !matter || 'tint' in more) : null;
  }

  get reach() { return 0.1; }

  fabric(matter, dyed) { return matter ? dress(matter, { tint: dyed ? this.tint : null, size: 0.4 }) : undefined; }

  ends() {
    const a = placeOf('Rod: from', this.from), b = placeOf('Rod: to', this.to), home = this.parent instanceof Body ? this.parent : null;
    if (home) {
      home.centre();
      for (const [at, end] of [[a, this.from], [b, this.to]]) if (end instanceof Body) home.object.worldToLocal(at);
    }
    return [a, b];
  }

  settle() {
    if (!this.bars) return;
    const [a, b] = this.ends(), way = b.clone().sub(a), long = way.length() || 1e-4, { thick, tip } = this;
    way.divideScalar(long);
    // Okun ucu cismin içinde kalmaz, yüzeyinde durur.
    const stop = this.gap + (tip && this.to instanceof Body ? this.to.reach : 0), full = Math.max(1e-3, long - stop) * ease(this.shown || 1), top = tip ? Math.min(full * 0.5, thick * 5.5) : 0;
    this.object.position.copy(a).add(new THREE.Vector3(this.x, this.y, this.z));
    this.object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way);
    this.object.scale.setScalar(1);
    this.middle = full / 2;
    this.bars.forEach((bar, i) => {
      bar.scale.set(thick, Math.max(1e-3, full - top), thick);
      bar.position.set((i - (this.bars.length - 1) / 2) * thick * 3.4, (full - top) / 2, 0);
    });
    if (this.head) {
      this.head.scale.set(thick * 2.6, top, thick * 2.6);
      this.head.position.y = full - top / 2;
    }
  }

  centre() {
    super.centre();
    return new THREE.Vector3(0, this.middle ?? 0, 0).applyMatrix4(this.object.matrixWorld);
  }
}

/** Uzayda kendini çizen yol; sayı verilirse yatay çember (yörünge). `ride` bir cismi üstünde yürütür. */
export class Track extends Body {
  constructor(path, { thick = 0.022, closed = false, smooth = true, ...more } = {}) {
    super(more);
    const circle = typeof path === 'number';
    if (circle ? !(path > 0) : !Array.isArray(path) || path.length < 2) throw new Error('Track: give a radius or at least two points [[x, y, z], ...]');
    const points = circle ? Array.from({ length: 64 }, (_, i) => new THREE.Vector3(Math.cos(i * 6.2831853 / 64) * path, 0, -Math.sin(i * 6.2831853 / 64) * path)) : path.map((at) => placeOf('Track: a point', at));
    this.closed = closed || circle;
    this.curve = smooth || circle ? new THREE.CatmullRomCurve3(points, this.closed) : new THREE.CurvePath();
    if (!smooth && !circle) for (let i = 0; i < points.length - (this.closed ? 0 : 1); i++) this.curve.add(new THREE.LineCurve3(points[i], points[(i + 1) % points.length]));
    this.far = Math.max(...points.map((point) => point.length()));
    const material = new THREE.MeshBasicMaterial();
    material.userData = { solid: 0.85 };
    this.line = this.part(new THREE.TubeGeometry(this.curve, Math.max(80, points.length * 6), thick, 8, this.closed), material);
    this.count = this.line.geometry.index.count;
  }

  get reach() { return this.far * this.wide; }

  settle() {
    super.settle();
    this.object.scale.setScalar(this.scale);
    this.line.geometry.setDrawRange(0, Math.ceil((this.count * ease(this.shown || 1)) / 48) * 48);
  }

  /** Yolun 0..1 arasındaki yeri: { x, y, z } */
  at(part) {
    this.centre();
    const { x, y, z } = this.curve.getPointAt(this.closed ? part - Math.floor(part) : unit(part)).applyMatrix4(this.object.matrixWorld);
    return { x, y, z };
  }

  *ride(body, seconds = 2, { from = 0, to = 1, curve = curves.linear } = {}) {
    if (!(body instanceof Body)) throw new Error('Track.ride(piece, seconds): give a 3D piece');
    const go = { p: from }, move = tween(go, { p: to }, seconds, curve);
    Object.assign(body, this.at(from));
    while (!move.next().done) {
      Object.assign(body, this.at(go.p));
      yield;
    }
    Object.assign(body, this.at(to));
  }

  words(g) {
    const { side } = this;
    if (!this.label) return;
    this.side = 'middle';
    super.words(g);
    this.side = side;
  }
}

/** Üç eksen ve adları. */
export class Axes extends Cluster {
  constructor({ size = 3, names = ['x', 'y', 'z'], ...more } = {}) {
    const tints = ['rose', 'green', 'blue'], ends = [[size, 0, 0], [0, size, 0], [0, 0, size]];
    super(ends.map((end, i) => new Rod([0, 0, 0], end, { tip: true, thick: 0.03, tint: tints[i] })), more);
    ends.forEach((end, i) => {
      const [x, y, z] = end.map((value) => value * 1.1);
      if (names[i]) this.add(new Mark(names[i], { x, y, z, tint: tints[i] }));
    });
  }
}

/** Uzaydaki bir noktaya yazılan ad. */
export class Mark extends Body {
  constructor(text, { dot = 0, ...more } = {}) {
    super({ label: String(text), side: dot ? 'above' : 'middle', ...more });
    this.dot = dot;
    if (dot) this.part(new THREE.SphereGeometry(dot, 24, 16), Object.assign(new THREE.MeshBasicMaterial(), { userData: { solid: 1 } }));
  }

  get reach() { return this.dot * this.wide; }

  /** Gezegenin arkasında kalan yerin adı yazılmaz. */
  words(g) {
    const { parent: home } = this;
    if (home?.globe) {
      const out = this.centre().sub(home.centre()), look = home.space.aimed().position.clone().sub(this.centre());
      if (out.dot(look) < 0) return;
    }
    super.words(g);
  }
}

/** y = f(x, z) yüzeyi. İşlev her karede yeniden hesaplanır; üçüncü değeri parçanın kendisidir. */
export class Surface extends Body {
  constructor(height, { from = -3, to = 3, cells = 56, low = 'violet', glass = 0, ...more } = {}) {
    super(more);
    if (typeof height !== 'function') throw new Error('Surface: the first argument must be a function (x, z, me) => y');
    Object.assign(this, { f: height, from, to, low });
    const long = to - from, shape = new THREE.PlaneGeometry(long, long, Math.min(120, cells), Math.min(120, cells)).rotateX(-Math.PI / 2).translate((from + to) / 2, 0, (from + to) / 2);
    shape.setAttribute('color', new THREE.BufferAttribute(new Float32Array(shape.getAttribute('position').count * 3), 3));
    const material = skin('#ffffff', { glass });
    Object.assign(material, { vertexColors: true, side: THREE.DoubleSide });
    this.sheet = this.part(shape, material, false);
  }

  get reach() { return Math.max(Math.abs(this.from), Math.abs(this.to)) * 1.3 * this.wide; }

  refresh() {
    super.refresh();
    if (!this.object.visible) return;
    const { geometry } = this.sheet, at = geometry.getAttribute('position'), paint = geometry.getAttribute('color'), rise = ease(this.shown), heights = [];
    for (let i = 0; i < at.count; i++) {
      const y = this.f(at.getX(i), at.getZ(i), this);
      heights.push(Number.isFinite(y) ? y : 0);
    }
    const least = heights.reduce((a, b) => Math.min(a, b)), most = heights.reduce((a, b) => Math.max(a, b)), one = new THREE.Color(), two = new THREE.Color(this.tint), base = new THREE.Color(TINT[this.low] ?? this.low), grid = (this.to - this.from) / 12;
    heights.forEach((y, i) => {
      at.setY(i, y * rise);
      const line = [at.getX(i), at.getZ(i)].some((value) => Math.abs(value / grid - Math.round(value / grid)) < 0.02) ? 0.8 : 0.42;
      one.copy(base).lerp(two, (y - least) / (most - least || 1)).multiplyScalar(line);
      paint.setXYZ(i, one.r, one.g, one.b);
    });
    at.needsUpdate = paint.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
}

/**
 * Üç boyutlu sahnenin penceresi: resmin tamamını kaplar, baktığı yer (x, y) noktasına düşer.
 * `turn`, `lift` (derece) ve `distance` bakış yeridir; `light` ışığın geldiği yer, `sun` ışığı veren cisim.
 */
export class Space extends Node {
  constructor({ bodies = [], light = { x: -6, y: 8, z: 6 }, sun = null, floor = null, stars = false, ...more } = {}) {
    super({ turn: 25, lift: 18, distance: 9, hop: 1, z: -1, x: now.stage?.free.x ?? W / 2, ...more });
    // Yeri verilmediyse 50cr4735'in bıraktığı boş alanın ortasında durur, o gidip geldikçe kayar.
    this.rest = 'x' in more ? null : this.x;
    if (!(this.distance > 0)) throw new Error('Space: distance must be a positive number');
    if (floor !== null && !Number.isFinite(floor)) throw new Error('Space: floor is the height of the floor, a number such as -1.5');
    this.bodies = [];
    Object.assign(this, { light, sun, from: new THREE.Vector3(), goal: new THREE.Vector3() });
    this.scene = new THREE.Scene();
    this.eye = new THREE.PerspectiveCamera(FOV, W / STRIP, 0.1, 500);
    if (stars) this.scene.add(this.heavens());
    if (floor !== null) this.scene.add(this.ground(floor));
    this.add(...[bodies].flat());
  }

  heavens() {
    const at = [], random = (i) => { const value = Math.sin(i * 127.1) * 43758.5453; return value - Math.floor(value); };
    for (let i = 0; i < 260; i++) {
      const y = random(i) * 2 - 1, turn = random(i + 500) * 6.283, k = Math.sqrt(1 - y * y) * 200;
      at.push(Math.cos(turn) * k, y * 200, Math.sin(turn) * k);
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    this.dots = new THREE.PointsMaterial({ color: 0x3b5f74, sizeAttenuation: false });
    return new THREE.Points(shape, this.dots);
  }

  /** Zemin: ışığı ve gölgeyi alan, kenarlara doğru kaybolan mat yüzey. */
  ground(height) {
    const material = new THREE.MeshStandardMaterial({ color: '#10242e', roughness: 1, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 0.06 });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec2 spot; void main() { spot = position.xz;');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec2 spot; void main() {').replace('#include <opaque_fragment>', `float far = length(spot);
        vec2 thin = fwidth(spot), cell = abs(fract(spot - .5) - .5) / thin; float grid = (1. - min(min(cell.x, cell.y), 1.)) * .10 * smoothstep(8., 2., far);
        outgoingLight += vec3(.12, .5, .6) * grid;
        diffuseColor.a = smoothstep(9.5, 1.5, far) * .92;
        #include <opaque_fragment>`);
    };
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2), material);
    plane.position.y = height;
    plane.renderOrder = -1;
    plane.receiveShadow = true;
    return plane;
  }

  add(...bodies) {
    for (const body of bodies.flat()) {
      if (!(body instanceof Body)) throw new Error('Space: only 3D pieces belong here (Solid, Rod, Track, Globe, Molecule, Surface, Axes, Cluster, Mark); a Label, an Arrow or a Box goes on the stage as usual');
      body.parent = this;
      if (!this.bodies.includes(body)) this.bodies.push(body);
      this.scene.add(body.object);
    }
    return bodies.flat()[0];
  }

  remove(...bodies) {
    for (const body of bodies.flat()) {
      this.bodies = this.bodies.filter((one) => one !== body);
      this.scene.remove(body.object);
    }
  }

  /** Gizli cisimleri sırayla belirir. */
  *show(seconds = 0.6, gap = 0.12) {
    this.enter('');
    this.shown = 1;
    yield* stagger(gap, ...this.bodies.filter((body) => !body.shown).map((body) => () => body.show(seconds)));
  }

  /** Bakış yerini değiştirir. `at`: bakılacak cisim ya da { x, y, z }; cisim kımıldarsa bakış onu izler. */
  *view({ at, ...goal } = {}, seconds = 1.6, curve = curves.smooth) {
    for (const key of Object.keys(goal)) if (!['turn', 'lift', 'distance', 'x', 'y'].includes(key)) throw new Error(`space.view({ turn, lift, distance, at }, seconds): there is no "${key}"`);
    if (at) {
      placeOf('space.view: at', at);
      Object.assign(this, { from: this.focus(), goal: at, hop: 0 });
    }
    yield* tween(this, at ? { ...goal, hop: 1 } : goal, seconds, curve);
  }

  get focal() { return FOCAL; }

  focus() { return this.from.clone().lerp(placeOf('space.view: at', this.goal), this.hop); }

  /** Yerini alanlardan alan kamera. */
  aimed() {
    const { eye } = this, at = this.focus(), turn = this.turn * RAD, lift = Math.max(-89, Math.min(89, this.lift)) * RAD;
    eye.position.set(Math.sin(turn) * Math.cos(lift), Math.sin(lift), Math.cos(turn) * Math.cos(lift)).multiplyScalar(Math.max(0.3, this.distance)).add(at);
    eye.lookAt(at);
    eye.zoom = this.scale;
    eye.setViewOffset(W, STRIP, W / 2 - this.x, STRIP / 2 - this.y, W, STRIP);
    eye.updateMatrixWorld();
    return eye;
  }

  /** Uzaydaki yerin resimdeki yeri. */
  flat(at) {
    const eye = this.aimed(), p = at.clone().project(eye);
    return { x: ((p.x + 1) * W) / 2, y: ((1 - p.y) * STRIP) / 2, behind: p.z > 1 };
  }

  spot(dx = 0, dy = 0) { return { x: this.x + dx, y: this.y + dy }; }

  step(dt, stage) {
    if (this.rest !== null) {
      if (this.x === this.rest) this.x = this.rest += (stage.free.x - this.rest) * 0.07;
      else this.rest = null;
    }
    for (const body of this.bodies) body.step?.(dt, stage);
  }

  paint(g, stage) {
    if (!(this.shown > 0) || !(this.alpha > 0)) return;
    const { gl, canvas, density, studio, lights, slow } = painter(stage.density * grade.scale), eye = this.aimed(), aim = this.focus(), sunny = Boolean(this.sun);
    const lamp = sunny ? placeOf('Space: sun', this.sun) : placeOf('Space: light', this.light).multiplyScalar(40);
    sky.sun.value = lamp;
    sky.eye.value = eye.position;
    sky.time.value = stage.time;
    if (this.dots) this.dots.size = 1.7 * density;
    for (const body of this.bodies) body.refresh();
    const far = this.bodies.filter((body) => body.object.visible).map((body) => body.centre().distanceTo(aim) + Math.min(6, body.reach));
    lights.place(lamp, aim, eye, Math.ceil(Math.min(9, Math.max(2, ...far))), sunny);
    this.scene.add(lights.group);
    Object.assign(this.scene, { environment: studio, environmentIntensity: sunny ? 0.2 : 0.28 });
    gl.shadowMap.needsUpdate = !sunny && grade.level > 0;
    lights.key.castShadow = grade.level > 0 && !slow;
    this.scene.traverse(({ material }) => { if (material?.userData?.matter) ready(material); });
    // Gelişmiş ayarda düz uzay da film merceğinden geçer; zemini saydam kalır.
    sky.lens.value = Number(grade.lens && !slow);
    if (sky.lens.value) keep('lens', () => new Lens(canvas.width, canvas.height)).draw(gl, this.scene, eye, { exposure: 0.9, focus: eye.position.distanceTo(aim), reach: 0.35, time: stage.time, glow: 0.05 });
    else gl.render(this.scene, eye);
    g.save();
    g.globalAlpha *= unit(this.alpha) * ease(this.shown);
    for (const body of this.bodies) body.halo?.(g);
    g.drawImage(canvas, 0, 0, W, STRIP);
    const outer = now.brush;
    for (const body of this.bodies) body.words(g);
    now.brush = outer;
    g.restore();
  }
}
