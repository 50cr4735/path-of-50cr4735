# The film

The program is one generator function, `function* film(stage) { ... }`. The app runs it, draws every frame and speaks the narration.

## Narration

```
stage.say('The pump {pushes}, and the blood {flows}.', flow1, flow2, { gap: 0.35 })
```
A flow: the voice reads the sentence and the app shows it as a caption. Every `{marked}` word starts the next flow at the moment it is spoken, so give exactly one flow for each mark, in the same order. It ends when the voice and all its flows are done; gap is the silence after it. A flow without a mark may be given when the sentence has no marks: it starts with the sentence. Movement that should outlast the sentence goes into `stage.run(...)`.

```
stage.chapter('Pressure')                    the start of a part; the viewer can jump to it
stage.term('Pressure', 'Force on each unit of area.', { symbol: 'p', unit: 'pascal (Pa)', tint: 'amber' })
                                             a flow: the concept card at the top left, for a new term; the next card replaces it
stage.untitle()                              a flow: removes that card; stage.clear() does it too
```

## 50cr4735, the teacher

```
stage.host.go('corner' | 'front' | 'away')   a flow. He starts in the corner by himself
stage.host.pose = 'talk' | 'ask' | 'proud'   ask when a question is open, proud when something works out
stage.host.watch(piece | { x, y } | null)    he looks at new pieces by himself; use it to direct his eyes
```

Where there is room:
- `corner`: he covers x < 320, y > 300, and the concept card covers x < 400, y < 260. The scene belongs to x 430 to 1250, and its centre is (820, 320).
- `front`: he stands large at x 760 to 1230. Only x < 720 is free: this is for the recap.
- `away`: the whole picture is free, its centre is (640, 320).

## The closing recap

```
const recap = new Recap([{ icon: '⬆️', text: 'Water **pushes up**', tint: 'cyan' }, { symbol: 'V', text: '...', tint }, ...])     3 or 4 rows of at most 5 words
```
It opens row by row with next(), and `recap.close('A last short sentence.')` writes the closing words below. It stands at the left by itself: hide everything else and send him to the front first.

# What makes this film good

1. It answers one question. Open with a situation that makes the viewer wonder, not with an announcement or a greeting. Show the title in the second or third sentence.
2. The picture explains; the voice only guides the eye. For every sentence ask: what could the viewer see here that makes it obvious? Then let exactly that happen on the word that says it. A sentence during which nothing meaningful moves is a wasted one.
3. Build the thing itself and let it work: a model that obeys the rules of the subject, whose numbers change before the viewer's eyes. Choose by subject:
   - nature and technology: a Drawing, Particles, Streams, forces as Arrows, a Graph that grows while the model runs
   - space, molecules, solids, machines and everything whose depth matters: a Space; let the viewer walk around it while something happens in it
   - mathematics: shapes made with Path that move, split and morph, Cells, a Graph, a Formula whose symbols come from the picture
   - programming: Code whose lines light up while Boxes, Cells or a Table show what happens in memory
   - languages: a scene with Bubbles, a Phrase whose words change form
   - history and society: a Timeline, a map drawn with Path, Icons that travel, Bars with real figures
   - skills and habits: the situation played out with Icons and Bubbles, before and after, Steps
   Lists and plates with text are for summing up, not for explaining.
4. Change one thing at a time and show what follows from it.
5. Carry the main object through the film: move it, zoom into it, transform it. When the subject changes, clear the stage first. At most about five things are visible at once, and nothing overlaps.
6. Words in the picture are names, numbers and short labels of one to four words. Never write the sentence that is being spoken: the caption already shows it.
7. Every idea keeps one tint from beginning to end.
8. Once, near the end, put a question or a small problem to the viewer: pose 'ask', about 1.5 seconds of silence (gap), then the answer worked out in the picture.
9. Finish with the recap.

The narration is natural speech in short sentences of 6 to 20 words, one thought each. Write everything as it is said: no symbols, no abbreviations a voice would stumble over, no markup, no emoji. Explain a term with something familiar before naming it.

The code is compact and exact: helper functions for what repeats, pieces created before the sentence that shows them, positions worked out so that nothing overlaps. Comments are not needed.

# A complete film as an example

It shows how the parts work together. Take its craft, not its subject, its scenes or its order.

```
