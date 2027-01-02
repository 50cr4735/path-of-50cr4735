// Yapay zekânın yazdığı film ve oyun kodunu uygulamadan yalıtılmış bir alanda çalıştırır.
// Kod ile çizim takımları tek betikte toplanır; dışarıya yalnızca resim ve düz veri çıkar.
import { call, on } from '../api.js';
import { bundled, library, program, spatial } from './bundle.js';

/** Alandan bu kadar saniye ses çıkmazsa kod sonsuz döngüye girmiş sayılır. */
const SILENCE = 15_000;

let art = null;

/** 50cr4735'in görselleri ve formül yazısı; alan kendi dosya okuyamadığı için yanında götürülür. */
const supplies = () => (art ??= (async () => {
  const read = async (path) => {
    const reply = await fetch(new URL(path, document.baseURI));
    if (!reply.ok) throw new Error(`${path}: ${reply.status}`);
    return reply;
  };
  const picture = async (name) => createImageBitmap(await (await read(`assets/character/${name}.webp`)).blob(), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' });
  const [images, face] = await Promise.all([Promise.all(['portrait', 'portrait-map'].map(picture)), read('assets/fonts/LibertinusSerif-Semibold.otf').then((reply) => reply.arrayBuffer())]);
  return { images, face };
})().catch((error) => { art = null; throw error; }));

export class Cell {
  /** `broken`: betik çalışamadıysa hatayla biter. */
  constructor(frame, wire, map) {
    Object.assign(this, { frame, wire, map });
    this.broken = new Promise((_, reject) => { this.fail = reject; });
    this.broken.catch(() => {});
    wire.onmessage = ({ data }) => this.fail(Object.assign(new Error(data.message), { line: map.line(data.line) }));
  }

  close() {
    this.fail(new Error('kapandi'));
    this.frame.remove();
    this.wire.close();
  }
}

/** Alanı açar ve programı başlatır. `port`: içeridekiyle konuşulacak kanalın öteki ucu. */
export async function open(code, order, port) {
  const [kit, { images, face }, extra] = await Promise.all([bundled(), supplies(), spatial(code) ? library() : '']), { script, map } = program(kit, code, extra);
  const frame = document.createElement('iframe');
  frame.sandbox = 'allow-scripts';
  frame.inert = true;
  frame.ariaHidden = 'true';
  frame.tabIndex = -1;
  // Görünür alanın dışındaki çerçeveleri tarayıcı yavaşlatır: köşede, saydam durur.
  frame.style.cssText = 'position:fixed;left:0;bottom:0;width:64px;height:36px;border:0;opacity:0;pointer-events:none;z-index:-1';
  const ready = new Promise((resolve, reject) => {
    const limit = setTimeout(() => { removeEventListener('message', hear); reject(new Error('kilitli alan acilmadi')); }, 20_000);
    const hear = ({ source, data }) => {
      if (source !== frame.contentWindow || data !== 'cell') return;
      clearTimeout(limit);
      removeEventListener('message', hear);
      resolve();
    };
    addEventListener('message', hear);
  });
  frame.src = new URL('cell.html', document.baseURI);
  document.body.append(frame);
  const pipe = new MessageChannel();
  try { await ready; } catch (error) {
    frame.remove();
    throw error;
  }
  frame.contentWindow.postMessage({ script, order: { ...order, images, face } }, '*', [pipe.port2, port]);
  return new Cell(frame, pipe.port1, map);
}

/**
 * Programı görüntü vermeden baştan sona dener. Döner: { ok, error, line, code } ya da
 * film için { ok, seconds, lines, chapters, problems, sheets }, oyun için { ok, title, rounds, problems, sheets }.
 */
export async function rehearse({ kind, code, lang, length, joined }) {
  const channel = new MessageChannel(), mine = channel.port1;
  let cell, quiet, map;
  try {
    const answer = new Promise((resolve, reject) => {
      const listen = () => {
        clearTimeout(quiet);
        quiet = setTimeout(() => reject(new Error('the program does not answer: there is a loop that never ends and never yields')), SILENCE);
      };
      mine.onmessage = ({ data }) => {
        listen();
        if (data?.type === 'report') resolve(data.report);
      };
      listen();
    });
    answer.catch(() => {});
    cell = await open(code, { mode: 'check', kind, lang, length, joined }, channel.port2);
    ({ map } = cell);
    return map.report(await Promise.race([answer, cell.broken]));
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error), ...map?.near(error?.line) };
  } finally {
    clearTimeout(quiet);
    mine.close();
    cell?.close();
  }
}

const base64 = (buffer) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1] ?? '');
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(new Blob([buffer]));
});

/** Ders hazırlanırken yazılan programları dener; sonucu çekirdeğe bildirir. */
export const startRehearsals = () => on('rehearse', async ({ id, ...order }) => {
  const { sheets = [], ...report } = await rehearse(order);
  await call('rehearsed', { id, report, sheets: await Promise.all(sheets.map(base64)) });
});
