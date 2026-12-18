// While a reply arrives, what is shown must only grow. Text that appears and then
// disappears (a half-arrived mark, a label) is a flicker the reader sees.
import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { stripRung, splitTitle, readCheck } from "../js/prompt.js";

function flickers(full, shownAt) {
  const out = [];
  const final = shownAt(full.length).final;
  for (let i = 1; i <= full.length; i++) {
    const { shown, waiting } = shownAt(i);
    if (!waiting && !final.startsWith(shown)) out.push({ prefix: full.slice(0, i), shown });
  }
  return out;
}

test("a hint reply never shows a label that is then removed", () => {
  const replies = [
    "[[hint 2]] Try substituting $u = x^2$ first.", "**Hint 2 of 5:** Try substituting.", "Hint 3: Look at the limit.", "Rung 1. Think about symmetry.",
    "Hint: consider the derivative.", "Hello there, this is fine.", "Hints help.", "Run the numbers: 3 + 4.", "[Hint 4] Use induction.", "# Hint 2\nTry it.",
    "Hi! Think of a window.", "Hintsville is a place.", "(Hint 2) Try x.", "Rungs of a ladder are steps.", "**Hint 1:**\nUse a picture.",
  ];
  for (const t of replies) {
    const final = stripRung(t);
    assert.deepEqual(flickers(t, (i) => ({ shown: stripRung(t.slice(0, i), { arriving: true }), final })), [], t);
  }
});

test("a title line is never shown as part of the body while it arrives", () => {
  const replies = ["Title: Convolution smooths rough functions\n\nThe window is the stretch.", "**Title:** Heat flow\n\nBody text.", "Title: Short\nBody directly.", "The title of the book is long.", "T is a function.", "Titles are interesting\n\nbody", "title: lower case\n\nBody"];
  for (const t of replies) {
    const final = splitTitle(t, true).body;
    assert.deepEqual(flickers(t, (i) => { const r = splitTitle(t.slice(0, i), true); return { shown: r.body, waiting: r.waiting, final }; }), [], t);
    for (let i = 1; i <= t.length; i++) { const r = splitTitle(t.slice(0, i), true); assert.ok(!(r.waiting && r.body), `${t}@${i}: waiting with a body`); }
  }
});

const check = "Reading: x = 2, y = 3.\n\n[[verdict: partly]] [[route: other]] [[see hint 3]]\nYou slipped in line 2.";
test("a check's feedback does not show half a mark while it arrives (reading first, as the prompt asks)", { todo: "bug 58 in BUG_FIXES.MD" }, () => {
  const final = readCheck(check).feedback;
  assert.deepEqual(flickers(check, (i) => { const r = readCheck(check.slice(0, i), { arriving: true }); return { shown: r.feedback, waiting: r.waiting, final }; }), []);
});

test("a check's feedback is complete, and nothing is lost, once the whole reply has arrived", () => {
  const r = readCheck(check, { arriving: true });
  assert.equal(r.feedback, "You slipped in line 2.");
  assert.equal(readCheck(check).feedback, r.feedback);
});

test("a check with the marks put first does not show the start of 'Reading:' as feedback", { todo: "bug 58 in BUG_FIXES.MD" }, () => {
  const t = "[[verdict: correct]]\n[[route: same]]\nReading: a = 1\n\nWell done.";
  const final = readCheck(t).feedback;
  assert.deepEqual(flickers(t, (i) => { const r = readCheck(t.slice(0, i), { arriving: true }); return { shown: r.feedback, waiting: r.waiting, final }; }), []);
});
