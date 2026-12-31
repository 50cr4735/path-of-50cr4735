// Arka plandaki gökyüzü ve deniz (WebGL). Renkler vazo boyası gibi düz ve sıcaktır;
// üstünde sır çatlakları ve fırça izleri vardır. `sky.to({...})` ile kamera, günün
// saati ve güneş yumuşakça değişir.

import { $, lerp } from './dom.js';

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';

const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uDay, uSea, uDim, uLift;
uniform vec3 uSun;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.7)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Sırdaki çatlaklar: Voronoi hücrelerinin kenarları.
float cracks(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  float a = 8., b = 8.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y);
    vec2 r = g + hash2(cell + g) - f;
    float d = dot(r, r);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return sqrt(b) - sqrt(a);
}
vec3 stops(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
  return t < .333 ? mix(a, b, t * 3.) : t < .666 ? mix(b, c, t * 3. - 1.) : mix(c, d, min(1., t * 3. - 2.));
}

void main() {
  vec2 px = gl_FragCoord.xy;
  float aspect = uRes.x / uRes.y;
  vec2 uv = vec2(px.x / uRes.x, 1. - px.y / uRes.y);
  vec2 q = vec2(uv.x * aspect, uv.y);

  // şafak → öğle → akşam → gece
  vec3 top = stops(vec3(.79, .45, .29), vec3(.80, .38, .19), vec3(.34, .12, .12), vec3(.066, .05, .046), uDay);
  vec3 low = stops(vec3(.95, .76, .53), vec3(.93, .60, .34), vec3(.88, .43, .22), vec3(.27, .115, .095), uDay);
  float height = clamp(uv.y / max(uSea, .001), 0., 1.);
  vec3 color = mix(top, low, pow(height, 1.35));
  color *= .965 + .07 * noise(vec2(q.x * 1.6 + uTime * .008, q.y * 26.));

  // gece yıldızları
  float night = smoothstep(.62, 1., uDay);
  if (night > 0.) {
    vec2 grid = (q + vec2(0., uLift)) * 38.;
    vec2 id = floor(grid);
    vec2 at = fract(grid) - .5 - (hash2(id) - .5) * .7;
    float seed = hash(id + 3.1);
    float star = smoothstep(.075 * seed, 0., length(at)) * step(.74, seed);
    star *= .55 + .45 * sin(uTime * (1. + seed * 2.) + seed * 40.);
    color += vec3(.95, .87, .72) * star * night * (1. - height * .8);
  }

  // güneş: vazodaki gibi düz bir disk, çevresinde ince bir halka
  vec2 sun = vec2(uSun.x * aspect, uSun.y);
  float dist = length(q - sun);
  float edge = 1.5 / uRes.y;
  color += vec3(.98, .52, .2) * .42 * exp(-max(0., dist - uSun.z) * 4.2) * (1. - night * .75);
  float ring = smoothstep(edge * 2.2, edge, abs(dist - uSun.z * 1.085) - .0012);
  vec3 disc = mix(vec3(.985, .80, .42), vec3(.93, .86, .74), night);
  disc *= .97 + .05 * noise(q * 60.);
  color = mix(color, disc, ring * .55);
  color = mix(color, disc, smoothstep(edge, -edge, dist - uSun.z));

  // deniz
  float below = uv.y - uSea;
  if (below > 0.) {
    float depth = below / max(1. - uSea, .001);
    vec3 water = mix(low * .42, vec3(.085, .062, .055), pow(depth, .55));
    float row = floor(pow(depth, .6) * 26.);
    float drift = q.x * (15. - row * .3) + sin(uTime * .5 + row * 2.1) * .5 + row * 7.3;
    float dash = smoothstep(.62, .7, noise(vec2(drift, row)));
    float lane = exp(-abs(q.x - sun.x) * (5.5 - depth * 3.2));
    float line = smoothstep(.5, .3, abs(fract(pow(depth, .6) * 26.) - .5));
    water += disc * dash * line * (lane * .75 + .05) * (1. - night * .45);
    color = mix(color, water, smoothstep(0., edge * 2., below));
  }

  float crack = cracks(q * 13. + noise(q * 5.) * .9 + vec2(0., uLift * 13.));
  color *= 1. - .16 * smoothstep(.035, .0, crack) * (.35 + .65 * noise(q * 3. + 9.));
  color += (hash(px + fract(uTime)) - .5) * .018;
  color *= 1. - .3 * pow(length((uv - .5) * vec2(1.05, .95)) * 1.25, 3.);
  // Koyulaşan sarı zeytin yeşiline kaçar; kısarken biraz ısıtılır.
  color.g *= 1. - .42 * uDim;
  gl_FragColor = vec4(mix(color, vec3(.105, .082, .07), uDim), 1.);
}`;

const START = { day: 0.5, sea: 0.72, sunX: 0.3, sunY: 0.6, sunR: 0.16, dim: 0, lift: 0 };

class Sky {
  constructor() {
    this.now = { ...START };
    this.goal = { ...START };
    this.calm = false;
    this.speed = 2.4;
    this.frame = 0;
  }

  start() {
    const canvas = $('#sky');
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, 'p');
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
    this.gl = gl;
    this.canvas = canvas;
    this.at = Object.fromEntries(['uRes', 'uTime', 'uDay', 'uSea', 'uSun', 'uDim', 'uLift']
      .map((name) => [name, gl.getUniformLocation(program, name)]));
    this.resize();
    addEventListener('resize', () => { this.resize(); this.dirty = true; });
    this.last = performance.now();
    const loop = (time) => {
      requestAnimationFrame(loop);
      this.tick(time);
    };
    requestAnimationFrame(loop);
  }

  resize() {
    // Yumuşak renkler için tam çözünürlük gerekmez; tümleşik ekran kartlarını yormasın.
    const scale = Math.min(devicePixelRatio, 1.25);
    this.canvas.width = Math.round(innerWidth * scale);
    this.canvas.height = Math.round(innerHeight * scale);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Hedef görünüm. `now` verilirse geçiş yapmadan uygulanır. */
  to(goal, now = false) {
    Object.assign(this.goal, goal);
    if (now) Object.assign(this.now, goal);
    this.dirty = true;
  }

  tick(time) {
    const dt = Math.min(0.1, (time - this.last) / 1000);
    let moving = this.dirty;
    for (const key of Object.keys(this.now)) {
      const gap = this.goal[key] - this.now[key];
      if (Math.abs(gap) > 0.0004) {
        this.now[key] = lerp(this.now[key], this.goal[key], 1 - Math.exp(-dt * this.speed));
        moving = true;
      }
    }
    // Durağan sahnede deniz ve yıldızlar için saniyede 30 kare yeter.
    this.frame += 1;
    this.last = time;
    if (!moving && (this.calm || this.now.dim > 0.9 || this.frame % 2)) return;
    this.dirty = false;
    const { gl, at, now, canvas } = this;
    gl.uniform2f(at.uRes, canvas.width, canvas.height);
    gl.uniform1f(at.uTime, this.calm ? 0 : (time / 1000) % 3600);
    gl.uniform1f(at.uDay, now.day);
    gl.uniform1f(at.uSea, now.sea);
    gl.uniform3f(at.uSun, now.sunX, now.sunY, now.sunR);
    gl.uniform1f(at.uDim, now.dim);
    gl.uniform1f(at.uLift, now.lift);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

export const sky = new Sky();
