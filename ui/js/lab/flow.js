// Zaman akışı: filmler ve oyunlar, her karede bir adım ilerleyen üreteçlerle (function*) yazılır.
// `yield* tween(parça, { x: 100 }, 1)` bir saniyede taşır, sonra alt satıra geçer.

export const FPS = 60;

export const curves = {
  linear: (p) => p,
  smooth: (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2),
  out: (p) => 1 - (1 - p) ** 3,
  in: (p) => p ** 3,
  spring: (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2,
};

/** Akışı başlatır: üreteç, üreteç döndüren işlev ya da bunların dizisi olabilir. */
export function start(flow) {
  const made = typeof flow === 'function' ? flow() : flow;
  if (Array.isArray(made)) return all(...made);
  if (made?.then || made?.[Symbol.asyncIterator]) throw new Error('a flow must come from a generator function (function*), not from an async function');
  return typeof made?.next === 'function' ? made : [][Symbol.iterator]();
}

export function* wait(seconds) {
  if (!(seconds >= 0)) throw new Error(`wait(seconds): ${seconds} is not a number`);
  for (let n = Math.round(seconds * FPS); n > 0; n--) yield;
}

/** Nesnenin sayısal alanlarını hedefe götürür. */
export function* tween(target, goal, seconds = 0.8, curve = curves.smooth) {
  if (!target || typeof target !== 'object') throw new Error('tween(target, goal, seconds): target is not an object');
  const shape = typeof curve === 'function' ? curve : curves[curve] ?? curves.smooth;
  const keys = Object.keys(goal ?? {}), from = keys.map((key) => target[key]), count = Math.max(1, Math.round(seconds * FPS));
  keys.forEach((key, i) => {
    if (!Number.isFinite(from[i]) || !Number.isFinite(goal[key])) throw new Error(`tween: "${key}" must be a number on both sides (${from[i]} -> ${goal[key]})`);
  });
  for (let n = 1; n <= count; n++) {
    const p = shape(n / count);
    keys.forEach((key, i) => { target[key] = from[i] + (goal[key] - from[i]) * p; });
    yield;
  }
}

/** Akışları birlikte yürütür; hepsi bitince biter. */
export function* all(...flows) {
  let live = flows.map(start);
  while (live.length) {
    live = live.filter((flow) => !flow.next().done);
    if (live.length) yield;
  }
}

/** Akışları art arda yürütür. */
export function* chain(...flows) {
  for (const flow of flows) yield* start(flow);
}

export function* after(seconds, flow) {
  yield* wait(seconds);
  yield* start(flow);
}

/** Akışları `gap` saniye arayla başlatır. */
export const stagger = (gap, ...flows) => all(...flows.flat().map((flow, i) => after(gap * i, flow)));

/** Akışı film bitene kadar yineler; `stage.run` ile başlatılır. */
export function* forever(flow) {
  for (;;) {
    const turn = start(flow);
    let moved = false;
    while (!turn.next().done) { moved = true; yield; }
    if (!moved) yield;
  }
}
