// Shows a model reply as paragraphs with LaTeX rendered by KaTeX.
import renderMathInElement from "katex-auto-render";

const DELIMITERS = [
  { left: "$$", right: "$$", display: true },
  { left: "\\[", right: "\\]", display: true },
  { left: "\\(", right: "\\)", display: false },
  { left: "$", right: "$", display: false },
];

// The reply is inserted as text, never as HTML, so nothing in it can run as code.
export function renderReply(target, text) {
  target.textContent = "";
  for (const block of splitParagraphs(text)) {
    const p = document.createElement("p");
    p.textContent = block;
    target.append(p);
  }
  renderMathInElement(target, { delimiters: DELIMITERS, throwOnError: false });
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
