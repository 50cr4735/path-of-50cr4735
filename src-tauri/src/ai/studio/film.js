theme({ accent: '#58b7e8' });

function* film(stage) {
  const { host } = stage, SURFACE = 335;
  // The place: the navy background is the night sky, in front of it dark hills and the depth of the sea.
  const coast = (g) => {
    for (const [color, height, wide, shift] of [['#0e2433', 58, 250, 0], ['#12303c', 34, 170, 90]]) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(-300, SURFACE);
      for (let x = -300; x <= 1580; x += 20) g.lineTo(x, SURFACE - height * (1 + Math.sin((x + shift) / wide) * 0.6));
      g.lineTo(1580, SURFACE);
      g.fill();
    }
    const deep = g.createLinearGradient(0, SURFACE, 0, 640);
    deep.addColorStop(0, '#0f4666');
    deep.addColorStop(1, '#07202f');
    g.fillStyle = deep;
    g.fillRect(-300, SURFACE, 1880, 310);
  };
  // The water: its surface is at y = SURFACE, its width follows me.width.
  const sea = new Drawing((g, me, { time }) => {
    const w = me.width / 2, h = me.height / 2, line = new Path2D();
    for (let x = -w; x <= w; x += 8) line.lineTo(x, -h + Math.sin(x / 46 + time * 1.6) * 4 + Math.sin(x / 19 - time) * 2);
    const water = new Path2D(line);
    water.lineTo(w, h);
    water.lineTo(-w, h);
    const light = g.createLinearGradient(0, -h, 0, h);
    light.addColorStop(0, fade('#2a8fc0', 0.4));
    light.addColorStop(1, fade('#0f4a70', 0.3));
    g.fillStyle = light;
    g.fill(water);
    g.strokeStyle = fade('cyan', 0.9);
    g.lineWidth = 3;
    g.stroke(line);
  }, { x: 640, y: SURFACE + 150, width: 1280, height: 300, z: 2 });
  // One tonne of steel: first a block, later a hull. The points are measured from its x and y.
  const BLOCK = [[-42, -42], [42, -42], [42, 42], [-42, 42]], HULL = [[-200, -70], [-178, -70], [-140, 34], [140, 34], [178, -70], [200, -70], [156, 52], [-156, 52]];
  const steel = new Path(BLOCK, { x: 800, y: 180, closed: true, fill: '#9fb0bd', thick: 5, tint: '#e3ebf2' });

  stage.chapter('The puzzle');
  const nail = new Path([[-8, -44], [8, -44], [3, -38], [3, 30], [0, 46], [-3, 30], [-3, -38]], { x: 330, y: 190, closed: true, fill: '#9fb0bd', tint: '#e3ebf2' });
  const ship = new Icon('🚢', { x: 1420, y: 258, size: 210 });
  const title = new Title('Why Does a Steel Ship Float?', { y: 66 });
  stage.run(stage.backdrop(coast, 0.8), sea.show(1.2));
  yield* stage.say('Drop a steel {nail} into water, and it {sinks} at once.', nail.show(), () => nail.to({ y: 560, angle: 24 }, 1.6, curves.in));
  yield* stage.say('But a {ship}, made of thousands of tonnes of the same steel, {floats}. Why?', () => all(ship.show(), ship.to({ x: 820 }, 2.2, curves.out)), title.show(), { gap: 1 });

  stage.chapter('Water pushes back');
  yield* stage.clear(sea);
  const ball = new Ball('', { x: 800, y: SURFACE - 30, r: 56, tint: 'rose' });
  const hand = new Arrow({ x: 800, y: 90 }, ball, { tint: 'amber', thick: 9, label: 'you push' });
  const push = new Arrow({ x: 800, y: 596 }, ball, { tint: 'cyan', thick: 9, label: 'water pushes', z: 3 });
  yield* stage.say('{Press} a ball under water, and you feel it {pushing} back.', () => all(ball.show(), after(0.4, hand.show()), after(0.6, ball.to({ y: 440 }, 1.2))), push.show());
  yield* stage.say('That upward push is called {buoyancy}. Let go, and it {wins}.',
    stage.term('Buoyancy', 'The upward push of water on anything in it.', { symbol: 'B', tint: 'cyan' }),
    function* () {
      yield* all(hand.hide(0.2), push.hide(0.3));
      yield* ball.to({ y: SURFACE - 130 }, 0.5, curves.out);
      yield* ball.to({ y: SURFACE - 20 }, 0.6, curves.in);
    });

  stage.chapter('How strong is it?');
  const jug = new Meter({ kind: 'tank', x: 1130, y: 180, width: 120, height: 180, value: 0, max: 1200, unit: 'kg', label: 'moved water', tint: 'cyan' });
  yield* stage.say('How strong is the push? Exactly as strong as the {weight} of the water that had to {move} away.', () => all(ball.hide(), steel.show(), jug.show()), () => steel.pulse());
  // Both forces stay attached to the steel, and their length is the force.
  const middle = { x: 800, y: 180 }, down = { x: 800, y: 180 }, up = { x: 800, y: 180 };
  const weight = new Arrow(middle, down, { tint: 'amber', thick: 9, label: '1000 kg', z: 3 }), lift = new Arrow(middle, up, { tint: 'cyan', thick: 9, z: 3 });
  stage.run(forever(function* () {
    Object.assign(middle, steel.spot());
    Object.assign(down, { x: middle.x, y: middle.y + 130 });
    Object.assign(up, { x: middle.x, y: middle.y - 1 - jug.value * 0.13 });
    yield;
  }));
  yield* stage.say('Take {one tonne} of steel, as a solid block. It moves only {a hundred and thirty} kilograms of water.', weight.show(), () => all(lift.show(), steel.to({ y: SURFACE + 64 }, 1.4), tween(jug, { value: 130 }, 1.4)));
  yield* stage.say('The {weight} is far stronger than the push, so the block goes {down}.', weight.pulse(), () => all(weight.hide(0.3), lift.hide(0.3), steel.to({ y: 556 }, 1.5, curves.in)));

  stage.chapter('A new shape');
  yield* stage.say('Now lift it {out}, and hammer the same tonne into a wide, hollow {hull}.', () => all(steel.to({ y: 190 }, 1.3), tween(jug, { value: 0 }, 1)), () => all(steel.morph(HULL, 1.6), weight.show()));
  yield* stage.say('The deeper it {settles}, the more water it moves, until that water weighs {one tonne} too.', () => all(lift.show(), steel.to({ y: SURFACE + 10 }, 3.2), tween(jug, { value: 1000 }, 3.2)), jug.pulse());
  yield* stage.say('Now both forces are {equal}. The steel floats!', function* () {
    stage.sound('win');
    yield* all(weight.pulse(), lift.pulse(), stage.flash(0.5, 'cyan'));
  }, { gap: 0.8 });

  stage.chapter('Steel and air');
  yield* all(stage.clear(), stage.backdrop(null));
  const bars = new Bars([{ label: 'steel', value: 7.8, icon: '🔩', tint: 'grey' }, { label: 'water', value: 1, icon: '💧', tint: 'cyan' }, { label: 'ship with its air', value: 0.5, icon: '🚢', tint: 'green' }], { x: 800, y: 330, width: 680, height: 460, unit: 'kg/L', max: 8.5 });
  yield* stage.say('In numbers: a litre of {steel} weighs almost eight kilograms, a litre of {water} only one.', bars.next(), () => bars.next());
  yield* stage.say('But a ship is mostly {air}. Steel and air together are {lighter} than water.', () => bars.next(), () => bars.mark(2), { gap: 0.8 });

  stage.chapter('Your turn');
  yield* all(stage.clear(), stage.backdrop(coast));
  const load = row([0, 1, 2].map(() => new Icon('📦', { size: 76, natural: true, z: 3 })), { x: 800, y: -60, gap: 4 });
  host.pose = 'ask';
  stage.run(host.go('corner'));
  yield* stage.say('Your turn. We {load} the ship with {heavy} boxes. What will it do?', () => all(sea.show(), steel.show()), () => stagger(0.25, ...load.map((box) => () => all(box.show(0.2), box.to({ y: SURFACE }, 0.9, curves.in)))), { gap: 1.6 });
  host.pose = 'talk';
  yield* stage.say('It sinks a little {deeper}, moves more water aside, and the forces are {equal} again.', () => all(steel.to({ y: steel.y + 34 }, 1.4), ...load.map((box) => box.to({ y: box.y + 34 }, 1.4))), () => all(steel.pulse(), stage.flash(0.3, 'cyan')), { gap: 0.8 });

  stage.chapter('Recap');
  host.pose = 'proud';
  yield* all(stage.clear(), stage.backdrop(null), host.go('front'));
  const recap = new Recap([{ icon: '⬆️', text: 'Water **pushes up**', tint: 'cyan' }, { icon: '💧', text: 'as hard as the **moved water** weighs', tint: 'blue' }, { icon: '🚢', text: 'A hollow hull moves **enough**', tint: 'green' }]);
  yield* stage.say('Water {pushes} up, as strongly as the water {moved} aside is heavy. A hollow {hull} moves enough of it.', recap.next(), () => recap.next(), () => recap.next());
  yield* stage.say('So it is the {shape} that makes steel float.', recap.close('Shape makes steel float.'), { gap: 1.1 });
}
