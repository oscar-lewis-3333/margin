// "Draw a box" mode: drag a rectangle on a page to explain that region as a
// picture. For equations, figures, and scanned pages with no selectable text.

import { pageInnerBox } from "./viewer.js";

const MIN_SIDE = 12; // pixels; smaller drags are treated as a slip

// onBox({ page, region: { x, y, w, h }, text }) with region as fractions of
// the page and text taken from whatever selectable text lies inside the box.
export function createBoxSelect(container, { onBox, onChange }) {
  let active = false;
  let drag = null;

  function setActive(on) {
    active = on;
    container.classList.toggle("box-mode", on);
    if (on) document.getSelection()?.removeAllRanges();
    if (!on) cancel();
    onChange?.(on);
  }
  function cancel() {
    drag?.rect.remove();
    drag = null;
  }
  function shape(e) {
    const box = pageInnerBox(drag.pageEl);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const x = clamp(e.clientX, box.left, box.right);
    const y = clamp(e.clientY, box.top, box.bottom);
    return {
      left: Math.min(x, drag.x), top: Math.min(y, drag.y),
      width: Math.abs(x - drag.x), height: Math.abs(y - drag.y), box,
    };
  }

  container.addEventListener("pointerdown", (e) => {
    if (!active || e.button !== 0) return;
    const pageEl = e.target.closest?.(".page");
    if (!pageEl || e.target.closest(".note-marker")) return;
    e.preventDefault(); // no text selection while drawing
    const rect = document.createElement("div");
    rect.className = "box-draw";
    pageEl.append(rect);
    drag = { pageEl, rect, x: e.clientX, y: e.clientY, id: e.pointerId };
    container.setPointerCapture(e.pointerId);
  });
  container.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const s = shape(e);
    drag.rect.style.cssText =
      `left:${s.left - s.box.left}px;top:${s.top - s.box.top}px;width:${s.width}px;height:${s.height}px`;
  });
  container.addEventListener("pointerup", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const s = shape(e);
    const pageEl = drag.pageEl;
    cancel();
    if (s.width < MIN_SIDE || s.height < MIN_SIDE) return;
    // Selectable text whose centre is inside the box (may be empty on a scan).
    const text = Array.from(pageEl.querySelectorAll(".textLayer span"))
      .filter((span) => {
        const r = span.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        return r.width > 0 && cx >= s.left && cx <= s.left + s.width && cy >= s.top && cy <= s.top + s.height;
      })
      .map((span) => span.textContent)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    onBox({
      page: Number(pageEl.dataset.pageNumber),
      region: {
        x: (s.left - s.box.left) / s.box.width,
        y: (s.top - s.box.top) / s.box.height,
        w: s.width / s.box.width,
        h: s.height / s.box.height,
      },
      text,
    });
  });
  container.addEventListener("pointercancel", cancel);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && active && !document.querySelector("dialog[open]")) setActive(false);
  });

  return { setActive, isActive: () => active };
}
