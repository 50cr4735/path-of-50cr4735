// Konuya özel oyun: programın verdiği turları denetler, denetimlerin değerlerini sahneye işletir, denemeleri yargılar.
import { randomFrom } from '../random.js';
import { STRIP, W } from '../video/look.js';
import { start } from './flow.js';
import { choose, grade } from './grade.js';
import { Stage } from './stage.js';

const near = (a, b, slack) => Math.abs(a - b) <= slack + 1e-9;

/** Değer denetime uyuyor mu? */
function fits(control, value) {
  const { kind, items, slots, min, max } = control;
  if (kind === 'slider') return Number.isFinite(value) && value >= min - 1e-9 && value <= max + 1e-9;
  if (kind === 'toggle') return typeof value === 'boolean';
  if (kind === 'choice' || kind === 'spot') return items.includes(value);
  if (kind === 'order') return Array.isArray(value) && value.length === items.length && items.every((item) => value.includes(item));
  return value !== null && typeof value === 'object' && Object.keys(value).length === items.length && items.every((item) => slots.includes(value[item]));
}

function same(control, a, b) {
  if (control.kind === 'slider') return near(a, b, control.step / 2);
  if (control.kind === 'order') return a.length === b.length && a.every((item, i) => item === b[i]);
  if (control.kind === 'match') return control.items.every((item) => a[item] === b[item]);
  return a === b;
}

export class Round {
  constructor(source, at) {
    const where = `rounds[${at}]`, needs = (good, text) => { if (!good) throw new Error(`${where}: ${text}`); };
    needs(source && typeof source === 'object', 'must be an object { goal, controls, answer, hint, why }');
    const { goal, controls, answer, right, before, live, after, hint, why } = source;
    needs(typeof goal === 'string' && goal.trim(), 'goal is missing: one short sentence that says what to achieve');
    needs(goal.length <= 220, 'goal is too long, at most 160 characters');
    needs(controls && typeof controls === 'object' && !Array.isArray(controls) && Object.keys(controls).length, 'controls is missing: { name: slider(...) | choice(...) | toggle(...) | spot(...) | order(...) | match(...) }');
    for (const [name, control] of Object.entries(controls)) needs(typeof control?.kind === 'string' && 'label' in control, `controls.${name} must be made with slider, choice, toggle, spot, order or match`);
    needs(Object.keys(controls).length <= 4, 'use at most 4 controls in one round');
    needs(answer && typeof answer === 'object', 'answer is missing: { name: value } with a winning value for every control');
    for (const [name, control] of Object.entries(controls)) {
      needs(name in answer, `answer.${name} is missing`);
      needs(fits(control, answer[name]), `answer.${name} = ${JSON.stringify(answer[name])} is not a possible value of that ${control.kind}`);
    }
    for (const [name, value] of Object.entries({ right, live, after, before })) needs(value === undefined || typeof value === 'function', `${name} must be a function`);
    needs(typeof hint === 'string' && hint.trim(), 'hint is missing: shown after a wrong try');
    needs(typeof why === 'string' && why.trim(), 'why is missing: explains the answer after a right try');
    Object.assign(this, { source, goal: goal.trim(), controls, answer, hint: hint.trim(), why: why.trim() });
  }

  /** Denetimlerin ilk değerleri; sıralama doğru sırayla başlamaz. */
  first(random) {
    return Object.fromEntries(Object.entries(this.controls).map(([name, control]) => {
      if (control.kind !== 'order') return [name, control.kind === 'match' ? {} : control.start];
      let mixed = [...control.items];
      for (let turn = 0; turn < 20; turn++) {
        for (let i = mixed.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [mixed[i], mixed[j]] = [mixed[j], mixed[i]]; }
        if (!same(control, mixed, this.answer[name])) break;
      }
      return [name, mixed];
    }));
  }

  /** Bütün denetimlere bir değer verilmiş mi? */
  full(values) { return Object.entries(this.controls).every(([name, control]) => fits(control, values[name])); }

  accepts(values) {
    if (!this.full(values)) return false;
    if (this.source.right) return Boolean(this.source.right(structuredClone(values)));
    return Object.entries(this.controls).every(([name, control]) => same(control, values[name], this.answer[name]));
  }

  /** Arayüzün bilmesi gerekenler; işlevler ve parçalar dışarı çıkmaz. */
  describe() {
    const controls = Object.entries(this.controls).map(([name, { kind, label, items, slots, min, max, step, unit, start: begin }]) => ({ name, kind, label, items, slots, min, max, step, unit, start: kind === 'order' || kind === 'match' ? null : begin }));
    return { goal: this.goal, hint: this.hint, why: this.why, controls };
  }
}

/** Programı kurar: { title, intro, rounds }. Eksik ya da yanlış bir şey varsa nedeniyle hata verir. */
export function opened(game, stage) {
  if (!game) throw new Error('there is no function named game. Write: function game(stage) { ... return { title, intro, rounds: [...] }; }');
  const made = game(stage);
  if (!made || typeof made !== 'object' || typeof made.next === 'function' || typeof made.then === 'function') throw new Error('game(stage) must be an ordinary function (no * and no async) that returns { title, intro, rounds }');
  const { title, intro, rounds } = made;
  if (typeof title !== 'string' || !title.trim()) throw new Error('game(stage) must return a title');
  if (typeof intro !== 'string' || !intro.trim()) throw new Error('game(stage) must return an intro: one or two sentences that say how to play');
  if (!Array.isArray(rounds) || rounds.length < 3 || rounds.length > 8) throw new Error('game(stage) must return 4 to 6 rounds');
  return { title: title.trim(), intro: intro.trim(), rounds: rounds.map((round, i) => new Round(round, i)) };
}

/** Oyunun sahnesi: 50cr4735 yanda durduğu için çizilmez, anlatım ve altyazı yoktur. */
export const scene = (more) => new Stage({ bare: true, ...more });

export async function play(make, { density, calm, port, send }) {
  const stage = scene({ density, calm }), { title, intro, rounds } = opened(make().game, stage);
  const canvas = new OffscreenCanvas(W * density, Math.round(STRIP * density)), ctx = canvas.getContext('2d', { alpha: false }), random = randomFrom(Math.round(Date.now() % 1e9));
  let round = null, values = {}, busy = 0, heard = 0, turn = 0, late = 0, drawn = 0, before = 0;
  const act = (flow, then) => stage.run((function* () {
    busy += 1;
    try { yield* start(flow); } catch (error) { console.warn(error); } finally { busy -= 1; }
    then?.();
  })());
  /** Değerleri sahneye işletir; bunun başlattığı akış bir sonraki değişikliğe kadar yürür. */
  const live = () => {
    const mine = ++turn, flow = start(stage.guarded(() => round.source.live?.(structuredClone(values))));
    stage.run((function* () { while (mine === turn && !flow.next().done) yield; })());
  };
  const answer = {
    round({ n }) {
      // Önceki turun canlandırması bitmeden geçildiyse kalanı bir anda tamamlanır.
      for (let i = 0; busy && i < 900; i++) stage.step();
      heard = stage.sounds.length;
      round = rounds[n];
      values = round.first(random);
      send({ type: 'round', n, values });
      act(() => round.source.before?.(structuredClone(values)), live);
    },
    set(data) {
      values = data.values;
      live();
    },
    try() {
      const full = round.full(values), ok = full && Boolean(stage.guarded(() => round.accepts(values)));
      send({ type: 'judged', ok, full });
      if (full) act(() => round.source.after?.(ok, structuredClone(values)));
    },
    tick({ steps }) {
      // Kareler uzun süre geç geliyorsa bilgisayar yetişemiyordur: ayrıntı bir basamak iner. İlk karelerde
      // gölgelendiriciler hazırlandığı için onlar sayılmaz; oyuna verilen ara da en çok bir kare sayılır.
      const now = performance.now(), took = Math.min(500, now - before);
      before = now;
      if (++drawn > 8) late = Math.max(0, late + took - 45);
      if (late > 1500 && grade.level > 0) { choose(['simple', 'standard'][grade.level - 1]); late = drawn = 0; }
      for (let i = Math.min(6, steps); i > 0; i--) stage.step();
      stage.draw(ctx);
      const image = canvas.transferToImageBitmap(), places = {};
      for (const { kind, places: list, r } of Object.values(round?.controls ?? {})) if (kind === 'spot') for (const [name, place] of Object.entries(list)) {
        const at = stage.toScreen(place), size = Math.max(place.width ?? 0, place.height ?? 0) * (place.grown ?? 1) * stage.camera.zoom;
        places[name] = [at.x / W, at.y / STRIP, Math.max(34, Math.min(120, r || size / 2 + 8)) / W];
      }
      const sounds = stage.sounds.slice(heard).map(({ name, power, pitch }) => ({ name, power, pitch }));
      heard = stage.sounds.length;
      send({ type: 'frame', image, places, sounds, busy: busy > 0 }, [image]);
    },
  };
  send({ type: 'game', title, intro, rounds: rounds.map((one) => one.describe()) });
  port.onmessage = ({ data }) => {
    try { answer[data.type]?.(data); } catch (error) { send({ type: 'failed', message: String(error?.stack ?? error) }); }
  };
}
