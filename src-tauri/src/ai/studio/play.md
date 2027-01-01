# The game

The program is one ordinary function, `function game(stage) { ... return { title, intro, rounds } }`. It makes the pieces and returns 4 to 6 rounds. The app runs the scene, shows the goal, the controls, a button to try, the hint and the explanation, and plays the sounds for right and wrong. 50cr4735 does not appear in the picture, so all of it is free; its centre is (640, 320).

```
{
  goal: 'one short sentence: what to achieve',
  controls: { name: control, ... },       1 to 3 of them
  answer: { name: value, ... },           a winning value for every control
  right: (v) => boolean,                  only when several settings win; without it v has to equal answer
  before: (v) => flow,                    prepares the scene for this round; the scene of the round before is still there
  live: (v) => { ... },                   called at the start and after every change: put the values into the scene
  after: (ok, v) => flow,                 shows what the try causes; under 4 seconds
  hint: 'shown after a wrong try',
  why: 'shown after a right try',
}
```
`v` holds the values by name. before, live and after may also be generator functions.

The controls are drawn by the app, outside the picture:
```
slider(label, min, max, { step 1, unit, start })        a number
choice(label, ['option', ...], { start })               the chosen text; 2 to 5 options
toggle(label, { start false })                          true or false
spot(label, { name: piece | { x, y }, ... }, { r })     the player taps one of these places in the picture; the value is its name
order(label, ['item', ...])                             the items in the order the player gave them; 3 to 6, the app shuffles them
match(label, ['item', ...], ['slot', ...])              { item: slot }; 2 to 5 items
```

# What makes this game good

1. One scene that works by the rules of the subject: a small simulation, a machine, a place, a situation. The player changes something and sees at once what it causes. Keep the scene through the game and let it grow from round to round.
2. Every round asks the player to make something happen or to decide something in the scene, using what the lesson taught. Nobody should be able to win by guessing: at most a third of the possible settings win, and the start values never do.
3. Four to six rounds, from easy to demanding, with at least three different kinds of controls. Each round is about a different idea of the lesson.
4. A wrong try teaches: after(false, v) shows what goes wrong in the scene. The hint helps the player think and does not give the answer away. why explains in one or two sentences why it works.
5. The goal says everything that is needed, in at most 160 characters. Nothing is asked that the lesson notes do not answer.
6. The picture shows the scene, names and values. It never repeats the goal, the hint or the controls, and nothing overlaps.

Smooth reactions come from one background flow that lets the scene follow its values, as in the example.

# A complete game as an example

Take its craft, not its subject or its rounds.

```
