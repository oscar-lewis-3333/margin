# Known bugs not yet fixed

As of `2c0b748` ("bug fixes (vii)"), 2026-12-17. Bugs 1–47 and 49 are fixed and are not listed. 51 has a fix still to be confirmed.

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
| 52 | Two keydown handlers call `e.key.toLowerCase()` with no guard. Chrome's autofill (and some password managers) send a `keydown` with no `key`, which throws a `TypeError` on every such event. The handler only fails, but it throws while the key box in Settings or a chat box is being autofilled, and the Ctrl+X and Ctrl+Z shortcuts are skipped for that event | Autofill a field with a password manager; watch the console. Fix: `e.key?.toLowerCase()` | `js/app.js:1153`, `js/sidebar.js:505` |
| 53 | OpenRouter's `classify` tests the message for `credit`, `budget`, `spend`, `payment` or `$<digit>` before it looks at the status for 403, 404, 408 and 5xx. Any other error whose text contains one of those words (a reasoning-budget error, a "payment" in a provider's 502 text) is shown as "needs credit on your account" | Needs a real OpenRouter error with such wording. Fix: apply the credit test to 400/402 only | `js/providers/openrouter.js` (`classify`) |
| 54 | An error that arrives inside a stream or a 200 reply is classified with `Number(error.code) \|\| 500`. OpenAI's codes are strings (`rate_limit_exceeded`), so the number is 500 and the person is told the provider is busy, not that they are going too fast. (Credit codes are still found, because `classify` also reads `error.code`.) | Needs an in-stream error from OpenAI. Rare: most limit errors arrive as a 429 before the stream starts | `js/providers/chat.js` (`check` and the stream reader) |
| 55 | The start screen calls `chooseProvider(free.id)` before testing the pasted key and never puts it back. A wrong key leaves Gemini chosen. Someone who had picked another provider but not yet entered its key has it switched to Gemini by the start screen. Pressing Enter in the key box while a test runs also starts a second test, because only the button is disabled | Choose Groq in Settings with no key, close, paste a bad Gemini key on the start screen | `js/welcome.js` (`saveAndTest`) |
| 56 | `captureRegion` sets `scale = Math.max(1, ...)`, so a region larger than `maxSide` points (a poster, a large-format page, a long box) is drawn at scale 1 and the `maxSide` limit is not applied. `maxBase64` is `Infinity` for a single picture, so the quality loop never runs. The request may then exceed a provider's picture limit | A box over most of an A1 or A0 page with a provider that has a picture-size limit | `js/viewer.js` (`captureRegion`) |
| 57 | Offline use: PDF.js loads character maps and standard fonts only when a document needs them, and they are kept only once fetched. A PDF that needs one (many CJK PDFs, or PDFs using unembedded standard fonts) can fail to display offline even if the app opened offline before | Go offline after a first visit, open a PDF with unembedded fonts | `sw.js`, `js/viewer.js` |
| 58 | While a check's feedback arrives, a half-arrived mark is shown as text and then disappears. `readCheck` hides an unfinished mark only while it has no `]` yet, so `[[route: other]` (one bracket of two) or `[[see hint 3]` flashes in the card when a chunk ends there. The prompt asks for the marks on a line of their own right before the feedback, so this is the normal reply shape; it is rare because a chunk must end between the two closing brackets. If a model puts the marks before the reading, the letters of "Reading:" also show as feedback until the label is complete. Reproduced by test (`tests/streaming.test.mjs`). Probable fix: let the tail pattern end in an optional `]` | Watch a check arrive with `?timing=1` | `js/prompt.js` (`readCheck`) |
| 59 | `askStrong` in `js/hints.js` repeats the fallback logic of `fetchAnswer` in `ask()`. A fix to one (for example how a cut-off reply is retried) will not reach the other | Not a bug yet. Make one shared function when next changing either | `js/hints.js`, `js/app.js` |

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
