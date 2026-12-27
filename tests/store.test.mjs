import "./setup.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installIndexedDB } from "./fakeidb.mjs";

const { stores, fullFor } = installIndexedDB();
globalThis.BroadcastChannel = undefined; // it would keep Node waiting
const store = await import("../js/store.js");

let asked;
beforeEach(() => { stores.notes.clear(); fullFor(0); asked = 0; store.whenFull(async () => { asked++; }); });

test("a note that does not fit has room made for it and is saved", async () => {
  fullFor(1);
  assert.deepEqual(await store.saveNote({ id: "n", docId: "d" }), { id: "n", docId: "d" });
  assert.equal(asked, 1);
  assert.equal(stores.notes.size, 1);
});

test("room is asked for once; if the note still does not fit, that is reported", async () => {
  fullFor(5);
  await assert.rejects(store.saveNote({ id: "n", docId: "d" }), { name: "QuotaExceededError" });
  assert.equal(asked, 1);
});

test("everything deleted while room is being made: the note is not written back", async () => {
  await store.countNotes(); // the database is open, so the save knows what it began under
  fullFor(1);
  store.whenFull(() => store.deleteEverything());
  assert.equal(await store.saveNote({ id: "n", docId: "d" }), null);
  assert.equal(stores.notes.size, 0);
});

test("a note that fits, and an answer saved to save time, never cost a copy of a PDF", async () => {
  await store.saveNote({ id: "n", docId: "d" });
  await store.saveAnswer("k", { answer: "a" });
  assert.equal(asked, 0);
});

test("a document's notes are counted apart from its flashcard sections", async () => {
  await store.saveNote({ id: "1", docId: "d", selection: {} });
  await store.saveNote({ id: "2", docId: "d", selection: { section: true } });
  await store.saveNote({ id: "3", docId: "other", selection: {} });
  assert.deepEqual(await store.tallyFor("d"), { notes: 1, cards: 1 });
});
