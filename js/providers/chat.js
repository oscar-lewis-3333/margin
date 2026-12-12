// Shared code for providers that speak the "chat completions" format
// (Groq, OpenRouter, OpenAI): one request, streamed reply, non-streamed fallback.
import { ProviderError } from "./errors.js";
import { readStream, StreamUnreadable, send, errorBody } from "./sse.js";

// url: the chat completions address. headers: including the key.
// body: model and its settings (messages are added here).
// classify(status, errorObject, response) -> ProviderError.
// systemRole: "system", or "developer" where the provider prefers it.
// Returns { text, model, streamed, fallbackReason }.
export async function chatExplain({ url, headers, body, system, user, image, systemRole = "system", signal, onText, classify }) {
  const content = image
    ? [{ type: "text", text: user }, { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.base64}` } }]
    : user;
  const messages = [];
  if (system) messages.push({ role: systemRole, content: system });
  messages.push({ role: "user", content });
  const info = { model: body.model, streamed: true, fallbackReason: "" };
  const state = { finish: "none" };

  const post = async (stream) => {
    const res = await send(url, { headers: { "Content-Type": "application/json", ...headers }, body: { ...body, messages, stream }, signal });
    if (!res.ok) throw await classify(res.status, (await errorBody(res)).error || {}, res);
    return res;
  };
  const check = async (obj) => {
    // Some providers report a failure inside an otherwise successful reply.
    const error = obj.error || obj.choices?.[0]?.error;
    if (error) throw await classify(Number(error.code) || 500, error, null);
    if (obj.model) info.model = obj.model; // the model that actually answered
    const choice = obj.choices?.[0];
    if (choice?.finish_reason) state.finish = choice.finish_reason;
    return choice;
  };

  let text;
  try {
    const res = await post(true);
    // Errors inside the stream are thrown from the reader; classify may be async, so collect first.
    let failure = null;
    text = await readStream(res, (chunk) => {
      const error = chunk.error || chunk.choices?.[0]?.error;
      if (error) { failure = error; return ""; }
      if (chunk.model) info.model = chunk.model;
      const choice = chunk.choices?.[0];
      if (choice?.finish_reason) state.finish = choice.finish_reason;
      const delta = choice?.delta?.content;
      return typeof delta === "string" ? delta : "";
    }, onText);
    if (failure && !text) throw await classify(Number(failure.code) || 500, failure, null);
  } catch (err) {
    if (!(err instanceof StreamUnreadable)) throw err;
    info.streamed = false;
    info.fallbackReason = err.message;
    const res = await post(false);
    const choice = await check(await res.json().catch(() => ({})));
    const whole = choice?.message?.content;
    text = typeof whole === "string" ? whole : "";
    if (text) onText?.(text);
  }

  if (!text.trim()) {
    const kind = state.finish === "content_filter" ? "blocked" : "empty";
    throw new ProviderError(kind, `finish_reason ${state.finish}` + (state.finish === "length" ? " (the reply was cut off before any answer)" : ""));
  }
  return { text: text.trim(), ...info };
}

// "status type/code: message", for the Technical details line.
export const detailOf = (status, error) =>
  `${status} ${[error?.type, error?.code].filter(Boolean).join("/")}: ${error?.message || "no message"}`;
