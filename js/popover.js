// The Explain button and the explanation popover. Both sit inside the
// scrolling PDF container, so they stay beside the passage while scrolling.
import { renderReply } from "./math.js";

const GAP = 8;

// Place el inside container just below a viewport rectangle, kept within view sideways.
function placeBelow(container, el, rect, alignRight = false) {
  const box = container.getBoundingClientRect();
  const width = el.offsetWidth;
  const minLeft = container.scrollLeft + GAP;
  const maxLeft = container.scrollLeft + container.clientWidth - width - GAP;
  let left = (alignRight ? rect.right - width : rect.left) - box.left + container.scrollLeft;
  left = Math.max(minLeft, Math.min(left, maxLeft));
  el.style.left = left + "px";
  el.style.top = rect.bottom - box.top + container.scrollTop + GAP + "px";
}

export function createExplainButton(container, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn primary explain-btn";
  btn.textContent = "Explain";
  btn.hidden = true;
  container.append(btn);
  // Keep the text selected while the button is pressed.
  btn.addEventListener("pointerdown", (e) => e.preventDefault());
  btn.addEventListener("click", onClick);
  return {
    show(rect) {
      btn.hidden = false;
      placeBelow(container, btn, rect, true);
    },
    hide() { btn.hidden = true; },
    el: btn,
  };
}

export function createPopover(container, { onClose } = {}) {
  const el = document.createElement("section");
  el.className = "popover";
  el.hidden = true;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Explanation");
  el.innerHTML = `
    <div class="popover-head">
      <span>Explanation</span><span class="spacer"></span>
      <button type="button" class="btn icon" aria-label="Close explanation">×</button>
    </div>
    <div class="popover-body" aria-live="polite"></div>
    <div class="popover-actions"></div>`;
  container.append(el);
  const body = el.querySelector(".popover-body");
  const actions = el.querySelector(".popover-actions");

  function close() {
    if (el.hidden) return;
    el.hidden = true;
    onClose?.();
  }
  el.querySelector(".popover-head button").addEventListener("click", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.hidden && !document.querySelector("dialog[open]")) close();
  });

  function setActions(list = []) {
    actions.textContent = "";
    for (const { label, run, primary } of list) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn" + (primary ? " primary" : "");
      b.textContent = label;
      b.addEventListener("click", run);
      actions.append(b);
    }
  }

  return {
    openAt(rect) {
      el.hidden = false;
      placeBelow(container, el, rect);
    },
    loading() {
      body.innerHTML = '<p class="loading">Thinking</p>';
      setActions();
    },
    reply(text) {
      renderReply(body, text);
      setActions();
      el.scrollIntoView({ block: "nearest" });
    },
    // message: plain English. detail: optional technical text, tucked away.
    message(message, actionList, detail = "") {
      body.textContent = "";
      const p = document.createElement("p");
      p.textContent = message;
      body.append(p);
      if (detail) {
        const d = document.createElement("details");
        const s = document.createElement("summary");
        s.textContent = "Technical details";
        d.append(s, document.createTextNode(detail));
        body.append(d);
      }
      setActions(actionList);
      el.scrollIntoView({ block: "nearest" });
    },
    close,
    isOpen: () => !el.hidden,
    el,
  };
}
