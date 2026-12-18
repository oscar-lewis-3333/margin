import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { installPage } from "./boot/fakedom.mjs";

installPage({ search: "" });
const { askStrong } = await import("../js/strong.js");

const timed = { deepFallbackAfterMs: 20 };
const model = { fallback: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("askStrong: a strong model that answers is used as it is", async () => {
  const levels = [];
  const r = await askStrong({ provider: timed, deepModel: model, signal: new AbortController().signal, heard: () => false, send: async (level) => { levels.push(level); return "ok"; } });
  assert.deepEqual(levels, [true]);
  assert.equal(r.result, "ok");
  assert.equal(r.fellBack, false);
});

test("askStrong: silence past the wait switches to the quicker model, and says so first", async () => {
  const seen = [];
  const r = await askStrong({
    provider: timed, deepModel: model, signal: new AbortController().signal, heard: () => false,
    onFallback: (ms) => seen.push(["fallback", ms]),
    send: async (level, signal) => {
      seen.push(level);
      if (level === true) { await sleep(500); if (signal.aborted) throw new Error("aborted"); }
      return "quick";
    },
  });
  assert.deepEqual(seen, [true, ["fallback", 20], "fallback"]);
  assert.equal(r.result, "quick");
  assert.equal(r.fellBack, true);
});

test("askStrong: once something has arrived it does not switch", async () => {
  const levels = [];
  const r = await askStrong({ provider: timed, deepModel: model, signal: new AbortController().signal, heard: () => true, send: async (level) => { levels.push(level); await sleep(60); return "slow"; } });
  assert.deepEqual(levels, [true]);
  assert.equal(r.result, "slow");
});

test("askStrong: the reader stopping it is an error, not a fallback", async () => {
  const stop = new AbortController();
  const run = askStrong({ provider: timed, deepModel: model, signal: stop.signal, heard: () => false, send: (level, signal) => new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("stopped")))) });
  stop.abort();
  await assert.rejects(run, /stopped/);
});

test.after(() => setTimeout(() => process.exit(process.exitCode || 0), 50).unref?.());
