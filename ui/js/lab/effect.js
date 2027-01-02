// Ateş, duman, buhar, kıvılcım, toz, yaprak, yağmur, kar ve lambalar. Tanecikler ekran kartında uçar.
import { randomFrom } from '../random.js';
import { TINT } from './draw.js';
import { grade } from './grade.js';
import { Body } from './space.js';

const NOISE = `float ph(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float pn(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(ph(i), ph(i + vec2(1, 0)), f.x), mix(ph(i + vec2(0, 1)), ph(i + 1.), f.x), f.y); } float pf(vec2 p) { return pn(p) * .5 + pn(p * 2.1 + 3.) * .3 + pn(p * 4.3 + 7.) * .2; }`;

/**
 * Türler. `many` tane, `life` saniye; `move`: taneciğin yeri (spot) ve boyu (wide), t ömrün geçen payı, seat dört rastgele sayı;
 * `look`: resmin rengi (c) ve saydamlığı (a), p -1..1 arası yer.
 */
const KINDS = {
  fire: { many: 34, life: 0.95, glow: 1, move: 'spot = vec3((seat.y - .5) * .62, 0., (seat.z - .5) * .62) * (1. - t * .75); spot.y = t * (1.05 + .5 * seat.w) - .04; spot.x += sin(time * 7. + seat.w * 20.) * .07 * t + blow.x * t * t * .25; wide = mix(.34, .09, t) * (.75 + .6 * seat.w);',
    look: 'float n = pf(vec2(p.x * 1.6 + seat4.w * 9., p.y * 1.1 - time * 2.6 + seat4.y * 7.)), d = length(p * vec2(1.15, .8)); a = smoothstep(.95, .15, d + n * .75 * (.5 + age)) * smoothstep(0., .12, age) * (1. - age * age); c = mix(vec3(1., .30, .045), vec3(1., .72, .26), a * (1.1 - age)) * (1.1 + 2.6 * a) * 1.5;' },
  smoke: { many: 40, life: 6.5, move: 'spot = vec3((seat.y - .5) * .3, 0., (seat.z - .5) * .3); spot.y = t * (3.6 + seat.w); float w = t * 3. + seat.w * 6.; spot.xz += vec2(sin(w), cos(w * 1.3)) * .35 * t + blow.xy * t * t * 2.2; wide = mix(.22, 1.35, sqrt(t)) * (.8 + .5 * seat.w);',
    look: 'float n = pf(p * 1.5 + seat4.yz * 11. + age * .8), d = length(p); a = smoothstep(.95, .1, d + (n - .45) * 1.1) * smoothstep(0., .08, age) * pow(1. - age, 1.4) * .34; c = tint * light * (.7 + .55 * n + .2 * p.y);' },
  steam: { many: 26, life: 2.6, move: 'spot = vec3((seat.y - .5) * .25, 0., (seat.z - .5) * .25); spot.y = t * (1.1 + .5 * seat.w); spot.xz += vec2(sin(t * 4. + seat.w * 6.), cos(t * 3. + seat.w * 9.)) * .1 * t + blow.xy * t * t * .5; wide = mix(.08, .42, t) * (.8 + .5 * seat.w);',
    look: 'float n = pf(p * 1.4 + seat4.yz * 11. + age), d = length(p); a = smoothstep(.95, .1, d + (n - .4)) * smoothstep(0., .15, age) * pow(1. - age, 1.5) * .22; c = tint * light * 1.1;' },
  sparks: { many: 60, life: 1.8, glow: 1, move: 'float w = seat.w * 40. + t * 6.; spot = vec3((seat.y - .5) * .5, t * (2.2 + 1.6 * seat.w), (seat.z - .5) * .5) * vec3(1. + t * 1.6, 1., 1. + t * 1.6) + vec3(sin(w), 0., cos(w)) * .14 * t; spot.xz += blow.xy * t * .9; wide = .011 * (1. - t * .6);',
    look: 'a = smoothstep(1., .2, length(p)) * (1. - age) * step(.35, seat4.x); c = vec3(1., .42, .1) * 7.;' },
  dust: { many: 260, life: 16, move: 'spot = (seat.yzw - .5) * vec3(1., 1., 1.) + vec3(sin(t * 6.28 + seat.x * 30.), sin(t * 12.56 + seat.y * 30.) * .5, cos(t * 6.28 + seat.z * 30.)) * .05; wide = .0011 + .0016 * seat.x;',
    look: 'a = smoothstep(1., .1, length(p)) * sin(age * 3.14159) * .55; c = tint * light * 1.6;' },
  leaves: { many: 110, life: 7, move: 'spot = vec3(seat.y - .5, 1. - t, seat.z - .5); float w = time * (1.2 + seat.w) + seat.w * 30.; spot.xz += vec2(sin(w), cos(w * .8)) * .05 + blow.xy * t * .2; wide = .045 * (.7 + .6 * seat.w); tip = abs(cos(w * 1.7)) * .8 + .2;',
    look: 'float d = length(vec2(p.x * (1.5 + p.y * .6), p.y)); a = smoothstep(1., .9, d) * smoothstep(0., .05, age) * smoothstep(1., .97, age); c = tint * light * (.75 + .5 * seat4.w) * (.8 + .25 * step(abs(p.x), .06));' },
};

const WEATHER = {
  rain: { many: 5200, box: [22, 15, 22], move: 'float fall = 9. + 2. * seat.w; spot = vec3(seat.x, seat.y - time * fall / box.y, seat.z); way = normalize(vec3(blow.x * .9, -fall, blow.y * .9)); spot.xz += blow.xy * time * .9 / box.xz; wide = .0042; tall = .5;', look: 'a = (1. - abs(p.x)) * (1. - p.y * p.y) * .34; c = light * 2.2;' },
  snow: { many: 5200, box: [17, 12, 17], move: 'float w = time * (.6 + seat.w) + seat.w * 40.; spot = vec3(seat.x + sin(w) * .02, seat.y - time * (.9 + .5 * seat.w) / box.y, seat.z + cos(w * .9) * .02); spot.xz += blow.xy * time * .55 / box.xz; wide = .009 + .017 * seat.w; tall = wide;', look: 'a = smoothstep(1., .25, length(p)) * .95; c = light * 2.;' },
};

function quads(count, seed) {
  const shape = new THREE.InstancedBufferGeometry(), random = randomFrom(seed);
  shape.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
  shape.setIndex([0, 1, 2, 1, 3, 2]);
  shape.setAttribute('seat', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => random()), 4));
  shape.instanceCount = count;
  return shape;
}

const own = (tint, more = {}) => ({ time: { value: 0 }, blow: { value: new THREE.Vector2() }, light: { value: new THREE.Color(1, 1, 1) }, tint: { value: new THREE.Color(tint) }, faint: { value: 1 }, ...more });
const cloth = (uniforms, vertex, look, glow) => Object.assign(new THREE.ShaderMaterial({
  uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
  vertexShader: `attribute vec4 seat; uniform float time, life, size, since; uniform vec2 blow; uniform vec3 box; varying vec2 p; varying float age; varying vec4 seat4; void main() { p = position.xy; seat4 = seat; ${vertex} }`,
  fragmentShader: `uniform float time, faint; uniform vec3 tint, light; varying vec2 p; varying float age; varying vec4 seat4; ${NOISE} void main() { vec3 c = vec3(1.); float a = 0.; ${look} a *= faint; a = clamp(a, 0., 1.); if (a < .002) discard; gl_FragColor = vec4(c, a); }`,
}), { userData: { clear: true, solid: 1 } });

/** Havanın rüzgârı ve ışığı taneciklere geçer. */
function weathered(uniforms, space, time) {
  uniforms.time.value = time;
  const wind = space?.wind ?? 0;
  uniforms.blow.value.set(wind * (0.7 + 0.3 * Math.sin(time * 0.7)), wind * 0.25);
  // Gün batımının kızıllığı taneciklere yarı yarıya geçer; yoksa kor gibi görünürlerdi.
  if (space?.veil) { const { r, g, b } = space.veil, grey = r * 0.3 + g * 0.6 + b * 0.1; uniforms.light.value.setRGB((r + grey) / 2, (g + grey) / 2, (b + grey) / 2); }
}

/** Etki: 'fire', 'smoke', 'steam', 'sparks', 'dust' ve 'leaves'. `size` boyudur (metre); `power` 0–1 gücüdür ve `tween` ile oynar. */
export class Effect extends Body {
  constructor(kind = 'fire', { size = 1, power = 1, tint, seed = 1, light = 1, ...more } = {}) {
    if (!KINDS[kind]) throw new Error(`Effect: there is no "${kind}"; use ${Object.keys(KINDS).join(', ')}`);
    super({ r: size / 2, power, ...more });
    Object.assign(this, { kind, size });
    const { many, life, glow = 0, move, look } = KINDS[kind], ample = kind === 'dust' || kind === 'leaves' ? size : 1;
    this.own = own(tint ?? { smoke: '#8d8a86', steam: '#f2f5f7', dust: '#fff3dc', leaves: '#b5652a' }[kind] ?? '#ffffff', { life: { value: life }, size: { value: size }, box: { value: new THREE.Vector3() } });
    this.raise = () => {
      const material = cloth(this.own, `float t = fract(time / life + seat.x), wide = .1, tip = 1.; vec3 spot = vec3(0.); age = t; ${move}
        ${ample === 1 ? 'spot *= size; wide *= size;' : 'spot *= size;'} vec4 at = modelViewMatrix * vec4(spot, 1.); float turn = ${kind === 'fire' ? '(seat.w - .5) * .5' : 'seat.w * 6.28 + t * (seat.y - .5) * 2.'}; vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * (p * vec2(tip, 1.)); at.xy += q * wide * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * at;`, look, glow);
      const mesh = this.part(quads(Math.round(many * (kind === 'fire' ? 1 : 0.4 + 0.6 * grade.drops)), seed * 71 + 5), material, false);
      mesh.frustumCulled = false;
    };
    if (kind === 'fire' && light > 0) this.lamp = this.shine(light * size);
  }

  /** Ateşin ışığı. */
  shine(power) {
    const light = new THREE.PointLight(0xffa05a, 0, 0, 2);
    light.position.y = this.size * 0.55;
    light.userData.power = power;
    this.object.add(light);
    return light;
  }

  refresh() {
    super.refresh();
    const time = this.space?.time ?? 0;
    weathered(this.own, this.space, time);
    this.own.faint.value *= Math.max(0, Math.min(1, this.power));
    if (this.lamp) lit(this.lamp, this.lamp.userData.power * this.power * this.faint * (0.82 + 0.1 * Math.sin(time * 13 + this.x) + 0.08 * Math.sin(time * 23.7)), this.space);
  }
}

/** Bir kez olup bitenler: `t` başından beri geçen ömür payı. Türlerin adları `stage.burst` ile aynıdır. */
const ONCE = {
  dust: { many: 46, life: 1.7, tint: '#b9a88f', move: 'float w = seat.y * 6.2832, far = 1. - pow(1. - t, 3.); spot = vec3(cos(w) * far * (.35 + .55 * seat.z), .04 + far * .3 * seat.w, sin(w) * far * (.35 + .55 * seat.z)); wide = mix(.05, .3, far) * (.6 + .7 * seat.x);', look: 'float n = pf(p * 1.6 + seat4.yz * 11. + age); a = smoothstep(.95, .1, length(p) + (n - .45)) * pow(1. - age, 1.8) * .42; c = tint * light * (.9 + .4 * n);' },
  smoke: { many: 40, life: 3, tint: '#8d8a86', move: 'float w = seat.y * 6.2832, far = 1. - pow(1. - t, 2.); spot = vec3(cos(w) * far * .5 * seat.z, far * (.5 + 1.3 * seat.w), sin(w) * far * .5 * seat.z); wide = mix(.08, .5, far) * (.6 + .7 * seat.x);', look: 'float n = pf(p * 1.6 + seat4.yz * 11. + age); a = smoothstep(.95, .1, length(p) + (n - .45)) * pow(1. - age, 1.5) * .45; c = tint * light * (.8 + .5 * n);' },
  splash: { many: 240, life: 1.3, tint: '#e8f2f6', move: 'float w = seat.y * 6.2832, s = t * life, out = .35 + .9 * seat.z; spot = vec3(cos(w) * out * s, (2.1 + 1.9 * seat.w * (1.3 - seat.z)) * s - 4.9 * s * s, sin(w) * out * s); wide = mix(.012, .05, seat.x * seat.x) * (1. - .5 * t);', look: 'a = smoothstep(1., .3, length(p)) * (1. - age * age) * .8; c = tint * light * 1.9;' },
  bubbles: { many: 50, life: 2.2, tint: '#dff3fa', move: 'float w = seat.y * 6.2832 + t * 4.; spot = vec3(cos(w) * .22 * seat.z, t * (.6 + .8 * seat.w), sin(w) * .22 * seat.z); wide = .012 + .035 * seat.x;', look: 'float d = length(p); a = (smoothstep(1., .9, d) * smoothstep(.6, .95, d) + smoothstep(.3, .1, length(p - vec2(-.35, .4)))) * (1. - age) * .8; c = tint * light * 1.8;' },
  sparks: { many: 90, life: 0.9, glow: 1, tint: '#ffffff', move: 'float w = seat.y * 6.2832, s = t * life; spot = vec3(cos(w) * seat.z * 2.4 * s, (.6 + 2.6 * seat.w) * s - 4.9 * s * s, sin(w) * seat.z * 2.4 * s); wide = .011 * (1. - t * .6);', look: 'a = smoothstep(1., .2, length(p)) * (1. - age); c = vec3(1., .5, .15) * 8.;' },
  leaves: { many: 40, life: 2.6, tint: '#a8642f', move: 'float w = seat.y * 6.2832, far = 1. - pow(1. - t, 2.); spot = vec3(cos(w) * far * (.3 + seat.z), .1 + .9 * seat.w * sin(3.1416 * min(1., t * 1.1)), sin(w) * far * (.3 + seat.z)); wide = .045 * (.7 + .6 * seat.x); tip = abs(cos(w * 9. + t * 9.)) * .8 + .2;', look: 'float d = length(vec2(p.x * (1.5 + p.y * .6), p.y)); a = smoothstep(1., .9, d) * smoothstep(1., .85, age); c = tint * light * (.75 + .5 * seat4.w);' },
};

export class Puff extends Body {
  constructor(kind, { size = 1, tint, ...more } = {}) {
    const { many, life, glow, tint: plain, move, look } = ONCE[kind] ?? {};
    if (!many) throw new Error(`stage.burst: there is no "${kind}"; use ${Object.keys(ONCE).join(', ')}`);
    super({ r: 0.2, rail: true, ...more });
    Object.assign(this, { life, since: 0 });
    this.own = own(tint ? String(TINT[tint] ?? tint) : plain, { life: { value: life }, size: { value: size }, since: { value: 0 }, box: { value: new THREE.Vector3() } });
    this.raise = () => {
      const material = cloth(this.own, `float t = since / life, wide = .1, tip = 1.; vec3 spot = vec3(0.); age = t; ${move} vec4 at = modelViewMatrix * vec4(spot * size, 1.); float turn = seat.w * 6.28 + t * (seat.y - .5) * 2.; vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * (p * vec2(tip, 1.)); at.xy += q * wide * size * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * at;`, look, glow);
      const mesh = this.part(quads(many, Math.round(this.x * 97 + this.z * 31) + 5), material, false);
      mesh.frustumCulled = false;
    };
  }

  get spent() { return this.since >= this.life; }

  step(dt) { this.since += dt; }

  refresh() {
    super.refresh();
    weathered(this.own, this.space, this.space?.time ?? 0);
    this.own.since.value = Math.min(this.life, this.since);
  }
}

/** Işığın gücünü ve gölgesini ayarlar; gölge yalnızca ilk iki lambada ve güçlü kartta açılır. */
function lit(light, power, space) {
  light.intensity = power * 5;
  const on = grade.level > 0 && !space?.pen?.slow && power > 0.01 && (space?.lamps ?? 9) < grade.level;
  if (on) space.lamps += 1;
  if (light.castShadow === on) return;
  light.castShadow = on;
  light.shadow.mapSize.set(1024, 1024);
  Object.assign(light.shadow, { bias: -0.002, normalBias: 0.03, radius: 3 });
  Object.assign(light.shadow.camera, { near: 0.12, far: 30 });
}

/** Lamba: görünmeyen bir noktadan yayılan ışık. `power` 1 bir oda lambasıdır ve `tween` ile oynar. */
export class Lamp extends Body {
  constructor({ power = 1, tint = '#ffc98a', bulb = 0, ...more } = {}) {
    super({ r: 0.1, power, tint, ...more });
    this.light = new THREE.PointLight(0xffffff, 0, 0, 2);
    this.object.add(this.light);
    if (bulb > 0) this.glass = this.part(new THREE.SphereGeometry(bulb, 24, 16), Object.assign(new THREE.MeshBasicMaterial(), { userData: { solid: 1 } }), false);
  }

  refresh() {
    super.refresh();
    this.light.color.set(this.tint);
    this.glass?.material.color.set(this.tint).multiplyScalar(0.3 + 6 * Math.max(0, this.power));
    lit(this.light, Math.max(0, this.power) * this.faint, this.space);
  }
}

/** Kameranın çevresinde dönüp duran yağmur ya da kar. */
export class Falling {
  constructor(kind) {
    const { many, box, move, look } = WEATHER[kind];
    this.kind = kind;
    this.own = own('#ffffff', { box: { value: new THREE.Vector3(...box) }, life: { value: 1 }, size: { value: 1 } });
    const material = cloth(this.own, `float wide = .01, tall = .01; vec3 spot, way = vec3(0., 1., 0.); age = 0.; ${move}
      vec3 mid = cameraPosition / box; spot = (fract(spot - mid + .5) - .5) * box + cameraPosition; vec3 eye = spot - cameraPosition; ${kind === 'rain' ? 'vec3 side = normalize(cross(way, eye)); spot += side * p.x * wide * max(1., length(eye) * .22) + way * p.y * tall * .5;' : ''}
      vec4 at = viewMatrix * vec4(spot, 1.); ${kind === 'snow' ? 'at.xy += p * wide;' : ''} if (length(eye) < .5) at.z = 9.; gl_Position = projectionMatrix * at;`, look, false);
    this.object = new THREE.Mesh(quads(Math.round(many * grade.drops), 77), material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 2;
  }

  refresh(space, time, power) {
    weathered(this.own, space, time);
    this.object.visible = power > 0.01;
    this.object.geometry.instanceCount = Math.round(WEATHER[this.kind].many * grade.drops * Math.min(1, power));
  }
}
