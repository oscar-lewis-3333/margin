// Shows a model reply as paragraphs with LaTeX rendered by KaTeX.
import katex from "katex";

// Models often leave out the space between inline maths and the next word
// ("$X_{t}$as the sum"), or before it ("the sum$X_{t}$"). Put it back, in the
// text itself, so the card and anything copied from it agree.
// Left alone: displayed maths, punctuation after maths, and endings that
// belong to the symbol ("$n$th", "$k$s").
const MATHS = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\\\n])+?\$/g;
const ENDING = /^(?:th|st|nd|rd|s)(?![A-Za-z])/;
export function tidyReply(text) {
  const source = String(text ?? "");
  return source.replace(MATHS, (maths, at) => {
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
// code. Maths between $...$, $$...$$, \\(...\\) or \\[...\\] is handed to KaTeX;
// maths KaTeX cannot read is shown as written.
export function renderReply(target, text) {
  target.textContent = "";
  for (const block of splitParagraphs(tidyReply(text))) {
    const p = document.createElement("p");
    let from = 0;
    for (const m of block.matchAll(MATHS)) {
      if (m.index > from) p.append(block.slice(from, m.index));
      const display = m[0].startsWith("$$") || m[0].startsWith("\\[");
      const tex = m[0].slice(display || m[0].startsWith("\\(") ? 2 : 1, display || m[0].startsWith("\\(") ? -2 : -1);
      const holder = document.createElement("span");
      try {
        katex.render(tex, holder, { displayMode: display, throwOnError: false });
      } catch {
        holder.textContent = m[0];
      }
      p.append(holder);
      from = m.index + m[0].length;
    }
    if (from < block.length) p.append(block.slice(from));
    target.append(p);
  }
}

// Split on blank lines, but never inside a $$...$$ block.
function splitParagraphs(text) {
  const blocks = [];
  let current = "";
  let inDisplay = false;
  for (const line of String(text ?? "").trim().split("\n")) {
    const marks = (line.match(/\$\$/g) || []).length;
    if (line.trim() === "" && !inDisplay) {
      if (current.trim()) blocks.push(current.trim());
      current = "";
      continue;
    }
    current += line + "\n";
    if (marks % 2 === 1) inDisplay = !inDisplay;
  }
  if (current.trim()) blocks.push(current.trim());
  return blocks;
}
