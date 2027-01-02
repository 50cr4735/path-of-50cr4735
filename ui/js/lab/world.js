// Gerçekçi dünya: gökyüzü, hava, zemin ve film kamerası olan üç boyutlu sahne. Ölçüler metredir, y = 0 yerdir.
import { STRIP, W, ease, unit } from '../video/look.js';
import { curves, tween } from './flow.js';
import { grade } from './grade.js';
import { Heaven } from './heaven.js';
import { LOOKS, Lens } from './lens.js';
import { Land } from './land.js';
import { ready } from './matter.js';
import { now } from './node.js';
import { Falling, Puff } from './effect.js';
import { Body, Space, painter, placeOf, sky } from './space.js';
import { keep } from './store.js';

/** Havanın halleri: bulut, pus, tozluluk, kapalılık, yağış. */
const WEATHER = {
  clear: { cloud: 0.16, haze: 0.00022, gloom: 0, rain: 0, snow: 0, wind: 1 },
  cloudy: { cloud: 0.52, haze: 0.0004, gloom: 0, rain: 0, snow: 0, wind: 1.4 },
  overcast: { cloud: 0.95, haze: 0.0011, gloom: 0.85, rain: 0, snow: 0, wind: 1.5 },
  rain: { cloud: 1, haze: 0.0035, gloom: 0.95, rain: 1, snow: 0, wind: 2 },
  storm: { cloud: 1, haze: 0.005, gloom: 1, rain: 1.6, snow: 0, wind: 3.4 },
  snow: { cloud: 1, haze: 0.006, gloom: 0.9, rain: 0, snow: 1, wind: 1 },
  fog: { cloud: 0.7, haze: 0.03, gloom: 0.75, rain: 0, snow: 0, wind: 0.4 },
};
/** Güneş alçaldıkça 0'dan 1'e çıkar: göz karanlığa alışır. */
const low = (y, from, to) => THREE.MathUtils.smoothstep(from - y, 0, from - to);
let rooms = 0;
const SHOT = ['from', 'at', 'lens', 'focus', 'blur', 'on'];

export class World extends Space {
  constructor({ hour = 10, sun = 0, weather = 'clear', look = 'natural', from = [0, 1.7, 9], at = [0, 1.2, 0], lens = 35, blur = 0.35, hand = 0.25, ...more } = {}) {
    const air = WEATHER[weather];
    if (!air) throw new Error(`World: there is no weather "${weather}"; use ${Object.keys(WEATHER).join(', ')}`);
    if (!LOOKS[look]) throw new Error(`World: there is no look "${look}"; use ${Object.keys(LOOKS).join(', ')}`);
    const { bodies = [], ground = 'grass', hills = 0.4, mountains = 0, sea = null, road = null, forest = 0, trees = 'mixed', blades = 1, seed = 1, ...rest } = more;
    super({ x: W / 2, y: STRIP / 2, ...air, hour, look, hand, bright: 1, dark: 0, dust: 1, ...rest });
    Object.assign(this, { sunTurn: sun, sun: null, rest: null, world: true, soil: new THREE.Color(0.09, 0.1, 0.06), eyeAt: new THREE.Vector3(), aimAt: new THREE.Vector3(), cut: true });
    this.scene.clear();
    this.land = ground === null ? null : new Land({ ground, hills, mountains, sea, road, forest, trees, blades, seed, snowy: weather === 'snow' });
    if (this.land) this.scene.add(this.land.object);
    this.eye.near = 0.08;
    this.eye.far = 6000;
    this.shot({ from, at, lens, blur });
    this.add(...[bodies].flat());
  }

  get focal() { return STRIP / 2 / Math.tan((this.eye.fov / 2) * (Math.PI / 180)); }

  // ---- Kamera ----

  read(name, { from, at, lens, focus, blur, on, ...wrong }) {
    for (const key of Object.keys(wrong)) throw new Error(`world.${name}({ ${SHOT.join(', ')} }): there is no "${key}"`);
    if (lens !== undefined && !(lens >= 10 && lens <= 300)) throw new Error(`world.${name}: lens is a focal length in millimetres, 18 (wide) to 135 (far away)`);
    return { from, at, lens, focus, blur, on };
  }

  /** Yeni çekim: kamera bir anda oraya geçer. `from` ve `at` yer ya da cisimdir; `on` verilirse kamera o cisimle birlikte gider. */
  shot(given = {}) {
    const { from, at, lens, focus = null, blur, on = null } = this.read('shot', given);
    if (from) { placeOf('world.shot: from', from); this.stand = from; }
    if (at) { placeOf('world.shot: at', at); this.goal = at; }
    Object.assign(this, { on3: on, focus, go: null, cut: true, ...(lens && { lens }), ...(blur !== undefined && { blur }) });
    return this;
  }

  /** Kamerayı akıcı biçimde taşır: dolly, vinç, yakınlaşma. */
  *move(given = {}, seconds = 3, curve = curves.smooth) {
    const { from = this.stand, at = this.goal, lens = this.lens, focus = this.focus, blur = this.blur } = this.read('move', given), way = { p: 0 };
    placeOf('world.move: from', from);
    placeOf('world.move: at', at);
    this.go = { from: this.stand, at: this.goal, way };
    Object.assign(this, { stand: from, goal: at, focus });
    yield* (function* (flows) { while (flows.filter((flow) => !flow.next().done).length) yield; })([tween(way, { p: 1 }, seconds, curve), tween(this, { lens, blur }, seconds, curve)]);
    if (this.go?.way === way) this.go = null;
  }

  view() { throw new Error('a World has a film camera: use world.shot({ from, at, lens }) for a cut and yield* world.move({ from, at, lens }, seconds)'); }

  /** Dünyaya konan cisim orada durur; belirmesi istenirse önce `shown = 0` yapılır, sonra `show()` çağrılır. */
  add(...bodies) {
    const first = super.add(...bodies);
    for (const body of bodies.flat()) { if (!body.shown) body.enter(''); body.shown = 1; for (const one of body.bodies ?? []) { one.enter(''); one.shown = 1; } }
    return first;
  }

  focusOn() { return placeOf('world: focus', this.focus ?? this.goal); }

  /** Kameranın durduğu yer: bir kişi ya da hayvan verilirse onun gözünden, başının hemen önünden bakılır. */
  stood(from) {
    if (!from.eyeline) return placeOf('world: from', from);
    const { x, y, z } = from.eyeline(), at = new THREE.Vector3(x, y, z), way = placeOf('world: at', this.goal).sub(at).normalize();
    return at.addScaledVector(way, 0.3);
  }

  aimed() {
    const { eye, go, hand, on3 } = this, from = this.stood(this.stand), at = placeOf('world: at', this.goal), time = now.stage?.time ?? 0;
    if (go) {
      from.lerp(this.stood(go.from), 1 - go.way.p);
      at.lerp(placeOf('world: at', go.at), 1 - go.way.p);
    }
    if (on3) from.add(on3.centre());
    // Elde tutulan kameranın belli belirsiz salınımı.
    const sway = hand * 0.012 * Math.min(6, from.distanceTo(at)), n = (k, s) => Math.sin(time * 0.9 * k + s) * 0.6 + Math.sin(time * 2.3 * k + s * 2) * 0.25;
    at.x += n(1, 1) * sway;
    at.y += n(1.2, 4) * sway;
    if (this.land) from.y = Math.max(from.y, this.land.height(from.x, from.z) + 0.15);
    eye.position.copy(from);
    eye.fov = 2 * Math.atan(12 / this.lens) * (180 / Math.PI);
    eye.zoom = this.scale;
    eye.clearViewOffset();
    eye.aspect = W / STRIP;
    eye.updateProjectionMatrix();
    eye.lookAt(at);
    eye.updateMatrixWorld();
    return eye;
  }

  step(dt, stage) {
    for (const body of this.bodies) body.step?.(dt, stage);
    if (this.bodies.some((body) => body.spent)) this.remove(this.bodies.filter((body) => body.spent));
  }

  /** Bir kez olup biten: toz, su sıçraması, kıvılcım, duman. `stage.burst` dünyadaki bir cisim için bunu çağırır. */
  burst(kind, at, more) { const { x, y, z } = placeOf('stage.burst', at); this.add(new Puff(kind, { x, y: at instanceof Body ? Math.max(this.floorAt(x, z), y - (at.r || 0)) : y, z, ...more })); }

  /** Yerin o noktadaki yüksekliği; denizde dalganın o andaki yüksekliği. */
  floorAt(x, z) { return this.land ? Math.max(this.land.height(x, z), this.land.wave(x, z, now.stage?.time ?? 0)) : 0; }

  // ---- Çizim ----

  /** Odanın kendi ışığı: duvarlardan seken ışık iki kez toplanır, göz odanın karanlığına alışır. */
  indoors(pen, heaven, room) {
    const { gl } = pen, kept = keep(`room/${room.id3 ??= (rooms += 1)}`, () => { const target = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType }), maker = new THREE.PMREMGenerator(gl); return { target, maker, camera: new THREE.CubeCamera(0.05, 400, target), around: null, dispose() { target.dispose(); maker.dispose(); this.around?.dispose(); } }; });
    const lamps = this.bodies.reduce((sum, body) => sum + (body.glow ? Math.round(body.glow.power * 6) * (body.glow.faint > 0.5) : body.light ? Math.round(body.power * 6) : 0), 0), key = [Math.round(this.hour * 12), this.sunTurn, Math.round(this.cloud * 8), Math.round(this.gloom * 8), lamps, this.bodies.length].join();
    if (kept.key === key) return kept;
    kept.key = key;
    const { scene } = this, hidden = this.bodies.filter((body) => body.step3 !== undefined && body.object.visible);
    for (const body of hidden) body.object.visible = false;
    kept.camera.position.set(room.x, room.size[1] * 0.5, room.z);
    scene.environment = null;
    gl.shadowMap.needsUpdate = true;
    for (let turn = 0; turn < 3; turn++) {
      kept.camera.update(gl, scene);
      kept.around?.dispose();
      kept.around = kept.maker.fromCubemap(kept.target.texture);
      Object.assign(scene, { environment: kept.around.texture, environmentIntensity: 1 });
    }
    for (const body of hidden) body.object.visible = true;
    // Ortalama parlaklık: pozlama buna göre açılır.
    const side = 64, data = new Uint16Array(side * side * 4), half = THREE.DataUtils.fromHalfFloat;
    let sum = 0, count = 0;
    const mean = [0, 0, 0];
    for (let face = 0; face < 6; face++) { gl.readRenderTargetPixels(kept.target, 0, 0, side, side, data, face); for (let i = 0; i < data.length; i += 28) { sum += Math.log(1e-4 + Math.min(8, half(data[i]) * 0.3 + half(data[i + 1]) * 0.6 + half(data[i + 2]) * 0.1)); count += 1; for (let c = 0; c < 3; c++) mean[c] += Math.min(4, half(data[i + c])); } }
    kept.open = Math.min(14, Math.max(0.5, 0.2 / Math.exp(sum / count)));
    // Beyaz ayarı: göz mum ışığının kızıllığına kısmen alışır.
    const grey = mean[0] * 0.3 + mean[1] * 0.6 + mean[2] * 0.1 + 1e-4;
    kept.white = new THREE.Vector3(...mean.map((value) => Math.min(2.6, (grey / (value + grey * 0.02)) ** 0.62)));
    return kept;
  }

  paint(g, stage) {
    if (!(this.shown > 0) || !(this.alpha > 0)) return;
    const pen = painter(stage.density * grade.scale), { gl, canvas, lights, slow } = pen, eye = this.aimed(), at = this.focusOn();
    const heaven = keep('heaven', () => new Heaven(gl)), lens = keep('lens', () => new Lens(canvas.width, canvas.height));
    Object.assign(this, { pen, time: stage.time });
    lights.key.castShadow = !slow;
    sky.lens.value = 1;
    if (this.land) this.soil.copy(this.land.mean);
    const fresh = heaven.update(gl, { hour: ((this.hour % 24) + 24) % 24, turn: this.sunTurn, cover: this.cloud, dust: this.dust, gloom: this.gloom, soil: this.soil, time: stage.time, wind: this.wind });
    if (fresh || heaven.around === undefined) heaven.surround(gl);
    sky.sun.value = heaven.way.clone().multiplyScalar(1000);
    sky.eye.value = eye.position;
    sky.time.value = stage.time;
    const { night } = heaven, mist = new THREE.Color(0.52, 0.56, 0.6).multiplyScalar(0.04 + 0.85 * THREE.MathUtils.smoothstep(heaven.sun.y, -0.1, 0.35) + 0.02 * night);
    this.veil = heaven.sunlight.clone().multiplyScalar(0.14).add(mist.clone().multiplyScalar(0.55));
    this.lamps = 0;
    for (const body of this.bodies) body.refresh();
    const room = this.bodies.find((body) => body.room && body.holds(eye.position));
    for (const kind of ['rain', 'snow']) {
      if (this[kind] > 0 && !room) this.scene.add((this[`${kind}3`] ??= new Falling(kind)).object);
      this[`${kind}3`]?.refresh(this, stage.time, room ? 0 : this[kind]);
    }
    if (this.land && !this.land.built) this.land.build();
    this.land?.refresh(this, eye, stage.time);
    this.scene.traverse(({ material }) => { if (!material?.userData) return; if (material.shadowSide === null) material.shadowSide = THREE.DoubleSide; ready(material); });
    const far = eye.position.distanceTo(at), wide = Math.min(90, Math.max(5, far * 1.5 + 3)), ahead = eye.getWorldDirection(new THREE.Vector3()).multiplyScalar(Math.min(far, wide * 0.7)).add(eye.position);
    lights.sunny(heaven.way, heaven.sunlight, ahead, wide);
    this.scene.add(lights.group, heaven.dome);
    const inside = room && this.indoors(pen, heaven, room);
    Object.assign(this.scene, { environment: inside ? inside.around.texture : heaven.around.texture, environmentIntensity: 1 });
    gl.shadowMap.needsUpdate = true;
    heaven.veil(gl, eye, canvas.width, canvas.height);
    lens.draw(gl, this.scene, eye, {
      exposure: inside ? this.bright * inside.open : this.bright * (0.86 + 0.3 * unit(this.gloom)) * (1 + 1.1 * low(heaven.sun.y, 0.3, 0) + 7 * low(heaven.sun.y, 0.05, -0.08) - 6 * low(heaven.sun.y, -0.08, -0.3)), time: stage.time, dark: unit(this.dark),
      focus: Math.max(0.2, far), blur: unit(this.blur) * Math.min(0.14, (0.0021 * this.lens ** 2) / 24 / Math.max(0.6, far)), reach: Math.min(1.2, Math.max(0.035, far * 0.06)), glow: 0.03 + 0.04 * night,
      world: { heaven: heaven.air.texture, haze: this.haze, low: 0.004, mist, useMist: unit(this.gloom), sun: heaven.way, sunlight: heaven.sunlight, light: lights.key, shafts: this.beams ?? (inside ? 0.014 : Math.min(0.02, 0.0006 + this.haze * 0.5)), far: wide * 1.6, white: inside?.white, look: this.look, cut: this.cut },
    });
    heaven.veil(gl, null);
    this.cut = false;
    g.save();
    // Dünyanın kendi kamerası vardır; sahneninki resmi kaydırmaz.
    g.setTransform(stage.density, 0, 0, stage.density, 0, 0);
    g.globalAlpha *= unit(this.alpha) * ease(this.shown);
    g.drawImage(canvas, 0, 0, W, STRIP);
    const outer = now.brush;
    for (const body of this.bodies) body.words(g);
    now.brush = outer;
    g.restore();
  }
}
