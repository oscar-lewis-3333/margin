// Flashcards on a note: one card at a time, turned over to see the answer.
// renderCards is called again as a reply streams in, so the card in view and
// the keyboard focus are kept: the view is built once and then only filled.
import { parseCards } from "./cards.js";
import { renderReply } from "./math.js";

// Only headings and a question mark not yet finished: the first card is still on its way.
const NOT_YET = /^\s*(?:#[^\n]*(?:\n|$)\s*)*(?:\**Q?\d*\**:?\**)?\s*$/;

function element(tag, className, text = "") {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}
function button(label, run) {
  const b = element("button", "btn small", label);
  b.type = "button";
  b.addEventListener("click", run);
  return b;
}

function makeView() {
  const view = { cards: [], at: 0, turned: false, first: "", shown: null };
  const el = element("div", "flash");
  el.tabIndex = 0;
  el.setAttribute("aria-label", "Flashcards. Left and right arrows move between cards, Space turns one over.");
  const topic = element("span", "flash-topic");
  topic.dir = "auto";
  const count = element("span", "flash-count");
  const head = element("div", "flash-head");
  head.append(topic, count);
  const side = element("p", "flash-side");
  const words = element("div", "flash-words");
  const face = element("div", "flash-face");
  face.append(side, words);

  const draw = () => {
    const card = view.cards[view.at];
    const turned = view.turned && !!card.a;
    topic.textContent = card.topic;
    count.textContent = `${view.at + 1} of ${view.cards.length}`;
    side.textContent = turned ? "Answer" : "Question";
    face.classList.toggle("turned", turned);
    const text = turned ? card.a : card.q;
    if (text !== view.shown) renderReply(words, (view.shown = text), { seen: false });
    back.disabled = view.at === 0;
    next.disabled = view.at === view.cards.length - 1;
    turn.disabled = !card.a;
    turn.textContent = turned ? "Show question" : "Turn over";
  };
  const go = (step) => {
    const to = view.at + step;
    if (to < 0 || to >= view.cards.length) return;
    view.at = to;
    view.turned = false;
    draw();
  };
  const flip = () => {
    if (!view.cards[view.at].a) return;
    view.turned = !view.turned;
    draw();
  };
  const back = button("‹ Back", () => go(-1));
  const turn = button("Turn over", flip);
  turn.classList.add("primary");
  const next = button("Next ›", () => go(1));
  const row = element("div", "flash-buttons");
  row.append(back, turn, next);
  el.append(head, face, row);
  el.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.key === "ArrowLeft") go(-1);
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === " " && e.target === el) flip(); // a button has its own Space
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  return Object.assign(view, { el, draw });
}

export function renderCards(target, text) {
  const cards = parseCards(text);
  if (!cards.length) {
    // Not cards at all (there was nothing to ask about, say): shown as written.
    if (NOT_YET.test(text)) target.replaceChildren(element("p", "loading", "Writing cards"));
    else renderReply(target, text, { seen: false });
    return;
  }
  let view = target.flash;
  if (view?.el.parentNode !== target) {
    view = target.flash = makeView();
    target.replaceChildren(view.el);
  }
  view.cards = cards;
  if (cards[0].q !== view.first) { // another set
    view.first = cards[0].q;
    view.at = 0;
    view.turned = false;
  }
  view.at = Math.min(view.at, cards.length - 1);
  view.draw();
}
