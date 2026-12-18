// Shared code for providers that speak the "chat completions" format
// (Groq, OpenRouter, OpenAI): one request, streamed reply, non-streamed fallback.
import { ProviderError } from "./errors.js";
import { readStream, StreamUnreadable, send, errorBody } from "./sse.js";

// url: the chat completions address. headers: including the key.
// body: model and its settings (messages are added here).
// classify(status, errorObject, response) -> ProviderError.
// systemRole: "system", or "developer" where the provider prefers it.
// Returns { text, model, streamed, fallbackReason }.
// An error inside a reply carries a number from some providers and a word from
// others (OpenAI's "rate_limit_exceeded"). classify wants a status, so a known
// word is turned into the status it stands for; an unknown one is a server fault.
export function statusOfCode(code) {
  if (Number(code) > 0) return Number(code);
  const word = String(code || "").toLowerCase();
  if (word.startsWith("rate_limit")) return 429;
  if (word === "insufficient_quota") return 402;
  if (word === "invalid_api_key") return 401;
  if (word === "model_not_found") return 404;
  if (word === "context_length_exceeded") return 413;
  return 500;
}

export async function chatExplain({ url, headers, body, system, user, turns = [], image, pageImage, images = [], systemRole = "system", signal, onText, classify }) {
  const pictures = [image, pageImage, ...images].filter(Boolean);
  const content = pictures.length
    ? [{ type: "text", text: user }, ...pictures.map((p) => ({ type: "image_url", image_url: { url: `data:${p.mime};base64,${p.base64}` } }))]
    : user;
  const messages = [];
  if (system) messages.push({ role: systemRole, content: system });
  messages.push({ role: "user", content });
  for (const { role, text } of turns) messages.push({ role, content: text });
  const info = { model: body.model, streamed: true, fallbackReason: "", cache: "" };
  // Providers report how much of the request they reused from an earlier one.
  const noteUsage = (usage) => {
    const reused = usage?.prompt_tokens_details?.cached_tokens;
    if (typeof reused === "number") info.cache = `${reused.toLocaleString("en")} of ${(usage.prompt_tokens || 0).toLocaleString("en")} input tokens reused from cache`;
  };
  const state = { finish: "none", done: false };

  const post = async (stream) => {
    const payload = { ...body, messages, stream };
    if (!stream) delete payload.stream_options;
    const res = await send(url, { headers: { "Content-Type": "application/json", ...headers }, body: payload, signal });
    if (!res.ok) throw await classify(res.status, (await errorBody(res)).error || {}, res);
    return res;
  };
  const check = async (obj) => {
    // Some providers report a failure inside an otherwise successful reply.
    const error = obj.error || obj.choices?.[0]?.error;
    if (error) throw await classify(statusOfCode(error.code), error, null);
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
      if (chunk.usage) noteUsage(chunk.usage);
      const choice = chunk.choices?.[0];
      if (choice?.finish_reason) state.finish = choice.finish_reason;
      const delta = choice?.delta?.content;
      return typeof delta === "string" ? delta : "";
    }, onText, () => { state.done = true; });
    if (failure) {
      const err = await classify(statusOfCode(failure.code), failure, null);
      if (text) err.partial = text; // shown marked as cut off, not as a whole answer
      throw err;
    }
  } catch (err) {
    if (!(err instanceof StreamUnreadable)) throw err;
    info.streamed = false;
    info.fallbackReason = err.message;
    const res = await post(false);
    const whole = await res.json().catch(() => ({}));
    noteUsage(whole.usage);
    const choice = await check(whole);
    const answer = choice?.message?.content;
    text = typeof answer === "string" ? answer : "";
    if (text) onText?.(text);
  }

  if (!text.trim()) {
    const kind = state.finish === "content_filter" ? "blocked" : "empty";
    throw new ProviderError(kind, `finish_reason ${state.finish}` + (state.finish === "length" ? " (the reply was cut off before any answer)" : ""));
  }
  // Cut short by a limit, a filter or an error, or the stream just stopped. A finish
  // reason not known here counts as finished, as models behind OpenRouter vary.
  const cutOff = ["length", "content_filter", "error"].includes(state.finish) || (info.streamed && state.finish === "none" && !state.done);
  return { text: text.trim(), ...info, cutOff };
}

// "status type/code: message", for the Technical details line.
export const detailOf = (status, error) =>
  `${status} ${[error?.type, error?.code].filter(Boolean).join("/")}: ${error?.message || "no message"}`;
