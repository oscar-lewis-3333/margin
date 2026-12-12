// OpenRouter (free and paid models), called straight from the browser.
// Checked against OpenRouter's documentation on 2026-12-12:
//   endpoint  POST https://openrouter.ai/api/v1/chat/completions (chat completions format)
//   free      model ids ending ":free", or the router "openrouter/free" which
//             picks a free model able to handle the request (pictures included)
//   limits    free models: 20 requests a minute; 50 a day, or 1,000 a day once
//             the account has ever bought 10 credits
//   key check GET https://openrouter.ai/api/v1/key (also reports the day's free use)
// Free model ids change often; "openrouter/free" is the default because it does not.
import { ProviderError } from "./errors.js";
import { chatExplain, detailOf } from "./chat.js";
import { send, errorBody } from "./sse.js";

const URL = "https://openrouter.ai/api/v1/chat/completions";
const KEY_URL = "https://openrouter.ai/api/v1/key";
const CONTEXT_CHARS = 80000;

const MODELS = [
  { id: "free", model: "openrouter/free", label: "A free model, chosen by OpenRouter" },
  { id: "gemma", model: "google/gemma-4-31b-it:free", label: "Gemma 4 31B (free)" },
  { id: "nemotron", model: "nvidia/nemotron-3.5-super-vl:free", label: "Nemotron 3.5 Super VL (free)" },
  { id: "gpt-mini", model: "~openai/gpt-mini-latest", label: "OpenAI GPT mini, latest (paid)" },
  { id: "sonnet", model: "~anthropic/claude-sonnet-latest", label: "Claude Sonnet, latest (paid)" },
];
const DEEP = { model: "nvidia/nemotron-3.5-super-vl:free" };
// Keep any reasoning text out of the reply; low effort for speed, high for "Think harder".
const reasoning = (effort) => ({ reasoning: { effort, exclude: true } });

const headersFor = (key) => ({ Authorization: `Bearer ${key}`, "X-Title": "Margin" });

async function classify(status, error, res, key, signal) {
  const detail = detailOf(status, error);
  const message = error?.message || "";
  if (status === 401) return new ProviderError("key", detail);
  if (status === 402) return new ProviderError("credit", detail);
  if (status === 403) return new ProviderError("blocked", detail);
  if (status === 404 && /no endpoints|data policy|privacy/i.test(message)) return new ProviderError("privacy", detail);
  if (status === 404) return new ProviderError("model", detail);
  if (status === 413) return new ProviderError("toolarge", detail);
  if (status === 429) {
    // The key report says whether the day's free requests are gone.
    try {
      const report = await send(KEY_URL, { method: "GET", headers: headersFor(key), signal });
      const left = (await report.json())?.data?.free_model_daily_requests?.remaining;
      if (report.ok && left === 0) return new ProviderError("cap", detail + " (free requests left today: 0)");
    } catch { /* fall through to the per-minute message */ }
    return new ProviderError(/per day|daily/i.test(message) ? "cap" : "rate", detail);
  }
  if (status === 408 || status >= 500) return new ProviderError("busy", detail);
  return new ProviderError("unknown", detail);
}

async function explain({ system, user, image, key, signal, deep = false, variant, onText }) {
  const choice = deep ? DEEP : (MODELS.find((m) => m.id === variant) || MODELS[0]);
  const effort = deep ? "high" : "low";
  const result = await chatExplain({
    url: URL,
    headers: headersFor(key),
    body: { model: choice.model, ...reasoning(effort) },
    system, user, image, signal, onText,
    classify: (status, error, res) => classify(status, error, res, key, signal),
  });
  return { ...result, thinking: effort, thinkingRetry: false };
}

export const openrouter = {
  id: "openrouter",
  name: "OpenRouter",
  free: true,
  needsKey: true,
  keyUrl: "https://openrouter.ai/keys",
  keyHelp: "Free models allow about 50 explanations a day (1,000 once you have ever bought $10 of credit). Free models may keep or learn from what you send.",
  models: MODELS.map(({ id, label }) => ({ id, label, image: true, contextChars: CONTEXT_CHARS })),
  deepLabel: DEEP.model,
  explain,
  // OpenRouter has an address for exactly this, and it does not use up a free request.
  async testKey(key, signal) {
    const res = await send(KEY_URL, { method: "GET", headers: headersFor(key), signal });
    if (!res.ok) throw await classify(res.status, (await errorBody(res)).error || {}, res, key, signal);
  },
};
