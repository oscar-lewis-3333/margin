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
import { APP_NAME } from "./name.js";
import { initWelcome } from "./welcome.js";
import { createMarkers, notesToMarkdown, download } from "./notes.js";
import {
  notesFor, saveNote, deleteNote, countNotes, savedAnswer, saveAnswer, deleteEverything,
  askToKeep, fileDigest, textDigest, newId,
} from "./store.js";
import { friendlyMessage, suggestsSwitch } from "./providers/errors.js";
import {
  initSettings, loadKey, modelChoice, isAutoExplain, readerLevel, currentMode, setMode,
  chooseModeAfter, redoOnModeChange, confirmDelete, setConfirmDelete,
} from "./settings.js";

const $ = (id) => document.getElementById(id);
const container = $("viewerContainer");
const viewerEl = $("viewer");

// Development switches (timing, model, picture, earlier text) live in
// Settings > Testing; see testing.js.

const SETTLE_MS = 500; // how long a selection must stay unchanged
const MIN_WORDS = 3;   // shorter highlights wait for a click on "Explain"
const QUOTE_CHARS = 140;
const SPARSE_PAGE_CHARS = 400; // a page with less selectable text than this is treated as a scan or handwriting

const settings = initSettings();
const sidebar = createSidebar();
$("mockBadge").hidden = !isMock;

const viewer = createViewer(container, {
  onScale: (scale) => { $("zoomLevel").textContent = Math.round(scale * 100) + "%"; },
  onPage: (n, total) => { $("pageInfo").textContent = `Page ${n} of ${total}`; },
  onPageDrawn: (n) => markers.placeOn(n),
});

// ---- saved notes ---------------------------------------------------------
// Every finished explanation is saved as a note in this browser (store.js),
// tied to the document by a digest of the file's bytes. Reopening the same PDF
// brings its notes back as cards, with a marker beside each passage.

let doc = { id: null, name: "" }; // the open document
const entries = new Map();          // note id -> the card's entry
const markers = createMarkers(container, {
  onOpen: (id) => entries.get(id)?.card.reveal(),
  onDelete: (id, button) => {
    const entry = entries.get(id);
    if (!entry) return;
    if (confirmDelete()) askBeforeDeleting(entry, button);
    else deleteFromMarker(entry);
  },
});
function deleteFromMarker(entry) {
  sidebar.open(); // so the "Note deleted" notice and its Undo can be seen
  removeNote(entry);
}

// Deleting from a marker asks first, unless turned off (here or in Settings).
const deleteTip = $("deleteTip");
let deleteTarget = null; // { entry, button }
function askBeforeDeleting(entry, button) {
  deleteTarget = { entry, button };
  $("deleteTipNever").checked = false;
  deleteTip.hidden = false;
  placeTip(deleteTip, button.getBoundingClientRect());
  $("deleteTipNo").focus();
}
function hideDeleteTip() {
  deleteTip.hidden = true;
  deleteTarget = null;
}
$("deleteTipNo").addEventListener("click", hideDeleteTip);
$("deleteTipYes").addEventListener("click", () => {
  const target = deleteTarget;
  hideDeleteTip();
  if (!target) return;
  if ($("deleteTipNever").checked) setConfirmDelete(false);
  deleteFromMarker(target.entry);
});
// The marker moves with the page, so the question goes away rather than float off.
container.addEventListener("scroll", () => { if (!deleteTip.hidden) hideDeleteTip(); });
document.addEventListener("pointerdown", (e) => {
  if (!deleteTip.hidden && !deleteTip.contains(e.target)) hideDeleteTip();
}, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !deleteTip.hidden) hideDeleteTip(); });

// A pop-up (.tip) just below something on screen, its arrow pointing at it.
function placeTip(tip, anchor) {
  const width = tip.offsetWidth;
  const centre = anchor.left + anchor.width / 2;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, centre - width / 2));
  tip.style.top = anchor.bottom + 10 + "px";
  tip.style.left = left + "px";
  tip.style.setProperty("--arrow-x", centre - left + "px");
}

const shortDate = (ms) => {
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-GB", sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
};
const markerOf = (note) => ({ id: note.id, anchor: note.selection.anchor, label: quoteOf(note.selection) });

let storageWarned = false;
function storageProblem() {
  if (storageWarned) return;
  storageWarned = true;
  sidebar.notice(
    `This browser is not letting ${APP_NAME} save notes, so explanations will not come back when you reopen ` +
    "this PDF. Private browsing can cause this.",
  );
}

function refreshExport() {
  $("exportNotes").hidden = ![...entries.values()].some((e) => e.note);
}

// A card for a saved note.
function restoreCard(note, { atEnd = true } = {}) {
  const selection = note.selection;
  const entry = {
    selection, mode: note.mode, answer: note.answer, deep: note.deep, deepNote: note.deepNote || "",
    note, card: null, image: null, // the picture is taken again only if it is needed
  };
  entry.card = sidebar.addCard({
    quote: quoteOf(selection),
    page: selection.firstPage,
    tag: modeLabel(note.mode),
    when: shortDate(note.updatedAt || note.createdAt),
    onJump: () => viewer.showPassage(selection.anchor),
    atEnd,
  });
  if (note.thumb) entry.card.setThumb(note.thumb);
  entry.card.setText(note.answer);
  entry.card.setStatus(entry.deepNote);
  entry.card.setActions(cardActions(entry));
  entries.set(note.id, entry);
  return entry;
}

async function restoreNotes() {
  const mine = doc;
  if (!doc.id) { storageProblem(); return; }
  let list;
  try { list = await notesFor(doc.id); } catch { storageProblem(); return; }
  if (doc !== mine) return;
  list.sort((a, b) => b.createdAt - a.createdAt); // newest at the top, as in a session
  for (const note of list) restoreCard(note);
  markers.set(list.map(markerOf));
  refreshExport();
}

// A small picture of a boxed region, kept with its note.
async function thumbOf(entry) {
  if (!entry.selection.box) return null;
  const img = await entry.image;
  if (!img) return null;
  const picture = new Image();
  picture.src = img.dataUrl;
  await picture.decode().catch(() => {});
  const scale = Math.min(1, 480 / Math.max(picture.naturalWidth || 1, picture.naturalHeight || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
  canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

// Save (or update) the note behind a card once it has an answer.
let askedToKeep = false;
async function persistNote(entry, { provider, model, requestKey }) {
  if (!doc.id) { storageProblem(); return; }
  const now = Date.now();
  const { text, firstPage, lastPage, anchor, region, box } = entry.selection;
  const note = entry.note
    ? { ...entry.note }
    : {
        id: newId(), docId: doc.id, docName: doc.name, createdAt: now,
        selection: { text, firstPage, lastPage, anchor, region, box },
        mode: entry.mode, requestKey, thumb: await thumbOf(entry),
      };
  Object.assign(note, { mode: entry.mode, requestKey, answer: entry.answer, deep: entry.deep, deepNote: entry.deepNote, provider, model, updatedAt: now });
  try {
    await saveNote(note);
  } catch {
    storageProblem();
    return;
  }
  if (!askedToKeep) { askedToKeep = true; askToKeep(); }
  entry.note = note;
  entries.set(note.id, entry);
  entry.card.setWhen(shortDate(now));
  markers.add(markerOf(note));
  refreshExport();
}

async function removeNote(entry) {
  const note = entry.note;
  entry.card.remove();
  entries.delete(note.id);
  markers.remove(note.id);
  refreshExport();
  const removed = deleteNote(note.id).catch(() => { /* it may come back on reopening */ });
  sidebar.notice("Note deleted.", {
    label: "Undo",
    run: async () => {
      await removed; // the deletion finishes before the note is put back
      try { await saveNote(note); } catch { storageProblem(); }
      restoreCard(note, { atEnd: false });
      markers.add(markerOf(note));
      refreshExport();
    },
  });
}

$("exportNotes").addEventListener("click", () => {
  const list = [...entries.values()].map((e) => e.note).filter(Boolean);
  if (!list.length) return;
  const base = doc.name.replace(/\.pdf$/i, "") || "Document";
  download(`${base} - notes.md`, notesToMarkdown(doc.name, list, modeLabel));
});

// Privacy > "Delete all saved notes and answers": two clicks, the second confirms.
let deleteArmed = null;
const deleteBtn = $("deleteSaved");
const deleteLabel = deleteBtn.textContent;
const disarm = () => { clearTimeout(deleteArmed); deleteArmed = null; deleteBtn.textContent = deleteLabel; };
deleteBtn.addEventListener("click", async () => {
  if (!deleteArmed) {
    const n = await countNotes().catch(() => 0);
    deleteBtn.textContent = `Click again to delete ${n} note${n === 1 ? "" : "s"} and all saved answers`;
    $("deleteSavedStatus").textContent = "";
    deleteArmed = setTimeout(disarm, 8000);
    return;
  }
  disarm();
  try {
    await deleteEverything();
  } catch {
    $("deleteSavedStatus").textContent = `This browser would not let ${APP_NAME} delete them.`;
    return;
  }
  for (const entry of entries.values()) entry.card.remove();
  entries.clear();
  markers.set([]);
  refreshExport();
  $("deleteSavedStatus").textContent = `Deleted. Nothing saved by ${APP_NAME} remains in this browser except your settings and keys.`;
});
$("privacyDialog").addEventListener("close", () => { disarm(); $("deleteSavedStatus").textContent = ""; });

// ---- opening a PDF -------------------------------------------------------

async function openFile(file) {
  const errorEl = viewer.hasDocument() ? $("toolbarError") : $("openError");
  $("toolbarError").hidden = true;
  $("openError").hidden = true;
  const looksLikePdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  try {
    if (!looksLikePdf) throw new Error("That file isn't a PDF. Choose a file ending in .pdf.");
    const bytes = await file.arrayBuffer();
    const id = await fileDigest(bytes).catch(() => null); // before PDF.js takes the bytes
    await viewer.open(bytes);
    cancelActive();
    sidebar.clearPending();
    sidebar.notice("");
    sidebar.clearCards();
    entries.clear();
    markers.set([]);
    lastKey = null;
    latest = null;
    doc = { id, name: file.name };
    refreshExport();
    restoreNotes();
    startReading();
    $("emptyState").hidden = true;
    $("docControls").hidden = false;
    document.title = file.name + " – " + APP_NAME;
    container.focus();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  }
}

// Read the new document's text in the background and index it.
let docText = null;
let longNoteShown = false;
const SCAN_CHECK_PAGES = 3; // judged on the first pages, so the tip shows straight away
function startReading() {
  docText?.stop();
  hideScanTip();
  const mine = (docText = createDocText(viewer));
  longNoteShown = false;
  const pages = Math.min(SCAN_CHECK_PAGES, mine.total);
  mine.ensureThrough(pages).then(() => {
    if (docText === mine && mine.pageEnd(pages) < 30 * pages) showScanTip();
  });
}

// ---- tip for scans: a small pop-up pointing at "Draw a box" ----
const scanTip = $("scanTip");
function placeScanTip() {
  if (!scanTip.hidden) placeTip(scanTip, $("boxToggle").getBoundingClientRect());
}
function showScanTip() {
  scanTip.hidden = false;
  placeScanTip();
}
function hideScanTip() { scanTip.hidden = true; }
window.addEventListener("resize", placeScanTip);
$("scanTipClose").addEventListener("click", hideScanTip);
$("scanTipBox").addEventListener("click", () => { hideScanTip(); boxSelect.setActive(true); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideScanTip(); });

// The document index can be inspected from the browser console.
window.marginDebug = { doc: () => docText, docId: () => doc.id, notes: () => [...entries.values()].map((e) => e.note).filter(Boolean) };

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
modeSelect.addEventListener("change", () => {
  setMode(modeSelect.value);
  if (redoOnModeChange()) redoLatest(modeSelect.value);
});
const modeLabel = (id) => MODES.find((m) => m.id === id)?.label || "";

const boxSelect = createBoxSelect(container, {
  onChange: (on) => $("boxToggle").setAttribute("aria-pressed", String(on)),
  onBox: ({ page, region, text }) => {
    lastKey = null;
    handle({ text, firstPage: page, lastPage: page, anchor: { page, marks: [region] }, region, box: true });
  },
});
$("boxToggle").addEventListener("click", () => { hideScanTip(); boxSelect.setActive(!boxSelect.isActive()); });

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

document.addEventListener("pointerdown", (e) => {
  pointerDown = true;
  // A new drag on the PDF is a new highlight, even of the same lines (for
  // example after changing "Explain as"). Clicks elsewhere are not.
  if (viewerEl.contains(e.target) && !e.target.closest(".note-mark")) lastKey = null;
}, true);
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

// A finished highlight or box: start at once, or wait for a click on "Explain"
// (or on one of the kinds, when the kind is chosen after each highlight).
function handle(selection) {
  const words = selection.text ? selection.text.split(" ").length : 0;
  if (chooseModeAfter()) {
    sidebar.open();
    const preferred = currentMode();
    sidebar.setPending(quoteOf(selection), MODES.map((m) => ({
      label: m.label, primary: m.id === preferred, run: () => startCard(selection, m.id),
    })));
  } else if (isAutoExplain() && (selection.box || words >= MIN_WORDS)) {
    startCard(selection);
  } else {
    sidebar.open();
    sidebar.setPending(quoteOf(selection), () => startCard(selection));
  }
}

const quoteOf = (selection) =>
  selection.text ? shorten(selection.text, QUOTE_CHARS) : `Boxed region on page ${selection.firstPage}`;

let latest = null; // the most recent card started in this visit, for redoLatest

function startCard(selection, mode = currentMode()) {
  sidebar.clearPending();
  sidebar.open();
  const entry = { selection, mode, answer: "", deep: false, card: null, note: null };
  latest = entry;
  showKind(mode);
  // The picture is taken once, now, and reused by "Think harder" and retries.
  entry.image = takePicture(selection);
  entry.card = sidebar.addCard({
    quote: quoteOf(selection),
    page: selection.firstPage,
    tag: modeLabel(mode),
    onJump: () => viewer.showPassage(selection.anchor),
  });
  if (selection.box) entry.image.then((img) => img && entry.card.setThumb(img.dataUrl));
  ask(entry, false);
}

// With the redo setting on, "Explain as" shows the kind of the most recent
// card, so choosing any other kind is a change (a card made from the buttons
// after a highlight may be of another kind than the toolbar showed).
function showKind(mode) {
  if (!redoOnModeChange() || modeSelect.value === mode) return;
  modeSelect.value = mode;
  setMode(mode);
}

// "Explain as" was changed: ask the most recent explanation again in the new
// kind, in place, and offer to undo (the change may have been meant for the
// next highlight only).
async function redoLatest(mode) {
  const entry = latest;
  if (!entry || !entry.card.el.isConnected || entry.mode === mode) return;
  if (!entry.answer) {
    // Still waiting for its first answer (or it failed): start it over in the new kind.
    if (active) cancelActive(); // removes a card that has no answer yet
    if (entry.card.el.isConnected) entry.card.remove();
    startCard(entry.selection, mode);
    return;
  }
  redo(entry, mode);
}

// Ask a card again in another kind, in place (from the toolbar, or the card's
// own "Explain as"). Once the new answer is in, the card offers a way back.
async function redo(entry, mode) {
  if (entry.mode === mode) return;
  const before = { mode: entry.mode, answer: entry.answer, deep: entry.deep, deepNote: entry.deepNote, note: entry.note && { ...entry.note } };
  await ask(entry, false, mode);
  if (entry.mode !== mode || !entry.card.el.isConnected) return; // failed or cancelled
  if (latest === entry) showKind(mode);
  entry.back = before;
  entry.card.setActions(cardActions(entry));
}

async function goBack(entry) {
  const before = entry.back;
  if (!before || !entry.card.el.isConnected) return;
  if (active) cancelActive();
  Object.assign(entry, before, { back: null });
  entry.card.setTag(modeLabel(before.mode));
  if (latest === entry) showKind(before.mode);
  entry.card.setText(before.answer);
  entry.card.setStatus(before.deepNote);
  entry.card.setActions(cardActions(entry));
  if (before.note) {
    try { await saveNote(before.note); } catch { storageProblem(); }
  }
}

// The picture sent with a highlight (always for a drawn box).
const takePicture = (selection) =>
  selection.region && (selection.box || testing.sendPicture())
    ? viewer.captureRegion(selection.anchor.page, selection.region).catch(() => null)
    : Promise.resolve(null);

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
  if (entry.answer) {
    list.push({ label: "Explain as", choices: MODES, value: entry.mode, onChoose: (mode) => redo(entry, mode) });
  }
  if (entry.back) list.push({ label: `Back to “${modeLabel(entry.back.mode)}”`, run: () => goBack(entry) });
  if (!entry.deep && entry.answer) list.push({ label: "Think harder (slower)", run: () => ask(entry, true) });
  if (entry.note) list.push({ label: "Delete note", run: () => removeNote(entry) });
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
async function prepare(entry, mode = entry.mode) {
  const { selection } = entry;
  const option = modelChoice();
  if (!entry.image) entry.image = takePicture(selection); // a restored note takes it only when asked again
  const image = option.image === false ? null : await entry.image;
  const budgets = [testing.budget(), option.contextChars].filter(Boolean);
  const converting = mode === "latex"; // a transcription needs no surrounding text
  const context = await buildContext(docText, {
    page: selection.firstPage,
    linesText: selection.text,
    yTop: selection.region ? selection.region.y : undefined,
    yBottom: selection.region ? selection.region.y + selection.region.h : undefined,
    boxed: selection.box,
    scope: converting ? "off" : testing.contextScope(),
    budget: budgets.length ? Math.min(...budgets) : undefined,
  });
  // A box on a page with little selectable text (handwritten notes, a scan):
  // the surroundings are only in the picture, so the whole page goes too.
  const page = selection.firstPage;
  const sparse = docText && docText.pageEnd(page) - docText.pageStart(page) < SPARSE_PAGE_CHARS;
  let pageImage = null;
  if (selection.box && image && sparse && !converting && testing.contextScope() === "auto") {
    entry.pageImage ||= viewer.capturePage(page, selection.region).catch(() => null);
    pageImage = await entry.pageImage;
  }
  const { system, user, parts, stable } = buildRequest({
    mode,
    reader: readerLevel(),
    lines: selection.text,
    pieces: context.pieces,
    cited: context.cited,
    hasImage: !!image,
    boxed: !!selection.box,
    after: context.after,
    hasPageImage: !!pageImage,
  });
  const sent = [
    `${(system.length + user.length).toLocaleString("en")} characters sent`,
    `context ${context.kind} (${context.earlier.length.toLocaleString("en")} characters, ${context.cited.length} cited results)`,
    image ? `image ${image.width}×${image.height}, ${Math.round(image.base64.length * 0.75 / 1024)} kB` : "no image",
    ...(pageImage ? [`page image ${pageImage.width}×${pageImage.height}`] : []),
    ...(context.after ? [`${context.after.length.toLocaleString("en")} characters after the box`] : []),
    `lines placed by ${context.found === "none" ? "nothing (whole page sent)" : context.found}`,
    `mode ${mode}`,
  ];
  return { system, user, parts, stable, image, pageImage, context, sent, option };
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
    const { system, user, parts, stable, image, pageImage, sent, option } = await prepare(entry);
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
      request: { system, user, parts, stable, image, pageImage },
      footer: ["", "=== What was sent (same for every model) ===", sentText({
        provider: provider.name, model: "each of the above", summary: sent.join(" · "), system, user,
        image: image ? `${image.width}×${image.height} JPEG` : "",
      })],
      header: [
        `${APP_NAME} model comparison · app ${window.MARGIN_VERSION} · ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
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
// mode: the kind of explanation; another kind than the card's asks it again in
// that kind, and the card changes kind only once the new answer has arrived.
async function ask(entry, deep, mode = entry.mode) {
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
  const switchProvider = { label: "Choose another model or provider", run: () => settings.open("switch") };
  const retry = { label: "Try again", primary: true, run: () => ask(entry, deep, mode) };
  // Every failed card can be got rid of: a saved note is deleted, an unsaved card just removed.
  const discard = entry.note
    ? { label: "Delete note", run: () => removeNote(entry) }
    : { label: "Remove", run: () => card.remove() };

  if (provider.needsKey && !key) {
    const message = `To get explanations, add your ${provider.free ? "free " : ""}${provider.name} key in Settings.`;
    if (previous) card.setStatus(message); else card.setMessage(message);
    card.setActions([{ ...openSettings, primary: true }, { ...retry, primary: false }, discard]);
    return;
  }
  const option = modelChoice();
  if (!selection.text && option.image === false) {
    card.setMessage(
      `The model in use (${option.label}) cannot read pictures, so it cannot explain a boxed region with no text. ` +
      "Choose a model that reads pictures, or another provider, in Settings.",
    );
    card.setActions([{ ...switchProvider, primary: true }, { ...retry, primary: false }, discard]);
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
    const { system, user, parts, stable, image, pageImage, context, sent } = await prepare(entry, mode);
    if (ctrl.signal.aborted) return;
    entry.lastSent = {
      provider: provider.name,
      model: deep ? provider.deepLabel : option.label,
      summary: sent.join(" · "),
      system, user,
      image: image ? `${image.width}×${image.height} JPEG` + (pageImage ? `, and the whole page ${pageImage.width}×${pageImage.height}` : "") : "",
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
      provider.explain({ system, user, parts, stable, image, pageImage, key, deep: mode, variant: option.id, signal, onText });

    // The identity of this exact request. A picture is part of it only for a
    // drawn box; with highlighted text the picture just shows the same lines.
    const region = selection.box && selection.region
      ? [selection.firstPage, ...["x", "y", "w", "h"].map((k) => Math.round(selection.region[k] * 1000))]
      : null;
    const requestKey = await textDigest(JSON.stringify({
      provider: provider.id, model: deep ? "think-harder" : option.id, system, user, region,
    })).catch(() => null);
    if (ctrl.signal.aborted) return;

    // Already explained in this document, in exactly the same way: show that note instead.
    if (!deep && !entry.note && requestKey) {
      const twin = [...entries.values()].find((e) => e !== entry && e.note?.requestKey === requestKey);
      if (twin) {
        card.remove();
        twin.card.reveal();
        return;
      }
    }

    // Asked before (here or in another visit): reuse the saved answer, send nothing.
    const saved = requestKey ? await savedAnswer(requestKey).catch(() => null) : null;
    if (ctrl.signal.aborted) return;

    let result;
    let deepNote = "Deeper answer";
    if (saved) {
      firstAt = performance.now();
      result = { text: saved.text, model: saved.model, thinking: saved.thinking, savedAt: saved.savedAt, streamed: true };
      deepNote = saved.deepNote || deepNote;
    } else if (!deep) {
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
    entry.mode = mode;
    entry.back = null; // a new answer; redo() offers the way back when it asked for it
    card.setTag(modeLabel(mode));
    entry.deep = deep;
    entry.deepNote = deep ? deepNote : "";
    card.setText(result.text);
    card.setStatus(entry.deepNote);
    if (testing.showTiming()) {
      card.setTiming([
        ...(saved ? [`From saved answers (first asked ${shortDate(saved.savedAt)}); nothing was sent`] : []),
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
    if (requestKey && !saved) {
      saveAnswer(requestKey, { text: result.text, model: result.model, thinking: result.thinking, provider: provider.id, deepNote: entry.deepNote }).catch(() => {});
    }
    // Save the note, then show the card's actions once, so "Delete note" is there from the start.
    // "Think harder" keeps the note's key, so the same highlight is still recognised as a twin.
    await persistNote(entry, { provider: provider.name, model: result.model, requestKey: deep ? entry.note?.requestKey || requestKey : requestKey });
    card.setActions(cardActions(entry));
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
    actions.push(discard);
    card.setActions(actions);
  } finally {
    clearInterval(ticker);
    if (active?.ctrl === ctrl) active = null;
  }
}

// Everything is wired up (tests wait for this).
document.documentElement.dataset.ready = "1";
