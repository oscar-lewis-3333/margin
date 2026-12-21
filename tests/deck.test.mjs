import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createDeck } from "../js/deck.js";
import { mergeNote } from "../js/notes.js";

const cards = (...keys) => keys.map((key) => ({ key }));
const walk = (deck) => {
  const seen = [];
  for (let i = 0; i < deck.left; i++) { deck.go(-deck.left); deck.go(i); seen.push(deck.current().key); }
  deck.go(-deck.left);
  return seen.join("");
};

test("deck: Got it takes a card out of the round, and Start again brings it back", () => {
  const deck = createDeck();
  deck.set(cards("a", "b", "c"));
  deck.gotIt();
  assert.equal(deck.current().key, "b");
  assert.equal(deck.left, 2);
  deck.restart();
  assert.equal(walk(deck), "abc");
});

test("deck: Again puts a card a few places later, and never straight back", () => {
  const deck = createDeck();
  deck.set(cards("a", "b", "c", "d", "e"));
  deck.again();
  assert.equal(walk(deck), "bcdae");
  deck.go(4);
  deck.again();
  assert.equal(deck.current().key, "b", "the last card: round to the start");
});

test("deck: new cards go in at their page, gone ones leave, and the card in view stays", () => {
  const deck = createDeck();
  deck.set(cards("b", "d"));
  deck.go(1);
  deck.set(cards("a", "b", "c", "d"));
  assert.equal(deck.current().key, "d");
  assert.equal(walk(deck), "abcd");
  deck.set(cards("a", "c"));
  assert.equal(walk(deck), "ac");
});

test("deck: shuffle, and back to page order", () => {
  const deck = createDeck(() => 0);
  deck.set(cards("a", "b", "c"));
  deck.shuffle(true);
  assert.notEqual(walk(deck), "abc");
  deck.shuffle(false);
  assert.equal(walk(deck), "abc");
});

test("merge: cards left out in two tabs are both kept, and one brought back stays back", () => {
  const note = (out) => ({ title: "", answers: { cards: { answer: "A", chat: [], ...(out && { out }) } } });
  const left = (base, mine, theirs) => mergeNote(note(base), note(mine), note(theirs)).answers.cards.out;
  assert.deepEqual(left(null, ["x"], ["y"]), ["x", "y"]);
  assert.deepEqual(left(["x"], ["x", "y"], null), ["y"]);
});

test("show brings a card into view", () => {
  const deck = createDeck();
  deck.set([{ key: "a" }, { key: "b" }]);
  assert.equal(deck.show("b"), true);
  assert.equal(deck.current().key, "b");
  assert.equal(deck.show("z"), false);
});
