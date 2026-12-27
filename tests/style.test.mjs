import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../css/style.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
// Everything the rules for exactly this selector declare.
const rules = (selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((m) => m[1].split(",").some((s) => s.trim() === selector)).map((m) => m[2]).join(";");

// PDF.js draws a 9px border around the size it gives a page. With the border counted inside that size the
// print shrinks but the invisible text over it does not, so highlights and their pictures drift down the page.
test("a PDF page keeps its border outside its size, so its print and its text line up", () => {
  assert.match(rules("*"), /box-sizing:\s*border-box/, "the rule this one undoes has gone: is it still needed?");
  assert.match(rules(".pdfViewer .page"), /box-sizing:\s*content-box/);
});
