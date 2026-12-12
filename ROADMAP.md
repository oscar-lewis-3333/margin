# Margin roadmap

Margin is a PDF reader that explains a highlighted passage, especially
mathematical text, in a few sentences. It is a static web app: HTML, CSS and
JavaScript modules, no backend and no build step.

## Parts

| # | Part | Status |
|---|------|--------|
| 1 | Highlight and explain | First version tested by the owner with a real key (worked, too slow). Done. Real key: Safari 0.5 s / 0.9 s, Chrome 0.5 s / 1.0 s on version 2026.12.12-4. |
| 2 | Understands maths and the whole document | Done. Owner compared models with a real key on 2026-12-12 and chose the default (decision 47). |
| 3 | Any provider, free or paid | Built; verified in Chrome and WebKit with intercepted replies and made-up keys. Only Gemini has been run with a real key. |
| 4 | Anyone can start in a minute | Not started |
| 5 | Keeps your work | Not started |
| 6 | Public release | Not started |

### Additions agreed on 2026-12-12

Part 2 also includes:
- Box selection: a "drag a box" mode beside text highlighting that sends the
  region as an image, for equations, figures and scanned PDFs.
- Free-tier size limits: check the current limits for the model in use, trim
  document context to fit, and show a plain message if a document is too large.
- The 5-second target still applies with images and document context. Report
  timings; if full context cannot meet it, propose what to trim.
- Preload the KaTeX fonts so the first answer does not flash blank.

Part 4 also includes:
- Make the app installable from the browser: web app manifest, icons, and a
  service worker so the app shell loads offline.

Part 6 also includes:
- A Tauri wrapper producing Mac and Windows installers, built by GitHub
  Actions and published on GitHub Releases. The web app stays plain files with
  no build step; only the wrapper has one.
- The builds are unsigned (accepted). The README explains in plain steps how
  to open the app past the operating-system warning on Mac and on Windows.

## How to run it

From this folder: `python3 -m http.server 8765`, then open
<http://localhost:8765/>. Timing, model choice and model comparison are in
Settings > Testing. Add `?mock=1` to the address for practice mode
(sample answers, no key, no network). Add `?timing=1` to show time to
first words, total time and what was sent on each card. Other hidden test
switches: `?context=off` (lines only), `?context=page` (their page only),
`?budget=N` (treat documents over N characters as long), `?image=off` (no
picture with highlighted text), `?try=NAME` (another model or thinking
setting; names are in `js/providers/gemini.js`).

## Decisions

Part 1

1. **Folder.** The project lives in `margin/` with its own git repository.
2. **Libraries.** PDF.js 6.5.438 and KaTeX 0.19.1 from the jsDelivr CDN.
   Versions are pinned in one place, the top of `index.html`.
3. **Viewer.** Uses PDF.js's own viewer component (`pdf_viewer.mjs`), which
   gives page-by-page loading, the selectable text layer and zoom. It is part
   of the PDF.js package, not an extra dependency.
4. **Gemini model.** `gemini-3.8-flash`, free on Google's standard tier
   (documentation read 2026-12-11), with thinking set to `LOW` so replies are
   quick. It is one constant in `js/providers/gemini.js`. Alternatives that
   are also free today: `gemini-4-hydrogen` (stronger, slower) and
   `gemini-3.5-flash-lite` (fastest).
5. **Gemini endpoint.** The long-standing `generateContent` endpoint, not
   Google's newer "Interactions" endpoint. Both are documented as current.
   The key is sent in the `x-goog-api-key` header, not in the web address.
6. **Instruction.** The required instruction is sent word for word, followed
   by one formatting sentence (dollar signs around maths, no Markdown) so the
   reply can be displayed.
7. **Context.** The highlighted text plus the text of the page it is on. A
   highlight that crosses a page break sends both pages.
8. **Test key.** The button sends one tiny real request ("Reply with the
   single word OK"), because Google says its key-listing check does not prove
   a key can get answers. A key that passes is saved automatically.
9. **Practice provider.** `?mock=1` in the address swaps Gemini for canned
   replies. `?mock=key`, `rate`, `busy`, `network`, `blocked`, `empty` or
   `model` rehearses each failure message.
10. **Password-protected PDFs** are refused with a plain message for now.
11. **Errors** show a plain sentence, with the provider's own technical text
    folded away under "Technical details".
12. **One explanation at a time.** A new one replaces the last. Keeping them
    is Part 5.
13. **Zoom** is by the toolbar buttons (and "Fit width"). Pinch and
    Ctrl-scroll zoom are not built.

Part 1 revision (2026-12-12). These replace decisions 4, 5, 9 (in part) and 12.

14. **Models.** Normal answers use `gemini-3.5-flash-lite`, which Google's
    "choosing a model" page lists as its fastest and which is free. Thinking is
    set to `MINIMAL`, the lowest it allows ("near-off"; fully off is not
    offered). "Think harder" uses `gemini-4-hydrogen`, the strongest model on
    the free tier, with thinking `HIGH`. Both are constants in
    `js/providers/gemini.js`.
15. **Streaming.** Replies come from `streamGenerateContent?alt=sse` and are
    drawn as they arrive.
16. **Thinking-setting fallback.** If Google rejects the thinking setting, the
    request is sent once more without it, so a documentation change cannot
    break every answer.
17. **Side panel.** Replaces the Explain button and popover. Open by default on
    wide screens; width and open/closed state are remembered in the browser.
    On screens under 760 px it starts closed and slides over the page when an
    explanation starts. A closed panel reopens when a new explanation starts.
18. **Automatic start.** Half a second after the selection stops changing and
    the mouse button is up, for highlights of three words or more. One- and
    two-word highlights show the manual "Explain" action instead, so a slip of
    the mouse does not spend a request.
19. **Cancelling.** Only one request runs at a time. A new selection (or
    opening another PDF) cancels it: a card with no finished answer is
    removed; a card waiting on "Think harder" keeps the answer it had.
20. **Think harder.** The old answer stays on the card until the first words
    of the deeper one arrive. A card that already has the deeper answer no
    longer offers the action.
21. **Card click.** Scrolls the PDF to the passage and flashes it for two
    seconds. Lasting highlight marks belong to Part 5.
22. **Same passage twice.** Re-selecting a passage after clicking elsewhere
    asks again and makes a new card. Caching is Part 5.
23. **Retired file.** `js/popover.js` was moved to
    `~/Desktop/python/_to_delete/2026-12-12_margin/` (the workspace rule is
    never to delete).

Safari fix (2026-12-12)

24. **Versioned file addresses.** `index.html` holds one constant,
    `MARGIN_VERSION`, and builds the import map from it, so every script and
    the stylesheet load as `file?v=<version>`. Cause: on reload Safari/WebKit
    re-fetched `index.html` but reused every cached script without asking the
    server, which ran new page code against an old Gemini file. **Release
    step: change `MARGIN_VERSION` whenever any file changes, and add any new
    `.js` file to `APP_FILES` in `index.html`.**
25. **Non-streamed fallback.** If the streamed reply cannot be read (no
    readable stream, a read error before any text, or a stream with no
    readable piece), the same question is sent once to `generateContent` and
    the answer is shown all at once.
26. **Timing line** (`?timing=1`) also shows the thinking setting sent,
    streamed or fallback (with the reason), whether the thinking-setting
    retry happened, and the app version. Settings shows the app version too.
27. **Testing.** Every part is verified in Chrome and in WebKit before it is
    reported. The test tool (Playwright with its WebKit build) is kept outside
    the project folder, so the app still has no dependencies beyond PDF.js and
    KaTeX. Safari itself cannot be driven here without switching on its
    "Allow remote automation" setting, which is the owner's to change.
28. **File chosen early.** A PDF picked before the app has finished loading is
    opened once loading completes.

Part 2 (2026-12-12)

29. **Voice.** The instruction is the owner's tutor wording, word for word, for
    Intuition. "Define the terms" and "Why is this step true" keep its shape
    (same never-mention rule, crux first, build outward, two to four
    sentences) with their own task line and poor/good openings. The format
    sentence gained "Write maths in LaTeX." because the new wording no longer
    says it. The request labels are "Lines", "Earlier in the document" and
    "Numbered results that the lines refer to".
30. **Speed budget.** 2-5 seconds in total is acceptable, with first words in
    about 2 seconds, and the budget is to be spent on accuracy. The default
    model stays `gemini-3.5-flash-lite` with minimal thinking until the owner
    has compared the `?try=` options with a real key.
31. **`?try=` options** (fast path only; Think harder is unchanged):
    `lite-minimal`, `lite-low`, `lite-medium`, `lite-high`,
    `flash36-minimal`, `flash36-low`, `flash38-low`, `flash38-medium`,
    `hydrogen-low`. `gemini-3.8-flash` and `gemini-4-hydrogen` do not offer
    minimal thinking; low is their floor.
32. **Document text.** Read page by page in the background when a PDF opens,
    and indexed: section headings, numbered results (Theorem, Lemma,
    Definition, Proposition, Corollary and similar) and numbered equations.
33. **Context sent.** Everything before the lines, when that is at most
    80,000 characters (about 20,000 tokens). Past that: the current section
    up to the lines, or the 12,000 characters just before them if the section
    is shorter or has no heading, never more than the budget. The model's own
    limit is about a million tokens; the budget is far lower because Google
    publishes no free-tier tokens-per-minute figure for these models and
    because of the speed target. Text after the lines is not sent.
34. **Cited results.** Any numbered result or equation the lines mention is
    looked up in the index and sent with its statement, in both the short and
    long cases. A statement runs to the next result, "Proof", a heading, or
    1,200 characters.
35. **Long-document note.** The first time context is trimmed, the panel says
    so in plain words. No document is refused.
36. **Picture.** Each highlight is sent with a picture of its lines, drawn
    fresh from the PDF at up to 3x so it is sharp at any zoom (JPEG, longest
    side at most 1,400 pixels). A highlight crossing a page break sends the
    first page's part.
37. **Draw a box.** A toolbar toggle. Drag a rectangle on a page; the region is
    sent as a picture, together with any selectable text under it. Stays on
    until pressed again or Escape. Follows the automatic/manual setting. Box
    cards show a thumbnail. In box mode a touch drag draws instead of
    scrolling.
38. **Scans.** A PDF with almost no selectable text shows a note pointing to
    Draw a box.
39. **Modes** are chosen in the panel ("Explain as") and remembered. The mode
    applies to new explanations; each card shows the mode it used.
40. **Reader level** is free text in Settings. Default: "a university student
    who has taken first courses in calculus and linear algebra".
41. **Voice check.** `node tests/check_voice.mjs` fails if a recorded answer
    in `tests/highlights.md` contains "highlighted", "passage" or "selected".
    The browser tests apply the same list to every practice answer.
42. **Maths fonts** are preloaded from the pinned KaTeX version.
43. **Console handle.** With `?timing=1`, `marginDebug.doc()` exposes the
    document index for inspection.

Testing controls (2026-12-12)

44. **Settings > Testing** (collapsed, labelled for development) replaces the
    address switches for the owner: "Show timing on cards", "Send picture",
    "Send earlier text" (the Model list later moved to the main Settings,
    decision 54). Saved in
    the browser and applied to the next explanation without a reload. The
    address switches still work, and win over the saved settings; they are
    for the automated tests. `?context=page` and `?budget=N` exist only as
    address switches.
45. **Compare models.** With "Show timing" on, each new card has a "Compare
    models" button. It sends that card's exact question (same instruction,
    earlier text and picture) to every option in the Model list, one at a
    time with a one-second gap, and stacks the answers under the card with
    model, thinking setting and timings. If the free limit is hit it waits 20
    seconds and tries that option once more. "Stop" ends it and keeps what
    has arrived; a new highlight also stops it. "Copy all" copies the
    question summary and every answer (LaTeX source) as plain text.
46. **"Send earlier text" off** also leaves out the cited results.

Owner's decisions after the model comparison (2026-12-12)

47. **Default model:** `gemini-3.5-flash-lite` with thinking LOW. On three
    highlights it gave the most intuitive answers in 1.4 s, 4.1 s and 4.1 s.
48. **Speed limit:** ordinary explanations must finish within about 6 seconds.
    The Model list keeps only options that did: lite low (default), lite
    minimal, 3.6-flash minimal, 3.6-flash low. Removed: `gemini-3.8-flash`
    (15-48 s), `gemini-4-hydrogen` (8-125 s), lite medium and lite high
    (slower, no better).
49. **Think harder:** `gemini-4-hydrogen` with thinking LOW (was HIGH). The
    card counts the seconds while waiting and has a Stop action. If no words
    have arrived after 30 seconds, the request is dropped and
    `gemini-3.6-flash` with thinking LOW is asked instead, and the card says so.
50. **Voice:** three bullets added to the instruction for every mode: explain
    the specific formula or result; address every idea the lines contain; one
    paragraph with no line breaks.

Part 3 (2026-12-12)

51. **Provider interface.** Every provider is one file exporting the same
    shape (described at the top of `js/providers/index.js`): name, whether it
    is free, key page, model list, the Think harder model, `explain` and
    `testKey`. Groq, OpenRouter and OpenAI share `providers/chat.js`, because
    all three use the "chat completions" format.
52. **Direct browser access.** All five providers answer browser requests
    directly (checked in Chrome and WebKit with made-up keys). No proxy is
    used anywhere. Anthropic requires the header
    `anthropic-dangerous-direct-browser-access: true`.
53. **Order and choice.** Settings lists free providers first (Gemini, Groq,
    OpenRouter), then paid (Anthropic, OpenAI). Each provider keeps its own
    key and its own model choice in the browser. Gemini stays the default.
54. **Model drop-down** moved from Testing into the main Settings, per
    provider, with the default first.
55. **Models (documentation read 2026-12-12; none but Gemini's run with a real key).**
    - Groq: `openai/gpt-oss-20b` (default, text only), `openai/gpt-oss-120b`
      (text only), `qwen/qwen3.8-27b` (reads pictures, preview). Think harder:
      `openai/gpt-oss-120b` at high reasoning.
    - OpenRouter: `openrouter/free` (default; OpenRouter picks a free model
      that can handle the request), two named free models, two paid "latest"
      aliases. Think harder: `nvidia/nemotron-3.5-super-vl:free`.
    - OpenAI: `gpt-6-luna` (default), `gpt-6.1-terra`, `gpt-6.2-sol`, all at
      low reasoning. Think harder: `gpt-6.3-astra` at medium.
    - Anthropic: `claude-opus-5-5` (default), `claude-sonnet-5-5`,
      `claude-haiku-5-5`, all at low effort. Think harder: `claude-opus-5-5`
      at high effort. Opus and Sonnet requests opt into Anthropic's
      server-side refusal fallback.
56. **Per-model limits.** Each model option says whether it reads pictures and
    how much earlier text it may be sent. Groq's free plan allows about 8,000
    tokens a minute, so Groq gets 12,000 characters of earlier text (6,000
    with a picture) instead of 80,000. A text-only model is not sent the
    picture, and a picture-only box on such a model shows a plain message.
57. **Failures in plain words**, by kind: key refused, too fast (per minute),
    day's allowance used up, no credit, overloaded, model gone, request too
    large, privacy settings (OpenRouter), declined, empty, no connection.
    Where another provider would help, the card has a "Switch provider"
    button that opens Settings on the provider list.
58. **Telling a daily cap from a per-minute limit.** OpenRouter: its key
    report says how many free requests are left today (documented). Gemini
    and Groq: the wording of the error or a long retry time (not documented
    by either; a best guess that falls back to the per-minute message).
59. **Key test.** One tiny real request, except OpenRouter, which has a
    key-report address that does not use up a free request.
60. **OpenAI address.** The older "chat completions" address, which OpenAI
    still supports, so that three providers share one piece of code. OpenAI
    recommends its newer "Responses" address for new projects.

## Known gaps and risks

- Only Gemini has been run with a real key. Groq, OpenRouter, OpenAI and
  Anthropic are built from their documentation and tested with canned replies
  and made-up keys, so their speed, answer quality, and exact error wording
  are unseen. The 6-second rule has not been checked for them.
- OpenRouter's free allowance is 50 requests a day (1,000 after buying $10 of
  credit). Automatic explanations will use that up quickly.
- OpenRouter's documentation says not to keep its keys in browser storage and
  offers a sign-in flow (OAuth PKCE) for apps like this one. Margin keeps keys
  in localStorage, as specified. Worth a decision before public release.
- OpenAI's and Anthropic's documentation also advise against keys in browser
  code. Here each user's own key stays in their own browser.
- Free model names change often (Groq's picture model is a preview; OpenRouter's
  free list rotates). A removed model shows the "model gone" message.
- Groq's free limits allow little earlier text, so its answers lean on nearby
  text and cited results only.
- Heading and result detection is by pattern. Unnumbered headings, results
  numbered in an unusual style ("1.1 Theorem"), and two-column or scanned
  layouts will be missed; the explanation then falls back to nearby text.
- A highlight whose text cannot be found again in the page text (heavy
  formulas) is sent with its whole page as earlier text.
- What each provider does with submitted text and pictures differs (Google's
  free tier and OpenRouter's free models may use it for training). To be
  stated in the Part 4 privacy note.
- On narrow screens the toolbar scrolls sideways. Proper layout is Part 4.
- CDN files are loaded without integrity hashes. Consider adding them in
  Part 6.
