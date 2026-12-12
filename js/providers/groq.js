// Groq (free tier), called straight from the browser.
// Checked against Groq's documentation on 2026-12-12:
//   endpoint  POST https://api.groq.com/openai/v1/chat/completions (chat completions format)
//   free plan about 30 requests a minute, 1,000 a day and 8,000 tokens a minute per model
//   pictures  only qwen/qwen3.8-27b (preview) reads them; one picture counts as 2,048 tokens
// The 8,000-tokens-a-minute limit is why much less earlier text is sent here.
import { ProviderError } from "./errors.js";
import { chatExplain, detailOf } from "./chat.js";

const URL = "https://api.groq.com/openai/v1/chat/completions";
const OUTPUT_TOKENS = 2500;

const MODELS = [
  { id: "oss20", model: "openai/gpt-oss-20b", label: "GPT-OSS 20B · fastest (text only)", image: false, contextChars: 12000, settings: { reasoning_effort: "low", include_reasoning: false } },
  { id: "oss120", model: "openai/gpt-oss-120b", label: "GPT-OSS 120B · stronger (text only)", image: false, contextChars: 12000, settings: { reasoning_effort: "low", include_reasoning: false } },
  { id: "qwen", model: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B · reads pictures (preview)", image: true, contextChars: 6000, settings: { reasoning_format: "hidden" } },
];
const DEEP = { model: "openai/gpt-oss-120b", settings: { reasoning_effort: "high", include_reasoning: false } };

function classify(status, error, res) {
  const detail = detailOf(status, error);
  const message = error?.message || "";
  if (status === 401 || status === 403) return new ProviderError("key", detail);
  if (status === 429) {
    // A per-day limit is named in the message, or shows as a long wait.
    const wait = Number(res?.headers?.get?.("retry-after")) || 0;
    const daily = /per day|\(RPD\)|\(TPD\)|daily/i.test(message) || wait > 600;
    return new ProviderError(daily ? "cap" : "rate", detail);
  }
  if (status === 413 || /too large|reduce your message/i.test(message)) return new ProviderError("toolarge", detail);
  if (status === 404 || /decommissioned|does not exist|not supported/i.test(message)) return new ProviderError("model", detail);
  if (status >= 500 || status === 498) return new ProviderError("busy", detail);
  return new ProviderError("unknown", detail);
}

async function explain({ system, user, image, key, signal, deep = false, variant, onText }) {
  const choice = deep ? DEEP : (MODELS.find((m) => m.id === variant) || MODELS[0]);
  const result = await chatExplain({
    url: URL,
    headers: { Authorization: `Bearer ${key}` },
    body: { model: choice.model, max_completion_tokens: OUTPUT_TOKENS, ...choice.settings },
    system, user, image: choice.image === false || deep ? null : image,
    signal, onText, classify,
  });
  return { ...result, thinking: choice.settings.reasoning_effort || "off", thinkingRetry: false };
}

export const groq = {
  id: "groq",
  name: "Groq",
  free: true,
  needsKey: true,
  keyUrl: "https://console.groq.com/keys",
  keyHelp: "Free plan with daily limits. Groq says it does not keep what you send, except briefly to investigate errors or abuse.",
  models: MODELS.map(({ id, label, image, contextChars }) => ({ id, label, image, contextChars })),
  deepLabel: DEEP.model,
  explain,
  async testKey(key, signal) {
    await explain({ system: "", user: "Reply with the single word OK.", key, signal });
  },
};
