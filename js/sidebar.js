// The explanations panel on the right: open/close, resize, and the cards.
import { renderReply } from "./math.js";

const WIDTH_KEY = "margin.sidebarWidth";
const OPEN_KEY = "margin.sidebarOpen";
const MIN_WIDTH = 260;
const narrow = () => window.matchMedia("(max-width: 760px)").matches;

function remember(name, value) {
  try { localStorage.setItem(name, value); } catch { /* preference not kept */ }
}
function recall(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}

function makeButton(label, run, primary = false) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn small" + (primary ? " primary" : "");
  b.textContent = label;
  b.addEventListener("click", (e) => { e.stopPropagation(); run(); });
  return b;
}

export function createSidebar() {
  const $ = (id) => document.getElementById(id);
  const panel = $("sidebar");
  const handle = $("sidebarHandle");
  const toggleBtn = $("sidebarToggle");
  const cards = $("cards");
  const pending = $("pending");
  const empty = $("sidebarEmpty");

  // ---- open / close ----
  function setOpen(open, keep = true) {
    document.body.classList.toggle("side-closed", !open);
    toggleBtn.setAttribute("aria-expanded", String(open));
    toggleBtn.textContent = open ? "Hide panel" : "Show panel";
    if (keep && !narrow()) remember(OPEN_KEY, open ? "1" : "0");
  }
  const isOpen = () => !document.body.classList.contains("side-closed");
  // Wide screens: open unless the user closed it. Narrow screens: closed until needed.
  setOpen(narrow() ? false : recall(OPEN_KEY) !== "0", false);
  toggleBtn.addEventListener("click", () => setOpen(!isOpen()));
  $("sidebarClose").addEventListener("click", () => setOpen(false));

  // ---- resize by dragging the edge (or arrow keys on the edge) ----
  const maxWidth = () => Math.max(MIN_WIDTH, Math.round(window.innerWidth * 0.6));
  function setWidth(px, keep = true) {
    const width = Math.min(maxWidth(), Math.max(MIN_WIDTH, Math.round(px)));
    document.documentElement.style.setProperty("--side-w", width + "px");
    handle.setAttribute("aria-valuenow", String(width));
    if (keep) remember(WIDTH_KEY, String(width));
  }
  const saved = Number(recall(WIDTH_KEY));
  if (saved) setWidth(saved, false);
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add("resizing");
    const move = (ev) => setWidth(window.innerWidth - ev.clientX, false);
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      document.body.classList.remove("resizing");
      remember(WIDTH_KEY, String(panel.offsetWidth));
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop, { once: true });
    handle.addEventListener("pointercancel", stop, { once: true });
  });
  handle.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") setWidth(panel.offsetWidth + 24);
    else if (e.key === "ArrowRight") setWidth(panel.offsetWidth - 24);
    else return;
    e.preventDefault();
  });

  const refreshEmpty = () => { empty.hidden = cards.childElementCount > 0 || !pending.hidden; };

  // ---- a waiting selection (manual mode, or a very short highlight) ----
  function setPending(quote, onExplain) {
    pending.textContent = "";
    const q = document.createElement("p");
    q.className = "card-quote-text";
    q.textContent = "“" + quote + "”";
    pending.append(q, makeButton("Explain", onExplain, true));
    pending.hidden = false;
    refreshEmpty();
  }
  function clearPending() {
    pending.hidden = true;
    pending.textContent = "";
    refreshEmpty();
  }

  // ---- cards ----
  // quote: shortened highlighted text. onJump: scroll the PDF to the passage.
  // tag: the kind of explanation, shown beside the page number.
  function addCard({ quote, page, tag, onJump }) {
    const el = document.createElement("article");
    el.className = "card";
    const head = document.createElement("button");
    head.type = "button";
    head.className = "card-quote";
    head.title = "Show this passage in the PDF";
    const q = document.createElement("span");
    q.className = "card-quote-text";
    q.textContent = "“" + quote + "”";
    const p = document.createElement("span");
    p.className = "card-page";
    p.textContent = "Page " + page + (tag ? " · " + tag : "");
    const thumb = document.createElement("img");
    thumb.className = "card-thumb";
    thumb.alt = "The boxed region";
    thumb.hidden = true;
    head.append(thumb, q, p);
    const body = document.createElement("div");
    body.className = "card-body";
    body.setAttribute("aria-live", "polite");
    const status = document.createElement("p");
    status.className = "card-status";
    status.hidden = true;
    const timing = document.createElement("p");
    timing.className = "card-timing";
    timing.hidden = true;
    const actions = document.createElement("div");
    actions.className = "card-actions";
    const compare = document.createElement("div");
    compare.className = "card-compare";
    compare.hidden = true;
    const sent = document.createElement("div");
    sent.className = "card-sent";
    sent.hidden = true;
    el.append(head, body, status, timing, actions, sent, compare);
    cards.prepend(el);
    panel.scrollTop = 0;
    refreshEmpty();

    // Clicking anywhere on the card (except its buttons, or while selecting
    // text in it) scrolls the PDF to the passage.
    el.addEventListener("click", (e) => {
      if (e.target.closest(".card-actions, .card-compare, .card-sent, a, details")) return;
      const sel = document.getSelection();
      if (!sel.isCollapsed && el.contains(sel.anchorNode)) return;
      onJump();
    });

    let latest = null;
    let frame = 0;
    return {
      el,
      loading() {
        latest = null;
        body.innerHTML = '<p class="loading">Thinking</p>';
      },
      // Called many times while a reply streams in; draws at most once per frame.
      setText(text) {
        latest = text;
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (latest !== null) renderReply(body, latest);
        });
      },
      // A plain-English message in place of an answer, with technical text tucked away.
      setMessage(message, detail = "") {
        latest = null;
        body.textContent = "";
        const m = document.createElement("p");
        m.className = "card-message";
        m.textContent = message;
        body.append(m);
        if (detail) {
          const d = document.createElement("details");
          const s = document.createElement("summary");
          s.textContent = "Technical details";
          d.append(s, document.createTextNode(detail));
          body.append(d);
        }
      },
      setStatus(text, busy = false) {
        status.textContent = text;
        status.hidden = !text;
        status.classList.toggle("loading", busy);
      },
      setTiming(text) {
        timing.textContent = text;
        timing.hidden = !text;
      },
      setActions(list = []) {
        actions.textContent = "";
        for (const { label, run, primary } of list) actions.append(makeButton(label, run, primary));
      },
      // Where "What was sent" shows the request (development).
      sentArea: () => sent,
      // Where "Compare models" stacks its answers.
      compareArea: () => compare,
      // A small picture of a boxed region, shown above the quote.
      setThumb(dataUrl) {
        thumb.src = dataUrl;
        thumb.hidden = false;
      },
      remove() {
        el.remove();
        refreshEmpty();
      },
    };
  }

  // ---- a short note at the top of the panel (one at a time) ----
  const noticeEl = $("notice");
  function notice(text) {
    noticeEl.querySelector("p").textContent = text;
    noticeEl.hidden = !text;
  }
  noticeEl.querySelector("button").addEventListener("click", () => notice(""));

  return { open: () => setOpen(true, false), isOpen, addCard, setPending, clearPending, notice };
}
