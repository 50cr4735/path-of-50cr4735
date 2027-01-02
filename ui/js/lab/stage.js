// Sahne: ders kodunun akışını yürütür, anlatımı ve sesleri zamana yazar, her kareyi çizer.
// Ölçüler 1280×720 birimliktir; `density` ile istenen çözünürlükte çizilir.
import { caption, captions } from '../video/captions.js';
import { C, H, STRIP, W, ease, lerp, unit } from '../video/look.js';
import { Type, plain } from '../video/type.js';
import { FPS, after, all, curves, start, tween, wait } from './flow.js';
import { glow, tone, type, word } from './draw.js';
import { Burst, tuneOf } from './effects.js';
import { Host } from './host.js';
import { mood } from './mood.js';
import { Node, now } from './node.js';
import { SOUNDS } from './score.js';
import { Setting } from './setting.js';

/** Kameranın ekrandaki ortası: altyazı bandının üstünde kalan alanın ortası. */
const MIDDLE = { x: W / 2, y: STRIP / 2 };

/** Seslendirme yoksa sözcüklerin süresi uzunluklarından bulunur. */
export function silent(text) {
  const words = [];
  let at = 0.1;
  for (const { 0: piece, index } of text.matchAll(/\p{Script=Han}[，。、；：？！]?|[^\s\p{Script=Han}]+/gu)) {
    const han = /\p{Script=Han}/u.test(piece), letters = piece.replace(/[^\p{L}\p{N}]/gu, '').length, long = han ? 0.21 : 0.12 + letters * 0.043;
    words.push({ start: at, from: index, to: index + piece.length, end: at + long });
    at += long + (/[.?!。？！]$/.test(piece) ? 0.44 : /[,:;，、；：]$/.test(piece) ? 0.22 : 0);
  }
  return { seconds: Math.max(0.6, at - 0.3), words };
}

/**
 * Anlatımdaki {işaretleri} ve [en: başka dildeki sözleri] ayırır: { spoken, marks, foreign }. `marks` sözcüklerin temiz
 * metindeki yerleri, `foreign` o metinde başka dilde söylenenlerdir: { from, to, lang }.
 */
export function unmark(text) {
  const marks = [], foreign = [];
  let spoken = '', open = null;
  for (const piece of String(text).split(/([{}\]]|\[[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*:\s*)/)) {
    if (piece === '{') marks.push(spoken.length);
    else if (piece === ']' && open) {
      if (open.from < spoken.length) foreign.push({ ...open, to: spoken.length });
      open = null;
    } else if (!open && piece.length > 3 && /^\[[a-z]{2,3}(-[A-Za-z0-9]{2,8})*:\s*$/.test(piece)) open = { lang: piece.slice(1, piece.indexOf(':')), from: spoken.length };
    else if (piece !== '}') spoken += piece;
  }
  return { spoken, marks, foreign };
}

const isOptions = (value) => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

/** Işığın dört katmanı: çizimin kaçta biri boyunda ve ne güçte. */
const GLOWS = [[4, 0.34], [8, 0.3], [18, 0.27], [40, 0.2]];

/** Parlayan çizimin çevresine taşan ışığı: çizim küçültülüp bulanıklaştırılır, katmanlar küçükten büyüğe toplanır, çizime bir kez eklenir. */
class Bloom {
  constructor(width, height) {
    const level = (part) => {
      const canvas = new OffscreenCanvas(Math.round(width / part), Math.round(height / part)), ctx = canvas.getContext('2d', { alpha: false });
      ctx.imageSmoothingQuality = 'low';
      return { canvas, ctx };
    };
    const left = (from) => GLOWS.slice(from).reduce((sum, [, power]) => sum + power, 0);
    this.half = level(2);
    // `rest`: kendinden küçük katmanların toplamdaki payı.
    this.levels = GLOWS.map(([part], i) => ({ ...level(part), blur: `blur(1.6px)${i ? '' : ` brightness(${left(0)})`}`, rest: left(i + 1) / left(i) }));
  }

  draw(ctx, source, power) {
    const put = ({ canvas, ctx: c }, from, { blend, alpha = 1, filter = 'none' }) => {
      c.globalCompositeOperation = blend;
      c.globalAlpha = alpha;
      c.filter = filter;
      c.drawImage(from, 0, 0, canvas.width, canvas.height);
    };
    const { half, levels } = this;
    put(half, source, { blend: 'copy' });
    levels.forEach((level, i) => put(level, (levels[i - 1] ?? half).canvas, { blend: 'copy', filter: level.blur }));
    for (let i = levels.length - 2; i >= 0; i--) put(levels[i], levels[i + 1].canvas, { blend: 'source-over', alpha: levels[i].rest });
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = power;
    ctx.imageSmoothingQuality = 'low';
    // Oyunun tuvali daha kısadır; ışık çizimin kendi boyuna yayılır, tuvalinkine değil.
    ctx.drawImage(levels[0].canvas, 0, 0, source.width, source.height);
    ctx.restore();
  }
}

export class Stage {
  /**
   * `voice(metin, sıra)`: anlatımın süresi ve sözcük zamanları { seconds, words }. `mouth`: kare başına ses düzeyi.
   * `marks`: bölümlerin başı ve filmin sonu { at, end }. `strict`: provada çizim hataları da bildirilir.
   * `bare`: oyun sahnesi; `calm`: az hareket istendi, ekran parlamaz.
   */
  constructor({ density = 1.5, portrait = null, voice = silent, mouth = null, seconds = 0, marks = null, strict = false, bare = false, calm = false } = {}) {
    Object.assign(this, { density, voice, mouth, seconds, marks, strict, bare, calm });
    this.time = 0;
    this.frame = 0;
    this.finished = false;
    this.camera = { ...MIDDLE, zoom: 1 };
    /** Zeminin ışığı: 1 olağan, 0 karanlık. */
    this.light = { power: 1, flash: 0, tint: C.accent, at: MIDDLE };
    /** Dersin zemine çizdiği manzaralar: { draw, shown }; yenisi eskisinin üstünde belirir. */
    this.views = [];
    this.nodes = [];
    this.side = [];
    this.lines = [];
    this.sounds = [];
    this.chapters = [];
    /** Provada görülen kusurlar: { at, text } */
    this.notes = [];
    this.entries = 0;
    this.card = { shown: 0 };
    this.host = new Host(portrait);
    now.stage = this;
  }

  // ---- Ders kodunun kullandıkları ----

  /** Parçayı sahneye koyar; görünmesi için `show()` gerekir. */
  add(...nodes) {
    for (const node of nodes.flat()) {
      if (!(node instanceof Node)) throw new Error('stage.add: this is not a piece (Icon, Box, Label, Drawing ...)');
      if (!this.nodes.includes(node)) this.nodes.push(node);
      node.stage = this;
    }
    return nodes[0];
  }

  remove(...nodes) {
    const gone = nodes.flat();
    this.nodes = this.nodes.filter((node) => !gone.includes(node));
    for (const node of gone) if (node) node.stage = null;
  }

  /** Görünen her şeyi söndürüp kaldırır; `keep` içindekiler kalır. Kamera da geri çekilir. */
  *clear(keep = [], seconds = 0.5) {
    const stay = [keep].flat(), gone = this.nodes.filter((node) => !stay.includes(node));
    yield* all(...gone.map((node) => node.hide(seconds)), this.untitle(), this.camera.zoom === 1 && this.camera.x === MIDDLE.x ? [] : this.home(seconds + 0.4));
    this.remove(gone);
  }

  /** Birkaç programdan birleşen filmde sonraki programın boş sahnesi; iki program arasında uygulama çağırır. */
  *fresh() {
    yield* all(this.clear(), this.backdrop(null), this.host.go('away'));
    this.side = [];
    Object.assign(this.camera, { ...MIDDLE, zoom: 1 });
    Object.assign(this.light, { power: 1, flash: 0, tint: C.accent });
    this.host.pose = 'talk';
    this.host.watch(null);
  }

  /** Akışı arka planda başlatır; ders beklemeden sürer. */
  run(...flows) { this.side.push(...flows.map(start)); }

  wait(seconds) { return wait(seconds); }

  /** Bu andaki kısa ses. `power` 0..1. */
  sound(name, power = 1, more = {}) {
    if (!SOUNDS[name]) return this.note(`stage.sound: there is no sound "${name}"; use one of ${Object.keys(SOUNDS).join(', ')}`);
    if (this.sounds.some((sound) => sound.name === name && this.time - sound.at < 0.09)) return undefined;
    return void this.sounds.push({ name, at: this.time, power: unit(power), ...more });
  }

  /** Bir anlık etki: burst('splash', gemi) ya da burst('dust', { x, y }, { size, tint }). */
  burst(kind, at, more = {}) {
    const world = this.nodes.findLast((node) => node.world && node.shown > 0);
    if (world && (at?.space === world || at?.z !== undefined && !at.spot || Array.isArray(at))) {
      world.burst(kind, at, more);
      if (tuneOf(kind)) this.sound(tuneOf(kind), Math.min(1, 0.55 * (more.size ?? 1)));
      return;
    }
    const place = typeof at?.spot === 'function' ? at.spot() : at;
    if (!Number.isFinite(place?.x) || !Number.isFinite(place?.y)) throw new Error("stage.burst(kind, at, { size }): at must be a piece or { x, y }");
    this.add(new Burst(kind, place, more));
    if (tuneOf(kind)) this.sound(tuneOf(kind), Math.min(1, 0.55 * (more.size ?? 1)));
  }

  chapter(name) { this.chapters.push({ name: plain(name), at: this.time }); }

  /**
   * Metni anlatır. Metindeki her {işaretli söz} sıradaki akışı başlatır: say('Pil {itince} lamba {yanar}.', akış1, akış2).
   * Anlatım ve akışlar bitince döner. Son verilen { gap } anlatımdan sonraki bekleme süresidir.
   */
  *say(text, ...flows) {
    const { gap = 0.35 } = isOptions(flows.at(-1)) ? flows.pop() : {}, { spoken, marks, foreign } = unmark(text), begin = this.time;
    if (this.bare) throw new Error('stage.say: there is no narration in a game; write on the screen with Label or Bubble');
    if (!spoken.trim()) throw new Error('stage.say: the narration is empty');
    const clip = this.voice(spoken, this.lines.length), words = clip.words.length ? clip.words : silent(spoken).words.map((w) => ({ ...w, start: (w.start / silent(spoken).seconds) * clip.seconds }));
    const given = flows.length === 1 && Array.isArray(flows[0]) && flows[0].length === marks.length && marks.length > 1 ? flows[0] : flows;
    const line = { text: spoken, foreign, clip: { ...clip, words }, start: begin, end: begin + clip.seconds, until: 0 };
    this.lines.push(line);
    if (marks.length > given.length) this.note(`stage.say has ${marks.length} {marks} but ${given.length} animations: "${text}"`);
    if (given.length > Math.max(1, marks.length)) this.note(`stage.say has ${given.length} animations but ${marks.length} {marks}: "${text}"`);
    // İşareti olmayan akış cümleyle birlikte ya da işaretlilerin ardından sırayla başlar.
    const spokenAt = (at) => Math.max(0, (words.findLast(({ from }) => from <= at)?.start ?? 0) - 0.08);
    const last = marks.length ? spokenAt(marks.at(-1)) : 0, loose = given.length - marks.length;
    const queue = given.map((flow, i) => ({ flow, at: i < marks.length ? spokenAt(marks[i]) : marks.length ? last + ((clip.seconds - last) * (i - marks.length + 1)) / (loose + 1) : (clip.seconds * i) / loose }));
    let live = [];
    for (;;) {
      const t = this.time - begin;
      while (queue.length && queue[0].at <= t) live.push(start(queue.shift().flow));
      live = live.filter((flow) => !flow.next().done);
      if (t >= clip.seconds + gap && !queue.length && !live.length) return void (line.until = this.time);
      yield;
    }
  }

  /** Kamerayı parçaya ya da { x, y } noktasına yaklaştırır; hedef boş alanın ortasına gelir. */
  *look(target, zoom = 1.6, seconds = 1.2, curve = curves.smooth) {
    const at = typeof target?.spot === 'function' ? target.spot() : target;
    if (!Number.isFinite(at?.x) || !Number.isFinite(at?.y) || !(zoom > 0)) throw new Error('stage.look(target, zoom, seconds): target must be a piece or { x, y }, zoom a positive number');
    const { free } = this;
    yield* this.fly(at.x - (free.x - MIDDLE.x) / zoom, at.y - (free.y - MIDDLE.y) / zoom, zoom, seconds, curve);
  }

  home(seconds = 1.2) { return this.fly(MIDDLE.x, MIDDLE.y, 1, seconds); }

  /** Sol üstteki kavram kartı: ad, tek cümlelik tanım, simge ve birim. */
  *term(name, about = '', { symbol = '', unit: measure = '', tint = C.accent } = {}) {
    if (this.card.shown > 0) yield* tween(this.card, { shown: 0 }, 0.3, curves.in);
    this.card = { name: plain(name), about: plain(about), symbol: plain(symbol), measure: plain(measure), tint: tone(tint), shown: 0 };
    this.sound('tab', 0.6);
    yield* tween(this.card, { shown: 1 }, 0.9, curves.linear);
  }

  *untitle() { if (this.card.shown > 0) yield* tween(this.card, { shown: 0 }, 0.35, curves.in); }

  *flash(power = 1, tint = C.accent, seconds = 0.9, at = this.free) {
    if (this.calm) return;
    Object.assign(this.light, { flash: power, tint: tone(tint), at: this.toScreen(at) });
    yield* tween(this.light, { flash: 0 }, seconds, curves.out);
  }

  /** Zemine bir manzara çizer: `draw(g, stage)`. Yenisi eskisinin yerine belirir; `null` kaldırır. Parçaların arkasında kalır, kamerayla kayar. */
  *backdrop(draw = null, seconds = 0.9) {
    if (draw !== null && typeof draw !== 'function') throw new Error('stage.backdrop: give a function (g, stage) => { ... } that paints the scenery, or null');
    const old = [...this.views], fresh = draw && { draw, shown: 0 };
    if (fresh) this.views.push(fresh);
    yield* (fresh ? tween(fresh, { shown: 1 }, seconds) : all(...old.map((view) => tween(view, { shown: 0 }, seconds))));
    this.views = this.views.filter((view) => !old.includes(view));
  }

  /** Parçalara kalan alanın ortası: 50cr4735 köşedeyken sağa kayar. */
  get free() { return { x: this.bare ? MIDDLE.x : this.host.cornered ? 820 : this.host.fronted ? 370 : MIDDLE.x, y: 320 }; }

  // ---- Yürütme ----

  note(text) { if (this.notes.length < 40 && !this.notes.some((one) => one.text === text)) this.notes.push({ at: this.time, text }); }

  /** Kamera `zoom` katına çıkarken hedef ekranda düz bir yol izler. */
  *fly(x, y, zoom, seconds, curve = curves.smooth) {
    const { camera } = this, from = { ...camera }, ratio = zoom / from.zoom, count = Math.max(1, Math.round(seconds * FPS));
    for (let n = 1; n <= count; n++) {
      const p = curve(n / count), then = from.zoom * ratio ** p;
      const way = Math.abs(ratio - 1) < 0.02 ? p : (1 - from.zoom / then) / (1 - 1 / ratio);
      Object.assign(camera, { zoom: then, x: lerp(from.x, x, way), y: lerp(from.y, y, way) });
      yield;
    }
    Object.assign(camera, { x, y, zoom });
  }

  play(film) {
    const flow = film(this);
    if (typeof flow?.next !== 'function' || flow[Symbol.asyncIterator]) throw new Error('film must be a generator function: function* film(stage) { ... }');
    this.main = flow;
    // Görünümünü seçmeyen filmlerde 50cr4735 kendiliğinden köşesine gelir; öbürlerinde yalnızca çağrılınca.
    this.run(after(0.4, () => (this.host.told || mood.chosen ? [] : this.host.go('corner'))));
    return this;
  }

  /** Bir kare ilerler. */
  step() {
    this.time = this.frame / FPS;
    this.frame += 1;
    if (this.main && !this.finished) this.finished = Boolean(this.main.next().done);
    this.side = this.side.filter((flow) => this.guarded(() => !flow.next().done));
    for (const node of this.nodes) this.guarded(() => node.step?.(1 / FPS, this));
    this.host.step(1 / FPS, this);
  }

  /** Yan akıştaki ya da bir parçadaki hata filmi durdurmaz; provada ise bildirilir. */
  guarded(run) {
    try { return run(); } catch (error) {
      if (this.strict) throw error;
      return false;
    }
  }

  /** Anlatılmakta olan satır. */
  get line() {
    const line = this.lines.at(-1);
    return line && this.time <= line.end + 0.5 ? line : null;
  }

  /** O anda söylenen sözün şiddeti 0..1. */
  get talk() {
    if (this.mouth) return this.mouth[this.frame] ?? 0;
    const { line, time } = this, t = line ? time - line.start : -1;
    if (t < 0 || t > line.clip.seconds) return 0;
    const at = line.clip.words.findLastIndex(({ start: from }) => t >= from), said = line.clip.words[at], next = line.clip.words[at + 1];
    return said && t < Math.min(said.end ?? Infinity, next ? next.start - 0.03 : line.clip.seconds) ? 0.22 + 0.6 * Math.abs(Math.sin(time * 9.1) * Math.sin(time * 5.3 + 1)) : 0;
  }

  // ---- Çizim ----

  prepare() {
    const width = W * this.density, height = H * this.density;
    this.glass = new OffscreenCanvas(width, height);
    this.pen = this.glass.getContext('2d');
    this.bloom = new Bloom(width, height);
    this.ground = new Setting();
  }

  /** Kameranın gördüğü alan. */
  get view() {
    const { x, y, zoom } = this.camera;
    return { left: x - W / 2 / zoom, right: x + W / 2 / zoom, top: y - MIDDLE.y / zoom, bottom: y + (H - MIDDLE.y) / zoom };
  }

  /** Dünyadaki noktanın ya da parçanın ekrandaki yeri. */
  toScreen(target) {
    const { camera } = this, { x, y } = typeof target.spot === 'function' ? target.spot() : target;
    return target.hud ? { x, y } : { x: MIDDLE.x + (x - camera.x) * camera.zoom, y: MIDDLE.y + (y - camera.y) * camera.zoom };
  }

  draw(ctx) {
    if (!this.glass) this.prepare();
    const { density: d, pen, camera, light, time } = this, { zoom } = camera;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    // Gerçekçi bir dünya bütün alanı kaplıyorsa arkası çizilmez; parıltısını da kendi merceği verir.
    const world = Math.max(0, ...this.nodes.map((node) => (node.world ? unit(node.shown) * unit(node.alpha) : 0)));
    if (world < 1) {
      this.ground.draw(ctx, this);
      this.ground.scenery(ctx, this, MIDDLE);
    }
    const dim = Math.max(1 - unit(light.power), mood.neon ? 0.62 * unit((zoom - 2) / 5) : 0);
    if (dim > 0) {
      ctx.globalAlpha = dim;
      ctx.fillStyle = C.shade;
      ctx.fillRect(0, 0, W, STRIP);
      ctx.globalAlpha = 1;
    }

    this.shelter(ctx);

    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, this.glass.width, this.glass.height);
    const order = this.nodes.some((node) => node.z) ? this.nodes.toSorted((a, b) => a.z - b.z) : this.nodes;
    for (const hud of [false, true]) {
      if (hud) pen.setTransform(d, 0, 0, d, 0, 0);
      else pen.setTransform(d * zoom, 0, 0, d * zoom, d * (MIDDLE.x - camera.x * zoom), d * (MIDDLE.y - camera.y * zoom));
      for (const node of order) if (Boolean(node.hud) === hud) this.paint(pen, node);
    }
    this.heading(pen);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.glass, 0, 0);
    // Bir yer çizilmişse parçalar kendi renklerinde görünür; güçlü ışık onları beyazlatırdı.
    const halo = mood.bloom * (1 - 0.8 * unit(this.views.at(-1)?.shown ?? 0) * Number(mood.neon)) * (1 - world);
    if (halo > 0) this.bloom.draw(ctx, this.glass, halo);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (light.flash > 0) glow(ctx, light.at.x, light.at.y, 1100, light.tint, light.flash * 0.6);
    this.host.draw(ctx, this);
    this.definition(ctx);
    if (this.bare) return;
    if (mood.neon) this.corners(ctx);
    this.strip(ctx);
    const { line } = this;
    if (line) caption(ctx, this.typer, line.text, (line.chunks ??= captions(this.typer, line.text, line.clip.words)), line.clip.words, time - line.start, line.clip.seconds);
    const dark = Math.max(1 - time / 0.5, this.seconds ? 1 - (this.seconds - time) / 0.45 : 0);
    if (dark > 0) {
      ctx.globalAlpha = unit(dark);
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  get typer() { return (this.typing ??= new Type(new OffscreenCanvas(8, 8).getContext('2d'))); }

  paint(pen, node) {
    if (node.broken) return;
    const { globalAlpha } = pen, transform = pen.getTransform();
    now.brush = node;
    try { node.paint(pen, this); } catch (error) {
      if (this.strict) throw error;
      node.broken = true;
      // Yarım kalan çizim sonrakileri bozmasın.
      pen.reset();
      pen.setTransform(transform);
      pen.globalAlpha = globalAlpha;
    }
    now.brush = null;
  }

  /** Kavram kartının yazısı manzaranın üstünde de okunsun diye arkasını yumuşakça karartır. */
  shelter(ctx) {
    const p = unit(this.card.shown) * unit(this.views.at(-1)?.shown ?? 0);
    if (!p || mood.neon) return;
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shade.addColorStop(0, `rgba(5, 13, 24, ${0.9 * p})`);
    shade.addColorStop(0.62, `rgba(5, 13, 24, ${0.8 * p})`);
    shade.addColorStop(1, 'rgba(5, 13, 24, 0)');
    ctx.save();
    ctx.translate(190, 150);
    ctx.scale(400, 250);
    ctx.fillStyle = shade;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  heading(pen) {
    const { name, symbol, tint, shown } = this.card;
    if (!shown) return;
    const p = ease(shown / 0.55), left = 64, wide = symbol ? 252 : 316;
    const block = type.fit(name, { width: wide, height: 84, max: 46, min: 20, rows: 2, weight: 700, family: 'display', leading: 1.06, balance: true });
    this.card.high = Math.max(50, block.height);
    pen.save();
    pen.beginPath();
    pen.rect(left - 10, 60, 430 * p, 120);
    pen.clip();
    if (symbol) {
      const size = type.fit(symbol, { width: 42, max: 36, min: 15, rows: 1, weight: 600, family: 'serif' }).size;
      pen.strokeStyle = tint;
      pen.fillStyle = C.plate;
      pen.lineWidth = 2;
      pen.beginPath();
      pen.roundRect(left, 84 + (this.card.high - 50) / 2, 50, 50, 10);
      pen.fill();
      pen.stroke();
      word(pen, symbol, left + 25, 84 + this.card.high / 2 + size * 0.33, { size, family: 'serif', color: tint, align: 'center' });
    }
    type.draw(block, left + (symbol ? 64 : 0), 84 + (this.card.high - block.height) / 2, { color: C.ink, ctx: pen });
    pen.restore();
  }

  definition(ctx) {
    const { about, measure, tint, shown, high = 50 } = this.card;
    if (!shown || !about) return;
    const p = ease((shown - 0.35) / 0.65), top = 98 + high;
    ctx.save();
    ctx.globalAlpha = p;
    ctx.fillStyle = tint;
    ctx.fillRect(64, top, 120 * p, 3);
    const block = type.fit(about, { width: 316, height: 282 - top - (measure ? 34 : 0), max: 25, min: 16, rows: 5, leading: 1.3, balance: true });
    type.draw(block, 64, top + 14 + 8 * (1 - p), { color: C.body, ctx });
    if (measure) word(ctx, measure, 64, top + 14 + block.height + 28, { size: 21, family: 'sans', color: tint });
    ctx.restore();
  }

  corners(ctx) {
    ctx.strokeStyle = 'rgba(0, 210, 222, .42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [x, way] of [[22, 1], [W - 22, -1]]) {
      ctx.moveTo(x + 26 * way, 21);
      ctx.lineTo(x, 21);
      ctx.lineTo(x, 47);
    }
    ctx.stroke();
    word(ctx, '50cr4735', 40, 41, { size: 15, family: 'mono', color: C.faint });
  }

  /** Altyazı bandı ve bölümlere ayrılmış ilerleme çubuğu. */
  strip(ctx) {
    ctx.fillStyle = C.strip;
    ctx.fillRect(0, STRIP, W, H - STRIP);
    if (!this.marks) return;
    const { at: marks, end } = this.marks, at = W * unit(this.time / end);
    const light = ctx.createLinearGradient(0, 0, W, 0);
    light.addColorStop(0, C.accent);
    light.addColorStop(1, mood.neon ? C.teal : C.accent);
    marks.forEach((from, i) => {
      const left = (from / end) * W, right = ((marks[i + 1] ?? end) / end) * W - 5;
      ctx.fillStyle = C.rail;
      ctx.fillRect(left, STRIP - 6, right - left, 5);
      if (at <= left) return;
      ctx.fillStyle = light;
      ctx.fillRect(left, STRIP - 6, Math.min(at, right) - left, 5);
    });
    ctx.fillStyle = C.bright;
    ctx.fillRect(at - 2, STRIP - 8, 4, 9);
  }
}
