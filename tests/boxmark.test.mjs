// A drawn box: the mark that says what it holds is for the app, and is never shown.
import test from "node:test";
import assert from "node:assert/strict";
import "./setup.mjs";
import { buildRequest, dropBoxMark, splitTitle } from "../js/prompt.js";
import { statusOf } from "../js/replyutil.js";
import { kindFrom, recordOf } from "../js/notemodel.js";

test("the mark is taken off before or after the title, however it is dressed up", () => {
  for (const mark of ["[[box: text]]", "[[box:drawing]]", "[box: handwriting]", "**[[Box: text]]**", "`[[box: text]]`"]) {
    assert.equal(dropBoxMark(`${mark}\n\nBody.`), "Body.");
    assert.equal(dropBoxMark(`${mark}\n\nTitle: A name\n\nBody.`), "Title: A name\n\nBody.");
    assert.deepEqual(splitTitle(dropBoxMark(`Title: A name\n\n${mark}\n\nBody.`), true), { title: "A name", body: "Body.", waiting: false });
  }
  assert.equal(dropBoxMark("[[box: drawing]] I can see a curve.\n\nIt turns."), "I can see a curve.\n\nIt turns.");
});

test("words put in front of the mark go with it", () => {
  assert.equal(dropBoxMark("Title: A name\n\nThe box holds printed text, so the mark is:\n\n[[box: text]]\n\nBody."), "Title: A name\n\nBody.");
  assert.equal(dropBoxMark("The box is text.\n[[box: text]]\nBody."), "Body.");
});

test("a reply without the mark is left alone", () => {
  for (const text of ["Body.", "[0, 1] is closed.", "[[a, b], [c, d]] is a matrix.", "**Bold** start.", "A long answer that comes back to the box at its end. " + "It goes on. ".repeat(30) + "\n\n[[box: text]]", "```latex\nx\n```"]) assert.equal(dropBoxMark(text), text);
});

test("no part of the mark is shown while the reply arrives", () => {
  for (const reply of ["[[box: handwriting]]\n\nTitle: A name\n\nBody of it.", "Title: A name\n\n**[[box: text]]**\n\nBody of it.", "[[box: text]]\nBody of it."]) {
    const titled = /Title/.test(reply);
    for (let n = 1; n <= reply.length; n++) {
      const { body } = splitTitle(dropBoxMark(reply.slice(0, n), { arriving: true }), titled);
      assert.ok("Body of it.".startsWith(body.trim()), `after ${n} characters: ${JSON.stringify(body)}`);
    }
  }
  assert.equal(dropBoxMark("[0, 1] is", { arriving: true }), "[0, 1] is");
});

test("only a box sent with its picture is asked for the mark", () => {
  const ask = (more) => buildRequest({ mode: "intuition", reader: "", lines: "L", cited: [], ...more }).system;
  assert.match(ask({ boxed: true, hasImage: true }), /\[\[box: text\]\][\s\S]*\[\[box: drawing\]\][\s\S]*\[\[box: handwriting\]\]/);
  for (const more of [{ hasImage: true }, { boxed: true }, { boxed: true, hasImage: true, chat: true }, { boxed: true, hasImage: true, mode: "summary" }]) assert.doesNotMatch(ask(more), /\[\[box/);
});

test("an answer made without the box's picture says so, and still does after a reload", () => {
  const k = { ...kindFrom({ answer: "A" }), chat: [] };
  assert.equal(statusOf(k), "");
  assert.match(statusOf({ ...k, wordsOnly: "model" }), /model cannot read pictures/);
  assert.match(statusOf({ ...k, wordsOnly: "picture" }), /picture of the box could not be taken/);
  assert.equal(kindFrom(recordOf({ ...k, wordsOnly: "model" })).wordsOnly, "model");
  assert.ok(!("wordsOnly" in recordOf(k)), "nothing extra is kept for an ordinary answer");
});
