import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { same, earned, mergeNote, notesToMarkdown, VERDICT_WORDS } from "../js/notes.js";

const talk = (q, a, extra = {}) => ({ question: q, answer: a, ...extra });
const ans = (answer, chat = [], extra = {}) => ({ answer, deep: false, deepNote: "", provider: "P", model: "M", requestKey: "k", ...extra, ...(chat.length && { chat }) });
const note = (answers, title = "") => ({ title, answers });

test("same compares by value and treats null and undefined alike", () => {
  assert.ok(same({ a: [1, 2] }, { a: [1, 2] }));
  assert.ok(!same({ a: 1 }, { a: 2 }));
  assert.ok(same(undefined, null));
  assert.ok(!same(undefined, {}));
});

test("earned: a revealed solution, or a working marked correct or with slips", () => {
  assert.ok(earned({ revealed: true }));
  assert.ok(earned({ check: { verdict: "correct" } }));
  assert.ok(earned({ check: { verdict: "slips" } }));
  assert.ok(!earned({ check: { verdict: "partly" } }));
  assert.ok(!earned({ question: "q" }));
  assert.ok(!earned(undefined));
});

test("merge: a change made in only one tab is kept", () => {
  const base = note({ intuition: ans("A") });
  const mine = note({ intuition: ans("A", [talk("q", "a")]) });
  assert.deepEqual(mergeNote(base, mine, base), mine);
  assert.deepEqual(mergeNote(base, base, mine), mine);
});

test("merge: a kind added in each tab gives both", () => {
  const base = note({});
  const m = mergeNote(base, note({ intuition: ans("I") }), note({ define: ans("D") }));
  assert.deepEqual(Object.keys(m.answers).sort(), ["define", "intuition"]);
});

test("merge: a kind deleted in one tab stays deleted if the other did not touch it", () => {
  const base = note({ intuition: ans("I"), define: ans("D") });
  const m = mergeNote(base, note({ intuition: ans("I") }), base);
  assert.deepEqual(Object.keys(m.answers), ["intuition"]);
});

test("merge: deleted in one tab and added to in the other keeps the work", () => {
  const base = note({ intuition: ans("I"), define: ans("D") });
  const m = mergeNote(base, note({ intuition: ans("I") }), note({ intuition: ans("I"), define: ans("D", [talk("q", "a")]) }));
  assert.ok(m.answers.define);
});

test("merge: a note is never left with no explanation", () => {
  const base = note({ a: ans("1"), b: ans("2") });
  const m = mergeNote(base, note({ a: ans("1") }), note({ b: ans("2") }));
  assert.ok(Object.keys(m.answers).length >= 1);
  // a tab that removed everything has deleted the note itself (deleteKind refuses to take the last one), so its removals stand
  assert.deepEqual(mergeNote(base, note({}), base).answers, {});
});

test("merge: chats added in both tabs are both kept, without duplicates", () => {
  const base = note({ i: ans("A", [talk("q0", "a0")]) });
  const mine = note({ i: ans("A", [talk("q0", "a0"), talk("qm", "am")]) });
  const theirs = note({ i: ans("A", [talk("q0", "a0"), talk("qt", "at")]) });
  const chat = mergeNote(base, mine, theirs).answers.i.chat;
  assert.deepEqual(chat.map((x) => x.question), ["q0", "qt", "qm"]);
  // the same exchange in both tabs appears once
  const dup = mergeNote(base, mine, mine).answers.i.chat;
  assert.deepEqual(dup.map((x) => x.question), ["q0", "qm"]);
});

test("merge: two different answers to one explanation keep the one with a chat", () => {
  const base = note({ i: ans("old") });
  const mine = note({ i: ans("mine") });
  const theirs = note({ i: ans("theirs", [talk("q", "a")]) });
  assert.equal(mergeNote(base, mine, theirs).answers.i.answer, "theirs");
  assert.equal(mergeNote(base, theirs, mine).answers.i.answer, "theirs");
  // neither has a chat: this tab's wins
  assert.equal(mergeNote(base, mine, note({ i: ans("theirs") })).answers.i.answer, "mine");
});

test("merge: a title changed here wins; otherwise the stored one", () => {
  const base = note({ i: ans("A") }, "");
  assert.equal(mergeNote(base, note({ i: ans("A") }, "Mine"), note({ i: ans("A") }, "Theirs")).title, "Mine");
  assert.equal(mergeNote(base, base, note({ i: ans("A") }, "Theirs")).title, "Theirs");
});

test("merge: a check forked in either tab stays forked", () => {
  const check = { verdict: "partly", route: "other", reading: "r", pictures: 1 };
  const plain = talk("Check my working", "fb", { check });
  const forked = talk("Check my working", "fb", { check: { ...check, forked: true } });
  const base = note({ h: ans("H", [plain], { solution: "S", rung: 2 }) });
  const mine = note({ h: ans("H", [plain, talk("x", "y")], { solution: "S", rung: 2 }) });
  const theirs = note({ h: ans("H", [forked], { solution: "S2", rung: 2, branch: { original: "S", originalRung: 2, stage: 2 } }) });
  const m = mergeNote(base, mine, theirs).answers.h;
  assert.equal(m.chat[0].check.forked, true);
  assert.equal(m.chat.length, 2);
  assert.equal(m.solution, "S2", "their fork is kept");
  assert.deepEqual(m.branch.stage, 2);
});

test("merge: the hint rung never goes back when nobody forked", () => {
  const base = note({ h: ans("H", [], { solution: "S", rung: 1 }) });
  const m = mergeNote(base, note({ h: ans("H", [talk("n", "a")], { solution: "S", rung: 2 }) }), note({ h: ans("H", [talk("n", "a"), talk("m", "b")], { solution: "S", rung: 3 }) }));
  assert.equal(m.answers.h.rung, 3);
});

test("merge does not change its inputs", () => {
  const base = note({ i: ans("A", [talk("q0", "a0")]) });
  const mine = note({ i: ans("A", [talk("q0", "a0"), talk("qm", "am")]) });
  const theirs = note({ i: ans("A", [talk("q0", "a0"), talk("qt", "at")]) });
  const copy = JSON.stringify([base, mine, theirs]);
  mergeNote(base, mine, theirs);
  assert.equal(JSON.stringify([base, mine, theirs]), copy);
});

test("merge is stable: merging the result with either side again changes nothing", () => {
  const base = note({ i: ans("A", [talk("q0", "a0")]) });
  const mine = note({ i: ans("A", [talk("q0", "a0"), talk("qm", "am")]) });
  const theirs = note({ i: ans("A", [talk("q0", "a0"), talk("qt", "at")]) });
  const once = mergeNote(base, mine, theirs);
  assert.deepEqual(mergeNote(theirs, once, theirs), once);
  assert.deepEqual(mergeNote(mine, mine, once), once);
});

// ---- export ----
const kinds = [{ id: "i", label: "Intuition" }, { id: "h", label: "Hints" }];
const saved = (over = {}) => ({
  id: "1", createdAt: Date.UTC(2026, 11, 1), updatedAt: Date.UTC(2026, 11, 2), title: "Name",
  selection: { text: "some  lines\nhere", firstPage: 3, lastPage: 3, anchor: { page: 3, marks: [{ x: 0, y: 0.2, w: 1, h: 0.1 }] } },
  answers: { i: { answer: "Because $x$.", provider: "P", model: "M" } }, ...over,
});
test("notesToMarkdown: page order, quote, answer, and the chat labelled", () => {
  const later = saved({ id: "2", title: "Later", selection: { text: "z", firstPage: 9, lastPage: 11, anchor: { page: 9, marks: [{ y: 0 }] } } });
  const md = notesToMarkdown("Doc.pdf", [later, saved({ answers: { i: { answer: "A", chat: [{ question: "why?", answer: "so" }, { revealed: true, answer: "SOL" }, { check: { verdict: "correct", pictures: 2, forked: true }, answer: "ok" }] } } })], kinds);
  assert.ok(md.indexOf("## Name (page 3)") < md.indexOf("## Later (pages 9–11)".replace("pages", "page")) || md.indexOf("Name") < md.indexOf("Later"));
  assert.match(md, /^# Notes on Doc\.pdf/);
  assert.match(md, /> some lines here/);
  assert.match(md, /\*\*You:\*\* why\?/);
  assert.match(md, /\*\*Full solution:\*\*\n\nSOL/);
  assert.match(md, /Checked working \(2 pictures\)\*: \*\*correct\*\*/);
  assert.match(md, /the hints follow your method/);
  assert.match(md, /2 notes, in page order/);
});

test("notesToMarkdown: a boxed region with no text and no thumbnail still has a quote line", () => {
  const box = saved({ selection: { text: "", box: true, firstPage: 2, lastPage: 2, anchor: { page: 2, marks: [{ y: 0.5 }] } } });
  assert.match(notesToMarkdown("D", [box], kinds), /> \(Boxed region on page 2\)/);
});

test("verdict words cover every verdict readCheck can return", () => {
  for (const v of ["correct", "slips", "partly", "notyet", "unreadable"]) assert.ok(VERDICT_WORDS[v], v);
});

test("the reader's own words: a change in either tab is kept, and clearing them too", () => {
  const n = (own) => ({ title: "", own, answers: {} });
  assert.equal(mergeNote(n(""), n(""), n("theirs")).own, "theirs");
  assert.equal(mergeNote(n("old"), n("mine"), n("theirs")).own, "mine");
  assert.equal(mergeNote(n("old"), n(""), n("old")).own, "");
});

test("notesToMarkdown: symbols in the quote and the file's name are not taken for Markdown", () => {
  const line = "# of samples: from $5 to $10 for <T> and a * b_1";
  const md = notesToMarkdown("my_draft_*v2*.pdf", [saved({ selection: { ...saved().selection, text: line } })], kinds);
  assert.match(md, /^# Notes on my\\_draft\\_\\\*v2\\\*\.pdf/);
  assert.ok(md.includes("> \\# of samples: from \\$5 to \\$10 for \\<T> and a \\* b\\_1"), md);
  assert.ok(md.includes("Because $x$."), "an answer's maths is left alone");
  assert.match(notesToMarkdown("D", [saved({ selection: { ...saved().selection, text: "2. Second" } })], kinds), /> 2\\\. Second/);
  assert.match(notesToMarkdown("D", [saved({ unsaved: true })], kinds), /Not saved in this browser/);
});
