// Hints, beyond the first hint: asking for the next one, having the reader's own working checked from
// pictures, getting hints that follow the reader's own method, and showing the full solution.
// The state these read (a kind's chat, rung and solution) is in hintstate.js. What they need from the
// page and the rest of the app comes in through ctx.
import { solutionShown, hintPointedTo, unlocked, forkable, FORK_NOTE, NO_ROUTE_REPLY, inTags, HIDDEN_SOLUTION, checkCaption } from "./hintstate.js";
import { HINT_RUNGS, readCheck, readFork } from "./prompt.js";
import { getProvider } from "./providers/index.js";
import { friendlyMessage, suggestsSwitch } from "./providers/errors.js";
import { loadKey, modelChoice, deepChoice } from "./settings.js";
import { jobs, takeTurn } from "./jobs.js";
import { kindOf } from "./notemodel.js";
import { picturesSent, keepPartial, CHAT_CUT_OFF, statusOf, shortDate, seconds } from "./replyutil.js";
import { testing } from "./testing.js";
import { textDigest, savedAnswer, saveAnswer } from "./store.js";
import { tidyReply } from "./math.js";
import { CannotRead } from "./reading.js";

export function createHints(ctx) {
  // From app.js: askFollowUp (the first hint along a method is an ordinary follow-up), kindActions,
  // inviteAnswer, persistNote, prepare, boxPlace, showRequest, the settings panel, and the open
  // document (ctx.doc, read when needed: another PDF can be opened at any time).
  const { askFollowUp, kindActions, inviteAnswer, persistNote, prepare, boxPlace, showRequest, settings } = ctx;

  // Hints, under the chat box where the reader is: the next rung; the hidden
  // solution once every rung has been given or their working was marked
  // correct; and after a check, the hint that covers their first wrong step.
  // None while a reply arrives.
  function hintButtons(entry, mode) {
    const k = kindOf(entry, mode);
    const chat = entry.card.section(mode)?.chat;
    if (!k.solution || solutionShown(k) || k.chatJob) { chat?.setNext([]); return; }
    const rung = k.rung || 1;
    const see = hintPointedTo(k);
    const solution = unlocked(k) && { label: "Show the full solution", run: () => showSolution(entry, mode) };
    const look = see && see <= rung && { label: `Look at Hint ${see} again`, run: () => showHint(entry, mode, see) };
    const fork = forkable(k) && { label: "Hints for my method", run: () => forkHints(entry, mode) };
    const next = rung < HINT_RUNGS && { label: `Next hint (${rung + 1} of ${HINT_RUNGS})`, run: () => askFollowUp(entry, mode, "Next hint, please.", { next: true }) };
    const items = [solution, fork, look, next].filter(Boolean);
    if (items.length) items[0] = { ...items[0], primary: true };
    chat?.setNext(items, fork ? FORK_NOTE : see > rung ? `Hint ${see} covers this step.` : "");
  }

  // Bring a hint given earlier back into view. Hint 1 is the answer itself.
  function showHint(entry, mode, n) {
    const section = entry.card.section(mode);
    if (!section) return;
    if (n === 1) { section.showAnswer(); return; }
    if (!section.chat.showReply(`Hint ${n}`)) section.chat.say(`Hint ${n} is no longer in this chat: it was cleared.`);
  }

  // ---- checking the reader's working (Hints) ------------------------------
  // Pictures of the reader's own working are marked against the hidden
  // solution by the provider's strongest model ("Think harder").

  const MAX_CHECK_PICTURES = 3;
  const CHECK_NOTE_PAID = "Marked by the strongest model: the most expensive request, and the slowest (often up to a minute).";
  const CHECK_NOTE_FREE = "Marked by the strongest model: the slowest (often up to a minute), and it uses more of your free allowance.";
  const CHECK_UNAVAILABLE = "Checking pictures of your working needs a provider whose strongest model reads pictures. Choose one in Settings.";

  // Whether checking can be offered with the provider in use, and the line shown under it.
  function checkState() {
    const provider = getProvider();
    const max = Math.min(MAX_CHECK_PICTURES, provider.reads?.pictures || MAX_CHECK_PICTURES);
    if (provider.deepImage === false) return { available: false, note: CHECK_UNAVAILABLE, max };
    return { available: true, note: provider.free ? CHECK_NOTE_FREE : CHECK_NOTE_PAID, max };
  }


  // One request, not a chat turn: the lines, the hidden solution and the
  // pictures, to the strongest model. Text typed in the box is not sent. The
  // pictures stay in the tray until the marking has arrived.
  async function checkWorking(entry, mode, pictures) {
    const { card, selection } = entry;
    const k = kindOf(entry, mode);
    if (!k.answer || !k.solution || k.chatJob || !pictures?.length) return;
    const section = card.section(mode);
    const view = section.chat;
    const provider = getProvider();
    const key = loadKey();
    const option = modelChoice();
    const deepModel = deepChoice() || { label: provider.deepLabel, model: provider.deepLabel, fallback: true };
    const count = pictures.length;
    const openSettings = { label: "Open Settings", run: () => settings.open() };
    const switchProvider = { label: "Choose another model or provider", run: () => settings.open("switch") };

    view.start("Check my working", jobs.size > 0, { typed: false, thumbs: pictures.map((p) => p.thumb) });
    if (provider.needsKey && !key) {
      view.giveUp(`To check your working, add your ${provider.free ? "free " : ""}${provider.name} key in Settings.`, { bad: true });
      view.setActions([openSettings]);
      return;
    }
    const state = checkState(); // the provider may have changed since the button was drawn
    if (!state.available) {
      view.giveUp(state.note, { bad: true });
      view.setActions([switchProvider]);
      return;
    }

    const ctrl = new AbortController();
    const job = { ctrl, entry, mode, undo: () => {} };
    let ticker = null;
    const settle = () => {
      if (k.chatJob !== job) return;
      k.chatJob = null;
      section.setActions(kindActions(entry, mode));
      hintButtons(entry, mode);
    };
    ctrl.signal.addEventListener("abort", () => {
      clearInterval(ticker);
      settle();
      view.giveUp("Stopped. Your pictures are still there to check again.");
    });
    k.chatJob = job;
    jobs.add(job);
    section.setActions(kindActions(entry, mode));
    hintButtons(entry, mode);
    const gone = () => ctrl.signal.aborted || !card.el.isConnected;
    let lastSent = null;
    const sentAction = () => (testing.showTiming() && lastSent
      ? [{ label: "What was sent", run: () => showRequest(view.sentArea(), lastSent) }]
      : []);

    // The wait in seconds, until the feedback starts: the strong model is slow.
    let started = performance.now();
    let firstAt = null;
    let heard = false; // anything has arrived: the working is being read out
    let asking = deepModel.model;
    let progress = ""; // reading a box over many pages first
    const tick = () => {
      if (gone() || firstAt !== null) return;
      if (progress) { view.loading(progress); return; }
      const waited = Math.round((performance.now() - started) / 1000);
      view.loading(`${heard ? "Reading your working" : "Checking your working"} with ${asking}: ${waited} s so far. This can take a minute or more`);
    };

    const release = await takeTurn();
    try {
      if (gone()) return;
      started = performance.now();
      tick();
      ticker = setInterval(tick, 1000);
      const { system, user, parts, stable, image, pageImage, images, sent } = await prepare(entry, mode, {
        deep: true, checking: count, solution: k.solution, signal: ctrl.signal,
        onProgress: (text) => { progress = text; tick(); },
      });
      if (gone()) return;
      progress = "";
      started = performance.now(); // timings leave out reading the pages
      tick();
      // The working goes last, after any picture of the problem.
      const working = pictures.map(({ mime, base64, width, height }) => ({ mime, base64, width, height }));
      const all = [...images, ...working];
      const shown = picturesSent({ image, pageImage, images });
      lastSent = {
        provider: provider.name,
        model: deepModel.label,
        summary: sent.join(" · "),
        system: system.replace(inTags(k.solution), inTags(HIDDEN_SOLUTION)),
        user,
        image: [shown, `your working: ${working.map((p) => `${p.width}×${p.height}`).join(", ")} JPEG`].filter(Boolean).join("; "),
      };
      // The same lines, solution and pictures are marked the same: the pictures are known by their digests.
      const region = !selection.box ? null : selection.parts?.length > 1 ? boxPlace(selection) : selection.region;
      const digests = await Promise.all(working.map((p) => textDigest(p.base64))).catch(() => null);
      const requestKey = digests && await textDigest(JSON.stringify({
        provider: provider.id, model: "check:" + deepModel.id, system, user, doc: ctx.doc.id, page: selection.firstPage, region, pictures: digests,
      })).catch(() => null);
      const saved = requestKey ? await savedAnswer(requestKey).catch(() => null) : null;
      if (gone()) return;

      let streamed = "";
      const onText = (delta) => {
        if (gone()) return;
        heard = true;
        streamed += delta;
        const parsed = readCheck(streamed, { arriving: true });
        if (parsed.waiting) { tick(); return; } // still the reading: "Reading your working"
        firstAt ??= performance.now();
        view.setText(parsed.feedback, parsed);
      };
      const send = (level, signal) =>
        provider.explain({ system, user, parts, stable, image, pageImage, images: all, key, deep: level, variant: option.id, deepVariant: deepModel.id, signal, onText })
          .catch(keepPartial(signal));
      const strong = saved ? null : await askStrong({
        provider, deepModel, signal: ctrl.signal, send, heard: () => heard,
        onFallback: () => { asking = provider.deepFallbackLabel; tick(); },
      });
      const result = saved || strong.result;
      const fellBack = !!strong?.fellBack;
      const waitMs = strong?.waitMs || 0;
      if (gone()) return;
      clearInterval(ticker);
      const parsed = readCheck(tidyReply(String(result?.text ?? "")));
      if (!parsed.feedback && !parsed.reading) throw new Error("the provider returned no text");
      const answer = [parsed.feedback, result.cutOff ? CHAT_CUT_OFF : ""].filter(Boolean).join("\n\n");
      const caption = checkCaption(parsed.verdict);
      const check = {
        verdict: parsed.verdict, route: parsed.route, hint: parsed.hint, reading: parsed.reading,
        pictures: count, thumbs: pictures.map((p) => p.thumb), ...(result.cutOff && { cutOff: true }),
      };
      const done = performance.now();
      k.chat = [...k.chat, { question: "Check my working", answer, caption, check, provider: provider.name, model: result.model }];
      settle();
      section.setStatus(statusOf(k));
      inviteAnswer(entry, mode);
      view.finish(answer, [
        fellBack ? `${deepModel.model} had not started after ${Math.round(waitMs / 1000)} seconds, so this was marked by ${provider.deepFallbackLabel}.` : "",
        result.cutOff ? "The marking was cut off before it finished. Press Check my working to try again." : "",
      ].filter(Boolean).join(" "), caption, check);
      if (!result.cutOff) view.clearPictures(); // kept to try again
      if (testing.showTiming()) {
        view.setTiming([
          ...(saved ? [`From saved answers (first asked ${shortDate(saved.savedAt)}); nothing was sent`] : []),
          `Feedback began ${seconds((firstAt ?? done) - started)}`,
          `full answer ${seconds(done - started)}`,
          provider.name,
          result.model ?? "model not reported",
          `verdict ${parsed.verdict || "missing"}`,
          `route ${parsed.route || "missing"}`,
          ...(parsed.hint ? [`see hint ${parsed.hint}`] : []),
          ...(result.cutOff ? ["cut off"] : []),
          ...(result.cache ? [result.cache] : []),
          ...sent,
        ].join(" · "));
      }
      view.setActions(sentAction());
      if (requestKey && !saved && !result.cutOff) {
        saveAnswer(requestKey, { text: result.text, model: result.model, thinking: result.thinking, provider: provider.id }).catch(() => {});
      }
      await persistNote(entry);
    } catch (err) {
      if (gone() || err?.name === "AbortError") return;
      settle();
      view.giveUp(
        (err instanceof CannotRead ? err.message : friendlyMessage(err, provider.name)) + " Your pictures are still there to check again.",
        { detail: err?.detail, bad: true },
      );
      view.setActions([
        ...(err?.kind === "key" ? [openSettings] : []),
        ...(suggestsSwitch(err) ? [switchProvider] : []),
        ...sentAction(),
      ]);
    } finally {
      clearInterval(ticker);
      jobs.delete(job);
      release();
    }
  }

  // ---- hints for the reader's own method (Hints) ---------------------------
  // A check found their method differs from the stored solution's but can still
  // work. A hidden solution is worked out along it, from their working as read
  // (not the pictures again), and the hints follow it from then on: the first
  // of them comes at once, in the same exchange.


  async function forkHints(entry, mode) {
    const { card, selection } = entry;
    const k = kindOf(entry, mode);
    const from = forkable(k);
    if (!k.answer || !k.solution || k.chatJob || !from) return;
    const section = card.section(mode);
    const view = section.chat;
    const provider = getProvider();
    const key = loadKey();
    const option = modelChoice();
    const deepModel = deepChoice() || { label: provider.deepLabel, model: provider.deepLabel, fallback: true };
    const openSettings = { label: "Open Settings", run: () => settings.open() };
    const switchProvider = { label: "Choose another model or provider", run: () => settings.open("switch") };
    const question = "Hints for my method";

    view.start(question, jobs.size > 0, { typed: false });
    if (provider.needsKey && !key) {
      view.giveUp(`To get hints for your method, add your ${provider.free ? "free " : ""}${provider.name} key in Settings.`, { bad: true });
      view.setActions([openSettings]);
      return;
    }

    const ctrl = new AbortController();
    const job = { ctrl, entry, mode, undo: () => {} };
    let ticker = null;
    const settle = () => {
      if (k.chatJob !== job) return;
      k.chatJob = null;
      section.setActions(kindActions(entry, mode));
      hintButtons(entry, mode);
    };
    ctrl.signal.addEventListener("abort", () => {
      clearInterval(ticker);
      settle();
      view.giveUp("Stopped. The hints are as they were.");
    });
    k.chatJob = job;
    jobs.add(job);
    section.setActions(kindActions(entry, mode));
    hintButtons(entry, mode);
    const gone = () => ctrl.signal.aborted || !card.el.isConnected;
    let lastSent = null;
    const sentAction = () => (testing.showTiming() && lastSent
      ? [{ label: "What was sent", run: () => showRequest(view.sentArea(), lastSent) }]
      : []);

    let started = performance.now();
    let heard = false;
    let asking = deepModel.model;
    let progress = "";
    const tick = () => {
      if (gone()) return;
      if (progress) { view.loading(progress); return; }
      const waited = Math.round((performance.now() - started) / 1000);
      view.loading(`Working out a solution along your method with ${asking}: ${waited} s so far. This can take a minute or more`);
    };

    let forked = false;
    const release = await takeTurn();
    try {
      if (gone()) return;
      started = performance.now();
      tick();
      ticker = setInterval(tick, 1000);
      const { system, user, parts, stable, image, pageImage, images, sent } = await prepare(entry, mode, {
        deep: true, forking: from.check.reading, solution: k.solution, signal: ctrl.signal,
        onProgress: (text) => { progress = text; tick(); },
      });
      if (gone()) return;
      progress = "";
      started = performance.now();
      tick();
      lastSent = {
        provider: provider.name,
        model: deepModel.label,
        summary: sent.join(" · "),
        system: system.replace(inTags(k.solution), inTags(HIDDEN_SOLUTION)),
        user,
        image: picturesSent({ image, pageImage, images }),
      };
      const region = !selection.box ? null : selection.parts?.length > 1 ? boxPlace(selection) : selection.region;
      const requestKey = await textDigest(JSON.stringify({
        provider: provider.id, model: "fork:" + deepModel.id, system, user, doc: ctx.doc.id, page: selection.firstPage, region,
      })).catch(() => null);
      const saved = requestKey ? await savedAnswer(requestKey).catch(() => null) : null;
      if (gone()) return;

      const send = (level, signal) =>
        provider.explain({ system, user, parts, stable, image, pageImage, images, key, deep: level, variant: option.id, deepVariant: deepModel.id, signal, onText: () => { heard = true; } })
          .catch(keepPartial(signal));
      const strong = saved ? null : await askStrong({
        provider, deepModel, signal: ctrl.signal, send, heard: () => heard,
        onFallback: () => { asking = provider.deepFallbackLabel; tick(); },
      });
      const result = saved || strong.result;
      if (gone()) return;
      clearInterval(ticker);
      const text = tidyReply(String(result?.text ?? ""));
      if (result.cutOff || !text.trim()) {
        throw new CannotRead("The solution along your method couldn't be finished, so the hints are as they were. Try again, or choose another model in Settings.");
      }
      const fork = readFork(text);
      const timingLine = (extra) => {
        if (!testing.showTiming()) return;
        view.setTiming([
          ...(saved ? [`From saved answers (first asked ${shortDate(saved.savedAt)}); nothing was sent`] : []),
          `solved in ${seconds(performance.now() - started)}`,
          provider.name,
          result.model ?? "model not reported",
          ...(strong?.fellBack ? [`fell back to ${provider.deepFallbackLabel}`] : []),
          extra,
          ...sent,
        ].join(" · "));
      };
      if (fork.noRoute) {
        // Not saved: a later fork looks afresh.
        k.chat = [...k.chat, { question, answer: NO_ROUTE_REPLY, noRoute: true, provider: provider.name, model: result.model }];
        settle();
        section.setStatus(statusOf(k));
        inviteAnswer(entry, mode);
        view.finish(NO_ROUTE_REPLY);
        timingLine("no route");
        view.setActions(sentAction());
        await persistNote(entry);
        return;
      }
      if (requestKey && !saved) {
        saveAnswer(requestKey, { text: result.text, model: result.model, thinking: result.thinking, provider: provider.id }).catch(() => {});
      }
      // The fork: the hints follow this solution now, from the stage their working reached.
      const at = k.chat.indexOf(from);
      k.chat = k.chat.map((x) => (x === from ? { ...x, check: { ...x.check, forked: true } } : x));
      k.branch = {
        original: k.branch?.original ?? k.solution,
        originalRung: k.branch?.originalRung ?? (k.rung || 1),
        stage: fork.stage || k.rung || 1,
        provider: provider.name,
        model: result.model || (strong?.fellBack ? provider.deepFallbackLabel : deepModel.model),
      };
      k.solution = fork.solution;
      k.rung = fork.stage || k.rung || 1;
      view.markFork(at);
      timingLine(`stage ${fork.stage || "missing"}`);
      forked = true;
      settle();
      await persistNote(entry); // kept even if the hint after it fails: Next hint then gives it
    } catch (err) {
      if (gone() || err?.name === "AbortError") return;
      settle();
      view.giveUp(err instanceof CannotRead ? err.message : friendlyMessage(err, provider.name), { detail: err?.detail, bad: true });
      view.setActions([
        ...(err?.kind === "key" ? [openSettings] : []),
        ...(suggestsSwitch(err) ? [switchProvider] : []),
        ...sentAction(),
      ]);
    } finally {
      clearInterval(ticker);
      jobs.delete(job);
      release();
    }
    // The first hint along their method, in the same exchange.
    if (forked && card.el.isConnected) askFollowUp(entry, mode, "Hints for my method.", { next: true, started: true });
  }

  // Hints, after the last rung: the hidden solution, shown in the chat as the
  // reply to the button or to what the reader typed. No request is sent.
  function showSolution(entry, mode, question = "Show me the full solution.") {
    const k = kindOf(entry, mode);
    if (!k.solution || solutionShown(k) || k.chatJob) return;
    // After Hints for my method, the solution is the one worked out along their method.
    k.chat = [...k.chat, { question, answer: k.solution, revealed: true, caption: "Full solution", provider: k.branch?.provider ?? k.provider, model: k.branch?.model ?? k.model }];
    const section = entry.card.section(mode);
    section.chat.show(k.chat);
    section.setStatus(statusOf(k));
    section.setActions(kindActions(entry, mode));
    inviteAnswer(entry, mode);
    persistNote(entry);
  }

  return { hintButtons, showHint, checkState, checkWorking, forkHints, showSolution };
}

// The "Think harder" model, or as it does, the provider's quicker model if the
// strong one has produced nothing after a set wait. send(level, signal) makes
// the request; heard() says whether anything has arrived.
// Returns { result, fellBack, waitMs }.
async function askStrong({ provider, deepModel, signal, send, heard, onFallback = () => {} }) {
  const waitMs = provider.deepFallbackAfterMs && deepModel.fallback ? (testing.deepWaitMs() ?? provider.deepFallbackAfterMs) : 0;
  let inner = new AbortController();
  const relay = () => inner.abort();
  signal.addEventListener("abort", relay);
  let switched = false;
  const timer = waitMs ? setTimeout(() => { if (!heard()) { switched = true; inner.abort(); } }, waitMs) : null;
  try {
    return { result: await send(true, inner.signal), fellBack: false, waitMs };
  } catch (err) {
    if (!switched || signal.aborted) throw err;
    onFallback();
    inner = new AbortController();
    return { result: await send("fallback", inner.signal), fellBack: true, waitMs };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", relay);
  }
}
