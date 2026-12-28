import "./setup.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installIndexedDB } from "./fakeidb.mjs";

const { stores, fullFor, close } = installIndexedDB();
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

test("a connection the browser has closed is opened again, whether or not it said so", async () => {
  for (const tell of [true, false]) {
    await store.saveNote({ id: "n", docId: "d" });
    close(tell);
    assert.ok(await store.saveNote({ id: "n2", docId: "d" }));
    close(tell);
    assert.equal(await store.countNotes(), 2);
    close(tell);
    await store.deleteNote("n2");
    close(tell);
    await store.deleteEverything();
    assert.equal(stores.notes.size, 0);
  }
});

test("storage emptied by the browser is not taken for another tab's Delete all", async () => {
  await store.deleteEverything(); // leaves its mark, which this tab knows
  let forgot = 0;
  store.watchDeletions(() => { forgot++; });
  stores.answers.clear();
  stores.notes.clear();
  close(true);
  assert.ok(await store.saveNote({ id: "n", docId: "d" }));
  assert.equal(forgot, 0);
  stores.answers.set("deleted-all", { key: "deleted-all", id: "another tab's" });
  assert.equal(await store.saveNote({ id: "n3", docId: "d" }), null, "a real one still is");
  assert.equal(forgot, 1);
});
