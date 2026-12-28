import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import katex from "katex";
import * as recorded from "../js/sampleanswers.js";
import { SAMPLE, documentId, isSample, placesFor, recordingOf, recordedAs, recordedNote, selectionOf } from "../js/sample.js";
import { MODES } from "../js/prompt.js";
import { tidyReply } from "../js/math.js";
import { hasBareMaths } from "../js/replyutil.js";
import { kindFrom, recordOf, liveOrOwn } from "../js/notemodel.js";
import { mergeNote, notesToMarkdown } from "../js/notes.js";
import { BANNED } from "./check_voice.mjs";

const { PLACES } = recorded;
const place = (id) => PLACES.find((p) => p.id === id);
const read = (path) => readFileSync(new URL("../" + path, import.meta.url));
const drag = (page, rects, text = "") => ({ text, firstPage: page, lastPage: page, box: false, anchor: { page, marks: rects.map(([x, y, w, h]) => ({ x, y, w, h })) } });
const box = (page, x, y, w, h, text = "") => ({ text, firstPage: page, lastPage: page, box: true, region: { x, y, w, h }, anchor: { page, marks: [{ x, y, w, h }] } });
const found = (selection) => placesFor(selection, PLACES).place?.id ?? null;

test("the sample is known by its bytes: if this fails the PDF has changed. If its words or their places have, its answers must be recorded again", () => {
  const digest = createHash("sha256").update(read(SAMPLE.url)).digest("hex");
  assert.equal(SAMPLE.bytes, digest);
  assert.ok(isSample(documentId(digest)));
  assert.ok(!isSample(documentId(null)));
});

test("notes on the sample's first printing are still found, and other PDFs keep their own identity", () => {
  assert.equal(documentId(SAMPLE.bytes), SAMPLE.digest);
  assert.equal(documentId(SAMPLE.digest), SAMPLE.digest, "a copy of the first printing, kept for reading offline");
  assert.equal(documentId("ab12"), "ab12");
  assert.equal(documentId(null), null);
});

test("no letter at the end of a line of the sample is cut off: each page shows a little more than its column of text", () => {
  const pdf = read(SAMPLE.url);
  const text = pdf.toString("latin1");
  const paper = Number(text.match(/\/MediaBox \[0 0 ([\d.]+)/)[1]) / 0.24; // the pages are drawn at 0.24 points a unit
  let pages = 0;
  for (const m of text.matchAll(/\/Length (\d+)[^>]*>>\s*stream\r?\n/g)) {
    const at = m.index + m[0].length;
    const drawn = inflateSync(pdf.subarray(at, at + Number(m[1]))).toString("latin1");
    const [, x, w, column] = drawn.match(/^\.2\d+ 0 0 [^q]*q\s+([\d.]+) [\d.]+ ([\d.]+) [\d.]+ re\s+W\*? n\s+q\s+[\d.]+ 0 0 [\d.]+ ([\d.]+)/)?.map(Number) || [];
    if (!column) continue; // a font
    assert.ok(x < column - 12, "on the left");
    assert.ok(x + w > paper - column + 12, "on the right");
    pages++;
  }
  assert.equal(pages, 3);
});

test("the recordings are kept word for word", () => {
  const was = JSON.parse(read("docs/superpowers/specs/2026-12-27-sample-recordings.json"));
  assert.equal(was.pdfDigest, SAMPLE.digest);
  assert.equal(recorded.ON, was.recorded);
  assert.deepEqual(PLACES.map((p) => [p.id, p.page, p.lines, p.at, p.answers]),
    was.places.map((p) => [p.id, p.page, p.lines, p.at, Object.fromEntries(Object.entries(p.answers).map(([k, a]) => [k, a.text]))]));
});

test("every place has an Intuition, only kinds Margin offers, and none lies on another", () => {
  const kinds = new Set(MODES.map((m) => m.id));
  for (const p of PLACES) {
    assert.ok(p.answers.intuition, p.id);
    for (const kind of Object.keys(p.answers)) assert.ok(kinds.has(kind), p.id + " " + kind);
    for (const [x, y, w, h] of p.at) assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1 && y + h <= 1, p.id);
  }
  for (const p of PLACES) assert.deepEqual(placesFor(selectionOf(p), PLACES).under.map((u) => u.id), [p.id]);
});

test("each recording can be shown: a name, no stray marks, maths that displays, and it teaches the idea", () => {
  let n = 0;
  for (const p of PLACES) for (const mode of Object.keys(p.answers)) {
    const at = `${p.id} ${mode}`;
    const { title, body } = recordingOf(p, mode);
    assert.ok(title && title.length <= 80 && !title.includes("$"), at + ": " + title);
    assert.ok(body.length > 200, at);
    assert.doesNotMatch(body, /\[\[|^title:/im, at);
    assert.doesNotMatch(title + body, BANNED, at);
    assert.ok(!hasBareMaths(body), at);
    for (const m of tidyReply(body).matchAll(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g)) {
      assert.doesNotThrow(() => katex.renderToString(m[1] || m[2], { throwOnError: true, strict: "ignore" }), at + ": " + m[0]);
    }
    n++;
  }
  assert.equal(n, 33);
  assert.equal(recordingOf(place("average"), "summary"), null);
});

test("a highlight finds its place wherever on it the highlight falls", () => {
  assert.equal(found(drag(1, [[0.3, 0.7915, 0.02, 0.017]])), "lemma22", "one word");
  assert.equal(found(drag(1, place("proof22").at.map(([x, y, w, h]) => [x + 0.004, y - 0.002, w - 0.01, h + 0.003]))), "proof22", "drawn a little off");
});

test("a loosely drawn box finds the equation or the figure in it", () => {
  const [x, y, w, h] = place("convolution").at.at(-1);
  assert.equal(found(box(1, x - 0.05, y - 0.012, w + 0.1, h + 0.024)), "convolution");
  assert.equal(found(box(1, 0.2, 0.49, 0.65, 0.15)), "figure");
  assert.equal(found(box(1, 0.4, 0.52, 0.2, 0.06)), "figure", "a part of it");
});

test("more than half of what is covered decides; otherwise every idea is offered, in reading order", () => {
  const [a, b] = [place("lemma22"), place("proof22")];
  assert.equal(found(drag(1, [a.at[0], ...b.at])), "proof22", "one line of a statement, and all of its proof");
  const whole = placesFor(box(3, 0, 0, 1, 1), PLACES);
  assert.equal(whole.place, null);
  assert.deepEqual(whole.under.map((p) => p.id), PLACES.filter((p) => p.page === 3).map((p) => p.id));
});

test("lines counted twice by the browser do not tip the balance", () => {
  const [a, b] = [place("old-idea"), place("integrable")];
  const once = drag(1, [...a.at, ...b.at]);
  const twice = drag(1, [...a.at, ...b.at, ...b.at, ...b.at]);
  assert.equal(found(once), found(twice));
});

test("a box over several pages is read page by page", () => {
  const parts = [{ page: 1, region: { x: 0, y: 0.99, w: 1, h: 0.01 } }, { page: 2, region: { x: 0.1, y: 0.07, w: 0.8, h: 0.045 } }];
  assert.equal(found({ ...box(1, 0, 0.99, 1, 0.01), lastPage: 2, parts }), "lemma23");
});

test("blank paper, the licence line and a box that only grazes a line find nothing", () => {
  const nothing = { place: null, under: [] };
  assert.deepEqual(placesFor(box(1, 0.01, 0.2, 0.08, 0.5), PLACES), nothing, "the margin");
  assert.deepEqual(placesFor(box(3, 0.1, 0.7, 0.8, 0.25), PLACES), nothing, "the foot of the last page");
  const [x, y, w] = place("lemma23").at[0];
  assert.deepEqual(placesFor(box(2, x, y - 0.06, w, 0.0615), PLACES), nothing, "blank paper above a line");
});

test("the label says what it is, and which lines it explains when they are not the ones highlighted", () => {
  const p = place("cor32");
  const exact = recordedAs(p, drag(3, p.at, p.lines), recorded);
  assert.deepEqual(exact, { by: "Claude Haiku 5.5", on: "2026-12-27", place: "cor32" });
  assert.equal(recordedNote(exact), "Recorded from Claude Haiku 5.5 on 27 December 2026, not a live answer.");
  assert.ok(!recordedAs(p, drag(3, p.at, p.lines.replace(/\s/g, " ").slice(0, -1)), recorded).about, "without its full stop, the same lines");
  const part = recordedAs(place("convolution"), box(1, 0, 0, 1, 1, "(f ∗ φε)(x) = ∫ f(y) φε(x − y) dy. (1)"), recorded);
  assert.equal(recordedNote(part), "Recorded from Claude Haiku 5.5 on 27 December 2026, not a live answer. " +
    "It explains “The average of f against this narrow bump is the convolution…”.");
  assert.match(recordedNote(recordedAs(place("figure"), box(1, 0.4, 0.52, 0.2, 0.06), recorded)), / It explains Figure 1\.$/);
  assert.match(recordedNote(exact, { settings: true }), / Your language, level and style settings apply to live answers\.$/);
});

test("a place can be highlighted for the reader: its own lines, or a box round the figure", () => {
  const s = selectionOf(place("proof22"));
  assert.deepEqual([s.firstPage, s.lastPage, s.box, s.anchor.page, s.anchor.marks.length], [1, 1, false, 1, 3]);
  assert.equal(s.text, place("proof22").lines);
  assert.ok(s.region.y <= 0.845 && s.region.h > 0.04);
  assert.equal(selectionOf(place("figure")).box, true);
});

// ---- kept with the note ----
const stamp = { by: "Claude Haiku 5.5", on: "2026-12-27", place: "cor32", about: "“Corollary 3.2…”" };
const kept = (recorded) => recordOf(kindFrom({ answer: "A", provider: "", model: "", requestKey: "sample:cor32:define", ...(recorded && { recorded }) }));

test("an answer keeps its mark as recorded when saved and read back; a live one has none", () => {
  assert.deepEqual(kindFrom(kept(stamp)).recorded, stamp);
  assert.ok(!("recorded" in kept(null)));
});

test("a live answer in one tab replaces the recorded one, whose mark goes with it", () => {
  const was = { title: "", answers: { define: kept(stamp) } };
  const live = { title: "", answers: { define: { ...kept(null), answer: "B", provider: "P", model: "M" } } };
  assert.ok(!("recorded" in mergeNote(was, live, was).answers.define));
  assert.ok(!("recorded" in mergeNote(was, was, live).answers.define));
});

test("exported notes say which answers were recorded, and what they explain", () => {
  const note = { title: "T", createdAt: 0, updatedAt: 0, selection: { ...selectionOf(place("cor32")) }, answers: { define: kept(stamp), why: { ...kept(null), provider: "P", model: "M" } } };
  const out = notesToMarkdown("x.pdf", [note], MODES);
  assert.ok(out.includes("*Recorded from Claude Haiku 5.5 on 27 December 2026, not a live answer. It explains “Corollary 3.2…”.*"), out);
  assert.ok(out.includes("*P, M*"));
});

test("the browser is asked to keep storage only for a live answer or the reader's own words", () => {
  assert.equal(liveOrOwn({ own: "", answers: { define: kept(stamp) } }), false);
  assert.equal(liveOrOwn({ own: "mine", answers: { define: kept(stamp) } }), true);
  assert.equal(liveOrOwn({ own: "", answers: { define: kept(stamp), why: kept(null) } }), true);
  assert.equal(liveOrOwn({ own: "", answers: {} }), false);
});
