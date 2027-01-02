// Video atölyesi: seslendirmesi hazır olan dersleri sırayla videoya çevirir. Hazır sahneleri işçi çizer;
// yapay zekânın yazdığı film kilitli alanda çizilir, işçiye yalnızca kareleri gelir.
// `change` olayı: { journey, stage, done }
import { language, loadWords } from '../i18n.js';
import { asset, call, on } from '../api.js';
import { app } from '../app.js';
import { open } from '../lab/lab.js';
import { pace } from '../pace.js';
import { loadPortrait } from '../portrait.js';
import { RATE } from './mix.js';

const keyOf = (journey, stage) => `${journey}/${stage}`;

/** Kodlayıcısı çalışırken öldürülen işçi WebView2'yi çökertebilir; önce işçi kendisi kapatır. */
const retire = (worker) => new Promise((resolve) => {
  const end = () => {
    clearTimeout(limit);
    worker.terminate();
    resolve();
  };
  const limit = setTimeout(end, 10_000);
  worker.onerror = end;
  worker.onmessage = ({ data }) => { if (data.type === 'closed') end(); };
  worker.postMessage({ type: 'close' });
});

class Factory extends EventTarget {
  jobs = new Map();
  queue = [];
  active = false;

  state(journey, stage) { return this.jobs.get(keyOf(journey, stage)); }

  /** Ders videosu eksik ya da eskimiş, malzemesi de hazırsa sıraya alır. */
  async ensure(journey, stage, view, again = false) {
    const key = keyOf(journey, stage);
    if (this.jobs.has(key)) return;
    const found = view ?? await call('workshop', { id: journey, stage, prepare: false });
    // Senaryo ya da ses yeniden yapılıyorsa eldekiler eskiyecek: çizim yenilerini bekler.
    if ((found.video && !found.stale && !again) || ['script', 'voice'].some((piece) => found.pieces[piece].state !== 'ready') || this.jobs.has(key)) return;
    this.jobs.set(key, { journey, stage, progress: 0, preview: null, error: null });
    this.queue.push(key);
    this.tell(key);
    this.work();
  }

  /** Hazır videoyu, seçili grafik ayarıyla baştan çizer; yenisi bitene kadar eskisi izlenir. */
  async redraw(journey, stage) {
    await this.forget(journey, stage);
    return this.ensure(journey, stage, undefined, true);
  }

  async retry(journey, stage) {
    await this.forget(journey, stage);
    return this.ensure(journey, stage);
  }

  /** İşi durdurur; video dosyası bırakılana kadar bekler. */
  async forget(journey, stage) {
    const key = keyOf(journey, stage), job = this.jobs.get(key);
    if (!job) return;
    this.jobs.delete(key);
    this.queue = this.queue.filter((other) => other !== key);
    job.stopped = true;
    job.stop?.();
    await job.ended?.catch(() => {});
  }

  /** Silinecek yolculuğun bütün işlerini durdurur. */
  drop(journey) {
    return Promise.all([...this.jobs.values()].filter((job) => job.journey === journey).map((job) => this.forget(journey, job.stage)));
  }

  tell(key, done = false) {
    const job = this.jobs.get(key);
    if (job) this.dispatchEvent(new CustomEvent('change', { detail: { journey: job.journey, stage: job.stage, done } }));
  }

  async work() {
    if (this.active) return;
    this.active = pace.busy = true;
    while (this.queue.length) {
      const key = this.queue.shift(), job = this.jobs.get(key);
      if (!job) continue;
      try {
        job.ended = this.render(key, job).catch(async (error) => {
          if (job.stopped) throw error;
          // Ekran kartı sıfırlanınca film yarıda kalır: toparlanması beklenip bir kez baştan çizilir.
          console.warn(error);
          await new Promise((done) => setTimeout(done, 2500));
          return this.render(key, job);
        });
        await job.ended;
        this.tell(key, true);
        this.jobs.delete(key);
      } catch (error) {
        if (job.stopped) continue;
        console.error(error);
        job.error = error?.code ? error : { code: 'video', detail: String(error?.message ?? error) };
        this.tell(key);
      }
    }
    this.active = pace.busy = false;
  }

  async render(key, job) {
    const { journey, stage } = job;
    const [view, info] = await Promise.all([
      call('workshop', { id: journey, stage, prepare: false }), call('get_journey', { id: journey }),
    ]);
    const clips = await Promise.all(view.voice.clips.map(async (clip) => {
      if (!clip.file) return null;
      const file = await fetch(asset(`${view.folder}/${clip.file}`), { cache: 'no-store' });
      if (!file.ok) throw new Error(`ses okunamadi: ${clip.file}`);
      const decoder = new OfflineAudioContext(1, 1, RATE);
      return (await decoder.decodeAudioData(await file.arrayBuffer())).getChannelData(0).slice();
    }));
    const { script, voice } = view, buffers = clips.filter(Boolean).map((clip) => clip.buffer);
    const words = await loadWords(info.language ?? language());
    const labels = { step: info.solo ? words['make.kind.video'] : words['path.step'].replace('{n}', stage + 1), example: words['video.example'] };
    // Ekran kartı yeni sıfırlandıysa portre filmde donuk kalmasın.
    await (await loadPortrait()).revive();
    const upload = await call('video_begin', { id: journey, stage });
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    let cell;
    try {
      await new Promise((resolve, reject) => {
        let writing = Promise.resolve();
        job.stop = () => reject(new Error('durduruldu'));
        if (job.stopped) {
          job.stop();
          return;
        }
        worker.onerror = (event) => reject(new Error(event.message || 'video iscisi acilamadi'));
        worker.onmessage = ({ data }) => {
          if (data.type === 'samples') {
            // Parçaların sırası bozulmasın diye yazmalar birbirini bekler.
            writing = writing
              .then(() => call('video_samples', data.data, { headers: { 'x-upload': upload, 'x-track': data.track } }))
              .then(() => worker.postMessage({ type: 'written' }));
            writing.catch(reject);
          } else if (data.type === 'progress') {
            job.preview?.close();
            Object.assign(job, { progress: data.progress, preview: data.preview });
            this.tell(key);
          } else if (data.type === 'failed') reject(new Error(data.message));
          else writing.then(() => call('video_finish', { upload, format: data.format, chapters: data.chapters })).then(resolve, reject);
        };
        if (!script.program) return void worker.postMessage({ type: 'start', script, voice, clips, lang: info.language, labels, base: document.baseURI }, buffers);
        const { graphics } = app.settings, { port1, port2 } = new MessageChannel(), told = voice.clips.map(({ seconds, words: times }, i) => ({ text: script.lines[i], seconds, words: times }));
        worker.postMessage({ type: 'start', port: port1, clips, patient: graphics === 'advanced' }, [port1, ...buffers]);
        open(script.program, { mode: 'film', lang: info.language, density: graphics === 'simple' ? 1 : 1.5, graphics, clips: told }, port2).then((made) => {
          cell = made;
          cell.broken.catch(reject);
          if (job.stopped) cell.close();
        }, reject);
      });
    } catch (error) {
      await call('video_finish', { upload, format: null }).catch(() => {});
      throw error;
    } finally {
      cell?.close();
      await retire(worker);
      job.preview?.close();
      job.preview = null;
    }
  }
}

export const factory = new Factory();

/** Basamak arka planda hazırlanırken sesi biten dersler kendiliğinden videoya dönüşür; önceki sesin yarım ya da hatalı çizimi bırakılır. */
export const startFactory = () => on('stage', ({ journey, stage, piece, status }) => {
  if (piece === 'voice' && status.state === 'ready') factory.retry(journey, stage).catch(console.error);
});
