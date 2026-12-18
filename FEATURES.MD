# Ideas for Margin

Claude's suggestions, 2026-12-18, from reading the code at `31d63bd`. Nothing here is started. Each idea is marked **Feature** (something a reader sees) or **Internal** (changes how the code is built or checked, and nothing on screen).

The ground rules in CLAUDE.md still hold: no build step, no package manager, no framework, no server.

Order is my recommended order, not a ranking of importance.

## 1. Automated tests for the tricky code (Internal)

**What:** a small `tests/` suite run with `node --test`, which ships with Node. Node is already needed for `tools/stamp.mjs`, so this adds nothing to install and nothing the app loads.

**Why:** the code most likely to break quietly is pure logic that can be tested without a browser:
- `mergeNote` in `js/notes.js` (two tabs changing one note)
- the reply parsers in `js/prompt.js`: `readCheck`, `readFork`, `stripRung`, `splitTitle`, `cleanName`, `chatTurns`
- the heading, result and equation patterns in `js/doctext.js`
- each provider's `classify` (these are not exported yet)

Today everything is checked by hand in three browsers. Bugs 53 and 54 in BUG_FIXES.MD are the kind of thing this would catch.

**Cost:** small. Export a few functions, then write the tests.

**Status:** started 2026-12-18. `sh tests/run.sh` runs about 120 tests plus the voice and stamp checks. Covered: provider error classification, streaming and the chat-completions path, the reply parsers and prompt builder, note merging, document indexing and context, reading batches, `tidyReply`/`splitCode`, a parse-and-link check of every module, and the page's element ids. Not covered, because they need a browser or IndexedDB: `store.js`, `app.js`, the sidebar and chat views, the viewer and box select. Next here: `mock.js`, and moving `store.js`'s logic so it can be tested.

## 2. Wait and retry on per-minute limits (Feature)

**What:** when a provider says "too many requests this minute", show a short countdown and retry once automatically, instead of an error.

**Why:** only multi-page reading does this now (`waitingForLimit` in `js/reading.js`). On Groq's free plan (8,000 tokens a minute) an ordinary highlight fails with "wait a minute and try again", and free tiers are the main audience.

**Cost:** small. The helper exists; it needs to wrap ordinary requests and show the wait on the card.

## 3. Clickable citations in answers (Feature)

**What:** when an answer or the highlighted text mentions "Lemma 2.2" or "(3.1)", make it a link that scrolls to that statement in the PDF, with a hover preview of it.

**Why:** `doctext.js` already finds these and where they are, so the hard part exists. Following a reference back and forth is the most common thing a STEM reader does by hand.

**Cost:** medium. Matching the references in rendered text, and a jump to a line's position, which `showPassage` already does for notes.

## 4. A notes library across PDFs (Feature)

**What:** a "My notes" view listing every note from every PDF opened in this browser, with search, and an export people would use (for example flashcards, or a printable study sheet).

**Why:** notes are stored per document, so you cannot search everything you have asked, and the Markdown export is already noted as weak in ROADMAP.md.

**Cost:** medium to large. The storage is there (the `notes` store has an index by document); it needs a view, search and a new export design.

## 5. Time out a stalled answer (Feature)

**What:** if no text has arrived for about 30 seconds, stop the request and show the existing "couldn't reach" message with Try again.

**Why:** Stop is offered after 10 s, but nothing ends a request that has hung. The `?mock=hang` and `?mock=stuck` switches already simulate this.

**Cost:** small, in `js/sse.js` / `js/chat.js` and the `anthropic.js` and `gemini.js` readers.

## 6. Password-protected PDFs (Feature)

**What:** ask for the password and open the file, instead of "can't be opened here yet".

**Why:** textbooks and papers from a library or publisher are often locked. PDF.js supports a password callback; `js/viewer.js` currently cancels it.

**Cost:** small to medium: a prompt, and a retry on a wrong password.

## 7. Split `js/app.js` (Internal)

**What:** move the Hints feature (check, fork, hint ladder, about 600 lines) and note saving and merging into their own modules.

**Why:** `app.js` is about 2,575 lines. Everything is wired through one scope, so a change in one feature is hard to check against the others.

**Cost:** medium, and risky without idea 1 first, which is why it comes after it.

## Not yet worked out

Worth discussing, but I have not looked into them enough to size them:
- **A model running on your own computer** (such as Ollama), for people who do not want their text sent anywhere. It needs the provider to allow calls from the browser, which has to be checked against its current docs first.
- **Showing what each request cost** on paid providers, and how many requests saved answers spared.
- **Pinning a page** (for example the notation section) so it is always sent as context in a long document. Long documents now send only the nearby section.
