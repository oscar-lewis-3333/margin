// Page thumbnails: a list of small pages that slides over the left of the PDF
// when the pointer rests at that edge, or its tab is pressed.

const EDGE = 16;        // pixels from the pane's left edge that count as the edge
const OPEN_MS = 140;    // resting time, so passing over the edge does not open it
const CLOSE_MS = 350;   // so a slip off the panel does not close it
const KEEP_DRAWN = 80;  // pictures kept; iOS limits the memory canvases may use

// viewer.drawPage(n, width, height): { promise: canvas, cancel }, fitted in that size.
// canHover(): false while the edge must not open the panel (drawing a box).
export function createThumbs({ pane, panel, tab, viewer, canHover }) {
  const list = panel.querySelector(".thumbs-list");
  let items = [];           // a button for each page
  let current = 1;
  let openTimer = null;
  let closeTimer = null;
  let muted = false;        // just closed: the edge waits until the pointer has left it
  let touched = false;      // opened or used by touch, which has no "pointer left"
  let drawing = null;       // { n, cancel }
  const wanted = new Set(); // pages in or near view
  const drawn = new Map();  // page -> canvas, least recently seen first
  const failed = new Set();

  const isOpen = () => !panel.hidden;

  const seen = new IntersectionObserver((changes) => {
    for (const { target, isIntersecting } of changes) {
      const n = Number(target.dataset.page);
      if (!isIntersecting) {
        wanted.delete(n);
        if (drawing?.n === n) drawing.cancel();
        continue;
      }
      wanted.add(n);
      if (drawn.has(n)) {
        const canvas = drawn.get(n);
        drawn.delete(n);
        drawn.set(n, canvas);
      }
    }
    draw();
  }, { root: list, rootMargin: "300px 0px" });

  // One page at a time, so the page being read is not kept waiting.
  async function draw() {
    if (drawing || !isOpen()) return;
    const todo = [...wanted].filter((n) => !drawn.has(n) && !failed.has(n));
    if (!todo.length) return;
    const n = todo.reduce((a, b) => (Math.abs(b - current) < Math.abs(a - current) ? b : a));
    const item = items[n - 1];
    const frame = item.firstElementChild;
    const job = viewer.drawPage(n, frame.clientWidth, frame.clientHeight);
    drawing = { n, cancel: job.cancel };
    try {
      const canvas = await job.promise;
      if (items[n - 1] === item && canvas) {
        frame.replaceChildren(canvas);
        drawn.set(n, canvas);
        trim();
      }
    } catch (err) {
      // A cancelled page is drawn when next in view; a damaged one keeps its blank paper.
      if (err?.name !== "RenderingCancelledException" && items[n - 1] === item) failed.add(n);
    }
    drawing = null;
    draw();
  }
  function trim() {
    for (const [n, canvas] of drawn) {
      if (drawn.size <= KEEP_DRAWN) return;
      if (wanted.has(n)) continue;
      drawn.delete(n);
      release(canvas);
    }
  }
  function release(canvas) {
    canvas.width = canvas.height = 0; // Safari frees the memory only then
    canvas.remove();
  }

  function open({ focus = false, touch = false } = {}) {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    if (!items.length) return;
    touched = touch;
    panel.hidden = false;
    tab.setAttribute("aria-expanded", "true");
    const item = items[current - 1];
    list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
    if (focus) item.focus({ preventScroll: true });
    draw();
  }
  function close() {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    closeTimer = null;
    if (!isOpen()) return;
    panel.hidden = true;
    tab.setAttribute("aria-expanded", "false");
    drawing?.cancel();
  }

  function setCurrent(n) {
    const before = items[current - 1];
    before?.removeAttribute("aria-current");
    if (before) before.tabIndex = -1;
    current = n;
    const now = items[n - 1];
    if (!now) return;
    now.setAttribute("aria-current", "page");
    now.tabIndex = 0; // Tab lands on the page being read; the arrows move from there
  }

  // Another PDF was opened.
  function reset() {
    close();
    drawing?.cancel();
    seen.disconnect();
    for (const canvas of drawn.values()) release(canvas);
    drawn.clear();
    wanted.clear();
    failed.clear();
    items = Array.from({ length: viewer.pageCount() }, (_, i) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "thumb";
      item.dataset.page = i + 1;
      item.tabIndex = -1;
      item.setAttribute("aria-label", `Page ${i + 1}`);
      const frame = document.createElement("span");
      frame.className = "thumb-frame";
      const blank = document.createElement("span");
      blank.className = "thumb-blank";
      frame.append(blank);
      const number = document.createElement("span");
      number.className = "thumb-number";
      number.textContent = i + 1;
      item.append(frame, number);
      return item;
    });
    list.replaceChildren(...items);
    for (const item of items) seen.observe(item);
    tab.hidden = !items.length;
    setCurrent(1);
  }

  // ---- opening and closing ----

  // Watched, not covered by an element, which would take clicks meant for the page.
  pane.addEventListener("pointermove", (e) => {
    const atEdge = e.clientX - pane.getBoundingClientRect().left <= EDGE;
    if (!atEdge) muted = false;
    if (!atEdge || muted || e.pointerType === "touch" || e.buttons || isOpen() || !canHover()) {
      clearTimeout(openTimer);
      openTimer = null;
    } else if (!openTimer) {
      openTimer = setTimeout(() => { openTimer = null; open(); }, OPEN_MS);
    }
  });
  pane.addEventListener("pointerleave", () => { clearTimeout(openTimer); openTimer = null; });

  function closeSoon() {
    if (!isOpen() || touched || closeTimer || panel.querySelector(":focus-visible")) return;
    closeTimer = setTimeout(() => { closeTimer = null; close(); }, CLOSE_MS);
  }
  document.addEventListener("pointermove", (e) => {
    if (!isOpen() || e.pointerType === "touch" || e.buttons) return; // buttons: dragging its scrollbar
    if (e.clientX > panel.getBoundingClientRect().right || !pane.contains(e.target)) closeSoon();
    else {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  });
  document.documentElement.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "touch" && e.clientX > 0) closeSoon(); // past the left edge is still on it
  });
  document.addEventListener("pointerdown", (e) => {
    clearTimeout(openTimer);
    openTimer = null;
    if (!isOpen() || tab.contains(e.target)) return;
    if (!panel.contains(e.target)) { close(); return; }
    touched = e.pointerType === "touch";
    // The page shows through the panel, so a press on its empty part puts it
    // away (but not one on its scrollbar, nor a touch that starts a scroll).
    const empty = !e.target.closest("button") && !(e.target === list && e.clientX >= list.getBoundingClientRect().left + list.clientWidth);
    if (empty && !touched) close();
  }, true);

  tab.addEventListener("pointerup", (e) => { touched = e.pointerType === "touch"; });
  tab.addEventListener("click", (e) => open({ focus: e.detail === 0, touch: touched }));
  panel.querySelector(".thumbs-close").addEventListener("click", (e) => {
    muted = e.detail !== 0;
    close();
    if (e.detail === 0) tab.focus();
  });

  // ---- inside the panel ----

  // Keeps the text selected on the page, which a press would otherwise clear.
  for (const el of [panel, tab]) el.addEventListener("mousedown", (e) => { if (e.target !== list) e.preventDefault(); });

  list.addEventListener("click", (e) => {
    const item = e.target.closest(".thumb");
    if (!item) return;
    viewer.goToPage(Number(item.dataset.page));
    const byKeys = e.detail === 0;
    if (byKeys || touched) close();
    if (byKeys) viewer.focus();
  });
  list.addEventListener("keydown", (e) => {
    const at = items.indexOf(e.target);
    if (at < 0) return;
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    items[to]?.focus();
  });
  panel.addEventListener("focusout", (e) => {
    if (e.relatedTarget && !panel.contains(e.relatedTarget)) close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented || !isOpen() || document.querySelector("dialog[open]")) return;
    e.preventDefault(); // one thing per press: a waiting highlight stays
    const hadFocus = panel.contains(document.activeElement);
    muted = true;
    close();
    if (hadFocus) tab.focus();
  });

  return { reset, setCurrent };
}
