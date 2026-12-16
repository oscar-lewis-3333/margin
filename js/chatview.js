// The chat under one explanation: what was said, and a box for the next question.
import { renderReply } from "./math.js";

const MAX_QUESTION = 2000; // it is never shortened on sending, so it is limited here
const EDGE = 8;            // space kept above and below what is scrolled to

// panel: the scrolling side panel. makeButton and decorate (copy buttons) are
// the side panel's own. onSend(text), onStop(), onClear(button): the reader's.
export function createChatView({ panel, label, makeButton, decorate, onSend, onStop, onClear }) {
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
  const box = document.createElement("textarea");
  box.className = "chat-box";
  box.rows = 1;
  box.maxLength = MAX_QUESTION;
  box.dir = "auto";
  const ASK = "Ask a follow-up question";
  box.placeholder = ASK;
  box.title = "Enter sends. Shift+Enter starts a new line.";
  box.setAttribute("aria-label", `Ask a follow-up question about “${label}”`);
  const row = document.createElement("div");
  row.className = "chat-buttons";
  const sendButton = makeButton("Send", send, true);
  const stopButton = makeButton("Stop", () => { box.focus({ preventScroll: true }); onStop(); });
  const cancelButton = makeButton("Cancel", () => { el.hidden = true; });
  const clearButton = makeButton("Clear chat", (button) => onClear(button));
  const extra = document.createElement("span");
  extra.className = "chat-extra";
  row.append(sendButton, stopButton, cancelButton, clearButton, extra);
  const timing = document.createElement("p");
  timing.className = "card-timing";
  timing.hidden = true;
  const sent = document.createElement("div");
  sent.className = "card-sent";
  sent.hidden = true;
  // Below the box: what carries the chat on without typing (Hints: the next hint).
  const next = document.createElement("div");
  next.className = "chat-buttons chat-next";
  el.append(log, problem, box, row, next, timing, sent);

  let count = 0;      // exchanges finished
  let current = null; // the exchange being answered: { question, exchange, reply }
  let latest = "";
  let frame = 0;

  function refresh() {
    log.hidden = !count && !current;
    sendButton.hidden = !!current;
    sendButton.disabled = !box.value.trim();
    stopButton.hidden = !current;
    cancelButton.hidden = !!current || count > 0;
    clearButton.hidden = !!current || !count;
    extra.hidden = !!current;
    next.hidden = !!current || !next.childElementCount;
  }
  function fit() {
    box.style.height = "";
    if (box.value && box.scrollHeight) box.style.height = box.scrollHeight + 2 + "px";
  }
  function send() {
    const text = box.value.trim();
    if (!text || current) return;
    box.focus({ preventScroll: true }); // the Send button is about to be hidden
    onSend(text);
  }
  box.addEventListener("input", () => { fit(); refresh(); });
  box.addEventListener("keydown", (e) => {
    // Enter also confirms a word in Chinese or Japanese input (Safari marks that only by code 229).
    if (e.key !== "Enter" || e.shiftKey || e.isComposing || e.keyCode === 229) return;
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
  function draw(body, text) {
    renderReply(body, text, { seen: false });
    decorate(body);
  }
  function addExchange(question) {
    const exchange = document.createElement("div");
    exchange.className = "chat-exchange";
    const asked = message("you", "You asked:");
    const reply = message("reply", "Reply:");
    asked.body.dir = "auto";
    asked.body.textContent = question; // as typed: a question is not a model's reply to be tidied
    exchange.append(asked.item, reply.item);
    log.append(exchange);
    return { question, exchange, reply: reply.body };
  }

  // While a reply grows the panel follows it, but no further than the point
  // where its question reaches the top, and not once the reader has scrolled.
  let followFrom = null;
  function follow() {
    if (!current || followFrom === null) return;
    if (Math.abs(panel.scrollTop - followFrom) > 4) { followFrom = null; return; }
    const view = panel.getBoundingClientRect();
    const head = panel.querySelector(".sidebar-head")?.offsetHeight || 0;
    const below = row.getBoundingClientRect().bottom + EDGE - view.bottom;
    const room = current.exchange.getBoundingClientRect().top - view.top - head - EDGE;
    const by = Math.min(below, room);
    if (by > 0) panel.scrollTop += by;
    followFrom = panel.scrollTop;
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
      current = null;
      log.textContent = "";
      for (const { question, answer } of chat) draw(addExchange(question).reply, answer);
      count = chat.length;
      if (count) el.hidden = false;
      problem.textContent = "";
      timing.hidden = true;
      sent.hidden = true;
      extra.textContent = "";
      refresh();
    },
    start(question, waiting) {
      problem.textContent = "";
      timing.hidden = true;
      sent.hidden = true;
      extra.textContent = "";
      box.value = "";
      fit();
      current = addExchange(question);
      current.reply.setAttribute("aria-busy", "true");
      this.loading(waiting ? "Waiting for the request before it to finish" : "Thinking");
      refresh();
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
    setText(text) {
      latest = text;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!current) return;
        draw(current.reply, latest);
        follow();
      });
    },
    finish(answer, note = "") {
      if (!current) return;
      stopDrawing();
      draw(current.reply, answer);
      current.reply.removeAttribute("aria-busy");
      count++;
      problem.textContent = note;
      problem.classList.remove("bad");
      follow();
      current = null;
      refresh();
    },
    // No reply: the question goes back in the box, ahead of anything typed since.
    giveUp(text, { detail = "", bad = false } = {}) {
      if (!current) return;
      stopDrawing();
      box.value = [current.question, box.value.trim()].filter(Boolean).join("\n").slice(0, MAX_QUESTION);
      current.exchange.remove();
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
    },
    setActions(items = []) {
      extra.replaceChildren(...items.map((a) => makeButton(a.label, a.run)));
    },
    setNext(items = []) {
      next.replaceChildren(...items.map((a) => makeButton(a.label, a.run, !!a.primary)));
      refresh();
    },
    setTiming(text) {
      timing.textContent = text;
      timing.hidden = !text;
    },
    sentArea: () => sent,
  };
}
