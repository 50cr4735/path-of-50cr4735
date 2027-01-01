// Videonun ses kanalı: seslendirme, altında kısık bir synth ve öğeler belirirken kısa sesler.
import { randomFrom } from '../random.js';
import { note, pluckSamples } from '../synth.js';
import { FPS } from './timeline.js';

export const RATE = 48000;
const BEAT = 0.44;
const CHORDS = [[0, 4, 7, 9], [3, 7, 9, 12], [-1, 3, 6, 10], [2, 4, 7, 11]];

/** Bütün dersler aynı gürlükte olsun: ortalama düzey `target` dBFS'ye çekilir, tepeler `ceiling` altında tutulur. */
function master(out, target, ceiling = 0.84) {
  const size = RATE / 5, powers = [];
  for (let from = 0; from + size <= out.length; from += size) {
    let sum = 0;
    for (let i = from; i < from + size; i++) sum += out[i] * out[i];
    powers.push(sum / size);
  }
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length);
  // Sessiz yerler ortalamaya katılmaz.
  const loud = powers.filter((power) => power > 1e-7);
  const floor = mean(loud) * 0.1;
  const level = Math.sqrt(mean(loud.filter((power) => power > floor)));
  const gain = level ? Math.min(6, 10 ** (target / 20) / level) : 1;

  // 25 ms önceden bakan sınırlayıcı: kazanç yumuşak iner çıkar, tepe hiç kırpılmaz.
  const hop = RATE / 1000, reach = 25, count = Math.ceil(out.length / hop) + 1;
  const need = new Float32Array(count).fill(1), low = new Float32Array(count), smooth = new Float32Array(count);
  for (let i = 0; i < out.length; i++) {
    const allowed = ceiling / (Math.abs(out[i]) * gain + 1e-9), at = Math.floor(i / hop);
    if (allowed < need[at]) need[at] = allowed;
  }
  for (let i = 0; i < count; i++) {
    let least = 1;
    for (let k = Math.max(0, i - reach - 1); k <= Math.min(count - 1, i + reach + 1); k++) if (need[k] < least) least = need[k];
    low[i] = least;
  }
  for (let i = 0; i < count; i++) {
    let sum = 0, n = 0;
    for (let k = Math.max(0, i - reach); k <= Math.min(count - 1, i + reach); k++) { sum += low[k]; n += 1; }
    smooth[i] = sum / n;
  }
  for (let i = 0; i < out.length; i++) {
    const at = Math.floor(i / hop), part = i / hop - at;
    out[i] *= gain * (smooth[at] + (smooth[Math.min(count - 1, at + 1)] - smooth[at]) * part);
  }
}

/** `clips[i]`: 48 kHz tek kanal ses ya da null. Döner: { samples, mouth } */
export function mix(plan, clips) {
  const total = Math.ceil(plan.seconds * RATE);
  const out = new Float32Array(total);
  const random = randomFrom(4735);
  const strings = new Map();
  const spoken = clips.some(Boolean);

  const pluck = (degree, at, gain, seconds = 1.6) => {
    if (!strings.has(degree)) strings.set(degree, pluckSamples(RATE, note(degree), seconds, 0.42));
    const samples = strings.get(degree), start = Math.round(at * RATE);
    for (let i = 0; i < samples.length && start + i < total; i++) out[start + i] += samples[i] * gain;
  };
  const thud = (at, gain) => {
    const start = Math.round(at * RATE);
    for (let i = 0; i < RATE * 0.3 && start + i < total; i++) {
      const t = i / RATE;
      out[start + i] += Math.sin(2 * Math.PI * (62 * t + 5 * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 15) * gain;
    }
  };

  /** Sahne değişirken duyulan hışırtı: süzgeci açılıp kapanan gürültü. */
  const sweep = (at, gain) => {
    const start = Math.round((at - 0.45) * RATE), count = Math.round(0.9 * RATE);
    let low = 0, band = 0;
    for (let i = 0; i < count && start + i < total; i++) {
      const part = Math.sin((Math.PI * i) / count), open = 2 * Math.sin((Math.PI * (380 + 3400 * part)) / RATE);
      low += open * band;
      band += open * (random() * 2 - 1 - low - 0.55 * band);
      out[start + i] += band * part * part * gain;
    }
  };

  // Fon: ağır ağır gezen akor. Seslendirme varsa çok kısık.
  const bed = spoken ? 0.05 : 0.42;
  for (let beat = 0, at = 0.2; at < plan.ending; beat += 1, at = 0.2 + beat * BEAT) {
    const chord = CHORDS[Math.floor(beat / 16) % CHORDS.length];
    const step = beat % 8;
    if (step === 0) pluck(chord[0] - 7, at, bed * 1.5, 2.6);
    if (random() < (step % 2 ? 0.42 : 0.8)) pluck(chord[[0, 1, 2, 3, 2, 1, 3, 2][step]], at + random() * 0.015, bed * (0.7 + random() * 0.5));
  }
  const accent = spoken ? 0.1 : 0.45;
  plan.scenes.forEach((entry, i) => {
    if (i) sweep(entry.start, accent * 0.5);
    [7, 11, 14].forEach((degree, k) => pluck(degree + (i % 3), entry.start + 0.06 + k * 0.07, accent));
    entry.cues.forEach((cue, k) => {
      const at = entry.start + entry.lead + cue;
      if (entry.scene.kind === 'steps') thud(at + 0.3, spoken ? 0.22 : 0.6);
      else pluck(9 + ((k * 2) % 8), at, accent * 0.7);
    });
  });
  sweep(plan.ending, accent * 0.5);
  [0, 4, 7, 11, 14].forEach((degree, k) => pluck(degree, plan.ending + 0.1 + k * 0.09, spoken ? 0.2 : 0.4, 2.6));

  // Seslendirme: en yüksek nokta aynı düzeye getirilir.
  const mouth = new Float32Array(Math.ceil(plan.seconds * FPS) + 1);
  plan.scenes.forEach((entry, i) => {
    const samples = clips[i];
    if (!samples) return;
    let peak = 0.05;
    for (const value of samples) peak = Math.max(peak, Math.abs(value));
    const gain = 0.86 / peak, start = Math.round((entry.start + entry.lead) * RATE);
    for (let j = 0; j < samples.length && start + j < total; j++) out[start + j] += samples[j] * gain;
    const size = RATE / FPS;
    for (let from = 0; from < samples.length; from += size) {
      let sum = 0;
      for (let j = from; j < from + size && j < samples.length; j++) sum += (samples[j] * gain) ** 2;
      mouth[Math.round((start + from) / size)] = Math.min(1, Math.sqrt(sum / size) * 4.6);
    }
  });
  master(out, spoken ? -15 : -22);
  const fade = RATE * 0.6;
  for (let i = 0; i < fade; i++) out[total - 1 - i] *= i / fade;
  return { samples: out, mouth };
}
