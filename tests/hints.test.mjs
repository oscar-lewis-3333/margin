import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  markedCorrect, unlocked, hintPointedTo, hintProgress, solutionShown, forkable, asTalk, checkCaption, inTags, HIDDEN_SOLUTION, FORK_NOTE,
} from "../js/hintstate.js";
import { statusOf, keepPartial, picturesSent, seconds, shortDate, CUT_OFF } from "../js/replyutil.js";
import { HINT_RUNGS } from "../js/prompt.js";

const check = (over = {}) => ({ question: "Check my working", answer: "fb", check: { verdict: "partly", route: "same", hint: 3, reading: "r", pictures: 1, ...over } });
const k = (over = {}) => ({ chat: [], rung: 1, solution: "S", ...over });

test("unlocked: every rung given, or a check marked the working correct", () => {
  assert.equal(unlocked(k({ rung: HINT_RUNGS - 1 })), false);
  assert.equal(unlocked(k({ rung: HINT_RUNGS })), true);
  assert.equal(unlocked(k({ chat: [check({ verdict: "correct" })] })), true);
  assert.equal(unlocked(k({ chat: [check({ verdict: "slips" })] })), true);
  assert.equal(unlocked(k({ chat: [check({ verdict: "partly" })] })), false);
  assert.equal(unlocked({ chat: [] }), false, "no rung yet");
  assert.equal(markedCorrect(k({ chat: [{ question: "q", answer: "a" }] })), false);
  assert.equal(markedCorrect(k({ chat: [{ revealed: true, answer: "SOL" }] })), false, "a revealed solution is not a check");
});

test("solutionShown only once it has been revealed", () => {
  assert.equal(solutionShown(k()), false);
  assert.equal(solutionShown(k({ chat: [{ revealed: true }] })), true);
});

test("hintPointedTo: only while the latest exchange is a check that found a wrong step on the same route", () => {
  assert.equal(hintPointedTo(k({ chat: [check()] })), 3);
  assert.equal(hintPointedTo(k({ chat: [check({ route: "deadend" })] })), 3);
  assert.equal(hintPointedTo(k({ chat: [check({ route: "other" })] })), 0, "another method: the hints do not apply");
  assert.equal(hintPointedTo(k({ chat: [check({ verdict: "correct" })] })), 0);
  assert.equal(hintPointedTo(k({ chat: [check({ hint: 0 })] })), 0);
  assert.equal(hintPointedTo(k({ chat: [check(), { question: "later", answer: "x" }] })), 0, "it belongs to the latest exchange");
  assert.equal(hintPointedTo(k()), 0);
});

test("hintPointedTo: a method that could not be finished points to Hint 2", () => {
  assert.equal(hintPointedTo(k({ chat: [{ question: "Hints for my method", answer: "x", noRoute: true }] })), 2);
});

test("hintPointedTo: after hints for the reader's own method, hints up to its stage are not pointed to", () => {
  const branch = { stage: 3 };
  assert.equal(hintPointedTo(k({ branch, chat: [check({ hint: 3 })] })), 0);
  assert.equal(hintPointedTo(k({ branch, chat: [check({ hint: 2 })] })), 0);
  assert.equal(hintPointedTo(k({ branch, chat: [check({ hint: 4 })] })), 4);
});

test("hintProgress", () => {
  assert.equal(hintProgress({ chat: [] }), "");
  assert.equal(hintProgress(k({ rung: 2 })), "Hint 2 of 5");
  assert.equal(hintProgress(k({ rung: 2, branch: {} })), "Hint 2 of 5, following your method");
  assert.match(hintProgress(k({ rung: 5 })), /full solution can now be shown/);
  assert.match(hintProgress(k({ rung: 2, chat: [check({ verdict: "correct" })] })), /marked correct/);
  assert.match(hintProgress(k({ rung: 5, chat: [{ revealed: true }] })), /full solution shown/);
});

test("forkable: the latest check found another method that can work, and the solution is still held back", () => {
  const other = check({ route: "other" });
  assert.equal(forkable(k({ chat: [other] })), other);
  assert.equal(forkable(k({ chat: [check({ route: "other", verdict: "notyet" })] }))?.check.verdict, "notyet");
  assert.equal(forkable(k({ chat: [check({ route: "same" })] })), null);
  assert.equal(forkable(k({ chat: [check({ route: "other", verdict: "correct" })] })), null);
  assert.equal(forkable(k({ chat: [check({ route: "other", reading: "" })] })), null, "nothing to follow");
  assert.equal(forkable(k({ chat: [check({ route: "other", forked: true })] })), null, "already forked");
  assert.equal(forkable(k({ rung: HINT_RUNGS, chat: [other] })), null, "unlocked");
  assert.equal(forkable(k({ chat: [other, { question: "later", answer: "x" }] })), null);
  assert.equal(forkable(k()), null);
  assert.ok(FORK_NOTE.length > 20);
});

test("asTalk: a check goes back to the model as words, a fork as a sentence", () => {
  const t = asTalk(check({ verdict: "slips", pictures: 2 }));
  assert.equal(t.question, "(I sent 2 pictures of my working to be checked.)");
  assert.match(t.answer, /^Reading: r\n\nMarked: correct, with small slips\.\n\nfb$/);
  assert.equal(asTalk(check({ pictures: 1 })).question, "(I sent 1 picture of my working to be checked.)");
  assert.equal(asTalk({ question: "Hints for my method", answer: "x" }).question, "(I asked for hints that follow my method.)");
  const plain = { question: "why?", answer: "because" };
  assert.equal(asTalk(plain), plain);
  assert.match(asTalk(check({ verdict: "" })).answer, /^Reading: r\n\nfb$/, "no verdict: nothing is claimed");
});

test("checkCaption", () => {
  assert.equal(checkCaption("partly"), "Your working: partly correct");
  assert.equal(checkCaption(""), "Your working, checked");
  assert.equal(checkCaption("nonsense"), "Your working, checked");
});

test("the hidden solution is shown to the model in tags and to the reader as a placeholder", () => {
  assert.equal(inTags("X"), "<solution>\nX\n</solution>");
  assert.ok(!HIDDEN_SOLUTION.includes("<"));
  const system = "rules\n" + inTags("SECRET");
  assert.ok(!system.replace(inTags("SECRET"), inTags(HIDDEN_SOLUTION)).includes("SECRET"));
});

// ---- replyutil ----
test("statusOf joins what is worth saying under an answer", () => {
  assert.equal(statusOf({ chat: [] }), "");
  assert.equal(statusOf({ chat: [], deepNote: "Deeper answer", cutOff: true }), `Deeper answer. ${CUT_OFF}`);
  assert.equal(statusOf(k({ rung: 3, deepNote: "n" })), "n. Hint 3 of 5");
});

test("keepPartial turns a failure that carried text into a cut-off answer, unless it was stopped", async () => {
  const live = new AbortController();
  assert.deepEqual(keepPartial(live.signal)(Object.assign(new Error("x"), { partial: "half" })), { text: "half", cutOff: true });
  assert.throws(() => keepPartial(live.signal)(new Error("no text")));
  assert.throws(() => keepPartial(live.signal)(Object.assign(new Error("blank"), { partial: "  " })));
  live.abort();
  assert.throws(() => keepPartial(live.signal)(Object.assign(new Error("x"), { partial: "half" })), /x/);
});

test("picturesSent, seconds, shortDate", () => {
  assert.equal(picturesSent({ image: null, pageImage: null, images: [] }), "");
  assert.equal(picturesSent({ image: { width: 10, height: 20 }, pageImage: null, images: [] }), "10×20 JPEG");
  assert.match(picturesSent({ image: { width: 10, height: 20 }, pageImage: { width: 5, height: 6 }, images: [] }), /and the whole page 5×6/);
  assert.equal(picturesSent({ image: null, images: [{ page: 2 }, { page: 5 }] }), "2 JPEGs, pages 2, 5");
  assert.equal(seconds(1234), "1.2 s");
  assert.match(shortDate(Date.now()), /^\d{1,2} \w{3}$/);
  assert.match(shortDate(Date.UTC(2001, 5, 15, 12)), /^15 Jun 2001$/);
});

test("Try again is named under an answer only while its button is there", () => {
  const talk = [{ question: "Why?", answer: "Because." }];
  for (const k of [{ answer: "a", cutOff: true }, { answer: "uses \\frac{1}{2} and \\alpha" }]) {
    assert.match(statusOf({ ...k, chat: [] }), /Try again/);
    assert.doesNotMatch(statusOf({ ...k, chat: talk }), /Try again/);
    assert.match(statusOf({ ...k, chat: talk }), /chat/);
    assert.match(statusOf({ ...k, chat: [{ question: "q", answer: "a", revealed: true }] }), /Try again/); // the button stays
  }
});
