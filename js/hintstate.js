// What a note's Hints say about themselves, worked out from its chat: how far up the ladder the
// reader is, whether the hidden solution may be shown, which hint a check points to. Pure functions of a
// kind's record (k: { rung, branch, chat, ... }), so they can be tested without a page.
import { earned, VERDICT_WORDS } from "./notes.js";
import { HINT_RUNGS } from "./prompt.js";

// The solution may be shown: every rung given, or a check marked the working correct.
export const markedCorrect = (k) => k.chat.some((x) => x.check && earned(x));
export const unlocked = (k) => (k.rung || 0) >= HINT_RUNGS || markedCorrect(k);
// The hint a check points to, while that check is the latest thing in the chat (0 if none).
export function hintPointedTo(k) {
  const last = k.chat[k.chat.length - 1];
  const check = last?.check;
  // Their method could not be finished after all: as for a dead end.
  const n = last?.noRoute ? 2
    : !check?.hint || !["partly", "notyet"].includes(check.verdict) || !["same", "deadend"].includes(check.route) ? 0
    : check.hint;
  // After Hints for my method, the hints up to its stage were written for another method.
  return k.branch && n <= k.branch.stage ? 0 : n;
}

// Hints: how far up the ladder, and when the hidden solution may be shown.
export const hintProgress = (k) =>
  !k.rung ? ""
  : `Hint ${k.rung} of ${HINT_RUNGS}` + (k.branch ? ", following your method" : "") + (
    solutionShown(k) ? ", full solution shown"
    : k.rung >= HINT_RUNGS ? ": the full solution can now be shown"
    : markedCorrect(k) ? ": your working was marked correct, so the full solution can now be shown"
    : "");
export const solutionShown = (k) => k.chat.some((x) => x.revealed);
// "What was sent" must not give the solution away.
export const HIDDEN_SOLUTION = "(left out here: it is hidden until every hint has been given)";
export const inTags = (text) => `<solution>\n${text}\n</solution>`;

// What a check's verdict is called above it. With no verdict (the marks
// missing), it is only said to be checked: nothing unlocks or points.
export const checkCaption = (verdict) => (VERDICT_WORDS[verdict] ? `Your working: ${VERDICT_WORDS[verdict]}` : "Your working, checked");
// A check, in a later chat turn: words only, as the pictures are not sent again.
export function asTalk(x) {
  if (/^Hints for my method\.?$/.test(x.question || "")) return { ...x, question: "(I asked for hints that follow my method.)" };
  if (!x.check) return x;
  const n = x.check.pictures || (x.check.working ? 0 : 1);
  const pictures = `${n} picture${n === 1 ? "" : "s"}`;
  return {
    question: !x.check.working ? `(I sent ${pictures} of my working to be checked.)` : `(I sent my typed working${n ? ` and ${pictures}` : ""} to be checked.)`,
    answer: [
      x.check.reading && `Reading: ${x.check.reading}`,
      VERDICT_WORDS[x.check.verdict] && `Marked: ${VERDICT_WORDS[x.check.verdict]}.`,
      x.answer,
    ].filter(Boolean).join("\n\n"),
  };
}

export const FORK_NOTE = "Hints for my method works out a solution that follows your working, with the strongest model: slower and dearer than a hint.";
export const NO_ROUTE_REPLY = "Worked through, your method doesn't lead to a solution after all, so the hints stay as they were. Hint 2 covers which technique applies.";

// The check a fork would start from: the latest exchange, if it found a
// different method that can still work, and the solution is still held back.
export function forkable(k) {
  const last = k.chat[k.chat.length - 1];
  const check = last?.check;
  if (!check || check.forked || check.route !== "other" || !["partly", "notyet"].includes(check.verdict) || !check.reading) return null;
  return unlocked(k) || solutionShown(k) ? null : last;
}
