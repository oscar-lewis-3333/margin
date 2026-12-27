# Calmer Interface Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show each control only when it does something, without removing a feature.

**Architecture:** The rules for what is shown are pure functions in a new `js/calm.js`, tested in Node. `index.html` moves controls but keeps their ids, so existing listeners keep working. `settings.js`, `sidebar.js` and `app.js` apply the rules.

**Tech Stack:** Plain HTML, CSS and ES modules; `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-23-calmer-interface-design.md`

## Global Constraints

- No build step, package manager, framework or new library.
- Never rename a `margin.*` storage key.
- Colours only from the variables at the top of `css/style.css`.
- User-facing text is plain English. Code comments are short `//` lines that say why.
- Run `node tools/stamp.mjs` after changing a served file; a new JS file does not load until then.
- Every task ends with `sh tests/run.sh` passing. Commit only if the owner has asked for commits.

## Review Focus

1. "Choose the kind after each highlight" switched on with a PDF open: the pickers go at once (Task 1).
2. An answer that was cut off: Try again is still a visible button (Task 3).
3. Delete explanation from the menu: the question points at the menu and Undo works (Task 3).
4. A long "Other" summary description inside the closed fold: its box is full height once opened (Task 4).
5. A narrow screen: opening a PDF does not cover it with the panel (Task 2).

---

### Task 1: Pickers and the chooser

**Files:** Create `js/calm.js`, `tests/calm.test.mjs`. Modify `index.html`, `js/settings.js`, `js/app.js`, `js/sidebar.js`, `css/style.css`.

**Interfaces (produces, in `js/calm.js`):**
- `panelTools({ chooseKind, chooseSummary, kind }) -> { kind, summary, code }` (booleans; the `kind` passed in is a stored mode id, `"python"` for any code language)
- `splitKinds(kinds) -> { first, more }` (arrays of `{ id, label }`)

- [ ] **Step 1:** Write the failing tests:

```js
const show = (kind, chooseKind = false, chooseSummary = false) => panelTools({ kind, chooseKind, chooseSummary });
assert.deepEqual(show("intuition"), { kind: true, summary: false, code: false });
assert.deepEqual(show("summary"), { kind: true, summary: true, code: false });
assert.deepEqual(show("summary", false, true), { kind: true, summary: false, code: false });
assert.deepEqual(show("python"), { kind: true, summary: false, code: true });
for (const { id } of MODES) assert.deepEqual(show(id, true), { kind: false, summary: false, code: false });
const { first, more } = splitKinds(MODES);
assert.deepEqual(first.map((k) => k.id), ["intuition", "define", "why"]);
assert.deepEqual([...first, ...more], MODES); // nothing lost
```

- [ ] **Step 2:** Run `sh tests/run.sh`. Expected: `calm.test.mjs` fails, module not found.
- [ ] **Step 3:** Write `js/calm.js`.
- [ ] **Step 4:** In `index.html`, give the pickers the row ids `toolKind`, `toolLength`, `toolType` and `toolCode`, and remove `panelLanguage` with its label. Remove it from `languageBoxes` in `settings.js`.
- [ ] **Step 5:** Add an `onChoices` callback to `initSettings`, called when `chooseMode` or `chooseSummaryLength` changes. In `app.js`, `showTools()` sets `hidden` on the four rows and on `.sidebar-tools` when all are hidden. Call it at start-up, on `onChoices` and when `modeSelect` changes.
- [ ] **Step 6:** In `handle()`, pass the first kinds as choices and the others as `more`. `setPending` gains the option `more = []`: a "More…" button that replaces itself with those buttons and focuses the first, keeping typed text in the own-note box.
- [ ] **Step 7:** Stamp, then run `sh tests/run.sh`. Expected: all pass.

### Task 2: First screen, top bar and panel menu

**Files:** Modify `index.html`, `js/sidebar.js`, `js/app.js`, `css/style.css`, `README.md`, `tests/calm.test.mjs`.

**Interfaces (produces):** `sidebar.documentOpened()`, which shows the panel's button and opens the panel by today's rule (`narrow() ? false : recall(OPEN_KEY) !== "0"`) without saving a preference.

- [ ] **Step 1:** Write failing tests that read `index.html`: `zoomFit` is absent; `zoomLevel` is a `<button>`; `sidebarToggle` starts `hidden`; `bulkBtn`, `addPageNote` and `exportNotes` are inside `<details id="panelMore">`.
- [ ] **Step 2:** Run `sh tests/run.sh`. Expected: those tests fail.
- [ ] **Step 3:** Make `zoomLevel` a button titled "Fit width" that calls `viewer.fitWidth`.
- [ ] **Step 4:** Add `<details id="panelMore" hidden>` with the summary "More" to `.sidebar-head`, holding the three buttons with their ids. Remove `pageNoteRow`. Show `panelMore` where `pageNoteRow` was shown. Close it on a choice, on Escape (focus returns to the summary) and on a press outside it.
- [ ] **Step 5:** Start with the panel closed. Call `sidebar.documentOpened()` in the open-PDF function after `viewer.open`.
- [ ] **Step 6:** In `README.md`, change "Use **Export notes**" to "Use **More › Export notes**"; make the same change in the Privacy window.
- [ ] **Step 7:** Stamp, then run `sh tests/run.sh`. Expected: all pass.

### Task 3: Buttons under an answer

**Files:** Modify `js/calm.js`, `js/app.js`, `js/sidebar.js`, `tests/calm.test.mjs`.

**Interfaces (produces):** `tuckAway(items, { keepRetry }) -> items`. Items are today's `{ label, run, primary }` or `{ label, choices, onChoose }`. `fillActions` calls `onChoose(id, menu)`, where `menu` is the `<select>`.

- [ ] **Step 1:** Write failing tests. For Ask a follow-up, Try again, Think harder (slower), Delete explanation: the result's labels are Ask a follow-up, Think harder (slower), More…, whose choices are Try again and Delete explanation. With `keepRetry: true`, Try again stays a button. With neither tucked item present, there is no More…. Choosing Delete explanation calls its `run` with the menu passed to `onChoose`.
- [ ] **Step 2:** Run `sh tests/run.sh`. Expected: those tests fail.
- [ ] **Step 3:** Write `tuckAway`. Apply it to the list `kindActions` returns, with `keepRetry: !!k.cutOff || hasBareMaths(k.answer)`. Pass the menu in `fillActions`.
- [ ] **Step 4:** Stamp, then run `sh tests/run.sh`. Expected: all pass.

### Task 4: Settings

**Files:** Modify `index.html`, `js/settings.js`, `css/style.css`, `tests/calm.test.mjs`.

- [ ] **Step 1:** Write failing tests that read `index.html`: `providerSelect`, `keyInput`, `readerLevel` and `teachingStyle` come before `<details id="moreSettings">`; `modelChoice`, `summaryLength`, `answerLanguage`, `autoExplain` and `testing` come after it opens and before it closes.
- [ ] **Step 2:** Run `sh tests/run.sh`. Expected: those tests fail.
- [ ] **Step 3:** Move the markup. In `open(focus)`, set `moreSettings.open = focus === "switch"` before focusing. On the fold's `toggle`, refit `summaryOwn`, because a hidden box measures as zero height.
- [ ] **Step 4:** Stamp, then run `sh tests/run.sh`. Expected: all pass.

### Task 5: Check in a real browser

**Files:** Modify `ROADMAP.md` (decision 115: the rule and the table from the spec). The browser script stays outside the repo.

- [ ] **Step 1:** With `?mock=1` in Chromium, check each Review Focus line and every row of the spec's table. Repeat the first screen, one answer, the chooser and Settings in dark mode and at 390 px wide.
- [ ] **Step 2:** Press every moved control once and confirm it still does its job.
- [ ] **Step 3:** Run `sh tests/run.sh`. Report Safari and touch as not tested.
