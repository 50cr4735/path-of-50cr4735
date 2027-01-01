// Filmin sesi: bölümleri izleyen fon müziği, sahnede olanların sesleri ve seslendirme. Hepsi burada hesaplanır, ses dosyası kullanılmaz.
import { randomFrom } from '../random.js';
import { note, pluckSamples } from '../synth.js';
import { FPS } from './flow.js';

export const RATE = 48000;
const BEAT = 0.44;
/** Dört ölçüde bir değişen akorlar (dizinin basamakları). */
const CHORDS = [[0, 4, 7, 9], [3, 7, 9, 12], [-1, 3, 6, 10], [2, 4, 7, 11]];

class Mixer {
  constructor(seconds) {
    this.length = Math.ceil(seconds * RATE);
    this.left = new Float32Array(this.length);
    this.right = new Float32Array(this.length);
    this.random = randomFrom(4735);
    this.kept = new Map();
  }

  /** `pan` -1 sol, 1 sağ. */
  put(samples, at, gain, pan = 0) {
    const start = Math.round(at * RATE), l = gain * Math.cos(((pan + 1) * Math.PI) / 4) * 1.19, r = gain * Math.sin(((pan + 1) * Math.PI) / 4) * 1.19;
    for (let i = Math.max(0, -start); i < samples.length && start + i < this.length; i++) {
      this.left[start + i] += samples[i] * l;
      this.right[start + i] += samples[i] * r;
    }
  }

  once(key, make) {
    if (!this.kept.has(key)) this.kept.set(key, make());
    return this.kept.get(key);
  }

  pluck(degree, at, gain, { seconds = 1.6, bright = 0.42, pan = 0 } = {}) {
    this.put(this.once(`p${degree}/${seconds}/${bright}`, () => pluckSamples(RATE, note(degree), seconds, bright)), at, gain, pan);
  }

  /** Perdesi ve süzgeci zamanla değişen ses: `shape(t, p)` => { freq, level, noise, cut } */
  tone(seconds, shape) {
    const out = new Float32Array(Math.round(seconds * RATE));
    let phase = 0, low = 0, band = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE, { freq = 0, level = 0, noise = 0, cut = 1200 } = shape(t, t / seconds);
      phase += (2 * Math.PI * freq) / RATE;
      let value = freq ? (Math.sin(phase) + 0.18 * Math.sin(phase * 2)) * level : 0;
      if (noise) {
        const open = 2 * Math.sin((Math.PI * Math.min(cut, 9000)) / RATE);
        low += open * band;
        band += open * (this.random() * 2 - 1 - low - 0.6 * band);
        value += band * noise;
      }
      out[i] = value * Math.min(1, i / 96, (out.length - i) / 480);
    }
    return out;
  }
}

const hill = (p) => Math.sin(Math.PI * Math.min(1, Math.max(0, p)));

/** Sahnedeki olayların sesleri: (karıştırıcı, an, güç, { pitch }) */
export const SOUNDS = {
  tick: (m, at, power, { pitch = 1 }) => m.put(m.once(`tick${pitch.toFixed(2)}`, () => m.tone(0.05, (t) => ({ freq: 1500 * pitch, level: Math.exp(-t * 130) }))), at, 0.16 * power, 0.1),
  switch: (m, at, power) => {
    m.put(m.tone(0.03, (t) => ({ noise: 1.6 * Math.exp(-t * 260), cut: 4200 })), at - 0.02, 0.8 * power);
    m.put(m.tone(0.16, (t) => ({ freq: 150 - 60 * t, level: Math.exp(-t * 34), noise: 0.7 * Math.exp(-t * 190), cut: 2600 })), at, 0.8 * power);
  },
  bloom: (m, at, power) => {
    [0, 4, 7, 11, 14, 18].forEach((degree, k) => m.pluck(degree, at + 0.05 + k * 0.05, 0.34 * power, { seconds: 2.8, bright: 0.5, pan: k % 2 ? 0.5 : -0.5 }));
    m.put(m.tone(1.3, (t) => ({ freq: 58 + 22 * Math.exp(-t * 9), level: Math.exp(-t * 3.4) })), at, 0.5 * power);
  },
  dive: (m, at, power) => m.put(m.tone(2.3, (t, p) => ({ freq: 190 * 2 ** (-1.7 * p), level: 0.3 * hill(p), noise: 0.75 * hill(p) ** 2, cut: 260 + 2600 * hill(p * 0.9) ** 2 })), at, 0.62 * power),
  rise: (m, at, power) => m.put(m.tone(1.4, (t, p) => ({ freq: 147 * 2 ** p, level: 0.34 * hill(p), noise: 0.2 * hill(p), cut: 500 + 2600 * p })), at, 0.5 * power),
  fall: (m, at, power) => {
    m.put(m.tone(1, (t, p) => ({ freq: 294 * 2 ** -p, level: 0.34 * hill(p) })), at, 0.5 * power);
    m.pluck(2, at + 0.1, 0.3 * power);
    m.pluck(-3, at + 0.34, 0.34 * power);
  },
  press: (m, at, power) => m.put(m.tone(1.5, (t, p) => ({ freq: 98 * 2 ** (-0.5 * p), level: 0.5 * hill(Math.sqrt(p)), noise: 0.22 * hill(p), cut: 300 + 500 * p })), at, 0.6 * power),
  draw: (m, at, power) => m.put(m.tone(1.1, (t, p) => ({ noise: 0.5 * hill(p) * (0.6 + 0.4 * Math.sin(t * 40)), cut: 3200 + 900 * p })), at, 0.16 * power, 0.5),
  tab: (m, at, power) => [11, 16].forEach((degree, k) => m.pluck(degree, at + k * 0.07, 0.22 * power, { seconds: 0.9, pan: -0.4 })),
  chime: (m, at, power) => [7, 11, 14].forEach((degree, k) => m.pluck(degree, at + k * 0.08, 0.34 * power, { pan: 0.3 })),
  dot: (m, at, power, { pitch = 2 }) => m.pluck([4, 7, 9, 11, 14][Math.round(pitch) - 1] ?? 9, at, 0.44 * power, { bright: 0.5, pan: 0.3 }),
  fly: (m, at, power) => {
    m.put(m.tone(0.95, (t, p) => ({ noise: 0.5 * hill(p) ** 2, cut: 500 + 2400 * p })), at, 0.34 * power, -0.2);
    m.pluck(9 + Math.floor(m.random() * 3) * 2, at + 0.93, 0.36 * power, { bright: 0.5, pan: -0.4 });
  },
  think: (m, at, power) => { for (let k = 0; k < 4; k++) m.put(m.once(`think${k % 2}`, () => m.tone(0.09, (t) => ({ freq: k % 2 ? 620 : 780, level: Math.exp(-t * 60) }))), at + k * 0.5, 0.2 * power, 0.2); },
  drop: (m, at, power) => m.put(m.tone(0.3, (t) => ({ freq: 420 + 900 * Math.exp(-t * 26), level: Math.exp(-t * 17) })), at, 0.34 * power, 0.2),
  beat: (m, at, power) => [0, 0.19].forEach((late, k) => m.put(m.tone(0.24, (t) => ({ freq: 48 + 46 * Math.exp(-t * 32), level: Math.exp(-t * 17) })), at + late, (k ? 0.5 : 0.8) * power)),
  wrong: (m, at, power) => [2, -1].forEach((degree, k) => m.pluck(degree, at + k * 0.16, 0.4 * power, { seconds: 1, bright: 0.3 })),
  win: (m, at, power) => {
    [4, 7, 9, 11, 14, 18].forEach((degree, k) => m.pluck(degree, at + k * 0.085, 0.4 * power, { seconds: 2.2, bright: 0.52, pan: k % 2 ? 0.45 : -0.45 }));
    m.put(m.tone(0.5, (t) => ({ freq: 73 + 30 * Math.exp(-t * 20), level: Math.exp(-t * 8) })), at, 0.5 * power);
  },
};

/** Oyunda o anda çalınan tek ses: [sol, sağ] örnekleri. */
export function single(name, pitch) {
  const mixer = new Mixer(3.4);
  SOUNDS[name]?.(mixer, 0.02, 1, { pitch });
  return [mixer.left, mixer.right];
}

/** Ağır ağır dolup boşalan akor zemini. */
function pad(m, chord, at, seconds, gain) {
  chord.slice(0, 3).forEach((degree, k) => {
    const out = new Float32Array(Math.round(seconds * RATE)), freq = note(degree - (k ? 0 : 7));
    for (const [times, level] of [[1, 1], [2, 0.3], [3, 0.11]]) for (const detune of [0.9975, 1.0025]) {
      const step = (2 * Math.PI * freq * times * detune) / RATE, turn = 2 * Math.cos(step);
      let before = Math.sin(-step), now = 0;
      for (let i = 0; i < out.length; i++) { out[i] += now * level; [before, now] = [now, turn * now - before]; }
    }
    for (let i = 0; i < out.length; i++) out[i] *= hill(i / out.length) ** 0.8;
    m.put(out, at, gain * (k ? 0.7 : 1), [0, -0.6, 0.6][k]);
  });
}

/**
 * Bütün film. `plan`: { seconds, sounds, lines, depth }; `depth[i]` i. karedeki yakınlık (0..1), yakındayken müzik boğuklaşır.
 * `clips[i]`: i. satırın 48 kHz tek kanal sesi ya da boş. Döner: { sides: [sol, sağ], mouth }
 */
export function score(plan, clips = []) {
  const bed = new Mixer(plan.seconds), top = new Mixer(plan.seconds), spoken = clips.some(Boolean);
  const begin = plan.sounds.find(({ name, at }) => at < 6 && (name === 'switch' || name === 'bloom'))?.at ?? 0.5, end = plan.seconds - 2.2;
  // Başlangıç: karanlıkta tek, derin bir uğultu.
  pad(bed, [0, 4, 7], 0, Math.min(begin + 2.5, plan.seconds), 0.05);
  const bar = BEAT * 16;
  for (let n = 0, at = begin; at < end; n++, at += bar) pad(bed, CHORDS[n % CHORDS.length], at - 0.4, Math.min(bar + 1.8, plan.seconds - at), 0.046);
  for (let beat = 0, at = begin; at < end; beat += 1, at = begin + beat * BEAT) {
    const chord = CHORDS[Math.floor(beat / 16) % CHORDS.length], step = beat % 8;
    if (step === 0) bed.pluck(chord[0] - 7, at, 0.52, { seconds: 2.6 });
    if (bed.random() < (step % 2 ? 0.4 : 0.8)) bed.pluck(chord[[0, 1, 2, 3, 2, 1, 3, 2][step]], at + bed.random() * 0.012, 0.27 * (0.7 + bed.random() * 0.5), { pan: (bed.random() - 0.5) * 1.3 });
  }
  for (const { name, at, power, ...more } of plan.sounds) SOUNDS[name]?.(top, at, power, more);

  // Seslendirme: her satırın en yüksek noktası aynı düzeye gelir; ağız bu sesi izler.
  const voice = new Float32Array(bed.length), mouth = spoken ? new Float32Array(Math.ceil(plan.seconds * FPS) + 2) : null, size = RATE / FPS;
  plan.lines.forEach(({ start }, i) => {
    const samples = clips[i];
    if (!samples) return;
    let peak = 0.05;
    for (const value of samples) peak = Math.max(peak, Math.abs(value));
    const gain = 0.86 / peak, from = Math.round(start * RATE);
    for (let j = 0; j < samples.length && from + j < voice.length; j++) voice[from + j] += samples[j] * gain;
    for (let at = 0; at < samples.length; at += size) {
      let sum = 0;
      for (let j = at; j < at + size && j < samples.length; j++) sum += (samples[j] * gain) ** 2;
      mouth[Math.round((from + at) / size)] = Math.min(1, Math.sqrt(sum / size) * 4.6);
    }
  });

  const out = [new Float32Array(bed.length), new Float32Array(bed.length)], music = spoken ? 0.17 : 1, effects = spoken ? 0.34 : 1;
  [[bed.left, top.left], [bed.right, top.right]].forEach(([low, high], side) => {
    let a = 0, b = 0, duck = 1, open = 1, deep = 0;
    for (let i = 0; i < low.length; i++) {
      if (i % 240 === 0) {
        const frame = Math.floor(i / size);
        deep += ((plan.depth?.[frame] ?? 0) - deep) * 0.02;
        open = 1 - Math.exp((-2 * Math.PI * 9000 * 0.075 ** deep) / RATE);
        // Anlatım sürerken müzik biraz daha çekilir.
        duck += ((mouth?.[frame] ? 0.6 : 1) - duck) * 0.03;
      }
      a += (low[i] - a) * open;
      b += (a - b) * open;
      out[side][i] = b * (1 + 0.35 * deep) * music * duck + high[i] * effects + voice[i];
    }
  });
  master(out, spoken ? -15 : -20);
  const ending = Math.min(out[0].length, RATE * 1.4);
  for (const side of out) for (let i = 0; i < ending; i++) side[side.length - 1 - i] *= (i / ending) ** 0.8;
  return { sides: out, mouth };
}

/** Ortalama düzeyi `target` dBFS'ye çeker, tepeleri 25 ms önceden görüp yumuşakça indirir. */
function master(sides, target, ceiling = 0.84) {
  const [l, r] = sides, size = RATE / 5, powers = [];
  for (let from = 0; from + size <= l.length; from += size) {
    let sum = 0;
    for (let i = from; i < from + size; i++) sum += (l[i] * l[i] + r[i] * r[i]) / 2;
    powers.push(sum / size);
  }
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length);
  const floor = mean(powers) * 0.1, gain = Math.min(12, 10 ** (target / 20) / Math.sqrt(mean(powers.filter((power) => power > floor)) + 1e-12));
  const hop = RATE / 1000, reach = 25, count = Math.ceil(l.length / hop) + 1, need = new Float32Array(count).fill(1), low = new Float32Array(count), soft = new Float32Array(count);
  for (let i = 0; i < l.length; i++) {
    const allowed = ceiling / (Math.max(Math.abs(l[i]), Math.abs(r[i])) * gain + 1e-9), at = Math.floor(i / hop);
    if (allowed < need[at]) need[at] = allowed;
  }
  for (let i = 0; i < count; i++) {
    let least = 1;
    for (let k = Math.max(0, i - reach - 1); k <= Math.min(count - 1, i + reach + 1); k++) least = Math.min(least, need[k]);
    low[i] = least;
  }
  for (let i = 0; i < count; i++) {
    let sum = 0, n = 0;
    for (let k = Math.max(0, i - reach); k <= Math.min(count - 1, i + reach); k++) { sum += low[k]; n += 1; }
    soft[i] = sum / n;
  }
  for (let i = 0; i < l.length; i++) {
    const at = Math.floor(i / hop), part = i / hop - at, level = gain * (soft[at] + (soft[Math.min(count - 1, at + 1)] - soft[at]) * part);
    l[i] *= level;
    r[i] *= level;
  }
}
