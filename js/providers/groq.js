// Groq (free tier), called straight from the browser.
// Checked against Groq's documentation on 2026-12-12:
//   endpoint  POST https://api.groq.com/openai/v1/chat/completions (chat completions format)
//   free plan about 30 requests a minute, 1,000 a day and 8,000 tokens a minute per model
//   caching   automatic on the gpt-oss models; nothing to switch on
//   pictures  only qwen/qwen3.8-27b (preview) reads them; one picture counts as 2,048 tokens
// The 8,000-tokens-a-minute limit is why much less earlier text is sent here.
import { ProviderError } from "./errors.js";
import { chatExplain, detailOf } from "./chat.js";

const URL = "https://api.groq.com/openai/v1/chat/completions";

// Sizes are set so that two ordinary requests, or one ordinary and one
// "Think harder", fit inside the free plan's 8,000 tokens a minute. Counting
// three characters to a token (formula-heavy text runs short): instruction
// about 900 tokens, earlier text 1,000, cited results up to 500, the lines
// 200, plus the room reserved for the answer.
const MODELS = [
  { id: "oss20", model: "openai/gpt-oss-20b", label: "GPT-OSS 20B · fastest (text only)", image: false, contextChars: 3000, output: 900, settings: { reasoning_effort: "low", include_reasoning: false } },
  { id: "oss120", model: "openai/gpt-oss-120b", label: "GPT-OSS 120B · stronger (text only)", image: false, contextChars: 3000, output: 900, settings: { reasoning_effort: "low", include_reasoning: false } },
  // A picture alone counts as 2,048 tokens here, so almost no earlier text fits.
  { id: "qwen", model: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B · reads pictures (preview; very little earlier text)", image: true, contextChars: 800, output: 700, settings: { reasoning_format: "hidden" } },
];
// "Think harder" (text only): more reasoning and room to answer. Default first.
const DEEP_MODELS = [
  { id: "oss120", model: "openai/gpt-oss-120b", label: "GPT-OSS 120B, thinking hard (text only)", output: 1800, settings: { reasoning_effort: "high", include_reasoning: false } },
  { id: "oss20", model: "openai/gpt-oss-20b", label: "GPT-OSS 20B, thinking hard · quicker (text only)", output: 1800, settings: { reasoning_effort: "high", include_reasoning: false } },
];
const DEEP = DEEP_MODELS[0];
// Vision page, checked 2026-12-15: 3 pictures a request, 2,048 tokens each, so
// only 2 fit in 8,000 tokens a minute beside the instruction and the answer.
const READS = { pictures: 2, bytes: 3.5e6, chars: 3000, textChars: 9000 };

export function classify(status, error, res) {
  const detail = detailOf(status, error);
  const message = error?.message || "";
  if (status === 401) return new ProviderError("key", detail);
  if (status === 403) return new ProviderError("access", detail);
  // "Limit 8000, Used 6500, Requested 3200": a request bigger than the whole
  // limit can never succeed, which is different from having to wait a minute.
  const limit = Number((message.match(/Limit (\d+)/i) || [])[1]);
  const asked = Number((message.match(/Requested (\d+)/i) || [])[1]);
  if (status === 413 || (limit && asked > limit) || /too large|reduce your message/i.test(message)) return new ProviderError("toolarge", detail);
  if (status === 429) {
    // A per-day limit is named in the message, or shows as a long wait.
    const wait = Number(res?.headers?.get?.("retry-after")) || 0;
    const daily = /per day|\(RPD\)|\(TPD\)|daily/i.test(message) || wait > 600;
    return new ProviderError(daily ? "cap" : "rate", detail);
  }
  if (status === 404 || /decommissioned|does not exist|not supported/i.test(message)) return new ProviderError("model", detail);
  if (status >= 500 || status === 498) return new ProviderError("busy", detail);
  return new ProviderError("unknown", detail);
}

async function explain({ system, user, turns, image, pageImage, images = [], key, signal, deep = false, variant, deepVariant, onText }) {
  const choice = deep ? (DEEP_MODELS.find((m) => m.id === deepVariant) || DEEP) : (MODELS.find((m) => m.id === variant) || MODELS[0]);
  const result = await chatExplain({
    url: URL,
    headers: { Authorization: `Bearer ${key}` },
    body: { model: choice.model, max_completion_tokens: choice.output, ...choice.settings },
    system, user, turns, image: choice.image === false || deep ? null : image,
    pageImage: choice.image === false || deep ? null : pageImage,
    images: choice.image === false || deep ? [] : images,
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
  privacy: "Groq says it does not keep what you send, apart from temporary logs used to investigate errors or abuse.",
  summary: "Fast, but text only: it cannot see equations or boxed regions as pictures, and its free plan leaves room for only the text nearest your highlight.",
  keyHelp: "Free plan with daily limits. Groq says it does not keep what you send, except briefly to investigate errors or abuse.",
  models: MODELS.map(({ id, label, image, contextChars, output }) => ({ id, label, image, contextChars, output })),
  reads: READS,
  deepImage: false,
  deepLabel: DEEP.model,
  deepModels: DEEP_MODELS.map(({ id, label, model, fallback, output }) => ({ id, label, model, fallback: !!fallback, output })),
  explain,
  async testKey(key, signal) {
    await explain({ system: "", user: "Reply with the single word OK.", key, signal });
  },
};
