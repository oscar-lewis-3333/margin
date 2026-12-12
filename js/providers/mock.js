// Practice provider: canned replies, no network, no key.
// Switched on by adding ?mock=1 to the address. To rehearse a failure use
// ?mock=key, ?mock=rate, ?mock=busy, ?mock=network, ?mock=blocked or ?mock=empty.
// ?mock=slow makes the fast answer take several seconds (to test cancelling).
import { ProviderError } from "./errors.js";

const FAILURES = ["key", "rate", "busy", "model", "network", "blocked", "empty", "unknown"];

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });
}

export function createMock(mode) {
  const failure = FAILURES.includes(mode) ? mode : null;
  const slow = mode === "slow";
  return {
    id: "mock",
    name: "Practice mode",
    needsKey: false,
    lastRequest: null, // what the app sent, kept so tests can inspect it
    requests: 0,
    async explain({ system, user, signal, deep = false, onText }) {
      this.lastRequest = { system, user, deep };
      this.requests++;
      await wait(deep ? 2500 : slow ? 4000 : 300, signal);
      if (failure) throw new ProviderError(failure, `mock failure: ${failure}`);
      const highlight = (user.match(/<highlight>\n([\s\S]*?)\n<\/highlight>/) || [])[1] || "";
      const page = (user.match(/<page>\n([\s\S]*?)\n<\/page>/) || [])[1] || "";
      const start = highlight.length > 70 ? highlight.slice(0, 70) + "…" : highlight;
      const reply =
        (deep ? "Deeper sample answer" : "Sample answer") +
        ` (no AI was used). You highlighted: “${start}”. ` +
        "A real answer would explain the idea here, with maths such as " +
        "$|a+b| \\le |a| + |b|$ shown inline.\n\n" +
        "$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$\n\n" +
        `The text of the page (${page.length} characters) was sent along with the passage.`;
      // Arrive a few words at a time, as a real streamed reply does.
      const pieces = reply.match(/\S+\s*/g) || [];
      for (let i = 0; i < pieces.length; i += 3) {
        await wait(30, signal);
        onText?.(pieces.slice(i, i + 3).join(""));
      }
      return {
        text: reply,
        model: deep ? "practice-deep" : "practice-fast",
        thinking: deep ? "HIGH" : "MINIMAL",
        streamed: true,
        thinkingRetry: false,
      };
    },
    async testKey(key, signal) {
      await wait(300, signal);
      if (failure || key.trim().toLowerCase() === "bad") {
        throw new ProviderError(failure || "key", "mock key test failure");
      }
    },
  };
}
