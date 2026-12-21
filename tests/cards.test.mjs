import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { parseCards, cardsMarkdown } from "../js/cards.js";
import { mergeNote } from "../js/notes.js";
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

test("cards: the request asks for the form that is read, and leaves the number to the model", () => {
  const { system } = buildRequest({ mode: "cards", lines: "A limit is unique." });
  assert.match(system, /## Name of the topic\nQ: the question\nA: the answer/);
  assert.match(system, /not on a set number/);
  assert.doesNotMatch(system, /room for about/);
  assert.match(buildRequest({ mode: "cards", lines: "A limit is unique.", cardRoom: 6 }).system, /room for about 6 cards/);
  assert.doesNotMatch(system, /Teaching style/);
});

test("cards: saving in one tab and removing in another both stand", () => {
  const note = (cards) => ({ title: "T", answers: { cards } });
  const base = note({ answer: "A", fresh: ["one", "two", "three"] });
  const mine = note({ answer: "A", fresh: ["two", "three"] });
  const theirs = note({ answer: "A", fresh: ["one", "two", "three"], out: ["two"] });
  const merged = mergeNote(base, mine, theirs).answers.cards;
  assert.deepEqual(merged.fresh, ["two", "three"]);
  assert.deepEqual(merged.out, ["two"]);
});
