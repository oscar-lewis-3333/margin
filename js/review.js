// The Review and Saved tabs: the cards of every Flashcards note in the open PDF, as one deck each.
// New cards wait in Review to be saved or removed; Saved is the deck to revise from.
// They only read cards already made, so nothing is sent.
import { createDeck } from "./deck.js";
import { makeFace, element, button } from "./flashcards.js";
import { createComposer } from "./composer.js";

// root: the tab's element. saved: the Saved tab, else Review.
// read() -> { cards: [{ key, topic, q, a, page }], notes, removed }.
// onShow(card): go to its lines. onMove(card): save it (Review) or send it back (Saved).
// onEdit(card, { q, a, hint }): keep the reader's wording and note.
// Review only: onSaveAll(), onRemove(card), onRestore(): bring back those removed.
// Saved only: onMark(card, "got" | "again"), onRestart(): forget the marks.
export function createReview({ root, saved = false, read, onShow, onMove, onEdit, onSaveAll, onRemove, onRestore, onMark, onRestart }) {
  let deck = createDeck();
  let data = { cards: [], notes: 0, removed: 0 };
  let turned = false;
  let inView = null;

  const count = element("span", "flash-count");
  const summary = element("p", "review-summary");
  const whole = saved
    ? button("Shuffle", () => act(() => deck.shuffle(!deck.shuffled)))
    : button("Save all", () => act(() => onSaveAll()));
  const restart = button("Restart", () => act(() => { onRestart(); deck.restart(); }));
  restart.title = "Forget Got it and Again, and go through every saved card";
  const top = element("div", "review-top");
  top.append(summary, ...(saved ? [restart] : []), whole);

  const message = element("p", "hint review-message");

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
  const mark = (name, move) => act(() => { const card = inView; move(); onMark(card, name); });
  marks.append(button("Again", () => mark("again", () => deck.again())), button("Got it", () => mark("got", () => deck.gotIt())));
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

  // Editing is done on the card itself: click its words and they become a box, saved on leaving it.
  let editing = null; // { card, answer: which side }
  // The boxes are the Hints one (composer.js): formulas stay typeset, and one clicked shows its source
  // with a preview above. The keypad shows under whichever box is being typed in.
  const box = (label) => {
    const composer = createComposer({ makeButton: button });
    composer.root.setAttribute("aria-label", label);
    const wrap = element("div", "flash-edit");
    wrap.append(composer.peek, composer.root, composer.bar, composer.pad);
    return { wrap, input: composer.root };
  };
  const words = box("The card's words");
  // The reader's note to themselves: its box is always there under the answer.
  const note = box("Note to yourself");
  note.input.placeholder = "Note to yourself (optional)";
  const how = element("p", "flash-how", "Click away to save · Esc to cancel");
  const editor = element("div", "");
  editor.append(words.wrap, how);
  face.el.append(editor);
  note.wrap.classList.add("flash-note"); // under the card's box, above its buttons
  moves.before(note.wrap);
  face.words.tabIndex = 0;
  face.words.title = "Click to edit";

  function startEdit() {
    if (!inView || editing) return;
    editing = { card: inView, side: turned ? "a" : "q" };
    words.input.value = inView[editing.side];
    draw();
    words.input.focus();
    getSelection().collapse(words.input.lastChild, words.input.lastChild.childNodes.length); // the caret at the end
  }
  function finish(save) {
    if (!editing) return;
    const { card: was, side } = editing;
    editing = null;
    if (save) {
      const next = { q: was.q, a: was.a, hint: was.hint };
      next[side] = words.input.value.trim() || was.orig[side]; // emptied: as first written
      if (next[side] !== was[side]) onEdit(was, next);
    }
    draw();
  }
  face.words.addEventListener("click", () => { if (!String(window.getSelection())) startEdit(); }); // not when copying
  face.words.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    startEdit();
  });

  let noteKey = ""; // the card whose note is in the box
  const writingNote = () => note.wrap.contains(document.activeElement);
  function saveNote() {
    const now = data.cards.find((c) => c.key === noteKey);
    const hint = note.input.value.trim();
    if (now && hint !== now.hint) onEdit(now, { q: now.q, a: now.a, hint });
  }
  note.wrap.addEventListener("focusout", (e) => {
    if (!note.wrap.contains(e.relatedTarget) && document.hasFocus()) saveNote();
  });
  note.wrap.addEventListener("keydown", (e) => {
    e.stopPropagation(); // the arrows and Space are for typing here
    if (e.key !== "Escape") return;
    e.preventDefault();
    note.input.value = data.cards.find((c) => c.key === noteKey)?.hint || "";
    card.focus();
  });
  // A button on the card pressed while writing: it must not move as the box loses focus, so
  // the focus is held until the press lands, and the note is saved first.
  card.addEventListener("pointerdown", (e) => {
    if (writingNote() && e.target.closest("button") && !note.wrap.contains(e.target)) e.preventDefault();
  });
  card.addEventListener("click", (e) => {
    if (writingNote() && e.target.closest("button") && !note.wrap.contains(e.target)) document.activeElement.blur();
  }, true);

  editor.addEventListener("focusout", (e) => {
    // Going to another window keeps the box open.
    if (!editor.contains(e.relatedTarget) && document.hasFocus()) finish(true);
  });
  editor.addEventListener("keydown", (e) => {
    e.stopPropagation(); // the arrows and Space are for typing here
    if (e.key !== "Escape") return;
    e.preventDefault();
    finish(false);
    card.focus();
  });
  root.replaceChildren(top, message, card, restore);

  function draw() {
    const current = deck.current();
    if (current?.key !== inView?.key) turned = false;
    inView = current;
    const n = data.notes;
    const got = saved ? data.cards.filter((c) => c.got).length : 0;
    summary.textContent = data.cards.length
      ? `${data.cards.length} card${data.cards.length === 1 ? "" : "s"} from ${n} note${n === 1 ? "" : "s"}${got ? ` · ${got} got` : ""}`
      : "";
    restart.hidden = !data.cards.some((c) => c.got || c.again);
    top.hidden = !data.cards.length;
    if (saved) whole.textContent = deck.shuffled ? "Page order" : "Shuffle";
    message.hidden = !!current;
    message.textContent = data.cards.length ? `You got all ${data.cards.length}. Press Restart to go through them again.`
      : saved ? "No saved cards." : "No new cards.";
    card.hidden = !current;
    restore.hidden = saved || !data.removed;
    restoreText.textContent = `${data.removed} removed. `;
    if (editing && !data.cards.some((c) => c.key === editing.card.key)) editing = null; // gone meanwhile
    // While editing there is only the card and its boxes: no button to move under the pointer.
    editor.hidden = !editing;
    for (const part of [moves, saved ? marks : move, extras]) part.hidden = !!editing;
    if (editing) {
      face.words.hidden = true;
      top.hidden = restore.hidden = true;
      return;
    }
    face.words.hidden = false;
    if (!current) return;
    face.fill(current, turned);
    note.wrap.hidden = !turned;
    // Not while it is being written in: that would take away what is not yet saved.
    if (current.key !== noteKey || (!writingNote() && note.input.value !== current.hint)) {
      noteKey = current.key;
      note.input.value = current.hint;
    }
    face.topic.textContent = [current.topic, `p. ${current.page}`, current.again ? "marked Again" : ""].filter(Boolean).join(" · ");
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
    inView = editing = null;
    noteKey = "";
  }
  // A note's card with this id (else its first), brought into view. False if it is not here.
  function show_(entry, id) {
    const first = data.cards.find((c) => c.entry === entry && (id === undefined || c.id === id));
    if (!first || !deck.show(first.key)) return false;
    draw();
    return true;
  }
  draw();
  return { refresh, reset, show: show_ };
}
