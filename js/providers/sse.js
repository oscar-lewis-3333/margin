// Reading streamed replies ("text/event-stream"). Shared by every provider.
import { ProviderError } from "./errors.js";

// Yields each event's JSON. Comment lines (": keep-alive") and "[DONE]" are skipped.
// onDone(): "[DONE]" arrived.
export async function* sseEvents(stream, onDone) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const parse = (block) => {
    const data = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
    if (data === "[DONE]") { onDone?.(); return null; }
    if (!data) return null;
    try { return JSON.parse(data); } catch { return null; }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    // Over the whole buffer: a chunk can end between a \r and its \n.
    buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, "\n");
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

// Marks "this browser could not read the stream": the caller then asks again
// without streaming, so the answer still appears (all at once).
export class StreamUnreadable extends Error {}

// Reads a whole streamed reply. textOf(event) returns that event's new text
// ("" for none) and throws a ProviderError for an error event.
export async function readStream(res, textOf, onText, onDone) {
  if (!res.body || typeof res.body.getReader !== "function") {
    throw new StreamUnreadable("this browser gives no readable stream");
  }
  let text = "";
  let events = 0;
  try {
    for await (const event of sseEvents(res.body, onDone)) {
      events++;
      const delta = textOf(event);
      if (delta) {
        text += delta;
        onText?.(delta);
      }
    }
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    if (!(err instanceof ProviderError) && !text) throw new StreamUnreadable(String(err?.message || err));
    const failure = err instanceof ProviderError ? err : new ProviderError("network", "connection lost while reading the reply: " + (err?.message || err));
    // What had arrived is kept, so the app can show it marked as cut off.
    if (text) failure.partial = text;
    throw failure;
  }
  if (!events) throw new StreamUnreadable("the stream ended without any readable piece");
  return text;
}

// Text cut in the middle of a character outside the basic plane (maths italic,
// emoji) ends in half of one. JSON.stringify writes that half as an escape,
// which strict JSON readers refuse, and the whole request with it.
function jsonOf(body) {
  const json = JSON.stringify(body);
  // Backslashes are read in pairs, so that "\\ud835" typed as text is left alone.
  return /\\ud[89a-f]/.test(json) ? json.replace(/\\(?:\\|ud[89a-f][0-9a-f]{2})/g, (m) => (m === "\\\\" ? m : "\ufffd")) : json;
}

// fetch that turns a failed connection into a plain "network" error.
export async function send(url, { headers, body, signal, method = "POST" }) {
  // Only the key can hold a character a header cannot (a masked key's "…", a
  // zero-width space copied with it). fetch would fail as if the connection had.
  // Said in our own words: the browser's message can quote the key.
  try { new Headers(headers); } catch { throw new ProviderError("key", "the key has a character that cannot be sent"); }
  try {
    return await fetch(url, { method, headers, body: body ? jsonOf(body) : undefined, signal });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ProviderError("network", String(err?.message || err));
  }
}

// The body of a refused request, as an object ({} if it is not JSON).
export async function errorBody(res) {
  try {
    const parsed = JSON.parse((await res.text()).replace(/^data:\s*/, ""));
    return (Array.isArray(parsed) ? parsed[0] : parsed) || {};
  } catch {
    return {};
  }
}
