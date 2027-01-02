// Dünyanın yeri: düz bir açıklık, çevresinde tepeler ve dağlar, deniz, yol, çimen ve orman.
import { randomFrom } from '../random.js';
import { grade } from './grade.js';
import { TOOLS_WIND, Woods } from './plants.js';
import { matters, sheetOf } from './matter.js';

const fract = (value) => value - Math.floor(value), smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const spot = (x, z) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453);
function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10);
  return (spot(i, j) * (1 - u) + spot(i + 1, j) * u) * (1 - v) + (spot(i, j + 1) * (1 - u) + spot(i + 1, j + 1) * u) * v;
}
function broken(x, z, turns, ridge = false) {
  let sum = 0, part = 0.5, all = 0;
  for (let i = 0; i < turns; i++) {
    const n = noise(x, z);
    sum += (ridge ? (1 - Math.abs(n * 2 - 1)) ** 2 : n) * part;
    all += part;
    part *= 0.5;
    [x, z] = [x * 1.6 + z * 1.2 + 5.3, z * 1.6 - x * 1.2 + 1.7];
  }
  return sum / all;
}

/** Açık denizin dalgaları: yön, boy, yükseklik. Aynı toplam hem burada hem gölgelendiricide hesaplanır. */
const WAVES = [[0.9, 0.44, 17, 0.2], [0.6, -0.8, 10.5, 0.12], [-0.3, 0.95, 6.2, 0.06], [0.98, -0.2, 3.7, 0.03]];
const LAKE = 0.16;

/** Yerin rengi, güneşten ve gökten yansıyan ışık için. */
const MEANS = { grass: '#4a5526', soil: '#6a543f', sand: '#b39a73', snow: '#dfe6ee', rock: '#7d7872', asphalt: '#3c3c3e', cobble: '#77736d', stone: '#8a857b', concrete: '#a09e99', tiles: '#a79a88', planks: '#8a6a47', sea: '#1d3b48' };
const AREA = 256, CELLS = 256;

export class Land {
  constructor({ ground, hills, mountains, sea, road, forest, trees, blades, seed, snowy }) {
    if (ground !== 'sea' && !matters.includes(ground)) throw new Error(`World: ground is "sea", null or a matter: ${matters.join(', ')}`);
    if (sea !== null && sea !== true && !(sea > 0)) throw new Error('World: sea is the distance of the shore behind the scene in metres, such as 20');
    const way = road === true ? {} : typeof road === 'string' ? { matter: road } : road;
    Object.assign(this, { ground, hills, mountains, seed, snowy, wide: ground === 'sea', shore: sea === true ? 18 : sea, road: way && { matter: 'soil', wide: 3.2, along: 'x', at: 0, ...way } });
    this.object = new THREE.Group();
    this.mean = new THREE.Color(snowy ? MEANS.snow : MEANS[ground] ?? '#77736d');
    this.feet = '';
    this.build = () => this.raise({ forest, trees, blades });
  }

  /** Örgüler ilk çizimde kurulur. */
  raise({ forest, trees, blades }) {
    const { ground, seed, snowy } = this;
    this.built = true;
    if (!this.wide) this.object.add(this.sheet());
    if (this.wet) this.object.add(this.water());
    if (this.wide) return;
    if (ground === 'grass' && !snowy && blades > 0 && grade.blades) this.object.add(this.blades(Math.round(grade.blades * Math.min(1, blades))));
    if (forest > 0) this.object.add((this.woods = new Woods(this, { thick: forest, kind: trees, seed, snowy })).object);
  }

  get wet() { return this.wide || this.shore !== null; }

  /** Denizin kıyısından uzaklık; karada artıdır. */
  coast(x, z) { return this.shore === null ? 1e3 : z + this.shore + (noise(x * 0.045, 3.3) - 0.5) * 9 + (noise(x * 0.2, 7.7) - 0.5) * 1.6; }

  height(x, z) {
    if (this.wide) return -40;
    const { hills, mountains, seed } = this, r = Math.hypot(x, z), a = x + seed * 71.3, b = z - seed * 37.7;
    let y = 0;
    if (hills > 0) y += hills * smooth(20, 95, r) * ((broken(a * 0.011, b * 0.011, 4) - 0.36) * 30 + (broken(a * 0.05, b * 0.05, 3) - 0.5) * 2.6);
    if (mountains > 0) y += mountains * smooth(170, 800, r) * (broken(a * 0.0017, b * 0.0017, 7, true) ** 1.35 * 520 + 20);
    if (r > 14) y += smooth(14, 26, r) * (broken(a * 0.17, b * 0.17, 2) - 0.5) * 0.35;
    if (this.road) { const off = Math.abs((this.road.along === 'x' ? z : x) - this.road.at); y *= smooth(this.road.wide * 0.5, this.road.wide * 0.5 + 16, off); }
    const coast = this.coast(x, z);
    return coast < 14 ? Math.min(y * smooth(-2, 14, coast), coast > 0 ? 9 : Math.max(-14, coast * 0.085) - LAKE) * (coast > 0 ? 1 : 1) : y;
  }

  wave(x, z, time) {
    if (!this.wet) return -1e6;
    const calm = this.wide ? 1 : 0.28;
    return WAVES.reduce((y, [a, b, long, high]) => y + Math.sin((a * x + b * z) * (6.2831853 / long) + time * Math.sqrt(61.6 / long)) * high * calm, -LAKE);
  }

  /** Merkezden uzaklaştıkça seyrelen ağ: yakın ayrıntılı, ufuk ucuz. */
  net(near, far, rings, turns, lift) {
    const at = [], index = [];
    for (let i = 0; i <= rings; i++) {
      const r = i === 0 ? 0 : near * (far / near) ** (i / rings) * (i / rings) ** 0.4;
      for (let j = 0; j < turns; j++) { const a = ((j + (i % 2) * 0.5) / turns) * 6.2831853, x = Math.cos(a) * r, z = Math.sin(a) * r; at.push(x, lift(x, z), z); }
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < turns; j++) {
      const a = i * turns + j, b = i * turns + ((j + 1) % turns), c = a + turns, d = b + turns;
      if (i % 2) index.push(a, b, d, a, d, c); else index.push(a, b, c, b, d, c);
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    shape.setIndex(index);
    return shape;
  }

  sheet() {
    const shape = this.net(2.4, 3800, grade.level ? 250 : 150, grade.level ? 320 : 200, (x, z) => this.height(x, z));
    shape.computeVertexNormals();
    const names = [this.ground, 'rock', this.road?.matter ?? 'soil', 'sand'], own = Object.fromEntries(names.flatMap((_, i) => [[`s${i}`, { value: null }], [`b${i}`, { value: null }]])), { road } = this;
    Object.assign(own, { way: { value: road ? new THREE.Vector4(road.along === 'x' ? 0 : 1, road.at, road.wide / 2, 1) : new THREE.Vector4(0, 0, 0, 0) }, snowy: { value: this.snowy ? 1 : 0 }, wetness: { value: 0 }, high: { value: this.mountains > 0 ? 190 : 1e6 }, coasted: { value: this.shore === null ? 0 : 1 } });
    const material = new THREE.MeshStandardMaterial({ roughness: 1 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, own);
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 mAt, mUp; void main() { mAt = position; mUp = normal;');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying vec3 mAt, mUp; uniform sampler2D s0, b0, s1, b1, s2, b2, s3, b3; uniform vec4 way; uniform float snowy, wetness, high, coasted; uniform mat3 normalMatrix;
        float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float nn(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + 1.), f.x), f.y); }
        // Aynı resim iki ayrı boyda ve açıda karışır: yinelendiği uzaktan belli olmaz.
        vec4 two(sampler2D t, vec2 p, float k) { return mix(texture2D(t, p), texture2D(t, mat2(.8, .6, -.6, .8) * p * .31 + .37), k); }
        void main() {`)
        .replace('#include <map_fragment>', `vec3 up = normalize(mUp); vec2 p = mAt.xz; float broad = nn(p * .06) * .6 + nn(p * .21) * .4, k = smoothstep(.3, .7, nn(p * .13 + 7.)), steep = smoothstep(.80, .66, up.y + (broad - .5) * .18);
          vec4 a = two(s0, p / 3., k); a.rgb *= a.rgb; vec2 bump = two(b0, p / 3., k).xy - .5; a.rgb *= .78 + .5 * broad;
          vec3 w = pow(abs(up), vec3(5.)); w /= w.x + w.y + w.z; float big = mix(7., 42., smoothstep(60., 400., length(p)));
          if (steep > .01) { vec4 r = two(s1, mAt.zy / big, k) * w.x + two(s1, mAt.xz / big, k) * w.y + two(s1, mAt.xy / big, k) * w.z; r.rgb *= r.rgb; a = mix(a, r, steep); bump = mix(bump, two(b1, mAt.xy / big, k).xy - .5, steep); }
          if (way.w > 0.) { float off = abs(mix(p.y, p.x, way.x) - way.y) + (nn(p * 1.7) - .5) * .5 + (nn(p * .4) - .5) * .5, on = smoothstep(way.z + .25, way.z - .25, off); vec4 r = texture2D(s2, p / 2.); r.rgb *= r.rgb; a = mix(a, r, on); bump = mix(bump, texture2D(b2, p / 2.).xy - .5, on); }
          if (coasted > 0.) { float on = smoothstep(.55, .12, mAt.y + (broad - .5) * .3) * smoothstep(9., 2., p.y) * smoothstep(.3, .0, mAt.y - .0 * p.x); vec4 r = two(s3, p / 3., k); r.rgb *= r.rgb * (.78 + .5 * broad); float soaked = smoothstep(.16, -.05, mAt.y); r.rgb *= 1. - .45 * soaked; r.a *= 1. - .5 * soaked; a = mix(a, r, on); bump = mix(bump, texture2D(b3, p / 3.).xy - .5, on); }
          float white = max(snowy * smoothstep(.55, .75, up.y + (broad - .5) * .25), smoothstep(high * .75, high * 1.25, mAt.y + (broad - .5) * 90.) * smoothstep(.45, .7, up.y)); a = mix(a, vec4(vec3(.80, .85, .92) * (.92 + .1 * broad), .7), white); bump *= 1. - .6 * white;
          float pool = wetness * smoothstep(70., 30., length(p)) * smoothstep(.52, .40, broad + bump.x * .2) * smoothstep(.97, .995, up.y); a.rgb *= 1. - .4 * wetness; a.a = mix(a.a * (1. - .35 * wetness), .04, pool); bump *= 1. - pool;
          diffuseColor.rgb = a.rgb;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(a.a, .04, 1.);')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + normalMatrix * vec3(bump.x, 0., bump.y) * 2.4);');
    };
    const mesh = new THREE.Mesh(shape, material);
    mesh.receiveShadow = mesh.castShadow = true;
    mesh.frustumCulled = false;
    Object.assign(this, { own, names });
    return mesh;
  }

  water() {
    const shape = this.net(3, 3800, grade.level ? 260 : 130, grade.level ? 300 : 160, () => 0), deep = [], at = shape.getAttribute('position');
    for (let i = 0; i < at.count; i++) deep.push(-LAKE - this.height(at.getX(i), at.getZ(i)));
    shape.setAttribute('deep', new THREE.Float32BufferAttribute(deep, 1));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: at.count * 3 }, (_, i) => Number(i % 3 === 1)), 3));
    const own = { time: { value: 0 }, calm: { value: this.wide ? 1 : 0.28 }, ripple: { value: null }, origin: { value: new THREE.Vector3() } };
    const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.07, transparent: true });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, own);
      shader.vertexShader = shader.vertexShader.replace('void main() {', `attribute float deep; uniform float time, calm; varying vec3 wAt; varying float wDeep, wTop; varying vec2 wTilt;
        void main() { vec3 w = position; vec2 tilt = vec2(0.); float y = 0., flat_ = exp(-length(position - cameraPosition) * .006); ${WAVES.map(([a, b, len, high]) => `{ float q = ${(6.2831853 / len).toFixed(4)}, s = (${a.toFixed(2)} * w.x + ${b.toFixed(2)} * w.z) * q + time * ${Math.sqrt(61.6 / len).toFixed(4)}; y += sin(s) * ${high.toFixed(3)}; tilt += vec2(${a.toFixed(2)}, ${b.toFixed(2)}) * cos(s) * q * ${high.toFixed(3)}; }`).join(' ')}
        y *= calm * flat_; tilt *= calm * flat_; wAt = vec3(w.x, y - ${LAKE}, w.z); wDeep = deep; wTop = y; wTilt = tilt;`)
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position.x, y - ${LAKE}, position.z);`);
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', `varying vec3 wAt; varying float wDeep, wTop; varying vec2 wTilt; uniform sampler2D ripple; uniform float time, calm; uniform mat3 normalMatrix; void main() {`)
        .replace('#include <map_fragment>', `vec2 p = wAt.xz; float off = length(vViewPosition), fine = exp(-off * .012); vec2 t = (texture2D(ripple, p * .31 + time * vec2(.021, .013)).xy + texture2D(ripple, p * .117 - time * vec2(.011, -.017)).xy + texture2D(ripple, mat2(.6, .8, -.8, .6) * p * .043 + time * .006).xy - 1.5) * mix(.35, 1.15, calm);
          vec2 tilt = wTilt - t * mix(.35, 1., fine) * 1.1; float depth = max(0., wDeep + wTop), murk = 1. - exp(-depth * 1.5);
          float lace = texture2D(ripple, p * .27 + t * .25 + time * .012).z * texture2D(ripple, p * 1.1 - t * .2 - time * .02).z * 5.5, web = smoothstep(.72, 1.15, lace), foam = max(smoothstep(.30, .0, depth) * smoothstep(-.02, .04, depth) * (.35 + .65 * web), smoothstep(.24, .42, wTop) * web * step(.9, calm) * .8);
          diffuseColor = vec4(mix(vec3(.045, .19, .19), vec3(.006, .035, .052), smoothstep(.0, 7., depth)), mix(.25, .985, murk)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .84, .86), clamp(foam, 0., 1.)); diffuseColor.a = max(diffuseColor.a, foam * .9) * smoothstep(-.03, .03, depth);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.055 + .16 * (1. - fine), .9, clamp(foam, 0., 1.));')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normalMatrix * normalize(vec3(-tilt.x, 1., -tilt.y))); float toEye = dot(normal, normalize(vViewPosition)); if (toEye < .06) normal = normalize(normal + normalize(vViewPosition) * (.06 - toEye));');
    };
    const mesh = new THREE.Mesh(shape, material);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = 0.5;
    this.wavy = own;
    return mesh;
  }

  /** Yükseklikler ve çimensiz yerler; çimen gölgelendiricisi ikisini de buradan okur. */
  chart(feet) {
    const data = (this.map ??= new Float32Array(CELLS * CELLS * 2)), first = !this.charted;
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
      const x = ((i + 0.5) / CELLS - 0.5) * AREA, z = ((j + 0.5) / CELLS - 0.5) * AREA, k = (j * CELLS + i) * 2;
      if (first) data[k] = this.height(x, z);
      let free = 1;
      if (this.road) free *= smooth(this.road.wide / 2, this.road.wide / 2 + 1, Math.abs((this.road.along === 'x' ? z : x) - this.road.at));
      if (this.shore !== null) free *= smooth(7, 15, this.coast(x, z));
      for (const [fx, fz, w, d, turn] of feet) { const a = x - fx, b = z - fz, c = Math.cos(turn), s = Math.sin(turn), e = Math.max(Math.abs(a * c - b * s) - w, Math.abs(a * s + b * c) - d); free *= smooth(-0.3, 0.7, e); }
      data[k + 1] = free;
    }
    this.charted ??= new THREE.DataTexture(data, CELLS, CELLS, THREE.RGFormat, THREE.FloatType);
    this.charted.minFilter = this.charted.magFilter = THREE.LinearFilter;
    this.charted.needsUpdate = true;
    return this.charted;
  }

  blades(count) {
    const shape = new THREE.InstancedBufferGeometry(), random = randomFrom(this.seed + 11), rows = 4, at = [], index = [], size = 26;
    for (let i = 0; i <= rows; i++) { const t = i / rows; if (i < rows) at.push(-1, t, 0, 1, t, 0); else at.push(0, 1, 0); }
    for (let i = 0; i < rows - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    index.push(rows * 2 - 2, rows * 2 - 1, rows * 2);
    shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(at.map((_, i) => Number(i % 3 === 1)), 3));
    shape.setIndex(index);
    shape.setAttribute('seat', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => random()), 4));
    shape.instanceCount = count;
    const own = { time: { value: 0 }, wind: { value: 1 }, chart: { value: null }, middle: { value: new THREE.Vector2() }, sunny: { value: new THREE.Vector3() } };
    const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.78 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, own);
      shader.vertexShader = shader.vertexShader.replace('void main() {', `attribute vec4 seat; uniform sampler2D chart; uniform vec2 middle; varying float gUp; varying vec3 gTone; ${TOOLS_WIND}
        void main() { float span = ${size}.; vec2 home = (seat.xy - .5) * span; home += floor((middle - home) / span + .5) * span; vec2 info = texture2D(chart, home / ${AREA}. + .5).rg;
        float away = length(home - middle) / (span * .5), patchy = gn(home * .35), high = (.09 + .20 * seat.z * seat.z + .15 * patchy) * info.g * smoothstep(1., .72, away) * smoothstep(-.05, .3, info.r + .3), turn = seat.w * 6.2831853, t = position.y; vec2 face = vec2(cos(turn), sin(turn));
        vec2 lean = vec2(-face.y, face.x) * (.25 + .5 * fract(seat.z * 7.3)) + gust(vec3(home.x, 0., home.y)) * .55; vec3 blade = vec3(home.x, info.r, home.y); blade.xz += face * position.x * .0052 * (1. - t * .55) * (high > .01 ? 1. : 0.) + lean * high * t * t; blade.y += high * t * (1. - .28 * t * dot(lean, lean));
        gUp = t; gTone = mix(mix(vec3(.14, .20, .045), vec3(.25, .31, .08), seat.z), vec3(.44, .39, .18), step(.9, fract(seat.w * 13.7)) * .8 + .25 * (1. - patchy));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = blade;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(face.x * position.x * .5 - lean.x * .3, 1., face.y * position.x * .5 - lean.y * .3));');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying float gUp; varying vec3 gTone; uniform vec3 sunny; void main() {')
        .replace('#include <map_fragment>', 'diffuseColor.rgb = gTone * mix(.28, 1.1, gUp);')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
        .replace('#include <opaque_fragment>', 'outgoingLight += gTone * gUp * reflectedLight.directDiffuse * 1.6 * pow(max(0., dot(normalize(-vViewPosition), sunny)), 3.);\n#include <opaque_fragment>');
    };
    const mesh = new THREE.Mesh(shape, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    this.lawn = own;
    return mesh;
  }

  refresh(world, eye, time) {
    const feet = world.bodies.flatMap((body) => (body.foot && body.object.visible ? [[body.x, body.z, body.foot[0] * body.wide, body.foot[1] * body.wide, body.spin * (Math.PI / 180)]] : [])), key = feet.map((one) => one.map((n) => n.toFixed(1))).join(';');
    if (this.own) {
      this.names.forEach((name, i) => { const { skin, bump } = sheetOf(name); this.own[`s${i}`].value = skin; this.own[`b${i}`].value = bump; });
      this.own.wetness.value = Math.min(1, world.rain);
    }
    if (this.wavy) { this.wavy.time.value = time; this.wavy.ripple.value = sheetOf('ripple').bump; }
    if (this.lawn) {
      if (!this.charted || key !== this.feet) this.lawn.chart.value = this.chart(feet);
      const ahead = eye.getWorldDirection(new THREE.Vector3());
      this.lawn.middle.value.set(eye.position.x + ahead.x * 10, eye.position.z + ahead.z * 10);
      this.lawn.time.value = time;
      this.lawn.wind.value = world.wind;
      this.lawn.sunny.value.copy(world.pen.kept.get('heaven').way).transformDirection(eye.matrixWorldInverse);
    }
    this.feet = key;
    this.woods?.refresh(world, eye, time, feet);
  }
}
