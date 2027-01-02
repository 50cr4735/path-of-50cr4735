# The kit

You write plain modern JavaScript. Besides the language itself only the names below exist, and they are already in scope. There is no import, no timer, no document, no internet and no file; emoji, your own drawing code and the pieces below are all the pictures you have.

## The picture

It is 1280 × 720 units: x runs to the right, y runs down. Everything below y = 630 is taken by the app, so keep every piece and every text inside x 24 to 1256 and y 24 to 610.

## Flows: everything that moves

A flow is what a generator function (`function*`) or a method of a piece returns. It advances 60 times a second. Calling `ball.show()` alone does nothing; a flow has to be run in one of three ways:
- `yield* flow` runs it and waits for its end,
- a helper such as `all(...)` runs it as part of something bigger,
- `stage.run(flow)` lets it run in the background while the code goes on.

Wherever a flow is expected you may also give a function that returns one: `() => ball.to({ x: ball.x + 100 })`. Do so whenever it starts later than the line is read, because its values are then read at the right moment. One flow runs only once. Never use async or await.

```
wait(seconds)
tween(target, { field: number, ... }, seconds = 0.8, curve = curves.smooth)   moves number fields of a piece or of any object of yours
curves.linear | smooth | out (arrives slowly) | in (starts slowly, falls) | spring (overshoots a little)
all(flow, ...)                together, ends with the last one
chain(flow, ...)              one after another
after(seconds, flow)
stagger(gap, flow, ...)       each starts `gap` seconds after the one before
forever(function* () { ...; yield; })   repeats without end, only inside stage.run: a simulation that advances one step per frame
clamp(value) -> 0..1, lerp(a, b, part), ease(part)
```

## What every piece has

The last argument of every piece is an object of options. All of them take x and y (the centre of the piece; without them the centre of the free area), scale, angle (degrees), alpha, tint, z (higher is drawn in front) and hud: true (the camera does not move it).

tint is one of cyan, amber, violet, teal, rose, green, blue, orange, white, grey, or a CSS colour. The background is always dark navy and texts are white.

A piece cannot be seen before its `show()`. These are flows:
```
show(seconds)   hide(seconds)   to({ x, y, scale, angle, alpha, ... }, seconds, curve)
pulse()   lights up for a moment         shake()   for something wrong
```
Two more options for all of them: `on: piece` lets it ride on another piece, x and y are then measured from that one and start at 0 (a label on a car, a crate on a ship; its own z still counts), and `sway: 5` lets it rock gently for ever (on water, in the wind, in the air).
These are plain: `piece.x = 300`, `piece.tint = 'rose'`, `piece.spot(dx, dy)` -> { x, y } of its centre or of a point inside it, `piece.width`, `piece.height` (a Box, Label or Steps finds its height from its text).

`**word**` inside a text is written in the tint. Texts shrink when they do not fit, so keep them short.

## Pieces

```
Label(text, { size 34, width 0, align 'center' | 'left', color 'white' })
    width makes it wrap; with align 'left' x is its left edge. Flow: write(newText), also for a Box and a Bubble
Title(text, { over })                 the big title with a line of light, centred at (640, 540); over is a small line above it
Counter({ value, unit, digits 0, size 60, label })                 a number; tween its value
Icon('🌍', { size 100, label, natural false })                     an emoji, for small signs; in a game it is a hologram in the tint, and natural: true keeps its own colours
Ball(text, { r 40, sign, label })                                   a lit sphere: atom, planet, particle, node. sign is '+' or '−'
Box(text, { width 280, height, icon, note, size 28 })              a plate: an emoji at the left, a text, a smaller note below it
Bubble(text, { width 340, side 'left' | 'right' | 'bottom', who }) speech; side is where its tail points
Arrow(from, to, { thick 4, bend 0, label, dashed, both, gap 12, tip true })
    from and to are pieces or { x, y }, and the arrow follows them when they move. bend -1..1 curves it.
    Flow: send(count, seconds, tint) lets pulses of light travel along it. tween(arrow, { stream: 1 }) keeps light flowing.
Path([[x, y], ...], { thick 4, smooth, closed, fill, dashed, tip })
    a line or shape that draws itself. Without x and y its points are places in the picture; with x and y they are measured from there.
    fill: true is a see-through film of the tint; a colour or a material (in a film) covers like paint. Flows: morph(newPoints, seconds), ride(piece, seconds, { from 0, to 1, turn }) moves a piece along it. at(0..1) -> { x, y }
Stream(path | arrow | points, { count 12, speed 120, r 7, sign, natural: '🚗' })     particles that flow along it: current, blood, traffic, data
Particles({ width 320, height 220, count 30, speed 90, spread 1, r 8, wall, sign, other: 'rose', share 0..1 })
    particles in a space: gas, crowd, solution. wall draws the vessel; share is the part that has the tint `other`.
Wave({ width 520, length 130, tall 50, speed 120 })                a travelling wave
Meter({ kind 'dial' | 'bar' | 'tank', value, min 0, max 100, unit, digits 0, label, width, height })
    the texts of a bar stand above it, the label of a tank below it
```
All numbers of Stream, Particles, Wave and Meter can be tweened while they run.

Pieces that open row by row. Flows: next() brings the next row, show() all that are left, mark(i) lights row i (the first is 0, -1 is none). at(i) is the place of a row.
```
Steps(['text' or { text, note, icon, tint }, ...], { width 620, numbers true })       steps or points, one below the other
Timeline([{ when, what, icon, tint }, ...], { width 780 })                            2 to 5 events; it is 440 high
Table([['head', 'head'], ['cell', 'cell'], ...], { width 760, head true })           mark(row, column) lights one cell
Change([{ name, from, to, note, icon, tint }, ...], { width 560 })                    what changes: name  from → to  note
Bars([{ label, value, tint, icon }, ...], { width 640, height 360, unit, max, digits 1 })        also the flow set(i, value)
Phrase('a sentence', { size 46, width 780, notes: ['below word 0', ...] })            a sentence word by word, for languages. Flows: mark('word' or index, { tint, note }), swap(index, 'new word')
Cells({ columns 5, rows 3, size 58, gap 7 })                                          a grid: memory, calendar, fraction, chance. Flows: fill(index or [indexes], { tint, text, gap }), empty(indexes)
Code('source', { width 760, size 25, language })                                      a code window. Flows: type(seconds) writes it, next() one line, mark(2) or mark([1, 3]) lights lines (the first is 1), mark() all, run('output') shows the result below it
```

```
Graph({ width 480, height 360, across: { name, unit, min 0, max 10, step, tint }, up: { the same } })       leave 70 free at its left and below it
    step: 0 leaves the numbers of an axis out, for a graph that shows only the shape of something
    graph.curve((x) => y, { from, to, tint, label, dashed }).show(seconds)
    graph.dot(x, y, { label, tint, guide }).show()          guide: true draws lines to both axes
    graph.area((x) => y, from, to, { tint }).show()
    graph.trace(() => [x, y], { tint, label })              a line that follows changing values from now on; end it with the flow finish()
    graph.leap([x1, y1], [x2, y2], 'text across', 'text up')    a flow: arrows on the axes that compare two points
    graph.at(x, y) -> { x, y } in the picture
Formula({ size 84, tints: { m: 'amber', a: 'cyan' } })      it needs no show()
    a spec is a string of symbols with spaces, 'F = m × a', or an array with over(top, bottom), sup(base, power), sub(base, index) and root(inside): ['v', '=', over('s', 't')]
    Flows: write(spec); morph(spec) lets equal symbols glide to their new places; bring(spec, 'F', piece) lets one symbol of the spec fly in from a piece; mark('F')
    { key: 'm', text: '2 kg' } in place of 'm' lets morph put a number where the symbol was.
Circuit({ volts 3, ohms 300, width 560, height 316, names: { V, I, R } })
    battery, ammeter, resistor and electrons that flow by I = V / R. Tween volts and ohms; circuit.amps is the current; tween(circuit.tags, { V: 1, I: 1, R: 1 }) shows the values.
    lab: 0 turns it into a lamp with a switch: tween closed and lamp between 0 and 1. circuit.spot('V' | 'I' | 'R' | 'top')
```

Together:
```
Group([pieces], { x, y })       moves, turns and scales them as one; their x and y count from the centre of the group
row(pieces, { x, y, gap 28 })   column(pieces, { x, y, gap 20 })   grid(pieces, { x, y, columns 3, gap 28 })   ring(pieces, { x, y, r 190, from -90 })
    put the pieces in place and return them: stagger(0.15, ...row([a, b, c]).map((piece) => piece.show()))
```

## Figures: things you draw from shapes

The ship, the heart, the machine, the leaf, the castle of a lesson is a `Figure`: a list of shapes from back to front, measured from its x and y. Light, shade and edges come by themselves.
```
const car = new Figure([
  { d: 'M-110 20V-8Q-106 -22 -84 -24L-52 -28L-22 -60H40L72 -26Q108 -22 112 0V20Z', fill: '#c9473f' },
  { d: 'M-40 -28L-16 -52H8V-28Z', fill: 'glass' }, { d: 'M16 -52H36L58 -28H16Z', fill: 'glass' },
  { circle: [106, 0, 6], fill: '#ffe2a6', glow: 0.8 },
  { name: 'back', x: -62, y: 22, parts: [{ circle: [0, 0, 22], fill: '#1c242d' }, { circle: [0, 0, 11], fill: 'steel' }, { d: 'M0 -10V10M-10 0H10', line: '#4a5661', thick: 3 }] },
], { x: 300, y: 430, label: 'car' })
yield* all(car.to({ x: 900 }, 2), tween(car.part.back, { angle: 780 }, 2))
```
A shape is one of `d` (an SVG path), `points: [[x, y], ...]` (open: true for a line), `circle: [x, y, r]`, `oval: [x, y, rx, ry]`, `box: [left, top, width, height, corner]`, `text` with size and color, or `parts` (shapes that belong together). Its options:
- fill: a tint or CSS colour (shaded by itself), a material: 'steel' 'iron' 'gold' 'copper' 'wood' 'stone' 'earth' 'leaf' 'paper' 'glass' 'water', or several colours from top to bottom ['#f4f8fb', '#b7c6d2']. '#rrggbbaa' stays flat and see-through. round: true shades it like a ball.
- line, thick, dashed: an outline; without them a thin light edge is drawn, clean: true leaves it out. glow: 0..1 makes it shine (lamp, fire, screen).
- x, y, angle (around its own x, y), scale, alpha; times: [count, dx, dy] repeats it (windows, teeth, wagons).
- name: 'wheel' makes it movable: tween(car.part.wheel, { angle: 360 }, 1).
The flow figure.morph('name', newPath, seconds) bends a shape with `d` into another whose path has the same letters in the same order; morph('name', { d, fill: 'orange' }, seconds) changes its colour too. shape(g, { d, fill, ... }) draws one shape inside a Drawing.

```
Person({ tall 330, skin, hair, style 'short' | 'long' | 'bun' | 'curly' | 'scarf' | 'bald', top, legs, beard, glasses, pose 'stand', mood 'calm', label })
    a human being; skin, hair, top, legs are colours. Its middle is at x, y, its feet tall / 2 below.
    Flows: pose('stand' | 'think' | 'point' | 'wave' | 'explain' | 'hold' | 'happy' | 'sad' | 'sit'), walk(x, seconds), speak(seconds). person.mood = 'calm' | 'happy' | 'sad' | 'surprised' | 'angry'.
    person.hand('left' | 'right') -> { x, y }: where the hand is. angle, scale and alpha work as usual.
Force(piece | { x, y }, { way 'up' | 'down' | 'left' | 'right' | degrees, value 100, length 1, unit, digits 0, label, side 1 })
    a thick arrow from the middle of a piece, which it follows. It is value × length long and, with a unit, shows its value: tween(force, { value: 300 }, 2). side: -1 puts the text on the other side.
Water({ y 335, tint })          see-through water in front of what is in it, over the whole width; its z is 2, so a ship has z 1, and what must stay dry z 3. With { x, y, width, depth } it fills a vessel. y is always its surface: tween it to fill or empty the vessel.
stage.burst('splash' | 'dust' | 'bubbles' | 'sparks' | 'smoke' | 'leaves', piece | { x, y }, { size 1, tint })       not a flow: what happens at the moment something falls in, lands, hits, burns. It brings its own sound.
```

## Scenery

`stage.backdrop((g, stage) => { ... }, seconds)` is a flow that paints the place behind all pieces; the next one replaces it, null removes it; in a game start it with stage.run(...). Lay two to five of these over each other, from far to near. They are as calm and dark as the place is at night, and the navy background is the sky or the wall behind them.
```
scenery.sky(g, stage, { stars 70, moon: [x, y], clouds 0, glow: '#c8703c', horizon 420 })       glow is the light of dusk above the horizon
scenery.hills(g, { y 430, high 90, color, seed 1, sharp: true, snow: true })                   y is always where a thing stands; sharp makes mountains
scenery.town(g, { y 480, high 220, kind 'city' | 'old', color, lights 0.35, from, to, seed })   scenery.trees(g, { y 480, count 9, high 130, kind 'round' | 'fir', from, to, seed })
scenery.ground(g, { y 480, kind 'grass' | 'sand' | 'snow' | 'earth' | 'road' | 'stone', color })
scenery.sea(g, stage, { y 335, floor 592, color, rays true })       y is the surface, for the same y as a Water; floor is the sea bed, 0 for none
scenery.layers(g, { y 300, colors: [...] })                         under the ground
scenery.room(g, { floor 510, wall, boards, window: [left, top, width, height], lamp: [x, y], shelf: [left, y, width] })       scenery.table(g, { y 500, from, to, color })
scenery.tissue(g, stage, { color '#6b2740', count 26 })             inside a living body
```
Any other place is painted with `g`, a CanvasRenderingContext2D in the units of the picture, and with shape(g, ...): broad, quiet shapes in dark, muted colours, from x -300 to 1580 and down to y 800, because the camera may move.

## Your own drawings

`Drawing` is for what follows a rule in every frame: a pendulum, a field, rays of light, a wave that bends, a map that fills.
```
const pendulum = new Drawing((g, me, stage) => { ... }, { x: 820, y: 120, width: 300, height: 320, swing: 0.5 })
```
`g` is a CanvasRenderingContext2D whose (0, 0) is the x and y of the piece. The function draws one frame, so it reads only `me` and `stage.time`. Your own number fields can be tweened: `tween(pendulum, { swing: 0 }, 2)`. Helpers:
```
TINT.cyan, TINT.amber, ...  (me.tint is such a colour already)      fade(tint, 0..1) -> the colour, see-through      blend(tintA, tintB, 0..1)
glow(g, x, y, radius, tint, power)      sphere(g, x, y, radius, tint, sign)
panel(g, left, top, width, height, { tint })                      a plate, measured from its top left corner
word(g, text, x, y, { size 24, weight 600, color, align })        one line of text on its baseline
tagged(g, text, x, y, { size 22, color, align 'center' })         the same, readable on top of anything
number(value, digits), amount(value, unit, digits)                numbers as the learner's language writes them
```

## Three dimensions

`Space` is a window into a 3D scene. Use it when depth is the point: planets and seasons, molecules and crystals, solids and their volume, cross-sections, a machine or an organ seen from several sides, vectors, a surface y = f(x, z). A flat drawing is clearer for everything else. 3D pieces live inside a Space, all other pieces stay in front of it as usual.
```
const space = new Space({ distance 9, turn 25, lift 18, light: { x, y, z }, sun: piece, floor: -1.5, stars: true })
    it fills the picture, and its point of interest sits in the middle of the free area. z is -1, so that other pieces are in front.
    turn and lift (degrees) are where the viewer stands, turn 0 is the front. sun makes a piece the source of light. floor is the height of a faint floor; what stands on it throws a shadow.
const ball = space.add(new Solid('sphere', { r: 1, label: 'top' }))      add returns the piece; space.show() shows every piece one by one
space.view({ turn, lift, distance, at: piece | { x, y, z } }, seconds)   a flow: walks around the scene, comes closer, and follows the piece it looks at
```
Inside it x runs to the right, y runs UP, z comes towards the viewer, and 1 is about the size of a hand. From distance 9 the picture shows 5.6 units in height and 11 in width (7 beside 50cr4735); this grows with the distance. Use space.view, not stage.look, to come closer.

Every 3D piece has x, y, z (without them 0), scale, spin, tilt, lean (degrees: around its own axis, sideways, forwards), alpha, tint, label, side 'below' | 'above' | 'left' | 'right' | 'middle' (where the label stands), and the flows show, hide, to, pulse, shake: `yield* cube.to({ x: 2, spin: 90 }, 1)`. A piece of the picture can point at it: `new Arrow({ x: 1100, y: 120 }, ball)`.
```
Solid(shape, { r 1, tall 2, size 2 | [wide, high, deep], sides, thick 0.12, glass 0..1, metal 0 | 1, edges })
    shape is 'box', 'sphere', 'cylinder', 'cone', 'pyramid', 'prism', 'ring', or [[x, y], ...]: an outline that gets the thickness `deep` 0.5,
    or with turned: true a profile that is turned around the y axis (vase, lens, nozzle). y is its middle. r, tall, deep and thick can be tweened. glass makes it see-through, metal: 1 (also for a Rod) makes it steel, gold or copper, depending on tint.
    Light and shadow show the form, so edges are softly rounded; edges: true draws sharp edges with a line instead (geometry).
Rod(from, to, { thick 0.05, tip, lines 1..3 })        a bar between two 3D pieces or [x, y, z]; tip: true makes it an arrow (force, vector, axis). It follows its ends.
Track(radius | [[x, y, z], ...], { closed, smooth true, thick })       an orbit lying flat, or a path. Flow: ride(piece, seconds, { from 0, to 1 }). at(0..1) -> { x, y, z }
Globe('earth' | 'sun' | 'moon' | 'mercury' | 'venus' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune', { r 1, axis 0..1 })
    with its real tilt (earth leans to the right, 23.4); day and night follow the light. const city = earth.pin('Ankara', 39.9, 32.9); yield* city.show()
    a place is turned to the viewer when earth.spin = turn - 90 - longitude, seen from that turn
Molecule('H2O', { names true })      real angles; also H2 O2 N2 HCl NaCl CO CO2 SO2 NH3 CH4 C2H2 C2H4 C2H6 C6H6, or { atoms: [['O', x, y, z], ...], bonds: [[0, 1, lines], ...] } in ångström
    it is 3 to 8 units wide. molecule.atoms[i] and molecule.links[i] are pieces of their own.
Surface((x, z, me) => y, { from -3, to 3, tint, low: 'violet' })        its own number fields can be tweened; the height is calculated again in every frame
Axes({ size 3, names: ['x', 'y', 'z'] })      Mark('text', { x, y, z, dot 0.06 })      a name at a place      Cluster([pieces], { x, y, z })      moves and turns them as one
```
For a shape the pieces do not have, the library three.js is in scope as THREE: `new Solid(new THREE.TorusKnotGeometry(1, 0.3, 128, 24), { tint })`. Nothing can be loaded, and the Space does the lights, the camera and the drawing.

A real thing is built from many pieces, in its own colours (a hex tint), not in one signal colour: a cell with its organelles, a cut volcano with its layers, a machine with its axles. Living things are made of tubes, capsules and bowls:
```
const tube = (points, thick, more) => new Solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), points.length * 8, thick, 10), more);      vessel, nerve, DNA strand, membrane fold
const arc = (r) => Array.from({ length: 25 }, (_, i) => [Math.sin((i * Math.PI) / 48) * r, -Math.cos((i * Math.PI) / 48) * r]);
const bowl = (r, wall, more) => new Solid([...arc(r), ...arc(r - wall).reverse()], { turned: true, lean: 90, ...more });      half a hollow ball, open towards the viewer: a cut cell, nucleus, planet
space.add(bowl(2.2, 0.14, { tint: '#5fb7d8' }), bowl(0.8, 0.08, { tint: '#9a78e0', z: -0.3 }), new Solid(new THREE.CapsuleGeometry(0.2, 0.45, 12, 32), { x: 1.1, y: 0.9, z: -0.4, tilt: 35, tint: '#f08a4b' }));
space.add(new Mark('nucleus', { y: 1, z: 0.2 }));      a Mark puts a name exactly where there is room for it
```

## The stage

```
stage.add(piece)  puts it there without showing it       stage.remove(piece)
stage.run(flow, ...)                        in the background
stage.clear(keep)                           a flow that hides and removes everything except `keep` (a piece or an array)
stage.look(piece | { x, y }, zoom, seconds) a flow that moves the camera; stage.home(seconds) brings it back
stage.flash(power, tint)                    a flow: light for an important moment
stage.sound(name, power 0..1)               tick, switch, drop, draw, rise, fall, press, dive, fly, chime, think, beat, bloom, wrong, win
stage.time                                  seconds since the start
```
