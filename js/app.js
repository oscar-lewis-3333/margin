// Wires the page together: opening a PDF, the toolbar, and highlight -> Explain.
import { createViewer } from "./viewer.js";
import { createExplainButton, createPopover } from "./popover.js";
import { buildRequest } from "./prompt.js";
import { getProvider, isMock } from "./providers/index.js";
import { friendlyMessage } from "./providers/errors.js";
import { initSettings, loadKey } from "./settings.js";

const $ = (id) => document.getElementById(id);
const container = $("viewerContainer");
const viewerEl = $("viewer");

const settings = initSettings();
$("mockBadge").hidden = !isMock;

const viewer = createViewer(container, {
  onScale: (scale) => { $("zoomLevel").textContent = Math.round(scale * 100) + "%"; },
  onPage: (n, total) => { $("pageInfo").textContent = `Page ${n} of ${total}`; },
});

// ---- opening a PDF -------------------------------------------------------

async function openFile(file) {
  const errorEl = $("openError");
  errorEl.hidden = true;
  const looksLikePdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  try {
    if (!looksLikePdf) throw new Error("That file isn't a PDF. Choose a file ending in .pdf.");
    popover.close();
    explainBtn.hide();
    await viewer.open(await file.arrayBuffer());
    $("emptyState").hidden = true;
    $("docControls").hidden = false;
    document.title = file.name + " – Margin";
    container.focus();
  } catch (err) {
    // Show the reason on the start screen, or as a notice over an open document.
    if (viewer.hasDocument()) {
      const box = container.getBoundingClientRect();
      popover.openAt({ left: box.left + 8, right: box.left + 8, bottom: box.top });
      popover.message(err.message, []);
    } else {
      errorEl.textContent = err.message;
      errorEl.hidden = false;
    }
  }
}

$("fileInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file) openFile(file);
  e.target.value = ""; // so choosing the same file again still works
});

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

// ---- highlight -> Explain ------------------------------------------------

let request = null; // AbortController of the explanation being fetched

const popover = createPopover(container, {
  onClose: () => { request?.abort(); request = null; },
});
const explainBtn = createExplainButton(container, () => {
  const selection = readSelection();
  explainBtn.hide();
  if (selection) explain(selection);
});

const pageOf = (node) => {
  const el = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  return Number(el?.closest(".page")?.dataset.pageNumber) || null;
};

// The current text selection, if it is inside the PDF's pages.
function readSelection() {
  const sel = document.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!viewerEl.contains(range.commonAncestorContainer)) return null;
  const text = sel.toString().replace(/\s+/g, " ").trim();
  if (!text) return null;
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
  if (!rects.length) return null;
  const a = pageOf(range.startContainer);
  const b = pageOf(range.endContainer);
  const firstPage = a || b;
  const lastPage = b || a;
  if (!firstPage) return null;
  return {
    text,
    firstPage: Math.min(firstPage, lastPage),
    lastPage: Math.max(firstPage, lastPage),
    lastRect: rects[rects.length - 1],
    rect: range.getBoundingClientRect(),
  };
}

let selectionTimer = null;
document.addEventListener("selectionchange", () => {
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(() => {
    const selection = readSelection();
    if (selection) explainBtn.show(selection.lastRect);
    else explainBtn.hide();
  }, 150);
});

async function explain(selection) {
  request?.abort();
  const mine = (request = new AbortController());
  const provider = getProvider();
  const key = loadKey();

  popover.openAt(selection.rect);
  if (provider.needsKey && !key) {
    popover.message(
      `To get explanations, add your free ${provider.name} key in Settings.`,
      [{ label: "Open Settings", primary: true, run: () => { popover.close(); settings.open(); } }],
    );
    return;
  }

  popover.loading();
  try {
    const pageText = await viewer.getPagesText(selection.firstPage, selection.lastPage);
    const { system, user } = buildRequest({ highlight: selection.text, pageText });
    const reply = await provider.explain({ system, user, key, signal: mine.signal });
    if (mine.signal.aborted) return;
    popover.reply(reply);
  } catch (err) {
    if (mine.signal.aborted || err?.name === "AbortError") return;
    const actions = [{ label: "Try again", primary: true, run: () => explain(selection) }];
    if (err?.kind === "key") {
      actions.push({ label: "Open Settings", run: () => { popover.close(); settings.open(); } });
    }
    popover.message(friendlyMessage(err, provider.name), actions, err?.detail || "");
  }
}
