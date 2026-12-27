# A calmer interface

## Why

Margin works well, but a first-time user meets too many controls at once: five
pickers before a PDF is even open, nearly 30 controls after one highlight, and
up to ten things to press when the kind is chosen after highlighting. A student
should get from opening a PDF to a first explanation without studying the
controls.

## Goals

- A control is on screen only when it does something.
- No feature is removed, and no saved setting, key or note changes.

**Not goals:** new features, new colours or a new look, changes to prompts.
**Would be a failure:** something an existing user relies on can't be found.

## Design

**First screen.** The side panel and its Hide/Show button are absent until a PDF
opens. Then the panel opens as it does today (open on wide screens unless the
user closed it; closed on narrow ones).

**Top bar.** Open PDF, −, zoom percentage, +, page, Draw a box, Hide panel,
Settings. Clicking the percentage fits the width, replacing the Fit width button.

**Pickers at the top of the panel.** Shown by this table:

| Settings | Explain as | Summary length and type | Code |
|-|-|-|-|
| "Choose the kind after each highlight" on | hidden | hidden | hidden |
| off, kind is Summary | shown | shown, unless "Choose the type and length after each highlight" is on | hidden |
| off, kind is "Test it in…" | shown | hidden | shown |
| off, any other kind | shown | hidden | hidden |

A change here also changes the highlight or box just made, until the reader clicks
elsewhere in the PDF (added 2026-12-27, asked for by the owner).

They follow a change in Settings at once. "Write in" leaves the panel; it stays
in Settings, as do summary length, summary type and code language.

**Choosing the kind after a highlight.** Three choices first: Intuition, Define
the terms, Why is this step true. A "More…" button reveals the other five in
place. The box for your own note and the × stay.

**Panel "More" menu.** Make flashcards, Note on this page, Export notes (only
when there are notes, as now). It closes after a choice, on Escape, and on a
click elsewhere.

**Each answer.** Ask a follow-up and Think harder stay as buttons, as do Shorter,
Longer and Other type for summaries. Try again and Delete explanation move into a
"More…" menu. Try again stays a button when the answer was cut off or its maths
came out unformatted, because the message there tells the reader to press it.

**Settings.** On show: provider and key, Explain it for, Teaching style. The rest
goes under a closed "More settings" fold, with Testing inside it. A failed answer
that sends the reader to the model list opens the fold.

## Approaches

1. **Show controls only when relevant (chosen).** Nothing is lost; a few things
   take one more click.
2. **A simple/advanced switch.** One more option, and two interfaces to test.
3. **Remove rarely used features.** Calmest, but takes away working features.

## Constraints

No new libraries or build step. Works in Chrome and Safari, light and dark, with
keyboard and touch. Served files are stamped with `node tools/stamp.mjs`.

## My calls, not discussed

- Which three kinds come first.
- Try again staying visible on a cut-off or badly formatted answer.
