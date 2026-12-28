import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { migrate, orderOf, kindFrom, recordOf, contentOf, contentIn } from "../js/notemodel.js";
import { jobs, takeTurn, orStopped, stopJob, dropJobs } from "../js/jobs.js";
import { same } from "../js/notes.js";

// ---- notemodel ----
test("migrate: a note saved with one answer becomes a note with answers by kind", () => {
  const old = { id: "1", mode: "why", answer: "A", deep: true, deepNote: "n", provider: "P", model: "M", requestKey: "k", selection: {} };
  const m = migrate(old);
  assert.deepEqual(Object.keys(m.answers), ["why"]);
  assert.equal(m.answers.why.answer, "A");
  assert.equal(m.title, "");
  assert.ok(!("mode" in m) && !("answer" in m));
  assert.deepEqual(migrate({ id: "2", selection: {} }).answers, {}, "no answer, no kinds");
  assert.deepEqual(Object.keys(migrate({ id: "3", answer: "A" }).answers), ["intuition"], "no mode: the first kind");
});

test("migrate: code answers kept under python move to their own language's kind", () => {
  const n = { id: "1", answers: { python: { answer: "x", lang: "julia" }, intuition: { answer: "i" } } };
  const m = migrate(n);
  assert.deepEqual(Object.keys(m.answers).sort(), ["code-julia", "intuition"]);
  const same1 = { id: "2", answers: { python: { answer: "x", lang: "python" } } };
  assert.equal(migrate(same1), same1, "already right: returned as it is");
  const none = { id: "3", answers: { python: { answer: "x" } } };
  assert.equal(migrate(none), none);
});

test("migrate is idempotent", () => {
  for (const n of [{ id: "1", mode: "why", answer: "A" }, { id: "2", answers: { python: { answer: "x", lang: "r" } } }, { id: "3", answers: { intuition: { answer: "i" } } }]) {
    const once = migrate(n);
    assert.deepEqual(migrate(once), once);
  }
});

test("orderOf: page first, then how far down", () => {
  const at = (page, ...ys) => orderOf({ firstPage: page, anchor: { marks: ys.map((y) => ({ y })) } });
  assert.ok(at(2, 0.9) < at(3, 0.1));
  assert.ok(at(2, 0.1) < at(2, 0.5));
  assert.equal(at(4), 4, "no marks: the top of the page");
  assert.equal(at(4, 0.5, 0.2), at(4, 0.2), "the highest mark counts");
  assert.ok(at(4, 1.5) === 4, "a mark off the page is ignored");
});

test("kindFrom fills in everything a stored answer may lack", () => {
  const k = kindFrom({ answer: "A", provider: "P", model: "M", requestKey: "k" });
  assert.deepEqual(k, { answer: "A", deep: false, deepNote: "", cutOff: false, wordsOnly: "", recorded: null, style: "", styleChoice: null, summaryLength: "", summaryType: "", summaryOwn: "", summaryRaised: false, solution: "", rung: 0, branch: null, provider: "P", model: "M", requestKey: "k", chat: [], out: [], fresh: [], study: {} });
});

test("recordOf leaves out what is empty, and keeps what is not", () => {
  const r = recordOf(kindFrom({ answer: "A", provider: "P", model: "M", requestKey: "k" }));
  assert.deepEqual(Object.keys(r).sort(), ["answer", "deep", "deepNote", "model", "provider", "requestKey"]);
  const full = recordOf(kindFrom({ answer: "A", cutOff: true, style: "s", styleChoice: { id: "x" }, solution: "S", rung: 2, branch: { stage: 1 }, chat: [{ question: "q", answer: "a" }] }));
  for (const key of ["cutOff", "style", "styleChoice", "solution", "rung", "branch", "chat"]) assert.ok(key in full, key);
});

// The merge compares what this tab holds with what is stored, so the two forms must agree.
test("contentOf (a tab) and contentIn (storage) give the same content for the same note", () => {
  const stored = {
    id: "n", title: "T",
    answers: {
      intuition: { answer: "A", deep: false, deepNote: "", provider: "P", model: "M", requestKey: "k" },
      hints: { answer: "H", solution: "S", rung: 3, branch: { stage: 2 }, chat: [{ question: "q", answer: "a", check: { verdict: "partly" } }], provider: "P", model: "M", requestKey: "k2" },
      why: { answer: "" },
    },
  };
  const entry = { title: "T", kinds: Object.fromEntries(Object.entries(stored.answers).map(([m, a]) => [m, kindFrom(a)])) };
  assert.ok(same(contentOf(entry), contentIn(stored)));
  assert.deepEqual(Object.keys(contentIn(stored).answers).sort(), ["hints", "intuition"], "a kind with no answer is not content");
  assert.equal(contentOf({ title: "", kinds: {} }).title, "");
});

test("contentIn migrates an old note before reading it", () => {
  assert.deepEqual(Object.keys(contentIn({ id: "1", mode: "define", answer: "A" }).answers), ["define"]);
});

// ---- jobs ----
const job = (extra = {}) => ({ ctrl: new AbortController(), entry: {}, undo() { this.undone = true; }, ...extra });

test("takeTurn: one at a time, in the order asked", async () => {
  const order = [];
  const run = async (name, ms) => { const release = await takeTurn(); order.push(name + " start"); await new Promise((r) => setTimeout(r, ms)); order.push(name + " end"); release(); };
  await Promise.all([run("a", 15), run("b", 1), run("c", 1)]);
  assert.deepEqual(order, ["a start", "a end", "b start", "b end", "c start", "c end"]);
});

test("takeTurn: a job that finishes early (or never started) does not hold up the next", async () => {
  const first = await takeTurn();
  const second = takeTurn();
  let got = false;
  second.then(() => { got = true; });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(got, false);
  first();
  const release = await second;
  release();
});

test("stopJob aborts, marks, and undoes once", () => {
  const j = job();
  stopJob(j);
  assert.ok(j.ctrl.signal.aborted && j.stopped && j.undone);
  j.undone = false;
  stopJob(j);
  assert.equal(j.undone, false, "a second stop does nothing");
  stopJob(null);
});

test("dropJobs aborts quietly (no undo), for a note, a kind, or everything", () => {
  jobs.clear();
  const a = job({ entry: "A", mode: "x" }), b = job({ entry: "A", mode: "y" }), c = job({ entry: "B", mode: "x" });
  [a, b, c].forEach((j) => jobs.add(j));
  dropJobs("A", "x");
  assert.deepEqual([a, b, c].map((j) => j.ctrl.signal.aborted), [true, false, false]);
  dropJobs("A");
  assert.deepEqual([a, b, c].map((j) => j.ctrl.signal.aborted), [true, true, false]);
  dropJobs();
  assert.ok(c.ctrl.signal.aborted);
  assert.ok(![a, b, c].some((j) => j.undone), "dropped, not undone");
  jobs.clear();
});

test("a stopped request lets go of what never answers, and the next one gets its turn", async () => {
  const ctrl = new AbortController();
  const first = (async () => { const release = await takeTurn(); try { return await orStopped(new Promise(() => {}), ctrl.signal); } finally { release(); } })();
  const second = takeTurn();
  ctrl.abort();
  assert.equal(await first, null);
  (await second)();
  assert.equal(await orStopped(Promise.resolve(true), new AbortController().signal), true);
  assert.equal(await orStopped(new Promise(() => {}), ctrl.signal), null);
  await assert.rejects(orStopped(Promise.reject(new Error("no")), new AbortController().signal));
});
