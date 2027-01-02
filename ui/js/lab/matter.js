// Gerçek yüzeyler: tuğla, ahşap, taş, çimen... Her birinin rengi, pürüzü ve kabartısı ekran kartında bir kez çizilir,
// cisme üç yönden giydirilir; böylece her biçime, doku koordinatı olmadan oturur.
import { grade } from './grade.js';
import { Pass } from './lens.js';
import { TINT } from './draw.js';
import { keep } from './store.js';

/** Kenarları birleşen gürültüler: `n` kaç kez yinelendiğidir. */
const TOOLS = `vec2 h2(vec2 p, float n) { p = mod(p, n); return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float h1(vec2 p, float n) { return h2(p, n).x; }
float no(vec2 p, float n) { p *= n; vec2 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h1(i, n), h1(i + vec2(1, 0), n), f.x), mix(h1(i + vec2(0, 1), n), h1(i + 1., n), f.x), f.y); }
float no2(vec2 p, vec2 n) { p *= n; vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); float m = max(n.x, n.y); i = vec2(mod(i.x, n.x), mod(i.y, n.y)); vec2 j = vec2(mod(i.x + 1., n.x), mod(i.y + 1., n.y)); return mix(mix(h1(i, 997.), h1(vec2(j.x, i.y), 997.), f.x), mix(h1(vec2(i.x, j.y), 997.), h1(j, 997.), f.x), f.y); }
float fb(vec2 p, float n) { return no(p, n) * .5 + no(p + .13, n * 2.) * .25 + no(p + .37, n * 4.) * .125 + no(p + .71, n * 8.) * .0625 + no(p + .19, n * 16.) * .03125 + .016; }
/** En yakın iki çekirdek: uzaklık, ikincinin farkı, hücrenin sayısı. */
vec3 ce(vec2 p, float n, float loose) { p *= n; vec2 i = floor(p), f = p - i; float a = 9., b = 9., id = 0.; for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) { vec2 o = vec2(x, y), v = o + .5 + (h2(i + o, n) - .5) * loose - f; float d = dot(v, v); if (d < a) { b = a; a = d; id = h1(i + o + 31., n); } else if (d < b) b = d; } return vec3(sqrt(a), sqrt(b) - sqrt(a), id); }
/** Yarım kaydırmalı sıra: yerel yer ve parçanın sayısı. */
vec4 row(vec2 p, vec2 n, float shift) { p *= n; float r = floor(p.y); p.x += mod(r, 2.) * shift; vec2 i = floor(p); return vec4(p - i, h2(vec2(mod(i.x, n.x), mod(r, n.y)) + 17., 997.)); }
float rim(vec2 f, vec2 w, float s) { vec2 e = smoothstep(w, w + s, f) * smoothstep(w, w + s, 1. - f); return e.x * e.y; }`;

/** Ad: [bir döşemenin metresi, kabartının gücü, maden mi, gölgelendirici]. `c` renk, `h` yükseklik, `r` pürüz. */
const MATTERS = {
  brick: [1.2, 1, 0, `vec4 b = row(p, vec2(5., 16.), .5); float m = rim(b.xy, vec2(.03, .09), .05), n = fb(p, 12.); c = mix(vec3(.50, .47, .43) * (.8 + .4 * n), mix(vec3(.42, .15, .09), vec3(.62, .28, .17), b.z) * (.72 + .55 * n) * (.85 + .3 * b.w), m); h = m * (.6 + .15 * b.w) + n * .25; r = .92;`],
  stone: [1.6, 1.4, 0, `vec4 b = row(p + (vec2(no(p, 7.), no(p + .5, 7.)) - .5) * .03, vec2(4., 7.), .5); float m = rim(b.xy, vec2(.03, .05), .09), n = fb(p, 9.); c = mix(vec3(.33, .31, .28), mix(vec3(.46, .44, .40), vec3(.62, .57, .49), b.z) * (.65 + .6 * n), m); h = m * (.7 + .25 * b.w) + n * .5; r = .9;`],
  cobble: [1.3, 1.5, 0, `vec3 k = ce(p, 9., .75); float m = smoothstep(.04, .3, k.y), n = fb(p, 12.); c = mix(vec3(.16, .145, .12), mix(vec3(.30, .30, .31), vec3(.48, .45, .41), k.z) * (.7 + .5 * n), m); h = m * (1. - k.x * .7) + n * .12; r = mix(.95, .62, m);`],
  rock: [3.4, 2, 0, `float n = fb(p, 4.), f = fb(p + .3, 13.), q = fb(p + n * .12, 6.), l = no2(p + n * .05, vec2(5., 26.)), crack = smoothstep(.0, .05, abs(q - .5)) * .7 + .3 * smoothstep(.0, .035, abs(fb(p + .6, 9.) - .5)); c = mix(vec3(.24, .225, .205), vec3(.47, .44, .40), n * .55 + f * .35 + l * .15) * (.6 + .4 * crack) * (.85 + .3 * f); h = n * 1.1 + f * .5 + l * .22 + crack * .28; r = .94;`],
  concrete: [3., .35, 0, `float n = fb(p, 5.), s = fb(p + .4, 30.), o = smoothstep(.1, .05, ce(p, 24., 1.).x); c = vec3(.50, .49, .47) * (.72 + .4 * n + .15 * s) * (1. - .35 * o); h = s * .3 + n * .3 - o * .5; r = .85;`],
  plaster: [2.4, .5, 0, `float n = fb(p, 4.), s = fb(p + .2, 18.); c = vec3(.78, .74, .67) * (.86 + .16 * n + .08 * s); h = s * .6 + n * .5; r = .95;`],
  marble: [2.2, .05, 0, `float n = fb(p, 3.), v = pow(1. - abs(sin((p.x + p.y + n * 1.3) * 6.2831853)), 9.), w = pow(1. - abs(fb(p + .6, 5.) * 2. - 1.), 14.); c = mix(vec3(.82, .80, .77), vec3(.42, .42, .44), clamp(v * .5 + w * .55, 0., .85)) * (.93 + .1 * n); h = n * .1; r = .22;`],
  tiles: [1.6, .8, 0, `vec4 b = row(p, vec2(4.), 0.); float m = rim(b.xy, vec2(.012), .018), n = fb(p, 10.); c = mix(vec3(.30, .28, .26), mix(vec3(.56, .50, .43), vec3(.68, .62, .54), b.z) * (.86 + .25 * n), m); h = m * .8 + n * .06; r = mix(.95, .38, m);`],
  roof: [2., 1.8, 0, `vec4 b = row(p, vec2(10., 7.), .5); float bow = sqrt(max(0., 1. - pow(b.x * 2. - 1., 2.))), n = fb(p, 14.); c = mix(vec3(.40, .15, .08), vec3(.66, .30, .17), b.z * .7 + n * .3) * (.55 + .5 * bow) * (.55 + .45 * smoothstep(0., .25, b.y)) * (.85 + .3 * b.w); h = bow * .55 + (1. - b.y) * .55 + n * .08; r = .86;`],
  wood: [1.2, .45, 0, `float w = no2(p, vec2(3., 2.)) * .5, g = no2(vec2(p.x + w * .04, p.y), vec2(46., 2.)), f = no2(p, vec2(150., 6.)), l = .5 + .5 * sin((p.x * 7. + w * 2.4 + no2(p, vec2(5., 1.))) * 6.2831853); c = mix(vec3(.28, .155, .075), vec3(.52, .33, .18), .25 + .4 * l + .35 * g) * (.8 + .3 * f); h = g * .5 + f * .4; r = .62;`],
  planks: [1.8, .8, 0, `vec4 b = row(vec2(p.y, p.x), vec2(1., 10.), .37); float m = smoothstep(.0, .03, b.y) * smoothstep(1., .97, b.y) * smoothstep(0., .004, b.x) * smoothstep(1., .996, b.x), id = h1(vec2(floor(p.x * 10.), 3.), 997.), g = no2(vec2(p.x + id * .01, p.y + id), vec2(110., 3.)), f = no2(vec2(p.x, p.y + id), vec2(290., 8.)); c = mix(vec3(.25, .14, .07), vec3(.50, .32, .18), .2 + .4 * id + .4 * g) * (.8 + .3 * f) * (.25 + .75 * m); h = m * .9 + g * .18 + f * .1; r = .58 + .15 * f;`],
  bark: [.9, 2.4, 0, `float n = fb(p, 5.), a = abs(no2(vec2(p.x + n * .05, p.y), vec2(14., 3.)) * 2. - 1.), b = abs(no2(vec2(p.x + n * .04, p.y + .3), vec2(28., 6.)) * 2. - 1.), k = a * .65 + b * .35; c = mix(vec3(.10, .075, .055), vec3(.37, .30, .235), k) * (.7 + .5 * n); h = k + n * .25; r = .95;`],
  thatch: [1.2, 1.5, 0, `float a = no2(p, vec2(90., 5.)), b = no2(p + .3, vec2(170., 8.)), l = fract(p.y * 4. + no(p, 9.) * .25); c = mix(vec3(.24, .17, .09), vec3(.62, .49, .27), a * .6 + b * .4) * (.6 + .5 * l); h = a * .5 + b * .4 + l * .5; r = .95;`],
  grass: [3., 1.3, 0, `float n = fb(p, 4.), a = no(p, 90.), b = no(p + .4, 180.), d = fb(p + .7, 7.); c = mix(vec3(.065, .10, .026), vec3(.17, .215, .065), a * .5 + b * .3 + n * .3); c = mix(c, vec3(.23, .20, .10), smoothstep(.52, .78, d) * .55) * (.6 + .6 * b); h = a * .5 + b * .5 + n * .4; r = .95;`],
  soil: [2.4, 1.3, 0, `float n = fb(p, 6.), s = fb(p + .3, 26.); vec3 k = ce(p, 26., 1.); float q = smoothstep(.32, .2, k.x) * step(.72, k.z); c = mix(vec3(.15, .10, .065), vec3(.34, .245, .165), n * .6 + s * .45); c = mix(c, vec3(.42, .38, .33) * (.7 + .5 * k.z), q); h = n * .5 + s * .5 + q * .5; r = .97;`],
  sand: [3., .9, 0, `float n = fb(p, 4.), w = .5 + .5 * sin((p.y * 16. + n * 3.2 + no(p, 5.) * 1.6) * 6.2831853), g = no(p, 240.); c = vec3(.60, .47, .30) * (.84 + .14 * w + .12 * n + .12 * g); h = w * .55 + n * .6 + g * .08; r = .96;`],
  snow: [4., .8, 0, `float n = fb(p, 4.), g = no(p, 230.); c = vec3(.86, .89, .94) * (.94 + .08 * n); h = n * 1.1 + g * .1; r = .72 - .25 * step(.965, g);`],
  asphalt: [2., .8, 0, `float n = fb(p, 5.), g = no(p, 200.), k = ce(p, 110., 1.).z; c = vec3(.085, .085, .09) * (.7 + .5 * n + .6 * g * k); h = g * .6 + n * .3; r = .88 - .1 * n;`],
  steel: [1., .2, 1, `float a = no2(p, vec2(3., 220.)), n = fb(p, 6.); c = vec3(.62, .64, .67) * (.9 + .12 * a); h = a * .2; r = .26 + .14 * a + .12 * n;`],
  iron: [1.4, .8, 1, `float n = fb(p, 7.), d = fb(p + .4, 20.); c = vec3(.20, .20, .215) * (.75 + .5 * n); h = n * .5 + d * .4; r = .5 + .2 * d;`],
  rust: [1.6, 1, 0, `float n = fb(p, 5.), s = fb(p + .5, 22.); c = mix(vec3(.19, .09, .05), vec3(.52, .24, .09), smoothstep(.3, .7, n * .6 + s * .4)); h = s * .7 + n * .3; r = .93;`],
  gold: [1.2, .25, 1, `float n = fb(p, 6.), s = fb(p + .2, 24.); c = vec3(.95, .68, .30) * (.88 + .16 * n); h = s * .3; r = .24 + .2 * n;`],
  copper: [1.2, .25, 1, `float n = fb(p, 6.), s = fb(p + .2, 24.); c = mix(vec3(.90, .50, .33), vec3(.25, .48, .41), smoothstep(.62, .8, n) * .7); h = s * .3; r = .3 + .3 * n;`],
  cloth: [.16, 1, 0, `vec2 q = p * 32.; float a = .5 + .5 * sin(q.x * 6.2831853), b = .5 + .5 * sin(q.y * 6.2831853), o = step(.5, fract((floor(q.x * 1.) + floor(q.y * 1.)) * .5)), n = fb(p, 8.); float k = mix(a, b, o); c = vec3(.62) * (.68 + .3 * k + .25 * n); h = k * .8 + n * .3; r = .96;`],
  leather: [.5, .9, 0, `vec3 k = ce(p, 30., .9); float n = fb(p, 6.); c = vec3(.30, .165, .09) * (.65 + .4 * smoothstep(0., .25, k.y) + .3 * n); h = smoothstep(0., .3, k.y) + n * .3; r = .58;`],
  fur: [.5, 1.2, 0, `float a = no2(p + no(p, 6.) * .05, vec2(60., 9.)), b = no2(p + .4 + no(p, 9.) * .04, vec2(120., 18.)), n = fb(p, 5.); c = vec3(.62) * (.45 + .4 * a + .35 * b + .2 * n); h = a * .6 + b * .5; r = .94;`],
  ice: [3., .5, 0, `float n = fb(p, 4.), v = pow(1. - abs(fb(p + .5, 5.) * 2. - 1.), 16.); c = mix(vec3(.55, .74, .84), vec3(.88, .95, .98), n * .5 + v * .7); h = n * .4 + v * .3; r = .16 + .2 * n;`],
  ripple: [6., .9, 0, `float n = fb(p, 5.), m = 1. - abs(fb(p + .4, 8.) * 2. - 1.); c = vec3(.5); h = n * .8 + m * .5; r = .1;`],
  lava: [3., 1.8, 0, `float n = fb(p, 5.); vec3 k = ce(p + n * .08, 6., 1.); float m = smoothstep(.03, .2, k.y); c = mix(vec3(1., .25, .03), vec3(.05, .042, .04) * (.7 + .8 * n), m); h = m + n * .4; r = .95;`],
};
export const matters = Object.keys(MATTERS).filter((name) => name !== 'ripple');

/** Yüzeyin iki resmi: renk + pürüz, eğim + yükseklik. */
function bake({ gl }, name) {
  const [metres, power, , source] = MATTERS[name], side = grade.texture, more = { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: grade.level ? 8 : 2 };
  const one = `${TOOLS}\nvoid matter(vec2 p, out vec3 c, out float h, out float r) { ${source} }`;
  const skin = new THREE.WebGLRenderTarget(side, side, more), bump = new THREE.WebGLRenderTarget(side, side, more);
  const color = new Pass(`${one}\nvoid main() { vec3 c; float h, r; matter(at, c, h, r); gl_FragColor = vec4(sqrt(clamp(c, 0., 1.)), r); }`);
  const slope = new Pass(`${one}\nuniform float e, k; void main() { vec3 c; float h, x, y, r; matter(at, c, h, r); matter(at + vec2(e, 0.), c, x, r); matter(at + vec2(0., e), c, y, r); gl_FragColor = vec4(.5 - clamp(vec2(x - h, y - h) * k, -.5, .5), clamp(h * .6, 0., 1.), 1.); }`, { e: 1 / side, k: (power * 0.03 * side) / metres / 4 });
  color.draw(gl, skin);
  slope.draw(gl, bump);
  color.dispose();
  slope.dispose();
  return { skin: skin.texture, bump: bump.texture, dispose() { skin.dispose(); bump.dispose(); } };
}
export const sheetOf = (name) => keep(`matter/${name}`, (pen) => bake(pen, name));

export const TRIPLE = `uniform sampler2D mSkin, mBump; uniform float mSize, mTinted; varying vec3 mAt, mUp;
vec3 mWay() { vec3 w = pow(abs(normalize(mUp)), vec3(6.)); return w / (w.x + w.y + w.z); }
vec4 mRead(sampler2D t, vec3 w) { vec3 q = mAt / mSize; vec4 s = vec4(0.); if (w.x > .02) s += texture2D(t, q.zy) * w.x; if (w.y > .02) s += texture2D(t, q.xz) * w.y; if (w.z > .02) s += texture2D(t, q.xy) * w.z; return s / (step(.02, w.x) * w.x + step(.02, w.y) * w.y + step(.02, w.z) * w.z); }
vec3 mSlope(vec3 w) { vec3 q = mAt / mSize, n = vec3(0.); vec2 a = texture2D(mBump, q.zy).xy - .5, b = texture2D(mBump, q.xz).xy - .5, c = texture2D(mBump, q.xy).xy - .5; return vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z; }`;

/** Cismin malzemesi: `matter` yüzeyin adı, `tint` verilirse yüzeyin rengi ona döner, `wet` ıslaklık. */
export function dress(name, { tint = null, size = 1, rough = 0, wet = 0 } = {}) {
  if (!MATTERS[name]) throw new Error(`matter: there is no "${name}"; use ${matters.join(', ')}`);
  const [metres, , metal] = MATTERS[name], own = { mSkin: { value: null }, mBump: { value: null }, mSize: { value: metres * size }, mTinted: { value: tint ? 1 : 0 }, mWet: { value: wet } };
  const material = new THREE.MeshStandardMaterial({ color: tint ? TINT[tint] ?? tint : '#ffffff', metalness: metal, roughness: 1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 mAt, mUp; void main() {')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 mScale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)); mAt = position * mScale; mUp = normal;
        #ifdef USE_INSTANCING
          mAt = mAt * length(instanceMatrix[1].xyz) + instanceMatrix[3].xyz * 7.3;
        #endif`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${TRIPLE}\nuniform float mWet; uniform mat3 normalMatrix; void main() {`)
      .replace('#include <map_fragment>', `vec3 mW = mWay(); vec4 mS = mRead(mSkin, mW); mS.rgb *= mS.rgb; float mL = dot(mS.rgb, vec3(.3, .59, .11)), mMid = dot(pow(textureLod(mSkin, vec2(.5), 12.).rgb, vec3(2.)), vec3(.3, .59, .11));
        diffuseColor.rgb = mix(mS.rgb, diffuseColor.rgb * clamp(mL / mMid, .25, 2.2), mTinted) * (1. - .45 * mWet);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(mS.a + ${rough.toFixed(2)}, .05, 1.) * (1. - .75 * mWet);`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + normalMatrix * mSlope(mW) * 2.4 * faceDirection);');
  };
  material.customProgramCacheKey = () => `matter${rough}`;
  material.userData = { solid: 1, casts: true, takes: true, matter: name, own };
  return material;
}

/** Çizimden önce: yüzeyin resimleri hazır olsun. */
export function ready(material) {
  const { matter, own } = material.userData;
  if (!matter) return;
  const { skin, bump } = sheetOf(matter);
  own.mSkin.value = skin;
  own.mBump.value = bump;
}
