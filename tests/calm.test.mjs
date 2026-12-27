import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MODES } from "../js/prompt.js";
import * as calm from "../js/calm.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const at = (id) => {
  const i = html.indexOf(`id="${id}"`);
  assert.ok(i > 0, `${id} is in index.html`);
  return i;
};
const tagOf = (id) => html.slice(html.lastIndexOf("<", at(id)), html.indexOf(">", at(id)) + 1);
// Where a <details> starts and ends, counting any inside it.
function fold(id) {
  const start = at(id);
  let depth = 1;
  for (const m of html.slice(start).matchAll(/<details\b|<\/details>/g)) {
    depth += m[0] === "</details>" ? -1 : 1;
    if (!depth) return [start, start + m.index];
  }
  assert.fail(`${id} is not closed`);
}
const inside = (id, [start, end]) => at(id) > start && at(id) < end;

test("a picker at the top of the panel shows only when it does something", () => {
  const show = (kind, chooseKind = false, chooseSummary = false) => calm.panelTools({ kind, chooseKind, chooseSummary });
  assert.deepEqual(show("intuition"), { kind: true, summary: false, code: false });
  assert.deepEqual(show("summary"), { kind: true, summary: true, code: false });
  assert.deepEqual(show("summary", false, true), { kind: true, summary: false, code: false });
  assert.deepEqual(show("python"), { kind: true, summary: false, code: true });
  for (const { id } of MODES) assert.deepEqual(show(id, true), { kind: false, summary: false, code: false });
});

test("choosing after a highlight offers three kinds first and loses none", () => {
  const { first, more } = calm.splitKinds(MODES);
  assert.deepEqual(first.map((k) => k.id), ["intuition", "define", "why"]);
  assert.deepEqual([...first, ...more], MODES);
});

const item = (label, run = () => {}) => ({ label, run });
const answer = (run) => [item("Ask a follow-up"), item("Try again"), item("Think harder (slower)"), item("Delete explanation", run)];

test("Try again and Delete explanation go under More", () => {
  const items = calm.tuckAway(answer());
  assert.deepEqual(items.map((i) => i.label), ["Ask a follow-up", "Think harder (slower)", "More…"]);
  assert.deepEqual(items.at(-1).choices.map((c) => c.label), ["Try again", "Delete explanation"]);
});

test("Try again stays a button when the answer tells the reader to press it", () => {
  const items = calm.tuckAway(answer(), { keepRetry: true });
  assert.deepEqual(items.map((i) => i.label), ["Ask a follow-up", "Try again", "Think harder (slower)", "More…"]);
  assert.deepEqual(items.at(-1).choices.map((c) => c.label), ["Delete explanation"]);
});

test("there is no More with nothing to put in it", () => {
  assert.deepEqual(calm.tuckAway([item("Ask a follow-up")]).map((i) => i.label), ["Ask a follow-up"]);
  assert.deepEqual(calm.tuckAway([]), []);
});

test("a choice in More runs its own action, told where the menu is", () => {
  let told = null;
  const more = calm.tuckAway(answer((menu) => { told = menu; })).at(-1);
  const menu = {};
  more.onChoose(more.choices.find((c) => c.label === "Delete explanation").id, menu);
  assert.equal(told, menu);
});

test("the top bar: the percentage fits the width, and the panel button waits for a PDF", () => {
  assert.ok(!html.includes('id="zoomFit"'));
  assert.match(tagOf("zoomLevel"), /^<button/);
  assert.match(tagOf("sidebarToggle"), /\shidden/);
  assert.match(html, /<body class="side-closed">/); // no panel to flash up while the scripts load
});

test("the panel's More holds flashcards, a page note and export", () => {
  const more = fold("panelMore");
  for (const id of ["bulkBtn", "addPageNote", "exportNotes"]) assert.ok(inside(id, more), id);
});

test("Settings shows the key, the reader and the style; the rest is under More settings", () => {
  const more = fold("moreSettings");
  for (const id of ["providerSelect", "keyInput", "readerLevel", "teachingStyle"]) assert.ok(at(id) < more[0], id);
  for (const id of ["modelChoice", "deepChoice", "summaryLength", "summaryType", "answerLanguage", "codeLanguage", "autoExplain", "chooseMode", "chooseSummaryLength", "pictureOverPdf", "confirmDelete", "testing"]) {
    assert.ok(inside(id, more), id);
  }
});
