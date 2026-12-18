import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { sseEvents, readStream, StreamUnreadable, send, errorBody } from "../js/providers/sse.js";
import { chatExplain } from "../js/providers/chat.js";
import { ProviderError } from "../js/providers/errors.js";

const enc = new TextEncoder();
const streamOf = (chunks) => new ReadableStream({
  start(c) { for (const x of chunks) c.enqueue(typeof x === "string" ? enc.encode(x) : x); c.close(); },
});
const collect = async (it) => { const out = []; for await (const x of it) out.push(x); return out; };
const sse = (...objs) => objs.map((o) => `data: ${typeof o === "string" ? o : JSON.stringify(o)}\n\n`).join("");

test("sseEvents: one event per blank-line block", async () => {
  const out = await collect(sseEvents(streamOf([sse({ a: 1 }, { a: 2 })])));
  assert.deepEqual(out, [{ a: 1 }, { a: 2 }]);
});

test("sseEvents: an event split across chunks, even in the middle of a word or a CRLF", async () => {
  const whole = 'data: {"t":"héllo"}\r\n\r\ndata: {"t":2}\r\n\r\n';
  const bytes = enc.encode(whole);
  for (let cut = 1; cut < bytes.length; cut++) {
    const out = await collect(sseEvents(streamOf([bytes.slice(0, cut), bytes.slice(cut)])));
    assert.deepEqual(out, [{ t: "héllo" }, { t: 2 }], `cut at ${cut}`);
  }
});

test("sseEvents: comments, event: lines, bad JSON and [DONE]", async () => {
  let done = 0;
  const text = ": keep-alive\n\nevent: ping\ndata: {\"ok\":1}\n\ndata: {not json\n\ndata: [DONE]\n\n";
  const out = await collect(sseEvents(streamOf([text]), () => done++));
  assert.deepEqual(out, [{ ok: 1 }]);
  assert.equal(done, 1);
});

test("sseEvents: a last event with no closing blank line is still read", async () => {
  assert.deepEqual(await collect(sseEvents(streamOf(['data: {"z":1}']))), [{ z: 1 }]);
});

test("readStream joins text and reports each piece", async () => {
  const seen = [];
  const res = { body: streamOf([sse({ d: "Hel" }, { d: "lo" })]) };
  const text = await readStream(res, (e) => e.d, (d) => seen.push(d));
  assert.equal(text, "Hello");
  assert.deepEqual(seen, ["Hel", "lo"]);
});

test("readStream: no body, or no readable event, means StreamUnreadable", async () => {
  await assert.rejects(readStream({ body: null }, () => ""), StreamUnreadable);
  await assert.rejects(readStream({ body: streamOf(["<html>not a stream</html>"]) }, () => ""), StreamUnreadable);
});

test("readStream: a ProviderError from textOf keeps the text that had arrived", async () => {
  const res = { body: streamOf([sse({ d: "abc" }, { err: 1 })]) };
  await assert.rejects(
    readStream(res, (e) => { if (e.err) throw new ProviderError("busy", "x"); return e.d; }),
    (err) => err.kind === "busy" && err.partial === "abc",
  );
});

test("readStream: a connection lost part-way becomes a network error carrying the partial text", async () => {
  const body = new ReadableStream({
    start(c) { c.enqueue(enc.encode(sse({ d: "part" }))); },
    pull() { throw new Error("socket closed"); },
  });
  await assert.rejects(readStream({ body }, (e) => e.d), (err) => err.kind === "network" && err.partial === "part");
});

test("errorBody parses JSON, arrays and a data: prefix, and gives {} for anything else", async () => {
  assert.deepEqual(await errorBody(new Response('{"error":{"x":1}}')), { error: { x: 1 } });
  assert.deepEqual(await errorBody(new Response('[{"error":{"x":2}}]')), { error: { x: 2 } });
  assert.deepEqual(await errorBody(new Response('data: {"error":{"x":3}}')), { error: { x: 3 } });
  assert.deepEqual(await errorBody(new Response("<html>")), {});
  assert.deepEqual(await errorBody(new Response("null")), {});
});

test("send turns a failed connection into a network error and lets an abort through", async () => {
  const real = globalThis.fetch;
  try {
    globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
    await assert.rejects(send("https://x.test", { body: {} }), (e) => e.kind === "network");
    globalThis.fetch = async () => { throw new DOMException("Aborted", "AbortError"); };
    await assert.rejects(send("https://x.test", { body: {} }), (e) => e.name === "AbortError");
  } finally { globalThis.fetch = real; }
});

// ---- chatExplain (Groq, OpenAI, OpenRouter) ----
const chunk = (content, extra = {}) => ({ model: "m1", choices: [{ delta: { content }, ...extra }] });
const classify = async (status, error) => new ProviderError(status === 429 ? "rate" : "unknown", error.message || "");
function withFetch(handler, run) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return handler(calls.length, init); };
  return run(calls).finally(() => { globalThis.fetch = real; });
}
const base = { url: "https://x.test", headers: {}, body: { model: "m", stream: true, stream_options: { include_usage: true } }, system: "S", user: "U", classify };

test("chatExplain: a finished stream", () => withFetch(
  () => new Response(streamOf([sse(chunk("Hi "), chunk("there", { finish_reason: "stop" }), "[DONE]")])),
  async (calls) => {
    const r = await chatExplain(base);
    assert.equal(r.text, "Hi there");
    assert.equal(r.cutOff, false);
    assert.equal(r.model, "m1");
    assert.deepEqual(calls[0].body.messages.map((m) => m.role), ["system", "user"]);
  },
));

test("chatExplain: finish_reason length is cut off; unknown reasons count as finished", async () => {
  await withFetch(() => new Response(streamOf([sse(chunk("abc", { finish_reason: "length" }), "[DONE]")])),
    async () => assert.equal((await chatExplain(base)).cutOff, true));
  await withFetch(() => new Response(streamOf([sse(chunk("abc", { finish_reason: "end_turn" }), "[DONE]")])),
    async () => assert.equal((await chatExplain(base)).cutOff, false));
});

test("chatExplain: a stream that just stops (no finish reason, no [DONE]) is cut off", () => withFetch(
  () => new Response(streamOf([sse(chunk("abc"))])),
  async () => assert.equal((await chatExplain(base)).cutOff, true),
));

test("chatExplain: pictures go after the text; the system role can be 'developer'; turns follow", () => withFetch(
  () => new Response(streamOf([sse(chunk("ok", { finish_reason: "stop" }), "[DONE]")])),
  async (calls) => {
    await chatExplain({ ...base, systemRole: "developer", image: { mime: "image/jpeg", base64: "AAA" }, turns: [{ role: "assistant", text: "a" }, { role: "user", text: "q" }] });
    const m = calls[0].body.messages;
    assert.equal(m[0].role, "developer");
    assert.equal(m[1].content[0].type, "text");
    assert.equal(m[1].content[1].image_url.url, "data:image/jpeg;base64,AAA");
    assert.deepEqual(m.slice(2).map((x) => x.role), ["assistant", "user"]);
  },
));

test("chatExplain: an unreadable stream is asked again without streaming", () => withFetch(
  (n) => n === 1
    ? new Response("<html>proxy page</html>", { status: 200 })
    : new Response(JSON.stringify({ model: "m2", choices: [{ message: { content: "whole" }, finish_reason: "stop" }] })),
  async (calls) => {
    const r = await chatExplain(base);
    assert.equal(r.text, "whole");
    assert.equal(r.streamed, false);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].body.stream, false);
    assert.ok(!("stream_options" in calls[1].body));
  },
));

test("chatExplain: an HTTP error is classified", () => withFetch(
  () => new Response(JSON.stringify({ error: { message: "slow down" } }), { status: 429 }),
  async () => await assert.rejects(chatExplain(base), (e) => e.kind === "rate"),
));

test("chatExplain: an error inside the stream keeps what had arrived as partial", () => withFetch(
  () => new Response(streamOf([sse(chunk("half"), { error: { code: 429, message: "limit" } })])),
  async () => await assert.rejects(chatExplain(base), (e) => e.kind === "rate" && e.partial === "half"),
));

test("chatExplain: an empty reply is 'empty', or 'blocked' when filtered", async () => {
  await withFetch(() => new Response(streamOf([sse(chunk("", { finish_reason: "stop" }), "[DONE]")])),
    async () => await assert.rejects(chatExplain(base), (e) => e.kind === "empty"));
  await withFetch(() => new Response(streamOf([sse(chunk("", { finish_reason: "content_filter" }), "[DONE]")])),
    async () => await assert.rejects(chatExplain(base), (e) => e.kind === "blocked"));
});

// Known problem (BUG_FIXES.MD 54): a string error code in a stream becomes status 500.
test("chatExplain: OpenAI's string error codes reach classify as their own code (bug 54, fixed)", () => withFetch(
  () => new Response(streamOf([sse({ error: { code: "rate_limit_exceeded", message: "x" } })])),
  async () => {
    let seen;
    await assert.rejects(chatExplain({ ...base, classify: async (status) => { seen = status; return new ProviderError("unknown"); } }));
    assert.equal(seen, 429);
  },
));

test("statusOfCode: numbers stay, known words become their status, anything else is a server fault (bug 54)", async () => {
  const { statusOfCode } = await import("../js/providers/chat.js");
  assert.equal(statusOfCode(429), 429);
  assert.equal(statusOfCode("503"), 503);
  assert.equal(statusOfCode("rate_limit_exceeded"), 429);
  assert.equal(statusOfCode("insufficient_quota"), 402);
  assert.equal(statusOfCode("invalid_api_key"), 401);
  assert.equal(statusOfCode("context_length_exceeded"), 413);
  assert.equal(statusOfCode("something_new"), 500);
  assert.equal(statusOfCode(undefined), 500);
});
