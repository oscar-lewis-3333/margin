import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { gemini } from "../js/providers/gemini.js";
import { groq } from "../js/providers/groq.js";
import { anthropic } from "../js/providers/anthropic.js";
import { openai } from "../js/providers/openai.js";
import { openrouter as openrouterProvider, classify as openrouter } from "../js/providers/openrouter.js";
import { friendlyMessage } from "../js/providers/errors.js";
import { send } from "../js/providers/sse.js";

const PROVIDERS = [gemini, groq, openrouterProvider, anthropic, openai];
const by = (id) => PROVIDERS.find((p) => p.id === id);
const REAL = globalThis.fetch;
// answer(url, init) stands in for the network. Returns what run threw (or null) and the addresses asked for.
async function against(answer, run) {
  const asked = [];
  globalThis.fetch = async (url, init) => {
    asked.push(String(url));
    if (asked.length > 20) throw new DOMException("asked without end", "AbortError");
    return answer(String(url), init);
  };
  try { await run(); return { err: null, asked }; } catch (err) { return { err, asked }; } finally { globalThis.fetch = REAL; }
}
const refusal = (status, message, more = {}) => new Response(JSON.stringify({ error: { code: status, message, ...more } }), { status });
const ask = (id, key = "k") => by(id).explain({ system: "", user: "x", key, onText() {} });

test("openrouter: a 429 on the request and on the key lookup asks for the key report once", async () => {
  const { err, asked } = await against(() => refusal(429, "Rate limit exceeded"), () => ask("openrouter"));
  assert.equal(err.kind, "rate");
  assert.equal(asked.length, 2, "the request, then one lookup");
});

test("openrouter: Test key and the list of usable models stop at a 429 from the key lookup", async () => {
  for (const run of [() => by("openrouter").testKey("k"), () => by("openrouter").usableModels("k")]) {
    const { err, asked } = await against(() => refusal(429, "Rate limit exceeded"), run);
    assert.equal(err.kind, "rate");
    assert.equal(asked.length, 1);
  }
});

test("openrouter: the key report still tells a used-up day from a busy minute", async () => {
  const report = (remaining) => (url) => (url.endsWith("/key")
    ? new Response(JSON.stringify({ data: { free_model_daily_requests: { remaining, limit: 50 } } }))
    : refusal(429, "Rate limit exceeded"));
  assert.equal((await against(report(0), () => ask("openrouter"))).err.kind, "cap");
  assert.equal((await against(report(9), () => ask("openrouter"))).err.kind, "rate");
});

test("openrouter: a 403 for a spent key or budget is about credit, any other 403 is not", async () => {
  const kind = async (error) => (await openrouter(403, error, null, "k")).kind;
  assert.equal(await kind({ message: "Key limit exceeded (total limit). Manage it using https://openrouter.ai/settings/keys" }), "credit");
  for (const limit_source of ["openrouter_key_limit", "openrouter_workspace_budget", "openrouter_guardrail_budget"]) {
    assert.equal(await kind({ message: "Forbidden", metadata: { limit_source } }), "credit", limit_source);
  }
  assert.equal(await kind({ message: "payment required by provider" }), "access");
  assert.equal(await kind({ message: "Blocked by a guardrail", metadata: { limit_source: "something_else" } }), "access");
  assert.equal(await kind({ message: "flagged by moderation" }), "blocked");
});

// A masked key ("AIza…x9Qz"), one copied with a zero-width space, and one with a line break inside.
const UNSENDABLE = ["secretAbC\u2026x9Qz", "secretAbC\u200bdef", "secretAbC\ndef"];
test("a key with a character that cannot be sent is a key problem with every provider, and is not shown", async () => {
  // The real fetch refuses such a header before anything is sent; the address answers nothing in any case.
  const answer = (url, init) => REAL("http://127.0.0.1:1/", init);
  for (const provider of PROVIDERS) {
    for (const key of UNSENDABLE) {
      const runs = { explain: () => ask(provider.id, key), testKey: () => provider.testKey(key) };
      if (provider.usableModels) runs.usableModels = () => provider.usableModels(key);
      for (const [name, run] of Object.entries(runs)) {
        const { err } = await against(answer, run);
        assert.equal(err?.kind, "key", `${provider.id} ${name} ${JSON.stringify(key)}`);
        assert.ok(!/secret|AbC|def|x9Qz/.test(err.detail + friendlyMessage(err, provider.name)), err.detail);
      }
    }
  }
});

test("send: half a character left by a cut is replaced, as providers refuse it; everything else is untouched", async () => {
  let sent = "";
  const post = async (text) => {
    await against((url, init) => { sent = init.body; return new Response("{}"); }, () => send("https://x.test", { body: { text } }));
    return sent;
  };
  const x = "\u{1d465}"; // a maths italic x: two halves in a JavaScript string
  assert.equal(JSON.parse(await post("a" + x.slice(1) + " b " + x[0])).text, "a\ufffd b \ufffd");
  for (const text of [x + " = 1", "typed \\ud835 and \\\\ud835", 'quote " \\', "plain"]) {
    assert.equal(await post(text), JSON.stringify({ text }));
  }
});

test("Groq's models say how long their replies may be, which decides how many flashcards are asked for", () => {
  assert.deepEqual(groq.models.map((m) => m.output), [900, 900, 700]);
  assert.ok(groq.deepModels.every((m) => m.output >= 1500));
});
