// Tüm yüzeyi kaplayan tek üçgene çizen WebGL programı; hem arka plan hem portre bunu kullanır.

/**
 * Ekran kartı sıfırlanınca (sürücü, kart değişimi) bağlam düşer ve tarayıcı sayfaya iki dakika boyunca yenisini
 * vermeyebilir. `attempt` başarana ya da süre bitene kadar aralıklarla yeniden denenir.
 */
export async function recover(attempt) {
  const end = performance.now() + 150_000;
  for (let pause = 600; performance.now() < end; pause = Math.min(pause * 1.5, 5000)) {
    await new Promise((done) => setTimeout(done, pause));
    if (await attempt()) return;
  }
}

/** Programı kurar ve kullanıma alır. Köşe girdisi `p`dir. Döner: her değişkenin adından yerine giden tablo. */
export function program(gl, vertex, fragment) {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(made, shader);
  }
  gl.bindAttribLocation(made, 0, 'p');
  gl.linkProgram(made);
  gl.useProgram(made);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = {};
  const count = gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS) ?? 0;
  for (let i = 0; i < count; i++) {
    const { name } = gl.getActiveUniform(made, i);
    at[name] = gl.getUniformLocation(made, name);
  }
  return at;
}
