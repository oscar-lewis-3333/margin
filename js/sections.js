// Splits pages into sections for whole-PDF flashcards, one request each.

// pages: the page numbers to cover, in order. textOf(n): a page's text. headings: [{ title, page }].
// A section is at most maxPages pages and maxChars characters (one page over that goes alone, and is
// read in parts). It ends early before a page with a heading, once it has two pages.
export function planSections({ pages, textOf, headings = [], maxPages = 4, maxChars = Infinity }) {
  const chunks = [];
  let chunk = [];
  let chars = 0;
  for (const page of pages) {
    const length = textOf(page).length;
    const full = chunk.length && (
      page !== chunk[chunk.length - 1] + 1 || chunk.length >= maxPages || chars + length > maxChars ||
      (chunk.length >= 2 && headings.some((h) => h.page === page)));
    if (full) {
      chunks.push(chunk);
      chunk = [];
      chars = 0;
    }
    chunk.push(page);
    chars += length;
  }
  if (chunk.length) chunks.push(chunk);
  return chunks.map((list) => ({ pages: list, first: list[0], last: list[list.length - 1], title: titleOf(list, headings) }));
}

function titleOf(pages, headings) {
  const own = headings.find((h) => pages.includes(h.page));
  if (own) return own.title.slice(0, 80);
  const before = headings.filter((h) => h.page < pages[0]).pop();
  if (before) return `${before.title.slice(0, 68)} (continued)`;
  return pages.length > 1 ? `Cards: pages ${pages[0]}–${pages[pages.length - 1]}` : `Cards: page ${pages[0]}`;
}
