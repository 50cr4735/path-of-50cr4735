theme({ accent: 'amber', letters: 'book' });

function* film(stage) {
  const TOP = 16.9, EDGE = 4.1;
  const scholar = (more) => new Actor({ who: 'oldman', wear: 'robe', top: '#5a3b30', beard: 'long', hat: 'beret', hatTint: '#2c2622', ...more });
  const pupil = (more) => new Actor({ who: 'boy', wear: 'shirt', top: '#4f7a59', legs: '#4a3d2e', ...more });
  const iron = (more) => new Solid('sphere', { r: 0.13, matter: 'iron', ...more });
  const wood = (more) => new Solid('sphere', { r: 0.13, matter: 'wood', tint: '#c08a4e', ...more });

  // ---- The question, by candlelight ----
  const study = new World({ hour: 21.5, ground: 'cobble', from: [2.1, 1.5, 2.1], at: [-0.2, 1, -0.4], lens: 30, look: 'warm' });
  const thinker = scholar({ x: -0.2, z: -0.75, pose: 'think' }), ball = iron({ x: 0.3, y: 0.89, z: 0.05 }), other = wood({ x: -0.45, y: 0.89, z: 0.12 });
  study.add(new Room({ windows: ['left'], beams: true, style: 'old', walls: 'plaster', tint: '#cdb999' }), new Prop('table'), new Prop('chair', { x: -0.2, z: -0.8 }), new Prop('shelf', { x: -1.7, z: -2.3 }), new Prop('fireplace', { x: 1.3, z: -2.3 }),
    new Prop('candle', { x: 0.02, y: 0.76, z: -0.15 }), new Prop('book', { x: -0.1, y: 0.76, z: 0.24, open: true }), thinker, ball, other, new Effect('dust', { size: 4, y: 1.3 }));
  stage.run(thinker.sit(0.46));
  study.dark = 1;
  stage.chapter('The question');
  yield* study.show(0);
  stage.run(tween(study, { dark: 0 }, 1.6));
  stage.run(study.move({ from: [1.2, 1.35, 1.5], lens: 38 }, 9));
  thinker.watch(ball);
  yield* stage.say('Pisa, more than four hundred years ago. One question will not let this man sleep.', { gap: 0.3 });
  study.shot({ from: [0.75, 1.02, 1.05], at: [-0.05, 0.9, 0.05], lens: 50, blur: 0.7 });
  const names = [new Label('iron', { x: 980, y: 210, size: 34 }), new Label('wood', { x: 400, y: 190, size: 34 })];
  stage.add(...names);
  yield* stage.say('Two balls of the same size. One is {iron}, the other {wood}, and the iron one weighs ten times as much.', names[0].show(0.4), names[1].show(0.4));
  yield* all(...names.map((name) => name.hide(0.3)));
  study.shot({ from: [0.5, 1.3, 0.75], at: thinker.face, lens: 70, blur: 0.5 });
  thinker.watch(other);
  yield* stage.say('Does it also fall ten times as fast? Everyone says so. But has anyone ever looked?', thinker.speak(3), { gap: 0.4 });
  yield* tween(study, { dark: 1 }, 0.6);

  // ---- The climb ----
  const pisa = new World({ hour: 7.2, sun: 70, weather: 'clear', ground: 'cobble', hills: 0.5, forest: 0.25, trees: 'cypress', from: [-9, 1.3, 15], at: [0, 8, -4], lens: 24, look: 'warm' });
  const climber = scholar({ x: -3.2, z: 7.5 }), boy = pupil({ x: -4.2, z: 8 });
  const crowd = [new Actor({ who: 'woman', wear: 'dress', top: '#8c3f4b', style: 'bun', x: 4.4, z: 1.6 }), new Actor({ wear: 'coat', top: '#39506b', hat: 'hat', x: 5.6, z: 0.9 }), new Actor({ who: 'girl', wear: 'dress', top: '#c79a3c', x: 3.7, z: 2.4 })];
  pisa.add(new Building('tower', { z: -4, roof: null }), new Building('house', { x: -14, z: -12, spin: 25, tint: '#d9a877' }), new Building('house', { x: 13, z: -13, spin: -22, floors: 2, tint: '#e2c79a' }), new Building('house', { x: 25, z: -4, spin: -60, tint: '#cf9a6c' }),
    new Prop('well', { x: -7.5, z: 1 }), new Prop('cart', { x: 8.5, z: -2, spin: 130 }), new Tree('cypress', { x: -8, z: -9 }), new Tree('cypress', { x: 8, z: -9, seed: 3 }), climber, boy, ...crowd);
  for (const one of crowd) one.watch([0, TOP, -2]);
  const birds = [0, 1, 2, 3].map((i) => pisa.add(new Animal('bird', { x: -16 + i * 1.3, y: 11 + (i % 2), z: -2 - i, seed: i })));
  stage.chapter('The tower');
  pisa.dark = 1;
  yield* pisa.show(0);
  stage.remove(study);
  stage.run(tween(pisa, { dark: 0 }, 0.8), climber.walk(-0.5, 1, { speed: 1.2 }), boy.walk(-1.5, 1.4, { speed: 1.2 }), pisa.move({ from: [-7, 2.2, 14], at: [0, 10, -4] }, 8), ...birds.map((bird, i) => bird.walk(22, -8 - i, { speed: 4.5, y: 15 + i })));
  const title = new Title('Which one lands first?', { over: 'Galileo and the falling bodies' });
  stage.add(title);
  yield* stage.say('So one morning, the story goes, he {climbs} the tower with both of them.', title.show(), { gap: 0.8 });
  yield* title.hide(0.4);

  // ---- On the top ----
  const heavy = pisa.add(iron({ x: -0.32, y: TOP + 1.2, z: -0.1 })), light = pisa.add(wood({ x: 0.32, y: TOP + 1.2, z: -0.1 }));
  Object.assign(climber, { x: 0, y: TOP, z: -0.85, spin: 0 });
  Object.assign(boy, { x: 1.25, y: TOP, z: -1.2, spin: -20 });
  climber.hold(heavy, 'right').hold(light, 'left').watch([0, 0, 4]);
  boy.watch(light);
  stage.run(climber.reach({ x: -0.34, y: TOP + 1.15, z: -0.2 }, 'right'), climber.pose('hold'));
  pisa.shot({ from: [-2.3, TOP + 1.9, 3.2], at: [0.3, TOP + 1.2, -1], lens: 32, blur: 0.4 });
  stage.run(pisa.move({ from: [-1.5, TOP + 1.7, 2.6] }, 6));
  yield* stage.say('He holds them out over the edge, at the same height. What do you think?', boy.speak(0.1), { gap: 1.5 });

  // ---- The fall ----
  const fall = function* (seconds, from, to) {
    for (const one of [heavy, light]) one.y = from;
    yield* all(...[heavy, light].map((one) => tween(one, { y: to, spin: 200 }, seconds, curves.in)));
  };
  const release = () => { climber.drop(); Object.assign(heavy, { x: -0.45, z: EDGE - 4 }); Object.assign(light, { x: 0.45, z: EDGE - 4 }); };
  stage.chapter('The fall');
  release();
  pisa.shot({ from: [1.1, 0.5, 5.2], at: [0, 10, 0], lens: 24, blur: 0 });
  yield* stage.say('{Now}.', chain(fall(2.1, TOP + 1, 0.13), function* () {
    for (const one of [heavy, light]) stage.burst('dust', one, { size: 0.7 });
    for (const one of crowd) one.mood = 'surprised';
  }));
  pisa.shot({ from: [0.5, 0.35, 2.4], at: [0, 0.15, 0.1], lens: 45, blur: 0.6 });
  yield* stage.say('One single thud. Both have arrived together.', { gap: 0.8 });
  pisa.shot({ from: [1.6, 1.4, 3.4], at: crowd[0].face, lens: 50, blur: 0.5 });
  stage.run(crowd[0].turn([5.6, 1.5, 0.9]), crowd[1].pose('think'), crowd[2].pose('happy'));
  yield* stage.say('The heavy one was not faster at all. Why not?', { gap: 1 });

  // ---- The reason, in slow motion ----
  stage.chapter('The reason');
  const pull = [{ x: -0.45, y: 9, z: 0.1 }, { x: 0.45, y: 9, z: 0.1 }], arrows = [new Rod(heavy, pull[0], { tip: true, thick: 0.035, tint: 'cyan' }), new Rod(light, pull[1], { tip: true, thick: 0.035, tint: 'amber' })];
  for (const one of [heavy, light]) one.y = 9;
  for (const arrow of arrows) { pisa.add(arrow); arrow.shown = 0; }
  pisa.shot({ from: [0.5, 8.9, 3.9], at: [0, 8.6, 0], lens: 40, blur: 0.6 });
  const ten = new Label('pull **10**', { x: 340, y: 430, size: 34, tint: 'cyan' }), one = new Label('pull **1**', { x: 930, y: 310, size: 34, tint: 'amber' });
  stage.add(ten, one);
  yield* stage.say('Stop the picture. The Earth {pulls} the iron ball ten times as hard, that is {true}.',
    all(arrows[1].show(0.5), tween(pull[1], { y: 8.72 }, 0.8), one.show()), all(arrows[0].show(0.5), tween(pull[0], { y: 8 }, 1.2), ten.show()));
  const mass = [new Label('to move **10**', { x: 310, y: 225, size: 34, tint: 'cyan' }), new Label('to move **1**', { x: 940, y: 225, size: 34, tint: 'amber' })];
  stage.add(...mass);
  yield* stage.say('But there is also ten times as much iron that has to be {set} moving.', all(...mass.map((label) => label.show())), { gap: 0.4 });
  yield* stage.say('Ten times the pull, for ten times the load. What is left is the {same} speed for both.', all(heavy.pulse(), light.pulse()), { gap: 0.6 });
  yield* all(...[ten, one, ...mass, ...arrows].map((piece) => piece.hide(0.4)));

  // ---- The air, and the end ----
  const leaves = pisa.add(new Effect('leaves', { size: 3, y: 1.2, x: 1, z: 1 }));
  Object.assign(pisa, { hour: 17, sunTurn: -60 });
  Object.assign(climber, { x: 0.2, y: 0, z: 3.2, spin: 20 });
  Object.assign(boy, { x: 1.3, y: 0, z: 3.6, spin: -50 });
  climber.near3 = null;
  climber.watch(boy.face);
  boy.watch(climber.face);
  for (const thing of [heavy, light]) thing.y = 0.13;
  pisa.shot({ from: [3.4, 1.3, 7], at: [0.6, 1.1, 3.2], lens: 50, blur: 0.5 });
  stage.run(climber.pose('explain'), pisa.move({ from: [2.4, 1.35, 7.2] }, 6));
  stage.chapter('What remains');
  yield* stage.say('Only the air can hold things back. That is why a leaf sails, and a stone does not.', climber.speak(3), { gap: 0.4 });
  pisa.shot({ from: [-7, 2.4, 17], at: [0, 5, -2], lens: 28, blur: 0.1 });
  stage.run(pisa.move({ from: [-16, 11, 26], at: [0, 7, -4] }, 9), climber.walk(-6, 9), boy.walk(-5, 9.4), tween(pisa, { hour: 17.7 }, 9));
  const last = new Title('All things fall equally fast', { over: 'without air' });
  stage.add(last);
  yield* stage.say('Without air, everything falls {equally} fast: a hammer, a feather, and you.', last.show(), { gap: 1.6 });
  yield* all(last.hide(0.6), tween(pisa, { dark: 1 }, 1.4));
}
