// Aralıklı Tekrar: aynı dört saat neden birinde bir gecede silinir, öbüründe aylarca kalır?
theme({ accent: 'amber' });

function* film(stage) {
  const { host } = stage, { say, label } = T, chapters = (i) => stage.chapter(T.chapters[i]);

  chapters(0);
  yield* host.go('away');
  // İki arkadaş, dörder saat ve dörder gün.
  const team = [['🦉', 'amber', 205], ['🐢', 'teal', 405]].map(([icon, tint, y]) => ({
    who: new Icon(icon, { x: 130, y, size: 140, tint }),
    days: new Cells({ columns: 4, rows: 1, size: 104, gap: 16, x: 690, y, tint }),
    hours: [0, 1, 2, 3].map((i) => new Icon('⏰', { x: 260 + (i % 2) * 62, y: y - 31 + Math.floor(i / 2) * 62, size: 54, tint, z: 2 })),
    bulb: new Icon('💡', { x: 1120, y, size: 120, tint, alpha: 0.12 }),
  }));
  const [owl, turtle] = team, names = label.days.map((text, i) => new Label(text, { x: 510 + i * 120, y: 122, size: 24, color: 'grey' }));
  const when = new Label(label.next, { x: 1120, y: 300, size: 30, color: 'amber' }), title = new Title(label.title, { y: 548 });
  // Saatler kendi gününe, oradakilerin üstünden atlayarak gider.
  const leap = (hour, { x, y }, seconds = 0.6) => all(hour.to({ x }, seconds), chain(hour.to({ y: y - 115 }, seconds / 2, curves.out), hour.to({ y }, seconds / 2, curves.in)));
  yield* stage.say(say[0], owl.who.show(), () => turtle.who.show(), () => all(...team.map(({ hours }) => stagger(0.12, ...hours.map((hour) => hour.show(0.4))))));
  yield* all(...team.map(({ days }) => days.show(0.6)), stagger(0.08, ...names.map((name) => name.show(0.3))));
  yield* stage.say(say[1], function* () {
    const { x, y } = owl.days.at(3);
    yield* all(...owl.hours.map((hour, i) => hour.to({ x: x - 24 + (i % 2) * 48, y: y - 24 + Math.floor(i / 2) * 48, scale: 0.8 }, 0.9)), after(0.7, owl.days.fill(3, { to: 0.45 })));
    yield* new Icon('🌙', { x: x + 74, y: y - 46, size: 52, tint: 'amber', z: 3 }).show(0.4);
  }, () => stagger(0.35, ...turtle.hours.map((hour, i) => () => all(leap(hour, turtle.days.at(i)), after(0.4, turtle.days.fill(i, { to: 0.45 }))))));
  yield* stage.say(say[2], () => all(when.show(0.4), ...team.map(({ bulb }) => chain(bulb.show(0.3), bulb.to({ alpha: 1 }, 0.5)))), function* () {
    yield* when.write(label.month);
    stage.sound('fall');
    yield* all(owl.bulb.to({ alpha: 0.14 }, 1.6), turtle.bulb.pulse());
    yield* title.show();
  }, { gap: 0.9 });

  chapters(1);
  yield* all(stage.clear(owl.bulb), host.go('corner'), owl.bulb.to({ x: 840, y: 280, scale: 1.9, alpha: 0.3 }, 1));
  // Ebbinghaus'un anlamsız hecelerle yaptığı ölçümler: gün, kalan yüzde.
  const DATA = [[0, 100], [1, 34], [2, 28], [6, 25], [31, 21]], soft = (x) => Math.log(x + 0.05);
  const kept = (x) => {
    const i = Math.max(1, DATA.findIndex(([day]) => day >= x)), [a, from] = DATA[i - 1], [b, to] = DATA[i];
    return lerp(from, to, (soft(x) - soft(a)) / (soft(b) - soft(a)));
  };
  const nonsense = row(['ZOF', 'WUX', 'KEB', 'TIV', 'NUV', 'GEX'].map((text) => new Box(text, { width: 118, height: 62, size: 28 })), { x: 840, y: 84, gap: 14 });
  const chart = new Graph({ x: 870, y: 362, width: 640, height: 320, across: { name: label.day, max: 31, step: 5 }, up: { name: label.left, unit: '%', max: 100, step: 25 } });
  const drop = chart.curve(kept, { from: 0, to: 1, tint: 'rose' }), slow = chart.curve(kept, { from: 1, to: 31, tint: 'rose' });
  const scholar = new Label('Hermann Ebbinghaus, 1885', { x: 840, y: 450, size: 34 });
  yield* stage.say(say[3], () => all(scholar.show(), owl.bulb.pulse()), () => all(owl.bulb.hide(0.4), scholar.to({ y: 250, scale: 0.7, x: 190, alpha: 0.7 }, 0.7), stagger(0.16, ...nonsense.map((box) => box.show(0.4)))));
  yield* chart.show(0.8);
  yield* stage.say(say[4], function* () {
    stage.sound('fall');
    yield* all(drop.show(1.1), stagger(0.14, ...[4, 1, 5, 2].map((i) => nonsense[i].to({ alpha: 0.12, y: 104 }, 0.5))));
    yield* chart.dot(1, 34, { label: amount(34, '%', 0), tint: 'rose' }).show(0.4);
  }, function* () {
    yield* slow.show(1.8);
    yield* chart.dot(31, 21, { label: amount(21, '%', 0), tint: 'rose' }).show(0.4);
  }, { gap: 0.8 });

  chapters(2);
  yield* stage.clear();
  // Yalnız biçimi gösterir: her tekrardan sonra unutma yavaşlar.
  const plan = new Graph({ x: 850, y: 330, width: 680, height: 400, across: { name: label.day, max: 30, step: 0 }, up: { name: label.left, max: 1.08, step: 0 } });
  const DAYS = [0, 1, 3, 7, 21, 30], HOLD = [0.9, 3.2, 9, 42, 190], fade_ = (i) => (x) => Math.exp(-(x - DAYS[i]) / HOLD[i]);
  const parts = HOLD.map((_, i) => plan.curve(fade_(i), { from: DAYS[i], to: DAYS[i + 1], tint: i ? 'teal' : 'rose', thick: 5 }));
  const alone = plan.curve((x) => 0.2 + 0.8 * Math.exp(-x / 1.1), { from: 0, to: 30, tint: 'rose', dashed: true, thick: 3, label: label.without });
  const review = function* (i, seconds) {
    const low = fade_(i - 1)(DAYS[i]), rise = plan.curve((x) => lerp(low, 1, (x - DAYS[i]) / 0.02), { from: DAYS[i], to: DAYS[i] + 0.02, tint: 'amber', thick: 5 });
    stage.sound('rise', 0.6);
    yield* all(rise.show(0.3), plan.dot(DAYS[i], 1, { tint: 'amber', label: String(DAYS[i]) }).show(0.3));
    yield* parts[i].show(seconds);
  };
  yield* all(plan.show(0.8), after(0.5, parts[0].show(0.8)));
  stage.run(alone.show(2.4));
  yield* stage.say(say[5], () => plan.pulse(), () => review(1, 1));
  yield* stage.say(say[6], function* () {
    yield* review(2, 0.8);
    yield* review(3, 1);
    yield* review(4, 0.7);
  }, stage.term(label.term, label.termText, { tint: 'amber' }), { gap: 0.9 });

  chapters(3);
  yield* stage.clear();
  const flood = pot(620), garden = pot(1040);
  const rain = function* (plant, count, gap, size) {
    yield* stagger(gap, ...Array.from({ length: count }, (_, i) => function* () {
      const bead = new Icon('💧', { x: plant.x + ((i * 37) % 60) - 30, y: 60, size, tint: 'blue' });
      yield* all(bead.show(0.12), bead.to({ y: 440 }, 0.55, curves.in));
      stage.remove(bead);
    }));
  };
  stage.run(all(flood.show(), garden.show()));
  const bucket = new Icon('🪣', { x: 620, y: 110, size: 120, natural: true });
  yield* stage.say(say[7], () => all(bucket.show(0.3), after(0.2, bucket.to({ angle: -70 }, 0.6)), after(0.5, rain(flood, 16, 0.05, 58)), after(0.9, tween(flood, { water: 1 }, 0.5))), () => all(bucket.hide(0.4), tween(flood, { spill: 1 }, 0.7), after(0.5, tween(flood, { droop: 1 }, 1.6))));
  yield* stage.say(say[8], function* () {
    for (let i = 1; i <= 4; i++) {
      yield* all(rain(garden, 2, 0.12, 44), after(0.4, tween(garden, { water: 0.3 }, 0.2)));
      yield* tween(garden, { water: 0, grow: 0.25 + i * 0.19 }, 0.45);
    }
  }, () => stage.flash(0.4, 'amber'), { gap: 0.8 });

  chapters(4);
  yield* stage.clear();
  const month = new Cells({ columns: 7, rows: 3, size: 92, gap: 10, x: 820, y: 290 }), head = new Label(label.calendar, { x: 820, y: 92, size: 28, color: 'grey' });
  const mark = (day, tint = 'amber') => month.fill(day - 1, { tint, text: String(day) });
  yield* all(month.show(0.8), head.show());
  yield* stage.say(say[9], mark(1), () => mark(3), () => mark(7), () => mark(21));
  const hints = row([new Box(label.ten, { width: 300, height: 74, size: 28, icon: '⏱️', tint: 'cyan' }), new Box(label.recall, { width: 340, height: 74, size: 28, icon: '🙈', tint: 'violet' })], { x: 820, y: 540, gap: 28 });
  yield* stage.say(say[10], hints[0].show(), () => hints[1].show(), { gap: 0.6 });

  chapters(5);
  yield* all(head.hide(0.3), ...hints.map((box) => box.hide(0.3)));
  host.pose = 'ask';
  const pin = new Icon('📍', { ...month.at(2), size: 76, natural: true, z: 4 });
  pin.y -= 84;
  yield* stage.say(say[11], () => all(pin.show(), month.fill(2, { tint: 'rose', text: '?' }), month.shake()), { gap: 1.9 });
  const [one, three, seven] = [1, 3, 7].map((day) => month.at(day - 1));
  const back = new Arrow({ x: three.x, y: three.y + 52 }, { x: one.x, y: one.y + 52 }, { tint: 'amber', bend: -0.7, thick: 6, gap: 0, z: 3 });
  const on = new Arrow({ x: three.x, y: three.y + 52 }, { x: seven.x, y: seven.y + 52 }, { tint: 'green', bend: 0.45, thick: 6, gap: 0, dashed: true, z: 3 });
  host.pose = 'proud';
  yield* stage.say(say[12], () => all(back.show(), pin.to({ x: one.x }, 0.8), after(0.6, mark(1))), () => all(on.show(), month.fill(6, { tint: 'green' })), { gap: 1 });

  chapters(6);
  yield* stage.clear();
  yield* host.go('front');
  const recap = new Recap(label.recap.map((text, i) => ({ icon: ['📉', '🔁', '📅'][i], text, tint: ['rose', 'teal', 'amber'][i] })));
  yield* stage.say(say[13], recap.next(), () => recap.next(), () => recap.next());
  yield* stage.say(say[14], recap.close(label.close), { gap: 1.1 });
}
