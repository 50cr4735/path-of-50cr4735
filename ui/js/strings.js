// Lir teli (Karplus-Strong): gürültüyle doldurulan gecikme hattı her turda biraz yumuşar.
// Hem canlı seslerde hem ders videosunun fon müziğinde kullanılır.

/** Dorian dizisi (D): antik havayı veren ama neşeli kalabilen dizi. */
const SCALE = [0, 2, 3, 5, 7, 9, 10];

export const note = (degree, root = 146.83) =>
  root * 2 ** (Math.floor(degree / 7) + SCALE[((degree % 7) + 7) % 7] / 12);

export function pluckSamples(rate, freq, seconds = 1.8, brightness = 0.55, random = Math.random) {
  const size = Math.max(2, Math.round(rate / freq));
  const line = new Float32Array(size);
  let low = 0;
  for (let i = 0; i < size; i++) {
    low += (random() * 2 - 1 - low) * brightness;
    line[i] = low;
  }
  const out = new Float32Array(Math.ceil(seconds * rate));
  const decay = Math.exp(-3.2 / (seconds * freq));
  for (let i = 0, at = 0; i < out.length; i++) {
    const next = (at + 1) % size;
    out[i] = line[at] * Math.min(1, (seconds - i / rate) * 12) * 0.9;
    line[at] = decay * 0.5 * (line[at] + line[next]);
    at = next;
  }
  return out;
}
