import { test } from "node:test";
import assert from "node:assert/strict";
import { planSections } from "../js/sections.js";

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const spans = (list) => list.map((s) => [s.first, s.last]);
const textOf = () => "x".repeat(100);

test("sections are at most four pages", () => {
  assert.deepEqual(spans(planSections({ pages: range(1, 10), textOf })), [[1, 4], [5, 8], [9, 10]]);
});

test("a section ends early at a heading, once it has two pages", () => {
  const headings = [{ title: "1 Limits", page: 1 }, { title: "2 Series", page: 2 }, { title: "3 Integrals", page: 4 }];
  const plan = planSections({ pages: range(1, 6), textOf, headings });
  assert.deepEqual(spans(plan), [[1, 3], [4, 6]]);
  assert.deepEqual(plan.map((s) => s.title), ["1 Limits", "3 Integrals"]);
});

test("a gap starts a new section, and the characters are limited", () => {
  assert.deepEqual(spans(planSections({ pages: [1, 2, 5, 6], textOf })), [[1, 2], [5, 6]]);
  assert.deepEqual(spans(planSections({ pages: range(1, 4), textOf, maxChars: 250 })), [[1, 2], [3, 4]]);
  assert.deepEqual(spans(planSections({ pages: [1, 2], textOf, maxChars: 50 })), [[1, 1], [2, 2]]);
});

test("a section with no heading of its own is named from the one before, or its pages", () => {
  const headings = [{ title: "1 Limits", page: 1 }];
  assert.equal(planSections({ pages: range(1, 8), textOf, headings })[1].title, "1 Limits (continued)");
  assert.deepEqual(planSections({ pages: [3, 4, 7], textOf }).map((s) => s.title), ["Cards: pages 3–4", "Cards: page 7"]);
});
