// Practice provider: canned replies, no network, no key.
// Switched on by adding ?mock=1 to the address. To rehearse a failure use
// ?mock=key, ?mock=rate, ?mock=busy, ?mock=network, ?mock=blocked or ?mock=empty.
// ?mock=slow makes the fast answer, and Test key, take several seconds (to test cancelling).
// ?mock=stuck makes "Think harder" never start (to test the switch to the fallback).
// ?mock=hang makes ordinary answers never arrive (to test Stop, and the queue behind them).
// ?mock=cutoff loses the connection half-way through each answer; ?mock=long
// stops each answer at its length limit; ?mock=refused declines half-way, as
// Claude can (all three to test "Answer cut off"). ?mock=plan makes each hint start with the model's own
// planning notes, as Haiku once did, outside the <hint> tags (they must not be shown).
// ?mock=bare leaves the dollar signs out of the first answer on the page, as Haiku once did (the card says
// so, and Try again then gives a proper one).
import { ProviderError } from "./errors.js";
import { gemini } from "./gemini.js";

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
// Shown in "Test it in Python" mode, so the code block can be tried without a key.
const SAMPLE_CODE = [
  "```python",
  "import numpy as np",
  "",
  "# Try many random pairs and look for one that breaks |a+b| <= |a|+|b|.",
  "rng = np.random.default_rng(0)",
  "a, b = rng.normal(size=(2, 10000))",
  "held = np.all(np.abs(a + b) <= np.abs(a) + np.abs(b) + 1e-12)",
  "print(\"10000 random pairs, inequality held every time:\", held)",
  "```",
  "",
  "",
].join("\n");
const between = (text, tag) => (text.match(new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`)) || [])[1] || "";

export function createMock(mode) {
  const failure = FAILURES.includes(mode) ? mode : null;
  const slow = mode === "slow";
  const stuck = mode === "stuck";
  const hang = mode === "hang";
  const cutoff = mode === "cutoff";
  const long = mode === "long";
  const refused = mode === "refused";
  const plan = mode === "plan";
  let bareLeft = mode === "bare" ? 1 : 0;
  return {
    id: "mock",
    name: "Practice mode",
    needsKey: false,
    free: true,
    keyUrl: "",
    keyHelp: "Practice mode needs no key.",
    summary: "Practice mode: sample answers, no key, nothing sent anywhere.",
    models: gemini.models,
    reads: gemini.reads,
    deepLabel: "practice-deep",
    deepModels: [
      { id: "deep", label: "practice-deep (falls back if slow)", model: "practice-deep", fallback: true },
      { id: "deep-quick", label: "practice-deep-quick", model: "practice-deep-quick", fallback: false },
    ],
    deepFallbackLabel: "practice-fallback",
    deepFallbackAfterMs: 30000,
    lastRequest: null, // what the app sent, kept so tests can inspect it
    history: [],
    requests: 0,
    inFlight: 0,
    mostAtOnce: 0,
    async explain({ system, user, turns = [], parts, stable, image, pageImage, images = [], signal, deep = false, variant, deepVariant, onText }) {
      this.lastRequest = { system, user, turns, deep, variant, deepVariant, parts, stable, image: image ? { mime: image.mime, bytes: Math.round(image.base64.length * 0.75) } : null, pageImage: !!pageImage, images: images.map((i) => ({ page: i.page, bytes: Math.round(i.base64.length * 0.75), width: i.width, height: i.height })) };
      this.history.push(this.lastRequest);
      this.requests++;
      this.mostAtOnce = Math.max(this.mostAtOnce, ++this.inFlight);
      try {
        return await this.reply({ system, user, turns, image, pageImage, images, signal, deep, variant, deepVariant, onText });
      } finally {
        this.inFlight--;
      }
    },
    async reply({ system, user, turns, image, pageImage, images = [], signal, deep, variant, deepVariant, onText }) {
      if (stuck && deep === true) await wait(3600000, signal); // never answers; only an abort ends it
      if (hang && !deep && !/Reply with the name only/.test(system)) await wait(3600000, signal); // likewise
      if (/Reply with the name only/.test(system)) { // a name for an unnamed note (nameRequest)
        await wait(200, signal);
        if (failure) throw new ProviderError(failure, `mock failure: ${failure}`);
        return { text: `Sample name ${this.requests}`, model: "practice-fast", thinking: "MINIMAL", streamed: true, thinkingRetry: false };
      }
      await wait(deep ? 2500 : slow ? 4000 : 300, signal);
      if (failure) throw new ProviderError(failure, `mock failure: ${failure}`);
      if (/^You are making notes on part/.test(system)) { // pages read in parts
        return { text: `Sample notes (no AI was used). ${user.split("\n")[0]} ${images.length} pictures.`, model: "practice-fast", thinking: "MINIMAL", streamed: true, thinkingRetry: false };
      }
      const lines = between(user, "lines");
      const earlier = between(user, "earlier");
      const results = between(user, "results").split("\n\n").filter(Boolean).map((r) => r.split(" (page")[0]);
      const task = (system.match(/Teach them ([^.]*)\./) || [])[1] || "";
      const start = lines.length > 70 ? lines.slice(0, 70) + "…" : lines;
      const latex = /as LaTeX source/.test(system);
      const seeing = /begins? "I can see"/.test(system)
        ? "[[box: drawing]]\n\nI can see a sample description of the boxed picture: a real answer would name the axes, curves, labels and anything too faint to read, or give a Reading: of handwriting with [unreadable] where unsure.\n\n"
        : "";
      let reply =
        seeing + (deep ? "Deeper sample answer" : "Sample answer") + " (no AI was used). " +
        (start ? `A real answer would teach ${task}, starting from “${start}”, ` : `A real answer would teach ${task} from the picture, `) +
        "with maths such as $|a+b| \\le |a| + |b|$ shown inline.\n\n" +
        "$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$\n\n" +
        (/ program they can run/.test(system) ? SAMPLE_CODE.replace("```python", "```" + ((system.match(/starts with ```(\w+)/) || [])[1] || "python")) : "") +
        `Sent along: ${earlier.length} characters of earlier text; ` +
        (results.length ? `results stated in full: ${results.join(", ")}; ` : "no numbered results; ") +
        (image ? "a picture of the lines" : "no picture") +
        (between(user, "after") ? `; ${between(user, "after").length} characters of text after the box` : "") +
        (pageImage ? "; a picture of the whole page." : ".");
      // A name for the note, when one is asked for (see TITLE in prompt.js).
      const title = /starts "Title: "/.test(system) ? `Title: Sample note ${this.requests}\n\n` : "";
      if (/shortened version of what the writer says/.test(system)) {
        reply =
          `Sample summary (no AI was used) of ${start ? `${lines.split(/\s+/).filter(Boolean).length} words, starting “${start}”` : "the pictures"}. ` +
          `A real answer would give the main point here, with amounts such as \\$5 million left as written and maths such as $|a+b| \\le |a| + |b|$ typeset; sent along: ${earlier.length} characters of earlier text and ${images.length ? `${images.length} pictures` : image ? "a picture" : "no picture"}.`;
      }
      if (latex) reply = "```latex\n% Sample conversion (no AI was used)\n\\[ \\int_0^1 x^2\\,dx = \\frac{1}{3} \\tag{3.1} \\]\n```\n";
      if (user.includes("<earlier-reply>")) reply = "Another, different sample answer. " + reply; // "Try again"
      if (/shortened version of what the writer says/.test(system)) reply += ` Length asked for: ${(system.match(/- Length: (.*)\n/) || [])[1] || "not given"}${(system.match(/- (Layout[^:]*:) (.{0,70})/) || []).slice(1).join(" ") ? " Layout asked for: " + (system.match(/- (Layout[^:]*:) (.{0,70})/) || []).slice(1).join(" ") + "…" : ""}`;
      if (bareLeft && !turns.length && !/^Solve the problem|one hint at a time/.test(system)) { bareLeft--; reply = reply.replaceAll("$", ""); }
      reply = title + reply;
      if (turns.length) { // a follow-up in a chat
        const said = turns[turns.length - 2].text.replace(/[$`\s]+/g, " ").trim().slice(0, 50);
        reply =
          `Sample follow-up (no AI was used) to “${turns[turns.length - 1].text}”. ` +
          `A real answer would carry on from “${said}…”, with maths such as $x^2 \\ge 0$.\n\n` +
          `Sent along: ${turns.length} chat messages and ${earlier.length} characters of earlier text.`;
      }
      // Hints (see HINTS_SOLVE and HINTS_TUTOR in prompt.js): a hidden solve request, then one rung a reply.
      if (/^Solve the problem in the lines/.test(system)) {
        reply = "Sample worked solution (no AI was used), kept hidden until the last hint. Step 1: name what is asked. " +
          "Step 2: pick the method. Step 3: carry it out, with $x^2 \\ge 0$. Step 4: conclude.";
      } else if (/making revision flashcards/.test(system)) {
        reply = title + "## Sample topic (no AI was used)\nQ: What does $|a+b| \\le |a| + |b|$ say?\nA: A sum is never longer than its parts.\n\n" +
          "Q: When is it an equality?\nA: When $a$ and $b$ point the same way.";
      } else if (/one hint at a time/.test(system)) {
        // Which hint: one more than the hints the prompt says have been covered.
        const covered = (system.match(/have covered, in order: ([^\n]*?)\.\n/) || [])[1];
        const rung = /Give the next hint now/.test(system) ? String(covered ? covered.split("; ").length + 1 : 1) : "";
        // A stray marker too, as real models sometimes add one: it must not be shown.
        reply = rung
          ? `${turns.length ? "" : title}${plan ? "The student is stuck on part (a). A good first hint: say what is asked.\n\nHint text:\n\n" : ""}<hint>Rung ${rung}: Sample hint ${rung} (no AI was used). A real one would give this hint only.</hint>`
          : `Sample reply (no AI was used) to “${turns[turns.length - 1].text}”: a real one would check your attempt or answer your question, with no new hint.`;
      }
      // Checking the reader's working (see HINTS_MARK in prompt.js): marks, then feedback that shows what was sent.
      if (/strict but fair examiner/.test(system)) {
        const typed = between(user, "working");
        const rows = typed ? typed.split("\n").filter(Boolean) : [];
        reply =
          (/A paragraph that begins "Reading:"/.test(system) ? `Reading: sample reading of ${images.length} picture(s) (no AI was used).\n\n` : "") +
          "[[verdict: partly]] [[route: same]] [[see hint 2]]\n" +
          `Sample marking (no AI was used). ${rows.length ? `I received ${rows.length} typed line${rows.length === 1 ? "" : "s"}, the first being $${rows[0]}$.` : "No typed working."} ` +
          "A real marker would quote your first wrong step here.";
      }
      // The teaching style asked for (see STYLES in prompt.js), so it can be checked without a key.
      const style = (system.match(/Teaching style \(([^)]*)\)/) || [])[1];
      if (style) reply += ` Taught in the ${style} style.`;
      if (turns.length && /answers the question you asked/.test(system)) reply += " A real reply would first say whether your answer is right, partly right or wrong, and why; a new question follows only if it was not right.";
      // Arrive a few words at a time, as a real streamed reply does.
      let pieces = reply.match(/\S+\s*/g) || [];
      if (cutoff || long || refused) pieces = pieces.slice(0, Math.ceil(pieces.length / 2));
      let sent = "";
      for (let i = 0; i < pieces.length; i += 3) {
        await wait(30, signal);
        const delta = pieces.slice(i, i + 3).join("");
        sent += delta;
        onText?.(delta);
      }
      if (cutoff || refused) {
        const err = refused
          ? new ProviderError("blocked", "mock failure: declined part-way through the reply")
          : new ProviderError("network", "mock failure: connection lost while reading the reply");
        err.partial = sent;
        throw err;
      }
      return {
        cutOff: long,
        text: long ? sent.trim() : reply,
        model: deep === "fallback" ? "practice-fallback" : deep ? (deepVariant === "deep-quick" ? "practice-deep-quick" : "practice-deep") : "practice-fast" + (variant ? ` (${variant})` : ""),
        thinking: deep ? "LOW" : (/minimal/.test(variant || "lite-low") ? "MINIMAL" : "LOW"),
        streamed: true,
        thinkingRetry: false,
      };
    },
    async testKey(key, signal) {
      await wait(slow ? 3000 : 300, signal); // slow: time to change the box during a test
      if (failure || key.trim().toLowerCase() === "bad") {
        throw new ProviderError(failure || "key", "mock key test failure");
      }
    },
  };
}
