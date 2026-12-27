// The box for the reader's own words about a highlight or box: the maths box (composer.js), saving as
// they type. It is never sent to a provider.
import { createComposer } from "./composer.js";

const SAVE_AFTER_MS = 800; // a pause in typing

// Boxes holding words not handed on yet, for when there is no time to wait for a pause:
// another PDF is about to open, or the page is going.
const unsaved = new Set();
export function saveTyped() {
  for (const save of [...unsaved]) save();
}

// onChange(text): a pause in typing. onLeave(text): the box was left.
export function createOwnNote({ makeButton, onChange = () => {}, onLeave = () => {} }) {
  const composer = createComposer({ makeButton });
  composer.root.setAttribute("aria-label", "Your own note");
  composer.root.placeholder = "Write your own note…";
  const el = document.createElement("div");
  el.className = "flash-edit own-note";
  el.append(composer.peek, composer.root, composer.bar, composer.pad);
  let timer = null;
  let given = null; // the words another tab saved while this box had the focus, not shown yet
  const value = () => composer.root.value.trim();
  const cancel = () => { clearTimeout(timer); unsaved.delete(save); };
  const save = () => { cancel(); onChange(value()); };
  el.addEventListener("input", () => {
    cancel();
    given = null; // the reader writes on from what this box shows
    unsaved.add(save);
    timer = setTimeout(save, SAVE_AFTER_MS);
  });
  el.addEventListener("focusout", (e) => {
    // Going to another window keeps the box as it is.
    if (el.contains(e.relatedTarget) || !document.hasFocus()) return;
    cancel();
    // Nothing typed since: what this box shows is older than what is saved, and must not replace it.
    if (given !== null) composer.root.value = given;
    given = null;
    onLeave(value());
  });
  return {
    el,
    value,
    cancel,
    focus: () => composer.root.focus(),
    // Not while it is being written in: that would take away what is not yet saved.
    set(text) {
      if (value() === text) { given = null; return; }
      if (el.contains(document.activeElement)) { if (!unsaved.has(save)) given = text; return; }
      composer.root.value = text;
    },
  };
}
