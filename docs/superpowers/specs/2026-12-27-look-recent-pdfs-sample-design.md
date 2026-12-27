# New colours, recent PDFs, and a sample that needs no key

Date: 2026-12-27. Status: approved by the owner on 2026-12-27. Built in the order below.

These are three separate pieces of work. They are built, checked and committed one at a time, in this order:
colours, recent PDFs, sample. The bug fixes already in the working copy are committed first, on their own.

## Why

- **Colours.** The page numbers in dark mode are hard to read, the greys are too close together to tell the
  panels apart, and a few controls use white text on pale blue.
- **Recent PDFs.** Every visit starts with finding the file again and scrolling back to the right page.
- **Sample.** A new visitor is asked for a key before they have seen one explanation.

The owner's two rules apply to all of it: easy to use, and useful. No feature may ask for set-up first.

## What was chosen

| Question | Choice | Not chosen, and why |
|-|-|-|
| Palette | **C, Petrol and slate** | A (one blue family, closest to today); B (quiet greys with highlighter yellow) |
| What to remember about a PDF | **A copy in the browser, on by default** | Name and page only: more private, but the file has to be found each time |
| Where the sample's explanations come from | **Claude Haiku's own replies to the exact prompts Margin sends, kept word for word** | Written by hand: easier to polish, but not what a reader would really get |

## 1. Colours

### The palette

| Token | Light | Dark |
|-|-|-|
| `--bg` | `#dee4e5` | `#141c1d` |
| `--panel` | `#ffffff` | `#222c2e` |
| `--panel-2` | `#eff3f3` | `#1b2425` |
| `--hover` | `#e1eaeb` | `#2f3c3f` |
| `--ink` | `#182427` | `#e2eae9` |
| `--muted` | `#45565a` | `#a6b4b6` |
| `--line` | `#bfcacb` | `#3f4d50` |
| `--line-strong` | `#718284` | `#78898c` |
| `--accent` | `#025b63` | `#4a9fa9` |
| `--accent-hover` | `#00464d` | `#66b6c0` |
| `--accent-ink` | `#ffffff` | `#021215` |
| `--accent-soft` | `rgba(2, 91, 99, 0.12)` | `rgba(74, 159, 169, 0.2)` |
| `--danger` | `#9b1e25` | `#f4928c` |
| `--ok` | `#2c6b27` | `#90d089` |
| `--partly` | `#7e4f04` | `#e6ba65` |
| `--note-bg` | `#f8efbd` | `#37331d` |
| `--note-line` | `#c4ab49` | `#786d38` |
| `--note-ink` | `#3a3208` | `#eee5c0` |
| `--flash` | `rgba(255, 208, 20, 0.45)` | the same |
| `--overlay` | `rgba(255, 255, 255, 0.9)` | `rgba(20, 28, 29, 0.94)` |
| `--backdrop` | `rgba(16, 24, 25, 0.42)` | `rgba(4, 9, 10, 0.62)` |
| `--shadow` | `rgba(16, 32, 35, 0.2)` | `rgba(0, 0, 0, 0.5)` |
| `--shadow-strong` | `rgba(16, 32, 35, 0.26)` | `rgba(0, 0, 0, 0.6)` |

Markers on the paper are the same in both modes: `--marker-bg: #025b63`, `--marker-ink: #ffffff`. Every text pair
meets 4.5:1. `--line-strong` was moved slightly from the version on the comparison page, so that control edges meet
3:1 on every surface, including the start screen and under the pointer (lowest 3.12:1 light, 3.13:1 dark). The tightest
text pair is the accent on a dark panel, 4.65:1, so neither of those two may change without measuring again.

### Faults fixed with it

- The strip of page thumbnails gets a solid background and ordinary text. The current page uses `--accent`.
- The chosen composer buttons and a pressed maths key use `--accent-ink`, not white.
- Links get a colour rule, so the key-page links stop showing the browser's own blue.
- The outline while drawing a box uses `--marker-bg`, because it is always drawn on white paper.
- Selected text in the PDF is tinted petrol. If Safari ignores this, the system colour is acceptable.
- The box for the reader's own note is inset 12 px, like the rest of its card.
- Text fields, lists and plain buttons use `--line-strong` for their edges.
- The page's shadow sits on the paper's edge, not 9 px outside it.
- The "describe it yourself" box in Settings shows only when that summary type is chosen.
- Lists, folds, tabs and the note arrow get the same focus ring as buttons.
- No rule below the top block names a colour. A test checks this.

### The icon

The same drawing with petrol in place of blue (`#025b63`), in `icons/icon.svg` and the three PNG sizes. The yellow
line stays. `theme_color` and `background_color` in the manifest and the colour lines in `index.html` change with it.
People who installed the app may see the old icon for a while.

## 2. Pick up where you left off

### What the reader sees

- **First visit:** no list and no empty space for one.
- **Later visits:** "Pick up where you left off" above the other buttons, with up to five PDFs, newest first, and
  "Show 3 more" when there are more. Each row has the name, "Page 12 of 48 · 5 notes · opened 3 Dec", and a ×.
- **Clicking a row** opens that PDF at the same page, place and zoom, with its notes. Nothing reopens by itself.
- **However the file is opened** (the list, Open PDF, or dropping it on the page), it returns to its place.
- **×** removes the row and the copy straight away. The row turns into the message, with Undo in it: "Removed
  “Lecture 7” from this list and deleted this browser's copy. Its 5 notes are still saved here."
- **In the toolbar,** Open PDF stays one click. A small arrow beside it lists the other recent PDFs.
- **Large PDFs** (over 100 MB) are listed without a copy: "you will be asked for the file". If the file then chosen
  is a different one, Margin says so: "This is not the same file as before, so it starts at page 1. Your notes are
  still with the earlier file."
- **Settings › More settings › While reading:** "Keep the PDFs I open, so I can pick up where I left off", ticked by
  default. Turning it off removes the list and the copies at once. Notes are kept.
- **"Delete all"** in Privacy also deletes the list and the copies, and says how many PDFs that is.
- **Privacy wording** says plainly that names of recent PDFs show as soon as the page opens, and that anyone using
  the browser could open the copies.

### How it works

- Copies are kept in Cache Storage, in a cache called `margin-pdfs`, under `/margin-pdfs/<digest>` from the root of
  the site, so moving Margin to another folder does not lose them. The service worker must not clear this cache.
- The list and each PDF's place are in localStorage, one item per PDF, so two tabs cannot overwrite each other's.
- Limits: 10 PDFs listed, 100 MB a copy, 300 MB in all. The copy opened longest ago goes first.
- **Notes come first.** If a note cannot be saved because storage is full, copies are dropped and the save is tried
  once more. "Delete all" pressed in between must still win.
- The place stored is PDF.js's own location, for the scroll, and the toolbar's page number, for the words on the row.
  It is not saved until the first positioning has settled.
- "Delete all" clears the copies whether or not the notes could be deleted, and names whatever is left.
- Undo is withdrawn when "Delete all" is pressed or the setting is turned off, in this tab or another.
- A PDF is listed only after it has been shown, so a damaged or locked one never is.
- The place is restored in `openFile()`, by the file's digest, so every way of opening a file behaves the same.
- Saving a place only updates a PDF that is listed; it never adds one. So a PDF still open when it is removed, when
  "Delete all" is pressed or when the setting is turned off is not listed again until it is next opened, or Undo.
- The sample PDF is listed like any other, but without a copy, because Margin already has the file.

## 3. A sample that needs no key

### What the reader sees

- **Start screen without a key:** "Try it now, with no key" with only the sample button under it, then the steps for a
  free key, then "Open your own PDF" with "You can read any PDF without a key. Explanations of it need one."
- **In the sample:** highlighting almost any sentence, or boxing an equation or the figure, shows its explanation at
  once. There is no pretend "Thinking". Three buttons offer a place to start.
- **The label under each one:** "Recorded from Claude Haiku 5.5 on 27 December 2026, not a live answer". If the
  highlight is not exactly the lines it was recorded for, it adds which lines it explains. If the reader has changed
  the language, reader level or style, it also adds "Your language, level and style settings apply to live answers".
- **Several ideas highlighted at once:** "This covers several ideas. Choose one:" with a button for each.
- **A kind that was not recorded** (Summary, for example): "“Summary” needs a live answer, and for that you need a
  key. These explanations are ready now:" with buttons for the ones that are.
- **A line with nothing recorded** (the title, the sample's own opening line, the licence line): "There is no
  explanation ready for this line. Try another sentence, or start with one of these:" with the three places to start.
- **Blank paper:** "Nothing was recorded for this spot. Highlight a sentence, or draw a box round an equation or the
  figure."
- **After a key is added:** every new highlight is live. Recorded explanations keep their label and gain "Get a live
  answer", "Ask a follow-up" and "Think harder".
- **On a phone** the panel stays closed at first, so the page can be seen, and opens after the lines have flashed.

### The recordings

33 replies for 20 places: Intuition for all 20, "Why is this step true" for 8, "Define the terms" for 5. Margin itself
built each request, with a real drag over the printed lines, the default reader level and the default style. They are
in [2026-12-27-sample-recordings.json](2026-12-27-sample-recordings.json) with the lines and positions they belong to.

- **Never edited.** If a reply is wrong, the same prompt is asked again and the new reply is kept.
- **Checked** for wrong maths before being shown to anyone.
- They must be recorded again if the sample PDF changes. A test compares the PDF's digest and fails first.
- A later change to the prompt wording does not make them wrong, because the label carries the date. Each one keeps the
  digest of the prompt it answered, so a difference can be reported without failing a test.
- Seven of the 33 are second takes. The first ones had a mistake in the maths, a formula that would not display or a
  stray remark. About half the final set are looser than a textbook would be, as live answers are.

### How it works

- `js/sampleanswers.js` holds the recordings, and is loaded only when the sample is opened. `js/sample.js` recognises
  the sample by its digest and finds the place. Only the parts of a highlight or box that lie on recorded lines count,
  so a loosely drawn box still finds its equation. The place with more than half of that is used; if none has, the
  choice is offered.
- The note keeps the reader's own highlight. The recorded place is stored with the answer, for the label. "Get a live
  answer", follow-ups and Think harder use the reader's highlight, as for any note.
- `ask()` uses a recording only where it would now refuse for lack of a key, and only when that kind has no answer
  yet, so a live answer is never overwritten. Try again, Think harder and bulk flashcards never use one.
- If the recordings are still loading, `ask()` waits up to 10 seconds for them. If they do not come, today's no-key
  message shows.
- A recording is marked by a `recorded` field, not by its label, and is never put in the saved-answers store.
- Choosing one of several ideas must not discard anything the reader has written on the card, its name included.
- "Get a free key" opens the existing steps in a window over the PDF, so nothing they have done is lost. If a card was
  waiting for the key, its explanation is asked for as soon as the key works. A key saved before is used, not asked for
  again.

## Not doing

- No build step, server, proxy or new library.
- Nothing reopens automatically.
- No recorded Hints, Summary, Flashcards, code or LaTeX.
- No recordings in other languages, reader levels or styles.

This would be a failure if notes were ever lost to make room for a PDF, if a recorded answer were ever passed off as a
live one, or if a first-time visitor had more to read before starting than today.

## Checks before each piece is finished

- `sh tests/run.sh`, with new tests written first for the storage limits, "Delete all" and Undo, the place matcher,
  the recordings (voice, formulas that render, no stray marks) and colours outside the top block.
- By hand with `?mock=1`, in light and dark, at desktop and phone widths, using the keyboard only. The sample is
  checked at the plain address with no key instead, because practice mode never refuses for lack of one.
- **Safari and a real phone need the owner.** They cannot be tried from here. The one that matters most is whether a
  copy kept one day still opens the next in Safari.

## Left to the builder

File layout inside `js/`, the exact spacing of rows and menus, which three places the starter buttons use, and the
wording of messages not quoted here.
