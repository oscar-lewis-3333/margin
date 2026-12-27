import "./setup.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { installPage } from "./boot/fakedom.mjs";
import { installIndexedDB } from "./fakeidb.mjs";

// The real sample guide and the real saving code, with stand-in cards: what happens to a card, not how it looks.
installPage({ search: "" });
const { stores } = installIndexedDB();
globalThis.BroadcastChannel = undefined; // it would keep Node waiting
const { createPersistence } = await import("../js/persistence.js");
const { createSampleGuide } = await import("../js/sampleguide.js");
const { kindOf } = await import("../js/notemodel.js");
const { dropJobs } = await import("../js/jobs.js");
const { SAMPLE, selectionOf } = await import("../js/sample.js");
const { PLACES } = await import("../js/sampleanswers.js");

const doc = { id: SAMPLE.digest, name: SAMPLE.name };
const entries = new Map();
const hasAnswer = (entry) => Object.values(entry.kinds).some((k) => k.answer);
let started, menus, notice, keyButton;

function makeCard() {
  const sections = new Map();
  const card = {
    typed: "", title: "", gone: false, revealed: false,
    ownText: () => card.typed, setTitle: (t) => { card.title = t; }, remove: () => { card.gone = true; }, reveal: () => { card.revealed = true; },
    setActions: () => { menus++; }, setOwn() {}, setWhen() {}, focus() {},
    hasSection: (m) => sections.has(m), removeSection: (m) => sections.delete(m),
    section(m) {
      if (!sections.has(m)) sections.set(m, {
        text: "", actions: [], setText(t) { this.text = t; }, setMessage(t) { this.text = t; }, setActions(a) { this.actions = a; }, loading(t) { this.text = t; },
        setOrigin() {}, setStatus() {}, setState() {}, setLabel() {}, open() {}, close() {}, focus() {},
      });
      return sections.get(m);
    },
  };
  return card;
}
const PLACE = PLACES.find((p) => p.id === "squeeze"); // has an Intuition and no Summary
const make = (selection = selectionOf(PLACE)) => ({ selection, note: null, title: "", kinds: {}, card: makeCard(), era: 1, doc, image: null });
const labels = (entry, mode) => entry.card.section(mode).actions.map((a) => a.label);

const { persistNote } = createPersistence({
  storageProblem: () => assert.fail("storage"), forgotten: () => false, entries, noteActions: () => [], refreshExport() {}, showAnswer() {}, refreshMenus() {},
  markers: { remove() {}, add() {} }, markerOf: () => ({}), restoreCard() {}, discardNote() {}, sidebar: { notice() {} }, era: 1, doc,
});
const guide = createSampleGuide({
  entries, sidebar: { isOpen: () => true, notice(text, action) { notice = { text, action }; } }, viewer: { showPassage() {} }, forgotten: () => false, hasAnswer,
  keyActions: () => [{ label: keyButton }], noteActions: () => [], kindActions: () => [], addKind() {},
  removeKind(entry, mode) { dropJobs(entry, mode); delete entry.kinds[mode]; entry.card.removeSection(mode); },
  discardNote(entry) { dropJobs(entry); entry.removed = true; entry.card.remove(); },
  startNote(selection, mode) { started.push(mode); return make(selection); },
  showAnswer() {}, persistNote, doc,
});
const settled = () => new Promise((resolve) => { setTimeout(resolve, 30); });
const addKey = () => localStorage.setItem("margin.key.gemini", "made-up");
async function asked(mode, { entry = make(), again = () => {} } = {}) {
  kindOf(entry, mode);
  assert.equal(await guide.answer(entry, mode, again), true);
  await settled();
  return entry;
}
beforeEach(async () => { guide.makeWay(); await settled(); entries.clear(); stores.notes.clear(); localStorage.clear(); started = []; menus = 0; notice = null; keyButton = "Get a free key"; });

test("words typed and not saved yet are kept, although the same lines have a recorded note already", async () => {
  await asked("intuition");
  const entry = make();
  entry.card.typed = "my own words";
  await asked("intuition", { entry });
  assert.ok(!entry.card.gone);
  assert.equal(stores.notes.size, 2);
});

test("the same with a live answer", async () => {
  const answered = () => { const entry = make(); Object.assign(kindOf(entry, "intuition"), { answer: "x", requestKey: "same", provider: "p", model: "m" }); return entry; };
  await persistNote(answered());
  const [entry, plain] = [answered(), answered()];
  entry.card.typed = "my own words";
  await persistNote(entry);
  await persistNote(plain);
  assert.ok(!entry.card.gone);
  assert.ok(plain.card.gone, "with nothing typed, the later of two is still taken away");
});

test("the next highlight clears away a card that only offered something, but not one that has since been asked or named", async () => {
  const plain = await asked("summary");
  guide.makeWay();
  assert.ok(plain.card.gone);

  const beside = await asked("summary"); // another kind is on its way, with a key added since
  kindOf(beside, "intuition").busy = true;
  guide.makeWay();
  assert.ok(!beside.card.gone);
  assert.ok(!beside.card.hasSection("summary"));

  const named = await asked("summary");
  named.title = "My name for it";
  guide.makeWay();
  assert.ok(!named.card.gone);
  await settled();
  assert.deepEqual([...stores.notes.values()].map((n) => n.title), ["My name for it"]);
});

test("a name typed on a card goes to the earlier note that is shown in its place", async () => {
  const first = await asked("intuition");
  const second = await asked("summary");
  second.title = "My name for it";
  await asked("intuition", { entry: second });
  assert.ok(second.card.gone && first.card.revealed);
  assert.equal(first.card.title, "My name for it");
  assert.deepEqual([...stores.notes.values()].map((n) => n.title), ["My name for it"]);
  assert.equal(notice, null, "only the recording's own title was replaced");

  // Named again: the first name is not lost without a word.
  const third = await asked("summary");
  third.title = "Another name";
  await asked("intuition", { entry: third });
  assert.equal(notice.text, "Renamed “My name for it” to “Another name”.");
  notice.action.run();
  await settled();
  assert.equal(first.card.title, "My name for it");
  assert.deepEqual([...stores.notes.values()].map((n) => n.title), ["My name for it"]);
});

test("once there is a key, an offer says so and asks again just as it was first asked", async () => {
  let again = 0;
  const entry = await asked("summary", { again: () => { again++; } });
  assert.match(entry.card.section("summary").text, /needs a live answer/);
  addKey();
  menus = 0;
  guide.refresh();
  assert.match(entry.card.section("summary").text, /You have a key now/);
  assert.deepEqual(labels(entry, "summary"), ["Get a live answer"]);
  assert.ok(menus > 0, "its menu lists every kind again");
  entry.card.section("summary").actions[0].run();
  assert.equal(again, 1);
});

test("with no key in use after all, an offer says again what it said, with the buttons for the provider now chosen", async () => {
  const entry = await asked("summary");
  const [text, before] = [entry.card.section("summary").text, labels(entry, "summary")];
  addKey();
  guide.refresh();
  localStorage.clear();
  guide.refresh();
  assert.equal(entry.card.section("summary").text, text);
  assert.deepEqual(labels(entry, "summary"), before);
  keyButton = "Open Settings";
  guide.refresh();
  assert.deepEqual(labels(entry, "summary"), [...before.slice(0, -1), "Open Settings"]);
});

test("an offer taken out, answered or being asked is forgotten", async () => {
  const out = await asked("summary");
  delete out.kinds.summary;
  out.card.removeSection("summary");
  const answered = await asked("summary");
  answered.kinds.summary.answer = "live";
  answered.card.section("summary").setActions([{ label: "Shorter" }]);
  const busy = await asked("summary");
  busy.kinds.summary.busy = true;
  busy.card.section("summary").setActions([{ label: "Stop" }]);
  addKey();
  guide.refresh();
  assert.ok(!out.card.hasSection("summary"), "no empty fold");
  assert.deepEqual(labels(answered, "summary"), ["Shorter"]);
  assert.deepEqual(labels(busy, "summary"), ["Stop"]);
});

test("printed words with no recording get somewhere to start; blank paper is told what to highlight", async () => {
  const at = (text) => ({ text, firstPage: 1, lastPage: 1, box: false, anchor: { page: 1, marks: [{ x: 0.2, y: 0.001, w: 0.3, h: 0.004 }] } });
  const words = await asked("intuition", { entry: make(at("Try highlighting any sentence")) });
  assert.match(words.card.section("intuition").text, /^There is no explanation ready for this line/);
  assert.deepEqual(labels(words, "intuition"), ["The main idea", "What a bump is", "Why the average is smooth", "Get a free key"]);
  words.card.section("intuition").actions[1].run();
  assert.ok(words.card.gone);
  await settled();
  assert.deepEqual(started, ["define"]);

  const blank = await asked("intuition", { entry: make(at("")) });
  assert.match(blank.card.section("intuition").text, /Highlight a sentence/);
  assert.deepEqual(labels(blank, "intuition"), ["Get a free key"]);
});
