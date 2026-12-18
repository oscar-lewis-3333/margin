// Google Gemini (free tier), called straight from the browser.
// Checked against Google's documentation on 2026-12-12:
//   endpoint  POST /v1beta/models/{model}:streamGenerateContent?alt=sse
//   pieces    "data: {json}" events; text in candidates[0].content.parts[].text
//   errors    { error: { code, status, message, details[] } }
// The API answers browser (CORS) requests and accepts the key in a header.
import { ProviderError } from "./errors.js";
import { readStream, StreamUnreadable, send, errorBody } from "./sse.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
const BLOCKED = ["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"];
// Inline pictures (image-understanding page, checked 2026-12-15): the whole
// request stays under 20 MB. Kept well below that and the free tokens a minute.
const READS = { pictures: 40, bytes: 17e6, chars: 120000 };
const CONTEXT_CHARS = 80000; // about 20,000 tokens of earlier text

// Ordinary explanations. Chosen from the owner's real-key comparison
// (2026-12-12): each of these finished within about 6 seconds.
const MODELS = [
  { id: "lite-low", model: "gemini-3.5-flash-lite", thinkingLevel: "LOW" },
  { id: "lite-minimal", model: "gemini-3.5-flash-lite", thinkingLevel: "MINIMAL" },
  { id: "flash36-minimal", model: "gemini-3.6-flash", thinkingLevel: "MINIMAL" },
  { id: "flash36-low", model: "gemini-3.6-flash", thinkingLevel: "LOW" },
];
// "Think harder": the strongest free model. It took 8-125 seconds in the same
// comparison, so if it has not started after 30 seconds the app asks the
// fallback instead.
// fallback: may be switched to DEEP_FALLBACK when slow to start. Default first.
const DEEP_MODELS = [
  { id: "hydrogen", model: "gemini-4-hydrogen", thinkingLevel: "LOW", fallback: true, label: "gemini-4-hydrogen · strongest free (gemini-3.6-flash if slow to start)" },
  { id: "flash36", model: "gemini-3.6-flash", thinkingLevel: "LOW", label: "gemini-3.6-flash · quicker" },
];
const DEEP = DEEP_MODELS[0];
const DEEP_FALLBACK = { model: "gemini-3.6-flash", thinkingLevel: "LOW" };

export function classify(httpStatus, error) {
  const reasons = (error?.details || []).map((d) => d.reason).filter(Boolean);
  const detail = `${httpStatus} ${error?.status || ""}: ${error?.message || "no message"}`;
  const message = error?.message || "";
  // A wrong key, or one Google has blocked as leaked: a new key is the fix.
  if (reasons.includes("API_KEY_INVALID") || httpStatus === 401 || /leaked/i.test(message)) {
    return new ProviderError("key", detail);
  }
  // Any other 403 is the key being refused this use (restricted to other sites
  // or APIs, the API not switched on for its project), as is an unsupported region.
  if (httpStatus === 403 || /location is not supported/i.test(message)) {
    return new ProviderError("access", detail);
  }
  if (httpStatus === 429) {
    // Google names the limit that was hit inside the error; a per-day one will not clear in a minute.
    const daily = /per ?day|daily/i.test(JSON.stringify(error || {}));
    return new ProviderError(daily ? "cap" : "rate", detail);
  }
  if (httpStatus === 404) return new ProviderError("model", detail);
  if (httpStatus === 413) return new ProviderError("toolarge", detail);
  if (httpStatus >= 500) return new ProviderError("busy", detail);
  return new ProviderError("unknown", detail);
}

// Sends the request. If Google refuses the thinking setting, asks once more
// without it rather than failing: the model's own default still gives an answer.
async function post(address, body, key, signal, info) {
  const headers = { "Content-Type": "application/json", "x-goog-api-key": key };
  let res = await send(BASE + address, { headers, body, signal });
  if (res.ok) return res;
  let error = (await errorBody(res)).error;
  if (res.status === 400 && body.generationConfig && /thinking/i.test(error?.message || "")) {
    delete body.generationConfig;
    info.thinkingRetry = true;
    info.thinking = "model default (setting refused)";
    res = await send(BASE + address, { headers, body, signal });
    if (res.ok) return res;
    error = (await errorBody(res)).error;
  }
  throw classify(res.status, error);
}

// Text of one reply object (a whole reply, or one streamed piece of it).
function textOf(chunk, state) {
  if (chunk.error) throw classify(chunk.error.code || 500, chunk.error);
  if (chunk.promptFeedback?.blockReason) {
    throw new ProviderError("blocked", `blockReason ${chunk.promptFeedback.blockReason}`);
  }
  const candidate = chunk.candidates?.[0];
  if (candidate?.finishReason) state.finishReason = candidate.finishReason;
  return (candidate?.content?.parts || [])
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("");
}

async function explain({ system, user, turns = [], image, pageImage, images = [], key, signal, deep = false, variant, deepVariant, onText }) {
  const choice = deep === "fallback" ? DEEP_FALLBACK : deep ? (DEEP_MODELS.find((m) => m.id === deepVariant) || DEEP) : (MODELS.find((m) => m.id === variant) || MODELS[0]);
  const { model, thinkingLevel } = choice;
  const parts = [{ text: user }];
  for (const picture of [image, pageImage, ...images].filter(Boolean)) parts.push({ inlineData: { mimeType: picture.mime, data: picture.base64 } });
  const body = {
    contents: [
      { role: "user", parts },
      ...turns.map(({ role, text }) => ({ role: role === "assistant" ? "model" : "user", parts: [{ text }] })),
    ],
    generationConfig: { thinkingConfig: { thinkingLevel } },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const info = { model, thinking: thinkingLevel, streamed: true, thinkingRetry: false, fallbackReason: "" };
  const state = { finishReason: "none" };

  let text;
  try {
    const res = await post(`${model}:streamGenerateContent?alt=sse`, body, key, signal, info);
    text = await readStream(res, (chunk) => textOf(chunk, state), onText);
  } catch (err) {
    if (!(err instanceof StreamUnreadable)) throw err;
    info.streamed = false;
    info.fallbackReason = err.message;
    const res = await post(`${model}:generateContent`, body, key, signal, info);
    text = textOf(await res.json().catch(() => ({})), state);
    if (text) onText?.(text);
  }
  if (!text.trim()) {
    throw new ProviderError(BLOCKED.includes(state.finishReason) ? "blocked" : "empty", `finishReason ${state.finishReason}`);
  }
  // Only STOP is a finished reply: not a limit, a filter, or a stream that just stopped.
  return { text: text.trim(), ...info, cutOff: state.finishReason !== "STOP" };
}

export const gemini = {
  id: "gemini",
  name: "Google Gemini",
  free: true,
  needsKey: true,
  keyUrl: "https://aistudio.google.com/apikey",
  recommended: true,
  privacy: "On the free tier, Google uses what you send to improve its products. On its paid tier it says it does not.",
  summary: "Recommended. Free, and it reads pictures, so equations and Draw a box work best with Gemini.",
  keyHelp: "Free, no card needed. Google may use what you send on the free tier to improve its products.",
  models: MODELS.map((m) => ({
    id: m.id,
    label: `${m.model} · thinking ${m.thinkingLevel.toLowerCase()}`,
    image: true,
    contextChars: CONTEXT_CHARS,
  })),
  reads: READS,
  deepLabel: DEEP.model,
  deepModels: DEEP_MODELS.map(({ id, label, model, fallback }) => ({ id, label, model, fallback: !!fallback })),
  deepFallbackLabel: DEEP_FALLBACK.model,
  deepFallbackAfterMs: 30000,
  explain,
  // A real (tiny) request, because Google's key-listing check does not prove
  // that the key can actually get answers.
  async testKey(key, signal) {
    await explain({ system: "", user: "Reply with the single word OK.", key, signal });
  },
};
