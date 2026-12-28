// The explanations panel on the right: open/close, resize, and the cards.
import { renderReply } from "./math.js";
import { renderCards } from "./flashcards.js";
import { createOwnNote } from "./ownnote.js";
import { copyText } from "./compare.js";
import { closingMenu } from "./menu.js";
import { createChatView, pointTo } from "./chatview.js";

const WIDTH_KEY = "margin.sidebarWidth";
const OPEN_KEY = "margin.sidebarOpen";
const MIN_WIDTH = 260;
export const narrow = () => window.matchMedia("(max-width: 760px)").matches;

function remember(name, value) {
  try { localStorage.setItem(name, value); } catch { /* preference not kept */ }
}
function recall(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}

export const mac = /Mac|iPhone|iPad/.test(navigator.userAgentData?.platform || navigator.platform || "");

// Off a Mac, an arrow or a letter on a closed list picks something at once, and here a pick asks the
// model or deletes. So those keys open the list instead.
export function openOnKeys(menu) {
  menu.addEventListener("keydown", (e) => {
    if (mac || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!/^(Arrow\w+|Home|End|Page(Up|Down)|\S)$/.test(e.key)) return;
    try { if (menu.matches(":open")) return; } catch { /* a browser without :open */ }
    e.preventDefault();
    try { menu.showPicker(); } catch { /* Space still opens it */ }
  });
}

function makeButton(label, run, primary = false) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn small" + (primary ? " primary" : "");
  b.textContent = label;
  b.addEventListener("click", (e) => { e.stopPropagation(); run(b); }); // the button, for a pop-up to point at
  return b;
}

// Each code block in an answer gets its own Copy button. LaTeX source is
// folded away, so its button sits level with the fold's title, usable while
// closed. Beside the title, not in it: a button inside <summary> is invalid
// and confuses screen readers and the keyboard.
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
      b.classList.add("latex-copy");
      const row = document.createElement("div");
      row.className = "latex-source-row";
      fold.replaceWith(row);
      row.append(fold, b);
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
  function showPanel(open, keep = true) {
    document.body.classList.toggle("side-closed", !open);
    toggleBtn.setAttribute("aria-expanded", String(open));
    toggleBtn.textContent = open ? "Hide panel" : "Show panel";
    if (keep && !narrow()) remember(OPEN_KEY, open ? "1" : "0");
    if (open) sayWidth(panel.offsetWidth);
  }
  const isOpen = () => !document.body.classList.contains("side-closed");
  // Closed until there is a PDF to explain.
  showPanel(false, false);
  // Wide screens: then open unless the user closed it. Narrow screens: closed until needed.
  function documentOpened() {
    if (!toggleBtn.hidden) return; // another PDF: the panel stays as it is
    toggleBtn.hidden = false;
    if (!narrow() && recall(OPEN_KEY) !== "0") showPanel(true, false);
  }
  toggleBtn.addEventListener("click", () => showPanel(!isOpen()));
  $("sidebarClose").addEventListener("click", () => showPanel(false));

  // ---- resize by dragging the edge (or arrow keys on the edge) ----
  function sayWidth(width) {
    for (const [name, value] of [["min", MIN_WIDTH], ["max", maxWidth()], ["now", width], ["text", `${width} pixels wide`]]) {
      handle.setAttribute("aria-value" + name, String(value));
    }
  }
  function maxWidth() { return Math.max(MIN_WIDTH, Math.round(window.innerWidth * 0.6)); }
  function setWidth(px, keep = true) {
    const width = Math.min(maxWidth(), Math.max(MIN_WIDTH, Math.round(px)));
    document.documentElement.style.setProperty("--side-w", width + "px");
    sayWidth(width);
    if (keep) remember(WIDTH_KEY, String(width));
  }
  const saved = Number(recall(WIDTH_KEY));
  if (saved) setWidth(saved, false);
  // A smaller window takes its share back for the PDF; a larger one gives the panel its own width again.
  window.addEventListener("resize", () => {
    const wanted = Number(recall(WIDTH_KEY));
    if (wanted) setWidth(wanted, false);
  });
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

  closingMenu($("panelMore"));

  // ---- the three tabs ----
  const TABS = ["notes", "review", "saved"];
  function showTab(name) {
    panel.dataset.tab = name;
    for (const tab of TABS) $(tab + "Tab").setAttribute("aria-pressed", String(tab === name));
  }
  for (const tab of TABS) $(tab + "Tab").addEventListener("click", () => showTab(tab));
  // Which of Review and Saved have anything: the others are not offered. Leaving an emptied tab.
  function setTabs(has) {
    for (const tab of ["review", "saved"]) $(tab + "Tab").hidden = !has[tab];
    const now = panel.dataset.tab;
    const other = now === "review" ? "saved" : "review";
    if (now && now !== "notes" && !has[now]) showTab(has[other] ? other : "notes");
  }

  const refreshEmpty = () => { empty.hidden = [...cards.children].some((c) => !c.hidden) || !pending.hidden; };

  // ---- a waiting selection (manual mode, a very short highlight, or a choice of kind) ----
  // choices: a function (one "Explain" button) or [{ label, run, primary }].
  // onDismiss: the reader closed it (×, or Escape in app.js), e.g. a box drawn by mistake.
  // choices: a list of kinds to choose from, none standing out until pointed at.
  // heading: a line above the choices that says what they choose.
  // more: further choices, behind a "More…" button.
  // menu: lists and boxes under it, with a button that goes on with what is chosen (see the fields below):
  // { fields: [{ label, options: [{ label, value }], value, allowed, visible } or { label, text: true, placeholder,
  // maxLength, visible, note(values) (a line under it) }], fix, ready, action (the button), run(values) }.
  let keepName = () => {}; // saves a note's name still being typed
  let keepPending = () => {}; // saves what is typed under a waiting highlight, as leaving its box does
  function setPending(quote, choices, onDismiss, { choices: picking = false, more: others = [], heading = "", menu = null, own = null } = {}) {
    pending.textContent = "";
    // own: { save(text), focus() }: a box under the choices for the reader's own note. A choice is
    // handed what was typed; leaving the box without choosing saves it as a note.
    let box = null;
    let taken = false; // the text has gone somewhere, so leaving must not save it again
    const take = () => {
      if (!box) return "";
      taken = true;
      box.cancel();
      return box.value();
    };
    const close = makeButton("×", () => { take(); onDismiss?.(); });
    close.classList.add("icon", "plain", "pending-close");
    close.setAttribute("aria-label", "Dismiss this highlight");
    const q = document.createElement("p");
    q.className = "card-quote-text";
    q.textContent = "“" + quote + "”";
    const list = typeof choices === "function" ? [{ label: "Explain", run: choices, primary: true }] : choices;
    const row = document.createElement("div");
    row.className = "pending-actions" + (picking ? " pending-choices" : "") + (menu ? " pending-menu" : "");
    if (menu) {
      // A field is a list, or (text: true) a box to write in. It may be hidden (field.visible(values)), a list may
      // grey out what the others make impossible (field.allowed(values): the values left), fix(values) gives the
      // values to show when one was changed to something that no longer goes with the rest, and the button is
      // off until ready(values).
      const controls = menu.fields.map((f) => {
        const control = document.createElement(f.text ? "textarea" : "select");
        control.setAttribute("aria-label", f.label);
        if (f.text) Object.assign(control, { rows: 2, maxLength: f.maxLength || 300, placeholder: f.placeholder || "", autocomplete: "off" });
        else for (const o of f.options) control.add(new Option(o.label, o.value));
        control.value = f.value ?? "";
        return control;
      });
      const values = () => controls.map((x) => x.value);
      const go = makeButton(menu.action, () => menu.run(values()), true);
      const refresh = () => {
        const now = values();
        menu.fields.forEach((f, i) => {
          wraps[i].hidden = !!f.visible && !f.visible(now);
          if (f.note) { // a line under the box, such as how many characters are left
            const line = wraps[i].querySelector(".limit-note");
            line.textContent = f.note(now);
            line.hidden = !line.textContent;
            line.classList.toggle("full", controls[i].value.length >= (f.maxLength || 300));
          }
          if (f.allowed) {
            const ok = f.allowed(now);
            for (const o of controls[i].options) o.disabled = !ok.includes(o.value);
          }
        });
        go.disabled = !!menu.ready && !menu.ready(now);
      };
      const wraps = menu.fields.map((f, i) => {
        const wrap = document.createElement("label");
        wrap.className = "pending-field" + (f.text ? " pending-text" : "");
        wrap.append(...(f.text ? [] : [Object.assign(document.createElement("span"), { textContent: f.label })]), controls[i]);
        if (f.note) {
          const line = Object.assign(document.createElement("span"), { className: "limit-note" });
          line.setAttribute("role", "status");
          wrap.append(line);
        }
        return wrap;
      });
      for (const control of controls) control.addEventListener(control.tagName === "TEXTAREA" ? "input" : "change", () => {
        const fixed = control.tagName === "TEXTAREA" ? null : menu.fix?.(values());
        if (fixed) controls.forEach((x, i) => { x.value = fixed[i]; });
        refresh();
      });
      row.append(...wraps, go);
      refresh();
    } else {
      const button = ({ label, run, primary }) => makeButton(label, () => run(take()), primary);
      row.append(...list.map(button));
      if (others.length) row.append(makeButton("More…", (b) => {
        const shown = others.map(button);
        b.before(...shown);
        // Before the button goes: focus leaving this area saves what was typed. Someone still typing is left to it.
        if (document.activeElement === b) shown[0].focus();
        b.remove();
      }));
    }
    // The second half of a double-click on "More…" lands on the choice that took its place.
    if (others.length) row.addEventListener("click", (e) => { if (e.detail > 1) e.stopPropagation(); }, true);
    const title = heading && Object.assign(document.createElement("p"), { className: "pending-heading", textContent: heading });
    const area = document.createElement("div");
    area.append(close, q, ...(title ? [title] : []), row);
    if (own) {
      box = createOwnNote({ makeButton });
      area.append(box.el);
      area.addEventListener("focusin", () => own.focus());
      // A button pressed while typing: the focus stays until the press lands.
      area.addEventListener("pointerdown", (e) => {
        if (box.el.contains(document.activeElement) && e.target.closest("button") && !box.el.contains(e.target)) e.preventDefault();
      });
      area.addEventListener("focusout", (e) => {
        if (taken || area.contains(e.relatedTarget) || !document.hasFocus() || !box.value()) return;
        own.save(take());
        if (area.isConnected) clearPending();
      });
    }
    keepPending = () => { if (own && !taken && box.value()) own.save(take()); };
    pending.append(area);
    showTab("notes"); // something new waits there
    pending.hidden = false;
    refreshEmpty();
  }
  function clearPending() {
    keepPending = () => {};
    pending.hidden = true;
    pending.textContent = "";
    refreshEmpty();
  }

  // ---- notes ----
  // One card per highlight or box. Its head shows the note's name and opens
  // or closes it; inside are the quote (jumps to the passage), a fold for each
  // kind of explanation asked so far, and the note's own actions.
  // kinds: [{ id, label }], in the order folds are listed.
  // onOpenKind(id): a kind's fold was opened by the reader. onOpen(): the note
  // was opened. chat: { send(id, text), stop(id), clear(id, button), and for
  // Hints check(id, pictures), checkState(), openSettings() }, for the
  // chat under each kind. onRename(text): the reader typed a new name. onPicture(): the
  // box's picture was clicked (to show it large).
  // when: the date shown on a saved note. order: where it sits in the list
  // (smaller first: its page, then how far down the page).
  // onClose(button): the × in the corner (the app asks first, for a saved note).
  function addNote({ quote, title, page, lastPage = page, when, kinds, onJump, onOpenKind, onOpen, onRename, onPicture, onClose, onElsewhere, own, chat, order = 0, open = false, pageNote = false }) {
    const el = document.createElement("article");
    el.className = "card note";
    // The head: a click anywhere opens or closes the note, except on the name,
    // which is renamed in place (it shows a box under the pointer).
    const head = document.createElement("div");
    head.className = "note-head";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "note-chevron";
    toggle.setAttribute("aria-label", "Open or close this note");
    const name = document.createElement("span");
    name.className = "note-name";
    name.dir = "auto";
    name.tabIndex = 0;
    name.setAttribute("role", "button");
    name.title = "Rename this note";
    const meta = document.createElement("span");
    meta.className = "card-page";
    const close = makeButton("×", (button) => onClose?.(button));
    close.classList.add("icon", "plain", "note-close");
    close.setAttribute("aria-label", "Delete this note");
    close.setAttribute("aria-keyshortcuts", mac ? "Meta+X" : "Control+X");
    close.title = `Delete this note (${mac ? "⌘X" : "Ctrl+X"}, once it is selected)`;
    head.append(toggle, name, meta, close);

    const inner = document.createElement("div");
    inner.className = "note-inner";
    // A drawn box's picture: its own button, which shows it large.
    const picture = document.createElement("button");
    picture.type = "button";
    picture.className = "card-thumb-button";
    picture.title = "Show the picture larger";
    picture.hidden = true;
    const thumb = document.createElement("img");
    thumb.className = "card-thumb";
    thumb.alt = "The boxed region (click to enlarge)";
    thumb.draggable = false;
    picture.append(thumb);
    picture.addEventListener("click", () => onPicture?.());
    const jump = document.createElement("button");
    jump.type = "button";
    jump.className = "card-quote";
    jump.title = "Show this passage in the PDF";
    const q = document.createElement("span");
    q.className = "card-quote-text";
    q.textContent = pageNote ? "Go to this page" : "“" + quote + "”"; // a page note quotes nothing
    if (pageNote) jump.title = "Show this page in the PDF";
    jump.append(q);
    jump.addEventListener("click", () => onJump());
    const list = document.createElement("div");
    list.className = "note-kinds";
    const noteActions = document.createElement("div");
    noteActions.className = "card-actions note-actions";
    const ownNote = createOwnNote({ makeButton, ...own });
    inner.append(picture, jump, ownNote.el, list, noteActions);
    // Leaving that box folds its tools away, and what is under it moves up: what is pressed there stays put until the press lands.
    inner.addEventListener("pointerdown", (e) => {
      if (ownNote.el.contains(document.activeElement) && e.target.closest("button, summary") && !ownNote.el.contains(e.target)) e.preventDefault();
    });
    el.append(head, inner);

    const label = () => [lastPage > page ? `Pages ${page}–${lastPage}` : "Page " + page, when].filter(Boolean).join(" · ");
    const showName = () => {
      name.textContent = title || (pageNote ? quote : "“" + quote + "”");
      name.classList.toggle("untitled", !title);
      name.setAttribute("aria-label", "Rename this note: " + (title || quote));
      meta.textContent = label();
    };

    // Rename: the name becomes a text box; Enter or leaving it saves, Escape cancels.
    function rename() {
      const box = document.createElement("input");
      box.type = "text";
      box.className = "note-name-edit";
      box.dir = "auto";
      box.value = title;
      box.placeholder = "Name this note";
      box.maxLength = 80;
      box.setAttribute("aria-label", "Note name");
      let done = false;
      const was = title; // another tab may rename it while the box is open
      // refocus: Enter or Escape, so the keyboard stays on the note. Not when
      // the reader clicked away: focus stays where they clicked.
      const finish = (save, refocus) => {
        if (done) return;
        done = true;
        keepName = () => {};
        const text = box.value.replace(/\s+/g, " ").trim();
        box.replaceWith(name);
        if (save && text && text !== was && text !== title) {
          title = text;
          showName();
          onRename(text);
        }
        if (refocus) name.focus();
      };
      box.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); finish(true, true); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false, true); }
      });
      box.addEventListener("blur", () => finish(true, false));
      keepName = () => finish(true, false);
      box.addEventListener("click", (e) => e.stopPropagation());
      name.replaceWith(box);
      box.focus();
      box.select();
    }
    name.addEventListener("click", (e) => { e.stopPropagation(); rename(); });
    name.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); rename(); }
    });
    showName();
    // Closing a note closes its folds too, so it opens again as a list of kinds.
    function setOpen(on) {
      const was = !inner.hidden;
      el.classList.toggle("open", on);
      inner.hidden = !on;
      toggle.setAttribute("aria-expanded", String(on));
      if (!on) for (const s of sections.values()) s.close();
      if (on && !was) onOpen?.();
    }
    // Folds are made only for kinds that are asked, in the order of `kinds`.
    const sections = new Map();
    function section(id) {
      if (sections.has(id)) return sections.get(id);
      const kind = kinds.find((k) => k.id === id);
      if (!kind) return null;
      const made = makeSection(kind, () => onOpenKind(id), chat);
      sections.set(id, made);
      const later = kinds.slice(kinds.indexOf(kind) + 1).map((k) => sections.get(k.id)).find(Boolean);
      list.insertBefore(made.el, later ? later.el : null);
      return made;
    }

    setOpen(open);
    head.addEventListener("click", () => setOpen(inner.hidden));

    // In page order; a note at the same place goes after the ones already there.
    el.dataset.order = String(order);
    const next = [...cards.children].find((c) => Number(c.dataset.order) > order);
    cards.insertBefore(el, next || null);
    if (open) {
      showTab("notes");
      el.scrollIntoView({ block: "nearest" });
    }
    refreshEmpty();

    return {
      el,
      closeButton: close,
      section,
      hasSection: (id) => sections.has(id),
      setOwn: (text) => ownNote.set(text),
      focusOwn: () => ownNote.focus(),
      focus() { toggle.focus({ preventScroll: true }); },
      ownText: () => ownNote.value(),
      // Cards that have been made live in Review and Saved, not here: their fold is hidden, and the whole
      // note when there is nothing else in it. A whole-PDF section (deckOnly) is never listed.
      place({ made, deckOnly }) {
        const fold = sections.get("cards");
        if (fold) fold.el.hidden = made;
        const others = [...sections.keys()].some((id) => id !== "cards");
        el.hidden = !others && !ownNote.value() && (made || deckOnly);
        refreshEmpty();
      },
      removeSection(id) {
        sections.get(id)?.el.remove();
        sections.delete(id);
      },
      setOpen,
      isOpen: () => !inner.hidden,
      setTitle(text) { title = text; showName(); },
      setWhen(text) { when = text; showName(); },
      // A small picture of a boxed region, shown with the quote.
      setThumb(dataUrl) {
        thumb.src = dataUrl;
        picture.hidden = false;
      },
      setActions(items = []) { fillActions(noteActions, items); },
      // Open the note, bring it into view and mark it briefly (from a marker on the page).
      reveal() {
        if (el.hidden) { onElsewhere?.(); return; }
        showTab("notes");
        setOpen(true);
        showPanel(true, false);
        el.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        el.classList.remove("card-focus");
        void el.offsetWidth; // restart the highlight
        el.classList.add("card-focus");
        setTimeout(() => el.classList.remove("card-focus"), 2000);
        this.focus();
      },
      remove() {
        el.remove();
        refreshEmpty();
      },
    };
  }

  // One kind of explanation inside a note: a fold whose body holds the answer.
  // state: "empty" (not asked), "busy", "done" or "failed", shown on the fold's title.
  function makeSection(kind, onOpened, chat) {
    const el = document.createElement("details");
    el.className = "kind kind-empty";
    const summary = document.createElement("summary");
    const label = document.createElement("span");
    label.className = "kind-label";
    label.textContent = kind.label;
    const hint = document.createElement("span");
    hint.className = "kind-hint";
    summary.append(label, hint);
    const body = document.createElement("div");
    body.className = "card-body";
    // Under an answer that was recorded: says so (see setText).
    const origin = document.createElement("p");
    origin.className = "card-status card-origin";
    origin.hidden = true;
    const live = document.createElement("div"); // read out as it changes, so with the line that says where it is from
    live.setAttribute("aria-live", "polite");
    live.append(body, origin);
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
    const talk = createChatView({
      panel,
      label: kind.label,
      makeButton,
      decorate: addCopyButtons,
      onSend: (text) => chat.send(kind.id, text),
      onStop: () => chat.stop(kind.id),
      onClear: (button) => chat.clear(kind.id, button),
      // Hints: pictures of the reader's working can be checked against its hidden solution.
      attach: kind.id === "hints" && chat.check ? {
        state: () => chat.checkState(),
        onCheck: (pictures, typed) => chat.check(kind.id, pictures, typed),
        openSettings: () => chat.openSettings(),
      } : null,
    });
    el.append(summary, live, status, timing, actions, sent, compare, talk.el);

    // Opening the fold asks the app for the answer, unless the app opened it itself.
    let quiet = false;
    el.addEventListener("toggle", () => {
      if (el.open && !quiet) onOpened();
      quiet = false;
    });

    let latest = null;
    let frame = 0;
    const setOrigin = (text) => {
      if (text === origin.textContent) return; // or it is read out again
      origin.textContent = text;
      origin.hidden = !text;
    };
    const HINTS = { empty: "", busy: "thinking…", done: "", failed: "did not work" };
    return {
      el,
      chat: talk,
      // Open without asking (the app is already asking, or showing an answer).
      open() {
        if (el.open) return;
        quiet = true;
        el.open = true;
      },
      close() { el.open = false; },
      focus() { summary.focus({ preventScroll: true }); },
      setLabel(text) { label.textContent = text; },
      setState(state) {
        el.className = "kind kind-" + state;
        hint.textContent = HINTS[state] || "";
      },
      loading(text = "Thinking") {
        latest = null;
        setOrigin("");
        body.textContent = "";
        const p = document.createElement("p");
        p.className = "loading";
        p.textContent = text;
        body.append(p);
      },
      clear() {
        latest = null;
        setOrigin("");
        body.textContent = "";
      },
      // Called many times while a reply streams in; draws at most once per frame.
      // from: for a recorded answer, the line that says so. It goes with the text, so neither is ever shown for the other's.
      setText(text, from = "") {
        latest = text;
        setOrigin(from);
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (latest === null) return;
          if (kind.id === "cards") renderCards(body, latest);
          else { renderReply(body, latest); addCopyButtons(body); }
        });
      },
      setOrigin, // that line alone, for an answer already shown
      // A plain-English message in place of an answer, with technical text tucked away. calm: nothing went wrong.
      setMessage(message, detail = "", { calm = false } = {}) {
        latest = null;
        setOrigin("");
        body.textContent = "";
        const m = document.createElement("p");
        m.className = "card-message" + (calm ? " calm" : "");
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
      setActions(items = []) { fillActions(actions, items); },
      // The answer itself, opened and pointed to (Hints: it is Hint 1).
      showAnswer() {
        this.open();
        pointTo(body);
      },
      // Where "What was sent" shows the request (development).
      sentArea: () => sent,
      // Where "Compare models" stacks its answers.
      compareArea: () => compare,
    };
  }

  // Buttons { label, run, primary }, or a menu { label, choices: [{ id, label }],
  // onChoose(id, menu) } whose label is its first, unselectable line.
  function fillActions(target, items) {
    target.textContent = "";
    for (const item of items) {
      if (!item.choices) { target.append(makeButton(item.label, item.run, item.primary)); continue; }
      if (!item.choices.length) continue;
      const menu = document.createElement("select");
      menu.className = "kind-menu";
      menu.setAttribute("aria-label", item.label);
      menu.classList.toggle("more", item.label === "More…");
      const first = new Option(item.label, "");
      first.disabled = true;
      first.selected = true;
      menu.add(first);
      for (const c of item.choices) menu.add(new Option(c.label, c.id));
      openOnKeys(menu);
      // Back to its label, so the same choice can be made again.
      menu.addEventListener("change", () => {
        const id = menu.value;
        menu.selectedIndex = 0;
        item.onChoose(id, menu); // the menu, for a pop-up to point at
      });
      target.append(menu);
    }
  }

  // Close every note (a new one is about to open), except those in keep.
  function collapseAll(keep = new Set()) {
    for (const el of cards.querySelectorAll(".note.open")) {
      if (keep.has(el)) continue;
      el.classList.remove("open");
      el.querySelector(".note-inner").hidden = true;
      el.querySelector(".note-chevron").setAttribute("aria-expanded", "false");
      for (const fold of el.querySelectorAll("details.kind")) fold.open = false;
    }
  }

  // ---- a short note at the top of the panel (one at a time) ----
  // action: optional { label, run } shown as a button in the note (e.g. Undo).
  const noticeEl = $("notice");
  const noticeAction = $("noticeAction");
  // It stays in sight just below the panel's head, whose tabs may take two lines. What the panel scrolls to stops
  // below both (also in follow(), in chatview.js).
  const headEl = panel.querySelector(".sidebar-head");
  const stuck = new ResizeObserver(() => {
    const head = headEl.offsetHeight;
    if (!head) return; // the panel is closed: what was measured before still holds
    noticeEl.style.top = head + 10 + "px";
    panel.style.scrollPaddingTop = head + 8 + (noticeEl.hidden ? 0 : noticeEl.offsetHeight + 10) + "px";
  });
  stuck.observe(headEl);
  stuck.observe(noticeEl);
  let undo = null; // the Undo on show, which Ctrl+Z (⌘Z on a Mac) also runs
  function notice(text, action = null) {
    noticeEl.querySelector("p").textContent = text;
    noticeEl.hidden = !text;
    noticeAction.hidden = !action;
    noticeAction.textContent = action ? action.label : "";
    noticeAction.onclick = action ? () => { notice(""); action.run(); } : null;
    undo = action?.label === "Undo" ? noticeAction.onclick : null;
    noticeAction.title = undo ? `Undo (${mac ? "⌘Z" : "Ctrl+Z"})` : "";
    if (undo) noticeAction.setAttribute("aria-keyshortcuts", mac ? "Meta+Z" : "Control+Z");
    else noticeAction.removeAttribute("aria-keyshortcuts");
  }
  $("noticeClose").addEventListener("click", () => notice(""));
  document.addEventListener("keydown", (e) => {
    if (!undo || e.key?.toLowerCase() !== "z" || e.shiftKey || e.altKey || !(mac ? e.metaKey : e.ctrlKey)) return;
    // Typing (a question, a note's name, a key in Settings) keeps the browser's own undo.
    const t = e.target;
    if (t.isContentEditable || t.closest?.("input, textarea, select, math-field") || document.querySelector("dialog[open]")) return;
    e.preventDefault();
    undo();
  });

  // Remove every card (another document was opened).
  function clearCards() {
    cards.textContent = "";
    refreshEmpty();
  }

  return { open: () => showPanel(true, false), close: () => showPanel(false, false), isOpen, documentOpened, setTabs, showTab, addNote, collapseAll, setPending, clearPending, keepPending: () => keepPending(), keepName: () => keepName(), notice, clearCards };
}
