// The chat under one explanation: what was said, and a box for the next question.
import { renderReply } from "./math.js";
import { readPicture, CannotUsePicture } from "./pictures.js";
import { earned } from "./notes.js";
import { createComposer, FULL } from "./composer.js";
import { workingLines, workingText, sentLength, tooLong, tidyMaths } from "./working.js";

// Bring part of the panel into view and mark it briefly ("Look at Hint 2 again").
export function pointTo(el) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  el.classList.remove("part-focus");
  void el.offsetWidth; // restart the highlight
  el.classList.add("part-focus");
  setTimeout(() => el.classList.remove("part-focus"), 2000);
}

const FORKED = "From here, the hints follow your method.";
// Inside the exchange of the check that was forked, so it is minimised with it.
function forkLine() {
  const line = document.createElement("p");
  line.className = "chat-divider";
  line.textContent = FORKED;
  return line;
}
const MAX_QUESTION = 2000; // a longer one is refused with a sentence, never shortened
const EDGE = 8;            // space kept below what is scrolled to

// panel: the scrolling side panel. makeButton and decorate (copy buttons) are
// the side panel's own. onSend(text), onStop(), onClear(button): the reader's.
// attach (Hints only): pictures of the reader's working, to be marked.
//   { state() -> { available, note, max }, onCheck(pictures), openSettings() }.
//   state is asked again whenever the controls are drawn: the provider can change.
export function createChatView({ panel, label, makeButton, decorate, onSend, onStop, onClear, attach = null }) {
  const el = document.createElement("div");
  el.className = "chat";
  el.hidden = true;
  const log = document.createElement("div");
  log.className = "chat-log";
  log.setAttribute("role", "log");
  log.setAttribute("aria-label", `Chat about “${label}”`);
  const problem = document.createElement("div");
  problem.className = "chat-problem";
  problem.setAttribute("role", "status");
  // Under Hints the box takes text with maths in it, between dollar signs (see composer.js), for typing
  // working or a question; elsewhere it is a plain box. Enter starts a new line in the first, and sends in the second.
  const composer = attach ? createComposer({ makeButton, takesPictures: true }) : null;
  const box = composer ? composer.root : document.createElement("textarea");
  if (!composer) {
    box.className = "chat-box";
    box.rows = 1;
    box.dir = "auto";
  }
  // The box's lines, cleaned for sending as working ("" without the composer).
  const typedWorking = () => (composer ? workingText(box.value.split("\n")) : "");
  const ASK = composer ? "Type your working, or ask a follow-up question" : "Ask a follow-up question";
  box.placeholder = ASK;
  box.title = composer ? "Type a $ for maths in the middle of a line. Enter starts a new line. Ctrl+Enter sends it as a question." : "Enter sends. Shift+Enter starts a new line.";
  box.setAttribute("aria-label", `${composer ? "Your working, or a follow-up question" : "Ask a follow-up question"} about “${label}”`);
  const row = document.createElement("div");
  row.className = "chat-buttons";
  const sendButton = makeButton("Send", send, true);
  const stopButton = makeButton("Stop", () => { box.focus({ preventScroll: true }); onStop(); });
  const cancelButton = makeButton("Cancel", () => { el.hidden = true; });
  const clearButton = makeButton("Clear chat", (button) => onClear(button));
  const extra = document.createElement("span");
  extra.className = "chat-extra";
  // Pictures of the reader's working, waiting to be checked (attach only).
  const pictures = [];
  const tray = document.createElement("div");
  tray.className = "chat-tray";
  tray.hidden = true;
  const checkButton = makeButton("Check my working", () => check());
  const addButton = makeButton("Add picture", () => picker.click());
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = "image/*"; // on a phone, this offers the camera too
  picker.multiple = true;
  picker.hidden = true;
  picker.addEventListener("change", () => { addPictures([...picker.files]); picker.value = ""; });
  const attachNote = document.createElement("p");
  attachNote.className = "chat-attach-note";
  const settingsButton = makeButton("Open Settings", () => attach?.openSettings());
  row.append(sendButton, ...(attach ? [checkButton, addButton] : []), stopButton, cancelButton, clearButton, extra);
  const timing = document.createElement("p");
  timing.className = "card-timing";
  timing.hidden = true;
  const sent = document.createElement("div");
  sent.className = "card-sent";
  sent.hidden = true;
  // Below the box: what carries the chat on without typing (Hints: the next hint).
  const next = document.createElement("div");
  next.className = "chat-buttons chat-next";
  el.append(log, problem, ...(attach ? [composer.peek] : []), box, ...(attach ? [composer.bar, composer.pad, tray, picker] : []), row, ...(attach ? [attachNote] : []), next, timing, sent);

  // Any reply can be minimised, and everything after it with it, so the
  // reader can stop at the hint that was enough and work on alone. The
  // minimised part becomes one line, in the reply's own place: its label,
  // and a + where the – was.
  const items = [];     // the exchanges in the log: { exchange, caption }
  let foldFrom = null;  // index of the first minimised exchange
  const bar = document.createElement("div");
  bar.className = "chat-fold";
  const barLabel = document.createElement("p");
  barLabel.className = "chat-caption";
  const barButton = makeButton("+", () => fold(null));
  barButton.classList.add("icon", "plain", "chat-minimise");
  bar.append(barButton, barLabel);
  function fold(from) {
    foldFrom = from;
    items.forEach((x, i) => { x.exchange.hidden = foldFrom !== null && i >= foldFrom; });
    if (foldFrom === null) { bar.remove(); return; }
    const hidden = items.slice(foldFrom);
    const first = hidden[0].caption;
    barLabel.textContent = first
      ? `${first}${hidden.length > 1 ? " onwards" : ""}`
      : `${hidden.length} ${hidden.length > 1 ? "replies" : "reply"}`;
    barButton.title = `Show ${barLabel.textContent.toLowerCase()} again`;
    barButton.setAttribute("aria-label", barButton.title);
    log.insertBefore(bar, items[foldFrom].exchange);
    barButton.focus({ preventScroll: true });
  }

  let count = 0;      // exchanges finished
  let clearable = 0;  // of those, what Clear chat would take (not a revealed solution or working marked correct)
  let current = null; // the exchange being answered: { question, exchange, reply }
  let latest = "";
  let latestCheck = null;
  let frame = 0;

  function refresh() {
    log.hidden = !count && !current;
    el.classList.toggle("chat-busy", !!current); // no minimising while a reply arrives
    sendButton.hidden = !!current;
    sendButton.disabled = !box.value.trim();
    stopButton.hidden = !current;
    // Not with a button for what comes next (Hints): hiding the chat would take that too.
    cancelButton.hidden = !!current || count > 0 || next.childElementCount > 0;
    clearButton.hidden = !!current || !clearable;
    extra.hidden = !!current;
    next.hidden = !!current || !next.childElementCount;
    if (attach) refreshAttach();
  }
  // The attach controls: hidden while a reply arrives; when the provider cannot
  // read pictures with its strongest model, only the note saying so.
  function refreshAttach() {
    const { available, note } = attach.state();
    // Typed working needs no picture reading, so only the pictures depend on the provider.
    const typed = typedWorking();
    checkButton.hidden = !!current;
    addButton.hidden = !!current || !available;
    const ready = available && pictures.length > 0; // pictures added under another provider wait out of sight
    checkButton.disabled = !ready && !typed;
    checkButton.classList.toggle("primary", ready || !!typed);
    tray.hidden = !ready;
    const waiting = !available && pictures.length ? ` The picture${pictures.length > 1 ? "s" : ""} you added will not be sent.` : "";
    attachNote.replaceChildren(note + waiting, ...(available ? [] : [" ", settingsButton]));
    attachNote.hidden = !!current;
  }

  // Pictures from the picker, a paste or a drop, up to the limit; one that
  // cannot be used is reported and the rest are still added.
  async function addPictures(files) {
    const { available, note, max } = attach.state();
    if (!available) { say(note, true); return; }
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) { say("Only pictures can be added: a photo or a screenshot of your working.", true); return; }
    const tooMany = `Up to ${max} picture${max === 1 ? "" : "s"} can be checked at a time.`;
    let problemText = "";
    for (const file of images) {
      if (pictures.length >= max) { problemText = tooMany; break; }
      try {
        const picture = await readPicture(file);
        if (pictures.length >= max) { problemText = tooMany; break; } // others were added meanwhile
        pictures.push(picture);
      } catch (err) {
        problemText = err instanceof CannotUsePicture ? err.message : "This picture couldn't be read. Try another.";
      }
    }
    drawTray();
    say(problemText, !!problemText);
    refresh();
  }
  function drawTray() {
    tray.replaceChildren(...pictures.map((picture, i) => {
      const item = document.createElement("div");
      item.className = "chat-tray-item";
      const img = document.createElement("img");
      img.src = picture.thumb;
      img.alt = `Picture ${i + 1} of your working`;
      img.draggable = false;
      const remove = makeButton("×", () => { pictures.splice(i, 1); drawTray(); refresh(); });
      remove.classList.add("icon", "plain", "chat-tray-remove");
      remove.setAttribute("aria-label", `Remove picture ${i + 1}`);
      item.append(img, remove);
      return item;
    }));
  }
  function check() {
    const typed = typedWorking();
    const seen = attach.state().available ? pictures.slice() : [];
    if ((!seen.length && !typed) || current) return;
    attach.onCheck(seen, typed);
  }
  // A line under the box: a problem (bad) or a plain note; "" clears it.
  function say(text, bad = false) {
    problem.textContent = text;
    problem.classList.toggle("bad", bad);
  }
  if (attach) {
    // A screenshot pasted into the box is added as a picture; pasted text is left to the box.
    box.addEventListener("paste", (e) => {
      const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith("image/"));
      if (!files.length || e.defaultPrevented) return; // words with a picture of them: the box took the words
      e.preventDefault();
      addPictures(files);
    });
    // Dropped on the chat: marked as handled (not stopped), so the app's own
    // drop handler, which opens a dropped PDF, tidies up and leaves it alone.
    const withFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
    el.addEventListener("dragover", (e) => {
      if (!withFiles(e) || current) return;
      e.preventDefault();
      el.classList.add("chat-drop");
    });
    el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("chat-drop"); });
    el.addEventListener("drop", (e) => {
      el.classList.remove("chat-drop");
      if (!withFiles(e) || current) return;
      // Only pictures are taken: a PDF dropped here is still opened by the app.
      const files = [...e.dataTransfer.files];
      if (!files.some((f) => f.type.startsWith("image/"))) return;
      e.preventDefault();
      addPictures(files);
    });
    // The provider may have changed in Settings since the controls were drawn.
    el.addEventListener("pointerenter", refresh);
    el.addEventListener("focusin", refresh);
  }
  function fit() {
    if (composer) return; // it grows with its lines
    box.style.height = "";
    if (box.value && box.scrollHeight) box.style.height = box.scrollHeight + 2 + "px";
  }
  const tooMuch = `Questions are limited to ${MAX_QUESTION.toLocaleString("en")} characters. Shorten it${composer ? ", or press Check my working for longer working" : ""}.`;
  function send() {
    // A question typed under Hints is tidied the same way as working (see tidyMaths).
    const text = (composer ? box.value.split("\n").map(tidyMaths).join("\n") : box.value).trim();
    if (!text || current) return;
    if (text.length > MAX_QUESTION) { say(tooMuch, true); return; }
    box.focus({ preventScroll: true }); // the Send button is about to be hidden
    onSend(text);
  }
  box.addEventListener("input", () => {
    fit();
    refresh();
    const over = !!composer && tooLong(box.value.split("\n"));
    if (composer) say(over ? "That is a lot to check: only the first part of it will be sent." : "", over);
    else if (box.value.trim().length > MAX_QUESTION) say(tooMuch, true);
    else if (problem.textContent === tooMuch) say("");
  });
  box.addEventListener("limit", (e) => { e.preventDefault(); say(FULL, true); });
  box.addEventListener("keydown", (e) => {
    // Enter also confirms a word in Chinese or Japanese input (Safari marks that only by code 229).
    if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
    if (composer ? !(e.ctrlKey || e.metaKey) : e.shiftKey) return;
    e.preventDefault();
    send();
  });

  function message(who, name) {
    const item = document.createElement("div");
    item.className = "chat-message chat-" + who;
    const by = document.createElement("span");
    by.className = "visually-hidden";
    by.textContent = name;
    const body = document.createElement("div");
    body.className = "card-body chat-text";
    item.append(by, body);
    return { item, body };
  }
  // check: a checked reply's { reading } goes first, folded away: it is there
  // to spot a misreading of the working, not to read.
  function draw(body, text, check = null) {
    // A check's saved reading ends with what was typed, which is exact and already shown with the question.
    let seenText = check?.reading || "";
    if (check?.working && seenText.endsWith(check.working)) seenText = seenText.slice(0, -check.working.length).trim();
    if (!seenText) {
      renderReply(body, text, { seen: false });
      decorate(body);
      return;
    }
    const fold = document.createElement("details");
    fold.className = "seen";
    fold.open = !!body.querySelector(":scope > details.seen")?.open; // as the reader left it while it streams
    const summary = document.createElement("summary");
    summary.textContent = "Your working as read";
    const reading = document.createElement("div");
    renderReply(reading, seenText, { seen: false });
    fold.append(summary, ...reading.childNodes);
    const rest = document.createElement("div");
    renderReply(rest, text, { seen: false });
    body.replaceChildren(fold, ...rest.childNodes);
    decorate(body);
  }
  // Lines of the reader's own text with maths between dollar signs, each set on its own line.
  function typedLines(target, text) {
    for (const line of workingLines(text)) {
      const one = document.createElement("div");
      one.dir = "auto";
      renderReply(one, line, { seen: false, stars: false }); // a star the reader typed is a product
      target.append(one);
    }
  }
  // caption: what the reply is, shown above it ("Hint 3"), or "".
  // thumbs: small pictures sent with it (a check of the reader's working).
  function addExchange(question, caption = "", { thumbs = [], verdict = "", working = "" } = {}) {
    const exchange = document.createElement("div");
    exchange.className = "chat-exchange";
    const asked = message("you", "You asked:");
    const reply = message("reply", "Reply:");
    asked.body.dir = "auto";
    if (composer && question.includes("$")) typedLines(asked.body, question); // text with maths in it
    else asked.body.textContent = question; // as typed: a question is not a model's reply to be tidied
    if (thumbs.length) {
      const row = document.createElement("div");
      row.className = "chat-thumbs";
      row.append(...thumbs.map((src, i) => {
        const img = document.createElement("img");
        img.src = src;
        img.alt = `Picture ${i + 1} of your working`;
        return img;
      }));
      asked.body.append(row);
    }
    if (working) {
      // The typed working, as the reader wrote it: a line for each step, with its maths set.
      const typed = document.createElement("div");
      typed.className = "chat-working";
      typedLines(typed, working);
      asked.body.append(typed);
    }
    const tag = document.createElement("p");
    tag.className = "chat-caption";
    const item = { exchange, caption: "" };
    // verdict: a check's, which colours the caption.
    const setCaption = (text, verdict = "") => {
      item.caption = text || "";
      tag.textContent = item.caption;
      tag.hidden = !item.caption;
      if (verdict) tag.dataset.verdict = verdict;
      else delete tag.dataset.verdict;
    };
    setCaption(caption, verdict);
    reply.item.insertBefore(tag, reply.body);
    const minimise = makeButton("–", () => fold(items.indexOf(item)));
    minimise.classList.add("icon", "plain", "chat-minimise");
    minimise.title = "Minimise this reply and everything after it";
    minimise.setAttribute("aria-label", minimise.title);
    reply.item.prepend(minimise);
    exchange.append(asked.item, reply.item);
    log.append(exchange);
    items.push(item);
    return { question, exchange, reply: reply.body, item, setCaption };
  }

  // While a reply grows the panel follows it, but no further than the point
  // where its question reaches the top, and not once the reader has scrolled.
  let followFrom = null;
  function follow() {
    if (!current || followFrom === null) return;
    if (Math.abs(panel.scrollTop - followFrom) > 4) { followFrom = null; return; }
    const view = panel.getBoundingClientRect();
    const head = parseFloat(panel.style.scrollPaddingTop) || 0; // what stays at the top of the panel, and a space (sidebar.js)
    const below = row.getBoundingClientRect().bottom + EDGE - view.bottom;
    const room = current.exchange.getBoundingClientRect().top - view.top - head;
    const by = Math.min(below, room);
    if (by > 0) panel.scrollTop += by;
    followFrom = panel.scrollTop;
  }
  // Pressed from the keyboard, a button that then goes away would take the focus with it, to the top of
  // the page. The chat holds it instead, and hands it to what comes next once the reply is in.
  el.tabIndex = -1;
  let holding = false;
  const keyboardOn = (part) => {
    const at = document.activeElement;
    return !!at && at !== box && part.contains(at) && at.matches(":focus-visible");
  };
  function handOver() {
    if (holding && document.activeElement === el) (next.hidden ? box : next.querySelector("button") || box).focus({ preventScroll: true });
    holding = false;
  }
  function stopDrawing() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  refresh();
  return {
    el,
    open() {
      el.hidden = false;
      fit();
      box.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest" });
    },
    hide() { el.hidden = true; },
    // What has been typed or added and not answered yet, for Undo of a deletion.
    draft: () => ({ text: [current?.typed ? current.question : "", box.value].filter((t) => t.trim()).join("\n"), pictures: pictures.slice() }),
    setDraft({ text, pictures: kept }) {
      if (!text && !kept.length) return;
      box.value = text;
      pictures.splice(0, Infinity, ...kept);
      drawTray();
      el.hidden = false;
      fit();
      refresh();
    },
    // What was typed has been acted on without a request.
    clearBox() {
      box.value = "";
      fit();
      refresh();
    },
    setHint(hint = "") { box.placeholder = hint || ASK; },
    // Shown ready for a reply without taking the focus (a Socratic answer ends
    // with a question): hint is what the box asks for, "" for the usual.
    invite(hint = "") {
      this.setHint(hint);
      el.hidden = false;
      fit();
      refresh();
    },
    // The whole saved chat: [{ question, answer }].
    show(chat) {
      stopDrawing();
      const live = current; // an Undo can redraw the chat while a reply is on its way
      items.length = 0;
      foldFrom = null;
      log.textContent = "";
      for (const { question, answer, caption, check } of chat) {
        const added = addExchange(question, caption, { thumbs: check?.thumbs, verdict: check?.verdict, working: check?.working });
        draw(added.reply, answer, check);
        if (check?.forked) added.exchange.append(forkLine());
      }
      if (live) {
        log.append(live.exchange);
        items.push(live.item);
      }
      count = chat.length;
      clearable = chat.filter((x) => !earned(x)).length;
      if (count) el.hidden = false;
      problem.textContent = "";
      timing.hidden = true;
      sent.hidden = true;
      extra.textContent = "";
      refresh();
    },
    // typed: it came from the box, not from a button, which leaves any draft there.
    // thumbs: pictures sent with it, shown with the question. working: typed working, shown as maths.
    start(question, waiting, { typed = true, thumbs = [], working = "" } = {}) {
      holding = keyboardOn(row) || keyboardOn(next);
      problem.textContent = "";
      timing.hidden = true;
      sent.hidden = true;
      extra.textContent = "";
      if (typed) box.value = "";
      fit();
      fold(null); // a reply on its way is seen, with all before it
      current = { ...addExchange(question, "", { thumbs, working }), typed };
      current.reply.setAttribute("aria-busy", "true");
      this.loading(waiting ? "Waiting for the request before it to finish" : "Thinking");
      refresh();
      if (holding) el.focus({ preventScroll: true });
      followFrom = panel.scrollTop;
      follow();
    },
    loading(text) {
      if (!current) return;
      const p = document.createElement("p");
      p.className = "loading";
      p.textContent = text;
      current.reply.replaceChildren(p);
    },
    // Called as the reply streams in; draws at most once per frame.
    // check: a checked reply's { reading }, drawn folded above it.
    setText(text, check = null) {
      latest = text;
      latestCheck = check;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!current) return;
        draw(current.reply, latest, latestCheck);
        follow();
      });
    },
    // caption: what the reply turned out to be ("Hint 4"), known only now.
    // check: a checked reply's { reading, verdict }.
    finish(answer, note = "", caption = "", check = null) {
      if (!current) return;
      stopDrawing();
      if (caption) current.setCaption(caption, check?.verdict);
      draw(current.reply, answer, check);
      current.reply.removeAttribute("aria-busy");
      count++;
      if (!earned({ check })) clearable++;
      problem.textContent = note;
      problem.classList.remove("bad");
      follow();
      current = null;
      refresh();
      handOver();
    },
    // No reply: the question goes back in the box, ahead of anything typed since.
    giveUp(text, { detail = "", bad = false } = {}) {
      if (!current) return;
      stopDrawing();
      if (current.typed) {
        // The caret keeps its place in what has been typed since, as the reader may still be typing.
        const since = box.value.trim() ? "\n" : "";
        const end = since ? 0 : box.value.length;
        const back = current.question + since;
        if (composer) box.splice(0, end, back);
        else {
          const [from, to] = [box.selectionStart, box.selectionEnd].map((n) => Math.max(n - end, 0) + back.length);
          box.value = back + box.value.slice(end);
          if (document.activeElement === box) box.setSelectionRange(from, to);
        }
      }
      current.exchange.remove();
      items.splice(items.indexOf(current.item), 1);
      current = null;
      problem.textContent = text;
      problem.classList.toggle("bad", bad);
      if (detail) {
        const more = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = "Technical details";
        more.append(summary, detail);
        problem.append(more);
      }
      fit();
      refresh();
      handOver();
    },
    setActions(items = []) {
      extra.replaceChildren(...items.map((a) => makeButton(a.label, a.run)));
    },
    // note: a line above the buttons ("Hint 4 covers this step.").
    setNext(items = [], note = "") {
      const line = document.createElement("p");
      line.className = "chat-next-note";
      line.textContent = note;
      const held = !current && keyboardOn(next);
      next.replaceChildren(...(note ? [line] : []), ...items.map((a) => makeButton(a.label, a.run, !!a.primary)));
      refresh();
      if (held) (next.querySelector("button") || box).focus({ preventScroll: true });
    },
    // The exchange at this place in the chat was where the hints turned to the reader's method.
    markFork(index) {
      const item = items[index];
      if (item && !item.exchange.querySelector(".chat-divider")) item.exchange.append(forkLine());
    },
    // The reply with this caption, shown (with anything minimised) and pointed to; false if it is not here.
    showReply(caption) {
      // The latest: after Hints for my method, "Hint 3" can be given again.
      const item = items.findLast((x) => x.caption === caption);
      if (!item) return false;
      fold(null);
      pointTo(item.exchange.querySelector(".chat-reply") || item.exchange);
      return true;
    },
    setTiming(text) {
      timing.textContent = text;
      timing.hidden = !text;
    },
    sentArea: () => sent,
    // A line under the box, outside any exchange (bad: a problem).
    say(text, bad = false) { say(text, bad); },
    // The pictures and typed lines waiting to be checked have gone with a check: seen and sent are the ones
    // that went. Anything added while it was marked stays, and so do lines past the limit, which were not sent.
    clearWorking(sent = "", seen = []) {
      const shown = attach.state().available;
      for (const picture of seen) if (pictures.includes(picture)) pictures.splice(pictures.indexOf(picture), 1);
      drawTray();
      let left = "";
      if (typedWorking() === sent) {
        const text = box.value;
        const end = sentLength(text);
        if (text.slice(end).trim()) {
          left = "Only the first part of your working was marked. The rest is still in the box: press Check my working to have it marked too.";
          box.splice(0, end, "");
        } else box.value = "";
      } else left = "Marked. What you typed since is still in the box.";
      if (shown && pictures.length) left = [left, `The picture${pictures.length > 1 ? "s" : ""} you added since ${pictures.length > 1 ? "are" : "is"} still here to be checked.`].filter(Boolean).join(" ");
      if (left) say([problem.textContent, left].filter(Boolean).join(" ")); // after what the check itself had to say
      refresh();
    },
  };
}
