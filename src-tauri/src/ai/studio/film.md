# The film

The program is one generator function, `function* film(stage) { ... }`. The app runs it, draws every frame and speaks the narration.

## The look

Every film stands on the same calm navy background, with white texts; only a World brings its own sky. The first line of the program, above the generator function, gives it what suits its subject:
```
theme({ accent: 'green', letters: 'book' })
```
accent is the colour of the title line, the caption and the pieces without a tint: a tint or any CSS colour. letters is 'plain', or 'book' for history, literature, languages, philosophy and art. Always call theme, `theme({})` at the least.

The film looks like a carefully drawn animation, not like slides:
- It happens in a real place when the subject has one: a backdrop of two to five layers of scenery. Abstract parts (numbers, formulas, code) stand on the plain background: stage.backdrop(null).
- What the lesson is about is drawn: a Figure of 5 to 15 shapes with materials, details and moving parts, 200 to 450 wide, in its natural colours. People are a Person. An emoji is only a small sign, in a recap, a Box or a label; never the ship, the heart or the volcano itself.
- There is depth: something behind, the thing itself, something in front of it (Water, a railing, a label).
- Everything that happens has a consequence one can see: what falls makes a splash or dust, what burns smokes, what hits sparks, what floats sways, what is heated changes its colour. Use stage.burst, sway, morph and glow for it.
- The camera takes part: stage.look comes closer to what matters (zoom 1.1 to 1.6) two or three times in the film and goes home again.
- Forces, speeds and amounts are seen at the thing itself: a Force whose length is its value, a vessel that fills, a colour that changes.

## Narration

```
stage.say('The pump {pushes}, and the blood {flows}.', flow1, flow2, { gap: 0.35 })
```
A flow: the voice reads the sentence and the app shows it as a caption. Every `{marked}` word starts the next flow at the moment it is spoken, so give exactly one flow for each mark, in the same order. It ends when the voice and all its flows are done; gap is the silence after it. A flow without a mark may be given when the sentence has no marks: it starts with the sentence. Movement that should outlast the sentence goes into `stage.run(...)`.

Words that have to be said in another language than the lesson's, as in a language lesson, are written `[code: words]` with the two-letter code of their language: `stage.say('She has waited for an hour, so she says: [en: I {have been waiting}.]', flow)`. Another voice, one that speaks that language, reads them; the caption shows the words without the brackets. Mark whole phrases or sentences and put them where a speaker pauses: after a colon or at the end of a sentence. Never join a suffix or an apostrophe to them. Everyday loanwords and names are not marked. When the viewer should repeat something, leave a gap of about 2 seconds after it.

```
stage.chapter('Pressure')                    the start of a part; the viewer can jump to it
stage.term('Pressure', 'Force on each unit of area.', { symbol: 'p', unit: 'pascal (Pa)', tint: 'amber' })
                                             a flow: the concept card at the top left, for a new term; the next card replaces it. It covers x < 400, y < 260
stage.untitle()                              a flow: removes that card; stage.clear() does it too
```

## 50cr4735, the teacher

```
stage.host.go('corner' | 'front' | 'away')   a flow. He is not in the picture until you call him
stage.host.pose = 'talk' | 'ask' | 'proud'   ask when a question is open, proud when something works out
stage.host.watch(piece | { x, y } | null)    he looks at new pieces by himself; use it to direct his eyes
```

He looks out of a round window. Call him when a person helps: to ask the viewer a question, to react, to close the film. While the picture explains, the whole frame belongs to the picture.

Where there is room:
- `away`: the whole picture is free, its centre is (640, 320).
- `corner`: he covers x < 290, y > 360. The scene belongs to x 430 to 1250, and its centre is (820, 320).
- `front`: he stands large at x 760 to 1230. Only x < 720 is free.

## The closing recap

```
const recap = new Recap([{ icon: '⬆️', text: 'Water **pushes up**', tint: 'cyan' }, { symbol: 'V', text: '...', tint }, ...])     3 or 4 rows of at most 5 words
```
It opens row by row with next(), and `recap.close('A last short sentence.')` writes the closing words below. Hide everything else first. It stands in the middle, or at the left when he is at the front.

# What makes this film good

1. It answers one question. Open with a situation that makes the viewer wonder, not with an announcement or a greeting. Show the title in the second or third sentence.
2. The picture explains; the voice only guides the eye. For every sentence ask: what could the viewer see here that makes it obvious? Then let exactly that happen on the word that says it. A sentence during which nothing meaningful moves is a wasted one.
3. Look and scene belong to the subject: a viewer who sees one frame without sound can tell what the lesson is about. A tint is for what has to stand out. Plates and frames are rare.
4. Build the thing itself and let it work: a model that obeys the rules of the subject, whose numbers change before the viewer's eyes. Choose by subject:
   - nature and technology: Figures with moving parts, each Force at its place, Water, Particles, Streams, a Graph that grows while the model runs
   - space, molecules, solids, machines and everything whose depth matters: a Space; let the viewer walk around it while something happens in it
   - mathematics: shapes made with Path that move, split and morph, Cells, a Graph, a Formula whose symbols come from the picture
   - programming: Code whose lines light up while Boxes, Cells or a Table show what happens in memory
   - languages: two Persons in a place, with Bubbles, doing what is being said; a Phrase whose words change form
   - history and society: the place and its people, buildings and machines as Figures, a map drawn with Path on which something travels, a Timeline, Bars with real figures
   - a place or an event that should feel real, seen as if one stood there: a World with people, filmed in shots
   - skills and habits: the situation played out by a Person in a room, before and after; Steps only to sum up
   Lists and plates with text are for summing up, not for explaining.
5. Change one thing at a time and show what follows from it.
6. Carry the main object through the film: move it, zoom into it, transform it. When the subject changes, clear the stage first. At most about five things are visible at once, and nothing overlaps.
7. Words in the picture are names, numbers and short labels of one to four words. Never write the sentence that is being spoken: the caption already shows it.
8. Every idea keeps one tint from beginning to end.
9. Once, near the end, put a question or a small problem to the viewer: pose 'ask', about 1.5 seconds of silence (gap), then the answer worked out in the picture.
10. Finish with the recap.

The narration is natural speech in short sentences of 6 to 20 words, one thought each. Write everything as it is said: no symbols, no abbreviations a voice would stumble over, no markup, no emoji. Explain a term with something familiar before naming it.

The code is compact and exact, about 8 to 12 thousand characters: helper functions for what repeats, pieces created before the sentence that shows them, positions worked out so that nothing overlaps. Comments are not needed.

# A complete film as an example

It shows how the parts work together. Take its craft, not its subject, its scenes or its order.

```
