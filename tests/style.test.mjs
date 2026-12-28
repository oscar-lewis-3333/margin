import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const css = read("css/style.css").replace(/\/\*[\s\S]*?\*\//g, "");
// Everything the rules for exactly this selector declare.
const rules = (selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((m) => m[1].split(",").some((s) => s.trim() === selector)).map((m) => m[2]).join(";");

// The light block, the dark block, and everything after them.
const [, lightBlock, darkBlock, below] = css.match(/^\s*:root\s*\{([^}]*)\}\s*@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}\s*\}([\s\S]*)$/);
const tokens = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const light = tokens(lightBlock);
const dark = { ...light, ...tokens(darkBlock) };

const parse = (c) => c[0] === "#" ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(1)
  : [...c.match(/[\d.]+/g).map(Number), 1].slice(0, 4);
const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3])).concat(1);
const luminance = (c) => c.slice(0, 3).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// PDF.js draws a 9px border around the size it gives a page. With the border counted inside that size the
// print shrinks but the invisible text over it does not, so highlights and their pictures drift down the page.
test("a PDF page keeps its border outside its size, so its print and its text line up", () => {
  assert.match(rules("*"), /box-sizing:\s*border-box/, "the rule this one undoes has gone: is it still needed?");
  assert.match(rules(".pdfViewer .page"), /box-sizing:\s*content-box/);
});

// [words, surface, a tint between them]
const WORDS = [
  ...["bg", "panel", "panel-2", "hover"].flatMap((s) => [["ink", s], ["muted", s]]),
  ...["bg", "panel", "panel-2"].map((s) => ["accent", s]),
  ["accent-ink", "accent"], ["accent-ink", "accent-hover"], ["panel", "danger"], ["ink", "panel", "accent-soft"],
  ...["danger", "ok", "partly"].flatMap((t) => [[t, "panel"], [t, "panel-2"]]),
  ["note-ink", "note-bg"], ["marker-ink", "marker-bg"], ["marker-bg", "paper"],
];
const EDGES = ["bg", "panel", "panel-2", "hover"].map((s) => ["line-strong", s]);

for (const [mode, t] of [["light", light], ["dark", dark]]) {
  test(`${mode} mode: words can be read and the edges of controls can be seen`, () => {
    for (const [pairs, least] of [[WORDS, 4.5], [EDGES, 3]]) {
      for (const [front, back, tint] of pairs) {
        const under = tint ? over(parse(t[tint]), parse(t[back])) : parse(t[back]);
        const got = ratio(parse(t[front]), under);
        assert.ok(got >= least, `--${front} on --${back}${tint ? ` under --${tint}` : ""} is ${got.toFixed(2)}:1, and needs ${least}:1`);
      }
    }
  });
}

test("no rule below the top block names a colour", () => {
  const named = below.split("\n").filter((line) => /#[0-9a-f]{3,8}\b(?![^{]*\{)|\b(rgba?|hsla?|oklch|color)\(|:\s*(white|black|gr[ae]y|red|blue|yellow)\b/i.test(line));
  assert.deepEqual(named, []);
});

test("every colour used is defined, in the light block at least", () => {
  const SET_ELSEWHERE = ["arrow-x", "side-w", "area-w", "area-h"]; // sizes that scripts set
  const used = new Set([...below.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((name) => !(name in light) && !SET_ELSEWHERE.includes(name)), []);
});

test("solid buttons take the writing colour made for them", () => {
  assert.match(rules(".composer-modes .btn.on"), /color:\s*var\(--accent-ink\)/);
  assert.match(rules(".composer-key:active"), /color:\s*var\(--accent-ink\)/);
});

test("what is drawn on PDF paper keeps its colours in both modes", () => {
  assert.match(rules(".box-draw"), /border:[^;]*var\(--marker-bg\)/);
  assert.match(rules(".pdfViewer .canvasWrapper .selection"), /var\(--marker-selection\)/); // PDF.js's own is blue
  const darkOwn = tokens(darkBlock);
  assert.deepEqual(Object.keys(darkOwn).filter((name) => /^(marker|paper)/.test(name)), []);
});

test("a box in a dialog that is hidden stays hidden", () => {
  assert.match(rules("dialog textarea[hidden]"), /display:\s*none/);
});

test("lists, folds and text boxes show the same focus ring as buttons", () => {
  const ring = [...below.matchAll(/:where\(([^)]*)\):focus-visible[^{]*\{([^}]*)\}/g)].find((m) => /outline:[^;]*var\(--accent\)/.test(m[2]));
  assert.ok(ring);
  for (const name of ["button", "select", "summary", "textarea", "input", "a"]) assert.ok(ring[1].split(",").some((s) => s.trim() === name), name);
});

test("the icon, the installed app and the browser's bar use the same colours as the page", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.theme_color, light.accent);
  assert.equal(manifest.background_color, light.bg);
  const page = read("index.html");
  for (const [mode, t] of [["light", light], ["dark", dark]]) {
    assert.ok(page.includes(`<meta name="theme-color" content="${t.panel}" media="(prefers-color-scheme: ${mode})">`), mode);
  }
  const icon = read("icons/icon.svg");
  assert.ok(icon.includes(`<rect width="512" height="512" rx="96" fill="${light.accent}"/>`));
  assert.ok(!icon.includes("#1f5fbf"));
});

test("formulas and code scroll inside a card in Review and Saved too", () => {
  for (const what of [".katex-display", "pre.code-block"]) {
    assert.ok([...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some((m) => m[1].includes(".flash-words") && m[1].includes(what) && /overflow-x:\s*auto/.test(m[2])), what);
  }
});
