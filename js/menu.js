// A menu made of a <details>: closed by choosing from it, by a press elsewhere and by Escape.
// stays(button): a button inside that leaves it open. onClose(): it has closed.
export function closingMenu(menu, { stays = () => false, onClose = () => {} } = {}) {
  const close = () => {
    if (menu.contains(document.activeElement)) menu.querySelector("summary").focus(); // not left on a hidden button
    menu.open = false;
  };
  // Before the button's own action, so that what it opens takes the focus.
  menu.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (button && !stays(button)) close();
  }, true);
  document.addEventListener("pointerdown", (e) => { if (menu.open && !menu.contains(e.target)) menu.open = false; }, true);
  menu.addEventListener("focusout", (e) => { if (e.relatedTarget && !menu.contains(e.relatedTarget)) menu.open = false; });
  // Wherever the focus is: Safari does not move it to a menu that is clicked.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !menu.open) return;
    e.preventDefault(); // one thing per press: a waiting highlight stays
    e.stopPropagation();
    close();
  }, true);
  menu.addEventListener("toggle", () => { if (!menu.open) onClose(); });
}
