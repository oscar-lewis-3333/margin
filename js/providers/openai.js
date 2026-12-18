// OpenAI (paid; your own account), called straight from the browser.
// Checked against OpenAI's documentation on 2026-12-12:
//   endpoint  POST https://api.openai.com/v1/chat/completions (still supported;
//             OpenAI recommends its newer Responses address for new projects)
//   models    gpt-6-luna (cheapest, fastest), gpt-6.1-terra, gpt-6.2-sol, gpt-6.3-astra (flagship)
//   settings  reasoning_effort; max_completion_tokens (includes reasoning); no temperature
//   no free tier: an account needs credit
//   caching   automatic; reported as usage.prompt_tokens_details.cached_tokens
import { ProviderError } from "./errors.js";
import { chatExplain, detailOf } from "./chat.js";

const URL = "https://api.openai.com/v1/chat/completions";
const OUTPUT_TOKENS = 16000; // room for reasoning as well as the answer
// Vision guide, checked 2026-12-15: 1,500 pictures and 512 MB a request. Far
// less is used, to keep the browser's memory and the cost of a request sensible.
const READS = { pictures: 40, bytes: 30e6, chars: 120000 };
const CONTEXT_CHARS = 80000;

const MODELS = [
  { id: "luna", model: "gpt-6-luna", effort: "low", label: "GPT-6 Luna · fastest, cheapest" },
  { id: "terra", model: "gpt-6.1-terra", effort: "low", label: "GPT-6.1 Terra" },
  { id: "sol", model: "gpt-6.2-sol", effort: "low", label: "GPT-6.2 Sol · stronger" },
];
// "Think harder": the strongest model with more effort. Default first.
const DEEP_MODELS = [
  { id: "sol-medium", model: "gpt-6.2-sol", effort: "medium", label: "GPT-6.2 Sol, thinking harder" },
  { id: "sol-high", model: "gpt-6.2-sol", effort: "high", label: "GPT-6.2 Sol, thinking hardest · slowest, dearest" },
];
const DEEP = DEEP_MODELS[0];

const NO_CREDIT = /credit_balance_exhausted|insufficient_quota|spend_limit_exceeded|usage_limit_exceeded|billing/;

export function classify(status, error) {
  const detail = detailOf(status, error);
  const code = `${error?.code || ""} ${error?.type || ""}`;
  if (status === 401) return new ProviderError("key", detail);
  if (NO_CREDIT.test(code)) return new ProviderError("credit", detail);
  if (status === 403) return new ProviderError("access", detail); // region, or a key without permission
  if (status === 429) return new ProviderError("rate", detail);
  if (status === 404 || /model_not_found/.test(code)) return new ProviderError("model", detail);
  if (status === 413 || /context_length/.test(code)) return new ProviderError("toolarge", detail);
  if (status >= 500) return new ProviderError("busy", detail);
  return new ProviderError("unknown", detail);
}

async function explain({ system, user, turns, image, pageImage, images, key, signal, deep = false, variant, deepVariant, onText }) {
  const choice = deep ? (DEEP_MODELS.find((m) => m.id === deepVariant) || DEEP) : (MODELS.find((m) => m.id === variant) || MODELS[0]);
  const result = await chatExplain({
    url: URL,
    headers: { Authorization: `Bearer ${key}` },
    // Caching is automatic at OpenAI for requests over about 1,024 tokens whose
    // beginning repeats; the request is ordered with the unchanging part first.
    body: { model: choice.model, reasoning_effort: choice.effort, max_completion_tokens: OUTPUT_TOKENS, stream_options: { include_usage: true } },
    system, user, turns, image, pageImage, images, systemRole: "developer", signal, onText, classify,
  });
  return { ...result, thinking: choice.effort, thinkingRetry: false };
}

export const openai = {
  id: "openai",
  name: "OpenAI",
  free: false,
  needsKey: true,
  keyUrl: "https://platform.openai.com/api-keys",
  privacy: "OpenAI says it does not train on what is sent this way unless you opt in, and keeps it for up to 30 days to check for abuse.",
  summary: "Your own OpenAI account. Reads pictures. The default is its fastest, cheapest model.",
  keyHelp: "Paid: your OpenAI account needs credit. OpenAI says it does not train on what is sent this way.",
  models: MODELS.map(({ id, label }) => ({ id, label, image: true, contextChars: CONTEXT_CHARS })),
  reads: READS,
  deepLabel: DEEP.model,
  deepModels: DEEP_MODELS.map(({ id, label, model, fallback }) => ({ id, label, model, fallback: !!fallback })),
  explain,
  async testKey(key, signal) {
    await explain({ system: "", user: "Reply with the single word OK.", key, signal });
  },
};
