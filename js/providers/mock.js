// Practice provider: canned replies, no network, no key.
// Switched on by adding ?mock=1 to the address. To rehearse a failure use
// ?mock=key, ?mock=rate, ?mock=busy, ?mock=network, ?mock=blocked or ?mock=empty.
// ?mock=slow makes the fast answer take several seconds (to test cancelling).
import { ProviderError } from "./errors.js";
import { gemini, VARIANTS } from "./gemini.js";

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
const between = (text, tag) => (text.match(new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`)) || [])[1] || "";

export function createMock(mode) {
  const failure = FAILURES.includes(mode) ? mode : null;
  const slow = mode === "slow";
  return {
    id: "mock",
    name: "Practice mode",
    needsKey: false,
    variants: gemini.variants,
    lastRequest: null, // what the app sent, kept so tests can inspect it
    history: [],
    requests: 0,
    inFlight: 0,
    mostAtOnce: 0,
    async explain({ system, user, image, signal, deep = false, variant, onText }) {
      this.lastRequest = { system, user, deep, variant, image: image ? { mime: image.mime, bytes: Math.round(image.base64.length * 0.75) } : null };
      this.history.push(this.lastRequest);
      this.requests++;
      this.mostAtOnce = Math.max(this.mostAtOnce, ++this.inFlight);
      try {
        return await this.reply({ system, user, image, signal, deep, variant, onText });
      } finally {
        this.inFlight--;
      }
    },
    async reply({ system, user, image, signal, deep, variant, onText }) {
      await wait(deep ? 2500 : slow ? 4000 : 300, signal);
      if (failure) throw new ProviderError(failure, `mock failure: ${failure}`);
      const lines = between(user, "lines");
      const earlier = between(user, "earlier");
      const results = between(user, "results").split("\n\n").filter(Boolean).map((r) => r.split(" (page")[0]);
      const task = (system.match(/Teach them ([^.]*)\./) || [])[1] || "";
      const start = lines.length > 70 ? lines.slice(0, 70) + "…" : lines;
      const reply =
        (deep ? "Deeper sample answer" : "Sample answer") + " (no AI was used). " +
        (start ? `A real answer would teach ${task}, starting from “${start}”, ` : `A real answer would teach ${task} from the picture, `) +
        "with maths such as $|a+b| \\le |a| + |b|$ shown inline.\n\n" +
        "$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$\n\n" +
        `Sent along: ${earlier.length} characters of earlier text; ` +
        (results.length ? `results stated in full: ${results.join(", ")}; ` : "no numbered results; ") +
        (image ? "a picture of the lines." : "no picture.");
      // Arrive a few words at a time, as a real streamed reply does.
      const pieces = reply.match(/\S+\s*/g) || [];
      for (let i = 0; i < pieces.length; i += 3) {
        await wait(30, signal);
        onText?.(pieces.slice(i, i + 3).join(""));
      }
      return {
        text: reply,
        model: (deep ? "practice-deep" : "practice-fast") + (variant && !deep ? ` (try=${variant})` : ""),
        thinking: deep ? "HIGH" : (VARIANTS[variant]?.thinkingLevel || "MINIMAL"),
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
