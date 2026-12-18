import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createDocText } from "../js/doctext.js";
import { buildContext, CONTEXT_BUDGET_CHARS } from "../js/context.js";
import { batchesOf, labelled, waitingForLimit, CannotRead } from "../js/reading.js";
import { ProviderError } from "../js/providers/errors.js";

// A fake viewer: pages is an array of arrays of lines. A line is a string or { text, h, y, x0, x1 }.
function viewerOf(pages) {
  return {
    pageCount: () => pages.length,
    async getPageLines(n) {
      const lines = pages[n - 1];
      if (lines instanceof Error) throw lines;
      return lines.map((l, i) => (typeof l === "string"
        ? { text: l, h: 10, y: (i + 1) / (lines.length + 1), x0: 0.1, x1: 0.9 }
        : { h: 10, y: (i + 1) / (lines.length + 1), x0: 0.1, x1: 0.9, ...l }));
    },
  };
}
const paper = [
  ["1 Introduction", "We study averaging.", "Theorem 1.1. Averaging smooths f.", "It follows from Lemma 2.1 and (3.2)."],
  ["2 Preliminaries", "Lemma 2.1. Convolution is commutative.", "Proof. Change variables.", "Some text f * g = g * f (3.2)"],
  ["3 Main result", "Theorem 3.4 is our main result.", "Definition 3.5 (Window). A window is an interval.", "References", "[1] Someone"],
];
const open = async (pgs = paper) => { const d = createDocText(viewerOf(pgs)); await d.whenAll; return d; };

test("pages are read in order and offsets are consistent", async () => {
  const d = await open();
  assert.equal(d.total, 3);
  assert.equal(d.pageStart(1), 0);
  assert.equal(d.pageEnd(1), d.pageStart(2));
  assert.equal(d.pageEnd(3), d.length());
  assert.match(d.slice(d.pageStart(2), d.pageEnd(2)), /^2 Preliminaries/);
});

test("ensureThrough waits for the page, and resolves at once when already read", async () => {
  const d = createDocText(viewerOf(paper));
  await d.ensureThrough(2);
  assert.ok(d.pageEnd(2) > 0);
  await d.ensureThrough(99); // beyond the end counts as the last page
  assert.equal(d.pageEnd(3), d.length());
});

test("a page that fails to read counts as empty, and does not stop later pages", async () => {
  const d = await open([["First page text"], new Error("damaged"), ["Third page text"]]);
  assert.equal(d.pageStart(2), d.pageEnd(2));
  assert.match(d.slice(d.pageStart(3), d.pageEnd(3)), /Third page/);
});

test("stop releases anything waiting", async () => {
  const slow = { pageCount: () => 2, getPageLines: () => new Promise(() => {}) };
  const d = createDocText(slow);
  const waiting = d.ensureThrough(2);
  d.stop();
  await waiting;
});

test("headings: numbered and named ones, but not prose or formula fragments", async () => {
  const d = await open([["Abstract", "We show things.", "3.1 Scaled Dot-Product Attention", "2 + 2 = 4 and so on", "12 x 3 = 36", "4 Results.", "5 results are shown", "Appendix"]]);
  const at = (text) => d.headingBefore(d.slice(0, d.length()).indexOf(text));
  assert.equal(at("We show")?.title, "Abstract");
  assert.equal(at("2 + 2")?.title, "3.1 Scaled Dot-Product Attention");
  assert.equal(at("5 results")?.title, "3.1 Scaled Dot-Product Attention", "none of the fragments, nor a lowercase or full-stop line, became a heading");
  assert.equal(at("Appendix")?.title, "Appendix");
  assert.equal(d.headingBefore(0)?.title, "Abstract");
});

test("cited: results and equations the lines mention, with their statements", async () => {
  const d = await open();
  const cited = d.cited("By Lemma 2.1 and equation (3.2) we get the claim.");
  assert.deepEqual(cited.map((c) => c.label), ["Lemma 2.1", "Equation (3.2)"]);
  assert.match(cited[0].text, /^Lemma 2\.1\. Convolution is commutative\./);
  assert.ok(!/Proof/.test(cited[0].text), "a statement stops before its proof");
  assert.equal(cited[0].page, 2);
});

test("cited: plural and abbreviated references, and several numbers", async () => {
  const d = await open();
  assert.deepEqual(d.cited("see Thms. 1.1 and 3.4").map((c) => c.label), ["Theorem 1.1"], "3.4 is only mentioned in a sentence, so it has no statement to send");
  assert.deepEqual(d.cited("Thm 1.1").map((c) => c.label), ["Theorem 1.1"]);
  assert.deepEqual(d.cited("Lemmas 2.1").map((c) => c.label), ["Lemma 2.1"]);
  const labels = d.cited("Theorem 1.1, Lemma 2.1").map((c) => c.label);
  assert.deepEqual(labels, ["Theorem 1.1", "Lemma 2.1"]);
  assert.deepEqual(d.cited("Lemma 99").map((c) => c.label), [], "an unknown result is not invented");
});

test("cited: a sentence about a result is not its statement", async () => {
  const d = await open();
  // 'Theorem 3.4 is our main result' must not be indexed as the statement of Theorem 3.4
  assert.deepEqual(d.cited("Theorem 3.4").map((c) => c.label), []);
});

test("cited: the lines' own statement is not sent back as cited, and the limit is respected", async () => {
  const d = await open();
  assert.deepEqual(d.cited("Lemma 2.1. Convolution is commutative. Lemma 2.1").map((c) => c.label), []);
  assert.deepEqual(d.cited("Lemma 2.1 and (3.2)", null, 10).map((c) => c.label), []);
});

test("locate: by the opening words, even when spacing differs, and by position when the words are not found", async () => {
  const d = await open();
  const a = d.locate(1, "We  study   averaging.", 0.4);
  assert.equal(a.how, "text");
  assert.equal(d.slice(a.offset, a.offset + 8), "We study");
  const b = d.locate(1, "completely different words that are not there", 0.5);
  assert.equal(b.how, "position");
  assert.ok(b.offset >= d.pageStart(1) && b.offset <= d.pageEnd(1));
  const c = d.locate(1, "nothing", undefined);
  assert.deepEqual(c, { offset: -1, how: "none" });
});

test("locate: when the opening occurs twice, the one nearest the position is taken", async () => {
  const d = await open([["alpha beta gamma delta", "x", "x", "alpha beta gamma delta epsilon"]]);
  const near_end = d.locate(1, "alpha beta gamma delta epsilon", 0.85);
  assert.ok(near_end.offset > d.pageStart(1) + 10);
  const near_start = d.locate(1, "alpha beta gamma delta", 0.15);
  assert.equal(near_start.offset, d.pageStart(1));
});

test("locate: characters with a meaning in a regular expression are matched as text", async () => {
  const d = await open([["Let f(x) = [a+b]^2 * c?", "next"]]);
  assert.equal(d.locate(1, "Let f(x) = [a+b]^2 * c?", 0.2).how, "text");
});

test("offsetAtY uses the column the lines sit in", async () => {
  const two = [[
    { text: "left top", y: 0.1, x0: 0.05, x1: 0.45 },
    { text: "left bottom", y: 0.8, x0: 0.05, x1: 0.45 },
    { text: "right top", y: 0.1, x0: 0.55, x1: 0.95 },
    { text: "right bottom", y: 0.8, x0: 0.55, x1: 0.95 },
  ]];
  const d = await open(two);
  const right = d.offsetAtY(1, 0.5, { from: 0.55, to: 0.95 });
  assert.equal(d.slice(right, right + 12), "right bottom");
  const left = d.offsetAtY(1, 0.5, { from: 0.05, to: 0.45 });
  assert.equal(d.slice(left, left + 11), "left bottom");
  assert.equal(d.offsetAtY(1, "x"), -1);
});

// ---- buildContext ----
const long = (n, tag) => Array.from({ length: n }, (_, i) => `${tag} line ${i} of filler text to take up room`);
test("buildContext: everything before the lines, cut at page breaks", async () => {
  const d = await open();
  const c = await buildContext(d, { page: 2, linesText: "Convolution is commutative.", yTop: 0.3 });
  assert.equal(c.kind, "full");
  assert.equal(c.found, "text");
  assert.equal(c.pieces.length, 2);
  assert.match(c.earlier, /We study averaging/);
  assert.ok(!/Proof\. Change/.test(c.earlier), "text after the lines is not sent");
});

test("buildContext: scope off sends nothing, scope page sends only the page", async () => {
  const d = await open();
  assert.equal((await buildContext(d, { page: 2, linesText: "x", scope: "off" })).kind, "none");
  const p = await buildContext(d, { page: 2, linesText: "Convolution is commutative.", yTop: 0.3, scope: "page" });
  assert.equal(p.kind, "page");
  assert.ok(!/We study/.test(p.earlier));
  assert.equal((await buildContext(null, { page: 1, linesText: "x" })).kind, "none");
});

test("buildContext: a long document sends the current section, or the nearby text, within the budget", async () => {
  const d = await open([[...long(300, "A")], ["4 Methods", ...long(300, "B"), "TARGET sentence of interest here", "after"]]);
  const c = await buildContext(d, { page: 2, linesText: "TARGET sentence of interest here", yTop: 0.9, budget: 20000 });
  assert.equal(c.long, true);
  assert.ok(["section", "nearby"].includes(c.kind));
  assert.ok(c.earlier.length <= 20000, `${c.earlier.length} > budget`);
  assert.ok(c.earlier.includes("B line 299"));
  assert.ok(!c.earlier.includes("A line 0 "), "the start of the document was left out");
  if (c.kind === "section") assert.match(c.earlier, /^4 Methods/);
});

test("buildContext: a box is placed by position, and the text below it is sent as `after`", async () => {
  const d = await open([["first line", "second line", "third line", "fourth line", "fifth line"]]);
  const c = await buildContext(d, { page: 1, linesText: "", yTop: 0.3, yBottom: 0.45, boxed: true });
  assert.equal(c.found, "position");
  assert.match(c.after, /third line/);
  assert.ok(!c.earlier.includes("fifth"));
});

test("buildContext: lines that cannot be placed send the whole page", async () => {
  const d = await open();
  const c = await buildContext(d, { page: 2, linesText: "gibberish not in the document" });
  assert.equal(c.found, "none");
  assert.match(c.earlier, /Convolution is commutative/);
  assert.match(c.earlier, /Some text f \* g/);
});

test("buildContext: results mentioned in the chat's questions are resolved too", async () => {
  const d = await open();
  const c = await buildContext(d, { page: 3, linesText: "A window is an interval.", yTop: 0.5, mentions: "why does Lemma 2.1 hold?" });
  assert.ok(c.cited.some((x) => x.label === "Lemma 2.1"));
  assert.equal(CONTEXT_BUDGET_CHARS, 80000);
});

// ---- reading.js ----
test("batchesOf: splits by characters and by pictures, and never splits a word", () => {
  const items = [1, 2, 3, 4, 5].map((page) => ({ page, text: "w".repeat(40), picture: true }));
  const byPictures = batchesOf(items, { pictures: 2, chars: 1000 });
  assert.deepEqual(byPictures.map((b) => b.length), [2, 2, 1]);
  const byChars = batchesOf(items, { pictures: 10, chars: 100 });
  assert.deepEqual(byChars.map((b) => b.length), [2, 2, 1]);
  const words = "alpha beta gamma delta epsilon zeta eta theta";
  const cut = batchesOf([{ page: 1, text: words, picture: true }], { pictures: 5, chars: 14 }).flat();
  assert.equal(cut.map((x) => x.text).join(" "), words);
  assert.ok(cut.every((x) => x.text.length <= 14));
  assert.deepEqual(cut.map((x) => x.picture), [true, ...Array(cut.length - 1).fill(false)], "only the first piece of a page carries its picture");
  assert.deepEqual(batchesOf([], { pictures: 1, chars: 1 }), []);
});

test("labelled marks each page and skips empty ones", () => {
  assert.equal(labelled([{ page: 1, text: "a" }, { page: 2, text: "" }, { page: 3, text: "c" }]), "[Page 1]\na\n\n[Page 3]\nc");
});

test("waitingForLimit retries per-minute limits only, up to a point", async () => {
  let n = 0;
  const waits = [];
  const realSet = globalThis.setTimeout;
  globalThis.setTimeout = (f) => realSet(f, 0); // do not really wait 21 s
  try {
    const out = await waitingForLimit(async () => { if (++n < 3) throw new ProviderError("rate", "x"); return "done"; }, new AbortController().signal, () => waits.push(1));
    assert.equal(out, "done");
    assert.equal(waits.length, 2);
    await assert.rejects(waitingForLimit(async () => { throw new ProviderError("key"); }, new AbortController().signal, () => {}), (e) => e.kind === "key");
    let tries = 0;
    await assert.rejects(waitingForLimit(async () => { tries++; throw new ProviderError("rate"); }, new AbortController().signal, () => {}), (e) => e.kind === "rate");
    assert.equal(tries, 5);
    const stop = new AbortController();
    realSet(() => stop.abort(), 5);
    globalThis.setTimeout = realSet;
    await assert.rejects(waitingForLimit(async () => { throw new ProviderError("rate"); }, stop.signal, () => {}), (e) => e.name === "AbortError");
  } finally { globalThis.setTimeout = realSet; }
  assert.ok(new CannotRead("x") instanceof Error);
});
