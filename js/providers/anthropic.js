// Anthropic Claude (paid; your own account), called straight from the browser.
// Uses plain fetch because this app has no build step and no dependencies.
//   endpoint  POST https://api.anthropic.com/v1/messages  (anthropic-version 2023-06-01)
//   browser   needs the header anthropic-dangerous-direct-browser-access: true
//   stream    events: content_block_delta with delta.type "text_delta";
//             message_delta carries stop_reason; "error" events carry { error: { type, message } }
//   thinking  always on for these models; depth is set with output_config.effort
//   refusals  arrive as stop_reason "refusal". For Opus and Sonnet the request
//             opts into Anthropic's server-side fallback, which re-runs a
//             declined request on another Claude model inside the same call.
import { ProviderError } from "./errors.js";
import { readStream, StreamUnreadable, send, errorBody } from "./sse.js";

const URL = "https://api.anthropic.com/v1/messages";
const MAX_TOKENS = 16000; // includes thinking
const CONTEXT_CHARS = 80000;
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

const MODELS = [
  { id: "opus", model: "claude-opus-5-5", effort: "low", fallbacks: true, label: "Claude Opus 5.5" },
  { id: "sonnet", model: "claude-sonnet-5-5", effort: "low", fallbacks: true, label: "Claude Sonnet 5.5 · cheaper" },
  { id: "haiku", model: "claude-haiku-5-5", effort: "low", fallbacks: false, label: "Claude Haiku 5.5 · fastest, cheapest" },
];
const DEEP = { model: "claude-opus-5-5", effort: "high", fallbacks: true };

function classify(status, error) {
  const type = error?.type || "";
  const message = error?.message || "";
  const detail = `${status} ${type}: ${message || "no message"}`;
  if (status === 401 || type === "authentication_error" || type === "permission_error") return new ProviderError("key", detail);
  if (status === 402 || type === "billing_error" || /credit balance/i.test(message)) return new ProviderError("credit", detail);
  if (status === 429 || type === "rate_limit_error") return new ProviderError("rate", detail);
  if (status === 404 || type === "not_found_error") return new ProviderError("model", detail);
  if (status === 413 || type === "request_too_large") return new ProviderError("toolarge", detail);
  if (status >= 500 || type === "overloaded_error" || type === "api_error") return new ProviderError("busy", detail);
  return new ProviderError("unknown", detail);
}

async function explain({ system, user, image, key, signal, deep = false, variant, onText }) {
  const choice = deep ? DEEP : (MODELS.find((m) => m.id === variant) || MODELS[0]);
  const content = [];
  if (image) content.push({ type: "image", source: { type: "base64", media_type: image.mime, data: image.base64 } });
  content.push({ type: "text", text: user });
  const body = {
    model: choice.model,
    max_tokens: MAX_TOKENS,
    output_config: { effort: choice.effort },
    messages: [{ role: "user", content }],
  };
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
  const info = { model: choice.model, thinking: `effort ${choice.effort}`, streamed: true, thinkingRetry: false, fallbackReason: "" };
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
      if (event.type === "message_start" && event.message?.model) info.model = event.message.model;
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
    state.stop = message.stop_reason || "none";
    text = (message.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    if (text) onText?.(text);
  }

  if (state.stop === "refusal") throw new ProviderError("blocked", "stop_reason refusal");
  if (!text.trim()) throw new ProviderError("empty", `stop_reason ${state.stop}`);
  return { text: text.trim(), ...info };
}

export const anthropic = {
  id: "anthropic",
  name: "Anthropic Claude",
  free: false,
  needsKey: true,
  keyUrl: "https://platform.claude.com/settings/keys",
  keyHelp: "Paid: your Anthropic account needs credit.",
  models: MODELS.map(({ id, label }) => ({ id, label, image: true, contextChars: CONTEXT_CHARS })),
  deepLabel: DEEP.model,
  explain,
  async testKey(key, signal) {
    await explain({ system: "", user: "Reply with the single word OK.", key, signal });
  },
};
