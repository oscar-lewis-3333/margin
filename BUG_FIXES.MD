# Known bugs not yet fixed

As of `65560cb` ("fixed bugs (iv)"), 2026-12-19. Bugs 1–49, 52–59 and 60–75 are fixed and are not listed (48, 52–59 await a check by hand; see below). 51 has a fix still to be confirmed.

How far each entry has been checked:

- **Reproduced**: seen in a browser test of the code in `83c2283`, in Chromium, WebKit and Firefox unless noted.
- **Audit**: reported as confirmed in the first audit (at `5476e2e`), not re-tested since.
- **Unverified**: found by reading the code, or dependent on a provider. Never reproduced.

## Smaller bugs found by reading

None left open.

## Found by reading the code on 2026-12-18

Found by reading `js/` at `31d63bd`; none reproduced in a browser. 53, 54 and 58 were reproduced by unit tests and are now fixed. The rest are unverified. I read `app.js`, `store.js`, `context.js`, `doctext.js`, `viewer.js`, `boxselect.js`, `reading.js`, `notes.js`, `settings.js`, `welcome.js`, `sw.js`, `tools/stamp.mjs` and every provider except the practice one. I only skimmed `prompt.js`, `math.js` and `chatview.js`, and did not read `sidebar.js`, `thumbs.js`, `compare.js`, `mock.js`, `index.html` or the CSS. "Not found" in those files means "not looked at".

| # | Suspected bug | How it would show | Where |
|-|-|-|-|

## Fixed, untested in Safari or by hand

- Bugs 60–75 (the maths typing box, the hint replies and maths written without dollar signs) were fixed on 2026-12-19 and checked by the owner in Chrome. Not tested in Safari: the caret and drag fixes (70, 71) depend on the browser. 72 was checked by reading the code. The `\text{…}` / `\operatorname{…}` formula is not typeset until its closing `}` is typed: this is as designed; a possible improvement is to show the strip above the box with the missing `}` added.

## Suspected, needing a real account

| # | Suspected bug | To confirm | Where |
|-|-|-|-|
| 50 | Hints on Groq may fail on longer problems: the hidden solution has 900 output tokens, including reasoning, and fails if cut off | A long problem with a Groq key. Deferred until then | `js/providers/groq.js` |
| 51 | OpenRouter sign-in fails unless OpenRouter returns `state`, which its documentation was not found to promise. Fixed in `2c0b748` (a missing state is accepted); remove once confirmed | One real sign-in | `js/providers/openrouter.js` |

## Fixed on 2026-12-18, awaiting a check by hand

| # | Fix | To check |
|-|-|-|
| 48 | After a note is first saved, `settleTwins` (`js/twins.js`) compares it with storage. Of two identical plain notes (same kinds, same requests, no chat) the earlier is kept and the other deleted, so two tabs agree without talking | Open the same PDF in two tabs, both with `?mock=slow`. Highlight the same lines in both within a few seconds and ask Intuition in each. After both answers: one note in each tab, the same one |
| 57 | `tools/stamp.mjs` writes `data-files.json` beside PDF.js (204 files: character maps, fonts, wasm, colour profiles). Five seconds after the first-visit caching, the page sends the list to the service worker, which keeps them, four at a time, unless Data Saver is on. About 4 MB, once | Open Margin online, wait a minute, go offline (DevTools > Network > Offline), reload, and open a PDF using a CJK font or an unembedded standard font. Cache Storage `margin-shell-1` should hold the `cmaps/` files |
| 52 | `e.key?.toLowerCase()` in both keydown handlers | Autofill a field with a password manager: no console error; Ctrl+X on a note and Ctrl+Z still work |
| 53 | OpenRouter's credit wording is trusted only on a 400 (402 is always credit) | Unit tests only |
| 54 | `statusOfCode` in `chat.js` turns OpenAI's string codes into statuses | Unit tests only |
| 55 | The start screen tests Gemini's key directly and chooses Gemini only once it works; a second test cannot start | Pick Groq with no key, enter a wrong Gemini key on the start screen: the choice stays Groq |
| 56 | `regionScale` (`js/scale.js`) draws a large region smaller, so `maxSide` applies | Draw a box over most of a large page |
| 58 | `readCheck` hides a mark with one of its two closing brackets, and a partial `Reading:` label | Watch a check arrive with `?timing=1` |
| 59 | `askStrong` moved to `js/strong.js` and used by `ask()` too | `?mock=slow`, `stuck` and `hang`, with Think harder and Hints |

## Known limitations of the fixes so far

These follow from the fixes or were accepted with them.

- Answers cached while truncated, before the fix for 21, are still served as complete.
- Notes whose key was changed by "Try again", before the fix for 24, are still not recognised as duplicates.
- A tab still running an older version can overwrite newer changes until it is reloaded.
- When two tabs give different answers for one explanation, only one is kept: the one with a chat, otherwise the last saved.
- A chat cleared in one tab comes back if another tab added to it meanwhile.
- A note deleted in one tab comes back if another tab was still working on it.
- Deleting a note in one tab discards an unsent question typed on it in another.
- A cut-off retry is discarded when the answer it would replace is better, although the request was paid for.
- The fix for 21 (replies without a proper ending) has been tested with simulated replies only.
- Real Safari and touch input have not been tested. Dark mode has barely been tested.
- Notes saved before the fix for 25 keep their old position, so a note across pages still has its marker at the top of its first page.
- The fix for 26 needs each column's lines stored as separate lines. In a PDF whose text runs across both columns row by row, a box is placed as before.
- The fix for 46 has been tested with a simulated reply only.
- The 30 s limit on the naming request (29) and the fix for 44 have not been tested: practice names arrive at once and are never cut off.
- The fix for 27 still takes an introduction line that looks exactly like a statement, such as "Theorem 2 (informal). …", as the statement.
