import "./setup.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { ProviderError, scrub, friendlyMessage, suggestsSwitch } from "../js/providers/errors.js";
import { classify as anthropic } from "../js/providers/anthropic.js";
import { classify as gemini } from "../js/providers/gemini.js";
import { classify as groq } from "../js/providers/groq.js";
import { classify as openai } from "../js/providers/openai.js";
import { classify as openrouter } from "../js/providers/openrouter.js";

const kind = (e) => e.kind;

test("scrub removes links, addresses, masked keys and identifiers", () => {
  assert.equal(scrub("see https://example.com/x?y=1 now"), "see [link removed] now");
  assert.equal(scrub("mail me@site.org"), "mail [address removed]");
  assert.equal(scrub("key sk-ab****cd bad"), "key [removed] bad");
  assert.match(scrub("request req_abc123def456 failed"), /\[id removed\]/);
  assert.match(scrub("AIzaSyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q"), /\[id removed\]/);
  assert.equal(scrub(null), "");
  assert.equal(scrub("plain words only"), "plain words only");
});

test("ProviderError carries a scrubbed detail", () => {
  const e = new ProviderError("key", "bad key at https://x.test/k");
  assert.equal(e.kind, "key");
  assert.equal(e.detail, "bad key at [link removed]");
});

test("suggestsSwitch is true only for the kinds where another provider helps", () => {
  for (const k of ["rate", "cap", "credit", "access", "busy", "model", "toolarge", "privacy"]) assert.ok(suggestsSwitch(new ProviderError(k)), k);
  for (const k of ["key", "network", "blocked", "empty", "unknown"]) assert.ok(!suggestsSwitch(new ProviderError(k)), k);
  assert.ok(!suggestsSwitch(new Error("x")));
});

test("friendlyMessage gives a sentence for every kind and for a plain Error", () => {
  const kinds = ["key", "rate", "cap", "credit", "access", "busy", "model", "toolarge", "privacy", "network", "blocked", "empty", "unknown"];
  for (const k of kinds) {
    const m = friendlyMessage(new ProviderError(k), "Prov");
    assert.ok(m.length > 20 && /[.]$/.test(m), k);
    assert.ok(!/https?:|[{}]/.test(m), k);
  }
  assert.match(friendlyMessage(new Error("boom"), "Prov"), /Something went wrong/);
});

test("anthropic classify", () => {
  assert.equal(kind(anthropic(401, {})), "key");
  assert.equal(kind(anthropic(400, { message: "Your credit balance is too low" })), "credit");
  assert.equal(kind(anthropic(403, {})), "access");
  assert.equal(kind(anthropic(429, { type: "rate_limit_error" })), "rate");
  assert.equal(kind(anthropic(404, {})), "model");
  assert.equal(kind(anthropic(413, {})), "toolarge");
  assert.equal(kind(anthropic(400, { message: "prompt is too long: 215000 tokens > 200000 maximum" })), "toolarge");
  assert.equal(kind(anthropic(529, { type: "overloaded_error" })), "busy");
  assert.equal(kind(anthropic(500, {})), "busy");
  assert.equal(kind(anthropic(400, { message: "something else" })), "unknown");
  // an error event inside a stream arrives with a made-up status but a real type
  assert.equal(kind(anthropic(500, { type: "rate_limit_error" })), "rate");
});

test("gemini classify", () => {
  assert.equal(kind(gemini(400, { details: [{ reason: "API_KEY_INVALID" }] })), "key");
  assert.equal(kind(gemini(401, {})), "key");
  assert.equal(kind(gemini(400, { message: "Your API key was reported as leaked" })), "key");
  assert.equal(kind(gemini(403, {})), "access");
  assert.equal(kind(gemini(400, { message: "User location is not supported for the API use." })), "access");
  assert.equal(kind(gemini(429, { message: "quota per minute" })), "rate");
  assert.equal(kind(gemini(429, { message: "Quota exceeded for metric ... PerDay" })), "cap");
  assert.equal(kind(gemini(429, { details: [{ quotaId: "GenerateRequestsPerDayPerProject" }] })), "cap");
  assert.equal(kind(gemini(404, {})), "model");
  assert.equal(kind(gemini(503, {})), "busy");
});

test("groq classify", () => {
  assert.equal(kind(groq(401, {})), "key");
  assert.equal(kind(groq(403, {})), "access");
  assert.equal(kind(groq(413, {})), "toolarge");
  // a request bigger than the whole per-minute limit can never succeed
  assert.equal(kind(groq(429, { message: "Rate limit reached. Limit 8000, Used 0, Requested 9500." })), "toolarge");
  assert.equal(kind(groq(429, { message: "Limit 8000, Used 6500, Requested 3200" })), "rate");
  assert.equal(kind(groq(429, { message: "Rate limit reached for model (TPD)" })), "cap");
  assert.equal(kind(groq(429, { message: "slow down" }, { headers: new Headers({ "retry-after": "3600" }) })), "cap");
  assert.equal(kind(groq(429, { message: "slow down" }, { headers: new Headers({ "retry-after": "20" }) })), "rate");
  assert.equal(kind(groq(400, { message: "The model `x` has been decommissioned" })), "model");
  assert.equal(kind(groq(500, {})), "busy");
});

test("openai classify", () => {
  assert.equal(kind(openai(401, {})), "key");
  assert.equal(kind(openai(429, { code: "insufficient_quota" })), "credit");
  assert.equal(kind(openai(429, { code: "rate_limit_exceeded" })), "rate");
  assert.equal(kind(openai(403, {})), "access");
  assert.equal(kind(openai(404, {})), "model");
  assert.equal(kind(openai(400, { code: "model_not_found" })), "model");
  assert.equal(kind(openai(400, { code: "context_length_exceeded" })), "toolarge");
  assert.equal(kind(openai(502, {})), "busy");
});

test("openrouter classify", async () => {
  const c = (status, error) => openrouter(status, error, null, "k", undefined);
  assert.equal(kind(await c(401, {})), "key");
  assert.equal(kind(await c(402, {})), "credit");
  assert.equal(kind(await c(403, { message: "flagged by moderation" })), "blocked");
  assert.equal(kind(await c(403, { message: "forbidden" })), "access");
  assert.equal(kind(await c(404, { message: "No endpoints found matching your data policy" })), "privacy");
  assert.equal(kind(await c(404, { message: "no such model" })), "model");
  assert.equal(kind(await c(413, {})), "toolarge");
  assert.equal(kind(await c(408, {})), "busy");
  assert.equal(kind(await c(502, {})), "busy");
});

// Not a failure of the run: known problems (BUG_FIXES.MD) written as tests, so fixing one turns it green.
test("openrouter: a 5xx whose text mentions a budget is not a credit problem (bug 53, fixed)", async () => {
  const e = await openrouter(502, { message: "Provider returned error: reasoning budget exceeded" }, null, "k");
  assert.equal(e.kind, "busy");
});

test("openrouter: a 400 about credit or a key limit is still a credit problem (bug 53)", async () => {
  assert.equal((await openrouter(400, { message: "Insufficient credits. Add more using https://openrouter.ai/credits" }, null, "k")).kind, "credit");
  assert.equal((await openrouter(402, {}, null, "k")).kind, "credit");
  assert.equal((await openrouter(403, { message: "payment required by provider" }, null, "k")).kind, "access");
});
