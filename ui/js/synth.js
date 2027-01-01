// Neon tını: hafifçe ayrışan iki dalganın üst seslerinden kurulan, tiz sesleri önce
// sönen bir synth teli. Hem canlı seslerde hem ders videosunun fon müziğinde kullanılır.

/** Dorian dizisi (Re): hem gizemli hem umutlu. */
const SCALE = [0, 2, 3, 5, 7, 9, 10];

export const note = (degree, root = 146.83) =>
  root * 2 ** (Math.floor(degree / 7) + SCALE[((degree % 7) + 7) % 7] / 12);

/** `brightness` 0–1: üst seslerin gücü ve parlaklığın ne kadar süreceği. */
export function pluckSamples(rate, freq, seconds = 1.8, brightness = 0.55) {
  const out = new Float32Array(Math.ceil(seconds * rate));
  const voices = Math.min(9, Math.floor((rate * 0.42) / freq));
  let total = 0;
  for (let k = 1; k <= voices; k++) {
    const strength = brightness ** (k - 1) * (k % 2 ? 1 : 0.62);
    const fade = Math.exp(-(3.4 / seconds + (k - 1) * (5.5 - 3.5 * brightness)) / rate);
    total += strength;
    for (const detune of [0.9988, 1.0012]) {
      // Sinüs, her örnekte iki çarpmayla ilerletilir; Math.sin çağrılmaz.
      const step = (2 * Math.PI * freq * k * detune) / rate;
      const turn = 2 * Math.cos(step);
      let before = Math.sin(-step), now = 0, level = strength / 2;
      for (let i = 0; i < out.length; i++) {
        out[i] += now * level;
        [before, now] = [now, turn * now - before];
        level *= fade;
      }
    }
  }
  const attack = rate * 0.004, release = rate * 0.08;
  for (let i = 0; i < out.length; i++) {
    out[i] *= (0.85 / total) * Math.min(1, i / attack, (out.length - i) / release);
  }
  return out;
}
