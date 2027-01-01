// Hatırlayarak Çalış: bir sayfa kapanınca akılda ne kalır, nasıl daha çok kalır?
theme({ accent: 'cyan', letters: 'book' });

function* film(stage) {
  const { host } = stage, { say, label } = T, chapters = (i) => stage.chapter(T.chapters[i]);
  const LONG = [0.92, 1, 0.84, 0.96, 0.62, 0.98, 0.88, 1, 0.54], MISSED = [2, 5, 7];
  // Satırlar: `lit` her birinin parlaklığı, `amber` işaretliler, `scan` okuyan ışığın yeri (0..1).
  const rows = (g, me, x, y, wide, gap, thick) => LONG.forEach((long, i) => {
    const near = me.scan >= 0 ? clamp(1.1 - Math.abs(me.scan * 10 - i - 0.5)) : 0, light = Math.max(me.lit[i], near);
    if (light < 0.02) return;
    const tint = me.amber.includes(i) ? 'amber' : me.tint, full = wide * long * (me.writing ? clamp(me.lit[i]) : 1);
    if (light > 0.6) glow(g, x + full / 2, y + i * gap, full * 0.6, tint, 0.16 * light);
    g.fillStyle = fade(tint, 0.14 + 0.8 * light);
    g.beginPath();
    g.roundRect(x, y + i * gap - thick / 2, full, thick, thick / 2);
    g.fill();
  });
  // Sayfa: `cover` 0'dan 1'e gidince kapak kapanır.
  const page = (more) => new Drawing((g, me) => {
    const w = me.width, h = me.height, left = -w / 2;
    panel(g, left, -h / 2, w, h, { tint: me.tint });
    g.fillStyle = fade(me.tint, 0.85);
    g.beginPath();
    g.roundRect(left + 34, -h / 2 + 32, w * 0.46, 14, 7);
    g.fill();
    rows(g, me, left + 34, -h / 2 + 84, w - 68, (h - 124) / 8, 10);
    if (me.cover < 0.01) return;
    const edge = left + w * me.cover, lean = Math.sin(me.cover * Math.PI) * 30;
    g.beginPath();
    for (const [x, y] of [[left, -h / 2], [edge, -h / 2 - lean], [edge, h / 2 + lean], [left, h / 2]]) g.lineTo(x, y);
    g.closePath();
    g.fillStyle = blend('#07111f', me.tint, 0.16);
    g.fill();
    g.strokeStyle = me.tint;
    g.lineWidth = 4;
    g.stroke();
    if (me.cover < 0.9) return;
    g.strokeStyle = fade(me.tint, 0.35);
    g.lineWidth = 2;
    g.strokeRect(left + 20, -h / 2 + 20, w - 40, h - 40);
    word(g, '?', 0, 46, { size: 130, color: fade(me.tint, me.cover * 10 - 9), align: 'center' });
  }, { width: 290, height: 390, cover: 0, scan: -1, lit: Array(9).fill(0), amber: [], tint: 'cyan', ...more });
  const light = (me, which, value, seconds = 0.5) => tween(me.lit, Object.fromEntries(which.map((i) => [i, value])), seconds);
  const ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const read = function* (book, seconds) {
    book.scan = 0;
    yield* tween(book, { scan: 1 }, seconds, curves.linear);
    book.scan = -1;
  };

  chapters(0);
  yield* host.go('away');
  const book = page({ x: 390, y: 345, lit: Array(9).fill(0.3) });
  const mind = new Drawing((g, me) => rows(g, me, -72, -92, 150, 21, 8), { x: 16, y: -24, scan: -1, lit: Array(9).fill(0), amber: [], tint: 'violet' });
  const head = new Path([[-34, 196], [-44, 150], [-92, 146], [-108, 112], [-104, 84], [-112, 62], [-142, 36], [-116, -6], [-112, -62], [-82, -132], [-6, -170], [84, -152], [142, -84], [146, 4], [112, 78], [104, 130], [122, 196]], { x: 0, y: 0, smooth: true, closed: true, fill: true, tint: 'violet' });
  const person = new Group([head, mind], { x: 890, y: 345 });
  const title = new Title(label.title, { y: 62 });
  const moon = new Icon('🌙', { x: 130, y: 300, size: 90, tint: 'amber' }), sky = new Path([[130, 300], [380, 90], [640, 40], [900, 90], [1150, 300]], { smooth: true });
  stage.run(all(book.show(), person.show()));
  yield* stage.say(say[0], function* () {
    for (const light_ of [0.3, 0.5, 0.75]) {
      yield* all(read(book, 0.9), light(mind, ALL, light_, 0.9), light(book, ALL, light_ + 0.2, 0.9));
    }
  }, () => all(light(mind, ALL, 1), head.pulse()));
  stage.run(chain(all(moon.show(0.3), sky.ride(moon, 1.5)), () => moon.hide(0.3)));
  yield* stage.say(say[1], () => tween(book, { cover: 1 }, 0.9), function* () {
    host.pose = 'ask';
    yield* all(stage.look(person, 1.45, 1), stagger(0.12, ...[4, 0, 7, 2, 8, 3, 5].map((i) => light(mind, [i], 0, 0.5))));
    yield* wait(0.5);
    yield* all(stage.home(0.9), after(0.6, title.show()));
  }, { gap: 0.7 });

  chapters(1);
  host.pose = 'talk';
  yield* all(title.hide(), host.go('corner'), book.to({ x: 590, y: 330, scale: 0.9 }), person.to({ x: 1060, y: 330, scale: 0.9 }));
  const look = new Arrow(book, person, { tint: 'amber', label: label.recognise, thick: 6 });
  const answer = new Icon('💡', { x: 590, y: 330, size: 130, tint: 'green', label: label.answer });
  const recall = new Arrow(person, answer, { tint: 'green', label: label.recall, thick: 6 });
  yield* stage.say(say[2], () => all(tween(book, { cover: 0 }, 0.8), light(book, ALL, 0.9), look.show()), () => all(look.send(3, 1.6, 'amber'), light(mind, ALL, 0.4, 1)));
  yield* stage.say(say[3], () => all(look.hide(0.3), book.hide(0.5), light(mind, ALL, 0, 0.6)), () => all(light(mind, [1, 6, 3], 1, 0.6), recall.show(), after(0.5, answer.show())), stage.term(label.term, label.termText, { tint: 'green' }), { gap: 0.8 });

  chapters(2);
  yield* stage.clear();
  const WAY = [[470, 250], [570, 200], [650, 290], [620, 400], [730, 480], [860, 430], [900, 300], [1010, 230], [1110, 300], [1178, 226]];
  const trees = [[450, 130, 88], [690, 130, 104], [520, 360, 84], [790, 330, 92], [950, 120, 88], [1030, 400, 112], [1190, 420, 96], [560, 540, 92], [800, 560, 80], [960, 545, 96], [1120, 560, 84]]
    .map(([x, y, size]) => new Icon('🌲', { x, y, size, tint: 'teal', alpha: 0.75 }));
  const faint = new Path(WAY, { smooth: true, dashed: true, thick: 3, tint: 'grey', alpha: 0.6 }), road = new Path(WAY, { smooth: true, thick: 4, tint: 'cyan', alpha: 0.15, z: 1 });
  const bulb = new Icon('💡', { x: 1180, y: 104, size: 96, tint: 'amber', label: label.knowledge, z: 2 }), spark = new Ball('', { r: 13, x: 470, y: 250, tint: 'amber', z: 3 });
  const walk = function* (seconds) {
    stage.sound('fly', 0.6);
    yield* all(road.ride(spark, seconds), tween(road, { thick: road.thick + 6, alpha: Math.min(1, road.alpha + 0.3) }, seconds));
    yield* bulb.pulse();
  };
  yield* stage.say(say[4], () => all(stagger(0.06, ...trees.map((tree) => tree.show(0.4))), after(0.5, bulb.show())), () => all(faint.show(1.4), road.show(1.4), spark.show()));
  yield* stage.say(say[5], () => walk(1.7), function* () {
    yield* walk(1.3);
    yield* walk(1);
    yield* all(stage.flash(0.4, 'amber'), road.pulse());
  }, { gap: 0.6 });

  chapters(3);
  yield* stage.clear();
  const groups = row([new Box(label.readers, { width: 300, icon: '📖', tint: 'grey' }), new Box(label.writers, { width: 300, icon: '✍️', tint: 'cyan' })], { x: 820, y: 92, gap: 30 });
  const again = page({ x: 655, y: 370, tint: 'grey', lit: Array(9).fill(0.3) }), shut = page({ x: 905, y: 370, scale: 0.72, cover: 1 }), notes = page({ x: 1120, y: 370, scale: 0.72, tint: 'violet', writing: true });
  const bars = new Bars([{ label: label.reread, value: 42, tint: 'grey' }, { label: label.recalled, value: 56, tint: 'cyan' }], { x: 820, y: 370, width: 640, height: 370, unit: '%', max: 70 });
  const source = new Label('Roediger & Karpicke, 2006', { x: 820, y: 592, size: 20, color: 'grey' });
  yield* stage.say(say[6], () => all(groups[0].show(), again.show(0.4), chain(read(again, 1.1), () => read(again, 1.1))), () => all(groups[1].show(), shut.show(0.4), notes.show(0.4), stagger(0.28, ...[0, 1, 2, 3, 5, 6, 8].map((i) => light(notes, [i], 1, 0.3)))));
  yield* all(again.hide(0.3), shut.hide(0.3), notes.hide(0.3));
  yield* stage.say(say[7], () => all(bars.next(), source.show()), () => all(bars.next(), after(0.6, bars.mark(1))), { gap: 0.9 });

  chapters(4);
  yield* stage.clear();
  const steps = row(label.steps.map((text, i) => new Box(`${i + 1}  ${text}`, { width: 186, height: 58, size: 24 })), { x: 840, y: 566, gap: 14 });
  const text = page({ x: 640, y: 285, lit: Array(9).fill(0.3) }), paper = page({ x: 1040, y: 285, tint: 'violet', writing: true });
  const pen = new Icon('✏️', { x: 960, y: 200, size: 62, natural: true, z: 3 });
  const step = (i) => all(steps[i].show(0.4), steps[i].pulse());
  const write = function* (which, seconds) {
    for (const i of which) {
      const y = 285 - 111 + i * 33.25;
      Object.assign(pen, { x: 940, y: y - 22 });
      yield* all(pen.to({ x: 940 + 222 * LONG[i] }, seconds, curves.linear), light(paper, [i], 1, seconds));
    }
  };
  yield* stage.say(say[8], () => all(step(0), text.show(0.5), chain(wait(0.3), read(text, 1.4))), () => all(step(1), tween(text, { cover: 1 }, 0.8)));
  yield* stage.say(say[9], () => all(step(2), paper.show(0.4), pen.show(0.3), write([0, 1, 3, 4, 6, 8], 0.34)), function* () {
    text.amber = MISSED;
    paper.amber = MISSED;
    yield* all(step(3), tween(text, { cover: 0 }, 0.7));
    yield* all(light(text, MISSED, 1, 0.4), write(MISSED, 0.45));
    yield* pen.hide(0.3);
  }, { gap: 0.7 });

  chapters(5);
  yield* stage.clear();
  host.pose = 'ask';
  const heading = new Box(label.heading, { x: 820, y: 130, width: 620, size: 38, icon: '📗' });
  const asks = label.asks.map((text, i) => new Label(text, { x: [560, 740, 920, 1090][i], y: [300, 400, 290, 410][i], size: 44, tint: 'amber', color: 'amber' }));
  const question = new Bubble(label.question, { x: 800, y: 350, width: 560, size: 34, side: 'top', tint: 'amber' });
  const hands = new Icon('🙈', { x: 1180, y: 350, size: 120, natural: true });
  yield* stage.say(say[10], heading.show());
  stage.sound('think');
  yield* stagger(0.35, ...asks.map((ask) => ask.show(0.5)));
  yield* wait(1);
  host.pose = 'proud';
  yield* stage.say(say[11], () => all(...asks.map((ask) => ask.to({ x: 800, y: 350, alpha: 0 }, 0.6)), after(0.35, question.show()), stage.flash(0.3, 'amber')), () => all(heading.hide(0.3), hands.show()), { gap: 0.8 });

  chapters(6);
  yield* stage.clear();
  yield* host.go('front');
  const recap = new Recap(label.recap.map((line, i) => ({ icon: ['👀', '🛤️', '📝'][i], text: line, tint: ['amber', 'cyan', 'violet'][i] })));
  yield* stage.say(say[12], recap.next(), () => recap.next(), () => recap.next());
  yield* stage.say(say[13], recap.close(label.close), { gap: 1.1 });
}
