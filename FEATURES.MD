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

## 7. Split `js/app.js` (Internal): done

Hints (`hints.js`, `hintstate.js`), note saving and merging (`persistence.js`, `notemodel.js`), the job queue (`jobs.js`) and reply helpers (`replyutil.js`) are out of `app.js`, which went from about 2,575 to about 1,700 lines. The moved code is unchanged apart from how it is wired in. Hints and Check my working were confirmed in a real browser.

Optional further splits, not part of the idea: the picture dialog and zoom, selection reading, drag-and-drop, and `restoreNotes`/`restoreCard`.

Still to confirm by hand: deleting a note, and two tabs open on the same PDF (these go through `persistence.js`).

## 8. Typed working with a maths keypad (Feature): built, being tried

Under Hints, the follow-up box is now a plain text box where maths goes between dollar signs (`js/composer.js`), so typing, selecting and Ctrl+Z are the browser's own. The maths you have written is typeset underneath as you type. Typing `$` opens a pair and puts you between them; typing `$` again steps out. Text and Maths buttons show which you are in and switch. A Maths keypad (`js/keyboard.js`: tabs 123, f(x), Sets & logic, αβγ) inserts LaTeX at the caret, wrapping it in `$…$` when you are in text; Tab jumps to the next empty `{}`. Enter starts a new line; Ctrl+Enter sends the box as a question; "Check my working" marks it, with or without pictures, so it works with providers that cannot read pictures.

An earlier version put MathLive maths fields inside the text. They could not be made to show their contents or to flow with the text, so MathLive was removed.

**Possible next step:** show each finished `$…$` typeset in place, and as source only while the caret is in it (as Obsidian does), instead of underneath.

**Later:** the reader's own shortcuts (for example `x/y` becomes `\\frac{x}{y}`), kept in `localStorage`. Not wanted: automatic calculation (typing `sqrt(4)=` and getting `2`).

## 9. Summary length (Feature): built, being tried

A Summary is no longer capped at five sentences. It has four lengths: **One line**, **Short** (what Summary always was, and still the default), **Medium** (one paragraph, about 12% of the lines, 60 to 200 words) and **Detailed** (about 25%, 120 to 500 words, in short paragraphs). The numbers come from the size of the lines (pages read in parts count about 600 words each) and are kept well under the original; 500 words is as much as a free model can write. The length for new summaries is chosen at the top of the panel, under "Explain as", for each highlight, and in Settings › Explanations › Summary length (the two are one setting), and a setting, "Choose the length of a summary after each highlight" (like choosing the kind), makes a Summary wait for a click on One line, Short, Medium or Detailed instead (after the kind, if that is also chosen after each highlight; a summary added from a note's menu uses the panel's length), and each summary has **Shorter** and **Longer** buttons that ask again one step away (an answer already seen is not paid for twice; the buttons are not shown once there is a chat about the summary, as for Try again). The length is kept with the note and shown under the answer.

**Summary types** (the layout, apart from the length): Paragraph (the default, as before), **Key points**, **Headline, then detail**, **Follows the structure**, **Revision card** (definitions, results with their conditions, key step, what to watch for) and **Argument map** (claim, because, but). Chosen at the top of the panel under "Summary type", in Settings, with the length when choosing after each highlight, and on a card with **Other type…**. Not every type fits every length: a layout of several parts has nothing to show in one sentence. Paragraph fits all four lengths; Key points and Headline need at least Short; Follows the structure, Revision card and Argument map need at least Medium. Once a type is chosen, the lengths it cannot be written at are greyed out in the lists (the panel, Settings and the choose-after-highlight menu), and choosing a type raises a length that is too short for it. Asked for at less some other way (an old setting, Other type… on a short card), a type is written at its shortest and the card says so; Shorter is not offered below it. Bullets ("- point", two or more in a row) are drawn as a list in any answer. The numbers are in `SUMMARY_TYPES` (`min`) in `prompt.js`. Each item is a paragraph of its own in the reply, since a single line break is shown as a space.

**Other: describe it yourself** is the last summary type. The reader writes how they want it ("three bullet points, each under ten words", "a question and its answer, like a flashcard"), up to 300 characters, and the model follows every part, in order. It is written in Settings, under Summary type, in a box that appears when Other is chosen there, and kept (even while another type is chosen). With a description in Settings, Other is used as it is. With none, a summary of type Other waits for a click, as when choosing after each highlight, and the menu has a box for the description for that highlight only. No length is greyed out for Other, and its description decides the layout while the length sets the size. The description is kept with each summary, so Shorter, Longer and Try again keep using it. On a card, Other type… › Other uses the description in Settings, and with none asks for one in the panel, as does a summary added from a note's menu. Settings is for those who want the same description every time.

**Next:** the card's look (lists, labels), which the visual work will change.

## 10. Flashcards (Feature): first version built, being tried

**Flashcards** is a kind of explanation: highlight or box some lines and the model sorts them into topics and writes conceptual questions with answers, choosing how many the material needs (a model with short replies is told it has room for about 6). The note shows one card at a time, with Turn over, Back and Next (arrow keys and Space work). Cards are saved with the note and exported as Markdown. There is no follow-up chat.

**Later:**
- **Review and Saved decks:** they hold the cards of the open PDF only. Removed cards are kept with their note and can be brought back; Got it and Again are saved, and Restart clears them. A card is edited by clicking its words, and can be given a note to yourself, shown with its answer. A deck across all PDFs is not wanted.
- **Whole-PDF flashcards: built, being tried.** Make flashcards, in the header, asks for a page range and says how many requests it will take. The pages go in sections of up to four, each becoming a note named after its heading. Stopping keeps the finished sections, and running it again does only the pages without cards.
- **Three tabs: built, being tried.** Notes (explanations, and typed notes later), Review (new cards: Save, Remove, Save all) and Saved (Again, Got it, Shuffle, Unsave). Review and Saved are hidden when empty, and cards that have been made are not listed in Notes. The model chooses how many cards to make.
- **Type your own answer** and have it marked, as an option, along the lines of Hints.
- "Got it / Again", example questions, editing or deleting a card, Anki export.
- The card's look, with the reader's layout in general.

## 11. Your own notes (Feature): first version built, being tried

A box under the choices for a new highlight, and on every note, for your own words; and **+ Note on this page**, for a note with nothing highlighted. Maths renders as you type. It saves itself, is included in Export notes and is never sent to a provider. Later: grouping notes, by the PDF's sections to begin with.

## Not yet worked out

Worth discussing, but I have not looked into them enough to size them:
- **A model running on your own computer** (such as Ollama), for people who do not want their text sent anywhere. It needs the provider to allow calls from the browser, which has to be checked against its current docs first.
- **Showing what each request cost** on paid providers, and how many requests saved answers spared.
- **Pinning a page** (for example the notation section) so it is always sent as context in a long document. Long documents now send only the nearby section.
