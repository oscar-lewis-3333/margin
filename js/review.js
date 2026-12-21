// The Review tab: the cards of every Flashcards note in the open PDF, as one deck.
// It only reads cards already made, so nothing is sent.
import { createDeck } from "./deck.js";
import { makeFace, element, button } from "./flashcards.js";

// root: the tab's element. read() -> { cards: [{ key, topic, q, a, page }], notes, leftOut }.
// onShow(card): go to its lines. onLeaveOut(card). onRestore(): bring back those left out.
export function createReview({ root, read, onShow, onLeaveOut, onRestore }) {
  let deck = createDeck();
  let data = { cards: [], notes: 0, leftOut: 0 };
  let turned = false;
  let inView = null;

  const count = element("span", "flash-count");
  const summary = element("p", "review-summary");
  const shuffle = button("Shuffle", () => act(() => deck.shuffle(!deck.shuffled)));
  const top = element("div", "review-top");
  top.append(summary, shuffle);

  const message = element("p", "hint review-message");
  const restart = button("Start again", () => act(() => deck.restart()));

  const face = makeFace();
  const head = element("div", "flash-head");
  head.append(face.topic, count);
  const flip = () => { turned = !turned; draw(); };
  const back = button("‹ Back", () => act(() => deck.go(-1)));
  const turn = button("Turn over", flip);
  turn.classList.add("primary");
  const next = button("Next ›", () => act(() => deck.go(1)));
  const moves = element("div", "flash-buttons");
  moves.append(back, turn, next);
  const again = button("Again", () => act(() => deck.again()));
  const gotIt = button("Got it", () => act(() => deck.gotIt()));
  const marks = element("div", "flash-buttons review-marks");
  marks.append(again, gotIt);
  const show = button("Show in PDF", () => onShow(inView));
  const leave = button("Leave out", () => onLeaveOut(inView));
  const extras = element("div", "flash-buttons");
  extras.append(show, leave);
  const card = element("div", "flash");
  card.tabIndex = 0;
  card.setAttribute("aria-label", "Review cards. Left and right arrows move between cards, Space turns one over.");
  card.append(head, face.el, moves, marks, extras);

  const restoreText = element("span", "");
  const restore = element("p", "review-left-out");
  restore.append(restoreText, button("Bring them back", () => onRestore()));
  root.replaceChildren(top, message, restart, card, restore);

  function draw() {
    const current = deck.current();
    if (current?.key !== inView?.key) turned = false;
    inView = current;
    const n = data.notes;
    summary.textContent = data.cards.length
      ? `${data.cards.length} card${data.cards.length === 1 ? "" : "s"} from ${n} note${n === 1 ? "" : "s"}`
      : "";
    top.hidden = !data.cards.length;
    shuffle.textContent = deck.shuffled ? "Page order" : "Shuffle";
    message.hidden = !!current;
    message.textContent = data.cards.length ? `You got all ${data.cards.length}.`
      : data.leftOut ? "Every card has been left out."
      : "No flashcards yet. Highlight some lines in the PDF and choose Flashcards, and its cards appear here.";
    restart.hidden = !!current || !data.cards.length;
    card.hidden = !current;
    restore.hidden = !data.leftOut;
    restoreText.textContent = `${data.leftOut} left out. `;
    if (!current) return;
    face.fill(current, turned);
    face.topic.textContent = [current.topic, `p. ${current.page}`].filter(Boolean).join(" · ");
    count.textContent = `${deck.at + 1} of ${deck.left}`;
    back.disabled = deck.at === 0;
    next.disabled = deck.at === deck.left - 1;
    turn.textContent = turned ? "Show question" : "Turn over";
    marks.hidden = !turned;
  }
  // After a press, the keyboard stays on the deck even if the button pressed has gone.
  function act(change) {
    const focused = root.contains(document.activeElement);
    change();
    draw();
    if (focused && (!document.activeElement || document.activeElement.closest("[hidden]") || document.activeElement.disabled || !root.contains(document.activeElement))) card.focus();
  }
  card.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.key === "ArrowLeft") act(() => deck.go(-1));
    else if (e.key === "ArrowRight") act(() => deck.go(1));
    else if (e.key === " " && e.target === card) flip();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });

  function refresh() {
    data = read();
    deck.set(data.cards);
    draw();
  }
  // Another PDF: a new round.
  function reset() {
    deck = createDeck();
    inView = null;
    refresh();
  }
  draw(); // the tab says what it is for before any PDF is open
  return { refresh, reset };
}
