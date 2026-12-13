// Wires the page together: opening a PDF, the toolbar, and highlight -> explanation card.
import { createViewer, pageInnerBox } from "./viewer.js";
import { createSidebar } from "./sidebar.js";
import { createBoxSelect } from "./boxselect.js";
import { createDocText } from "./doctext.js";
import { buildContext } from "./context.js";
import { buildRequest, MODES } from "./prompt.js";
import { getProvider, isMock } from "./providers/index.js";
import { testing } from "./testing.js";
import { runCompare, copyText } from "./compare.js";
import { tidyReply } from "./math.js";
import { initWelcome } from "./welcome.js";
import { friendlyMessage, suggestsSwitch } from "./providers/errors.js";
import { initSettings, loadKey, modelChoice, isAutoExplain, readerLevel, currentMode, setMode } from "./settings.js";

const $ = (id) => document.getElementById(id);
const container = $("viewerContainer");
const viewerEl = $("viewer");

// Development switches (timing, model, picture, earlier text) live in
// Settings > Testing; see testing.js.

const SETTLE_MS = 500; // how long a selection must stay unchanged
const MIN_WORDS = 3;   // shorter highlights wait for a click on "Explain"
const QUOTE_CHARS = 140;

const settings = initSettings();
const sidebar = createSidebar();
$("mockBadge").hidden = !isMock;

const viewer = createViewer(container, {
  onScale: (scale) => { $("zoomLevel").textContent = Math.round(scale * 100) + "%"; },
  onPage: (n, total) => { $("pageInfo").textContent = `Page ${n} of ${total}`; },
});

// ---- opening a PDF -------------------------------------------------------

async function openFile(file) {
  const errorEl = viewer.hasDocument() ? $("toolbarError") : $("openError");
  $("toolbarError").hidden = true;
  $("openError").hidden = true;
  const looksLikePdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  try {
    if (!looksLikePdf) throw new Error("That file isn't a PDF. Choose a file ending in .pdf.");
    await viewer.open(await file.arrayBuffer());
    cancelActive();
    sidebar.clearPending();
    sidebar.notice("");
    lastKey = null;
    startReading();
    $("emptyState").hidden = true;
    $("docControls").hidden = false;
    document.title = file.name + " – Margin";
    container.focus();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  }
}

// Read the new document's text in the background and index it.
let docText = null;
let longNoteShown = false;
function startReading() {
  docText?.stop();
  const mine = (docText = createDocText(viewer));
  longNoteShown = false;
  mine.whenAll.then(() => {
    if (docText !== mine) return;
    if (mine.length() < 30 * mine.total) {
      sidebar.open();
      sidebar.notice(
        "This PDF has little or no selectable text (it may be a scan). " +
        "Press Draw a box and drag around what you want explained.",
      );
    }
  });
}

// The document index can be inspected from the browser console.
window.marginDebug = { doc: () => docText };

$("fileInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) openFile(file);
  e.target.value = ""; // so choosing the same file again still works
});

initWelcome({ openFile, openSettings: (focus) => settings.open(focus) });

// A file chosen while the app was still loading is opened now.
if ($("fileInput").files[0]) openFile($("fileInput").files[0]);

// Drag and drop anywhere on the page.
let dragDepth = 0;
const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");
window.addEventListener("dragenter", (e) => {
  if (!hasFiles(e)) return;
  dragDepth++;
  document.body.classList.add("dragging");
});
window.addEventListener("dragleave", (e) => {
  if (!hasFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) document.body.classList.remove("dragging");
});
window.addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove("dragging");
  const file = e.dataTransfer.files[0];
  if (file) openFile(file);
});

// ---- toolbar -------------------------------------------------------------

$("zoomIn").addEventListener("click", viewer.zoomIn);
$("zoomOut").addEventListener("click", viewer.zoomOut);
$("zoomFit").addEventListener("click", viewer.fitWidth);

const modeSelect = $("modeSelect");
for (const m of MODES) modeSelect.add(new Option(m.label, m.id));
modeSelect.value = currentMode();
modeSelect.addEventListener("change", () => setMode(modeSelect.value));
const modeLabel = (id) => MODES.find((m) => m.id === id)?.label || "";

const boxSelect = createBoxSelect(container, {
  onChange: (on) => $("boxToggle").setAttribute("aria-pressed", String(on)),
  onBox: ({ page, region, text }) => {
    lastKey = null;
    handle({ text, firstPage: page, lastPage: page, anchor: { page, marks: [region] }, region, box: true });
  },
});
$("boxToggle").addEventListener("click", () => boxSelect.setActive(!boxSelect.isActive()));

// ---- reading the selection ----------------------------------------------

const pageElOf = (node) => {
  const el = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  return el?.closest(".page") || null;
};

// The current text selection, if it is inside the PDF's pages.
function readSelection() {
  const sel = document.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!viewerEl.contains(range.commonAncestorContainer)) return null;
  const text = sel.toString().replace(/\s+/g, " ").trim();
  if (!text) return null;
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
  const startPage = pageElOf(range.startContainer) || pageElOf(range.endContainer);
  const endPage = pageElOf(range.endContainer) || startPage;
  if (!rects.length || !startPage) return null;
  const first = Number(startPage.dataset.pageNumber);
  const last = Number(endPage.dataset.pageNumber);
  // Where the passage sits on its page, as fractions of the page size, so it
  // can be found again at any zoom level.
  const box = pageInnerBox(startPage);
  const marks = rects.map((r) => ({
    x: (r.left - box.left) / box.width,
    y: (r.top - box.top) / box.height,
    w: r.width / box.width,
    h: r.height / box.height,
  }));
  // The part of the first page that the lines cover, for the picture.
  const onPage = marks.filter((m) => m.y < 1 && m.y + m.h > 0);
  const left = Math.max(0, Math.min(...onPage.map((m) => m.x)));
  const top = Math.max(0, Math.min(...onPage.map((m) => m.y)));
  const right = Math.min(1, Math.max(...onPage.map((m) => m.x + m.w)));
  const bottom = Math.min(1, Math.max(...onPage.map((m) => m.y + m.h)));
  return {
    text,
    firstPage: Math.min(first, last),
    lastPage: Math.max(first, last),
    anchor: { page: first, marks },
    region: onPage.length ? { x: left, y: top, w: right - left, h: bottom - top } : null,
    box: false,
  };
}

const shorten = (text, max) => (text.length > max ? text.slice(0, max).trimEnd() + "…" : text);

// ---- selection -> explanation -------------------------------------------

let pointerDown = false;
let settleTimer = null;
let lastKey = null; // the selection already handled, so it is not asked twice

document.addEventListener("pointerdown", () => { pointerDown = true; }, true);
for (const type of ["pointerup", "pointercancel"]) {
  document.addEventListener(type, () => { pointerDown = false; scheduleSettle(); }, true);
}
document.addEventListener("selectionchange", scheduleSettle);

function scheduleSettle() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(onSelectionSettled, SETTLE_MS);
}

function onSelectionSettled() {
  if (pointerDown) return; // still dragging; pointerup will call back
  if (boxSelect.isActive()) return;
  const selection = readSelection();
  if (!selection) {
    sidebar.clearPending();
    lastKey = null;
    return;
  }
  const key = selection.firstPage + ":" + selection.text;
  if (key === lastKey) return;
  lastKey = key;
  handle(selection);
}

// A finished highlight or box: start at once, or wait for a click on "Explain".
function handle(selection) {
  const words = selection.text ? selection.text.split(" ").length : 0;
  if (isAutoExplain() && (selection.box || words >= MIN_WORDS)) {
    startCard(selection);
  } else {
    sidebar.open();
    sidebar.setPending(quoteOf(selection), () => startCard(selection));
  }
}

const quoteOf = (selection) =>
  selection.text ? shorten(selection.text, QUOTE_CHARS) : `Boxed region on page ${selection.firstPage}`;

function startCard(selection) {
  sidebar.clearPending();
  sidebar.open();
  const mode = currentMode();
  const entry = { selection, mode, answer: "", deep: false, card: null, image: Promise.resolve(null) };
  // The picture is taken once, now, and reused by "Think harder" and retries.
  if (selection.region && (selection.box || testing.sendPicture())) {
    entry.image = viewer.captureRegion(selection.anchor.page, selection.region).catch(() => null);
  }
  entry.card = sidebar.addCard({
    quote: quoteOf(selection),
    page: selection.firstPage,
    tag: modeLabel(mode),
    onJump: () => viewer.showPassage(selection.anchor),
  });
  if (selection.box) entry.image.then((img) => img && entry.card.setThumb(img.dataUrl));
  ask(entry, false);
}

// ---- asking the model ----------------------------------------------------

let active = null; // the one request in progress: { ctrl, undo }

function cancelActive() {
  if (!active) return;
  const { ctrl, undo } = active;
  active = null;
  ctrl.abort();
  undo();
}

function cardActions(entry) {
  const list = [];
  if (!entry.deep && entry.answer) list.push({ label: "Think harder (slower)", run: () => ask(entry, true) });
  if (testing.showTiming()) {
    list.push({ label: "Compare models", run: () => compare(entry) });
    if (entry.lastSent) list.push({ label: "What was sent", run: () => showSent(entry) });
  }
  return list;
}

// Development: the exact request behind a card, as plain text.
const sentText = (sent) => [
  `Sent to ${sent.provider}, model ${sent.model}`,
  sent.summary,
  "",
  "=== Instruction ===",
  sent.system,
  "",
  "=== Request ===",
  sent.user,
  "",
  sent.image ? `=== Picture === ${sent.image}` : "=== No picture sent ===",
].join("\n");

function showSent(entry) {
  const area = entry.card.sentArea();
  if (!area.hidden) { area.hidden = true; return; }
  area.textContent = "";
  const bar = document.createElement("div");
  bar.className = "compare-bar";
  const title = document.createElement("p");
  title.className = "compare-status";
  title.textContent = "Exactly what was sent for this card";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "btn small";
  copy.textContent = "Copy";
  copy.addEventListener("click", async () => {
    copy.textContent = (await copyText(sentText(entry.lastSent))) ? "Copied" : "Could not copy";
    setTimeout(() => { copy.textContent = "Copy"; }, 2000);
  });
  bar.append(title, copy);
  const pre = document.createElement("pre");
  pre.className = "sent-text";
  pre.textContent = sentText(entry.lastSent);
  area.append(bar, pre);
  area.hidden = false;
}

// Everything that is sent for one card: the picture, the earlier text, the request.
// How much earlier text, and whether a picture goes, depend on the model in use.
async function prepare(entry) {
  const { selection } = entry;
  const option = modelChoice();
  const image = option.image === false ? null : await entry.image;
  const budgets = [testing.budget(), option.contextChars].filter(Boolean);
  const context = await buildContext(docText, {
    page: selection.firstPage,
    linesText: selection.text,
    yTop: selection.region ? selection.region.y : undefined,
    boxed: selection.box,
    scope: testing.contextScope(),
    budget: budgets.length ? Math.min(...budgets) : undefined,
  });
  const { system, user, parts, stable } = buildRequest({
    mode: entry.mode,
    reader: readerLevel(),
    lines: selection.text,
    pieces: context.pieces,
    cited: context.cited,
    hasImage: !!image,
  });
  const sent = [
    `${(system.length + user.length).toLocaleString("en")} characters sent`,
    `context ${context.kind} (${context.earlier.length.toLocaleString("en")} characters, ${context.cited.length} cited results)`,
    image ? `image ${image.width}×${image.height}, ${Math.round(image.base64.length * 0.75 / 1024)} kB` : "no image",
    `lines placed by ${context.found === "none" ? "nothing (whole page sent)" : context.found}`,
    `mode ${entry.mode}`,
  ];
  return { system, user, parts, stable, image, context, sent, option };
}

// Development: the same question to every model option, one after another.
async function compare(entry) {
  cancelActive();
  const provider = getProvider();
  const key = loadKey();
  const { card, selection } = entry;
  const area = card.compareArea();
  if (provider.needsKey && !key) {
    area.hidden = false;
    area.textContent = `Add your ${provider.name} key in Settings first.`;
    return;
  }
  const ctrl = new AbortController();
  active = { ctrl, undo: () => {} }; // answers already gathered stay on the card
  try {
    const { system, user, parts, stable, image, sent, option } = await prepare(entry);
    if (ctrl.signal.aborted) return;
    // Only models this key can use are run; the rest are listed as skipped.
    let models = provider.models.map((m) => ({ ...m, usable: true }));
    if (provider.usableModels) {
      try { models = await provider.usableModels(key, ctrl.signal); } catch { /* run them all; failures are shown per model */ }
    }
    if (ctrl.signal.aborted) return;
    await runCompare({
      area, provider, key,
      options: models.filter((m) => m.usable),
      skipped: models.filter((m) => !m.usable),
      request: { system, user, parts, stable, image },
      footer: ["", "=== What was sent (same for every model) ===", sentText({
        provider: provider.name, model: "each of the above", summary: sent.join(" · "), system, user,
        image: image ? `${image.width}×${image.height} JPEG` : "",
      })],
      header: [
        `Margin model comparison · app ${window.MARGIN_VERSION} · ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
        `Lines: “${quoteOf(selection)}”`,
        `Page ${selection.firstPage} · ${sent.join(" · ")}`,
      ],
      signal: ctrl.signal,
      onStop: () => { if (active?.ctrl === ctrl) cancelActive(); },
    });
  } finally {
    if (active?.ctrl === ctrl) active = null;
  }
}

const seconds = (ms) => (ms / 1000).toFixed(1) + " s";

// deep = false: the fast model. deep = true: "Think harder" on an existing card.
async function ask(entry, deep) {
  cancelActive(); // only one request at a time
  const { card, selection } = entry;
  const provider = getProvider();
  const key = loadKey();
  const previous = entry.answer;

  const restore = () => {
    card.setStatus(entry.deep ? entry.deepNote : "");
    card.setActions(cardActions(entry));
    if (previous) card.setText(previous);
  };
  const openSettings = { label: "Open Settings", run: () => settings.open() };
  const switchProvider = { label: "Choose another model or provider", run: () => settings.open("provider") };
  const retry = { label: "Try again", primary: true, run: () => ask(entry, deep) };

  if (provider.needsKey && !key) {
    const message = `To get explanations, add your ${provider.free ? "free " : ""}${provider.name} key in Settings.`;
    if (previous) card.setStatus(message); else card.setMessage(message);
    card.setActions([{ ...openSettings, primary: true }, { ...retry, primary: false }]);
    return;
  }
  const option = modelChoice();
  if (!selection.text && option.image === false) {
    card.setMessage(
      `The model in use (${option.label}) cannot read pictures, so it cannot explain a boxed region with no text. ` +
      "Choose a model that reads pictures, or another provider, in Settings.",
    );
    card.setActions([{ ...switchProvider, primary: true }, { ...retry, primary: false }]);
    return;
  }

  const ctrl = new AbortController();
  // If a new selection cancels this: a card with no answer yet goes away;
  // a card waiting on "Think harder" keeps the answer it had.
  active = { ctrl, undo: () => (previous ? restore() : card.remove()) };

  card.setTiming("");
  const started = performance.now();
  let firstAt = null;
  let streamed = "";
  let ticker = null;
  let setAsking = () => {};
  if (deep) {
    // Show the wait in seconds, with a way out.
    card.setActions([{ label: "Stop", run: () => { if (active?.ctrl === ctrl) cancelActive(); } }]);
    let asking = provider.deepLabel;
    const tick = () => {
      if (firstAt !== null) return;
      const waited = Math.round((performance.now() - started) / 1000);
      card.setStatus(`Thinking harder with ${asking}: ${waited} s so far. This is slower and can take a minute or more`, true);
    };
    tick();
    ticker = setInterval(tick, 1000);
    setAsking = (name) => { asking = name; tick(); };
  } else {
    card.setActions([]);
    card.setStatus("");
    card.loading();
  }

  try {
    const { system, user, parts, stable, image, context, sent } = await prepare(entry);
    if (ctrl.signal.aborted) return;
    entry.lastSent = {
      provider: provider.name,
      model: deep ? provider.deepLabel : option.label,
      summary: sent.join(" · "),
      system, user,
      image: image ? `${image.width}×${image.height} JPEG` : "",
    };
    if (context.long && !longNoteShown) {
      longNoteShown = true;
      sidebar.notice(
        "This document is long, so each explanation is given the current section " +
        "and any numbered results it mentions, not everything before it.",
      );
    }
    const onText = (delta) => {
      if (ctrl.signal.aborted) return;
      if (firstAt === null) {
        firstAt = performance.now();
        if (deep) card.setStatus("Deeper answer arriving", true);
      }
      streamed += delta;
      card.setText(streamed); // the first words replace "Thinking" or the old answer
    };
    const explainOnce = (mode, signal) =>
      provider.explain({ system, user, parts, stable, image, key, deep: mode, variant: option.id, signal, onText });

    let result;
    let deepNote = "Deeper answer";
    if (!deep) {
      result = await explainOnce(false, ctrl.signal);
    } else {
      // If the strong model has produced nothing after a set wait, stop it and
      // ask the provider's quicker fallback instead (where it has one).
      const waitMs = provider.deepFallbackAfterMs ? (testing.deepWaitMs() ?? provider.deepFallbackAfterMs) : 0;
      let inner = new AbortController();
      const relay = () => inner.abort();
      ctrl.signal.addEventListener("abort", relay);
      let switched = false;
      const timer = waitMs
        ? setTimeout(() => { if (firstAt === null) { switched = true; inner.abort(); } }, waitMs)
        : null;
      try {
        result = await explainOnce(true, inner.signal);
      } catch (err) {
        if (!switched || ctrl.signal.aborted) throw err;
        deepNote =
          `${provider.deepLabel} had not started after ${Math.round(waitMs / 1000)} seconds, ` +
          `so this answer is from ${provider.deepFallbackLabel}`;
        setAsking(provider.deepFallbackLabel);
        inner = new AbortController();
        result = await explainOnce("fallback", inner.signal);
      } finally {
        clearTimeout(timer);
        ctrl.signal.removeEventListener("abort", relay);
      }
    }
    if (ctrl.signal.aborted) return;
    const done = performance.now();
    if (typeof result?.text !== "string" || !result.text) throw new Error("the provider returned no text");
    result.text = tidyReply(result.text);
    entry.answer = result.text;
    entry.deep = deep;
    entry.deepNote = deep ? deepNote : "";
    card.setText(result.text);
    card.setStatus(entry.deepNote);
    card.setActions(cardActions(entry));
    if (testing.showTiming()) {
      card.setTiming([
        `First words ${seconds((firstAt ?? done) - started)}`,
        `full answer ${seconds(done - started)}`,
        provider.name,
        result.model ?? "model not reported",
        `thinking ${result.thinking ?? "not reported"}`,
        result.streamed === false
          ? `not streamed (fallback: ${result.fallbackReason || "stream unreadable"})`
          : "streamed",
        `thinking retry: ${result.thinkingRetry ? "yes" : "no"}`,
        ...(result.cache ? [result.cache] : []),
        ...sent,
        deep ? "think harder" : `model choice: ${option.id}`,
        `app ${window.MARGIN_VERSION || "version unknown"}`,
      ].join(" · "));
    }
  } catch (err) {
    if (ctrl.signal.aborted || err?.name === "AbortError") return;
    const message = friendlyMessage(err, provider.name);
    if (previous) {
      card.setText(previous);
      card.setStatus(message);
    } else {
      card.setMessage(message, err?.detail || "");
    }
    const actions = [retry];
    if (err?.kind === "key") actions.push(openSettings);
    if (suggestsSwitch(err)) actions.push(switchProvider);
    if (testing.showTiming() && entry.lastSent) actions.push({ label: "What was sent", run: () => showSent(entry) });
    card.setActions(actions);
  } finally {
    clearInterval(ticker);
    if (active?.ctrl === ctrl) active = null;
  }
}

// Everything is wired up (tests wait for this).
document.documentElement.dataset.ready = "1";
