# Known bugs not yet fixed

As of 2026-12-28. Fixed bugs are not listed; new ones are numbered from 85. None is known at present.

## Suspected, needing a real account

| # | Suspected bug | To confirm | Where |
|-|-|-|-|
| 50 | Hints on Groq may fail on longer problems: the hidden solution has 900 output tokens, including reasoning, and fails if cut off | A long problem with a Groq key. Deferred until then | `js/providers/groq.js` |
| 51 | OpenRouter sign-in fails unless OpenRouter returns `state`, which its documentation was not found to promise. Fixed in `2c0b748` (a missing state is accepted); remove once confirmed | One real sign-in | `js/providers/openrouter.js` |

## Known limitations of the fixes so far

These follow from the fixes or were accepted with them.

- Answers cached while truncated, before the fix for 21, are still served as complete.
- Notes whose key was changed by "Try again", before the fix for 24, are still not recognised as duplicates.
- A tab still running an older version can overwrite newer changes until it is reloaded.
- When two tabs give different answers for one explanation, only one is kept: the one with a chat, otherwise the last saved.
- "Delete all" pressed in a tab still running a version from before 2026-12-27 leaves the list of recent PDFs and their copies. Reload that tab first, or press it again in a new one.
- A chat cleared in one tab comes back if another tab added to it meanwhile.
- A note deleted in one tab comes back if another tab was still working on it.
- Deleting a note in one tab discards an unsent question typed on it in another.
- A cut-off retry is discarded when the answer it would replace is better, although the request was paid for.
- The fix for 21 (replies without a proper ending) has been tested with simulated replies only.
- Real Safari and touch input have not been tested. Dark mode has barely been tested.
- Notes saved before the fix for 25 keep their old position, so a note across pages still has its marker at the top of its first page.
- Highlights saved before the page-size fix of 2026-12-27 keep a position that is a little low (by up to 18 pixels as it was on screen, most at the foot of a page), so their marker, and the picture taken again for Try again, Think harder or a follow-up, are off by that much. Deleting the note and highlighting the lines again puts the position right; the saved answer then comes back, so press Try again for a new one. Drawn boxes were not affected.
- A box over a figure or a scan still asks the model to say what it sees. In tests with Claude Haiku (2026-12-27), 2 of 46 replies about plain text sent that way still remarked that it was only text, so a scan may show this now and then. Boxes over a PDF's own text are no longer sent those rules (0 of 28). Other small models have not been tested. Remarks already saved in notes stay until Try again.
- The fix for 26 needs each column's lines stored as separate lines. In a PDF whose text runs across both columns row by row, a box is placed as before.
- The fix for 46 has been tested with a simulated reply only.
- The 30 s limit on the naming request (29) and the fix for 44 have not been tested: practice names arrive at once and are never cut off.
- The fix for 27 still takes an introduction line that looks exactly like a statement, such as "Theorem 2 (informal). …", as the statement.
- In the maths typing box, a `\text{…}` or `\operatorname{…}` formula is not typeset until its closing `}` is typed. A possible improvement is to show the strip above the box with the missing `}` added.
- Words typed in your own notes, on a flashcard or as a note's name, in the last second before a page is reloaded or closed come back when that PDF is opened again, not before.
- Opening the fold of an explanation that failed or was stopped asks for it again at once.
- If the browser's storage stays full, offline use stays on the version kept before.
- "see [12], Theorem 3.2" and "(Rudin 1976, Theorem 3.2)" are still taken as this document's Theorem 3.2, as is "Theorem 3.2" when the highlight stops before "of [12]".
- `\ref` and `\eqref` inside maths are shown in red.
- A flashcards section that always runs out of room is cut off again when it is redone: it is not split smaller.
- Cards made again are matched with the ones kept only when the question is the same, so a kept card and a new one can overlap.
- When storage is already full, each run of "Make flashcards" sends one request before it finds out and stops.
- A highlight begun or ended in the blank beside a line takes in the words next to it in Chrome and Edge only, where they were lost. Firefox and Safari are left to do it their own way, which has not been checked.
- A highlight begun on a link in the PDF does not scroll the page when it is dragged past the edge.
- Where scroll bars take up room, a strip as wide as one is kept clear beside the PDF even when there is nothing to scroll. Without it a PDF of one page could flicker between two sizes.
- In exported notes, a `$` in a note's name is left as it is, as names may hold maths. A name with two prices in it may be shown as a formula.
- The fixes of 2026-12-27 and 2026-12-28 have been tested in headless Chrome with practice or simulated replies only: not in Safari, by touch, or with a real provider.
- In a note saved before 2026-12-27 whose cards ask the same question twice, the second card was never shown. It now appears in Saved, even if the first was removed.
