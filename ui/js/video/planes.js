// Kareleri ekran kartında YUV'ye (I420) çevirip belleğe alır. Kodlayıcının kareyi kendi okuması ekran kartını
// her karede bekletir; burada okumalar arka arkaya dizilir ve sonuç birkaç kare sonra beklemeden alınır.
import { program } from '../gl.js';

/** Aynı anda yolda olan okuma sayısı. */
const DEPTH = 4;

const VERTEX = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;

/** Dört bayt bir piksele dizilir: önce Y, altında ikişer satır yan yana U, sonra V (BT.709, sınırlı aralık). */
const fragment = (w, h) => `#version 300 es
precision highp float;
uniform sampler2D s;
out vec4 result;
const int W = ${w}, H = ${h};
vec3 at(int x, int y) { return texelFetch(s, ivec2(x, y), 0).rgb; }
float luma(vec3 c) { return dot(c, vec3(.18259, .61423, .06201)) + .06275; }
vec3 four(int x, int y) { return (at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1)) * .25; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (p.y < H) {
    int x = p.x * 4;
    result = vec4(luma(at(x, p.y)), luma(at(x + 1, p.y)), luma(at(x + 2, p.y)), luma(at(x + 3, p.y)));
    return;
  }
  int row = (p.y - H) * 2 + p.x / (W / 8), x = (p.x % (W / 8)) * 8;
  bool red = row >= H / 2;
  int y = (red ? row - H / 2 : row) * 2;
  vec3 k = red ? vec3(.43922, -.39894, -.04027) : vec3(-.10064, -.33857, .43922);
  result = vec4(dot(four(x, y), k), dot(four(x + 2, y), k), dot(four(x + 4, y), k), dot(four(x + 6, y), k)) + .50196;
}`;

export class Planes {
  /** Ekran kartı elvermezse null; kareler o zaman olduğu gibi kodlayıcıya verilir. */
  static open(width, height) {
    try {
      return new Planes(width, height);
    } catch (error) {
      console.warn(error);
      return null;
    }
  }

  constructor(width, height) {
    Object.assign(this, { across: width / 4, down: height * 1.5, line: [] });
    this.data = new Uint8Array(width * height * 1.5);
    this.format = { format: 'I420', codedWidth: width, codedHeight: height, colorSpace: { matrix: 'bt709', primaries: 'bt709', transfer: 'bt709', fullRange: false } };
    const gl = this.gl = new OffscreenCanvas(8, 8).getContext('webgl2', { antialias: false });
    if (!gl) throw new Error('webgl2 yok');
    program(gl, VERTEX, fragment(width, height));
    const target = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.across, this.down);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('doku cizilemiyor');
    gl.viewport(0, 0, this.across, this.down);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
  }

  get waiting() { return this.line.length; }

  get full() { return this.line.length >= DEPTH; }

  /** Kareyi sıraya koyar; `mark` sonuçla birlikte geri gelir. */
  push(image, mark) {
    const { gl } = this, buffer = gl.createBuffer();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, this.data.length, gl.STREAM_READ);
    gl.readPixels(0, 0, this.across, this.down, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    this.line.push({ buffer, mark, ready: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) });
    gl.flush();
  }

  /** En eski kare. `data` bir sonraki çağrıya kadar geçerlidir. */
  async take() {
    const { gl, data } = this, { buffer, mark, ready } = this.line.shift();
    while (!gl.isContextLost() && gl.clientWaitSync(ready, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise((resolve) => { setTimeout(resolve); });
    if (gl.isContextLost()) throw new Error('ekran karti sifirlandi');
    gl.deleteSync(ready);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data);
    gl.deleteBuffer(buffer);
    return { data, mark };
  }
}
