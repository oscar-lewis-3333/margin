// Reading the sample PDF without a key: a highlight in it is answered from the recorded explanations (sample.js), and
// three places to start are offered. Used only where a missing key would otherwise be all there is to say (ask(), in app.js).
import { getProvider } from "./providers/index.js";
import { loadKey, answerLanguage, readerLevel, teachingStyle } from "./settings.js";
import { DEFAULT_READER, STYLES, MODES, kindLabel } from "./prompt.js";
import { isSample, loadRecordings, placesFor, recordingOf, recordedAs, recordedNote, selectionOf } from "./sample.js";
import { kindOf } from "./notemodel.js";
import { tidyReply } from "./math.js";
import { narrow } from "./sidebar.js";

const ALWAYS = "intuition"; // recorded for every place
const STARTS = [
  { place: "average", mode: "intuition", label: "The main idea" },
  { place: "bump", mode: "define", label: "What a bump is" },
  { place: "proof22", mode: "why", label: "Why the average is smooth" },
];
const SLOW_MS = 300;   // the recordings are normally here already: only a longer wait is mentioned
const LATE_MS = 10000; // after which the card stops waiting for them
const FLASH_MS = 1300; // while the lines are marked on the page

export function createSampleGuide(ctx) {
  // From app.js. The open document is read when needed (ctx.doc), as another PDF can be opened at any time.
  const { entries, sidebar, viewer, forgotten, hasAnswer, keyActions, noteActions, kindActions, addKind, removeKind, startNote, discardNote, showAnswer, persistNote } = ctx;
  const $ = (id) => document.getElementById(id);
  let recordings = null;    // sampleanswers.js, once it is here
  // note -> { mode, k, again, message, buttons, keyed }: the kind under which it offers a choice, or says that there is
  // nothing. message() and buttons() draw that; keyed: it says instead that there is a key now.
  const offers = new Map();

  const noKey = () => !!getProvider().needsKey && !loadKey();
  const byRecordings = () => isSample(ctx.doc.id) && noKey();
  const gone = (entry) => entry.removed || forgotten(entry);
  // Still as it was offered: not taken out, answered, being asked, or failed since.
  const stands = (entry, { mode, k }) => !gone(entry) && entry.kinds[mode] === k && !k.answer && !k.busy && !k.failure;

  // The label under a recorded answer. Settings have no say in one, so a reader who has changed them is told.
  const changed = () => !!answerLanguage() && !/^english$/i.test(answerLanguage())
    || readerLevel() !== DEFAULT_READER || teachingStyle().id !== STYLES[0].id;
  const label = (k) => (k.recorded ? recordedNote(k.recorded, { settings: changed() }) : "");

  // Which kinds a note can be given: all of them, or without a key the ones recorded for its lines.
  function offered(entry, kinds) {
    if (!recordings || !byRecordings()) return kinds;
    const { place } = placesFor(entry.selection, recordings.PLACES);
    return kinds.filter((m) => place?.answers[m.id]);
  }

  // Answers from the recordings. False if there are none to be had, so that the missing key is reported.
  // again(): asks once more, just as it was asked now.
  async function answer(entry, mode, again) {
    if (!isSample(entry.doc.id)) return false;
    const section = entry.card.section(mode);
    const k = kindOf(entry, mode);
    if (!recordings) {
      k.busy = true;
      const slow = setTimeout(() => { section.setState("busy"); section.loading("Fetching the explanation"); }, SLOW_MS);
      const got = await Promise.race([loadRecordings(), new Promise((resolve) => { setTimeout(resolve, LATE_MS, null); })]);
      recordings ||= got;
      clearTimeout(slow);
      k.busy = false;
      if (gone(entry) || entry.kinds[mode] !== k) return true;
      if (!recordings && noKey()) return false;
      if (!recordings) { again(); return true; } // a key was added while it waited
      drawStarts();
    }
    const { place, under } = placesFor(entry.selection, recordings.PLACES);
    const recording = recordingOf(place, mode);
    if (recording) { show(entry, mode, place, recording); return true; }
    const say = (text, choices) => {
      const message = () => section.setMessage(text, "", { calm: true });
      const buttons = () => section.setActions([...choices, ...keyActions(() => { if (!gone(entry)) again(); })]);
      offers.set(entry, { mode, k, again, message, buttons, keyed: false });
      message();
      section.setStatus("");
      section.setState("empty");
      buttons();
    };
    if (place) {
      say(`“${kindLabel(mode)}” needs a live answer, and for that you need a key. These explanations are ready now:`,
        MODES.filter((m) => place.answers[m.id]).map((m) => ({ label: m.label, run: () => {
          offers.delete(entry);
          removeKind(entry, mode);
          addKind(entry, m.id);
          if (!gone(entry)) entry.card.section(m.id).focus(); // the button pressed has gone
        } })));
    } else if (under.length) {
      say("This covers several ideas. Choose one:",
        under.map((p) => ({ label: recordingOf(p, ALWAYS).title, run: () => { leave(entry); startAt(p, mode); } })));
    } else if (entry.selection.text) say("There is no explanation ready for this line. Try another sentence, or start with one of these:", starts(() => leave(entry)));
    else say("Nothing was recorded for this spot. Highlight a sentence, or draw a box round an equation or the figure.", []);
    return true;
  }

  function show(entry, mode, place, { title, body }) {
    const requestKey = `sample:${place.id}:${mode}`;
    // Asked for before: that note is shown, as for any answer. Not if the reader has written on this one.
    if (!entry.note && !entry.own && !entry.card.ownText() && !hasAnswer(entry)) {
      const twin = [...entries.values()].find((e) => e !== entry && e.kinds[mode]?.recorded && e.kinds[mode].requestKey === requestKey);
      if (twin) {
        if (entry.title) { // the name they typed here goes with them
          const was = twin.title;
          const name = (text) => { twin.title = text; twin.card.setTitle(text); persistNote(twin); };
          name(entry.title);
          if (was && was !== title) sidebar.notice(`Renamed “${was}” to “${entry.title}”.`, { label: "Undo", run: () => { if (!gone(twin)) name(was); } });
        }
        discardNote(entry);
        twin.card.reveal();
        twin.card.section(mode).open();
        return;
      }
    }
    if (!entry.title) { entry.title = title; entry.card.setTitle(title); }
    const k = kindOf(entry, mode);
    Object.assign(k, { answer: tidyReply(body), recorded: recordedAs(place, entry.selection, recordings), provider: "", model: "", requestKey, take: (k.take || 0) + 1 });
    showAnswer(entry, mode);
    persistNote(entry);
  }

  // Done with a card that offered something. It goes, unless there is more on it: the reader's own words, a name they
  // gave it, or another explanation, here or on its way.
  function leave(entry) {
    const offer = offers.get(entry);
    offers.delete(entry);
    if (!offer || !stands(entry, offer)) return;
    if (!entry.note && !entry.own && !entry.title && !entry.card.ownText() && !Object.values(entry.kinds).some((k) => k.answer || k.busy)) {
      discardNote(entry);
      return;
    }
    removeKind(entry, offer.mode);
    if (entry.title) persistNote(entry); // it may have been given before there was a note to save it in
  }

  // Highlights a place for the reader.
  async function startAt(place, mode) {
    hideTip();
    const mine = ctx.doc;
    const selection = selectionOf(place);
    viewer.showPassage(selection.anchor);
    // On a small screen the panel lies over the page, so the lines are seen first.
    if (narrow() && !sidebar.isOpen()) await new Promise((resolve) => { setTimeout(resolve, FLASH_MS); });
    if (ctx.doc !== mine) return;
    const entry = startNote(selection, place.answers[mode] ? mode : ALWAYS);
    if (!gone(entry)) entry.card.focus(); // the button pressed has gone
  }
  // STARTS, as buttons. first(): done before.
  const starts = (first = () => {}) => STARTS.map(({ place, mode, label: text }) =>
    ({ label: text, run: () => { first(); startAt(recordings.PLACES.find((p) => p.id === place), mode); } }));

  // ---- places to start: in the empty panel, and on a small screen, where that is closed, over the page ----
  const hideTip = () => { $("sampleTip").hidden = true; };
  function fillStarts(row) {
    if (row.childElementCount) return;
    row.replaceChildren(...starts().map(({ label: text, run }) => {
      const button = Object.assign(document.createElement("button"), { type: "button", className: "btn small", textContent: text });
      button.addEventListener("click", run);
      return button;
    }));
  }
  function drawStarts() {
    const on = !!recordings && byRecordings();
    $("emptyHint").hidden = on;
    $("sampleStarts").hidden = !on;
    if (on) for (const id of ["sampleStarts", "sampleTip"]) fillStarts($(id).querySelector(".starts"));
    else hideTip();
  }
  $("sampleTipClose").addEventListener("click", hideTip);
  $("sidebarToggle").addEventListener("click", hideTip);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });

  // A PDF has been opened. restored: resolves with how many notes it has.
  async function opened(restored) {
    offers.clear();
    drawStarts();
    const mine = ctx.doc;
    if (!isSample(mine.id)) return;
    const [got, notes] = await Promise.all([loadRecordings(), restored]);
    if (ctx.doc !== mine) return;
    recordings = got;
    refresh(); // the notes were drawn before it was known what is ready for them
    if (recordings && byRecordings() && !notes && !offers.size && narrow() && !sidebar.isOpen()) $("sampleTip").hidden = false;
  }

  // A key was added or removed, or a setting changed: what the cards say and offer follows.
  function refresh() {
    const at = document.activeElement; // it may be on a button that is drawn again
    const row = at?.closest(".card-actions");
    drawStarts();
    for (const entry of entries.values()) {
      if (gone(entry)) continue;
      entry.card.setActions(noteActions(entry));
      for (const [mode, k] of Object.entries(entry.kinds)) {
        if (!k.recorded || k.busy) continue;
        const section = entry.card.section(mode);
        section.setOrigin(label(k)); // only that: the answer itself would be read out again
        section.setActions(kindActions(entry, mode));
      }
    }
    for (const [entry, offer] of [...offers]) {
      if (!stands(entry, offer)) { offers.delete(entry); continue; }
      entry.card.setActions(noteActions(entry));
      // What is said is drawn only when it changes, or it is read out again.
      if (noKey()) {
        if (offer.keyed) offer.message(); // the key has gone since
        offer.keyed = false;
        offer.buttons(); // they go by the provider chosen
        continue;
      }
      const section = entry.card.section(offer.mode);
      if (!offer.keyed) section.setMessage("You have a key now, so this can be explained live.", "", { calm: true });
      offer.keyed = true;
      section.setActions([{ label: "Get a live answer", primary: true, run: () => { offers.delete(entry); offer.again(); } }]);
    }
    if (!row || at.isConnected) return;
    const buttons = [...row.querySelectorAll("button")];
    (buttons.find((b) => b.textContent === at.textContent) || buttons[0])?.focus({ preventScroll: true });
  }

  return {
    noKey, label, offered, answer, opened, refresh, hideTip,
    // A note is being made: an earlier one that had nothing to show gives way to it.
    makeWay() {
      hideTip();
      for (const entry of [...offers.keys()]) leave(entry);
    },
  };
}
