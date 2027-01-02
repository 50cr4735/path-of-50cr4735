// Film merceği: sahneyi geniş ışık aralığında çizer, sonra köşe gölgelerini, havayı, odağı, parıltıyı ve filmin tonunu ekler.
import { grade } from './grade.js';

const VERTEX = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/** Bütün ekranı kaplayan tek geçiş. */
export class Pass {
  constructor(fragment, uniforms = {}, defines = {}) {
    this.uniforms = Object.fromEntries(Object.entries(uniforms).map(([name, value]) => [name, { value }]));
    this.material = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: `varying vec2 at;\n${fragment}`, uniforms: this.uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });
    if (!Pass.sheet) {
      Pass.sheet = new THREE.BufferGeometry();
      Pass.sheet.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      Pass.sheet.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
      Pass.eye = new THREE.Camera();
    }
    this.mesh = new THREE.Mesh(Pass.sheet, this.material);
    this.mesh.frustumCulled = false;
  }

  draw(gl, target, values = {}) {
    for (const [name, value] of Object.entries(values)) this.uniforms[name].value = value;
    const { autoUpdate, needsUpdate } = gl.shadowMap;
    Object.assign(gl.shadowMap, { autoUpdate: false, needsUpdate: false });
    gl.setRenderTarget(target);
    gl.render(this.mesh, Pass.eye);
    Object.assign(gl.shadowMap, { autoUpdate, needsUpdate });
  }

  dispose() { this.material.dispose(); }
}

const SPOT = `uniform sampler2D deep; uniform mat4 back;
vec3 spot(vec2 p) { vec4 v = back * vec4(vec3(p, textureLod(deep, p, 0.).r) * 2. - 1., 1.); return v.xyz / v.w; }`;
const SPRAY = 'float spray(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }';

const AO = `${SPOT}\n${SPRAY}
uniform vec2 px; uniform float reach, focal;
void main() {
  vec3 p = spot(at); if (-p.z > 400.) { gl_FragColor = vec4(1.); return; }
  vec3 l = spot(at - vec2(px.x, 0.)), r = spot(at + vec2(px.x, 0.)), d = spot(at - vec2(0., px.y)), u = spot(at + vec2(0., px.y));
  vec3 a = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, b = abs(d.z - p.z) < abs(u.z - p.z) ? p - d : u - p, n = normalize(cross(a, b));
  float size = min(reach * focal / -p.z, .16), turn = spray(gl_FragCoord.xy) * 6.2831853, sum = 0.;
  if (size < px.y * 1.5) { gl_FragColor = vec4(1.); return; }
  for (int i = 0; i < TAPS; i++) {
    float k = (float(i) + .5) / float(TAPS), t = turn + float(i) * 2.3999632;
    vec3 v = spot(at + vec2(cos(t) * px.x / px.y, sin(t)) * size * k) - p; float far = dot(v, v);
    sum += max(0., dot(v, n) - .004 * -p.z - .01 * reach) / (far + .0004 * reach) * sqrt(far) * smoothstep(reach * reach, 0., far);
  }
  gl_FragColor = vec4(pow(clamp(1. - 2.1 * sum / float(TAPS), 0., 1.), 1.25));
}`;

/** Yarım boy resmi derinliği gözeterek yumuşatır: nesnenin gölgesi arkasına taşmaz. */
const SOFT = `${SPOT} uniform sampler2D from; uniform vec2 way;
void main() { float z = spot(at).z, all = .0001; vec4 sum = vec4(0.);
  for (int i = -3; i <= 3; i++) { vec2 p = at + way * float(i); float w = exp(-float(i * i) * .12) * max(0., 1. - abs(spot(p).z - z) / (.03 * -z + .03)); sum += textureLod(from, p, 0.) * w; all += w; }
  gl_FragColor = sum / all; }`;

/** Güneşin havada görünen yolu: gölge resmi göz ile cisim arasında adım adım yoklanır. */
const SHAFTS = `${SPOT}\n${SPRAY}
uniform sampler2DShadow shade; uniform mat4 toWorld, toShade; uniform vec3 eye, sun; uniform float haze, far;
void main() {
  vec3 p = (toWorld * vec4(spot(at), 1.)).xyz, way = p - eye; float len = length(way); way /= len; len = min(len, far);
  float step = len / float(TAPS), t = step * spray(gl_FragCoord.xy), sum = 0.;
  for (int i = 0; i < TAPS; i++, t += step) { vec3 q = (toShade * vec4(eye + way * t, 1.)).xyz;
    bool out_ = any(lessThan(q, vec3(0.))) || any(greaterThan(q, vec3(1.))); sum += (out_ ? 1. : texture(shade, q)) * exp(-haze * t); }
  float face = dot(way, sun), lobe = .25 + 1.9 * pow(max(0., .5 + .5 * face), 6.);
  gl_FragColor = vec4(sum * step * haze * lobe);
}`;

/** Gölge, hava ve uzaklık rengi tek geçişte sahneye işlenir. Hava rengi göğün o yöndeki rengidir. */
const AIR = `${SPOT}
uniform sampler2D scene, ao, shafts, heaven; uniform mat4 toWorld; uniform vec3 eye, sunlight, mist; uniform float haze, low, open, useAo, useShafts, useMist;
vec3 above(vec3 d) { float v = sqrt(clamp(d.y, 0., 1.)); return texture2D(heaven, vec2(atan(d.z, d.x) * .15915494 + .5, v)).rgb; }
void main() {
  vec4 c = texture2D(scene, at); float z = texture2D(deep, at).r;
  if (useAo > 0. && z < 1.) c.rgb *= mix(1., texture2D(ao, at).r, useAo);
  if (open > 0.) {
    vec3 p = (toWorld * vec4(spot(at), 1.)).xyz, way = p - eye; float len = z < 1. ? length(way) : 4000.; way = normalize(way);
    // Hava yere yakın yoğundur; yukarı bakan ışın ondan çabuk çıkar.
    float drop = max(-60., way.y * len * low), thick = haze * exp(-max(0., eye.y) * low) * len * (abs(drop) > .001 ? (1. - exp(-drop)) / drop : 1.);
    float clear = exp(-thick); if (z >= 1.) clear = mix(clear, 1., smoothstep(0., .25, way.y) * (1. - useMist));
    vec3 veil = mix(above(normalize(vec3(way.x, max(way.y, .03) + .02, way.z))), mist, useMist);
    c.rgb = c.rgb * clear + veil * (1. - clear);
  }
  if (useShafts > 0.) c.rgb += sunlight * texture2D(shafts, at).r * useShafts;
  gl_FragColor = vec4(max(c.rgb, 0.), c.a);
}`;

const SHUTTER = `${SPOT} uniform sampler2D from; uniform mat4 past; uniform float power;
void main() { float z = texture2D(deep, at).r; vec4 p = back * vec4(vec3(at, z) * 2. - 1., 1.); vec4 q = past * vec4(p.xyz / p.w, 1.);
  vec2 go = clamp((at - (q.xy / q.w * .5 + .5)) * power, vec2(-.05), vec2(.05)); vec4 sum = vec4(0.);
  for (int i = 0; i < 9; i++) sum += textureLod(from, clamp(at + go * (float(i) / 8. - .5), vec2(.001), vec2(.999)), 0.);
  gl_FragColor = sum / 9.; }`;

const COC = `uniform float focus, open; float coc(float z) { return clamp(open * max(0., abs(z - focus) - min(.13, focus * .12)) / max(z, .01), 0., MOST); }`;
/** Yarım boyda toplanan bulanıklık; öndeki keskin cisim arkaya akmaz. */
const DOF = `${SPOT}\n${COC}\n${SPRAY} uniform sampler2D from; uniform vec2 px;
void main() { float z = -spot(at).z, size = coc(z), all = 1., r = .9, turn = spray(gl_FragCoord.xy) * 6.2831853, wide = size; vec3 sum = min(textureLod(from, at, 0.).rgb, vec3(24.));
  for (int i = 0; i < 90; i++) { if (r > MOST) break; turn += 2.3999632; vec2 p = at + vec2(cos(turn), sin(turn)) * px * r; float far = -spot(p).z, s = coc(far); if (far > z) s = min(s, size * 2.);
    float m = smoothstep(r - .5, r + .5, s); sum += mix(sum / all, min(textureLod(from, p, 0.).rgb, vec3(24.)), m); wide += s * m; all += 1.; r += .9 / r; }
  gl_FragColor = vec4(sum / all, max(size, wide / all)); }`;
const FOCUS = `${SPOT}\n${COC} uniform sampler2D from, soft; void main() { vec4 c = texture2D(from, at), s = texture2D(soft, at); float own = coc(-spot(at).z); gl_FragColor = vec4(mix(c.rgb, s.rgb, smoothstep(.35, 1.3, max(own, s.a * .7))), c.a); }`;

const DOWN = `uniform sampler2D from; uniform vec2 px; uniform float first;
vec4 tap(vec2 d) { return textureLod(from, at + d * px, 0.); }
void main() { vec4 c = tap(vec2(0.)) * .25 + (tap(vec2(-1., -1.)) + tap(vec2(1., -1.)) + tap(vec2(-1., 1.)) + tap(vec2(1., 1.))) * .125 + (tap(vec2(-2., 0.)) + tap(vec2(2., 0.)) + tap(vec2(0., -2.)) + tap(vec2(0., 2.))) * .0625;
  if (first > 0.) { c.rgb = min(c.rgb, vec3(30.)); } gl_FragColor = c; }`;
const UP = `uniform sampler2D from, own; uniform vec2 px; uniform float part;
void main() { vec4 s = vec4(0.); for (int i = 0; i < 9; i++) { vec2 d = vec2(float(i % 3) - 1., float(i / 3) - 1.); s += textureLod(from, at + d * px, 0.) * (d.x == 0. ? 2. : 1.) * (d.y == 0. ? 2. : 1.); }
  gl_FragColor = mix(textureLod(own, at, 0.), s / 16., part); }`;

/** Filmin tonu: ışığı filmin taşıyabileceği aralığa indirir (AgX eğrisi), sonra renk havasını verir. */
const PRINT = `${SPRAY}
uniform sampler2D from, bloom; uniform float exposure, glow, film, dark, time, grain, vignette, contrast, color; uniform vec3 low, high, white;
vec3 agx(vec3 c) {
  c = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * c;
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.); vec3 a = c * c, b = a * a;
  c = 15.5 * b * a - 40.14 * b * c + 31.96 * b - 6.868 * a * c + .4298 * a + .1191 * c - .00232;
  float l = dot(c, vec3(.2126, .7152, .0722)); c = l + (pow(max(c, 0.), vec3(contrast)) - l) * color;
  c = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * c;
  return pow(max(c, 0.), vec3(2.2));
}
vec3 neutral(vec3 c) { float s = .8 - .04, d = .15, x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < s) return c; float e = 1. - s, n = 1. - e * e / (p + e - s); c *= n / p; return mix(c, vec3(n), 1. - 1. / (d * (p - n) + 1.)); }
vec3 srgb(vec3 c) { c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main() {
  vec4 c = texture2D(from, at); vec4 b = texture2D(bloom, at); float a = c.a;
  if (film > 0.) { a = 1.; c.rgb = agx(mix(c.rgb, b.rgb, glow) * white * exposure); float l = dot(c.rgb, vec3(.2126, .7152, .0722)); c.rgb *= mix(low, high, smoothstep(0., .6, sqrt(l))); }
  else { c.rgb += max(b.rgb - .4 * b.a, 0.) * glow; a = max(a, min(1., max(b.r, max(b.g, b.b)) * glow)); c.rgb = a > 0. ? neutral(c.rgb / a * exposure) : vec3(0.); }
  vec2 d = at - .5; c.rgb *= 1. - vignette * smoothstep(.25, .95, dot(d, d) * 2.4); c.rgb *= 1. - dark;
  vec3 s = srgb(c.rgb); s += (spray(gl_FragCoord.xy + fract(time) * 517.) - .5) * (grain + 1. / 255.);
  gl_FragColor = vec4(clamp(s, 0., 1.) * a, a);
}`;
/** Parlak göğün önündeki kenarların basamaklarını siler. */
const EDGES = `uniform sampler2D from; uniform vec2 px; float l(vec4 c) { return dot(c.rgb, vec3(.299, .587, .114)); }
void main() { vec4 c = texture2D(from, at); float m = l(c), a = l(textureLod(from, at + px * vec2(-1., -1.), 0.)), b = l(textureLod(from, at + px * vec2(1., -1.), 0.)), d = l(textureLod(from, at + px * vec2(-1., 1.), 0.)), e = l(textureLod(from, at + px, 0.));
  float low = min(m, min(min(a, b), min(d, e))), high = max(m, max(max(a, b), max(d, e))); if (high - low < max(.04, high * .11)) { gl_FragColor = c; return; }
  vec2 w = vec2(-(a + b) + d + e, a + d - b - e); w = clamp(w / (min(abs(w.x), abs(w.y)) + max((a + b + d + e) * .03, .008)), -8., 8.) * px;
  vec4 one = .5 * (textureLod(from, at + w * (1. / 3. - .5), 0.) + textureLod(from, at + w * (2. / 3. - .5), 0.)), two = one * .5 + .25 * (textureLod(from, at - w * .5, 0.) + textureLod(from, at + w * .5, 0.)); float t = l(two);
  gl_FragColor = t < low || t > high ? one : two; }`;

const LEVELS = 6, MOST = 11;

/** Filmin rengi: karanlıkların ve ışıkların tonu, karşıtlık ve doygunluk. */
export const LOOKS = {
  natural: { low: [0.98, 1, 1.02], high: [1.01, 1, 0.98], contrast: 1.34, color: 1.1 },
  warm: { low: [1, 0.96, 0.92], high: [1.05, 1, 0.9], contrast: 1.34, color: 1.12 },
  cold: { low: [0.9, 0.98, 1.1], high: [0.95, 1, 1.05], contrast: 1.36, color: 1 },
  old: { low: [1.05, 0.95, 0.8], high: [1.08, 0.99, 0.82], contrast: 1.25, color: 0.55 },
  grey: { low: [1, 1, 1], high: [1, 1, 1], contrast: 1.4, color: 0 },
  drama: { low: [0.86, 1, 1.1], high: [1.07, 1, 0.9], contrast: 1.46, color: 1.05 },
};

export class Lens {
  constructor(width, height) {
    const make = (part, more) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(width / part)), Math.max(1, Math.round(height / part)), { type: THREE.HalfFloatType, depthBuffer: false, ...more });
    const px = (part) => new THREE.Vector2(part / width, part / height);
    Object.assign(this, { width, height, level: grade.level, past: null });
    this.raw = make(1, { samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType) });
    this.flip = [make(1), make(1)];
    this.half = [make(2), make(2), make(2)];
    this.mips = Array.from({ length: LEVELS }, (_, i) => make(2 ** (i + 1)));
    this.ups = Array.from({ length: LEVELS - 1 }, (_, i) => make(2 ** (i + 1)));
    const deep = this.raw.depthTexture, back = new THREE.Matrix4(), toWorld = new THREE.Matrix4(), eye = new THREE.Vector3(), most = (MOST / 948 * height).toFixed(1);
    Object.assign(this, { back, toWorld, eye });
    this.air = new Pass(AIR, { deep, back, toWorld, eye, scene: this.raw.texture, ao: this.half[0].texture, shafts: this.half[2].texture, heaven: null, sunlight: new THREE.Color(), mist: new THREE.Color(), haze: 0, low: 0, open: 0, useAo: 0, useShafts: 0, useMist: 0 });
    if (grade.ao) {
      this.ao = new Pass(AO, { deep, back, px: px(2), reach: 0.5, focal: 1 }, { TAPS: grade.ao });
      this.soft = new Pass(SOFT, { deep, back, from: null, way: new THREE.Vector2() });
    }
    if (grade.shafts) this.shafts = new Pass(SHAFTS, { deep, back, toWorld, eye, shade: null, toShade: null, sun: new THREE.Vector3(), haze: 0, far: 60 }, { TAPS: grade.shafts });
    if (grade.blur) this.shutter = new Pass(SHUTTER, { deep, back, from: null, past: new THREE.Matrix4(), power: 1 });
    if (grade.dof) {
      this.dof = new Pass(DOF, { deep, back, from: null, px: px(1.6), focus: 5, open: 0 }, { MOST: most });
      this.focus = new Pass(FOCUS, { deep, back, from: null, soft: this.half[1].texture, focus: 5, open: 0 }, { MOST: most });
    }
    this.down = new Pass(DOWN, { from: null, px: new THREE.Vector2(), first: 0 });
    this.up = new Pass(UP, { from: null, own: null, px: new THREE.Vector2(), part: 0.6 });
    this.proof = make(1, { type: THREE.UnsignedByteType });
    this.edges = new Pass(EDGES, { from: this.proof.texture, px: px(1) });
    this.print = new Pass(PRINT, { from: null, bloom: null, exposure: 1, glow: 0.05, film: 1, dark: 0, time: 0, grain: 0, vignette: 0, contrast: 1, color: 1, low: new THREE.Vector3(1, 1, 1), white: new THREE.Vector3(1, 1, 1), high: new THREE.Vector3(1, 1, 1) });
  }

  /**
   * Sahneyi çizer. `world`: dış dünyanın havası ve filmi { heaven, haze, low, mist, useMist, sun, sunlight, shafts, light, look }; yoksa arkası saydam kalır.
   * `focus`: odak uzaklığı, `blur`: odak dışının en büyük yarıçapı (resim boyunun payı), `reach`: köşe gölgesinin boyu.
   */
  draw(gl, scene, eye, { world = null, exposure = 1, focus = 5, blur = 0, reach = 0.5, time = 0, dark = 0, glow = 0.06 }) {
    const { raw, flip, half, mips, ups } = this;
    gl.setRenderTarget(raw);
    gl.clear();
    gl.render(scene, eye);
    this.back.copy(eye.projectionMatrixInverse);
    this.toWorld.copy(eye.matrixWorld);
    this.eye.setFromMatrixPosition(eye.matrixWorld);
    const focal = eye.projectionMatrix.elements[5] / 2;
    if (this.ao) {
      this.ao.draw(gl, half[1], { reach, focal });
      this.soft.uniforms.way.value.set(2 / this.width, 0);
      this.soft.draw(gl, half[2], { from: half[1].texture });
      this.soft.uniforms.way.value.set(0, 2 / this.height);
      this.soft.draw(gl, half[0], { from: half[2].texture });
    }
    const shade = world?.light?.shadow.map?.depthTexture, beams = Boolean(this.shafts && shade && world.shafts > 0);
    if (beams) {
      this.shafts.draw(gl, half[1], { shade, toShade: world.light.shadow.matrix, sun: world.sun, haze: world.shafts, far: world.far });
      this.soft.uniforms.way.value.set(2 / this.width, 2 / this.height);
      this.soft.draw(gl, half[2], { from: half[1].texture });
    }
    this.air.draw(gl, flip[0], { useAo: this.ao ? 0.85 : 0, useShafts: beams ? 1 : 0, open: world?.heaven ? 1 : 0, ...(world && { heaven: world.heaven, haze: world.haze, low: world.low, sunlight: world.sunlight, mist: world.mist, useMist: world.useMist }) });
    let [now, next] = flip;
    const pass = (one, values) => {
      one.draw(gl, next, { from: now.texture, ...values });
      [now, next] = [next, now];
    };
    const sight = new THREE.Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    if (this.shutter && world && this.past && time > this.past.time && time - this.past.time < 0.06 && !world.cut) {
      this.shutter.uniforms.past.value.multiplyMatrices(this.past.sight, eye.matrixWorld);
      pass(this.shutter, { power: 0.02 / (time - this.past.time) });
    }
    this.past = { sight, time };
    if (this.dof && blur > 0.0005) {
      const open = (blur * this.height) / 1.6;
      this.dof.draw(gl, half[1], { from: now.texture, focus, open });
      pass(this.focus, { focus, open });
    }
    let from = now.texture;
    mips.forEach((mip, i) => {
      this.down.uniforms.px.value.set(1 / (mip.width * 2), 1 / (mip.height * 2));
      this.down.draw(gl, mip, { from, first: i ? 0 : 1 });
      from = mip.texture;
    });
    for (let i = ups.length - 1; i >= 0; i--) {
      this.up.uniforms.px.value.set(1 / mips[i + 1].width, 1 / mips[i + 1].height);
      this.up.draw(gl, ups[i], { from, own: mips[i].texture });
      from = ups[i].texture;
    }
    const look = LOOKS[world?.look] ?? LOOKS.natural, { uniforms: print } = this.print;
    if (world?.white) print.white.value.copy(world.white); else print.white.value.set(1, 1, 1);
    print.low.value.fromArray(look.low);
    print.high.value.fromArray(look.high);
    this.print.draw(gl, this.proof, { from: now.texture, bloom: from, exposure, glow, film: world ? 1 : 0, dark, time, grain: world ? 0.012 : 0, vignette: world ? 0.3 : 0, contrast: look.contrast, color: look.color });
    this.edges.draw(gl, null);
  }

  dispose() {
    for (const target of [this.raw, ...this.flip, ...this.half, ...this.mips, ...this.ups, this.proof]) target.dispose();
    this.raw.depthTexture.dispose();
    for (const pass of [this.air, this.ao, this.soft, this.shafts, this.shutter, this.dof, this.focus, this.down, this.up, this.print, this.edges]) pass?.dispose();
  }
}
