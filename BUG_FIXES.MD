# Known bugs not yet fixed

As of `2c0b748` ("bug fixes (vii)"), 2026-12-17. Bugs 1–47, 49, 52–56, 58 and 59 are fixed and are not listed (52–56, 58 and 59 are awaiting a browser check). 51 has a fix still to be confirmed.

How far each entry has been checked:

- **Reproduced**: seen in a browser test of the code in `83c2283`, in Chromium, WebKit and Firefox unless noted.
- **Audit**: reported as confirmed in the first audit (at `5476e2e`), not re-tested since.
- **Unverified**: found by reading the code, or dependent on a provider. Never reproduced.

## Smaller bugs found by reading

All unverified.

| # | Bug | Where |
|-|-|-|
| 48 | Highlighting the same lines in two tabs at the same moment can create two notes. Deferred | `js/app.js` (duplicate check in `ask`) |

## Found by reading the code on 2026-12-18

Found by reading `js/` at `31d63bd`; none reproduced in a browser. 53, 54 and 58 are **reproduced by a unit test** (`sh tests/run.sh`; each is a test marked `todo`, which turns green when the bug is fixed). The rest are unverified. I read `app.js`, `store.js`, `context.js`, `doctext.js`, `viewer.js`, `boxselect.js`, `reading.js`, `notes.js`, `settings.js`, `welcome.js`, `sw.js`, `tools/stamp.mjs` and every provider except the practice one. I only skimmed `prompt.js`, `math.js` and `chatview.js`, and did not read `sidebar.js`, `thumbs.js`, `compare.js`, `mock.js`, `index.html` or the CSS. "Not found" in those files means "not looked at".

| # | Suspected bug | How it would show | Where |
|-|-|-|-|
| 57 | Offline use: PDF.js loads character maps and standard fonts only when a document needs them, and they are kept only once fetched. A PDF that needs one (many CJK PDFs, or PDFs using unembedded standard fonts) can fail to display offline even if the app opened offline before | Go offline after a first visit, open a PDF with unembedded fonts | `sw.js`, `js/viewer.js` |

## Suspected, needing a real account

| # | Suspected bug | To confirm | Where |
|-|-|-|-|
| 50 | Hints on Groq may fail on longer problems: the hidden solution has 900 output tokens, including reasoning, and fails if cut off | A long problem with a Groq key. Deferred until then | `js/providers/groq.js` |
| 51 | OpenRouter sign-in fails unless OpenRouter returns `state`, which its documentation was not found to promise. Fixed in `2c0b748` (a missing state is accepted); remove once confirmed | One real sign-in | `js/providers/openrouter.js` |

## Fixed on 2026-12-18, awaiting a check by hand

| # | Fix | To check |
|-|-|-|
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
