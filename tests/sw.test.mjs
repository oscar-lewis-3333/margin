// The service worker's keeping of files, run against a fake cache and network (no browser).
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SOURCE = readFileSync(fileURLToPath(new URL("../sw.js", import.meta.url)), "utf8");
const ORIGIN = "http://localhost:8765/";

function worker({ failing = [] } = {}) {
  const kept = new Map();
  const fetched = [];
  const handlers = {};
  const cache = { match: async (u) => kept.get(typeof u === "string" ? u : u.url), put: async (u, r) => { kept.set(typeof u === "string" ? u : u.url, r); }, keys: async () => [], delete: async () => true };
  const sandbox = {
    self: { location: { href: ORIGIN + "sw.js" }, addEventListener: (type, fn) => { handlers[type] = fn; }, skipWaiting() {}, clients: { claim() {} } },
    caches: { open: async () => cache, match: async (u) => kept.get(typeof u === "string" ? u : u.url) },
    fetch: async (u) => {
      const href = typeof u === "string" ? u : u.url;
      fetched.push(href);
      if (failing.some((f) => href.includes(f))) throw new Error("offline");
      return new Response("data:" + href, { status: 200, headers: { "Content-Type": "application/octet-stream" } });
    },
    Response, Request, URL, URLSearchParams, Promise, console,
  };
  vm.runInNewContext(SOURCE, sandbox);
  const send = async (data) => {
    let work;
    handlers.message({ data, waitUntil: (p) => { work = p; } });
    await work;
  };
  return { kept, fetched, send };
}

const dataUrls = (n) => Array.from({ length: n }, (_, i) => `${ORIGIN}vendor/pdfjs/cmaps/f${i}.bcmap`);

test("keepData keeps every listed data file, and does not fetch the page again", async () => {
  const w = worker();
  await w.send({ keepData: dataUrls(10) });
  assert.equal(w.kept.size, 10);
  assert.ok(!w.fetched.includes(ORIGIN), "the home page is fetched only for the first-visit message");
});
test("keepData skips files already kept, so a repeat visit downloads nothing", async () => {
  const w = worker();
  await w.send({ keepData: dataUrls(6) });
  const before = w.fetched.length;
  await w.send({ keepData: dataUrls(6) });
  assert.equal(w.fetched.length, before);
});
test("keepData keeps what it can when one file will not come, and ignores other sites and test files", async () => {
  const w = worker({ failing: ["f3."] });
  await w.send({ keepData: [...dataUrls(6), "https://example.com/x", ORIGIN + "tests/secret.js", "not a url"] });
  assert.equal(w.kept.size, 5);
  assert.ok(![...w.kept.keys()].some((k) => k.includes("example.com") || k.includes("tests/")));
});
test("the first-visit message still keeps the page and the listed files", async () => {
  const w = worker();
  await w.send({ keep: [`${ORIGIN}js/app.js?v=1`, `${ORIGIN}css/style.css?v=1`] });
  assert.ok(w.kept.has(ORIGIN));
  assert.equal(w.kept.size, 3);
});
test("a message with neither list does nothing", async () => {
  const w = worker();
  let called = false;
  const real = w.send;
  await real({ hello: 1 }).catch(() => { called = true; });
  assert.equal(w.kept.size, 0);
});
