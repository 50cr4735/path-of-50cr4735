// Ses motoru. Hiç ses dosyası yok: synth telleri, davul, hava ve efektlerin tamamı
// açılışta hesaplanır.

import { note, pluckSamples } from './synth.js';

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

const key = (degree, options) => play(pluck(note(degree)), options);

/** Kayan saf ton: bip, uyarı, enerji düşmesi. */
function beep(from, to, time, { gain = 0.2, at = 0, type = 'sine' } = {}) {
  const tone = ctx.createOscillator();
  const level = ctx.createGain();
  const start = ctx.currentTime + at;
  tone.type = type;
  tone.frequency.setValueAtTime(from, start);
  tone.frequency.exponentialRampToValueAtTime(to, start + time);
  level.gain.setValueAtTime(0.0001, start);
  level.gain.exponentialRampToValueAtTime(gain, start + 0.006);
  level.gain.exponentialRampToValueAtTime(0.0001, start + time);
  tone.connect(level).connect(sfxBus);
  tone.start(start);
  tone.stop(start + time + 0.02);
}

function drum(at = 0, gain = 0.8, pitch = 92) {
  beep(pitch * 2.2, pitch, 0.42, { at, gain });
  play(noise('skin', 0.06, (t) => Math.exp(-t * 90)), { at, gain: gain * 0.35, filter: { type: 'lowpass', from: 1800 } });
}

const whoosh = (from, to, time, gain, at = 0) => play(
  noise('air', 1.2, (t) => Math.sin(Math.min(1, t / 0.5) * Math.PI / 2) * Math.exp(-Math.max(0, t - 0.3) * 5)),
  { gain, at, filter: { type: 'bandpass', q: 1.4, from, to, time } },
);

const crackle = (gain, at = 0) => play(
  noise('static', 0.3, (t) => (Math.sin(t * 410) * Math.sin(t * 173) > 0.1 ? 1 : 0.12) * Math.exp(-t * 9)),
  { gain, at, filter: { type: 'bandpass', from: 2300, q: 0.7 } },
);

const EFFECTS = {
  hover: () => play(pluck(note(21), 0.1, 0.3), { gain: 0.1 }),
  tap: () => { beep(1500, 900, 0.05, { gain: 0.14 }); key(7, { gain: 0.16 }); },
  type: () => beep(1900 + Math.random() * 900, 1700, 0.022, { gain: 0.035 }),
  open: () => { whoosh(300, 2100, 0.45, 0.3); key(4, { gain: 0.3, at: 0.08 }); key(8, { gain: 0.28, at: 0.17 }); },
  close: () => whoosh(1700, 260, 0.35, 0.22),
  page: () => { whoosh(700, 3600, 0.28, 0.24); beep(900, 1500, 0.09, { gain: 0.05, at: 0.05 }); },
  correct: () => [7, 9, 11].forEach((degree, i) => key(degree, { gain: 0.55, at: i * 0.075, pan: i * 0.25 - 0.25 })),
  combo: (n = 2) => [7, 9, 11, 14].forEach((degree, i) => key(degree + Math.min(n, 7) - 2, { gain: 0.5, at: i * 0.06 })),
  wrong: () => { beep(190, 82, 0.4, { gain: 0.22, type: 'sawtooth' }); crackle(0.4); drum(0.02, 0.4, 62); },
  cell: () => { beep(520, 130, 0.34, { gain: 0.16, type: 'triangle' }); crackle(0.2, 0.05); },
  core: () => [16, 21].forEach((degree, i) => play(pluck(note(degree), 0.7, 0.8), { gain: 0.34, at: i * 0.07 })),
  step: () => { whoosh(160, 900, 0.35, 0.35); drum(0.26, 0.7, 58); key(7, { at: 0.3, gain: 0.42 }); key(11, { at: 0.38, gain: 0.42 }); },
  // Değerlendirme ölçütü: karşılandıysa parlak, eksikse boğuk.
  verdict: (met) => { drum(0, 0.36, met ? 130 : 78); play(pluck(note(met ? 14 : 3), 0.6, 0.8), { gain: 0.36 }); },
  // Oyun: geri sayım, başlangıç, doğru yakalama (`n` arttıkça incelir), kartın dönmesi.
  tick: () => beep(880, 870, 0.07, { gain: 0.3 }),
  go: () => { beep(880, 1760, 0.22, { gain: 0.26 }); whoosh(400, 2600, 0.4, 0.26); },
  catch: (n = 0) => play(pluck(note(9 + Math.min(n, 12)), 0.5, 0.7), { gain: 1.05 }),
  flip: () => { whoosh(900, 2400, 0.14, 0.16); beep(1200, 1500, 0.05, { gain: 0.06 }); },
  fanfare: () => {
    [0, 4, 7, 9, 11, 14].forEach((degree, i) => { key(degree, { gain: 0.55, at: i * 0.11, pan: (i % 2) * 0.5 - 0.25 }); });
    [0, 7, 11, 14, 18].forEach((degree) => key(degree, { gain: 0.42, at: 0.86 }));
    drum(0, 0.6, 62); drum(0.44, 0.6, 62); drum(0.86, 0.9, 54); whoosh(300, 3000, 0.8, 0.24, 0.1);
  },
  journey: () => { [0, 2, 4, 7, 9, 11, 14, 16, 18].forEach((degree, i) => key(degree, { gain: 0.42, at: i * 0.085 })); whoosh(240, 2800, 1, 0.34); drum(0.8, 0.8, 52); },
};

/** Efekt çalar. Ses henüz açılmadıysa sessizce geçer. */
export function sfx(name, ...args) {
  if (ctx?.state === 'running' && volumes.sfx > 0) EFFECTS[name]?.(...args);
}

/** Hazır örnekleri çalar; `make()` bir kez çağrılır ve { rate, sides: [sol, sağ] } verir. */
export function clip(name, make, gain = 1) {
  if (ctx?.state !== 'running' || volumes.sfx <= 0) return;
  if (!cache.has(name)) {
    const { rate, sides } = make(), buffer = ctx.createBuffer(sides.length, sides[0].length, rate);
    sides.forEach((side, channel) => buffer.copyToChannel(side, channel));
    cache.set(name, buffer);
  }
  play(cache.get(name), { gain });
}

// ---- Arka plan müziği: nefes alan dem sesi, hafif hava ve gezinen synth ----------

let music = null;

function startMusic() {
  if (music) return;
  const sweep = ctx.createBiquadFilter();
  sweep.type = 'lowpass';
  sweep.frequency.value = 340;
  sweep.Q.value = 2.2;
  sweep.connect(musicBus);
  const breath = ctx.createOscillator();
  const depth = ctx.createGain();
  breath.frequency.value = 0.055;
  depth.gain.value = 170;
  breath.connect(depth).connect(sweep.frequency);
  breath.start();
  for (const [freq, level] of [[73.42, 0.05], [73.8, 0.05], [110, 0.03], [146.5, 0.018]]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = level;
    osc.connect(gain).connect(sweep);
    osc.start();
  }

  const air = ctx.createBufferSource();
  let brown = 0;
  air.buffer = render(9, () => (brown = (brown + (Math.random() * 2 - 1) * 0.035) / 1.02) * 3);
  air.loop = true;
  const level = ctx.createGain();
  level.gain.value = 0.045;
  air.connect(level).connect(musicBus);
  air.start();

  let degree = 7;
  const wander = () => {
    if (ctx.state === 'running' && volumes.music > 0) {
      const count = Math.random() < 0.3 ? 3 : 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < count; i++) {
        degree += [-2, -1, -1, 1, 1, 2, 4, -4][Math.floor(Math.random() * 8)];
        degree = degree < 1 ? 4 : degree > 15 ? 11 : degree;
        const gain = 0.13 + Math.random() * 0.09, pan = Math.random() - 0.5, at = i * 0.36;
        // Her notanın ardından uzaktan iki yankısı gelir.
        for (let echo = 0; echo < 3; echo++) key(degree, { gain: gain * 0.42 ** echo, at: at + echo * 0.42, pan: pan * (1 - echo * 0.8), bus: musicBus });
      }
      if (Math.random() < 0.35) key(0, { gain: 0.2, bus: musicBus });
    }
    music.timer = setTimeout(wander, 1700 + Math.random() * 2800);
  };
  music = { timer: setTimeout(wander, 900) };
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
