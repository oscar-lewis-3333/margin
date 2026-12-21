// Two tabs asked for the same lines at the same moment, so each made its own note. Neither tab
// could know: the check for an existing note (in app.js) only sees this tab's notes. After a note
// is first saved, this settles it against what storage holds: of two identical notes the one made
// first stays, and the other is deleted, so both tabs reach the same answer without talking.
// Only plain twins are settled: the same kinds, each asked by an identical request, and no chat
// on either, so nothing the reader wrote is ever thrown away.
import { sameSummary } from "./notemodel.js";

const hasChat =(note) => Object.values(note?.answers || {}).some((a) => a?.chat?.length);

export function twinOf(a, b) {
  if (!a || !b || a.id === b.id || a.docId !== b.docId || hasChat(a) || hasChat(b) || a.own || b.own) return false;
  const kinds = Object.keys(a.answers || {});
  if (!kinds.length || kinds.length !== Object.keys(b.answers || {}).length) return false;
  // A summary made longer keeps its first request's key, so its length and type are compared too.
  return kinds.every((k) => a.answers[k]?.requestKey && a.answers[k].requestKey === b.answers?.[k]?.requestKey &&
    (k !== "summary" || sameSummary(a.answers[k], b.answers[k])));
}

// The earlier one wins; the id only breaks a tie, so both tabs choose alike.
export const winsOver = (a, b) => a.createdAt < b.createdAt || (a.createdAt === b.createdAt && a.id < b.id);

// Settles `mine` against its twins in storage. Returns the note that stays when `mine` was deleted
// (the caller then drops its card), or null when `mine` stays (its twins are deleted, and their
// tabs take them off when told of the deletion).
export async function settleTwins(mine, { notesFor, deleteNote }) {
  const twins = (await notesFor(mine.docId)).filter((n) => twinOf(mine, n));
  const winner = twins.find((n) => !winsOver(mine, n));
  if (winner) {
    await deleteNote(mine.id);
    return winner;
  }
  for (const n of twins) await deleteNote(n.id);
  return null;
}
