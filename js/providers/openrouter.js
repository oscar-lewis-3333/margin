// OpenRouter: one key for many paid models, called straight from the browser.
// Checked against OpenRouter's documentation on 2026-12-13:
//   endpoint  POST https://openrouter.ai/api/v1/chat/completions (chat completions format)
//   sign-in   a browser sign-in (OAuth with PKCE) that needs no server: the
//             person approves on openrouter.ai and a key comes back to this page
//   key check GET https://openrouter.ai/api/v1/key (limits, and the day's free use)
//   free      models ending ":free" exist, limited to 50 requests a day (1,000
//             once the account has ever bought 10 credits). In the owner's
//             test (2026-12-13) they took 13-25 seconds or failed, so they are
//             offered but not the default.
//   caching   automatic for OpenAI models; reported as usage.prompt_tokens_details.cached_tokens
import { ProviderError } from "./errors.js";
import { chatExplain, detailOf } from "./chat.js";
import { send, errorBody } from "./sse.js";
import { APP_NAME } from "../name.js";

const URL = "https://openrouter.ai/api/v1/chat/completions";
const KEY_URL = "https://openrouter.ai/api/v1/key";
const AUTH_URL = "https://openrouter.ai/auth";
const EXCHANGE_URL = "https://openrouter.ai/api/v1/auth/keys";
// Image-inputs page, checked 2026-12-15: the number of pictures allowed varies
// by model and is not published as one figure, so few go in each request.
const READS = { pictures: 8, bytes: 17e6, chars: 80000 };
const CONTEXT_CHARS = 80000;

const MODELS = [
  { id: "gpt-mini", model: "~openai/gpt-mini-latest", label: "OpenAI GPT mini, latest", paid: true },
  { id: "sonnet", model: "~anthropic/claude-sonnet-latest", label: "Claude Sonnet, latest", paid: true },
  { id: "nemotron", model: "nvidia/nemotron-3.5-super-vl:free", label: "Nemotron 3.5 Super VL (free: slow, few requests a day)", paid: false },
  { id: "gemma", model: "google/gemma-4-31b-it:free", label: "Gemma 4 31B (free: slow, few requests a day)", paid: false },
  { id: "free", model: "openrouter/free", label: "Any free model OpenRouter picks (slow, few requests a day)", paid: false },
];
// "Think harder" (with high reasoning effort). Default first.
const DEEP_MODELS = [
  { id: "sonnet", model: "~anthropic/claude-sonnet-latest", label: "Claude Sonnet, latest, thinking hard" },
  { id: "gpt-mini", model: "~openai/gpt-mini-latest", label: "OpenAI GPT mini, latest, thinking hard · cheaper" },
];
const DEEP = DEEP_MODELS[0];
// Keep any reasoning text out of the reply; low effort for speed, high for "Think harder".
const reasoning = (effort) => ({ reasoning: { effort, exclude: true } });

const headersFor = (key) => ({ Authorization: `Bearer ${key}`, "X-Title": APP_NAME });

async function keyReport(key, signal) {
  const res = await send(KEY_URL, { method: "GET", headers: headersFor(key), signal });
  // kindOf, not classify: a 429 here must not look the key up again, without end.
  if (!res.ok) throw kindOf(res.status, (await errorBody(res)).error || {});
  return (await res.json().catch(() => ({})))?.data || {};
}
// Can this key pay for anything? Not if it is capped at nothing left, or the
// account has never bought credit.
const canPay = (report) => report.is_free_tier !== true && !(typeof report.limit === "number" && !(report.limit_remaining > 0));

export async function classify(status, error, res, key, signal) {
  if (status === 429) {
    // The key report says whether the day's free requests are gone.
    try {
      const left = (await keyReport(key, signal)).free_model_daily_requests?.remaining;
      if (left === 0) return new ProviderError("cap", detailOf(status, error) + " (free requests left today: 0)");
    } catch { /* fall through to the per-minute message */ }
  }
  return kindOf(status, error);
}
// A 403 for money, by its metadata.limit_source (errors page, checked 2026-12-27).
const SPENT = ["openrouter_key_limit", "openrouter_workspace_budget", "openrouter_guardrail_budget"];

// The kind of failure, from the refusal alone.
function kindOf(status, error) {
  const detail = detailOf(status, error);
  const message = error?.message || "";
  if (status === 401) return new ProviderError("key", detail);
  // Before the credit check: a daily-limit message can mention buying credits.
  if (status === 429) return new ProviderError(/per day|daily/i.test(message) ? "cap" : "rate", detail);
  // No credit, or a key whose own spending limit is used up. This is about
  // money, not about the text that was sent. The words are only trusted on a 400:
  // a 5xx or a 403 can mention a "budget" or "payment" for other reasons, so a
  // 403 needs the key limit's own words or its source.
  if (status === 402 || ((status === 400) && /key limit|credit|budget|spend|payment|\$\d/i.test(message))) return new ProviderError("credit", detail);
  if (status === 403 && (/\bkey limit exceeded/i.test(message) || SPENT.includes(error?.metadata?.limit_source))) return new ProviderError("credit", detail);
  if (status === 403) {
    const moderated = /moderat|flagged/i.test(message) || Array.isArray(error?.metadata?.reasons);
    return new ProviderError(moderated ? "blocked" : "access", detail);
  }
  if (status === 404 && /no endpoints|data policy|privacy/i.test(message)) return new ProviderError("privacy", detail);
  if (status === 404) return new ProviderError("model", detail);
  if (status === 413) return new ProviderError("toolarge", detail);
  if (status === 408 || status >= 500) return new ProviderError("busy", detail);
  return new ProviderError("unknown", detail);
}

async function explain({ system, user, turns, image, pageImage, images, key, signal, deep = false, variant, deepVariant, onText }) {
  const choice = deep ? (DEEP_MODELS.find((m) => m.id === deepVariant) || DEEP) : (MODELS.find((m) => m.id === variant) || MODELS[0]);
  const effort = deep ? "high" : "low";
  const result = await chatExplain({
    url: URL,
    headers: headersFor(key),
    body: { model: choice.model, ...reasoning(effort) },
    system, user, turns, image, pageImage, images, signal, onText,
    classify: (status, error, res) => classify(status, error, res, key, signal),
  });
  return { ...result, thinking: effort, thinkingRetry: false };
}

// ---- browser sign-in (OAuth with PKCE; no server and no secret involved) ----
const VERIFIER = "margin.openrouter.verifier";
const STATE = "margin.openrouter.state";
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = (n) => base64url(crypto.getRandomValues(new Uint8Array(n)));

const signIn = {
  label: "Sign in with OpenRouter",
  // OpenRouter sends people back only to https pages, or to localhost.
  available: () => !!crypto?.subtle && (location.protocol === "https:" || location.hostname === "localhost"),
  // Leaves this page for OpenRouter's approval page.
  async start() {
    const verifier = random(48);
    const state = random(16);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    sessionStorage.setItem(VERIFIER, verifier);
    sessionStorage.setItem(STATE, state);
    const go = new globalThis.URL(AUTH_URL);
    go.searchParams.set("callback_url", location.origin + location.pathname);
    go.searchParams.set("code_challenge", base64url(new Uint8Array(digest)));
    go.searchParams.set("code_challenge_method", "S256");
    go.searchParams.set("key_label", APP_NAME);
    go.searchParams.set("state", state);
    location.assign(go.href);
  },
  // Called when the page loads. If OpenRouter has just sent the person back,
  // swaps the one-time code for a key and returns it; otherwise returns null.
  async finish(params) {
    const code = params.get("code");
    const verifier = sessionStorage.getItem(VERIFIER);
    if (!code || !verifier) return null;
    const expected = sessionStorage.getItem(STATE);
    sessionStorage.removeItem(VERIFIER);
    sessionStorage.removeItem(STATE);
    // A state that comes back must match. OpenRouter is not documented to send
    // one back, so none is accepted: PKCE already ties the code to this
    // browser's verifier, so a code planted by someone else fails the exchange.
    const state = params.get("state");
    if (state !== null && state !== expected) throw new ProviderError("unknown", "sign-in reply did not match the request");
    const res = await send(EXCHANGE_URL, {
      headers: { "Content-Type": "application/json" },
      body: { code, code_verifier: verifier, code_challenge_method: "S256" },
    });
    if (!res.ok) throw new ProviderError("key", detailOf(res.status, (await errorBody(res)).error || {}));
    const key = (await res.json().catch(() => ({}))).key;
    if (!key) throw new ProviderError("unknown", "no key came back from the sign-in");
    return key;
  },
};

export const openrouter = {
  id: "openrouter",
  name: "OpenRouter",
  free: false,
  needsKey: true,
  manualByDefault: true,
  privacy: "OpenRouter passes what you send to the maker of the model you pick. Its free models may keep it or learn from it.",
  keyUrl: "https://openrouter.ai/keys",
  summary:
    "One key for many paid models from different companies; it needs credit on your OpenRouter account. " +
    "Its free models exist but are slow and limited to about 50 requests a day.",
  keyHelp: "Paid models need credit. Free models may keep or learn from what you send.",
  autoNote: "Off by default for OpenRouter, so that each highlight does not spend a request: its free models allow about 50 a day.",
  models: MODELS.map(({ id, label, paid }) => ({ id, label, paid, image: true, contextChars: CONTEXT_CHARS })),
  reads: READS,
  deepLabel: DEEP.model,
  deepModels: DEEP_MODELS.map(({ id, label, model, fallback }) => ({ id, label, model, fallback: !!fallback })),
  signIn,
  explain,
  // Which of the models this key can actually use: paid ones need credit.
  async usableModels(key, signal) {
    const pays = canPay(await keyReport(key, signal));
    return this.models.map((m) => ({ ...m, usable: !m.paid || pays, why: "needs credit on the OpenRouter account" }));
  },
  // OpenRouter has an address for exactly this, and it does not use up a request.
  async testKey(key, signal) {
    const report = await keyReport(key, signal);
    const free = report.free_model_daily_requests;
    return (canPay(report) ? "Paid models can be used." : "This key has no credit, so only the free models will work.") +
      (free && typeof free.remaining === "number" ? ` Free requests left today: ${free.remaining} of ${free.limit}.` : "");
  },
};
