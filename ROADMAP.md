# Margin roadmap

Margin is a PDF reader that explains a highlighted passage, especially
mathematical text, in a few sentences. It is a static web app: HTML, CSS and
JavaScript modules, no backend and no build step.

## Parts

| # | Part | Status |
|---|------|--------|
| 1 | Highlight and explain | First version tested by the owner with a real key (worked, too slow). Done. Real key: Safari 0.5 s / 0.9 s, Chrome 0.5 s / 1.0 s on version 2026.12.12-4. |
| 2 | Understands maths and the whole document | Done. Owner compared models with a real key on 2026-12-12 and chose the default (decision 47). |
| 3 | Any provider, free or paid | Done for Gemini and Groq (owner's retest passed, 2026-12-13). OpenRouter's fixes not yet retested; Anthropic and OpenAI not yet run with real keys. |
| 4 | Anyone can start in a minute | Done. Owner's retest of the follow-up changes passed (2026-12-13: dark mode in Safari, Settings layout, light mode, maths). The first-visit walkthrough is moved to Part 6. |
| 5 | Keeps your work | Done (owner's test 2026-12-13 passed). Notes and export to be redesigned after release; the Markdown export is of limited use for plain highlights. |
| 6a | Public release: publish the web app | Built; verified in Chrome and WebKit, light and dark, served from the root and from a sub-folder. Waiting for the owner to publish (PUBLISHING.md). |
| 6b | Mac and Windows installers (Tauri) | Deferred by the owner (2026-12-14) until after the app is redeveloped and renamed. Not started. |

## Redevelopment list

Agreed with the owner for after the first publication (decisions 100-102):

- Rename the app ("Margin" is a placeholder; the name is set in one place,
  `APP_NAME` in `index.html`). No link is to be shared before this.
- Notes and export to be redesigned after release; the Markdown export is of
  limited use for plain highlights.
- Before sharing the link, move the published app to its own GitHub
  organisation or its own domain, because all GitHub Pages sites on one
  account share browser storage, and another site there could read saved keys
  and notes.
- Part 6b: Mac and Windows installers (Tauri).
- The first-visit walkthrough: Google's key-page wording, and a trial by
  someone new.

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

Part 6b (deferred until after redevelopment) includes:
- A Tauri wrapper producing Mac and Windows installers, built by GitHub
  Actions and published on GitHub Releases. The web app stays plain files with
  no build step; only the wrapper has one.
- The builds are unsigned (accepted). The README explains in plain steps how
  to open the app past the operating-system warning on Mac and on Windows.
- The first-visit walkthrough, moved here from Part 4 by the owner
  (2026-12-13), to be done once the app is finished: check the exact button
  wording on Google's key page against the start screen's three steps, and
  have someone who has never seen Margin go from first visit to first
  explanation unaided.

## How to run it

From this folder: `python3 -m http.server 8765`, then open
<http://localhost:8765/>. Timing, model choice and model comparison are in
Settings > Advanced > Testing. Add `?mock=1` to the address for practice mode
(sample answers, no key, no network). Add `?timing=1` to show time to
first words, total time and what was sent on each card. Other hidden test
switches: `?context=off` (lines only), `?context=page` (their page only),
`?budget=N` (treat documents over N characters as long), `?image=off` (no
picture with highlighted text), `?try=NAME` (another model or thinking
setting; names are in `js/providers/gemini.js`).

## Decisions

Part 1

1. **Folder.** The project lives in `margin/` with its own git repository.
2. **Libraries.** PDF.js 6.5.438 and KaTeX 0.19.1 (bundled in `vendor/` since decision 85; originally from the jsDelivr CDN).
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
    step: run `node tools/stamp.mjs` after changing any file** (decision 87;
    this replaced changing the version by hand).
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
    (Revised 2026-12-16, see 108: the idea is fixed, not the exact words.)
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

Part 3 fixes after the owner's real-key test (2026-12-13)

61. **Where the lines sit in the page text.** Fault found: when the lines
    could not be matched in the page's extracted text (formulas select and
    extract differently), the whole page was sent as "earlier" text, including
    what comes after the lines. With Groq's small allowance that was most of
    the request. Now the lines are matched by shorter and shorter openings
    (60, 40, 24, 12 characters), a repeated opening is settled by position,
    and if nothing matches the cut is made at the lines' height on the page.
    A drawn box is placed the same way, so text below a box is no longer sent.
    A statement or equation inside the lines is no longer sent back as a
    "cited result".
62. **What was sent.** With "Show timing" on, each card has a "What was sent"
    button showing the exact instruction and request, with Copy. "Copy all"
    in Compare models includes it too. The timing line says how the lines
    were placed (text, position, or not at all).
63. **Groq sizes.** Earlier text 3,000 characters (800 with a picture), cited
    results at most half that again, answer room 900 tokens (1,800 for Think
    harder). Counted at three characters a token, two ordinary requests, or
    one ordinary plus Think harder, fit in 8,000 tokens a minute. A request
    bigger than the whole limit is reported as too large, not as "wait".
64. **OpenRouter is a paid provider.** Listed under "Use my own key (paid)"
    as one key for many paid models, needing credit; its free models are
    described as slow and limited (owner's test: 13-25 s, or failed). Default
    model: OpenAI GPT mini (latest); Think harder: Claude Sonnet (latest).
    The free models stay in the list, labelled.
65. **OpenRouter waits for "Explain" by default**, with the reason shown.
    Other providers stay automatic. The setting is kept per provider where the
    provider's default is manual.
66. **OpenRouter browser sign-in.** "Sign in with OpenRouter" uses its
    documented browser flow (OAuth with PKCE): no server and no secret; the
    person approves on OpenRouter's site and is returned with a one-time code,
    which is exchanged for a key. Works at https addresses and at localhost
    (OpenRouter's rule). Pasting a key still works. The key from sign-in is
    kept in localStorage like the others; OpenRouter's documentation advises
    against browser storage, and the only alternative on a static site is to
    sign in on every visit.
67. **Compare models runs only what the key can use.** OpenRouter's key report
    says whether the key can pay; paid models are left out, and named, when
    it cannot.
68. **Money and permission are not refusals.** New failure kinds: "needs
    credit" (OpenRouter 402, or 403 "key limit"; OpenAI quota and spend-limit
    codes; Anthropic billing) and "not allowed for this key" (403 from Groq,
    OpenAI, Anthropic, OpenRouter without a moderation flag). Before, Groq and
    Anthropic 403s were shown as a bad key and OpenRouter 403s as a refusal.
    The button reads "Choose another model or provider".
69. **Nothing from a provider's error text reaches the screen unfiltered.**
    Links, addresses, account and request identifiers and key fragments are
    removed in one place, before the text is stored for "Technical details".
70. **Paid defaults.** Anthropic: Claude Haiku 5.5 by default, Claude Sonnet
    5.5 for Think harder, Opus kept in the list. OpenAI: GPT-6 Luna by
    default (already), and GPT-6.2 Sol for Think harder in place of the
    flagship, by the same reasoning.
71. **Settings wording.** Gemini is marked recommended, "equations and Draw a
    box work best with Gemini"; Groq is "fast, but text only".
72. **Prompt caching.** The request now starts with what does not change: the
    instruction, then whole earlier pages, then the nearest text, the picture
    and the lines. Anthropic: the earlier pages are separate blocks with a
    cache mark on the last, so a later highlight reuses them (5-minute life,
    minimum about 512 tokens). OpenAI and Groq cache automatically on a
    repeated beginning; nothing to switch on. OpenRouter: automatic for
    OpenAI models; its Claude models are not marked. The timing line reports
    reused tokens where the provider says (Anthropic, OpenAI, OpenRouter).
    Caching helps only when earlier text is sent from the start of the
    document; in long documents the window moves and little is reused.

Space after inline maths (2026-12-13)

73. **Cause.** The streamed text is assembled faithfully and KaTeX keeps the
    space when it is there (both checked in both browsers, including a cut
    between pieces right after the maths). The space is missing in what the
    models write: "$X_{t}$as the sum". **Fix:** the reply text itself is
    tidied before it is shown or copied: a space is put between inline maths
    and a letter or digit that touches it, on either side. Displayed maths,
    punctuation, and endings that belong to a symbol ("$n$th", "$k$s") are
    left alone.

Part 4 (2026-12-13)

74. **Start screen.** Shown whenever no document is open. While the provider
    in use has no key it leads with "Get a free key (1 minute)": three
    numbered steps for Google Gemini, with a link to its key page and a box to
    paste, test and save the key. "Use my own key" opens Settings on the
    provider list. Once a key is saved the steps are replaced by one line
    saying which provider is in use.
75. **Sample PDF.** `sample/why-averaging-smooths.pdf`, three pages written
    for this project (sections, a definition, lemmas, a theorem, a numbered
    equation and a figure), free to copy and share. "Try the sample PDF" opens
    it. It is produced by a script kept with the browser tests.
76. **Privacy note.** A short version on the start screen and a full one
    opened from there or from Settings. It covers: the lines, a picture of
    them, and earlier text are sent to the chosen provider only; free tiers
    may train on what is sent; keys are stored in this browser only; paid
    keys should have a spending limit. Each provider's own position is
    listed, in the words of its documentation; where that was not read
    (Anthropic) the note says to see its terms.
77. **Narrow screens and touch.** The toolbar wraps onto further rows instead
    of scrolling sideways; the page area starts below it whatever its height.
    Under 620 px the name, page count and practice badge are hidden. On touch
    devices buttons are at least 40 px tall. The panel slides over the page
    under 760 px (unchanged).
78. **Keyboard.** Every control is a real button or field in a sensible tab
    order with a visible focus outline; "Open PDF" and "Choose a PDF" are
    buttons, not labels. Enter in the key box saves it. Cards open with
    Enter, the panel edge moves with the arrow keys, Escape closes dialogs
    and box mode. A text selection made from the keyboard is explained like
    any other. Not built: a way to select PDF text with the keyboard alone in
    a browser without caret browsing (Safari), and a keyboard way to draw a
    box.
79. **Installable.** `manifest.webmanifest`, icons (SVG plus 180, 192 and 512
    px PNG), and a service worker (`sw.js`) that keeps the app's own files so
    it opens without a connection after one visit. Explanations still need
    the internet.
80. **Service worker rules, so versions cannot mix.** The page is always
    fetched fresh and the kept copy used only offline; files with `?v=` and
    pinned library files are kept for good; other files are fetched fresh
    with the kept copy as fallback; older versions' files are dropped when a
    new page arrives; test files and provider requests are never touched.
81. **KaTeX auto-render removed.** WebKit would not load that helper offline
    (a library file importing another). Maths is now found by a few lines in
    `js/math.js` and handed to KaTeX directly, so the app loads one KaTeX
    file. No change in what is rendered.

Changes before Part 5 (2026-12-13)

82. **Dark mode.** Cause of the unreadable Settings: the dialog did not set a
    background, so the browser's own dark default showed behind dark text
    (contrast 1.06:1 in WebKit, 1.19:1 in Chrome; 18 of 29 texts failed). All
    colours now live in one block at the top of `css/style.css`: a light set
    and a dark set chosen by the system setting. No other rule names a
    colour; PDF pages and pictures of them stay white. Dialogs, fields and
    notes set their own colours; native controls follow the mode
    (`color-scheme`). KaTeX's error colour follows the mode too.
83. **Contrast standard.** WCAG 2 AA: 4.5:1 for normal text, 3:1 for large
    text, measured against the colour actually behind each text. Checked on
    17 screens in each mode in both browsers: start screen and its errors,
    load-failure message, Privacy, Settings (closed, with a warning, with
    Advanced and Testing open, with OpenRouter's sign-in), a card with an
    answer, timing and the long-document note, Think harder waiting, Compare
    models and What was sent, a waiting card, Draw a box while drawing, the
    toolbar error, the drop cover, an error card with details, and the
    scanned-document note at phone width.
84. **Privacy note.** Anthropic's line now gives its published policy (privacy
    center articles of 2026-08-18 and 2026-07-01): no training on API data
    unless you choose to share it; deleted within 30 days; flagged content up
    to 2 years. Anthropic's developer documentation says conversation content
    is not retained by default except for its newest models; the note uses
    the privacy center's longer figure. The keys sentence now reads "Anyone
    who uses this browser on this computer could read them".
85. **Bundled libraries.** PDF.js 6.5.438 and KaTeX 0.19.1 now live in
    `vendor/pdfjs-dist-6.5.438/` and `vendor/katex-0.19.1/`: unmodified files
    from the npm packages (checked byte-identical to what jsDelivr served),
    with their licence files. The versions are written once, as `PDFJS_DIR`
    and `KATEX_DIR` in `index.html`, and listed in `vendor/README.md`. The app
    now contacts only its own address and the chosen provider; the jsDelivr
    sentence is gone from the privacy note. Supersedes decision 2.
86. **Settings layout.** Shown to everyone: provider, key (with Save, Test,
    Remove), automatic explanations, Explain it for. Under "Advanced", closed
    each time Settings opens: Model, and Testing inside it. "Choose another
    model or provider" after a failure opens Advanced. "Explain it for" is a
    box that grows to show all of its text; line breaks typed into it are
    turned into spaces.
87. **Version stamping.** `node tools/stamp.mjs` sets `MARGIN_VERSION`, the
    list of scripts, and a fingerprint of every file the app serves, in one
    block of `index.html`. `node tools/stamp.mjs --check` fails if any served
    file changed since the last stamp; the browser tests run it. Served files
    are `index.html`, `sw.js`, `manifest.webmanifest`, and the `css`, `js`,
    `icons`, `sample` and `vendor` folders; a new top-level file the app uses
    must be added to the list in the script.
88. **Maths detection rules.** `$...$` counts as maths only when the opening
    `$` is followed by a non-space and the closing `$` follows a non-space and
    is not followed by a digit (Pandoc's rule), so "costs $5 and $10" stays
    text. `\$` is a plain dollar sign. `$$...$$` and `\[...\]` are displayed
    maths, `\(...\)` inline. A `$` or `$$` that is never closed is shown as
    written.

Part 5 (2026-12-13)

89. **Pre-commit hook.** `tools/hooks/pre-commit` runs `node tools/stamp.mjs
    --check` and stops a commit if a served file changed without a new stamp.
    Turned on for this copy with `git config core.hooksPath tools/hooks`;
    a fresh clone needs the same command (to go in CONTRIBUTING, Part 6).
90. **Where notes are kept.** The browser's IndexedDB, in a database named
    "margin" with two stores: notes, and saved answers. Keys and settings stay
    in localStorage. Nothing in either is ever sent anywhere. The app asks the
    browser to keep this storage (`navigator.storage.persist`); browsers
    decide for themselves.
91. **Which document a note belongs to.** A SHA-256 digest of the PDF file's
    bytes, so a renamed or moved copy finds its notes, and an edited PDF
    (different bytes) starts afresh. Opening another PDF clears the panel and
    shows that document's notes.
92. **What a note holds.** The lines (full text), page, position on the page,
    whether it was a drawn box (with a small picture, at most 480 px), the
    mode, the answer (the deeper one replaces the first after Think harder),
    provider and model, and dates. Saved as soon as an answer is complete;
    failed or cancelled explanations are not saved.
93. **Restoring.** On opening, saved notes come back as cards, newest at the
    top, with the date on each, and a small marker (✎) in the right margin of
    the page beside each passage. Clicking a marker brings its card into view,
    highlighted and focused; clicking a card scrolls to the passage. Markers
    are put back whenever PDF.js redraws a page. Think harder works on a
    restored note (the picture is taken again only then).
94. **Saved answers ("repeats cost nothing").** Every successful answer is
    kept, looked up by a digest of the exact request: provider, model (or
    Think harder), instruction, request text, and for a drawn box its page
    and position. The picture sent with highlighted text is not part of it,
    since it shows the same lines (and differs slightly with zoom). An
    identical request is answered from there and nothing is sent; with timing
    on the card says "From saved answers". Up to 400 are kept, oldest dropped
    first. Compare models never uses them (it measures speed). A different
    mode, reader description, model or document is a different request.
95. **No duplicate notes.** Highlighting lines that already have an identical
    note in this document shows that note instead of making a second one. A
    new drag on the PDF always counts as a new highlight, even of the same
    lines (so changing "Explain as" and highlighting again asks again); clicks
    elsewhere do not (nor does a right-click). "Try again" and "Think
    harder" keep the note's first key, so it is still found.
96. **Delete and export.** Each saved card has "Delete note", with Undo in
    the panel. "Export notes" (in the panel's heading, shown once there are
    notes) downloads `<document> - notes.md`: a heading per note in page
    order, the lines as a quotation, the answer with its LaTeX as written,
    "Deeper answer", provider, model and date, and drawn boxes as embedded
    pictures (shown by Obsidian, Typora and VS Code; GitHub does not show
    embedded pictures).
97. **Delete all.** The Privacy window has "Delete all saved notes and
    answers", which asks for a second click before deleting. Keys and
    settings are not touched.
98. **Privacy note.** New "Saved notes" section: kept in this browser only,
    never sent; clearing the browser's data deletes them; some browsers,
    Safari among them, may delete them if Margin is not opened for some
    weeks; Export notes keeps a copy. The start screen adds "Your notes stay
    in this browser."
99. **Dark mode.** Cards for saved notes use the same colours as other cards.
    Markers sit on white PDF paper, so they keep fixed colours (white on petrol)
    in both modes; they are in the colour block like everything else.

Owner's decisions after Part 5 (2026-12-14)

100. **Notes and export to be redesigned after release; the Markdown export is
     of limited use for plain highlights.** No further changes to notes or
     export until then.
101. **The name "Margin" is a placeholder** (too close to MarginNote and
     Marginalia). No link is to be shared until the app is redeveloped and
     renamed.
102. **Part 6 is split.** 6a: publish the web app on GitHub Pages. 6b: the
     Tauri installers, deferred until after redevelopment. The first-visit
     walkthrough (decision in Part 6 above) also waits for the renamed app.

Part 6a (2026-12-14)

103. **The name in one place.** `window.APP_NAME = "Margin"` near the top of
     `index.html`. Everything people see reads it: the page (through
     `data-app-name` elements), the scripts (through `js/name.js`), the
     OpenRouter key label and app title. `node tools/stamp.mjs` copies it into
     the `<title>` and `manifest.webmanifest`, and `--check` (and so the git
     hook) fails if they differ. Internal storage labels (`margin.key.*`, the
     `margin` database, `margin-shell-1`, `MARGIN_VERSION`) stay as they are,
     since changing them would lose saved keys and notes. The only change to
     notes or export: the export's "Exported from …" line reads the name from
     the same place; its output is unchanged.
104. **Served from any folder.** Every address in the app is relative to the
     page, so it works at `username.github.io/<any-name>/`: scripts, the
     bundled libraries, the sample PDF, the service worker (its scope is the
     app's own folder) and the OpenRouter sign-in return address (the page's
     own address). Nothing depends on the repository's name. Tested by running
     the full browser suite with the app served one folder down, beside an
     unrelated page at the root.
105. **`.nojekyll`** at the top of the repository tells GitHub Pages to serve
     the files as they are (no Jekyll processing).
106. **Documents.** README (leads with what sets the app apart, marked as an
     early version), MIT `LICENSE` (copyright holder Oscar Lewis, filled
     in 2026-12-14), CONTRIBUTING (rules, running, version stamp
     and git hook, where things are, renaming, adding a provider), and
     PUBLISHING (beginner's steps: GitHub Desktop, public or private, Pages
     from the main branch).
107. **Automated browser tests are not published.** They need Playwright and
     test PDFs that cannot be redistributed; they stay in the git-ignored
     `tests/local/browser/`. CONTRIBUTING describes manual checks instead.

Part 7 (2026-12-16)

108. **Voice: the idea, not the words.** The tutor instruction (29) came from
     the owner's description, not fixed wording. What must stay: a patient
     tutor beside the reader, the crux first, built outward, about the subject
     and never about the text. The wording may be improved.
109. **Teaching styles.** Settings › Explanations › Teaching style: Default,
     Everyday analogies, Visual, Rigorous, Step by step, Worked example first,
     Socratic, and Other (the reader's own words, up to 200 characters, for
     combinations such as "an analogy, then the steps"). One choice, no
     combining controls: Other covers that. Applies to Intuition, Define the
     terms, Why is this step true and chats about them; not to Summary (it
     gets styles of its own later), code or LaTeX. A style may change the
     opening, layout and length (at most six sentences or steps); talking
     about the subject, never the text, always stays, and a box's "I can see"
     or "Reading:" paragraph still comes first. Default adds nothing, so
     earlier saved answers still match. Each answer records its style; the
     export shows it. Under a Socratic answer the chat opens by itself for
     the reader's answer, and the model says whether it is right, partly
     right or wrong, and why, then asks a new question. A chat keeps the
     style its answer was given in. Later: code as a style (the "Test it in" kinds become a
     way of teaching any kind, with saved notes migrated), "Try again in
     another style", and anything more on screen, after the visual overhaul.
110. **Cut-off answers are kept and marked.** A reply that breaks off (lost
     connection, an error mid-reply, the length limit) is shown as far as it
     got with "Answer cut off before it finished" under it, is never put in
     saved answers, and "Try again" then repeats the request. In a chat the
     reply ends with "[Reply cut off before it finished.]". Any reply the
     provider did not report as finished counts (a filter, or a stream that
     just stopped). A cut-off reply never replaces a complete answer, or a
     longer cut-off one: the answer already there is kept, and the card says so.
111. **Undo by keyboard.** Ctrl+Z (⌘Z on a Mac) runs the Undo on show, except
     while typing in a box or with a dialog open. Notes are deleted with the
     × in their corner (it replaced the "Delete note" button), or Ctrl+X (⌘X)
     on the selected note: the one last clicked or tabbed into, marked with
     the accent border. Not while typing, with a dialog open, or with text
     chosen inside that note.
112. **Hints (working name).** A kind of its own, for a problem the reader
     is stuck on: they are guided to solve it themselves. Nothing the app
     relies on is carried inside text the model writes for the reader: an
     earlier design asked one reply for a hidden solution in tags plus the
     first hint, and when a model missed the format (most often for a box,
     whose picture rules competed with it) the solution showed and the hint
     controls never appeared. So it is two requests. First a solve request,
     with its own short prompt (no picture, explanation or title rules, and
     not told it is hidden): its whole reply is the worked solution, never
     shown while hints remain, stored with the note and sent with every hint.
     If the lines hold nothing to solve, that hidden reply is the marker
     NO_PROBLEM instead, and the app says so and gives no hints.
     Then the first hint, written from it. Each is saved in the answer cache
     on its own; "Try again" solves afresh, but after a failure it reuses the
     solution that attempt had worked out. The ladder has five rungs:
     bearings (no method named), strategy, first move, key step, fill in. The
     app keeps the count: "Next hint (N of 5)", or a typed message whose last
     clause is only a request for one ("hint please"; strict, since a false
     match gives a hint away), climbs one rung; anything else typed ("Tell me
     what you tried") is checked or answered on the same rung. A hint after
     the first that is cut off is shown but not counted. The model is never
     shown a number or the word "rung": it is told in
     words what the next hint should say and what earlier ones covered (told
     "give rung 3", models began replies "Rung 3:" whatever the rules said).
     A stray `[[hint N]]`, or a leading "Rung 3:" or "Hint 2 of 5.", is not
     shown ("Step 2" is: it is part of the maths). "Show the
     full solution" replaces the button after rung 5 and shows the stored
     solution in the chat without a request, as does typing a request for it
     ("show me the solution") then, or the model gives it in full if the
     wording was not recognised; once it is shown the tutor is told
     it has been seen. "What was sent" leaves it out until then, and Hints
     has no "Compare models". Clearing the chat keeps it (with only it left,
     "Try again" is offered, and replaces it once the new hint arrives), and
     the export includes it. Skeleton only. Later: marking a correct route of
     the reader's own that differs from the stored one, typed or pictured
     working (pictured: see 113), attaching lecture notes, styles for hints, the name.
113. **Check my working (Hints).** So a reader who thinks they have solved
     it need not climb every rung to find out, they can add up to three
     pictures of their working (picker, paste or drop; fewer if the provider
     reads fewer) and press "Check my working". It is one request, not a chat
     turn, to the "Think harder" model (with its usual fallback), since
     marking needs the strongest reader of handwriting; the note under the
     button says it is the slowest and dearest request. Providers whose strong
     model reads no pictures (Groq) offer no button, only a note pointing to
     Settings. Text typed in the box is not sent with it. The marker is a
     strict, fair examiner: it first writes "Reading:" and the working
     exactly as written (folded away as "Your working as read"), then a line
     of marks the app reads and never shows, `[[verdict: correct | slips |
     partly | notyet | unreadable]]`, `[[route: same | other | deadend]]` and
     at most one `[[see hint N]]`, then feedback. The marks come before the
     feedback so it is labelled as soon as it starts; marks left out mean no
     label, no unlock and no pointer. A bare answer is never correct.
     "Slips" (right method, small mistakes, quoted and corrected) is distinct
     from "partly". For partly or notyet the feedback quotes the first wrong
     step, says why, and stops: the marker never gives hints, it only points
     to them. A pointer is made only when the route is the stored solution's
     (or a dead end, which points to hint 2): "Look at Hint N again" if it has
     been given (Hint 1 is the answer), otherwise "Hint N covers this step".
     A correct or slips verdict earns the full solution exactly as the last
     rung does, and is treated like the revealed solution: Clear chat keeps
     it, and Try again replaces it. The check is kept in the chat with its
     verdict, route, pointer, reading and small copies of the pictures; later
     chat turns send it as words, and the export lists it. Hints for the
     reader's own route: see 114.
114. **Hints for my method.** When a check finds the reader's method differs
     from the stored solution's but can still work (route "other", verdict
     partly or not yet), "Hints for my method" is offered while that check is
     the latest exchange. A dead end gets no fork: it is marked wrong. The
     marker still gives no hints. A hidden request to the "Think harder"
     model (usual fallback) gets the problem, the stored solution as a
     reference for facts only, and the working as read (not the pictures:
     cheaper, and the reader has seen that reading). It writes a solution
     that keeps their correct steps, puts right the first wrong one and
     finishes by their method, ending `[[stage: N]]` (1 to 4: how far their
     correct working got), or NO_ROUTE, which leaves everything as it was,
     with a pointer to Hint 2. The new solution and rung replace the current
     ones; the original solution and rung are kept once in `branch`, with the
     latest fork's stage and model. The check is marked `forked` and a
     divider follows it ("From here, the hints follow your method"). The
     first hint along their method comes at once, in the same exchange; if it
     fails, the fork stands and Next hint gives it. The tutor is told not to
     refer back to earlier hints; pointers skip hints up to the fork's stage,
     which were written for the old method; repeated captions point to the
     latest. A later check marked "other" can fork again: the latest working
     wins. Clear chat keeps the fork, Try again drops it. Across two tabs a
     forked note is still the same answer, the fork (and its rung) is kept,
     and a forked check stays forked. Going back to the original hints, and
     forking from typed working, are later.

115. **A control shows only when it does something** (2026-12-23, so a
     first-time user meets fewer options; the rules are in `js/calm.js`). The
     panel stays closed until a PDF opens. Its pickers: "Explain as" unless
     the kind is chosen after each highlight; summary length and type only
     for Summary, and not when they too are chosen afterwards; code only for
     "Test it in …". The writing language is in Settings only. Choosing after
     a highlight offers Intuition, Define the terms and Why is this step
     true, with the rest under "More…". Make flashcards, Note on this page
     and Export notes are in the panel's More menu. Try again and Delete
     explanation are under "More…" on each answer, but Try again stays in
     sight when the answer's message says to press it. Settings opens with
     the key, the reader and the teaching style; the rest is under More
     settings. The zoom percentage replaces Fit width.
     (Added 2026-12-27.) The pickers also change the highlight or box just
     made, until the reader clicks elsewhere in the PDF: another kind is added
     to its note and shown, and a new summary length or type rewrites its
     summary. With automatic explanations off, that waits for Explain.

116. **Petrol and slate** (2026-12-27; the design is
     `docs/superpowers/specs/2026-12-27-look-recent-pdfs-sample-design.md`,
     and so is that of 117 and 118). One palette for both modes, with greys
     far enough apart to tell the panels from each other. Extends 83: the
     edges of buttons, lists and fields (`--line-strong`) are at least 3:1 on
     every surface. The strip of page pictures has a solid background, so its
     numbers never lie over the PDF. Whatever is drawn on PDF paper keeps one
     colour in both modes, as in 99. `tests/style.test.mjs` measures the pairs
     and refuses a colour named outside the top of `css/style.css`.

117. **Pick up where you left off** (2026-12-27). Copies of recent PDFs are
     kept in the browser, on by default (the owner's choice, over keeping only
     the name and page). Up to 10 are listed, 100 MB a copy, 300 MB in all.
     Copies are in Cache Storage (`margin-pdfs`), the list and each place in
     localStorage, one item per PDF: extends 90, whose database would need a
     new version that an older tab blocks. A place belongs to the file (91),
     so it is restored however the file is opened. Nothing reopens by itself.
     Notes come first: a note that does not fit has the copies dropped for it.
     "Delete all" (97) takes the list and the copies too, whether or not the
     notes could be deleted, and 98's wording covers them. The open question
     is Safari: whether a copy kept one day still opens the next.
118. **The sample needs no key** (2026-12-27; changes 74, 75 and the end of
     79). Claude Haiku 5.5 was asked the exact requests Margin makes for 20
     places in the sample, at the default level and style, and its 33 replies
     are kept word for word in `js/sampleanswers.js` (the owner's choice, over
     writing them by hand). Without a key, a highlight is answered by where it
     lies on the page; several ideas at once, blank paper and the kinds not
     recorded each get a plain sentence and something to press. Every such
     answer is labelled, on the card and in the export, and never takes the
     place of a live one. The start screen puts the sample first, then the key
     steps, then the reader's own PDFs. The key steps also open over a PDF
     ("Get a free key"). If the sample PDF changes, a test fails until its
     answers have been recorded again.

## Known gaps and risks

- Anthropic and OpenAI have not been run with a real key; OpenRouter's paid
  models have not either (the owner's key had no credit). Their speed against
  the 6-second rule, and whether caching reports reuse, are unseen.
- The Groq wrong-answer fix is based on reading the code and on tests with
  other documents; the owner's own PDF and request were not available. "What
  was sent" is there to confirm it.
- Groq does not document how it counts tokens a minute, whether the room
  reserved for the answer counts, or whether models share the allowance. The
  sizes assume the worst on each.
- OpenRouter's documentation says not to keep its keys in browser storage.
  Margin keeps them in localStorage, as specified, including the key from
  sign-in.
- The browser tests live outside the repository (they need Playwright); a
  copy is kept in the git-ignored `tests/local/browser/`.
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
- Keyboard-only selection of PDF text depends on the browser's caret
  browsing, and drawing a box needs a pointer.
- The offline copy was tested in Chrome and in Playwright's WebKit, not in
  Safari itself or as an installed app on a phone or tablet.
- Touch selection (long-press and drag handles) was not tested on a real
  device; the tests used mouse events on touch-sized screens.
- Dark mode was checked in Chrome and Playwright's WebKit with the system
  set to dark, not in Safari itself. The contrast test measures text against
  flat backgrounds; it does not judge text over the translucent "drop the PDF"
  cover precisely.
- The project now carries 8 MB of library files. Updating a library is a
  manual copy (steps in `vendor/README.md`).
- Safari deletes a site's stored data after a period without visits
  (counted in days of Safari use, not calendar days); an installed home-screen
  app is treated differently. Notes in Safari are therefore not a permanent
  archive; Export notes is the backup. Not tested over real weeks.
- Notes are tied to the exact file. A re-downloaded PDF that differs by even
  one byte (some sites stamp each download) will not find its notes.
- Storage limits: browsers allow far more than notes need, but a private
  window may refuse or discard storage; the app then says notes will not be
  kept.
- All GitHub Pages sites of one GitHub account share one browser origin
  (`username.github.io`). Another Pages site published from the same account
  could read the keys and notes this app stores in that browser. Keep other
  Pages sites on that account trusted, or use a separate account.
- Publishing makes the commit history public. Resolved before publishing
  (2026-12-14): every commit was rewritten to the owner's name and GitHub's
  private address, and the project's git settings use them for new commits.
  The pre-rewrite history is kept only as a backup bundle outside the project
  (`_to_delete/2026-12-14_margin/`), never to be uploaded.
- GitHub Pages keeps pages for up to ten minutes; the versioned addresses
  stop old and new files mixing, but a new version can take that long to
  appear.

