// Whether a drawn box holds only printed text, so the rules for drawings can be left out.
import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { onlyText } from "../js/ink.js";
import { buildRequest } from "../js/prompt.js";

const W = 200;
const H = 100;
const paper = () => new Uint8ClampedArray(W * H * 4).fill(255);
const draw = (data, x0, y0, x1, y1, shade = 0) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.fill(shade, (y * W + x) * 4, (y * W + x) * 4 + 3); return data; };
const line = { x0: 10, y0: 10, x1: 190, y1: 40 };

test("print on its own text counts as text, with a few stray pixels", () => {
  const page = draw(paper(), 20, 20, 180, 30);
  assert.equal(onlyText(page, W, H, [line]), true);
  assert.equal(onlyText(draw(page, 100, 60, 105, 62), W, H, [line]), true);
});
test("a line drawn away from the text does not", () => {
  assert.equal(onlyText(draw(draw(paper(), 20, 20, 180, 30), 20, 70, 180, 72), W, H, [line]), false);
});
test("ink with no text at all (a scan, handwriting) does not, nor does blank paper", () => {
  assert.equal(onlyText(draw(paper(), 20, 20, 180, 30), W, H, []), false);
  assert.equal(onlyText(paper(), W, H, [line]), false);
});
test("a pale tint behind the text is not ink, and a box past the edge is cut to the picture", () => {
  assert.equal(onlyText(draw(draw(paper(), 0, 0, W, H, 235), 20, 20, 180, 30), W, H, [{ x0: -50, y0: -50, x1: 500, y1: 45 }]), true);
});

test("a box known to hold only print is sent its picture without the rules for drawings", () => {
  const ask = (more) => buildRequest({ mode: "define", reader: "", lines: "L", cited: [], boxed: true, hasImage: true, style: "steps", ...more });
  assert.match(ask({}).system, /I can see/);
  const plain = ask({ onlyPrint: true });
  assert.doesNotMatch(plain.system, /I can see|\[\[box|Reading:/);
  assert.match(plain.user, /attached image/);
  assert.equal(ask({ onlyPrint: true, mode: "summary" }).system, ask({ mode: "summary" }).system, "a summary's own picture rule stays");
});
