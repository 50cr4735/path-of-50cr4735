// Kapat ve Hatırla: metin kapalıyken hatırlamak bilgiye giden yolu açar.
function game(stage) {
  const { label, rounds } = T, { facts } = label, MISSING = 2, ORDER = [0, 1, 3, 4, 5];
  const [open, ...acts] = label.acts;

  // Metin: `cover` kapağı, `scan` okuyan ışığı, `lit` parlayan satırı tutar.
  const place = (i) => -96 + i * 50;
  const text = new Drawing((g, me) => {
    const w = me.width, h = me.height, left = -w / 2;
    panel(g, left, -h / 2, w, h, { tint: me.tint });
    word(g, label.topic, 0, -h / 2 + 48, { size: 30, weight: 700, color: me.tint, align: 'center' });
    facts.forEach((fact, i) => {
      const near = me.scan >= 0 ? clamp(1.2 - Math.abs(me.scan * 7 - i - 0.5)) : 0, light = Math.max(near, me.lit === i ? 1 : 0);
      if (light > 0) glow(g, 0, place(i) - 8, 150, me.lit === i ? 'amber' : me.tint, 0.5 * light);
      word(g, fact, left + 34, place(i), { size: 25, color: me.lit === i ? TINT.amber : fade('white', 0.72 + 0.28 * light) });
    });
    if (me.cover < 0.01) return;
    const edge = left + w * me.cover, lean = Math.sin(me.cover * Math.PI) * 26;
    g.beginPath();
    for (const [x, y] of [[left, -h / 2], [edge, -h / 2 - lean], [edge, h / 2 + lean], [left, h / 2]]) g.lineTo(x, y);
    g.closePath();
    g.fillStyle = blend('#07111f', me.tint, 0.16);
    g.fill();
    g.strokeStyle = me.tint;
    g.lineWidth = 4;
    g.stroke();
    if (me.cover > 0.9) word(g, '?', 0, 44, { size: 130, color: fade(me.tint, me.cover * 10 - 9), align: 'center' });
  }, { x: 222, y: 330, width: 390, height: 400, cover: 0, scan: -1, lit: -1 });
  // Kâğıt: hatırlananlar; eksik satırın yeri son sıradadır.
  const paper = new Drawing((g, me) => {
    const w = me.width, h = me.height, left = -w / 2;
    panel(g, left, -h / 2, w, h, { tint: me.tint });
    word(g, label.paper, 0, -h / 2 + 48, { size: 30, weight: 700, color: me.tint, align: 'center' });
    [...ORDER, MISSING].forEach((fact, i) => {
      const p = clamp(me.done - i);
      if (p <= 0) return;
      const late = fact === MISSING, line = [...facts[fact]];
      if (late || me.lit === fact) glow(g, 0, place(i) - 8, 150, 'amber', 0.5);
      word(g, line.slice(0, Math.ceil(line.length * p)).join(''), left + 34, place(i), { size: 25, color: late || me.lit === fact ? TINT.amber : TINT.white });
    });
  }, { x: 860, y: 330, width: 390, height: 400, tint: 'violet', done: 0, lit: -1 });

  // Orman: hatırladıkça açılan yol.
  const WAY = [[462, 505], [560, 420], [680, 500], [820, 520], [890, 400], [800, 290], [900, 190], [1040, 250], [1150, 215]];
  const trees = [[470, 380, 88], [620, 560, 84], [650, 330, 104], [740, 420, 80], [960, 530, 96], [1000, 380, 110], [780, 170, 92], [1010, 130, 84], [1190, 400, 100]].map(([x, y, size]) => new Icon('🌲', { x, y, size, tint: 'teal', alpha: 0.75 }));
  const faint = new Path(WAY, { smooth: true, dashed: true, thick: 3, tint: 'grey', alpha: 0.6 }), road = new Path(WAY, { smooth: true, thick: 4, tint: 'cyan', alpha: 0.1, z: 1 });
  const bulb = new Icon('💡', { x: 1150, y: 100, size: 100, tint: 'amber', alpha: 0.35, label: label.knowledge, z: 2 }), walker = new Ball('', { r: 13, x: WAY[0][0], y: WAY[0][1], tint: 'amber', z: 3 });
  const deed = new Icon('📖', { x: 220, y: 78, size: 88, natural: true });
  const forest = [...trees, faint, road, bulb, walker, deed];

  const bars = new Bars([{ label: label.readers, value: 42, tint: 'grey' }, { label: label.writers, value: 20, tint: 'cyan' }], { x: 640, y: 320, width: 620, height: 430, unit: '%', max: 100, digits: 0 });

  // Üç kapalı kitap: her birinin altında başlığa verilen soru durur.
  const shelf = ['🌱', '🌧️', '🏛️'].map((icon, i) => {
    const x = 280 + i * 360;
    return {
      cover: new Drawing((g, me) => {
        g.save();
        g.scale(1 - me.ajar * 0.25, 1);
        panel(g, -105, -140, 210, 280, { tint: me.tint, lit: me.ajar });
        g.fillStyle = fade(me.tint, 0.5);
        g.fillRect(-105, -140, 16, 280);
        g.restore();
      }, { x, y: 290, width: 210, height: 280, tint: 'cyan', ajar: 0 }),
      icon: new Icon(icon, { x: x + 8, y: 290, size: 110, natural: true, z: 2 }),
      asks: new Label('', { x, y: 500, width: 320, size: 28, color: 'amber' }),
    };
  });

  let want = { cover: 0 };
  stage.run(forever(function* () {
    text.cover += (want.cover - text.cover) * 0.14;
    yield;
  }));

  return {
    title: T.title,
    intro: T.intro,
    rounds: [
      {
        ...rounds[0],
        controls: { open: toggle(open, { start: true }), act: choice(label.act, acts) },
        answer: { open: false, act: acts[1] },
        before: () => all(text.show(), deed.show(), stagger(0.03, ...trees.map((tree) => tree.show(0.3))), faint.show(0.8), road.show(0.8), bulb.show(), walker.show()),
        live: (v) => {
          want = { cover: v.open ? 0 : 1 };
          const at = acts.indexOf(v.act), icon = ['📖', '✍️', '🖍️'][at];
          if (icon && deed.sign !== icon) Object.assign(deed, { sign: icon });
        },
        *after(ok) {
          if (!ok) {
            yield* road.ride(walker, 1, { to: 0.34 });
            yield* walker.to({ alpha: 0 }, 0.4);
            yield* walker.shake();
            Object.assign(walker, { x: WAY[0][0], y: WAY[0][1] });
            yield* walker.to({ alpha: 1 }, 0.3);
            return;
          }
          for (const seconds of [1.3, 0.9, 0.7]) yield* all(road.ride(walker, seconds), tween(road, { thick: road.thick + 6, alpha: Math.min(1, road.alpha + 0.3) }, seconds));
          yield* all(bulb.to({ alpha: 1 }, 0.3), stage.flash(0.5, 'amber'));
        },
      },
      {
        ...rounds[1],
        controls: { steps: order(label.first, [2, 0, 3, 1].map((i) => label.steps[i])) },
        answer: { steps: label.steps },
        *before() {
          yield* all(...forest.map((one) => one.hide(0.4)));
          want = { cover: 0 };
          yield* all(text.to({ x: 420 }, 0.7), paper.show());
        },
        *after(ok) {
          if (!ok) return void (yield* all(text.shake(), paper.shake()));
          text.scan = 0;
          yield* tween(text, { scan: 1 }, 1, curves.linear);
          text.scan = -1;
          want = { cover: 1 };
          yield* wait(0.5);
          yield* tween(paper, { done: 5 }, 2, curves.linear);
        },
      },
      {
        ...rounds[2],
        controls: { line: spot(label.tap, Object.fromEntries(facts.map((fact, i) => [fact, { x: 420, y: 330 + place(i) - 8 }])), { r: 34 }) },
        answer: { line: facts[MISSING] },
        *before() {
          paper.done = 5;
          want = { cover: 0 };
          yield* wait(0.6);
        },
        *after(ok, v) {
          text.lit = paper.lit = facts.indexOf(v.line);
          if (ok) yield* all(tween(paper, { done: 6 }, 0.9, curves.linear), stage.flash(0.4, 'amber'));
          else yield* wait(1.4);
          text.lit = paper.lit = -1;
        },
      },
      {
        ...rounds[3],
        controls: { part: slider(label.writers, 0, 100, { step: 2, unit: '%', start: 20 }) },
        answer: { part: 56 },
        right: (v) => Math.abs(v.part - 56) <= 4,
        before: () => all(text.hide(0.4), paper.hide(0.4), bars.show()),
        live: (v) => bars.set(1, v.part),
        after: (ok) => (ok ? all(bars.mark(1), stage.flash(0.4)) : bars.shake()),
      },
      {
        ...rounds[4],
        controls: { asks: match(label.turn, label.headings, [1, 2, 0].map((i) => label.questions[i])) },
        answer: { asks: Object.fromEntries(label.headings.map((heading, i) => [heading, label.questions[i]])) },
        before: () => all(bars.hide(0.4), stagger(0.12, ...shelf.map(({ cover, icon }) => all(cover.show(), after(0.2, icon.show()))))),
        *live(v) {
          for (const [i, { asks }] of shelf.entries()) {
            const question = v.asks[label.headings[i]] ?? '';
            if (asks.asked === question) continue;
            asks.asked = question;
            if (question) yield* all(asks.show(0.2), asks.write(question));
            else yield* asks.hide(0.2);
          }
        },
        after: (ok, v) => all(...shelf.map(({ cover, icon }, i) => (v.asks[label.headings[i]] === label.questions[i] ? all(tween(cover, { ajar: 1 }, 0.5), icon.pulse()) : all(cover.shake(), icon.shake()))), ok ? stage.flash(0.5, 'amber') : wait(0)),
      },
    ],
  };
}
