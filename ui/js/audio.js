// Ses motoru. Hiç ses dosyası yok: lir telleri (Karplus-Strong), davul, deniz ve
// efektlerin tamamı açılışta hesaplanır.

import { note, pluckSamples } from './strings.js';

const RATE = 44100;
let ctx = null;
let sfxBus, musicBus, room;
let volumes = { sfx: 0.7, music: 0.35 };
const cache = new Map();

function render(seconds, sample) {
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * RATE), RATE);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = sample(i / RATE, i);
  return buffer;
}

function pluck(freq, seconds = 1.8, brightness = 0.55) {
  const key = `p${freq.toFixed(1)}-${seconds}-${brightness}`;
  if (!cache.has(key)) {
    const samples = pluckSamples(RATE, freq, seconds, brightness);
    const buffer = ctx.createBuffer(1, samples.length, RATE);
    buffer.copyToChannel(samples, 0);
    cache.set(key, buffer);
  }
  return cache.get(key);
}

function noise(name, seconds, shape) {
  if (!cache.has(name)) cache.set(name, render(seconds, (t) => (Math.random() * 2 - 1) * shape(t)));
  return cache.get(name);
}

function play(buffer, { gain = 1, at = 0, rate = 1, pan = 0, filter, bus = sfxBus } = {}) {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  const level = ctx.createGain();
  level.gain.value = gain;
  const side = ctx.createStereoPanner();
  side.pan.value = pan;
  let last = source;
  if (filter) {
    const node = ctx.createBiquadFilter();
    node.type = filter.type;
    node.Q.value = filter.q ?? 0.8;
    node.frequency.setValueAtTime(filter.from, ctx.currentTime + at);
    if (filter.to) node.frequency.exponentialRampToValueAtTime(filter.to, ctx.currentTime + at + filter.time);
    last = last.connect(node);
  }
  last.connect(level).connect(side).connect(bus);
  source.start(ctx.currentTime + at);
  return source;
}

const lyre = (degree, options) => play(pluck(note(degree)), options);

function drum(at = 0, gain = 0.8, pitch = 92) {
  const tone = ctx.createOscillator();
  const level = ctx.createGain();
  const start = ctx.currentTime + at;
  tone.frequency.setValueAtTime(pitch * 1.8, start);
  tone.frequency.exponentialRampToValueAtTime(pitch, start + 0.07);
  level.gain.setValueAtTime(gain, start);
  level.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
  tone.connect(level).connect(sfxBus);
  tone.start(start);
  tone.stop(start + 0.45);
  play(noise('skin', 0.06, (t) => Math.exp(-t * 90)), { at, gain: gain * 0.35, filter: { type: 'lowpass', from: 1800 } });
}

const whoosh = (from, to, time, gain) => play(
  noise('air', 1.2, (t) => Math.sin(Math.min(1, t / 0.5) * Math.PI / 2) * Math.exp(-Math.max(0, t - 0.3) * 5)),
  { gain, filter: { type: 'bandpass', q: 1.4, from, to, time } },
);

const EFFECTS = {
  hover: () => play(pluck(note(14), 0.12, 0.3), { gain: 0.1 }),
  tap: () => {
    play(noise('wood', 0.05, (t) => Math.exp(-t * 130)), { gain: 0.5, filter: { type: 'bandpass', from: 1100, q: 3 } });
    lyre(7, { gain: 0.16 });
  },
  type: () => play(noise('reed', 0.03, (t) => Math.exp(-t * 200)), { gain: 0.12, filter: { type: 'bandpass', from: 2600 + Math.random() * 900, q: 4 } }),
  open: () => { whoosh(300, 1700, 0.45, 0.3); lyre(4, { gain: 0.3, at: 0.08 }); lyre(8, { gain: 0.26, at: 0.17 }); },
  close: () => whoosh(1500, 260, 0.35, 0.22),
  page: () => play(noise('page', 0.38, (t) => (0.35 + 0.65 * Math.abs(Math.sin(t * 38))) * Math.exp(-t * 8)), { gain: 0.42, filter: { type: 'highpass', from: 900, to: 3400, time: 0.3 } }),
  correct: () => [7, 9, 11].forEach((degree, i) => lyre(degree, { gain: 0.5, at: i * 0.075, pan: i * 0.25 - 0.25 })),
  combo: (n = 2) => [7, 9, 11, 14].forEach((degree, i) => lyre(degree + Math.min(n, 7) - 2, { gain: 0.46, at: i * 0.06 })),
  wrong: () => { play(pluck(note(-3), 0.5, 0.25), { gain: 0.7 }); play(pluck(note(-2), 0.5, 0.25), { gain: 0.5, at: 0.02 }); drum(0.02, 0.5, 70); },
  heart: () => { drum(0, 0.55, 60); drum(0.16, 0.38, 54); },
  coin: () => [16, 21].forEach((degree, i) => play(pluck(note(degree), 0.7, 0.9), { gain: 0.3, at: i * 0.07 })),
  step: () => { play(noise('stone', 0.5, (t) => Math.exp(-t * 7) * (0.6 + 0.4 * Math.sin(t * 160))), { gain: 0.5, filter: { type: 'lowpass', from: 700, to: 180, time: 0.4 } }); drum(0.3, 0.7, 64); lyre(7, { at: 0.34, gain: 0.4 }); lyre(11, { at: 0.42, gain: 0.4 }); },
  // Oylama pulu: dolu mil "tak", oyuk mil "tok".
  ballot: (met) => { drum(0, 0.4, met ? 150 : 88); play(pluck(note(met ? 14 : 3), 0.6, 0.9), { gain: 0.34 }); },
  fanfare: () => {
    [0, 4, 7, 9, 11, 14].forEach((degree, i) => { lyre(degree, { gain: 0.55, at: i * 0.11, pan: (i % 2) * 0.5 - 0.25 }); });
    [0, 7, 11, 14, 18].forEach((degree) => lyre(degree, { gain: 0.42, at: 0.86 }));
    drum(0, 0.6, 70); drum(0.44, 0.6, 70); drum(0.86, 0.9, 62);
  },
  journey: () => { [0, 2, 4, 7, 9, 11, 14, 16, 18].forEach((degree, i) => lyre(degree, { gain: 0.42, at: i * 0.085 })); whoosh(240, 2400, 1, 0.32); drum(0.8, 0.8, 58); },
};

/** Efekt çalar. Ses henüz açılmadıysa sessizce geçer. */
export function sfx(name, ...args) {
  if (ctx?.state === 'running' && volumes.sfx > 0) EFFECTS[name]?.(...args);
}

// ---- Arka plan müziği: dem sesi, deniz ve rastgele gezinen lir -------------------

let music = null;

function startMusic() {
  if (music) return;
  const drone = [73.42, 110, 146.83].map((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = i === 2 ? 'sine' : 'triangle';
    osc.frequency.value = freq * (1 + i * 0.0012);
    const level = ctx.createGain();
    level.gain.value = [0.085, 0.05, 0.028][i];
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 420;
    osc.connect(soft).connect(level).connect(musicBus);
    osc.start();
    return osc;
  });

  const sea = ctx.createBufferSource();
  let brown = 0;
  sea.buffer = render(9, () => (brown = (brown + (Math.random() * 2 - 1) * 0.035) / 1.02) * 3);
  sea.loop = true;
  const surf = ctx.createGain();
  surf.gain.value = 0.1;
  const swell = ctx.createOscillator();
  const depth = ctx.createGain();
  swell.frequency.value = 0.09;
  depth.gain.value = 0.06;
  swell.connect(depth).connect(surf.gain);
  sea.connect(surf).connect(musicBus);
  sea.start();
  swell.start();

  let degree = 7;
  const wander = () => {
    if (ctx.state === 'running' && volumes.music > 0) {
      const count = Math.random() < 0.3 ? 3 : 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < count; i++) {
        degree += [-2, -1, -1, 1, 1, 2, 4, -4][Math.floor(Math.random() * 8)];
        degree = degree < 1 ? 4 : degree > 15 ? 11 : degree;
        lyre(degree, { gain: 0.14 + Math.random() * 0.1, at: i * 0.32, pan: Math.random() - 0.5, bus: musicBus });
      }
      if (Math.random() < 0.35) lyre(0, { gain: 0.2, bus: musicBus });
    }
    music.timer = setTimeout(wander, 1500 + Math.random() * 2600);
  };
  music = { drone, sea, swell, timer: setTimeout(wander, 900) };
}

function reverb() {
  const seconds = 2.4;
  const node = ctx.createConvolver();
  const buffer = ctx.createBuffer(2, seconds * RATE, RATE);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.2;
  }
  node.buffer = buffer;
  return node;
}

/** İlk tıklamada çağrılır: tarayıcı motoru daha önce ses çalmaya izin vermez. */
export function unlock() {
  if (!ctx) {
    ctx = new AudioContext({ sampleRate: RATE });
    const out = ctx.createDynamicsCompressor();
    out.connect(ctx.destination);
    sfxBus = ctx.createGain();
    musicBus = ctx.createGain();
    room = reverb();
    const wet = ctx.createGain();
    wet.gain.value = 0.32;
    sfxBus.connect(out);
    musicBus.connect(out);
    sfxBus.connect(room);
    musicBus.connect(room);
    room.connect(wet).connect(out);
    musicBus.gain.value = 0;
    sfxBus.gain.value = volumes.sfx;
    startMusic();
  }
  ctx.resume();
  setVolumes(volumes);
}

export function setVolumes({ sfx: effects, music: ambience }) {
  volumes = { sfx: effects, music: ambience };
  if (!ctx) return;
  sfxBus.gain.setTargetAtTime(effects, ctx.currentTime, 0.05);
  musicBus.gain.setTargetAtTime(ducked ? 0 : ambience, ctx.currentTime, 0.6);
}

let ducked = false;

/** Ders videosu oynarken müzik susar. */
export function duck(on) {
  ducked = on;
  setVolumes(volumes);
}

// Pencere arka plandayken müzik çalmaya devam etmesin.
document.addEventListener('visibilitychange', () => {
  if (ctx) document.hidden ? ctx.suspend() : ctx.resume();
});
