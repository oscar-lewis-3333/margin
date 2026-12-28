import test from "node:test";
import assert from "node:assert/strict";
import { nearestBox } from "../js/nearest.js";

const box = (left, top, width = 400, height = 12) => ({ left, top, right: left + width, bottom: top + height });

test("a point beside a line belongs to that line, on its side", () => {
  const lines = [box(100, 0), box(100, 16), box(100, 32)];
  assert.deepEqual(nearestBox(lines, 92, 22), { i: 1, side: "left" });
  assert.deepEqual(nearestBox(lines, 512, 22), { i: 1, side: "right" });
  assert.deepEqual(nearestBox(lines, 300, 13), { i: 0, side: "over" }, "between two lines: the nearer");
  assert.deepEqual(nearestBox(lines, 300, 15.5), { i: 1, side: "over" });
});

test("in the gap between two columns, or two pieces of one line, the nearer counts", () => {
  const pieces = [box(100, 0, 200), box(330, 0, 200)];
  assert.deepEqual(nearestBox(pieces, 305, 6), { i: 0, side: "right" });
  assert.deepEqual(nearestBox(pieces, 325, 6), { i: 1, side: "left" });
});

test("far from any words there is nothing to begin at", () => {
  const lines = [box(100, 0)];
  assert.equal(nearestBox(lines, 30, 6), null, "out in the margin");
  assert.equal(nearestBox(lines, 300, 40), null, "in a figure below");
  assert.equal(nearestBox([box(100, 0, 0, 0)], 100, 0), null, "a piece that takes no room");
  assert.equal(nearestBox([], 0, 0), null);
});
