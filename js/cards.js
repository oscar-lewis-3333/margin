// Flashcards as data: reading a reply's cards, and writing them out for the export.
// The reply's form is asked for in prompt.js (CARDS_TASK):
//   ## Topic
//   Q: question
//   A: answer
// Plain lines, not JSON, because the backslashes in LaTeX break JSON.
const TOPIC = /^#{1,4}\s*(.+?)\s*$/;
const MARK = /^(?:\*\*)?([QA])\d*\s*(?:\*\*)?\s*:(?:\*\*)?\s*(.*)$/;

// [{ topic, q, a }] in order. a is "" while its answer has not arrived.
export function parseCards(text) {
  const cards = [];
  let topic = "";
  let card = null;
  let field = "";
  for (const line of String(text ?? "").split("\n")) {
    const trimmed = line.trim();
    const heading = trimmed.match(TOPIC);
    const mark = trimmed.match(MARK);
    if (heading) {
      topic = heading[1].replace(/\*\*/g, "");
      card = null;
    } else if (mark?.[1] === "Q") {
      card = { topic, q: mark[2], a: "" };
      field = "q";
      cards.push(card);
    } else if (mark && card && field === "q") {
      field = "a";
      card.a = mark[2];
    } else if (card && !/^-{3,}$/.test(trimmed)) {
      card[field] += "\n" + line; // an answer of several lines, such as one with displayed maths
    }
  }
  return cards.map((c) => ({ topic: c.topic, q: c.q.trim(), a: c.a.trim() })).filter((c) => c.q);
}

// study: what the reader has done with a note's cards, by the question as first written:
// { [id]: { q, a (their wording), hint (their note to themselves), mark: "got" | "again" } }.
export function studied(card, study) {
  const mine = study?.[card.q] || {};
  return { ...card, id: card.q, orig: { q: card.q, a: card.a }, q: mine.q || card.q, a: mine.a || card.a, hint: mine.hint || "", got: mine.mark === "got", again: mine.mark === "again" };
}

// study with one card's changes. A change of "" takes that field away.
export function studyWith(study, id, changes) {
  const next = { ...study, [id]: { ...study?.[id], ...changes } };
  for (const [name, value] of Object.entries(next[id])) if (!value) delete next[id][name];
  if (!Object.keys(next[id]).length) delete next[id];
  return next;
}

// For the Markdown export, whose headings for a kind are at level 3.
export function cardsMarkdown(text, study) {
  const cards = parseCards(text).map((c) => studied(c, study));
  if (!cards.length) return String(text ?? "").trim();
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
