// Chooses how much of the document goes with the lines being explained.

// About 20,000 tokens. Google's free tier does not publish a tokens-per-minute
// figure for these models, so this stays far below the model's own limit
// (about one million tokens) to keep answers fast and leave room for several
// explanations a minute. Longer documents send the current section instead.
// Providers with tighter limits set a smaller figure per model.
export const CONTEXT_BUDGET_CHARS = 80000;
const NEARBY_CHARS = 12000; // least amount of nearby text sent from a long document
const AFTER_CHARS = 2500;   // text after a drawn box: captions, and what a sketch illustrates

// A highlight keeps the joined letters of the PDF's font ("fi" as one character), which PDF.js takes apart in the text it reads.
const plain = (text) => (text || "").replace(/[\u00b5\u2126\ufb00-\ufb06]/g, (c) => c.normalize("NFKC"));

// scope: "auto" (normal), "page" (only the page being read) or "off" (nothing).
// yTop: how far down the page the lines (or the drawn box) start, 0 to 1.
// boxed: a drawn box, which is placed by position only.
// mentions: more text whose cited results are wanted (the questions in a chat).
// yBottom: where a drawn box ends, 0 to 1; the text below it on the page is
// sent as `after`, since a figure's caption and discussion usually follow it.
// Returns { earlier, pieces, after, cited, kind, long, found }:
//   kind    "full"     everything before the lines
//           "section"  the current section up to the lines
//           "nearby"   the text just before the lines (no usable section heading)
//           "page" / "none"  the test settings
//   pieces  the earlier text cut at page breaks (only for "full"), so that
//           providers that cache can reuse the pages already sent
//   found   how the lines were placed in the text: "text", "position", or
//           "none" (then the whole page is sent, which includes text after them)
// xFrom, xTo: where the lines or box sit across the page, 0 to 1, so that in
// two columns they are placed in their own column.
export async function buildContext(doc, { page, linesText, yTop, yBottom, xFrom, xTo, boxed = false, mentions = "", scope = "auto", budget = CONTEXT_BUDGET_CHARS }) {
  const nothing = { earlier: "", pieces: [], after: "", cited: [], kind: "none", long: false, found: "none" };
  if (scope === "off" || !doc) return nothing;
  await doc.ensureThrough(page);
  linesText = plain(linesText);
  mentions = plain(mentions);
  const xs = typeof xFrom === "number" && typeof xTo === "number" ? { from: xFrom, to: xTo } : null;

  let place = boxed
    ? { offset: doc.offsetAtY(page, yTop, xs), how: "position" }
    : doc.locate(page, linesText, yTop, xs);
  if (place.offset < 0) place = { offset: doc.pageEnd(page), how: "none" };
  const end = place.offset;
  let start = 0;
  let kind = "full";

  if (scope === "page") {
    start = doc.pageStart(page);
    kind = "page";
  } else if (end > budget) {
    const heading = doc.headingBefore(end);
    const nearest = end - Math.min(NEARBY_CHARS, budget);
    start = Math.max(Math.min(heading ? heading.offset : nearest, nearest), end - budget, 0);
    kind = heading && start === heading.offset ? "section" : "nearby";
  }

  // Cut at page breaks when sending from the very start of the document.
  const cuts = [start];
  if (kind === "full") {
    for (let n = 2; n <= page; n++) if (doc.pageStart(n) > start && doc.pageStart(n) < end) cuts.push(doc.pageStart(n));
  }
  cuts.push(end);
  const pieces = [];
  for (let i = 0; i + 1 < cuts.length; i++) pieces.push(doc.slice(cuts[i], cuts[i + 1]));
  if (pieces.length) {
    pieces[0] = pieces[0].trimStart();
    pieces[pieces.length - 1] = pieces[pieces.length - 1].trimEnd();
  }

  // Text below a drawn box on the same page (not needed when the whole page
  // was sent because the box could not be placed).
  let after = "";
  if (boxed && place.how !== "none" && typeof yBottom === "number") {
    const from = doc.offsetAtY(page, yBottom, xs);
    if (from >= 0) after = doc.slice(from, Math.min(doc.pageEnd(page), from + AFTER_CHARS)).trim();
  }

  // The lines' own text, whose statements are not sent back as cited: up to
  // where they end, so a result starting just after them still is.
  let own = null;
  if (place.how !== "none") {
    const to = boxed
      ? (typeof yBottom === "number" ? doc.offsetAtY(page, yBottom, xs) : -1)
      : doc.locateEnd(end, linesText);
    own = { from: end, to: to >= end ? to : end + Math.ceil(linesText.length * 1.2) };
  }
  return {
    earlier: pieces.join(""),
    pieces,
    after,
    cited: doc.cited(mentions ? linesText + "\n" + mentions : linesText, own, Math.max(1200, Math.floor(budget / 2)), end),
    kind,
    long: kind === "section" || kind === "nearby",
    found: place.how,
  };
}
