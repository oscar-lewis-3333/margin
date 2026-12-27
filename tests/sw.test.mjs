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
      if (href === ORIGIN) return new Response('MARGIN_VERSION = "1"');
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

// ---- storage full, and a new version arriving ----
const LIB = (n) => `${ORIGIN}vendor/lib-${n}/lib.mjs`;
const SCRIPTS = (v) => [`${ORIGIN}js/app.js?v=${v}`, `${ORIGIN}js/math.js?v=${v}`];
// A site whose version, connection and storage can change; get() asks as the page does.
function site(version) {
  const s = { version, online: true, lost: [], full: () => false, broken: false, kept: new Map() };
  const href = (u) => (typeof u === "string" ? u : u.url);
  const reply = (url) => (url === ORIGIN
    ? `MARGIN_VERSION = "${s.version}"; PDFJS_DIR = "vendor/lib-${s.version}";`
    : `${url} as served by ${s.version}`);
  const check = () => { if (s.broken) throw new DOMException("Unexpected internal error", "UnknownError"); };
  const cache = {
    match: async (u) => { check(); return s.kept.get(href(u))?.clone(); },
    put: async (u, r) => { check(); if (s.full(href(u))) throw new DOMException("Quota exceeded", "QuotaExceededError"); s.kept.set(href(u), r); },
    keys: async () => [...s.kept.keys()].map((u) => new Request(u)),
    delete: async (u) => s.kept.delete(href(u)),
  };
  const handlers = {};
  vm.runInNewContext(SOURCE, {
    self: { location: { href: ORIGIN + "sw.js" }, addEventListener: (type, fn) => { handlers[type] = fn; }, skipWaiting() {}, clients: { claim() {} } },
    caches: { open: async () => { check(); return cache; }, match: cache.match },
    fetch: async (u) => {
      if (!s.online || s.lost.includes(href(u))) throw new TypeError("offline");
      return new Response(reply(href(u)));
    },
    Response, Request, URL, URLSearchParams, Promise, console,
  });
  const settled = () => new Promise((done) => setTimeout(done, 20)); // work after the reply
  s.get = async (url) => {
    let answer;
    handlers.fetch({ request: new Request(url), respondWith: (p) => { answer = p; }, waitUntil() {} });
    const text = await (await answer).text();
    await settled();
    return text;
  };
  // The page's own message once it has loaded: what it loaded, for version v.
  s.loaded = async (v = s.version) => {
    let work;
    handlers.message({ data: { keep: [...SCRIPTS(v), LIB(v), `${ORIGIN}icons/icon.svg`] }, waitUntil: (p) => { work = p; } });
    await work;
  };
  // Opens the app: the page, the files its version names, then the message. Gives what it ran.
  s.open = async () => {
    const page = await s.get(ORIGIN);
    const v = page.match(/VERSION = "(\d+)"/)[1];
    const files = [];
    for (const url of [...SCRIPTS(v), LIB(v)]) files.push(await s.get(url));
    if (s.online) await s.loaded(v);
    return { version: v, whole: files.every((f, i) => f === `${[...SCRIPTS(v), LIB(v)][i]} as served by ${v}`) };
  };
  return s;
}

test("storage full: a file that cannot be kept is still given to the page", async () => {
  const s = site("1");
  s.full = () => true;
  assert.deepEqual(await s.open(), { version: "1", whole: true });
  assert.equal(await s.get(ORIGIN + "icons/icon.svg"), ORIGIN + "icons/icon.svg as served by 1");
});

test("storage that cannot be read or opened at all does not stop the app either", async () => {
  const s = site("1");
  s.broken = true;
  assert.deepEqual(await s.open(), { version: "1", whole: true });
});

test("storage full with an older version kept: the new page is shown, not the older one", async () => {
  const s = site("1");
  await s.open();
  s.version = "2";
  s.full = () => true;
  assert.deepEqual(await s.open(), { version: "2", whole: true });
  s.online = false;
  assert.deepEqual(await s.open(), { version: "1", whole: true }, "offline: the older version, whole");
});

test("a new version replaces the older one offline once its files are kept", async () => {
  const s = site("1");
  await s.open();
  s.version = "2";
  await s.open();
  s.online = false;
  assert.deepEqual(await s.open(), { version: "2", whole: true });
  assert.ok(![...s.kept.keys()].some((k) => k.includes("v=1") || k.includes("lib-1")), "the older version's files are gone");
});

test("the connection is lost straight after a new page arrives: the older version still opens offline", async () => {
  const s = site("1");
  await s.open();
  s.version = "2";
  await s.get(ORIGIN);
  s.online = false;
  assert.deepEqual(await s.open(), { version: "1", whole: true });
});

test("one file of the new version does not come: the older version stays until it does", async () => {
  const s = site("1");
  await s.open();
  s.version = "2";
  s.lost = [SCRIPTS("2")[1]];
  await s.get(ORIGIN);
  await s.loaded();
  s.online = false;
  assert.deepEqual(await s.open(), { version: "1", whole: true });
  s.online = true;
  s.lost = [];
  await s.open();
  s.online = false;
  assert.deepEqual(await s.open(), { version: "2", whole: true });
});

test("a new version is published while the older page is still loading: the new page is not kept without its files", async () => {
  const s = site("1");
  await s.open();
  s.version = "2";
  await s.loaded("1");
  s.online = false;
  assert.deepEqual(await s.open(), { version: "1", whole: true });
});
