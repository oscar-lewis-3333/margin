// The reader's typed working (Hints › Check my working): one line for each step, each ordinary
// text with maths between dollar signs. Pure: the editor that produces the lines is composer.js.
export const MAX_WORKING_LINES = 40;
export const MAX_WORKING_CHARS = 6000;

// Lines as typed -> the lines worth sending: trimmed, empty ones dropped, and no more than the limits allow.
export function cleanWorking(lines) {
  const out = [];
  let chars = 0;
  for (const raw of lines || []) {
    const line = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!line) continue;
    if (out.length >= MAX_WORKING_LINES || chars + line.length > MAX_WORKING_CHARS) break;
    out.push(line);
    chars += line.length;
  }
  return out;
}
export const workingText = (lines) => cleanWorking(lines).join("\n");
export const workingLines = (text) => String(text || "").split("\n").filter((l) => l.trim());

// Whether the limits cut the working short, so the reader can be told.
export const tooLong = (lines) => cleanWorking(lines).length < (lines || []).filter((l) => String(l ?? "").trim()).length;

// For the exported notes: each line is already text with maths in dollar signs; a blank line between them.
export const workingMarkdown = (text) => workingLines(text).map((l) => l.trim()).join("\n\n");

// What a check was given, in words: "2 pictures", "typed working", or both. Notes saved before
// typing existed have only pictures.
export function workingSent(check) {
  const n = check?.pictures || (check?.working ? 0 : 1);
  return [n && `${n} picture${n === 1 ? "" : "s"}`, check?.working && "typed working"].filter(Boolean).join(" and ");
}

// ---- a line of working is ordinary text with maths between dollar signs ----
// "Suppose $\pi \cdot R = c$, then ..." <-> [{ text: "Suppose " }, { math: "\pi \cdot R = c" }, { text: ", then ..." }].
// A literal dollar sign in the text is written \$. An unmatched $ is left as text.
export function parseLine(source) {
  const s = String(source ?? "");
  const segments = [];
  let text = "";
  const flush = () => { if (text) segments.push({ text }); text = ""; };
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "\\" && s[i + 1] === "$") { text += "$"; i += 2; continue; }
    if (c === "$") {
      const display = s[i + 1] === "$";
      const open = display ? 2 : 1;
      let j = i + open;
      let close = -1;
      while (j < s.length) {
        if (s[j] === "\\") { j += 2; continue; }
        if (display ? s[j] === "$" && s[j + 1] === "$" : s[j] === "$") { close = j; break; }
        j++;
      }
      if (close >= 0) {
        const math = s.slice(i + open, close);
        if (math.trim()) { flush(); segments.push({ math: math.trim() }); }
        i = close + open;
        continue;
      }
    }
    text += c;
    i++;
  }
  flush();
  return segments;
}

// ---- editing helpers for the box (composer.js): all on the text and a caret position ----
// The start and end of the line the position is on.
export function lineBounds(text, pos) {
  const start = text.lastIndexOf("\n", pos - 1) + 1;
  const end = text.indexOf("\n", pos);
  return [start, end < 0 ? text.length : end];
}
// Unescaped dollar signs in text[from, to).
function dollars(text, from, to) {
  let n = 0;
  for (let i = from; i < to; i++) {
    if (text[i] === "\\") { i++; continue; }
    if (text[i] === "$") n++;
  }
  return n;
}
// Whether a caret at pos is inside $...$: an odd number of dollar signs before it on its line.
export const inMaths = (text, pos) => dollars(text, lineBounds(text, pos)[0], pos) % 2 === 1;
// Whether the character just before pos is the dollar sign that closes some maths.
export const afterMaths = (text, pos) => text[pos - 1] === "$" && text[pos - 2] !== "\\" && inMaths(text, pos - 1);
// The key on the maths keypad is a piece of LaTeX where #? is an empty place to fill and #0 (or #@) is
// the selected text, or an empty place if nothing is selected. Returns the text to insert, and where in
// it the first empty place is (-1 if none).
export function expandSnippet(snippet, selected = "") {
  let text = "";
  let slot = -1;
  for (const part of String(snippet).split(/(#\?|#0|#@)/)) {
    if (part === "#?") { if (slot < 0) slot = text.length; }
    else if (part === "#0" || part === "#@") { if (selected) text += selected; else if (slot < 0) slot = text.length; }
    else text += part;
  }
  return { text, slot };
}
// After an empty pair of braces on the same line (the next place to fill), or -1.
export function nextSlot(text, from) {
  const [, end] = lineBounds(text, from);
  const i = text.indexOf("{}", from);
  return i >= 0 && i < end ? i + 1 : -1;
}
