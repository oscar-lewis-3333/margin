// Wires the page together: opening a PDF, the toolbar, and highlight -> explanation card.
import { createViewer, pageInnerBox } from "./viewer.js";
import { createSidebar } from "./sidebar.js";
import { createBoxSelect } from "./boxselect.js";
import { createDocText } from "./doctext.js";
import { buildContext } from "./context.js";
import { buildRequest, MODES } from "./prompt.js";
import { getProvider, isMock } from "./providers/index.js";
import { testing } from "./testing.js";
import { runCompare } from "./compare.js";
import { friendlyMessage } from "./providers/errors.js";
import { initSettings, loadKey, isAutoExplain, readerLevel, currentMode, setMode } from "./settings.js";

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
  if (testing.showTiming()) list.push({ label: "Compare models", run: () => compare(entry) });
  return list;
}

// Everything that is sent for one card: the picture, the earlier text, the request.
async function prepare(entry) {
  const { selection } = entry;
  const image = await entry.image;
  const context = await buildContext(docText, {
    page: selection.firstPage,
    linesText: selection.text,
    wholePage: selection.box,
    scope: testing.contextScope(),
    budget: testing.budget(),
  });
  const { system, user } = buildRequest({
    mode: entry.mode,
    reader: readerLevel(),
    lines: selection.text,
    earlier: context.earlier,
    cited: context.cited,
    hasImage: !!image,
  });
  const sent = [
    `${(system.length + user.length).toLocaleString("en")} characters sent`,
    `context ${context.kind} (${context.earlier.length.toLocaleString("en")} characters, ${context.cited.length} cited results)`,
    image ? `image ${image.width}×${image.height}, ${Math.round(image.base64.length * 0.75 / 1024)} kB` : "no image",
    `mode ${entry.mode}`,
  ];
  return { system, user, image, context, sent };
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
    const { system, user, image, sent } = await prepare(entry);
    if (ctrl.signal.aborted) return;
    await runCompare({
      area, provider, key,
      options: provider.variants || [{ id: "", label: "default" }],
      request: { system, user, image },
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
    card.setStatus(entry.deep ? "Deeper answer" : "");
    card.setActions(cardActions(entry));
    if (previous) card.setText(previous);
  };
  const openSettings = { label: "Open Settings", run: () => settings.open() };
  const retry = { label: "Try again", primary: true, run: () => ask(entry, deep) };

  if (provider.needsKey && !key) {
    const message = `To get explanations, add your free ${provider.name} key in Settings.`;
    if (previous) card.setStatus(message); else card.setMessage(message);
    card.setActions([{ ...openSettings, primary: true }, { ...retry, primary: false }]);
    return;
  }

  const ctrl = new AbortController();
  // If a new selection cancels this: a card with no answer yet goes away;
  // a card waiting on "Think harder" keeps the answer it had.
  active = { ctrl, undo: () => (previous ? restore() : card.remove()) };

  card.setActions([]);
  card.setTiming("");
  if (deep) card.setStatus("Thinking harder. This is slower and can take up to a minute", true);
  else { card.setStatus(""); card.loading(); }

  const started = performance.now();
  let firstAt = null;
  let streamed = "";
  try {
    const { system, user, image, context, sent } = await prepare(entry);
    if (ctrl.signal.aborted) return;
    if (context.long && !longNoteShown) {
      longNoteShown = true;
      sidebar.notice(
        "This document is long, so each explanation is given the current section " +
        "and any numbered results it mentions, not everything before it.",
      );
    }
    const variant = testing.model();
    const result = await provider.explain({
      system, user, image, key, deep, variant,
      signal: ctrl.signal,
      onText: (delta) => {
        if (ctrl.signal.aborted) return;
        if (firstAt === null) firstAt = performance.now();
        streamed += delta;
        card.setText(streamed); // the first words replace "Thinking" or the old answer
      },
    });
    if (ctrl.signal.aborted) return;
    const done = performance.now();
    if (typeof result?.text !== "string" || !result.text) throw new Error("the provider returned no text");
    entry.answer = result.text;
    entry.deep = deep;
    card.setText(result.text);
    card.setStatus(deep ? "Deeper answer" : "");
    card.setActions(cardActions(entry));
    if (testing.showTiming()) {
      card.setTiming([
        `First words ${seconds((firstAt ?? done) - started)}`,
        `full answer ${seconds(done - started)}`,
        result.model ?? "model not reported",
        `thinking ${result.thinking ?? "not reported"}`,
        result.streamed === false
          ? `not streamed (fallback: ${result.fallbackReason || "stream unreadable"})`
          : "streamed",
        `thinking retry: ${result.thinkingRetry ? "yes" : "no"}`,
        ...sent,
        variant && !deep ? `try=${variant}` : "default model",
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
    card.setActions(err?.kind === "key" ? [retry, openSettings] : [retry]);
  } finally {
    if (active?.ctrl === ctrl) active = null;
  }
}

// Everything is wired up (tests wait for this).
document.documentElement.dataset.ready = "1";
