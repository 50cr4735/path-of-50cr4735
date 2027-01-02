theme({ accent: '#58b7e8' });

function* film(stage) {
  const { host } = stage, SURFACE = 335, BED = 556;
  const coast = (g, s) => {
    scenery.sky(g, s, { moon: [1010, 96] });
    scenery.hills(g, { y: 345, high: 84, seed: 2 });
    scenery.hills(g, { y: 345, high: 48, color: '#12324a', seed: 5 });
    scenery.sea(g, s, { y: SURFACE });
  };
  const sea = new Water({ y: SURFACE });
  const box = (x, y, n, fill) => ({ box: [x, y, 36, 22], fill, times: [n, 38, 0] });
  const ship = new Figure([
    { d: 'M-220 -42H235L200 42H-194Z', fill: '#34506a' }, { d: 'M-203 4H215L200 42H-194Z', fill: '#b23f38' }, { d: 'M-204 2H216', line: '#e8f1f7', thick: 3 },
    { box: [-176, -178, 26, 40], fill: '#b23f38' }, { box: [-192, -130, 78, 88], fill: ['#f4f8fb', '#b7c6d2'] }, { box: [-202, -144, 98, 14], fill: '#dfe9f0' },
    { box: [-182, -118, 14, 11], fill: '#ffd98a', glow: 0.4, times: [3, 22, 0] }, { box: [-182, -92, 14, 11], fill: '#ffd98a', times: [3, 22, 0] },
    box(-80, -65, 7, '#d98b3a'), box(-80, -88, 6, '#3f8fb5'), box(-80, -111, 4, '#5b9c6b'), { d: 'M212 -42V-74', line: '#dfe9f0', thick: 4 }, { circle: [212, -78, 4], fill: '#ffd98a', glow: 1 },
  ], { x: 1560, y: SURFACE, z: 1, sway: 4 });
  // One tonne of steel: first a block, later a hull. Both paths have the same letters.
  const BLOCK = 'M-43 -43L-28 -43L-14 -43L14 -43L28 -43L43 -43L43 43L-43 43Z', HULL = 'M-210 -72L-188 -72L-148 36L148 36L188 -72L210 -72L164 56L-164 56Z';
  const steel = new Figure([{ name: 'body', d: BLOCK, fill: 'steel' }], { x: 800, y: 170, z: 1 });
  // The empty inside hides the water in front of the hull.
  const hold = new Figure([{ d: 'M-188 -72H188L148 36H-148Z', fill: ['#1c2f3f', '#0c1823'], clean: true }], { on: steel, z: 2.5 });
  const fall = function* (piece, y, seconds, size) {
    yield* piece.to({ y: SURFACE - 30 }, seconds * 0.35, curves.in);
    stage.burst('splash', { x: piece.x, y: SURFACE }, { size });
    stage.burst('bubbles', { x: piece.x, y: SURFACE + 90 }, { size });
    yield* piece.to({ y }, seconds * 0.65, curves.linear);
    stage.burst('dust', { x: piece.x, y: y + 34 }, { size });
  };

  stage.chapter('The puzzle');
  const nail = new Figure([{ d: 'M-10 -46H10L8 -39H4V28L0 46L-4 28V-39H-8Z', fill: 'steel' }], { x: 330, y: 180, z: 1 });
  const title = new Title('Why Does a Steel Ship Float?', { y: 70 });
  stage.run(stage.backdrop(coast, 0.8), sea.show(1));
  yield* stage.say('Drop a steel {nail} into water, and it {sinks} at once.', nail.show(), () => all(fall(nail, BED, 1.8, 0.6), nail.to({ angle: 76 }, 1.8)));
  yield* stage.say('But a {ship}, made of thousands of tonnes of the same steel, {floats}. Why?', () => all(ship.show(0.2), ship.to({ x: 790 }, 3, curves.out)), title.show(), { gap: 1 });

  stage.chapter('Water pushes back');
  yield* stage.clear(sea);
  const wedge = (fill, angle) => ({ d: 'M0 0C7 -28 21 -46 29 -50A58 58 0 0 1 58 0C42 -10 21 -11 0 0Z', fill, angle, clean: true });
  const ball = new Figure([{ circle: [0, 0, 58], fill: '#f3f6f8', round: true }, wedge('#e5535f', 0), wedge('#f0b13f', 120), wedge('#3f9fd0', 240)], { x: 800, y: SURFACE - 22, z: 1 });
  const hand = new Force(ball, { way: 'down', value: 110, label: 'you push', tint: 'amber' }), push = new Force(ball, { value: 20, label: 'water pushes', tint: 'cyan' });
  yield* stage.say('{Press} a ball under water, and you feel it {pushing} back.', () => all(ball.show(), hand.show(), ball.to({ y: 450 }, 1.4), stage.look({ x: 800, y: 400 }, 1.3, 1.6)), () => all(push.show(), tween(push, { value: 190 }, 0.8)));
  yield* stage.say('That upward push is called {buoyancy}. Let go, and it {wins}.',
    () => all(stage.home(), stage.term('Buoyancy', 'The upward push of water on anything in it.', { symbol: 'B', tint: 'cyan' })),
    function* () {
      yield* all(hand.hide(0.2), push.hide(0.4), ball.to({ y: SURFACE - 150, angle: 200 }, 0.6, curves.out), after(0.2, function* () { stage.burst('splash', { x: ball.x, y: SURFACE }, { size: 1.3 }); }));
      yield* ball.to({ y: SURFACE - 20 }, 0.5, curves.in);
      stage.burst('splash', { x: ball.x, y: SURFACE }, { size: 0.8 });
      ball.sway = 6;
    });

  stage.chapter('How strong is it?');
  const jug = new Meter({ kind: 'tank', x: 1150, y: 170, width: 110, height: 170, value: 0, max: 1200, unit: 'kg', label: 'moved water', tint: 'cyan' });
  yield* stage.say('How strong is the push? Exactly as strong as the {weight} of the water that had to {move} away.', () => all(ball.hide(), stage.untitle(), steel.show()), jug.show());
  const weight = new Force(steel, { way: 'down', value: 1000, length: 0.13, unit: 'kg', tint: 'amber' }), lift = new Force(steel, { value: 0, length: 0.13, unit: 'kg', tint: 'cyan' });
  const moved = (value, seconds) => all(tween(jug, { value }, seconds), tween(lift, { value }, seconds));
  yield* stage.say('Take {one tonne} of steel, as a solid block. It moves only {a hundred and thirty} kilograms of water.', weight.show(), () => all(lift.show(), steel.to({ y: SURFACE + 62 }, 1.3), moved(130, 1.3), after(0.6, function* () { stage.burst('splash', { x: 800, y: SURFACE }); })));
  yield* stage.say('The {weight} is far stronger than the push, so the block goes {down}.', weight.pulse(), function* () {
    yield* all(weight.hide(0.3), lift.hide(0.3), steel.to({ y: BED - 6, angle: 6 }, 1.3, curves.in));
    stage.burst('dust', { x: 800, y: BED + 36 }, { size: 1.4 });
  });

  stage.chapter('A new shape');
  yield* stage.say('Now lift it {out}, and {hammer} the same tonne into a wide, hollow {hull}.', () => all(steel.to({ y: 170, angle: 0 }, 1.2), moved(0, 1)), function* () {
    for (const side of [-1, 1, -1]) { stage.burst('sparks', steel.spot(side * 30, -40)); yield* steel.to({ angle: side * 4 }, 0.16); }
    yield* steel.to({ angle: 0 }, 0.1);
  }, () => all(steel.morph('body', HULL, 1.5), after(1.2, hold.show(0.5))));
  yield* stage.say('The deeper it {settles}, the more water it moves, until that water weighs {one tonne} too.', () => all(weight.show(), lift.show(), steel.to({ y: SURFACE + 12 }, 3), moved(1000, 3)), jug.pulse());
  steel.sway = 3;
  yield* stage.say('Now both forces are {equal}. The steel floats!', function* () {
    stage.sound('win');
    yield* all(weight.pulse(), lift.pulse(), stage.look(steel, 1.2, 0.9));
  }, { gap: 0.8 });

  stage.chapter('Steel and air');
  yield* all(stage.clear(), stage.backdrop(null));
  const bars = new Bars([{ label: 'steel', value: 7.8, icon: '🔩', tint: 'grey' }, { label: 'water', value: 1, icon: '💧', tint: 'cyan' }, { label: 'ship with its air', value: 0.5, icon: '🚢', tint: 'green' }], { x: 640, y: 320, width: 760, height: 480, unit: 'kg/L', max: 8.5 });
  yield* stage.say('In numbers: a litre of {steel} weighs almost eight kilograms, a litre of {water} only one.', bars.next(), () => bars.next());
  yield* stage.say('But a ship is mostly {air}. Steel and air together are {lighter} than water.', () => bars.next(), () => bars.mark(2), { gap: 0.8 });

  stage.chapter('Your turn');
  Object.assign(steel, { y: SURFACE + 12, angle: 0 });
  yield* all(stage.clear(), stage.backdrop(coast));
  const load = [-92, 0, 92].map((x) => new Figure([{ box: [-36, -36, 72, 72, 3], fill: 'wood' }, { d: 'M-29 -29H29V29H-29ZM-27 27L27 -27', line: '#f0c48c', thick: 6 }], { on: steel, x, y: -420, z: 3 }));
  host.pose = 'ask';
  stage.run(host.go('corner'), sea.show(), steel.show(), hold.show());
  yield* stage.say('Your turn. We {load} the ship with {heavy} crates. What will it do?', wait(0), () => stagger(0.3, ...load.map((crate) => () => all(crate.show(0.2), crate.to({ y: 0 }, 0.8, curves.in)))), { gap: 1.6 });
  host.pose = 'talk';
  yield* stage.say('It sinks a little {deeper}, moves more water aside, and the forces are {equal} again.', function* () {
    stage.burst('splash', { x: 620, y: SURFACE }, { size: 0.6 });
    stage.burst('splash', { x: 980, y: SURFACE }, { size: 0.6 });
    yield* steel.to({ y: SURFACE + 40 }, 1.4);
  }, () => all(steel.pulse(), stage.flash(0.3, 'cyan')), { gap: 0.8 });

  stage.chapter('Recap');
  host.pose = 'proud';
  yield* all(stage.clear(), stage.backdrop(null), host.go('front'));
  const recap = new Recap([{ icon: '⬆️', text: 'Water **pushes up**', tint: 'cyan' }, { icon: '💧', text: 'as hard as the **moved water** weighs', tint: 'blue' }, { icon: '🚢', text: 'A hollow hull moves **enough**', tint: 'green' }]);
  yield* stage.say('Water {pushes} up, as strongly as the water {moved} aside is heavy. A hollow {hull} moves enough of it.', recap.next(), () => recap.next(), () => recap.next());
  yield* stage.say('So it is the {shape} that makes steel float.', recap.close('Shape makes steel float.'), { gap: 1.1 });
}
