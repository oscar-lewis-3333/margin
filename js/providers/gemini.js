// Google Gemini, called straight from the browser, with streamed replies.
// Checked against Google's documentation on 2026-12-12:
//   endpoint  POST /v1beta/models/{model}:streamGenerateContent?alt=sse
//   chunks    "data: {json}" events; text in candidates[0].content.parts[].text
//   errors    { error: { code, status, message, details[].reason } }
// The API answers browser (CORS) requests and accepts the key in a header.
import { ProviderError } from "./errors.js";

// Fast: Google's "fastest" free model; MINIMAL is the lowest thinking it allows.
// Deep: the strongest model on the free tier, with thinking on.
const MODELS = {
  fast: { id: "gemini-3.5-flash-lite", thinkingLevel: "MINIMAL" },
  deep: { id: "gemini-4-hydrogen", thinkingLevel: "HIGH" },
};
const BASE = "https://generativelanguage.googleapis.com/v1beta/models/";

async function post(model, body, key, signal) {
  try {
    return await fetch(`${BASE}${model}:streamGenerateContent?alt=sse`, {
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

// onText(delta) is called as each piece of the reply arrives.
// Returns { text, model } when the reply is complete.
async function explain({ system, user, key, signal, deep = false, onText }) {
  const { id: model, thinkingLevel } = deep ? MODELS.deep : MODELS.fast;
  const body = {
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: { thinkingConfig: { thinkingLevel } },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  let res = await post(model, body, key, signal);
  if (!res.ok) {
    let error = await readError(res);
    // If Google ever refuses the thinking setting, ask again without it
    // rather than failing: the model's own default still gives an answer.
    if (res.status === 400 && /thinking/i.test(error?.message || "")) {
      delete body.generationConfig;
      res = await post(model, body, key, signal);
      if (!res.ok) error = await readError(res);
    }
    if (!res.ok) throw classify(res.status, error);
  }

  let text = "";
  let finishReason = "none";
  try {
    for await (const chunk of sseEvents(res.body)) {
      if (chunk.error) throw classify(chunk.error.code || 500, chunk.error);
      if (chunk.promptFeedback?.blockReason) {
        throw new ProviderError("blocked", `blockReason ${chunk.promptFeedback.blockReason}`);
      }
      const candidate = chunk.candidates?.[0];
      if (candidate?.finishReason) finishReason = candidate.finishReason;
      const delta = (candidate?.content?.parts || [])
        .filter((p) => typeof p.text === "string" && !p.thought)
        .map((p) => p.text)
        .join("");
      if (delta) {
        text += delta;
        onText?.(delta);
      }
    }
  } catch (err) {
    if (err?.name === "AbortError" || err instanceof ProviderError) throw err;
    throw new ProviderError("network", "connection lost while reading the reply: " + (err?.message || err));
  }

  if (!text.trim()) {
    const blocked = ["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"].includes(finishReason);
    throw new ProviderError(blocked ? "blocked" : "empty", `finishReason ${finishReason}`);
  }
  return { text: text.trim(), model };
}

// Reads a "text/event-stream" body and yields each event's JSON.
async function* sseEvents(stream) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const parse = (block) => {
    const data = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
    if (!data || data === "[DONE]") return null;
    try { return JSON.parse(data); } catch { return null; }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let cut;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const event = parse(buffer.slice(0, cut));
      buffer = buffer.slice(cut + 2);
      if (event) yield event;
    }
  }
  const last = parse(buffer);
  if (last) yield last;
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
  explain,
  // A real (tiny) request, because Google's key-listing check does not prove
  // that the key can actually get answers.
  async testKey(key, signal) {
    await explain({ system: "", user: "Reply with the single word OK.", key, signal });
  },
};
