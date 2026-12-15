// The explanations panel on the right: open/close, resize, and the cards.
import { renderReply } from "./math.js";
import { copyText } from "./compare.js";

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

// Each code block in an answer gets its own Copy button. LaTeX source is
// folded away, so its button sits on the fold's title, usable while closed.
function addCopyButtons(body) {
  for (const pre of body.querySelectorAll("pre.code-block")) {
    const code = pre.querySelector("code").textContent;
    const fold = pre.closest("details.latex-source");
    const label = fold ? "Copy LaTeX" : "Copy code";
    const b = makeButton(label, async () => {
      b.textContent = (await copyText(code + "\n")) ? "Copied" : "Could not copy";
      setTimeout(() => { b.textContent = label; }, 2000);
    });
    if (fold) {
      b.addEventListener("click", (e) => e.preventDefault()); // copy without opening the fold
      fold.querySelector("summary").append(b);
      continue;
    }
    b.classList.add("code-copy");
    const wrap = document.createElement("div"); // holds the button still while the code scrolls sideways
    wrap.className = "code-wrap";
    pre.replaceWith(wrap);
    wrap.append(pre, b);
  }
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

  // ---- a waiting selection (manual mode, a very short highlight, or a choice of kind) ----
  // choices: a function (one "Explain" button) or [{ label, run, primary }].
  function setPending(quote, choices) {
    pending.textContent = "";
    const q = document.createElement("p");
    q.className = "card-quote-text";
    q.textContent = "“" + quote + "”";
    const list = typeof choices === "function" ? [{ label: "Explain", run: choices, primary: true }] : choices;
    const row = document.createElement("div");
    row.className = "pending-actions";
    for (const { label, run, primary } of list) row.append(makeButton(label, run, primary));
    pending.append(q, row);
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
  // when: the date shown on a saved note. atEnd: add below the others (restoring).
  function addCard({ quote, page, tag, when, onJump, atEnd = false }) {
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
    const label = () => ["Page " + page, tag, when].filter(Boolean).join(" · ");
    p.textContent = label();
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
    if (atEnd) cards.append(el);
    else {
      cards.prepend(el);
      panel.scrollTop = 0;
    }
    refreshEmpty();

    // Clicking anywhere on the card (except its buttons, or while selecting
    // text in it) scrolls the PDF to the passage.
    el.addEventListener("click", (e) => {
      if (e.target.closest(".card-actions, .card-compare, .card-sent, .code-wrap, a, details")) return;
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
          if (latest !== null) { renderReply(body, latest); addCopyButtons(body); }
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
      // Each item is a button { label, run, primary }, or a menu
      // { label, choices: [{ id, label }], value, onChoose(id) }.
      setActions(list = []) {
        actions.textContent = "";
        for (const item of list) {
          if (!item.choices) { actions.append(makeButton(item.label, item.run, item.primary)); continue; }
          const wrap = document.createElement("label");
          wrap.className = "card-kind";
          const menu = document.createElement("select");
          for (const c of item.choices) menu.add(new Option(c.label, c.id));
          menu.value = item.value;
          menu.addEventListener("change", () => item.onChoose(menu.value));
          wrap.append(item.label + " ", menu);
          actions.append(wrap);
        }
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
      // The kind of explanation shown beside the page number.
      setTag(text) {
        tag = text;
        p.textContent = label();
      },
      // Saved: show the date on the card.
      setWhen(text) {
        when = text;
        p.textContent = label();
      },
      // Bring the card into view and mark it briefly (from a marker on the page).
      reveal() {
        setOpen(true, false);
        el.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        el.classList.remove("card-focus");
        void el.offsetWidth; // restart the highlight
        el.classList.add("card-focus");
        setTimeout(() => el.classList.remove("card-focus"), 2000);
        head.focus({ preventScroll: true });
      },
      remove() {
        el.remove();
        refreshEmpty();
      },
    };
  }

  // ---- a short note at the top of the panel (one at a time) ----
  // action: optional { label, run } shown as a button in the note (e.g. Undo).
  const noticeEl = $("notice");
  const noticeAction = $("noticeAction");
  function notice(text, action = null) {
    noticeEl.querySelector("p").textContent = text;
    noticeEl.hidden = !text;
    noticeAction.hidden = !action;
    noticeAction.textContent = action ? action.label : "";
    noticeAction.onclick = action ? () => { notice(""); action.run(); } : null;
  }
  $("noticeClose").addEventListener("click", () => notice(""));

  // Remove every card (another document was opened).
  function clearCards() {
    cards.textContent = "";
    refreshEmpty();
  }

  return { open: () => setOpen(true, false), isOpen, addCard, setPending, clearPending, notice, clearCards };
}
