# Sample without a key: implementation plan

**Goal:** A visitor with no key opens the sample, highlights almost anything, and at once sees an explanation that is
plainly labelled as recorded.

**Architecture:** The 33 recordings are data in `js/sampleanswers.js`, loaded only when the sample opens. `js/sample.js`
is pure: which recorded place a highlight falls on, and the words of the label. `js/sampleguide.js` is a factory, like
`hints.js`, that answers from them in `ask()` where a missing key would otherwise be reported, and offers the starters.

**Spec:** [section 3 of the design](../specs/2026-12-27-look-recent-pdfs-sample-design.md). **Recordings:**
[2026-12-27-sample-recordings.json](../specs/2026-12-27-sample-recordings.json).

## Global constraints

- No build step, server or new library. Stamp after every change to a served file. All colours at the top of the CSS.
- A recorded answer is never shown, saved or exported without its label, and never replaces a live answer.
- Nothing the reader has written is ever discarded.
- The recordings are kept word for word.

## Review focus

1. The recordings are still loading, or never load: `ask()` waits; if they fail, today's no-key message.
2. A live answer, then the key is removed, then Think harder, Try again or Longer: the live answer is left alone.
3. Words typed on a card that is offering a choice of ideas: kept as a note.
4. A key saved after the window was closed: the cards must still learn of it.
5. A request for a live answer that fails: the recorded text comes back with its label, and one way to try again.

### Task 1: the places and the label (`js/sample.js`, `js/sampleanswers.js`, `tests/sample.test.mjs`)

- `placesFor(selection, places) -> { place, under }`: `place` has more than half of what is covered, else null;
  `under` is every place touched, in reading order. Positions only, so the wording of the PDF's text does not matter.
- `recordingOf(place, mode) -> { title, body }`; `recordedAs(place, selection) -> { by, on, place, about? }`;
  `recordedNote(k, { settings }) -> string`; `selectionOf(place) -> selection`; `loadRecordings() -> Promise<module|null>`.
- Tests: digest equals the file; data equals the JSON; every place finds itself; two halves of different places give a
  choice; a loose box round equation (1) finds `convolution`; margins, the gap between lines and the licence line find
  nothing; duplicated rectangles do not tip the balance; voice words, KaTeX, stray marks; label wording.

### Task 2: the label goes with the text (`notemodel.js`, `notes.js`, `persistence.js`, `sidebar.js`, `css`)

- `recorded` is kept by `kindFrom` and `recordOf`. Export gives the label in place of provider and model.
- `section.setText(text, label = "")` shows the label under the text and takes it away when other text is shown, so no
  path can show the one without the other. `setMessage(message, detail, { calm })`.
- The browser is asked to keep storage (`askToKeep`) only for a note with a live answer or the reader's own words.

### Task 3: answering (`js/sampleguide.js`, `js/app.js`)

- `createSampleGuide(ctx) -> { opened, answer(entry, mode), ready(entry), actions(k), drop, refresh, label(k) }`.
- `ask()`: `if (needs a key && no answer yet && !deep && !bulk && await sampleGuide.answer(entry, mode)) return;`
- `kindActions()`: recorded without a key: "Get a free key", Delete. With one: "Get a live answer" instead of Try again.
- `noteActions()`: without a key in the sample, only the kinds that are ready.

### Task 4: the start screen and the key window (`index.html`, `js/welcome.js`, `js/recentview.js`)

- Without a key: "Try it now, with no key", the key steps, "Open your own PDF". With one: as before.
- `welcome.openSetup()` moves the one set of steps into `#keyDialog` and back. `onKey()` after every key saved.

### Task 5: check and write up

- `sh tests/run.sh`; headless Chrome at the plain address with no key (light, dark, phone, keyboard, reload, slow and
  failed recordings, key added, live answer failing); README, ROADMAP 118, CONTRIBUTING, CLAUDE.md; stamp; commit.
