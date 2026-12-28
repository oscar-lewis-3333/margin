// Wires the page together: opening a PDF, the toolbar, and highlight -> explanation card.
import { createViewer, pageInnerBox } from "./viewer.js";
import { createSidebar, mac, narrow, openOnKeys } from "./sidebar.js";
import { saveTyped } from "./ownnote.js";
import { createBoxSelect } from "./boxselect.js";
import { createThumbs } from "./thumbs.js";
import { readPages, waitingForLimit, labelled, CannotRead } from "./reading.js";
import { createDocText } from "./doctext.js";
import { buildContext } from "./context.js";
import { buildRequest, dropBoxMark, styleUsed, SUMMARY_LENGTHS, DEFAULT_SUMMARY_LENGTH, SUMMARY_TYPES, DEFAULT_SUMMARY_TYPE, summaryFit, summaryStep, summaryLengthsFor, SUMMARY_OWN_CHARS, ownLimitNote, tidyOwn, stripRung, asksForHint, asksForSolution, hintBody, HINT_RUNGS, chatBudget, chatTurns, splitTitle, nameRequest, cleanName, MODES, ALL_KINDS, CODE_LANGUAGES, codeKind, codeLabel, kindLang, kindLabel, countWords } from "./prompt.js";
import { getProvider, isMock } from "./providers/index.js";
import { testing } from "./testing.js";
import { runCompare, copyText } from "./compare.js";
import { tidyReply } from "./math.js";
import { panelTools, splitKinds, tuckAway } from "./calm.js";
import { APP_NAME } from "./name.js";
import { initWelcome } from "./welcome.js";
import { jobs, takeTurn, orStopped, stopJob, dropJobs } from "./jobs.js";
import { migrate, orderOf, kindFrom, contentOf, kindOf, sameSummary } from "./notemodel.js";
import { parseCards, finishedCards, remadeCards, cardId, studied, studyWith, marksOf, withMarks } from "./cards.js";
import { createReview } from "./review.js";
import { createBulkCards } from "./bulkcards.js";
import { shortDate, seconds, picturesSent, keepPartial, statusOf, hasBareMaths, CHAT_CUT_OFF } from "./replyutil.js";
import { solutionShown, unlocked, asTalk, inTags, HIDDEN_SOLUTION } from "./hintstate.js";
import { askStrong } from "./strong.js";
import { createHints } from "./hints.js";
import { createPersistence } from "./persistence.js";
import { createSampleGuide } from "./sampleguide.js";
import { same, earned, createMarkers, notesToMarkdown, download } from "./notes.js";
import { notesFor, tallyFor, deleteNote, countNotes, savedAnswer, saveAnswer, deleteEverything, watchDeletions, whenFull, fileDigest, textDigest } from "./store.js";
import * as recent from "./recent.js";
import { createRecentView, titleOf, askAgainWords } from "./recentview.js";
import { documentId, isSample } from "./sample.js";
import { friendlyMessage, suggestsSwitch } from "./providers/errors.js";
import {
  initSettings, loadKey, modelChoice, deepChoice, isAutoExplain, readerLevel, currentMode, setMode,
  chooseModeAfter, chooseLengthAfter, confirmDelete, setConfirmDelete, pictureOverPdf, answerLanguage, codeLanguageChoice, teachingStyle, summaryLength, summaryType, summaryOwn,
} from "./settings.js";

const $ = (id) => document.getElementById(id);
const container = $("viewerContainer");
const viewerEl = $("viewer");

// Development switches (timing, model, picture, earlier text) live in
// Settings > Testing; see testing.js.

const SETTLE_MS = 500; // how long a selection must stay unchanged
const MIN_WORDS = 3;   // shorter highlights wait for a click on "Explain"
const QUOTE_CHARS = 140;
const SUMMARY_CONTEXT_CHARS = 3000; // a summary needs earlier text only for who and what is meant
const NAME_FROM_CHARS = 3000; // a box can hold a whole document; a name needs only its start
const SPARSE_PAGE_CHARS = 400; // a page with less selectable text than this is treated as a scan or handwriting
const STOP_AFTER_MS = 10000;   // an ordinary answer takes about 6 s: past this it may be stuck, so Stop is offered
const KEEP_MS = 2000; // the longest a PDF waits to open while words typed on the one before it are saved
const NAME_TIMEOUT_MS = 30000; // a note's name is asked unseen, and must not hold up the requests behind it

const settings = initSettings({ onLanguage: () => refreshLabels(), onTiming: () => refreshActions(), onChoices: () => showTools() });

// The kinds offered, with "Test it in ..." in the code language now chosen.
const kindsNow = () => MODES.map((m) => (m.id === "python"
  ? { id: codeKind(codeLanguageChoice()), label: codeLabel(codeLanguageChoice()) }
  : m));
// The kind asked first for new highlights (stored as "python" for any code language).
function firstMode() {
  const mode = currentMode();
  return mode === "python" ? codeKind(codeLanguageChoice()) : mode;
}
const labelOf = (entry, mode) => kindLabel(mode);
// The code language changed: the toolbar and the note menus offer the new one.
function refreshLabels() {
  const option = [...$("modeSelect").options].find((o) => kindLang(o.value));
  if (option) Object.assign(option, { value: codeKind(codeLanguageChoice()), textContent: codeLabel(codeLanguageChoice()) });
  $("modeSelect").value = firstMode();
  for (const entry of entries.values()) entry.card.setActions(noteActions(entry));
}
// The pickers at the top of the panel: only those that do something for the next highlight.
function showTools() {
  const show = panelTools({ chooseKind: chooseModeAfter(), chooseSummary: chooseLengthAfter(), kind: currentMode() });
  $("toolKind").hidden = !show.kind;
  $("toolLength").hidden = $("toolType").hidden = !show.summary;
  $("toolCode").hidden = !show.code;
}
// The buttons under answers already on show.
function refreshActions() {
  for (const entry of entries.values()) refreshButtons(entry);
}
function refreshButtons(entry, only = () => true) {
  for (const [mode, k] of Object.entries(entry.kinds)) {
    if (k.answer && !k.busy && only(mode)) entry.card.section(mode)?.setActions(kindActions(entry, mode));
  }
}
// Each "Test it in another language" menu lists the languages the note lacks.
const refreshMenus = (entry) => refreshButtons(entry, (mode) => !!kindLang(mode));
const sidebar = createSidebar();
$("mockBadge").hidden = !isMock;

const viewer = createViewer(container, {
  onScale: (scale) => { $("zoomLevel").textContent = Math.round(scale * 100) + "%"; },
  onPage: (n, total) => {
    $("pageInfo").textContent = `Page ${n} of ${total}`;
    thumbs.setCurrent(n);
  },
  onPageDrawn: (n) => markers.placeOn(n),
  onPlace: (at) => {
    here = at;
    clearTimeout(placeTimer);
    placeTimer = setTimeout(keepPlace, 1000);
  },
});

// Where the reader is in the open PDF, to come back to (recent.js). Kept once they stop, and when the page may be going.
let here = null; // not kept yet
let placeTimer = 0;
function keepPlace() {
  clearTimeout(placeTimer);
  if (here) recent.moved(doc.id, here);
  here = null;
}
document.addEventListener("visibilitychange", () => { if (document.hidden) keepPlace(); });
window.addEventListener("pagehide", keepPlace);

// ---- saved notes ---------------------------------------------------------
// Every finished explanation is saved as a note in this browser (store.js),
// tied to the document by a digest of the file's bytes. Reopening the same PDF
// brings its notes back as cards, with a marker beside each passage.

let doc = { id: null, name: "" }; // the open document
const entries = new Map();          // note id -> the card's entry
const onShow = new Set();           // every entry with a card, saved or not
const typedInto = new Set();        // entries given the reader's own words since this PDF opened
let era = 0;                        // counts "Delete all": what began in an earlier era saves and sends nothing
// Its work began before "Delete all", or another PDF has been opened since: it shows nothing
// (and sends nothing). A save already asked for still completes (writeNote).
const forgotten = (entry) => entry.era !== era || entry.doc !== doc;
const markers = createMarkers(container, {
  onOpen: (id) => entries.get(id)?.card.reveal(),
  onDelete: (id, button) => {
    const entry = entries.get(id);
    if (!entry) return;
    confirmThenDelete(entry, button);
  },
});
// button: what the question points at (the marker's red circle, or the note's Delete button).
function confirmThenDelete(entry, button) {
  confirmThen(button, `Are you sure you want to delete “${nameOf(entry)}”?`, "Delete note", () => deleteNow(entry));
}
const nameOf = (entry) => entry.title || shorten(quoteOf(entry.selection), 60);
function deleteNow(entry) {
  if (entry.removed) return; // another tab deleted it while this asked
  sidebar.open(); // so the "Deleted" notice and its Undo can be seen
  removeNote(entry);
}

// Deleting (a note, or one explanation in it) asks first, unless turned off
// with the switch in the question or in Settings. Every deletion can be undone.
const deleteTip = $("deleteTip");
let deleteTarget = null; // what to run on "Delete"
let deleteFrom = null; // the button that asked, which has the focus again if nothing is deleted
function confirmThen(button, question, yesLabel, run) {
  if (!confirmDelete()) { run(); return; }
  deleteTarget = run;
  deleteFrom = button;
  $("deleteTipName").textContent = question;
  $("deleteTipYes").textContent = yesLabel;
  $("deleteTipAsk").checked = true;
  deleteTip.hidden = false;
  placeTip(deleteTip, button.getBoundingClientRect());
  $("deleteTipNo").focus();
}
function hideDeleteTip() {
  deleteTip.hidden = true;
  deleteTarget = null;
}
function cancelDelete() {
  hideDeleteTip();
  // A marker's red button is there only while its marker is pointed at or has the focus.
  const marker = deleteFrom?.closest?.(".note-mark")?.querySelector("button");
  (marker || deleteFrom)?.focus({ preventScroll: true });
}
$("deleteTipNo").addEventListener("click", cancelDelete);
// The switch takes effect at once, whichever button is pressed.
$("deleteTipAsk").addEventListener("change", (e) => setConfirmDelete(e.target.checked));
$("deleteTipYes").addEventListener("click", () => {
  const run = deleteTarget;
  hideDeleteTip();
  run?.();
});
// The marker moves with the page, so the question goes away rather than float off.
container.addEventListener("scroll", () => { if (!deleteTip.hidden) hideDeleteTip(); });
$("sidebar").addEventListener("scroll", () => { if (!deleteTip.hidden) hideDeleteTip(); });
document.addEventListener("pointerdown", (e) => {
  if (!deleteTip.hidden && !deleteTip.contains(e.target)) hideDeleteTip();
}, true);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || deleteTip.hidden) return;
  e.preventDefault(); // one thing per press: a waiting highlight stays
  cancelDelete();
});

// A pop-up (.tip) just below something on screen (above it when there is no
// room below, as at the foot of a chat), its arrow pointing at it.
function placeTip(tip, anchor) {
  const width = tip.offsetWidth;
  const centre = anchor.left + anchor.width / 2;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, centre - width / 2));
  const height = tip.offsetHeight;
  const below = anchor.bottom + 10;
  const above = anchor.top - 10 - height;
  const flip = below + height > window.innerHeight && above >= 8;
  tip.classList.toggle("above", flip);
  // Always on the screen, though what it is about may have been scrolled off it (Ctrl+X on a long note).
  const wanted = flip ? above : below;
  const top = Math.max(8, Math.min(window.innerHeight - height - 8, wanted));
  tip.classList.toggle("adrift", top !== wanted);
  tip.style.top = top + "px";
  tip.style.left = left + "px";
  tip.style.setProperty("--arrow-x", centre - left + "px");
}

const markerOf = (note) => ({ id: note.id, anchor: note.selection.anchor, label: note.title || quoteOf(note.selection) });

let storageWarned = false; // once for each PDF
function storageProblem() {
  refreshExport(); // what is on show can still be saved to a file
  if (storageWarned) return;
  storageWarned = true;
  sidebar.notice(
    `This browser is not letting ${APP_NAME} save notes, so explanations will not come back when you reopen ` +
    "this PDF. Private browsing can cause this.",
  );
}

// Called whenever the saved notes change, so the Review and Saved tabs follow them too.
function refreshExport() {
  $("exportNotes").hidden = ![...onShow].some(exportable);
  for (const entry of entries.values()) placeNote(entry);
  sidebar.setTabs({ review: review.refresh(), saved: savedDeck.refresh() });
}

// Whether a note is listed in Notes: what has been made into cards is in Review or Saved instead.
function placeNote(entry) {
  const k = entry.kinds.cards;
  const made = !!k?.answer && !k.busy && finishedCards(k).length > 0;
  // Not from under the reader's hands: once they leave its box.
  if (made && typingIn(entry.card.el)) {
    entry.card.el.addEventListener("focusout", () => setTimeout(() => placeNote(entry)), { once: true });
    return;
  }
  entry.card.place({ made, deckOnly: !!entry.selection.section });
}
// Whether the reader is typing in this part of the page: the panel must not change tab under them.
function typingIn(part) {
  const at = document.activeElement;
  return !!at && part.contains(at) && (at.isContentEditable || at.matches("input, textarea"));
}
// To a note's cards, from its marker on the page or from just having made them.
function showInDeck(entry) {
  for (const [deck, tab] of [[review, "review"], [savedDeck, "saved"]]) {
    if (!deck.show(entry)) continue;
    sidebar.showTab(tab);
    sidebar.open();
    return;
  }
  // None of them is in a round: the tab where they can be brought back, and how.
  const got = deckCards(true).cards.some((c) => c.entry === entry);
  const k = entry.kinds.cards;
  if (!got && !k?.out?.length) {
    if (k?.cutOff && !k.busy) sidebar.notice("The reply was cut off before its first card was finished.", { label: "Try again", run: () => remakeCards(entry) });
    return;
  }
  sidebar.showTab(got ? "saved" : "review");
  sidebar.open();
  sidebar.notice(got ? "You got every card made from here. Press Restart to go through them again."
    : "The cards made from here were removed. Press Bring them back to have them again.");
}
// Cards just made: shown at once, unless the reader is typing in the panel.
function cardsArrived(entry) {
  if (!typingIn($("sidebar"))) { showInDeck(entry); return; }
  sidebar.notice("Your new cards are in Review.", { label: "Show them", run: () => showInDeck(entry) });
}
// Cards whose reply was cut off, asked for again: the ones the reader has saved or changed stay (remadeCards).
async function remakeCards(entry) {
  const asked = ask(entry, "cards");
  refreshExport(); // the deck says it is on its way
  await asked;
  refreshExport();
}
// What the deck says under a card whose reply was cut off.
function cutNote(k) {
  if (!k.cutOff) return null;
  if (k.busy) return { text: "Making these cards again…", label: "Stop" };
  return { text: k.failure || "The reply these cards came from was cut off, so some are missing.", label: "Try again" };
}
function onCut({ entry }) {
  const job = [...jobs].find((j) => j.entry === entry && j.mode === "cards");
  if (job) { stopJob(job); refreshExport(); }
  else remakeCards(entry);
}

// The cards of every note, in page order: the saved ones, or the new ones waiting in Review.
// A card is new while its question is in `fresh`, and removed once it is in `out`.
function deckCards(saved) {
  const cards = [];
  let notes = 0;
  let removed = 0;
  for (const entry of [...entries.values()].sort((a, b) => orderOf(a.selection) - orderOf(b.selection))) {
    const k = entry.kinds.cards;
    if (!k?.answer || entry.removed) continue;
    let used = 0;
    for (const written of finishedCards(k)) {
      const card = studied(written, k.study); // as the reader has left it
      if (k.out?.includes(card.id)) { if (!saved) removed++; continue; }
      if (!!k.fresh?.includes(card.id) === saved) continue;
      if (!saved) card.got = card.again = false; // in Review it is new, whatever was marked while it was saved
      const { firstPage, lastPage, section } = entry.selection;
      const page = section && lastPage > firstPage ? `${firstPage}–${lastPage}` : firstPage;
      cards.push({ ...card, key: `${entry.note.id}\n${card.id}`, page, entry, cut: cutNote(k) });
      used++;
    }
    if (used) notes++;
  }
  return { cards, notes, removed };
}
// Which cards are new or removed is kept with the note; the note itself still shows them all.
function setMarks(entry, marks) {
  Object.assign(kindOf(entry, "cards"), marks);
  persistNote(entry);
  refreshExport();
}
const stillThere = (entry) => !forgotten(entry) && !entry.removed;
// On a narrow screen the panel lies over the page, so it goes first.
function showLines({ page, firstPage, anchor, box, parts }) {
  if (narrow()) { sidebar.close(); viewer.focus(); }
  if (page) viewer.goToPage(firstPage);
  else viewer.showPassage(anchor, box ? parts : []);
}
const showCard = ({ entry }) => showLines(entry.selection);
const freshOf = (entry) => kindOf(entry, "cards").fresh || [];
// The reader's wording, note and Got it / Again for one card.
const change = ({ entry, id }, changes) => setMarks(entry, { study: studyWith(kindOf(entry, "cards").study, id, changes) });
// Only wording that differs from what was written is kept; an emptied question or answer goes back to it.
const editCard = (card, { q, a, hint }) =>
  change(card, { q: q === card.orig.q ? "" : q, a: a === card.orig.a ? "" : a, hint });
// Back in Review a card is new: a mark made since goes.
function backToReview(entry, ids) {
  let study = kindOf(entry, "cards").study || {};
  for (const id of ids) if (study[id]?.mark) study = studyWith(study, id, { mark: "" });
  setMarks(entry, { fresh: [...new Set([...freshOf(entry), ...ids])], study });
}
const markNew = (entry, q, isNew) =>
  (isNew ? backToReview(entry, [q]) : setMarks(entry, { fresh: freshOf(entry).filter((x) => x !== q) }));
const undoNotice = (text, tab, { entry, id }, undo) =>
  sidebar.notice(text, { label: "Undo", run: () => {
    if (!stillThere(entry)) return;
    undo();
    sidebar.showTab(tab);
    (tab === "saved" ? savedDeck : review).show(entry, id);
  } });
const review = createReview({
  root: $("review"),
  read: () => deckCards(false),
  onShow: showCard,
  onEdit: editCard,
  onCut,
  onMove: (card) => {
    markNew(card.entry, card.id, false);
    undoNotice("Card saved.", "review", card, () => markNew(card.entry, card.id, true));
  },
  onSaveAll: () => {
    const { cards } = deckCards(false);
    // Only the ones shown: one removed, or left unfinished by a cut-off reply, is not saved with them.
    const moved = [...new Set(cards.map((c) => c.entry))].map((entry) => [entry, cards.filter((c) => c.entry === entry).map((c) => c.id)]);
    for (const [entry, ids] of moved) setMarks(entry, { fresh: freshOf(entry).filter((q) => !ids.includes(q)) });
    sidebar.notice(`${cards.length} card${cards.length === 1 ? "" : "s"} saved.`, { label: "Undo", run: () => {
      // These cards only: others may have been made, saved or removed since.
      for (const [entry, ids] of moved) if (stillThere(entry)) backToReview(entry, ids);
      if (deckCards(false).cards.length) sidebar.showTab("review");
    } });
  },
  onRemove: (card) => {
    const { entry, id } = card;
    const removed = () => kindOf(entry, "cards").out || [];
    setMarks(entry, { out: [...removed(), id] });
    undoNotice("Card removed.", "review", card, () => setMarks(entry, { out: removed().filter((x) => x !== id) }));
  },
  onRestore: () => {
    for (const entry of entries.values()) if (entry.kinds.cards?.out?.length) setMarks(entry, { out: [] });
  },
});
const savedDeck = createReview({
  root: $("saved"),
  saved: true,
  read: () => deckCards(true),
  onShow: showCard,
  onEdit: editCard,
  onCut,
  onMark: (card, mark) => change(card, { mark }),
  onRestart: () => {
    const studyOf = (entry) => kindOf(entry, "cards").study || {};
    const before = [...new Set(deckCards(true).cards.map((c) => c.entry))].map((entry) => [entry, marksOf(studyOf(entry))]);
    for (const [entry, marks] of before) {
      let next = studyOf(entry);
      for (const id of Object.keys(marks)) next = studyWith(next, id, { mark: "" });
      setMarks(entry, { study: next });
    }
    sidebar.notice("Got it and Again cleared.", { label: "Undo", run: () => {
      // The marks only: a note or wording written since stays.
      for (const [entry, marks] of before) if (stillThere(entry)) setMarks(entry, { study: withMarks(studyOf(entry), marks) });
      if (deckCards(true).cards.length) sidebar.showTab("saved");
    } });
  },
  onMove: (card) => {
    // Back in Review it is a new card: its mark goes, and Undo brings it back.
    const mark = card.got ? "got" : card.again ? "again" : "";
    if (mark) change(card, { mark: "" });
    markNew(card.entry, card.id, true);
    undoNotice("Card moved back to Review.", "saved", card, () => {
      markNew(card.entry, card.id, false);
      if (mark) change(card, { mark });
    });
  },
});


// The card for a note: new (open, nothing asked yet) or saved (closed, with its answers).
function makeCard(entry, { when, open = false } = {}) {
  const { selection } = entry;
  entry.era = era;
  entry.doc = doc;
  const card = sidebar.addNote({
    onElsewhere: () => showInDeck(entry),
    own: { onChange: (text) => writeOwn(entry, text), onLeave: (text) => writeOwn(entry, text, true) },
    quote: quoteOf(selection),
    title: entry.title,
    page: selection.firstPage,
    lastPage: selection.parts?.length > 1 ? selection.lastPage : undefined,
    when,
    kinds: ALL_KINDS,
    pageNote: !!selection.page,
    onJump: () => showLines(selection),
    onOpenKind: (mode) => openKind(entry, mode),
    onOpen: () => nameNote(entry),
    onRename: (text) => renameNote(entry, text),
    onPicture: () => showPicture(entry),
    onClose: (button) => closeNote(entry, button),
    chat: {
      send: (mode, text) => askFollowUp(entry, mode, text),
      stop: (mode) => stopJob(kindOf(entry, mode).chatJob),
      clear: (mode, button) => clearChat(entry, mode, button),
      check: (mode, pictures, typed) => hints.checkWorking(entry, mode, pictures, typed),
      checkState: hints.checkState,
      openSettings: () => settings.open("provider"),
    },
    order: orderOf(selection),
    open,
  });
  entry.card = card;
  onShow.add(entry);
  // A page note left with nothing in it goes. Naming it first, or pressing something else on it, is not leaving it.
  if (selection.page) card.el.addEventListener("focusout", () => setTimeout(() => {
    if (!document.hasFocus() || card.el.contains(document.activeElement)) return;
    if (!entry.removed && !forgotten(entry) && !entry.note && !entry.title && !entry.own && !card.ownText()) discardNote(entry);
  }));
  if (selection.section) placeNote(entry); // never listed in Notes, even while being made
  card.el.addEventListener("pointerdown", () => selectNote(entry));
  card.el.addEventListener("focusin", () => selectNote(entry));
  card.setActions(noteActions(entry));
  return card;
}

function restoreCard(saved) {
  const note = migrate(saved);
  const entry = { selection: note.selection, note, title: note.title, kinds: {}, card: null, image: null }; // the picture is taken again only if needed
  makeCard(entry, { when: shortDate(note.updatedAt || note.createdAt) });
  if (note.thumb) entry.card.setThumb(note.thumb);
  for (const [mode, a] of Object.entries(note.answers)) {
    Object.assign(kindOf(entry, mode), kindFrom(a));
    showAnswer(entry, mode);
  }
  entry.own = note.own || "";
  entry.card.setOwn(entry.own);
  entry.base = contentOf(entry);
  entry.card.setActions(noteActions(entry)); // the menu lists only kinds without a fold
  refreshMenus(entry);
  entries.set(note.id, entry);
  placeNote(entry);
  return entry;
}

// Fill a kind's fold with the answer it has. text, chat: false leaves that part
// as drawn (an update from another tab that did not change it), so a
// selection in it, or anything shown under the chat, is not lost.
function showAnswer(entry, mode, { text = true, chat = true } = {}) {
  const k = kindOf(entry, mode);
  const section = entry.card.section(mode);
  if (!section) return;
  section.setLabel(labelOf(entry, mode));
  if (text) section.setText(k.answer, sampleGuide.label(k));
  section.setStatus(statusOf(k));
  if (text) section.setTiming("");
  section.setState("done");
  section.setActions(kindActions(entry, mode));
  if (chat) section.chat.show(k.chat);
  inviteAnswer(entry, mode);
}

// A Socratic answer ends with a question: the chat under it waits for the
// reader's answer, which the model then marks (see styleBlock in prompt.js).
function inviteAnswer(entry, mode) {
  const chat = entry.card.section(mode)?.chat;
  const k = kindOf(entry, mode);
  hints.hintButtons(entry, mode);
  if (k.rung) chat?.invite(solutionShown(k) ? "Ask about the solution" : "Tell me what you tried, or ask about the hints");
  else if (k.styleChoice?.id === "socratic") chat?.invite("Your answer to the question, or your own question");
  else chat?.setHint("");
}



// Delete one kind's explanation from a note (asked first, like a note). The
// note's only explanation takes the note with it.
function deleteKind(entry, mode, button) {
  const label = kindLabel(mode);
  const others = !!entry.own || Object.entries(entry.kinds).some(([m, k]) => m !== mode && k.answer);
  if (!others) {
    confirmThen(button, `Are you sure you want to delete “${nameOf(entry)}”? “${label}” is its only explanation.`, "Delete note", () => deleteNow(entry));
    return;
  }
  confirmThen(button, `Are you sure you want to delete the “${label}” explanation in “${nameOf(entry)}”?`, "Delete explanation", () => {
    const kept = entry.kinds[mode];
    if (entry.removed || !kept?.answer) return; // another tab got there while this asked
    if (!entry.own && !Object.entries(entry.kinds).some(([m, k]) => m !== mode && k.answer)) {
      sidebar.notice(`“${label}” is now the only explanation in “${nameOf(entry)}”, so it was not deleted.`);
      return;
    }
    const draft = entry.card.section(mode)?.chat.draft(); // typed under it and not sent
    removeKind(entry, mode);
    sidebar.notice(`Deleted the “${label}” explanation in “${nameOf(entry)}”.`, {
      label: "Undo",
      run: () => putBack(entry, mode, kept, draft),
    });
  });
}
// Undo of a deleted explanation. One asked for since is stopped, or, if it
// has arrived, changes places with it and can itself be brought back.
function putBack(entry, mode, kept, draft) {
  if (!entry.card.el.isConnected) return;
  const other = entry.kinds[mode];
  const otherDraft = other && entry.card.section(mode)?.chat.draft();
  dropJobs(entry, mode);
  entry.card.removeSection(mode); // that one's fold, chat and draft
  Object.assign(kept, { busy: false, chatJob: null }); // its requests were dropped with it
  entry.kinds[mode] = kept;
  showAnswer(entry, mode);
  if (draft) entry.card.section(mode)?.chat.setDraft(draft);
  entry.card.section(mode)?.open();
  entry.card.setActions(noteActions(entry));
  refreshMenus(entry);
  if (entry.note) persistNote(entry);
  if (!other?.answer) return;
  sidebar.notice(`Swapped the “${kindLabel(mode)}” explanation in “${nameOf(entry)}” for the one you had deleted.`, {
    label: "Undo",
    run: () => putBack(entry, mode, other, otherDraft),
  });
}
// Take a kind's fold out of a note (also for a kind that failed: nothing to lose).
function removeKind(entry, mode) {
  dropJobs(entry, mode);
  delete entry.kinds[mode];
  entry.card.removeSection(mode);
  entry.card.setActions(noteActions(entry)); // it is offered in the menu again
  refreshMenus(entry);
  if (entry.note) persistNote(entry);
}

// Resolves with how many notes the document has (0 if they cannot be read).
async function restoreNotes() {
  const mine = doc;
  const began = era;
  if (!doc.id) { storageProblem(); return 0; }
  let list;
  try { list = await notesFor(doc.id); } catch { storageProblem(); return 0; }
  if (doc !== mine || began !== era) return 0;
  list.sort((a, b) => b.createdAt - a.createdAt); // newest at the top, as in a session
  for (const note of list) {
    if (entries.has(note.id)) continue; // another tab's save may have brought it already
    // Its words were taken out while an answer was awaited that never came: there is nothing in it.
    if (!note.title && !note.own && !Object.keys(migrate(note).answers).length) deleteNote(note.id).catch(() => {});
    else restoreCard(note);
  }
  markers.set([...entries.values()].map((e) => markerOf(e.note)));
  refreshExport();
  takeUpWords(list);
  return list.length;
}

// Notes are exported as they are on show, so that what this browser would not save is in the file too.
const exportable = (entry) => !entry.removed && !forgotten(entry) && !!(entry.note || entry.own || hasAnswer(entry));
$("exportNotes").addEventListener("click", () => {
  const list = [...onShow].filter(exportable)
    .map((entry) => ({ ...(entry.note || { createdAt: Date.now(), unsaved: true }), selection: entry.selection, ...contentOf(entry) }));
  if (!list.length) return;
  const base = doc.name.replace(/\.pdf$/i, "") || "Document";
  download(`${base} - notes.md`, notesToMarkdown(doc.name, list, ALL_KINDS));
});

// "Delete all", here or in another tab: stop every request, and let go of
// every note, waiting highlight and Undo.
function forget() {
  era++; // first: taking a card away can make its name box try to save
  clearTimeout(settleTimer);
  try { localStorage.removeItem(WORDS_NAME); } catch { /* none kept */ }
  dropJobs();
  hideDeleteTip();
  if (pictureDialog.open) pictureDialog.close();
  $("pictureLarge").removeAttribute("src");
  sidebar.notice("");
  sidebar.clearPending();
  sidebar.clearCards();
  entries.clear();
  onShow.clear();
  markers.set([]);
  refreshExport();
}
watchDeletions(() => {
  forget();
  if (doc.id) restoreNotes(); // anything saved since the deletion
});

// Privacy > "Delete all recent PDFs, notes and answers": two clicks, the second confirms.
let deleteArmed = null;
const deleteBtn = $("deleteSaved");
const deleteLabel = deleteBtn.textContent;
const disarm = () => { clearTimeout(deleteArmed); deleteArmed = null; deleteBtn.textContent = deleteLabel; };
deleteBtn.addEventListener("click", async () => {
  if (!deleteArmed) {
    const n = await countNotes().catch(() => 0);
    const pdfs = recent.list().length;
    const list = pdfs ? `the list of ${pdfs} recent PDF${pdfs === 1 ? "" : "s"} and any copies, ` : "";
    deleteBtn.textContent = `Click again to delete ${list}${n} note${n === 1 ? "" : "s"} and all saved answers`;
    $("deleteSavedStatus").textContent = "";
    deleteArmed = setTimeout(disarm, 8000);
    return;
  }
  disarm();
  forget(); // before waiting, so nothing queued is sent meanwhile
  // Kept in two places, so one may refuse without the other.
  const [copiesGone, notesGone] = await Promise.all([recent.clear(), deleteEverything().then(() => true, () => false)]);
  if (!notesGone && doc.id) restoreNotes(); // they are still saved
  const own = "Your own PDF files are untouched.";
  $("deleteSavedStatus").textContent = copiesGone && notesGone
    ? `Deleted. Nothing saved by ${APP_NAME} remains in this browser except your settings and keys. ${own}`
    : notesGone ? `Your notes and answers are deleted, but this browser would not let ${APP_NAME} delete its copies of recent PDFs. Clearing this site's data in your browser will remove them.`
    : copiesGone ? `The list of recent PDFs and their copies are deleted, but this browser would not let ${APP_NAME} delete your notes and answers. ${own}`
    : `This browser would not let ${APP_NAME} delete them.`;
});
$("privacyDialog").addEventListener("close", () => { disarm(); $("deleteSavedStatus").textContent = ""; });

// A drawn box's picture, large, over a darkened page. The note keeps a small
// copy; the sharper one taken for the model is shown when there is one
// (for a saved note it is taken again, from the page).
const pictureDialog = $("pictureDialog");
async function showPicture(entry) {
  const large = $("pictureLarge");
  large.src = entry.note?.thumb || "";
  pictureDialog.showModal();
  placePicture();
  zoom.reset();
  if (!entry.image) entry.image = takePicture(entry.selection);
  const img = await entry.image;
  if (img && pictureDialog.open) large.src = img.dataUrl;
}
$("pictureClose").addEventListener("click", () => pictureDialog.close());
// Over the PDF: centred on the PDF's area (left of the panel) and no wider
// than it. Otherwise the browser centres it in the window.
function placePicture() {
  const over = pictureOverPdf();
  pictureDialog.classList.toggle("over-pdf", over);
  if (!over) { pictureDialog.style.cssText = ""; return; }
  const area = container.getBoundingClientRect();
  pictureDialog.style.left = area.left + area.width / 2 + "px";
  pictureDialog.style.top = area.top + area.height / 2 + "px";
  pictureDialog.style.setProperty("--area-w", area.width + "px");
  pictureDialog.style.setProperty("--area-h", area.height + "px");
}
window.addEventListener("resize", () => { if (pictureDialog.open) { placePicture(); zoom.reset(); } });

// Zooming the enlarged picture: the wheel (or a trackpad pinch) zooms about
// the pointer, dragging moves a zoomed picture, a double-click zooms in or
// back out, two fingers pinch. The picture always fills its frame.
const zoom = (() => {
  const frame = $("pictureFrame");
  const img = $("pictureLarge");
  const MAX = 8;
  let s = 1, x = 0, y = 0; // scale, and the picture's offset in the frame
  function apply() {
    const w = frame.clientWidth, h = frame.clientHeight;
    x = Math.min(0, Math.max(w - w * s, x));
    y = Math.min(0, Math.max(h - h * s, y));
    img.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    $("pictureFit").textContent = Math.round(s * 100) + "%";
    frame.classList.toggle("zoomed", s > 1);
  }
  // Zoom to `to`, keeping the point (px, py) of the frame where it is.
  function zoomTo(to, px = frame.clientWidth / 2, py = frame.clientHeight / 2) {
    const next = Math.min(MAX, Math.max(1, to));
    x = px - (px - x) * (next / s);
    y = py - (py - y) * (next / s);
    s = next;
    apply();
  }
  const at = (e) => { const r = frame.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  frame.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoomTo(s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), ...at(e));
  }, { passive: false });
  frame.addEventListener("dblclick", (e) => zoomTo(s > 1 ? 1 : 2.5, ...at(e)));

  // Pointers: one drags, two pinch.
  const down = new Map();
  let pinch = null;
  frame.addEventListener("pointerdown", (e) => {
    frame.setPointerCapture(e.pointerId);
    down.set(e.pointerId, at(e));
    if (down.size === 2) {
      const [a, b] = [...down.values()];
      pinch = { dist: Math.hypot(a[0] - b[0], a[1] - b[1]), s };
    }
  });
  frame.addEventListener("pointermove", (e) => {
    if (!down.has(e.pointerId)) return;
    const [px, py] = at(e);
    const [ox, oy] = down.get(e.pointerId);
    down.set(e.pointerId, [px, py]);
    if (pinch && down.size === 2) {
      const [a, b] = [...down.values()];
      zoomTo(pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.dist, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    } else if (down.size === 1 && s > 1) {
      x += px - ox;
      y += py - oy;
      apply();
    }
  });
  const lift = (e) => { down.delete(e.pointerId); if (down.size < 2) pinch = null; };
  frame.addEventListener("pointerup", lift);
  frame.addEventListener("pointercancel", lift);

  $("pictureIn").addEventListener("click", () => zoomTo(s * 1.5));
  $("pictureOut").addEventListener("click", () => zoomTo(s / 1.5));
  $("pictureFit").addEventListener("click", () => zoomTo(1));
  pictureDialog.addEventListener("keydown", (e) => {
    if (e.key === "+" || e.key === "=") zoomTo(s * 1.5);
    else if (e.key === "-" || e.key === "_") zoomTo(s / 1.5);
    else if (e.key === "0") zoomTo(1);
    else return;
    e.preventDefault();
  });
  const reset = () => { s = 1; x = 0; y = 0; apply(); };
  img.addEventListener("load", reset); // the sharper copy arrives at another size
  return { reset };
})();
// A click on the darkened background (outside the picture) closes it.
pictureDialog.addEventListener("click", (e) => { if (e.target === pictureDialog) pictureDialog.close(); });

// ---- opening a PDF -------------------------------------------------------

let opening = 0; // counts the files chosen: a slow one must not replace one chosen after it
// Words typed and not saved yet belong to the PDF still open.
function keepTyped() {
  sidebar.keepPending();
  sidebar.keepName();
  saveTyped();
}
// A page that is going may not wait for the note store, so what is not saved yet is also put where it can be
// written at once, and taken up when the PDF is opened again (takeUpWords).
const WORDS_NAME = "margin.unsavedWords";
window.addEventListener("pagehide", () => {
  keepTyped();
  review.keep();
  savedDeck.keep();
  const at = Date.now();
  const words = doc.id ? [...new Set([...typedInto, ...entries.values()])].filter((entry) => !entry.removed && !forgotten(entry)).map((entry) => {
    const own = (entry.base?.own || "") !== (entry.own || "");
    const title = !!entry.title && (entry.base?.title || "") !== entry.title;
    const cards = studyChanges(entry);
    return (own || title || cards) && { docId: doc.id, id: entry.note?.id, selection: entry.selection, at, ...(own && { own: entry.own }), ...(title && { title: entry.title }), ...(cards && { cards }) };
  }).filter(Boolean) : [];
  if (words.length) keepWords([...unsavedWords(), ...words].slice(-20));
});
// What was written on a note's flashcards and is not saved yet: { [card id]: its study, or null for none }.
function studyChanges(entry) {
  const now = entry.kinds.cards?.study || {};
  const was = entry.base?.answers.cards?.study || {};
  const ids = [...new Set([...Object.keys(now), ...Object.keys(was)])].filter((id) => !same(now[id], was[id]));
  return ids.length ? Object.fromEntries(ids.map((id) => [id, now[id] || null])) : null;
}
// Brought back whole by Back or Forward: it saves them itself, and an old copy could bring back a note deleted since.
window.addEventListener("pageshow", (e) => { if (e.persisted) keepWords(unsavedWords().filter((w) => w.docId !== doc.id)); });
function keepWords(list) {
  try { list.length ? localStorage.setItem(WORDS_NAME, JSON.stringify(list)) : localStorage.removeItem(WORDS_NAME); } catch { /* not kept */ }
}
function unsavedWords() {
  try { return JSON.parse(localStorage.getItem(WORDS_NAME)) || []; } catch { return []; }
}
// saved: the document's notes, as read from storage.
function takeUpWords(saved) {
  const all = unsavedWords();
  const mine = all.filter((w) => w.docId === doc.id);
  if (!mine.length) return;
  keepWords(all.filter((w) => w.docId !== doc.id));
  for (const { id, selection, own, title, cards, at } of mine) {
    if (id && !saved.some((note) => note.id === id)) continue; // deleted since, in another tab
    // A note not saved yet had no id. Another of the same lines, or of the same page, is that note only if
    // the words in it are where these began: otherwise it is a different one, and keeps its own.
    const entry = id ? entries.get(id)
      : [...entries.values()].find((e) => same(e.selection, selection) && (own || "").startsWith(e.own || ""));
    if ((entry?.note.updatedAt || 0) > at) continue; // changed since: the note is the newer
    if (entry && cards && entry.kinds.cards) {
      const study = { ...entry.kinds.cards.study, ...cards };
      for (const card of Object.keys(study)) if (!study[card]) delete study[card];
      setMarks(entry, { study });
    }
    const named = (to) => { if (title && title !== to.title) { to.card.setTitle(title); renameNote(to, title); } };
    if (entry) {
      named(entry);
      if (own === undefined || own === entry.own) continue;
      entry.card.setOwn(own);
      writeOwn(entry, own);
    } else if (own || (title && selection.page)) {
      const made = startOwnNote(selection, own || "");
      named(made);
      made.card.setOpen(false);
    }
  }
}
// wanted: the recent PDF this file was asked for, if any.
async function openFile(file, wanted = null) {
  const errorEl = viewer.hasDocument() ? $("toolbarError") : $("openError");
  $("toolbarError").hidden = true;
  $("openError").hidden = true;
  let mine = null;
  const looksLikePdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  try {
    if (!looksLikePdf) throw new Error("That file isn't a PDF. Choose a file ending in .pdf.");
    mine = ++opening;
    const bytes = await file.arrayBuffer();
    const bytesLong = bytes.byteLength; // PDF.js takes the bytes, and leaves none here
    const id = documentId(await fileDigest(bytes).catch(() => null)); // before PDF.js takes the bytes
    let from = null; // where this PDF was left
    const shown = await viewer.open(bytes, async () => {
      if (mine !== opening) return false;
      keepTyped();
      keepPlace();
      // A box's small picture is drawn from this PDF, so its note is saved before the PDF goes.
      await Promise.race([Promise.all([...typedInto].map((entry) => entry.saving)), new Promise((resolve) => { setTimeout(resolve, KEEP_MS); })]);
      typedInto.clear();
      from = recent.placeOf(id);
      return mine === opening && from;
    });
    if (!shown) return;
    review.flush();
    savedDeck.flush();
    thumbs.reset();
    dropJobs(); // answers for the old document are not wanted
    sidebar.clearPending();
    sidebar.notice("");
    sidebar.clearCards();
    entries.clear();
    onShow.clear();
    markers.set([]);
    lastKey = null;
    doc = { id, name: file.name };
    storageWarned = false;
    here = null;
    review.reset();
    savedDeck.reset();
    bulk.reset();
    $("panelMore").hidden = false;
    refreshExport();
    const restored = restoreNotes();
    startReading(restored);
    sampleGuide.opened(restored);
    $("emptyState").hidden = true;
    $("docControls").hidden = false;
    sidebar.documentOpened();
    document.title = file.name + " – " + APP_NAME;
    recentView.settle();
    recent.opened({ id, name: file.name, size: bytesLong, pages: viewer.pageCount(), sample: isSample(id) });
    recent.keep(id, file); // in the background: it settles with whether there is a copy, and never fails
    recentView.refresh();
    container.focus();
    if (wanted && wanted.id !== id) notTheSame(wanted, from);
  } catch (err) {
    if (mine !== null && mine !== opening) return; // another file has been chosen since
    errorEl.textContent = err.message;
    errorEl.hidden = false;
    errorEl.scrollIntoView({ block: "nearest" }); // the button pressed may be some way from it
  }
}

// The reader was asked for a recent PDF's file, and chose another. from: where that one was left, if it was open before.
async function notTheSame(wanted, from) {
  const mine = doc;
  const { notes = 0, cards = 0 } = await tallyFor(wanted.id).catch(() => ({}));
  if (doc !== mine) return;
  sidebar.open(); // where the message is
  sidebar.notice(`This is not the same file as before${from ? "" : ", so it starts at page 1"}.` +
    (notes || cards ? ` Your ${notes ? "notes" : "flashcards"} are still with the earlier file.` : ""));
}

// ---- recent PDFs (recent.js) ----
whenFull(recent.dropCopies);
const welcome = initWelcome({ openFile, pickFile, openSettings: (focus) => settings.open(focus), onKey: keySaved });
const recentView = createRecentView({ openDoc: () => (viewer.hasDocument() ? doc.id : null), onOpen: openRecent, onRows: () => welcome.refresh() });
function openRecent(item) {
  if (item.sample) { welcome.openSample(); return; }
  if (!item.kept) { pickFile(item); return; }
  // Read once its turn is settled in openFile, so the last row pressed is the one that opens.
  openFile({
    name: item.name,
    type: "application/pdf",
    arrayBuffer: async () => {
      const copy = await recent.copyOf(item.id);
      if (copy) return copy.arrayBuffer();
      throw new Error(`This browser no longer has its copy of “${titleOf(item.name)}”. ${askAgainWords(item)}`);
    },
  });
}
// Asks the reader for a file. item: the recent PDF it should be, when this browser has no copy.
let askedFor = null;
function pickFile(item = null) {
  askedFor = item;
  recentView.asking(item);
  $("fileInput").click();
}

// ---- flashcards for a whole PDF (bulkcards.js) ----
const SECTION_PAGES = 4;
const SHORT_SECTION_PAGES = 2; // for a model with short replies
const WHOLE_PAGE = { x: 0, y: 0, w: 1, h: 1 };
let stopSection = () => {}; // stops the section being asked
const SILENT_MS = 150000; // a section that hears nothing for this long is given up

const unsaved = (tab) => "Stopped, as this browser would not save the cards just made, so any more would be lost too. " +
  `They are in ${tab}, but will be gone once this PDF is closed. The browser may be out of space, or in private browsing.`;
// A section's note, not yet asked for.
function sectionNote({ pages, first, last, title }) {
  const parts = pages.map((page) => ({
    page, region: WHOLE_PAGE, text: docText.slice(docText.pageStart(page), docText.pageEnd(page)).replace(/\s+/g, " ").trim(),
  }));
  const selection = {
    text: parts.map((p) => p.text).filter(Boolean).join(" "), firstPage: first, lastPage: last,
    anchor: { page: first, marks: [WHOLE_PAGE] }, region: WHOLE_PAGE, box: true, section: true,
    ...(parts.length > 1 && { parts }),
  };
  // Several pages are pictured one by one when sent, so there is no picture of them together.
  const entry = { selection, note: null, title, kinds: {}, card: null, image: parts.length > 1 ? Promise.resolve(null) : takePicture(selection) };
  makeCard(entry);
  return entry;
}
// One section, asked like a box drawn over the whole of its pages, into a note of its own.
// section.entry: the note it already has, whose cards were cut off.
async function cardsForSection(section, say) {
  const redo = section.entry;
  if (redo && (redo.removed || redo.kinds.cards?.busy || !redo.kinds.cards?.cutOff)) return { cards: 0 }; // seen to since
  const entry = redo || sectionNote(section);
  const take = redo?.kinds.cards.take || 0;
  let heard = 0;
  let silent = false;
  const stopIt = () => { for (const job of [...jobs]) if (job.entry === entry) stopJob(job); };
  const watch = setInterval(() => {
    if (!heard || Date.now() - heard < SILENT_MS) return;
    silent = true;
    stopSection();
  }, 5000);
  const alive = () => { heard = Date.now(); };
  // Stopped while other requests are ahead of it, it would be waited for until its turn came.
  const stopped = new Promise((resolve) => { stopSection = () => { stopIt(); resolve(); }; });
  try {
    await Promise.race([stopped, ask(entry, "cards", false, { bulk: { alive, note: (text) => { alive(); say(text); } } })]);
  } catch (err) {
    stopIt();
    kindOf(entry, "cards").failure = friendlyMessage(err);
  } finally {
    clearInterval(watch);
  }
  if (forgotten(entry)) return { gone: true };
  const k = entry.kinds.cards;
  if (k?.empty) return { cards: 0 };
  if ((k?.take || 0) > take) {
    await entry.saving;
    if (forgotten(entry)) return { gone: true };
    if (!entry.removed && entry.base?.answers.cards?.answer !== k.answer) {
      if (!redo) entry.card.place({ made: false, deckOnly: false }); // paid for, so shown, although it is not a note that is kept
      return { unsaved: unsaved(redo ? "Review" : "Notes") };
    }
    // Those waiting in Review: made again, a section keeps the ones already saved.
    return { cards: finishedCards(k).filter((c) => k.fresh.includes(cardId(c)) && !k.out.includes(cardId(c))).length, cut: k.cutOff };
  }
  if (redo && k.failure === KEPT) return { cards: 0, cut: true }; // cut off again, and no further on
  if (!redo && !entry.removed) discardNote(entry);
  const why = silent ? `${getProvider().name} did not reply in time.` : k?.failure;
  return { failed: why || "It did not work." };
}

const bulk = createBulkCards({
  docText: () => docText,
  limits: () => {
    const provider = getProvider();
    const canSee = modelChoice().image !== false;
    const reads = provider.reads || {};
    return {
      canSee,
      provider: provider.name,
      maxPages: Math.min(shortReply(modelChoice()) ? SHORT_SECTION_PAGES : SECTION_PAGES, testing.pagesPerRequest() || reads.pictures || SECTION_PAGES),
      maxChars: (canSee ? reads.chars : reads.textChars || reads.chars) || 60000,
    };
  },
  // Pages that already have a section's cards. Deleting that note frees them.
  covered: () => new Set([...entries.values()]
    .filter((e) => e.selection.section && e.kinds.cards?.answer)
    .flatMap((e) => e.selection.parts?.map((p) => p.page) || [e.selection.firstPage])),
  cut: () => [...entries.values()].filter((e) => e.selection.section && e.kinds.cards?.cutOff && !e.kinds.cards.busy)
    .map((e) => ({ pages: e.selection.parts?.map((p) => p.page) || [e.selection.firstPage], first: e.selection.firstPage, last: e.selection.lastPage, entry: e })),
  make: cardsForSection,
  finished: () => { // the run's own line says where they are, to someone who is typing
    if (!deckCards(false).cards.length || typingIn($("sidebar"))) return;
    sidebar.showTab("review");
    sidebar.open();
  },
  stop: () => stopSection(),
});

// Read the new document's text in the background and index it.
let docText = null;
let longNoteShown = false;
const SCAN_CHECK_PAGES = 3; // judged on the first pages, so the tip shows straight away
// restored: resolves with the number of saved notes; a PDF that has some was
// opened before, and its reader already knows about drawing boxes.
function startReading(restored) {
  docText?.stop();
  hideScanTip();
  const mine = (docText = createDocText(viewer));
  longNoteShown = false;
  const pages = Math.min(SCAN_CHECK_PAGES, mine.total);
  Promise.all([mine.ensureThrough(pages), restored]).then(([, saved]) => {
    if (docText === mine && !saved && mine.pageEnd(pages) < 30 * pages) showScanTip();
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
  if (file) openFile(file, askedFor);
  askedFor = null;
  recentView.asking(null);
  e.target.value = ""; // so choosing the same file again still works
});
$("fileInput").addEventListener("cancel", () => { askedFor = null; recentView.asking(null); });

// A file chosen while the app was still loading is opened now.
if ($("fileInput").files[0]) openFile($("fileInput").files[0]);

// Drag and drop anywhere on the page. Only files from outside count: a picture
// or text dragged within the page (which browsers also offer as a file) is ignored.
// The cover goes when the drag no longer reports being here. Entering and leaving cannot be counted: a part of the
// page redrawn under the pointer never says that it was left.
let coverTimer = 0;
function cover(ms) {
  clearTimeout(coverTimer);
  document.body.classList.toggle("dragging", ms > 0);
  if (ms > 0) coverTimer = setTimeout(cover, ms, 0);
}
let draggingHere = false;
document.addEventListener("dragstart", (e) => { draggingHere = !e.defaultPrevented; });
document.addEventListener("dragend", () => { draggingHere = false; });
const hasFiles = (e) => !draggingHere && Array.from(e.dataTransfer?.types || []).includes("Files");
window.addEventListener("dragenter", (e) => {
  if (!hasFiles(e)) return;
  cover(1500);
});
window.addEventListener("dragleave", (e) => {
  if (!hasFiles(e)) return;
  if (!e.relatedTarget) cover(400); // out of the window, unless it says otherwise by then
});
window.addEventListener("dragover", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  cover(1500);
});
window.addEventListener("drop", (e) => {
  if (!hasFiles(e)) return;
  const taken = e.defaultPrevented; // dropped on something that took it (pictures for a Hints check)
  e.preventDefault();
  cover(0);
  if (taken) return;
  const file = e.dataTransfer.files[0];
  if (file) openFile(file);
});

// ---- toolbar -------------------------------------------------------------

$("zoomIn").addEventListener("click", viewer.zoomIn);
$("zoomOut").addEventListener("click", viewer.zoomOut);
$("zoomLevel").addEventListener("click", viewer.fitWidth);

const modeSelect = $("modeSelect");
for (const m of kindsNow()) modeSelect.add(new Option(m.label, m.id));
modeSelect.value = firstMode();
modeSelect.addEventListener("change", () => { // the kind asked first for new highlights
  setMode(kindLang(modeSelect.value) ? "python" : modeSelect.value);
  showTools();
  changeKind();
});
$("panelCode").addEventListener("change", () => changeKind()); // settings.js has already kept the choice
for (const id of ["panelSummaryLength", "panelSummaryType"]) $(id).addEventListener("change", () => changeSummary());
for (const id of ["modeSelect", "panelCode", "panelSummaryLength", "panelSummaryType"]) openOnKeys($(id));
showTools();

const boxSelect = createBoxSelect(container, {
  onChange: (on) => $("boxToggle").setAttribute("aria-pressed", String(on)),
  onBox,
});
async function onBox({ parts }) {
  lastKey = null;
  const mine = doc;
  const began = era;
  // The text inside, read from the PDF as it extracts it (the same for a box
  // on one page or many), so words and formulas keep their own spacing.
  const found = [];
  try {
    for (const part of parts) {
      found.push({ ...part, text: await viewer.textIn(part.page, part.region) });
      if (doc !== mine || began !== era) return;
    }
    // A box that only strays into a neighbour's empty margin is not on that page.
    for (const end of [0, -1]) {
      while (found.length > 1) {
        const part = found.at(end);
        if (part.text || !(await viewer.isBlank(part.page, part.region))) break;
        found.splice(end, 1);
      }
    }
  } catch {
    if (doc === mine) sidebar.notice("The pages in that box couldn't be read. Try drawing it again.");
    return;
  }
  if (doc !== mine || began !== era) return;
  const { page, region } = found[0];
  handle({
    text: found.map((part) => part.text).filter(Boolean).join(" "),
    firstPage: page,
    lastPage: found[found.length - 1].page,
    anchor: { page, marks: [region] },
    region,
    box: true,
    ...(found.length > 1 && { parts: found }),
  });
}
const thumbs = createThumbs({
  pane: $("viewerPane"), panel: $("thumbs"), tab: $("thumbsTab"), viewer,
  canHover: () => !boxSelect.isActive(),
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
  const startPage = pageElOf(range.startContainer) || pageElOf(range.endContainer);
  const endPage = pageElOf(range.endContainer) || startPage;
  if (!startPage) return null;
  const first = Number(startPage.dataset.pageNumber);
  const last = Number(endPage.dataset.pageNumber);
  const rects = [];
  for (let n = first; n <= last; n++) rects.push(...(inPageText(range, n)?.rects || []));
  if (!rects.length) return null;
  // Where the passage sits on its page, as fractions of the page size, so it
  // can be found again at any zoom level.
  const box = pageInnerBox(startPage);
  // PDF.js keeps about ten pages drawn. The words of the others are missing from
  // the selection, though it still starts and ends on their pages.
  let partial = false;
  for (let n = Math.min(first, last); n <= Math.max(first, last); n++) {
    const layer = viewerEl.querySelector(`.page[data-page-number="${n}"] .textLayer`);
    if (!layer || layer.hidden) partial = true;
  }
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
    ...(partial && { partial }),
    ...(!partial && first !== last && { parts: partsOfRange(range, Math.min(first, last), Math.max(first, last)) }),
  };
}

// The part of a range that is in one page's text, and where its lines are on the screen; null if none is. The
// range's own rectangles will not do across pages: they include all that lies between, such as whole pages and the
// markers of other notes.
function inPageText(range, page) {
  const pageEl = viewerEl.querySelector(`.page[data-page-number="${page}"]`);
  const layer = pageEl?.querySelector(".textLayer");
  if (!layer || !range.intersectsNode(layer)) return null;
  const own = document.createRange();
  own.selectNodeContents(layer);
  if (range.compareBoundaryPoints(Range.START_TO_START, own) > 0) own.setStart(range.startContainer, range.startOffset);
  if (range.compareBoundaryPoints(Range.END_TO_END, own) < 0) own.setEnd(range.endContainer, range.endOffset);
  const box = pageInnerBox(pageEl);
  const rects = [...own.getClientRects()].filter((r) => r.width > 1 && r.height > 1 && r.width * r.height < 0.9 * box.width * box.height);
  return { own, box, rects };
}
// A selection across pages, page by page, for a Summary's pictures.
function partsOfRange(range, first, last) {
  const parts = [];
  for (let page = first; page <= last; page++) {
    const here = inPageText(range, page);
    if (!here) continue;
    const { own, box, rects } = here;
    const words = own.cloneContents();
    for (const br of words.querySelectorAll("br")) br.replaceWith(" ");
    const text = words.textContent.replace(/\s+/g, " ").trim();
    if (!text) continue; // it only reached into the gap before this page
    if (!rects.length) continue;
    const x = Math.max(0, (Math.min(...rects.map((r) => r.left)) - box.left) / box.width);
    const y = Math.max(0, (Math.min(...rects.map((r) => r.top)) - box.top) / box.height);
    const right = Math.min(1, (Math.max(...rects.map((r) => r.right)) - box.left) / box.width);
    const bottom = Math.min(1, (Math.max(...rects.map((r) => r.bottom)) - box.top) / box.height);
    if (right > x && bottom > y) parts.push({ page, text, region: { x, y, w: right - x, h: bottom - y } });
  }
  return parts;
}

const shorten = (text, max) => (text.length > max ? text.slice(0, max).trimEnd() + "…" : text);

// ---- selection -> explanation -------------------------------------------

let pointerDown = false;
let downOnPdf = false; // the press began on the PDF, so it may have made or changed a highlight
let settleTimer = null;
let lastKey = null; // the selection already handled, so it is not asked twice
let lastAt = [0, 0]; // and where on its page it starts: the same word can be elsewhere too
let downAt = null; // where a press on a page began, until it becomes a drag
let pressedPdf = false; // the PDF was pressed since the panel's offer appeared
const DRAG_PX = 4;

document.addEventListener("pointerdown", (e) => {
  pointerDown = true;
  downOnPdf = container.contains(e.target);
  document.body.classList.toggle("from-pdf", downOnPdf); // a highlight let go over the panel or toolbar stays in the PDF
  downAt = null;
  if (downOnPdf && e.target !== container) pressedPdf = true; // not its scroll bar
  // A new drag on the PDF is a new highlight, even of the same lines (for
  // example after changing "Explain as"). Clicks elsewhere are not.
  // Not a right-click (or Control-click on a Mac), which opens the menu for this highlight.
  if (e.button !== 0 || (mac && e.ctrlKey)) return;
  // Nor a click on blank paper, which can leave the highlight as it was.
  if (viewerEl.contains(e.target) && !e.target.closest(".note-mark")) downAt = [e.clientX, e.clientY];
}, true);
document.addEventListener("pointermove", (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < DRAG_PX) return;
  downAt = null;
  lastKey = null;
}, true);
for (const type of ["pointerup", "pointercancel"]) {
  // A press elsewhere (a button in the panel) leaves a highlight still selected
  // in the PDF alone: it was handled already. A change to it fires selectionchange.
  document.addEventListener(type, () => {
    pointerDown = false;
    document.body.classList.remove("from-pdf");
    downAt = null;
    if (downOnPdf) scheduleSettle();
    downOnPdf = false;
  }, true);
}
// A word chosen by a double-click is a new highlight too, although nothing was dragged.
viewerEl.addEventListener("dblclick", (e) => { if (e.target.closest(".textLayer span")) lastKey = null; }, true);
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
    // Zooming, resizing, the panel opening, or typing in the offer also empties the selection: only a
    // press on the PDF means that the reader has let the highlight go.
    if (pressedPdf) {
      if (!pendingStays) sidebar.clearPending();
      if (!justMade?.selection.box) justMade = null;
    }
    lastKey = null;
    return;
  }
  const key = selection.firstPage + ":" + selection.text;
  const { x = 0, y = 0 } = selection.anchor?.marks?.[0] || {};
  // Not compared exactly: drawn at another size, the same lines are a hair away from where they were.
  if (key === lastKey && Math.abs(x - lastAt[0]) < 0.01 && Math.abs(y - lastAt[1]) < 0.005) return;
  lastKey = key;
  lastAt = [x, y];
  handle(selection);
}

// A finished highlight or box: start at once, or wait for a click on "Explain"
// (or on one of the kinds, when the kind is chosen after each highlight).
// What waits in the panel (if anything) has no text selection to lose: a drawn box, or a choice for a saved note.
let pendingStays = false;
function handle(selection) {
  sampleGuide.hideTip();
  pendingStays = !!selection.box;
  pressedPdf = false;
  justMade = null; // the pickers are for this one now, not the one before (startNote sets it)
  const words = countWords(selection.text);
  if (chooseModeAfter()) {
    sidebar.open();
    // No choice stands out: the one under the pointer does (see .pending-choices).
    const choice = (m) => ({
      label: m.label, run: (own) => {
        if (m.id !== "summary" || !summaryNeedsChoice()) startNote(selection, m.id, {}, own);
        else if (!own) chooseLength(selection);
        else chooseForNote(startOwnNote(selection, own), summaryType()); // what was typed is saved first
      },
    });
    const { first, more } = splitKinds(kindsNow());
    sidebar.setPending(quoteOf(selection), first.map(choice), dismissPending, { choices: true, more: more.map(choice), own: ownBox(selection) });
  } else if (summaryNeedsChoice() && firstMode() === "summary") {
    chooseLength(selection); // the click on a length is the click that starts it
  } else if (isAutoExplain() && (selection.box || words >= MIN_WORDS)) {
    startNote(selection);
  } else {
    sidebar.open();
    sidebar.setPending(quoteOf(selection), (own) => startNote(selection, firstMode(), {}, own), dismissPending, { own: ownBox(selection) });
  }
}

// A Summary waits for its type and length when the reader asked to choose them after each highlight, or has
// chosen "Other" and written no description in Settings: there is nothing to go on until they do.
const summaryNeedsChoice = () => chooseLengthAfter() || (summaryType() === "other" && !summaryOwn());

// The panel offers them, under the highlight, starting from the ones in the panel.
function chooseLength(selection) {
  chooseSummary({
    quote: quoteOf(selection), type: summaryType(), length: summaryLength(), dismiss: dismissPending,
    run: (summary) => startNote(selection, "summary", summary),
  });
}

// "Other" with no description in Settings: a Summary of a note already there asks for one in the same way.
const needsOwn = () => summaryType() === "other" && !summaryOwn();
function chooseForNote(entry, type = "other") {
  pendingStays = true;
  chooseSummary({
    quote: quoteOf(entry.selection), type, length: entry.kinds.summary?.summaryLength || summaryLength(),
    dismiss: () => sidebar.clearPending(),
    run: (summary) => {
      sidebar.clearPending();
      if (entry.removed || !entry.card.el.isConnected) return;
      ask(entry, "summary", false, summary);
    },
  });
  $("pending").scrollIntoView({ block: "nearest" }); // the note asking may be far down the panel
}

// The choice of type and length. A type that needs a longer summary raises the length shown.
// "Other" asks for its description here only if Settings holds none.
function chooseSummary({ quote, type: wanted, length: asked, dismiss, run }) {
  sidebar.open();
  const fixed = summaryOwn();
  const raise = ([type, length, text]) => [type, summaryFit(type, length).length, text];
  const [type, length] = raise([wanted, asked, ""]);
  sidebar.setPending(quote, [], dismiss, {
    heading: "Choose summary type and length",
    menu: {
      fields: [
        { label: "Type", options: SUMMARY_TYPES.map((t) => ({ label: t.label, value: t.id })), value: type },
        { label: "Length", options: SUMMARY_LENGTHS.map((l) => ({ label: l.label, value: l.id })), value: length, allowed: ([chosen]) => summaryLengthsFor(chosen) },
        {
          label: "Describe how you want it", text: true, maxLength: SUMMARY_OWN_CHARS, value: "",
          placeholder: "For example: three bullet points, each under ten words. Or: a question and its answer, like a flashcard.",
          visible: ([chosen]) => chosen === "other" && !fixed,
          note: ([, , text]) => ownLimitNote(text.length),
        },
      ],
      fix: raise,
      ready: ([chosen, , text]) => chosen !== "other" || !!fixed || !!tidyOwn(text),
      action: "Summarise",
      run: ([chosenType, chosenLength, text]) => run({
        type: chosenType, length: chosenLength, own: chosenType === "other" ? fixed || tidyOwn(text) : "",
      }),
    },
  });
}

// A highlight or box the reader does not want: the panel's offer goes, and
// so does the highlight, so it is not offered again.
function dismissPending() {
  sidebar.clearPending();
  lastKey = null;
  if (readSelection()) document.getSelection().removeAllRanges();
}
document.addEventListener("keydown", (e) => {
  // Not the Escape that switched Draw a box off (boxselect.js): one thing per press.
  if (e.key !== "Escape" || e.defaultPrevented || $("pending").hidden || document.querySelector("dialog[open]")) return;
  if (e.target.closest?.("input, textarea, select, math-field, [contenteditable]")) return;
  dismissPending();
});

const quoteOf = (selection) =>
  selection.page ? `Note on page ${selection.firstPage}`
  : selection.text ? shorten(selection.text, QUOTE_CHARS)
  : selection.parts?.length > 1 ? `Boxed region on pages ${selection.firstPage} to ${selection.lastPage}`
  : `Boxed region on page ${selection.firstPage}`;

// A new note for a highlight or box, open. Other notes close, so the panel
// shows the new one and a list of names. own: the reader's words for it.
function openNote(selection, own = "") {
  sidebar.clearPending();
  sampleGuide.makeWay();
  sidebar.open();
  // Notes still being answered, or waiting their turn, stay open.
  sidebar.collapseAll(new Set([...jobs].map((job) => job.entry?.card?.el).filter(Boolean)));
  // The picture is taken once, now, and reused by every kind, "Think harder" and retries.
  const entry = { selection, note: null, title: "", kinds: {}, card: null, image: takePicture(selection) };
  makeCard(entry, { open: true });
  if (selection.box) entry.image.then((img) => img && entry.card.setThumb(img.dataUrl));
  if (own) {
    entry.own = own;
    entry.card.setOwn(own);
    typedInto.add(entry);
    persistNote(entry); // at once: it must not wait for, or be lost with, an answer
  }
  return entry;
}
// With the chosen kind being asked.
function startNote(selection, mode = firstMode(), summary = {}, own = "") {
  justMade = openNote(selection, own);
  ask(justMade, mode, false, summary);
  return justMade;
}

// The note of the highlight or box just made: until the reader clicks elsewhere in the PDF, the pickers at
// the top of the panel change its explanation, and not only the next one's.
// A highlight is let go when its selection is (onSelectionSettled); a box, or either for another note, at a press.
let justMade = null;
container.addEventListener("pointerdown", (e) => {
  if (e.target === container) return; // its scroll bar
  if (justMade?.selection.box || boxSelect.isActive() || e.target.closest(".note-mark")) justMade = null;
}, true);
const changeable = () => (justMade && !justMade.removed && !forgotten(justMade) && justMade.card.isOpen() ? justMade : null);
// Requests wait for a click on "Explain" when they are not automatic, here as for a new highlight.
function whenAsked(entry, run) {
  sidebar.clearPending();
  if (isAutoExplain()) { run(); return; }
  pendingStays = true;
  sidebar.setPending(quoteOf(entry.selection), () => {
    sidebar.clearPending();
    if (!entry.removed && !forgotten(entry)) run();
  }, () => sidebar.clearPending());
}
// Another kind chosen: it is added to the note and shown. Answers already there are kept, closed.
function changeKind() {
  const entry = changeable();
  if (!entry) return;
  const mode = firstMode();
  const show = () => {
    for (const [other, k] of Object.entries(entry.kinds)) {
      if (other === mode || !entry.card.hasSection(other)) continue;
      if (k.answer) entry.card.section(other).close();
      else removeKind(entry, other); // not here yet, and no longer wanted
    }
    addKind(entry, mode);
  };
  if (entry.kinds[mode]?.answer) { sidebar.clearPending(); show(); } // nothing to ask
  else if (mode === "summary" && summaryNeedsChoice()) chooseForNote(entry, summaryType());
  else whenAsked(entry, show);
}
// Another length or type chosen: its summary is written again, as with the buttons under it.
function changeSummary() {
  const entry = changeable();
  const k = entry?.kinds.summary;
  if (!k || (!k.answer && !k.busy)) return;
  if (needsOwn()) { chooseForNote(entry); return; }
  if (k.chatJob || k.chat.some((x) => !earned(x))) {
    sidebar.notice("This summary has a chat about it, so it was left as it is. Your next summary will use the new choice.");
    return;
  }
  whenAsked(entry, () => {
    for (const job of [...jobs]) if (job.entry === entry && job.mode === "summary") stopJob(job);
    ask(entry, "summary", false, { type: summaryType(), length: summaryLength() });
  });
}
// With the reader's own words only: nothing is sent.
const startOwnNote = openNote;
// A note on the page being looked at, with nothing highlighted: its marker sits at the top of the page.
$("addPageNote").addEventListener("click", () => {
  const page = viewer.currentPage();
  if (!page) return;
  const entry = openNote({
    text: "", firstPage: page, lastPage: page, anchor: { page, marks: [{ x: 0, y: 0, w: 1, h: 0 }] },
    region: null, box: false, page: true,
  });
  entry.card.focusOwn();
});
// The box under a new highlight's choices.
const ownBox = (selection) => ({ focus: () => { pendingStays = true; }, save: (text) => startOwnNote(selection, text) });

// What the reader typed on a note. leaving: the box was left, so a note with nothing in it goes.
function writeOwn(entry, text, leaving = false) {
  if (entry.removed || forgotten(entry)) return;
  if (!text && !hasAnswer(entry) && ![...jobs].some((job) => job.entry === entry)) {
    if (entry.note && entry.title && !entry.own) return; // kept for its name, and nothing was taken out of it
    if (leaving && entry.note) removeNote(entry); // with its Undo, which brings the words back
    return;
  }
  if (text === (entry.own || "")) return;
  entry.own = text;
  typedInto.add(entry);
  persistNote(entry);
}

// The picture sent with a highlight (always for a drawn box).
const takePicture = (selection) =>
  selection.box && selection.parts?.length > 1
    ? viewer.captureStack(selection.parts).catch(() => null) // for the note; each page is sent on its own
  : selection.region && (selection.box || testing.sendPicture())
    ? viewer.captureRegion(selection.anchor.page, selection.region).catch(() => null)
    : Promise.resolve(null);


// The reader opened a kind's fold: ask it, unless it has an answer or is on its way.
function openKind(entry, mode) {
  const k = kindOf(entry, mode);
  if (!k.answer && !k.busy) askKind(entry, mode);
}
const askKind = (entry, mode) => (mode === "summary" && needsOwn() ? chooseForNote(entry) : ask(entry, mode));

// Chosen from a menu, which may be older than the note: one it already has is only opened.
function addKind(entry, mode) {
  if (!entry.card.hasSection(mode)) return askKind(entry, mode);
  entry.card.section(mode).open();
  return openKind(entry, mode);
}

// The note's own row: a menu of the kinds not asked yet. Deleting is the ×
// in the note's corner.
function noteActions(entry) {
  if (entry.selection.page) return []; // nothing is highlighted, so there is nothing to explain
  return [
    {
      label: "Add an explanation…",
      choices: sampleGuide.offered(entry, kindsNow().filter((m) => !entry.card?.hasSection(m.id))),
      onChoose: (mode) => addKind(entry, mode),
    },
  ];
}
// The × in a note's corner, or Ctrl+X (⌘X) on the selected note: asked first
// when there is something in it, saved or not; one with no answer yet just goes.
function closeNote(entry, button) {
  if (entry.note || entry.own || entry.card.ownText() || hasAnswer(entry)) confirmThenDelete(entry, button);
  else discardNote(entry);
}

// The note last clicked or tabbed into, marked so the reader can see what
// Ctrl+X will delete. Clicking anywhere else lets it go.
let selectedNote = null;
function selectNote(entry) {
  if (selectedNote === entry) return;
  selectedNote?.card?.el.classList.remove("note-selected");
  selectedNote = entry;
  entry?.card?.el.classList.add("note-selected");
}
document.addEventListener("pointerdown", (e) => { if (!e.target.closest?.(".note")) selectNote(null); });
document.addEventListener("keydown", (e) => {
  if (e.key?.toLowerCase() !== "x" || e.shiftKey || e.altKey || !(mac ? e.metaKey : e.ctrlKey)) return;
  const entry = selectedNote;
  if (!entry?.card?.el.isConnected) return;
  // Typing, a dialog, or text chosen in the note to cut: the browser's own Ctrl+X.
  const t = e.target;
  if (t.isContentEditable || t.closest?.("input, textarea, select, math-field") || document.querySelector("dialog[open]")) return;
  const sel = document.getSelection();
  if (sel && !sel.isCollapsed && entry.card.el.contains(sel.anchorNode)) return;
  e.preventDefault();
  closeNote(entry, entry.card.closeButton);
});

function discardNote(entry) {
  dropJobs(entry);
  entry.removed = true;
  entry.card.remove();
  inTurn(entry, () => entry.note && deleteNote(entry.note.id)); // its first save may have been on its way
}

// The reader's own name for a note replaces the model's, and is kept.
function renameNote(entry, text) {
  entry.title = text;
  // An unsaved note gets it when its answer is saved. One being saved now may have been read already; a page note
  // has no answer coming, and is kept for its name.
  if (entry.selection.page) typedInto.add(entry);
  if (entry.note || entry.saving || entry.selection.page) persistNote(entry);
}

// A note with an answer but no name is named by a small request of its own,
// when it is opened (or straight after an answer that came without a title).
// Failures are quiet: it keeps its quote as a name and is tried next time.
async function nameNote(entry) {
  if (forgotten(entry) || entry.title || entry.naming || !hasAnswer(entry)) return;
  const provider = getProvider();
  const key = loadKey();
  const variant = modelChoice().id;
  if (provider.needsKey && !key) return;
  entry.naming = true;
  const answer = Object.values(entry.kinds).find((k) => k.answer).answer;
  const { system, user } = nameRequest((entry.selection.text || "").slice(0, NAME_FROM_CHARS), answer, answerLanguage());
  const ctrl = new AbortController();
  const job = { ctrl, entry, undo: () => {} };
  jobs.add(job);
  const release = await takeTurn();
  let timer = null;
  try {
    if (ctrl.signal.aborted || entry.title) return;
    timer = setTimeout(() => ctrl.abort(), NAME_TIMEOUT_MS); // quietly, like any failure here
    const result = await provider.explain({ system, user, key, variant, signal: ctrl.signal, onText: () => {} });
    if (result?.cutOff) return; // a name that broke off is not a name
    const title = cleanName(result?.text);
    if (!title || entry.title || ctrl.signal.aborted) return;
    entry.title = title;
    entry.card.setTitle(title);
    if (entry.note) await persistNote(entry);
  } catch { /* named next time it is opened */ } finally {
    clearTimeout(timer);
    entry.naming = false;
    jobs.delete(job);
    release();
  }
}

// ---- asking the model ----------------------------------------------------


// Not when "Think harder" cannot read pictures and a box on one page has no
// text: it would get nothing to explain (a box over several pages is read in parts first).
const canThinkHarder = ({ selection }) =>
  getProvider().deepImage !== false || !!selection.text || selection.parts?.length > 1;

// The buttons under one kind's answer. without: names of the ones not wanted.
function kindActions(entry, mode, without = new Set()) {
  const k = kindOf(entry, mode);
  const list = [];
  // A chat follows from this exact answer, so the answer is replaced only when there is no chat.
  // A revealed solution (or working marked correct) does not count: it is replaced with the hints it followed.
  const replaceable = k.answer && k.chat.every(earned) && !k.chatJob;
  const remove = { label: "Delete explanation", run: (button) => deleteKind(entry, mode, button) };
  if (k.recorded && sampleGuide.noKey()) return tuckAway([...welcome.keyActions(), remove].filter((a) => !without.has(a.label))); // the rest need a key
  if (k.recorded && replaceable) list.push({ label: "Get a live answer", run: () => ask(entry, mode) }); // in place of Try again
  // Not for Hints: its chat box is always shown, so the button would only point at it.
  if (replaceable && !k.solution && mode !== "cards") list.push({ label: "Ask a follow-up", run: () => entry.card.section(mode).chat.open() });
  // Summary: the same lines again, one step shorter or longer (an answer already seen is not paid for twice),
  // or as another type. Never shorter than its type can be written.
  if (replaceable && mode === "summary") {
    const type = k.summaryType || DEFAULT_SUMMARY_TYPE;
    const at = k.summaryLength || DEFAULT_SUMMARY_LENGTH;
    const { text, parts } = entry.selection;
    const size = { lines: text, pages: parts?.length > 1 ? parts.length : 1 };
    const shorter = summaryStep(type, at, -1, size);
    const longer = summaryStep(type, at, 1, size);
    if (shorter) list.push({ label: "Shorter", run: () => ask(entry, mode, false, { length: shorter }) });
    if (longer) list.push({ label: "Longer", run: () => ask(entry, mode, false, { length: longer }) });
    list.push({
      label: "Other type…", choices: SUMMARY_TYPES.filter((t) => t.id !== type).map((t) => ({ id: t.id, label: t.label })),
      onChoose: (id) => {
        if (id !== "other") return ask(entry, mode, false, { type: id });
        const own = summaryOwn();
        if (own) return ask(entry, mode, false, { type: id, own });
        chooseForNote(entry);
      },
    });
  }
  // After a cut-off answer, the same request again (it was not saved), not "do better than this".
  // A reply with bare maths is not offered back as the one that was not good enough: it asks afresh, and not for a saved answer.
  const bare = hasBareMaths(k.answer);
  if (replaceable && !k.recorded) list.push({ label: "Try again", run: () => ask(entry, mode, !!(k.deep && (k.cutOff || bare)), { again: !k.cutOff && !bare, afresh: bare }) });
  if (!k.deep && replaceable && canThinkHarder(entry)) list.push({ label: "Think harder (slower)", run: () => ask(entry, mode, true) });
  // Hints: the hidden solution, only once every rung has been given.
  if (k.answer) list.push(remove);
  // The same check in another language, as a fold of its own beside this one.
  const others = kindLang(mode) && k.answer
    ? CODE_LANGUAGES.map((l) => ({ id: codeKind(l.id), label: codeLabel(l.id) })).filter((o) => !entry.card?.hasSection(o.id))
    : [];
  if (others.length) list.push({ label: "Test it in another language…", choices: others, onChoose: (other) => addKind(entry, other) });
  if (testing.showTiming()) {
    // Not for Hints: its one comparable request is the hidden solution.
    if (mode !== "hints") list.push({ label: "Compare models", run: () => compare(entry, mode) });
    if (k.lastSent) list.push({ label: "What was sent", run: () => showSent(entry, mode) });
  }
  // The message on these answers says to press Try again.
  return tuckAway(list.filter((a) => !without.has(a.label)), { keepRetry: !!k.cutOff || hasBareMaths(k.answer) });
}

// Development: the exact request behind an answer, as plain text.
const sentText = (sent) => [
  `Sent to ${sent.provider}, model ${sent.model}`,
  sent.summary,
  "",
  "=== Instruction ===",
  sent.system,
  "",
  "=== Request ===",
  sent.user,
  ...(sent.turns || []).flatMap((t) => ["", t.role === "user" ? "=== Reader ===" : "=== Model ===", t.text]),
  "",
  sent.image ? `=== Picture === ${sent.image}` : "=== No picture sent ===",
].join("\n");

function showSent(entry, mode) {
  showRequest(entry.card.section(mode).sentArea(), kindOf(entry, mode).lastSent);
}
function showRequest(area, lastSent) {
  if (!area.hidden) { area.hidden = true; return; }
  area.textContent = "";
  const bar = document.createElement("div");
  bar.className = "compare-bar";
  const title = document.createElement("p");
  title.className = "compare-status";
  title.textContent = "Exactly what was sent for this answer";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "btn small";
  copy.textContent = "Copy";
  copy.addEventListener("click", async () => {
    copy.textContent = (await copyText(sentText(lastSent))) ? "Copied" : "Could not copy";
    setTimeout(() => { copy.textContent = "Copy"; }, 2000);
  });
  bar.append(title, copy);
  const pre = document.createElement("pre");
  pre.className = "sent-text";
  pre.textContent = sentText(lastSent);
  area.append(bar, pre);
  area.hidden = false;
}

// A Summary and Flashcards are made from the lines themselves: all of their pages, and nothing after them.
const wholeLines = (mode) => mode === "summary" || mode === "cards";
const SHORT_REPLY_TOKENS = 1500; // a model that stops before this has room for only a few flashcards
const shortReply = (option) => !!option.output && option.output < SHORT_REPLY_TOKENS; // only some providers say

// Everything that is sent for one answer: the picture, the earlier text, the request.
// How much earlier text, and whether a picture goes, depend on the model in use.
// title: also ask for a name for the note.
// chat: the questions of a chat about that kind's answer, the new one included.
async function prepare(entry, mode, { title = false, unhelpful = "", chat = null, deep = false, solution = "", hintRung = 1, hintNext = false, hintShown = false, hintUnlocked = false, hintOwn = false, checking = 0, typed = "", forking = "", summaryLength: length = "", summaryType: sumType = "", summaryOwn: ownText = "", signal, onProgress = () => {},
  // The ones the request goes to, fixed when it was asked: Settings may change while it waits its turn.
  provider = getProvider(), key = loadKey(), option = modelChoice(), deepOption = deepChoice() } = {}) {
  const code = kindLang(mode);
  const language = answerLanguage();
  // A chat goes on in the style its answer was given in, whatever Settings says now.
  const style = chat ? kindOf(entry, mode).styleChoice || { id: "default", note: "" } : teachingStyle();
  const styled = styleUsed(mode, style); // "" when no style applies to this kind
  const { selection } = entry;
  if (!entry.image) entry.image = takePicture(selection); // a restored note takes it only when asked again
  const summarising = wholeLines(mode) && !chat;
  // Several pages: a box, or a highlight being summarised or made into cards, has a picture of each.
  const spread = selection.parts?.length > 1 && (selection.box || wholeLines(mode));
  // Those never go by a picture of only the first of their pages.
  const firstOnly = wholeLines(mode) && !selection.box && selection.lastPage > selection.firstPage && selection.parts?.length !== 1;
  // The model that answers must see the picture, or the request must not say there is one.
  const blind = option.image === false || (deep && provider.deepImage === false);
  const pictured = !blind && !spread && !firstOnly;
  const image = pictured ? await entry.image : null;
  if (pictured && !image) entry.image = null; // one that could not be taken is tried afresh next time
  const converting = mode === "latex" && !chat; // a transcription needs no surrounding text
  const read = spread ? await readSpread(entry, { provider, key, option, deep, oneGo: converting, signal, onProgress }) : { images: [] };
  const budgets = [testing.budget(), option.contextChars, summarising && SUMMARY_CONTEXT_CHARS].filter(Boolean);
  const context = await buildContext(docText, {
    page: selection.firstPage,
    linesText: selection.text,
    yTop: selection.region ? selection.region.y : undefined,
    // Its column, so a box or highlight in the right-hand column is placed there.
    xFrom: selection.region ? selection.region.x : undefined,
    xTo: selection.region ? selection.region.x + selection.region.w : undefined,
    yBottom: selection.region && !spread ? selection.region.y + selection.region.h : undefined,
    boxed: selection.box,
    mentions: chat?.join("\n"),
    scope: converting ? "off" : testing.contextScope(),
    budget: budgets.length ? Math.min(...budgets) : undefined,
  });
  // Not the text below a box: a summary would take it in as said.
  if (summarising) Object.assign(context, { after: "", long: false });
  // A box on a page with little selectable text (handwritten notes, a scan):
  // the surroundings are only in the picture, so the whole page goes too.
  const page = selection.firstPage;
  const sparse = docText && docText.pageEnd(page) - docText.pageStart(page) < SPARSE_PAGE_CHARS;
  let pageImage = null;
  if (selection.box && !spread && image && sparse && !converting && !summarising && testing.contextScope() === "auto") {
    entry.pageImage ||= viewer.capturePage(page, selection.region).catch(() => null);
    pageImage = await entry.pageImage;
  }
  // Rules for drawings sent with plain print only make a small model remark that there is none.
  if (selection.box && (image || read.images.length)) {
    const places = spread ? selection.parts : [{ page, region: selection.region }];
    entry.onlyPrint ||= Promise.all(places.map((part) => viewer.onlyPrint(part.page, part.region))).then((all) => all.every(Boolean)).catch(() => false);
  }
  // Only some providers cap a reply short, and say so with `output`.
  const room = ((deep && deepOption) || option).output;
  const { system, untitled, user, parts, stable, firstHint } = buildRequest({
    mode,
    ...(shortReply({ output: room }) && { cardRoom: 6 }),
    reader: readerLevel(),
    lines: spread && selection.box ? labelled(selection.parts) : selection.text,
    pieces: context.pieces,
    cited: context.cited,
    hasImage: !!image || read.images.length > 0,
    pages: spread ? selection.parts.length : 1,
    pictured: read.images.map((picture) => picture.page),
    notes: read.notes,
    boxed: !!selection.box,
    onlyPrint: !!(await orStopped(entry.onlyPrint, signal)),
    after: context.after,
    hasPageImage: !!pageImage,
    title,
    unhelpful,
    language,
    chat: !!chat,
    style: style.id,
    styleNote: style.note,
    summaryLength: length || (mode === "summary" ? kindOf(entry, mode).summaryLength : "") || DEFAULT_SUMMARY_LENGTH,
    summaryType: sumType || (mode === "summary" ? kindOf(entry, mode).summaryType : "") || DEFAULT_SUMMARY_TYPE,
    summaryOwn: ownText || (mode === "summary" ? kindOf(entry, mode).summaryOwn : "") || "",
    solution,
    hintRung,
    hintNext,
    hintShown,
    hintUnlocked,
    hintOwn,
    checking,
    typed,
    forking,
  });
  const sent = [
    `${(system.length + user.length).toLocaleString("en")} characters sent`,
    `context ${context.kind} (${context.earlier.length.toLocaleString("en")} characters, ${context.cited.length} cited results)`,
    image ? `image ${image.width}×${image.height}, ${Math.round(image.base64.length * 0.75 / 1024)} kB` : "no image",
    ...(read.images.length ? [`${read.images.length} page pictures`] : []),
    ...(read.notes ? [`read in parts first (${read.requests} more requests)`] : []),
    ...(pageImage ? [`page image ${pageImage.width}×${pageImage.height}`] : []),
    ...(context.after ? [`${context.after.length.toLocaleString("en")} characters after the box`] : []),
    `lines placed by ${context.found === "none" ? "nothing (whole page sent)" : context.found}`,
    `mode ${mode}`,
    ...(chat ? [`follow-up ${chat.length}`] : []),
    ...(checking ? [`checking ${checking} picture${checking === 1 ? "" : "s"} of working`] : []),
    ...(typed ? [`checking typed working (${typed.length.toLocaleString("en")} characters)`] : []),
    ...(forking ? ["solving along the reader's method"] : []),
    ...(title ? ["title asked for"] : []),
    ...(unhelpful ? ["try again (earlier answer sent)"] : []),
    ...(code ? [`code in ${code}`] : []),
    ...(styled ? [`style: ${styled}`] : []),
    ...(language && (chat || mode !== "latex") ? [`written in ${language}`] : []),
  ];
  // A box answered without its picture: the reader is told, as a figure is then only its labels.
  const wordsOnly = !selection.box || image || read.images.length || read.notes ? "" : blind ? "model" : "picture";
  return { system, untitled, user, parts, stable, image, pageImage, images: read.images, notes: read.notes, context, sent, option, styled, style, firstHint, wordsOnly };
}

// The pages of a long box or summary, ready to send, or notes on them.
function readSpread(entry, { provider, key, option, deep, oneGo, signal, onProgress }) {
  const { selection } = entry;
  const docId = doc.id;
  return readPages({
    parts: selection.parts,
    viewer, provider, option, oneGo, signal, onProgress,
    apiKey: key, // the provider's own: Settings may show another by now
    canSee: option.image !== false && (selection.box || testing.sendPicture()),
    notesOnly: deep && provider.deepImage === false,
    pagesPerRequest: testing.pagesPerRequest(),
    // Saved like answers, so a retry, another kind or a chat does not read them again.
    cache: {
      key: (request) => textDigest(JSON.stringify({ reading: docId, provider: provider.id, model: option.id, ...request })).catch(() => null),
      get: (key) => savedAnswer(key).catch(() => null),
      put: (key, result) => {
        if (signal.aborted || forgotten(entry)) return null;
        return saveAnswer(key, { text: result.text, model: result.model, provider: provider.id }).catch(() => {});
      },
    },
  });
}


// What tells two boxes apart when their words are the same (or none).
const boxPlace = (selection) => {
  const round = (region) => ["x", "y", "w", "h"].map((n) => Math.round(region[n] * 1000));
  if (selection.parts?.length > 1) return [doc.id, ...selection.parts.map((part) => [part.page, ...round(part.region)])];
  return [doc.id, selection.firstPage, ...round(selection.region)];
};

// Development: the same question to every model option, one after another.
async function compare(entry, mode) {
  const provider = getProvider();
  const key = loadKey();
  const chosen = modelChoice();
  const { selection } = entry;
  const area = entry.card.section(mode).compareArea();
  if (provider.needsKey && !key) {
    area.hidden = false;
    area.textContent = `Add your ${provider.name} key in Settings first.`;
    return;
  }
  const ctrl = new AbortController();
  const job = { ctrl, entry, undo: () => {} }; // answers already gathered stay on the card
  jobs.add(job);
  const release = await takeTurn();
  try {
    if (ctrl.signal.aborted) return;
    let prepared;
    try {
      prepared = await prepare(entry, mode, { signal: ctrl.signal, provider, key, option: chosen, onProgress: (text) => { area.hidden = false; area.textContent = text; } });
    } catch (err) {
      if (ctrl.signal.aborted) return;
      area.hidden = false;
      area.textContent = err instanceof CannotRead ? err.message : friendlyMessage(err, provider.name);
      return;
    }
    const { system, user, parts, stable, image, pageImage, images, sent, option } = prepared;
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
      request: { system, user, parts, stable, image, pageImage, images },
      footer: ["", "=== What was sent (same for every model) ===", sentText({
        provider: provider.name, model: "each of the above", summary: sent.join(" · "), system, user,
        image: picturesSent({ image, images }),
      })],
      header: [
        `${APP_NAME} model comparison · app ${window.MARGIN_VERSION} · ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
        `Lines: “${quoteOf(selection)}”`,
        `Page ${selection.firstPage} · ${sent.join(" · ")}`,
      ],
      signal: ctrl.signal,
      onStop: () => stopJob(job),
    });
  } finally {
    jobs.delete(job);
    release();
  }
}

const hasAnswer = (entry) => Object.values(entry.kinds).some((k) => k.answer);

class NoProblem extends Error {}
class CutShort extends Error {}
const KEPT = "The new answer was cut off before it finished, so the one you had was kept.";
const NO_PROBLEM =
  "There doesn't seem to be a problem to solve here, so there are no hints. Highlight the question itself, " +
  "or choose another kind of explanation, such as Intuition.";

// One kind of explanation for a note. deep = false: the fast model.
// deep = true: "Think harder" on a kind that already has an answer.
// again: "Try again", which shows the model the answer it is replacing.
// afresh: the same request again, passing over an answer saved for it.
// solved: { key, result }, the solution a failed try of Hints had already worked out.
async function ask(entry, mode, deep = false, { again = false, afresh = false, solved: solvedBefore = null, length = "", type: typeAsked = "", own: ownAsked = "", bulk = null } = {}) {
  const { card, selection } = entry;
  const fresh = !card.hasSection(mode);
  const section = card.section(mode); // made now, the first time this kind is asked
  if (fresh && mode !== "cards") placeNote(entry); // a note that was only cards is listed again
  if (fresh) {
    card.setActions(noteActions(entry)); // it leaves the "Add an explanation" menu
    refreshMenus(entry);
  }
  const k = kindOf(entry, mode);
  // However this was reached: never two requests at once, nor a new answer under a chat about the old one.
  if (k.busy || k.chatJob || (k.answer && k.chat.some((x) => !earned(x)))) {
    section.open();
    return;
  }
  section.setLabel(labelOf(entry, mode));
  const provider = getProvider();
  const key = loadKey();
  const previous = k.answer;
  // Summary: the length and type asked for (the buttons), else the ones it had, else the ones in the panel. A type
  // that cannot be written that short is written at its shortest (fit.raised, and the card says so).
  const had = !!k.answer;
  const wantedType = mode === "summary" ? typeAsked || k.summaryType || (had ? DEFAULT_SUMMARY_TYPE : summaryType()) : "";
  // "Other" is the reader's own description; with none, it is written as a paragraph.
  const own = wantedType === "other" ? tidyOwn(ownAsked || k.summaryOwn || (had ? "" : summaryOwn())) : "";
  const fit = mode === "summary"
    ? summaryFit(wantedType === "other" && !own ? DEFAULT_SUMMARY_TYPE : wantedType, length || k.summaryLength || (had ? DEFAULT_SUMMARY_LENGTH : summaryLength()))
    : null;
  const level = fit?.length || "";
  const wantTitle = !entry.title && !deep; // the first answer also names the note
  section.open();
  section.chat.hide(); // no questions about an answer while it is being replaced

  const restore = () => {
    section.setStatus(statusOf(k));
    section.setActions(kindActions(entry, mode));
    section.setState(previous ? "done" : "empty");
    if (previous) {
      section.setText(previous, sampleGuide.label(k));
      inviteAnswer(entry, mode); // its chat was hidden while it was being replaced
    }
  };
  const openSettings = { label: "Open Settings", run: () => settings.open() };
  const switchProvider = { label: "Choose another model or provider", run: () => settings.open("switch") };
  let workedOut = solvedBefore;
  const retry = { label: "Try again", primary: true, run: () => ask(entry, mode, deep, { again, afresh, solved: workedOut, length, type: typeAsked, own: ownAsked }) };
  // A kind that failed in a note that has (or had) other answers can be taken out.
  const removable = () => (entry.note || hasAnswer(entry) ? [{ label: "Remove", run: () => removeKind(entry, mode) }] : []);
  k.failure = "";
  const failed = (message, detail, actions) => {
    k.failure = message;
    if (previous) {
      section.setText(previous, sampleGuide.label(k));
      section.setStatus(message);
      section.setState("done");
      inviteAnswer(entry, mode); // as in restore
      // The answer is still there, and so are its buttons. This retry replaces their "Try again".
      const have = new Set([...actions.map((a) => a.label), ...(deep ? ["Think harder (slower)"] : ["Get a live answer"])]);
      actions = [...actions, ...kindActions(entry, mode, have)];
    } else {
      section.setMessage(message, detail);
      section.setState("failed");
      actions = [...actions, ...removable()];
    }
    section.setActions(actions);
  };

  if (wholeLines(mode) && selection.partial) {
    failed(
      "This highlight is too long to take in at one go: some of its pages were no longer loaded, so their words are missing. " +
      "Highlight up to about eight pages at a time, or press Draw a box and drag over them, which works for any number of pages.", "", [],
    );
    return;
  }
  if (provider.needsKey && !key) {
    // In the sample there are recorded explanations: only for a kind not answered yet, so none ever takes a live one's place.
    if (!previous && !deep && !bulk && await sampleGuide.answer(entry, mode, retry.run)) return;
    const [first, ...others] = welcome.keyActions(() => { if (!entry.removed && !forgotten(entry)) retry.run(); });
    // A run over the whole PDF shows the words without the buttons.
    failed(`To get explanations, add your ${provider.free ? "free " : ""}${provider.name} key${bulk ? " in Settings" : ""}.`, "",
      [{ ...first, primary: true }, ...others, { ...retry, primary: false }]);
    return;
  }
  const option = modelChoice();
  const deepModel = deepChoice() || { label: provider.deepLabel, model: provider.deepLabel, fallback: true };
  if (!selection.text && option.image === false) {
    failed(
      `The model in use (${option.label}) cannot read pictures, so it cannot explain a boxed region with no text. ` +
      "Choose a model that reads pictures, or another provider, in Settings.", "",
      [{ ...switchProvider, primary: true }, { ...retry, primary: false }],
    );
    return;
  }
  // A box over several pages is read in parts first by the ordinary model, so
  // "Think harder" can answer from those notes; one picture on its own cannot be.
  if (deep && !canThinkHarder(entry)) {
    failed(
      `“Think harder” with ${provider.name} cannot read pictures, so it cannot explain a boxed region with no text. ` +
      "Choose another provider in Settings for a deeper answer.", "",
      [{ ...switchProvider, primary: true }],
    );
    return;
  }

  const ctrl = new AbortController();
  k.busy = true;
  // Stopped: this kind goes back to what it had, or says it stopped.
  const job = {
    ctrl, entry, mode,
    undo: () => {
      k.busy = false;
      if (previous) restore();
      else failed("Stopped. Try again when you are ready.", "", [retry]);
    },
  };
  jobs.add(job);
  const waiting = jobs.size > 1;

  section.setTiming("");
  section.setState("busy");
  let started = performance.now();
  let firstAt = null;
  let streamed = "";
  let ticker = null;
  let reading = ""; // what is being read first, for a box over many pages
  let queued = waiting; // until its turn comes
  let setAsking = () => {};
  const stopButton = [{ label: "Stop", run: () => stopJob(job) }];
  // An ordinary request offers Stop while it waits its turn, or once it has run
  // longer than an answer should take; once offered, it stays until the end.
  let stopTimer = null;
  const offerStopLater = () => {
    stopTimer = setTimeout(() => { if (k.busy && !ctrl.signal.aborted) section.setActions(stopButton); }, STOP_AFTER_MS);
  };
  // Stopped while still waiting, it never reaches `finally`: its timers go now.
  ctrl.signal.addEventListener("abort", () => { clearInterval(ticker); clearTimeout(stopTimer); });
  if (deep) {
    // Show the wait in seconds, with a way out.
    section.setActions(stopButton);
    let asking = deepModel.model;
    const tick = () => {
      if (firstAt !== null || ctrl.signal.aborted) return;
      if (queued) { section.setStatus("Waiting for the explanation before it to finish", true); return; }
      if (reading) { section.setStatus(reading, true); return; }
      const waited = Math.round((performance.now() - started) / 1000);
      section.setStatus(`Thinking harder with ${asking}: ${waited} s so far. This is slower and can take a minute or more`, true);
    };
    tick();
    ticker = setInterval(tick, 1000);
    setAsking = (name) => { asking = name; tick(); };
  } else {
    section.setActions(waiting ? stopButton : []);
    section.setStatus("");
    section.loading(waiting ? "Waiting for the explanation before it to finish" : "Thinking");
  }

  const release = await takeTurn();
  try {
    if (ctrl.signal.aborted) return;
    if (waiting && !deep) section.loading("Thinking");
    bulk?.alive(); // its turn: the time without a reply counts from here
    if (!deep && !waiting) offerStopLater();
    started = performance.now(); // timings leave out the wait
    queued = false;
    if (deep) setAsking(deepModel.model); // the seconds count from here
    const onProgress = (text) => {
      if (ctrl.signal.aborted) return;
      reading = text;
      bulk?.note(text); // a section's own card is not listed: the run's line says it
      if (deep) section.setStatus(text, true);
      else {
        section.loading(text);
        section.setActions(stopButton);
      }
    };
    const { system, untitled, user, parts, stable, image, pageImage, images, notes, context, sent, styled, style, firstHint, wordsOnly } =
      await prepare(entry, mode, { title: wantTitle, unhelpful: again ? previous : "", deep, summaryLength: level, summaryType: fit?.type || "", summaryOwn: own, signal: ctrl.signal, onProgress, provider, key, option, deepOption: deepModel });
    if (ctrl.signal.aborted) return;
    if (wordsOnly && !selection.text) throw new CannotRead("The picture of this box could not be taken, so there was nothing to send. Try again, or draw the box again.");
    if (reading) {
      reading = "";
      started = performance.now();
      if (!deep) section.loading("Thinking"); // its Stop stays: reading many pages already took a while
    }
    k.lastSent = {
      provider: provider.name,
      model: deep ? deepModel.label : option.label,
      summary: sent.join(" · "),
      system, user,
      image: picturesSent({ image, pageImage, images }),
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
      streamed += delta;
      bulk?.alive();
      const { body, title } = splitTitle(dropBoxMark(streamed, { arriving: true }), wantTitle);
      if (title && !entry.title) { entry.title = title; card.setTitle(title); } // as soon as it arrives
      const shown = mode === "hints" ? stripRung(hintBody(body, { arriving: true }), { arriving: true }) : body; // a stray [[hint 1]] is not shown
      if (!shown) return; // still on the title line: "Thinking" stays
      if (firstAt === null) {
        firstAt = performance.now();
        if (deep) section.setStatus("Deeper answer arriving", true);
      }
      section.setText(shown); // the first words replace "Thinking" or the old answer
    };
    // Hints sends two requests: reqSystem and listen are the current one's.
    let reqSystem = system;
    let listen = onText;
    let heard = false; // anything has arrived, shown or not
    const send = (level, signal) =>
      provider.explain({ system: reqSystem, user, parts, stable, image, pageImage, images, key, deep: level, variant: option.id, deepVariant: deepModel.id, signal, onText: (delta) => { heard = true; listen(delta); } })
        .catch(keepPartial(signal));

    // bulk: one of many sections, so a per-minute limit is waited out.
    const explainOnce = (level, signal) => (notes || bulk
      ? waitingForLimit(() => send(level, signal), signal, () => onProgress(`${provider.name}'s limit for this minute is reached. Waiting, then answering`))
      : send(level, signal));
    // The identity of this exact request. The picture is not in it: with
    // highlighted text it just shows the same lines. A drawn box is known by
    // document, page and position instead, since two scans can send the same
    // words (none) for the same position.
    const region = selection.box && selection.region ? boxPlace(selection) : null;
    const digest = (model, asSystem) => textDigest(JSON.stringify({ provider: provider.id, model, system: asSystem, user, region })).catch(() => null);
    // The recommended "Think harder" model keeps the key it always had, so saved answers still match.
    const keyModel = deep ? (deepModel.id === (provider.deepModels || [])[0]?.id ? "think-harder" : "think-harder:" + deepModel.id) : option.id;
    const requestKey = await digest(keyModel, system);
    // Answers are saved without the title instruction, which only a note's first request carries:
    // or the same answer asked for again later would not be found.
    const answerKey = untitled === system ? requestKey : await digest(keyModel, untitled);
    if (ctrl.signal.aborted) return;
    // older: the key with the title instruction, under which answers were saved before.
    const lookUp = async (key, older) => {
      const hit = key ? await savedAnswer(key).catch(() => null) : null;
      if (hit || !older || older === key) return hit;
      const old = await savedAnswer(older).catch(() => null);
      if (old && key) saveAnswer(key, old).catch(() => {});
      return old;
    };

    // A new note asked exactly as an existing one was: show that note instead. A summary must also still be
    // what is asked for now: that note may since have been made longer or changed type.
    if (!deep && !entry.note && !entry.own && !card.ownText() && !hasAnswer(entry) && requestKey) {
      const asked = { summaryLength: level, summaryType: fit?.type, summaryOwn: own };
      const twin = [...entries.values()].find((e) => e !== entry && Object.values(e.kinds).some((x) =>
        x.requestKey === requestKey && (mode !== "summary" || sameSummary(x, asked))));
      if (twin) {
        // Kinds chosen on this card while it waited are asked on the note that takes its place.
        const chosen = [...jobs].filter((j) => j.entry === entry && j.mode && j !== job && !j.stopped).map((j) => j.mode);
        dropJobs(entry);
        entry.removed = true;
        card.remove();
        if (entry.title) { // the name they typed here goes with them, as in sampleguide.js
          const was = twin.title;
          const name = (text) => { twin.card.setTitle(text); renameNote(twin, text); };
          name(entry.title);
          if (was) sidebar.notice(`Renamed “${was}” to “${entry.title}”.`, { label: "Undo", run: () => { if (!twin.removed && !forgotten(twin)) name(was); } });
        }
        twin.card.reveal();
        if (twin.card.hasSection(mode)) twin.card.section(mode).open();
        for (const other of new Set(chosen)) addKind(twin, other);
        return;
      }
    }

    // Asked before (here or in another visit): reuse the saved answer, send nothing.
    // Hints trying again solves afresh rather than reading the last attempt.
    const fresh = mode === "hints" && again;
    let saved = fresh || (afresh && mode !== "hints") ? null : await lookUp(answerKey, requestKey); // for Hints, the solution
    if (ctrl.signal.aborted) return;

    let result;
    let deepNote = "Deeper answer";
    let cacheKey = answerKey; // where this answer is saved: for Hints, the first hint's own request
    let solution = "";
    let solving = false;
    let fellBack = false;
    // One answer from the model in use; "Think harder" falls back to the
    // provider's quicker model if the strong one has produced nothing after a set wait.
    const fetchAnswer = async () => {
      if (!deep) return explainOnce(false, ctrl.signal);
      const { result } = await askStrong({
        provider, deepModel, signal: ctrl.signal, send: explainOnce, heard: () => heard,
        onFallback: (waitMs) => {
          // For Hints, a fallback in the solution matters more than one in the first hint.
          if (!fellBack) {
            fellBack = true;
            deepNote =
              `${deepModel.model} had not started after ${Math.round(waitMs / 1000)} seconds, ` +
              `so ${solving ? "the solution behind these hints" : "this answer"} is from ${provider.deepFallbackLabel}`;
          }
          setAsking(provider.deepFallbackLabel);
        },
      });
      return result;
    };

    if (mode === "hints") {
      // Step 1: a full solution, in a request of its own whose reply is never
      // shown. Saved under this request's key, like any answer.
      let solved = saved || (workedOut?.key === requestKey ? workedOut?.result : null);
      if (!solved) {
        listen = () => {};
        solving = true;
        const r = await fetchAnswer();
        solving = false;
        if (ctrl.signal.aborted) return;
        if (r.cutOff || !String(r.text ?? "").trim()) {
          throw new CannotRead("The model could not finish working out a solution, so no hint was given. Try again, or choose another model in Settings.");
        }
        if (r.text.trim().length < 200 && /\bNO_PROBLEM\b/.test(r.text)) throw new NoProblem(); // not saved, so Try again looks afresh
        solved = { text: r.text, model: r.model, thinking: r.thinking, provider: provider.id, ...(fellBack && { deepNote }) };
        if (requestKey) saveAnswer(requestKey, solved).catch(() => {});
      }
      if (solved.deepNote) { deepNote = solved.deepNote; fellBack = true; }
      workedOut = { key: requestKey, result: solved };
      setAsking(deepModel.model); // the hint is tried with the stronger model again
      solution = tidyReply(solved.text).trim();
      // Step 2: the first hint, written from it, shown as it arrives.
      reqSystem = firstHint(solution);
      listen = onText;
      heard = false;
      k.lastSent = { ...k.lastSent, system: system + "\n\n----- then, for the first hint, with the solution -----\n\n" + firstHint(HIDDEN_SOLUTION) };
      const hintModel = deep ? "think-harder:" + deepModel.id : option.id;
      cacheKey = await digest(hintModel, firstHint(solution, false));
      saved = fresh || afresh ? null : await lookUp(cacheKey, await digest(hintModel, reqSystem));
      if (ctrl.signal.aborted) return;
    }
    if (saved) {
      firstAt = performance.now();
      result = { text: saved.text, model: saved.model, thinking: saved.thinking, savedAt: saved.savedAt, streamed: true };
      if (!fellBack) deepNote = saved.deepNote || deepNote;
    } else {
      result = await fetchAnswer();
    }
    if (ctrl.signal.aborted) return;
    const done = performance.now();
    if (typeof result?.text !== "string" || !result.text) throw new Error("the provider returned no text");
    // The saved answer keeps the title line, so a later identical request gets the name too.
    // A saved one may have it even when no title is wanted now.
    const raw = result.text;
    const split = splitTitle(dropBoxMark(raw), wantTitle || !!saved);
    const body = tidyReply(mode === "hints" ? stripRung(hintBody(split.body)) : split.body);
    if (!body.trim()) throw new Error("the provider returned no text");
    if (result.cutOff && previous && (!k.cutOff || body.length < previous.length)) throw new CutShort();
    if (mode === "cards") { review.keep(); savedDeck.keep(); } // a card being written on is one to keep
    const made = mode === "cards" ? remadeCards(k, body, !!result.cutOff) : null;
    if (made?.problem) throw new CannotRead(made.problem);
    if (split.title && !entry.title) {
      entry.title = split.title;
      card.setTitle(entry.title);
    }
    // A revealed solution, or working marked correct, belongs to the hints being replaced. No other chat is ever dropped here.
    if (mode === "hints" && k.chat.length && k.chat.every(earned)) {
      k.chat = [];
      section.chat.show(k.chat);
    }
    Object.assign(k, {
      answer: body, recorded: null, deep, deepNote: deep ? deepNote : "", busy: false, out: [], study: {}, fresh: [], ...made, cutOff: !!result.cutOff, wordsOnly, style: styled, styleChoice: styled ? style : null, summaryLength: level, summaryType: fit?.type || "", summaryOwn: own, summaryRaised: !!fit?.raised,
      // Hints: a new first hint starts the ladder again, with its own solution.
      ...(mode === "hints" && { solution, rung: 1, branch: null }),
      take: (k.take || 0) + 1, // a replacement is a new take, even with the same words
      provider: provider.name, model: result.model,
      // A replaced answer keeps the first key (a new highlight of the same lines asks that), so it is still a twin.
      requestKey: previous && !k.recorded ? k.requestKey || requestKey : requestKey,
    });
    section.setLabel(labelOf(entry, mode));
    section.setText(k.answer);
    section.setStatus(statusOf(k));
    section.setState("done");
    if (testing.showTiming()) {
      section.setTiming([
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
        ...(result.cutOff ? ["cut off"] : []),
        ...(result.cache ? [result.cache] : []),
        ...sent,
        deep ? "think harder" : `model choice: ${option.id}`,
        `app ${window.MARGIN_VERSION || "version unknown"}`,
      ].join(" · "));
    }
    // Not kept if its maths came without dollar signs: asking again must really ask again.
    if (cacheKey && !saved && !result.cutOff && !hasBareMaths(raw)) {
      saveAnswer(cacheKey, { text: raw, model: result.model, thinking: result.thinking, provider: provider.id, deepNote: k.deepNote }).catch(() => {});
    }
    // A section with nothing to ask about (a contents page) leaves no note. Its reply is saved
    // above, so running again does not pay for it twice.
    if (bulk && !entry.note && !parseCards(body).length) {
      k.empty = true;
      discardNote(entry);
      return;
    }
    await persistNote(entry);
    if (entry.removed) return; // another tab had made the same note
    if (mode === "cards" && !bulk) cardsArrived(entry); // they have left Notes
    section.setActions(kindActions(entry, mode));
    inviteAnswer(entry, mode);
    if (!entry.title) nameNote(entry); // the model left out the title line
  } catch (err) {
    if (ctrl.signal.aborted || err?.name === "AbortError") return;
    k.busy = false;
    const actions = [retry];
    if (err?.kind === "key") actions.push(openSettings);
    if (suggestsSwitch(err)) actions.push(switchProvider);
    if (testing.showTiming() && k.lastSent) actions.push({ label: "What was sent", run: () => showSent(entry, mode) });
    if (err instanceof CutShort) failed(KEPT, "", actions);
    else if (err instanceof NoProblem) failed(NO_PROBLEM, "", actions);
    else if (err instanceof CannotRead) failed(err.message, "", [...actions, switchProvider]);
    else failed(friendlyMessage(err, provider.name), err?.detail || "", actions);
  } finally {
    clearInterval(ticker);
    clearTimeout(stopTimer);
    jobs.delete(job);
    release();
  }
}

// ---- follow-up questions ---------------------------------------------------
// Each kind's answer can have a chat under it. A question is sent with the
// same lines, picture and document text, then the answer and the chat so far.
// An exchange is kept once its reply is complete; otherwise the question goes
// back in the box.

// started: the exchange is already shown (Hints for my method, whose reply is this hint).
async function askFollowUp(entry, mode, question, { next = false, started = false } = {}) {
  const { card, selection } = entry;
  const k = kindOf(entry, mode);
  if (!k.answer || k.chatJob) return;
  const section = card.section(mode);
  const view = section.chat;
  const provider = getProvider();
  const key = loadKey();
  const option = modelChoice();
  const openSettings = { label: "Open Settings", run: () => settings.open() };
  const switchProvider = { label: "Choose another model or provider", run: () => settings.open("switch") };

  // Every hint given, or working marked correct: asking for the solution is the same as pressing its button, and needs no request.
  if (!next && k.solution && unlocked(k) && !solutionShown(k) && asksForSolution(question)) {
    view.clearBox();
    hints.showSolution(entry, mode, question);
    return;
  }
  if (started) view.loading(jobs.size > 0 ? "Waiting for the request before it to finish" : "Thinking");
  else view.start(question, jobs.size > 0, { typed: !next });
  if (provider.needsKey && !key) {
    view.giveUp(`To ask follow-up questions, add your ${provider.free ? "free " : ""}${provider.name} key in Settings.`, { bad: true });
    view.setActions([openSettings]);
    return;
  }
  if (!selection.text && option.image === false) {
    view.giveUp(
      `The model in use (${option.label}) cannot read pictures, so it cannot answer questions about a boxed region with no text. ` +
      "Choose a model that reads pictures, or another provider, in Settings.",
      { bad: true },
    );
    view.setActions([switchProvider]);
    return;
  }

  const ctrl = new AbortController();
  const job = { ctrl, entry, mode, undo: () => {} };
  const settle = () => {
    if (k.chatJob !== job) return;
    k.chatJob = null;
    section.setActions(kindActions(entry, mode));
    hints.hintButtons(entry, mode);
  };
  // On abort rather than in undo: a dropped job gets no undo, and a waiting one
  // would otherwise look busy until its turn came.
  ctrl.signal.addEventListener("abort", () => {
    settle();
    view.giveUp(next ? "Stopped." : "Stopped. Your question is back in the box.");
  });
  k.chatJob = job;
  jobs.add(job);
  section.setActions(kindActions(entry, mode));
  hints.hintButtons(entry, mode);
  // The note can go (deleted, or all notes deleted) while the question waits.
  const gone = () => ctrl.signal.aborted || !card.el.isConnected;
  let lastSent = null;
  const sentAction = () => (testing.showTiming() && lastSent
    ? [{ label: "What was sent", run: () => showRequest(view.sentArea(), lastSent) }]
    : []);

  const release = await takeTurn();
  try {
    if (gone()) return;
    view.loading("Thinking");
    const started = performance.now();
    const questions = [...k.chat.map((x) => x.question), question];
    // Hints: the button, or a typed request for one, is the next rung; anything else stays on this one.
    const rung = k.rung || 1;
    const nextRung = !!k.solution && !solutionShown(k) && rung < HINT_RUNGS &&
      (next || asksForHint(question));
    const { system, user, parts, stable, image, pageImage, images, sent } =
      await prepare(entry, mode, { chat: questions, solution: k.solution, hintShown: solutionShown(k), hintUnlocked: unlocked(k), hintOwn: !!k.branch, hintRung: rung, hintNext: nextRung && (next ? "button" : "typed"), signal: ctrl.signal, provider, key, option, onProgress: (text) => { if (!gone()) view.loading(text); } });
    if (gone()) return;
    const { turns, trimmed } = chatTurns({ explanation: k.answer, chat: k.chat.map(asTalk), question, budget: chatBudget(option.contextChars) });
    lastSent = {
      provider: provider.name,
      model: option.label,
      summary: sent.join(" · "),
      system: k.solution && !solutionShown(k) ? system.replace(inTags(k.solution), inTags(HIDDEN_SOLUTION)) : system,
      user, turns,
      image: picturesSent({ image, pageImage, images }),
    };
    // The document is part of it: two scans can give the same words (none) and the same box.
    const region = !selection.box ? null : selection.parts?.length > 1 ? boxPlace(selection) : selection.region;
    const requestKey = await textDigest(JSON.stringify({
      provider: provider.id, model: option.id, system, user, turns, doc: doc.id, page: selection.firstPage, region,
    })).catch(() => null);
    const saved = requestKey ? await savedAnswer(requestKey).catch(() => null) : null;
    if (gone()) return;

    let streamed = "";
    let firstAt = null;
    const result = saved || await provider.explain({
      system, user, turns, parts, stable, image, pageImage, images, key, variant: option.id, signal: ctrl.signal,
      onText: (delta) => {
        if (gone()) return;
        streamed += delta;
        const shown = k.solution ? stripRung(hintBody(streamed, { arriving: true, tagged: nextRung }), { arriving: true }) : streamed; // a stray [[hint N]] is not shown
        if (!shown.trim()) return;
        firstAt ??= performance.now();
        view.setText(shown);
      },
    }).catch(keepPartial(ctrl.signal));
    if (gone()) return;
    const reply = tidyReply(k.solution ? stripRung(hintBody(String(result?.text ?? ""), { tagged: nextRung })) : result?.text).trim();
    if (!reply) throw new Error("the provider returned no text");
    const answer = result.cutOff ? reply + "\n\n" + CHAT_CUT_OFF : reply;
    const climbed = nextRung && !result.cutOff;
    if (climbed) k.rung = Math.max(k.rung || 1, rung + 1); // counted only once the whole hint has arrived
    const done = performance.now();

    const caption = climbed ? `Hint ${k.rung}` : ""; // shown above it, and kept, so the reader can find their place
    k.chat = [...k.chat, { question, answer, ...(caption && { caption }), provider: provider.name, model: result.model }];
    settle();
    section.setStatus(statusOf(k));
    inviteAnswer(entry, mode);
    view.finish(answer, [
      nextRung && !climbed ? "That hint was cut off, so it was not counted. Press Next hint to get it again." : "",
      trimmed ? "This chat is long, so some of the older messages were shortened or left out of what was sent." : "",
    ].filter(Boolean).join(" "), caption);
    if (testing.showTiming()) {
      view.setTiming([
        ...(saved ? [`From saved answers (first asked ${shortDate(saved.savedAt)}); nothing was sent`] : []),
        `First words ${seconds((firstAt ?? done) - started)}`,
        `full answer ${seconds(done - started)}`,
        provider.name,
        result.model ?? "model not reported",
        ...(result.cutOff ? ["cut off"] : []),
        ...(result.cache ? [result.cache] : []),
        ...sent,
      ].join(" · "));
    }
    view.setActions(sentAction());
    if (requestKey && !saved && !result.cutOff) {
      saveAnswer(requestKey, { text: result.text, model: result.model, thinking: result.thinking, provider: provider.id }).catch(() => {});
    }
    await persistNote(entry);
  } catch (err) {
    if (gone() || err?.name === "AbortError") return;
    settle();
    view.giveUp(err instanceof CannotRead ? err.message : friendlyMessage(err, provider.name), { detail: err?.detail, bad: true });
    view.setActions([
      ...(err?.kind === "key" ? [openSettings] : []),
      ...(suggestsSwitch(err) ? [switchProvider] : []),
      ...sentAction(),
    ]);
  } finally {
    jobs.delete(job);
    release();
  }
}


function clearChat(entry, mode, button) {
  const label = kindLabel(mode);
  confirmThen(button, `Are you sure you want to clear the chat about “${label}” in “${nameOf(entry)}”?`, "Clear chat", () => {
    const k = entry.kinds[mode];
    // A revealed Hints solution, or working marked correct, was earned on the ladder, which is kept: it stays too.
    if (entry.removed || !k?.chat.some((x) => !earned(x)) || k.chatJob) return;
    const before = k.chat;
    const kept = before.filter(earned);
    const answered = k.answer;
    const take = k.take;
    const show = () => {
      const section = entry.card.section(mode);
      section.chat.show(k.chat);
      section.setStatus(statusOf(k));
      section.setActions(kindActions(entry, mode));
      inviteAnswer(entry, mode);
      persistNote(entry);
    };
    k.chat = kept;
    show();
    sidebar.open();
    sidebar.notice(`Cleared the chat about “${label}” in “${nameOf(entry)}”.`, {
      label: "Undo",
      run: () => {
        // Not into a deleted explanation, nor under one that has been replaced since.
        if (!entry.card.el.isConnected || entry.kinds[mode] !== k || k.answer !== answered || k.take !== take) return;
        // The chat belongs to this answer: bringing it back calls off replacing it.
        if (k.busy) for (const job of [...jobs]) if (job.entry === entry && job.mode === mode) stopJob(job);
        k.chat = [...before, ...k.chat.filter((x) => !before.some((y) => same(x, y)))]; // and anything asked since, here or in another tab
        show();
      },
    });
  });
}

// Saving notes, merging another tab's changes, and deleting with Undo. era and doc change, so they are read when used.
const { persistNote, removeNote, inTurn } = createPersistence({
  storageProblem, forgotten, entries, noteActions, refreshExport, showAnswer, refreshMenus, markers, markerOf, restoreCard, discardNote, sidebar,
  get era() { return era; },
  get doc() { return doc; },
});

// Hints (the next hint, checking the reader's working, hints for their own method, the full solution).
// What they take from here is passed in; the open document is read when needed, as it can change.
const hints = createHints({
  askFollowUp, kindActions, inviteAnswer, persistNote, prepare, boxPlace, showRequest, settings,
  get doc() { return doc; },
});

// The sample PDF read without a key.
const sampleGuide = createSampleGuide({
  entries, sidebar, viewer, forgotten, hasAnswer, noteActions, kindActions, addKind, removeKind, startNote, discardNote, showAnswer, persistNote,
  keyActions: (then) => welcome.keyActions(then),
  get doc() { return doc; },
});
$("settingsDialog").addEventListener("close", () => sampleGuide.refresh());
// A key was saved with the steps on the start screen, or in the window over a PDF. had: it was there already, and is now in use.
function keySaved(provider, had = false) {
  sampleGuide.refresh();
  if (!viewer.hasDocument()) return;
  sidebar.notice(had ? `Explanations now come from ${provider.name}, with the key you saved before.`
    : `Your ${provider.name} key works. Highlight anything, here or in a PDF of your own, for a live answer.`);
}

// Everything is wired up (tests wait for this).
document.documentElement.dataset.ready = "1";
