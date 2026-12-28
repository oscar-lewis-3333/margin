// Saved notes on the page: a small marker in the right margin of a PDF page
// beside each explained passage, and the Markdown export.
import { APP_NAME } from "./name.js";
import { workingSent, workingMarkdown } from "./working.js";
import { summaryLengthLabel, summaryTypeLabel } from "./prompt.js";
import { cardsMarkdown } from "./cards.js";
import { recordedNote } from "./sample.js";

// Markers live inside PDF.js's page elements, which it empties when it
// redraws a page (zooming, or scrolling far away and back), so they are put
// back each time a page is drawn (placeOn).
// Each marker is a pen (opens the note's card) with a small red circle under
// it that appears on hover or focus (deletes the note).
export function createMarkers(container, { onOpen, onDelete }) {
  let notes = []; // [{ id, anchor: { page, marks }, label }]

  const topOf = (note) => Math.max(0, Math.min(...note.anchor.marks.map((m) => m.y)));

  function placeOn(pageEl) {
    if (!pageEl) return;
    const page = Number(pageEl.dataset.pageNumber);
    for (const old of pageEl.querySelectorAll(".note-mark")) old.remove();
    const here = notes.filter((n) => n.anchor?.page === page && n.anchor.marks?.length).sort((a, b) => topOf(a) - topOf(b));
    let lastTop = -1;
    let shift = 0;
    for (const note of here) {
      const top = topOf(note);
      shift = top - lastTop < 0.025 ? shift + 1 : 0; // markers at the same height sit side by side
      lastTop = top;
      const mark = document.createElement("span");
      mark.className = "note-mark";
      mark.dataset.note = note.id;
      mark.style.top = `calc(${(top * 100).toFixed(3)}% - 2px)`;
      mark.style.right = `${4 + shift * 24}px`;
      mark.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); });
      const marker = document.createElement("button");
      marker.type = "button";
      marker.className = "note-marker";
      marker.title = `Open “${note.label}”`;
      marker.setAttribute("aria-label", `Open “${note.label}”`);
      // The ✎ is drawn by CSS (.note-marker::before), not written as text: the
      // marker sits inside the page, so a highlight across pages would take it in.
      // pointerdown is cancelled above (no text selection), so focus is given
      // here: on a touch screen, the first tap also brings up the cross.
      marker.addEventListener("click", (e) => { e.stopPropagation(); marker.focus(); onOpen(note.id); });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "note-marker-delete";
      remove.title = `Delete “${note.label}”`;
      remove.setAttribute("aria-label", `Delete “${note.label}”`);
      remove.addEventListener("click", (e) => { e.stopPropagation(); onDelete(note.id, remove); });
      mark.append(marker, remove);
      pageEl.append(mark);
    }
  }
  const pageEl = (n) => container.querySelector(`.page[data-page-number="${n}"]`);
  const placeAll = () => container.querySelectorAll(".page").forEach(placeOn);

  return {
    set(list) { notes = list.slice(); placeAll(); },
    add(note) { notes = notes.filter((n) => n.id !== note.id).concat(note); placeOn(pageEl(note.anchor.page)); },
    remove(id) {
      const gone = notes.find((n) => n.id === id);
      notes = notes.filter((n) => n.id !== id);
      if (gone) placeOn(pageEl(gone.anchor.page));
    },
    placeOn: (pageNumber) => placeOn(pageEl(pageNumber)),
  };
}

// ---- one note, changed in two tabs ----
export const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// base: the note as this tab last saw it saved. mine: as this tab has it now.
// theirs: as it is stored. Each { title, answers }. A change made in only one
// tab is kept; where both changed one explanation, so is as much as can be.
export function mergeNote(base, mine, theirs) {
  const answers = {};
  for (const id of new Set([...Object.keys(theirs.answers), ...Object.keys(mine.answers)])) {
    const merged = mergeAnswer(base.answers[id], mine.answers[id], theirs.answers[id]);
    if (merged) answers[id] = merged;
  }
  // Each tab deleted a different one of the last two: a note is never left with none.
  const none = !Object.keys(answers).length && Object.keys(theirs.answers).length;
  // The reader's own words: whichever tab changed them (this one, if both did).
  const own = (mine.own || "") !== (base.own || "") ? mine.own || "" : theirs.own || "";
  return {
    title: mine.title !== base.title ? mine.title : theirs.title,
    ...(("own" in mine || "own" in theirs) && { own }),
    answers: none ? { ...mine.answers } : answers,
  };
}
// Hints: what Clear chat keeps and Try again does not count as talk: the
// revealed solution, and a check that marked the working correct, which earns
// the solution just as the last hint does.
// A check's verdict in words, for its caption, the export and the chat after it.
export const VERDICT_WORDS = {
  correct: "correct",
  slips: "correct, with small slips",
  partly: "partly correct",
  notyet: "not right yet",
  unreadable: "couldn't be read",
};
export const earned = (x) => !!x?.revealed || x?.check?.verdict === "correct" || x?.check?.verdict === "slips";
// The same exchange, whether or not one copy has been forked from since.
const unforked = (x) => (x?.check?.forked ? { ...x, check: { ...x.check, forked: undefined } } : x);
const sameTalk = (x, y) => same(unforked(x), unforked(y));
function mergeAnswer(base, mine, theirs) {
  if (same(mine, base)) return theirs;
  if (same(theirs, base) || same(mine, theirs)) return mine;
  if (!mine || !theirs) return mine || theirs; // deleted in one tab, added to in the other
  const asked = (a) => (a.chat || []).some((x) => !earned(x));
  // Hints for my method replaces the solution: the hints are still the same answer's.
  const solutionOf = (a) => a.branch?.original ?? a.solution;
  // Two different answers: the one that has been talked about stays.
  if (mine.answer !== theirs.answer || solutionOf(mine) !== solutionOf(theirs)) return asked(theirs) && !asked(mine) ? theirs : mine;
  const before = (base?.answer === mine.answer && base?.chat) || [];
  const extendsIt = (a) => before.every((x, i) => sameTalk(x, a.chat?.[i]));
  if (!extendsIt(mine)) return extendsIt(theirs) ? theirs : mine;
  if (!extendsIt(theirs)) return mine;
  let chat = [...(theirs.chat || [])];
  for (const x of (mine.chat || []).slice(before.length)) {
    if (!chat.slice(before.length).some((y) => sameTalk(x, y) || (x.revealed && y.revealed))) chat.push(x);
  }
  // A check forked in either tab stays forked.
  const forked = new Set([...(mine.chat || []), ...(theirs.chat || [])].filter((x) => x?.check?.forked).map((x) => JSON.stringify(unforked(x))));
  chat = chat.map((x) => (x?.check && !x.check.forked && forked.has(JSON.stringify(unforked(x))) ? { ...x, check: { ...x.check, forked: true } } : x));
  // A fork made in only one tab is kept; made in both, this tab's. The rung
  // goes with it: a fork can move the hints back to an earlier one.
  const sameFork = same(mine.branch, theirs.branch);
  const lead = !sameFork && same(mine.branch, base?.branch) ? theirs : mine;
  // Flashcards removed, and those not yet saved: either tab's, less any that either has taken off the list.
  const listed = (name) => [...new Set([...(mine[name] || []), ...(theirs[name] || [])])]
    .filter((q) => !(base?.[name]?.includes(q) && !(mine[name]?.includes(q) && theirs[name]?.includes(q))));
  const out = listed("out");
  const fresh = listed("fresh");
  // Cards' wording, notes and marks: field by field, whichever tab changed it (this one, if both did).
  const study = {};
  for (const id of new Set([...Object.keys(mine.study || {}), ...Object.keys(theirs.study || {})])) {
    const [b, m, t] = [base, mine, theirs].map((x) => x?.study?.[id] || {});
    const card = {};
    for (const name of ["q", "a", "hint", "mark"]) {
      const value = m[name] === b[name] ? t[name] : m[name];
      if (value) card[name] = value;
    }
    if (Object.keys(card).length) study[id] = card;
  }
  return {
    ...mine,
    ...((mine.out || theirs.out) && { out: out.length ? out : undefined }),
    ...((mine.fresh || theirs.fresh) && { fresh: fresh.length ? fresh : undefined }),
    ...((mine.study || theirs.study) && { study: Object.keys(study).length ? study : undefined }),
    ...(lead !== mine && { solution: lead.solution, branch: lead.branch }),
    ...(mine.rung && { rung: sameFork ? Math.max(mine.rung, theirs.rung || 0) : lead.rung }),
    ...(chat.length && { chat }),
  };
}

// ---- Markdown export ----
const DATE = { day: "numeric", month: "long", year: "numeric" };
const dateOf = (ms) => new Date(ms).toLocaleDateString("en-GB", DATE);

// Text from the PDF, or a name, is not Markdown: its symbols are kept as they are.
const asWritten = (text) => String(text ?? "").replace(/[\\`*_~<[]/g, "\\$&");
const quoted = (text) => asWritten(text).replace(/\$/g, "\\$").replace(/^([#+>-])/, "\\$1").replace(/^(\d+)([.)])/, "$1\\$2");
// notes: note records; unsaved marks one this browser would not save. kinds: [{ id, label }], in the order to list answers.
// labelFor(id, answer): the heading for one answer (its language, for code).
export function notesToMarkdown(docName, notes, kinds, labelFor = (id) => kinds.find((k) => k.id === id)?.label || id) {
  const ordered = notes.slice().sort((a, b) =>
    a.selection.firstPage - b.selection.firstPage ||
    (a.selection.anchor.marks[0]?.y ?? 0) - (b.selection.anchor.marks[0]?.y ?? 0) ||
    a.createdAt - b.createdAt);
  const out = [
    `# Notes on ${asWritten(docName)}`,
    "",
    `Exported from ${APP_NAME} on ${dateOf(Date.now())}. ${ordered.length} note${ordered.length === 1 ? "" : "s"}, in page order. ` +
    "Maths is written in LaTeX between dollar signs.",
  ];
  for (const note of ordered) {
    const s = note.selection;
    const pages = `Page ${s.firstPage}${s.lastPage > s.firstPage ? `–${s.lastPage}` : ""}`;
    out.push("", `## ${note.title ? `${asWritten(note.title)} (${pages.toLowerCase()})` : pages}`, "");
    if (s.box && note.thumb) out.push(`![Boxed region on page ${s.firstPage}](${note.thumb})`, "");
    if (s.text) out.push("> " + quoted(s.text.replace(/\s+/g, " ").trim()), "");
    else if (!note.thumb && !s.page) out.push(`> (Boxed region on page ${s.firstPage})`, "");
    if (note.own) out.push("", "### My note", "", note.own);
    for (const kind of kinds) {
      const a = note.answers?.[kind.id];
      if (!a?.answer) continue;
      const body = kind.id === "cards" ? cardsMarkdown(a.answer, a.study, a) : a.answer.trim();
      if (!body) continue; // every card was removed
      out.push("", `### ${labelFor(kind.id, a)}`, "", body, "");
      const about = [a.deep ? "Deeper answer" : null, a.cutOff ? "Answer cut off before it finished" : null, a.style ? `Style: ${a.style}` : null, a.summaryLength ? `Length: ${summaryLengthLabel(a.summaryLength)}` : null, a.summaryType === "other" && a.summaryOwn ? `Type: Own: “${a.summaryOwn}”` : a.summaryType ? `Type: ${summaryTypeLabel(a.summaryType)}` : null, a.recorded ? recordedNote(a.recorded) : [a.provider, a.model].filter(Boolean).join(", ")].filter(Boolean);
      if (about.length) out.push(`*${about.join(" · ")}*`);
      // The chat that followed, in order; a revealed Hints solution and a check of the reader's working are labelled as such.
      for (const x of a.chat || []) {
        if (!x?.answer) continue;
        if (x.revealed) out.push("", "**Full solution:**", "", x.answer.trim());
        else if (x.check) {
          const verdict = VERDICT_WORDS[x.check.verdict];
          out.push("", `*Checked working (${workingSent(x.check)})*${verdict ? `: **${verdict}**` : ""}`);
          if (x.check.working) out.push("", workingMarkdown(x.check.working));
          out.push("", x.answer.trim());
          if (x.check.forked) out.push("", "*From here, the hints follow your method.*");
        }
        else out.push("", `**You:** ${String(x.question || "").replace(/\s+/g, " ").trim()}`, "", x.answer.trim());
      }
    }
    out.push("", note.unsaved ? "*Not saved in this browser*" : `*Saved ${dateOf(note.updatedAt || note.createdAt)}*`);
  }
  return out.join("\n") + "\n";
}

// Offers text as a file download.
export function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
