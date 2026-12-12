// Chooses how much of the document goes with the lines being explained.

// About 20,000 tokens. Google's free tier does not publish a tokens-per-minute
// figure for these models, so this stays far below the model's own limit
// (about one million tokens) to keep answers fast and leave room for several
// explanations a minute. Longer documents send the current section instead.
export const CONTEXT_BUDGET_CHARS = 80000;
const NEARBY_CHARS = 12000; // least amount of nearby text sent from a long document

// scope: "auto" (normal), "page" (only the page being read) or "off" (nothing).
// wholePage: the lines have no text position (a drawn box), so the page is sent whole.
// Returns { earlier, cited, kind, long }:
//   kind  "full"     everything before the lines
//         "section"  the current section up to the lines
//         "nearby"   the text just before the lines (no usable section heading)
//         "page" / "none"  the test settings
export async function buildContext(doc, { page, linesText, wholePage = false, scope = "auto", budget = CONTEXT_BUDGET_CHARS }) {
  if (scope === "off" || !doc) return { earlier: "", cited: [], kind: "none", long: false };
  await doc.ensureThrough(page);

  let end = wholePage ? -1 : doc.locate(page, linesText);
  if (end < 0) end = doc.pageEnd(page);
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

  return {
    earlier: doc.slice(start, end).trim(),
    cited: doc.cited(linesText),
    kind,
    long: kind === "section" || kind === "nearby",
  };
}
