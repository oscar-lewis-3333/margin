// The box for typing working under Hints: ordinary text where maths goes between dollar signs, the
// way a reply is written ("Suppose $\pi \cdot R = c$, then ..."). It is a plain text box, so typing,
// selecting and undo are the browser's own. Around it:
//   - the maths you have written is typeset underneath, as you type;
//   - typing $ opens a pair of dollar signs and puts you between them; typing $ again steps out;
//   - Text and Maths buttons say which you are in, and switch;
//   - a maths keypad inserts pieces of LaTeX (a fraction, a root, Greek letters) at the caret.
import katex from "katex";
import { MAX_WORKING_CHARS, parseLine, inMaths, afterMaths, expandSnippet, nextSlot, lineBounds } from "./working.js";
import { KEYPAD_TABS } from "./keyboard.js";

// makeButton: the side panel's own. Returns { root, preview, bar, pad }: the box, the typeset maths
// under it, the strip of buttons, and the keypad.
export function createComposer({ makeButton }) {
  const root = document.createElement("textarea");
  root.className = "chat-box composer-box";
  root.rows = 2;
  root.maxLength = MAX_WORKING_CHARS;
  root.dir = "auto";

  // Text put in at the caret (replacing any selection) the way typing would, so Ctrl+Z still works.
  // caret: where the caret goes, counted from where the text began.
  function insert(text, caret = text.length) {
    const start = root.selectionStart;
    root.focus();
    let done = false;
    try { done = document.execCommand("insertText", false, text); } catch { /* falls back below */ }
    if (!done) {
      root.setRangeText(text, root.selectionStart, root.selectionEnd, "end");
      root.dispatchEvent(new Event("input", { bubbles: true }));
    }
    root.setSelectionRange(start + caret, start + caret);
    update();
  }
  const moveTo = (pos) => { root.focus(); root.setSelectionRange(pos, pos); update(); };

  // A $ opens a pair and puts the caret between them; inside maths it steps out past the closing one
  // (or closes, if none is there). \$ is a dollar sign. Selected text is put inside a pair.
  function typeDollar() {
    const t = root.value;
    const a = root.selectionStart;
    const b = root.selectionEnd;
    if (a !== b) { insert("$" + t.slice(a, b) + "$"); return; }
    if (t[a - 1] === "\\") { insert("$"); return; }
    if (inMaths(t, a)) {
      if (t[a] === "$") moveTo(a + 1); else insert("$");
      return;
    }
    insert("$$", 1);
  }
  // From the keypad: a piece of LaTeX. Outside maths it is put in a pair of its own, or into the
  // maths just before the caret, so that several keys build one formula.
  function put(snippet) {
    const t = root.value;
    const pos = root.selectionStart;
    const selected = t.slice(pos, root.selectionEnd);
    const { text, slot } = expandSnippet(snippet, selected);
    const inside = slot < 0 ? text.length : slot;
    if (!selected && afterMaths(t, pos)) { root.setSelectionRange(pos - 1, pos - 1); insert(text, inside); return; }
    if (inMaths(t, pos)) { insert(text, inside); return; }
    insert("$" + text + "$", slot < 0 ? text.length + 2 : slot + 1);
  }
  root.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229 || e.altKey) return;
    const t = root.value;
    const a = root.selectionStart;
    if (e.key === "$" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); typeDollar(); }
    // Backspace in an empty pair takes both away.
    else if (e.key === "Backspace" && a === root.selectionEnd && t[a - 1] === "$" && t[a] === "$" && inMaths(t, a)) {
      e.preventDefault();
      root.setSelectionRange(a - 1, a + 1);
      if (!document.execCommand?.("delete")) { root.setRangeText("", a - 1, a + 1, "end"); root.dispatchEvent(new Event("input", { bubbles: true })); }
      update();
    }
    // Tab inside maths goes to the next empty {} (a fraction's denominator, say).
    else if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.metaKey && a === root.selectionEnd && inMaths(t, a)) {
      const next = nextSlot(t, a);
      if (next >= 0) { e.preventDefault(); moveTo(next); }
    }
  });

  // ---- the maths, typeset under the box ----
  const preview = document.createElement("div");
  preview.className = "composer-preview";
  preview.setAttribute("aria-hidden", "true"); // the box itself holds the same text
  preview.hidden = true;
  let drawing = 0;
  function drawPreview() {
    drawing = 0;
    const rows = root.value.split("\n").filter((l) => l.trim()).map(parseLine);
    if (!rows.some((segments) => segments.some((s) => s.math !== undefined))) { preview.hidden = true; return; }
    preview.hidden = false;
    preview.replaceChildren(...rows.map((segments) => {
      const line = document.createElement("div");
      line.className = "composer-preview-line";
      for (const s of segments) {
        const part = document.createElement("span");
        if (s.math === undefined) { part.textContent = s.text; line.append(part); continue; }
        try {
          katex.render(s.math, part, { throwOnError: true });
        } catch {
          // Half written, say \frac{1}{: left as it is, quietly, until it can be set.
          part.className = "composer-wait";
          part.textContent = s.math;
          part.title = "Not complete yet";
        }
        line.append(part);
      }
      return line;
    }));
  }

  // ---- the strip under the box: which kind of typing this is, and the keypad ----
  const bar = document.createElement("div");
  bar.className = "composer-bar";
  const modes = document.createElement("div");
  modes.className = "composer-modes";
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", "What you are typing");
  const textButton = makeButton("Text", () => {
    const t = root.value;
    const a = root.selectionStart;
    if (!inMaths(t, a)) { root.focus(); return; }
    const [, end] = lineBounds(t, a);
    const close = t.slice(a, end).search(/(^|[^\\])\$/);
    if (close >= 0) moveTo(a + close + (t[a + close] === "$" ? 1 : 2));
    else { moveTo(end); insert("$"); }
  });
  const mathButton = makeButton("Maths", () => { if (!inMaths(root.value, root.selectionStart)) typeDollar(); else root.focus(); });
  const padButton = makeButton("Maths keypad", () => {
    pad.hidden = !pad.hidden;
    if (!pad.hidden && !pad.firstChild) buildPad();
    update();
  });
  padButton.title = "Buttons for maths: numbers, functions, sets and logic, Greek letters";
  for (const b of [textButton, mathButton, padButton]) b.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the caret where it is
  modes.append(textButton, mathButton);
  bar.append(modes, padButton);

  // ---- the keypad ----
  const pad = document.createElement("div");
  pad.className = "composer-pad";
  pad.hidden = true;
  function buildPad() {
    const tabs = document.createElement("div");
    tabs.className = "composer-tabs";
    tabs.setAttribute("role", "tablist");
    const keys = document.createElement("div");
    keys.className = "composer-keys";
    const buttons = KEYPAD_TABS.map((tab, i) => {
      const b = makeButton(tab.label, () => show(i));
      b.title = tab.tip;
      b.setAttribute("role", "tab");
      b.addEventListener("pointerdown", (e) => e.preventDefault());
      return b;
    });
    tabs.append(...buttons);
    function show(i) {
      buttons.forEach((b, j) => { b.classList.toggle("on", i === j); b.setAttribute("aria-selected", String(i === j)); });
      keys.replaceChildren(...KEYPAD_TABS[i].rows.map((keysOfRow) => {
        const line = document.createElement("div");
        line.className = "composer-keyrow";
        for (const snippet of keysOfRow) line.append(key(snippet));
        return line;
      }));
    }
    pad.append(tabs, keys);
    show(0);
  }
  function key(snippet) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "composer-key";
    b.title = snippet.replace(/#[?0@]/g, "▢");
    b.setAttribute("aria-label", b.title);
    katex.render(snippet.replace(/#[?0@]/g, "\\square"), b, { throwOnError: false });
    b.addEventListener("pointerdown", (e) => e.preventDefault()); // the caret stays in the box
    b.addEventListener("click", () => put(snippet));
    return b;
  }

  function update() {
    if (!drawing) drawing = requestAnimationFrame(drawPreview);
    const maths = inMaths(root.value, root.selectionStart);
    textButton.classList.toggle("on", !maths);
    mathButton.classList.toggle("on", maths);
    textButton.setAttribute("aria-pressed", String(!maths));
    mathButton.setAttribute("aria-pressed", String(maths));
    padButton.setAttribute("aria-pressed", String(!pad.hidden));
    padButton.classList.toggle("on", !pad.hidden);
  }
  for (const event of ["input", "keyup", "click", "focus"]) root.addEventListener(event, update);
  document.addEventListener("selectionchange", () => { if (document.activeElement === root) update(); });
  update();
  return { root, preview, bar, pad };
}
