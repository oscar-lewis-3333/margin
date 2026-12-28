import "./setup.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installPage } from "./boot/fakedom.mjs";
import { installIndexedDB } from "./fakeidb.mjs";

// The real saving code over a pretend database, with stand-in cards.
installPage({ search: "" });
const { stores, refuseDeletes } = installIndexedDB();
globalThis.BroadcastChannel = undefined; // it would keep Node waiting
const { createPersistence } = await import("../js/persistence.js");
const { kindOf } = await import("../js/notemodel.js");
const { jobs } = await import("../js/jobs.js");

const doc = { id: "doc", name: "a.pdf" };
const entries = new Map();
const notices = [];
const { persistNote, removeNote } = createPersistence({
  storageProblem: () => assert.fail("storage"), forgotten: () => false, entries, noteActions: () => [], refreshExport() {}, showAnswer() {}, refreshMenus() {},
  markers: { remove() {}, add() {} }, markerOf: () => ({}), restoreCard: (note) => { const back = answered(); entries.set(note.id, Object.assign(back, { note })); return back; }, discardNote() {}, sidebar: { notice: (text, action) => notices.push({ text, action }) }, era: 1, doc,
});
function answered(key = "same") {
  const card = { gone: false, ownText: () => "", setTitle() {}, setActions() {}, setWhen() {}, setOwn() {}, reveal() {}, remove() { card.gone = true; }, hasSection: () => true, section: () => ({ chat: card.chat }),
    chat: { draft: () => ({ text: card.typed || "", pictures: [] }), setDraft: ({ text }) => { card.typed = text; } } };
  const entry = { selection: { text: "a", firstPage: 1, lastPage: 1, anchor: { page: 1, marks: [] } }, note: null, title: "", kinds: {}, card, era: 1, doc, image: null };
  Object.assign(kindOf(entry, "intuition"), { answer: "x", requestKey: key, provider: "p", model: "m" });
  return entry;
}
beforeEach(() => { entries.clear(); stores.notes.clear(); jobs.clear(); notices.length = 0; refuseDeletes(false); });

test("84: a live answer is saved before its request is off the list, and is still settled against its twin", async () => {
  await persistNote(answered());
  const later = answered();
  jobs.add({ entry: later, mode: "intuition" }); // as in ask(): its answer is in, and it is about to be let go
  await persistNote(later);
  assert.ok(later.card.gone);
  assert.equal(stores.notes.size, 1);
});

test("84: a note with more on its way is not taken for a twin", async () => {
  await persistNote(answered());
  const asking = answered();
  kindOf(asking, "define").busy = true;
  jobs.add({ entry: asking, mode: "define" });
  const chatting = answered();
  kindOf(chatting, "intuition").chatJob = {};
  jobs.add({ entry: chatting, mode: "intuition" });
  const naming = answered();
  jobs.add({ entry: naming }); // a request for the note itself
  for (const entry of [asking, chatting, naming]) {
    await persistNote(entry);
    assert.ok(!entry.card.gone);
  }
  assert.equal(stores.notes.size, 4);
});

const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

test("a deleted note comes back with what was typed under it", async () => {
  const entry = answered();
  await persistNote(entry);
  entry.card.typed = "x = 4";
  await removeNote(entry);
  await settled();
  assert.equal(stores.notes.size, 0);
  await notices.at(-1).action.run();
  assert.equal(stores.notes.size, 1);
  assert.equal([...entries.values()][0].card.typed, "x = 4");
});

test("a note this browser never saved can be brought back too", async () => {
  await removeNote(answered());
  assert.equal(notices.length, 1);
  await notices[0].action.run();
  assert.equal(entries.size, 1);
});

test("a deletion the browser refuses is not reported as done", async () => {
  const entry = answered();
  await persistNote(entry);
  refuseDeletes(true);
  await removeNote(entry);
  await settled();
  assert.match(notices.at(-1).text, /would not let Margin delete/);
  assert.ok(notices.at(-1).action, "its Undo is still there");
});
