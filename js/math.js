// Shows a model reply as paragraphs with LaTeX rendered by KaTeX.
import katex from "katex";

// Words in a formula, which may hold maths of their own (\text{if $x>0$}), or any other escaped character.
const WORDS = String.raw`\\(?:text|textrm|textbf|textit|mbox)\{[^{}\n]*\}`;
const ESCAPED = String.raw`${WORDS}|(?!${WORDS})\\.`; // either, never both: an unclosed formula must not be read over and over

// Where maths is, in reply text. Four forms:
//   $$...$$ and \[...\]   displayed maths (may span lines)
//   \(...\)               inline maths
//   $...$                  inline maths, under the rules Pandoc uses so that
//                          prices are left alone: the opening $ is followed by
//                          a non-space, the closing $ follows a non-space and is
//                          not followed by a digit, and neither is escaped.
//                          So "costs $5 and $10" stays text. The last thing
//                          before the closing $ may be an escaped character
//                          (\|x\| norms, \{1,2\} sets, a \, space).
//                          Maths that is plainly maths (it holds \, ^, _ or {,
//                          which prices never do) may also have spaces at its
//                          ends or run over a line break: "$ x^2 $". Its
//                          closing $ must then be followed by a space,
//                          punctuation or the end: in "costs $5 for x_i units
//                          and $y$", the $ before y opens maths, so it cannot
//                          close "$5 for x_i units and $".
// A $ written as \$ is a plain dollar sign. A $ that is never closed (a reply
// cut off part-way) stays as written.
const MATHS = new RegExp([
  String.raw`(?<!\\)\$\$[\s\S]+?(?<!\\)\$\$`,
  String.raw`\\\[[\s\S]+?\\\]`,
  String.raw`\\\([\s\S]+?\\\)`,
  String.raw`(?<![\\$])\$(?:(?=[^\s$])(?:${ESCAPED}|[^$\\\n])*?(?:\\.|[^\s\\$])\$(?![\d$])|(?=[^$]*?[\\^_{])(?:${ESCAPED}|(?!\n\s*\n)[^$\\]){1,400}?\$(?=[\s.,;:!?)\]'"’”-]|$))`,
].join("|"), "g");
// `code` in a line: left as written, unless it is only a formula ("`$x$`"). What starts first wins.
const CODE = /(?<![`\w\\])`(?=\S)(?!\$[^`$\n]*\$`|\$\$[^`\n]*\$\$`|\\\()(?:[^`\n]*[^\s`])?`(?![`\w])/.source;
const isCode = (part) => part.startsWith("`");
const MATHS_OR_CODE = new RegExp(`${CODE}|${MATHS.source}`, "g");

// Display environments a model sometimes writes with no $$ round them
// ("\begin{aligned} ... \end{aligned}"); KaTeX draws them only in display mode.
const BARE_ENV = /\\begin\{(align|aligned|equation|gather|gathered|multline|cases|matrix|pmatrix|bmatrix|vmatrix|array)(\*?)\}[\s\S]*?\\end\{\1\2\}/;
const ANY = new RegExp(`${BARE_ENV.source}|${MATHS_OR_CODE.source}`, "g"); // the environment first: its groups are numbered

// Models often leave out the space between inline maths and the next word
// ("$X_{t}$as the sum"), or before it ("the sum$X_{t}$"). Put it back, in the
// text itself, so the card and anything copied from it agree.
// Left alone: displayed maths, punctuation after maths, and endings that
// belong to the symbol ("$n$th", "$k$s").
const ENDING = /^(?:th|st|nd|rd|s)(?![A-Za-z])/;
export function tidyReply(text) {
  // Code is left exactly as the model wrote it.
  return splitCode(String(text ?? "")).map((part) => (part.code === undefined ? tidyProse(part.prose) : part.raw)).join("");
}
function tidyProse(text) {
  // Bare environments outside any maths get $$ round them.
  const source = text.replace(ANY, (part) => (part.startsWith("\\begin") ? `$$${part}$$` : part));
  return source.replace(MATHS_OR_CODE, (maths, at) => {
    if (isCode(maths)) return maths;
    const inline = !maths.startsWith("$$") && !maths.startsWith("\\[");
    if (!inline) return maths;
    const before = source[at - 1] || "";
    const after = source.slice(at + maths.length, at + maths.length + 4);
    const lead = /[A-Za-z]/.test(before) ? " " : "";
    const trail = /^[A-Za-z0-9]/.test(after) && !ENDING.test(after) ? " " : "";
    return lead + maths + trail;
  });
}

// The reply is inserted as text, never as HTML, so nothing in it can run as
// code. Maths (see MATHS above) is handed to KaTeX.
// Fenced code (```python ... ```) is shown as written, in a <pre>, and maths
// inside it is never rendered.
// LaTeX (Convert to LaTeX) is shown rendered, with its source folded below.
// seen: fold away a leading "I can see" paragraph. Off in a chat, where a
// message may well begin "I can see why that is confusing".
// lines: every line break is kept, and stars: * marks emphasis. For the reader's own words, which are not Markdown.
export function renderReply(target, text, { seen = true, lines = false, stars = true } = {}) {
  // A streaming reply is drawn again many times: folds keep their state.
  const opened = [...target.querySelectorAll("details")].map((d) => d.open);
  target.textContent = "";
  for (const part of splitCode(tidyReply(text))) {
    if (part.code === undefined) { renderProse(target, part.prose, seen, lines, stars); continue; }
    const pre = document.createElement("pre");
    pre.className = "code-block";
    const code = document.createElement("code");
    if (part.lang) code.dataset.lang = part.lang;
    code.textContent = part.code;
    pre.append(code);
    if (part.lang !== "latex") { target.append(pre); continue; }
    const block = document.createElement("div");
    block.className = "latex-block";
    const preview = document.createElement("div");
    preview.className = "latex-preview";
    renderProse(preview, latexPreview(part.code), seen);
    const source = fold("LaTeX source", "latex-source");
    source.append(pre);
    block.append(preview, source);
    target.append(block);
  }
  target.querySelectorAll("details").forEach((d, i) => { if (opened[i]) d.open = true; });
}

function fold(title, className) {
  const d = document.createElement("details");
  d.className = className;
  const s = document.createElement("summary");
  s.textContent = title;
  d.append(s);
  return d;
}

// LaTeX source as text with maths that renderProse can draw: comments
// dropped, and display environments (align*, equation ...) put between $$,
// since KaTeX reads them only in display mode.
function latexPreview(source) {
  return source
    .split("\n").filter((line) => !/^\s*%/.test(line)).join("\n")
    .replace(/\\begin\{(align|equation|gather|multline)(\*?)\}[\s\S]*?\\end\{\1\2\}/g, (env) => `\n\n$$${env}$$\n\n`);
}

// Splits a reply into prose and fenced code blocks, in order. A block whose
// closing fence has not arrived yet (still streaming) runs to the end.
// Each part: { prose } or { code, lang, raw }, where raw is the original text.
// A fence may be indented, as models do inside a numbered or bulleted list;
// its code loses that indentation. Backticks part-way along a line are not a fence.
// Code fenced on one line (```pip install numpy```) ends there, and has no language.
export function splitCode(text) {
  const parts = [];
  let rest = text;
  for (;;) {
    const open = rest.match(/(^|\n)([ \t]*)```/);
    if (!open) { parts.push({ prose: rest }); return parts; }
    const lineAt = open.index + open[1].length; // where the fence's line starts, with its indentation
    const indent = open[2];
    const fenceEnd = lineAt + indent.length + 3;
    parts.push({ prose: rest.slice(0, lineAt) });
    const after = rest.slice(fenceEnd);
    const nl = after.indexOf("\n");
    const shut = after.slice(0, nl < 0 ? after.length : nl).indexOf("```");
    if (shut > 0 && after.slice(0, shut).trim()) {
      parts.push({ code: after.slice(0, shut).trim(), lang: "", raw: rest.slice(lineAt, fenceEnd + shut + 3) });
      rest = after.slice(shut + 3);
      continue;
    }
    if (nl < 0) { parts.push({ code: "", lang: after.trim(), raw: rest.slice(lineAt) }); return parts; }
    const body = after.slice(nl + 1);
    const close = body.match(/(^|\n)[ \t]*```[^\S\n]*(?=\n|$)/);
    const code = close ? body.slice(0, close.index) : body;
    const end = close ? close.index + close[0].length : body.length;
    parts.push({ code: outdent(code.replace(/\n$/, ""), indent), lang: after.slice(0, nl).trim(), raw: rest.slice(lineAt, fenceEnd + nl + 1 + end) });
    rest = body.slice(end);
  }
}
// Each line loses up to `indent`'s length of leading spaces and tabs (less if it has fewer).
function outdent(code, indent) {
  if (!indent) return code;
  return code.split("\n").map((line) => line.slice(Math.min(indent.length, line.length - line.trimStart().length))).join("\n");
}

// LaTeX without its \label{...}, which KaTeX does not know and shows in red. For
// drawing only: the source shown and copied keeps it. Read command by command, so
// the end of a line break (\\) is not taken for the start of a label.
const unlabelled = (tex) => tex.replace(/\\(?:label\s*\{[^{}]*\}|[\s\S])/g, (m) => (m.startsWith("\\label") ? "" : m));

// Maths and bold or italic marks written into an element, from one block of text.
function inline(p, block, stars = true) {
  p.dir = "auto"; // Urdu, Arabic and Hebrew answers read right to left
  const plain = (part) => part.replace(/\\([$*])/g, "$1"); // \$ and \* outside maths are plain
  const found = [...block.matchAll(MATHS_OR_CODE)].map((m) => ({ at: m.index, end: m.index + m[0].length, maths: m[0] }));
  const maths = found.filter((m) => !isCode(m.maths));
  // Maths and bold or italic marks, in order. Text goes into the innermost
  // of <strong>/<em> that is on at that point.
  let bold = false;
  let italic = false;
  let into = p;
  let from = 0;
  for (const e of [...maths, ...(stars ? emphasisMarks(block, found) : [])].sort((x, y) => x.at - y.at)) {
    if (e.at > from) into.append(plain(block.slice(from, e.at)));
    from = e.end;
    if (!e.maths) {
      if (e.kind === "**") bold = !bold;
      else italic = !italic;
      into = p;
      if (bold || italic) {
        into = document.createElement(bold ? "strong" : "em");
        p.append(into);
        if (bold && italic) into = into.appendChild(document.createElement("em"));
      }
      continue;
    }
    const display = e.maths.startsWith("$$") || e.maths.startsWith("\\[");
    const tex = e.maths.slice(display || e.maths.startsWith("\\(") ? 2 : 1, display || e.maths.startsWith("\\(") ? -2 : -1);
    const holder = document.createElement("span");
    try {
      // Maths KaTeX cannot read is shown as written, in the error colour of the current mode.
      katex.render(unlabelled(tex), holder, { displayMode: display, throwOnError: false, errorColor: "var(--danger)" });
    } catch {
      holder.textContent = e.maths;
    }
    into.append(holder);
  }
  if (from < block.length) into.append(plain(block.slice(from)));
}

// Lines that are all bullets ("- point", "* point" or "• point"), as the items of a list; null for any other block.
const BULLET = /^[-*•]\s+(?=\S)/;
// A block of an introduction with two or more bullets straight under it, as its two parts.
export function splitList(block) {
  const lines = block.split("\n");
  let at = lines.length;
  while (at > 0 && BULLET.test(lines[at - 1].trim())) at--;
  if (at === 0 || lines.length - at < 2) return [block];
  const intro = lines.slice(0, at).join("\n");
  // Not inside displayed maths, where a line may start with a minus sign.
  const count = (re) => (intro.match(re) || []).length;
  if (count(/\$\$/g) % 2 || count(/\\\[/g) !== count(/\\\]/g)) return [block];
  return [intro, lines.slice(at).join("\n")];
}
function bullets(block) {
  const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.length && lines.every((l) => BULLET.test(l)) ? lines.map((l) => l.replace(BULLET, "")) : null;
}

function renderProse(target, text, foldSeen, lines = false, stars = true) {
  const blocks = splitParagraphs(text, lines).flatMap(splitList);
  for (let i = 0; i < blocks.length; i++) {
    // Two or more bullets in a row, one to a paragraph or several to one, are a list: a lone dash is text.
    const items = [];
    let used = 0;
    while (i + used < blocks.length && bullets(blocks[i + used])) items.push(...bullets(blocks[i + used++]));
    if (items.length > 1) {
      const list = document.createElement("ul");
      for (const item of items) {
        const li = document.createElement("li");
        inline(li, item, stars);
        list.append(li);
      }
      target.append(list);
      i += used - 1;
      continue;
    }
    const block = blocks[i];
    const p = document.createElement("p");
    inline(p, block, stars);
    // What the model saw in a picture comes first, folded away: it is there to
    // check a misreading, not to read (see PICTURE in prompt.js). Only when
    // something follows it: a model that leaves out the blank line runs the
    // explanation into the same paragraph, and folding that would hide it all.
    const seen = foldSeen && blocks.length > 1 && !target.childElementCount && block.match(/^(I can see\b|Reading:)/);
    if (seen) {
      const d = fold(seen[1] === "Reading:" ? "Handwriting as read" : "What I can see", "seen");
      d.append(p);
      target.append(d);
      continue;
    }
    target.append(p);
  }
}

// A star straight after a letter, a digit or a closing bracket opens nothing: it is a product or a power
// (2*3, x**2). Not so after Chinese or Japanese, which put no space before a mark.
const PRODUCT = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N})\]}]/u;
// Bold and italic, which models write whatever the prompt says: **bold** and
// *italic*, by Pandoc's rule (an opening mark is followed by a non-space, a
// closing one follows a non-space), outside maths and not escaped. Returns
// only marks that pair up: one still waiting for its partner, as while a
// reply is arriving, or a lone "a * b", stays as written.
function emphasisMarks(block, spans) { // spans: the maths and the code in it
  const inSpan = (i) => spans.some((m) => i >= m.at && i < m.end);
  const marks = [];
  const open = {};
  for (const m of block.matchAll(/\*\*|\*/g)) {
    const at = m.index;
    const end = at + m[0].length;
    if (inSpan(at) || block[at - 1] === "\\") continue;
    const mark = { at, end, kind: m[0] };
    if (open[mark.kind] && /\S/.test(block[at - 1] ?? " ")) {
      marks.push(open[mark.kind], mark);
      open[mark.kind] = null;
    } else if (!open[mark.kind] && /\S/.test(block[end] ?? " ") && !PRODUCT.test(block[at - 1] ?? " ")) {
      open[mark.kind] = mark;
    }
  }
  return marks;
}

// Split on blank lines (or on every line), but never inside displayed maths: $$...$$ or \[...\].
function splitParagraphs(text, everyLine = false) {
  const blocks = [];
  let current = "";
  let until = ""; // what closes the displayed maths the line starts in
  for (const line of String(text ?? "").trim().split("\n")) {
    if ((everyLine || line.trim() === "") && !until) {
      if (current.trim()) blocks.push(current.trim());
      current = "";
    }
    current += line + "\n";
    for (const [mark] of line.matchAll(/\\\\|\$\$|\\[[\]]/g)) { // a double backslash first: \\[2pt] opens nothing
      if (until) { if (mark === until) until = ""; }
      else if (mark === "$$") until = "$$";
      else if (mark === "\\[") until = "\\]";
    }
  }
  if (current.trim()) blocks.push(current.trim());
  return blocks;
}
