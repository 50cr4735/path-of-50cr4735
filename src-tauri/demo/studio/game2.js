// Zamanında Tekrar: aynı emek, doğru günlere yayılınca kalıcı olur.
function game(stage) {
  const { label, rounds } = T;

  // Bitki: dört kova su günlere dağıtılır.
  const week = new Cells({ columns: 4, rows: 1, size: 112, gap: 18, x: 640, y: 92, tint: 'blue' }), plant = pot(640, 430);
  const SHARE = [[0, 0, 0, 0], [0, 0, 1, 1], [0, 0, 1, 2], [0, 1, 2, 3]], drops = [0, 1, 2, 3].map((i) => new Icon('💧', { x: 640, y: 92, size: 46, tint: 'blue', z: 2 }));
  // Aynı güne düşen damlalar gözün içinde yan yana durur.
  const rest = (share, i) => {
    const mates = share.map((day, k) => [day, k]).filter(([day]) => day === share[i]).map(([, k]) => k), k = mates.indexOf(i), { x, y } = week.at(share[i]);
    return mates.length === 1 ? { x, y } : { x: x - 25 + (k % 2) * 50, y: mates.length === 2 ? y : y - 25 + Math.floor(k / 2) * 50 };
  };
  const pouring = function* (share) {
    Object.assign(plant, { grow: 0.25, water: 0, spill: 0, droop: 0 });
    for (const day of [0, 1, 2, 3]) {
      const amount_ = share.filter((one) => one === day).length, from = week.at(day);
      if (!amount_) continue;
      const beads = Array.from({ length: amount_ }, (_, i) => new Icon('💧', { x: from.x + (i - (amount_ - 1) / 2) * 30, y: from.y, size: 46, tint: 'blue', z: 3 }));
      yield* all(...beads.map((bead, i) => all(bead.show(0.1), bead.to({ x: 640 + (i - (amount_ - 1) / 2) * 34, y: 450 }, 0.5, curves.in))));
      beads.forEach((bead) => stage.remove(bead));
      if (amount_ === 1) {
        plant.water = 0.3;
        yield* tween(plant, { water: 0, droop: Math.max(0, plant.droop - 0.1), grow: plant.grow + 0.19 }, 0.35);
      } else yield* tween(plant, { water: amount_ / 4, spill: amount_ / 4, droop: amount_ / 4 }, 0.5);
    }
  };

  // Bellek: her tekrar eğriyi yukarı taşır, hatırlayarak yapılanı unutmayı da yavaşlatır.
  const START = 1.2, LINE = 0.4, END = 30;
  const recall = (days) => {
    const points = [[0, 1]], lows = [];
    let from = 0, hold = START;
    for (const day of [...days, END]) {
      for (let i = 1; i <= 24; i++) { const x = lerp(from, day, i / 24); points.push([x, Math.exp(-(x - from) / hold)]); }
      const low = Math.exp(-(day - from) / hold);
      lows.push(low);
      hold = low < LINE ? START : hold * (1 + 3.2 * (1 - low));
      from = day;
      if (day < END) points.push([day, 1]);
    }
    return { points, lows };
  };
  const chart = new Graph({ x: 660, y: 296, width: 860, height: 400, across: { name: label.day, max: END, step: 5 }, up: { name: label.left, max: 1.1, step: 0 } });
  const danger = chart.area(() => LINE, 0, END, { tint: 'rose' }), warning = new Label(label.danger, { ...chart.at(25, 0.1), size: 26, z: 2 });
  const memory = new Drawing((g, me) => {
    const days = me.days.map((day) => clamp(day / END) * END).toSorted((a, b) => a - b), { points } = recall(days);
    let count = Math.round(points.length * me.p);
    for (const [wide, strength] of [[13, 0.25], [5, 1]]) {
      for (let i = 1; i < count; i++) {
        const [a, b] = [points[i - 1], points[i]], up = b[0] === a[0];
        g.strokeStyle = fade(up ? 'amber' : Math.min(a[1], b[1]) < LINE ? 'rose' : 'teal', strength);
        g.lineWidth = wide;
        g.lineCap = 'round';
        g.beginPath();
        for (const [x, y] of [a, b]) { const q = chart.at(x, y); g.lineTo(q.x, q.y); }
        g.stroke();
      }
    }
    for (const day of days) {
      const q = chart.at(day, 1);
      sphere(g, q.x, q.y, 11, 'amber');
      tagged(g, String(Math.round(day)), q.x, q.y - 20, { size: 24, color: TINT.amber });
    }
  }, { x: 0, y: 0, days: [10], p: 1, z: 1 });
  let goal = [10];
  stage.run(forever(function* () {
    memory.days = goal.map((day, i) => (memory.days[i] ?? day) + (day - (memory.days[i] ?? day)) * 0.2);
    yield;
  }));
  const judged = (ok) => (ok ? all(chart.pulse(), stage.flash(0.5, 'teal')) : all(danger.pulse(), chart.shake(), memory.shake()));

  // Takvim: yirmi bir gün.
  const DAYS = Array.from({ length: 21 }, (_, i) => String(i + 1));
  const month = new Cells({ columns: 7, rows: 3, size: 116, gap: 12, x: 640, y: 320 }), arrow = new Arrow({ ...month.at(2), y: month.at(2).y - 62 }, { ...month.at(6), y: month.at(6).y - 62 }, { tint: 'amber', bend: -0.4, thick: 6, gap: 0, z: 3 });
  const faces = ['🙂', '😓', '😶'].map((icon, i) => new Icon(icon, { x: 1185, y: 192 + i * 128, size: 88, natural: true, z: 4 + i }));
  const TARGET = [20, 10, 0];

  return {
    title: T.title,
    intro: T.intro,
    rounds: [
      {
        ...rounds[0],
        controls: { days: slider(label.spread, 1, 4, { step: 1, start: 1 }) },
        answer: { days: 4 },
        before: () => all(week.show(0.6), plant.show(), ...drops.map((drop) => drop.show(0.4))),
        live: (v) => all(...drops.map((drop, i) => drop.to(rest(SHARE[v.days - 1], i), 0.35))),
        *after(ok, v) {
          yield* pouring(SHARE[v.days - 1]);
          yield* (ok ? stage.flash(0.5, 'amber') : plant.shake());
        },
      },
      {
        ...rounds[1],
        controls: { day: slider(label.first, 1, 14, { step: 1, start: 10 }) },
        answer: { day: 1 },
        *before() {
          yield* all(week.hide(0.3), plant.hide(0.3), ...drops.map((drop) => drop.hide(0.3)));
          yield* chart.show(0.7);
          yield* all(danger.show(0.5), warning.show(0.4), memory.show(0.4));
        },
        live: (v) => { goal = [v.day]; },
        after: judged,
      },
      {
        ...rounds[2],
        controls: { day: spot(label.tapDay, Object.fromEntries(DAYS.slice(3).map((day, i) => [day, month.at(i + 3)])), { r: 58 }) },
        answer: { day: '7' },
        *before() {
          yield* all(chart.hide(0.3), danger.hide(0.3), warning.hide(0.3), memory.hide(0.3));
          yield* month.empty(DAYS.map((_, i) => i), { text: DAYS, gap: 0.02 });
          yield* month.fill([0, 2], { tint: 'teal' });
        },
        *after(ok, v) {
          const at = Number(v.day) - 1;
          yield* month.fill(at, { tint: ok ? 'amber' : 'rose' });
          if (ok) return void (yield* all(arrow.show(0.5), month.pulse()));
          yield* month.shake();
          yield* month.empty(at);
        },
      },
      {
        ...rounds[3],
        controls: { next: match(label.then, label.results, [2, 0, 1].map((i) => label.moves[i])) },
        answer: { next: Object.fromEntries(label.results.map((result, i) => [result, label.moves[i]])) },
        *before() {
          yield* arrow.hide(0.2);
          yield* all(month.fill(6, { tint: 'amber' }), stagger(0.1, ...faces.map((face) => face.show(0.3))));
        },
        live: (v) => all(...faces.map((face, i) => {
          const move = label.moves.indexOf(v.next[label.results[i]]);
          return face.to(move < 0 ? { x: 1185, y: 192 + i * 128 } : month.at(TARGET[move]), 0.5);
        })),
        after: (ok, v) => (ok ? all(...faces.map((face) => face.pulse()), stage.flash(0.4, 'amber')) : all(...faces.filter((_, i) => v.next[label.results[i]] !== label.moves[i]).map((face) => face.shake()))),
      },
      {
        ...rounds[4],
        controls: { b: slider(label.reviews[0], 2, 12, { start: 10 }), c: slider(label.reviews[1], 3, 20, { start: 12 }), d: slider(label.reviews[2], 5, 30, { start: 14 }) },
        answer: { b: 3, c: 7, d: 21 },
        right: ({ b, c, d }) => b < c && c < d && recall([1, b, c, d]).lows.every((low) => low >= LINE),
        *before() {
          goal = [1, 10, 12, 14];
          yield* all(month.hide(0.3), ...faces.map((face) => face.hide(0.3)));
          yield* chart.show(0.6);
          yield* all(danger.show(0.4), warning.show(0.4), memory.show(0.4));
        },
        live: (v) => { goal = [1, v.b, v.c, v.d]; },
        after: judged,
      },
    ],
  };
}
