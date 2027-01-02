// Gökyüzü: havanın ışığı dağıtması hesaplanır, bulutlar üç boyutlu gürültüden adım adım toplanır; güneş, ay ve yıldızlar eklenir.
import { grade } from './grade.js';
import { Pass } from './lens.js';

const RAD = Math.PI / 180;
/** Kilometre başına dağılma: mavi ışık kırmızıdan çok dağılır, ozon turuncuyu soğurur. */
const RAYLEIGH = [0.0058, 0.0135, 0.0331], OZONE = [0.00065, 0.00188, 0.000085], MIE = 0.004, LOW = 6360, TOP = 6460;

/** Işığın havadan geçince kalan payı; güneşin rengi buradan gelir. */
export function through(height, sunY, dust = 1) {
  const r = LOW + height, b = r * sunY, d = b * b - r * r + TOP * TOP, long = -b + Math.sqrt(Math.max(0, d)), ground = b * b - r * r + LOW * LOW;
  if (sunY < 0 && ground > 0) return [0, 0, 0];
  const sum = [0, 0, 0], step = long / 40;
  for (let i = 0; i < 40; i++) {
    const t = (i + 0.5) * step, h = Math.sqrt(r * r + t * t + 2 * r * sunY * t) - LOW, a = Math.exp(-h / 8), m = Math.exp(-h / 1.2), o = Math.max(0, 1 - Math.abs(h - 25) / 15);
    for (let c = 0; c < 3; c++) sum[c] += (RAYLEIGH[c] * a + MIE * dust * 1.1 * m + OZONE[c] * o) * step;
  }
  return sum.map((value) => Math.exp(-value));
}

const AIRLIGHT = `uniform vec3 sun; uniform float dust, night;
const vec3 RAY = vec3(${RAYLEIGH.join()}), OZ = vec3(${OZONE.join()});
float leave(vec3 p, vec3 d) { float b = dot(p, d); return -b + sqrt(max(0., b * b - dot(p, p) + ${TOP}. * ${TOP}.)); }
bool sinks(vec3 p, vec3 d) { float b = dot(p, d); return b < 0. && b * b - dot(p, p) + ${LOW}. * ${LOW}. > 0.; }
vec3 thick(float h) { return RAY * exp(-h / 8.) + ${MIE} * 1.1 * dust * exp(-h / 1.2) + OZ * max(0., 1. - abs(h - 25.) / 15.); }
void main() {
  float a = (at.x - .5) * 6.2831853, y = at.y * at.y, k = sqrt(max(0., 1. - y * y)); vec3 d = vec3(cos(a) * k, max(y, .0005), sin(a) * k), p = vec3(0., ${LOW}.15, 0.);
  float len = leave(p, d), t = 0., mu = dot(d, sun); vec3 lost = vec3(0.), sum = vec3(0.);
  float ray = .0597 * (1. + mu * mu), g = .78, mie = .1193 * ((1. - g * g) * (1. + mu * mu)) / ((2. + g * g) * pow(max(.0001, 1. + g * g - 2. * g * mu), 1.5));
  for (int i = 0; i < 28; i++) { float t1 = len * pow(float(i + 1) / 28., 2.2), ds = t1 - t; vec3 q = p + d * (t + ds * .5); t = t1; float h = length(q) - ${LOW}.;
    lost += thick(h) * ds; vec3 gone = vec3(0.); bool dark = sinks(q, sun); float ls = leave(q, sun) / 8.; for (int j = 0; j < 8; j++) gone += thick(length(q + sun * (float(j) + .5) * ls) - ${LOW}.) * ls;
    vec3 scatter = RAY * exp(-h / 8.); float m = ${MIE} * dust * exp(-h / 1.2), up = dot(normalize(q), sun);
    vec3 keep = exp(-lost); if (!dark) sum += keep * exp(-gone) * (scatter * ray + m * mie) * ds;
    // Birden çok kez dağılan ışık: güneş ufkun altındayken de göğü bir süre aydınlatır.
    sum += keep * exp(-gone * .35) * (scatter + m) * .021 * smoothstep(-.22, .25, up) * ds; }
  gl_FragColor = vec4(sum * 21. + night * mix(vec3(.009, .016, .032), vec3(.003, .006, .016), at.y), 1.);
}`;

const LUMP = `uniform float slice;
vec3 h3(vec3 p, float n) { p = mod(p, n); return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }
float cells(vec3 p, float n) { p *= n; vec3 i = floor(p), f = p - i; float d = 1.; for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) { vec3 o = vec3(x, y, z), v = o + h3(i + o, n) - f; d = min(d, dot(v, v)); } return 1. - sqrt(d); }
float g(vec3 i, vec3 f, vec3 o, float n) { return dot(h3(i + o, n) * 2. - 1., f - o); }
float waves(vec3 p, float n) { p *= n; vec3 i = floor(p), f = p - i, u = f * f * (3. - 2. * f); return .5 + .75 * mix(mix(mix(g(i, f, vec3(0), n), g(i, f, vec3(1, 0, 0), n), u.x), mix(g(i, f, vec3(0, 1, 0), n), g(i, f, vec3(1, 1, 0), n), u.x), u.y), mix(mix(g(i, f, vec3(0, 0, 1), n), g(i, f, vec3(1, 0, 1), n), u.x), mix(g(i, f, vec3(0, 1, 1), n), g(i, f, vec3(1), n), u.x), u.y), u.z); }
void main() { vec3 p = vec3(at, slice); float w = waves(p, 4.) * .55 + waves(p, 8.) * .3 + waves(p, 16.) * .15, c = cells(p, 4.) * .6 + cells(p, 8.) * .27 + cells(p, 16.) * .13;
  gl_FragColor = vec4(clamp((w - (1. - c) * .55) / .5, 0., 1.), cells(p, 6.) * .6 + cells(p, 12.) * .28 + cells(p, 24.) * .12, w, 1.); }`;

/** Bulutlar: 1,3 ile 3,4 km arasındaki katman. Dönen: ışıkları ve ardındakini ne kadar geçirdikleri. */
const CLOUDS = `uniform highp sampler3D lumps; uniform float cover, drift, gloom; uniform vec3 sunColor, skyColor;
float cloudy(vec3 p, float fine) { float h = (p.y - 1.3) / 2.1; if (h < 0. || h > 1.) return 0.; p.x += drift; float broad = texture(lumps, p * vec3(.021, 0., .021) + vec3(.3, .37, .1)).b, base = texture(lumps, p * vec3(.115, .16, .115)).r;
  float want = cover * (.62 + .76 * smoothstep(.34, .66, broad)), shape = base * smoothstep(0., .12, h) * smoothstep(1., mix(.25, .7, cover), h), d = clamp((shape - (1. - want)) / max(want, .05), 0., 1.);
  if (d > 0. && fine > 0.) d = clamp(d - (1. - texture(lumps, p * .62).g) * .42 * (1. - d), 0., 1.); return d; }
vec4 clouds(vec3 d, vec3 light, float jitter) {
  if (d.y < .012 || cover < .02) return vec4(0., 0., 0., 1.);
  float from = 1.3 / d.y, to = min(3.4 / d.y, from + 14.), fade = smoothstep(75., 18., from); if (fade <= 0.) return vec4(0., 0., 0., 1.);
  float step = (to - from) / float(STEPS), t = from + step * (.15 + .7 * jitter), clear = 1., mu = dot(d, light), phase = mix(.0796 * .51 / pow(1.49 - 1.4 * mu, 1.5), .11, .55) * 3.4; vec3 sum = vec3(0.);
  for (int i = 0; i < STEPS && clear > .02; i++, t += step) { vec3 p = d * t; float n = cloudy(p, 1.); if (n <= .002) continue;
    float deep = 0.; for (int j = 1; j < 5; j++) deep += cloudy(p + light * (.09 * float(j * j)), 0.) * .09 * float(2 * j - 1);
    float h = (p.y - 1.3) / 2.1, lost = n * 9. * step; vec3 lit = sunColor * (exp(-deep * 7.5) * .9 + exp(-deep * 1.6) * .28) * (1. - .7 * exp(-n * 14.)) * phase * 2.4 + skyColor * (.55 + .6 * h) * (1. - gloom * .45);
    float stay = exp(-lost); sum += clear * (1. - stay) * lit; clear *= stay; }
  return vec4(sum * fade, mix(1., clear, fade)); }`;
const SPRAY = 'float spray(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }';
const PANORAMA = `${CLOUDS}\n${SPRAY} uniform vec3 light; void main() { float a = (at.x - .5) * 6.2831853, y = at.y * at.y, k = sqrt(max(0., 1. - y * y)); gl_FragColor = clouds(vec3(cos(a) * k, y, sin(a) * k), light, spray(gl_FragCoord.xy)); }`;

/** Kameranın gördüğü bulutlar, yarım boyda; gök çizilirken komşu noktalarla yumuşatılır. */
const VEIL = `${CLOUDS}\n${SPRAY} uniform vec3 light; uniform mat4 back, turned; void main() { vec4 p = back * vec4(at * 2. - 1., 1., 1.); gl_FragColor = clouds(normalize(mat3(turned) * p.xyz), light, spray(gl_FragCoord.xy)); }`;

const DOME = `varying vec3 way; uniform sampler2D heaven, panorama; uniform vec3 sun, moon, light, soil, disk; uniform float night, time, gleam, grey;
#ifdef LIVE
uniform sampler2D veils; uniform vec2 grid; uniform float live;
#endif
float h1(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() { vec3 d = normalize(way); vec2 p = vec2(atan(d.z, d.x) * .15915494 + .5, sqrt(max(d.y, .0001)));
  vec3 c = textureLod(heaven, p, 0.).rgb; c = mix(c, vec3(dot(c, vec3(.3, .4, .3))), grey); float clear = 1.; vec3 veil = vec3(0.);
  if (d.y > .0) { vec4 k = textureLod(panorama, p, 0.);
#ifdef LIVE
  if (live > 0.) { vec2 q = gl_FragCoord.xy * grid; k = vec4(0.); for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) k += textureLod(veils, q + vec2(i, j) * grid * 2., 0.); k /= 9.; }
#endif
  veil = k.rgb; clear = k.a; }
  if (night > 0. && d.y > 0.) { vec3 q = d * 170., i = floor(q), f = fract(q) - .5; float n = h1(i), s = step(.9945, n) * smoothstep(.32, .0, length(f - (vec3(h1(i + 3.), h1(i + 7.), h1(i + 11.)) - .5) * .4)); c += night * s * (.25 + 1.8 * pow(h1(i + 19.), 6.)) * mix(vec3(.75, .85, 1.), vec3(1., .86, .7), h1(i + 5.)) * (.8 + .2 * sin(time * 3. + n * 900.)) * smoothstep(.0, .2, d.y) * .55;
    float m = dot(d, moon); if (m > .9997) { vec3 r = normalize(cross(moon, vec3(0., 1., 0.))), u = cross(r, moon); vec2 o = vec2(dot(d, r), dot(d, u)) / .0245; float far = length(o); if (far < 1.) c += gleam * smoothstep(1., .96, far) * vec3(1.5, 1.45, 1.35) * (.72 + .28 * sin(o.x * 5. + sin(o.y * 7.)) * sin(o.y * 4. + 1.)); } c += gleam * vec3(.10, .13, .19) * pow(max(0., m), 220.); }
  float s = dot(d, sun); c += disk * smoothstep(.99988, .99994, s) * 60. + disk * (.35 * pow(max(s, 0.), 900.) + .05 * pow(max(s, 0.), 60.));
  c = c * clear + veil; if (d.y < 0.) c = mix(textureLod(heaven, vec2(p.x, .05), 0.).rgb, soil, smoothstep(0., -.06, d.y));
  gl_FragColor = vec4(c, 1.); }`;

/** Günün saatinden güneşin ve ayın yönü. Güneş sağdan (+x) doğar, öğlen bakanın arkasındadır, soldan batar; `turn` bunu döndürür. */
export function sunAt(hour, turn = 0) {
  const way = ((hour - 6) / 12) * Math.PI, lift = Math.sin(way) * 58 * RAD, round = way + turn * RAD;
  return new THREE.Vector3(Math.cos(round) * Math.cos(lift), Math.sin(lift), Math.sin(round) * Math.cos(lift)).normalize();
}

export class Heaven {
  constructor(gl) {
    const float = { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping }, wide = grade.clouds ? 768 : grade.level ? 2048 : 1024;
    this.air = new THREE.WebGLRenderTarget(256, 128, float);
    this.panorama = new THREE.WebGLRenderTarget(wide, wide / 2, float);
    this.lumps = new THREE.WebGL3DRenderTarget(64, 64, 64, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    Object.assign(this.lumps.texture, { wrapR: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const fill = new Pass(LUMP, { slice: 0 });
    for (let i = 0; i < 64; i++) {
      fill.uniforms.slice.value = (i + 0.5) / 64;
      const { needsUpdate } = gl.shadowMap;
      gl.shadowMap.needsUpdate = false;
      gl.setRenderTarget(this.lumps, i);
      gl.render(fill.mesh, Pass.eye);
      gl.shadowMap.needsUpdate = needsUpdate;
    }
    fill.dispose();
    const shared = { sun: { value: new THREE.Vector3() }, moon: { value: new THREE.Vector3() }, light: { value: new THREE.Vector3(0, 1, 0) }, cover: { value: 0 }, drift: { value: 0 }, gloom: { value: 0 }, sunColor: { value: new THREE.Color() }, skyColor: { value: new THREE.Color() }, lumps: { value: this.lumps.texture } };
    Object.assign(this, { shared, state: '', sunlight: new THREE.Color(), level: grade.level });
    this.haze = new Pass(AIRLIGHT, { sun: new THREE.Vector3(), dust: 1, night: 0 });
    this.sheet = new Pass(PANORAMA, {}, { STEPS: 44 });
    Object.assign(this.sheet.uniforms, shared);
    const own = { heaven: { value: this.air.texture }, panorama: { value: this.panorama.texture }, soil: { value: new THREE.Color(0.1, 0.1, 0.1) }, disk: { value: new THREE.Color() }, night: { value: 0 }, gleam: { value: 1 }, grey: { value: 0 }, time: { value: 0 }, ...shared };
    this.own = own;
    this.shared = shared;
    Object.assign(own, { veils: { value: null }, grid: { value: new THREE.Vector2() }, live: { value: 0 } });
    const dome = (defines) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({ uniforms: own, defines, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, fragmentShader: DOME,
        vertexShader: 'varying vec3 way; void main() { way = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }' }));
      mesh.frustumCulled = false;
      mesh.renderOrder = -10;
      return mesh;
    };
    this.dome = dome(grade.clouds ? { LIVE: 1 } : {});
    this.still = new THREE.Scene();
    this.still.add(dome({}));
    this.maker = new THREE.PMREMGenerator(gl);
  }

  /** Göğü bu ana getirir; yeniden pişirdiyse `true` döner. */
  update(gl, { hour, turn, cover, dust, gloom, soil, time, wind }) {
    const { shared, own } = this, sun = sunAt(hour, turn), moon = sunAt(hour + 12, turn), dim = 0.05 + 0.95 * THREE.MathUtils.smoothstep(sun.y, -0.12, 0.3), night = THREE.MathUtils.smoothstep(-sun.y, 0.03, 0.24), day = THREE.MathUtils.smoothstep(sun.y, -0.035, 0.03);
    moon.y = Math.abs(moon.y) * 0.75 + 0.12;
    moon.normalize();
    const left = through(0.1, Math.max(sun.y, 0.004), dust), veil = 1 - gloom * 0.93, sunny = new THREE.Color(...left).multiplyScalar(3.9 * day), moonlit = new THREE.Color(0.52, 0.68, 1).multiplyScalar(0.24 * night);
    this.sunlight.copy(sunny).add(moonlit).multiplyScalar(veil);
    this.way = day > 0.02 ? sun : moon;
    this.night = night;
    this.sun = sun;
    shared.sun.value.copy(sun);
    shared.moon.value.copy(moon);
    shared.light.value.copy(this.way);
    Object.assign(shared.cover, { value: Math.min(1, cover) });
    shared.gloom.value = gloom;
    shared.drift.value = time * wind * 0.006;
    shared.sunColor.value.copy(sunny).add(moonlit).multiplyScalar(1 - gloom * 0.72);
    own.disk.value.copy(sunny).multiplyScalar(veil * veil);
    own.grey.value = gloom * 0.9;
    own.night.value = night * (1 - gloom);
    own.gleam.value = night * (1 - gloom);
    own.time.value = time;
    // Yerden yansıyan ışık: toprağın rengi, üstüne düşen kadar parlar.
    own.soil.value.copy(soil).multiply(new THREE.Color(0.9, 1, 1.15).multiplyScalar(1.1 * dim + 0.03 * night).add(this.sunlight.clone().multiplyScalar(Math.max(0, this.way.y) * 0.32)));
    const state = [hour.toFixed(2), turn, cover.toFixed(2), dust.toFixed(2), gloom.toFixed(2), soil.getHexString()].join();
    if (state === this.state) return false;
    this.state = state;
    this.haze.draw(gl, this.air, { sun, dust, night });
    // Bulutların alttan aldığı ışık göğün ortalamasıdır.
    const over = Math.max(0, sun.y);
    shared.skyColor.value.setRGB(0.36 + 0.1 * (1 - over), 0.46, 0.62).multiplyScalar(0.62 * dim).add(new THREE.Color(0.012, 0.018, 0.03).multiplyScalar(night));
    this.sheet.draw(gl, this.panorama);
    return true;
  }

  /** Bulutları kameranın gözünden çizer; `null` verilirse gök hazır resme döner. */
  veil(gl, eye, wide = 0, high = 0) {
    const { own } = this;
    if (!grade.clouds || !own.live) return;
    own.live.value = eye && this.shared.cover.value > 0.02 ? 1 : 0;
    if (!own.live.value) return;
    this.thin ??= new Pass(VEIL, { back: new THREE.Matrix4(), turned: new THREE.Matrix4() }, { STEPS: 40 });
    Object.assign(this.thin.uniforms, this.shared);
    if (!this.veils) { this.veils = new THREE.WebGLRenderTarget(wide >> 1, high >> 1, { type: THREE.HalfFloatType, depthBuffer: false }); own.veils.value = this.veils.texture; own.grid.value.set(1 / wide, 1 / high); }
    this.thin.uniforms.back.value.copy(eye.projectionMatrixInverse);
    this.thin.uniforms.turned.value.copy(eye.matrixWorld);
    this.thin.draw(gl, this.veils);
  }

  /** Cisimleri aydınlatan çevre: göğün kendisi. */
  surround(gl) {
    const old = this.around;
    this.around = this.maker.fromScene(this.still, 0, 0.1, 10);
    old?.dispose();
    return this.around.texture;
  }
}
