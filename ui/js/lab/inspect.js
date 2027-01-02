// Prova: programı önce çizmeden, sonra seyrek karelerle dener. Yapay zekâya geri verilecek kusurları ve küçük kareleri toplar.
// Buradaki iletileri kullanıcı değil, kodu düzeltecek yapay zekâ okur; bu yüzden İngilizcedir.
import { H, STRIP, W } from '../video/look.js';
import { FPS, start as begun } from './flow.js';
import { ROUND } from './host.js';
import { mood } from './mood.js';
import { now } from './node.js';
import { opened, scene } from './play.js';
import { Stage } from './stage.js';

/** Bir filmin en uzun süresi (saniye). */
export const LONGEST = 1200;
/** Küçük karelerin çözünürlüğü: 512×288. */
const SMALL = 0.4;
/** Kaç saniyede bir bakılır. */
const PACE = 0.5;

const GENERATOR = Object.getPrototypeOf(function* () {}).constructor;
const seconds = (value) => `${value.toFixed(1)} s`;

/** Hata izindeki ilk program satırı; takımların kendi satırları atlanır. */
export function placed(error, first, count) {
  for (const [, line] of String(error?.stack ?? '').matchAll(/blob:[^\s)]*?:(\d+):\d+/g)) if (line >= first && line < first + count) return line - first + 1;
  return 0;
}

/** Parçayı iletilerde tanıtan kısa ad: Label "Pil iter" */
function named(node) {
  const text = node.content?.text ?? node.text?.text ?? node.text ?? node.sign ?? node.label ?? node.rows?.[0]?.text ?? '';
  const short = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  return `${node.constructor.name}${short ? ` "${short.length > 28 ? `${short.slice(0, 27)}…` : short}"` : ''}`;
}

/** Yaratılan akışları ve parçaları izler: `yield*` unutulursa akış hiç yürümez, gösterilmeyen parça da ekranda yoktur. */
export class Ledger {
  constructor(first, count) {
    Object.assign(this, { first, count, flows: [], nodes: [], seen: new WeakSet() });
  }

  /** Akış döndüren işlevi, çağrıldığı yeri hatırlayan biçimiyle değiştirir. */
  watched(make, name) {
    const ledger = this;
    return function (...args) {
      const flow = make.apply(this, args);
      if (typeof flow?.next !== 'function') return flow;
      const entry = { name: typeof name === 'function' ? name(this) : name, started: false, trace: new Error('iz') }, { next } = flow;
      ledger.flows.push(entry);
      flow.next = (value) => { entry.started = true; return next.call(flow, value); };
      return flow;
    };
  }

  /** Sınıfın ve üst sınıflarının akış işlevlerini izlemeye alır. */
  adopt(shape) {
    for (let proto = shape; proto && proto !== Object.prototype && !this.seen.has(proto); proto = Object.getPrototypeOf(proto)) {
      this.seen.add(proto);
      for (const key of Object.getOwnPropertyNames(proto)) {
        const { value } = Object.getOwnPropertyDescriptor(proto, key);
        if (value instanceof GENERATOR) proto[key] = this.watched(value, (owner) => `${owner instanceof Stage ? 'stage' : owner.constructor.name}.${key}(...)`);
      }
    }
  }

  kit(kit) {
    const copy = { ...kit };
    for (const name of ['all', 'after', 'chain', 'forever', 'stagger', 'tween', 'wait']) copy[name] = this.watched(kit[name], `${name}(...)`);
    return copy;
  }

  open() {
    now.made = (node) => {
      this.adopt(Object.getPrototypeOf(node));
      this.nodes.push({ node, trace: new Error('iz'), seen: false });
    };
  }

  close() { now.made = null; }

  look() { for (const entry of this.nodes) if (!entry.seen && entry.node.shown > 0) entry.seen = true; }

  /** Hiç yürümeyen akışlar ve hiç görünmeyen parçalar. Yalnız yol gösteren (`rail`) parça görünmeyebilir. */
  *idle() {
    const lines = new Map();
    for (const { name, started, trace } of this.flows) if (!started) lines.set(placed(trace, this.first, this.count), name);
    for (const [line, name] of lines) if (line) yield `line ${line}: ${name} never ran. Write yield* in front of it, give it to stage.say, all or chain, or start it with stage.run(...)`;
    for (const { node, trace, seen } of this.nodes) {
      const line = placed(trace, this.first, this.count);
      if (!seen && !node.parent && !node.rail && line) yield `line ${line}: ${named(node)} was created but never shown`;
    }
  }
}

const around = ({ x, y, r }) => ({ x1: x - r * 0.9, x2: x + r * 0.9, y1: y - r * 0.9, y2: y + r * 0.9 });
const meet = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
const area = (a) => Math.max(1, (a.x2 - a.x1) * (a.y2 - a.y1));
/** Alanı dolu parçalar: üstlerine denk gelen yazı okunmaz. */
const SOLID = new Set(['Box', 'Bubble', 'Table', 'Code', 'Steps', 'Graph', 'Bars', 'Meter', 'Cells', 'Recap', 'Change']);
const PICTURE = new Set(['Icon', 'Ball', 'Counter', 'Title', 'Formula', 'Phrase', 'Label']);
/** Kadrajdan taşması kusur sayılan üç boyutlu parçalar; yollar, çubuklar ve yüzeyler taşabilir. */
const CUT = new Set(['Solid', 'Globe', 'Molecule', 'Cluster']);

/** Çizilen yazıların ve parçaların ekrandaki yerlerini kaydeder, üst üste binenleri ve taşanları bulur. */
class Eye {
  constructor(stage) {
    Object.assign(this, { stage, words: [], faults: new Map(), turn: 0 });
    stage.prepare();
    const { pen } = stage, fill = pen.fillText.bind(pen);
    pen.fillText = (text, x, y, ...more) => {
      fill(text, x, y, ...more);
      this.record(pen, String(text), x, y);
    };
    this.tiny = new OffscreenCanvas(64, 36).getContext('2d', { willReadFrequently: true });
  }

  record(pen, text, x, y) {
    const owner = now.brush;
    if (!owner || pen.globalAlpha < 0.45 || !text.trim()) return;
    const m = pen.getTransform(), { density: d } = this.stage, size = pen.measureText(text), xs = [], ys = [];
    for (const [dx, dy] of [[-size.actualBoundingBoxLeft, -size.actualBoundingBoxAscent], [size.actualBoundingBoxRight, -size.actualBoundingBoxAscent], [size.actualBoundingBoxRight, size.actualBoundingBoxDescent], [-size.actualBoundingBoxLeft, size.actualBoundingBoxDescent]]) {
      xs.push((m.a * (x + dx) + m.c * (y + dy) + m.e) / d);
      ys.push((m.b * (x + dx) + m.d * (y + dy) + m.f) / d);
    }
    const high = (parseFloat(pen.font.match(/([\d.]+)px/)?.[1]) * Math.hypot(m.b, m.d)) / d;
    this.words.push({ owner, text, high, x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) });
  }

  /** Kusur aynı yerde art arda iki bakışta da varsa geçici değildir. */
  fault(key, text) {
    const old = this.faults.get(key), fresh = old && old.turn >= this.turn - 1 ? { ...old, count: old.turn === this.turn ? old.count : old.count + 1 } : { from: this.stage.time, count: 1, told: old?.told };
    Object.assign(fresh, { turn: this.turn, to: this.stage.time, text });
    if (fresh.count >= 2) fresh.told ??= { from: fresh.from, to: fresh.to, text };
    if (fresh.told && fresh.count >= 2) fresh.told.to = Math.max(fresh.told.to, fresh.to);
    this.faults.set(key, fresh);
  }

  /** Manzaranın ne kadarı beyaz yazıyı okutmayacak kadar açık (0..1)? */
  bright(view) {
    const { tiny } = this;
    tiny.save();
    tiny.globalCompositeOperation = 'source-over';
    tiny.fillStyle = '#08121f';
    tiny.fillRect(0, 0, 64, 36);
    tiny.scale(64 / W, 36 / H);
    try { view.draw(tiny, this.stage); } finally { tiny.restore(); }
    const { data } = tiny.getImageData(0, 0, 64, 31);
    let light = 0;
    for (let i = 0; i < data.length; i += 4) if (0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2] > 115) light += 1;
    return light / (data.length / 4);
  }

  /** Parçanın ekrandaki kutusu. */
  box(node) {
    const { stage } = this, { x, y } = stage.toScreen(node), k = (node.grown * (node.hud ? 1 : stage.camera.zoom)) / 2;
    return { x1: x - node.width * k, x2: x + node.width * k, y1: y - node.height * k, y2: y + node.height * k };
  }

  look(ctx) {
    const { stage } = this, { host, camera, card } = stage;
    this.turn += 1;
    this.words = [];
    stage.draw(ctx);
    const sky = stage.views.at(-1);
    if (sky && sky.shown > 0.9 && !sky.broken && this.bright(sky) > 0.12) this.fault('sky', 'stage.backdrop: the scenery is too bright, and the white texts are hard to read on it. Paint it in dark colours, as the place looks at night');
    const calm = Math.abs(camera.zoom - 1) < 0.03 && Math.abs(camera.x - W / 2) < 8, { words } = this;
    const id = (node) => (node.$id ??= ++Eye.count), top = (node) => { let at = node; while (at.parent) at = at.parent; return at; };
    for (const { owner, text, high, ...box } of words) {
      const name = named(owner), quote = `"${text.length > 30 ? `${text.slice(0, 29)}…` : text}"`;
      if (calm || owner.hud) {
        if (box.x1 < 12 || box.x2 > W - 12 || box.y1 < 8 || box.y2 > STRIP - 4) this.fault(`o${id(owner)}`, `${name}: the text ${quote} runs out of the frame (x ${Math.round(box.x1)}..${Math.round(box.x2)}, y ${Math.round(box.y1)}..${Math.round(box.y2)}; the frame is x 16..1264, y 16..620)`);
        if (high < 14.5 && text.trim().length > 1 && !owner.fine) this.fault(`s${id(owner)}`, `${name}: the text ${quote} is too small to read (${Math.round(high)} px, at least 17 is needed)`);
      }
      // 50cr4735 parçaların önünde çizilir.
      const body = host.appear > 0.8 && (host.cornered || host.fronted) && !mood.neon ? around(ROUND[host.fronted ? 'front' : 'corner']) : host.appear > 0.8 && (host.cornered ? { x1: 46, x2: 292, y1: 330, y2: 622 } : host.fronted ? { x1: 790, x2: 1200, y1: 70, y2: 622 } : null);
      if (body && meet(box, body) > area(box) * 0.2) this.fault(`h${id(owner)}`, `${name}: the text ${quote} is hidden behind 50cr4735 (${host.cornered ? mood.neon ? 'keep x < 320 with y > 300 free' : 'keep x < 290 with y > 360 free' : 'he stands at x 760..1230 now, keep to x < 720'})`);
      if (card.shown > 0.6 && !owner.hud && meet(box, { x1: 60, x2: 384, y1: 80, y2: card.about ? 250 : 84 + (card.high ?? 50) }) > area(box) * 0.2) this.fault(`c${id(owner)}`, `${name}: the text ${quote} runs into the concept card at the top left (keep x < 400 with y < 300 free while stage.term is shown)`);
    }
    for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) {
      const a = words[i], b = words[j];
      if (a.owner === b.owner || meet(a, b) < Math.min(area(a), area(b)) * 0.14) continue;
      this.fault(`t${id(a.owner)}/${id(b.owner)}`, `${named(a.owner)} and ${named(b.owner)}: their texts "${a.text.slice(0, 24)}" and "${b.text.slice(0, 24)}" lie on top of each other`);
    }
    const shown = [], walk = (nodes) => { for (const node of nodes) if (node.shown > 0.6 && node.alpha > 0.5) { shown.push(node); if (node.children) walk(node.children); } };
    walk(stage.nodes.toSorted((a, b) => Number(a.hud) - Number(b.hud) || a.z - b.z));
    const solid = shown.map((node, order) => ({ node, order, box: this.box(node) })).filter(({ node }) => SOLID.has(node.constructor.name));
    const order = new Map(shown.map((node, i) => [node, i]));
    for (const { node, order: place, box } of solid) {
      if ((calm || node.hud) && (box.x1 < -6 || box.x2 > W + 6 || box.y1 < -6 || box.y2 > STRIP + 4)) this.fault(`O${id(node)}`, `${named(node)} runs out of the frame (x ${Math.round(box.x1)}..${Math.round(box.x2)}, y ${Math.round(box.y1)}..${Math.round(box.y2)})`);
      for (const word of words) {
        if (word.owner === node || top(word.owner) === top(node)) continue;
        const part = meet(word, box) / area(word);
        if (part > 0.14 && part < 0.86) this.fault(`x${id(node)}/${id(word.owner)}`, `the text "${word.text.slice(0, 28)}" of ${named(word.owner)} crosses the edge of ${named(node)}`);
        else if (part >= 0.86 && place > (order.get(word.owner) ?? 0)) this.fault(`b${id(node)}/${id(word.owner)}`, `the text "${word.text.slice(0, 28)}" of ${named(word.owner)} is hidden behind ${named(node)}`);
      }
    }
    // Bakış bir cisme yaklaşmışken ötekilerin kadrajdan çıkması olağandır; film çekimlerinde de öyledir.
    for (const space of shown) if (space.bodies && calm && !space.world && !space.goal.parent) for (const body of space.bodies) {
      if (!CUT.has(body.constructor.name) || !(body.shown > 0.6 && body.alpha > 0.5)) continue;
      const { x, y } = body.spot(), r = body.width * 0.35, box = { x1: x - r, x2: x + r, y1: y - r, y2: y + r };
      if (meet(box, { x1: 0, x2: W, y1: 0, y2: STRIP }) < area(box) * 0.85) this.fault(`d${id(body)}`, `${named(body)} is cut off by the edge of the picture (its centre is at x ${Math.round(x)}, y ${Math.round(y)}): move it, or let space.view go further away`);
    }
    // Büyük emoji filmi ucuz gösterir: cismin kendisi çizilebilir.
    if (!stage.bare) for (const node of shown) if (node.constructor.name === 'Icon') {
      const high = Math.round(node.size * node.grown * (node.hud ? 1 : camera.zoom));
      if (high >= 150) this.fault(`e${id(node)}`, `${named(node)} is an emoji ${high} high. Something this big and important is drawn: make it a Figure (or a Person), and keep emoji for small signs`);
    }
    for (const title of shown) if (title.constructor.name === 'Title') for (const node of shown) {
      if (node.constructor.name !== 'Person' && node.constructor.name !== 'Figure') continue;
      if (words.some((word) => word.owner === title && meet(word, this.box(node)) > area(word) * 0.25)) this.fault(`q${id(title)}/${id(node)}`, `the Title lies on ${named(node)}: give it a free place, or bring the camera home and move the piece first`);
    }
    const bodies = shown.filter((node) => node.width > 0 && node.height > 0 && (SOLID.has(node.constructor.name) || PICTURE.has(node.constructor.name))).map((node) => ({ node, box: this.box(node) }));
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      if (top(a.node) === top(b.node) || this.faults.get(`t${id(a.node)}/${id(b.node)}`)?.turn === this.turn) continue;
      const part = meet(a.box, b.box) / Math.min(area(a.box), area(b.box));
      if (part > 0.16 && part < 0.85) this.fault(`p${id(a.node)}/${id(b.node)}`, `${named(a.node)} and ${named(b.node)} overlap (${Math.round(part * 100)}% of the smaller one)`);
    }
    return this.stir();
  }

  /** Parçaların küçük kopyası bir öncekinden ne kadar farklı, ne kadar dolu. */
  stir() {
    const { tiny, stage } = this;
    tiny.globalCompositeOperation = 'copy';
    tiny.drawImage(stage.glass, 0, 0, 64, 36);
    const { data } = tiny.getImageData(0, 0, 64, 36), before = this.before;
    let moved = 0, full = 0;
    for (let i = 0; i < data.length; i += 4) {
      full += data[i + 3];
      if (before) moved += Math.abs(data[i] * data[i + 3] - before[i] * before[i + 3]) / 255 + Math.abs(data[i + 1] * data[i + 3] - before[i + 1] * before[i + 3]) / 255;
    }
    this.before = data;
    return { moved: moved / 2304, full: full / 2304 / 255, at: stage.time };
  }
}
Eye.count = 0;

/** Küçük kareleri tek görselde toplar. */
export class Sheet {
  constructor(count, columns = 3) {
    Object.assign(this, { columns, count, n: 0, w: W * SMALL, h: H * SMALL });
    this.canvas = new OffscreenCanvas(columns * this.w, Math.ceil(count / columns) * this.h);
    this.pen = this.canvas.getContext('2d', { alpha: false });
  }

  add(source, label) {
    const { pen, w, h, columns } = this, x = (this.n % columns) * w, y = Math.floor(this.n / columns) * h;
    pen.drawImage(source, x, y, w, h);
    pen.font = '600 15px Consolas, monospace';
    pen.fillStyle = '#000c';
    pen.fillRect(x, y + h - 20, pen.measureText(label).width + 12, 20);
    pen.fillStyle = '#ffe14d';
    pen.fillText(label, x + 6, y + h - 5);
    this.n += 1;
  }

  async save() { return (await this.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 })).arrayBuffer(); }
}

/** Uzun süren durumları aralıklarıyla bulur. */
function* spells(list, wrong, least) {
  let from = null, last = null;
  for (const one of [...list, null]) {
    if (one && wrong(one)) { from ??= one.at; last = one.at; continue; }
    if (from !== null && last - from >= least) yield [from, last];
    from = null;
  }
}

/** Filmi sonuna kadar yürütür; `each(stage)` her karede çağrılır. */
export function run(film, options, each) {
  const stage = new Stage(options).play(film);
  while (!stage.finished) {
    if (stage.time > LONGEST) throw new Error(`the film does not end: it is still running after ${LONGEST} s. A forever(...) flow must be started with stage.run(...), not with yield*`);
    stage.step();
    each?.(stage);
  }
  return stage;
}

const failure = (error, stage, first, count) => ({
  ok: false, error: `${error?.name && error.name !== 'Error' ? `${error.name}: ` : ''}${error?.message ?? error}`, line: placed(error, first, count),
  at: stage ? Number(stage.time.toFixed(1)) : 0, said: stage?.lines.at(-1)?.text ?? '',
});

/**
 * `make()` programı baştan kurar ve { film } verir. Hata fırlarsa { ok: false, error, line, at, said } döner.
 * `beat()`: dışarıya "çalışıyorum" der. `length`: istenen süre [en az, en çok]. `joined`: parçaları tek tek denenmiş
 * uzun film; yalnızca yürütülür.
 */
export async function checkFilm(make, { portrait, first, count, beat, length: [least, most] = [80, 130], joined = false }) {
  const ledger = new Ledger(first, count), limit = Math.min(LONGEST, Math.max(360, most * 1.6));
  let stage;
  const broken = (error) => failure(error, stage, first, count);
  ledger.adopt(Stage.prototype);
  ledger.open();
  try {
    const { film } = make((kit) => ledger.kit(kit));
    if (!film) return { ok: false, error: 'there is no function named film. Write: function* film(stage) { ... }', line: 0 };
    const start = performance.now();
    let told = start;
    stage = new Stage({ strict: true });
    ledger.adopt(Object.getPrototypeOf(stage.host));
    stage.play(film);
    while (!stage.finished) {
      if (stage.time > limit) throw new Error(`the film does not end: it is still running after ${Math.round(limit)} s. A forever(...) flow must be started with stage.run(...), not with yield*`);
      stage.step();
      ledger.look();
      if (performance.now() - told > 1000) { beat(); told = performance.now(); }
    }
  } catch (error) { return broken(error); } finally { ledger.close(); }

  const { lines, chapters, notes } = stage, long = stage.time + 0.5, told = lines.map(({ text, foreign, start, end }) => ({ text, foreign, start, end }));
  if (joined) return { ok: true, seconds: long, lines: told, chapters, problems: [], sheets: [] };
  // Her anlatım satırının sonundan bir kare: o satırın çizimleri yerine oturmuştur.
  const wanted = lines.map(({ end, until }) => Math.max(end, until) - 0.1), step = Math.max(1, wanted.length / 18);
  const times = Array.from({ length: Math.min(18, wanted.length) }, (_, i) => wanted[Math.floor(i * step)]);
  const sheets = [], moves = [];
  let eye;
  try {
    const { film } = make((kit) => kit);
    stage = new Stage({ strict: true, portrait, density: SMALL }).play(film);
    eye = new Eye(stage);
    const canvas = new OffscreenCanvas(W * SMALL, H * SMALL), ctx = canvas.getContext('2d', { alpha: false });
    let next = PACE, told = performance.now();
    while (!stage.finished) {
      stage.step();
      const shot = times.length && stage.time >= times[0];
      if (stage.time >= next || shot) {
        next = Math.max(next, stage.time) + (stage.time >= next ? PACE : 0);
        moves.push(eye.look(ctx));
      }
      if (shot) {
        times.shift();
        if (!sheets.length || sheets.at(-1).n === 9) sheets.push(new Sheet(Math.min(9, times.length + 1)));
        sheets.at(-1).add(canvas, `${stage.time.toFixed(1)} s`);
      }
      if (performance.now() - told > 1000) { beat(); told = performance.now(); await 0; }
    }
  } catch (error) { return broken(error); }

  const problems = [];
  const tell = (at, text) => problems.push({ at, text: at === null ? text : `${seconds(at)}: ${text}` });
  for (const { at, text } of notes) tell(at, text);
  for (const text of ledger.idle()) tell(null, text);
  for (const { told } of eye.faults.values()) if (told) tell(told.from, `${told.to - told.from >= 1 ? `(until ${seconds(told.to)}) ` : ''}${told.text}`);
  for (const [from, to] of spells(moves, ({ full }) => full < 0.004, 4)) tell(from, `the screen stays empty until ${seconds(to)}`);
  for (const [from, to] of spells(moves, ({ moved, full }) => full >= 0.004 && moved < 0.35, 8)) tell(from, `nothing changes on the screen until ${seconds(to)}: add motion that shows what is being said`);
  for (const { text, start } of lines) {
    if (/[*_`#$\\<>]|\p{Extended_Pictographic}/u.test(text)) tell(start, `the narration is read aloud, write plain words without markup or emoji: "${text.slice(0, 50)}"`);
    if (/\[[a-z]{2,3}(-\w+)*:/.test(text)) tell(start, `a [code: words] mark is not closed or stands inside another one: "${text.slice(0, 50)}"`);
    if (text.length > 260) tell(start, `this narration line is too long (${text.length} characters), split it into two stage.say calls: "${text.slice(0, 40)}…"`);
  }
  if (lines.length < least / 14) tell(null, `there are only ${lines.length} narration lines; the lesson needs ${Math.round(least / 7)} to ${Math.round(most / 7)}`);
  if (long < least * 0.8) tell(null, `the film is only ${Math.round(long)} s long; ${least} to ${most} s are wanted`);
  if (long > most * 1.4) tell(null, `the film is ${Math.round(long)} s long; shorten it to at most ${most} s`);
  if (chapters.length < 3) tell(null, 'call stage.chapter(name) at the start of each part, at least 4 times');
  problems.sort((a, b) => (a.at ?? -1) - (b.at ?? -1));
  return {
    ok: true, seconds: long, lines: told, chapters,
    problems: problems.slice(0, 30).map(({ text }) => text), sheets: await Promise.all(sheets.map((sheet) => sheet.save())),
  };
}

/** Denetimlerin deneneceği değer birleşimleri; çok fazlaysa seyrekleştirilir. */
function combinations(round) {
  const axes = Object.entries(round.controls).map(([name, { kind, items, min, max, step }]) => {
    if (kind === 'slider') { const count = Math.min(24, Math.round((max - min) / step)); return [name, Array.from({ length: count + 1 }, (_, i) => Number((min + Math.round(((max - min) * i) / count / step) * step).toFixed(6)))]; }
    if (kind === 'toggle') return [name, [false, true]];
    return [name, kind === 'choice' || kind === 'spot' ? items : [round.answer[name]]];
  });
  return axes.reduce((list, [name, options]) => list.flatMap((one) => options.map((value) => ({ ...one, [name]: value }))).filter((_, i, all) => all.length <= 3000 || i % Math.ceil(all.length / 3000) === 0), [{}]);
}

/**
 * Oyunu baştan sona oynar: her turda başlangıç kazandırmamalı, verilen yanıt kazandırmalı, canlandırmalar bitmeli.
 * `ok: false` ise oyun bu haliyle oynanamaz.
 */
export async function checkGame(make, { first, count, beat }) {
  const ledger = new Ledger(first, count), problems = [], tell = (text) => problems.push(text);
  let stage;
  ledger.adopt(Stage.prototype);
  ledger.open();
  try {
    stage = scene({ strict: true, density: SMALL });
    const { title, intro, rounds } = opened(make((kit) => ledger.kit(kit)).game, stage);
    const eye = new Eye(stage), canvas = new OffscreenCanvas(W * SMALL, H * SMALL), ctx = canvas.getContext('2d', { alpha: false }), sheets = [];
    let next = 0;
    const step = () => {
      stage.step();
      ledger.look();
      if (stage.time < next) return;
      next = stage.time + PACE;
      eye.look(ctx);
    };
    const settle = (time) => { for (let n = Math.round(time * FPS); n > 0; n--) step(); };
    /** Akışı bitene kadar yürütür; oyuncu bundan uzun beklemez. */
    const perform = (flow, where) => {
      const begin = stage.time;
      let done = false;
      stage.run((function* () { yield* begun(flow); done = true; })());
      while (!done) {
        step();
        if (stage.time - begin > 15) throw new Error(`${where} takes longer than 15 s; the player waits for it. Keep it under 4 s, start endless motion with stage.run(...)`);
      }
      if (stage.time - begin > 6) tell(`${where} takes ${seconds(stage.time - begin)}; keep it under 4 s, the player waits for it`);
    };
    const shot = (label) => {
      stage.draw(ctx);
      if (!sheets.length || sheets.at(-1).n === sheets.at(-1).count) sheets.push(new Sheet(Math.min(8, 2 * rounds.length - sheets.reduce((sum, { n }) => sum + n, 0)), 2));
      sheets.at(-1).add(canvas, label);
    };
    const copy = (values) => structuredClone(values);
    for (const [i, round] of rounds.entries()) {
      const { source, answer } = round, where = `rounds[${i}]`, begin = round.first(Math.random);
      if (source.before) perform(() => source.before(copy(begin)), `${where}.before`);
      perform(() => source.live?.(copy(begin)), `${where}.live`);
      settle(0.8);
      shot(`round ${i + 1}: start`);
      if (round.accepts(begin)) throw new Error(`${where} is already won with the start values ${JSON.stringify(begin)}: change start or the goal`);
      if (!round.accepts(answer)) throw new Error(`${where}: right(v) does not accept its own answer ${JSON.stringify(answer)}`);
      const all = combinations(round), good = all.filter((values) => round.accepts(values)), wrong = all.find((values) => !round.accepts(values));
      if (all.length > 1 && good.length / all.length > 0.4) tell(`${where} is too easy: ${Math.round((100 * good.length) / all.length)}% of all settings win`);
      if (!source.live && Object.values(round.controls).some(({ kind }) => kind === 'slider' || kind === 'toggle')) tell(`${where} has no live(v): the scene must react while the player moves the controls`);
      if (!source.after) tell(`${where} has no *after(ok, v): show on the scene what the try causes`);
      const tried = wrong ?? begin;
      if (round.full(tried)) {
        perform(() => source.live?.(copy(tried)), `${where}.live`);
        settle(0.3);
        perform(() => source.after?.(false, copy(tried)), `${where}.after(false, v)`);
      }
      perform(() => source.live?.(copy(answer)), `${where}.live`);
      settle(0.5);
      perform(() => source.after?.(true, copy(answer)), `${where}.after(true, v)`);
      settle(0.3);
      shot(`round ${i + 1}: solved`);
      beat();
      await 0;
    }
    for (const { text } of stage.notes) tell(text);
    for (const text of ledger.idle()) tell(text);
    for (const { told } of eye.faults.values()) if (told) tell(told.text);
    return { ok: true, title, intro, rounds: rounds.length, problems: problems.slice(0, 24), sheets: await Promise.all(sheets.map((sheet) => sheet.save())) };
  } catch (error) { return failure(error, stage, first, count); } finally { ledger.close(); }
}
