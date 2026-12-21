import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { twinOf, winsOver, settleTwins } from "../js/twins.js";

const note = (id, createdAt, answers = { intuition: { answer: "a", requestKey: "K" } }, docId = "d") => ({ id, docId, createdAt, answers });
const fakeStore = (notes) => ({
  notes,
  notesFor: async (docId) => [...notes.values()].filter((n) => n.docId === docId),
  deleteNote: async (id) => { notes.delete(id); },
});

test("twins: the same document, the same kinds, the same requests, no chat", () => {
  assert.equal(twinOf(note("a", 1), note("b", 2)), true);
});
test("not twins: the same note, another document, another request, other kinds, or a chat", () => {
  assert.equal(twinOf(note("a", 1), note("a", 1)), false);
  assert.equal(twinOf(note("a", 1), note("b", 2, undefined, "other")), false);
  assert.equal(twinOf(note("a", 1), note("b", 2, { intuition: { answer: "a", requestKey: "Z" } })), false);
  assert.equal(twinOf(note("a", 1), note("b", 2, { intuition: { answer: "a", requestKey: "K" }, define: { answer: "d", requestKey: "Q" } })), false);
  assert.equal(twinOf(note("a", 1), note("b", 2, { intuition: { answer: "a", requestKey: "K", chat: [{ question: "q", answer: "r" }] } })), false);
  assert.equal(twinOf(note("a", 1, { intuition: { answer: "a" } }), note("b", 2, { intuition: { answer: "a" } })), false, "no request key: nothing to compare");
  assert.equal(twinOf(note("a", 1, {}), note("b", 2, {})), false);
});
test("the earlier note wins, and the id breaks a tie the same way in both tabs", () => {
  assert.equal(winsOver(note("b", 1), note("a", 2)), true);
  assert.equal(winsOver(note("a", 5), note("b", 5)), true);
  assert.equal(winsOver(note("b", 5), note("a", 5)), false);
});

test("settling: the later note is deleted and the earlier one is returned as the one that stays", async () => {
  const early = note("early", 1), late = note("late", 2);
  const s = fakeStore(new Map([[early.id, early], [late.id, late]]));
  assert.equal((await settleTwins(late, s)).id, "early");
  assert.deepEqual([...s.notes.keys()], ["early"]);
});
test("settling: the earlier note deletes its later twin and stays", async () => {
  const early = note("early", 1), late = note("late", 2);
  const s = fakeStore(new Map([[early.id, early], [late.id, late]]));
  assert.equal(await settleTwins(early, s), null);
  assert.deepEqual([...s.notes.keys()], ["early"]);
});
test("two tabs settling at once, in either order, leave exactly one note", async () => {
  for (const order of [["a", "b"], ["b", "a"]]) {
    const a = note("a", 1), b = note("b", 2);
    const s = fakeStore(new Map([[a.id, a], [b.id, b]]));
    for (const id of order) await settleTwins(id === "a" ? a : b, s);
    assert.deepEqual([...s.notes.keys()], ["a"], order.join());
  }
});
test("a tab that saved first and settled alone keeps its note; the second tab then removes its own", async () => {
  const a = note("a", 1), b = note("b", 2);
  const s = fakeStore(new Map([[a.id, a]]));
  assert.equal(await settleTwins(a, s), null);
  s.notes.set(b.id, b);
  assert.equal((await settleTwins(b, s)).id, "a");
  assert.deepEqual([...s.notes.keys()], ["a"]);
});
test("a later note wins nothing against a twin created later, and a different highlight is never touched", async () => {
  const mine = note("m", 1), other = note("o", 2, { intuition: { answer: "x", requestKey: "OTHER" } });
  const s = fakeStore(new Map([[mine.id, mine], [other.id, other]]));
  assert.equal(await settleTwins(mine, s), null);
  assert.equal(s.notes.size, 2);
});
test("a storage failure reaches the caller, which keeps its note", async () => {
  await assert.rejects(settleTwins(note("a", 1), { notesFor: async () => { throw new Error("no storage"); }, deleteNote: async () => {} }));
});

test("80: a summary made longer is not the twin of a new short one with the same first request", () => {
  const s = (more) => ({ summary: { answer: "a", requestKey: "K", ...more } });
  assert.equal(twinOf(note("a", 1, s({ summaryLength: "medium" })), note("b", 2, s({ summaryLength: "short" }))), false);
  assert.equal(twinOf(note("a", 1, s({ summaryType: "points" })), note("b", 2, s({}))), false);
  assert.equal(twinOf(note("a", 1, s({ summaryLength: "short" })), note("b", 2, s({}))), true);
});
