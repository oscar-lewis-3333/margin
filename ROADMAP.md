# Margin roadmap

Margin is a PDF reader that explains a highlighted passage, especially
mathematical text, in a few sentences. It is a static web app: HTML, CSS and
JavaScript modules, no backend and no build step.

## Parts

| # | Part | Status |
|---|------|--------|
| 1 | Highlight and explain | First version tested by the owner with a real key (worked, too slow). Revision met the speed target in Chrome with a real key (1.1 s / 1.4 s) but failed in Safari; fixed (stale cached scripts) and verified in Chrome and WebKit. Waiting for the owner's Safari retest. |
| 2 | Understands maths and the whole document | Not started |
| 3 | Any provider, free or paid | Not started (Gemini streaming already done in the Part 1 revision) |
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
<http://localhost:8765/>. Add `?mock=1` to the address for practice mode
(sample answers, no key, no network). Add `?timing=1` to show time to
first words and total time on each card, and `?context=off` to send the
highlight without the page text (for comparing speed).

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

## Known gaps and risks

- The revision's real-key speed is unmeasured (no key here). `?timing=1`
  shows it on each card. Google publishes no free-tier requests-per-minute
  figure for these models in its docs; automatic explanations use more
  requests than the button did.
- Google's documentation advises against keys in browser apps. That warning
  is about a developer's own key shipped to every visitor. Here each user's
  own key stays in their own browser. Worth one line in the Part 4 privacy
  note.
- Google's free tier uses submitted content to improve its products (pricing
  page, 2026-12-11). To be stated in the Part 4 privacy note.
- Scanned PDFs with no text layer cannot be highlighted. The image capture in
  Part 2 does not fix selection.
- Text taken from PDFs garbles formulas. Part 2's image capture addresses it.
- On narrow screens the toolbar scrolls sideways. Proper layout is Part 4.
- CDN files are loaded without integrity hashes. Consider adding them in
  Part 6.
