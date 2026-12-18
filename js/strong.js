import { testing } from "./testing.js";

// The "Think harder" model, or as it does, the provider's quicker model if the
// strong one has produced nothing after a set wait. send(level, signal) makes
// the request; heard() says whether anything has arrived.
// onFallback(waitMs) is called just before the quicker model is asked.
// Returns { result, fellBack, waitMs }.
export async function askStrong({ provider, deepModel, signal, send, heard, onFallback = () => {} }) {
  const waitMs = provider.deepFallbackAfterMs && deepModel.fallback ? (testing.deepWaitMs() ?? provider.deepFallbackAfterMs) : 0;
  let inner = new AbortController();
  const relay = () => inner.abort();
  signal.addEventListener("abort", relay);
  let switched = false;
  const timer = waitMs ? setTimeout(() => { if (!heard()) { switched = true; inner.abort(); } }, waitMs) : null;
  try {
    return { result: await send(true, inner.signal), fellBack: false, waitMs };
  } catch (err) {
    if (!switched || signal.aborted) throw err;
    onFallback(waitMs);
    inner = new AbortController();
    return { result: await send("fallback", inner.signal), fellBack: true, waitMs };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", relay);
  }
}
