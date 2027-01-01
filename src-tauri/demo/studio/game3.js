// Kuzenine Anlat: basit söyle, eksik halkayı bul, benzetmenin sınırını göster.
function game(stage) {
  const { label, rounds } = T;
  const child = new Icon('🧒', { x: 150, y: 430, size: 210, natural: true });
  const speech = new Bubble(label.puzzled, { x: 210, y: 220, width: 300, size: 30, side: 'bottom', tint: 'amber' });
  const says = function* (text, tint = 'amber') {
    speech.tint = tint;
    yield* speech.write(text);
  };
  const react = (ok, text) => all(says(ok ? text : label.puzzled, ok ? 'green' : 'amber'), ok ? all(child.pulse(), stage.flash(0.4, 'green')) : child.shake());

  // Sepet: yüz liranın bu yıl kaç ürüne yettiği fiyata bağlı.
  const goods = grid(['🍞', '🥛', '🍎', '🧀', '🥚', '🍅'].map((icon) => new Icon(icon, { size: 104, natural: true })), { x: 780, y: 210, columns: 3, gap: 30 });
  const plate = new Box('', { x: 780, y: 210, width: 480, height: 310, tint: 'rose', z: -1 }), price = new Counter({ x: 780, y: 440, value: label.start, unit: label.unit, size: 76, tint: 'rose' });
  const purse = new Box(amount(label.money, label.unit), { x: 780, y: 550, width: 320, height: 76, size: 34, icon: '👛', tint: 'cyan' });
  const market = [...goods, plate, price, purse];
  let cost = label.start;
  stage.run(forever(function* () {
    price.value += (cost - price.value) * 0.25;
    goods.forEach((one, i) => { one.alpha = 0.1 + 0.9 * clamp((6 * label.money) / price.value - i); });
    yield;
  }));

  // Üç ağır söz ve çocuğun anlayacağı karşılıkları.
  const heavy = label.terms.map((term, i) => new Box(term, { x: 560, y: 150 + i * 150, width: 320, height: 96, size: 30, icon: ['💰', '🧠', '📅'][i], tint: ['rose', 'cyan', 'amber'][i] }));
  const bulbs = heavy.map((box, i) => new Icon('💡', { x: 1130, y: box.y, size: 96, tint: 'amber', alpha: 0.15, phase: i }));
  const ways = heavy.map((box, i) => new Arrow(box, bulbs[i], { tint: 'grey', dashed: true, thick: 5 }));

  // Dört adımın çemberi.
  const wheel = ring(['🎯', '🗣️', '🔎', '✨'].map((icon, i) => new Icon(icon, { size: 120, tint: ['cyan', 'violet', 'amber', 'green'][i] })), { x: 800, y: 320, r: 190 });
  const turn = new Path(Array.from({ length: 49 }, (_, i) => [190 * Math.sin((i / 48) * 2 * Math.PI), -190 * Math.cos((i / 48) * 2 * Math.PI)]), { x: 800, y: 320, thick: 4, alpha: 0.5, z: -1 }), spark = new Ball('', { r: 15, x: 800, y: 130, tint: 'white', z: 3 });

  // Anlatımın zinciri: ikinci ve üçüncü halkanın arası boş.
  const HOLE = 1, links = label.chain.map((text, i) => new Box(text, { x: 800 + (i - 2) * 30, y: 78 + i * 116, width: 380, height: 66, size: 27, tint: 'violet' }));
  const joins = links.slice(1).map((link, i) => new Arrow(links[i], link, { tint: 'grey', thick: 5, gap: 4 })), found = new Box(label.found, { x: 1420, y: 0, width: 380, height: 66, size: 27, tint: 'amber', z: 3 }), bridge = new Arrow(found, links[HOLE + 1], { tint: 'amber', thick: 5, gap: 4 });

  // Benzetmenin iki yanı.
  const pipe = tube(840, 150), wire = cable(840, 440), spill = pour(840, 150), lamp = new Icon('💡', { x: 1190, y: 420, size: 110, tint: 'amber', z: 2 });
  const water = new Stream([[470, 150], [1210, 150]], { count: 18, speed: 150, r: 11, tint: 'blue' }), current = new Stream([[470, 440], [1140, 440]], { count: 15, speed: 150, r: 9, sign: '−', tint: 'amber', z: 1 });
  const names = [new Label(label.water, { x: 470, y: 84, size: 28, align: 'left', color: 'blue' }), new Label(label.current, { x: 470, y: 390, size: 28, align: 'left', color: 'amber' })];

  const guesses = [['💧', 'blue', 262], ['⚡', 'amber', 548]].map(([icon, tint, y]) => new Icon(icon, { x: 1010, y, size: 76, tint, alpha: 0.12 }));

  return {
    title: T.title,
    intro: T.intro,
    rounds: [
      {
        ...rounds[0],
        controls: { price: slider(label.price, label.low, label.high, { step: label.step, unit: label.unit, start: label.start }) },
        answer: { price: label.answer },
        before: () => all(child.show(), speech.show(), ...market.map((one) => one.show(0.5))),
        live: (v) => { cost = v.price; },
        after: (ok) => (ok ? react(true, label.cheers[0]) : all(react(false), price.shake())),
      },
      {
        ...rounds[1],
        controls: { plain: match(label.simpler, label.terms, [2, 0, 1].map((i) => label.plain[i])) },
        answer: { plain: Object.fromEntries(label.terms.map((term, i) => [term, label.plain[i]])) },
        before: () => chain(all(...market.map((one) => one.hide(0.3)), says(label.puzzled)), all(...[...heavy, ...bulbs, ...ways].map((one) => one.show(0.5)))),
        live: (v) => { ways.forEach((way, i) => { way.tint = v.plain[label.terms[i]] ? 'cyan' : 'grey'; }); },
        after: (ok, v) => all(react(ok, label.cheers[1]), ...label.terms.map((term, i) => (v.plain[term] === label.plain[i] ? all(ways[i].send(3, 1, 'amber'), after(0.5, bulbs[i].to({ alpha: 1 }, 0.5))) : all(heavy[i].shake(), bulbs[i].to({ alpha: 0.15 }, 0.3))))),
      },
      {
        ...rounds[2],
        controls: { steps: order(label.first, [3, 1, 0, 2].map((i) => label.steps[i])) },
        answer: { steps: label.steps },
        before: () => chain(all(...[...heavy, ...bulbs, ...ways].map((one) => one.hide(0.3)), says(label.puzzled)), all(turn.show(0.8), spark.show(0.3), ...wheel.map((one) => one.show(0.4)))),
        *after(ok) {
          if (!ok) {
            yield* turn.ride(spark, 0.7, { to: 0.16 });
            yield* all(react(false), turn.ride(spark, 0.7, { from: 0.16, to: 0 }));
            return;
          }
          for (let i = 0; i < 4; i++) yield* all(turn.ride(spark, 0.5, { from: i / 4, to: (i + 1) / 4 }), wheel[i].pulse());
          yield* react(true, label.cheers[2]);
        },
      },
      {
        ...rounds[3],
        controls: { gap: spot(label.tap, Object.fromEntries(joins.map((_, i) => [label.between[i], { x: (links[i].x + links[i + 1].x) / 2, y: links[i].y + 58 }])), { r: 40 }) },
        answer: { gap: label.between[HOLE] },
        before: () => chain(all(...wheel.map((one) => one.hide(0.3)), turn.hide(0.3), spark.hide(0.3), says(label.jump)), stagger(0.12, ...links.map((link, i) => all(link.show(0.3), i ? joins[i - 1].show(0.3) : wait(0))))),
        *after(ok, v) {
          if (!ok) {
            const i = label.between.indexOf(v.gap);
            yield* all(links[i].pulse(), links[i + 1].pulse(), joins[i].send(2, 0.8), child.shake());
            return;
          }
          yield* all(joins[HOLE].hide(0.2), ...links.map((link, i) => link.to({ y: i <= HOLE ? 62 + i * 92 : 62 + (i + 1) * 92 }, 0.6)));
          Object.assign(found, { y: 62 + (HOLE + 1) * 92 });
          yield* all(found.show(0.2), found.to({ x: 800 - 15 }, 0.7));
          Object.assign(joins[HOLE], { to: found, tint: bridge.tint });
          yield* all(joins[HOLE].show(0.3), bridge.show(0.3));
          yield* react(true, label.cheers[3]);
        },
      },
      {
        ...rounds[4],
        controls: { water: toggle(label.spills[0]), power: toggle(label.spills[1], { start: true }) },
        answer: { water: true, power: false },
        before: () => chain(all(found.hide(0.3), bridge.hide(0.3), ...links.map((one) => one.hide(0.3)), ...joins.map((one) => one.hide(0.3)), says(label.limit)), all(pipe.show(), wire.show(), water.show(), current.show(), lamp.show(), ...names.map((name) => name.show()), ...guesses.map((guess) => guess.show()))),
        live: (v) => all(guesses[0].to({ alpha: v.water ? 1 : 0.12 }, 0.3), guesses[1].to({ alpha: v.power ? 1 : 0.12 }, 0.3)),
        *after(ok) {
          // Yanlış denemeden sonra borunun ve kablonun yeniden bağlanması gerekir.
          yield* all(tween(pipe, { cut: 1 }, 0.3), tween(wire, { cut: 1 }, 0.3), water.hide(0.2), current.hide(0.2));
          const left = new Stream([[470, 150], [800, 150]], { count: 8, speed: 150, r: 11, tint: 'blue' });
          const still = [[470, 796, 7], [884, 1140, 5]].map(([from, to, count]) => new Stream([[from, 440], [to, 440]], { count, speed: 0, r: 9, sign: '−', tint: 'amber', z: 1 }));
          yield* all(left.show(0.1), spill.show(0.1), tween(spill, { pour: 1 }, 0.8), ...still.map((part) => part.show(0.05)), lamp.to({ alpha: 0.16 }, 0.4));
          yield* react(ok, label.cheers[4]);
          if (ok) return;
          yield* wait(0.8);
          [left, ...still].forEach((part) => stage.remove(part));
          yield* all(spill.hide(0.2), tween(pipe, { cut: 0 }, 0.3), tween(wire, { cut: 0 }, 0.3), water.show(0.3), current.show(0.3), lamp.to({ alpha: 1 }, 0.3));
          spill.pour = 0;
        },
      },
    ],
  };
}
