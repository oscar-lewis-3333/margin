import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { parseCards, cardsMarkdown } from "../js/cards.js";
import { buildRequest } from "../js/prompt.js";

const reply = "## Limits\nQ: What is a limit?\nA: The value approached.\n\n**Q2:** Why unique?\n**A:** Two would differ:\n$$\n|L - M| > 0\n$$\n\n## Series\nQ: When does one converge?\n";

test("cards: topics, questions and answers, with answers over several lines", () => {
  assert.deepEqual(parseCards(reply), [
    { topic: "Limits", q: "What is a limit?", a: "The value approached." },
    { topic: "Limits", q: "Why unique?", a: "Two would differ:\n$$\n|L - M| > 0\n$$" },
    { topic: "Series", q: "When does one converge?", a: "" },
  ]);
});

test("cards: prose is not a card", () => {
  assert.deepEqual(parseCards("There is nothing to ask about here."), []);
});

test("cards: the export lists them under their topics", () => {
  const out = cardsMarkdown(reply);
  assert.equal(out.match(/#### /g).length, 2);
  assert.ok(out.includes("**Q:** What is a limit?\n\n**A:** The value approached."));
});

test("cards: the request asks for the form that is read, and caps the number", () => {
  const { system } = buildRequest({ mode: "cards", lines: "A limit is unique.", maxCards: 6 });
  assert.match(system, /## Name of the topic\nQ: the question\nA: the answer/);
  assert.match(system, /6 at the very most/);
  assert.doesNotMatch(system, /Teaching style/);
});
