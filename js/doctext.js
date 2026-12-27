// The document's text, read page by page in the background after a PDF opens,
// plus an index of section headings, numbered results (Theorem 3.2, Lemma 4 ...)
// and numbered equations, so an explanation can be given the earlier material
// and the exact statement of anything the lines refer to.

const RESULT_WORDS =
  "Theorem|Lemma|Proposition|Corollary|Definition|Claim|Remark|Example|Assumption|" +
  "Conjecture|Axiom|Algorithm|Fact|Observation|Property|Exercise|Problem";
const NUMBER = "(?:[A-Z]\\.)?\\d+(?:\\.\\d+)*";
// A line that starts a numbered result: "Theorem 3.2", "Lemma 4.", "Definition A.1 (Name)".
// Not a sentence about one ("Theorem 3.2 is our main result", "Lemma 4 and 5
// give", "Theorem 1, which"), nor the tail of one ("Theorem 1) and"): a comma,
// a closing bracket or a lowercase word after the number.
const RESULT_START = new RegExp(`^(${RESULT_WORDS})\\s+(${NUMBER})(?![\\w.]*\\d)(?!\\s*[,;)\\]]|\\s+[a-z])`);
// The end of a line whose sentence runs on: a result named at the start of the
// next line ("... follows from / Theorem 4.1. We then") is not its statement.
const RUNS_ON = /(?:^|[\s(\[])(?:the|by|from|of|in|to|and|or|with|see|via|use|using|apply|applying|prove|proves|proving|implies|cf\.?)$|[(\[]$/i;
// A numbered section heading ("3.1 Scaled Dot-Product Attention") or a named one.
const HEADING = /^(\d{1,2}(?:\.\d{1,2}){0,3}\.?|Chapter\s+\d+\.?|Appendix\s+[A-Z]\.?)\s+([A-Z].{1,90})$/;
const NAMED_HEADING = /^(Abstract|Introduction|Preliminaries|Background|Conclusions?|References|Bibliography|Acknowledge?ments?|Appendix)$/i;
// A displayed equation's number at the end of its line: "... (3.2)".
const EQUATION_END = /\s\((\d{1,3}(?:\.\d{1,3})*[a-z]?)\)\s*$/;
// What stands before "(3.2)" when a sentence names the equation and ends its
// line there: "... we state as inequality (3.2)", "from x = y and (3.2)",
// "(3.1), (3.2)", "Lemma 4 (3.2)".
const NAMES_EQUATION = new RegExp(
  "(?:^|[\\s(\\[])(?:the|by|from|of|in|into|to|and|or|with|see|via|use|uses|using|apply|applying|recall|satisfies|satisfy|implies|gives|yields|" +
  "combining|substituting|eqs?\\.?|equations?|inequalit(?:y|ies)|estimates?|formulas?|formulae|identit(?:y|ies)|relations?|conditions?|" +
  "bounds?|expressions?|systems?|problems?)$|(?:^|[\\s(\\[,;])\\(\\d[\\d.]*[a-z]?\\)\\s*[,;\u2013-]?$|" + // not "F(0)"
  `(?:${RESULT_WORDS})\\s+${NUMBER}$`, "i");
// Ends in an ordinary word and has no sign of maths: more likely a sentence, but
// possibly a numbered condition ("f is continuous (3)").
const WORDY = (before) => /[A-Za-z]{2,}[,.;:]?$/.test(before) && !/[=<>\u2190-\u22ff]/.test(before);
// A heading's title starts with a real word ("Notation", "A Furstenberg tower"),
// which rules out formula fragments that happen to follow a digit.
const TITLE_START = /^(A|[A-Z][a-z]+|[A-Z]{2,})(\s|$|-|:)/;

// How the lines may refer to a result: "Theorem 3.2", "Lemmas 2 and 3", "Thm. 4", "Prop 1.2".
const REFERENCE = new RegExp(
  "\\b(Theorems?|Thms?\\.?|Lemmas?|Lems?\\.?|Propositions?|Props?\\.?|Corollar(?:y|ies)|Cors?\\.?|" +
  "Definitions?|Defs?\\.?|Claims?|Remarks?|Examples?|Assumptions?|Conjectures?|Axioms?|" +
  "Algorithms?|Facts?|Observations?|Propert(?:y|ies)|Exercises?|Problems?)\\s+" +
  `(${NUMBER}(?:\\s*(?:,\\s*and|,|and|&)\\s*${NUMBER})*)`, "gi");
const EQUATION_REF = /\b(?:Eqs?\.?|Equations?)\s*\(?(\d{1,3}(?:\.\d{1,3})*[a-z]?)\)?|(?:^|\s)\((\d{1,3}(?:\.\d{1,3})*[a-z]?)\)/gi;

// Another work's result: "[12, Theorem 3.2]" (what stands before the name) or
// "Theorem 3.2 of [12]", "Theorem 3.2(ii) in Smith and Jones [12]" (what stands
// after it). A label starts with a capital or a number, not 0: "[0, 1]" is an interval.
const LABEL = "\\[\\s*(?!0\\b)(?:\\d{1,3}|\\p{Lu}[\\p{L}\\d+*.'\u2019-]*)";
const IN_CITATION = new RegExp(`${LABEL}\\s*[,;:][^\\[\\]()]*$`, "u");
const OF_CITATION = new RegExp(
  `^(?:\\s*\\([a-z\\d]{1,4}\\))*\\s+(?:of|in|from)\\s+(?:(?:\\p{Lu}[\\p{L}.'\u2019-]*|and|et|al\\.|&),?\\s+){0,6}${LABEL}\\s*[\\],;:]`, "u");
const elsewhere = (text, m) =>
  IN_CITATION.test(text.slice(0, m.index + m[0].search(/\S/))) || OF_CITATION.test(text.slice(m.index + m[0].length));

const LIST_POINT = /^(\d{1,2})\.\s+\S/; // "2. Every open cover ..."
const POINT_LINES = 8; // most lines from one point of a list to the next
const MAX_RESULT_CHARS = 1200;
const MAX_RESULT_LINES = 25;
const squash = (s) => s.replace(/\s+/g, " ").trim();

function resultKind(word) {
  const w = word.toLowerCase().replace(/\.$/, "");
  if (w.startsWith("propert")) return "property";
  if (w.startsWith("thm") || w.startsWith("theorem")) return "theorem";
  if (w.startsWith("lem")) return "lemma";
  if (w.startsWith("prop")) return "proposition";
  if (w.startsWith("cor")) return "corollary";
  if (w.startsWith("def")) return "definition";
  return w.replace(/s$/, "");
}
const capital = (s) => s[0].toUpperCase() + s.slice(1);

// viewer must offer pageCount() and getPageLines(n) -> [{ text, h }].
export function createDocText(viewer) {
  const total = viewer.pageCount();
  const pageOffsets = [0, 0]; // pageOffsets[n] = where page n starts in `full`
  const lines = [];           // every line: { text, page, offset }
  const headings = [];        // { title, offset, page }
  // Every place a number is given, as numbering may start again in each chapter.
  const results = new Map();  // "theorem 3.2" -> indexes into lines
  const equations = new Map(); // "3.2" -> indexes into lines
  const wordy = new Map();     // the same, for lines that may only be sentences (see WORDY)
  const starts = new Set();    // the lines where a result's statement starts
  const note = (map, key, index) => { if (map.has(key)) map.get(key).push(index); else map.set(key, [index]); };
  let before = "";       // the last line that was not blank
  let statement = -1;    // the line where the statement being read starts, -1 once it has ended
  let list = null;       // the numbered list being read: { next: its next number, at: the last one's line }
  let full = "";
  let loaded = 0;
  let stopped = false;
  let waiters = [];

  function addPage(n, pageLines) {
    const heights = pageLines.map((l) => l.h).filter((h) => h > 0).sort((a, b) => a - b);
    const bodyHeight = heights[Math.floor(heights.length / 2)] || 0;
    pageOffsets[n] = full.length;
    for (const line of pageLines) {
      const text = line.text.trim();
      const offset = full.length;
      const index = lines.length;
      lines.push({ text, page: n, offset, y: line.y, x0: line.x0, x1: line.x1 });
      full += line.text + "\n";
      if (!text) continue;

      const result = !RUNS_ON.test(before) && text.match(RESULT_START);
      if (result) {
        note(results, result[1].toLowerCase() + " " + result[2], index);
        starts.add(index);
      }
      if (result || /^Proof\b/.test(text)) {
        statement = result ? index : -1;
        list = null;
      }
      const equation = text.length < 160 && text.match(EQUATION_END);
      const shown = equation && text.slice(0, equation.index).trim();
      if (equation && !NAMES_EQUATION.test(shown)) note(WORDY(shown) ? wordy : equations, equation[1], index);

      // A point of a numbered list, which looks like a section heading: the list
      // starts at 1 inside a statement or after a colon, and runs on from there.
      const point = line.h <= bodyHeight * 1.05 && text.match(LIST_POINT);
      const listed = point && (Number(point[1]) === 1
        ? (statement >= 0 && index - statement < MAX_RESULT_LINES) || before.endsWith(":")
        : list?.next === Number(point[1]) && index - list.at <= POINT_LINES);
      if (listed) list = { next: Number(point[1]) + 1, at: index };
      before = text;

      const heading = text.match(HEADING);
      const looksLikeHeading =
        NAMED_HEADING.test(text) ||
        (heading && TITLE_START.test(heading[2]) && text.length < 100 && !/[.,;:]$/.test(text) && !/\.{3}|\. \. /.test(text) &&
          text.split(" ").length <= 14 && line.h >= bodyHeight * 0.98);
      if (looksLikeHeading && !listed) {
        headings.push({ title: text, offset, page: n });
        statement = -1;
        list = null;
      }
    }
    pageOffsets[n + 1] = full.length;
    loaded = n;
  }

  const release = () => {
    for (const w of waiters) w.resolve();
    waiters = [];
  };
  // Read every page in order, without blocking the page. A page whose text
  // cannot be read counts as empty: a request waiting on later pages must
  // never wait for ever, since requests run one at a time.
  const whenAll = (async () => {
    for (let n = 1; n <= total && !stopped; n++) {
      let pageLines = [];
      try { pageLines = await viewer.getPageLines(n); } catch { /* damaged page, or the document was closed */ }
      if (stopped) break;
      addPage(n, pageLines);
      waiters = waiters.filter((w) => (w.page <= loaded ? (w.resolve(), false) : true));
    }
    release();
  })();

  function ensureThrough(page) {
    const want = Math.min(page, total);
    if (loaded >= want || stopped) return Promise.resolve();
    return new Promise((resolve) => waiters.push({ page: want, resolve }));
  }

  // Where a point part-way down a page falls in the text: the start of the
  // first line whose baseline is below it. yTop is a fraction of the page
  // height (0 top, 1 bottom). Returns -1 if the page has no usable positions.
  // xs: { from, to }, the column of what is being placed, as fractions of the
  // page width. Text runs down one column and then the next, so only lines
  // in that column (or across it) count. Below the column's last line,
  // reading goes on with whatever line follows it (the next column).
  function offsetAtY(page, yTop, xs = null) {
    if (typeof yTop !== "number") return -1;
    const placed = lines.filter((l) => l.page === page && typeof l.y === "number" && l.text);
    if (!placed.length) return -1;
    const column = xs && typeof xs.from === "number" ? placed.filter((l) => inColumn(l, xs)) : [];
    if (!column.length) { // no columns known: the first line below, anywhere across the page
      const below = placed.find((l) => l.y > yTop + 0.001);
      return below ? below.offset : pageOffsets[page + 1];
    }
    const below = column.find((l) => l.y > yTop + 0.001);
    if (below) return below.offset;
    const last = column[column.length - 1];
    const next = placed.find((l) => l.offset > last.offset);
    return next ? next.offset : pageOffsets[page + 1];
  }
  // A line is in a column when they overlap by a good part of the narrower,
  // so a box drawn a little past its column's edge does not take in the next.
  function inColumn(line, xs) {
    if (typeof line.x0 !== "number") return false;
    const overlap = Math.min(line.x1, xs.to) - Math.max(line.x0, xs.from);
    return overlap > 0.3 * Math.min(line.x1 - line.x0, xs.to - xs.from);
  }

  // Text that may extract with different spacing from how it was selected.
  const loosely = (chars) => Array.from(chars, (c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*");
  const tryLengths = (chars, lengths) => [...new Set(lengths.map((n) => Math.min(n, chars.length)))].filter((n) => n >= 8);

  // Where the lines begin, as an offset into the whole text.
  // First by matching their opening words on the page (shorter and shorter
  // openings, since formulas often extract differently from how they select);
  // if the opening occurs more than once, or not at all, by their position on
  // the page. Returns { offset, how }: how is "text", "position" or "none".
  function locate(page, linesText, yTop, xs = null) {
    const pageText = full.slice(pageOffsets[page], pageOffsets[page + 1]);
    const chars = squash(linesText).replace(/\s/g, "");
    const byPosition = offsetAtY(page, yTop, xs);
    for (const size of tryLengths(chars, [60, 40, 24, 12])) {
      const pattern = loosely(chars.slice(0, size));
      const found = [...pageText.matchAll(new RegExp(pattern, "g"))].map((m) => pageOffsets[page] + m.index);
      if (!found.length) continue;
      if (found.length === 1 || byPosition < 0) return { offset: found[0], how: "text" };
      // Several places start this way: take the one nearest where the lines sit.
      found.sort((a, b) => Math.abs(a - byPosition) - Math.abs(b - byPosition));
      return { offset: found[0], how: "text" };
    }
    if (byPosition >= 0) return { offset: byPosition, how: "position" };
    return { offset: -1, how: "none" };
  }

  // Where lines that begin at `from` end, by matching their closing words
  // (as locate matches the opening ones). A match earlier than half their
  // length is the same words said earlier in the lines. -1 if not found.
  function locateEnd(from, linesText) {
    const chars = squash(linesText).replace(/\s/g, "");
    const near = full.slice(from, from + linesText.length * 2 + 200);
    for (const size of tryLengths(chars, [24, 12])) {
      for (const m of near.matchAll(new RegExp(loosely(chars.slice(-size)), "g"))) {
        const end = m.index + m[0].length;
        if (end >= linesText.length / 2) return from + end;
      }
    }
    return -1;
  }

  function headingBefore(offset) {
    let found = null;
    for (const h of headings) {
      if (h.offset <= offset) found = h; else break;
    }
    return found;
  }

  // The statement that starts at a line: runs to the next result, a proof,
  // a heading, or a sensible length.
  function resultText(start) {
    let text = lines[start].text;
    for (let i = start + 1; i < lines.length && i < start + MAX_RESULT_LINES; i++) {
      const t = lines[i].text;
      if (starts.has(i) || /^Proof\b/.test(t) || headings.some((h) => h.offset === lines[i].offset)) break;
      text += " " + t;
      if (text.length > MAX_RESULT_CHARS) break;
    }
    return squash(text).slice(0, MAX_RESULT_CHARS);
  }
  function equationText(index) {
    let text = lines[index].text;
    for (let i = index - 1; i >= Math.max(0, index - 2) && lines[i].text.length < 80; i--) {
      text = lines[i].text + " " + text;
    }
    return squash(text);
  }

  // Numbered results and equations that the lines mention, with their statements.
  // own: { from, to } offsets covered by the lines themselves, so that a
  // statement or equation inside the lines is not sent back as "cited".
  // maxChars: total length allowed (small for providers with tight limits).
  // at: where the lines are, as an offset, when what they cover is not known.
  function cited(linesText, own = null, maxChars = Infinity, at = 0) {
    // The nearest at or before the end of the lines, else the first after them.
    const end = own ? own.to : at;
    const nearest = (places) => places?.filter((i) => lines[i].offset < end).pop() ?? places?.[0];
    const ownText = squash(linesText);
    const out = [];
    const seen = new Set();
    let used = 0;
    const add = (key, label, index, text) => {
      if (seen.has(key)) return;
      seen.add(key);
      // Leave out a statement when the lines ARE that statement.
      if (ownText.includes(text.slice(0, 40))) return;
      if (own && lines[index].offset >= own.from && lines[index].offset < own.to) return; // own.to: just past the lines
      if (used + text.length > maxChars) return;
      used += text.length;
      out.push({ label, page: lines[index].page, text });
    };
    for (const m of linesText.matchAll(REFERENCE)) {
      if (elsewhere(linesText, m)) continue;
      const kind = resultKind(m[1]);
      for (const number of m[2].split(/\s*(?:,\s*and|,|and|&)\s*/)) {
        const key = kind + " " + number;
        const index = nearest(results.get(key));
        if (index !== undefined) add(key, capital(kind) + " " + number, index, resultText(index));
      }
    }
    for (const m of linesText.matchAll(EQUATION_REF)) {
      if (elsewhere(linesText, m)) continue;
      // "(2) Suppose that ...": the number of the exercise or point itself.
      if (m.index === 0 && m[2] && /^\s+[A-Z]/.test(linesText.slice(m[0].length))) continue;
      const number = m[1] || m[2];
      const index = nearest(equations.get(number) || wordy.get(number));
      if (index !== undefined) add("equation " + number, `Equation (${number})`, index, equationText(index));
    }
    return out.slice(0, 8);
  }

  return {
    total,
    whenAll,
    ensureThrough,
    locate,
    locateEnd,
    offsetAtY,
    headingBefore,
    headings: () => headings.slice(),
    cited,
    pageStart: (page) => pageOffsets[page],
    pageEnd: (page) => pageOffsets[page + 1],
    slice: (start, end) => full.slice(start, end),
    length: () => full.length,
    // Another document was opened: nothing waits on this one any longer.
    stop() { stopped = true; release(); },
  };
}
