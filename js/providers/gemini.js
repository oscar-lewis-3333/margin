// Google Gemini, called straight from the browser.
// Checked against Google's documentation on 2026-12-11:
//   endpoint  POST /v1beta/models/{model}:generateContent
//   reply     candidates[0].content.parts[].text
//   errors    { error: { code, status, message, details[].reason } }
// The API answers browser (CORS) requests and accepts the key in a header.
import { ProviderError } from "./errors.js";

const MODEL = "gemini-3.8-flash"; // free on Google's standard tier
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

async function call({ system, user, key, signal }) {
  const body = {
    contents: [{ role: "user", parts: [{ text: user }] }],
    // A short explanation does not need long reasoning; "LOW" keeps replies quick.
    generationConfig: { thinkingConfig: { thinkingLevel: "LOW" } },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ProviderError("network", String(err?.message || err));
  }

  let data = null;
  try { data = await res.json(); } catch { /* not JSON: handled below */ }

  if (!res.ok) throw classify(res.status, data?.error);

  if (data?.promptFeedback?.blockReason) {
    throw new ProviderError("blocked", `blockReason ${data.promptFeedback.blockReason}`);
  }
  const candidate = data?.candidates?.[0];
  const text = (candidate?.content?.parts || [])
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();
  if (!text) {
    const reason = candidate?.finishReason || "none";
    const blocked = ["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"].includes(reason);
    throw new ProviderError(blocked ? "blocked" : "empty", `finishReason ${reason}`);
  }
  return text;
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
  explain: call,
  // A real (tiny) request, because Google's key-listing check does not prove
  // that the key can actually get answers.
  async testKey(key, signal) {
    await call({ system: "", user: "Reply with the single word OK.", key, signal });
  },
};
