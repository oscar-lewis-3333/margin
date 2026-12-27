// "Compare models" (development): sends one card's question to each model
// option in turn and stacks the answers under the card, with a Copy all button.
import { renderReply, tidyReply } from "./math.js";
import { dropBoxMark } from "./prompt.js";
import { friendlyMessage } from "./providers/errors.js";

const PAUSE_MS = 1000;        // gap between options, to stay under the free limit
const RATE_WAIT_MS = 20000;   // wait once if the free limit is hit anyway
const seconds = (ms) => (ms / 1000).toFixed(1) + " s";

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });
}
function button(label, run) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn small";
  b.textContent = label;
  b.addEventListener("click", (e) => { e.stopPropagation(); run(b); });
  return b;
}
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or the clipboard is not allowed: use a hidden text box.
    const box = document.createElement("textarea");
    box.value = text;
    box.style.cssText = "position:fixed;opacity:0";
    document.body.append(box);
    box.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* no clipboard */ }
    box.remove();
    return ok;
  }
}

// area: element under the card. options: [{ id, label }]. request: { system, user, image }.
// skipped: [{ label, why }] models left out because this key cannot use them.
// header / footer: plain-text lines for "Copy all" (the question; what was sent).
export async function runCompare({ area, provider, key, options, skipped = [], request, header, footer = [], signal, onStop }) {
  area.textContent = "";
  area.hidden = false;
  const records = [];
  const status = document.createElement("p");
  status.className = "compare-status";
  const stop = button("Stop", () => onStop());
  const copy = button("Copy all", async (b) => {
    const text = [
      ...header,
      ...records.map((r, i) => `\n--- ${i + 1}. ${r.label}\n${r.text}`),
      ...skipped.map((s) => `\n--- not run: ${s.label} (${s.why})`),
      ...footer,
    ].join("\n");
    b.textContent = (await copyText(text)) ? "Copied" : "Could not copy";
    setTimeout(() => { b.textContent = "Copy all"; }, 2000);
  });
  const bar = document.createElement("div");
  bar.className = "compare-bar";
  bar.append(status, stop, copy);
  const list = document.createElement("div");
  area.append(bar, list);
  for (const s of skipped) {
    const note = document.createElement("p");
    note.className = "compare-label compare-skipped";
    note.textContent = `Not run: ${s.label} (${s.why})`;
    area.append(note);
  }

  let finished = 0;
  try {
    for (const option of options) {
      status.textContent = `Comparing: ${finished + 1} of ${options.length}`;
      const block = document.createElement("div");
      block.className = "compare-item";
      const label = document.createElement("p");
      label.className = "compare-label";
      label.textContent = option.label + " · waiting";
      const body = document.createElement("div");
      body.className = "card-body";
      block.append(label, body);
      list.append(block);
      const record = { label: option.label, text: "" };
      records.push(record);

      for (let attempt = 1; ; attempt++) {
        const started = performance.now();
        let firstAt = null;
        let streamed = "";
        try {
          const result = await provider.explain({
            ...request, image: option.image === false ? null : request.image,
            pageImage: option.image === false ? null : request.pageImage,
            images: option.image === false ? [] : request.images,
            key, signal, variant: option.id,
            onText: (delta) => {
              if (firstAt === null) firstAt = performance.now();
              streamed += delta;
              renderReply(body, dropBoxMark(streamed, { arriving: true }));
            },
          });
          const done = performance.now();
          record.label = [
            option.label, `answered by ${result.model}`, `thinking ${result.thinking}`,
            `first words ${seconds((firstAt ?? done) - started)}`,
            `full answer ${seconds(done - started)}`,
            result.streamed === false ? "not streamed (fallback)" : "streamed",
            result.thinkingRetry ? "thinking retry: yes" : null,
          ].filter(Boolean).join(" · ");
          record.text = tidyReply(dropBoxMark(result.text));
          renderReply(body, record.text);
          break;
        } catch (err) {
          if (signal.aborted || err?.name === "AbortError") throw err;
          if (err?.kind === "rate" && attempt === 1) {
            label.textContent = option.label + " · free limit reached, waiting 20 seconds";
            await wait(RATE_WAIT_MS, signal);
            continue;
          }
          record.label = option.label + " · failed";
          record.text = friendlyMessage(err, provider.name) + (err?.detail ? ` [${err.detail}]` : "");
          body.textContent = record.text;
          break;
        }
      }
      label.textContent = record.label;
      finished++;
      if (finished < options.length) await wait(PAUSE_MS, signal);
    }
    status.textContent = `Compared ${finished} options`;
  } catch (err) {
    if (!(signal.aborted || err?.name === "AbortError")) throw err;
    if (records.length > finished) {
      records.pop();
      list.lastElementChild?.remove();
    }
    status.textContent = `Stopped after ${finished} of ${options.length}`;
  } finally {
    stop.remove();
  }
}
