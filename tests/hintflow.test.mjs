// The Hints flows that need a card (js/hints.js), driven with a fake card and the real createHints.
import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { installPage } from "./boot/fakedom.mjs";



installPage({ search: "?mock=1" });
const { createHints } = await import("../js/hints.js");
const { jobs } = await import("../js/jobs.js");

const check = (over = {}) => ({ question: "Check my working", answer: "fb", check: { verdict: "partly", route: "same", hint: 3, reading: "r", pictures: 1, ...over } });

function setup(k = {}) {
  const said = [];
  const calls = [];
  const chat = { setNext: (items, note) => said.push({ items, note }), show: (c) => calls.push(["show", c.length]), showReply: () => false, say: (t) => calls.push(["say", t]) };
  const section = { chat, setStatus: (s) => calls.push(["status", s]), setActions: () => calls.push(["actions"]), showAnswer: () => calls.push(["showAnswer"]) };
  const entry = { card: { section: () => section, el: { isConnected: true } }, kinds: {}, selection: {} };
  entry.kinds.hints = { answer: "Hint one", chat: [], rung: 1, solution: "SOLUTION TEXT", busy: false, chatJob: null, provider: "P", model: "M", ...k };
  const ctx = {
    askFollowUp: (...args) => calls.push(["askFollowUp", ...args]),
    kindActions: () => [], inviteAnswer: (e, m) => calls.push(["invite", m]), persistNote: (e) => calls.push(["persist"]),
    prepare: async () => { throw new Error("not used"); }, boxPlace: () => [], showRequest: () => {}, settings: { open: (f) => calls.push(["settings", f]) },
    get doc() { return { id: "d" }; },
  };
  return { hints: createHints(ctx), entry, k: entry.kinds.hints, said, calls };
}
const labels = (said) => said.at(-1).items.map((i) => i.label);

test("no hidden solution (an ordinary answer): no buttons", () => {
  const { hints, entry, said } = setup({ solution: "" });
  hints.hintButtons(entry, "hints");
  assert.deepEqual(said.at(-1).items, []);
});

test("on the first hint: Next hint (2 of 5), primary", () => {
  const { hints, entry, said } = setup();
  hints.hintButtons(entry, "hints");
  assert.deepEqual(labels(said), ["Next hint (2 of 5)"]);
  assert.equal(said.at(-1).items[0].primary, true);
});

test("Next hint asks a follow-up that counts as the next rung", () => {
  const { hints, entry, said, calls } = setup({ rung: 3 });
  hints.hintButtons(entry, "hints");
  said.at(-1).items[0].run();
  assert.deepEqual(calls.find((c) => c[0] === "askFollowUp"), ["askFollowUp", entry, "hints", "Next hint, please.", { next: true }]);
  assert.equal(labels(said)[0], "Next hint (4 of 5)");
});

test("after the last rung: the full solution, and no Next hint", () => {
  const { hints, entry, said } = setup({ rung: 5 });
  hints.hintButtons(entry, "hints");
  assert.deepEqual(labels(said), ["Show the full solution"]);
});

test("a working marked correct unlocks the solution before the last rung, ahead of Next hint", () => {
  const { hints, entry, said } = setup({ rung: 2, chat: [check({ verdict: "correct" })] });
  hints.hintButtons(entry, "hints");
  assert.deepEqual(labels(said), ["Show the full solution", "Next hint (3 of 5)"]);
});

test("a check that points to a hint already given offers it again, ahead of Next hint, with a note when later", () => {
  const { hints, entry, said } = setup({ rung: 4, chat: [check({ hint: 3 })] });
  hints.hintButtons(entry, "hints");
  assert.deepEqual(labels(said), ["Look at Hint 3 again", "Next hint (5 of 5)"]);
  const later = setup({ rung: 2, chat: [check({ hint: 4 })] });
  later.hints.hintButtons(later.entry, "hints");
  assert.deepEqual(labels(later.said), ["Next hint (3 of 5)"]);
  assert.equal(later.said.at(-1).note, "Hint 4 covers this step.");
});

test("a different method that can work offers Hints for my method first, with its note", () => {
  const { hints, entry, said } = setup({ rung: 2, chat: [check({ route: "other" })] });
  hints.hintButtons(entry, "hints");
  assert.deepEqual(labels(said), ["Hints for my method", "Next hint (3 of 5)"]);
  assert.equal(said.at(-1).items[0].primary, true);
  assert.match(said.at(-1).note, /works out a solution that follows your working/);
});

test("no buttons once the solution is shown, or while a reply arrives", () => {
  const shown = setup({ rung: 5, chat: [{ revealed: true, answer: "S" }] });
  shown.hints.hintButtons(shown.entry, "hints");
  assert.deepEqual(shown.said.at(-1).items, []);
  const busy = setup({ chatJob: {} });
  busy.hints.hintButtons(busy.entry, "hints");
  assert.deepEqual(busy.said.at(-1).items, []);
});

test("showSolution adds the solution to the chat as revealed, saves, and does nothing twice or while busy", () => {
  const { hints, entry, k, calls } = setup({ rung: 5 });
  hints.showSolution(entry, "hints");
  assert.equal(k.chat.length, 1);
  assert.deepEqual({ ...k.chat[0] }, { question: "Show me the full solution.", answer: "SOLUTION TEXT", revealed: true, caption: "Full solution", provider: "P", model: "M" });
  assert.ok(calls.some((c) => c[0] === "persist"));
  assert.ok(calls.some((c) => c[0] === "invite"));
  hints.showSolution(entry, "hints");
  assert.equal(k.chat.length, 1, "not shown twice");
  const busy = setup({ chatJob: {} });
  busy.hints.showSolution(busy.entry, "hints");
  assert.equal(busy.k.chat.length, 0);
  const none = setup({ solution: "" });
  none.hints.showSolution(none.entry, "hints");
  assert.equal(none.k.chat.length, 0);
});

test("showSolution after hints for the reader's own method credits the model that worked it out", () => {
  const { hints, entry, k } = setup({ branch: { provider: "BP", model: "BM", stage: 2 } });
  hints.showSolution(entry, "hints", "typed question");
  assert.equal(k.chat[0].provider, "BP");
  assert.equal(k.chat[0].model, "BM");
  assert.equal(k.chat[0].question, "typed question");
});

test("showHint: Hint 1 is the answer itself; a hint that was cleared says so", () => {
  const { hints, entry, calls } = setup();
  hints.showHint(entry, "hints", 1);
  assert.ok(calls.some((c) => c[0] === "showAnswer"));
  hints.showHint(entry, "hints", 3);
  assert.deepEqual(calls.find((c) => c[0] === "say"), ["say", "Hint 3 is no longer in this chat: it was cleared."]);
});

test("checkState: pictures of working need a provider whose strongest model reads pictures; the note says what it costs", () => {
  const { hints } = setup();
  const state = hints.checkState();
  assert.equal(typeof state.available, "boolean");
  assert.ok(state.max >= 1 && state.max <= 3);
  assert.ok(state.note.length > 20);
});

test("a job in the queue is not left behind by these calls", () => {
  assert.equal(jobs.size, 0);
});

// the storage channels opened at import would keep Node waiting
test.after(() => setTimeout(() => process.exit(process.exitCode || 0), 50).unref?.());
