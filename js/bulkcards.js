// Flashcards for a whole PDF, or a range of its pages: the pop-up that says what it will take, then
// one section at a time. Each section becomes a note of its own, so a run that stops keeps what it
// made, and running it again does only the pages still without cards.
import { planSections } from "./sections.js";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ctx: docText(), limits() -> { maxPages, maxChars, canSee, provider }, covered() -> Set of pages that
// have cards, make(section, say) -> { cards } | { failed: sentence } | { gone: true }, finished(), stop().
export function createBulkCards(ctx) {
  const $ = (id) => document.getElementById(id);
  const open = $("bulkBtn");
  const dialog = $("bulkDialog");
  const from = $("bulkFrom");
  const to = $("bulkTo");
  const all = $("bulkAll");
  const summary = $("bulkSummary");
  const go = $("bulkGo");
  const status = $("bulkStatus");
  const statusText = $("bulkText");
  const stopButton = $("bulkStop");
  let plan = [];
  let run = null; // the run in progress: { stopped }

  function replan() {
    const text = ctx.docText();
    const { maxPages, maxChars, canSee, provider } = ctx.limits();
    const first = Math.max(1, Math.round(Number(from.value)) || 1);
    const last = Math.min(text.total, Math.round(Number(to.value)) || text.total);
    const done = ctx.covered();
    const textOf = (n) => text.slice(text.pageStart(n), text.pageEnd(n)).trim();
    let have = 0;
    let unreadable = 0;
    const pages = [];
    for (let n = first; n <= last; n++) {
      if (done.has(n)) have++;
      else if (!canSee && !textOf(n)) unreadable++;
      else pages.push(n);
    }
    plan = planSections({ pages, textOf, headings: text.headings(), maxPages, maxChars });
    summary.textContent = [
      plan.length ? `About ${plural(plan.length, "request")} to ${provider}.`
        : last < first ? "The first page is after the last one." : "There is nothing to make cards from in these pages.",
      have ? `${plural(have, "page")} already ${have === 1 ? "has" : "have"} cards and will be skipped.` : "",
      unreadable ? `${plural(unreadable, "page")} with no text will be skipped: this model cannot read pictures.` : "",
    ].filter(Boolean).join(" ");
    go.disabled = !plan.length;
  }

  open.addEventListener("click", async () => {
    const text = ctx.docText();
    if (!text) return;
    from.value = "1";
    to.value = String(text.total);
    from.max = to.max = String(text.total);
    all.checked = true;
    from.disabled = to.disabled = true;
    go.disabled = true;
    summary.textContent = "Reading the PDF…";
    dialog.showModal();
    await text.whenAll;
    if (dialog.open && ctx.docText() === text) replan();
  });
  for (const box of [from, to]) box.addEventListener("input", () => { if (!summary.textContent.startsWith("Reading")) replan(); });
  all.addEventListener("change", () => {
    const text = ctx.docText();
    from.disabled = to.disabled = all.checked;
    if (all.checked) { from.value = "1"; to.value = String(text.total); }
    if (!summary.textContent.startsWith("Reading")) replan();
  });
  $("bulkCancel").addEventListener("click", () => dialog.close());
  go.addEventListener("click", () => {
    dialog.close();
    start(plan);
  });

  function say(text, running) {
    statusText.textContent = text;
    stopButton.textContent = running ? "Stop" : "Close";
    status.hidden = !text;
  }

  const pagesOf = (s) => (s.last > s.first ? `${s.first}–${s.last}` : `${s.first}`);

  async function start(sections) {
    const mine = (run = { stopped: false });
    open.disabled = true;
    let cards = 0;
    let done = 0;
    let why = "";
    const missed = []; // sections that did not work, each tried twice
    let inARow = 0;
    for (const [i, section] of sections.entries()) {
      if (mine.stopped) break;
      // The line counts the seconds, so a slow section does not look like a stuck one.
      let doing = "";
      const since = Date.now();
      const show = () => say(`Making flashcards: section ${i + 1} of ${sections.length} (pages ${pagesOf(section)}) · ` +
        `${plural(cards, "card")} so far · ${Math.round((Date.now() - since) / 1000)} s${doing ? `. ${doing}` : ""}`, true);
      const tick = setInterval(() => { if (run === mine) show(); }, 1000);
      const note = (text) => { doing = text; if (run === mine) show(); };
      show();
      let result = await ctx.make(section, note);
      if (result.failed && !mine.stopped && run === mine) {
        note("That did not work. Trying once more");
        result = await ctx.make(section, note);
      }
      clearInterval(tick);
      if (run !== mine) return; // another PDF was opened
      if (result.gone) { reset(); return; } // "Delete all"
      if (result.failed) {
        if (mine.stopped) break;
        missed.push(section);
        why = result.failed;
        if (++inARow === 2) break; // two sections running: the rest would fail too
        continue;
      }
      inARow = 0;
      cards += result.cards;
      done++;
    }
    run = null;
    open.disabled = false;
    if (cards) ctx.finished(); // on to the new cards
    if (done === sections.length) {
      say(cards ? `Done: ${plural(cards, "card")} from ${plural(done, "section")}. They are in Review.`
        : "No cards: the model found nothing to ask about in these pages.", false);
      return;
    }
    say([
      `Made cards for ${done} of ${plural(sections.length, "section")} · ${plural(cards, "card")}.`,
      missed.length ? `Did not work: pages ${missed.map(pagesOf).join(", ")}. ${why}` : "",
      "Press More › Make flashcards again to do the rest.",
    ].filter(Boolean).join(" "), false);
  }

  stopButton.addEventListener("click", () => {
    if (!run) { say("", false); return; }
    run.stopped = true;
    ctx.stop();
  });

  // Another PDF: the run for the old one is over.
  function reset() {
    run = null;
    open.disabled = false;
    if (dialog.open) dialog.close();
    say("", false);
  }
  return { reset };
}
