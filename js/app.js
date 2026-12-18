// Wires the page together: opening a PDF, the toolbar, and highlight -> explanation card.
import { createViewer, pageInnerBox } from "./viewer.js";
import { createSidebar, mac } from "./sidebar.js";
import { createBoxSelect } from "./boxselect.js";
import { createThumbs } from "./thumbs.js";
import { readPages, waitingForLimit, labelled, CannotRead } from "./reading.js";
import { createDocText } from "./doctext.js";
import { buildContext } from "./context.js";
import { buildRequest, styleUsed, stripRung, readCheck, readFork, asksForHint, asksForSolution, HINT_RUNGS, chatBudget, chatTurns, splitTitle, nameRequest, cleanName, MODES, ALL_KINDS, CODE_LANGUAGES, codeKind, codeLabel, kindLang, kindLabel } from "./prompt.js";
import { getProvider, isMock } from "./providers/index.js";
import { testing } from "./testing.js";
import { runCompare, copyText } from "./compare.js";
import { tidyReply } from "./math.js";
import { APP_NAME } from "./name.js";
import { initWelcome } from "./welcome.js";
import { mergeNote, same, earned, VERDICT_WORDS, createMarkers, notesToMarkdown, download } from "./notes.js";
import {
  notesFor, noteById, saveNote, deleteNote, countNotes, savedAnswer, saveAnswer, deleteEverything, watchDeletions, watchNotes,
  askToKeep, fileDigest, textDigest, newId,
} from "./store.js";
import { friendlyMessage, suggestsSwitch } from "./providers/errors.js";
import {
  initSettings, loadKey, modelChoice, deepChoice, isAutoExplain, readerLevel, currentMode, setMode,
  chooseModeAfter, confirmDelete, setConfirmDelete, pictureOverPdf, answerLanguage, codeLanguageChoice, teachingStyle,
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
const NAME_TIMEOUT_MS = 30000; // a note's name is asked unseen, and must not hold up the requests behind it

const settings = initSettings({ onLanguage: () => refreshLabels(), onTiming: () => refreshActions() });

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
});

// ---- saved notes ---------------------------------------------------------
// Every finished explanation is saved as a note in this browser (store.js),
// tied to the document by a digest of the file's bytes. Reopening the same PDF
// brings its notes back as cards, with a marker beside each passage.

let doc = { id: null, name: "" }; // the open document
const entries = new Map();          // note id -> the card's entry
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
function confirmThen(button, question, yesLabel, run) {
  if (!confirmDelete()) { run(); return; }
  deleteTarget = run;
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
$("deleteTipNo").addEventListener("click", hideDeleteTip);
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
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !deleteTip.hidden) hideDeleteTip(); });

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
  tip.style.top = (flip ? above : below) + "px";
  tip.style.left = left + "px";
  tip.style.setProperty("--arrow-x", centre - left + "px");
}

const shortDate = (ms) => {
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-GB", sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
};
const markerOf = (note) => ({ id: note.id, anchor: note.selection.anchor, label: note.title || quoteOf(note.selection) });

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

// Notes saved before notes held several kinds had one answer each:
// { mode, answer, deep, deepNote, provider, model, requestKey }.
// Code answers were all kept under "python", with the language in `lang`.
function migrate(note) {
  if (note.answers) {
    const py = note.answers.python;
    if (!py?.lang || py.lang === "python" || !kindLang(codeKind(py.lang))) return note;
    const { python, ...answers } = note.answers;
    return { ...note, answers: { [codeKind(py.lang)]: py, ...answers } };
  }
  const { mode, answer, deep, deepNote, provider, model, requestKey, ...rest } = note;
  return { ...rest, title: note.title || "", answers: answer ? { [mode || MODES[0].id]: { answer, deep, deepNote, provider, model, requestKey } } : {} };
}

// The card for a note: new (open, nothing asked yet) or saved (closed, with its answers).
// Where a note sits in the list: its page, then how far down the page it starts.
function orderOf(selection) {
  const tops = (selection.anchor?.marks || []).map((m) => m.y).filter((y) => y >= 0 && y < 1);
  return selection.firstPage + (tops.length ? Math.min(...tops) : 0) * 0.999;
}

function makeCard(entry, { when, open = false } = {}) {
  const { selection } = entry;
  entry.era = era;
  entry.doc = doc;
  const card = sidebar.addNote({
    quote: quoteOf(selection),
    title: entry.title,
    page: selection.firstPage,
    lastPage: selection.parts?.length > 1 ? selection.lastPage : undefined,
    when,
    kinds: ALL_KINDS,
    onJump: () => viewer.showPassage(selection.anchor, selection.box ? selection.parts : []),
    onOpenKind: (mode) => openKind(entry, mode),
    onOpen: () => nameNote(entry),
    onRename: (text) => renameNote(entry, text),
    onPicture: () => showPicture(entry),
    onClose: (button) => closeNote(entry, button),
    chat: {
      send: (mode, text) => askFollowUp(entry, mode, text),
      stop: (mode) => stopJob(kindOf(entry, mode).chatJob),
      clear: (mode, button) => clearChat(entry, mode, button),
      check: (mode, pictures) => checkWorking(entry, mode, pictures),
      checkState,
      openSettings: () => settings.open("provider"),
    },
    order: orderOf(selection),
    open,
  });
  entry.card = card;
  card.el.addEventListener("pointerdown", () => selectNote(entry));
  card.el.addEventListener("focusin", () => selectNote(entry));
  card.setActions(noteActions(entry));
  return card;
}

const kindFrom = (a) => ({ answer: a.answer, deep: !!a.deep, deepNote: a.deepNote || "", cutOff: !!a.cutOff, style: a.style || "", styleChoice: a.styleChoice || null, solution: a.solution || "", rung: a.rung || 0, branch: a.branch || null, provider: a.provider, model: a.model, requestKey: a.requestKey, chat: a.chat || [] });
function restoreCard(saved) {
  const note = migrate(saved);
  const entry = { selection: note.selection, note, title: note.title, kinds: {}, card: null, image: null }; // the picture is taken again only if needed
  makeCard(entry, { when: shortDate(note.updatedAt || note.createdAt) });
  if (note.thumb) entry.card.setThumb(note.thumb);
  for (const [mode, a] of Object.entries(note.answers)) {
    Object.assign(kindOf(entry, mode), kindFrom(a));
    showAnswer(entry, mode);
  }
  entry.base = contentOf(entry);
  entry.card.setActions(noteActions(entry)); // the menu lists only kinds without a fold
  refreshMenus(entry);
  entries.set(note.id, entry);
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
  if (text) section.setText(k.answer);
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
  hintButtons(entry, mode);
  if (k.rung) chat?.invite(solutionShown(k) ? "Ask about the solution" : "Tell me what you tried, or ask about the hints");
  else if (k.styleChoice?.id === "socratic") chat?.invite("Your answer to the question, or your own question");
  else chat?.setHint("");
}

// Hints, under the chat box where the reader is: the next rung; the hidden
// solution once every rung has been given or their working was marked
// correct; and after a check, the hint that covers their first wrong step.
// None while a reply arrives.
function hintButtons(entry, mode) {
  const k = kindOf(entry, mode);
  const chat = entry.card.section(mode)?.chat;
  if (!k.solution || solutionShown(k) || k.chatJob) { chat?.setNext([]); return; }
  const rung = k.rung || 1;
  const see = hintPointedTo(k);
  const solution = unlocked(k) && { label: "Show the full solution", run: () => showSolution(entry, mode) };
  const look = see && see <= rung && { label: `Look at Hint ${see} again`, run: () => showHint(entry, mode, see) };
  const fork = forkable(k) && { label: "Hints for my method", run: () => forkHints(entry, mode) };
  const next = rung < HINT_RUNGS && { label: `Next hint (${rung + 1} of ${HINT_RUNGS})`, run: () => askFollowUp(entry, mode, "Next hint, please.", { next: true }) };
  const items = [solution, fork, look, next].filter(Boolean);
  if (items.length) items[0] = { ...items[0], primary: true };
  chat?.setNext(items, fork ? FORK_NOTE : see > rung ? `Hint ${see} covers this step.` : "");
}

// The solution may be shown: every rung given, or a check marked the working correct.
const markedCorrect = (k) => k.chat.some((x) => x.check && earned(x));
const unlocked = (k) => (k.rung || 0) >= HINT_RUNGS || markedCorrect(k);
// The hint a check points to, while that check is the latest thing in the chat (0 if none).
function hintPointedTo(k) {
  const last = k.chat[k.chat.length - 1];
  const check = last?.check;
  // Their method could not be finished after all: as for a dead end.
  const n = last?.noRoute ? 2
    : !check?.hint || !["partly", "notyet"].includes(check.verdict) || !["same", "deadend"].includes(check.route) ? 0
    : check.hint;
  // After Hints for my method, the hints up to its stage were written for another method.
  return k.branch && n <= k.branch.stage ? 0 : n;
}
// Bring a hint given earlier back into view. Hint 1 is the answer itself.
function showHint(entry, mode, n) {
  const section = entry.card.section(mode);
  if (!section) return;
  if (n === 1) { section.showAnswer(); return; }
  if (!section.chat.showReply(`Hint ${n}`)) section.chat.say(`Hint ${n} is no longer in this chat: it was cleared.`);
}

// Delete one kind's explanation from a note (asked first, like a note). The
// note's only explanation takes the note with it.
function deleteKind(entry, mode, button) {
  const label = kindLabel(mode);
  const others = Object.entries(entry.kinds).some(([m, k]) => m !== mode && k.answer);
  if (!others) {
    confirmThen(button, `Are you sure you want to delete “${nameOf(entry)}”? “${label}” is its only explanation.`, "Delete note", () => deleteNow(entry));
    return;
  }
  confirmThen(button, `Are you sure you want to delete the “${label}” explanation in “${nameOf(entry)}”?`, "Delete explanation", () => {
    const kept = entry.kinds[mode];
    if (entry.removed || !kept?.answer) return; // another tab got there while this asked
    if (!Object.entries(entry.kinds).some(([m, k]) => m !== mode && k.answer)) {
      sidebar.notice(`“${label}” is now the only explanation in “${nameOf(entry)}”, so it was not deleted.`);
      return;
    }
    removeKind(entry, mode);
    sidebar.notice(`Deleted the “${label}” explanation in “${nameOf(entry)}”.`, {
      label: "Undo",
      run: () => putBack(entry, mode, kept),
    });
  });
}
// Undo of a deleted explanation. One asked for since is stopped, or, if it
// has arrived, changes places with it and can itself be brought back.
function putBack(entry, mode, kept) {
  if (!entry.card.el.isConnected) return;
  const other = entry.kinds[mode];
  dropJobs(entry, mode);
  entry.card.removeSection(mode); // that one's fold, chat and draft
  Object.assign(kept, { busy: false, chatJob: null }); // its requests were dropped with it
  entry.kinds[mode] = kept;
  showAnswer(entry, mode);
  entry.card.section(mode)?.open();
  entry.card.setActions(noteActions(entry));
  refreshMenus(entry);
  if (entry.note) persistNote(entry);
  if (!other?.answer) return;
  sidebar.notice(`Swapped the “${kindLabel(mode)}” explanation in “${nameOf(entry)}” for the one you had deleted.`, {
    label: "Undo",
    run: () => putBack(entry, mode, other),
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
  for (const note of list) if (!entries.has(note.id)) restoreCard(note); // another tab's save may have brought it already
  markers.set([...entries.values()].map((e) => markerOf(e.note)));
  refreshExport();
  return list.length;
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

// Save (or update) a note once one of its kinds has an answer.
// selection.parts: [{ page, region, text }], what it covers on each of several pages.
// selection.partial: some of its pages had been unloaded, so words are missing.
// A note: { id, docId, docName, createdAt, updatedAt, selection, thumb, title,
//   answers: { [kind]: { answer, deep, deepNote, provider, model, requestKey,
//     chat?: [{ question, answer, provider, model }] } } }.
let askedToKeep = false;
// An entry's saves, deletion and updates from other tabs run one after another.
const inTurn = (entry, work) => (entry.saving = (entry.saving || Promise.resolve()).then(work).catch(() => storageProblem()));
function persistNote(entry) {
  if (forgotten(entry) || entry.removed) return Promise.resolve();
  return inTurn(entry, () => writeNote(entry));
}
const recordOf = (k) => ({
  answer: k.answer, deep: k.deep, deepNote: k.deepNote, provider: k.provider, model: k.model, requestKey: k.requestKey,
  ...(k.cutOff && { cutOff: true }), ...(k.style && { style: k.style, styleChoice: k.styleChoice }),
  ...(k.solution && { solution: k.solution, rung: k.rung }), ...(k.branch && { branch: k.branch }), ...(k.chat.length && { chat: k.chat }),
});
function contentOf(entry) {
  const answers = {};
  for (const [mode, k] of Object.entries(entry.kinds)) if (k.answer) answers[mode] = recordOf(k);
  return { title: entry.title || "", answers };
}
// A stored note's content, in the form contentOf gives, so the two compare.
function contentIn(saved) {
  const note = migrate(saved);
  const answers = {};
  for (const [mode, a] of Object.entries(note.answers)) if (a.answer) answers[mode] = recordOf(kindFrom(a));
  return { title: note.title || "", answers };
}
// Whether it saves was settled when it was asked for (persistNote): a save
// still waiting when another PDF opens is written, to its own document, but
// nothing from before "Delete all" is.
async function writeNote(entry) {
  if (entry.era !== era) return;
  const home = entry.doc; // the document it belongs to, open or not
  if (!home.id) { storageProblem(); return; }
  const now = Date.now();
  const { text, firstPage, lastPage, anchor, region, box, partial, parts } = entry.selection;
  const first = !entry.note;
  const note = entry.note
    ? { ...entry.note }
    : {
        id: newId(), docId: home.id, docName: home.name, createdAt: now,
        selection: { text, firstPage, lastPage, anchor, region, box, ...(partial && { partial }), ...(parts && { parts }) },
        thumb: await thumbOf(entry),
      };
  const mine = contentOf(entry);
  Object.assign(note, mine, { updatedAt: now });
  if (entry.era !== era) return; // everything was deleted while the thumbnail was made
  // Another tab may have changed it. Gone from storage: written back whole, so new work is not lost.
  const written = await saveNote(note, (stored) =>
    (stored && entry.base ? { ...note, ...mergeNote(entry.base, mine, contentIn(stored)) } : note));
  if (!written) return;
  entry.note = written; // also when deleted meanwhile, for its Undo
  entry.base = mine;
  // Saved. Shown only if its document is still open and it was not deleted meanwhile.
  if (forgotten(entry) || entry.removed) return;
  if (!askedToKeep) { askedToKeep = true; askToKeep(); }
  entries.set(note.id, entry);
  adopt(entry, written); // what another tab had added
  if (first) entry.card.setActions(noteActions(entry)); // the kinds menu, without the one now answered
  refreshExport();
}

// Show a note as stored. What this tab is asking, or has yet to save, is left
// as it is, with its old base, so that saving it merges.
function adopt(entry, saved) {
  const theirs = contentIn(saved);
  entry.note = { ...migrate(saved), ...theirs };
  let changed = false;
  for (const mode of new Set([...Object.keys(entry.base.answers), ...Object.keys(theirs.answers)])) {
    const k = entry.kinds[mode];
    const base = entry.base.answers[mode];
    const shown = k?.answer ? recordOf(k) : undefined;
    const now = theirs.answers[mode];
    if (k?.busy || k?.chatJob || !same(shown, base)) continue;
    if (same(now, base)) continue;
    changed = true;
    if (now) {
      const into = kindOf(entry, mode);
      const from = kindFrom(now);
      const had = into.answer ? { text: into.answer, chat: into.chat } : null; // on show, if anything
      Object.assign(into, from, (into.answer !== from.answer || (into.solution || "") !== from.solution) && { take: (into.take || 0) + 1 });
      showAnswer(entry, mode, { text: had?.text !== into.answer, chat: !had || !same(had.chat, into.chat) });
      entry.base.answers[mode] = now;
    } else {
      delete entry.kinds[mode];
      delete entry.base.answers[mode];
      entry.card.removeSection(mode);
    }
  }
  if ((entry.title || "") === entry.base.title && theirs.title !== entry.base.title) {
    entry.title = entry.base.title = theirs.title;
    entry.card.setTitle(entry.title);
  }
  if (changed) {
    entry.card.setActions(noteActions(entry));
    refreshMenus(entry);
  }
  entry.card.setWhen(shortDate(saved.updatedAt || saved.createdAt));
  markers.add(markerOf(entry.note));
}

const leaving = new Map(); // note id -> its deletion by this tab
// Another tab saved or deleted a note.
watchNotes(async (id) => {
  await leaving.get(id); // or a read could find what is being deleted
  const mine = doc;
  const began = era;
  const entry = entries.get(id);
  if (!entry) {
    const saved = await noteById(id).catch(() => null);
    if (!saved || doc !== mine || began !== era || saved.docId !== doc.id || entries.has(id)) return;
    restoreCard(saved);
    markers.add(markerOf(entries.get(id).note));
    refreshExport();
    return;
  }
  await inTurn(entry, async () => {
    const saved = await noteById(id);
    if (forgotten(entry) || entry.removed) return;
    if (saved) { adopt(entry, saved); return; }
    // Deleted there. Kept while this tab has work on it, which saves it again.
    if ([...jobs].some((job) => job.entry === entry) || !same(contentOf(entry), entry.base)) return;
    entry.removed = true;
    entry.card.remove();
    entries.delete(id);
    markers.remove(id);
    refreshExport();
  });
});

async function removeNote(entry) {
  const note = entry.note;
  // Never saved (this browser refused): nothing to delete from storage or to undo.
  if (!note) {
    discardNote(entry);
    sidebar.notice("Note removed.");
    return;
  }
  const began = era;
  dropJobs(entry); // an answer arriving later would save it again
  entry.removed = true;
  entry.card.remove();
  entries.delete(note.id);
  markers.remove(note.id);
  refreshExport();
  // After any save on its way, which would otherwise write it back.
  const removed = inTurn(entry, () => deleteNote(note.id).catch(() => { /* it may come back on reopening */ }));
  leaving.set(note.id, removed);
  sidebar.notice(note.title ? `Deleted “${note.title}”.` : "Note deleted.", {
    label: "Undo",
    run: async () => {
      await removed; // the deletion finishes before the note is put back
      if (began !== era) return; // everything has been deleted since
      const last = entry.note; // with any save that was on its way
      let back = last;
      try {
        back = (await saveNote(last, (stored) => (stored
          ? { ...last, ...mergeNote({ title: "", answers: {} }, contentIn(last), contentIn(stored)) }
          : last))) || last;
      } catch { storageProblem(); }
      // Back in storage either way; shown only in its own document's panel.
      if (began !== era || doc !== entry.doc || entries.has(note.id)) return; // or another tab brought it back
      restoreCard(back);
      markers.add(markerOf(back));
      refreshExport();
    },
  });
}

$("exportNotes").addEventListener("click", () => {
  const list = [...entries.values()].map((e) => e.note).filter(Boolean);
  if (!list.length) return;
  const base = doc.name.replace(/\.pdf$/i, "") || "Document";
  download(`${base} - notes.md`, notesToMarkdown(doc.name, list, ALL_KINDS));
});

// "Delete all", here or in another tab: stop every request, and let go of
// every note, waiting highlight and Undo.
function forget() {
  era++; // first: taking a card away can make its name box try to save
  clearTimeout(settleTimer);
  dropJobs();
  hideDeleteTip();
  if (pictureDialog.open) pictureDialog.close();
  $("pictureLarge").removeAttribute("src");
  sidebar.notice("");
  sidebar.clearPending();
  sidebar.clearCards();
  entries.clear();
  markers.set([]);
  refreshExport();
}
watchDeletions(() => {
  forget();
  if (doc.id) restoreNotes(); // anything saved since the deletion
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
  forget(); // before waiting, so nothing queued is sent meanwhile
  try {
    await deleteEverything();
  } catch {
    $("deleteSavedStatus").textContent = `This browser would not let ${APP_NAME} delete them.`;
    if (doc.id) restoreNotes(); // they are still saved
    return;
  }
  $("deleteSavedStatus").textContent = `Deleted. Nothing saved by ${APP_NAME} remains in this browser except your settings and keys.`;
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
    thumbs.reset();
    dropJobs(); // answers for the old document are not wanted
    sidebar.clearPending();
    sidebar.notice("");
    sidebar.clearCards();
    entries.clear();
    markers.set([]);
    lastKey = null;
    doc = { id, name: file.name };
    refreshExport();
    startReading(restoreNotes());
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
  if (file) openFile(file);
  e.target.value = ""; // so choosing the same file again still works
});

initWelcome({ openFile, openSettings: (focus) => settings.open(focus) });

// A file chosen while the app was still loading is opened now.
if ($("fileInput").files[0]) openFile($("fileInput").files[0]);

// Drag and drop anywhere on the page. Only files from outside count: a picture
// or text dragged within the page (which browsers also offer as a file) is ignored.
let dragDepth = 0;
let draggingHere = false;
document.addEventListener("dragstart", () => { draggingHere = true; });
document.addEventListener("dragend", () => { draggingHere = false; });
const hasFiles = (e) => !draggingHere && Array.from(e.dataTransfer?.types || []).includes("Files");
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
  const taken = e.defaultPrevented; // dropped on something that took it (pictures for a Hints check)
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove("dragging");
  if (taken) return;
  const file = e.dataTransfer.files[0];
  if (file) openFile(file);
});

// ---- toolbar -------------------------------------------------------------

$("zoomIn").addEventListener("click", viewer.zoomIn);
$("zoomOut").addEventListener("click", viewer.zoomOut);
$("zoomFit").addEventListener("click", viewer.fitWidth);

const modeSelect = $("modeSelect");
for (const m of kindsNow()) modeSelect.add(new Option(m.label, m.id));
modeSelect.value = firstMode();
modeSelect.addEventListener("change", () => setMode(kindLang(modeSelect.value) ? "python" : modeSelect.value)); // the kind asked first for new highlights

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
  // Where the passage sits on its page, as fractions of the page size, so it
  // can be found again at any zoom level.
  const box = pageInnerBox(startPage);
  // Across pages, the range's rectangles include whole elements it covers (a
  // page's layers): page-sized, they would make the picture and marker the whole page.
  const rects = Array.from(range.getClientRects())
    .filter((r) => r.width > 1 && r.height > 1 && r.width * r.height < 0.9 * box.width * box.height);
  if (!rects.length) return null;
  const first = Number(startPage.dataset.pageNumber);
  const last = Number(endPage.dataset.pageNumber);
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

// A selection across pages, page by page, for a Summary's pictures. The range's
// own rectangles will not do: they include whole pages, as boxes of elements inside it.
function partsOfRange(range, first, last) {
  const parts = [];
  for (let page = first; page <= last; page++) {
    const pageEl = viewerEl.querySelector(`.page[data-page-number="${page}"]`);
    const layer = pageEl?.querySelector(".textLayer");
    if (!layer || !range.intersectsNode(layer)) continue;
    const own = document.createRange();
    own.selectNodeContents(layer);
    if (range.compareBoundaryPoints(Range.START_TO_START, own) > 0) own.setStart(range.startContainer, range.startOffset);
    if (range.compareBoundaryPoints(Range.END_TO_END, own) < 0) own.setEnd(range.endContainer, range.endOffset);
    const words = own.cloneContents();
    for (const br of words.querySelectorAll("br")) br.replaceWith(" ");
    const text = words.textContent.replace(/\s+/g, " ").trim();
    if (!text) continue; // it only reached into the gap before this page
    const box = pageInnerBox(pageEl);
    const rects = [...own.getClientRects()].filter((r) => r.width > 1 && r.height > 1 && r.width * r.height < 0.9 * box.width * box.height);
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

document.addEventListener("pointerdown", (e) => {
  pointerDown = true;
  downOnPdf = container.contains(e.target);
  // A new drag on the PDF is a new highlight, even of the same lines (for
  // example after changing "Explain as"). Clicks elsewhere are not.
  // Not a right-click (or Control-click on a Mac), which opens the menu for this highlight.
  if (e.button !== 0 || (mac && e.ctrlKey)) return;
  if (viewerEl.contains(e.target) && !e.target.closest(".note-mark")) lastKey = null;
}, true);
for (const type of ["pointerup", "pointercancel"]) {
  // A press elsewhere (a button in the panel) leaves a highlight still selected
  // in the PDF alone: it was handled already. A change to it fires selectionchange.
  document.addEventListener(type, () => {
    pointerDown = false;
    if (downOnPdf) scheduleSettle();
    downOnPdf = false;
  }, true);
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
    if (!pendingBox) sidebar.clearPending(); // a waiting box has no text selection to lose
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
let pendingBox = false; // what waits in the panel (if anything) is a drawn box
function handle(selection) {
  pendingBox = !!selection.box;
  const words = selection.text ? selection.text.split(" ").length : 0;
  if (chooseModeAfter()) {
    sidebar.open();
    // No choice stands out: the one under the pointer does (see .pending-choices).
    sidebar.setPending(quoteOf(selection), kindsNow().map((m) => ({
      label: m.label, run: () => startNote(selection, m.id),
    })), dismissPending, { choices: true });
  } else if (isAutoExplain() && (selection.box || words >= MIN_WORDS)) {
    startNote(selection);
  } else {
    sidebar.open();
    sidebar.setPending(quoteOf(selection), () => startNote(selection), dismissPending);
  }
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
  if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
  dismissPending();
});

const quoteOf = (selection) =>
  selection.text ? shorten(selection.text, QUOTE_CHARS)
  : selection.parts?.length > 1 ? `Boxed region on pages ${selection.firstPage} to ${selection.lastPage}`
  : `Boxed region on page ${selection.firstPage}`;

// A new note for a highlight or box, open, with the chosen kind being asked.
// Other notes close, so the panel shows the new one and a list of names.
function startNote(selection, mode = firstMode()) {
  sidebar.clearPending();
  sidebar.open();
  // Notes still being answered, or waiting their turn, stay open.
  sidebar.collapseAll(new Set([...jobs].map((job) => job.entry?.card?.el).filter(Boolean)));
  // The picture is taken once, now, and reused by every kind, "Think harder" and retries.
  const entry = { selection, note: null, title: "", kinds: {}, card: null, image: takePicture(selection) };
  makeCard(entry, { open: true });
  if (selection.box) entry.image.then((img) => img && entry.card.setThumb(img.dataUrl));
  ask(entry, mode);
}

// The picture sent with a highlight (always for a drawn box).
const takePicture = (selection) =>
  selection.box && selection.parts?.length > 1
    ? viewer.captureStack(selection.parts).catch(() => null) // for the note; each page is sent on its own
  : selection.region && (selection.box || testing.sendPicture())
    ? viewer.captureRegion(selection.anchor.page, selection.region).catch(() => null)
    : Promise.resolve(null);

// What a note knows about one kind of explanation.
const kindOf = (entry, mode) =>
  (entry.kinds[mode] ||= { answer: "", deep: false, deepNote: "", busy: false, lastSent: null, chat: [], chatJob: null });

// The reader opened a kind's fold: ask it, unless it has an answer or is on its way.
function openKind(entry, mode) {
  const k = kindOf(entry, mode);
  if (!k.answer && !k.busy) ask(entry, mode);
}

// Chosen from a menu, which may be older than the note: one it already has is only opened.
function addKind(entry, mode) {
  if (!entry.card.hasSection(mode)) return ask(entry, mode);
  entry.card.section(mode).open();
  return openKind(entry, mode);
}

// The note's own row: a menu of the kinds not asked yet. Deleting is the ×
// in the note's corner.
function noteActions(entry) {
  return [
    {
      label: "Add an explanation…",
      choices: kindsNow().filter((m) => !entry.card?.hasSection(m.id)),
      onChoose: (mode) => addKind(entry, mode),
    },
  ];
}
// The × in a note's corner, or Ctrl+X (⌘X) on the selected note: asked first
// for a saved note; one with no answer yet just goes.
function closeNote(entry, button) {
  if (entry.note) confirmThenDelete(entry, button);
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
  if (e.key.toLowerCase() !== "x" || e.shiftKey || e.altKey || !(mac ? e.metaKey : e.ctrlKey)) return;
  const entry = selectedNote;
  if (!entry?.card?.el.isConnected) return;
  // Typing, a dialog, or text chosen in the note to cut: the browser's own Ctrl+X.
  const t = e.target;
  if (t.isContentEditable || t.closest?.("input, textarea, select") || document.querySelector("dialog[open]")) return;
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
  if (entry.note) persistNote(entry); // an unsaved note gets it when its answer is saved
}

// A note with an answer but no name is named by a small request of its own,
// when it is opened (or straight after an answer that came without a title).
// Failures are quiet: it keeps its quote as a name and is tried next time.
async function nameNote(entry) {
  if (forgotten(entry) || entry.title || entry.naming || !hasAnswer(entry)) return;
  const provider = getProvider();
  const key = loadKey();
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
    active = job;
    timer = setTimeout(() => ctrl.abort(), NAME_TIMEOUT_MS); // quietly, like any failure here
    const result = await provider.explain({ system, user, key, variant: modelChoice().id, signal: ctrl.signal, onText: () => {} });
    if (result?.cutOff) return; // a name that broke off is not a name
    const title = cleanName(result?.text);
    if (!title || entry.title || ctrl.signal.aborted) return;
    entry.title = title;
    entry.card.setTitle(title);
    if (entry.note) await persistNote(entry);
  } catch { /* named next time it is opened */ } finally {
    clearTimeout(timer);
    entry.naming = false;
    if (active === job) active = null;
    jobs.delete(job);
    release();
  }
}

// ---- asking the model ----------------------------------------------------

// Requests run one at a time (free tiers limit requests per minute), in the
// order asked: a later one waits its turn instead of replacing the one before.
// A job: { ctrl, entry, undo }; undo puts its fold back when it is stopped.
let active = null;         // the job being answered
const jobs = new Set();    // every job asked and not finished, waiting or active
let queue = Promise.resolve();
// Resolves when it is this job's turn, with a function to call when it is done.
function takeTurn() {
  let release;
  const done = new Promise((resolve) => { release = resolve; });
  const ready = queue;
  queue = queue.then(() => done);
  return ready.then(() => release);
}

// Stop a job (the Stop button, Compare models): its fold goes back as it was.
function stopJob(job) {
  if (!job || job.stopped) return;
  job.stopped = true;
  job.ctrl.abort();
  if (active === job) active = null;
  job.undo();
}
// A note removed, or another PDF opened: its requests are dropped, quietly.
function dropJobs(entry = null, mode = null) {
  for (const job of jobs) {
    if (entry && job.entry !== entry) continue;
    if (mode && job.mode !== mode) continue;
    job.stopped = true;
    job.ctrl.abort();
  }
}

// Not when "Think harder" cannot read pictures and a box on one page has no
// text: it would get nothing to explain (a box over several pages is read in parts first).
const canThinkHarder = ({ selection }) =>
  getProvider().deepImage !== false || !!selection.text || selection.parts?.length > 1;

// The buttons under one kind's answer.
function kindActions(entry, mode) {
  const k = kindOf(entry, mode);
  const list = [];
  // A chat follows from this exact answer, so the answer is replaced only when there is no chat.
  // A revealed solution (or working marked correct) does not count: it is replaced with the hints it followed.
  const replaceable = k.answer && k.chat.every(earned) && !k.chatJob;
  // Not for Hints: its chat box is always shown, so the button would only point at it.
  if (replaceable && !k.solution) list.push({ label: "Ask a follow-up", run: () => entry.card.section(mode).chat.open() });
  // After a cut-off answer, the same request again (it was not saved), not "do better than this".
  if (replaceable) list.push({ label: "Try again", run: () => ask(entry, mode, !!(k.cutOff && k.deep), { again: !k.cutOff }) });
  if (!k.deep && replaceable && canThinkHarder(entry)) list.push({ label: "Think harder (slower)", run: () => ask(entry, mode, true) });
  // Hints: the hidden solution, only once every rung has been given.
  if (k.answer) list.push({ label: "Delete explanation", run: (button) => deleteKind(entry, mode, button) });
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
  return list;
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

// Everything that is sent for one answer: the picture, the earlier text, the request.
// How much earlier text, and whether a picture goes, depend on the model in use.
// title: also ask for a name for the note.
// chat: the questions of a chat about that kind's answer, the new one included.
async function prepare(entry, mode, { title = false, unhelpful = "", chat = null, deep = false, solution = "", hintRung = 1, hintNext = false, hintShown = false, hintUnlocked = false, hintOwn = false, checking = 0, forking = "", signal, onProgress = () => {} } = {}) {
  const code = kindLang(mode);
  const language = answerLanguage();
  // A chat goes on in the style its answer was given in, whatever Settings says now.
  const style = chat ? kindOf(entry, mode).styleChoice || { id: "default", note: "" } : teachingStyle();
  const styled = styleUsed(mode, style); // "" when no style applies to this kind
  const { selection } = entry;
  const option = modelChoice();
  if (!entry.image) entry.image = takePicture(selection); // a restored note takes it only when asked again
  const summarising = mode === "summary" && !chat;
  // Several pages: a box, or a highlight being summarised, has a picture of each.
  const spread = selection.parts?.length > 1 && (selection.box || mode === "summary");
  // A summary never goes by a picture of only the first of its pages.
  const firstOnly = mode === "summary" && !selection.box && selection.lastPage > selection.firstPage && selection.parts?.length !== 1;
  // The model that answers must see the picture, or the request must not say there is one.
  const blind = option.image === false || (deep && getProvider().deepImage === false);
  const image = blind || spread || firstOnly ? null : await entry.image;
  const converting = mode === "latex" && !chat; // a transcription needs no surrounding text
  const read = spread ? await readSpread(entry, { option, deep, oneGo: converting, signal, onProgress }) : { images: [] };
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
  const { system, user, parts, stable, firstHint } = buildRequest({
    mode,
    reader: readerLevel(),
    lines: spread && selection.box ? labelled(selection.parts) : selection.text,
    pieces: context.pieces,
    cited: context.cited,
    hasImage: !!image || read.images.length > 0,
    pages: spread ? selection.parts.length : 1,
    pictured: read.images.map((picture) => picture.page),
    notes: read.notes,
    boxed: !!selection.box,
    after: context.after,
    hasPageImage: !!pageImage,
    title,
    unhelpful,
    language,
    chat: !!chat,
    style: style.id,
    styleNote: style.note,
    solution,
    hintRung,
    hintNext,
    hintShown,
    hintUnlocked,
    hintOwn,
    checking,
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
    ...(forking ? ["solving along the reader's method"] : []),
    ...(title ? ["title asked for"] : []),
    ...(unhelpful ? ["try again (earlier answer sent)"] : []),
    ...(code ? [`code in ${code}`] : []),
    ...(styled ? [`style: ${styled}`] : []),
    ...(language && (chat || mode !== "latex") ? [`written in ${language}`] : []),
  ];
  return { system, user, parts, stable, image, pageImage, images: read.images, notes: read.notes, context, sent, option, styled, style, firstHint };
}

// The pages of a long box or summary, ready to send, or notes on them.
function readSpread(entry, { option, deep, oneGo, signal, onProgress }) {
  const provider = getProvider();
  const { selection } = entry;
  const docId = doc.id;
  return readPages({
    parts: selection.parts,
    viewer, provider, option, oneGo, signal, onProgress,
    apiKey: loadKey(),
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

const picturesSent = ({ image, pageImage, images }) =>
  images.length
    ? `${images.length} JPEGs, pages ${images.map((picture) => picture.page).join(", ")}`
    : image ? `${image.width}×${image.height} JPEG` + (pageImage ? `, and the whole page ${pageImage.width}×${pageImage.height}` : "") : "";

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
    active = job;
    let prepared;
    try {
      prepared = await prepare(entry, mode, { signal: ctrl.signal, onProgress: (text) => { area.hidden = false; area.textContent = text; } });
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
    if (active === job) active = null;
    jobs.delete(job);
    release();
  }
}

const seconds = (ms) => (ms / 1000).toFixed(1) + " s";
const hasAnswer = (entry) => Object.values(entry.kinds).some((k) => k.answer);

// A reply that broke off part-way (connection lost, an error mid-reply, or its
// length limit) is shown as far as it got, marked as cut off, rather than lost.
// It is never kept in saved answers, so asking again really asks again.
const CUT_OFF = "Answer cut off before it finished. Try again for a complete one";
const CHAT_CUT_OFF = "[Reply cut off before it finished.]";
const keepPartial = (signal) => (err) => {
  if (err?.partial?.trim() && !signal.aborted) return { text: err.partial, cutOff: true };
  throw err;
};
// The line under an answer: which model gave a deeper one, and whether it was cut off.
const statusOf = (k) => [k.deepNote, k.cutOff ? CUT_OFF : "", hintProgress(k)].filter(Boolean).join(". ");
// Hints: how far up the ladder, and when the hidden solution may be shown.
const hintProgress = (k) =>
  !k.rung ? ""
  : `Hint ${k.rung} of ${HINT_RUNGS}` + (k.branch ? ", following your method" : "") + (
    solutionShown(k) ? ", full solution shown"
    : k.rung >= HINT_RUNGS ? ": the full solution can now be shown"
    : markedCorrect(k) ? ": your working was marked correct, so the full solution can now be shown"
    : "");
const solutionShown = (k) => k.chat.some((x) => x.revealed);
// "What was sent" must not give the solution away.
const HIDDEN_SOLUTION = "(left out here: it is hidden until every hint has been given)";
const inTags = (text) => `<solution>\n${text}\n</solution>`;
class NoProblem extends Error {}
class CutShort extends Error {}
const KEPT = "The new answer was cut off before it finished, so the one you had was kept.";
const NO_PROBLEM =
  "There doesn't seem to be a problem to solve here, so there are no hints. Highlight the question itself, " +
  "or choose another kind of explanation, such as Intuition.";

// One kind of explanation for a note. deep = false: the fast model.
// deep = true: "Think harder" on a kind that already has an answer.
// again: "Try again", which shows the model the answer it is replacing.
// solved: { key, result }, the solution a failed try of Hints had already worked out.
async function ask(entry, mode, deep = false, { again = false, solved: solvedBefore = null } = {}) {
  const { card, selection } = entry;
  const fresh = !card.hasSection(mode);
  const section = card.section(mode); // made now, the first time this kind is asked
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
  const wantTitle = !entry.title && !deep; // the first answer also names the note
  section.open();
  section.chat.hide(); // no questions about an answer while it is being replaced

  const restore = () => {
    section.setStatus(statusOf(k));
    section.setActions(kindActions(entry, mode));
    section.setState(previous ? "done" : "empty");
    if (previous) {
      section.setText(previous);
      inviteAnswer(entry, mode); // its chat was hidden while it was being replaced
    }
  };
  const openSettings = { label: "Open Settings", run: () => settings.open() };
  const switchProvider = { label: "Choose another model or provider", run: () => settings.open("switch") };
  let workedOut = solvedBefore;
  const retry = { label: "Try again", primary: true, run: () => ask(entry, mode, deep, { again, solved: workedOut }) };
  // A kind that failed in a note that has (or had) other answers can be taken out.
  const removable = () => (entry.note || hasAnswer(entry) ? [{ label: "Remove", run: () => removeKind(entry, mode) }] : []);
  const failed = (message, detail, actions) => {
    if (previous) {
      section.setText(previous);
      section.setStatus(message);
      section.setState("done");
      inviteAnswer(entry, mode); // as in restore
      // The answer is still there, and so are its buttons. This retry replaces their "Try again".
      const have = new Set([...actions.map((a) => a.label), ...(deep ? ["Think harder (slower)"] : [])]);
      actions = [...actions, ...kindActions(entry, mode).filter((a) => !have.has(a.label))];
    } else {
      section.setMessage(message, detail);
      section.setState("failed");
      actions = [...actions, ...removable()];
    }
    section.setActions(actions);
  };

  if (mode === "summary" && selection.partial) {
    failed(
      "This highlight is too long to summarise in one go: some of its pages were no longer loaded, so their words are missing. " +
      "Highlight up to about eight pages at a time, or press Draw a box and drag over them, which works for any number of pages.", "", [],
    );
    return;
  }
  if (provider.needsKey && !key) {
    failed(`To get explanations, add your ${provider.free ? "free " : ""}${provider.name} key in Settings.`, "",
      [{ ...openSettings, primary: true }, { ...retry, primary: false }]);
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
    active = job;
    if (waiting && !deep) section.loading("Thinking");
    if (!deep && !waiting) offerStopLater();
    started = performance.now(); // timings leave out the wait
    const onProgress = (text) => {
      if (ctrl.signal.aborted) return;
      reading = text;
      if (deep) section.setStatus(text, true);
      else {
        section.loading(text);
        section.setActions(stopButton);
      }
    };
    const { system, user, parts, stable, image, pageImage, images, notes, context, sent, styled, style, firstHint } =
      await prepare(entry, mode, { title: wantTitle, unhelpful: again ? previous : "", deep, signal: ctrl.signal, onProgress });
    if (ctrl.signal.aborted) return;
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
      const { body, title } = splitTitle(streamed, wantTitle);
      if (title && !entry.title) { entry.title = title; card.setTitle(title); } // as soon as it arrives
      const shown = mode === "hints" ? stripRung(body, { arriving: true }) : body; // a stray [[hint 1]] is not shown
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

    const explainOnce = (level, signal) => (notes
      ? waitingForLimit(() => send(level, signal), signal, () => onProgress(`${provider.name}'s limit for this minute is reached. Waiting, then answering from the pages read`))
      : send(level, signal));
    // The identity of this exact request. The picture is not in it: with
    // highlighted text it just shows the same lines. A drawn box is known by
    // document, page and position instead, since two scans can send the same
    // words (none) for the same position.
    const region = selection.box && selection.region ? boxPlace(selection) : null;
    const requestKey = await textDigest(JSON.stringify({
      // The recommended "Think harder" model keeps the key it always had, so saved answers still match.
      provider: provider.id, model: deep ? (deepModel.id === (provider.deepModels || [])[0]?.id ? "think-harder" : "think-harder:" + deepModel.id) : option.id, system, user, region,
    })).catch(() => null);
    if (ctrl.signal.aborted) return;

    // A new note asked exactly as an existing one was: show that note instead.
    if (!deep && !entry.note && !hasAnswer(entry) && requestKey) {
      const twin = [...entries.values()].find((e) => e !== entry && Object.values(e.kinds).some((x) => x.requestKey === requestKey));
      if (twin) {
        // Kinds chosen on this card while it waited are asked on the note that takes its place.
        const chosen = [...jobs].filter((j) => j.entry === entry && j.mode && j !== job).map((j) => j.mode);
        dropJobs(entry);
        entry.removed = true;
        card.remove();
        twin.card.reveal();
        if (twin.card.hasSection(mode)) twin.card.section(mode).open();
        for (const other of new Set(chosen)) addKind(twin, other);
        return;
      }
    }

    // Asked before (here or in another visit): reuse the saved answer, send nothing.
    // Hints trying again solves afresh rather than reading the last attempt.
    const fresh = mode === "hints" && again;
    let saved = requestKey && !fresh ? await savedAnswer(requestKey).catch(() => null) : null;
    if (ctrl.signal.aborted) return;

    let result;
    let deepNote = "Deeper answer";
    let cacheKey = requestKey; // where this answer is saved: for Hints, the first hint's own request
    let solution = "";
    let solving = false;
    let fellBack = false;
    // One answer from the model in use; "Think harder" falls back to the
    // provider's quicker model if the strong one has produced nothing after a set wait.
    const fetchAnswer = async () => {
      if (!deep) return explainOnce(false, ctrl.signal);
      const waitMs = provider.deepFallbackAfterMs && deepModel.fallback ? (testing.deepWaitMs() ?? provider.deepFallbackAfterMs) : 0;
      let inner = new AbortController();
      const relay = () => inner.abort();
      ctrl.signal.addEventListener("abort", relay);
      let switched = false;
      const timer = waitMs
        ? setTimeout(() => { if (!heard) { switched = true; inner.abort(); } }, waitMs)
        : null;
      try {
        return await explainOnce(true, inner.signal);
      } catch (err) {
        if (!switched || ctrl.signal.aborted) throw err;
        // For Hints, a fallback in the solution matters more than one in the first hint.
        if (!fellBack) {
          fellBack = true;
          deepNote =
            `${deepModel.model} had not started after ${Math.round(waitMs / 1000)} seconds, ` +
            `so ${solving ? "the solution behind these hints" : "this answer"} is from ${provider.deepFallbackLabel}`;
        }
        setAsking(provider.deepFallbackLabel);
        inner = new AbortController();
        return await explainOnce("fallback", inner.signal);
      } finally {
        clearTimeout(timer);
        ctrl.signal.removeEventListener("abort", relay);
      }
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
      cacheKey = await textDigest(JSON.stringify({ provider: provider.id, model: deep ? "think-harder:" + deepModel.id : option.id, system: reqSystem, user, region })).catch(() => null);
      saved = cacheKey && !fresh ? await savedAnswer(cacheKey).catch(() => null) : null;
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
    const raw = result.text;
    const split = splitTitle(raw, wantTitle);
    const body = tidyReply(mode === "hints" ? stripRung(split.body) : split.body);
    if (!body.trim()) throw new Error("the provider returned no text");
    if (result.cutOff && previous && (!k.cutOff || body.length < previous.length)) throw new CutShort();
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
      answer: body, deep, deepNote: deep ? deepNote : "", busy: false, cutOff: !!result.cutOff, style: styled, styleChoice: styled ? style : null,
      // Hints: a new first hint starts the ladder again, with its own solution.
      ...(mode === "hints" && { solution, rung: 1, branch: null }),
      take: (k.take || 0) + 1, // a replacement is a new take, even with the same words
      provider: provider.name, model: result.model,
      // A replaced answer keeps the first key (a new highlight of the same lines asks that), so it is still a twin.
      requestKey: previous ? k.requestKey || requestKey : requestKey,
    });
    section.setLabel(labelOf(entry, mode));
    section.setText(body);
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
    if (cacheKey && !saved && !result.cutOff) {
      saveAnswer(cacheKey, { text: raw, model: result.model, thinking: result.thinking, provider: provider.id, deepNote: k.deepNote }).catch(() => {});
    }
    await persistNote(entry);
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
    if (active === job) active = null;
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
    showSolution(entry, mode, question);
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
    hintButtons(entry, mode);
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
  hintButtons(entry, mode);
  // The note can go (deleted, or all notes deleted) while the question waits.
  const gone = () => ctrl.signal.aborted || !card.el.isConnected;
  let lastSent = null;
  const sentAction = () => (testing.showTiming() && lastSent
    ? [{ label: "What was sent", run: () => showRequest(view.sentArea(), lastSent) }]
    : []);

  const release = await takeTurn();
  try {
    if (gone()) return;
    active = job;
    view.loading("Thinking");
    const started = performance.now();
    const questions = [...k.chat.map((x) => x.question), question];
    // Hints: the button, or a typed request for one, is the next rung; anything else stays on this one.
    const rung = k.rung || 1;
    const nextRung = !!k.solution && !solutionShown(k) && rung < HINT_RUNGS &&
      (next || asksForHint(question));
    const { system, user, parts, stable, image, pageImage, images, sent } =
      await prepare(entry, mode, { chat: questions, solution: k.solution, hintShown: solutionShown(k), hintUnlocked: unlocked(k), hintOwn: !!k.branch, hintRung: rung, hintNext: nextRung && (next ? "button" : "typed"), signal: ctrl.signal, onProgress: (text) => { if (!gone()) view.loading(text); } });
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
        const shown = k.solution ? stripRung(streamed, { arriving: true }) : streamed; // a stray [[hint N]] is not shown
        if (!shown.trim()) return;
        firstAt ??= performance.now();
        view.setText(shown);
      },
    }).catch(keepPartial(ctrl.signal));
    if (gone()) return;
    const reply = tidyReply(k.solution ? stripRung(String(result?.text ?? "")) : result?.text).trim();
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
    if (active === job) active = null;
    jobs.delete(job);
    release();
  }
}

// ---- checking the reader's working (Hints) ------------------------------
// Pictures of the reader's own working are marked against the hidden
// solution by the provider's strongest model ("Think harder").

const MAX_CHECK_PICTURES = 3;
const CHECK_NOTE_PAID = "Marked by the strongest model: the most expensive request, and the slowest (often up to a minute).";
const CHECK_NOTE_FREE = "Marked by the strongest model: the slowest (often up to a minute), and it uses more of your free allowance.";
const CHECK_UNAVAILABLE = "Checking pictures of your working needs a provider whose strongest model reads pictures. Choose one in Settings.";

// Whether checking can be offered with the provider in use, and the line shown under it.
function checkState() {
  const provider = getProvider();
  const max = Math.min(MAX_CHECK_PICTURES, provider.reads?.pictures || MAX_CHECK_PICTURES);
  if (provider.deepImage === false) return { available: false, note: CHECK_UNAVAILABLE, max };
  return { available: true, note: provider.free ? CHECK_NOTE_FREE : CHECK_NOTE_PAID, max };
}

// What a check's verdict is called above it. With no verdict (the marks
// missing), it is only said to be checked: nothing unlocks or points.
const checkCaption = (verdict) => (VERDICT_WORDS[verdict] ? `Your working: ${VERDICT_WORDS[verdict]}` : "Your working, checked");
// A check, in a later chat turn: words only, as the pictures are not sent again.
function asTalk(x) {
  if (/^Hints for my method\.?$/.test(x.question || "")) return { ...x, question: "(I asked for hints that follow my method.)" };
  if (!x.check) return x;
  const n = x.check.pictures || 1;
  return {
    question: `(I sent ${n} picture${n === 1 ? "" : "s"} of my working to be checked.)`,
    answer: [
      x.check.reading && `Reading: ${x.check.reading}`,
      VERDICT_WORDS[x.check.verdict] && `Marked: ${VERDICT_WORDS[x.check.verdict]}.`,
      x.answer,
    ].filter(Boolean).join("\n\n"),
  };
}

// One request, not a chat turn: the lines, the hidden solution and the
// pictures, to the strongest model. Text typed in the box is not sent. The
// pictures stay in the tray until the marking has arrived.
async function checkWorking(entry, mode, pictures) {
  const { card, selection } = entry;
  const k = kindOf(entry, mode);
  if (!k.answer || !k.solution || k.chatJob || !pictures?.length) return;
  const section = card.section(mode);
  const view = section.chat;
  const provider = getProvider();
  const key = loadKey();
  const option = modelChoice();
  const deepModel = deepChoice() || { label: provider.deepLabel, model: provider.deepLabel, fallback: true };
  const count = pictures.length;
  const openSettings = { label: "Open Settings", run: () => settings.open() };
  const switchProvider = { label: "Choose another model or provider", run: () => settings.open("switch") };

  view.start("Check my working", jobs.size > 0, { typed: false, thumbs: pictures.map((p) => p.thumb) });
  if (provider.needsKey && !key) {
    view.giveUp(`To check your working, add your ${provider.free ? "free " : ""}${provider.name} key in Settings.`, { bad: true });
    view.setActions([openSettings]);
    return;
  }
  const state = checkState(); // the provider may have changed since the button was drawn
  if (!state.available) {
    view.giveUp(state.note, { bad: true });
    view.setActions([switchProvider]);
    return;
  }

  const ctrl = new AbortController();
  const job = { ctrl, entry, mode, undo: () => {} };
  let ticker = null;
  const settle = () => {
    if (k.chatJob !== job) return;
    k.chatJob = null;
    section.setActions(kindActions(entry, mode));
    hintButtons(entry, mode);
  };
  ctrl.signal.addEventListener("abort", () => {
    clearInterval(ticker);
    settle();
    view.giveUp("Stopped. Your pictures are still there to check again.");
  });
  k.chatJob = job;
  jobs.add(job);
  section.setActions(kindActions(entry, mode));
  hintButtons(entry, mode);
  const gone = () => ctrl.signal.aborted || !card.el.isConnected;
  let lastSent = null;
  const sentAction = () => (testing.showTiming() && lastSent
    ? [{ label: "What was sent", run: () => showRequest(view.sentArea(), lastSent) }]
    : []);

  // The wait in seconds, until the feedback starts: the strong model is slow.
  let started = performance.now();
  let firstAt = null;
  let heard = false; // anything has arrived: the working is being read out
  let asking = deepModel.model;
  let progress = ""; // reading a box over many pages first
  const tick = () => {
    if (gone() || firstAt !== null) return;
    if (progress) { view.loading(progress); return; }
    const waited = Math.round((performance.now() - started) / 1000);
    view.loading(`${heard ? "Reading your working" : "Checking your working"} with ${asking}: ${waited} s so far. This can take a minute or more`);
  };

  const release = await takeTurn();
  try {
    if (gone()) return;
    active = job;
    started = performance.now();
    tick();
    ticker = setInterval(tick, 1000);
    const { system, user, parts, stable, image, pageImage, images, sent } = await prepare(entry, mode, {
      deep: true, checking: count, solution: k.solution, signal: ctrl.signal,
      onProgress: (text) => { progress = text; tick(); },
    });
    if (gone()) return;
    progress = "";
    started = performance.now(); // timings leave out reading the pages
    tick();
    // The working goes last, after any picture of the problem.
    const working = pictures.map(({ mime, base64, width, height }) => ({ mime, base64, width, height }));
    const all = [...images, ...working];
    const shown = picturesSent({ image, pageImage, images });
    lastSent = {
      provider: provider.name,
      model: deepModel.label,
      summary: sent.join(" · "),
      system: system.replace(inTags(k.solution), inTags(HIDDEN_SOLUTION)),
      user,
      image: [shown, `your working: ${working.map((p) => `${p.width}×${p.height}`).join(", ")} JPEG`].filter(Boolean).join("; "),
    };
    // The same lines, solution and pictures are marked the same: the pictures are known by their digests.
    const region = !selection.box ? null : selection.parts?.length > 1 ? boxPlace(selection) : selection.region;
    const digests = await Promise.all(working.map((p) => textDigest(p.base64))).catch(() => null);
    const requestKey = digests && await textDigest(JSON.stringify({
      provider: provider.id, model: "check:" + deepModel.id, system, user, doc: doc.id, page: selection.firstPage, region, pictures: digests,
    })).catch(() => null);
    const saved = requestKey ? await savedAnswer(requestKey).catch(() => null) : null;
    if (gone()) return;

    let streamed = "";
    const onText = (delta) => {
      if (gone()) return;
      heard = true;
      streamed += delta;
      const parsed = readCheck(streamed, { arriving: true });
      if (parsed.waiting) { tick(); return; } // still the reading: "Reading your working"
      firstAt ??= performance.now();
      view.setText(parsed.feedback, parsed);
    };
    const send = (level, signal) =>
      provider.explain({ system, user, parts, stable, image, pageImage, images: all, key, deep: level, variant: option.id, deepVariant: deepModel.id, signal, onText })
        .catch(keepPartial(signal));
    const strong = saved ? null : await askStrong({
      provider, deepModel, signal: ctrl.signal, send, heard: () => heard,
      onFallback: () => { asking = provider.deepFallbackLabel; tick(); },
    });
    const result = saved || strong.result;
    const fellBack = !!strong?.fellBack;
    const waitMs = strong?.waitMs || 0;
    if (gone()) return;
    clearInterval(ticker);
    const parsed = readCheck(tidyReply(String(result?.text ?? "")));
    if (!parsed.feedback && !parsed.reading) throw new Error("the provider returned no text");
    const answer = [parsed.feedback, result.cutOff ? CHAT_CUT_OFF : ""].filter(Boolean).join("\n\n");
    const caption = checkCaption(parsed.verdict);
    const check = {
      verdict: parsed.verdict, route: parsed.route, hint: parsed.hint, reading: parsed.reading,
      pictures: count, thumbs: pictures.map((p) => p.thumb), ...(result.cutOff && { cutOff: true }),
    };
    const done = performance.now();
    k.chat = [...k.chat, { question: "Check my working", answer, caption, check, provider: provider.name, model: result.model }];
    settle();
    section.setStatus(statusOf(k));
    inviteAnswer(entry, mode);
    view.finish(answer, [
      fellBack ? `${deepModel.model} had not started after ${Math.round(waitMs / 1000)} seconds, so this was marked by ${provider.deepFallbackLabel}.` : "",
      result.cutOff ? "The marking was cut off before it finished. Press Check my working to try again." : "",
    ].filter(Boolean).join(" "), caption, check);
    if (!result.cutOff) view.clearPictures(); // kept to try again
    if (testing.showTiming()) {
      view.setTiming([
        ...(saved ? [`From saved answers (first asked ${shortDate(saved.savedAt)}); nothing was sent`] : []),
        `Feedback began ${seconds((firstAt ?? done) - started)}`,
        `full answer ${seconds(done - started)}`,
        provider.name,
        result.model ?? "model not reported",
        `verdict ${parsed.verdict || "missing"}`,
        `route ${parsed.route || "missing"}`,
        ...(parsed.hint ? [`see hint ${parsed.hint}`] : []),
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
    view.giveUp(
      (err instanceof CannotRead ? err.message : friendlyMessage(err, provider.name)) + " Your pictures are still there to check again.",
      { detail: err?.detail, bad: true },
    );
    view.setActions([
      ...(err?.kind === "key" ? [openSettings] : []),
      ...(suggestsSwitch(err) ? [switchProvider] : []),
      ...sentAction(),
    ]);
  } finally {
    clearInterval(ticker);
    if (active === job) active = null;
    jobs.delete(job);
    release();
  }
}

// ---- hints for the reader's own method (Hints) ---------------------------
// A check found their method differs from the stored solution's but can still
// work. A hidden solution is worked out along it, from their working as read
// (not the pictures again), and the hints follow it from then on: the first
// of them comes at once, in the same exchange.

const FORK_NOTE = "Hints for my method works out a solution that follows your working, with the strongest model: slower and dearer than a hint.";
const NO_ROUTE_REPLY = "Worked through, your method doesn't lead to a solution after all, so the hints stay as they were. Hint 2 covers which technique applies.";

// The check a fork would start from: the latest exchange, if it found a
// different method that can still work, and the solution is still held back.
function forkable(k) {
  const last = k.chat[k.chat.length - 1];
  const check = last?.check;
  if (!check || check.forked || check.route !== "other" || !["partly", "notyet"].includes(check.verdict) || !check.reading) return null;
  return unlocked(k) || solutionShown(k) ? null : last;
}

async function forkHints(entry, mode) {
  const { card, selection } = entry;
  const k = kindOf(entry, mode);
  const from = forkable(k);
  if (!k.answer || !k.solution || k.chatJob || !from) return;
  const section = card.section(mode);
  const view = section.chat;
  const provider = getProvider();
  const key = loadKey();
  const option = modelChoice();
  const deepModel = deepChoice() || { label: provider.deepLabel, model: provider.deepLabel, fallback: true };
  const openSettings = { label: "Open Settings", run: () => settings.open() };
  const switchProvider = { label: "Choose another model or provider", run: () => settings.open("switch") };
  const question = "Hints for my method";

  view.start(question, jobs.size > 0, { typed: false });
  if (provider.needsKey && !key) {
    view.giveUp(`To get hints for your method, add your ${provider.free ? "free " : ""}${provider.name} key in Settings.`, { bad: true });
    view.setActions([openSettings]);
    return;
  }

  const ctrl = new AbortController();
  const job = { ctrl, entry, mode, undo: () => {} };
  let ticker = null;
  const settle = () => {
    if (k.chatJob !== job) return;
    k.chatJob = null;
    section.setActions(kindActions(entry, mode));
    hintButtons(entry, mode);
  };
  ctrl.signal.addEventListener("abort", () => {
    clearInterval(ticker);
    settle();
    view.giveUp("Stopped. The hints are as they were.");
  });
  k.chatJob = job;
  jobs.add(job);
  section.setActions(kindActions(entry, mode));
  hintButtons(entry, mode);
  const gone = () => ctrl.signal.aborted || !card.el.isConnected;
  let lastSent = null;
  const sentAction = () => (testing.showTiming() && lastSent
    ? [{ label: "What was sent", run: () => showRequest(view.sentArea(), lastSent) }]
    : []);

  let started = performance.now();
  let heard = false;
  let asking = deepModel.model;
  let progress = "";
  const tick = () => {
    if (gone()) return;
    if (progress) { view.loading(progress); return; }
    const waited = Math.round((performance.now() - started) / 1000);
    view.loading(`Working out a solution along your method with ${asking}: ${waited} s so far. This can take a minute or more`);
  };

  let forked = false;
  const release = await takeTurn();
  try {
    if (gone()) return;
    active = job;
    started = performance.now();
    tick();
    ticker = setInterval(tick, 1000);
    const { system, user, parts, stable, image, pageImage, images, sent } = await prepare(entry, mode, {
      deep: true, forking: from.check.reading, solution: k.solution, signal: ctrl.signal,
      onProgress: (text) => { progress = text; tick(); },
    });
    if (gone()) return;
    progress = "";
    started = performance.now();
    tick();
    lastSent = {
      provider: provider.name,
      model: deepModel.label,
      summary: sent.join(" · "),
      system: system.replace(inTags(k.solution), inTags(HIDDEN_SOLUTION)),
      user,
      image: picturesSent({ image, pageImage, images }),
    };
    const region = !selection.box ? null : selection.parts?.length > 1 ? boxPlace(selection) : selection.region;
    const requestKey = await textDigest(JSON.stringify({
      provider: provider.id, model: "fork:" + deepModel.id, system, user, doc: doc.id, page: selection.firstPage, region,
    })).catch(() => null);
    const saved = requestKey ? await savedAnswer(requestKey).catch(() => null) : null;
    if (gone()) return;

    const send = (level, signal) =>
      provider.explain({ system, user, parts, stable, image, pageImage, images, key, deep: level, variant: option.id, deepVariant: deepModel.id, signal, onText: () => { heard = true; } })
        .catch(keepPartial(signal));
    const strong = saved ? null : await askStrong({
      provider, deepModel, signal: ctrl.signal, send, heard: () => heard,
      onFallback: () => { asking = provider.deepFallbackLabel; tick(); },
    });
    const result = saved || strong.result;
    if (gone()) return;
    clearInterval(ticker);
    const text = tidyReply(String(result?.text ?? ""));
    if (result.cutOff || !text.trim()) {
      throw new CannotRead("The solution along your method couldn't be finished, so the hints are as they were. Try again, or choose another model in Settings.");
    }
    const fork = readFork(text);
    const timingLine = (extra) => {
      if (!testing.showTiming()) return;
      view.setTiming([
        ...(saved ? [`From saved answers (first asked ${shortDate(saved.savedAt)}); nothing was sent`] : []),
        `solved in ${seconds(performance.now() - started)}`,
        provider.name,
        result.model ?? "model not reported",
        ...(strong?.fellBack ? [`fell back to ${provider.deepFallbackLabel}`] : []),
        extra,
        ...sent,
      ].join(" · "));
    };
    if (fork.noRoute) {
      // Not saved: a later fork looks afresh.
      k.chat = [...k.chat, { question, answer: NO_ROUTE_REPLY, noRoute: true, provider: provider.name, model: result.model }];
      settle();
      section.setStatus(statusOf(k));
      inviteAnswer(entry, mode);
      view.finish(NO_ROUTE_REPLY);
      timingLine("no route");
      view.setActions(sentAction());
      await persistNote(entry);
      return;
    }
    if (requestKey && !saved) {
      saveAnswer(requestKey, { text: result.text, model: result.model, thinking: result.thinking, provider: provider.id }).catch(() => {});
    }
    // The fork: the hints follow this solution now, from the stage their working reached.
    const at = k.chat.indexOf(from);
    k.chat = k.chat.map((x) => (x === from ? { ...x, check: { ...x.check, forked: true } } : x));
    k.branch = {
      original: k.branch?.original ?? k.solution,
      originalRung: k.branch?.originalRung ?? (k.rung || 1),
      stage: fork.stage || k.rung || 1,
      provider: provider.name,
      model: result.model || (strong?.fellBack ? provider.deepFallbackLabel : deepModel.model),
    };
    k.solution = fork.solution;
    k.rung = fork.stage || k.rung || 1;
    view.markFork(at);
    timingLine(`stage ${fork.stage || "missing"}`);
    forked = true;
    settle();
    await persistNote(entry); // kept even if the hint after it fails: Next hint then gives it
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
    clearInterval(ticker);
    if (active === job) active = null;
    jobs.delete(job);
    release();
  }
  // The first hint along their method, in the same exchange.
  if (forked && card.el.isConnected) askFollowUp(entry, mode, "Hints for my method.", { next: true, started: true });
}

// The "Think harder" model, or as it does, the provider's quicker model if the
// strong one has produced nothing after a set wait. send(level, signal) makes
// the request; heard() says whether anything has arrived.
// Returns { result, fellBack, waitMs }.
async function askStrong({ provider, deepModel, signal, send, heard, onFallback = () => {} }) {
  const waitMs = provider.deepFallbackAfterMs && deepModel.fallback ? (testing.deepWaitMs() ?? provider.deepFallbackAfterMs) : 0;
  let inner = new AbortController();
  const relay = () => inner.abort();
  signal.addEventListener("abort", relay);
  let switched = false;
  const timer = waitMs ? setTimeout(() => { if (!heard()) { switched = true; inner.abort(); } }, waitMs) : null;
  try {
    return { result: await send(true, inner.signal), fellBack: false, waitMs };
  } catch (err) {
    if (!switched || signal.aborted) throw err;
    onFallback();
    inner = new AbortController();
    return { result: await send("fallback", inner.signal), fellBack: true, waitMs };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", relay);
  }
}

// Hints, after the last rung: the hidden solution, shown in the chat as the
// reply to the button or to what the reader typed. No request is sent.
function showSolution(entry, mode, question = "Show me the full solution.") {
  const k = kindOf(entry, mode);
  if (!k.solution || solutionShown(k) || k.chatJob) return;
  // After Hints for my method, the solution is the one worked out along their method.
  k.chat = [...k.chat, { question, answer: k.solution, revealed: true, caption: "Full solution", provider: k.branch?.provider ?? k.provider, model: k.branch?.model ?? k.model }];
  const section = entry.card.section(mode);
  section.chat.show(k.chat);
  section.setStatus(statusOf(k));
  section.setActions(kindActions(entry, mode));
  inviteAnswer(entry, mode);
  persistNote(entry);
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

// Everything is wired up (tests wait for this).
document.documentElement.dataset.ready = "1";
