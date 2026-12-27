# Pick Up Where You Left Off Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Reopen a recent PDF in one click, at the same place, with its notes.

**Architecture:** `js/recent.js` keeps the list (localStorage) and the copies (Cache Storage) and knows nothing about the
page. `js/recentview.js` draws the rows, on the start screen and behind the arrow beside Open PDF. `viewer.js` reports and
restores the place. `app.js` joins them in `openFile()`, so every way of opening a file returns to its place.

**Tech Stack:** Plain ES modules; `node --test` with a fake cache, localStorage and IndexedDB.

**Spec:** `docs/superpowers/specs/2026-12-27-look-recent-pdfs-sample-design.md`, section 2.

## Global Constraints

- 10 PDFs listed, 100 MB a copy, 300 MB in all, the copy opened longest ago goes first.
- Storage names: `margin.recent.<digest>`, `margin.recentCleared`, `margin.keepRecent`; cache `margin-pdfs`, addresses
  `/margin-pdfs/<digest>` from the root of the site. Never renamed afterwards.
- Saving a place never lists a PDF. Notes always win over copies when storage is full.
- On-screen words as in the design. No new library. Stamp after changing a served file.

## Review Focus

1. "Delete all" while a copy is being written, or while a full note save is being tried again: nothing comes back.
2. A tab that was busy during "Delete all" writes its old entry back: it is ignored (each entry carries the clearing's id).
3. Two rows clicked quickly: the last one opens, even if its copy is read more slowly.
4. Closing the tab while pages of different sizes are still settling: the earlier place is kept.
5. A large PDF chosen again, but a different file: the reader is told, and not left on page 1 wondering.

### Task 1: `js/recent.js`

**Files:** Create `js/recent.js`, `tests/recent.test.mjs`.

**Produces:** `list() -> [{ id, name, size, pages, page, place, openedAt, kept, sample }]` newest first;
`placeOf(id)`; `opened({ id, name, size, pages, sample })`; `moved(id, { page, place })`; `keep(id, file)`;
`copyOf(id) -> Blob | null`; `remove(id) -> { done, undo } | null`; `clear() -> whether the copies are gone`;
`dropCopies()`; `tidy()`; `keeping()`; `setKeeping(on)`; `watch(fn)`.

- [ ] Failing tests for the limits, the review-focus races, refusals (no cache, no localStorage, damaged entry), Undo
  withdrawn by `clear()` and by the setting, and addresses that do not depend on the page's folder.
- [ ] Write it.

### Task 2: Notes come first (`js/store.js`)

**Produces:** `whenFull(fn)`: asked once to make room when a note does not fit, and the note is then tried once more.

- [ ] Failing tests with a small fake IndexedDB (`tests/fakeidb.mjs`): full once, saved after `fn`; "Delete all" during
  `fn`, not saved; saved answers never call `fn`.
- [ ] Read `expected` once, for both tries. Take the error from the failed request, as the transaction has none yet.

### Task 3: The place (`js/viewer.js`)

**Consumes:** nothing. **Produces:** `createViewer(..., { onPlace })` with `{ page, place: { pageNumber, left, top, scale } }`;
`open(data, ready)`, where `ready()` resolves `false` (do not show it) or the place to start at (`null`: the first page).

- [ ] Set it at `pagesinit` and, if the pages differ in size, again at `pagesloaded` unless the reader has moved.
- [ ] Report nothing until then.

### Task 4: What the reader sees

**Files:** `js/recentview.js`, `js/sidebar.js` (`closingMenu`, shared by both menus), `js/welcome.js`, `js/settings.js`,
`js/app.js`, `index.html`, `css/style.css`, a comment in `sw.js`.

- [ ] Start-screen list, toolbar arrow, × with Undo in the row, "you will be asked for the file", the tick box, "Delete all"
  and its three outcomes, privacy wording.

### Task 5: Try it in the browser, write it down, commit

- [ ] Headless Chrome: reopen at fit width and at another zoom, mixed page sizes, Undo, two tabs, tick box, 390 px,
  keyboard only, both modes, a very long name.
- [ ] README, ROADMAP 117, CONTRIBUTING, CLAUDE.md, BUG_FIXES; full suite; commit.
