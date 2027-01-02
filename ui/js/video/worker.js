// Ders videosunu sıkıştıran işçi. Hazır sahneleri kendi çizer, yapay zekânın yazdığı filmin karelerini kilitli alandan alır.
import { FPS as SMOOTH } from '../lab/flow.js';
import { SOUNDS, score } from '../lab/score.js';
import { loadPortrait } from '../portrait.js';
import { H, W } from './look.js';
import { RATE, mix } from './mix.js';
import { Planes } from './planes.js';
import { Film } from './scenes.js';
import { FPS, timeline } from './timeline.js';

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

/** `longs`: kodlayıcıya giren karelerin süreleri; kareler girdikleri sırayla çıkar. */
async function videoEncoder(track, format, { width, height, rate, bitrate }, longs, fail) {
  const large = height > 720, base = { width, height, framerate: rate, bitrate, latencyMode: 'quality' };
  const profiles = ['avc1.6400', 'avc1.4d00', 'avc1.4200'].map((name) => name + (large ? '2a' : '1f'));
  // İşlemcide sıkıştırmak hem daha hızlı hem de ekran kartı sürücülerinden bağımsızdır.
  const options = [
    ...['prefer-software', 'no-preference'].flatMap((hardwareAcceleration) => profiles.map((codec) => ({ ...base, codec, hardwareAcceleration, avc: { format: 'avc' } }))),
    { ...base, codec: large ? 'vp09.00.41.08' : 'vp09.00.31.08' },
  ];
  for (const config of options) {
    if (!(await VideoEncoder.isConfigSupported(config).catch(() => ({}))).supported) continue;
    format.video = config.codec.startsWith('avc') ? 'avc' : 'vp9';
    format.vp9_level = large ? 41 : 31;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        const description = meta?.decoderConfig?.description;
        if (description && !format.video_config) format.video_config = base64(description.buffer ? description.buffer.slice(description.byteOffset, description.byteOffset + description.byteLength) : description);
        track.add(chunk, longs.shift() ?? 1);
      },
      error: fail,
    });
    encoders.add(encoder);
    encoder.configure(config);
    return encoder;
  }
  throw new Error('video kodlayici yok');
}

/** `sides`: bir ya da iki kanalın örnekleri. */
async function encodeAudio(sides, track, format, fail) {
  const channels = sides.length, base = { sampleRate: RATE, numberOfChannels: channels, bitrate: channels * 80_000 };
  for (const codec of ['mp4a.40.2', 'opus']) {
    const config = { ...base, codec };
    if (!(await AudioEncoder.isConfigSupported(config).catch(() => ({}))).supported) continue;
    const aac = codec !== 'opus', size = aac ? 1024 : 960;
    format.audio = { codec: aac ? 'aac' : 'opus', config: '', pre_skip: 0, sample_rate: RATE, channels };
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
    const step = size * 48, { length } = sides[0];
    for (let at = 0; at < length; at += step) {
      const count = Math.min(step, length - at), data = new Float32Array(count * channels);
      sides.forEach((side, i) => data.set(side.subarray(at, at + count), i * count));
      const block = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: count, numberOfChannels: channels, timestamp: Math.round((at * 1e6) / RATE), data });
      encoder.encode(block);
      block.close();
    }
    await encoder.flush();
    encoder.close();
    return;
  }
  format.audio = null;
}

/** Kareler burada çizilir: hazır sahne düzenleriyle kurulan ders. */
async function drawn({ script, voice, clips, lang, labels, base }, fail) {
  // Formüller matematik yazısıyla dizilir.
  const face = new FontFace('Libertinus Serif', `url(${base}assets/fonts/LibertinusSerif-Semibold.otf)`, { weight: '600' });
  self.fonts.add(await face.load());
  const portrait = await loadPortrait(base), plan = timeline(script, voice), { samples, mouth } = mix(plan, clips);
  const canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d', { alpha: false }), count = Math.round(plan.seconds * FPS);
  // Ekran kartı sıfırlanınca tuval boşalır, kodlayıcıdaki kareler de hiç bitmez: yarım film bırakılır.
  canvas.addEventListener('contextlost', () => fail(new Error('ekran karti sifirlandi')));
  const film = new Film(ctx, { plan, lang, labels, mouth, portrait });
  return {
    width: W, height: H, rate: FPS, bitrate: 2_000_000, count, sides: [samples],
    async *frames() {
      for (let n = 0; n < count; n++) {
        film.draw(n / FPS);
        yield { image: canvas, n, long: 1 };
      }
    },
  };
}

/** Kareler kilitli alandan gelir: yapay zekânın yazdığı film. Oradan gelen her şey yalnızca veridir ve denetlenir. */
async function received({ port, clips, patient }, fail) {
  /** Bir kareye bundan çok süre (ms) giderse film 30 kareye iner; gelişmiş ayarda beklemek baştan göze alınmıştır. */
  const [often, once] = patient ? [60, 90] : [23, 30];
  const inbox = [], within = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;
  let knock = null, silence;
  // Alan uzun süre ses vermezse film bırakılır.
  const listen = (seconds = 30) => {
    clearTimeout(silence);
    silence = setTimeout(() => fail(new Error('film programi yanit vermiyor')), seconds * 1000);
  };
  port.onmessage = ({ data }) => {
    listen();
    if (data?.type === 'failed') return void fail(new Error(String(data.message).slice(0, 600)));
    inbox.push(data);
    knock?.();
  };
  const next = async () => {
    while (!inbox.length && !closing) await new Promise((resolve) => { knock = resolve; });
    return inbox.shift();
  };
  // Uzun film, ilk iletisinden önce baştan sona yürütülür.
  listen(120);
  const plan = await next();
  if (plan?.type !== 'plan' || !within(plan.seconds, 1, 1300) || !within(plan.width, 640, 1920) || plan.width * 9 !== plan.height * 16) throw new Error('film plani gecersiz');
  const { width, height, seconds } = plan, sounds = [].concat(plan.sounds ?? []).slice(0, 9000)
    .filter(({ name, at, power }) => Object.hasOwn(SOUNDS, name) && within(at, 0, seconds) && within(power, 0, 1))
    .map(({ name, at, power, pitch }) => ({ name, at, power, pitch: within(pitch, 0.1, 9) ? pitch : undefined }));
  const lines = clips.map((_, i) => ({ start: within(plan.lines?.[i]?.start, 0, seconds) ? plan.lines[i].start : seconds }));
  const { sides, mouth } = score({ seconds, sounds, lines, depth: plan.depth instanceof Float32Array ? plan.depth : null }, clips);
  // Uzun filmin müziği kurulurken işçi ileti alamaz; geçen süre alanın sessizliği değildir.
  listen(120);
  const chapters = [].concat(plan.chapters ?? []).slice(0, 60).filter(({ at }) => within(at, 0, seconds)).map(({ name, at }) => ({ name: String(name).slice(0, 80), at }));
  port.postMessage({ type: 'score', mouth });
  const count = Math.round(seconds * SMOOTH);
  return {
    width, height, rate: SMOOTH, bitrate: 5_000_000, count, sides, chapters,
    async *frames() {
      let last = performance.now(), took = [], drawn = 0, every = 1, slow = 0;
      for (let at = -1; ;) {
        const { type, n, every: long, image } = (await next()) ?? {};
        if (type === 'end' || closing) return void clearTimeout(silence);
        if (type !== 'frame' || !(image instanceof ImageBitmap) || image.width !== width || image.height !== height || !Number.isInteger(n) || n <= at || n >= count) throw new Error('beklenmeyen kare');
        at = n;
        yield { image, n, long: long === 2 ? 2 : 1 };
        image.close();
        // Çizim film boyunu çok aşacaksa filmin kalanı saniyede 30 kareye iner. Ölçü ortanca
        // kare süresidir: yeni bir sahne kurulurkenki uzun duraklama kararı bozmasın.
        drawn += 1;
        const now = performance.now();
        took.push(now - last);
        last = now;
        if (every === 1 && drawn % 120 === 30) {
          const each = drawn > 30 ? took.sort((a, b) => a - b)[took.length >> 1] : 0;
          slow = each > often ? slow + 1 : 0;
          if (slow > 1 || each > once) every = 2;
          took = [];
        }
        port.postMessage({ type: 'next', every });
      }
    },
  };
}

async function run(data) {
  let failure, stop;
  const broken = new Promise((_, reject) => { stop = reject; });
  broken.catch(() => {});
  const fail = (error) => {
    failure ??= error;
    stop(error);
  };
  const film = await Promise.race([(data.port ? received : drawn)(data, fail), broken]), { width, height, rate, count } = film;
  const format = { width, height, timescale: rate, video_config: '' }, picture = new Track('video'), sound = new Track('audio');
  await encodeAudio(film.sides, sound, format, fail);
  sound.flush();
  const longs = [], encoder = await videoEncoder(picture, format, film, longs, fail), frames = film.frames(), planes = Planes.open(width, height);
  let shown = 0, key = -Infinity;
  /** Kareyi kodlayıcıya verir, o yetişemezse bekler. */
  const feed = async (source, layout, { n, long }) => {
    const frame = new VideoFrame(source, { ...layout, timestamp: Math.round((n * 1e6) / rate), duration: Math.round((long * 1e6) / rate) }), keyFrame = n - key >= rate * 3;
    if (keyFrame) key = n;
    longs.push(long);
    encoder.encode(frame, { keyFrame });
    frame.close();
    // Kodlayıcı hata verip kapanırsa `dequeue` gelmez; beklerken arada bir bakılır.
    while (encoder.encodeQueueSize > 6 && !failure && !closing) await new Promise((resolve) => {
      encoder.addEventListener('dequeue', resolve, { once: true });
      setTimeout(resolve, 500);
    });
    while (pending >= IN_FLIGHT && !closing) await new Promise((resolve) => { wake = resolve; });
  };
  for (;;) {
    const { value, done } = await Promise.race([frames.next(), broken]);
    if (closing) throw new Error('durduruldu');
    if (failure) throw failure;
    if (!done) {
      const { image, n, long } = value;
      if (planes) planes.push(image, { n, long });
      else await feed(image, {}, value);
      if (performance.now() - shown > 450) {
        shown = performance.now();
        const preview = await Promise.race([createImageBitmap(image, { resizeWidth: 960, resizeHeight: 540, resizeQuality: 'medium' }), broken]);
        send({ type: 'progress', progress: n / count, preview }, [preview]);
      }
    }
    while (planes?.full || (done && planes?.waiting)) {
      const { data, mark } = await planes.take();
      await feed(data, planes.format, mark);
    }
    if (done) break;
  }
  await Promise.race([encoder.flush(), broken]);
  encoder.close();
  if (failure) throw failure;
  picture.flush();
  send({ type: 'done', format, chapters: film.chapters ?? [] });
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
