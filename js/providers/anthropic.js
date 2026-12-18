// Anthropic Claude (paid; your own account), called straight from the browser.
// Uses plain fetch because this app has no build step and no dependencies.
//   endpoint  POST https://api.anthropic.com/v1/messages  (anthropic-version 2023-06-01)
//   browser   needs the header anthropic-dangerous-direct-browser-access: true
//   stream    events: content_block_delta with delta.type "text_delta";
//             message_delta carries stop_reason; "error" events carry { error: { type, message } }
//   thinking  always on for these models; depth is set with output_config.effort
//   caching   cache_control on the last unchanging block (and on the body for a chat); counts arrive in message_start usage
//   refusals  arrive as stop_reason "refusal" (text before it is kept as cut off). For Opus and Sonnet the request
//             opts into Anthropic's server-side fallback, which re-runs a
//             declined request on another Claude model inside the same call.
import { ProviderError } from "./errors.js";
import { readStream, StreamUnreadable, send, errorBody } from "./sse.js";

const URL = "https://api.anthropic.com/v1/messages";
const MAX_TOKENS = 16000; // includes thinking
// Vision page, checked 2026-12-15: 32 MB a request, and stricter picture sizes
// past 20 pictures, so never more than 20.
const READS = { pictures: 20, bytes: 24e6, chars: 120000 };
const CONTEXT_CHARS = 80000;
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

// Ordinary explanations use the fastest, cheapest model; "Think harder" uses Sonnet.
const MODELS = [
  { id: "haiku", model: "claude-haiku-5-5", effort: "low", fallbacks: false, label: "Claude Haiku 5.5 · fastest, cheapest" },
  { id: "sonnet", model: "claude-sonnet-5-5", effort: "low", fallbacks: true, label: "Claude Sonnet 5.5 · stronger" },
  { id: "opus", model: "claude-opus-5-5", effort: "low", fallbacks: true, label: "Claude Opus 5.5 · strongest, dearest" },
];
// "Think harder": a stronger model, or the same with more effort. Default first.
const DEEP_MODELS = [
  { id: "sonnet", model: "claude-sonnet-5-5", effort: "high", fallbacks: true, label: "Claude Sonnet 5.5, thinking hard" },
  { id: "opus", model: "claude-opus-5-5", effort: "high", fallbacks: true, label: "Claude Opus 5.5, thinking hard · strongest, dearest" },
];
const DEEP = DEEP_MODELS[0];
// Anthropic only caches a beginning of at least 512 tokens on these models.
const MIN_CACHE_CHARS = 2500;

export function classify(status, error) {
  const type = error?.type || "";
  const message = error?.message || "";
  const detail = `${status} ${type}: ${message || "no message"}`;
  if (status === 401 || type === "authentication_error") return new ProviderError("key", detail);
  if (status === 402 || type === "billing_error" || /credit balance/i.test(message)) return new ProviderError("credit", detail);
  if (status === 403 || type === "permission_error") return new ProviderError("access", detail);
  if (status === 429 || type === "rate_limit_error") return new ProviderError("rate", detail);
  if (status === 404 || type === "not_found_error") return new ProviderError("model", detail);
  if (status === 413 || type === "request_too_large") return new ProviderError("toolarge", detail);
  // More than the model can take in arrives as an ordinary 400 ("prompt is too long: 215000 tokens > 200000 maximum").
  if (status === 400 && /prompt is too long|too many tokens|exceeds? the (?:model's )?context/i.test(message)) return new ProviderError("toolarge", detail);
  if (status >= 500 || type === "overloaded_error" || type === "api_error") return new ProviderError("busy", detail);
  return new ProviderError("unknown", detail);
}

async function explain({ system, user, turns = [], parts, stable = 0, image, pageImage, images = [], key, signal, deep = false, variant, deepVariant, onText }) {
  const choice = deep ? (DEEP_MODELS.find((m) => m.id === deepVariant) || DEEP) : (MODELS.find((m) => m.id === variant) || MODELS[0]);
  // The unchanging part first: whole earlier pages, each its own block, with a
  // cache mark on the last one. A later highlight further down the document
  // begins with the same pages, so Anthropic reuses them at a tenth of the
  // price. What changes (the picture, the nearest text, the lines) comes after.
  const content = [];
  // A blank page is an empty part, and Anthropic refuses empty text blocks.
  const stablePages = stable > 0 && parts ? parts.slice(0, stable).filter((text) => text.trim()) : [];
  stablePages.forEach((text) => content.push({ type: "text", text }));
  if (stablePages.join("").length >= MIN_CACHE_CHARS) {
    content[content.length - 1].cache_control = { type: "ephemeral" };
  }
  for (const picture of [image, pageImage, ...images].filter(Boolean)) {
    content.push({ type: "image", source: { type: "base64", media_type: picture.mime, data: picture.base64 } });
  }
  content.push({ type: "text", text: stablePages.length ? parts.slice(stable).join("") : user });
  const body = {
    model: choice.model,
    max_tokens: MAX_TOKENS,
    output_config: { effort: choice.effort },
    messages: [{ role: "user", content }, ...turns.map(({ role, text }) => ({ role, content: text }))],
  };
  // A chat repeats everything before its newest question, so that is cached too
  // (this mark moves to the last block by itself).
  if (turns.length) body.cache_control = { type: "ephemeral" };
  if (system) body.system = system;
  const headers = {
    "Content-Type": "application/json",
    "x-api-key": key,
    "anthropic-version": "2023-06-01",
    "anthropic-dangerous-direct-browser-access": "true",
  };
  if (choice.fallbacks) {
    body.fallbacks = "default";
    headers["anthropic-beta"] = FALLBACK_BETA;
  }
  const info = { model: choice.model, thinking: `effort ${choice.effort}`, streamed: true, thinkingRetry: false, fallbackReason: "", cache: "" };
  const noteUsage = (usage) => {
    if (!usage || typeof usage.cache_read_input_tokens !== "number") return;
    const total = (usage.input_tokens || 0) + usage.cache_read_input_tokens + (usage.cache_creation_input_tokens || 0);
    info.cache =
      `${usage.cache_read_input_tokens.toLocaleString("en")} of ${total.toLocaleString("en")} input tokens reused from cache` +
      (usage.cache_creation_input_tokens ? `, ${usage.cache_creation_input_tokens.toLocaleString("en")} stored for next time` : "");
  };
  const state = { stop: "none" };

  const post = async (stream) => {
    const res = await send(URL, { headers, body: { ...body, stream }, signal });
    if (!res.ok) throw classify(res.status, (await errorBody(res)).error);
    return res;
  };

  let text;
  try {
    const res = await post(true);
    text = await readStream(res, (event) => {
      if (event.type === "error") throw classify(event.error?.type === "overloaded_error" ? 529 : 500, event.error);
      if (event.type === "message_start") {
        if (event.message?.model) info.model = event.message.model;
        noteUsage(event.message?.usage);
      }
      if (event.type === "message_delta" && event.delta?.stop_reason) state.stop = event.delta.stop_reason;
      if (event.type === "content_block_delta" && event.delta?.type === "text_delta") return event.delta.text || "";
      return "";
    }, onText);
  } catch (err) {
    if (!(err instanceof StreamUnreadable)) throw err;
    info.streamed = false;
    info.fallbackReason = err.message;
    const message = await (await post(false)).json().catch(() => ({}));
    if (message.model) info.model = message.model;
    noteUsage(message.usage);
    state.stop = message.stop_reason || "none";
    text = (message.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    if (text) onText?.(text);
  }

  if (state.stop === "refusal") {
    // Declined part-way: what had arrived is kept and shown as cut off, as for any failure mid-reply.
    const err = new ProviderError("blocked", "stop_reason refusal");
    if (text.trim()) err.partial = text;
    throw err;
  }
  if (!text.trim()) throw new ProviderError("empty", `stop_reason ${state.stop}`);
  // Anything else is a limit, a pause, or a stream that just stopped.
  return { text: text.trim(), ...info, cutOff: !["end_turn", "stop_sequence"].includes(state.stop) };
}

export const anthropic = {
  id: "anthropic",
  name: "Anthropic Claude",
  free: false,
  needsKey: true,
  keyUrl: "https://platform.claude.com/settings/keys",
  // Anthropic privacy center, "Is my data used for model training?" (updated
  // 2026-08-18) and "How long do you store my organization's data?" (2026-07-01).
  privacy: "Anthropic says it does not train its models on what is sent through its API unless you choose to share it, and deletes it within 30 days, though content flagged as breaking its usage policy may be kept for up to 2 years.",
  summary: "Your own Anthropic account. Reads pictures. The default is its fastest, cheapest model.",
  keyHelp: "Paid: your Anthropic account needs credit.",
  models: MODELS.map(({ id, label }) => ({ id, label, image: true, contextChars: CONTEXT_CHARS })),
  reads: READS,
  deepLabel: DEEP.model,
  deepModels: DEEP_MODELS.map(({ id, label, model, fallback }) => ({ id, label, model, fallback: !!fallback })),
  explain,
  async testKey(key, signal) {
    await explain({ system: "", user: "Reply with the single word OK.", key, signal });
  },
};
