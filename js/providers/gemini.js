// Google Gemini, called straight from the browser, with streamed replies.
// Checked against Google's documentation on 2026-12-12:
//   endpoint  POST /v1beta/models/{model}:streamGenerateContent?alt=sse
//   chunks    "data: {json}" events; text in candidates[0].content.parts[].text
//   errors    { error: { code, status, message, details[].reason } }
// The API answers browser (CORS) requests and accepts the key in a header.
import { ProviderError } from "./errors.js";
import { sseEvents } from "./sse.js";

// Fast: Google's "fastest" free model; MINIMAL is the lowest thinking it allows.
// Deep: the strongest model on the free tier, with thinking on.
const MODELS = {
  fast: { id: "gemini-3.5-flash-lite", thinkingLevel: "MINIMAL" },
  deep: { id: "gemini-4-hydrogen", thinkingLevel: "HIGH" },
};
// Alternatives to the fast model, chosen with the hidden ?try= switch so the
// owner can compare speed and quality on a real key. All are free-tier models
// and thinking levels listed in Google's docs (read 2026-12-12).
// gemini-3.8-flash and gemini-4-hydrogen do not offer MINIMAL; LOW is their floor.
export const VARIANTS = {
  "lite-minimal": MODELS.fast,
  "lite-low": { id: "gemini-3.5-flash-lite", thinkingLevel: "LOW" },
  "lite-medium": { id: "gemini-3.5-flash-lite", thinkingLevel: "MEDIUM" },
  "lite-high": { id: "gemini-3.5-flash-lite", thinkingLevel: "HIGH" },
  "flash36-minimal": { id: "gemini-3.6-flash", thinkingLevel: "MINIMAL" },
  "flash36-low": { id: "gemini-3.6-flash", thinkingLevel: "LOW" },
  "flash38-low": { id: "gemini-3.8-flash", thinkingLevel: "LOW" },
  "flash38-medium": { id: "gemini-3.8-flash", thinkingLevel: "MEDIUM" },
  "hydrogen-low": { id: "gemini-4-hydrogen", thinkingLevel: "LOW" },
};
const BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
const BLOCKED = ["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"];

async function post(address, body, key, signal) {
  try {
    return await fetch(BASE + address, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ProviderError("network", String(err?.message || err));
  }
}

// Sends the request. If Google refuses the thinking setting, asks once more
// without it rather than failing: the model's own default still gives an answer.
async function send(address, body, key, signal, info) {
  let res = await post(address, body, key, signal);
  if (res.ok) return res;
  let error = await readError(res);
  if (res.status === 400 && body.generationConfig && /thinking/i.test(error?.message || "")) {
    delete body.generationConfig;
    info.thinkingRetry = true;
    info.thinking = "model default (setting refused)";
    res = await post(address, body, key, signal);
    if (res.ok) return res;
    error = await readError(res);
  }
  throw classify(res.status, error);
}

// Text of one reply object (a whole reply, or one streamed piece of it).
function readChunk(chunk, state) {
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

// Marks "this browser could not read the stream": the caller then falls back.
class StreamUnreadable extends Error {}

async function viaStream(model, body, key, signal, info, state, onText) {
  const res = await send(`${model}:streamGenerateContent?alt=sse`, body, key, signal, info);
  if (!res.body || typeof res.body.getReader !== "function") {
    throw new StreamUnreadable("this browser gives no readable stream");
  }
  let text = "";
  let events = 0;
  try {
    for await (const chunk of sseEvents(res.body)) {
      events++;
      const delta = readChunk(chunk, state);
      if (delta) {
        text += delta;
        onText?.(delta);
      }
    }
  } catch (err) {
    if (err?.name === "AbortError" || err instanceof ProviderError) throw err;
    if (!text) throw new StreamUnreadable(String(err?.message || err));
    throw new ProviderError("network", "connection lost while reading the reply: " + (err?.message || err));
  }
  if (!events) throw new StreamUnreadable("the stream ended without any readable piece");
  return text;
}

async function viaPlain(model, body, key, signal, info, state) {
  const res = await send(`${model}:generateContent`, body, key, signal, info);
  let data;
  try { data = await res.json(); } catch (err) {
    throw new ProviderError("unknown", "reply was not readable: " + (err?.message || err));
  }
  return readChunk(data, state);
}

// onText(delta) is called as each piece of the reply arrives.
// image: optional { mime, base64 } picture of the lines.
// variant: optional key of VARIANTS, replacing the fast model (testing only).
// Returns { text, model, thinking, streamed, thinkingRetry, fallbackReason }.
async function explain({ system, user, image, key, signal, deep = false, variant, onText }) {
  const choice = deep ? MODELS.deep : (VARIANTS[variant] || MODELS.fast);
  const { id: model, thinkingLevel } = choice;
  const parts = [{ text: user }];
  if (image) parts.push({ inlineData: { mimeType: image.mime, data: image.base64 } });
  const body = {
    contents: [{ role: "user", parts }],
    generationConfig: { thinkingConfig: { thinkingLevel } },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const info = { model, thinking: thinkingLevel, streamed: true, thinkingRetry: false, fallbackReason: "" };
  const state = { finishReason: "none" };

  let text;
  try {
    text = await viaStream(model, body, key, signal, info, state, onText);
  } catch (err) {
    if (!(err instanceof StreamUnreadable)) throw err;
    // The stream could not be read here: ask again the ordinary way, so the
    // answer still appears (all at once instead of word by word).
    info.streamed = false;
    info.fallbackReason = err.message;
    text = await viaPlain(model, body, key, signal, info, state);
    if (text) onText?.(text);
  }

  if (!text.trim()) {
    const kind = BLOCKED.includes(state.finishReason) ? "blocked" : "empty";
    throw new ProviderError(kind, `finishReason ${state.finishReason}`);
  }
  return { text: text.trim(), ...info };
}

// Google sends refusals as plain JSON, even on the streaming address.
async function readError(res) {
  try {
    const raw = (await res.text()).replace(/^data:\s*/, "");
    const parsed = JSON.parse(raw);
    return (Array.isArray(parsed) ? parsed[0] : parsed)?.error || null;
  } catch {
    return null;
  }
}

function classify(httpStatus, error) {
  const reasons = (error?.details || []).map((d) => d.reason).filter(Boolean);
  const detail = `${httpStatus} ${error?.status || ""}: ${error?.message || "no message"}`;
  if (reasons.includes("API_KEY_INVALID") || httpStatus === 401 || httpStatus === 403) {
    return new ProviderError("key", detail);
  }
  if (httpStatus === 429) return new ProviderError("rate", detail);
  if (httpStatus === 404) return new ProviderError("model", detail);
  if (httpStatus >= 500) return new ProviderError("busy", detail);
  return new ProviderError("unknown", detail);
}

export const gemini = {
  id: "gemini",
  name: "Google Gemini",
  needsKey: true,
  // The model options offered in Settings > Testing, the default first.
  // id "" means the default.
  variants: Object.entries(VARIANTS).map(([id, v]) => ({
    id: v === MODELS.fast ? "" : id,
    label: `${v.id} · thinking ${v.thinkingLevel.toLowerCase()}` + (v === MODELS.fast ? " (current default)" : ""),
  })),
  explain,
  // A real (tiny) request, because Google's key-listing check does not prove
  // that the key can actually get answers.
  async testKey(key, signal) {
    await explain({ system: "", user: "Reply with the single word OK.", key, signal });
  },
};
