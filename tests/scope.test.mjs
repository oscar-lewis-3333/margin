import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CHECK = fileURLToPath(new URL("./scopecheck.mjs", import.meta.url));
const run = (...args) => execFileSync(process.execPath, ["--expose-internals", "--no-warnings", CHECK, ...args], { encoding: "utf8", input: args.input });
const free = (source) => JSON.parse(execFileSync(process.execPath, ["--expose-internals", "--no-warnings", CHECK, "--stdin"], { encoding: "utf8", input: source }));
const names = (source) => Object.keys(free(source)).sort();

// What the browser provides. Anything else a file uses must be declared in that file or imported.
const PLATFORM = new Set(`getSelection getComputedStyle parseFloat AbortController Array Blob Boolean BroadcastChannel DOMException Date Error Event File Image Infinity IntersectionObserver JSON Map Math Node Number
  Headers Intl Object Option Promise Range RegExp Request ResizeObserver Response Set String TextDecoder TextEncoder URL URLSearchParams Uint8Array btoa caches cancelAnimationFrame
  clearInterval clearTimeout createImageBitmap crypto document fetch globalThis history indexedDB localStorage location navigator performance requestAnimationFrame self
  sessionStorage setInterval setTimeout undefined window`.split(/\s+/));

test("the checker finds a name nothing declares", () => {
  assert.deepEqual(names("function f() { return missing + 1; }"), ["missing"]);
  assert.deepEqual(names("const a = b.c; a.d(e);"), ["b", "e"]);
  assert.deepEqual(names("x = 1;"), ["x"]);
  assert.deepEqual(names("class A extends B { m() { return C; } }"), ["B", "C"]);
});

test("the checker does not report what is declared, however it is declared", () => {
  assert.deepEqual(names(`
    import def, { a, b as c } from "./x.js"; import * as ns from "./y.js";
    const { d, e: [f, ...g], ...h } = def; let i, j = a;
    function k(l, { m, n = c } = {}, ...o) { var p = 1; { let q = p; } return [l, m, n, o, q0, ns, d, f, g, h, i, j]; var q0; }
    const r = (s) => s + k; class T { static u = r; #v = 1; w(x = T) { return x; } }
    try { k(); } catch ({ message: y }) { y; } finally { }
    for (const z of [1]) z; for (let aa = 0; aa < 1; aa++) aa; for (var bb in {}) bb;
    outer: for (;;) { break outer; }
    switch (1) { case 1: let cc = 1; cc; }
    export const dd = () => ee; export function ee() {} export default class {}
    function hoisted() { return later(); function later() {} }
    const fx = function named() { return named; };
  `), []);
});

test("the checker knows scope: a name declared in one function is not visible in another or after its block", () => {
  assert.deepEqual(names("function f() { const a = 1; } function g() { return a; }"), ["a"]);
  assert.deepEqual(names("{ let a = 1; } a;"), ["a"]);
  assert.deepEqual(names("for (let i = 0; i < 1; i++) {} i;"), ["i"]);
  assert.deepEqual(names("try {} catch (e) {} e;"), ["e"]);
  assert.deepEqual(names("const o = { key: 1, [computed]: 2, short }; o.prop; o[idx];"), ["computed", "idx", "short"]);
});

test("the checker reports each name with the lines it is used on", () => {
  assert.deepEqual(free("a;\n\nb;\na;"), { a: [1, 4], b: [3] });
});

test("every file in js/ and sw.js uses only names it declares, imports, or the browser provides", () => {
  const all = JSON.parse(run());
  const unknown = [];
  for (const [file, used] of Object.entries(all)) for (const [name, lines] of Object.entries(used)) if (!PLATFORM.has(name)) unknown.push(`${file}:${lines[0]} uses ${name}, which is not declared there`);
  assert.deepEqual(unknown, []);
});

const wiring = (files) => JSON.parse(execFileSync(process.execPath, ["--expose-internals", "--no-warnings", CHECK, "--wiring-stdin"], { encoding: "utf8", input: JSON.stringify(files) }));

test("wiring: a factory's needs and its call must agree", () => {
  const factory = "export function createThing(ctx) { const { a, b } = ctx; return () => ctx.c + a + b; }";
  assert.deepEqual(wiring({ "t.js": factory, "app.js": "const t = createThing({ a, b, get c() { return 1; } });" }), []);
  const missing = wiring({ "t.js": factory, "app.js": "createThing({ a, b });" });
  assert.match(missing[0], /reads ctx\.c, which this call does not pass/);
  const extra = wiring({ "t.js": factory, "app.js": "createThing({ a, b, c, d });" });
  assert.match(extra[0], /passes d to createThing, which never reads it/);
  assert.match(wiring({ "t.js": factory })[0], /never called/);
  assert.deepEqual(wiring({ "t.js": factory, "app.js": "createThing({ ...rest });" }), [], "a spread cannot be checked");
});

test("every createX(ctx) factory in js/ is called with exactly what it reads from ctx", () => {
  const problems = JSON.parse(run("--wiring"));
  assert.deepEqual(problems, []);
});
