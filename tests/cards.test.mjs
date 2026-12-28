import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { parseCards, finishedCards, remadeCards, cardId, cardsMarkdown, studied, studyWith, marksOf, withMarks } from "../js/cards.js";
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

test("cards: the reader's wording and note are used, and two tabs' changes both stand", () => {
  const reply = "## T\nQ: old\nA: answer";
  const study = studyWith({}, "old", { q: "new", hint: "think of limits", mark: "got" });
  const card = studied(parseCards(reply)[0], study);
  assert.deepEqual([card.id, card.q, card.a, card.hint, card.got], ["old", "new", "answer", "think of limits", true]);
  assert.match(cardsMarkdown(reply, study), /\*\*Q:\*\* new[\s\S]*My note:\* think of limits/);
  assert.deepEqual(studyWith(study, "old", { q: "", hint: "", mark: "" }), {});

  const note = (s) => ({ title: "T", answers: { cards: { answer: reply, study: s } } });
  const merged = mergeNote(note({}), note({ old: { hint: "mine" } }), note({ old: { mark: "again" } }));
  assert.deepEqual(merged.answers.cards.study, { old: { hint: "mine", mark: "again" } });
});

test("cards: a # line in an answer's code or maths is not a topic", () => {
  const code = parseCards("## Python\nQ: How is it set?\nA: Like this:\n```python\n# a comment\nx = 1\n```\nThen use it.\n\n## Next\nQ: b?\nA: c");
  assert.deepEqual(code.map((c) => c.topic), ["Python", "Next"]);
  assert.match(code[0].a, /# a comment\nx = 1\n```\nThen use it\.$/);
  const bare = parseCards("## T\nQ: a?\nA: The size is\n#S = 5\nin all.\n\n# Next\nQ: b?\nA: c");
  assert.deepEqual(bare, [{ topic: "T", q: "a?", a: "The size is\n#S = 5\nin all." }, { topic: "Next", q: "b?", a: "c" }]);
  assert.equal(parseCards("Q: a?\nA:\n```\nnever closed\n\nQ: b?\nA: c").length, 2);
});

test("cards: one question asked twice is two cards, known apart; the same card twice is one", () => {
  const cards = parseCards("## A\nQ: same?\nA: one\n\n## B\nQ: same?\nA: two\n\nQ: same?\nA: one");
  assert.deepEqual(cards.map((c) => c.a), ["one", "two"]);
  assert.equal(cardId(cards[0]), "same?", "the first keeps the name saved notes know it by");
  assert.notEqual(cardId(cards[1]), "same?");
  assert.equal(studied(cards[1], { "same?": { mark: "got" } }).got, false);
});

const CUT = "## T\nQ: one\nA: first\n\nQ: two\nA: only ha";
const names = (cards) => cards.map((c) => c.q).join();
test("cards: the last card of a cut-off reply is left out unless the reader had taken it", () => {
  const k = { answer: CUT, cutOff: true, fresh: ["one", "two"], out: [], study: {} };
  assert.equal(names(finishedCards(k)), "one");
  assert.equal(names(finishedCards({ ...k, cutOff: false })), "one,two");
  assert.equal(names(finishedCards({ ...k, answer: CUT + "lf.\n\n## Next" })), "one,two", "it broke off in a later topic");
  assert.equal(names(finishedCards({ ...k, answer: CUT + "lf.\n\nQ: thr" })), "one,two", "or in a later question");
  assert.equal(names(finishedCards({ ...k, fresh: ["one"] })), "one,two", "saved before");
  assert.equal(names(finishedCards({ ...k, study: { two: { hint: "h" } } })), "one,two", "has a note");
  assert.doesNotMatch(cardsMarkdown(CUT, {}, k), /only ha/);
});

test("cards: made again, those saved, removed or changed stay, and none is there twice", () => {
  const k = { answer: CUT, cutOff: true, fresh: ["two"], out: [], study: { one: { hint: "mine", mark: "got" } } };
  const whole = "## T\nQ: one\nA: first again\n\nQ: two\nA: only half.\n\nQ: three\nA: third";
  const next = remadeCards(k, whole, false);
  assert.equal(names(parseCards(next.answer)), "one,two,three");
  assert.equal(parseCards(next.answer)[0].a, "first");
  assert.deepEqual([next.fresh, next.out, next.study], [["two", "three"], [], k.study]);
  // nothing touched: the new reply as it is
  assert.deepEqual(remadeCards({ ...k, fresh: ["one", "two"], study: {} }, whole, false), { answer: whole, fresh: ["one", "two", "three"], out: [], study: {} });
  // the card that had broken off, saved as it was, gets its whole answer
  const saved = remadeCards({ ...k, fresh: [] }, whole, false);
  assert.equal(parseCards(saved.answer).find((c) => c.q === "two").a, "only half.");
  assert.deepEqual(saved.fresh, ["three"]);
});

test("cards: made again and cut off again, only the unfinished card is left out", () => {
  const k = { answer: CUT, cutOff: true, fresh: ["two"], out: [], study: {} };
  const shown = (reply) => names(finishedCards({ ...remadeCards(k, reply, true), cutOff: true }));
  assert.equal(shown("Q: two\nA: whole\n\nQ: three\nA: brok"), "one,two");
  assert.equal(shown("Q: two\nA: whole\n\n## Then"), "one,two");
  assert.equal(shown("Q: two\nA: whole\n\nQ: one\nA: fir"), "one,two");
});

test("cards: a reply with none to show never replaces cards there were", () => {
  const k = { answer: "Q: one\nA: first", fresh: ["one"], out: [], study: {} };
  assert.match(remadeCards(k, "There is nothing to ask about.", false).problem, /were kept/);
  assert.match(remadeCards({ answer: "" }, "## T\nQ: one\nA: ha", true).problem, /cut off/);
  assert.equal(remadeCards({ answer: "" }, "There is nothing to ask about.", false).problem, undefined);
});

test("cards: Undo of Restart puts back the marks and nothing else", () => {
  const before = { a: { mark: "got", hint: "old" }, b: { mark: "again" }, c: { q: "worded" } };
  const since = { a: { hint: "new" }, b: { mark: "got" }, c: { q: "worded" }, d: { hint: "d" } };
  assert.deepEqual(marksOf(before), { a: "got", b: "again" });
  assert.deepEqual(withMarks(since, marksOf(before)), { a: { hint: "new", mark: "got" }, b: { mark: "got" }, c: { q: "worded" }, d: { hint: "d" } });
});

test("cards the reader removed are not exported", () => {
  const text = "Q: one?\nA: 1\n\nQ: two?\nA: 2";
  const [one, two] = parseCards(text).map(cardId);
  const md = cardsMarkdown(text, {}, { answer: text, out: [one] });
  assert.doesNotMatch(md, /one\?/);
  assert.match(md, /two\?/);
  assert.equal(cardsMarkdown(text, {}, { answer: text, out: [one, two] }), "");
});
