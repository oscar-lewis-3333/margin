# Margin roadmap

Margin is a PDF reader that explains a highlighted passage, especially
mathematical text, in a few sentences. It is a static web app: HTML, CSS and
JavaScript modules, no backend and no build step.

## Parts

| # | Part | Status |
|---|------|--------|
| 1 | Highlight and explain | Built and self-tested with the practice provider. Waiting for the owner's test with a real Gemini key. |
| 2 | Understands maths and the whole document | Not started |
| 3 | Any provider, free or paid | Not started |
| 4 | Anyone can start in a minute | Not started |
| 5 | Keeps your work | Not started |
| 6 | Public release | Not started |

## How to run it

From this folder: `python3 -m http.server 8765`, then open
<http://localhost:8765/>. Add `?mock=1` to the address for practice mode
(sample answers, no key, no network).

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

## Known gaps and risks

- No real Gemini answer has been seen yet (no key). The request format follows
  the documentation, and a made-up key is rejected as expected from a browser.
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
