// The box for typing working under Hints: text where maths goes between dollar signs, the way a reply
// is written ("Suppose $\pi \cdot R = c$, then ..."). A finished formula is shown typeset, in the box,
// in place; put the caret in it (click it, or arrow into it) and it turns back into its dollar-sign
// source to edit, with the typeset version in a strip above. Around the box:
//   - typing $ opens a pair and puts you between them; typing $ again closes it and typesets it;
//   - Text and Maths buttons say which you are in, and switch;
//   - a maths keypad inserts pieces of LaTeX (a fraction, a root, Greek letters) at the caret.
//
// How it works: the box is one div per line. A typeset formula is a span that cannot be edited, which
// remembers its source in data-raw. The text of the box ("value") is the lines' text with each such
// span replaced by its source. Ordinary typing and deleting are the browser's own. Everything else
// (a key, Enter, paste, undo, moving into a formula) works on that text: compute the new text and
// caret, then draw the whole box again from it.
import katex from "katex";
import {
  MAX_WORKING_CHARS, mathSpans, inMaths, fitsPair, dollarEdit, keyEdit, emptyPairEdit, tabEdit, leaveMaths, autoStep, renderPlan,
} from "./working.js";
import { KEYPAD_TABS } from "./keyboard.js";

const ZW = "\u200b"; // keeps a place for the caret beside a typeset formula
const strip = (s) => s.replace(/\u200b/g, "");
const isFormula = (n) => !!n && n.nodeType === 1 && n.classList.contains("cm");
const openOf = (raw) => (raw.startsWith("$$") ? 2 : 1);

// The HTML of some maths source, or null when it is not complete enough to typeset. Remembered, since
// the box is drawn again often.
const typeset = (() => {
  const cache = new Map();
  return (math) => {
    if (cache.has(math)) return cache.get(math);
    let html = null;
    try { html = katex.renderToString(math, { throwOnError: true }); } catch { /* not complete yet */ }
    if (cache.size > 300) cache.clear();
    cache.set(math, html);
    return html;
  };
})();
const typesets = (math) => !!typeset(math);
export const FULL = `The box holds up to ${MAX_WORKING_CHARS.toLocaleString("en")} characters, so some of what you added was left out.`;

// The text of some DOM: its text, and a formula span's source. Lines (in a copied selection) are
// joined with newlines.
function source(parent) {
  let s = "";
  let first = true;
  for (const n of parent.childNodes) {
    if (n.nodeType === 3) s += strip(n.data);
    else if (isFormula(n)) s += n.getAttribute("data-raw");
    else if (n.nodeName === "DIV") { if (!first) s += "\n"; s += source(n); }
    else if (n.nodeType === 1 && n.nodeName !== "BR") s += source(n);
    first = false;
  }
  return s;
}

// makeButton: the side panel's own. takesPictures: the code around it handles a pasted picture (Hints);
// any other box refuses it. Returns { root, peek, bar, pad }: the box, the strip above it
// showing the formula being edited, the strip of buttons, and the keypad.
export function createComposer({ makeButton, takesPictures = false }) {
  const root = document.createElement("div");
  root.className = "chat-box composer-box";
  root.contentEditable = "true";
  root.setAttribute("role", "textbox");
  root.setAttribute("aria-multiline", "true");
  root.dir = "auto";

  const lines = () => [...root.children];
  const valueOf = () => source(root); // text typed into an emptied box lies there bare until tidy() gives it a line

  // ---- the caret, as a position in the text ----
  const selection = () => {
    const s = typeof getSelection === "function" ? getSelection() : null;
    return s && s.rangeCount && root.contains(s.anchorNode) ? s : null;
  };
  // Where a DOM position is, counted in the text.
  function indexAt(node, offset) {
    if (node === root) {
      let n = 0;
      lines().slice(0, offset).forEach((l) => { n += source(l).length + 1; });
      return n;
    }
    let line = node;
    while (line && line.parentNode !== root) line = line.parentNode;
    if (!line) return 0;
    let n = 0;
    for (const l of lines()) {
      if (l === line) break;
      n += source(l).length + 1;
    }
    const r = document.createRange();
    r.setStart(line, 0);
    r.setEnd(node, offset);
    const holder = document.createElement("div");
    holder.append(r.cloneContents());
    return n + source(holder).length;
  }
  function range() {
    const s = selection();
    if (!s) return null;
    const r = s.getRangeAt(0);
    return [indexAt(r.startContainer, r.startOffset), indexAt(r.endContainer, r.endOffset)];
  }

  // ---- drawing the box from its text ----
  function formulaEl(raw, html, partial, close) {
    const el = document.createElement("span");
    el.className = "cm";
    if (partial) el.setAttribute("data-partial", "1");
    if (close) { el.setAttribute("data-close", "1"); el.title = "The maths is still open: type $ or press → to finish it"; }
    el.contentEditable = "false";
    el.setAttribute("data-raw", raw);
    el.innerHTML = html;
    return el;
  }
  // One line: closed formulas that the caret is not inside are typeset. Returns where the caret goes.
  function drawLine(text, caret) {
    const line = document.createElement("div");
    line.className = "cl";
    if (!text) { line.append(document.createElement("br")); return { line, at: caret >= 0 ? [line, 0] : null }; }
    let at = null;
    const addText = (str, start) => {
      const n = document.createTextNode(str || ZW);
      line.append(n);
      if (!at && caret >= start && caret <= start + str.length) at = [n, str ? caret - start : 1];
    };
    let done = 0;
    for (const p of renderPlan(text, caret, typesets)) {
      addText(text.slice(done, p.start), done);
      line.append(formulaEl(p.raw, p.close ? "" : typeset(p.math), p.partial, p.close));
      done = p.end;
    }
    addText(text.slice(done), done);
    return { line, at };
  }
  // Draws everything again, with the caret at a position in the text (-1: none).
  function draw(text, caret = -1) {
    let pos = 0;
    let place = null;
    const out = text.split("\n").map((t) => {
      const inLine = caret >= pos && caret <= pos + t.length;
      const d = drawLine(t, inLine ? caret - pos : -1);
      if (inLine && !place) place = d.at;
      pos += t.length + 1;
      return d.line;
    });
    root.replaceChildren(...out);
    if (place && caret >= 0) {
      getSelection().collapse(place[0], place[1]);
      (place[0].nodeType === 3 ? place[0].parentNode : place[0]).scrollIntoView?.({ block: "nearest" });
    }
    updateState();
  }

  // ---- history (the browser's own cannot see changes made by drawing the box again) ----
  let past = [{ text: "", caret: 0 }];
  let now = 0;
  let stamp = 0;
  let typing = false;
  function remember(joinTyping) {
    const text = valueOf();
    if (text === past[now].text) return;
    const caret = range()?.[0] ?? text.length;
    const t = Date.now();
    if (joinTyping && typing && now === past.length - 1 && t - stamp < 700) past[now] = { text, caret };
    else { past = past.slice(0, now + 1); past.push({ text, caret }); now = past.length - 1; }
    typing = !!joinTyping;
    stamp = t;
  }
  function travel(step) {
    remember(false);
    const to = now + step;
    if (to < 0 || to >= past.length) return;
    now = to;
    typing = false;
    draw(past[now].text, past[now].caret);
    root.dispatchEvent(new Event("input", { bubbles: true }));
  }

  // The box holds no more. The chat says so in its own line; any other box says it here.
  function full() {
    if (root.dispatchEvent(new Event("limit", { cancelable: true }))) tell(FULL);
  }
  // Replaces the whole text and puts the caret in it.
  function change(text, caret) {
    if (text.length > MAX_WORKING_CHARS) { full(); return false; }
    remember(false);
    draw(text, caret);
    remember(false);
    root.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  // Runs an edit (from working.js) on the text and the selection.
  function edit(fn, at = range()) {
    const text = valueOf();
    const [a, b] = at || [text.length, text.length];
    const done = fn(text, a, b);
    return !!done && change(done.text, done.caret);
  }
  // Inserts at the caret. What does not fit under the limit is left out (cut at the end of a line if it
  // can be), and the reader is told. at: where, if not at the caret.
  function insertText(s, at) {
    let cut = false;
    const done = edit((t, a, b) => {
      const room = MAX_WORKING_CHARS - (t.length - (b - a));
      let add = s;
      if (add.length > room) {
        cut = true;
        const end = add.lastIndexOf("\n", Math.max(room, 0));
        add = end > 0 ? add.slice(0, end) : add.slice(0, Math.max(room, 0));
        if (/[\ud800-\udbff]$/.test(add)) add = add.slice(0, -1); // not half a character
      }
      return add || !s ? { text: t.slice(0, a) + add + t.slice(b), caret: a + add.length } : null;
    }, at);
    if (cut) full(); // after the input event, which clears the chat's notes
    return done;
  }
  // A move of the caret that is not an edit: no history entry.
  const moveTo = (caret) => draw(valueOf(), caret);

  // Typed and deleted text is the browser's own work; afterwards the box is tidied, and any formula
  // just finished is typeset.
  function tidy() {
    if (!root.firstChild || [...root.childNodes].some((n) => n.nodeName !== "DIV")) {
      draw(valueOf(), range()?.[0] ?? -1);
      return;
    }
    for (const l of lines()) {
      l.className = "cl";
      if (!l.firstChild) l.append(document.createElement("br"));
    }
  }
  // Whether some closed formula that the caret is not inside is still shown as source.
  function stale(caret) {
    let pos = 0;
    for (const l of lines()) {
      const t = source(l);
      // Words deleted from in front of a formula can leave a line break there.
      if (t && [...l.childNodes].some((n) => n.nodeName === "BR" && n.nextSibling)) return true;
      const c = caret >= pos && caret <= pos + t.length ? caret - pos : -1;
      const want = renderPlan(t, c, typesets).map((p) => p.raw).join("\u0000");
      if (want !== [...l.querySelectorAll(".cm")].map((f) => f.getAttribute("data-raw")).join("\u0000")) return true;
      pos += t.length + 1;
    }
    return false;
  }
  let composing = false;
  let frame = 0;
  function settle(focusLeft) {
    frame = 0;
    if (composing) return;
    tidy();
    const r = range();
    if (focusLeft) { if (stale(-1)) draw(valueOf(), -1); }
    else if (r && r[0] === r[1] && stale(r[0])) draw(valueOf(), r[0]);
    updateState();
  }
  const later = () => { if (!frame) frame = requestAnimationFrame(() => settle(false)); };

  root.addEventListener("compositionstart", () => { composing = true; });
  root.addEventListener("compositionend", () => { composing = false; later(); });
  let auto = null; // the last word given a slash by typing it (see autoStep)
  root.addEventListener("input", (e) => {
    if (!composing) {
      remember(true);
      const kind = e.inputType === "insertText" && /^[A-Za-z]$/.test(e.data || "") ? "insert" : e.inputType === "deleteContentBackward" ? "delete" : "";
      const r = kind ? range() : null;
      const step = r && r[0] === r[1] ? autoStep(valueOf(), r[0], auto, kind) : null;
      if (step) auto = step.auto;
      // Undo gives back the word as it was typed.
      if (step?.text !== undefined) { remember(false); draw(step.text, step.caret); remember(false); }
    }
    later();
    updateState();
  });
  // Watched only while the box has focus: a box that is closed or deleted is not kept alive by the page.
  const moved = () => { if (selection()) later(); };
  // Where the caret was when the box lost focus: the buttons below the box put their text there.
  let left = null;
  root.addEventListener("focusin", () => { left = null; document.addEventListener("selectionchange", moved); later(); });
  root.addEventListener("focusout", () => {
    if (root.contains(document.activeElement)) return;
    left = range()?.[0] ?? null; // before the box is drawn again
    document.removeEventListener("selectionchange", moved);
    settle(true);
  });

  // Where one $ has just stepped over a closing $$: typed as two, the second is part of it, not a new pair.
  let stepped = null;
  // A $ is typed; Enter starts a line. Handled before the browser acts, so phones' keyboards work too.
  root.addEventListener("beforeinput", (e) => {
    if (e.isComposing) return;
    const type = e.inputType || "";
    if (type === "historyUndo") { e.preventDefault(); travel(-1); }
    else if (type === "historyRedo") { e.preventDefault(); travel(1); }
    else if (type === "insertText" && e.data === "$") {
      e.preventDefault();
      const r = range();
      const text = valueOf();
      const rest = stepped && r && r[0] === r[1] && stepped.caret === r[0] && stepped.text === text;
      stepped = null;
      if (rest) return;
      edit(dollarEdit);
      const at = range();
      if (r && at && r[0] === r[1] && at[0] - r[0] === 2 && valueOf() === text) stepped = { text, caret: at[0] };
    }
    else if (type === "insertParagraph" || type === "insertLineBreak") { e.preventDefault(); insertText("\n"); }
    else if (type === "insertText" || type === "insertReplacementText") {
      const [a, b] = range() || [0, 0];
      if (valueOf().length - (b - a) >= MAX_WORKING_CHARS) { e.preventDefault(); full(); }
    } else if (type === "insertFromDrop") {
      e.preventDefault();
      const at = e.getTargetRanges?.()[0];
      const text = (e.dataTransfer?.getData("text/plain") || "").replace(/\r\n?/g, "\n");
      if (!at || !text) return;
      const i = indexAt(at.startContainer, at.startOffset);
      insertText(text, [i, i]);
    } else if (type.startsWith("format") || type === "deleteByDrag") e.preventDefault(); // a dragged selection is copied, never moved
  });

  // The formula right beside the caret (nothing but the placeholder character between), or null.
  function beside(dir) {
    const s = selection();
    if (!s || !s.isCollapsed) return null;
    const n = s.anchorNode;
    const o = s.anchorOffset;
    if (n.nodeType === 3) {
      if (strip(dir < 0 ? n.data.slice(0, o) : n.data.slice(o))) return null;
      const next = dir < 0 ? n.previousSibling : n.nextSibling;
      return isFormula(next) ? next : null;
    }
    const next = n.childNodes[dir < 0 ? o - 1 : o];
    return isFormula(next) ? next : null;
  }
  // Where the caret goes to be just inside the end of a formula: before its closing $, or, for the typeset
  // start of one still being typed, before its last character.
  const inside = (f, end) => (f.hasAttribute("data-partial") ? end - 1 : end - openOf(f.getAttribute("data-raw")));
  // A formula's start and end in the text.
  const where = (f) => {
    const start = indexAt(f.parentNode, [...f.parentNode.childNodes].indexOf(f));
    return [start, start + f.getAttribute("data-raw").length];
  };

  root.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    const key = e.key?.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && key === "z") { e.preventDefault(); travel(e.shiftKey ? 1 : -1); return; }
    if (e.ctrlKey && !e.metaKey && !e.altKey && key === "y") { e.preventDefault(); travel(1); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.shiftKey) {
      // Beside a typeset formula, an arrow goes into it: the source shows, the caret just inside.
      const f = beside(e.key === "ArrowLeft" ? -1 : 1);
      if (!f) return;
      e.preventDefault();
      const [start, end] = where(f);
      if (f.hasAttribute("data-close")) { moveTo(e.key === "ArrowRight" ? end : start); return; } // over the closing $ and out
      moveTo(e.key === "ArrowLeft" ? inside(f, end) : start + openOf(f.getAttribute("data-raw")));
    } else if (e.key === "Backspace" || e.key === "Delete") {
      // A whole typeset formula goes in one press.
      const f = beside(e.key === "Backspace" ? -1 : 1);
      if (f?.hasAttribute("data-close")) { e.preventDefault(); return; } // the closing $ stays
      if (f) {
        e.preventDefault();
        const [start, end] = where(f);
        const t = valueOf();
        // The typeset start of a formula being typed: one character goes, not the lot.
        if (f.hasAttribute("data-partial")) {
          if (e.key === "Backspace") change(t.slice(0, end - 1) + t.slice(end), end - 1);
          else moveTo(start + openOf(f.getAttribute("data-raw")));
        } else change(t.slice(0, start) + t.slice(end), start);
        return;
      }
      const r = range();
      const done = e.key === "Backspace" && r && r[0] === r[1] ? emptyPairEdit(valueOf(), r[0]) : null;
      if (done) { e.preventDefault(); change(done.text, done.caret); }
    } else if (e.key === "Tab" && !e.shiftKey) {
      const r = range();
      const done = r && r[0] === r[1] ? tabEdit(valueOf(), r[0]) : null;
      if (done) { e.preventDefault(); moveTo(done.caret); }
    }
  });

  // Clicking a typeset formula opens it for editing, with the caret at its end.
  root.addEventListener("mousedown", (e) => {
    const f = e.target?.closest?.(".cm");
    if (!f || !root.contains(f)) return;
    e.preventDefault();
    root.focus();
    moveTo(inside(f, where(f)[1]));
  });

  // Copying a selection that holds typeset maths gives its dollar-sign source.
  function selectedText() {
    const s = selection();
    if (!s || s.isCollapsed) return "";
    const holder = document.createElement("div");
    holder.append(s.getRangeAt(0).cloneContents());
    return source(holder);
  }
  root.addEventListener("copy", (e) => {
    const t = selectedText();
    if (!t) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", t);
  });
  root.addEventListener("dragstart", (e) => {
    const t = selectedText();
    if (t) e.dataTransfer.setData("text/plain", t);
  });
  root.addEventListener("cut", (e) => {
    const t = selectedText();
    if (!t) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", t);
    insertText("");
  });
  // A picture cannot be kept in the box's text, so it would be lost without a word.
  const refusal = document.createElement("p");
  refusal.className = "limit-note full";
  refusal.setAttribute("role", "alert");
  function tell(text) {
    refusal.textContent = text;
    root.after(refusal);
  }
  const refuse = () => tell("This box takes text only, so the picture was not added.");
  root.addEventListener("input", () => refusal.remove());
  const hasPicture = (data) => [...(data?.files || [])].some((f) => f.type.startsWith("image/"));
  // Words copied from a spreadsheet or Word come with a picture of them, and as HTML. A picture's file comes with its name only.
  const hasWords = (data) => !!data.getData("text/html") && !!data.getData("text/plain").trim();
  // Pasted text goes in as plain text. In the chat, a pasted picture is left for the chat to take.
  root.addEventListener("paste", (e) => {
    const data = e.clipboardData;
    if (!data || (takesPictures && hasPicture(data) && !hasWords(data))) return;
    e.preventDefault();
    const text = data.getData("text/plain").replace(/\r\n?/g, "\n");
    if (text) insertText(text);
    else if (hasPicture(data)) refuse();
  });
  // Marked as handled, so the app does not try to open the picture as a PDF.
  if (!takesPictures) root.addEventListener("drop", (e) => {
    if (!hasPicture(e.dataTransfer)) return;
    e.preventDefault();
    refuse();
  });

  // The box acts like a text box to the code around it.
  Object.defineProperties(root, {
    value: {
      get: valueOf,
      set(v) {
        draw(String(v ?? ""), -1);
        past = [{ text: valueOf(), caret: 0 }];
        now = 0;
        typing = false;
        refusal.remove();
      },
    },
    // Changes part of the text from outside while the reader may be typing: the caret stays with the
    // words it was among. A word being composed (Chinese, Japanese) is finished first.
    splice: {
      value(start, end, text) {
        if (composing) { root.addEventListener("compositionend", () => root.splice(start, end, text), { once: true }); return; }
        const at = document.activeElement === root ? range()?.[1] ?? -1 : -1;
        const was = valueOf();
        remember(false);
        draw(was.slice(0, start) + text + was.slice(end), at < 0 ? -1 : at < start ? at : at < end ? start + text.length : at + text.length - (end - start));
        remember(false);
      },
    },
    placeholder: {
      get() { return root.getAttribute("data-placeholder") || ""; },
      set(v) { root.setAttribute("data-placeholder", v); },
    },
  });

  // ---- the strip above the box: the formula being edited, typeset ----
  const peek = document.createElement("div");
  peek.className = "composer-peek";
  peek.setAttribute("aria-hidden", "true"); // the box itself holds the same text
  peek.hidden = true;
  let shown = "";
  function drawPeek(r) {
    let raw = "";
    if (r && r[0] === r[1]) {
      const t = valueOf();
      const start = t.lastIndexOf("\n", r[0] - 1) + 1;
      const end = t.indexOf("\n", start);
      const c = r[0] - start;
      raw = mathSpans(t.slice(start, end < 0 ? t.length : end)).find((s) => c > s.start && c < s.end)?.raw || "";
    }
    if (!raw) { peek.hidden = true; shown = ""; return; }
    peek.hidden = false;
    if (raw === shown) return;
    shown = raw;
    const html = typeset(raw.slice(openOf(raw), raw.length - openOf(raw)));
    if (html) { peek.className = "composer-peek"; peek.innerHTML = html; peek.title = ""; }
    else { peek.className = "composer-peek wait"; peek.title = "Not complete yet"; } // keeps the last good one
  }

  // ---- the strip under the box: which kind of typing this is, and the keypad ----
  const bar = document.createElement("div");
  bar.className = "composer-bar";
  const modes = document.createElement("div");
  modes.className = "composer-modes";
  modes.setAttribute("role", "group");
  modes.setAttribute("aria-label", "What you are typing");
  // What a button below the box acts on, and the box given focus. The place is found before focusing: a
  // browser may put the caret at the start of the box when it takes focus, and a box that was never used
  // has no caret of its own (its end is used).
  function place() {
    const r = document.activeElement === root ? range() : left !== null ? [Math.min(left, valueOf().length), Math.min(left, valueOf().length)] : null;
    root.focus();
    return r;
  }
  const textButton = makeButton("Text", () => { const r = place(); edit((t, a) => leaveMaths(t, a), r); });
  const mathButton = makeButton("Maths", () => {
    const r = place();
    const t = valueOf();
    const [a, b] = r || [t.length, t.length];
    if (inMaths(t, a)) return;
    // A selection that cannot go in one pair stays, and the pair opens after it.
    if (a === b || fitsPair(t, a, b)) edit(dollarEdit, [a, b]);
    else if (inMaths(t, b)) moveTo(b);
    else edit((s) => dollarEdit(s, b), [a, b]);
  });
  const padButton = makeButton("Maths keypad", () => {
    pad.hidden = !pad.hidden;
    if (!pad.hidden && !pad.firstChild) buildPad();
    updateState();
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
    b.addEventListener("click", () => { const r = place(); edit((t, a, z) => keyEdit(t, a, z, snippet), r); });
    return b;
  }

  function updateState() {
    const r = range();
    const text = valueOf();
    const maths = !!r && inMaths(text, r[0]);
    root.toggleAttribute("data-empty", text === "");
    textButton.classList.toggle("on", !maths);
    mathButton.classList.toggle("on", maths);
    textButton.setAttribute("aria-pressed", String(!maths));
    mathButton.setAttribute("aria-pressed", String(maths));
    padButton.setAttribute("aria-pressed", String(!pad.hidden));
    padButton.classList.toggle("on", !pad.hidden);
    drawPeek(r);
  }
  root.append(drawLine("", -1).line);
  root.setAttribute("data-empty", "");
  return { root, peek, bar, pad };
}
