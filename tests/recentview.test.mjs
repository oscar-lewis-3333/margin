import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";

globalThis.BroadcastChannel = undefined; // store.js would open one, and Node would wait for it
const { detailOf, removedWords, askAgainWords, titleOf } = await import("../js/recentview.js");

const YEAR = new Date().getFullYear();
const item = { id: "a", name: "Lecture 7.pdf", page: 12, pages: 48, openedAt: new Date(YEAR, 11, 3, 12).getTime(), kept: true };

test("a row says where the reader was, what they have there, and whether the file will be asked for", () => {
  assert.equal(detailOf(item, { notes: 5, cards: 0 }), "Page 12 of 48 · 5 notes · opened 3 Dec");
  assert.equal(detailOf(item, { notes: 1, cards: 3 }), "Page 12 of 48 · 1 note · flashcards · opened 3 Dec");
  assert.equal(detailOf(item), "Page 12 of 48 · opened 3 Dec");
  assert.equal(detailOf({ ...item, kept: false }, { notes: 0, cards: 0 }), "Page 12 of 48 · you will be asked for the file");
  assert.equal(detailOf({ ...item, kept: false, sample: true }), "Page 12 of 48 · opened 3 Dec");
});

test("removing says only what happened", () => {
  assert.equal(removedWords(item, { notes: 5, cards: 0 }), "Removed “Lecture 7” from this list and deleted this browser's copy. Its 5 notes are still saved here.");
  assert.equal(removedWords(item, { notes: 1, cards: 0 }), "Removed “Lecture 7” from this list and deleted this browser's copy. Its note is still saved here.");
  assert.equal(removedWords(item, { notes: 1, cards: 2 }), "Removed “Lecture 7” from this list and deleted this browser's copy. Its note and its flashcards are still saved here.");
  assert.equal(removedWords(item, { notes: 0, cards: 2 }), "Removed “Lecture 7” from this list and deleted this browser's copy. Its flashcards are still saved here.");
  assert.equal(removedWords({ ...item, kept: false }), "Removed “Lecture 7” from this list.");
  assert.equal(removedWords(item, null, false), "Removed “Lecture 7” from this list, but this browser would not delete its copy.");
});

test("asking for the file again promises a page only when there is one to go back to", () => {
  assert.equal(askAgainWords(item), "Choose the same file again to go back to page 12.");
  assert.equal(askAgainWords({ ...item, page: 1 }), "Choose the same file again to open it.");
  assert.equal(titleOf("Notes.PDF"), "Notes");
  assert.equal(titleOf(".pdf"), ".pdf");
});
