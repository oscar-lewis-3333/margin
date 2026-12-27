import "./setup.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// ---- a pretend browser ----
const MB = 2 ** 20;
let items, copies, room, refuseCache, onPut;
const full = () => Object.assign(new Error("full"), { name: "QuotaExceededError" });
const cache = {
  match: async (url) => copies.get(url),
  put: async (url, response) => {
    await onPut?.(url);
    if (room !== null && [...copies.values()].length >= room) throw full();
    copies.set(url, response);
  },
  delete: async (url) => copies.delete(url),
  keys: async () => [...copies.keys()].map((url) => ({ url })),
};
const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
define("localStorage", {
  get length() { return items.size; },
  key: (i) => [...items.keys()][i] ?? null,
  getItem: (k) => items.get(k) ?? null,
  setItem: (k, v) => { items.set(k, String(v)); },
  removeItem: (k) => { items.delete(k); },
});
define("location", { origin: "https://example.org", href: "https://example.org/margin/" });
define("navigator", { storage: { estimate: async () => estimate } });
let estimate;
const useCaches = () => define("caches", {
  open: async () => { if (refuseCache) throw new Error("refused"); return cache; },
  delete: async () => { if (refuseCache) throw new Error("refused"); copies.clear(); return true; },
});

const recent = await import("../js/recent.js");
beforeEach(() => {
  items = new Map(); copies = new Map(); room = null; refuseCache = false; onPut = null; estimate = {};
  useCaches();
});

let clock = Date.UTC(2026, 11, 1);
const realNow = Date.now;
Date.now = () => (clock += 1000);
process.on("exit", () => { Date.now = realNow; });

// A file whose bytes are never really that long.
const file = (size = MB) => ({ size, arrayBuffer: async () => new ArrayBuffer(8) });
const open = (id, more = {}) => recent.opened({ id, name: id + ".pdf", size: MB, pages: 48, ...more });
const openAndKeep = async (id, size = MB) => { open(id, { size }); return recent.keep(id, file(size)); };
const idle = () => new Promise((resolve) => { setTimeout(resolve, 5); });
const ids = () => recent.list().map((r) => r.id);
const kept = () => [...copies.keys()].map((url) => url.split("/").pop()).sort();

test("newest first, once each, and a file opened again moves to the top with its place and its newest name", () => {
  open("a"); open("b");
  recent.moved("a", { page: 12, place: { pageNumber: 11, left: 0, top: 80, scale: "page-width" } });
  open("a", { name: "renamed.pdf" });
  assert.deepEqual(ids(), ["a", "b"]);
  const [a] = recent.list();
  assert.equal(a.name, "renamed.pdf");
  assert.equal(a.page, 12);
  assert.deepEqual(recent.placeOf("a"), { pageNumber: 11, left: 0, top: 80, scale: "page-width" });
  assert.equal(recent.placeOf("never opened"), null);
});

test("an 11th PDF takes the oldest off the list, with its copy", async () => {
  for (let i = 0; i < 11; i++) await openAndKeep("p" + i);
  await idle();
  assert.equal(ids().length, 10);
  assert.ok(!ids().includes("p0"));
  assert.ok(!kept().includes("p0"));
});

test("a PDF over 100 MB is listed without a copy", async () => {
  assert.equal(await openAndKeep("big", 101 * MB), false);
  assert.deepEqual(kept(), []);
  assert.equal(recent.list()[0].kept, false);
});

test("past 300 MB in all, the copies opened longest ago go, and their rows stay", async () => {
  for (const id of ["a", "b", "c", "d"]) await openAndKeep(id, 90 * MB);
  assert.deepEqual(kept(), ["b", "c", "d"]);
  assert.deepEqual(ids(), ["d", "c", "b", "a"]);
  assert.equal(recent.list().at(-1).kept, false);
});

test("a copy is found again from any folder of the site, so renaming Margin's folder loses nothing", async () => {
  await openAndKeep("a");
  assert.deepEqual([...copies.keys()], ["https://example.org/margin-pdfs/a"]);
  location.href = "https://example.org/another/folder/";
  assert.ok(await recent.copyOf("a"));
  location.href = "https://example.org/margin/";
});

test("saving a place never lists a PDF: not one removed, nor any after everything was deleted", async () => {
  open("a");
  await recent.remove("a").done;
  recent.moved("a", { page: 3, place: null });
  assert.deepEqual(ids(), []);
  open("b");
  await recent.clear();
  recent.moved("b", { page: 3, place: null });
  assert.deepEqual(ids(), []);
  assert.equal([...items.keys()].filter((k) => k.startsWith("margin.recent.")).length, 0);
});

test("a tab that was busy while another deleted everything cannot bring a name back", async () => {
  open("a");
  const stale = [...items].find(([k]) => k.startsWith("margin.recent."));
  await recent.clear();
  items.set(...stale); // what that tab writes, from what it read before
  assert.deepEqual(ids(), []);
  assert.equal(recent.placeOf("a"), null);
});

test("a PDF removed, or everything deleted, while its copy is being written leaves no copy", async () => {
  open("a");
  onPut = () => { onPut = null; recent.remove("a"); };
  assert.equal(await recent.keep("a", file()), false);
  await idle();
  assert.deepEqual(kept(), []);
  open("b");
  onPut = async () => { onPut = null; await recent.clear(); };
  assert.equal(await recent.keep("b", file()), false);
  assert.deepEqual(kept(), []);
});

test("× takes the row and the copy at once, and Undo brings both back in their place", async () => {
  await openAndKeep("a"); await openAndKeep("b");
  recent.moved("a", { page: 7, place: { pageNumber: 7, left: 0, top: 1, scale: 150 } });
  const removal = recent.remove("a");
  assert.deepEqual(ids(), ["b"]);
  assert.equal(await removal.done, true);
  assert.deepEqual(kept(), ["b"]);
  assert.equal(await removal.undo(), true);
  assert.deepEqual(ids(), ["b", "a"]);
  assert.deepEqual(kept(), ["a", "b"]);
  assert.equal(recent.placeOf("a").scale, 150);
  assert.equal(recent.remove("never listed"), null);
});

test("Undo does nothing once everything has been deleted or the list has been turned off", async () => {
  await openAndKeep("a");
  const one = recent.remove("a");
  await recent.clear();
  assert.equal(await one.undo(), false);
  await openAndKeep("b");
  const two = recent.remove("b");
  await recent.setKeeping(false);
  assert.equal(await two.undo(), false);
  assert.deepEqual(ids(), []);
  assert.deepEqual(kept(), []);
});

test("the setting: on until turned off, which removes the list and the copies at once and keeps none after", async () => {
  assert.equal(recent.keeping(), true);
  await openAndKeep("a");
  assert.equal(await recent.setKeeping(false), true);
  assert.equal(recent.keeping(), false);
  assert.deepEqual([ids(), kept()], [[], []]);
  assert.equal(open("b"), false);
  assert.equal(await recent.keep("b", file()), false);
  await recent.setKeeping(true);
  assert.deepEqual(ids(), []); // the PDF still open is listed when it is next opened
  assert.equal(open("b"), true);
});

test("with the browser's space short, older copies make way, but not for a copy that would still not fit", async () => {
  await openAndKeep("a", 20 * MB); await openAndKeep("b", 20 * MB);
  estimate = { quota: 1000 * MB, usage: 950 * MB }; // 50 MB, of which 40 is left for notes
  assert.equal(await openAndKeep("c", 20 * MB), true);
  assert.deepEqual(kept(), ["b", "c"]);
  estimate = { quota: 1000 * MB, usage: 999 * MB };
  assert.equal(await openAndKeep("d", 90 * MB), false);
  assert.deepEqual(kept(), ["b", "c"]);
  assert.equal(recent.list()[0].kept, false);
});

test("a browser that says it is full after all: the oldest copies go and it is tried once more", async () => {
  await openAndKeep("a"); await openAndKeep("b");
  room = 2;
  assert.equal(await openAndKeep("c"), true);
  assert.deepEqual(kept(), ["b", "c"]);
  room = 0;
  assert.equal(await openAndKeep("d"), false);
  assert.equal(recent.list()[0].kept, false);
});

test("making room for a note drops the copies and leaves the rows", async () => {
  await openAndKeep("a"); await openAndKeep("b");
  await recent.dropCopies();
  assert.deepEqual(kept(), []);
  assert.deepEqual(recent.list().map((r) => r.kept), [false, false]);
});

test("a copy the browser has cleared is noticed, at the start and when it is asked for", async () => {
  await openAndKeep("a"); await openAndKeep("b");
  copies.delete("https://example.org/margin-pdfs/a");
  assert.equal(await recent.copyOf("a"), null);
  assert.equal(recent.list().find((r) => r.id === "a").kept, false);
  copies.clear();
  copies.set("https://example.org/margin-pdfs/not-listed", new Response("x"));
  await recent.tidy();
  assert.deepEqual(kept(), []);
  assert.equal(recent.list().find((r) => r.id === "b").kept, false);
});

test("a tab closed just after its copy was written: the next start finds the copy, so × and a full browser can delete it", async () => {
  await openAndKeep("a");
  const row = JSON.parse(items.get("margin.recent.a"));
  items.set("margin.recent.a", JSON.stringify({ ...row, kept: false })); // closed before the row could say so
  await recent.tidy();
  assert.equal(recent.list()[0].kept, true);
  assert.equal(await recent.remove("a").done, true);
  assert.deepEqual(kept(), []);
});

test("the sample is listed, without a copy of its own", async () => {
  open("s", { sample: true });
  assert.equal(await recent.keep("s", file()), false);
  assert.equal(recent.list()[0].sample, true);
});

test("no digest, no cache, no localStorage or a damaged entry: nothing fails", async () => {
  assert.equal(open(null), false);
  items.set("margin.recent.x", "{not json"); items.set("margin.recent.y", "[]"); items.set("margin.recent.z", "null");
  assert.deepEqual(ids(), []);
  refuseCache = true;
  assert.equal(await openAndKeep("a"), false);
  assert.deepEqual(ids(), ["a"]);
  assert.equal(await recent.clear(), false, "says that the copies may still be there");
  assert.deepEqual(ids(), []);
  define("caches", undefined);
  assert.equal(await openAndKeep("b"), false);
  assert.equal(await recent.clear(), true);
  const { getItem, setItem } = localStorage;
  localStorage.getItem = localStorage.setItem = () => { throw new Error("refused"); };
  assert.deepEqual([open("c"), ids(), recent.placeOf("c")], [false, [], null]);
  Object.assign(localStorage, { getItem, setItem });
});
