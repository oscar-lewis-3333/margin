import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { regionScale } from "../js/scale.js";

test("a small region is drawn larger, up to 3x (bug 56)", () => {
  assert.equal(regionScale(200, 100, 1400), 3);
  assert.equal(regionScale(700, 300, 1400), 2);
});
test("a region larger than the limit is drawn smaller, so its longest side is the limit (bug 56)", () => {
  assert.equal(regionScale(2800, 1000, 1400), 0.5);
  assert.equal(regionScale(1000, 2800, 1400), 0.5);
});
test("a huge region is not drawn as a speck, and an empty one does not divide by zero", () => {
  assert.equal(regionScale(100000, 100, 1400), 0.25);
  assert.equal(regionScale(0, 0, 1400), 3);
});
