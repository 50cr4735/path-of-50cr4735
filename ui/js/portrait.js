// 50cr4735: kullanıcının Siber 50cr4735 çizimi, ekran kartında canlandırılmış hali.
//
// Çizim tek bir saydam görseldir. Gölgelendirici her kare için görselin neresinden
// okunacağını kaydırır: baş derinlik haritasına göre döner, göz kapakları iner, kaşlar
// kalkar, çene açılır. Aynı kod arayüzde de ders videosunu çizen işçide de çalışır.
//
// Ölçüler görselin 1024 birimlik karesine göredir (sol üst köşe 0,0).

import { program, recover } from './gl.js';

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';

const FRAGMENT = `
precision highp float;
uniform sampler2D uArt, uMap;
uniform vec2 uRes;
uniform vec4 uView;
uniform float uTime, uMouth, uBlink, uSmile, uSquint, uTilt, uNod, uEyes, uLaurel, uVoice, uAura, uGlitch, uAppear, uTintMix, uBreath;
uniform vec2 uLook;
uniform vec4 uBrow;
uniform vec3 uTint;

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
float bell(vec2 p, vec2 at, vec2 size) { vec2 q = (p - at) / size; return exp(-dot(q, q)); }

vec4 art(vec2 p) {
  vec2 uv = p / 1024.;
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return vec4(0.);
  return texture2D(uArt, uv, -.6);
}

// Göz: üst kapak iner, gülerken alt kapak kalkar. Açıklığın içi 1, dışı 0 döner.
float eye(inout vec2 s, float centre) {
  float u = (s.x - centre) / 36.;
  if (abs(u) >= 1. || abs(s.y - 394.) > 44.) return 0.;
  float k = sqrt(1. - u * u);
  float top = 397. - 19. * k, low = 397. + 9. * k * k;
  float crease = top - 17., bag = low + 20.;
  float lid = mix(top, low - .5, uBlink);
  float floor_ = low - uSquint * 8. * k;
  float inside = smoothstep(lid - 1.5, lid + 1.5, s.y) * smoothstep(floor_ + 1.5, floor_ - 1.5, s.y);
  if (s.y > crease && s.y < lid) s.y = crease + (s.y - crease) * (top - crease) / (lid - crease);
  else if (s.y > floor_ && s.y < bag) s.y = bag - (bag - s.y) * (bag - low) / (bag - floor_);
  return inside;
}

// Ağız çizgisinin o noktadaki yüksekliği.
float lips(float x) {
  float u = (x - 512.) / 62.;
  return 566. + 4.5 * exp(-pow((x - 512.) / 9., 2.)) + 3.5 * u * u;
}

vec4 aura(vec2 p) {
  vec2 c = p - vec2(512., 490.);
  float r = length(c), a = atan(c.y, c.x);
  float soft = 1400. / uRes.y;
  float line = smoothstep(2.2 + soft, 1.2, abs(r - 452.)) * (.35 + .65 * smoothstep(.1, 1., sin(a * 1. + uTime * .5)));
  line += smoothstep(1. + soft, .4, abs(r - 482.)) * .4 * step(.1, sin(a * 2. - uTime * .35 + 1.));
  float tick = smoothstep(.62, .5, abs(fract(a * 57.3 / 3. + uTime * .22) - .5) * 2. + .3);
  line += tick * smoothstep(9., 7., abs(r - 416.)) * .5 * step(.35, abs(cos(a - uTime * .11)));
  // iki yanda sesin dalgası
  float side = abs(c.x) - 292.;
  float wave = 0.;
  if (side > 0. && side < 200.) {
    float bar = floor(side / 8.);
    float body = exp(-pow((bar - 8.) / 5., 2.)) + .55 * exp(-pow((bar - 18.) / 3., 2.));
    float level = body * (.16 + uVoice * (.35 + .65 * abs(sin(uTime * 9. + bar * 1.7) * sin(uTime * 5.3 + bar * .9))));
    float high = 3. + 105. * level;
    wave = smoothstep(.62, .3, abs(fract(side / 8.) - .5) * 1.5) * smoothstep(high, high * .5, abs(c.y)) * .9;
    wave += smoothstep(1.5 + soft, .5, abs(c.y)) * smoothstep(200., 60., side) * .7;
  }
  // omuzların çevresinde kıvrılan duman
  vec2 f = p * .0052 + vec2(0., uTime * .07);
  float flow = noise(f + 1.9 * vec2(noise(f * 1.3 + uTime * .05), noise(f * 1.3 + 7.1 - uTime * .04)));
  float wisp = pow(1. - abs(2. * flow - 1.), 7.) * smoothstep(620., 380., r) * smoothstep(150., 420., abs(c.x)) * smoothstep(515., 400., abs(c.x)) * smoothstep(60., 560., p.y);
  float light = (line + wave) * .9 * smoothstep(930., 690., p.y) + wisp * .5 + smoothstep(520., 120., r) * .13;
  return vec4(uTint * light, light * .8) * uAura;
}

void main() {
  vec2 p = uView.xy + vec2(gl_FragCoord.x / uRes.x, 1. - gl_FragCoord.y / uRes.y) * uView.zw;
  vec2 raw = p;

  // Bozulan sinyal: satırlar yana kayar, renkler ayrışır.
  float split = 0.;
  if (uGlitch > .001) {
    float beat = floor(uTime * 16.), band = floor(p.y / 22.);
    float pick = step(1. - .42 * uGlitch, hash(band * 1.73 + beat));
    p.x += pick * (hash(band + beat * 3.1) - .5) * 90. * uGlitch;
    split = uGlitch * 9.;
  }

  // Omuzlar yerinde kalır, baş boyundan döner.
  float head = 1. - smoothstep(640., 900., p.y + abs(p.x - 512.) * .5 - 60.);
  float turn = uTilt * head;
  vec2 pivot = vec2(512., 800.);
  vec2 q = p - pivot;
  p = pivot + vec2(q.x * cos(turn) + q.y * sin(turn), q.y * cos(turn) - q.x * sin(turn));
  p.y += uBreath * mix(1.2, 3.4, head) - uNod * head;

  // Derinlik: öne gelen yerler (burun, sakal) bakılan yöne daha çok kayar.
  float z = texture2D(uMap, p / 1024.).r;
  z = texture2D(uMap, (p - uLook * (z - .32) * 50.) / 1024.).r;
  vec2 s = p - uLook * (z - .32) * 50.;

  // Sakal hafifçe dalgalanır.
  s.x += sin(uTime * 1.1 + s.y * .018) * 2.6 * smoothstep(640., 860., s.y) * bell(s, vec2(512., 800.), vec2(190., 190.));

  // Kaşlar ve yanaklar.
  s.y += uBrow.x * bell(s, vec2(474., 356.), vec2(36., 27.)) + uBrow.y * bell(s, vec2(394., 344.), vec2(42., 27.));
  s.y += uBrow.z * bell(s, vec2(550., 356.), vec2(36., 27.)) + uBrow.w * bell(s, vec2(632., 344.), vec2(42., 27.));
  s.y += uSmile * 10. * (bell(s, vec2(402., 456.), vec2(54., 44.)) + bell(s, vec2(622., 456.), vec2(54., 44.)));
  vec2 corner = vec2(bell(s, vec2(456., 566.), vec2(30., 24.)), bell(s, vec2(568., 566.), vec2(30., 24.)));
  s.y += uSmile * 11. * (corner.x + corner.y);
  s.x += uSmile * 7. * (corner.x - corner.y);

  // Çene: dudak çizgisinin altı iner, üstü biraz kalkar; arası ağzın içi.
  float across = (s.x - 512.) / 50.;
  float gap = uMouth * 38. * pow(max(0., 1. - across * across), .7);
  float line = lips(s.x);
  float rise = gap * .2, drop = gap * .8;
  float soft = max(1.2, uView.w / uRes.y * 1.2);
  float inner = smoothstep(line - rise - soft, line - rise + soft, s.y) * smoothstep(line + drop + soft, line + drop - soft, s.y) * step(.5, gap);
  float depth = (s.y - line + rise) / max(gap, .001);
  if (s.y > line + drop) {
    float below = s.y - line - drop;
    float jaw = uMouth * 30. * bell(s, vec2(512., 640.), vec2(150., 190.));
    s.y -= mix(drop, jaw, smoothstep(0., 46., below));
  } else if (s.y < line - rise) s.y += rise * smoothstep(46., 0., line - rise - s.y);

  float look = eye(s, 428.) + eye(s, 596.);

  vec4 c = art(s);
  if (split > 0.) { c.r = art(s + vec2(split, 0.)).r; c.b = art(s - vec2(split, 0.)).b; }
  vec2 glow = texture2D(uMap, s / 1024.).gb;
  if (s.y > 1024. || s.x < 0. || s.x > 1024.) glow = vec2(0.);

  // Ağzın içi: karanlık, dibinde sesle parlayan bir ışık.
  if (inner > 0.) {
    vec3 throat = mix(vec3(.012, .05, .07), uTint * .62, smoothstep(.35, 1., depth) * (1. - abs(across) * .6) * (.35 + .65 * uVoice));
    throat += vec3(.42, .58, .6) * smoothstep(.26, .1, depth) * smoothstep(.72, .5, abs(across)) * .7;
    c.rgb = mix(c.rgb, throat, inner);
  }

  // Gözler: parlaklık ve bakışla kayan çekirdek.
  if (look > 0.) {
    float side = s.x < 512. ? 428. : 596.;
    float core = bell(s, vec2(side + uLook.x * 9., 392. + uLook.y * 4.), vec2(15., 10.));
    vec3 lit = mix(uTint * .78, vec3(.93, 1., 1.), clamp(core * 1.25, 0., 1.));
    c.rgb = mix(c.rgb, mix(c.rgb * .25, mix(c.rgb, lit, .75) * (.55 + .5 * uEyes), clamp(uEyes, 0., 1.)), look);
  }

  // Ruh haline göre neon renginin değişmesi.
  float cyan = clamp((min(c.g, c.b) - c.r) * 2.6 - .42 * c.a, 0., 1.);
  c.rgb = mix(c.rgb, uTint * dot(c.rgb, vec3(.3, .4, .3)) * 1.35, cyan * uTintMix);

  // Defne dalı dipten uca doğru parıldar.
  float along = clamp((400. - s.y) / 300., 0., 1.);
  float pulse = pow(.5 + .5 * sin(uTime * 2.4 - along * 5.), 3.);
  vec3 extra = uTint * glow.y * uLaurel * (.25 + 1.15 * pulse);
  extra += uTint * max(0., glow.x - glow.y) * (uEyes - 1.) * .5;
  // Göz ışığının çevreye yayılması.
  float halo = bell(s, vec2(428., 393.), vec2(58., 26.)) + bell(s, vec2(596., 393.), vec2(58., 26.));
  halo += .35 * (bell(s, vec2(428., 393.), vec2(150., 5.)) + bell(s, vec2(596., 393.), vec2(150., 5.))) * max(0., uEyes - 1.);
  extra += uTint * halo * max(0., uEyes * (1. - uBlink * .85) - .55) * .34 * c.a;
  c.rgb += extra;
  c.a = max(c.a, max(extra.r, max(extra.g, extra.b)));

  if (uAura > 0.) { vec4 back = aura(raw + uLook * 6.); c += back * (1. - c.a); }

  // Omuzlar çerçevenin iki yanında kesilmez, silinerek biter.
  float side = min(raw.x - uView.x, uView.x + uView.z - raw.x);
  c *= mix(1., smoothstep(0., 120., side), smoothstep(620., 760., raw.y));

  // Belirme: aşağıdan yukarı, kare kare.
  if (uAppear < 1.) {
    float cell = hash2(floor(raw / 14.));
    float gate = (1. - raw.y / 1024.) * .7 + cell * .3;
    float on = smoothstep(0., .015, uAppear * 1.04 - gate);
    float rim = on * smoothstep(.16, 0., uAppear * 1.04 - gate);
    c = c * on;
    c.rgb = mix(c.rgb, uTint * c.a, rim * .7);
  }
  gl_FragColor = clamp(c, 0., 1.);
}`;

/** Yüzün dingin hali. Çizimdeki sert bakış biraz yumuşatılır. */
export const FACE = {
  mouth: 0, blink: 0, smile: 0.45, squint: 0, tilt: 0, nod: 0, lookX: 0, lookY: 0,
  browIn: 8, browOut: 2, quirk: 0, eyes: 1, laurel: 0.35, voice: 0, aura: 0, glitch: 0, appear: 1,
  tint: 0, time: 0,
};

/** Ruh halleri: yüzün dingin halinden farkı. */
export const MOODS = {
  calm: {},
  happy: { smile: 1.5, squint: 0.8, browIn: 15, browOut: 9, laurel: 1, eyes: 1.25 },
  proud: { smile: 1.3, squint: 0.4, browIn: 13, browOut: 7, laurel: 1.5, eyes: 1.7 },
  think: { smile: 0.1, quirk: 1, browIn: 5, lookX: -0.75, lookY: -0.7, tilt: 0.05 },
  stern: { smile: 0, browIn: 0, browOut: 0, eyes: 1.3 },
  sad: { smile: -0.7, browIn: 17, browOut: -5, eyes: 0.68, laurel: 0.05, nod: -12 },
};

const CYAN = [0.35, 0.96, 0.95];
const EMBER = [1, 0.45, 0.36];

// Görselde görünen en küçük çerçeve: kapüşonun tepesinden omuzlara.
export const BUST = { x: 82, y: 4, w: 860, h: 900 };
/** Halkaları da içine alan geniş çerçeve. */
export const HERO = { x: -14, y: -24, w: 1052, h: 1052 };

async function bitmap(url) {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
  return createImageBitmap(await reply.blob(), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' });
}

const load = (base) => Promise.all(['portrait', 'portrait-map'].map((name) => bitmap(`${base}assets/character/${name}.webp`)));

class Portrait {
  constructor(base, images) {
    this.base = base;
    this.images = images;
    this.reviving = null;
    this.setup();
  }

  setup() {
    this.canvas = new OffscreenCanvas(16, 16);
    const gl = (this.gl = this.canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true }));
    this.ready = false;
    if (!gl) return;
    this.at = program(gl, VERTEX, FRAGMENT);
    this.images.forEach((image, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    });
    gl.uniform1i(this.at.uArt, 0);
    gl.uniform1i(this.at.uMap, 1);
    this.ready = !gl.isContextLost();
  }

  /**
   * Ekran kartı sıfırlandıysa bağlam da bellekteki görseller de düşmüştür: ikisi de baştan alınır.
   * Portre yeniden kıpırdayabildiğinde ya da bundan vazgeçildiğinde tamamlanır.
   */
  revive() {
    if (!this.ready || !this.gl.isContextLost()) return this.reviving;
    this.ready = false;
    this.reviving = recover(async () => {
      try {
        this.images = await load(this.base);
        this.setup();
      } catch (error) { console.warn(error); }
      return this.ready;
    });
    return this.reviving;
  }

  /** Portrenin `view` çerçevesini tuvalin sol alt köşesine w×h piksel olarak çizer. */
  render(face, view, w, h) {
    const state = { ...FACE, ...face };
    const { canvas, gl, at } = this;
    w = Math.max(2, Math.round(w));
    h = Math.max(2, Math.round(h));
    // Tuval yalnızca büyür: her çizimde yeniden boyutlandırmak belleği yorar.
    if (canvas.width < w || canvas.height < h) {
      canvas.width = Math.max(canvas.width, w);
      canvas.height = Math.max(canvas.height, h);
    }
    gl.viewport(0, 0, w, h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const t = state.time % 3600;
    const tint = CYAN.map((value, i) => value + (EMBER[i] - value) * state.tint);
    const set = (name, ...values) => gl[`uniform${values.length}f`](at[name], ...values);
    set('uRes', w, h);
    set('uView', view.x, view.y, view.w, view.h);
    set('uTime', t);
    set('uMouth', state.mouth);
    set('uBlink', state.blink);
    set('uSmile', state.smile);
    set('uSquint', Math.max(0, state.squint));
    set('uTilt', state.tilt);
    set('uNod', state.nod);
    set('uEyes', state.eyes);
    set('uLaurel', state.laurel);
    set('uVoice', state.voice);
    set('uAura', state.aura);
    set('uGlitch', state.glitch);
    set('uAppear', state.appear);
    set('uTintMix', state.tint);
    set('uBreath', Math.sin(t * 1.35));
    set('uLook', state.lookX, state.lookY);
    const { browIn, browOut, quirk } = state;
    set('uBrow', browIn - quirk * 2, browOut - quirk * 3, browIn + quirk * 9, browOut + quirk * 12);
    set('uTint', ...tint);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas;
  }

  /** `ctx` üstüne, sol üst köşesi (x, y) olan w×h alana çizer. `density`: aygıt pikseli oranı. */
  draw(ctx, face, { x, y, w, h, view = BUST, density = 1 }) {
    this.revive();
    if (!this.ready) {
      // Ekran kartı yoksa çizimin kendisi, kıpırdamadan.
      const k = this.images[0].width / 1024;
      ctx.drawImage(this.images[0], view.x * k, view.y * k, view.w * k, view.h * k, x, y, w, h);
      return;
    }
    const [wide, high] = [Math.round(w * density), Math.round(h * density)];
    const canvas = this.render(face, view, wide, high);
    ctx.drawImage(canvas, 0, canvas.height - high, wide, high, x, y, w, h);
  }
}

/** Önceden yüklenmiş görsellerden portre; dosya okuyamayan kilitli alanda kullanılır. */
export const portraitOf = (images) => new Portrait('', images);

let loading = null;

/** Görselleri bir kez yükler. `base`: uygulama dosyalarının adresi (işçide gerekir). */
export function loadPortrait(base = '') {
  loading ??= load(base).then((images) => new Portrait(base, images));
  return loading;
}
