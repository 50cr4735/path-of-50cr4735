function game(stage) {
  const SURFACE = 300, BOAT = 10;
  const sea = new Drawing((g, me, { time }) => {
    const line = new Path2D();
    for (let x = -640; x <= 640; x += 8) line.lineTo(x, Math.sin(x / 46 + time * 1.6) * 4 + Math.sin(x / 19 - time) * 2);
    const water = new Path2D(line);
    water.lineTo(640, 320);
    water.lineTo(-640, 320);
    g.fillStyle = fade('cyan', 0.16);
    g.fill(water);
    g.strokeStyle = TINT.cyan;
    g.lineWidth = 3;
    g.stroke(line);
  }, { x: 640, y: SURFACE, z: 2 });
  // The hull: `volume` in cubic metres, `load` crates of one tonne each, `water` is the weight of one cubic metre of water.
  const hull = new Drawing((g, me) => {
    const w = me.width / 2, h = me.height / 2;
    for (let i = 0; i < Math.round(me.load); i++) panel(g, (i % 4) * 46 - 90, -h - 44 - Math.floor(i / 4) * 46, 42, 42, { tint: 'amber' });
    g.beginPath();
    for (const [x, y] of [[-w, -h], [w, -h], [w * 0.8, h], [-w * 0.8, h]]) g.lineTo(x, y);
    g.closePath();
    g.fillStyle = blend('#0a1a2b', me.tint, 0.35);
    g.fill();
    g.strokeStyle = blend(me.tint, 'white', me.lit);
    g.lineWidth = 5;
    g.stroke();
  }, { x: 640, y: 120, tint: 'grey', volume: 4, load: 0, water: 1 });
  const weight = new Meter({ kind: 'bar', x: 190, y: 90, width: 280, max: 20, unit: 't', label: 'weight', tint: 'amber' });
  const push = new Meter({ kind: 'bar', x: 1090, y: 90, width: 280, max: 20, unit: 't', label: 'strongest push', tint: 'cyan' });
  // The physics never stops: whatever the player changes, the hull finds its new depth by itself.
  stage.run(forever(function* () {
    Object.assign(hull, { width: 54 * Math.sqrt(hull.volume * 3), height: 54 * Math.sqrt(hull.volume / 3) });
    weight.value = BOAT + hull.load;
    push.value = hull.volume * hull.water;
    const under = weight.value / push.value, goal = under <= 1 ? SURFACE + hull.height * (under - 0.5) : 600 - hull.height / 2;
    hull.y += (goal - hull.y) * 0.07;
    yield;
  }));
  const things = { apple: new Icon('🍎', { x: 400, y: 170, natural: true }), bolt: new Icon('🔩', { x: 640, y: 170 }), key: new Icon('🔑', { x: 880, y: 170 }) };
  const bars = new Bars([{ label: 'air', value: 0.001 }, { label: 'wood', value: 0.6, tint: 'amber' }, { label: 'water', value: 1, tint: 'blue' }, { label: 'steel', value: 7.8, tint: 'grey' }], { width: 720, height: 420, unit: 'kg/L', digits: 3 });
  const react = (ok) => (ok ? all(hull.pulse(), stage.flash(0.6)) : hull.shake());

  return {
    title: 'Keep It Afloat',
    intro: 'Water pushes up as strongly as the water you move aside is heavy. Use that to keep your boat on the surface.',
    rounds: [
      {
        goal: 'The boat weighs 10 tonnes. Find the smallest hull that still floats.',
        controls: { volume: slider('Hull volume', 4, 20, { step: 1, unit: 'm³', start: 4 }) },
        answer: { volume: 10 },
        before: () => all(sea.show(), hull.show(), weight.show(), push.show()),
        live: (v) => { hull.volume = v.volume; },
        after: react,
        hint: 'One cubic metre of water weighs one tonne. How many does the boat have to move aside?',
        why: '10 cubic metres of water weigh 10 tonnes, exactly as much as the boat.',
      },
      {
        goal: 'The hull now has 16 cubic metres. Load as many crates of one tonne as it can carry.',
        controls: { load: slider('Crates', 0, 10, { step: 1, start: 0 }) },
        answer: { load: 6 },
        before: () => tween(hull, { volume: 16 }, 0.8),
        live: (v) => { hull.load = v.load; },
        after: react,
        hint: 'The water can push with 16 tonnes at most, and the boat itself already weighs 10.',
        why: '10 tonnes of boat and 6 tonnes of load make 16: now the whole hull is needed.',
      },
      {
        goal: 'The same boat sails from a lake into the salty sea. Salt water is heavier. What happens?',
        controls: { what: choice('The boat', ['sinks a little deeper', 'stays as it is', 'rises a little']) },
        answer: { what: 'rises a little' },
        before: () => tween(hull, { load: 4 }, 0.5),
        *after(ok) {
          yield* tween(hull, { water: 1.25 }, 1.2);
          yield* react(ok);
        },
        hint: 'Every cubic metre of salt water pushes harder. Does the boat need more of it or less?',
        why: 'Heavier water means a stronger push, so the boat needs to move less of it aside.',
      },
      {
        goal: 'Which one of these floats? Tap it.',
        controls: { thing: spot('What floats?', things) },
        answer: { thing: 'apple' },
        before: () => all(hull.hide(), weight.hide(), push.hide(), ...Object.values(things).map((thing) => thing.show())),
        *after(ok) {
          if (!ok) return void (yield* things.apple.shake());
          yield* all(things.apple.to({ y: SURFACE - 15 }, 0.7, curves.in), things.bolt.to({ y: 540 }, 1.2, curves.in), things.key.to({ y: 540 }, 1.3, curves.in));
        },
        hint: 'Size does not matter. Which one is lighter than the same amount of water?',
        why: 'A quarter of an apple is air, so it is lighter than water. Metal is much heavier.',
      },
      {
        goal: 'How much does one litre weigh? Put them in order, from the lightest to the heaviest.',
        controls: { order: order('Lightest first', ['steel', 'wood', 'air', 'water']) },
        answer: { order: ['air', 'wood', 'water', 'steel'] },
        before: () => all(sea.hide(), ...Object.values(things).map((thing) => thing.hide())),
        after: (ok) => (ok ? bars.show() : []),
        hint: 'What floats on water is lighter than water.',
        why: 'Air and wood rise in water, steel sinks. A ship floats because it is mostly air.',
      },
    ],
  };
}
