// Bütün ekranların arkasındaki siber uzam (WebGL2): lacivert boşluk, ince ızgara, akan
// 0 ve 1'ler, duman, halkalar ve uzayıp giden neon zemin. `backdrop.to({...})` ile sahne
// yumuşakça değişir, `backdrop.pulse()` ekrana bir ışık dalgası yayar.

import { $, clamp, lerp } from './dom.js';
import { program, recover } from './gl.js';
import { rest } from './pace.js';

const VERTEX = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes, uMouse, uFloor;
uniform vec4 uGlow, uWave;
uniform float uTime, uGrid, uRain, uSmoke, uRing, uViolet, uEmber, uDim, uLift, uScale;
out vec4 result;

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Bir hücrenin içine 0 ya da 1 çizer.
float digit(vec2 p, float one) {
  vec2 a = abs(p) - vec2(.1, .2);
  float zero = smoothstep(.075, .03, abs(length(max(a, 0.)) - .09 + min(max(a.x, a.y), 0.)));
  float bar = smoothstep(.065, .03, abs(p.x - .03)) * step(abs(p.y), .29);
  bar = max(bar, smoothstep(.06, .03, abs(p.x + p.y + .29)) * step(-.15, p.x) * step(p.x, .03));
  return mix(zero, bar, one);
}

void main() {
  vec2 px = gl_FragCoord.xy;
  float aspect = uRes.x / uRes.y;
  vec2 uv = vec2(px.x / uRes.x, 1. - px.y / uRes.y);
  vec2 q = vec2(uv.x * aspect, uv.y);
  vec2 c = vec2(uGlow.x * aspect, uGlow.y);
  vec2 from = q - c;
  float d = length(from);
  float dot_ = 1. / uRes.y;

  vec3 cyan = mix(mix(vec3(.02, .80, .84), vec3(.50, .40, .95), uViolet), vec3(.98, .42, .30), uEmber);
  vec3 haze = mix(cyan, vec3(.03, .50, .78), .45);
  vec3 color = mix(vec3(.020, .034, .062), vec3(.028, .062, .098), smoothstep(1.15, 0., d));
  color += haze * uGlow.w * (.19 * exp(-d * 3.1) + .13 * exp(-d * 8.));

  // çizimdeki gibi seyrek, soluk ızgara
  vec2 cell = (q + uMouse * .012 + vec2(0., uLift * .5)) * 7.5;
  vec2 near = abs(fract(cell) - .5);
  float line = smoothstep(.5 - dot_ * 9., .5, max(near.x, near.y));
  color += cyan * line * uGrid * .085 * (.25 + .75 * noise(floor(cell + .5) * .7 + uTime * .12));

  // ufka uzanan neon zemin
  if (uFloor.y > .001) {
    float below = uv.y - uFloor.x;
    float glow = exp(-abs(below) * 26.);
    color += cyan * glow * .30 * uFloor.y * exp(-abs(from.x) * 1.1);
    if (below > 0.) {
      float z = .16 / (below + .012);
      vec2 f = vec2((q.x - aspect * .5 + uMouse.x * .02) * z * 2.6, z * 2.2 + uTime * .22);
      vec2 w = fwidth(f);
      vec2 l = abs(fract(f - .5) - .5) / max(w, 1e-4);
      float mesh = 1. - min(min(l.x, l.y) / 1.25, 1.);
      float far = smoothstep(.0, .16, below);
      color = mix(color, color * .72 + vec3(.004, .010, .018), uFloor.y * smoothstep(0., .02, below));
      color += cyan * mesh * uFloor.y * far * (.11 + .22 * exp(-abs(from.x) * 1.4));
      float pulse = smoothstep(.12, 0., abs(fract(z * .11 + uTime * .1) - .5));
      color += cyan * mesh * pulse * uFloor.y * far * .25;
    }
  }

  // sütun sütun akan 0 ve 1'ler
  if (uRain > .001) {
    vec2 size = vec2(13., 17.) * uScale;
    vec2 at = vec2(px.x + uMouse.x * 16. * uScale, (1. - px.y / uRes.y + uLift * .75) * uRes.y);
    vec2 id = floor(at / size);
    float seed = hash(id.x * 1.37);
    float on = step(1. - uRain * .30, seed);
    if (on > 0.) {
      float speed = .035 + .07 * hash(id.x + 9.);
      float head = fract(uTime * speed + hash(id.x + 3.)) * 1.7 - .1;
      float tail = head - uv.y;
      float shade = step(0., tail) * smoothstep(.62, 0., tail) * (.3 + .7 * hash(id.x + 5.));
      float bit = step(.5, hash(id + floor(uTime * (.3 + seed) + id.y * .37)));
      float ink = digit(fract(at / size) - .5, bit);
      color += cyan * ink * shade * (.34 + .9 * smoothstep(.03, 0., tail));
    }
  }

  // havada yavaşça yükselen ışık taneleri
  vec2 sp = (q + uMouse * .03 + vec2(0., uLift + uTime * .008)) * 11.;
  vec2 si = floor(sp);
  float sv = hash(si + 3.1);
  vec2 so = fract(sp) - .5 - (vec2(hash(si), hash(si + 17.7)) - .5) * .7;
  float mote = smoothstep(.055 * sv, 0., length(so)) * step(.80, sv);
  color += cyan * mote * (.42 + .38 * sin(uTime * (.6 + sv) + sv * 40.));

  // kıvrılan duman
  if (uSmoke > .001) {
    vec2 f = (q + uMouse * .02) * 2.1 + vec2(0., uTime * .035);
    float flow = noise(f + 1.9 * vec2(noise(f * 1.3 + uTime * .03), noise(f * 1.3 + 7.1 - uTime * .025)));
    float wisp = pow(1. - abs(2. * flow - 1.), 8.);
    color += cyan * wisp * uSmoke * .17 * smoothstep(1.1, .25, d);
  }

  // odaktaki halkalar
  if (uRing > .001) {
    float r = uGlow.z, a = atan(from.y, from.x);
    float soft = dot_ * 1.6;
    float ring = smoothstep(soft * 2., soft * .6, abs(d - r)) * (.35 + .65 * smoothstep(-.2, .9, sin(a + uTime * .3)));
    ring += smoothstep(soft * 1.6, soft * .4, abs(d - r * 1.09)) * .5 * step(.0, sin(a * 2. - uTime * .22));
    float tick = smoothstep(.34, .2, abs(fract(a * 57.2958 / 4. + uTime * .1) - .5));
    ring += tick * smoothstep(r * .035, r * .025, abs(d - r * 1.17)) * .30 * step(.3, abs(cos(a + uTime * .07)));
    ring += smoothstep(soft * 1.5, 0., abs(d - r * 1.32)) * .22 * step(.55, sin(a * 3. + uTime * .16));
    color += cyan * ring * uRing * .8;
  }

  // ışık dalgası
  if (uWave.w > .001) {
    float w = length(q - vec2(uWave.x * aspect, uWave.y)) - uWave.z;
    color += cyan * uWave.w * (exp(-w * w * 260.) * .5 + exp(-abs(w) * 5.) * step(w, 0.) * .10);
  }

  color *= 1. - .34 * pow(length((uv - .5) * vec2(1.05, .95)) * 1.25, 3.);
  color = mix(color, vec3(.026, .043, .072), uDim);
  // Koyu geçişlerde basamaklanma görünmesin.
  color += (hash(px + fract(uTime) * 61.) - .5) * .011;
  result = vec4(color, 1.);
}`;

const START = {
  x: 0.5, y: 0.5, r: 0.3, glow: 0.8, horizon: 0.7, floor: 0, grid: 0.6, rain: 0.4, smoke: 0.4,
  ring: 0, violet: 0, ember: 0, dim: 0, lift: 0,
};

class Backdrop {
  constructor() {
    this.now = { ...START };
    this.goal = { ...START };
    this.calm = false;
    this.speed = 2.4;
    this.drawn = 0;
    this.mouse = { x: 0, y: 0, toX: 0, toY: 0 };
    this.wave = { x: 0.5, y: 0.5, r: 0, power: 0 };
  }

  /** Programı kurar. Ekran kartı WebGL desteklemiyorsa sayfanın düz zemini kalır. */
  build() {
    const gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
    this.gl = gl?.isContextLost() ? null : gl;
    this.canvas.classList.toggle('off', !this.gl);
    if (!this.gl) return;
    this.at = program(this.gl, VERTEX, FRAGMENT);
    this.resize();
  }

  attach(canvas) {
    this.canvas = canvas;
    canvas.addEventListener('webglcontextlost', () => { if (this.gl) this.revive(); });
    this.build();
  }

  /** Bağlam düşünce düz zemin görünür; yenisi alınabildiğinde sahne temiz bir tuvalde sürer. */
  revive() {
    this.gl = null;
    this.canvas.classList.add('off');
    recover(() => {
      const fresh = this.canvas.cloneNode();
      this.canvas.replaceWith(fresh);
      this.attach(fresh);
      return this.gl;
    });
  }

  start() {
    this.attach($('#backdrop'));
    addEventListener('resize', () => this.resize());
    addEventListener('pointermove', ({ clientX, clientY }) => {
      this.mouse.toX = clientX / innerWidth - 0.5;
      this.mouse.toY = clientY / innerHeight - 0.5;
    }, { passive: true });
    this.last = performance.now();
    const loop = (time) => {
      requestAnimationFrame(loop);
      this.tick(time);
    };
    requestAnimationFrame(loop);
  }

  resize() {
    // Yumuşak ışıklar için tam çözünürlük gerekmez; tümleşik ekran kartlarını yormasın.
    this.scale = Math.min(devicePixelRatio, 1.25);
    this.dirty = true;
    if (!this.gl) return;
    this.canvas.width = Math.round(innerWidth * this.scale);
    this.canvas.height = Math.round(innerHeight * this.scale);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Hedef sahne; verilmeyen değerler başlangıca döner. `now` verilirse geçişsiz uygulanır. */
  to(goal, now = false) {
    Object.assign(this.goal, START, goal);
    if (now) Object.assign(this.now, this.goal);
    this.dirty = true;
  }

  /** Yalnızca verilen değerleri değiştirir. */
  nudge(goal) {
    Object.assign(this.goal, goal);
    this.dirty = true;
  }

  /** (x, y) ekran oranlarından yayılan ışık dalgası. */
  pulse(x = this.now.x, y = this.now.y, power = 1) {
    if (this.calm) return;
    this.wave = { x: clamp(x, 0, 1), y: clamp(y, 0, 1), r: 0, power };
  }

  tick(time) {
    if (time - this.last < rest(true)) return;
    const { now, goal, mouse, wave } = this;
    const dt = Math.min(0.1, (time - this.last) / 1000);
    const gain = 1 - Math.exp(-dt * this.speed);
    let moving = this.dirty;
    for (const key of Object.keys(now)) {
      if (Math.abs(goal[key] - now[key]) < 0.0004) continue;
      now[key] = lerp(now[key], goal[key], gain);
      moving = true;
    }
    if (!this.calm && Math.abs(mouse.toX - mouse.x) + Math.abs(mouse.toY - mouse.y) > 0.002) {
      mouse.x = lerp(mouse.x, mouse.toX, 1 - Math.exp(-dt * 4));
      mouse.y = lerp(mouse.y, mouse.toY, 1 - Math.exp(-dt * 4));
      moving = true;
    }
    if (wave.power > 0.004) {
      wave.r += dt * 1.15;
      wave.power *= Math.exp(-dt * 2.3);
      moving = true;
    }
    this.last = time;
    if (!moving && (this.calm || now.dim > 0.94 || time - this.drawn < rest(false))) return;
    const { gl, at, canvas } = this;
    if (!gl) return;
    this.dirty = false;
    this.drawn = time;
    gl.uniform2f(at.uRes, canvas.width, canvas.height);
    gl.uniform1f(at.uTime, this.calm ? 12 : (time / 1000) % 3600);
    gl.uniform1f(at.uScale, this.scale);
    gl.uniform4f(at.uGlow, now.x, now.y, now.r, now.glow);
    gl.uniform2f(at.uFloor, now.horizon, now.floor);
    gl.uniform2f(at.uMouse, -mouse.x, -mouse.y);
    gl.uniform4f(at.uWave, wave.x, wave.y, wave.r, wave.power);
    for (const name of ['grid', 'rain', 'smoke', 'ring', 'violet', 'ember', 'dim', 'lift']) {
      gl.uniform1f(at[`u${name[0].toUpperCase()}${name.slice(1)}`], now[name]);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

export const backdrop = new Backdrop();
