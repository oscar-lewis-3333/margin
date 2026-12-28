// Saving a note and keeping it in step: writing it to storage, merging what another tab changed,
// taking in a note another tab saved or deleted, and deleting one with an Undo. Which tab did what
// is settled in store.js (one transaction per save) and notes.js (the merge); this is the part that
// knows the page's cards. What it needs from the rest of the app comes in through ctx. era and doc
// are read from ctx when used, as both change: "Delete all" starts a new era, and another PDF can be opened.
import { newId, saveNote, noteById, deleteNote, notesFor, watchNotes, askToKeep } from "./store.js";
import { settleTwins } from "./twins.js";
import { mergeNote, same } from "./notes.js";
import { migrate, recordOf, kindOf, kindFrom, contentOf, contentIn, liveOrOwn } from "./notemodel.js";
import { shortDate } from "./replyutil.js";
import { APP_NAME } from "./name.js";
import { jobs, dropJobs } from "./jobs.js";

export function createPersistence(ctx) {
  const { storageProblem, forgotten, entries, noteActions, refreshExport, showAnswer, refreshMenus, markers, markerOf, restoreCard, discardNote, sidebar } = ctx;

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
  async function newNote(entry, now = Date.now()) {
    const { text, firstPage, lastPage, anchor, region, box, partial, parts, section, page } = entry.selection;
    return {
      id: newId(), docId: entry.doc.id, docName: entry.doc.name, createdAt: now,
      selection: { text, firstPage, lastPage, anchor, region, box, ...(partial && { partial }), ...(parts && { parts }), ...(section && { section }), ...(page && { page }) },
      thumb: await thumbOf(entry),
    };
  }
  // Whether it saves was settled when it was asked for (persistNote): a save
  // still waiting when another PDF opens is written, to its own document, but
  // nothing from before "Delete all" is.
  async function writeNote(entry) {
    if (entry.era !== ctx.era) return;
    const home = entry.doc; // the document it belongs to, open or not
    if (!home.id) { storageProblem(); return; }
    const now = Date.now();
    const first = !entry.note;
    const note = entry.note ? { ...entry.note } : await newNote(entry, now);
    const mine = contentOf(entry);
    Object.assign(note, mine, { updatedAt: now });
    if (entry.era !== ctx.era) return; // everything was deleted while the thumbnail was made
    // Another tab may have changed it. Gone from storage: written back whole, so new work is not lost.
    const written = await saveNote(note, (stored) =>
      (stored && entry.base ? { ...note, ...mergeNote(entry.base, mine, contentIn(stored)) } : note));
    if (!written) return;
    entry.note = written; // also when deleted meanwhile, for its Undo
    entry.base = mine;
    // Saved. Shown only if its document is still open and it was not deleted meanwhile.
    if (forgotten(entry) || entry.removed) return;
    // Some browsers put the question to the reader: not on a first look at the sample.
    if (!askedToKeep && liveOrOwn(mine)) { askedToKeep = true; askToKeep(); }
    entries.set(note.id, entry);
    adopt(entry, written); // what another tab had added
    // Not while more is on its way for it. A request whose answer is the one being saved here is still listed.
    const working = ({ mode }) => !mode || entry.kinds[mode]?.busy || entry.kinds[mode]?.chatJob;
    if (first && ![...jobs].some((job) => job.entry === entry && working(job))) await settleTwin(entry, written);
    if (entry.removed) return;
    if (first) entry.card.setActions(noteActions(entry)); // the kinds menu, without the one now answered
    refreshExport();
  }

  // Another tab may have made the same note at the same moment (see twins.js). If this one is the
  // one that goes, its card goes and the other tab's note is shown instead.
  async function settleTwin(entry, note) {
    if (entry.card.ownText()) return; // typed and not saved yet, so storage does not show that this one has more
    let winner;
    try { winner = await settleTwins(note, { notesFor, deleteNote }); } catch { return; } // kept as it is
    if (!winner) return;
    entry.removed = true;
    entry.card.remove();
    entries.delete(note.id);
    markers.remove(note.id);
    refreshExport();
    if (ctx.doc !== entry.doc) return;
    if (!entries.has(winner.id)) {
      restoreCard(winner);
      markers.add(markerOf(winner));
    }
    entries.get(winner.id)?.card.reveal();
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
    if ((entry.own || "") === entry.base.own && theirs.own !== entry.base.own) {
      entry.own = entry.base.own = theirs.own;
      entry.card.setOwn(entry.own);
    }
    if (changed) {
      entry.card.setActions(noteActions(entry));
      refreshMenus(entry);
    }
    entry.card.setWhen(shortDate(saved.updatedAt || saved.createdAt));
    markers.add(markerOf(entry.note));
    refreshExport(); // another tab's changes reach the review deck too
  }

  const leaving = new Map(); // note id -> its deletion by this tab
  // Another tab saved or deleted a note.
  watchNotes(async (id) => {
    await leaving.get(id); // or a read could find what is being deleted
    const mine = ctx.doc;
    const began = ctx.era;
    const entry = entries.get(id);
    if (!entry) {
      const saved = await noteById(id).catch(() => null);
      if (!saved || ctx.doc !== mine || began !== ctx.era || saved.docId !== ctx.doc.id || entries.has(id)) return;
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
    const note = entry.note; // none if this browser would not save it
    if (!note && !entry.own && !Object.values(entry.kinds).some((k) => k.answer)) {
      discardNote(entry);
      sidebar.notice("Note removed.");
      return;
    }
    const began = ctx.era;
    // Typed under its answers and not answered: Undo brings it back too. Read before its requests are dropped.
    const drafts = Object.keys(entry.kinds).map((mode) => [mode, entry.card.section(mode)?.chat.draft()]);
    dropJobs(entry); // an answer arriving later would save it again
    entry.removed = true;
    entry.card.remove();
    if (note) {
      entries.delete(note.id);
      markers.remove(note.id);
    }
    refreshExport();
    let undone = false;
    const undo = {
      label: "Undo",
      run: async () => {
        undone = true;
        await removed; // the deletion finishes before the note is put back
        if (began !== ctx.era) return; // everything has been deleted since
        // With any save that was on its way. One never saved is tried again.
        const last = entry.note || { ...(await newNote(entry)), ...contentOf(entry), updatedAt: Date.now() };
        let back = last;
        if (!entry.doc.id) storageProblem();
        else try {
          back = (await saveNote(last, (stored) => (stored
            ? { ...last, ...mergeNote({ title: "", answers: {} }, contentIn(last), contentIn(stored)) }
            : last))) || last;
        } catch { storageProblem(); }
        // Back in storage either way; shown only in its own document's panel.
        if (began !== ctx.era || ctx.doc !== entry.doc || entries.has(last.id)) return; // or another tab brought it back
        const { card } = restoreCard(back);
        for (const [mode, draft] of drafts) if (draft && card.hasSection(mode)) card.section(mode).chat.setDraft(draft);
        markers.add(markerOf(back));
        refreshExport();
      },
    };
    // After any save on its way, which would otherwise write it back.
    const removed = inTurn(entry, () => entry.note && deleteNote(entry.note.id).catch(() => {
      if (undone || began !== ctx.era || ctx.doc !== entry.doc) return;
      sidebar.notice(`This browser would not let ${APP_NAME} delete “${entry.title || "that note"}”, so it will be back when you reopen this PDF.`, undo);
    }));
    if (note) leaving.set(note.id, removed);
    sidebar.notice(entry.title ? `Deleted “${entry.title}”.` : "Note deleted.", undo);
  }

  return { persistNote, removeNote, inTurn };
}
