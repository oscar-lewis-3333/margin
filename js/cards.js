// Flashcards as data: reading a reply's cards, and writing them out for the export.
// The reply's form is asked for in prompt.js (CARDS_TASK):
//   ## Topic
//   Q: question
//   A: answer
// Plain lines, not JSON, because the backslashes in LaTeX break JSON.
const TOPIC = /^(#{1,4})\s*(.+?)\s*$/;
const MARK = /^(?:\*\*)?([QA])\d*\s*(?:\*\*)?\s*:(?:\*\*)?\s*(.*)$/;

const FENCE = /^```[^`]*$/;

// The cards, and the one the text ended in (null if it ended with a new topic): `last` is not finished
// when the reply was cut off.
function read(text) {
  const cards = [];
  let topic = "";
  let card = null;
  let field = "";
  let code = false; // inside a fenced block
  const lines = String(text ?? "").split("\n");
  for (const [i, line] of lines.entries()) {
    const trimmed = line.trim();
    const mark = trimmed.match(MARK);
    const heading = !code && trimmed.match(TOPIC);
    // In an answer, a line with one # is a topic only just before a question: else it is a comment in some
    // code, or a # in the maths. The form asked for has two.
    const isTopic = heading && (!card || heading[1] !== "#" ||
      lines.slice(i + 1).find((l) => l.trim())?.trim().match(MARK)?.[1] === "Q");
    if (isTopic) {
      topic = heading[2].replace(/\*\*/g, "");
      card = null;
    } else if (mark?.[1] === "Q") {
      card = { topic, q: mark[2], a: "" };
      field = "q";
      code = false; // a block never closed does not take the cards after it
      cards.push(card);
    } else if (mark && card && field === "q") {
      field = "a";
      card.a = mark[2];
    } else if (card && (code || !/^-{3,}$/.test(trimmed))) {
      card[field] += "\n" + line; // an answer of several lines, such as one with displayed maths
      if (FENCE.test(trimmed)) code = !code;
    }
  }
  const out = [];
  let last = null;
  for (const c of cards) {
    const made = { topic: c.topic, q: c.q.trim(), a: c.a.trim() };
    const same = out.filter((o) => o.q === made.q);
    if (!made.q || same.some((o) => o.a === made.a)) continue;
    // The same question asked twice with different answers: the later card needs a name of its own.
    if (same.length) made.id = `${made.q}\n(${same.length + 1})`;
    out.push(made);
    if (c === card) last = made;
  }
  return { cards: out, last };
}

// [{ topic, q, a }] in order. a is "" while its answer has not arrived. id: only on a repeated question.
export const parseCards = (text) => read(text).cards;
// What a card is known by in a note's lists and in its study: its question as first written.
export const cardId = (card) => card.id ?? card.q;

const touched = (k, id) => !k.fresh?.includes(id) || !!k.out?.includes(id) || !!k.study?.[id];
// A note's cards that can be studied: those with an answer. The one a cut-off reply broke off in is left
// out, unless the reader had already saved, removed or changed it.
// k: the note's record { answer, cutOff, fresh, out, study }.
export function finishedCards(k) {
  const { cards, last } = read(k?.answer);
  return cards.filter((c) => c.a && (!k.cutOff || c !== last || touched(k, cardId(c))));
}

const written = (cards) => cards.map((c, i) =>
  `${c.topic && c.topic !== cards[i - 1]?.topic ? `## ${c.topic}\n` : ""}Q: ${c.q}\nA: ${c.a}`).join("\n\n");
// What a note's record becomes when its cards are made again. Cards the reader saved, removed or changed
// stay, ahead of the new ones, and a new card with the same question as one of them is not added.
// Returns { answer, fresh, out, study }, or { problem } when there is nothing to put in place of the old.
export function remadeCards(k, answer, cutOff) {
  const now = read(answer);
  const fresh = now.cards.map(cardId);
  const had = finishedCards(k);
  if (!finishedCards({ answer, cutOff, fresh }).length && (cutOff || had.length)) {
    return { problem: cutOff ? "The reply was cut off before its first card was finished." : "The new reply had no cards in it, so the ones you had were kept." };
  }
  const kept = had.filter((c) => touched(k, cardId(c)));
  if (!kept.length) return { answer, fresh, out: [], study: {} };
  const plain = (q) => q.replace(/\s+/g, " ");
  const twin = (c, list) => list.find((o) => plain(o.q) === plain(c.q));
  const broken = k.cutOff ? read(k.answer).last : null;
  const whole = cutOff ? now.cards.filter((c) => c !== now.last) : now.cards;
  const old = kept.map((c) => (broken && cardId(c) === cardId(broken) ? { ...c, a: twin(c, whole)?.a || c.a } : c)); // now with its whole answer
  const added = now.cards.filter((c) => !twin(c, old));
  const all = written([...old, ...added]) + (cutOff && !added.includes(now.last) ? "\n\n## …" : ""); // the last card listed is a finished one
  const ids = parseCards(all).map(cardId);
  const next = { answer: all, fresh: ids.slice(old.length), out: [], study: {} };
  old.forEach((c, i) => {
    const id = cardId(c);
    if (k.fresh?.includes(id)) next.fresh.push(ids[i]);
    if (k.out?.includes(id)) next.out.push(ids[i]);
    if (k.study?.[id]) next.study[ids[i]] = k.study[id];
  });
  return next;
}

// study: what the reader has done with a note's cards, by the question as first written:
// { [id]: { q, a (their wording), hint (their note to themselves), mark: "got" | "again" } }.
export function studied(card, study) {
  const mine = study?.[cardId(card)] || {};
  return { ...card, id: cardId(card), orig: { q: card.q, a: card.a }, q: mine.q || card.q, a: mine.a || card.a, hint: mine.hint || "", got: mine.mark === "got", again: mine.mark === "again" };
}

// study with one card's changes. A change of "" takes that field away.
export function studyWith(study, id, changes) {
  const next = { ...study, [id]: { ...study?.[id], ...changes } };
  for (const [name, value] of Object.entries(next[id])) if (!value) delete next[id][name];
  if (!Object.keys(next[id]).length) delete next[id];
  return next;
}

// The marks in a study, { [id]: "got" | "again" }, and the study with those marks put back: only the
// marks, and not on a card marked since.
export const marksOf = (study) => Object.fromEntries(Object.entries(study || {}).filter(([, s]) => s.mark).map(([id, s]) => [id, s.mark]));
export function withMarks(study, marks) {
  let next = { ...study };
  for (const [id, mark] of Object.entries(marks)) if (!next[id]?.mark) next = studyWith(next, id, { mark });
  return next;
}

// For the Markdown export, whose headings for a kind are at level 3. k: the note's record, when it was cut off.
export function cardsMarkdown(text, study, k = null) {
  const written = (k?.cutOff ? finishedCards(k) : parseCards(text)).map((c) => studied(c, study));
  if (!written.length) return String(text ?? "").trim();
  const cards = written.filter((c) => !k?.out?.includes(c.id)); // not the ones the reader removed
  const out = [];
  let topic = null;
  for (const c of cards) {
    if (c.topic !== topic && c.topic) out.push(`#### ${c.topic}`);
    topic = c.topic;
    out.push(`**Q:** ${c.q}`, `**A:** ${c.a}`);
    if (c.hint) out.push(`*My note:* ${c.hint}`);
  }
  return out.join("\n\n");
}
