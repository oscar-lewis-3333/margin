// The Review and Saved tabs: the cards of every Flashcards note in the open PDF, as one deck each.
// New cards wait in Review to be saved or removed; Saved is the deck to revise from.
// They only read cards already made, so nothing is sent.
import { createDeck } from "./deck.js";
import { makeFace, element, button } from "./flashcards.js";

// root: the tab's element. saved: the Saved tab, else Review.
// read() -> { cards: [{ key, topic, q, a, page }], notes, removed }.
// onShow(card): go to its lines. onMove(card): save it (Review) or send it back (Saved).
// And for Review only: onSaveAll(), onRemove(card), onRestore(): bring back those removed.
export function createReview({ root, saved = false, read, onShow, onMove, onSaveAll, onRemove, onRestore }) {
  let deck = createDeck();
  let data = { cards: [], notes: 0, removed: 0 };
  let turned = false;
  let inView = null;

  const count = element("span", "flash-count");
  const summary = element("p", "review-summary");
  const whole = saved
    ? button("Shuffle", () => act(() => deck.shuffle(!deck.shuffled)))
    : button("Save all", () => act(() => onSaveAll()));
  const top = element("div", "review-top");
  top.append(summary, whole);

  const message = element("p", "hint review-message");
  const restart = button("Start again", () => act(() => deck.restart()));

  const face = makeFace();
  const head = element("div", "flash-head");
  head.append(face.topic, count);
  const flip = () => { turned = !turned; draw(); };
  const back = button("‹ Back", () => act(() => deck.go(-1)));
  const turn = button("Turn over", flip);
  if (saved) turn.classList.add("primary"); // in Review, Save is the button that stands out
  const next = button("Next ›", () => act(() => deck.go(1)));
  const moves = element("div", "flash-buttons");
  moves.append(back, turn, next);
  const marks = element("div", "flash-buttons review-marks");
  marks.append(button("Again", () => act(() => deck.again())), button("Got it", () => act(() => deck.gotIt())));
  const move = button(saved ? "Unsave" : "Save card", () => act(() => onMove(inView)));
  if (!saved) move.classList.add("primary", "review-save");
  const show = button("Show in PDF", () => onShow(inView));
  const extras = element("div", "flash-buttons");
  extras.append(...(saved ? [move, show] : [show, button("Remove", () => act(() => onRemove(inView)))]));
  const card = element("div", "flash");
  card.tabIndex = 0;
  card.setAttribute("aria-label", "Flashcards. Left and right arrows move between cards, Space turns one over.");
  card.append(head, face.el, moves, saved ? marks : move, extras);

  const restoreText = element("span", "");
  const restore = element("p", "review-left-out");
  if (!saved) restore.append(restoreText, button("Bring them back", () => act(() => onRestore())));
  root.replaceChildren(top, message, ...(saved ? [restart] : []), card, restore);

  function draw() {
    const current = deck.current();
    if (current?.key !== inView?.key) turned = false;
    inView = current;
    const n = data.notes;
    summary.textContent = data.cards.length
      ? `${data.cards.length} card${data.cards.length === 1 ? "" : "s"} from ${n} note${n === 1 ? "" : "s"}`
      : "";
    top.hidden = !data.cards.length;
    if (saved) whole.textContent = deck.shuffled ? "Page order" : "Shuffle";
    message.hidden = !!current;
    message.textContent = data.cards.length ? `You got all ${data.cards.length}.`
      : saved ? "No saved cards." : "No new cards.";
    restart.hidden = !!current || !data.cards.length;
    card.hidden = !current;
    restore.hidden = saved || !data.removed;
    restoreText.textContent = `${data.removed} removed. `;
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

  // Returns whether the tab has anything to show.
  function refresh() {
    data = read();
    deck.set(data.cards);
    draw();
    return data.cards.length > 0 || data.removed > 0;
  }
  // Another PDF: a new round.
  function reset() {
    deck = createDeck();
    inView = null;
  }
  // A note's card with this question (else its first), brought into view. False if it is not here.
  function show_(entry, q) {
    const first = data.cards.find((c) => c.entry === entry && (q === undefined || c.q === q));
    if (!first || !deck.show(first.key)) return false;
    draw();
    return true;
  }
  draw();
  return { refresh, reset, show: show_ };
}
