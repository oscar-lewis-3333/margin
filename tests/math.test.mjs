import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { tidyReply, splitCode } from "../js/math.js";

test("tidyReply: puts back the space between inline maths and a word", () => {
  assert.equal(tidyReply("the sum$X_{t}$as shown"), "the sum $X_{t}$ as shown");
  assert.equal(tidyReply("so $x$ is small"), "so $x$ is small");
});

test("tidyReply: endings that belong to the symbol, and punctuation, are left alone", () => {
  assert.equal(tidyReply("the $n$th term"), "the $n$th term");
  assert.equal(tidyReply("all $k$s differ"), "all $k$s differ");
  assert.equal(tidyReply("equal to $x$."), "equal to $x$.");
  assert.equal(tidyReply("both $a$, $b$"), "both $a$, $b$");
});

test("tidyReply: prices are not maths", () => {
  assert.equal(tidyReply("it costs $5 and $10 today"), "it costs $5 and $10 today");
  assert.equal(tidyReply("costs \\$5 and \\$10"), "costs \\$5 and \\$10");
});

test("tidyReply: displayed maths is untouched, and a bare environment gets $$ round it", () => {
  assert.equal(tidyReply("so $$x^2$$ here"), "so $$x^2$$ here");
  assert.equal(tidyReply("\\begin{aligned} a &= b \\end{aligned}"), "$$\\begin{aligned} a &= b \\end{aligned}$$");
  assert.equal(tidyReply("$$\\begin{aligned} a \\end{aligned}$$"), "$$\\begin{aligned} a \\end{aligned}$$", "already in maths: not wrapped twice");
});

test("tidyReply: code is left exactly as written, maths inside it included", () => {
  const code = "Before\n```python\nx = '$a$b'\nprint(x)\n```\nAfter $y$z";
  const out = tidyReply(code);
  assert.ok(out.includes("x = '$a$b'"));
  assert.ok(out.endsWith("After $y$ z"));
});

test("tidyReply: an unclosed $ stays as written (a reply cut off part-way)", () => {
  assert.equal(tidyReply("we have $x^2 + and then"), "we have $x^2 + and then");
  assert.equal(tidyReply("see $$x^2 + unfinished"), "see $$x^2 + unfinished");
});

test("tidyReply: is idempotent", () => {
  for (const s of ["the sum$X_{t}$as shown", "$a$b and $c$d", "costs $5 and $y$z", "$$x$$y", "a\\begin{cases} 1 \\end{cases}b", "```\ncode\n```"]) {
    const once = tidyReply(s);
    assert.equal(tidyReply(once), once, s);
  }
});

test("tidyReply: nothing and nonsense", () => {
  assert.equal(tidyReply(undefined), "");
  assert.equal(tidyReply(null), "");
  assert.equal(tidyReply(""), "");
  assert.equal(tidyReply(42), "42");
});

test("splitCode: prose and fenced blocks in order, with the language", () => {
  const parts = splitCode("intro\n```python\nprint(1)\n```\noutro");
  assert.equal(parts.length, 3);
  assert.equal(parts[0].prose, "intro\n");
  assert.deepEqual([parts[1].code, parts[1].lang], ["print(1)", "python"]);
  assert.equal(parts[2].prose, "\noutro");
  assert.equal(parts.map((p) => p.prose ?? p.raw).join(""), "intro\n```python\nprint(1)\n```\noutro", "joined back, nothing is lost");
});

test("splitCode: a block still arriving runs to the end; backticks mid-line are not a fence", () => {
  const open = splitCode("text\n```julia\nx = 1\ny = ");
  assert.equal(open.find((p) => p.code !== undefined).code, "x = 1\ny = ");
  assert.equal(splitCode("use ```inline``` here").length, 1);
  assert.equal(splitCode("```").find((p) => p.code !== undefined).code, "");
});

test("splitCode: an indented fence (inside a list) loses its indentation", () => {
  const parts = splitCode("1. step\n   ```python\n   a = 1\n     b = 2\n   ```\n2. next");
  const code = parts.find((p) => p.code !== undefined);
  assert.equal(code.code, "a = 1\n  b = 2");
});

test("splitCode: two blocks", () => {
  const parts = splitCode("```a\n1\n```\nmid\n```b\n2\n```");
  assert.deepEqual(parts.filter((p) => p.code !== undefined).map((p) => [p.lang, p.code]), [["a", "1"], ["b", "2"]]);
});

test("tidyReply and splitCode stay fast on long, awkward replies", () => {
  const cases = ["$".repeat(5000), "$$" + "x ".repeat(5000), "\\[" + "y".repeat(5000), "$a" + " word".repeat(3000), "\\(".repeat(2000), "```\n".repeat(2000), "$x^2$ ".repeat(3000), "$ ".repeat(4000)];
  for (const s of cases) {
    const start = performance.now();
    tidyReply(s);
    const ms = performance.now() - start;
    assert.ok(ms < 1500, `${JSON.stringify(s.slice(0, 12))}… took ${Math.round(ms)} ms`);
  }
});

// ---- bullets in an answer are a list ----
import { renderReply } from "../js/math.js";
function fakeElement(tag) {
  const el = { tag, children: [], dataset: {}, append(...n) { el.children.push(...n); }, appendChild(n) { el.children.push(n); return n; },
    querySelectorAll: () => [], get childElementCount() { return el.children.filter((c) => typeof c !== "string").length; },
    set textContent(v) { if (v === "") el.children = []; else el.children = [v]; } };
  return el;
}
const shape = (el) => (typeof el === "string" ? el : { [el.tag]: el.children.map(shape) });
function drawn(text, options) {
  const had = globalThis.document;
  globalThis.document = { createElement: fakeElement };
  try { const target = fakeElement("div"); renderReply(target, text, options); return target.children.map(shape); } finally { globalThis.document = had; }
}
test("bullets, one to a paragraph, are one list", () => {
  assert.deepEqual(drawn("- one point\n\n- another point\n\n- a third"), [{ ul: [{ li: ["one point"] }, { li: ["another point"] }, { li: ["a third"] }] }]);
});
test("bullets on lines of their own in one paragraph are a list too, and • counts", () => {
  assert.deepEqual(drawn("• first\n• second"), [{ ul: [{ li: ["first"] }, { li: ["second"] }] }]);
});
test("a lone dash, or a dash in the middle of a paragraph, is text; other paragraphs are as before", () => {
  assert.deepEqual(drawn("- only one"), [{ p: ["- only one"] }]);
  assert.deepEqual(drawn("A sentence - with a dash.\n\nAnother."), [{ p: ["A sentence - with a dash."] }, { p: ["Another."] }]);
  assert.deepEqual(drawn("Intro paragraph.\n\n- one\n\n- two\n\nClosing."), [{ p: ["Intro paragraph."] }, { ul: [{ li: ["one"] }, { li: ["two"] }] }, { p: ["Closing."] }]);
  assert.deepEqual(drawn("-5 is a number\n\n- 3 is another"), [{ p: ["-5 is a number"] }, { p: ["- 3 is another"] }]);
});

import { splitList } from "../js/math.js";
test("83: an introduction straight above its bullets is split from them", () => {
  assert.deepEqual(splitList("Main points:\n* one\n* two"), ["Main points:", "* one\n* two"]);
  assert.deepEqual(splitList("- one\n- two"), ["- one\n- two"]);
  assert.deepEqual(splitList("Intro\n- only one"), ["Intro\n- only one"]);
  assert.deepEqual(splitList("$$a\n- b\n- c"), ["$$a\n- b\n- c"], "inside displayed maths");
});

test("splitCode: code fenced on one line is code, and what follows it is prose", () => {
  const text = "Run this:\n```pip install numpy```\nThen $x$ is small.\n\nSecond paragraph.";
  const parts = splitCode(text);
  assert.deepEqual(parts.map((p) => p.prose ?? [p.code]), ["Run this:\n", ["pip install numpy"], "\nThen $x$ is small.\n\nSecond paragraph."]);
  assert.equal(parts.map((p) => p.prose ?? p.raw).join(""), text, "joined back, nothing is lost");
  assert.equal(tidyReply(text), text);
  assert.deepEqual(splitCode("```ls -l``` lists the files").map((p) => p.prose ?? [p.code]), ["", ["ls -l"], " lists the files"]);
  const two = splitCode("- a\n  ```one```\n- b\n  ```two```\n```python\nx = 1\n```");
  assert.deepEqual(two.filter((p) => p.code !== undefined).map((p) => [p.lang, p.code]), [["", "one"], ["", "two"], ["python", "x = 1"]]);
});

test("splitCode: a fence arriving a character at a time never loses text", () => {
  for (const text of ["Run:\n```pip install numpy```\nThen stop.", "Run:\n```python\nx = 1\n```\nThen stop."]) {
    for (let n = 0; n <= text.length; n++) {
      const part = text.slice(0, n);
      assert.equal(splitCode(part).map((p) => p.prose ?? p.raw).join(""), part);
    }
  }
  assert.deepEqual(splitCode("a\n```python").map((p) => p.prose ?? [p.code, p.lang]), ["a\n", ["", "python"]]);
});

import katex from "katex";
// The LaTeX handed to KaTeX for a reply.
function typeset(text) {
  const { render } = katex;
  const given = [];
  katex.render = (tex) => { given.push(tex); };
  try { drawn(text); } finally { katex.render = render; }
  return given;
}
test("a \\label is not drawn: KaTeX does not know it and would show it in red", () => {
  const cases = {
    "$$\\begin{equation}\\label{eq:a} x^2 = 1 \\end{equation}$$": "\\begin{equation} x^2 = 1 \\end{equation}",
    "\\begin{align} a &= b \\label {x}\\\\\\label{y_1} c &= d \\end{align}": "\\begin{align} a &= b \\\\ c &= d \\end{align}",
    "so $x \\label{in line}$ here": "x ",
  };
  for (const [text, tex] of Object.entries(cases)) {
    assert.deepEqual(typeset(text), [tex]);
    assert.ok(!katex.renderToString(tex, { displayMode: true, throwOnError: true }).includes("katex-error"));
  }
  assert.deepEqual(typeset("$a \\\\label{b}$"), ["a \\\\label{b}"], "a line break, then the word");
});
test("a \\label stays in the LaTeX source and in what is copied", () => {
  const source = "\\begin{equation}\\label{eq:a} x = 1 \\end{equation}";
  const { render } = katex;
  katex.render = () => {};
  try {
    const [block] = drawn("```latex\n" + source + "\n```");
    assert.deepEqual(block.div[1], { details: [{ summary: ["LaTeX source"] }, { pre: [{ code: [source] }] }] });
  } finally { katex.render = render; }
  assert.equal(tidyReply("$x \\label{a}$"), "$x \\label{a}$");
});

test("stars in code, products and powers are not emphasis", () => {
  for (const s of ["The line `r = x**2 + y**2` squares both.", "so 2*3 = 6 and 4*5 = 20, x**2 + y**2 = 1", "`f(*args, **kw)` passes `**kw` on", "Compare `df$x` with `df$y` first"]) assert.deepEqual(drawn(s), [{ p: [s] }]);
  assert.deepEqual(drawn("**P**rincipal and *it* and 这是**重点**内容"), [{ p: [{ strong: ["P"] }, "rincipal and ", { em: ["it"] }, " and 这是", { strong: ["重点"] }, "内容"] }]);
  assert.deepEqual(drawn("Write `$x^2$` for it"), [{ p: ["Write `", { span: ["$x^2$"] }, "` for it"] }]);
  assert.deepEqual(drawn("a *b* c", { stars: false }), [{ p: ["a *b* c"] }], "the reader's own words");
});

test("the reader's lines on a card stay lines; a reply's line break is a space", () => {
  assert.equal(drawn("First\nSecond\nThird", { seen: false, lines: true }).length, 3);
  assert.equal(drawn("$$\na\n$$\nthen", { seen: false, lines: true }).length, 2);
  assert.equal(drawn("First\nSecond", { seen: false }).length, 1);
});

test("maths inside \\text inside a formula, and a blank line in \\[ \\]", () => {
  const f = "$f(x) = \\begin{cases} 1 & \\text{if $x>0$} \\\\ 0 & \\text{else} \\end{cases}$";
  assert.deepEqual(drawn(`The sign is ${f} here.`), [{ p: ["The sign is ", { span: [f] }, " here."] }]);
  assert.equal(drawn("So \\begin{cases} 1 & \\text{if $x>0$} \\end{cases} here.")[0].p[0], "So ");
  assert.equal(drawn("Then \\[ a = b\n\n+ c \\] done.").length, 1);
  assert.equal(drawn("One.\n\nTwo \\\\[2pt] three.\n\nFour.").length, 3);
  assert.equal(drawn("$$ \\left\\[ a \\right\\] $$\n\nThen.").length, 2);
  const t = performance.now();
  tidyReply("$" + "\\text{a} ".repeat(60));
  assert.ok(performance.now() - t < 200, "an unclosed formula is not read over and over");
});
