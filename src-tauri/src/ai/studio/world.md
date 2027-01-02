## Realistic places

A `World` is a real place seen through a film camera: sky, sun, weather, ground, shadows, and people, animals, buildings and things with real surfaces. It fills the whole picture and takes the place of the navy background, so it needs no backdrop. Use it for what happens somewhere: history, nature, geography, a story, an experiment outdoors, daily life. What is abstract, or too small or too big to stand in a landscape, stays a Space or a flat drawing.

Measures are metres: y = 0 is the ground, x runs right, y up, z towards the viewer. A thing turns with spin (degrees); with spin 0 it faces the viewer, 90 to the right, -90 to the left, 180 away.
```
const world = new World({ hour 10, sun 0, weather 'clear', ground 'grass', from: [x, y, z], at: [x, y, z], lens 35, blur 0.35, look 'natural', ... })
    hour 0..24 is the light: 6.5 and 18 low and golden, 12 bright, 21 to 4 night with stars. sun (degrees) turns where it comes from. Both can be tweened: a day passes.
    weather: clear cloudy overcast rain storm snow fog      look: natural warm cold old grey drama
    ground: 'sea' (open water), null (none), or a matter: grass soil sand snow stone cobble planks asphalt ice lava ...
    hills 0..1 (0.4), mountains 0..1 (0), sea: 20 (a shore 20 m behind the scene), road: 'cobble' | true (it crosses the scene from left to right), forest 0..1 (0), trees: 'mixed' | 'pine' | 'palm' ..., seed
world.add(thing, ...)       puts things into the place, they are there at once; it returns the first
yield* world.show(0.8)      shows the place, show(0) cuts to it       stage.remove(world) after the next one is shown, or yield* world.hide()
world.dark = 1              black; tween it to 0 to fade in
world.floorAt(x, z)         the height of the ground there: give it as y when something stands far from the middle on hilly ground
```
The camera. from and at are [x, y, z], or a thing; `actor.face` is the face of a person for a close-up. lens is in millimetres: 20 wide and dramatic, 35 natural, 50 to 85 a portrait with a soft background, 120 far away. Eyes are 1.6 m high.
```
world.shot({ from, at, lens, focus, blur, on })                a cut to a new view; on: thing makes the camera travel along, `from` is then measured from it
yield* world.move({ from, at, lens, focus, blur }, seconds)    a flow: the camera glides there (dolly, crane, zoom)
```
stage.look and space.view do not work on a World. Labels, Arrows, Formulas and the other flat pieces stand in front of it as usual; an Arrow may point at a thing in it.

What can stand in it; all take x, y, z, spin, scale, and the flow to({ x, y, z, spin }, seconds):
```
Actor({ who 'man' | 'woman' | 'oldman' | 'oldwoman' | 'boy' | 'girl', wear 'shirt' | 'tshirt' | 'suit' | 'coat' | 'robe' | 'dress', top, legs, shoes, skin, hair (colours), style 'short' | 'long' | 'bun' | 'curly' | 'tail' | 'bald', beard true | 'long', glasses, hat 'cap' | 'hat' | 'beret' | 'turban' | 'scarf' | 'helmet' | 'crown' | 'straw', hatTint, pose, mood, talks })
    flows: pose('stand' | 'think' | 'point' | 'wave' | 'explain' | 'happy' | 'sad' | 'cross' | 'hold' | 'write' | 'hips' | 'pray' | 'fight'), walk(x, z, { speed 1.3, turn }) (3 and more runs), turn(degrees | thing), sit(0.46), stand(), kneel(), lie(), reach(thing | null, 'right' | 'left'), speak(seconds)
    plain: actor.watch(thing | null), actor.hold(thing, 'right' | 'left'), actor.drop(thing), actor.mood = 'calm' | 'happy' | 'sad' | 'surprised' | 'angry' | 'tired'. talks: true moves the lips with the narrator's voice, for someone who tells the story.
    To sit, an actor stands where the seat is: 'chair' at the same x and z, then sit(0.46).
Animal('horse' | 'donkey' | 'cow' | 'sheep' | 'goat' | 'deer' | 'dog' | 'wolf' | 'fox' | 'cat' | 'lion' | 'bear' | 'camel' | 'elephant' | 'bird' | 'eagle', { tall, tint })
    flows: walk(x, z, { speed, y, turn }), turn(...), graze(), lie(), stand(); watch(thing). A bird placed at y above 1 flies; y leads it up and down.
Building('house' | 'block' | 'tower' | 'castle' | 'temple' | 'mosque' | 'hut' | 'tent' | 'pyramid' | 'bridge' | 'wall' | 'windmill', { lights 0..1, wide, deep, tall, floors, walls: matter, tint, roof: matter, roofTint })
    8 to 40 m wide (a pyramid 60), its door towards the viewer: put it at z -8 and further away. lights lets the windows shine at night.
Room({ wide 6.4, deep 5.2, tall 2.9, floor 'planks', walls 'plaster', tint, windows ['left'], door 'right', beams, style 'old' })
    a room around (0, 0, 0). Camera and people stand inside it: |x| < 3, |z| < 2.4. It is lit by the sun in its windows, and at night only by what burns in it.
Prop('table' | 'round' | 'chair' | 'bench' | 'bed' | 'shelf' | 'cabinet' | 'lamp' | 'streetlamp' | 'candle' | 'lantern' | 'torch' | 'campfire' | 'fireplace' | 'barrel' | 'crate' | 'chest' | 'pot' | 'cup' | 'book' | 'board' | 'rug' | 'fence' | 'well' | 'cart' | 'boat' | 'column' | 'sign' | 'hay' | 'anvil' | 'sword', { matter, tint, power })
    what stands on a table has y 0.76. A boat floats by itself on the sea. power dims lights and fires and can be tweened.
Tree('oak' | 'birch' | 'pine' | 'cypress' | 'palm' | 'bush' | 'bare', { tall, seed })       Rock({ size 1, seed, matter })
Effect('fire' | 'smoke' | 'steam' | 'sparks' | 'dust' | 'leaves', { size 1, power 1, tint })       fire gives light; tween power from 0 to let it begin
Lamp({ power 1, tint, bulb 0.05 })       a light of your own
Clay([{ from: [x, y, z], to: [x, y, z], r, end }, { at: [x, y, z], size: r | [x, y, z], tint, hollow }, ...], { matter, blend 0.15 })
    shapes that melt into one body, like something modelled from clay: a fish, a whale, a dinosaur, a bone, an organ, a statue. It also works in a Space.
```
`stage.burst(kind, thing, { size })` works here too, with a thing in the World or [x, y, z]: what lands throws up dust, what falls into the sea a splash.

All 3D pieces of the kit (Solid, Rod, Track, Cluster, ...) can stand in a World too, and both there and in a Space `matter` gives a Solid, a Rod, a Clay or a Rock a real surface: brick stone cobble rock concrete plaster marble tiles roof wood planks bark thatch grass soil sand snow asphalt steel iron rust gold copper cloth leather fur ice lava. A tint then dyes it. Build what the lists do not have from such pieces in a Cluster: a catapult, a telescope, a ship.

What makes a World look like a film:
- Every shot has a foreground, a subject and a background. The camera stands at eye height or lower and off the axis, not high above, and the subject is large: a person fills half of the picture in most shots.
- Change the shot with nearly every sentence: wide to show the place, medium for what is done, close for a hand, a face, a thing. In long shots the camera glides slowly.
- Light tells the mood: low sun from the side (hour 7 or 17.5, sun 60 to 110), a fire in the dark, rain. Noon from the front looks flat.
- Something always moves: people walk, turn, watch each other, reach; smoke, birds, leaves. Nobody stands like a statue.
- In a game the picture is drawn while the player waits: one World for all rounds, without forest, with few things, and world.shot or world.move in before.
- A place holds 3 to 12 things and 1 to 6 people. Dress people for their time and trade, each in other colours.
