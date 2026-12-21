// The box for the reader's own words about a highlight or box: the maths box (composer.js), saving as
// they type. It is never sent to a provider.
import { createComposer } from "./composer.js";

const SAVE_AFTER_MS = 800; // a pause in typing

// onChange(text): a pause in typing. onLeave(text): the box was left.
export function createOwnNote({ makeButton, onChange = () => {}, onLeave = () => {} }) {
  const composer = createComposer({ makeButton });
  composer.root.setAttribute("aria-label", "Your own note");
  composer.root.placeholder = "Write your own note…";
  const el = document.createElement("div");
  el.className = "flash-edit own-note";
  el.append(composer.peek, composer.root, composer.bar, composer.pad);
  let timer = null;
  const value = () => composer.root.value.trim();
  const cancel = () => clearTimeout(timer);
  el.addEventListener("input", () => {
    cancel();
    timer = setTimeout(() => onChange(value()), SAVE_AFTER_MS);
  });
  el.addEventListener("focusout", (e) => {
    // Going to another window keeps the box as it is.
    if (el.contains(e.relatedTarget) || !document.hasFocus()) return;
    cancel();
    onLeave(value());
  });
  return {
    el,
    value,
    cancel,
    focus: () => composer.root.focus(),
    // Not while it is being written in: that would take away what is not yet saved.
    set(text) {
      if (!el.contains(document.activeElement) && value() !== text) composer.root.value = text;
    },
  };
}
