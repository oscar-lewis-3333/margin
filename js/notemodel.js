// What a note is, as data: the records kept in storage, and the in-memory kinds built from them.
// Nothing here touches the page, so it can be tested on its own.
import { MODES, kindLang, codeKind, DEFAULT_SUMMARY_LENGTH, DEFAULT_SUMMARY_TYPE } from "./prompt.js";

// Notes saved before notes held several kinds had one answer each:
// { mode, answer, deep, deepNote, provider, model, requestKey }.
// Code answers were all kept under "python", with the language in `lang`.
export function migrate(note) {
  if (note.answers) {
    const py = note.answers.python;
    if (!py?.lang || py.lang === "python" || !kindLang(codeKind(py.lang))) return note;
    const { python, ...answers } = note.answers;
    return { ...note, answers: { [codeKind(py.lang)]: py, ...answers } };
  }
  const { mode, answer, deep, deepNote, provider, model, requestKey, ...rest } = note;
  return { ...rest, title: note.title || "", answers: answer ? { [mode || MODES[0].id]: { answer, deep, deepNote, provider, model, requestKey } } : {} };
}

// Where a note sits in the list: its page, then how far down the page it starts.
export function orderOf(selection) {
  const tops = (selection.anchor?.marks || []).map((m) => m.y).filter((y) => y >= 0 && y < 1);
  return selection.firstPage + (tops.length ? Math.min(...tops) : 0) * 0.999;
}

export const kindFrom = (a) => ({ answer: a.answer, deep: !!a.deep, deepNote: a.deepNote || "", cutOff: !!a.cutOff, wordsOnly: a.wordsOnly || "", recorded: a.recorded || null, style: a.style || "", styleChoice: a.styleChoice || null, summaryLength: a.summaryLength || "", summaryType: a.summaryType || "", summaryOwn: a.summaryOwn || "", summaryRaised: !!a.summaryRaised, solution: a.solution || "", rung: a.rung || 0, branch: a.branch || null, provider: a.provider, model: a.model, requestKey: a.requestKey, chat: a.chat || [], out: a.out || [], fresh: a.fresh || [], study: a.study || {} });

export const recordOf = (k) => ({
  answer: k.answer, deep: k.deep, deepNote: k.deepNote, provider: k.provider, model: k.model, requestKey: k.requestKey,
  ...(k.cutOff && { cutOff: true }), ...(k.wordsOnly && { wordsOnly: k.wordsOnly }), ...(k.recorded && { recorded: k.recorded }), ...(k.style && { style: k.style, styleChoice: k.styleChoice }), ...(k.summaryLength && { summaryLength: k.summaryLength }), ...(k.summaryType && k.summaryType !== "paragraph" && { summaryType: k.summaryType }), ...(k.summaryRaised && { summaryRaised: true }), ...(k.summaryType === "other" && k.summaryOwn && { summaryOwn: k.summaryOwn }),
  ...(k.solution && { solution: k.solution, rung: k.rung }), ...(k.branch && { branch: k.branch }), ...(k.chat.length && { chat: k.chat }), ...(k.out?.length && { out: k.out }), ...(k.fresh?.length && { fresh: k.fresh }), ...(Object.keys(k.study || {}).length && { study: k.study }),
});
// Whether a note holds something that only the reader could bring back: not one that is all recorded answers (sample.js).
export const liveOrOwn = ({ own, answers }) => !!own || Object.values(answers).some((a) => !a.recorded);
export function contentOf(entry) {
  const answers = {};
  for (const [mode, k] of Object.entries(entry.kinds)) if (k.answer) answers[mode] = recordOf(k);
  return { title: entry.title || "", own: entry.own || "", answers };
}
// A stored note's content, in the form contentOf gives, so the two compare.
export function contentIn(saved) {
  const note = migrate(saved);
  const answers = {};
  for (const [mode, a] of Object.entries(note.answers)) if (a.answer) answers[mode] = recordOf(kindFrom(a));
  return { title: note.title || "", own: note.own || "", answers };
}

// Whether two summaries are of the same length, type and description. Notes leave the defaults out.
export const sameSummary = (a, b) =>
  (a.summaryLength || DEFAULT_SUMMARY_LENGTH) === (b.summaryLength || DEFAULT_SUMMARY_LENGTH) &&
  (a.summaryType || DEFAULT_SUMMARY_TYPE) === (b.summaryType || DEFAULT_SUMMARY_TYPE) &&
  (a.summaryOwn || "") === (b.summaryOwn || "");

// What a note knows about one kind of explanation.
export const kindOf = (entry, mode) =>
  (entry.kinds[mode] ||= { answer: "", deep: false, deepNote: "", busy: false, lastSent: null, chat: [], chatJob: null });
