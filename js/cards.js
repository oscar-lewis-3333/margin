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

// For the Markdown export, whose headings for a kind are at level 3.
export function cardsMarkdown(text) {
  const cards = parseCards(text);
  if (!cards.length) return String(text ?? "").trim();
  const out = [];
  let topic = null;
  for (const c of cards) {
    if (c.topic !== topic && c.topic) out.push(`#### ${c.topic}`);
    topic = c.topic;
    out.push(`**Q:** ${c.q}`, `**A:** ${c.a}`);
  }
  return out.join("\n\n");
}
