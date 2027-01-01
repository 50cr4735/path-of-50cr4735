// Anlatarak Öğren: ezberlenen cümle bir çocuğun sorusuna dayanmaz; anlatmak eksik parçayı gösterir.
theme({ accent: 'green' });

function* film(stage) {
  const { host } = stage, { say, label } = T, chapters = (i) => stage.chapter(T.chapters[i]);

  chapters(0);
  yield* host.go('away');
  const child = new Icon('🧒', { x: 250, y: 380, size: 230, natural: true }), me = new Icon('🧑', { x: 1030, y: 380, size: 230, natural: true });
  const asks = new Bubble(label.ask, { x: 470, y: 170, width: 360, size: 34, side: 'left', tint: 'amber' });
  const fancy = new Bubble(label.fancy, { x: 790, y: 170, width: 400, size: 30, side: 'right', tint: 'grey' });
  const lost = [[130, 190, 70], [404, 232, 54], [190, 120, 48]].map(([x, y, size]) => new Label('?', { x, y, size, color: 'amber' }));
  const title = new Title(label.title, { y: 560 });
  yield* stage.say(say[0], () => child.show(), () => asks.show());
  yield* stage.say(say[1], () => all(asks.hide(0.3), me.show(0.4), after(0.3, fancy.show())), () => all(stagger(0.2, ...lost.map((mark) => mark.show(0.4))), child.shake()));
  yield* stage.say(say[2], () => all(fancy.to({ alpha: 0.3 }, 0.6), title.show()), { gap: 0.9 });

  chapters(1);
  yield* all(title.hide(), fancy.hide(0.3), me.hide(0.3), ...lost.map((mark) => mark.hide(0.3)), child.to({ x: 150, y: 440, scale: 0.8 }));
  // Aynı altı ürün: geçen yıl ve bu yıl.
  const FOOD = ['🍞', '🥛', '🍎', '🧀', '🥚', '🍅'];
  const basket = (x, when, value, tint) => {
    const goods = grid(FOOD.map((icon) => new Icon(icon, { size: 82, natural: true })), { x, y: 250, columns: 3, gap: 22 });
    return { goods, plate: new Box('', { x, y: 250, width: 380, height: 250, tint, z: -1 }), when: new Label(when, { x, y: 92, size: 30, color: 'grey' }), price: new Counter({ x, y: 448, value: 0, unit: label.unit, size: 64, tint }), value };
  };
  const before = basket(520, label.before, label.from, 'cyan'), today = basket(1000, label.today, label.to, 'rose');
  const open = ({ goods, plate, when }) => all(plate.show(0.5), when.show(0.5), stagger(0.07, ...goods.map((one) => one.show(0.3))));
  const pay = ({ price, value }) => all(price.show(0.3), tween(price, { value }, 0.9));
  stage.run(open(before));
  yield* stage.say(say[3], () => pay(before), () => open(today), () => all(pay(today), after(0.7, today.price.pulse())));
  const purse = new Box(`${amount(label.from, label.unit)}`, { x: 520, y: 548, width: 300, height: 70, size: 34, icon: '👛', tint: 'cyan' });
  const clear_ = new Bubble(label.clear, { x: 250, y: 250, width: 200, size: 28, side: 'bottom', tint: 'green' });
  yield* stage.say(say[4], function* () {
    yield* purse.show(0.4);
    yield* purse.to({ x: 1000 }, 0.8);
    stage.sound('fall');
    yield* all(...[4, 5].map((i) => today.goods[i].to({ alpha: 0.13, scale: 0.8 }, 0.6)));
  }, () => clear_.show(), { gap: 0.9 });

  chapters(2);
  yield* stage.clear();
  yield* host.go('corner');
  const ICONS = ['🎯', '🗣️', '🔎', '✨'], TINTS = ['cyan', 'violet', 'amber', 'green'];
  const wheel = ring(label.steps.map((text, i) => new Box(text, { width: 250, height: 84, size: 28, icon: ICONS[i], tint: TINTS[i] })), { x: 850, y: 320, r: 200 });
  const turn = new Path(Array.from({ length: 49 }, (_, i) => [200 * Math.sin((i / 48) * 2 * Math.PI), -200 * Math.cos((i / 48) * 2 * Math.PI)]), { x: 850, y: 320, thick: 4, alpha: 0.45, z: -1 });
  const spark = new Ball('', { r: 14, x: 850, y: 120, tint: 'white', z: 3 });
  const visit = (i) => chain(i ? turn.ride(spark, 0.7, { from: (i - 1) / 4, to: i / 4 }) : spark.show(0.3), all(wheel[i].show(0.4), wheel[i].pulse()));
  yield* stage.say(say[5], () => all(turn.show(1.2), stage.term(label.term, label.termText)), () => visit(0), () => visit(1));
  yield* stage.say(say[6], () => visit(2), () => chain(visit(3), turn.ride(spark, 0.7, { from: 0.75, to: 1 })), { gap: 0.6 });

  chapters(3);
  yield* stage.clear();
  // Yapboz: kenarlarındaki çıkıntılar komşusuna oturan dokuz parça; ortadaki eksik.
  const SIDE = 128, knob = (path, from, to, out) => {
    const dx = (to[0] - from[0]) / SIDE, dy = (to[1] - from[1]) / SIDE, at = (along, off) => [from[0] + dx * along + dy * off * out, from[1] + dy * along - dx * off * out];
    if (!out) return path.lineTo(...to);
    path.lineTo(...at(46, 0));
    path.bezierCurveTo(...at(56, 10), ...at(34, 16), ...at(38, 28));
    path.bezierCurveTo(...at(42, 42), ...at(86, 42), ...at(90, 28));
    path.bezierCurveTo(...at(94, 16), ...at(72, 10), ...at(82, 0));
    path.lineTo(...to);
  };
  const cut = (col, row_) => {
    const h = SIDE / 2, path = new Path2D(), sign = (a, b) => ((a + b) % 2 ? 1 : -1);
    path.moveTo(-h, -h);
    knob(path, [-h, -h], [h, -h], row_ ? -sign(col, row_ - 1) : 0);
    knob(path, [h, -h], [h, h], col < 2 ? sign(col, row_) : 0);
    knob(path, [h, h], [-h, h], row_ < 2 ? sign(col, row_) : 0);
    knob(path, [-h, h], [-h, -h], col ? -sign(col - 1, row_) : 0);
    path.closePath();
    return path;
  };
  const piece = (col, row_, tint) => new Drawing((g, me) => {
    const shape = me.shape ??= cut(col, row_);
    if (me.hole > 0) {
      g.fillStyle = fade('amber', 0.1 + 0.12 * me.hole);
      g.fill(shape);
      g.setLineDash([8, 8]);
      g.strokeStyle = fade('amber', 0.4 + 0.6 * me.hole);
      g.lineWidth = 3;
      g.stroke(shape);
      g.setLineDash([]);
      return;
    }
    g.fillStyle = blend('#07111f', me.tint, 0.42);
    g.fill(shape);
    g.strokeStyle = fade(me.tint, 0.95);
    g.lineWidth = 2.5;
    g.stroke(shape);
  }, { x: 680 + (col - 1) * SIDE, y: 320 + (row_ - 1) * SIDE, width: SIDE, height: SIDE, tint, hole: 0 });
  const parts = Array.from({ length: 9 }, (_, i) => i).filter((i) => i !== 4).map((i) => piece(i % 3, Math.floor(i / 3), 'violet'));
  const hole = piece(1, 1, 'amber'), found = piece(1, 1, 'amber'), book = new Icon('📖', { x: 1110, y: 340, size: 200, tint: 'cyan', label: label.source });
  hole.hole = 1;
  Object.assign(found, { x: 1110, y: 300, scale: 0.4, z: 4 });
  yield* stagger(0.06, ...parts.map((part) => part.show(0.35)));
  yield* stage.say(say[7], () => all(hole.show(0.5), hole.pulse()), function* () {
    host.pose = 'proud';
    for (let i = 0; i < 2; i++) yield* hole.pulse();
  });
  host.pose = 'talk';
  yield* stage.say(say[8], () => book.show(), () => chain(found.show(0.3), found.to({ y: 130, scale: 1.05 }, 0.6)), function* () {
    yield* found.to({ x: 680, y: 320, scale: 1 }, 0.8);
    stage.sound('press');
    hole.hole = 0.01;
    yield* all(stage.flash(0.5, 'amber'), ...parts.map((part) => part.pulse()));
  }, { gap: 0.6 });

  chapters(4);
  yield* stage.clear();
  const pipe = tube(840, 190), wire = cable(840, 450);
  const lamp = new Icon('💡', { x: 1190, y: 430, size: 110, tint: 'amber', z: 2 });
  const water = new Stream([[470, 190], [1210, 190]], { count: 18, speed: 150, r: 11, tint: 'blue' }), current = new Stream([[470, 450], [1140, 450]], { count: 15, speed: 150, r: 9, sign: '−', tint: 'amber', z: 1 });
  const names = [new Label(label.water, { x: 470, y: 124, size: 28, align: 'left', color: 'blue' }), new Label(label.current, { x: 470, y: 400, size: 28, align: 'left', color: 'amber' })];
  yield* stage.say(say[9], () => all(wire.show(), current.show(), lamp.show(), names[1].show()), () => all(pipe.show(), water.show(), names[0].show()));
  const spill = pour(840, 190);
  const snips = [new Icon('✂️', { x: 840, y: 96, size: 84, natural: true, angle: 90, z: 5 }), new Icon('✂️', { x: 840, y: 360, size: 84, natural: true, angle: 90, z: 5 })];
  const snip = (tool, target) => chain(tool.show(0.25), all(tool.to({ y: tool.y + 60 }, 0.3, curves.in), after(0.2, tween(target, { cut: 1 }, 0.3))), all(tool.hide(0.3), target.shake()));
  yield* stage.say(say[10], () => all(names[0].pulse(), names[1].pulse()), function* () {
    yield* snip(snips[0], pipe);
    stage.remove(water);
    stage.sound('drop');
    yield* all(new Stream([[470, 190], [800, 190]], { count: 8, speed: 150, r: 11, tint: 'blue' }).show(0.1), spill.show(0.1), tween(spill, { pour: 1 }, 0.9));
  }, function* () {
    yield* snip(snips[1], wire);
    stage.remove(current);
    const still = [[470, 796, 7], [884, 1140, 5]].map(([from, to, count]) => new Stream([[from, 450], [to, 450]], { count, speed: 0, r: 9, sign: '−', tint: 'amber', z: 1 }));
    yield* all(...still.map((part) => part.show(0.05)), lamp.to({ alpha: 0.16 }, 0.5));
  }, { gap: 1 });

  chapters(5);
  yield* stage.clear();
  host.pose = 'ask';
  // Kumdaki yazı: `deep` ne kadar derin, `tide` dalganın yeri (0 uzakta, 1 yazının üstünde).
  const sand = new Drawing((g, me, { time }) => {
    const w = me.width / 2, h = me.height / 2;
    g.beginPath();
    g.roundRect(-w, -h, w * 2, h * 2, 22);
    g.save();
    g.clip();
    g.fillStyle = blend('#07111f', 'amber', 0.3);
    g.fillRect(-w, -h, w * 2, h * 2);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = fade('amber', 0.1 + ((i * 7) % 10) / 60);
      g.fillRect(-w + ((i * 173) % (w * 2)), -h + ((i * 97) % (h * 2)), 4, 4);
    }
    if (me.deep > 0.02) {
      for (const [off, color] of [[4, fade('#fff2cf', 0.3 * clamp(me.deep))], [0, fade('#150c02', 0.25 + 0.65 * clamp(me.deep))]]) word(g, '7 × 8 = 56', off, 34 + off - 20, { size: 104, weight: 800, color, align: 'center' });
    }
    const edge = h + 40 - me.tide * 2 * h;
    g.fillStyle = fade('blue', 0.5);
    g.beginPath();
    g.moveTo(-w, h);
    for (let x = -w; x <= w; x += 12) g.lineTo(x, edge + Math.sin(x / 50 + time * 2) * 9);
    g.lineTo(w, h);
    g.fill();
    g.strokeStyle = fade('white', 0.8);
    g.lineWidth = 5;
    g.beginPath();
    for (let x = -w; x <= w; x += 12) g.lineTo(x, edge + Math.sin(x / 50 + time * 2) * 9);
    g.stroke();
    g.restore();
  }, { x: 840, y: 330, width: 740, height: 330, deep: 0, tide: 0.05 });
  const riddle = new Box(label.riddle, { x: 840, y: 100, width: 560, height: 84, size: 34, icon: '📉', tint: 'rose' });
  yield* stage.say(say[11], riddle.show(), { gap: 1.9 });
  host.pose = 'talk';
  const wave = function* (left) {
    stage.sound('fly', 0.5);
    yield* tween(sand, { tide: 0.86 }, 0.7, curves.out);
    sand.deep = left;
    yield* tween(sand, { tide: 0.05 }, 0.7);
  };
  yield* sand.show(0.5);
  yield* stage.say(say[12], () => tween(sand, { deep: 0.8 }, 0.6), () => wave(0.2));
  yield* stage.say(say[13], function* () {
    for (const [deep, left] of [[0.9, 0.55], [1.2, 1]]) {
      yield* tween(sand, { deep }, 0.4);
      yield* wave(left);
    }
  }, () => all(sand.pulse(), stage.flash(0.3, 'amber')), { gap: 0.8 });

  chapters(6);
  yield* stage.clear();
  const loop = label.cycle.map((text, i) => new Box(text, { x: [840, 1070, 610][i], y: [150, 460, 460][i], width: 280, height: 96, size: 30, icon: ['🧠', '📅', '🗣️'][i], tint: ['cyan', 'amber', 'violet'][i] }));
  const links = [0, 1, 2].map((i) => new Arrow(loop[i], loop[(i + 1) % 3], { bend: -0.25, tint: ['cyan', 'amber', 'violet'][i], thick: 6 }));
  yield* stage.say(say[14], loop[0].show(), () => all(links[0].show(0.4), loop[1].show()), () => all(links[1].show(0.4), loop[2].show()), () => all(links[2].show(0.5), after(0.4, links[2].send(3, 1.2)), after(0.9, loop[0].pulse())), { gap: 0.6 });

  chapters(7);
  yield* stage.clear();
  host.pose = 'proud';
  yield* host.go('front');
  const recap = new Recap(label.recap.map((text, i) => ({ icon: ['🗣️', '🧩', '✂️'][i], text, tint: ['violet', 'amber', 'cyan'][i] })));
  yield* stage.say(say[15], recap.next(), () => recap.next(), () => recap.next());
  yield* stage.say(say[16], recap.close(label.close), { gap: 1.1 });
}
