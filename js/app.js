// Wires the page together: opening a PDF, the toolbar, and highlight -> explanation card.
import { createViewer } from "./viewer.js";
import { createSidebar } from "./sidebar.js";
import { buildRequest } from "./prompt.js";
import { getProvider, isMock } from "./providers/index.js";
import { friendlyMessage } from "./providers/errors.js";
import { initSettings, loadKey, isAutoExplain } from "./settings.js";

const $ = (id) => document.getElementById(id);
const container = $("viewerContainer");
const viewerEl = $("viewer");

// Hidden switches for testing, set in the address:
//   ?timing=1     show time to first words and total time on each card
//   ?context=off  send only the highlighted text, without the page text
const params = new URLSearchParams(location.search);
const SHOW_TIMING = params.get("timing") === "1";
const SEND_PAGE_TEXT = params.get("context") !== "off";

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
    lastKey = null;
    $("emptyState").hidden = true;
    $("docControls").hidden = false;
    document.title = file.name + " – Margin";
    container.focus();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  }
}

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
  const box = startPage.getBoundingClientRect();
  const marks = rects.map((r) => ({
    x: (r.left - box.left) / box.width,
    y: (r.top - box.top) / box.height,
    w: r.width / box.width,
    h: r.height / box.height,
  }));
  return {
    text,
    firstPage: Math.min(first, last),
    lastPage: Math.max(first, last),
    anchor: { page: first, marks },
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
  const selection = readSelection();
  if (!selection) {
    sidebar.clearPending();
    lastKey = null;
    return;
  }
  const key = selection.firstPage + ":" + selection.text;
  if (key === lastKey) return;
  lastKey = key;
  const words = selection.text.split(" ").length;
  if (isAutoExplain() && words >= MIN_WORDS) {
    startCard(selection);
  } else {
    sidebar.open();
    sidebar.setPending(shorten(selection.text, QUOTE_CHARS), () => startCard(selection));
  }
}

function startCard(selection) {
  sidebar.clearPending();
  sidebar.open();
  const entry = { selection, answer: "", deep: false, card: null };
  entry.card = sidebar.addCard({
    quote: shorten(selection.text, QUOTE_CHARS),
    page: selection.firstPage,
    onJump: () => viewer.showPassage(selection.anchor),
  });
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
  if (entry.deep || !entry.answer) return [];
  return [{ label: "Think harder (slower)", run: () => ask(entry, true) }];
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
    const pageText = SEND_PAGE_TEXT
      ? await viewer.getPagesText(selection.firstPage, selection.lastPage)
      : "";
    const { system, user } = buildRequest({ highlight: selection.text, pageText });
    const result = await provider.explain({
      system, user, key, deep,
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
    if (SHOW_TIMING) {
      card.setTiming([
        `First words ${seconds((firstAt ?? done) - started)}`,
        `full answer ${seconds(done - started)}`,
        result.model ?? "model not reported",
        `thinking ${result.thinking ?? "not reported"}`,
        result.streamed === false
          ? `not streamed (fallback: ${result.fallbackReason || "stream unreadable"})`
          : "streamed",
        `thinking retry: ${result.thinkingRetry ? "yes" : "no"}`,
        `${(system.length + user.length).toLocaleString("en")} characters sent`,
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
