// "Draw a box" mode: drag a rectangle to explain that region as a picture.
// For equations, figures, and scanned pages with no selectable text. The box
// can cross any number of pages: the PDF scrolls while the drag is at its edge.

import { pageInnerBox } from "./viewer.js";

const MIN_SIDE = 12;      // pixels; smaller drags are treated as a slip
const EDGE = 32;          // pixels from the top or bottom of the PDF where a drag scrolls it
const SLOWEST = 240;      // pixels a second, on entering the edge
const FASTEST = 12;       // screenfuls a second, for long documents

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// onBox({ parts: [{ page, region }] }): a part for each page the box covers,
// its region as fractions of that page. The app reads the text inside from
// the PDF itself, as most of a long box's pages are not drawn.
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
    if (!drag) return;
    cancelAnimationFrame(drag.frame);
    drag.rect.remove();
    drag = null;
  }
  // The part of the window the PDF is seen through, without its scrollbars.
  function view() {
    const r = container.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.left + container.clientWidth, bottom: r.top + container.clientHeight };
  }
  // Where the drag began is kept on its page, so scrolling or zooming during it does not move it.
  function pin(x, y) {
    let best = null;
    let nearest = Infinity;
    for (const el of container.querySelectorAll(".page")) {
      const box = pageInnerBox(el);
      const away = Math.max(box.top - y, y - box.bottom, 0);
      if (away < nearest) {
        nearest = away;
        best = { el, fx: (x - box.left) / box.width, fy: (y - box.top) / box.height };
      }
    }
    return best;
  }
  function shape() {
    const box = pageInnerBox(drag.from.el);
    const seen = view();
    const x0 = box.left + drag.from.fx * box.width;
    const y0 = box.top + drag.from.fy * box.height;
    const x1 = clamp(drag.x, seen.left, seen.right);
    const y1 = clamp(drag.y, seen.top, seen.bottom);
    return { left: Math.min(x0, x1), right: Math.max(x0, x1), top: Math.min(y0, y1), bottom: Math.max(y0, y1) };
  }
  // One rectangle over the pages and the gaps between them.
  function paint() {
    if (!drag) return;
    const s = shape();
    const seen = view();
    drag.rect.style.cssText =
      `left:${s.left - seen.left + container.scrollLeft}px;top:${s.top - seen.top + container.scrollTop}px;` +
      `width:${s.right - s.left}px;height:${s.bottom - s.top}px`;
  }
  function tick(now) {
    if (!drag) return;
    const seen = view();
    const seconds = Math.min(0.05, (now - drag.last) / 1000);
    drag.last = now;
    // Only towards where the drag has moved: a box may begin at the edge.
    const below = drag.y > drag.startY + MIN_SIDE ? drag.y - (seen.bottom - EDGE) : 0;
    const above = drag.y < drag.startY - MIN_SIDE ? seen.top + EDGE - drag.y : 0;
    const into = Math.max(below, above);
    if (into <= 0) drag.held = 0;
    else {
      // Faster the further out and the longer held: in a maximised window the
      // pointer cannot go past the bottom of the screen.
      drag.held += seconds;
      const speed = Math.min(FASTEST * container.clientHeight, (SLOWEST + into * into * 1.2) * (1 + drag.held * drag.held));
      container.scrollTop += (below > 0 ? 1 : -1) * Math.max(1, speed * seconds);
    }
    paint();
    drag.frame = requestAnimationFrame(tick);
  }
  function partsOf(s) {
    const parts = [];
    for (const el of container.querySelectorAll(".page")) {
      const box = pageInnerBox(el);
      const left = Math.max(s.left, box.left);
      const top = Math.max(s.top, box.top);
      const width = Math.min(s.right, box.right) - left;
      const height = Math.min(s.bottom, box.bottom) - top;
      // A page wholly inside counts however small it is when zoomed out.
      if (width < MIN_SIDE || height < Math.min(MIN_SIDE, box.height - 1)) continue;
      parts.push({
        page: Number(el.dataset.pageNumber),
        region: {
          x: (left - box.left) / box.width,
          y: (top - box.top) / box.height,
          w: width / box.width,
          h: height / box.height,
        },
      });
    }
    return parts;
  }
  container.addEventListener("pointerdown", (e) => {
    if (!active || drag || e.button !== 0 || e.target.closest?.(".note-mark")) return;
    const seen = view();
    if (e.clientX >= seen.right || e.clientY >= seen.bottom) return; // its scrollbars
    const from = pin(e.clientX, e.clientY);
    if (!from) return;
    e.preventDefault(); // no text selection while drawing
    const rect = document.createElement("div");
    rect.className = "box-draw";
    rect.style.cssText = "width:0;height:0";
    container.append(rect);
    drag = { from, rect, x: e.clientX, y: e.clientY, startY: e.clientY, id: e.pointerId, held: 0, last: performance.now() };
    container.setPointerCapture(e.pointerId);
    drag.frame = requestAnimationFrame(tick);
  });
  container.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    paint();
  });
  container.addEventListener("scroll", paint); // the wheel works during a drag too
  container.addEventListener("pointerup", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = e.clientX;
    drag.y = e.clientY;
    const s = shape();
    cancel();
    if (s.right - s.left < MIN_SIDE || s.bottom - s.top < MIN_SIDE) return;
    const parts = partsOf(s);
    if (!parts.length) return;
    onBox({ parts });
  });
  container.addEventListener("pointercancel", cancel);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !active || document.querySelector("dialog[open]")) return;
    e.preventDefault(); // handled: the app does not also dismiss a box waiting in the panel
    setActive(false);
  });

  return { setActive, isActive: () => active };
}
