// Ders videosunu çizen ve sıkıştıran işçi. Arayüz bu sırada akıcı kalır.
import { FPS, timeline } from './timeline.js';
import { RATE, mix } from './mix.js';
import { Film, H, W } from './scenes.js';

const FONTS = [['Regular', {}], ['Italic', { style: 'italic' }], ['Semibold', { weight: '600' }], ['Bold', { weight: '700' }]];
const BATCH = 1 << 19;
/** Rust'a gönderilip henüz yazılmamış paket sınırı. */
const IN_FLIGHT = 6;

let pending = 0, wake, running = false, closing = false;
const encoders = new Set();

const send = (message, transfer = []) => self.postMessage(message, transfer);
const base64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)));

/** Sıkıştırılmış parçaları `boyut | süre | anahtar | veri` dizisi olarak biriktirir. */
class Track {
  constructor(name) {
    this.name = name;
    this.reset();
  }

  reset() {
    this.buffer = new Uint8Array(BATCH + (1 << 18));
    this.length = 0;
  }

  add(chunk, duration) {
    if (this.length + chunk.byteLength + 9 > this.buffer.length) this.flush();
    if (chunk.byteLength + 9 > this.buffer.length) this.buffer = new Uint8Array(chunk.byteLength + 9);
    const view = new DataView(this.buffer.buffer);
    view.setUint32(this.length, chunk.byteLength, true);
    view.setUint32(this.length + 4, duration, true);
    this.buffer[this.length + 8] = chunk.type === 'key' ? 1 : 0;
    chunk.copyTo(this.buffer.subarray(this.length + 9));
    this.length += chunk.byteLength + 9;
    if (this.length > BATCH) this.flush();
  }

  flush() {
    if (!this.length) return;
    pending += 1;
    const data = this.buffer.slice(0, this.length);
    send({ type: 'samples', track: this.name, data }, [data.buffer]);
    this.reset();
  }
}

async function videoEncoder(track, format, fail) {
  const base = { width: W, height: H, framerate: FPS, bitrate: 1_500_000, latencyMode: 'quality' };
  const options = [
    { ...base, codec: 'avc1.64001f', avc: { format: 'avc' } },
    { ...base, codec: 'avc1.4d001f', avc: { format: 'avc' } },
    { ...base, codec: 'avc1.42001f', avc: { format: 'avc' } },
    { ...base, codec: 'vp09.00.31.08' },
  ];
  for (const config of options) {
    if (!(await VideoEncoder.isConfigSupported(config).catch(() => ({}))).supported) continue;
    format.video = config.codec.startsWith('avc') ? 'avc' : 'vp9';
    format.vp9_level = 31;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        const description = meta?.decoderConfig?.description;
        if (description && !format.video_config) format.video_config = base64(description.buffer ? description.buffer.slice(description.byteOffset, description.byteOffset + description.byteLength) : description);
        track.add(chunk, 1);
      },
      error: fail,
    });
    encoders.add(encoder);
    encoder.configure(config);
    return encoder;
  }
  throw new Error('video kodlayici yok');
}

async function encodeAudio(samples, track, format, fail) {
  const base = { sampleRate: RATE, numberOfChannels: 1, bitrate: 96_000 };
  for (const codec of ['mp4a.40.2', 'opus']) {
    const config = { ...base, codec };
    if (!(await AudioEncoder.isConfigSupported(config).catch(() => ({}))).supported) continue;
    const aac = codec !== 'opus', size = aac ? 1024 : 960;
    format.audio = { codec: aac ? 'aac' : 'opus', config: '', pre_skip: 0, sample_rate: RATE, channels: 1 };
    const encoder = new AudioEncoder({
      output: (chunk, meta) => {
        const description = meta?.decoderConfig?.description;
        if (description && !format.audio.config) {
          const bytes = new Uint8Array(description.buffer ?? description, description.byteOffset ?? 0, description.byteLength);
          format.audio.config = base64(bytes);
          // OpusHead: atlanacak ilk örnek sayısı 10. bayttadır.
          if (!aac && bytes.length > 12) format.audio.pre_skip = bytes[10] | (bytes[11] << 8);
        }
        track.add(chunk, size);
      },
      error: fail,
    });
    encoders.add(encoder);
    encoder.configure(config);
    const step = size * 48;
    for (let at = 0; at < samples.length; at += step) {
      const data = samples.slice(at, at + step);
      const block = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: data.length, numberOfChannels: 1, timestamp: Math.round((at * 1e6) / RATE), data });
      encoder.encode(block);
      block.close();
    }
    await encoder.flush();
    encoder.close();
    return;
  }
  format.audio = null;
}

async function run({ script, voice, clips, lang, labels, base }) {
  await Promise.all(FONTS.map(async ([name, options]) => {
    const face = new FontFace('Libertinus Serif', `url(${base}assets/fonts/LibertinusSerif-${name}.otf)`, options);
    self.fonts.add(await face.load());
  }));
  let failure;
  const fail = (error) => { failure ??= error; };
  const plan = timeline(script, voice);
  const { samples, mouth } = mix(plan, clips);
  const format = { width: W, height: H, timescale: FPS, video_config: '' };
  const picture = new Track('video'), sound = new Track('audio');
  await encodeAudio(samples, sound, format, fail);
  sound.flush();

  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d', { alpha: false });
  const film = new Film(ctx, { plan, lang, labels, mouth });
  const encoder = await videoEncoder(picture, format, fail);
  const frames = Math.round(plan.seconds * FPS);
  let shown = 0;
  for (let n = 0; n < frames; n++) {
    if (closing) throw new Error('durduruldu');
    if (failure) throw failure;
    film.draw(n / FPS);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    encoder.encode(frame, { keyFrame: n % (FPS * 3) === 0 });
    frame.close();
    while (encoder.encodeQueueSize > 6) await new Promise((resolve) => { encoder.addEventListener('dequeue', resolve, { once: true }); });
    while (pending >= IN_FLIGHT && !closing) await new Promise((resolve) => { wake = resolve; });
    if (performance.now() - shown > 450) {
      shown = performance.now();
      const preview = await createImageBitmap(canvas, { resizeWidth: 640, resizeHeight: 360 });
      send({ type: 'progress', progress: n / frames, preview }, [preview]);
    }
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  picture.flush();
  send({ type: 'done', format });
}

function shut() {
  for (const encoder of encoders) if (encoder.state !== 'closed') encoder.close();
  send({ type: 'closed' });
}

self.onmessage = ({ data }) => {
  if (data.type === 'written') {
    pending -= 1;
    wake?.();
    wake = undefined;
  } else if (data.type === 'close') {
    closing = true;
    wake?.();
    if (!running) shut();
  } else {
    running = true;
    run(data)
      .catch((error) => send({ type: 'failed', message: String(error?.stack ?? error) }))
      .finally(() => {
        running = false;
        if (closing) shut();
      });
  }
};
